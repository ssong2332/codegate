// 문을 지나는 박자(UX D-178) — 시각마다 시점 · 문짝 · 빛 · 글이 어디 있는지. `doorScene.ts`가 이 값을 장(frame)으로 뽑아 움직인다.
// 길이 단위 = 원근 P(벽에서 눈까지). z 0 = 문 앞에 섬 · 1 = 문턱(벽이 눈을 지난다) · DEPTH = 저쪽 화면 앞.
// 한 장면의 모든 것이 이 시계 하나를 쓴다. ⛔ playbackRate로 빠르게 하거나 거꾸로 돌리지 않는다 — 길이가 다른 애니메이션을 음수 배속으로 play()하면
// 브라우저가 저마다의 끝으로 되감아(auto-rewind), 시점은 아직 문 안인데 문짝만 먼저 닫혀 코앞에 크게 보인다.

export const DEPTH = 1.6;
const BACK_STEP = 0.04; // 문이 열리는 동안 살짝 물러선다

/** ms. leaf · cam = 문짝과 시점이 움직이는 [처음, 끝]. */
export type Pace = { D: number; leaf: readonly [number, number]; cam: readonly [number, number]; back?: true };
export const ENTER: Pace = { D: 1600, leaf: [0, 780], cam: [340, 1580] };
/** 지나 본 문 — 짧지만 같은 박자(연다 → 들어간다). */
export const AGAIN: Pace = { D: 1150, leaf: [0, 560], cam: [210, 1140] };
/** 나온다: 저쪽 화면에서 물러나 문 앞에 선 뒤 문이 닫힌다. */
export const LEAVE: Pace = { D: 960, leaf: [440, 950], cam: [0, 820], back: true };

const bezier = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
  let a = 0, b = 1;
  for (let i = 0; i < 22; i++) {
    const u = (a + b) / 2;
    if (3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3 < x) a = u;
    else b = u;
  }
  return 3 * (1 - a) ** 2 * a * y1 + 3 * (1 - a) * a * a * y2 + a ** 3;
};
const heavy = bezier(0.5, 0, 0.44, 1); // drill.css --heavy와 1% 안에서 같다: 버티다 밀리고, 닫힘장치에 걸리듯 멈춘다
const go = bezier(0.6, 0.04, 0.3, 1); // 천천히 떠나 문턱 앞에서 가장 빠르고 길게 가라앉는다
const retreat = bezier(0.4, 0, 0.25, 1); // 바로 물러나기 시작해 문 앞에서 천천히 선다
const smooth = (x: number) => {
  const s = Math.min(1, Math.max(0, x));
  return s * s * (3 - 2 * s);
};
const part = (t: number, [a, b]: readonly [number, number]) => (t - a) / (b - a);

/** z에 있을 때 벽(문짝 · 글)이 원래 크기의 몇 배로 보이나. 문턱을 넘으면 뒤로 가 보이지 않는다. */
export const wallScale = (z: number) => (z < 1 ? 1 / (1 - z) : Infinity);

/** z에 있을 때 저쪽 화면이 원래 크기의 몇 배로 보이나. */
export const roomScale = (z: number) => 1 / (1 + DEPTH - z);

/** @param from 누른 순간 이미 열려 있던 각도(들여다보던 문). */
export function poseAt(p: Pace, t: number, from = 0) {
  const s = part(t, p.cam);
  const z = p.back ? DEPTH * (1 - retreat(s)) : s < 0 ? -BACK_STEP * smooth(t / p.cam[0]) : -BACK_STEP + (DEPTH + BACK_STEP) * go(s);
  // 닫힌 문은 걸쇠가 풀리며 먼저 7° 벌어진다 — 빛이 새고, 그다음 무게를 밀고 열린다
  const ajar = from + Math.max(0, 7 - from) * smooth(t / 110);
  const swing = heavy(part(t, p.leaf)), turn = p.back ? 124 * (1 - swing) : ajar + (124 - ajar) * swing;
  const words = 1 - smooth((z - 0.1) / 0.23);
  return {
    z,
    turn,
    /** 문 앞으로 옮겨 선 정도 — 문턱에 닿기 전에 끝난다 */
    x: smooth(z / 0.45),
    /** 문 안의 바닥판 · 저쪽 방의 어둠(1 = 그대로, 0 = 걷힘) */
    floor: 1 - smooth((z - 1) / 0.5),
    dim: 1 - smooth((z - 0.35) / 1.15),
    /** 나올 때 이쪽 벽의 글과 옆 문 — 1.5배보다 크게 보이는 동안에는 없다 */
    words,
    /** 나올 때 문에서 새는 빛 — 푯말이 아직 없는 동안에는 바닥의 빛만 덩그러니 크게 보여 낮춘다 */
    leak: smooth(turn / 70) * (0.25 + 0.75 * words),
  };
}

/** 시점이 z에 닿는 시각(ms) — 1이면 문턱. */
export function timeAt(p: Pace, z: number): number {
  let t = 0;
  while (t < p.D && (p.back ? poseAt(p, t).z > z : poseAt(p, t).z < z)) t += 2;
  return t;
}
