"use client";

// T-BACK1 판정표 BK2 · BK3 — 뒤로가기로 훈련을 벗어나려 할 때 한 번 묻는 확인 창.
// 기본 포커스 = [계속하기](실수로 끝내지 않게). Esc = 계속하기. Tab은 두 버튼 사이만 돈다. 닫히면 열기 전 포커스로 돌아간다.
// 세션 컴포넌트의 형제 노드로만 그린다(통화 세션 언마운트 금지 — 위 `<main>` 주석 G10).
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui";

export default function LeaveTrainingDialog({ open, onKeepGoing, onLeave }: { open: boolean; onKeepGoing: () => void; onLeave: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const keepGoingRef = useRef(onKeepGoing);
  useEffect(() => {
    keepGoingRef.current = onKeepGoing;
  });

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const keep = () => boxRef.current?.querySelector<HTMLButtonElement>("[data-keep]") ?? null;
    const leave = () => boxRef.current?.querySelector<HTMLButtonElement>("[data-leave]") ?? null;
    keep()?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        keepGoingRef.current();
      } else if (event.key === "Tab") {
        const first = keep();
        const last = leave();
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 p-4 sm:items-center" data-leave-training="">
      <div
        ref={boxRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-training-title"
        aria-describedby="leave-training-desc"
        className="w-full max-w-sm rounded-[14px] bg-surface p-5 text-ink shadow-xl"
      >
        <h2 id="leave-training-title" className="text-xl font-bold">
          훈련을 그만둘까요?
        </h2>
        <p id="leave-training-desc" className="mt-2 text-base">
          지금 끝내면 여기까지의 훈련 결과를 보여 드려요.
        </p>
        <div className="mt-5 flex flex-col gap-3">
          <Button data-keep="" type="button" onClick={onKeepGoing}>
            계속하기
          </Button>
          <Button data-leave="" type="button" variant="secondary" onClick={onLeave}>
            끝내기
          </Button>
        </div>
      </div>
    </div>
  );
}
