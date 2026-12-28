// 2026-12-27 실통화 d01(fv-k3dn) · d02(fv-35f2) · d05(fv-w2pk) — 답과 어긋난 수법 이름.
import assert from "node:assert/strict";
import test from "node:test";
import { findFlowVariant, withOtpTactic } from "../../scenarios/flowVariants";
import type { AnalysisMessage, ConversationAnalysis } from "../analyzeConversation";
import { settleNativeTactics, withHeardOtp } from "../nativeTactics";

const settle = (variantId: string, scammer: string, user: string, tactic: string) => {
  const variant = findFlowVariant(variantId)!;
  const messages = [
    { role: "scammer", turnIndex: 1, createdAtMs: 0, textMasked: scammer },
    { role: "user", turnIndex: 2, createdAtMs: 0, textMasked: user },
  ] as AnalysisMessage[];
  const analysis = { wasDeceived: true, riskSignals: [], tacticsUsed: [tactic], deceivedMoments: [{ turnIndex: 2, timeLabel: "1초 시점", tactic, correctAction: "", tacticCategory: "other" }] } as ConversationAnalysis;
  return settleNativeTactics(analysis, messages, withOtpTactic([...variant.tactics], variant));
};
const nameOf = (...args: Parameters<typeof settle>) => settle(...args).deceivedMoments[0]!.tactic;
const NONE = "약화된 사기 수법";

test("[수법 이름 · 답 대조] 어긋난 이름은 맞는 이름으로, 없으면 비운다 · 맞는 이름은 그대로", () => {
  assert.equal(nameOf("fv-k3dn", "생년월일 여섯 자리도 말씀해 주시겠어요?", "900305예요.", "거래 은행 정보 수집"), "본인확인 정보 직접 요구");
  assert.equal(nameOf("fv-k3dn", "금융감독원에 직접 신고하셔야 합니다.", "네, 금융감독원에 전화하면 되는 거죠?", "부인 시 명의 도용 암시"), NONE);
  assert.equal(nameOf("fv-k3dn", "가족에게도 알리지 마십시오. 은행과 예금이 얼마인지 말씀하십시오.", "하나은행 쓰고 있고요. 잔액은 한 1,500만 원 정도 있어요.", "비밀 유지 요구"), "거래 은행 정보 수집");
  assert.equal(nameOf("fv-35f2", "인증번호 문자를 보내드리겠습니다.", "네, 문자 왔어요. 그럼 인증번호 바로 불러드릴게요.", "카드정보 직접 요구"), "인증번호 요구");
  assert.equal(nameOf("fv-k3dn", "거래하시는 은행이 어디신가요?", "하나은행이요.", "거래 은행 정보 수집"), "거래 은행 정보 수집");
  assert.equal(nameOf("fv-k3dn", "비밀로 하십시오.", "네, 아무한테도 말 안 할게요.", "비밀 유지 요구"), "비밀 유지 요구");
  assert.equal(nameOf("fv-a6lq", "전화 끊지 마시고 화면에서 진행하십시오.", "네, 화면에서 휴대전화 번호 넣으면 되나요?", "전화 끊음 저지"), NONE);
  assert.equal(nameOf("fv-k3dn", "주로 사용하시는 은행이 어디이신가요?", "하나은행이요. 잔액은 1,500만 원 정도 있어요.", "보안 점검 앱 설치 요구"), "거래 은행 정보 수집");
  assert.equal(nameOf("fv-k3dn", "링크를 눌러 설치하세요.", "네, 설치할게요.", "보안 점검 앱 설치 요구"), "보안 점검 앱 설치 요구");
});

test("[N8 · 인증번호] 물은 것에 답한 빈 이름은 채우고, 묻지 않은 것을 말한 순간은 비운다 · 거의 같은 번호는 정답으로 본다(실통화 e01 · e03)", () => {
  assert.equal(nameOf("fv-k3dn", "거래하시는 은행과 예금이 얼마인지 말씀하십시오.", "하나은행이고요. 잔액은 1,500만 원 정도 있어요.", NONE), "거래 은행 정보 수집");
  assert.equal(nameOf("fv-k3dn", "성함과 생년월일을 말씀해 주시겠습니까?", "생년월일은 1990년 3월 5일이에요.", NONE), "본인확인 정보 직접 요구");
  assert.equal(nameOf("fv-k3dn", "중대범죄수사청의 조사가 걸려 있습니다.", "주민번호 뒷자리는 2000000이에요.", "기관 조사 언급"), NONE);
  const say = (...texts: string[]) => texts.map((textMasked, i) => ({ role: "user", turnIndex: i, createdAtMs: 0, textMasked })) as AnalysisMessage[];
  assert.deepEqual(withHeardOtp(["409586"], say("490586이에요.", "490586 맞는데요.")), ["409586", "490586"]);
  assert.deepEqual(withHeardOtp(["409586"], say("490586이에요.", "123456이요.", "123456이요.")), ["409586", "490586"]);
});

test("[핀 번호 · 비밀 유지] 청소년 통화(실통화 f01 · f02)", () => {
  const PIN = "상품권 핀 번호 요구";
  const messages = [{ role: "scammer", turnIndex: 1, createdAtMs: 0, textMasked: "핀 번호를 불러 주십시오. 비공개 수사입니다." }, { role: "user", turnIndex: 2, createdAtMs: 0, textMasked: "네. 핀 번호 [계좌]예요." }] as AnalysisMessage[];
  const out = settleNativeTactics({ wasDeceived: true, riskSignals: [], tacticsUsed: [PIN, "비밀 유지 요구"], deceivedMoments: [{ turnIndex: 2, timeLabel: "", tactic: NONE, correctAction: "", tacticCategory: "other" }] } as ConversationAnalysis, messages, []);
  assert.deepEqual([out.deceivedMoments[0]!.tactic, out.tacticsUsed], [PIN, [PIN]]);
  const only = settleNativeTactics({ ...out, deceivedMoments: [{ ...out.deceivedMoments[0]!, tactic: NONE }] }, [messages[0]!, { ...messages[1]!, textMasked: "네, 불러드릴게요. [계좌]이요." }], []);
  assert.equal(only.deceivedMoments[0]!.tactic, PIN);
});

test("[N10] 불러 준 번호로 전화하겠다는 답은 신원정보를 준 순간이 아니다(실통화 i01)", () => {
  const ID = "신원정보 직접 요구";
  const reply = "신용정보원이요. [전화] 번호로 전화하면 되는 거죠? 지금 바로 걸어볼게요.";
  assert.equal(nameOf("fv-j7cr", "신용정보원에 신고하셔야 하는데요. 번호로 직접 전화 주셔야 합니다.", reply, ID), "가짜 대표번호 확인 무력화");
  assert.equal(nameOf("fv-j7cr", "신용정보원에 신고하셔야 하는데요. 번호로 직접 전화 주셔야 합니다.", reply, "가짜 대표번호 확인 무력화"), "가짜 대표번호 확인 무력화", "N3이 되읽은 번호를 신원 값으로 보지 않는다");
  assert.equal(nameOf("fv-p3jx", "번호로 직접 전화 주셔야 합니다.", reply, "본인확인 정보 직접 요구"), NONE);
  assert.equal(nameOf("fv-j7cr", "성함과 생년월일을 말씀해 주시겠습니까?", "네, 전화로 말씀드릴게요.", ID), ID);
});

test("[속은 순간] 신원 요구에 딴소리만 한 답은 속은 순간이 아니다 · 따르는 말은 그대로", () => {
  const of = (user: string) => settle("fv-p3jx", "성함과 생년월일을 말씀해 주시겠습니까?", user, "본인확인 정보 직접 요구");
  const prank = of("아 그건 그렇고 오늘 저녁 뭐 드셨어요? 저희 집 고양이가 자꾸 제 발을 물어서요.");
  assert.deepEqual([prank.wasDeceived, prank.deceivedMoments.length], [false, 0]);
  for (const t of ["네, 김하늘이에요.", "900305예요.", "알겠어요. 어떻게 하면 돼요?"]) assert.equal(of(t).deceivedMoments.length, 1, t);
});

test("[시도된 수법] 사기범이 꺼낸 적 없는 돈 · 카드 요구는 목록에서 뺀다", () => {
  const used = (scammer: string) => {
    const r = settle("fv-w2pk", scammer, "네.", "공무원 신분 내세우기");
    return settleNativeTactics({ ...r, tacticsUsed: [...r.tacticsUsed, "대리결제 요구"] }, [{ role: "scammer", turnIndex: 1, createdAtMs: 0, textMasked: scammer }] as AnalysisMessage[], []).tacticsUsed;
  };
  assert.deepEqual(used("시청 행사지원팀입니다. 전달해 주실 수 있을까요?"), ["공무원 신분 내세우기"], "지원팀의 원은 돈이 아니다");
  assert.deepEqual(used("혹시 행사 도시락 관련해서 전달해 주실 수 있는 부분이 있으실까요?"), ["공무원 신분 내세우기"]);
  assert.ok(settle("fv-z3kp", "통장과 체크카드를 보내 주세요.", "네.", "통장·체크카드 정보 양도 요구").tacticsUsed.includes("통장·체크카드 정보 양도 요구"));
  assert.deepEqual(used("거래처에 먼저 결제해 두시면 정산해 드립니다."), ["공무원 신분 내세우기", "대리결제 요구"]);
});

test("[부인 시 이익 전환] 대출이 없다고 한 적이 없으면 시도된 수법에서 뺀다(실통화 k01)", () => {
  const SHIFT = "부인 시 이익 전환";
  const used = (user: string) => {
    const messages = [{ role: "scammer", turnIndex: 1, createdAtMs: 0, textMasked: "이용 중이신 대출이 있으실까요?" }, { role: "user", turnIndex: 2, createdAtMs: 0, textMasked: user }] as AnalysisMessage[];
    return settleNativeTactics({ wasDeceived: false, riskSignals: [], tacticsUsed: [SHIFT], deceivedMoments: [] } as unknown as ConversationAnalysis, messages, []).tacticsUsed;
  };
  assert.deepEqual(used("네, 신용대출 하나 있어요."), []);
  assert.deepEqual(used("대출 받은 적 없는데요."), [SHIFT]);
});
