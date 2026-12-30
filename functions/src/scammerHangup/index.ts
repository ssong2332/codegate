// T192 C1 — `requestScammerHangup` 콜러블(Architecture.md §79.5 · AC-103 · DECISIONS #138 · ADR-0021).
//
// 실시간(Gemini Live) 경로에서 모델이 `end_call`(BLOCKING — 배선은 C3 · C5)을 부르면 클라가 이 콜러블로
// 서버 판정을 받는다. 승인되면 트랜잭션으로 `sessions/{sid}.scammerHangup` 표식을 쓴다.
//
// ⛔ 이 모듈이 **하지 않는 것**(리뷰 체크포인트):
//   - 세션 종료(`status` · `endReason` · `endedAt` write) — 끝내는 것은 전사 제출 뒤 `endSession`(§79.9)
//   - LLM 경로 import(`../roleplay` · `../llm`) — 시크릿 선언 0을 유지한다(G212 파일 폐포). 판정 함수는
//     잎 모듈 `decide.ts`다.
//   - 리포트 트리거 — 리포트는 `endSession`이 개시한다(§79.5 · G511 — 리포트는 사유를 읽지 않는다).
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { assertAnonymousChallengeScope } from "../shared/anonymousGate";
import { findVerifyInterceptItem } from "../scenarios/verifyIntercept";
import { resolveDeclaredSms, sessionDeclaresInCallSms } from "../inCallSms/smsGate";
import { readDeliveredSms } from "../inCallSms/smsDelivery";
import type { SessionDoc } from "../shared/types";
import { decideAndMarkRealtimeHangup, isVerifyInterceptSession } from "./commit";
import { findFlowVariant } from "../scenarios/flowVariants";
import { currentLegHoldsScreens, currentLegIndex, giveUpEndsTraining, legHangupAdjustments } from "../callLegs/legPlan";
import { LEG_DIAL_SMS_PENDING_GUIDANCE, isLegDialSmsPending } from "../callLegs/legHandoff";
import { deliverLoanDisbursedSmsIfDue } from "../callLegs/loanReviewOrder";
import { LOAN_REVIEW_UNREPORTED_GUIDANCE, loanReviewUnreported } from "../callLegs/loanReview";
import { goalFollowUpFor, hasCompletedGoalAction, isDecisionScreenPending, isLegScreenHoldPending, isVerbalTransferPending, readMockScreenCompletion, hasWaitingShortfall, settleDeclinedShortfall, type MockScreenCompletion } from "./goalAction";
import { scammerHangupGuidance } from "./guidance";
import { readScammerHangupRequest } from "./readRequest";
import type { RequestScammerHangupRequest, RequestScammerHangupResponse } from "./types";

ensureFirebaseAdminApp();

/** 세션 소유권 검증 — `inCallSms/index.ts`의 같은 이름 함수와 같은 규칙(익명 uid도 자기 세션이면 성립). */
async function loadOwnedSession(sessionId: string, uid: string): Promise<SessionDoc> {
  const snap = await getFirestore().collection("sessions").doc(sessionId).get();
  if (!snap.exists) {
    throw new HttpsError("failed-precondition", "존재하지 않는 세션입니다.");
  }
  const session = snap.data() as SessionDoc;
  if (session.uid !== uid) {
    throw new HttpsError("permission-denied", "본인 세션이 아닙니다.");
  }
  return session;
}

export const requestScammerHangup = onCall<
  RequestScammerHangupRequest,
  Promise<RequestScammerHangupResponse>
>(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  }
  // T192 C3(§79.19 (6) ② ③ · G558) — 판독은 순수 함수 하나 · 세션 read **앞**(무효 요청이 read 비용을 태우지 않는다).
  const { sessionId, userTurns, pendingInstruction, kind, participantSaidSent, participantSilent, screenInProgress, participantUnder14, silentBeforeHangup, participantDisengaged, shortfallDeclined } = readScammerHangupRequest(request.data);

  const session = await loadOwnedSession(sessionId, request.auth.uid);
  assertAnonymousChallengeScope(request.auth, session);

  // 대출 상담원 통화 — 결과를 보고하기 전에는 정상 종료를 받지 않는다(포기 끊기 · 끝난 세션은 아래 판정 그대로).
  if (kind === "goal" && session.status === "active" && loanReviewUnreported(session)) {
    logger.info("사기범 끊기 판정", { sessionId, path: "realtime", status: "blocked_pending", row: "LR", kind, userTurns });
    return { status: "blocked_pending", guidance: LOAN_REVIEW_UNREPORTED_GUIDANCE };
  }

  // T192 C3(§79.19 (4)) — 6행 서버 항(문자 대기)의 입력. 문자를 선언한 세션에서만 트랜잭션 **밖**에서 읽는다
  // (밖 읽기의 경합은 같은 배치의 문자 호출뿐이고 클라 배치 항이 막는다 — §79.19 (3)). 읽기 실패는 throw →
  // 클라 `endCallFailureInstruction`(끊기 0 · fail-closed).
  // 판정표 TU — 참가자가 모자란 금액을 더 보내지 않겠다고 했으면 아래 판정 전부가 받은 만큼으로 본다.
  const delivered = settleDeclinedShortfall(
    sessionDeclaresInCallSms(session.scenarioId, session.flowVariantId)
      ? await readDeliveredSms(getFirestore().collection("sessions").doc(sessionId))
      : [],
    shortfallDeclined === true,
  );

  const db = getFirestore();
  const sessionRef = db.collection("sessions").doc(sessionId);
  // §108 — 4행 입력(목표 화면 행동 완료) · 실패 = 미완료(fail-closed).
  // ⭐ P1 M1 — 종전에는 확인 무력화 · 후속 단계 세션에서만 계산했다. 이제 선언을 해석할 수 있는 모든 세션에서 계산한다(4-c행 입력과 같은 읽기).
  let goalActionDone = false;
  // §115 — 후속 단계 변형(기관 사칭 고급 2벌)만 값이 있다. 막힌 응답의 문면을 고르는 데도 쓴다.
  const followUpUserTurns = goalFollowUpFor(session.scenarioId, session.flowVariantId);
  const verifySession = isVerifyInterceptSession(session);
  // §142 — 다통화 변형은 현재 레그 선언(마지막이 아닌 레그에는 결정 화면이 없다 — 4-c는 마지막 레그 안전계좌 화면).
  const { declared, reason: declaredReason } = resolveDeclaredSms(session.scenarioId, session.flowVariantId, { relay: session.relay, loanReview: session.loanReview?.outcome, skipped: session.lowBalanceSkip });
  const decisionScreenInput = {
    scenarioId: session.scenarioId,
    flowVariantId: session.flowVariantId,
    delivered,
    declared,
    declaredKnown: declaredReason === undefined,
    verifyEnabled: verifySession,
    followUpUserTurns,
  };
  // P1 M1 — 4-c행 입력. 읽기 실패면 화면이 없다고 보고 선언만으로 판정한다(결정 화면을 선언한 루트 = 대기 · fail-closed · `give_up`은 그대로 통과).
  let decisionScreenPending = isDecisionScreenPending({ ...decisionScreenInput, delivered: [], mockScreens: [] });
  // V6 — 화면 보류 레그 판정도 같은 기록을 본다(읽기 실패 = [] = 종전 · fail-closed).
  let mockScreens: MockScreenCompletion[] = [];
  try {
    mockScreens = await readMockScreenCompletion(sessionRef);
    goalActionDone = hasCompletedGoalAction({
      delivered,
      mockScreens,
      declared,
      declaredKnown: declaredReason === undefined,
      userTurns,
      followUpUserTurns, // §115 C-5
    });
    decisionScreenPending = isDecisionScreenPending({ ...decisionScreenInput, mockScreens });
  } catch {
    goalActionDone = false;
  }
  // 판정표 VD(2026-11-24 페르소나 점검 N3) — 말로 계좌를 부르는 송금 루트는 참가자가 보냈다고 말하기 전 goal 끊기를 막는다(4-c · give_up 통과 · 클라 값 부재 = 종전).
  const verbalTransferPending = isVerbalTransferPending(session.flowVariantId, participantSaidSent);
  if (verbalTransferPending) decisionScreenPending = true;
  // §142 — 다통화 변형의 마지막이 아닌 레그(레그 끝 끊기). 이 레그에는 결정 화면 · 후속 단계가 없다(4-c · 4-b 입력 거짓).
  const variant = findFlowVariant(session.flowVariantId);
  const legAdj = variant && variant.scenarioId === session.scenarioId ? legHangupAdjustments(variant, session.relay, userTurns) : undefined;
  const legScope = legAdj?.nonLastLeg
    ? {
        nonLastLeg: true as const,
        legIndex: currentLegIndex(variant!, session.relay),
        turnsSinceLegStart: legAdj.turnsSinceLegStart,
        // 실기기 신고 F2 — 다음 번호가 문자에만 있는 레그는 그 문자가 도착하기 전 끊기를 막는다(4-b).
        dialSmsPending: isLegDialSmsPending(variant, session.relay, delivered.map((d) => d.smsId)),
        // ⭐ PR-B — 화면 보류 레그(기관 고급 통화 1)는 이체 · 대출 신청 화면을 마치기 전 goal 끊기를 막는다(4-c).
        ...(currentLegHoldsScreens(variant!, session.relay) ? { screenHoldPending: isLegScreenHoldPending({ scenarioId: session.scenarioId, declared, delivered, mockScreens }) } : {}),
        // ⭐ 2026-12-11 V3 — `give_up` 승인 = 훈련 끝(남은 통화 0).
        ...(giveUpEndsTraining(session.flowVariantId) ? { giveUpEndsTraining: true as const } : {}),
      }
    : undefined;
  const decision = await db.runTransaction((tx) =>
    decideAndMarkRealtimeHangup<FirebaseFirestore.DocumentReference>(
      tx,
      {
        session: sessionRef,
        verifyOffer: (scenarioId) => {
          const item = findVerifyInterceptItem(scenarioId);
          return item ? sessionRef.collection("verifyIntercept").doc(item.offerId) : undefined;
        },
        ...(legScope ? { legScope } : {}),
      },
      { userTurns, pendingInstruction, kind, ...(participantSilent ? { participantSilent: true } : {}), ...(screenInProgress ? { screenInProgress: true } : {}), ...(participantUnder14 ? { participantUnder14: true } : {}), ...(participantDisengaged ? { participantDisengaged: true } : {}) },
      delivered,
      Timestamp.now(),
      goalActionDone,
      followUpUserTurns !== undefined && !goalActionDone,
      decisionScreenPending,
    ),
  );

  // 관측(G170 — 단계명 · 숫자만). 라이브 관측(AC-103 (h))에서 승인/거절 행을 가르는 유일한 기록이다.
  logger.info("사기범 끊기 판정", {
    sessionId,
    path: "realtime",
    status: decision.status,
    row: decision.row,
    kind,
    userTurns,
    goalActionDone,
    decisionScreenPending,
    ...(shortfallDeclined ? { shortfallDeclined } : {}),
    // 2026-12-13 — 마지막이 아닌 레그는 이 값이 실제 4-c 입력이다(`decisionScreenPending`은 그 레그에서 판정에 안 쓰인다).
    ...(legScope?.screenHoldPending !== undefined ? { screenHoldPending: legScope.screenHoldPending } : {}),
  });

  // ⭐ 2026-11-12 판정표 LD3 — 대출 확인 전화(정당한 제3자 레그)가 끝났으면 그때 입금 안내 문자(실행 기록이 있을 때만 · 그 밖 레그 = 0).
  // 2026-12-07 — 만 14세 미만 포기 끊기가 마지막이 아닌 레그에서 승인되면 레그 끝이 아니라 세션 끝이다: 세션 끝 표식을 남기고 `legEnd`는 싣지 않는다.
  const under14End = Boolean(participantUnder14 && legScope && decision.hangup) && decision.trainingEnded !== true;
  if (under14End) {
    await sessionRef.update({ scammerHangup: { acceptedAt: Timestamp.now(), kind, path: "realtime" } });
  } else if (legScope && decision.hangup && decision.trainingEnded !== true) await deliverLoanDisbursedSmsIfDue(sessionRef, sessionId);

  // §115 — 후속 단계가 남아 막혔으면 되풀이 금지 문면(그 밖은 종전 문면).
  const followUpPending = followUpUserTurns !== undefined && !goalActionDone;
  // §127 — 할 일을 마친 뒤 6행에 막혔으면 다시 끊으라는 문면.
  const legEnd =
    legScope && decision.hangup && !under14End && decision.trainingEnded !== true
      ? { legEnd: { exit: variant!.legs[legScope.legIndex].exit ?? ("dial" as const) } }
      : {};
  // F2 — 번호 문자 전이라 막혔으면 그 문자를 먼저 보내라는 문면.
  const guidance =
    legScope?.dialSmsPending && decision.status === "blocked_follow_up"
      ? LEG_DIAL_SMS_PENDING_GUIDANCE
      : scammerHangupGuidance(decision.status, { followUpPending, goalActionDone, verbalTransferPending, shortfallPending: hasWaitingShortfall(declared, delivered), giveUp: kind === "give_up", silentBeforeHangup });
  return { status: decision.status, guidance, ...legEnd };
});
