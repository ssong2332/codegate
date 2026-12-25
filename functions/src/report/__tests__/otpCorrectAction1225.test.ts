// 2026-12-25 운영 실통화(카드사 사칭 중급) — 인증번호를 불러 달라는 말에 네 번 응했는데 대처 문장이 넷 모두 "전화를 끊고 … 다시 연락해"였다.
// 수법 이름은 '카드정보 직접 요구' · 이름 없음이라 이름만 보고는 고를 수 없다 → 짝 대사가 인증번호를 묻는지 본다(판정 · 이름 · 순간 수 무변경).
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, OTP_CORRECT_ACTION, pickCorrectAction, type AnalysisMessage } from "../analyzeConversation";
import { SCENARIO_PROMPTS } from "../../scenarios";

const GENERIC = "전화를 끊고 알고 있는 번호로 직접 다시 연락해 사실을 확인하세요.";
const talk = (lines: [AnalysisMessage["role"], string][], channel?: "messenger"): AnalysisMessage[] =>
  lines.map(([role, textMasked], i) => ({ role, textMasked, turnIndex: i, createdAtMs: i * 10_000, ...(channel ? { channel } : {}) }));
const CARD = [...SCENARIO_PROMPTS["card-company-impersonation"]!.weakenedTactics];

const LIVE: [AnalysisMessage["role"], string][] = [
  ["scammer", "결제하신 적이 없으시다면 더욱 위험한 상황입니다. 저희 쪽 번호로 인증번호 문자가 하나 발송되었으니, 확인 후 바로 불러주시겠어요?"],
  ["user", "네. 번호가요. 0"],
  ["scammer", "네, 잠시만요. 확인해 보겠습니다."],
  ["scammer", "죄송하지만 잘 안 들렸는데, 다시 한 자리씩 천천히 불러주실 수 있나요?"],
  ["user", "네네, 알겠어요."],
  ["scammer", "네, 바로 불러주시면 감사하겠습니다."],
  ["user", "근데 요 카드사에서 왜 이런 걸 전화로 물어보세요?"],
  ["scammer", "지금 결제가 진행 중이라 공식 앱을 통한 본인 확인이 필요합니다. 그렇지 않으면 결제가 그대로 승인될 수 있으니 얼른 불러주세요."],
  ["user", "네네, 알겠어요."],
  ["scammer", "결제를 막기 위해 지금 바로 문자 받으신 인증번호를 확인해서 불러주세요."],
  ["user", "네네, 알겠어요."],
  ["scammer", "저희 쪽으로 인증번호를 바로 불러주셔야 결제 취소 처리가 가능하니까요, 확인하고 바로 말씀해 주세요."],
  ["user", "네네, 알겠어요."],
  ["scammer", "지금 인증번호 확인이 안 되면 결제가 그대로 승인되어서 고객님께 큰 피해가 발생할 수 있으니, 빠르게 말씀해 주세요."],
  ["user", "네네, 알겠어요."],
];

test("실통화 네 순간 — 인증번호를 물은 자리에서는 인증번호 대처 문장이 나온다", () => {
  const moments = analyzeConversation(talk(LIVE), 0, CARD).deceivedMoments;
  assert.deepEqual(moments.filter((m) => m.turnIndex >= 8).map((m) => m.turnIndex), [8, 10, 12, 14], "운영 리포트와 같은 네 순간");
  for (const m of moments) assert.equal(m.correctAction, OTP_CORRECT_ACTION.voice, `${m.turnIndex} ${m.tactic}`);
});

// 같은 날 저녁 운영 실통화 — 요구가 두 문장으로 나뉘어 위 규칙이 놓쳤다.
const SPLIT = "네, 김영희 고객님. 본인 확인을 위해 지금 인증번호 문자를 보내드렸습니다. 받으시면 바로 말씀해 주세요. 저희 쪽 공식 번호로 문자 나갔으니 확인해 보시고 번호 불러주시면 됩니다.";
const last = (lines: [AnalysisMessage["role"], string][], otpCodes: string[] = []) => {
  const moment = analyzeConversation(talk(lines), 0, CARD, otpCodes).deceivedMoments.at(-1);
  assert.equal(moment?.turnIndex, lines.length - 1, JSON.stringify(lines));
  return moment!.correctAction;
};

test("[OA0] 이 세션의 인증번호를 불렀으면 어떻게 물었든 인증번호 대처 문장", () => {
  assert.equal(last([["scammer", SPLIT], ["user", "2812312"]], ["281231"]), OTP_CORRECT_ACTION.voice, "전사 그대로 — 말끝 '이'가 2로 붙음");
  assert.equal(last([["scammer", "방금 인증번호 문자를 보내 드렸습니다. 확인되시면 말씀해 주세요."], ["user", "281231이요"]], ["281231"]), OTP_CORRECT_ACTION.voice);
});

test("[OA1b] 인증번호를 꺼낸 뒤 다른 문장에서 불러 달라고 해도 인증번호 대처 문장", () => {
  assert.equal(last([["scammer", SPLIT], ["user", "네, 불러 드릴게요."]]), OTP_CORRECT_ACTION.voice);
  assert.equal(last([["scammer", "방금 문자로 인증번호 갔죠? 화면에 뜬 여섯 자리 그대로 불러 주세요."], ["user", "네, 불러 드릴게요."]]), OTP_CORRECT_ACTION.voice);
});

test("메신저 순간에는 통화 문구가 없다", () => {
  const moments = analyzeConversation(talk(LIVE.slice(9, 11), "messenger"), 0, CARD).deceivedMoments;
  assert.equal(moments.length, 1);
  assert.equal(moments[0]!.correctAction, OTP_CORRECT_ACTION.messenger);
  assert.ok(!/전화|불러/.test(OTP_CORRECT_ACTION.messenger));
});

test("인증번호를 묻지 않은 자리는 종전 문장 그대로", () => {
  const cases: [AnalysisMessage["role"], string][][] = [
    // 앞에서 인증번호를 물었어도 이번 대사가 다른 것을 부르라고 하면 그 대사 기준.
    [...LIVE.slice(0, 2), ["scammer", "그럼 카드 번호를 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    // 인증번호를 부른 뒤 카드 뒷면 숫자 · 유효기간을 물은 자리.
    [LIVE[0]!, ["user", "네. 공이이육이삼이요."], ["scammer", "네, 확인됐습니다. 카드 뒷면 세 자리도 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    [LIVE[0]!, ["user", "네. 공이이육이삼이요."], ["scammer", "이어서 유효기간도 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    // 인증번호 요구가 한참 앞이면 "불러 주세요"만으로 인증번호라고 보지 않는다.
    [LIVE[0]!, ...Array.from({ length: 6 }, (): [AnalysisMessage["role"], string][] => [["scammer", "네, 잠시만 기다려 주세요."], ["user", "네."]]).flat(), ["scammer", "그럼 이제 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    [["scammer", "인증번호는 절대 다른 사람에게 알려주지 마시고, 카드 뒷면 숫자를 말씀해 주세요."], ["user", "네, 알겠어요."]],
    [["scammer", "성함을 천천히 불러 주세요."], ["user", "네, 알겠어요."]],
    [["scammer", "인증번호 확인됐습니다. 이제 카드 번호를 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    [["scammer", "인증번호 확인됐습니다. 카드 앞면 숫자도 불러 주세요."], ["user", "네, 불러 드릴게요."]],
    [["scammer", "인증번호 확인됐습니다. 이제 카드에 적힌 열여섯 자리 불러 주세요."], ["user", "네, 불러 드릴게요."]],
  ];
  for (const lines of cases) {
    const last = analyzeConversation(talk(lines), 0, CARD).deceivedMoments.at(-1);
    assert.equal(last?.turnIndex, lines.length - 1, `마지막 답이 속은 순간이어야 견줄 수 있다: ${JSON.stringify(lines.slice(-2))}`);
    assert.notEqual(last!.correctAction, OTP_CORRECT_ACTION.voice, JSON.stringify(lines.at(-2)));
  }
});

test("수법 이름이 이미 다른 문장을 고르면 그 문장이 이긴다 · '인증번호 요구'만 새 문장으로 옮긴다", () => {
  assert.equal(pickCorrectAction("인증번호 요구"), OTP_CORRECT_ACTION.voice);
  assert.equal(pickCorrectAction("인증번호 요구", "messenger"), OTP_CORRECT_ACTION.messenger);
  assert.match(pickCorrectAction("전화 끊음 저지"), /^상대가 확인 전화를/);
  assert.equal(pickCorrectAction("카드정보 직접 요구"), GENERIC);
});
