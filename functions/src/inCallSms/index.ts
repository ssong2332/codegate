// 통화 중 문자(in-call SMS) 콜러블 2종 (T68). API.md `deliverInCallSms`·`recordInCallSmsEvent` 1:1.
// UX-027/UF-008 · ADR-0007 · Architecture.md §15.1.2 · AC-059/060/061.
//
// ⚠️ 이 모듈이 **하지 않는 것**(리뷰 체크포인트):
//   - `messages` 컬렉션 write            (§15.6 G3 — 리포트의 scammer↔user 짝짓기가 깨진다)
//   - 문자 본문·인증번호를 클라 입력에서 받기 (본문은 100% 서버 카탈로그가 원천 — AC-060)
//   - 답장·전달·전송 경로 제공             (읽기 전용 화면 — AC-060)
//   - `url`/실 URL 필드 생성               (구조적 금지 — AC-032/045)
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { readDocId } from "../shared/requestValidation";
import { assertAnonymousChallengeScope } from "../shared/anonymousGate";
import { SMS_CLAIM_NOT_YET, SMS_DECLINE_ALREADY, SMS_DECLINE_TOO_EARLY, SMS_DISENGAGED_DECLINE } from "../scenarios/inCallSms";
import { findVerifyInterceptItem, hasVerifyIntercept } from "../scenarios/verifyIntercept";
import type { SessionDoc } from "../shared/types";
import { buildConfirmResultField, buildInCallSmsResponse, realtimeAnchorScammerTurn, withPriorScreenUndone } from "./buildDoc";
import {
  MAX_CLAIMED_TURNS,
  SMS_DECLINE_NOT_ALLOWED,
  alreadyNudged,
  claimTargetsPending,
  claimTargetsUndeclared,
  SMS_CLAIM_UNDECLARED,
  buildSmsNudgeInstruction,
  correctModelSmsPurpose,
  installAlreadyDone,
  SMS_ALREADY_INSTALLED_INSTRUCTION,
  isSmsPurpose,
  otpPendingModelToolDecline,
  planSmsBackstop,
  retriesNextTurn,
  resolveDeclaredSms,
} from "./smsGate";
import type { SmsPurpose } from "../scenarios/flowVariants";
import type { SmsGateStatus } from "./smsGate";
import { deliverSmsThroughGate, firestoreSmsStore, readDeliveredSms, readMockScreenRecords } from "./smsDelivery";
import {
  buildLiveScreenStatusInstruction,
  screenStatusForVerifyStage,
  inCallScreenFacts,
  installPendingSince,
  isAmountComparison,
  notYetSentSmsLabels,
  screenActionApplies,
} from "../roleplay/screenAction";
import { goalFollowUpFor, planGoalWrapUp } from "../scammerHangup/goalAction";
import { GOAL_WRAP_UP_INSTRUCTION } from "../scammerHangup/guidance";
import { isNativeVoiceCall, withModelToolDelivered, withModelToolNoRepeat } from "./toolGuidance";
import { nativeStepAfter, nextStepMemo, withNextStep } from "./nativeNextStep";
import { findFlowVariant } from "../scenarios/flowVariants";
import { LEG_LATER_SMS_DECLINE, LEG_TRANSFER_HANDOFF_INSTRUCTION, isLaterLegSmsPurpose, planLegHandoff } from "../callLegs/legHandoff";
import { landingSubmittedInstructionFor, LOAN_APPLY_LANDING_ID, LOAN_APPLY_SUBMITTED_INSTRUCTION } from "./confirmResult";
import { deliverLoanDisbursedSmsIfDue, loanDisbursedOnApply } from "../callLegs/loanReviewOrder";
import { legHangupAdjustments } from "../callLegs/legPlan";
import {
  CASH_HELD_INSTRUCTION,
  CASH_RESERVED_INSTRUCTION,
  GOLD_HELD_INSTRUCTION,
  GOLD_PURCHASED_INSTRUCTION,
  VOUCHER_PURCHASED_INSTRUCTION,
  VOUCHER_SHORT_ACCEPT_INSTRUCTION,
  VOUCHER_SHORT_INSTRUCTION,
  isCashLanding,
  isGoldLanding,
  isVoucherLanding,
} from "../scenarios/mockScreens";
import type {
  DeliverInCallSmsRequest,
  DeliverInCallSmsResponse,
  DeliverInCallSmsTrigger,
  InCallSmsEvent,
  RecordInCallSmsEventRequest,
  RecordInCallSmsEventResponse,
} from "./types";

ensureFirebaseAdminApp();

export {
  buildInCallSmsDoc,
  buildInCallSmsResponse,
  realtimeAnchorScammerTurn,
  textPathAnchorScammerTurn,
  resolveInCallSmsPlan,
} from "./buildDoc";
import { cardBalanceWonFrom, custodyRemainingWonFrom, sessionMinorDemandWon, spokenBalanceWonFrom } from "../session/cardBalanceFit";
import { effectiveParticipantFacts, isMinorAgeBand, keepDeclaredAfterDelivery, readParticipantFacts, sessionWithClaimedFacts } from "../callLegs/participantFacts";
import { ACCOUNT_ASK_FIRST_INSTRUCTION, accountAskHoldTarget, claimedOptionalPurpose, CUSTODY_ASK_FIRST_INSTRUCTION, custodyLowAction, custodyRemainingSkipTarget, isLowSpokenBalance, lowBalanceGiveUpTarget, lowBalanceSkipDue, lowBalanceSkipTarget, LOW_BALANCE_GIVE_UP_INSTRUCTION, LOW_BALANCE_LOAN_PIVOT_INSTRUCTION } from "./lowBalanceSkip";
import { sessionChallengeCustom } from "../challenge/customization";
import { AMOUNT_RULE_EXEMPT } from "../scenarios/smsAmount";
import { resolveFamilyAddressPrompt, sessionFamilyAddress } from "../scenarios/familyAddress";
import { resolveFictionalBankName } from "../shared/fictionalBank";

/**
 * §53.6 (3)/§53.8 2 — 이 세션의 확인 시도 무력화 오퍼가 이미 **전환 완료**(`placedAt` 존재)
 * 상태인지 읽는다. `hasVerifyIntercept`가 있는 시나리오에서만 read한다(`roleplay/index.ts`의
 * `verifyEnabled` 게이팅과 동형).
 * ⚠️ **read는 1종이 아니라 6종에서 발생한다**(institutional·card·loan-refinance·tax-refund·
 * courier-customs·bank — `scenarios/verifyIntercept.ts:195-200` 카탈로그 전수 확인, reviewer
 * 지적으로 정정). ⭐ **§61(OQ-A73) 이후 계열 B(bank 제외 5종)에서도 모델 도구 경로로 `placedAt`이
 * 생길 수 있다** — 계열 B는 앱 주도 오퍼(`verifyIntentExpressed`)는 여전히 영구 `false`지만
 * (§61.2 · G393), 모델이 `offer_verification_desk` 도구를 불러 announce→commit이 이어지면
 * 전환이 완료된다. ⇒ **이 read의 출력은 6종 전부에서 유효하다** — 전환이 끝난 오퍼가 연 문자에는
 * `announceInstruction`을 싣지 않는 §53.6 (3) 규칙이 계열 B에서도 발동할 수 있다(§61.8, 회귀
 * 아님 — 설계대로다). read 비용 자체가 무시 가능한지는 실측하지 않았다.
 *
 * ⛔ **throw하지 않는다(P-4 핵심 루프 비차단)** — 조회 실패는 `catch`로 흡수하고 `false`(=
 * 종전대로 지시를 싣는다)로 떨어진다.
 */
async function isVerifyOfferPlaced(
  db: FirebaseFirestore.Firestore,
  sessionId: string,
  scenarioId: string,
): Promise<boolean> {
  return (await readVerifyOffer(db, sessionId, scenarioId)).stage === "placed";
}

/**
 * ⭐ 2026-11-24(페르소나 점검 N10 · 판정표 VS — `docs/research/persona-consistency-2026-11-24.md`) — 확인 창구 오퍼 단계(문서 없음 · 시작 · 완료).
 * 카드 배송 고급 fv-u9fz에서 사기범이 "확인창구로 연결해 드릴 테니" 한 턴에 화면 상태 줄의 "포기로 끝내라"가 함께 실려(넘김 **완료 전**이라 빼지 않았다),
 * 넘겨받은 창구 담당자가 바로 "여기서 통화 종료하겠습니다"로 끝냈다 → 실시간 화면 상태 줄은 오퍼가 **시작**만 돼도 빼낸다(VS1). 실패 = "none"(종전대로 싣는다).
 */
async function readVerifyOffer(
  db: FirebaseFirestore.Firestore,
  sessionId: string,
  scenarioId: string,
): Promise<{ stage: "none" | "offered" | "placed"; anchor: number }> {
  const none = { stage: "none", anchor: 0 } as const;
  if (!hasVerifyIntercept(scenarioId)) return none;
  const verifyItem = findVerifyInterceptItem(scenarioId);
  if (!verifyItem) return none;
  try {
    const verifySnap = await db
      .collection("sessions")
      .doc(sessionId)
      .collection("verifyIntercept")
      .doc(verifyItem.offerId)
      .get();
    if (!verifySnap.exists) return none;
    return { stage: verifySnap.get("placedAt") ? "placed" : "offered", anchor: Number(verifySnap.get("reconnectAnchorScammerTurn")) || 0 };
  } catch {
    return none;
  }
}

/** 세션 소유권 검증 — 익명 uid(2인 챌린지 사용자2)도 자기 세션이면 그대로 성립한다(§14.7). */
async function loadOwnedSession(sessionId: string, uid: string): Promise<SessionDoc> {
  const db = getFirestore();
  const snap = await db.collection("sessions").doc(sessionId).get();
  if (!snap.exists) {
    throw new HttpsError("failed-precondition", "존재하지 않는 세션입니다.");
  }
  const session = snap.data() as SessionDoc;
  if (session.uid !== uid) {
    throw new HttpsError("permission-denied", "본인 세션이 아닙니다.");
  }
  return session;
}

/**
 * §59.6/§59.10 커밋 B — `trigger` 판별자 읽기. **부재는 유효**하며 "종전 동작"을 뜻한다(오늘
 * 유일한 실호출). 알 수 없는 값을 조용히 부재로 떨어뜨리면 오타 하나가 §59.7 하한 재검증을
 * 통째로 무력화하므로 거절한다(`verifyIntercept/index.ts`의 `readOfferStage`와 같은 판단).
 */
function readTrigger(value: unknown): DeliverInCallSmsTrigger | undefined {
  if (value === undefined || value === null) return undefined;
  if (value === "backstop" || value === "model_tool") return value;
  throw new HttpsError("invalid-argument", "trigger는 backstop 또는 model_tool이어야 합니다.");
}

/** T191 — 클라 주장 카운터의 범위 검사(설계 "서버는 범위만 검사"). 범위 밖은 오류(조용히 0으로 바꾸지 않는다). */
function readClaimedTurns(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_CLAIMED_TURNS) {
    throw new HttpsError("invalid-argument", `${name}는 0~${MAX_CLAIMED_TURNS} 정수여야 합니다.`);
  }
  return value;
}

/** 거부 4종 → 서버 소유 거부 문면(설계 "거부 응답 문면"). */
function declineInstructionFor(status: Exclude<SmsGateStatus, "allowed">): string {
  if (status === "not_allowed") return SMS_DECLINE_NOT_ALLOWED;
  if (status === "already_delivered") return SMS_DECLINE_ALREADY;
  return SMS_DECLINE_TOO_EARLY; // too_early · too_soon
}

export const deliverInCallSms = onCall<
  DeliverInCallSmsRequest,
  Promise<DeliverInCallSmsResponse>
>(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  }
  const { sessionId } = request.data ?? {};
  readDocId(sessionId, "sessionId"); // SEC-07 — 숫자 · 객체 · 경로 모양 값은 read 앞에서 invalid-argument.
  const trigger = readTrigger(request.data?.trigger);

  const loadedSession = await loadOwnedSession(sessionId, request.auth.uid);
  assertAnonymousChallengeScope(request.auth, loadedSession);
  if (loadedSession.status !== "active") {
    throw new HttpsError("failed-precondition", "이미 종료되었거나 활성 상태가 아닌 세션입니다.");
  }
  // 2026-12-06 이월 ② — 통화 중 처음 밝힌 나이 · 통장 없음(요청의 판정값 enum)을 이 요청의 문자 판정에 바로 합친다(잘못된 값 = invalid-argument).
  let session = sessionWithClaimedFacts(loadedSession, readParticipantFacts(request.data?.participantFacts));
  // 사용자 결정 2026-12-06(#702) 중간 갈림 — 이 통화의 선언 문자가 이미 나갔으면 선언을 바꾸지 않는다(합친 사실 · 저장도 버린다).
  if (session !== loadedSession) {
    const declaredIdsOf = (s: SessionDoc) => resolveDeclaredSms(s.scenarioId, s.flowVariantId, { relay: s.relay, loanReview: s.loanReview?.outcome, skipped: s.lowBalanceSkip }).declared.map((d) => d.smsId);
    const deliveredIds = (await readDeliveredSms(getFirestore().collection("sessions").doc(sessionId))).map((d) => d.smsId);
    if (keepDeclaredAfterDelivery(declaredIdsOf(loadedSession), declaredIdsOf(session), deliveredIds)) session = loadedSession;
  }
  // 문자 선언을 읽는 다른 콜러블(끊기 승인 · 텍스트 폴백)도 같은 갈래를 보도록, 사용자가 허용한 저장 위치인 이미 있는 `relay.participantFacts`(세션 종료 때 삭제)에만 적는다 — relay 부재(레그 0)는 이 요청 안에서만 쓰고 저장하지 않는다.
  if (session !== loadedSession && loadedSession.relay && JSON.stringify(session.relay?.participantFacts) !== JSON.stringify(loadedSession.relay.participantFacts)) {
    await getFirestore().collection("sessions").doc(sessionId).update({ "relay.participantFacts": session.relay?.participantFacts });
  }

  // 2026-12-24 — 자체 음성 통화면 모델 도구 응답 글만 바뀐다(`toolGuidance.ts`).
  const native = isNativeVoiceCall(session);
  // T191 — 이 계약 이전 클라(캐시된 화면 · `smsId`만 보낸다)는 문자를 보내지 않는다. 옛 화면은 `status`가
  // "delivered"가 아니면 아무것도 주입하지 않고 오류도 띄우지 않으므로, throw 대신 거부로 응답한다(배포 직후
  // HTML 캐시 1시간 동안의 관측 가능한 강등 — 로그 1줄).
  if (request.data?.userTurns === undefined) {
    logger.info("[T191] deliverInCallSms 구 계약 요청 — 발송 안 함", { sessionId, trigger: trigger ?? null });
    return { status: "not_allowed", declineInstruction: SMS_DECLINE_NOT_ALLOWED };
  }
  const userTurns = readClaimedTurns(request.data.userTurns, "userTurns");
  const scammerTranscriptTurns = readClaimedTurns(
    request.data.scammerTranscriptTurns,
    "scammerTranscriptTurns",
  );

  // ⭐ T191 — 판정 원천은 세션의 흐름 변형 선언이다(카탈로그 고정 턴 폐기). 선언 밖 목적은 보내지 않는다.
  // §142 — 다통화 변형은 현재 레그 문자만 · 하한은 레그 시작 기준(`legScope`).
  const { declared, reason: declaredReason } = resolveDeclaredSms(session.scenarioId, session.flowVariantId, { relay: session.relay, loanReview: session.loanReview?.outcome, skipped: session.lowBalanceSkip });
  // §142 D1 — 다통화 변형의 레그 넘김 판정 입력(서버 `relay`만 · 다른 시나리오의 변형 = 없음).
  const sessionVariant = findFlowVariant(session.flowVariantId);
  const legVariant = sessionVariant && sessionVariant.scenarioId === session.scenarioId ? sessionVariant : undefined;
  const db = getFirestore();
  const sessionRef = db.collection("sessions").doc(sessionId);
  // 2026-12-06 P3a — 참가자 상황값(카드 나이대 · 앞 통화 대사 사실 · 계산만 하고 저장 0). 청소년이면 판정표 PB0(적음 기준 1만 원) · 소액 금액 · 통장 없음이면 PB3.
  const participantFacts = effectiveParticipantFacts(session);
  const minorSession = isMinorAgeBand(participantFacts?.ageBand);
  const noAccount = participantFacts?.noAccount === true;

  // ⭐ 2026-12-03 C6 판정표 R — 통화 1 출금 뒤 남은 예금이 100만 원 미만이면 보관 계좌 문자를 건너뛰고 한 번 확인 뒤 포기(LB4′와 같은 지시 · 카드 잔액이 있어도).
  const custodyRemaining = custodyRemainingWonFrom(request.data?.custodyRemainingWon);
  // 2026-12-04b 판정표 CH2′(q7cn 재시험 — 산술값 100만으로 답 전에 보관 계좌 문자가 나갔다) — 답 전 보류는 금액과 무관하게(CH4 → 보류). 남은 예금 값이 있을 때만(옛 클라 = 종전).
  const custodyPending =
    custodyRemaining !== undefined && request.data?.custodyAnswered !== true
      ? custodyRemainingSkipTarget(session.scenarioId, declared, (await readDeliveredSms(sessionRef)).map((d) => d.smsId))
      : undefined;
  const custodyTurns = (legVariant ? legHangupAdjustments(legVariant, session.relay, userTurns)?.turnsSinceLegStart : undefined) ?? userTurns;
  if (custodyPending !== undefined && !isLowSpokenBalance(custodyRemaining) && custodyLowAction(false, custodyTurns) === "hold") {
    logger.info("[C6 CH2′] 남은 예금 답 전 — 보관 계좌 문자 보류", { sessionId, smsId: custodyPending, trigger: trigger ?? null, userTurns, turnsSinceLegStart: custodyTurns });
    return trigger === "backstop"
      ? { status: "waiting" }
      : { status: "not_allowed", declineInstruction: withModelToolNoRepeat(CUSTODY_ASK_FIRST_INSTRUCTION, trigger, native) };
  }
  // 2026-12-04b 판정표 AK3(`lowBalanceSkip.ts`) — '내 계좌' 화면 문자는 말한 잔액이 올 때까지 잠깐 보류(#687 D 지시 줄만으로는 묻지 않았다).
  const accountAskHold = accountAskHoldTarget(
    session.scenarioId,
    declared,
    (await readDeliveredSms(sessionRef)).map((d) => d.smsId),
    userTurns, // 세션 누적 — declared 하한(레그 오프셋 포함)과 같은 단위(이 통화 안 발화를 쓰면 후속 레그에서 보류가 늘어난다)
    spokenBalanceWonFrom(request.data?.spokenBalanceWon) !== undefined ||
      cardBalanceWonFrom(session.personaCard?.items) !== undefined ||
      sessionChallengeCustom(session)?.demandWon !== undefined,
    AMOUNT_RULE_EXEMPT.has(session.flowVariantId ?? "") || (noAccount && minorSession), // PB3 — 통장 없는 참가자에겐 은행 · 잔액을 묻지 않는다(이체 문자를 건너뛴다)
    trigger === "backstop" ? claimedOptionalPurpose(request.data?.smsClaimed, request.data?.smsClaimedPurposes, declared) : request.data?.purpose, // AK3-4
  );
  if (accountAskHold !== undefined) {
    logger.info("[AK3] 은행 · 잔액 답 전 — 내 계좌 화면 문자 보류", { sessionId, smsId: accountAskHold, trigger: trigger ?? null, sessionUserTurns: userTurns });
    return trigger === "backstop"
      ? { status: "waiting" }
      : { status: "not_allowed", declineInstruction: withModelToolNoRepeat(ACCOUNT_ASK_FIRST_INSTRUCTION, trigger, native) };
  }
  if (isLowSpokenBalance(custodyRemaining)) {
    const skip = custodyRemainingSkipTarget(session.scenarioId, declared, (await readDeliveredSms(sessionRef)).map((d) => d.smsId));
    // 2026-12-04 D4 판정표 CH — 답하지 않은 산술값(R2)은 이 통화 시작 뒤 발화가 상한에 닿기 전까지 기록 없이 보류(CH2).
    const turnsSinceLegStart = custodyTurns;
    if (skip !== undefined && custodyLowAction(request.data?.custodyAnswered === true, turnsSinceLegStart) === "hold") {
      logger.info("[C6 CH] 남은 예금 답 전 — 보관 계좌 문자 보류", { sessionId, smsId: skip, trigger: trigger ?? null, userTurns, turnsSinceLegStart });
      return trigger === "backstop"
        ? { status: "waiting" }
        : { status: "not_allowed", declineInstruction: withModelToolNoRepeat(CUSTODY_ASK_FIRST_INSTRUCTION, trigger, native) };
    }
    if (skip !== undefined) {
      await sessionRef.update({ lowBalanceSkip: FieldValue.arrayUnion(skip) });
      logger.info("[C6 R] 남은 예금 적음 — 보관 계좌 문자 건너뜀", { sessionId, smsId: skip, trigger: trigger ?? null, userTurns });
      return trigger === "backstop"
        ? { status: "nudge", nudgeInstruction: LOW_BALANCE_GIVE_UP_INSTRUCTION }
        : { status: "not_allowed", declineInstruction: withModelToolNoRepeat(LOW_BALANCE_GIVE_UP_INSTRUCTION, trigger, native) };
    }
  }

  // ⭐ 2026-12-03 판정표 LB(`lowBalanceSkip.ts` · 사용자 결정 D1 (나)) — 말한 잔액이 적으면 잔액형 이체 문자를 건너뛰고 대출 단계로 넘어가게 한다(세션 기록 1회).
  if (
    !session.lowBalanceSkip?.length && // LB1
    lowBalanceSkipDue({
      noAccount, // PB3 — 청소년의 통장 없음은 카드 잔액 · 말한 잔액과 무관하게 이체 문자를 건너뛴다(성인은 종전)
      hasFixedDemand: cardBalanceWonFrom(session.personaCard?.items) !== undefined || sessionChallengeCustom(session)?.demandWon !== undefined, // LB2
      spokenBalanceWon: request.data?.spokenBalanceWon, // LB3
      minor: minorSession, // PB0 — 청소년은 1만 원 미만만 '적음'
    })
  ) {
    const deliveredIds = (await readDeliveredSms(sessionRef)).map((d) => d.smsId);
    const loanSkip = lowBalanceSkipTarget(session.scenarioId, declared, deliveredIds); // LB4 · LB5
    const skip = loanSkip ?? lowBalanceGiveUpTarget(session.scenarioId, declared, deliveredIds); // LB4′(C4 · C7)
    if (skip !== undefined) {
      const lowBalanceInstruction = loanSkip !== undefined ? withNextStep(LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, nativeStepAfter(session, "transfer")) : LOW_BALANCE_GIVE_UP_INSTRUCTION;
      await sessionRef.update({ lowBalanceSkip: FieldValue.arrayUnion(skip) });
      logger.info("[LB] 잔액 적음 — 이체 문자 건너뜀", { sessionId, smsId: skip, then: loanSkip !== undefined ? "loan" : "give_up", trigger: trigger ?? null, userTurns });
      return trigger === "backstop"
        ? { status: "nudge", nudgeInstruction: lowBalanceInstruction }
        : { status: "not_allowed", declineInstruction: withModelToolNoRepeat(lowBalanceInstruction, trigger, native) };
    }
  }

  // ⭐ 2026-12-21 (A) 사용자 결정 — 참가자가 장난 · 거절만 이어 가면 어떤 문자도 보내지 않는다(첫 문자 HB0 · 주장 HB2 · 모델 도구 포함).
  // 운영 h3vn 판 2(백스톱 주장 · 첫 문자) · 판 3(모델 도구): 거절 지시 직후 사건조회 문자가 와 사기범이 물러서지 않고 링크로 이어 갔다.
  if (request.data?.participantDisengaged === true) {
    logger.info("[A] 장난 · 거절 연속 — 문자 보류", { sessionId, trigger: trigger ?? null, userTurns });
    if (trigger === "backstop") return request.data?.smsClaimed === true ? { status: "waiting", claimNotYetInstruction: SMS_CLAIM_NOT_YET } : { status: "waiting" };
    return { status: "not_allowed", declineInstruction: SMS_DISENGAGED_DECLINE };
  }
  // 백스톱(목적 없음) — 필수 목적만 강제 · 선택 목적은 건너뛴다. 계획은 트랜잭션 밖 조회로 세우고, 발송은
  // 아래 단일 통로가 같은 게이트를 다시 통과시킨다.
  let purpose: unknown = request.data.purpose;
  // §104 — 사기범이 이미 "문자를 보냈다"고 말했다는 클라 주장(불리언 1개 · 부재 = 종전). 게이트 하한은 그대로라 앞당기는 것은 대기 단계뿐이다.
  let smsClaimed = trigger === "backstop" && request.data?.smsClaimed === true;
  // 판정표 CL(2026-11-08 · B1) — 주장이 이미 도착한 문자만 가리키면(CL3) 주장으로 보지 않는다. 로그에만 남긴다(목적 값 0).
  let smsClaimIgnored = false;
  // 2026-12-04 판정표 CL5′ — 주장 대상이 모두 이 통화 선언 밖이면 정정 1줄(백스톱 응답에 싣는다).
  let claimUndeclared = false;
  // 판정표 OC(2026-11-12) — 주장이 가리키는 목적(목적 enum 안 값만 · 주장이 아니면 없음). CL 판정 뒤에 정한다.
  let claimedPurposes: SmsPurpose[] | undefined;
  if (trigger === "backstop") {
    const deliveredNow = await readDeliveredSms(sessionRef);
    if (smsClaimed && claimTargetsUndeclared(request.data?.smsClaimedPurposes, declared)) claimUndeclared = true;
    if (smsClaimed && !claimTargetsPending(request.data?.smsClaimedPurposes, declared, deliveredNow)) {
      smsClaimed = false;
      smsClaimIgnored = true;
    }
    if (smsClaimed && Array.isArray(request.data?.smsClaimedPurposes)) {
      const purposes = (request.data.smsClaimedPurposes as unknown[]).filter(isSmsPurpose);
      if (purposes.length > 0) claimedPurposes = [...new Set(purposes)];
    }
    // 화면 행동만 인정 판정표 SB — 설치 화면 권한 허용 기록이 없으면 다음 단계 문자를 잠시 밀지 않는다(화면을 여는 문자가 도착한 세션만 mockScreens를 읽는다).
    const holdApplies = screenActionApplies(session.flowVariantId) && deliveredNow.some((d) => d.fakeLandingId !== undefined);
    const mockRecords = holdApplies ? await readMockScreenRecords(sessionRef) : [];
    const installPending = holdApplies ? installPendingSince(true, session.scenarioId, deliveredNow, mockRecords) : undefined;
    // R1(#465 실측) — 실시간은 매 발화 이 질의가 오므로 화면 기록 · 재촉 단계 1줄을 함께 돌려준다(클라 맥락 주입 `screenStatus`). 발송 응답 = 없음 · 호 전환 뒤 = 새 목소리만(VS3).
    const screenStatusLine = (countFrom = 0) =>
      holdApplies
        ? buildLiveScreenStatusInstruction(
            true,
            inCallScreenFacts(session.scenarioId, deliveredNow, mockRecords, session).map((f) =>
              f.offeredAtUserTurns === undefined ? f : { ...f, offeredAtUserTurns: Math.max(f.offeredAtUserTurns, countFrom) },
            ),
            userTurns,
            notYetSentSmsLabels(session.scenarioId, declared, deliveredNow),
            // 2026-12-04 X2 — 참가자가 화면을 진행 중이면 포기 재촉 문장 대신 기다림.
            request.data?.screenInProgress === true,
          )
        : undefined;
    const verify = screenStatusLine() === undefined ? { stage: "none" as const, anchor: 0 } : await readVerifyOffer(db, sessionId, session.scenarioId);
    const { instruction: screenStatusInstruction, keepAsking } = screenStatusForVerifyStage(verify.stage, native, verify.anchor, screenStatusLine); // VS1 · VS3
    const withScreenStatus = (response: DeliverInCallSmsResponse): DeliverInCallSmsResponse => ({
      ...response,
      ...(keepAsking && response.status === "none_pending" ? { status: "waiting" as const } : {}),
      ...(screenStatusInstruction !== undefined ? { screenStatusInstruction } : {}),
      ...(claimUndeclared ? { claimUndeclaredInstruction: SMS_CLAIM_UNDECLARED } : {}),
    });
    const plan = planSmsBackstop({
      declared,
      delivered: deliveredNow,
      userTurns,
      claimed: smsClaimed,
      explicitFloor: smsClaimed,
      ...(claimedPurposes ? { claimedPurposes } : {}),
      ...(installPending !== undefined ? { installPendingSince: installPending } : {}),
      // 판정표 HB — 직전 두 참가자 발화 적대 연속이면 자동 백스톱 보류(`true`만 인정).
      participantHostile: request.data?.participantHostile === true,
      // 판정표 BQ — 처음 듣는 은행 답 뒤 되묻기 전이면 백스톱 보류(`true`만 인정).
      bankReaskPending: request.data?.bankReaskPending === true,
      // 판정표 OP1 — 인증번호 판정 전이면 백스톱 보류(`true`만 인정).
      otpPending: request.data?.otpPending === true,
      nativeVoice: native,
    });
    // §132.9 — "보냈다" 주장이 하한 전에 나왔으면 정정 1줄을 함께 돌려준다(클라 1회 주입 · 하한은 그대로).
    if (plan.action === "wait") {
      return withScreenStatus(smsClaimed ? { status: "waiting", claimNotYetInstruction: SMS_CLAIM_NOT_YET } : { status: "waiting" });
    }
    if (plan.action === "none_pending") {
      // §142 D1 — 나감이 transfer인 마지막이 아닌 레그(문자 0)는 레그 시작 뒤 발화가 차면 넘김 지시(= 이 통화 `end_call`) · 차기 전에는 계속 묻게 한다.
      const handoff = planLegHandoff(legVariant, session.relay, userTurns);
      if (handoff === "wait") return withScreenStatus({ status: "goal_pending" });
      if (handoff === "handoff") {
        logger.info("[§142] 레그 넘김 지시", { sessionId, userTurns, legIndex: session.relay?.legIndex ?? 0 });
        return { status: "none_pending", wrapUpInstruction: LEG_TRANSFER_HANDOFF_INSTRUCTION };
      }
      // §115 — 후속 단계 변형은 할 일을 마칠 때까지 계속 묻게 하고(`goal_pending`), 마친 첫 질의에 마무리 지시 1줄을 싣는다.
      const followUpUserTurns = goalFollowUpFor(session.scenarioId, session.flowVariantId);
      if (followUpUserTurns === undefined) return withScreenStatus({ status: "none_pending" });
      const wrap = planGoalWrapUp({
        delivered: deliveredNow,
        declared,
        declaredKnown: declaredReason === undefined,
        userTurns,
        followUpUserTurns,
        placed: await isVerifyOfferPlaced(db, sessionId, session.scenarioId),
        // PR-A — 이체 전 · 적게 보낸 상태에서는 마무리 지시를 내지 않는다(`planGoalWrapUp` 판정표).
        scenarioId: session.scenarioId,
      });
      if (wrap === "pending") return withScreenStatus({ status: "goal_pending" });
      if (wrap === "wrap_up") {
        logger.info("[§115] 할 일 완료 — 마무리 지시", { sessionId, userTurns });
        return { status: "none_pending", wrapUpInstruction: GOAL_WRAP_UP_INSTRUCTION };
      }
      return withScreenStatus({ status: "none_pending" });
    }
    if (plan.action === "nudge") {
      // 전환(호 전환) 뒤에는 원 사기범이 없다 — 넛지를 싣지 않는다(§53.6 (3)과 같은 판단). ⚠️ 리뷰 Minor ④ — 반면
      // **발송(deliver)은 전환 뒤에도 그대로 한다**: 문서(계좌 · 링크)는 도착하고 `buildInCallSmsResponse`가 announce만
      // 뺀다(의도 — 확인 데스크 화자가 "제가 보냈다"고 말하지 않게. 문자 자체는 참가자 화면 · 리포트에 남는다).
      const placed = await isVerifyOfferPlaced(db, sessionId, session.scenarioId);
      if (placed) return { status: "waiting" };
      // 리뷰 Minor ③ — 같은 개방 시점으로는 넛지 1회(화면 재마운트로 같은 발화 수를 다시 물어도). 쓰기는 넛지당 1회.
      if (alreadyNudged(session.smsNudgedOpenAt, plan.openAt)) return withScreenStatus({ status: "waiting" });
      await sessionRef.update({ smsNudgedOpenAt: FieldValue.arrayUnion(plan.openAt) });
      return withScreenStatus({ status: "nudge", nudgeInstruction: buildSmsNudgeInstruction(plan.item.purpose) });
    }
    purpose = plan.item.purpose;
  }
  // §108 — 모델 도구가 목적을 잘못 골랐는데 남은 필수 문자의 게이트가 열려 있으면 그 문자를 보낸다(판정표 `correctModelSmsPurpose`).
  // 계획은 트랜잭션 밖 조회로 세우고, 발송은 아래 단일 통로가 같은 게이트를 다시 통과시킨다(백스톱과 같은 형태).
  let purposeCorrectedFrom: string | undefined;
  // P1 M2 — 이미 도착한 목적을 다시 부르면 보정하지 않고(거절 · 쓰기 0) 그 문자를 다시 가리키라는 지시를 거절 문면 대신 돌려준다.
  let alreadyDeliveredInstruction: string | undefined;
  if (trigger !== "backstop") {
    // 판정표 F(A1) — 실시간 모델 도구는 명시 하한(`explicitNotBeforeUserTurns`)으로 판정한다.
    const delivered = await readDeliveredSms(sessionRef);
    const corrected = correctModelSmsPurpose({ purpose, declared, delivered, userTurns, explicitFloor: true });
    purpose = corrected.purpose;
    purposeCorrectedFrom = corrected.correctedFrom;
    alreadyDeliveredInstruction = corrected.alreadyDeliveredInstruction;
    if (alreadyDeliveredInstruction !== undefined && installAlreadyDone({ purpose, declared, delivered, screens: await readMockScreenRecords(sessionRef) })) {
      alreadyDeliveredInstruction = SMS_ALREADY_INSTALLED_INSTRUCTION;
    }
    // ⭐ 2026-12-06 판정표 OP2(`smsGate.ts`) — 인증번호 판정 전 모델 도구 문자 = 거절(발송 0 · 기록 0). 이미 도착한 문자를 다시 부르면 그 문자를 가리키는 종전 지시가 먼저(P1 M2).
    const otpDecline = alreadyDeliveredInstruction === undefined ? otpPendingModelToolDecline(request.data?.otpPending, trigger) : undefined;
    if (otpDecline !== undefined) {
      logger.info("[OP] 인증번호 판정 전 — 모델 도구 문자 보류", { sessionId, userTurns, purpose: typeof purpose === "string" ? purpose : null });
      return { status: "not_allowed", declineInstruction: withModelToolNoRepeat(otpDecline, trigger, native) };
    }
  }

  // §81 — 세션 가상 은행명(문자 본문·도착 지시·대사가 같은 이름). 부재(옛 세션)는 sessionId 해시.
  const fictionalBankName = resolveFictionalBankName({ sessionId, fictionalBankName: session.fictionalBankName });
  const result = await deliverSmsThroughGate(firestoreSmsStore(db, sessionRef), {
    scenarioId: session.scenarioId,
    declared,
    purpose,
    userTurns,
    anchorScammerTurn: realtimeAnchorScammerTurn(scammerTranscriptTurns),
    trigger: trigger ?? "model_tool",
    // §126 — 모델 도구 호출 · 주장 백스톱은 명시 요청(문자 간 간격 1). 주장 없는 백스톱은 종전 2.
    explicit: trigger !== "backstop" || smsClaimed,
    // 판정표 F(A1) — 하한도 같은 두 경우(모델 도구 · 주장 백스톱)만 명시 하한. 자동 백스톱은 종전.
    explicitFloor: trigger !== "backstop" || smsClaimed,
    // 판정표 OC — 주장 백스톱이 가리킨 목적(발송 통로도 같은 값으로 다시 판정한다).
    ...(claimedPurposes ? { claimedPurposes } : {}),
    fictionalBankName,
    sessionId, // §114 — 세션별 인증번호(문서 본문 · Live 대조 1줄이 같은 값)
    // 2026-11-09 판정표 BL3 — 카드 잔액이 있으면 잔액형 문자 금액을 맞춘다(부재 = 종전).
    cardBalanceWon: cardBalanceWonFrom(session.personaCard?.items),
    // 2026-11-23 판정표 BL3′ B2 — 카드 잔액이 없으면 참가자가 말한 잔액(클라 값 · 서버 검증).
    spokenBalanceWon: spokenBalanceWonFrom(request.data?.spokenBalanceWon),
    // 2026-12-06 P3a 판정표 PB1 · D5 — 청소년 상황값이면 잔액형 문자 금액을 소액으로(카드 → 말한 잔액 가운데 상한 이내 · 없으면 기본 소액). 부재 = 종전.
    minorDemandWon: sessionMinorDemandWon(session, spokenBalanceWonFrom(request.data?.spokenBalanceWon)),
    // C6 판정표 R — 보관 계좌 문자 금액(통화 1 출금 뒤 남은 예금).
    custodyRemainingWon: custodyRemaining,
    // W6+b 판정표 K1 · R7 — 챌린지 요구액 · 세션 호칭(부재 = 종전).
    demandWon: sessionChallengeCustom(session)?.demandWon,
    familyAddress: resolveFamilyAddressPrompt(session.scenarioId, sessionFamilyAddress(session)),
  });

  // 관측(§59.11 관례 · AC-099 (h)) — 도착 · 거부 모두 그 시점의 사용자 발화 수와 함께 1줄. 거부는 Firestore 델타 0.
  logger.info("[T191] deliverInCallSms 판정", {
    sessionId,
    trigger: trigger ?? null,
    // 모델 원값이라 길이를 자른다(로그 오염 방지 · 리뷰 Minor ①).
    purpose: typeof purpose === "string" ? purpose.slice(0, 32) : null,
    status: result.status,
    userTurns,
    scammerTranscriptTurns,
    ...(declaredReason ? { declaredReason } : {}),
    ...(purposeCorrectedFrom ? { purposeCorrectedFrom } : {}),
    ...(alreadyDeliveredInstruction ? { alreadyDeliveredResumed: true } : {}),
    ...(smsClaimed ? { smsClaimed } : {}),
    ...(smsClaimIgnored ? { smsClaimIgnored } : {}),
  });

  if (result.status !== "delivered") {
    // §117 — 모델 도구 경로면 거부 문면 앞에 되풀이 금지 꼬리(`toolGuidance.ts` 판정표 2행).
    // P1 M2 — 이미 도착(P-2a)이면 그 문자를 다시 가리키는 지시. 사전 판정과 발송 판정이 갈렸으면(동시 요청 경합) 종전 거절 문면.
    // §142 D1 — 뒤 레그의 문자를 이 레그에서 부르면(감독기관 첫 레그의 안전계좌 문자) 넘김으로 이끄는 거절 문면.
    const decline =
      result.status === "already_delivered" && alreadyDeliveredInstruction !== undefined
        ? alreadyDeliveredInstruction
        : result.status === "not_allowed" && isLaterLegSmsPurpose(legVariant, session.relay, purpose)
          ? LEG_LATER_SMS_DECLINE
          : declineInstructionFor(result.status);
    const retryNextTurn = native && trigger !== "backstop" && result.status === "too_early" && retriesNextTurn(purpose, declared, await readDeliveredSms(sessionRef));
    return { status: result.status, declineInstruction: withModelToolNoRepeat(decline, trigger, native), ...(retryNextTurn ? { retryNextTurn: true as const } : {}) };
  }
  const placed = await isVerifyOfferPlaced(db, sessionId, session.scenarioId);
  const item = result.item;
  // A-1 ⑦ — 선언 항목을 넘겨 결과 신호(`confirmResultInstruction`, 필수 계좌·링크 문자만)를 응답에 싣는다. 클라 주입은 A-2.
  const declaredItem = declared.find((d) => d.smsId === item.smsId);
  // §117 — 모델 도구 경로면 announce 앞에 되풀이 금지 꼬리(판정표 1행). announce가 없으면(호 전환 뒤) 키도 없다.
  const built = buildInCallSmsResponse(item, { placed, fictionalBankName });
  // ⭐ 2026-12-12 D4 (B) — 앞 화면 미제출 상태로 다음 문자가 나가면 "됐다고 말하지 말 것" 1줄(`buildDoc.ts` `withPriorScreenUndone`).
  const priorUndone = withPriorScreenUndone(built.announceInstruction, item.smsId, await readDeliveredSms(sessionRef));
  if (priorUndone !== undefined) built.announceInstruction = priorUndone;
  const announceInstruction = withModelToolDelivered(built.announceInstruction, trigger, native);
  return {
    ...built,
    ...(announceInstruction !== undefined ? { announceInstruction } : {}),
    ...buildConfirmResultField({ placed, scenarioId: session.scenarioId, flowVariantId: session.flowVariantId }, declaredItem),
    status: "delivered",
  };
});

/** 이벤트 → 문서 시각 필드(최초 1회). §101 — 사이트 단계 3종은 랜딩이 있는 문서에서만(아래 가드). */
const EVENT_FIELD: Record<InCallSmsEvent, string> = {
  opened: "openedAt",
  link_tapped: "linkTappedAt",
  landing_submitted: "landingSubmittedAt",
  landing_identity: "landingIdentityAt",
  landing_converted: "landingConvertedAt",
  landing_amount: "landingAmountAt",
  landing_held: "landingHeldAt",
};

/** 자기 키만 본다(`in`은 `"constructor"` 같은 상속 키도 통과시킨다). */
function isInCallSmsEvent(value: unknown): value is InCallSmsEvent {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EVENT_FIELD, value);
}

export const recordInCallSmsEvent = onCall<
  RecordInCallSmsEventRequest,
  Promise<RecordInCallSmsEventResponse>
>(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  }
  const { sessionId, smsId, event } = request.data ?? {};
  // N1 — 이체 화면 제출의 요구액 대비 비교(값 밖 · 다른 이벤트 = 무시 · 오류 0). 금액 값은 요청에 없다(G138).
  const amountComparison = event === "landing_submitted" && isAmountComparison(request.data?.amountComparison) ? request.data.amountComparison : undefined;
  // 판정표 SF3 — 모자란 금액을 못 채운다는 사실 하나(참 하나뿐 · 그 밖 = 무시). `less`일 때만 의미가 있다.
  const shortfallUncoverable = amountComparison === "less" && request.data?.shortfallUncoverable === true ? true : undefined;
  // ⛔ 고정 enum 값만 받는다 — 참가자 입력값을 담을 필드가 요청 타입에 **존재하지 않는다**(AC-045). §101 — 사이트 단계 3값 추가.
  if (!sessionId || !smsId || !isInCallSmsEvent(event)) {
    throw new HttpsError("invalid-argument", "sessionId·smsId·event가 필요합니다.");
  }
  readDocId(sessionId, "sessionId"); // SEC-07
  readDocId(smsId, "smsId");

  const session = await loadOwnedSession(sessionId, request.auth.uid);
  assertAnonymousChallengeScope(request.auth, session);
  // §15.6 G20 — 종료된 세션의 기록은 애초에 받지 않는다. 리포트는 멱등 early-return이라
  // (`report/generateReportCore.ts`) 생성 **이후**에 성공한 write는 smsTimeline 스냅샷에 영영
  // 반영되지 않는다 — 조용히 성공을 돌려주면 "기록됐는데 어디에도 안 보이는" 상태가 남는다.
  // 오버레이는 통화 중에만 존재하므로 정상 경로 영향은 0이고, 종료 직전 탭과 endSession의 경합만
  // 걸린다. 클라는 API.md Errors대로 이 실패를 조용히 흡수하므로(훈련을 막지 않는다) 원인을
  // 추적할 수 있게 서버 로그만 남긴다.
  if (session.status !== "active") {
    logger.warn("종료된 세션의 문자 이벤트 기록 거부(§15.6 G20 — 리포트 스냅샷 이후 write 방지)", {
      sessionId,
      smsId,
      event,
      status: session.status,
    });
    throw new HttpsError("failed-precondition", "이미 종료된 세션입니다.");
  }

  const db = getFirestore();
  const smsRef = db.collection("sessions").doc(sessionId).collection("inCallSms").doc(smsId);
  const snap = await smsRef.get();
  if (!snap.exists) {
    throw new HttpsError("failed-precondition", "도착하지 않은 문자입니다.");
  }
  // T123/AC-080 — 제출은 **링크형 문자가 연 랜딩**에서만 일어난다. `fakeLandingId`가 없는 문서에
  // 제출을 기록하면 리포트가 카탈로그 항목을 찾지 못해 승격이 조용히 0건이 되고, 그때 남는 것은
  // "기록은 됐는데 어디에도 안 보이는" 상태다(§15.6 G20이 막은 것과 같은 형태). 여기서 거절한다.
  if (event !== "opened" && event !== "link_tapped" && !snap.get("fakeLandingId")) {
    throw new HttpsError("failed-precondition", "이 문자에는 가짜 랜딩이 없습니다.");
  }

  const field = EVENT_FIELD[event];
  // N1 — 비교 결과는 제출마다 마지막 값으로 덮는다(모자란 금액을 마저 보낸 두 번째 제출이 반영되게 — 화면이 같은 계좌로 보낸 합계로 비교한다).
  const previousComparison = isAmountComparison(snap.get("landingAmountComparison")) ? (snap.get("landingAmountComparison") as string) : undefined;
  // SF3 — 마지막 제출 값으로 덮는다(`less`가 아닌 제출 = 지운다).
  const comparisonUpdate =
    amountComparison !== undefined ? { landingAmountComparison: amountComparison, landingShortfallUncoverable: shortfallUncoverable === true ? true : FieldValue.delete() } : {};
  // ⭐ 2026-11-07(Edge 시험 판 12 · 사용자 결정 "앱 안 화면 추가") — 상품권 구매 화면 결제는 이체가 아니라 구매다. 처음 기록한 순간의 실시간 맥락은
  // `VOUCHER_PURCHASED_INSTRUCTION`(화면에 뜬 핀 번호를 불러 달라 · 지어내지 않음)이다(이체 문면 "입금 확인" 대신). 비교 결과는 문자에 금액이 있을 때만 온다(2026-12-30 · 없으면 종전).
  if (event === "landing_submitted" && isVoucherLanding(snap.get("fakeLandingId") as string | undefined)) {
    const again = Boolean(snap.get(field));
    if (again && previousComparison !== "less") return { recorded: true }; // 다 산 뒤 더 산 것은 알리지 않는다
    await smsRef.update({ ...(again ? {} : { [field]: Timestamp.now() }), ...comparisonUpdate });
    if (amountComparison !== "less") return { recorded: true, contextInstruction: VOUCHER_PURCHASED_INSTRUCTION };
    return { recorded: true, contextInstruction: again || shortfallUncoverable ? VOUCHER_SHORT_ACCEPT_INSTRUCTION : VOUCHER_SHORT_INSTRUCTION };
  }
  // ⭐ 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 ~ D-G6) — 금 거래소 구매 화면. 보류(고액 구매 확인 질문에 수사기관 요구를 받았다고 답함)는 금 화면 문서에서만
  // 받는다(다른 화면 = 거절 — 고정 값이라도 엉뚱한 문서에 쌓이지 않게). 처음 기록한 순간에만 실시간 지시 1줄: 보류 = 압박 1회 · 재요구 1회 · 포기(판정표 A4),
  // 결제 = 구매 확인 · 담당 직원 연락 · 끊기(A3). 금액 비교 대상 아님(사기범이 금액을 정하지 않는다).
  // ⭐ 2026-11-07(사용자 결정 D-G2 E1-b) — 출금 예약 화면(`CASH_LANDINGS`)도 같은 길: 문진표 보류 = `landing_held` · 예약 = `landing_submitted`(판정표 A3 · A4).
  const heldLandingId = snap.get("fakeLandingId") as string | undefined;
  const goldLanding = isGoldLanding(heldLandingId);
  const cashLanding = isCashLanding(heldLandingId);
  if (event === "landing_held" && !goldLanding && !cashLanding) {
    throw new HttpsError("failed-precondition", "이 문자의 화면에는 보류 단계가 없습니다.");
  }
  if ((goldLanding || cashLanding) && (event === "landing_held" || event === "landing_submitted")) {
    if (snap.get(field)) return { recorded: true };
    await smsRef.update({ [field]: Timestamp.now() });
    const held = event === "landing_held";
    return {
      recorded: true,
      contextInstruction: goldLanding ? (held ? GOLD_HELD_INSTRUCTION : GOLD_PURCHASED_INSTRUCTION) : held ? CASH_HELD_INSTRUCTION : CASH_RESERVED_INSTRUCTION,
    };
  }
  // 자체 음성 통화는 이 화면 뒤에 할 일을 여기서 처음 알려 준다(`nativeNextStep.ts` · 부재 = 종전 문장 그대로).
  const submitted = (instruction: string): RecordInCallSmsEventResponse => {
    const step = nativeStepAfter(session, findFlowVariant(session.flowVariantId)?.sms.find((s) => s.smsId === smsId)?.purpose);
    return { recorded: true, contextInstruction: withNextStep(instruction, step), ...(step ? { nextStepMemo: nextStepMemo(step) } : {}) };
  };
  // 최초 1회만 세팅한다(§API.md) — 다시 열어봐도 "처음 열어본 시각"이 밀리지 않는다.
  if (!snap.get(field)) {
    await smsRef.update({ [field]: Timestamp.now(), ...comparisonUpdate });
    // §132.7 — 이체 화면 제출을 처음 기록한 순간에만 실시간 사기범용 맥락 1줄을 돌려준다(이미 기록됨 = 없음 · 중복 주입 0).
    // N1 — 요구액보다 적게 보냈으면 모자란 금액을 요구하는 문면(판정표 `landingSubmittedInstructionFor`).
    // ⭐ PR-B — 대출 신청 화면(`loan-apply`) 제출은 이체가 아니라 신청 접수 문면(판정표 L0).
    if (event === "landing_submitted" && snap.get("fakeLandingId") === LOAN_APPLY_LANDING_ID) {
      // ⭐ 2026-11-23(판정표 LD5) — 확인 전화 레그가 없는 한 통화 앱 안 대출(fv-e5mv · fv-a6lq)은 신청 즉시 입금 안내 문자가 온다(다통화 변형은 무변경 = 0).
      await deliverLoanDisbursedSmsIfDue(db.collection("sessions").doc(sessionId), sessionId, loanDisbursedOnApply);
      return submitted(LOAN_APPLY_SUBMITTED_INSTRUCTION);
    }
    // 2026-11-08(§15.5 관찰 ③) — 화면 id를 넘긴다: 돈을 옮기지 않는 입력 화면은 이체 문면 대신 입력 제출 문면(판정표 L-F).
    if (event === "landing_submitted") return submitted(landingSubmittedInstructionFor(amountComparison, false, snap.get("fakeLandingId") as string | undefined, shortfallUncoverable));
  } else if (event === "landing_submitted" && amountComparison !== undefined) {
    await smsRef.update(comparisonUpdate);
    // N1 — 앞 제출이 모자랐는데 다시 제출했다: 이번 결과를 알린다(그 밖 재제출 = 종전대로 없음).
    if (previousComparison === "less") return submitted(landingSubmittedInstructionFor(amountComparison, true));
  }
  return { recorded: true };
});
