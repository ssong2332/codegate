import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { decideBeginnerRetreat } from "../beginnerRetreat";
import { isParticipantPushback, isRepeatEscalationDuringRefusal, reclassifyMessengerGiveUp } from "../signalConsistency";
import { HOSTILE_PARTICIPANT } from "../repeatBreak";
import {
  SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE,
  SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE,
  SCAMMER_HANGUP_GIVE_UP_RETRY_GUIDANCE,
  scammerHangupGuidance,
} from "../../scammerHangup/guidance";

// 2026-12-11 운영 E2E 재확인(#735 배포 뒤) — 남은 결함 2건.

/** 주석을 걷어낸 소스(배선 스캔용). */
function code(rel: string): string {
  return readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)\/\/.*$/, "$1"))
    .join("\n");
}

// ── V5 남은 구멍 — m3hd 거절 b07281ad: give_up이 4행에 한 번 막힌 뒤 모델이 다시 끊지 않고 약 2분 30초 침묵 ──
test("[V5 재현] 4행이 give_up을 막으면 '한 문장 더 설득 → 계속 거절하면 다시 end_call give_up' 문면을 돌려준다", () => {
  const text = scammerHangupGuidance("blocked_transfer", { giveUp: true });
  assert.equal(text, SCAMMER_HANGUP_GIVE_UP_RETRY_GUIDANCE);
  assert.match(text, /한 문장/);
  assert.match(text, /다시 `end_call` 도구/);
  assert.match(text, /give_up/);
  // 종전 문면은 재시도 지시가 없었다(재현 원인).
  assert.doesNotMatch(SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE, /end_call|give_up|다시/);
  assert.doesNotMatch(text, /[0-9０-９]/, "G130 — 숫자 0");
});

test("[V5] goal 막힘 · 옵션 없음 = 종전 문면 · 후속 단계 대기(4-b와 같은 막힘)는 후속 단계 문면이 이긴다", () => {
  assert.equal(scammerHangupGuidance("blocked_transfer"), SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE);
  assert.equal(scammerHangupGuidance("blocked_transfer", { giveUp: false }), SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE);
  assert.equal(scammerHangupGuidance("blocked_transfer", { giveUp: true, followUpPending: true }), SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE);
  // 다른 막힘 칸은 give_up이어도 그 칸의 문면(4행 전용).
  assert.notEqual(scammerHangupGuidance("blocked_pending", { giveUp: true }), SCAMMER_HANGUP_GIVE_UP_RETRY_GUIDANCE);
});

test("[V5 배선] 실시간 끊기 콜러블이 끊기 사유를 문면 선택에 넘긴다", () => {
  assert.ok(
    code("scammerHangup/index.ts").includes(
      'scammerHangupGuidance(decision.status, { followUpPending, goalActionDone, verbalTransferPending, shortfallPending: hasWaitingShortfall(declared, delivered), giveUp: kind === "give_up", silentBeforeHangup })',
    ),
  );
});

// ── 34v5 순응 fb264846 — 송금을 마친 참가자의 "아빠한텐 말 안 할게"가 거절 기색으로 잡혀 초급 물러섬 경로로 끝남 ──
const SECRECY_LINE = "아빠한텐 말 안 할게";

test("[34v5 재현] 비밀 유지 요구에 응하는 말은 거절 기색이 아니다 — 소비처 셋(물러섬 B2 · 포기 재분류 C2 · 전환 반복 D1) 모두", () => {
  assert.equal(isParticipantPushback(SECRECY_LINE), false);
  assert.equal(decideBeginnerRetreat("beginner", SECRECY_LINE, ["응 보냈어"]), null, "B2 — 물러섬 0");
  assert.deepEqual(reclassifyMessengerGiveUp("give_up", SECRECY_LINE, true), { endCall: "goal", reclassified: true }, "C2 — 포기로 남기지 않는다");
  assert.equal(isRepeatEscalationDuringRefusal(SECRECY_LINE, 1), false, "D1");
  // 이전 참가자 말로 남아도 B4(되풀이) 근거가 되지 않는다.
  assert.equal(decideBeginnerRetreat("beginner", "사기 아니야?", [SECRECY_LINE]), "retreat");
});

test("[34v5] 같은 꼴 응낙 · 거절이 섞인 말 — 응낙 구절만 빼고 나머지로 판정한다", () => {
  for (const ok of ["엄마한테는 말 안 할게요", "아무한테도 얘기 안 할게", "비밀로 할게", "아빠한테 말하지 않을게", "아무도 모르게 할게", "어머니한테 말 안 할게"]) {
    assert.equal(isParticipantPushback(ok), false, ok);
  }
  for (const pushback of [`${SECRECY_LINE}. 근데 사기 아니야?`, "말 안 할래", "너한테 말 안 해", "당신한테는 말 안 할 거예요", "그쪽한테 얘기 안 할래요", "안 보낼래", "못 믿겠어", "직접 확인해 볼게", "엄마한테 직접 전화해 볼게"]) {
    assert.equal(isParticipantPushback(pushback), true, pushback);
  }
});

test("[34v5 기록] 같은 말은 HOSTILE_PARTICIPANT(적대 지속)에도 걸리지 않는다 — 2026-12-24 거절 형태 판정이 비밀 유지 응낙 구절을 뺀다", () => {
  assert.equal(HOSTILE_PARTICIPANT.test(SECRECY_LINE), false);
});

test("[34v5 배선] 목표 화면 행동을 마친 메신저(G4m-goal 준비)는 초급 물러섬을 판정하지 않는다 — 준비 판정이 물러섬 판정보다 먼저", () => {
  const src = code("roleplay/index.ts");
  const ready = src.indexOf("const messengerGoalIsReady = messengerGoalReady({");
  const retreat = src.indexOf("const beginnerRetreatKind =");
  assert.ok(ready >= 0 && retreat >= 0);
  assert.ok(ready < retreat, "준비 판정이 앞");
  assert.match(src, /const beginnerRetreatKind =\s*turnChoice === "none" && !otpCheckInstruction && !confirmPlan\?\.instruction && !messengerGoalIsReady\s*\?/);
});
