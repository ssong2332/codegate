// 2026-12-22 인물 봇 "첫 신호에서 가로채기" — 실 키 프로브(round2 r2run1 ~ 4)의 이벤트 순서를 문에 그대로 흘린다. 판정 · 문면 · 큐는 실제 모듈.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { createCharacterPreempt, PREEMPT_HOLD_MS, STALE_TOOL_ANSWER_MS, type PreemptMessage, type PreemptToolCall } from "./characterPreempt.ts";
import { INITIAL_CLIENT_TURN_QUEUE_STATE, stepClientTurnQueue } from "./clientTurnQueue.ts";
import { characterAngerLine, characterFollowsAlong, characterRefusesAgain, characterSayAngerText, nextCharacterTurn, spaceAfterSentence, type CharacterTurn, type ScammerBehavior } from "./stallRecovery.ts";
import { saidMinor } from "./participantContext.ts";

const ARMED: ScammerBehavior = { angerArmed: true, prankAnger: true, endAfterRefusals: 3, closing: "thrown_line" };

const input = (text: string): PreemptMessage => ({ serverContent: { inputTranscription: { text } } });
const said = (text: string): PreemptMessage => ({ serverContent: { outputTranscription: { text } } });
const audio: PreemptMessage = { serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAAA" } }] } } };
const tool = (id: string, name: string): PreemptMessage => ({ toolCall: { functionCalls: [{ id, name, args: {} }] } });
const cancel = (id: string): PreemptMessage => ({ toolCallCancellation: { ids: [id] } });
const interrupted: PreemptMessage = { serverContent: { interrupted: true } };
const done: PreemptMessage = { serverContent: { turnComplete: true } };

/** 세션 컴포넌트 자리 — 이력 · 끝 차례 표시만 흉내 낸다(배선 글자는 아래 [배선]이 고정). `history`는 앞 발화. */
function harness(history: string[] = [], appLine: string | null = null, angerLine: string | null = null) {
  const turnTexts: string[] = [];
  const forwarded: PreemptMessage[] = [];
  const sent: CharacterTurn[] = [];
  const declined: PreemptToolCall[] = [];
  const lines: (string | null)[] = [];
  const state = { history: [...history], endSent: false, latched: false, cancelled: 0, cuts: 0, resumed: 0 };
  const turnsWith = (u: string, committed: boolean) => [...(committed ? state.history.slice(0, -1) : state.history), u];
  const gate = createCharacterPreempt({
    forward: (m) => forwarded.push(m),
    latched: () => state.latched,
    judge: (u) => nextCharacterTurn(turnsWith(u, false), ARMED, state.endSent),
    send: (turn, utterance) => {
      sent.push(turn);
      if (turn === "end") state.endSent = true;
      sendTurn(turn, utterance);
    },
    stillEnds: (u, committed) => nextCharacterTurn(turnsWith(u, committed), ARMED, false) === "end",
    cancelEnd: (committed) => {
      state.cancelled += 1;
      const wasSent = state.endSent;
      state.endSent = false;
      if (committed) state.history.pop();
      return wasSent;
    },
    cutReply: () => {
      state.cuts += 1;
    },
    follows: characterFollowsAlong,
    refusesAgain: characterRefusesAgain,
    appLine: () => appLine,
    resume: (line) => {
      lines.push(line);
      state.resumed += 1;
      gate.clientTurnSent(); // 세션의 sendClientTurn
    },
    declineTools: (calls) => declined.push(...calls),
  });
  /** 세션의 characterTurnFor + sendClientTurn — 화 대사 선택 · 무장은 실제 함수. */
  function sendTurn(turn: CharacterTurn, utterance: string) {
    const line = characterAngerLine(turn, angerLine, utterance, { hasStream: true, minor: saidMinor([...state.history, utterance], 2026, 1223) });
    turnTexts.push(line ? characterSayAngerText(line) : turn);
    gate.clientTurnSent();
    if (line) gate.sayNext(line);
  }
  const feed = (...messages: PreemptMessage[]) => messages.forEach((m) => gate.message(m));
  /** 전사가 아닌 것만 — 호출부가 실제로 재생 · 실행 · 기록하는 것. */
  const output = () => forwarded.filter((m) => !m.serverContent?.inputTranscription && !m.toolCallCancellation);
  return { gate, feed, forwarded, output, sent, declined, lines, state, sendTurn, turnTexts };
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
  assert.equal(h.gate.declinesGiveUp("give_up", { under14: false, silent: false }), true, "이 대답의 포기 end_call은 서버 없이 거절");
  // 2026-12-23 — 취소 뒤 첫 대답은 끝 지시의 대답이다. 종전 단언(그대로 통과)이 "알아서 하십시오."를 내보낸 결함이었다.
  h.feed(said("알아서 하십시오."), tool("t9", "end_call"), interrupted, done);
  assert.deepEqual(h.output(), []);
  assert.equal(h.state.resumed, 1);
  h.feed(audio, done);
  assert.deepEqual(h.output(), [audio, done]);
  assert.deepEqual(h.sent, ["end"], "합친 말은 따르는 말 — 새 지시 0");
  assert.equal(h.gate.takeBoundary().utterance, "싫어요. 아니, 할게요.");
  assert.equal(h.gate.declinesGiveUp("give_up", { under14: false, silent: false }), true, "2026-12-23 — 턴 경계로 풀리지 않는다");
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

// 2026-12-23 운영 2판(fv-h3vn c94d5a12) 612.9 ~ 616.6초 — "싫어요." → 끝 지시 → "아니 할게요." 취소 → 그런데 "알아서 하십시오." · end_call · 이어 말함.
test("[X2 운영 2판 재현] 입력 전사와 끝 대답 첫 자막이 같은 때 — 끝말 · 끊기 · 이어 말함 0 · resume 1회 · 새 대답만 통과", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), said("비공개 수사로"));
  h.feed(interrupted, done);
  h.feed({ serverContent: { inputTranscription: { text: " 아니 할게요." }, outputTranscription: { text: "알아서 " } } });
  h.feed(said("하십시오."), audio, tool("t1", "end_call"), said("본 사건은 비공개"), cancel("t1"), interrupted, done);
  assert.deepEqual(h.output(), [], "끝 대답 = 소리 · 자막 · 도구 · 마감 0");
  assert.equal(h.state.resumed, 1);
  assert.equal(h.state.cuts, 0);
  h.feed(said("네, 그럼"), audio, done);
  assert.deepEqual(h.output(), [said("네, 그럼"), audio, done]);
  assert.deepEqual(h.gate.takeBoundary(), { utterance: "싫어요. 아니 할게요.", delivered: false });
});

test("[X2] 앞 자동 대답을 버리는 중(끊김 전)에 취소 — 앞 대답의 끊김 뒤 오는 끝 대답도 버린다 · 끊김 0으로 끝까지 온 끝 대답은 마감에서 풀림", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio, input(" 아니 할게요."), interrupted, done);
  assert.equal(h.state.resumed, 0, "끝 대답의 첫 신호 전에는 안 보낸다");
  h.feed(said("알아서"), done);
  assert.equal(h.state.resumed, 1);
  h.feed(audio, done);
  assert.deepEqual(h.output(), [audio, done]);
});

test("[X3] 끝 대답이 전달 중 — 재생 · 안 올린 자막을 버리고 바로 resume · 남은 조각 0", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio, interrupted, done, said("알아서"));
  h.feed(input(" 아니 할게요."));
  assert.deepEqual([h.state.cuts, h.state.resumed], [1, 1]);
  h.feed(said(" 하십시오."), tool("t1", "end_call"), interrupted, done, audio, done);
  assert.deepEqual(h.output(), [said("알아서"), audio, done]);
});

test("[X1 · X5 · X6] 안 나간 차례 = withdraw만 · 끊기 요청이 이미 간 뒤 = 유지 · 빈 마감 · 새 차례 뒤에도 끝 대답은 버린다", () => {
  const queued = harness([REFUSE, REFUSE, "싫어요."]);
  queued.gate.takeBoundary();
  queued.gate.endStarted("싫어요."); // endSent = false → 큐에 있던 차례
  queued.feed(input("아니, 할게요."), audio, done);
  assert.deepEqual([queued.state.cancelled, queued.state.resumed], [1, 0]);
  assert.deepEqual(queued.output(), [audio, done]);

  const requested = harness([REFUSE, REFUSE]);
  requested.feed(input("싫어요."), audio, interrupted, done, tool("t1", "end_call"), input(" 아니 할게요."));
  assert.equal(requested.state.cancelled, 0, "X5");

  // X6 — 끊긴 턴의 빈 마감 · 다른 차례 전송으로 대기가 풀리면 다음 자동 대답(끝말일 수 있다)이 그대로 나간다.
  const kept = harness([REFUSE, REFUSE]);
  kept.feed(input("싫어요."), audio, interrupted, done, input(" 아니 할게요."), done);
  kept.gate.clientTurnSent();
  kept.feed(said("알아서"), interrupted, done, audio, done);
  assert.equal(kept.state.resumed, 1);
  assert.deepEqual(kept.output(), [done, audio, done]);
});

test("[X4] 자막 없이 마감한 끝 대답 뒤 취소 — 바로 보내지 않는다(resume 대답을 버리지 않게)", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio, interrupted, done, audio, done, input(" 아니 할게요."));
  assert.deepEqual([h.state.cuts, h.state.resumed], [0, 0]);
  h.feed(said("네"), interrupted, done, audio, done);
  assert.equal(h.state.resumed, 1);
  assert.deepEqual(h.output(), [audio, done, audio, done]);
});

test("[X4 끊긴 대답] 끝 대답이 끊긴 뒤 취소 — 재생 버리기 · 바로 보내기 0(빈 마감이 호출부에 가서 끊김 표시가 풀린다)", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio, interrupted, done, said("알아서"), interrupted, input(" 아니 할게요."), done);
  assert.deepEqual([h.state.cuts, h.state.resumed], [0, 0]);
  assert.deepEqual(h.output(), [said("알아서"), interrupted, done]);
});

test("[취소 뒤 다시 거절] resume 대답은 통과 · 경계에서 다시 판정(delivered 거짓)", () => {
  const h = harness([REFUSE, REFUSE]);
  h.feed(input("싫어요."), audio, input(" 아니 할게요."), input(" 아니다, 안 해요."), interrupted, done, said("알아서"), interrupted, done, audio, done);
  assert.equal(h.state.resumed, 1);
  assert.deepEqual(h.output(), [audio, done]);
  assert.equal(h.gate.takeBoundary().delivered, false);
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
  assert.ok(src.includes('if (preempt?.declinesGiveUp(endCallReason, { under14: participantState.sentUnder14 === true, silent: quietParticipantSilent(quietCheckState) })) {'));
  assert.ok(src.includes("const sent = characterEndTurnSent;\n"), "X1 — 지우기 전에 읽는다");
  assert.ok(src.includes('cutReply: () => {\n              stopAllPlayback();\n              stopSpeaking();\n'), "X3 — 재생");
  assert.ok(src.includes('scammerBuffer = "";\n              flushScammerTurn();\n            },'), "X3 — 안 올린 자막은 비운 뒤 초기화");
  assert.ok(src.includes("const text = line ? characterSayText(line) : CHARACTER_RESUME_TEXT;"));
});

// ── 2026-12-23 운영 1판(fv-h3vn 07fdfddd) — 지시문으로 못 막은 둘을 문이 막는다: 다시 응한 참가자를 모델 give_up이 끊음 · "아니 할게요" 직후 위협.
const LINE = "네, 알겠습니다. 그럼 이어서 안내드리겠습니다. 지금 통화 계속 가능하시죠?";
const OPEN = { under14: false, silent: false };
/** 거절 둘 → "싫어요."(끝 차례) → "아니 할게요" → 끝 대답 첫 신호 → 끊김 · 빈 마감. 운영 1판 소켓 순서 889.803 ~ 892.549. */
function cancelledEnd(appLine: string | null, added = " 아니 할게요.") {
  const h = harness(["아니요. 안 할래요.", "아뇨. 안 한다니까요."], appLine);
  h.feed(input("싫어요."), said("비공개 수사로 "), interrupted, done, input(added), said("마음대로 "), tool("e1", "end_call"), cancel("e1"), interrupted, done);
  return h;
}

test("[결함 1 재생] 취소 뒤 resume 대답이 마감해도, 새 거절 전까지 모델 give_up은 서버 없이 거절", () => {
  const h = cancelledEnd(null);
  assert.equal(h.state.resumed, 1);
  h.feed(audio, said("더 이상 진행이 어렵다면"), done);
  h.gate.takeBoundary(); // 892 ~ 897 — 비어 있지 않은 마감(종전에는 여기서 풀렸다)
  h.feed(input("네. 듣고 있어요. 말씀하세요."), audio, said("수사는 비공개로"), tool("e2", "end_call"));
  assert.equal(h.gate.declinesGiveUp("give_up", OPEN), true, "907.650");
  assert.equal(h.gate.declinesGiveUp("goal", OPEN), false, "goal은 막지 않는다");
  assert.equal(h.gate.declinesGiveUp("give_up", { under14: true, silent: false }), false, "만 14세 미만");
  assert.equal(h.gate.declinesGiveUp("give_up", { under14: false, silent: true }), false, "침묵 끝내기 신호 뒤");
});

test("[결함 1 해제] 새 거절 · 장난 · 자금 소진(마감 전 진행 중 발화 포함) · 앱 끝 차례 → 다시 모델 give_up 통과", () => {
  for (const again of ["아니요, 안 해요.", "네, 안 할게요.", "바나나 우유요.", "돈 없어요.", "싫어요."]) {
    const h = cancelledEnd(null);
    h.feed(audio, done);
    h.gate.takeBoundary();
    h.feed(input(again));
    assert.equal(h.gate.declinesGiveUp("give_up", OPEN), false, again);
  }
  for (const engaged of ["네.", "어떻게 하면 돼요?", "네, 그렇게 할게요."]) {
    const h = cancelledEnd(null);
    h.feed(audio, done);
    h.gate.takeBoundary();
    h.feed(input(engaged));
    assert.equal(h.gate.declinesGiveUp("give_up", OPEN), true, engaged);
  }
  const h = cancelledEnd(null);
  h.gate.endStarted("안 해요");
  assert.equal(h.gate.declinesGiveUp("give_up", OPEN), false, "앱이 끝내기로 함");
});

test("[결함 2 재생] 따르는 말 — 지시 대답의 자막 · 도구는 버리고 앱 대사 1번만 평소 길로 · 소리 · 마감은 통과", () => {
  const h = cancelledEnd(LINE);
  assert.deepEqual(h.lines, [LINE]);
  assert.deepEqual(h.output(), [], "버린 대답 = 소리 · 자막 · 도구 · 마감 0");
  const before = h.output().length;
  h.feed(audio, said("더 이상 진행이 어렵다면 조치하겠습니다."), tool("e3", "end_call"), audio, done);
  assert.deepEqual(h.output().slice(before), [said(LINE), audio, audio, done]);
  assert.deepEqual(h.declined.map((c) => c.id).filter((id) => id === "e3"), ["e3"], "도구는 실행하지 않고 거절");
  h.feed(input("네."), audio, said("감사합니다."), done);
  assert.deepEqual(h.output().slice(-3), [audio, said("감사합니다."), done], "다음 대답은 종전 그대로");
});

test("[결함 2] 통화당 1회 · 따르는 말이 아니면 · 합성 스트림 없으면 종전 resume", () => {
  const twice = cancelledEnd(LINE);
  twice.feed(audio, said("네"), done);
  twice.gate.takeBoundary();
  twice.gate.endStarted("싫어요.");
  twice.state.history.push("싫어요.");
  twice.state.endSent = true;
  twice.feed(input(" 아니 할게요."), said("x"));
  assert.deepEqual(twice.lines, [LINE, null]);
  assert.deepEqual(cancelledEnd(null).lines, [null], "스트림 없음");
  for (const added of [" 아니 그게 아니라 잠깐만요.", " 네 근데 안 할게요.", " 네, 안 할게요."]) {
    const h = cancelledEnd(LINE, added);
    assert.ok(!h.lines.includes(LINE), added);
  }
  for (const [added, follows] of [["아니 할게요", true], ["네, 듣고 있어요.", true], ["안 할게요", false], ["못 할게요", false], ["네, 안 할래요", false], ["알겠는데 경찰에 신고할게요", false]] as const) {
    assert.equal(characterFollowsAlong(added), follows, added);
  }
});

test("[결함 2] 지시 대답이 빈 마감이어도 대사는 나온다(침묵 0) · 대답 전에 새로 거절하면 대사를 쓰지 않는다", () => {
  const empty = cancelledEnd(LINE);
  const before = empty.output().length;
  empty.feed(done);
  assert.deepEqual(empty.output().slice(before), [said(LINE), done]);
  const refused = cancelledEnd(LINE);
  const n = refused.output().length;
  refused.feed(input(" 아니다, 안 해요."), audio, said("네"), done);
  assert.deepEqual(refused.output().slice(n), [audio, said("네"), done]);
});

test("[배선 2026-12-23] 대사는 인물 값 · 합성 스트림이 있을 때만 · 거절한 give_up은 침묵 확인을 다시 건다", () => {
  const src = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.ok(src.includes("appLine: () => (cloneTts ? (credentials.scammerResumeLine ?? null) : null),"));
  assert.ok(src.includes("characterSayText(line)"));
});

test("[전사 띄어쓰기] 문장 부호 뒤 조각만 띄운다 · 낱말 중간 · 숫자는 그대로", () => {
  assert.equal(spaceAfterSentence("싫어요.아니 할게요."), "싫어요. 아니 할게요.");
  assert.equal(spaceAfterSentence("네?뭐라고요"), "네? 뭐라고요");
  for (const same of ["아니 할게요.", "할 게요", "3.5만 원", "공공.0012", "네. 듣고 있어요."]) assert.equal(spaceAfterSentence(same), same);
});

const LINE_AFTER = "네, 알겠습니다. 지금 통화 괜찮으시죠?";
const ANGER = "지금 수사에 협조를 안 하시겠다는 겁니까!";

test("[화 대사 재생] 첫 신호 가로채기 · 턴 경계 안전망 — 모델 화 대답의 자막 · 도구는 버리고 앱 화 대사 1번만", () => {
  const h = harness(["아니요. 안 할래요."], null, ANGER);
  h.feed(input(REFUSE), said("장난치실"), interrupted, done);
  assert.deepEqual(h.turnTexts, [characterSayAngerText(ANGER)]);
  h.feed(audio, said("지금 장난치실 때가"), tool("t9", "end_call"), said(" 아닙니다"), done);
  assert.deepEqual(h.output(), [said(ANGER), audio, done]);
  assert.deepEqual(h.declined.map((c) => c.id), ["t9"]);
  // 안전망 — 문이 못 잡은 발화는 경계에서 새 차례를 보낸다. 그 대답도 앱 대사다.
  const n = harness(["아니요. 안 할래요."], null, ANGER);
  n.sendTurn("anger_refusal", REFUSE);
  n.feed(said("장난하십니까"), done);
  assert.deepEqual(n.output(), [said(ANGER), done]);
  n.feed(said("다음 대답"), done);
  assert.deepEqual(n.output().slice(2), [said("다음 대답"), done], "한 대답만 바꾼다");
});

test("[화 대사 예외] 질문 · 미성년 · 합성 스트림 없음 · 대사 없는 인물 · 장난 화 · 끝 = 모델이 말한다", () => {
  const ok = { hasStream: true, minor: false };
  assert.equal(characterAngerLine("anger_refusal", ANGER, "아뇨. 안 한다니까요.", ok), ANGER);
  for (const q of ["싫은데 누구세요?", "안 해요. 근데 그게 뭔데", "내가 왜요", "확인이 됩니까", "안 해. 뭐예요 이게", "왜 해야 돼요", "어디신데요", "뭘 해야 되는데요"]) {
    assert.equal(characterAngerLine("anger_refusal", ANGER, q, ok), null, q);
  }
  assert.equal(characterAngerLine("anger_refusal", ANGER, REFUSE, { hasStream: false, minor: false }), null);
  assert.equal(characterAngerLine("anger_refusal", ANGER, REFUSE, { hasStream: true, minor: true }), null);
  assert.equal(characterAngerLine("anger_refusal", null, REFUSE, ok), null);
  assert.equal(characterAngerLine("anger_prank", ANGER, REFUSE, ok), null);
  assert.equal(characterAngerLine("end", ANGER, REFUSE, ok), null);
  assert.equal(saidMinor(["저 고등학생인데요", "안 한다니까요"], 2026, 1223), true);
  assert.equal(saidMinor(["저 열두 살이에요"], 2026, 1223), true);
  assert.equal(saidMinor(["아니요 안 할래요", "저 대학생이에요"], 2026, 1223), false);
});

test("[화 대사 순서] 끼어들기 · 다음 거절 → 끝 · 취소 → 앱 이어가기 대사(1회 제한은 화 대사가 안 쓴다) → R1", () => {
  const h = harness(["아니요. 안 할래요."], LINE_AFTER, ANGER);
  h.feed(input(REFUSE), said("장난"), interrupted, done);
  h.feed(said("모델 화"), audio);
  h.feed(interrupted, done); // 화 대사 재생 중 끼어들기 — 끊김은 평소대로 호출부에 간다 · 대사 중복 0
  assert.deepEqual(h.output(), [said(ANGER), audio, interrupted, done]);
  h.state.history.push(h.gate.takeBoundary().utterance);
  h.feed(input("싫어요."), said("이 사건은"), interrupted, done);
  assert.equal(h.sent.at(-1), "end");
  h.feed(input("아니 할게요."), said("더 이상"), interrupted, done);
  assert.deepEqual(h.lines, [LINE_AFTER], "R2 대사는 그대로 남아 있다");
  h.feed(said("모델"), done);
  assert.deepEqual(h.output().slice(-2), [said(LINE_AFTER), done]);
  assert.equal(h.gate.declinesGiveUp("give_up", { under14: false, silent: false }), true);
});

test("[화 대사 순서] 지시 대답 전에 끊김이 와도 빈 마감에서 대사는 나온다(침묵 0)", () => {
  const h = harness(["아니요. 안 할래요."], null, ANGER);
  h.sendTurn("anger_refusal", REFUSE);
  h.feed(interrupted, done);
  assert.deepEqual(h.output(), [interrupted, said(ANGER), done]);
});

test("[되묻기] '네? 뭐라고요?'는 따르는 뜻이 아니다 — 종전 resume", () => {
  for (const t of ["네? 뭐라고요?", "네?", "예? 뭐요?", "뭐라고요 네", "네, 잘 안 들려요", "네 다시 한번 말해 주세요"]) {
    assert.equal(characterFollowsAlong(t), false, t);
  }
  for (const t of ["네, 뭐부터 하면 돼요?", "네, 어떻게 하면 돼요?", "네, 뭐라고 입력하면 돼요?", "아니 할게요.", "네, 듣고 있어요."]) {
    assert.equal(characterFollowsAlong(t), true, t);
  }
});

test("[배선 화 대사] 두 차례 길이 같은 선택 함수를 거치고, 실제 전송 지점에서만 무장한다", () => {
  const src = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.equal(src.split("characterTurnFor(turn, ").length - 1, 2);
  assert.match(src, /if \(angerLine && turn\.text === characterSayAngerText\(angerLine\)\) preempt\?\.sayNext\(angerLine\);/);
  assert.match(src, /minor: participantState\.sentUnder14 \|\| saidMinor\(\[\.\.\.callParticipantTexts, utterance\]/);
});
