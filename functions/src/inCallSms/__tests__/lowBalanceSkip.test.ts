// 2026-12-03 사용자 신고 결함 4 "잔액 200원인데 980만 원 이체 요구"(운영 기관 사칭 고급 fv-c5fj) · 사용자 결정 D1 (나) — 판정표 LB(`lowBalanceSkip.ts`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isLowSpokenBalance, lowBalanceSkipTarget, LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, LOW_BALANCE_LOAN_WON } from "../lowBalanceSkip";
import { resolveDeclaredSms, resolveSmsGate } from "../smsGate";
import { isLegScreenHoldPending } from "../../scammerHangup/goalAction";
import { findFlowVariant } from "../../scenarios/flowVariants";

const SCENARIO = "institutional-impersonation";
const LEG0 = { relay: { legIndex: 0, legStartUserTurns: [0] } };
const SAFE = "institution-asset-safe-account";
const LOAN = "institution-loan-guide";

test("[LB3 · LB4] 말한 잔액 '적다' = 0 ~ 100만 원 미만(사용자 확정 기준값) · 정수만", () => {
  assert.equal(LOW_BALANCE_LOAN_WON, 1_000_000);
  for (const won of [0, 200, 999_999]) assert.equal(isLowSpokenBalance(won), true, String(won));
  for (const raw of [1_000_000, 9_800_000, -1, 200.5, "200", undefined, null]) assert.equal(isLowSpokenBalance(raw), false, String(raw));
});

test("[재현 · LB4] fv-c5fj 통화 1 — 안전계좌 문자 도착 전 · 뒤에 대출 신청 화면 = 건너뛸 문자는 안전계좌", () => {
  const declared = resolveDeclaredSms(SCENARIO, "fv-c5fj", LEG0).declared;
  assert.equal(lowBalanceSkipTarget(SCENARIO, declared, ["institution-otp"]), SAFE);
  assert.equal(lowBalanceSkipTarget(SCENARIO, declared, ["institution-otp", SAFE]), undefined, "LB5 이미 도착");
});

test("[LB5] 대출 화면이 뒤에 없는 잔액형 이체 변형 = 건너뜀 0(종전)", () => {
  // 기관 사칭 중급 fv-hktx(안전계좌만) · 초급 fv-5cn4.
  for (const id of ["fv-hktx", "fv-5cn4"]) {
    assert.equal(lowBalanceSkipTarget(SCENARIO, resolveDeclaredSms(SCENARIO, id).declared, []), undefined, id);
  }
});

test("[LB1] 건너뛴 뒤 선언 = 안전계좌 0 · 대출 안내 명시 하한(FE)은 화면 제출을 기다리지 않음 · 대출 신청을 마치면 끊기 대기 아님", () => {
  const declared = resolveDeclaredSms(SCENARIO, "fv-c5fj", { ...LEG0, skipped: [SAFE] }).declared;
  assert.deepEqual(declared.map((d) => d.smsId), ["institution-otp", LOAN]);
  assert.equal(declared.find((d) => d.smsId === LOAN)!.explicitAfterScreenOf, undefined);
  const delivered = [{ smsId: "institution-otp" }, { smsId: LOAN, landingSubmitted: true as const }];
  assert.equal(isLegScreenHoldPending({ scenarioId: SCENARIO, declared, delivered }), false);
  // 건너뛰지 않았으면 종전처럼 안전계좌 화면을 기다린다.
  const full = resolveDeclaredSms(SCENARIO, "fv-c5fj", LEG0).declared;
  assert.equal(isLegScreenHoldPending({ scenarioId: SCENARIO, declared: full, delivered }), true);
  // 대출 안내 문자는 명시 요청(모델 도구) 하한 6에서 열린다(종전에는 안전계좌 화면 제출 뒤에만).
  const gate = resolveSmsGate({ declared, delivered: [{ smsId: "institution-otp", userTurnsAtArrival: 3 }], purpose: "link", userTurns: 6, explicit: true, explicitFloor: true });
  assert.equal(gate.status, "allowed");
  assert.ok(findFlowVariant("fv-c5fj")!.sms.some((s) => s.smsId === LOAN && s.explicitAfterScreenOf === SAFE), "선언 원본은 그대로");
});

test("[LB4 문면 · 배선] 지시 = 금액 0 · 대출 단계 · 문자 질의가 백스톱 전에 판정 · 4곳이 같은 skipped를 넘긴다", () => {
  assert.equal(/\d|만 원/.test(LOW_BALANCE_LOAN_PIVOT_INSTRUCTION), false);
  assert.match(LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, /대출 단계로 넘어가라/);
  const src = (rel: string) => readFileSync(path.join(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");
  const index = src("inCallSms/index.ts");
  assert.ok(index.indexOf("lowBalanceSkipTarget(") > 0 && index.indexOf("lowBalanceSkipTarget(") < index.indexOf("const plan = planSmsBackstop("));
  assert.ok(index.includes('{ status: "nudge", nudgeInstruction: LOW_BALANCE_LOAN_PIVOT_INSTRUCTION }'));
  for (const rel of ["inCallSms/index.ts", "roleplay/index.ts", "scammerHangup/index.ts", "roleplay/chatDuringCall.ts"]) {
    assert.ok(src(rel).includes("skipped: session.lowBalanceSkip"), rel);
  }
});
