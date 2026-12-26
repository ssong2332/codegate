// 2026-12-22 사기범 인물 봇 — 화내는 · 끝내는 차례가 한 대답 늦던 것: 참가자 말에 대한 자동 대답의 **첫 신호에서 가로챈다**.
// `handleLiveMessage` 앞에 서는 문(`earlyMessageGate.ts`와 같은 꼴)이고, 인물 행동 값이 있는 통화에만 세운다(없으면 문 자체가 없다).
// 판정 · 전송 · 문면은 호출부(`GeminiVoiceSession`)가 준다. 실 키 프로브 순서: 입력 전사 → 첫 신호 → (지시 전송) → toolCallCancellation → interrupted → 빈 turnComplete → 지시 대답.
//
// | # | 상태 | If | Then |
// |---|---|---|---|
// | P1 | idle | 첫 신호(소리 · 출력 자막 · 도구 호출)가 참가자 말에 대한 대답이다(우리 텍스트 턴의 대답 아님 · 이 발화에 차례를 아직 안 보냄) | held — 붙잡는다 |
// | P2 | held | 누적 참가자 전사의 판정 = 화 · 끝 | 지시 차례를 바로 보내고 discarding(붙잡은 것 버림) |
// | P3 | held | 전사는 있는데 판정 없음 · 끝/끊김 신호 · 전사 없이 `PREEMPT_HOLD_MS` 지남 | 받은 순서 그대로 흘려보낸다(open) — 턴 경계 판정이 안전망 |
// | P4 | discarding | 버린 대답의 소리 · 자막 · 도구 | 버린다(도구 실행 0 · 취소 통보가 없으면 `STALE_TOOL_ANSWER_MS` 뒤 거절로 답한다 — G390) |
// | P5 | discarding → closing | `interrupted` | 뒤따르는 빈 마감까지 버린다. closing에서 소리 · 도구가 오면 그것은 지시 대답이다 |
// | P6 | discarding · closing | `turnComplete` | idle(다음 대답 = 지시 대답) |
//
// 끝 차례 취소(서버가 끊기를 승인하기 전 · 끝 차례를 보낸 뒤 참가자 전사가 더 옴). 반이중이라 사기범 소리가 나는 동안은 마이크를 보내지 않고,
// 버리는 동안은 재생이 없다 — 이 구간의 전사는 반향이 아니라 참가자 말이다.
// | # | If | Then |
// |---|---|---|
// | U1 | 끊기가 이미 승인됐다(래치) | 되돌리지 않는다 |
// | U2 | 더 온 말이 맞장구 · 문장부호뿐("네" · "음" · "어") | 끝 차례 유지 |
// | U3 | 합친 전사의 판정이 여전히 끝 | 유지(다시 보내지 않는다) |
// | U4 | 합친 전사의 판정이 끝이 아니다 | 취소 — 호출부가 표시를 되돌리고, 이 대답의 포기 end_call은 서버 없이 거절한다. 끝 대답은 아래 X행 |
//
// U4 뒤 끝 대답 처리(2026-12-23 — "싫어요" / "아니 할게요"에 취소하고도 "알아서 하십시오."가 나갔다). 이어 가라는 차례(resume)를 보내 끝 대답을 끊는다.
// 서버가 끊김을 확실히 주는 조건(생성 중 = 첫 신호가 온 뒤)에서만 보낸다 — P2와 같은 조건이라 앞 자동 대답의 끊김과도 섞이지 않는다.
// | # | 취소 때 끝 차례 · 대답 | Then |
// |---|---|---|
// | X1 | 차례가 아직 큐에 있다(안 나감) | 호출부의 withdraw로 끝 — resume 0 |
// | X2 | 나갔고 대답이 아직 안 옴(앞 대답을 버리는 중 포함) | 대답의 첫 신호에서 resume · 그 대답은 P4 ~ P6으로 버림 |
// | X3 | 대답이 이미 전달 중 | 바로 resume · 호출부가 예약 재생 · 안 올린 자막을 버림(이미 난 소리는 되돌리지 못한다) |
// | X4 | 대답이 이미 마감 | 호출부는 그 마감에서 화면 포기 끊기를 이미 요청했다(승인되면 끊김 · 되돌리지 않음 · `cancelEnd`는 false). 문 단독으로는 자막 0 마감 뒤 취소도 다음 대답에서 resume(X2) |
// | X5 | 끊기 요청(end_call)이 이미 호출부로 갔다 | 유지(U1 — 서버 승인은 되돌리지 못한다) |
// | X6 | resume 대기 중 빈 마감이 지나가거나 다른 차례를 보냄 | 대기 유지 — 다음 대답을 끊는다(내용이 올 때만 동작 = 침묵 0). 해제 = resume 전송 · 턴 경계 · 초기화 |
// 2026-12-23 운영 1판 — 지시문으로 못 막은 둘을 코드가 막는다.
// | # | If(취소 뒤) | Then |
// |---|---|---|
// | R1 | 앱 끝 차례가 아직 없다 | 모델의 give_up은 서버 없이 거절(`declinesGiveUp`). 새 거절 · 장난 **한 번 · 대답 마감 · 턴 경계로 풀리지 않는다**. 푸는 것 = 앱 판정표의 끝 차례 · `releases`(자금 소진 선언 · 판정표가 못 세는 거절이 둘째로 옴) · goal · 만 14세 미만 · 침묵 끝내기 신호 뒤는 막지 않는다 |
// | R4 | 참가자 말에 대한 대답이 막힌 give_up을 불렀다(`overrules`) | 도구는 넘기지 않고 이어 가라는 차례를 보내 그 대답을 버린다(X3과 같은 길 · 침묵 0) · 끝말 소리가 아직 안 났으면 버리고(저장 0), 났으면(`heard`) 두고 저장한다. 우리가 보낸 차례(화 · 넛지 · 이 이어 가기)의 대답은 건드리지 않고 R1의 도구 거절 — 되풀이 0 |
// | R2 | 덧붙인 말이 따르는 뜻(`follows`) ∧ 합성 스트림 있음(`appLine`) ∧ 이 연결에서 처음 | 지시 대답의 자막 · 도구를 버리고 앱 대사를 자막 자리에 1번 넣는다(소리 · 저장 · 마이크 · 침묵 확인 = 평소 사기범 대사의 길) |
// | R3 | 화내는 차례를 앱 대사로 말한다(`sayNext` · 실제 전송 지점에서 무장) | R2와 같은 바꿔치기 · R2의 1회 제한과 무관 |
// 취소 뒤 다시 거절하면 턴 경계 · 첫 신호 판정이 다시 정한다(한 번 = 끝 아님 · 판정표 C). 대답이 끝내 안 오면 침묵 확인(호출부가 취소 · resume 때 건다 — 뒤따르는 전사 조각이 다시 풀 수 있다).

export const PREEMPT_HOLD_MS = 300;
export const STALE_TOOL_ANSWER_MS = 1000;

export type PreemptTurn = "anger_refusal" | "anger_prank" | "end";
export type PreemptToolCall = { id?: string; name?: string; args?: unknown };
export type PreemptMessage = {
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: { parts?: readonly { inlineData?: unknown; thought?: boolean }[] };
  };
  toolCall?: { functionCalls?: PreemptToolCall[] };
  toolCallCancellation?: { ids?: string[] };
};

export type CharacterPreemptDeps = {
  forward: (message: PreemptMessage) => void;
  latched: () => boolean;
  /** 지금 참가자 발화까지의 판정(보낼 차례가 없으면 null). */
  judge: (utterance: string) => PreemptTurn | null;
  send: (turn: PreemptTurn, utterance: string) => void;
  /** 합친 발화로도 끝 차례인가. `committed` = 그 발화가 이미 호출부 이력에 올라 있다(턴 경계에서 연 끝 차례). */
  stillEnds: (utterance: string, committed: boolean) => boolean;
  /** 표시를 되돌리고 안 나간 끝 차례는 뺀다. 끝 차례가 이미 모델에 나갔으면 true. */
  cancelEnd: (committed: boolean) => boolean;
  /** 이미 전달 중인 끝 대답의 예약 재생 · 안 올린 자막을 버린다. */
  cutReply: () => void;
  /** 덧붙인 말이 따르겠다는 뜻인가. */
  follows: (added: string) => boolean;
  /** 취소 뒤 새 말이 다시 응하지 않는 말인가(앱 대사를 거둔다). */
  refusesAgain: (words: string) => boolean;
  /** 앱 끝 차례 없이도 모델의 give_up을 다시 열 말인가. `previous` = 앞 사기범 턴 경계의 참가자 말(취소 뒤). */
  releases: (words: string, previous: string) => boolean;
  /** 지금 온 도구 호출에 서버에 보내지 않을 포기 끊기가 있는가. */
  overrules: (calls: PreemptToolCall[]) => boolean;
  /** 이번 대답의 소리가 이미 났는가. */
  heard: () => boolean;
  /** 이미 난 대답은 자르지 않고 저장 버퍼에 남긴다. */
  keepReply: () => void;
  /** 앱이 대신 말할 대사 · 말할 길(합성 스트림)이 없으면 null. */
  appLine: () => string | null;
  /** 끝 지시를 거두고 차례를 바로 보낸다 — `line`이 있으면 "그대로 말하라", 없으면 이어 가라. */
  resume: (line: string | null) => void;
  declineTools: (calls: PreemptToolCall[]) => void;
  /** Live 자체 음성(`nativeVoice.ts`) — 있으면 앱 대사를 자막 자리에 넣지 않고 모델이 말하는 소리 · 자막을 대조하며 그대로 통과시킨다. */
  verbatim?: (line: string) => { push: (chunk: string) => { text: string; mismatch: boolean; extra: boolean }; said: () => boolean };
  /** 모델이 지정 문장과 다르게 갔거나 말하지 않았다 — 호출부가 소리를 끊고 종전 지시를 한 번 보낸다. */
  unspoken?: () => void;
};

const BACKCHANNEL_ONLY = /^(?:[\s.,!?~…]|네|예|넵|응|음|어|아|그)*$/;

export function createCharacterPreempt(deps: CharacterPreemptDeps) {
  let phase: "idle" | "held" | "open" | "discarding" | "closing" = "idle";
  let held: PreemptMessage[] = [];
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  const toolTimers = new Set<ReturnType<typeof setTimeout>>();
  const cancelledToolIds = new Set<string>();
  /** 마지막 비어 있지 않은 사기범 턴 경계 뒤의 참가자 말(빈 마감이 전사를 flush해도 남는다). */
  let utterance = "";
  /** 이 발화에 차례를 이미 보냈다 — 경계 판정이 같은 지시를 또 보내지 않는다. */
  let delivered = false;
  /** 다음 대답이 우리가 보낸 텍스트 턴(오프닝 · 넛지 · 지시)에 대한 것이다. */
  let ownTurn = false;
  type PendingEnd = { committed: boolean; base: string; since: string; replying: boolean; requested: boolean };
  let pendingEnd: PendingEnd | null = null;
  /** R1 — 취소 뒤 새 말(이번 발화분). null = 막는 중이 아니다. */
  let heldWords: string | null = null;
  let previousWords = "";
  /** R2 — 취소를 만든 덧붙인 말 · 다음 대답에 넣을 대사 · 지금 바꿔치기 중 · 이미 썼다. */
  let added = "";
  let say: string | null = null;
  let swapping = false;
  let lineUsed = false;
  /** 자체 음성 — 지금 대조 중인 대사 · 문장 뒤 덧붙임을 버리는 중. */
  let check: ReturnType<NonNullable<CharacterPreemptDeps["verbatim"]>> | null = null;
  let trailing = false;
  /** X2 — 취소한 끝 대답의 첫 신호를 기다린다. */
  let cutNext = false;

  const clearHold = () => {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
  };
  const hasAudio = (m: PreemptMessage) => Boolean(m.serverContent?.modelTurn?.parts?.some((p) => p.inlineData && !p.thought));
  const hasTool = (m: PreemptMessage) => Boolean(m.toolCall?.functionCalls?.length);
  const hasContent = (m: PreemptMessage) => hasTool(m) || hasAudio(m) || Boolean(m.serverContent?.outputTranscription?.text);

  const forward = (m: PreemptMessage) => {
    // R4
    if (heldWords !== null && !ownTurn && m.toolCall?.functionCalls && !deps.latched() && deps.overrules(m.toolCall.functionCalls)) {
      added = ""; // 앱 대사는 쓰지 않는다
      (deps.heard() ? deps.keepReply : deps.cutReply)();
      resume();
      return discard(m);
    }
    if (hasContent(m)) phase = "open";
    if (m.serverContent?.turnComplete) {
      phase = "idle";
      ownTurn = false;
    }
    if (pendingEnd) {
      if (hasContent(m)) pendingEnd.replying = true;
      if (m.toolCall?.functionCalls?.some((c) => c.name === "end_call")) pendingEnd.requested = true;
      // X4 — 마감됐거나 끊긴 대답은 지금 끊을 것이 없다(뒤에 취소하면 X2).
      if (m.serverContent?.turnComplete || m.serverContent?.interrupted) pendingEnd.replying = false;
    }
    deps.forward(m);
  };
  const release = () => {
    clearHold();
    const queued = held;
    held = [];
    phase = "open";
    queued.forEach(route); // R4가 도중에 버리기로 바꾸면 남은 것도 버린다
  };
  const discard = (m: PreemptMessage) => {
    const calls = m.toolCall?.functionCalls ?? [];
    if (calls.length > 0) {
      const timer = setTimeout(() => {
        toolTimers.delete(timer);
        const alive = calls.filter((c) => !(c.id && cancelledToolIds.has(c.id)));
        if (alive.length > 0) deps.declineTools(alive);
      }, STALE_TOOL_ANSWER_MS);
      toolTimers.add(timer);
    }
    if (m.serverContent?.interrupted) phase = "closing";
    if (m.serverContent?.turnComplete) phase = "idle";
  };
  const resume = () => {
    cutNext = false;
    phase = "discarding";
    ownTurn = true;
    say = !lineUsed && deps.follows(added) ? deps.appLine() : null;
    if (say !== null) lineUsed = true;
    check = null;
    trailing = false;
    deps.resume(say);
  };
  const endVerbatim = () => {
    say = null;
    check = null;
    trailing = false;
  };
  const speak = (m: PreemptMessage) => {
    check ??= deps.verbatim!(say!);
    const calls = m.toolCall?.functionCalls ?? [];
    if (calls.length > 0) deps.declineTools(calls);
    const sc = m.serverContent;
    if (!sc) return;
    const chunk = sc.outputTranscription?.text;
    let text = "";
    let drop = trailing;
    if (chunk && !trailing) {
      const step = check.push(chunk);
      if (step.mismatch) {
        endVerbatim();
        phase = "discarding";
        ownTurn = true;
        deps.unspoken?.();
        return discard(m);
      }
      text = step.text;
      trailing = step.extra;
      drop = step.extra && !text.trim(); // 문장 끝과 덧붙임이 한 조각이면 그 조각의 소리는 둔다(추정: 문장 꼬리가 실려 있다)
    }
    const ended = Boolean(sc.turnComplete || sc.interrupted);
    const silent = ended && !check.said();
    if (ended) endVerbatim();
    const rest = { ...sc, outputTranscription: text ? { text } : undefined, ...(drop ? { modelTurn: undefined } : {}) };
    if (Object.values(rest).some((v) => v !== undefined)) forward({ serverContent: rest });
    if (silent) {
      ownTurn = true;
      deps.unspoken?.();
    }
  };
  const swap = (m: PreemptMessage) => {
    if (deps.verbatim) {
      if (!hasContent(m) && !m.serverContent?.turnComplete) return forward(m);
      return speak(m);
    }
    if (say !== null) {
      // 대답이 빈 마감이어도 대사는 넣는다(침묵 0). 그 밖의 신호(취소 통보 등)는 그대로.
      if (!hasContent(m) && !m.serverContent?.turnComplete) return forward(m);
      forward({ serverContent: { outputTranscription: { text: say } } });
      say = null;
      swapping = true;
    }
    const calls = m.toolCall?.functionCalls ?? [];
    if (calls.length > 0) deps.declineTools(calls);
    if (m.serverContent?.turnComplete || m.serverContent?.interrupted) swapping = false;
    const rest = { ...m.serverContent };
    delete rest.outputTranscription; // 모델 자막은 버린다 — 소리 조각 · 마감은 턴 진행 판정에 필요하다
    if (Object.keys(rest).length > 0) forward({ serverContent: rest });
  };
  /** 참가자 새 말 — 아직 안 넣은 대사 거두기 · R1 해제(`releases`). */
  const noteAfterCancel = (text: string) => {
    if (heldWords === null) return;
    added += text;
    heldWords += text;
    if (deps.refusesAgain(heldWords)) say = null;
    if (deps.releases(heldWords, previousWords)) heldWords = null;
  };
  const route = (m: PreemptMessage) => {
    if (phase === "closing" && (hasAudio(m) || hasTool(m))) phase = "idle"; // P5 — 지시 대답 시작
    if (phase === "discarding" || phase === "closing") return discard(m);
    if (say !== null || swapping) return swap(m);
    if (cutNext && hasContent(m) && !deps.latched()) {
      resume(); // X2
      return discard(m);
    }
    if (phase === "held") {
      held.push(m);
      if (m.serverContent?.turnComplete || m.serverContent?.interrupted) release();
      return;
    }
    if (phase === "idle" && hasContent(m) && !ownTurn && !delivered && !deps.latched()) {
      phase = "held"; // P1
      held = [m];
      if (utterance.trim()) judgeHeld();
      else holdTimer = setTimeout(release, PREEMPT_HOLD_MS);
      return;
    }
    forward(m);
  };
  const judgeHeld = () => {
    const turn = deps.latched() ? null : deps.judge(utterance);
    if (!turn) {
      release(); // P3
      return;
    }
    clearHold();
    delivered = true;
    if (turn === "end") {
      heldWords = null;
      pendingEnd = { committed: false, base: utterance, since: "", replying: false, requested: false };
    }
    phase = "discarding";
    ownTurn = true;
    deps.send(turn, utterance);
    const queued = held;
    held = [];
    queued.forEach(route);
    // 붙잡을 때 이미 마감까지 들어 있었던 경우는 route가 idle로 돌려놓는다.
  };
  const onInput = (text: string) => {
    if (!text.trim()) return;
    utterance += text;
    noteAfterCancel(text);
    if (phase === "held") return judgeHeld();
    if (!pendingEnd || pendingEnd.requested || deps.latched()) return; // U1 · X5
    pendingEnd.since += text;
    if (BACKCHANNEL_ONLY.test(pendingEnd.since)) return; // U2
    const merged = pendingEnd.committed ? `${pendingEnd.base} ${utterance}` : utterance;
    if (deps.stillEnds(merged, pendingEnd.committed)) return; // U3
    const { committed, replying, since: pendingSince } = pendingEnd; // U4
    pendingEnd = null;
    utterance = merged;
    delivered = false;
    added = pendingSince;
    heldWords = "";
    previousWords = "";
    ownTurn = false;
    if (!deps.cancelEnd(committed)) return; // X1
    if (!replying) {
      cutNext = true; // X2
      return;
    }
    deps.cutReply(); // X3
    resume();
  };

  return {
    message(m: PreemptMessage) {
      if (m.toolCallCancellation) {
        for (const id of m.toolCallCancellation.ids ?? []) cancelledToolIds.add(id);
        deps.forward(m);
        return;
      }
      const sc = m.serverContent;
      const input = sc?.inputTranscription;
      if (!input) return route(m);
      // 참가자 전사는 붙잡지 않는다 — 먼저 넘기고 나머지만 문을 지난다.
      deps.forward({ serverContent: { inputTranscription: input } });
      onInput(input.text ?? "");
      const rest = { ...sc, inputTranscription: undefined };
      if (m.toolCall || Object.values(rest).some((v) => v !== undefined)) route({ toolCall: m.toolCall, serverContent: rest });
    },
    /** 타이핑 전송도 참가자 발화다. */
    typed(text: string) {
      utterance += text;
      noteAfterCancel(text);
    },
    clientTurnSent() {
      ownTurn = true;
    },
    /** R3 — 다음 대답의 자막 · 도구를 버리고 이 대사를 넣는다. */
    sayNext(line: string) {
      say = line;
      check = null;
      trailing = false;
    },
    /** 턴 경계가 연 끝 차례(안전망) — 같은 취소 규칙을 쓴다. */
    endStarted(base: string) {
      heldWords = null;
      pendingEnd = { committed: true, base, since: "", replying: false, requested: false };
    },
    /** 비어 있지 않은 사기범 턴 경계 — 이 발화를 호출부 이력으로 넘긴다. */
    takeBoundary() {
      const taken = { utterance, delivered };
      utterance = "";
      delivered = false;
      pendingEnd = null;
      if (heldWords?.trim()) {
        previousWords = heldWords; // R1 — 막는 것은 유지 · 발화만 새로
        heldWords = "";
      }
      cutNext = false;
      return taken;
    },
    declinesGiveUp: (reason: string | undefined, ctx: { under14: boolean; silent: boolean }) =>
      reason === "give_up" && heldWords !== null && !ctx.under14 && !ctx.silent,
    busy: () => phase === "held" || phase === "discarding" || phase === "closing",
    /** 재연결 · 통화 종료 — 붙잡은 것은 다음 연결로 넘기지 않는다. */
    reset() {
      clearHold();
      toolTimers.forEach(clearTimeout);
      toolTimers.clear();
      cancelledToolIds.clear();
      held = [];
      phase = "idle";
      utterance = "";
      delivered = false;
      ownTurn = false;
      pendingEnd = null;
      heldWords = null; // 새 연결의 모델에는 거둔 끝 지시가 없다
      added = "";
      say = null;
      swapping = false;
      cutNext = false;
      check = null;
      trailing = false;
    },
  };
}
