"use client";

// 다시 답한 뒤의 문(UX D-178) — 확정 원본 `rewind.html`의 openDoor()를 그대로 옮겼다. 자리는 React가 그리고 움직임은 effect가 DOM으로 한 번만 돌린다.
//   잘 답함 · 끊음: 상대의 말이 코앞에 떠 있다 → 화면이 꺼진다 → 물러나며 문이 버티다 열린다(21장 × 36ms) → `onOpen`에 판정이 찍힌다.
//   그 밖: 닫힌 문이 그대로 있다. 움직임을 줄이면 열린(닫힌) 끝 모습만 그린다.
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { snd, sndStop } from "@/lib/drill/snd";
import { penOf } from "@/lib/drill/penOf";
import { TURN_SRC, TURN_STEP_MS as STEP } from "@/components/ui/drill/doorTurn";
import { Pic } from "@/components/ui/drill/parts";
import door0 from "@/assets/drill/rewind-door0.webp";
import door5 from "@/assets/drill/rewind-door5.webp";

const LAST = TURN_SRC.length - 1;

/** 판정을 기다리는 동안 미리 받아 둔다 — 끊는 순간 기다리지 않게. */
export function preloadDoor(still: boolean): void {
  for (const src of [door0.src, door5.src, ...(still ? [] : TURN_SRC)]) new Image().src = src;
}

export default function DoorScene({
  opens,
  still,
  caller,
  line,
  quoteSize,
  holdMs,
  sound,
  before,
  onOpen,
}: {
  opens: boolean;
  still: boolean;
  caller: string;
  /** 문 앞면에 뜬 상대의 말. 못 찾았으면 null. */
  line: string | null;
  quoteSize: (length: number) => number;
  /** 열리기 전에 말이 떠 있는 시간. */
  holdMs: number;
  sound: "good" | "fail" | "again";
  /** 앞 화면이 이어지며 바뀌는 움직임 — 끝난 뒤에 문이 움직인다. */
  before: RefObject<Promise<unknown> | null>;
  onOpen: () => void;
}) {
  const worldRef = useRef<HTMLDivElement>(null);
  const start = useRef({ holdMs, sound, before, onOpen });

  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    const { holdMs, sound, before, onOpen } = start.current;
    let gone = false;
    let sounding = false;
    const timers = new Set<number>();
    const running: Animation[] = [];
    const nap = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });
    void (async () => {
      await before.current;
      if (gone) return;
      if (!opens) return snd(sound, { at: 420 });
      if (still) return snd(sound);
      const on = world.querySelector<HTMLImageElement>("[data-in]")!;
      const off = world.querySelector<HTMLImageElement>("[data-off]")!;
      const front = world.querySelector<HTMLElement>(".fr")!;
      const turns = [...world.querySelectorAll<HTMLImageElement>(".turn")];
      const missing = new Set<HTMLImageElement>();
      await Promise.all([
        Promise.race([Promise.all([on, ...turns].map((m) => m.decode().catch(() => missing.add(m)))), nap(2500)]),
        nap(holdMs),
      ]);
      if (gone) return;
      sounding = true;
      const frames = turns.filter((m) => !missing.has(m));
      front.classList.add("off");
      snd("bar", { at: 60 });
      await nap(130);
      if (gone) return;
      // 가까이에서 → 제자리로 물러나며
      const near = front.getBoundingClientRect();
      world.classList.remove("near");
      const far = front.getBoundingClientRect();
      const box = world.getBoundingClientRect();
      const zoom = near.width / far.width;
      const transformOrigin = `${far.left - box.left}px ${far.top - box.top}px`;
      if (zoom > 1.02)
        running.push(
          world.animate(
            [{ transformOrigin, transform: `translate(${near.left - far.left}px,${near.top - far.top}px) scale(${zoom})` }, { transformOrigin, transform: "none" }],
            { duration: 680, easing: getComputedStyle(world).getPropertyValue("--pass").trim() || "ease-out" },
          ),
        );
      const go = zoom > 1.02 ? 300 : 40; // 물러나는 동안 이미 문이 버티고 있다
      snd("door", { at: go + STEP * 3 });
      on.classList.add("on");
      turns[0]?.classList.remove("on");
      frames.forEach((m, i) =>
        running.push(
          m.animate([{ opacity: 1 }, { opacity: 1 }], {
            delay: i ? go + i * STEP : 0,
            duration: i ? STEP + (i === frames.length - 1 ? 320 : 12) : go + STEP + 12,
          }),
        ),
      );
      running.push(off.animate([{ opacity: 1 }, { opacity: 0 }], { delay: go + 6 * STEP, duration: STEP * 11, easing: "ease-in-out", fill: "both" }));
      await nap(go + STEP * Math.max(0, frames.length - 1) - 60);
      if (gone) return;
      frames.at(-1)?.classList.add("on");
      snd(sound, { at: 40 });
      onOpen();
      await nap(420);
      if (gone) return;
      off.classList.remove("on");
      sounding = false;
    })();
    return () => {
      gone = true;
      timers.forEach((id) => window.clearTimeout(id));
      running.forEach((a) => a.cancel());
      if (sounding) sndStop();
    };
  }, [opens, still]);

  const shut = !opens || !still; // 처음에는 닫혀 있다(움직임을 줄이고 열리는 판만 처음부터 열린 모습)
  const pen = line ? penOf(line) : "";
  // 문 앞면에는 위험한 말이 든 문장 하나만 — 없으면 마지막 문장
  const quote = line?.split(/(?<=[.?!])\s+/).filter((s) => !pen || s.includes(pen)).at(-1) ?? line;
  const at = pen && quote ? quote.indexOf(pen) : -1;
  return (
    <div className="stage" aria-hidden="true">
      <div ref={worldRef} className={`world ${shut ? "near" : ""}`}>
        {opens && <Pic src={door5} className={shut ? "" : "on"} data-in="" />}
        <Pic src={door0} className={shut ? "on" : ""} data-off="" />
        {(opens && !still ? TURN_SRC : [TURN_SRC[opens ? LAST : 0]]).map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 문 회전 장(정적 import의 주소)
          <img key={src} className={`turn ${i ? "" : "on"}`} src={src} alt="" width={720} height={590} />
        ))}
        <div className={`fr ${shut ? "" : "off"}`} style={{ "--nq": `${quoteSize(quote?.length ?? 0).toFixed(1)}px` } as CSSProperties}>
          <p>{caller}</p>
          {quote && (
            <q>
              “
              {at < 0 ? (
                quote
              ) : (
                <>
                  {quote.slice(0, at)}
                  <mark>{pen}</mark>
                  {quote.slice(at + pen.length)}
                </>
              )}
              ”
            </q>
          )}
        </div>
      </div>
    </div>
  );
}
