import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import Drill from "@/components/ui/drill/Drill";
import { NOT_FOUND_TITLE } from "@/lib/seo/publicPages";
import SiteLogo from "./SiteLogo";
import "./reading.css";

// §133(DECISIONS #249 · UX D-162) — 없는 주소 화면(Next 기본 영문 404 대체). 정적 export에서 `out/404.html`이 되고
// Firebase Hosting이 없는 주소마다 이 파일을 404로 돌려준다.
// noindex는 Next가 404에 스스로 붙인다(빌드 산출물 `out/404.html` 확인 — 직접 넣으면 두 번 박힌다).
// canonical: 루트 레이아웃의 `canonical: "./"`가 여기서는 `/_not-found`로 풀렸다(라이브 실측 2026-10-24) — null로 지운다.
// 미인증 사용자도 이 화면을 본다 — RouteGuard가 모르는 주소(isKnownAppPath false)를 로그인으로 보내지 않는다.
export const metadata: Metadata = {
  title: NOT_FOUND_TITLE,
  alternates: { canonical: null },
};

// 잠긴 문들 사이에 열린 문 하나 — 그 문도 처음으로 가는 길이다(장식 문은 넓은 화면에서 셋씩).
const SHUT = [-3, -2, -1, 1, 2, 3];

export default function NotFound() {
  return (
    <Drill className="s-reading" themeColor="#FFFFFF">
      <main className="nf">
        <SiteLogo />
        <div className="corr">
          {SHUT.map((n) => (
            <i key={n} className={Math.abs(n) === 3 ? "far" : undefined} style={{ "--n": n } as CSSProperties} />
          ))}
          <Link href="/">
            <span className="plate on">처음으로</span>
          </Link>
        </div>
        <div className="wrap t">
          <h1 className="h2">찾으시는 화면이 없습니다</h1>
          <p>주소가 바뀌었거나 잘못 입력된 것 같습니다. 아래 버튼을 누르면 처음 화면으로 돌아갑니다.</p>
        </div>
        <div className="end">
          <div className="wrap">
            <Link href="/" className="go">
              <span>처음으로</span>
            </Link>
          </div>
        </div>
      </main>
    </Drill>
  );
}
