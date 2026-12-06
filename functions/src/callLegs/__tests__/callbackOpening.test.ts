import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { findFlowVariant, type FlowVariant } from "../../scenarios/flowVariants";
import { buildLegCallbackOpeningContext, planLegStart, type RelayState } from "../legPlan";

// 2026-12-06 이월 ④ — j7cr 레그 0이 포기로 끝난 뒤 30초 콜백으로 열리는 레그 1이 '참가자가 직접 걸어 온 통화' 전제로 시작하던 문제.
const J7CR = () => findFlowVariant("fv-j7cr") as FlowVariant;
const read = (rel: string) => readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");

test("[CB1 재현] j7cr 레그 0 끝 → callback = 레그 1이 incoming으로 열림 · 첫 턴 지시가 '네가 먼저 건 전화'", () => {
  const relay: RelayState = { legIndex: 0, legStartUserTurns: [0], connected: true, legEnded: 0 };
  const plan = planLegStart({ variant: J7CR(), relay, action: "callback", installConsented: false, userTurns: 4 });
  assert.equal(plan.status, "connected");
  if (plan.status !== "connected") return;
  assert.equal(plan.entry, "incoming");
  const line = buildLegCallbackOpeningContext(J7CR(), plan.legIndex, plan.entry, plan.rejoin);
  assert.match(line ?? "", /네가 먼저 건 전화/);
  assert.match(line ?? "", /어떤 일로 전화 주셨습니까/);
});

test("[CB2 종전] 참가자가 실제로 건 레그 · 레그 0 · 재연결 · 정의가 incoming인 레그는 지시 0", () => {
  assert.equal(buildLegCallbackOpeningContext(J7CR(), 1, "dial"), undefined);
  assert.equal(buildLegCallbackOpeningContext(J7CR(), 0, "incoming"), undefined);
  assert.equal(buildLegCallbackOpeningContext(J7CR(), 1, "incoming", "callback"), undefined);
  const card = findFlowVariant("fv-k3dn") as FlowVariant; // CB0 — 다른 다통화 변형은 이번 범위 밖(보고만)
  assert.equal(card.legs[1]?.entry, "dial");
  assert.equal(buildLegCallbackOpeningContext(card, 1, "incoming"), undefined);
  assert.equal(buildLegCallbackOpeningContext(J7CR(), 3, "incoming"), undefined); // 수사팀장 레그 정의 = incoming
});

test("[CB3 배선] 발급 지점이 레그 > 0 갈래에서 첫 턴 지시로 싣는다", () => {
  assert.match(read("realtime/index.ts"), /buildLegCallbackOpeningContext\(legVariant, callLeg\.legIndex, callLeg\.entry, rejoin\)/);
});
