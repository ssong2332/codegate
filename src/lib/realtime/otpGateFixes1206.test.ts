// 2026-12-06 실 키 E2E 결함 2건 — 화면 쪽 재현 시험.
// 1 판정표 OP(인증번호 판정 미확정 동안 다음 단계 문자 보류) · 2 판정표 Z(아라비아 숫자 옆 홀로 선 0 읽기).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractSpokenCodes, otpCompareCodeFrom, otpTurnDecision, otpVerdict, otpVerdictPending } from "./otpVerdict.ts";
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
  assert.equal(otpVerdictPending({ otpCode, matchedCode: undefined, awaitingRetry: true, askedText: REASK }), true);
  // 종전: 그 문자가 도착하면 대조 번호가 비어 두 번째 [OT] 판정이 없었다(보류가 막는 결과).
  assert.equal(otpCompareCodeFrom([{ kind: "otp", otpCode }, { kind: "account" }]), undefined);
});

test("[1 판정표 OP] OP0 번호 없음 · 래치 · OP1 다시 부를 차례 · OP2 물음 뒤 · OP3 다른 말로 넘어감", () => {
  const base = { otpCode: "530083", matchedCode: undefined, awaitingRetry: false, askedText: undefined };
  assert.equal(otpVerdictPending({ ...base, otpCode: undefined, awaitingRetry: true }), false); // OP0
  assert.equal(otpVerdictPending({ ...base, matchedCode: "530083", awaitingRetry: true, askedText: ASK }), false); // OP0 일치 · 넘어가기
  assert.equal(otpVerdictPending({ ...base, awaitingRetry: true, askedText: "주거래 은행이 어디세요?" }), true); // OP1
  assert.equal(otpVerdictPending({ ...base, askedText: ASK }), true); // OP2
  assert.equal(otpVerdictPending({ ...base, askedText: "주거래 은행이 어디세요?" }), false); // OP3
  assert.equal(otpVerdictPending({ ...base, matchedCode: "111111", askedText: ASK }), true, "다른 번호의 래치는 이 번호를 풀지 않는다");
  // OP0′ — 맞게 부르는 중인 대답(턴 끝 전)에서 모델이 바로 문자를 부르면 막지 않는다 · 틀린 번호 · 숫자 없음은 보류.
  assert.equal(otpVerdictPending({ ...base, askedText: ASK, userText: "530083입니다." }), false);
  assert.equal(otpVerdictPending({ ...base, awaitingRetry: true, askedText: REASK, userText: "오삼공공팔삼이요." }), false);
  assert.equal(otpVerdictPending({ ...base, awaitingRetry: true, askedText: REASK, userText: "916385입니다." }), true, "D1 두 번째 오답");
  assert.equal(otpVerdictPending({ ...base, askedText: ASK, userText: "잠깐만요." }), true);
});

test("[1 배선] 판정 상태 = 턴 끝에서 갱신 · 모델 도구 · 백스톱 두 요청이 `otpPending: true`만 싣는다 · 서버 계약 1:1", () => {
  const src = read("src/lib/realtime/GeminiVoiceSession.tsx");
  const flush = src.slice(src.indexOf("const flushTranscript = () => {"), src.indexOf("reportTurnPhase();\n    };", src.indexOf("const flushTranscript = () => {")));
  assert.ok(flush.includes('if (decision?.result === "mismatch" || decision?.result === "unclear") otpAwaitingRetry = true;'));
  // 판정 없음(예: 불일치 뒤 "잠깐만요")은 보류를 풀지 않는다 — 풀림은 일치 · 넘어가기 래치 · 번호 바뀜뿐.
  assert.equal(flush.split("otpAwaitingRetry = false").length - 1, 1, "번호가 바뀔 때만 내린다");
  assert.ok(flush.includes("else if (!decision && otpCode && otpVerdict({"), "OT1(대답이 이미 확인함)도 일치 래치");
  assert.ok(flush.includes("handlersRef.current.onOtpPending?.(otpPendingNow());"));
  const tool = src.slice(src.indexOf('if (kind === "send_prepared_sms") {'), src.indexOf('trigger: "model_tool",', src.indexOf('if (kind === "send_prepared_sms") {')) + 500);
  assert.ok(tool.includes("...(otpPendingNow(userBuffer) ? { otpPending: true } : {}),"));
  const page = read("src/app/session/play/page.tsx");
  const backstop = page.slice(page.indexOf("const result = await deliverInCallSms({"), page.indexOf("setSmsError(null);", page.indexOf("const result = await deliverInCallSms({")));
  assert.ok(backstop.includes("...(otpPendingRef.current ? { otpPending: true } : {}),"));
  assert.ok(read("src/lib/api/types.ts").includes("otpPending?: true;"));
  assert.ok(read("functions/src/inCallSms/types.ts").includes("otpPending?: boolean;"));
});
