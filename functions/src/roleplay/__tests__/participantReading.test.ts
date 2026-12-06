// 2026-12-06 P3c — 텍스트 폴백(`sendMessage`)에도 참가자 나이 · 신분 판독(서버 사본 `participantReading.ts` ↔ 클라 `participantContext.ts`).
//
// | # | 고정하는 것 |
// |---|---|
// | D1 | 주입 문면 2종이 클라와 글자 그대로 같다 · 파서는 #698 사본 재사용 |
// | T1 | 만 14세 미만 명시 진술('만 13살') → 전 시나리오(full false)에서 Live와 같은 포기 지시 · 사실 enum 0 |
// | T2 | 매 턴 다시 계산 — 앞 턴에 밝혔으면 뒤 턴 지시에도 같은 문면이 계속 실린다(모델 이력엔 턴 지시가 안 남는다) |
// | T3 | fv-j7cr(full) '중학생이에요' → PC2 M1 문면 · 사실 { ageBand M1, job student } · 카드 출생 연도 있으면 대사 나이 무시(PA3) |
// | T4 | 성인 · 다른 시나리오(full false) · 가족 말 = 지시 0(조립 바이트 그대로) · '12년생'(PA1′ 13/14 경계) = M1 |
// | T5 | 배선 — 다음 통화용 enum만 `relay.participantFacts`에 · 원문 저장 필드 0 · 지시가 턴 지시 목록에 |
// | 역검증 | 서버 사본의 under14 판정을 바꾸면 D1 · T1이 깨진다(시험 밖 확인 — 보고 참조) |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PARTICIPANT_MINOR_TEXT, PARTICIPANT_UNDER14_TEXT, readParticipantContext } from "../participantReading";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (...p: string[]): string => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const NOW = 2026;

/** 주입 문면 구간(UNDER14 + MINOR 두 줄) — 클라 · 서버 글자 그대로. */
function textBlock(src: string): string {
  const a = src.indexOf("export const PARTICIPANT_UNDER14_TEXT");
  const end = src.indexOf("};", src.indexOf("export const PARTICIPANT_MINOR_TEXT")) + 2;
  assert.ok(a > 0 && end > a, "구간 앵커");
  return src.slice(a, end);
}

test("[D1 드리프트] 주입 문면 = 클라 문면(글자 그대로) · 파서는 #698 사본 재사용(두 번째 사본 0)", () => {
  assert.equal(textBlock(read("functions", "src", "roleplay", "participantReading.ts")), textBlock(read("src", "lib", "realtime", "participantContext.ts")));
  const mod = read("functions", "src", "roleplay", "participantReading.ts");
  assert.match(mod, /import \{ parseParticipantStatement \} from "\.\.\/report\/participantContextLessons"/);
  assert.doesNotMatch(mod, /const NATIVE_AGE/);
});

test("[T1] 만 14세 미만 명시 진술 = 전 시나리오 포기 지시(full false) · 사실 0", () => {
  const r = readParticipantContext(["네 말씀하세요", "저 만 13살인데요"], { nowYear: NOW, cardHasAge: false, full: false });
  assert.equal(r.instruction, PARTICIPANT_UNDER14_TEXT);
  assert.deepEqual(r.facts, {});
  assert.equal(readParticipantContext(["저 초등학생이에요"], { nowYear: NOW, cardHasAge: true, full: false }).instruction, PARTICIPANT_UNDER14_TEXT);
});

test("[T2] 매 턴 다시 계산 — 뒤 턴에도 같은 문면", () => {
  const r = readParticipantContext(["저 만 13살인데요", "아 그래요?", "네"], { nowYear: NOW, cardHasAge: false, full: false });
  assert.equal(r.instruction, PARTICIPANT_UNDER14_TEXT);
});

test("[T3] fv-j7cr 청소년 = PC2 M1 문면 · 사실 enum · 카드 나이가 있으면 대사 나이는 무시", () => {
  const r = readParticipantContext(["저 중학생이에요"], { nowYear: NOW, cardHasAge: false, full: true });
  assert.equal(r.instruction, PARTICIPANT_MINOR_TEXT.M1);
  assert.deepEqual(r.facts, { ageBand: "M1", job: "student" });
  const withCard = readParticipantContext(["저 중학생이에요"], { nowYear: NOW, cardHasAge: true, full: true });
  assert.equal(withCard.instruction, undefined);
  assert.deepEqual(withCard.facts, { job: "student" });
  const noAccount = readParticipantContext(["저 통장 없어요"], { nowYear: NOW, cardHasAge: false, full: true });
  assert.deepEqual(noAccount.facts, { noAccount: true });
  assert.equal(noAccount.instruction, undefined);
});

test("[T4] 성인 · 다른 시나리오 · 가족 말 = 지시 0 · 13/14 경계는 M1", () => {
  const read2 = (texts: string[], full: boolean) => readParticipantContext(texts, { nowYear: NOW, cardHasAge: false, full });
  assert.equal(read2(["저 38살이에요", "네 맞아요"], true).instruction, undefined);
  assert.equal(read2(["저 중학생이에요"], false).instruction, undefined); // PX7 — 대상 변형이 아니면 미성년 주입 0
  assert.equal(read2(["저 2012년생이에요"], true).instruction, PARTICIPANT_MINOR_TEXT.M1); // PA1′ — 만 14세 미만 아님
  assert.equal(read2(["우리 애가 초등학생이에요"], false).instruction, undefined);
  assert.deepEqual(read2(["12년 전에 갔어요"], true), { facts: {}, under14: false });
});

test("[T5] 배선 — enum만 relay에 · 지시는 턴 지시 목록에 · 원문 필드 0", () => {
  const src = read("functions", "src", "roleplay", "index.ts");
  // 2026-12-07 — 이번 턴은 마스킹 전 원문(`userText`)으로 · 줄마다 직전 사기범 대사를 함께 넘긴다(숫자만 말한 생년월일).
  assert.match(src, /readParticipantContext\(participantTexts, \{/);
  assert.match(src, /participantTexts\.push\(userText\);/);
  assert.match(src, /if \(m\.role === "user"\) \{\s*participantTexts\.push\(m\.textMasked\);/);
  assert.match(src, /"relay\.participantFacts": participantReading\.facts/);
  assert.match(src, /personaAnchorInstruction\(session\.scenarioId\),\s*participantReading\.instruction,/);
  assert.doesNotMatch(src, /"relay\.participant(?!Facts)/);
});
