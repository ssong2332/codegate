// 시안 A "공공 안심형" 사이트 색 토큰 — 원천 한 곳 (UX D-132 · docs/Architecture.md §89 · DECISIONS #200).
//
// `src/app/globals.css`의 `:root` 값은 이 표의 사본이다(CSS가 TS를 import할 수 없다). G630
// (`./siteTokens.test.ts`)이 두 곳이 같은지, 아래 대비 쌍이 WCAG AA(글자 4.5:1 · 비텍스트 3:1)를 지키는지 막는다.
// ⚠️ 훈련 화면의 기기 재현 색(통화 셸 · 문자함 · 메신저 · 랜딩)은 여기가 아니라 `../phone/skinTokens.ts`다(G456).
import type { ContrastPair } from "../phone/skinTokens.ts";

/** CSS 변수 이름(`--` 뺀 것) → 값. 키 순서는 globals.css와 같다. */
export const SITE_TOKENS = {
  page: "#F5F7FA",
  surface: "#FFFFFF",
  ink: "#142235",
  "ink-sub": "#4A5868",
  brand: "#1B4B8A",
  "brand-hover": "#143A6C",
  "brand-tint": "#E6EEF8",
  line: "#DDE3EA",
  "line-strong": "#7B8999",
  danger: "#B3261E",
  "danger-hover": "#8F1E18",
  "danger-tint": "#FBE9E7",
  success: "#1E7A46",
  "success-tint": "#E3F3E9",
  caution: "#8A5A00",
  "caution-tint": "#FFF3D6",
  "neutral-tint": "#EEF1F5",
  "disabled-ink": "#7B8999",
  ai: "#5B4B9E",
  "ai-tint": "#EFEBF7",
  "ai-ink": "#463880",
  "avatar-bg": "#41525E",
  "avatar-fg": "#C9D4DB",
  canvas: "#E9EDF2",
  // 시안 E2 판 구조(UX D-141 · §97) — 화면 가로 큰 판 · 경계 판 · 리포트 머리. 남색 계열(A)만 쓰고 채도는 낮게 둔다.
  deep: "#002814", // 준비 방의 짙은 초록(D-178) — 벨 직전 · 대화방을 불러오는 화면
  "panel-slate": "#3D5A80", // 회청 판(흰 글자) — 밝기 교차의 세 번째 판
  "panel-sand": "#F3EAD2", // 옅은 모래 판(진한 글자) — 밝기 교차의 네 번째 판
  sand: "#E9D29A", // 모래 — 하단 CTA 판 · 종료 판 · 큰 시계 글자
  "panel-line": "#C9D3DF", // 옅은 판 경계 · 리포트 사건 행 경계(장식)
  // 첫 화면 확정 시안(UX D-171) — 어두운 첫 화면 · 붉은 펜(수상한 말에만 — globals.css `.pen`).
  dusk: "#101827", // 첫 화면 바탕(단색)
  "dusk-panel": "#1B2536", // 예고편 휴대폰 안
  "dusk-line": "#56657F", // 예고편 휴대폰 테두리 · 시작 칸 윗선(장식)
  "dusk-sub": "#C3CCDA", // 어두운 바탕의 보조 글자
  pen: "#C62F28", // 붉은 펜 — 밝은 바탕
  "pen-on-dark": "#FF8D82", // 붉은 펜 — 어두운 바탕
  "pen-tint": "#F6BFB8", // 붉은 형광 — 초급 난이도의 수상한 말(UX D-175)
  mist: "#DBE3EC", // 유형 화면의 메신저 쪽 바탕(UX D-173)
} as const;

export type SiteToken = keyof typeof SITE_TOKENS;

const T = SITE_TOKENS;

/** 대피 훈련 디자인(UX D-178)의 색 — `src/app/drill.css`의 `.drill` 안에만 있다(이름이 위 표와 겹쳐도 범위 밖에는 닿지 않는다). */
export const DRILL_TOKENS = {
  green: "#00784A", // 나가는 문 · 누르는 것
  deep: "#004A2B", // 초록 방의 벽 · 표지판
  leaf: "#00623B", // 흰 바탕 위 초록 글자
  lamp: "#FBFFFC", // 흰 등 — 초록 방 안에서 누르는 것
  wall: "#F3F8F4", // 흰 벽
  paper: "#FFFFFF",
  ink: "#0B2A1C",
  sub: "#3C5648",
  "room-sub": "#CDE6D8", // 초록 방의 덧붙이는 글
  line: "#C7D7CD", // 구분선(장식)
  edge: "#6A8476", // 입력칸 경계(비텍스트 3:1)
  glass: "#13241B", // 전화 화면 — 상대의 말
  stop: "#D92B20", // 끊기 하나
  warn: "#FFD21F", // 상대의 위험한 말 하나
} as const;

/** 대피 훈련 화면이 실제로 그리는 (글자/아이콘, 바탕) 쌍. hex로 쓴 것은 drill.css 부품 안의 고정 색이다. */
export function drillContrastPairs(): ContrastPair[] {
  const D = DRILL_TOKENS;
  const text = (name: string, fg: string, bg: string): ContrastPair => ({ name, fg, bg, kind: "text" });
  const nonText = (name: string, fg: string, bg: string): ContrastPair => ({ name, fg, bg, kind: "nonText" });
  return [
    text("ink/paper", D.ink, D.paper),
    text("ink/wall", D.ink, D.wall),
    text("sub/paper", D.sub, D.paper),
    text("sub/wall", D.sub, D.wall),
    text("leaf/paper(글 단추)", D.leaf, D.paper),
    text("leaf/wall", D.leaf, D.wall),
    text("leaf/lamp(초록 방의 큰 단추 · 켜진 표지판)", D.leaf, D.lamp),
    text("paper/green(큰 단추)", D.paper, D.green),
    text("paper/leaf(큰 단추 hover)", D.paper, D.leaf),
    text("lamp/deep(초록 방)", D.lamp, D.deep),
    text("room-sub/deep", D["room-sub"], D.deep),
    text("paper/stop(끊기)", D.paper, D.stop),
    text("ink/warn(위험한 말)", D.ink, D.warn),
    text("상대의 말/glass", "#F2FAF5", D.glass),
    text("쓰인 수법/glass", "#BFD6C9", D.glass),
    text("ink/나가는 말 칸", D.ink, "#DDF1E4"),
    text("leaf/나가는 말 칸", D.leaf, "#DDF1E4"),
    text("시간 줄 아래 글/deep", "#D9EFE3", D.deep),
    text("입력칸 예시 글/paper", "#5B7467", D.paper),
    text("못 누르는 큰 단추", "#4B6357", "#E1E9E4"),
    nonText("edge/paper(입력칸 경계)", D.edge, D.paper),
    nonText("green/paper(화살 · 고른 칸)", D.green, D.paper),
    nonText("warn/glass(말 전체 두름)", D.warn, D.glass),
  ];
}

/**
 * 사이트 화면이 실제로 그리는 (글자/아이콘, 바탕) 쌍(G630의 입력).
 * 비활성(`disabled-ink`)은 WCAG 1.4.3 예외라 넣지 않는다.
 */
export function siteContrastPairs(): ContrastPair[] {
  const text = (name: string, fg: SiteToken, bg: SiteToken): ContrastPair => ({ name, fg: T[fg], bg: T[bg], kind: "text" });
  const nonText = (name: string, fg: SiteToken, bg: SiteToken): ContrastPair => ({ name, fg: T[fg], bg: T[bg], kind: "nonText" });
  const BUBBLE = "rgba(255, 255, 255, 0.08)"; // CallTrailer 말풍선 `bg-white/8`
  return [
    text("ink/page", "ink", "page"),
    text("ink/surface", "ink", "surface"),
    text("ink/brand-tint", "ink", "brand-tint"),
    text("ink-sub/page", "ink-sub", "page"),
    text("ink-sub/surface", "ink-sub", "surface"),
    text("ink-sub/brand-tint", "ink-sub", "brand-tint"),
    text("ink-sub/neutral-tint", "ink-sub", "neutral-tint"),
    text("brand/page", "brand", "page"),
    text("brand/surface", "brand", "surface"),
    text("brand/brand-tint", "brand", "brand-tint"),
    text("surface/brand", "surface", "brand"),
    text("surface/brand-hover", "surface", "brand-hover"),
    text("danger/page", "danger", "page"),
    text("danger/surface", "danger", "surface"),
    text("danger/danger-tint", "danger", "danger-tint"),
    text("surface/danger", "surface", "danger"),
    text("surface/danger-hover", "surface", "danger-hover"),
    text("success/surface", "success", "surface"),
    text("success/success-tint", "success", "success-tint"),
    text("caution/caution-tint", "caution", "caution-tint"),
    text("caution/surface", "caution", "surface"),
    text("ai-ink/ai-tint", "ai-ink", "ai-tint"),
    // 리뷰 Minor — 화면에 실제로 쓰이는 쌍 추가.
    text("caution/page", "caution", "page"),
    text("success/page", "success", "page"),
    text("success/brand-tint", "success", "brand-tint"),
    text("danger/caution-tint", "danger", "caution-tint"),
    text("surface/ai", "surface", "ai"),
    nonText("avatar-fg/avatar-bg", "avatar-fg", "avatar-bg"),
    nonText("line-strong/surface", "line-strong", "surface"),
    nonText("line-strong/page", "line-strong", "page"),
    nonText("brand(진행 막대)/line", "brand", "line"),
    nonText("brand(선택 경계)/surface", "brand", "surface"),
    // UX D-141(E2 판 구조) — 판 위 글자 · 아이콘(42px는 비텍스트지만 제목과 같은 색이라 글자 기준으로 잰다).
    text("surface/brand(판 1)", "surface", "brand"),
    text("brand-tint/brand(판 1 보조)", "brand-tint", "brand"),
    text("ink/brand-tint(판 2)", "ink", "brand-tint"),
    text("brand/brand-tint(판 2 아이콘)", "brand", "brand-tint"),
    text("surface/panel-slate(판 3)", "surface", "panel-slate"),
    text("brand-tint/panel-slate(판 3 보조)", "brand-tint", "panel-slate"),
    text("ink/panel-sand(판 4)", "ink", "panel-sand"),
    text("ink-sub/panel-sand(판 4 보조)", "ink-sub", "panel-sand"),
    text("brand/panel-sand(판 4 아이콘)", "brand", "panel-sand"),
    text("ink/sand(CTA 판 · 종료 판)", "ink", "sand"),
    text("surface/deep(준비 · 리포트 머리)", "surface", "deep"),
    text("brand-tint/deep(보조 글자)", "brand-tint", "deep"),
    text("sand/deep(큰 시계 · 큰 숫자)", "sand", "deep"),
    text("sand/brand(로그인 체크)", "sand", "brand"),
    text("ink-sub/surface(시트)", "ink-sub", "surface"),
    nonText("sand(준비 막대)/deep", "sand", "deep"),
    nonText("line-strong(난이도 빈 원)/brand-tint", "line-strong", "brand-tint"),
    // UX D-171(첫 화면) — 예고편 대사 · 붉은 펜은 실제 바탕(휴대폰 안 + 흰색 8% 말풍선)에서 잰다. `dusk-line`은 장식이라 뺀다.
    text("surface/dusk(첫 화면 제목)", "surface", "dusk"),
    text("dusk-sub/dusk(첫 화면 보조)", "dusk-sub", "dusk"),
    { name: "surface/말풍선(예고편 대사)", fg: T.surface, bg: BUBBLE, base: T["dusk-panel"], kind: "text" },
    text("dusk-sub/dusk-panel(예고편 보조)", "dusk-sub", "dusk-panel"),
    nonText("pen/surface(붉은 펜)", "pen", "surface"),
    nonText("pen/page(붉은 펜)", "pen", "page"),
    // UX D-173 ~ D-177(고르는 화면 · 준비 · 리포트).
    text("ink/mist(메신저 쪽)", "ink", "mist"),
    text("dusk-sub/deep(준비 · 시작 고지 보조)", "dusk-sub", "deep"),
    text("surface/dusk-panel(전화 쪽)", "surface", "dusk-panel"),
    text("ink/pen-tint(형광 위 글자)", "ink", "pen-tint"),
    text("ink/neutral-tint(리포트 머리 · 상대 말풍선)", "ink", "neutral-tint"),
    nonText("pen/neutral-tint(리포트 시간 막대)", "pen", "neutral-tint"),
    { name: "pen-on-dark/말풍선(붉은 펜)", fg: T["pen-on-dark"], bg: BUBBLE, base: T["dusk-panel"], kind: "nonText" },
  ];
}
