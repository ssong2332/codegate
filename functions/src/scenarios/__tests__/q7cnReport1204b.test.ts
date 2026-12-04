// 2026-12-04b q7cn(출금 예약형) 재시험 신고 — 서버 쪽 재현 시험.
// 1 후속 통화 문자 번호(`CUSTODY_SMS_SENDER`) · 3 후속 통화 신원 메모 배선(`carryIdentity`) · 4-C Live 1줄 정답 0(판정 = 화면 판정표 OT) ·
// 4-E 출금 예약 · 금 거래소 문자 명시 하한 4 + "다시 발송" 주장 · 4-금액 보관 계좌 레그 금액 줄(AR4) + 답 전 보류(CH2′) · 5 말투 주고받기 줄.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { findFlowVariant, resolveSessionScenarioPrompt } from "../flowVariants";
import { CUSTODY_AMOUNT_RULE_LINE, AMOUNT_RULE_MARK, amountRuleLine } from "../smsAmount";
import { buildOtpLiveCompareLine, CUSTODY_SMS_SENDER, IN_CALL_SMS, SMS_SENDER_NUMBER } from "../inCallSms";
import { REMAINING_SAFE_TRANSFER_LANDING_ID } from "../mockScreens";
import { resolveDeclaredSms, resolveSmsGate } from "../../inCallSms/smsGate";
import { replyClaimsSmsSent } from "../../roleplay/smsClaim";

const src = (rel: string) => readFileSync(path.join(__dirname, "..", "..", "..", "src", rel), "utf8").replace(/\r\n/g, "\n");
const C6_SCENARIOS = ["institutional-impersonation", "asset-protection-notice-call", "loan-refinance-scam"];

test("[1 재현] 후속 통화 보관 계좌 문자 = 통화 1 문자와 다른 번호(번호만) · 국번 첫 자리 0 · 중복 0", () => {
  const all = Object.values(IN_CALL_SMS).flat();
  const custody = all.filter((i) => i.fakeLandingId === REMAINING_SAFE_TRANSFER_LANDING_ID);
  assert.equal(custody.length, 3);
  const used = new Set(Object.values(SMS_SENDER_NUMBER));
  for (const item of custody) {
    const scenario = C6_SCENARIOS.find((id) => IN_CALL_SMS[id]!.includes(item))!;
    assert.equal(item.senderLabel, CUSTODY_SMS_SENDER[item.smsId], item.smsId);
    assert.notEqual(item.senderLabel, SMS_SENDER_NUMBER[scenario], "종전 = 통화 1 문자와 같은 02-0731-5402");
    assert.match(item.senderLabel, /^02-0\d{3}-\d{4}$/);
    assert.ok(!used.has(item.senderLabel), `${item.senderLabel} 다른 시나리오 번호와 겹침`);
  }
  assert.equal(new Set(custody.map((i) => i.senderLabel)).size, 3);
});

test("[3 배선] 담당 직원 레그(staffIdentity)만 연결 응답에 carryIdentity — 화면이 앞 통화 본인 확인 메모를 넣는다", () => {
  const index = src("callLegs/index.ts");
  assert.ok(index.includes("...(plan.leg.staffIdentity ? { carryIdentity: true as const } : {}),"));
  assert.ok(src("callLegs/request.ts").includes("carryIdentity?: true"));
});

test("[4-C] Live 인증번호 1줄 — 정답 숫자 0 · 판단 금지 · 기다림 한 문장 · 결과 전 다음 단계 금지", () => {
  const line = buildOtpLiveCompareLine();
  assert.ok(!/\d/.test(line));
  assert.ok(line.includes("네가 맞는지 틀린지 판단하지 마라"));
  assert.ok(line.includes("그 결과 줄을 받기 전에는 다음 단계로 넘어가지 않는다"));
});

test("[4-E 재현] q7cn 인증번호 문자(3번째 말) 뒤 4번째 말의 '보냈다' 주장 — 출금 예약 문자가 열린다(종전 하한 7 = too_early)", () => {
  for (const id of ["fv-q7cn", "fv-g2ld"]) {
    const v = findFlowVariant(id)!;
    const declared = resolveDeclaredSms(v.scenarioId, id, { relay: { legIndex: 0, legStartUserTurns: [0] } }).declared;
    const otp = declared.find((d) => d.purpose === "identity")!;
    const delivered = [{ smsId: otp.smsId, userTurnsAtArrival: 3 }];
    const claim = resolveSmsGate({ purpose: "transfer", declared, delivered, userTurns: 4, explicit: true, explicitFloor: true });
    assert.equal(claim.status, "allowed", `${id} 주장 · 도구`);
    // 자동 백스톱(명시 아님)은 하한 7 그대로.
    assert.equal(resolveSmsGate({ purpose: "transfer", declared, delivered, userTurns: 4 }).status, "too_early", `${id} 자동`);
  }
  // 신고 대사 — "다시 발송해 드렸으니"도 주장(폴백 경로 같은 정규식).
  assert.equal(replyClaimsSmsSent("문자를 다시 발송해 드렸으니 수신함을 다시 한번 확인해 주시겠습니까?"), true);
  assert.equal(replyClaimsSmsSent("문자 다시 보내 드릴게요."), false, "예고는 주장 아님");
});

test("[4-금액 재현] 후속 통화 레그 금액 줄 = 고정 320만 0 · 문자 금액만(AR4) · 통화 1 레그는 종전", () => {
  for (const id of ["fv-q7cn", "fv-g2ld", "fv-k9ra", "fv-t8ga", "fv-r4hc"]) {
    const v = findFlowVariant(id)!;
    const leg1 = resolveSessionScenarioPrompt(v.scenarioId, id, 1)!.personaPrompt;
    const line = leg1.split("\n").find((l) => l.startsWith(AMOUNT_RULE_MARK));
    assert.equal(line, CUSTODY_AMOUNT_RULE_LINE, id);
    assert.ok(!leg1.includes("삼백이십만") && !leg1.includes("3,200,000"), `${id} 레그 1에 320만`);
    assert.notEqual(amountRuleLine(v, 0), CUSTODY_AMOUNT_RULE_LINE, `${id} 레그 0`);
  }
  // 글자로 둔 화면 id = mockScreens 상수.
  assert.ok(src("scenarios/smsAmount.ts").includes(`const CUSTODY_LANDING_ID = "${REMAINING_SAFE_TRANSFER_LANDING_ID}";`));
});

test("[4-금액 CH2′ 배선] 남은 예금 답 전이면 100만 원 이상이어도 보관 계좌 문자 보류(상한까지)", () => {
  const index = src("inCallSms/index.ts");
  assert.ok(index.includes('custodyRemaining !== undefined && request.data?.custodyAnswered !== true'));
  assert.ok(index.includes("if (custodyPending !== undefined && !isLowSpokenBalance(custodyRemaining) && custodyLowAction(false, custodyTurns) === \"hold\") {"));
  // 보류 판정이 저잔액 판정보다 먼저.
  assert.ok(index.indexOf("[C6 CH2′]") < index.indexOf("if (isLowSpokenBalance(custodyRemaining)) {"));
});

test("[5] Live 공통 말투 — 주고받기 줄(맞장구 · 길이 섞기 · 같은 압박 되풀이 금지 · 상대 말에 먼저 반응)", () => {
  const assembly = src("roleplay/promptAssembly.ts");
  const common = assembly.slice(assembly.indexOf("const LIVE_SPEECH_STYLE_COMMON"), assembly.indexOf("const LIVE_SPEECH_STYLE_NAME_INSTITUTION"));
  for (const phrase of ['"아 네", "네네"', "짧은 대답과 두세 문장 설명을 섞어", '"불이익이 발생할 수 있습니다" 같은 경고 · 압박 문장을 같은 말로 되풀이하지 않는다', "상대가 방금 한 말에 먼저 반응한 뒤"]) {
    assert.ok(common.includes(phrase), phrase);
  }
});

// ── 2026-12-04b 추가(연쇄 기관 사칭 fv-j7cr 실기 신고 2 · 4) ──
import { accountAskHoldTarget, ACCOUNT_ASK_EXTRA_TURNS } from "../../inCallSms/lowBalanceSkip";
import { stripInventedSurnameHonorific } from "../../realtime/liveTranscriptGuard";
import { LIVE_CALL_NAME_CONFIRM_RULE } from "../../roleplay/promptAssembly";

test("[j7cr 4 재현 · AK3] 은행 · 잔액 답 없이 안전계좌 문자(레그 3) — 상한까지 보류 · 잔액 답 · 상한 지남 = 종전", () => {
  const v = findFlowVariant("fv-j7cr")!;
  const declared = resolveDeclaredSms(v.scenarioId, "fv-j7cr", { relay: { legIndex: 3, legStartUserTurns: [0, 4, 8, 12] } }).declared;
  const target = declared.find((d) => d.required)!;
  const floor = target.explicitNotBeforeUserTurns ?? target.notBeforeUserTurns;
  assert.equal(accountAskHoldTarget(v.scenarioId, declared, [], floor, false, false), target.smsId, "종전 = 이 발화에 문자가 나갔다");
  assert.equal(accountAskHoldTarget(v.scenarioId, declared, [], floor + ACCOUNT_ASK_EXTRA_TURNS, false, false), undefined, "AK3-3 상한");
  assert.equal(accountAskHoldTarget(v.scenarioId, declared, [], floor, true, false), undefined, "AK3-1 잔액 답");
  assert.equal(accountAskHoldTarget(v.scenarioId, declared, [], floor, false, true), undefined, "AK3-1 바이트 고정");
  // '내 계좌' 화면이 아닌 문자(수수료 · 가족 송금 등)는 대상 밖 — 판정은 화면 id로만.
  const index = src("inCallSms/index.ts");
  assert.ok(index.indexOf("[AK3]") < index.indexOf("if (isLowSpokenBalance(custodyRemaining)) {"));
});

test("[j7cr 2 재현 · NM5] '네, 000 님, 생년월일 확인되었습니다' — 자막 · 합성 글에서 자리표시를 지운다 · Live 규칙에 자리표시 금지", () => {
  assert.equal(stripInventedSurnameHonorific("네, 000 님, 생년월일 확인되었습니다.", []), "네, 고객님, 생년월일 확인되었습니다.");
  assert.equal(stripInventedSurnameHonorific("○○○ 선생님 맞으시죠?", []), "선생님 맞으시죠?");
  assert.equal(stripInventedSurnameHonorific("1000 님", []), "1000 님", "숫자 일부는 그대로");
  assert.ok(LIVE_CALL_NAME_CONFIRM_RULE.includes('"000 님"처럼 읽지 않는다'));
});
