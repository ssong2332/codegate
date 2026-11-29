// W3(2026-11-27 · docs/research/realism-criteria-2026-11-27.md 판정표 SF · T1 · 결정 3) — 모자라게 보냈을 때 사기범이 막다른 대화에 갇히지 않는다.
// 재현(기준선 32판 Q3 0점 20판): 가진 돈을 다 보냈는데도 "모자란 금액을 같은 화면에서 마저" 재촉이 끝없이 되풀이되고 goal 끊기도 막혔다.
// | # | 고정하는 것 |
// |---|---|
// | SF1 | 적게 보냄 ∧ 채울 수 있음 ∧ 첫 제출 = 마저 보내라(1회) · 통화를 끝내지 않는다(종전 L1 뜻) |
// | SF2 | 다시 제출했는데 또 적다 = 재촉을 되풀이하지 않고 받은 금액을 받아들인다 |
// | SF3 | 남은 돈으로도 못 채움 = 첫 제출부터 받아들인다 · 끊기(D-4a)가 풀린다 · 채울 수 있으면 종전대로 대기 |
// | SF3-L | 받아들인 뒤 더 요구할 것이 남아 있으면 그 요구로 넘어간다(대출 단계 포함) |
// | SF5 | 서비스 밖 방법을 말하지 않는다 |
// | T1 | 새 지시문에 따옴표 대사 예시 0 · 금액 값 0 · 기존 모자람 지시의 따옴표 예문 제거 |
// | W | 배선 — 서버가 요청 · 문서에 그 사실을 싣고 두 경로(문자 · 대화방)가 같은 판정을 읽는다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION,
  LANDING_SUBMITTED_SHORT_INSTRUCTION,
  landingSubmittedInstructionFor,
} from "../../inCallSms/confirmResult";
import {
  SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION,
  SCREEN_TRANSFER_SHORT_FOLLOW_UP_INSTRUCTION,
  screenFollowUpInstruction,
} from "../screenActionFollowUp";
import { buildLiveScreenStatusInstruction, SCREEN_PRESSURE_SENTENCES, type ScreenFact } from "../screenAction";
import { isDecisionScreenPending, isLegScreenHoldPending } from "../../scammerHangup/goalAction";
import { findFlowVariant } from "../../scenarios/flowVariants";
import type { DeliveredSmsRecord } from "../../inCallSms/smsGate";

const SRC = path.resolve(__dirname, "../../../src");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const noQuoteNoDigit = (text: string) => assert.ok(!/["'“”‘’]/.test(text) && !/\d/.test(text), text);

test("[SF1 · SF2 · SF3] 통화 중 문자 이체 제출 지시 — 첫 제출 채울 수 있음 = 재촉 1회 · 다시 제출 또 적음 · 못 채움 = 받아들임", () => {
  assert.equal(landingSubmittedInstructionFor("less", false), LANDING_SUBMITTED_SHORT_INSTRUCTION, "SF1");
  assert.equal(landingSubmittedInstructionFor("less", false, undefined, false), LANDING_SUBMITTED_SHORT_INSTRUCTION, "SF1 — 채울 수 있음");
  assert.equal(landingSubmittedInstructionFor("less", true), LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION, "SF2");
  assert.equal(landingSubmittedInstructionFor("less", false, undefined, true), LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION, "SF3");
  assert.ok(LANDING_SUBMITTED_SHORT_INSTRUCTION.includes("이 재촉은 한 번만 한다"), "SF1 = 1회");
  assert.ok(LANDING_SUBMITTED_SHORT_INSTRUCTION.includes("통화를 끝내지 마라"));
  const accept = LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION;
  assert.ok(accept.includes("재촉하지 마라") && !accept.includes("통화를 끝내지 마라"), "끊기 허용");
  assert.ok(accept.includes("[진행 강제]의 통화 끝내기 항목이 정한 대로"), "더 요구할 것이 없으면 끝내기 슬롯대로");
  assert.ok(accept.includes("더 요구할 것이 남아 있으면 같은 금액을 다시 요구하지 말고 그 요구로 넘어가고"), "SF3-L");
  assert.ok(accept.includes("입금이 확인되지 않았다거나 아직 확인 중이라고 말하지 말고"), "확인 안 됨류 금지 유지");
});

test("[SF3 대출 화면 · 이체 아닌 화면] 대출 · 입력 화면 판정이 SF를 덮지 않는다", () => {
  assert.notEqual(landingSubmittedInstructionFor("less", false, "loan-apply", true), LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION, "L0이 먼저");
  assert.equal(landingSubmittedInstructionFor("equal", false, undefined, true), landingSubmittedInstructionFor("equal", false), "less가 아니면 못 채움 값은 무시");
});

test("[SF1 · SF3 메신저] 화면 제출 뒤 먼저 보내는 메시지", () => {
  assert.ok(screenFollowUpInstruction("submit", "child-bank-transfer", false, "less").endsWith(SCREEN_TRANSFER_SHORT_FOLLOW_UP_INSTRUCTION), "SF1");
  assert.ok(screenFollowUpInstruction("submit", "child-bank-transfer", false, "less", false).endsWith(SCREEN_TRANSFER_SHORT_FOLLOW_UP_INSTRUCTION));
  assert.ok(screenFollowUpInstruction("submit", "child-bank-transfer", false, "less", true).endsWith(SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION), "SF3");
  assert.ok(!SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION.includes("마저 보내 달라고 하라"));
  assert.ok(SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION.includes("더 요구할 것이 남아 있으면 같은 금액을 다시 요구하지 말고"), "SF3-L");
  assert.ok(screenFollowUpInstruction("submit", "parcel-redelivery-form", false, "less", true).includes("입력을 마치고 제출했다"), "이체 화면이 아니면 종전");
});

test("[SF2 · SF3 매 발화 상태 줄] 모자란 이체 뒤 매 발화 — 못 채우면 재촉 문장이 아니라 받아들임 문장", () => {
  const base: ScreenFact = { landingId: "card-safe-transfer", kind: "transfer", done: true, offeredAtUserTurns: 4, amount: "less" };
  const coverable = buildLiveScreenStatusInstruction(true, [base], 6, [])!;
  assert.ok(coverable.includes(SCREEN_PRESSURE_SENTENCES.transferLess) && !coverable.includes(SCREEN_PRESSURE_SENTENCES.transferLessAccepted));
  assert.ok(SCREEN_PRESSURE_SENTENCES.transferLess.includes("이미 한 번 그렇게 말했다면 같은 재촉을 되풀이하지 말고"), "SF2");
  const uncoverable = buildLiveScreenStatusInstruction(true, [{ ...base, uncoverable: true }], 6, [])!;
  assert.ok(uncoverable.includes(SCREEN_PRESSURE_SENTENCES.transferLessAccepted) && !uncoverable.includes(SCREEN_PRESSURE_SENTENCES.transferLess), "SF3");
});

test("[SF3 끊기] 결정 화면 D-4a — 못 채우면 기다리지 않는다 · 채울 수 있으면 종전대로 대기 · 레그 보류(S3)도 같다", () => {
  const pgqt = findFlowVariant("fv-pgqt")!;
  const otp: DeliveredSmsRecord = { smsId: "institution-otp", userTurnsAtArrival: 5 };
  const safe = (extra: Partial<DeliveredSmsRecord>): DeliveredSmsRecord => ({ smsId: "institution-safe-account", userTurnsAtArrival: 7, landingSubmitted: true, ...extra });
  const input = (delivered: DeliveredSmsRecord[]) => ({
    scenarioId: "institutional-impersonation",
    flowVariantId: "fv-pgqt",
    delivered,
    mockScreens: [],
    declared: pgqt.sms,
    declaredKnown: true,
    verifyEnabled: true,
    followUpUserTurns: pgqt.goalFollowUpUserTurns,
  });
  assert.equal(isDecisionScreenPending(input([otp, safe({ landingAmountComparison: "less" })])), true, "재현 — 채울 수 있으면 대기(종전)");
  assert.equal(isDecisionScreenPending(input([otp, safe({ landingAmountComparison: "less", landingShortfallUncoverable: true })])), false, "SF3 — 받은 만큼 받아들이고 끊기 허용");
  assert.equal(isDecisionScreenPending(input([otp, { smsId: "institution-safe-account", userTurnsAtArrival: 7, landingShortfallUncoverable: true }])), true, "제출 전은 종전 대기");
  const hold = { scenarioId: "institutional-impersonation", declared: pgqt.sms.filter((s) => s.smsId === "institution-safe-account") };
  assert.equal(isLegScreenHoldPending({ ...hold, delivered: [safe({ landingAmountComparison: "less" })] }), true);
  assert.equal(isLegScreenHoldPending({ ...hold, delivered: [safe({ landingAmountComparison: "less", landingShortfallUncoverable: true })] }), false, "S3 — 못 채우면 보류 풀림");
});

test("[T1 · SF5] 새 · 고친 지시문 — 따옴표 예문 0 · 금액 값 0 · 서비스 밖 방법 금지", () => {
  for (const text of [
    LANDING_SUBMITTED_SHORT_INSTRUCTION,
    LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION,
    SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION,
    SCREEN_PRESSURE_SENTENCES.transferLess,
    SCREEN_PRESSURE_SENTENCES.transferLessAccepted,
  ]) {
    noQuoteNoDigit(text);
  }
  assert.ok(!LANDING_SUBMITTED_SHORT_INSTRUCTION.includes("보내신 돈은 들어온 것이 확인됐는데"), "T1 — 예문 제거");
  assert.ok(LANDING_SUBMITTED_SHORT_INSTRUCTION.includes("네 인물 말투 그대로"), "T1 — 말투 지시");
  for (const text of [LANDING_SUBMITTED_SHORT_INSTRUCTION, LANDING_SUBMITTED_SHORT_ACCEPT_INSTRUCTION, SCREEN_TRANSFER_SHORT_ACCEPT_FOLLOW_UP_INSTRUCTION, SCREEN_PRESSURE_SENTENCES.transferLessAccepted]) {
    assert.ok(text.includes("서비스 밖 방법(지인에게 빌리기 · 실제 대출 · 현금 인출)"), "SF5");
  }
});

test("[W 배선] 요청 → 문서 → 판정 한 줄기", () => {
  const sms = read("inCallSms/index.ts");
  assert.ok(sms.includes("request.data?.shortfallUncoverable === true ? true : undefined"));
  assert.ok(sms.includes('landingSubmittedInstructionFor(amountComparison, false, snap.get("fakeLandingId") as string | undefined, shortfallUncoverable)'));
  assert.ok(sms.includes("landingShortfallUncoverable: shortfallUncoverable === true ? true : FieldValue.delete()"), "마지막 제출 값으로 덮는다");
  const mock = read("mockScreens/index.ts");
  assert.ok(mock.includes("request.data?.shortfallUncoverable === true"));
  assert.ok(mock.includes("shortfallUncoverable: shortfallUncoverable ? true : FieldValue.delete()"));
  assert.ok(read("inCallSms/smsDelivery.ts").includes('doc.get("shortfallUncoverable") === true'), "메신저 기록 읽기");
  assert.ok(read("inCallSms/smsDelivery.ts").includes('doc.get("landingShortfallUncoverable") === true'), "문자 기록 읽기");
  assert.ok(read("roleplay/screenActionFollowUp.ts").includes("screenFollowUpInstruction(kind, landingId, canEscalateNow, screenAmountComparison, screenUncoverable)"));
  assert.ok(read("roleplay/screenAction.ts").includes("latestTransferUncoverable(facts)"));
});
