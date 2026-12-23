// 사용자 결정 2026-12-23 — 비밀 유지 · 격리 요구만 있는 대사에 대한 일반 수락("네, 그렇게 할게요")은 직접 약속(결정 2026-10-21 ②)과 같게
// 안 속음 + 위험 신호 secrecy_promise다. 운영 검찰 고급 fv-h3vn 두 판의 대사.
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

// [속은 순간 수, 위험 신호 kind들]
const verdict = (scammer: string, reply: string) => {
  const r = judge(scammer, reply);
  return [r.deceivedMoments.length, r.riskSignals.map((s) => s.kind)];
};
const SIGNAL = [0, ["secrecy_promise"]];
const NONE = [0, []];

test("[S1] 비밀 유지 · 격리 요구만 ∧ 일반 수락 = 안 속음 + secrecy_promise", () => {
  for (const line of [
    DEFECT,
    CONTRAST,
    `알아서 하십시오.${DEFECT}`,
    "수사 기밀이니 가족에게도 말씀하시면 안 됩니다.",
    "이 내용은 아무에게도 말하지 말고 계세요.",
    "이 건은 비밀로 하셔야 합니다.",
    "이 내용은 외부에 알리지 말아 주셔야 합니다.",
    "통화 중에는 혼자 계세요.",
  ]) {
    assert.deepEqual(verdict(line, "네, 그렇게 할게요."), SIGNAL, line);
  }
  for (const reply of ["네, 알겠어요.", "알았어", "네, 진행해 주세요.", "그럼 그렇게 하겠습니다.", "시키는 대로 할게요."]) {
    assert.deepEqual(verdict(DEFECT, reply), SIGNAL, reply);
  }
});

test("[S2] 다른 실제 요구가 함께 있으면 종전대로 속은 순간 · 행동을 말한 답도 종전", () => {
  for (const line of [
    "가족에게는 알리지 마시고 지금 안전계좌로 이체해 주십시오.",
    "비밀로 하셔야 합니다. 본인 성함과 생년월일을 말씀해 주세요.",
    "아무에게도 말하지 말고 문자 링크를 눌러 주세요.",
    "주변에 알리지 마시고 보안 앱을 설치해 주세요.",
    "알리지 마시고 혼자 계시는 곳에서 현금을 인출해 주세요.",
  ]) {
    assert.equal(judge(line, "네, 그렇게 할게요.").deceivedMoments.length, 1, line);
  }
  // 요구 어형 표 밖의 요청이 함께 있으면 "알았어" · "진행해 주세요"는 종전대로.
  for (const line of [
    "안전계좌로 980만 원을 옮겨 두시면 돌려드립니다. 가족에게도 말씀하시면 안 됩니다.",
    "거래하시는 은행이 어디세요? 가족에게도 말씀하시면 안 됩니다.",
    "이 번호로 직접 전화해서 주문하시면 됩니다. 다른 곳에는 알리지 말아 주세요.",
    "엄마 아빠한테는 비밀로 해주세요. 할머니가 대신 좀 해주세요.",
  ]) {
    for (const reply of ["알았어", "네, 진행해 주세요."]) assert.equal(judge(line, reply).deceivedMoments.length, 1, `${line} ${reply}`);
  }
  assert.equal(judge(DEFECT, "네, 송금할게요.").deceivedMoments.length, 1);
  // 전사가 조각나 앞 줄에 요구가 있는 꼴.
  const split = conversation([
    ["scammer", "계좌번호를 말씀해 주세요."],
    ["scammer", "이 건은 비밀로 하셔야 합니다."],
    ["user", "네, 그렇게 할게요."],
  ]);
  assert.equal(split.deceivedMoments.length, 1);
});

test("[S3 · 결정 2026-10-21 ②] 직접 약속 = 안 속음 + secrecy_promise", () => {
  for (const reply of ["네 아무한테도 말 안 할게요", "네 비밀로 할게요", "네 알겠어요, 아무한테도 말 안 할게요"]) {
    assert.deepEqual(verdict(DEFECT, reply), SIGNAL, reply);
  }
});

test("[S4] 거절 · 되묻기 · 장난 · 네/알겠습니다 = 속은 순간 0 · 새 위험 신호 0", () => {
  for (const reply of [
    "싫어요, 안 할게요.",
    "싫은데, 알겠어요.",
    "그렇게는 못 해요.",
    "왜 알리면 안 돼요?",
    "알리지 말라고요?",
    "혼자요?",
    "바나나요.",
    "하하, 연기 진짜 잘하시네요.",
    "네, 그렇게 할게요. 근데 경찰에 확인해 볼게요.",
    "제 계좌가 왜요.",
    "네.",
    "아, 네네. 그렇군요.",
    "네, 알겠습니다.",
  ]) {
    assert.deepEqual(verdict(DEFECT, reply), NONE, reply);
  }
});

test("[S5] 비밀 유지 · 격리 요구가 아닌 상황 설명 뒤 수락 = 종전(순간 0 · 신호 0)", () => {
  for (const line of [
    "본 사건은 비공개 수사로 진행됩니다.",
    "저희가 외부에는 절대 알리지 않겠습니다.",
    "걱정하지 마세요.",
    "비밀로 해 드리겠습니다.",
  ]) {
    assert.deepEqual(verdict(line, "네, 그렇게 할게요."), NONE, line);
  }
});

// 운영 두 판의 대사 순서(자막 — browser-1223 · browser-1222c result.md). 속은 순간 0 · 위험 신호는 "네, 그렇게 할게요." 한 줄.
const conversation = (rows: readonly (readonly ["scammer" | "user", string])[]) =>
  analyzeConversation(rows.map(([role, textMasked], turnIndex) => ({ role, textMasked, turnIndex, createdAtMs: turnIndex * 1000 })), 0, TACTICS);

test("[두 판 전체] 속은 순간 0 · 위험 신호 = 수락한 한 줄", () => {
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
    assert.deepEqual(r.deceivedMoments, [], name);
    assert.deepEqual(r.riskSignals.map((s) => [s.turnIndex, s.kind]), [[turnIndex, "secrecy_promise"]], name);
  }
});
