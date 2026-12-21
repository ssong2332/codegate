// 2026-12-13 금감원 소비자경보(과태료 고지 스미싱 신종 수법) — 외화 결제창 통화 단위 착시 훈련 화면 판정표 FX.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | FX1 | 착시 | 과태료 원화 15,000 ↔ 결제창 AED 17,693(8차 Q1 — 실제 사례처럼 비슷한 숫자 · 같은 숫자 아님) · 결제창 큰 금액에 "원" 없음 · 통화 단위 표기는 작은 글씨 줄에 있다 |
// | FX2 | 단계 | 내역 → 결제창 → 카드 번호 → 카드 비밀번호 → 끝 · 되돌아가지 않는다 |
// | FX3 | 키패드 | 누른 개수만 센다 · 길이에 닿으면 완료 · 지우기 · 초과 입력 0 |
// | FX4 | 문구 | 실존 사이트 · 브랜드 이름 0 · 연속 숫자 3자리 이하(금액 쉼표 표기 제외) · 무서운 협박 0 |
// | FX5 | 배선 | 입력값 저장 · 전송 0 · 속은 순간은 종전 그대로 본인 확인 제출 한 번 · 이 흐름은 `parcel-redelivery`만 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FX_CHECKOUT_COPY,
  FX_CHECKOUT_LANDING_ID,
  FX_CHECKOUT_LANDING_IDS,
  FX_FINE_AMOUNT_DIGITS,
  FX_CHARGE_AMOUNT_DIGITS,
  FX_REDELIVERY_COPY,
  FX_REDELIVERY_LANDING_ID,
  FX_REDELIVERY_FEE_DIGITS,
  FX_REDELIVERY_CHARGE_DIGITS,
  fxBillDates,
  fxBillRows,
  fxBillRowsFor,
  fxCopyFor,
  fxIsDone,
  fxNextStage,
  fxRedeliveryBillRows,
  fxRedeliveryDates,
  fxStepIndex,
  padAfterDelete,
  padAfterPress,
  padIsComplete,
} from "./fxCheckout.ts";

const COMPONENT = readFileSync(new URL("../../components/MessengerFakeLanding.tsx", import.meta.url), "utf8");
const CATALOG = readFileSync(new URL("../../../functions/src/scenarios/mockScreens.ts", import.meta.url), "utf8");

const allCopy = (): string[] => [
  FX_CHECKOUT_COPY.bill.headline,
  ...FX_CHECKOUT_COPY.bill.rows.flat(),
  FX_CHECKOUT_COPY.bill.action,
  FX_CHECKOUT_COPY.checkout.headline,
  FX_CHECKOUT_COPY.checkout.merchant,
  FX_CHECKOUT_COPY.checkout.amountLabel,
  FX_CHECKOUT_COPY.checkout.amount,
  FX_CHECKOUT_COPY.checkout.currencyLine,
  FX_CHECKOUT_COPY.checkout.action,
  FX_CHECKOUT_COPY.card.headline,
  FX_CHECKOUT_COPY.card.label,
  FX_CHECKOUT_COPY.pin.headline,
  FX_CHECKOUT_COPY.pin.label,
  FX_CHECKOUT_COPY.done.headline,
  ...FX_CHECKOUT_COPY.steps,
  FX_CHECKOUT_COPY.bill.totalLabel,
  FX_CHECKOUT_COPY.bill.note,
  ...FX_CHECKOUT_COPY.checkout.methods.map((m) => m.label),
  FX_CHECKOUT_COPY.checkout.agree,
  FX_CHECKOUT_COPY.expiry.headline,
  FX_CHECKOUT_COPY.expiry.label,
  FX_CHECKOUT_COPY.cvc.headline,
  FX_CHECKOUT_COPY.cvc.label,
  ...FX_CHECKOUT_COPY.done.rows.flat(),
];

test("[FX1] 착시 — 원화 15,000 ↔ 결제창 AED 17,693(8차 Q1 비슷한 숫자) · 큰 금액에 '원' 없음 · 통화 단위는 작은 글씨 줄", () => {
  const billWon = FX_CHECKOUT_COPY.bill.rows.find(([label]) => label === "과태료")?.[1];
  assert.equal(billWon, `${FX_FINE_AMOUNT_DIGITS}원`);
  // 2026-12-15 8차 Q1(사용자 결정) — 같은 숫자(종전 AED 15,000) → 실제 사례(금감원 2026-12 경보)의 비슷한 숫자. 의도된 갱신.
  assert.equal(FX_CHARGE_AMOUNT_DIGITS, "17,693");
  assert.notEqual(FX_CHARGE_AMOUNT_DIGITS, FX_FINE_AMOUNT_DIGITS, "같은 숫자 아님");
  assert.equal(FX_CHARGE_AMOUNT_DIGITS.slice(0, 1), FX_FINE_AMOUNT_DIGITS.slice(0, 1), "앞자리가 같은 비슷한 숫자(1만 ~ 2만 자리)");
  assert.equal(FX_CHECKOUT_COPY.checkout.amount, `AED ${FX_CHARGE_AMOUNT_DIGITS}`);
  assert.ok(CATALOG.includes("AED 17,693"), "리포트 교육점 문구도 같은 숫자");
  assert.equal(CATALOG.includes("AED 15,000"), false, "교육점에 종전 같은 숫자 0");
  assert.equal(FX_CHECKOUT_COPY.checkout.amount.includes("원"), false);
  assert.match(FX_CHECKOUT_COPY.checkout.currencyLine, /AED/);
  assert.equal(FX_FINE_AMOUNT_DIGITS, "15,000");
});

test("[FX2] 단계 — 내역 → 결제창 → 카드 번호 → 유효기간 → CVC → 카드 비밀번호 → 끝(2026-12-13 실제 유사도 점검으로 유효기간 · CVC 추가)", () => {
  const order = ["bill", "checkout", "card", "expiry", "cvc", "pin", "done"] as const;
  for (let i = 0; i < order.length - 1; i += 1) assert.equal(fxNextStage(order[i]!), order[i + 1]);
  assert.equal(fxNextStage("done"), "done");
  assert.equal(fxIsDone("done"), true);
  assert.equal(fxIsDone("pin"), false);
  assert.deepEqual(order.map(fxStepIndex), [0, 1, 1, 1, 1, 1, 2], "단계 표시 3칸");
});

test("[FX6] 실제 유사도 — 고지 내역 날짜 칸이 연 시각으로 채워지고 · 빈 칸 0 · 입력값 재표시 0", () => {
  const now = new Date(2026, 11, 13, 10, 0);
  assert.deepEqual(fxBillDates(now), { violatedAt: "12월 2일 14:37", dueDate: "12월 20일까지" });
  const rows = fxBillRows(now);
  assert.equal(rows.length, FX_CHECKOUT_COPY.bill.rows.length);
  assert.equal(rows.every(([, value]) => value.length > 0), true, "빈 값 0");
  assert.deepEqual(rows.map(([label]) => label), ["고지 번호", "위반 일시", "위반 장소", "위반 내용", "부과 기관", "과태료", "가산금", "납부 기한"]);
  // 월말 넘김
  assert.equal(fxBillDates(new Date(2026, 11, 28)).dueDate, "1월 4일까지");
  // 역검증 — 날짜를 채우지 않으면(종전 표) 빈 칸이 남는다.
  assert.equal(FX_CHECKOUT_COPY.bill.rows.some(([, value]) => value === ""), true);
  // 완료 내역에 카드 번호 · 이름 자리 0(고정 값만).
  assert.equal(FX_CHECKOUT_COPY.done.rows.some(([label]) => /카드 번호|성명|이름|차량/.test(label)), false);
  assert.equal(FX_CHECKOUT_COPY.expiry.length, 4);
  assert.equal(FX_CHECKOUT_COPY.cvc.length, 3);
});

test("[FX3] 키패드 — 누른 개수만 센다 · 길이에서 멈춘다 · 지우기", () => {
  assert.equal(padIsComplete(0, 2), false);
  assert.equal(padIsComplete(2, 2), true);
  assert.equal(padAfterPress(1, 2), 2);
  assert.equal(padAfterPress(2, 2), 2, "초과 입력 0");
  assert.equal(padAfterDelete(0), 0);
  assert.equal(padAfterDelete(2), 1);
  assert.equal(FX_CHECKOUT_COPY.card.length, 16);
  assert.equal(FX_CHECKOUT_COPY.pin.length, 2);
});

test("[FX4] 문구 — 실존 사이트 · 브랜드 0 · 긴 숫자 0", () => {
  const joined = allCopy().join("\n");
  for (const banned of ["교통민원24", "카카오", "PASS", "이파인", "토스", "네이버", "삼성", "비자", "마스터"]) {
    assert.equal(joined.includes(banned), false, banned);
  }
  assert.equal(/\d{4,}/.test(joined.replace(/\d{1,3}(,\d{3})+/g, "")), false, "연속 숫자 4자리 이상 0");
});

test("[FX5] 배선 — 입력값 저장 · 전송 0 · 종전 제출 콜백 한 번 · parcel-redelivery 한 곳", () => {
  assert.equal(FX_CHECKOUT_LANDING_ID, "parcel-redelivery");
  // 본인 확인 제출(속은 순간)은 종전 그대로 `finishSubmit`이 올린다 — 결제 흐름은 그 뒤 로컬 화면이다.
  assert.match(COMPONENT, /fxStage/);
  assert.match(COMPONENT, /const fxFlow = landingId === FX_CHECKOUT_LANDING_ID/);
  // 키패드 컴포넌트는 누른 개수만 올린다(숫자 값을 state · 콜백에 두지 않는다).
  const pad = COMPONENT.slice(COMPONENT.indexOf("function FxDigitPad"), COMPONENT.indexOf("function FxDigitPad") + 3500);
  assert.ok(pad.length > 500, "FxDigitPad 존재");
  assert.equal(/fetch\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon/.test(pad), false);
  assert.match(pad, /onClick=\{onComplete\}/, "완료 콜백은 무인자");
  assert.equal(/<input|onChange=|onDigit/.test(pad), false, "입력 칸 · 숫자 값을 올리는 콜백 0");
  assert.match(pad, /padAfterPress\(current, length\)/, "누른 개수만 센다");
  // 서버 카탈로그의 완료 문구와 클라 사본이 같은 항목에 살아 있다.
  assert.ok(CATALOG.includes('landingId: "parcel-redelivery"'));
});

test("[FX7] 결제대행(PG) 창 꼴(8차 Q3) — 가상 결제대행사 이름 · 상점명 · 상품명 · 금액 요약 줄 · 머리띠 대비 · 실존 결제대행사 이름 0", () => {
  const pg = FX_CHECKOUT_COPY.pg;
  for (const banned of ["이니시스", "KCP", "나이스", "토스", "다날", "KG", "페이코", "카카오", "네이버"]) assert.equal(pg.name.includes(banned), false, banned);
  const file = COMPONENT.replace(/\r\n/g, "\n");
  const screen = file.slice(file.indexOf("function FxCheckoutScreen("), file.indexOf("\n}\n", file.indexOf("function FxCheckoutScreen(")));
  assert.match(screen, /\(stage === "checkout" \|\| padStage\) &&/, "결제 · 키패드 단계 내내 같은 PG 머리");
  for (const key of ["copy.pg.name", "copy.pg.merchantLabel", "copy.pg.productLabel", "copy.checkout.amount"]) assert.ok(screen.includes(key), key);
  const bar = /const FX_PG_BAR = \{ bg: "(#[0-9A-F]{6})", text: "(#[0-9A-F]{6})" \}/.exec(file);
  assert.ok(bar, "머리띠 색");
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [hi, lo] = [lum(bar[2]!), lum(bar[1]!)].sort((a, b) => b - a);
  assert.ok((hi! + 0.05) / (lo! + 0.05) >= 4.5, "머리띠 글자 대비 4.5:1");
});

// ── 택배 재배송비 외화 결제 스미싱(2026-12-15) — 같은 FxCheckoutScreen을 택배 맥락으로 재사용. 판정표 FX-P ──
const allRedeliveryCopy = (): string[] => [
  FX_REDELIVERY_COPY.bill.headline,
  ...FX_REDELIVERY_COPY.bill.rows.flat(),
  FX_REDELIVERY_COPY.bill.action,
  FX_REDELIVERY_COPY.bill.totalLabel,
  FX_REDELIVERY_COPY.bill.note,
  FX_REDELIVERY_COPY.checkout.headline,
  FX_REDELIVERY_COPY.checkout.merchant,
  FX_REDELIVERY_COPY.checkout.amount,
  FX_REDELIVERY_COPY.checkout.currencyLine,
  FX_REDELIVERY_COPY.checkout.agree,
  FX_REDELIVERY_COPY.checkout.action,
  ...FX_REDELIVERY_COPY.checkout.methods.map((m) => m.label),
  FX_REDELIVERY_COPY.card.headline,
  FX_REDELIVERY_COPY.card.label,
  FX_REDELIVERY_COPY.pin.headline,
  FX_REDELIVERY_COPY.done.headline,
  ...FX_REDELIVERY_COPY.steps,
  ...FX_REDELIVERY_COPY.done.rows.flat(),
  FX_REDELIVERY_COPY.pg.name,
  FX_REDELIVERY_COPY.pg.product,
];

test("[FX-P1] 택배 착시 = 통화 단위 — bill 재배송비 4,000원 ↔ 결제창 USD 2,000 · 큰 금액에 '원' 없음 · 통화 단위는 작은 글씨 줄", () => {
  const billWon = FX_REDELIVERY_COPY.bill.rows.find(([label]) => label === "재배송비")?.[1];
  assert.equal(billWon, `${FX_REDELIVERY_FEE_DIGITS}원`);
  assert.equal(FX_REDELIVERY_FEE_DIGITS, "4,000");
  assert.equal(FX_REDELIVERY_CHARGE_DIGITS, "2,000");
  assert.equal(FX_REDELIVERY_COPY.checkout.amount, `USD ${FX_REDELIVERY_CHARGE_DIGITS}`);
  // 과태료 흐름(비슷한 숫자)과 달리 착시는 통화 단위다 — 큰 금액에 '원'이 없고, 단위(USD)는 작은 회색 줄에만 있다.
  assert.equal(FX_REDELIVERY_COPY.checkout.amount.includes("원"), false);
  assert.match(FX_REDELIVERY_COPY.checkout.currencyLine, /USD/);
  assert.equal(FX_REDELIVERY_COPY.checkout.amount.includes("AED"), false, "택배는 USD(과태료 AED와 다른 단위)");
});

test("[FX-P2] 흐름 공유 — 단계 순서 · 단계 표시는 과태료와 같다(FxCheckoutScreen 재사용) · copy · 내역 행 분기만 다르다", () => {
  const order = ["bill", "checkout", "card", "expiry", "cvc", "pin", "done"] as const;
  assert.deepEqual(order.map(fxStepIndex), [0, 1, 1, 1, 1, 1, 2]);
  for (let i = 0; i < order.length - 1; i += 1) assert.equal(fxNextStage(order[i]!), order[i + 1]);
  // 랜딩 id로 copy를 고른다(정확 일치 — 그 밖은 과태료).
  assert.equal(fxCopyFor(FX_REDELIVERY_LANDING_ID), FX_REDELIVERY_COPY);
  assert.equal(fxCopyFor(FX_CHECKOUT_LANDING_ID), FX_CHECKOUT_COPY);
  assert.equal(fxCopyFor(undefined), FX_CHECKOUT_COPY);
  assert.deepEqual([...FX_CHECKOUT_LANDING_IDS], [FX_CHECKOUT_LANDING_ID, FX_REDELIVERY_LANDING_ID]);
});

test("[FX-P6] 운송장 번호 ≠ 승인 번호 — 브라우저 실 키 검증(2026-12-20)에서 두 값이 418-237로 같았다", () => {
  const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "");
  const waybill = FX_REDELIVERY_COPY.bill.rows.find(([label]) => label === "운송장 번호")?.[1];
  const approval = FX_REDELIVERY_COPY.done.rows.find(([label]) => label === "승인 번호")?.[1];
  const fineApproval = FX_CHECKOUT_COPY.done.rows.find(([label]) => label === "승인 번호")?.[1];
  assert.ok(waybill && approval);
  assert.notEqual(digits(approval), digits(waybill));
  assert.notEqual(digits(approval), digits(fineApproval), "과태료 승인 번호와도 다르게");
});

test("[FX-P3] 내역 날짜 — 배송 시도 일시 · 보관 기한이 연 시각으로 채워지고 빈 칸 0 · 과태료 행과 다른 라벨(AC-079)", () => {
  const now = new Date(2026, 11, 15, 10, 0);
  assert.deepEqual(fxRedeliveryDates(now), { attemptedAt: "12월 13일 14:37", keepUntil: "12월 18일까지" });
  const rows = fxRedeliveryBillRows(now);
  assert.equal(rows.every(([, value]) => value.length > 0), true, "빈 값 0");
  assert.deepEqual(rows.map(([label]) => label), ["운송장 번호", "배송 시도 일시", "보관 영업소", "상품", "보관 기한", "재배송비"]);
  // 월말 넘김
  assert.equal(fxRedeliveryDates(new Date(2026, 11, 30)).keepUntil, "1월 2일까지");
  // 랜딩 id 분기 — 택배는 재배송 행, 그 밖은 과태료 행.
  assert.deepEqual(fxBillRowsFor(FX_REDELIVERY_LANDING_ID, now), rows);
  assert.deepEqual(fxBillRowsFor(FX_CHECKOUT_LANDING_ID, now), fxBillRows(now));
  // AC-079 — 과태료 행 라벨과 겹치지 않는다(차량 번호 · 과태료 등 0).
  assert.equal(rows.some(([label]) => /과태료|차량|위반|생년월일/.test(label)), false);
});

test("[FX-P4] 문구 — 실존 택배사 · 브랜드 · PG 0 · 긴 숫자 0", () => {
  const joined = allRedeliveryCopy().join("\n");
  for (const banned of ["CJ", "대한통운", "한진", "롯데", "로젠", "우체국", "쿠팡", "이니시스", "토스", "카카오", "네이버", "삼성", "비자", "마스터"]) {
    assert.equal(joined.includes(banned), false, banned);
  }
  assert.equal(/\d{4,}/.test(joined.replace(/\d{1,3}(,\d{3})+/g, "")), false, "연속 숫자 4자리 이상 0");
});

test("[FX-P5] 배선 — 입력값 저장 · 전송 0(결제 흐름 콜백 0) · 두 외화 랜딩이 같은 fxFlow · 교육점 · 카탈로그에 새 랜딩 · USD 2,000", () => {
  assert.equal(FX_REDELIVERY_LANDING_ID, "parcel-redelivery-fee");
  // 두 랜딩 모두 같은 결제 흐름으로 들어간다(FxCheckoutScreen 재사용) — fxFlow 판정이 둘 다 포함(FX5의 과태료 앵커는 그대로 · 택배 랜딩만 덧붙인다).
  assert.match(COMPONENT, /const fxFlow = landingId === FX_CHECKOUT_LANDING_ID \|\| landingId === FX_REDELIVERY_LANDING_ID/);
  // 서버 카탈로그에 새 랜딩 + 교육점에 통화 단위 착시 금액(USD 2,000)이 있다.
  assert.ok(CATALOG.includes('landingId: "parcel-redelivery-fee"'));
  assert.ok(CATALOG.includes("USD 2,000"), "리포트 교육점에 실제 결제 외화 금액");
});