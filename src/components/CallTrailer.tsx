"use client";
// 첫 화면 히어로 휴대폰 예고편(시안 A 2026-12-07 · 확정 시안 UX D-171 2026-12-25).
// 걸려 오는 전화(짧게 두 번 흔들림) → 번호가 위로 올라가 통화 화면의 번호가 됨 → 사기범 대사 2줄 → "여기서 속을 뻔합니다" 짚음. 수사기관 사칭 1장면.
// ⛔ 거절 · 받기 그림은 두지 않는다 — 거절을 눌러도 통화로 넘어가는 그림이 된다(UX D-171).
// 한 번만 돌고 마지막 장면에 멈춘다(무한 반복 0 · WCAG 2.2.2) — 멈추기 / 다시 보기 단추. 깜빡임 0.
// 바탕(애니메이션 없는) 상태 = 마지막 장면 → reduced-motion · CSS 미적용이어도 대사와 짚음이 다 보인다(motion.css .ct-*).
// 대사 = institutionalImpersonation.ts deepvoiceLines line-1 · line-3, 번호 = 같은 파일 callerLabel(배정 불가 꼴),
// 짚음 문장 = 리포트 교육 문구(authorityVoice) 원문. 장식이라 aria-hidden — 스크린리더는 sr-only 한 문장만 읽는다.
// 휴대폰은 남는 높이를 채우고(내용보다 작아지지 않는다) 아래 끝이 시작 칸 밑으로 들어가 잘려 보인다. 넓은 화면은 온전한 휴대폰.
// 낮은 화면(≤ 720px)은 여백을 줄여 두 대사 · 짚음 · 시작 버튼을 한 화면에 담고, 그래도 안 들어가는 높이(≤ 620px)에서만 첫 대사를 뺀다(.ct-line-1).
// ⚠️ 폰 글꼴은 `font-phone` 클래스가 아니라 변수로 — 그 클래스는 화면 전체를 훈련 화면(color-scheme: light dark)으로 바꾼다(globals.css).
import { useState } from "react";
import { LineIcon } from "./ui";

const CALLER = "02-0678-2718";
const CALLOUT = "전화로 신원(경찰·기관 등)을 주장해도 그 자리에서 믿지 말고, 공식 대표번호로 직접 걸어 확인하세요.";
const BUBBLE = "ct-in mr-4 rounded-[16px] rounded-tl-[4px] bg-white/8 px-3.5 pt-2.5 pb-[11px] [@media(max-height:720px)]:py-2";
// 장면 시각은 재생을 시작할 때의 화면 높이로 고정한다 — 보는 도중 주소창이 접혀 620px을 넘으면 이미 나온 대사가 다시 숨는다(motion.css `--ct-skip`).
const freezeTiming = (phone: HTMLDivElement | null) => phone?.style.setProperty("--ct-skip", getComputedStyle(phone).getPropertyValue("--ct-skip"));
const BUTTON_LABEL = { playing: "멈추기", paused: "이어 보기", done: "다시 보기" } as const;

export default function CallTrailer({ className = "" }: { className?: string }) {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<keyof typeof BUTTON_LABEL>("playing");
  return (
    <div className={`flex flex-col ${className}`}>
      <p className="sr-only">
        예시 화면: 모르는 번호로 전화가 걸려 오고, 수사관이라는 사람이 계좌가 범죄에 연루됐다며 통화를 끊지 말라고 합니다. 이때 전화를 끊고 공식 대표번호로 직접 확인해야 합니다.
      </p>
      {/* 멈추기 · 이어 보기 · 다시 보기 — 모바일은 제목 첫 줄 오른쪽(기준 상자 = page.tsx 히어로 글 · 휴대폰 묶음), 넓은 화면은 휴대폰 위. */}
      <button
        type="button"
        onClick={() => {
          if (state === "done") {
            setRun((n) => n + 1);
            setState("playing");
          } else setState(state === "playing" ? "paused" : "playing");
        }}
        aria-label={`예시 화면 ${BUTTON_LABEL[state]}`}
        className="absolute top-2 right-4 flex min-h-[48px] items-center gap-1.5 px-1.5 text-[16px] font-medium text-dusk-sub focus-visible:outline-[3px] focus-visible:outline-sand motion-reduce:hidden md:static md:self-end"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {state === "playing" ? (
            <path d="M4 3h3v10H4zM9 3h3v10H9z" />
          ) : state === "paused" ? (
            <path d="M5 3l8 5-8 5z" />
          ) : (
            <path d="M3.2 6.5A5 5 0 1 1 3 9.5M3 2.8v3.7h3.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
        {BUTTON_LABEL[state]}
      </button>
      <div
        key={run}
        ref={freezeTiming}
        aria-hidden="true"
        className={`ct-phone relative mx-3.5 -mb-[26px] flex shrink-0 grow flex-col overflow-hidden rounded-t-[36px] border-2 border-b-0 border-dusk-line bg-dusk-panel px-3 pt-[15px] pb-[30px] [@media(max-height:720px)]:pt-2 [font-family:var(--font-phone)] text-[16px] leading-[1.45] tracking-[-0.02em] text-white [word-break:keep-all] min-[380px]:mx-[30px] sm:mx-auto sm:w-[340px] md:mb-0 md:h-[clamp(380px,calc(100svh-300px),480px)] md:rounded-b-[36px] md:border-b-2 md:pb-5 ${state === "paused" ? "ct-paused" : ""}`}
      >
        <p className="ct-number text-center text-[19px] leading-[26px] font-bold tabular-nums">{CALLER}</p>
        <p className="ct-in ct-time text-center leading-[22px] text-dusk-sub tabular-nums">00:41</p>
        <div className="mt-auto flex flex-col gap-[9px] pt-2 [@media(max-height:720px)]:gap-1.5 [@media(max-height:720px)]:pt-1">
          <p className={`${BUBBLE} ct-line-1`}>안녕하십니까, 수사관입니다. 본인 명의 계좌가 범죄에 연루되어 확인이 필요합니다.</p>
          <p className={`${BUBBLE} ct-line-2`}>
            협조하지 않으시면 불이익이 있을 수 있습니다. <span className="pen pen-on-dark pen-draw pb-[0.24em]">지금 통화를 끊지 말고</span> 계속 진행해 주십시오.
          </p>
          <div className="ct-in ct-callout rounded-[6px] bg-surface px-[15px] pt-3 pb-[13px] text-ink [@media(max-height:720px)]:py-2.5">
            <p className="mb-[3px] text-[20px] leading-[1.5] font-bold">
              <span className="pen pen-draw pb-[0.24em]" onAnimationEnd={() => setState("done")}>
                여기서 속을 뻔합니다
              </span>
            </p>
            <p>{CALLOUT}</p>
          </div>
        </div>
        {/* 울리는 동안만 보인다(바탕은 숨김). 번호는 위 통화 화면의 번호 하나가 내려와 있다(.ct-number). */}
        <div className="ct-ring absolute inset-x-0 top-[calc(var(--ct-ry)-44px)] flex flex-col items-center text-dusk-sub">
          <LineIcon name="phone" size={40} className="text-white [&>path]:fill-current" />
          <p className="mt-[64px] text-[17px]">저장되지 않은 번호</p>
        </div>
      </div>
    </div>
  );
}
