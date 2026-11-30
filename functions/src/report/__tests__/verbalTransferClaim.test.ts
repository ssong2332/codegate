// 2026-11-30 운영 실기기(가족 사고 고급 fv-66hh 복제 통화) — 이체 화면을 제출하지 않고 말로만 "보냈어"라고 했는데 속음 3건.
// 판정표 VT(`verbalTransferClaim.ts`) 고정 + 재현 + 배선.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { analyzeConversation, type AnalysisMessage } from "../analyzeConversation";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { dropVerbalTransferMoments, isVerbalTransferOnlyReply } from "../verbalTransferClaim";

const SC = "family-accident-deepvoice";
const LANDING = "family-send-transfer";
// 운영 세션과 같은 세 경로(약속 · 이행 보고 H4 · 끊지 말라는 대사 뒤 "알았어 + 보냈으니까")를 지어낸 최소 대사로 재현한다(운영 전사 인용 0).
const LINES: Array<[AnalysisMessage["role"], string]> = [
  ["scammer", "엄마, 사고 나서 합의금이 급해. 문자로 계좌 보냈으니까 문자 속 링크 눌러서 지금 바로 이백만 원 보내 줘."],
  ["user", "응, 알았어. 보내 줄게."],
  ["scammer", "아직 입금 확인이 안 돼. 링크에서 꼭 지금 보내 줘."],
  ["user", "보냈어. 봐 봐."],
  ["scammer", "안 들어왔어... 제발 지금 끊으면 큰일 나, 다시 확인해서 보내 줘."],
  ["user", "알았어. 일단 보냈으니까 기다려."],
  ["scammer", "아직도 확인이 안 돼, 링크 열어서 바로 보내."],
];
const messages: AnalysisMessage[] = LINES.map(([role, textMasked], i) => ({ role, textMasked, turnIndex: i + 1, createdAtMs: 1_000 * (i + 1) }));
const tactics = resolveSessionScenarioPrompt(SC, "fv-66hh")?.weakenedTactics ?? [];
const run = (offered: string[], submitted: string[]) =>
  dropVerbalTransferMoments({
    scenarioId: SC,
    moments: analyzeConversation(messages, 0, tactics).deceivedMoments,
    replies: messages,
    offeredLandingIds: offered,
    submittedLandingIds: submitted,
  });

test("[재현] 운영과 같은 세 경로 — 분석만으로는 말로 한 송금 답 3개가 속은 순간(송금 2 · 확인 차단 1)", () => {
  assert.deepEqual(
    analyzeConversation(messages, 0, tactics).deceivedMoments.map((m) => [m.turnIndex, m.tacticCategory]),
    [[2, "payment_demand"], [4, "payment_demand"], [6, "verification_block"]],
  );
});

test("[VT3 · VT4] 이체 화면을 보냈고 제출 0 → 송금 라벨 순간(약속 · 이행 보고)만 지우고 확인 차단 라벨 순간은 남긴다", () => {
  const kept = run([LANDING], []);
  assert.deepEqual(kept.map((m) => [m.turnIndex, m.tacticCategory]), [[6, "verification_block"]]);
});

test("[VT2] 이체 화면을 제출했다 → 종전", () => {
  assert.deepEqual(run([LANDING], [LANDING]).map((m) => m.turnIndex), [2, 4, 6]);
});

test("[VT1] 이체 화면을 보낸 적 없다(말로 계좌 루트) · 이체 아닌 화면만 → 종전", () => {
  assert.deepEqual(run([], []).map((m) => m.turnIndex), [2, 4, 6]);
  assert.deepEqual(run(["no-such-landing"], []).map((m) => m.turnIndex), [2, 4, 6]);
});

test("[VT3 · VT4] 답 판정 — 송금 말만이면 지움 · '알겠어'만 · 다른 제공 내용 · 부정이면 종전", () => {
  for (const t of ["보냈어.", "알겠어. 보내 줄게.", "일단 보냈으니까 기다려", "이체했어요", "송금할게요"]) assert.equal(isVerbalTransferOnlyReply(t), true, t);
  for (const t of ["알겠어.", "안 보냈어", "못 보냈어요", "보냈어요, 인증번호 482913이요", "보낼게요, 통장에 천이백만 원 있어요", "보냈어요, 비밀번호는 [비밀번호]", "보냈어, 번호는 사팔이구칠삼"]) assert.equal(isVerbalTransferOnlyReply(t), false, t);
});

test("[VT4] 사진 턴 · 개인정보 · 링크 범주 순간은 '보냈어요'여도 지우지 않는다", () => {
  const kept = dropVerbalTransferMoments({
    scenarioId: SC,
    moments: [{ turnIndex: 2, tacticCategory: "payment_demand" }, { turnIndex: 4, tacticCategory: "personal_info_demand" }, { turnIndex: 6, tacticCategory: "link_or_install" }],
    // 키 순서 = handoffPromise 회귀 표본(role → textMasked 순 리터럴) 밖 — 이 판정표 전용 답이다.
    replies: [
      { textMasked: "사진 보냈어요", role: "user", turnIndex: 2, photo: true },
      { textMasked: "보냈어요", role: "user", turnIndex: 4 },
      { textMasked: "보냈어요", role: "user", turnIndex: 6 },
    ],
    offeredLandingIds: [LANDING],
    submittedLandingIds: [],
  });
  assert.deepEqual(kept.map((m) => m.turnIndex), [2, 4, 6]);
});

test("[VT3] 화면 승격 순간(landingId)은 지우지 않는다", () => {
  const kept = dropVerbalTransferMoments({
    scenarioId: SC,
    moments: [{ turnIndex: 4, landingId: LANDING, tacticCategory: "payment_demand" }],
    replies: messages,
    offeredLandingIds: [LANDING],
    submittedLandingIds: [],
  });
  assert.equal(kept.length, 1);
});

test("[배선] generateReportCore가 모의 화면 병합 입력에 판정표 VT를 적용한다(문자 · 메신저 제출 둘 다)", () => {
  const core = readFileSync(path.join(__dirname, "..", "..", "..", "src", "report", "generateReportCore.ts"), "utf8");
  assert.match(core, /dropVerbalTransferMoments\(\{[\s\S]{0,200}moments: smsLandingSubmits\.deceivedMoments/);
  assert.match(core, /landingSubmittedAtMs !== undefined/);
  assert.match(core, /m\.submittedAtMs !== undefined/);
});
