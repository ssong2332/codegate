import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { findFlowVariant, type FlowVariant } from "../../scenarios/flowVariants";
import { legCounterpartNumber, planLegHangup, planLegStart, type RelayState } from "../legPlan";
import { readStartCallLegRequest } from "../request";

// 2026-12-22 운영 결함 — `startCallLeg`가 서버에서 처리되고 응답만 유실되면 같은 요청을 다시 보내도 `leg_in_progress`라 훈련이 끝났다.
// 시도 id(`attemptId`)가 같고 그 레그가 아직 연결 중이면 첫 응답을 그대로 다시 준다.
const J7CR = () => findFlowVariant("fv-j7cr") as FlowVariant;
const TRANSFER = (): FlowVariant => {
  const base = J7CR();
  return { ...base, legs: [{ ...base.legs[0], exit: "transfer" as const }, ...base.legs.slice(1)] };
};
const ENDED: RelayState = { legIndex: 0, legStartUserTurns: [0], connected: false, legEnded: 0, entry: "dial" };
const HUNG: RelayState = { ...ENDED, hungUpBy: "participant" };
const DIALED = () => legCounterpartNumber(J7CR().scenarioId, J7CR().legs[1]) as string;

const CASES = [
  { name: "콜백", variant: J7CR, relay: ENDED, action: "callback" as const, dialed: () => undefined },
  { name: "전환", variant: TRANSFER, relay: ENDED, action: "transfer" as const, dialed: () => undefined },
  { name: "다이얼", variant: J7CR, relay: ENDED, action: "dial" as const, dialed: DIALED },
  { name: "재연결", variant: J7CR, relay: HUNG, action: "callback" as const, dialed: () => undefined },
];

function twice(c: (typeof CASES)[number], firstId: string | undefined, secondId: string | undefined) {
  const base = { variant: c.variant(), action: c.action, dialed: c.dialed(), installConsented: false };
  const firstInput = { ...base, relay: c.relay, userTurns: 4, attemptId: firstId };
  const first = planLegStart(firstInput);
  assert.equal(first.status, "connected", `${c.name} 첫 요청`);
  if (first.status !== "connected") throw new Error("unreachable");
  const secondInput = { ...base, relay: first.relay, userTurns: 9, attemptId: secondId };
  return { first, second: planLegStart(secondInput) };
}

for (const c of CASES) {
  test(`[멱등 ${c.name}] 같은 id 재요청 = 첫 응답과 같은 내용 · relay 변경 0`, () => {
    const { first, second } = twice(c, "attempt-0001", "attempt-0001");
    assert.equal(second.status, "connected");
    if (second.status !== "connected") return;
    assert.equal(second.replayed, true);
    assert.equal(second.legIndex, first.legIndex);
    assert.equal(second.leg, first.leg);
    assert.equal(second.entry, first.entry);
    assert.equal(second.rejoin, first.rejoin);
    assert.deepEqual(second.relay, first.relay);
    assert.deepEqual(second.relay.legStartUserTurns, first.relay.legStartUserTurns);
  });

  test(`[종전 ${c.name}] id가 없거나 다르면 leg_in_progress`, () => {
    for (const [a, b] of [[undefined, undefined], ["attempt-0001", undefined], [undefined, "attempt-0001"], ["attempt-0001", "attempt-0002"]]) {
      assert.deepEqual(twice(c, a, b).second, { status: "not_ready", reason: "leg_in_progress" }, `${a} → ${b}`);
    }
  });
}

test("[레그 끝 뒤] 같은 id라도 연결 중이 아니면 다시 주지 않는다(종전 판정) · 끊기는 id를 지운다", () => {
  const { first } = twice(CASES[0], "attempt-0001", "attempt-0001");
  const hung = planLegHangup(J7CR(), first.relay);
  assert.equal(hung.status, "ended");
  if (hung.status !== "ended" || !hung.relay) return;
  assert.equal("startAttemptId" in hung.relay, false);
  // 끊기 승인(`requestScammerHangup`)은 relay를 펼쳐 id가 남는다 — connected:false라 재생 조건에 걸리지 않는다.
  const ended: RelayState = { ...first.relay, connected: false, legEnded: first.legIndex };
  const input = { variant: J7CR(), relay: ended, action: "callback" as const, installConsented: false, userTurns: 12, attemptId: "attempt-0001" };
  const next = planLegStart(input);
  assert.equal(next.status === "connected" && next.replayed, false);
});

test("[요청 판독] attemptId = 선택 · [A-Za-z0-9_-] 8~64 · 그 밖 거절 · hangup은 싣지 않는다", () => {
  const id = "0123456789abcdef0123456789abcdef";
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "callback", attemptId: id }), { sessionId: "s1", action: "callback", attemptId: id });
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "dial", dialed: "1500", attemptId: id }), { sessionId: "s1", action: "dial", dialed: "1500", attemptId: id });
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "transfer" }), { sessionId: "s1", action: "transfer" });
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "hangup", attemptId: id }), { sessionId: "s1", action: "hangup" });
  for (const bad of ["short", "a".repeat(65), "has space 123", 12345678, {}]) {
    assert.throws(() => readStartCallLegRequest({ sessionId: "s1", action: "callback", attemptId: bad }), /attemptId/);
  }
});

test("[배선] 콜러블 — attemptId를 트랜잭션 안 판정에 싣고, 재생이면 relay를 쓰지 않는다", () => {
  const source = readFileSync(path.resolve(__dirname, "../../../src/callLegs/index.ts"), "utf8").replace(/\r\n/g, "\n");
  const tx = source.slice(source.indexOf("const plan = await db.runTransaction"), source.indexOf("// ⭐ 2026-11-12 판정표 LD4"));
  assert.match(tx, /planLegStart\(\{[^\n]*\battemptId \}\)/);
  assert.match(tx, /if \(result\.status === "connected"\) \{\n\s*if \(result\.replayed\) return result;/);
});
