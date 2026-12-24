// 2026-12-24 AI 참가자 운영 2판(main 6cd8e437 · fv-h3vn) — 이체에 응한 말이 '본인확인 정보 직접 요구'로 표시됐다. 대사는 그 판 저장 전사 그대로.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation } from "../analyzeConversation";
import { promoteSmsLandingSubmits } from "../smsTimeline";
import { findFlowVariant } from "../../scenarios/flowVariants";
import { MOCK_SCREENS } from "../../scenarios/mockScreens";

const v = findFlowVariant("fv-h3vn")!;
const rows = (lines: ReadonlyArray<readonly ["scammer" | "user", string, number]>) =>
  lines.map(([role, textMasked, sec], turnIndex) => ({ role, textMasked, turnIndex, createdAtMs: sec * 1000 }));
const SCAMMER = "화면에 나오는 안내에 따라 마지막 단계까지 꼭 마무리해 주셔야 합니다.";
const REPLY = "이체하기 누르고 화면에 나오는 대로 따라 할게요.";

test("[AI2-2a] 이체에 응한 말은 송금 범주 라벨 — 화면 이체 제출 순간과 하나로 합쳐진다(중복 0)", () => {
  const messages = rows([["scammer", SCAMMER, 168], ["user", REPLY, 180]]);
  const [moment] = analyzeConversation(messages, 0, [...v.tactics]).deceivedMoments;
  assert.equal(moment!.tacticCategory, "payment_demand", moment!.tactic);

  const catalog = MOCK_SCREENS[v.scenarioId]!;
  const screen = catalog.find((c) => c.landingId === "asset-check-wallet")!;
  const merged = promoteSmsLandingSubmits(
    [{ smsId: "s", kind: "link", senderLabel: "l", body: "b", arrivedAtMs: 100_000, anchorScammerTurn: 1, fakeLandingId: screen.landingId, landingSubmittedAtMs: 173_000 }],
    [moment!],
    messages,
    0,
    catalog,
  );
  assert.deepEqual(merged.deceivedMoments.map((m) => m.landingId), ["asset-check-wallet"]);
});

test("[AI2-2b] 무엇에 응했는지 근거가 없으면 수법 이름을 붙이지 않는다(대표 라벨 폴백 없음) · 화면 제출 직후면 화면 순간에 합친다", () => {
  const messages = rows([["scammer", "지금 바로 신청해 주시겠어요?", 168], ["user", "네, 말씀하신 대로 바로 처리하겠습니다.", 180]]);
  const r = analyzeConversation(messages, 0, [...v.tactics]);
  assert.deepEqual(r.deceivedMoments.map((m) => [m.tactic, m.tacticCategory]), [["약화된 사기 수법", "other"]]);
  assert.deepEqual(r.tacticsUsed, []);
  const catalog = MOCK_SCREENS[v.scenarioId]!;
  const merged = promoteSmsLandingSubmits(
    [{ smsId: "s", kind: "link", senderLabel: "l", body: "b", arrivedAtMs: 100_000, anchorScammerTurn: 1, fakeLandingId: "asset-check-wallet", landingSubmittedAtMs: 173_000 }],
    r.deceivedMoments,
    messages,
    0,
    catalog,
  );
  assert.deepEqual(merged.deceivedMoments.map((m) => m.landingId), ["asset-check-wallet"]);
});
