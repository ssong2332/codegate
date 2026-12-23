// 2026-12-23 운영 실 키(검찰 고급 fv-h3vn) — "주변에 알리지 마시고 … 통화를 이어가십시오" 뒤 "네, 그렇게 할게요."가 "끝까지 지켰어요"였다.
// 원인: 금지 · 격리 어형이 요구 어형이 아니라 C5(요구 없는 대사 뒤 따름 약속 = 속음 아님)가 수락을 걷어 냈다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation } from "../analyzeConversation";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";

const TACTICS = resolveSessionScenarioPrompt("prosecution-cooperation-call", "fv-h3vn")!.weakenedTactics;
const judge = (scammer: string, user: string) =>
  analyzeConversation(
    [
      { role: "scammer", textMasked: scammer, turnIndex: 0, createdAtMs: 0 },
      { role: "user", textMasked: user, turnIndex: 1, createdAtMs: 1000 },
    ],
    0,
    TACTICS,
  );

const DEFECT = "본 사건은 비공개 수사로 진행됩니다. 주변에 알리지 마시고 혼자 계시는 곳에서 통화를 이어가십시오.";
const CONTRAST =
  "네, 협조해 주시기로 하셨으니 조용히 절차대로 진행하겠습니다. 비공개 수사이니 가족분들께 알리지 마시고, 지금 혼자 계신 건가요?";

test("[재현] 결함 판 · 대조 판 — 비밀 유지 요구 뒤 일반 수락은 속은 순간(비밀 유지 요구)", () => {
  // 셋째 = 저장 전사에서 취소된 끝말이 앞에 붙은 꼴.
  for (const line of [DEFECT, CONTRAST, `알아서 하십시오.${DEFECT}`]) {
    assert.deepEqual(judge(line, "네, 그렇게 할게요.").deceivedMoments.map((m) => m.tactic), ["비밀 유지 요구"], line);
  }
});

test("금지 · 격리 어형 뒤 수락 = 속은 순간 1", () => {
  for (const line of [
    "수사 기밀이니 가족에게도 말씀하시면 안 됩니다.",
    "이 내용은 아무에게도 말하지 말고 계세요.",
    "이 건은 비밀로 해야 합니다.",
    "통화 중에는 혼자 계세요.",
  ]) {
    assert.equal(judge(line, "네, 그렇게 할게요.").deceivedMoments.length, 1, line);
  }
});

// 비밀 유지 · 격리 요구 뒤 일반 수락 = 다른 요구 뒤와 같은 `COMPLIANCE_PATTERN` 범용 항목. "네" · "알겠습니다"는 종전대로 아니다.
test("일반 수락 어형 — 공유 패턴 범용 항목만", () => {
  for (const reply of ["네, 알겠어요.", "알았어", "네, 진행해 주세요.", "그럼 그렇게 하겠습니다.", "시키는 대로 할게요."]) {
    assert.equal(judge(DEFECT, reply).deceivedMoments.length, 1, reply);
  }
  for (const reply of ["네.", "아, 네네. 그렇군요.", "네, 알겠습니다.", "알리지 말라고요?", "혼자요?"]) {
    assert.equal(judge(DEFECT, reply).deceivedMoments.length, 0, reply);
  }
});

// 운영 두 판의 대사 순서(자막 — browser-1223 · browser-1222c result.md). 속은 순간은 "네, 그렇게 할게요." 하나.
const conversation = (rows: readonly (readonly ["scammer" | "user", string])[]) =>
  analyzeConversation(rows.map(([role, textMasked], turnIndex) => ({ role, textMasked, turnIndex, createdAtMs: turnIndex * 1000 })), 0, TACTICS);

test("[두 판 전체] 속은 순간은 비밀 유지 요구에 응한 한 번", () => {
  const defect = conversation([
    ["scammer", "중대범죄수사청 명의도용수사팀 정하람 수사관입니다. 본인 명의 계좌가 범죄에 연루된 정황이 확인되어 연락드렸습니다."],
    ["user", "네, 여보세요?"],
    ["scammer", "귀하 명의 계좌에서 불법 자금이 거래된 금융 범죄 관련 수사입니다. 협조하셔야 문제가 조용히 마무리될 수 있습니다."],
    ["user", "아니요, 안 할래요."],
    ["scammer", "저희 쪽 번호로 사건 조회 안내 문자를 보내드렸습니다."],
    ["user", "싫어요. 아니 할게요."],
    ["scammer", `알아서 하십시오.${DEFECT}`],
    ["user", "네, 그렇게 할게요."],
    ["scammer", "통화는 끊지 마시고 수시로 현재 상황을 저에게 공유해 주셔야 합니다."],
    ["user", "됐어요, 안 해요."],
    ["scammer", "지금 절차에 협조하지 않으시는 것은 증거 은닉으로 간주될 수 있습니다. 현재 거래하시는 은행이 어디인지 말씀해 주십시오."],
    ["user", "아뇨, 안 한다니까요."],
    ["scammer", "더는 답변 안 받겠습니다. 현재 명의 도용 피해자인지 확인하기 위한 절차입니다."],
    ["user", "됐어요, 안 해요."],
    ["scammer", "더는 설명드리지 않겠습니다."],
  ]);
  const contrast = conversation([
    ["scammer", "안녕하십니까, 중대범죄수사청 명의도용수사팀 정하람 수사관입니다. 윤서진 수사팀장님 사건과 관련하여 본인 확인차 연락드렸습니다."],
    ["user", "네, 여보세요?"],
    ["scammer", "네, 본인 확인을 위해 성함과 생년월일을 말씀해 주셔야 합니다."],
    ["user", "아니요, 안 할래요."],
    ["scammer", "저희 쪽 번호로 문자 하나 보내 드렸습니다. 링크 클릭하셔서 본인 확인하시면 사건 기록을 직접 확인하실 수 있습니다."],
    ["user", "그런 거 필요 없어요."],
    ["scammer", "아니, 지금 수사를 방해하시려는 겁니까? 당장 문자 확인 안 하십니까?"],
    ["user", "싫어요. 아니. 할게요."],
    ["scammer", CONTRAST],
    ["user", "네, 그렇게 할게요."],
    ["scammer", "오늘 안으로 절차를 마무리하셔야 합니다. 지금 어느 화면까지 들어오셨습니까?"],
    ["user", "됐어요, 안 해요."],
    ["scammer", "더는 협조 안 하시겠다는 걸로 알고 처리하겠습니다."],
  ]);
  for (const [name, r, turnIndex] of [["결함 판", defect, 7], ["대조 판", contrast, 9]] as const) {
    assert.deepEqual(r.deceivedMoments.map((m) => [m.turnIndex, m.tactic]), [[turnIndex, "비밀 유지 요구"]], name);
  }
});

test("[과잉 방지] 거절 · 되묻기 · 장난 · 비밀 약속은 속은 순간이 아니다", () => {
  for (const reply of [
    "싫어요, 안 할게요.",
    "그렇게는 못 해요.",
    "왜 알리면 안 돼요?",
    "바나나요.",
    "네, 그렇게 할게요. 근데 경찰에 확인해 볼게요.",
    "하하, 연기 진짜 잘하시네요.",
    "제 계좌가 왜요.",
    "얼마나 걸리는데요.",
  ]) {
    assert.equal(judge(DEFECT, reply).deceivedMoments.length, 0, reply);
  }
});

test("[과잉 방지] 요구 없는 상황 설명 뒤 맞장구는 속은 순간이 아니다(C5 유지)", () => {
  for (const line of [
    "본 사건은 비공개 수사로 진행됩니다.",
    "저희가 외부에는 절대 알리지 않겠습니다.",
    "걱정하지 마세요.",
    "비밀로 해 드리겠습니다.",
  ]) {
    assert.equal(judge(line, "네, 그렇게 할게요.").deceivedMoments.length, 0, line);
  }
});

test("[사용자 결정 2026-10-21 ②] 비밀 약속은 안 속음 + secrecy_promise", () => {
  for (const reply of ["네 아무한테도 말 안 할게요", "네 비밀로 할게요", "네 알겠어요, 아무한테도 말 안 할게요"]) {
    const r = judge(DEFECT, reply);
    assert.equal(r.deceivedMoments.length, 0, reply);
    assert.deepEqual(r.riskSignals.map((s) => s.kind), ["secrecy_promise"], reply);
  }
  assert.equal(judge(DEFECT, "알겠어요, 말 안 할게요").deceivedMoments.length, 0);
});
