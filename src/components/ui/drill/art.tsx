// 대피 훈련의 그림(UX D-178) — 확정 원본 `man.js`에서 화면이 실제로 쓰는 것만 옮겼다(Scene · DoorAjar · OutSay는 쓰는 화면이 없어 뺐다).
//
// 두 가지로 쓴다: JSX에서는 `<Sign />` · `<Door open />`, 장면 스크립트가 SVG를 직접 그릴 때는 문자열 `standSvg("#004A2B")` 등.
// ⛔ 문자열에는 정해 둔 색 · 자세만 넣는다(사용자 글을 넣지 않는다). 모두 장식이라 aria-hidden이다 — 뜻은 옆의 글이 말한다.
import { useId, type SVGProps } from "react";

const GREEN = "#00784A";

// 관절 좌표는 블렌더 장면과 같다. y는 아래로, 발바닥 = 10.6
const RUN =
  "M-3.86 10.57L-3.94 10.51L-3.97 10.42L-3.81 9.12L-3.89 8.62L-3.88 8.54L-3.78 8.46L-1.85 8.04L-1.52 6.88L-1.36 6.04L-1.02 5.32L-.87 4.82L-.88 4.6L-1 4.49L-1.18 4.47L-1.74 4.51L-2.77 5.92L-2.86 5.99L-2.98 5.97L-3.6 5.54L-3.66 5.44L-3.64 5.34L-2.53 3.62L-2.42 3.5L-2.18 3.38L-.72 3.09L-.54 3L-.12 2.68L.06 2.61L.22 2.6L1.3 2.94L1.68 3.11L1.9 3.32L2.22 3.84L2.84 4.37L4.22 3.73L4.34 3.74L4.41 3.82L4.74 4.48L4.75 4.56L4.72 4.63L3.02 5.56L2.8 5.63L2.56 5.6L1.72 5.08L1.52 5.02L1.4 5.05L1.29 5.16L1.15 5.44L1.1 5.6L1.14 5.76L1.28 5.88L2.74 6.3L2.94 6.42L3.1 6.6L3.18 6.8L3.21 7L3.12 9.3L3.82 9.43L3.9 9.47L3.95 9.56L3.95 9.92L3.88 10.04L3.8 10.07L3.34 10.07L1.96 10.07L1.87 10.04L1.8 9.92L1.71 7.68L.44 7.53L.22 7.59L.03 7.76L-.58 9.06L-.68 9.2L-.81 9.32L-.96 9.4L-1.14 9.45L-3.14 9.68L-3.38 10.46L-3.48 10.52Z";
const line = (d: string, w: number | string, c: string, extra = "") =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${extra}/>`;

/** 달려 나오는 사람 — ⛔ 나가는 순간에만. 속은 순간 옆에 세우면 "여기서 나갔다"로 거꾸로 읽힌다. */
export const manSvg = (c: string) => `<g fill="${c}"><circle cx="1.95" cy="1.55" r="1.02"/><path d="${RUN}"/></g>`;

/** 서 있는 사람(정면). 아이는 s = 0.72. */
export const standSvg = (c: string, s = 1) => {
  const arm = line("M-1.300 3.300L-2.050 6.900", 1.1, c);
  return `<g transform="translate(0 ${10.6 * (1 - s)}) scale(${s})"><circle cy="1.55" r="1.02" fill="${c}"/><path d="M-1.15 3.45H1.15L.9 6.300H-.9Z" fill="${c}" stroke="${c}" stroke-width=".9" stroke-linejoin="round"/>${arm}<g transform="scale(-1 1)">${arm}</g>${line("M-.7 6.300V10.600M.7 6.300V10.600", 1.24, c)}</g>`;
};

const DOOR = 'x="-4.7" y="-.55" width="6.6" height="11.6" rx="1.15"';

/** 표식 — 문 안의 몸은 on, 문 밖은 off. */
const signSvg = (id: string, door: string, on: string, off: string) =>
  `<clipPath id="${id}"><rect ${DOOR}/></clipPath><rect ${DOOR} fill="${door}"/>${line("M-2.200 .35h1.600", ".42", on, 'stroke-linecap="round"')}${manSvg(off)}<g clip-path="url(#${id})">${manSvg(on)}</g>`;

const doorSvg = (c: string, open: boolean) =>
  `<rect ${DOOR} fill="${open ? "#fff" : c}" stroke="${c}" stroke-width=".7"/>${
    open
      ? `<path d="M-4.700 .6L-8.600 -.9V12.300L-4.700 11Z" fill="${c}" stroke="${c}" stroke-width=".7" stroke-linejoin="round"/><ellipse cx="-7.500" cy="1.700" rx=".62" ry=".85" fill="#fff"/>`
      : line("M-2.200 .5h1.600", ".42", "#fff", 'stroke-linecap="round"')
  }`;

const msgSvg = (c: string) =>
  `<path d="M4 1h5.200v4.600H6.200L4.600 7.300V5.600H4Z" fill="none" stroke="${c}" stroke-width=".85" stroke-linejoin="round"/>${line("M5.300 2.700h2.600M5.300 4h1.500", 0.6, c)}`;

const phoneSvg = (c: string) =>
  `<rect x="-2.6" y=".5" width="5.2" height="9.600" rx="1" fill="#fff" stroke="${c}" stroke-width=".8"/>${line("M-.6 1.600h1.200", ".45", c, 'stroke-linecap="round"')}`;

type ArtProps = Omit<SVGProps<SVGSVGElement>, "children" | "dangerouslySetInnerHTML"> & { color?: string };

function Art({ svg, ...rest }: SVGProps<SVGSVGElement> & { svg: string }) {
  return <svg aria-hidden="true" {...rest} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** 표식. 흰 바탕 = 기본 · 초록 방 = `color="#fff" on="#004A2B"` · 먹색 = `color="#0B2A1C"`. */
export function Sign({ color = GREEN, on = "#fff", ...rest }: ArtProps & { on?: string }) {
  const id = useId();
  return <Art viewBox="-5 -.8 10 12.1" svg={signSvg(id, color, on, color)} {...rest} />;
}

/** 문 — 빈 화면은 열린 문, 오류는 닫힌 문. */
export function Door({ color = GREEN, open = false, ...rest }: ArtProps & { open?: boolean }) {
  return <Art viewBox={open ? "-9.2 -1.4 11.8 14.2" : "-5.3 -1.2 7.8 12.9"} svg={doorSvg(color, open)} {...rest} />;
}

export function Man({ color = "currentColor", ...rest }: ArtProps) {
  return <Art viewBox="-4.4 .2 9.5 10.7" svg={manSvg(color)} {...rest} />;
}

export function Stand({ color = GREEN, child = false, ...rest }: ArtProps & { child?: boolean }) {
  return <Art viewBox="-3 .2 6 10.7" svg={standSvg(color, child ? 0.72 : 1)} {...rest} />;
}

/** 문자 하나. */
export function Msg({ color = GREEN, ...rest }: ArtProps) {
  return <Art viewBox="3.4 .4 6.4 7.4" svg={msgSvg(color)} {...rest} />;
}

/** 휴대폰 하나. */
export function Phone({ color = GREEN, ...rest }: ArtProps) {
  return <Art viewBox="-3.2 0 6.4 10.6" svg={phoneSvg(color)} {...rest} />;
}

/** 훈련 한 번의 표시 — 열린 문 = 안 속음, 닫힌 문 = 속음. 방어 등급 · 지난 훈련 기록 · 내 기록이 같은 그림을 쓴다(옆에 글을 함께 둔다 — 그림만으로 말하지 않는다). */
export function RunMark({ deceived, ...rest }: SVGProps<SVGSVGElement> & { deceived: boolean }) {
  return (
    <svg viewBox="0 0 10 12.4" aria-hidden="true" {...rest}>
      {deceived ? (
        <>
          <rect x="2.45" y="1.2" width="5.1" height="10" rx="1" fill="#9DB3A6" stroke="#557062" strokeWidth="1.1" />
          <path d="M4.1 3.1h1.8" stroke="#fff" strokeWidth=".88" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M4.6 1.7L1.1.4v11.6l3.5-1.3z" fill="#0B2A1C" />
          <rect x="4.4" y="1.7" width="4.7" height="9" rx=".9" fill="#fff" stroke="#0B2A1C" strokeWidth="1.1" />
        </>
      )}
    </svg>
  );
}
