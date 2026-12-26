// ⭐ 2026-12-04 브라우저 E2E 결함(`docs/research/browser-e2e-2026-12-03.md` · 사용자 결정 2026-12-04) — 서버 쪽 재현 · 판정표.
// | # | 고정하는 것 |
// |---|---|
// | E1 | D4 판정표 CH — 답 없는 산술값(R2) 0은 통화 시작 뒤 발화 상한 전까지 보류(기록 0) · 답한 값(R1) · 상한 뒤는 확정(종전) |
// | E2 | D4 배선 — 보류가 건너뜀 기록보다 먼저 · 요청의 `custodyAnswered`만 답으로 본다 |
// | E3 | D2 금액 — 남은 예금 500만(같은 초 답)이 실리면 문자 500만 · 앞 답 2천만이 실리면 1,000만(B5 재현 · 1회 한도) |
// | E4 | X2 화면 기록 줄 — 포기 단계에서 참가자가 화면을 진행 중이면 포기 문장 대신 기다림 문장 · 아니면 종전 |
// | E5 | X2 끊기 4-d — 화면 진행 중 `give_up` = blocked_screen · `goal` · 화면 닫힘 = 종전 · 배선 |
// | E6 | 2026-12-22 사용자 결정 — 할 일을 끝냈고 더 할 화면이 없으면 4-d가 막지 않는다 · 다음 화면을 채우는 중 · 남은 통화가 있는 레그 = 막힘 |
// 클라 쪽(D1 · D2 진행 중 발화 · 화면 열림 판정)은 `src/lib/bankapp/browserE2eDefects1204.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { CUSTODY_ASK_FIRST_INSTRUCTION, CUSTODY_ASK_MAX_TURNS, custodyLowAction, isLowSpokenBalance } from "../lowBalanceSkip";
import { custodyRemainingWonFrom, fitSmsBodyAmount } from "../../session/cardBalanceFit";
import { findInCallSmsItem } from "../../scenarios/inCallSms";
import { resolveDeclaredSms, type DeliveredSmsRecord } from "../smsGate";
import { finalDecisionScreenSms, hasCompletedGoalAction, isDecisionScreenPending, isLegScreenHoldPending } from "../../scammerHangup/goalAction";
import { decideAndMarkRealtimeHangup, type HangupLegScope } from "../../scammerHangup/commit";
import { buildLiveScreenStatusInstruction, SCREEN_PRESSURE_SENTENCES, type ScreenFact } from "../../roleplay/screenAction";
import { decideScammerHangup, SCAMMER_HANGUP_MIN_USER_TURNS, type ScammerHangupInput } from "../../scammerHangup/decide";
import { scammerHangupGuidance, SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE } from "../../scammerHangup/guidance";
import { readScammerHangupRequest } from "../../scammerHangup/readRequest";

const read = (rel: string) => readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");

test("[E1 · D4 재현] B10 — 전액 출금 뒤 통화 2 연결 2초(발화 0) 백스톱의 산술값 0 = 보류(종전 = 영구 건너뜀) · 답한 값 · 상한 뒤 = 확정", () => {
  // 재현: B10 13:44:18 백스톱 `custodyRemainingWon: 0`(답 없음 · 2천만 − 2천만) → 종전 서버는 바로 `lowBalanceSkip` 기록 → 뒤 요청 5번 모두 not_allowed.
  assert.equal(isLowSpokenBalance(custodyRemainingWonFrom(0)), true, "전제 — 0은 '적음'");
  assert.equal(custodyLowAction(false, 0), "hold", "CH2 — 묻기도 전 산술값");
  assert.equal(custodyLowAction(false, CUSTODY_ASK_MAX_TURNS - 1), "hold");
  assert.equal(custodyLowAction(false, CUSTODY_ASK_MAX_TURNS), "skip", "CH3 — 끝내 답하지 않음 = 확정");
  assert.equal(custodyLowAction(true, 0), "skip", "CH1 — 참가자가 답한 0 · 100만 미만 = 확정(종전 포기)");
  // 실 키 C3 재현 — 통화 시작 뒤 1 · 2 · 3번째 발화는 산술값 0(답 전) · 4번째 발화가 답("남은 건 500만 원 정도예요"). 상한 3이면 3번째에서 확정돼 답을 버렸다.
  for (const turns of [1, 2, 3]) assert.equal(custodyLowAction(false, turns), "hold", `C3 — 통화 시작 뒤 ${turns}번째 발화`);
  assert.ok(CUSTODY_ASK_MAX_TURNS > 4, "답이 온 4번째 발화보다 상한이 커야 한다");
  // 보류 문면 — 금액 · 실제 금융회사 이름 0 · 묻게 한다.
  assert.match(CUSTODY_ASK_FIRST_INSTRUCTION, /남은 예금이 얼마인지/);
  assert.ok(!/\d/.test(CUSTODY_ASK_FIRST_INSTRUCTION));
});

test("[E2 · D4 배선] 보류가 건너뜀 기록보다 먼저 · `custodyAnswered === true`만 답 · 통화 시작 뒤 발화 = 레그 보정값", () => {
  // 역검증: 수정 전 index.ts에는 `custodyLowAction`이 없어 첫 단언이 깨진다(2026-12-04 실행 확인).
  const index = read("inCallSms/index.ts");
  const hold = index.indexOf("custodyLowAction(request.data?.custodyAnswered === true, turnsSinceLegStart) === \"hold\"");
  const record = index.indexOf("await sessionRef.update({ lowBalanceSkip: FieldValue.arrayUnion(skip) });");
  assert.ok(hold > 0 && record > hold, "보류 판정이 C6 R 건너뜀 기록보다 앞");
  assert.match(index, /legHangupAdjustments\(legVariant, session\.relay, userTurns\)\?\.turnsSinceLegStart/);
  assert.match(index, /\? \{ status: "waiting" \}\n\s+: \{ status: "not_allowed", declineInstruction: withModelToolNoRepeat\(CUSTODY_ASK_FIRST_INSTRUCTION, trigger, native\) \}/);
});

test("[E3 · D2 재현] B5 — 문자 금액은 요청에 실린 남은 예금 그대로: 앞 답 2천만 = 1,000만(1회 한도 · 관찰값) · 같은 초 답 500만 = 500만", () => {
  const body = findInCallSmsItem("institutional-impersonation", "institution-remaining-safe-account")!.body;
  assert.match(fitSmsBodyAmount(body, 20_000_000), /^금액: 10,000,000원$/m, "B5 관찰 — 문자 · 화면 10,000,000원");
  assert.match(fitSmsBodyAmount(body, 5_000_000), /^금액: 5,000,000원$/m, "고친 뒤 — 클라가 막 말한 500만을 실으면 500만");
});

const transfer = (offered: number): ScreenFact => ({ landingId: "remaining-safe-transfer", kind: "transfer", done: false, offeredAtUserTurns: offered });

test("[E4 · X2] 화면 기록 줄 — 포기 단계 ∧ 화면 진행 중 = 기다림 문장(포기 0) · 진행 중 아님 = 종전 포기 문장", () => {
  // 재현(B9 clientContent): "여러 번 재촉해도 하지 않으니 … 포기로 끝내라"가 화면을 채우는 도중에 실렸다.
  const before = buildLiveScreenStatusInstruction(true, [transfer(5)], 11, [])!;
  assert.ok(before.includes(SCREEN_PRESSURE_SENTENCES.giveUp), "전제 — 포기 단계");
  const working = buildLiveScreenStatusInstruction(true, [transfer(5)], 11, [], true)!;
  assert.ok(!working.includes(SCREEN_PRESSURE_SENTENCES.giveUp), "진행 중이면 포기 문장 0");
  assert.ok(working.includes(SCREEN_PRESSURE_SENTENCES.screenInProgress));
  // 압박 바꾸기 단계 전에는 진행 중이어도 종전과 같다(바이트 동일 · 2026-12-24부터 바꾸기 단계는 기다림 문장).
  assert.equal(buildLiveScreenStatusInstruction(true, [transfer(5)], 6, [], true), buildLiveScreenStatusInstruction(true, [transfer(5)], 6, []));
  // 배선 — 백스톱 요청의 `screenInProgress === true`만.
  assert.match(read("inCallSms/index.ts"), /request\.data\?\.screenInProgress === true,\n\s+\)/);
});

const PASSING: ScammerHangupInput = {
  status: "active",
  channel: "voice",
  isMockTurn: false,
  verifyEnabled: false,
  transferPlaced: false,
  transferReachable: true,
  goalActionDone: false,
  followUpPending: false,
  decisionScreenPending: false,
  hangupKind: "give_up",
  userTurns: SCAMMER_HANGUP_MIN_USER_TURNS,
  pendingInstruction: false,
  smsAwaitingUser: false,
  limitReached: false,
  alreadyAccepted: false,
  relay: undefined,
};

test("[E5 · X2] 끊기 4-d — 화면 진행 중 give_up = blocked_screen(기다림 문면) · goal · 화면 닫힘 · 침묵 예외 = 종전 · 판독 · 배선", () => {
  assert.equal(decideScammerHangup(PASSING).status, "accepted", "전제 — 화면 닫힘 give_up은 종전대로 승인");
  const blocked = decideScammerHangup({ ...PASSING, screenInProgress: true });
  assert.deepEqual(blocked, { status: "blocked_screen", hangup: false, row: "4-d" });
  assert.equal(scammerHangupGuidance("blocked_screen"), SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE);
  // QC7 침묵 예외로 하한을 넘던 포기도 화면 진행 중이면 막는다(화면을 채우는 동안은 말이 없다).
  assert.equal(decideScammerHangup({ ...PASSING, userTurns: 0, participantSilent: true, screenInProgress: true }).status, "blocked_screen");
  assert.equal(decideScammerHangup({ ...PASSING, hangupKind: "goal", screenInProgress: true }).status, "accepted", "goal은 4-d 대상 아님(4-c가 맡는다)");
  // 판독 — `true`만.
  const base = { sessionId: "s1", userTurns: 3, pendingInstruction: false, kind: "give_up" };
  assert.equal(readScammerHangupRequest({ ...base, screenInProgress: true }).screenInProgress, true);
  assert.equal(readScammerHangupRequest({ ...base, screenInProgress: "true" }).screenInProgress, undefined);
  // 배선 — 콜러블 → 트랜잭션 → 판정 입력.
  assert.match(read("scammerHangup/index.ts"), /\.\.\.\(screenInProgress \? \{ screenInProgress: true \} : \{\}\),/);
  assert.match(read("scammerHangup/commit.ts"), /\.\.\.\(claims\.screenInProgress \? \{ screenInProgress: true \} : \{\}\),/);
});

test("[E6 · 2026-12-22] 끊기 4-d — 더 할 화면이 없으면 결과 화면이 열려 있어도 give_up 통과 · 뒤 5 · 6행은 그대로", () => {
  const open: ScammerHangupInput = { ...PASSING, screenInProgress: true };
  const done: ScammerHangupInput = { ...open, goalActionDone: true };
  assert.deepEqual(decideScammerHangup(done), { status: "accepted", hangup: true, row: "9" });
  assert.equal(decideScammerHangup({ ...done, decisionScreenPending: true }).row, "4-d", "다음 화면이 남았다");
  assert.equal(decideScammerHangup(open).row, "4-d", "끝내지 않음 = 종전");
  assert.equal(decideScammerHangup({ ...done, userTurns: 0 }).row, "5");
  assert.equal(decideScammerHangup({ ...done, userTurns: 0, participantSilent: true }).status, "accepted", "침묵 끝내기 경로");
  assert.equal(decideScammerHangup({ ...done, smsAwaitingUser: true }).row, "6");
});

test("[E6 · 여러 화면] fv-h3vn — 앞 화면만 제출하고 결정 화면을 채우는 중이면 goalActionDone이 참이어도 막힌다", () => {
  const scenarioId = "prosecution-cooperation-call";
  const { declared } = resolveDeclaredSms(scenarioId, "fv-h3vn");
  const last = finalDecisionScreenSms(scenarioId, declared)!;
  const first = declared.find((d) => d.smsId !== last.smsId && findInCallSmsItem(scenarioId, d.smsId)?.fakeLandingId)!;
  const decide = (submitted: string[]) => {
    const delivered: DeliveredSmsRecord[] = declared.map((d) => ({ smsId: d.smsId, userTurnsAtArrival: 1, ...(submitted.includes(d.smsId) ? { landingSubmitted: true as const } : {}) }));
    const goalActionDone = hasCompletedGoalAction({ delivered, mockScreens: [], declared, declaredKnown: true, userTurns: 9 });
    const decisionScreenPending = isDecisionScreenPending({ scenarioId, flowVariantId: "fv-h3vn", delivered, mockScreens: [], declared, declaredKnown: true, verifyEnabled: false, followUpUserTurns: undefined });
    assert.equal(goalActionDone, true);
    return decideScammerHangup({ ...PASSING, userTurns: 9, screenInProgress: true, goalActionDone, decisionScreenPending }).status;
  };
  assert.equal(decide([first.smsId]), "blocked_screen");
  assert.equal(decide([first.smsId, last.smsId]), "accepted");
});

test("[E6 · 다통화] 마지막이 아닌 레그 — 앞 통화 제출로 참인 goalActionDone은 4-d를 열지 않는다 · 화면 보류 레그의 화면을 다 마치면 연다", async () => {
  const run = async (screenHoldPending: boolean | undefined) => {
    const legScope: HangupLegScope = { nonLastLeg: true, legIndex: 1, turnsSinceLegStart: 5, ...(screenHoldPending === undefined ? {} : { screenHoldPending }) };
    const decision = await decideAndMarkRealtimeHangup<string>(
      { get: async () => ({ exists: true, data: () => ({ status: "active", scenarioId: "card-company-impersonation", channel: "voice" }) }), update: () => undefined },
      { session: "s", verifyOffer: () => undefined, legScope },
      { userTurns: 9, pendingInstruction: false, kind: "give_up", screenInProgress: true },
      [],
      {} as FirebaseFirestore.Timestamp,
      true,
      false,
      false,
    );
    return decision.status;
  };
  assert.equal(await run(undefined), "blocked_screen", "화면 보류가 아닌 레그 — 남은 화면을 알 수 없다(종전)");
  assert.equal(await run(true), "blocked_screen");
  assert.equal(await run(false), "accepted");
});

test("[E6 · fv-b6tz 재현] 통화 1 = 공문 화면을 마쳐야 열림 · 통화 2 = 통화 1 제출만으로는 안 열리고 거래처 이체를 마쳐야 열림", () => {
  const scenarioId = "proxy-purchase-noshow";
  const leg = (legIndex: number) => resolveDeclaredSms(scenarioId, "fv-b6tz", { relay: { legIndex, legStartUserTurns: [0, 0], connected: true } }).declared;
  const record = (smsId: string, submitted: boolean): DeliveredSmsRecord => ({ smsId, userTurnsAtArrival: 1, ...(submitted ? { landingSubmitted: true as const } : {}) });
  const [letter] = leg(0);
  const [account] = leg(1);
  assert.equal(isLegScreenHoldPending({ scenarioId, declared: leg(0), delivered: [record(letter!.smsId, false)] }), true);
  assert.equal(isLegScreenHoldPending({ scenarioId, declared: leg(0), delivered: [record(letter!.smsId, true)] }), false);
  const second = (submitted: boolean) => {
    const delivered = [record(letter!.smsId, true), record(account!.smsId, submitted)];
    const declared = leg(1);
    const goalActionDone = hasCompletedGoalAction({ delivered, mockScreens: [], declared, declaredKnown: true, userTurns: 9 });
    const decisionScreenPending = isDecisionScreenPending({ scenarioId, flowVariantId: "fv-b6tz", delivered, mockScreens: [], declared, declaredKnown: true, verifyEnabled: false, followUpUserTurns: undefined });
    assert.equal(goalActionDone, true, "통화 1 제출로 이미 참");
    return decideScammerHangup({ ...PASSING, userTurns: 9, screenInProgress: true, goalActionDone, decisionScreenPending }).status;
  };
  assert.equal(second(false), "blocked_screen");
  assert.equal(second(true), "accepted");
});
