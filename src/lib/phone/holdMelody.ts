// 창구로 넘기는 동안의 대기 음악 — "엘리제를 위하여"(베토벤 · 저작권 만료)를 오르골 음색으로 합성한다(음원 파일 0).
// 2026-12-30 사용자가 샘플을 듣고 골랐다. ⚠️ 이 파일은 잎 모듈이다(import 0) — node:test에서 직접 시험한다.

export const HOLD_MELODY_SAMPLE_RATE = 16_000;
/** 16분음표 48개 = 한 바퀴. */
const STEP_SEC = 0.2;
export const HOLD_MELODY_LOOP_SEC = 48 * STEP_SEC;
/** 가장 큰 순간의 크기(판단값) — 멜로디는 음이 금방 잦아들어 종전 신호음(0.08)과 같은 값이면 훨씬 작게 들린다. */
export const HOLD_MELODY_PEAK = 0.2;

// [미디 음 번호, 16분음표 자리]
const MELODY: ReadonlyArray<readonly [number, number]> = [
  [76, 0], [75, 1], [76, 2], [75, 3], [76, 4], [71, 5], [74, 6], [72, 7], [69, 8], [60, 11], [64, 12], [69, 13], [71, 14],
  [64, 17], [68, 18], [71, 19], [72, 20], [64, 23], [76, 24], [75, 25], [76, 26], [75, 27], [76, 28], [71, 29], [74, 30], [72, 31],
  [69, 32], [60, 35], [64, 36], [69, 37], [71, 38], [64, 41], [72, 42], [71, 43], [69, 44],
];
const BASS: ReadonlyArray<readonly [number, number]> = [
  [57, 8], [64, 9], [69, 10], [52, 14], [64, 15], [68, 16], [57, 20], [64, 21], [69, 22],
  [57, 32], [64, 33], [69, 34], [52, 38], [64, 39], [68, 40], [57, 44], [64, 45], [69, 46],
];

/** 한 바퀴 소리. 끝 음의 여운은 처음으로 이어 붙여 되풀이할 때 끊기지 않는다. */
export function renderHoldMelody(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(HOLD_MELODY_LOOP_SEC * HOLD_MELODY_SAMPLE_RATE));
  const pluck = (note: number, step: number, lenSec: number, level: number) => {
    const w = 2 * Math.PI * 440 * 2 ** ((note - 69) / 12);
    const start = Math.round(step * STEP_SEC * HOLD_MELODY_SAMPLE_RATE);
    for (let i = 0; i < lenSec * HOLD_MELODY_SAMPLE_RATE; i += 1) {
      const t = i / HOLD_MELODY_SAMPLE_RATE;
      const envelope = Math.min(1, t / 0.006) * Math.exp(-3.6 * t) * Math.min(1, (lenSec - t) / 0.05);
      out[(start + i) % out.length] +=
        level * envelope * (Math.sin(w * t) + 0.35 * Math.sin(2 * w * t) * Math.exp(-4 * t) + 0.12 * Math.sin(3 * w * t) * Math.exp(-7 * t));
    }
  };
  for (const [note, step] of MELODY) pluck(note, step, 1.2, 1);
  for (const [note, step] of BASS) pluck(note, step, 1, 0.45);
  const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  return out.map((v) => (v / peak) * HOLD_MELODY_PEAK);
}

let rendered: Float32Array<ArrayBuffer> | null = null;

/** 대기 음악을 되풀이해 튼다. 돌려준 함수를 부르면 멈춘다(여러 번 불러도 된다). */
export function startHoldMelody(ctx: AudioContext | null | undefined): () => void {
  if (!ctx || ctx.state === "closed") return () => {};
  rendered ??= renderHoldMelody();
  const buffer = ctx.createBuffer(1, rendered.length, HOLD_MELODY_SAMPLE_RATE);
  buffer.copyToChannel(rendered, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(ctx.destination);
  source.start();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      source.stop();
      source.disconnect();
    } catch {
      // 이미 닫힌 컨텍스트 — 소리는 이미 없다.
    }
  };
}
