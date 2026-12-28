// UX D-186 — 한 화면에 하나를 하는 화면은 스크롤 없이 한 장에 담는다. 넘침 실측은 docs/UX.md D-186 표가 정본이고, 여기는 그 배선이 사라지지 않게만 막는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

test("[D-186] 난이도 그림은 넘친 만큼 줄고, 높이만 바뀔 때(주소창)는 다시 맞추지 않는다", () => {
  const stage = read("src/app/scenarios/difficulty/LevelStage.tsx");
  assert.match(stage, /scrollHeight - window\.innerHeight/);
  assert.match(stage, /if \(window\.innerWidth === width\) return;/);
  assert.match(stage, /removeEventListener\("resize", turned\)/);
});

test("[D-186] 접은 줄은 여닫는 표준 요소라 키보드 · 낭독으로도 열린다", () => {
  assert.match(read("src/app/report/rewind/page.tsx"), /<details className="links fold">\s*<summary/);
  assert.match(read("src/app/onboarding/record/screens.tsx"), /<details[\s\S]*?<summary/);
});

test("[D-186] 낮은 화면에서 접은 글은 화면에서만 숨고 낭독에는 남는다(display:none 금지)", () => {
  for (const [file, part] of [
    ["src/app/report/rewind/rewind.css", /\.form :is\(\.hint,\.once\)\{([^}]*)\}/],
    ["src/app/(p1)/grade/grade.css", /\.doors,\.when\{([^}]*)\}/],
    ["src/app/scenarios/level.css", /\.first \.cap\{(position:absolute[^}]*)\}/],
  ] as const) {
    const rule = part.exec(read(file))?.[1] ?? "";
    assert.match(rule, /clip-path:inset\(50%\)/, file);
    assert.doesNotMatch(rule, /display:none/, file);
  }
});

test("[D-186] 가로로 든 통화 화면은 두 칸이고 종료 단추 칸이 화면 높이를 넘지 않는다", () => {
  const css = read("src/app/globals.css");
  const wide = css.slice(css.indexOf("@media (max-height: 480px) and (min-width: 560px)"));
  assert.match(wide, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/);
  assert.match(wide, /max-height: calc\(100dvh - 40px\);/);
});

test("[D-187] 키패드의 글 입력칸은 폴백이거나 '글로 답하기'를 골랐을 때만 · 음성 통화의 키패드는 숫자판뿐", () => {
  const play = read("src/app/session/play/page.tsx");
  assert.match(play, /callMode === "realtime" \? \(\s*typing && \(/);
  assert.match(play, /\(callMode === "fallback" \|\| typing\) && \(\s*<form/);
  assert.match(play, /const openKeypad = \(\) => \{\s*setTyping\(false\);\s*setShowTextInput\(true\);/);
});

test("[D-187] 글로 답하는 길은 세 통화 모양 모두에 있고 이름이 같다", () => {
  const sheets = read("src/components/CallExtraSheets.tsx");
  assert.equal(sheets.split("{typingItem}").length - 1, 2, "One UI형 · iOS형 더 보기");
  const play = read("src/app/session/play/page.tsx");
  assert.equal(play.split("onOpenTyping={openTyping}").length - 1, 2);
  assert.match(play, /onClick=\{openTyping\}\s*aria-label=\{CALL_EXTRA_COPY\.typing\}/, "더 보기가 없는 기본형");
  assert.match(read("src/lib/phone/callExtras.ts"), /typing: "글로 답하기"/);
  assert.match(read("src/lib/session/micDenied.ts"), /text: "글로 답하기"/);
});
