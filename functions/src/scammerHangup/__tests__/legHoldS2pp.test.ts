// 판정표 S2″ — 마지막이 아닌 레그의 화면 보류(4-c): 도착 · 미제출인 `link` 화면이 있어도 뒤 화면을 이미 제출했으면 다음 단계로 넘어간 것이다(운영 k9ra 9176eae8).
import assert from "node:assert/strict";
import test from "node:test";
import { isLegScreenHoldPending } from "../goalAction";
import { findFlowVariant } from "../../scenarios/flowVariants";
import { resolveDeclaredSms, type DeliveredSmsRecord } from "../../inCallSms/smsGate";

function hold(variantId: string, delivered: DeliveredSmsRecord[]): boolean {
  const variant = findFlowVariant(variantId)!;
  const { declared } = resolveDeclaredSms(variant.scenarioId, variantId, { relay: undefined });
  return isLegScreenHoldPending({ scenarioId: variant.scenarioId, declared, delivered, mockScreens: [] });
}
const arrived = (smsId: string, submitted = false): DeliveredSmsRecord => ({ smsId, userTurnsAtArrival: 2, ...(submitted ? { landingSubmitted: true } : {}) });

test("[S2″ 재현] k9ra — 보관 신청서 도착 · 미제출 + 출금 예약 제출 = 대기 아님", () => {
  assert.equal(hold("fv-k9ra", [arrived("asset-custody-link"), arrived("asset-cash-reserve", true)]), false);
  assert.equal(hold("fv-k9ra", [arrived("asset-custody-link", true), arrived("asset-cash-reserve", true)]), false);
});

test("[S2″ fv-t8ga] 같은 구조 — 금 거래소 제출이면 대기 아님", () => {
  assert.equal(hold("fv-t8ga", [arrived("asset-custody-link"), arrived("asset-gold-shop", true)]), false);
});

test("[S2″ 대조] 뒤 화면 미제출 · 미도착(S1) · transfer 미제출은 그대로 대기", () => {
  assert.equal(hold("fv-k9ra", [arrived("asset-custody-link"), arrived("asset-cash-reserve")]), true, "둘 다 미제출");
  assert.equal(hold("fv-k9ra", [arrived("asset-custody-link", true)]), true, "S1 — 출금 예약 미도착");
  assert.equal(hold("fv-k9ra", [arrived("asset-cash-reserve", true)]), true, "S1 — link 화면 미도착은 뒤를 제출해도 대기");
  // fv-c5fj 안전계좌(transfer) 미제출 + 뒤 대출 안내(link) 제출 = 앞이 transfer라 풀리지 않는다.
  assert.equal(hold("fv-c5fj", [arrived("institution-asset-safe-account"), arrived("institution-loan-guide", true)]), true);
});

test("[S2″ 설치 화면] 설치 화면(app-install) link는 뒤 화면을 제출해도 응낙 기록 없이는 풀리지 않는다(S2′만 푼다)", () => {
  const variant = findFlowVariant("fv-r4hc")!;
  const relay = { legIndex: 0, legStartUserTurns: [0], connected: true };
  const { declared } = resolveDeclaredSms(variant.scenarioId, "fv-r4hc", { relay });
  const delivered = [arrived("loan-check-app-link"), arrived("loan-cash-reserve", true)];
  assert.equal(isLegScreenHoldPending({ scenarioId: variant.scenarioId, declared, delivered, mockScreens: [] }), true);
});