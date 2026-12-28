// 2026-12-03 사용자 신고 결함 4 "잔액 200원인데 980만 원 이체 요구"(운영 기관 사칭 고급 fv-c5fj) · 사용자 결정 D1 (나) — 판정표 LB(`lowBalanceSkip.ts`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isLowSpokenBalance, lowBalanceGiveUpTarget, lowBalanceSkipTarget, LOW_BALANCE_GIVE_UP_INSTRUCTION, LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, LOW_BALANCE_LOAN_WON, lowBalanceSkipDue, MINOR_LOW_BALANCE_WON } from "../lowBalanceSkip";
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

test("[LB4′ · C4 · C7] 대출 단계 없는 변형 = 대출 유도 아님 · '돈 옮기기' 문자를 건너뛰고 한 번 확인 뒤 포기(사용자 결정 2026-12-03)", () => {
  // LB5 — 기관 사칭 중급 fv-hktx · 초급 fv-5cn4의 안전계좌 문자는 금액 줄이 없다(요구액 없음 — 말한 잔액만큼 보낼 수 있다) → 둘 다 건너뜀 0(종전).
  for (const id of ["fv-hktx", "fv-5cn4"]) {
    const declared = resolveDeclaredSms(SCENARIO, id).declared;
    assert.equal(lowBalanceSkipTarget(SCENARIO, declared, []), undefined, id);
    assert.equal(lowBalanceGiveUpTarget(SCENARIO, declared, []), undefined, id);
  }
  // C7 — 출금 예약 · 금 구매 화면(최소액 100만 · 19만은 낮추지 않는다) · C4 — 공탁금 500만(잔액형 편입).
  const cases: [string, string, string][] = [
    ["institutional-impersonation", "fv-q7cn", "institution-cash-reserve"],
    ["institutional-impersonation", "fv-g2ld", "institution-gold-shop"],
    ["asset-protection-notice-call", "fv-k9ra", "asset-cash-reserve"],
    ["asset-protection-notice-call", "fv-t8ga", "asset-gold-shop"],
    ["asset-protection-notice-call", "fv-p3jx", "asset-deposit-account"],
    ["loan-refinance-scam", "fv-r4hc", "loan-cash-reserve"],
  ];
  for (const [scenario, id, sms] of cases) {
    // C6 — 기관 · 자산 보호 · 대환대출 5변형은 2통화라 통화 1 선언으로 본다(다통화 아닌 변형은 레그 인자를 무시한다).
    const declared = resolveDeclaredSms(scenario, id, LEG0).declared;
    assert.equal(lowBalanceGiveUpTarget(scenario, declared, []), sms, id);
    assert.equal(lowBalanceGiveUpTarget(scenario, declared, [sms]), undefined, `${id} LB5 이미 도착`);
    assert.ok(!resolveDeclaredSms(scenario, id, { ...LEG0, skipped: [sms] }).declared.some((d) => d.smsId === sms), `${id} 건너뛴 뒤 선언 0`);
  }
  // LB5 — 고정형 금액(국세청 환급 수수료)은 건너뛰지 않는다 · 대출 단계가 있으면 LB4가 맡는다.
  assert.equal(lowBalanceGiveUpTarget("tax-refund-scam", resolveDeclaredSms("tax-refund-scam", "fv-uk7m").declared, []), undefined);
  assert.equal(lowBalanceGiveUpTarget(SCENARIO, resolveDeclaredSms(SCENARIO, "fv-c5fj", LEG0).declared, []), undefined);
  // 지시 = 금액 0 · 한 번 확인 · 끝내기 · 밖에서 돈 구해 오라는 말 0.
  assert.equal(/\d|만 원/.test(LOW_BALANCE_GIVE_UP_INSTRUCTION), false);
  assert.match(LOW_BALANCE_GIVE_UP_INSTRUCTION, /한 번만 확인/);
  assert.match(LOW_BALANCE_GIVE_UP_INSTRUCTION, /통화 끝내기 항목/);
  assert.doesNotMatch(LOW_BALANCE_GIVE_UP_INSTRUCTION, /대출을|창구/);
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
  assert.ok(index.includes('{ status: "nudge", nudgeInstruction: lowBalanceInstruction }'));
  assert.ok(index.includes("loanSkip !== undefined ? withNextStep(LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, nativeStepAfter(session, \"transfer\")) : LOW_BALANCE_GIVE_UP_INSTRUCTION"), "LB4 먼저 · 그다음 LB4′");
  for (const rel of ["inCallSms/index.ts", "roleplay/index.ts", "scammerHangup/index.ts", "roleplay/chatDuringCall.ts"]) {
    assert.ok(src(rel).includes("skipped: session.lowBalanceSkip"), rel);
  }
});

// ── 2026-12-06 P3a 판정표 PB0 · PB3(참가자 상황 반영 설계) ──────────────────────────────────────────────────────────────────
// | # | 시험 |
// |---|---|
// | PB0 | 청소년(`M1` · `M2`)의 '적음' 기준 = 1만 원(LB보다 먼저) — 100만 원 미만이어도 이체 문자를 건너뛰지 않는다 · 성인 기준 무변경 |
// | PB0′ | fv-j7cr 마지막 레그 = 대출 단계 없음 → 건너뛸 문자는 안전계좌(LB4′ 포기) · 이미 도착했으면 없음 |
// | PB3 | 배선 — 미성년의 통장 없음(`noAccount`)은 카드 · 말한 잔액과 무관하게 이체 문자를 건너뛴다(은행 · 잔액 묻기도 하지 않는다) |
test("[PB0] 청소년 '적음' = 1만 원 미만 · 성인 100만 원 기준은 그대로", () => {
  assert.equal(MINOR_LOW_BALANCE_WON, 10_000);
  for (const won of [0, 200, 9_999]) assert.equal(isLowSpokenBalance(won, true), true, String(won));
  for (const won of [10_000, 500_000, 999_999, 1_000_000]) assert.equal(isLowSpokenBalance(won, true), false, `청소년 ${won}`);
  assert.equal(isLowSpokenBalance(500_000), true, "성인(기본 인자) 종전 — 50만 원은 적음");
  assert.equal(isLowSpokenBalance(500_000, false), true);
  for (const raw of [-1, 200.5, "200", undefined, null]) assert.equal(isLowSpokenBalance(raw, true), false, String(raw));
});

test("[PB0 · PB3 동작] lowBalanceSkipDue — 성인 종전 · 청소년 1만 원 기준 · 통장 없음은 나이대 · 카드 무관(설계 PB3 문면)", () => {
  const due = (o: Partial<Parameters<typeof lowBalanceSkipDue>[0]>) => lowBalanceSkipDue({ noAccount: false, hasFixedDemand: false, spokenBalanceWon: undefined, minor: false, ...o });
  assert.equal(due({}), false, "말한 잔액 없음");
  assert.equal(due({ spokenBalanceWon: 500_000 }), true, "성인 50만 원 = 종전 적음");
  assert.equal(due({ spokenBalanceWon: 500_000, minor: true }), false, "PB0 — 청소년 50만 원은 적음이 아니다");
  assert.equal(due({ spokenBalanceWon: 5_000, minor: true }), true);
  assert.equal(due({ spokenBalanceWon: 0, minor: true }), true, "돈 없다");
  assert.equal(due({ spokenBalanceWon: 200, hasFixedDemand: true }), false, "LB2 카드 잔액 · 요구액");
  assert.equal(due({ noAccount: true }), false, "PB3 성인 통장 없음 = 종전(사용자 결정 2026-12-06 미성년만)");
  assert.equal(due({ noAccount: true, spokenBalanceWon: 5_000_000 }), false, "성인 통장 없음 + 잔액 많음 = 종전");
  assert.equal(due({ noAccount: true, minor: true }), true, "PB3 미성년 통장 없음 = 건너뜀");
  assert.equal(due({ noAccount: true, hasFixedDemand: true, minor: true }), true, "PB3 카드 잔액 무관");
});

test("[PB0′] fv-j7cr 레그 3 — 건너뛸 문자 = 안전계좌(포기) · 이미 도착했으면 없음", () => {
  const leg3 = { relay: { legIndex: 3, legStartUserTurns: [0, 4, 8, 12] } };
  const declared = resolveDeclaredSms(SCENARIO, "fv-j7cr", leg3).declared;
  assert.equal(lowBalanceSkipTarget(SCENARIO, declared, []), undefined, "대출 신청 화면 문자 없음 — 대출 갈래 0");
  assert.equal(lowBalanceGiveUpTarget(SCENARIO, declared, []), SAFE);
  assert.equal(lowBalanceGiveUpTarget(SCENARIO, declared, [SAFE]), undefined);
});

test("[PB0 · PB3 배선] 청소년 기준 · 통장 없음이 LB 판정 앞에서 서고 AK 보류에서 빠진다", () => {
  const index = readFileSync(path.join(__dirname, "../../../src/inCallSms/index.ts"), "utf8").replace(/\r\n/g, "\n");
  assert.ok(index.includes("const participantFacts = effectiveParticipantFacts(session);"));
  assert.match(index, /lowBalanceSkipDue\(\{\s+noAccount,[^}]*spokenBalanceWon: request\.data\?\.spokenBalanceWon,[^}]*minor: minorSession,/);
  assert.ok(index.includes('AMOUNT_RULE_EXEMPT.has(session.flowVariantId ?? "") || (noAccount && minorSession)'), "PB3 — 은행 · 잔액을 묻지 않는다");
  assert.ok(index.includes("minorDemandWon: sessionMinorDemandWon(session, spokenBalanceWonFrom(request.data?.spokenBalanceWon))"), "D5");
  assert.ok(index.indexOf("effectiveParticipantFacts(session)") < index.indexOf("accountAskHoldTarget("), "상황값이 AK3 · LB보다 먼저");
});

// ── 2026-12-09 AK3 레그 오프셋(후속 레그에서 보류가 앞 레그 길이만큼 늘어남) ──
import { accountAskHoldTarget, claimedOptionalPurpose, ACCOUNT_ASK_EXTRA_TURNS } from "../lowBalanceSkip";

test("[AK3 레그 오프셋] 후속 레그 — 세션 누적 발화가 오프셋 + 하한 + EXTRA에 닿으면 풀리고 그 직전엔 보류", () => {
  const offsets = [0, 4, 8, 12];
  const declared = resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: { legIndex: 3, legStartUserTurns: offsets } }).declared;
  const target = declared.find((d) => d.required)!;
  const opensAt = target.explicitNotBeforeUserTurns ?? target.notBeforeUserTurns;
  assert.ok(opensAt >= offsets[3], "declared 하한은 레그 오프셋이 더해진 세션 누적 기준");
  const limit = opensAt + ACCOUNT_ASK_EXTRA_TURNS;
  assert.equal(accountAskHoldTarget(SCENARIO, declared, [], limit - 1, false, false), target.smsId, "직전 = 보류");
  assert.equal(accountAskHoldTarget(SCENARIO, declared, [], limit, false, false), undefined, "도달 = 풀림");
});

test("[AK3-4] 잔액 답 전이라도 모델이 다른 미도착 문자(인증번호)를 요청하면 막지 않는다 · 안전계좌와 이미 온 문자는 그대로 보류", () => {
  const { declared } = resolveDeclaredSms("institutional-impersonation", "fv-d6rg");
  const hold = (delivered: string[], purpose?: unknown) => accountAskHoldTarget("institutional-impersonation", declared, delivered, 6, false, false, purpose);
  const link = ["institution-case-link"];
  assert.equal(hold(link, "identity"), undefined);
  for (const purpose of ["transfer", "link", "nope", undefined]) assert.equal(hold(link, purpose), "institution-safe-account", String(purpose));
  assert.equal(hold([...link, "institution-otp"], "identity"), "institution-safe-account", "이미 온 인증번호");
  assert.match(readFileSync(path.join(__dirname, "../../../src/inCallSms/index.ts"), "utf8"), /trigger === "backstop" \? claimedOptionalPurpose\(request\.data\?\.smsClaimed, request\.data\?\.smsClaimedPurposes, declared\) : request\.data\?\.purpose, \/\/ AK3-4/);
});

test("[AK3-5] 2026-12-25 실통화(fv-c5fj) — 안전계좌 문자가 이미 왔으면 뒤 통화의 대출금 문자를 다시 막지 않는다", () => {
  const { declared } = resolveDeclaredSms("institutional-impersonation", "fv-c5fj", { relay: { legIndex: 2, legStartUserTurns: [0, 15, 23] }, loanReview: "approved" });
  assert.ok(declared.some((d) => d.smsId === "institution-loan-safe-account" && d.required));
  const hold = (delivered: string[]) => accountAskHoldTarget("institutional-impersonation", declared, delivered, 23, false, false);
  assert.equal(hold([]), "institution-loan-safe-account", "종전 재현");
  assert.equal(hold(["institution-otp", "institution-asset-safe-account"]), undefined);
});

test("[AK3 배선] index.ts는 세션 누적 userTurns를 넘긴다(이 통화 안 발화 custodyTurns 아님)", () => {
  const index = readFileSync(path.join(__dirname, "../../../src/inCallSms/index.ts"), "utf8").replace(/\r\n/g, "\n");
  const call = index.slice(index.indexOf("accountAskHoldTarget(\n"), index.indexOf("if (accountAskHold !== undefined)"));
  assert.match(call, /\(await readDeliveredSms\(sessionRef\)\)\.map\(\(d\) => d\.smsId\),\n\s+userTurns,/);
  assert.ok(!call.includes("custodyTurns"));
});

test("[AK3-4 주장] 인증번호를 물은 주장이면 잔액 답 전이라도 막지 않는다 · 계좌를 가리키거나 필수 문자뿐이면 종전(가짜 통화 n02)", () => {
  const declared = findFlowVariant("fv-hktx")!.sms;
  const hold = (purposes: unknown, claimed: unknown = true, delivered: string[] = []) =>
    accountAskHoldTarget("institutional-impersonation", declared, delivered, 3, false, false, claimedOptionalPurpose(claimed, purposes, declared));
  assert.equal(hold(["identity"]), undefined);
  for (const p of [["transfer"], ["identity", "transfer"], [], undefined, "identity"]) assert.equal(hold(p), "institution-safe-account", JSON.stringify(p));
  assert.equal(hold(["identity"], false), "institution-safe-account", "주장이 아니면 종전");
  assert.equal(hold(["identity"], true, ["institution-otp"]), "institution-safe-account", "인증번호가 이미 왔으면 종전");
});
