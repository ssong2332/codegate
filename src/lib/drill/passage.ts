"use client";

// 고르는 길의 앞뒤(UX D-178) — "방금 어느 화면에서 왔나"를 새 화면이 붙는 그 순간에만 알려 준다.
// 화면의 뒤로 단추 · 휴대폰의 뒤로 가기 · 앱 안 이동을 가리지 않고 맞는다: React는 옛 화면을 떼고 새 화면을 붙이는 일을 한 번에 하므로,
// 떠난 화면의 정리 함수가 적은 값은 바로 이어 붙는 화면만 읽는다(그 뒤에는 지운다). 새로고침 · 주소로 바로 들어오면 값이 없다.
import { useLayoutEffect, useRef, type RefObject } from "react";

export type PickStep = "type" | "who" | "voice" | "list" | "level";

let left: PickStep | null = null;

/** 이 화면의 이름을 걸어 두고, 어디서 왔는지 돌려준다. 값은 이 훅보다 **뒤에 적은** layout effect부터 읽을 수 있다. */
export function usePassage(step: PickStep): RefObject<PickStep | null> {
  const from = useRef<PickStep | null>(null);
  const read = useRef(false);
  useLayoutEffect(() => {
    // Strict Mode의 두 번째 붙기에서는 자기 자신이 적은 값이 보인다 — 처음 읽은 값을 지킨다.
    if (!read.current) from.current = left;
    read.current = true;
    return () => {
      left = step;
      queueMicrotask(() => {
        left = null;
      });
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
