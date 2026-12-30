// 가족 사칭 봇(자녀 sc-p4t7 · 손주 sc-g6n3 · 복제 목소리) — docs/research/family-clone-bot-2026-12.md. 라이브 호출 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { characterBotCall, SCAMMER_BOTS } from "../characters";
import { applyFamilyAddressText, resolveFamilyAddressPrompt } from "../familyAddress";
import { findFlowVariant, resolveSessionScenarioPrompt } from "../flowVariants";
import { findScammerCharacter, pickSessionCharacters, scammerBehaviorWire } from "../scammerCharacters";
import { extractTacticLabel } from "../tacticFlavor";
import { buildSystemPrompt } from "../../roleplay/promptAssembly";
import type { ChallengeCustom } from "../../shared/types";

const CALLS = SCAMMER_BOTS.filter((b) => ["sc-p4t7", "sc-g6n3"].includes(b.characterId)).flatMap((b) =>
  Object.keys(b.calls).map((key) => ({ id: b.characterId, v: findFlowVariant(key.split("#")[0])! })),
);
const promptOf = (id: string, variantId: string) => resolveSessionScenarioPrompt(findFlowVariant(variantId)!.scenarioId, variantId, 0, undefined, id)!;

test("[FC1] 일곱 통화 모두 봇의 단계가 실린다 — 단계가 비어 있던 중급 둘 포함 · 문자 단계는 도구부터", () => {
  assert.equal(CALLS.length, 7);
  for (const { id, v } of CALLS) {
    const text = promptOf(id, v.variantId).personaPrompt;
    const stages = characterBotCall(id, v.variantId, 0)!.stages([]);
    stages.forEach((s, i) => assert.ok(text.includes(`${i + 1}. ${s}`), `${v.variantId} ${i + 1}단계`));
    assert.equal(stages.filter((s) => s.includes("말보다 먼저 문자 보내기 도구")).length, 1, v.variantId);
    assert.ok(text.includes("[요구 금액]"), `${v.variantId} 금액 줄`);
    assert.doesNotMatch(stages.join(""), /["'“”‘’]|\d/, "따옴표 예문 · 숫자 0");
  }
});

test("[FC2] 빼는 수법은 실제로 있는 이름이고, AI가 받는 글에서만 빠진다", () => {
  for (const bot of SCAMMER_BOTS.filter((b) => ["sc-p4t7", "sc-g6n3"].includes(b.characterId))) {
    const mine = CALLS.filter((c) => c.id === bot.characterId);
    const all = new Set(mine.flatMap((c) => c.v.tactics.map(extractTacticLabel)));
    for (const label of bot.dropTactics!) assert.ok(all.has(label), label);
    for (const { id, v } of mine) {
      const left = promptOf(id, v.variantId).weakenedTactics.map(extractTacticLabel);
      assert.ok(left.length > 0 && !left.some((l) => bot.dropTactics!.includes(l)), v.variantId);
    }
  }
});

test("[FC2-1] 자녀 초급이 받는 글에는 겁주는 예문이 없다", () => {
  const { personaPrompt, weakenedTactics } = promptOf("sc-p4t7", "fv-4dy4");
  assert.deepEqual(weakenedTactics.map(extractTacticLabel), ["가족애·죄책감 이용", "소액 즉시 송금 요구"]);
  assert.doesNotMatch(weakenedTactics.join("\n"), /커진|큰일/);
  assert.match(personaPrompt, /수리비가 필요한데/);
  assert.doesNotMatch(personaPrompt + weakenedTactics.join("\n"), /교통사고|합의/);
  const more = SCAMMER_BOTS.find((b) => b.characterId === "sc-p4t7")!.dropTacticsByCall!["fv-4dy4#0"];
  assert.ok(more.every((l) => findFlowVariant("fv-4dy4")!.tactics.map(extractTacticLabel).includes(l)));
});

test("[FC3] 초급에만 물러서는 줄이 있고 비밀 당부 단계가 없다", () => {
  for (const { id, v } of CALLS) {
    const stages = characterBotCall(id, v.variantId, 0)!.stages([]).join("\n");
    assert.equal(stages.includes("바로 물러서고"), v.level === "beginner", v.variantId);
    assert.equal(/아직 말하지 말아 달라고/.test(stages), v.level !== "beginner", v.variantId);
  }
});

test("[FC4] 화내지 않고, 끊는 거절 횟수는 난이도대로 화면에 간다", () => {
  const expected = { beginner: [2, 2], intermediate: [2, 3], advanced: [3, 3] } as const;
  for (const { id, v } of CALLS) {
    const wire = scammerBehaviorWire(findScammerCharacter(id)!, false, v.level !== "beginner", characterBotCall(id, v.variantId, 0)!.refusalLimits);
    assert.deepEqual([wire.refusalLimits!.beforeSms, wire.refusalLimits!.afterSms], expected[v.level], v.variantId);
    assert.deepEqual([wire.angerArmed, wire.prankAnger, wire.closing], [false, false, "retreat_line"]);
  }
  const provider = readFileSync(join(__dirname, "..", "..", "..", "src", "realtime", "geminiProvider.ts"), "utf8");
  assert.ok(provider.includes("nativeCall?.refusalLimits ?? characterBotCall("), "토큰 발급이 이 횟수를 싣는다");
});

test("[FC5] 챌린지 맞춤 — 할아버지 · 손녀 · 80만 원이 상품권 봇 글에 모두 맞게 실린다", () => {
  const custom: ChallengeCustom = { relation: "granddaughter", familyAddress: "할아버지", purposeTag: "voucher", demandWon: 800_000, autoFilled: [] };
  const familyAddress = resolveFamilyAddressPrompt("grandchild-impersonation", "할아버지")!;
  const text = buildSystemPrompt(promptOf("sc-g6n3", "fv-cx5y"), { familyAddress, challengeCustom: custom, characterBot: true, liveSpeechStyle: true, difficultyLevel: "advanced" });
  assert.ok(text.includes('상대를 "할아버지"라고 부른다') && text.includes("상대(훈련 참가자)의 손녀이다"));
  assert.ok(text.includes("80만 원") && !text.includes("50만 원") && !text.includes("오십만 원"));
  assert.equal(applyFamilyAddressText("할머니", familyAddress), "할아버지");
});

test("[FC6] 챌린지 세션도 인물을 배정한다 — 가족 사칭 두 시나리오만", () => {
  for (const { id, v } of CALLS) assert.deepEqual(pickSessionCharacters("s", v.scenarioId, v.legs, v.variantId), { characterIds: [id], angerArmed: false });
  const src = readFileSync(join(__dirname, "..", "..", "..", "src", "challenge", "userAccess.ts"), "utf8");
  assert.match(src, /CHALLENGE_BOT_SCENARIOS: readonly string\[\] = \[FAMILY_ACCIDENT_SCENARIO_ID, GRANDCHILD_IMPERSONATION_SCENARIO_ID\];/);
  assert.match(src, /flowVariantId,\r?\n\s+\.\.\.\(characters \?\? \{\}\),/);
});
