// ⭐ 2026-12-10 사용자 결정(운영 실 키 E2E 1판 — 음성 인식이 은행 답을 놓쳐 이체 화면이 기본값 은행 · 잔액으로 채워져 참가자가 말한 은행과 어긋났다):
// "화면에서 직접 고르기" — 값 출처가 하나도 없으면 기본값을 채우지 않고 은행(표 R) · 잔액을 직접 고르게 한다. 서버 AK3(상한 뒤 문자 발송)은 그대로.
//
// 판정표 PK(`withdrawAccounts.ts`)
// | # | 고정하는 것 |
// |---|---|
// | PK1 | 값 출처(카드 · 말한 값 · 고른 값) 하나라도 있으면 종전 바이트 그대로 / 0이면 `single` false = 고르기 대상 |
// | PK2 | 고른 값 = 표 R 은행 + 잔액 1만 ~ 10억 원만 받는다 · 그 세션만 · 고른 뒤 그 계좌 하나(C1) · 카드 · 말한 값이 먼저 |
// | PK3 | 내 계좌 화면 5종(출금 예약 · 금 · 상품권 · 이체 · 대출 신청)은 값 0일 때 고르기 단계 · 값이 있으면 종전 화면 |
// | PK4 | 고르기가 서지 않는 곳 — 보호자 카드 갈래 · 맥락 없는 화면 · 장부 열쇠 없음 · 자산 검수 사이트 |
// | PK5 | 배선 — 관문 · 내 은행 송금(page) · 고른 뒤 이어짐 · 서버 · 콜백 0 |
// ⚠️ 한계(정직 고지): 렌더 하네스는 `renderToStaticMarkup`이라 누름 → 마운트 전이는 보지 않는다(소스 단언으로 대신). 하네스는 컴포넌트를 따로 번들해
// 이 파일의 `recordPickedAccount` 저장소와 모듈 인스턴스가 다르다 — 렌더 시험은 카드 · 말한 값(props)으로 값 출처를 준다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderLandingScreen } from "../mockscreenrender/renderHarness.ts";
import { fictionalBalanceFor } from "./bankApp.ts";
import {
  MY_ACCOUNT_BALANCE_MAX,
  MY_ACCOUNT_BALANCE_MIN,
  REAL_BANK_NAMES,
  myBankNameFor,
  recordPickedAccount,
  resolveMyAccount,
  withdrawAccountsFor,
} from "./withdrawAccounts.ts";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const TITLE = "내 출금 계좌를 알려 주세요";
const won = (value: number) => `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원`;

test("[PK1] 값 출처 0 = single false(고르기 대상) / 출처가 있으면 ledgerKey를 줘도 결과 바이트 그대로", () => {
  const L = "pk1-ledger";
  const fixed = { fixedBankName: myBankNameFor(L), fixedBalance: fictionalBalanceFor(L) };
  assert.equal(resolveMyAccount({ ...fixed, ledgerKey: L }).single, false);
  const rows: Parameters<typeof resolveMyAccount>[0][] = [
    { ...fixed, card: { bankName: "신한은행", balance: 7_350_000 } },
    { ...fixed, spoken: { realBank: true, realBankName: "부산은행", balance: 12_000_000 } },
    { ...fixed, spoken: { realBank: true } },
    { ...fixed, spoken: { balance: 30_000_000 } },
    { ...fixed, spoken: { noMoney: true } },
    { ...fixed, card: { balance: 20_000_000 }, demand: "9,800,000" },
  ];
  for (const row of rows) {
    assert.deepEqual(resolveMyAccount({ ...row, ledgerKey: L }), resolveMyAccount(row), JSON.stringify(row));
    assert.equal(resolveMyAccount({ ...row, ledgerKey: L }).single, true);
  }
});

test("[PK2] 고른 값 — 표 R 은행 · 범위 안 잔액만 · 그 세션만 · 그 계좌 하나 · 카드 · 말한 값이 먼저", () => {
  const L = "pk2-ledger";
  const fixed = { fixedBankName: myBankNameFor(L), fixedBalance: fictionalBalanceFor(L) };
  const bank = REAL_BANK_NAMES.find((name) => name !== fixed.fixedBankName)!;
  // 거절 — 상태 불변
  assert.equal(recordPickedAccount(L, "가짜은행", 3_000_000), false);
  assert.equal(recordPickedAccount(L, bank, MY_ACCOUNT_BALANCE_MIN - 1), false);
  assert.equal(recordPickedAccount(L, bank, MY_ACCOUNT_BALANCE_MAX + 1), false);
  assert.equal(recordPickedAccount(L, bank, Number.NaN), false);
  assert.equal(recordPickedAccount("", bank, 3_000_000), false);
  assert.equal(resolveMyAccount({ ...fixed, ledgerKey: L }).single, false, "거절된 값은 출처가 아니다");
  // 수락
  assert.equal(recordPickedAccount(L, bank, 3_000_000), true);
  const mine = resolveMyAccount({ ...fixed, ledgerKey: L });
  assert.deepEqual(mine, { bankName: bank, balance: 3_000_000, single: true });
  const list = withdrawAccountsFor({ seed: L, appBankName: mine.bankName, primaryBalance: mine.balance, single: mine.single });
  assert.equal(list.length, 1, "C1 — 그 계좌 하나");
  assert.equal(list[0]!.id, "main");
  // 이후 어느 화면이 물어도 같다 · 다른 세션은 그대로 · ledgerKey 없이 부르면 고른 값을 보지 않는다
  assert.deepEqual(resolveMyAccount({ ...fixed, ledgerKey: L }), mine);
  assert.equal(resolveMyAccount({ ...fixed, ledgerKey: "pk2-other" }).single, false);
  assert.equal(resolveMyAccount(fixed).single, false);
  // 카드 · 말한 값이 먼저
  assert.deepEqual(resolveMyAccount({ ...fixed, ledgerKey: L, card: { bankName: "신한은행", balance: 7_350_000 } }), { bankName: "신한은행", balance: 7_350_000, single: true });
  assert.deepEqual(resolveMyAccount({ ...fixed, ledgerKey: L, spoken: { realBank: true, realBankName: "부산은행", balance: 12_000_000 } }), { bankName: "부산은행", balance: 12_000_000, single: true });
});

const baseProps = (extra: Record<string, unknown>) => ({
  landingKind: "credential-form",
  entrySurface: "in-call-sms",
  onHide: () => {},
  onClose: () => {},
  ...extra,
});
const L3 = "pk3-ledger";
const OWN = { bankName: "신한은행", balance: 7_350_000 };
const SCREENS: [string, Record<string, unknown>][] = [
  ["출금 예약", baseProps({ title: "예탁금 현금 · 수표 출금 예약", landingId: "cash-withdraw", bankIdentity: { myBankName: myBankNameFor(L3), ledgerKey: L3 } })],
  ["금 거래소", baseProps({ title: "골드바 구매", landingId: "gold-buy", bankIdentity: { myBankName: myBankNameFor(L3), ledgerKey: L3 } })],
  ["상품권", baseProps({ title: "문화상품권 구매", landingId: "voucher-purchase", bankIdentity: { myBankName: myBankNameFor(L3), ledgerKey: L3 } })],
  [
    "이체(대출금 보관)",
    baseProps({
      title: "보관 계좌 이체",
      landingId: "loan-safe-transfer",
      prefilledAccount: "302-1184-5527-61",
      prefilledTransfer: { bankName: "누리은행", holder: "노은채", myBankName: myBankNameFor(L3), ledgerKey: L3 },
    }),
  ],
  ["대출 신청", baseProps({ title: "비대면 대출 신청 안내", landingId: "loan-apply", loanContext: { ledgerKey: L3, lenderName: "가온캐피탈" } })],
];

test("[PK3] 내 계좌 화면 5종 — 값 0이면 고르기 단계(기본값 · 계좌 줄 0) / 값이 있으면 종전 화면 · 고르기 0", () => {
  const fixedBalance = won(fictionalBalanceFor(L3));
  for (const [name, props] of SCREENS) {
    const silent = renderLandingScreen(props).text;
    assert.ok(silent.includes(TITLE), `${name}: 값 0 = 고르기 단계`);
    assert.ok(silent.includes("잔액(원)") && silent.includes("이 계좌로 계속하기"), `${name}: 잔액 칸 · 확인 버튼`);
    for (const bank of REAL_BANK_NAMES) assert.ok(silent.includes(bank), `${name}: 표 R ${bank} 칩`);
    assert.equal(silent.includes(fixedBalance), false, `${name}: 기본 잔액 0`);
    assert.equal(silent.includes("출금 가능"), false, `${name}: 계좌 줄 0(고른 뒤에 나온다)`);

    const carded = renderLandingScreen({ ...props, cardAccountNow: () => OWN }).text;
    assert.equal(carded.includes(TITLE), false, `${name}: 카드 값 있음 = 고르기 0`);
    assert.ok(carded.includes(won(OWN.balance)) || name === "대출 신청", `${name}: 카드 잔액이 화면에`);

    const said = renderLandingScreen({ ...props, spokenAccountNow: () => ({ realBank: true, realBankName: "부산은행" }) }).text;
    assert.equal(said.includes(TITLE), false, `${name}: 말한 은행 있음 = 고르기 0`);
    const silentSaid = renderLandingScreen({ ...props, spokenAccountNow: () => ({}) }).text;
    assert.ok(silentSaid.includes(TITLE), `${name}: 말 없음(빈 값) = 고르기`);
  }
});

test("[PK4] 고르기가 서지 않는 곳 — 보호자 카드 갈래 · 장부 열쇠 없음 · 자산 검수 사이트 · 맥락 없는 화면", () => {
  const [, voucher] = SCREENS[2]!;
  assert.equal(renderLandingScreen({ ...voucher, voucherPayer: "guardian" }).text.includes(TITLE), false, "보호자 카드 = 내 계좌 없음");
  assert.equal(renderLandingScreen({ ...voucher, bankIdentity: undefined }).text.includes(TITLE), false, "열쇠 없음(렌더 게이트 · 메신저 진입)");
  const asset = renderLandingScreen(baseProps({ title: "자산 검수", landingId: "asset-check-site", bankIdentity: { myBankName: myBankNameFor(L3), ledgerKey: L3 } })).text;
  assert.equal(asset.includes(TITLE), false, "자산 검수 사이트 = 은행 이름이 화면에 안 나온다(잔액만 쓴다)");
  const generic = renderLandingScreen(baseProps({ title: "본인 확인", landingId: "unknown-landing-id", bankIdentity: { myBankName: myBankNameFor(L3), ledgerKey: L3 } })).text;
  assert.equal(generic.includes(TITLE), false, "내 계좌 화면이 아니면 개입 0");
});

test("[PK5] 배선 — 관문 한 곳 · 내 은행 송금(page) 고르기 · 고른 뒤 이어짐 · 서버 · 콜백 0", () => {
  const landing = read("../../components/MessengerFakeLanding.tsx");
  assert.equal((landing.match(/<AccountPickGate /g) ?? []).length, 1, "관문 한 곳(화면별 복사 0)");
  assert.ok(landing.includes("ledgerKey: ledger }") || landing.includes("ledgerKey: ledger,"), "내 계좌 화면이 같은 판정에 열쇠를 넘긴다");
  assert.ok(landing.includes("setNeedsPick(false)") && landing.includes("<MyAccountPick ledgerKey={ledgerKey}"), "고른 뒤 같은 자리에서 화면이 이어진다");
  const page = read("../../app/session/play/page.tsx");
  assert.ok(page.includes("ledgerKey: sid,"), "송금 화면 여는 순간 이미 고른 값을 읽는다");
  assert.ok(page.includes("bankTransfer.mine.single ? (") && page.includes("<MyAccountPick"), "값 0이면 송금 화면 대신 고르기 · 값이 있으면 종전 송금 화면");
  const pick = read("../../components/MyAccountPick.tsx");
  assert.ok(!/fetch\(|callFunction|httpsCallable|from "\.\.\/lib\/api|@\/lib\/api/.test(pick), "서버 호출 0(G138)");
  assert.ok(/recordPickedAccount\(ledgerKey, bank, balance\)/.test(pick) && pick.includes("REAL_BANK_NAMES.map"), "표 R만 고르게 한다");
});
