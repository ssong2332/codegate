// 난이도 무대의 그림(UX D-175 · D-178) — 확정 원본 `level.html`의 Stage를 그대로 옮겼다.
// 벽 · 문 · 말풍선은 한 장의 SVG를 상태 값으로 그리고, 사람은 첫 화면과 같은 3D 모형을 뽑은 그림(lv-*)을 그 위에 얹는다.
//   th 문이 열린 각도 · b0~2 말풍선 · w 가야 할 자리까지 걸어간 정도 · o 앞뒤로 밀리는 거리(그림 폭) · r 윗몸 기울기(도, 머리의 자리). 문은 원근을 계산해 돌린다(오른쪽 경첩 · 우리 쪽으로 열림)
import pull0 from "@/assets/drill/lv-pull0.webp";
import pull1 from "@/assets/drill/lv-pull1.webp";
import pull2 from "@/assets/drill/lv-pull2.webp";
import stop0 from "@/assets/drill/lv-stop0.webp";
import stop1 from "@/assets/drill/lv-stop1.webp";
import walk0 from "@/assets/drill/lv-walk0.webp";
import walk1 from "@/assets/drill/lv-walk1.webp";
import walk2 from "@/assets/drill/lv-walk2.webp";
import walk3 from "@/assets/drill/lv-walk3.webp";
import walk4 from "@/assets/drill/lv-walk4.webp";
import walk5 from "@/assets/drill/lv-walk5.webp";
import type { DifficultyLevel } from "@/lib/difficulty";

type Pt = [number, number];
type Ease = "out" | "heavy" | "settle" | "leave" | "sea" | "walk";
type StateKey = "th" | "b0" | "b1" | "b2" | "w" | "o" | "r";
/** 한 줄 = [시작(초), 길이, 값 이름, 도착값, 모양] — 시작 순간의 값에서 이어 간다. 고르다 바꿔도 끊기지 않는다 */
type Beat = [number, number, StateKey, number, Ease?];
type Fam = "walk" | "pull" | "stop";

const cl = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c: number[]) => `rgb(${c})`;
const calmed = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
const tab = (a: number[]) => (t: number) => {
  const p = cl(t) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(p));
  return a[i] + (a[i + 1] - a[i]) * (p - i);
};
// drill.css의 --heavy · --settle · --leave와 같은 곡선. 문은 heavy, 말풍선 · 몸짓은 settle
const ease: Record<Ease, (t: number) => number> = {
  out: (t) => 1 - (1 - t) ** 3,
  heavy: tab([0, 0.004, 0.012, 0.03, 0.06, 0.103, 0.171, 0.253, 0.34, 0.437, 0.546, 0.649, 0.73, 0.8, 0.861, 0.908, 0.941, 0.968, 0.985, 0.995, 1]),
  settle: tab([0, 0.08, 0.262, 0.475, 0.676, 0.84, 0.958, 1.033, 1.072, 1.083, 1.078, 1.063, 1.046, 1.029, 1.015, 1.004, 0.998, 0.994, 0.993, 0.993, 0.995, 0.996, 0.997, 0.999, 1]),
  leave: (t) => t * t,
  sea: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
  walk: (t) => 0.7 * t + 0.3 * (0.5 - Math.cos(Math.PI * t) / 2),
};

/** 문짝의 네 귀 — 경첩 x, 위 y0, 아래 y1, 폭 w, 각도. 카메라는 (cx,cy)에서 340 떨어져 있다 */
const leaf = (x: number, y0: number, y1: number, w: number, th: number, cx: number, cy: number): Pt[] => {
  const a = (th * Math.PI) / 180, X = x - w * Math.cos(a), s = 340 / (340 - w * Math.sin(a));
  const p = (px: number, py: number): Pt => [cx + (px - cx) * s, cy + (py - cy) * s];
  return [[x, y0], p(X, y0), p(X, y1), [x, y1]];
};
const door = (x: number, y0: number, y1: number, w: number, th: number, cx: number, cy: number, { light, frame, face, back }: Record<"light" | "frame" | "face" | "back", string>) => {
  const L = leaf(x, y0, y1, w, th, cx, cy), front = L[1][0] < x;
  const at = (u: number, v: number): Pt => {
    const T = [L[1][0] + (L[0][0] - L[1][0]) * u, L[1][1] + (L[0][1] - L[1][1]) * u], B = [L[2][0] + (L[3][0] - L[2][0]) * u, L[2][1] + (L[3][1] - L[2][1]) * u];
    return [T[0] + (B[0] - T[0]) * v, T[1] + (B[1] - T[1]) * v];
  };
  const fix = (p: Pt) => p.map((v) => v.toFixed(1)).join(","), r = w * 0.16, e1 = at(0.24, 0.11), wd = Math.abs(L[1][0] - x), c = front ? face : back;
  return {
    hole: `<rect x="${x - w}" y="${y0}" width="${w}" height="${y1 - y0}" rx="${r}" fill="${light}"/>`,
    rim: `<rect x="${x - w}" y="${y0}" width="${w}" height="${y1 - y0}" rx="${r}" fill="none" stroke="${frame}" stroke-width="${w * 0.07}"/>`,
    leaf: `<polygon points="${L.map(fix).join(" ")}" fill="${c}" stroke="${c}" stroke-width="${w * 0.09}" stroke-linejoin="round"/>${
      front
        ? wd > w * 0.3 ? `<path d="M${fix(at(0.36, 0.07))}L${fix(at(0.64, 0.07))}" stroke="${frame}" stroke-width="${w * 0.05}" stroke-linecap="round"/>` : ""
        : wd > w * 0.12 ? `<ellipse cx="${e1[0].toFixed(1)}" cy="${e1[1].toFixed(1)}" rx="${(wd * 0.12).toFixed(1)}" ry="${w * 0.1}" fill="${frame}"/>` : ""
    }`,
  };
};

// 사람 그림 — 모두 같은 틀(356×400, 발 사이 x .472 · 발바닥 y .975 · 키 .90)이라 겹쳐 두고 바꿔 끼운다. TIP = 뻗은 손끝의 x · LEAN = 그 장에서 발에서 본 머리의 기울기.
// 장은 기울기가 가장 가까운 것을 고르고 모자란 만큼만 돌린다 — 바꿔 끼우는 순간에도 머리가 제자리다.
// 사람은 늘 한 장만 보인다. 두 장을 투명도로 섞지 않고, 색(어둠 · 흰빛 · 문 앞의 역광)만 filter로 잇는다
const FIG: Record<string, string> = {
  walk0: walk0.src, walk1: walk1.src, walk2: walk2.src, walk3: walk3.src, walk4: walk4.src, walk5: walk5.src,
  pull0: pull0.src, pull1: pull1.src, pull2: pull2.src, stop0: stop0.src, stop1: stop1.src,
};
const TIP: Record<string, number> = { pull2: 0.806, stop0: 0.843, stop1: 0.862 };
const LEAN: Record<string, number> = { pull0: 3.5, pull1: -1.8, pull2: -6.3, stop0: 4.1, stop1: 10.4 };
const TH = { advanced: 13 };
/** 색 — 그림마다 원래 색이 다르다(walk 역광의 초록 · pull 흰빛 · stop 어둠). dim · back에 맞춰 원래 색에서 필요한 만큼만 옮긴다. 순서: 흑백 · 밝기 · 대비 · 세피아 · 색상 · 채도 */
const FX: Record<Fam, (number[] | 0)[]> = {
  walk: [[0.826, 4.12, 0.792, 0, 2.7, 0.114], [0.987, 3.021, 0.3, 0.088, 78.7, 3]],
  pull: [0, [0.418, 0.65, 1.248, 0.314, 84.5, 0.905]],
  stop: [[0.538, 1.365, 0.698, 0.803, 65, 0.062], 0],
};
const NIL = [0, 1, 1, 0, 0, 1];
const tone = (f: Fam, dim: number, back: number) => {
  const a = [(1 - dim) * (1 - back), dim * (1 - back)];
  const v = NIL.map((z, i) => z + FX[f].reduce<number>((q, p, j) => q + (p ? (p[i] - z) * a[j] : 0), 0));
  return a.every((x, j) => !FX[f][j] || x < 0.004)
    ? "none"
    : `grayscale(${v[0].toFixed(3)}) brightness(${v[1].toFixed(3)}) contrast(${v[2].toFixed(3)}) sepia(${v[3].toFixed(3)}) hue-rotate(${v[4].toFixed(1)}deg) saturate(${v[5].toFixed(3)})`;
};

// 무게가 셋 다 다르다 — 초급: 가볍다(문이 튕기듯 열리고 단숨에 뛰어나간다) · 중급: 옥신각신한다(무거운 문이 열리다 되밀리고, 가다 멈칫한다) · 고급: 매끄럽다(튀는 데가 없어 문이 닫히는 줄도 모른다)
// 멈춘 자세도 뜻이 다르다 — 초급: 걸어 나가는 걸음 · 중급: 손은 문으로 뻗었는데 윗몸이 뒤로 당겨진다 · 고급: 닫힌 문에 손을 대고 고개를 숙인다
// a = 다 걸어와 멈춘 때. 걷지 않아도 되면(이미 문 앞) 0.4초
const PLAY: Record<DifficultyLevel, (a: number) => Beat[]> = {
  beginner: () => [[0, 0.12, "b1", 0, "leave"], [0, 0.12, "b2", 0, "leave"], [0.06, 0.4, "b0", 1, "settle"], [0.16, 0.62, "th", 104, "settle"], [0, 0.4, "r", 4.2, "sea"]],
  intermediate: (a) => [
    [0, 0.12, "b1", 0, "leave"], [0, 0.12, "b2", 0, "leave"], [0, 0.38, "r", 3.8, "sea"], [0.06, 0.4, "b0", 1, "settle"], [0.2, 1, "th", 72, "heavy"],
    [a, 0.2, "r", 5.2], [a + 0.2, 0.28, "r", -1.5, "sea"], [a + 0.2, 0.34, "o", 0.03, "sea"], [a + 0.62, 0.4, "b1", 1, "settle"], [a + 0.65, 0.5, "r", -6.8, "settle"],
    [a + 0.65, 0.5, "o", -0.05, "settle"], [a + 0.7, 0.5, "th", 55, "settle"], [a + 1.26, 0.34, "r", 0.3, "sea"], [a + 1.3, 0.34, "o", 0.03, "sea"], [a + 1.8, 0.4, "b2", 1, "settle"],
    [a + 1.83, 0.6, "r", -6.3, "settle"], [a + 1.83, 0.6, "o", 0, "settle"], [a + 1.88, 0.62, "th", 44, "settle"],
  ],
  advanced: (a) => [
    [0, 0.3, "b0", 0, "sea"], [0, 0.3, "b1", 0, "sea"], [0, 0.3, "b2", 0, "sea"], [0, 0.4, "r", 4.1, "sea"], [0.1, 1.7, "th", 13, "heavy"], [0.55, 0.9, "b0", 1, "sea"],
    [1.35, 0.9, "b1", 1, "sea"], [2.3, 0.9, "b2", 1, "sea"], [Math.max(2.4, a + 0.5), 0.8, "r", 10.4, "sea"],
  ],
};
const REST: Record<DifficultyLevel, Fam> = { beginner: "walk", intermediate: "pull", advanced: "stop" };

/**
 * 무대 하나. `box` 안에는 빈 `<svg>`가 있어야 한다. `btn` = 다시 보기(다 끝난 뒤에만 켠다).
 * @param before 이것이 끝나기 전에는 첫 걸음을 떼지 않는다(앞 화면에서 날아오는 첫마디가 가리고 있는 동안).
 */
export function mountStage(box: HTMLElement, btn: HTMLButtonElement, before: Promise<unknown>) {
  const svg = box.querySelector("svg")!;
  let W = 350, H = 200, kind: DifficultyLevel = "intermediate", raf = 0, x0 = 0, X = 0, steps = 0, fam: Fam = "stop", now = "stop0", al = 1, run = 0;
  const S: Record<StateKey, number> = { th: 0, b0: 0, b1: 0, b2: 0, w: 1, o: 0, r: 4.1 };
  const IMG: Record<string, HTMLImageElement> = {}, fig = document.createElement("div"), sh = document.createElement("i"), man = document.createElement("div");
  fig.className = "fig";
  fig.setAttribute("aria-hidden", "true");
  fig.append(sh, man);
  for (const [k, src] of Object.entries(FIG)) {
    IMG[k] = Object.assign(new Image(), { alt: "", src });
    man.append(IMG[k]);
  }
  box.append(fig);
  const ready = Promise.all([before, Promise.race([Promise.all(Object.values(IMG).map((i) => i.decode().catch(() => {}))), new Promise((f) => setTimeout(f, 600))])]);
  /** 문의 크기와 자리 — 열린 문짝의 위 끝이 그림 밖으로 나가지 않는 높이까지만 */
  const G = () => {
    const fl = H - Math.min(30, H * 0.17), dh = Math.min(fl - Math.max(9, H * 0.143), Math.max(150, H * 0.62)), dw = dh * 0.58;
    return { fl, dh, dw, dx: W - Math.max(34, dw * (W > 450 ? 1.1 : 0.85)), u: dh / 12.9 };
  };
  const pose = () => {
    const d = (n: string) => Math.abs(S.r - LEAN[n]) - (n === now ? 0.5 : 0);
    return Object.keys(LEAN).filter((n) => n.startsWith(fam)).sort((a, b) => d(a) - d(b))[0];
  };
  /** 갈 자리(goal)와 거기까지의 발걸음 — 초급: 문 안 · 중급: 손끝이 문틀에 조금 못 미침 · 고급: 손끝이 닫힌 문면에 닿음. deep = 문 안으로 들어간 정도, far = 걸은 거리(들어가며 작아지는 몫 포함) */
  const path = () => {
    const { fl, dh, dw, dx, u } = G(), w = ((10.6 * u) / 0.9) * 0.89, near = dx - dw - w * (0.12 + TIP.pull2 - 0.472), shut = leaf(dx, fl - dh, fl, dw, TH.advanced, W * 0.5, H * 0.5)[1][0];
    const goal = { beginner: dx - dw * 0.55, intermediate: near, advanced: shut + w * (0.045 - TIP.stop1 + 0.472) }[kind], cyc = 0.65 * 10.6 * u;
    const deep = (x: number) => {
      const q = cl((x - dx + dw) / (dw * 0.45));
      return q * q * (3 - 2 * q);
    };
    return { goal, deep, cyc, from: near - cyc, end: kind === "beginner" ? 3 : 1, far: (x: number) => Math.max(0, x - x0) + 0.35 * 10.6 * u * (deep(x) - deep(x0)) };
  };
  function draw() {
    const { fl, dh, dw, dx, u } = G(), y0 = fl - dh, l = Math.sin((cl(S.th / 104) * Math.PI) / 2), room = mix([19, 36, 27], [0, 104, 63], l * 0.92);
    const d = door(dx, y0, fl, dw, S.th, W * 0.5, H * 0.5, { light: "#FBFFFC", frame: rgb(mix([72, 100, 86], [206, 240, 220], l)), face: rgb(mix([9, 20, 14], [7, 44, 27], l)), back: rgb(mix([42, 66, 54], [22, 84, 56], l)) });
    const h = (10.6 * u) / 0.9, w = h * 0.89, fy = fl + Math.min(15, (H - fl) * 0.55), P = path(), hold = fam === "stop" && kind === "advanced" ? pose() : ""; // hold — 고개를 숙이는 동안 손끝을 문면에 붙잡아 둔다
    X = x0 + (P.goal - x0) * S.w + S.o * w + (hold ? w * (TIP.stop1 - TIP[hold]) - Math.sin(((S.r - LEAN[hold]) * Math.PI) / 180) * h * 0.5 : 0);
    const s = P.deep(X), k = 1 - 0.2 * s, y = fy - (fy - fl + 1) * s;
    // 말풍선 — 왼쪽 위에서 사람의 등 쪽으로 한 칸씩 따라 내려온다
    const bub = (i: number, o: number) => {
      if (o <= 0.01) return "";
      const bw = Math.min(cl(W * 0.22, 56, 122), H * 0.42, Math.max((dx - dw - 6.9 * u - 13) / 1.72, (fy - 10.6 * u - 16) / 1.29)) * (kind === "beginner" ? 1.18 : 1), bh = bw * 0.46;
      const cx = 13 + bw / 2 + i * bw * 0.36, cy = 9 + bh / 2 + i * bh * 0.9, yl = kind === "beginner" ? 1 : kind === "intermediate" ? 0.5 : 0, p = "#9DB8AA";
      const bar = (x: number, y: number, w: number, c: string, h = 6) => `<rect x="${x * bw}" y="${y * bh - h / 2}" width="${w * bw}" height="${h}" rx="${h / 2}" fill="${c}"/>`;
      const words = [
        [bar(0.12, 0.34, 0.3, p), yl === 1 ? `<rect x="${0.47 * bw}" y="${0.2 * bh}" width="${0.42 * bw}" height="${0.3 * bh}" rx="3" fill="#FFD21F"/>` : bar(0.47, 0.34, 0.4, p), bar(0.12, 0.68, 0.52, p)],
        [bar(0.12, 0.34, 0.44, p), bar(0.61, 0.34, 0.26, p), bar(0.12, 0.68, 0.24, p), bar(0.41, 0.68, 0.38, yl ? "#FFD21F" : p)],
        [bar(0.12, 0.34, 0.22, p), bar(0.39, 0.34, 0.46, p), bar(0.12, 0.68, 0.6, p)],
      ][i].join("");
      return `<g opacity="${cl(o * 1.4)}" transform="translate(${cx} ${cy}) scale(${(0.72 + 0.28 * o).toFixed(3)}) translate(${-bw / 2} ${-bh / 2})"><path d="M8 0H${bw - 9}a9 9 0 0 1 9 9V${bh - 9}a9 9 0 0 1-9 9H9L0 ${bh + 7}V8A8 8 0 0 1 8 0Z" fill="${kind === "advanced" ? "#24392E" : "#0C1B13"}" stroke="#FFFFFF2e"/>${words}</g>`;
    };
    const beam = `<polygon points="${dx - dw},${fl} ${dx},${fl} ${dx - dw * 0.1},${H} ${dx - dw - W * 0.62 * l},${H}" fill="url(#lv-bm)" opacity="${(l * 0.95).toFixed(2)}"/>`;
    const slit = S.th < 20 ? `<rect x="${dx - dw - 1}" y="${y0 + 4}" width="2.500" height="${dh - 8}" fill="#EFFFF6" opacity="${cl(S.th / 7)}"/>` : "";
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><linearGradient id="lv-bm" x1="1" x2="0"><stop stop-color="#E9FFF2" stop-opacity=".85"/><stop offset="1" stop-color="#7FE0AC" stop-opacity="0"/></linearGradient><radialGradient id="lv-gl"><stop stop-color="#D8FFE8" stop-opacity=".55"/><stop offset="1" stop-color="#7FE0AC" stop-opacity="0"/></radialGradient><linearGradient id="lv-tp" x2="0" y2="1"><stop stop-color="#13241B"/><stop offset="1" stop-color="#13241B" stop-opacity="0"/></linearGradient></defs>
  <rect width="${W}" height="${fl}" fill="${rgb(room)}"/><rect y="${fl}" width="${W}" height="${H - fl}" fill="${rgb(mix([13, 26, 19], [0, 80, 48], l))}"/>
  <ellipse cx="${dx - dw / 2}" cy="${fl - dh / 2}" rx="${dw * (1.1 + l)}" ry="${dh * (0.62 + l * 0.3)}" fill="url(#lv-gl)" opacity="${(l * 0.9).toFixed(2)}"/><rect width="${W}" height="${H * 0.4}" fill="url(#lv-tp)"/>${beam}
  ${bub(0, S.b0)}${bub(1, S.b1)}${bub(2, S.b2)}${d.hole}${d.rim}${slit}${d.leaf}`;
    // 사람 — 걷는 장은 나아간 거리가 정한다(여섯 장 = 키의 .65배). 그림자는 발밑에만
    now = fam === "walk" ? "walk" + ((((P.end - steps + Math.floor(steps * cl(P.far(X) / (P.far(P.goal) || 1)) + 0.5)) % 6) + 6) % 6) : pose();
    const dim = 1 - cl((l - 0.2) / 0.4), back = fam === "walk" ? cl((X - dx + dw * 1.42) / (dw * 0.5)) * cl(l * 1.6 - 0.3) : 0;
    for (const n in IMG) IMG[n].style.visibility = n === now ? "visible" : "hidden";
    IMG[now].style.transform = `rotate(${(S.r - (LEAN[now] ?? 4.2)).toFixed(2)}deg)`;
    IMG[now].style.filter = tone(fam, dim, back);
    fig.style.opacity = String(al);
    fig.style.clipPath = s > 0.4 ? `inset(0 ${(W - dx).toFixed(1)}px 0 0)` : "none"; // 문 안에 들어가면 경첩 쪽 문틀에 가린다
    man.style.cssText = `width:${w}px;height:${h}px;transform:translate(${(X - 0.472 * w).toFixed(2)}px,${(y - 0.975 * h).toFixed(2)}px) scale(${k.toFixed(4)})`;
    sh.style.cssText = `width:${w * 0.74}px;height:${h * 0.085}px;opacity:${(0.5 + 0.4 * l) * (1 - 0.45 * s)};transform:translate(${(X - 0.41 * w).toFixed(2)}px,${(y - 0.055 * h).toFixed(2)}px) scale(${k.toFixed(4)})`;
  }
  /** first = 처음 들어온 순간(걸어 들어온다) */
  function play(k: DifficultyLevel, first = false) {
    const away = kind === "beginner" && !first && path().deep(X) > 0.05, id = ++run, rest = REST[k];
    cancelAnimationFrame(raf);
    btn.classList.remove("on");
    btn.disabled = true;
    if (!away) kind = k; // 나가는 동안은 앞 단계의 자리에 그대로 있어야 한다
    let tl: { t: number; d: number; n: StateKey; to: number; e: Ease; from?: number; end?: boolean }[] = [], t1 = 0, t0: number | null = null, last = 0, gone = !away, walk: Pt | null = null;
    // 자리를 잡고 걸음 수를 센다 — 걷는 그림과 서 있는 그림은 가장 비슷한 장(walk1 · walk4)에서만 바꾼다
    const set = (x: number, t: number) => {
      x0 = x;
      S.w = 0;
      S.o = 0;
      const P = path(), n = P.far(P.goal) / (P.cyc / 6), far = P.goal - x0 > P.cyc * 0.3, ok = [...Array(40).keys()].filter((i) => i > 1 && [1, 4].includes((((P.end - i) % 6) + 6) % 6));
      steps = far ? ok.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)) : 0;
      const at = fam === "walk" ? 0.08 : 0.42, len = far ? steps * 0.118 : 0.4;
      walk = far ? [t + at, len] : null;
      const beats: Beat[] = [...PLAY[k](far ? at + len : 0.4), far ? [at, len, "w", 1, "walk"] : [0, 0.4, "w", 1, "sea"]];
      tl = beats.map(([a, d, n, to, e = "out"]) => ({ t: t + a, d, n, to, e }));
    };
    if (first) {
      fam = "walk";
      S.r = 4.2;
      set(path().from, 0.3);
    } else if (away) t1 = 0.16;
    else set(X, 0);
    const done = () => {
      for (const q of [...tl].sort((a, b) => a.t - b.t)) S[q.n] = q.to;
      fam = rest;
      al = 1;
      draw();
    };
    if (calmed()) {
      kind = k;
      if (away) set(path().from, 0);
      return done();
    }
    const step = (a: number) => {
      t0 ??= a;
      const t = (a - t0) / 1000, dt = Math.min(0.05, t - last);
      last = t;
      // 문 안으로 나간 사람을 다시 부를 때 — 안에서 사라졌다가 왼쪽에서 걸어 들어온다(거꾸로 미끄러지지 않게)
      if (!gone) {
        al = 1 - cl(t / 0.15);
        if (t >= t1) {
          gone = true;
          kind = k;
          S.r = 4.2;
          set(path().from, t1);
        }
      } else {
        al = Math.min(1, al + dt * 6);
        for (const q of tl) {
          if (t < q.t) continue;
          q.from ??= S[q.n];
          if (!q.end) {
            const v = cl((t - q.t) / q.d);
            S[q.n] = q.from + (q.to - q.from) * ease[q.e](v);
            q.end = v >= 1;
          }
        }
        if (walk) {
          if (t >= walk[0]) fam = "walk";
          if (t >= walk[0] + walk[1]) {
            fam = rest;
            walk = null;
          }
        } else if (rest !== "walk" && t > 0.36) fam = rest;
      }
      draw();
      if (!gone || t < Math.max(...tl.map((q) => q.t + q.d)) + 0.3) raf = requestAnimationFrame(step);
      else {
        done();
        btn.disabled = false;
        btn.classList.add("on");
      }
    };
    if (first) draw();
    void ready.then(() => {
      if (id === run) raf = requestAnimationFrame(step);
    });
  }
  const fit = () => {
    W = box.clientWidth;
    H = box.clientHeight;
    if (!btn.disabled || calmed()) S.w = 1;
    draw();
  };
  const watch = new ResizeObserver(fit);
  watch.observe(box);
  fit();
  return {
    play,
    stop() {
      run++;
      cancelAnimationFrame(raf);
      watch.disconnect();
      fig.remove();
    },
  };
}

/** 칸 안의 작은 문 — 그 단계만큼 열려 있다. 고르거나 커서를 올리면 그만큼 닫혔다 열린다. 돌려주는 함수가 멈춘다. */
export function drawLevelDoor(g: SVGSVGElement, level: DifficultyLevel, on: boolean, swing: boolean): () => void {
  const A = { beginner: 104, intermediate: 60, advanced: 40 }[level];
  const pic = (th: number) => {
    const d = door(50, 8, 72, 37, th, 30, 40, on ? { light: "#BFF0D3", frame: "#fff", face: "#004A2B", back: "#004A2B" } : { light: "#BDE6CD", frame: "#00784A", face: "#00784A", back: "#00623B" });
    g.innerHTML = d.hole + d.rim + d.leaf;
  };
  pic(A);
  if (!swing || calmed()) return () => {};
  let raf = 0, t0: number | undefined;
  const step = (now: number) => {
    t0 ??= now;
    const q = cl((now - t0) / 520);
    pic(A * ease.settle(q));
    if (q < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
