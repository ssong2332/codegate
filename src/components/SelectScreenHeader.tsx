"use client";

// 고르는 화면 머리(UX D-178) — 유형 · 체험/보내기 · 방식 · 시나리오 · 난이도 공용. 머리줄(뒤로 · 고른 시나리오 이름 · 오른쪽 하나)과 제목.
// 단계 표시(P-12 #2)는 화면 낭독에만 둔다 — 눈에는 제목 한 줄만 보인다(D-173).
// 뒤로는 기본 `router.back()`(브라우저 뒤로가기와 같은 단계 — P-12). 목적지가 정해진 화면만 `onBack`을 넘긴다.
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { DrillBar } from "@/components/ui/drill/parts";

export default function SelectScreenHeader({
  step,
  title,
  name,
  children,
  onBack,
  right,
}: {
  /** 지금까지의 선택 경로 + 현재 단계(글자 — 낭독 전용) */
  step: ReactNode;
  title: ReactNode;
  /** 뒤로 옆에 보이는 이름(고른 시나리오) */
  name?: ReactNode;
  /** 제목 아래 안내(선택 — 한 문단) */
  children?: ReactNode;
  onBack?: () => void;
  /** 머리줄 오른쪽 하나(화면 안 목록) */
  right?: ReactNode;
}) {
  const router = useRouter();
  return (
    <>
      <DrillBar onBack={onBack ?? (() => router.back())} right={right}>
        {name && <b>{name}</b>}
      </DrillBar>
      <div className="head">
        <p className="sr-only" aria-current="step">
          {step}
        </p>
        <h1 tabIndex={-1}>{title}</h1>
        {children && <p className="sub">{children}</p>}
      </div>
    </>
  );
}
