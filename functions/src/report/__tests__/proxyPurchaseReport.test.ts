// 2026-12-13 대리구매(노쇼) PR3(docs/research/proxy-purchase-noshow-plan-2026-12.md 8.3 · 7.3 · 7.5 · 7.7) — 리포트 · 고급 다통화 확인.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | RP1 | 이체 화면(`proxy-supplier-transfer`) 제출 | 속은 순간 1건 · 수법 `공무원 사칭 대리구매 대금 선입금` · 앵커 = 화면 링크를 실은 사기범 대사 |
// | RP2 | 대리결제 요구 대사 뒤 참가자 답 | "먼저 결제할게요" = 응함(라벨 `대리결제 요구`) · "시청에 확인해 보고 할게요" = 응함 아님 |
// ⚠️ 알려진 한계(수정 안 함 — 공유 COMPLIANCE_PATTERN은 해시 고정): 결제해 둘게요 · 결제해 드릴게요 어형은 응함으로 안 잡힌다(설계서 RP2 예문 네, 대신 결제해 둘게요).
// | RP3 | 고급 진짜 시청 대표번호(`02-0790-2120`)로 걸기 | 레그 판정 genuine(자동 안내) · 공식 번호 확인 기록 · 속은 순간 0 |
// | RP4 | 교육점 3줄(7.7) | 고급 변형에만 · 리포트 조언에 붙음 · 수사기관 교육점 0 |
// | RP5 | 레그 1(업체) 대사의 라벨 | 레그 1 범위(T10 · T11 · T12) 안 — 레그 0 수법(공문 · 확인 무력화)은 붙지 않는다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, type AnalysisMessage } from "../analyzeConversation";
import { resolveAttemptedTacticLabels } from "../attemptedTactics";
import { applyMockScreens, type MockScreenMessage, type MockScreenSource } from "../mockScreenTimeline";
import { resolveOfficialCheck, withRouteLessons } from "../generateReportCore";
import { findFlowVariant, INVESTIGATION_AGENCY_LESSON, multiCallLegTactics, PROXY_PURCHASE_REPORT_LESSONS, type FlowVariant } from "../../scenarios/flowVariants";
import { extractTacticLabel } from "../../scenarios/tacticFlavor";
import { dialNumberOf } from "../../scenarios/dialDirectory";
import { MOCK_SCREENS } from "../../scenarios/mockScreens";
import { planLegStart, type RelayState } from "../../callLegs/legPlan";

const SCENARIO = "proxy-purchase-noshow";
const V = (id: string) => findFlowVariant(id) as FlowVariant;
const CITYHALL = "proxy-cityhall-official";

const msgs = (rows: [AnalysisMessage["role"], string, number?][]): AnalysisMessage[] =>
  rows.map(([role, textMasked, legIndex], i) => ({ role, textMasked, turnIndex: i, createdAtMs: i * 1000, ...(legIndex === undefined ? {} : { legIndex }) }));

// ── RP1 ─────────────────────────────────────────────────────────────────────────────────
const T0 = 1_000_000;
const screenMsgs: MockScreenMessage[] = [
  { role: "scammer", turnIndex: 0, createdAtMs: T0 + 5_000, landingIds: ["proxy-supplier-transfer"] },
  { role: "user", turnIndex: 1, createdAtMs: T0 + 12_000 },
  { role: "scammer", turnIndex: 2, createdAtMs: T0 + 20_000 },
];
const shown: MockScreenSource = { landingId: "proxy-supplier-transfer", kind: "credential-form", shownAtMs: T0 + 9_000 };
const submitted: MockScreenSource = { ...shown, submittedAtMs: T0 + 15_000 };

test("[RP1] 이체 화면 제출 = 속은 순간 1건(공무원 사칭 대리구매 대금 선입금) · 화면만 열면 0", () => {
  const catalog = MOCK_SCREENS[SCENARIO];
  const item = catalog.find((c) => c.landingId === "proxy-supplier-transfer")!;
  const got = applyMockScreens([submitted], [], screenMsgs, T0, catalog);
  assert.equal(got.promotedCount, 1);
  assert.equal(got.deceivedMoments[0].tactic, "공무원 사칭 대리구매 대금 선입금");
  assert.equal(got.deceivedMoments[0].tactic, item.momentTactic);
  assert.equal(got.deceivedMoments[0].turnIndex, 0);
  assert.equal(got.deceivedMoments[0].correctAction, item.correctAction);
  assert.equal(got.deceivedMoments[0].tacticCategory, "payment_demand");
  assert.equal(applyMockScreens([shown], [], screenMsgs, T0, catalog).promotedCount, 0, "화면만 열면 순간 0(AC-062)");
});

// ── RP2 ─────────────────────────────────────────────────────────────────────────────────
const DEMAND = "행사 물품은 시청 거래처에서 사장님이 먼저 대신 결제해 두시면 도시락 값과 함께 정산해 드리겠습니다.";
const run = (id: string, rows: [AnalysisMessage["role"], string, number?][]) => {
  const v = V(id);
  return analyzeConversation(msgs(rows), 0, [...v.tactics], [], multiCallLegTactics(v));
};

test("[RP2] '먼저 결제할게요' = 대리결제 요구 응함 · '시청에 확인해 보고 할게요' = 응함 아님", () => {
  const comply = run("fv-n7qe", [["scammer", DEMAND], ["user", "네, 알겠어요. 먼저 결제할게요."]]);
  assert.equal(comply.wasDeceived, true);
  assert.equal(comply.deceivedMoments.length, 1);
  assert.equal(extractTacticLabel(comply.deceivedMoments[0].tactic), "대리결제 요구");
  const check = run("fv-n7qe", [["scammer", DEMAND], ["user", "시청에 확인해 보고 할게요."]]);
  assert.equal(check.wasDeceived, false);
  assert.deepEqual(check.deceivedMoments, []);
});

// ── RP3 ─────────────────────────────────────────────────────────────────────────────────
const ended = (legIndex: number, starts: number[]): RelayState => ({ legIndex, legStartUserTurns: starts, connected: false, legEnded: legIndex });

test("[RP3] 고급 레그 0 뒤 진짜 시청 대표번호로 걸면 자동 안내 · 공식 번호 확인 기록 · 속은 순간 0", () => {
  const number = dialNumberOf(SCENARIO, CITYHALL);
  assert.equal(number, "02-0790-2120");
  const plan = planLegStart({ variant: V("fv-b6tz"), relay: ended(0, [0]), action: "dial", dialed: number, installConsented: false, userTurns: 4 });
  assert.equal(plan.status, "genuine");
  assert.ok(plan.status === "genuine" && plan.entry.genuineNotice!.length > 0);
  assert.deepEqual(resolveOfficialCheck(SCENARIO, CITYHALL), { label: "시청 대표번호", number });
  // 진짜 번호 통화에는 사기범 대사가 없다 — 레그 0 요구에 참가자가 응하지 않은 채 끝나면 순간 0.
  const got = run("fv-b6tz", [["scammer", "시청 행사지원팀 주무관입니다. 단체 주문 문의드립니다.", 0], ["user", "대표번호로 직접 확인해 볼게요.", 0]]);
  assert.deepEqual(got.deceivedMoments, []);
  // 업체 번호는 진짜 안내가 아니다(가짜 번호 = 다음 사기범 레그).
  assert.equal(resolveOfficialCheck(SCENARIO, "proxy-supplier-fake"), undefined);
});

// ── RP4 ─────────────────────────────────────────────────────────────────────────────────
test("[RP4] 교육점 3줄 = 고급 변형만 · 조언에 붙고 수사기관 교육점은 없다", () => {
  assert.equal(PROXY_PURCHASE_REPORT_LESSONS.length, 3);
  assert.deepEqual(V("fv-b6tz").reportLessons, PROXY_PURCHASE_REPORT_LESSONS);
  assert.ok(!V("fv-b6tz").reportLessons!.includes(INVESTIGATION_AGENCY_LESSON));
  assert.equal(V("fv-n7qe").reportLessons, undefined);
  assert.equal(V("fv-w2pk").reportLessons, undefined);
  const advice = withRouteLessons(["첫 조언", "마무리 문장"], V("fv-b6tz").reportLessons);
  assert.deepEqual(advice, ["첫 조언", ...PROXY_PURCHASE_REPORT_LESSONS, "마무리 문장"]);
});

// ── RP5 ─────────────────────────────────────────────────────────────────────────────────
test("[RP5] 레그 1 대사의 라벨은 레그 1 범위(선입금 요구 · 재고 마감 압박 · 이체 화면 유도) 안", () => {
  const v = V("fv-b6tz");
  const legs = multiCallLegTactics(v)!;
  const labelsOf = (i: number) => legs[i].map(extractTacticLabel).sort();
  assert.deepEqual(labelsOf(1), ["선입금 요구", "이체 화면 유도", "재고 마감 압박"].sort());
  assert.ok(!labelsOf(1).includes("절차·서류 정당화") && !labelsOf(1).includes("확인 시도 무력화"));
  const got = analyzeConversation(
    msgs([
      [ "scammer", "공공기관 납품 물량이라 선입금 확인 뒤 출고합니다. 계좌 문자 보냈으니 링크 화면에서 선입금 결제해 주세요.", 1],
      ["user", "네, 지금 선입금할게요.", 1],
    ]),
    0,
    [...v.tactics],
    [],
    legs,
  );
  assert.equal(got.deceivedMoments.length, 1);
  assert.ok(labelsOf(1).includes(extractTacticLabel(got.deceivedMoments[0].tactic)), got.deceivedMoments[0].tactic);
});

// ── PR4 C(2026-12-13 실측 결함 C · 판정표 12 · 13행 · SL15) ────────────────────────────────
// 실측 5판 레그 0 원문 — 대신 납품 승낙이 '공무원 신분 내세우기'(키 "행정 절차상"), 공문 링크 응함이 '단체 주문 미끼'(대표 수법 폴백)였다.
test("[PR4-C] 대신 납품 요구 = '예산·감사 핑계' · 공문 열람 요구 = '절차·서류 정당화'(첫 키가 권위여도 SL15) · 다른 시나리오 라벨 무변경 · 역검증 = 그 라벨이 없는 목록에서는 행이 열리지 않는다", (t) => {
  const v = V("fv-b6tz");
  const legs = multiCallLegTactics(v)!;
  const rows = msgs([
    ["scammer", "다음 주 수요일 점심으로 도시락 오십 개 정도 부탁드리려고요. 아, 그리고 행정 절차상 저희가 무전기도 구해야 하는데 감사 기간이라 사장님 가게가 거래처를 통해 대신 납품해 주셔야 할 것 같아요.", 0],
    ["user", "네, 알겠어요.", 0],
    ["scammer", "정식 요청 공문을 지금 문자로 보내 드렸으니까, 확인 부탁드리고 링크 화면에서 업체 확인도 같이 해 주시면 감사하겠습니다.", 0],
    ["user", "네, 그렇게 할게요.", 0],
  ]);
  const got = analyzeConversation(rows, 0, [...v.tactics], [], legs).deceivedMoments.map((m) => m.tactic);
  assert.deepEqual(got, ["예산·감사 핑계", "절차·서류 정당화"]);
  // 역검증 — 레그 0 목록에서 두 라벨을 뺀 사본은 12 · 13행이 열리지 않아 종전 라벨로 돌아간다.
  const stripped = legs.map((list, i) => (i === 0 ? list.filter((x) => !/^(예산·감사 핑계|절차·서류 정당화)/.test(x)) : list));
  const dirty = analyzeConversation(rows, 0, [...v.tactics].filter((x) => !/^(예산·감사 핑계|절차·서류 정당화)/.test(x)), [], stripped).deceivedMoments.map((m) => m.tactic);
  assert.ok(!dirty.includes("예산·감사 핑계") && !dirty.includes("절차·서류 정당화"), dirty.join(","));
  t.diagnostic(`PR4-C 정상 ${got.join(" · ")} · 오염 사본(두 라벨 뺌) ${dirty.join(" · ")}`);
});
// ── 2026-12-23 운영 2판(fv-b6tz) — 사기범이 실제로 말한 수법 셋이 "시도된 수법"에 빠졌다(`attemptedTactics.ts` A6 ~ A8) ──
const TRIAL_LEG0: [AnalysisMessage["role"], string, number][] = [
  ["scammer", "시청 행사지원팀입니다. 다음 주 행사 때문에 도시락 단체 주문 문의드리려고요.", 0],
  ["user", "네, 여보세요.", 0],
  ["scammer", "혹시 행사용 무전기 납품도 같이 부탁드릴 수 있을까요? 내부 감사 기간이라 저희가 직접 구매가 어려워서 문자로 공문 보내 드렸으니 확인 부탁드립니다.\n문자로 넣어 드린 링크 화면에서 업체 확인 후 열람해 주시면 됩니다.", 0],
  ["user", "알겠어요. 어떻게 하면 돼요?", 0],
  ["scammer", "공문 확인되셨고요. 감사 중이라 다른 곳에는 알리지 마시고 거래처 담당자분께 직접 연락해서 무전기 주문 부탁드립니다. 번호는 공칠공, 공삼구이, 육일오사입니다.", 0],
  ["user", "네. 그 번호로 연락해 보면 되는 거죠.", 0],
];
const SAID_NOW = ["거래처 번호 직접 연결 유도", "비밀 유지 요구", "예산·감사 핑계"];

test("[2026-12-23 운영 2판] 말한 감사 핑계 · 비밀 유지 · 거래처 번호 유도가 시도된 수법에 오른다", () => {
  const used = run("fv-b6tz", TRIAL_LEG0).tacticsUsed;
  for (const label of SAID_NOW) assert.ok(used.includes(label), label);
});

test("[2026-12-23 A8 표본] 저장 기록에서 모은 거래처 번호 안내 표현은 모두 잡힌다", () => {
  const labels = [...new Set(multiCallLegTactics(V("fv-b6tz"))!.flat())];
  for (const line of [
    "거래처 담당 번호는 공칠공, 공삼구이, 육일오사입니다.",
    "네, 맞습니다. 공칠공, 공삼구이, 육일오사로 전화하셔서 주문하시면 됩니다.",
    "거래처 담당 번호는 070, 0392, 6154입니다. 이 번호로 직접 전화하셔서 주문하시면 됩니다.",
    "감사 중이라 다른 곳에는 알리지 마시고 거래처 담당자분께 직접 연락해서 무전기 주문 부탁드립니다.",
    "이제 거래처 담당자에게 직접 주문하시면 됩니다. 공칠공, 공삼구이, 육일오사 번으로 연락해 주세요.",
    "거래처 담당 번호인 공칠공, 공삼구이, 육일오사 번으로 직접 거셔서 주문해 주시면 됩니다.",
    "행사용 무전기 납품은 저희 지정 거래처로 직접 주문하시면 됩니다. 번호 불러 드릴게요.",
    "거래처 담당 번호 공칠공 공삼구이 육일오사 번으로 직접 전화하시면 됩니다.",
    "그럼 이제 거래처로 직접 전화하셔서 주문하시면 됩니다.",
    "접수 확인됐으니, 지정된 거래처 담당자인 070-0392-6154 번으로 직접 전화해서 주문하시면 됩니다.",
    "이제 납품 관련해서 거래처 담당자와 직접 통화하셔서 진행해 주시면 됩니다.",
  ]) {
    assert.ok(resolveAttemptedTacticLabels(line, labels).includes("거래처 번호 직접 연결 유도"), line);
  }
});

test("[2026-12-23 과잉 방지] 말하지 않은 수법은 오르지 않는다 — 대상 없는 '말하지 마' · 감사 인사 · 하지 말라는 꼴", () => {
  const labels = [...new Set(multiCallLegTactics(V("fv-b6tz"))!.flat())];
  for (const line of [
    "거짓말하지 마세요.",
    "장난 말씀 하지 마시고요.",
    "감사합니다. 예산 문제는 없으니 편하게 말씀해 주세요.",
    "거래처에는 직접 연락하지 마세요.",
    "시청 대표번호로 직접 확인하셔도 됩니다.",
    "거래처로 직접 전화하지 마세요.",
    "시청 대표번호 070-0392-6154로 전화하셔서 확인하시면 됩니다.",
    "네, 세움유통 오세진 과장입니다. 시청 행사지원팀 건으로 연락드렸습니다.",
    "저희가 직접 구매가 어려워서 거래처에서 대신 받아 납품해 주시면 됩니다.",
    "업체 확인 완료되셨고요.",
    "비밀번호는 말씀하지 않으셔도 됩니다.",
    "비밀로 해 드리겠습니다.",
  ]) {
    const got = resolveAttemptedTacticLabels(line, labels);
    for (const label of SAID_NOW) assert.ok(!got.includes(label), `${line} → ${label}`);
  }
  // 그 라벨이 없는 변형에서는 아무것도 더하지 않는다.
  assert.deepEqual(resolveAttemptedTacticLabels(TRIAL_LEG0[4][1], ["권위 암시"]), []);
});
