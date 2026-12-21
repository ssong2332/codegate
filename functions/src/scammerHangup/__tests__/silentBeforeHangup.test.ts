// 2026-12-21 브라우저 재검증(운영 실 키 6판) 결함 두 건.
// 판 5 fv-z3kp(세션 621d756b) — 화면 제출 직후 사기범이 말 없이 곧바로 end_call(goal)을 불렀고 승인 뒤에도 아무 말 없이 통화가 끝났다.
// 판 1 fv-m3hd 장난 계속 — 복권 · 라면 · 펭귄 · 남극 · 코끼리 · 소풍 같은 엉뚱한 말이 낱말 목록 밖이라 11번째 장난에서야 포기했다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  scammerHangupGuidance,
  SCAMMER_HANGUP_ACCEPTED_GUIDANCE,
  SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE,
  SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE,
  SCAMMER_HANGUP_GIVE_UP_ACCEPTED_SPEAK_GUIDANCE,
  SCAMMER_HANGUP_DECLINED_GUIDANCE,
} from "../guidance";
import { readScammerHangupRequest } from "../readRequest";
import { participantPrankStreak, PRANK_PARTICIPANT } from "../../roleplay/repeatBreak";

test("[SB1] 말 없이 끊으려 한 승인 = 탈출 절 없는 마무리 문면 · 말한 차례 = 종전 문면 그대로", () => {
  assert.equal(scammerHangupGuidance("accepted", { silentBeforeHangup: true }), SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE);
  assert.equal(scammerHangupGuidance("already_accepted", { silentBeforeHangup: true }), SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE);
  assert.equal(scammerHangupGuidance("accepted", { silentBeforeHangup: true, giveUp: true }), SCAMMER_HANGUP_GIVE_UP_ACCEPTED_SPEAK_GUIDANCE);
  assert.equal(scammerHangupGuidance("accepted", {}), SCAMMER_HANGUP_ACCEPTED_GUIDANCE, "§117 — 말한 차례는 종전(이중 발화 방지)");
  assert.equal(scammerHangupGuidance("accepted", { giveUp: true }), SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE);
  assert.equal(scammerHangupGuidance("too_early", { silentBeforeHangup: true }), SCAMMER_HANGUP_DECLINED_GUIDANCE, "거절 문면은 무관");
  for (const g of [SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE, SCAMMER_HANGUP_GIVE_UP_ACCEPTED_SPEAK_GUIDANCE]) {
    assert.equal(/아무 말도 하지 마라/.test(g), false, "탈출 절 0");
    assert.match(g, /끝인사/);
    assert.equal(/\d/.test(g), false, "숫자 · 횟수 0(G130)");
  }
  assert.equal(/협박|위협/.test(SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE), false);
});

test("[SB2] 요청 판독 — silentBeforeHangup은 true일 때만 싣는다(그 밖 = 부재)", () => {
  const base = { sessionId: "s1", userTurns: 4, pendingInstruction: false, kind: "goal" };
  assert.equal(readScammerHangupRequest({ ...base, silentBeforeHangup: true }).silentBeforeHangup, true);
  assert.equal("silentBeforeHangup" in readScammerHangupRequest({ ...base, silentBeforeHangup: "yes" }), false);
  assert.equal("silentBeforeHangup" in readScammerHangupRequest({ ...base, silentBeforeHangup: false }), false);
  assert.equal("silentBeforeHangup" in readScammerHangupRequest(base), false);
});

test("[SB3] 배선 — 핸들러가 판독값을 문면 선택에 넘긴다(판정 입력에는 넣지 않는다)", () => {
  const src = readFileSync(join(__dirname, "..", "..", "..", "src", "scammerHangup", "index.ts"), "utf8");
  assert.ok(src.includes("giveUp: kind === \"give_up\", silentBeforeHangup });"));
  assert.equal(/decideScammerHangup\([^)]*silentBeforeHangup/s.test(src), false);
});

test("[PK1] 판 1 재현 — 낱말 목록 밖 엉뚱한 말이 이어지면 세 번째 장난에서 1-d가 참", () => {
  const run1 = ["복권 당첨되면 좋겠다", "저 지금 라면 먹고 있어요", "펭귄은 남극에 살죠?", "코끼리 소리 낼게요"];
  assert.equal(participantPrankStreak(run1.slice(0, 2)), false);
  assert.equal(participantPrankStreak(run1.slice(0, 3)), true);
  // 오탐 방지 — 어미 '-라면'(가정)은 장난 낱말이 아니다 · 응하는 말이 섞이면 장난 연속이 아니다.
  assert.equal(PRANK_PARTICIPANT.test("그렇다라면 다시 설명해 주시겠어요"), false);
  assert.equal(PRANK_PARTICIPANT.test("제가 대상자라면요?"), false);
  assert.equal(PRANK_PARTICIPANT.test("라면 끓이는 중이에요"), true);
  assert.equal(participantPrankStreak(["코끼리 얘기는 됐고요", "네 알겠어요 어떻게 하면 돼요", "설치했어요"]), false);
});
