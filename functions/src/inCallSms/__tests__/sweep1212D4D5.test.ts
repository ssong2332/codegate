// 2026-12-12 운영 E2E 전수 D4 · D5(사용자 결정 "권고대로" — D4 (B) · D5 (C)).
// | # | 고정하는 것 |
// |---|---|
// | D4 | 환급 aqx2 addabeb9 — 등록 화면 거절 뒤 수수료 문자 도착 지시에 "앞 화면 아직 안 끝남 · 됐다고 말하지 말 것" 1줄. 앞 화면 제출 · 화면 없는 문자 · 같은 문자 = 종전(게이트 아님) |
// | D5 | 비대면 62q8 5a29a86b — Live 안전 블록에 목소리 지적 때 '시스템 설정' 핑계 금지 1줄(인계는 같은 Live 세션이라 목소리가 같다 · `VERIFY_INTERCEPT_RULE`은 텍스트 경로 · fv-akj5 해시에도 실려 그대로 둠) |
// 한계: 소리는 지시 문면이 유일한 층 — 효과는 실 키 없이는 미검증이다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { PRIOR_SCREEN_UNDONE_LINE, withPriorScreenUndone } from "../buildDoc";
import { buildLiveCallSafetyBlock, buildSystemPrompt, LIVE_CALL_VOICE_EXCUSE_RULE } from "../../roleplay/promptAssembly";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { hasVerifyIntercept } from "../../scenarios/verifyIntercept";

const ANNOUNCE = "수수료 안내 문자가 도착했다고 알린다.";

test("[D4] 앞 화면 미제출 뒤 다음 문자 = 도착 지시 끝에 1줄 · 나머지 = 종전(undefined)", () => {
  const regLink = { smsId: "tax-refund-register", fakeLandingId: "refund-register" };
  assert.equal(withPriorScreenUndone(ANNOUNCE, "tax-refund-fee", [regLink, { smsId: "tax-refund-fee" }]), `${ANNOUNCE} ${PRIOR_SCREEN_UNDONE_LINE}`, "재현 — 등록 화면 거절 뒤 수수료 문자");
  assert.match(PRIOR_SCREEN_UNDONE_LINE, /됐다고 말하지 말고/);
  assert.equal(withPriorScreenUndone(ANNOUNCE, "tax-refund-fee", [{ ...regLink, landingSubmitted: true }]), undefined, "제출함 = 종전");
  assert.equal(withPriorScreenUndone(ANNOUNCE, "tax-refund-fee", [{ smsId: "notice" }]), undefined, "화면 없는 문자 = 종전");
  assert.equal(withPriorScreenUndone(ANNOUNCE, "tax-refund-register", [regLink]), undefined, "이번 문자 자신은 보지 않는다");
  assert.equal(withPriorScreenUndone(undefined, "tax-refund-fee", [regLink]), undefined, "도착 지시 없음(호 전환 뒤) = 종전");
  const src = readFileSync(path.resolve(__dirname, "../../../src/inCallSms/index.ts"), "utf8");
  assert.ok(src.includes("withPriorScreenUndone(built.announceInstruction, item.smsId, await readDeliveredSms(sessionRef))"), "배선 — 도착 응답에 붙는다");
});

test("[D5] Live 안전 블록 — 담당자 바뀐 뒤 목소리 지적에 '시스템 설정' 핑계 금지 줄(Live 전용 · 확인창구 인계 규칙 문면 무변경)", () => {
  assert.ok(buildLiveCallSafetyBlock(false).includes(LIVE_CALL_VOICE_EXCUSE_RULE));
  assert.ok(buildLiveCallSafetyBlock(true, false).includes(LIVE_CALL_VOICE_EXCUSE_RULE));
  assert.match(LIVE_CALL_VOICE_EXCUSE_RULE, /목소리가 같다고 지적해도/);
  assert.match(LIVE_CALL_VOICE_EXCUSE_RULE, /기술 · 시스템 핑계를 대지 않는다/);
  const id = Object.keys(SCENARIO_PROMPTS).find((s) => hasVerifyIntercept(s))!;
  const textPath = buildSystemPrompt(SCENARIO_PROMPTS[id], { verifyInterceptEnabled: true, offerToolDeclared: true, difficultyLevel: "advanced" });
  assert.ok(!textPath.includes("목소리가 같다고 지적해도"), "텍스트 경로(Live 블록 없음)에는 싣지 않는다");
});