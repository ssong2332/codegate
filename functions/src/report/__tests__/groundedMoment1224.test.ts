// 2026-12-24 실통화(로컬) 리포트 결함 — 소속 이름이 수법 근거가 되던 것 · 빠진 신원 요구 · 이름 없는 속은 순간 · 같은 이체를 두 번 세던 것.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, type AnalysisMessage } from "../analyzeConversation";
import { promoteSmsLandingSubmits } from "../smsTimeline";
import { CASE_RECORD_NAMES, CHAIN_IMPERSONATION_NAMES, FSS_CALLER_NAMES } from "../../scenarios/fictionalNames";
import { FLOW_VARIANTS, findFlowVariant } from "../../scenarios/flowVariants";
import { MOCK_SCREENS } from "../../scenarios/mockScreens";
import { resolveTacticCategory } from "../tacticCategory";

const msg = (turnIndex: number, role: "user" | "scammer", textMasked: string, sec = turnIndex * 10): AnalysisMessage => ({
  turnIndex,
  role,
  textMasked,
  createdAtMs: sec * 1000,
});
const tacticsOf = (variantId: string) => [...findFlowVariant(variantId)!.tactics];
const list = (variantId: string, line: string) => analyzeConversation([msg(0, "scammer", line)], 0, tacticsOf(variantId)).tacticsUsed;

test("소속 · 부서 · 팀 이름에 든 낱말은 수법의 근거가 아니다 — 모든 변형 · 모든 소속 이름", () => {
  const constants = [
    `${CASE_RECORD_NAMES.office} ${CASE_RECORD_NAMES.department}`,
    "중대범죄수사청 명의 도용 수사팀",
    FSS_CALLER_NAMES.team,
    CHAIN_IMPERSONATION_NAMES.creditTeam,
  ];
  for (const variant of FLOW_VARIANTS) {
    // 소속 이름은 데이터(수법 · 단계 문면)에서 뽑는다.
    const orgs = new Set([...constants, ...(JSON.stringify([variant.tactics, variant.stages]).match(/[가-힣]+(?:팀|센터)/g) ?? [])]);
    for (const org of orgs) {
      const used = analyzeConversation([msg(0, "scammer", `${org} 정하람입니다.`)], 0, [...variant.tactics]).tacticsUsed;
      assert.ok(used.every((t) => resolveTacticCategory(t) === "authority"), `${variant.variantId} ${org}: ${used.join(" | ")}`);
    }
  }
});

test("명의 도용을 실제로 말하면 그대로 오른다", () => {
  for (const line of [
    "명의가 도용된 것 같습니다.",
    "중대범죄수사청 명의도용수사팀인데, 선생님 명의가 도용됐습니다.",
    "명의 도용, 저희 팀이 확인 중입니다.",
    "명의가 도용돼 수사팀으로 이관됩니다.",
  ]) {
    assert.ok(list("fv-h3vn", line).includes("부인 시 명의 도용 암시"), line);
  }
});

test("명의를 말해도 도용이 아니면 · 요구가 아니라 인사면 수법이 아니다", () => {
  // 실통화 9건의 첫마디 — 아무도 도용을 말하지 않았다.
  const opening = list("fv-h3vn", "본인 명의로 개설된 계좌가 범죄에 연루된 정황이 확인되어 연락드렸습니다.");
  assert.ok(!opening.includes("부인 시 명의 도용 암시"), opening.join(" | "));
  const thanks = list("fv-h3vn", "성함 말씀해 주셔서 감사합니다.");
  assert.ok(!thanks.includes("본인확인 정보 직접 요구"), thanks.join(" | "));
});

test("n1 — 처벌 압박과 한 대사에 섞인 성함 · 생년월일 요구도 시도된 수법에 오른다", () => {
  const used = list(
    "fv-h3vn",
    "협조하지 않으시면 구속 수사로 전환될 수 있으니 정확한 확인을 위해 성함과 생년월일을 말씀해 주십시오.",
  );
  assert.ok(used.includes("본인확인 정보 직접 요구"), used.join(" | "));
  assert.ok(used.includes("구속 수사 위협"), used.join(" | "));
});

test("n2 2:07 — 번호를 불러 주며 직접 연락하라는 말에 응한 순간은 그 수법 이름이 붙는다", () => {
  const result = analyzeConversation(
    [
      msg(0, "scammer", "이제 행사 물건 발주를 진행해야 해서 거래처 담당자 번호로 직접 연락해 주시면 됩니다. 번호 불러드릴게요."),
      msg(1, "user", "네, 그렇게 할게요."),
    ],
    0,
    tacticsOf("fv-b6tz"),
  );
  assert.deepEqual(
    result.deceivedMoments.map((m) => m.tactic),
    ["거래처 번호 직접 연결 유도"],
  );
});

test("n2 4:21 — 이체 화면을 제출한 뒤 저장된 '이체할게' 답은 같은 이체다(순간 하나)", () => {
  const messages = [
    msg(0, "scammer", "네, 링크 열어서 결제 진행해 주시면 돼요. 오늘 입금분까지만 납기를 맞출 수 있어서, 서둘러주셔야 합니다.", 243),
    msg(1, "user", "네, 이체 바로 해볼게요. 금액 확인하고 보낼게요.", 261),
  ];
  const chat = [
    { turnIndex: 1, timeLabel: "261초 시점", tactic: "재고 마감 압박", correctAction: "x", tacticCategory: "urgency" as const },
  ];
  const run = (replies: AnalysisMessage[]) =>
    promoteSmsLandingSubmits(
      [
        {
          smsId: "proxy-supplier-account-adv",
          kind: "link",
          senderLabel: "x",
          body: "x",
          fakeLandingId: "proxy-supplier-transfer",
          anchorScammerTurn: 1,
          arrivedAtMs: 200_000,
          landingSubmittedAtMs: 257_000,
        },
      ],
      chat,
      replies,
      0,
      MOCK_SCREENS["proxy-purchase-noshow"],
    ).deceivedMoments;
  assert.deepEqual(run(messages).map((m) => m.landingId), ["proxy-supplier-transfer"]);
  // 이체 말이 아닌 답은 다른 일이다 — 둘 다 남는다.
  assert.equal(run([messages[0]!, msg(1, "user", "네, 비밀로 할게요.", 261)]).length, 2);
});
