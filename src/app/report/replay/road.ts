// 되짚어보기의 길(UX D-178) — 확정 원본 `replay.html`의 live()를 옮겼다. 읽는 자리에 맞춰 시간 줄의 동그라미와 왼쪽 길이 함께 나아간다.
// 스크롤마다 바뀌는 값(위치 · 시각 글자)만 DOM에 직접 쓰고, 지금 몇 번째 신호인지는 바뀔 때만 `onSignal`로 알린다(표시는 React가 그린다).
// 보는 표지: `data-t` 그 줄의 시각(초) · `data-head` 신호가 시작되는 줄 · `data-fell` 그 신호에 답한 줄(값 = 신호 차례).
import { formatClock } from "@/lib/design/e2Layout";

export type Road = { stop: () => void; /** 단추로 고른 신호 — 사용자가 직접 화면을 움직일 때까지 그 신호에 머문다. */ hold: (index: number) => void };

export function followRoad(root: HTMLElement, end: number | null, onSignal: (index: number) => void): Road {
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  const strip = root.querySelector<HTMLElement>(".strip");
  const rail = root.querySelector<HTMLElement>(".rail");
  const ink = rail?.firstElementChild as HTMLElement | null | undefined;
  if (!strip || !rail || !ink) return { stop: () => {}, hold: () => {} };
  const now = root.querySelector<HTMLElement>("[data-now]");
  const knobs = all(".trk b");
  const past = all(".trk u");
  const anchors = all(".tl [data-t]");
  const heads = all("[data-head]").sort((a, b) => Number(a.dataset.head) - Number(b.dataset.head));
  const fells = heads.map((h) => root.querySelector<HTMLElement>(`[data-fell="${h.dataset.head}"]`) ?? h);
  let marks: [top: number, seconds: number][] = [];
  let railTop = 0;
  let railHeight = 1;
  let current = -2;
  let held: number | null = null;
  let frame = 0;

  const tick = () => {
    frame = 0;
    const y = window.scrollY;
    const height = window.innerHeight;
    const progress = Math.min(1, Math.max(0, y / Math.max(1, document.documentElement.scrollHeight - height)));
    const bar = strip.getBoundingClientRect();
    // 읽는 자리 — 맨 위에서는 첫 줄, 맨 아래에서는 화면 끝
    const eye = y < 2 ? 0 : y + Math.max(bar.bottom, 0) + (height - Math.max(bar.bottom, 0)) * progress;
    strip.classList.toggle("stuck", bar.top <= 0 && y > 40);
    let index = -1;
    heads.forEach((h, i) => {
      if (h.getBoundingClientRect().top + y <= eye) index = i;
    });
    // 가까이 붙은 신호 · 화면 끝에서는 읽는 자리가 고른 신호를 지나친다 — 고른 것이 먼저다.
    if (held !== null) index = held;
    let seconds = marks[0]?.[1] ?? 0;
    for (let i = 0; i < marks.length && eye >= marks[i][0]; i++) {
      seconds = marks[i][1];
      const next = marks[i + 1];
      if (next && next[0] > marks[i][0]) seconds += (next[1] - seconds) * Math.min(1, (eye - marks[i][0]) / (next[0] - marks[i][0]));
    }
    const head = heads[index];
    // 신호를 읽는 동안에는 그 순간의 시각에 머문다
    if (head?.dataset.at && (held !== null || eye <= fells[index].getBoundingClientRect().bottom + y)) seconds = Number(head.dataset.at);
    if (end) {
      const part = Math.min(1, seconds / end);
      knobs.forEach((k) => (k.style.left = `${part * 100}%`));
      past.forEach((u) => (u.style.transform = `scaleX(${part})`));
    }
    ink.style.transform = `scaleY(${Math.min(1, Math.max(0, (eye - railTop) / railHeight))})`;
    if (now) now.textContent = marks.length ? formatClock(Math.floor(seconds)) : "";
    if (index !== current) onSignal((current = index));
  };
  const schedule = () => {
    frame ||= requestAnimationFrame(tick);
  };
  const measure = () => {
    let latest = 0;
    marks = anchors.map((e) => {
      latest = Math.max(latest, Number(e.dataset.t)); // 뒤 줄의 시각이 앞 줄보다 이르면(문자 열람 등) 되돌아가지 않는다
      return [e.getBoundingClientRect().top + window.scrollY + (e.matches(".cap,.sig,.fell,.keep") ? 40 : 22), latest];
    });
    const box = rail.getBoundingClientRect();
    railTop = box.top + window.scrollY;
    railHeight = Math.max(1, box.height);
    schedule();
  };
  const release = () => {
    held = null;
  };
  const HANDS = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
  HANDS.forEach((type) => window.addEventListener(type, release, { passive: true }));
  const observer = new ResizeObserver(measure);
  observer.observe(rail.parentElement ?? rail);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", measure);
  return {
    hold: (index) => {
      held = index;
      schedule();
    },
    stop: () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      HANDS.forEach((type) => window.removeEventListener(type, release));
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
    },
  };
}
