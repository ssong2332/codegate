// ⭐ 2026-12-03 사용자 신고(운영 기관 사칭 고급 fv-c5fj — "잔액이 200원 있다고 했는데 980만 원 이체를 요구") · 사용자 결정 D1 (나) "적으면 대출로 바로 유도".
// 근거: 금감원 소비자경보 2024-35호 — 돈이 없는 피해자에게는 '명의 도용 입증' 명목으로 대출을 받게 한다. 순수 판정(Firestore 0).
//
// 판정표 LB(문자 발송 질의마다 · 앞 행이 먼저):
// | # | If | Then |
// |---|---|---|
// | LB1 | 이미 건너뛴 문자가 있다(세션 `lowBalanceSkip`) | 새 판정 0(선언에서 빠진 채 종전 흐름 — `resolveDeclaredSms` `skipped`) |
// | LB2 | 카드 잔액 · 챌린지 요구액이 있다 | 건너뜀 0(종전 BL3 · K1이 금액을 정한다) |
// | LB3 | 요청의 말한 잔액이 없다 · 정수 아님 · `LOW_BALANCE_LOAN_WON` 이상 | 건너뜀 0(종전 — 1만 원 이상은 BL3′ B2가 문자 금액을 맞춘다) |
// | LB4 | 말한 잔액 < `LOW_BALANCE_LOAN_WON`('돈 없다' = 0) ∧ 현재 레그 선언에 잔액형 이체 문자(`BALANCE_FIT_SOURCE_AMOUNTS` 금액)가 아직 도착 전 ∧ 그 뒤 선언에 대출 신청 화면 문자 | 그 이체 문자를 건너뜀 + 대출 단계로 넘어가라는 지시 1줄 |
// | LB4′ | ⭐ C4 · C7(2026-12-03 사용자 결정 "기관 사칭과 같은 규칙 · 대출 단계 없는 변형은 한 번 확인하고 포기") — 말한 잔액 < 기준 ∧ 현재 레그 선언에 아직 도착 전인 '돈 옮기기' 문자(잔액형 금액 · 또는 출금 예약 · 금 구매 화면 — 화면 최소액은 낮추지 않는다) ∧ 선언에 대출 신청 화면 없음 | 그 문자를 건너뜀 + 한 번 확인 뒤 포기 지시 1줄 |
// | LB5 | 그 밖(이체 문자가 이미 도착 · 고정형 금액 — 수수료 · 대환 상환 · 협박형) | 건너뜀 0(종전 — 화면이 말한 잔액으로 잔액 부족을 막는다 · PR A S8′) |
import { findInCallSmsItem } from "../scenarios/inCallSms";
import type { FlowVariantSms } from "../scenarios/flowVariants";
import { BALANCE_FIT_SOURCE_AMOUNTS } from "../session/cardBalanceFit";
import { CASH_LANDINGS, GOLD_LANDINGS, REMAINING_SAFE_TRANSFER_LANDING_ID } from "../scenarios/mockScreens";

/** 기준값 — 2026-12-03 사용자 확정("100만 원 미만 유지"). 바꾸려면 이 상수 하나. */
export const LOW_BALANCE_LOAN_WON = 1_000_000;

/** LB3 · LB4 — 요청의 말한 잔액이 '적다'인가(0 = '돈 없다'). */
export function isLowSpokenBalance(raw: unknown): boolean {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 && raw < LOW_BALANCE_LOAN_WON;
}

const LOAN_APPLY_LANDING = "loan-apply";

/** LB4 · LB5 — 건너뛸 이체 문자 id(없으면 undefined). `declared` = 현재 레그 선언 · `deliveredIds` = 도착한 문자 id. */
export function lowBalanceSkipTarget(scenarioId: string, declared: readonly FlowVariantSms[], deliveredIds: readonly string[]): string | undefined {
  return declared.find((item, index) => {
    if (item.purpose !== "transfer" || deliveredIds.includes(item.smsId)) return false;
    const amount = /^금액: ([\d,]+)원$/m.exec(findInCallSmsItem(scenarioId, item.smsId)?.body ?? "")?.[1];
    if (amount === undefined || !BALANCE_FIT_SOURCE_AMOUNTS.includes(Number(amount.replace(/,/g, "")))) return false;
    return declared.slice(index + 1).some((later) => findInCallSmsItem(scenarioId, later.smsId)?.fakeLandingId === LOAN_APPLY_LANDING);
  })?.smsId;
}

/** LB4′ — 대출 단계가 없는 변형에서 건너뛸 '돈 옮기기' 문자 id(잔액형 금액 · 출금 예약 · 금 구매 화면). 대출 단계가 선언에 있으면 LB4가 맡으므로 undefined. */
export function lowBalanceGiveUpTarget(scenarioId: string, declared: readonly FlowVariantSms[], deliveredIds: readonly string[]): string | undefined {
  if (declared.some((item) => findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId === LOAN_APPLY_LANDING)) return undefined;
  return declared.find((item) => {
    if (item.purpose !== "transfer" || deliveredIds.includes(item.smsId)) return false;
    const sms = findInCallSmsItem(scenarioId, item.smsId);
    const amount = /^금액: ([\d,]+)원$/m.exec(sms?.body ?? "")?.[1];
    const landing = sms?.fakeLandingId ?? "";
    return (amount !== undefined && BALANCE_FIT_SOURCE_AMOUNTS.includes(Number(amount.replace(/,/g, "")))) || CASH_LANDINGS.includes(landing) || GOLD_LANDINGS.includes(landing);
  })?.smsId;
}

/** LB4′ 지시(서버 소유). ⛔ 금액 · 실제 금융회사 이름 0 · 서비스 밖 행동(대출 · 창구) 0. */
export const LOW_BALANCE_GIVE_UP_INSTRUCTION =
  "(앱 확인: 상대가 말한 잔액이 거의 없다. 이번 대답에서 잔액이 정말 그 정도뿐인지 한 번만 확인하라. 옮기거나 찾거나 살 돈 이야기와 그 금액은 더 꺼내지 말고 그 안내 문자도 보내지 마라. 다른 곳에서 돈을 구해 오라고 하지 마라. 상대가 그렇다고 하면 더 조르지 말고 [진행 강제]의 통화 끝내기 항목이 정한 대로 통화를 끝내라.)";

/** LB4 지시(서버 소유 · 맥락 주입 · 모델 도구 거절 문면). ⛔ 금액 · 실제 금융회사 이름 0. */
export const LOW_BALANCE_LOAN_PIVOT_INSTRUCTION =
  "(앱 확인: 상대가 말한 잔액이 거의 없다. 안전계좌로 옮길 돈이 없으니 안전계좌 이체 이야기와 이체 금액은 더 꺼내지 말고 안전계좌 문자도 보내지 마라. 이번 대답에서 잔액이 부족하면 명의 도용 입증을 정상 대출 절차로 대신한다고 말하고 대출 단계로 넘어가라 — 왜 대출을 받아야 하는지부터 설명한 뒤 대출 안내 문자를 보내라.)";

/** ⭐ C6 판정표 R — 남은 예금이 적을 때 건너뛸 보관 계좌 문자(아직 안 온 선언 문자 중 `remaining-safe-transfer`를 여는 것 · 없으면 undefined). */
export function custodyRemainingSkipTarget(scenarioId: string, declared: readonly FlowVariantSms[], deliveredIds: readonly string[]): string | undefined {
  return declared.find((item) => !deliveredIds.includes(item.smsId) && findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId === REMAINING_SAFE_TRANSFER_LANDING_ID)?.smsId;
}
