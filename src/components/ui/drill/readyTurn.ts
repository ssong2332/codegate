// 방에 선 전화의 돌기(UX D-178) — 확정 원본 `ready.html`의 스크립트를 그대로 옮겼다.
// 바닥에 서서 제자리에서 돈다. 0도 = iOS형 정면 · 90도 = 옆 · 180도 = One UI형 정면. 무거운 물건처럼 버티다 밀리고 천천히 멈춘다.
import ios from "@/assets/drill/ready-ios.webp";
import iosLamps from "@/assets/drill/ready-ios-lamps.webp";
import iosOn from "@/assets/drill/ready-ios-on.webp";
import i1 from "@/assets/drill/ready-ios-turn1.webp";
import i2 from "@/assets/drill/ready-ios-turn2.webp";
import i3 from "@/assets/drill/ready-ios-turn3.webp";
import i4 from "@/assets/drill/ready-ios-turn4.webp";
import i5 from "@/assets/drill/ready-ios-turn5.webp";
import i6 from "@/assets/drill/ready-ios-turn6.webp";
import i7 from "@/assets/drill/ready-ios-turn7.webp";
import i8 from "@/assets/drill/ready-ios-turn8.webp";
import i9 from "@/assets/drill/ready-ios-turn9.webp";
import ui from "@/assets/drill/ready-ui.webp";
import uiLamps from "@/assets/drill/ready-ui-lamps.webp";
import uiOn from "@/assets/drill/ready-ui-on.webp";
import u1 from "@/assets/drill/ready-ui-turn1.webp";
import u2 from "@/assets/drill/ready-ui-turn2.webp";
import u3 from "@/assets/drill/ready-ui-turn3.webp";
import u4 from "@/assets/drill/ready-ui-turn4.webp";
import u5 from "@/assets/drill/ready-ui-turn5.webp";
import u6 from "@/assets/drill/ready-ui-turn6.webp";
import u7 from "@/assets/drill/ready-ui-turn7.webp";
import u8 from "@/assets/drill/ready-ui-turn8.webp";
import u9 from "@/assets/drill/ready-ui-turn9.webp";
import u10 from "@/assets/drill/ready-ui-turn10.webp";

export type ReadySkin = "ios" | "samsung";
type Layer = "room" | "lamps" | "on";

export const READY_IMG: Record<ReadySkin, Record<Layer, string>> = {
  ios: { room: ios.src, lamps: iosLamps.src, on: iosOn.src },
  samsung: { room: ui.src, lamps: uiLamps.src, on: uiOn.src },
};
const TURN = [iosOn, i1, i2, i3, i4, i5, i6, i7, i8, i9, u10, u9, u8, u7, u6, u5, u4, u3, u2, u1, uiOn].map((x) => x.src);
// 장마다의 각도는 drill.css --heavy를 22등분한 값(장 간격 36ms). 도중에 다시 고르면 그 자리에서 되돈다
const DEG = [0, 1.9, 4.4, 8.8, 14.8, 23.8, 35.9, 49.9, 64.3, 80.5, 98.2, 115, 128.8, 140.6, 151.2, 159.7, 166.2, 171.2, 175.1, 177.6, 180];
const HV = [0, 0.002, 0.008, 0.017, 0.035, 0.06, 0.093, 0.141, 0.202, 0.271, 0.34, 0.416, 0.502, 0.589, 0.667, 0.73, 0.786, 0.838, 0.881, 0.915, 0.941, 0.963, 0.98, 0.989, 0.997, 1];
const heavy = (t: number) => {
  const x = Math.min(1, Math.max(0, t)) * 25, i = Math.min(24, Math.floor(x));
  return HV[i] + (HV[i + 1] - HV[i]) * (x - i);
};
const near = (d: number) => DEG.reduce((b, x, i) => (Math.abs(x - d) < Math.abs(DEG[b] - d) ? i : b), 0);

/** `room` 안에는 `data-layer` 그림들과 `.lock`(시계)이 있다. */
export function mountReadyTurn(room: HTMLElement, skin: ReadySkin) {
  const layers = [...room.querySelectorAll<HTMLImageElement>("[data-layer]")], face = room.querySelector<HTMLElement>(".lock")!;
  let frames: HTMLImageElement[] | null = null, deg = skin === "ios" ? 0 : 180, run = 0, raf = 0, facing: ReadySkin = skin;

  const dress = (k: ReadySkin) => layers.forEach((img) => (img.src = READY_IMG[k][img.dataset.layer as Layer]));
  // 켜진 화면의 시계 — 이 기기의 지금 시각
  const clockFace = () => {
    const d = new Date(), minute = String(d.getMinutes()).padStart(2, "0"), hour = d.getHours() % 12 || 12;
    const day = `${d.getMonth() + 1}월 ${d.getDate()}일 ${"일월화수목금토"[d.getDay()]}요일`;
    face.dataset.k = deg < 90 ? "ios" : "ui";
    face.innerHTML = deg < 90 ? `<span>${day}</span><b>${hour}:${minute}</b>` : `<b>${String(hour).padStart(2, "0")}<br>${minute}</b><span>${day}</span>`;
  };
  // 시계를 도는 유리에 붙인다. 렌더 카메라(초점 1200 · 8m · 눈높이 1.4)와 같은 투영
  const stick = (i: number) => {
    const img = layers[0], k = img.clientWidth / 1480;
    if (!k) return;
    const F = 1200 * k, X = 740 * k, Y = 256 * k, g = DEG[i] < 90 ? DEG[i] : DEG[i] - 180, a = (g * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a), S = 0.01;
    const p = (q: number[]) => [F * q[0] + X * q[1], Y * q[1] - F * q[2], q[1]];
    const A = p([c * S, -n * S, 0]), B = p([0, 0, -S]), C = p([-0.6 * c - 0.05 * n, 0.6 * n - 0.05 * c + 8, 1.06]);
    face.style.transform = `translate(${img.offsetLeft}px,${img.offsetTop}px) matrix3d(${[A[0], A[1], 0, A[2], B[0], B[1], 0, B[2], 0, 0, 1, 0, C[0], C[1], 0, C[2]].map((x) => +x.toPrecision(9)).join(",")})`;
    face.style.visibility = Math.abs(g) > 70 ? "hidden" : "";
  };
  const show = (d: number) => {
    deg = d;
    const i = near(d);
    frames?.forEach((e, k) => (e.style.opacity = String(+(k === i))));
    if ((face.dataset.k === "ios") !== d < 90) clockFace();
    stick(i);
  };
  const load = () =>
    (frames ??= TURN.map((src) => {
      const e = Object.assign(new Image(), { className: "tn", alt: "", src });
      face.before(e);
      return e;
    }));
  const rest = () => stick(near(deg));
  clockFace();
  layers[0].addEventListener("load", rest);
  const watch = new ResizeObserver(rest);
  watch.observe(room);
  const tick = window.setInterval(() => {
    if (!document.hidden) clockFace();
  }, 20000);

  return {
    /** 고르는 순간 바로 돌게 미리 받아 둔다. */
    load,
    async turn(k: ReadySkin) {
      if (k === facing) return;
      facing = k;
      const list = load(), to = k === "ios" ? 0 : 180, me = ++run;
      cancelAnimationFrame(raf);
      await Promise.race([Promise.all(list.map((i) => i.decode())).catch(() => {}), new Promise((r) => setTimeout(r, 900))]);
      if (me !== run) return;
      const from = deg, ms = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 800 * Math.sqrt(Math.abs(to - from) / 180), t0 = performance.now();
      const step = (n: number) => {
        if (me !== run) return;
        const t = ms ? Math.min(1, Math.max(0, n - t0) / ms) : 1;
        show(from + (to - from) * heavy(t));
        if (t < 1) {
          raf = requestAnimationFrame(step);
          return;
        }
        dress(k);
        void Promise.all(layers.map((i) => i.decode()))
          .catch(() => {})
          .then(() => {
            if (me === run) list.forEach((i) => (i.style.opacity = "0"));
          });
      };
      step(t0);
    },
    stop() {
      run++;
      cancelAnimationFrame(raf);
      window.clearInterval(tick);
      watch.disconnect();
      layers[0].removeEventListener("load", rest);
      frames?.forEach((e) => e.remove());
    },
  };
}
