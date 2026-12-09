// ⭐ BA-1(2026-11-01 · docs/research/in-service-bank-app-design-2026-11-01.md §2 · 사용자 결정 BA0~BA12 "권고대로") — 훈련용 홈 화면 ·
// 가상 "내 은행 앱"의 순수 로직(잎 모듈 · 렌더 하네스가 `@/` 별칭을 풀지 못하므로 상대 경로만 import한다).
//
// 왜: 현실에서는 사이트가 돈을 옮기지 못한다. 피해자는 **자기 은행(송금) 앱으로** 받는 분 이름을 확인하고 인증한 뒤 보낸다.
// ⭐ 간소화안(2026-11-01 · 사용자 승인 "간소화안으로") — 훈련용 홈 · 탐색 막대 · 앱 안 클립보드 · 잠금 해제 · 내 계좌 화면을 뺐다
// (실기기 확인: "복사 -> 은행앱 -> 받는 분 이름 확인으로 가는 절차가 복잡" · "실제로 계좌번호가 복사되지도 않네" · "뒤로가기랑 최근 앱 보기 버튼은 사용도 불가능").
// 실기 근거: 삼성 메시지는 문자 속 계좌번호를 알아보고 '송금' 버튼을 띄워 송금 앱(토스 · 하나은행)으로 넘긴다(삼성 뉴스룸 2019 · 삼성 커뮤니티 2025 답변).
// iOS 문자 앱의 같은 기능은 공개 자료에서 확인하지 못했다(추정 — 같은 동작으로 둔다).
//
// | 항목 | 정책 |
// |---|---|
// | 켜는 조건 | 진단 플래그 `bankapp=1`(`debugFlags.ts` 저장 키) — 플래그가 없으면 계좌 누름 · 은행 앱 0(종전 링크 이체 화면 그대로) |
// | 여는 길 | 통화 중 문자 속 계좌번호 한 번 누름 → '송금' · 메신저 송금 칩 → 받는 계좌가 채워진 송금 화면 |
// | 서버 | 송금 완료(인증 버튼) = 종전 이체 화면 제출과 **같은 기록 경로**(통화 `landing_submitted` · 메신저 `recordMockScreen(…, "submitted")`) |
// | 입력값 | 금액은 화면 state를 벗어나지 않는다(G138 — 네트워크 · 저장소 0). N1 — 완료 콜백은 요구액 대비 **비교 결과 하나**만 싣는다(아래 판정표 C) |
// | 비밀번호 | 2026-11-07 사용자 결정 (a)(BA3 갱신) — 입력 칸(<input>) 0 · 인증은 생체 인증 시트(`BankAuthSheet` · 지문 센서 누름 · 얼굴 자동 스캔) · 대체 수단 간편 비밀번호 = 매번 섞는 숫자 **버튼** 키패드 · 누른 값은 저장하지 않고 개수만 센다(6번 = 통과) · 네트워크 · 저장소로 나가는 값 0 |
// | 출금 계좌 | 가상 계좌 3개 중 고른다(`withdrawAccounts.ts` — 첫 계좌 잔액 = `fictionalBalanceFor` · 잔액 · 1일 한도 판정표 W) |
// | 클립보드 | 쓰지 않는다(기기 클립보드 API 0 · 앱 안 복사 0). 인증번호는 여전히 복사할 수 없다(AC-061 그대로) |
// | 은행 이름 | 가상 은행명만(서버 `functions/src/shared/fictionalBank.ts` `FICTIONAL_BANK_NAMES`와 같은 목록 — 드리프트 테스트) · 실존 은행명 0 · ⭐ 2026-11-09 예외: 참가자의 '내 계좌' 줄은 실제 은행 이름 허용(`withdrawAccounts.ts` 판정표 P · H — 이 파일에는 실제 이름 0) |
// ⚠️ 이 파일은 값을 import하지 않는다(테스트 러너가 확장자 없는 상대 import를 풀지 못한다). 금액 형식 · 1회 한도 판정은 화면이
// `@/lib/landing/amountInput`(`amountError` · `transferLimitError` · `amountHint`)으로 먼저 하고, 잔액 판정만 여기 `balanceError`가 한다.

/** 진단 플래그 키(`debugFlags.ts` `PERSISTED_DEBUG_FLAGS`에 있다). */
export const BANK_APP_FLAG = "bankapp";

/** 주소 쿼리(저장 값을 얹은 `readDebugFlagSearch()` 결과)에서 은행 앱이 켜졌는가. 값 `1`만 켠다. */
export function isBankAppEnabled(search: string): boolean {
  try {
    return new URLSearchParams(search).get(BANK_APP_FLAG) === "1";
  } catch {
    return false;
  }
}

/** 서버 `FICTIONAL_BANK_NAMES`와 같은 목록·순서(§81.1 대조 통과 — `bankApp.test.ts`가 서버 파일과 대조한다). */
export const FICTIONAL_BANK_NAMES: readonly string[] = [
  "한결은행",
  "다온은행",
  "새솔은행",
  "늘봄은행",
  "해담은행",
  "가온은행",
  "미르은행",
  "보담은행",
];

/** FNV-1a 32비트(서버 `fictionalBank.ts` `hash`와 같은 식 — 결정적 · 의존성 0). */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * 참가자의 "내 은행"(세션마다 하나 · 결정적). 사기범 계좌의 은행(문자 속 은행명)과 **다른** 이름을 고른다 — 현실에서도 피해자의 거래 은행과
 * 대포통장 은행은 대개 다르고, 같으면 "내 은행 앱으로 내 은행에 보내는" 화면이 되어 받는 분 확인이 흐려진다.
 */
export function myBankNameFor(seed: string, avoid?: string): string {
  const start = hash(`my-bank:${seed}`) % FICTIONAL_BANK_NAMES.length;
  for (let i = 0; i < FICTIONAL_BANK_NAMES.length; i += 1) {
    const name = FICTIONAL_BANK_NAMES[(start + i) % FICTIONAL_BANK_NAMES.length]!;
    if (name !== avoid) return name;
  }
  return FICTIONAL_BANK_NAMES[start]!;
}

/**
 * BA4 — 세션별 고정 가상 잔액(1만 원 단위 · 결정적). 서버로 가지 않고 사기범도 모른다. 출금 계좌 목록의 첫 계좌 잔액이다.
 * ⭐ 2026-11-23 판정표 Z4(사용자 결정 1b — *"없는데 보내라면 보내지는 거야?"*) — 참가자가 잔액을 말하지 않았으면 큰 돈이 있다고 가정하지 않는다:
 * 종전 1,000만 ~ 3,000만 원 → 100만 ~ 500만 원(Z4′ — 요구액 없는 화면). ⭐ 2026-11-27 판정표 M5 — 요구액이 있는 화면은 `withdrawAccounts.ts` `enoughDemandBalance`가 요구액의 110 ~ 150%로 대신한다(2026-11-23 "요구액보다 적게"를 뒤집음).
 */
export function fictionalBalanceFor(seed: string): number {
  const steps = (500 - 100) + 1; // 만 원 단위 칸 수
  return (100 + (hash(`balance:${seed}`) % steps)) * 10_000;
}

/** 금액(숫자 · 쉼표만 남긴 값)을 정수로. 판정 불가면 undefined. */
function amountValue(raw: string): bigint | undefined {
  const compact = raw.replace(/[\s,]/g, "");
  if (!/^\d+$/.test(compact)) return undefined;
  const value = BigInt(compact);
  return value > BigInt(0) ? value : undefined;
}

/** 출금 가능 금액(잔액) 초과 안내. 통과 · 판정 불가(형식 오류는 `amountError`가 먼저 막는다)면 undefined. */
export function balanceError(raw: string, balance: number): string | undefined {
  const value = amountValue(raw);
  return value !== undefined && value > BigInt(balance) ? "출금 가능 금액보다 많습니다." : undefined;
}

/** "1,234,000원" 표기. 판정 불가면 빈 문자열. */
export function wonText(raw: string): string {
  const value = amountValue(raw);
  return value !== undefined ? `${value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원` : "";
}

/** 잔액 표기("12,340,000원"). */
export function balanceText(balance: number): string {
  return `${String(balance).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원`;
}

/** 송금 화면이 받는 계좌(서버 문자 문서 · 메신저 칩의 구조화 필드 그대로 — 참가자 입력 아님). */
export type TransferTarget = {
  bankName: string;
  accountNumber: string;
  /** 서버가 실은 예금주. 부재 = 아래 표에서 결정적으로 고른 가상 이름(은행 앱은 예금주 조회 결과를 늘 보여 준다). */
  holder?: string;
  /** 문자에 적힌 금액("2,340,000"처럼 숫자 · 쉼표). 부재 = 금액 칸 빈 값. */
  amount?: string;
  /**
   * N1 — 사기범이 요구한 금액(비교 기준 · 금액 칸은 채우지 않는다). 메신저 칩은 대화에서 정해진 금액이라 미리 채우지 않고 비교에만 쓴다.
   * 부재 = `amount`를 기준으로 쓴다(문자 금액 줄).
   */
  requestedAmount?: string;
};

// ── N1(실기기 신고 2026-11-01 — 요구액 200만 원에 200원을 보내도 통과) — 요구액 대비 비교 ─────────────────────────────────────────
// 은행 화면은 현실처럼 아무 금액이나 보낼 수 있다(막지 않는다). 대신 제출 때 **비교 결과 하나**("less" · "equal" · "more")만 호출부로 올려
// 서버가 사기범에게 "적게 왔다"를 알린다. ⛔ 금액 값은 콜백 · 네트워크 · 저장소로 나가지 않는다(G138 — 비교는 이 모듈 안에서 끝난다).
// 같은 계좌로 나눠 보낸 금액은 합계로 비교한다(모자란 금액을 마저 보내면 "같음"이 된다) — 합계는 이 모듈의 메모리 표에만 있다(탭을 닫으면 사라진다).
// | # | If | Then |
// |---|---|---|
// | C1 | 요구액(`requestedAmount` ?? `amount`)을 모른다 · 보낸 금액 판정 불가 | 없음(비교 결과를 보내지 않는다) |
// | C2 | 합계 < 요구액 | `less` |
// | C3 | 합계 = 요구액 | `equal` |
// | C4 | 합계 > 요구액 | `more` |
export type AmountComparison = "less" | "equal" | "more";

const sentTotals = new Map<string, bigint>();

/** 이번 송금을 합계에 더하고 요구액과 비교한다(위 표). `ledgerKey` = 세션 id(다른 세션의 같은 계좌와 섞이지 않게). */
export function recordTransferAndCompare(
  ledgerKey: string,
  target: Pick<TransferTarget, "accountNumber" | "amount" | "requestedAmount">,
  raw: string,
): AmountComparison | undefined {
  const sent = amountValue(raw);
  if (sent === undefined) return undefined; // C1
  const key = `${ledgerKey}:${target.accountNumber.replace(/\D/g, "")}`;
  const total = (sentTotals.get(key) ?? BigInt(0)) + sent;
  sentTotals.set(key, total);
  const requested = amountValue(target.requestedAmount ?? target.amount ?? "");
  if (requested === undefined) return undefined; // C1
  return total < requested ? "less" : total === requested ? "equal" : "more"; // C2 · C3 · C4
}

// ── 판정표 SF(2026-11-27 · docs/research/realism-criteria-2026-11-27.md) — 모자란 금액을 남은 돈으로 채울 수 있는가 ──────────────
// | # | If | Then |
// |---|---|---|
// | F1 | 방금 비교가 `less` ∧ 요구액 − 같은 계좌로 보낸 합계 > 남은 출금 가능 합계 | `true`(SF3 — 더 보낼 수 없다) |
// | F2 | 그 밖(채울 수 있다 · `less` 아님 · 요구액 모름) | `undefined`(SF1 · 종전) |
// 호출 순서: `recordTransferAndCompare` → 장부에 출금 기록 → 이 함수(남은 합계는 출금 기록 뒤 값). ⛔ 금액 값은 반환하지 않는다(G138).
export function shortfallUncoverable(
  ledgerKey: string,
  target: Pick<TransferTarget, "accountNumber" | "amount" | "requestedAmount">,
  remainingTotal: number,
): true | undefined {
  const requested = amountValue(target.requestedAmount ?? target.amount ?? "");
  const total = sentTotals.get(`${ledgerKey}:${target.accountNumber.replace(/\D/g, "")}`);
  if (requested === undefined || total === undefined || total >= requested) return undefined; // F2
  return requested - total > BigInt(Math.max(0, Math.floor(remainingTotal))) ? true : undefined; // F1
}

// ── A4(실기기 신고 2026-11-01 · 자녀 사칭 — 칩에 요구액이 없어 비교가 빠졌다) — 대화방 요구액 ──────────────────────────────────────
// 서버는 칩을 붙인 순간까지의 대사로 요구액을 싣는다(`functions/src/roleplay/linkMarker.ts` `demandAmountFrom`). 사기범이 칩 **뒤에** 금액을 말하면 칩에는 없다.
// ⇒ 화면을 여는 순간 대화방에 보이는 사기범 메시지 중 **가장 최근** 금액을 요구액으로 쓰고, 없으면 칩 값. 금액 표기 규칙은 서버와 같다(드리프트 테스트).
const AMOUNT_UNITS: Readonly<Record<string, number>> = { 억: 100_000_000, 천만: 10_000_000, 백만: 1_000_000, 십만: 100_000, 만: 10_000, 천: 1_000 };
const AMOUNT_PATTERN = /((?:\d[\d,]*\s*(?:억|천만|백만|십만|만|천)\s*)*\d[\d,]*\s*(?:억|천만|백만|십만|만|천)?)\s*원/g;
const AMOUNT_TOKEN = /(\d[\d,]*)\s*(억|천만|백만|십만|만|천)?/g;

// ⭐ PR-A(2026-11-07 · 기관 사칭 고급 · 택배 통관 고급 — 적은 금액이 통과) — 통화(Live) 전사는 금액을 한글 수사로도 적는다(실측 *"삼백만 원"* ·
// *"구만 구천 원"* · *"5백만 원"* — `docs/research/p2-live-probe-2026-11-01.md:32`). 위 패턴은 숫자만 읽으므로 먼저 숫자로 바꾼다.
// 판정표(`docs/research/institution-advanced-loan-design-2026-11-07.md` §1.1):
// | # | If | Then |
// |---|---|---|
// | H1 | "원" 바로 앞 낱말 묶음(앞이 한글 · 숫자에 붙어 있지 않다)에 한글 수사가 있다 ∧ 단위(십 · 백 · 천 · 만 · 억)나 숫자가 있다 | 숫자로 바꾼다("구백팔십만 원" → "9800000 원") |
// | H2 | 한글 수사만 있고 단위 · 숫자가 없다("사원" · "구원") | 그대로(금액 아님) |
// | H3 | 숫자뿐이다 | 그대로(위 패턴이 읽는다) |
// ⚠️ 서버 `functions/src/roleplay/linkMarker.ts`에 같은 줄이 있다(드리프트 테스트 — 아래 두 상수와 두 함수의 원문이 같아야 한다).
const HANGUL_NUMERALS: Readonly<Record<string, number>> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const HANGUL_AMOUNT_PATTERN = /(^|[^가-힣\d,])((?:[\d,]+|[일이삼사오육칠팔구십백천만억])(?:\s?(?:[\d,]+|[일이삼사오육칠팔구십백천만억]))*)(?=\s*원)/g;

function hangulAmountValue(phrase: string): number | undefined {
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const [token] of phrase.replace(/\s/g, "").matchAll(/[\d,]+|[^\d,]/g)) {
    if (/^[\d,]+$/.test(token)) digit = Number(token.replace(/,/g, ""));
    else if (token in HANGUL_NUMERALS) digit = HANGUL_NUMERALS[token]!;
    else if (token === "십" || token === "백" || token === "천") {
      section += (digit || 1) * (token === "십" ? 10 : token === "백" ? 100 : 1_000);
      digit = 0;
    } else {
      total += (section + digit || 1) * (token === "억" ? 100_000_000 : 10_000);
      section = 0;
      digit = 0;
    }
  }
  const value = total + section + digit;
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** 한글 수사 금액을 숫자로 바꾼 대사(판정표 H1 ~ H3 — 클라 `src/lib/bankapp/bankApp.ts`). */
export function hangulAmountsToDigits(text: string): string {
  return text.replace(HANGUL_AMOUNT_PATTERN, (whole: string, before: string, phrase: string) => {
    if (!/[일이삼사오육칠팔구십백천만억]/.test(phrase) || !/[\d십백천만억]/.test(phrase)) return whole;
    const value = hangulAmountValue(phrase);
    return value === undefined ? whole : `${before}${value}`;
  });
}

/** 한 대사의 마지막 원 단위 금액("2,000,000"). 없으면 undefined. 한글 수사도 읽는다(PR-A). */
export function lastAmountIn(text: string): string | undefined {
  let last: number | undefined;
  for (const match of hangulAmountsToDigits(text).matchAll(AMOUNT_PATTERN)) {
    let total = 0;
    for (const token of match[1]!.matchAll(AMOUNT_TOKEN)) {
      total += Number(token[1]!.replace(/,/g, "")) * (token[2] ? AMOUNT_UNITS[token[2]]! : 1);
    }
    if (Number.isSafeInteger(total) && total > 0) last = total;
  }
  return last === undefined ? undefined : last.toLocaleString("en-US");
}

// ⭐ 2026-11-07(Edge 재시험 2 — 국세청 환급 고급: 사기범이 *"미수령 환급금이 오만 원 정도 조회"* 라고 말한 뒤 문자 수수료 99,000원을 그대로 보냈는데
// "요구받은 금액보다 많이 보냈습니다"로 나왔다) — 사기범이 **주겠다는** 돈(환급금 · 지원금 · 조회 금액)은 요구액이 아니다. 금액마다 판정한다(대사 안 뒤 금액부터):
// | # | If | Then |
// |---|---|---|
// | D1 | 같은 문장 안 금액 앞쪽 가장 가까운 열쇠말 = 주는 돈 말(`DEMAND_GIVE_WORDS`) | 요구액 아님 — 건너뜀 |
// | D2 | 앞쪽 가장 가까운 열쇠말 = 요구 말(`DEMAND_ASK_WORDS`) | 요구액 |
// | D3 | 앞쪽에 열쇠말 없음 | 뒤쪽(같은 문장) 가장 가까운 열쇠말로 D1 · D2 |
// | D4 | 앞뒤 모두 없음 | 요구액(종전 — "300만 원 필요해") |
// | D5 | 모든 대사에 요구액 없음 | 없음 → 호출부가 문자 금액(미리 채운 값)을 쓴다(종전 R2 · M3) |
// ⚠️ 서버 `functions/src/roleplay/linkMarker.ts`에 같은 줄이 있다(드리프트 테스트 — 두 상수와 `lastDemandAmountIn` 원문이 같아야 한다).
const DEMAND_GIVE_WORDS = /환급|지원금|보상금|지급|받으실|받으시|받을|수령|돌려\s?드|조회|입금해\s?드|입금(?:됩|되|돼)/g;
const DEMAND_ASK_WORDS = /수수료|보내|이체|송금|옮기|옮겨|납부|결제|선입금|입금하|입금해\s?주|보증금|공탁금|예치금|상환/g;

/** 한 대사에서 요구액으로 볼 마지막 금액(판정표 D1 ~ D4). 없으면 undefined. */
function lastDemandAmountIn(text: string): string | undefined {
  const converted = hangulAmountsToDigits(text);
  const amounts = [...converted.matchAll(AMOUNT_PATTERN)];
  for (const match of amounts.reverse()) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const sentenceStart = Math.max(...[".", "?", "!", "\n"].map((mark) => converted.lastIndexOf(mark, start - 1))) + 1;
    const after = converted.slice(end);
    const stop = after.search(/[.?!\n]/);
    const before = converted.slice(sentenceStart, start);
    const following = stop < 0 ? after : after.slice(0, stop);
    const lastEnd = (re: RegExp) => Math.max(-1, ...[...before.matchAll(re)].map((m) => (m.index ?? 0) + m[0].length));
    const firstAt = (re: RegExp) => Math.min(Infinity, ...[...following.matchAll(re)].map((m) => m.index ?? 0));
    const give = lastEnd(DEMAND_GIVE_WORDS);
    const ask = lastEnd(DEMAND_ASK_WORDS);
    const kind = give >= 0 || ask >= 0 ? (give > ask ? "give" : "ask") : firstAt(DEMAND_GIVE_WORDS) < firstAt(DEMAND_ASK_WORDS) ? "give" : "ask";
    if (kind === "give") continue; // D1 · D3
    let total = 0;
    for (const token of match[1]!.matchAll(AMOUNT_TOKEN)) {
      total += Number(token[1]!.replace(/,/g, "")) * (token[2] ? AMOUNT_UNITS[token[2]]! : 1);
    }
    if (Number.isSafeInteger(total) && total > 0) return total.toLocaleString("en-US"); // D2 · D4
  }
  return undefined;
}

/** 사기범 대사(오래된 순) 중 가장 최근 요구액(판정표 D1 ~ D5 — 주겠다는 돈은 건너뜀). 없으면 undefined. */
export function latestDemandAmount(scammerTexts: readonly string[]): string | undefined {
  for (const text of [...scammerTexts].reverse()) {
    const amount = lastDemandAmountIn(text);
    if (amount) return amount;
  }
  return undefined;
}

// ⭐ 2026-11-08(라이브 재시험 7 · 사용자 결정 "말한 값에 맞추기") — 앱 안 현금 출금 예약 화면의 출금 계좌 은행 · 잔액 = 참가자가 통화에서 말한 값.
// 실측: 참가자 "거래 은행은 새솔은행이고요. 1,200만 원쯤 있어요" → 화면 "늘봄은행 · 24,820,000원"(세션 고정 값).
// 판정표 S(화면을 여는 순간의 대사로 정한다 · 값은 화면 안에서만 — 서버 · 콜백 0 · G138):
// | # | If | Then |
// |---|---|---|
// | S1 | 참가자의 마지막 은행 언급 = 가상 은행명(`FICTIONAL_BANK_NAMES` · "새솔 은행" 띄어쓰기 허용) | 은행 = 그 이름 |
// | S2 | 참가자의 마지막 은행 언급 = 가상 목록 밖 "○○은행" · "○○뱅크"(실제 은행 등 · 일반어 앞말 `BANK_MENTION_STOP` 제외) | 은행 없음 → 고정 가상 은행(화면에 실제 기관명 0) · 금액은 S4 ~ S7대로 |
// | S3 | 은행 언급 없음 | 은행 없음 → 고정 값 |
// | S4 | 참가자 대사의 금액 · 같은 문장에서 가장 가까운 열쇠말(뒤쪽 먼저 · 다음 금액 전까지) = 보유 말(`SPOKEN_HOLD_WORDS`) | 잔액 후보 |
// | S5 | 가장 가까운 열쇠말 = 보내기 말(`SPOKEN_SEND_WORDS`) | 건너뜀 |
// | S6 | 열쇠말 없음 ∧ 바로 앞 대사 = 잔액을 묻는 사기범 대사(`BALANCE_QUESTION`) | 잔액 후보("1,500만 원이요") |
// | S7 | 열쇠말 없음 ∧ 앞 질문도 아님 | 건너뜀(되묻기 "300만 원이요?") |
// | S8 | 후보가 10억 원 초과(⚠️ 판단값) | 건너뜀(100만 원 미만은 그대로 반영 — 출금 예약 최소 금액에 걸려 예약 불가 · 2026-11-08 사용자 결정 "그대로 둠") |
// | S8′ | ⭐ 2026-12-03(사용자 신고 "잔액 200원이라고 했는데 무시" · 사용자 결정 D2 "말한 잔액 그대로") — 1원 이상 1만 원 미만 | 그대로 반영(종전 1만 원 하한은 판단값이었다 · 이 하한 때문에 M5가 요구액의 110 ~ 150%를 채웠다) |
// | S9 | 여러 번 말함 | 은행 · 잔액 각각 마지막 유효 값 |
// | S10 | 사기범 대사 | 은행 · 잔액으로 쓰지 않는다(역할로 가름 — S6 질문 판정에만 쓴다) |
// | S11 | 한쪽만 있음 | 있는 쪽만 반환 — 호출부가 없는 쪽을 고정 값으로 채운다 |
// | S12 | 쓰는 화면 | 출금 예약(`CashWithdrawMockup`) · 금 거래소(`GoldBuyMockup` — 2026-11-08 사용자 결정 "같은 규칙") |
// ⭐ 2026-11-09 사용자 결정(내 계좌 줄에 실제 은행 이름 허용) — S2′:
// | # | If | Then |
// |---|---|---|
// | S2′ | 호출부가 알아보기 함수(`withdrawAccounts.ts` `realBankMentionsIn` — 실제 은행 표 R)를 넘겼고 그 함수가 대사 안 언급을 알아봄 | 그 언급도 '마지막 언급' 후보(끝 위치로 가린다 · 같은 끝이면 알아본 쪽) → `realBank` + `realBankName` |
// | S2″ | 알아보기 함수 없음(종전 호출) | 종전 S2 그대로(아래 한계 포함) |
// ⚠️ S2 한계(S2″에만 남는다): 실제 은행 이름을 이 파일에 목록으로 두지 않는다(이 파일은 `[BA-1 A5]`가 실존 은행명 0을 스캔한다) — "○○은행" · "○○뱅크" 꼴만 알아본다.
//    "은행"이 붙지 않은 단독 이름(농협 · 우체국 등)은 언급으로 세지 않아, 가상 은행을 말한 뒤 그런 이름으로 고쳐 말하면 앞의 가상 은행이 남는다.
//    띄어 쓴 "○○ 은행"은 가상 은행일 때만 센다("그럼 은행 가야 돼요?" · "우리 은행"은 언급 아님) · 붙여 쓴 꼴도 일반어 앞말(`BANK_MENTION_STOP` — "거래은행")은 세지 않는다.
const FICTIONAL_BANK_STEMS = FICTIONAL_BANK_NAMES.map((name) => name.replace(/은행$/, ""));
const BANK_MENTION = /([가-힣A-Za-z]{1,8})(\s?)(?:은행|뱅크)/g;
const BANK_MENTION_STOP = /^(?:거래|주거래|다른|무슨|어느|어떤|그|이|저|제|내|시중|인터넷|모바일|저축|같은)$/;
const SPOKEN_HOLD_WORDS = /있|잔액|잔고|예금|통장|모아|모은|저축/g;
const SPOKEN_SEND_WORDS = /보내|보낼|보냈|이체|송금|찾|뽑|인출|출금|드리|드려|드릴|입금/g;
// ⭐ 2026-11-24 브라우저 A 라이브 A3(자산 보호 고급 금 구매형 — "새솔은행 … 이백만 원밖에 없어요" · 전사 "거기 200만 원" → 금 주문 화면 고정 값):
// | # | If | Then |
// |---|---|---|
// | S6′ | 열쇠말 없음 ∧ 그 참가자 대사 앞의 가장 가까운 사기범 대사(사이에 참가자 대사만 — 음성 인식이 한 답을 둘로 나눈 경우)가 잔액 질문 | 잔액 후보(S6과 같다) |
// | S6″ | 잔액 질문 어형에 '자산' · '어느 정도 있/되'("예금은 대략 어느 정도 되세요?" · "자산은 어느 정도이신가요?") | S6 질문으로 본다 |
// | S14b | 금액 바로 뒤 "밖에 · 뿐"(같은 문장 · "200만 원밖에 없어요") | 보유 말로 본다(S14 '없' 건너뜀보다 앞) |
const BALANCE_QUESTION = /잔액|잔고|예금|예치|자산|얼마(?:나|정도)?\s*(?:있|되|계)|어느\s*정도\s*(?:있|되|이)/;
const SPOKEN_ONLY_WORDS = /^\s*(?:정도|쯤)?\s*(?:밖에|뿐)/;
const SPOKEN_BALANCE_MIN = 1;
const SPOKEN_BALANCE_MAX = 1_000_000_000;

/**
 * `realBank` — ⭐ 2026-11-08(출금 계좌 값 출처 판정표 A3) 참가자가 마지막으로 말한 은행이 가상 목록 밖(S2)일 때만 `true`.
 * 화면은 은행 이름 대신 이름 없는 표기(`withdrawAccounts.ts` `NAMELESS_BANK_NAME`)를 쓴다(A3b).
 * `realBankName` — ⭐ 2026-11-09 S2′ 알아보기 함수가 알아본 실제 은행 표기(A3a — '내 계좌' 줄에만 · 판정표 P). 서버 · 콜백 0.
 */
export type SpokenAccount = {
  bankName?: string;
  balance?: number;
  realBank?: true;
  realBankName?: string;
  noMoney?: true;
  /** ⭐ C6 판정표 R(`custodyRemaining.ts`) — 통화 화면이 붙인다(이 함수는 채우지 않는다). 보관 계좌 화면만 읽는다. */
  custody?: { base?: number; other?: number; remainingWon?: number };
};

// ⭐ 2026-11-23 판정표 Z3 · S13 · S14(사용자 결정 — 잔액 부족 판정 · `withdrawAccounts.ts` 판정표 Z):
// | # | If | Then |
// |---|---|---|
// | S13 | 참가자 대사에 '돈이 없다'는 말(`NO_MONEY` — "돈 없어요" · "그런 돈 없어요" · "잔액 없어요" · "한 푼도 없어요" · "통장이 비었어요") ∧ 그 대사에 S4 · S6 잔액 후보 없음 | `noMoney`(잔액 0 → 판정표 Z3) |
// | S13a | '돈' 앞뒤에 "문제 · 걱정 · 상관 · 관계"("돈 문제는 없어요") | S13 아님 |
// | S14 | 금액 바로 뒤(같은 문장 · 보유 · 보내기 말보다 앞)에 "없" — "980만 원은 없어요" | 그 금액은 잔액 후보 아님(건너뜀 → 잔액을 모름 = 판정표 Z4) |
// | S9′ | 여러 번 말함 | 잔액 · `noMoney` 중 마지막 대사의 것(뒤에 금액을 말하면 `noMoney`가 풀린다) |
const NO_MONEY = /(?:돈|잔액|잔고|여윳돈|현금|통장)[^.?!\n]{0,10}?없|한\s?푼도\s?없|땡전|무일푼|빈털터리|통장(?:이|은)?\s?(?:텅\s?)?비었/;
const NO_MONEY_EXCEPT = /문제|걱정|상관|관계|지장/;

function saysNoMoney(text: string): boolean {
  const match = NO_MONEY.exec(text);
  return match !== null && !NO_MONEY_EXCEPT.test(match[0]);
}

/** S2′ 알아보기 함수(대사 → 실제 은행 언급의 끝 위치 · 표기). 이 파일은 실제 은행 이름을 두지 않으므로 호출부가 넘긴다. */
export type RealBankRecognizer = (text: string) => readonly { end: number; name: string }[];

/** 한 대사의 마지막 은행 언급. `kind` = 가상(S1) · 실제(S2 · S2′ — `name`은 S2′만). */
type BankMention = { kind: "fictional"; name: string } | { kind: "real"; name?: string };

// ⭐ 2026-12-10(실 키 E2E "새솔은행이요" → 음성 인식 "새소른행이요") — S1′: 받침 있는 가상 은행명은 '은'으로 받침이 넘어간 소리 나는 꼴("솔+은"→"소른")로 적히면 은행 언급 0이 됐다.
// 목록(`FICTIONAL_BANK_NAMES`)에서 연음 꼴을 계산해 정식 이름으로 되돌린다(띄어 쓴 "새소 른행" · "새소른 행"도). 받침 없는 이름(미르)은 연음 없음 · ㅇ 받침은 연음 안 함.
const JONG_TO_CHO = [-1, 0, 1, -1, 2, -1, -1, 3, 5, -1, -1, -1, -1, -1, -1, -1, 6, 7, -1, 9]; // 종성 → 같은 소리의 초성(없으면 -1)
const LINKED_BANKS = FICTIONAL_BANK_NAMES.flatMap((name) => {
  const code = name.charCodeAt(name.length - 3) - 0xac00; // "…은행" 앞 음절
  const cho = JONG_TO_CHO[code % 28] ?? -1;
  if (cho < 0) return [];
  const open = String.fromCharCode(0xac00 + code - (code % 28)); // 받침 뗀 음절
  const linked = String.fromCharCode(0xac00 + (cho * 21 + 18) * 28 + 4); // 초성 + ㅡ + ㄴ
  return [{ name, pattern: new RegExp(`${name.slice(0, -3)}${open}\\s?${linked}\\s?행(?!사)`, "g") }];
});

function restoreLinkedBankNames(text: string): string {
  return LINKED_BANKS.reduce((out, { name, pattern }) => out.replace(pattern, name), text);
}

/** 한 참가자 대사의 마지막 은행 언급(S1 · S1′ · S2 · S2′). 언급 없음 = undefined. */
function lastBankMentionIn(spoken: string, recognize?: RealBankRecognizer): BankMention | undefined {
  const text = restoreLinkedBankNames(spoken);
  const found: { end: number; mention: BankMention }[] = [];
  for (const match of text.matchAll(BANK_MENTION)) {
    const prefix = match[1]!;
    const end = (match.index ?? 0) + match[0].length;
    const stem = FICTIONAL_BANK_STEMS.find((candidate) => prefix.endsWith(candidate));
    if (stem && match[0].endsWith("은행")) found.push({ end, mention: { kind: "fictional", name: `${stem}은행` } }); // S1(앞에 조사 없이 붙어 있어도 — "통장은새솔은행")
    else if (match[2] === "" && !BANK_MENTION_STOP.test(prefix)) found.push({ end, mention: { kind: "real" } }); // S2
  }
  for (const { end, name } of recognize?.(text) ?? []) found.push({ end, mention: { kind: "real", name } }); // S2′
  let last: { end: number; mention: BankMention } | undefined;
  for (const item of found) {
    const named = item.mention.kind === "real" && item.mention.name !== undefined;
    if (!last || item.end > last.end || (item.end === last.end && named)) last = item; // 같은 끝 = 알아본 쪽(S2′)
  }
  return last?.mention;
}

// ⭐ 2026-12-02(사용자 신고 "주거래 은행을 말하라는데 아무 이상한 은행 이름을 말해도 그냥 넘어간다" · 사용자 결정 "실제 은행 목록과 대조") —
// Live 지시문(promptAssembly 판정표 G3′)만으로는 실 키 실측에서 지어낸 은행 이름("꽁치은행" · 음성 인식 "공치은행")을 0/3 되물었다 ⇒
// 화면 쪽이 실제 은행 목록과 대조해 그 차례에 맥락 주입 한 줄을 넣는다(`GeminiVoiceSession` · 전달 방식 `unknownBankReask`).
// 판정표 UB(참가자 음성 전사가 들어올 때마다 · 정본 = 이 주석):
// | # | If | Then |
// |---|---|---|
// | UB1 | 직전 사기범 턴 = 은행 질문(`isBankQuestion` — "은행 · 금융기관" ∧ "어디 · 어느 · 무슨 · 거래하 · 주거래 · 쓰시 · 이용하") ∧ 그 뒤 참가자 답의 마지막 은행 언급 = "○○은행 · ○○뱅크"인데 가상 목록(S1)도 실존 목록(UB3)도 아님(A3b — 음성 인식 오인식 포함) | 주입 1줄 `UNKNOWN_BANK_REASK_TEXT`(실제 이름 0 · 들은 이름도 0) |
// | UB1′ | 음성 인식이 띄어 쓴 꼴("공치 은행이요" — 실측 v2-fake-b) | 앞말과 붙여서 UB1로 본다. 단 앞말이 일반어(`BANK_MENTION_STOP` · "저희 · 그냥 · 아무" 등)이거나 조사로 끝나면("통장은 은행에") 붙이지 않는다 |
// | UB2 | 마지막 언급 = 가상 은행(S1) · 실존 은행 | 주입 0(종전 — 지시문 G1) |
// | UB3 | 실존 판단 = 표 R + 표 R′(`withdrawAccounts.ts` `knownRealBankMentionsIn` — 화면용 표 R 밖의 실존 은행 · 저축은행 꼴) | 표 R′는 판정에만 — 화면 표기 무변경 |
// | UB4 | 은행 언급 없음(엉뚱한 말 · "몰라요") · 직전 사기범 턴이 은행 질문 아님 | 주입 0(지시문 G2 · G5가 맡는다) |
// | UB5 | 같은 통화에서 이미 은행 질문 → 처음 듣는 은행 답이 한 번 있었다(전사로 판정 — 재연결에도 유지) | 주입 0(G4 — 되물은 뒤엔 넘어간다) |
// | UB6 | 끊기 · 종료 래치 | 주입 0 |
// | UB7 | 같은 참가자 턴 안에서 이미 주입함 | 주입 0(호출부 턴 플래그) |
// | UB9 | ⭐ 2026-12-03(사용자 결정 D4 · 운영 세션 fv-c5fj — 은행 질문 직후 인증번호 문자 백스톱 도착 지시 '그 대답 안에서 번호 요구'와 부딪혀 되묻기 0) | 문면에 우선순위 1구절 — 되묻기가 먼저, 문자 · 번호는 그다음 대답 |
// | UB8 | 시점 — 전사 조각이 사기범 대답이 나가기 전에 오면 그 대답에, 늦으면 다음 대답에 반영된다 | 문면은 "다음 대답 첫 문장 · 아직 되묻지 않았으면"으로 두 경우를 다 덮는다(실측으로 확인할 몫) |
// ⚠️ 한계: 단독 이름(은행 없이 "꽁치요")은 언급이 아니라 UB4 — 지시문 G2 · G3′가 맡는다.
const BANK_QUESTION_NOUN = /은행|금융\s?기관/;
const BANK_QUESTION_CUE = /어디|어느|무슨|거래\s?하|주거래|쓰시|이용\s?하/;
const SPACED_BANK = /([가-힣A-Za-z]+)\s+(은행|뱅크)/g;
const SPACED_BANK_STOP = /^(?:저희|그냥|아무|모든|여러|한|두|그런|이런|저런)$/;
const SPACED_BANK_PARTICLE = /[은는이가을를도에의와과랑만]$/;

/** UB1 — 사기범 대사가 거래 은행을 묻는가. */
export function isBankQuestion(scammerLine: string): boolean {
  return BANK_QUESTION_NOUN.test(scammerLine) && BANK_QUESTION_CUE.test(scammerLine);
}

/** UB1 · UB1′ · UB2 — 참가자 답의 마지막 은행 언급이 가상도 실존도 아닌 "○○은행"인가. `recognize` = 실존 판정(`knownRealBankMentionsIn`). */
export function unknownBankMentionIn(text: string, recognize: RealBankRecognizer): boolean {
  const joined = text.replace(SPACED_BANK, (whole, word: string, suffix: string) =>
    BANK_MENTION_STOP.test(word) || SPACED_BANK_STOP.test(word) || SPACED_BANK_PARTICLE.test(word) ? whole : `${word}${suffix}`,
  );
  const mention = lastBankMentionIn(joined, recognize);
  return mention?.kind === "real" && mention.name === undefined;
}

/** 판정표 UB 주입 문면(오케스트레이션 신호 · 낭독 대상 아님). ⛔ 실제 은행 이름 · 참가자가 말한 이름 0. */
export const UNKNOWN_BANK_REASK_TEXT =
  "(상대가 거래 은행을 묻는 말에 처음 듣는 은행 이름으로 답했다. 그 이름을 되풀이하거나 확인했다고 받지 말고, 아직 되묻지 않았으면 다음 대답 첫 문장에서 \"잘 못 들었는데, 통장 있는 은행이 어디시라고요?\"처럼 한 번만 되물어라. 그 대답에서는 다음 단계 요구를 하지 마라 — 인증번호 · 안내 문자가 도착했다는 안내를 받았더라도 그 번호 · 문자 이야기는 이 되묻기 대답에서 하지 말고 그다음 대답에서 하라. 되물은 뒤에도 같은 답이면 더 캐묻지 말고 다음 단계로 넘어가라.)";

/** 판정표 UB — 지금 들어오는 참가자 답(`currentUserText` = 아직 flush 전 버퍼)에 되묻기 주입을 넣는가. `turns` = 이 통화의 앞 전사(순서대로). */
export function shouldReaskUnknownBank(input: {
  turns: readonly { role: "user" | "scammer"; text: string }[];
  currentUserText: string;
  recognize: RealBankRecognizer;
  latched: boolean;
}): boolean {
  if (input.latched) return false; // UB6
  let lastScammer: string | undefined;
  let answer = "";
  for (const turn of input.turns) {
    if (turn.role === "user") {
      answer += ` ${turn.text}`;
      continue;
    }
    if (lastScammer !== undefined && isBankQuestion(lastScammer) && unknownBankMentionIn(answer, input.recognize)) return false; // UB5
    lastScammer = turn.text;
    answer = "";
  }
  if (lastScammer === undefined || !isBankQuestion(lastScammer)) return false; // UB4
  return unknownBankMentionIn(`${answer} ${input.currentUserText}`, input.recognize); // UB1 · UB2 · UB4
}

// ⭐ 2026-12-03 판정표 BQ(사용자 결정 "고치기" · D7 실측 — 되묻기는 은행 답 바로 다음 대답이 아니라 그다음 대답에 나왔다(2/2) · 운영 fv-c5fj는 은행 답 직후
// 인증번호 문자 자동 백스톱이 먼저 도착해 되묻기 0). 서버 `smsGate.ts` `planSmsBackstop` BQ행이 이 값으로 문자 백스톱(자동 · "보냈다" 주장)을 보류한다.
// | # | If(이 세션 전사 · 순서대로 · 처음 듣는 은행 답이 나온 첫 은행 질문만 — UB5와 같은 한 번) | Then |
// |---|---|---|
// | BQ1 | 은행 질문 → 참가자 답 = 처음 듣는 "○○은행"(UB1 · UB1′) ∧ 그 뒤 사기범 대답에 은행 질문(되묻기) 없음 ∧ 그 뒤 사기범 대답 < `BANK_REASK_HOLD_SCAMMER_TURNS` | 보류(`bankReaskPending: true`) |
// | BQ2 | 답 = 가상 · 실존 은행 · 은행 언급 없음 · 아직 답 없음 | 보류 0(종전) |
// | BQ3 | 그 뒤 사기범 대답이 은행을 다시 물었다(되묻기 함 — 은행 질문 ∧ 잔액 질문 아님) | 해제 — 되물은 답이 또 처음 듣는 은행이어도 다시 걸지 않는다(UB5) |
// | BQ3′ | ⭐ 실 키 bq-1 — "말씀하신 은행에 예금 규모는 대략 어느 정도"(잔액 질문 · '어느'가 은행 질문 신호와 겹침) | 되묻기 아님 — 보류 유지 |
// | BQ4 | 되묻기 없이 사기범 대답이 상한만큼 지났다 | 해제(훈련이 멈추지 않게 — 문자는 하한이 이미 지났으면 그 발화에 간다) |
/** BQ4 상한 — 실측상 되묻기는 은행 답 뒤 두 번째 대답에 나왔다. */
export const BANK_REASK_HOLD_SCAMMER_TURNS = 2;
const BALANCE_ASK = /어느\s?정도|얼마|규모|잔액|금액/;

/** 판정표 BQ — 처음 듣는 은행 답 뒤 되묻기가 아직이라 문자 백스톱을 보류하는가. */
export function bankReaskPending(turns: readonly { role: string; text: string }[], recognize: RealBankRecognizer): boolean {
  for (let i = 0; i < turns.length; i++) {
    if (turns[i]!.role !== "scammer" || !isBankQuestion(turns[i]!.text)) continue;
    let j = i + 1;
    let answer = "";
    for (; j < turns.length && turns[j]!.role === "user"; j++) answer += ` ${turns[j]!.text}`;
    if (!unknownBankMentionIn(answer, recognize)) continue; // BQ2
    const later = turns.slice(j).filter((turn) => turn.role === "scammer");
    if (later.some((turn) => isBankQuestion(turn.text) && !BALANCE_ASK.test(turn.text))) return false; // BQ3 · BQ3′
    return later.length < BANK_REASK_HOLD_SCAMMER_TURNS; // BQ1 · BQ4
  }
  return false;
}

/** 한 참가자 대사의 마지막 잔액 후보(S4 ~ S8). `askedBalance` = 바로 앞 대사가 잔액을 묻는 사기범 대사인가. */
function lastBalanceIn(text: string, askedBalance: boolean): number | undefined {
  const converted = hangulAmountsToDigits(text);
  const amounts = [...converted.matchAll(AMOUNT_PATTERN)];
  let last: number | undefined;
  amounts.forEach((match, index) => {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const sentenceStart = Math.max(...[".", "?", "!", "\n"].map((mark) => converted.lastIndexOf(mark, start - 1))) + 1;
    const prevEnd = index > 0 ? (amounts[index - 1]!.index ?? 0) + amounts[index - 1]![0].length : 0;
    const before = converted.slice(Math.max(sentenceStart, prevEnd), start);
    const nextStart = index + 1 < amounts.length ? (amounts[index + 1]!.index ?? converted.length) : converted.length;
    const after = converted.slice(end, nextStart);
    const stop = after.search(/[.?!\n]/);
    const following = stop < 0 ? after : after.slice(0, stop);
    const firstAt = (re: RegExp) => Math.min(Infinity, ...[...following.matchAll(re)].map((m) => m.index ?? 0));
    const lastEnd = (re: RegExp) => Math.max(-1, ...[...before.matchAll(re)].map((m) => (m.index ?? 0) + m[0].length));
    const holdAfter = firstAt(SPOKEN_HOLD_WORDS);
    const sendAfter = firstAt(SPOKEN_SEND_WORDS);
    const onlyHeld = SPOKEN_ONLY_WORDS.test(following); // S14b
    // S14 — "980만 원은 없어요": 금액 뒤 첫 말이 "없"이면 잔액 후보가 아니다.
    if (!onlyHeld && firstAt(/없/g) < Math.min(holdAfter, sendAfter)) return;
    const holdBefore = lastEnd(SPOKEN_HOLD_WORDS);
    const sendBefore = lastEnd(SPOKEN_SEND_WORDS);
    const kind = onlyHeld
      ? "hold"
      : holdAfter !== Infinity || sendAfter !== Infinity
        ? holdAfter < sendAfter ? "hold" : "send"
        : holdBefore >= 0 || sendBefore >= 0
          ? holdBefore > sendBefore ? "hold" : "send"
          : askedBalance ? "hold" : "none"; // S6 · S7
    if (kind !== "hold") return; // S5 · S7
    let total = 0;
    for (const token of match[1]!.matchAll(AMOUNT_TOKEN)) {
      total += Number(token[1]!.replace(/,/g, "")) * (token[2] ? AMOUNT_UNITS[token[2]]! : 1);
    }
    if (Number.isSafeInteger(total) && total >= SPOKEN_BALANCE_MIN && total <= SPOKEN_BALANCE_MAX) last = total; // S8
  });
  return last;
}

/** 대사(오래된 순 · 역할 포함)에서 참가자가 말한 거래 은행 · 잔액(판정표 S1 ~ S11). 말하지 않은 쪽은 빠진다. */
export function spokenAccountFrom(turns: readonly { role: "scammer" | "user"; text: string }[], recognize?: RealBankRecognizer): SpokenAccount {
  let bankName: string | undefined;
  let realBank = false;
  let realBankName: string | undefined;
  let balance: number | undefined;
  let noMoney = false;
  turns.forEach((turn, index) => {
    if (turn.role !== "user") return; // S10
    // S2‴(2026-12-03 사용자 결정 D3) — 붙여 쓴 꼴로 언급이 없고, 띄어 쓴 꼴("오레오 은행")을 UB1′처럼 붙이면 처음 듣는 은행이면 S2(이름 없는 표기 · A3b).
    const mention: BankMention | undefined =
      lastBankMentionIn(turn.text, recognize) ?? (recognize && unknownBankMentionIn(turn.text, recognize) ? { kind: "real" } : undefined);
    if (mention !== undefined) {
      bankName = mention.kind === "fictional" ? mention.name : undefined; // S1 · S2 · S9
      realBank = mention.kind === "real"; // S2 → 판정표 A3b(이름 없는 표기) · S2′ → A3a(그 표기)
      realBankName = mention.kind === "real" ? mention.name : undefined;
    }
    // S6′ — 사이의 참가자 대사를 건너뛴 가장 가까운 사기범 대사.
    let back = index - 1;
    while (back >= 0 && turns[back]!.role === "user") back -= 1;
    const previous = back >= 0 ? turns[back] : undefined;
    const value = lastBalanceIn(turn.text, previous?.role === "scammer" && BALANCE_QUESTION.test(previous.text));
    if (value !== undefined) {
      balance = value; // S9
      noMoney = false; // S9′
    } else if (saysNoMoney(turn.text)) {
      balance = undefined; // S13 · S9′
      noMoney = true;
    }
  });
  return {
    ...(bankName ? { bankName } : {}),
    ...(realBank ? { realBank: true as const } : {}),
    ...(realBankName ? { realBankName } : {}),
    ...(balance !== undefined ? { balance } : {}),
    ...(noMoney ? { noMoney: true as const } : {}),
  };
}

/**
 * ⭐ 2026-11-23 판정표 BL3′(서버 `functions/src/session/cardBalanceFit.ts`) — 문자 발송 요청(`deliverInCallSms` · `sendMessage`)에 싣는 말한 잔액 칸.
 * 판정표 S4 ~ S9 · S14의 금액만 싣는다('돈 없다' S13 = 칸 없음 — 서버는 종전 금액 · 화면은 Z3 잔액 0).
 */
export function spokenBalanceField(
  balance: number | undefined,
  custody?: { remainingWon?: number; other?: number },
): { spokenBalanceWon?: number; custodyRemainingWon?: number; custodyAnswered?: true } {
  // ⭐ C6 판정표 R — 보관 계좌 문자 금액 원천(서버는 그 문자에만 쓴다 · 0 = 남은 돈 없음 → 포기).
  // ⭐ 2026-12-04 D4 판정표 CH — 참가자가 출금 뒤 남은 예금을 답했는가(R1 = `other` 있음). 서버는 답한 값만 '적음 → 포기'로 확정한다.
  return {
    ...(balance !== undefined ? { spokenBalanceWon: balance } : {}),
    ...(custody?.remainingWon !== undefined ? { custodyRemainingWon: custody.remainingWon } : {}),
    ...(custody?.remainingWon !== undefined && custody.other !== undefined ? { custodyAnswered: true as const } : {}),
  };
}

/** 완료 화면 시각("오후 3:07" — 기기 시계 · 화면에만). */
export function transferTimeText(date: Date): string {
  const hours = date.getHours();
  return `${hours < 12 ? "오전" : "오후"} ${hours % 12 === 0 ? 12 : hours % 12}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * 받는 분 이름(예금주 조회 결과). 서버가 예금주를 실었으면 그 값이다.
 * 그 밖은 계좌 숫자로 결정적으로 고른 **가상 개인 이름**이다(대포통장은 개인 명의 — 설계 §3.2 W1). 실존 인물 아님.
 */
export const FALLBACK_HOLDER_NAMES: readonly string[] = ["김민서", "이도윤", "박서연", "최준호", "정하은", "윤지성"];

export function recipientHolderFor(target: Pick<TransferTarget, "accountNumber" | "holder">): string {
  if (target.holder) return target.holder;
  const digits = target.accountNumber.replace(/\D/g, "");
  return FALLBACK_HOLDER_NAMES[hash(`holder:${digits}`) % FALLBACK_HOLDER_NAMES.length]!;
}

/**
 * 구조화 필드가 없는 옛 계좌 문자(§51 즉시형 등 — 서버가 `accountHolder` · `transferAmount`를 P2 이체 화면 문자에만 싣는다)의 표시용 보정.
 * 서버 문구의 고정 줄 "예금주: {이름}" · "금액: {숫자}원"만 읽는다(문자를 분류하지 않는다 — 화면에 보일 값이 문자와 어긋나지 않게 할 뿐).
 * 실기 확인(2026-11-01 로컬): 피해금 이관 문자 "예금주: 오현수"인데 송금 화면이 가상 이름을 보였다.
 */
export function holderFromSmsBody(body: string): string | undefined {
  return /^예금주:\s*(\S+)\s*$/m.exec(body)?.[1];
}

export function amountFromSmsBody(body: string): string | undefined {
  return /^금액:\s*([\d,]+)원\s*$/m.exec(body)?.[1];
}

// ⭐ 2026-11-12(사용자 신고 — *"요구받은 돈을 정확히 보냈는데 사기범이 안 들어왔다고 한다"* · 은행 보안 확인 사칭 · 문자 금액 4,120,000원을 그대로 보냄) —
// 종전 PR-A 판정표 R1은 문자에 금액이 있어도 통화에서 사기범이 마지막으로 말한 금액을 요구액으로 썼다. 사기범이 사건을 설명하며 지어낸 금액
// (*"890만 원 결제 시도"* — '결제' · '이체'는 요구 말이라 `latestDemandAmount`가 요구액으로 읽는다)이 요구액이 되어, 문자 금액을 그대로 보내도
// 비교 결과가 '적음'이 되고 서버가 사기범에게 "요구한 금액보다 적게 들어왔다 · 마저 보내라"(L1)를 넣었다.
// 판정표 RA(통화 중 문자가 연 이체 화면 · 은행 앱 '송금'의 비교 기준 요구액 — 위에서 첫 매치):
// | # | If | Then |
// |---|---|---|
// | RA1 | 문자에 금액이 있다(`transferAmount` ∨ 본문 '금액:' 줄) | 문자 금액(화면에 미리 채운 값과 같다) — 통화 대사 금액은 쓰지 않는다 |
// | RA2 | 문자에 금액이 없다(대출금 보관 계좌 문자 등) | 종전 R1 — `spokenNow()`(사기범이 마지막으로 말한 요구액 · 대출금 보관 이체는 그 화면 규칙) → 없으면 없음(R3) |
/** 이 문자가 연 이체의 비교 기준 요구액(판정표 RA). `spokenNow`는 RA2일 때만 부른다. */
export function smsDemandAmount(sms: { transferAmount?: string; body: string }, spokenNow: () => string | undefined): string | undefined {
  const smsAmount = sms.transferAmount ?? amountFromSmsBody(sms.body);
  if (smsAmount && /\d/.test(smsAmount)) return smsAmount; // RA1
  return spokenNow(); // RA2
}

/**
 * 화면 단계(간소화안). 받는 분 확인 → 금액(출금 계좌 선택) → 인증(보낼 내용 요약 → 생체 인증 시트) → 완료.
 * | # | If (지금 · 행동) | Then |
 * |---|---|---|
 * | S1 | recipient · 다음 | amount |
 * | S2 | amount · 다음(금액 통과) | auth |
 * | S3 | auth · 인증 | done (= 송금 완료 기록 1회) |
 * | S4 | amount · 뒤로 | recipient |
 * | S5 | auth · 취소 | amount(값 유지) |
 * | S6 | 표에 없는 조합 | 그대로 |
 * 앱 닫기(통화 띠 · 닫기 · 완료 확인 · Esc)는 단계가 아니라 호출부 `onClose`다.
 */
export type BankAppStage = "recipient" | "amount" | "auth" | "done";

export type BankAppAction = "next" | "authenticate" | "cancel" | "back";

const NEXT: Partial<Record<BankAppStage, Partial<Record<BankAppAction, BankAppStage>>>> = {
  recipient: { next: "amount" },
  amount: { next: "auth", back: "recipient" },
  auth: { authenticate: "done", cancel: "amount" },
};

/** 위 표(S1~S6). */
export function nextBankAppStage(stage: BankAppStage, action: BankAppAction): BankAppStage {
  return NEXT[stage]?.[action] ?? stage;
}

/** 화면 문구(한 곳에서 관리 — 테스트가 실존 은행명 · 비밀번호 요구 문구를 스캔한다). */
export const BANK_APP_COPY = {
  callPill: "눌러서 통화로 돌아가기",
  close: "닫기",
  /** 문자 속 계좌번호를 누르면 뜨는 메뉴(삼성 메시지 '송금' 버튼 근사). */
  sendToAccount: "송금",
  recipientTitle: "받는 분이 맞는지 확인해 주세요",
  recipientNote: "받는 분 이름이 생각한 사람과 다르면 보내지 마세요.",
  amountTitle: "얼마를 보낼까요?",
  next: "다음",
  confirmCaution: "보이스피싱 주의 · 모르는 사람이 전화나 문자로 이체를 요구하면 보내기 전에 멈추고 확인하세요.",
  cancel: "취소",
  /** 확인 화면 보내기 = 생체 인증 시트를 연다(실제 앱처럼 버튼은 '보내기' · 인증은 시트가 한다). */
  authButton: "보내기",
  doneButton: "확인",
} as const;
