// 2026-12-24 로컬 실통화 3판(PR #810)의 메시지 순서 재생 — 끝말 잘림 2건 · 도구 뒤 같은 문장 되풀이.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { dropAfterFinalLine } from "../session/callEnding.ts";
import { awaitReplySpeech, createRepeatGate, nativePauseAt } from "./nativeVoice.ts";

type Msg = { toolCall?: unknown; serverContent?: { outputTranscription?: { text?: string }; modelTurn?: unknown; turnComplete?: boolean; interrupted?: boolean } };
const t = (text: string): Msg => ({ serverContent: { outputTranscription: { text } } });
const audio = (id: string): Msg => ({ serverContent: { modelTurn: id } });
const end: Msg = { serverContent: { turnComplete: true } };

/** 순서대로 흘리고 내보낸 글 · 소리를 모은다. 숫자 0 자리 = 도구 응답 전송(`arm`). */
function run(steps: (Msg | 0)[]) {
  const gate = createRepeatGate<Msg>();
  const out: Msg[] = [];
  for (const step of steps) {
    if (step === 0) gate.arm();
    else out.push(...gate.pass(step));
  }
  return {
    text: out.map((m) => m.serverContent?.outputTranscription?.text ?? "").join(""),
    audio: out.flatMap((m) => (m.serverContent?.modelTurn ? [m.serverContent.modelTurn] : [])),
  };
}

test("[3판 0:42] 도구 응답 뒤 같은 문장을 글자 그대로 다시 말하면 그 글 · 소리를 내보내지 않는다", () => {
  const got = run([
    t("이어서 문자 "), audio("a1"), t("속 링크에서"), audio("a2"), 0,
    t(" 업체"), audio("a3"), t(" 확인부터 해 주시면"), audio("a4"), t(" 감사하겠습니다."), audio("a5"),
    t("이어서 문자 "), audio("r1"), t("속 링크에서"), audio("r2"), t(" 업체 확인부터"), audio("r3"), t(" 해 주시면 감사하겠습니다."), audio("r4"), audio("r5"), end,
  ]);
  assert.equal(got.text, "이어서 문자 속 링크에서 업체 확인부터 해 주시면 감사하겠습니다.");
  assert.deepEqual(got.audio, ["a1", "a2", "a3", "a4", "a5"]);
});

test("[되풀이 뒤 새 말] 새 문장은 그대로 산다", () => {
  const got = run([t("사건 기록을 직접 확인해 보십시오."), 0, t("사건 기록을 직접"), audio("r1"), t(" 확인해 보십시오."), audio("r2"), t(" 지금 바로 부탁드립니다."), audio("n1"), end]);
  assert.equal(got.text, "사건 기록을 직접 확인해 보십시오. 지금 바로 부탁드립니다.");
  assert.deepEqual(got.audio, ["n1"]);
});

test("[2판 0:19 오판 금지] 앞부분만 같은 새 문장은 순서대로 모두 나간다", () => {
  const got = run([
    t("고객님 명의로 대포통장이 개설되어 범죄"), 0, t(" 자금 세탁에 이용된 정황이 포착되었습니다."), audio("a1"),
    t("고객님 명의로 "), audio("b1"), t("개설된 대포통장이 범죄"), audio("b2"), t(" 자금 세탁에 이용된 정황이 포착되었습니다."), audio("b3"), end,
  ]);
  assert.ok(got.text.endsWith("고객님 명의로 개설된 대포통장이 범죄 자금 세탁에 이용된 정황이 포착되었습니다."));
  assert.deepEqual(got.audio, ["a1", "b1", "b2", "b3"]);
});

test("[끝까지 안 온 되풀이 · 끼어들기] 앞부분만 온 채 턴이 끝나면 내보내고, 끼어들면 버린다", () => {
  const head: (Msg | 0)[] = [t("사건 기록을 직접 확인해 보십시오."), 0, t("사건 기록을"), audio("r1")];
  assert.deepEqual(run([...head, end]).audio, ["r1"]);
  assert.deepEqual(run([...head, { serverContent: { interrupted: true } }]).audio, []);
});

test("[문 밖] 도구 응답이 없던 대답 · 다음 대답은 손대지 않는다", () => {
  const twice = [t("사건 기록을 직접 확인해 보십시오."), t("사건 기록을 직접 확인해 보십시오."), audio("x")];
  assert.equal(run([...twice, end]).audio.length, 1);
  assert.equal(run([t("네, 알겠습니다."), 0, end, ...twice, end]).text.length, 2 * "사건 기록을 직접 확인해 보십시오.".length + "네, 알겠습니다.".length);
});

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

test("[배선] 되풀이 문 · 말 기다리기 · 상한의 쉼 · 닫는 중 새 말 0 — 모두 nativeVoice에서만", () => {
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  // 문은 끝말 뒤 버리기(새 객체를 만든다)보다 앞이다.
  assert.match(session, /if \(nativeVoice && repeatGate\.enter\(message, handleLiveMessage, markSpeaking\)\) return;\s*message = dropAfterFinalLine\(message, finalLineSpoken\);/);
  assert.match(session, /normalized\.out\.reduce\(/);
  assert.match(session, /if \(nativeVoice\) repeatGate\.arm\(\);/);
  assert.match(session, /if \(nativeVoice\) await awaitReplySpeech\(/);
  assert.match(session, /if \(nativeVoice\) \{\s*clearTimeout\(hangupFinalTurnTimer\);\s*hangupFinalTurnTimer = setTimeout\(closeNativeAtPause, HANGUP_FINAL_TURN_CAP_MS\);/);
  assert.match(session, /hangupDrain = "draining";\s*if \(nativeVoice\) finalLineSpoken = true;/);
});

test("[상한 뒤 재진입] 끝말 뒤 버리기가 메시지를 새 객체로 바꿔도 문을 한 번만 지나고, 새 소리는 0", () => {
  const gate = createRepeatGate<Msg>();
  let finalLineSpoken = false;
  const played: unknown[] = [];
  let calls = 0;
  // 화면 `handleLiveMessage`와 같은 순서 — 문 → 끝말 뒤 버리기 → 처리.
  const handle = (message: Msg): void => {
    assert.ok(++calls < 50, "재진입이 멈추지 않는다");
    if (gate.enter(message, handle, () => {})) return;
    const dropped = dropAfterFinalLine(message, finalLineSpoken);
    if (dropped.serverContent?.modelTurn) played.push(dropped.serverContent.modelTurn);
  };
  handle(audio("before"));
  finalLineSpoken = true; // 상한의 쉼에서 닫았다
  handle(t(" 됩니다."));
  handle(audio("after"));
  handle(end);
  assert.deepEqual(played, ["before"]);
});

test("[턴 끝 동봉] 되풀이를 버리는 중에 턴 끝과 같이 온 소리는 내보내지 않고 턴 끝만 넘긴다", () => {
  const got = run([
    t("사건 기록을 직접 확인해 보십시오."), 0, t("사건 기록을 직접 확인해 보십시오."),
    { serverContent: { modelTurn: "tail", turnComplete: true } },
  ]);
  assert.deepEqual(got.audio, []);
  assert.equal(run([{ serverContent: { modelTurn: "last", turnComplete: true } }]).audio.length, 1);
});
