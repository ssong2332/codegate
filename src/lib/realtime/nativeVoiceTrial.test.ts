// 2026-12-24 로컬 실통화 3판(PR #810)의 메시지 순서 재생 — 끝말 잘림 2건. 도구 뒤 되풀이는 이음매 문(`native/secondSpeech.test.ts`)이 맡는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { dropAfterFinalLine } from "../session/callEnding.ts";
import { awaitReplySpeech, nativePauseAt } from "./nativeVoice.ts";

test("[3판 2:40] 끝말 상한(승인 150.79 + 8초)에 닿으면 나는 중인 구절 뒤의 쉼에서 닫는다", () => {
  // 3판 원본의 예약 시각(초) · 길이 · 음량.
  const rows: [number, number, number][] = [[158.62, 0.24, 0.1906], [158.86, 0.16, 0.1594], [159.03, 0.12, 0.115], [159.14, 0.12, 0.0696], [159.26, 0.24, 0.0494], [159.5, 0.12, 0.006], [159.63, 0.28, 0.002], [159.9, 0.24, 0.0707]];
  const chunks = rows.map(([at, len, rms]) => ({ at, end: at + len, rms }));
  assert.equal(nativePauseAt(chunks, 158.79), 159.5);
  // 낱말 사이의 짧은 틈(0.12초)은 구절 끝이 아니다. 아직 안 온 쉼은 없음.
  assert.equal(nativePauseAt(chunks.slice(0, 6), 158.79), null);
  // 이미 쉬는 중이면 지금.
  assert.equal(nativePauseAt(chunks, 159.7), 159.7);
});

/** `speechAtMs`에 첫 글 · 소리가 오는 대답. */
const reply = (speechAtMs: number) => {
  let now = 0;
  return awaitReplySpeech(() => now >= speechAtMs, async (ms) => void (now += ms));
};

test("[1판 1:31] 도구가 끝말보다 먼저 와도(글 +68ms) 말한 대답으로 본다 · 정말 말 없는 끊기(3판 +820ms)는 그대로", async () => {
  assert.equal(await reply(68), true);
  assert.equal(await reply(820), false);
});

test("[배선] 이음매 문 · 말 기다리기 · 상한의 쉼 · 닫는 중 새 말 0 — 모두 nativeVoice에서만", () => {
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  // 문은 끝말 뒤 버리기(새 객체를 만든다)보다 앞이다.
  assert.match(session, /if \(nativeVoice && seamGate\.enter\(message, handleLiveMessage\)\) return;\s*message = dropAfterFinalLine\(message, finalLineSpoken\);/);
  // 자른 마감은 큐에 알리지 않는다(진짜 턴 끝에서 `realEnd`) · 다시 연결 · 정리 때 버리던 상태를 내린다.
  assert.match(session, /if \(!seamGate\.dropping\(\)\) dispatchClientTurn\(\{ type: "turnComplete"/);
  assert.match(session, /seamGate\.expectReply\(\);/);
  assert.equal(session.match(/seamGate\.reset\(\)/g)?.length, 2);
  assert.match(session, /normalized\.out\.reduce\(/);
  assert.match(session, /if \(nativeVoice\) seamGate\.arm\(calls\.map\(/);
  assert.match(session, /if \(nativeVoice\) await awaitReplySpeech\(/);
  assert.match(session, /if \(nativeVoice\) \{\s*clearTimeout\(hangupFinalTurnTimer\);\s*hangupFinalTurnTimer = setTimeout\(closeNativeAtPause, HANGUP_FINAL_TURN_CAP_MS\);/);
  assert.match(session, /hangupDrain = "draining";\s*if \(nativeVoice\) finalLineSpoken = true;/);
});

