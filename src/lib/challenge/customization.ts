// W6+c — 지인에게 보내기 '통화 내용 맞추기' 클라 선택지 표 · 판정(docs/ux/challenge-custom-create.md 2 · 4 · 6 · 8 · 9절).
// ⛔ 서버 `functions/src/challenge/customization.ts` · `session/variantAssignment.ts`와 같은 표여야 한다 —
//    `functions/src/challenge/__tests__/challengeCustomClient.test.ts`가 소스 · 실제 계산값으로 대조한다(T1 ~ T8).
// 이 파일은 런타임 import가 없다(node --experimental-strip-types 시험이 직접 실행 · 이름 검사는 `readName`으로 주입).
import type { ChallengeCustomRequest, ChallengePlaceKind, ChallengePurposeTag, ChallengeRelation } from "@/lib/api/types";

export type CustomDifficulty = "beginner" | "intermediate" | "advanced";
export type CustomAddress = "엄마" | "아빠" | "할머니" | "할아버지";

export const CHALLENGE_DEMAND_MIN_WON = 300_000;
export const CHALLENGE_DEMAND_MAX_WON = 3_000_000;
/** 상품권 난이도의 상한(서버 같은 이름 · 구매 화면 1회 한도). */
export const CHALLENGE_VOUCHER_DEMAND_MAX_WON = 1_000_000;
export const CHALLENGE_DEMAND_UNIT_WON = 100_000;
/** 금액 칩(만 원). */
export const DEMAND_CHIP_MAN: readonly number[] = [30, 50, 100, 200, 300];

export const CHALLENGE_PLACE_KINDS: readonly ChallengePlaceKind[] = ["회사", "대학교", "고등학교", "학원", "군부대", "기타"];

/** 판정표 A(서버 `AUTO_DEMAND_WON_BY_PURPOSE`). */
export const AUTO_DEMAND_WON_BY_PURPOSE: Readonly<Record<ChallengePurposeTag, number>> = {
  settlement: 3_000_000,
  repair: 500_000,
  money: 500_000,
  voucher: 500_000,
};
/** 자녀 납치 자동 금액(서버 `CHALLENGE_CUSTOM_SCENARIOS[kidnapping].autoDemandWon`). */
export const KIDNAP_AUTO_DEMAND_WON = 500_000;

export const PURPOSE_LABEL: Readonly<Record<ChallengePurposeTag, string>> = {
  settlement: "교통사고 합의금",
  repair: "물건 파손 수리비",
  money: "급한 사정(송금)",
  voucher: "상품권",
};

/** 확인 줄용 '~으로/로'가 붙은 말(받침에 따라 달라 따로 둔다). */
const PURPOSE_WITH: Readonly<Record<ChallengePurposeTag, string>> = {
  settlement: "교통사고 합의금으로",
  repair: "물건 파손 수리비로",
  money: "급한 사정(송금)으로",
  voucher: "상품권으로",
};

export const RELATION_LABEL: Readonly<Record<ChallengeRelation, string>> = {
  son: "아들",
  daughter: "딸",
  grandson: "손자",
  granddaughter: "손녀",
};

type PurposesByLevel = Readonly<Record<CustomDifficulty, readonly ChallengePurposeTag[]>>;
export type CustomRow = {
  addresses: readonly CustomAddress[];
  relations: readonly ChallengeRelation[];
  defaultRelation?: ChallengeRelation;
  /** 난이도별로 실제 있는 명목(서버 `challengePurposeTags`와 같은 값 — T2). */
  purposes: PurposesByLevel;
  knownInfo: boolean;
};

export const CHALLENGE_CUSTOM_TABLE: Readonly<Record<string, CustomRow>> = {
  "family-accident-deepvoice": {
    addresses: ["엄마", "아빠"],
    relations: ["son", "daughter"],
    defaultRelation: "son",
    purposes: { beginner: ["settlement"], intermediate: ["settlement"], advanced: ["settlement", "repair"] },
    knownInfo: true,
  },
  "grandchild-impersonation": {
    addresses: ["할머니", "할아버지"],
    relations: ["grandson", "granddaughter"],
    defaultRelation: "grandson",
    purposes: { beginner: ["money"], intermediate: ["money"], advanced: ["voucher"] },
    knownInfo: true,
  },
  // 자녀 납치 — 금액만(호칭 · 관계 · 명목 · 아는 정보 칸 0).
  "kidnapping-threat": {
    addresses: [],
    relations: [],
    purposes: { beginner: [], intermediate: [], advanced: [] },
    knownInfo: false,
  },
};

export function customRowFor(scenarioId: string | null | undefined): CustomRow | undefined {
  return scenarioId && Object.prototype.hasOwnProperty.call(CHALLENGE_CUSTOM_TABLE, scenarioId) ? CHALLENGE_CUSTOM_TABLE[scenarioId] : undefined;
}

/** 난이도 없는 진입 = 서버가 중급으로 확정하므로 중급 표를 본다(문서 1절). */
export function levelOrDefault(level: string | null | undefined): CustomDifficulty {
  return level === "beginner" || level === "advanced" ? level : "intermediate";
}

const LEVEL_PHRASE: Readonly<Record<string, string>> = {
  beginner: "초급",
  intermediate: "중급",
  advanced: "고급",
};
const LEVELS: readonly CustomDifficulty[] = ["beginner", "intermediate", "advanced"];

/** 이 시나리오 · 난이도에서 그 명목 변형이 있는가(P2 · P3). */
export function purposeAvailable(row: CustomRow, level: CustomDifficulty, tag: ChallengePurposeTag): boolean {
  return row.purposes[level].includes(tag);
}

/** 이 시나리오에서 고를 수 있는 모든 명목(칩 순서 — 표에 처음 나온 순서). */
export function purposeChips(row: CustomRow): ChallengePurposeTag[] {
  const out: ChallengePurposeTag[] = [];
  for (const level of LEVELS) for (const tag of row.purposes[level]) if (!out.includes(tag)) out.push(tag);
  return out;
}

/** Q5 — 비활성 칩 아래 글. 있는 난이도를 표에서 읽어 만든다(손주 고급 '송금' 없음 · 초급 · 중급에서만). */
export function purposeUnavailableLine(row: CustomRow, tag: ChallengePurposeTag): string {
  const levels = LEVELS.filter((l) => row.purposes[l].includes(tag));
  if (levels.length === 0) return "";
  if (levels.length === 3) return "";
  return `${levels.map((l) => LEVEL_PHRASE[l]).join(" · ")}에서만 있어요`;
}

// ── 요구 금액(4-4) ───────────────────────────────────────────────────────────────────────────────

export function isValidDemandWon(v: number): boolean {
  return (
    Number.isSafeInteger(v) &&
    v >= CHALLENGE_DEMAND_MIN_WON &&
    v <= CHALLENGE_DEMAND_MAX_WON &&
    v % CHALLENGE_DEMAND_UNIT_WON === 0
  );
}

/** 숫자 칸 정리 — 숫자만(붙여넣은 글자 · 쉼표 제거). */
export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "");
}

/** 직접 입력(만 원 단위 글) → 원. 범위 밖 · 10의 배수 아님 · 빈 값 = null(M6). */
export function parseDemandMan(raw: string): number | null {
  const digits = digitsOnly(raw);
  if (!digits || digits.length > 4) return null;
  const won = Number(digits) * 10_000;
  return isValidDemandWon(won) ? won : null;
}

export const DEMAND_INPUT_ERROR_LINE = "30만 ~ 300만 원 사이, 10만 원 단위로 넣어 주세요.";
export const VOUCHER_DEMAND_ERROR_LINE = "상품권은 30만 ~ 100만 원 사이, 10만 원 단위로 정해 주세요.";

/** 이 난이도의 요구 금액 상한. */
export function demandMaxWon(row: CustomRow, level: CustomDifficulty): number {
  return row.purposes[level].includes("voucher") ? CHALLENGE_VOUCHER_DEMAND_MAX_WON : CHALLENGE_DEMAND_MAX_WON;
}

export function manwon(won: number): string {
  return `${won / 10_000}만 원`;
}

export type DemandChoice = "auto" | "custom" | number; // number = 칩 값(만 원)

/** M2 · M2b · M2c — 자동 미리보기 줄. */
export function autoDemandPreview(scenarioId: string, purposeTag: ChallengePurposeTag | null): string {
  if (scenarioId === "kidnapping-threat") return `자동: ${manwon(KIDNAP_AUTO_DEMAND_WON)}`;
  if (purposeTag) return `자동: ${manwon(AUTO_DEMAND_WON_BY_PURPOSE[purposeTag])}`;
  return "자동: 상황에 맞춰 정해져요(50만 ~ 300만 원)";
}

// ── 폼 상태 · 요청 조립(4-6) ─────────────────────────────────────────────────────────────────────

export type CustomForm = {
  address: CustomAddress | null;
  relation: ChallengeRelation | null;
  purposeTag: ChallengePurposeTag | null; // null = 자동
  demand: DemandChoice;
  demandInput: string; // 직접 입력 글(만 원)
  knownOpen: boolean;
  recipientName: string;
  region: string; // "" = 고르지 않음
  placeKind: ChallengePlaceKind | null;
};

export const EMPTY_CUSTOM_FORM: CustomForm = {
  address: null,
  relation: null,
  purposeTag: null,
  demand: "auto",
  demandInput: "",
  knownOpen: false,
  recipientName: "",
  region: "",
  placeKind: null,
};

/** P5 — 복원 · 난이도 변경으로 지금 난이도에서 없는 명목이면 자동으로 돌린다. 바뀌었는지도 알린다. */
export function reconcileForm(form: CustomForm, row: CustomRow, level: CustomDifficulty): { form: CustomForm; purposeReset: boolean } {
  if (form.purposeTag && !purposeAvailable(row, level, form.purposeTag)) {
    return { form: { ...form, purposeTag: null }, purposeReset: true };
  }
  return { form, purposeReset: false };
}

export type NameReader = (raw: string) => string | null;

export type FormProblems = { demand: boolean; name: boolean };

/** 입력 오류(M6 · K4). */
export function formProblems(form: CustomForm, row: CustomRow, readName: NameReader, level: CustomDifficulty): FormProblems {
  const won = form.demand === "custom" ? parseDemandMan(form.demandInput) : form.demand === "auto" ? 0 : form.demand * 10_000;
  const demand = won === null || won > demandMaxWon(row, level);
  const name = row.knownInfo && readName(form.recipientName) === null;
  return { demand, name };
}

/** 대상 시나리오에서 만들기 버튼이 꺼지는가(B2 · B3). */
export function customBlocksSubmit(form: CustomForm, row: CustomRow, readName: NameReader, level: CustomDifficulty): boolean {
  if (row.addresses.length > 0 && !form.address) return true;
  const p = formProblems(form, row, readName, level);
  return p.demand || p.name;
}

/**
 * B1 · B4 · B5 — 요청 객체. 대상 밖 = undefined(필드 부재). 납치 = 항상 `{}` 이상(Q2). 빈 키 · `autoFilled` · 표 밖 키 0.
 * 호출 전에 `customBlocksSubmit`이 false여야 한다(아니면 잘못된 칸은 싣지 않는다).
 */
export function buildChallengeCustomRequest(
  scenarioId: string | null | undefined,
  form: CustomForm,
  level: CustomDifficulty,
  readName: NameReader,
): ChallengeCustomRequest | undefined {
  const row = customRowFor(scenarioId);
  if (!row) return undefined;
  const out: ChallengeCustomRequest = {};
  if (row.addresses.length > 0) {
    if (form.address && row.addresses.includes(form.address)) out.familyAddress = form.address;
    if (form.relation && row.relations.includes(form.relation)) out.relation = form.relation;
    if (form.purposeTag && purposeAvailable(row, level, form.purposeTag)) out.purposeTag = form.purposeTag;
  }
  if (typeof form.demand === "number") {
    const won = form.demand * 10_000;
    if (isValidDemandWon(won)) out.demandWon = won;
  } else if (form.demand === "custom") {
    const won = parseDemandMan(form.demandInput);
    if (won !== null) out.demandWon = won;
  }
  if (row.knownInfo) {
    const name = readName(form.recipientName);
    const info: NonNullable<ChallengeCustomRequest["knownInfo"]> = {};
    if (name) info.recipientName = name;
    if (form.region) info.region = form.region;
    if (form.placeKind && CHALLENGE_PLACE_KINDS.includes(form.placeKind)) info.placeKind = form.placeKind;
    if (Object.keys(info).length > 0) out.knownInfo = info;
  }
  return out;
}

/** K8 · K9 — 아는 정보 머리줄. */
export function knownInfoSummary(form: CustomForm, readName: NameReader): string {
  const parts = [readName(form.recipientName) || "", form.region, form.placeKind ?? ""].filter(Boolean);
  return `사기범이 아는 것 — ${parts.length > 0 ? parts.join(" · ") : "모름(자동)"}`;
}

// ── 서버 거부 사유 → 화면(6절) ───────────────────────────────────────────────────────────────────

export type CustomErrorSlot = "address" | "relation" | "purpose" | "demand" | "name" | "form";
export const CUSTOM_COMMON_ERROR_LINE = "통화 내용 설정을 확인해 주세요. 다시 시도해 주세요.";

/** 서버 `customization.ts`의 모든 `fail("…")` 사유(T8 대조). 키가 없는 사유 = 맞춤 거부가 아니다(null). */
export const CUSTOM_ERROR_TABLE: Readonly<Record<string, { slot: CustomErrorSlot; line: string }>> = {
  "family-address-required": { slot: "address", line: "받는 분을 부를 호칭을 골라 주세요." },
  "family-address-invalid": { slot: "address", line: "받는 분을 부를 호칭을 골라 주세요." },
  "challenge-relation-invalid": { slot: "relation", line: "관계를 다시 골라 주세요." },
  "challenge-purpose-unavailable": { slot: "purpose", line: "이 난이도에는 없는 상황이라 자동으로 바꿨어요. 다시 만들어 주세요." },
  "challenge-purpose-invalid": { slot: "purpose", line: "이 난이도에는 없는 상황이라 자동으로 바꿨어요. 다시 만들어 주세요." },
  "challenge-demand-invalid": { slot: "demand", line: DEMAND_INPUT_ERROR_LINE },
  "challenge-known-info-invalid": { slot: "name", line: "실제 회사 · 은행 이름처럼 보여요. 다른 이름을 넣어 주세요." },
  "challenge-custom-not-supported": { slot: "form", line: CUSTOM_COMMON_ERROR_LINE },
  "challenge-relation-not-supported": { slot: "form", line: CUSTOM_COMMON_ERROR_LINE },
  "challenge-known-info-not-supported": { slot: "form", line: CUSTOM_COMMON_ERROR_LINE },
  "challenge-custom-invalid": { slot: "form", line: CUSTOM_COMMON_ERROR_LINE },
};

export function customErrorFor(reason: string | null): { slot: CustomErrorSlot; line: string } | null {
  return reason && Object.prototype.hasOwnProperty.call(CUSTOM_ERROR_TABLE, reason) ? CUSTOM_ERROR_TABLE[reason] : null;
}

/** 서버가 `failed-precondition`으로 내는 같은 계열 사유(`assignFlowVariantForChallenge`)도 상황 칸으로 보낸다. */
export const CUSTOM_PURPOSE_UNAVAILABLE_REASON = "challenge-purpose-unavailable";

// ── 녹음 다녀온 뒤 복원(8절 S1 ~ S5) ─────────────────────────────────────────────────────────────

export const CUSTOM_DRAFT_KEY = "challenge.customDraft";

export type DraftValues = {
  displayName: string;
  persona: Record<string, string>;
  custom: CustomForm;
};
type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

/** S1 — 저장 실패는 조용히 넘긴다(비차단). */
export function saveDraft(storage: StorageLike | null, scenarioId: string, level: string | null, values: DraftValues): void {
  try {
    storage?.setItem(CUSTOM_DRAFT_KEY, JSON.stringify({ scenarioId, difficultyLevel: level, values }));
  } catch {
    // 비차단.
  }
}

/** S5 · S3. */
export function clearDraft(storage: StorageLike | null): void {
  try {
    storage?.removeItem(CUSTOM_DRAFT_KEY);
  } catch {
    // 비차단.
  }
}

const isStr = (v: unknown): v is string => typeof v === "string";

/** S4 — 칸 단위로 표 밖 값을 버린다. */
function sanitizeCustom(raw: unknown, row: CustomRow | undefined, regions: readonly string[]): CustomForm {
  const f: CustomForm = { ...EMPTY_CUSTOM_FORM };
  if (!raw || typeof raw !== "object" || !row) return f;
  const r = raw as Record<string, unknown>;
  if (row.addresses.includes(r.address as CustomAddress)) f.address = r.address as CustomAddress;
  if (row.relations.includes(r.relation as ChallengeRelation)) f.relation = r.relation as ChallengeRelation;
  if (purposeChips(row).includes(r.purposeTag as ChallengePurposeTag)) f.purposeTag = r.purposeTag as ChallengePurposeTag;
  if (r.demand === "auto" || r.demand === "custom") f.demand = r.demand;
  else if (typeof r.demand === "number" && DEMAND_CHIP_MAN.includes(r.demand)) f.demand = r.demand;
  if (isStr(r.demandInput)) f.demandInput = digitsOnly(r.demandInput).slice(0, 4);
  if (row.knownInfo) {
    // F3 — 복원하면 접힘 + 요약 머리줄(펼침은 저장하지 않는다 · 오류 때만 자동 펼침).
    if (isStr(r.recipientName)) f.recipientName = r.recipientName.slice(0, 20);
    if (isStr(r.region) && regions.includes(r.region)) f.region = r.region;
    if (CHALLENGE_PLACE_KINDS.includes(r.placeKind as ChallengePlaceKind)) f.placeKind = r.placeKind as ChallengePlaceKind;
  }
  return f;
}

/** S2 ~ S4 — 저장값 읽기. 다른 시나리오 · 깨진 JSON = 지우고 null. */
export function loadDraft(
  storage: StorageLike | null,
  scenarioId: string,
  regions: readonly string[],
  personaKeys: readonly string[],
): DraftValues | null {
  let text: string | null = null;
  try {
    text = storage?.getItem(CUSTOM_DRAFT_KEY) ?? null;
  } catch {
    return null;
  }
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    clearDraft(storage);
    return null;
  }
  if (!parsed || typeof parsed !== "object" || (parsed as { scenarioId?: unknown }).scenarioId !== scenarioId) {
    clearDraft(storage);
    return null;
  }
  const values = (parsed as { values?: unknown }).values;
  const v = values && typeof values === "object" ? (values as Record<string, unknown>) : {};
  const persona: Record<string, string> = {};
  if (v.persona && typeof v.persona === "object") {
    for (const k of personaKeys) {
      const x = (v.persona as Record<string, unknown>)[k];
      if (isStr(x)) persona[k] = x.slice(0, 20);
    }
  }
  return {
    displayName: isStr(v.displayName) ? v.displayName.slice(0, 40) : "",
    persona,
    custom: sanitizeCustom(v.custom, customRowFor(scenarioId), regions),
  };
}

// ── 공유 화면 확인 1줄(9절) ──────────────────────────────────────────────────────────────────────

type ServerSummary = {
  familyAddress?: string;
  purposeTag?: ChallengePurposeTag;
  demandWon: number;
  autoFilled: readonly string[];
};

/** C1 ~ C6. 요청을 보내지 않았거나 서버가 요약을 주지 않으면 줄 없음(null · C6). */
export function shareConfirmLine(
  scenarioId: string | null | undefined,
  summary: ServerSummary | undefined,
  knownInfoSent: { recipientName: boolean; region: boolean; placeKind: boolean } | null,
): string | null {
  if (!summary || !customRowFor(scenarioId)) return null;
  const auto = (k: string) => summary.autoFilled.includes(k);
  const money = manwon(summary.demandWon);
  if (scenarioId === "kidnapping-threat") {
    return auto("demandWon") ? `금액은 자동으로 ${money}이에요.` : `${money}을 요구해요.`;
  }
  const who = summary.familyAddress ? `받는 분을 '${summary.familyAddress}'로 부르고, ` : "";
  const why = summary.purposeTag ? `${PURPOSE_WITH[summary.purposeTag]} ` : "";
  const autoMark = auto("purposeTag") || auto("demandWon") ? "(자동)" : "";
  let line = `${who}${why}${money}을 요구해요${autoMark}.`;
  if (knownInfoSent) {
    const kinds = [knownInfoSent.recipientName && "받는 분 이름", knownInfoSent.region && "사는 곳", knownInfoSent.placeKind && "다니는 곳"].filter(Boolean);
    if (kinds.length > 0) line += ` 사기범은 ${kinds.join(" · ")}을 알고 있어요.`;
  }
  return line;
}
