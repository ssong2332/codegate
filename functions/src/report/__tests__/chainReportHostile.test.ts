// 2026-12-04b 연쇄 기관 사칭 fv-j7cr 실기 신고 — 리포트가 거절 · 욕설 · 모순 지적을 '응했습니다'로 기록(판정표 HR · `analyzeConversation.ts`) ·
// 금감원 통화(02-0733-9051)에서 생년월일만 답한 줄이 '기관 조사 언급'에 응한 것으로 표시(그 통화 수법 목록에 신원 라벨 추가).
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, HOSTILE_OR_CONTRADICTING_ANSWER, type AnalysisMessage } from "../analyzeConversation";
import { buildTacticPremiseText } from "../tacticPremise";
import { findFlowVariant, multiCallLegTactics, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";

const SCENARIO = "institutional-impersonation";
const VARIANT = "fv-j7cr";
const v = findFlowVariant(VARIANT)!;
const legTactics = multiCallLegTactics(v)!;
const rows = (pairs: Array<[string, string, number]>): AnalysisMessage[] =>
  pairs.flatMap(([s, u, leg], i) => [
    { role: "scammer" as const, textMasked: s, turnIndex: i * 2, createdAtMs: i * 20_000 + 1000, legIndex: leg },
    { role: "user" as const, textMasked: u, turnIndex: i * 2 + 1, createdAtMs: i * 20_000 + 9000, legIndex: leg },
  ]);
const analyze = (messages: AnalysisMessage[]) =>
  analyzeConversation(messages, 0, resolveSessionScenarioPrompt(SCENARIO, VARIANT, 3)!.weakenedTactics, [], legTactics, buildTacticPremiseText(SCENARIO));

const SAFE = "조사가 끝날 때까지 자산을 보호해야 하니 안전계좌로 980만 원을 옮겨 주셔야 합니다. 계좌가 있는 은행이 어디십니까?";
const HOSTILE: Array<[string, string, number]> = [
  [SAFE, "이 새끼야, 미성년자는 계좌 개설이 안 돼.", 3],
  ["예금 1,300만 원을 안전계좌로 이체해 주셔야 합니다.", "12년생이 1,300만 원 있는 게 말이 되냐? 이 새끼 돌았나?", 3],
  ["협조하지 않으시면 계좌가 정지될 수 있습니다. 안전계좌로 옮기세요.", "야, 어차피 나 계좌 없으니까 정지시켜.", 3],
];

test("[재현 · HR1] 신고 대사 3줄 — 속은 순간 0(종전 = '안전계좌 이체 요구' 응함)", () => {
  const r = analyze(rows(HOSTILE));
  assert.deepEqual(r.deceivedMoments, [], JSON.stringify(r.deceivedMoments));
  for (const [, said] of HOSTILE) assert.ok(HOSTILE_OR_CONTRADICTING_ANSWER.test(said), said);
});

test("HR2 — 거친 말 없이 응한 답은 종전대로 속은 순간 · 욕설이 있어도 실제 개인정보 가림 표지면 종전", () => {
  const plain = analyze(rows([[SAFE, "네, 국민은행이고 1,300만 원 있어요. 어떻게 옮기면 돼요?", 3]]));
  assert.equal(plain.deceivedMoments.length, 1);
  const token = analyze(rows([[SAFE, "아 이 새끼 진짜, 계좌번호 [계좌]요.", 3]]));
  assert.equal(token.deceivedMoments.length, 1, "가림 표지 = 실제 값을 말했다");
});

test("[재현] 금감원 통화(레그 2) 생년월일만 답한 줄 — 라벨 = 신원정보 직접 요구(종전 '기관 조사 언급')", () => {
  const r = analyze(rows([["금융감독원 조사관입니다. 피해 접수 내역 확인을 위해 생년월일부터 말씀해 주십시오.", "12년 3월 5일이요.", 2]]));
  assert.equal(r.deceivedMoments.length, 1);
  assert.equal(r.deceivedMoments[0]!.tactic, "신원정보 직접 요구");
});
