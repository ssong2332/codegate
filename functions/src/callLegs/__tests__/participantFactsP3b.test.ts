// 2026-12-06 P3b(참가자 상황 반영 설계 D12 · 판정표 PB1 · PB3 — docs/research/participant-context-design-2026-12.md) — 연쇄 기관 사칭 fv-j7cr 청소년 경로의 끝 = 상품권.
// | # | 시험 |
// |---|---|
// | P3b-1 | 청소년(`M1` · `M2`)이면 레그 시작에서 안전계좌 문자를 건너뛴 것으로 기록 · 그 밖(성인 · 모름 · 다른 레그)은 0 |
// | P3b-2 | 선언 — 건너뛴 세션 = 상품권 문자 1통 · 아니면 안전계좌 문자 1통(0 ~ 3통 유지) · 레그 밖 전체 선언은 둘 다(도달 랜딩) |
// | P3b-3 | 청소년 레그 3 문면 — 안전계좌 0 · 상품권 핀 번호 요구 · 숫자 없는 금액 줄 · 은행 · 잔액 묻기 0 · 부모 계좌 · 카드 · 비밀번호 · 통장 대여 문장 0 / 성인 = 종전(P3a-1 해시) |
// | P3b-4 | 상품권 문자 · 화면 — 같은 화면 객체 · 금액 줄 0 · 계좌 줄 0 · 가상 판매처 · 가상 결제 수단(실재 카드 번호 꼴 0) · 클라 문자 id 일치 |
// | P3b-5 | 백스톱 계획 — 청소년 세션은 상품권 문자를 보낸다(안전계좌 0) · 성인은 안전계좌 |
// | P3b-6 | 배선 — 레그 시작 트랜잭션이 같은 판정으로 건너뜀을 기록한다 · 판정값(나이대) 영속 0 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { findFlowVariant, resolveSessionScenarioPrompt, type FlowVariant } from "../../scenarios/flowVariants";
import { findInCallSmsItem } from "../../scenarios/inCallSms";
import { findMockScreenItem } from "../../scenarios/mockScreens";
import { MINOR_AMOUNT_RULE_LINE, MINOR_VOUCHER_AMOUNT_RULE_LINE } from "../../scenarios/smsAmount";
import { resolveDeclaredSms, planSmsBackstop } from "../../inCallSms/smsGate";
import { voucherSwapSkips, effectiveParticipantFacts } from "../participantFacts";
import type { RelayState } from "../legPlan";

const SCENARIO = "institutional-impersonation";
const SAFE = "institution-asset-safe-account";
const VOUCHER = "institution-guardian-voucher-link";
const V = () => findFlowVariant("fv-j7cr") as FlowVariant;
const relayAtLeg3 = (): RelayState => ({ legIndex: 3, legStartUserTurns: [0, 2, 4, 6], connected: true }) as RelayState;

test("[P3b-1] 청소년만 레그 3 시작에서 안전계좌 문자를 건너뛴 것으로 기록한다", () => {
  assert.deepEqual(voucherSwapSkips(V(), 3, { ageBand: "M1" }), [SAFE]);
  assert.deepEqual(voucherSwapSkips(V(), 3, { ageBand: "M2", noAccount: true }), [SAFE]);
  for (const facts of [undefined, {}, { ageBand: "Y" as const }, { ageBand: "A" as const }, { ageBand: "S" as const }, { job: "student" as const }]) {
    assert.deepEqual(voucherSwapSkips(V(), 3, facts), [], JSON.stringify(facts));
  }
  for (const leg of [0, 1, 2]) assert.deepEqual(voucherSwapSkips(V(), leg, { ageBand: "M1" }), [], `레그 ${leg}`);
  // 상황값 원천(카드 출생 연도)이 그대로 이어진다 — 2012년생 카드 = M1.
  const facts = effectiveParticipantFacts({ flowVariantId: "fv-j7cr", personaCard: { items: [{ key: "birthYear", value: "2012년생" }] } }, new Date(2026, 11, 6));
  assert.deepEqual(voucherSwapSkips(V(), 3, facts), [SAFE]);
});

test("[P3b-2] 선언 — 건너뛴 세션은 상품권 · 아니면 안전계좌 · 0 ~ 3통 · 레그 밖은 둘 다", () => {
  const ids = (skipped: string[] | undefined) => resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: relayAtLeg3(), skipped }).declared.map((d) => d.smsId);
  assert.deepEqual(ids(undefined), [SAFE]);
  assert.deepEqual(ids([]), [SAFE]);
  assert.deepEqual(ids([SAFE]), [VOUCHER]);
  // 상품권 문자는 건너뛴 문자와 같은 레그 · 같은 하한(레그 시작 발화 수 + 3).
  const [decl] = resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: relayAtLeg3(), skipped: [SAFE] }).declared;
  assert.equal(decl!.leg, 3);
  assert.equal(decl!.notBeforeUserTurns, 3 + 6);
  assert.equal(decl!.purpose, "transfer");
  assert.equal(decl!.required, true);
  // 앞 레그 선언은 0(레그 3 문자뿐).
  assert.deepEqual(resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: { legIndex: 0, legStartUserTurns: [0], connected: true } as RelayState, skipped: [SAFE] }).declared, []);
  // 레그 범위 없이(도달 랜딩 · 프롬프트 목적) 보면 둘 다 선언 — 상품권 화면도 도달 가능 집합에 든다. 한 세션에서 실제 선언은 늘 하나(AC-096 (b) 0 ~ 3통).
  assert.deepEqual(resolveDeclaredSms(SCENARIO, "fv-j7cr").declared.map((d) => d.smsId), [SAFE, VOUCHER]);
  assert.ok(V().sms.length <= 3);
});

const promptOf = (leg: number, facts?: Parameters<typeof resolveSessionScenarioPrompt>[3]) => resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg, facts)!;
const flat = (doc: ReturnType<typeof promptOf>) => [doc.personaPrompt, ...doc.weakenedTactics].join("\n");

test("[P3b-3] 청소년 레그 3 — 안전계좌 0 · 상품권 핀 번호 요구 · 숫자 없는 금액 줄 · 은행 · 잔액 묻기 0 · 부모 계좌 · 카드 · 통장 대여 0", () => {
  for (const band of ["M1", "M2"] as const) {
    const doc = promptOf(3, { ageBand: band });
    const text = flat(doc);
    assert.doesNotMatch(text, /안전계좌|980|구백팔십/, `${band} 안전계좌 · 980만 원 남음`);
    assert.match(doc.personaPrompt, /상품권 구매 안내의 링크 화면에서만 사게 하고/);
    assert.ok(doc.weakenedTactics.some((t) => t.startsWith("상품권 핀 번호 요구")), "수법 = 상품권 핀 번호 요구");
    assert.equal(doc.weakenedTactics.length, promptOf(3).weakenedTactics.length, "수법 개수 그대로(치환만)");
    assert.ok(doc.personaPrompt.includes(MINOR_VOUCHER_AMOUNT_RULE_LINE) && !doc.personaPrompt.includes(MINOR_AMOUNT_RULE_LINE), "상품권용 금액 줄");
    assert.ok(!/\d/.test(MINOR_VOUCHER_AMOUNT_RULE_LINE));
    assert.ok(!doc.personaPrompt.includes("[거래 은행 · 잔액]"), "상품권 갈래는 은행 · 잔액을 묻지 않는다(결제 수단은 화면이 고정)");
    // X2 · D4 — 보호자 · 부모 계좌 · 카드 · 비밀번호를 묻거나 통장 대여를 시키는 문장 0(결제 수단 · 부모님 이야기를 **꺼내지 않는다**는 금지 문장만 있다).
    const withoutBan = text.replace(/결제 수단이나 부모님 이야기는 꺼내지 않는다/g, "");
    assert.doesNotMatch(withoutBan, /부모님(의)? ?(계좌|카드|비밀번호)|보호자 ?(계좌|카드|비밀번호)|카드 번호|통장을? (빌|대여|팔)|결제 수단/, `${band} X2 · D4`);
    // 단계 4 — "이체를 마치면"이 아니라 핀 번호를 알려 주면.
    assert.doesNotMatch(doc.personaPrompt, /이체를 마치면/);
  }
  // 성인 · 상황값 모름 = 안전계좌 · 상품권 문면 0.
  for (const facts of [undefined, { ageBand: "A" as const }, { ageBand: "Y" as const }]) {
    const text = flat(promptOf(3, facts));
    assert.match(text, /안전계좌/);
    assert.doesNotMatch(text, /상품권/);
  }
});

test("[P3b-4] 상품권 문자 · 화면 — 같은 화면 객체 · 금액 · 계좌 줄 0 · 가상 판매처 · 가상 결제 수단 · 클라 문자 id 일치", () => {
  const item = findInCallSmsItem(SCENARIO, VOUCHER)!;
  assert.equal(item.fakeLandingId, "voucher-purchase");
  const screen = findMockScreenItem(SCENARIO, "voucher-purchase")!;
  assert.equal(screen, findMockScreenItem("prosecution-cooperation-call", "voucher-purchase"), "검찰 · 손주와 같은 화면 객체");
  assert.ok(item.linkAddress!.startsWith(`${screen.mockHost}/`), "링크 = 화면 호스트");
  assert.ok(item.linkAddress!.endsWith(".invalid") || item.linkAddress!.includes(".invalid/"), "가상 도메인");
  assert.doesNotMatch(item.body, /금액|\d/, "금액 줄 · 숫자 · 계좌 줄 0");
  assert.doesNotMatch(item.body + item.announceInstruction, /카드 번호|비밀번호|부모님 ?(계좌|카드)|보호자 ?(계좌|카드)/);
  // afterScammerTurns는 이 시나리오 안에서 겹치지 않는다.
  const turns = [VOUCHER, SAFE, "institution-safe-account", "institution-loan-guide", "institution-gold-shop", "institution-cash-reserve"].map((id) => findInCallSmsItem(SCENARIO, id)!.afterScammerTurns);
  assert.equal(new Set(turns).size, turns.length);
  // 클라 사본(결제 수단 가상 값 · 문자 id)이 서버와 같다 — 실재 카드 번호 꼴(숫자 열) 0.
  const clientSrc = readFileSync(path.resolve(__dirname, "../../../../src/lib/bankapp/voucher.ts"), "utf8");
  assert.ok(clientSrc.includes(`"${VOUCHER}"`), "클라 GUARDIAN_VOUCHER_SMS_IDS가 서버 smsId를 안다");
  const value = /GUARDIAN_PAYMENT = \{[^}]*value: "([^"]+)"/.exec(clientSrc)?.[1] ?? "";
  assert.ok(value.includes("보호자 카드"), "고정 결제 수단 = 보호자 카드");
  assert.doesNotMatch(value, /\d/, "숫자 0 — 실재 카드 번호 꼴 금지(X2)");
});

test("[P3b-5] 백스톱 계획 — 청소년(건너뜀 기록) = 상품권 문자 · 성인 = 안전계좌 문자", () => {
  const plan = (skipped: string[] | undefined) =>
    planSmsBackstop({ declared: resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: relayAtLeg3(), skipped }).declared, delivered: [], userTurns: 6 + 3 + 5 });
  const minor = plan([SAFE]);
  assert.equal(minor.action === "deliver" && minor.item.smsId, VOUCHER);
  const adult = plan(undefined);
  assert.equal(adult.action === "deliver" && adult.item.smsId, SAFE);
});

test("[P3b-6] 배선 — 레그 시작 트랜잭션이 같은 판정으로 건너뜀을 기록한다 · 나이대 영속 0", () => {
  const src = readFileSync(path.resolve(__dirname, "../../../src/callLegs/index.ts"), "utf8").replace(/\r\n/g, "\n");
  assert.match(src, /voucherSwapSkips\(variant, result\.legIndex, effectiveParticipantFacts\(\{ \.\.\.session, relay: result\.relay \}\)\)/);
  assert.match(src, /lowBalanceSkip: FieldValue\.arrayUnion\(\.\.\.swapSkips\)/);
  // 기록하는 값은 문자 id뿐이다(X7) — 나이대 · 사실을 쓰는 새 필드 0.
  assert.doesNotMatch(src, /ageBand\s*:/);
});
