"use client";

// 시안 E2(UX D-141 · §97) — 화면 아래 가로 전체 CTA 판(모래 바탕 · 진한 글자 · 76px · 오른쪽 화살표).
// 링크(`href`)나 버튼(`onClick`) 둘 중 하나. 비활성은 중립 바탕 + 비활성 글자(대비 예외 — WCAG 1.4.3).
// 아래 안내 줄(`note`)은 같은 판 안에 둔다 — 판과 안내가 한 덩어리로 읽힌다. 하단 안전 영역(홈 막대)만큼 띄운다.
// ⚠️ ui 배럴 — `@/` 별칭 금지. Next Link는 패키지 경로라 괜찮다.
import Link from "next/link";
import type { ReactNode } from "react";

function Arrow() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12h13 M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Common = {
  children: ReactNode;
  note?: ReactNode;
  /** 모양 — panel(화면 가로 모래 판, 기본) · 첫 화면의 둥근 버튼(UX D-171): dusk(어두운 바탕 위 흰 버튼) · deep(준비 · 시작 고지의 남색 바탕 위 흰 버튼 — UX D-176) · light(밝은 바탕 위 남색 버튼) */
  variant?: "panel" | "dusk" | "deep" | "light";
  className?: string;
};

type Props = Common &
  ({ href: string; onClick?: never; disabled?: never; type?: never } | { href?: never; onClick?: () => void; disabled?: boolean; type?: "button" | "submit" });

const BODY =
  "flex w-full items-center justify-between gap-3 text-left font-bold [word-break:keep-all] transition-colors focus-visible:outline-[3px] focus-visible:-outline-offset-[6px]";
const ROUNDED = "min-h-[62px] rounded-[8px] px-5 font-body text-[21px]";

const LOOK = {
  panel: {
    wrap: "",
    shape: "min-h-[76px] px-6 font-display text-[22px] focus-visible:outline-ink",
    tone: "bg-sand text-ink hover:brightness-[0.97]",
    note: "bg-sand px-[22px] pb-[calc(env(safe-area-inset-bottom)+16px)] leading-[1.6] text-ink",
  },
  // `relative` — 이 칸 밑으로 이어지는 예고편 휴대폰(CallTrailer)을 덮어 잘린 모양을 만든다.
  dusk: {
    wrap: "relative border-t border-dusk-line bg-dusk px-4 pt-3.5 md:border-t-0",
    shape: `${ROUNDED} focus-visible:outline-ink`,
    tone: "bg-surface text-ink hover:bg-brand-tint",
    note: "px-1.5 pb-[calc(env(safe-area-inset-bottom)+14px)] leading-[1.42] text-dusk-sub",
  },
  deep: {
    wrap: "bg-deep px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]",
    shape: `${ROUNDED} focus-visible:outline-ink`,
    tone: "bg-surface text-ink hover:bg-brand-tint",
    note: "",
  },
  light: {
    wrap: "px-4",
    shape: `${ROUNDED} focus-visible:outline-white`,
    tone: "bg-brand text-white hover:bg-brand-hover",
    note: "px-1.5 text-ink-sub",
  },
} as const;

export default function CtaPanel(props: Props) {
  const { children, note, variant = "panel", className = "" } = props;
  const enabled = props.href !== undefined || !props.disabled;
  const look = LOOK[variant];
  const button = `${BODY} ${look.shape} ${enabled ? look.tone : "bg-neutral-tint text-disabled-ink cursor-not-allowed"}`;
  const inner = (
    <>
      <span>{children}</span>
      <Arrow />
    </>
  );
  return (
    <div className={`flex flex-col ${look.wrap} ${className}`}>
      {props.href !== undefined ? (
        <Link href={props.href} className={button}>
          {inner}
        </Link>
      ) : (
        <button type={props.type ?? "button"} onClick={props.onClick} disabled={props.disabled} className={button}>
          {inner}
        </button>
      )}
      <div className={`${note ? "pt-3" : "pt-0"} text-[16px] [word-break:keep-all] ${look.note}`}>{note}</div>
    </div>
  );
}
