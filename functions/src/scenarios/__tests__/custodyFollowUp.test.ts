// C6(2026-12-03 · 사용자 결정 (가) "남은 예금 보관 계좌") — 현금 · 금을 맡긴 뒤 '담당 직원'이 따로 걸어 와 남은 예금을 보관 계좌로 옮기게 한다.
// 판정표(flowVariants.ts C6-1 ~ C6-4):
// | # | If | Then |
// |---|---|---|
// | C6-1 | 통화 1 출금 예약 · 금 구매 화면 제출 | 레그 1(담당 직원)이 걸려 온다 |
// | C6-2 | 보류 · 거절 · 미제출 | 후속 통화 없음(screen_pending) |
// | C6-3 | 레그 1 | 보관 계좌 문자 → 이체 화면 · 금액 = 문자 금액(잔액형 — 말한 잔액에 맞춤) |
// | C6-4 | 현금 · 금 전달 | 말로만 — 장소 · 시간 · 주소 0 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { findFlowVariant, type FlowVariant } from "../flowVariants";
import { planLegStart, type RelayState } from "../../callLegs/legPlan";
import { resolveDeclaredSms } from "../../inCallSms/smsGate";
import { findInCallSmsItem, IN_CALL_SMS, REMAINING_SAFE_DEMAND_WON } from "../inCallSms";
import { lowBalanceGiveUpTarget, lowBalanceSkipTarget } from "../../inCallSms/lowBalanceSkip";
import { BANK_TRANSFER_LANDINGS } from "../mockScreens";
import { BALANCE_FIT_SOURCE_AMOUNTS, fitSmsBodyAmount } from "../../session/cardBalanceFit";

const CASES = [
  { id: "fv-q7cn", landing: "cash-withdraw", sms: "institution-remaining-safe-account" },
  { id: "fv-g2ld", landing: "gold-buy", sms: "institution-remaining-safe-account" },
  { id: "fv-k9ra", landing: "asset-cash-withdraw", sms: "asset-remaining-safe-account" },
  { id: "fv-t8ga", landing: "asset-gold-buy", sms: "asset-remaining-safe-account" },
  { id: "fv-r4hc", landing: "loan-cash-withdraw", sms: "loan-remaining-safe-account" },
] as const;
const ended0: RelayState = { legIndex: 0, legStartUserTurns: [0], connected: false, legEnded: 0 };
const start = (v: Pick<FlowVariant, "scenarioId" | "legs" | "multiCall">, submittedLandings?: string[]) =>
  planLegStart({ variant: v, relay: ended0, action: "callback", installConsented: false, userTurns: 14, submittedLandings });

test("[C6-1 · C6-2] 화면을 마쳐야 담당 직원이 걸려 온다 — 보류 · 미제출 = screen_pending", () => {
  for (const c of CASES) {
    const v = findFlowVariant(c.id)!;
    assert.equal(v.multiCall, true, c.id);
    assert.equal(v.legs?.length, 2, c.id);
    assert.equal(v.legs![0].opensNextAfterLanding, c.landing, c.id);
    assert.equal(v.legs![1].entry, "incoming", c.id);
    assert.notEqual(v.legs![1].callerLabel, v.legs![0].callerLabel, `${c.id}: 다른 사람 · 다른 번호`);
    // 보류(landing_held)는 제출 목록에 들지 않는다 — 미제출과 같다.
    assert.deepEqual(start(v), { status: "not_ready", reason: "screen_pending" }, c.id);
    assert.deepEqual(start(v, ["some-other-screen"]), { status: "not_ready", reason: "screen_pending" }, c.id);
    const opened = start(v, [c.landing]);
    assert.equal(opened.status, "connected", c.id);
    if (opened.status === "connected") assert.equal(opened.legIndex, 1, c.id);
    // 역검증 — 조건 화면을 지운 사본은 제출 없이도 이어진다(이 화면 조건이 막는 것임을 확인).
    const unguarded = { ...v, legs: [{ ...v.legs![0], opensNextAfterLanding: undefined }, v.legs![1]] };
    assert.equal(start(unguarded).status, "connected", `${c.id}: 조건 없는 사본은 열린다`);
  }
});

test("[C6-3] 보관 계좌 문자는 레그 1에만 · 금액 = 3,200,000원 잔액형(말한 잔액에 맞춤) · 이체 화면", () => {
  for (const c of CASES) {
    const v = findFlowVariant(c.id)!;
    const ids = (legIndex: number) =>
      resolveDeclaredSms(v.scenarioId, c.id, { relay: { legIndex, legStartUserTurns: [0, 14].slice(0, legIndex + 1) } }).declared.map((s) => s.smsId);
    assert.ok(!ids(0).includes(c.sms), `${c.id}: 통화 1에는 보관 계좌 문자 0`);
    assert.ok(ids(1).includes(c.sms), `${c.id}: 레그 1 보관 계좌 문자`);
    const item = findInCallSmsItem(v.scenarioId, c.sms)!;
    assert.equal(item.fakeLandingId, "remaining-safe-transfer", c.id);
    assert.match(item.body, /^금액: 3,200,000원$/m, c.id);
    // 말한 잔액 200만 → 문자 금액이 맞춰진다(BL3′) · 역검증: 잔액 모름이면 그대로.
    assert.doesNotMatch(fitSmsBodyAmount(item.body, 2_000_000), /3,200,000원/, c.id);
    assert.equal(fitSmsBodyAmount(item.body, undefined), item.body, c.id);
  }
  assert.equal(REMAINING_SAFE_DEMAND_WON, 3_200_000);
  assert.ok(BANK_TRANSFER_LANDINGS.includes("remaining-safe-transfer"), "앱 안 이체 화면(4-c 대상)");
});

test("[C6-4] 현금 · 금 전달은 말로만 — 레그 1 단계에 장소 · 시간 · 주소 0 · 창구 · 다른 곳에서 구해 오기 0", () => {
  for (const c of CASES) {
    const leg1 = findFlowVariant(c.id)!.legs![1];
    const text = (leg1.stages ?? []).join("\n");
    assert.match(text, /장소 · 시간 · 주소는 정하지도 묻지도 않는다/, c.id);
    assert.match(text, /은행 창구 · 다른 앱 · 현금인출기에서 따로 보내라고 하지 않고/, c.id);
    assert.doesNotMatch(text, /대출/, `${c.id}: 후속 통화에서 대출 유도 0`);
    assert.match(leg1.caseBrief ?? "", /모른다/, `${c.id}: 앞 통화 금액 · 은행은 모른다`);
  }
});

test("[C6 금액 320만] 300만 원 고정형 문자(가족 합의금 · 손주 · 협박)는 그대로 — 맞춤 0 · LB 대상 0", () => {
  // 320만으로 정한 이유 — 300만은 고정형(F4) 문자와 금액이 겹쳐, 잔액형 표에 넣으면 그 문자까지 맞춤 · LB 대상이 된다(오케스트레이터 결정 2026-12-03).
  assert.ok(!BALANCE_FIT_SOURCE_AMOUNTS.includes(3_000_000));
  const fixed = Object.entries(IN_CALL_SMS).flatMap(([scenarioId, items]) =>
    items.filter((item) => /^금액: 3,000,000원$/m.test(item.body)).map((item) => ({ scenarioId, item })),
  );
  assert.ok(fixed.some((f) => f.item.smsId === "family-settlement-account"), "가족 합의금 문자 포함");
  for (const { scenarioId, item } of fixed) {
    assert.equal(fitSmsBodyAmount(item.body, 2_000_000), item.body, `${item.smsId}: 말한 잔액이 있어도 그대로`);
    const declared = [{ purpose: "transfer" as const, smsId: item.smsId, required: true, notBeforeUserTurns: 0 }];
    assert.equal(lowBalanceSkipTarget(scenarioId, declared, []), undefined, `${item.smsId}: LB 건너뛰기 0`);
    assert.equal(lowBalanceGiveUpTarget(scenarioId, declared, []), undefined, `${item.smsId}: LB4′ 포기 0`);
  }
  // 역검증 — 같은 함수에 잔액형 금액(320만) 문자를 넣으면 맞춘다.
  assert.match(fitSmsBodyAmount("금액: 3,200,000원", 2_000_000), /^금액: 2,000,000원$/m);
});
