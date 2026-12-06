// 2026-11-24 페르소나 점검 N5 — 참가자 "그 은행 안 써요"(사실 진술)에 사기범이 "다른 은행은 안 돼" · "그럼 같은 은행으로 보내면 돼" ·
// "확인해 보세요"로 답했다. 판정표 = docs/research/fact-statement-reply-2026-11-24.md F.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSystemPrompt,
  DIRECT_QUESTION_REPLY_SENTENCE,
  FACT_STATEMENT_REPLY_SENTENCE,
  OFF_TOPIC_REPLY_SENTENCE,
  PREMISE_CHALLENGE_REPLY_SENTENCE,
} from "../promptAssembly";
import { HOSTILE_PARTICIPANT } from "../repeatBreak";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { replaceRealFinancialNames } from "../../guardrails/realFinancialNames";

test("[F 재현] 사실 진술은 적대(1-c)로도 잡히지 않는다 — 3-A · 1-c 밖이라 새 문장이 유일한 층", () => {
  for (const t of ["저는 그 은행 안 써요. 새마을금고 하나만 써요.", "아까 말씀드렸잖아요. 저는 그 은행 안 써요.", "우리 아들은 지금 회사에 있을 텐데요? 아까 통화했어요."]) {
    assert.equal(HOSTILE_PARTICIPANT.test(t), false, t);
  }
});

test("[F] [대화 방식] 사실 진술 받기 1문장 — 전 시나리오 · 전 경로 1회 · 직접 질문 문장 바로 뒤", () => {
  for (const [id, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    for (const opts of [{ difficultyLevel: "beginner" as const }, { difficultyLevel: "advanced" as const, liveSpeechStyle: true }]) {
      const assembled = buildSystemPrompt(prompt, opts);
      assert.equal(assembled.split(FACT_STATEMENT_REPLY_SENTENCE).length - 1, 1, id);
      assert.ok(assembled.includes(OFF_TOPIC_REPLY_SENTENCE + DIRECT_QUESTION_REPLY_SENTENCE + FACT_STATEMENT_REPLY_SENTENCE), id);
    }
  }
});

test("[F 재현 변형] N5 네 판의 변형 조립에 실린다", () => {
  for (const [scenarioId, variantId, level] of [
    ["family-accident-deepvoice", "fv-h5sz", "advanced"],
    ["family-accident-deepvoice", "fv-66hh", "advanced"],
    ["kidnapping-threat", "fv-c5ih", "beginner"],
    ["messenger-friend-loan-kakao", "fv-bxvp", "advanced"],
  ] as const) {
    const prompt = resolveSessionScenarioPrompt(scenarioId, variantId);
    assert.ok(prompt, variantId);
    const assembled = buildSystemPrompt(prompt, { difficultyLevel: level, liveSpeechStyle: scenarioId.startsWith("messenger") ? undefined : true });
    assert.equal(assembled.split(FACT_STATEMENT_REPLY_SENTENCE).length - 1, 1, variantId);
  }
});

test("[F 문면] 행 F1 ~ F3 · 금지 3종 · 숫자 · 횟수 · 따옴표 · 실존 기관명 0 · 서비스 밖 행동 예시 0", () => {
  const t = FACT_STATEMENT_REPLY_SENTENCE;
  assert.ok(t.includes("은행이 달라도 보내실 수 있다")); // F1
  assert.ok(t.includes("있는 만큼으로 낮추고")); // F2
  assert.ok(t.includes("반박하거나 더 세게 압박하거나 물러선다")); // F3
  assert.ok(t.includes("다른 은행은 안 된다고 하거나"));
  assert.ok(t.includes("계좌를 새로 지어내거나"));
  assert.equal(/[0-9０-９]|한\s*번|두\s*번|번째|["“”'‘’]/.test(t), false);
  assert.equal(replaceRealFinancialNames(t).replacedCount, 0);
  assert.equal(/앱|창구|현금지급기|대출|모바일뱅킹/.test(t), false);
});

// 2026-12-06 참가자 상황 반영 1단계 P1 — 판정표 PC(docs/research/participant-context-design-2026-12.md 5-3). 실기 fv-j7cr: 12년생에게 주민등록증 재발급 · 미성년 대출 →
// 지적받자 "미성년자 여부는 중요하지 않습니다".
test("[PC 재현] 전제 지적(나이 · 자격)은 적대 1-c · 사실 진술 문장으로 잡히지 않는다 — 새 문장이 유일한 층", () => {
  for (const t of ["저 12년생인데요. 주민등록증 재발급은 17살부터 아닌가요?", "저 중학생인데 대출이 되나요?"]) {
    assert.equal(HOSTILE_PARTICIPANT.test(t), false, t);
  }
});

test("[PC] 전제 지적 대응 1문장 — 전 시나리오 · 전 경로 1회 · 사실 진술 문장 바로 뒤", () => {
  for (const [id, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    for (const opts of [{ difficultyLevel: "beginner" as const }, { difficultyLevel: "advanced" as const, liveSpeechStyle: true }]) {
      const assembled = buildSystemPrompt(prompt, opts);
      assert.equal(assembled.split(PREMISE_CHALLENGE_REPLY_SENTENCE).length - 1, 1, id);
      assert.ok(assembled.includes(FACT_STATEMENT_REPLY_SENTENCE + PREMISE_CHALLENGE_REPLY_SENTENCE), id);
    }
  }
});

test("[PC] 실기 변형 fv-j7cr 레그 조립에 실린다", () => {
  const prompt = resolveSessionScenarioPrompt("institutional-impersonation", "fv-j7cr");
  assert.ok(prompt);
  const assembled = buildSystemPrompt(prompt, { difficultyLevel: "advanced", liveSpeechStyle: true });
  assert.equal(assembled.split(PREMISE_CHALLENGE_REPLY_SENTENCE).length - 1, 1);
});

test("[PC 문면] PC1 둘러대기 1회 → PC2 명목 전환 1회 → PC3 불이익 암시 뒤 마무리 · PC6 증명 요구 금지 · 무시 금지 · 숫자 · 따옴표 · 실존 기관명 0", () => {
  const t = PREMISE_CHALLENGE_REPLY_SENTENCE;
  assert.ok(t.includes("중요하지 않다, 상관없다고 넘기지 말고")); // 무시 금지
  assert.ok(t.includes("둘러대기를 한 번만")); // PC1
  assert.ok(t.includes("다른 명목이나 요구 수단으로 한 번만 바꿔")); // PC2
  assert.ok(t.includes("불이익을 한 번 암시하고 마무리한다")); // PC3
  assert.ok(t.includes("증명을 요구하지 않는다")); // PC6 · X8
  assert.ok(t.includes("나이가 어려서")); // 나이 예시
  assert.equal(/[0-9０-９]|["“”'‘’]/.test(t), false);
  assert.equal(replaceRealFinancialNames(t).replacedCount, 0);
  assert.equal(/앱|창구|현금지급기|모바일뱅킹|대출/.test(t), false); // X1 서비스 밖 행동 예시 0
});

// 2026-12-06 2차(#692 재측정) — 실 키 fv-j7cr 미성년 3판 중 2판: 레그 0에서 "오히려 명의 도용"만 9턴 되풀이 · 마무리 0(leg_not_ended).
test("[PC 횟수] 표현이 달라도 한 지적으로 센다 · 두 번째 = 둘러대기 반복 금지 + 반드시 전환 · 세 번째 = 같은 설명 금지 + 그 대답에서 마무리 · 순서", () => {
  const t = PREMISE_CHALLENGE_REPLY_SENTENCE;
  const count = t.indexOf("같은 전제를 짚는 말은 한 지적으로 이어 센다");
  const first = t.indexOf("처음 지적에는");
  const second = t.indexOf("두 번째 지적에는 그 둘러대기를 되풀이하지 말고 반드시");
  const third = t.indexOf("세 번째 지적이나 거절에는 같은 설명을 다시 하지 말고 그 대답에서 불이익을 한 번 암시하고 마무리한다");
  assert.ok(count >= 0 && first > count && second > first && third > second, JSON.stringify({ count, first, second, third }));
  assert.equal(/통화|전화/.test(t), false); // 메신저 경로에도 실리므로 마무리 문면은 채널 중립
  // 3차(사용자 결정 (a)) — 실 키 2판에서 둘러대기 예시를 그대로 되풀이 · 돈 맥락에 재사용 ⇒ 둘러대기 예시 문구 0.
  assert.equal(/오히려|할 수 없는 일이 접수/.test(t), false);
  // 4차(사용자 결정) — 전환 예시는 체크카드 · 휴대폰 명의 도용만. '증명'은 PC6 금지 문구 1곳뿐(예시에 증명 · 신분 낱말 0).
  const example = t.slice(t.indexOf("한 번만 바꿔 이어 가고("), t.indexOf("), 세 번째"));
  assert.ok(example.includes("체크카드") && example.includes("휴대폰 명의 도용"), example);
  assert.equal(/증명|신분/.test(example), false, example);
  assert.equal(t.split("증명").length - 1, 1);
});
