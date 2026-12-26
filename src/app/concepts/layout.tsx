// [시안 · 병합 금지] 첫 화면 디자인 방향 비교용(2026-12-07). 운영 "/"과 무관 · 사이트맵 · 내비 노출 0 · 검색 제외.
// RouteGuard는 APP_ROUTE_PATHS에 없는 주소를 공개(404 판정)로 두므로 로그인 없이 열린다 — 일부러 등록하지 않았다.
import type { Metadata } from "next";
import "./concepts.css";

export const metadata: Metadata = { title: "첫 화면 시안", robots: { index: false, follow: false } };

export default function ConceptsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
