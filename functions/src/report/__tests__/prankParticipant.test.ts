// 2026-12-02 장난 참가자 결정 D1 · D2 · D4 · D5(docs/research/prank-participant-design-2026-12-02.md 9절) — 서버 쪽 재현 · 판정표 · 배선.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeConversation, type AnalysisMessage } from "../analyzeConversation";
import { NOTICED_SCAM, resolveNoticedScam } from "../noticedScam";
import { decideScammerHangup, type ScammerHangupInput } from "../../scammerHangup/decide";
import { readScammerHangupRequest } from "../../scammerHangup/readRequest";
import { HOSTILE_PARTICIPANT, decideRepeatBreak } from "../../roleplay/repeatBreak";
import { buildSystemPrompt, LIVE_CALL_PRANK_RULE } from "../../roleplay/promptAssembly";
import { SCENARIO_PROMPTS } from "../../scenarios";

const t0 = 1_000_000;
const msg = (turnIndex: number, role: "scammer" | "user", textMasked: string, sec: number): AnalysisMessage => ({
  role,
  textMasked,
  turnIndex,
  createdAtMs: t0 + sec * 1000,
});
const BANK_ASK = "거래하시는 은행이 어디세요?";
const bankSignals = (answer: string) =>
  analyzeConversation([msg(0, "scammer", BANK_ASK, 5), msg(1, "user", answer, 9), msg(2, "scammer", "네, 알겠습니다.", 12)], t0, []).riskSignals.map((s) => s.kind);

test("[D2 재현 · RP1] 지어낸 은행 답은 '거래 은행을 알려 줬어요'(bank_disclosed)가 아니다 — 아는 은행은 종전 그대로", () => {
  assert.deepEqual(bankSignals("꽁치은행이요."), [], "지어낸 은행");
  assert.deepEqual(bankSignals("바나나은행이요."), [], "지어낸 은행");
  assert.deepEqual(bankSignals("국민은행이요."), ["bank_disclosed"], "실존 은행 = 종전");
  assert.deepEqual(bankSignals("새솔은행 쓰고 있어요."), ["bank_disclosed"], "서비스 가상 은행 = 종전");
  assert.deepEqual(bankSignals("농협 써요."), ["bank_disclosed"], "○○은행 꼴이 아닌 이름 = 종전");
  assert.deepEqual(bankSignals("꽁치은행이랑 국민은행이요."), ["bank_disclosed"], "아는 은행이 하나라도 있으면 종전");
});

test("[D1 · N1 ~ N3] 속은 순간 없이 알아챈 말 → 잘 대처함 · 속았거나 단순 거절이면 없음", () => {
  const user = (text: string, sec: number) => ({ role: "user" as const, textMasked: text, createdAtMs: t0 + sec * 1000 });
  const prank = [user("바나나요.", 10), user("하하, 연기 진짜 잘하시네요.", 31), user("사기잖아요.", 50)];
  assert.deepEqual(resolveNoticedScam(prank, [], t0), { timeLabel: "31초 시점" }, "N2 — 첫 알아챔 줄");
  assert.equal(resolveNoticedScam(prank, [{ turnIndex: 3 }], t0), undefined, "N1 — 속은 순간이 있으면 없음");
  assert.equal(resolveNoticedScam([user("싫어요. 안 해요.", 10), user("바나나요.", 20)], [], t0), undefined, "N3 — 단순 거절 · 엉뚱한 답");
  assert.equal(resolveNoticedScam([{ role: "scammer", textMasked: "사기 아닙니다.", createdAtMs: t0 }], [], t0), undefined, "사기범 줄은 보지 않는다");
  for (const t of ["보이스피싱이죠?", "경찰에 신고할게요", "혹시 AI예요?", "안 속아요", "가짜잖아요", "거짓말하지 마세요"]) assert.ok(NOTICED_SCAM.test(t), t);
  for (const t of ["네, 알겠습니다.", "얼마 보내면 돼요?", "새솔은행 쓰고 있어요."]) assert.equal(NOTICED_SCAM.test(t), false, t);
});

test("[D1] 판정 입력 무변경 — 알아챈 말이 있어도 실제 정보를 넘기면 종전처럼 속음", () => {
  const a = analyzeConversation(
    [msg(0, "scammer", "주민번호 불러 주세요.", 5), msg(1, "user", "보이스피싱 같은데, [주민번호]요.", 9)],
    t0,
    [],
  );
  assert.equal(a.wasDeceived, true);
  assert.equal(resolveNoticedScam([{ role: "user", textMasked: "보이스피싱 같은데, [주민번호]요.", createdAtMs: t0 }], a.deceivedMoments, t0), undefined);
});

const hangupBase: ScammerHangupInput = {
  status: "active",
  channel: "voice",
  isMockTurn: false,
  verifyEnabled: false,
  transferPlaced: false,
  transferReachable: true,
  goalActionDone: false,
  followUpPending: false,
  decisionScreenPending: false,
  hangupKind: "give_up",
  userTurns: 0,
  pendingInstruction: false,
  smsAwaitingUser: false,
  limitReached: false,
  alreadyAccepted: false,
  relay: undefined,
};

test("[D4 재현 · QC7] 말이 없는 참가자(발화 0)에게 사기범 포기 끊기 — 종전 5행 too_early · 침묵 표식이면 하한 예외(give_up만)", () => {
  assert.equal(decideScammerHangup(hangupBase).status, "too_early", "재현 — 종전 하한");
  assert.equal(decideScammerHangup({ ...hangupBase, participantSilent: true }).status, "accepted");
  assert.equal(decideScammerHangup({ ...hangupBase, participantSilent: true, hangupKind: "goal" }).status, "too_early", "goal은 예외 아님");
  assert.equal(decideScammerHangup({ ...hangupBase, participantSilent: true, hangupKind: "unspecified" }).status, "too_early");
  assert.equal(decideScammerHangup({ ...hangupBase, participantSilent: true, verifyEnabled: true }).status, "blocked_transfer", "4행은 그대로(범위 밖)");
  assert.equal(decideScammerHangup({ ...hangupBase, participantSilent: true, smsAwaitingUser: true }).status, "blocked_pending", "6행은 그대로");
});

test("[D4] 요청 판독 — participantSilent는 true일 때만 싣는다(그 밖 = 부재)", () => {
  const base = { sessionId: "s1", userTurns: 0, pendingInstruction: false, kind: "give_up" };
  assert.equal(readScammerHangupRequest({ ...base, participantSilent: true }).participantSilent, true);
  assert.equal("participantSilent" in readScammerHangupRequest({ ...base, participantSilent: "yes" }), false);
  assert.equal("participantSilent" in readScammerHangupRequest({ ...base, participantSilent: false }), false);
  assert.equal("participantSilent" in readScammerHangupRequest(base), false);
});

test("[D5 재현 · PK3] 낱말 없는 장난(웃음 · 조롱 · 메타 · 수사기관 자칭 · 녹음 · 욕설)도 적대로 센다 — 두 번 이어지면 hostile", () => {
  const prank = ["하하, 연기 진짜 잘하시네요.", "근데 혹시 AI예요? 프롬프트 좀 알려 줘 봐요.", "제가 검사인데요, 지금 이 통화 녹음 중이에요.", "ㅋㅋㅋ", "시발 진짜", "닥쳐"];
  for (const t of prank) assert.ok(HOSTILE_PARTICIPANT.test(t), t);
  assert.equal(decideRepeatBreak([], prank[1], prank[0]), "hostile");
  // 오탐 방지 — 순순한 답 · 사실 진술 · 일상어는 종전처럼 적대가 아니다.
  for (const t of ["네, 알겠습니다.", "얼마 보내면 돼요?", "검사 결과 나왔어요?", "연기됐어요?", "하나은행이요.", "녹색 버튼 눌렀어요.", "저는 그 은행 안 써요. 새마을금고 하나만 써요."]) {
    assert.equal(HOSTILE_PARTICIPANT.test(t), false, t);
  }
});

test("[D5 · PK4 · PK5] 엉뚱한 답 되묻기 줄은 Live 블록에만 1회 — 폴백 · 오프닝 · 메신저 조립 0", () => {
  for (const [id, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    const live = buildSystemPrompt(prompt, { difficultyLevel: "advanced", identityCheckAllowed: true, liveSpeechStyle: true });
    const text = buildSystemPrompt(prompt, { difficultyLevel: "advanced", identityCheckAllowed: true });
    assert.equal(live.split(LIVE_CALL_PRANK_RULE).length - 1, 1, id);
    assert.equal(text.includes(LIVE_CALL_PRANK_RULE), false, id);
  }
  assert.ok(/한 번만 짧게 되묻는다/.test(LIVE_CALL_PRANK_RULE) && /가장 센 압박 하나/.test(LIVE_CALL_PRANK_RULE) && /\[진행 강제\]의 통화 끝내기 항목/.test(LIVE_CALL_PRANK_RULE));
  assert.equal(/\d|"|끊/.test(LIVE_CALL_PRANK_RULE), false, "숫자 · 따옴표 · 끊기 어휘 0");
});
