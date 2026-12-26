// UX D-140 (3)(4) — 긴 페이지 "목록" 토글: 판정 · 카테고리 · 배선 게이트.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  OTHER_CATEGORY,
  TOC_MIN_SECTIONS,
  TOC_BAR_HEIGHT_PX,
  TOC_SCROLL_MARGIN_PX,
  VOICE_SCENARIO_CATEGORY,
  groupInOrder,
  shouldShowPageToc,
  tocScrollBehavior,
  showsCallOpening,
  voiceScenarioCategory,
} from "./pageToc.ts";
import { PUBLIC_SCENARIOS } from "../../../functions/src/scenarios/publicMeta.ts";

test("[D-140/G-TOC1] 구역이 2개 미만이면 목록을 그리지 않는다", () => {
  assert.equal(TOC_MIN_SECTIONS, 2);
  assert.equal(shouldShowPageToc([]), false);
  assert.equal(shouldShowPageToc([{ id: "a", label: "A" }]), false);
  assert.equal(shouldShowPageToc([{ id: "a", label: "A" }, { id: "b", label: "B" }]), true);
});

test("[D-140/G-TOC2] reduced-motion이면 즉시 이동한다", () => {
  assert.equal(tocScrollBehavior(true), "auto");
  assert.equal(tocScrollBehavior(false), "smooth");
});

test("[D-140/G-TOC3] 묶음은 원래 순서를 지킨다(묶음 순서 = 첫 등장 순 · 묶음 안 = 원래 순)", () => {
  const groups = groupInOrder(["a1", "b1", "a2", "c1", "b2"], (s) => s[0], "g");
  assert.deepEqual(
    groups.map((g) => [g.key, g.label, g.entries]),
    [
      ["g-1", "a", ["a1", "a2"]],
      ["g-2", "b", ["b1", "b2"]],
      ["g-3", "c", ["c1"]],
    ],
  );
});

test("[D-140/G-TOC4] 보이스피싱 시나리오는 전부 카테고리 표에 있다(그 밖의 수법 0건)", () => {
  // 채널이 없거나 voice인 공개 시나리오 = 보이스피싱 목록 대상(합쳐진 시나리오 포함 — 옛 링크로도 들어온다).
  const ids = Object.entries(PUBLIC_SCENARIOS)
    .filter(([, meta]) => (meta.channel ?? "voice") === "voice")
    .map(([id]) => id);
  assert.ok(ids.length >= 10, `보이스 시나리오를 못 찾았다(${ids.length}) — 파서 확인`);
  const missing = ids.filter((id) => voiceScenarioCategory(id) === OTHER_CATEGORY);
  assert.deepEqual(missing, [], "새 보이스 시나리오는 VOICE_SCENARIO_CATEGORY에 카테고리를 넣을 것");
  for (const id of Object.keys(VOICE_SCENARIO_CATEGORY)) assert.ok(ids.includes(id), `표에만 있고 시나리오가 없다: ${id}`);
});

test("[통화 첫마디 예시] 협박 전화 묶음 · 부담 고지 대상만 빼고 모든 보이스 시나리오에 보인다", () => {
  const voice = Object.entries(PUBLIC_SCENARIOS).filter(([, meta]) => (meta.channel ?? "voice") === "voice");
  const hidden = voice.filter(([id, meta]) => !showsCallOpening(id, meta)).map(([id]) => id);
  assert.deepEqual(hidden.sort(), ["kidnapping-threat", "prosecution-cooperation-call", "reputation-blackmail-scam"]);
});

test("[D-140/G-TOC5] 목록 막대 아래 여백(scroll-margin)이 상수와 같다", () => {
  const css = fs.readFileSync("src/app/globals.css", "utf8");
  assert.match(css, new RegExp(`\\[data-toc-target\\]\\s*\\{\\s*scroll-margin-top:\\s*${TOC_SCROLL_MARGIN_PX}px;`));
});

const TOC_PAGES = [
  "src/app/scenarios/voice/ScenarioListView.tsx",
  "src/app/scenarios/messenger/page.tsx",
  "src/app/report/page.tsx",
  "src/app/report/archive/page.tsx",
  "src/components/LegalDocumentView.tsx",
];

test("[D-140/G-TOC6] 판정표 (3)의 대상 화면에만 목록이 있고, 이동 대상에 data-toc-target이 있다", () => {
  for (const file of TOC_PAGES) {
    const code = fs.readFileSync(file, "utf8");
    assert.ok(code.includes("<PageToc"), `${file}: 목록 없음`);
    // UX D-141(§97) — 시나리오 목록 2곳은 묶음 제목을 공용 ScenarioPanelGroups가 그린다(이동 대상 표시는 그 컴포넌트에 있다).
    const marked = code.includes("data-toc-target") || (code.includes("<ScenarioPanelGroups") && fs.readFileSync("src/components/ScenarioPanelGroups.tsx", "utf8").includes("data-toc-target"));
    assert.ok(marked, `${file}: 이동 대상 표시(data-toc-target) 없음`);
  }
  const users = fs
    .globSync(["src/**/*.tsx"])
    .map((p) => p.split("\\").join("/"))
    .filter((p) => p !== "src/components/PageToc.tsx" && fs.readFileSync(p, "utf8").includes("<PageToc"));
  assert.deepEqual(users.sort(), [...TOC_PAGES].sort(), "판정표에 없는 화면에 목록을 넣지 말 것(표에 행을 먼저 추가)");
});

test("[D-140/G-TOC7] 훈련 화면(통화 · 채팅 · 메신저 · 문자 · 이체)에는 목록이 없다", () => {
  const training = [
    "src/app/session/play/page.tsx",
    "src/app/session/chat/page.tsx",
    "src/components/MessengerChatRoom.tsx",
    "src/components/InCallSmsOverlay.tsx",
    "src/components/VerifyCallOverlay.tsx",
    "src/components/MessengerFakeLanding.tsx",
  ];
  for (const file of training) assert.ok(!fs.readFileSync(file, "utf8").includes("PageToc"), file);
});

test("[D-140/G-TOC8] 목록 컴포넌트 접근성 — 펼침 상태 · 대상 연결 · Esc 닫기 · 포커스 이동", () => {
  const code = fs.readFileSync("src/components/PageToc.tsx", "utf8");
  for (const needle of ["aria-expanded={open}", "aria-controls={panelId}", '"Escape"', "toggleRef.current?.focus()", "focus({ preventScroll: true })", "prefers-reduced-motion", 'aria-label="이 화면 목록"']) {
    assert.ok(code.includes(needle), needle);
  }
});

test("[D-140/G-TOC9 · D-178] 이동한 제목이 붙박이 머리줄에 가리지 않는다 — 붙박이는 목록 화면의 머리줄뿐이다", () => {
  const css = (file: string) => fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const px = (code: string, re: RegExp) => {
    const values = [...code.matchAll(re)].map((m) => Number(m[1]));
    assert.ok(values.length > 0, `규칙을 찾지 못했다: ${re}`);
    return values;
  };
  const drill = css("src/app/drill.css");
  const list = css("src/app/scenarios/list.css");
  // 시나리오 목록 — 머리줄이 위에 붙는다. 높이 = 뒤로 단추 + 위 여백(최소 높이보다 작으면 최소 높이).
  assert.match(list, / {2}\.bar\{position:sticky;top:0;/);
  const bar = Math.max(
    ...px(drill, / {2}\.bar\{[^}]*min-height:(\d+)px/g),
    px(drill, / {2}\.back\{[^}]*height:(\d+)px/g)[0] + px(list, / {2}\.bar\{[^}]*padding-top:(\d+)px/g)[0],
  );
  assert.ok(bar <= TOC_BAR_HEIGHT_PX, `머리줄이 상수보다 높다: ${bar}`);
  // 묶음 제목의 글자는 (이동 여백 + 제목 위 여백)만큼 내려와 선다 — 낮은 화면에서 여백이 가장 작다.
  const margin = px(list, /\.grp h2\{[^}]*scroll-margin-top:(\d+)px/g)[0];
  const pad = Math.min(...px(list, /\.grp h2\{padding(?:-top)?:(\d+)px/g));
  assert.ok(margin + pad > bar, `이동한 제목이 머리줄에 가려진다: ${margin} + ${pad} <= ${bar}`);
  // 나머지 세 화면(결과 · 모아보기 · 읽는 글)의 머리줄 · 목록은 휴대폰에서 붙박이가 아니다(넓은 화면의 옆 칸은 제목 위를 덮지 않는다).
  for (const file of ["src/app/report/report.css", "src/app/report/archive/archive.css", "src/app/reading.css"]) {
    const phone = css(file).split("@media(min-width")[0];
    assert.doesNotMatch(phone, /\.(?:bar|top|toc|side|logo)(?![\w-])[^{}]*\{[^}]*position:(?:sticky|fixed)/, `${file}: 붙박이가 생겼다 — 이동 여백을 다시 잴 것`);
  }
  // 모아보기의 붙박이는 묶음 자신의 머리다 — 이동 대상 바로 안 첫 줄이라 제목을 가리지 않는다.
  assert.match(css("src/app/report/archive/archive.css"), /\.gh\{position:sticky;top:0;/);
  assert.match(fs.readFileSync("src/app/report/archive/page.tsx", "utf8"), /data-toc-target\s+aria-label=\{[^\n]*\}\s*>\s*<div className="gh">\s*<h2 /);
  assert.ok(TOC_SCROLL_MARGIN_PX > TOC_BAR_HEIGHT_PX, "이동한 제목이 막대에 가려진다");
});

test("[D-140/G-TOC10] 리포트 목록의 고정 id는 화면에 실제로 있다(없으면 눌러도 조용히 안 움직인다)", () => {
  const code = fs.readFileSync("src/app/report/page.tsx", "utf8");
  const listed = [...code.matchAll(/\{ id: "([a-z-]+)", label/g)].map((m) => m[1]);
  assert.ok(listed.length >= 5, `목록 id를 못 찾았다(${listed.length})`);
  for (const id of listed) assert.ok(code.includes(`id="${id}"`), `목록에 있지만 화면에 없는 id: ${id}`);
});
