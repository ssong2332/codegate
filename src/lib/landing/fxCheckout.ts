// 2026-12-13 금감원 소비자경보(과태료 고지 스미싱 신종 수법) — 외화 결제창 통화 단위 착시 훈련 화면의 문구 · 단계 판정(순수 모듈).
//
// 흐름(본인 확인 제출 뒤 · 모두 화면 안 로컬 — 서버 · 저장소로 가는 값 0):
//   과태료 내역(15,000원) → 결제창(큰 글씨 "AED 15,000" · 작은 글씨 통화 줄) → 카드 번호 → 카드 비밀번호 → 끝.
// 속은 순간 기록은 종전 그대로 본인 확인 제출 한 번이다(`MessengerFakeLanding` `finishSubmit`) — 이 모듈은 그 뒤 화면만 정한다.
// ⛔ 카드 번호 · 비밀번호는 입력 칸이 없다 — 간편 비밀번호 키패드(`BankAuthSheet`)처럼 숫자 버튼을 누른 **개수**만 센다(값을 어디에도 두지 않는다).
// ⛔ 실존 사이트 · 카드사 · 결제대행 이름 0 · 환율 계산값(원화 환산 금액)은 화면에 없다(그것을 보여 주면 착시가 아니다 — 환산은 리포트 교육점이 말한다).
// 렌더 정본: `src/components/MessengerFakeLanding.tsx` 한 파일(§15.9.1 R1) · 시험: `fxCheckout.test.ts`(판정표 FX).

/** 이 흐름이 이어지는 랜딩(정확 일치 R8) — 서버 카탈로그 `mockScreens.ts`의 같은 id. */
export const FX_CHECKOUT_LANDING_ID = "parcel-redelivery";

/** 과태료 숫자(원화 표기와 결제창 표기가 같은 글자 — 통화 단위만 다르다). */
export const FX_FINE_AMOUNT_DIGITS = "15,000";

export const FX_CHECKOUT_COPY = {
  bill: {
    headline: "과태료 부과 내역을 확인해 주세요",
    rows: [
      ["위반 내용", "신호 위반"],
      ["부과 기관", "경찰청"],
      ["과태료", `${FX_FINE_AMOUNT_DIGITS}원`],
      ["납부 기한", "기한 안에 납부해 주세요"],
    ] as readonly (readonly [string, string])[],
    action: "납부하기",
  },
  checkout: {
    headline: "카드 결제",
    merchant: "교통 과태료 납부센터",
    amountLabel: "결제 금액",
    amount: `AED ${FX_FINE_AMOUNT_DIGITS}`,
    // 실제 사기 화면처럼 통화 단위는 있지만 눈에 띄지 않는 작은 회색 줄에 둔다(착시 훈련 — 찾아 읽으면 보인다).
    currencyLine: "결제 통화 AED · 해외 카드 결제",
    action: "결제하기",
  },
  card: { headline: "카드 번호를 눌러 주세요", label: "카드 번호", length: 16 },
  pin: { headline: "카드 비밀번호 앞 2자리를 눌러 주세요", label: "카드 비밀번호 앞 2자리", length: 2 },
  done: { headline: "납부가 접수되었습니다." },
} as const;

export type FxStage = "bill" | "checkout" | "card" | "pin" | "done";

const FX_ORDER: readonly FxStage[] = ["bill", "checkout", "card", "pin", "done"];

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
