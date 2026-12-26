"use client";

// 준비 · 지금부터 훈련 · 시작 전 안내가 함께 쓰는 초록 방(UX D-178) — 가운데 선 전화, 준비가 끝날 때마다 하나씩 켜지는 등 셋.
// 전화의 모양은 이 기기의 화면 모양(iOS형 · One UI형)이고, 바뀌면 제자리에서 돈다(`readyTurn.ts`). ⛔ 여기서는 소리를 내지 않는다(통화 화면 앞).
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { DeviceSkin } from "@/lib/phone/deviceSkin";
import { READY_IMG, mountReadyTurn, type ReadySkin } from "./readyTurn";
import "@/app/scenarios/ready.css";

export default function ReadyRoom({
  skin,
  lit,
  turnable = false,
  bar,
  children,
}: {
  /** 삼성 밖의 안드로이드("default")는 전용 모양이 없어 iOS형으로 세운다(원본과 같다). */
  skin: DeviceSkin;
  /** 켜진 등의 수(0~3) — 그다음 하나는 숨 쉰다 */
  lit: number;
  /** 이 화면에서 모양을 바꿀 수 있다 — 도는 장을 미리 받는다 */
  turnable?: boolean;
  /** 머리줄(훈련 종료) */
  bar?: ReactNode;
  /** 제목(h1) */
  children: ReactNode;
}) {
  const facing: ReadySkin = skin === "samsung" ? "samsung" : "ios";
  const [first] = useState(facing); // 그 뒤의 그림은 도는 스크립트가 갈아 끼운다
  const room = useRef<HTMLDivElement>(null);
  const turner = useRef<ReturnType<typeof mountReadyTurn>>(null);

  useLayoutEffect(() => {
    const mounted = mountReadyTurn(room.current!, first);
    turner.current = mounted;
    return () => {
      mounted.stop();
      turner.current = null;
    };
  }, [first]);
  useLayoutEffect(() => {
    if (turnable) turner.current?.load();
  }, [turnable]);
  useLayoutEffect(() => {
    void turner.current?.turn(facing);
  }, [facing]);

  const src = READY_IMG[first];
  /* eslint-disable @next/next/no-img-element -- 정적 export(unoptimized) + 장면이 크기 · 자리를 직접 정한다 */
  return (
    <header className="r room">
      {bar ?? <div className="bar" />}
      {children}
      <div className="sc" aria-hidden="true">
        <div ref={room}>
          <img data-layer="room" src={src.room} alt="" />
          {[0, 1, 2].map((i) => (
            <img key={i} data-layer="lamps" className={`lamp l${i}${i < lit ? " on" : i === lit ? " now" : ""}`} src={src.lamps} alt="" />
          ))}
          <img data-layer="on" className="lit" src={src.on} alt="" />
          <div className="lock" />
        </div>
      </div>
    </header>
  );
  /* eslint-enable @next/next/no-img-element */
}
