// Gemini Live API 실시간 음성 대화 구현체 (2026-07-22, 무료 티어 경로).
//
// ElevenLabs와 달리 **무료 티어로 쓸 수 있는** speech-to-speech 경로다. 대신 고정 프리셋 음성만
// 지원하므로 "본인 목소리 클론"(AC-018/019, clone 시나리오)은 만족하지 못한다 — 그래서
// provider.ts가 generic 시나리오에만 이 구현체를 붙인다.
//
// ⚠️ 보안(중요): 브라우저가 직접 Live API에 붙어야 해서 자격증명을 클라로 내려보내야 하는데,
// API 키를 그대로 주면 안 된다. 대신 **단기 토큰(ephemeral token)**을 발급하고, 발급 시점에
// `liveConnectConstraints`로 모델·시스템 프롬프트·도구를 **서버에서 고정**한다. 이유 두 가지:
//   1. ADR-0004 — 페르소나 프롬프트가 클라 번들/네트워크에 실리지 않는다(토큰에 박혀 나가고,
//      클라는 그 값을 읽을 수도 바꿀 수도 없다).
//   2. 제약 없이 발급한 토큰은 클라이언트가 setup 프레임을 임의로 주입해 모델·프롬프트·도구를
//      바꿔치기할 수 있다고 보고된 바 있다. 도구는 빈 배열로 명시적으로 잠근다.
import { sessionInstallScreen, sessionScreenActionOnly } from "../roleplay/screenAction";
import { GoogleGenAI, Modality, EndSensitivity, StartSensitivity } from "@google/genai";
import { asksIdentityCheck } from "../roleplay/personaAuthority";
import { isL3Procedural } from "../roleplay/l3Depth";
import { buildSystemPrompt, liveAngerLinesAllowed, refusalAngerSelected, refusalStaysCalm, scammerStaysCalm } from "../roleplay/promptAssembly";
import { characterAngerLine, findScammerCharacter, scammerBehaviorWire } from "../scenarios/scammerCharacters";
import { characterBotCall, characterNativeCall, characterResumeLine } from "../scenarios/characters";
import { NATIVE_CALLS } from "../scenarios/native";
import { isMinorAgeBand } from "../callLegs/participantFacts";
import { buildGenuineLegPrompt } from "../roleplay/genuineLegPrompt";
import { genuineLegOf, legStaysCalm, resolveSessionScenarioPrompt, routeEndsWithoutAccount, sessionUsesVerifyIntercept } from "../scenarios/flowVariants";
import { resolveRouteAccountNumber, sessionDeclaredSmsPurposes, sessionDeclaresInCallSms, sessionTransferSmsOpensLanding } from "../inCallSms/smsGate";
import { callPhaseScenarioPrompt } from "../roleplay/escalatedCall";
import {
  buildGenuineLegToolDeclarations,
  buildGenuineLegToolNames,
  buildLiveToolDeclarations,
  buildLiveToolNames,
  declaresEndCall,
  declaresOfferVerificationDesk,
  END_CALL_LIVE_AVAILABLE,
  type EndCallScope,
} from "./liveTools";
import { SCENARIO_SPEAKER_GENDER, speakerGenderFor } from "./scenarioVoice";
import { liveNativeVoiceTest } from "../shared/config";
import { ELEVENLABS_VOICE_IDS, type ElevenLabsVoiceIds } from "../voice/elevenLabsVoices";
import type { RealtimeCallCredentials, RealtimeCallInput, RealtimeVoiceProvider } from "./types";
import { resolveFamilyAddressPrompt } from "../scenarios/familyAddress";

/**
 * 무료 티어에서 쓸 수 있는 실시간 음성 모델.
 *
 * ⭐ 2026-10-17 전환(docs/Architecture.md §71 · ADR-0017): 직전 값 `gemini-2.5-flash-native-audio-preview-12-2025`는
 * Google 폐기 페이지(2026-10-12 갱신)에 종료일 2026-11-17("earliest possible date")로 올라 있고 권장 대체가
 * 이 모델이다. 가격 페이지(2026-10-16)는 둘 다 무료 티어 "Free of charge"로 적는다.
 * ⛔ 이 상수만 바꾸면 안 된다 — 3.8은 도구 호출 기본값이 `NON_BLOCKING`이라 `liveTools.ts`의 `behavior: BLOCKING`
 * 명시(G430)와, `turnComplete:true`가 생성을 끊어서 클라 보류 큐(`src/lib/realtime/clientTurnQueue.ts`, G431)가
 * 함께 있어야 2.5와 같은 의미가 된다. 배포는 Hosting(클라) → Functions 순서다(G434).
 * 롤백: 2026-11-17 전에는 이 값만 2.5로 되돌려도 된다(2.5가 `BLOCKING` 명시를 받는 것을 프로브로 확인).
 */
export const GEMINI_LIVE_MODEL = "gemini-3.8-live";
/** 시험 스위치 `LIVE_NATIVE_VOICE_TEST`가 켜졌을 때만 쓴다(한국인 목소리는 3.8에 없다). */
const NATIVE_VOICE_TEST_MODEL = "gemini-4-live";

/** §105.2.4 — Live 입력 전사 설정(언어 힌트 ko-KR). 토큰에 서버가 고정한다(클라는 바꿀 수 없다). */
export const INPUT_TRANSCRIPTION_CONFIG = { languageHints: { languageCodes: ["ko-KR"] } };

// 한국어 프리셋 음성 풀 — 성별 다양화(2026-07-25, 사용자 신고: generic 보이스피싱이 항상 여성
// 음성으로만 나옴). Live API는 TTS 모델과 동일한 프리셋 음성을 그대로 쓸 수 있다(ai.google.dev/
// gemini-api/docs/live-guide 실측: "Native audio output models support any of the voices available
// for our Text-to-Speech models"). ⚠️ 성별 라벨은 추정이다 — 공식 문서(ai.google.dev/gemini-api/
// docs/speech-generation)는 각 음성을 "Firm"/"Upbeat" 같은 톤 특성으로만 설명하며 남/여를 명시하지
// 않는다. 아래 분류는 다수의 데모/튜토리얼에서 통용되는 청감 기준 추정치이며, 실제 청감은 라이브
// 통화로 사용자가 재확인 필요(끊김·오분류 발견 시 후보만 교체하면 됨).
//
// ⭐ 사용자 라이브 신고 ①(Architecture.md §50.3) — 성별이 sessionId 해시로만 갈려 시나리오
// 페르소나(예: "낮고 차갑고 명령조"인 협박범)와 반대 성별이 나올 수 있었다. 이제 **시나리오별
// 성별 배정표**(`./scenarioVoice.ts`의 `SCENARIO_SPEAKER_GENDER`)가 풀을 먼저 고르고, sessionId
// 해시는 그 풀 **안에서만** 결정론적으로 고른다. ⛔ 오늘은 각 풀이 1개뿐이라 해시가 사실상
// 무의미해도 배열 구조를 유지한다 — 풀이 늘어도 호출부가 무변경이어야 한다.
// 2026-12-01 사용자 승인 판정표(T-VOICE1) — 시나리오 × 성별 → 후보 칸. 일반 통화는 Live 자막을 Chirp 3 HD가 읽으므로 같은 이름이 Chirp 이름이다.
// ⛔ 절대 쓰지 않음: Puck · Fenrir · Sadachbia · Autonoe · Laomedeia · Leda · Zephyr · Pulcherrima(`voicePool.test.ts`가 고정).
const MALE_POOL_BY_SCENARIO: Readonly<Record<string, readonly string[]>> = {
  "institutional-impersonation": ["Alnilam", "Orus", "Charon"],
  "prosecution-cooperation-call": ["Alnilam", "Orus", "Charon"],
  "bank-security-verify-scam": ["Algieba", "Iapetus", "Schedar", "Sadaltager"],
  "asset-protection-notice-call": ["Algieba", "Iapetus", "Schedar", "Sadaltager"],
  "kidnapping-threat": ["Algenib", "Orus", "Charon"],
  "reputation-blackmail-scam": ["Algenib", "Orus", "Charon"],
};
const FEMALE_POOL_BY_SCENARIO: Readonly<Record<string, readonly string[]>> = {
  "loan-refinance-scam": ["Despina", "Erinome", "Gacrux", "Kore"],
  "card-company-impersonation": ["Despina", "Erinome", "Gacrux", "Kore"],
  "card-delivery-call": ["Despina", "Erinome", "Gacrux", "Kore"],
  "tax-refund-scam": ["Erinome", "Gacrux", "Vindemiatrix", "Sulafat"],
  "messenger-subsidy-smishing-sms": ["Erinome", "Gacrux", "Vindemiatrix", "Sulafat"],
  "courier-customs-scam": ["Aoede", "Callirrhoe", "Sulafat", "Achernar"],
};
/** 표에 없는 화자 = 그 성별 후보의 합집합(남 8 · 여 9). */
const MALE_UNION = ["Alnilam", "Orus", "Charon", "Algieba", "Iapetus", "Schedar", "Sadaltager", "Algenib"] as const;
const FEMALE_UNION = ["Despina", "Erinome", "Gacrux", "Kore", "Vindemiatrix", "Sulafat", "Aoede", "Callirrhoe", "Achernar"] as const;

function hashOf(sessionId: string): number {
  let hash = 0;
  for (let i = 0; i < sessionId.length; i++) {
    hash = (hash * 31 + sessionId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * 목소리 선택 — 칸 후보를 sessionId 해시로 돌려 놓은 순서([칸 후보(회전) → 같은 성별 합집합의 남은 것])에서 `slot` 번째.
 * 같은 통화(같은 sessionId)는 재연결 · Strict Mode 이중 mount에도 같은 순서라 같은 목소리다(진짜 Math.random이 아님).
 * 다통화(`callLeg.voiceSlot` = 같은 성별에서 처음 나온 인물 순서 · 같은 인물은 같은 slot)는 순서의 slot 번째라 **앞 통화와 겹치지 않는다**
 * — 칸을 다 쓰면 합집합의 아직 안 쓴 것으로 넘어가고, 합집합도 넘으면 끝 목소리로 둔다(throw 없음).
 * 성별이 없으면(`notApplicable` · 선택 부재) 두 성별 합집합에서 고른다(throw하지 않는다 — P-4 비차단 관례).
 */
function pickVoice(scenarioId: string, sessionId: string, gender: "male" | "female" | undefined, slot: number): string {
  const union: readonly string[] = gender === "male" ? MALE_UNION : gender === "female" ? FEMALE_UNION : [...FEMALE_UNION, ...MALE_UNION];
  const cell = (gender === "male" ? MALE_POOL_BY_SCENARIO : gender === "female" ? FEMALE_POOL_BY_SCENARIO : {})[scenarioId] ?? union;
  const start = hashOf(sessionId) % cell.length;
  const order = [...cell.slice(start), ...cell.slice(0, start), ...union.filter((v) => !cell.includes(v))];
  return order[Math.min(Math.max(0, Math.floor(slot)), order.length - 1)];
}

/**
 * T-EL2(설계 §3) — ElevenLabs 목소리(유료 · 훈련 전 고름). Chirp 칸과 같은 회전(sessionId 해시) · 같은 slot. 무료 요금제(Q10) 후보 풀 남 3 · 여 4 →
 * 지금은 모든 시나리오 칸이 그 성별 풀 하나를 쓴다(칸을 나누면 위 Chirp 표와 같은 시나리오 키로).
 * 목소리 id 표는 잎 모듈 `voice/elevenLabsVoices.ts`(`createSession` EL0도 읽는다 — 이 파일의 무거운 import를 끌지 않게).
 */
/**
 * 판정표 EV — ElevenLabs 목소리 id 또는 null(= 그 통화 · 레그는 Chirp).
 * | EV0 | 빈 id(미설정)                         | 후보에서 뺀다(회전 전) — 다 비면 null |
 * | EV1 | 칸 후보 있음 · slot < 후보 수           | 칸 후보를 sessionId 해시로 돌린 순서의 slot 번째 |
 * | EV2 | slot ≥ 후보 수(다통화 · 지금 남 3 · 여 4)      | null — 그 레그만 Chirp(Q6 ⭐) |
 * | EV3 | 성별 없음(notApplicable)               | null |
 * | EV4 | 시나리오 무관(무료 요금제 · 성별 풀 하나)      | 그 성별 목록 |
 */
export function pickElevenLabsVoiceId(
  scenarioId: string,
  sessionId: string,
  gender: string | undefined,
  slot: number,
  ids: ElevenLabsVoiceIds = ELEVENLABS_VOICE_IDS,
): string | null {
  if (gender !== "male" && gender !== "female") return null; // EV3
  void scenarioId; // EV4 — 지금은 모든 칸 · 표 밖이 같은 성별 목록
  const cell = ids[gender].filter(Boolean); // EV0
  if (!cell.length) return null;
  const s = Math.max(0, Math.floor(slot));
  if (s >= cell.length) return null; // EV2
  const start = hashOf(sessionId) % cell.length;
  return [...cell.slice(start), ...cell.slice(0, start)][s]; // EV1
}

/** §142(D5 · 다통화 레그) — 레그 화자 목소리. slot 0 = 첫 인물 · 1~ = 같은 성별의 다른 인물(앞 통화 목소리를 뺀다). */
export function pickLegVoiceName(scenarioId: string, sessionId: string, gender: "male" | "female", slot: number): string {
  return pickVoice(scenarioId, sessionId, gender, slot);
}

/** 1번째 통화(또는 다통화가 아닌 통화)의 목소리 = slot 0. */
export function pickGeminiVoiceName(
  scenarioId: string,
  sessionId: string,
  // T194-a(§84.4.3) — 세션 단위로 이미 해석된 성별(`RealtimeCallInput.speakerGender`). 있으면 그 성별, 없으면 표.
  sessionSpeakerGender?: "male" | "female",
): string {
  const assigned = SCENARIO_SPEAKER_GENDER[scenarioId];
  const gender = sessionSpeakerGender ?? (assigned === "male" || assigned === "female" ? assigned : undefined);
  return pickVoice(scenarioId, sessionId, gender, 0);
}

/**
 * 토큰 수명 — 통화 1건에만 쓰인다.
 * ⭐ §140(2026-10-28 실 키 실측 — Live 연결이 601~602초에 서버 쪽에서 닫힘 · close 1011 · goAway 0건) — 브라우저가 약 10분마다
 * **같은 토큰**으로 다시 연결한다(`src/lib/realtime/liveResume.ts` 판정표). 2026-10-29부터 핸들 없이 새 세션을 연다(핸들로 되살린
 * 연결은 목소리가 남성화됐다 — 실측 · 사용자 청취).
 * ⛔ **이어받기에도 새 세션 시작 창(`newSessionExpireTime`)이 걸린다**(2026-10-28 재실측 — 창 2분 토큰으로 602초 뒤 이어받기 2회가
 * 모두 open 직후 close 1011 "new_session_expire_time deadline exceeded"). 그래서 새 세션 창이 통화 전체를 덮어야 한다.
 * ⛔ 핸들 없는 새 연결은 `uses`를 1회 쓴다(SDK 2.13 주석 — "Resuming a Live API session does not count as a use"는 핸들 이어받기에만
 * 해당). 그래서 `uses`는 3이다 — 아래 `authTokens.create` 주석의 예산표.
 *
 * | 값 | 분 | 근거 |
 * |---|---|---|
 * | 실시간 통화 상한 `REALTIME_CALL_MAX_MINUTES` | 20 | 사용자 결정(2026-10-28) — 브라우저 `MAX_REALTIME_CALL_MS`와 같다 |
 * | 새 세션 창 `NEW_SESSION_EXPIRE_MINUTES` | 25 | 발급 → 받기 최대 1.5분(프리페치 신선도 `PREFETCH_STALE_MS` 90초) + 통화 20분 + 여유 3.5분 |
 * | 메시지 수명 `TOKEN_EXPIRE_MINUTES` | 30 | 새 세션 창 이상(SDK 기본값과 같다 — 상한 20시간) |
 * ⛔ 브라우저 이어받기 창 `LIVE_RESUME_WINDOW_MS`(22분)는 새 세션 창 − 1.5분 이하여야 한다(`liveResume.test.ts`가 고정).
 */
export const REALTIME_CALL_MAX_MINUTES = 20;
export const TOKEN_EXPIRE_MINUTES = 30;
export const NEW_SESSION_EXPIRE_MINUTES = 25;

/**
 * §140 — 세션 이어받기. 서버가 `sessionResumptionUpdate`로 핸들을 보내고, 브라우저가 연결이 닫히면 그 핸들로 다시 잇는다.
 * 공식 문서(ephemeral-tokens)의 잠금 예시와 같은 모양(`sessionResumption: {}` · `lockAdditionalFields` 미설정)이다.
 */
export const LIVE_SESSION_RESUMPTION_CONFIG = {} as const;
/**
 * §140 — 문맥 창 압축(슬라이딩 창). 압축이 없으면 오디오 세션은 15분에서 끝난다(공식 문서 live-session). 기준 토큰 수는 서버 기본값을 쓴다.
 * 슬라이딩 창은 오래된 대화부터 줄이고 시스템 지시문은 앞에 남긴다(SDK `SlidingWindow` 주석).
 */
export const LIVE_CONTEXT_WINDOW_COMPRESSION = { slidingWindow: {} } as const;

export class GeminiRealtimeProvider implements RealtimeVoiceProvider {
  readonly providerName = "gemini" as const;

  /**
   * `endCallLiveAvailable` — T192 PR A 리뷰 M1의 런타임 스위치. 운영 생성자(`provider.ts`)는 인자를 넘기지 않아 항상
   * `END_CALL_LIVE_AVAILABLE`(C5에서 `true` → 현재 `false`: P-H(G603) 통과 전 운영 off — 2026-10-19 재실측 H1 위반 1 · 통과 뒤
   * true로 되돌리는 PR)이다. 판정 로직 테스트만 `true`를 넘긴다(켬 입력).
   */
  constructor(
    private readonly apiKey: string,
    private readonly endCallLiveAvailable: boolean = END_CALL_LIVE_AVAILABLE,
  ) {}

  async createCallCredentials(input: RealtimeCallInput): Promise<RealtimeCallCredentials> {
    // T191 S5(AC-096 (e)) — 세션에 배정된 흐름 변형을 합성한 프롬프트(sendMessage · 오프닝과 같은 단일
    // 해석 지점). flowVariantId 부재 = 원본(무소급).
    // §142 — 다통화 변형은 현재 레그 프롬프트(부재 = 종전).
    // 2026-12-22 사기범 인물 봇 — 이 통화 인물(호출부가 봇이 있는 통화만 넘긴다 · `sessionCharacterAt`). 있으면 프롬프트 = 그 인물 봇 문서 조립 · 부재 = 종전 경로.
    const character = findScammerCharacter(input.character?.characterId);
    const resolvedScenarioPrompt = resolveSessionScenarioPrompt(input.scenarioId, input.flowVariantId, input.callLeg?.legIndex, input.callLeg?.participantFacts, character?.characterId);
    if (!resolvedScenarioPrompt) {
      throw new Error(`시나리오 프롬프트가 없습니다: ${input.scenarioId}`);
    }
    // Edge 판 23 · 24 — 메신저에서 넘어온 통화는 문자 단계의 통화 전환 지시를 뺀다(`roleplay/escalatedCall.ts` 판정표 C · 부재 = 같은 객체).
    const scenarioPrompt = callPhaseScenarioPrompt(resolvedScenarioPrompt, {
      escalatedCall: input.escalatedCall === true,
      inCallSmsEnabled: sessionDeclaresInCallSms(input.scenarioId, input.flowVariantId),
    });
    // sendMessage/generateOpeningLine과 **같은 조립 함수**를 쓴다 — 프롬프트를 두 곳에 손으로
    // 옮겨 적어 드리프트가 나는 것을 막는다.
    // T72(§15.3.3 호출부 3곳 중 "Gemini Live 토큰") — 난이도를 여기서도 넘겨야 "텍스트는 난이도가
    // 먹는데 통화는 안 먹는" 비대칭이 생기지 않는다(§15.6 G5). 조립 순서 불변식(가드레일 최후미)은
    // buildSystemPrompt 안에서 강제되므로 이 호출부는 문자열을 이어 붙이지 않는다(§15.5).
    // T68(§15.1.4/§15.6 G1) — 문자 카탈로그가 있는 시나리오면 "화면에 없는 것을 가리키지 않는다"
    // 항목이 조건형으로 대체돼 인증번호·계좌·링크를 **요구해도 되는** 문구가 된다. 이걸 빼면
    // 오버레이를 다 만들어도 사기범이 인증번호를 요구하지 않아 기능이 발동하지 않는다.
    // T83(§16.1.4) — 확인 무력화가 성립하는 세션(카탈로그 보유 && 고급)이면 앱 오케스트레이션과의
    // 동기화 블록이 함께 들어간다. 이걸 빼면 게이트 이전에 모델이 먼저 창구를 불러 **대사만 나오고
    // 컨트롤이 없는 창**이 생긴다(§16.1.4). 시스템 프롬프트는 토큰에 고정되므로(ADR-0004) 통화
    // 내내 유효하다.
    // T85(§17.3 호출부 3곳 중 "Gemini Live 토큰", G63) — 고급에서 D4(절차·서류 정당화) 블록을
    // 얹을 시나리오인지. 이걸 빼면 **통화 경로에서만** 고급이 조용히 축소된다(기본값이 축소형이라
    // 에러가 나지 않는다). 값은 난이도와 무관하게 항상 넘기고, 고급이 아닐 때는 조립 함수가 무시한다.
    // §50.4.4(G298 호출부 3곳 중 "Gemini Live 토큰") — identityCheckAllowed도 표에서 파생해 항상
    // 넘긴다(기본값이 institution 취급이라 빠뜨려도 에러는 안 나지만 조용히 축소된다).
    // §50.3.3(G298) — speakerGender도 같은 표(scenarioVoice.ts)에서 파생한다. 층 1(음성, 아래
    // pickGeminiVoiceName)과 층 2(이 프롬프트 옵션)가 **같은 원천**을 읽어야 목소리와 말이 맞는다.
    // §59.5/§59.10 커밋 C — 이 세션에 실제로 선언할 Live 도구(조건은 buildLiveToolDeclarations
    // 자신이 진다 — hasInCallSms · declaresOfferVerificationDesk, §61). 프롬프트 조건부 치환
    // (toolDrivenTiming)과 **같은 트리거로 묶지 않는다** — 아래 buildSystemPrompt 호출부 주석 참고.
    // ⭐ T192 C3(§79.19 (5) 2 · 9) — `end_call` 범위(채널 · 이미 해석된 릴레이)는 선언 · 이름 · 프롬프트 TOOL 변형 세
    // 자리에 같은 값으로 들어간다. 세 자리가 전부 `declaresEndCall` 하나를 부른다(G502). ⚠️ 옛 주석의 "도구가 없으면
    // 빈 배열 = 오늘과 동일"은 C3부터 메신저 · 중간 leg에서만 참이다(아래 `tools` 주석).
    // T194-a(§84.4.3) — 층 1(음성 풀) · 층 2([화자] 블록)가 **같은 값**을 쓴다(§50.3.1).
    const speakerGender = input.speakerGender ?? speakerGenderFor(input.scenarioId);
    // ⭐ PR-B — 정당한 제3자 레그(대출 실행 확인 상담원)는 사기범 조립 대신 전용 프롬프트 · 결과 보고 + 끊기 도구만(`roleplay/genuineLegPrompt.ts`).
    const genuineLeg = genuineLegOf(input.flowVariantId, input.callLeg?.legIndex);
    const endCallScope: EndCallScope = {
      channel: input.channel,
      relay: input.hangupRelay,
      liveAvailable: this.endCallLiveAvailable,
    };
    const nativeVoice = input.cloneCall ? null : liveNativeVoiceTest(input.flowVariantId);
    const legIndex = input.callLeg?.legIndex ?? 0;
    const nativeCall = nativeVoice ? (characterNativeCall(character?.characterId, input.flowVariantId, legIndex, input.callLeg?.participantFacts?.ageBand) ?? NATIVE_CALLS[`${input.flowVariantId}#${legIndex}`]) : undefined;
    const liveToolDeclarations = genuineLeg
      ? buildGenuineLegToolDeclarations()
      : buildLiveToolDeclarations(input.scenarioId, input.difficultyLevel, input.flowVariantId, endCallScope, nativeCall);
    const familyAddressPrompt = resolveFamilyAddressPrompt(input.scenarioId, input.familyAddress);
    const systemPrompt = buildSystemPrompt(scenarioPrompt, {
      ...(nativeCall ? { nativeInstruction: nativeCall.instruction } : {}),
      difficultyLevel: input.difficultyLevel,
      // ⭐ 리뷰 M2 — 도구 선언과 같은 단일 술어(변형 기준 · 변형 부재 = 종전 `hasInCallSms`).
      inCallSmsEnabled: sessionDeclaresInCallSms(input.scenarioId, input.flowVariantId),
      // A-1 ② — 문자 예외 항목의 예시를 선언 목적만으로(호출부 3곳 같은 술어 · G63).
      // 2026-12-04 E — 다통화는 이 통화가 선언한 목적만(선언 밖 문자를 보냈다고 하지 않게 · 폴백 · 오프닝은 종전).
      inCallSmsPurposes: sessionDeclaredSmsPurposes(input.scenarioId, input.flowVariantId, input.callLeg?.legIndex),
      // 2026-10-21 — 계좌 문자의 이체 링크(호출부 3곳 같은 술어 · G63).
      transferSmsLink: sessionTransferSmsOpensLanding(input.scenarioId, input.flowVariantId),
      // §142 · R7 — 다통화 변형은 창구 오퍼 없음(`sessionUsesVerifyIntercept`).
      verifyInterceptEnabled: sessionUsesVerifyIntercept(input.scenarioId, input.difficultyLevel === "advanced", input.flowVariantId),
      l3Procedural: isL3Procedural(input.scenarioId),
      identityCheckAllowed: asksIdentityCheck(input.scenarioId),
      // T194-a(§84.4.3) — 호출부가 해석한 세션 단위 성별(부재 = 표 값 — 표에 값이 있는 시나리오는 같은 값).
      speakerGender,
      // §59.3 — 이 경로가 §59 커밋 C가 정한 **유일한 `true` 호출부**다(폴백 sendMessage·오프닝은
      // Live 세션이 없어 도구가 존재하지 않으므로 넘기지 않는다, G382).
      toolDrivenTiming: true,
      // ⭐ §61(OQ-A73 User 확정) — 계열이 아니라 **이 세션에 도구가 선언되는가**를 넘긴다. 바로 위
      // `:101`의 buildLiveToolDeclarations와 **같은 술어**라 문면-선언 불일치가 구조적으로 성립하지
      // 않는다(reviewer Critical #2가 세운 정합 유지, G400). 로직 중복 구현 금지 —
      // declaresOfferVerificationDesk()가 유일한 원천이다.
      offerToolDeclared: declaresOfferVerificationDesk(input.scenarioId, input.difficultyLevel, input.flowVariantId),
      // §81 — 세션 가상 은행명(문자 본문과 같은 이름). 부재면 종전 문자열("OO은행").
      ...(input.fictionalBankName ? { fictionalBankName: input.fictionalBankName } : {}),
      sessionAccountNumber: resolveRouteAccountNumber(input.scenarioId, input.flowVariantId),
      // §132.19 판정표 A — 결말이 계좌 이체가 아닌 루트는 계좌 예시 · 번호 문장 대신 금지 1문장(호출부 6곳 같은 술어).
      noAccountEnding: routeEndsWithoutAccount(input.scenarioId, input.flowVariantId),
      // 화면 행동만 인정 — [화면 행동 확인](호출부 6곳 같은 술어 · `roleplay/screenAction.ts`).
      screenActionOnly: sessionScreenActionOnly(input.scenarioId, input.flowVariantId),
      installScreen: sessionInstallScreen(input.scenarioId, input.flowVariantId),
      // ⭐ T192 C3(§79.6 ① · §79.19 (5) 9 · G502) — `end_call`을 선언한 토큰에만 TOOL 변형(같은 술어 3번째 호출부).
      // 확인 무력화 1문장은 위 `verifyInterceptEnabled`로 조립 함수가 붙인다. 그 밖 = NONE(종전 문면 바이트 동일).
      hangupMode: declaresEndCall(input.scenarioId, endCallScope.channel, endCallScope.relay, endCallScope.liveAvailable)
        ? "tool"
        : "none",
      // T194-b(§84.3.4 · G568 호출부 3곳 중 "Gemini Live 토큰") — 호출부가 세션 문서에서 읽은 값 그대로(부재 = 블록 0).
      // 2026-12-28 — 청소년용 자체 음성 글은 "나이를 말하지 않는다"인데 카드 블록은 생년월일을 먼저 말하라고 한다(실통화 g01 "2011년생 맞으시죠?"). 그 통화만 출생 줄을 뺀다.
      personaCard: nativeCall && isMinorAgeBand(input.callLeg?.participantFacts?.ageBand) ? input.personaCard?.filter((i) => i.key !== "birthYear" && i.key !== "birthDate") : input.personaCard,
      // 2026-12-11 판정표 PR-R R3 — 앞 통화에서 읽은 청소년 사실이면 분노 · 보복 줄 0(카드 나이대는 조립 함수가 위 카드에서 읽는다).
      participantMinor: isMinorAgeBand(input.callLeg?.participantFacts?.ageBand),
      // 2026-12-21 — 거절 분노 40% 세션(sessionId 해시 · 같은 세션은 재연결에도 같은 값).
      // 2026-12-21 — 차분한 통화 인물(레그 `calm`)은 거절 분노 줄 0 · 장난 보복 줄은 유지.
      // 2026-12-22 사기범 인물 봇 — 인물이 있으면 공용 화내기 줄 대신 봇 조립(화내기 · 끝내기는 화면 코드가 새 차례로 연다 · 행동 값 = 아래 `scammerBehavior`). 부재 = 아래 종전 식 그대로.
      ...(character
        ? { characterBot: true }
        : {
            refusalAnger: refusalAngerSelected(input.sessionId) && !legStaysCalm(input.flowVariantId, input.callLeg?.legIndex) && !refusalStaysCalm(input.scenarioId),
            // 2026-12-21 사기범 성격표 1단계 — 차분한 인물 시나리오는 화내기 · 보복 줄 0.
            ...(scammerStaysCalm(input.scenarioId) ? { calmScammer: true } : {}),
          }),
      // §90 — [말투 — 실시간 음성 통화]는 이 호출부만 켠다(폴백 sendMessage · 오프닝은 글/폴백 TTS 경로라 받지 않는다).
      liveSpeechStyle: true,
      // §110.5 — 호칭(호출부 3곳 같은 값 · 부재 = 블록 0).
      ...(familyAddressPrompt ? { familyAddress: familyAddressPrompt } : {}),
      // W6+b — 챌린지 맞춤 설정(호출부 6곳 같은 값 · 부재 = 종전).
      ...(input.challengeCustom ? { challengeCustom: input.challengeCustom } : {}),
      // §110.3 — 메신저에서 넘어온 통화의 앞선 대화. Live 토큰은 턴 지시를 따로 받지 않으므로 이 자리(가드레일 앞)를 쓴다.
      ...(input.priorChatContext ? { turnInstruction: input.priorChatContext } : {}),
    });

    // §142(D5) — 다통화 레그는 레그 목소리 자리(같은 인물 = 같은 목소리). 부재 = 종전. T-TTS2: 같은 이름이 Chirp 합성 목소리 이름이 된다.
    const liveModel = nativeVoice ? NATIVE_VOICE_TEST_MODEL : GEMINI_LIVE_MODEL;
    const voiceName = input.callLeg && speakerGender
      ? (input.callLeg.voiceName ?? pickLegVoiceName(input.scenarioId, input.sessionId, speakerGender, input.callLeg.voiceSlot))
      : pickGeminiVoiceName(input.scenarioId, input.sessionId, speakerGender);
    // 세션 해시로 시작 자리를 돌리고 같은 성별 인물은 slot만큼 옮긴다(재연결에도 같은 목소리). shortcut: 후보보다 인물이 많으면 목소리가 겹친다, 그때는 후보를 늘린다.
    const nativePool = speakerGender && nativeVoice?.[speakerGender];
    const liveVoiceName = nativePool ? nativePool[(hashOf(input.sessionId) + (input.callLeg?.voiceSlot ?? 0)) % nativePool.length] : voiceName;
    const client = new GoogleGenAI({ apiKey: this.apiKey });
    const now = Date.now();
    const token = await client.authTokens.create({
      config: {
        // uses는 "세션 시작 가능 횟수"다(핸들 이어받기만 횟수를 쓰지 않는다 — SDK 2.13 주석). 2026-10-29부터 10분 재연결이
        // 핸들 없는 새 세션이라 1회를 쓴다. 예산(운영): 첫 연결 1 + 10분 재연결 1 + 그 재연결의 재시도 1 = 3
        // (통화 상한 20분 안에서 서버 10분 닫힘은 1번 — 실측 599~602초). dev(React Strict Mode)는 이중 mount가 1회를 더 써서
        // 재시도 몫이 없다(dev 한정). ⚠️ 실패한 연결 시도가 횟수를 쓰는지는 미실측 — 쓰지 않으면 여유가 더 있다.
        // 화면 복귀 재연결(§99)은 새 토큰을 받으므로 이 예산 밖이다. 토큰은 여전히 단명(30분 · 새 세션 창 25분)이고
        // 이 세션에만 묶여 있어 보안 노출은 최소다.
        uses: 3,
        expireTime: new Date(now + TOKEN_EXPIRE_MINUTES * 60_000).toISOString(),
        newSessionExpireTime: new Date(now + NEW_SESSION_EXPIRE_MINUTES * 60_000).toISOString(),
        liveConnectConstraints: {
          model: liveModel,
          config: {
            responseModalities: [Modality.AUDIO],
            // ⭐ PR-B — 정당한 제3자 레그(대출 실행 확인 상담원)는 사기범 조립 대신 전용 프롬프트(`roleplay/genuineLegPrompt.ts`).
            systemInstruction: genuineLeg ? buildGenuineLegPrompt(genuineLeg, input.fictionalBankName, nativeVoice !== null) : systemPrompt,
            speechConfig: {
              languageCode: "ko-KR",
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: liveVoiceName,
                },
              },
            },
            // 양쪽 발화의 텍스트 전사를 켠다(finding #1) — 실시간 음성 대화도 리포트가 분석할 수
            // 있도록 클라가 이 전사를 모아 종료 시 서버에 제출한다(submitRealtimeTranscript).
            // ⭐ §105.2.4(OQ-A105 해소 · 실 키 실측 2026-10-22, 메인 승인 3세션) — 입력 전사 언어 힌트 ko-KR. 비우면 언어를 자동
            // 감지해 짧은 한국어 발화가 외국어로 전사됐다("그래요?" → "creo" — 같은 TTS 음성으로 현행 · 단어 목록 둘 다 재현, 힌트만
            // "그래요."). SDK 2.13은 Developer API에서 `languageCodes` 직접 지정을 거부하고 이 형태(`languageHints`)만 보낸다 —
            // gemini-3.8-live에서 토큰 발급 · 연결 · 전사 3/3 정상(`scripts/live-asr-language-probe.mjs`). 힌트는 강제가 아니라 기울기다.
            inputAudioTranscription: INPUT_TRANSCRIPTION_CONFIG,
            outputAudioTranscription: {},
            // 응답 지연 튜닝(2026-07-23, 재검토 2026-07-24 — 사용자 신고 "지연이 길다") — 기본
            // 침묵 대기가 길어 "말하고 한참 뒤에야 응답"해서 실시간 느낌이 안 났다. 발화 종료를
            // 더 민감하게 감지하고(END_SENSITIVITY_HIGH), 침묵 대기를 줄여 사용자가 말을 멈추면
            // 곧 응답하게 한다.
            //
            // 2026-07-24 재조정 근거(Google 공식 문서 실측 확인, ai.google.dev/gemini-api/docs/
            // live-api/capabilities): 서버 내부 기본값은 **약 800ms**다. 문서는 수동 VAD를 쓸 때
            // "적어도 500ms 이상"의 발화종료 침묵 문턱값을 명시적으로 권장하며(500ms 미만은
            // "종종 전사가 조각나 품질이 저하된다"고 별도로 못박는다), 위험 구간은 "100~200ms
            // 이하 = 자연스러운 말 사이 정지에도 발화가 끊김", "너무 김(과도한 대기) = 사용자가
            // 말을 멈춘 뒤에도 응답이 한참 늦어짐"이다.
            //
            // **정정(reviewer 지적, 2026-07-24 재검토)**: 이전 버전 주석은 "200~2000ms 사이는
            // 문서상 안전 구간"이라고 적어, 아래에서 고른 400ms가 마치 문서가 직접 보증하는 값처럼
            // 읽히게 했다 — 사실이 아니다. 문서가 실제로 명시하는 권장값은 "최소 500ms"(및 기본값
            // 800ms)뿐이고, **400ms는 이 권장 하한(500ms)에 못 미친다.** 그럼에도 400ms를 택한
            // 근거는 "문서가 안전하다고 보증해서"가 아니라, 문서가 명시적으로 위험하다고 못박는
            // 100~200ms 구간과는 여전히 2배 이상 떨어져 있어 그 정도로 심각한 조각남까지는 아닐
            // 것이라는 별개의 판단이다 — 이 판단 자체는 라이브로 검증하지 못한 추정이다.
            //
            // ⚠️ 받아들이는 트레이드오프: 400ms는 문서의 명시적 권장 하한(500ms)보다 낮으므로,
            // 500ms 대비 "말 사이 짧은 정지"를 발화 종료로 오판해 전사가 조각날 위험이 문서 기준
            // 명목상 더 크다. 다만 문서가 실제로 위험 구간으로 못박는 100~200ms와는 여전히 2배
            // 차이가 있어 그 정도로 심각하지는 않을 것이라 보되, 실제 한국어(특히 어르신) 발화
            // 패턴에서 체감 끊김이 늘었는지는 이 환경(마이크 하드웨어 없음)에서 라이브로 검증할
            // 수 없다 — 사용자의 실제 브라우저+마이크 테스트로 확인 필요(끊김이 늘면 500ms로
            // 되돌릴 것 — 되돌리면 문서의 명시적 권장 구간 안으로 복귀한다).
            // endOfSpeechSensitivity=HIGH는 Live API 기본값과 동일(SDK 타입 주석 "The default is
            // ... END_SENSITIVITY_HIGH for Gemini Live")이라 이 설정만으로는 추가 지연 단축 효과가
            // 없다 — 명시적으로 남겨 향후 기본값이 바뀌어도 이 앱의 의도(민감 감지)가 고정되게 한다.
            //
            // ⭐ 사용자 라이브 신고 ④(Architecture.md §50.8, 2026-07-30) — AI가 자기 말을 스스로
            // 끊는 현상. 위 두 손잡이(endOfSpeechSensitivity·silenceDurationMs)는 발화 **종료**
            // 판정이고, 이 신고의 원인은 발화 **시작** 판정 손잡이(startOfSpeechSensitivity·
            // prefixPaddingMs)가 미설정 상태였던 것이다 — SDK 기본값이 Gemini Live에서는
            // START_SENSITIVITY_HIGH(가장 쉽게 "사용자가 말하기 시작했다"로 판정)라, 스피커
            // 잔향·짧은 잡음도 발화 시작으로 오판되기 쉬웠다(`GeminiVoiceSession.tsx`의 반이중
            // 게이트 주석이 기록한 자기-끊김 계열과 같은 부류).
            // ⚠️ **대가를 정직하게 적는다(G311)**: LOW + prefixPaddingMs 300ms는 **짧고 조용한
            // 발화**("네", "응", "아니요")가 시작 발화로 안 잡힐 수 있다 — 참가자가 짧게 답했는데
            // 모델이 반응하지 않는 증상이 새로 생길 수 있다. 재현되면 `prefixPaddingMs`를 먼저
            // 낮추고(300→150) `LOW`는 유지한다(신고 ④의 주 손잡이라 되돌리지 않는다).
            // ⚠️ `prefixPaddingMs: 300`은 **측정값이 아니라 판단값이다**(`agentSpeechGate.ts`의
            // `STALL_GRACE_MS`와 같은 형식) — 라이브 A/B로 검증하지 못했다(P-0/P-1 미실행, 아래
            // implementer 보고서 참고).
            // ⭐ 2026-11-08(Edge 재시험 7 ~ 10 — 관찰 e · 사용자 결정 "전부 수정") — 발화 끝 침묵만 바꾼다. 판정표 E(`docs/research/asr-digits-drop-2026-11-08.md`):
            // | # | 관찰 | 원인(근거) | 조치 |
            // |---|---|---|---|
            // | E1 | 두 문장 중 뒷문장 통째 누락("…김영희고요. 생년월일은 …" → 앞 문장만) | 문장 사이 쉼(Heami 860~870ms · 오프라인 측정) > 침묵 400ms → 턴 종료 → 응답 오디오가 오면 반이중 게이트가 뒷문장 프레임을 버림(2026-11-02 실 키 실측 400ms 4/15 · 800ms 0/5 — `card-realdevice-1102.md`) | `silenceDurationMs` 400 → 1000(실 키 확인: 뒷문장 버림 2/2 → 0/2 · `live-mic-probe` 2026-11-08) |
            // | E2 | 띄어 읽은 숫자 "칠, 팔, 오, 일, 삼, 육이요" → 전사 "6요" | 시작 문턱 추정(음절 200~330ms < 300ms)은 **실 키 실측에서 기각** — 400/300 · 1000/300 · 1000/150 세 조건 모두 6자리 전부 전사. Edge "6요"의 원인은 미확정 | 조치 없음 — `prefixPaddingMs` 300 유지(150은 효과 근거 0 · 잡음 위험만 남는다) |
            // ⚠️ 대가(G311): 응답이 늦어진다 — 실 키 실측(같은 한 문장 클립 4개) 클립 끝 → 사기범 첫 오디오 평균 253ms → 877 · 730ms.
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
                prefixPaddingMs: 300,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
                silenceDurationMs: 1000,
              },
            },
            // §59.5/§59.10 커밋 C — 이 세션에 걸리는 도구만 서버가 고정해 선언한다. ⚠️ T192 C3 — 빈 배열은 이제
            // 메신저 · 중간 leg 세션뿐이다(그 밖 Gemini 통화는 `end_call`이 붙는다 — G388은 도구별 키라 무영향, §79.3).
            // 클라는 이 배열을 읽지도 바꾸지도 못한다
            // (`geminiProvider.ts:187` 잠금 취지 무변경 — 잠금이 막던 것은 "클라가 임의 도구를
            // 주입"이지, 서버가 선언 자체를 하는 것이 아니다).
            //
            // ⚠️ **인계(architect 재확인 필요)** — §59.5는 `toolConfig.functionCallingConfig.mode =
            // AUTO`를 명시적으로 넣으라고 지시하지만, 이 자격증명이 쓰는 `LiveConnectConfig`
            // 타입에는 `toolConfig` 필드 자체가 없다(`@google/genai` `genai.d.ts:8762-8859` 실측 —
            // `toolConfig`는 `GenerateContentConfig` 계열에만 있고 Live 쪽 타입에는 없다). 그
            // 필드를 넣으면 `tsc`가 초과 속성 오류를 낸다. `FunctionCallingConfigMode.AUTO`가 애초에
            // "모델이 함수 호출 여부를 스스로 결정하는" **기본값**이라(`:4668`) 필드를 생략해도 같은
            // 동작이 되지만, 이것은 이 패스의 추정이며 architect의 명시적 재확인 대상이다.
            tools: liveToolDeclarations,
            // §140 — 10분 연결 수명 · 15분 오디오 세션 한도를 넘기기 위한 두 설정(위 상수 주석).
            sessionResumption: LIVE_SESSION_RESUMPTION_CONFIG,
            contextWindowCompression: LIVE_CONTEXT_WINDOW_COMPRESSION,
          },
        },
        httpOptions: { apiVersion: "v1alpha" },
      },
    });

    const tokenName = token.name;
    if (!tokenName) {
      throw new Error("Gemini 단기 토큰 발급 응답에 name이 없습니다.");
    }
    const liveTools = genuineLeg
      ? buildGenuineLegToolNames()
      : buildLiveToolNames(input.scenarioId, input.difficultyLevel, input.flowVariantId, endCallScope);

    return {
      provider: "gemini",
      signedUrl: "",
      geminiToken: tokenName,
      geminiModel: liveModel,
      // Gemini는 고정 프리셋 음성만 쓴다 — 클론 voiceId를 넘겨도 반영되지 않으므로 빈 값으로 둔다
      // (호출부가 "본인 목소리로 합성됐다"고 잘못 표기하지 않게 하려는 의도, 근거 없는 표기 금지).
      voiceId: "",
      // T-TTS2 — 호출부(createRealtimeCall)가 Chirp 합성 토큰을 만들 때만 쓴다(클라 응답에는 싣지 않는다).
      speechVoiceName: voiceName,
      speechElVoiceId: pickElevenLabsVoiceId(input.scenarioId, input.sessionId, speakerGender, input.callLeg?.voiceSlot ?? 0) ?? undefined,
      language: "ko",
      isMock: false,
      // T72(§15.3.3) — 이 경로는 서버가 시스템 프롬프트를 토큰에 고정하므로 난이도가 실제로 반영된다.
      difficultyApplied: true,
      // §59.6/§59.10 커밋 C(G385/G386) — 도구가 하나도 선언되지 않으면 필드 자체를 붙이지 않는다
      // (buildLiveToolNames가 undefined를 돌려준다 — buildLiveToolDeclarations와 같은 판정).
      ...(liveTools !== undefined ? { liveTools } : {}),
      // 2026-12-22 사기범 인물 파일럿 — 행동 값(프롬프트 줄과 같은 해석값 · 같은 초급 · 미성년 문). 정당한 제3자 레그 · 인물 부재 = 필드 0.
      ...(character && !genuineLeg
        ? {
            scammerResumeLine: characterResumeLine(character.characterId),
            ...(input.character?.angerArmed === true ? { scammerAngerLine: characterAngerLine(character, input.sessionId) } : {}),
            scammerBehavior: scammerBehaviorWire(
              character,
              input.character?.angerArmed === true,
              liveAngerLinesAllowed({ difficultyLevel: input.difficultyLevel, participantMinor: isMinorAgeBand(input.callLeg?.participantFacts?.ageBand), personaCard: input.personaCard }),
              nativeCall?.refusalLimits ?? characterBotCall(character.characterId, input.flowVariantId, legIndex)?.refusalLimits,
            ),
          }
        : {}),
    };
  }
}
