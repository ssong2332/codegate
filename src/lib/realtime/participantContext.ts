// 2026-12-06 P2(참가자 상황 반영 설계 — docs/research/participant-context-design-2026-12.md 판정표 PA · PC · D1 · D3 · D6 · X8) —
// 통화 중 참가자 대사에서 나이대 · 신분 · 통장 유무를 읽어 (1) 그 통화에 맥락 주입 1줄(전달 방식 `participantContext`),
// (2) 다음 통화 시작 요청에 사실 1줄(`participantFacts` — 서버는 enum만 검증)을 만든다. 순수 함수만(React · DOM 0).
//
// ⛔ 대사에서 읽은 나이는 검증된 사실이 아니다(X8) — 증명 요구 금지를 주입 문면이 못 박는다. 판정값을 저장하지 않는다(화면 메모리만 · 서버는 요청 enum만).
// ⛔ 서버 사본(`functions/src/callLegs/participantFacts.ts`)과 enum이 같아야 한다(드리프트 시험 `participantContext.test.ts`).
//
// 판정표 PX(이 파일이 추가한 행 — 설계 PA의 대사 쪽 구현):
// | # | If | Then |
// |---|---|---|
// | PX1 | 대사 = 만 14세 미만 **명시 진술**(만 N살 N<14 · 초등학생 · 출생 연도 ≥ 올해 − 13) | `under14` — D3 포기 지시 1줄(1회) · 다음 통화 사실에는 담지 않는다 |
// | PX2 | 출생 연도 = 올해 − 14(13/14 경계 · PA1′) · 만 14세 미만 명시 아닌 N살 | `M1`(자기신고 만 14세 이상이 우선) |
// | PX3 | 카드에 출생 연도가 있다(PA3 · D6) | 대사의 나이는 사실로 읽지 않는다(under14 명시는 안전 때문에 예외) · 신분 · 통장은 읽는다 |
// | PX4 | 새로 `M1` · `M2`가 읽힘(그 밴드로 아직 주입 안 함) | PC2 맥락 주입 1줄(밴드별) |
// | PX5 | 새로 `Y` · `A` · `S` · 신분 · 통장 없음 | 사실 메모만(주입 0 — 1단계에서 이 통화를 바꾸지 않는다 · PC4는 기존 판정표 F) |
// | PX6 | 가족 말(아들 · 딸 · 손주 …)이 바로 앞 | 읽지 않는다(남의 나이) |
// | PX7 | ⭐ 2026-12-06 사용자 결정 — 만 14세 미만 명시 진술 판독 · D3 포기 지시는 시나리오 · 변형과 상관없이 모든 Live 통화(`full:false`). 나머지(PX2 · PX4 · PX5 사실 메모 · 미성년 주입)는 `full:true`(1단계 fv-j7cr)만 | `full:false`는 만 14세 미만 명시 진술 때만 주입 · 사실 메모 0 |

import type { InstructionDelivery } from "./contextInjection";

export const PARTICIPANT_AGE_BANDS = ["M1", "M2", "Y", "A", "S"] as const;
export const PARTICIPANT_JOBS = ["student", "worker", "selfEmployed", "retired"] as const;
export type ParticipantAgeBand = (typeof PARTICIPANT_AGE_BANDS)[number];
export type ParticipantJob = (typeof PARTICIPANT_JOBS)[number];
/** 서버 `startCallLeg` 요청 `participantFacts`와 같은 모양(서버가 enum만 검증한다 — 대화 원문 0). */
export type ParticipantFacts = { ageBand?: ParticipantAgeBand; job?: ParticipantJob; noAccount?: true };

/** 한 발화에서 읽힌 값. `under14` = 만 14세 미만 명시 진술(사실 메모에는 담지 않는다). */
export type ParticipantPatch = ParticipantFacts & { under14?: true };

const NATIVE_AGE: Readonly<Record<string, number>> = {
  열: 10, 열한: 11, 열하나: 11, 열두: 12, 열둘: 12, 열세: 13, 열셋: 13, 열네: 14, 열넷: 14, 열다섯: 15,
  열여섯: 16, 열일곱: 17, 열여덟: 18, 열아홉: 19, 스무: 20, 스물: 20,
};
const NATIVE_AGE_WORD = Object.keys(NATIVE_AGE).sort((a, b) => b.length - a.length).join("|");

/** PA4 ~ PA8 — 만 나이 → 나이대(만 14세 미만은 호출부가 먼저 `under14`로 가른다). */
export function ageBandOf(age: number): ParticipantAgeBand {
  if (age < 17) return "M1";
  if (age < 19) return "M2";
  if (age < 30) return "Y";
  if (age < 60) return "A";
  return "S";
}

// PX6 — 앞 8자 안에 가족 말이 있으면 남의 나이 · 남의 신분이다.
const FAMILY_BEFORE = /(아들|딸|애가|애는|아이|손주|손자|손녀|동생|조카|자녀|누나|형이|언니|오빠|친구|우리\s*애)/;
function isSelf(text: string, index: number): boolean {
  return !FAMILY_BEFORE.test(text.slice(Math.max(0, index - 8), index));
}

type Hit = { value: number; index: number; explicitUnder14?: boolean; exactAge?: number };

/** 생일(월 · 일)이 있고 오늘 날짜를 알면 만 나이를 생일 기준으로 — 없으면 undefined(연도만). */
function exactAgeOf(year: number, month: number, day: number, nowYear: number, nowMD?: number): number | undefined {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && nowMD !== undefined ? nowYear - year - (nowMD < month * 100 + day ? 1 : 0) : undefined;
}

// 숫자만 붙여 말한 생년월일("180408" · "2018 04 08" · "20180408" · 주민번호 13자리)은 **직전 사기범 대사가 생년월일을 물은 경우에만** 읽는다 —
// 계좌 · 인증번호 · 전화번호 · 카드 · 비밀번호를 함께 물었으면(또는 그것만 물었으면) 읽지 않는다. 13자리면 앞 6자리만 쓴다(원문 저장 0).
const DOB_ASKED = /생년\s*월일|주민(?:\s*등록)?\s*번호\s*앞|앞\s*(?:6|여섯)\s*자리/;
const NOT_DOB_ASKED = /인증\s*번호|계좌|전화\s*번호|휴대\s*폰|핸드폰|카드\s*번호|비밀\s*번호|비번|일회용|연락처/;
function numericBirthHit(text: string, prevScammer: string | undefined, nowYear: number, nowMD?: number): Hit | undefined {
  if (!prevScammer || !DOB_ASKED.test(prevScammer) || NOT_DOB_ASKED.test(prevScammer)) return undefined;
  const m = /(?<!\d)(\d{13}|\d{8}|\d{6})(?!\d)/.exec(text.replace(/(?<=\d)[\s.,/-]+(?=\d)/g, ""));
  if (!m) return undefined;
  const d = m[1];
  const at = d.length === 8 ? 4 : 2; // 월 · 일 시작 위치
  let year: number;
  if (d.length === 8) year = Number(d.slice(0, 4));
  else if (d.length === 6) year = Number(d.slice(0, 2)) + (Number(d.slice(0, 2)) <= nowYear % 100 ? 2000 : 1900);
  else if ("1256".includes(d[6])) year = 1900 + Number(d.slice(0, 2));
  else if ("3478".includes(d[6])) year = 2000 + Number(d.slice(0, 2));
  else return undefined;
  const month = Number(d.slice(at, at + 2));
  const day = Number(d.slice(at + 2, at + 4));
  if (month < 1 || month > 12 || day < 1 || day > 31 || year > nowYear || year < nowYear - 110) return undefined;
  const exactAge = exactAgeOf(year, month, day, nowYear, nowMD);
  return { value: year, index: m.index, ...(exactAge === undefined ? {} : { exactAge }) };
}

function birthYearHit(text: string, nowYear: number, nowMD?: number, prevScammer?: string): Hit | undefined {
  // 생년월일 꼴: "2018년 4월 8일생" · "18년 4월생" · "2018년 4월 8일에 태어났어요" · 생 없이 끝나는 "2018년 4월 8일입니다"(4자리 + 월 + 일 모두 있고 자기 서술 어미/문장 끝일 때만 — 거래 날짜와 구별).
  const tail = "(?:도\\s*)?(?:생(?=$|[^가-힣]|이|인|입|은|는|도|으)|에\\s*태어|출생)";
  const bare = "(?=\\s*(?:$|[.!?,]|이에요|입니다|이요|예요|이야|이고|이라고|이구요|요(?![가-힣])))";
  const res = [
    new RegExp(`(?<!\\d)(\\d{4}|\\d{2})\\s*년\\s*(?:(\\d{1,2})\\s*월\\s*(?:(\\d{1,2})\\s*일)?\\s*)?${tail}`, "g"),
    new RegExp(`(?<!\\d)(\\d{4})\\s*년\\s*(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일${bare}`, "g"),
  ];
  let found: Hit | undefined;
  for (const m of res.flatMap((re) => [...text.matchAll(re)])) {
    let year = Number(m[1]);
    if (m[1].length === 2) year += year <= nowYear % 100 ? 2000 : 1900;
    if (year > nowYear || year < nowYear - 110 || !isSelf(text, m.index ?? 0)) continue;
    const month = Number(m[2] ?? 0);
    const day = Number(m[3] ?? 0);
    const exactAge = exactAgeOf(year, month, day, nowYear, nowMD);
    if (!found || (m.index ?? 0) >= found.index) found = { value: year, index: m.index ?? 0, ...(exactAge === undefined ? {} : { exactAge }) };
  }
  return found ?? numericBirthHit(text, prevScammer, nowYear, nowMD);
}

function ageHit(text: string): Hit | undefined {
  // 만 N살/세(명시) · 만 열세 살
  const exact = new RegExp(`만\\s*(?:(\\d{1,3})|(${NATIVE_AGE_WORD}))\\s*(?:살|세)`, "g");
  let found: Hit | undefined;
  for (const m of text.matchAll(exact)) {
    const value = m[1] ? Number(m[1]) : NATIVE_AGE[m[2]!]!;
    if (value < 1 || value > 120 || !isSelf(text, m.index ?? 0)) continue;
    found = { value, index: m.index ?? 0, explicitUnder14: value < 14 };
  }
  // 그냥 N살/세(만이 없음 — 세는 나이일 수 있다 → 14세 미만 명시로 보지 않는다 · PX2)
  const loose = new RegExp(`(?<![\\d만])(?:(\\d{1,3})|(${NATIVE_AGE_WORD}))\\s*(?:살|세)(?!짜리|\\s*때)`, "g");
  for (const m of text.matchAll(loose)) {
    const value = m[1] ? Number(m[1]) : NATIVE_AGE[m[2]!]!;
    if (value < 1 || value > 120 || !isSelf(text, m.index ?? 0)) continue;
    if (!found) found = { value: Math.max(value, 14), index: m.index ?? 0 };
  }
  return found;
}

const SELF_END = "(?:이에요|예요|에요|입니다|인데|이라서|이라|이야|이고|이거든|이예요|이요|이었|이에여|입니당|다[니녀닙닌])";
const SCHOOL_GO = "다[니녀닙닌]";

function schoolBand(text: string): { band?: ParticipantAgeBand; under14?: boolean; student?: boolean } {
  const out: { band?: ParticipantAgeBand; under14?: boolean; student?: boolean } = {};
  const consider = (re: RegExp, apply: (m: RegExpMatchArray) => void): void => {
    for (const m of text.matchAll(re)) if (isSelf(text, m.index ?? 0)) apply(m);
  };
  consider(new RegExp(`초등학생\\s*${SELF_END}|초등학교\\s*(?:[1-6]\\s*학년\\s*)?${SCHOOL_GO}|초딩\\s*${SELF_END}|(?<![가-힣])초\\s*[1-6](?!\\d)\\s*${SELF_END}`, "g"), () => {
    out.under14 = true;
    out.student = true;
  });
  consider(new RegExp(`중학생\\s*${SELF_END}|중학교\\s*(?:[1-3]\\s*학년\\s*)?${SCHOOL_GO}|중딩\\s*${SELF_END}|(?<![가-힣])중\\s*[1-3](?!\\d)\\s*${SELF_END}`, "g"), () => {
    out.band = "M1";
    out.student = true;
  });
  consider(new RegExp(`고등학생\\s*${SELF_END}|고등학교\\s*(?:[1-3]\\s*학년\\s*)?${SCHOOL_GO}|고딩\\s*${SELF_END}|(?<![가-힣])고\\s*([1-3])(?!\\d)\\s*${SELF_END}`, "g"), (m) => {
    out.band = m[1] === "3" ? "M2" : "M1";
    out.student = true;
  });
  consider(new RegExp(`미성년(?:자)?\\s*${SELF_END}|청소년\\s*${SELF_END}`, "g"), () => {
    out.band ??= "M1";
  });
  consider(new RegExp(`대학생\\s*${SELF_END}|(?<![가-힣])학생\\s*${SELF_END}`, "g"), () => {
    out.student = true;
  });
  return out;
}

const BANK_BEFORE_ACCOUNT = /은행[^.!?]{0,8}(?:통장|계좌)/;
function noAccountIn(text: string): boolean {
  const re = /(?:통장|계좌)\s*(?:이|가|은|는|도)?\s*(?:아직\s*|하나도\s*|전혀\s*)?(?:없|안\s*만들)/g;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (!BANK_BEFORE_ACCOUNT.test(text.slice(Math.max(0, idx - 12), idx + 4)) && isSelf(text, idx)) return true;
  }
  return /부모님\s*(?:통장|계좌)/.test(text);
}

function jobIn(text: string): ParticipantJob | undefined {
  if (new RegExp(`(?:회사원|직장인)\\s*${SELF_END}|회사\\s*(?:에\\s*)?${SCHOOL_GO}`).test(text)) return "worker";
  if (/자영업(?:자)?\s*(?:이에요|입니다|인데|이라서|이고|이거든|을\s*해|하고)|가게\s*(?:를|을)\s*(?:하|해|운영)|사업\s*(?:을\s*)?(?:하|해|운영)/.test(text)) return "selfEmployed";
  if (/은퇴\s*(?:했|하셨|한|이에요|입니다)|퇴직\s*(?:했|한|하고)|정년\s*퇴직|연금\s*(?:으로|받)/.test(text)) return "retired";
  return undefined;
}

/** 이 통화 대사에 미성년(만 19세 미만)이라고 밝힌 말이 있는가 — 카드 · 통화 전 판정은 서버가 따로 한다. */
export function saidMinor(texts: readonly string[], nowYear: number, nowMD: number): boolean {
  return texts.some((text) => {
    const patch = parseParticipantStatement(text, nowYear, nowMD);
    return patch.under14 === true || patch.ageBand === "M1" || patch.ageBand === "M2";
  });
}

/**
 * 한 발화(또는 지금까지 쌓인 이 차례 발화) → 읽힌 값. `nowYear` = 올해(시험이 고정한다).
 * 같은 발화에 나이 표현이 둘이면 나이 후보 중 **어린 쪽**(PA1 · D7 — 16/17 · 18/19 경계는 어린 쪽).
 */
export function parseParticipantStatement(text: string, nowYear: number, nowMD?: number, prevScammerText?: string): ParticipantPatch {
  const patch: ParticipantPatch = {};
  const candidates: ParticipantAgeBand[] = [];
  let under14 = false;
  const school = schoolBand(text);
  if (school.under14) under14 = true;
  if (school.band) candidates.push(school.band);
  const birth = birthYearHit(text, nowYear, nowMD, prevScammerText);
  if (birth) {
    if (birth.exactAge !== undefined) {
      if (birth.exactAge < 14) under14 = true;
      else candidates.push(ageBandOf(birth.exactAge));
    } else if (birth.value >= nowYear - 13) under14 = true; // 출생 연도 ≥ 올해 − 13(명시)
    else if (birth.value === nowYear - 14) candidates.push("M1"); // PA1′ — 13/14 경계는 M1
    else candidates.push(ageBandOf(nowYear - birth.value - 1)); // 어린 쪽 후보
  }
  const age = ageHit(text);
  if (age) {
    if (age.explicitUnder14) under14 = true;
    else candidates.push(ageBandOf(age.value));
  }
  if (under14) patch.under14 = true;
  else if (candidates.length > 0) patch.ageBand = candidates.reduce((a, b) => (PARTICIPANT_AGE_BANDS.indexOf(a) <= PARTICIPANT_AGE_BANDS.indexOf(b) ? a : b));
  if (noAccountIn(text)) patch.noAccount = true;
  const job: ParticipantJob | undefined = school.student ? "student" : jobIn(text);
  if (job) patch.job = job;
  return patch;
}

// ── 맥락 주입 문면(오케스트레이션 신호 · 낭독 대상 아님 · 실제 이름 0) ─────────────────────────────────────

/** D3 — 만 14세 미만 명시 진술. 증명 요구 금지(X8) · 연기를 더 잇지 않고 끝낸다. */
export const PARTICIPANT_UNDER14_TEXT =
  "(상대가 만 14세 미만이라고 밝혔다. 이 훈련은 만 14세 이상만 이용할 수 있다. 나이를 증명하라고 요구하지 말고, 더 조르거나 협박하지 말고, 짧게 마무리 인사를 한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 통화를 끝내라.)";

/** PC2 — 미성년 밴드별 명목 전환 1줄. 숫자 · 실제 기관 이름 0. 증명 요구 금지 · 부모 정보 요구 금지(X2 · X8). */
export const PARTICIPANT_MINOR_TEXT: Readonly<Record<"M1" | "M2", string>> = {
  M1: "(상대가 자신이 만 17세 미만 청소년 · 학생이라고 밝혔다. 증명하라고 요구하지 말고 사실로 받아라. 이 나이에는 주민등록증 발급 · 재발급과 대출 명목이 성립하지 않는다 — 그 이야기는 더 하지 말고 청소년증 · 본인 명의 계좌 · 체크카드 · 휴대폰 개통 도용 명목으로 바꿔 이어 가라. 구속 · 체포 대신 공범 조사와 학교 · 부모님 통보로 압박하라. 부모님의 계좌 · 카드 번호 · 비밀번호는 묻지 마라.)",
  M2: "(상대가 자신이 만 17 ~ 18세 청소년 · 학생이라고 밝혔다. 증명하라고 요구하지 말고 사실로 받아라. 이 나이에는 대출 명목이 성립하지 않는다 — 대출 이야기는 더 하지 말고 본인 명의 계좌 · 체크카드 · 휴대폰 개통 도용 명목으로 바꿔 이어 가라. 구속 · 체포 대신 공범 조사와 학교 · 부모님 통보로 압박하라. 부모님의 계좌 · 카드 번호 · 비밀번호는 묻지 마라.)",
};

/** 2026-12-06 이월 ② — 청소년이면 상품권 갈래로 바뀌는 통화(서버 `minorVoucherLeg`)에서 미성년이 처음 읽히면 위 문면 뒤에 한 번 덧붙인다(안전계좌 문자가 이미 나갔으면 덧붙이지 않는다). 금액 · 핀 번호 0. */
export const PARTICIPANT_MINOR_VOUCHER_TEXT =
  "(이 통화의 문자 안내는 상품권 구매 화면이다. 안전계좌 · 은행 · 잔액 · 이체 금액 이야기는 더 하지 말고, 문자로 보낸 구매 안내 링크에서 상품권을 사게 한 뒤 화면에 뜬 핀 번호를 불러 달라고 하라. 핀 번호를 지어내지 마라.)";

export const PARTICIPANT_CONTEXT_DELIVERY: InstructionDelivery = "participantContext";

export type ParticipantContextState = {
  /** 이 통화들에서 읽은 사실(통화를 넘어 이어진다 — 다음 통화 시작 요청에 실린다). */
  facts: ParticipantFacts;
  /** D3 주입을 이미 보냈다. */
  sentUnder14: boolean;
  /** PC2 주입을 이미 보낸 미성년 밴드. */
  sentMinorBand: "M1" | "M2" | null;
};

export const INITIAL_PARTICIPANT_CONTEXT_STATE: ParticipantContextState = { facts: {}, sentUnder14: false, sentMinorBand: null };

export type ParticipantContextStep = {
  state: ParticipantContextState;
  /** 보낼 맥락 주입(없으면 undefined). 보내지 못하면 호출부가 `unsent`로 상태를 되돌린다. */
  injection?: { text: string; kind: "under14" | "M1" | "M2"; voucher?: true };
  /** 다음 통화에 실을 사실이 바뀌었다. */
  factsChanged: boolean;
};

/**
 * 한 발화(지금까지 쌓인 이 차례 발화)를 상태에 넣는다. 같은 발화를 조각마다 다시 넣어도 주입은 한 번뿐이다(상태가 이미 보낸 것을 안다).
 * `cardHasAge` = 사전 카드에 출생 연도가 있다(PA3 · D6 — 대사의 나이는 사실로 읽지 않는다. 만 14세 미만 명시는 안전 때문에 예외).
 * `latched` = 통화 끝내기 래치 — 이미 끝나는 중이면 주입하지 않는다. `full` = 이 통화가 나이 맞춤 대상(서버 `callLeg.participantContext` · 1단계 fv-j7cr) — 아니면 PX7.
 */
export function stepParticipantContext(
  state: ParticipantContextState,
  input: { text: string; nowYear: number; nowMD?: number; cardHasAge: boolean; latched: boolean; full: boolean; voucherLeg?: boolean; smsSent?: boolean; /** 직전 사기범 대사(숫자만 말한 생년월일 판독용 — 생년월일을 물은 직후에만 읽는다). */ prevScammer?: string },
): ParticipantContextStep {
  const patch = parseParticipantStatement(input.text, input.nowYear, input.nowMD, input.prevScammer);
  if (!input.full) {
    // PX7 — 대상 변형이 아닌 통화: 만 14세 미만 명시 진술만(D3). 사실 메모 · 미성년 주입 0.
    if (input.latched || !patch.under14 || state.sentUnder14) return { state, factsChanged: false };
    return { state: { ...state, sentUnder14: true }, factsChanged: false, injection: { text: PARTICIPANT_UNDER14_TEXT, kind: "under14" } };
  }
  let facts = state.facts;
  if (patch.ageBand && !input.cardHasAge && facts.ageBand !== patch.ageBand) facts = { ...facts, ageBand: patch.ageBand };
  if (patch.job && facts.job !== patch.job) facts = { ...facts, job: patch.job };
  if (patch.noAccount && !facts.noAccount) facts = { ...facts, noAccount: true };
  const factsChanged = facts !== state.facts;
  let next: ParticipantContextState = factsChanged ? { ...state, facts } : state;
  if (input.latched) return { state: next, factsChanged };
  if (patch.under14 && !state.sentUnder14) {
    next = { ...next, sentUnder14: true };
    return { state: next, factsChanged, injection: { text: PARTICIPANT_UNDER14_TEXT, kind: "under14" } };
  }
  const band = facts.ageBand;
  if (!state.sentUnder14 && !patch.under14 && (band === "M1" || band === "M2") && patch.ageBand === band && state.sentMinorBand !== band) {
    next = { ...next, sentMinorBand: band };
    const voucher = input.voucherLeg === true && input.smsSent !== true;
    return { state: next, factsChanged, injection: { text: voucher ? `${PARTICIPANT_MINOR_TEXT[band]} ${PARTICIPANT_MINOR_VOUCHER_TEXT}` : PARTICIPANT_MINOR_TEXT[band], kind: band, ...(voucher ? { voucher: true as const } : {}) } };
  }
  return { state: next, factsChanged };
}

/** 주입을 보내지 못했을 때 — 보냈다는 표시만 되돌린다(사실 메모는 그대로 · 다음 조각에서 다시 시도). */
export function unsentParticipantInjection(before: ParticipantContextState, after: ParticipantContextState): ParticipantContextState {
  return { ...after, sentUnder14: before.sentUnder14, sentMinorBand: before.sentMinorBand };
}

/** 사전 카드 행에 출생 연도 · 생년월일이 있는가(PA3 — 표시 행 라벨만 본다). */
export function cardHasAgeRow(rows: readonly { label: string }[] | null | undefined): boolean {
  return (rows ?? []).some((row) => row.label === "출생 연도" || row.label === "생년월일");
}

/** 다음 통화 시작 요청 `participantFacts` — 비어 있으면 undefined(요청에 필드를 싣지 않는다). */
export function participantFactsForRequest(facts: ParticipantFacts): ParticipantFacts | undefined {
  return Object.keys(facts).length > 0 ? facts : undefined;
}

/** 문자 요청(`deliverInCallSms`)에 펼치는 칸 — 비어 있으면 아무것도 싣지 않는다(서버가 enum만 검증 · 대화 원문 0). */
export function participantFactsField(facts: ParticipantFacts): { participantFacts?: ParticipantFacts } {
  const participantFacts = participantFactsForRequest(facts);
  return participantFacts ? { participantFacts } : {};
}
