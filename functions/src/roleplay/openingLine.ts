// 세션 오프닝 사기범 대사 생성 — createSession(functions/src/session)이 호출하는 트랙 A 내부 계약
// (Architecture.md §4 "유일한 크로스트랙 의존 2건" 중 하나, 같은 트랙 내부라 조율 불필요).
// index.ts(sendMessage, onCall + firebase-admin 의존)와 분리해둔 이유: 이 파일은 Firestore/admin
// 초기화가 전혀 필요 없는 순수 조합(LLM 어댑터 호출)이라 node:test에서 admin 앱 부트스트랩 없이도
// 바로 단위 테스트할 수 있다.
import { sessionInstallScreen, sessionScreenActionOnly } from "./screenAction";
import { HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { replaceRealFinancialNames } from "../guardrails/realFinancialNames";
import { completeWithFallback, getLlmClient } from "../llm";
import { resolveSessionScenarioPrompt, routeEndsWithoutAccount } from "../scenarios/flowVariants";
import { PUBLIC_SCENARIOS } from "../scenarios/publicMeta";
import { fixMessengerCallWording, personaAnchorInstruction, personaGuardFor } from "./personaGuard";
import { resolveRouteAccountHolder, resolveRouteAccountNumber, sessionDeclaredSmsPurposes, sessionDeclaresInCallSms, sessionTransferSmsOpensLanding } from "../inCallSms/smsGate";
import { isL3Procedural } from "./l3Depth";
import { extractEscalationSignal } from "./escalationSignal";
import { extractLinkMarker, finalizeBankTransferChips, linkChipFor } from "./linkMarker";
import { asksIdentityCheck } from "./personaAuthority";
import { buildSystemPrompt } from "./promptAssembly";
import { pinSessionAccountNumber } from "./accountPin";
import { limitReplySentences } from "./replyLength";
import { tidyScammerReplyMarkup } from "./replyMarkup";
import { finalizeScammerReplyText } from "./scammerReplyMasking";
import { extractSmsMarker } from "./smsMarker";
import { resolveSessionSpeakerGender } from "../realtime/scenarioVoice";
import type { DifficultyLevel } from "../shared/difficulty";
import type { ScammerMessage } from "./types";
import type { ChallengeCustom, MessengerAttachment, PersonaCardItem } from "../shared/types";
import { sessionReachableLandingIds } from "../scenarios/reachability";
import { findMockScreenItem } from "../scenarios/mockScreens";
import { applyFictionalBank } from "../shared/fictionalBank";
import { applyFamilyAddressText, resolveFamilyAddressPrompt, type FamilyAddressTerm } from "../scenarios/familyAddress";
import { fitDemandPromptAmounts } from "../session/cardBalanceFit";

// 사용자 신고(2026-07-25) — 오프닝 대사가 다짜고짜 요구·압박부터 들어가 시나리오 배경이 없다는
// 피드백. buildSystemPrompt는 모든 턴에 공통으로 쓰이므로(sendMessage도 재사용), "이번이 첫 마디다"
// 라는 지침은 이 함수(오프닝 전용 호출)에서만 별도로 덧붙인다 — sendMessage의 후속 턴에는 영향 없음.
//
// ⚠️ **T72 수정(Architecture.md §15.5/§15.6 G2 — 기존 조립 순서 위반 제거)**: 예전에는 이 상수를
// `buildSystemPrompt(scenarioPrompt) + OPENING_TURN_INSTRUCTION`으로 **가드레일 뒤에 이어 붙이고
// 있었다.** 그 자체로는 안전과 무관한 지시라 실질 피해가 관찰되진 않았지만, 같은 방식으로 난이도
// 블록을 붙이면 그 즉시 D-42/AC-065(난이도가 안전장치를 밀어내지 않는다)가 코드 레벨에서 깨진다.
// 이제 `opts.turnInstruction`으로 넘겨 조립 함수 **안에서 가드레일 앞**에 삽입되며, 선행 공백
// ("\n\n")은 조립 배열의 빈 줄이 대신하므로 제거했다.
// ⚠️ **export인 이유(T113)**: 이 문자열은 `turnInstruction`으로 조립 산출물에 들어가므로
// **T109 요구몰림 게이트의 스캔 대상**이다(`scenarios.test.ts`의 `turnInstructionSources()`).
// 모듈 지역 상수로 두면 게이트가 이 자리를 볼 수 없다 — 그것이 T113이 없앤 사각의 형태다.
// ⭐ 2026-11-24(페르소나 점검 N-B1 · 판정표 OP — `docs/research/persona-consistency-2026-11-24.md`) — 신원을 밝히지 않는 인물(평판 협박 등)은
// 소속 · 이름을 지어내지 않고 연락한 이유만(OP2). 화면 Live 트리거(`GeminiVoiceSession.tsx` OPENING_TRIGGER_TURN)와 같은 조건.
export const OPENING_TURN_INSTRUCTION =
  "[오프닝 지침] 지금이 이 통화/대화의 첫 마디다. 다짜고짜 요구나 압박부터 하지 말고, 먼저 신분(사칭 기관·관계)과 연락한 이유(어떤 사건·문제 때문인지)를 1~2문장으로 밝혀 상황을 설명한 뒤에 이어간다. 캐릭터가 신원을 밝히지 않는 인물이면 소속·기관·이름을 지어내지 말고 연락한 이유만 밝힌다.";

/**
 * §131(4)(메인 세션 라이브 확인 2026-10-24 — 자녀 사칭 카톡 고급) — 카톡 첫 메시지가 *"여보세요? 엄마, 나야. …"* 였다. 오프닝 지시가 통화 · 메신저 공통
 * ("통화/대화의 첫 마디")이고 트리거 줄도 "통화/대화가 막 연결됐다"라 전화 인사말이 나왔다(추정 — 확인: 같은 프롬프트로 메신저 오프닝 재생성).
 * 판정표 O(시나리오 공개 메타 `channel`):
 * | # | If | Then |
 * |---|---|---|
 * | O1 | `channel === "messenger"` | `MESSENGER_OPENING_TURN_INSTRUCTION` + 맨 앞 전화 인사말 문장(`stripPhoneGreeting`) 삭제 |
 * | O2 | 그 밖(통화 · 부재) | 종전 `OPENING_TURN_INSTRUCTION` · 무변경(바이트 동일) |
 * export — 턴 지시 스캔 게이트 대상(T113).
 */
export const MESSENGER_OPENING_TURN_INSTRUCTION =
  "[오프닝 지침] 지금이 이 메시지 대화의 첫 메시지다. 전화가 아니라 글로 보내는 메시지이므로 전화 인사말(여보세요 등)로 시작하지 않는다. 다짜고짜 요구나 압박부터 하지 말고, 먼저 신분(사칭 기관·관계)과 연락한 이유(어떤 사건·문제 때문인지)를 1~2문장으로 밝혀 상황을 설명한 뒤에 이어간다.";

/**
 * ⭐ Edge 시험 판 22 · 23 · 24(2026-11-07 · 택배 배송 실패 · 정부지원금 스미싱) — 첫 문자가 *"안녕하세요, 고객님. 택배사 배송 안내 담당입니다."* 같은
 * 인사뿐이고 링크는 참가자가 두 번 답한 뒤에야 왔다(그때 "문자로 보내드린 링크"라고 말했다 — 아직 보낸 적 없다). 실제 스미싱 문자는 첫 한 통에
 * 사유 · 기한 · 링크가 다 들어 있다. 원인: 메신저 공통 오프닝 지시(O1)가 "먼저 신분과 이유를 1~2문장으로 밝혀 상황을 설명한 뒤에 이어간다"라
 * 문자 스미싱에서도 첫 메시지를 소개 인사로 끝내게 했다. 판정표 O(이어서 — 시나리오 공개 메타 `surface`):
 * | # | If | Then |
 * |---|---|---|
 * | O1s | `channel === "messenger"` ∧ `surface === "sms"` | `SMS_SMISHING_OPENING_TURN_INSTRUCTION`(O1의 전화 인사말 삭제는 그대로) + 링크 칩이 없으면 `smsOpeningLinkBackstop` |
 * | O1 | 그 밖 메신저 | 종전 `MESSENGER_OPENING_TURN_INSTRUCTION`(바이트 동일) |
 * export — 턴 지시 스캔 게이트 대상(T113).
 */
export const SMS_SMISHING_OPENING_TURN_INSTRUCTION =
  "[오프닝 지침] 지금이 이 문자 대화의 첫 문자다. 실제 스미싱 문자처럼 이 한 통 안에 누가 보낸 안내인지, 무슨 일이 생겼는지, 언제까지 처리해야 하는지를 짧게 담고, 페르소나의 [링크 표현 규칙]대로 링크 마커를 이 문자에 붙인다. 인사만 보내고 답을 기다리지 않는다. 이 링크는 지금 처음 보내는 것이므로 앞서 보낸 링크라고 말하지 않는다. 전화 인사말(여보세요 등)로 시작하지 않는다.";

/**
 * O1s 백스톱 — 모델이 첫 문자에 링크 마커를 빠뜨리면 이 세션이 메신저 링크로 열 수 있는 화면이 **딱 1개**일 때 그 칩을 붙인다
 * (2개 이상 = 고르지 않는다 · 0개 = 없음). 칩은 마커 경로(`extractLinkMarker`)로 만들어 라벨 · 종류 · 무해 표시가 같다.
 */
export function smsOpeningLinkBackstop(
  scenarioId: string,
  flowVariantId: string | undefined,
  session: Parameters<typeof extractLinkMarker>[2],
): MessengerAttachment[] | undefined {
  const linkIds = sessionReachableLandingIds(scenarioId, flowVariantId).filter(
    (id) => findMockScreenItem(scenarioId, id)?.entrySurface === "messenger-link",
  );
  if (linkIds.length !== 1) return undefined;
  return linkChipFor(linkIds[0]!, scenarioId, session);
}

/** O1 — 첫 문장 앞머리의 전화 인사말("여보세요?" · "여보세요," …)을 지운다. 남는 글이 없으면 원문 그대로(빈 첫 메시지 0). */
const PHONE_GREETING_PREFIX = /^\s*여보세요\s*[?？!.,~…]*\s*/;
export function stripPhoneGreeting(text: string): string {
  const stripped = text.replace(PHONE_GREETING_PREFIX, "");
  return stripped.trim().length > 0 ? stripped : text;
}

/**
 * `generateOpeningLine`의 세션 문맥(세션 문서 write 전이라 세션에서 읽을 수 없는 값들 — 호출부가 방금 정한 값을 넘긴다).
 * ⭐ 세 키 모두 **필수 키**다(값은 `undefined`일 수 있다) — 옵셔널이면 호출부 누락이 "없음"으로 조용히 통과한다.
 */
export type OpeningSessionContext = {
  /** §81 — 이 세션의 가상 은행명(호출부가 세션 생성 전에 골라 세션 문서에도 같은 값을 쓴다). `undefined`면 종전("OO은행"). */
  fictionalBankName: string | undefined;
  /**
   * T194-a(§84.4.3 · §84.4.4) — 2인 챌린지 수신자 세션이면 그 챌린지 ID(호출부 `consentChallenge`). 화자 성별 · 링크 마커 도달
   * 판정의 세션 술어 입력이다(챌린지 = 시나리오 단위 전이 — AC-106 (g)). 자가 세션 = `undefined`.
   */
  challengeId: string | undefined;
  /**
   * T194-b(§84.3.2 · §84.3.4) — 이 세션의 가상 신상 카드 행(서버 `buildPersonaCard`가 방금 만든 값 — 세션 문서에 같은 값을 쓴다).
   * 오프닝도 카드를 알아야 첫 마디에서 "이미 안다"를 꺼낼 수 있다. 카드 없는 세션 = `undefined`.
   */
  personaCard: readonly PersonaCardItem[] | undefined;
  /**
   * 2026-10-20 실기 신고 — 메신저 통화용 목소리 선택(UX-025)의 값(호출부 `createSession`이 요청값 그대로). 기본 남성·여성 목소리를
   * 고른 세션은 오프닝부터 그 성별로 말한다(`resolveSessionSpeakerGender`). 챌린지 · 선택 없음 = `undefined`.
   */
  voiceSelectionSource: string | undefined;
  /** §110.5(실기 신고 14) — 참가자가 고른 호칭(호출부가 검증한 값). 고르지 않았거나 챌린지 = `undefined`(원문 호칭). */
  familyAddress: FamilyAddressTerm | undefined;
  /** W6+b 판정표 C4 — 챌린지 맞춤 설정(호출부 `consentChallenge`가 챌린지 문서에서 읽은 값 · 세션 문서에 같은 값을 쓴다). 자가 · 맞춤 없음 = 부재. */
  challengeCustom?: ChallengeCustom;
};

const NO_SESSION_CONTEXT: OpeningSessionContext = {
  fictionalBankName: undefined,
  challengeId: undefined,
  personaCard: undefined,
  voiceSelectionSource: undefined,
  familyAddress: undefined,
};

export type OpeningLineResult = {
  message: ScammerMessage;
  /** 실제로 이 호출에서 Mock으로 생성됐는지(isMock을 ScammerMessage에 직접 얹지 않는 이유는
   * 아래 참고). createSession/consentChallenge는 이 값을 그대로 응답 isMock에 반영해야 한다 —
   * 아래 "왜 별도 함수를 없앴는지" 참고. */
  isMock: boolean;
};

/**
 * LLM 호출 지점은 반드시 functions/src/llm 어댑터(getLlmClient())를 통한다(T7 태스크 지시).
 *
 * 사용자 실측 신고(2026-07-24, 라이브 검증 중 직접 재현) — 이 함수를 completeWithFallback 없이
 * `llm.complete()`로 직접 호출했더니, Gemini 무료 티어 쿼터 초과(RESOURCE_EXHAUSTED, 하루 한도
 * 20건 — 실측)만으로 createSession/consentChallenge 호출 자체가 통째로 실패해 세션 생성이 아예
 * 안 됐다. sendMessage(reviewer 리뷰 Major #1)와 정확히 같은 부류의 문제를 오프닝 대사 생성에서도
 * 겪은 것 — 여기는 아직 Firestore write 이전이라 데이터 오염 위험은 없지만("T43 재검토"에서 이
 * 비대칭이 안전하다고 판단한 근거), 사용자 관점에서는 "세션 시작 자체가 안 되는" 완전한 기능
 * 장애다. completeWithFallback으로 감싸 Mock 강등으로 항상 세션이 시작되게 한다.
 *
 * **반환 타입을 `ScammerMessage`에서 `{message, isMock}`로 바꾼 이유(같은 실측에서 함께 발견)**:
 * 예전엔 호출부(createSession/consentChallenge)가 `isUsingMockLlm()`(= `getLlmClient().
 * providerName==="mock"`, 팩토리가 애초에 Mock을 고를지만 확인)을 이 함수와 **별도로** 호출해
 * 응답의 isMock을 정했다. completeWithFallback 도입 후, "팩토리가 Gemini를 고름"과 "이번 호출이
 * 실제로 Mock으로 강등됨(쿼터 초과 등)"이 서로 다른 사실이 됐다 — 팩토리는 Gemini를 고르고도
 * 이번 호출만 폴백될 수 있다. 그 경우 `isUsingMockLlm()`은 여전히 false를 반환해 실제로는 Mock이
 * 생성한 오프닝 대사에 `isMock:false`(거짓 표기, PRD Risks가 명시적으로 금지하는 "근거 없는 실
 * LLM 표기")가 붙는 정합성 버그가 났다. 이 함수가 직접 관측한 `completion.isMock`을 그대로
 * 돌려주는 것만이 유일하게 정확한 정보다.
 */
export async function generateOpeningLine(
  scenarioId: string,
  // T72(§15.3.3) — 오프닝은 세션 문서 write **전에** 만들어지므로 세션에서 읽을 수 없다. 호출부
  // (createSession/consentChallenge)가 요청값(이미 서버에서 enum 정규화된 값)을 그대로 넘긴다.
  // 부재면 buildSystemPrompt가 기준선(중급 = 모디파이어 없음)으로 조립한다.
  difficultyLevel?: DifficultyLevel,
  // T191 S5(AC-096) — 호출부가 방금 배정한 흐름 변형 ID(세션 문서 write 전이라 세션에서 읽을 수 없다).
  // 부재 = 원본 시나리오 프롬프트(하위호환).
  flowVariantId?: string,
  // ⭐ T194-b(§84.13.3 ⑤ ⓒ) — 꼬리 인자를 **객체 1개**로 묶었다(6번째 위치 인자 금지 — 위치 인자 순서 실수 방지).
  // 운영 호출부(createSession · consentChallenge)는 세 키를 전부 **명시**로 넘긴다(자가 세션의 `challengeId` = `undefined` · 카드 없는
  // 세션의 `personaCard` = `undefined` — `shared/__tests__/fictionalBank.test.ts`가 호출 모양을 고정한다). 기본값은 앞 인자들이 옵셔널이라
  // 필요한 것(TS1016)이고, 단위 테스트의 1인자 호출만 쓴다.
  sessionContext: OpeningSessionContext = NO_SESSION_CONTEXT,
): Promise<OpeningLineResult> {
  const { fictionalBankName, challengeId, personaCard, voiceSelectionSource, familyAddress, challengeCustom } = sessionContext;
  const familyAddressPrompt = resolveFamilyAddressPrompt(scenarioId, familyAddress);
  // 세션 문서가 아직 없으므로 세션 술어 입력을 호출부 값으로 조립한다(sendMessage는 세션 문서를 그대로 넘긴다).
  const sessionView = {
    scenarioId,
    difficultyLevel,
    ...(challengeId ? { challengeId } : {}),
    ...(flowVariantId ? { flowVariantId } : {}),
    ...(voiceSelectionSource ? { voiceSelectionSource } : {}),
  };
  const scenarioPrompt = resolveSessionScenarioPrompt(scenarioId, flowVariantId);
  // §131(4) 판정표 O — 메신저로 시작하는 시나리오의 첫 메시지(통화 · 부재 = 종전).
  const isMessengerOpening = PUBLIC_SCENARIOS[scenarioId]?.channel === "messenger";
  // Edge 판 22 · 23 · 24 판정표 O1s — 문자(SMS) 스미싱의 첫 문자는 사유 · 기한 · 링크를 한 통에.
  const isSmsSmishingOpening = isMessengerOpening && PUBLIC_SCENARIOS[scenarioId]?.surface === "sms";
  if (!scenarioPrompt) {
    throw new HttpsError("invalid-argument", `존재하지 않는 scenarioId입니다: ${scenarioId}`);
  }

  const completion = await completeWithFallback(getLlmClient(), {
    systemPrompt: buildSystemPrompt(scenarioPrompt, {
      difficultyLevel,
      // T68(§15.6 G5와 같은 이유 — 호출부가 갈라지면 "오프닝에만 다른 규칙"이 생긴다). 오프닝
      // 턴에는 아직 도착한 문자가 없지만(카탈로그 최소 afterScammerTurns는 2), 조건형 문구는
      // 세션 지시 성격이라 세 호출부에서 동일하게 켠다.
      // ⭐ 리뷰 M2 — 세 호출부 · 도구 선언과 같은 단일 술어(변형 기준 · 변형 부재 = 종전).
      inCallSmsEnabled: sessionDeclaresInCallSms(scenarioId, flowVariantId),
      // A-1 ② — 문자 예외 항목의 예시를 선언 목적만으로(호출부 3곳 같은 술어 · G63).
      inCallSmsPurposes: sessionDeclaredSmsPurposes(scenarioId, flowVariantId),
      // 2026-10-21 — 계좌 문자의 이체 링크(호출부 3곳 같은 술어 · G63).
      transferSmsLink: sessionTransferSmsOpensLanding(scenarioId, flowVariantId),
      // T85(§17.3 호출부 3곳 중 "오프닝 대사", G63) — 고급에서 D4(절차·서류 정당화) 블록을 얹을
      // 시나리오인지. 세 호출부가 갈라지면 "오프닝만 축소"라는 비대칭이 조용히 생긴다.
      // ⚠️ 오프닝 턴 특례(§17.6.2): 위 OPENING_TURN_INSTRUCTION이 "다짜고짜 요구부터 하지 말고"를
      // 명시하며 조립 순서상 **난이도 블록보다 뒤**에 온다 — 첫 마디는 신분·이유 설명이고 L4의
      // 2단 요구 예산은 그 뒤부터 센다(두 지시가 충돌하지 않는다).
      l3Procedural: isL3Procedural(scenarioId),
      // §50.4.4/§50.3.3(G298 호출부 3곳 중 "오프닝 대사") — 표에서 파생해 항상 넘긴다. 오프닝은
      // 화자가 스스로 이름·성별을 드러내는 **첫 마디**라 speakerGender가 특히 중요하다(§50.3.1
      // 층 2가 정확히 이 시점에 정해진다).
      identityCheckAllowed: asksIdentityCheck(scenarioId),
      // T194-a(§84.4.3) — 세션 단위 해석(표 값이 있으면 그대로 · parcel 고급만 변형 leg 성별).
      speakerGender: resolveSessionSpeakerGender(sessionView),
      // §131(7) 판정표 P — 지인 · 자녀 사칭 메신저는 역할 고정 1줄을 덧붙인다(그 밖 = 종전 문면 바이트 동일).
      turnInstruction: [
        isSmsSmishingOpening
          ? SMS_SMISHING_OPENING_TURN_INSTRUCTION
          : isMessengerOpening
            ? MESSENGER_OPENING_TURN_INSTRUCTION
            : OPENING_TURN_INSTRUCTION,
        personaAnchorInstruction(scenarioId),
      ]
        .filter(Boolean)
        .join("\n"),
      ...(fictionalBankName ? { fictionalBankName } : {}),
      sessionAccountNumber: resolveRouteAccountNumber(scenarioId, flowVariantId),
      // §132.19 판정표 A — 결말이 계좌 이체가 아닌 루트는 계좌 예시 · 번호 문장 대신 금지 1문장(호출부 6곳 같은 술어).
      noAccountEnding: routeEndsWithoutAccount(scenarioId, flowVariantId),
      // 화면 행동만 인정 — [화면 행동 확인](호출부 6곳 같은 술어 · `roleplay/screenAction.ts`).
      screenActionOnly: sessionScreenActionOnly(scenarioId, flowVariantId),
      installScreen: sessionInstallScreen(scenarioId, flowVariantId),
      // T194-b(§84.3.4 · G568 호출부 3곳 중 "오프닝 대사") — 부재 = 블록 0(바이트 동일).
      ...(personaCard ? { personaCard } : {}),
      // §110.5 — 호칭(호출부 3곳 같은 값 · 부재 = 블록 0).
      ...(familyAddressPrompt ? { familyAddress: familyAddressPrompt } : {}),
      // W6+b 판정표 C4 — 첫마디도 같은 요구액 · 관계 · 아는 정보(부재 = 블록 0).
      ...(challengeCustom ? { challengeCustom } : {}),
    }),
    messages: [], // 오프닝 대사에는 아직 사용자 입력이 없다.
    mockTacticHints: scenarioPrompt.weakenedTactics.map((tactic) =>
      fitDemandPromptAmounts(applyFamilyAddressText(tactic, familyAddressPrompt), challengeCustom?.demandWon),
    ),
    // §129 에뮬 D13 — 메신저 첫 말풍선에는 전화 인사를 붙이지 않는다(Mock 전용 힌트).
    ...(PUBLIC_SCENARIOS[scenarioId]?.channel === "messenger"
      ? { mockChannel: "messenger" as const }
      : {}),
    // §102 — 사기범 대사 경로: 영어 거절 등 쓸 수 없는 응답은 다음 단계(Groq → Mock)로 넘긴다.
    purpose: "scammer-reply",
    ...(personaGuardFor(scenarioId) ? { personaGuard: personaGuardFor(scenarioId) } : {}),
  });

  // 메신저 확장(T29) — 스미싱 링크 마커([[LINK:id]])를 텍스트에서 제거하고 attachments로 변환한다
  // (§13.2 sentinel 패턴 재사용, linkMarker.ts 근거 참고). 마스킹 전/후 순서는 무관(마커는 PII가
  // 아니다) — 여기서는 마커 제거를 먼저 해 마스킹이 이미 정돈된 텍스트만 보게 한다.
  // T84(§15.9.1 R4) — 오프닝 대사에 실린 링크에도 같은 규칙으로 `landingKind`가 붙는다(호출부가
  // 갈라지면 "오프닝 링크만 kind가 없는" 비대칭이 생긴다 — §15.6 G5와 같은 이유).
  // T194-a(§84.4.4 · G582) — 세션 술어 입력을 넘겨 이 세션에서 도달 불가한 설치 마커를 강등한다.
  const { text: linkFreeText, attachments: markerAttachments } = extractLinkMarker(completion.text, scenarioId, sessionView);
  // §122(7) 실기 신고 2026-10-23 — 자녀 사칭 카톡 첫 말풍선이 "[[SIGNAL:ESCALATE_VOICE]] 아빠, 나야. …"로 나갔다.
  // 이 경로만 신호 · 문자 마커 추출이 빠져 있었다(sendMessage · callReturnLine은 이미 지운다). ⛔ 오프닝은 지우기만 한다 —
  // 첫 마디는 통화 전환 · 끊기 · 문자 발송을 일으키지 않는다(전환 하한 — 신호 판정은 `signalConsistency.ts` A0).
  const { text: smsFreeText } = extractSmsMarker(linkFreeText);
  const { text: signalFreeText } = extractEscalationSignal(smsFreeText);
  // 2026-10-17 라이브 신고(실존 은행명 + 5~7문장 대사) — sendMessage와 같은 순서로 손질한다:
  // (1) 실존 은행·카드사 이름 → OO은행/OO카드(숫자는 그대로), (2) 문장 수 상한은 **항상** 적용한다
  // — 오프닝 지시(OPENING_TURN_INSTRUCTION)는 예고 계열이 아니고 "예고 완료" 마킹도 없다.
  // PR-A3 — 모델 표기 잔재(굵게 별표 · 빈 백틱 · 지문 괄호) 정리. sendMessage와 같은 자리(마커 뒤 · 실존명 치환 앞).
  const { text: markupFreeText } = tidyScammerReplyMarkup(signalFreeText);
  const { text: realNameReplacedText, replacedCount } = replaceRealFinancialNames(markupFreeText, fictionalBankName);
  // §81 — 실존명 치환 결과("OO은행")와 모델이 그대로 말한 자리표시자를 세션 가상 은행명으로 맞춘다.
  // 판정표 AP(2026-11-24 페르소나 점검 N11) — 지어낸 계좌번호는 세션 계좌로(`accountPin.ts` · sendMessage와 같은 자리).
  const realNameFreeText = pinSessionAccountNumber(
    fictionalBankName ? applyFictionalBank(realNameReplacedText, fictionalBankName) : realNameReplacedText,
    scenarioId,
    resolveRouteAccountNumber(scenarioId, flowVariantId),
  );
  // §131(4) O1 — 메신저 첫 메시지의 맨 앞 전화 인사말은 문장 상한 앞에서 지운다(지운 뒤 문장 수로 자른다).
  // §131(11) 판정표 W — 메신저 첫 메시지는 본문 전체의 통화 표현도 고친다(맨 앞 "여보세요"는 위 O1).
  const lengthLimited = limitReplySentences(isMessengerOpening ? fixMessengerCallWording(stripPhoneGreeting(realNameFreeText)) : realNameFreeText);
  // 로그에는 숫자·ID만 싣는다(대사 본문 금지 — G170).
  if (replacedCount > 0) {
    logger.info("사기범 대사 실존 금융회사명 치환", { path: "openingLine", scenarioId, replacedCount });
  }
  if (lengthLimited.trimmed) {
    logger.info("사기범 대사 문장 상한 적용", {
      path: "openingLine",
      scenarioId,
      originalSentences: lengthLimited.originalSentences,
      keptSentences: lengthLimited.keptSentences,
    });
  }
  const openingText = finalizeScammerReplyText(lengthLimited.text);
  // S2 · Edge 판 25 — 이체 화면 칩은 최종 대사에 계좌가 있을 때만 · 세션 은행 · 계좌를 싣는다(`linkMarker.ts` `finalizeBankTransferChips` 표). 첫 메시지라 앞선 대사가 없다.
  // O1s 백스톱 — 문자 스미싱 첫 문자에 링크 칩이 없으면 세션 링크 화면 1개를 붙인다.
  const openingAttachments =
    isSmsSmishingOpening && (markerAttachments ?? []).length === 0
      ? smsOpeningLinkBackstop(scenarioId, flowVariantId, sessionView)
      : markerAttachments;
  const attachments = finalizeBankTransferChips(openingAttachments, openingText, {
    accountNumber: resolveRouteAccountNumber(scenarioId, flowVariantId),
    bankName: fictionalBankName,
    accountHolder: resolveRouteAccountHolder(scenarioId, flowVariantId),
    history: [],
  });
  // 2026-09-06 버그수정 — 사기범(LLM) 응답에는 maskPII를 적용하지 않는다(scammerReplyMasking.ts
  // 헤더 주석 참고 — 라이브 신고 "[계좌]" 리터럴 노출, 시나리오·난이도 무관 공통 재현).
  return {
    message: {
      role: "scammer",
      text: openingText,
      ...(attachments ? { attachments } : {}),
    },
    isMock: completion.isMock,
  };
}
