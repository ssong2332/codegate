// 2026-12-03 사용자 신고 결함 5 "비대면 대출 뒤 전화가 온다더니 안 오고 훈련이 끝났다"(운영 기관 사칭 고급 fv-c5fj) — 서버 쪽 재현.
// | # | 결정 | 판정 |
// |---|---|---|
// | D5 | 앞 화면을 적게 보냈어도 뒤 화면(대출 신청)을 제출했으면 끊기 대기를 푼다 | `isLegScreenHoldPending` S3′ |
// | D6 | 확인 전화를 기다리는 중 다른 번호 = 없는 번호(훈련 유지) | `planLegStart` 4-c(종전 not_ready → 화면이 훈련 종료) |
import { test } from "node:test";
import assert from "node:assert/strict";
import { findFlowVariant } from "../../scenarios/flowVariants";
import { planLegHangup, planLegStart } from "../legPlan";
import { resolveDeclaredSms } from "../../inCallSms/smsGate";
import { isLegScreenHoldPending } from "../../scammerHangup/goalAction";

const SCENARIO = "institutional-impersonation";
const c5fj = findFlowVariant("fv-c5fj")!;

test("[재현 5(a) · D5] 운영 세션 문자 기록(안전계좌 less · 못 채움 표식 없음 · 대출 신청 제출) → 레그 1 끊기 대기 아님", () => {
  const declared = resolveDeclaredSms(SCENARIO, "fv-c5fj", { relay: { legIndex: 0, legStartUserTurns: [0] } }).declared;
  const delivered = [
    { smsId: "institution-otp", userTurnsAtArrival: 7 },
    { smsId: "institution-asset-safe-account", userTurnsAtArrival: 10, landingSubmitted: true as const, landingAmountComparison: "less" as const },
    { smsId: "institution-loan-guide", userTurnsAtArrival: 14, landingSubmitted: true as const },
  ];
  assert.equal(isLegScreenHoldPending({ scenarioId: SCENARIO, declared, delivered }), false);
});

test("[재현 5(b) · D6] 참가자가 통화 1을 끊은 뒤 다른 번호를 걸면 없는 번호 · 그 뒤 콜백은 확인 전화(통화 2)", () => {
  const hung = planLegHangup(c5fj, { legIndex: 0, legStartUserTurns: [0], connected: true });
  const relay = hung.status === "ended" ? hung.relay : undefined;
  const base = { variant: c5fj, installConsented: false, userTurns: 18, relay, submittedLandings: ["loan-apply"] };
  assert.deepEqual(planLegStart({ ...base, action: "dial", dialed: "02-0731-5402" }), { status: "unknown_number" });
  assert.deepEqual(planLegStart({ ...base, action: "dial", dialed: "010-1234-5678" }), { status: "unknown_number" });
  const callback = planLegStart({ ...base, action: "callback" });
  assert.equal(callback.status === "connected" && callback.legIndex === 1, true);
  // 같은 검사 번호를 다시 걸면 종전대로 재연결(P2).
  const redial = planLegStart({ ...base, action: "dial", dialed: c5fj.legs[0]!.callerLabel });
  assert.equal(redial.status === "connected" && redial.legIndex === 0 && redial.rejoin === "redial", true);
  // 사기범이 끊고(참가자 끊기 아님) 기다리는 중 다른 번호도 같다.
  const scammerEnded = { legIndex: 0, legStartUserTurns: [0], connected: false, legEnded: 0 };
  assert.deepEqual(planLegStart({ ...base, relay: scammerEnded, action: "dial", dialed: "010-1234-5678" }), { status: "unknown_number" });
});
