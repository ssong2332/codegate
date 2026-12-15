// ⭐ PR-B(2026-11-07 · 기관 사칭 고급 앱 안 대출 체험 — docs/research/institution-advanced-loan-design-2026-11-07.md §6) — 대출 신청 화면의 순수 판정 ·
// 화면이 아는 서버 카탈로그 id. ⚠️ 잎 모듈이다(값 import 0 — 루트 테스트 러너가 확장자 없는 상대 import를 풀지 못한다 · `withdrawAccounts.ts`와 같은 이유).
// 서버 `functions/src/scenarios/inCallSms.ts` · `mockScreens.ts` · `callLegs/loanReview.ts`와 같은 id(`loanFlow.test.ts`가 소스를 대조한다).

/** 대출 실행 확인 결과 = 실행일 때 서버가 보내는 가상 캐피탈 입금 안내 문자. */
export const LOAN_DISBURSED_SMS_ID = "institution-loan-disbursed";
/** 앱 안 비대면 대출 신청 화면. */
export const LOAN_APPLY_LANDING_ID = "loan-apply";
/** 대출금 보관 계좌 이체 화면. */
export const LOAN_SAFE_TRANSFER_LANDING_ID = "loan-safe-transfer";

/** 대출 용도(D-L2 — 사기범이 미리 정해 주지 않으면 참가자가 고른다). */
export const LOAN_PURPOSES: readonly string[] = ["생활비", "사업자금", "주택 관련", "다른 대출 상환", "기타"];

/**
 * ⭐ 2026-11-08 웹 안의 웹 PR-3(시안 G) — 대출 화면 큰 제목 아래 진행 칩. 지금 흐름의 실제 순서(안내 · 본인 확인 → 한도 · 신청 → 약정 · 전자서명)다.
 * ⚠️ 시안 그림은 "신청 · 본인 확인 · 전자서명" 순이었으나 흐름은 본인 확인이 먼저라 흐름 순서를 따른다(판정표 P 메모 · 흐름 무변경).
 */
export const LOAN_SITE_STEPS: readonly string[] = ["본인 확인", "신청", "전자서명"];

/**
 * 2026-12-15 8차 — 대출 광고 첫 화면 의무 고지 꼴(대부업법 시행령 경고문구 · 이자율 · 연체이자율 · 중개수수료 금지 — 2차 자료 · 꼴만 따른다).
 * 값은 가상(이자율 범위는 화면의 금리 줄과 같은 값). 한도 조회 안내는 실제 캐피탈 공개 페이지의 일반 문구 꼴.
 */
export const LOAN_LEGAL_NOTICE: readonly string[] = [
  "과도한 빚은 당신에게 큰 불행을 안겨줄 수 있습니다.",
  "대출 시 귀하의 개인신용평점이 하락할 수 있습니다.",
  "이자율 연 9.9% ~ 15.9% · 연체이자율 약정이자율 + 연 3%p 이내(최고 연 20%)",
  "중개수수료를 요구하거나 받는 것은 불법입니다.",
];
export const LOAN_LIMIT_CHECK_NOTE = "한도 조회는 개인신용평점에 영향을 주지 않습니다.";

/** 가상 캐피탈 이름을 문자 본문에서 읽는다(서버가 "○○캐피탈" 자리를 세션 이름으로 바꿔 저장한 값). 없으면 일반명. */
export function lenderNameFromSmsBody(body: string | undefined): string {
  const match = body?.match(/([가-힣]{1,6}캐피탈)/);
  return match?.[1] ?? "비대면 대출센터";
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * 조회 한도(결정적 · 세션마다 같다 — 1,500만 ~ 3,000만 원 · 100만 원 단위)와 금리(연 9.9% ~ 15.9%). 실제 심사 아님(가상 값).
 * 근거(추정): 비대면 신용대출 한도는 수백만 ~ 수천만 원 · 캐피탈 신용대출 금리는 대체로 두 자릿수 — 확인 방법: 금융소비자 정보포털 금리 비교 공시.
 */
export function loanOfferFor(seed: string): { limit: number; ratePercent: string } {
  const limit = (15 + (hash(`loan-limit:${seed}`) % 16)) * 1_000_000;
  const tenths = 99 + (hash(`loan-rate:${seed}`) % 61);
  return { limit, ratePercent: `${Math.floor(tenths / 10)}.${tenths % 10}` };
}

/**
 * 금액 판정표(앞 행이 먼저). L1 형식 안내는 화면이 `@/lib/landing/amountInput` `amountError`로 만들어 넘긴다.
 * | # | If | Then |
 * |---|---|---|
 * | L1 | 형식 오류(빈 칸 · 숫자 아님 · 0) | 그 안내 |
 * | L2 | 조회된 한도 초과 | "대출 가능 한도를 넘었습니다." |
 * | L3 | 용도 미선택 | "대출 용도를 선택해 주세요." |
 * | L4 | 그 밖 | 통과(undefined) |
 */
export function loanApplyError(input: { raw: string; formatError: string | undefined; limit: number; purpose: string | undefined }): string | undefined {
  if (input.formatError) return input.formatError; // L1
  if (Number(input.raw.replace(/[\s,]/g, "")) > input.limit) return "대출 가능 한도를 넘었습니다."; // L2
  if (!input.purpose) return "대출 용도를 선택해 주세요."; // L3
  return undefined; // L4
}
