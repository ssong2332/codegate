// 사기범 인물 봇 등록부 — 인물 id → 봇 문서. 인물 명단(`../scammerCharacters.ts`)과 1:1(`scammerCharacters.test.ts` [BOT1]이 고정).
import type { CharacterBotCall, MinorBand, NativeBotCall, ScammerBot } from "./types";
import { SC_B5J8_BOT } from "./sc-b5j8.bot";
import { SC_B5J8_LOAN_CALLS } from "./sc-b5j8.loan.native";
import { SC_C6W2_BOT } from "./sc-c6w2.bot";
import { SC_F3N6_BOT } from "./sc-f3n6.bot";
import { SC_G6N3_BOT } from "./sc-g6n3.bot";
import { SC_H8C2_BOT } from "./sc-h8c2.bot";
import { SC_J9M4_BOT } from "./sc-j9m4.bot";
import { SC_N5G3_BOT } from "./sc-n5g3.bot";
import { SC_P4T7_BOT } from "./sc-p4t7.bot";
import { SC_Q4P8_BOT } from "./sc-q4p8.bot";
import { SC_R2V5_BOT } from "./sc-r2v5.bot";
import { SC_U7D9_BOT } from "./sc-u7d9.bot";
import { SC_X3K7_BOT } from "./sc-x3k7.bot";
import { SC_Z8R6_BOT } from "./sc-z8r6.bot";
import { SC_K7P2_BOT } from "./sc-k7p2.bot";
import { SC_M4Q8_BOT } from "./sc-m4q8.bot";
import { SC_W9D3_BOT } from "./sc-w9d3.bot";

export type { CharacterBotCall, ScammerBot };
/** 대환 대출 통화는 소속만 다른 같은 사람이다 — 순환 import를 피해 여기서 합친다. */
const B5J8: ScammerBot = { ...SC_B5J8_BOT, native: { ...SC_B5J8_BOT.native, ...SC_B5J8_LOAN_CALLS } };
export const SCAMMER_BOTS: readonly ScammerBot[] = [SC_K7P2_BOT, SC_M4Q8_BOT, SC_W9D3_BOT, B5J8, SC_C6W2_BOT, SC_F3N6_BOT, SC_H8C2_BOT, SC_J9M4_BOT, SC_N5G3_BOT, SC_Q4P8_BOT, SC_R2V5_BOT, SC_U7D9_BOT, SC_X3K7_BOT, SC_Z8R6_BOT, SC_P4T7_BOT, SC_G6N3_BOT];

/** 인물의 앱 대사(2026-12-23). */
export function characterResumeLine(characterId: string): string | undefined {
  return SCAMMER_BOTS.find((b) => b.characterId === characterId)?.resumeLine;
}

/** 이 통화(변형 × 레그)의 봇. 봇 · 통화 키가 없으면 undefined(= 이 인물을 이 통화에 배정하지 않는다 · 종전 경로). */
export function characterBotCall(characterId: string | undefined, variantId: string | undefined, legIndex: number): CharacterBotCall | undefined {
  if (!characterId || !variantId) return undefined;
  const bot = SCAMMER_BOTS.find((b) => b.characterId === characterId);
  const key = `${variantId}#${legIndex}`;
  const stages = bot?.calls[key];
  const refusalLimits = bot?.refusalLimits?.[key];
  return bot && stages ? { instruction: bot.instruction, stages, dropTactics: [...(bot.dropTactics ?? []), ...(bot.dropTacticsByCall?.[key] ?? [])], ...(refusalLimits ? { refusalLimits } : {}) } : undefined;
}

/** 이 통화의 자체 음성 지시문(스위치는 보지 않는다 — 부르는 쪽이 `liveNativeVoiceTest`로 가른다). `ageBand`가 청소년이고 그 통화에 청소년용 글이 있으면 그 글. */
export function characterNativeCall(characterId: string | undefined, variantId: string | undefined, legIndex: number, ageBand?: string): NativeBotCall | undefined {
  const call = SCAMMER_BOTS.find((b) => b.characterId === characterId)?.native?.[`${variantId}#${legIndex}`];
  return ageBand === "M1" || ageBand === "M2" ? (call?.minor?.(ageBand satisfies MinorBand) ?? call) : call;
}

/** 이 인물이 이 통화를 맡는가 — 봇 문서가 있거나, 자체 음성 통화(`nativeVoice`)이고 그 지시문이 있다. */
export function characterTakesCall(characterId: string, variantId: string | undefined, legIndex: number, nativeVoice: boolean): boolean {
  return characterBotCall(characterId, variantId, legIndex) !== undefined || (nativeVoice && characterNativeCall(characterId, variantId, legIndex) !== undefined);
}

/**
 * 2026-12-22 운영 확인 3(b) — 이 통화 봇의 '네가 먼저 건 전화' 표식(인물 세션만 · 종전 j7cr 콜백 지시 `buildLegCallbackOpeningContext`와 별개).
 * | # | If | Then |
 * |---|---|---|
 * | CF1 | 재연결 ∨ 실제 entry ≠ incoming ∨ 레그 정의 entry ≠ dial | undefined |
 * | CF2 | 이 통화(변형 × 레그)에 봇이 없다 ∨ 봇에 `calledFirstOpening`이 없다 | undefined(인물 없는 세션 = 종전 바이트 · 자체 음성 전용 통화는 `nativeVoice`일 때만 봇으로 친다) |
 * | CF3 | 그 밖 | 봇의 `calledFirstOpening` |
 */
export function characterCalledFirstOpening(
  characterId: string | undefined,
  variant: { variantId: string; legs: readonly { entry?: string }[] },
  legIndex: number,
  actualEntry: string,
  rejoin?: unknown,
  nativeVoice = false,
): string | undefined {
  if (rejoin || actualEntry !== "incoming" || variant.legs[legIndex]?.entry !== "dial") return undefined; // CF1
  if (!characterId || !characterTakesCall(characterId, variant.variantId, legIndex, nativeVoice)) return undefined; // CF2
  return SCAMMER_BOTS.find((b) => b.characterId === characterId)?.calledFirstOpening; // CF2 · CF3
}
