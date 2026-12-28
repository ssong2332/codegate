/** 목록의 줄이 떠오르기 시작하는 시각(ms) — 앞은 빠르게, 뒤로 갈수록 조금씩 늦게. 줄이 많아도 마지막 줄이 `LAST` 안에 시작한다(UX D-189). */
const LAST = 180;
const wave = (i: number) => 26 * i + 3.5 * i * i;
export const RISE_FADE = 170;
export const riseDelay = (i: number, count: number) => wave(i) * Math.min(1, LAST / wave(Math.max(1, count - 1)));
