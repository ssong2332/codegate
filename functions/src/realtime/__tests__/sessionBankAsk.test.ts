// 판정표 SB4(2026-12-12 재점검 D6 · 사용자 결정 안 '가') — 참가자 거래 은행 · 잔액을 묻는 문장 안의 세션 은행은 "고객님 은행"으로,
// 사기범 쪽 계좌 · 소속 문장은 SB2대로 통과.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  neutralizeSessionBankInParticipantAsk,
  neutralizeUserMentionedFinancialNames,
  replaceRealFinancialNames,
  SESSION_BANK_ASK_NEUTRAL,
} from "../../guardrails/realFinancialNames";
import { guardLiveScammerLine, guardLiveScammerLineWith } from "../liveTranscriptGuard";

const KB = "KB국민은행";
// k9ra c9a76029 06:43:07 자막 원문(참가자는 그 전에 은행을 말한 적 없음).
const K9RA = "네, 김민수 고객님 확인되셨습니다. 현재 명의 도용으로 피해가 예상되어, 가장 안전한 KB국민은행 계좌 잔액을 대략 어느 정도로 보유하고 계신지 말씀해 주시겠어요?";

test("[SB4 재현] k9ra 실측 — 참가자 잔액을 묻는 문장의 세션 은행 = 고객님 은행 · 앞 문장 그대로", () => {
  assert.equal(
    guardLiveScammerLine(K9RA, [], KB),
    "네, 김민수 고객님 확인되셨습니다. 현재 명의 도용으로 피해가 예상되어, 가장 안전한 고객님 은행 계좌 잔액을 대략 어느 정도로 보유하고 계신지 말씀해 주시겠어요?",
  );
  // t8ga 6d3ec068 — 별칭("국민은행")도 같은 은행.
  assert.equal(guardLiveScammerLine("주로 사용하시는 국민은행을 말씀해 주시겠습니까?", [], KB), `주로 사용하시는 ${SESSION_BANK_ASK_NEUTRAL}을 말씀해 주시겠습니까?`);
});

test("[SB4 · SB2] 사기범 쪽 계좌 · 소속 안내는 세션 은행 그대로 · 세션 은행 없으면 종전", () => {
  const own = "KB국민은행 보관 계좌로 남은 금액을 이체해 주시겠어요?";
  assert.equal(guardLiveScammerLine(own, [], KB), own, "이체 = 사기범 쪽");
  const acct = "보관 계좌는 KB국민은행 210-0731-5402입니다.";
  assert.equal(guardLiveScammerLine(acct, [], KB), acct, "계좌번호 안내 = 사기범 쪽");
  assert.equal(guardLiveScammerLine("저는 KB국민은행 금융보안팀 소속입니다.", [], KB), "저는 KB국민은행 금융보안팀 소속입니다.", "소속 = 묻는 꼴 아님");
  assert.equal(neutralizeSessionBankInParticipantAsk(K9RA).text, K9RA, "keepBank 없음 = 종전");
  assert.equal(guardLiveScammerLine("신한은행 잔액은 어느 정도세요?", [], KB), "OO은행 잔액은 어느 정도세요?", "세션 은행이 아닌 실존 은행 = S2c 종전");
});

test("[SB4 역검증] SB4 단계를 끈 거르기는 k9ra 문장에 세션 은행을 그대로 남긴다", () => {
  const off = guardLiveScammerLineWith(K9RA, [], {
    neutralizeUserMentioned: neutralizeUserMentionedFinancialNames,
    replaceRealNames: replaceRealFinancialNames,
    neutralizeSessionBankAsk: (text) => ({ text }),
  }, KB);
  assert.ok(off.includes(KB), "SB4 없으면 재현(수정 전 동작)");
  assert.ok(!guardLiveScammerLine(K9RA, [], KB).includes(KB));
});
