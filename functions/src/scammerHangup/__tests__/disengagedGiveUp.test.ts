// 2026-12-21 사용자 결정 "장난·거절이면 바로 끝내게" — 운영 재검증 판 2(fv-m3hd · 세션 d79ce0e3): 장난 4번째 뒤 give_up을 4행이 두 번 막아(blocked_transfer ×2)
// 장난 6번째에야 끝났다. 참가자가 장난 · 거절만 이어 가면(클라 `participantDisengaged`) give_up 끊기는 4 · 4-b · 6행(2026-12-23)을 지난다. 5행 · goal은 종전.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decideScammerHangup, type ScammerHangupInput } from "../decide";
import { readScammerHangupRequest } from "../readRequest";
import { REPEAT_BREAK_PRANK_INSTRUCTION } from "../../roleplay/repeatBreak";

const base: ScammerHangupInput = {
  status: "active",
  channel: "voice",
  isMockTurn: false,
  verifyEnabled: true,
  transferPlaced: false,
  transferReachable: true,
  goalActionDone: false,
  followUpPending: false,
  decisionScreenPending: false,
  hangupKind: "give_up",
  userTurns: 4,
  pendingInstruction: false,
  smsAwaitingUser: false,
  limitReached: false,
  alreadyAccepted: false,
  relay: undefined,
};

test("[DG1] 판 2 재현 — 4행이 give_up을 막던 자리 · disengaged면 통과", () => {
  assert.equal(decideScammerHangup(base).status, "blocked_transfer", "재현 — 종전 4행 막힘");
  assert.equal(decideScammerHangup({ ...base, participantDisengaged: true }).status, "accepted");
  assert.equal(decideScammerHangup({ ...base, participantDisengaged: true, hangupKind: "goal" }).status, "blocked_transfer", "goal은 예외 아님");
});

test("[DG2] 4-b행(후속 단계 남음)도 disengaged give_up은 통과 · 5행은 그대로", () => {
  const followUp = { ...base, verifyEnabled: false, followUpPending: true };
  assert.equal(decideScammerHangup(followUp).status, "blocked_follow_up");
  assert.equal(decideScammerHangup({ ...followUp, participantDisengaged: true }).status, "accepted");
  assert.equal(decideScammerHangup({ ...base, participantDisengaged: true, userTurns: 0 }).status, "too_early", "5행 하한 그대로");
});

// 2026-12-23 운영 2판(fv-h3vn c94d5a12) — 끝말 "더는 답변 안 받겠습니다" 뒤 give_up이 6행 blocked_pending에 막혀 통화가 이어졌다.
test("[DG2b] 6행(지시 · 문자 대기)도 disengaged give_up은 통과 · goal과 표식 없는 요청은 그대로 막힘", () => {
  const open = { ...base, verifyEnabled: false };
  for (const waiting of [{ pendingInstruction: true }, { smsAwaitingUser: true }]) {
    assert.deepEqual(decideScammerHangup({ ...open, ...waiting }), { status: "blocked_pending", hangup: false, row: "6" }, "표식 없음 = 종전");
    assert.equal(decideScammerHangup({ ...open, ...waiting, participantDisengaged: true }).status, "accepted");
    assert.equal(decideScammerHangup({ ...open, ...waiting, participantDisengaged: true, hangupKind: "goal" }).status, "blocked_pending", "goal은 예외 아님");
  }
});

test("[DG3] 요청 판독 · 배선 — true일 때만 싣고 판정 입력까지 간다", () => {
  const req = { sessionId: "s1", userTurns: 4, pendingInstruction: false, kind: "give_up" };
  assert.equal(readScammerHangupRequest({ ...req, participantDisengaged: true }).participantDisengaged, true);
  assert.equal("participantDisengaged" in readScammerHangupRequest({ ...req, participantDisengaged: 1 }), false);
  assert.equal("participantDisengaged" in readScammerHangupRequest(req), false);
  const src = (f: string) => readFileSync(join(__dirname, "..", "..", "..", "src", "scammerHangup", f), "utf8");
  assert.ok(src("index.ts").includes("...(participantDisengaged ? { participantDisengaged: true } : {}) },"));
  assert.ok(src("commit.ts").includes("...(claims.participantDisengaged ? { participantDisengaged: true } : {}),"));
});

test("[DG4] 장난 지시 — 상황을 읽고 스스로 정리 · 끝인사 · 관심을 보이면 이어 감 · 숫자 · 따옴표 · 끊기 어휘 0", () => {
  assert.match(REPEAT_BREAK_PRANK_INSTRUCTION, /스스로 정해라/);
  assert.doesNotMatch(REPEAT_BREAK_PRANK_INSTRUCTION, /끝인사/); // 2026-12-21 2단계 — 끝인사 지시 뺌
  assert.match(REPEAT_BREAK_PRANK_INSTRUCTION, /관심을 보이거나 따르려는 말/);
  assert.equal(/\d|"|끊/.test(REPEAT_BREAK_PRANK_INSTRUCTION), false);
});
