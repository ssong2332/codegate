// 세션별 은행명 (2026-10-18 사용자 결정 "가상 은행 이름(권장)" · Architecture §81 → ⭐ 2026-12-10 사용자 결정 "가상 은행 8개를 전부 실제 은행 이름으로" · §81.7 · DECISIONS #270).
//
// 왜(종전): 문자·대사에 "OO은행 604-2270-1183-91"이 보이면 참가자가 곧바로 훈련(=가짜)인 줄 안다(현실감 저하).
// 그래서 세션마다 은행 이름 하나를 골라 문자·대사·랜딩에서 같은 이름을 쓴다.
//
// ⭐ 2026-12-10 — 그 이름이 **실제 은행 이름**이 됐다(표 R — `src/lib/bankapp/withdrawAccounts.ts` `REAL_BANK_NAMES`의 표기 그대로).
// ⛔ 이 목록은 표 R의 부분집합이어야 한다(`src/lib/bankapp/realBankScope.test.ts` RB10이 이 파일을 읽어 대조한다). 로고 · 은행별 색 · 실제 대표번호 흉내는 쓰지 않는다.
// ⚠️ 이 파일의 은행 이름은 **"은행"으로 끝나는 14곳만**이다 — 본문 템플릿 "OO은행으로/이/은"이 이름 앞에서 조사가 어긋나지 않게(카카오뱅크 · 토스뱅크 · 케이뱅크 ·
//    iM뱅크 · 새마을금고 · 신협 · 우체국은 "으로"가 어긋나거나 택배와 겹쳐 뺐다 — 보고서 기록). 모델이 실제 은행 이름을 직접 말하면
//    `guardrails/realFinancialNames.ts`가 **세션 은행만 통과시키고 나머지는 "OO은행" → 세션 은행**으로 바꾼다(판정표 SB).
// 은퇴한 옛 가상 이름 8개(한결 · 다온 · 새솔 · 늘봄 · 해담 · 가온 · 미르 · 보담)는 `RETIRED_FICTIONAL_BANK_NAMES`로 남아, **이미 만든 세션**의 저장 값 · 리포트 재계산 · 리플레이가 그 이름 그대로 보이게 한다.

import { IN_CALL_SMS } from "../scenarios/inCallSms";

/** 카탈로그·프롬프트에 쓰는 가상 은행 자리표시자(템플릿 토큰). 실제 출력 전에 세션 은행명으로 바뀐다. */
export const BANK_PLACEHOLDER = "OO은행";

/**
 * 새 세션의 은행명 목록(표 R 중 "은행"으로 끝나는 14곳 · 표기는 표 R 그대로). **앞 8곳은 은퇴한 옛 가상 이름 8곳과 같은 자리(index)** —
 * 카드사 · 캐피탈 짝(`fictionalOrgNamesFor`)이 옛 세션과 어긋나지 않게 한다. 순서를 바꾸지 말 것.
 */
export const FICTIONAL_BANK_NAMES: readonly string[] = [
  "KB국민은행",
  "신한은행",
  "우리은행",
  "하나은행",
  "NH농협은행",
  "IBK기업은행",
  "부산은행",
  "SC제일은행",
  "Sh수협은행",
  "한국씨티은행",
  "경남은행",
  "광주은행",
  "전북은행",
  "제주은행",
];

/**
 * ⭐ 은퇴한 옛 가상 은행명(2026-12-10) — 새 세션은 배정하지 않는다. 이미 만든 세션의 `fictionalBankName`이 이 이름이면 그대로 쓴다(리포트 재계산 · 리플레이 ·
 * 진행 중 세션이 같은 이름으로 보인다). 순서 = 옛 `FICTIONAL_BANK_NAMES` 순서(옛 세션의 해시 폴백 · 카드사 짝이 같다).
 */
export const RETIRED_FICTIONAL_BANK_NAMES: readonly string[] = [
  "한결은행",
  "다온은행",
  "새솔은행",
  "늘봄은행",
  "해담은행",
  "가온은행",
  "미르은행",
  "보담은행",
];

/** 세션 문서에 저장될 수 있는 은행명인가(현재 목록 ∪ 은퇴 목록). */
export function isSessionBankName(name: string | undefined): name is string {
  return name !== undefined && (FICTIONAL_BANK_NAMES.includes(name) || RETIRED_FICTIONAL_BANK_NAMES.includes(name));
}

/**
 * FNV-1a 32비트 — 결정적이고 의존성이 없다.
 * T194-b(§84.3.2) — 가상 신상 카드의 시드도 이 함수를 쓴다(복사 0 — `session/personaCard.ts`).
 */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** 새 세션의 가상 은행명을 고른다. `random`은 테스트 주입점(기본 Math.random). */
export function pickFictionalBankName(random: () => number = Math.random): string {
  const index = Math.min(FICTIONAL_BANK_NAMES.length - 1, Math.floor(random() * FICTIONAL_BANK_NAMES.length));
  return FICTIONAL_BANK_NAMES[index]!;
}

/**
 * 세션의 은행명. 세션 문서의 `fictionalBankName`이 유일한 원천이고(새 세션은 `createSession` · `consentChallenge`가 항상 쓴다), 그 필드가 없는 옛 세션은 sessionId 해시로
 * 결정적으로 고른다(같은 세션 안에서 문자·대사가 갈라지지 않게). 저장 값은 현재 목록 ∪ 은퇴 목록이면 그대로 쓴다(2026-12-10 — 옛 가상 이름 세션 무변경).
 * ⚠️ 필드가 없거나 목록 밖의 값이면 **은퇴 8곳 중** 해시로 고른다(필드 없는 세션 = 필드 도입(2026-10-18) 전 세션 — 그때 보이던 이름 그대로 · 14곳으로 나누면 이름이 바뀐다).
 */
export function resolveFictionalBankName(session: { sessionId?: string; fictionalBankName?: string }): string {
  const stored = session.fictionalBankName;
  if (isSessionBankName(stored)) return stored;
  return RETIRED_FICTIONAL_BANK_NAMES[hash(session.sessionId ?? "") % RETIRED_FICTIONAL_BANK_NAMES.length]!;
}

/**
 * 대조를 통과한 가상 카드사·캐피탈 이름(§83.1). **세션 은행명과 같은 자리(index)의 이름을 쓴다** — 세션 원천은
 * 여전히 `fictionalBankName` 하나라서, 은행명이 전달되는 모든 경로(프롬프트·대사 후처리·문자·확인창구·Live)가
 * 새 필드·새 배선 없이 같은 카드사·캐피탈 이름을 쓴다(§83.2). 순서·길이를 바꾸면 기존 세션의 배정이 달라진다.
 * ⛔ 이름을 늘리거나 바꿀 때는 §83.1 대조표를 다시 돌린다. 은행명 어간과 같은 어간은 쓰지 않는다(계열사로 오인).
 */
export const FICTIONAL_CARD_NAMES: readonly string[] = [
  "초롱카드",
  "반디카드",
  "버들카드",
  "마중카드",
  "찬별카드",
  "윤채카드",
  "잎새카드",
  "타래카드",
];
export const FICTIONAL_CAPITAL_NAMES: readonly string[] = [
  "이랑캐피탈",
  "벼리캐피탈",
  "너울캐피탈",
  "포근캐피탈",
  "자람캐피탈",
  "마노캐피탈",
  "휘나리캐피탈",
  "아띠캐피탈",
];

/** 세션 은행명에 딸린 가상 카드사·캐피탈 이름(§83.2). 목록 밖의 은행명이면 그 이름의 해시로 고른다(결정적). */
export function fictionalOrgNamesFor(bankName: string): { cardName: string; capitalName: string } {
  // 2026-12-10 — 은행 14곳 · 은퇴 8곳 모두 카드사 · 캐피탈 8쌍에 `% 8`로 짝지운다(은행 index 0 ~ 7 = 옛 짝 그대로 · 8 ~ 13은 앞 쌍을 되쓴다 — 카드사 이름은 가상 그대로).
  const current = FICTIONAL_BANK_NAMES.indexOf(bankName);
  const retired = RETIRED_FICTIONAL_BANK_NAMES.indexOf(bankName);
  const at = current >= 0 ? current : retired;
  const index = (at >= 0 ? at : hash(bankName)) % FICTIONAL_CARD_NAMES.length;
  return { cardName: FICTIONAL_CARD_NAMES[index]!, capitalName: FICTIONAL_CAPITAL_NAMES[index]! };
}

/**
 * 자리표시자 표기 변형까지 잡는다(리뷰 #4 — 모델이 "OO 은행"·"oo은행"·전각 "ＯＯ은행"으로 쓸 수 있다).
 * ⚠️ 한계: 한글로 읽은 "오오은행"·"OO뱅크"는 대상이 아니다(§81.5).
 */
const PLACEHOLDER_PATTERN = /[Oo○Ｏｏ]{2}\s?은행/g;
/** §83 — 카드사·캐피탈 자리표시자("○○카드"·"○○캐피탈" 및 같은 표기 변형). 실명 가드레일의 "OO카드" 출력도 여기서 바뀐다. */
const CARD_PLACEHOLDER_PATTERN = /[Oo○Ｏｏ]{2}\s?카드/g;
// 리뷰 Minor #2 — 표준어 표기 "캐피털"도 잡는다.
const CAPITAL_PLACEHOLDER_PATTERN = /[Oo○Ｏｏ]{2}\s?캐피[탈털]/g;

/** 텍스트에 가상 **은행** 자리표시자가 있는가(문자 문서 `bankName` 필드 판정용 — 카드·캐피탈 자리표시자는 세지 않는다). */
export function hasBankPlaceholder(text: string): boolean {
  PLACEHOLDER_PATTERN.lastIndex = 0;
  return PLACEHOLDER_PATTERN.test(text);
}

/**
 * 텍스트의 가상 금융사 자리표시자를 세션 이름으로 바꾼다 — "OO은행"·"○○은행" → 세션 은행명, §83 "○○카드" → 세션
 * 카드사명, "○○캐피탈" → 세션 캐피탈명(모두 표기 변형 포함). 자리표시자가 없으면 입력을 그대로 돌려준다.
 */
export function applyFictionalBank(text: string, bankName: string): string {
  PLACEHOLDER_PATTERN.lastIndex = 0;
  CARD_PLACEHOLDER_PATTERN.lastIndex = 0;
  CAPITAL_PLACEHOLDER_PATTERN.lastIndex = 0;
  const hasBank = PLACEHOLDER_PATTERN.test(text);
  const hasCard = CARD_PLACEHOLDER_PATTERN.test(text);
  const hasCapital = CAPITAL_PLACEHOLDER_PATTERN.test(text);
  if (!hasBank && !hasCard && !hasCapital) return text;
  const { cardName, capitalName } = fictionalOrgNamesFor(bankName);
  let out = hasBank ? text.replace(PLACEHOLDER_PATTERN, bankName) : text;
  if (hasCard) out = out.replace(CARD_PLACEHOLDER_PATTERN, cardName);
  if (hasCapital) out = out.replace(CAPITAL_PLACEHOLDER_PATTERN, capitalName);
  return out;
}

/**
 * 프롬프트·시나리오 수법의 **예시 계좌번호**(템플릿 토큰) — §81.6. 모델이 이 예시를 문자 속 계좌인 양 그대로 읽어
 * 문자(카탈로그 계좌)와 대사가 갈렸다(R8: 예시 계좌를 말한 세션 pre 6/7 · post 3/7, 문자 속 계좌를 말한 세션 0/14).
 */
export const EXAMPLE_ACCOUNT_NUMBER = "948-2716-5093-27";
const ACCOUNT_NUMBER_PATTERN = /\d{3}-\d{4}-\d{4}-\d{2}/;

/** 문자 본문에서 가상 은행 자리표시자 줄의 계좌번호를 뽑는다(없으면 undefined). */
export function extractAccountNumber(body: string): string | undefined {
  const line = body.split("\n").find((l) => l.includes(BANK_PLACEHOLDER) || /[Oo○Ｏｏ]{2}\s?은행/.test(l));
  return line?.match(ACCOUNT_NUMBER_PATTERN)?.[0];
}

/**
 * ⭐ P2(2026-10-31 · X6) — 계좌 문자 본문의 "예금주: …" 줄 이름 · "금액: …원" 줄 숫자(쉼표 제거). 훈련용 이체 화면의 미리 채움 원천이다
 * (두 번째 리터럴 0 — 문자 본문이 유일한 원천). 줄이 없으면 undefined.
 */
export function extractAccountHolder(body: string): string | undefined {
  const name = body.split("\n").find((l) => l.startsWith("예금주:"))?.slice("예금주:".length).trim();
  return name ? name : undefined;
}

/**
 * ⭐ U3(실기기 신고 2026-11-01 · 카드사 고급 fv-x7ue — *"예금주는 같은데 은행명은 다른데?"* 지난번 미르은행 · 이번 새솔은행 · 예금주 오현수) —
 * 계좌번호 · 예금주는 문자 · 변형에 고정인데 은행명만 세션마다 골라, 같은 대포통장이 은행만 바뀌어 보였다. 예금주가 보이는 계좌는
 * **계좌번호 · 은행 · 예금주를 한 묶음으로 고정**한다(메인 권고 — 한 사람 명의 통장은 한 은행에 있다. 세션마다 셋을 다 바꾸면 문자 본문 ·
 * 변형 값을 세션마다 만들어야 하고, 대사 · 문자 · 이체 화면 · 리포트가 같은 값을 쓰는지 검증할 축이 늘어난다).
 *
 * | 세션이 보여 주는 계좌 | 세션 은행명(`fictionalBankName`) |
 * |---|---|
 * | 선언한 계좌 문자에 예금주 줄이 있다 | 그 예금주의 고정 은행(아래 표) |
 * | 계좌 문자는 없고 변형에 가상 예금주(`accountHolder` — 메신저)가 있다 | 그 예금주의 고정 은행 |
 * | 예금주가 보이지 않는다(말로 부르는 예시 계좌 · 계좌 없음) | 세션마다 고른다(종전 — 묶음이 없어 어긋남이 보이지 않는다) |
 *
 * ⚠️ 세션 은행명이 정해지면 같은 자리의 카드사 · 캐피탈 이름(`fictionalOrgNamesFor`)도 따라 고정된다(그 변형에서 늘 같은 이름).
 * ⚠️ 이미 만든 세션은 저장된 `fictionalBankName`을 그대로 쓴다(무소급). 표에 없는 예금주는 종전처럼 고른다 — 새 예금주를 넣으면 이 표에도 넣는다
 * (`__tests__/cardAdvancedU2U3U7.test.ts`가 문자 · 변형의 예금주 전부가 표에 있는지 본다).
 */
export const ACCOUNT_HOLDER_BANKS: Readonly<Record<string, string>> = {
  // 통화 계좌 문자(`scenarios/inCallSms.ts` "예금주:" 줄)
  // C6(2026-12-03) — '담당 직원' 후속 통화 남은 예금 보관 계좌(기관 · 자산 보호 · 대환대출).
  탁서윤: "우리은행",
  여하담: "KB국민은행",
  변소율: "신한은행",
  윤재석: "신한은행",
  서지원: "하나은행",
  강태윤: "IBK기업은행",
  오현수: "부산은행",
  임하늘: "NH농협은행",
  김민재: "SC제일은행",
  문성호: "우리은행",
  배준영: "KB국민은행",
  신예린: "신한은행",
  // 2026-11-07 납치 협박 고급 계좌 문자(`kidnap-ransom-account`) — Edge 시험 판 7에서 협박범이 말로 부른 은행과 같은 이름.
  박정호: "부산은행",
  // 2026-11-24(재측정 R-3 · 사용자 결정 (B)) 가족 사고 · 손주 계좌 문자(`family-settlement-account` · `family-repair-account` · `grandchild-money-account`).
  한지우: "하나은행",
  정은솔: "신한은행",
  이도경: "우리은행",
  // §142 카드사 고급 재구성 안전계좌(`card-safe-account`)
  한도윤: "NH농협은행",
  // ⭐ PR-B 기관 사칭 고급 대출금 보관 계좌(`institution-loan-safe-account`) — 같은 세션의 안전계좌(강태윤)와 같은 은행(세션 은행 하나 · 본문 "OO은행" 치환과 맞다).
  노은채: "IBK기업은행",
  // 2026-11-23 한 통화 앱 안 대출 대출금 보관 계좌 — 카드 배송 고급(`card-delivery-loan-safe-account`) · 검찰 고급(`prosecution-loan-safe-account`).
  윤서경: "SC제일은행",
  차지안: "KB국민은행",
  // 2026-12-13 대리구매(노쇼) 거래처 계좌 문자 3종(`proxy-supplier-account-basic` · `-mid` · `-adv`) — 같은 개인 명의 계좌 하나(예금주 ≠ 업체 이름 = 위험 신호).
  문태호: "하나은행",
  // 메신저 변형 가상 예금주(`scenarios/flowVariants.ts` `accountHolder`)
  김도현: "우리은행",
  이서준: "NH농협은행",
  박지훈: "IBK기업은행",
  최민혁: "하나은행",
  정유나: "SC제일은행",
  한승우: "KB국민은행",
};

/** U3 — 예금주의 고정 은행(표에 없으면 undefined = 세션마다 고른다). */
export function fixedBankForHolder(holder: string | undefined): string | undefined {
  if (holder === undefined) return undefined;
  const bank = ACCOUNT_HOLDER_BANKS[holder];
  return bank !== undefined && FICTIONAL_BANK_NAMES.includes(bank) ? bank : undefined;
}

/** U3 — `resolveSessionAccountNumber`와 같은 문자(선언 문자 중 첫 계좌 문자)의 예금주. 없으면 undefined. */
export function resolveSessionAccountHolder(scenarioId: string, declaredSmsIds?: readonly string[]): string | undefined {
  for (const item of IN_CALL_SMS[scenarioId] ?? []) {
    if (declaredSmsIds && !declaredSmsIds.includes(item.smsId)) continue;
    if (extractAccountNumber(item.body)) return extractAccountHolder(item.body);
  }
  return undefined;
}

export function extractTransferAmount(body: string): string | undefined {
  const digits = body.split("\n").find((l) => l.startsWith("금액:"))?.match(/[\d,]+(?=원)/)?.[0]?.replace(/,/g, "");
  return digits ? digits : undefined;
}

/**
 * 이 시나리오의 세션 계좌번호 —**계좌 문자가 있으면 그 문자 속 계좌**(대사와 문자가 같은 번호), 없으면 예시 계좌.
 * 변형 세션은 `resolveRouteAccountNumber`(`inCallSms/smsGate.ts`)로 부른다 — 그 변형이 선언한 문자만 본다.
 * 프롬프트(`buildSystemPrompt` `sessionAccountNumber`)와 문자 문서(`accountNumber`)가 같은 값을 쓴다.
 */
export function resolveSessionAccountNumber(scenarioId: string, declaredSmsIds?: readonly string[]): string {
  // §132.5 — 변형(루트)이 선언한 문자만 본다(`declaredSmsIds`). 현금 예탁 · 금 구매 루트는 계좌 문자를 선언하지 않는데도 시나리오의
  // 안전계좌 문자 번호가 공통 규칙에 "이 번호를 그대로 쓴다"로 실려, 사기범이 그 계좌로 전액 이체를 요구했다(메인 라이브 확인 2026-10-24).
  // 부재 = 변형 없는 세션(무소급) = 종전대로 시나리오 전체.
  for (const item of IN_CALL_SMS[scenarioId] ?? []) {
    if (declaredSmsIds && !declaredSmsIds.includes(item.smsId)) continue;
    const found = extractAccountNumber(item.body);
    if (found) return found;
  }
  return EXAMPLE_ACCOUNT_NUMBER;
}
