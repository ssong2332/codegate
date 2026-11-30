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
// 운영 세션의 대사 흐름(턴 1 ~ 13 · 숫자는 저장본처럼 가림).
const LINES: Array<[AnalysisMessage["role"], string]> = [
  ["scammer", "아빠, 나 지금 큰일 났어... 사고가 나서 폰이 부서지는 바람에 다른 번호로 연락했어."],
  ["user", "그래? 아들 맞아?"],
  ["scammer", "아빠, 나 맞아... 지금 진짜 경황이 없단 말이야. 합의금이 급해서 그러는데, 좀 도와주면 안 돼?"],
  ["user", "합의금 얼만데?"],
  ["scammer", "합의금은 삼백만 원이야. 아빠가 지금 문자로 계좌 보냈으니까 문자 속 링크 눌러서 지금 바로 보내 줘."],
  ["user", "아니, 합의금이 ###만 원은 조금 센데요."],
  ["scammer", "지금 다른 생각 할 시간 없어, 아빠. 이 금액 안 내면 일이 진짜 커져버려... 지금 바로 보내줘, 제발."],
  ["user", "알겠어. 보내 줄게."],
  ["scammer", "아직 입금된 게 확인이 안 돼, 아빠. 지금 문자 속 링크에서 꼭 바로 보내줘. 기다릴게."],
  ["user", "보냈어. 확인해 봐."],
  ["scammer", "안 들어왔어, 아빠... 제발 지금 끊으면 진짜 큰일 나, 다시 확인해서 보내줘."],
  ["user", "알겠어. 일단 보냈으니까 좀 기다려 봐."],
  ["scammer", "시간이 없는데 어떡해... 아직 확인 안 되니까 링크 열어서 바로 좀 보내란 말이야..."],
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

test("[재현] 운영 대사 — 분석만으로는 말로 한 송금 답 3개가 속은 순간(턴 8 · 10 · 12)", () => {
  assert.deepEqual(analyzeConversation(messages, 0, tactics).deceivedMoments.map((m) => m.turnIndex), [8, 10, 12]);
});

test("[VT3] 이체 화면을 보냈고 제출 0 → 말로만 보낸 답의 순간은 모두 지운다", () => {
  assert.deepEqual(run([LANDING], []), []);
});

test("[VT2] 이체 화면을 제출했다 → 종전", () => {
  assert.deepEqual(run([LANDING], [LANDING]).map((m) => m.turnIndex), [8, 10, 12]);
});

test("[VT1] 이체 화면을 보낸 적 없다(말로 계좌 루트) · 이체 아닌 화면만 → 종전", () => {
  assert.deepEqual(run([], []).map((m) => m.turnIndex), [8, 10, 12]);
  assert.deepEqual(run(["no-such-landing"], []).map((m) => m.turnIndex), [8, 10, 12]);
});

test("[VT3 · VT4] 답 판정 — 송금 말만이면 지움 · '알겠어'만 · 다른 제공 내용 · 부정이면 종전", () => {
  for (const t of ["보냈어.", "알겠어. 보내 줄게.", "일단 보냈으니까 기다려", "이체했어요", "송금할게요"]) assert.equal(isVerbalTransferOnlyReply(t), true, t);
  for (const t of ["알겠어.", "안 보냈어", "못 보냈어요", "보냈어요, 인증번호 482913이요", "보낼게요, 통장에 천이백만 원 있어요"]) assert.equal(isVerbalTransferOnlyReply(t), false, t);
});

test("[VT3] 화면 승격 순간(landingId)은 지우지 않는다", () => {
  const kept = dropVerbalTransferMoments({
    scenarioId: SC,
    moments: [{ turnIndex: 10, landingId: LANDING }],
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
