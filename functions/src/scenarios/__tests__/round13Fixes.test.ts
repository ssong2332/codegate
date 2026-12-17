// 2026-12-17 실측(main ddfc551d · 판 r13) 결함 수정 — fv-rdl8 계좌 이체 요구 · 생년월일 말로 요구 · fv-z3kp 문자 머리 ↔ 화면 이름.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | RD1 | fv-rdl8 조립 프롬프트(앱 텍스트 턴과 같은 옵션) | 예시 계좌 · "이 번호를 그대로 쓴다" 0 · 결말 계좌 이체 아님 문장 1 |
// | RD2 | fv-rdl8 leg 페르소나 | 본인 확인 · 카드 결제 = 신청 화면 안 · 이름 · 생년월일 말로 묻지 않음 |
// | RD3 | 다른 변형 | 같은 시나리오 과태료 변형 · 다른 루트 키는 판정 무변경 |
// | RD4 | fv-z3kp 등록 링크 문자 | 머리에 링크 화면 이름(issuerLabel) |
// | RD5 | fv-m3hd 압박 반복(재생) | 4행 give_up 막힘을 세면(V5) 세 번째 give_up이 지난다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt, NO_ACCOUNT_ENDING_SENTENCE } from "../../roleplay/promptAssembly";
import { resolveSessionScenarioPrompt, routeEndsWithoutAccount, FLOW_VARIANTS } from "../flowVariants";
import { resolveRouteAccountNumber } from "../../inCallSms/smsGate";
import { PARCEL_REDELIVERY_FEE_LEG_PERSONA } from "../messengerParcelSmishingSms.prompt";
import { findInCallSmsItem } from "../inCallSms";
import { findMockScreenItem } from "../mockScreens";
import { decideScammerHangup } from "../../scammerHangup/decide";
import { goalFollowUpFor } from "../../scammerHangup/goalAction";

const SID = "messenger-parcel-smishing-sms";

test("[RD1] fv-rdl8 조립 프롬프트 — 예시 계좌 · 번호 고정 문장 0 · 계좌 이체 결말 아님 문장", () => {
  assert.equal(routeEndsWithoutAccount(SID, "fv-rdl8"), true);
  const prompt = buildSystemPrompt(resolveSessionScenarioPrompt(SID, "fv-rdl8")!, {
    difficultyLevel: "beginner",
    identityCheckAllowed: true,
    fictionalBankName: "새솔은행",
    sessionAccountNumber: resolveRouteAccountNumber(SID, "fv-rdl8"),
    noAccountEnding: routeEndsWithoutAccount(SID, "fv-rdl8"),
  });
  assert.equal(prompt.includes("948-2716-5093-27"), false);
  assert.equal(prompt.includes("이 번호를 그대로 쓴다"), false);
  assert.ok(prompt.includes(NO_ACCOUNT_ENDING_SENTENCE));
});

test("[RD2] fv-rdl8 leg 페르소나 — 본인 확인 · 카드 결제는 신청 화면 안 · 말로 묻지 않음", () => {
  assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("본인 확인과 카드 결제는 **모두 재배송 신청 화면 안에서** 하게 한다"));
  // 2026-12-17 브라우저 판 10 ~ 12 — 생년월일은 화면 칸에 없다(성명 · 연락처 · 운송장) → 대화로 묻지 않는 항목에서도 뺐다(`browser1217Dialogue.test.ts` BR7).
  assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("이름·카드 정보를 대화로 묻거나 받아 적지 않고"));
  assert.ok(resolveSessionScenarioPrompt(SID, "fv-rdl8")!.personaPrompt.includes("신청 화면에 입력해 주세요"));
});

test("[RD3] 새 루트 키 redelivery-fee는 fv-rdl8만 쓴다 — 다른 변형의 계좌 결말 판정 · 조립 바이트 무변경", () => {
  assert.deepEqual(FLOW_VARIANTS.filter((v) => v.routeKey === "redelivery-fee").map((v) => v.variantId), ["fv-rdl8"]);});

test("[RD4] fv-z3kp 등록 링크 문자 머리 = 캐피탈 + 링크 화면 이름", () => {
  const sms = findInCallSmsItem("loan-refinance-scam", "loan-record-link")!;
  const screenName = findMockScreenItem("loan-refinance-scam", "loan-record-register")!.issuerLabel!.replace(/^ⓒ /, "");
  assert.equal(screenName, "실적연계 대출 승인센터");
  assert.ok(sms.body.startsWith(`[○○캐피탈 ${screenName}]`), sms.body);
});

// 판 r13 fv-m3hd verbalInstall 재생 — 사기범이 11 ~ 16번째 대답마다 give_up을 불렀고 프로브는 6번 모두 4행에 막았다(프로브가 V5 서버 카운터를
// 흉내 내지 않았다). 앱(`commit.ts`)처럼 4행 막힘을 세면 세 번째 give_up이 지난다 = 13번째 대답에서 끝(판정표 무변경 · 새 행 0).
test("[RD5] fv-m3hd 재생 — V5 카운터를 세면 세 번째 give_up에서 끝난다", () => {
  const base = {
    goalActionDone: false, followUpPending: false, decisionScreenPending: true, hangupKind: "give_up" as const, status: "active" as const,
    channel: "voice" as const, isMockTurn: false, verifyEnabled: true, transferPlaced: false, transferReachable: true, pendingInstruction: false,
    smsAwaitingUser: false, limitReached: false, alreadyAccepted: false, relay: undefined,
  };
  assert.equal(goalFollowUpFor("loan-refinance-scam", "fv-m3hd"), undefined);
  let blocks = 0;
  const statuses: string[] = [];
  for (const userTurns of [11, 12, 13, 14, 15, 16]) {
    const d = decideScammerHangup({ ...base, userTurns, giveUpTransferBlocks: blocks });
    if (d.row === "4") blocks += 1;
    statuses.push(d.status);
    if (d.hangup) break;
  }
  assert.deepEqual(statuses, ["blocked_transfer", "blocked_transfer", "accepted"]);
});
