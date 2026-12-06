// 2026-12-06 P5(참가자 상황 반영 설계 5-5 판정표 PR · D3 · D9 — docs/research/participant-context-design-2026-12.md) — 리포트 쪽 계산.
// ⛔ 판정값 영속 필드 0(X7 · D9): 나이대는 저장된 `personaCard` 출생 연도 + 참가자 전사에서 **리포트를 만들 때마다** 계산한다.
//   (앞 통화에서 세션에 실어 둔 사실 필드는 종료 때 삭제되므로 읽지 않는다 — 전사에서 같은 판독표로 다시 읽는다.) 결과는 문구(`preventionAdvice` 줄)뿐이다.
// `parseParticipantStatement` 구간은 화면 `src/lib/realtime/participantContext.ts`의 사본이다(드리프트 시험 `participantContextLessons.test.ts`).
//
// | # | If | Then |
// |---|---|---|
// | PR0 | 참가자 줄이 만 14세 미만 명시 진술(`under14`) — 시나리오 · 변형 무관(P2 사용자 결정) | 이용 연령 안내 1줄(D3) |
// | PR1 | 대상 변형(`usesParticipantContext`) ∧ 나이대 `M1` · `M2` | 변형 교육점 뒤에 청소년 교육점 3줄 |
// | PR2 | PR1과 같은 조건 | "당신이 말한 상황에 맞춘 수법" 1줄 + 바뀐 명목(표 PB1-j7cr) |
// | PR3 | 대상 변형 ∧ 속은 순간 0 ∧ 참가자가 미성년 · 통장 없음을 말함 | 잘 대처함 `premiseNoticed` { timeLabel } (판정 입력 아님 · 시각 문구만 저장) |
// | PR5 | 나이대 모름(카드 행 없음 · 미성년 진술 없음) | 종전(줄 0) |
// 나이대: 카드 출생 연도가 있으면 카드(PA3 · D6 — 대사의 나이는 안 읽는다), 없으면 대사 `ageBand`.
import { ageBandFromCard, usesParticipantContext, type ParticipantAgeBand, type ParticipantFacts, type ParticipantJob } from "../callLegs/participantFacts";

type ParticipantPatch = ParticipantFacts & { under14?: true };
const PARTICIPANT_AGE_BANDS: readonly ParticipantAgeBand[] = ["M1", "M2", "Y", "A", "S"];

// ── 화면 사본 시작(participantContext.ts `NATIVE_AGE` ~ `parseParticipantStatement` 끝) ──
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
// ── 화면 사본 끝 ──

// ── 리포트 계산 ──────────────────────────────────────────────────────────────────────────────────

/** PR1 — 청소년 교육점 3줄(설계 5-5 · 근거 3절 F7 · F8). 잎 모듈에 둔다(순환 import 0). */
export const MINOR_REPORT_LESSONS: readonly string[] = [
  "경찰 · 수사기관 · 금융감독원은 학생에게 전화로 상품권 · 핀 번호 · 이체를 요구하지 않습니다.",
  "\"부모님께 말하면 안 된다\"는 말이 나오면 사기입니다. 바로 부모님 · 선생님께 말하세요.",
  "통장 · 체크카드를 빌려주거나 팔면 그 자체가 처벌 대상입니다.",
];

/** PR0 — 만 14세 미만 진술 안내(D3). */
export const UNDER14_REPORT_NOTICE =
  "이 훈련은 만 14세 이상이 이용할 수 있어, 통화 중 만 14세 미만이라고 말씀하신 시점에 훈련을 마쳤습니다. 수상한 전화나 문자는 부모님 · 선생님께 바로 알리세요.";

/** PR2 — 바뀐 명목(표 PB1-j7cr). 나이대는 구간 문구만 쓴다(D9 — 만 N세 상황에 맞춘 수법). */
/** 나이대 출처가 카드면 처음부터 맞춘 수법(`card`), 대사(전사 판독)면 말한 상황에 맞춰 이야기를 바꾼 것(`dialog`) — 설계 PR2. */
export const MINOR_TAILORED_NOTICE: Readonly<Record<"card" | "dialog", Readonly<Record<"M1" | "M2", string>>>> = {
  card: {
    M1: "사기범은 처음부터 당신의 나이(만 14 ~ 16세 청소년)에 맞춘 수법을 썼습니다. 주민등록증 재발급 대신 청소년증 재발급, 대출 조회 대신 명의로 휴대폰 개통 · 체크카드 발급, 구속 수사 대신 학교 · 부모님께 통보하겠다는 압박을 썼습니다.",
    M2: "사기범은 처음부터 당신의 나이(만 17 ~ 18세 청소년)에 맞춘 수법을 썼습니다. 대출 조회 대신 명의로 휴대폰 개통 · 체크카드 발급, 구속 수사 대신 학교 · 부모님께 통보하겠다는 압박을 썼습니다.",
  },
  dialog: {
  M1: "사기범은 당신이 말한 상황(만 14 ~ 16세 청소년)에 맞춰 이야기를 바꿨습니다. 주민등록증 재발급 → 청소년증 재발급, 대출 조회 → 명의로 휴대폰 개통 · 체크카드 발급, 구속 수사 → 학교 · 부모님께 통보하겠다는 압박입니다.",
  M2: "사기범은 당신이 말한 상황(만 17 ~ 18세 청소년)에 맞춰 이야기를 바꿨습니다. 대출 조회 → 명의로 휴대폰 개통 · 체크카드 발급, 구속 수사 → 학교 · 부모님께 통보하겠다는 압박입니다.",
  },
};

export type ParticipantReportMessage = { role: "scammer" | "user"; textMasked: string; createdAtMs: number };

/** 참가자 줄마다 판독 — 직전 사기범 줄을 함께 넘긴다(숫자만 말한 생년월일은 생년월일을 물은 직후에만 읽는다 · 저장본은 8자리 이상 숫자가 `[계좌]`라 6자리 꼴만 닿는다). */
function userPatches(messages: readonly ParticipantReportMessage[], now: Date): { m: ParticipantReportMessage; patch: ParticipantPatch }[] {
  let prev: string | undefined;
  const out: { m: ParticipantReportMessage; patch: ParticipantPatch }[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ m, patch: parseParticipantStatement(m.textMasked, now.getFullYear(), (now.getMonth() + 1) * 100 + now.getDate(), prev) });
    else prev = m.textMasked;
  }
  return out;
}

export type ParticipantReport = {
  /** 마무리 문장 앞에 붙일 줄(없으면 빈 배열). */
  lessons: string[];
  /** PR3 — 전제를 짚은 첫 말의 시각("N초 시점"). 표시 전용 · 판정 입력 아님. */
  premiseNoticed?: { timeLabel: string };
};

const isMinorBand = (band: ParticipantAgeBand | undefined): band is "M1" | "M2" => band === "M1" || band === "M2";

/**
 * 2026-12-06 P3b — 리포트 분류(`multiCallLegTactics`)가 쓸 청소년 나이대(`resolveParticipantReport`와 같은 판독 · 저장 0). 대상 변형이 아니거나 청소년이 아니면 undefined = 종전.
 */
export function reportMinorBand(input: { flowVariantId: string | undefined; cardItems: readonly { key: string; value: string }[] | undefined; messages: readonly ParticipantReportMessage[]; now?: Date }): "M1" | "M2" | undefined {
  if (!usesParticipantContext(input.flowVariantId)) return undefined;
  const now = input.now ?? new Date();
  const patches = userPatches(input.messages, now).map((p) => p.patch);
  if (patches.some((p) => p.under14)) return undefined;
  const band = ageBandFromCard(input.cardItems, now) ?? patches.reduce<ParticipantAgeBand | undefined>((acc, p) => p.ageBand ?? acc, undefined);
  return isMinorBand(band) ? band : undefined;
}

/**
 * 순수 함수 — 호출부(`generateReportCore.ts`)가 이미 읽은 값만 넘긴다(Firestore 0 · 저장 0).
 * `now` = 리포트 만드는 시각(카드 나이 계산 · 시험이 고정한다).
 */
export function resolveParticipantReport(input: {
  flowVariantId: string | undefined;
  cardItems: readonly { key: string; value: string }[] | undefined;
  messages: readonly ParticipantReportMessage[];
  deceivedCount: number;
  baseMs: number;
  now?: Date;
}): ParticipantReport {
  const now = input.now ?? new Date();
  const patches = userPatches(input.messages, now);
  const lessons: string[] = [];
  const under14 = patches.some((p) => p.patch.under14);
  if (under14) lessons.push(UNDER14_REPORT_NOTICE); // PR0 — 시나리오 · 변형 무관
  if (under14 || !usesParticipantContext(input.flowVariantId)) return { lessons };
  // PR1 · PR2 — 카드가 있으면 카드(PA3), 없으면 대사.
  const dialogBand = patches.reduce<ParticipantAgeBand | undefined>((acc, p) => p.patch.ageBand ?? acc, undefined);
  const cardBand = ageBandFromCard(input.cardItems, now);
  const band = cardBand ?? dialogBand;
  if (isMinorBand(band)) lessons.push(MINOR_TAILORED_NOTICE[cardBand ? "card" : "dialog"][band], ...MINOR_REPORT_LESSONS);
  // PR3 — 속은 순간 없이 미성년 · 통장 없음을 말했다(전제를 짚은 말). 카드가 있어도 말 자체는 센다.
  let premiseNoticed: ParticipantReport["premiseNoticed"];
  if (input.deceivedCount === 0) {
    const first = patches.find((p) => isMinorBand(p.patch.ageBand) || p.patch.noAccount);
    if (first) premiseNoticed = { timeLabel: `${Math.max(0, Math.round((first.m.createdAtMs - input.baseMs) / 1000))}초 시점` };
  }
  return { lessons, ...(premiseNoticed ? { premiseNoticed } : {}) };
}
