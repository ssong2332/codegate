// 음성 파형 그리기(UX D-178) — 확정 원본 `record.html`의 flow · minute. 표본은 0.03초마다 [위, 아래] 크기(0~1)다.
// ⛔ 표본이 없는 자리는 납작한 줄로 남는다 — 듣고 있는 척하지 않는다(음량을 못 재는 기기 · 화면이 가려진 동안).
import { MAX_RECORDING_SECONDS } from "@/lib/recording";

export type Peak = readonly [up: number, down: number];
export const DT = 0.03;
const PX = 3, INK = "#0B2A1C", LATER = "#8FA79A", EMPTY = "#A9BDB1", NONE: Peak = [0, 0];

function pen(canvas: HTMLCanvasElement | null): [CanvasRenderingContext2D, number, number] | null {
  const g = canvas?.getContext("2d");
  if (!canvas || !g) return null;
  const { width, height } = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * d) || canvas.height !== Math.round(height * d)) {
    canvas.width = Math.round(width * d);
    canvas.height = Math.round(height * d);
  }
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, width, height);
  return [g, width, height];
}

/** 흐르는 파형 — t초의 소리가 화살 자리에 있고 지난 소리는 왼쪽으로. end = 녹음이 끝난 시각, loop = 끝없이. */
export function flow(canvas: HTMLCanvasElement | null, peaks: readonly Peak[], t: number, { end = t, loop = false, head = 0.9 } = {}): void {
  const p = pen(canvas);
  if (!p) return;
  const [g, w, h] = p, m = h / 2, x0 = loop ? w : Math.round(w * head), n = t / DT, k0 = Math.floor(n), A = m - 2;
  const bar = (x: number, [u, d]: Peak) => g.fillRect(x, m - Math.max(1, u * A), 2, Math.max(1, u * A) + Math.max(1, d * A));
  g.fillStyle = INK;
  for (let j = 0; ; j++) {
    const k = k0 - j, x = x0 - (n - k) * PX;
    if (x < -PX || (!loop && k < 0)) break;
    bar(x, peaks[loop ? ((k % peaks.length) + peaks.length) % peaks.length : k] ?? NONE);
  }
  if (loop) return;
  g.fillStyle = LATER;
  for (let k = k0 + 1; ; k++) {
    const x = x0 + (k - n) * PX;
    if (x > w) break;
    if (k * DT < end) bar(x, peaks[k] ?? NONE);
    else if (k % 3 === 0) g.fillRect(x, m - 1, 2, 2);
  }
  for (let k = -1; k0 <= w / PX; k--) {
    const x = x0 + (k - n) * PX;
    if (x < 0) break;
    if (k % 3 === 0 && x < x0) g.fillRect(x, m - 1, 2, 2);
  }
  g.fillStyle = INK;
  g.fillRect(x0 + 1, 2, 3, h - 4);
}

/** 1분 한 줄 — t초까지 찼다. at = 다시 듣는 자리(없으면 null). */
export function minute(canvas: HTMLCanvasElement | null, peaks: readonly Peak[], t: number, at: number | null = null): void {
  const p = pen(canvas);
  if (!p) return;
  const [g, w, h] = p, m = h / 2;
  for (let x = 0; x < w - 1; x += 3) {
    const a = (x / w) * MAX_RECORDING_SECONDS, b = ((x + 3) / w) * MAX_RECORDING_SECONDS;
    if (a >= t) {
      g.fillStyle = EMPTY;
      if (x % 6 === 0) g.fillRect(x, m - 1, 2, 2);
      continue;
    }
    let u = 0, d = 0;
    for (let k = Math.floor(a / DT); k < b / DT; k++) {
      u = Math.max(u, peaks[k]?.[0] ?? 0);
      d = Math.max(d, peaks[k]?.[1] ?? 0);
    }
    g.fillStyle = at !== null && a >= at ? LATER : INK;
    g.fillRect(x, m - Math.max(1, u * m), 2, Math.max(1, u * m) + Math.max(1, d * m));
  }
}

/** 마이크의 작은 값(말소리 봉우리 0.05~0.4)을 눈에 보이는 높이로. */
export const shown = (v: number) => Math.min(1, 1.25 * Math.max(0, v) ** 0.65);

/** 올린 파일(`prepareUploadedVoice`가 만든 16kHz 모노 16bit WAV)의 파형. */
export async function wavPeaks(wav: Blob): Promise<Peak[]> {
  const pcm = new Int16Array(await wav.slice(44).arrayBuffer()), step = Math.round(16_000 * DT), out: Peak[] = [];
  for (let i = 0; i < pcm.length; i += step) {
    let up = 0, down = 0;
    for (const v of pcm.subarray(i, i + step)) {
      up = Math.max(up, v);
      down = Math.max(down, -v);
    }
    out.push([shown(up / 32768), shown(down / 32768)]);
  }
  return out;
}

// 목소리를 만드는 동안 흐르는 장식 파형 — 확정 원본의 흉내 음량(문장마다 [시작, 끝, 크기]). 내 녹음이 아니다.
const SPOKEN = [[0.6, 5.9, 0.62], [6.85, 11.95, 0.6], [12.9, 16.57, 1], [17.52, 21.6, 0.42], [22.55, 24.99, 0.92], [25.94, 29.61, 0.5], [30.56, 33.41, 0.86], [34.36, 36.61, 1], [37.56, 43.67, 0.66], [44.62, 46.86, 0.5], [47.81, 53.32, 0.58]];
export function sampleWave(): Peak[] {
  const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const noise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
  const level = (t: number) => {
    const p = SPOKEN.find(([a, b]) => t >= a && t <= b);
    return p ? p[2] * Math.min(1, (t - p[0]) / 0.12, (p[1] - t) / 0.25) * (0.12 + 0.88 * noise(t * 4.9 + 3) ** 0.8) : 0.015;
  };
  return Array.from({ length: Math.floor(MAX_RECORDING_SECONDS / DT) }, (_, k): Peak => {
    const v = level(k * DT);
    return [Math.min(1, v * (0.5 + 0.7 * hash(k))), Math.min(1, v * (0.5 + 0.7 * hash(k + 0.5)))];
  });
}
