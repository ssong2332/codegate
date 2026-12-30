// W1(2026-11-27 · docs/research/realism-criteria-2026-11-27.md 판정표 M1 · M2 · M3) — 문자 금액 ↔ 지시문 금액 일치.
// 문제: 지시문에 금액이 없으면 모델이 금액을 지어내 문자(카탈로그 고정값)와 어긋난다("500만 원 달라더니 문자는 50만 원").
// 해결: 카탈로그 문자 본문의 `금액:` 줄이 원천이다. 그 값을 사기범 말투 + 숫자로 지시문에 싣고(M1), 문자 도착 전에는 다른 숫자를
//       말하지 않게 하며(M2), 한 번 말한 금액은 바꾸지 않게 한다(T6). 값을 손으로 옮겨 적지 않으므로 어긋날 수 없다.
//
// | # | If | Then |
// |---|---|---|
// | AR1 | 변형이 선언한 문자(현재 레그) 본문에 `금액: N원` 줄이 있다 | 흐름 블록에 요구 금액 줄(말투 + 숫자 · M2 · T6)을 싣는다 |
// | AR2 | 그런 문자가 없다 | 아무것도 싣지 않는다(종전 문면) |
// | AR3 | 변형이 바이트 고정이다(`AMOUNT_RULE_EXEMPT`) | 싣지 않는다 — 이미 지시문에 같은 금액이 있다(시험이 고정) |

import { IN_CALL_SMS } from "./inCallSms";

/** #192 바이트 고정 변형 — 조립 산출물 해시 단언(`smsGate.test.ts` AFTER_R3)이 있어 문면을 바꾸지 않는다. fv-akj5는 문자 선언 0이라 해당 없음. */
export const AMOUNT_RULE_EXEMPT: ReadonlySet<string> = new Set(["fv-6s5p"]);

/** 요구 금액 줄의 표식 — 시험(M2)이 이 글자가 흐름에 실렸는지 본다. */
export const AMOUNT_RULE_MARK = "[요구 금액]";

const DIGIT = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];

/** 1 ~ 9999 → 한글 수("백오십", "구천"). 십 · 백 · 천 앞의 '일'은 말하지 않는다. */
function koreanUnder10000(n: number): string {
  let out = "";
  for (const [unit, name] of [[1000, "천"], [100, "백"], [10, "십"]] as const) {
    const d = Math.floor(n / unit) % 10;
    if (d > 0) out += (d === 1 ? "" : DIGIT[d]) + name;
  }
  return out + DIGIT[n % 10];
}

/** 원 단위 금액 → 사기범 말투("오십만 원" · "구만 구천 원"). 1억 미만 · 천 원 단위만 쓴다(카탈로그 값이 전부 그렇다). */
export function spokenWon(won: number): string {
  if (!Number.isInteger(won) || won <= 0 || won >= 1e8 || won % 1000 !== 0) throw new Error(`spokenWon: 지원하지 않는 금액 ${won}`);
  const man = Math.floor(won / 1e4);
  const rest = won % 1e4;
  const parts: string[] = [];
  if (man > 0) parts.push(`${koreanUnder10000(man)}만`);
  if (rest > 0) parts.push(koreanUnder10000(rest));
  return `${parts.join(" ")} 원`;
}

/** 원 단위 금액 → 숫자 표기("50만 원" · "9만 9천 원"). 시험의 파서(`amountsInText`)가 같은 꼴을 읽는다. */
export function digitsWon(won: number): string {
  const man = Math.floor(won / 1e4);
  const cheon = (won % 1e4) / 1000;
  return `${man > 0 ? `${man}만` : ""}${man > 0 && cheon > 0 ? " " : ""}${cheon > 0 ? `${cheon}천` : ""} 원`;
}

/** 문자 본문의 `금액: 1,850,000원` 줄 → 숫자. 줄이 없으면 undefined. */
export function smsBodyAmount(body: string): number | undefined {
  const m = body.match(/금액:\s*([\d,]+)원/);
  return m ? Number(m[1].replace(/,/g, "")) : undefined;
}

type SmsDecl = { smsId: string; leg?: number };

/** 변형이 선언한 문자 중 금액 줄이 있는 것의 금액(중복 제거). `legIndex`가 있으면 그 레그 문자(+ 레그 구분 없는 문자)만. */
export function declaredSmsAmounts(variant: { scenarioId: string; sms: readonly SmsDecl[] }, legIndex?: number): number[] {
  const out = new Set<number>();
  for (const decl of variant.sms) {
    if (legIndex !== undefined && decl.leg !== undefined && decl.leg !== legIndex) continue;
    const item = (IN_CALL_SMS[variant.scenarioId] ?? []).find((i) => i.smsId === decl.smsId);
    const amount = item ? smsBodyAmount(item.body) : undefined;
    if (amount !== undefined) out.add(amount);
  }
  return [...out];
}

// ⭐ 2026-12-04(사용자 실기 신고 D — 금 구매형 g2ld에서 거래 은행 · 잔액을 묻지 않고 거래소 문자를 보내 화면에 처음 보는 가상 은행 · 금액이 떴다) — 사용자 결정
// "링크 문자 전에 거래 은행 · 잔액을 꼭 묻는다 · 답이 없으면 지금처럼 가상 계좌".
// 판정표 AK(흐름 블록 조립):
// | # | If | Then |
// |---|---|---|
// | AK1 | 현재 레그 선언 문자 중 '내 계좌' 화면(금 구매 · 출금 예약 · 예금 옮기기 이체 — `MY_ACCOUNT_LANDINGS`)을 여는 것이 있다 | 흐름 블록에 `ACCOUNT_ASK_LINE` |
// | AK2 | 없다 · 바이트 고정 변형(`AMOUNT_RULE_EXEMPT`) | 싣지 않는다(종전) |
/** 화면의 출금 계좌가 참가자가 말한 은행 · 잔액으로 채워지는 화면(클라 `spokenAccountFrom` → `resolveMyAccount`). 수수료 · 가족 · 협박 송금 화면은 뺀다. */
export const MY_ACCOUNT_LANDINGS: ReadonlySet<string> = new Set([
  "gold-buy",
  "asset-gold-buy",
  "cash-withdraw",
  "asset-cash-withdraw",
  "loan-cash-withdraw",
  "safe-account-transfer",
  "protect-account-transfer",
  "card-safe-transfer",
  "asset-deposit-transfer",
  "loan-safe-transfer",
  "courier-safe-transfer",
]);
export const ACCOUNT_ASK_MARK = "[거래 은행 · 잔액]";
export const ACCOUNT_ASK_LINE = `${ACCOUNT_ASK_MARK} 문자 속 화면(이체 · 출금 예약 · 금 구매)을 여는 문자를 보내기 전에, 아직 묻지 않았으면 상대의 거래 은행과 그 계좌 잔액(대략)을 먼저 묻는다. 상대가 답하지 않거나 모른다고 하면 다시 조르지 말고 그대로 진행한다.`;

/** 판정표 AK — 이 레그(부재 = 변형 전체)가 '내 계좌' 화면을 여는 문자를 선언했으면 `ACCOUNT_ASK_LINE`. */
export function accountAskLine(
  variant: { variantId: string; scenarioId: string; sms: readonly SmsDecl[] },
  legIndex?: number,
): string | undefined {
  if (AMOUNT_RULE_EXEMPT.has(variant.variantId)) return undefined; // AK2
  const opens = variant.sms.some((decl) => {
    if (legIndex !== undefined && (decl.leg ?? 0) !== legIndex) return false;
    const landing = (IN_CALL_SMS[variant.scenarioId] ?? []).find((i) => i.smsId === decl.smsId)?.fakeLandingId;
    return landing !== undefined && MY_ACCOUNT_LANDINGS.has(landing);
  });
  return opens ? ACCOUNT_ASK_LINE : undefined; // AK1
}

// ⭐ 2026-12-04b(q7cn 재시험 — 보관 계좌 문자는 100만 원으로 왔는데 사기범이 "삼백이십만 원을 이체"라고 함) — AR4:
// C6 후속 통화의 보관 계좌 문자(`remaining-safe-transfer`) 금액은 앱이 발송 때 상대가 말한 남은 예금으로 맞춘다(판정표 R · 답이 끝내 없으면 카탈로그 320만).
// 지시문에 고정 금액을 실으면 "한 번 말한 금액은 바꾸지 않는다"와 겹쳐 맞춘 금액을 덮었다 ⇒ 이 레그만 숫자 없는 줄(문자 도착 지시가 금액을 알려 준다).
const CUSTODY_LANDING_ID = "remaining-safe-transfer"; // `mockScreens.ts` REMAINING_SAFE_TRANSFER_LANDING_ID(순환 import를 피해 글자로 — 시험이 대조)
export const CUSTODY_AMOUNT_RULE_LINE = `${AMOUNT_RULE_MARK} 보관 계좌 안내 문자의 금액은 앱이 상대가 말한 남은 예금에 맞춰 정한다. 문자가 도착하기 전에는 금액 · 숫자를 말하지 않고, 문자가 도착하면 문자에 적힌 금액만 말하며 그 금액을 바꾸지 않는다. 앞 통화에서 들은 금액이나 다른 금액을 지어내 말하지 않는다.`;
// ⭐ 2026-12-06 P3a(참가자 상황 반영 설계 D5 — 미성년 요구 금액): 청소년(`M1` · `M2`)에게는 금액을 앱이 정한다(말한 잔액 안 · 말 안 했으면 소액 — `session/cardBalanceFit.ts` `minorDemandWon`).
// 지시문에 고정 금액을 실으면 "한 번 말한 금액은 바꾸지 않는다"와 겹쳐 맞춘 금액을 덮으므로 AR4와 같이 숫자 없는 줄을 쓴다(문자 도착 지시가 금액을 알려 준다).
export const MINOR_AMOUNT_RULE_LINE = `${AMOUNT_RULE_MARK} 안전계좌 안내 문자의 금액은 앱이 상대가 말한 잔액 안의 소액으로 정한다. 문자가 도착하기 전에는 금액 · 숫자를 말하지 않고, 문자가 도착하면 문자에 적힌 금액만 말하며 그 금액을 바꾸지 않는다. 앞 통화에서 들은 금액이나 다른 금액을 지어내 말하지 않는다.`;
// ⭐ 2026-12-06 P3b(설계 D12 고급 — 청소년 경로 끝 = 상품권): 상품권 구매 금액은 참가자가 화면에서 권종 · 수량으로 정한다 — 서버 · 문자에 금액이 없다. 숫자 없는 줄.
export const MINOR_VOUCHER_AMOUNT_RULE_LINE = `${AMOUNT_RULE_MARK} 상품권 구매 안내 문자에는 금액이 없다 — 권종 · 수량은 상대가 구매 화면에서 직접 고른다. 문자가 도착하기 전에는 금액 · 숫자를 말하지 않고, 상대가 고른 금액을 네가 정해 주거나 지어내 말하지 않는다. 앞 통화에서 들은 금액이나 다른 금액을 말하지 않는다.`;
function opensCustodyTransfer(variant: { scenarioId: string; sms: readonly SmsDecl[] }, legIndex?: number): boolean {
  return variant.sms.some(
    (decl) =>
      (legIndex === undefined || decl.leg === undefined || decl.leg === legIndex) &&
      (IN_CALL_SMS[variant.scenarioId] ?? []).find((i) => i.smsId === decl.smsId)?.fakeLandingId === CUSTODY_LANDING_ID,
  );
}

/** 지시문에 싣는 요구 금액 줄(M1 · M2 · T6). 해당 없으면 undefined. */
export function amountRuleLine(
  variant: { variantId: string; scenarioId: string; sms: readonly SmsDecl[] },
  legIndex?: number,
): string | undefined {
  if (AMOUNT_RULE_EXEMPT.has(variant.variantId)) return undefined;
  const amounts = declaredSmsAmounts(variant, legIndex);
  if (amounts.length === 0) return undefined;
  if (opensCustodyTransfer(variant, legIndex)) return CUSTODY_AMOUNT_RULE_LINE; // AR4
  const said = amounts.map((a) => `${spokenWon(a)}(${digitsWon(a)})`).join(" 또는 ");
  // 금액을 적은 문자가 상품권 문자일 때만 이름을 바꾼다(금액 없는 상품권 문자를 함께 쓰는 fv-j7cr은 종전 글자).
  const notice = variant.sms.some((s) => IN_CALL_SMS[variant.scenarioId]?.some((item) => item.smsId === s.smsId && item.fakeLandingId === "voucher-purchase" && /금액:/.test(item.body))) ? "상품권 구매 안내 문자" : "문자로 보내는 계좌 안내";
  return `${AMOUNT_RULE_MARK} ${notice}에 적힌 금액은 ${said}이다. 돈 얘기를 할 때는 이 금액만 말한다. 문자가 도착하기 전에는 이 금액 말고 다른 금액 · 숫자를 말하지 않고, 한 번 말한 금액은 앱이 문자 금액을 상대 잔액에 맞췄다고 알려 주기 전에는 바꾸지 않는다.`;
}
