// 세로 여백 상한(P-30 / D-62 / D-63) **클래스 문자열 불변 게이트**.
//
// ⛔ **이 게이트가 증명하지 못하는 것을 먼저 적는다(P-30 (6) 자기 고지).** 이 저장소에는 브라우저
// 레이아웃을 기계로 재는 수단이 없다(jsdom-layout·Playwright **0건**, `renderToStaticMarkup`은
// 문자열 생성이라 레이아웃을 계산하지 않는다 — `src/lib/mockscreenrender/renderHarness.ts:26-28`
// 자기 고지). ⇒ **여백 픽셀 회귀는 이 게이트로 못 잡는다**(OQ-U34). 여기서 단언하는 것은
// **"상한 클래스가 그 자리에 있다 / 폭·패딩 토큰이 그대로다 / 세로 분기가 없다"** 세 가지뿐이고,
// **"그렇게 보인다"는 사람이 브라우저에서 읽은 값으로만 성립한다**(P-30 (5) 증거표).
//
// 검출 축은 T108 공용 헬퍼(`src/lib/sourcescan/scanSource.ts`)의 **JSX 속성 축**이다 — 클래스가
// 템플릿/조건식 안에 들어가도 리터럴 `includes` 검사보다 넓게 닿는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTsx, type ParsedSource } from "../sourcescan/scanSource.ts";

const CAP = "max-h-[256px]";

// UX D-178(2026-12-26) — 로그인 · 동의 · 클론 대기를 새 디자인으로 옮기며 **탄성 상한 구조 자체를 걷었다**(여백은 화면마다의 CSS가 정한다).
// 종전 G-VC1 · G-VC2(상한 1건 · 폭 토큰 동결)는 그 구조의 게이트라 함께 없앴다. 남기는 뜻은 둘이다: 옛 상한이 되살아나지 않는다 ·
// 세로 여백을 화면 폭마다 Tailwind로 두 벌 적지 않는다. "글이 위아래로 벌어지지 않는다"는 사진(320 · 390 · 1280)으로 본다.
const SCREENS = [
  { screen: "UX-013 로그인", file: "src/app/(auth)/login/page.tsx" },
  { screen: "UX-001 사전 고지·동의", file: "src/app/onboarding/consent/page.tsx" },
  { screen: "UX-003 클론 생성 대기", file: "src/app/clone/wait/page.tsx" },
];

/** 세로 축 여백 유틸 — D-57 ㄹ이 금지하는 "브레이크포인트별 두 벌 규칙"의 검사 대상. */
const VERTICAL_UTILITY = /^(?:max-h|min-h|h|pt|pb|py|mt|mb|my|gap|gap-y|space-y)-/;
const BREAKPOINT_PREFIX = /^(?:sm|md|lg|xl|2xl):/;

function classNameValues(parsed: ParsedSource): { value: string; line: number }[] {
  return parsed
    .jsxAttributeNames()
    .filter((hit) => hit.name === "className")
    .flatMap((hit) => hit.values.map((value) => ({ value, line: hit.line })));
}

function countCap(parsed: ParsedSource): number {
  return classNameValues(parsed).filter((entry) => entry.value.includes(CAP)).length;
}

/** 세로 여백 유틸에 브레이크포인트 프리픽스가 붙은 클래스(= D-57 ㄹ 위반) 목록. */
function breakpointVerticalClasses(parsed: ParsedSource): string[] {
  const found: string[] = [];
  for (const { value, line } of classNameValues(parsed)) {
    for (const token of value.split(/\s+/)) {
      if (!BREAKPOINT_PREFIX.test(token)) continue;
      const bare = token.replace(BREAKPOINT_PREFIX, "");
      if (VERTICAL_UTILITY.test(bare)) found.push(`${token} (line ${line})`);
    }
  }
  return found;
}

function parseTarget(file: string): ParsedSource {
  return parseTsx(file, readFileSync(file, "utf8"));
}

for (const { screen, file } of SCREENS) {
  test(`[P-30/G-VC3~5] ${screen} — 옛 상한 스페이서 0건 · 세로 여백의 sm:/md:/lg: 분기 0건`, () => {
    const parsed = parseTarget(file);
    assert.equal(countCap(parsed), 0, `${file}: 걷어 낸 상한 스페이서가 되살아났다.`);
    assert.deepEqual(breakpointVerticalClasses(parsed), [], `${file}: 브레이크포인트별 세로 여백 규칙(D-57 ㄹ 위반)`);
  });
}

// ── 역검증: 게이트가 실제로 잡는지(조작 소스를 넣어 확인) ──────────────────────────
test("[P-30/G-VC 역검증] 상한을 지운 소스 · 폭을 바꾼 소스 · 세로 분기를 넣은 소스를 각각 잡는다", () => {
  const withCap = `export default function P(){return <main className="mx-auto flex min-h-screen max-w-xl flex-col px-6 pb-10 pt-16"><div className="flex flex-1 flex-col"><div aria-hidden="true" className="${CAP} flex-1" /><p>x</p><div aria-hidden="true" className="flex-1" /></div></main>;}`;
  const capRemoved = withCap.replace(`${CAP} `, "");
  const widthChanged = withCap.replace("max-w-xl", "max-w-3xl");
  const branched = withCap.replace(`${CAP} flex-1`, `${CAP} flex-1 md:pt-24`);

  assert.equal(countCap(parseTsx("probe.tsx", withCap)), 1, "정상 소스는 1건이어야 한다");
  assert.equal(countCap(parseTsx("probe.tsx", capRemoved)), 0, "상한을 지우면 0건으로 떨어져야 한다");
  assert.ok(
    !classNameValues(parseTsx("probe.tsx", widthChanged))
      .map((e) => e.value)
      .join(" ")
      .split(/\s+/)
      .includes("max-w-xl"),
    "폭 토큰을 바꾸면 동결 토큰 검사가 실패해야 한다",
  );
  assert.deepEqual(
    breakpointVerticalClasses(parseTsx("probe.tsx", branched)),
    ["md:pt-24 (line 1)"],
    "세로 여백에 붙은 브레이크포인트 프리픽스를 잡아야 한다",
  );
  // 오탐 방지 — 가로 축 유틸(px/w/max-w)에 붙은 프리픽스는 이 규칙의 대상이 아니다.
  assert.deepEqual(
    breakpointVerticalClasses(parseTsx("probe.tsx", withCap.replace("px-6", "px-6 md:px-8"))),
    [],
    "가로 패딩의 브레이크포인트 분기는 D-57 ㄹ의 대상이 아니다(오탐 금지)",
  );
});

// ── 한계 고지(출력으로 남긴다) ───────────────────────────────────────────────────
test("[P-30/한계] 이 게이트는 클래스 문자열까지만 증명한다 — 픽셀 회귀는 못 잡는다", (t) => {
  t.diagnostic(
    "OQ-U34: 브라우저 레이아웃 측정 도구(jsdom-layout·Playwright 등) 도입은 신규 의존성 판단이라 " +
      "architect 소관이다. 그때까지 L-1~L-6 판정은 사람이 브라우저에서 읽은 값(P-30 (5) 증거표)으로만 성립한다.",
  );
  assert.ok(true);
});
