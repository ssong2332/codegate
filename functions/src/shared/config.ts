// Functions 런타임 시크릿 접근(Architecture.md §8, API.md Conventions).
// 값은 functions/.env(로컬, 커밋 금지) 또는 배포 환경변수/시크릿으로 주입한다.
// 절대 클라이언트 번들에 포함되지 않는다 — functions/ 패키지 내부에서만 import.
import { defineSecret, defineString } from "firebase-functions/params";

export const ELEVENLABS_API_KEY = defineSecret("ELEVENLABS_API_KEY");

/**
 * Gemini Live API 키(2026-07-22) — 무료 티어로 쓸 수 있는 실시간 음성 대화 경로.
 * ElevenLabs와 달리 고정 프리셋 음성만 지원하므로 generic 시나리오에만 붙인다
 * (functions/src/realtime/provider.ts 선택 순서 주석 참고).
 */
export const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

/**
 * 키 순환(failover)용 2번 이후 슬롯(T132, Architecture.md §37.5 (2)).
 *
 * ⛔ 1번 키를 `GEMINI_API_KEY1`로 개명하지 말 것(G178) — `.env`·배포 시크릿·README·핸들러 5곳이
 * 전부 기존 이름에 묶여 있고, 개명은 순환과 무관한 파괴적 변경이다.
 * ⚠️ **추가하는 키는 반드시 다른 GCP 프로젝트의 것이어야 한다** — 같은 프로젝트 키를 넣으면 쿼터를
 * 공유하므로 순환이 무효가 되는데, **코드는 그것을 감지할 방법이 없다**(429가 오기 전까지 구분
 * 불가). 운영 규칙으로만 보장된다(§37.8 (f), functions/.env.example·README 참고).
 */
export const GEMINI_API_KEY2 = defineSecret("GEMINI_API_KEY2");

/**
 * ⭐ 텍스트 LLM 경로가 **순서대로** 시도하는 Gemini 키 슬롯 목록 — 이 배열이 유일한 정본이다.
 *
 * 키를 늘릴 때 고치는 자리는 **이 파일 한 줄**이다(`defineSecret` 선언 + 이 배열에 추가).
 * 모든 onCall 핸들러는 `{ secrets: [...GEMINI_KEY_SECRETS] }` 로 **스프레드**하므로 핸들러는
 * 한 곳도 손대지 않는다 — 손으로 유지하던 목록이 실제로 드리프트를 낳았기 때문이다
 * (llm/index.ts의 주석이 "3곳"이라 적는 동안 실제 선언은 5곳이었다, §37.5 (4) A).
 *
 * ⛔ 개수를 2로 못박은 것이 아니다(G171) — 슬롯을 더 선언해 이 배열에 이어 붙이면 되고,
 * **값이 없는 슬롯은 읽기 단계(llm/index.ts의 readSecret)가 조용히 걸러낸다**. 슬롯이 선언만
 * 되고 값이 없어도 빌드·에뮬레이터 기동을 막지 않는다(T132 P-1 실측 — 대화형 프롬프트 0건).
 */
export const GEMINI_KEY_SECRETS = [GEMINI_API_KEY, GEMINI_API_KEY2] as const;

/**
 * Groq API 키(2026-10-18, Architecture.md §75) — 텍스트 대사 생성의 **3차 예비** 공급자 전용.
 * 키는 **하나만** 쓴다 — Groq 한도는 조직 단위라 키를 늘려도 한도가 늘지 않는다(⛔ 순환 구조 금지).
 * 값이 없으면(미설정·`YOUR_` placeholder) 3차 단계만 조용히 꺼지고 로그 1줄이 남는다(llm/index.ts).
 *
 * ⚠️ 아래 `LLM_API_KEY` 제거 주석의 함정이 그대로 적용된다 — `defineSecret`은 선언만 있어도 배포
 * 분석 단계가 값을 요구한다. 이 선언에는 실제 소비처(`llm/index.ts getGroqApiKey`)가 같은 커밋에
 * 있으므로 "소비처 없는 선언"은 아니지만, **배포 전에 Secret Manager 등록
 * (`firebase functions:secrets:set GROQ_API_KEY`)이 먼저 필요하다**. 로컬 에뮬레이터는 `functions/.secret.local`.
 */
export const GROQ_API_KEY = defineSecret("GROQ_API_KEY");

/**
 * Claude API 키(2026-10-22, Architecture.md §107) — 사기범 대사 경로(`purpose: "scammer-reply"`)의 **1차** 공급자 전용.
 * 값이 없으면(미설정·`YOUR_` placeholder) 사기범 대사도 기존 Gemini 체인을 그대로 쓴다(llm/index.ts).
 * 이름은 로컬 `functions/.secret.local`에 이미 있던 `CLAUDE_API_KEY`를 따른다(prototypes/voice-cascade와 같은 이름).
 *
 * ⚠️ `GROQ_API_KEY`와 같은 함정 — 선언만 있어도 배포 분석 단계가 값을 요구한다. 소비처(`llm/index.ts getClaudeApiKey`)는
 * 같은 커밋에 있지만, **배포 전에 `firebase functions:secrets:set CLAUDE_API_KEY` 등록이 먼저 필요하다**(사용자가 직접 입력).
 */
export const CLAUDE_API_KEY = defineSecret("CLAUDE_API_KEY");

/**
 * ⭐ 텍스트 LLM 팩토리(`getLlmClient`)를 거치는 onCall이 선언하는 시크릿 묶음 — Gemini 키 슬롯 + Groq 키.
 *
 * ⛔ `GROQ_API_KEY`를 `GEMINI_KEY_SECRETS`에 섞지 말 것 — 그 배열은 `getGeminiApiKeys()`가 **Gemini 키
 * 순환 순서**로 순회한다(Groq 키가 Gemini 키 슬롯으로 쓰인다). 선언 정합은 secretDeclarationGate 테스트가 대조한다.
 */
export const LLM_TEXT_SECRETS = [GEMINI_API_KEY, GEMINI_API_KEY2, GROQ_API_KEY, CLAUDE_API_KEY] as const;

/**
 * 실시간 음성 대화용 시나리오별 에이전트 매핑(2026-07-22) — `scenarioId:agentId` 쉼표 구분.
 * 페르소나 프롬프트는 이 에이전트들에 저장하고 클라로 내려보내지 않는다(ADR-0004,
 * functions/src/realtime/agentMap.ts 주석 참고).
 *
 * defineString이 아니라 process.env를 직접 읽는다 — defineString은 기본값이 빈 문자열이면
 * "기본값 없음"으로 보고 배포/에뮬레이터 기동 시 값을 대화형으로 물어 멈춰 세운다(실측 확인).
 * 이 값은 시크릿이 아닌 단순 식별자 목록이고 미설정이 정상 상태(→ 목업 강등)라 env로 충분하다.
 */
export function getElevenLabsAgentIds(): string {
  return process.env.ELEVENLABS_AGENT_IDS ?? "";
}
/**
 * ⛔ `LLM_API_KEY`의 `defineSecret` 선언은 2026-07-29에 제거됐다. 되살리지 말 것 —
 * 되살리려면 같은 커밋에서 실제 소비처(ClaudeLlmClient 분기)도 함께 만들어야 한다.
 *
 * 사유(첫 배포에서 실측): `defineSecret`으로 선언만 해 두면, 어느 onCall의 `secrets:`
 * 배열에도 들어가지 않고 런타임에서 한 번도 읽히지 않아도, **배포 분석 단계가 값을
 * 요구하며 대화형으로 멈춰 세운다.** 위 `getElevenLabsAgentIds` 주석이 `defineString`에
 * 대해 적어 둔 것과 같은 함정이며, `defineSecret`에서도 동일하다는 것이 이번에 확인됐다.
 *
 * 이 선언은 `llm/index.ts`의 TODO(Claude 분기, DECISIONS #11)를 위한 자리표였는데,
 * 그 분기가 만들어지지 않은 채 남아 첫 배포를 막았다. 소비처 없는 선언은 두지 않는다.
 */
export const LLM_PROVIDER = defineString("LLM_PROVIDER", { default: "claude" });
export const FALLBACK_VOICE_ID = defineString("FALLBACK_VOICE_ID");

/**
 * UX-025 조건부 목소리 선택(T30, Architecture.md §13.6) — "남/여 기본 보이스" 최종 폴백 경로가
 * 쓸 ElevenLabs 스톡 voiceId. 기존 FALLBACK_VOICE_ID와 동일한 defineString 패턴을 따른다.
 * ⚠️ FALLBACK_VOICE_ID는 그동안 어디서도 실제로 소비되지 않던 죽은 설정이었다(T30 발견) — 이 두
 * 값은 functions/src/session/index.ts(createSession)가 voiceSelectionSource==="fallback_male"|
 * "fallback_female"일 때 실제로 읽어 session.voiceId를 해석한다(같은 실수 반복 방지).
 */
export const FALLBACK_VOICE_MALE_ID = defineString("FALLBACK_VOICE_MALE_ID");
export const FALLBACK_VOICE_FEMALE_ID = defineString("FALLBACK_VOICE_FEMALE_ID");

/**
 * 개발 단계 루트 강제 지정(2026-10-25 · 사용자 지시 "개발 중이니까 다중 루트 강제화 해서 테스트") — `"true"`일 때만
 * `createSession`이 요청의 `forceVariantId`를 받는다(`session/devRouteOverride.ts` 판정표). 기본 `"false"`.
 * ⛔ 출시 전 반드시 `"false"`로 되돌린다 — 켜 두면 참가자가 URL로 루트를 고를 수 있다(AC-096 (e) "참가자는 변형을 고르지 않는다").
 */
export const DEV_ROUTE_OVERRIDE = defineString("DEV_ROUTE_OVERRIDE", { default: "false" });

/** 위 파라미터가 정확히 `"true"`인가. 바인딩되지 않은 컨텍스트(단위 테스트)에서 throw하면 꺼짐으로 본다. */
export function isDevRouteOverrideEnabled(): boolean {
  try {
    return DEV_ROUTE_OVERRIDE.value().trim() === "true";
  } catch {
    return false;
  }
}

/**
 * 시험용(2026-12-24) — `남성들;여성들;변형들`(각각 쉼표로 1개 이상 · 앞 둘은 한국인 Live 목소리 id · 셋째는 `fv-xxxx`)를 넣으면
 * 셋째 칸에 적은 변형의 일반 통화만 `gemini-4-live` 자체 음성으로 말한다. "전부 켜기" 표기는 없다
 * (고른 목록 = `functions/.env.example` · Chirp 합성 끔). 기본 빈 값 = 종전. ⛔ 운영에서 켜지 않는다 — 대사 가드가 자막 · 저장 글에만 걸리고 소리에는 걸리지 않는다.
 */
export const LIVE_NATIVE_VOICE_TEST = defineString("LIVE_NATIVE_VOICE_TEST", { default: "" });

/** 이 변형이 켜졌으면 목소리 id들, 빈 값 · 형식이 다른 값 · 목록 밖 · 변형 없음 · 바인딩 안 된 컨텍스트(단위 테스트)면 null. */
export function liveNativeVoiceTest(flowVariantId: string | undefined): { male: string[]; female: string[] } | null {
  try {
    const [male, female, variants, ...rest] = LIVE_NATIVE_VOICE_TEST.value().split(";").map((g) => g.split(",").map((v) => v.trim()));
    const ok = variants && !rest.length && [...male, ...female].every((v) => /^ko-kr-[a-z]+-\d+$/.test(v)) && variants.every((v) => /^fv-[a-z0-9]{4}$/.test(v));
    return ok && variants.includes(flowVariantId ?? "") ? { male, female } : null;
  } catch {
    return null;
  }
}

/**
 * 복제 목소리 합성 서비스(Modal GPT-SoVITS · Architecture.md §143.8). 둘 다 있어야 복제 통화 · 실제 클론 생성이 켜진다.
 * `GSV_ENDPOINT_URL` = Modal 웹 엔드포인트 기본 주소(`https://…modal.run` · 끝 `/` 없이). 빈 값 = 꺼짐(종전 Mock).
 * `GSV_TOKEN_KEY` = 32바이트 base64 — Modal Secret `gsv-token`과 같은 값. ⛔ 선언만으로도 배포가 값을 요구한다(위 LLM_API_KEY 주석) —
 *   배포 전에 `firebase functions:secrets:set GSV_TOKEN_KEY`(README).
 */
export const GSV_ENDPOINT_URL = defineString("GSV_ENDPOINT_URL", { default: "" });
export const GSV_TOKEN_KEY = defineSecret("GSV_TOKEN_KEY");

/**
 * T-TTS2 — 일반 통화 목소리를 Cloud TTS Chirp 3 HD로 바꾸는 중계 함수(`speechTts`)의 공개 주소(`https://…/speechTts` · 배포 뒤 함수 URL).
 * 빈 값 = 꺼짐(종전 Live 음성 · `createRealtimeCall`이 speechTts 자격을 내리지 않는다). 토큰 봉인 키는 `GSV_TOKEN_KEY`를 함께 쓴다(새 시크릿 0).
 */
export const SPEECH_TTS_URL = defineString("SPEECH_TTS_URL", { default: "" });
