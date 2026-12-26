// 유형 화면의 움직임(UX D-178) — 확정 원본 `type.html`의 스크립트를 그대로 옮겼다.
// 벽(z 0) · 문짝 · 방바닥(.run) · 스쳐 가는 물건(.o) · 다음 화면(z -T)을 한 공간에 세우고 .cam만 민다.
// ⛔ React가 그린 화면(.cam>.scr)은 옮기거나 떼지 않는다 — 스크립트가 만든 방만 앞에 끼웠다가 걷는다.
import obj0 from "@/assets/drill/obj0.webp";
import obj1 from "@/assets/drill/obj1.webp";
import obj2 from "@/assets/drill/obj2.webp";
import obj3 from "@/assets/drill/obj3.webp";
import obj4 from "@/assets/drill/obj4.webp";
import obj5 from "@/assets/drill/obj5.webp";
import obj6 from "@/assets/drill/obj6.webp";
import { AGAIN, DEPTH, ENTER, LEAVE, poseAt, roomScale, timeAt } from "@/lib/drill/doorPace";
import { snd, sndOpen, sndStop } from "@/lib/drill/snd";

export type DoorKey = "voice" | "messenger" | "self" | "send" | "clone" | "generic";

const OBJ_SRC = [obj0, obj1, obj2, obj3, obj4, obj5, obj6].map((x) => x.src);
// 스쳐 가는 물건: [그림, 키(w 배), 깊이(T 배), 왼쪽 -1 · 오른쪽 1, 위로]
const OBJ: Record<DoorKey, [number, number, number, number, number?][]> = {
  voice: [[0, 1.5, 0.56, -1], [0, 1.5, 0.47, 1], [0, 1.5, 0.36, -1], [0, 1.5, 0.25, 1], [0, 1.5, 0.14, -1]],
  messenger: [[1, 1.05, 0.56, 1, 0.5], [2, 1.05, 0.5, -1, 0.1], [3, 0.9, 0.42, 1, -0.25], [1, 1.05, 0.34, -1, 0.45], [2, 1.05, 0.24, 1, 0.15], [3, 0.9, 0.14, -1, -0.1]],
  send: [[4, 1.55, 0.56, 1], [4, 1.55, 0.44, -1], [4, 1.55, 0.32, 1], [4, 1.55, 0.18, -1]],
  clone: [[5, 1.5, 0.55, -1], [5, 1.5, 0.48, 1], [5, 1.5, 0.3, -1], [5, 1.5, 0.22, 1]],
  generic: [[6, 1.35, 0.55, -1], [6, 1.35, 0.48, 1], [6, 1.35, 0.3, -1], [6, 1.35, 0.22, 1]],
  self: [[0, 1.5, 0.54, 1], [0, 1.5, 0.42, -1], [0, 1.5, 0.3, 1], [0, 1.5, 0.17, -1]],
};
const AR = [0.6486, 1.1316, 1.1316, 1.1316, 0.5455, 0.7826, 0.6538]; // 물건 그림의 폭/높이
const FOOT = [0.0991, 0.1316, 0.1316, 0.1316, 0.0909, 0.087, 0.1058]; // 바닥선(아래에서)

type Eye = { x: number; y: number };
type Room = {
  win: HTMLElement | null; far: HTMLElement; nx: HTMLElement; d: HTMLElement; sy: number;
  w: number; P: number; r: number; dx: number; dy: number; cx: number;
  run: HTMLElement; O: [HTMLElement, string, string][]; dm: HTMLElement | null; eye?: Eye; off?: number;
};

const seen = new Set<string>(); // 지나 본 문 — 두 번째부터는 조금 짧게(이 탭에서만)

const all = <T extends HTMLElement = HTMLElement>(root: Element, s: string) => [...root.querySelectorAll<T>(s)];
const div = (cls: string) => Object.assign(document.createElement("div"), { className: cls });
const cssVar = (e: Element, name: string) => getComputedStyle(e).getPropertyValue(name);
const off = (e: HTMLElement, top: HTMLElement): [number, number] => {
  let x = 0, y = 0;
  for (let n: HTMLElement | null = e; n && n !== top; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return [x, y];
};
const turned = (d: HTMLElement) => {
  const m = new DOMMatrix(getComputedStyle(d.querySelector(".leaf")!).transform);
  return (Math.abs(Math.atan2(-m.m13, m.m11)) * 180) / Math.PI;
};

// 휴대폰에서 큰 판(벽 · 바닥 · 번지는 빛)은 작은 캔버스를 늘려 쓴다 — 판의 크기와 상관없이 캔버스만큼만 메모리를 쓴다.
const canvas = (w: number, h: number, cls: string): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h, className: cls });
  return [c, c.getContext("2d")!];
};
const shade = (g: CanvasRenderingContext2D, paint: CanvasGradient, from: string, to: string) => {
  paint.addColorStop(0, from);
  paint.addColorStop(1, to);
  g.fillStyle = paint;
};
/** 가운데(50% y)에서 번지는 빛. floor가 있으면 그 바닥 위에. 반지름은 판의 폭 · 높이에 대한 비율이다. */
function soft(cls: string, w: number, h: number, light: string, rx: number, ry: number, y: number, floor?: [string, string]) {
  const [c, g] = canvas(w, h, cls);
  if (floor) {
    shade(g, g.createLinearGradient(0, 0, 0, h), ...floor);
    g.fillRect(0, 0, w, h);
  }
  shade(g, g.createRadialGradient(0, 0, 0, 0, 0, 1), light, light + (light.length > 4 ? "00" : "0"));
  g.translate(w / 2, y * h);
  g.scale(rx * w, ry * h);
  g.fillRect(-9, -9, 18, 18);
  return c;
}
/** type.css .bg와 같은 벽과 바닥. hole = 뚫을 문 자리. */
function wall(s: HTMLElement, W: number, H: number, fl: number, hole: string) {
  const [c, g] = canvas(W, H, "");
  g.fillStyle = cssVar(s, "--w0").trim();
  g.fill(new Path2D(`M0 0H${W}V${H}H0Z${hole}`), "evenodd");
  if (fl) {
    shade(g, g.createLinearGradient(0, fl, 0, fl + 190), cssVar(s, "--f0").trim(), cssVar(s, "--f1").trim());
    g.fillRect(0, fl, W, H - fl);
  }
  return c;
}

/** 화면에 앉힌 뒤 한 번에 맞춘다: 휴대폰 안의 글 → 높이 → 벽에 뚫을 문 자리와 바닥선. 바닥선 y를 돌려준다. */
export function holes(s: HTMLElement): number {
  const g = s.querySelector<HTMLElement>(".bg")!, pr = s.querySelector<HTMLElement>(".pair");
  // 화면의 높이는 svh로 잰다(.scr의 min-height) — innerHeight는 주소창이 접히면 커져서 구멍과 바닥선이 문짝에서 어긋난다
  const vh = parseFloat(getComputedStyle(s).minHeight) || innerHeight, m = +cssVar(s, "--m"), mx = innerWidth * m, my = vh * m;
  const flat = s.classList.contains("flat");
  let fl = 0, p = "";
  if (pr) {
    pr.style.removeProperty("--w");
    s.classList.remove("tight");
    const f = () => s.querySelector<HTMLElement>(".fr")!.offsetWidth;
    for (let i = 0; i < 3 && s.offsetHeight > vh + 1 && innerWidth < 900; i++)
      pr.style.setProperty("--w", Math.max(84, f() - (s.offsetHeight - vh) / 2.29 - 0.5) + "px");
    const room = s.querySelector<HTMLElement>(".leaf")!.offsetWidth * 0.77;
    if (all(s, ".no .full,.m-no .full").some((e) => e.offsetWidth > room) || all(s, ".m .full").some((e) => e.offsetHeight > 104)) s.classList.add("tight");
  }
  for (const f of all(s, ".fr")) {
    const [x0, y0] = off(f, s), w = f.offsetWidth, h = w * 2.16, x = x0 + mx, t = y0 + my + w * 0.065, r = w * 0.17;
    fl = y0 + f.offsetHeight;
    if (flat && !f.closest(".door.lift")) continue; // 닫힌 문 뒤에는 아무것도 없다
    p += `M${x + r} ${t}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  }
  const W = s.offsetWidth + 2 * mx, H = s.offsetHeight + 2 * my;
  // 휴대폰: 멈춘 화면은 CSS의 벽 그대로, 지나는 동안에는 캔버스에 그린 벽(clip-path는 벽만 한 가림판을 한 장 더 만든다)
  if (flat) g.replaceChildren(...(s.matches(".lift,.far>*") ? [wall(s, W, H, fl && fl + my, p)] : []));
  else if (p) g.style.clipPath = `path(evenodd,"M0 0H${W}V${H}H0Z${p}")`;
  g.style.setProperty("--fl", (fl ? fl + my : 9e3) + "px");
  return fl;
}

/**
 * @param app `.app` — 그 안에 React가 그린 `.cam>.scr`이 있다.
 * @param make 그 문 안의 화면(복제본)을 만든다.
 * @param enter 문을 눌렀다 — 고른 값을 저장할 때. @param arrive 문을 다 지났다 — 도착한 화면의 멈춘 모습을 받아 덮개로 덮고 이동한다.
 */
export function mountDoorScene(
  app: HTMLElement,
  { make: draw, enter, arrive }: { make: (k: DoorKey) => HTMLElement; enter: (k: DoorKey) => void; arrive: (still: HTMLElement) => void },
) {
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  // 휴대폰은 화소가 촘촘해 입체로 세운 판마다 그래픽 메모리를 크게 쓴다 — 모자라면 판의 조각이 빠진 채 보인다.
  // 그래서 멈춘 화면과 저쪽 방은 한 장으로 눕히고(.flat), 지나는 동안 그 문 하나만 세운다(.lift). 들여다보기도 하지 않는다.
  const phone = matchMedia("(pointer:coarse)").matches;
  const make = (k: DoorKey) => {
    const nx = draw(k);
    nx.classList.toggle("flat", phone);
    return nx;
  };
  const cam = app.querySelector<HTMLElement>(".cam")!, cur = cam.querySelector<HTMLElement>(":scope>.scr")!;
  const gone = new AbortController(), { signal } = gone;
  let busy: Animation[] | null = null, pk: Room | null = null, veil: HTMLElement | null = null, stopSkip = () => {}, finish = () => {}, wide = 0;

  const eye = () => (app.style.perspectiveOrigin = `50% ${scrollY + innerHeight / 2}px`);

  // 문 안의 방을 문 뒤에 세운다: 다음 화면(z -T) · 이어지는 바닥 · 스쳐 갈 물건. look = 문틈으로 들여다볼 때(물건이 문틈에 보이게 가운데로 모여 있다가, 들어가면 옆으로 비켜선다)
  function room(d: HTMLElement, nx: HTMLElement, sy: number, look = false): Room {
    const far = div(`far${look ? " look" : ""}`);
    far.inert = true;
    far.append(nx);
    const win = look ? div("win") : null;
    if (win) {
      win.inert = true;
      win.append(far);
      win.style.top = sy + "px";
      app.prepend(win);
    } else cam.prepend(far);
    const vw = app.clientWidth, vh = innerHeight, P = parseFloat(getComputedStyle(app).perspective), fc = holes(cur) - sy, fn = holes(nx) || vh * 1.03;
    const f = d.querySelector<HTMLElement>(".fr")!, [x, y] = off(f, cur), w = f.offsetWidth, cx = x + w / 2, cy = y - sy + w * 1.145, dx = vw / 2 - cx, dy = vh / 2 - cy;
    if (win) {
      const h = y - sy + w * 0.065;
      win.style.background = cssVar(nx, "--w0");
      win.style.clipPath = `path("M${x + w * 0.17} ${h}h${w * 0.66}a${w * 0.17} ${w * 0.17} 0 0 1 ${w * 0.17} ${w * 0.17}v${w * 1.82}a${w * 0.17} ${w * 0.17} 0 0 1 ${-w * 0.17} ${w * 0.17}h${-w * 0.66}a${w * 0.17} ${w * 0.17} 0 0 1 ${-w * 0.17} ${-w * 0.17}v${-w * 1.82}a${w * 0.17} ${w * 0.17} 0 0 1 ${w * 0.17} ${-w * 0.17}Z")`;
    }
    const T = P * DEPTH, r = d.classList.contains("r") ? -1 : 1, O: Room["O"] = [];
    nx.style.cssText = `left:${-dx}px;width:${vw}px;top:${-dy}px;transform:translateZ(${-T}px)`;
    // 방바닥 — 이쪽 바닥선에서 저쪽 바닥선까지. 문으로 들어온 빛이 가까운 데만 비춘다
    const fy = fn - dy - fc, L = Math.hypot(T, fy), W = vw * (phone ? 1.8 : 3);
    const lit = nx.classList.contains("list") ? "#fff" : cssVar(cur, cur.classList.contains("night") ? "--leak" : "--f1") || "#E9F0EB", f1 = cssVar(nx, "--f1"), f0 = cssVar(nx, "--f0") || "#fff";
    const run = phone ? soft("run", 64, 128, lit.trim(), (w * 1.1) / W, 0.42, 0, [f1.trim(), f0.trim()]) : div("run");
    run.style.cssText = `left:${cx - W / 2}px;top:${fc}px;width:${W}px;height:${L}px;transform:rotateX(${(-Math.atan2(T, fy) * 180) / Math.PI}deg);max-width:none`;
    if (!phone) run.style.background = `radial-gradient(${w * 1.1}px ${L * 0.42}px at 50% 0,${lit},#fff0),linear-gradient(${f1},${f0})`;
    far.append(run);
    for (const [n, hh, p, sd, up = 0] of OBJ[d.dataset.k as DoorKey]) {
      // X: 도착한 순간(시점이 T만큼 들어간 뒤) 화면 밖에 있는 자리
      const i = new Image(), H = hh * w, B = H * AR[n], X = Math.max(w * 1.02, vw / 7.1 + w * 0.42, (vw / 2) * (1 - 1.6 * (1 - p)) + B / 2 + 10), floats = n > 0 && n < 4;
      i.className = "o";
      i.alt = "";
      i.src = OBJ_SRC[n];
      const top = floats ? cy + up * w - H / 2 : fc + fy * p - H * (1 - FOOT[n]);
      i.style.cssText = `width:${B}px;left:${cx + sd * X - B / 2}px;top:${top}px;`;
      const s = 1 / (1 + 1.6 * p), tr = (q: number) => `translate3d(${q}px,0,${-T * p}px) scaleX(${sd > 0 ? -1 : 1})`, near = sd * Math.min(X, (w * (0.05 + 0.24 * s)) / s + B / 2);
      const from = tr(look ? near - sd * X : 0);
      i.style.transform = from;
      O.push([i, from, tr(0)]);
      if (nx.classList.contains("list")) i.style.filter = "brightness(.84) contrast(1.2)"; // 흰 방에서는 석고도 그늘져 보여야 읽힌다
      far.append(i);
    }
    const dm = nx.querySelector<HTMLElement>(".dim");
    if (dm) dm.style.opacity = String((nx.classList.contains("night") ? [0.72, 0.4] : nx.classList.contains("cool") ? [0.42, 0.2] : [0, 0.8])[+(look || (phone && !nx.classList.contains("list")))]); // 들여다보기가 없는 휴대폰은 처음부터 그 밝기로
    return { win, far, nx, d, sy, w, P, r, dx, dy, cx, run, O, dm };
  }

  // 들여다보기. 눈(원근의 중심)이 마우스를 따라 조금씩 움직인다 — 벽은 그대로인데 방 안의 가까운 것과 먼 것이 다르게 움직인다.
  // 눈은 문이 아직 닫혀 있을 때 그 문 앞에 가 있는다: 열면서 옮기면 다음 화면의 물건이 문틈을 쓸고 지나간다. 닫을 때도 다 닫힌 뒤에 돌아온다
  const shut = new Map<HTMLElement, Room>(); // 닫히는 중인 문과 그 방
  const look = { x: 0, y: 0 }; // 문짝을 보는 눈 · rm.eye = 그 방을 보는 눈
  let raf = 0;
  function lookTo(x: number, y: number, rm?: Room) {
    cancelAnimationFrame(raf);
    const go = (e: Eye) => {
      e.x += (x - e.x) * 0.14;
      e.y += (y - e.y) * 0.14;
      return Math.abs(x - e.x) + Math.abs(y - e.y) > 0.4;
    };
    const f = () => {
      let on = go(look);
      if (rm?.eye) on = go(rm.eye) || on;
      app.style.perspectiveOrigin = `${look.x}px ${look.y + scrollY}px`;
      if (rm?.eye && rm.win) rm.win.style.perspectiveOrigin = `${rm.eye.x}px ${rm.eye.y}px`;
      if (on) raf = requestAnimationFrame(f);
    };
    f();
  }
  function aim(d: HTMLElement, e?: PointerEvent) {
    if (!pk) return;
    const b = d.querySelector(".fr")!.getBoundingClientRect(), c = b.left + b.width / 2;
    const x = c - pk.r * b.width * 0.5 + (e ? Math.max(-1, Math.min(1, (e.clientX - c) / b.width / 1.4)) * b.width * 0.6 : 0);
    const y = b.top + b.height * 0.42 + (e ? (e.clientY - b.top - b.height / 2) * 0.5 : 0);
    if (!pk.eye) {
      pk.eye = { x, y };
      if (!shut.size) Object.assign(look, { x, y });
    }
    lookTo(x, y, pk);
  }
  function peek(d: HTMLElement, e?: PointerEvent) {
    if (busy || phone || calm.matches || pk?.d === d) return;
    unpeek();
    let rm = shut.get(d);
    if (rm) {
      clearTimeout(rm.off);
      shut.delete(d);
    } else rm = room(d, make(d.dataset.k as DoorKey), scrollY, true);
    pk = rm;
    d.classList.add("peek");
    aim(d, e);
  }
  const clear = () => {
    shut.forEach((rm) => {
      clearTimeout(rm.off);
      rm.win?.remove();
    });
    shut.clear();
  };
  function unpeek(now = false) {
    if (pk) {
      const rm = pk;
      pk = null;
      cancelAnimationFrame(raf);
      rm.d.classList.remove("peek");
      shut.set(rm.d, rm);
      rm.off = window.setTimeout(() => {
        rm.win?.remove();
        shut.delete(rm.d);
        if (!pk && !shut.size && !busy) lookTo(app.clientWidth / 2, innerHeight / 2);
      }, 360);
    }
    if (now) clear();
  }

  /** 멈춘 모습으로 되돌린다 — 스크립트가 끼운 방을 걷고 React의 화면만 남긴다. */
  function settle() {
    busy?.forEach((a) => a.cancel());
    busy = null;
    veil?.remove();
    veil = null;
    stopSkip();
    cancelAnimationFrame(raf);
    clear();
    pk?.win?.remove();
    pk?.d.classList.remove("peek");
    pk = null;
    for (const e of [...app.children, ...cam.children]) if (e !== cam && e !== cur) e.remove();
    app.classList.remove("fly");
    all(cur, "canvas").forEach((e) => e.remove());
    all(cam, ".lift").forEach((e) => e.classList.remove("lift"));
    cur.classList.toggle("flat", phone);
    cur.removeAttribute("inert");
    cur.style.top = "";
    app.style.background = cssVar(cur, "--w0");
    holes(cur);
    eye();
  }

  // 문 하나를 지난다. d = 그 문, nx = 문 안의 화면. back이면 그 화면에서 물러나 문 밖에 서고 문이 닫힌다. 박자는 doorPace.ts
  function fly(d: HTMLElement, nx: HTMLElement, back: boolean, done: () => void, still?: (() => HTMLElement) | null) {
    const sy = back ? 0 : scrollY, k = d.dataset.k as DoorKey, pace = back ? LEAVE : seen.has(k) ? AGAIN : ENTER, { D } = pace;
    seen.add(k);
    const end = () => {
      if (!busy) return;
      settle();
      done();
    };
    finish = end;
    wide = innerWidth;
    const eat = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const skip = (e: Event) => {
      eat(e);
      sndStop();
      end();
      if (e.type !== "pointerdown") return;
      // 건너뛴 그 손가락이 떨어지며 누름이 되어, 이제 드러난 문이나 단추를 누르지 않게
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, true), 400);
    };
    app.classList.add("fly");
    cur.setAttribute("inert", "");
    if (calm.matches) {
      if (back) cam.prepend(nx);
      else cam.append(nx);
      [cur, nx].forEach(holes);
      app.style.background = cssVar(nx, "--w0");
      const fade = (back ? cur : nx).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: "both" });
      busy = [fade];
      fade.onfinish = end;
      return;
    }
    if (phone) [cur, d].forEach((e) => e.classList.add("lift"));
    const ang = turned(d), lit0 = +getComputedStyle(d.querySelector(".leak.lit")!).opacity, glow0 = +getComputedStyle(d.querySelector(".glow")!).opacity;
    const was = pk?.nx === nx ? pk : null, eye0 = was?.eye ? `${was.eye.x}px ${was.eye.y}px` : "";
    clear();
    cancelAnimationFrame(raf);
    pk = null;
    d.classList.remove("peek");
    if (was) {
      cam.prepend(was.far);
      was.far.style.top = "0";
      was.win?.remove();
    }
    cur.style.top = -sy + "px";
    scrollTo(0, 0);
    const { w, P, r, dx, dy, run, O, dm } = was ?? room(d, nx, sy), A: Animation[] = [];
    app.style.background = cssVar(nx, "--w0");
    const a = (e: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => {
      const q = e.animate(kf, { fill: "both", ...o });
      q.pause();
      A.push(q);
    };
    const Q = (s: string) => d.querySelector(s)!, ms = (t: number) => (t * pace.leaf[1]) / 480; // 문이 열리는 동안의 작은 것들은 문의 속도에 맞춘다
    const N = Math.round(D / 20), pose = Array.from({ length: N + 1 }, (_, i) => poseAt(pace, (i * D) / N, ang));
    const play = (e: Element, f: (p: (typeof pose)[number]) => Keyframe) => a(e, pose.map(f), { duration: D });
    const center = `50% ${innerHeight / 2}px`;
    if (was) {
      a(app, [{ perspectiveOrigin: eye0 }, { perspectiveOrigin: center }], { duration: ms(420), easing: "ease-in-out" });
      O.forEach(([i, p, q]) => a(i, [{ transform: p }, { transform: q }], { duration: ms(380), easing: "cubic-bezier(.3,0,.2,1)" }));
      for (const e of all(nx, ".bar,.head,.sign,small,.low,.gate,.leaf,.glow"))
        a(e, [{ opacity: 0 }, { opacity: 1 }], e.className === "glow" ? { delay: ms(360), duration: 1 } : { delay: ms(120), duration: ms(240) });
    } else if (!back) O.forEach(([i]) => a(i, [{ opacity: 0 }, { opacity: 1 }], { delay: 60, duration: 160 }));
    app.style.perspectiveOrigin = center;

    play(cam, (p) => ({ transform: `translate3d(${dx * p.x}px,${dy * p.x}px,${p.z * P}px)` }));
    // 옆날과 겹치는 순간 문틀 뒤로 숨어 뒷면이 보이지 않는다. 다 닫히면 멈춘 모습(type.css)처럼 문틀 앞으로 한 번에 나온다 — 서서히 옮기면 비스듬한 문짝이 문틀 면에 잘려 보인다
    play(Q(".leaf"), (p) => ({ transform: `rotateY(${r * p.turn}deg)`, translate: `0 0 ${back && !p.turn ? 1.2 : 0}px`, easing: back && p.turn < 0.1 ? "step-end" : "linear" }));
    play(run, (p) => ({ opacity: p.floor })); // 저쪽 화면 앞에서는 녹아 그 방의 바닥과 단추가 드러난다
    if (dm) {
      const dark = +dm.style.opacity;
      if (dark) play(dm, (p) => ({ opacity: dark * p.dim }));
      dm.style.opacity = "";
    }
    const gz = `translateZ(${-w * 1.15}px) scale(1.5)`;
    a(Q(".glow"), [{ transform: gz, opacity: back ? 0 : glow0 }, { transform: gz, opacity: 0 }], { delay: ms(60), duration: ms(260), easing: "ease-out" });
    if (back) {
      // 떠난 화면의 진짜 모습(목록의 줄 · 스크롤한 자리)이 문 안의 복제본으로 이어지게 잠깐 겹쳐 녹인다. 저쪽 방과 똑같이 작아져 글자가 두 겹으로 보이지 않는다
      veil = still?.() ?? null;
      if (veil) {
        veil.style.transformOrigin = center;
        const n = Math.round((120 * N) / D);
        a(veil, pose.slice(0, n + 1).map((p, i) => ({ opacity: 1 - i / n, transform: `scale(${roomScale(p.z)})` })), { duration: (n * D) / N });
        A.at(-1)!.onfinish = () => veil?.remove(); // 다 녹은 판을 끝까지 들고 있지 않는다
      }
      play(Q(".leak.lit"), (p) => ({ opacity: p.leak }));
      const words = [...all(cur, ".bar,.head,.sign,small,.low,.last"), ...all(cur, ".door").flatMap((o) => (o === d ? [] : all(o, ".leaf>*")))];
      for (const e of words) play(e, (p) => ({ opacity: p.words }));
    } else {
      a(Q(".leak.lit"), [{ opacity: lit0 }, { opacity: 1 }], { duration: ms(260), easing: "ease-out" });
      const spill = phone ? soft("spill", 40, 24, cssVar(d, "--leak").trim(), 0.5, 0.5, 0.5) : Q(".spill");
      if (phone) d.querySelector(".fr")!.append(spill);
      a(spill, [{ opacity: 0 }, { opacity: 0.55, offset: 0.45 }, { opacity: 0 }], { delay: ms(50), duration: ms(420) });
      a(cur, [{ visibility: "visible" }, { visibility: "hidden" }], { delay: timeAt(pace, 0.985), duration: 1, easing: "step-end" }); // 벽이 시점 뒤로 완전히 넘어간 다음에만 지운다 — 바쁜 기기에서는 이 줄이 시점보다 조금 앞서 돈다
      // 뒤로 나올 때의 소리는 뒤로 단추를 누른 앞 화면(Drill)이 이미 냈다. pass는 시작하고 0.46초쯤이 가장 커서, 그 순간이 문턱에 오게 앞당긴다
      snd("door");
      snd("pass", { at: timeAt(pace, 1) - 460 });
    }
    busy = A;
    for (const q of A) q.play();
    addEventListener("pointerdown", skip, true);
    addEventListener("keydown", skip, true);
    stopSkip = () => {
      removeEventListener("pointerdown", skip, true);
      removeEventListener("keydown", skip, true);
      stopSkip = () => {};
    };
    Promise.all(A.map((q) => q.finished)).then(
      () => busy === A && end(),
      () => {},
    );
  }

  for (const d of all(cur, ".door")) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => d.addEventListener(type, f, { signal });
    const mouse = (e: PointerEvent) => e.pointerType === "mouse";
    on("click", () => {
      if (busy) return;
      const k = d.dataset.k as DoorKey, nx = pk?.d === d && pk.sy === scrollY ? pk.nx : make(k);
      enter(k);
      fly(d, nx, false, () => {
        nx.removeAttribute("style");
        arrive(nx);
      });
    });
    on("pointerenter", (e) => mouse(e) && peek(d, e));
    on("pointermove", (e) => mouse(e) && pk?.d === d && aim(d, e));
    on("pointerdown", () => peek(d));
    on("pointercancel", () => unpeek());
    on("pointerleave", (e) => mouse(e) && unpeek());
    on("focus", () => d.matches(":focus-visible") && peek(d));
    on("blur", () => unpeek());
  }
  addEventListener("resize", () => {
    // 장면 도중 높이가 바뀌면(주소창 · 나눈 화면) 벽의 구멍만 문짝에 다시 맞추고 계속한다. 폭이 바뀌면(돌림) 바로 끝낸다
    if (busy) return innerWidth === wide ? all(cam, ".scr").forEach(holes) : finish();
    unpeek(true);
    holes(cur);
    eye();
  }, { signal });
  addEventListener("scroll", () => {
    if (busy) return;
    unpeek(true);
    cancelAnimationFrame(raf);
    eye();
  }, { signal, passive: true });
  void document.fonts?.ready.then(() => {
    if (!signal.aborted && !busy) holes(cur);
  });
  settle();
  // 문 앞에 섰을 때 두 문 안의 물건을 미리 받는다(다음 화면의 그림은 React가 숨겨 그린 방이 받는다)
  const warm = window.setTimeout(() => {
    new Set(all(cur, ".door").flatMap((d) => OBJ[d.dataset.k as DoorKey].map(([n]) => OBJ_SRC[n]))).forEach((src) => (new Image().src = src));
    sndOpen();
  }, 60);

  return {
    /** 들어갔던 문으로 나온다. */
    back(k: DoorKey, still: (() => HTMLElement) | null, done: () => void) {
      const d = cur.querySelector<HTMLElement>(`[data-k="${k}"]`);
      if (d) fly(d, make(k), true, done, still);
      else done();
    },
    stop() {
      gone.abort();
      clearTimeout(warm);
      settle();
    },
  };
}
