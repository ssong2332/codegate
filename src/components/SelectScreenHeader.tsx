"use client";

// 고르는 화면 머리(UX D-141 (1)(2) → D-173 확정 시안) — 유형 · 체험/보내기 · 방식 · 시나리오 · 난이도 공용.
// 뒤로(48px 화살표) · 고른 시나리오 이름(선택) · 본문 서체 31px 화면 제목(keep-all) · 짧은 안내.
// 단계 표시(P-12 #2)는 화면 낭독에만 둔다 — 눈에는 제목 한 줄만 보인다(D-173).
// 뒤로는 기본 `router.back()`(브라우저 뒤로가기와 같은 단계 — P-12). 목적지가 정해진 화면만 `onBack`을 넘긴다.
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LineIcon } from "@/components/ui";

export default function SelectScreenHeader({
  step,
  title,
  name,
  children,
  onBack,
}: {
  /** 지금까지의 선택 경로 + 현재 단계(글자 — 낭독 전용) */
  step: ReactNode;
  title: ReactNode;
  /** 뒤로 옆에 보이는 이름(고른 시나리오) */
  name?: ReactNode;
  /** 제목 아래 안내(선택) */
  children?: ReactNode;
  onBack?: () => void;
}) {
  const router = useRouter();
  return (
    <header className="flex flex-col px-[22px] pt-1.5 pb-4 [word-break:keep-all]">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          aria-label="뒤로"
          onClick={onBack ?? (() => router.back())}
          className="-ml-3 grid h-12 w-12 shrink-0 place-items-center rounded-[8px] text-ink hover:bg-neutral-tint"
        >
          <LineIcon name="back" size={28} />
        </button>
        {name && <p className="text-[18px] font-semibold leading-[1.35] tracking-[-0.02em]">{name}</p>}
      </div>
      <p className="sr-only" aria-current="step">
        {step}
      </p>
      <h1 className="font-body text-[31px] leading-[1.28] font-bold tracking-[-0.04em] text-ink [@media(max-height:740px)]:text-[27px]">
        {title}
      </h1>
      {children && <div className="mt-1.5 flex flex-col gap-2 text-[17px] leading-[1.55] text-ink-sub">{children}</div>}
    </header>
  );
}
