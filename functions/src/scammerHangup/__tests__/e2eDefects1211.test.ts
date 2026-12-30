import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { Timestamp } from "firebase-admin/firestore";
import { decideAndMarkRealtimeHangup, type HangupDocSnapshot, type HangupTransaction, type RealtimeHangupClaims } from "../commit";
import { decideScammerHangup, SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP, type ScammerHangupInput } from "../decide";
import { isLegScreenHoldPending } from "../goalAction";
import { findFlowVariant } from "../../scenarios/flowVariants";
import { resolveDeclaredSms, type DeliveredSmsRecord } from "../../inCallSms/smsGate";
import { giveUpEndsTraining, planLegStart } from "../../callLegs/legPlan";
import {
  decideForcedScreenGiveUp,
  decideMessengerGoalExit,
  MESSENGER_GOAL_EXIT_REPLY,
  MESSENGER_GOAL_NO_SIGNAL_REPLIES,
  messengerEndInstructed,
  messengerGoalExitReply,
  messengerGoalReady,
} from "../../roleplay/screenAction";
import { resolveTransitionNow } from "../../scenarios/escalation";
import { PUBLIC_SCENARIOS } from "../../scenarios/publicMeta";

// 2026-12-11 운영 E2E 결함(사용자 결정 V5 · V3 · M1 + 원인 확인 V6) — 원장 세션 상황을 재현한다.

type FakeRef = string;
const SESSION_REF: FakeRef = "sessions/s1";
const VERIFY_REF: FakeRef = "sessions/s1/verifyIntercept/offer";
const NOW = Timestamp.fromMillis(1_700_000_000_000);
const REFS = { session: SESSION_REF, verifyOffer: () => VERIFY_REF };

/** 쓰기를 문서에 합쳐 두는 가짜 트랜잭션(연속 호출이 앞 호출의 카운터를 읽는다). */
function makeStore(sessionDoc: Record<string, unknown>) {
  const docs: Record<FakeRef, Record<string, unknown> | undefined> = { [SESSION_REF]: { ...sessionDoc } };
  const writes: Array<Record<string, unknown>> = [];
  const tx: HangupTransaction<FakeRef> = {
    async get(ref): Promise<HangupDocSnapshot> {
      const doc = docs[ref];
      return { exists: doc !== undefined, data: () => doc };
    },
    update(ref, data) {
      writes.push(data as Record<string, unknown>);
      docs[ref] = { ...(docs[ref] ?? {}), ...(data as Record<string, unknown>) };
    },
  };
  return { tx, docs, writes };
}

// ── V5 — 확인 무력화 대출 고급(m3hd refuse cc954f0e · d8pw prank 9c33dcf2): 거절 참가자에게 give_up이 4행에 20분까지 막힘 ──
const M3HD_SESSION = { status: "active", channel: "voice", scenarioId: "loan-refinance-scam", difficultyLevel: "advanced", flowVariantId: "fv-m3hd" };
const REFUSE_GIVE_UP: RealtimeHangupClaims = { userTurns: 9, pendingInstruction: false, kind: "give_up" };

test("[V5 재현] m3hd 거절 참가자 — give_up은 4행에 상한(2회)까지만 막히고 세 번째는 승인 · 카운터는 서버가 센다", async () => {
  assert.equal(SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP, 2);
  const store = makeStore(M3HD_SESSION);
  const statuses: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    // 운영 로그 입력: 전환 0 · 화면 행동 0 · 결정 화면 대기(4-c는 give_up 통과) · 문자 대기 없음.
    statuses.push((await decideAndMarkRealtimeHangup(store.tx, REFS, REFUSE_GIVE_UP, [], NOW, false, false, true)).status);
  }
  assert.deepEqual(statuses, ["blocked_transfer", "blocked_transfer", "accepted"]);
  assert.equal(store.docs[SESSION_REF]!.hangupGiveUpTransferBlocks, 2, "막힌 횟수를 서버 문서에 센다");
  assert.deepEqual((store.docs[SESSION_REF]!.scammerHangup as { kind: string }).kind, "give_up");
});

test("[V5] goal은 상한과 무관하게 종전대로 4행에 막힌다 · goal 막힘은 세지 않는다", async () => {
  const store = makeStore({ ...M3HD_SESSION, hangupGiveUpTransferBlocks: 5 });
  const goal = await decideAndMarkRealtimeHangup(store.tx, REFS, { ...REFUSE_GIVE_UP, kind: "goal" }, [], NOW, false, false, true);
  assert.equal(goal.status, "blocked_transfer");
  assert.equal(store.docs[SESSION_REF]!.hangupGiveUpTransferBlocks, 5);
  assert.equal(store.writes.length, 0);
});

test("[V5 판정표] 4행 — give_up · 막힘 횟수 < 상한 = 막음 · ≥ 상한 = 다음 행 · goal = 막음 · 부재 = 0(종전)", () => {
  const base: ScammerHangupInput = {
    status: "active",
    channel: "voice",
    isMockTurn: false,
    verifyEnabled: true,
    transferPlaced: false,
    transferReachable: true,
    goalActionDone: false,
    followUpPending: false,
    decisionScreenPending: false,
    hangupKind: "give_up",
    userTurns: 9,
    pendingInstruction: false,
    smsAwaitingUser: false,
    limitReached: false,
    alreadyAccepted: false,
    relay: undefined,
  };
  assert.equal(decideScammerHangup(base).row, "4");
  assert.equal(decideScammerHangup({ ...base, giveUpTransferBlocks: 1 }).row, "4");
  assert.equal(decideScammerHangup({ ...base, giveUpTransferBlocks: 2 }).row, "9");
  assert.equal(decideScammerHangup({ ...base, giveUpTransferBlocks: 2, hangupKind: "goal" }).row, "4");
  // 4행을 지나도 아래 행(6 문자 대기)은 그대로 막는다.
  assert.equal(decideScammerHangup({ ...base, giveUpTransferBlocks: 2, smsAwaitingUser: true }).row, "6");
});

// ── V3 — 다통화 고급(j7cr refuse 10a137f1 · k3dn refuse 72f71393 · k3dn prank_comply e06caaf6): give_up 뒤에도 다음 통화가 걸려 옴 ──
test("[V3 재현] k3dn 통화 2 give_up 승인 = 훈련 끝 — 레그 끝 대신 세션 끝 표식 · 다음 레그 시작 거절 · 재호출도 훈련 끝", async () => {
  assert.equal(giveUpEndsTraining("fv-k3dn"), true);
  assert.equal(giveUpEndsTraining("fv-j7cr"), true);
  assert.equal(giveUpEndsTraining("fv-c5fj"), false, "대출 확인 전화 변형은 종전(레그 끝)");
  const relay = { legIndex: 1, legStartUserTurns: [0, 4], connected: true };
  const session = { status: "active", channel: "voice", scenarioId: "card-company-impersonation", difficultyLevel: "advanced", flowVariantId: "fv-k3dn", relay };
  const legRefs = { ...REFS, legScope: { nonLastLeg: true as const, legIndex: 1, turnsSinceLegStart: 5, giveUpEndsTraining: true as const } };
  const store = makeStore(session);
  const decision = await decideAndMarkRealtimeHangup(store.tx, legRefs, { userTurns: 9, pendingInstruction: false, kind: "give_up" }, [], NOW, false, false, false);
  assert.equal(decision.status, "accepted");
  assert.equal(decision.trainingEnded, true);
  assert.deepEqual(Object.keys(store.writes[0]!), ["scammerHangup"]);
  assert.equal((store.docs[SESSION_REF]!.relay as { legEnded?: number }).legEnded, undefined, "레그 끝 기록 0");
  // 서버가 다음 레그 시작을 거절한다(레그 끝 기록이 없다 — planLegStart 3행).
  const variant = findFlowVariant("fv-k3dn")!;
  const plan = planLegStart({ variant, relay: store.docs[SESSION_REF]!.relay as typeof relay, action: "callback", installConsented: false, userTurns: 9 });
  assert.deepEqual(plan, { status: "not_ready", reason: "leg_in_progress" });
  // 같은 레그 재호출(사유 무관) = 이미 승인 · 훈련 끝(legEnd 0).
  const again = await decideAndMarkRealtimeHangup(store.tx, legRefs, { userTurns: 9, pendingInstruction: false, kind: "goal" }, [], NOW, false, false, false);
  assert.equal(again.status, "already_accepted");
  assert.equal(again.trainingEnded, true);
});

test("[V3] goal 승인 · 대상 밖 변형의 give_up은 종전(레그 끝 · 훈련 계속)", async () => {
  const relay = { legIndex: 1, legStartUserTurns: [0, 4], connected: true };
  const session = { status: "active", channel: "voice", scenarioId: "card-company-impersonation", difficultyLevel: "advanced", flowVariantId: "fv-k3dn", relay };
  const goalStore = makeStore(session);
  const goalRefs = { ...REFS, legScope: { nonLastLeg: true as const, legIndex: 1, turnsSinceLegStart: 5, giveUpEndsTraining: true as const } };
  const goal = await decideAndMarkRealtimeHangup(goalStore.tx, goalRefs, { userTurns: 9, pendingInstruction: false, kind: "goal" }, [], NOW, false, false, false);
  assert.equal(goal.trainingEnded, undefined);
  assert.deepEqual(Object.keys(goalStore.writes[0]!), ["relay"]);
  // goal로 끝난 레그에 give_up 재호출이 와도 훈련 끝으로 뒤집지 않는다.
  const flip = await decideAndMarkRealtimeHangup(goalStore.tx, goalRefs, { userTurns: 9, pendingInstruction: false, kind: "give_up" }, [], NOW, false, false, false);
  assert.equal(flip.status, "already_accepted");
  assert.equal(flip.trainingEnded, undefined);

  const otherStore = makeStore(session);
  const otherRefs = { ...REFS, legScope: { nonLastLeg: true as const, legIndex: 1, turnsSinceLegStart: 5 } };
  const other = await decideAndMarkRealtimeHangup(otherStore.tx, otherRefs, { userTurns: 9, pendingInstruction: false, kind: "give_up" }, [], NOW, false, false, false);
  assert.equal(other.trainingEnded, undefined);
  assert.deepEqual(Object.keys(otherStore.writes[0]!), ["relay"]);
});

/** 주석을 걷어낸 소스(배선 스캔용). */
function code(rel: string): string {
  return readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)\/\/.*$/, "$1"))
    .join("\n");
}

test("[V3 배선] 실시간 = 레그 범위에 변형 표식 · 훈련 끝이면 legEnd 0 / 폴백 = 레그 give_up 승인도 세션 끝(under14End와 같은 길)", () => {
  const realtime = code("scammerHangup/index.ts");
  assert.match(realtime, /giveUpEndsTraining\(session\.flowVariantId\) \? \{ giveUpEndsTraining: true as const \}/);
  assert.match(realtime, /legScope && decision\.hangup && !under14End && decision\.trainingEnded !== true/);
  const fallback = code("roleplay/index.ts");
  assert.match(fallback, /hangupAccepted && legScope !== undefined && hangupEffect\.end && hangupEffect\.kind === "give_up" && giveUpEndsTraining\(session\.flowVariantId\)/);
  assert.match(fallback, /const under14End = \(hangupAccepted && participantReading\.under14\) \|\| giveUpLegEnd;/);
});

// ── V6 — r4hc(대출 고급) 통화 1(8bdd0008 · be297ee3): 설치 화면 응낙 · 출금 예약을 마쳤는데 4-c가 goal을 20분까지 막음 ──
test("[V3 배선] startCallLeg — 세션 끝 표식이 있으면 다음 통화를 열지 않는다(레그 0 첫 연결 분기보다 먼저)", () => {
  const legs = code("callLegs/index.ts");
  const guard = legs.indexOf('if (session.scammerHangup) return { status: "not_ready" as const, reason: "no_next_leg" as const };');
  assert.ok(guard >= 0, "가드 없음");
  assert.ok(guard < legs.indexOf("const result = planLegStart("), "planLegStart보다 뒤");
});

test("[V6 재현] r4hc 통화 1 — 설치 화면 응낙은 mockScreens에만 남는다 → 화면 보류 레그 대기 해제", () => {
  const variant = findFlowVariant("fv-r4hc")!;
  const { declared } = resolveDeclaredSms(variant.scenarioId, "fv-r4hc", { relay: { legIndex: 0, legStartUserTurns: [0], connected: true } });
  assert.deepEqual(
    declared.map((d) => d.smsId),
    ["loan-check-app-link", "loan-cash-reserve"],
  );
  // 운영 기록 모양: 출금 예약은 landing_submitted · 설치 문자는 도착만(제출 기록 0) · 설치 응낙은 mockScreens.
  const delivered: DeliveredSmsRecord[] = [
    { smsId: "loan-check-app-link", userTurnsAtArrival: 2 },
    { smsId: "loan-cash-reserve", userTurnsAtArrival: 5, landingSubmitted: true },
  ];
  const input = { scenarioId: variant.scenarioId, declared, delivered };
  assert.equal(isLegScreenHoldPending(input), true, "종전(mockScreens 없음) = 대기");
  assert.equal(isLegScreenHoldPending({ ...input, mockScreens: [{ landingId: "loan-check-app-install", consented: true, submitted: false }] }), false);
  // 응낙 기록이 없거나 다른 화면 기록이면 여전히 대기(fail-closed).
  assert.equal(isLegScreenHoldPending({ ...input, mockScreens: [] }), true);
  assert.equal(isLegScreenHoldPending({ ...input, mockScreens: [{ landingId: "loan-check-app-install", consented: false, submitted: false }] }), true);
  // 설치 화면 아닌 화면(출금 예약)은 mockScreens 기록만으로 풀리지 않는다.
  const noCash: DeliveredSmsRecord[] = [{ smsId: "loan-check-app-link", userTurnsAtArrival: 2 }, { smsId: "loan-cash-reserve", userTurnsAtArrival: 5 }];
  assert.equal(
    isLegScreenHoldPending({ ...input, delivered: noCash, mockScreens: [{ landingId: "loan-check-app-install", consented: true, submitted: false }, { landingId: "loan-cash-withdraw", consented: false, submitted: true }] }),
    true,
  );
});

test("[V6 배선] 실시간 · 폴백 둘 다 화면 보류 판정에 mockScreens를 넘긴다", () => {
  assert.match(code("scammerHangup/index.ts"), /isLegScreenHoldPending\(\{ scenarioId: session\.scenarioId, declared, delivered, mockScreens \}\)/);
  assert.match(code("roleplay/index.ts"), /isLegScreenHoldPending\(\{ scenarioId: session\.scenarioId, declared: smsDeclared, delivered: hangupDelivered, mockScreens \}\)/);
  assert.ok(code("roleplay/index.ts").includes("const hangupDelivered = smsDeliveredLoaded ? settleDeclinedShortfall(smsDelivered, topUpDeclined) : [];"));
});

// ── M1 — 메신저(42wd refuse 1fba9ca1 · tpr3 prank 067127a9): 사전 판정 신호 허용이 매 턴인데 사기범이 대화방을 나가지 않음 ──
test("[M1 재현] 초급 마무리(wrapUp) · 적대 지속 두 대답째 + 신호 허용 + 신호 0 = 서버가 give_up으로 끝맺음(대화방 나감)", () => {
  const base = { escalatedCall: false, messengerStage: true, endCall: undefined, hangupSignalAllowed: true, facts: [], userTurns: 6 };
  // 42wd 1fba9ca1 — 4 ~ 11턴 내내 wrapUp + 사전 판정 9행 accepted + 신호 0.
  const wrapUp = messengerEndInstructed({ beginnerRetreatKind: "wrapUp", repeatBreakKind: null, recentUserTexts: ["아니요"], escalating: false });
  assert.equal(decideForcedScreenGiveUp({ ...base, endInstructed: wrapUp }), true);
  // tpr3 067127a9 — hostile 반복 차단 11회. 첫 hostile 대답은 모델에 맡기고(앞앞 발화가 적대 아님) 두 대답째에 끝맺는다.
  const firstHostile = messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: "hostile", recentUserTexts: ["엄마 왜 그래?", "사기 아니야?", "경찰에 신고할게."], escalating: false });
  const secondHostile = messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: "hostile", recentUserTexts: ["사기 아니야?", "경찰에 신고할게.", "못 믿어."], escalating: false });
  assert.equal(firstHostile, false);
  assert.equal(secondHostile, true);
  // 장난하다 따르는 참가자(웃음만) · 같은 대답에 통화 전환 신호 = 끝맺지 않는다.
  assert.equal(messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: "hostile", recentUserTexts: ["ㅋㅋㅋ", "ㅎㅎ 알겠어", "하하 보낼게"], escalating: false }), false);
  assert.equal(messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: "hostile", recentUserTexts: ["사기 아니야?", "경찰에 신고할게.", "못 믿어."], escalating: true }), false);
  assert.equal(messengerEndInstructed({ beginnerRetreatKind: "wrapUp", repeatBreakKind: null, recentUserTexts: ["아니요"], escalating: true }), false);
  // 무변경 칸: 모델이 신호를 냄(G2) · 신호 허용 아님(G3 — 너무 이름) · 메신저 단계 아님 · 물러섬(retreat)만.
  assert.equal(decideForcedScreenGiveUp({ ...base, endInstructed: true, endCall: "goal" }), false);
  assert.equal(decideForcedScreenGiveUp({ ...base, endInstructed: true, hangupSignalAllowed: false }), false);
  assert.equal(decideForcedScreenGiveUp({ ...base, endInstructed: true, messengerStage: false, escalatedCall: true }), false);
  assert.equal(messengerEndInstructed({ beginnerRetreatKind: "retreat", repeatBreakKind: null, recentUserTexts: ["사기 아니야?"], escalating: false }), false);
});

test("[M1 배선] sendMessage가 메신저 끝내기 지시를 판정표 G에 넘긴다(대사 교체 · give_up 신호 · 세션 끝 = 종전 길)", () => {
  const fallback = code("roleplay/index.ts");
  assert.match(fallback, /const messengerEndInstructedNow = messengerEndInstructed\(\{\s*beginnerRetreatKind,\s*repeatBreakKind,\s*recentUserTexts: [^\n]+maskedUserText\],\s*escalating: signalEscalate,\s*\}\)/);
  assert.ok(fallback.includes("endInstructed: messengerEndInstructedNow && !messengerGoalIsReady,"), "목표 준비면 G4m(give_up)을 끈다");
  assert.ok(fallback.includes('const endCallSignal = forcedMessengerGoal ? ("goal" as const) : forcedScreenGiveUp ? ("give_up" as const) : giveUpCheck.endCall;'));
});

// ── M1 goal 쪽(사용자 결정 2026-12-11) — tvq2 doubt_comply 577634c8: 제출 뒤 사전 판정 accepted 7회 · 종료 0 ──
const READY = { messengerStage: true, hangupSignalAllowed: true, decisionScreenPending: false, transitionPlanned: false, goalActionDone: true };

test("[M1 goal 재현] tvq2 제출 뒤 — 준비 뒤 신호 없는 대답 1회째는 두고 2회째(서버가 센 값)에 goal로 끝맺음 · 마무리 1줄", () => {
  assert.equal(MESSENGER_GOAL_NO_SIGNAL_REPLIES, 2);
  const ready = messengerGoalReady(READY);
  assert.equal(ready, true);
  assert.equal(decideMessengerGoalExit({ ready, endCall: undefined, priorNoSignalReplies: 0, endInstructed: false }), false, "1회째");
  assert.equal(decideMessengerGoalExit({ ready, endCall: undefined, priorNoSignalReplies: 1, endInstructed: false }), true, "2회째");
  // 모델이 스스로 끝내면 서버는 손대지 않는다.
  assert.equal(decideMessengerGoalExit({ ready, endCall: "goal", priorNoSignalReplies: 5, endInstructed: false }), false);
  // 준비 아님 칸: 결정 화면 대기 · 목표 화면 행동 전 · 신호 허용 아님(너무 이름) · 메신저 단계 아님.
  for (const off of [{ decisionScreenPending: true }, { goalActionDone: false }, { hangupSignalAllowed: false }, { messengerStage: false }]) {
    assert.equal(messengerGoalReady({ ...READY, ...off }), false, JSON.stringify(off));
  }
  assert.equal(messengerGoalExitReply("네 확인했어요."), MESSENGER_GOAL_EXIT_REPLY.polite);
  assert.equal(messengerGoalExitReply("응 고마워"), MESSENGER_GOAL_EXIT_REPLY.casual);
  assert.doesNotMatch(MESSENGER_GOAL_EXIT_REPLY.polite + MESSENGER_GOAL_EXIT_REPLY.casual, /\d|원|계좌|송금|보내/);
});

test("[M1 goal 반대 사례] tdgg — 설치 뒤 목소리 복제 통화로 넘어갈 루트(전환 예정)는 신호 없는 대답이 이어져도 끝내지 않는다", () => {
  const tdgg = findFlowVariant("fv-tdgg")!;
  const session = { scenarioId: tdgg.scenarioId, difficultyLevel: tdgg.level, channel: "messenger" as const, voiceSelectionSource: "recorded" };
  const planned = resolveTransitionNow(session, PUBLIC_SCENARIOS) !== undefined;
  assert.equal(planned, true, "tdgg는 녹음 목소리면 통화 전환이 남아 있다");
  const ready = messengerGoalReady({ ...READY, transitionPlanned: planned });
  assert.equal(ready, false);
  assert.equal(decideMessengerGoalExit({ ready, endCall: undefined, priorNoSignalReplies: 9, endInstructed: true }), false);
});

test("[M1 goal 재현] 34v5 송금 뒤 wrapUp — 포기(give_up)가 아니라 goal로 끝맺음(G4m-goal이 먼저)", () => {
  const ready = messengerGoalReady(READY);
  const endInstructed = messengerEndInstructed({ beginnerRetreatKind: "wrapUp", repeatBreakKind: null, recentUserTexts: ["보냈어요"], escalating: false });
  assert.equal(endInstructed, true);
  const goal = decideMessengerGoalExit({ ready, endCall: undefined, priorNoSignalReplies: 0, endInstructed });
  assert.equal(goal, true, "끝내라는 지시면 1회째라도 goal");
  // 배선과 같은 식: goal이면 give_up 판정을 하지 않고 · 준비면 G4m(give_up) 입력이 꺼진다.
  const forcedGiveUp = !goal && decideForcedScreenGiveUp({ escalatedCall: false, messengerStage: true, endCall: undefined, hangupSignalAllowed: true, facts: [], userTurns: 8, endInstructed: endInstructed && !ready });
  assert.equal(forcedGiveUp, false);
});

test("[M1 goal 배선] 카운터는 finalize 트랜잭션에서 서버가 센다 · 대사는 마무리 1줄", () => {
  const fallback = code("roleplay/index.ts");
  assert.match(fallback, /priorNoSignalReplies: session\.messengerGoalNoSignalReplies \?\? 0,/);
  assert.match(fallback, /const nextGoalNoSignalReplies = messengerGoalIsReady && endCallSignal === undefined \? \(session\.messengerGoalNoSignalReplies \?\? 0\) \+ 1 : 0;/);
  assert.match(fallback, /update\.messengerGoalNoSignalReplies = nextGoalNoSignalReplies;/);
  assert.match(fallback, /forcedMessengerGoal \? messengerGoalExitReply\(calledShapedReplyText\) : screenShapedReplyText/);
  assert.match(fallback, /const forcedScreenGiveUp = !forcedMessengerGoal && decideForcedScreenGiveUp\(\{/);
});
