// 사기범 인물 봇 등록부 — 인물 id → 봇 문서. 인물 명단(`../scammerCharacters.ts`)과 1:1(`scammerCharacters.test.ts` [BOT1]이 고정).
import type { CharacterBotCall, ScammerBot } from "./types";
import { SC_K7P2_BOT } from "./sc-k7p2.bot";
import { SC_M4Q8_BOT } from "./sc-m4q8.bot";
import { SC_W9D3_BOT } from "./sc-w9d3.bot";

export type { CharacterBotCall, ScammerBot };
export const SCAMMER_BOTS: readonly ScammerBot[] = [SC_K7P2_BOT, SC_M4Q8_BOT, SC_W9D3_BOT];

/** 이 통화(변형 × 레그)의 봇. 봇 · 통화 키가 없으면 undefined(= 이 인물을 이 통화에 배정하지 않는다 · 종전 경로). */
export function characterBotCall(characterId: string | undefined, variantId: string | undefined, legIndex: number): CharacterBotCall | undefined {
  if (!characterId || !variantId) return undefined;
  const bot = SCAMMER_BOTS.find((b) => b.characterId === characterId);
  const stages = bot?.calls[`${variantId}#${legIndex}`];
  return bot && stages ? { instruction: bot.instruction, stages, dropTactics: bot.dropTactics ?? [] } : undefined;
}
