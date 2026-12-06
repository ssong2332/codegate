// ⭐ 2026-11-09 사용자 결정 BL3 "카드 잔액 있을 때만 맞춤" — 시작 전 카드 '통장 잔액'이 있으면 **잔액을 옮기라는** 문자 · 이체 화면 · 말로 하는
// 요구액을 그 잔액에 맞춘다(순수 함수 — Firestore · LLM import 0). 카드 잔액이 없으면 입력 그대로(카탈로그 · `fv-akj5` · `fv-6s5p` 바이트 무변경).
//
// 판정표 BL3(앞 행이 먼저).
// | # | If | Then |
// |---|---|---|
// | F1 | 카드 잔액 없음(행 0 · 형식 밖) | 종전 금액 그대로 |
// | F2 | 잔액형 금액(아래 `BALANCE_FIT_SOURCE_AMOUNTS` — 내 돈을 보호 · 안전 · 이관 계좌로 옮기라는 금액) ∧ 잔액 ≤ 1회 이체 한도 1,000만 원 | 맞춘 금액 = 잔액 전부 |
// | F3 | 잔액형 금액 ∧ 잔액 > 1,000만 원 | 맞춘 금액 = 1,000만 원(1회 한도 — 이체 화면 W2와 같은 값 · 넘기면 화면이 막는다) |
// | F4 | 고정형 금액(수수료 7.8만 · 9.9만 · 대환 상환 185만 · 대출금 보관(입금된 대출금) · 협박형 300만 · 50만) | 종전 그대로(잔액과 무관한 값) |
// | F5 | 반올림 | 없음 — 카드 잔액은 만 원 단위(클라 K3 · 서버 BL)라 맞춘 금액도 만 원 단위다 |
// 적용 지점(같은 함수 · 두 벌 금지): 문자 본문 '금액:' 줄 + 문서 `transferAmount`(`inCallSms/buildDoc.ts`) · 사기범 프롬프트 속 같은 금액 표기
// (`roleplay/promptAssembly.ts` 조립 끝 — 수법 · 단계 문면의 "980만 원" 등). 리포트 '적은 금액 비교'(N1)와 이체 W3는 이 두 원천을 읽으므로 따라온다.
// 잔액형 표(카탈로그 문자 · 금액) — 새 잔액형 문자를 넣으면 여기에도 넣는다(`personaCardAccount.test.ts` BF 행이 카탈로그와 대조한다):
// | smsId | 종전 금액 |
// |---|---|
// | bank-protect-account(은행 사칭 보호계좌) | 4,120,000원 |
// | institution-asset-safe-account · card-safe-account(안전계좌) | 9,800,000원 |
// | card-relief-account(피해금 이관) | 2,340,000원 |
// | courier-safe-account(국가 안전계좌) | 7,600,000원 |
// | asset-deposit-account(약식 처리 공탁금 · fv-p3jx) | 5,000,000원 — ⭐ C4(2026-12-03 사용자 결정 "500만 잔액형 편입") |
// | institution · asset · loan-remaining-safe-account(남은 예금 보관 — C6 '담당 직원' 후속 통화) | 3,200,000원 — ⭐ C6(2026-12-03 사용자 결정 (가) · 가족 합의금 300만 고정형과 겹치지 않게 320만) |
import { personaBalanceText, personaBalanceWon } from "../scenarios/personaCardCatalog";
import type { PersonaCardItem } from "../shared/types";
import { spokenWon } from "../scenarios/smsAmount";
import { effectiveParticipantFacts, isMinorAgeBand, type ParticipantFacts } from "../callLegs/participantFacts";

// ⭐ 2026-11-23 사용자 결정 2b(*"참가자가 말한 잔액에 맞춰 요구액과 문자 금액을 바꾼다"*) — 판정표 BL3′(맞춤 잔액의 원천 · 앞 행이 먼저).
// | # | If | Then |
// |---|---|---|
// | B1 | 카드 잔액 있음 | 카드 잔액(종전 BL3 — 프롬프트 · 문자 둘 다) |
// | B2 | B1 아님 ∧ 문자 발송 요청에 말한 잔액(`spokenBalanceWon` — 화면 판정표 S4 ~ S9 · S14 · 정수 1만 ~ 10억 원 · 만 원 단위 내림) | 말한 잔액 → 위 F2 · F3으로 **문자**(본문 '금액:' 줄 · `transferAmount`) 금액만 맞춘다 |
// | B3 | B2로 문자 금액이 바뀜 | 도착 지시 끝에 새 금액 1줄(`spokenFitAnnounceLine` — 실시간 시스템 프롬프트는 통화 중에 바꿀 수 없어 단계 문면의 옛 금액을 이 줄이 덮는다) |
// | B4 | 둘 다 없음 · 말한 값이 범위 밖 · '돈 없다'(화면 Z3 — 클라가 싣지 않는다) | 종전 금액 그대로(화면은 판정표 Z3 · Z4로 잔액 부족) |
// | B5 | 고정형 금액(F4) | 종전 그대로 |
// ⚠️ 시스템 프롬프트(`fitPromptAmounts`)는 B1만 — 말한 잔액은 세션 시작 뒤에 생기므로 문자 도착 지시(B3)로만 알린다(바이트 고정 변형 해시 무변경).

/** B2 — 요청의 말한 잔액(원). 정수 · 1만 ~ 10억 원 밖 = undefined · 만 원 단위로 내린다. */
export function spokenBalanceWonFrom(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 10_000 || raw > 1_000_000_000) return undefined;
  return Math.floor(raw / 10_000) * 10_000;
}

// ⭐ 2026-12-03 C6 판정표 R(사용자 결정 (가) "남은 예금을 다시 물음") — 현금 · 금을 맡긴 뒤 후속 통화의 보관 계좌 문자 금액. 클라가 계산해 싣는다(`src/lib/bankapp/custodyRemaining.ts`).
// | # | If | Then |
// |---|---|---|
// | R1 | 통화 1 출금 뒤 참가자가 잔액을 말함 | 그 답(= '적금' 계좌) |
// | R2 | 출금 뒤 답 없음 · 원래 잔액(카드 → 말한 값) 앎 | 원래 잔액 − 통화 1 차감분 |
// | R3 | 그 밖 | 칸 없음(종전) |
// 서버: 보관 계좌 문자에만 쓴다 — 카드 · 말한 잔액보다 먼저(R이 그 둘을 이미 반영했다). 100만 원 미만 = 문자 건너뛰고 포기(LB4′와 같은 지시 · `inCallSms/index.ts`).
/** R — 검증(정수 · 0 ~ 10억 원 · 만 원 단위 내림). 0 허용 = 남은 돈 없음(포기). */
export function custodyRemainingWonFrom(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0 || raw > 1_000_000_000) return undefined;
  return Math.floor(raw / 10_000) * 10_000;
}

// ⭐ 2026-12-06 P3a(참가자 상황 반영 설계 D5 · 판정표 PB1) — 청소년(`M1` · `M2`) 요구 금액. 원천 = 카드 잔액 → 말한 잔액(B1 · B2와 같은 순서) 가운데 **소액 상한 이내**,
// 둘 다 없으면 기본 소액(설계 5-2 금액 범위 10만 ~ 50만 원 — 용돈 · 세뱃돈 규모 · 근거 추정). 잔액형 문자(`BALANCE_FIT_SOURCE_AMOUNTS`) 금액만 이 값으로 맞춘다(`fitSmsBodyAmount`).
export const MINOR_DEMAND_CAP_WON = 500_000;
export const MINOR_DEFAULT_DEMAND_WON = 300_000;
/** `balanceWon` = 카드 잔액 ?? 말한 잔액(없으면 undefined). 만 원 단위 · 1만 원 이상은 호출부가 보장(말한 잔액 검증 · PB0). */
export function minorDemandWon(balanceWon: number | undefined): number {
  return balanceWon === undefined ? MINOR_DEFAULT_DEMAND_WON : Math.min(balanceWon, MINOR_DEMAND_CAP_WON);
}
/** 이 세션이 청소년 상황값(카드 나이대 → 앞 통화 대사 · `participantFacts.ts`)이면 문자에 쓸 소액 요구 금액, 아니면 undefined(종전). */
export function sessionMinorDemandWon(
  session: { flowVariantId?: string; personaCard?: { items?: readonly Pick<PersonaCardItem, "key" | "value">[] }; relay?: { participantFacts?: ParticipantFacts } },
  spokenBalanceWon: number | undefined,
): number | undefined {
  return isMinorAgeBand(effectiveParticipantFacts(session)?.ageBand) ? minorDemandWon(cardBalanceWonFrom(session.personaCard?.items) ?? spokenBalanceWon) : undefined;
}
/** 청소년 문자 금액을 알리는 도착 지시 1줄(B3와 같은 방식 — 실시간 프롬프트는 통화 중 바꿀 수 없다). */
export function minorFitAnnounceLine(demandWon: number): string {
  return `(문자에 적힌 금액은 소액인 ${personaBalanceText(demandWon)}이다. 이제부터 금액은 이것만 말하라.)`;
}

/** B3 — 말한 잔액으로 바뀐 문자 금액을 알리는 1줄. */
export function spokenFitAnnounceLine(balanceWon: number): string {
  return `(문자에 적힌 금액은 상대가 말한 잔액에 맞춘 ${personaBalanceText(fittedDemandWon(balanceWon))}이다. 앞서 다른 금액을 말했더라도 이제부터 금액은 이것만 말하라.)`;
}

export const BALANCE_FIT_SOURCE_AMOUNTS: readonly number[] = [4_120_000, 9_800_000, 2_340_000, 7_600_000, 5_000_000, 3_200_000];
/** 1회 이체 한도(클라 `amountInput.ts` · 판정표 W2와 같은 값). */
export const TRANSFER_LIMIT_PER_ONCE = 10_000_000;

/** 카드 잔액(원) — 행 없음 · 형식 밖 = undefined(F1). */
export function cardBalanceWonFrom(items: readonly Pick<PersonaCardItem, "key" | "value">[] | undefined): number | undefined {
  const value = items?.find((item) => item.key === "balance")?.value;
  return value === undefined ? undefined : personaBalanceWon(value);
}

/** F2 · F3 — 맞춘 금액(원). */
export function fittedDemandWon(balanceWon: number): number {
  return Math.min(balanceWon, TRANSFER_LIMIT_PER_ONCE);
}

const comma = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/** "9,800,000원" 꼴. */
const wonText = (won: number) => `${comma(won)}원`;
/** "980만 원" 꼴(만 원 단위 금액만 — 잔액형 표 전부 만 원 단위). */
const manwonText = (won: number) => personaBalanceText(won);

/** 문자 본문의 '금액:' 줄이 잔액형 금액이면 맞춘 금액으로(F1 · F4 = 그대로). */
export function fitSmsBodyAmount(body: string, balanceWon: number | undefined): string {
  if (balanceWon === undefined) return body;
  const to = fittedDemandWon(balanceWon);
  return body.replace(/^금액: ([\d,]+)원$/m, (line, digits: string) =>
    BALANCE_FIT_SOURCE_AMOUNTS.includes(Number(digits.replace(/,/g, ""))) ? `금액: ${wonText(to)}` : line,
  );
}

// ⭐ W6+b(2026-11-29 · docs/research/challenge-customization-2026-11-27.md 판정표 K · C) — 세션 요구액 K1(챌린지 맞춤 `demandWon`). 원천 우선순위:
// | # | If | Then |
// |---|---|---|
// | K1 | 챌린지 ∧ `challengeCustom.demandWon` 있음 | 그 값. 프롬프트(아래 `fitDemandPromptAmounts`) · 문자(`fitSmsBodyToDemand`) · 화면(문자 `transferAmount`)이 모두 이 값 |
// | K2 | 카드 잔액 있음 | 종전 BL3(B1) |
// | K3 | 말한 잔액(B2) | 종전 — 단 K1이 있으면 문자 금액을 바꾸지 않는다(B3 안내 줄도 없음 · C5) |
// | K4 | 그 밖 | 카탈로그 금액(종전 · 바이트 무변경) |
// C2 — K1 대상 시나리오(가족 사고 · 손주 · 납치)의 조립 결과에는 수수료류 고정 금액이 없으므로 원화 금액 표기를 **모두** 요구액으로 바꾼다(숫자 · 콤마 · 한글 수).
const DEMAND_MANWON = /(?<![\d,])(\d+)만\s?원/g;
const DEMAND_COMMA_WON = /(?<![\d,])(\d{1,3}(?:,\d{3})+)원/g;
const KOREAN_NUMERAL = "일이삼사오육칠팔구십백천";

/** 판정표 K1 — 프롬프트 속 원화 금액 표기를 전부 요구액으로(부재 = 입력 그대로). */
export function fitDemandPromptAmounts(text: string, demandWon: number | undefined): string {
  if (demandWon === undefined) return text;
  const found = new Set<number>();
  for (const m of text.matchAll(DEMAND_MANWON)) found.add(Number(m[1]) * 10_000);
  for (const m of text.matchAll(DEMAND_COMMA_WON)) found.add(Number(m[1].replace(/,/g, "")));
  let out = text.replace(DEMAND_MANWON, manwonText(demandWon)).replace(DEMAND_COMMA_WON, wonText(demandWon));
  // 한글 수 표기(W1 요구 금액 줄의 "삼백만 원")는 숫자 표기로 찾은 금액만 · 한 번에(긴 것 먼저 · 다시 바꾸지 않는다).
  const spoken = [...found].flatMap((won) => (won > 0 && won < 1e8 && won % 1000 === 0 ? [spokenWon(won)] : [])).sort((a, b) => b.length - a.length);
  if (spoken.length > 0) {
    const pattern = new RegExp(`(?<![${KOREAN_NUMERAL}])(?:${spoken.join("|")})`, "g");
    out = out.replace(pattern, spokenWon(demandWon));
  }
  return out;
}

/** 판정표 K1 · C3 — 문자 본문 '금액:' 줄을 요구액으로(부재 = 입력 그대로). `transferAmount`는 본문에서 뽑으므로 같은 값이 된다. */
export function fitSmsBodyToDemand(body: string, demandWon: number | undefined): string {
  if (demandWon === undefined) return body;
  return body.replace(/^금액: [\d,]+원$/m, `금액: ${wonText(demandWon)}`);
}

/** 프롬프트 속 잔액형 금액 표기("980만 원" · "9,800,000원")를 맞춘 금액으로(F1 = 그대로). */
export function fitPromptAmounts(text: string, balanceWon: number | undefined): string {
  if (balanceWon === undefined) return text;
  const to = fittedDemandWon(balanceWon);
  let out = text;
  for (const from of BALANCE_FIT_SOURCE_AMOUNTS) {
    const manwon = String(from / 10_000);
    out = out.replace(new RegExp(`(?<![\\d,])${manwon}만\\s?원`, "g"), manwonText(to));
    out = out.replace(new RegExp(`(?<![\\d,])${comma(from)}원`, "g"), wonText(to));
  }
  return out;
}
