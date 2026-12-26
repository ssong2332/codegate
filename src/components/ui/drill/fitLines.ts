"use client";

// 한 줄로 묶은 큰 제목(줄마다 `<span>` + `white-space: nowrap`)이 화면보다 넓으면 넘치는 만큼 글자를 줄인다(UX D-178).
// 웹 글꼴이 늦거나 막히면 기기 글꼴이 더 넓어 잘리기 때문이다 — 처음 · 글꼴이 온 뒤 · 창 크기가 바뀔 때 다시 잰다.
import { useLayoutEffect, type RefObject } from "react";

export function fitLines(heading: HTMLElement): void {
  heading.style.fontSize = "";
  const style = getComputedStyle(heading);
  const room = heading.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const widest = Math.max(
    ...Array.from(heading.children, (line) => {
      const range = document.createRange();
      range.selectNodeContents(line);
      return range.getBoundingClientRect().width;
    }),
  );
  if (widest > room) heading.style.fontSize = `${((parseFloat(style.fontSize) * room) / widest) * 0.995}px`;
}

/** 제목이 그려진 뒤 맞춘다. 글이 바뀌면 `key`를 바꿔 다시 잰다. */
export function useFitLines(ref: RefObject<HTMLElement | null>, key?: unknown): void {
  useLayoutEffect(() => {
    const fit = () => {
      if (ref.current) fitLines(ref.current);
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [ref, key]);
}
