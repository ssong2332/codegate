// 첫 화면 긴 랜딩(상품 페이지형 시안 · 2026-12-07) 시험 —
// 통계 원문 일치 · 다른 수치 0 · 실제 시나리오만 · 금지 문구 · reduced-motion · 카운트업 접근성 · 히어로 시작 버튼 · 로그인 이동 유지.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DAMAGE_STAT_TEXT } from "./designCopy.ts";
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

test("[LP1] 숫자 띠 — 카운트업 끝값이 원문 글자와 같다 · 스크린리더는 원문 한 문장", () => {
  assert.equal(formatEokWon(DAMAGE_AMOUNT_EOK), "1조 1,330억 원");
  assert.equal(formatCases(DAMAGE_CASES), "21,588건");
  assert.ok(DAMAGE_STAT_TEXT.includes(formatEokWon(DAMAGE_AMOUNT_EOK)) && DAMAGE_STAT_TEXT.includes(formatCases(DAMAGE_CASES)));
  // 세는 도중 값도 같은 꼴(1조 미만 · 0)
  assert.equal(formatEokWon(0), "0억 원");
  assert.equal(formatEokWon(9999.6), "1조 0억 원");
  assert.equal(formatEokWon(5432.1), "5,432억 원");
  assert.ok(page.includes('<p className="sr-only">{DAMAGE_STAT_TEXT}</p>'));
  const countUp = codeOnly("src/components/ui/CountUp.tsx");
  assert.ok(countUp.includes('aria-hidden="true"'), "세는 숫자는 스크린리더가 읽지 않는다");
  assert.ok(!/aria-live/.test(countUp + page), "aria-live 0");
  assert.ok(countUp.includes('className="invisible col-start-1 row-start-1"'), "최종 값 자리 잡기(CLS 0)");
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

test("[LP6] reduced-motion — 등장 · 카운트업 · 벨 고리 전부 끈다(전환 · JS 모두)", () => {
  const motion = read("src/app/motion.css");
  const reduced = [...motion.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(reduced, /\.landing-reveal \{\s*transition: none;/);
  assert.match(reduced, /\.landing-reveal-pending \{\s*opacity: 1;\s*transform: none;/);
  for (const f of ["src/components/ui/Reveal.tsx", "src/components/ui/CountUp.tsx"]) {
    assert.ok(read(f).includes('matchMedia("(prefers-reduced-motion: reduce)").matches) return;'), f);
    assert.ok(!/useState|setState/.test(codeOnly(f)), `${f} — 상태 없이 class · 글자만 바꾼다`);
  }
  assert.ok(/\.call-ring-pulse,/.test(read("src/app/globals.css").match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)?.[0] ?? ""));
  // 등장은 transform/opacity만
  const rule = motion.slice(motion.indexOf(".landing-reveal {"), motion.indexOf("}", motion.indexOf(".landing-reveal {")));
  assert.ok(/opacity/.test(rule) && /transform/.test(rule) && !/height|width|top|margin/.test(rule.replace(/transition-delay/, "")));
});

test("[LP7] 히어로 — 시작 버튼 · 앱 안 고지가 첫 섹션 안 · 3단계 목록은 히어로 밖 · 로그인 이동 그대로", () => {
  const hero = page.slice(page.indexOf('<section aria-labelledby="landing-hero-title"'), page.indexOf('<section aria-labelledby="landing-stat-title"'));
  assert.ok(hero.includes('<CtaPanel className="mt-4" href="/login"'));
  assert.ok(hero.includes("진짜 전화 · 문자는 오지 않습니다"));
  assert.ok(!hero.includes("<ol"), "히어로에 목록이 늘면 360×640에서 시작 버튼이 밀린다");
  assert.equal((page.match(/<CtaPanel[^>]*href="\/login"/g) ?? []).length, 2, "히어로 · 마지막 두 곳");
  assert.ok(page.includes("if (loading || user) return null;"));
  assert.ok(page.includes('router.replace(ageVerified ? "/scenarios" : "/onboarding/age-gate");'));
  assert.ok(page.includes('if (!granted) {\n          router.replace("/onboarding/consent");'.replace(/\n/g, "\r\n")) || page.includes('if (!granted) {\n          router.replace("/onboarding/consent");'));
});
