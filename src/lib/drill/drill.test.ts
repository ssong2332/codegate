// 대피 훈련 디자인의 토대(UX D-178 ~ D-180) — 범위 · 움직임 줄이기 · 소리의 금지 자리 · 이어짐 · 위험한 말 표시.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { SND_NAMES, isSndBlocked } from "./snd.ts";
import { penOf } from "./penOf.ts";
import { AGAIN, DEPTH, ENTER, LEAVE, poseAt, timeAt, wallScale, type Pace } from "./doorPace.ts";
import { momentTrack } from "../report/momentTrack.ts";

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** 가장 바깥 규칙의 [머리, 몸] — 중괄호 짝만 센다. */
function topBlocks(css: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0;
  let from = 0;
  let open = 0;
  [...css].forEach((c, i) => {
    if (c === "{" && depth++ === 0) open = i;
    if (c === "}" && --depth === 0) {
      out.push([css.slice(from, open).trim(), css.slice(open + 1, i)]);
      from = i + 1;
    }
  });
  assert.equal(depth, 0, "중괄호 짝이 맞지 않는다");
  return out;
}

/** `.drill` 밖에 닿는 규칙. */
function outOfScope(css: string): string[] {
  return topBlocks(stripComments(css)).flatMap(([head, body]) => {
    if (/^@(media|layer|supports)\b/.test(head)) return outOfScope(body);
    if (/^@font-face$|^@keyframes drill-/.test(head)) return [];
    return head.split(",").some((s) => !/^\.drill(?![\w])|^:root:has\(\.drill\) body$/.test(s.trim())) ? [head] : [];
  });
}

const DRILL_CSS = "src/app/drill.css";

test("[DR1] drill.css의 모든 규칙은 .drill 안에만 닿는다 — 통화 화면 · 옮기지 않은 화면 0", () => {
  const css = readFileSync(DRILL_CSS, "utf8");
  assert.ok(topBlocks(stripComments(css)).length > 5);
  assert.deepEqual(outOfScope(css), []);
  assert.deepEqual(outOfScope(`${css}\nbutton { padding: 0 }\n@layer base { h1 { margin: 0 } }`), ["button", "h1"], "역검증");
});

test("[DR2] 훈련 화면은 .drill로 감싸지 않는다", () => {
  for (const f of ["src/app/session/play/page.tsx", "src/components/MessengerChatRoom.tsx", "src/components/CallLegScreens.tsx", "src/components/InCallSmsOverlay.tsx", "src/components/MessengerFakeLanding.tsx"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /ui\/drill|lib\/drill|className="drill/, f);
  }
});

test("[DR3] 화면마다의 CSS는 제 이름표(.s-…) 하나 안에만 있고, 되풀이되는 움직임은 줄이기 설정에서 멈춘다", () => {
  for (const file of globSync("src/app/**/*.css").map((f) => f.replaceAll("\\", "/"))) {
    if (/\/(globals|motion)\.css$/.test(file)) continue;
    const css = stripComments(readFileSync(file, "utf8"));
    if (file !== DRILL_CSS) {
      const heads = topBlocks(css).map(([head]) => head);
      assert.ok(heads.every((h) => /^\.s-[a-z-]+$|^@keyframes s-/.test(h)), `${file}: ${heads.join(" | ")}`);
    }
    if (/animation\s*:[^;}]*\binfinite\b/.test(css)) {
      assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?animation:\s*none/, `${file}: 멈춤 규칙이 없다`);
    }
  }
});

test("[DR4] 소리 23개 = 묶음의 이름 · 통화와 복제 대기 주소에서는 막는다", () => {
  assert.deepEqual(Object.keys(JSON.parse(readFileSync("src/assets/drill/snd.json", "utf8"))).sort(), [...SND_NAMES].sort());
  assert.equal(SND_NAMES.length, 23);
  for (const p of ["/session/play", "/session/play/", "/session/chat", "/session/messenger", "/clone/wait", "/clone/wait/"]) assert.equal(isSndBlocked(p), true, p);
  for (const p of ["/", "/login", "/session/end", "/scenarios/difficulty", "/onboarding/record", "/challenge/join", "/report/rewind"]) assert.equal(isSndBlocked(p), false, p);
});

test("[DR5] 막는 판정은 울리는 순간에 다시 보고, 훈련 화면에 들어가면 오디오와 덮개를 걷는다", () => {
  const snd = readFileSync("src/lib/drill/snd.ts", "utf8");
  const start = snd.slice(snd.indexOf("async function start("), snd.indexOf("source.start()"));
  assert.equal(start.match(/!allowed\(\)/g)?.length, 2, "받기 전 · 울리기 직전 두 번");
  for (const f of ["sndWarm(): void", "wake(): boolean"]) assert.match(snd.slice(snd.indexOf(f)), /^[^\n]*\n\s*if \(!allowed\(\)\) return/, `${f} — 막힌 곳에서는 파일도 장치도 건드리지 않는다`);
  assert.match(snd, /const allowed = .*sndOn\(\) && !muted && !isSndBlocked\(location\.pathname\)/);
  const template = readFileSync("src/app/template.tsx", "utf8");
  assert.match(template, /if \(!animate\) dropHold\(\);\s*if \(isSndBlocked\(pathname\)\) sndQuiet\(\);/);
  assert.match(template, /if \(isHolding\(\) \|\| el\.querySelector\("\.drill"\)\) return;/);
});

test("[DR6] 위험한 말 고르기 — 시킨 말에만, 못 고르면 빈 값", () => {
  assert.equal(penOf("성함과 주민등록번호를 말씀해 주시겠습니까?"), "주민등록번호를 말씀해 주시겠습니까");
  assert.equal(penOf("오늘 안에 등록하지 않으시면 환급금이 소멸됩니다."), "");
  assert.equal(penOf("안녕하세요. 서울중앙지검 수사관입니다."), "");
});

test("[DR7] 시간 줄 — 화면에서 잰 칸 폭을 주면 그 폭으로 자리를 정한다(안 주면 종전 값)", () => {
  assert.equal(momentTrack([101], 252)?.tabWidth, 17.5);
  const wide = momentTrack([20, 40, 101, 112, 196, 233], 240, 5);
  assert.equal(wide?.tabWidth, 5);
  assert.equal(wide?.tabs?.length, 6, "넓은 화면에서는 여섯 곳도 한 줄이다");
  assert.equal(momentTrack([20, 40, 101, 112, 196, 233], 240)?.tabs, null);
});

const every = (p: Pace) => Array.from({ length: p.D / 5 + 1 }, (_, i) => poseAt(p, i * 5));

test("[DR8] 문을 지나는 박자 — 바로 반응하고, 문이 열린 다음 들어가고, 문턱에서 가장 빠르고, 길게 가라앉는다(두 번째부터도)", () => {
  assert.ok(ENTER.D > AGAIN.D && AGAIN.D >= 1000, "두 번째가 다시 배속처럼 짧아졌다");
  for (const p of [ENTER, AGAIN]) {
    const all = every(p);
    const step = all.map((q, i) => (i ? q.z - all[i - 1].z : 0));
    assert.ok(poseAt(p, 100).turn >= 7, "100ms 안에 문이 벌어지지 않는다");
    assert.ok(all.every((q) => q.turn >= 90 || q.z < 0.02), "문이 열리기 전에 들어간다");
    assert.ok(all.every((q) => q.turn > 120 || wallScale(q.z) < 1.3), "덜 열린 문짝 옆을 지난다");
    const fastest = all[step.indexOf(Math.max(...step))].z;
    assert.ok(fastest > 0.75 && fastest < 1.05, `가장 빠른 곳이 문턱이 아니다(${fastest})`);
    assert.ok(DEPTH - poseAt(p, p.D * 0.75).z < DEPTH * 0.1 && poseAt(p, p.D).z === DEPTH, "가라앉는 끝이 짧다");
    assert.ok(timeAt(p, 1) >= 460, "문을 지나는 소리를 앞당길 자리가 없다");
  }
});

test("[DR9] 뒤로 나오기 — 벽 글자와 문짝이 코앞에 확대되지 않고, 앞 화면의 멈춘 모습에서 시작해 닫힌 문으로 끝난다", () => {
  const all = every(LEAVE);
  const [first, last] = [all[0], all[all.length - 1]];
  assert.ok(LEAVE.D <= 1000);
  assert.deepEqual([first.z, first.x, first.floor, first.dim, first.words], [DEPTH, 1, 0, 0, 0]);
  assert.deepEqual([last.z, last.x, last.turn, last.words, last.leak], [0, 0, 0, 1, 0]);
  all.forEach((q, i) => {
    if (q.words > 0.02) assert.ok(wallScale(q.z) <= 1.6, `글자가 ${wallScale(q.z)}배`);
    if (q.turn < 96) assert.ok(wallScale(q.z) <= 1.2, `문짝이 ${wallScale(q.z)}배일 때 닫힌다`);
    if (i) assert.ok(q.z <= all[i - 1].z && q.turn <= all[i - 1].turn, "되돌아갔다");
  });
  // 원인이던 것: 길이가 다른 애니메이션을 음수 배속으로 돌리면 문짝만 먼저 닫힌다. 한 시계로만 움직인다.
  const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code("src/app/scenarios/doorScene.ts"), /playbackRate|currentTime|\.reverse\(/);
  // 가장자리를 밀어 돌아오면 브라우저의 움직임 위에 장면을 겹치지 않는다.
  assert.match(code("src/lib/drill/passage.ts"), /swiped = event\.hasUAVisualTransition === true/);
  assert.match(code("src/app/scenarios/DoorScreen.tsx"), /const door = from\.current && !pop\.current\.swiped && /);
  // 배포용 빌드의 라우터는 popstate를 받은 그 자리에서 화면을 바꾼다 — 라우터보다 먼저 적어야 안다.
  assert.match(code("src/instrumentation-client.ts"), /import "@\/lib\/drill\/passage";/);
});
