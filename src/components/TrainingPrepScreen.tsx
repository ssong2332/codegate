"use client";

// 준비 화면(UX D-141 (5) · D-143 · §97.7 · §100 → D-178 확정 시안) — 난이도 화면에서 시작을 누른 뒤 세션이 만들어지는 동안
// (createSession 대기) 화면 전체에 그린다. 세션 전 화면이다(훈련 화면 아님 — 통화 · 메신저는 무변경).
// 초록 방에 선 전화 · **실제 준비 단계 3줄**(서버가 끝낸 단계만 체크하고 등을 켠다 — 스트리밍 신호 · 최종 응답) ·
// 시나리오 유형에 맞춘 예방 요령(5초마다 교체 · §100.5) · 오래 걸릴 때만 안심 문구(D-134 SESSION_PREP_HINTS).
// `board`를 주면 같은 방에서 "지금부터 훈련"(진입 경계 판 · D-141 (5))으로 이어진다 — 방을 새로 그리지 않아 전화가 깜빡이지 않는다.
// ⛔ 경과 초 · 예상 시간 · 진행률 · 퍼센트 · "1/3" 표기 금지(D-143 · D-134). 시간이 지났다고 체크하지 않는다.
import { useEffect, useRef, useState } from "react";
import Drill from "@/components/ui/drill/Drill";
import ReadyRoom from "@/components/ui/drill/ReadyRoom";
import { useLoadingHint } from "@/components/ui/LoadingStatus";
import { SESSION_PREP_HINTS } from "@/lib/motion/routeMotion";
import { snd } from "@/lib/drill/snd";
import { DEVICE_SKIN_STORAGE_KEY, parseStoredDeviceSkin, resolveDeviceSkin, type DeviceSkin } from "@/lib/phone/deviceSkin";
import { detectDeviceSkin } from "@/lib/messenger/detectSkin";
import {
  prepAnnouncement,
  prepStepState,
  prepStepsFor,
  prepTipIndex,
  prepTipsFor,
  slowPrepHints,
} from "@/lib/design/e2Prep";

const SLOW_HINTS = slowPrepHints(SESSION_PREP_HINTS);

/** 이 기기의 화면 모양 — 바로 다음 시작 전 안내의 전화와 같은 모양으로 세운다(표 K와 같은 순서). */
function thisDeviceSkin(): DeviceSkin {
  let stored: DeviceSkin | null = null;
  try {
    stored = parseStoredDeviceSkin(window.localStorage.getItem(DEVICE_SKIN_STORAGE_KEY));
  } catch {
    // 저장소 접근 불가 = 선택 없음
  }
  return resolveDeviceSkin({
    session: null,
    stored,
    detected: detectDeviceSkin({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }),
  }).skin;
}

export default function TrainingPrepScreen({
  meta,
  scenarioId,
  channel,
  doneCount,
  board,
}: {
  /** 유형 · 시나리오 · 난이도 한 줄 */
  meta: string;
  /** 요령을 시나리오의 사칭 유형에 맞춰 고른다(§100.5). */
  scenarioId: string;
  channel: "voice" | "messenger";
  /** 서버가 실제로 끝낸 준비 단계 수(앞에서부터 — `advancePrepDone`). */
  doneCount: number;
  /** 준비가 끝났다 — "지금부터 훈련" 판. `focusOnMount` = 판이 나타나면 제목으로 포커스를 옮겨 바로 읽힌다. */
  board?: { title: string; lines: readonly string[]; onEnter: () => void; focusOnMount: boolean };
}) {
  const [skin] = useState(thisDeviceSkin);
  const [tipElapsed, setTipElapsed] = useState(0);
  const hint = useLoadingHint(SLOW_HINTS);
  // 리뷰 Major — 누른 시작 버튼이 사라져 포커스가 길을 잃지 않게 제목으로 옮긴다(낭독: "훈련을 준비하고 있어요").
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusBoard = board?.focusOnMount === true;
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [focusBoard]);

  // 예방 요령을 돌리는 데만 쓴다(화면에 시간을 그리지 않는다).
  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setTipElapsed(Date.now() - startedAt), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 등이 하나 켜질 때마다 · 다 켜져 판이 뜰 때 소리.
  const heard = useRef(doneCount);
  const boarded = board !== undefined;
  useEffect(() => {
    if (doneCount > heard.current && !boarded) snd("lamp");
    heard.current = doneCount;
  }, [doneCount, boarded]);
  useEffect(() => {
    if (boarded) snd("ready", { at: 260 });
  }, [boarded]);

  const steps = prepStepsFor(channel);
  const tips = prepTipsFor(scenarioId, channel);
  const tip = tips[prepTipIndex(tipElapsed, tips.length)];

  return (
    <Drill className={`s-ready ${board ? "board" : "prep"}`} themeColor="#002814">
      <ReadyRoom skin={skin} lit={board ? 3 : doneCount}>
        <h1 ref={headingRef} tabIndex={-1} className="h-sign">
          {board ? (
            board.title
          ) : (
            <>
              훈련을 <br />
              준비하고 있어요
            </>
          )}
        </h1>
      </ReadyRoom>
      <main className="p">
        {board ? (
          <>
            <div className="wrap">
              <div className="big">
                {board.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
            <div className="foot">
              <div className="wrap">
                <button type="button" className="go" onClick={board.onEnter}>
                  바로 시작
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="wrap">
            <p className="meta">{meta}</p>
            {/* 단계 변화 낭독 — 라이브 영역은 처음부터 두고 안쪽 문구만 바꾼다(방금 끝난 단계 + 지금 하는 단계). */}
            <p role="status" aria-live="polite" className="sr-only">
              {prepAnnouncement(steps, doneCount)}
            </p>
            <ol className="steps" aria-label="준비 단계">
              {steps.map((step, index) => {
                const state = prepStepState(index, doneCount);
                return (
                  <li key={step.stage} className={state === "done" ? "done" : state === "active" ? "now" : ""}>
                    <i aria-hidden="true" />
                    <span>
                      {state === "done" ? step.done : state === "active" ? step.active : step.waiting}
                      <span className="sr-only">{state === "done" ? " — 끝남" : state === "active" ? " — 하는 중" : " — 기다리는 중"}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            {/* 오래 걸릴 때만(8초 · 20초) 안심 문구. 자리는 미리 잡아 둔다(나타날 때 글이 밀리지 않게). */}
            <p role="status" aria-live="polite" className="sub slow">
              {hint}
            </p>
            <div className="tip">
              <b>알아두면 좋아요</b>
              <p>{tip}</p>
            </div>
          </div>
        )}
      </main>
    </Drill>
  );
}
