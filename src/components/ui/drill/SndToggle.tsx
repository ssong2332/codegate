"use client";

// 화면 소리 켜고 끄기(UX D-179) — 내 기록 화면(/me)에 둔다. 이 기기에만 저장한다. 문구는 확정 원본 `me.html` 그대로.
import { useSyncExternalStore } from "react";
import { sndOn, sndSet, sndSubscribe } from "@/lib/drill/snd";

export default function SndToggle() {
  const on = useSyncExternalStore(sndSubscribe, sndOn, () => true);
  return (
    <label className="set">
      <span>
        화면 소리<small>버튼, 문, 알림 소리입니다. 훈련 통화의 목소리는 이 설정과 상관없이 들립니다.</small>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(event) => sndSet(event.target.checked)} />
    </label>
  );
}
