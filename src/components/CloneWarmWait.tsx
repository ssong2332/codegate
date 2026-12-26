"use client";

// §143.22 — 챌린지 받는 사람이 동의한 뒤, 복제 목소리 서버가 아직 준비되지 않았을 때 벨(통화 화면) 대신 보는 대기 화면.
// 단계는 서버가 알려 준 실제 단계만 보여 준다(`cloneWarmup.ts` WARM_STAGES · 가짜 진행 막대 0). 준비되면 스스로 벨로 넘어간다.
// 접근성 — 단계가 바뀔 때마다 aria-live로 읽는다 · 단계 점의 움직임은 받은 초대의 CSS(`join.css` — reduced-motion이면 멈춤).
// UX D-178 — 바깥 `Drill`은 받은 초대 화면이 감싼다. UX D-179 — 곧 전화가 울릴 자리라 여기 있는 동안 화면 소리를 내지 않는다.
import { useEffect, useRef, useState } from "react";
import { InviteLogo } from "@/app/challenge/join/InviteRoom";
import { Sign } from "@/components/ui/drill/art";
import { sndMute } from "@/lib/drill/snd";
import {
  WARM_STAGES,
  WARM_WAIT_LIMIT_MS,
  warmStageIndex,
  type CloneWarmup,
  type WarmSnapshot,
} from "@/lib/realtime/cloneWarmup";

/** 처음 켤 때 걸리는 시간(실측 근거 · Architecture §143.22): 콜드 기동 /warm 28.1초(§143.21 전 운영 로그) + 기동 초기화 약 9초 이전
 *  · #624 뒤 콜드 통화의 받기 → 합성 준비 24.4초. 따뜻하면 몇 초. ⛔ 숫자를 바꾸면 근거도 함께 바꾼다. */
export const COLD_START_RANGE_TEXT = "처음 켤 때는 보통 30~45초 걸려요.";

export default function CloneWarmWait({
  warmup,
  displayName,
  onReady,
  onExit,
}: {
  warmup: CloneWarmup;
  displayName: string;
  onReady: () => void;
  onExit: () => void;
}) {
  const [snap, setSnap] = useState<WarmSnapshot>(() => warmup.get());
  const [now, setNow] = useState(() => Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const readyRef = useRef(onReady);
  useEffect(() => {
    readyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    sndMute(true);
    return () => sndMute(false);
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo(0, 0);
    const off = warmup.subscribe(setSnap);
    // 구독 전에 끝났을 수 있다(동의 처리 중 준비 완료) — 지금 값으로 한 번 맞춘다.
    const current = warmup.get();
    if (current.decision === "advance") readyRef.current();
    return () => {
      off();
    };
  }, [warmup]);

  useEffect(() => {
    if (snap.decision === "advance") readyRef.current();
  }, [snap.decision]);

  const waiting = snap.decision === "wait";
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [waiting]);

  const failed = snap.decision === "give-up";
  const current = warmStageIndex(snap.stage);
  const elapsedSec = Math.max(0, Math.floor((now - snap.startedAtMs) / 1000));
  const limitSec = WARM_WAIT_LIMIT_MS / 1000;

  return (
    <main className="waiting">
      <div className="room">
        <InviteLogo room />
        <div className="wrap hd">
          <h1 ref={headingRef} tabIndex={-1} className="h-sign">
            {failed ? (
              <>
                목소리를 준비하지 <br />
                못했어요
              </>
            ) : (
              <>
                목소리를 <br />
                준비하고 있어요
              </>
            )}
          </h1>
          {failed ? (
            <p>서버가 제때 준비되지 않았어요. 다시 시도하거나, 나중에 같은 링크로 다시 들어와 주세요.</p>
          ) : (
            <>
              <p>
                <b>아직 전화가 오지 않았어요.</b> 준비가 끝나면 훈련 전화가 바로 걸려 와요.
              </p>
              <p>
                <b>{displayName}</b>님 목소리로 전화하려고 서버를 켜는 중이에요. 이 화면을 닫지 말고 기다려 주세요.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="side">
        <ol aria-label="준비 단계" className="steps wrap">
          {WARM_STAGES.map((stage, i) => {
            const done = i < current || (i === current && stage.phase === "ready");
            const active = i === current && !done && !failed;
            const stuck = i === current && failed;
            return (
              <li key={stage.phase} className={done ? "ok" : active ? "on" : stuck ? "on no" : undefined} aria-current={active ? "step" : undefined}>
                {stage.phase === "ready" && <Sign color={done ? "#00784A" : "#6A8476"} />}
                {stage.label}
                <span className="sr-only">{done ? " — 완료" : active ? " — 진행 중" : stuck ? " — 멈춤" : " — 대기"}</span>
              </li>
            );
          })}
        </ol>

        {/* 단계가 바뀔 때만 읽힌다(경과 초는 읽지 않는다 — 1초마다 읽으면 소음). */}
        <p role="status" aria-live="polite" className="sr-only">
          {failed ? "목소리를 준비하지 못했어요." : `${WARM_STAGES[current].label}`}
        </p>

        <div className="tail wrap">
          {failed ? (
            <>
              <p role="alert" className="sr-only">
                목소리를 준비하지 못했어요. 다시 시도하거나 나갈 수 있어요.
              </p>
              <button type="button" className="go" onClick={() => warmup.retry()}>
                다시 시도
              </button>
              <button type="button" className="txt ink" style={{ marginTop: 6 }} onClick={onExit}>
                나가기
              </button>
            </>
          ) : (
            <>
              <p>
                <b>{elapsedSec}초</b> 지났어요.{" "}
                {elapsedSec < 45 ? COLD_START_RANGE_TEXT : `조금 더 걸리고 있어요. ${limitSec}초까지 기다려 볼게요.`}
              </p>
              <button type="button" className="txt ink" onClick={onExit}>
                기다리지 않고 나가기
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
