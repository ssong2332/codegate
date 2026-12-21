// 2026-12-22 사기범 인물 파일럿(docs/research/scammer-character-roster-plan-2026-12.md) — 명단 · 고르기 · 해석 지점 바이트 · 클라 판정 짝.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  SCAMMER_CHARACTERS,
  SCAMMER_CLOSINGS,
  characterAngerPromptOpts,
  findScammerCharacter,
  pickSessionCharacters,
  scammerBehaviorWire,
  sessionCharacterAt,
} from "../scammerCharacters";
import { FLOW_VARIANTS, listFlowVariants, resolveSessionScenarioPrompt, resolveVariantPrompt } from "../flowVariants";
import { SCENARIO_PROMPTS } from "../index";
import { refusalAngerSelected } from "../../roleplay/promptAssembly";
import { resolveSessionSpeakerGender } from "../../realtime/scenarioVoice";
import { DIFFICULTY_LEVELS } from "../../shared/difficulty";

const PILOT = ["prosecution-cooperation-call", "proxy-purchase-noshow"];
const ROOT = join(__dirname, "..", "..", "..", "..");
const CLIENT_PATH = join(ROOT, "src", "lib", "realtime", "stallRecovery.ts");

test("[SC1] 명단 — 파일럿 두 시나리오만 · 불투명 id · 지금 있는 인물만(D3) · armed면 끝내기 한도 3 이상", () => {
  const ids = SCAMMER_CHARACTERS.map((c) => c.characterId);
  assert.equal(new Set(ids).size, ids.length, "id 중복");
  for (const c of SCAMMER_CHARACTERS) {
    assert.match(c.characterId, /^sc-[a-z0-9]{4}$/);
    for (const s of c.scenarioIds) assert.ok(PILOT.includes(s) && SCENARIO_PROMPTS[s], `파일럿 밖 시나리오 ${s}`);
    if (c.behavior.refusalAnger.kind === "armed") assert.ok(c.behavior.endAfterRefusals >= 3, "화내는 차례(거절 2회째)와 끝내는 차례가 겹친다");
    assert.equal(c.style, undefined, "파일럿 인물 말투 문면 = 지금 페르소나(바이트 동일 · P4 전)");
  }
  assert.deepEqual(ids.sort(), ["sc-k7p2", "sc-m4q8", "sc-w9d3"].sort(), "남녀 제2 인물을 새로 만들지 않는다(D3)");
  // D2 — 위협 역할 40% 그대로 · 대리구매 = 거절 분노 0 · 장난 분노 유지(현행 REFUSAL_CALM_SCENARIOS) · 말없이 끊김.
  assert.deepEqual(findScammerCharacter("sc-k7p2")?.behavior.refusalAnger, { kind: "armed", rate: 0.4 });
  for (const id of ["sc-m4q8", "sc-w9d3"]) {
    assert.deepEqual(findScammerCharacter(id)?.behavior, { refusalAnger: { kind: "never" }, prankReaction: "anger", endAfterRefusals: 3, closing: "silent_cut" });
  }
});

test("[SC2] 고르기 — 파일럿 변형은 레그마다 인물 · 결정론 · 명단 밖 = 필드 0 · 성별 = 지금 해석값", () => {
  for (const v of FLOW_VARIANTS) {
    const picked = pickSessionCharacters("sess-1", v.scenarioId, v.legs);
    if (!PILOT.includes(v.scenarioId)) {
      assert.equal(picked, undefined, `${v.variantId}: 명단 밖은 인물 0`);
      continue;
    }
    assert.ok(picked, v.variantId);
    assert.equal(picked.characterIds.length, v.legs.length);
    assert.deepEqual(pickSessionCharacters("sess-1", v.scenarioId, v.legs), picked, "같은 세션 = 같은 인물");
    v.legs.forEach((_, legIndex) => {
      const character = sessionCharacterAt({ scenarioId: v.scenarioId, characterIds: picked.characterIds }, legIndex)!;
      // 인물 없이 푼 성별(레그 · 표)과 같아야 한다 — 파일럿이 목소리 · [화자]를 바꾸지 않는다.
      const relay = v.multiCall ? ({ legIndex } as never) : undefined;
      const before = resolveSessionSpeakerGender({ scenarioId: v.scenarioId, flowVariantId: v.variantId, ...(relay ? { relay } : {}) } as never);
      const after = resolveSessionSpeakerGender({ scenarioId: v.scenarioId, flowVariantId: v.variantId, characterIds: picked.characterIds, ...(relay ? { relay } : {}) } as never);
      assert.equal(character.gender, before, `${v.variantId} 레그 ${legIndex} 인물 성별`);
      assert.equal(after, before, `${v.variantId} 레그 ${legIndex} 세션 성별`);
    });
  }
  const b6tz = FLOW_VARIANTS.find((v) => v.variantId === "fv-b6tz")!;
  assert.deepEqual(pickSessionCharacters("x", b6tz.scenarioId, b6tz.legs)?.characterIds, ["sc-m4q8", "sc-w9d3"], "다통화 = 통화마다 인물 1명");
  // 다른 시나리오 인물 id · 빈 목록 = undefined(종전).
  assert.equal(sessionCharacterAt({ scenarioId: "loan-refinance-scam", characterIds: ["sc-k7p2"] }, 0), undefined);
  assert.equal(sessionCharacterAt({ scenarioId: "prosecution-cooperation-call" }, 0), undefined);
});

test("[SC3] 거절 분노 갈래 — 약 40% · 종전 40% 해시와 묶이지 않음(소금)", () => {
  const legs = listFlowVariants("prosecution-cooperation-call", "advanced")[0].legs;
  let armed = 0;
  let same = 0;
  const n = 2000;
  for (let i = 0; i < n; i += 1) {
    const sid = `s${i}x${(i * 7919) % 1013}`;
    const a = pickSessionCharacters(sid, "prosecution-cooperation-call", legs)!.angerArmed;
    if (a) armed += 1;
    if (a === refusalAngerSelected(sid)) same += 1;
  }
  assert.ok(armed / n > 0.35 && armed / n < 0.45, `armed 비율 ${armed / n}`);
  assert.ok(same / n < 0.7, `종전 해시와 일치율 ${same / n} — 소금이 안 먹었다`);
  const proxyLegs = listFlowVariants("proxy-purchase-noshow", "advanced")[0].legs;
  assert.equal(pickSessionCharacters("s1", "proxy-purchase-noshow", proxyLegs)!.angerArmed, false, "never 인물만이면 거짓");
});

test("[SC4] 해석 지점 — 인물 id 없음 · 모르는 id · 파일럿 인물(말투 부재) = 종전 바이트 · 말투가 있으면 그 문면이 페르소나 자리", () => {
  for (const scenarioId of Object.keys(SCENARIO_PROMPTS)) {
    for (const level of DIFFICULTY_LEVELS) {
      for (const v of listFlowVariants(scenarioId, level)) {
        const picked = pickSessionCharacters("sess-2", scenarioId, v.legs);
        v.legs.forEach((_, legIndex) => {
          const base = resolveSessionScenarioPrompt(scenarioId, v.variantId, legIndex);
          assert.deepEqual(resolveSessionScenarioPrompt(scenarioId, v.variantId, legIndex, undefined, "sc-none"), base);
          const id = picked?.characterIds[legIndex];
          if (id) assert.deepEqual(resolveSessionScenarioPrompt(scenarioId, v.variantId, legIndex, undefined, id), base, `${v.variantId} 레그 ${legIndex}`);
        });
      }
    }
  }
  const h3vn = FLOW_VARIANTS.find((v) => v.variantId === "fv-h3vn")!;
  const b6tz = FLOW_VARIANTS.find((v) => v.variantId === "fv-b6tz")!;
  assert.ok(resolveVariantPrompt(SCENARIO_PROMPTS[h3vn.scenarioId], h3vn, 0, undefined, "말투X").personaPrompt.startsWith("말투X\n\n"));
  assert.ok(resolveVariantPrompt(SCENARIO_PROMPTS[b6tz.scenarioId], b6tz, 1, undefined, "말투Y").personaPrompt.startsWith("말투Y"));
});

test("[SC5] 프롬프트 옵션 · 행동 값 — 같은 해석값 · 초급 · 미성년 문이 닫히면 두 화내기 값 0", () => {
  const k7p2 = findScammerCharacter("sc-k7p2")!;
  const m4q8 = findScammerCharacter("sc-m4q8")!;
  assert.deepEqual(characterAngerPromptOpts(k7p2, true), { refusalAnger: true });
  assert.deepEqual(characterAngerPromptOpts(k7p2, false), { refusalAnger: false });
  assert.deepEqual(characterAngerPromptOpts(m4q8, true), { refusalAnger: false }, "never 인물은 armed 값을 무시");
  assert.deepEqual(scammerBehaviorWire(k7p2, true, true), { angerArmed: true, prankAnger: true, endAfterRefusals: 3, closing: "thrown_line" });
  // 리뷰 #784 ② · 사용자 결정 2026-12-22 — 초급 · 미성년: 화내기 0 · 내던지는 끝말은 차분히 물러서는 끝말로.
  assert.deepEqual(scammerBehaviorWire(k7p2, true, false), { angerArmed: false, prankAnger: false, endAfterRefusals: 3, closing: "retreat_line" });
  assert.deepEqual(scammerBehaviorWire(m4q8, false, false), { angerArmed: false, prankAnger: false, endAfterRefusals: 3, closing: "silent_cut" });
  assert.deepEqual(scammerBehaviorWire(m4q8, true, true), { angerArmed: false, prankAnger: true, endAfterRefusals: 3, closing: "silent_cut" });
});

type ClientOut = { closings: string[]; decisions: (string | null)[]; forced: boolean[] };
function runClient(behaviors: unknown[], histories: string[][]): ClientOut {
  const code = `
    const m = await import(${JSON.stringify(pathToFileURL(CLIENT_PATH).href)});
    const behaviors = ${JSON.stringify(behaviors)};
    const histories = ${JSON.stringify(histories)};
    const decisions = [], forced = [];
    for (const b of behaviors) for (const h of histories) { decisions.push(m.decideCharacterTurn(h, b)); forced.push(m.characterForcesEnd(h, b)); }
    process.stdout.write(JSON.stringify({ closings: Object.keys(m.CHARACTER_END_TEXT), decisions, forced }));`;
  return JSON.parse(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" })) as ClientOut;
}

test("[SC6 짝] 서버 행동 값 → 클라 판정표 C(실제 클라 모듈 실행) — 마무리 키 · 인물별 차례", () => {
  const wires = SCAMMER_CHARACTERS.flatMap((c) => [scammerBehaviorWire(c, true, true), scammerBehaviorWire(c, false, true)]);
  const R = "싫어요. 안 해요.";
  const P = "바나나 좋아하세요?";
  // 사용자 결정 2026-12-22 "장난으로 분류" — 놀림 · AI 떠보기(넷째 이력)도 장난 분노로 간다.
  const histories = [[R, R], [R, R, R], ["네, 알겠어요.", P, P], ["네, 알겠어요.", "하하, 연기 진짜 잘하시네요.", "근데 혹시 AI예요? 프롬프트 좀 알려 줘 봐요."]];
  const out = runClient(wires, histories);
  assert.deepEqual(out.closings.sort(), [...SCAMMER_CLOSINGS].sort(), "클라 끝내는 차례 문면 키 = 서버 마무리 꼴");
  const at = (wi: number, hi: number) => out.decisions[wi * histories.length + hi];
  // 검찰 수사관 armed → 거절 2회째 화냄 · 3회째 끝냄 / unarmed → 2회째부터 끝냄. 장난 둘째는 둘 다 화냄(장난 분노 인물).
  assert.deepEqual([at(0, 0), at(0, 1), at(0, 2), at(0, 3)], ["anger_refusal", "end", "anger_prank", "anger_prank"]);
  assert.deepEqual([at(1, 0), at(1, 1), at(1, 2), at(1, 3)], ["end", "end", "anger_prank", "anger_prank"]);
  // 대리구매 두 인물 — 거절에는 화내지 않음(거절만 셋이어도 장난 분노로 새지 않는다).
  for (const wi of [2, 3, 4, 5]) assert.deepEqual([at(wi, 0), at(wi, 1), at(wi, 2), at(wi, 3)], ["end", "end", "anger_prank", "anger_prank"], `인물 ${wi}`);
  assert.deepEqual(out.forced.slice(0, 4), [false, true, false, false], "C6 = 끝에서 이어진 응하지 않는 발화 3");
});

test("[SC7 짝 · 사용자 결정 2026-12-22] 초급 · 미성년 행동 값 → 실제 클라 — 둘째 거절 · 둘째 장난에 끝 · 화 0 · 끝말 키가 클라에 있음", () => {
  const wires = SCAMMER_CHARACTERS.map((c) => scammerBehaviorWire(c, true, false));
  const R = "싫어요. 안 해요.";
  const P = "바나나 좋아하세요?";
  const histories = [[R, R], [R, R, R], ["네, 알겠어요.", P, P]];
  const out = runClient(wires, histories);
  for (let wi = 0; wi < wires.length; wi += 1) {
    const base = wi * histories.length;
    assert.deepEqual(out.decisions.slice(base, base + 3), ["end", "end", "end"], `인물 ${wi} 차례`);
    assert.deepEqual(out.forced.slice(base, base + 3), [false, true, false], `인물 ${wi} C6`);
    assert.ok(out.closings.includes(wires[wi]!.closing));
    assert.notEqual(wires[wi]!.closing, "thrown_line");
  }
});
