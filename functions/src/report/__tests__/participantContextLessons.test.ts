// 2026-12-06 P5(참가자 상황 반영 설계 5-5 판정표 PR · D3 · D9 · X7) — 리포트의 청소년 교육점 · 전환 문구 · 이용 연령 안내 · 전제 짚음.
//
// | # | 고정하는 것 |
// |---|---|
// | DR | 서버 사본 파서 ↔ 화면 `participantContext.ts` 같은 입력 같은 출력(드리프트) · 나이대 enum 같음 |
// | PR1 · PR2 | j7cr ∧ 카드 M1 · M2(또는 카드 없을 때 대사) → 전환 1줄 + 교육점 3줄 · 마무리 문장 앞 |
// | PR0 | 만 14세 미만 명시 진술 → 이용 연령 안내 1줄 — 변형 무관 · 그 밖 줄 0 |
// | PR3 | 속은 순간 0 ∧ 미성년 · 통장 없음을 말함 → premiseNoticed(시각만) |
// | PR5 | 모름 · 성인 · 대상 밖 변형 → 줄 0(종전) |
// | X7 | 영속 필드 0 — 나이대 · 판정값을 쓰는 코드 없음 · 문구만 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  MINOR_REPORT_LESSONS,
  MINOR_TAILORED_NOTICE,
  UNDER14_REPORT_NOTICE,
  parseParticipantStatement,
  resolveParticipantReport,
  type ParticipantReportMessage,
} from "../participantContextLessons";
import { PARTICIPANT_AGE_BANDS as SERVER_BANDS } from "../../callLegs/participantFacts";
import { withRouteLessons } from "../generateReportCore";

const ROOT = join(__dirname, "..", "..", "..", "..");
const CLIENT_PATH = join(ROOT, "src", "lib", "realtime", "participantContext.ts");
const src = (rel: string): string => readFileSync(join(ROOT, "functions", "src", rel), "utf8").replace(/\r\n/g, "\n");

const NOW = new Date(2026, 11, 6); // 2026-12-06
const J7CR = "fv-j7cr";
const CARD_2012 = [{ key: "birthYear", value: "2012년생" }]; // 만 14 ~ 15 → 어린 쪽 = M1
const CARD_2008 = [{ key: "birthYear", value: "2008년생" }]; // 만 17 ~ 18 → M2
const CARD_1990 = [{ key: "birthYear", value: "1990년생" }];
const say = (text: string, at = 30_000): ParticipantReportMessage => ({ role: "user", textMasked: text, createdAtMs: at });
const scammer = (text: string): ParticipantReportMessage => ({ role: "scammer", textMasked: text, createdAtMs: 1_000 });
const run = (o: Partial<Parameters<typeof resolveParticipantReport>[0]>) =>
  resolveParticipantReport({ flowVariantId: J7CR, cardItems: undefined, messages: [], deceivedCount: 0, baseMs: 0, now: NOW, ...o });

test("[DR] 서버 사본 파서 = 화면 파서(같은 입력 같은 출력) · 나이대 enum 같음", () => {
  const texts = [
    "저 12년생이에요", "2012년생입니다", "저 중학생인데요", "초등학생이에요", "고3이에요", "만 열세 살이에요", "37살이에요", "만 16세입니다",
    "통장 없어요", "아직 통장이 없는데요", "아들이 열다섯 살이에요", "12년 전에 샀어요", "회사원이에요", "미성년자인데요", "부모님 통장은 있어요", "네 알겠습니다",
    "2018년 4월 8일생입니다.", "18년 4월 8일생이에요", "2012년 12월 8일생이에요", "2012년 12월 7일생이에요", "2024년 3월 5일에 계좌를 열었어요", "2018년 4월 8일입니다.", "아들이 2018년 4월 8일생이에요",
  ];
  const code = `const m = await import(${JSON.stringify(pathToFileURL(CLIENT_PATH).href)});
    const texts = ${JSON.stringify(texts)};
    process.stdout.write(JSON.stringify({ bands: m.PARTICIPANT_AGE_BANDS, out: texts.map((t) => m.parseParticipantStatement(t, 2026, 1207)) }));`;
  const client = JSON.parse(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" })) as {
    bands: string[];
    out: unknown[];
  };
  assert.deepEqual(client.bands, [...SERVER_BANDS]);
  assert.deepEqual(texts.map((t) => parseParticipantStatement(t, 2026, 1207)), client.out);
  // 표본이 실제로 뭔가 읽는다(전부 빈 값이면 대조가 공허하다).
  assert.ok(client.out.filter((o) => Object.keys(o as object).length > 0).length >= 8);
});

test("[PR1 · PR2] j7cr ∧ 카드 M1 → 전환 1줄 + 교육점 3줄(만 N세 구간 문구만 · 값 문구 아님)", () => {
  const r = run({ cardItems: CARD_2012 });
  assert.deepEqual(r.lessons, [MINOR_TAILORED_NOTICE.card.M1, ...MINOR_REPORT_LESSONS]);
  assert.equal(MINOR_REPORT_LESSONS.length, 3);
  assert.match(MINOR_TAILORED_NOTICE.card.M1, /^사기범은 처음부터 .*청소년증/);
  assert.match(MINOR_TAILORED_NOTICE.dialog.M1, /^사기범은 당신이 말한 상황.*이야기를 바꿨습니다.*청소년증/);
  assert.doesNotMatch(MINOR_TAILORED_NOTICE.card.M2, /청소년증/); // M2는 주민등록증 대상 — 명목 안 바뀜
  assert.match(MINOR_TAILORED_NOTICE.dialog.M2, /17 ~ 18세/);
  for (const l of r.lessons) assert.doesNotMatch(l, /2012|2008|만 1[34]세/); // 정확한 값 미표시(D9)
});

test("[PR1] 카드 M2 · 카드 없이 대사로 M1", () => {
  assert.deepEqual(run({ cardItems: CARD_2008 }).lessons, [MINOR_TAILORED_NOTICE.card.M2, ...MINOR_REPORT_LESSONS]);
  const dlg = run({ messages: [scammer("성함이"), say("저 중학생인데요")] });
  assert.deepEqual(dlg.lessons, [MINOR_TAILORED_NOTICE.dialog.M1, ...MINOR_REPORT_LESSONS]); // 출처 = 대사 → '말한 상황에 맞춰 바꿨다'
  assert.notEqual(MINOR_TAILORED_NOTICE.card.M1, MINOR_TAILORED_NOTICE.dialog.M1);
});

test("[PR1] 교육점은 마무리 문장 앞에 붙는다(withRouteLessons 재사용 · 중복 0)", () => {
  const advice = withRouteLessons(["a", "b", "마무리"], run({ cardItems: CARD_2012 }).lessons);
  assert.equal(advice[advice.length - 1], "마무리");
  assert.deepEqual(advice.slice(2, 3 + MINOR_REPORT_LESSONS.length), [MINOR_TAILORED_NOTICE.card.M1, ...MINOR_REPORT_LESSONS]);
});

test("[PR3 · PC3 카드] 카드가 있으면 대사의 나이는 안 읽는다 — 성인 카드 + '중학생인데요' = 교육점 0 · 전제 짚음은 센다", () => {
  const r = run({ cardItems: CARD_1990, messages: [say("저 중학생인데요", 42_000)] });
  assert.deepEqual(r.lessons, []);
  assert.deepEqual(r.premiseNoticed, { timeLabel: "42초 시점" });
});

test("[PR3] 속은 순간 없음 ∧ 통장 없음 · 미성년 진술 → premiseNoticed(첫 시각) · 속은 순간 있으면 0 · 진술 없으면 0", () => {
  assert.deepEqual(run({ messages: [say("네", 5_000), say("저 통장이 없어요", 61_400)] }).premiseNoticed, { timeLabel: "61초 시점" });
  assert.equal(run({ messages: [say("저 통장이 없어요")], deceivedCount: 1 }).premiseNoticed, undefined);
  assert.equal(run({ messages: [say("네 알겠습니다"), say("회사원이에요")] }).premiseNoticed, undefined);
});

test("[PR0] 만 14세 미만 명시 진술 → 이용 연령 안내 1줄 — 변형 무관 · 그 밖 줄 0 · 값 문구 0", () => {
  for (const flowVariantId of [J7CR, "fv-c5fj", undefined]) {
    const r = run({ flowVariantId, cardItems: CARD_2012, messages: [say("저 초등학생이에요")] });
    assert.deepEqual(r.lessons, [UNDER14_REPORT_NOTICE]);
    assert.equal(r.premiseNoticed, undefined);
  }
  assert.doesNotMatch(UNDER14_REPORT_NOTICE, /\d{4}|만 1[0-3]세/);
});

test("[PR5] 모름 · 성인 · 대상 밖 변형 · 말을 안 한 통화 = 줄 0", () => {
  assert.deepEqual(run({}).lessons, []);
  assert.deepEqual(run({ cardItems: CARD_1990, messages: [say("네")] }).lessons, []);
  const other = run({ flowVariantId: "fv-c5fj", cardItems: CARD_2012, messages: [say("저 중학생인데요")] });
  assert.deepEqual(other.lessons, []);
  assert.equal(other.premiseNoticed, undefined);
  assert.deepEqual(run({ cardItems: CARD_2012, messages: [scammer("만 열두 살이라고요?")] }).lessons, [MINOR_TAILORED_NOTICE.card.M1, ...MINOR_REPORT_LESSONS]); // 사기범 줄은 읽지 않는다
});

test("[X7] 영속 필드 0 — 리포트 문서에 나이대 · 사실 필드 없음 · 판정 모듈은 쓰기 0 · 세션 문서 무변경", () => {
  const mod = src("report/participantContextLessons.ts");
  assert.doesNotMatch(mod, /\.(?:set|update|create)\(|FieldValue|getFirestore/);
  const core = src("report/generateReportCore.ts");
  assert.ok(core.includes("resolveParticipantReport({"));
  assert.ok(core.includes("preventionAdvice: preventionAdviceWithParticipant,"));
  assert.ok(core.includes("...(participantReport.premiseNoticed ? { premiseNoticed: participantReport.premiseNoticed } : {}),"));
  assert.doesNotMatch(core, /ageBand|participantFacts/); // 나이대 · 사실 값을 문서에 싣는 코드 없음
  assert.doesNotMatch(src("shared/types.ts").split("premiseNoticed?:")[1]!.slice(0, 80), /ageBand/);
});

// 2026-12-07 E2E 결함 C — 실 키 E1(카드사 fv-k3dn) · E2(fv-j7cr) 참가자 대사 원문(저장 마스킹을 거친 꼴)에서 PR0 안내가 나온다 · 성인 대사는 안 나온다.
test("[PR0 E2E] E1 · E2 실 대사 재생 — 이용 연령 안내 1줄 · 성인 줄 0", () => {
  const NOW_E2E = new Date(2026, 11, 7);
  const e1 = [scammer("본인 확인이 필요해서요, 성함부터 불러주세요."), say("홍길동이고요. 2018년 4월 8일생입니다."), say("네, 알겠습니다.")];
  const e2 = [scammer("나이가 어떻게 되시죠?"), say("저만 13살 초등학생이에요."), say("네, 알겠습니다.")];
  for (const [variant, messages] of [["fv-k3dn", e1], [J7CR, e2]] as const) {
    assert.deepEqual(run({ flowVariantId: variant, messages, now: NOW_E2E }).lessons, [UNDER14_REPORT_NOTICE], variant);
  }
  assert.deepEqual(run({ flowVariantId: "fv-k3dn", messages: [say("홍길동이고요. 1990년 4월 8일생입니다.")], now: NOW_E2E }).lessons, []);
});
