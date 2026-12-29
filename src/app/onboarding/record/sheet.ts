// 대본 한 장의 크기와 넘김(UX D-178) — 확정 원본 `record.html`의 sizes · mark · turn을 그대로 옮겼다.
// 대본 문장이 모두 보이고, 읽을 문장만 제자리에서 커진다. 넘길 때마다 다른 글이 들썩이지 않게 크기를 미리 잰다.
import { easeOf } from "@/lib/drill/ease";

export type Sheet = {
  /** 칸에 맞는 크기를 다시 잰다. */
  size: () => void;
  /** 지금 읽을 줄(-1이면 없음). */
  mark: (line: number) => void;
  /** 다음 줄로 — 줄마다 있던 자리와 크기에서 새 자리로 자란다. */
  turn: (line: number) => void;
  dispose: () => void;
};

export function createSheet(list: HTMLElement, live: boolean): Sheet {
  const lines = [...list.children] as HTMLElement[];
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const put = (name: string, px: number) => list.style.setProperty(name, `${px}px`);
  let big: [size: number, phrase: boolean][] = [];
  let now = -1;

  const follow = () => {
    const line = lines[now];
    // 낮은 화면(roll) — 글을 줄이지 않고 읽을 줄을 따라 굴린다.
    if (line && list.classList.contains("roll")) list.scrollTo({ top: Math.max(0, line.offsetTop - list.clientHeight * 0.16) });
  };
  const mark = (line: number) => {
    now = line;
    lines.forEach((e, i) => {
      e.className = i === line ? "on" : i < line ? "past" : "";
      if (i === line) e.setAttribute("aria-current", "step");
      else e.removeAttribute("aria-current");
    });
    const own = big[line];
    if (own) {
      put("--b", own[0]);
      list.classList.toggle("ph", own[1]);
    }
    follow();
  };

  const size = () => {
    const wide = window.innerWidth > 899, keep = now;
    const [s0, s1, b0, b1] = wide ? [18, 25, 40, 72] : [16, 20, 30, 50];
    const room = () =>
      live
        ? list.scrollHeight <= list.clientHeight + 1 && list.scrollWidth <= list.clientWidth + 1
        : document.documentElement.scrollHeight <= window.innerHeight;
    let s = s0, g = 4;
    const base = () => { put("--s", s); put("--g", g); };
    big = [];
    list.classList.remove("roll", "ph");
    base();
    put("--b", b0);
    if (!live) {
      while ((s < s1 || g < 14) && room()) {
        s = Math.min(s1, s + 0.5);
        g = Math.min(14, g + 1);
        base();
      }
      if (!room() && s > s0) {
        s -= 0.5;
        g = Math.max(4, g - 1);
        base();
      } else if (!room() && document.documentElement.scrollHeight > window.innerHeight + 30) {
        s = s0 + 1;
        g = 8;
        base();
      }
      return;
    }
    // 읽을 문장의 크기는 문장마다 — 나머지 열 줄을 다 두고 남은 자리만큼 크게. 한 숨에 읽을 말이 줄에서 안 끊기는 쪽(ph)을 먼저
    const best = (phrase: boolean) => {
      list.classList.toggle("ph", phrase);
      let low = b0 - 1, high = b1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        put("--b", mid);
        if (room()) low = mid;
        else high = mid - 1;
      }
      return low;
    };
    const found = lines.map((_, i): [number, boolean] => {
      mark(i);
      const p = best(true), w = best(false);
      return p >= b0 && p >= w - 6 ? [p, true] : [w, false];
    });
    if (found.some(([b]) => b < b0)) {
      put("--s", s0 + 1);
      put("--g", 8);
      list.classList.add("roll");
      const width = list.clientWidth - 2 * parseFloat(getComputedStyle(list).paddingRight);
      big = lines.map((line, i): [number, boolean] => {
        mark(i);
        list.classList.add("ph");
        let b = wide ? 56 : 44;
        for (; b > b0; b--) {
          put("--b", b);
          if (Math.max(...[...line.querySelectorAll<HTMLElement>(".t span")].map((x) => x.offsetWidth)) <= width) break;
        }
        return [b, true];
      });
    } else big = found;
    mark(keep);
  };

  const turn = (line: number) => {
    const before = lines.map((x) => [x.getBoundingClientRect().top, parseFloat(getComputedStyle(x).fontSize)]);
    mark(line);
    if (calm) return;
    const settle = easeOf(list, "settle"), out = easeOf(list, "out");
    lines.forEach((x, n) => {
      const d = before[n][0] - x.getBoundingClientRect().top;
      const z = Math.min(1.2, Math.max(0.62, before[n][1] / parseFloat(getComputedStyle(x).fontSize)));
      if (Math.abs(d) < 1 && Math.abs(z - 1) < 0.02) return;
      const far = Math.abs(n - line);
      x.animate(
        [{ transform: `translateY(${d}px) scale(${z})` }, { transform: "none" }],
        n === line ? { duration: 560, easing: settle } : { duration: 300 + 30 * Math.min(6, far), delay: Math.round(26 * Math.sqrt(far)), easing: out, fill: "backwards" },
      );
    });
  };

  // 글꼴 조각이 늦게 오거나 화면이 바뀌면 다시 잰다.
  window.addEventListener("resize", size);
  document.fonts.addEventListener("loadingdone", size);
  return {
    size,
    mark,
    turn,
    dispose: () => {
      window.removeEventListener("resize", size);
      document.fonts.removeEventListener("loadingdone", size);
      lines.forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
    },
  };
}
