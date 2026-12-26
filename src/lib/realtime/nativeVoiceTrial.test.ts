// 2026-12-24 로컬 실통화 3판(PR #810)의 메시지 순서 재생 — 끝말 잘림 2건. 도구 뒤 되풀이는 이음매 문(`native/secondSpeech.test.ts`)이 맡는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { awaitReplySpeech, createNativeSpeech, nativeFinalLineStep, nativePauseAt, nativeStartAt } from "./nativeVoice.ts";

test("[3판 2:40] 쉼에서 닫을 때는 나는 중인 구절 뒤의 쉼", () => {
  // 3판 원본의 예약 시각(초) · 길이 · 음량.
  const rows: [number, number, number][] = [[158.62, 0.24, 0.1906], [158.86, 0.16, 0.1594], [159.03, 0.12, 0.115], [159.14, 0.12, 0.0696], [159.26, 0.24, 0.0494], [159.5, 0.12, 0.006], [159.63, 0.28, 0.002], [159.9, 0.24, 0.0707]];
  const chunks = rows.map(([at, len, rms]) => ({ at, end: at + len, rms }));
  assert.equal(nativePauseAt(chunks, 158.79), 159.5);
  // 낱말 사이의 짧은 틈(0.12초)은 구절 끝이 아니다. 아직 안 온 쉼은 없음.
  assert.equal(nativePauseAt(chunks.slice(0, 6), 158.79), null);
  // 이미 쉬는 중이면 지금.
  assert.equal(nativePauseAt(chunks, 159.7), 159.7);
});

test("[n2 4:20] 승인 8초 뒤에도 말하는 중이면 끝까지 듣는다 — 종전은 '바로 송장'에서 잘렸다", () => {
  type Row = [number, string, ...(string | number)[]];
  const rows = (JSON.parse(readFileSync(new URL("./native/seamRecords.fixture.json", import.meta.url), "utf8")) as Record<string, Row[]>).n2!;
  const approvedMs = rows.findLast((r) => r[1] === "R" && r[2] === "end_call")![0];
  const tail = rows.slice(rows.findLastIndex((r) => r[1] === "E") + 1).filter((r) => r[1] === "O" || r[1] === "A");
  const speech = createNativeSpeech();
  const chunks: { at: number; end: number; rms: number }[] = [];
  let text = "";
  let next = 0;
  let i = 0;
  let oldCut: string | null = null;
  // 기록에는 화면이 튼 소리만 있다(닫은 뒤의 소리 · 턴 끝 없음) — 남은 글이 오는 동안은 소리도 온다고 본다(가정). 음량은 말소리 유무로만 흉내 낸다.
  for (let now = approvedMs + 8000; i < tail.length; now += 200) {
    for (; i < tail.length && tail[i]![0] <= now; i++) {
      const [ms, kind, value, voiced] = tail[i]!;
      const at = nativeStartAt(ms / 1000, next);
      if (kind === "O") speech.text((text += value), at);
      else chunks.push({ at, end: (next = at + (value as number) / 1000), rms: voiced ? 0.1 : 0 });
    }
    const pauseAt = nativePauseAt(chunks, now / 1000);
    if (pauseAt !== null) oldCut ??= speech.spoken(pauseAt);
    assert.equal(nativeFinalLineStep({ sinceApprovalMs: now - approvedMs, sinceAudioMs: 0, pauseAt }), "wait");
  }
  assert.match(oldCut!, /바로 송장$/);
  assert.match(text, /바로 송장 번호 안내해 드릴게요\.$/);
});

test("[끝말] 20초를 넘긴 말만 쉼에서 닫는다(2026-12-25 실통화 끝말 16.7초) · 소리가 멈췄으면 언제든 마저 틀고 닫는다", () => {
  const step = (sinceApprovalMs: number, sinceAudioMs: number, pauseAt: number | null) => nativeFinalLineStep({ sinceApprovalMs, sinceAudioMs, pauseAt });
  assert.equal(step(16_700, 100, 3), "wait");
  assert.equal(step(20_000, 100, 3), "pause");
  assert.equal(step(21_000, 100, null), "wait"); // 쉼이 아직 안 왔다
  assert.equal(step(8_000, 660, 3), "wait"); // 말하는 중에도 조각이 이만큼 늦게 온다(실통화 8판 최대)
  assert.equal(step(8_000, 1_000, 3), "drain");
  assert.equal(step(16_000, 1_000, null), "drain");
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
  assert.match(session, /if \(nativeVoice\) \{\s*clearHangupTimers\(\);\s*hangupArmedAt = performance\.now\(\);\s*hangupFinalTurnTimer = setTimeout\(closeNativeAtPause, HANGUP_FINAL_TURN_CAP_MS\);\s*hangupCapTimer = setTimeout\(signalHangupReady, NATIVE_HANGUP_CAP_MS\);/);
  assert.match(session, /hangupDrain = "draining";\s*if \(nativeVoice\) finalLineSpoken = true;/);
});

