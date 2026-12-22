import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { dialNumberOf } from "../../scenarios/dialDirectory";
import { findFlowVariant, resolveSessionScenarioPrompt, type FlowVariant } from "../../scenarios/flowVariants";
import { planLegHangup, planLegStart, resolveSessionCallLeg, type RelayState } from "../legPlan";
import { PARTICIPANT_AGE_BANDS, PARTICIPANT_JOBS, participantFactsLine, readParticipantFacts, usesParticipantContext } from "../participantFacts";
import { readStartCallLegRequest } from "../request";

// 2026-12-06 P2(참가자 상황 반영 설계 D1 · X7 · 1단계 = fv-j7cr) — 다음 통화 시작 요청의 참가자 사실(나이대 · 신분 · 통장 유무 enum) → relay → 그 통화 프롬프트 사건 골격 뒤 1줄.
// 대화 원문 0 · 허용 필드 밖 · 값 밖은 거부.

const SCENARIO = "institutional-impersonation";
const V = () => findFlowVariant("fv-j7cr") as FlowVariant;
const ended = (legIndex: number): RelayState => ({ legIndex, legStartUserTurns: [0, 4, 8, 12].slice(0, legIndex + 1), connected: false, legEnded: legIndex });
const dialFromLeg0 = (facts?: Parameters<typeof planLegStart>[0]["participantFacts"], relay: RelayState = ended(0)) =>
  planLegStart({ variant: V(), relay, action: "dial", dialed: dialNumberOf(SCENARIO, "chain-credit-fake") ?? "", installConsented: false, userTurns: 5, participantFacts: facts });

test("[요청] participantFacts — enum만 받는다 · 부재 · 빈 객체 = 필드 없음 · hangup에는 싣지 않는다", () => {
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "transfer" }), { sessionId: "s1", action: "transfer" });
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "callback", participantFacts: {} }), { sessionId: "s1", action: "callback" });
  assert.deepEqual(
    readStartCallLegRequest({ sessionId: "s1", action: "dial", dialed: "0212345678", participantFacts: { ageBand: "M1", job: "student", noAccount: true } }),
    { sessionId: "s1", action: "dial", dialed: "0212345678", participantFacts: { ageBand: "M1", job: "student", noAccount: true } },
  );
  assert.deepEqual(readStartCallLegRequest({ sessionId: "s1", action: "hangup", participantFacts: { ageBand: "M1" } }), { sessionId: "s1", action: "hangup" });
  for (const band of PARTICIPANT_AGE_BANDS) assert.deepEqual(readParticipantFacts({ ageBand: band }), { ageBand: band });
  for (const job of PARTICIPANT_JOBS) assert.deepEqual(readParticipantFacts({ job }), { job });
});

test("[요청] 잘못된 값 거부 — 허용 밖 값 · 허용 밖 필드(대화 원문이 섞여 오는 길) · 만 14세 미만 값 · 객체가 아님", () => {
  const bad: unknown[] = [
    { ageBand: "under14" }, { ageBand: "M3" }, { ageBand: 15 }, { job: "doctor" }, { noAccount: false }, { noAccount: "yes" },
    { ageBand: "M1", text: "저 12년생이에요" }, { transcript: "저 중학생이에요" }, "M1", ["M1"], 7,
  ];
  for (const raw of bad) {
    assert.throws(() => readParticipantFacts(raw), (e: { code?: string }) => e.code === "invalid-argument", JSON.stringify(raw));
    assert.throws(() => readStartCallLegRequest({ sessionId: "s1", action: "transfer", participantFacts: raw }), (e: { code?: string }) => e.code === "invalid-argument");
  }
});

test("[relay] 다음 통화가 열릴 때 사실이 relay에 담긴다 · 요청에 없으면 앞 값 유지 · 사실이 없으면 필드 없음(종전 모양)", () => {
  const withFacts = dialFromLeg0({ ageBand: "M1", noAccount: true });
  assert.equal(withFacts.status, "connected");
  assert.deepEqual((withFacts as { relay: RelayState }).relay.participantFacts, { ageBand: "M1", noAccount: true });
  const kept = dialFromLeg0(undefined, { ...ended(0), participantFacts: { job: "student" } });
  assert.deepEqual((kept as { relay: RelayState }).relay.participantFacts, { job: "student" });
  const none = dialFromLeg0(undefined);
  assert.equal("participantFacts" in (none as { relay: RelayState }).relay, false);
});

test("[relay] 끊기 · 같은 통화 재연결에도 사실이 이어진다(재연결 토큰이 같은 줄을 받는다)", () => {
  const hung = planLegHangup(V(), { legIndex: 1, legStartUserTurns: [0, 4], connected: true, entry: "dial", participantFacts: { ageBand: "M2" } });
  assert.equal(hung.status, "ended");
  const relay = (hung as { relay: RelayState }).relay;
  assert.deepEqual(relay.participantFacts, { ageBand: "M2" });
  const rejoin = planLegStart({ variant: V(), relay, action: "callback", installConsented: false, userTurns: 9 });
  if (rejoin.status === "connected") assert.deepEqual(rejoin.relay.participantFacts, { ageBand: "M2" });
});

test("[프롬프트] 사건 골격 뒤 사실 1줄 — 사실이 있을 때만 · 사실이 없으면 종전 바이트 그대로", () => {
  for (const leg of [1, 2, 3]) {
    const plain = resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg)!.personaPrompt;
    assert.equal(resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg, undefined)!.personaPrompt, plain);
    assert.equal(resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg, {})!.personaPrompt, plain, "빈 사실 = 바이트 무변경");
    const withLine = resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg, { ageBand: "M1", job: "student", noAccount: true })!.personaPrompt;
    const added = withLine.length - plain.length;
    assert.ok(added > 0 && withLine.includes("같은 일당이 이미 파악한 상대의 사실"), `레그 ${leg}`);
    assert.match(withLine, /만 17세 미만\(만 14세 이상\) 청소년 · 학생 · 본인 명의 통장이 없다/);
    // 줄은 사건 골격 블록 안(`MULTI_CALL_IDENTITY_FIRST_RULE` 바로 뒤)에 들어간다.
    const idx = withLine.indexOf("같은 일당이 이미 파악한 상대의 사실");
    assert.ok(withLine.indexOf("1단계 본인 확인부터 시작한다") > 0 && withLine.indexOf("1단계 본인 확인부터 시작한다") < idx, "사건 골격 블록 안 · 본인 확인 규칙 뒤");
    assert.equal(withLine.split("같은 일당이 이미 파악한 상대의 사실").length, 2, "1줄");
  }
});

test("[프롬프트] 대화 원문 0 · 증명 요구 0 — 줄은 enum에서 만든 고정 문면뿐", () => {
  const line = participantFactsLine({ ageBand: "M2", job: "student" })!;
  assert.match(line, /증명을 요구하지 않는다/);
  assert.doesNotMatch(line, /12년생|중학생|고등학생|주민등록|\d{4}/);
  assert.equal(participantFactsLine({}), undefined);
  assert.equal(participantFactsLine(undefined), undefined);
});

test("[범위] 1단계는 fv-j7cr만 — 다른 다통화 변형은 사실을 받아도 줄 0 · 응답 표시 0", () => {
  assert.equal(usesParticipantContext("fv-j7cr"), true);
  assert.equal(usesParticipantContext("fv-c5fj"), false);
  assert.equal(usesParticipantContext(undefined), false);
  const other = findFlowVariant("fv-c5fj") as FlowVariant;
  assert.equal(other.multiCall, true);
  const plain = resolveSessionScenarioPrompt(other.scenarioId, "fv-c5fj", 1)!.personaPrompt;
  assert.equal(resolveSessionScenarioPrompt(other.scenarioId, "fv-c5fj", 1, { ageBand: "M1" })!.personaPrompt, plain);
});

test("[배선] 서버 — 요청 → 판정 입력 · 토큰 입력 · 응답 표시", () => {
  const read = (rel: string) => readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");
  assert.match(read("callLegs/index.ts"), /participantFacts: usesParticipantContext\(session\.flowVariantId\) \? participantFacts : undefined, attemptId \}\)/);
  const realtime = read("realtime/index.ts");
  // 2026-12-06 P3a — 레그 토큰의 사실 = 유효 사실(카드 나이대 PA3 + 앞 통화 대사 사실 · 계산만).
  assert.match(realtime, /const participantFacts = effectiveParticipantFacts\(session\);/);
  assert.match(realtime, /\.\.\.\(participantFacts \? \{ participantFacts \} : \{\}\)/);
  assert.match(realtime, /\.\.\.\(usesParticipantContext\(session\.flowVariantId\) \? \{ participantContext: true as const \} : \{\}\)/);
  assert.match(read("realtime/geminiProvider.ts"), /input\.callLeg\?\.legIndex, input\.callLeg\?\.participantFacts, character\?\.characterId\)/); // 2026-12-22 인물 파일럿 — 다섯째 인자(인물 id) 추가
  const leg = resolveSessionCallLeg(V(), { scenarioId: SCENARIO, relay: { legIndex: 1, legStartUserTurns: [0, 4], participantFacts: { ageBand: "M1" } } });
  assert.equal(leg?.legIndex, 1);
});
