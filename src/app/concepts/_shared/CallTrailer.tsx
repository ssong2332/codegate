"use client";
// 시안 A — 히어로 휴대폰 예고편. 걸려 오는 전화(약 2.6초) → 통화 중 사기범 대사 2줄 → "여기서 속을 뻔합니다" 짚음.
// 한 번만 돌고 마지막 장면에 멈춘다(무한 반복 0 · WCAG 2.2.2) — 멈추기 / 다시 보기 단추. 깜빡임 0.
// 바탕(애니메이션 없는) 상태 = 마지막 장면 → reduced-motion · CSS 미적용이어도 대사와 짚음이 다 보인다.
// 대사 = institutionalImpersonation.ts deepvoiceLines line-1 · line-3, 번호 = 같은 파일 callerLabel(배정 불가 꼴),
// 짚음 문장 = 리포트 교육 문구(authorityVoice) 원문. 장식이라 aria-hidden — 스크린리더는 sr-only 한 문장만 읽는다.
import { useState } from "react";
import { LineIcon } from "@/components/ui";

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
      <div
        key={run}
        aria-hidden="true"
        className={`ct-root relative h-[clamp(250px,calc(100svh-345px),480px)] w-[min(76vw,290px)] md:h-[520px] md:w-[300px] overflow-hidden rounded-[34px] border-[6px] border-ink bg-ink shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] ${state === "paused" ? "ct-paused" : ""}`}
      >
        {/* 통화 중(바탕 = 마지막 장면) */}
        <div className="absolute inset-0 flex flex-col bg-deep px-3 pt-5 pb-3 text-white">
          <p className="text-center text-[12px] text-brand-tint">통화 중 · 00:41</p>
          <p className="mt-0.5 text-center text-[17px] font-bold tracking-wide">{CALLER}</p>
          <div className="mt-3 flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden">
            {LINES.map((line, i) => (
              <p key={line} className={`ct-in ct-line-${i + 1} rounded-[12px] rounded-tl-[3px] bg-white/12 px-2.5 py-2 text-[12.5px] leading-[1.5] [word-break:keep-all]`}>
                {line}
              </p>
            ))}
            <div
              className="ct-in ct-callout rounded-[12px] bg-sand px-2.5 py-2 text-ink"
              onAnimationEnd={() => setState("done")}
            >
              <p className="flex items-center gap-1.5 text-[13.5px] font-bold">
                <LineIcon name="alert" size={16} />
                여기서 속을 뻔합니다
              </p>
              <p className="mt-0.5 text-[12px] leading-[1.5] [word-break:keep-all]">{CALLOUT}</p>
            </div>
          </div>
        </div>
        {/* 걸려 오는 전화 — 처음 2.6초만 보이고 사라진다(바탕은 숨김) */}
        <div className="ct-ring absolute inset-0 flex flex-col items-center bg-deep px-3 pt-10 pb-6 text-white">
          <p className="text-[13px] text-brand-tint">휴대전화 수신</p>
          <p className="mt-1 text-[22px] font-bold tracking-wide">{CALLER}</p>
          <p className="text-[12px] text-brand-tint">저장되지 않은 번호</p>
          <div className="relative mt-8 grid size-[72px] place-items-center">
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
      <button
        type="button"
        onClick={() => {
          if (state === "done") {
            setRun((n) => n + 1);
            setState("playing");
          } else setState(state === "playing" ? "paused" : "playing");
        }}
        aria-label={state === "done" ? "예시 화면 다시 보기" : state === "playing" ? "예시 화면 멈추기" : "예시 화면 이어 보기"}
        className="absolute right-0 bottom-0 md:static md:mt-1 inline-flex min-h-[48px] min-w-[48px] items-center justify-center px-1 text-[16px] font-semibold text-white underline underline-offset-4 motion-reduce:hidden"
      >
        {state === "done" ? "다시 보기" : state === "playing" ? "멈추기" : "이어 보기"}
      </button>
    </div>
  );
}
