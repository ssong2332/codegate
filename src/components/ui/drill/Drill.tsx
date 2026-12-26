"use client";

// 대피 훈련 화면의 껍데기(UX D-178) — 새 디자인의 화면은 모두 이 안에 그린다. 여기 밖에는 drill.css가 한 규칙도 닿지 않는다.
//   ① 붙는 순간 앞 화면의 덮개를 걷는다(D-180 `screenHold.ts`) — 그래서 **보여 줄 것이 생겼을 때만** 그린다(확인 중에는 종전대로 null).
//   ② 화면이 따로 소리를 부르지 않은 누름에 기본 소리를 낸다(D-179).
import { useLayoutEffect, type HTMLAttributes } from "react";
import { releaseHold } from "@/lib/motion/screenHold";
import { sndTap, sndWarm } from "@/lib/drill/snd";

export default function Drill({
  className = "",
  themeColor,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  /** 브라우저 주소창 색(원본의 `<meta name="theme-color">`) — 초록 방이면 "#004A2B". */
  themeColor?: string;
}) {
  useLayoutEffect(() => releaseHold(), []);
  return (
    <div
      {...rest}
      className={`drill ${className}`}
      onPointerDownCapture={sndWarm}
      onClickCapture={(event) => sndTap(event.target as Element)}
    >
      {themeColor && <meta name="theme-color" content={themeColor} />}
      {children}
    </div>
  );
}
