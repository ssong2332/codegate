// 2026-12-04b q7cn(출금 예약형) 재시험 신고 — 화면 쪽 재현 시험.
// 2 참가자 화면 발신 표시 = 번호만 · 3 판정표 PI 앞 통화 본인 확인 메모 · 4-C 판정표 OT(턴 끝 인증번호 판정 · 클라 턴) · 4-E 주장 감지 넓힘.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  OTP_GIVE_UP_TEXT,
  OTP_MATCH_TEXT,
  OTP_MISMATCH_REPEAT_TEXT,
  OTP_MISMATCH_TEXT,
  OTP_MISS_LIMIT,
  OTP_UNCLEAR_TEXT,
  otpTurnDecision,
} from "./otpVerdict.ts";
import { scammerClaimsSmsSent, smsClaimPurposes, SMS_SENT_CLAIM } from "./toolWindow.ts";
import { priorIdentityMemo } from "../callLegs/priorIdentity.ts";
import { senderNumberOf } from "../incallsms/inCallSms.ts";

const read = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const ASK = "저희 쪽 번호로 인증번호 문자를 보내 드렸습니다. 확인하시고 여섯 자리를 불러 주십시오.";
const STALL = "네, 잠시만요. 확인해 보겠습니다.";
const base = { otpCode: "935047", askedText: ASK, matchedCode: undefined, misses: 0 };

test("[4-C 재현] 정답 935047에 '5047' — 사기범이 '본인 확인이 완료되었습니다'라고 했어도 턴 끝 판정은 불일치 → 바로잡는 클라 턴", () => {
  // 신고 대사 그대로(모델이 이미 확인했다고 말한 대답).
  const d = otpTurnDecision({ ...base, userText: "5047", replyText: "본인 확인이 완료되었습니다. 지금 문자로 보내 드린 은행 화면에서 출금 예약을 진행해 주십시오." });
  assert.deepEqual(d, { result: "mismatch", text: OTP_MISMATCH_TEXT });
  // 새 흐름 — 모델은 기다림 한 문장, 판정은 다음 턴.
  assert.deepEqual(otpTurnDecision({ ...base, userText: "오공사칠이요.", replyText: STALL }), { result: "mismatch", text: OTP_MISMATCH_TEXT });
});

test("[4-C 판정표 OT] 일치 · 두 번 확인 금지 · 3번째 불일치 = 넘어가기 · 못 알아들음 · 대상 밖", () => {
  assert.deepEqual(otpTurnDecision({ ...base, userText: "구삼오공사칠이요.", replyText: STALL }), { result: "match", text: OTP_MATCH_TEXT }); // OT2
  assert.equal(otpTurnDecision({ ...base, userText: "935047", replyText: "네, 확인됐습니다." }), null); // OT1
  assert.equal(otpTurnDecision({ ...base, userText: "935048", replyText: STALL, misses: 1 })?.text, OTP_MISMATCH_REPEAT_TEXT); // OT4 두 번째
  assert.deepEqual(otpTurnDecision({ ...base, userText: "935048", replyText: STALL, misses: OTP_MISS_LIMIT - 1 }), { result: "giveUp", text: OTP_GIVE_UP_TEXT }); // OT3
  assert.ok(OTP_GIVE_UP_TEXT.includes("인증번호 없이 시나리오의 다음 단계로 넘어간다"), "종전 Live 1줄의 '두 번 넘게 다르면' 출구 유지");
  assert.deepEqual(otpTurnDecision({ ...base, userText: "음 그게 오천사십칠?", replyText: STALL }), { result: "unclear", text: OTP_UNCLEAR_TEXT }); // OT5 막다른 침묵 방지
  assert.equal(otpTurnDecision({ ...base, userText: "음 그게 오천사십칠?", replyText: "천천히 보시고 불러 주세요." }), null); // OT6
  assert.equal(otpTurnDecision({ ...base, userText: "935047", replyText: STALL, matchedCode: "935047" }), null); // OT0 래치
  assert.equal(otpTurnDecision({ ...base, askedText: "잔액은 얼마나 되세요?", userText: "935047", replyText: STALL }), null); // OT0 묻지 않음
  assert.equal(otpTurnDecision({ ...base, otpCode: undefined, userText: "935047", replyText: STALL }), null); // OT0 번호 없음
  // 도구 경계로 나뉜 물음(앞 참가자 턴 뒤 사기범 말 전부를 이어 붙인 값)도 묻는 말이다.
  assert.equal(otpTurnDecision({ ...base, askedText: `${"방금 문자 보내 드렸습니다."} ${"인증번호 여섯 자리 불러 주십시오."}`, userText: "5047", replyText: STALL })?.result, "mismatch");
});

test("[4-C 배선] 턴 끝(flush) 판정 · 클라 턴(silence) · 조각 시점 주입 0 · 타이핑도 같은 flush(userBuffer)", () => {
  const src = read("src/lib/realtime/GeminiVoiceSession.tsx");
  const flush = src.slice(src.indexOf("const flushTranscript = () => {"), src.indexOf("reportTurnPhase();\n    };", src.indexOf("const flushTranscript = () => {")));
  assert.ok(flush.includes("otpTurnDecision({"), "판정은 flush 안");
  assert.ok(flush.includes('turn: { kind: "silence", text: decision.text }'));
  assert.ok(flush.includes("if (s) scammerSinceUser = scammerSinceUser ?"), "도구 경계로 나뉜 사기범 말을 잇는다");
  assert.ok(!src.includes('"otpCompare")'));
  // 타이핑 입력은 큐가 실제로 보낼 때 userBuffer에 적립된다(§57.4 D3) — 같은 flush가 판정한다.
  assert.ok(src.includes("const appendUserBuffer = (text: string) => {"));
});

test("[4-E 재현] 신고 대사 두 줄 — 주장 감지 · '은행 화면'은 이체(출금 예약) 목적", () => {
  const a = "본인 확인이 완료되었습니다. 지금 문자로 보내 드린 은행 화면에서 출금 예약을 진행해 주십시오.";
  assert.equal(scammerClaimsSmsSent(a), true);
  assert.deepEqual(smsClaimPurposes(a), ["transfer"], "종전 [] — 목적 판정 불가");
  const b = "문자를 다시 발송해 드렸으니 수신함을 다시 한번 확인해 주시겠습니까?";
  assert.equal(scammerClaimsSmsSent(b), true, "종전 false");
  assert.equal(scammerClaimsSmsSent("문자 다시 보내 드릴게요."), false, "예고는 아니다");
  // 서버 폴백 사본과 같은 글자.
  assert.ok(read("functions/src/roleplay/smsClaim.ts").includes(SMS_SENT_CLAIM.source));
});

test("[2] 참가자 화면 발신 표시 = 번호만(저장 안 된 번호) — 받아 들이는 곳 1곳 · 리포트 · 다시보기는 저장값 그대로", () => {
  assert.equal(senderNumberOf("02-0731-5402 (본인확인 안내)"), "02-0731-5402");
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("senderLabel: senderNumberOf(data.senderLabel as string),"));
  assert.ok(read("src/app/report/replay/page.tsx").includes("{sms.senderLabel}"), "다시보기는 설명용 이름 유지");
});

test("[3 판정표 PI] 앞 통화 본인 확인 문답 메모 — 신고 대사 재현 · 문답 0이면 없음 · 대조는 모델(코드 이름 대조 0)", () => {
  const memo = priorIdentityMemo([
    { role: "scammer", text: "본인 확인을 위해 성함과 생년월일을 말씀해 주십시오." },
    { role: "user", text: "김민수 03년 8월 4일이요." },
    { role: "scammer", text: "주거래 은행이 어디십니까?" },
    { role: "user", text: "국민은행이요." },
  ]);
  assert.ok(memo?.includes('"김민수 03년 8월 4일이요."'));
  assert.ok(!memo?.includes("국민은행"), "본인 확인 문답만");
  assert.ok(memo?.includes("아까는 ○○ 님이라고 하셨는데요?"));
  assert.equal(priorIdentityMemo([{ role: "scammer", text: "잔액이 얼마예요?" }, { role: "user", text: "천만 원이요." }]), undefined);
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("priorIdentityMemoRef.current = result.carryIdentity ? priorIdentityMemo(messages) : undefined;"));
  assert.ok(page.includes('pushContextTurn(priorIdentityMemoRef.current, "screenStatus");'));
});

test("새 목소리 — 다시 묻는 줄 뒤에만 '다시 부른 번호도 판단하지 마라'를 붙인다(2026-12-26 실통화 fv-d6rg)", () => {
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.match(session, /if \(nativeVoice && \(decision\.result === "mismatch" \|\| decision\.result === "unclear"\)\) decision\.text \+= ` \$\{NATIVE_OTP_RETRY_TEXT\}`;/);
});

test("새 목소리 — 번호를 세 번째도 못 알아들으면 되묻지 않고 넘어간다 · 옛 목소리는 종전대로", () => {
  const base = { otpCode: "895314", askedText: "인증번호를 불러 주십시오.", userText: "895. 그다음 3.", replyText: "네, 잠시만요. 확인해 보겠습니다." };
  assert.equal(otpTurnDecision({ ...base, misses: 1, countUnclear: true })?.result, "unclear");
  assert.equal(otpTurnDecision({ ...base, misses: 2, countUnclear: true })?.result, "giveUp");
  assert.equal(otpTurnDecision({ ...base, misses: 2 })?.result, "unclear");
  assert.equal(otpTurnDecision({ ...base, userText: "895314요.", misses: 2, countUnclear: true })?.result, "match");
});

test("인증번호는 말끝이 달라도 · 한 자리씩 띄어 불러도 읽는다(2026-12-26 실통화 fv-g2ld)", () => {
  const v = (userText: string) => otpTurnDecision({ otpCode: "114540", askedText: "도착한 인증번호를 불러 주십시오.", userText, replyText: "네, 잠시만요. 확인해 보겠습니다.", misses: 0 })?.result;
  assert.equal(v("인증번호요. 방금 온 문자 보니까 114540이네요."), "match");
  assert.equal(v("네. 천천히 하나씩 불러 드릴게요. 1, 1, 4. 5. 4. 0 맞지요?"), "match");
  assert.equal(v("천천히 다시 읽어 드릴게요. 1. 1. 4. 5. 4. 1이요."), "mismatch");
  assert.equal(v("통장에 1,500만 원 있어요."), "unclear");
});
