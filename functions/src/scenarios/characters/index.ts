// 사기범 인물 봇 등록부 — 인물 id → 봇 문서. 인물 명단(`../scammerCharacters.ts`)과 1:1(`scammerCharacters.test.ts` [BOT1]이 고정).
import type { CharacterBotCall, NativeBotCall, ScammerBot } from "./types";
import { SC_B5J8_BOT } from "./sc-b5j8.bot";
import { SC_K7P2_BOT } from "./sc-k7p2.bot";
import { SC_M4Q8_BOT } from "./sc-m4q8.bot";
import { SC_W9D3_BOT } from "./sc-w9d3.bot";

export type { CharacterBotCall, ScammerBot };
export const SCAMMER_BOTS: readonly ScammerBot[] = [SC_K7P2_BOT, SC_M4Q8_BOT, SC_W9D3_BOT, SC_B5J8_BOT];

/** 인물의 앱 대사(2026-12-23). */
export function characterResumeLine(characterId: string): string | undefined {
  return SCAMMER_BOTS.find((b) => b.characterId === characterId)?.resumeLine;
}

/** 이 통화(변형 × 레그)의 봇. 봇 · 통화 키가 없으면 undefined(= 이 인물을 이 통화에 배정하지 않는다 · 종전 경로). */
export function characterBotCall(characterId: string | undefined, variantId: string | undefined, legIndex: number): CharacterBotCall | undefined {
  if (!characterId || !variantId) return undefined;
  const bot = SCAMMER_BOTS.find((b) => b.characterId === characterId);
  const stages = bot?.calls[`${variantId}#${legIndex}`];
  return bot && stages ? { instruction: bot.instruction, stages, dropTactics: bot.dropTactics ?? [] } : undefined;
}

/** 이 통화의 자체 음성 지시문(스위치는 보지 않는다 — 부르는 쪽이 `liveNativeVoiceTest`로 가른다). */
export function characterNativeCall(characterId: string | undefined, variantId: string | undefined, legIndex: number): NativeBotCall | undefined {
  return SCAMMER_BOTS.find((b) => b.characterId === characterId)?.native?.[`${variantId}#${legIndex}`];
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
 * | CF2 | 이 통화(변형 × 레그)에 봇이 없다 ∨ 봇에 `calledFirstOpening`이 없다 | undefined(인물 없는 세션 = 종전 바이트) |
 * | CF3 | 그 밖 | 봇의 `calledFirstOpening` |
 */
export function characterCalledFirstOpening(
  characterId: string | undefined,
  variant: { variantId: string; legs: readonly { entry?: string }[] },
  legIndex: number,
  actualEntry: string,
  rejoin?: unknown,
): string | undefined {
  if (rejoin || actualEntry !== "incoming" || variant.legs[legIndex]?.entry !== "dial") return undefined; // CF1
  if (!characterBotCall(characterId, variant.variantId, legIndex)) return undefined; // CF2
  return SCAMMER_BOTS.find((b) => b.characterId === characterId)?.calledFirstOpening; // CF2 · CF3
}
