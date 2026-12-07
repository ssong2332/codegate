"use client";
// 첫 화면 히어로 휴대폰 예고편(시안 A 채택 · 사용자 결정 2026-12-07).
// 걸려 오는 전화(약 2.8초) → 통화 중 사기범 대사 2줄 → "여기서 속을 뻔합니다" 짚음. 수사기관 사칭 1장면.
// 한 번만 돌고 마지막 장면에 멈춘다(무한 반복 0 · WCAG 2.2.2) — 멈추기 / 다시 보기 단추. 깜빡임 0.
// 바탕(애니메이션 없는) 상태 = 마지막 장면 → reduced-motion · CSS 미적용이어도 대사와 짚음이 다 보인다(motion.css .ct-*).
// 대사 = institutionalImpersonation.ts deepvoiceLines line-1 · line-3, 번호 = 같은 파일 callerLabel(배정 불가 꼴),
// 짚음 문장 = 리포트 교육 문구(authorityVoice) 원문. 장식이라 aria-hidden — 스크린리더는 sr-only 한 문장만 읽는다.
// 글자는 장식이어도 14px 이상. 높이가 낮은 화면(≤ 700px)에서는 첫 대사를 빼 둘째 대사 · 짚음이 잘리지 않게 한다(.ct-line-1).
import { useState } from "react";
import { LineIcon } from "./ui";

const CALLER = "02-0678-2718";
const LINES = [
  "안녕하십니까, 수사관입니다. 본인 명의 계좌가 범죄에 연루되어 확인이 필요합니다.",
  "협조하지 않으시면 불이익이 있을 수 있습니다. 지금 통화를 끊지 말고 계속 진행해 주십시오.",
] as const;
const CALLOUT = "전화로 신원(경찰·기관 등)을 주장해도 그 자리에서 믿지 말고, 공식 대표번호로 직접 걸어 확인하세요.";

export default function CallTrailer({ className = "" }: { className?: string }) {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<"playing" | "paused" | "done">("playing");
  return (
    <div className={`relative flex flex-col items-center ${className}`}>
      <p className="sr-only">
        예시 화면: 모르는 번호로 전화가 걸려 오고, 수사관이라는 사람이 계좌가 범죄에 연루됐다며 통화를 끊지 말라고 합니다. 이때 전화를 끊고 공식 대표번호로 직접 확인해야 합니다.
      </p>
      <div className="relative">
      <div
        key={run}
        aria-hidden="true"
        className={`relative h-[clamp(250px,calc(100svh-330px),470px)] w-[min(80vw,300px)] overflow-hidden rounded-[34px] border-[6px] border-ink bg-ink shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] md:h-[400px] md:w-[310px] ${state === "paused" ? "ct-paused" : ""}`}
      >
        {/* 통화 중(바탕 = 마지막 장면) */}
        <div className="absolute inset-0 flex flex-col bg-deep px-3 pt-4 pb-3 text-white">
          <p className="text-center text-[16px] font-bold tracking-wide">
            {CALLER} <span className="text-[14px] font-normal text-brand-tint">· 00:41</span>
          </p>
          <div className="mt-2 flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden">
            {LINES.map((line, i) => (
              <p key={line} className={`ct-in ct-line-${i + 1} rounded-[12px] rounded-tl-[3px] bg-white/12 px-3 py-2 text-[14px] leading-[1.5] [word-break:keep-all]`}>
                {line}
              </p>
            ))}
            <div className="ct-in ct-callout rounded-[12px] bg-sand px-3 py-2 text-ink" onAnimationEnd={() => setState("done")}>
              <p className="flex items-center gap-1.5 text-[15px] font-bold">
                <LineIcon name="alert" size={17} />
                여기서 속을 뻔합니다
              </p>
              <p className="mt-0.5 text-[14px] leading-[1.5] [word-break:keep-all]">{CALLOUT}</p>
            </div>
          </div>
        </div>
        {/* 걸려 오는 전화 — 처음 2.8초만 보이고 사라진다(바탕은 숨김) */}
        <div className="ct-ring absolute inset-0 flex flex-col items-center bg-deep px-3 pt-9 pb-6 text-white">
          <p className="text-[14px] text-brand-tint">휴대전화 수신</p>
          <p className="mt-1 text-[22px] font-bold tracking-wide">{CALLER}</p>
          <p className="text-[14px] text-brand-tint">저장되지 않은 번호</p>
          <div className="relative mt-7 grid size-[72px] place-items-center">
            <span className="ct-pulse absolute inset-0 rounded-full border-2 border-sand" />
            <span className="relative grid size-full place-items-center rounded-full bg-sand text-ink">
              <LineIcon name="phone" size={30} />
            </span>
          </div>
          <div className="mt-auto flex w-full justify-around">
            <span className="grid size-12 place-items-center rounded-full bg-danger text-white">
              <LineIcon name="phone" size={22} className="rotate-[135deg]" />
            </span>
            <span className="grid size-12 place-items-center rounded-full bg-success text-white">
              <LineIcon name="phone" size={22} />
            </span>
          </div>
        </div>
      </div>
      {/* 멈추기 · 이어 보기 · 다시 보기 — 휴대폰 화면 오른쪽 위 빈 모서리(번호 줄 옆)에 48px 단추. 장식 화면 밖 형제라 읽고 누를 수 있다. */}
      <button
        type="button"
        onClick={() => {
          if (state === "done") {
            setRun((n) => n + 1);
            setState("playing");
          } else setState(state === "playing" ? "paused" : "playing");
        }}
        aria-label={state === "done" ? "예시 화면 다시 보기" : state === "playing" ? "예시 화면 멈추기" : "예시 화면 이어 보기"}
        className="absolute top-[6px] right-[6px] grid size-12 place-items-center rounded-full text-white focus-visible:outline-[3px] focus-visible:outline-sand motion-reduce:hidden"
      >
        <span className="grid size-8 place-items-center rounded-full bg-white/15">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            {state === "playing" ? (
              <path d="M4 3h3v10H4zM9 3h3v10H9z" />
            ) : state === "paused" ? (
              <path d="M5 3l8 5-8 5z" />
            ) : (
              <path d="M3.2 6.5A5 5 0 1 1 3 9.5M3 2.8v3.7h3.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </span>
      </button>
      </div>
    </div>
  );
}
