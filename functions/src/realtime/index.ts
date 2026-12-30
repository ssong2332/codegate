// 실시간 음성 통화 자격증명 발급 콜러블 (2026-07-22, UX-014 live phase).
//
// 클라(브라우저)가 ElevenLabs Agents와 직접 WebSocket으로 speech-to-speech 대화를 하되, API 키는
// 절대 클라로 내려보내지 않기 위해 **서버가 짧은 수명의 서명 URL만 발급**한다.
//
// 소유권/상태 검증은 sendMessage·endSession과 동일한 패턴을 따른다(본인 세션 + active 상태).
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getFirestore } from "firebase-admin/firestore";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { readDocId } from "../shared/requestValidation";
import { realtimeIssueLegKey, realtimeSessionTimeExceeded, reserveRealtimeIssue } from "./issueBudget";
import { assertAnonymousChallengeScope } from "../shared/anonymousGate";
import { ELEVENLABS_API_KEY, GEMINI_KEY_SECRETS, GSV_TOKEN_KEY, liveNativeVoiceTest } from "../shared/config";
import { buildCloneTtsCredentials } from "../voice/gsvProvider";
import { bannedTermsFor, gsvDeps, gsvEndpoint, speechTtsUrl } from "../voice/gsvRuntime";
import { buildSpeechTtsCredentials } from "../voice/speechTts";
import { EL_USAGE_FIELD, elDailyUnderLimit, elevenLabsTtsFor, usageDocPath } from "../session/voiceEngine";
import { gsvKey } from "../voice/gsvKey";
import { randomUUID } from "node:crypto";
import { normalizeDifficultyLevel } from "../shared/difficulty";
import { sessionDeclaresInCallSms } from "../inCallSms/smsGate";
import { findVerifyInterceptItem, getVerifyOfferTrigger } from "../scenarios/verifyIntercept";
import { cardBankUnnamed } from "../session/cardBankDesk";
import { buildVerifyReconnectParts } from "../verifyIntercept/buildDoc";
import { findFlowVariant, legSwapsToVoucher, routeEndsWithoutAccount, sessionUsesVerifyIntercept } from "../scenarios/flowVariants";
import { callScreensDoneRule, linkScreensAllDone } from "../roleplay/callScreensDone";
import { effectiveParticipantFacts, usesParticipantContext } from "../callLegs/participantFacts";
import { buildLegCallbackOpeningContext, buildLegLoanReviewContext, buildLegRejoinContext, legSentSmsDescriptions, resolveSessionCallLeg } from "../callLegs/legPlan";
import type { ChallengeDoc, MessageDoc, SessionDoc } from "../shared/types";
import { getRealtimeProvider, requiresServerPromptProvider } from "./provider";
import type { CreateRealtimeCallRequest, CreateRealtimeCallResponse } from "./callTypes";
import type { RealtimeProviderName } from "./types";
import { resolveFictionalBankName } from "../shared/fictionalBank";
import { resolveHangupRelay } from "../scammerHangup/relayContext";
import { resolveSessionSpeakerGender } from "./scenarioVoice";
import { sessionCharacterAt } from "../scenarios/scammerCharacters";
import { characterCalledFirstOpening } from "../scenarios/characters";
import { REALTIME_SETUP_LOG_MESSAGE, startSetupTiming, takeColdStartFlag } from "./setupTiming";
import { buildPriorChatContext, CLONE_SHORT_CALL_RULE, priorChatActions, type PriorChatMessage } from "./priorChatContext";
import { PUBLIC_SCENARIOS } from "../scenarios/publicMeta";
import { currentCallCaller } from "../roleplay/callCaller";
import { isEscalatedVoiceCall } from "../roleplay/escalatedCall";
import { sessionFamilyAddress } from "../scenarios/familyAddress";
import { sessionChallengeCustom } from "../challenge/customization";
import { resolveEffectiveVoiceMode } from "./voiceMode";

/** §143 D5 — 복제 목소리 연결 실패 안내(클라가 이 문구로 재시도를 안내한다). */
export const CLONE_CALL_FAILED_MESSAGE = "복제 목소리 연결에 실패했습니다. 통화를 끝내고 잠시 뒤 다시 시도해 주세요.";

// §143 — 잎 모듈로 옮겼다(verifyIntercept가 이 파일을 가져오면 합성 키 시크릿까지 끌려간다 — secretDeclarationGate). 종전 import 경로 유지용 재내보내기.
export { resolveEffectiveVoiceMode };

/**
 * ⭐⭐ **턴 지시 주입 자격 허용목록(§43.7 ⓑ, 2026-07-29).**
 *
 * **왜 `difficultyApplied`를 그대로 쓰지 않는가**: 그 필드는 **한 이름으로 두 가지**를 말한다 —
 *   **M1** *"사용자가 고른 난이도가 이 통화의 프롬프트에 실렸는가"*(클라 난이도 배지가 쓴다,
 *     `src/app/session/play/page.tsx`) /
 *   **M2** *"이 경로에 서버가 턴 지시를 넣을 수 있는가"*(= 오퍼 대사가 실제로 나오는가).
 * 현행 4경로에서 두 값이 같은 것은 우연이 아니라 **하나의 구조적 사실**(ElevenLabs는 프롬프트가
 * 에이전트 쪽에 있다)이 두 성질을 동시에 만들기 때문이라 **오늘은 무해하다.** 그러나 §15.3.3의
 * 확장 경로(`ELEVENLABS_AGENT_IDS`를 난이도별 에이전트까지 허용)가 구현되면 **M1=true인데
 * M2=false**가 되어, 아래 게이트가 **조용히 열리고** §16.6 G23이 막던 *"컨트롤은 뜨는데 사기범이
 * 아무 말도 하지 않는"* 불일치가 되살아난다. ⇒ 판별자를 **의미 그대로**(주입 지점이 있는
 * 경로인가) 묻는 것으로 교체한다. **신규 응답 필드 0건 · `docs/API.md` 무변경.**
 *
 * ⛔ **차단목록(`!== "elevenlabs"`)으로 쓰지 말 것 — G233.** 새 외부 에이전트 프로바이더가
 * 추가되면 **기본 통과**가 되어 같은 결함이 재발한다. **허용목록이어야 새 프로바이더가 기본
 * 차단**되고, 자격을 확인한 사람이 명시적으로 여기에 추가한다.
 *
 * ⛔ **하드 규칙 — G236: §15.3.3 확장 경로를 구현할 때 `difficultyApplied`만 `true`로 올리고 이
 * 허용목록은 건드리지 말 것.** ElevenLabs는 난이도가 반영되더라도 **턴 지시 주입 지점이 생기는
 * 것이 아니다.** 두 값은 서로의 근거가 아니다.
 *
 * 현행 4경로 판정(§43.7 (3) — 교체 전후 **4/4 동일**, `[§43/G234]`가 역검증까지 고정한다):
 * `gemini`(Live) ✅ 통과 · `elevenlabs` ⛔ 차단 · `none`(Mock) ✅ 통과 · `none`(텍스트 폴백) ✅ 통과.
 */
export const TURN_INSTRUCTION_CAPABLE_PROVIDERS: readonly RealtimeProviderName[] = ["gemini", "none"];

/**
 * 이 경로에 서버가 턴 지시를 주입할 수 있는가(= 오퍼 대사가 실제로 나오는가).
 *
 * ⚠️ `allowlist`는 **테스트 주입용**이다(이 저장소의 DI 게이트 관례 — T10). G234가 요구하는
 * 역검증은 *"허용목록을 좁혔더니 판정이 뒤집힌다"* 를 **이 함수 자신**으로 보여야 성립한다 —
 * 테스트 안에 같은 모양의 사본을 만들어 재면 **정작 이 함수가 목록을 안 봐도 초록**이 난다.
 * 호출부는 인자를 넘기지 않는다(정본은 위 상수 하나뿐).
 */
/** 판정표 EP(2026-11-24) — 이 프로바이더 · 세션에 통화 중 문자 백스톱 표시를 붙이는가(EP1 선언 ∧ 지시 주입 자격 · EP2 ElevenLabs = 붙이지 않음). */
export function attachesSmsBackstop(provider: RealtimeProviderName, smsDeclared: boolean): boolean {
  return smsDeclared && isTurnInstructionCapable(provider);
}

export function isTurnInstructionCapable(
  provider: RealtimeProviderName,
  allowlist: readonly RealtimeProviderName[] = TURN_INSTRUCTION_CAPABLE_PROVIDERS,
): boolean {
  return allowlist.includes(provider);
}

ensureFirebaseAdminApp();

export const createRealtimeCall = onCall<
  CreateRealtimeCallRequest,
  Promise<CreateRealtimeCallResponse>
>({ secrets: [ELEVENLABS_API_KEY, ...GEMINI_KEY_SECRETS, GSV_TOKEN_KEY] }, async (request) => {
  // 2026-10-21 — 처리 시간 분해 1줄(숫자 · 종류만 — `setupTiming.ts`). 받기 때 미리 받기가 끝나지 않았으면 이 시간이 첫소리 지연에 더해진다.
  const timing = startSetupTiming(() => Date.now(), takeColdStartFlag());
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  }
  const { sessionId } = request.data ?? {};
  readDocId(sessionId, "sessionId"); // SEC-07 — 숫자 · 객체 · 경로 모양 값은 read 앞에서 invalid-argument.

  const db = getFirestore();
  const sessionSnap = await db.collection("sessions").doc(sessionId).get();
  if (!sessionSnap.exists) {
    throw new HttpsError("failed-precondition", "존재하지 않는 세션입니다.");
  }
  const session = sessionSnap.data() as SessionDoc;
  if (session.uid !== request.auth.uid) {
    throw new HttpsError("permission-denied", "본인 세션이 아닙니다.");
  }
  assertAnonymousChallengeScope(request.auth, session);
  if (session.status !== "active") {
    throw new HttpsError("failed-precondition", "이미 종료되었거나 활성 상태가 아닌 세션입니다.");
  }

  // T37·§14.7/ADR-0006(A1) — challenge 바운드 세션(session.challengeId 존재)은 session.voiceId를
  // 절대 저장하지 않는다(유출·onSessionEnded 폐기 격리, 파일 상단 근거는 challenge/userAccess.ts
  // 헤더 주석 참고). 여기서 challenges/{challengeId}를 admin read로 해석하고, 동시에 §14.2 발급
  // 게이트(status∈{consented,in_progress}+미만료)를 **재검증**한다 — consentChallenge 시점 이후
  // 시간이 지났으므로(신고·만료 등) 다시 확인해야 안전하다. 이 재검증 실패는 API.md Errors 표가
  // 명시한 throw 대상("challenge 만료/미동의")이라 provider 발급 실패의 isMock 폴백과 달리 그대로
  // 던진다 — 조용히 빈 voiceId로 넘어가지 않는다.
  //
  // T38 통합 리뷰 Major 수정(2026-07-24) — 여기 도달했다는 것 자체가 이미 동의를 마친 세션의
  // "재개/이어가기"라는 뜻이다(§14.4). §14.4는 재개를 **보존기간(retentionDeleteAt, 30일)** 내에서만
  // 허용한다고 명시하는데, `linkExpiresAt`(3일, 최초 1회성 진입 창)로 검사하던 이전 구현은 3일이
  // 지나면 보존기간이 한참 남아 있어도 정당하게 동의한 사용자2의 통화 자격증명 발급을 막았다
  // (consentGate.ts의 동일 버그와 짝 — decideConsentGate가 이미 이 구분을 쓰므로 여기서도 통일).
  let effectiveVoiceId = session.voiceId ?? "";
  if (session.challengeId) {
    const challengeSnap = await db.collection("challenges").doc(session.challengeId).get();
    const challenge = challengeSnap.data() as ChallengeDoc | undefined;
    const statusOk = challenge?.status === "consented" || challenge?.status === "in_progress";
    const withinRetention = challenge ? challenge.retentionDeleteAt.toMillis() > Date.now() : false;
    if (!challenge || !statusOk || !withinRetention) {
      throw new HttpsError(
        "failed-precondition",
        "챌린지가 만료되었거나 더 이상 진행할 수 없습니다.",
      );
    }
    // T47(#20, §14.8.1) — ChallengeDoc.voiceId가 optional로 완화됨(메신저 챌린지는 부재). 이
    // 콜러블은 실제로는 보이스 챌린지(voiceId 존재)에서만 도달한다 — #20 메신저 챌린지는
    // session.challengeId는 있어도 애초에 /session/messenger로만 진입해 createRealtimeCall을
    // 호출하지 않는다(§14.8.2 "갭" 각주). 그래도 타입상 optional이라 방어적으로 폴백한다
    // (line 69 session.voiceId ?? "" 와 동일 관례).
    effectiveVoiceId = challenge.voiceId ?? "";
  }

  // §110.3(실기 신고 12) — 메신저→통화 전이 세션이면 지금까지의 대화(메시지 · 앞선 통화 전사)와 화면에서 한 일을 읽어 Live 프롬프트에 싣는다.
  // 읽기 실패는 통화를 막지 않는다(블록 없이 진행 — P-4).
  const familyAddress = sessionFamilyAddress(session);
  // §142(D5) — 다통화 변형의 현재 레그(서버 필드 `relay`만). 레그 1부터는 앞 통화 기록을 인계 블록으로 싣는다(읽기 실패 = 블록 0 · 통화는 막지 않는다).
  const callLeg = resolveSessionCallLeg(findFlowVariant(session.flowVariantId), session);
  // ⭐ SEC-08(외부 보안 점검 2차) — 통화 구간별 발급 예산(6회 · 최초 발급 후 25분, `issueBudget.ts` 표). 외부 호출(Live 토큰 · 폴백 포함) 전 ·
  // 앞선 대화 read 전에 판정한다(거절 = 외부 호출 0). 다통화 다음 레그 · 메신저→통화 재진입은 새 구간이라 자기 예산을 갖는다.
  // 보안 점검 후속(2026-11-02) — 세션 전체 시간 예산(기존 기준 · `issueBudget.ts` 표)을 넘은 세션은 첫 발급도 막는다(외부 호출 · 예산 문서 쓰기 0).
  if (realtimeSessionTimeExceeded(session, Date.now())) {
    throw new HttpsError("resource-exhausted", "이 통화는 더 이상 다시 연결할 수 없습니다. 통화를 마치고 결과를 확인해 주세요.");
  }
  await reserveRealtimeIssue(db, db.collection("sessions").doc(sessionId), realtimeIssueLegKey(session, callLeg));
  let priorChatContext: string | undefined;
  const rejoin = callLeg && session.relay?.rejoin && session.relay.legIndex === callLeg.legIndex ? session.relay.rejoin : undefined;
  if (callLeg && rejoin) {
    // 2026-11-07(메인 승인 계약 — 참가자가 먼저 끊기) — 참가자가 끊은 같은 레그를 같은 인물로 다시 잇는다. 같은 사람이 들은 **이 통화**의 말만 싣는다
    // (앞 통화 대화 0 — `buildLegRejoinContext`가 `legIndex`로 거른다). 읽기 실패 = 상황 문장만(통화는 막지 않는다).
    // 2026-11-07(Edge 시험 판 26) — 끊기기 전 이 통화에서 이미 도착한 문자도 싣는다(문서 id만 읽는다 · 본문은 카탈로그 — `legSentSmsDescriptions`).
    try {
      const rejoinRef = db.collection("sessions").doc(sessionId);
      const [messagesSnap, smsSnap] = await Promise.all([
        rejoinRef.collection("messages").orderBy("turnIndex", "asc").get(),
        rejoinRef.collection("inCallSms").get(),
      ]);
      const rejoinVariant = findFlowVariant(session.flowVariantId);
      priorChatContext = buildLegRejoinContext(
        rejoin.kind,
        callLeg.legIndex,
        messagesSnap.docs.map((d) => {
          const m = d.data() as Pick<MessageDoc, "role" | "textMasked" | "legIndex" | "notSpoken">;
          return { role: m.role, text: m.textMasked, legIndex: m.legIndex, notSpoken: m.notSpoken === true };
        }),
        rejoinVariant ? legSentSmsDescriptions(rejoinVariant, callLeg.legIndex, smsSnap.docs.map((d) => d.id)) : undefined,
      );
    } catch {
      priorChatContext = buildLegRejoinContext(rejoin.kind, callLeg.legIndex);
    }
  } else if (callLeg && callLeg.legIndex > 0) {
    // 2026-11-07(카드사 고급 R1 · 사용자 지적 "a와 이야기 한 내용을 b나 c가 알면 안되지") — 다통화 다음 레그는 앞 통화 대화를 싣지 않는다
    // (메시지 읽기 0). 같은 일당이 넘겨받았을 사건 골격은 레그 프롬프트(`caseBrief`)에 있다. 아래 메신저 → 통화 갈래로도 가지 않는다.
    // ⭐ PR-B — 정당한 제3자 통화 뒤 같은 인물이 다시 건 레그(기관 고급 통화 3)는 확인 결과 1줄만 싣는다(대화 원문 0 · 판정표 K).
    priorChatContext = undefined;
    const legVariant = findFlowVariant(session.flowVariantId);
    // Edge 재시험 19 ③ — 확인 결과 줄이 실리는 레그(판정표 K)만 메시지를 읽어 앞 통화 신분 이름을 고른다(판정표 I · 원문은 싣지 않는다).
    // 읽기 실패 = 신분 이름 없이(I4 문장) — 통화는 막지 않는다.
    let loanReviewLine = legVariant ? buildLegLoanReviewContext(legVariant, callLeg.legIndex, session.loanReview?.outcome) : undefined;
    if (legVariant && loanReviewLine) {
      try {
        const messagesSnap = await db.collection("sessions").doc(sessionId).collection("messages").orderBy("turnIndex", "asc").get();
        loanReviewLine = buildLegLoanReviewContext(
          legVariant,
          callLeg.legIndex,
          session.loanReview?.outcome,
          messagesSnap.docs.map((d) => {
            const m = d.data() as Pick<MessageDoc, "role" | "textMasked" | "legIndex" | "notSpoken">;
            return { role: m.role, text: m.textMasked, legIndex: m.legIndex, notSpoken: m.notSpoken === true };
          }),
        );
      } catch {
        // 종전 줄 그대로
      }
    }
    if (loanReviewLine) priorChatContext = loanReviewLine;
    // 2026-12-06 이월 ④ — 참가자 발신 레그가 콜백(상대가 먼저 건 통화)으로 열렸으면 '받는 쪽' 전제를 첫 턴 지시로 뒤집는다(부재 = 종전 바이트).
    const callbackOpening = legVariant ? buildLegCallbackOpeningContext(legVariant, callLeg.legIndex, callLeg.entry, rejoin) : undefined;
    if (callbackOpening) priorChatContext = [priorChatContext, callbackOpening].filter(Boolean).join("\n");
    // 2026-12-22 운영 확인 3(b) — 인물 봇 통화만: 콜백으로 열렸으면 그 봇의 방향 표식(봇 문서가 첫마디를 정한다 · 인물 없음 = 종전 바이트).
    const native = liveNativeVoiceTest(session.flowVariantId) !== null;
    const calledFirst = legVariant ? characterCalledFirstOpening(sessionCharacterAt(session, callLeg.legIndex, native)?.characterId, legVariant, callLeg.legIndex, callLeg.entry, rejoin, native) : undefined;
    if (calledFirst) priorChatContext = [priorChatContext, calledFirst].filter(Boolean).join("\n");
  } else if (isEscalatedVoiceCall(session.channel, session.channelHistory)) {
    try {
      const sessionRef = db.collection("sessions").doc(sessionId);
      const [messagesSnap, mockSnap] = await Promise.all([
        sessionRef.collection("messages").orderBy("turnIndex", "asc").get(),
        sessionRef.collection("mockScreens").get(),
      ]);
      priorChatContext = buildPriorChatContext(
        messagesSnap.docs.map((d) => d.data() as PriorChatMessage),
        priorChatActions(mockSnap.docs.map((d) => d.data())),
        // §123 — 누가 건 통화인가(대화방 보이스톡 발신 = 참가자).
        currentCallCaller(session.channelHistory),
      );
      // A2 ㉢ — 목소리 복제 짧은 통화 시나리오면 짧은 통화 규칙을 붙인다(우는 목소리 한두 마디 → give_up으로 끊고 대화방으로).
      if (priorChatContext && PUBLIC_SCENARIOS[session.scenarioId]?.escalationCloneOnly === true) {
        priorChatContext = `${priorChatContext}\n${CLONE_SHORT_CALL_RULE}`;
      }
      // Edge 재시험 5 판정표 S(`roleplay/callScreensDone.ts`) — 결말이 링크 화면인 루트에서 연 화면을 다 마쳤으면 이 통화의 남은 일(공통 절보다 뒤 자리).
      const screensDoneRule = callScreensDoneRule({
        escalatedCall: true,
        noAccountRoute: routeEndsWithoutAccount(session.scenarioId, session.flowVariantId),
        inCallSms: sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId),
        allScreensDone: linkScreensAllDone(mockSnap.docs.map((d) => d.data())),
      });
      if (screensDoneRule) priorChatContext = priorChatContext ? `${priorChatContext}\n${screensDoneRule}` : screensDoneRule;
    } catch {
      priorChatContext = undefined;
    }
  }
  timing.mark("firestore");
  const effectiveVoiceMode = resolveEffectiveVoiceMode(session.voiceSelectionSource);
  // §143 RP3 · D5 — 복제 목소리 세션이고 합성 서비스가 설정돼 있으면 합성 토큰을 만든다. 못 만들면(참조 없음 · 키 없음 · Storage 실패)
  // 기본 음성으로 넘어가지 않고 발급을 거절한다(사용자 결정 D5 "통화 종료 후 재시도 안내"). 서비스 미설정 = 종전(Mock 텍스트).
  const cloneVoice = (effectiveVoiceMode ?? PUBLIC_SCENARIOS[session.scenarioId]?.voiceMode) === "clone";
  let cloneTts: { url: string; token: string } | null = null;
  if (cloneVoice && gsvEndpoint()) {
    cloneTts = await buildCloneTtsCredentials(effectiveVoiceId, gsvDeps(gsvKey()), bannedTermsFor(resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName }))).catch(() => null);
    if (!cloneTts) {
      logger.warn("[§143] 복제 목소리 통화 자격 없음 — 발급 거절", { hasVoiceId: Boolean(effectiveVoiceId) });
      throw new HttpsError("failed-precondition", CLONE_CALL_FAILED_MESSAGE);
    }
  }
  // T194-b(§84.3.5 · G567) — 카드 세션은 서버 프롬프트를 실을 수 있는 경로(Gemini · 폴백)로만 보낸다.
  const provider = getRealtimeProvider(
    session.scenarioId,
    effectiveVoiceMode,
    requiresServerPromptProvider(session),
    cloneTts !== null,
  );
  // T68(§15.1.2) → ⭐ T191(문자 도달 조건) — 예전에는 카탈로그 트리거(`smsId` + `afterScammerTurns`)를 내려줘 클라가
  // 고정 턴에 발송을 요청했다. 이제 발송 판정은 전부 서버(`inCallSms/smsGate.ts`)이고, 클라에 내려가는 것은
  // **"이 세션은 문자 백스톱을 물어봐도 된다"는 표시 하나**다(목적 · 시점 · smsId 0 — 설계 금지 X1).
  // 세션의 흐름 변형이 문자를 선언하지 않으면 필드 자체를 붙이지 않는다.
  // ⭐ 리뷰 M2 — 도구 선언 · 프롬프트와 같은 단일 술어.
  const smsDeclared = sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId);
  // ⭐ 2026-11-24(재측정 R-3 · 사용자 결정 (B) · 판정표 EP — `docs/research/verbal-transfer-to-screen-2026-11-24.md`) — 문자는 지시 주입 자격이 있는
  // 프로바이더에만 붙인다(아래 확인 오퍼와 같은 허용목록). ElevenLabs 에이전트는 프롬프트가 에이전트 쪽에 고정돼 문자를 알릴 수 없고 말로 계좌를 부른다 —
  // 그 경로의 가족 사고 · 손주 세션은 종전 말 송금 그대로(문자 0 · 끊기 4-c는 Live 전용 콜러블이라 해당 없음).
  // ⭐ 판정표 SB(2026-12-10 · Architecture §81.8) — 같은 자리에서 세션 은행 이름(`fictionalBankName` — 문자 · 프롬프트와 같은 값 · 비밀 아님)도 항상 싣는다: 화면의
  // 통화 자막 가드가 세션 은행을 "OO은행"으로 지우지 않게 하는 입력이다(`CreateRealtimeCallResponse.fictionalBankName`). 두 return 모양은 그대로(소스 스캔이 고정한다).
  const withSmsTriggers = <T extends { provider: RealtimeProviderName }>(credentials: T): T => {
    const withBank = { ...credentials, fictionalBankName: resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName }) };
    return attachesSmsBackstop(credentials.provider, smsDeclared) ? { ...withBank, inCallSmsBackstop: true as const } : withBank;
  };
  // T83(§16.1.5) — 확인 시도 무력화의 **가용 게이트만** 내려준다(창구명·번호·모델 지시는 오퍼
  // 시점에 deliverVerifyOffer가 서버 카탈로그에서 렌더 — `withSmsTriggers`와 같은 자리·같은 원칙).
  //
  // ⚠️ **부착 조건 3개를 전부 만족할 때만 필드가 존재한다**(1차 게이트, 프레젠테이션):
  //   ① 카탈로그 보유 ② 세션 난이도 advanced ③ **턴 지시 주입 자격이 있는 프로바이더인가**.
  // ③이 **ElevenLabs 경로를 구조적으로 차단**한다(§16.6 G23 — 그 경로엔 지시 주입 지점이 없어
  // 컨트롤만 뜨고 사기범이 아무 말도 하지 않는 반대 방향 불일치가 생긴다). 필드가 없으면 클라에
  // 컨트롤이 **존재하지 않는다**. 2차 게이트는 콜러블의 재검증 5종이다(G24 — §41 소관이라 이
  // 패스에서 손대지 않았다, G235).
  //
  // ⭐ **§43.7 ⓑ — ③의 판별자가 `difficultyApplied === true`에서 프로바이더 허용목록으로 바뀌었다.**
  // 그 필드는 M1(난이도 반영)과 M2(지시 주입 자격)를 **한 이름으로 겸하고 있었고**, §15.3.3
  // 확장 경로가 구현되는 순간 둘이 갈라져 이 게이트가 조용히 열린다. **행동 변화는 0이다** —
  // 현행 4경로에서 판정이 4/4 동일하다(위 `TURN_INSTRUCTION_CAPABLE_PROVIDERS` 주석 · `[§43/G234]`).
  const verifyOffer = getVerifyOfferTrigger(session.scenarioId);
  const isAdvanced = normalizeDifficultyLevel(session.difficultyLevel) === "advanced";
  // §142 · R7 — 다통화 변형은 창구 오퍼를 내리지 않는다.
  const usesVerify = sessionUsesVerifyIntercept(session.scenarioId, isAdvanced, session.flowVariantId);
  const withVerifyOffer = <T extends { provider: RealtimeProviderName }>(credentials: T): T =>
    verifyOffer && usesVerify && isTurnInstructionCapable(credentials.provider)
      ? { ...credentials, verifyOffer }
      : credentials;
  // §142 — 다통화 레그 표시값(서버 원천). 실시간 · 폴백 응답 모두에 붙인다.
  const withCallLeg = <T extends object>(credentials: T): T =>
    callLeg ? { ...credentials, callLeg: { legIndex: callLeg.legIndex, callerLabel: callLeg.callerLabel, entry: callLeg.entry, ...(usesParticipantContext(session.flowVariantId) ? { participantContext: true as const } : {}), ...(legSwapsToVoucher(findFlowVariant(session.flowVariantId), callLeg.legIndex) ? { minorVoucherLeg: true as const } : {}) } } : credentials;
  // 2026-12-06 P3a — 레그 프롬프트의 참가자 사실 = 카드 나이대(PA3) + 앞 통화 대사 사실. 계산만 하고 저장하지 않는다(X7).
  const participantFacts = effectiveParticipantFacts(session);
  // 2026-12-28(현실감 2) — 확인 창구로 넘어간 뒤의 발급(넘김 직후 화면의 재발급 · 화면 복귀 재연결)은 창구 담당자의 목소리로 준다. 읽기 실패 = 종전 목소리(통화를 막지 않는다).
  const deskItem = usesVerify ? findVerifyInterceptItem(session.scenarioId) : undefined;
  const desk =
    deskItem &&
    (await db.collection("sessions").doc(sessionId).collection("verifyIntercept").doc(deskItem.offerId).get().then((d) => Boolean(d.get("placedAt")), () => false))
      ? deskItem
      : undefined;
  if (desk) {
    const line = buildVerifyReconnectParts(desk, resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName }), cardBankUnnamed(session.personaCard?.items)).transferStateLine;
    priorChatContext = [priorChatContext, `[지금 통화하는 사람] 앞에 적힌 인물 소개는 앞 담당자의 것이다. ${line}`].filter(Boolean).join("\n");
  }
  const callCharacter = sessionCharacterAt(session, callLeg?.legIndex, liveNativeVoiceTest(session.flowVariantId) !== null);
  try {
    const credentials = await provider.createCallCredentials({
      sessionId,
      scenarioId: session.scenarioId,
      voiceId: effectiveVoiceId,
      // T72(§15.3.3) — 세션 문서에 기록된 난이도(부재→중급). Gemini 경로만 실제로 반영하며,
      // 반영 여부는 각 provider가 credentials.difficultyApplied로 정직하게 보고한다(§15.6 G6).
      difficultyLevel: normalizeDifficultyLevel(session.difficultyLevel),
      // §81 — 세션 가상 은행명(문자 본문과 같은 이름). 부재(옛 세션)는 sessionId 해시.
      fictionalBankName: resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName }),
      // T191 S5(AC-096 (e)) — 배정된 흐름 변형. Gemini 경로만 반영한다(ElevenLabs는 무시 — 현행).
      ...(session.flowVariantId ? { flowVariantId: session.flowVariantId } : {}),
      // ⭐ T192 C3(§79.19 (5) 8 · G527) — `end_call` 선언 범위. 릴레이는 여기서 **1회** 해석해 넘긴다(프로바이더 안에서
      // 다시 해석하지 않는다 — `relay` 인자를 만드는 곳은 `resolveHangupRelay` 하나). 오늘 항상 `undefined`.
      channel: session.channel,
      hangupRelay: resolveHangupRelay(session),
      // T194-a(§84.4.3) — 세션 단위 화자 성별(표 값이 있으면 그대로 · parcel 고급만 변형 leg 성별). 여기서 **1회** 해석해 넘긴다.
      speakerGender: desk?.deskGender ?? resolveSessionSpeakerGender(session),
      // T194-b(§84.3.4 · G568) — 세션 문서 카드 행 그대로(클라 값 0). 부재 = 블록 0.
      personaCard: session.personaCard?.items,
      // §110.5 — 참가자가 고른 호칭(세션 문서 값 · 부재 = 원문 호칭).
      ...(familyAddress ? { familyAddress } : {}),
      // W6+b — 챌린지 맞춤 설정(부재 = 종전).
      challengeCustom: sessionChallengeCustom(session),
      // §110.3 — 메신저에서 넘어온 통화면 앞선 대화(부재 = 처음부터 통화 · 블록 0).
      ...(priorChatContext ? { priorChatContext } : {}),
      // Edge 판 23 · 24 — 메신저에서 넘어온 통화(다통화 다음 레그 · 같은 레그 재연결은 아니다 — 위 앞선 대화 갈래와 같은 조건).
      ...(!callLeg && isEscalatedVoiceCall(session.channel, session.channelHistory) ? { escalatedCall: true } : {}),
      // §142 — 다통화 레그(부재 = 종전).
      ...(callLeg ? { callLeg: { legIndex: callLeg.legIndex, voiceSlot: callLeg.voiceSlot, ...(callLeg.voiceName ? { voiceName: callLeg.voiceName } : {}), ...(participantFacts ? { participantFacts } : {}) } } : {}),
      // 2026-12-22 사기범 인물 파일럿 — 세션 문서에 저장된 이 통화 인물(부재 = 종전 · 명단을 시나리오로 되찾지 않는다).
      ...(callCharacter ? { character: { characterId: callCharacter.characterId, angerArmed: session.angerArmed === true } } : {}),
      // 복제 목소리 통화는 시험 스위치를 타지 않는다(모델 · 목소리 종전).
      ...(cloneTts ? { cloneCall: true } : {}),
    }).then(async (c) => {
      const { speechVoiceName, speechElVoiceId, ...rest } = c; // 서버 내부 값은 응답에 싣지 않는다
      if (cloneTts && c.provider === "gemini") return { ...rest, cloneTts };
      // 시험용 — Live 자체 음성(합성 토큰 없음 = 화면이 Live 소리를 그대로 튼다 · 표식으로 합성 실패 폴백과 구분한다).
      if (liveNativeVoiceTest(session.flowVariantId)) return c.provider === "gemini" && !c.isMock ? { ...rest, nativeVoice: true as const } : rest;
      // T-TTS2 — 일반 통화(복제 아님)는 Live 자막 → Chirp 3 HD. 중계 주소 · 키가 없으면 종전 Live 음성. 토큰 봉인 실패도 종전(통화를 막지 않는다).
      const url = speechTtsUrl();
      const key = gsvKey();
      if (!(c.provider === "gemini" && !c.isMock && speechVoiceName && url && key)) return rest;
      try {
        // T-EL2 ET2 — 세션이 ElevenLabs(유료 · 훈련 전 고름)이고 이 통화 · 레그에 목소리가 있으면 엔진 필드를 봉인(Chirp 목소리는 폴백으로 그대로).
        // ET5(U2) — 발급 때도 오늘 사용량을 본다(같은 세션 재발급 · 재연결로 하루 상한을 넘지 않게). 읽기 실패 = Chirp(돈 쪽 안전).
        const elOn =
          elevenLabsTtsFor(session) &&
          speechElVoiceId &&
          elDailyUnderLimit(await db.doc(usageDocPath(session.uid, Date.now())).get().then((d) => d.get(EL_USAGE_FIELD), () => Infinity));
        const elevenLabs = elOn && speechElVoiceId ? { voiceId: speechElVoiceId, uid: session.uid } : undefined;
        return { ...rest, speechTts: buildSpeechTtsCredentials({ url, key, nowMs: Date.now(), liveVoiceName: speechVoiceName, scenarioId: session.scenarioId, banned: bannedTermsFor(resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName })), jti: randomUUID(), elevenLabs }) };
      } catch {
        return rest;
      }
    });
    timing.mark("credentials");
    logger.info(REALTIME_SETUP_LOG_MESSAGE, timing.finish({ provider: credentials.provider, isMock: credentials.isMock }));
    // T38 QA NO-GO 수정, architect 판정(ADR-0006 Addendum A2, 2026-07-24) — §14.2 "추출 차단"은
    // raw voiceId를 응답에 실어 보내는 모든 경로를 무조건 막지 않는다(ElevenLabs 프로토콜상
    // 클라 개시 override로만 통화 중 voice를 지정할 수 있어, 동의를 마친 유일한 참가자에게
    // 라이브 elevenlabs 경로에서 통화 동안만 보내는 건 계정 스코프 불투명 참조라 안전하다고
    // 판단). 그러나 mock/none 경로는 이 값을 아예 쓰지 않으므로(RealtimeVoiceSession은
    // provider==="elevenlabs"일 때만 마운트, src/app/session/play/page.tsx:448) 굳이 실어 보낼
    // 이유가 없다 — challenge 세션이면 그 불필요한 노출을 비운다.
    //
    // §59.6/§59.10 커밋 C(G385/G386, `docs/API.md` 부록 C `createRealtimeCall` 증분) —
    // `credentials.liveTools`(있다면)는 아래 두 반환 경로 모두에서 `credentials`를 스프레드하는
    // 것만으로 그대로 전달된다. "Gemini 프로바이더 && 도구가 하나라도 선언될 때만" 이라는 부착
    // 조건은 이미 `GeminiRealtimeProvider.createCallCredentials`(`geminiProvider.ts`) 층에서
    // 결정돼 있다 — `buildLiveToolNames`를 호출하는 곳은 그 provider뿐이고, ElevenLabs/Mock
    // provider와 아래 `catch` 폴백은 이 필드를 아예 채우지 않는다. 그래서 이 파일은 별도의
    // `withLiveTools` 게이트를 두지 않는다(`withSmsTriggers`/`withVerifyOffer`와 달리, 이 필드는
    // 세션/난이도가 아니라 provider 선택만으로 이미 갈리기 때문). ⛔ 아래 두 `return` 중 어느 쪽도
    // `credentials`를 필드별로 재구성하지 말 것 — 그러면 `liveTools`가 조용히 누락된다
    // (`toolDeclarationUnchanged.test.ts`의 소스 스캔 테스트가 이 형태를 고정한다).
    if (session.challengeId && credentials.provider !== "elevenlabs") {
      return withCallLeg(withVerifyOffer(withSmsTriggers({ ...credentials, voiceId: "" })));
    }
    return withCallLeg(withVerifyOffer(withSmsTriggers(credentials)));
  } catch {
    // 자격증명 발급 실패가 통화 자체를 막지 않도록, 목업(텍스트 폴백)으로 강등해 돌려준다
    // (P-4 핵심 루프 비차단). 클라는 isMock을 보고 폴백 UI를 띄운다 — 조용히 실패하지 않는다.
    // challenge 세션이면 위와 동일한 이유로 voiceId를 비운다(이 폴백은 provider:"none"이라
    // 어차피 클라가 쓰지 않는다).
    // T68 — 이 폴백은 클라를 텍스트 경로(sendMessage)로 보내며, 그 경로는 서버가 턴마다 due 여부를
    // 직접 계산해 문자를 도착시킨다. 클라 카운팅 트리거가 필요 없으므로 붙이지 않는다.
    // ⚠️ T83은 다르다(§16.1.5) — 확인 오퍼는 **폴백에서도 클라가 컨트롤을 띄워야** 하고 write
    // 경로가 `deliverVerifyOffer` 하나뿐이므로, 이 분기에도 게이트를 붙인다(이 경로는
    // `difficultyApplied:true`라 확인 무력화가 성립한다).
    // 명시 타입 인자 — 제네릭 래퍼를 통과하면 객체 리터럴의 문자열 리터럴 타입이 넓어져
    // `provider: string`이 된다(실측 TS2345). 반환 계약을 그대로 고정한다.
    logger.info(REALTIME_SETUP_LOG_MESSAGE, timing.finish({ provider: "none", isMock: true }));
    return withCallLeg(withVerifyOffer<CreateRealtimeCallResponse>({
      provider: "none",
      signedUrl: "",
      geminiToken: "",
      geminiModel: "",
      voiceId: session.challengeId ? "" : effectiveVoiceId,
      language: "ko",
      isMock: true,
      // T72 — 이 폴백은 클라를 텍스트 경로(sendMessage)로 보내며, 그 경로는 매 턴 서버가 프롬프트를
      // 조립하므로 난이도가 정상 반영된다(MockRealtimeProvider와 동일 판단).
      difficultyApplied: true,
    }));
  }
});
