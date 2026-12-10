// 2026-12-06 P3b(참가자 상황 반영 설계 D12 · X2 — docs/research/participant-context-design-2026-12.md) — 청소년 경로(fv-j7cr)의 상품권 구매 화면 '보호자 카드' 결제 갈래.
//
// | # | 고정하는 것 |
// |---|---|
// | GV1 | 갈래 없음(`voucherPayer` 부재) = 종전 화면 — 결제 계좌 행 · 출금 계좌 · 변경 단추(검찰 fv-v2mk · 손주 fv-cx5y 바이트 무변경) |
// | GV2 | `voucherPayer="guardian"` = 고정된 가상 보호자 카드 행 · 계좌 선택 · 잔액 행 · 변경 0 · 입력 칸 0 · 확인 화면 결제 수단 행 |
// | GV3 | 가상 값 — 카드 번호 꼴(숫자 열) 0 · 계좌 · 비밀번호를 묻는 말 0(X2) · 서버 문자 id와 같은 목록(드리프트) |
// | GV4 | 배선 — 보호자 갈래는 잔액 검사 · 출금 기록을 하지 않는다(잔액 0 · 통장 없는 청소년도 결제 화면에 도달) · 다른 변형은 둘 다 한다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { COMPONENT_PATH, renderLandingScreen } from "../mockscreenrender/renderHarness.ts";
import { GUARDIAN_PAYMENT, GUARDIAN_VOUCHER_SMS_IDS } from "./voucher.ts";

const LEDGER = "guardian-voucher-session-01";
const base = (extra: Record<string, unknown> = {}) => ({
  title: "링크",
  landingKind: "credential-form",
  landingId: "voucher-purchase",
  entrySurface: "in-call-sms",
  onHide: () => {},
  onClose: () => {},
  onCredentialSubmit: () => {},
  bankIdentity: { myBankName: "새솔은행", ledgerKey: LEDGER },
  cardAccountNow: () => ({ balance: 5_000_000 }), // 판정표 PK — 값 출처 0이면 고르기 단계(잔액만 줘 은행은 고정 값 그대로 · 보호자 갈래는 계좌가 없어 무관)
  ...extra,
});
function overridden(replacements: readonly [string, string][]): Map<string, string> {
  const absolutePath = resolvePath(COMPONENT_PATH);
  let source = readFileSync(absolutePath, "utf8");
  for (const [from, to] of replacements) {
    assert.equal(source.split(from).length - 1, 1, `치환 앵커가 한 곳이어야 한다: ${from}`);
    source = source.replace(from, to);
  }
  return new Map([[absolutePath, source]]);
}
const CONFIRM_STAGE = overridden([
  ["const [denomination, setDenomination] = useState<number | undefined>(undefined);", "const [denomination, setDenomination] = useState<number | undefined>(50000);"],
  ['const [stage, setStage] = useState<"form" | "confirm" | "auth">("form");', 'const [stage, setStage] = useState<"form" | "confirm" | "auth">("confirm");'],
]);

test("[GV1] 갈래 없음 = 종전 — 출금 계좌 행 · 보호자 카드 0", () => {
  const form = renderLandingScreen(base()).text;
  assert.ok(form.includes("출금 계좌") && form.includes("변경"), "내 계좌 행");
  assert.ok(!form.includes(GUARDIAN_PAYMENT.value));
  const confirm = renderLandingScreen(base(), CONFIRM_STAGE).text;
  assert.ok(confirm.includes("결제 계좌") && !confirm.includes(GUARDIAN_PAYMENT.value));
});

test("[GV2] 보호자 카드 갈래 — 고정 가상 카드 행 · 계좌 · 잔액 · 변경 0 · 확인 화면 결제 수단", () => {
  const form = renderLandingScreen(base({ voucherPayer: "guardian" }));
  assert.ok(form.text.includes(GUARDIAN_PAYMENT.value) && form.text.includes(GUARDIAN_PAYMENT.label));
  assert.ok(!form.text.includes("출금 계좌") && !form.text.includes("출금 가능 금액") && !form.text.includes("변경"), "계좌 · 잔액 · 변경 0");
  assert.ok(!/<input|<textarea/.test(form.markup), "입력 칸 0(카드 번호 · 비밀번호를 받지 않는다)");
  const confirm = renderLandingScreen(base({ voucherPayer: "guardian" }), CONFIRM_STAGE).text;
  assert.ok(confirm.includes(GUARDIAN_PAYMENT.payFromRow) && confirm.includes(GUARDIAN_PAYMENT.value));
  assert.ok(!confirm.includes("결제 계좌"));
});

test("[GV2b] 결제 인증 시트 — 보호자 갈래는 참가자 은행 앱 이름을 쓰지 않는다(통장 없는 청소년에게 은행 앱 인증이 뜨지 않게)", () => {
  const AUTH_STAGE = overridden([
    ["const [denomination, setDenomination] = useState<number | undefined>(undefined);", "const [denomination, setDenomination] = useState<number | undefined>(50000);"],
    ['const [stage, setStage] = useState<"form" | "confirm" | "auth">("form");', 'const [stage, setStage] = useState<"form" | "confirm" | "auth">("auth");'],
  ]);
  const own = renderLandingScreen(base(), AUTH_STAGE).text;
  const guardian = renderLandingScreen(base({ voucherPayer: "guardian" }), AUTH_STAGE).text;
  assert.ok(own.includes("새솔"), "종전 = 참가자 은행 앱 이름");
  assert.ok(!guardian.includes("새솔") && guardian.includes("한올기프트"), "보호자 갈래 = 판매처 이름만");
});

test("[GV3] 가상 값 — 숫자 0(실재 카드 번호 꼴 금지) · 계좌 · 비밀번호 요구 문구 0 · 서버 문자 id와 같은 목록", () => {
  assert.doesNotMatch(GUARDIAN_PAYMENT.value, /\d/);
  assert.match(GUARDIAN_PAYMENT.value, /보호자 카드/);
  const screen = renderLandingScreen(base({ voucherPayer: "guardian" }), CONFIRM_STAGE).text + renderLandingScreen(base({ voucherPayer: "guardian" })).text;
  assert.doesNotMatch(screen, /카드 번호를 입력|비밀번호를 입력|부모님/);
  assert.doesNotMatch(screen, /\d{8,}/, "8자리 이상 숫자열 0");
  const serverSms = readFileSync(resolvePath(process.cwd(), "functions/src/scenarios/inCallSms.ts"), "utf8");
  for (const id of GUARDIAN_VOUCHER_SMS_IDS) assert.ok(serverSms.includes(`smsId: "${id}"`), `서버 카탈로그에 ${id}`);
  assert.equal(GUARDIAN_VOUCHER_SMS_IDS.length, 1);
});

test("[GV4] 배선 — 보호자 갈래만 잔액 검사 · 출금 기록을 건너뛴다 · 오버레이는 문자 id로만 고른다", () => {
  const src = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const voucher = src.slice(src.indexOf("function VoucherPurchaseMockup({"));
  assert.match(voucher, /if \(payer !== "guardian"\) recordWithdrawal\(ledger, account\.id, String\(total\)\);/);
  assert.match(voucher, /\(payer === "guardian" \? undefined : withdrawError\(ledger, account, String\(total\)\)\)/);
  assert.match(src, /payer=\{voucherPayer\}/);
  const overlay = readFileSync(resolvePath(process.cwd(), "src/components/InCallSmsOverlay.tsx"), "utf8").replace(/\r\n/g, "\n");
  assert.match(overlay, /voucherPayer=\{GUARDIAN_VOUCHER_SMS_IDS\.includes\(landing\.smsId\) \? "guardian" : undefined\}/);
});
