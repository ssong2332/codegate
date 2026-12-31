// 창구로 넘기는 동안의 대기 음악 — 저작권이 끝난 클래식을 오르골 음색으로 합성한다(음원 파일 0). 창구마다 곡이 다르다(`holdMelodyFor`).
// 2026-12-30 ~ 31 사용자가 샘플을 듣고 정했다. ⚠️ 이 파일은 잎 모듈이다(import 0) — node:test에서 직접 시험한다.

export type HoldMelodyId = "elise" | "canon" | "minuet";
/** [미디 음 번호, 시작 자리, 울리는 초, 크기]. */
type Note = readonly [note: number, step: number, lenSec: number, level: number];
type Score = { stepSec: number; steps: number; notes: readonly Note[] };

export const HOLD_MELODY_SAMPLE_RATE = 16_000;
/** 가장 큰 순간의 크기(판단값) — 멜로디는 음이 금방 잦아들어 종전 신호음(0.08)과 같은 값이면 훨씬 작게 들린다. */
export const HOLD_MELODY_PEAK = 0.2;

// [미디 음 번호, 16분음표 자리]
const ELISE_MELODY: ReadonlyArray<readonly [number, number]> = [
  [76, 0], [75, 1], [76, 2], [75, 3], [76, 4], [71, 5], [74, 6], [72, 7], [69, 8], [60, 11], [64, 12], [69, 13], [71, 14],
  [64, 17], [68, 18], [71, 19], [72, 20], [64, 23], [76, 24], [75, 25], [76, 26], [75, 27], [76, 28], [71, 29], [74, 30], [72, 31],
  [69, 32], [60, 35], [64, 36], [69, 37], [71, 38], [64, 41], [72, 42], [71, 43], [69, 44],
];
const ELISE_BASS: ReadonlyArray<readonly [number, number]> = [
  [57, 8], [64, 9], [69, 10], [52, 14], [64, 15], [68, 16], [57, 20], [64, 21], [69, 22],
  [57, 32], [64, 33], [69, 34], [52, 38], [64, 39], [68, 40], [57, 44], [64, 45], [69, 46],
];

/** [음, 길이]를 차례로 잇는다. */
function inOrder(line: ReadonlyArray<readonly [number, number]>): Note[] {
  let step = 0;
  return line.map(([note, length]) => {
    const placed: Note = [note, step, Math.max(1.2, length * 0.3), 1];
    step += length;
    return placed;
  });
}

const CANON_BASS = [62, 69, 71, 66, 67, 62, 67, 69];
const CANON_MELODY = [78, 76, 74, 73, 71, 69, 71, 73, 74, 73, 71, 69, 67, 66, 67, 64];
const MINUET_BASS = [55, 59, 60, 59, 57, 55, 62, 62];
const MINUET_MELODY: ReadonlyArray<readonly [number, number]> = [
  [74, 2], [67, 1], [69, 1], [71, 1], [72, 1], [74, 2], [67, 2], [67, 2], [76, 2], [72, 1], [74, 1], [76, 1], [78, 1], [79, 2], [67, 2], [67, 2],
  [72, 2], [74, 1], [72, 1], [71, 1], [69, 1], [71, 2], [72, 1], [71, 1], [69, 1], [67, 1], [66, 2], [67, 1], [69, 1], [71, 1], [67, 1], [69, 6],
];

export const HOLD_MELODIES: Readonly<Record<HoldMelodyId, Score>> = {
  /** 베토벤 "엘리제를 위하여" */
  elise: {
    stepSec: 0.2,
    steps: 48,
    notes: [...ELISE_MELODY.map(([n, s]): Note => [n, s, 1.2, 1]), ...ELISE_BASS.map(([n, s]): Note => [n, s, 1, 0.45])],
  },
  /** 파헬벨 "캐논" */
  canon: {
    stepSec: 0.36,
    steps: 32,
    notes: [
      ...CANON_MELODY.map((n, i): Note => [n, i * 2, 1.4, 1]),
      ...[...CANON_BASS, ...CANON_BASS].flatMap((n, i): Note[] => [[n, i * 2, 1.2, 0.45], [n + 7, i * 2 + 1, 1, 0.3]]),
    ],
  },
  /** 페촐트 "미뉴에트 G장조" */
  minuet: {
    stepSec: 0.26,
    steps: 48,
    notes: [...inOrder(MINUET_MELODY), ...MINUET_BASS.flatMap((n, i): Note[] => [[n, i * 6, 1.6, 0.5], [n + 7, i * 6 + 2, 1, 0.25]])],
  },
};

const BY_SCENARIO: Readonly<Record<string, HoldMelodyId>> = {
  "institutional-impersonation": "canon",
  "loan-refinance-scam": "canon",
  "tax-refund-scam": "canon",
  "courier-customs-scam": "minuet",
  "card-delivery-call": "minuet",
};

/** 이 시나리오의 창구 대기 음악. 표에 없으면(은행 · 카드사) 엘리제. */
export function holdMelodyFor(scenarioId: string | null | undefined): HoldMelodyId {
  return BY_SCENARIO[scenarioId ?? ""] ?? "elise";
}

/** 한 바퀴 소리. 끝 음의 여운은 처음으로 이어 붙여 되풀이할 때 끊기지 않는다. */
export function renderHoldMelody(id: HoldMelodyId): Float32Array<ArrayBuffer> {
  const { stepSec, steps, notes } = HOLD_MELODIES[id];
  const out = new Float32Array(Math.round(steps * stepSec * HOLD_MELODY_SAMPLE_RATE));
  for (const [note, step, lenSec, level] of notes) {
    const w = 2 * Math.PI * 440 * 2 ** ((note - 69) / 12);
    const start = Math.round(step * stepSec * HOLD_MELODY_SAMPLE_RATE);
    const decay = 3.6 / Math.max(1, lenSec / 1.2);
    for (let i = 0; i < lenSec * HOLD_MELODY_SAMPLE_RATE; i += 1) {
      const t = i / HOLD_MELODY_SAMPLE_RATE;
      const envelope = Math.min(1, t / 0.006) * Math.exp(-decay * t) * Math.min(1, (lenSec - t) / 0.05);
      out[(start + i) % out.length] +=
        level * envelope * (Math.sin(w * t) + 0.35 * Math.sin(2 * w * t) * Math.exp(-4 * t) + 0.12 * Math.sin(3 * w * t) * Math.exp(-7 * t));
    }
  }
  const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  return out.map((v) => (v / peak) * HOLD_MELODY_PEAK);
}

const rendered = new Map<HoldMelodyId, Float32Array<ArrayBuffer>>();

/** 대기 음악을 되풀이해 튼다. 돌려준 함수를 부르면 멈춘다(여러 번 불러도 된다). */
export function startHoldMelody(ctx: AudioContext | null | undefined, id: HoldMelodyId): () => void {
  if (!ctx || ctx.state === "closed") return () => {};
  const wave = rendered.get(id) ?? renderHoldMelody(id);
  rendered.set(id, wave);
  const buffer = ctx.createBuffer(1, wave.length, HOLD_MELODY_SAMPLE_RATE);
  buffer.copyToChannel(wave, 0);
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
