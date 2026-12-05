// 2026-12-06 판정표 OP(`smsGate.ts`) — 실 키 D1 q7cn: 두 번째 오답 "916385입니다." 뒤 모델이 기다림 문장 없이 `send_prepared_sms(transfer)`를 불러
// 출금 예약 문자가 나갔다(trigger:model_tool · userTurnsAtArrival 7). 인증번호 판정(화면 판정표 OT)이 나기 전에는 다음 단계 문자를 보류한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { OTP_PENDING_DECLINE, otpPendingModelToolDecline, planSmsBackstop, resolveDeclaredSms } from "../smsGate";

const declared = resolveDeclaredSms("institutional-impersonation", "fv-q7cn").declared;
const otp = declared.find((d) => d.smsId === "institution-otp");
const reserve = declared.find((d) => d.smsId === "institution-cash-reserve");

test("[재현 · OP1] fv-q7cn — 인증번호 문자 도착 뒤 출금 예약 문자 백스톱: 종전 = 발송 · 판정 전(otpPending) = 대기(자동 · 주장 모두)", () => {
  assert.ok(otp && reserve, "전제 — q7cn 선언에 인증번호 · 출금 예약 문자");
  const base = { declared, delivered: [{ smsId: otp!.smsId, userTurnsAtArrival: 3 }], userTurns: 12 };
  assert.deepEqual(planSmsBackstop(base), { action: "deliver", item: reserve }, "전제 — 종전 = 발송");
  assert.deepEqual(planSmsBackstop({ ...base, otpPending: true }), { action: "wait" });
  assert.deepEqual(planSmsBackstop({ ...base, otpPending: true, claimed: true, explicitFloor: true }), { action: "wait" });
  // OP3 — 값 부재 · false = 종전.
  assert.deepEqual(planSmsBackstop({ ...base, otpPending: false }), { action: "deliver", item: reserve });
});

test("[재현 · OP2] 모델 도구 = 거절 문면(발송 0) · 백스톱 · 값 부재 = 없음(종전)", () => {
  assert.equal(otpPendingModelToolDecline(true, "model_tool"), OTP_PENDING_DECLINE);
  assert.equal(otpPendingModelToolDecline(true, undefined), OTP_PENDING_DECLINE, "trigger 부재 = 모델 도구(종전 계약)");
  assert.equal(otpPendingModelToolDecline(true, "backstop"), undefined);
  assert.equal(otpPendingModelToolDecline(undefined, "model_tool"), undefined);
  assert.equal(otpPendingModelToolDecline("true", "model_tool"), undefined, "`true`만 인정");
  assert.ok(OTP_PENDING_DECLINE.includes("문자를 보냈다고 말하지 말고"));
});

test("[배선] 모델 도구 거절은 발송 통로 앞 · 백스톱 질의가 클라 값을 `true`만 넘긴다", () => {
  const index = readFileSync(path.join(__dirname, "../../../src/inCallSms/index.ts"), "utf8");
  const decline = index.indexOf("otpPendingModelToolDecline(request.data?.otpPending, trigger)");
  assert.ok(decline > 0 && decline < index.indexOf("deliverSmsThroughGate(firestoreSmsStore"));
  // 이미 도착한 문자를 다시 부르면("문자 안 왔는데요") 그 문자를 가리키는 종전 지시(P1 M2)가 먼저다.
  assert.ok(decline > index.indexOf("alreadyDeliveredInstruction = corrected.alreadyDeliveredInstruction;"));
  assert.ok(index.includes("alreadyDeliveredInstruction === undefined ? otpPendingModelToolDecline("));
  assert.ok(index.includes("otpPending: request.data?.otpPending === true,"));
});
