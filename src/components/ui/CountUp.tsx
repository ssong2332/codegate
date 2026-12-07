"use client";

// 첫 화면 숫자 띠 — 화면에 들어오면 0에서 끝값까지 1.6초 동안 센다(참고 시안의 data-count).
// 접근성: 세는 글자는 aria-hidden이고 스크린리더는 부모가 둔 최종 문장만 읽는다(aria-live 0).
// CLS 0: 최종 값을 보이지 않는 칸으로 같은 격자 칸에 깔아 폭 · 높이를 미리 잡는다. 정적 HTML · reduced-motion이면 처음부터 최종 값.
// 상태(setState) 없이 textContent만 바꾼다.
import { useEffect, useRef } from "react";
import { formatCases, formatEokWon } from "../../lib/design/landingContent";

const FORMAT = { eokWon: formatEokWon, cases: formatCases } as const;
const DURATION_MS = 1600;

export default function CountUp({ value, format, className = "" }: { value: number; format: keyof typeof FORMAT; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = FORMAT[format];
  const finalText = fmt(value);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION_MS);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = t < 1 ? fmt(value * eased) : finalText;
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      el.textContent = fmt(0);
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        run();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = finalText;
    };
  }, [fmt, value, finalText]);
  return (
    <span aria-hidden="true" className={`inline-grid tabular-nums ${className}`}>
      <span className="invisible col-start-1 row-start-1">{finalText}</span>
      <span ref={ref} className="col-start-1 row-start-1">
        {finalText}
      </span>
    </span>
  );
}
