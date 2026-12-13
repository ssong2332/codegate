// §142(카드사 고급 재구성 · Architecture.md §142.4) — 앱 안 다이얼 화면의 **번호부**(서버 카탈로그가 원천).
// 참가자가 건 번호가 어느 레그로 이어지는지 · 진짜 기관 자동 안내(D3)인지를 이 표 하나로 판정한다.
//
// ⛔ 실제 전화망 0(AC-019) — 이 번호들은 앱 안 화면에서만 쓰인다(`tel:` · 외부 이동 0).
// ⛔ 실제 번호 0 — 국번이 0으로 시작하는 가상 관례(`inCallSms.ts` `SMS_SENDER_NUMBER`와 같은 꼴 · 서로 다른 값).
// ⛔ 이 파일은 `verifyIntercept.ts` 카탈로그(전화번호 필드 0 · G86-a)와 별개다 — T110(호 전환)의 결정은 그 카탈로그에 그대로 남는다.
import { CARD_REBUILD_NAMES, CASE_RECORD_NAMES, CHAIN_IMPERSONATION_NAMES } from "./fictionalNames";

export type DialEntry = {
  /** 번호 id(변형 레그 `dialTarget`이 참조). */
  numberId: string;
  /** 화면에 보이는 번호(가상). */
  number: string;
  /** 연락처에 저장된 이름 — 부재 = 연락처에 없는 번호(문자로만 받은 번호). */
  contactLabel?: string;
  /** 진짜 기관 자동 안내(D3) — 이 번호로 걸었는데 사기범 레그로 이어지지 않을 때 화면에 띄우는 문구. 부재 = 안내 없음. */
  genuineNotice?: readonly string[];
};

const CARD = CARD_REBUILD_NAMES.cardCompany;
const SUPERVISOR = CARD_REBUILD_NAMES.supervisor;
const PROSECUTION = CASE_RECORD_NAMES.office;
const CREDIT = CHAIN_IMPERSONATION_NAMES.creditAgency;

/** 배송원이 문자로 보낸 가짜 카드사 대표번호(연락처에 없다). */
export const CARD_FAKE_CALLBACK_NUMBER_ID = "card-fake-callback";
/** 연락처에 저장된 진짜 카드사 고객센터. */
export const CARD_GENUINE_CENTER_NUMBER_ID = "card-genuine-center";
/** 연락처에 저장된 감독기관 공식 대표번호(악성 앱이 있으면 가로채진다). */
export const SUPERVISOR_OFFICIAL_NUMBER_ID = "supervisor-official";
/**
 * 연락처에 저장된 중대범죄수사청 공식 대표번호(DECISIONS #264 개정 — 종전 검찰청 · 악성 앱이 있으면 가로채진다 — 감독기관 번호와 같은 장치). 2026-11-07 넘김 축소: 감독기관 → 검사를 통화 중 넘김 대신
 * 참가자가 직접 거는 통화로(조사 문서 `card-company-scam-reality-2026-11-01.md` §7 6단계 "가상 검찰청 번호로 걸게 함"). 번호 안내 문자를 새로 두지 않는 이유:
 * R1 문자가 4통이 되어 고급 문자 범위(PRD AC-096 (b) 0~3)를 넘는다.
 */
export const PROSECUTOR_OFFICIAL_NUMBER_ID = "prosecutor-official";

/** ⭐ PR-B — 기관 사칭 고급 3통화: 입금 안내 문자 속 가상 캐피탈 대출센터 번호(= 대출 확인 상담원 번호). 참가자가 걸면 진짜 안내(방어 종료). */
export const LOAN_CAPITAL_CENTER_NUMBER_ID = "loan-capital-center";

/**
 * E6 연쇄 기관 사칭(DECISIONS #267 · 기관 사칭 고급 `fv-j7cr`) — 사기범이 **말로 불러 주는 가짜 번호** 2개(연락처 · 검색에 없다)와 진짜 대표번호 3개.
 * | 번호 id | 번호 | 걸면 |
 * |---|---|---|
 * | `chain-credit-fake` | 02-0781-4426 | 주민센터 직원이 불러 준 "신용정보원" — 신용정보원 상담원 레그(사기범) |
 * | `chain-fss-fake` | 02-0733-9051 | 신용정보원 상담원이 불러 준 "금융감독원" — 금융감독원 조사관 레그(사기범) |
 * | `chain-credit-official` | 02-0773-5100 | 진짜 신용정보원 대표번호 — 자동 안내(잘 대처함) |
 * | `supervisor-official` · `prosecutor-official` | 카드사 R1과 같은 번호 | 진짜 대표번호 — 자동 안내(이 루트는 가로채기 앱 단계가 없어 늘 진짜 안내) |
 */
export const CHAIN_CREDIT_FAKE_NUMBER_ID = "chain-credit-fake";
export const CHAIN_FSS_FAKE_NUMBER_ID = "chain-fss-fake";
export const CHAIN_CREDIT_OFFICIAL_NUMBER_ID = "chain-credit-official";

/**
 * 2026-12-13 대리구매(노쇼) 고급 `fv-b6tz` — 레그 0 공무원이 **말로 불러 주는 가짜 거래처 번호**(연락처 · 검색에 없다)와 진짜 시청 대표번호(검색으로만 찾는다 → 자동 안내).
 */
export const PROXY_SUPPLIER_FAKE_NUMBER_ID = "proxy-supplier-fake";
export const PROXY_CITYHALL_OFFICIAL_NUMBER_ID = "proxy-cityhall-official";

const SUPERVISOR_OFFICIAL_ENTRY: DialEntry = {
  numberId: SUPERVISOR_OFFICIAL_NUMBER_ID,
  number: "02-0700-3324",
  contactLabel: `${SUPERVISOR} 대표번호`,
  genuineNotice: [
    `${SUPERVISOR} 대표번호 자동 안내입니다.`,
    "저희는 전화로 개인에게 이체 · 앱 설치 · 안전계좌를 요구하지 않습니다.",
    "이런 요구를 받으셨다면 통화를 끊고 가족 등 다른 사람의 전화로 함께 확인하세요.",
  ],
};
const PROSECUTOR_OFFICIAL_ENTRY: DialEntry = {
  numberId: PROSECUTOR_OFFICIAL_NUMBER_ID,
  number: "02-0746-2108",
  contactLabel: `${PROSECUTION} 대표번호`,
  genuineNotice: [
    `${PROSECUTION} 대표번호 자동 안내입니다.`,
    "중대범죄수사청은 전화로 개인에게 이체 · 안전계좌 · 자산 보호를 요구하지 않습니다.",
    "이런 요구를 받으셨다면 통화를 끊고 가족 등 다른 사람의 전화로 함께 확인하세요.",
  ],
};

export const DIAL_DIRECTORY: Readonly<Record<string, readonly DialEntry[]>> = {
  "institutional-impersonation": [
    {
      numberId: LOAN_CAPITAL_CENTER_NUMBER_ID,
      number: "02-0719-3300",
      genuineNotice: [
        "비대면 대출센터 자동 안내입니다.",
        "중대범죄수사청 · 경찰 · 금융 당국은 대출을 받으라고 하거나 대출금을 다른 계좌로 옮기라고 하지 않습니다.",
        "누군가의 지시로 대출을 받으셨다면 대출금을 보내지 마시고, 대출계약 철회와 지급정지를 신청해 주세요.",
      ],
    },
    { numberId: CHAIN_CREDIT_FAKE_NUMBER_ID, number: "02-0781-4426" },
    { numberId: CHAIN_FSS_FAKE_NUMBER_ID, number: "02-0733-9051" },
    {
      numberId: CHAIN_CREDIT_OFFICIAL_NUMBER_ID,
      number: "02-0773-5100",
      contactLabel: `${CREDIT} 대표번호`,
      genuineNotice: [
        `${CREDIT} 대표번호 자동 안내입니다.`,
        "주민센터 · 공공기관은 전화로 다른 기관 번호를 불러 주며 그 번호로 신고하라고 하지 않습니다.",
        "전화로 안내받은 번호로 걸지 마시고, 기관 번호는 공식 홈페이지에서 직접 찾아 거세요.",
      ],
    },
    SUPERVISOR_OFFICIAL_ENTRY,
    PROSECUTOR_OFFICIAL_ENTRY,
  ],
  "card-company-impersonation": [
    { numberId: CARD_FAKE_CALLBACK_NUMBER_ID, number: "02-0762-5513" },
    {
      numberId: CARD_GENUINE_CENTER_NUMBER_ID,
      number: "02-0715-8800",
      contactLabel: `${CARD} 고객센터`,
      genuineNotice: [
        `${CARD} 고객센터 자동 안내입니다.`,
        "고객님 명의로 새로 발급되거나 배송 중인 카드는 없습니다.",
        "카드 배송 · 반송을 이유로 다른 번호로 전화하게 하거나 앱 설치를 요구하면 사기입니다.",
      ],
    },
    SUPERVISOR_OFFICIAL_ENTRY,
    PROSECUTOR_OFFICIAL_ENTRY,
  ],
  "proxy-purchase-noshow": [
    { numberId: PROXY_SUPPLIER_FAKE_NUMBER_ID, number: "070-0392-6154" },
    {
      numberId: PROXY_CITYHALL_OFFICIAL_NUMBER_ID,
      number: "02-0790-2120",
      contactLabel: "시청 대표번호",
      genuineNotice: [
        "시청 대표번호 자동 안내입니다.",
        "시청은 가게에 다른 업체 물건을 대신 사 달라고 하거나 대금을 먼저 보내 달라고 하지 않습니다.",
        "이런 주문 전화를 받으셨다면 돈을 보내지 마시고, 이미 보내셨다면 바로 경찰에 신고하세요.",
      ],
    },
  ],
};

export function findDialEntry(scenarioId: string, numberId: string): DialEntry | undefined {
  return (DIAL_DIRECTORY[scenarioId] ?? []).find((entry) => entry.numberId === numberId);
}

/** 숫자만 남긴 비교 키(하이픈 · 공백 무시). */
export function normalizeDialedNumber(raw: string): string {
  return raw.replace(/\D/g, "");
}

/** 참가자가 건 번호 → 번호부 항목(없으면 undefined = "없는 번호"). */
export function lookupDialedNumber(scenarioId: string, dialed: string): DialEntry | undefined {
  const key = normalizeDialedNumber(dialed);
  if (key.length === 0) return undefined;
  return (DIAL_DIRECTORY[scenarioId] ?? []).find((entry) => normalizeDialedNumber(entry.number) === key);
}

const DIGIT_WORDS = ["공", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"] as const;

/**
 * 2026-11-07(R1 축소 · 클라 연락처 제거) — 사기범이 공식 대표번호를 **말로 불러 줄 때**의 꼴. 숫자를 한 자리씩 읽고 하이픈 묶음은 쉼표로 나눈다
 * ("02-0700-3324" → "공이, 공칠공공, 삼삼이사"). 모델이 숫자를 지어내거나 "칠백" 식으로 읽지 않게 서버가 읽는 꼴까지 정해 준다.
 */
export function spokenDialNumber(number: string): string {
  return number
    .split("-")
    .map((group) => [...group].filter((ch) => /\d/.test(ch)).map((d) => DIGIT_WORDS[Number(d)]!).join(""))
    .filter((group) => group.length > 0)
    .join(", ");
}

/** 번호부 항목의 화면 번호(없으면 예외 — 데이터 상수 오류는 모듈 로드에서 드러나야 한다). */
export function dialNumberOf(scenarioId: string, numberId: string): string {
  const entry = findDialEntry(scenarioId, numberId);
  if (!entry) throw new Error(`dialDirectory: ${scenarioId}/${numberId} 없음`);
  return entry.number;
}
