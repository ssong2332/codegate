// 2026-12-03 판정표 BQ(`smsGate.ts` `planSmsBackstop`) — 운영 fv-c5fj: 은행 질문에 처음 듣는 은행으로 답한 직후 인증번호 문자 백스톱이 먼저 도착해 되묻기 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { planSmsBackstop, resolveDeclaredSms } from "../smsGate";
import { isLegScreenHoldPending } from "../../scammerHangup/goalAction";

const SCENARIO = "institutional-impersonation";
const LEG0 = { relay: { legIndex: 0, legStartUserTurns: [0] } };
const declared = resolveDeclaredSms(SCENARIO, "fv-c5fj", LEG0).declared;
const OTP = declared[0]!.smsId;

test("[재현 · BQ1] fv-c5fj 통화 1 — 첫 문자(인증번호) · 하한이 지난 발화에서도 보류(HB0와 달리 첫 문자 포함) · 주장도 보류", () => {
  assert.equal(OTP, "institution-otp");
  // 운영 세션: 사용자 발화 7에 백스톱이 인증번호 문자를 보냈다 — 보류가 없으면 지금도 같다.
  const base = { declared, delivered: [], userTurns: 7 };
  assert.deepEqual(planSmsBackstop(base), { action: "deliver", item: declared[0] }, "전제 — 종전 = 발송");
  assert.deepEqual(planSmsBackstop({ ...base, bankReaskPending: true }), { action: "wait" });
  assert.deepEqual(planSmsBackstop({ ...base, bankReaskPending: true, claimed: true, explicitFloor: true }), { action: "wait" });
  // 적대 보류(HB1)는 첫 문자를 보류하지 않는다 — BQ와 구별.
  assert.deepEqual(planSmsBackstop({ ...base, participantHostile: true }), { action: "deliver", item: declared[0] });
});

test("[BQ3 해제] 값 부재 · false = 종전 — 하한이 이미 지났으면 해제된 그 발화에 보낸다 · 하한 전이면 여전히 대기", () => {
  for (const flag of [false, undefined]) {
    assert.deepEqual(planSmsBackstop({ declared, delivered: [], userTurns: 9, bankReaskPending: flag }), { action: "deliver", item: declared[0] });
  }
  assert.equal(planSmsBackstop({ declared, delivered: [], userTurns: 1 }).action, "wait", "하한 무변경 — 보류는 기다림만 더한다");
});

test("[4-c] 인증번호를 보류하는 동안 goal 끊기는 여전히 막힌다(화면 문자 미도착 = S1)", () => {
  assert.equal(isLegScreenHoldPending({ scenarioId: SCENARIO, declared, delivered: [] }), true);
});

test("[배선] 백스톱 질의가 클라 값을 `true`만 넘긴다", () => {
  const index = readFileSync(path.join(__dirname, "../../../src/inCallSms/index.ts"), "utf8");
  assert.ok(index.includes("bankReaskPending: request.data?.bankReaskPending === true,"));
});
