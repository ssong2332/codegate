"use client";

// 첫 화면의 장면(UX D-178) — 통화 중 → 끊기 → 휴대폰이 문짝처럼 열린다 → 사람이 뛰어나온다. 한 번만 돌고 끝 장면에 멈춘다(되풀이 0).
// 멈추기 · 이어 보기 · 끊는 장면 다시 보기, 그리고 직접 끊어 볼 수 있다. 움직임을 줄이면 통화 화면이 서 있다가 끊으면 바로 끝 장면이다.
// 확정 원본 `home.html`의 스크립트를 그대로 옮겼다 — React 상태로 다시 짜지 않는다. 떠날 때 애니메이션 · 타이머 · 소리를 모두 걷는다.
// 그림: 문은 두께가 있는 휴대폰을 경첩으로 돌려 뽑은 21장(`doorTurn.ts`), 앞면이 보이는 동안만 같은 각도로 돌린 글자(.leaf)를 얹는다.
import { useEffect, useRef } from "react";
import darkWide from "@/assets/drill/dark-wide.webp";
import dark from "@/assets/drill/dark.webp";
import roomWide from "@/assets/drill/room-wide.webp";
import room from "@/assets/drill/room.webp";
import run1 from "@/assets/drill/run1.webp";
import run2 from "@/assets/drill/run2.webp";
import run3 from "@/assets/drill/run3.webp";
import run4 from "@/assets/drill/run4.webp";
import run5 from "@/assets/drill/run5.webp";
import run6 from "@/assets/drill/run6.webp";
import run7 from "@/assets/drill/run7.webp";
import { TURN_DEG, TURN_SRC } from "@/components/ui/drill/doorTurn";
import { Pic } from "@/components/ui/drill/parts";
import { SCENE_CALLER } from "@/lib/design/designCopy";
import { easeOf } from "@/lib/drill/ease";
import { snd, sndStop, type SndName } from "@/lib/drill/snd";

const RUN = [run1, run2, run3, run4, run5, run6, run7];
const HOLD = 5000; // 저절로 끊기기까지
const CRACK = 4; // 누르고 있는 동안의 문틈
const LAST = TURN_DEG.findIndex((d) => d >= 90); // 여기부터 앞면(글자)이 안 보인다
const ICON = {
  play: ["M4 2.5h3v11H4zM9 2.5h3v11H9z", "멈추기"],
  pause: ["M4 2.500l9 5.500-9 5.500z", "이어 보기"],
  end: ["M8 2.6a5.400 5.400 0 1 0 5.300 6.300h-1.900A3.600 3.600 0 1 1 8 4.400V7l4-3.600L8 0z", "끊는 장면 다시 보기"],
} as const;
type State = keyof typeof ICON | "calm" | "wait";
const turned = (deg: number) => `translateZ(calc(var(--d)*.0404)) rotateY(${deg}deg)`;

function start(stage: HTMLElement): () => void {
  const $ = <T extends Element = HTMLElement>(s: string) => stage.querySelector<T>(s)!;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctl = $<HTMLButtonElement>(".ctl"), off = $<HTMLImageElement>(".off"), leaf = $(".leaf"), sign = $(".ended"), clock = $(".tm"), hang = $<HTMLButtonElement>(".hang");
  const rings = [...stage.querySelectorAll(".ring")], cuts = [...stage.querySelectorAll<HTMLImageElement>(".cut")], turn = [...stage.querySelectorAll<HTMLImageElement>(".turn")];
  const settle = easeOf(stage, "settle");
  let all: Animation[] = [];
  let state: State = "wait";
  let run = 0;
  let crack = false;
  let loud = false; // 저절로 도는 첫 번은 소리가 없다 — 직접 끊거나 다시 볼 때만
  const sound = (name: SndName, at = 0) => { if (loud) snd(name, { at }); };
  const set = (s: State) => {
    state = s;
    ctl.hidden = s === "calm" || s === "wait";
    if (s in ICON) {
      const [d, label] = ICON[s as keyof typeof ICON];
      ctl.querySelector("path")!.setAttribute("d", d);
      ctl.querySelector("span")!.textContent = label;
    }
  };
  const move = (e: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
    const x = e.animate(k, { fill: "both", easing: "linear", ...o });
    all.push(x);
    return x;
  };
  const drop = () => { all.forEach((x) => x.cancel()); all = []; };
  const lit = (inCall: boolean) => {
    off.style.opacity = turn[0].style.opacity = inCall ? "1" : "0";
    turn[CRACK].style.opacity = "0";
    leaf.style.transform = turned(0);
    leaf.style.visibility = inCall ? "visible" : "hidden";
    sign.style.opacity = inCall ? "0" : "1";
    crack = false;
  };
  // 누르고 있는 동안 — 문틈으로 빛이 샌다
  const ajar = (on: boolean) => {
    if (crack === on || (state !== "play" && state !== "pause")) return;
    crack = on;
    turn[CRACK].style.opacity = on ? "1" : "0";
    leaf.style.transform = turned(on ? -TURN_DEG[CRACK] : 0);
  };
  const play = () => {
    const me = ++run;
    drop();
    lit(true);
    clock.textContent = "통화 중 4:07";
    if (calm) return set("calm");
    set("play");
    const t = move(clock, [{ opacity: 1 }, { opacity: 1 }], { duration: HOLD });
    (function tick() {
      if (me !== run || (t.playState !== "running" && t.playState !== "paused")) return;
      clock.textContent = `통화 중 4:${String(7 + Math.min(5, Math.floor(Number(t.currentTime ?? 0) / 1000))).padStart(2, "0")}`;
      requestAnimationFrame(tick);
    })();
    // 부르르 — 짧게 부르르 — 긴 쉼 — 크게 부르르. 눌러 보라는 말 대신
    for (const [d, k, n] of [[800, 1, 7], [1720, 0.5, 4], [3450, 1.2, 9]]) {
      move(hang, Array.from({ length: n + 1 }, (_, i) => ({ transform: `rotate(${i % n ? (i % 2 ? -1 : 1) * 3 * k * (1 - (i / n) * 0.55) : 0}deg) scale(${1 + (i % n ? 0.05 * k : 0)})` })), { delay: d, duration: n * 66, fill: "none" });
      rings.forEach((e, i) =>
        move(e, [{ transform: "none", opacity: 0.9 * Math.min(1, k) }, { transform: `scale(${1 + 0.15 * k},${1 + 0.48 * k})`, opacity: 0 }], { delay: d + i * (170 + 60 * k), duration: 560 + 240 * k, easing: "cubic-bezier(.23,1,.32,1)", fill: "none" }),
      );
    }
    t.finished.then(() => { if (me === run) open(me, false); }, () => {});
  };
  // mine = 사람이 직접 끊음: 바로 열리고 더 빠르다. 저절로 끊길 때는 단추가 먼저 눌린다
  const open = (me: number, mine: boolean) => {
    const from = crack ? CRACK : 0;
    drop();
    run = me;
    turn[CRACK].style.opacity = "0";
    clock.textContent = "통화 종료 4:12";
    const step = mine ? 34 : 38, go = mine ? (from ? 0 : 120) : 340;
    sound("hang");
    sound("bar", Math.max(90, go - 40));
    sound("door", Math.max(150, go + step * (from ? 1 : 4)));
    move(hang, [{ transform: mine ? "scale(.93)" : "none" }, { transform: "scale(.88)", offset: mine ? 0.12 : 0.24, easing: settle }, { transform: "none" }], { duration: mine ? 300 : 380 }); // 80ms에 눌리고 천천히 돌아온다
    const n = turn.length, end = go + step * (n - 1 - from), at = (i: number) => go + (i - 1 - from) * step;
    const show = (e: Element, s: number, ms: number) => move(e, [{ opacity: 1 }, { opacity: 1 }], { delay: Math.max(0, s), duration: ms, fill: "none" });
    turn[0].style.opacity = "0";
    turn.forEach((e, i) => {
      if (i < from) return;
      if (i === from) show(e, 0, go + (from ? step : 0) + 12);
      else show(e, at(i), step + (i === n - 1 ? 90 : 12)); // 다음 장이 위에 겹친 뒤에 앞 장이 빠진다
    });
    const angles = TURN_DEG.slice(1 + from, LAST + 1);
    leaf.style.transform = turned(-TURN_DEG[from]);
    move(leaf, angles.map((d, i) => ({ transform: turned(-d), offset: i / (angles.length - 1), easing: "step-end" })), { delay: at(1 + from), duration: step * (angles.length - 1), fill: "none" }); // 글자는 그림과 같은 각도로만 선다
    move(leaf, [{ visibility: "visible" }, { visibility: "hidden" }], { delay: at(LAST) - 1, duration: 1, easing: "step-end" });
    move(off, [{ opacity: 1 }, { opacity: 0 }], { delay: at(6), duration: step * 11, easing: "ease-in-out" });
    const T = end - step, gait = mine ? 62 : 70;
    move(sign, [{ opacity: 0 }, { opacity: 1 }], { delay: T, duration: 90 });
    move(sign, [{ transform: "translate(-50%,-34%) rotate(-5deg)" }, { transform: "translate(-50%,0)" }], { delay: T, duration: 620, easing: settle });
    sound("run", T);
    cuts.forEach((c, i) => show(c, T + i * gait, gait + (i === cuts.length - 1 ? 40 : 12))); // 걸음 — 간격은 고르고, 문 쪽으로 올수록 크게 다가온다
    Promise.all(all.map((x) => x.finished)).then(() => {
      if (me !== run) return;
      drop();
      lit(false);
      set("end");
    }, () => {});
  };

  hang.onpointerdown = (e) => {
    if (calm) return;
    hang.setPointerCapture(e.pointerId);
    ajar(true);
  };
  hang.onpointerup = hang.onpointercancel = (e) => {
    const r = hang.getBoundingClientRect();
    if (e.type === "pointercancel" || e.clientX < r.left - 20 || e.clientX > r.right + 20 || e.clientY < r.top - 20 || e.clientY > r.bottom + 20) ajar(false);
  };
  hang.onclick = () => {
    if (state === "end" || state === "wait") return;
    loud = true;
    if (calm) {
      lit(false);
      sign.animate([{ opacity: 0 }, { opacity: 1 }], 160);
      return set("end");
    }
    set("play");
    open(++run, true);
  };
  ctl.onclick = () => {
    if (state === "end") {
      loud = true;
      play();
      if (calm) hang.focus();
      return;
    }
    const stop = state === "play";
    if (stop) sndStop();
    all.forEach((x) => {
      if (stop) { if (x.playState === "running") x.pause(); }
      else if (x.playState === "paused") x.play();
    });
    set(stop ? "pause" : "play");
  };

  // 한 장이라도 못 받거나 6초를 넘기면 움직임 없이 끝 장면
  let gone = false;
  let limit = 0;
  Promise.race([
    Promise.all((calm ? [turn[0], off] : [...cuts, ...turn, off]).map((i) => i.decode())),
    new Promise((_, fail) => { limit = window.setTimeout(fail, 6000); }),
  ]).then(() => { if (!gone) play(); }, () => { if (!gone) lit(false); }).finally(() => window.clearTimeout(limit));

  return () => {
    gone = true;
    run++;
    drop();
    window.clearTimeout(limit);
    sndStop();
    ctl.hidden = true;
    hang.onpointerdown = hang.onpointerup = hang.onpointercancel = hang.onclick = ctl.onclick = null;
  };
}

export default function HeroScene() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? start(ref.current) : undefined), []);
  return (
    <div className="stage" ref={ref}>
      <div className="world">
        <picture>
          <source media="(min-width:900px)" srcSet={roomWide.src} />
          <Pic src={room} className="pic" fetchPriority="high" />
        </picture>
        {RUN.map((src) => (
          <Pic key={src.src} src={src} className="cut" />
        ))}
        <picture>
          <source media="(min-width:900px)" srcSet={darkWide.src} />
          <Pic src={dark} className="pic off" />
        </picture>
        {TURN_SRC.map((src) => (
          // eslint-disable-next-line @next/next/no-img-element -- 정적 export · 장면이 크기와 자리를 정한다
          <img key={src} src={src} alt="" className="turn" />
        ))}
        <div className="floor" />
        {/* 끊었다는 사실은 문 위 표지판이 말한다 — 피난구 유도등의 자리 */}
        <div className="ended" aria-hidden="true">
          <b>{SCENE_CALLER}</b>
          <span>
            <i>
              <svg viewBox="0 0 24 24" fill="#fff">
                <path d="M12 8.600c-3.900 0-7.500 1-10 2.900-.9.700-1.200 1.900-.8 2.900l.7 1.700c.4.900 1.300 1.300 2.200 1l3-1c.8-.300 1.300-1 1.300-1.800v-1.500c2.300-.6 4.900-.6 7.200 0v1.500c0 .8.500 1.500 1.300 1.800l3 1c.9.300 1.800-.1 2.200-1l.7-1.700c.4-1 .1-2.200-.8-2.900-2.500-1.900-6.100-2.900-10-2.900z" />
              </svg>
            </i>
            통화 종료 4:12
          </span>
        </div>
        <div className="leaf">
          <div className="fr">
            <p className="no" aria-hidden="true">{SCENE_CALLER}</p>
            <p className="tm" aria-hidden="true">통화 중 4:07</p>
            <p className="q" aria-hidden="true">
              “지금 통화를 <mark>끊지&nbsp;말고</mark> 계속 진행해 주십시오.”
            </p>
            <button type="button" className="hang" aria-label="예시 전화 끊기">
              끊기
              <i className="ring" />
              <i className="ring" />
            </button>
          </div>
        </div>
      </div>
      <button type="button" className="ctl" hidden>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path />
        </svg>
        <span />
      </button>
    </div>
  );
}
