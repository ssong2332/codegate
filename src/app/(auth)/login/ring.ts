// 로그인 → 다음 화면(UX D-180) — 전화가 울린다 → 고개를 돌려 본다 → 그 화면 속으로 들어간다(1.9초 · 누르면 바로 넘어간다).
//
// `RouteGuard`가 로그인 즉시 로그인 화면을 떼므로, 떼어지는 순간의 화면을 덮개(`holdScreen`)에 복제하고 장면은 덮개 안에서 돈다.
// 이동은 늦추지 않는다 — 다음 화면은 덮개 뒤에서 확인하고 그려진다. 덮개의 상한(5초)은 screenHold가 지킨다.
// ⛔ 전화 속에 비추는 화면은 **이미 그려진 동의 화면의 복제**뿐이다. 동의를 마친 사람은 동의 화면을 거치지 않으므로 흰빛으로 끝난다(거짓 예고 0).
//
// 그림은 블렌더 카메라로 찍었다. 같은 카메라 값으로 벽 · 바닥 · 전화 면을 매 순간 다시 투영하므로 평평한 그림이 진짜 방처럼 돈다.
import { LOGIN_DONE } from "@/lib/design/designCopy";
import { snd, sndStop } from "@/lib/drill/snd";
import { holdScreen } from "@/lib/motion/screenHold";

type Mat = number[];
type Pose = { b: number; a: number; d: number; z: number; c: [number, number] };

const F = 665, PX = 500, PY = 329, RAD = Math.PI / 180, CTR = [0, -0.076, 1.255], END = 1900;
const REST = { b: 30.57, a: 42, d: 3.0476, z: 1.5 };

const mul = (A: Mat, B: Mat): Mat => A.map((_, i) => { const r = Math.floor(i / 3), c = i % 3; return A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]; });
const inv = ([a, b, c, d, e, f, g, h, i]: Mat): Mat => {
  const A = e * i - f * h, B = f * g - d * i, D = d * h - e * g, k = a * A + b * B + c * D;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, D, b * g - a * h, a * e - b * d].map((v) => v / k);
};
const css = (m: Mat) => {
  const k = 1 / m[8];
  return `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].map((v, i) => (i === 10 ? 1 : +(v * k).toPrecision(9))).join(",")})`;
};
/** 카메라: 전화 가운데에서 본 방향 b · 거리 d · 고개 a · 눈높이 z, 그리고 전화 가운데가 놓일 자리 c(없으면 찍은 그대로). */
function cam(p: Omit<Pose, "c"> & { c?: Pose["c"] }) {
  const b = p.b * RAD, a = p.a * RAD, x = -Math.sin(b) * p.d, y = CTR[1] - Math.cos(b) * p.d, s = Math.sin(a), k = Math.cos(a);
  let ox = PX, oy = PY;
  if (p.c) {
    const w = -s * x + k * (CTR[1] - y);
    ox = p.c[0] - (F * (-k * x - s * (CTR[1] - y))) / w;
    oy = p.c[1] + (F * (CTR[2] - p.z)) / w;
  }
  // face = 벽과 나란한 면(X,Z) · floor = 바닥(X,Y)
  const face = (y0: number): Mat => { const w = -s * x + k * (y0 - y); return [ox * s + F * k, 0, ox * w + F * (-k * x - s * (y0 - y)), oy * s, -F, oy * w + F * p.z, s, 0, w]; };
  const w0 = -s * x - k * y;
  return { wall: face(0), phone: face(CTR[1]), floor: [ox * s + F * k, ox * k - F * s, ox * w0 + F * (-k * x + s * y), oy * s, oy * k, oy * w0 + F * p.z, s, k, w0] };
}
const R0 = cam(REST), I0 = { wall: inv(R0.wall), phone: inv(R0.phone), floor: inv(R0.floor) };
const at = (m: Mat, x: number, y: number): [number, number] => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };
const C0 = at(R0.phone, CTR[0], CTR[2]);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const out = (t: number) => 1 - (1 - t) ** 4;
const io = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (2 - 2 * t) ** 4 / 2);
const between = (p: Pose, q: Pose, t: number): Pose => ({ b: mix(p.b, q.b, t), a: mix(p.a, q.a, t), z: mix(p.z, q.z, t), d: p.d * (q.d / p.d) ** t, c: [mix(p.c[0], q.c[0], t), mix(p.c[1], q.c[1], t)] });

/** 로그인 화면이 떼어지기 직전에 부른다(`LoginPage`의 layout 정리 함수). 다음 화면의 `Drill`이 붙고 장면이 끝나면 덮개가 걷힌다. */
export function playLoginRing(): void {
  let done = () => {};
  const until = new Promise<void>((resolve) => (done = resolve));
  const hold = holdScreen({ until });
  const root = hold?.querySelector<HTMLElement>(".s-login");
  const world = root?.querySelector<HTMLElement>(".world");
  const top = root?.querySelector<HTMLElement>(".top");
  if (!hold || !root || !world || !top) return done();
  // 켜진 그림이 준비될 때까지(길어야 0.7초) 로그인 화면이 그대로 서 있는다.
  void Promise.race([Promise.all([...world.querySelectorAll("img")].map((i) => i.decode())).catch(() => {}), new Promise((r) => setTimeout(r, 700))]).then(() => {
    if (hold.isConnected) enter(hold, root, world, top, done);
    else done();
  });

  const go = root.querySelector(".go");
  if (go) go.innerHTML = `<span>${LOGIN_DONE}</span>`;
}

function enter(hold: HTMLElement, root: HTMLElement, world: HTMLElement, top: HTMLElement, done: () => void): void {
  // 방을 화면 맨 앞으로 옮긴다. 자리는 그대로
  const w = world.getBoundingClientRect(), t = top.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, u = w.width / 1000;
  const box = [t.top, vw - t.right, vh - t.bottom, t.left];
  const here = (x: number, y: number): [number, number] => [(x - w.left) / u, (y - w.top) / u];
  const rest: Pose = { ...REST, c: C0 };
  const look: Pose = { b: 13, a: 17, z: 1.3, d: (F * u) / Math.min((t.height * 0.8) / 2.51, (t.width * 0.8) / 1.39), c: here(t.left + t.width / 2, t.top + t.height * 0.49) };
  const inside: Pose = { b: 0, a: 0, z: 1.255, d: (F * u) / (Math.max(vw / 1.232, vh / 2.352) * 1.09), c: here(vw / 2, vh / 2) };
  const fly = document.createElement("div");
  fly.className = "fly";
  world.style.cssText = `--u:${u}px;left:${w.left}px;top:${w.top}px;bottom:auto`;
  fly.append(world);
  root.append(fly);

  const part = (c: string) => world.querySelector<HTMLElement>(c)!;
  const wall = part(".wl"), floor = part(".fl"), phone = part(".ph"), screen = part(".scr"), lights = [...world.querySelectorAll<HTMLElement>(".pl img+img")];
  let next: HTMLElement | null = null;
  let seen = 0;
  /** 동의 화면이 덮개 뒤에 실제로 그려졌으면 그 머리를 복제해 전화 속에 놓는다. */
  const findNext = (time: number) => {
    const page = next ? null : document.querySelector<HTMLElement>(".page-enter .s-consent");
    if (!page) return;
    next = document.createElement("div");
    next.className = "next";
    next.style.width = `${page.offsetWidth}px`;
    next.style.height = `${vh}px`;
    next.append(page.cloneNode(true));
    world.append(next);
    seen = time;
  };
  const K = (M: Mat): Mat => [M[0], M[1], M[2] * u, M[3], M[4], M[5] * u, M[6] / u, M[7] / u, M[8]];
  const toPage = mul(inv(K(cam(inside).phone)), [1, 0, -w.left, 0, 1, -w.top, 0, 0, 1]);

  const pose = (p: Pose, buzz: { t: number; g: number } | null, lit: number, white: number, cover: number, page: number) => {
    const m = cam(p), J: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (buzz) {
      const r = 0.0045 * buzz.g * Math.sin(buzz.t * 0.071);
      J[1] = -r;
      J[3] = r;
      J[2] = 0.008 * buzz.g * Math.sin(buzz.t * 0.113) + r * 1.255;
      J[5] = 0.005 * buzz.g * Math.sin(buzz.t * 0.097 + 1);
    }
    wall.style.transform = css(K(mul(m.wall, I0.wall)));
    floor.style.transform = css(K(mul(m.floor, I0.floor)));
    const ph = mul(m.phone, J), M = mul(ph, [1 / 300, 0, -0.616, 0, -1 / 300, 2.431, 0, 0, 1]);
    phone.style.transform = css(K(mul(ph, I0.phone)));
    screen.style.transform = css([M[0] * u, M[1] * u, M[2] * u, M[3] * u, M[4] * u, M[5] * u, M[6], M[7], M[8]]);
    screen.style.visibility = lit > 0 ? "visible" : "hidden";
    screen.style.opacity = String(lit);
    screen.style.background = `linear-gradient(${["#E9F6EF", "#C9E3D5"].map((c) => `color-mix(in srgb,#fff ${white * 100}%,${c})`)})`;
    for (const e of screen.children) (e as HTMLElement).style.opacity = String(1 - white);
    for (const e of lights) e.style.opacity = String(lit);
    if (next) {
      next.style.visibility = page ? "visible" : "hidden";
      next.style.opacity = String(page);
      if (page) next.style.transform = css(mul(K(m.phone), toPage));
    }
    fly.style.clipPath = `inset(${box.map((v) => `${v * (1 - cover)}px`).join(" ")})`;
  };
  // 켜짐 0~130 · 진동 두 번(40~340 · 470~900, 두 번째가 조금 길고 약하다) · 돌아봄 110~820 · 들어감 1180~1900
  const frame = (time: number) => {
    const e = io(span(time, 1180, END));
    const g = time < 405 ? Math.min(1, span(time, 40, 90), span(340 - time, 0, 90)) : 0.8 * Math.min(1, span(time, 470, 530), span(900 - time, 0, 220));
    const from = Math.max(1530, seen);
    pose(e ? between(look, inside, e) : between(rest, look, out(span(time, 110, 820))), time < 900 ? { t: time, g } : null, span(time, 0, 130) ** 0.6, span(time, 1340, 1530), io(span(time, 1140, 1540)), next ? span(time, from, from + 220) : 0);
  };

  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    removeEventListener("keydown", leave);
    sndStop();
    done();
  };
  hold.onclick = leave;
  addEventListener("keydown", leave);

  snd("ring");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // 움직임 줄이기 — 화면만 켜지고 넘어간다
    pose(rest, null, 1, 0, 0, 0);
    window.setTimeout(leave, 900);
    return;
  }
  snd("pass", { at: 1180 });
  frame(0);
  let t0 = 0;
  // 첫 프레임부터 잰다 — Google 창이 아직 앞에 있어 화면이 멈춰 있으면 돌아왔을 때 시작한다.
  requestAnimationFrame(function step(now) {
    t0 ||= now;
    if (left || !hold.isConnected) return leave();
    const time = now - t0;
    if (time >= 1180) findNext(time);
    frame(time);
    // 다 들어갈 때까지 동의 화면이 안 그려졌으면 흰빛에서 끝난다 — 그 뒤는 덮개가 다음 화면을 기다린다.
    if (time < Math.max(END, next ? seen + 220 : 0)) requestAnimationFrame(step);
    else leave();
  });
}
