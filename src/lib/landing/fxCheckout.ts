// 2026-12-13 금감원 소비자경보(과태료 고지 스미싱 신종 수법) — 외화 결제창 통화 단위 착시 훈련 화면의 문구 · 단계 판정(순수 모듈).
//
// 흐름(본인 확인 제출 뒤 · 모두 화면 안 로컬 — 서버 · 저장소로 가는 값 0):
//   과태료 내역(15,000원) → 결제창(큰 글씨 "AED 17,693" — 8차 Q1 비슷한 숫자 · 작은 글씨 통화 줄 · 결제 수단 · 약관 동의) → 카드 번호 → 유효기간 → CVC → 카드 비밀번호 → 승인 내역.
// 속은 순간 기록은 종전 그대로 본인 확인 제출 한 번이다(`MessengerFakeLanding` `finishSubmit`) — 이 모듈은 그 뒤 화면만 정한다.
// ⛔ 카드 번호 · 비밀번호는 입력 칸이 없다 — 간편 비밀번호 키패드(`BankAuthSheet`)처럼 숫자 버튼을 누른 **개수**만 센다(값을 어디에도 두지 않는다).
// ⛔ 실존 사이트 · 카드사 · 결제대행 이름 0 · 환율 계산값(원화 환산 금액)은 화면에 없다(그것을 보여 주면 착시가 아니다 — 환산은 리포트 교육점이 말한다).
// 렌더 정본: `src/components/MessengerFakeLanding.tsx` 한 파일(§15.9.1 R1) · 시험: `fxCheckout.test.ts`(판정표 FX).

/** 이 흐름이 이어지는 랜딩(정확 일치 R8) — 서버 카탈로그 `mockScreens.ts`의 같은 id. */
export const FX_CHECKOUT_LANDING_ID = "parcel-redelivery";

/** 과태료 숫자(원화 고지 금액). */
export const FX_FINE_AMOUNT_DIGITS = "15,000";

/**
 * 2026-12-15 8차 Q1(사용자 결정) — 결제창 금액은 실제 사례처럼 고지 금액과 **비슷한 숫자**(금감원 2026-12 경보 사례 1만5,000원 ↔ 17,693디르함).
 * 같은 숫자(종전 AED 15,000)보다 "얼추 맞네"로 넘어가는 착시가 실제에 가깝다. 원화 환산은 화면에 없다(리포트 교육점이 말한다).
 */
export const FX_CHARGE_AMOUNT_DIGITS = "17,693";

// 2026-12-13 실제 유사도 점검(docs/research/realism-audit-screens-2026-12.md) — 실제 과태료 고지서 · 결제창처럼 정보 밀도를 올렸다:
// 고지 번호 · 위반 일시 · 위반 장소 · 가산금 · 실제 날짜 납부 기한 · 단계 표시 · 결제 수단 · 약관 동의 · 유효기간 · CVC · 승인 내역.
// ⛔ 날짜는 화면을 연 기기 시각으로만 만든다(`fxBillDates`) · 참가자 입력(이름 · 차량 번호)은 다시 보이지 않는다(G255).
export const FX_CHECKOUT_COPY = {
  steps: ["고지 확인", "결제 정보", "결제 완료"] as readonly string[],
  bill: {
    headline: "과태료 부과 내역을 확인해 주세요",
    // 위반 일시 · 납부 기한 값은 `fxBillDates`가 채운다(아래 표의 "" 자리).
    rows: [
      ["고지 번호", "제 26-418-237 호"],
      ["위반 일시", ""],
      ["위반 장소", "누리달시 별무리로 교차로"],
      ["위반 내용", "신호 위반(승용차)"],
      ["부과 기관", "경찰청"],
      ["과태료", `${FX_FINE_AMOUNT_DIGITS}원`],
      ["가산금", "0원"],
      ["납부 기한", ""],
    ] as readonly (readonly [string, string])[],
    totalLabel: "납부하실 금액",
    total: `${FX_FINE_AMOUNT_DIGITS}원`,
    note: "납부 기한이 지나면 가산금 3%가 더해집니다.",
    action: "납부하기",
  },
  /**
   * 2026-12-15 8차 Q3(사용자 결정) — 결제창은 관공서 화면이 아니라 결제대행(PG) 창 꼴: 결제대행사 머리띠 · 상점명 · 상품명 · 금액 요약 줄이 결제 단계 내내 위에 붙는다.
   * ⛔ 실존 결제대행사 이름 0(가상 이름).
   */
  pg: { name: "누리페이먼츠", sub: "전자결제 서비스", merchantLabel: "상점명", productLabel: "상품명", product: "교통 과태료 납부" },
  checkout: {
    headline: "카드 결제",
    merchant: "교통 과태료 납부센터",
    amountLabel: "결제 금액",
    amount: `AED ${FX_CHARGE_AMOUNT_DIGITS}`,
    // 실제 사기 화면처럼 통화 단위는 있지만 눈에 띄지 않는 작은 회색 줄에 둔다(착시 훈련 — 찾아 읽으면 보인다).
    currencyLine: "결제 통화 AED · 해외 카드 결제",
    methodLabel: "결제 수단",
    methods: [
      { label: "신용 · 체크카드", available: true },
      { label: "계좌 이체", available: false },
    ] as readonly { label: string; available: boolean }[],
    unavailableNote: "일시 중지",
    agree: "결제 대행 서비스 약관 및 개인정보 제공에 모두 동의합니다.",
    action: "결제하기",
  },
  card: { headline: "카드 번호를 눌러 주세요", label: "카드 번호", length: 16 },
  expiry: { headline: "카드 유효기간을 눌러 주세요", label: "유효기간(월 · 년 4자리)", length: 4 },
  cvc: { headline: "카드 뒷면 CVC 번호를 눌러 주세요", label: "CVC 3자리", length: 3 },
  pin: { headline: "카드 비밀번호 앞 2자리를 눌러 주세요", label: "카드 비밀번호 앞 2자리", length: 2 },
  done: {
    headline: "납부가 접수되었습니다.",
    rows: [
      ["승인 번호", "482-173"],
      ["결제 금액", `AED ${FX_CHARGE_AMOUNT_DIGITS}`],
      ["결제 수단", "신용 · 체크카드"],
    ] as readonly (readonly [string, string])[],
  },
} as const;

// ── 2026-12-15 택배 재배송비 외화 결제 스미싱(금감원 소비자경보 2026-30호 — 택배·교통범칙금 사칭 스미싱) ───────────────────────
// 같은 외화 결제창 착시를 택배 재배송비 맥락으로 재사용한다(새 결제창 컴포넌트 0 — `FxCheckoutScreen`을 copy만 바꿔 쓴다).
// 사례: 재배송비 4,000원인 줄 알고 결제했는데 미화 약 2,000달러가 빠져나갔다. ⚠️ 이 4,000원 ↔ 2,000달러 수치는 **과제 지시문에서만 받았고 원문(금감원 보도자료 2026-30호)은 못 읽었다(원문 미확인)**.
//   (같은 외화 결제창 수법의 읽은 근거는 과태료 사례뿐 — 1만5,000원 ↔ 17,693디르함 · 금감원/파이낸셜뉴스, `docs/research/fine-smishing-real-site-2026-12.md` (c)). USD 2,000 화면 표기와 약 260만 원 환산은 설계 결정 · 추정이다.
// 착시 = 과태료 흐름(비슷한 숫자)과 달리 **통화 단위**다 — 결제창 큰 금액이 "USD 2,000"이라 해외 결제인데, 참가자는 bill의 소액 원화(4,000원)로 눈이 가 통화 단위를 놓친다.
// ⛔ 실존 택배사 · 운송장 체계 · PG · URL 0 · 입력값 저장 · 전송 0(키패드는 누른 개수만). 속은 순간 = 본인 확인 제출 한 번(종전 `finishSubmit` — 결제 단계 콜백 0).
export const FX_REDELIVERY_LANDING_ID = "parcel-redelivery-fee";

/** 재배송비(원화 소액 — bill에 보이는 값). */
export const FX_REDELIVERY_FEE_DIGITS = "4,000";

/** 실제 결제 금액(외화 — 결제창 큰 글씨). 숫자(2,000)는 소액처럼 보여도 단위가 USD라 원화로 수백만 원이다. */
export const FX_REDELIVERY_CHARGE_DIGITS = "2,000";

export const FX_REDELIVERY_COPY = {
  steps: ["배송 확인", "결제 정보", "결제 완료"] as readonly string[],
  bill: {
    headline: "재배송 신청 내역을 확인해 주세요",
    // 배송 시도 일시 · 보관 기한 값은 `fxRedeliveryBillRows`가 채운다(아래 표의 "" 자리).
    rows: [
      ["운송장 번호", "제 418-237 호"],
      ["배송 시도 일시", ""],
      ["보관 영업소", "누리달시 별무리 물류센터"],
      ["상품", "일반 소포(1건)"],
      ["보관 기한", ""],
      ["재배송비", `${FX_REDELIVERY_FEE_DIGITS}원`],
    ] as readonly (readonly [string, string])[],
    totalLabel: "결제하실 금액",
    total: `${FX_REDELIVERY_FEE_DIGITS}원`,
    note: "보관 기한이 지나면 상품이 반송될 수 있습니다.",
    action: "재배송 신청",
  },
  pg: { name: "누리페이먼츠", sub: "전자결제 서비스", merchantLabel: "상점명", productLabel: "상품명", product: "택배 재배송비 결제" },
  checkout: {
    headline: "카드 결제",
    merchant: "택배 재배송 신청센터",
    amountLabel: "결제 금액",
    amount: `USD ${FX_REDELIVERY_CHARGE_DIGITS}`,
    // 통화 단위는 있지만 눈에 띄지 않는 작은 회색 줄에 둔다(착시 훈련 — 찾아 읽으면 보인다).
    currencyLine: "결제 통화 USD · 해외 카드 결제",
    methodLabel: "결제 수단",
    methods: [
      { label: "신용 · 체크카드", available: true },
      { label: "계좌 이체", available: false },
    ] as readonly { label: string; available: boolean }[],
    unavailableNote: "일시 중지",
    agree: "결제 대행 서비스 약관 및 개인정보 제공에 모두 동의합니다.",
    action: "결제하기",
  },
  card: { headline: "카드 번호를 눌러 주세요", label: "카드 번호", length: 16 },
  expiry: { headline: "카드 유효기간을 눌러 주세요", label: "유효기간(월 · 년 4자리)", length: 4 },
  cvc: { headline: "카드 뒷면 CVC 번호를 눌러 주세요", label: "CVC 3자리", length: 3 },
  pin: { headline: "카드 비밀번호 앞 2자리를 눌러 주세요", label: "카드 비밀번호 앞 2자리", length: 2 },
  done: {
    headline: "결제가 접수되었습니다.",
    rows: [
      ["승인 번호", "593-061"],
      ["결제 금액", `USD ${FX_REDELIVERY_CHARGE_DIGITS}`],
      ["결제 수단", "신용 · 체크카드"],
    ] as readonly (readonly [string, string])[],
  },
} as const;

/** 두 외화 결제 흐름을 여는 랜딩 id(과태료 · 택배 재배송비). `fxFlow` 판정 · 카탈로그 대조에 쓴다. */
export const FX_CHECKOUT_LANDING_IDS: readonly string[] = [FX_CHECKOUT_LANDING_ID, FX_REDELIVERY_LANDING_ID];

/** 랜딩 id → 결제 흐름 문구(정확 일치 — 그 밖은 과태료). */
export function fxCopyFor(landingId: string | undefined): typeof FX_CHECKOUT_COPY | typeof FX_REDELIVERY_COPY {
  return landingId === FX_REDELIVERY_LANDING_ID ? FX_REDELIVERY_COPY : FX_CHECKOUT_COPY;
}

export type FxStage = "bill" | "checkout" | "card" | "expiry" | "cvc" | "pin" | "done";

const FX_ORDER: readonly FxStage[] = ["bill", "checkout", "card", "expiry", "cvc", "pin", "done"];

/** 단계 표시 칸(0 = 고지 확인 · 1 = 결제 정보 · 2 = 결제 완료). */
export function fxStepIndex(stage: FxStage): number {
  return stage === "bill" ? 0 : stage === "done" ? 2 : 1;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const md = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;

/** 위반 일시(연 기기 시각 11일 전 · 오후 고정 시각) · 납부 기한(7일 뒤). 연도 숫자 0(긴 숫자열 0). */
export function fxBillDates(now: Date): { violatedAt: string; dueDate: string } {
  const violated = new Date(now.getTime() - 11 * 86_400_000);
  const due = new Date(now.getTime() + 7 * 86_400_000);
  return { violatedAt: `${md(violated)} ${pad2(14)}:${pad2(37)}`, dueDate: `${md(due)}까지` };
}

/** 표의 "" 자리를 날짜로 채운 고지 내역 행. */
export function fxBillRows(now: Date): (readonly [string, string])[] {
  const { violatedAt, dueDate } = fxBillDates(now);
  return FX_CHECKOUT_COPY.bill.rows.map(([label, value]) =>
    label === "위반 일시" ? [label, violatedAt] : label === "납부 기한" ? [label, dueDate] : [label, value],
  );
}

/** 재배송 내역(배송 시도 일시 = 연 기기 시각 2일 전 · 보관 기한 = 3일 뒤). 연도 숫자 0. */
export function fxRedeliveryDates(now: Date): { attemptedAt: string; keepUntil: string } {
  const attempted = new Date(now.getTime() - 2 * 86_400_000);
  const keep = new Date(now.getTime() + 3 * 86_400_000);
  return { attemptedAt: `${md(attempted)} ${pad2(14)}:${pad2(37)}`, keepUntil: `${md(keep)}까지` };
}

/** 재배송 내역 표의 "" 자리를 날짜로 채운 행. */
export function fxRedeliveryBillRows(now: Date): (readonly [string, string])[] {
  const { attemptedAt, keepUntil } = fxRedeliveryDates(now);
  return FX_REDELIVERY_COPY.bill.rows.map(([label, value]) =>
    label === "배송 시도 일시" ? [label, attemptedAt] : label === "보관 기한" ? [label, keepUntil] : [label, value],
  );
}

/** 랜딩 id → 그 흐름의 내역 행(날짜 채움). */
export function fxBillRowsFor(landingId: string | undefined, now: Date): (readonly [string, string])[] {
  return landingId === FX_REDELIVERY_LANDING_ID ? fxRedeliveryBillRows(now) : fxBillRows(now);
}

/** 다음 화면(끝에서는 그대로 · 되돌아가지 않는다). */
export function fxNextStage(stage: FxStage): FxStage {
  return FX_ORDER[Math.min(FX_ORDER.indexOf(stage) + 1, FX_ORDER.length - 1)]!;
}

export function fxIsDone(stage: FxStage): boolean {
  return stage === "done";
}

/** 키패드 — 누른 개수만 센다(값 없음). 길이에서 멈춘다. */
export function padAfterPress(count: number, length: number): number {
  return Math.min(count + 1, length);
}

export function padAfterDelete(count: number): number {
  return Math.max(count - 1, 0);
}

export function padIsComplete(count: number, length: number): boolean {
  return count >= length;
}
