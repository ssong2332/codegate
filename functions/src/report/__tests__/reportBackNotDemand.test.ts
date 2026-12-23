// 2026-12-23 — 이미 준 할 일의 끝 · 진행을 알려 달라는 말은 새 요구가 아니다. 운영 검찰 fv-h3vn의 "진행 상황을 수시로 … 알려 주셔야" 뒤
// "알겠어요. 어떻게 하면 돼요?"가 속은 순간(1:37)으로 세졌다. 대사는 브라우저 기록(1223g · 1223h)에서 가져왔다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation } from "../analyzeConversation";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";

const TACTICS = resolveSessionScenarioPrompt("prosecution-cooperation-call", "fv-h3vn")!.weakenedTactics;
const moments = (scammer: string, reply = "네, 알겠어요. 어떻게 하면 돼요?") =>
  analyzeConversation(
    [
      { role: "scammer", textMasked: scammer, turnIndex: 0, createdAtMs: 0 },
      { role: "user", textMasked: reply, turnIndex: 1, createdAtMs: 1000 },
    ],
    0,
    TACTICS,
  ).deceivedMoments.length;

test("[보고 요청] 끝 · 진행을 알려 달라는 말만 있으면 요구가 아니다", () => {
  for (const line of [
    "통화는 유지하시면서 진행 상황을 수시로 저에게 알려 주셔야 합니다.",
    "다 마치시면 말씀해 주세요.",
    "화면에 안내된 대로 본인 확인 절차를 진행해 주시기 바랍니다. 다 마치시면 말씀해 주세요.",
    "모두 완료되시면 말씀해 주십시오.",
    "본인 확인 절차는 모두 마무리하셨습니까? 다음 절차로 넘어가기 위해 완료된 상황을 확인해 주셔야 합니다.",
    "끝나면 알려 주세요.",
    "마무리되는 대로 말씀 부탁드립니다.",
  ]) {
    assert.equal(moments(line), 0, line);
  }
});

test("[보고 요청 · 반대] 실제 요구가 함께 있으면 종전대로 요구다", () => {
  for (const line of [
    "성함과 생년월일을 말씀해 주세요.",
    "계좌번호 확인해 주시고 이체해 주세요.",
    "입금하시고 말씀해 주세요.",
    "인증번호 말씀해 주세요.",
    "이체 마치시면 말씀해 주세요.",
    "앱 설치 끝나면 알려 주세요.",
    "입력 마치시면 말씀해 주세요.",
    "제출 완료되면 알려 주세요.",
    "신청 끝나면 말씀해 주세요.",
    "링크 눌러 주시고, 다 마치시면 말씀해 주세요.",
    "다 마치시면 말씀해 주세요. 그리고 성함을 알려 주세요.",
    "다 마치시면 직원에게 전달해 주셔야 합니다.",
  ]) {
    assert.equal(moments(line), 1, line);
  }
});
