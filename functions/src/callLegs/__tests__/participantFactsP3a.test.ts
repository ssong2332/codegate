// 2026-12-06 P3a(참가자 상황 반영 설계 판정표 PA1 · PA1′ · PA3 · PB1 · D5 — docs/research/participant-context-design-2026-12.md).
// | # | 시험 |
// |---|---|
// | PA1 | 카드 출생 연도 · 생일 → 나이대(연도만 = 어린 쪽 · 13/14 경계 = M1) · 형식 밖 · 행 없음 = 모름 |
// | PA3 | 유효 사실 — 카드 나이대가 앞 통화 대사 나이대를 덮고 다른 사실(통장 없음)은 유지 · 대상 변형 밖 = 없음 · 저장 0(코드에 쓰기 없음) |
// | D5 | 청소년 문자 금액 — 카드 · 말한 잔액 가운데 50만 원 상한 이내 · 없으면 30만 원 · 문자 본문 · 도착 지시 · 성인은 종전 |
// | 배선 | 레그 토큰 · 텍스트 폴백이 같은 유효 사실을 쓴다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { ageBandFromCard, ageBandOfAge, effectiveParticipantFacts } from "../participantFacts";
import { MINOR_DEFAULT_DEMAND_WON, MINOR_DEMAND_CAP_WON, minorDemandWon, minorFitAnnounceLine, sessionMinorDemandWon } from "../../session/cardBalanceFit";
import { deliverSmsThroughGate, type SmsStore } from "../../inCallSms/smsDelivery";
import type { FlowVariantSms } from "../../scenarios/flowVariants";
import type { InCallSmsDoc } from "../../shared/types";

const NOW = new Date(2026, 11, 6); // 2026-12-06
const row = (key: "birthYear" | "birthDate", value: string) => [{ key, value }];

test("[PA1] 카드 출생 연도 → 나이대 — 연도만이면 어린 쪽 · 13/14 경계(2012년생)는 M1", () => {
  const cases: [string, "M1" | "M2" | "Y" | "A" | "S"][] = [
    ["2012년생", "M1"], // 후보 13 · 14 → 어린 쪽 13 → 만 14세 이상 자기신고가 우선(PA1′) = M1
    ["2010년생", "M1"], // 15 · 16
    ["2009년생", "M1"], // 16 · 17 → 어린 쪽 16 = M1(16/17 경계)
    ["2008년생", "M2"], // 17 · 18
    ["2007년생", "M2"], // 18 · 19 → 어린 쪽 18 = M2(18/19 경계)
    ["2006년생", "Y"], // 19 · 20
    ["1990년생", "A"],
    ["1960년생", "S"],
  ];
  for (const [value, band] of cases) assert.equal(ageBandFromCard(row("birthYear", value), NOW), band, value);
});

test("[PA1] 생일이 있으면 만 나이 하나 — 오늘(12월 6일) 생일 전 · 당일 · 뒤", () => {
  assert.equal(ageBandFromCard(row("birthDate", "2008년 12월 31일생"), NOW), "M2", "아직 만 17세");
  assert.equal(ageBandFromCard(row("birthDate", "2008년 12월 7일생"), NOW), "M2", "내일 생일 = 만 17세");
  assert.equal(ageBandFromCard(row("birthDate", "2008년 12월 6일생"), NOW), "M2", "오늘 생일 = 만 18세");
  assert.equal(ageBandFromCard(row("birthDate", "2007년 12월 6일생"), NOW), "Y", "오늘 만 19세");
  assert.equal(ageBandFromCard(row("birthDate", "2007년 12월 7일생"), NOW), "M2", "내일 만 19세");
  assert.equal(ageBandFromCard(row("birthDate", "2010년 1월 2일생"), NOW), "M1", "만 16세");
  assert.equal(ageBandOfAge(16), "M1");
  assert.equal(ageBandOfAge(17), "M2");
  assert.equal(ageBandOfAge(18), "M2");
  assert.equal(ageBandOfAge(19), "Y");
  assert.equal(ageBandOfAge(29), "Y");
  assert.equal(ageBandOfAge(30), "A");
  assert.equal(ageBandOfAge(60), "S");
});

test("[PA1] 모름 — 행 없음 · 형식 밖 · 다른 행만", () => {
  assert.equal(ageBandFromCard(undefined, NOW), undefined);
  assert.equal(ageBandFromCard([], NOW), undefined);
  assert.equal(ageBandFromCard([{ key: "region", value: "서울" }], NOW), undefined);
  for (const bad of ["2012", "2012년", "년생", "2012년 3월생", "스무 살"]) assert.equal(ageBandFromCard(row("birthYear", bad), NOW), undefined, bad);
});

test("[PA3] 유효 사실 — 카드 나이대가 대사 나이대를 덮고 통장 없음은 유지 · 대상 변형 밖 = 없음", () => {
  const session = { flowVariantId: "fv-j7cr", personaCard: { items: row("birthYear", "2012년생") }, relay: { participantFacts: { ageBand: "A" as const, noAccount: true as const } } };
  assert.deepEqual(effectiveParticipantFacts(session, NOW), { ageBand: "M1", noAccount: true });
  assert.deepEqual(effectiveParticipantFacts({ ...session, personaCard: undefined }, NOW), { ageBand: "A", noAccount: true }, "카드 없음 = 대사 사실 그대로");
  assert.deepEqual(effectiveParticipantFacts({ flowVariantId: "fv-j7cr", personaCard: session.personaCard }, NOW), { ageBand: "M1" }, "대사 사실 없음 = 카드만");
  assert.equal(effectiveParticipantFacts({ flowVariantId: "fv-j7cr" }, NOW), undefined, "둘 다 없음 = 종전");
  assert.equal(effectiveParticipantFacts({ ...session, flowVariantId: "fv-c5fj" }, NOW), undefined, "1단계 대상 변형 밖");
  assert.equal(effectiveParticipantFacts({ ...session, flowVariantId: undefined }, NOW), undefined);
});

test("[D5] 청소년 요구 금액 — 말한 잔액 안(50만 원 상한) · 없으면 30만 원 · 성인 undefined", () => {
  assert.equal(MINOR_DEFAULT_DEMAND_WON, 300_000);
  assert.equal(MINOR_DEMAND_CAP_WON, 500_000);
  assert.equal(minorDemandWon(undefined), 300_000);
  assert.equal(minorDemandWon(200_000), 200_000, "말한 잔액 안");
  assert.equal(minorDemandWon(10_000), 10_000);
  assert.equal(minorDemandWon(800_000), 500_000, "상한");
  const minor = { flowVariantId: "fv-j7cr", personaCard: { items: row("birthYear", "2012년생") } };
  assert.equal(sessionMinorDemandWon(minor, undefined), 300_000);
  assert.equal(sessionMinorDemandWon(minor, 200_000), 200_000);
  assert.equal(sessionMinorDemandWon({ flowVariantId: "fv-j7cr", relay: { participantFacts: { ageBand: "M2" } } }, 900_000), 500_000, "카드 없음 · 앞 통화 사실 M2");
  assert.equal(sessionMinorDemandWon({ flowVariantId: "fv-j7cr", personaCard: { items: row("birthYear", "1990년생") } }, 200_000), undefined, "성인");
  assert.equal(sessionMinorDemandWon({ flowVariantId: "fv-j7cr" }, 200_000), undefined, "모름");
  assert.match(minorFitAnnounceLine(300_000), /30만 원/);
});

function memoryStore(): SmsStore & { docs: Map<string, InCallSmsDoc> } {
  const docs = new Map<string, InCallSmsDoc>();
  return {
    docs,
    transact: async (fn) =>
      fn({
        listDelivered: async () => [...docs.values()].map((d) => ({ smsId: d.smsId, userTurnsAtArrival: d.userTurnsAtArrival })),
        create: (smsId, doc) => {
          docs.set(smsId, doc);
        },
      }),
  };
}
const ts = (ms: number) => ({ toMillis: () => ms }) as unknown as FirebaseFirestore.Timestamp;
const SAFE: FlowVariantSms = { purpose: "transfer", smsId: "institution-asset-safe-account", required: true, notBeforeUserTurns: 1 };
const deliver = async (extra: { minorDemandWon?: number; cardBalanceWon?: number; spokenBalanceWon?: number; demandWon?: number }) => {
  const store = memoryStore();
  const result = await deliverSmsThroughGate(store, {
    scenarioId: "institutional-impersonation",
    declared: [SAFE],
    purpose: "transfer",
    userTurns: 5,
    anchorScammerTurn: 5,
    trigger: "model_tool",
    fictionalBankName: "새솔은행",
    now: () => ts(1),
    ...extra,
  });
  return { result, doc: store.docs.get(SAFE.smsId)! };
};

test("[D5 · 발송 통로] 청소년 = 문자 금액 · 이체 화면 금액 · 도착 지시가 같은 소액 · 말한 잔액 안내 줄은 없음 · 성인은 종전", async () => {
  const minor = await deliver({ minorDemandWon: 300_000 });
  assert.match(minor.doc.body, /^금액: 300,000원$/m);
  assert.doesNotMatch(minor.doc.body, /9,800,000/);
  assert.equal(minor.doc.transferAmount, "300000");
  assert.ok(minor.result.status === "delivered" && minor.result.item.announceInstruction.endsWith(minorFitAnnounceLine(300_000)));
  assert.ok(minor.result.status === "delivered" && !minor.result.item.announceInstruction.includes("상대가 말한 잔액"));
  // 카드 잔액 · 말한 잔액이 함께 와도 소액 값이 먼저(호출부가 이미 그 안에서 골랐다).
  const withBalances = await deliver({ minorDemandWon: 200_000, cardBalanceWon: 5_000_000, spokenBalanceWon: 3_000_000 });
  assert.match(withBalances.doc.body, /^금액: 200,000원$/m);
  // 성인(소액 값 없음) = 종전 — 말한 잔액 BL3′ B2 · 카탈로그 금액.
  assert.match((await deliver({ spokenBalanceWon: 3_000_000 })).doc.body, /^금액: 3,000,000원$/m);
  assert.match((await deliver({})).doc.body, /^금액: 9,800,000원$/m);
  // 챌린지 요구액(K1)이 있으면 그 값이 먼저.
  assert.match((await deliver({ minorDemandWon: 300_000, demandWon: 700_000 })).doc.body, /^금액: 700,000원$/m);
});

test("[배선] 레그 토큰 · 텍스트 폴백 · 문자 발송 두 길이 같은 유효 사실을 쓴다", () => {
  const src = (rel: string) => readFileSync(path.join(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");
  assert.ok(src("realtime/index.ts").includes("const participantFacts = effectiveParticipantFacts(session);"));
  assert.ok(src("realtime/index.ts").includes("...(participantFacts ? { participantFacts } : {}) } } : {}),"));
  assert.ok(src("roleplay/index.ts").includes("resolveSessionScenarioPrompt(session.scenarioId, session.flowVariantId, sessionCallLeg?.legIndex, effectiveParticipantFacts(session), textCharacter?.characterId);"), "2026-12-22 인물 봇 — 끝 인자 = 이 통화 인물(부재 = 종전)");
  assert.ok(src("roleplay/index.ts").includes("minorDemandWon: sessionMinorDemandWon(session, spokenBalanceWonFrom(request.data?.spokenBalanceWon)),"));
  // X7 — 상황값을 세션 문서에 쓰는 경로가 없다(계산만).
  assert.ok(!/update\([^)]*ageBand/.test(src("callLegs/participantFacts.ts")));
});
