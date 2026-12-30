// 2026-12-28 통화 현실감 6 · 7 · 9 · 10 · 11 · 14 — 지시문에 규칙이 실제로 실리는지(모델이 따르는지는 실통화로 본다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SC_K7P2_INSTITUTION_CALLS } from "../characters/sc-k7p2.institution.native";
import { SC_K7P2_PROSECUTION_CALLS } from "../characters/sc-k7p2.prosecution.native";
import { SC_X3K7_BOT } from "../characters/sc-x3k7.bot";
import { bankSecurityVerifyScamPrompt } from "../bankSecurityVerifyScam.prompt";
import { findFlowVariant } from "../flowVariants";
import { buildLegLoanReviewContext } from "../../callLegs/legPlan";
import { buildGenuineLegPrompt } from "../../roleplay/genuineLegPrompt";

const variant = findFlowVariant("fv-c5fj")!;

test("[6] 확인 전화 결과 — 사기범은 상대에게 듣기 전에 아는 듯이 말하지 않는다(실행 · 보류 둘 다)", () => {
  for (const outcome of ["approved", "held", undefined] as const) assert.ok(buildLegLoanReviewContext(variant, 2, outcome)!.includes("너는 그 전화를 듣지 못했다"));
  const text = SC_K7P2_INSTITUTION_CALLS["fv-c5fj#2"].instruction;
  assert.ok(text.includes("상대가 말해 주기 전에는 결과를 아는 듯이 말하지 않는다") && !text.includes("결과는 앱이 알려 준 대로 따른다"));
});

test("[7] 확인 상담원 — 뜻을 알 수 없는 낱말은 예로 받지 않고, 끝내 분명하지 않으면 보류", () => {
  const text = buildGenuineLegPrompt(variant.legs[1]);
  assert.ok(text.includes("예나 아니오로 넘겨짚지 않고") && text.includes("분명한 답이 없으면 보류로 정한다"));
  assert.ok(variant.legs[1].stages![0].includes("신청한 것으로 보지 않고")); // 실통화 d1 — 묻는 단계 바로 그 줄에 있어야 듣는다
});

test("[14 · 11] 납치 — 네 통화 모두 보내는 중이면 기다리고, 끊지 말라는 말은 고급 두 통화에만 더한다", () => {
  for (const [id, c] of Object.entries(SC_X3K7_BOT.native!)) {
    assert.ok(c.instruction.includes("보내고 있다고 하면 끝난 것이 아니니"), id);
    assert.equal(c.instruction.includes("돈이 들어올 때까지 이 전화를 끊지 말라고"), id === "fv-k268#0" || id === "fv-w7tb#0", id);
  }
});

test("[9 · 10] 사람 이름 같지 않은 이름을 확인됐다고 받지 않고 한 번만 다시 묻는다 · 상대 말을 평가하지 않는다", () => {
  for (const text of [SC_K7P2_INSTITUTION_CALLS["fv-5cn4#0"].instruction, bankSecurityVerifyScamPrompt.personaPrompt]) {
    assert.ok(/사람 이름 같지 않/.test(text) && /한 번만 다시 묻는다/.test(text));
  }
  assert.ok(bankSecurityVerifyScamPrompt.personaPrompt.includes("이상하다고 평가하지 않는다"));
  // 실통화 c2 — 성함을 묻는 단계 바로 그 줄에 있어야 듣는다(금지 목록에만 두니 "펩시"를 확인됐다고 했다).
  for (const [id, c] of Object.entries({ ...SC_K7P2_INSTITUTION_CALLS, ...SC_K7P2_PROSECUTION_CALLS })) {
    for (const line of c.instruction.split("\n").filter((l) => /성함과 생년월일을 (묻는다|확인한다)/.test(l))) assert.ok(line.includes("사람 이름 같지 않으면") && line.includes("그 성함이 어떻다는 말은 하지 않는다"), id); // c3 — "흔치 않아 다시 확인"이라고 했다
  }
});
