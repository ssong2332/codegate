// §88(docs/Architecture.md §88.4 G629 · UX D-131 · DECISIONS #199) — "이번 훈련 속 내 정보" 입력 쪽.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMPTY_PERSONA_CARD_FORM,
  PERSONA_CARD_INVALID_REASON,
  PERSONA_CARD_NOT_APPLICABLE_REASON,
  PERSONA_CARD_SCENARIO_IDS,
  PERSONA_INPUT_COPY,
  PERSONA_REGION_OPTIONS,
  personaCardErrorLine,
  personaCardInputVisible,
  personaRevealScroll,
  readPersonaCardForm,
  PERSONA_BIRTH_DAY_OPTIONS,
  PERSONA_BIRTH_MONTH_OPTIONS,
  PERSONA_REVEAL_SCROLL_MARGIN_PX,
  PERSONA_CARD_THREAT_KIND,
  PERSONA_CHILD_ACADEMY_OPTIONS,
  PERSONA_CHILD_GRADE_OPTIONS,
  PERSONA_JOB_OPTIONS,
  personaCardKindFor,
  personaJobOptionsFor,
  personaInputGuide,
  personaInvalidLine,
  type PersonaCardForm,
} from "./personaCardInput.ts";
import { PERSONA_CARD_COPY, PERSONA_REPORT_COPY, readPersonaBlock, resolvePersonaBlockCopy } from "./personaCard.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const UX = read("../../../docs/UX.md");
const SERVER_CATALOG = read("../../../functions/src/scenarios/personaCardCatalog.ts");
const SERVER_PUBLIC_META = read("../../../functions/src/scenarios/publicMeta.ts");
const codeOnly = (rel: string) =>
  read(rel)
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))
    .join("\n");
const NOW_YEAR = 2026;
/** 칸 일부만 적은 폼(나머지 = 빈 칸). */
const form = (partial: Partial<PersonaCardForm>): PersonaCardForm => ({ ...EMPTY_PERSONA_CARD_FORM, ...partial });

test("[G629] 입력 · 고지 · 리포트 새 문면 = docs/UX.md D-131 · D-133 정본(굵게) 글자 그대로", (t) => {
  const texts = [
    ...Object.values(PERSONA_INPUT_COPY),
    PERSONA_CARD_COPY.noticeInput,
    PERSONA_REPORT_COPY.r2FactSelfInput,
    PERSONA_REPORT_COPY.r2FactSender,
    PERSONA_REPORT_COPY.tailSelfInput,
    PERSONA_REPORT_COPY.tailSender,
    // §93(UX D-136) — 협박형 교훈.
    PERSONA_REPORT_COPY.childExplanation,
    PERSONA_REPORT_COPY.childAction,
    PERSONA_REPORT_COPY.selfThreatExplanation,
    PERSONA_REPORT_COPY.selfThreatAction,
  ];
  for (const text of texts) assert.ok(UX.includes(`**${text}**`), `UX.md 정본에 없는 문면: ${text}`);
  t.diagnostic(`[G629] 정본 대조 ${texts.length}건 일치`);
  const tampered = PERSONA_INPUT_COPY.sendGuide.replace("보이지 않습니다", "보이지 않아요");
  assert.equal(UX.includes(`**${tampered}**`), false, "[G629 역방향] 한 글자 바꾼 사본이 정본 대조를 통과했다");
});

test("[G629] 시 · 도 선택지 · 대상 시나리오 = 서버 카탈로그(소스 대조)", () => {
  const serverRegions = [...SERVER_CATALOG.matchAll(/\{ name: "([^"]+)", shortNames:/g)].map((m) => m[1]);
  assert.deepEqual([...PERSONA_REGION_OPTIONS], serverRegions);
  // 서버 대상 = 상수 이름 4개 → publicMeta의 ID 문자열.
  const block = /export const PERSONA_CARD_SCENARIOS: readonly string\[\] = \[([\s\S]*?)\];/.exec(SERVER_CATALOG)![1]!;
  const ids = [...block.matchAll(/(\w+_SCENARIO_ID)/g)].map((m) => {
    const id = new RegExp(`export const ${m[1]} = "([^"]+)";`).exec(SERVER_PUBLIC_META)?.[1];
    assert.ok(id, `${m[1]}을 publicMeta에서 못 찾았다`);
    return id;
  });
  assert.deepEqual([...PERSONA_CARD_SCENARIO_IDS].sort(), ids.sort());
  // §93 — 고정 선택지 3종 · 협박형 종류가 서버 카탈로그와 같다(소스 대조 — 한쪽만 고치면 서버가 목록 밖 값으로 거부한다).
  const serverList = (name: string) => {
    const body = new RegExp(`export const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(SERVER_CATALOG)?.[1];
    assert.ok(body, `${name}을 서버 카탈로그에서 못 찾았다`);
    return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual([...PERSONA_JOB_OPTIONS], serverList("PERSONA_JOB_OPTIONS"));
  assert.deepEqual([...PERSONA_CHILD_GRADE_OPTIONS], serverList("PERSONA_CHILD_GRADE_OPTIONS"));
  assert.deepEqual([...PERSONA_CHILD_ACADEMY_OPTIONS], serverList("PERSONA_CHILD_ACADEMY_OPTIONS"));
  const kindBlock = /export const PERSONA_CARD_KIND: Readonly<Record<string, PersonaCardKind>> = \{([\s\S]*?)\};/.exec(SERVER_CATALOG)![1]!;
  const serverThreat = [...kindBlock.matchAll(/\[(\w+_SCENARIO_ID)\]: "(child-threat|self-threat)"/g)].map((m) => [
    new RegExp(`export const ${m[1]} = "([^"]+)";`).exec(SERVER_PUBLIC_META)![1],
    m[2],
  ]);
  assert.deepEqual(Object.entries(PERSONA_CARD_THREAT_KIND).sort(), serverThreat.sort());
});

test("[UX D-131 (1) · D-136 (1)] 입력 블록 노출 — 대상 11종 × 고급 × 통화형만", () => {
  assert.equal(PERSONA_CARD_SCENARIO_IDS.length, 11); // 2026-12-13 대리구매(노쇼) +1
  for (const id of PERSONA_CARD_SCENARIO_IDS) {
    assert.equal(personaCardInputVisible(id, "advanced", undefined), true, id);
    assert.equal(personaCardInputVisible(id, "intermediate", undefined), false, id);
    assert.equal(personaCardInputVisible(id, null, undefined), false, id);
    assert.equal(personaCardInputVisible(id, "advanced", "messenger"), false, id);
  }
  // §93 — 자녀 납치 협박도 대상이다(자녀 칸). 가족 사칭은 여전히 대상 밖.
  assert.equal(personaCardInputVisible("kidnapping-threat", "advanced", undefined), true);
  assert.equal(personaCardInputVisible("family-accident-deepvoice", "advanced", undefined), false);
  assert.equal(personaCardInputVisible(null, "advanced", undefined), false);
});

test("[UX D-136 (2)] 칸 판정표 — 카드 종류 · 종류의 칸만 원값에 싣는다(다른 종류 칸에 남은 값은 버림) · 안내 · 오류 문면", () => {
  assert.equal(personaCardKindFor("kidnapping-threat"), "child-threat");
  assert.equal(personaCardKindFor("reputation-blackmail-scam"), "self-threat");
  assert.equal(personaCardKindFor("tax-refund-scam"), "identity");
  assert.equal(personaCardKindFor("family-accident-deepvoice"), null);
  assert.equal(personaCardKindFor(null), null);
  const filled = form({
    name: "홍길동",
    birthYear: "1962",
    region: "경기도",
    job: "교사",
    childName: " 김민준 ",
    childGrade: "초등학교 3학년",
    childAcademy: "영어학원",
  });
  // 2026-12-06 P6(설계 D8) — 기관형도 하는 일을 싣는다.
  assert.deepEqual(readPersonaCardForm(filled, NOW_YEAR, "identity"), {
    ok: true,
    input: { name: "홍길동", birthYear: 1962, region: "경기도", job: "교사" },
  });
  assert.deepEqual(readPersonaCardForm(filled, NOW_YEAR, "self-threat"), {
    ok: true,
    input: { name: "홍길동", birthYear: 1962, region: "경기도", job: "교사" },
  });
  assert.deepEqual(readPersonaCardForm(filled, NOW_YEAR, "child-threat"), {
    ok: true,
    input: { childName: "김민준", childGrade: "초등학교 3학년", childAcademy: "영어학원" },
  });
  // 기본값(종류 미전달) = 기관형(종전 호출부 그대로).
  assert.deepEqual(readPersonaCardForm(filled, NOW_YEAR), readPersonaCardForm(filled, NOW_YEAR, "identity"));
  assert.deepEqual(readPersonaCardForm(EMPTY_PERSONA_CARD_FORM, NOW_YEAR, "child-threat"), { ok: true, input: undefined });
  for (const bad of [
    form({ childGrade: "중학교 1학년" }), // 이름 없이 학년
    form({ childAcademy: "영어학원" }), // 이름 없이 학원
    form({ childName: "준" }),
    form({ childName: "김민준", childAcademy: "○○어학원" }),
  ]) {
    assert.deepEqual(readPersonaCardForm(bad, NOW_YEAR, "child-threat"), { ok: false }, JSON.stringify(bad));
  }
  assert.deepEqual(readPersonaCardForm(form({ job: "삼성전자" }), NOW_YEAR, "self-threat"), { ok: false });
  assert.equal(personaInputGuide("self", "child-threat"), PERSONA_INPUT_COPY.selfGuideChild);
  assert.equal(personaInputGuide("send", "self-threat"), PERSONA_INPUT_COPY.sendGuideThreat);
  assert.equal(personaInputGuide("self", "identity"), PERSONA_INPUT_COPY.selfGuide);
  assert.equal(personaInvalidLine("child-threat"), PERSONA_INPUT_COPY.invalidChild);
  assert.equal(personaInvalidLine(null), PERSONA_INPUT_COPY.invalid);
  assert.equal(personaCardErrorLine(PERSONA_CARD_INVALID_REASON, "child-threat"), PERSONA_INPUT_COPY.invalidChild);
});

test("[UX D-136 (5)] 리포트 협박형 교훈 — context로 설명 · 대처만 갈린다(제목 · 사실 · 꼬리 무변경) · 모르는 context = 기관형", () => {
  const items = [{ label: "자녀 이름", value: "김민준", scammerTurnIndex: 0 }];
  const child = readPersonaBlock({ state: "R-1", items, inputBy: "self", context: "child-threat" })!;
  const copy = resolvePersonaBlockCopy(child);
  assert.equal(copy.title, PERSONA_REPORT_COPY.r1Title);
  assert.equal(copy.explanation, PERSONA_REPORT_COPY.childExplanation);
  assert.equal(copy.action, PERSONA_REPORT_COPY.childAction);
  assert.equal(copy.tail, PERSONA_REPORT_COPY.tailSelfInput);
  const self = resolvePersonaBlockCopy(readPersonaBlock({ state: "R-2", items: [{ label: "이름", value: "홍길동" }], inputBy: "sender", context: "self-threat" })!);
  assert.equal(self.fact, PERSONA_REPORT_COPY.r2FactSender);
  assert.equal(self.explanation, PERSONA_REPORT_COPY.selfThreatExplanation);
  assert.equal(self.action, PERSONA_REPORT_COPY.selfThreatAction);
  const unknown = readPersonaBlock({ state: "R-1", items, context: "evil" })!;
  assert.equal(unknown.context, undefined);
  assert.equal(resolvePersonaBlockCopy(unknown).explanation, PERSONA_REPORT_COPY.r1Explanation);
});

test("[UX D-131 (3)(4)] 칸 상태 → 원값 — 비면 필드 부재 · 넣은 칸만 · 형식 오류는 진행 안 함", () => {
  assert.deepEqual(readPersonaCardForm(EMPTY_PERSONA_CARD_FORM, NOW_YEAR), { ok: true, input: undefined });
  assert.deepEqual(readPersonaCardForm(form({ name: "  " }), NOW_YEAR), { ok: true, input: undefined });
  assert.deepEqual(readPersonaCardForm(form({ name: " 홍길동 ", birthYear: "1962", region: "경기도" }), NOW_YEAR), {
    ok: true,
    input: { name: "홍길동", birthYear: 1962, region: "경기도" },
  });
  assert.deepEqual(readPersonaCardForm(form({ birthYear: "1970" }), NOW_YEAR), { ok: true, input: { birthYear: 1970 } });
  for (const bad of [
    form({ name: "홍" }),
    form({ name: "홍길동1" }),
    form({ birthYear: "62" }),
    form({ birthYear: "1919" }),
    form({ birthYear: String(NOW_YEAR - 13) }),
    form({ region: "수원시" }),
  ]) {
    assert.deepEqual(readPersonaCardForm(bad, NOW_YEAR), { ok: false }, JSON.stringify(bad));
  }
});

test("[UX D-133 (2)] 생일(월 · 일) — 둘 다 · 출생 연도와 함께 · 실제 날짜만 · 비우면 연도만(서버 G626 진리표와 같은 규칙)", () => {
  assert.deepEqual(readPersonaCardForm(form({ birthYear: "1965", birthMonth: "3", birthDay: "2" }), NOW_YEAR), {
    ok: true,
    input: { birthYear: 1965, birthMonth: 3, birthDay: 2 },
  });
  assert.deepEqual(readPersonaCardForm(form({ birthYear: "1964", birthMonth: "2", birthDay: "29" }), NOW_YEAR), {
    ok: true,
    input: { birthYear: 1964, birthMonth: 2, birthDay: 29 },
  });
  assert.deepEqual(readPersonaCardForm(form({ birthYear: "1965" }), NOW_YEAR), { ok: true, input: { birthYear: 1965 } });
  for (const bad of [
    form({ birthYear: "1965", birthMonth: "3" }), // 월만
    form({ birthYear: "1965", birthDay: "2" }), // 일만
    form({ birthMonth: "3", birthDay: "2" }), // 연도 없이(OQ-U102 권고안 = 거부)
    form({ birthYear: "1965", birthMonth: "2", birthDay: "29" }), // 평년
    form({ birthYear: "1965", birthMonth: "4", birthDay: "31" }),
    form({ birthYear: "1965", birthMonth: "13", birthDay: "1" }),
  ]) {
    assert.deepEqual(readPersonaCardForm(bad, NOW_YEAR), { ok: false }, JSON.stringify(bad));
  }
  assert.deepEqual([...PERSONA_BIRTH_MONTH_OPTIONS], Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual([...PERSONA_BIRTH_DAY_OPTIONS], Array.from({ length: 31 }, (_, i) => i + 1));
  // 서버 검증기도 같은 원값 이름을 받는다(소스 대조 — 클라만 이름을 바꾸면 서버가 "모르는 키"로 거부한다).
  const server = read("../../../functions/src/session/personaCard.ts");
  assert.ok(server.includes("const { name, birthYear, birthMonth, birthDay, region, ...rest } = raw as Record<string, unknown>;"));
});

test("[UX D-133 (3)] 가상 값 권고 — 개인정보 안내가 \"실제 정보 대신 가상의 값을 넣어 주세요\"로 시작한다", () => {
  assert.ok(PERSONA_INPUT_COPY.privacy.startsWith("실제 정보 대신 가상의 값을 넣어 주세요."));
});

test("[가상 값 안내 자리] 제목 바로 아래 · 첫 입력칸(은행 · 잔액 칸 포함)보다 앞 · 굵게 · 한 번만 · 비워 둬도 된다고 바로 말한다", () => {
  const component = codeOnly("../../components/PersonaCardInputFields.tsx");
  const lead = component.indexOf("{PERSONA_INPUT_COPY.privacy.slice(0, PRIVACY_LEAD_END)}");
  assert.ok(lead > component.indexOf("</h2>") && lead < component.indexOf("{personaInputGuide(mode, kind)}"), "제목과 설명 사이에 없다");
  for (const field of ["<input", "<select", "{extra}"]) assert.ok(lead < component.indexOf(field), `${field}보다 뒤에 있다 — 읽기 전에 진짜 정보를 넣는다`);
  assert.match(component, /<strong className="[^"]*font-bold[^"]*">\{PERSONA_INPUT_COPY\.privacy\.slice\(0, PRIVACY_LEAD_END\)\}/);
  // 나머지 문장(훈련 효과 · 쓰이는 곳)도 같은 상자에 한 번만 남는다.
  assert.equal(component.split("{PERSONA_INPUT_COPY.privacy.slice(").length, 3);
  assert.equal(component.includes("{PERSONA_INPUT_COPY.privacy}"), false, "같은 안내가 두 번 나온다");
  // 바로 뒤 설명이 여섯 갈래 모두 비워 둬도 된다고 말한다.
  for (const mode of ["self", "send"] as const) {
    for (const kind of ["identity", "child-threat", "self-threat"] as const) assert.match(personaInputGuide(mode, kind), /비워 두면/, `${mode} · ${kind}`);
  }
});

test("[UX D-133 (1)] 펼칠 때 자동 스크롤 — 화면 밖이면 스크롤(reduced-motion = 즉시) · 이미 다 보이면 움직이지 않는다", () => {
  assert.equal(personaRevealScroll({ top: 900, bottom: 1500 }, 800, false), "smooth");
  assert.equal(personaRevealScroll({ top: 900, bottom: 1500 }, 800, true), "auto");
  assert.equal(personaRevealScroll({ top: 400, bottom: 900 }, 800, false), "smooth"); // 아래가 잘림
  assert.equal(personaRevealScroll({ top: -50, bottom: 600 }, 800, false), "smooth"); // 위가 잘림
  assert.equal(personaRevealScroll({ top: 100, bottom: 700 }, 800, false), null);
});

test("[배선 · UX D-133 (1)] 입력 블록 — 나타날 때 1회 스크롤 · 포커스 이동 0 · 제목만 낭독 · 버튼 잠금(끝까지 스크롤) 방식 0", () => {
  const component = codeOnly("../../components/PersonaCardInputFields.tsx");
  assert.match(component, /const behavior = personaRevealScroll\(section\.getBoundingClientRect\(\), window\.innerHeight, reducedMotion\);/);
  assert.match(component, /window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/);
  assert.match(component, /section\.scrollIntoView\(\{ behavior, block: "start" \}\)/);
  assert.match(component, /\}, \[\]\);/, "나타날 때 1회(의존성 빈 배열)");
  assert.match(component, /<p aria-live="polite" className="sr-only">\s*\{announced \? title : ""\}/);
  assert.equal(/\.focus\(/.test(component), false, "포커스를 옮기면 어르신 기기에서 키보드가 바로 뜬다");
  assert.equal(/autoFocus/.test(component), false, "autoFocus 0");
  assert.ok(component.includes("scroll-mt-28"), "위 여백 클래스");
  assert.equal(PERSONA_REVEAL_SCROLL_MARGIN_PX, 28 * 4, "scroll-mt-28(7rem = 112px)과 상수가 같아야 한다");
  for (const page of ["../../app/scenarios/difficulty/page.tsx", "../../app/challenge/create/page.tsx"]) {
    const source = codeOnly(page);
    assert.equal(/onScroll|scrolledToBottom|reachedBottom/.test(source), false, `${page}: 끝까지 스크롤해야 버튼이 켜지는 방식은 쓰지 않는다`);
  }
});

test("[UX D-131 (3)] 서버 거부 사유 → 문면 · 다른 사유는 null(기존 오류 처리로)", () => {
  assert.equal(personaCardErrorLine(PERSONA_CARD_INVALID_REASON), PERSONA_INPUT_COPY.invalid);
  assert.equal(personaCardErrorLine(PERSONA_CARD_NOT_APPLICABLE_REASON), PERSONA_INPUT_COPY.notApplicable);
  assert.equal(personaCardErrorLine("difficulty-not-allowed"), null);
  assert.equal(personaCardErrorLine(null), null);
  const server = read("../../../functions/src/session/personaCard.ts");
  assert.ok(server.includes(`PERSONA_CARD_INVALID_REASON = "${PERSONA_CARD_INVALID_REASON}"`));
  assert.ok(server.includes(`PERSONA_CARD_NOT_APPLICABLE_REASON = "${PERSONA_CARD_NOT_APPLICABLE_REASON}"`));
});

test("[배선 · UX D-131 (1)] self = 난이도 화면 · send = 챌린지 만들기 화면이 같은 블록을 그리고, 원값만 보낸다(완성 카드 0)", () => {
  const difficulty = codeOnly("../../app/scenarios/difficulty/page.tsx");
  assert.match(difficulty, /const showPersonaInput = !isSendMode && personaCardInputVisible\(scenarioId, selected, scenario\?\.channel\);/);
  assert.match(difficulty, /<PersonaCardInputFields\s+mode="self"/);
  // 2026-11-09 판정표 RQ — 난이도 화면은 원값에 카드 거래 은행 · 잔액(기관형 · 실제 은행 = "real")을 합친 `personaRequest`를 싣는다(여전히 원값만 · 완성 카드 0).
  assert.match(difficulty, /\.\.\.\(personaRequest \? \{ personaCardInput: personaRequest \} : \{\}\),/);
  const create = codeOnly("../../app/challenge/create/page.tsx");
  assert.match(create, /const showPersonaInput = personaCardInputVisible\(scenarioId, difficultyLevel, scenario\?\.channel\);/);
  assert.match(create, /<PersonaCardInputFields\s+mode="send"/);
  // §93(UX D-136) — 두 화면 모두 시나리오 카드 종류를 칸 · 원값 읽기에 같은 값으로 넘긴다.
  for (const source of [difficulty, create]) {
    assert.match(source, /const personaKind = personaCardKindFor\(scenarioId\);/);
    assert.match(source, /kind=\{personaKind \?\? undefined\}/);
    assert.match(source, /readPersonaCardForm\(personaForm, undefined, personaKind \?\? undefined\)/);
  }
  assert.match(create, /\.\.\.\(personaCardInput \? \{ personaCardInput \} : \{\}\),/);
  for (const source of [difficulty, create]) assert.equal(/\bpersonaCard:/.test(source), false, "화면이 완성 카드를 보낸다");
});

// ── 2026-12-06 참가자 상황 반영 1단계 P6(설계 D8 · N6 · N7) ──
const MD_1204 = { month: 12, day: 4 }; // 기준일 2026-12-04(설계 문서 날짜) — 시험이 오늘 날짜에 묶이지 않게 주입한다.

test("[P6 N7 재현 · 경계] 생일 포함 만 14세 — 기준일 2026-12-04에 2012-12-04생 통과 · 2012-12-05생 거부 · 연도만이면 종전", () => {
  const born = (month: string, day: string) => form({ birthYear: "2012", birthMonth: month, birthDay: day });
  assert.deepEqual(readPersonaCardForm(born("12", "4"), NOW_YEAR, "identity", MD_1204), {
    ok: true,
    input: { birthYear: 2012, birthMonth: 12, birthDay: 4 },
  });
  assert.deepEqual(readPersonaCardForm(born("12", "5"), NOW_YEAR, "identity", MD_1204), { ok: false });
  assert.deepEqual(readPersonaCardForm(born("1", "1"), NOW_YEAR, "identity", MD_1204).ok, true);
  assert.deepEqual(readPersonaCardForm(born("12", "31"), NOW_YEAR, "identity", MD_1204), { ok: false });
  // 2011생은 월 · 일과 무관하게 통과 · 2013생은 거부.
  assert.equal(readPersonaCardForm(form({ birthYear: "2011", birthMonth: "12", birthDay: "31" }), NOW_YEAR, "identity", MD_1204).ok, true);
  assert.equal(readPersonaCardForm(form({ birthYear: "2013", birthMonth: "1", birthDay: "1" }), NOW_YEAR, "identity", MD_1204).ok, false);
  // 연도만 = 판정 불가라 종전 상한(올해 − 14) · 연도만 주입하면 월 · 일 판정 생략.
  assert.deepEqual(readPersonaCardForm(form({ birthYear: "2012" }), NOW_YEAR, "identity", MD_1204), { ok: true, input: { birthYear: 2012 } });
  assert.equal(readPersonaCardForm(born("12", "31"), NOW_YEAR).ok, true);
  // 날짜를 주입하지 않으면 오늘 기준 — 14년 전 오늘 + 1일은 거부 · 14년 전 오늘은 통과.
  const now = new Date();
  const y = now.getFullYear() - 14;
  const todayCut = form({ birthYear: String(y), birthMonth: String(now.getMonth() + 1), birthDay: String(now.getDate()) });
  assert.equal(readPersonaCardForm(todayCut).ok, now.getMonth() === 1 && now.getDate() === 29 ? false : true);
  const tomorrow = new Date(Date.UTC(y, now.getMonth(), now.getDate() + 1));
  assert.equal(
    readPersonaCardForm(form({ birthYear: String(y), birthMonth: String(tomorrow.getUTCMonth() + 1), birthDay: String(tomorrow.getUTCDate()) })).ok,
    tomorrow.getUTCFullYear() > y ? true : false,
  );
});

test("[P6 D8] 학생 선택지 · 기관형 하는 일 칸 — 서버 소스 대조", () => {
  assert.equal(PERSONA_JOB_OPTIONS.includes("학생"), true);
  assert.deepEqual(readPersonaCardForm(form({ job: "학생" }), NOW_YEAR, "identity"), { ok: true, input: { job: "학생" } });
  // X3(사용자 결정 2026-12-06) — 본인 협박형은 학생 선택지 0 · 다른 직업은 그대로.
  assert.deepEqual(readPersonaCardForm(form({ job: "학생" }), NOW_YEAR, "self-threat"), { ok: false });
  assert.deepEqual(readPersonaCardForm(form({ job: "교사" }), NOW_YEAR, "self-threat"), { ok: true, input: { job: "교사" } });
  assert.equal(personaJobOptionsFor("self-threat").includes("학생"), false);
  assert.equal(personaJobOptionsFor("identity").includes("학생"), true);
  const comp = codeOnly("../../components/PersonaCardInputFields.tsx");
  assert.ok(comp.includes("personaJobOptionsFor(kind).map("), "하는 일 선택지가 종류별 목록을 쓰지 않는다");
  assert.deepEqual(readPersonaCardForm(form({ job: "학생" }), NOW_YEAR, "child-threat"), { ok: true, input: undefined });
  assert.deepEqual(readPersonaCardForm(form({ job: "무직" }), NOW_YEAR, "identity"), { ok: false });
  // 서버 기관형 칸에 하는 일이 있다(클라가 싣는 칸을 서버가 받는다).
  const identityKeys = /identity: \[([^\]]*)\]/.exec(SERVER_CATALOG)![1]!;
  assert.ok(identityKeys.includes('"job"'));
  // 입력 칸 컴포넌트는 종류 조건 없이 하는 일 칸을 그린다(자녀 협박형 분기 밖).
  const component = codeOnly("../../components/PersonaCardInputFields.tsx");
  assert.ok(!component.includes('kind === "self-threat" ? ('), "하는 일 칸이 본인 협박형에만 묶여 있다");
});

test("[P6 N7] 생일 판정 함수 = 서버 소스와 글자 단위로 같다", () => {
  const body = (src: string) => /export function personaBirthDateTooYoung\([\s\S]*?\): boolean \{([\s\S]*?)\n\}\n/.exec(src)![1]!.replace(/\s+/g, " ");
  const serverSrc = read("../../../functions/src/session/personaCard.ts");
  assert.equal(body(read("./personaCardInput.ts")), body(serverSrc));
});
