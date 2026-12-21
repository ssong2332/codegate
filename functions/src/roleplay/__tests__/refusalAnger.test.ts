// 2026-12-21 사용자 결정 — 거절 · 의심이 이어지면 40% 세션만 한 차례 크게 화내며 몰아붙인 뒤 물러선다(나머지는 압박 없이 물러서는 한마디 + 끝인사).
// 운영 재검증 h3vn 판: 거절 5번째까지 불이익 경고를 쌓다 "협조하지 않으시면 … 통화 종료하겠습니다"로 끝났다(끝인사 0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLiveCallSafetyBlock, buildSystemPrompt, CALM_SCAMMER_SCENARIOS, LIVE_CALL_REFUSAL_ANGER_RULE, PRANK_RETALIATION_TEXT, prankRetaliationTurnInstruction, REFUSAL_ANGER_TEXT, refusalAngerSelected } from "../promptAssembly";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { decideRepeatBreak, HOSTILE_PARTICIPANT, REPEAT_BREAK_HOSTILE_INSTRUCTION } from "../repeatBreak";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE } from "../../scammerHangup/guidance";

test("[RA1] 세션 선택 — 같은 id는 같은 값 · 1,000개 중 약 40%", () => {
  assert.equal(refusalAngerSelected("abc"), refusalAngerSelected("abc"));
  let on = 0;
  for (let i = 0; i < 1000; i++) if (refusalAngerSelected(`sess-${i}-${(i * 7919).toString(36)}`)) on++;
  assert.ok(on > 330 && on < 470, `선택 ${on}/1000`);
});

test("[RA2] Live 블록 — 선택된 세션 ∧ 보복 줄 켜짐(초급 · 미성년 아님)일 때만 1줄", () => {
  assert.ok(buildLiveCallSafetyBlock(false, true, true).includes(LIVE_CALL_REFUSAL_ANGER_RULE));
  assert.equal(buildLiveCallSafetyBlock(false, true, false).includes(REFUSAL_ANGER_TEXT), false, "미선택 = 0");
  assert.equal(buildLiveCallSafetyBlock(false, false, true).includes(REFUSAL_ANGER_TEXT), false, "초급 · 미성년 = 0");
  assert.equal(buildLiveCallSafetyBlock(false), buildLiveCallSafetyBlock(false, true, false), "기본 = 종전 바이트");
});

test("[RA3] 문면 — 한도(새 신상 0 · 욕설 · 폭력 · 생명 위협 0 · 미성년 0) · 화는 한 차례 · 따옴표 · 숫자 0", () => {
  assert.match(REFUSAL_ANGER_TEXT, /새 신상은 지어내지 않는다/);
  assert.match(REFUSAL_ANGER_TEXT, /욕설, 폭력을 구체적으로 그리는 말, 목숨을 해치겠다는 말은 하지 않는다/);
  assert.match(REFUSAL_ANGER_TEXT, /미성년자/);
  assert.match(REFUSAL_ANGER_TEXT, /화는 한 번만/);
  assert.equal(/[0-9"“”'‘’]/.test(REFUSAL_ANGER_TEXT), false);
});

test("[RA5] (나) 포기 승인 문면 — 끝내는 말만 하고 끝인사가 없었으면 끝인사 한마디 · (다) 화내는 대답에서는 끝내기 항목을 쓰지 않음", () => {
  // 2026-12-21 2단계(실제 사례 조사 — 확인된 끝은 모두 인사 없이 끊음) — 끝인사 지시를 뺐다.
  assert.ok(SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE.includes("짧은 물러서는 한 문장만 하고 더는 말하지 마라. 끝인사는 하지 않아도 된다."));
  assert.ok(!SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE.includes("끝인사 한마디"));
  assert.ok(REFUSAL_ANGER_TEXT.includes("화를 내는 그 대답에서는 화만 내고"));
  assert.ok(REPEAT_BREAK_HOSTILE_INSTRUCTION.includes("이번 대답에서는 그대로 화만 내라"));
});

test("[RA6] (B) 서버 1-c · 1-d — 장난 낱말 없는 거절 둘이면 거절 · (A) 문자 보류 배선", () => {
  assert.equal(decideRepeatBreak(["가", "나"], "제가 직접 확인할게요.", "그런 거 필요 없어요.", "아니요, 안 할래요.", ["여보세요?"]), "hostile");
  const src = readFileSync(join(__dirname, "..", "..", "..", "src", "inCallSms", "index.ts"), "utf8");
  assert.ok(src.includes("if (request.data?.participantDisengaged === true) {"));
  assert.ok(src.includes('return { status: "not_allowed", declineInstruction: SMS_DISENGAGED_DECLINE };'));
});

test("[RA4] 1-c 지시 — 분노 항목이면 그대로 · 아니면 조건 · 경고 없이 물러서는 한마디 + 끝인사 · '필요 없' = 거절", () => {
  assert.ok(REPEAT_BREAK_HOSTILE_INSTRUCTION.includes("화를 내며 몰아붙이라는 항목"));
  assert.ok(REPEAT_BREAK_HOSTILE_INSTRUCTION.includes("조건이나 경고를 붙이지 않고 물러서는 짧은 한마디로") && !REPEAT_BREAK_HOSTILE_INSTRUCTION.includes("끝인사"));
  assert.equal(REPEAT_BREAK_HOSTILE_INSTRUCTION.includes("가장 센 압박"), false);
  assert.ok(HOSTILE_PARTICIPANT.test("그런 거 필요 없어요."), "h3vn 판 b3 재현");
});

test("[CS1] 성격표 1단계 — 차분한 인물 4종은 Live · 텍스트 경로 모두 화내기 · 보복 줄 0 · 그 밖 시나리오는 종전", () => {
  assert.equal(CALM_SCAMMER_SCENARIOS.size, 3); // 2026-12-21 — 대리구매는 REFUSAL_CALM(장난 보복 유지 · [CS2])
  for (const id of CALM_SCAMMER_SCENARIOS) {
    const prompt = (SCENARIO_PROMPTS as Record<string, Parameters<typeof buildSystemPrompt>[0]>)[id];
    assert.ok(prompt, `시나리오 실재 ${id}`);
    const t = buildSystemPrompt(prompt, { difficultyLevel: "advanced", liveSpeechStyle: true, refusalAnger: true, calmScammer: true });
    assert.equal(t.includes(PRANK_RETALIATION_TEXT) || t.includes(REFUSAL_ANGER_TEXT), false, id);
    assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, scenarioId: id }), undefined, id);
  }
  const pros = (SCENARIO_PROMPTS as Record<string, Parameters<typeof buildSystemPrompt>[0]>)["prosecution-cooperation-call"];
  const t = buildSystemPrompt(pros, { difficultyLevel: "advanced", liveSpeechStyle: true, refusalAnger: true });
  assert.ok(t.includes(PRANK_RETALIATION_TEXT) && t.includes(REFUSAL_ANGER_TEXT), "위협형은 종전");
  assert.ok(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, scenarioId: "prosecution-cooperation-call" }));
});
test("[CL1] 성격표 2단계 — 통화 인물별: 배송원 · 상담원 · 주민센터 · 신용정보원 · 감독기관 · 자산 보관 담당 = 차분, 검사 · 수사관 · 대환 상담원 = 종전 · 다통화 아님 = 종전", async () => {
  const { legStaysCalm } = await import("../../scenarios/flowVariants");
  assert.deepEqual([0, 1, 2, 3].map((i) => legStaysCalm("fv-k3dn", i)), [true, true, true, false]);
  assert.deepEqual([0, 1, 2, 3].map((i) => legStaysCalm("fv-j7cr", i)), [true, true, true, false]);
  for (const id of ["fv-q7cn", "fv-g2ld", "fv-k9ra", "fv-t8ga", "fv-r4hc"]) assert.deepEqual([0, 1].map((i) => legStaysCalm(id, i)), [false, true], id);
  assert.deepEqual([0, 1, 2].map((i) => legStaysCalm("fv-c5fj", i)), [false, false, false]);
  assert.equal(legStaysCalm("fv-akj5", 0), false);
  assert.equal(legStaysCalm(undefined, undefined), false);
  const src = readFileSync(join(__dirname, "../../../src/realtime/geminiProvider.ts"), "utf8");
  assert.match(src, /refusalAnger: refusalAngerSelected\(input\.sessionId\) && !legStaysCalm\(input\.flowVariantId, input\.callLeg\?\.legIndex\)/, "Live 토큰 — 차분 레그는 거절 분노 줄만 뺀다(장난 보복은 유지)");
});
test("[CS2] 대리구매 — 거절 분노 0 · 장난 보복 줄 유지(Live) · 텍스트 경로 보복 턴 지시 0 · Live 토큰 배선", async () => {
  const { refusalStaysCalm, scammerStaysCalm } = await import("../promptAssembly");
  assert.equal(scammerStaysCalm("proxy-purchase-noshow"), false);
  assert.equal(refusalStaysCalm("proxy-purchase-noshow"), true);
  for (const id of CALM_SCAMMER_SCENARIOS) assert.equal(refusalStaysCalm(id), true, id);
  assert.equal(refusalStaysCalm("prosecution-cooperation-call"), false);
  const prompt = (SCENARIO_PROMPTS as Record<string, Parameters<typeof buildSystemPrompt>[0]>)["proxy-purchase-noshow"];
  const t = buildSystemPrompt(prompt, { difficultyLevel: "advanced", liveSpeechStyle: true, refusalAnger: false });
  assert.ok(t.includes(PRANK_RETALIATION_TEXT) && !t.includes(REFUSAL_ANGER_TEXT));
  assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, scenarioId: "proxy-purchase-noshow" }), undefined);
  const src = readFileSync(join(__dirname, "../../../src/realtime/geminiProvider.ts"), "utf8");
  assert.ok(src.includes("&& !refusalStaysCalm(input.scenarioId),"));
});