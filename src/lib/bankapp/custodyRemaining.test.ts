// ⭐ 2026-12-03 C6 판정표 R(`custodyRemaining.ts` · 사용자 결정 (가) "남은 예금을 다시 물음").
// | # | 고정하는 것 |
// |---|---|
// | CR1 | 재현 — "500만 원 있어요" → 500만 출금 예약 → 후속 통화 보관 이체 화면 출금 가능 0(종전) · 고친 뒤 = 후속 통화에서 말한 잔액이 '적금' 계좌로 보여 그 금액을 보낼 수 있다 |
// | CR2 | R1 · R2 · R3 표 — 답 있음 = 답 · 답 없음 = 출금 전 잔액 − 차감 · 출금 없음 = 없음 · 카드 잔액이 출금 전 잔액 원천으로 먼저 |
// | CR3 | 렌더 — 보관 계좌 화면이 적금 계좌(남은 예금)를 출금 계좌로 고른다 · 판정 값 없으면 종전 |
// | CR4 | 배선 — 출금 경계(화면 제출) · 말한 값에 판정 값 · 문자 발송 세 요청이 금액 원천을 싣는다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spokenAccountFrom, spokenBalanceField } from "./bankApp.ts";
import { custodySplit, REMAINING_SAFE_TRANSFER_LANDING_ID } from "./custodyRemaining.ts";
import { availableBalance, pickedBalanceFor, recordPickedAccount, recordWithdrawal, resolveMyAccount, withdrawAccountsFor, withdrawError, withdrawnFrom } from "./withdrawAccounts.ts";
import { renderLandingScreen } from "../mockscreenrender/renderHarness.ts";

const scammer = (text: string) => ({ role: "scammer" as const, text });
const user = (text: string) => ({ role: "user" as const, text });
const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

// 통화 1(출금 예약 전) · 통화 2(담당 직원) 대사.
const LEG0 = [scammer("지금 예금은 어느 정도 되세요?"), user("500만 원 있어요.")];
const LEG1 = [scammer("다른 계좌나 적금에 남은 예금은 얼마나 되세요?"), user("200만 원 정도 남았어요.")];

test("[CR1] 재현 — 500만 예약 뒤 후속 통화 화면 출금 가능 0(종전) → 말한 남은 예금이 적금 계좌로 보인다", () => {
  const ledger = "custody-cr1";
  recordWithdrawal(ledger, "main", "5000000");
  // 종전: 말한 값 S9(마지막 값) = 200만이 주 계좌가 되고 통화 1 차감 500만이 빠져 0 → 200만도 못 보낸다.
  const old = resolveMyAccount({ spoken: spokenAccountFrom([...LEG0, ...LEG1]), fixedBankName: "새솔은행", fixedBalance: 3_000_000 });
  const oldAccounts = withdrawAccountsFor({ seed: ledger, appBankName: old.bankName, primaryBalance: old.balance, single: old.single });
  assert.equal(oldAccounts.length, 1);
  assert.equal(availableBalance(ledger, oldAccounts[0]!), 0);
  assert.match(withdrawError(ledger, oldAccounts[0]!, "2000000") ?? "", /잔액이 부족합니다/);
  // 고친 뒤: R1 — 출금 경계 뒤 답 = 적금 계좌 · 문자 금액 = 그 답.
  const split = custodySplit({ before: spokenAccountFrom(LEG0), after: spokenAccountFrom(LEG1), withdrawnMain: withdrawnFrom(ledger, "main") });
  assert.deepEqual(split, { base: 5_000_000, other: 2_000_000, remainingWon: 2_000_000 });
  const accounts = withdrawAccountsFor({ seed: ledger, appBankName: "새솔은행", primaryBalance: split!.base!, single: true, savingsBalance: split!.other });
  const savings = accounts.find((a) => a.productName === "적금")!;
  assert.equal(availableBalance(ledger, accounts[0]!), 0, "주 계좌는 통화 1 차감 그대로");
  assert.equal(availableBalance(ledger, savings), 2_000_000);
  assert.equal(withdrawError(ledger, savings, "2000000"), undefined, "문자 금액(200만)을 보낼 수 있다");
  // 2026-12-04 D4 — 답한 값(R1)은 `custodyAnswered`를 함께 싣는다(서버 판정표 CH).
  assert.deepEqual(spokenBalanceField(5_000_000, split!), { spokenBalanceWon: 5_000_000, custodyRemainingWon: 2_000_000, custodyAnswered: true });
});

test("[CR2] 판정표 R — R1 답 · R2 남은 잔액 · R3 없음 · 카드 잔액 먼저 · '돈 없다' = 0", () => {
  const before = spokenAccountFrom(LEG0);
  // R2 — 답 없음: 출금 전 잔액 − 차감(화면 주 계좌와 같은 값).
  assert.deepEqual(custodySplit({ before, after: {}, withdrawnMain: 3_000_000 }), { base: 5_000_000, remainingWon: 2_000_000 });
  assert.deepEqual(custodySplit({ before, after: {}, withdrawnMain: 5_000_000 }), { base: 5_000_000, remainingWon: 0 }, "다 옮김 = 0(산술값 — 2026-12-04 D4: 서버는 답을 들을 때까지 보류 · 판정표 CH)");
  // R1 — '돈 없다'도 답이다(0 → 포기).
  assert.equal(custodySplit({ before, after: spokenAccountFrom([LEG1[0]!, user("이제 돈 없어요.")]), withdrawnMain: 5_000_000 })?.remainingWon, 0);
  // 카드 잔액이 출금 전 잔액 원천으로 먼저.
  assert.equal(custodySplit({ before, after: {}, cardBalance: 8_000_000, withdrawnMain: 5_000_000 })?.remainingWon, 3_000_000);
  // R3 — 출금 없음 · 출금 전 잔액도 답도 모름.
  assert.equal(custodySplit({ before, after: spokenAccountFrom(LEG1), withdrawnMain: 0 }), undefined);
  assert.equal(custodySplit({ before: {}, after: {}, withdrawnMain: 5_000_000 }), undefined);
});

const custodyProps = (ledgerKey: string, custody: { base?: number; other?: number; remainingWon?: number } | undefined) => ({
  title: "보관 계좌 이체",
  landingId: REMAINING_SAFE_TRANSFER_LANDING_ID,
  landingKind: "credential-form",
  entrySurface: "in-call-sms",
  onHide: () => {},
  onClose: () => {},
  prefilledAccount: "419-3068-2275-14",
  prefilledTransfer: { bankName: "새솔은행", holder: "탁서윤", myBankName: "늘봄은행", ledgerKey, amount: "2,000,000" },
  spokenAccountNow: () => ({ ...spokenAccountFrom([...LEG0, ...LEG1]), ...(custody ? { custody } : {}) }),
});

test("[CR3] 렌더 — 보관 계좌 화면은 적금 계좌(남은 예금 200만)를 출금 계좌로 고른다 · 판정 값 없으면 종전(주 계좌)", () => {
  // ⚠️ 렌더 하네스는 장부 모듈을 따로 불러 이 시험의 차감이 화면에 보이지 않는다 — 차감 뒤 0원은 CR1이 고정한다.
  // 역검증(배선): 화면에서 `savingsBalance` 넘김을 지우면 주 계좌(출금 전 잔액 500만)가 그려져 첫 단언이 깨진다(2026-12-03 실행 확인).
  const availableLine = (text: string) => text.slice(text.indexOf("출금 가능"), text.indexOf("출금 가능") + 40);
  const fixed = renderLandingScreen(custodyProps("custody-cr3", { base: 5_000_000, other: 2_000_000, remainingWon: 2_000_000 })).text;
  assert.ok(fixed.includes("보관 계좌 이체 정보를 확인해 주세요"), fixed);
  assert.match(availableLine(fixed), /^출금 가능 금액[^0-9]{0,20}2,000,000원/, "출금 계좌 = 적금 200만");
  // 판정 값 없음(R3 · 출금 없는 세션) = 종전 — 말한 값 S9(마지막 값)가 주 계좌.
  const plain = renderLandingScreen(custodyProps("custody-cr3b", undefined)).text;
  assert.match(availableLine(plain), /^출금 가능 금액[^0-9]{0,20}2,000,000원/);
  const plainBase = renderLandingScreen({ ...custodyProps("custody-cr3c", undefined), spokenAccountNow: () => spokenAccountFrom(LEG0) }).text;
  assert.match(availableLine(plainBase), /^출금 가능 금액[^0-9]{0,20}5,000,000원/, "판정 값 없으면 적금 계좌 0");
});

test("[CR4] 배선 — 출금 경계 · 말한 값의 판정 값 · 세 요청 · 화면", () => {
  const page = read("src/app/session/play/page.tsx");
  assert.match(page, /fakeLandingId !== REMAINING_SAFE_TRANSFER_LANDING_ID\) \{\n\s+withdrawTurnRef\.current = messages\.length \+ unsubmittedTurns\(\)\.length;/);
  assert.match(page, /return \{ \.\.\.spokenAccountFrom\(withPendingUserTurn\(\[\.\.\.messages, \.\.\.unsubmittedTurns\(\)\], liveTurnPhaseRef\.current\.pendingUserText\), realBankMentionsIn\), \.\.\.\(custody \? \{ custody \} : \{\}\), \.\.\.\(bankAskedIn\(\[\.\.\.messages, \.\.\.unsubmittedTurns\(\)\]\) \? \{ bankAsked: true as const \} : \{\}\) \};/); // 2026-12-10 판정표 PK2′
  assert.match(page, /\.\.\.spokenBalanceField\(spokenBalanceNowRef\.current\(\), custodyRemainingNowRef\.current\(\)\),/, "백스톱");
  assert.match(page, /\.balance, custodyRemainingNowRef\.current\(text\)\) \}\);/, "텍스트 폴백");
  assert.match(read("src/lib/realtime/GeminiVoiceSession.tsx"), /spokenBalanceField\(handlersRef\.current\.getSpokenBalanceWon\?\.\(\), handlersRef\.current\.getCustody\?\.\(\)\)/, "Live 도구");
  const landing = read("src/components/MessengerFakeLanding.tsx");
  assert.match(landing, /const custody = landingId === REMAINING_SAFE_TRANSFER_LANDING_ID \? spoken\?\.custody : undefined;/);
  assert.match(landing, /savingsBalance: mine\.savings/);
});

test("[CR-PK] 2026-12-10 운영 4판 q7cn 재현 — 고른 1,200만을 다 예약하면 남은 예금 0이 서버로 간다(종전 = 값 없음 → 문자 320만)", () => {
  const ledger = "custody-crpk";
  assert.equal(recordPickedAccount(ledger, "신한은행", 12_000_000), true);
  recordWithdrawal(ledger, "main", "12000000");
  const unheard = spokenAccountFrom([scammer("거래 은행과 대략적인 예치금이 어떻게 되세요?"), user("음... 잘 모르겠는데요.")]);
  // 종전: 고른 값을 몰라 R3(값 없음) → 서버는 카탈로그 320만으로 문자를 보냈다.
  assert.equal(custodySplit({ before: unheard, after: {}, withdrawnMain: withdrawnFrom(ledger, "main") }), undefined);
  const split = custodySplit({ before: unheard, after: {}, pickedBalance: pickedBalanceFor(ledger), withdrawnMain: withdrawnFrom(ledger, "main") });
  assert.deepEqual(split, { base: 12_000_000, remainingWon: 0 });
  assert.deepEqual(spokenBalanceField(undefined, split), { custodyRemainingWon: 0 }, "답 없는 산술값 — 서버 판정표 CH가 남은 예금을 묻고 적으면 포기");
  // PK4 — 말한 값 · 카드 값이 고른 값보다 먼저.
  assert.equal(custodySplit({ before: spokenAccountFrom(LEG0), after: {}, pickedBalance: 12_000_000, withdrawnMain: 3_000_000 })?.remainingWon, 2_000_000);
  assert.equal(custodySplit({ before: {}, after: {}, cardBalance: 8_000_000, pickedBalance: 12_000_000, withdrawnMain: 3_000_000 })?.remainingWon, 5_000_000);
  // 배선 — 통화 화면이 고른 잔액을 판정에 넘긴다.
  assert.match(read("src/app/session/play/page.tsx"), /pickedBalance: pickedBalanceFor\(sessionId \?\? ""\)/);
});

test("[CR-D3] 재현 k9ra — 1,200만 예약 뒤 '1,200만 원 있어요' = 예약한 돈을 다시 말함 → 남은 예금 0", () => {
  const leg0 = [scammer("예금이 얼마나 있으세요?"), user("1,200만 원 있어요.")];
  const leg1 = [scammer("남은 예금은 얼마나 되세요?"), user("1,200만 원 있어요.")];
  const split = custodySplit({ before: spokenAccountFrom(leg0), after: spokenAccountFrom(leg1), withdrawnMain: 12_000_000 });
  assert.deepEqual(split, { base: 12_000_000, other: 0, remainingWon: 0 });
  // 출금 전 잔액 모름 · 답 = 차감액과 같음 → 같은 판정.
  assert.equal(custodySplit({ before: {}, after: spokenAccountFrom(leg1), withdrawnMain: 12_000_000 })?.remainingWon, 0);
  // 출금 전 잔액(2천만)을 다시 말함 → 2천만 − 1,200만.
  assert.equal(custodySplit({ before: { balance: 20_000_000 }, after: { balance: 20_000_000 }, withdrawnMain: 12_000_000 })?.remainingWon, 8_000_000);
  // 대조 — 실제 남은 돈(출금 전 잔액 − 차감 이하)은 그대로.
  assert.equal(custodySplit({ before: { balance: 20_000_000 }, after: { balance: 5_000_000 }, withdrawnMain: 12_000_000 })?.remainingWon, 5_000_000);
});
