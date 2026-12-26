"use client";

// 화면 하단 법적 고지 링크(개인정보처리방침 · 이용약관 · 문의) — 외부 점검 2026-10-21. 첫 화면 · 로그인 화면 · 고지 화면 하단에 둔다.
// 경로는 RouteGuard 공개 경로(LEGAL_PATHS)와 같다 — 미인증 · 익명도 열 수 있다.
// 사용자 결정 2026-10-21(DECISIONS #205) — 내용 확정 전까지 숨긴다. 다시 켜는 곳은 SHOW_LEGAL_LINKS 한 곳이다.
// UX D-178 — 놓는 자리와 간격은 부르는 화면의 CSS(className)가 정한다. 지금 보고 있는 문서는 `aria-current`로 알린다.
import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SHOW_LEGAL_LINKS } from "@/lib/legal/legalContent";

const LINKS = [
  { href: "/privacy", label: "개인정보처리방침", strong: true },
  { href: "/terms", label: "이용약관", strong: false },
  { href: "/contact", label: "문의", strong: false },
] as const;

export default function LegalLinks({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  if (!SHOW_LEGAL_LINKS) return null;
  return (
    <nav aria-label="법적 고지" className={className}>
      {LINKS.map((link) => (
        <Fragment key={link.href}>
          <Link href={link.href} className="txt" aria-current={pathname === link.href ? "page" : undefined}>
            {link.strong ? <b>{link.label}</b> : link.label}
          </Link>{" "}
        </Fragment>
      ))}
    </nav>
  );
}
