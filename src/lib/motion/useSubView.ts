"use client";

// UX D-188 — 주소는 그대로 두고 화면 안에서 단계 · 아래 화면으로 들어간다. 들어갈 때 history에 한 칸을 쌓아, 휴대폰의 뒤로가기가 화면을 떠나지 않고 앞 단계로 돌아간다.
import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "drillView";
const viewOf = (state: unknown) => (state as Record<string, string> | null)?.[KEY];

/** `first` = 처음 보일 단계. `back(prev)`는 쌓은 칸이 없으면(중간 단계에서 시작한 때) `prev`로 바꾸기만 한다. */
export function useSubView<T extends string>(first: T) {
  const [view, setView] = useState<T>(first);
  const base = useRef<T>(first);
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      setView((viewOf(event.state) as T | undefined) ?? base.current);
      window.scrollTo(0, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((to: T) => {
    window.history.pushState({ ...window.history.state, [KEY]: to }, "");
    setView(to);
    window.scrollTo(0, 0);
  }, []);
  const back = useCallback((prev: T) => {
    if (viewOf(window.history.state)) window.history.back();
    else {
      base.current = prev;
      setView(prev);
      window.scrollTo(0, 0);
    }
  }, []);
  return { view, go, back };
}
