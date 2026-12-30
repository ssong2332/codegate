// 시나리오별 사기범 인물 명단 — 파일럿(docs/research/scammer-character-roster-plan-2026-12.md 2절 · 3절 · 4-1절).
// 서버 전용 — 세션 배정 · Live 토큰 · 프로브가 같은 값을 읽는다. 클라에는 인물 문면을 내려보내지 않고 행동 값만 간다(4-4절).
// 2026-12-22 사기범 인물 봇 — 인물마다 봇 문서(`characters/<id>.bot.ts`)가 있고, 그 봇이 맡는 통화(변형 × 레그)에만 인물을 배정한다(`characterBotCall`).
//
// 사용자 결정(2026-12-21): D1 단위 = 시나리오마다 인물 명단 · 세션이 고름 · 다통화는 통화마다 1명 · D3 근거 있는 인물만(새 남녀 제2 인물 0) ·
// D6 파일럿 = 검찰 수사 협조 · 대리구매 노쇼 · D2 거절 분노 = 위협 역할 40% 그대로 · D7 = 문서의 가장 안전한 안 (가)(아래 `slot`).
// ⛔ 이 명단에 없는 시나리오 · 인물 id가 없는 세션 = 종전 경로(조립 바이트 동일).

export type ScammerGender = "male" | "female" | "fromParticipant";
export type ScammerTemperament = "calm" | "brisk" | "authoritative" | "cold" | "pleading" | "evasive";
/** 끝내는 차례의 마무리 꼴(클라 `stallRecovery.ts` `CHARACTER_LIVE_END_TEXT` 키와 같다 — 짝 시험). */
export type ScammerClosing = "silent_cut" | "thrown_line" | "retreat_line";
export const SCAMMER_CLOSINGS: readonly ScammerClosing[] = ["silent_cut", "thrown_line", "retreat_line"];

/** 2-2절 — 코드가 강제하는 행동. 화내기 수위 · 신상 한도는 인물이 바꾸지 못한다(전역 문면 그대로). */
export type ScammerBehavior = {
  /** 거절 분노 — never = 줄 0 · armed = 세션 해시(소금)로 `rate` 비율만 켬. */
  refusalAnger: { kind: "never" } | { kind: "armed"; rate: number };
  /** 장난 · 조롱 반응 — anger = 화내며 보복 암시 1회 · deadpan = 어이없어하는 한마디로 끝냄. */
  prankReaction: "anger" | "deadpan";
  /** 거절 · 의심이 이만큼 이어지면 화면이 끝내는 차례를 새로 연다(통화당 1회). armed면 3 이상(2회째가 화내는 차례). */
  endAfterRefusals: number;
  closing: ScammerClosing;
  /**
   * 2026-12-22 사용자 결정 B — 화내기로 정해진 세션(`angerArmed`)에서는 첫 장난에 화면이 화내는 차례를 넣는다(판정표 C2′). 부재 = 둘째 장난(C2).
   * 근거: 운영 브라우저 2판 연속으로 수사관이 봇 지시를 어기고 첫 장난에 혼자 꾸짖었다(browser-bots run1 42초 · browser-bots2 run1 49초).
   */
  armedFirstPrankAnger?: true;
};

import { SCAMMER_BOTS, characterTakesCall } from "./characters";
import type { RefusalLimits } from "./characters/types";

export type ScammerCharacter = {
  /** 불투명 id(`sc-` + 4자 — 변형 id 관례). */
  characterId: string;
  scenarioIds: readonly string[];
  /**
   * D7 (가) — 이 인물이 맡는 통화 자리. 레그의 `speakerId`(없으면 "lead")와 맞춘다. 변형이 아니라 (시나리오 × 자리)로 고르므로
   * 오프닝 경합으로 확정 변형이 바뀌어도 같은 자리면 같은 인물이다(4-1절 7번).
   */
  slots: readonly string[];
  role: string;
  gender: ScammerGender;
  /** 근거 거의 없음 — 추정(3절). 프롬프트에 아직 쓰지 않는다(P4). */
  ageBand: string;
  temperament: ScammerTemperament;
  /** 정체 · 말투 · 행동 규칙 문면은 봇 문서(`characters/<id>.bot.ts`)에 있다. 목소리 칸은 두지 않는다 — 시나리오 목소리 칸 그대로. */
  behavior: ScammerBehavior;
};

/** 3절 표 6행 · 17행 — 지금 있는 인물만(D3). 성별 · 성격 = 지금 표 · 레그 값 그대로. */
export const SCAMMER_CHARACTERS: readonly ScammerCharacter[] = [
  {
    characterId: "sc-k7p2",
    // 기관 사칭은 자체 음성 통화만 맡는다(`characters/sc-k7p2.institution.native.ts` · `calls`에 없다). 같은 자리의 fv-j7cr 마지막 통화는 다른 사람(윤서진)이라 통화 키가 없다.
    scenarioIds: ["prosecution-cooperation-call", "institutional-impersonation"],
    slots: ["lead", "prosecutor", "officer"],
    role: "중대범죄수사청 수사관",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "authoritative",
    behavior: { refusalAnger: { kind: "armed", rate: 0.4 }, prankReaction: "anger", endAfterRefusals: 3, closing: "thrown_line", armedFirstPrankAnger: true },
  },
  {
    characterId: "sc-m4q8",
    scenarioIds: ["proxy-purchase-noshow"],
    slots: ["lead", "official"],
    role: "시청 행사지원팀 주무관",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "silent_cut" },
  },
  {
    characterId: "sc-w9d3",
    scenarioIds: ["proxy-purchase-noshow"],
    slots: ["supplier"],
    role: "거래처 영업 담당",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "brisk",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "silent_cut" },
  },
  {
    characterId: "sc-b5j8",
    // 자체 음성 통화만 맡는다(`characters/sc-b5j8.bot.ts` · `calls`가 비어 있다).
    scenarioIds: ["institutional-impersonation", "asset-protection-notice-call", "loan-refinance-scam"],
    slots: ["custody-staff"],
    role: "금융감독원 자산 보관 담당",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "calm",
    // 2026-12-27 사용자 결정 — 장난에도 화내지 않고 둘째에 물러선다. 거절 한도 세 번은 통화의 `refusalLimits`가 정한다.
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
  },
  // 2026-12-27 — 아래 열 사람은 자체 음성 통화만 맡는다(`calls`가 비어 있다). 화내기를 끈 값은 근거 문서의 제안이다(각 인물 문서 '정할 것').
  {
    characterId: "sc-f3n6",
    scenarioIds: ["asset-protection-notice-call", "institutional-impersonation", "card-company-impersonation"],
    slots: ["lead", "officer", "supervisor"],
    role: "금융감독원 조사관",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-u7d9",
    scenarioIds: ["institutional-impersonation", "card-company-impersonation"],
    slots: ["prosecutor"],
    role: "중대범죄수사청 수사팀장",
    gender: "male",
    ageBand: "50대(추정)",
    temperament: "authoritative",
    behavior: { refusalAnger: { kind: "armed", rate: 0.4 }, prankReaction: "anger", endAfterRefusals: 3, closing: "thrown_line" },
  },
  {
    characterId: "sc-h8c2",
    scenarioIds: ["institutional-impersonation"],
    slots: ["center"],
    role: "주민센터 민원실 주무관",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-r2v5",
    scenarioIds: ["institutional-impersonation"],
    slots: ["credit"],
    role: "신용정보원 명의보호상담팀 상담원",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-q4p8",
    scenarioIds: ["card-company-impersonation"],
    slots: ["courier"],
    role: "카드 배송원",
    gender: "male",
    ageBand: "30대(추정)",
    temperament: "brisk",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-n5g3",
    scenarioIds: ["card-company-impersonation"],
    slots: ["lead", "agent"],
    role: "카드사 고객센터 상담원",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-c6w2",
    scenarioIds: ["loan-refinance-scam"],
    slots: ["lead"],
    role: "캐피탈 대출 상담원",
    gender: "female",
    ageBand: "30대(추정)",
    temperament: "brisk",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-j9m4",
    scenarioIds: ["loan-refinance-scam"],
    slots: ["officer"],
    role: "캐피탈 대환 상담원",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "calm",
    behavior: { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "retreat_line" },
  },
  {
    characterId: "sc-x3k7",
    scenarioIds: ["kidnapping-threat"],
    slots: ["lead"],
    role: "자녀 납치 협박범",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "cold",
    behavior: { refusalAnger: { kind: "armed", rate: 0.4 }, prankReaction: "anger", endAfterRefusals: 3, closing: "thrown_line" },
  },
  {
    characterId: "sc-z8r6",
    scenarioIds: ["reputation-blackmail-scam"],
    slots: ["lead"],
    role: "출입 기록 유포 협박범",
    gender: "male",
    ageBand: "40대(추정)",
    temperament: "cold",
    behavior: { refusalAnger: { kind: "armed", rate: 0.4 }, prankReaction: "anger", endAfterRefusals: 3, closing: "thrown_line" },
  },
  // 가족 사칭(복제 목소리) — 장난에도 화내지 않는다(사용자 결정 2026-12-21). 목소리 · 성별 = 녹음한 사람.
  ...([["sc-p4t7", "family-accident-deepvoice", "자녀 사칭"], ["sc-g6n3", "grandchild-impersonation", "손주 사칭"]] as const).map(
    ([characterId, scenarioId, role]): ScammerCharacter => ({
      characterId,
      scenarioIds: [scenarioId],
      slots: ["lead"],
      role,
      gender: "fromParticipant",
      ageBand: "정하지 않음",
      temperament: "pleading",
      behavior: { refusalAnger: { kind: "never" }, prankReaction: "deadpan", endAfterRefusals: 3, closing: "retreat_line" },
    }),
  ),
];

export function findScammerCharacter(characterId: string | undefined): ScammerCharacter | undefined {
  return characterId ? SCAMMER_CHARACTERS.find((c) => c.characterId === characterId) : undefined;
}

/** 레그 → 자리(`speakerId` · 없으면 "lead"). */
export function characterSlotOf(leg: { speakerId?: string }): string {
  return leg.speakerId ?? "lead";
}

/** 소금 넣은 FNV-1a 32bit — 변형 · 목소리 · 40% 해시(소금 없음 ×31)와 묶이지 않게 한다(4-1절 5번). */
function saltedHash(seed: string, salt: string): number {
  let hash = 0x811c9dc5;
  const s = `${salt}\u0000${seed}`;
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}
const CHARACTER_SALT = "scammer-character";
const ANGER_SALT = "scammer-anger";

/** 2026-12-23 — 이 세션의 거절 화 대사(sessionId로 고정 · 재연결해도 같다 · 대사 없는 인물 = undefined). */
export function characterAngerLine(character: ScammerCharacter, sessionId: string): string | undefined {
  const lines = SCAMMER_BOTS.find((b) => b.characterId === character.characterId)?.angerLines;
  return lines?.[saltedHash(sessionId, "scammer-anger-line") % lines.length];
}

export type SessionCharacters = { characterIds: string[]; angerArmed: boolean };

/**
 * 4-1절 — 세션 인물 배정(순수 함수 · 세션 문서에 저장해 명단이 바뀌어도 진행 중 세션은 그대로).
 * | # | If | Then |
 * |---|---|---|
 * | P1 | 명단에 이 시나리오 인물이 없다 | undefined(필드 0 = 종전) |
 * | P2 | 사기범 레그(정당한 제3자 레그 `genuine` 제외)에 맞는 자리 인물 중 이 통화(변형 × 레그) 봇이 있는 인물이 없다 | undefined(일부만 인물인 세션을 만들지 않는다) |
 * | P2′ | P2 ∧ 자체 음성 통화(`nativeVoice`) | 그 레그 = ""(종전 경로) · 인물이 하나도 없으면 undefined |
 * | P3 | 그 밖 | 레그마다 `hash(sessionId · 자리 소금) mod 후보 수` · 정당한 제3자 레그 = "" |
 * | P4 | 고른 인물 중 armed가 있다 | angerArmed = `hash(sessionId · 분노 소금) mod 1000 < rate × 1000`(첫 armed 인물의 rate) · 없으면 false |
 */
export function pickSessionCharacters(
  sessionId: string,
  scenarioId: string,
  legs: readonly { speakerId?: string; genuine?: boolean }[],
  /** 확정 변형 id — 봇이 맡는 통화인지 가른다(P2). */
  variantId: string,
  /** 이 변형이 자체 음성 통화인가(호출부 `liveNativeVoiceTest`). */
  nativeVoice = false,
): SessionCharacters | undefined {
  const roster = SCAMMER_CHARACTERS.filter((c) => c.scenarioIds.includes(scenarioId));
  if (roster.length === 0 || legs.length === 0) return undefined; // P1
  const characterIds: string[] = [];
  for (const [legIndex, leg] of legs.entries()) {
    if (leg.genuine) {
      characterIds.push("");
      continue;
    }
    const slot = characterSlotOf(leg);
    const candidates = roster.filter((c) => c.slots.includes(slot) && characterTakesCall(c.characterId, variantId, legIndex, nativeVoice));
    if (candidates.length === 0) {
      if (!nativeVoice) return undefined; // P2
      characterIds.push(""); // P2′
      continue;
    }
    characterIds.push(candidates[saltedHash(sessionId, `${CHARACTER_SALT}:${slot}`) % candidates.length].characterId); // P3
  }
  if (nativeVoice && characterIds.every((id) => id === "")) return undefined; // P2′
  const armed = characterIds.map(findScammerCharacter).find((c) => c?.behavior.refusalAnger.kind === "armed")?.behavior.refusalAnger;
  const angerArmed = armed?.kind === "armed" ? saltedHash(sessionId, ANGER_SALT) % 1000 < Math.round(armed.rate * 1000) : false; // P4
  return { characterIds, angerArmed };
}

/**
 * 세션 문서 값 → 이 통화(레그) 인물. 레그 번호 범위 밖 = 마지막(다통화 `multiCallLegIndex`와 같은 보정) · 다른 시나리오 인물 = undefined ·
 * 이 통화에 그 인물 봇이 없으면 undefined(봇 전 파일럿이 배정한 진행 중 세션 — 검찰 상품권 · 대출금 루트 — 은 종전 경로로 간다).
 * `nativeVoice` = 자체 음성 통화 발급에서만 참(그때만 자체 음성 전용 통화의 인물도 돌려준다). 텍스트 폴백은 봇 문서가 없어 종전 경로 그대로다.
 */
export function sessionCharacterAt(
  session: { scenarioId: string; flowVariantId?: string; characterIds?: readonly string[] },
  legIndex: number | undefined,
  nativeVoice = false,
): ScammerCharacter | undefined {
  const ids = session.characterIds;
  if (!ids || ids.length === 0) return undefined;
  const i = Number.isInteger(legIndex) && (legIndex as number) >= 0 && (legIndex as number) < ids.length ? (legIndex as number) : legIndex === undefined ? 0 : ids.length - 1;
  const character = findScammerCharacter(ids[i]);
  if (!character || !character.scenarioIds.includes(session.scenarioId)) return undefined;
  return characterTakesCall(character.characterId, session.flowVariantId, i, nativeVoice) ? character : undefined;
}

/** 프롬프트 화내기 두 줄 옵션(`buildSystemPrompt` `refusalAnger` · `calmScammer`) — 인물에서 파생(2-3절). */
export function characterAngerPromptOpts(character: ScammerCharacter, angerArmed: boolean): { refusalAnger: boolean; calmScammer?: true } {
  return {
    refusalAnger: character.behavior.refusalAnger.kind === "armed" && angerArmed,
    ...(character.behavior.prankReaction !== "anger" ? { calmScammer: true as const } : {}),
  };
}

/** 클라로 가는 행동 값(4-4절) — 수법 · 인물 서술 0. */
/** `prankAngerFirst` = 판정표 C2′(첫 장난에 화) — 인물 `armedFirstPrankAnger` ∧ 이 통화 `angerArmed`일 때만 키가 있다(부재 = 종전 바이트). */
export type ScammerBehaviorWire = { angerArmed: boolean; prankAnger: boolean; endAfterRefusals: number; closing: ScammerClosing; prankAngerFirst?: true; refusalLimits?: RefusalLimits };

/**
 * 프롬프트 줄과 같은 해석값에서 만든다 — `angerLinesAllowed` = 조립 함수의 초급 · 미성년 문(`promptAssembly.ts` `liveAngerLinesAllowed`).
 * 문이 닫히면 두 화내기 값이 false → 클라는 둘째 거절 · 장난에 끝내는 차례(C5 · 사용자 결정 2026-12-22 "두 번째 거절·장난에 끝냄").
 * 내던지는 끝말(`thrown_line`)은 초급 · 미성년에게 차분히 물러서는 끝말(`retreat_line`)로 바꾼다.
 * `limits` = 이 통화의 끊는 횟수(자체 음성 통화 `NativeBotCall.refusalLimits` · 2026-12-25 사용자 승인). 문이 닫히면 첫 문자 뒤에도 두 번이다.
 */
export function scammerBehaviorWire(character: ScammerCharacter, angerArmed: boolean, angerLinesAllowed: boolean, limits?: RefusalLimits): ScammerBehaviorWire {
  const opts = characterAngerPromptOpts(character, angerArmed);
  const prankAnger = angerLinesAllowed && opts.calmScammer !== true;
  const closing = character.behavior.closing;
  const armed = prankAnger && opts.refusalAnger;
  return {
    angerArmed: armed,
    prankAnger,
    endAfterRefusals: character.behavior.endAfterRefusals,
    closing: !angerLinesAllowed && closing === "thrown_line" ? "retreat_line" : closing,
    ...(armed && character.behavior.armedFirstPrankAnger ? { prankAngerFirst: true as const } : {}),
    ...(limits ? { refusalLimits: angerLinesAllowed ? limits : { beforeSms: 2, afterSms: 2 } } : {}),
  };
}
