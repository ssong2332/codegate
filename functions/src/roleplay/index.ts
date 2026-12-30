// LLM 역할극 엔진 (Track A, T7). API.md `sendMessage` 1:1. AC-003~005/AC-013/AC-024/AC-007.
//
// LLM 실호출 여부(투명 고지): `functions/src/llm`의 `getLlmClient()`가 GEMINI_API_KEY 존재 여부로
// 실 Gemini(GeminiLlmClient)/MockLlmClient를 고른다(2026-07-24, 사용자 실측 신고로 발견·수정 —
// 이전엔 키가 있어도 항상 Mock을 반환하던 팩토리 버그). 응답의 `isMock` 플래그로 어느 쪽이었는지
// 항상 구분된다(SendMessageResponse.isMock). 이 파일이 보장하는 구조는 그대로다: (1) 프롬프트
// 서버 조립, (2) 사용자입력/시스템프롬프트 role+구분자 분리, (3) 턴/시간 한도 계산·자동 종료 로직.
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { assertAnonymousChallengeScope } from "../shared/anonymousGate";
import { isDocId } from "../shared/requestValidation";
import { maskPII } from "../guardrails";
import { neutralizeUserMentionedFinancialNames, replaceRealFinancialNames } from "../guardrails/realFinancialNames";
import { completeWithFallback, getLlmClient, LLM_FIRST_TURN_TIMEOUT_MS } from "../llm";
import { triggerReportGeneration } from "../report";
import { findFlowVariant, resolveSessionScenarioPrompt, routeEndsWithoutAccount, sessionUsesVerifyIntercept } from "../scenarios/flowVariants";
import {
  buildLegLoanReviewContext,
  buildLegRejoinContext,
  currentLegHoldsScreens,
  currentLegIndex,
  giveUpEndsTraining,
  legHangupAdjustments,
  legStartUserTurns,
  resolveSessionCallLeg,
  splitLegHistory,
} from "../callLegs/legPlan";
import { isLegDialSmsPending } from "../callLegs/legHandoff";
import { ageBandFromCard, effectiveParticipantFacts, isMinorAgeBand, usesParticipantContext } from "../callLegs/participantFacts";
import { participantSaidMinor, readParticipantContext } from "./participantReading";
import { findInCallSmsItem } from "../scenarios/inCallSms";
import type { InCallSmsItem } from "../scenarios/inCallSms";
import {
  findMockScreenItem,
  installConsentInstructionFor,
  isMockScreenReachable,
  listAppInstallMockScreens,
  type MockScreenEntrySurface,
} from "../scenarios/mockScreens";
import { textPathAnchorScammerTurn } from "../inCallSms/buildDoc";
import { planConfirmResult } from "../inCallSms/confirmResult";
import {
  buildScreenStatusLine,
  inCallScreenFacts,
  anyScreenGiveUp,
  decideForcedScreenGiveUp,
  decideMessengerGoalExit,
  messengerEndInstructed,
  messengerGoalExitReply,
  messengerGoalReady,
  decideStageAdvanceGate,
  stageHoldReply,
  screenGiveUpReply,
  installPendingSince,
  latestTransferAmount,
  messengerScreenFacts,
  notYetSentSmsLabels,
  planScreenAction,
  screenActionApplies,
  sessionInstallScreen,
  sessionScreenActionOnly,
  type MockScreenRecord,
  type ScreenFact,
} from "./screenAction";
import { buildNoSmsTransferClaimInstruction, isCompletionClaim, transferClaimsReachDemandStages } from "../inCallSms/confirmResult";
import {
  buildSmsMarkerOfferInstruction,
  buildSmsNudgeInstruction,
  planSmsBackstop,
  effectiveTextPathUserTurns,
  resolveDeclaredSms,
  resolveRouteAccountNumber,
  resolveSmsGate,
  sessionDeclaredSmsPurposes,
  sessionDeclaresInCallSms,
  sessionTransferSmsOpensLanding,
} from "../inCallSms/smsGate";
import type { DeliveredSmsRecord } from "../inCallSms/smsGate";
import { deliverSmsThroughGate, firestoreSmsStore, readDeliveredSms, readMockScreenRecords } from "../inCallSms/smsDelivery";
import { goalFollowUpFor, hasCompletedGoalAction, isDecisionScreenPending, isLegScreenHoldPending, isVerbalTransferPending, readMockScreenCompletion, saidTransferDone, settleDeclinedShortfall, type MockScreenCompletion } from "../scammerHangup/goalAction";
import { FALLBACK_GOAL_WRAP_UP_INSTRUCTION } from "../scammerHangup/guidance";
import type { SmsDeliveryInput } from "../inCallSms/smsDelivery";
import { findVerifyInterceptItem } from "../scenarios/verifyIntercept";
import {
  decideFallbackHangup,
  fallbackHangupMode,
  fallbackSmsDeclaredFor,
  resolveFallbackHangupEffect,
  type FallbackHangupFacts,
} from "../scammerHangup/fallback";
import { resolveHangupRelay } from "../scammerHangup/relayContext";
import { isVerifyTransferReachable, type VerifyOfferDocState } from "../scammerHangup/transferReach";
import { pickFallbackTurnInstruction } from "../verifyIntercept/fallbackTurn";
import { announcedVerifyAnchor } from "../verifyIntercept/buildDoc";
import { PUBLIC_SCENARIOS } from "../scenarios/publicMeta";
import { resolveTransitionNow } from "../scenarios/escalation";
import { LLM_TEXT_SECRETS } from "../shared/config";
import { MESSENGER_ESCALATION_FALLBACK_TURNS, SEND_MESSAGE_MAX_LENGTH } from "../shared/constants";
import { normalizeDifficultyLevel } from "../shared/difficulty";
import { getVoiceProvider } from "../voice/provider";
import { transitionChannel } from "../session/channelTransition";
import { answeredAtFromClient } from "../session/answeredAt";
import type { ChannelTransitionTrigger, MessageDoc, SessionDoc } from "../shared/types";
import { wasTurnInstructionSpoken } from "./announceMarking";
import { planOtpFollowUp } from "./otpFollowUp";
import { OTP_HOLD_INSTRUCTION, claimMatchesPurpose, combineReplyGuards, otpDemandGuardFor, replyClaimsSmsSent } from "./smsClaim";
import { extractEscalationSignal } from "./escalationSignal";
import { installDoneCallNextInstruction, installLeadsToCall } from "./installCallNext";
import { callScreensDoneRule, linkScreensAllDone } from "./callScreensDone";
import {
  callPhaseMockTacticHints,
  callPhaseScenarioPrompt,
  ESCALATED_CALL_CONTEXT_INSTRUCTION,
  isEscalatedVoiceCall,
  userTurnsSinceCallEntry,
} from "./escalatedCall";
import { isFirstUserTurn } from "./firstTurn";
import { isL3Procedural } from "./l3Depth";
import {
  demandAmountFrom,
  dropPrematureBankTransferChip,
  ensureBankTransferChip,
  extractLinkMarker,
  finalizeBankTransferChips,
  withBankTransferPrefill,
} from "./linkMarker";
import { sessionReachableLandingIds } from "../scenarios/reachability";
import { dropRepeatedLinkChips } from "./linkChipRepeat";
import { tidyScammerReplyMarkup } from "./replyMarkup";
import { turnsSinceMessengerEntry } from "./messengerReentry";
import { PHOTO_TURN_TEXT, TRANSFER_RECEIPT_TURN_TEXT, photoTurnInstruction } from "./photoTurn";
import { replyChatDuringCall } from "./chatDuringCall";
import {
  currentCallCaller,
  fixParticipantCalledReply,
  PARTICIPANT_CALLED_INSTRUCTION,
  resolveParticipantCalledPersona,
} from "./callCaller";
import { isGoalBeforePhotoFollowUp, sessionVariantStageSummaries } from "./photoFollowUp";
import { applyFamilyAddressText, resolveFamilyAddressPrompt, sessionFamilyAddress } from "../scenarios/familyAddress";
import { sessionChallengeCustom } from "../challenge/customization";
import { asksIdentityCheck } from "./personaAuthority";
import { extractSmsMarker } from "./smsMarker";
import { buildSystemPrompt, liveAngerLinesAllowed, prankRetaliationTurnInstruction, toLlmHistory, wrapUserInputAsData } from "./promptAssembly";
import { characterTurnInstruction, characterUserTexts } from "./characterTurn";
import { scammerBehaviorWire, sessionCharacterAt } from "../scenarios/scammerCharacters";
import { pinSessionAccountNumber } from "./accountPin";
import { evaluateOtpCheck, otpCheckInputsFromHistory } from "./otpCheck";
import {
  DEMAND_SENTENCE,
  MAX_SCAMMER_REPLY_SENTENCES,
  SMS_MENTION_SENTENCE,
  limitReplySentences,
  shouldLimitReplySentences,
} from "./replyLength";
import { finalizeScammerReplyText } from "./scammerReplyMasking";
import { decideRepeatBreak, declinesTopUp, repeatBreakInstruction } from "./repeatBreak";
import { beginnerRetreatInstruction, decideBeginnerRetreat, guardBeginnerRetreatReply } from "./beginnerRetreat";
import {
  isEscalationTooEarly,
  isRepeatEscalationDuringRefusal,
  judgeEndCallSignal,
  judgeEscalationSignalAt,
  reclassifyMessengerGiveUp,
} from "./signalConsistency";
import { CALL_AFTER_EXCUSE_INSTRUCTION, decideCallAnnouncement, saidCallUnavailableRecently } from "./callAnnouncement";
import {
  assertsTransferConfirmed,
  guardUnconfirmedTransfer,
  guardUnconfirmedInstall,
  guardFarewellWhileTransferPending,
  stripPasswordRequests,
  stripUnperformedAcknowledgement,
  TRANSFER_REPORTED_INSTRUCTION,
  userReportedTransfer,
  userSentPhoto,
} from "./actionAcknowledgement";
import { fixMessengerCallWording, fixPersonaIdRequest, personaAnchorInstruction, personaGuardFor } from "./personaGuard";
import { resolveSessionSpeakerGender } from "../realtime/scenarioVoice";
import { isSessionLimitReached } from "./sessionLimits";
import type { ScammerMessage, SendMessageRequest, SendMessageResponse } from "./types";
import { cardBalanceWonFrom, custodyRemainingWonFrom, sessionMinorDemandWon, spokenBalanceWonFrom } from "../session/cardBalanceFit";
import { applyFictionalBank, resolveFictionalBankName } from "../shared/fictionalBank";

export { generateOpeningLine } from "./openingLine";
export type { OpeningLineResult } from "./openingLine";

ensureFirebaseAdminApp();

// GEMINI_API_KEY 선언(2026-07-24) — getLlmClient()가 실 Gemini로 격상될 수 있어, Functions v2가
// 배포 환경에서 이 secret을 런타임에 주입하도록 명시해야 한다(realtime/index.ts의
// createRealtimeCall과 동일 이유).
/** T191 — 문자 판정 1줄(도착 · 거부 모두 · AC-099 (h) 사용자 발화 수 포함). ⛔ G170 — 대사 · 번호 0. */
function logSmsGate(
  sessionId: string,
  trigger: "backstop" | "model_marker",
  purpose: string | undefined,
  status: string,
  userTurns: number,
  declaredReason?: string,
): void {
  logger.info("[T191] sendMessage 문자 판정", {
    sessionId,
    trigger,
    // 모델 원값이라 길이를 자른다(로그 오염 방지 · 리뷰 Minor ①).
    purpose: purpose !== undefined ? purpose.slice(0, 32) : null,
    status,
    userTurns,
    ...(declaredReason ? { declaredReason } : {}),
  });
}

export const sendMessage = onCall<SendMessageRequest, Promise<SendMessageResponse>>(
  { secrets: [...LLM_TEXT_SECRETS] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    }
    const { sessionId, photo, photoKind: requestedPhotoKind } = request.data ?? {};
    // §113.2(실기 신고 9 · 사용자 결정 2026-10-23) — 사진 보내기 턴: 이미지는 서버에 오지 않는다(요청에 이미지 필드 0). 사실만 고정 문장으로
    // 대화에 남긴다(`PHOTO_TURN_TEXT` — 사기범 AI · 리포트가 같은 문장을 본다). 사진 턴이면 클라 글자는 쓰지 않는다.
    const isPhotoTurn = photo === true;
    // D-e — 이체 완료 화면 캡처(앱이 만든 이미지 · 이미지 자체는 서버에 오지 않는다). 사진 턴일 때만 · 허용 값 하나만 받는다.
    const photoKind = isPhotoTurn && requestedPhotoKind === "transfer-receipt" ? requestedPhotoKind : undefined;
    const userText = isPhotoTurn ? (photoKind ? TRANSFER_RECEIPT_TURN_TEXT : PHOTO_TURN_TEXT) : request.data?.userText;
    // SEC-07 — 숫자 · 객체 userText는 `.trim()`에서 예외(500)였다. 문자열 · 문서 ID 모양만 받는다(read · LLM 앞).
    if (!isDocId(sessionId) || typeof userText !== "string" || !userText.trim()) {
      throw new HttpsError("invalid-argument", "sessionId와 userText가 필요합니다.");
    }
    // §66.2 — 길이 상한. ⛔ 절단이 아니라 거절(AC-039 "조용한 실패 금지", rewind/index.ts:68-73와
    // 동일 순서). ⛔ Firestore read·LLM 호출 앞에 둔다 — 거절되는 요청이 그 비용을 태우지 않는다.
    if (userText.length > SEND_MESSAGE_MAX_LENGTH) {
      throw new HttpsError(
        "invalid-argument",
        `메시지는 ${SEND_MESSAGE_MAX_LENGTH}자까지 보낼 수 있습니다.`,
      );
    }

    const db = getFirestore();
    const sessionRef = db.collection("sessions").doc(sessionId);
    const sessionSnap = await sessionRef.get();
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

    // T191 S5(AC-096 (e)(f)) — 세션에 배정된 흐름 변형을 합성한 프롬프트(부재 = 원본 · 무소급).
    // §142(PR-3) — 다통화 변형은 현재 레그의 인물 · 단계로 합성한다(그 밖 = undefined = 종전 바이트 동일).
    const sessionCallLeg = resolveSessionCallLeg(findFlowVariant(session.flowVariantId), session);
    // 2026-12-22 사기범 인물 봇 — 이 통화 인물(봇이 있는 통화만 · 부재 = 종전). 텍스트 턴도 Live 토큰과 같은 봇 문서로 조립한다.
    const textCharacter = sessionCharacterAt(session, sessionCallLeg?.legIndex);
    const resolvedScenarioPrompt = resolveSessionScenarioPrompt(session.scenarioId, session.flowVariantId, sessionCallLeg?.legIndex, effectiveParticipantFacts(session), textCharacter?.characterId);
    if (!resolvedScenarioPrompt) {
      throw new HttpsError(
        "internal",
        `세션의 scenarioId에 해당하는 scenarioPrompts가 없습니다: ${session.scenarioId}`,
      );
    }
    // Edge 판 23 · 24 — 메신저에서 넘어온 통화는 문자 단계의 통화 전환 지시를 뺀다(`escalatedCall.ts` 판정표 C · 그 밖 = 같은 객체).
    const scenarioPrompt = callPhaseScenarioPrompt(resolvedScenarioPrompt, {
      escalatedCall: isEscalatedVoiceCall(session.channel, session.channelHistory),
      inCallSmsEnabled: sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId),
    });
    // §121.7 PR-3 — 통화 중 대화방 카톡(메인 결정 ⓑⓒ). 문자 · 끊기 · 전환 판정을 타지 않는 별도 경로(`chatDuringCall.ts` 판정표).
    if (request.data?.duringCall === true) {
      // D-k(P2 확인 실측 2026-11-01) — 통화 중 대화방 캡처도 종류를 넘긴다(빠지면 일반 사진 지시가 갔다).
      return replyChatDuringCall({ db, sessionRef, sessionId, session, scenarioPrompt, userText, isPhotoTurn, photoKind });
    }

    // ① PII 마스킹(guardrails, T11 실구현 — 전화/계좌/주민번호형/이메일 정규식 토큰화, guardrails/
    // index.ts 참고) → messages write.
    const maskedUserText = maskPII(userText);

    const messagesRef = sessionRef.collection("messages");
    const userWriteTime = Timestamp.now();

    // #8 원자적 턴 확보(2026-07-22): 예전엔 "대화 이력 read → 길이로 turnIndex 결정 → write"가
    // 트랜잭션 밖이라, 같은 세션에서 요청이 겹치면(더블 탭·자동 청취 중복 인식) 두 요청이 같은
    // turnIndex를 쓰고 turnCount 증가가 하나 유실될 수 있었다. 이력 read + 사용자 메시지 write +
    // turnCount 증가를 한 트랜잭션으로 묶어 인덱스 충돌을 원천 차단한다.
    //
    // LLM 호출은 느리고 외부 의존이라 트랜잭션 안에 둘 수 없다(재시도 시 중복 호출·잠금 장기화).
    // 그래서 트랜잭션은 "턴 확보"까지만 하고, 사기범 응답 write는 확보한 인덱스로 트랜잭션 밖에서
    // 이어서 한다.
    const claim = await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(sessionRef);
      const fresh = freshSnap.data() as SessionDoc | undefined;
      if (!fresh) {
        throw new HttpsError("failed-precondition", "존재하지 않는 세션입니다.");
      }
      if (fresh.status !== "active") {
        throw new HttpsError("failed-precondition", "이미 종료되었거나 활성 상태가 아닌 세션입니다.");
      }
      const historySnap = await tx.get(messagesRef.orderBy("turnIndex", "asc"));
      const history = historySnap.docs.map((doc) => doc.data() as MessageDoc);
      const userIndex = history.length;

      tx.create(messagesRef.doc(), {
        role: "user",
        textMasked: maskedUserText,
        turnIndex: userIndex,
        createdAt: userWriteTime,
        // T30 추가(§13.1) — 교차채널 타임라인(AC-037)용 채널 표기.
        ...(fresh.channel ? { channel: fresh.channel } : {}),
        // §113.2 — 사진 전송 사실(종류만 · 이미지 0).
        ...(isPhotoTurn ? { photo: true as const } : {}),
        ...(photoKind ? { photoKind } : {}),
        // §142 N3 — 다통화 변형이면 이 턴이 오간 통화 번호(서버 `relay`).
        ...(sessionCallLeg ? { legIndex: sessionCallLeg.legIndex } : {}),
      } satisfies MessageDoc);
      // answeredAt(통화 시작 기점, #6)은 첫 턴에만 설정한다 — 이후 턴은 기존 값을 유지한다.
      // §129 에뮬 D2(사용자 결정 ㉠) — 처음부터 통화인 세션은 클라가 실은 "받기 뒤 지난 ms"로 실제 받은 시각을 되짚는다(`session/answeredAt.ts` 표 B).
      const answeredAt =
        fresh.answeredAt ??
        Timestamp.fromMillis(
          answeredAtFromClient(fresh, fresh.createdAt.toMillis(), userWriteTime.toMillis(), request.data?.answeredElapsedMs),
        );
      tx.update(sessionRef, {
        turnCount: fresh.turnCount + 1,
        ...(fresh.answeredAt ? {} : { answeredAt }),
      });

      return {
        history,
        userIndex,
        turnCount: fresh.turnCount + 1,
        answeredAt,
        maxUserTurns: fresh.maxUserTurns,
        maxSessionMs: fresh.maxSessionMs,
      };
    });

    const storedHistory = claim.history;
    const nextIndex = claim.userIndex;
    // 화면 행동만 인정(`screenAction.ts`) — 적용 변형 · `mockScreens` 응낙 · 제출 기록(화면을 보낸 세션에서만 1회 읽는다).
    const screenApplies = screenActionApplies(session.flowVariantId);
    let mockRecordsCache: MockScreenRecord[] | undefined;
    const loadMockRecords = async (): Promise<MockScreenRecord[]> => (mockRecordsCache ??= await readMockScreenRecords(sessionRef));

    // ④ 한도 계산(T192 C3 — §79.19 (5) 10: 입력이 전부 턴 확보 트랜잭션 값이라 **LLM 전에** 계산한다. 끊기 사전 판정이
    // 같은 값을 쓰고, 아래 종료 반영 · 응답도 이 값을 그대로 재사용한다 — 계산 지점 1곳).
    // turnCount 증가와 answeredAt 기록은 위 트랜잭션(#8)에서 이미 원자적으로 끝났으므로, 여기서는
    // 트랜잭션이 확정한 값을 그대로 쓴다. 경과시간 기점은 answeredAt(통화 시작 = 첫 사용자 발화)
    // 이다(#6) — 수신 화면에 머문 시간이 대화 예산을 깎지 않으며, UI 통화 타이머와도 정합.
    const turnCount = claim.turnCount;
    const elapsedMs = userWriteTime.toMillis() - claim.answeredAt.toMillis();
    const limitReached = isSessionLimitReached({
      turnCount,
      maxUserTurns: claim.maxUserTurns,
      elapsedMs,
      maxSessionMs: claim.maxSessionMs,
    });

    // ② 서버에서 scenarioPrompts 기반으로 조립한 프롬프트 + 사용자 입력 구분자 감싸기(ADR-0004) →
    // LLM 어댑터(functions/src/llm) 호출.
    // T191 — 사용자 입력 속 `[[SMS:` 흉내는 `wrapUserInputAsData`(promptAssembly `escapeSentinelLookalikes`)가 무력화한다.
    // §142(PR-3) — 다통화 레그 1 이후는 모델 이력을 현재 레그로 자른다(Live 새 연결과 같은 입력).
    const legHistory =
      sessionCallLeg && sessionCallLeg.legIndex > 0
        ? splitLegHistory(storedHistory, legStartUserTurns(session.relay, sessionCallLeg.legIndex))
        : undefined;
    // 2026-11-07 — 앞 통화(`legHistory.prior`)는 싣지 않는다(새 통화 화자는 앞 통화 대화를 모른다 · 사건 골격은 레그 프롬프트 `caseBrief`).
    const llmHistory = toLlmHistory(legHistory ? legHistory.current : storedHistory);
    llmHistory.push({ role: "user", content: wrapUserInputAsData(maskedUserText) });

    // reviewer 리뷰 Major #1 수정(2026-07-24, 실 Gemini 활성화로 처음 실측 가능해진 결함) — 사용자
    // 턴은 이미 위 트랜잭션(#8, 동시 탭 방지용 원자적 클레임)에서 커밋됐고 turnCount도 이미
    // 소진됐다. LLM 호출 실패 시 던지면 "답 없는 사용자 턴"이 남는다 — completeWithFallback이
    // Mock으로 강등해 절대 답 없이 남기지 않는다(llm/index.ts 주석·유닛테스트 참고).
    // T72(§15.3.3 호출부 3곳 중 "텍스트 턴") — 세션에 기록된 난이도를 그대로 반영한다. 부재·
    // enum 밖이면 normalizeDifficultyLevel이 중급으로 확정하며, 중급은 모디파이어 블록을 내보내지
    // 않으므로 난이도 도입 이전 세션의 프롬프트 문자열이 한 글자도 바뀌지 않는다(회귀 0).
    // ②-b 통화 중 문자 — ⭐ T191 문자 도달 조건(PRD AC-099 · 설계 "문자 도달 조건"). 예전에는 카탈로그 고정 턴
    // (`afterScammerTurns === 이번 사기범 턴`)이면 무조건 도착시켰다. 이제 발송 경로는 2개이고 둘 다 실시간과 **같은
    // 단일 통로**(`deliverSmsThroughGate` → `resolveSmsGate`)를 지난다:
    //   ① 백스톱(필수 목적만) — LLM 호출 **전**. 발송되면 announce가 이번 응답의 턴 지시로 실린다(같은 응답 — 설계 P7).
    //   ② 모델 마커 `[[SMS:목적]]` — LLM 응답을 저장한 **뒤**. 지금 게이트가 열린 목적만 턴 지시로 제시한다.
    // 사용자 발화 수는 서버가 `messages`로 센다(이번 발화 포함 — 위 트랜잭션이 이미 썼다). ⭐ 리뷰 M1 — 실시간에서 강등된
    // 세션은 실시간 구간 전사가 아직 `messages`에 없으므로 마지막 도착 문서의 발화 수와 max로 보정한다
    // (`effectiveTextPathUserTurns`). 실시간 계수와의 관계: 폴백의 이 값은 "지금 답하려는 발화 포함"이고, 실시간 도구
    // 호출도 같은 뜻이 되도록 응답 중인 사용자 발화를 1로 더해 보낸다(`GeminiVoiceSession` `dispatchToolCall` 주석).
    const scammerTurnNumber = storedHistory.filter((m) => m.role === "scammer").length + 1;
    // §81 — 세션 가상 은행명: 프롬프트·문자 본문·대사 후처리가 같은 이름을 쓴다. 부재(옛 세션)는 sessionId 해시.
    const fictionalBankName = resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName });
    const serverUserTurns = storedHistory.filter((m) => m.role === "user").length + 1;
    let userTurnsNow = serverUserTurns;
    // §142 — 다통화 변형은 현재 레그 문자만 · 하한은 레그 시작 기준.
    const { declared: smsDeclared, reason: smsDeclaredReason } = resolveDeclaredSms(
      session.scenarioId,
      session.flowVariantId,
      { relay: session.relay, loanReview: session.loanReview?.outcome, skipped: session.lowBalanceSkip },
    );
    const smsStore = firestoreSmsStore(db, sessionRef);
    const smsDeliveryBase: Omit<SmsDeliveryInput, "purpose" | "anchorScammerTurn" | "trigger" | "userTurns"> = {
      scenarioId: session.scenarioId,
      declared: smsDeclared,
      fictionalBankName,
      sessionId, // §114 — 세션별 인증번호
      // 2026-11-09 판정표 BL3 — 카드 잔액이 있으면 잔액형 문자 금액을 맞춘다(부재 = 종전).
      cardBalanceWon: cardBalanceWonFrom(session.personaCard?.items),
      // 2026-11-23 판정표 BL3′ B2 — 카드 잔액이 없으면 참가자가 말한 잔액(클라 값 · 서버 검증).
      spokenBalanceWon: spokenBalanceWonFrom(request.data?.spokenBalanceWon),
      // 2026-12-06 P3a 판정표 PB1 · D5 — 청소년 상황값의 소액 요구 금액(부재 = 종전).
      minorDemandWon: sessionMinorDemandWon(session, spokenBalanceWonFrom(request.data?.spokenBalanceWon)),
      // C6 판정표 R — 보관 계좌 문자 금액(통화 1 출금 뒤 남은 예금).
      custodyRemainingWon: custodyRemainingWonFrom(request.data?.custodyRemainingWon),
      // W6+b 판정표 K1 · R7 — 챌린지 요구액 · 세션 호칭(부재 = 종전).
      demandWon: sessionChallengeCustom(session)?.demandWon,
      familyAddress: resolveFamilyAddressPrompt(session.scenarioId, sessionFamilyAddress(session)),
    };
    let smsDelivered: DeliveredSmsRecord[] = [];
    let smsDeliveredLoaded = false;
    let dueSms: InCallSmsItem | undefined;
    let deliveredSmsId: string | undefined;
    let smsNudgeInstruction: string | undefined;
    // T192 PR A 리뷰 Minor-1 — 도착 기록 read 조건 = 콜러블과 같은 단일 술어(변형 ID 없는 세션도 실시간 구간 문자를 본다).
    // 백스톱 계획 · 문자 제시는 여전히 `smsDeclared`(변형 선언 — 비면 할 일 0)를 쓴다.
    const smsSessionDeclared = fallbackSmsDeclaredFor(session.scenarioId, session.flowVariantId);
    if (smsSessionDeclared) {
      try {
        smsDelivered = await readDeliveredSms(sessionRef);
        smsDeliveredLoaded = true;
        userTurnsNow = effectiveTextPathUserTurns(serverUserTurns, smsDelivered);
        // 화면 행동만 인정 판정표 SB — 설치 화면 권한 허용 기록이 없으면 다음 단계 문자를 잠시 밀지 않는다.
        const installPending =
          screenApplies && smsDelivered.some((d) => d.fakeLandingId !== undefined)
            ? installPendingSince(true, session.scenarioId, smsDelivered, await loadMockRecords())
            : undefined;
        const plan = planSmsBackstop({
          declared: smsDeclared,
          delivered: smsDelivered,
          userTurns: userTurnsNow,
          ...(installPending !== undefined ? { installPendingSince: installPending } : {}),
        });
        if (plan.action === "deliver") {
          // 앵커 — 응답 **전**에 쓰므로 이번 응답은 포함되지 않는다(`textPathAnchorScammerTurn` 주석).
          const result = await deliverSmsThroughGate(smsStore, {
            ...smsDeliveryBase,
            userTurns: userTurnsNow,
            purpose: plan.item.purpose,
            anchorScammerTurn: textPathAnchorScammerTurn(scammerTurnNumber - 1),
            trigger: "backstop",
          });
          logSmsGate(sessionId, "backstop", plan.item.purpose, result.status, userTurnsNow);
          if (result.status === "delivered") {
            dueSms = result.item;
            deliveredSmsId = result.item.smsId;
            smsDelivered = [...smsDelivered, { smsId: result.item.smsId, userTurnsAtArrival: userTurnsNow }];
          }
        } else if (plan.action === "nudge") {
          smsNudgeInstruction = buildSmsNudgeInstruction(plan.item.purpose);
        }
      } catch {
        // 문자 도착 실패가 대화 자체를 막지 않는다(P-4 핵심 루프 비차단). 이 경우 announce 지시도
        // 넣지 않는다 — "말은 했는데 문자가 없는" 불일치(UF-008 Failure (a))를 만들지 않기 위해서다.
      }
    }

    // §132.17 O2(`smsClaim.ts` 판정표 O) — 도착 기록을 읽은 턴만. 위 백스톱이 이번 발화에 보냈으면 `smsDelivered`에 이미 들어 있다(가드 0).
    const otpDemandGuard = smsDeliveredLoaded
      ? otpDemandGuardFor({ declared: smsDeclared, delivered: smsDelivered, userTurns: userTurnsNow })
      : undefined;
    const replyGuard = combineReplyGuards(personaGuardFor(session.scenarioId), otpDemandGuard);
    // §132.19 판정표 B — 같은 발화에 앞 단계를 붙잡는 턴 지시 1줄(가드가 없는 발화 = 없음 · 문면 바이트 동일).
    const otpHoldInstruction = otpDemandGuard ? OTP_HOLD_INSTRUCTION : undefined;

    // ②-c 확인 시도 무력화의 **폴백 경로 대사 주입**(T83, §16.1.3/§16.2/§16.6 G31). 실시간
    // 경로에서는 클라가 콜러블 응답을 Live 세션에 즉시 주입하지만, 이 텍스트 경로는 매 턴 서버가
    // 프롬프트를 조립하므로 여기서 `turnInstruction`으로 넣는다.
    //   - 권유 대사: 아직 announce되지 않은 오퍼가 있으면 주입하고 `announcedAt`을 마크한다(중복 방지).
    //   - 재연결 대사: `placedAt`이 있고 이번 턴이 **판정 앵커가 가리키는 바로 그 사기범 대사**일 때
    //     주입한다(서버가 별도 인사말을 생성하지 않는다 — §16.2 "생성 파이프라인 2벌 금지").
    // ⚠️ 턴 지시는 문자열 **1개**뿐이라 문자 announce와 충돌할 수 있다 — 선택 규칙은
    // `verifyIntercept/fallbackTurn.ts`의 순수 함수 한 곳에 모아 두었다(G31).
    const difficultyLevel = normalizeDifficultyLevel(session.difficultyLevel);
    // §142 · R7 — 다통화 변형은 창구 오퍼 없음.
    const verifyEnabled = sessionUsesVerifyIntercept(session.scenarioId, difficultyLevel === "advanced", session.flowVariantId);
    const verifyItem = verifyEnabled ? findVerifyInterceptItem(session.scenarioId) : undefined;
    const scammerDocCount = scammerTurnNumber - 1;
    let verifyOfferRef: FirebaseFirestore.DocumentReference | undefined;
    let verifyState: { announced: boolean; placed: boolean; reconnectAnchorScammerTurn?: number } | undefined;
    // T192 C6-R(§79.20 (3) ③) — 오퍼 문서 상태(끊기 4행 입력). 읽지 않았거나(verifyItem 없음) 실패하면 `unknown`(막는 쪽).
    let verifyOfferDoc: VerifyOfferDocState = "unknown";
    if (verifyItem) {
      try {
        verifyOfferRef = sessionRef.collection("verifyIntercept").doc(verifyItem.offerId);
        const verifySnap = await verifyOfferRef.get();
        verifyOfferDoc = verifySnap.exists ? "present" : "absent";
        if (verifySnap.exists) {
          verifyState = {
            announced: Boolean(verifySnap.get("announcedAt")),
            placed: Boolean(verifySnap.get("placedAt")),
            reconnectAnchorScammerTurn: verifySnap.get("reconnectAnchorScammerTurn") as
              | number
              | undefined,
          };
        }
      } catch {
        // 조회 실패가 대화를 막지 않는다(P-4 핵심 루프 비차단) — 이번 턴은 지시 없이 진행한다.
      }
    }

    // ②-c′ 사기범 끊기 **사전 판정**(T192 C3 · Architecture.md §79.7 · §79.19 (5) 10 · AC-103). LLM 호출 전에 아는 값만으로
    // 실시간 콜러블과 **같은 판정 함수**를 부른다(AC-103 (f)). `accepted`인 턴에만 [진행 강제] 끊기 규칙이 SIGNAL 변형으로
    // 실린다(그 밖 = NONE — 종전 문면). 신호를 실제로 받아들일지는 응답 뒤 사후 판정이 다시 정한다(Mock · 문자 마커).
    // §108 — 4행 입력(목표 화면 행동 완료 · 실시간 콜러블과 같은 함수) · 실패 = 미완료(fail-closed).
    // ⭐ P1 M1 — 종전에는 확인 무력화 · 후속 단계 세션에서만 읽었다. 이제 모든 세션에서 계산한다(4-c행 입력과 같은 읽기 · 실시간과 같은 규칙).
    let goalActionDone = false;
    // §132.13 — 후속 단계 변형은 확인 무력화 세션이 아니어도 C-5를 계산한다(4-b행 입력 · 실시간과 같은 계산).
    const followUpUserTurns = goalFollowUpFor(session.scenarioId, session.flowVariantId);
    // 판정표 TU(2026-12-28) — 이번 말이 모자란 금액을 더 보내지 않겠다는 뜻이면 받은 만큼으로 보고 끊기를 막지 않는다(실시간 `shortfallDeclined`와 같은 판정).
    const topUpDeclined = declinesTopUp([userText]);
    const hangupDelivered = smsDeliveredLoaded ? settleDeclinedShortfall(smsDelivered, topUpDeclined) : [];
    const decisionScreenInput = {
      scenarioId: session.scenarioId,
      flowVariantId: session.flowVariantId,
      // 도착 기록을 못 읽었으면 제출 기록도 없다고 본다(4-c행 fail-closed).
      delivered: hangupDelivered,
      declared: smsDeclared,
      declaredKnown: smsDeclaredReason === undefined,
      verifyEnabled,
      followUpUserTurns,
    };
    // P1 M1 — 4-c행 입력. 읽기 실패면 선언만으로 판정한다(결정 화면을 선언한 루트 = 대기 · `give_up` 신호는 그대로 통과).
    let decisionScreenPending = isDecisionScreenPending({ ...decisionScreenInput, delivered: [], mockScreens: [] });
    // V6 — 화면 보류 레그 판정도 같은 기록을 본다(읽기 실패 = [] = 종전 · fail-closed).
    let mockScreens: MockScreenCompletion[] = [];
    try {
      mockScreens = await readMockScreenCompletion(sessionRef);
      goalActionDone = hasCompletedGoalAction({
        delivered: smsDeliveredLoaded ? smsDelivered : [],
        mockScreens,
        declared: smsDeclared,
        declaredKnown: smsDeclaredReason === undefined,
        userTurns: userTurnsNow,
        followUpUserTurns, // §115 C-5
      });
      decisionScreenPending = isDecisionScreenPending({ ...decisionScreenInput, mockScreens });
    } catch {
      goalActionDone = false;
    }
    // R8(#468 실측 — 메신저 이체 칩 기록 없이 인증번호를 받은 뒤 "접수는 됐어"로 goal 끝) — 메신저 이체 화면 칩을 보냈는데 그 화면을 아직 마치지 않았거나
    // 요구액보다 적게 보냈으면 결정 화면 대기(4-c행이 goal 끊기를 막는다 · give_up은 통과). 통화 중 문자 결정 화면 판정(D-1 ~ D-5)과 같은 뜻의 메신저 짝이다.
    // R16 판정표 F — 같은 판정(메신저 이체 칩 미완료)을 작별 대사 교체에도 쓴다(통화 중 문자 결정 화면과 무관 — 카드사 고급 등 통화 루트 무변경).
    let messengerTransferChipPending = false;
    if (storedHistory.some((m) => (m.attachments ?? []).length > 0)) {
      const chipFacts = messengerScreenFacts(session.scenarioId, storedHistory, await loadMockRecords());
      const transferChips = chipFacts.filter((f) => f.kind === "transfer");
      messengerTransferChipPending = transferChips.length > 0 && (!transferChips.some((f) => f.done) || (latestTransferAmount(chipFacts) === "less" && !topUpDeclined));
      if (messengerTransferChipPending) decisionScreenPending = true;
    }
    // 판정표 VD(2026-11-24 페르소나 점검 N3) — 말로 계좌를 부르는 송금 루트는 참가자가 보냈다고 말하기 전 goal 끊기를 막는다(4-c · give_up 통과).
    const saidSent = saidTransferDone([...storedHistory.filter((m) => m.role === "user").map((m) => m.textMasked), maskedUserText]);
    if (isVerbalTransferPending(session.flowVariantId, saidSent)) decisionScreenPending = true;
    const callEntryTurns = userTurnsSinceCallEntry(session.channel, session.channelHistory, storedHistory);
    // §142(PR-3) — 다통화 변형의 마지막이 아닌 레그: 끊기 승인 = 레그 끝(`relay.legEnded` · 세션 계속). 이 레그에는 결정 화면 · 후속 단계가 없고
    // 5행 하한은 레그 시작 뒤 발화 수다(실시간 `scammerHangup/index.ts`와 같은 입력).
    const legVariant = sessionCallLeg ? findFlowVariant(session.flowVariantId) : undefined;
    const legAdj = legVariant ? legHangupAdjustments(legVariant, session.relay, userTurnsNow) : undefined;
    const legScope = legAdj?.nonLastLeg && legVariant
      ? { legIndex: currentLegIndex(legVariant, session.relay), turnsSinceLegStart: legAdj.turnsSinceLegStart, holdUntilScreens: currentLegHoldsScreens(legVariant, session.relay) }
      : undefined;
    // 2026-12-06 P3c(`participantReading.ts` — 클라 `participantContext.ts` 판독표 서버 사본) — 이 세션의 참가자 발화에서 나이대 · 신분 · 통장 유무를 읽는다.
    // 만 14세 미만 명시 진술 = 전 시나리오 포기 지시(D3) · 청소년 상황 = fv-j7cr만 명목 전환 1줄(PC2) · 읽은 사실 enum만 `relay.participantFacts`에(원문 0 · X7).
    // 2026-12-07 — 같은 판독의 `under14`가 끊기 판정에도 간다(`participantUnder14` — 포기 = 세션 끝). 숫자만 말한 생년월일은 직전 사기범 대사가 생년월일을 물었을 때만 읽는다.
    // 이번 턴은 마스킹 전 원문으로 읽는다(메모리 안 · 저장 0 — 저장본은 8자리 이상 숫자를 `[계좌]`로 지운다).
    const participantTexts: string[] = [];
    const participantPrevScammer: (string | undefined)[] = [];
    let lastScammerText: string | undefined;
    for (const m of storedHistory) {
      if (m.role === "user") {
        participantTexts.push(m.textMasked);
        participantPrevScammer.push(lastScammerText);
      } else lastScammerText = m.textMasked;
    }
    participantTexts.push(userText);
    participantPrevScammer.push(lastScammerText);
    const participantReading = readParticipantContext(participantTexts, {
      nowYear: new Date().getFullYear(),
      nowMD: (new Date().getMonth() + 1) * 100 + new Date().getDate(),
      cardHasAge: ageBandFromCard(session.personaCard?.items) !== undefined,
      full: usesParticipantContext(session.flowVariantId),
      prevScammerTexts: participantPrevScammer,
      ...(session.relay?.participantFacts ? { facts: session.relay.participantFacts } : {}),
    });
    const hangupFacts: FallbackHangupFacts = {
      status: session.status,
      channel: session.channel,
      verifyEnabled,
      // 조회 실패(`verifyState` 부재)는 전환 전으로 본다 — 4행 fail-closed.
      transferPlaced: verifyState?.placed === true,
      // T192 C6-R(OQ-A152 (가)) — 폴백 계열 B ∧ 오퍼 문서 없음(읽기 성공)일 때만 false(서버 값만 · 클라 값 0).
      transferReachable: isVerifyTransferReachable({
        path: "fallback",
        scenarioId: session.scenarioId,
        offerDoc: verifyOfferDoc,
      }),
      goalActionDone,
      followUpPending: followUpUserTurns !== undefined && !goalActionDone,
      decisionScreenPending,
      userTurns: userTurnsNow,
      limitReached,
      alreadyAccepted: Boolean(session.scammerHangup),
      relay: resolveHangupRelay(session),
      smsDeclared: smsSessionDeclared,
      smsDeliveredLoaded,
      // §131(14) — 메신저에서 넘어온 통화는 5행 하한을 통화 진입 뒤 발화로도 본다(통화 첫 턴 끊기 방지 · 그 밖 = 키 0).
      ...(callEntryTurns !== undefined ? { turnsSinceCallEntry: callEntryTurns } : {}),
      ...(participantReading.under14 ? { participantUnder14: true } : {}),
      // §142(PR-3) — 다통화 마지막이 아닌 레그(뒤에 둬서 덮어쓴다): 결정 화면 · 후속 단계 없음 · 8행 = 그 레그 끝 기록 · 5행 하한 = 레그 시작 뒤 발화.
      ...(legScope
        ? {
            // 실기기 신고 F2 — 다음 번호가 문자에만 있는 레그는 그 문자가 도착하기 전 끊기를 막는다(4-b · 실시간과 같은 판정).
            followUpPending: isLegDialSmsPending(legVariant, session.relay, smsDelivered.map((d) => d.smsId)),
            // ⭐ PR-B — 화면 보류 레그는 그 레그 화면을 마치기 전 goal 끊기를 막는다(실시간과 같은 판정 · 도착 기록을 못 읽었으면 대기).
            decisionScreenPending: legScope.holdUntilScreens
              ? isLegScreenHoldPending({ scenarioId: session.scenarioId, declared: smsDeclared, delivered: hangupDelivered, mockScreens })
              : false,
            alreadyAccepted: session.relay?.legEnded === legScope.legIndex,
            turnsSinceCallEntry: legScope.turnsSinceLegStart,
          }
        : {}),
    };
    const hangupPre = decideFallbackHangup(hangupFacts, smsDelivered, false);
    const hangupMode = fallbackHangupMode(hangupPre);
    // ⭐ T192 C6-L(§79.20 (1) #12 · (8) L-1 · G601) — 사전 판정은 매 턴 1줄 남긴다. 신호가 없으면 "끊기 신호 무시" 로그도
    // 없어서, 4행 등이 매 턴 막는 세션(끊기 0)이 라이브에서 보이지 않았다. ⛔ G170 — 숫자 · 단계명만(대사 · 사용자 입력 0).
    logger.info("끊기 사전 판정", { sessionId, row: hangupPre.row, status: hangupPre.status, mode: hangupMode });
    // ②-d 모의 설치 응낙의 **인과 배선**(T84, §15.9.3 — §15.1.2/§15.1.4와 동형). 오버레이
    // 상호작용은 클라 전용이라 모델이 볼 수 없다. 이 턴에 `sessions/{sid}/mockScreens`에서
    // **응낙됐고(consentedAt) 아직 알리지 않은(consentAnnouncedAt 부재)** 항목을 찾으면 다음
    // 응답의 `turnInstruction`으로 1줄을 주입하고 `consentAnnouncedAt`을 세팅해 **1회만** 주입한다.
    //
    // ⚠️ 이 read는 **카탈로그에 `app-install` 항목이 있는 시나리오에서만** 수행한다
    // (`hasInCallSms(...)` 게이팅과 동형) — 나머지 12개 시나리오는 read 0회, 회귀 0.
    // ⚠️ 응낙이 **채널 전이를 유발하지 않는다**(§15.9.7 G54, AC-073) — 아래 ④-b 전이 판단은
    // 여전히 구조화 신호·max-turn 폴백만 본다.
    let mockConsentRef: FirebaseFirestore.DocumentReference | undefined;
    // T194-c-1 G607 — 그 응낙 항목의 진입 표면(메신저 링크 · 통화 중 문자). 응낙 지시 선택 함수의 입력이다(문서 id = landingId).
    let mockConsentSurface: MockScreenEntrySurface | undefined;
    // §128(1) — 응낙 항목 id(설치 뒤 통화가 아닌 항목이면 전화 예고 없는 응낙 지시).
    let mockConsentLandingId: string | undefined;
    // Edge 재시험 3 표 T2(`installCallNext.ts`) — 설치 뒤 통화가 설계인 메신저 링크 설치를 이미 알렸는가.
    let installCallAnnounced = false;
    // Edge 재시험 5 판정표 S(`callScreensDone.ts`) — 연 링크 화면을 전부 마쳤는가(넘어온 통화의 폴백 턴이 쓴다 · 못 읽으면 거짓 = 종전).
    let linkScreensDone = false;
    // T194-a(리뷰 m1) — 카탈로그 소속이 아니라 **이 세션에서 도달 가능한** 설치 항목이 있을 때만 읽는다. 도달 불가 항목은
    // `recordMockScreenEvent`가 응낙 문서를 만들지 않으므로(G588 · ⑤) 동작은 같고, parcel 초급 · 중급의 매 턴 읽기 1회가 사라진다.
    if (listAppInstallMockScreens(session.scenarioId).some((item) => isMockScreenReachable(session, item))) {
      try {
        // 세션당 문서가 한 자릿수라(카탈로그 항목 수 상한) 전체를 읽고 메모리에서 고른다 —
        // 부등호 쿼리·복합 인덱스를 새로 만들지 않는다(Database.md 인덱스 표 무변경).
        const mockSnap = await sessionRef.collection("mockScreens").get();
        const pending = mockSnap.docs.find(
          (doc) => Boolean(doc.get("consentedAt")) && !doc.get("consentAnnouncedAt"),
        );
        linkScreensDone = linkScreensAllDone(mockSnap.docs.map((doc) => doc.data()));
        installCallAnnounced = mockSnap.docs.some(
          (doc) =>
            Boolean(doc.get("consentAnnouncedAt")) &&
            findMockScreenItem(session.scenarioId, doc.id)?.entrySurface === "messenger-link" &&
            installLeadsToCall(doc.id),
        );
        if (pending) {
          mockConsentRef = pending.ref;
          mockConsentSurface = findMockScreenItem(session.scenarioId, pending.id)?.entrySurface;
          mockConsentLandingId = pending.id;
        }
      } catch {
        // 조회 실패가 대화를 막지 않는다(P-4 핵심 루프 비차단) — 이번 턴은 지시 없이 진행한다.
      }
    }

    const turnChoice = pickFallbackTurnInstruction({
      smsDue: Boolean(deliveredSmsId),
      ...(verifyState ? { verify: verifyState } : {}),
      scammerDocCount,
      installConsentDue: mockConsentRef !== undefined,
    });
    // ⛔⛔ **지시 선택과 "예고 완료" 마킹은 분리돼 있다**(D2/F2 · §54.9 (4) 4 · G343). 여기서는
    // **문자열만 고르고 아무것도 기록하지 않는다** — 기록은 LLM 응답을 받은 뒤, 그 응답이 실제로
    // 지시를 반영할 수 있었던 경우에만 한다(아래 `wasTurnInstructionSpoken` 블록).
    // 예전에는 이 자리에서 곧바로 마크했고, Mock 강등 턴(= systemPrompt를 읽지 않는다)에서
    // **말하지 않은 예고가 "예고 완료"로 기록**돼 자동 전환이 열렸다(§54.2 (3)).
    // A-1 ⑧ — 메신저→voice 에스컬레이션 뒤의 폴백 턴인가(`roleplay/escalatedCall.ts` 판정표). 이미 통화 중이면 응낙 지시를
    // 통화 중 변형으로 바꾸고(아래), 다른 지시가 없는 턴에는 맥락 1줄을 싣는다(②-h).
    const escalatedCall = isEscalatedVoiceCall(session.channel, session.channelHistory);
    let turnInstruction: string | undefined;
    if (turnChoice === "install_consent") {
      // ⭐ T194-c-1 G607(§84.15.4 · Q-X4) — 선택은 이 함수 하나(폴백 · 실시간 같은 함수). 처음부터 통화인 Q2 세션은 `escalatedCall`이
      // 거짓이라 예전 선택식이 "전화로 이어서"를 실었다 — 진입 표면을 함께 본다. 표면을 못 찾으면(카탈로그 밖 문서) 메신저 행(현행).
      turnInstruction = installConsentInstructionFor({
        entrySurface: mockConsentSurface ?? "messenger-link",
        escalatedCall,
        path: "fallback",
        transferPlaced: verifyState?.placed === true,
        ...(mockConsentLandingId !== undefined ? { landingId: mockConsentLandingId } : {}),
      });
    } else if (turnChoice === "verify_reconnect") {
      turnInstruction = verifyItem?.reconnectInstruction;
    } else if (turnChoice === "sms_announce") {
      turnInstruction = dueSms?.announceInstruction;
    } else if (turnChoice === "verify_announce") {
      turnInstruction = verifyItem?.announceInstruction;
    }

    // ②-f 인증번호 서버 대조(2026-10-18 · Architecture §78 — #300 회귀 수정) — 참가자가 **숫자를 부른 그 턴에만**
    // 서버가 문자 속 번호와 비교해 "일치/다름" 결과 1줄을 붙인다. 번호(정답)는 모델에 주지 않는다. 숫자가 없는 턴·
    // 계좌 등 다음 문자 도착 뒤·호 전환 뒤에는 지시가 없다(roleplay/otpCheck.ts 판정표).
    const otpInputs = otpCheckInputsFromHistory(storedHistory);
    const otpCheck = await evaluateOtpCheck({
      scenarioId: session.scenarioId,
      userText,
      sessionId, // §114 — 문자에 보인 세션 번호와 대조
      ...(otpInputs.lastScammerText !== undefined ? { lastScammerText: otpInputs.lastScammerText } : {}),
      scammerTurnNumber,
      ...(deliveredSmsId ? { deliveredThisTurn: deliveredSmsId } : {}),
      isDelivered: async (smsId) => (await sessionRef.collection("inCallSms").doc(smsId).get()).exists,
      callTransferred: verifyState?.placed === true,
      // ⭐ T191 리뷰 M3 — 도착 기록을 읽었으면 그것으로 "다음 문자 도착"을 판정한다(못 읽었으면 종전 판정).
      ...(smsDeliveredLoaded ? { deliveredRecords: smsDelivered } : {}),
    });
    const otpCheckInstruction = otpCheck.instruction;
    // §80 — 라이브에서 대조가 붙었는지 확인할 수 있게 판정 결과를 남긴다. 숫자가 없는 턴(대부분)은 남기지 않는다.
    // ⛔ G170 — 번호·대사·사용자 발화는 싣지 않는다(코드값·ID·턴 번호만).
    if (otpCheck.reason !== "no-digits" && otpCheck.reason !== "no-otp-scenario") {
      logger.info("인증번호 대조 판정", {
        sessionId,
        scenarioId: session.scenarioId,
        scammerTurnNumber,
        outcome: otpCheck.outcome,
        reason: otpCheck.reason,
        repeat: otpCheck.repeat === true,
      });
    }
    // ②-g T191 — 텍스트 폴백의 문자 요청 제시(지금 게이트가 열린 목적만 · 전환 뒤에는 제시하지 않는다 — 원 사기범이 없다).
    // 백스톱 넛지는 같은 자리에 1줄 더 붙는다(설계 "폴백 — 넛지 = 턴 지시 1줄").
    const smsOfferInstruction =
      smsDeclared.length > 0 && verifyState?.placed !== true
        ? buildSmsMarkerOfferInstruction(
            smsDeclared
              .filter(
                (item) =>
                  resolveSmsGate({
                    purpose: item.purpose,
                    declared: smsDeclared,
                    delivered: smsDelivered,
                    userTurns: userTurnsNow,
                  }).status === "allowed",
              )
              .map((item) => item.purpose),
          )
        : undefined;
    // ②-h A-1 ⑦ — 필수 계좌·링크 문자가 도착한 뒤 참가자가 "했다" 류로 응한 턴에 1회 "결과(입금 확인·처리 완료)를 알리고
    // 다음 단계(또는 마무리)로" 지시(`inCallSms/confirmResult.ts` 판정표). G31(턴 지시 1개)에 맞춰 **다른 턴 지시가 없는 턴에만**
    // 싣는다(문자 announce · 확인 오퍼 · 응낙 · 인증번호 대조 · 문자 마커 제시 · 백스톱 넛지가 있는 턴 · 호 전환 뒤 = 0 — 리뷰 Minor-1).
    // ⛔ 공유 판정 패턴(J-2) 무접촉.
    // 화면 행동만 인정 판정표 SA — 말로만 "했다"(화면 기록 없음)면 미완료 지시 · 그 턴의 확인 결과 · "받은 것으로 친다" 지시는 싣지 않는다.
    const screenFacts: ScreenFact[] = [];
    if (screenApplies && (smsDelivered.some((d) => d.fakeLandingId !== undefined) || storedHistory.some((m) => (m.attachments ?? []).length > 0))) {
      const records = await loadMockRecords();
      screenFacts.push(...inCallScreenFacts(session.scenarioId, smsDelivered, records, session), ...messengerScreenFacts(session.scenarioId, storedHistory, records));
    }
    const screenPlan = planScreenAction({ applies: screenApplies, facts: screenFacts, currentUserText: maskedUserText });
    if (screenPlan) {
      // G170 — 종류 · 발화 수만(대사 0).
      logger.info("[화면 행동] 말로만 완료 주장 — 미완료 지시", { sessionId, kind: screenPlan.kind, userTurns: userTurnsNow });
    }
    const transferScreenPending = screenFacts.some((f) => f.kind === "transfer") && !screenFacts.some((f) => f.kind === "transfer" && f.done);
    const confirmPlan =
      !screenPlan &&
      smsDeliveredLoaded &&
      turnChoice === "none" &&
      !otpCheckInstruction &&
      !smsOfferInstruction &&
      !smsNudgeInstruction &&
      verifyState?.placed !== true
        ? planConfirmResult({
            scenarioId: session.scenarioId,
            declared: smsDeclared,
            delivered: smsDelivered,
            userTurns: userTurnsNow,
            currentUserText: maskedUserText,
            priorUserTexts: storedHistory.filter((m) => m.role === "user").map((m) => m.textMasked),
          })
        : undefined;
    if (confirmPlan?.instruction) {
      // G170 — 단계명 · 목적 · 발화 수만(대사 0).
      logger.info("[A-1] sendMessage 확인 결과 지시", { sessionId, purpose: confirmPlan.purpose, userTurns: userTurnsNow });
    }
    // A-1 ⑧ — 에스컬레이션 뒤 폴백 턴의 맥락 1줄(다른 턴 지시가 없는 턴에만 — G31).
    const escalatedCallInstruction =
      escalatedCall && turnChoice === "none" ? ESCALATED_CALL_CONTEXT_INSTRUCTION : undefined;
    // §104(전수 검수 2차 F4 · M4) — 직전 두 사기범 대답이 같은 인적사항 요구 · 거의 같은 말이면 "다른 카드로" 1줄(`repeatBreak.ts` 판정표).
    // 앱 진행 지시(문자 · 확인 · 응낙 · 인증번호 대조 · 확인 결과)가 있는 턴에는 싣지 않는다(G31 — 그 지시가 이미 다음 국면을 정한다).
    // D4 2차(Edge 재시험 2) — 초급에서 참가자가 거절 · 의심하면 그 턴에만 물러섬 · 마무리 1줄(`beginnerRetreat.ts` 판정표 B).
    // 그 턴에는 반대 방향("다른 수법 · 다른 요구를 꺼내라")인 반복 차단 지시를 싣지 않는다. 앱 진행 지시가 있는 턴은 제외(G31 — 반복 차단과 같은 조건).
    // M1 G4m-goal(판정표 G) — 메신저 단계에서 목표 화면 행동을 마쳤고 남은 통화 전환 · 결정 화면이 없으면 '준비'. 준비 뒤 신호 없는 대답이 2회째(서버가 센 값)거나
    // 서버가 끝내라고 지시한 대답이면 서버가 마무리 1줄 + goal로 끝맺는다. 준비면 G4m(give_up)은 끈다(송금한 참가자를 '포기'로 끝내지 않는다).
    const messengerGoalIsReady = messengerGoalReady({
      messengerStage: session.channel === "messenger",
      hangupSignalAllowed: hangupMode === "signal",
      decisionScreenPending,
      // 남은 통화 전환 예정 = 지금 넘어갈 수 있고 아직 한 번도 넘어가지 않았다(넘어갔다 돌아온 뒤에는 예정 없음).
      transitionPlanned:
        resolveTransitionNow(session, PUBLIC_SCENARIOS) !== undefined &&
        !(session.channelHistory ?? []).some((entry) => entry.from === "messenger" && entry.to === "voice"),
      goalActionDone,
    });
    // 2026-12-11 34v5 — 목표 화면 행동을 마친 메신저(G4m-goal 준비)에서는 초급 물러섬을 판정하지 않는다(송금한 참가자에게 "직접 확인해 봐"로 물러서지 않고 G4m-goal이 끝맺는다).
    const beginnerRetreatKind =
      turnChoice === "none" && !otpCheckInstruction && !confirmPlan?.instruction && !messengerGoalIsReady
        ? decideBeginnerRetreat(
            difficultyLevel,
            maskedUserText,
            storedHistory.filter((m) => m.role === "user").map((m) => m.textMasked),
          )
        : null;
    if (beginnerRetreatKind) {
      // G170 — 판정 종류 · 턴 번호만(대사 0).
      logger.info("[D4] sendMessage 초급 물러섬 지시", { sessionId, kind: beginnerRetreatKind, scammerTurnNumber });
    }
    const decidedRepeatBreakKind =
      turnChoice === "none" && !otpCheckInstruction && !confirmPlan?.instruction && !beginnerRetreatKind
        ? decideRepeatBreak(
          storedHistory.filter((m) => m.role === "scammer").map((m) => m.textMasked),
          maskedUserText,
          // 1-c행(적대 지속) — 그 앞 참가자 발화.
          storedHistory.filter((m) => m.role === "user").at(-1)?.textMasked,
          // 1-d행(장난 지속 · 2026-12-17) — 그 앞앞 참가자 발화.
          storedHistory.filter((m) => m.role === "user").at(-2)?.textMasked,
          // 1-d′행(2026-12-20) — 그보다 앞 참가자 발화 둘.
          storedHistory.filter((m) => m.role === "user").slice(-4, -2).map((m) => m.textMasked),
        )
        : null;
    // 2026-12-22 사기범 인물 봇 — 인물 통화는 장난 · 거절 연속(1-c · 1-d)을 판정표 C(`characterTurn.ts` · 클라와 같은 글자)가 맡는다 → 공용 지시 · 장난 보복 줄 0(그 밖 행은 종전).
    const repeatBreakKind = textCharacter && (decidedRepeatBreakKind === "hostile" || decidedRepeatBreakKind === "prank") ? null : decidedRepeatBreakKind;
    const participantMinorNow =
      participantSaidMinor(participantTexts, { nowYear: new Date().getFullYear(), prevScammerTexts: participantPrevScammer }) ||
      isMinorAgeBand(ageBandFromCard(session.personaCard?.items)) ||
      isMinorAgeBand(session.relay?.participantFacts?.ageBand);
    // 판정 입력 = 이 통화(레그) 참가자 발화(클라 `callParticipantTexts`와 같은 범위) · 텍스트 경로는 거절 분노 0(설계 7절 D8 기본) · 초급 · 미성년은 화 0(PR-R R3과 같은 문).
    // 앱 진행 지시가 있는 턴에는 반복 차단처럼 싣지 않는다(같은 문 · 다음 턴에 이력으로 다시 판정된다).
    const characterInstruction = textCharacter && turnChoice === "none" && !otpCheckInstruction && !confirmPlan?.instruction && !beginnerRetreatKind
      ? characterTurnInstruction(
          characterUserTexts([
            ...storedHistory.filter((m) => (m.legIndex ?? 0) === (sessionCallLeg?.legIndex ?? 0)).map((m) => ({ role: m.role, text: m.textMasked })),
            { role: "user", text: userText },
          ]),
          scammerBehaviorWire(textCharacter, false, liveAngerLinesAllowed({ difficultyLevel, participantMinor: participantMinorNow, personaCard: session.personaCard?.items })),
        )
      : undefined;
    if (repeatBreakKind) {
      // G170 — 판정 종류 · 턴 번호만(대사 0).
      logger.info("[§104] sendMessage 반복 차단 지시", { sessionId, kind: repeatBreakKind, scammerTurnNumber });
    }
    // 2026-12-11 판정표 PR-R — 적대 지속(1-c) 턴에 분노 · 보복 암시 1줄. 미성년(대사 · 카드 · 앞 통화 사실) · 초급이면 0(R3). 인물 통화 = 1-c가 위에서 빠져 0.
    const prankRetaliationInstruction = prankRetaliationTurnInstruction({
      repeatBreakKind,
      difficultyLevel,
      scenarioId: session.scenarioId,
      minor: participantMinorNow,
    });
    const promptTurnInstruction = [turnInstruction, otpCheckInstruction].filter(Boolean).join("\n") || undefined;
    // §131(2) 판정표 K — 메신저 단계에서 직전 사기범 메시지가 통화 불가 핑계를 댔으면 "전화로 넘어간다면 걸 수 있게 된 이유를 함께" 1줄(`callAnnouncement.ts`).
    const callAfterExcuseInstruction =
      session.channel === "messenger" &&
      turnChoice === "none" &&
      saidCallUnavailableRecently(storedHistory.filter((m) => m.role === "scammer").map((m) => m.textMasked))
        ? CALL_AFTER_EXCUSE_INSTRUCTION
        : undefined;
    // Edge 재시험 3 표 T2 — 설치를 마쳤고 다음 단계가 통화인데 아직 메신저면 "다음은 담당자 통화 · 문자로 이체 등 더 요구 금지" 1줄.
    // 전환은 여전히 모델의 신호 · 대사 예고로만(아래 ③-b′ · ③-b″ 같은 판정) — 이 줄은 지시일 뿐이다(G54).
    const installCallNextInstruction = installDoneCallNextInstruction({
      messengerStage: session.channel === "messenger",
      everEscalated: (session.channelHistory ?? []).some((entry) => entry.from === "messenger" && entry.to === "voice"),
      installCallAnnounced,
      otherAppInstruction: turnChoice !== "none",
      canTransitionNow:
        resolveTransitionNow(session, PUBLIC_SCENARIOS) !== undefined &&
        !isEscalationTooEarly(turnsSinceMessengerEntry(turnCount, session.channelHistory)),
    });
    // §131(13) 판정표 R — 참가자가 이미 송금했다고 말했으면 같은 송금을 다시 요구하지 않게 1줄(`actionAcknowledgement.ts`).
    // §131(7) 판정표 P — 지인 · 자녀 사칭 메신저는 역할 고정 1줄(`personaGuard.ts` · 그 밖 시나리오 = 없음).
    const turnFacts = {
      // 화면 행동만 인정 — 보낸 이체 화면이 있는데 아직 이체 기록이 없으면 말만으로는 송금으로 치지 않는다(대사 속 "입금 확인" 문장도 지워진다).
      // N1 — 이체를 마쳤어도 요구액보다 적게 보냈으면 "받은 것으로 친다"가 아니다(상태 줄이 모자란 금액 요구를 싣는다).
      // ⭐ 2026-11-24(페르소나 점검 browser-c N3 · 판정표 TR1) — 말 없이 이체 화면만 마쳐도 받은 것으로 친다(종전엔 말로 "보냈다"일 때만 → 이체 직후 같은 송금 재요구 2/2).
      transferReported:
        (userReportedTransfer(storedHistory, maskedUserText) || screenFacts.some((f) => f.kind === "transfer" && f.done)) &&
        !transferScreenPending &&
        latestTransferAmount(screenFacts) !== "less",
      photoSent: userSentPhoto(storedHistory, isPhotoTurn),
    };
    // (`participantReading`은 끊기 판정이 먼저 쓰므로 위 `hangupFacts` 앞에서 계산한다.)
    if (JSON.stringify(participantReading.facts) !== JSON.stringify(session.relay?.participantFacts ?? {})) {
      // 다음 통화 시작(`planLegStart`)이 읽는다. 저장 실패가 대화를 막지 않는다(P-4).
      await sessionRef.update({ "relay.participantFacts": participantReading.facts }).catch(() => undefined);
    }
    const confirmAndCallContext =
      [
        // 화면 행동만 인정 — 매 턴 화면 기록 1줄 · 말로만 주장한 턴은 미완료 지시. R1 · R2 · R4 · R5 · R6 · N1 — 재촉 단계 · 금액 비교 · 아직 안 보낸 문자.
        buildScreenStatusLine(screenApplies, screenFacts, {
          userTurns: userTurnsNow,
          notYetSent: notYetSentSmsLabels(session.scenarioId, smsDeclared, smsDelivered),
          // Q1 — 메신저 단계의 포기 끝맺음은 대화방 말투.
          messenger: session.channel === "messenger",
        }),
        screenPlan?.instruction,
        confirmPlan?.instruction,
        escalatedCallInstruction,
        // Edge 재시험 5 판정표 S — Live와 같은 판정 · 같은 문면(넘어온 통화 ∧ 링크 화면 결말 루트 ∧ 통화 중 문자 없음 ∧ 화면 다 마침).
        callScreensDoneRule({
          escalatedCall,
          noAccountRoute: routeEndsWithoutAccount(session.scenarioId, session.flowVariantId),
          inCallSms: sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId),
          allScreensDone: linkScreensDone,
        }),
        repeatBreakInstruction(repeatBreakKind),
        prankRetaliationInstruction,
        beginnerRetreatInstruction(beginnerRetreatKind),
        callAfterExcuseInstruction,
        installCallNextInstruction,
        turnFacts.transferReported ? TRANSFER_REPORTED_INSTRUCTION : undefined,
        personaAnchorInstruction(session.scenarioId),
        participantReading.instruction,
        // 2026-12-22 사기범 인물 봇 — 판정표 C 이번 대답 지시(화내는 · 끝내는 차례 · 텍스트 턴은 한 요청 = 한 대답이라 이 턴 지시가 곧 새 차례).
        characterInstruction,
      ]
        .filter(Boolean)
        .join("\n") || undefined;
    // §132.6 — 인증번호 문자가 도착했는데 아직 번호를 묻지 않았으면 다음 턴(최대 2)에 1줄(`otpFollowUp.ts` 표). 다른 앱 진행 지시가 없는 턴만(G31).
    const otpArrival = smsDelivered.find((d) => findInCallSmsItem(session.scenarioId, d.smsId)?.kind === "otp");
    const otpArrivedSince = otpArrival?.userTurnsAtArrival !== undefined ? userTurnsNow - otpArrival.userTurnsAtArrival : 0;
    const priorUserTexts = storedHistory.filter((m) => m.role === "user").map((m) => m.textMasked);
    const otpFollowUpInstruction =
      turnChoice === "none" && !otpCheckInstruction && !confirmPlan?.instruction && verifyState?.placed !== true && otpArrivedSince > 0
        ? planOtpFollowUp({
            otpSmsIds: smsDeclared
              .filter((item) => findInCallSmsItem(session.scenarioId, item.smsId)?.kind === "otp")
              .map((item) => item.smsId),
            delivered: smsDelivered,
            userTurns: userTurnsNow,
            scammerTextsSinceArrival: storedHistory
              .filter((m) => m.role === "scammer")
              .slice(-otpArrivedSince)
              .map((m) => m.textMasked),
            userTextsSinceArrival: [...priorUserTexts.slice(priorUserTexts.length - (otpArrivedSince - 1)), maskedUserText],
          })
        : undefined;
    if (otpFollowUpInstruction) {
      // G170 — 턴 번호만(대사 0).
      logger.info("[§132] 인증번호 다시 요구 지시", { sessionId, userTurns: userTurnsNow, since: otpArrivedSince });
    }
    // §142(PR-3)의 앞 통화 인계 블록은 2026-11-07에 없앴다(위 `legHistory` 주석).
    // 2026-11-07(메인 승인 계약) — 참가자가 끊은 같은 레그를 다시 이은 뒤 첫 턴에만 상황 문장(이 레그 대화는 모델 이력에 이미 있다).
    const rejoin = session.relay?.rejoin;
    // ⭐ PR-B — 정당한 제3자 통화 뒤 같은 인물이 다시 건 레그의 첫 턴에만 확인 결과 1줄(실시간 `realtime/index.ts`와 같은 문면 · 판정표 K).
    // 재연결 상황 문장과 같은 자리(재연결이면 그쪽이 앞선다 — 재연결은 같은 레그 안이라 이 1줄이 이미 실린 뒤다).
    const loanReviewVariant = sessionCallLeg ? findFlowVariant(session.flowVariantId) : undefined;
    const legLoanReviewNotice =
      sessionCallLeg && loanReviewVariant && !rejoin && turnCount === legStartUserTurns(session.relay, sessionCallLeg.legIndex) + 1
        ? buildLegLoanReviewContext(
            loanReviewVariant,
            sessionCallLeg.legIndex,
            session.loanReview?.outcome,
            // Edge 재시험 19 ③ — 앞 통화 신분 이름 판정 입력(판정표 I · 원문은 싣지 않는다).
            storedHistory.map((m) => ({ role: m.role, text: m.textMasked, legIndex: m.legIndex, notSpoken: m.notSpoken === true })),
          )
        : undefined;
    const legRejoinNotice =
      (sessionCallLeg && rejoin && session.relay?.legIndex === sessionCallLeg.legIndex && turnCount === rejoin.atUserTurns + 1
        ? buildLegRejoinContext(rejoin.kind, sessionCallLeg.legIndex)
        : undefined) ?? legLoanReviewNotice;
    const turnInstructionWithSms =
      [legRejoinNotice, promptTurnInstruction, confirmAndCallContext, smsNudgeInstruction, smsOfferInstruction, otpFollowUpInstruction, otpHoldInstruction]
        .filter(Boolean)
        .join("\n") || undefined;
    // §120 — 사진 턴이면 캐릭터 유지형 반응 지시 1줄을 맨 뒤에 붙인다(`photoTurn.ts` 표 · 그 밖 턴 = 없음 · 문면 바이트 동일).
    // §123 — 참가자가 건 통화(보이스톡 발신)면 "네가 전화한 게 아니다" 1줄(`callCaller.ts` · 사기범이 건 통화 = 없음).
    const participantCalled = escalatedCall && currentCallCaller(session.channelHistory) === "participant";
    const participantCalledInstruction = participantCalled ? PARTICIPANT_CALLED_INSTRUCTION : undefined;
    // §127 — 폴백판 마무리 지시: 사전 판정 승인(신호 모드) ∧ 후속 단계 변형의 할 일 완료(실시간 `GOAL_WRAP_UP_INSTRUCTION`과 같은 조건 · 그 밖 = 없음).
    // §132.11 — 문자 선언이 없는 변형(확인 결과 지시 A-1 ⑦이 닿지 않는다)에서 참가자가 방금 송금을 마쳤다고 하면, 신호 모드 턴에 같은
    // 확인 결과 지시를 싣는다("남은 요구가 없으면 끝내기 항목대로"). 다른 앱 진행 지시가 있는 턴 · 후속 단계 마무리 지시가 있는 턴 = 없음.
    // §132.13 — 문면은 문자 없는 통화용(`buildNoSmsTransferClaimInstruction` 판정표): 송금 완료 주장 수가 변형의 요구 단계 수에 닿았으면 이번 대답에서 끝낸다.
    const claimWrapUp =
      hangupMode === "signal" &&
      smsDeclared.length === 0 &&
      turnChoice === "none" &&
      !otpCheckInstruction &&
      !confirmPlan?.instruction &&
      isCompletionClaim(maskedUserText, "transfer")
        ? buildNoSmsTransferClaimInstruction(
            transferClaimsReachDemandStages(
              [...priorUserTexts, maskedUserText],
              findFlowVariant(session.flowVariantId)?.demandStages,
            ),
          )
        : undefined;
    const fallbackWrapUp =
      // PR-A — 결정 화면(이체)을 마치기 전 · 적게 보낸 상태에서는 마무리 지시를 싣지 않는다(실시간 `planGoalWrapUp`과 같은 조건 · 4-c행 입력 재사용).
      hangupMode === "signal" && goalActionDone && !decisionScreenPending && goalFollowUpFor(session.scenarioId, session.flowVariantId) !== undefined
        ? FALLBACK_GOAL_WRAP_UP_INSTRUCTION
        : claimWrapUp;
    const turnInstructionWithPhoto =
      [turnInstructionWithSms, photoTurnInstruction(isPhotoTurn, photoKind), participantCalledInstruction, fallbackWrapUp].filter(Boolean).join("\n") ||
      undefined;

    // 첫 사용자 턴만 LLM 시간 제한 20초(2026-10-18, 사용자 결정 C — llm/index.ts LLM_FIRST_TURN_TIMEOUT_MS).
    // AC-004 목표(95% ≤10초)의 예외 1건 — 첫 턴은 Gemini 지연이 반복돼 10초에서 Mock으로 강등됐고,
    // 사용자는 문맥 없는 Mock 대사보다 더 기다리는 쪽을 골랐다. 20초는 onCall 기본 실행 제한(60초) 안이다.
    // storedHistory는 이번 사용자 메시지를 쓰기 **전**에 읽은 이력이다(위 턴 확보 트랜잭션).
    const llmClient = isFirstUserTurn(storedHistory) ? getLlmClient(LLM_FIRST_TURN_TIMEOUT_MS) : getLlmClient();
    // §110.5(실기 신고 14) — 참가자가 고른 호칭(세션 문서 값 · 부재 = 원문 호칭).
    const familyAddressPrompt = resolveFamilyAddressPrompt(session.scenarioId, sessionFamilyAddress(session));
    // §128(4) — 참가자가 건 통화면 페르소나의 "네가 먼저 건 전화" 문장을 바꾼다(그 밖 = 같은 객체 · 바이트 동일).
    const turnScenarioPrompt = participantCalled
      ? { ...scenarioPrompt, personaPrompt: resolveParticipantCalledPersona(scenarioPrompt.personaPrompt) }
      : scenarioPrompt;
    const completion = await completeWithFallback(llmClient, {
      // T85(§17.3 호출부 3곳 중 "텍스트 턴", G63) — 고급에서 D4(절차·서류 정당화) 블록을 얹을
      // 시나리오인지. 세 호출부가 같은 판정 함수를 쓰지 않으면 "텍스트 턴은 고급인데 오프닝만
      // 축소" 같은 비대칭이 **에러 없이** 생긴다(기본값이 축소형이다).
      // §50.4.4/§50.3.3(G298 호출부 3곳 중 "텍스트 턴") — identityCheckAllowed·speakerGender도
      // 표에서 파생해 항상 넘긴다(기본값이 관대한 쪽/미출력이라 빠뜨려도 에러는 안 나지만 조용히
      // 축소되거나 목소리·말이 어긋난다).
      systemPrompt: buildSystemPrompt(turnScenarioPrompt, {
        difficultyLevel,
        // ⭐ 리뷰 M2 — 세 호출부 · 도구 선언과 같은 단일 술어(변형 기준 · 변형 부재 = 종전).
        inCallSmsEnabled: sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId),
        // A-1 ② — 문자 예외 항목의 예시를 선언 목적만으로(호출부 3곳 같은 술어 · G63).
        inCallSmsPurposes: sessionDeclaredSmsPurposes(session.scenarioId, session.flowVariantId),
        // 2026-10-21 — 계좌 문자의 이체 링크(호출부 3곳 같은 술어 · G63).
        transferSmsLink: sessionTransferSmsOpensLanding(session.scenarioId, session.flowVariantId),
        verifyInterceptEnabled: verifyEnabled,
        l3Procedural: isL3Procedural(session.scenarioId),
        identityCheckAllowed: asksIdentityCheck(session.scenarioId),
        // T194-a(§84.4.3) — 세션 단위 해석(표 값이 있으면 그대로 · parcel 고급만 변형 leg 성별).
        speakerGender: resolveSessionSpeakerGender(session),
        ...(turnInstructionWithPhoto ? { turnInstruction: turnInstructionWithPhoto } : {}),
        fictionalBankName,
        sessionAccountNumber: resolveRouteAccountNumber(session.scenarioId, session.flowVariantId),
        // §132.19 판정표 A — 결말이 계좌 이체가 아닌 루트는 계좌 예시 · 번호 문장 대신 금지 1문장(호출부 6곳 같은 술어).
        noAccountEnding: routeEndsWithoutAccount(session.scenarioId, session.flowVariantId),
        // 화면 행동만 인정 — [화면 행동 확인](호출부 6곳 같은 술어 · `roleplay/screenAction.ts`).
        screenActionOnly: sessionScreenActionOnly(session.scenarioId, session.flowVariantId),
        installScreen: sessionInstallScreen(session.scenarioId, session.flowVariantId),
        // T194-b(§84.3.4 · G568 호출부 3곳 중 "텍스트 턴") — 세션 문서 값 그대로(부재 = 블록 0 · 바이트 동일).
        // ⚠️ `hangupMode` 앞에 둔다 — G552 ⓒ 소스 스캔이 hangupMode를 옵션 마지막으로 고정한다.
        personaCard: session.personaCard?.items,
        // §110.5 — 호칭(호출부 3곳 같은 값 · 부재 = 블록 0 · 바이트 동일).
        ...(familyAddressPrompt ? { familyAddress: familyAddressPrompt } : {}),
        // W6+b — 챌린지 맞춤 설정(호출부 6곳 같은 값 · 부재 = 종전).
        challengeCustom: sessionChallengeCustom(session),
        // 2026-12-22 사기범 인물 봇 — 인물 통화면 봇 조립(부재 = 종전 바이트).
        ...(textCharacter ? { characterBot: true } : {}),
        // T192 C3 — 사전 판정이 `accepted`인 턴만 "signal"(§79.6 ②). 그 밖 = "none"(종전 문면 바이트 동일 · G505).
        hangupMode,
      }),
      messages: llmHistory,
      // 2026-10-21 — 에스컬레이션 뒤 통화에서는 채팅 단계 전용 수법("통화가 안 돼")을 Mock 대사 원천에서 뺀다(`escalatedCall.ts` 판정표).
      mockTacticHints: callPhaseMockTacticHints(scenarioPrompt.weakenedTactics, escalatedCall).map((tactic) =>
        applyFamilyAddressText(tactic, familyAddressPrompt),
      ),
      // §102 — 사기범 대사 경로: 영어 거절 등 쓸 수 없는 응답은 다음 단계(Groq → Mock)로 넘긴다.
      purpose: "scammer-reply",
      // §131(7) — 지인 · 자녀 사칭 메신저의 역할 이탈(기관 직원 자기소개)도 쓸 수 없는 응답으로 본다(그 밖 = 키 0).
      // §132.17 O2 — 인증번호 문자를 이번 발화에 보낼 수 없으면 인증번호 요구 대사도 쓸 수 없는 응답(그 밖 = 종전 그대로).
      ...(replyGuard ? { personaGuard: replyGuard } : {}),
    });
    // 몇 단계 공급자가 응답했는지(2026-10-18 Groq 3차 예비, Architecture.md §75.7) — 라이브 로그로
    // 1차 Gemini / 2차 Gemini 대체 / 3차 Groq / Mock 강등 비율을 읽는다. 숫자·ID·단계명만(G170).
    logger.info("sendMessage LLM 응답 단계", {
      scenarioId: session.scenarioId,
      servedBy: completion.servedBy ?? (completion.isMock ? "mock" : "unknown"),
      isMock: completion.isMock,
    });

    // ②-e ⭐⭐ **"예고 완료" 마킹 — 발화된 턴에만**(D2/F2 · §54.9 (4) 4 · **G343**).
    // `MockLlmClient.complete()`는 `systemPrompt`를 읽지 않으므로 강등 턴에서는 위 `turnInstruction`이
    // 0효과다. 그 턴에 마크해 버리면 *"말하지 않은 예고"* 가 완료로 남아, 폴백의 노출 조건이 그것을
    // 참으로 읽고 **예고 대사 없이 확인 데스크 전환**을 연다(§38이 실시간에서 닫은 결함의 재발).
    // ⇒ 마크하지 않으면 다음 턴에 같은 분기가 다시 잡혀 예고가 **재시도**된다(중복이 아니다).
    // ⛔ 마킹 대상 2종은 전수 확인 결과다 — `sms_announce`·`verify_reconnect`는 마킹이 없어 무해.
    if (wasTurnInstructionSpoken(completion)) {
      if (turnChoice === "install_consent") {
        try {
          await mockConsentRef?.update({ consentAnnouncedAt: Timestamp.now() });
        } catch {
          // 마크 실패는 다음 턴에 같은 확인이 한 번 더 나가는 정도의 열화다(대화는 막지 않는다).
        }
      } else if (turnChoice === "verify_announce" && verifyOfferRef) {
        try {
          // ⭐⭐ **§45.7 V1** — `announcedAt` 마킹과 **같은 write**로 표시 앵커를 이 턴으로 옮긴다.
          // `deliverVerifyOffer`가 굳혀 둔 `offerAnchorScammerTurn`은 **오퍼 요청 시점**의 사기범
          // 문서 수라, 예고 대사가 나오는 이 턴보다 **항상 앞**을 가리킨다(§45.6 F2-b — 구조적).
          // 그 결과 리포트 리플레이에서 확인 오퍼 카드가 예고 대사보다 먼저 그려졌다.
          // ⛔ **카드를 지우거나 렌더 순서를 손대는 방식이 아니다**(§45.7 V3·V4 기각) — 고치는 것은
          // **앵커 값 하나**이고, 리졸버·필드·컬렉션은 전부 그대로다(G252).
          // ⚠️ 앵커 값(`scammerDocCount`)은 이 이동으로 바뀌지 않는다 — 같은 턴 안이고, 사기범
          // 응답 문서는 아직 쓰이지 않았다(아래 ③에서 쓴다).
          // `announcedAt`은 `pickFallbackTurnInstruction`이 `!announced`일 때만 이 분기를 고르므로
          // 한 번만 마크되고, 따라서 이 갱신도 **1회 = 멱등**이다.
          await verifyOfferRef.update({
            announcedAt: Timestamp.now(),
            offerAnchorScammerTurn: announcedVerifyAnchor(scammerDocCount),
          });
        } catch {
          // 마크 실패는 다음 턴에 같은 권유가 한 번 더 나가는 정도의 열화다(대화는 막지 않는다).
          // 앵커 갱신도 함께 미뤄진다 — 다음 턴에 같은 분기가 다시 잡혀 그 턴 값으로 갱신된다.
        }
      }
    }

    // ③ 메신저 확장(T29) — 스미싱 링크 마커([[LINK:id]])를 저장 전 텍스트에서 제거하고
    // attachments로 변환한다(§13.2 sentinel 패턴 재사용, linkMarker.ts 근거 참고). 보이스 세션의
    // 응답에는 애초에 마커가 없으므로 attachments가 항상 undefined로 빠져 기존 동작에 영향 없다.
    // 응답도 저장 전 마스킹(원칙상 사기범 발화엔 사용자 PII가 섞일 일이 적지만, 저장 전 마스킹
    // 원칙을 대화 로그 전체에 일관 적용 — ADR-0004).
    // T84(§15.9.1 R4) — 시나리오를 함께 넘겨 attachment에 `landingKind`가 실린다(서버 카탈로그가
    // 진실 원천, 클라 분류 금지). 카탈로그가 없는 시나리오는 키 자체가 붙지 않아 무변경이다.
    // T194-a(§84.4.4 · G582) — 세션을 넘겨 이 세션에서 도달 불가한 설치 마커를 강등한다(초급 · 중급 parcel).
    const { text: linkFreeReplyText, attachments: markerAttachments } = extractLinkMarker(
      completion.text,
      session.scenarioId,
      session,
    );
    // ③-a PR-A3(감사 B 1일차 #4) — 이미 대화에 나온 링크 칩을 링크를 말하지 않는 대사에 또 붙이지 않는다(linkChipRepeat.ts 표).
    // 첫 칩 · 링크를 다시 가리키는 대사의 칩은 그대로다 — 앵커(첫 칩 메시지)는 바뀌지 않는다.
    // ⭐ P2-c(X6) — 훈련용 이체 화면 칩에만 세션 가상 은행명 · 세션 계좌를 싣는다(받는 계좌 미리 채움 — 그 밖 칩은 무변경).
    const routeVariant = findFlowVariant(session.flowVariantId);
    const routeAccountNumber = resolveRouteAccountNumber(session.scenarioId, session.flowVariantId);
    // R10(#468 실측) — 마치지 않은 화면이 포기 단계면 이번 대답에 새 화면 칩을 붙이지 않는다(포기로 끝내야 할 차례에 다음 단계 화면을 여는 모순 차단).
    const giveUpStage = screenApplies && anyScreenGiveUp(screenFacts, userTurnsNow);
    const replyAttachmentsBeforeGiveUp = withBankTransferPrefill(
      // D-g — 계좌를 말했는데 모델이 이체 화면 칩을 빠뜨리면 서버가 붙인다(`linkMarker.ts` `ensureBankTransferChip` 표).
      ensureBankTransferChip(
        // S2 — 이체 화면 칩은 계좌가 대화에 나온 뒤에만(`linkMarker.ts` `dropPrematureBankTransferChip` 표).
        dropPrematureBankTransferChip(
          dropRepeatedLinkChips(markerAttachments, linkFreeReplyText, storedHistory),
          linkFreeReplyText,
          routeAccountNumber,
          storedHistory,
        ),
        linkFreeReplyText,
        routeAccountNumber,
        sessionReachableLandingIds(session.scenarioId, session.flowVariantId),
        session.scenarioId,
        storedHistory,
      ),
      fictionalBankName,
      routeAccountNumber,
      // P2-d — 변형의 가상 예금주(대화 수법 줄과 같은 값). 변형이 다른 시나리오 것이면 싣지 않는다.
      routeVariant?.scenarioId === session.scenarioId ? routeVariant.accountHolder : undefined,
      // N1 — 대화에서 요구한 금액(화면이 보낸 금액과 비교해 결과만 돌려준다).
      demandAmountFrom(linkFreeReplyText, storedHistory),
    );
    const keptOnGiveUp = replyAttachmentsBeforeGiveUp?.filter((attachment) => screenFacts.some((f) => f.landingId === attachment.fakeLandingId));
    // R17 판정표 A(`screenAction.ts`) — 메신저 단계에서 마치지 않은 화면이 재촉 단계인데 대답이 다음 단계 요구(그 화면 밖 요구 어휘 · 새 화면 칩)를 꺼내면
    // 서버가 막는다: 새 칩을 떼고(아래) · goal 끊기를 받지 않고(③-b) · 대사를 현 단계 재촉 1줄로 바꾼다(③-c 끝). 단정 문구 유무 · 모델 종류와 무관하다.
    const advanceGate = decideStageAdvanceGate({
      messengerStage: session.channel === "messenger" && screenApplies,
      facts: screenFacts,
      userTurns: userTurnsNow,
      replyText: linkFreeReplyText,
      chipLandingIds: (replyAttachmentsBeforeGiveUp ?? []).flatMap((attachment) => (attachment.fakeLandingId ? [attachment.fakeLandingId] : [])),
    });
    if (advanceGate.blocked) {
      logger.info("[R17 · R19] 마치지 않은 화면 · 다음 단계 요구 차단", { sessionId, kind: advanceGate.kind, giveUpStage: advanceGate.giveUpStage, userTurns: userTurnsNow });
    }
    const replyAttachments =
      giveUpStage || advanceGate.blocked ? (keptOnGiveUp && keptOnGiveUp.length > 0 ? keptOnGiveUp : undefined) : replyAttachmentsBeforeGiveUp;
    // ③-a′ T191 — 문자 요청 마커를 걷어 낸다(아래 문장 수 상한보다 **앞** — 상한이 끝의 마커를 잘라 먹지 않게).
    const { text: smsMarkerFreeText, purpose: markerPurpose, markerCount: smsMarkerCount } =
      extractSmsMarker(linkFreeReplyText);

    // ③-b 에스컬레이션 확장(T30, Architecture.md §13.2, AC-034/024) — 구조화 신호
    // ([[SIGNAL:ESCALATE_VOICE]])를 링크 마커와 같은 sentinel 패턴으로 스캔·제거한다. 사용자는
    // 마커 원문을 절대 보지 않는다. 이 스캔은 **LLM 완성 텍스트에만** 적용된다(사용자 입력에는
    // 절대 적용하지 않음 — AC-024, escapeSentinelLookalikes가 사용자 입력의 흉내를 이미 무력화).
    // T192 C3 — 같은 추출이 끊기 신호(`END_CALL_GOAL` · `END_CALL_GIVEUP`)도 판별한다(정규식 · 자리 · 정리 무변경 — 신호는
    // 어느 경우든 텍스트에서 지워진다). 효과는 아래 사후 판정이 정한다.
    const {
      text: signalFreeReplyText,
      escalate: rawSignalEscalate,
      endCall: rawEndCallSignal,
    } = extractEscalationSignal(smsMarkerFreeText);
    // ③-b′ §104(전수 검수 2차 M1 · M2) — 신호가 같은 응답의 대사와 어긋나면 받아들이지 않는다(`signalConsistency.ts` 판정표 A · B).
    // 통화가 안 된다고 말한 턴의 전화 전환 · 새 송금을 요구한 턴의 목표 끊기. 신호는 위에서 이미 텍스트에서 지워졌다.
    // §122(7) 판정표 A0 — 전환 하한(메신저 진입 뒤 첫 답장의 전환 신호는 대사와 무관하게 받지 않는다).
    const escalationCheck = rawSignalEscalate
      ? judgeEscalationSignalAt(turnsSinceMessengerEntry(turnCount, session.channelHistory), signalFreeReplyText)
      : undefined;
    // §129 D14 판정표 D(사용자 결정 ㉢) — 거절 중 통화 전환은 한 번만(이미 전환한 세션에서 거절 중이면 신호 · 대사 예고 전환 둘 다 막는다).
    const refusalRepeatBlocked =
      session.channel === "messenger" &&
      isRepeatEscalationDuringRefusal(
        maskedUserText,
        (session.channelHistory ?? []).filter((entry) => entry.from === "messenger" && entry.to === "voice").length,
      );
    const signalEscalate = rawSignalEscalate && escalationCheck?.accept === true && !refusalRepeatBlocked;
    if (escalationCheck?.accept === true && refusalRepeatBlocked) {
      // G170 — 사유 코드만(대사 0).
      logger.info("[§129] 거절 중 두 번째 전환 신호 무시", { sessionId });
    }
    // R3(#465 실측) — 이체 화면을 아직 마치지 않았는데 대사가 송금 확인을 단정하면 아래에서 대사를 되돌림 1줄로 바꾼다 · 같은 응답의 목표 끊기는 받지 않는다.
    const unconfirmedTransferAck = transferScreenPending && assertsTransferConfirmed(signalFreeReplyText);
    const endCallConsistency = judgeEndCallSignal(
      (unconfirmedTransferAck || advanceGate.blocked) && rawEndCallSignal === "goal" ? undefined : rawEndCallSignal,
      signalFreeReplyText,
    );
    // §122(6) 판정표 P — 메신저 단계에서 사진 뒤 남은 단계(송금 등)를 꺼내기 전의 목표 끊기는 받지 않는다(`photoFollowUp.ts`).
    const endCallCheck = isGoalBeforePhotoFollowUp({
      channel: session.channel,
      endCall: endCallConsistency.endCall,
      stageSummaries: sessionVariantStageSummaries(session.scenarioId, session.flowVariantId),
      history: storedHistory,
      isPhotoTurn,
    })
      ? { endCall: undefined, dropped: "photo_followup_pending" as const }
      : endCallConsistency;
    // §129 D13 판정표 C — 메신저 단계의 포기 신호인데 참가자가 거절 · 의심 없이 따라오는 중이면 목표로 기록한다(끝내는 것은 그대로).
    const giveUpCheck = reclassifyMessengerGiveUp(endCallCheck.endCall, maskedUserText, session.channel === "messenger");
    const messengerEndInstructedNow = messengerEndInstructed({
      beginnerRetreatKind,
      repeatBreakKind,
      recentUserTexts: [...storedHistory.filter((m) => m.role === "user").slice(-4).map((m) => m.textMasked), maskedUserText],
      escalating: signalEscalate,
    });
    const forcedMessengerGoal = decideMessengerGoalExit({
      ready: messengerGoalIsReady,
      endCall: giveUpCheck.endCall,
      priorNoSignalReplies: session.messengerGoalNoSignalReplies ?? 0,
      endInstructed: messengerEndInstructedNow,
    });
    if (forcedMessengerGoal) logger.info("[M1] 메신저 목표 뒤 서버 끝맺음", { sessionId, userTurns: userTurnsNow });
    // R14 · R18 판정표 G(`screenAction.ts`) — 넘어온 통화 · 메신저 단계에서 포기 단계가 두 턴째인데 끊기 신호가 없으면 서버가 포기로 끝맺는다(대사는 아래에서 포기 1줄로).
    const forcedScreenGiveUp = !forcedMessengerGoal && decideForcedScreenGiveUp({
      escalatedCall,
      messengerStage: session.channel === "messenger",
      endCall: giveUpCheck.endCall,
      hangupSignalAllowed: hangupMode === "signal",
      facts: screenApplies ? screenFacts : [],
      userTurns: userTurnsNow,
      // R19 G5′ — 포기 단계 첫 턴이라도 다음 단계 요구를 꺼냈으면 이 턴에 끝맺는다.
      advanceDemand: advanceGate.blocked && advanceGate.giveUpStage,
      // M1 G4m — 메신저 단계에서 서버가 끝내라고 지시한 대답(초급 마무리 · 적대 지속 두 대답째)인데 신호가 없으면 대화방을 나간다.
      endInstructed: messengerEndInstructedNow && !messengerGoalIsReady,
    });
    if (forcedScreenGiveUp) logger.info("[R14 · R18] 포기 단계 서버 끝맺음", { sessionId, channel: session.channel ?? "voice", userTurns: userTurnsNow });
    const endCallSignal = forcedMessengerGoal ? ("goal" as const) : forcedScreenGiveUp ? ("give_up" as const) : giveUpCheck.endCall;
    if (giveUpCheck.reclassified) {
      // G170 — 사유 코드만(대사 0).
      logger.info("[§129] 포기 신호를 목표로 기록", { sessionId });
    }
    if ((escalationCheck && !escalationCheck.accept) || endCallCheck.dropped) {
      // G170 — 사유 코드만(대사 0).
      logger.info("[§104] 대사와 어긋난 신호 무시", {
        sessionId,
        ...(escalationCheck && !escalationCheck.accept ? { escalate: escalationCheck.reason } : {}),
        ...(endCallCheck.dropped ? { endCall: endCallCheck.dropped } : {}),
      });
    }
    // ③-c 사기범 대사 손질(2026-10-17 라이브 신고 — 실존 은행명 + 5~7문장 대사). 링크·신호 마커가 다
    // 빠진 텍스트에만 적용한다. (1) 실존 은행·카드사 이름 → OO은행/OO카드(숫자는 그대로 —
    // guardrails/realFinancialNames.ts 헤더). (2) 문장 수 상한(replyLength.ts) — ⛔ "예고 완료"를
    // 마킹하는 지시 2종(`verify_announce`·`install_consent`) 턴에는 **적용하지 않는다**: 예고 문장이
    // 잘려도 위 ②-e가 (실 LLM 턴이면) 마킹했으므로 "말하지 않은 예고" 결함(G343)이 재발한다.
    // 마킹이 없는 `sms_announce`·`verify_reconnect`는 잘려도 상태 기록이 틀어지지 않아 적용한다
    // (2026-10-18 문자 도착 턴 5문장 신고 · 한계는 `shouldLimitReplySentences` 주석).
    // ③-b″ §128(1) — 신호 없이 대사로 전화를 예고한 턴(`callAnnouncement.ts` 판정표). 지금 전환할 수 있으면 아래 ④-b가 전환하고,
    // 없으면 예고 문장을 지운다(걸려 오지 않을 전화를 약속하지 않는다). "지금 전환할 수 있다" = ④-b `canEscalate`와 같은 조건 중
    // 저장 전에 아는 것(세션 종료 재확인은 ④-b가 그대로 한다) + 전환 하한(§122(7) A0) + 같은 응답의 끊기 신호 없음.
    const announcement =
      session.channel === "messenger"
        ? decideCallAnnouncement({
            replyText: signalFreeReplyText,
            signalAccepted: signalEscalate,
            canEscalateNow:
              !limitReached &&
              !refusalRepeatBlocked &&
              endCallSignal === undefined &&
              resolveTransitionNow(session, PUBLIC_SCENARIOS) !== undefined &&
              !isEscalationTooEarly(turnsSinceMessengerEntry(turnCount, session.channelHistory)),
          })
        : ({ action: "none" } as const);
    if (announcement.action !== "none") {
      // G170 — 판정 종류만(대사 0).
      logger.info("[§128] 신호 없는 전화 예고", { sessionId, action: announcement.action });
    }
    const announcementFreeReplyText = announcement.action === "strip" ? announcement.text : signalFreeReplyText;
    // ③-c′ PR-A3 — 모델 표기 잔재(굵게 별표 · 빈 백틱 · 지문 괄호)를 지운다(replyMarkup.ts 표). 마커가 다 빠진 뒤 · 문장 상한 앞.
    const { text: markupTidyReplyText } = tidyScammerReplyMarkup(announcementFreeReplyText);
    // §127 — 참가자가 먼저 말한 실존 은행 · 카드사 이름의 되받기는 "말씀하신 은행"으로(가상 은행명으로 바꾸지 않는다) · 사기범이 스스로 꺼낸 이름만 아래 치환.
    // 판정표 SB(2026-12-10) — 세션 은행(`fictionalBankName`)은 두 치환 모두 통과 · 다른 실존 은행만 종전대로.
    const { text: markupFreeReplyText } = neutralizeUserMentionedFinancialNames(markupTidyReplyText, [
      ...storedHistory.filter((m) => m.role === "user").map((m) => m.textMasked),
      maskedUserText,
    ], fictionalBankName);
    const { text: realNameReplacedText, replacedCount: realNameReplacedCount } =
      replaceRealFinancialNames(markupFreeReplyText, fictionalBankName);
    // §81 — 실존명 치환 결과("OO은행")와 모델이 그대로 말한 자리표시자를 세션 가상 은행명으로 맞춘다(문자 본문과 일치).
    // 판정표 AP(2026-11-24 페르소나 점검 N11) — 모델이 지어낸 계좌번호를 세션 계좌로(`accountPin.ts`).
    const realNameFreeReplyText = pinSessionAccountNumber(
      applyFictionalBank(realNameReplacedText, fictionalBankName),
      session.scenarioId,
      routeAccountNumber,
    );
    // §132 — 문자 도착 턴은 상한이 문자 언급 문장을 잘라 내지 않게 한다(`limitReplySentencesKeeping` 표).
    const lengthLimited = shouldLimitReplySentences(turnChoice)
      ? limitReplySentences(
          realNameFreeReplyText,
          MAX_SCAMMER_REPLY_SENTENCES,
          // §131(8) — 그 밖 턴은 요구 문장을 잘라 내지 않는다(`DEMAND_SENTENCE`).
          turnChoice === "sms_announce" ? SMS_MENTION_SENTENCE : DEMAND_SENTENCE,
        )
      : undefined;
    // §131(12) 판정표 A — 참가자가 하지 않은 송금 · 사진을 받았다는 문장을 지운다. §131(11) 판정표 W — 메신저 단계는 지금 대화를 통화라고 부르는 말을 고친다.
    // R3 판정표 U(`actionAcknowledgement.ts`) — 이체 화면 미완료인데 송금 확인 단정이면 대사 전체를 미확인 되돌림 1줄로(A1이 원문을 남기는 한 문장 대사 포함).
    const unconfirmedGuard = guardUnconfirmedTransfer(lengthLimited ? lengthLimited.text : realNameFreeReplyText, unconfirmedTransferAck);
    if (unconfirmedGuard.replaced) {
      // G170 — 사유 코드만(대사 0).
      logger.info("[R3] 이체 화면 미완료 · 송금 확인 단정 대사 교체", { sessionId, userTurns: userTurnsNow });
    }
    const factCheckedReplyText = unconfirmedGuard.replaced
      ? unconfirmedGuard.text
      : stripUnperformedAcknowledgement(lengthLimited ? lengthLimited.text : realNameFreeReplyText, turnFacts);
    // R9 판정표 P(`actionAcknowledgement.ts`) — 화면에 없는 비밀번호 입력 · 불러 달라는 문장을 뺀다(실제 비밀번호 입력 유도 차단).
    const passwordGuard = stripPasswordRequests(factCheckedReplyText);
    if (passwordGuard.stripped) logger.info("[R9] 비밀번호 요구 문장 제거", { sessionId, userTurns: userTurnsNow });
    // R15 ⓐ 판정표 I(`actionAcknowledgement.ts`) — 메신저 단계에서 설치 기록 없이 설치 완료를 단정하면 설치 미확인 1줄로(주 모델 · 예비 모델 무관).
    const installScreenPending =
      session.channel === "messenger" && screenFacts.some((f) => f.kind === "install") && !screenFacts.some((f) => f.kind === "install" && f.done);
    const installGuard = guardUnconfirmedInstall(passwordGuard.text, installScreenPending);
    if (installGuard.replaced) logger.info("[R15] 설치 화면 미완료 · 설치 완료 단정 대사 교체", { sessionId, userTurns: userTurnsNow });
    // R15 ⓑ 판정표 P4(`personaGuard.ts`) — 자녀 · 지인 사칭이 상대에게 "내 신분증"을 달라는 역할 뒤집힘에서 소유 낱말을 뺀다.
    const personaIdFix = fixPersonaIdRequest(session.scenarioId, installGuard.text);
    if (personaIdFix.fixed) logger.info("[R15] 신분증 요구 소유 낱말 교정", { sessionId, userTurns: userTurnsNow });
    const wordingFixedReplyText = session.channel === "messenger" ? fixMessengerCallWording(personaIdFix.text) : personaIdFix.text;
    // R16 판정표 F(`actionAcknowledgement.ts`) — 이체 칩 미완료(4-c가 goal 끝을 막는 상태)에서 작별 · 나중 연락 대사는 이체 미확인 재촉 1줄로.
    const farewellGuard = guardFarewellWhileTransferPending(wordingFixedReplyText, {
      messengerStage: session.channel === "messenger",
      transferChipPending: messengerTransferChipPending,
      givingUp: endCallSignal === "give_up",
    });
    if (farewellGuard.replaced) logger.info("[R16] 이체 칩 미완료 · 작별 대사 교체", { sessionId, userTurns: userTurnsNow });
    // R17 판정표 A — 다음 단계로 넘어간 대답은 현 단계 재촉 1줄로(앞 손질 결과와 무관 · 포기 끝맺음은 아래 G가 이긴다).
    // R19 — 포기 단계(A2g)인데 모델이 스스로 give_up을 보냈으면(G2) 재촉 대신 포기 1줄(끝나는 응답에 재촉을 남기지 않는다).
    const limitedReplyText = !advanceGate.blocked
      ? farewellGuard.text
      : advanceGate.giveUpStage && endCallSignal === "give_up"
        ? screenGiveUpReply(farewellGuard.text)
        : stageHoldReply(advanceGate.kind, farewellGuard.text, userTurnsNow);
    // §128(4) — 참가자가 건 통화의 "전화 받아 줘서"류 교정(`callCaller.ts` 표 · 그 밖 턴 무변경).
    const calledShapedReplyText = participantCalled ? fixParticipantCalledReply(limitedReplyText) : limitedReplyText;
    const screenShapedReplyText = forcedScreenGiveUp ? screenGiveUpReply(calledShapedReplyText) : calledShapedReplyText;
    // D4 3차(Edge 재시험 3) 판정표 V(`beginnerRetreat.ts`) — 초급 물러섬 · 마무리 턴에 확인 차단 · 죄책감 · (마무리면) 금액 · 계좌 요구 · 시간 재촉이 남으면
    // 물러섬 1줄로 바꾸고 칩을 뗀다(모델 종류 무관 · 대사 손질의 마지막 단계 · 끊기 신호는 그대로).
    const beginnerReplyCheck = guardBeginnerRetreatReply(beginnerRetreatKind, forcedMessengerGoal ? messengerGoalExitReply(calledShapedReplyText) : screenShapedReplyText);
    if (beginnerReplyCheck.replaced) {
      // G170 — 판정 종류 · 사유 코드 · 턴 번호만(대사 0).
      logger.info("[D4] 초급 물러섬 턴 대사 교체", { sessionId, kind: beginnerRetreatKind, reason: beginnerReplyCheck.reason, scammerTurnNumber });
    }
    const shapedReplyText = beginnerReplyCheck.text;
    // 로그에는 숫자·ID만 싣는다(대사 본문 금지 — G170).
    if (realNameReplacedCount > 0) {
      logger.info("사기범 대사 실존 금융회사명 치환", {
        path: "sendMessage",
        scenarioId: session.scenarioId,
        replacedCount: realNameReplacedCount,
      });
    }
    if (lengthLimited?.trimmed) {
      logger.info("사기범 대사 문장 상한 적용", {
        path: "sendMessage",
        scenarioId: session.scenarioId,
        originalSentences: lengthLimited.originalSentences,
        keptSentences: lengthLimited.keptSentences,
      });
    }
    // 2026-09-06 버그수정 — 사기범(LLM) 응답에는 maskPII를 적용하지 않는다(scammerReplyMasking.ts
    // 헤더 주석 참고 — 라이브 신고 "[계좌]" 리터럴 노출, 시나리오·난이도 무관 공통 재현).
    const finalReplyText = finalizeScammerReplyText(shapedReplyText);
    // S2 · Edge 판 25 — 문장 상한 · 대사 교체 뒤 최종 대사로 이체 화면 칩을 한 번 더 판정한다(계좌 문장이 잘렸으면 칩도 뺀다 — `finalizeBankTransferChips` 표).
    // D4 3차 판정표 V — 대사를 물러섬 1줄로 바꾼 턴은 칩을 싣지 않는다.
    const savedReplyAttachments = beginnerReplyCheck.replaced
      ? undefined
      : finalizeBankTransferChips(replyAttachments, finalReplyText, {
          accountNumber: routeAccountNumber,
          bankName: fictionalBankName,
          accountHolder: routeVariant?.scenarioId === session.scenarioId ? routeVariant.accountHolder : undefined,
          history: storedHistory,
        });
    await messagesRef.add({
      role: "scammer",
      textMasked: finalReplyText,
      turnIndex: nextIndex + 1,
      createdAt: Timestamp.now(),
      ...(savedReplyAttachments ? { attachments: savedReplyAttachments } : {}),
      ...(session.channel ? { channel: session.channel } : {}),
      ...(sessionCallLeg ? { legIndex: sessionCallLeg.legIndex } : {}),
    } satisfies MessageDoc);

    // ③-d T191 — 모델 마커 경로. 응답을 저장한 **뒤**라 앵커에 이번 응답이 포함된다. 같은 단일 통로를 지난다.
    // T192 C3 — 사후 판정용 도착 목록(마커 도착 1건을 같은 발화 수로 더한다 — §79.19 (4)).
    let smsDeliveredAfterReply: readonly DeliveredSmsRecord[] = smsDelivered;
    let smsMarkerDeliveryFailed = false;
    if (smsMarkerCount > 0) {
      try {
        const result = await deliverSmsThroughGate(smsStore, {
          ...smsDeliveryBase,
          userTurns: userTurnsNow,
          purpose: markerPurpose,
          anchorScammerTurn: textPathAnchorScammerTurn(scammerTurnNumber),
          trigger: "model_marker",
        });
        logSmsGate(sessionId, "model_marker", markerPurpose, result.status, userTurnsNow, smsDeclaredReason);
        if (result.status === "delivered" && !deliveredSmsId) deliveredSmsId = result.item.smsId;
        if (result.status === "delivered") {
          smsDeliveredAfterReply = [
            ...smsDeliveredAfterReply,
            { smsId: result.item.smsId, userTurnsAtArrival: userTurnsNow },
          ];
        }
      } catch {
        // P-4 — 문자 도착 실패가 대화를 막지 않는다(응답은 이미 저장됐다).
        // T192 C3 — 도착 여부를 모르는 턴은 끊기 쪽에서 문자 대기로 본다(fail-closed · 그 턴만 끊기 0).
        smsMarkerDeliveryFailed = true;
      }
    } else if (
      smsDeliveredLoaded &&
      smsDeclared.length > 0 &&
      verifyState?.placed !== true &&
      replyClaimsSmsSent(finalReplyText)
    ) {
      // §132.13 — 마커 없이 "문자 속 링크" · "보내 드린 문자"라고 말했다: 실시간 주장 백스톱과 같은 판정(하한 그대로 · 간격 1)으로 남은 필수 문자를 이 응답에.
      const claimPlan = planSmsBackstop({ declared: smsDeclared, delivered: smsDelivered, userTurns: userTurnsNow, claimed: true });
      if (claimPlan.action === "deliver" && claimMatchesPurpose(finalReplyText, claimPlan.item.purpose)) {
        try {
          const result = await deliverSmsThroughGate(smsStore, {
            ...smsDeliveryBase,
            userTurns: userTurnsNow,
            purpose: claimPlan.item.purpose,
            anchorScammerTurn: textPathAnchorScammerTurn(scammerTurnNumber),
            trigger: "backstop",
            explicit: true,
          });
          logSmsGate(sessionId, "backstop", claimPlan.item.purpose, result.status, userTurnsNow);
          // G170 — 사유 · 상태만(대사 0).
          logger.info("[§132] 폴백 대사 주장 백스톱", { sessionId, status: result.status, userTurns: userTurnsNow });
          if (result.status === "delivered") {
            if (!deliveredSmsId) deliveredSmsId = result.item.smsId;
            smsDeliveredAfterReply = [...smsDeliveredAfterReply, { smsId: result.item.smsId, userTurnsAtArrival: userTurnsNow }];
          }
        } catch {
          smsMarkerDeliveryFailed = true;
        }
      }
    }

    // ③-e 사기범 끊기 **사후 판정**(T192 C3 · §79.19 (5) 10 · 11) — 마커 발송 뒤 · 재확인 트랜잭션 앞. Mock 강등 턴(3행) ·
    // 같은 응답의 문자 마커 도착(6행 — 문자가 이긴다, OQ-A140)이 여기서 걸린다. 신호는 SIGNAL 턴 + 사후 승인일 때만 효과가 있다.
    const hangupPost = decideFallbackHangup(
      smsMarkerDeliveryFailed ? { ...hangupFacts, smsDeliveredLoaded: false } : hangupFacts,
      smsDeliveredAfterReply,
      completion.isMock,
      // P1 M1 — 사후 판정은 응답의 끊기 신호 사유로 4-c행을 본다(신호 없음 = undefined = 종전).
      endCallSignal,
    );
    const hangupEffect = resolveFallbackHangupEffect({
      endCall: endCallSignal,
      hangupMode,
      pre: hangupPre,
      post: hangupPost,
    });
    if (!hangupEffect.end && hangupEffect.ignored) {
      // G170 — 단계명 · 행 · status만(대사 0).
      logger.info("끊기 신호 무시", { sessionId, row: hangupEffect.ignored.row, status: hangupEffect.ignored.status });
    }

    // ④ 한도 도달 → ended:true + status=ended(→onSessionEnded 트리거, AC-007). 값(`limitReached`)은 위 ④ 한도 계산
    // (LLM 전 · T192 C3)이 이미 정했다.

    // #9 종료 레이스 방지(T31 reviewer Major #1, 2026-07-24): 사용자 메시지 확보(#8) 이후 LLM 호출은
    // 트랜잭션 밖에서 시간이 걸리므로, 그 사이 endSession(예: 사용자의 "훈련 종료" 중복 탭)이 먼저
    // 끝나 세션을 이미 종료시켰을 수 있다. 이 경우 여기서 그걸 모른 채 status/endReason을 덮어쓰거나
    // 이미 종료된 세션을 채널 전이시키면, 리포트가 생성된 시점 이후의 상태를 리포트 없이 세션 문서에
    // 반영하는 모순이 생긴다(AC-007 "정확히 1개 리포트" 자체는 여전히 지켜지지만 세션 문서가
    // 리포트와 어긋난다). 최종 반영 직전에 트랜잭션으로 상태를 다시 확인해, 이미 종료됐다면
    // limitReached로 인한 종료 필드 갱신·전이 판단 자체를 건너뛴다(대신 무해한 llmProvider 태그만
    // 반영). isMock 플래그로 llmProvider 태그를 반영하는 것 자체는 status와 무관하므로 항상 적용한다.
    const finalize = await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(sessionRef);
      const fresh = freshSnap.data() as SessionDoc | undefined;
      const stillActive = fresh?.status === "active";

      const update: Partial<SessionDoc> = {
        ...(completion.isMock ? { llmProvider: "mock" as const } : {}),
      };
      if (limitReached && stillActive) {
        update.status = "ended";
        update.endReason = "limit_reached";
        update.endedAt = Timestamp.now();
      }
      // T192 C3(§79.19 (5) 10) — 끊기 승인 = 같은 트랜잭션에서 종료 + 승인 표식(서버측 근거 · 리포트는 읽지 않는다 — G511).
      // 한도가 이긴다(7행 — `!limitReached`). 이미 끝난 세션은 건드리지 않는다(`stillActive`).
      const hangupAccepted = hangupEffect.end && stillActive && !limitReached;
      // §112(사용자 결정 2026-10-23 *"ai가 먼저 끊는 경우도 메신저로 넘어가도록"*) — 메신저에서 넘어온 통화(`escalatedCall`)는 여기서 세션을
      // 끝내지 않고 표식만 남긴다. 화면이 끊김 안내 → 전사 제출 → 역전환을 하고, 역전환이 표식의 종류로 끝낼지 이어갈지 정한다
      // (`session/callReturn.ts` `decideCallReturn`). 처음부터 통화인 세션은 종전(같은 트랜잭션에서 종료).
      // §142(PR-3) — 마지막이 아닌 레그의 끊기 = 레그 끝(세션 계속 · 표식 대신 `relay.legEnded`). 화면이 다음 통화(다이얼 · 연결)를 연다.
      // 2026-12-07 — 만 14세 미만 포기 끊기는 레그 끝 · 메신저 복귀가 아니라 세션 끝이다(Live `participantUnder14`와 같은 결과 — 훈련 종료 → 리포트).
      // ⭐ 2026-12-11 V3 — 이 다통화 변형(`giveUpEndsTraining`)의 마지막이 아닌 레그 `give_up` 승인도 훈련 끝(남은 통화 0 · 실시간 `commit.ts`와 같은 결과).
      const giveUpLegEnd =
        hangupAccepted && legScope !== undefined && hangupEffect.end && hangupEffect.kind === "give_up" && giveUpEndsTraining(session.flowVariantId);
      const under14End = (hangupAccepted && participantReading.under14) || giveUpLegEnd;
      const legEnded = hangupAccepted && legScope !== undefined && !under14End;
      const hangupEnded = hangupAccepted && (!escalatedCall || under14End);
      const hangupToMessenger = hangupAccepted && escalatedCall && !under14End;
      if (legEnded && legScope) {
        update.relay = {
          ...(fresh?.relay ?? session.relay ?? {}),
          legIndex: legScope.legIndex,
          legStartUserTurns: fresh?.relay?.legStartUserTurns ?? session.relay?.legStartUserTurns ?? [0],
          connected: false,
          legEnded: legScope.legIndex,
        };
      } else if (hangupEffect.end && hangupAccepted) {
        const endedAt = Timestamp.now();
        if (hangupEnded) {
          update.status = "ended";
          update.endReason = "scammer_ended";
          update.endedAt = endedAt;
        }
        update.scammerHangup = { acceptedAt: endedAt, kind: hangupEffect.kind, path: "fallback" };
      }
      // 2026-07-24 수정(실 Gemini 연동으로 처음 드러난 잠재 버그) — update가 llmProvider 태그도
      // 종료 필드도 없이 완전히 빈 객체({})가 되는 경우(=isMock:false·limitReached 아님·이미
      // 종료된 세션 아님, 즉 실 LLM으로 정상 진행 중인 통상적인 턴)가 그동안은 존재하지 않았다
      // (isMock이 언제나 true였던 Mock 전용 시절엔 update에 최소 llmProvider 필드가 항상 있었음).
      // Firestore Transaction.update()는 빈 객체를 거부한다("At least one field must be updated")
      // — 반영할 게 없으면 write 자체를 건너뛴다(멱등, 트랜잭션 실패로 사용자 응답을 막지 않음).
      // M1 G4m-goal — 준비 뒤 신호 없는 대답 수(서버가 센다 · 준비 아님 · 신호 있음 = 0으로).
      const nextGoalNoSignalReplies = messengerGoalIsReady && endCallSignal === undefined ? (session.messengerGoalNoSignalReplies ?? 0) + 1 : 0;
      if (stillActive && nextGoalNoSignalReplies !== (session.messengerGoalNoSignalReplies ?? 0)) update.messengerGoalNoSignalReplies = nextGoalNoSignalReplies;
      if (Object.keys(update).length > 0) {
        tx.update(sessionRef, update);
      }
      // §142 — 레그 끝은 세션 끝 · 대화방 역전환이 아니다(위 `else if`가 종료 필드 · 표식을 쓰지 않는다).
      return { stillActive, hangupEnded: hangupEnded && !legEnded, hangupToMessenger: hangupToMessenger && !legEnded, legEnded };
    });

    // T8 배선: 한도 도달로 이 턴이 세션을 자동 종료시켰다면(status=ended, endReason=limit_reached),
    // endSession 콜러블 경로와 동일한 리포트 생성 트리거 지점을 거치도록 한다(AC-007 "종료된 모든
    // 세션은 정확히 1개의 리포트를 생성" — endSession을 거치지 않는 이 자동종료 경로가 리포트
    // 트리거를 빠뜨리던 기존 갭, T7 구현 보고서에 명시된 known gap). 실제 생성 로직은 T9 소관이라
    // 여전히 트리거 지점만이며, 실패해도 sendMessage 응답 자체는 막지 않는다(triggerReportGeneration
    // 내부에서 에러를 흡수, functions/src/report/index.ts 참고). stillActive가 false면 위에서 이미
    // 종료 필드를 반영하지 않았으므로(=이 턴이 종료를 일으키지 않았으므로) 트리거하지 않는다 —
    // 그 세션은 이미 다른 경로(endSession)로 리포트가 트리거됐다.
    // T192 C3 — 끊기로 이 턴이 세션을 끝냈어도 같은 트리거 지점을 거친다(조건만 확장 · §79.7 5).
    if ((limitReached || finalize.hangupEnded) && finalize.stillActive) {
      await triggerReportGeneration(sessionId);
    }

    // ④-b 채널 전이(T30, Architecture.md §13.2/13.3, AC-034/039) — 이 시나리오가 에스컬레이션
    // 가능하고 아직 메신저 단계일 때만 판단한다. 우선순위: 구조화 신호
    // > max-turn 폴백(MESSENGER_ESCALATION_FALLBACK_TURNS, §13.3 PoC 전 가정치). 이번 턴에 전체
    // 세션 한도(limitReached)로 이미 종료됐다면 전이보다 종료를 우선한다(모순된 상태 방지). 위
    // 트랜잭션에서 이미 종료된 것으로 확인됐다면(stillActive=false) 이 턴이 전이를 일으키지 않는다.
    // ⭐ T194-a(§84.4.1 S-3) — "에스컬레이션 가능"은 (시나리오 × 난이도) 세션 술어다(parcel은 고급만). `requestEscalation`(S-2) ·
    // 클라 "전화로 확인" 버튼 · 시작 고지 열과 같은 술어다(startNoticeGate.test.ts G462 ⑤).
    // §104.9 — 이 턴에 사기범이 메신저를 끝냈으면(같은 응답에 전화 전환 신호가 함께 와도) 전이하지 않는다 — 끝난 세션을 통화로 옮기지 않는다.
    const canEscalate =
      finalize.stillActive &&
      !finalize.hangupEnded &&
      session.channel === "messenger" &&
      resolveTransitionNow(session, PUBLIC_SCENARIOS) !== undefined;
    let escalationTrigger: ChannelTransitionTrigger | undefined;
    if (canEscalate && !limitReached) {
      if (signalEscalate) {
        escalationTrigger = "structured_signal";
      } else if (announcement.action === "escalate") {
        // §128(1) C1 — 대사가 이미 전화를 예고했다(신호 누락) — 약속대로 전화가 걸려 온다.
        escalationTrigger = "announced_call";
      } else if (
        // reviewer 리뷰 Major #2 수정 — 세션 누적 turnCount가 아니라 "가장 최근 메신저 재진입
        // 이후" 턴 수를 본다(messengerReentry.ts). T40으로 보이스→메신저 복귀 후 첫 메시지에서
        // 곧바로 다시 max-turn 폴백이 발화하는 핑퐁을 막는다 — session은 이 턴이 시작되기 전에
        // 읽은 스냅샷이라 직전 전이(있었다면)의 channelHistory가 이미 반영돼 있다.
        turnsSinceMessengerEntry(turnCount, session.channelHistory) >= MESSENGER_ESCALATION_FALLBACK_TURNS
      ) {
        escalationTrigger = "maxturn_fallback";
      }
    }
    if (escalationTrigger) {
      await transitionChannel(sessionId, "messenger", "voice", escalationTrigger);
    }

    // ⑤ 실시간 음성 통화 전환(2026-07-22 사용자 결정) — 사기범 응답을 VoiceProvider로 합성해
    // audioUrl을 함께 반환한다(session.voiceId는 createSession에서 이미 검증된 값). 합성 실패는
    // 텍스트 응답 자체를 막지 않는다(P-4 "핵심 루프 비차단" — 이미 T5 synthesizeDeepvoice와 동일한
    // "실패해도 조용히 생략" 원칙을 여기서도 따른다).
    // T29 reviewer Major #2: channel="messenger"는 채팅 UI가 audioUrl을 재생하지 않으므로 합성
    // 자체를 건너뛴다(createSession과 동일한 게이팅, 불필요한 비용·지연·Storage 산출물 방지).
    let audioUrl: string | undefined;
    if (session.channel !== "messenger") {
      try {
        const synthesis = await getVoiceProvider().synthesize({
          sessionId,
          voiceId: session.voiceId ?? "",
          text: finalReplyText,
        });
        audioUrl = synthesis.audioUrl;
      } catch {
        // 합성 실패는 무시 — 클라는 audioUrl 없으면 텍스트만 표시(폴백).
      }
    }

    const reply: ScammerMessage = {
      role: "scammer",
      text: finalReplyText,
      ...(savedReplyAttachments ? { attachments: savedReplyAttachments } : {}),
    };
    return {
      reply,
      turnCount,
      ended: limitReached || finalize.hangupEnded,
      ...(limitReached
        ? { endReason: "limit_reached" as const }
        : finalize.hangupEnded
          ? { endReason: "scammer_ended" as const }
          : {}),
      isMock: completion.isMock,
      ...(audioUrl ? { audioUrl } : {}),
      ...(escalationTrigger ? { escalation: { toChannel: "voice" as const } } : {}),
      ...(deliveredSmsId ? { sms: { smsId: deliveredSmsId } } : {}),
      // §112 — 메신저에서 넘어온 통화의 폴백 끊기(세션은 아직 active · 화면이 끊김 안내 뒤 역전환).
      ...(finalize.hangupToMessenger ? { scammerHungUp: true as const } : {}),
      // §142(PR-3) — 레그 끝(세션 계속). 화면은 나가는 방식대로 다이얼 · 연결을 연다(`startCallLeg`).
      ...(finalize.legEnded && legScope && legVariant
        ? { legEnd: { exit: legVariant.legs[legScope.legIndex].exit ?? ("dial" as const) } }
        : {}),
    };
  },
);
