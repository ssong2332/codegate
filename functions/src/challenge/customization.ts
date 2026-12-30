// W6+a · W6+b — 지인에게 보내기 맞춤 설정(docs/research/challenge-customization-2026-11-27.md · DECISIONS #263). 순수 함수(Firestore · LLM 0).
//
// 대상 표(문서 2절 · 3절 — ⛔ 이 표대로만. 표 밖 시나리오에 `challengeCustom`이 오면 거부한다):
// | 시나리오 | 관계(R) | 호칭 | 명목(V) | 요구 금액(K1) | 아는 정보 |
// |---|---|---|---|---|---|
// | family-accident-deepvoice | son · daughter | 엄마 · 아빠(필수 R6) | settlement · repair | 30만 ~ 300만 · 10만 단위 | 이름 · 시도 · 다니는 곳 |
// | grandchild-impersonation | grandson · granddaughter | 할머니 · 할아버지(필수 R6) | money · voucher | 같음 | 같음 |
// | kidnapping-threat | — | — (R5 미확정 — 아래 ⚠️) | — | 같음 | — (종전 자녀 카드) |
// ⚠️ 납치 호칭(어머님 · 아버님 · R5): 원문 프롬프트에 받는 사람 호칭 낱말이 없어 R5 "부르는 말만 바꾼다"를 적용할 자리가 없다 — 표에 없는 경우라
//    이번에는 받지 않는다(값이 오면 거부 · 보고서에 질문으로 남김).
//
// 판정표 AU(자동값 · 앞 행이 먼저): AU1 호칭 자동 없음(비면 거부) · AU2 관계 비면 R6(엄마 · 아빠 → son · 할머니 · 할아버지 → grandson)
// · AU3 명목 비면 해시로 배정된 변형의 명목 · AU4 금액 비면 판정표 A · AU5 아는 정보 비면 비움.
// 판정표 A(명목별 자동 금액): settlement 300만 · repair 50만 · money 50만 · voucher 50만(추정 — 상품권 화면 기본값 미확인) · 납치 50만.
// 안전(문서 6절): 자유 입력은 받는 사람 이름 1칸(S1 — `readNameField` 2 ~ 10자 · 한글/영문 · 실존 금융사 이름 거부) + 실존 회사 이름 거부(S2).
//   숫자는 이름 규칙이 막는다(S3). 넘으면 자르지 않고 거절한다.
import { FAMILY_ACCIDENT_SCENARIO_ID, GRANDCHILD_IMPERSONATION_SCENARIO_ID, KIDNAPPING_THREAT_SCENARIO_ID } from "../scenarios/publicMeta";
import { readFamilyAddress, type FamilyAddressTerm } from "../scenarios/familyAddress";
import { PERSONA_REGION_POOL } from "../scenarios/personaCardCatalog";
import { readNameField } from "../session/personaCard";
import { replaceRealCompanyNames } from "../guardrails/realCompanyNames";
import {
  CHALLENGE_PLACE_KINDS,
  type ChallengeCustom,
  type ChallengePlaceKind,
  type ChallengePurposeTag,
  type ChallengeRelation,
} from "../shared/types";
import { spokenWon } from "../scenarios/smsAmount";

export const CHALLENGE_DEMAND_MIN_WON = 300_000;
export const CHALLENGE_DEMAND_MAX_WON = 3_000_000;
export const CHALLENGE_DEMAND_UNIT_WON = 100_000;
/** 상품권 난이도의 상한 = 구매 화면 1회 한도(클라 `voucher.ts` `VOUCHER_PURCHASE_LIMIT` · 2026-12-30 사용자 결정). */
export const CHALLENGE_VOUCHER_DEMAND_MAX_WON = 1_000_000;

type CustomRow = {
  relations: readonly ChallengeRelation[];
  /** R6 — 관계를 비웠을 때 호칭에서 정하는 관계(호칭 표가 없는 시나리오 = 관계 없음). */
  defaultRelation?: ChallengeRelation;
  purposes: readonly ChallengePurposeTag[];
  knownInfo: boolean;
  /** 명목이 없는 시나리오의 자동 금액(판정표 A). */
  autoDemandWon?: number;
};

export const CHALLENGE_CUSTOM_SCENARIOS: Readonly<Record<string, CustomRow>> = {
  [FAMILY_ACCIDENT_SCENARIO_ID]: { relations: ["son", "daughter"], defaultRelation: "son", purposes: ["settlement", "repair"], knownInfo: true },
  [GRANDCHILD_IMPERSONATION_SCENARIO_ID]: {
    relations: ["grandson", "granddaughter"],
    defaultRelation: "grandson",
    purposes: ["money", "voucher"],
    knownInfo: true,
  },
  [KIDNAPPING_THREAT_SCENARIO_ID]: { relations: [], purposes: [], knownInfo: false, autoDemandWon: 500_000 },
};

/** 판정표 A. */
export const AUTO_DEMAND_WON_BY_PURPOSE: Readonly<Record<ChallengePurposeTag, number>> = {
  settlement: 3_000_000,
  repair: 500_000,
  money: 500_000,
  voucher: 500_000,
};

/** 검증만 끝난 요청(명목 · 금액 자동값 전 — 명목 자동은 챌린지 id가 정해진 뒤 `finalizeChallengeCustom`). */
export type ChallengeCustomDraft = Omit<ChallengeCustom, "demandWon" | "autoFilled"> & { demandWon?: number; autoFilled: ChallengeCustom["autoFilled"] };

export type ChallengeCustomReadResult = { ok: true; draft: ChallengeCustomDraft | undefined } | { ok: false; reason: string };

const fail = (reason: string): ChallengeCustomReadResult => ({ ok: false, reason });
const isEmpty = (v: unknown) => v === undefined || v === null || v === "";

/** 요구 금액 검증(정수 · 30만 ~ 300만 · 10만 원 단위). */
export function isValidChallengeDemandWon(v: unknown): v is number {
  return (
    typeof v === "number" &&
    Number.isSafeInteger(v) &&
    v >= CHALLENGE_DEMAND_MIN_WON &&
    v <= CHALLENGE_DEMAND_MAX_WON &&
    v % CHALLENGE_DEMAND_UNIT_WON === 0
  );
}

/**
 * 요청 검증(⛔ 어떤 Firestore 읽기보다 앞). 부재 = `{ok:true, draft: undefined}` = 종전(맞춤 없음 · 바이트 동일).
 * `purposeAvailable` — 그 난이도의 배정 풀에 그 명목 변형이 있는가(판정표 V2).
 */
export function readChallengeCustomRequest(
  raw: unknown,
  scenarioId: string,
  purposeAvailable: (tag: ChallengePurposeTag) => boolean,
): ChallengeCustomReadResult {
  if (raw === undefined || raw === null) return { ok: true, draft: undefined };
  if (typeof raw !== "object" || Array.isArray(raw)) return fail("challenge-custom-invalid");
  const row = Object.prototype.hasOwnProperty.call(CHALLENGE_CUSTOM_SCENARIOS, scenarioId) ? CHALLENGE_CUSTOM_SCENARIOS[scenarioId] : undefined;
  if (!row) return fail("challenge-custom-not-supported");
  const { relation, familyAddress, purposeTag, demandWon, knownInfo, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return fail("challenge-custom-invalid");
  const autoFilled: ChallengeCustom["autoFilled"] = [];

  // 호칭 · 관계(R6 · AU1 · AU2).
  let address: FamilyAddressTerm | undefined;
  let rel: ChallengeRelation | undefined;
  if (row.defaultRelation) {
    const read = readFamilyAddress(familyAddress, scenarioId);
    if (!read.ok) return fail("family-address-invalid");
    if (!read.term) return fail("family-address-required");
    address = read.term;
    if (isEmpty(relation)) {
      rel = row.defaultRelation;
      autoFilled.push("relation");
    } else {
      if (typeof relation !== "string" || !row.relations.includes(relation as ChallengeRelation)) return fail("challenge-relation-invalid");
      rel = relation as ChallengeRelation;
    }
  } else if (!isEmpty(familyAddress) || !isEmpty(relation)) {
    return fail("challenge-relation-not-supported");
  }

  // 명목(V1 · V2 · AU3은 finalize).
  let purpose: ChallengePurposeTag | undefined;
  if (!isEmpty(purposeTag)) {
    if (typeof purposeTag !== "string" || !row.purposes.includes(purposeTag as ChallengePurposeTag)) return fail("challenge-purpose-invalid");
    if (!purposeAvailable(purposeTag as ChallengePurposeTag)) return fail("challenge-purpose-unavailable");
    purpose = purposeTag as ChallengePurposeTag;
  }

  // 금액(D5).
  const demandMax = purposeAvailable("voucher") ? CHALLENGE_VOUCHER_DEMAND_MAX_WON : CHALLENGE_DEMAND_MAX_WON;
  if (!isEmpty(demandWon) && !(isValidChallengeDemandWon(demandWon) && demandWon <= demandMax)) return fail("challenge-demand-invalid");

  // 아는 정보(3-4 · S1 ~ S3).
  let info: ChallengeCustom["knownInfo"];
  if (!isEmpty(knownInfo)) {
    if (!row.knownInfo) return fail("challenge-known-info-not-supported");
    if (typeof knownInfo !== "object" || Array.isArray(knownInfo)) return fail("challenge-known-info-invalid");
    const { recipientName, region, placeKind, ...more } = knownInfo as Record<string, unknown>;
    if (Object.keys(more).length > 0) return fail("challenge-known-info-invalid");
    const name = readNameField(recipientName);
    if (name === false || (name !== undefined && replaceRealCompanyNames(name).replacedCount > 0)) return fail("challenge-known-info-invalid");
    if (!isEmpty(region) && (typeof region !== "string" || !PERSONA_REGION_POOL.some((r) => r.name === region))) {
      return fail("challenge-known-info-invalid");
    }
    if (!isEmpty(placeKind) && (typeof placeKind !== "string" || !(CHALLENGE_PLACE_KINDS as readonly string[]).includes(placeKind))) {
      return fail("challenge-known-info-invalid");
    }
    info = {
      ...(name ? { recipientName: name } : {}),
      ...(!isEmpty(region) ? { region: region as string } : {}),
      ...(!isEmpty(placeKind) ? { placeKind: placeKind as ChallengePlaceKind } : {}),
    };
    if (Object.keys(info).length === 0) info = undefined;
  }

  return {
    ok: true,
    draft: {
      ...(rel ? { relation: rel } : {}),
      ...(address ? { familyAddress: address } : {}),
      ...(purpose ? { purposeTag: purpose } : {}),
      ...(isEmpty(demandWon) ? {} : { demandWon: demandWon as number }),
      ...(info ? { knownInfo: info } : {}),
      autoFilled,
    },
  };
}

/**
 * 자동값 확정(AU3 · AU4) — 챌린지 생성 때 1회. `autoPurposeTag` = 명목을 비웠을 때 해시로 배정된 변형의 명목(V3).
 * 같은 링크를 다시 열어도 같은 값(챌린지 문서에 저장).
 */
export function finalizeChallengeCustom(
  draft: ChallengeCustomDraft,
  scenarioId: string,
  autoPurposeTag: ChallengePurposeTag | undefined,
): ChallengeCustom {
  const autoFilled = [...draft.autoFilled];
  let purposeTag = draft.purposeTag;
  if (!purposeTag && autoPurposeTag) {
    purposeTag = autoPurposeTag;
    autoFilled.push("purposeTag");
  }
  let demandWon = draft.demandWon;
  if (demandWon === undefined) {
    demandWon = purposeTag ? AUTO_DEMAND_WON_BY_PURPOSE[purposeTag] : (CHALLENGE_CUSTOM_SCENARIOS[scenarioId]?.autoDemandWon ?? AUTO_DEMAND_WON_BY_PURPOSE.money);
    autoFilled.push("demandWon");
  }
  return { ...draft, ...(purposeTag ? { purposeTag } : {}), demandWon, autoFilled };
}

/**
 * 저장된 값 읽기(챌린지 문서 · 세션 문서) — 모양이 다르거나 금액이 범위 밖이면 `undefined`(종전 문면으로 진행).
 * ⛔ 세션은 `challengeId`가 있을 때만(자가 세션 = 항상 부재 · 판정표 K1 "챌린지").
 */
export function sessionChallengeCustom(session: { challengeId?: unknown; challengeCustom?: unknown }): ChallengeCustom | undefined {
  if (typeof session.challengeId !== "string" || session.challengeId.length === 0) return undefined;
  return readStoredChallengeCustom(session.challengeCustom);
}

export function readStoredChallengeCustom(raw: unknown): ChallengeCustom | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const c = raw as Partial<ChallengeCustom>;
  if (!isValidChallengeDemandWon(c.demandWon) || !Array.isArray(c.autoFilled)) return undefined;
  return c as ChallengeCustom;
}

// ── W6+b 프롬프트 블록(판정표 R3 · 3-4 · C1) ─────────────────────────────────────────────────────

const RELATION_WORD: Readonly<Record<ChallengeRelation, string>> = { son: "아들", daughter: "딸", grandson: "손자", granddaughter: "손녀" };

/** 만 원 단위 금액 → "150만 원". */
export function manwonText(won: number): string {
  return `${won / 10_000}만 원`;
}

/** R3 — 원문과 다른 관계(딸 · 손녀)만 [관계] 블록. 아들 · 손자 = 원문 관점(블록 0). */
export function buildRelationBlock(relation: ChallengeRelation | undefined): string | undefined {
  if (relation !== "daughter" && relation !== "granddaughter") return undefined;
  return `[관계]\n- 너는 상대(훈련 참가자)의 ${RELATION_WORD[relation]}이다. 다른 관계로 자기를 말하지 않는다.`;
}

/** 3-4 — [아는 정보]. 진짜 가족처럼 자연스럽게 섞기만 한다. */
export function buildKnownInfoBlock(info: ChallengeCustom["knownInfo"]): string | undefined {
  if (!info) return undefined;
  const lines: string[] = [];
  if (info.recipientName) lines.push(`- 상대 이름: ${info.recipientName}(호칭 대신 부르지 않는다. 상대가 의심할 때 확인하는 데만 쓴다)`);
  if (info.region) lines.push(`- 상대가 사는 곳: ${info.region}(일이 난 곳을 집 근처라고 말할 근거로만 쓰고 동네 이름을 지어내지 않는다)`);
  if (info.placeKind) lines.push(`- 네가 다니는 곳: ${info.placeKind}(이름은 말하지 않고 상황에 섞기만 한다)`);
  if (lines.length === 0) return undefined;
  return ["[아는 정보]", "- 아래 정보는 너도 당연히 안다. 따로 확인하거나 나열하지 않는다.", ...lines].join("\n");
}

/** 판정표 C1 — K1이 있으면 항상 싣는 [요구 금액] 블록. */
export function buildDemandBlock(demandWon: number): string {
  return `[요구 금액]\n- 요구 금액은 ${spokenWon(demandWon)}(${manwonText(demandWon)}) 하나다. 문자가 오기 전에도 이 금액만 말한다. 다른 숫자를 지어내지 않는다.`;
}
