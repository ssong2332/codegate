// ⭐ 2026-12-03 C6 판정표 R(사용자 결정 (가) "남은 예금을 다시 물음") — 현금 · 금을 맡긴 뒤 후속 통화의 보관 계좌 이체.
// 막다른 길(재현): 말한 잔액이 있으면 출금 계좌가 하나뿐(판정표 C1)이고 통화 1의 출금 예약 · 금 구매가 그 장부를 깎는다 →
// "500만 원 있어요" → 500만 예약 → 후속 통화 문자 500만 · 화면 출금 가능 0 → W3 거절. 후속 통화에서 답한 잔액도 S9(마지막 값)로 주 계좌 잔액이 되어 다시 0.
// | # | If | Then |
// |---|---|---|
// | R1 | 통화 1 출금 뒤(마지막 출금 기록 이후 대사) 참가자가 잔액을 말함 | 그 답 = '적금' 계좌로 따로 보인다(주 계좌는 출금 전 잔액 − 차감 그대로) · 문자 금액 = 그 답 |
// | R2 | 출금 뒤 답 없음 ∧ 출금 전 잔액(카드 → 말한 값) 앎 | 문자 금액 = 출금 전 잔액 − 통화 1 차감분(화면 주 계좌와 같은 값) |
// | R3 | 출금 없음 · 출금 전 잔액 모름 | 없음(종전) |
// 문자 금액이 100만 원 미만이면 서버가 보관 계좌 문자를 건너뛰고 포기(LB4′와 같은 지시 · `functions/src/inCallSms/index.ts`). 값은 보관 계좌 화면(`remaining-safe-transfer`)과
// 그 문자에만 쓴다 — 다른 화면 · 문자는 종전 그대로.
// ⚠️ 잎 모듈(값 import 0) — 호출부가 출금 전 · 뒤 대사를 `spokenAccountFrom`으로 읽어 넘긴다.

/** 보관 계좌 이체 화면 id(서버 `mockScreens.ts` `REMAINING_SAFE_TRANSFER_LANDING_ID`와 같은 글자). */
export const REMAINING_SAFE_TRANSFER_LANDING_ID = "remaining-safe-transfer";

export type CustodySplit = {
  /** 출금 전 잔액(카드 → 통화 1 출금 전 말한 값). 화면 주 계좌의 처음 잔액(장부 차감은 화면이 한다). */
  base?: number;
  /** R1 — 출금 뒤 말한 잔액(= '적금' 계좌). */
  other?: number;
  /** 서버로 보내는 보관 계좌 문자 금액 원천(R1 · R2). */
  remainingWon?: number;
};

type Spoken = { balance?: number; noMoney?: true };

/**
 * ⭐ 2026-12-04 브라우저 E2E D1 · D2 — 아직 flush 전(턴 끝 전)인 참가자 발화를 대사 끝에 붙인다.
 * 재현: 참가자가 "잔액은 200원밖에 없어요" · "남은 건 500만 원 정도예요"라고 말한 바로 그 초에 모델 도구가 문자를 부르면 그 발화는 아직
 * Live 버퍼에만 있어(턴 끝 flush 전) 말한 잔액 · 남은 예금 계산이 앞 답(2천만)으로 나갔다(B5 요청 본문 `custodyRemainingWon: 20000000`).
 * 빈 버퍼 = 대사 그대로.
 */
export function withPendingUserTurn<T extends { role: "scammer" | "user"; text: string }>(turns: readonly T[], pending: string | undefined): Array<T | { role: "user"; text: string }> {
  const text = pending?.trim();
  return text ? [...turns, { role: "user" as const, text }] : [...turns];
}

/** 판정표 R. `before` · `after` = 마지막 출금 화면 제출 전 · 뒤 대사의 말한 값 · `withdrawnMain` = 이 세션에서 주 계좌로 나간 합계(`withdrawnFrom`). */
// 2026-12-10 사용자 결정(운영 4판 q7cn — 고른 1,200만을 다 예약한 뒤 보관 이체 화면 출금 가능 0 · 문자 320만) — 화면에서 고른 잔액(판정표 PK3)도 출금 전 잔액 원천(말한 값 뒤 · PK4).
export function custodySplit(input: { before: Spoken; after: Spoken; cardBalance?: number; pickedBalance?: number; withdrawnMain: number }): CustodySplit | undefined {
  const { before, after, cardBalance, pickedBalance, withdrawnMain } = input;
  if (withdrawnMain <= 0) return undefined; // R3
  const base = cardBalance ?? before.balance ?? (before.noMoney ? 0 : undefined) ?? pickedBalance;
  const said = after.balance ?? (after.noMoney ? 0 : undefined);
  // ⭐ 2026-12-12 D3 R1′(사용자 결정 "권고대로") — 출금 뒤 답이 이미 예약 · 구매한 금액이나 출금 전 잔액과 같으면 같은 돈을 다시 말한 것 → 차감분을 뺀다.
  const restated = said !== undefined && said > 0 && (said === withdrawnMain || said === base);
  const other = restated ? Math.max(0, said - withdrawnMain) : said;
  if (other !== undefined) return { ...(base !== undefined ? { base } : {}), other, remainingWon: other }; // R1
  if (base !== undefined) return { base, remainingWon: Math.max(0, base - withdrawnMain) }; // R2
  return undefined; // R3
}
