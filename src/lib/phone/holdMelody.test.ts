import assert from "node:assert/strict";
import { test } from "node:test";

import { HOLD_MELODY_LOOP_SEC, HOLD_MELODY_PEAK, HOLD_MELODY_SAMPLE_RATE, renderHoldMelody, startHoldMelody } from "./holdMelody.ts";

test("한 바퀴 — 길이 · 최대 크기가 맞고, 이음매에서 튀지 않고, 종전 신호음보다 작지 않다", () => {
  const wave = renderHoldMelody();
  assert.equal(wave.length, Math.round(HOLD_MELODY_LOOP_SEC * HOLD_MELODY_SAMPLE_RATE));
  const peak = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(Math.abs(peak - HOLD_MELODY_PEAK) < 1e-6);
  assert.ok(Math.abs(wave[0] - wave[wave.length - 1]) < 0.02, "되풀이 이음매");
  const rms = Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length);
  const oldBeepRms = (0.08 / Math.SQRT2) * Math.sqrt(250 / 1500);
  assert.ok(rms > oldBeepRms && rms < oldBeepRms * 4, `rms ${rms} · 종전 ${oldBeepRms}`);
});

test("튼 것은 되풀이하고 한 번만 멈춘다 · 컨텍스트가 없거나 닫혔으면 아무 일도 없다", () => {
  let stops = 0;
  const source = { buffer: null as unknown, loop: false, connect() {}, disconnect() {}, start() {}, stop: () => (stops += 1) };
  const ctx = { state: "running", destination: {}, createBuffer: () => ({ copyToChannel() {} }), createBufferSource: () => source };
  const stop = startHoldMelody(ctx as unknown as AudioContext);
  assert.equal(source.loop, true);
  stop();
  stop();
  assert.equal(stops, 1);
  startHoldMelody(null)();
  startHoldMelody({ state: "closed" } as AudioContext)();
});
