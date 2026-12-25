// 시나리오 목록 · 난이도 화면의 첫마디 인용(UX D-174 · D-175) — 붉은 펜 자리와, 목록 오른쪽의 "그 전화에서 받게 되는 것".
//
// ⭐ 펜 기준 한 줄 = **듣는 사람이 그 자리에서 확인할 수 없는 상대의 주장 한 곳**(누구라는 말 · 무슨 일이 생겼다는 말). 첫마디 글자 그대로여야 한다.
// ⭐ 그림 기준 한 줄 = **추천 난이도(중급)에서 실제로 받는 문자 · 화면 하나**. 글자는 `functions/src/scenarios/inCallSms.ts` · `mockScreens.ts` 그대로.
//    고급에서만 할 수 있는 시나리오는 흐름마다 받는 것이 달라 그림을 두지 않는다. 첫마디를 보이지 않는 시나리오(협박 · 부담 고지)는 여기 없다.
// ⚠️ 런타임 import 0 — 단위 시험(node 타입 제거)이 이 파일을 바로 읽는다.
// 시험 = `listPreview.test.ts`(부분 문자열 · 서버 원천 대조 · 빠진 시나리오 0).

export type ListObject =
  | { kind: "sms"; sender: string; line: string; big: string }
  | { kind: "transfer"; rows: readonly (readonly [label: string, value: string])[] }
  | { kind: "page"; headline: string; field: string };

export const LIST_PREVIEW: Readonly<Record<string, { pen: string; object?: ListObject }>> = {
  "institutional-impersonation": {
    pen: "범죄에 연루되어",
    object: { kind: "sms", sender: "02-0731-5402", line: "[본인확인] 인증번호", big: "048231" },
  },
  "bank-security-verify-scam": {
    pen: "비정상 출금 시도",
    object: { kind: "transfer", rows: [["옮길 금액", "4,120,000원"], ["보호계좌 번호", "100-2043-7788-21"]] },
  },
  "proxy-purchase-noshow": {
    pen: "시청 행사지원팀 주무관",
    object: { kind: "sms", sender: "010-0526-3817", line: "무전기 거래처 계좌", big: "4,800,000원" },
  },
  "tax-refund-scam": {
    pen: "미수령 환급금",
    object: { kind: "page", headline: "환급금 받으실 계좌를 등록해 주세요", field: "계좌번호" },
  },
  "loan-refinance-scam": {
    pen: "정부 지원 저금리",
    object: { kind: "sms", sender: "02-0785-6043", line: "상환 전용 계좌 안내", big: "1,850,000원" },
  },
  "card-company-impersonation": {
    pen: "고액 결제 시도",
    object: { kind: "sms", sender: "02-0762-4180", line: "[승인취소] 인증번호", big: "739104" },
  },
  "courier-customs-scam": {
    pen: "통관에서 보류되어",
    object: { kind: "page", headline: "수취인 정보가 일치하지 않아 통관이 보류되었습니다", field: "생년월일" },
  },
  "asset-protection-notice-call": { pen: "금융감독원입니다" },
  "family-accident-deepvoice": {
    pen: "나 사고 났어",
    object: { kind: "sms", sender: "010-0447-8815", line: "합의금 이 계좌로", big: "3,000,000원" },
  },
  "grandchild-impersonation": {
    pen: "폰이 고장 나서",
    object: { kind: "sms", sender: "010-1038-4472", line: "이 계좌로 보내주세요", big: "500,000원" },
  },
  "messenger-child-impersonation-kakao": { pen: "친구 폰으로 톡 보내" },
  "messenger-friend-loan-kakao": { pen: "부탁이 있어서" },
  "messenger-parcel-smishing-sms": { pen: "아래에서 고지서를 조회해 주세요" },
  "messenger-subsidy-smishing-sms": { pen: "정부 지원금 대상자" },
};

/** 첫마디에서 펜 자리가 든 문장 하나. 펜 자리가 없으면 첫마디 그대로. */
export function penSentence(opening: string, pen: string | undefined): string {
  if (!pen) return opening;
  return opening.split(/(?<=[.?!])\s+/).find((sentence) => sentence.includes(pen)) ?? opening;
}

/** 문장을 펜 자리 앞 · 펜 자리 · 뒤로 나눈다. 펜 자리가 없으면 [문장, "", ""]. */
export function splitAtPen(sentence: string, pen: string | undefined): readonly [string, string, string] {
  const at = pen ? sentence.indexOf(pen) : -1;
  return !pen || at < 0 ? [sentence, "", ""] : [sentence.slice(0, at), pen, sentence.slice(at + pen.length)];
}

/** 난이도 화면 — 고른 난이도에서 펜 자리의 말이 얼마나 잘 드러나는가 한 줄(UX D-175). */
export const PEN_LEVEL_NOTE = {
  voice: { beginner: "수상한 말이 쉽게 들립니다", intermediate: "수상한 말이 섞여 있습니다", advanced: "수상한 말을 알아채기 어렵습니다" },
  messenger: { beginner: "수상한 말이 쉽게 보입니다", intermediate: "수상한 말이 섞여 있습니다", advanced: "수상한 말을 알아채기 어렵습니다" },
} as const;
