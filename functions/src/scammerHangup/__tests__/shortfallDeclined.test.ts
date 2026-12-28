// 판정표 TU(2026-12-28 운영 업소 협박 — 적게 보낸 뒤 거절했는데 "정리하겠다" · "화면 어디까지"를 되풀이하며 못 끊음).
// 앱이 준 다음 할 일(끝내기)과 끊기 판정(D-4a)이 서로 반대였다. 네 갈래: 못 보냄 · 거절 · 딴소리 · 다시 보냄.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LANDING_SUBMITTED_SHORT_INSTRUCTION } from "../../inCallSms/confirmResult";
import { withNextStep } from "../../inCallSms/nativeNextStep";
import { declinesTopUp } from "../../roleplay/repeatBreak";
import { characterNativeCall } from "../../scenarios/characters";
import { findFlowVariant } from "../../scenarios/flowVariants";
import type { DeliveredSmsRecord } from "../../inCallSms/smsGate";
import { decideScammerHangup, type ScammerHangupInput } from "../decide";
import { hasWaitingShortfall, isDecisionScreenPending, isLegScreenHoldPending, planGoalWrapUp, settleDeclinedShortfall } from "../goalAction";
import { SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE, scammerHangupGuidance } from "../guidance";
import { readScammerHangupRequest } from "../readRequest";

const SCENARIO = "reputation-blackmail-scam";
const VARIANTS = ["fv-9nx7", "fv-kwph", "fv-egum"];
const short: DeliveredSmsRecord = { smsId: "blackmail-hush-account", userTurnsAtArrival: 3, landingSubmitted: true, landingAmountComparison: "less" };

/** 적게 보낸 뒤 참가자 말들 → 모델이 부른 끊기의 판정(서버 콜러블과 같은 순서). */
function hangup(variantId: string, after: readonly string[], hangupKind: "goal" | "give_up" = "goal") {
  const variant = findFlowVariant(variantId)!;
  const delivered = settleDeclinedShortfall([short], declinesTopUp(after));
  const input: ScammerHangupInput = {
    status: "active", channel: undefined, isMockTurn: false, verifyEnabled: false, transferPlaced: false, transferReachable: true, goalActionDone: true, followUpPending: false,
    decisionScreenPending: isDecisionScreenPending({ scenarioId: SCENARIO, flowVariantId: variantId, delivered, mockScreens: [], declared: variant.sms, declaredKnown: true, verifyEnabled: false, followUpUserTurns: undefined }),
    hangupKind, userTurns: 6, pendingInstruction: false, smsAwaitingUser: false, limitReached: false, alreadyAccepted: false, relay: undefined,
  };
  return { status: decideScammerHangup(input).status, waiting: hasWaitingShortfall(variant.sms, delivered) };
}

test("[TU 재현 · 고침] 적게 보낸 뒤 못 보냄 · 거절 = goal 끊기가 한 번도 막히지 않는다", () => {
  for (const id of VARIANTS) {
    const step = characterNativeCall("sc-z8r6", id, 0)!.after!.transfer!;
    assert.ok(withNextStep(LANDING_SUBMITTED_SHORT_INSTRUCTION, step).includes("통화 끝내기로 간다"), "앱이 끝내라고 시킨 통화다");
    for (const said of [["돈이 더 없어요."], ["싫어요. 더는 안 보내요."], ["그게 다예요."], ["통장에 그것밖에 없어요."], ["안 보낼래요.", "네."]]) {
      assert.equal(hangup(id, said).status, "accepted", `${id} ${said.join(" / ")}`);
    }
  }
});

test("[TU] 모자란 금액 요구 1회는 그대로 — 대답 전 · 딴소리 · 다시 보내겠다면 goal은 막힌다(2026-11-07 신고)", () => {
  for (const said of [[], ["얼마를 더 보내요?"], ["오늘 날씨가 좋네요."], ["네, 마저 보낼게요."], ["지금 보내고 있어요."], ["안 보낼래요.", "아니 그냥 보낼게요."]]) {
    const r = hangup("fv-kwph", said);
    assert.equal(r.status, "blocked_decision", said.join(" / "));
    assert.equal(scammerHangupGuidance("blocked_decision", { shortfallPending: r.waiting }), SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE);
    assert.equal(hangup("fv-kwph", said, "give_up").status, "accepted", "포기 끊기는 종전대로 통과");
  }
  assert.ok(SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE.includes("어디까지 했는지는 묻지 마라"));
});

test("[TU] 모자란 이체가 아니면 아무것도 바뀌지 않는다 · 레그 보류(S3) · 마무리 지시도 같은 판정", () => {
  const equal: DeliveredSmsRecord = { ...short, landingAmountComparison: "equal" };
  const unsent: DeliveredSmsRecord = { smsId: short.smsId, userTurnsAtArrival: 3 };
  assert.deepEqual(settleDeclinedShortfall([equal, unsent], true), [equal, unsent]);
  assert.equal(hasWaitingShortfall(findFlowVariant("fv-kwph")!.sms, [unsent]), false, "제출 전 = 종전 문장(화면 어디까지)");
  const pgqt = findFlowVariant("fv-pgqt")!;
  const safe: DeliveredSmsRecord = { ...short, smsId: "institution-safe-account" };
  const otp: DeliveredSmsRecord = { smsId: "institution-otp", userTurnsAtArrival: 2 };
  const S = "institutional-impersonation";
  const declared = pgqt.sms.filter((s) => s.smsId === safe.smsId);
  assert.equal(isLegScreenHoldPending({ scenarioId: S, declared, delivered: [safe] }), true);
  assert.equal(isLegScreenHoldPending({ scenarioId: S, declared, delivered: settleDeclinedShortfall([safe], true) }), false);
  const wrap = { declared: pgqt.sms, declaredKnown: true, userTurns: 12, followUpUserTurns: pgqt.goalFollowUpUserTurns, placed: false, scenarioId: S };
  assert.equal(planGoalWrapUp({ ...wrap, delivered: settleDeclinedShortfall([otp, safe], true) }), "wrap_up");
});

test("[TU 배선] 요청 표식 · 서버 · 클라 판정이 같은 글자", () => {
  const base = { sessionId: "s1", userTurns: 5, pendingInstruction: false, kind: "goal" };
  assert.equal(readScammerHangupRequest({ ...base, shortfallDeclined: true }).shortfallDeclined, true);
  assert.equal("shortfallDeclined" in readScammerHangupRequest({ ...base, shortfallDeclined: "true" }), false);
  const read = (p: string) => readFileSync(path.resolve(__dirname, "../../../..", p), "utf8").replace(/\r\n/g, "\n");
  const block = (s: string) => s.slice(s.indexOf("const TOP_UP_SPENT"), s.indexOf("export const GAVE_INFO"));
  const server = block(read("functions/src/roleplay/repeatBreak.ts"));
  assert.ok(server.length > 300);
  assert.equal(block(read("src/lib/realtime/stallRecovery.ts")), server);
  const voice = read("src/lib/realtime/GeminiVoiceSession.tsx");
  assert.equal(voice.split("...shortfallDeclinedField(),").length - 1, 3, "끊기 요청 세 곳");
  assert.ok(read("functions/src/scammerHangup/index.ts").includes("shortfallDeclined === true,"));
  assert.ok(read("functions/src/roleplay/index.ts").includes("settleDeclinedShortfall(smsDelivered, topUpDeclined)"));
});
