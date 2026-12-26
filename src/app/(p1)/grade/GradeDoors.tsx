"use client";

// 방어 등급의 문 다섯(UX D-178) — 난이도 무대와 같은 문(오른쪽 경첩, 우리 쪽으로 열림)을 나란히 놓고 오래된 것부터 차례로 연다.
// 안 속은 훈련 = 열린 문, 먼저 끊은 훈련의 문에는 나간 사람이 서 있다. 확정 원본 `grade.html`의 스크립트를 그대로 옮겼다(React 상태로 다시 짜지 않는다).
import { useEffect, useRef } from "react";
import { standSvg } from "@/components/ui/drill/art";

export type GradeDoor = { deceived: boolean; hungUpFirst: boolean };

const table = (values: readonly number[]) => (t: number) => {
  const p = Math.min(1, Math.max(0, t)) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(p));
  return values[i] + (values[i + 1] - values[i]) * (p - i);
};
/** 무거운 철문이 열리는 빠르기 · 사람이 자리 잡는 빠르기. */
const heavy = table([0, 0.004, 0.012, 0.03, 0.06, 0.103, 0.171, 0.253, 0.34, 0.437, 0.546, 0.649, 0.73, 0.8, 0.861, 0.908, 0.941, 0.968, 0.985, 0.995, 1]);
const settle = table([0, 0.08, 0.262, 0.475, 0.676, 0.84, 0.958, 1.033, 1.072, 1.083, 1.078, 1.063, 1.046, 1.029, 1.015, 1.004, 0.998, 0.994, 0.993, 0.993, 0.995, 0.996, 0.997, 0.999, 1]);
/** 문마다 열리기 시작하는 시각(초). */
const STARTS = [0, 0.13, 0.28, 0.46, 0.67];
const DONE = 9;
const f = (point: readonly number[]) => point.map((x) => x.toFixed(1)).join(",");

function scene(doors: readonly GradeDoor[], W: number, H: number, t: number): string {
  const w = doors.length;
  const floor = H - Math.max(24, H * 0.15);
  const slot = W / w;
  const dh = Math.min(floor - 20, slot * 1.32, 300);
  const dw = dh * 0.57;
  const layer = (front: boolean) =>
    doors
      .map((door, i) => {
        const open = !door.deceived;
        const p = open ? heavy((t - 0.1 - STARTS[i]) / 0.85) : 0;
        const x = slot * (i + 0.5) + dw * (w > 1 ? 0.44 : 0.5);
        const y = floor - dh;
        if (!front) {
          return p
            ? `<ellipse cx="${x - dw / 2}" cy="${y + dh / 2}" rx="${dw * 1.35}" ry="${dh * 0.8}" fill="url(#gd-glow)" opacity="${p}"/><polygon points="${f([x - dw, floor])} ${f([x, floor])} ${f([x + dw * 0.12, H])} ${f([x - dw * (1 + 0.55 * p), H])}" fill="url(#gd-light)" opacity="${p}"/>`
            : "";
        }
        const angle = (p * 102 * Math.PI) / 180;
        const near = 330 / (330 - dw * Math.sin(angle));
        const eye = floor - dh * 0.62;
        const k = (a: number) => eye + (a - eye) * near;
        const middle = x - dw * 0.5;
        const edge = middle + (x - dw * Math.cos(angle) - middle) * near;
        const leaf = edge < x ? "#0C1E15" : "#1C6B46";
        const m = door.hungUpFirst && open ? Math.min(1, Math.max(0, (t - 0.62 - STARTS[i]) / 0.5)) : 0;
        const frame = `x="${x - dw}" y="${y}" width="${dw}" height="${dh}" rx="${dw * 0.15}"`;
        return (
          `<rect ${frame} fill="${open ? "#FBFFFC" : "#0A1610"}"/>` +
          (m
            ? `<g transform="translate(${x - dw / 2} ${floor - dh * 0.03}) scale(${(dh / 14.6) * (0.7 + 0.3 * settle(m))}) translate(0 -10.6)" opacity="${Math.min(1, m * 4)}">${standSvg("#004A2B")}</g>`
            : "") +
          `<rect ${frame} fill="none" stroke="${open ? "#CFF3DF" : "#4A6457"}" stroke-width="${dw * 0.07}"/>` +
          (open
            ? `<polygon points="${f([x, y])} ${f([edge, k(y)])} ${f([edge, k(floor)])} ${f([x, floor])}" fill="${leaf}" stroke="${leaf}" stroke-width="${dw * 0.07}" stroke-linejoin="round"/>`
            : `<path d="M${x - dw * 0.62} ${y + dh * 0.075}h${dw * 0.24}" stroke="#4A6457" stroke-width="${dw * 0.05}" stroke-linecap="round"/>`)
        );
      })
      .join("");
  return (
    '<defs><linearGradient id="gd-wall" x2="0" y2="1"><stop stop-color="#0F2017"/><stop offset="1" stop-color="#1B3A2B"/></linearGradient><radialGradient id="gd-glow"><stop stop-color="#BFFFDB" stop-opacity=".5"/><stop offset="1" stop-color="#37B878" stop-opacity="0"/></radialGradient><linearGradient id="gd-light" x2="0" y2="1"><stop stop-color="#E9FFF2" stop-opacity=".8"/><stop offset="1" stop-color="#7FE0AC" stop-opacity=".08"/></linearGradient></defs>' +
    `<rect width="${W}" height="${floor}" fill="url(#gd-wall)"/><rect y="${floor}" width="${W}" height="${H - floor}" fill="#0C1912"/>` +
    layer(false) +
    layer(true)
  );
}

export default function GradeDoors({ doors }: { doors: readonly GradeDoor[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    const svg = box?.querySelector("svg");
    if (!box || !svg) return;
    const draw = (t: number) => {
      const { clientWidth: W, clientHeight: H } = box;
      if (!W || !H) return;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.innerHTML = scene(doors, W, H, t);
    };
    let finished = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let startedAt: number | undefined;
    const end = 1.15 + STARTS[doors.length - 1];
    const step = (now: number) => {
      startedAt ??= now;
      const t = (now - startedAt) / 1000;
      draw(t);
      if (t < end) frame = requestAnimationFrame(step);
      else finished = true;
    };
    draw(finished ? DONE : 0);
    if (!finished) frame = requestAnimationFrame(step);
    const observer = new ResizeObserver(() => {
      if (finished) draw(DONE);
    });
    observer.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [doors]);

  const said = doors.map((d) => (d.deceived ? "속음" : d.hungUpFirst ? "안 속음, 먼저 끊음" : "안 속음")).join(" · ");
  return (
    <div className="doors" ref={boxRef}>
      <svg role="img" aria-label={`최근 훈련 ${doors.length}번, 오래된 것부터: ${said}`} />
    </div>
  );
}
