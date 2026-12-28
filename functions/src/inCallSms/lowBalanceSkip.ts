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
import { MY_ACCOUNT_LANDINGS } from "../scenarios/smsAmount";

/** 기준값 — 2026-12-03 사용자 확정("100만 원 미만 유지"). 바꾸려면 이 상수 하나. */
export const LOW_BALANCE_LOAN_WON = 1_000_000;

/**
 * ⭐ 2026-12-06 P3a 판정표 PB0(참가자 상황 반영 설계) — 청소년(`M1` · `M2`)은 '적음' 기준이 LB3보다 **먼저** 1만 원이다(소액 이체가 본 경로 — 100만 원 미만이어도 이체 문자를 건너뛰지 않는다).
 * 말한 잔액 < 1만 원('돈 없다' = 0) · 통장 없음(PB3)은 이체 문자를 건너뛰고 포기한다(LB4′와 같은 지시 · 대출 단계 없는 변형).
 */
export const MINOR_LOW_BALANCE_WON = 10_000;

/** LB3 · LB4 — 요청의 말한 잔액이 '적다'인가(0 = '돈 없다'). `minor` = PB0 기준(1만 원). */
export function isLowSpokenBalance(raw: unknown, minor = false): boolean {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 && raw < (minor ? MINOR_LOW_BALANCE_WON : LOW_BALANCE_LOAN_WON);
}

/**
 * ⭐ 2026-12-06 P3a — 문자 질의의 '이체 문자 건너뜀' 판정 입구(LB1 뒤). 이 함수가 서면 `lowBalanceSkipTarget` · `lowBalanceGiveUpTarget`을 부른다.
 * | # | If | Then |
 * |---|---|---|
 * | PB3 | 통장 없음(`noAccount` — 앞 통화 대사 사실) ∧ 청소년(`M1` · `M2`) | 건너뜀(카드 · 말한 잔액과 무관 · 사용자 결정 2026-12-06 "미성년만" — 성인 · 모름은 종전) |
 * | LB2 | 카드 잔액 · 챌린지 요구액이 있다 | 건너뜀 0 |
 * | LB3 · PB0 | 말한 잔액 < 기준(성인 100만 원 · 청소년 1만 원) | 건너뜀 |
 */
export function lowBalanceSkipDue(input: { noAccount: boolean; hasFixedDemand: boolean; spokenBalanceWon: unknown; minor: boolean }): boolean {
  return (input.noAccount && input.minor) || (!input.hasFixedDemand && isLowSpokenBalance(input.spokenBalanceWon, input.minor));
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

/**
 * ⭐ 2026-12-04 D4 판정표 CH(브라우저 E2E B10 — 전액 출금 예약 뒤 통화 2 연결 2초 만에 백스톱이 산술값 0을 실어 보관 계좌 문자를 영구히 건너뛰었다).
 * | # | If | Then |
 * |---|---|---|
 * | CH1 | 남은 예금 < 100만 원 ∧ 참가자가 출금 뒤 답함(`custodyAnswered` · 판정표 R1) | 확정 — 건너뜀 기록 + 포기 지시(종전) |
 * | CH2 | < 100만 원 ∧ 답 없음(R2 산술값) ∧ 이 통화 시작 뒤 참가자 발화 < `CUSTODY_ASK_MAX_TURNS` | 보류 — 기록 0 · 백스톱 `waiting` · 모델 도구 = 남은 예금을 먼저 물으라 |
 * | CH3 | < 100만 원 ∧ 답 없음 ∧ 그 발화 ≥ 상한 | 확정(CH1과 같음 — 끝내 답하지 않는 참가자가 막다른 길에 남지 않게) |
 * | CH2′ | ⭐ 2026-12-04b 100만 원 이상 ∧ 답 없음(R2 산술값) ∧ 그 발화 < 상한 | 보류(CH2와 같음 — 답을 듣고 그 금액으로 문자를 맞춘다 · `inCallSms/index.ts`) |
 * | CH4 | 100만 원 이상 ∧ (답함 · 상한 지남) · 값 없음 | 종전(이 표 밖 — 맞춘 금액 · 값 없으면 카탈로그 320만) |
 */
// 실 키 확인 C3(2026-12-04 · fv-q7cn) — 사기범이 인사 · 본인 확인 · 다른 질문 뒤 통화 시작 뒤 4번째 발화에서 남은 예금을 물었다. 상한 3이면 그 답 바로 앞에서 확정돼
// 답(500만)을 버렸다 → 6(답 뒤 여유 2발화).
export const CUSTODY_ASK_MAX_TURNS = 6;

export function custodyLowAction(answered: boolean, turnsSinceLegStart: number): "skip" | "hold" {
  return answered || !(turnsSinceLegStart < CUSTODY_ASK_MAX_TURNS) ? "skip" : "hold";
}

/** CH2 모델 도구 거절 문면(서버 소유). ⛔ 금액 · 실제 금융회사 이름 0 · 서비스 밖 행동 0. */
export const CUSTODY_ASK_FIRST_INSTRUCTION =
  "(보관 계좌 안내 문자는 아직 보낼 수 없다. 문자를 보냈다고 말하지 말고, 먼저 상대에게 다른 계좌나 적금에 남은 예금이 얼마인지 한 번만 묻고 답을 들어라.)";

/** ⭐ C6 판정표 R — 남은 예금이 적을 때 건너뛸 보관 계좌 문자(아직 안 온 선언 문자 중 `remaining-safe-transfer`를 여는 것 · 없으면 undefined). */
export function custodyRemainingSkipTarget(scenarioId: string, declared: readonly FlowVariantSms[], deliveredIds: readonly string[]): string | undefined {
  return declared.find((item) => !deliveredIds.includes(item.smsId) && findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId === REMAINING_SAFE_TRANSFER_LANDING_ID)?.smsId;
}

/**
 * ⭐ 2026-12-04b 판정표 AK3(연쇄 기관 사칭 fv-j7cr 실기 신고 — 은행 · 잔액 답 없이 980만 원 안전계좌 문자가 나감 · #687 D 지시 줄 `ACCOUNT_ASK_LINE`은 실려 있었다).
 * 지시 줄만으로는 모델이 묻지 않았다 ⇒ '내 계좌' 화면(`MY_ACCOUNT_LANDINGS`)을 여는 다음 필수 문자는 말한 잔액이 올 때까지 잠깐 보류한다.
 * | # | If | Then |
 * |---|---|---|
 * | AK3-1 | 말한 잔액 · 카드 잔액 · 챌린지 요구액이 있다 · 바이트 고정 변형 | 보류 0(종전) |
 * | AK3-2 | 다음 필수 문자가 '내 계좌' 화면을 연다 ∧ 세션 누적 발화(`declared` 하한과 같은 단위 — 다통화는 레그 시작 오프셋이 이미 더해져 있다) < 그 문자의 명시 하한(없으면 하한) + `ACCOUNT_ASK_EXTRA_TURNS` | 보류 — 백스톱 `waiting` · 모델 도구 = 은행 · 잔액을 먼저 물으라 |
 * | AK3-4 | 모델 도구가 그 문자가 아닌 다른 미도착 선언 문자를 콕 집어 요청했다(2026-12-25 실통화 fv-d6rg — 인증번호 문자까지 막혀 안 온 문자를 보냈다고 말함) | 보류 0 — "보냈다" 주장 백스톱이 선택 문자 하나만 가리킬 때도 같다(`claimedOptionalPurpose` · 2026-12-28 가짜 통화 n02) |
 * | AK3-5 | '내 계좌' 화면 문자가 이 세션에 이미 한 번 왔다(2026-12-25 실통화 fv-c5fj — 첫 통화에서 답이 없자 세 번째 통화의 대출금 문자까지 또 막아, 안 온 문자를 보냈다고 말하고 잔액을 세 번 물음) | 보류 0 |
 * | AK3-3 | 그 밖(상한 지남 — 답하지 않는 참가자도 막다른 길 0 · 사용자 결정 "답이 없으면 지금처럼 가상 계좌") | 종전 |
 */
export const ACCOUNT_ASK_EXTRA_TURNS = 3;
export const ACCOUNT_ASK_FIRST_INSTRUCTION =
  "(이 안내 문자는 아직 보낼 수 없다. 문자를 보냈다고 말하지 말고, 먼저 상대의 거래 은행과 그 계좌 잔액(대략)을 한 번만 묻고 답을 들어라. 상대가 답하지 않거나 모른다고 하면 다시 조르지 마라.)";

/** "보냈다" 주장이 가리킨 목적이 하나뿐이고 이 통화의 선택 문자(인증번호)면 그 목적. 그 밖은 undefined(필수 문자를 앞당기지 않는다). */
export function claimedOptionalPurpose(smsClaimed: unknown, purposes: unknown, declared: readonly FlowVariantSms[]): unknown {
  if (smsClaimed !== true || !Array.isArray(purposes) || purposes.length !== 1) return undefined;
  return declared.some((item) => !item.required && item.purpose === purposes[0]) ? purposes[0] : undefined;
}

export function accountAskHoldTarget(
  scenarioId: string,
  declared: readonly FlowVariantSms[],
  deliveredIds: readonly string[],
  sessionUserTurns: number,
  hasAmount: boolean,
  exempt: boolean,
  requestedPurpose?: unknown,
): string | undefined {
  if (hasAmount || exempt) return undefined; // AK3-1
  const opensMyAccount = (smsId: string) => MY_ACCOUNT_LANDINGS.has(findInCallSmsItem(scenarioId, smsId)?.fakeLandingId ?? "");
  if (deliveredIds.some(opensMyAccount)) return undefined; // AK3-5
  const next = declared.find((item) => item.required && !deliveredIds.includes(item.smsId));
  if (!next) return undefined;
  if (requestedPurpose !== next.purpose && declared.some((item) => item.purpose === requestedPurpose && !deliveredIds.includes(item.smsId))) return undefined; // AK3-4
  if (!opensMyAccount(next.smsId)) return undefined;
  const opensAt = next.explicitNotBeforeUserTurns ?? next.notBeforeUserTurns;
  return sessionUserTurns < opensAt + ACCOUNT_ASK_EXTRA_TURNS ? next.smsId : undefined; // AK3-2 · AK3-3
}
