import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { FieldValue } from "firebase-admin/firestore";
import { sessionPurgeFieldUpdate } from "../index";

// 2026-12-06 사용자 결정 — 세션이 끝나면 `relay.participantFacts`를 지운다(다른 relay 필드는 그대로 · 폐기 선점 PC 재실행에도 안전).
const SRC = path.resolve(__dirname, "../../../src");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");

test("[폐기 필드] participantFacts가 있으면 점 경로로만 지운다 · voiceId는 종전대로 · 다른 relay 필드 키 0", () => {
  const withFacts = sessionPurgeFieldUpdate(true);
  assert.deepEqual(Object.keys(withFacts).sort(), ["relay.participantFacts", "voiceId"]);
  assert.ok(withFacts["relay.participantFacts"].isEqual(FieldValue.delete()), "삭제 표식");
  assert.ok(withFacts.voiceId.isEqual(FieldValue.delete()));
  assert.equal("relay" in withFacts, false, "relay 통째로 덮지 않는다(legIndex · legStartUserTurns 등 유지)");
});

test("[폐기 필드] 없으면 종전 그대로(voiceId만) — relay가 없는 세션에 빈 relay를 만들지 않는다", () => {
  assert.deepEqual(Object.keys(sessionPurgeFieldUpdate(false)), ["voiceId"]);
});

test("[배선] 종료 트리거 → purgeSession 한 번의 update · 폐기 선점(PC1)을 이긴 실행만 지운다(PC2 재전달 = 폐기 건너뜀)", () => {
  const src = read("guardrails/index.ts");
  assert.match(src, /\.update\(sessionPurgeFieldUpdate\(participantFactsPresent\)\)/);
  assert.match(src, /purgeSession\(sessionId, after\.uid, after\.voiceId, after\.relay\?\.participantFacts !== undefined\)/);
  // claim === "claimed"일 때만 purgeSession을 부른다(이미 선점 = 쓰기 0 — 같은 이벤트 재실행이 relay를 다시 만지지 않는다).
  assert.match(src, /if \(claim === "claimed"\) \{\n\s*const log = await purgeSession\(/);
});

test("[버려진 세션 정리] endStaleSessions는 status ended만 쓰고 폐기는 같은 onSessionEnded를 탄다", () => {
  const sweep = read("session/staleSweepSchedule.ts");
  assert.match(sweep, /status: "ended"/);
  assert.match(sweep, /`onSessionEnded`가 한다/);
  assert.doesNotMatch(sweep, /purgeSession/, "정리가 폐기를 따로 부르지 않는다 — 종료 쓰기가 트리거를 유발");
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

test("[읽는 곳] 리포트 · 리플레이는 participantFacts를 읽지 않는다 — 읽는 곳은 프롬프트 조립 · 레그 판정 · 요청 판독 · 종료 폐기 · 문자 판정(P3a)뿐", () => {
  const readers = walk(SRC)
    .filter((f) => !f.includes("__tests__"))
    // P5 — 리포트 계산 모듈은 카드 나이 · 순수 판독 함수만 가져다 쓴다(세션의 사실 필드는 읽지 않는다 — 아래 단언이 글자로 못 박는다).
    .filter((f) => !f.replace(/\\/g, "/").endsWith("report/participantContextLessons.ts"))
    .filter((f) => readFileSync(f, "utf8").includes("participantFacts"))
    .map((f) => path.relative(SRC, f).replace(/\\/g, "/"))
    .sort();
  assert.deepEqual(readers, [
    "callLegs/index.ts",
    "callLegs/legPlan.ts",
    "callLegs/participantFacts.ts",
    "callLegs/request.ts",
    "guardrails/index.ts",
    "inCallSms/index.ts", // P3a — 문자 판정(PB0 · PB3)이 유효 사실(카드 나이대 + relay)을 읽는다 · 이월 ② — 요청이 실은 판정값은 이미 있는 `relay.participantFacts`에만 적는다(세션 종료 때 삭제)
    "inCallSms/nativeNextStep.ts", // 2026-12-28 — 화면 뒤 할 일도 지시문과 같은 나이대의 글에서 고른다
    "inCallSms/smsGate.ts", // P3b — 문자 선언이 `relay.participantFacts.ageBand`로 안전계좌 ↔ 상품권을 가른다(끊기 · 폴백 · 발송이 같은 relay만 받는다)
    "inCallSms/types.ts", // 이월 ② — 문자 요청 계약의 판정값 칸(통화 중 처음 밝힌 사실 · enum만)
    "realtime/geminiProvider.ts",
    "realtime/index.ts",
    "realtime/types.ts",
    "roleplay/index.ts", // P3a — 텍스트 폴백 레그 프롬프트도 같은 유효 사실을 쓴다
    "roleplay/promptAssembly.ts", // 2026-12-11 PR-R — 카드 나이대 판독 함수만 가져온다(`../callLegs/participantFacts` import 경로 글자 · 세션 사실 필드 읽기 0)
    "scenarios/flowVariants.ts",
    "session/cardBalanceFit.ts", // P3a — 청소년 소액 금액(D5) 입력형
    "shared/types.ts",
  ]);
  assert.equal(readers.some((f) => f.startsWith("report/")), false);
  assert.doesNotMatch(readFileSync(path.join(SRC, "report/participantContextLessons.ts"), "utf8"), /relay\??\.participantFacts|\.participantFacts/);
});
