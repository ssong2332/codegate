"use client";

// 첫 화면 긴 랜딩 — 스크롤해 들어올 때 22px 아래에서 떠오른다(참고 시안의 data-reveal).
// 기본은 보이는 상태다(정적 HTML · JS 없음 · reduced-motion · IntersectionObserver 없음이면 그대로 보인다).
// 화면 아래에 있는 것만 숨겼다가 들어올 때 보인다 — 상태(setState) 없이 class만 바꾼다(CLS 0 · transform/opacity만).
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export default function Reveal({ children, index = 0, className = "" }: { children: ReactNode; index?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // 이미 보이는 것은 건드리지 않는다
    el.classList.add("landing-reveal-pending");
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        el.classList.remove("landing-reveal-pending");
        io.disconnect();
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      el.classList.remove("landing-reveal-pending");
    };
  }, []);
  return (
    <div ref={ref} className={`landing-reveal ${className}`} style={{ "--reveal-i": index } as CSSProperties}>
      {children}
    </div>
  );
}
