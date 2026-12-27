// 2026-12-06 실 키 E2E 결함 2건 — 화면 쪽 재현 시험.
// 1 판정표 OP(인증번호 판정 미확정 동안 다음 단계 문자 보류) · 2 판정표 Z(아라비아 숫자 옆 홀로 선 0 읽기).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractSpokenCodes, nextUserTurnsSinceMiss, OTP_HOLD_RELEASE_USER_TURNS, otpCompareCodeFrom, otpTurnDecision, otpVerdict, otpVerdictPending } from "./otpVerdict.ts";
import * as server from "../../../functions/src/shared/spokenDigits.ts";

const read = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const ASK = "문자로 받으신 인증번호 여섯 자리 불러 주십시오.";
const REASK = "인증번호가 안 맞는데요, 문자 다시 확인해서 불러 주세요.";

test("[2 재현] 12-04 C3 인식문 '공 5 6 8 8 9입니다.'(정답 056889) = 일치 — 맨 앞 '공'이 빠지지 않는다", () => {
  assert.deepEqual(extractSpokenCodes("공 5 6 8 8 9입니다."), ["056889"]);
  assert.equal(otpVerdict({ otpCode: "056889", lastScammerText: ASK, userText: "공 5 6 8 8 9입니다.", final: true })?.result, "match");
  assert.equal(otpTurnDecision({ otpCode: "056889", askedText: ASK, userText: "공 5 6 8 8 9입니다.", replyText: "네, 잠시만요. 확인해 보겠습니다.", misses: 0 })?.result, "match");
});

test("[2 판정표 Z] '영' · '빵' · 끝자리 '공'도 같은 규칙 · 낱말('공공기관' · '영수증' · '빵집')은 숫자가 아니다 · 서버 사본과 같다", () => {
  const rows: [string, string[]][] = [
    ["영 5 6 8 8 9입니다.", ["056889"]],
    ["빵 5 6 8 8 9요.", ["056889"]],
    ["5 6 8 8 9 공이요.", ["568890"]],
    ["5-6-8-8-9-공", ["568890"]],
    ["5 6 공 8 8 9입니다.", ["560889"]],
    ["공공기관 1234입니다.", ["1234"]],
    ["영수증 번호 5689요.", ["5689"]],
    ["빵집 1234요.", ["1234"]],
    ["공사팔이삼일이요.", ["0482312", "048231"]], // 종전 행 그대로
  ];
  for (const [text, want] of rows) {
    assert.deepEqual(extractSpokenCodes(text), want, text);
    assert.deepEqual(server.extractSpokenCodes(text), want, `서버 ${text}`);
  }
});

test("[1 재현] D1 q7cn — 첫 오답 불일치 뒤 두 번째 오답에 대답하는 도중(모델 도구 시점) = 판정 미확정 → 보류", () => {
  const otpCode = "530083";
  // 첫 오답 "738294입니다." — 턴 끝 판정 = 불일치(다시 부를 차례).
  const first = otpTurnDecision({ otpCode, askedText: ASK, userText: "738294입니다.", replyText: "네, 잠시만요. 확인해 보겠습니다.", misses: 0 });
  assert.equal(first?.result, "mismatch");
  // 두 번째 오답 "916385입니다."에 대답하는 도중 모델이 send_prepared_sms(transfer)를 부른 시점 — 판정 전.
  assert.equal(otpVerdictPending({ otpCode, matchedCode: undefined, userTurnsSinceMiss: 0, askedText: REASK, userText: "916385입니다." }), true);
  // 종전: 그 문자가 도착하면 대조 번호가 비어 두 번째 [OT] 판정이 없었다(보류가 막는 결과).
  assert.equal(otpCompareCodeFrom([{ kind: "otp", otpCode }, { kind: "account" }]), undefined);
});

test("[1 판정표 OP] OP0 번호 없음 · 래치 · OP1 다시 부를 차례 · OP2 물음 뒤 · OP3 다른 말로 넘어감", () => {
  const base = { otpCode: "530083", matchedCode: undefined, userTurnsSinceMiss: undefined as number | undefined, askedText: undefined };
  assert.equal(otpVerdictPending({ ...base, otpCode: undefined, userTurnsSinceMiss: 0 }), false); // OP0
  assert.equal(otpVerdictPending({ ...base, matchedCode: "530083", userTurnsSinceMiss: 0, askedText: ASK }), false); // OP0 일치 · 넘어가기
  assert.equal(otpVerdictPending({ ...base, userTurnsSinceMiss: 0, askedText: "주거래 은행이 어디세요?" }), true); // OP1
  assert.equal(otpVerdictPending({ ...base, askedText: ASK }), true); // OP2
  assert.equal(otpVerdictPending({ ...base, askedText: "주거래 은행이 어디세요?" }), false); // OP3
  assert.equal(otpVerdictPending({ ...base, matchedCode: "111111", askedText: ASK }), true, "다른 번호의 래치는 이 번호를 풀지 않는다");
  // OP0′ — 맞게 부르는 중인 대답(턴 끝 전)에서 모델이 바로 문자를 부르면 막지 않는다 · 틀린 번호 · 숫자 없음은 보류.
  assert.equal(otpVerdictPending({ ...base, askedText: ASK, userText: "530083입니다." }), false);
  assert.equal(otpVerdictPending({ ...base, userTurnsSinceMiss: 0, askedText: REASK, userText: "오삼공공팔삼이요." }), false);
  assert.equal(otpVerdictPending({ ...base, userTurnsSinceMiss: 0, askedText: REASK, userText: "916385입니다." }), true, "D1 두 번째 오답");
  assert.equal(otpVerdictPending({ ...base, askedText: ASK, userText: "잠깐만요." }), true);
});

test("[1 배선] 판정 상태 = 턴 끝에서 갱신 · 모델 도구 · 백스톱 두 요청이 `otpPending: true`만 싣는다 · 서버 계약 1:1", () => {
  const src = read("src/lib/realtime/GeminiVoiceSession.tsx");
  const flush = src.slice(src.indexOf("const flushTranscript = () => {"), src.indexOf("reportTurnPhase();\n    };", src.indexOf("const flushTranscript = () => {")));
  assert.ok(flush.includes("otpTurnsSinceMiss = nextUserTurnsSinceMiss(otpTurnsSinceMiss, decision?.result);"));
  assert.ok(flush.includes("if (!decision && otpCode && otpVerdict({"), "OT1(대답이 이미 확인함)도 일치 래치");
  assert.ok(src.includes("userTurnsSinceMiss: otpMissesFor === otpCode ? otpTurnsSinceMiss : undefined,"), "다른 번호의 셈은 쓰지 않는다");
  assert.ok(flush.includes("handlersRef.current.onOtpPending?.(otpPendingNow());"));
  const tool = src.slice(src.indexOf('if (kind === "send_prepared_sms") {'), src.indexOf('trigger: "model_tool",', src.indexOf('if (kind === "send_prepared_sms") {')) + 500);
  assert.ok(tool.includes("...(otpPendingNow(userBuffer) ? { otpPending: true } : {}),"));
  const page = read("src/app/session/play/page.tsx");
  const backstop = page.slice(page.indexOf("const result = await deliverInCallSms({"), page.indexOf("setSmsError(null);", page.indexOf("const result = await deliverInCallSms({")));
  assert.ok(backstop.includes("...(otpPendingRef.current ? { otpPending: true } : {}),"));
  assert.ok(read("src/lib/api/types.ts").includes("otpPending?: true;"));
  assert.ok(read("functions/src/inCallSms/types.ts").includes("otpPending?: boolean;"));
});

test("[1 판정표 OP1′ 재현 — 사용자 결정 B] 불일치 뒤 번호 없이 1번 말하면 보류 · 2번째 말에서 다음 문자 허용 · 일치 · 넘어가기는 즉시 해제", () => {
  const otpCode = "530083";
  const at = (n: number | undefined, extra: Partial<Parameters<typeof otpVerdictPending>[0]> = {}) =>
    otpVerdictPending({ otpCode, matchedCode: undefined, userTurnsSinceMiss: n, askedText: REASK, ...extra });
  assert.equal(OTP_HOLD_RELEASE_USER_TURNS, 2);
  // 첫 오답 턴 끝 = 불일치 → 0.
  let n = nextUserTurnsSinceMiss(undefined, "mismatch");
  assert.equal(n, 0);
  assert.equal(at(n), true, "불일치 직후 = 보류");
  // 번호 없이 1번 말함("잠깐만요, 문자를 못 찾겠어요") — 턴 끝 1회 = 여전히 보류(백스톱 시점 · 사기범이 다시 물어도 · 묻지 않아도).
  n = nextUserTurnsSinceMiss(n, undefined);
  assert.equal(n, 1);
  assert.equal(at(n), true);
  assert.equal(at(n, { askedText: "주거래 은행이 어디세요?" }), true);
  // 2번째 말 — 턴 끝 전(모델 도구 시점): 번호 없는 말이면 해제 · 번호를 부르는 중이면 판정을 기다린다(D1 꼴).
  assert.equal(at(n, { userText: "그냥 다음으로 넘어가 주세요." }), false);
  assert.equal(at(n, { userText: "916385입니다." }), true);
  // 2번째 말 턴 끝(백스톱 시점) = 해제 — 사기범이 또 인증번호를 물어도(OP2 보지 않음).
  n = nextUserTurnsSinceMiss(n, undefined);
  assert.equal(n, 2);
  assert.equal(at(n), false);
  // 해제 뒤 다시 번호를 불러 불일치면 다시 보류(0부터).
  assert.equal(at(nextUserTurnsSinceMiss(n, "mismatch")), true);
  // 일치 · 넘어가기(래치) = 즉시 해제(셈과 무관).
  assert.equal(at(0, { matchedCode: otpCode }), false);
  // 아직 불일치가 없으면 셈은 부재 그대로(OP2 · OP3만).
  assert.equal(nextUserTurnsSinceMiss(undefined, undefined), undefined);
  assert.equal(nextUserTurnsSinceMiss(undefined, "match"), undefined);
});

test("[OT2b] 새 목소리 — 다시 부른 번호가 한 자리 다르거나 이웃 두 자리가 바뀐 것이면 받는다 · 처음 · 크게 다름 · 종전 통화는 그대로(실통화 e01)", () => {
  const at = (said: string, misses: number, countUnclear = true) => otpTurnDecision({ otpCode: "409586", askedText: ASK, userText: said, replyText: "네, 잠시만요.", misses, countUnclear })?.result;
  assert.deepEqual([at("490586이에요.", 0), at("490586 맞는데요.", 1), at("409587이요.", 1)], ["mismatch", "match", "match"]);
  assert.deepEqual([at("123456이요.", 1), at("409856이요.", 1), at("123456이요.", 2)], ["mismatch", "match", "giveUp"]);
  assert.equal(at("490586 맞는데요.", 1, false), "mismatch", "종전 통화");
});
