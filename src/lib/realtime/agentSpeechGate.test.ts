import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeGateCloseDelayMs,
  resolveTurnInProgress,
  STALL_GRACE_MS,
  TAIL_GRACE_MS,
} from "./agentSpeechGate.ts";

// ── reviewer Critical(2026-07-25) 회귀 ──────────────────────────────────────
// 첫 구현은 turnComplete 처리 뒤에 markSpeaking()이 turnInProgress를 다시 true로 되살려,
// **정상적인 턴 종료마다 4초 대기**가 걸렸다. Gemini SDK가 turnComplete를 마지막 오디오 청크와
// 같은 메시지에 실어 보내기 때문이다(genai.d.ts:9213 "Can be set alongside `content`").
// 순수 함수 단위 테스트만으로는 호출 순서 결함을 못 잡았던 것이 이 공백의 교훈이라,
// 판단 자체를 규칙으로 끄집어내 여기서 고정한다.

test("turnComplete는 같은 메시지의 오디오보다 우선한다(정상 턴 종료에 4초가 걸리던 회귀)", () => {
  const next = resolveTurnInProgress({
    current: true,
    hasAudio: true, // 마지막 청크가 함께 실려 있다 — SDK의 정상 동작
    hasTurnComplete: true,
    hasInterrupted: false,
  });

  assert.equal(
    next,
    false,
    "마지막 오디오 청크가 함께 왔다고 턴을 다시 열면, 그 뒤 게이트 계산이 stallGrace(4초)를 " +
      "골라 정상 종료마다 마이크가 4초씩 막힌다(reviewer Critical).",
  );

  // 규칙이 실제로 대기 시간까지 바꾸는지 끝까지 확인 — 이게 사용자가 체감하는 값이다.
  assert.equal(
    computeGateCloseDelayMs({ remainingPlaybackMs: 0, turnInProgress: next }),
    TAIL_GRACE_MS,
  );
});

test("오디오만 있으면 턴이 진행 중이 된다", () => {
  assert.equal(
    resolveTurnInProgress({
      current: false,
      hasAudio: true,
      hasTurnComplete: false,
      hasInterrupted: false,
    }),
    true,
  );
});

test("끼어들기는 턴을 즉시 끝낸다(오디오가 함께 와도)", () => {
  assert.equal(
    resolveTurnInProgress({
      current: true,
      hasAudio: true,
      hasTurnComplete: false,
      hasInterrupted: true,
    }),
    false,
  );
});

test("아무 신호도 없는 메시지는 직전 상태를 유지한다(전사 조각만 오는 경우)", () => {
  const flags = { hasAudio: false, hasTurnComplete: false, hasInterrupted: false };
  assert.equal(resolveTurnInProgress({ current: true, ...flags }), true);
  assert.equal(resolveTurnInProgress({ current: false, ...flags }), false);
});

// 회귀 1(사용자 신고 2026-07-25 "말을 하다가 마는 현상") — 모델이 문장 중간에 잠깐 생성을 멈추면
// 예약 재생이 비는데, 이때 곧바로 마이크를 열면 방 소음이 VAD에 잡혀 모델이 자기 문장을 끊는다.
// 전사까지 함께 잘린 것이 "재생만 끊긴 게 아니라 생성이 중단됐다"는 근거였다.
test("턴 진행 중에는 재생이 비어도 stall 여유만큼 기다린다(문장 중간 생성 정지)", () => {
  const delay = computeGateCloseDelayMs({
    remainingPlaybackMs: 0,
    turnInProgress: true,
  });

  assert.equal(delay, STALL_GRACE_MS);
  // 수정 전 동작(잔여 + 250ms)이었다면 250이 나왔다 — 그 값이 나오면 회귀다.
  assert.ok(
    delay > TAIL_GRACE_MS,
    `턴이 진행 중인데 꼬리 여유(${TAIL_GRACE_MS}ms)만 주면 문장 중간 정지에서 마이크가 열려 ` +
      `모델이 자기 말을 끊는다(실측 회귀).`,
  );
});

// 회귀 2 — Gemini는 오디오를 실시간보다 빠르게 보낸다. turnComplete(생성 완료) 시점에도 아직
// 재생되지 않은 오디오가 남아 있을 수 있는데, 거기서 즉시 마이크를 열면 스피커 꼬리 소리가
// 되돌아가 다음 턴을 오염시킨다.
test("turnComplete 뒤에도 잔여 재생이 끝날 때까지 기다린다(꼬리 재생 보호)", () => {
  const delay = computeGateCloseDelayMs({
    remainingPlaybackMs: 3000,
    turnInProgress: false,
  });

  assert.equal(delay, 3000 + TAIL_GRACE_MS);
  assert.ok(
    delay >= 3000,
    "turnComplete에서 즉시 열면 아직 재생 중인 꼬리 오디오가 마이크로 되돌아간다.",
  );
});

test("턴이 끝나고 재생도 비면 꼬리 여유만 기다린다(정상 종료 경로)", () => {
  assert.equal(
    computeGateCloseDelayMs({ remainingPlaybackMs: 0, turnInProgress: false }),
    TAIL_GRACE_MS,
  );
});

// 서버가 turnComplete를 끝내 보내지 않아도 마이크가 영구히 닫히면 안 된다 — 사용자가 말을 못 하게
// 되는 건 원래 증상보다 나쁜 고장이다. 진행 중 턴에도 반드시 유한한 상한이 있어야 한다.
test("턴 진행 중이어도 대기 시간은 유한하다(turnComplete 누락 대비 안전장치)", () => {
  const delay = computeGateCloseDelayMs({
    remainingPlaybackMs: 0,
    turnInProgress: true,
  });

  assert.ok(Number.isFinite(delay), "무한 대기는 마이크를 영구히 닫아 사용자를 가둔다.");
  assert.ok(
    delay <= 10_000,
    `stall 상한이 ${delay}ms면 서버가 turnComplete를 빠뜨렸을 때 사용자가 너무 오래 갇힌다.`,
  );
});

test("음수 잔여 재생(시계 오차)은 0으로 눌러 과거 시각이 대기를 깎지 않게 한다", () => {
  assert.equal(
    computeGateCloseDelayMs({ remainingPlaybackMs: -5000, turnInProgress: false }),
    TAIL_GRACE_MS,
  );
});

test("여유값은 주입 가능하다(상수 조정이 테스트를 깨지 않게)", () => {
  assert.equal(
    computeGateCloseDelayMs({
      remainingPlaybackMs: 100,
      turnInProgress: true,
      stallGraceMs: 1000,
    }),
    1100,
  );
});

// ── 판정표 EG(2026-12-01 ElevenLabs · 스피커폰 · "말 안 했는데 사기범이 혼자 계속 말함") ──────────────
import { readFileSync } from "node:fs";
import { TTS_TAIL_GRACE_MS } from "./agentSpeechGate.ts";

test("[EG1] 출력 지연만큼 늦게 연다 · 음수는 0", () => {
  assert.equal(computeGateCloseDelayMs({ remainingPlaybackMs: 1000, turnInProgress: false, outputLatencyMs: 150 }), 1000 + 150 + TAIL_GRACE_MS);
  assert.equal(computeGateCloseDelayMs({ remainingPlaybackMs: 1000, turnInProgress: false, outputLatencyMs: -5 }), 1000 + TAIL_GRACE_MS);
  assert.equal(computeGateCloseDelayMs({ remainingPlaybackMs: 0, turnInProgress: true, outputLatencyMs: 100 }), 100 + STALL_GRACE_MS);
});

test("[EG2] 합성 목소리 꼬리 여유가 Live 음성보다 길다", () => {
  assert.ok(TTS_TAIL_GRACE_MS > TAIL_GRACE_MS);
});

const sessionSrc = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8")
  .replace(/\r\n/g, "\n")
  .split("\n")
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");

test("[EG1 · EG2 배선] 게이트 계산이 출력 지연과 합성 통화 꼬리 여유를 넘긴다", () => {
  const call = sessionSrc.slice(sessionSrc.indexOf("computeGateCloseDelayMs({"), sessionSrc.indexOf("speakingTimer = setTimeout("));
  assert.match(call, /outputLatencyMs:[\s\S]*outputLatency[\s\S]*baseLatency/);
  assert.match(call, /tailGraceMs: cloneTts \? TTS_TAIL_GRACE_MS : TAIL_GRACE_MS/);
});

test("[EG5 배선] 침묵 · 대기 넛지는 사기범 소리 재생 중이면 유휴로 보지 않는다", () => {
  for (const [from, to] of [
    ["const runSilenceNudgeCheck", "const injectContext"],
    ["const runStallNudgeCheck", "let previousScammerTurnText"],
  ]) {
    const start = sessionSrc.indexOf(from);
    const body = start < 0 ? "" : sessionSrc.slice(start, sessionSrc.indexOf(to, start));
    assert.ok(body.length > 0, from);
    assert.match(body, /modelIdle:[^,]*!clientTurnState\.toolPending &&\s*!agentSpeaking,/, from);
  }
});
