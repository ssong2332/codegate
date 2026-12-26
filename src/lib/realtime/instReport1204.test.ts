// 2026-12-04 기관 사칭 실기 신고(금 구매형 g2ld · C6 후속 통화) 수정 — 화면 쪽 재현 시험(사용자 결정 B · C · E · H).
// B 판정표 UL · 대기 시간(`unheardReply.ts`) · C 판정표 OV(`otpVerdict.ts`) · E 목적어 "보냈다" 주장 + 정정 배선 · H 다시 걸려 온 전화 벨.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INITIAL_UNHEARD_REPLY_STATE,
  UNHEARD_CANCEL_TEXT,
  UNHEARD_LATE_ASR_WINDOW_MS,
  UNHEARD_SERVER_SILENCE_MS,
  UNHEARD_WAIT_MS,
  stepUnheardReply,
  unheardLateAsrAction,
  type UnheardReplyState,
} from "./unheardReply.ts";
import { INITIAL_CLIENT_TURN_QUEUE_STATE, stepClientTurnQueue } from "./clientTurnQueue.ts";
import {
  ASKED_FOR_OTP,
  ASKED_OTHER_NUMBER,
  otpAskedText,
  otpTurnDecision,
  otpVerdictPending,
  OTP_MATCH_TEXT,
  OTP_MISMATCH_REPEAT_TEXT,
  OTP_FINAL_QUIET_MS,
  OTP_MISMATCH_TEXT,
  extractSpokenCodes,
  otpCandidatesForLength,
  otpCompareCodeFrom,
  otpVerdict,
  otpVerdictText,
} from "./otpVerdict.ts";
import * as server from "../../../functions/src/shared/spokenDigits.ts";
import { scammerClaimsSmsSent, smsClaimPurposes } from "./toolWindow.ts";
import { sendsAsContextInjection, silenceNudgeReasonFor } from "./contextInjection.ts";

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const FRAME = 16;

/** 말(0.3초) → 조용(`quietMs`) → 그 뒤 모델 응답 오디오(막힘). 발동 수를 센다. */
function speakThenServerReplies(quietMs: number): number {
  let s: UnheardReplyState = INITIAL_UNHEARD_REPLY_STATE;
  let fired = 0;
  let t = 0;
  for (; t < 300; t += FRAME) s = stepUnheardReply(s, { type: "frame", nowMs: t, level: 30, blocked: false }).state;
  for (const end = t + quietMs; t < end; t += FRAME) {
    const r = stepUnheardReply(s, { type: "frame", nowMs: t, level: 2, blocked: false });
    s = r.state;
    if (r.fire) fired += 1;
  }
  for (const end = t + 3000; t < end; t += FRAME) s = stepUnheardReply(s, { type: "frame", nowMs: t, level: 2, blocked: true }).state;
  return fired;
}

test("[B 재현] 서버가 들은 말에 응답 첫 오디오가 말 끝 1.6 ~ 1.9초에 와도 '잘 안 들렸다'를 넣지 않는다", () => {
  // 침묵 1000ms(서버 턴 닫힘) + 응답 지연 — 신고 판: 되묻기 줄마다 사기범 말풍선이 두 개로 겹쳤다(1.5초 대기 = 서버 응답보다 먼저 발동).
  for (const quiet of [1600, 1750, 1900, 2300]) assert.equal(speakThenServerReplies(quiet), 0, `${quiet}ms`);
  // 서버가 정말 못 들었으면(대기 시간 넘게 응답 0) 종전처럼 1회.
  assert.equal(speakThenServerReplies(UNHEARD_WAIT_MS + 300), 1);
  // 대기 = 침묵 1000 + 여유 — 실측 응답 첫 오디오 최대 1,175ms(침묵 포함 · asr-digits-drop 4절)보다 길다.
  assert.equal(UNHEARD_SERVER_SILENCE_MS, 1000);
  assert.ok(UNHEARD_WAIT_MS >= UNHEARD_SERVER_SILENCE_MS + 1175 + 300, String(UNHEARD_WAIT_MS));
  // 서버 침묵 값과 같은지(드리프트).
  assert.match(read("functions/src/realtime/geminiProvider.ts"), /silenceDurationMs: 1000/);
});

test("[B 판정표 UL] 늦게 온 서버 인식 — 큐에 있으면 빼고 · 보냈고 응답 전이면 취소 1줄 · 응답 시작 · 창 밖 = 없음", () => {
  const base = { firedAt: 1000, nowMs: 2000, stillQueued: false, replyStarted: false };
  assert.equal(unheardLateAsrAction({ ...base, firedAt: null }), "none"); // UL1
  assert.equal(unheardLateAsrAction({ ...base, nowMs: 1000 + UNHEARD_LATE_ASR_WINDOW_MS + 1 }), "none"); // UL1
  assert.equal(unheardLateAsrAction({ ...base, stillQueued: true }), "withdraw"); // UL2
  assert.equal(unheardLateAsrAction(base), "cancel"); // UL3
  assert.equal(unheardLateAsrAction({ ...base, replyStarted: true }), "none"); // UL4
  assert.ok(UNHEARD_CANCEL_TEXT.startsWith("(") && UNHEARD_CANCEL_TEXT.includes("취소"));
  assert.equal(sendsAsContextInjection("unheardCancel"), true);
  assert.equal(silenceNudgeReasonFor("unheardCancel"), null);
  // 큐 withdraw — 보류분에서 그 턴만 빠지고 보낸 턴 · 진행 상태는 그대로.
  const turn = { kind: "silence" as const, text: "(x)" };
  const other = { kind: "text" as const, text: "y" };
  const busy = { ...INITIAL_CLIENT_TURN_QUEUE_STATE, modelTurnActive: true, pending: [turn, other] };
  const step = stepClientTurnQueue(busy, { type: "withdraw", turn, nowMs: 5 });
  assert.deepEqual(step.state.pending, [other]);
  assert.equal(step.state.modelTurnActive, true);
  assert.equal(step.send, null);
});

test("[B 배선] 발동 시각 기록 · 모델 오디오 = 응답 시작 · 서버 인식 조각에서 UL 판정", () => {
  const src = read("src/lib/realtime/GeminiVoiceSession.tsx");
  assert.match(src, /unheardFiredAt = nowFrameMs;\n\s*unheardReplyStarted = false;\n\s*dispatchClientTurn\(\{ type: "request", turn: \{ kind: "silence", text: UNHEARD_REPLY_TEXT \}/);
  assert.match(src, /dispatchClientTurn\(\{ type: "modelAudio", nowMs \}\);\n\s*if \(unheardFiredAt !== null\) unheardReplyStarted = true;/);
  const asr = src.slice(src.indexOf('unheardReplyState = stepUnheardReply(unheardReplyState, { type: "asr" }).state;'));
  assert.ok(asr.indexOf("unheardLateAsrAction(") > 0 && asr.indexOf("unheardLateAsrAction(") < 600);
  assert.ok(asr.includes('injectContext(UNHEARD_CANCEL_TEXT, "unheardCancel")'));
});

test("[C 재현] 6자리 인증번호에 5자리만 부르면 불일치 — 모델 판단에 맡기지 않는다", () => {
  const ask = "문자로 받으신 인증번호 여섯 자리 불러 주시겠어요?";
  // 신고 판: 5자리만 불렀는데 사기범이 "확인되었습니다"로 넘어갔다.
  assert.deepEqual(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "칠팔오일삼이요." }), { result: "mismatch", repeat: false });
  assert.deepEqual(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "78513이요." }), { result: "mismatch", repeat: false });
  // 맞게 부름 · 말끝 "이요"가 2로 들림(C2) = 일치.
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "칠팔오일삼육이요." })?.result, "match");
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "7851362" + "." })?.result, "match");
  // 한 자리 다름 = 불일치 · 되물은 뒤 = 재시도 문면.
  const v = otpVerdict({ otpCode: "785136", lastScammerText: "번호가 안 맞는데요, 문자 다시 확인해서 불러 주세요.", userText: "785137이요." });
  assert.deepEqual(v, { result: "mismatch", repeat: true });
  assert.equal(otpVerdictText(v!), OTP_MISMATCH_REPEAT_TEXT);
  assert.equal(otpVerdictText({ result: "match", repeat: false }), OTP_MATCH_TEXT);
});

test("[C 재현 · 숫자로 끝나는 전사] 어미 없는 숫자 전사도 마지막 조각 뒤 최종 판정(final)에서 판정 — 5자리 · 틀린 6자리 = 불일치", () => {
  const ask = "문자로 받으신 인증번호 불러 주세요.";
  // 음성 인식 전사는 "7851362"처럼 어미 없이 끝나는 일이 많다(asr-digits-drop 4절) — 조각 도중(OV6)에는 기다린다.
  for (const said of ["78513", "7 8 5 1 3", "785137", "785132"]) {
    assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: said }), null, `${said} 조각 도중`);
  }
  for (const said of ["78513", "7 8 5 1 3", "785137"]) {
    assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: said, final: true })?.result, "mismatch", said);
  }
  for (const said of ["785136", "7851362", "7 8 5 1 3 6"]) {
    assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: said, final: true })?.result, "match", said);
  }
  // 최종 판정은 서버가 턴을 닫는 침묵(1000ms)보다 먼저.
  assert.ok(OTP_FINAL_QUIET_MS < UNHEARD_SERVER_SILENCE_MS);
});

test("[C OV0 래치] 한 번 일치로 확인된 번호 뒤의 생년월일 · 계좌 숫자는 인증번호로 대조하지 않는다", () => {
  const after = "인증번호 확인됐습니다. 이제 생년월일 6자리 말씀해 주세요.";
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: after, userText: "850312", final: true })?.result, "mismatch", "래치 없으면 거짓 불일치");
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: after, userText: "850312", final: true, matchedCode: "785136" }), null);
  // 새 인증번호 문자(번호가 바뀜)면 다시 대조한다.
  assert.equal(otpVerdict({ otpCode: "120934", lastScammerText: after, userText: "120934", final: true, matchedCode: "785136" })?.result, "match");
});

test("[C 판정표 OV] OV1 번호 없음 · OV2 묻지 않음 · OV3 생년월일 · OV4 숫자 없음 · OV6 아직 부르는 중 = 판정 없음", () => {
  const ask = "인증번호 불러 주세요.";
  assert.equal(otpVerdict({ otpCode: undefined, lastScammerText: ask, userText: "785136이요." }), null);
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: "계좌 잔액이 얼마나 되세요?", userText: "785136이요." }), null);
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "생년월일은 1985년 3월이요." }), null);
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "잠깐만요." }), null);
  assert.equal(otpVerdict({ otpCode: "785136", lastScammerText: ask, userText: "칠 팔 오 일" }), null, "조각 중간 — 다음 조각을 기다린다");
  // 마지막 도착 문자가 인증번호일 때만 대조(뒤에 다른 문자가 오면 이체 단계).
  assert.equal(otpCompareCodeFrom([{ kind: "otp", otpCode: "785136" }]), "785136");
  assert.equal(otpCompareCodeFrom([{ kind: "otp", otpCode: "785136" }, { kind: "account" }]), undefined);
  assert.equal(otpCompareCodeFrom([]), undefined);
  assert.equal(sendsAsContextInjection("otpCompare"), true);
  assert.equal(silenceNudgeReasonFor("otpCompare"), null);
});

test("[C 드리프트] 숫자 뽑기 · 후보 · 물음 · 결과 문면 = 서버 사본과 같다", () => {
  for (const text of ["칠팔오일삼육이요.", "공 사 팔 이 삼 일이요", "048-231이요", "1332로 전화해 볼게요", "공사팔 이삼일", "78513이요.", "이공일팔육육이요"]) {
    assert.deepEqual(extractSpokenCodes(text), server.extractSpokenCodes(text), text);
    assert.deepEqual(otpCandidatesForLength(extractSpokenCodes(text), 6), server.otpCandidatesForLength(server.extractSpokenCodes(text), 6), text);
  }
  const otpCheck = read("functions/src/roleplay/otpCheck.ts");
  assert.ok(otpCheck.includes(ASKED_FOR_OTP.source), "ASKED_FOR_OTP 드리프트");
  assert.ok(otpCheck.includes(ASKED_OTHER_NUMBER.source), "ASKED_OTHER_NUMBER 드리프트");
  const inCallSms = read("functions/src/scenarios/inCallSms.ts");
  for (const text of [OTP_MATCH_TEXT, OTP_MISMATCH_TEXT, OTP_MISMATCH_REPEAT_TEXT]) assert.ok(inCallSms.includes(text), text.slice(0, 30));
});

test("[OA] 2026-12-25 실통화(fv-d6rg) — 되물은 말에 '인증번호'가 없어도 부른 번호를 판정한다 · 번호 없는 말과 다른 번호를 물은 뒤에는 넓히지 않는다", () => {
  const otpCode = "122514";
  // 실통화 차례 그대로: 인증번호 요구 → "해볼게요"(대답은 막힌 지문 = 빈 글) → "도착한 번호를 말씀해 주시면…" → 번호.
  const ask = "저희 쪽 번호로 인증번호 문자를 보내드렸으니, 도착한 번호를 불러 주십시오.";
  const reask = "도착한 번호를 말씀해 주시면 바로 확인해 드리겠습니다.";
  const run = (said: string, asked = reask) =>
    otpTurnDecision({ otpCode, askedText: otpAskedText(ask, asked, said), userText: said, replyText: "네, 잠시만요. 확인해 보겠습니다.", misses: 0 })?.result;
  assert.equal(otpTurnDecision({ otpCode, askedText: reask, userText: "122514요.", replyText: "", misses: 0 }), null, "종전 = 판정 없음");
  assert.equal(run("네, 인증번호 여기 있어요. 122514요."), "match");
  assert.equal(run("122515요."), "mismatch");
  assert.equal(run("12251요."), "mismatch");
  assert.equal(run("네, 알겠어요."), undefined, "번호를 안 불렀는데 '못 알아들었다'가 나가지 않는다");
  assert.equal(run("900305예요.", "생년월일을 다시 말씀해 주십시오."), undefined);
  assert.equal(run("1234567이요.", "주민등록번호 뒤 일곱 자리를 말씀해 주십시오."), undefined);
  assert.equal(run("1500이요.", "거래 은행과 예금이 대략 얼마입니까?"), undefined, "금액을 물은 뒤의 숫자는 인증번호가 아니다");
  assert.equal(run("9800000이요.", "이체하신 금액을 말씀해 주십시오."), undefined);
  // 보류(OP2) — 틀린 번호를 부르는 중이면 다음 문자를 보류하고, 번호 없는 거절은 보류하지 않는다.
  const pending = (userText?: string) => otpVerdictPending({ otpCode, matchedCode: undefined, userTurnsSinceMiss: undefined, askedText: otpAskedText(ask, reask, userText), userText });
  assert.deepEqual([pending("122515요."), pending("122514요."), pending("그건 못 불러 드려요."), pending()], [true, false, false, false]);
});

test("[C 배선] 2026-12-04b 판정표 OT — 사기범 대답이 끝난 경계(flush)에서 판정해 클라 턴(silence)으로 · 화면이 대조 번호를 넘긴다", () => {
  const src = read("src/lib/realtime/GeminiVoiceSession.tsx");
  assert.ok(src.includes("const otpCode = handlersRef.current.readOtpCompareCode?.();"));
  assert.ok(src.includes("otpTurnDecision({ otpCode, askedText, userText: u, replyText: s, matchedCode: otpMatchedCode, misses: otpMisses, countUnclear: nativeVoice })"));
  assert.ok(src.includes('dispatchClientTurn({ type: "request", turn: { kind: "silence", text: decision.text }, nowMs: performance.now() });'));
  assert.ok(src.includes("const askedText = otpAskedText(otpOpenAsk, scammerSinceUser, u);"));
  assert.ok(src.includes('if (otpCode && otpMatchedCode === otpCode) otpOpenAsk = "";\n        else if (ASKED_FOR_OTP.test(scammerSinceUser)) otpOpenAsk = scammerSinceUser;'));
  // 참가자 발화 도중(입력 인식 조각) 맥락 주입은 걷어 냈다 — 모델이 이미 대답을 시작한 뒤 닿을 수 있다.
  assert.ok(!src.includes('"otpCompare")'), "조각 시점 주입 0");
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("readOtpCompareCode={readOtpCompareCode}"));
  assert.ok(page.includes("otpCompareCodeFrom(inCallSmsForOtpRef.current)"));
});

test("[E 재현] '문자' 낱말 없이 대상을 앞에 둔 '보냈다'도 주장 · 목적 = 인증번호(identity) · 예고는 아니다", () => {
  const said = "요청하신 인증번호를 저희 쪽 번호로 바로 발송해 드렸습니다.";
  assert.equal(scammerClaimsSmsSent(said), true);
  assert.ok(smsClaimPurposes(said).includes("identity"));
  assert.equal(scammerClaimsSmsSent("인증번호 곧 보내 드릴게요."), false);
  // 정정 배선 — 서버 응답의 정정 1줄을 주장 1건당 1회 넣고 그 주장은 내린다.
  const page = read("src/app/session/play/page.tsx");
  assert.match(
    page,
    /if \(result\.claimUndeclaredInstruction && smsClaimPendingRef\.current && !smsClaimCorrectedRef\.current\) \{\n\s*enqueueTurnInstruction\(result\.claimUndeclaredInstruction, "sms", \{ smsNudge: true \}\);\n\s*smsClaimPendingRef\.current = false;/,
  );
});

test("[H 재현] 다시 걸려 온 전화(레그 수신 화면)에도 벨 · 진동 — 받기 · 거절 · 종료 · 이탈 때 멈춤", () => {
  const page = read("src/app/session/play/page.tsx");
  const at = page.indexOf('const legIncomingRinging = legScreen.kind === "incoming";');
  assert.ok(at > 0, "레그 수신 벨 effect 없음");
  const effect = page.slice(at, page.indexOf("}, [legIncomingRinging, deviceSkin.skin]);", at));
  assert.ok(effect.includes("if (!legIncomingRinging) return;"));
  assert.ok(effect.includes("startIncomingAlert(deviceSkin.skin)"));
  assert.ok(effect.includes("alert.stop();"), "cleanup에서 멈춤");
  assert.ok(effect.includes('window.addEventListener("pagehide", handlePageHide)'));
  // 통화 출력 컨텍스트는 넘기지 않는다(알림이 멈출 때 닫는다 — 다음 통화가 그 컨텍스트를 쓴다).
  assert.ok(!effect.includes("startIncomingAlert(deviceSkin.skin, { primedContext"), "통화 컨텍스트를 알림에 넘기지 않는다");
});
