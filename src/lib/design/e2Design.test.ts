// G645~G648 — 시안 E2 "큰 판 한 장씩" 공통(UX D-141 · docs/Architecture.md §97 · DECISIONS #210).
//   G645 채운 칸 = 고른 것 · 넓은 화면 나란히(UX D-173 → 모양은 D-178) · G646 모션 수치 한 곳(e2Layout = panelExpand = motion.css) ·
//   G647 판 확장 전환 계약(reduced-motion 불투명도만 · transform 0 · 덮개 걷기 배선) · G648 E2 공통 컴포넌트에 hex 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { E2_MOTION, formatClock } from "./e2Layout.ts";
import { OVERLAY_SAFETY_MS, PANEL_EXPAND_MOTION, clipInsetFromRect } from "../motion/panelExpand.ts";

const motionCss = readFileSync("src/app/motion.css", "utf8");
const panelExpandSrc = readFileSync("src/lib/motion/panelExpand.ts", "utf8");
const E2_COMPONENTS = ["PanelList", "DisplayTitle", "CtaPanel", "PenText", "BoundaryPanel"].map(
  (n) => `src/components/ui/${n}.tsx`,
);

const css = (file: string) => readFileSync(`src/app/scenarios/${file}.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** 휴대폰에 적용되는 부분 — 넓은 화면 블록(이 파일들의 마지막 @media)을 뺀 나머지. */
const splitWide = (code: string) => {
  const at = code.indexOf("@media(min-width:900px){");
  assert.ok(at > 0, "넓은 화면 블록을 찾지 못했다");
  return { phone: code.slice(0, at), wide: code.slice(at) };
};
/** 목록의 묶음 · 줄을 나란히 놓는 규칙 */
const listColumns = (code: string) => code.match(/(?:ul|li|\.grp|\.wrap|\.ms|\.v)\{[^}]*(?:grid-template-columns|columns:|display:flex)[^}]*\}/g) ?? [];

test("[G645 · D-178] 채운 칸 = 고른 것 — 고르지 않은 칸은 채우지 않고, 고른 칸은 색 말고 체크로도 보인다 · 가는 것은 화살표", () => {
  const level = css("level");
  const { phone, wide } = splitWide(level);
  assert.match(phone, /\.lv:has\(:checked\)\{background:var\(--green\)/);
  assert.doesNotMatch(phone.match(/ {2}\.lv\{[^}]*\}/)?.[0] ?? "background", /background/, "고르지 않은 칸이 채워져 있다");
  assert.match(phone, /\.lv:has\(:checked\) b::before\{content:"";[^}]*clip-path:polygon/, "휴대폰 — 이름 앞 체크");
  assert.match(wide, /\.lv:has\(:checked\) i\{[^}]*url\("data:image\/svg/, "넓은 화면 — 동그라미 안 체크");
  assert.match(level, /\.fam button\[aria-checked=true\]::before\{content:"";[^}]*clip-path:polygon/, "호칭 단추도 체크로 보인다");
  // 이동하는 문 팻말은 화살표를 달고, 목록 줄은 고른 칸의 초록을 쓰지 않는다.
  assert.match(css("type"), /\.sign::after\{content:"";[^}]*clip-path:polygon/);
  assert.doesNotMatch(css("list"), /--green/);
});

test("[G645 · D-178] 넓은 화면에서만 나란히 — 목록은 900px부터 2열 · 난이도 설명은 넓은 화면의 칸에만 · 유형의 수법 줄은 넓은 화면에서만", () => {
  const list = splitWide(css("list"));
  assert.match(list.wide, /\.grp ul\{display:grid;grid-template-columns:1fr 1fr/);
  assert.deepEqual(listColumns(list.phone), [], "휴대폰 폭에도 여러 열이 적용된다");
  assert.equal(listColumns(`${list.phone} .grp ul{display:grid;grid-template-columns:1fr 1fr}`).length, 1, "역검증");
  // 난이도 세 문은 휴대폰에서 나란하지만 칸에는 이름(한 줄)만 있고, 설명은 세 칸 아래 한 줄로 나온다. 설명이 칸에 들어가는 넓은 화면은 쌓는다.
  const level = splitWide(css("level"));
  assert.match(level.phone, /\.lvs\{display:grid;grid-template-columns:repeat\(3,1fr\)/);
  assert.match(level.phone, /\.lv b\{[^}]*white-space:nowrap/);
  assert.match(level.phone, /\.lv small\{[^}]*width:1px;height:1px;[^}]*clip-path:inset\(50%\)/, "좁은 칸에 긴 설명이 들어간다");
  assert.match(level.wide, /\.lvs\{grid-template-columns:1fr;/);
  assert.match(level.wide, /\.lv small\{position:static;width:auto;height:auto;clip-path:none/);
  assert.match(level.wide, /\.sum\{display:none\}/);
  const type = splitWide(css("type"));
  assert.match(type.phone, /\.kinds\{display:none\}/);
  assert.match(type.wide, /\.kinds\{display:block/);
  assert.match(list.wide, /\.wrap,\.head,\.bar\{width:100%;max-width:1080px/);
  assert.match(level.wide, /\.wrap,\.head\{max-width:1000px\}/);
});

test("[G645] 리포트 시각 표기", () => {
  assert.equal(formatClock(101), "1:41");
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(-3), "0:00");
  assert.equal(formatClock(Number.NaN), "0:00");
  assert.equal(formatClock(600.9), "10:00");
});

test("[G646] 모션 수치 한 곳 — e2Layout = panelExpand = motion.css", () => {
  assert.equal(PANEL_EXPAND_MOTION.panelExpandMs, E2_MOTION.panelExpandMs);
  assert.equal(PANEL_EXPAND_MOTION.panelFadeMs, E2_MOTION.panelFadeMs);
  assert.equal(PANEL_EXPAND_MOTION.drawerEasing, E2_MOTION.drawerEasing);
  assert.equal(PANEL_EXPAND_MOTION.reducedFadeMs, E2_MOTION.reducedFadeMs);
  // 정규식 대신 글자 그대로 비교한다(이스케이프 실수 방지).
  const rule = (cls: string) => {
    const start = motionCss.indexOf(`.${cls} {`);
    return start < 0 ? "" : motionCss.slice(start, motionCss.indexOf("}", start));
  };
  const curve = `cubic-bezier(0.32, 0.72, 0, 1) backwards`;
  assert.ok(rule("e2-rise").includes(`${E2_MOTION.riseMs / 1000}s ${curve}`), rule("e2-rise"));
  assert.ok(rule("e2-rise").includes(`* ${E2_MOTION.riseStaggerMs}ms`));
  assert.ok(motionCss.includes(`translateY(${E2_MOTION.riseDistancePx}px)`));
  assert.equal(E2_MOTION.drawerEasing, "cubic-bezier(0.32, 0.72, 0, 1)");
  // 예외의 범위 — 이 값들을 넘기려면 UX 결정을 다시 받는다.
  assert.ok(E2_MOTION.panelExpandMs <= 380 && E2_MOTION.riseDistancePx <= 22);
});

test("[G647] 판 확장 — clip-path inset 계산", () => {
  assert.equal(clipInsetFromRect({ top: 300, left: 0, right: 375, bottom: 420 }, 375, 812), "inset(300px 0px 392px 0px)");
  assert.equal(clipInsetFromRect({ top: -10, left: -2, right: 400, bottom: 900 }, 375, 812), "inset(0px 0px 0px 0px)");
  assert.ok(OVERLAY_SAFETY_MS >= 2000, "덮개 안전 시간이 너무 짧으면 느린 기기에서 다음 화면 전에 걷힌다");
});

test("[G647] 판 확장 — reduced-motion은 불투명도만 · transform 0 · 이동은 즉시 · template이 덮개를 걷는다", () => {
  const code = panelExpandSrc.replace(/\/\/.*$/gm, "");
  assert.match(code, /prefers-reduced-motion: reduce/);
  assert.match(code, /reduced\s*\?\s*el\.animate\(\[\{ opacity: 0 \}, \{ opacity: 1 \}\]/, "reduced-motion 분기는 opacity만");
  assert.doesNotMatch(code, /transform/, "덮개는 transform을 쓰지 않는다");
  // navigate는 넓히기를 기다리지 않는다(이동 지연 0).
  assert.doesNotMatch(code, /await/);
  assert.match(readFileSync("src/app/template.tsx", "utf8"), /releasePanelOverlay\(\)/);
});

test("[G648] E2 공통 컴포넌트는 hex를 쓰지 않는다(색은 토큰 유틸리티만) · ui 배럴 규칙(@/ 별칭 0)", () => {
  for (const file of E2_COMPONENTS) {
    const src = readFileSync(file, "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, `${file}에 hex가 있다`);
    assert.doesNotMatch(src, /from "@\//, `${file}가 @/ 별칭을 쓴다(렌더 하네스가 못 푼다)`);
  }
});

test("[G648 역검증] hex를 넣은 사본은 걸린다", () => {
  const poisoned = 'className="bg-[#1b4b8a]"';
  assert.match(poisoned, /#[0-9a-fA-F]{3,8}\b/);
});

// 리뷰 Major — 판 확장 상태 기계(가짜 DOM). 이동 안 함(false) → 덮개 0 · 전환 중 두 번째 탭 무시 · 걷기 뒤 다시 가능.
test("[G647] 판 확장 동작 — 이동 false면 덮개 0 · 두 번째 탭 무시 · 걷은 뒤 다시 된다", async () => {
  const { expandPanelThen, releasePanelOverlay } = await import("../motion/panelExpand.ts");
  const appended: { removed: boolean }[] = [];
  const fakeAnim = () => ({ finished: Promise.resolve() });
  const makeEl = () => {
    const el = { style: { cssText: "", pointerEvents: "" }, dataset: {}, removed: false, setAttribute() {}, animate: fakeAnim, remove() { el.removed = true; } };
    return el;
  };
  const g = globalThis as Record<string, unknown>;
  const saved = { document: g.document, window: g.window, getComputedStyle: g.getComputedStyle };
  g.document = { createElement: () => makeEl(), body: { appendChild: (el: { removed: boolean }) => appended.push(el) }, documentElement: { clientWidth: 375, clientHeight: 812 } };
  g.window = { matchMedia: () => ({ matches: false }), setTimeout: () => 1, clearTimeout() {} };
  g.getComputedStyle = () => ({ backgroundColor: "rgb(27, 75, 138)" });
  try {
    const source = { animate: fakeAnim, getBoundingClientRect: () => ({ top: 100, left: 0, right: 375, bottom: 250 }) } as unknown as HTMLElement;
    let navs = 0;
    expandPanelThen(source, () => {
      navs++;
      return false;
    });
    assert.equal(navs, 1);
    assert.equal(appended.length, 0, "이동하지 않았는데 덮개가 생겼다");
    expandPanelThen(source, () => {
      navs++;
    });
    expandPanelThen(source, () => {
      navs++;
    });
    assert.equal(navs, 2, "전환 중 두 번째 탭이 이동을 또 불렀다");
    assert.equal(appended.length, 1);
    releasePanelOverlay();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(appended[0].removed, true, "걷기 뒤 덮개가 남았다");
    expandPanelThen(source, () => {
      navs++;
    });
    assert.equal(navs, 3, "걷은 뒤 다음 탭이 막혔다");
    releasePanelOverlay();
  } finally {
    Object.assign(g, saved);
  }
});
