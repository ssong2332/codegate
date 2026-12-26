"use client";

// 긴 페이지 상단 "목록" 토글(UX D-140 · docs/Architecture.md §96). 누르면 구역 목록이 펼쳐지고, 고르면 그 구역으로 이동한다.
// 화면이 위에 붙은 머리줄 안에 두면 스크롤 도중에도 1탭으로 다시 열 수 있다. 구역이 2개 미만이면 아무것도 그리지 않는다.
// 접근성 — 펼침 버튼(aria-expanded · aria-controls) · Esc로 닫고 버튼으로 포커스 복귀 · 이동한 구역으로 포커스(preventScroll)
// · reduced-motion이면 즉시 이동. ⛔ 훈련 화면(통화 · 문자 · 메신저 · 이체)에는 쓰지 않는다.
import { useEffect, useId, useRef, useState } from "react";
import { shouldShowPageToc, tocScrollBehavior, type TocSection } from "@/lib/pagetoc/pageToc";
import "./PageToc.css";

export type PageTocEntry = TocSection & {
  /** 이동 직전에 부른다 — 접힌 구역(리포트 아코디언)을 펼치는 데 쓴다. */
  onBeforeJump?: () => void;
};

export default function PageToc({ sections, className = "" }: { sections: readonly PageTocEntry[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!shouldShowPageToc(sections)) return null;

  const jump = (entry: PageTocEntry) => {
    setOpen(false);
    entry.onBeforeJump?.();
    // 펼침(onBeforeJump)이 그려진 다음 프레임에 찾는다.
    requestAnimationFrame(() => {
      const target = document.getElementById(entry.id);
      if (!target) {
        toggleRef.current?.focus();
        return;
      }
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: tocScrollBehavior(reduced), block: "start" });
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    });
  };

  // 단추와 목록만 그린다 — 놓는 자리와 색은 화면 CSS가 정한다(UX D-178 · 기본 모양은 PageToc.css).
  return (
    <nav aria-label="이 화면 목록" className={`toc ${className}`}>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="txt"
      >
        목록
      </button>
      {open && (
        // 칸이 많거나(약관 9조항) 화면이 짧으면(가로 모드) 목록 안에서 스크롤된다.
        <ul id={panelId} className="menu">
          {sections.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => jump(entry)}>
                {entry.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
