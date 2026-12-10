// ⭐ 출금 계좌 선택(2026-11-07 실기기 신고 — "출금 계좌도 내가 은행을 선택할 수 있게 한다던가 계좌를 선택할 수 있다던가").
// 두 이체 화면(`MessengerFakeLanding` 훈련용 이체 · `BankAppOverlay` 내 은행 송금)이 같은 목록 · 같은 장부를 쓴다.
//
// | 항목 | 정책 |
// |---|---|
// | 계좌 수 | 3개 · 가상 은행 3곳(이 앱 은행 입출금 1 + 다른 은행 계좌 2 — 실제 앱의 "다른 은행 계좌" 묶음 근사) |
// | 첫 계좌 | 이 앱 은행 입출금 · 잔액 = 세션 고정 가상 잔액(`fictionalBalanceFor` — 종전 화면과 같은 값) · 기본 선택 |
// | 다른 은행 | 받는 계좌 은행 · 이 앱 은행과 다른 가상 은행(결정적) · 잔액은 첫 계좌보다 적다(요구액을 못 채울 수 있다) |
// | 계좌번호 | 가상 숫자 · 가운데 가림(`352-****-7781`) — 실제 계좌 아님 |
// | 잔액 · 한도 | 보낸 만큼 잔액이 줄고(같은 세션 · 탭 메모리) · 1일 한도(5,000만 원)는 계좌와 무관하게 합친다 |
// | 서버 | 0 — 장부는 이 모듈의 메모리 표뿐(탭을 닫으면 사라진다 · G138) |
//
// 판정표 W(금액 → 안내 · 앞 행이 먼저). 형식(W1) · 1회 한도(W2)는 화면이 `@/lib/landing/amountInput`으로 먼저 하고, W3 · W4만 여기서 한다.
// | # | If | Then |
// |---|---|---|
// | W1 | 빈 칸 · 숫자 아님 · 0 | `amountError` 안내(이 모듈 밖) |
// | W2 | 1회 1,000만 원 초과 | `transferLimitError` 안내(이 모듈 밖) |
// | W3 | 고른 계좌의 출금 가능 금액(잔액 − 이 세션에서 그 계좌로 보낸 합계) 초과 | "잔액이 부족합니다. 출금 가능 금액은 {N}원입니다."(⭐ 2026-11-23 판정표 Z — 종전 "출금 가능 금액보다 많습니다.") |
// | W4 | 오늘 보낸 합계 + 이번 금액 > 1일 5,000만 원 | 1일 한도 안내 + 남은 한도 |
// | W5 | 그 밖 | 통과(undefined) |
//
// ⚠️ 잎 모듈이다 — 값 import 0(루트 테스트 러너가 확장자 없는 상대 import를 풀지 못한다 · `bankApp.ts` 머리 주석과 같다).
// 그래서 해시 · 금액 파싱을 여기 다시 둔다(같은 식 — `withdrawAccounts.test.ts`가 `bankApp.ts`와 대조한다).

/** 1일 이체 한도(원). `amountInput.ts` `TRANSFER_LIMIT_PER_DAY`와 같은 값(드리프트 테스트). */
export const DAILY_TRANSFER_LIMIT = 50_000_000;

// ⭐ 2026-12-10(사용자 결정 — 앱의 가상 은행 8곳을 전부 실제 은행 이름으로) — 이 파일의 은행 목록은 표 R(`REAL_BANK_NAMES`) 하나다.
// 가상 은행 목록(한결 · 다온 · 새솔 · 늘봄 · 해담 · 가온 · 미르 · 보담)은 클라에서 없앴다(서버 은퇴 목록만 옛 세션용으로 남는다).

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function amountValue(raw: string): number | undefined {
  const compact = raw.replace(/[\s,]/g, "");
  if (!/^\d+$/.test(compact)) return undefined;
  const value = Number(compact);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function won(value: number): string {
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원`;
}

export type WithdrawAccount = {
  /** 장부 열쇠(세션 안에서 계좌를 가른다). */
  id: "main" | "other-1" | "other-2";
  bankName: string;
  /** 상품 이름(예금 종류 — 실존 상품명 아님). */
  productName: string;
  /** 가운데를 가린 가상 계좌번호. */
  maskedNumber: string;
  /** 처음 잔액(원). 출금 가능 금액은 `availableBalance`. */
  balance: number;
  /** 이 앱 은행 계좌인가(목록의 묶음 제목이 갈린다). */
  own: boolean;
};

function maskedNumberFor(seed: string, id: string): string {
  const h = hash(`acct:${seed}:${id}`);
  const head = 100 + (h % 900);
  const tail = String(hash(`acct-tail:${seed}:${id}`) % 10_000).padStart(4, "0");
  return `${head}-****-${tail}`;
}

/**
 * 참가자의 출금 계좌 목록(결정적 · 세션마다 같다). `appBankName` = 이 화면 은행(`myBankNameFor`), `primaryBalance` = `fictionalBalanceFor`,
 * `avoidBankName` = 받는 계좌 은행(다른 은행 계좌로 고르지 않는다).
 */
export function withdrawAccountsFor(input: {
  seed: string;
  appBankName: string;
  primaryBalance: number;
  avoidBankName?: string;
  /** 판정표 C1 — 첫 계좌 하나만(다른 은행 계좌 숨김). 부재 = C2(종전 3개). */
  single?: boolean;
  /** ⭐ C6 판정표 R1(`custodyRemaining.ts`) — 통화 1 출금 뒤 말한 잔액 = 같은 은행 '적금' 계좌(마지막 자리 · 부재 = 종전). */
  savingsBalance?: number;
}): WithdrawAccount[] {
  const { seed, appBankName, primaryBalance, avoidBankName, single, savingsBalance } = input;
  const others: string[] = [];
  const start = hash(`other-banks:${seed}`) % REAL_BANK_NAMES.length;
  for (let i = 0; i < REAL_BANK_NAMES.length && others.length < 2; i += 1) {
    const name = REAL_BANK_NAMES[(start + i) % REAL_BANK_NAMES.length]!;
    if (name !== appBankName && name !== avoidBankName) others.push(name);
  }
  // 다른 은행 잔액: 1번 = 200만 ~ 900만 · 2번 = 30만 ~ 400만(10만 원 단위).
  // 첫 계좌보다 늘 적게(첫 계좌의 60% · 30% 이하 — 고정 값이 100만 ~ 500만 원으로 내려간 뒤에도 종전 성질 유지).
  const otherBalance = (key: string, min: number, max: number, mainShare: number) =>
    Math.min((min + (hash(`${key}:${seed}`) % (max - min + 1))) * 100_000, manwonFloor(primaryBalance * mainShare));
  const all: WithdrawAccount[] = [
    { id: "main", bankName: appBankName, productName: "입출금통장", maskedNumber: maskedNumberFor(seed, "main"), balance: primaryBalance, own: true },
    {
      id: "other-1",
      bankName: others[0] ?? appBankName,
      productName: "입출금통장",
      maskedNumber: maskedNumberFor(seed, "other-1"),
      balance: otherBalance("other-1", 20, 90, 0.6),
      own: false,
    },
    {
      id: "other-2",
      bankName: others[1] ?? appBankName,
      productName: "급여통장",
      maskedNumber: maskedNumberFor(seed, "other-2"),
      balance: otherBalance("other-2", 3, 40, 0.3),
      own: false,
    },
  ];
  const shown = single ? all.slice(0, 1) : all;
  if (savingsBalance === undefined) return shown;
  const savings: WithdrawAccount = { id: "other-2", bankName: appBankName, productName: "적금", maskedNumber: maskedNumberFor(seed, "savings"), balance: savingsBalance, own: true };
  return [...shown.filter((account) => account.id !== "other-2"), savings];
}

// ── ⭐ 2026-11-08 실기기 신고(검찰 고급 상품권 화면에 참가자와 무관한 은행 · 금액 3개) · 사용자 결정 D1 ~ D3 ─────────────────────────
// 판정표 A — 출금 계좌(첫 계좌)의 값 출처. 은행 · 잔액 **칸마다 따로** 정한다(앞 행이 먼저 · ⚠️ 칸마다 따로 = 이 세션 판단 — PR 본문에 보고).
// | # | If | Then |
// |---|---|---|
// | A1 | 카드 은행(시작 전 '이번 훈련 속 내 정보' 선택 칸) 있음 | 은행 = 카드 은행 |
// | A2 | ⭐ 2026-12-10 삭제 — 가상 은행이 없어졌다(사용자 결정). 말한 은행은 A3a · A3b | — |
// | A3 | A1 · A2 아님 ∧ 통화에서 마지막으로 말한 은행이 가상 목록 밖(판정표 S2 · 실제 은행 등) | 은행 = 이름 없는 표기 `NAMELESS_BANK_NAME`("주거래은행" — ⚠️ 문구 제안) |
// | A4 | 그 밖 | 은행 = 고정 값(화면이 넘긴 세션 고정 은행 — 표 R 안에서 `myBankNameFor`) |
// | A5 | 카드 잔액(1만 원 ~ 10억 원) 있음 | 잔액 = 카드 잔액 |
// | A6 | A5 아님 ∧ 통화에서 말한 잔액 있음(판정표 S4 ~ S9 · 범위 S8 그대로) | 잔액 = 말한 잔액 |
// | A7 | 그 밖 | 잔액 = 고정 값(`fictionalBalanceFor` — 종전) |
// 판정표 C — 계좌 수(D3).
// | # | If | Then |
// |---|---|---|
// | C1 | A1 · A2 · A3 · A5 · A6 중 하나라도 해당(참가자 쪽 값이 하나라도 있음) | 그 계좌 하나만(다른 은행 계좌 숨김) |
// | C2 | 그 밖(값 0) | 종전 3개(이 앱 은행 1 + 다른 은행 2) |
// 기존 규칙과의 관계(바꾸지 않음): 출금 가능 금액 · 1일 한도 = 판정표 W 그대로(요구액보다 잔액이 적으면 W3로 이체가 막힌다 — C1이면 다른 계좌로 바꿀 수도 없다 = 현실과 같다) ·
// 출금 예약 최소 100만 원(S8 결정 "그대로 둠") 그대로 · 값은 화면 안에서만(서버 · 콜백 0 · G138).
//
// ⭐ 2026-11-09 사용자 결정 — 내 출금 계좌에 **실제 은행 이름**을 허용한다. 단 **'내 계좌' 줄에만 글자로**(로고 · 브랜드 색 0) · 사기 쪽은 가상 이름 그대로 ·
// 카드 값은 그 훈련 한 번만(종전 K5 · K6 그대로). 위 표 A1 · A3이 아래처럼 바뀐다(A2 · A4 ~ A7 · C 무변경).
// | # | If | Then |
// |---|---|---|
// | A1′ | 카드 은행 = 실제 은행 표 R 안(2026-12-10부터 표 R만) | 은행 = 카드 은행(그 표기 그대로) |
// | A3a | A1 · A2 아님 ∧ 통화에서 마지막으로 말한 은행 = 표 R이 알아본 실제 은행(`realBankName`) | 은행 = 그 표기(R의 '표기' 열) |
// | A3b | A1 · A2 · A3a 아님 ∧ 마지막 언급이 가상 목록 밖이지만 표 R이 모르는 이름("○○은행" · "○○뱅크") | 은행 = `NAMELESS_BANK_NAME`(종전 A3) |
// 판정표 P — 실제 은행 이름이 **나와도 되는 곳 / 안 되는 곳**(이름이 실제 은행일 때만 적용 · 가상 은행 · 주거래은행은 종전 그대로).
// | # | 위치 | 실제 은행 이름 |
// |---|---|---|
// | P1 | 출금 · 결제 · 입금 계좌 줄(`accountLabel` — "KB국민은행 209-****-2900") · 확인 화면 '출금 계좌' 칸 | 허용 |
// | P2 | 출금 계좌 선택 시트 '내 계좌' 묶음(이름 · 상품 줄 · 계좌 줄 · 머리글자 동그라미 — 색은 기본 남색 = 브랜드 색 0) | 허용 |
// | P3 | 시작 전 카드 '거래 은행' 고르기 칸(난이도 화면 — 세션 화면 밖) | 허용(고르기만 · 자유 입력 0) |
// | P4 | 화면 머리띠 · 송금 앱 머리 · 인증 시트 앱 이름 · 꼬리말 | 불허 → 판정표 H |
// | P5 | 사기 사이트 · 받는 계좌 · 문자 · 사기범 대사 · 리포트 · 이체 완료 캡처 | 불허(이 값이 닿지 않는다 — 카드 · 말한 값은 화면 state뿐 · 서버 · 콜백 0) |
// | P6 | 서버 · 요청 · 사기범 프롬프트 · 저장소(세션 id와 함께 탭 `sessionStorage`만 — K5) | 0 |
// 판정표 H — 머리 · 앱 이름 표기(`myBankBrand` · `myBankAppName`).
// | # | If | Then |
// |---|---|---|
// | H1 | 내 은행 = 표 R 밖(`NAMELESS_BANK_NAME` · 처음 듣는 이름) | 종전 그대로("{은행} 모바일뱅킹" · "{은행} 송금" · 꼬리말 "{은행}") |
// | H2 | 내 은행 = 표 R 실제 은행 | 은행 이름을 빼고 "모바일뱅킹" · "송금" · 꼬리말 "모바일뱅킹"(⚠️ 문구 제안) |
// 판정표 I — 머리글자 동그라미 글자(`bankInitial` · 2026-11-09 사용자 결정 — 영문 머리글자 "K" · "N" · "S" · "i" 대신 한글).
// | # | If | Then |
// |---|---|---|
// | I1 | 내 은행 = 표 R 실제 은행 | 그 행의 '머리글자' 열(한글 한 글자 — 영문 표기 앞머리는 건너뛴 은행 이름 첫 글자 · 씨티 = "씨" · iM뱅크 = 읽는 소리 "아") |
// | I2 | 그 밖(`NAMELESS_BANK_NAME` · 표 R 밖 이름) | 이름의 첫 한글 글자(종전 첫 글자와 같다 — 모두 한글로 시작) · 한글이 없으면 첫 글자 |
// ⛔ 실제 은행 이름 글자는 이 파일의 표 R 블록(아래 "실제 은행 표 R 시작" ~ "끝") 한 곳에만 둔다 — `realBankScope.test.ts`가 src 전체를 스캔한다
//    (예외 = 이 블록 · 통화 자막 가드 사본 `realtime/liveTranscriptGuard.ts`(실존명을 지우는 쪽) · 시험 · 주석).

/** A3b — 참가자가 표 R이 모르는 은행을 말했을 때 은행 이름 대신 쓰는 이름 없는 표기(실존 기관명 아님 · 일반어). */
export const NAMELESS_BANK_NAME = "주거래은행";

/**
 * 참가자의 "내 은행"(세션마다 하나 · 결정적 · 표 R). 사기범 계좌의 은행(문자 속 은행명 — 서버 세션 은행)과 **다른** 이름을 고른다 — 현실에서도 피해자의 거래 은행과
 * 대포통장 은행은 대개 다르고, 같으면 "내 은행 앱으로 내 은행에 보내는" 화면이 되어 받는 분 확인이 흐려진다. (2026-12-10 `bankApp.ts`에서 옮김 — 표 R 옆에만 이름 글자를 둔다.)
 */
export function myBankNameFor(seed: string, avoid?: string): string {
  const start = hash(`my-bank:${seed}`) % REAL_BANK_NAMES.length;
  for (let i = 0; i < REAL_BANK_NAMES.length; i += 1) {
    const name = REAL_BANK_NAMES[(start + i) % REAL_BANK_NAMES.length]!;
    if (name !== avoid) return name;
  }
  return REAL_BANK_NAMES[start]!;
}

// ── 실제 은행 표 R 시작 ──────────────────────────────────────────────────────────────────────────────
// 표 R — 실제 은행(2026-11 기준 · 개인 입출금 계좌가 흔한 곳 21개). '표기' = 화면 글자(⚠️ 표기 확정 제안 — 대구은행은 2024년 iM뱅크로 이름을 바꿨다 ·
// 지역 · 단위농협도 'NH농협은행' 한 표기로 묶는다(추정 — 참가자는 둘을 가르지 않는다)). '알아보는 말' = 통화 자막에서 이 은행을 가리키는 꼴(판정표 S2′).
// 짧은 이름(신한 · 신협 · 수협)은 한글 낱말 안에 박히지 않게 앞 경계를 둔다 · 띄어 쓴 "우리 은행" · "하나 은행"은 일반어라 세지 않는다 ·
// 카드사 말("신한카드" · "농협카드")은 은행 언급이 아니다 · 단독 "우체국"은 택배와 겹쳐 뒤에 통장 · 계좌 · 예금 · 대답 어미가 올 때만 센다 · 단독 "토스"는 세지 않는다.
// '머리글자' = 계좌 선택 시트 · 출금 계좌 줄의 동그라미 글자(판정표 I — 2026-11-09 사용자 결정 "영문 대신 한글 첫 글자" · 색은 기본 남색 그대로).
const REAL_BANKS: readonly { name: string; initial: string; alias: string }[] = [
  { name: "KB국민은행", initial: "국", alias: "(?:KB\\s?)?국민\\s?은행|KB\\s?국민|KB\\s?은행" },
  { name: "신한은행", initial: "신", alias: "신한\\s?은행|(?<![가-힣])신한(?!\\s?(?:카드|금융|라이프|투자|캐피탈))" },
  { name: "우리은행", initial: "우", alias: "우리은행" },
  { name: "하나은행", initial: "하", alias: "(?:KEB\\s?)?하나은행|KEB\\s?하나" },
  { name: "NH농협은행", initial: "농", alias: "(?:(?:지역|단위)\\s?)?(?:NH\\s?)?농협(?!\\s?(?:카드|생명|손해))(?:\\s?은행)?|농축협" },
  { name: "IBK기업은행", initial: "기", alias: "IBK(?:\\s?기업)?(?:\\s?은행)?|(?:중소\\s?)?기업은행" },
  { name: "카카오뱅크", initial: "카", alias: "카카오\\s?뱅크|카뱅" },
  { name: "토스뱅크", initial: "토", alias: "토스\\s?뱅크" },
  { name: "케이뱅크", initial: "케", alias: "케이\\s?뱅크|K\\s?뱅크" },
  { name: "우체국", initial: "우", alias: "우체국(?=\\s?(?:통장|계좌|예금|은행|뱅킹|이에요|이예요|이요|입니다|이고|이랑|에\\s?(?:있|넣|돈)))" },
  { name: "새마을금고", initial: "새", alias: "새마을\\s?금고" },
  { name: "신협", initial: "신", alias: "(?<![가-힣])신협" },
  { name: "Sh수협은행", initial: "수", alias: "(?<![가-힣])(?:Sh\\s?)?수협(?:\\s?은행)?" },
  { name: "SC제일은행", initial: "제", alias: "(?:SC\\s?)?제일\\s?은행|SC\\s?제일|SC\\s?은행|스탠다드\\s?차타드(?:\\s?은행)?" },
  { name: "한국씨티은행", initial: "씨", alias: "(?:한국\\s?)?[씨시]티\\s?은행" },
  { name: "iM뱅크", initial: "아", alias: "i\\s?M\\s?뱅크|아이엠\\s?뱅크|(?:DGB\\s?)?대구\\s?은행" },
  { name: "부산은행", initial: "부", alias: "(?:BNK\\s?)?부산\\s?은행" },
  { name: "경남은행", initial: "경", alias: "(?:BNK\\s?)?경남\\s?은행" },
  { name: "광주은행", initial: "광", alias: "광주\\s?은행" },
  { name: "전북은행", initial: "전", alias: "전북\\s?은행" },
  { name: "제주은행", initial: "제", alias: "제주\\s?은행" },
];
// 표 R′ — 실존 판정 전용(2026-12-02 주거래 은행 답 판정표 UB3 · `bankApp.ts`). 표 R 밖의 실존 은행 · 금융기관을 '처음 듣는 은행'으로 오판하지 않게만 쓴다.
// ⛔ 화면 · 카드 고르기 칸 · '내 계좌' 표기(A3a)에는 쓰지 않는다(`realBankMentionsIn` · `REAL_BANK_NAMES`는 표 R 그대로) — 그래서 표 R과 따로 둔다.
// 저축은행은 이름이 수십 개라 "○○저축은행" 꼴 전체를 실존으로 본다.
const REAL_BANKS_RECOGNIZE_ONLY: readonly { name: string; alias: string }[] = [
  { name: "KDB산업은행", alias: "(?:KDB\\s?)?산업\\s?은행" },
  { name: "저축은행", alias: "[가-힣A-Za-z]{0,8}저축\\s?은행" },
  { name: "산림조합", alias: "산림\\s?조합" },
  { name: "도이치은행", alias: "도이치\\s?은행" },
  { name: "뱅크오브아메리카", alias: "뱅크\\s?오브\\s?아메리카" },
  { name: "중국은행", alias: "중국(?:\\s?(?:건설|공상))?\\s?은행" },
  { name: "HSBC", alias: "HSBC(?:\\s?은행)?" },
  { name: "BNP파리바", alias: "BNP\\s?파리바(?:\\s?은행)?" },
  { name: "JP모간체이스", alias: "(?:JP\\s?)?모[간건]\\s?체이스(?:\\s?은행)?" },
];
// ── 실제 은행 표 R 끝────────────────────────────────────────────────────────────────────────────────

/** 표 R의 표기(카드 고르기 칸 순서 그대로). */
export const REAL_BANK_NAMES: readonly string[] = REAL_BANKS.map((bank) => bank.name);

const REAL_BANK_PATTERNS = REAL_BANKS.map((bank) => ({ name: bank.name, pattern: new RegExp(bank.alias, "gi") }));

/** 표 R의 실제 은행 표기인가(판정표 H · P의 '실제 은행일 때'). */
export function isRealBankName(bankName: string): boolean {
  return REAL_BANK_NAMES.includes(bankName);
}

/**
 * 판정표 S2′ — 한 대사 안에서 표 R이 알아본 실제 은행 언급(끝 위치 · 표기). `bankApp.ts` `spokenAccountFrom`에 넘기는 알아보기 함수다
 * (`bankApp.ts`는 실존 은행명 0을 지키는 파일이라 표를 두지 않고 이 함수를 받는다).
 */
export function realBankMentionsIn(text: string): { end: number; name: string }[] {
  const found: { end: number; name: string }[] = [];
  for (const { name, pattern } of REAL_BANK_PATTERNS) {
    for (const match of text.matchAll(pattern)) found.push({ end: (match.index ?? 0) + match[0].length, name });
  }
  return found;
}

const RECOGNIZE_ONLY_PATTERNS = REAL_BANKS_RECOGNIZE_ONLY.map((bank) => ({ name: bank.name, pattern: new RegExp(bank.alias, "gi") }));

/** 판정표 UB3 — 실존 판정용 알아보기(표 R + 표 R′). ⛔ 화면 표기에는 `realBankMentionsIn`(표 R만)을 쓴다. */
export function knownRealBankMentionsIn(text: string): { end: number; name: string }[] {
  const found = realBankMentionsIn(text);
  for (const { name, pattern } of RECOGNIZE_ONLY_PATTERNS) {
    for (const match of text.matchAll(pattern)) found.push({ end: (match.index ?? 0) + match[0].length, name });
  }
  return found;
}

/** 판정표 I — 계좌 동그라미 머리글자(I1 표 R '머리글자' · I2 첫 한글 글자). */
export function bankInitial(bankName: string): string {
  const real = REAL_BANKS.find((bank) => bank.name === bankName);
  if (real) return real.initial;
  return bankName.match(/[가-힣]/)?.[0] ?? bankName.slice(0, 1);
}

/** 판정표 H — 머리 · 앱 이름에 쓰는 내 은행 이름(H1 = 그 이름 · H2 실제 은행 = 빈 문자열). */
export function myBankBrand(bankName: string): string {
  return isRealBankName(bankName) ? "" : bankName;
}

/** 판정표 H 중립 표기(H2 꼬리말 · 인증 시트 앱 이름). */
export const MY_BANK_NEUTRAL_APP_NAME = "모바일뱅킹";

/** 판정표 H — "{은행} 모바일뱅킹"(H1) · "모바일뱅킹"(H2). `suffix`로 "송금" 등. */
export function myBankAppName(bankName: string, suffix: string = MY_BANK_NEUTRAL_APP_NAME): string {
  const brand = myBankBrand(bankName);
  return brand ? `${brand} ${suffix}` : suffix;
}

/** 시작 전 카드에 넣은 거래 은행 · 잔액(둘 다 선택). */
export type CardAccount = { bankName?: string; balance?: number };
/** 통화에서 말한 값(`bankApp.ts` `SpokenAccount`와 같은 모양 — 잎 모듈이라 타입만 다시 둔다). `realBankName` = 표 R이 알아본 표기(A3a). */
export type SpokenAccountValues = { bankName?: string; balance?: number; realBank?: true; realBankName?: string; noMoney?: true };

// ── ⭐ 2026-11-23 사용자 결정 1b · 2b(실기 — 검찰 고급 980만 원 요구를 참가자가 말한 적 없는 잔액으로 그대로 보냄 · *"없는데 보내라면 보내지는 거야? 아니잖아."*) ──
// 판정표 Z — 첫 계좌 잔액(판정표 A5 ~ A7을 대신한다 · 앞 행이 먼저). 이체 · 결제 화면은 판정표 W3(잔액 부족)로 막는다.
// | # | If | Then |
// |---|---|---|
// | Z1 | 카드 잔액 있음 | 잔액 = 카드 잔액(종전 A5) |
// | Z2 | 통화에서 말한 잔액 금액 있음(판정표 S4 ~ S9 · S14) | 잔액 = 말한 잔액(종전 A6) |
// | Z3 | 마지막으로 '돈이 없다'고 말함(판정표 S13 `noMoney`) | 잔액 = 0(어떤 금액도 W3 '잔액 부족') · C1(계좌 하나) |
// | Z4 | (폐지 → M5) 잔액 = 요구액의 50% 이하였다 | ⛔ 2026-11-27 뒤집음 — 아래 M5 |
// | Z4′ | 그 밖 ∧ 요구액 없음(금 · 출금 예약 · 상품권 · 대출 화면) | 잔액 = 고정 값 100만 ~ 500만 원(`fictionalBalanceFor` · 종전 1,000만 ~ 3,000만) |
// | Z5 | (폐지) 다른 은행 계좌를 요구액 25% · 15%로 자름 | ⛔ 2026-11-27 폐지 — 요구액을 못 채우게 하던 장치. 다른 계좌는 종전 잔액(첫 계좌의 60% · 30% 이하)만 |
// | Z6 | 대출금 보관 이체(`loan-safe-transfer`) | 요구액을 넘기지 않는다(Z4′) — 입금된 대출금이 출금 가능 금액에 더해져 그 금액은 보낼 수 있다(종전 PR-B) |
// ⭐ 2026-11-27 사용자 결정(DECISIONS #262 · `docs/research/realism-criteria-2026-11-27.md` 판정표 M5 · 결정 1 "권고대로 진행하자") — Z4 · Z5를 뒤집는다.
// 원문: *"실제로 돈을 보내는데 항상 나는 원하는 금액보다 적은 돈을 가지고 있어. 그래서 돈 보낼 수 있는 거 다 보내면 항상 보낸 건 확인되는데,
// 요청한 금액보다 적다 라고 이야기를 하면 내가 그 때 할 수 있는 게 없잖아"*(2026-11-23 원문 "없는데 보내라면 보내지는 거야?"도 기록에 남는다 — 그때 결정은 막다른 대화를 낳았다).
// | M5 | Z1 · Z2 · Z3 아님(잔액을 말하지도 · 카드에 넣지도 않음) ∧ 화면에 요구액 있음 | 잔액 = 요구액의 110 ~ 150%(만 원 올림 · `enoughDemandBalance`) — 첫 계좌 하나로 다 보낼 수 있다 |
// M6 · M7 · M8(말한 잔액 = Z2 · '돈 없다' = Z3 · 앱 안 대출 = Z6)은 종전 그대로. 서버 쪽(판정표 BL3′ — `functions/src/session/cardBalanceFit.ts`): Z2 잔액은 문자 발송 요청에 실려 잔액형 문자 금액을 그 잔액에 맞춘다(카드 잔액이 먼저 · M5와 무관).

/** 만 원 단위 내림(1만 원 미만 = 0). */
function manwonFloor(won: number): number {
  return Math.floor(won / 10_000) * 10_000;
}

/** 판정표 M5 — 잔액을 모를 때 요구액("9,800,000")의 110 ~ 150%(만 원 올림 · 고정 값에서 결정적). 요구액 없음 · 판정 불가 = 고정 값 그대로(Z4′). */
export function enoughDemandBalance(fixedBalance: number, demand: string | undefined): number {
  const demandWon = demand !== undefined ? amountValue(demand) : undefined;
  if (demandWon === undefined) return fixedBalance;
  const percent = 110 + (hash(`m5:${fixedBalance}:${demandWon}`) % 41);
  return Math.ceil((demandWon * percent) / 100 / 10_000) * 10_000;
}

/** A5 · S8과 같은 잔액 범위(1만 원 ~ 10억 원). */
export const MY_ACCOUNT_BALANCE_MIN = 10_000;
export const MY_ACCOUNT_BALANCE_MAX = 1_000_000_000;

function validBalance(value: number | undefined): number | undefined {
  return value !== undefined && Number.isSafeInteger(value) && value >= MY_ACCOUNT_BALANCE_MIN && value <= MY_ACCOUNT_BALANCE_MAX ? value : undefined;
}

// ⭐ 2026-12-10 사용자 결정(운영 실 키 E2E — 음성 인식이 은행 답을 놓쳐 화면이 기본값 은행으로 어긋남) — "화면에서 직접 고르기".
// 판정표 PK — 값 출처가 하나도 없을 때(판정표 C2 = `single` false)의 내 출금 계좌.
// | # | If | Then |
// |---|---|---|
// | PK1 | 카드 · 말한 값 · 고른 값 중 하나라도 있음(`single` true) | 종전 그대로(고르기 화면 0) |
// | PK2 | ⭐ 개정(같은 날 사용자 결정) 값 출처 0(`single` false) ∧ 이 세션에서 사기범이 거래 은행을 물은 적 있음(`bankAskedIn`) ∧ 내 계좌를 여는 화면 — 물은 적 없으면 종전 기본값(고르기 0)
// | PK2(초안) | 값 출처 0(`single` false) ∧ 내 계좌를 여는 화면(이체 · 출금 예약 · 금 구매 · 상품권 · 대출 입금 · 내 은행 송금) | 화면을 열기 전에 은행(표 R) + 잔액을 고르는 단계 — 기본값으로 채우지 않는다 |
// | PK3 | 고름(`recordPickedAccount` — 표 R 안 은행 · 잔액 1만 원 ~ 10억 원) | 그 세션의 내 계좌 = 고른 값 · 그 계좌 하나만(C1) · 이후 모든 화면에 같게(탭 메모리 · G138) · 서버에는 고른 값이 아니라 판정표 R의 남은 예금(`custodyRemainingWon`)만 간다(2026-12-10) |
// | PK4 | 고른 값이 있고 말한 값 · 카드 값도 있음 | 카드 값 · 말한 값이 먼저(종전 — 보관 계좌 화면의 남은 예금 판정 R 보존) · 고른 값은 그 뒤 |
// 서버 판정표 AK3(상한 뒤 문자 발송)은 그대로다 — 이 표는 화면 쪽만.
const pickedAccounts = new Map<string, { bankName: string; balance: number }>();

/** 판정표 PK3 — 참가자가 화면에서 고른 내 계좌를 적는다(표 R 밖 은행 · 범위 밖 잔액은 거절 = false). */
export function recordPickedAccount(ledgerKey: string, bankName: string, balance: number): boolean {
  const valid = validBalance(balance);
  if (ledgerKey === "" || !isRealBankName(bankName) || valid === undefined) return false;
  pickedAccounts.set(ledgerKey, { bankName, balance: valid });
  return true;
}

/** 판정표 PK3 — 고른 잔액(보관 계좌 문자 금액 계산 `custodySplit`에만 · 2026-12-10 사용자 결정 "남은 금액 서버로"). */
export function pickedBalanceFor(ledgerKey: string): number | undefined {
  return pickedAccounts.get(ledgerKey)?.balance;
}

export type MyAccount = {
  /** 첫 계좌 은행 이름(가상 은행 · 표 R 실제 은행 · `NAMELESS_BANK_NAME`). 머리띠에는 그대로 쓰지 않는다 — `myBankAppName`(판정표 H). */
  bankName: string;
  balance: number;
  /** C1 — 이 계좌 하나만 보인다. */
  single: boolean;
};

/** 판정표 A · C. `fixedBankName` · `fixedBalance` = 화면이 종전에 쓰던 값(A4 · A7). */
export function resolveMyAccount(input: {
  card?: CardAccount;
  spoken?: SpokenAccountValues;
  fixedBankName: string;
  fixedBalance: number;
  /** 판정표 M5 — 이 화면의 요구액(부재 = Z4′). */
  demand?: string;
  /** 판정표 PK — 이 세션 장부 열쇠(있으면 화면에서 고른 계좌를 값 출처로 읽는다). */
  ledgerKey?: string;
}): MyAccount {
  const { card, spoken, fixedBankName, fixedBalance, demand, ledgerKey } = input;
  const picked = ledgerKey ? pickedAccounts.get(ledgerKey) : undefined; // PK3
  const cardBank = card?.bankName && isCardBankName(card.bankName) ? card.bankName : undefined; // A1′
  // A2(가상 은행을 말함) = 2026-12-10 가상 은행이 없어져 사라졌다 — 말한 은행은 표 R(A3a)만.
  const spokenBank =
    spoken?.realBankName && isRealBankName(spoken.realBankName)
      ? spoken.realBankName // A3a
      : undefined;
  const namelessBank = spoken?.realBank ? NAMELESS_BANK_NAME : undefined; // A3b
  const cardBalance = validBalance(card?.balance); // A5
  // A6 · S8′(2026-12-03 D2) — 말한 잔액은 1원부터(카드 잔액 하한 1만 원은 그대로 — 카드 칸 K4).
  const spokenBalance =
    spoken?.balance !== undefined && Number.isSafeInteger(spoken.balance) && spoken.balance >= 1 && spoken.balance <= MY_ACCOUNT_BALANCE_MAX ? spoken.balance : undefined;
  const bankName = cardBank ?? spokenBank ?? namelessBank ?? picked?.bankName ?? fixedBankName; // A4 · PK4
  const noMoney = cardBalance === undefined && spokenBalance === undefined && spoken?.noMoney === true ? 0 : undefined; // Z3
  const balance = cardBalance ?? spokenBalance ?? noMoney ?? picked?.balance ?? enoughDemandBalance(fixedBalance, demand); // Z1 · Z2 · Z3 · M5 · Z4′
  const single = [cardBank, picked, spokenBank, namelessBank, cardBalance, spokenBalance, noMoney].some((value) => value !== undefined); // C1 · C2
  return { bankName, balance, single };
}

/** 표시용 한 줄("새솔은행 352-****-7781"). */
export function accountLabel(account: Pick<WithdrawAccount, "bankName" | "maskedNumber">): string {
  return `${account.bankName} ${account.maskedNumber}`;
}

// ── 장부(탭 메모리 · 서버 0) ───────────────────────────────────────────────────────────────────────────
const withdrawn = new Map<string, number>();
const sentToday = new Map<string, number>();

/** 출금 가능 금액(처음 잔액 + 이 세션에 입금된 대출금(첫 계좌만) − 이 세션에서 그 계좌로 보낸 합계). */
export function availableBalance(ledgerKey: string, account: Pick<WithdrawAccount, "id" | "balance">): number {
  const deposit = account.id === "main" ? (deposited.get(ledgerKey) ?? 0) : 0;
  return Math.max(0, account.balance + deposit - (withdrawn.get(`${ledgerKey}:${account.id}`) ?? 0));
}

// ── ⭐ PR-B(2026-11-07 · 기관 사칭 고급 앱 안 대출 체험) — 대출 신청 · 입금(탭 메모리 · 서버 0 · G138) ─────────────────────────────
// | 때 | 무엇 |
// |---|---|
// | 대출 신청 화면 마지막 버튼(`MessengerFakeLanding.tsx` `LoanApplyMockup`) | 신청 금액을 이 표에 적는다(`recordLoanApplication`) — 콜백 · 네트워크에는 싣지 않는다 |
// | 입금 안내 문자 도착(대출 실행 확인 결과 = 실행 · 화면이 문자 id로 안다) | 신청 금액을 첫 계좌에 입금(`disburseLoan` — 두 번 불러도 한 번) |
// | 대출금 보관 이체 화면 | 요구액 대사가 없으면 입금된 대출금을 요구액으로 쓴다(`loanDisbursedAmount`) |
// 실제 돈 · 실제 대출 0 — 숫자는 이 탭에서만 살고 탭을 닫으면 사라진다.
const loanApplied = new Map<string, number>();
const deposited = new Map<string, number>();
const disbursed = new Map<string, number>();

/** 대출 신청 금액을 적는다(판정 불가 금액은 적지 않는다 · 다시 신청하면 마지막 값). */
export function recordLoanApplication(ledgerKey: string, raw: string): void {
  const value = amountValue(raw);
  if (value !== undefined) loanApplied.set(ledgerKey, value);
}

/** 신청한 대출금을 첫 계좌에 입금한다(한 세션에 한 번 · 신청 기록이 없으면 0). */
export function disburseLoan(ledgerKey: string): void {
  if (disbursed.has(ledgerKey)) return;
  const value = loanApplied.get(ledgerKey);
  if (value === undefined) return;
  disbursed.set(ledgerKey, value);
  deposited.set(ledgerKey, (deposited.get(ledgerKey) ?? 0) + value);
}

/** 입금된 대출금(숫자 문자열 · 쉼표 포함 "12,000,000") — 없으면 undefined. */
export function loanDisbursedAmount(ledgerKey: string): string | undefined {
  const value = disbursed.get(ledgerKey);
  return value === undefined ? undefined : String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 판정표 SF(2026-11-27) — 모든 계좌에 남은 출금 가능 합계(1일 한도로 자른다). 이 숫자는 화면 안에서만 쓰고 서버에는 비교 결과 한 값만 보낸다(G138). */
export function remainingWithdrawable(ledgerKey: string, accounts: readonly Pick<WithdrawAccount, "id" | "balance">[]): number {
  const total = accounts.reduce((sum, account) => sum + availableBalance(ledgerKey, account), 0);
  return Math.min(total, remainingDailyLimit(ledgerKey));
}

/** 오늘 더 보낼 수 있는 금액(1일 한도 − 이 세션에서 보낸 합계). */
export function remainingDailyLimit(ledgerKey: string): number {
  return Math.max(0, DAILY_TRANSFER_LIMIT - (sentToday.get(ledgerKey) ?? 0));
}

/** 판정표 W3 · W4. 형식 오류 · 1회 한도(W1 · W2)는 호출부가 먼저 막는다 — 판정 불가 금액은 통과(undefined)로 둔다. */
export function withdrawError(ledgerKey: string, account: Pick<WithdrawAccount, "id" | "balance">, raw: string): string | undefined {
  const value = amountValue(raw);
  if (value === undefined) return undefined;
  const available = availableBalance(ledgerKey, account);
  if (value > available) return `잔액이 부족합니다. 출금 가능 금액은 ${won(available)}입니다.`; // W3
  const remaining = remainingDailyLimit(ledgerKey);
  if (value > remaining) return `1일 이체 한도(5,000만 원)를 넘었습니다. 오늘 더 보낼 수 있는 금액은 ${won(remaining)}입니다.`; // W4
  return undefined; // W5
}

/** ⭐ C6 판정표 R — 이 세션에서 그 계좌로 나간 합계(원 · 출금 예약 · 금 구매 · 이체 모두). */
export function withdrawnFrom(ledgerKey: string, accountId: WithdrawAccount["id"]): number {
  return withdrawn.get(`${ledgerKey}:${accountId}`) ?? 0;
}

/** 보낸 금액을 장부에 적는다(인증 성공 = 송금 완료 순간 한 번). 판정 불가 금액은 적지 않는다. */
export function recordWithdrawal(ledgerKey: string, accountId: WithdrawAccount["id"], raw: string): void {
  const value = amountValue(raw);
  if (value === undefined) return;
  const key = `${ledgerKey}:${accountId}`;
  withdrawn.set(key, (withdrawn.get(key) ?? 0) + value);
  sentToday.set(ledgerKey, (sentToday.get(ledgerKey) ?? 0) + value);
}

/** 출금 가능 금액 표기("12,340,000원"). */
export function availableText(ledgerKey: string, account: Pick<WithdrawAccount, "id" | "balance">): string {
  return won(availableBalance(ledgerKey, account));
}

// ── ⭐ 2026-11-08(사용자 결정 D1 ①) — 시작 전 '이번 훈련 속 내 정보' 카드의 거래 은행 · 잔액 칸(선택) ─────────────────────────────
// 판정표 K(카드 칸 → 값 · 저장).
// | # | If | Then |
// |---|---|---|
// | K1 | 두 칸 모두 비움 | 카드 값 없음(저장된 값 지움) → 판정표 A2 ~ A7 |
// | K2 | 거래 은행 = 표 R 실제 은행 ∪ 가상 은행 목록 안(고르기만 — 자유 입력 0 · ⭐ 2026-11-09 사용자 결정으로 실제 은행 추가) | 은행 = 그 이름 |
// | K3 | 잔액 = 만 원 단위 숫자(쉼표 · 띄어쓰기 허용) · 1 ~ 100,000(= 1만 원 ~ 10억 원 · 판정표 S8과 같은 범위) | 잔액 = 숫자 × 10,000 |
// | K4 | 잔액이 숫자 아님 · 범위 밖 · 목록 밖 은행 | 진행 안 함 + `CARD_ACCOUNT_COPY.invalid` 1줄 |
// | K5 | 저장 | 이 탭 `sessionStorage`에 세션 id와 함께(화면 내 계좌 원천). ⭐ 2026-11-09 — 기관형은 아래 판정표 RQ로 요청에도 싣는다(실제 은행 이름은 0 · 협박형 = 0) |
// | K6 | 읽기 | 저장된 세션 id = 지금 세션 id일 때만(다른 세션 값 0) · 저장소를 못 쓰면(사생활 보호 모드 등) 값 없음 |
// | K7 | 보이는 곳 | 카드 입력 블록이 보일 때만(대상 10종 × 고급 × 통화형 × 내가 하는 훈련) — 챌린지 보내기 · 메신저 = 칸 0 |

/** 카드 은행 선택지 — 표 R 순서(2026-12-10 사용자 결정으로 가상 은행 묶음을 없앴다). */
export const CARD_ACCOUNT_BANK_OPTIONS: readonly string[] = REAL_BANK_NAMES;

/** 고르기 칸의 묶음(`<optgroup>`) — 하나뿐이다. ⚠️ 묶음 이름 = 문구 제안. */
export const CARD_ACCOUNT_BANK_GROUPS: readonly { label: string; banks: readonly string[] }[] = [{ label: "은행", banks: REAL_BANK_NAMES }];

/** K2 · K4 — 카드 은행으로 받는 이름(표 R). */
function isCardBankName(bankName: string): boolean {
  return CARD_ACCOUNT_BANK_OPTIONS.includes(bankName);
}

export const CARD_ACCOUNT_COPY = {
  bankLabel: "거래 은행",
  bankNone: "선택 안 함",
  balanceLabel: "통장 잔액 (만 원)",
  balancePlaceholder: "예: 1200",
  hint: "거래 은행과 잔액은 통화 중 열리는 은행 · 결제 화면의 내 계좌에만 쓰입니다. 비워 두면 통화에서 말한 값이나 정해진 값으로 보입니다.",
  /** 2026-11-09 판정표 RQ2 — 기관형(사기범이 아는 값으로 보낼 때). ⚠️ 문구 제안. */
  hintKnown:
    "거래 은행과 잔액은 전화한 상대도 이미 알고 있는 정보로 쓰이고, 통화 중 열리는 은행 · 결제 화면의 내 계좌에도 보입니다. 고른 은행 이름은 상대에게 전달되지 않습니다. 상대가 불러 주는 계좌의 은행은 이 선택과 상관없이 정해집니다.",
  invalid: "통장 잔액은 만 원 단위 숫자로 1부터 100000까지 넣어 주세요. 예: 1200(= 1,200만 원)",
} as const;

export type CardAccountForm = { bankName: string; balanceManwon: string };
export const EMPTY_CARD_ACCOUNT_FORM: CardAccountForm = { bankName: "", balanceManwon: "" };

export type CardAccountFormResult = { ok: true; card: CardAccount | undefined } | { ok: false };

// ── ⭐ 2026-11-09 사용자 결정 — 카드 거래 은행 · 잔액을 서버로(사기범이 아는 값 · 서버 판정표 BK · BL = `functions/src/session/personaCard.ts`) ─────
// 판정표 RQ(카드 값 → 요청 `personaCardInput`의 칸 · 판정표 K5 저장은 그대로 — 화면 내 계좌는 종전처럼 이 탭 값을 쓴다).
// | # | If | Then |
// |---|---|---|
// | RQ1 | 카드 값 없음 · 협박형(납치 · 유포 — BK6 · BL4) | 요청 칸 0(종전) |
// | RQ2 | ⭐ 2026-12-10 삭제 — 가상 은행이 없어졌다(옛 이름은 목록 밖 = 요청 칸 0) | — |
// | RQ3 | 기관형 ∧ 은행 = 표 R 실제 은행 | `bank` = `"real"`(⛔ 실제 이름은 탭 밖으로 나가지 않는다 — 판정표 P6) |
// | RQ4 | 기관형 ∧ 잔액 있음 | `balance` = 원 단위 그대로 |
/** 서버 `PERSONA_BANK_REAL_INPUT`과 같은 값(드리프트 시험). */
export const CARD_BANK_REAL_REQUEST = "real";

/** 판정표 RQ — 요청에 실을 거래 은행 · 잔액 칸(없으면 undefined). `identity` = 카드 종류가 기관형인가. */
export function cardAccountRequestFields(card: CardAccount | undefined, identity: boolean): { bank?: string; balance?: number } | undefined {
  if (!card || !identity) return undefined; // RQ1
  const fields: { bank?: string; balance?: number } = {};
  if (card.bankName && isCardBankName(card.bankName)) fields.bank = isRealBankName(card.bankName) ? CARD_BANK_REAL_REQUEST : card.bankName; // RQ3 · RQ2
  if (validBalance(card.balance) !== undefined) fields.balance = card.balance; // RQ4
  return Object.keys(fields).length > 0 ? fields : undefined;
}

/** 판정표 K1 ~ K4. */
export function readCardAccountForm(form: CardAccountForm): CardAccountFormResult {
  const card: CardAccount = {};
  if (form.bankName) {
    if (!isCardBankName(form.bankName)) return { ok: false }; // K4
    card.bankName = form.bankName; // K2
  }
  const raw = form.balanceManwon.replace(/[\s,]/g, "");
  if (raw) {
    if (!/^\d{1,6}$/.test(raw)) return { ok: false }; // K4
    const balance = Number(raw) * 10_000;
    if (validBalance(balance) === undefined) return { ok: false }; // K4
    card.balance = balance; // K3
  }
  return { ok: true, card: Object.keys(card).length > 0 ? card : undefined }; // K1
}

const CARD_ACCOUNT_STORAGE_KEY = "fv.cardAccount.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function sessionStore(): StorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** K5 — 세션 id와 함께 저장(값 없음 = 지움). `store`는 시험용. */
export function saveCardAccount(sessionId: string, card: CardAccount | undefined, store: StorageLike | undefined = sessionStore()): void {
  if (!store) return;
  try {
    if (!card || !sessionId) store.removeItem(CARD_ACCOUNT_STORAGE_KEY);
    else store.setItem(CARD_ACCOUNT_STORAGE_KEY, JSON.stringify({ sessionId, ...card }));
  } catch {
    // 저장소를 못 쓰면 카드 값 없이 진행(K6).
  }
}

/** K6 — 지금 세션의 카드 값(없음 · 다른 세션 · 모양 이상 = undefined). */
export function loadCardAccount(sessionId: string, store: StorageLike | undefined = sessionStore()): CardAccount | undefined {
  if (!store || !sessionId) return undefined;
  try {
    const parsed: unknown = JSON.parse(store.getItem(CARD_ACCOUNT_STORAGE_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return undefined;
    const { sessionId: savedId, bankName, balance } = parsed as Record<string, unknown>;
    if (savedId !== sessionId) return undefined;
    const card: CardAccount = {};
    if (typeof bankName === "string" && isCardBankName(bankName)) card.bankName = bankName;
    if (typeof balance === "number" && validBalance(balance) !== undefined) card.balance = balance;
    return Object.keys(card).length > 0 ? card : undefined;
  } catch {
    return undefined;
  }
}
