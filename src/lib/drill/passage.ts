"use client";

// 고르는 길의 앞뒤(UX D-178) — "방금 어느 화면에서 왔나"를 새 화면이 붙는 그 순간에만 알려 준다.
// 화면의 뒤로 단추 · 휴대폰의 뒤로 가기 · 앱 안 이동을 가리지 않고 맞는다: React는 옛 화면을 떼고 새 화면을 붙이는 일을 한 번에 하므로,
// 떠난 화면의 정리 함수가 적은 값은 바로 이어 붙는 화면만 읽는다(그 뒤에는 지운다). 새로고침 · 주소로 바로 들어오면 값이 없다.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { stillScreen } from "../motion/screenHold";

export type PickStep = "type" | "who" | "voice" | "list" | "level";

let left: PickStep | null = null;
let still: ReturnType<typeof stillScreen> = null;
let popped = false; // 뒤로(단추 · 휴대폰 · 밀기)로 떠나는 중 — 이때만 떠나는 화면을 굳혀 둔다
let swiped = false;
const forget = () => {
  left = still = null;
  popped = swiped = false;
};
// 화면을 바꾸는 라우터의 popstate보다 먼저 적는다 — 이 파일은 src/instrumentation-client.ts가 앱보다 먼저 부른다.
if (typeof window !== "undefined") {
  window.addEventListener(
    "popstate",
    (event) => {
      popped = true;
      swiped = event.hasUAVisualTransition === true; // 이 값이 없는 브라우저에서는 거짓 — 종전대로 장면을 튼다
    },
    true,
  );
}

/** 뒤로 온 그 순간: 브라우저가 이미 움직임을 보여 줬나(가장자리 밀기) · 떠난 화면의 굳힌 모습. `usePassage`의 값과 같은 때에만 읽힌다. */
export const popNow = () => ({ swiped, still });

/** 이 화면의 이름을 걸어 두고, 어디서 왔는지 돌려준다. 값은 이 훅보다 **뒤에 적은** layout effect부터 읽을 수 있다. */
export function usePassage(step: PickStep): RefObject<PickStep | null> {
  const from = useRef<PickStep | null>(null);
  const read = useRef(false);
  useLayoutEffect(() => {
    // Strict Mode의 두 번째 붙기에서는 자기 자신이 적은 값이 보인다 — 처음 읽은 값을 지킨다.
    if (!read.current) from.current = left;
    read.current = true;
    queueMicrotask(forget);
    return () => {
      left = step;
      // 아직 화면에서 떼기 전이다. 난이도 → 목록은 제 장면이 있고, 문을 지나던 중(.fly)이면 굳히는 0.1초 사이에 화면이 더 나아가 있어 되돌아가 보인다.
      if (popped && !swiped && step !== "level" && !document.querySelector(".page-enter .fly")) still ??= stillScreen();
      queueMicrotask(forget);
    };
  }, [step]);
  return from;
}

/** 목록에서 고른 줄과 그때의 스크롤 자리 — 난이도에서 돌아오면 그 자리에서 이어 본다. */
let picked = { id: "", y: 0 };
export const rememberPick = (id: string, y: number) => {
  picked = { id, y };
};
export const lastPick = () => picked;
