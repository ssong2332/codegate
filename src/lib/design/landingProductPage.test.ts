// 첫 화면 긴 랜딩(상품 페이지형 시안 · 2026-12-07) 시험 —
// 통계 원문 일치 · 다른 수치 0 · 실제 시나리오만 · 금지 문구 · reduced-motion · 히어로 시작 버튼 · 로그인 이동 유지 · 예고편과 붉은 펜(UX D-171).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { DAMAGE_STAT_TEXT } from "./designCopy.ts";
import { SITE_TOKENS } from "./siteTokens.ts";
import {
  DAMAGE_AMOUNT_EOK,
  DAMAGE_CASES,
  LANDING_COPY,
  LANDING_FLOW_STEPS,
  LANDING_SAFETY_POINTS,
  LANDING_SCENARIO_TYPES,
  formatCases,
  formatEokWon,
} from "./landingContent.ts";

const read = (f: string) => readFileSync(f, "utf8");
const codeOnly = (f: string) => read(f).replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const page = codeOnly("src/app/page.tsx");
// 화면에 보이는 글자만(시나리오 id는 내부 값이라 뺀다 — id에 상호 글자가 들어 있다).
const allCopy = JSON.stringify([LANDING_COPY, LANDING_FLOW_STEPS, LANDING_SCENARIO_TYPES.map(({ title, body }) => ({ title, body })), LANDING_SAFETY_POINTS]);

test("[LP1] 피해 수치 — 화면 문장의 두 값이 원문 글자와 같다 · 스크린리더는 원문 한 문장", () => {
  assert.equal(formatEokWon(DAMAGE_AMOUNT_EOK), "1조 1,330억 원");
  assert.equal(formatCases(DAMAGE_CASES), "21,588건");
  assert.ok(DAMAGE_STAT_TEXT.includes(formatEokWon(DAMAGE_AMOUNT_EOK)) && DAMAGE_STAT_TEXT.includes(formatCases(DAMAGE_CASES)));
  // 1조 미만 · 0 · 반올림도 같은 꼴
  assert.equal(formatEokWon(0), "0억 원");
  assert.equal(formatEokWon(9999.6), "1조 0억 원");
  assert.equal(formatEokWon(5432.1), "5,432억 원");
  assert.ok(page.includes('<p className="sr-only">{DAMAGE_STAT_TEXT}</p>'));
  // UX D-171(2026-12-25) — 숫자 세기(CountUp)를 없애고 한 문장으로 쓴다. 값은 여전히 이름표 + 포맷 함수로만 조합한다.
  assert.match(page, /<p aria-hidden="true"[^\n]*\s*\{LANDING_COPY\.statPeriod\}[\s\S]*?\{formatEokWon\(DAMAGE_AMOUNT_EOK\)\}[\s\S]*?\{formatCases\(DAMAGE_CASES\)\}/);
  assert.ok(!/aria-live/.test(page), "aria-live 0");
});

test("[LP2] 다른 수치 0 — 화면 문구 · 첫 화면 코드의 금액 · 건수 · 비율은 원문 두 값뿐", () => {
  const units = /\d[\d,]*\s*(?:조|억|건|%|만\s*원)/g;
  assert.deepEqual(allCopy.match(units) ?? [], []);
  assert.deepEqual(page.match(units) ?? [], []);
  assert.ok(!/1조 2,578억|12,578/.test(allCopy + page), "2차 출처 연간 수치 금지");
});

test("[LP3] 수법 유형 카드 — 실제로 있고 목록에서 빠지지 않은 시나리오만", () => {
  const ids = new Map<string, string>();
  for (const f of readdirSync("src/content/scenarios").filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
    const src = read(`src/content/scenarios/${f}`);
    for (const m of src.matchAll(/SCENARIO_ID = "([^"]+)"/g)) ids.set(m[1], src);
  }
  assert.ok(ids.size >= 10, "시나리오 파서가 죽었다");
  for (const type of LANDING_SCENARIO_TYPES) {
    assert.ok(type.scenarioIds.length > 0, type.title);
    for (const id of type.scenarioIds) {
      assert.ok(ids.has(id), `${type.title} — 없는 시나리오 ${id}`);
      assert.ok(!/mergedInto: "/.test(ids.get(id)!), `${type.title} — 목록에서 빠진 시나리오 ${id}`);
    }
  }
});

test("[LP4] 금지 문구 — 공포 · 과신 · 실존 민간 상호 · 운영 주체 0", () => {
  const text = allCopy + page;
  assert.ok(!/당신도|누구나 당|이제 안전|완벽|100%|절대/.test(text));
  assert.ok(!/카카오|kakao|토스|네이버|국민은행|신한|우리은행|하나은행|농협/i.test(text));
  assert.ok(!/운영 주체|운영자|주관/.test(text));
});

test("[LP5] 안심 문구는 개인정보처리방침에 적힌 사실이다", () => {
  const legal = read("src/lib/legal/legalContent.ts");
  assert.ok(legal.includes("목소리 녹음 파일: 해당 훈련이 끝나면 바로 삭제합니다"));
  assert.ok(legal.includes("서비스는 만 14세 이상만 이용할 수 있습니다"));
  assert.ok(/'내 정보' 화면의 '기록 삭제 · 탈퇴'에서 언제든 삭제/.test(legal));
  assert.ok(!/일 뒤 (?:자동 )?삭제/.test(JSON.stringify(LANDING_SAFETY_POINTS)), "기록 자동 삭제 기한은 없다 — 기한을 약속하지 않는다");
});

// UX D-171(2026-12-25) — 스크롤 등장(Reveal) · 숫자 세기(CountUp)를 없앴다. 첫 화면의 움직임은 예고편(.ct-*)과 그 안의 붉은 펜 줄뿐이다.
test("[LP6] 움직임 — 스크롤 등장 · 숫자 세기 0 · 예고편과 펜 줄은 reduced-motion에서 전부 꺼진다 · 벨 고리도", () => {
  const motion = read("src/app/motion.css");
  assert.ok(!/IntersectionObserver|requestAnimationFrame|<Reveal|<CountUp|e2-rise/.test(page + codeOnly("src/components/CallTrailer.tsx")));
  const off = [...motion.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  const rule = off.match(/\.pen-draw,([^{]*)\{\s*animation: none;/)?.[1] ?? "";
  for (const cls of ["ct-phone", "ct-ring", "ct-number", "ct-in"]) assert.ok(rule.includes(`.${cls}`), `.${cls}가 reduced-motion에서 안 꺼진다`);
  // 예고편은 transform · opacity(+ 숨김)만, 펜 줄은 배경 크기만 움직인다.
  const props = (name: string) => [...(motion.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "").matchAll(/([a-z-]+):/g)].map((m) => m[1]);
  for (const name of ["ct-shake", "ct-ring-out", "ct-number", "ct-in"]) {
    assert.ok(props(name).length > 0 && props(name).every((p) => ["transform", "opacity", "visibility"].includes(p)), `${name}: ${props(name)}`);
  }
  assert.deepEqual(props("pen-draw"), ["background-size"]);
  assert.ok(/\.call-ring-pulse,/.test(read("src/app/globals.css").match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)?.[0] ?? ""));
});

test("[LP7] 히어로 — 시작 버튼 · 앱 안 고지가 첫 섹션 안 · 3단계 목록은 히어로 밖 · 로그인 이동 그대로", () => {
  const hero = page.slice(page.indexOf('<section aria-labelledby="landing-hero-title"'), page.indexOf('<section aria-labelledby="landing-stat-title"'));
  // UX D-178 — 시작 단추는 공통 큰 단추(.go).
  assert.match(hero, /<Link href="\/login" className="go">\s*훈련 시작하기\s*<\/Link>/);
  assert.ok(hero.includes("실제 돈은 오가지 않습니다"));
  assert.ok(hero.includes("진짜 전화 · 문자는 오지 않습니다"));
  assert.ok(!hero.includes("<ol"), "히어로에 목록이 늘면 360×640에서 시작 버튼이 밀린다");
  assert.equal((page.match(/<Link href="\/login" className="go">/g) ?? []).length, 2, "히어로 · 마지막 두 곳");
  assert.ok(page.includes("if (loading || user) return null;"));
  assert.ok(page.includes('router.replace(ageVerified ? "/scenarios" : "/onboarding/age-gate");'));
  assert.ok(page.includes('if (!granted) {\n          router.replace("/onboarding/consent");'.replace(/\n/g, "\r\n")) || page.includes('if (!granted) {\n          router.replace("/onboarding/consent");'));
});

test("[LP8] 예고편 — 거절 · 받기 그림 0 · 붉은 펜은 수상한 말과 짚음 제목 두 곳 · 펜 그림의 색 = 토큰", () => {
  const trailer = codeOnly("src/components/CallTrailer.tsx");
  // 거절을 눌러도 통화로 넘어가는 그림이 되지 않게(UX D-171) — 누를 수 있는 것은 멈추기 단추 하나뿐이다.
  assert.ok(!/bg-danger|bg-success|ct-pulse|rotate-\[135deg\]|거절|받기/.test(trailer), "거절 · 받기 그림이 되살아났다");
  assert.equal((trailer.match(/<button/g) ?? []).length, 1);
  assert.equal((trailer.match(/className="pen /g) ?? []).length, 2);
  assert.match(trailer, /<span className="pen pen-on-dark pen-draw[^"]*">지금 통화를 끊지 말고<\/span>/);
  assert.match(trailer, /<span className="pen pen-draw[^"]*"[^>]*?=> setState\("done"\)\}>\s*여기서 속을 뻔합니다\s*<\/span>/);
  // data URI는 CSS 변수를 못 읽어 색을 따로 적는다 — 토큰만 바꾸면 여기서 걸린다.
  const css = read("src/app/globals.css");
  const fill = (cls: string) => css.slice(css.indexOf(`  .${cls} {`)).match(/fill='%23([0-9A-F]{6})'/)?.[1];
  assert.equal(`#${fill("pen")}`, SITE_TOKENS.pen);
  assert.equal(`#${fill("pen-on-dark")}`, SITE_TOKENS["pen-on-dark"]);
});

// UX D-178 — 새 첫 화면의 장면(HeroScene). 글자가 아니라 지켜야 할 성질만 본다.
test("[LP9] 장면 — 되풀이 0 · 움직임 줄이기에서 돌지 않음 · 떠날 때 걷기 · 멈추기 단추 · 그림 합계 500KB 이하", () => {
  const scene = codeOnly("src/app/HeroScene.tsx");
  assert.ok(!/infinite|iterations|setInterval/.test(scene), "한 번 돌고 멈춘다");
  assert.match(scene, /if \(calm\) return set\("calm"\);/);
  for (const label of ["멈추기", "이어 보기", "끊는 장면 다시 보기"]) assert.ok(scene.includes(label), label);
  const cleanup = scene.slice(scene.indexOf("return () => {\n    gone = true;".replace(/\n/g, scene.includes("\r\n") ? "\r\n" : "\n")));
  for (const needle of ["drop();", "clearTimeout(limit)", "sndStop();"]) assert.ok(cleanup.includes(needle), needle);
  const size = (name: string) => statSync(`src/assets/drill/${name}.webp`).size;
  const frames = [...Array.from({ length: 21 }, (_, i) => `turn${i}`), ...Array.from({ length: 7 }, (_, i) => `run${i + 1}`)].reduce((sum, n) => sum + size(n), 0);
  assert.ok(frames + size("room") + size("dark") <= 500 * 1024, "휴대폰");
  assert.ok(frames + size("room-wide") + size("dark-wide") <= 500 * 1024, "넓은 화면");
});
