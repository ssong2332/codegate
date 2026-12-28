"use client";

// 난이도 무대(첫마디 아래의 문과 사람)와 칸 안의 작은 문(UX D-178). 그림과 움직임은 `levelScene.ts` — 여기는 붙이고 걷기만 한다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DifficultyLevel } from "@/lib/difficulty";
import { snd, type SndName } from "@/lib/drill/snd";
import { isHolding } from "@/lib/motion/screenHold";
import { drawLevelDoor, mountStage } from "./levelScene";

export const LEVEL_SND: Record<DifficultyLevel, SndName> = { beginner: "level1", intermediate: "level2", advanced: "level3" };

const BRIEFING_ROOM = 112;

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
    // 화면이 넘치면 넘친 만큼 그림을 줄여 스크롤 없이 한 장에 담는다. 알아볼 수 없게 작아지면(64px 미만) 그리지 않는다.
    // 그림을 다 빼도 한참 넘치는 화면(내 정보 입력 등)은 어차피 굴리므로 그림을 그대로 둔다.
    // 초급을 고르면 "미리 보기" 줄이 늘어난다 — 그림이 넉넉하면 그 자리(BRIEFING_ROOM)까지 미리 비워, 골라도 칸이 움직이거나 넘치지 않는다.
    const clear = () => {
      el.style.height = "";
      delete el.dataset.none;
    };
    const fit = () => {
      clear();
      if (window.innerWidth >= 900) return;
      const full = el.offsetHeight;
      const over = document.documentElement.scrollHeight - window.innerHeight;
      if (full - over - BRIEFING_ROOM >= 90) el.style.height = `${full - Math.max(0, over) - BRIEFING_ROOM}px`;
      else if (over <= 0 || over > full + 60) return;
      else if (full - over >= 64) el.style.height = `${full - over}px`;
      else el.dataset.none = "";
    };
    fit();
    // 너비가 바뀔 때(화면을 돌릴 때)만 다시 맞춘다 — 주소창이 접히며 높이만 바뀔 때 그림이 출렁이지 않게.
    let width = window.innerWidth;
    const turned = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      fit();
    };
    window.addEventListener("resize", turned);
    const mounted = mountStage(el, again.current!, uncovered());
    stage.current = mounted;
    return () => {
      mounted.stop();
      stage.current = null;
      shown.current = null;
      window.removeEventListener("resize", turned);
      clear();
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
