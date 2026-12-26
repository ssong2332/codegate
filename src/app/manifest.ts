import type { MetadataRoute } from "next";

// OQ-U99 ⓐ(UX D-132 · docs/Architecture.md §89.6) — 홈 화면에 추가하면 주소창 없이(standalone) 열린다.
// ⚠️ 브라우저에서 그냥 열 때는 아무것도 바뀌지 않는다(전체화면 자동 전환 = ⓑ는 사용자 승인 전이라 하지 않는다).
// 아이콘 = 정식 로고(전화기 문을 넘어 나오는 사람 · UX D-178). 바탕색은 첫 화면의 초록 방(`--deep`)과 같다 — 여는 순간 색이 튀지 않는다. 정적 export라 빌드 때 파일로 굳는다.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "금융사기 예방 훈련",
    short_name: "사기 예방 훈련",
    description: "AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현하는 금융사기 예방 훈련",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#004A2B",
    theme_color: "#004A2B",
    lang: "ko",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
