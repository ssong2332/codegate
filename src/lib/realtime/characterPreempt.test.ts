// 2026-12-22 인물 봇 "첫 신호에서 가로채기" — 실 키 프로브(round2 r2run1 ~ 4)의 이벤트 순서를 문에 그대로 흘린다. 판정 · 문면 · 큐는 실제 모듈.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { createCharacterPreempt, PREEMPT_HOLD_MS, STALE_TOOL_ANSWER_MS, type PreemptMessage, type PreemptToolCall } from "./characterPreempt.ts";
import { INITIAL_CLIENT_TURN_QUEUE_STATE, stepClientTurnQueue } from "./clientTurnQueue.ts";
import { nextCharacterTurn, type CharacterTurn, type ScammerBehavior } from "./stallRecovery.ts";

const ARMED: ScammerBehavior = { angerArmed: true, prankAnger: true, endAfterRefusals: 3, closing: "thrown_line" };

const input = (text: string): PreemptMessage => ({ serverContent: { inputTranscription: { text } } });
const said = (text: string): PreemptMessage => ({ serverContent: { outputTranscription: { text } } });
const audio: PreemptMessage = { serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAAA" } }] } } };
const tool = (id: string, name: string): PreemptMessage => ({ toolCall: { functionCalls: [{ id, name, args: {} }] } });
const cancel = (id: string): PreemptMessage => ({ toolCallCancellation: { ids: [id] } });
const interrupted: PreemptMessage = { serverContent: { interrupted: true } };
const done: PreemptMessage = { serverContent: { turnComplete: true } };

/** 세션 컴포넌트 자리 — 이력 · 끝 차례 표시만 흉내 낸다(배선 글자는 아래 [배선]이 고정). `history`는 앞 발화. */
function harness(history: string[] = []) {
  const forwarded: PreemptMessage[] = [];
  const sent: CharacterTurn[] = [];
  const declined: PreemptToolCall[] = [];
  const state = { history: [...history], endSent: false, latched: false, cancelled: 0 };
  const turnsWith = (u: string, committed: boolean) => [...(committed ? state.history.slice(0, -1) : state.history), u];
  const gate = createCharacterPreempt({
    forward: (m) => forwarded.push(m),
    latched: () => state.latched,
    judge: (u) => nextCharacterTurn(turnsWith(u, false), ARMED, state.endSent),
    send: (turn) => {
      sent.push(turn);
      if (turn === "end") state.endSent = true;
      gate.clientTurnSent(); // 세션의 sendClientTurn
    },
    stillEnds: (u, committed) => nextCharacterTurn(turnsWith(u, committed), ARMED, false) === "end",
    cancelEnd: (committed) => {
      state.cancelled += 1;
      state.endSent = false;
      if (committed) state.history.pop();
    },
    declineTools: (calls) => declined.push(...calls),
  });
  const feed = (...messages: PreemptMessage[]) => messages.forEach((m) => gate.message(m));
  /** 전사가 아닌 것만 — 호출부가 실제로 재생 · 실행 · 기록하는 것. */
  const output = () => forwarded.filter((m) => !m.serverContent?.inputTranscription && !m.toolCallCancellation);
  return { gate, feed, forwarded, output, sent, declined, state };
}
const REFUSE = "그런 거 필요 없어요.";

test("[가로채기 · 화] 도구가 첫 신호(r2run1) — 지시 1회 · 도구 실행 0 · 버린 끊김 · 빈 마감은 호출부에 안 감 · 지시 대답만 통과", () => {
  const h = harness(["아니요. 안 할래요."]);
  h.feed(input(REFUSE), tool("t1", "send_prepared_sms"));
  assert.deepEqual(h.sent, ["anger_refusal"]);
  h.feed(cancel("t1"), interrupted, done);
  assert.deepEqual(h.output(), [], "버린 대답 = 소리 · 자막 · 도구 · 마감 0");
  h.feed(audio, said("아니, 지금"), done);
  assert.deepEqual(h.output(), [audio, said("아니, 지금"), done]);
  assert.deepEqual(h.gate.takeBoundary(), { utterance: REFUSE, delivered: true }, "발화는 이력에 한 번 · 경계에서 같은 지시 0");
});

test("[가로채기 · 끝] 자막이 첫 신호(r2run1 ③) — 버린 조각 기록 0 · 빈 마감 0 · 지시 대답의 end_call 1회", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("됐어요. 안 해요."), said("비협조적인 태도를 "));
  assert.deepEqual(h.sent, ["end"]);
  h.feed(interrupted, done, said("모든"), audio, tool("t2", "end_call"), done);
  assert.deepEqual(h.output(), [said("모든"), audio, tool("t2", "end_call"), done]);
});

test("[가로채기 · 한 메시지] 끊김과 빈 마감이 한 메시지 · 끊김 뒤 도구가 먼저 오는 지시 대답", () => {
  const h = harness([REFUSE]);
  h.feed(input(REFUSE), audio, { serverContent: { interrupted: true, turnComplete: true } }, tool("t3", "end_call"));
  assert.deepEqual(h.output(), [tool("t3", "end_call")]);
  const g = harness([REFUSE]);
  g.feed(input(REFUSE), audio, interrupted, tool("t4", "end_call"));
  assert.deepEqual(g.output(), [tool("t4", "end_call")], "closing에서 도구 = 지시 대답");
});

test("[평범한 대답] 무손실 통과 — 소리 · 자막 · 도구 · 마감 순서 그대로 · 지시 0", () => {
  const h = harness();
  const reply = [audio, said("네, 지금"), tool("t1", "send_prepared_sms"), said(" 확인"), audio, done];
  h.feed(input("네, 알겠어요."), ...reply);
  assert.deepEqual(h.output(), reply);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.gate.takeBoundary(), { utterance: "네, 알겠어요.", delivered: false });
});

test("[입력 전사와 첫 신호가 한 메시지] 전사를 먼저 넘기고 그 발화로 판정", () => {
  const h = harness([REFUSE]);
  h.feed({ serverContent: { inputTranscription: { text: REFUSE }, outputTranscription: { text: "네" } } });
  assert.deepEqual(h.sent, ["anger_refusal"]);
  assert.equal(h.forwarded.length, 1);
  assert.deepEqual(h.output(), []);
});

test("[우리 턴의 대답] 오프닝 · 넛지 · 지시에 대한 대답은 붙잡지 않는다", () => {
  const h = harness([REFUSE]);
  h.gate.clientTurnSent();
  h.feed(input(REFUSE), audio);
  assert.deepEqual(h.output(), [audio]);
  assert.deepEqual(h.sent, []);
  h.feed(done, input(REFUSE), audio);
  assert.deepEqual(h.sent, ["anger_refusal"], "그 마감 뒤 자동 대답은 다시 가로챈다");
});

test("[버린 도구] 취소 통보가 없으면 상한 뒤 거절로 답한다 · 통보가 오면 답 0 · 실행은 어느 쪽도 0", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const h = harness([REFUSE]);
    h.feed(input(REFUSE), tool("t1", "send_prepared_sms"), tool("t2", "end_call"), cancel("t2"));
    mock.timers.tick(STALE_TOOL_ANSWER_MS);
    assert.deepEqual(h.declined.map((c) => c.id), ["t1"]);
    assert.deepEqual(h.output(), []);
  } finally {
    mock.timers.reset();
  }
});

test("[끊기지 않는 서버] 버린 대답이 끝까지 가서 마감(interrupted 0) → 그 다음이 지시 대답", () => {
  const h = harness([REFUSE]);
  h.feed(input(REFUSE), audio, said("계속"), done, audio, done);
  assert.deepEqual(h.output(), [audio, done]);
});

test("[전사 늦음] 상한 안에 오면 가로채고, 넘기면 그대로 흘려보내 턴 경계 안전망(지시 0 · delivered 거짓)", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const h = harness([REFUSE]);
    h.feed(audio);
    assert.deepEqual(h.output(), [], "붙잡음");
    h.feed(input(REFUSE));
    assert.deepEqual(h.sent, ["anger_refusal"]);

    const late = harness([REFUSE]);
    late.feed(audio, said("네"));
    mock.timers.tick(PREEMPT_HOLD_MS);
    assert.deepEqual(late.output(), [audio, said("네")], "받은 순서 그대로");
    late.feed(input(REFUSE), done);
    assert.deepEqual(late.sent, [], "문은 뒤늦게 보내지 않는다");
    assert.deepEqual(late.gate.takeBoundary(), { utterance: REFUSE, delivered: false }, "경계 판정이 한 번 연다");
  } finally {
    mock.timers.reset();
  }
});

test("[취소] '싫어요' / '아니, 할게요' — 끝 차례 취소 1회 · 합친 전사 · 뒤이은 자동 대답은 통과", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio);
  assert.deepEqual(h.sent, ["end"]);
  h.feed(interrupted, done, input(" 아니, 할게요."));
  assert.equal(h.state.cancelled, 1);
  assert.equal(h.state.endSent, false);
  assert.equal(h.gate.endRevoked(), true, "이 대답의 포기 end_call은 서버 없이 거절");
  h.feed(audio, done);
  assert.deepEqual(h.output(), [audio, done]);
  assert.deepEqual(h.sent, ["end"], "합친 말은 따르는 말 — 새 지시 0");
  assert.equal(h.gate.takeBoundary().utterance, "싫어요. 아니, 할게요.");
  assert.equal(h.gate.endRevoked(), false);
});

test("[취소 판정표] 맞장구 · 여전히 거절 · 승인 뒤 = 끝 유지", () => {
  for (const more of [" 네.", " 음…", " 네 네"]) {
    const h = harness([REFUSE, REFUSE]);
    h.feed(input("싫어요."), audio, input(more));
    assert.equal(h.state.cancelled, 0, `U2 ${more}`);
  }
  const refusing = harness([REFUSE, REFUSE]);
  refusing.feed(input("싫어요."), audio, input(" 안 한다고요."));
  assert.equal(refusing.state.cancelled, 0, "U3");
  assert.deepEqual(refusing.sent, ["end"]);
  const approved = harness([REFUSE, REFUSE]);
  approved.feed(input("싫어요."), audio);
  approved.state.latched = true;
  approved.feed(input(" 아니, 할게요."));
  assert.equal(approved.state.cancelled, 0, "U1");
  // "네, 할게요"는 맞장구만이 아니다.
  const yes = harness([REFUSE, REFUSE]);
  yes.feed(input("싫어요."), audio, input(" 네, 할게요."));
  assert.equal(yes.state.cancelled, 1);
});

test("[취소 · 턴 경계가 연 끝 차례] 이력에 올린 발화를 되돌려 합친다 · 평범한 말이 안 오면 유지", () => {
  const h = harness([REFUSE, REFUSE, "싫어요."]);
  h.gate.takeBoundary();
  h.state.endSent = true;
  h.gate.endStarted("싫어요.");
  h.gate.clientTurnSent();
  h.feed(input("아니, 할게요."));
  assert.equal(h.state.cancelled, 1);
  assert.deepEqual(h.state.history, [REFUSE, REFUSE]);
  assert.equal(h.gate.takeBoundary().utterance, "싫어요. 아니, 할게요.");
});

test("[초기화] 재연결 · 통화 종료 — 붙잡은 것 · 타이머 · 발화가 다음 연결로 새지 않는다", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const h = harness([REFUSE]);
    h.feed(audio);
    h.gate.reset();
    mock.timers.tick(PREEMPT_HOLD_MS + STALE_TOOL_ANSWER_MS);
    assert.deepEqual(h.output(), []);
    assert.equal(h.gate.busy(), false);
    const d = harness([REFUSE]);
    d.feed(input(REFUSE), tool("t1", "send_prepared_sms"));
    d.gate.reset();
    mock.timers.tick(STALE_TOOL_ANSWER_MS);
    assert.deepEqual(d.declined, []);
    d.feed(input("네, 알겠어요."), audio);
    assert.deepEqual(d.output(), [audio], "버림 상태도 풀렸다");
  } finally {
    mock.timers.reset();
  }
});

test("[큐] preempt는 응답 대기 · 보류분이 있어도 바로 보내고 보류분은 남긴다", () => {
  const turn = { kind: "silence" as const, text: "지시" };
  const pending = { kind: "silence" as const, text: "넛지" };
  const step = stepClientTurnQueue({ ...INITIAL_CLIENT_TURN_QUEUE_STATE, awaitingSince: 1, pending: [pending], afterInterrupt: true }, { type: "preempt", turn, nowMs: 5 });
  assert.deepEqual(step.send, turn);
  assert.deepEqual(step.state, { ...INITIAL_CLIENT_TURN_QUEUE_STATE, awaitingSince: 5, pending: [pending] });
});

test("[배선] 인물 통화만 문을 세운다 · 인물 없는 통화 = 종전 처리 함수 그대로 · 초기화 · 끊긴 끝말 마감에서 화면 끊기 0", () => {
  const src = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.ok(src.includes("if (scammerBehavior) {\n          const turnsWith"), "세우는 조건");
  assert.equal(src.split("createCharacterPreempt({").length - 1, 1);
  assert.ok(src.includes("createEarlyMessageGate<LiveServerMessageLike>(preempt ? preempt.message : handleLiveMessage);"));
  assert.equal(src.split("preempt?.reset();").length - 1, 2, "재연결 · 정리");
  assert.ok(src.includes("endReplyCut = characterEndTurnSent && !sc.turnComplete;"));
  assert.ok(src.includes("if (endReplyCut) return;"));
  assert.ok(src.includes('if (preempt?.endRevoked() && readEndCallReasonArg(call.args) === "give_up") {'));
});
