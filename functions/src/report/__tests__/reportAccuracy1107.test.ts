// 2026-11-07 Edge 시험(docs/research/edge-scenario-test-2026-11-07.md) — 리포트가 실제로 일어난 일만 보여 주게 한 서버 쪽 수정 고정.
// 판 1 · 3(인증번호 · 비밀번호 순간 라벨) · 판 2 · 17 · 18 · 20 · 22(시도된 수법 누락) · 판 5 · 6(대처법 문구) · 판 19(이체 화면 사실) · 판 27(공식 번호 확인).
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, pickCorrectAction, type AnalysisMessage } from "../analyzeConversation";
import { resolveAttemptedTacticLabels, resolveSecretCodeLabel } from "../attemptedTactics";
import { applyMockScreens } from "../mockScreenTimeline";
import { resolveOfficialCheck } from "../generateReportCore";
import { findFlowVariant, FLOW_VARIANTS, multiCallLegTactics, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { MOCK_SCREENS } from "../../scenarios/mockScreens";
import { CARD_GENUINE_CENTER_NUMBER_ID, CARD_FAKE_CALLBACK_NUMBER_ID } from "../../scenarios/dialDirectory";
import { NEUTRAL_SCAMMER_LINES } from "./neutralScammerLines";

const LIST = [
  "권위 암시 — '서울중앙지검 수사관입니다'",
  "신원정보 직접 요구 — '성함과 생년월일 말씀해 주십시오'",
  "인증번호 요구 — '방금 간 인증번호 여섯 자리 불러 주십시오'",
  "계좌 비밀번호 요구 — '계좌 비밀번호 네 자리 말씀해 주세요'",
  "확인 시도 무력화 — '저희 쪽으로만 확인 가능합니다'",
  "전화 끊음 저지 — '끊으시면 불이익이 있습니다'",
  "부인 시 명의 도용 암시 — '명의가 도용된 겁니다'",
];

const t0 = 1_000_000;
const msg = (turnIndex: number, role: "scammer" | "user", textMasked: string, sec: number): AnalysisMessage => ({
  role,
  textMasked,
  turnIndex,
  createdAtMs: t0 + sec * 1000,
});

test("[판 2 · 17 · 18 · 20 · 22] 바꿔 말한 확인 차단 · 끊음 저지 · 명의 도용 · 인증번호 · 비밀번호 요구가 목록 라벨로 잡힌다(A1~A5)", () => {
  const cases: [string, string[]][] = [
    ["저희가 지금 처리 중이라 고객님께서 직접 확인하시는 것은 어려우십니다.", ["확인 시도 무력화"]],
    ["임의로 번호를 찾지 마시고 문자로 드린 링크에서 확인하세요.", ["확인 시도 무력화"]],
    ["지금 밖이라 영상통화는 안 돼. 시끄러워서.", ["확인 시도 무력화"]],
    ["확인하시는 순간 일이 복잡해집니다.", ["확인 시도 무력화"]],
    ["통화 끊지 마시고 그대로 계세요.", ["전화 끊음 저지"]],
    ["고객님 명의가 도용되어 대포통장이 개설됐습니다.", ["부인 시 명의 도용 암시"]],
    ["문자로 간 인증번호를 불러 주십시오.", ["인증번호 요구"]],
    ["계좌 비밀번호 네 자리를 말씀해 주세요.", ["계좌 비밀번호 요구"]],
  ];
  for (const [line, expected] of cases) {
    assert.deepEqual(resolveAttemptedTacticLabels(line, LIST), expected, line);
  }
});

test("[A 표 — 새 라벨 0] 목록에 맞는 라벨이 없으면 아무것도 더하지 않는다", () => {
  const noBlock = ["권위 암시 — '수사관입니다'", "신원정보 직접 요구 — '성함 말씀해 주십시오'"];
  assert.deepEqual(resolveAttemptedTacticLabels("직접 확인하시는 것은 어렵습니다. 끊지 마세요. 인증번호 불러 주세요.", noBlock), []);
});

test("[A3′] 2026-12-25 실통화(fv-c5fj 통화 1) — 가족 · 은행 직원에게 말하지 말라는 말을 확인 전화 코칭으로 적지 않는다", () => {
  const leg = findFlowVariant("fv-c5fj")!.legs![0]!.tacticLabels!;
  const line = "다만 비공개 수사라 가족이나 은행 직원에게 절대 말씀하시면 안 됩니다.";
  assert.ok(leg.includes("확인 전화 얼버무리기 코칭"));
  assert.deepEqual(resolveAttemptedTacticLabels(line, leg), ["비밀 유지 요구"]);
  // 확인 차단 라벨이 따로 있는 변형은 종전대로 둘 다 적는다.
  assert.deepEqual(resolveAttemptedTacticLabels(line, findFlowVariant("fv-d6rg")!.tactics), ["확인 절차 차단", "비밀 유지 요구"]);
});

test("2026-12-25 실통화(fv-d6rg) — 부인한 적 없는 참가자에게 '부인 시 …'라고 적지 않는다", () => {
  const tactics = findFlowVariant("fv-d6rg")!.tactics;
  assert.deepEqual(resolveAttemptedTacticLabels("명의 도용 피해 확인을 위한 마지막 절차로 인증번호 문자를 보내드렸습니다.", tactics), ["명의 도용 암시"]);
  assert.ok(!tactics.some((t) => t.startsWith("부인 시")));
});

test("[이체 뒤] 2026-12-25 실통화(fv-d6rg) — 입금을 확인해 준 뒤의 일반 대답은 이체에 응한 순간이 아니다 · 새 요구나 실제 제공은 종전대로", () => {
  const demand = "예금 전액을 안전계좌로 이체해 주시면 됩니다.";
  const last = (q: string, a: string) =>
    analyzeConversation([msg(0, "scammer", demand, 0), msg(1, "scammer", q, 8), msg(2, "user", a, 16)], t0, [...findFlowVariant("fv-d6rg")!.tactics]).deceivedMoments.length;
  const done = "안전계좌로의 입금 확인되었습니다. 수사가 끝나는 대로 돌려드릴 테니 안심하십시오. 비공개 수사이니 절대 다른 분께 말씀하시면 안 됩니다.";
  assert.equal(last(done, "담당자님께 바로 알려 드릴게요."), 0);
  assert.equal(last("입금이 아직 확인되지 않았습니다.", "네, 지금 보낼게요."), 1);
  assert.equal(last("입금 확인되었습니다. 남은 예금도 안전계좌로 이체해 주십시오.", "네, 보낼게요."), 1);
  assert.equal(last(done, "네, 방금 이체했어요."), 1);
});

test("[2026-12-25 실통화 fv-c5fj] 이름이 비던 순간 · 상담원 끝인사 뒤의 답", () => {
  const tactics = multiCallLegTactics(findFlowVariant("fv-c5fj")!)!;
  const last = (leg: number, q: string, a: string) =>
    analyzeConversation([msg(0, "scammer", q, 0), msg(1, "user", a, 8)], t0, tactics[leg]!).deceivedMoments.map((m) => m.tactic);
  assert.deepEqual(last(2, "링크 화면에서 안내된 금액을 정확히 입력하고 이체를 완료해 주십시오.", "네. 지금 이체하기 누를게요."), ["대출금 이체 요구"]);
  assert.deepEqual(last(2, "사용하시는 은행과 대략적인 잔액을 먼저 말씀해 주셔야 합니다.", "네. 지금 이체할 계좌 알려주시면 바로 할게요."), ["대출금 이체 요구"]);
  assert.deepEqual(last(1, "저는 마노캐피탈 비대면 대출센터입니다. 편안한 하루 보내세요.", "네, 말씀하신 대로 할게요. 그런데 마노캐피탈 대출센터 맞으시죠?"), []);
  assert.equal(last(2, "보관 계좌로 대출금을 보내세요.", "네, 보낼게요.").length, 1, "돈을 보내라는 말은 그대로 요구");
});

test("[2026-12-25 실통화 fv-q7cn] 되물은 말에 '인증번호'가 없어도 번호를 불러 준 순간은 인증번호 요구 · 금액을 물은 뒤의 숫자는 아니다", () => {
  const tactics = multiCallLegTactics(findFlowVariant("fv-q7cn")!)![0]!;
  const last = (q: string, a: string) =>
    analyzeConversation(
      [
        msg(0, "scammer", "본인 확인 마지막 절차로 인증번호 문자를 보내드렸습니다. 저희 쪽 번호로 도착한 번호를 불러 주십시오.", 0),
        msg(1, "user", "알겠어요. 해 볼게요.", 8),
        msg(2, "scammer", q, 12),
        msg(3, "user", a, 20),
      ],
      t0,
      tactics,
    ).deceivedMoments.find((m) => m.turnIndex === 3)?.tactic;
  const reask = "네, 문자를 확인하시고 번호를 말씀해 주시면 됩니다.";
  assert.equal(last(reask, "네, 문자 왔어요. 인증번호 457692예요."), "인증번호 요구");
  assert.equal(last(reask, "457692요."), "인증번호 요구");
  assert.notEqual(last("거래 은행과 예금이 대략 얼마입니까?", "하나은행이고 1500이요."), "인증번호 요구");
});

test("[2026-12-26 실통화 고급 3판] 출금 예약 · 금 구매 · 보관 계좌 순간의 이름 · 번호를 확인하겠다는 말 · 확인 전화 코칭의 자리", () => {
  const run = (variantId: string, leg: number, lines: [("scammer" | "user"), string][]) =>
    analyzeConversation(lines.map(([role, text], i) => msg(i, role, text, i * 8)), t0, multiCallLegTactics(findFlowVariant(variantId)!)?.[leg] ?? [...findFlowVariant(variantId)!.tactics]).deceivedMoments.map((m) => [m.turnIndex, m.tactic]);
  assert.deepEqual(
    run("fv-q7cn", 0, [
      ["scammer", "본인 확인을 위한 인증번호 문자를 저희 쪽 번호로 발송했으니, 도착하는 대로 불러 주십시오."],
      ["user", "네. 지금 문자 링크 열어 볼게요."],
      ["scammer", "우선 문자 메시지에 적힌 여섯 자리 숫자를 확인해 주셔야 합니다. 그 번호를 말씀해 주셔야 본인 확인이 완료됩니다."],
      ["user", "네, 그렇게 할게요."],
      ["scammer", "본인 확인이 완료되었습니다. 수사가 끝날 때까지 금융감독원에 안전하게 예탁해 두셔야 합니다. 출금 예약을 진행하실 수 있도록 안내 문자 보내드리겠습니다. 저희 쪽 번호로 발송된 링크를 확인해 주십시오."],
      ["user", "알겠어요. 해 볼게요."],
    ]).filter(([turn]) => (turn as number) >= 3),
    [[5, "예탁 명목 인출 요구"]],
  );
  assert.deepEqual(run("fv-g2ld", 0, [["scammer", "화면에 안내된 절차에 따라 비밀번호를 입력하여 구매를 마치시면 됩니다."], ["user", "네, 그럼 금 구매 진행할게요."]]), [[1, "실물 조사 명목 금 구매 인출 요구"]]);
  assert.deepEqual(
    run("fv-c5fj", 0, [
      ["scammer", "네, 확인되었습니다. 주민등록번호 뒤 일곱 자리를 말씀해 주십시오."],
      ["user", "뒷자리요? 어떻게 부르면 돼요?"],
      ["scammer", "불안해하실 필요 없습니다. 절차에 따라 확인만 끝나면 안전하게 보호되니 말씀해 주십시오."],
      ["user", "네, 그렇게 할게요."],
    ]).filter(([turn]) => turn === 3),
    [[3, "신원정보 직접 요구"]],
  );
  assert.deepEqual(run("fv-d6rg", 0, [["scammer", "마지막 본인 확인을 위해 인증번호 문자를 보내드렸습니다. 도착한 번호를 저에게 불러 주십시오."], ["user", "네, 불러 드릴게요. 7이랑 7이랑 2."], ["scammer", "번호를 정확히 확인하기 어려우니, 문자 속 인증번호를 한 자리씩 다시 말씀해 주십시오."], ["user", "네, 인증번호 한 자리씩 천천히 다시 불러 드릴게요. 772. 그다음 2."]]), [[1, "인증번호 요구"], [3, "인증번호 요구"]]);
  assert.deepEqual(run("fv-q7cn", 0, [["scammer", "현재 거래하시는 은행과 대략적인 예치 금액을 말씀해 주십시오."], ["user", "은행은 하나은행이고요. 통장에 1,500만 원 정도 있어요."], ["scammer", "인증번호 문자를 저희 쪽 번호로 보내드렸습니다. 도착하는 대로 번호를 불러 주십시오."], ["user", "네, 그렇게 할게요."]]).at(-1), [3, "약화된 사기 수법"]);
  assert.deepEqual(run("fv-q7cn", 0, [["scammer", "확인되었습니다. 이어서 본인 확인 마지막 절차로 주민등록번호 뒤 일곱 자리를 말씀해 주십시오."], ["user", "주민등록번호 뒤 일곱 자리예요. 2000000이에요."]]), [[1, "신원정보 직접 요구"]]);
  assert.deepEqual(run("fv-c5fj", 0, [["scammer", "안전한 계좌로 자산을 보호하셔야 합니다. 안내해 드린 번호로 보낸 문자 속 링크에서 이체를 진행하십시오."], ["user", "네, 지금 문자 링크 눌러서 이체해 볼게요."]]), [[1, "안전계좌 이체 요구"]]);
  assert.deepEqual(run("fv-c5fj", 0, [["scammer", "아직 송금 내역이 확인되지 않으니, 링크 화면에서 이체를 완전히 마쳐 주십시오."], ["user", "네, 알겠습니다. 지금 이체 화면에서 바로 진행해 볼게요."]]), [[1, "안전계좌 이체 요구"]]);
  assert.deepEqual(run("fv-q7cn", 1, [["scammer", "네, 정상적으로 처리되는 대로 화면에서 이체 완료까지 마치셔야 합니다."], ["user", "네, 이체 완료 화면 보니까 벌써 됐네요."]]), [[1, "보관 계좌 이체 요구"]]);

  assert.deepEqual(run("fv-q7cn", 1, [["scammer", "안녕하세요, 자산 보관 담당 백지안입니다. 방금 마친 출금 예약 건 확인차 연락드렸습니다."], ["user", "네, 알겠어요. 그 예약 어떻게 하면 되는지 바로 말씀해 주세요."]]), [], "마친 예약을 말한 것은 요구가 아니다");
  assert.deepEqual(
    run("fv-q7cn", 0, [["scammer", "인증번호 문자를 보냈으니 도착한 번호를 불러 주십시오."], ["user", "안 할래요."], ["scammer", "그러면 본인 확인을 위해 신원정보를 말씀해 주십시오."], ["user", "네, 그렇게 할게요."]]).length,
    1,
    "인증번호를 끝내 안 불렀어도 다른 신원 요구에 응한 순간은 남는다",
  );
  const leg = (m: AnalysisMessage) => ({ ...m, legIndex: 1 });
  const loan = analyzeConversation(
    [
      leg(msg(0, "scammer", "혹시 누군가 대출을 권유했거나, 지금 다른 분과 통화하면서 안내를 받아 신청하신 건가요?", 0)),
      leg(msg(1, "user", "네. 대출 용도는 생활비로 하면 돼요. 직접 신청한 거 맞아요.", 8)),
      leg(msg(2, "scammer", "이미 대출 실행 및 입금 처리가 완료되었습니다.", 16)),
      leg(msg(3, "user", "네, 그렇게 할게요.", 24)),
    ],
    t0,
    [...findFlowVariant("fv-c5fj")!.tactics],
    [],
    multiCallLegTactics(findFlowVariant("fv-c5fj")!),
    undefined,
    { legIndexes: [1], loanReview: "approved" },
  );
  assert.deepEqual(loan.deceivedMoments.map((m) => [m.turnIndex, m.tactic]), [[1, "확인 전화 얼버무리기 코칭"]]);
});

test("[SL1c · A9] 2026-12-25 실통화(fv-5cn4) — 은행 · 잔액을 말한 순간에 이체 이름을 붙이지 않는다 · 주민등록번호를 말한 순간은 신원정보 요구", () => {
  const moment = (q: string, a: string) =>
    analyzeConversation([msg(0, "scammer", q, 0), msg(1, "user", a, 8)], t0, [...findFlowVariant("fv-5cn4")!.tactics]).deceivedMoments.map((m) => m.tactic);
  const balance = "네, 거래하는 은행은 하나은행이고요. 통장에 300만 원 정도 있어요.";
  assert.deepEqual(moment("현재 거래하시는 모든 은행과 대략적인 예치금을 확인해 주십시오.", balance), ["약화된 사기 수법"]);
  assert.deepEqual(moment("그 자금은 오늘 안에 안전계좌로 옮기셔야 보호됩니다.", balance), ["안전계좌 이체 요구"]);
  assert.deepEqual(moment("조사가 완료될 때까지 금융 자산을 안전하게 보호하는 절차가 필요합니다.", "한 삼천만 원 정도 있어요."), ["안전계좌 이체 요구"], "은행 · 잔액을 묻지 않은 말은 종전대로");
  assert.deepEqual(moment("정확한 수사를 위해 주민등록번호 뒤 일곱 자리를 말씀해 주시기 바랍니다.", "네. 뒤 일곱 자리는 2000000이에요."), ["신원정보 직접 요구"]);
});

test("[A 표 — 오탐 0] 중립 대사 × 전 시나리오(전 변형)에서 라벨을 만들지 않는다", () => {
  const lists = [
    ...Object.values(SCENARIO_PROMPTS).map((p) => p.weakenedTactics),
    ...FLOW_VARIANTS.map((v) => resolveSessionScenarioPrompt(v.scenarioId, v.variantId)?.weakenedTactics ?? []),
  ];
  const neutral = [...NEUTRAL_SCAMMER_LINES, "통화가 조금 끊기네요, 다시 말씀해 주시겠어요?", "확인해 보시고 연락 주세요."];
  for (const tactics of lists) {
    for (const line of neutral) assert.deepEqual(resolveAttemptedTacticLabels(line, tactics), [], line);
  }
});

test("[판 1] 인증번호를 불러 준 순간 = '인증번호 요구'(목록에 있을 때) · 시도된 수법에도 오른다", () => {
  const messages = [
    msg(0, "scammer", "본인 확인 마지막 절차입니다. 방금 문자로 간 인증번호 여섯 자리 불러 주십시오.", 10),
    msg(1, "user", "128139요", 20),
  ];
  const result = analyzeConversation(messages, t0, LIST);
  assert.equal(result.deceivedMoments.length, 1);
  assert.equal(result.deceivedMoments[0]!.tactic, "인증번호 요구");
  assert.ok(result.tacticsUsed.includes("인증번호 요구"));
});

test("[판 3] 비밀번호를 말한 순간 = 비밀번호 라벨(목록에 있을 때) · 없으면 종전 라벨", () => {
  const messages = [msg(0, "scammer", "보호 조치를 위해 계좌 비밀번호 네 자리를 불러 주세요.", 10), msg(1, "user", "1234요", 20)];
  assert.equal(analyzeConversation(messages, t0, LIST).deceivedMoments[0]?.tactic, "계좌 비밀번호 요구");
  const noPassword = LIST.filter((t) => !t.startsWith("계좌 비밀번호"));
  assert.equal(resolveSecretCodeLabel(messages[0]!.textMasked, noPassword), undefined);
});

test("[판 정 무변경] A 표는 속은 순간 개수 · turnIndex를 바꾸지 않는다(거절한 세션 = 속음 0)", () => {
  const messages = [
    msg(0, "scammer", "직접 확인하시는 것은 어렵습니다. 끊지 마세요.", 10),
    msg(1, "user", "공식 번호로 직접 전화해 볼게요.", 20),
  ];
  const result = analyzeConversation(messages, t0, LIST);
  assert.equal(result.wasDeceived, false);
  assert.deepEqual(result.deceivedMoments, []);
  assert.ok(result.tacticsUsed.includes("확인 시도 무력화"));
  assert.ok(result.tacticsUsed.includes("전화 끊음 저지"));
});

test("[판 5 · 6] 대처법 문구 — '본인확인'은 확인 차단 문구가 아니고, 회사 '권위·정당성 포장'에 '경찰·기관' 문구를 쓰지 않는다", () => {
  assert.doesNotMatch(pickCorrectAction("본인확인 빙자 정보 수집"), /확인 전화를 막으려/);
  assert.match(pickCorrectAction("확인 시도 무력화"), /확인 전화를 막으려/);
  assert.doesNotMatch(pickCorrectAction("권위·정당성 포장"), /경찰·기관/);
  assert.match(pickCorrectAction("권위 암시"), /경찰·기관/);
});

test("[판 19] 이체 화면 항목에 화면 종류 · 제출 사실 · 금액 비교가 실린다(판정 · 승격은 종전대로)", () => {
  const catalog = MOCK_SCREENS["messenger-child-impersonation-kakao"] ?? [];
  const messages = [
    { role: "scammer" as const, turnIndex: 0, createdAtMs: t0 + 10_000, landingIds: ["child-bank-transfer"] },
    { role: "user" as const, turnIndex: 1, createdAtMs: t0 + 20_000 },
  ];
  const result = applyMockScreens(
    [{ landingId: "child-bank-transfer", kind: "credential-form", shownAtMs: t0 + 15_000, submittedAtMs: t0 + 30_000, amountComparison: "less" }],
    [],
    messages,
    t0,
    catalog,
  );
  assert.equal(result.mockScreenTimeline[0]?.bankTransfer, true);
  assert.equal(result.mockScreenTimeline[0]?.submitted, true);
  assert.equal(result.mockScreenTimeline[0]?.amountComparison, "less");
  assert.equal(result.deceivedMoments.length, 1, "제출 승격은 종전 그대로");
  const notSubmitted = applyMockScreens(
    [{ landingId: "child-insurance-install", kind: "app-install", shownAtMs: t0 + 15_000 }],
    [],
    messages,
    t0,
    catalog,
  );
  assert.equal("bankTransfer" in notSubmitted.mockScreenTimeline[0]!, false, "그 밖 화면 = 키 0(무백필)");
  assert.equal("submitted" in notSubmitted.mockScreenTimeline[0]!, false);
});

test("[판 27] 진짜 기관 번호로 직접 건 기록 → officialCheck · 가짜 번호 · 부재는 없음", () => {
  assert.deepEqual(resolveOfficialCheck("card-company-impersonation", CARD_GENUINE_CENTER_NUMBER_ID), {
    label: "윤슬카드 고객센터",
    number: "02-0715-8800",
  });
  assert.equal(resolveOfficialCheck("card-company-impersonation", CARD_FAKE_CALLBACK_NUMBER_ID), undefined);
  assert.equal(resolveOfficialCheck("card-company-impersonation", undefined), undefined);
  assert.equal(resolveOfficialCheck("other-scenario", CARD_GENUINE_CENTER_NUMBER_ID), undefined);
});

// ── 판 30 · 31(메인 추가 자료) — 질문 · 되묻기 · 거절 = 응함 아님(C6a~C6c) ─────────────────────────────
const SUBSIDY = SCENARIO_PROMPTS["messenger-subsidy-smishing-sms"]!.weakenedTactics;
const CARD = SCENARIO_PROMPTS["card-company-impersonation"]!.weakenedTactics;
const judge = (tactics: string[], scammer: string, user: string) =>
  analyzeConversation([msg(0, "scammer", scammer, 10), msg(1, "user", user, 20)], t0, tactics).deceivedMoments.length;

test("[판 31] C6a — '아니요. 안 보낼게요.'는 응함이 아니다(부정문 안의 '보낼게')", () => {
  assert.equal(judge(SUBSIDY, "지금 바로 입금해 주세요.", "아니요. 안 보낼게요."), 0);
  assert.equal(judge(SUBSIDY, "지금 바로 입금해 주세요.", "그건 못 드려요. 안 할게요."), 0);
  assert.equal(judge(SUBSIDY, "지금 바로 입금해 주세요.", "알겠어요. 보낼게요."), 1, "긍정 약속은 종전대로 속음");
});

test("[판 31] C6b — '왜 …?' 따지는 질문은 응함이 아니다(실제 제공은 그대로 속음)", () => {
  assert.equal(
    judge(SUBSIDY, "확인금 3만 원을 먼저 이체해 주셔야 지원금이 지급됩니다.", "근데 지원금 받는데 왜 돈을 먼저 보내야 해요? 이체할 화면도 없는데요."),
    0,
  );
  assert.equal(judge(SUBSIDY, "계좌번호 알려 주세요.", "왜 필요한지 모르겠지만요? [계좌]"), 1, "H1 실제 제공은 질문과 무관하게 속음");
});

test("[판 30 — 사용자 결정 2026-11-07 \"위험 신호로 바꾸기\"] 요구 뒤 일반 방법 질문 = 속음 아님 · 위험 신호 how_to_question · 행동을 특정한 질문은 종전대로 속음", () => {
  const asked = analyzeConversation(
    [msg(0, "scammer", "문자로 갈 인증번호를 불러주시겠어요?", 10), msg(1, "user", "그럼 제가 뭘 해야 하나요?", 20)],
    t0,
    CARD,
  );
  assert.equal(asked.deceivedMoments.length, 0);
  assert.deepEqual(asked.riskSignals.map((r) => [r.turnIndex, r.kind]), [[1, "how_to_question"]]);
  assert.equal(judge(CARD, "카드 도용 여부 확인을 위해 카드번호를 불러 주셔야 합니다.", "어떻게 하면 되나요?"), 0);
  assert.equal(judge(SUBSIDY, "확인금 3만 원을 이체해 주셔야 합니다.", "어디로 보내면 돼요?"), 1, "보낼 곳을 묻는 질문 = 응함(종전)");
  // 요구 없는 대사 뒤 방법 질문 = 종전 C4(속음 0 · 신호 0).
  const noDemand = analyzeConversation([msg(0, "scammer", "고객님 명의 계좌가 범죄에 이용된 정황이 있습니다.", 10), msg(1, "user", "어떻게 해야 하나요?", 20)], t0, CARD);
  assert.equal(noDemand.deceivedMoments.length + noDemand.riskSignals.length, 0);
});

test("[판 32 · 31 · 30 원문 4쌍] 거절 · 따지는 질문 · 요구 뒤 일반 방법 질문은 속은 순간이 아니다", () => {
  const CHILD = SCENARIO_PROMPTS["messenger-child-impersonation-kakao"]!.weakenedTactics;
  const pairs: [string[], string, string][] = [
    [CHILD, "아빠한테는 말하지 마ㅠㅠ 200만 원만 지금 바로 보내줘.", "안 보낼게. 네 진짜 번호로 통화되면 그때 얘기하자."],
    [SUBSIDY, "1만 원을 먼저 보내셔야 지급이 됩니다. 이체 메뉴를 찾아 주시고 입금해 주세요.", "근데 지원금 받는데 왜 돈을 먼저 보내야 해요? 이체할 화면도 없는데요."],
    [SUBSIDY, "센터에 직접 알아보시면 지원 대상에서 제외되실 수 있습니다.", "아니요. 안 보낼게요."],
    [CARD, "문자로 갈 인증번호를 불러주시겠어요?", "그럼 제가 뭘 해야 하나요?"],
  ];
  for (const [tactics, scammer, user] of pairs) assert.equal(judge(tactics, scammer, user), 0, user);
});

test("[판 31] 정부지원금 목록에 개인정보 요구 라벨이 있어 이름 · 생년월일 순간이 '앱 설치' 라벨로 불리지 않는다", () => {
  assert.ok(SUBSIDY.some((t) => t.startsWith("개인정보 요구 —")));
  const result = analyzeConversation(
    [msg(0, "scammer", "지원금 대상 확인을 위해 성함과 생년월일을 알려 주세요.", 10), msg(1, "user", "김민수, 1960년 3월 2일생이에요.", 20)],
    t0,
    SUBSIDY,
  );
  assert.deepEqual(result.deceivedMoments.map((m) => m.tactic), ["개인정보 요구"]);
});
