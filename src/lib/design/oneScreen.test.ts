// UX D-186 — 한 화면에 하나를 하는 화면은 스크롤 없이 한 장에 담는다. 넘침 실측은 docs/UX.md D-186 표가 정본이고, 여기는 그 배선이 사라지지 않게만 막는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RISE_FADE, riseDelay } from "../drill/lineRise.ts";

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

test("[D-188] 링크 만들기 — 물을 것이 있는 단계만 있고, 빠진 것은 그 단계로 데려가며, 마지막에만 링크를 만든다", () => {
  const page = read("src/app/challenge/create/page.tsx");
  assert.match(page, /const steps: Step\[\] = \["name", \.\.\.\(customRow \|\| showPersonaInput \? .*"call".* : \[\]\), \.\.\.\(needsVoice \? .*"voice".* : \[\]\)\];/);
  assert.match(page, /if \(missing && STEP_OF\[missing\] !== step\) return goStep\(STEP_OF\[missing\]\);/);
  assert.match(page, /const missingHere = missing && \(lastStep \|\| STEP_OF\[missing\] === step\) \? missing : null;/);
  assert.match(page, /\) : !lastStep \? \(\s*<button type="button" className="go" onClick=\{\(\) => goStep\(steps\[stepAt \+ 1\]\)\}>\s*다음/);
  assert.match(page, /aria-current=\{i === stepAt \? "step" : undefined\}/);
  // 서버가 거부한 값은 그 칸이 있는 단계에서 말한다(다른 단계에 있으면 오류가 보이지 않는다).
  assert.equal(page.split('if (step !== "call") goStep("call");').length - 1, 2);
  assert.match(page, /if \(customError\.slot !== "form" && step !== "call"\) goStep\("call"\);/);
});

test("[D-188] 고르지 않아도 되는 통화 내용은 줄 하나에 지금 값을 보이고, 표준 dialog에서 고른다", () => {
  const fields = read("src/components/ChallengeCustomFields.tsx");
  assert.match(fields, /if \(open\) el\.showModal\(\);/);
  assert.equal(fields.split("<PickSheet").length - 1, 3);
  assert.match(fields, /aria-haspopup="dialog"[^>]*>\s*<span>\{title\}<\/span> <i>\{value\}<\/i>/);
});

test("[D-188] 화면 안에서 들어간 곳은 휴대폰의 뒤로가기로 돌아온다", () => {
  const hook = read("src/lib/motion/useSubView.ts");
  assert.match(hook, /window\.history\.pushState\(\{ \.\.\.window\.history\.state, \[KEY\]: to \}, ""\);/);
  assert.match(hook, /removeEventListener\("popstate", onPop\)/);
  for (const file of ["src/app/me/page.tsx", "src/app/challenge/create/page.tsx"]) assert.match(read(file), /useSubView</, file);
});

test("[D-188] 종료 화면(넓은 PC) — 제목은 왼쪽 칸(약 560px)을 넘지 않고, 그림은 가운데 칸에서 잘리지 않는다", () => {
  const css = read("src/app/session/end/end.css");
  const wide = css.slice(css.indexOf("@media(min-width:900px){"));
  assert.match(wide, /main\{overflow:clip\}\.hero\{overflow:visible;max-width:1200px/);
  assert.match(wide, /\.hero h1\{font-size:clamp\(46px,5vw,68px\)\}/); // 76px이면 끝 글자가 문과 겹친다(1912폭 실측)
});

test("[D-188] 내 기록 — 못 읽은 값을 0개라고 말하지 않는다", () => {
  assert.match(read("src/app/me/page.tsx"), /state\.status === "ok" \? text\(state\.data\) : state\.status === "error" \? "불러오지 못함" : "…"/);
});

test("[D-189] 시나리오 목록 — 줄이 몇 개든 0.35초 안에 다 보이고, 앞줄부터 차례로 나온다", () => {
  for (const count of [1, 2, 7, 12, 30]) {
    const at = Array.from({ length: count }, (_, i) => riseDelay(i, count));
    assert.equal(at[0], 0);
    assert.ok(at.every((t, i) => i === 0 || t > at[i - 1]), `${count}줄 순서`);
    assert.ok(at[count - 1] + RISE_FADE <= 350.001, `${count}줄: ${at[count - 1] + RISE_FADE}ms`);
  }
  assert.match(read("src/components/ScenarioPanelGroups.tsx"), /delay: riseDelay\(i, length\)/);
});

test("[D-189] 내 기록은 최근 것만 받는다 — 지난 기록이 많아도 느려지지 않는다", () => {
  assert.match(read("src/lib/history/fetchReportHistory.ts"), /\.\.\.\(max \? \[limit\(max\)\] : \[\]\)/);
  const me = read("src/app/me/page.tsx");
  assert.match(me, /if \(items\.length === 0 && raw\.length === RECENT_FETCH\)/, "전부 지인이 보낸 훈련이면 더 찾아본다");
});
