"use client";

// T-BACK1 — 뒤로가기 가드 훅(판정은 `backGuard.ts` 표 BK). 겹친 화면은 `useBackLayer`로 등록하고, 화면 하나(통화 · 메신저)가
// `useBackGuard`로 가드를 켠다. 켜는 순간 history에 가드 항목 하나를 쌓고, 뒤로가기(popstate)마다 그 항목을 다시 쌓아 화면을 벗어나지 않게 한다.
import { useCallback, useEffect, useRef, useState } from "react";
import { BACK_GUARD_STATE_KEY, closeTopBackLayer, decideBack, backLayerCount, registerBackLayer } from "./backGuard";

/** 겹친 화면이 열려 있는 동안 등록한다 — 뒤로가기가 `close`를 부른다(BK1). `close`는 최신 함수를 쓴다. */
export function useBackLayer(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    return registerBackLayer(() => closeRef.current());
  }, [open]);
}

export type BackGuardOptions = {
  /** 가드를 켠다(통화 · 준비 · 메신저 진행 중). 화면 수명 동안 안정된 값이어야 한다(껐다 켜면 항목이 또 쌓인다). */
  active: boolean;
  /** 통화가 이미 끝난 셸(BK8) — 확인 없이 `onProceed`. */
  callEnded?: boolean;
  /** 확인 창 [끝내기] = 그 화면의 훈련 종료 버튼과 같은 경로. */
  onLeave: () => void;
  /** BK8 — "결과 확인하러 가기"와 같은 경로. */
  onProceed?: () => void;
};

export function useBackGuard({ active, callEnded = false, onLeave, onProceed }: BackGuardOptions) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const live = useRef({ confirmOpen, callEnded, onLeave, onProceed });
  useEffect(() => {
    live.current = { confirmOpen, callEnded, onLeave, onProceed };
  });
  const pushed = useRef(false);
  const released = useRef(false);
  const releasing = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!active) return;
    // 같은 화면 인스턴스에서는 한 번만 쌓는다(개발 모드 strict 이중 실행 방지).
    if (!pushed.current) {
      window.history.pushState({ [BACK_GUARD_STATE_KEY]: true }, "");
      pushed.current = true;
    }
    const onPop = () => {
      if (released.current) return;
      // 가드 항목을 다시 쌓아 둔다 — 어떤 판정이든 화면은 그대로다.
      window.history.pushState({ [BACK_GUARD_STATE_KEY]: true }, "");
      const s = live.current;
      const action = decideBack({ layerCount: backLayerCount(), confirmOpen: s.confirmOpen, callEnded: s.callEnded });
      if (action === "close_layer") closeTopBackLayer();
      else if (action === "dismiss_confirm") setConfirmOpen(false);
      else if (action === "proceed_to_result") (s.onProceed ?? s.onLeave)();
      else setConfirmOpen(true);
    };
    // BK4 — 새로고침 · 탭 닫기. 문구는 브라우저 기본이다(맞춤 문구는 무시된다).
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (released.current || live.current.callEnded) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active]);

  /** BK5 — 결과로 나가기 직전에 부른다: 쌓아 둔 가드 항목을 한 칸 걷어(가드 꺼짐) 뒤로가기가 끝난 화면으로 돌아오지 않게 한다. 호출 뒤 `router.replace`. */
  const release = useCallback((): Promise<void> => {
    if (releasing.current) return releasing.current;
    released.current = true;
    releasing.current = new Promise<void>((resolve) => {
      const state = window.history.state as Record<string, unknown> | null;
      if (!pushed.current || !state || state[BACK_GUARD_STATE_KEY] !== true) {
        resolve();
        return;
      }
      // shortcut: popstate가 안 오면 500ms 뒤 그냥 진행(이동이 멈추는 것보다 항목이 하나 남는 편이 낫다).
      const timer = window.setTimeout(done, 500);
      function done() {
        window.clearTimeout(timer);
        window.removeEventListener("popstate", done);
        resolve();
      }
      window.addEventListener("popstate", done);
      window.history.back();
    });
    return releasing.current;
  }, []);

  const keepGoing = useCallback(() => setConfirmOpen(false), []);
  const leave = useCallback(() => {
    setConfirmOpen(false);
    live.current.onLeave();
  }, []);

  return { confirmOpen, keepGoing, leave, release };
}
