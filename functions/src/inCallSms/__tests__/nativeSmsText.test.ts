// 2026-12-24 — 자체 음성용 문자 도구 문면. 꺼진 스위치 · 복제 통화(3.8)의 글은 main에서 뽑은 해시로 고정한다(설계 6-3).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import { LEG_LATER_SMS_DECLINE } from "../../callLegs/legHandoff";
import { IN_CALL_SMS, SMS_DECLINE_ALREADY, SMS_DECLINE_TOO_EARLY, SMS_DISENGAGED_DECLINE } from "../../scenarios/inCallSms";
import * as hangupGuidance from "../../scammerHangup/guidance";
import { buildInCallSmsResponse } from "../buildDoc";
import { ACCOUNT_ASK_FIRST_INSTRUCTION, CUSTODY_ASK_FIRST_INSTRUCTION, LOW_BALANCE_GIVE_UP_INSTRUCTION, LOW_BALANCE_LOAN_PIVOT_INSTRUCTION } from "../lowBalanceSkip";
import { OTP_PENDING_DECLINE, SMS_DECLINE_NOT_ALLOWED } from "../smsGate";
import { isNativeVoiceCall, NATIVE_SMS_DELIVERED_LEAD, withModelToolDelivered, withModelToolNoRepeat } from "../toolGuidance";

const announces = Object.keys(IN_CALL_SMS).sort().flatMap((id) =>
  // 2026-12-25 — 뒤에 새로 넣은 문자(기관 중급 사건 조회)는 뺀다: 해시는 **원래 있던 글**이 그대로인지 본다.
  IN_CALL_SMS[id].filter((item) => item.smsId !== "institution-case-link").flatMap((item) => [false, true].map((placed) => buildInCallSmsResponse(item, { placed, fictionalBankName: "하나은행" }).announceInstruction)),
);
const declines = [SMS_DECLINE_TOO_EARLY, SMS_DECLINE_ALREADY, SMS_DECLINE_NOT_ALLOWED, SMS_DISENGAGED_DECLINE, CUSTODY_ASK_FIRST_INSTRUCTION,
  ACCOUNT_ASK_FIRST_INSTRUCTION, LOW_BALANCE_GIVE_UP_INSTRUCTION, LOW_BALANCE_LOAN_PIVOT_INSTRUCTION, LEG_LATER_SMS_DECLINE, OTP_PENDING_DECLINE];
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
const smsHash = (native: boolean) =>
  hash([
    ...announces.flatMap((t) => (["model_tool", "backstop", undefined] as const).map((tr) => withModelToolDelivered(t, tr, native) ?? null)),
    ...declines.flatMap((t) => (["model_tool", "backstop", undefined] as const).map((tr) => withModelToolNoRepeat(t, tr, native) ?? null)),
  ]);

/** 수정 전(main `e00a3a38` 위 `1dac9da9`) 빌드에서 같은 순서로 뽑은 값. 문면을 일부러 바꾸면 사유와 함께 갱신한다. */
const BEFORE_SMS = "7a100bd76244a80f";
const BEFORE_HANGUP = "2d84a6b302b5b66f";

test("[3.8 불변] 새 음성이 아니면 문자 도구 글 · 끊기 글이 main 그대로", () => {
  assert.equal(smsHash(false), BEFORE_SMS);
  assert.equal(hash(Object.keys(hangupGuidance).filter((k) => k !== "SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE").sort().map((k) => [k, (hangupGuidance as Record<string, unknown>)[k]])), BEFORE_HANGUP);
  // 위 목록에서 뺀 하나 = 2026-12-28에 더한 문면(DECISIONS 276). 나머지는 글자 그대로다.
  // 역검증 — 새 문면을 항상 고르면 해시가 달라진다.
  assert.notEqual(smsHash(true), BEFORE_SMS);
});

test("[가르기] 스위치 꺼짐 = 전부 아님 · 켜짐 = 복제(합성) 통화만 아님", () => {
  const saved = { sw: process.env.LIVE_NATIVE_VOICE_TEST, gsv: process.env.GSV_ENDPOINT_URL };
  const set = (name: string, value: string | undefined) => void (value === undefined ? delete process.env[name] : (process.env[name] = value));
  const generic = { scenarioId: "institutional-impersonation", flowVariantId: "fv-c5fj", voiceSelectionSource: undefined };
  const clone = { scenarioId: "institutional-impersonation", flowVariantId: "fv-c5fj", voiceSelectionSource: "recorded" as const };
  try {
    set("GSV_ENDPOINT_URL", "https://gsv.example");
    for (const off of [undefined, "", "true", "ko-kr-csagent-8;ko-kr-techagent-7"]) {
      set("LIVE_NATIVE_VOICE_TEST", off);
      assert.equal(isNativeVoiceCall(generic), false);
      assert.equal(isNativeVoiceCall(clone), false);
    }
    set("LIVE_NATIVE_VOICE_TEST", "ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj");
    assert.equal(isNativeVoiceCall({ ...generic, flowVariantId: "fv-q7cn" }), false);
    assert.equal(isNativeVoiceCall({ ...generic, flowVariantId: undefined }), false);
    assert.equal(isNativeVoiceCall(generic), true);
    assert.equal(isNativeVoiceCall(clone), false);
    set("GSV_ENDPOINT_URL", ""); // 합성 서비스가 없으면 그 통화도 Live 목소리(`createRealtimeCall`과 같다)
    assert.equal(isNativeVoiceCall(clone), true);
  } finally {
    set("LIVE_NATIVE_VOICE_TEST", saved.sw);
    set("GSV_ENDPOINT_URL", saved.gsv);
  }
});

test("[새 문면] 사실 + 아직 안 했으면 한 번 — '멈춰라' 꼬리 없음 · 백스톱은 그대로", () => {
  const delivered = withModelToolDelivered("(사건 조회 문자를 보냈다.)", "model_tool", true)!;
  assert.equal(delivered, `${NATIVE_SMS_DELIVERED_LEAD} (사건 조회 문자를 보냈다.)`);
  const early = withModelToolNoRepeat(SMS_DECLINE_TOO_EARLY, "model_tool", true)!;
  assert.match(early, /아직 가지 않았다\. 보냈다고 말하지 않는다\./);
  for (const text of [delivered, early]) assert.equal(/멈춰|그대로 이어가라/.test(text), false);
  assert.equal(withModelToolNoRepeat(CUSTODY_ASK_FIRST_INSTRUCTION, "model_tool", true), CUSTODY_ASK_FIRST_INSTRUCTION);
  assert.equal(withModelToolNoRepeat(SMS_DECLINE_TOO_EARLY, "backstop", true), SMS_DECLINE_TOO_EARLY);
});

test("[배선] 모델 도구 응답 글은 모두 native 표식을 거친다", () => {
  const source = readFileSync("src/inCallSms/index.ts", "utf8");
  const calls = source.match(/withModelTool(?:NoRepeat|Delivered)\([^\n]*?trigger[^\n]*?\)/g) ?? [];
  assert.equal(calls.length, 8);
  for (const call of calls) assert.match(call, /, trigger, native\)/);
});
