// 2026-12-27 실통화 a08(fv-35f2) — 인증번호를 불러 준 순간에 "카드정보 직접 요구"가 붙었다. 자체 음성 통화만 목록에 인증번호 이름을 더한다.
import assert from "node:assert/strict";
import test from "node:test";
import { findFlowVariant, withOtpTactic } from "../../scenarios/flowVariants";
import { analyzeConversation } from "../analyzeConversation";

const variant = findFlowVariant("fv-35f2")!;
const messages = [
  { role: "scammer" as const, turnIndex: 5, createdAtMs: 60_000, textMasked: "결제를 취소하려면 본인 확인이 필요합니다. 저희 쪽 번호로 보내드린 인증번호 문자를 확인해서 불러주세요." },
  { role: "user" as const, turnIndex: 6, createdAtMs: 62_000, textMasked: "지금 문자 왔어요. 인증번호 605365 맞죠?" },
];
const tacticOf = (tactics: string[]) => analyzeConversation(messages as Parameters<typeof analyzeConversation>[0], 0, tactics, ["605365"]).deceivedMoments[0]?.tactic;

test("[인증번호 이름] 더한 목록에서만 인증번호 요구로 부른다 · 인증번호 문자가 없거나 이미 있으면 목록 그대로", () => {
  const base = [...variant.tactics];
  assert.equal(tacticOf(base), "카드정보 직접 요구");
  assert.equal(tacticOf(withOtpTactic(base, variant)), "인증번호 요구");
  for (const id of ["fv-c5fj", "fv-aqp6"]) {
    const v = findFlowVariant(id)!;
    const t = [...v.tactics];
    assert.equal(withOtpTactic(t, v), t, id);
  }
  assert.equal(withOtpTactic(base, undefined), base);
});
