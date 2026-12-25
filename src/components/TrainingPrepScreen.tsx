"use client";

// 준비 화면(UX D-141 (5) · D-143 · §97.7 · §100 → D-176 확정 시안) — 난이도 화면에서 시작을 누른 뒤 세션이 만들어지는 동안
// (createSession 대기) 화면 전체에 그린다. 세션 전 화면이다(훈련 화면 아님 — 통화 · 메신저는 무변경).
// 짙은 남색 바탕 · 큰 제목 · **실제 준비 단계 3줄**(서버가 끝낸 단계만 손으로 그은 체크 — 스트리밍 신호 · 최종 응답) ·
// 시나리오 유형에 맞춘 예방 요령(5초마다 교체 · §100.5) · 오래 걸릴 때만 안심 문구(D-134 SESSION_PREP_HINTS).
// ⛔ 경과 초 · 예상 시간 · 진행률 · 퍼센트 · "1/3" 표기 금지(D-143 · D-134). 시간이 지났다고 체크하지 않는다.
import { useEffect, useRef, useState } from "react";
import { useLoadingHint } from "@/components/ui/LoadingStatus";
import { SESSION_PREP_HINTS } from "@/lib/motion/routeMotion";
import {
  prepAnnouncement,
  prepStepState,
  prepStepsFor,
  prepTipIndex,
  prepTipsFor,
  slowPrepHints,
} from "@/lib/design/e2Prep";

const SLOW_HINTS = slowPrepHints(SESSION_PREP_HINTS);

export default function TrainingPrepScreen({
  meta,
  scenarioId,
  channel,
  doneCount,
}: {
  /** 유형 · 시나리오 · 난이도 한 줄 */
  meta: string;
  /** 요령을 시나리오의 사칭 유형에 맞춰 고른다(§100.5). */
  scenarioId: string;
  channel: "voice" | "messenger";
  /** 서버가 실제로 끝낸 준비 단계 수(앞에서부터 — `advancePrepDone`). */
  doneCount: number;
}) {
  const [tipElapsed, setTipElapsed] = useState(0);
  const hint = useLoadingHint(SLOW_HINTS);
  // 리뷰 Major — 누른 시작 버튼이 사라져 포커스가 길을 잃지 않게 제목으로 옮긴다(낭독: "훈련을 준비하고 있어요").
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // 예방 요령을 돌리는 데만 쓴다(화면에 시간을 그리지 않는다).
  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setTipElapsed(Date.now() - startedAt), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const steps = prepStepsFor(channel);
  const tips = prepTipsFor(scenarioId, channel);
  const tip = tips[prepTipIndex(tipElapsed, tips.length)];

  return (
    <main className="flex min-h-dvh flex-col bg-deep text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-[22px] pt-6 pb-[calc(env(safe-area-inset-bottom)+22px)] [word-break:keep-all]">
        <p className="text-[16px] leading-[1.5] text-dusk-sub">{meta}</p>
        <div className="flex flex-1 flex-col justify-center py-6">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-body text-[40px] leading-[1.26] font-bold tracking-[-0.05em] outline-none [@media(max-height:740px)]:text-[33px]"
          >
            훈련을 <br />
            준비하고 있어요
          </h1>
          {/* 단계 변화 낭독 — 라이브 영역은 처음부터 두고 안쪽 문구만 바꾼다(방금 끝난 단계 + 지금 하는 단계). */}
          <p role="status" aria-live="polite" className="sr-only">
            {prepAnnouncement(steps, doneCount)}
          </p>
          <ol className="mt-8 flex flex-col gap-[15px] text-[19px] leading-[1.45] tracking-[-0.02em]" aria-label="준비 단계">
            {steps.map((step, index) => {
              const state = prepStepState(index, doneCount);
              return (
                <li key={step.stage} className="flex items-center gap-[13px]">
                  {/* 끝난 단계 = 손으로 그은 체크 · 지금 하는 단계 = 도는 호(D-144) · 기다리는 단계 = 빈 자리 + 옅은 글자. */}
                  <span aria-hidden="true" className="relative h-[26px] w-[26px] shrink-0">
                    {state === "done" ? (
                      <svg viewBox="0 0 24 24" className="hand-check" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <path pathLength="1" d="M4 13.5c2 1.5 3.5 3.2 5 5.5C12 12.5 15.5 8 20.5 4.5" />
                      </svg>
                    ) : state === "active" ? (
                      <span className="prep-spin absolute inset-[2px] rounded-full border-2 border-white/25 border-t-white border-r-white" />
                    ) : null}
                  </span>
                  <span className={state === "waiting" ? "text-dusk-sub" : state === "active" ? "font-bold" : ""}>
                    {state === "done" ? step.done : state === "active" ? step.active : step.waiting}
                    <span className="sr-only">{state === "done" ? " — 끝남" : state === "active" ? " — 하는 중" : " — 기다리는 중"}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          {/* 오래 걸릴 때만(8초 · 20초) 안심 문구. 자리는 미리 잡아 둔다(나타날 때 글이 밀리지 않게). */}
          <p role="status" aria-live="polite" className="mt-6 min-h-[54px] text-[17px] leading-[1.6] text-dusk-sub">
            {hint && (
              <span key={hint} className="motion-reveal block">
                {hint}
              </span>
            )}
          </p>
        </div>
        <div className="min-h-[108px] border-t border-dusk-line pt-4">
          <b className="block text-[16px] font-semibold text-dusk-sub">알아두면 좋아요</b>
          <p key={tip} className="motion-reveal mt-1 text-[18px] leading-[1.55]">
            {tip}
          </p>
        </div>
      </div>
    </main>
  );
}
