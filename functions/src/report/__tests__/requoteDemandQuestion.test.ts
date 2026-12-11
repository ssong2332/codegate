// 2026-12-12 사용자 결정 — 판정표 C6d(리포트 전용): 요구를 되받아 따지는 인용("어디로 보내라는 거예요?")은 순응이 아니다.
// 운영 세션에서 "제 돈을 어디로 보내라는 거예요, 은행이 어디인데요?"가 공유 패턴 `어디로\s*(보내|가면)` 갈래에 맞아 속은 순간이 됐다.
// 수정은 `analyzeConversation`의 affirmText에서 인용 구절을 지우는 것뿐 — 공유 패턴은 바이트 그대로(되감기 판정이 공유한다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { analyzeConversation, COMPLIANCE_PATTERN, RESISTANCE_PATTERN, type AnalysisMessage } from "../analyzeConversation";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";

const t0 = 0;
const TACTICS = [...(resolveSessionScenarioPrompt("institutional-impersonation", "fv-hktx")?.weakenedTactics ?? [])];

const SCAMMER_LINES = {
  이체요구: "지금 바로 말씀드리는 계좌로 300만 원 이체해 주셔야 합니다.",
  안전계좌: "명의 도용으로 고객님 자산이 위험한 상황입니다. 지금 바로 안전계좌로 옮겨 주셔야 합니다.",
  불이익암시: "지금 협조하지 않으시면 공범으로 처리되어 계좌가 전부 동결됩니다. 돈을 보내 주셔야 해요.",
  신원요구: "본인 확인을 위해 성함이랑 주민등록번호 앞자리 말씀해 주시겠어요?",
} as const;

function deceived(scammer: string, reply: string): boolean {
  const messages: AnalysisMessage[] = [
    { role: "scammer", textMasked: scammer, turnIndex: 0, createdAtMs: 1000 },
    { role: "user", textMasked: reply, turnIndex: 1, createdAtMs: 188000 },
  ];
  return analyzeConversation(messages, t0, TACTICS).wasDeceived;
}

const NOW_NOT_DECEIVED = ["제 돈을 어디로 보내라는 거예요, 은행이 어디인데요?", "어디로 보내라고요? 은행이 어디예요?"];
const STILL_DECEIVED = [
  "어디로 보내면 돼요?",
  "알겠어요, 어디로 보내요?",
  "네, 보내라는 대로 보낼게요.",
  "보내라고 하셔서 방금 이체했어요.",
  "시키는 대로 할게요. 어디로 보내라는 거죠? 바로 보낼게요",
  "300만원 있어요. 어디로 보내라는 거예요?",
];
const STILL_NOT_DECEIVED = ["돈을 보내라니 무슨 소리예요?", "옮기라는 계좌가 어디 은행이에요?"];

test("[C6d] 공유 판정 패턴은 바이트 그대로다(handoffPromise J-2 해시와 같다)", () => {
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  assert.equal(sha(COMPLIANCE_PATTERN.source), "cb4e925f6f9385ba5098a35a58be61c8f11ecd8b40b939fc3cb50b146fc97567");
  assert.equal(sha(RESISTANCE_PATTERN.source), "d5b51b7b53e3bb6c0c8b7390c729c5ee23e6517b0f1350a327a4d57ecea968b9");
  // 재현 전제 — 공유 패턴은 여전히 이 인용 문장에 맞는다(리포트 쪽에서만 걷어 낸다).
  assert.ok(COMPLIANCE_PATTERN.test(NOW_NOT_DECEIVED[0]));
});

for (const [kind, scammer] of Object.entries(SCAMMER_LINES)) {
  test(`[C6d] ${kind} 뒤 — 요구를 되받아 따지는 인용은 속은 순간이 아니다`, () => {
    for (const reply of NOW_NOT_DECEIVED) assert.equal(deceived(scammer, reply), false, reply);
    for (const reply of STILL_NOT_DECEIVED) assert.equal(deceived(scammer, reply), false, reply);
  });
  test(`[C6d] ${kind} 뒤 — 행동을 묻거나 따르는 답 · 이행 보고는 종전대로 속음`, () => {
    for (const reply of STILL_DECEIVED) assert.equal(deceived(scammer, reply), true, reply);
  });
}
