"use client";

// 난이도 무대(첫마디 아래의 문과 사람)와 칸 안의 작은 문(UX D-178). 그림과 움직임은 `levelScene.ts` — 여기는 붙이고 걷기만 한다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DifficultyLevel } from "@/lib/difficulty";
import { snd, type SndName } from "@/lib/drill/snd";
import { isHolding } from "@/lib/motion/screenHold";
import { drawLevelDoor, mountStage } from "./levelScene";

export const LEVEL_SND: Record<DifficultyLevel, SndName> = { beginner: "level1", intermediate: "level2", advanced: "level3" };

/** 목록에서 날아온 첫마디가 이 화면을 덮고 있는 동안. */
const uncovered = () =>
  new Promise<void>((resolve) => {
    const look = () => (isHolding() ? requestAnimationFrame(look) : resolve());
    look();
  });

export default function LevelStage({ level }: { level: DifficultyLevel }) {
  const box = useRef<HTMLDivElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const stage = useRef<ReturnType<typeof mountStage>>(null);
  const shown = useRef<DifficultyLevel | null>(null);

  useLayoutEffect(() => {
    const el = box.current!;
    // 말이 길면 그림을 줄여 세 단계가 첫 장에 다 보이게 한다
    if (window.innerWidth < 900) {
      const doors = document.querySelector("[data-difficulty-options]"), bar = document.querySelector<HTMLElement>("[data-start-bar]");
      const over = doors ? doors.getBoundingClientRect().bottom + window.scrollY - (window.innerHeight - (bar?.offsetHeight ?? 0)) : 0;
      if (over > 0) el.style.height = `${Math.max(76, el.offsetHeight - over - 6)}px`;
    }
    const mounted = mountStage(el, again.current!, uncovered());
    stage.current = mounted;
    return () => {
      mounted.stop();
      stage.current = null;
      shown.current = null;
      el.style.height = "";
    };
  }, []);

  useLayoutEffect(() => {
    stage.current?.play(level, shown.current === null);
    shown.current = level;
  }, [level]);

  return (
    <>
      <div className="stage" ref={box}>
        <svg aria-hidden="true" />
      </div>
      <button
        type="button"
        className="again"
        ref={again}
        onClick={() => {
          snd(LEVEL_SND[level]);
          stage.current?.play(level);
        }}
      >
        <svg style={{ position: "static", width: 18, height: 22 }} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M4.200 6.500A7 7 0 1 1 3 10.500M4 2.500v4.300h4.300" />
        </svg>
        다시 보기
      </button>
    </>
  );
}

/** 칸 안의 작은 문. 새로 고른 순간과, 고르지 않은 칸에 커서를 올린 순간에 한 번 닫혔다 열린다. */
export function LevelDoor({ level, on }: { level: DifficultyLevel; on: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const was = useRef(on);
  const [hovered, setHovered] = useState(0);
  const lastHover = useRef(0);

  useEffect(() => {
    const label = ref.current?.closest("label");
    const enter = (event: PointerEvent) => {
      if (event.pointerType === "mouse") setHovered((n) => n + 1);
    };
    label?.addEventListener("pointerenter", enter);
    return () => label?.removeEventListener("pointerenter", enter);
  }, []);

  useLayoutEffect(() => {
    const swing = (on && !was.current) || (!on && hovered !== lastHover.current);
    was.current = on;
    lastHover.current = hovered;
    return drawLevelDoor(ref.current!, level, on, swing);
  }, [level, on, hovered]);

  return <svg ref={ref} viewBox="0 0 70 76" aria-hidden="true" />;
}
