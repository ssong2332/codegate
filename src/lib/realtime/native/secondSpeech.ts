// 2026-12-24 — 이음매 문(자체 음성 통화만 · `nativeVoice.ts`와 같이 값 import 0).
// 모델은 도구 응답을 받으면 하던 말을 끝낸 뒤 새 말을 하나 더 만든다. 그 첫 글 조각은 앞 문장 끝에 **공백 없이** 붙어 온다
// (**추정** — 문서에 없는 모양. 실통화 8판: 문장 끝 100곳 중 18곳, 모두 도구 응답 뒤). 자를 때는 그 자리에서 대답을 마감하고
// 서버의 진짜 턴 끝까지 오는 글 · 소리 · 도구를 버린다. 모양이 바뀌면 둘째 말이 다시 들릴 뿐 통화는 안 깨진다.
//
// 버리기가 풀리는 때(Q · C행은 **추정** — 기록에 없다):
// | # | If | Then |
// |---|---|---|
// | E | 진짜 `turnComplete` | 풀림. 앱에는 다시 세지 않고 보류 큐에만 알린다 |
// | I | `interrupted`(참가자가 말했다) | 뒤따르는 빈 턴 끝까지 삼킨다 · 그 전에 내용이 오면 새 대답 |
// | Q | 참가자 말(또는 앱 차례) 뒤에 모델 내용이 `SEAM_QUIET_MS` 넘게 끊겼다 다시 온다 | 새 대답으로 본다 |
// | C | 아무 경계도 없이 `SEAM_CAP_MS` | 풀림(보류 큐가 갇히지 않게) |
//
// 자르기 전에도 턴 끝을 못 볼 수 있다(서버가 멈춤 · 가로채기가 삼킴). 새 대답의 첫 글도 공백 없이 시작하므로, 도구 응답 뒤에
// 앱 차례를 보냈거나 참가자 말 뒤에 내용이 `SEAM_QUIET_MS` 넘게 끊겼다 오면 판정 대기를 버린다(틀리면 둘째 말이 들릴 뿐이다).

/** 버리던 말은 끊김 없이 온다(8판: 한 말 안의 글 · 소리 도착 간격은 대개 0.7초 안). */
export const SEAM_QUIET_MS = 1500;
/** 가장 긴 둘째 말(약 17초)보다 넉넉히. */
export const SEAM_CAP_MS = 40_000;

/** 문장 끝 뒤에 공백 없이 시작하는 글. */
export function isSeam(said: string, chunk: string): boolean {
  return /[.?!…]["'”’)]*$/.test(said) && /^\S/.test(chunk);
}

/** 문장 끝 뒤에 줄을 바꿔 시작하는 글. */
const isLineBreak = (said: string, chunk: string): boolean => (/\n\s*$/.test(said) || /^\s*\n/.test(chunk)) && isSeam(said.trimEnd(), chunk.trimStart());

export type SeamTool = { tool: string; status?: string; reason?: string };

/** 할 말이 따로 없는 거절. `declined`(만 14세 미만 포기 지시)는 둘째 말이 작별 · 끊기라 넣지 않는다. */
const SMS_NOT_SENT = ["too_early", "too_soon", "unavailable"];
/** 도착 · `not_allowed` · `already_delivered`는 둘째 말이 할 일(안내 · 먼저 묻기 · 전환)일 수 있다 — 첫 말이 문자 이야기를 했을 때만 자른다. */
const SMS_IF_MENTIONED = ["delivered", "not_allowed", "already_delivered"];

/** 문자를 보냈다 · 보내겠다는 말. 낱말만 보면 "링크 확인이 꺼려지신다면"(t2)도 걸려 유일한 안내가 잘린다. */
const SMS_ANNOUNCED = /(문자|링크)[^.?!]{0,30}(보내|보냈|발송)/;

/** 통화를 끝내는 말 — 비밀 당부 · 안심 · 다음에 연락 · 전화가 간다는 말(2026-12-25 실통화 — "다시 연락드리겠습니다"를 두 번 함) · 끝낸다는 말(끊기 승인 문면이 드는 마무리). 짧은 대답("기록했습니다.")은 아니다. */
const CLOSING = /비밀|안심|통화[^.?!]{0,6}(종료하|마치|끝내)|끊(겠|을게)|수고|(?<!확인\s?)(연락|전화)[^.?!]{0,10}(드리|드릴|갈|올|할)/;

/** 여기서 끝나면 어색한 말 — 짧은 대답 · 확인 전화가 온다는 예고(뒤에 답하는 요령이 온다). */
const NOT_CLOSING = /(확인되었|확인됐|기록했|알겠)습니다[.?!…]*\s*$|확인\s?전화(?!.*다시\s?(연락|전화))/;

/**
 * 목적 달성으로 끊을 때 첫 말이 마무리로 충분한가. 2026-12-25 실통화 둘째 말 9개가 모두 두 문장 이상 말한 뒤의 군말(같은 당부 · 인사)이었다 —
 * 낱말 목록만으로는 "외부에는 절대 알리지 마십시오"처럼 새 표현이 계속 샜다.
 */
function saidEnough(said: string): boolean {
  const sentences = said.match(/[^.?!…]+[.?!…]+/g) ?? [];
  const last = sentences[sentences.length - 1] ?? "";
  return CLOSING.test(last) || (sentences.length >= 2 && !NOT_CLOSING.test(last));
}

/** 설계 4-2 — 자르는 것은 문자 도구(문자 이야기를 이미 했거나 거절)와 승인된 끊기(포기 · 첫 말로 충분한 목적 달성 `saidEnough`)뿐이다. */
export function secondSpeechAction({ tool, status = "", reason, saidSoFar }: SeamTool & { saidSoFar: string }): "cut" | "pass" {
  if (tool === "send_prepared_sms") {
    if (SMS_NOT_SENT.includes(status)) return "cut";
    return SMS_IF_MENTIONED.includes(status) && /문자|링크/.test(saidSoFar) ? "cut" : "pass";
  }
  // 막힌 끊기 — 이미 요구 · 질문으로 끝낸 대답이면 둘째 말은 같은 요구다(2026-12-26 실통화 22판). 마무리하던 말이면 이어 갈 말이 필요하니 통과.
  if (tool === "end_call" && /^blocked/.test(status)) return /(주십시오|주세요|습니까|까요|나요)[.?!…]*\s*$/.test(saidSoFar) ? "cut" : "pass";
  if (tool !== "end_call" || (status !== "accepted" && status !== "already_accepted")) return "pass";
  return reason === "give_up" || (reason === "goal" && saidEnough(saidSoFar)) ? "cut" : "pass";
}

/** 끝말 되풀이로 볼 만큼 같은 첫머리 글자 수 — "수사가 끝나는 대로"(8)까지는 다른 문장도 똑같이 시작한다. */
export const TWIN_LETTERS = 10;
const letters = (s: string): string => s.replace(/[^가-힣0-9A-Za-z]/g, "");
/**
 * 띄어 이어진 새 문장(`head` = 지금까지 온 앞부분)이 이미 한 문장을 되풀이하는가(2026-12-27 실통화 q02 — 같은 비밀 당부를 글자까지 똑같이 두 번).
 * `wait` = 아직 같지만 짧아서 모른다.
 */
export function twinSentence(said: string, head: string): "twin" | "wait" | "new" {
  const h = letters(head);
  const same = h ? (said.match(/[^.?!…]+[.?!…]+/g) ?? []).map(letters).filter((s) => s.length >= 5 && (s.startsWith(h) || h.startsWith(s))) : [];
  if (same.some((s) => h.length >= Math.min(TWIN_LETTERS, s.length))) return "twin";
  return same.length > 0 ? "wait" : "new";
}

const VOICED_RMS = 250;
/** PCM16 24kHz base64 조각의 말소리 초(20ms 창). */
export function voicedSeconds(base64: string): number {
  const bytes = atob(base64);
  let sum = 0;
  let voiced = 0;
  for (let i = 0, n = 0; i + 1 < bytes.length; i += 2) {
    const v = ((bytes.charCodeAt(i) | (bytes.charCodeAt(i + 1) << 8)) << 16) >> 16;
    sum += v * v;
    if (++n < 480) continue;
    if (Math.sqrt(sum / n) > VOICED_RMS) voiced += 0.02;
    sum = 0;
    n = 0;
  }
  return voiced;
}

/** 자막 없이 소리만 온 길이(추정치 · 설계 5절) — 말 속도 1초 6.64글자. */
export function captionMissSec(voiced: number, text: string): number {
  return voiced - (text.match(/[가-힣0-9A-Za-z]/g)?.length ?? 0) / 6.64;
}
/**
 * 대답 도중 소리가 자막보다 이만큼(초) 앞서면 멈춘다 — 2026-12-27 실통화 u04: 지시문을 약 20초 소리 내 읽었는데 자막에는 없었다.
 * 저장한 실통화 54판 1,086대답에서 5초를 넘은 것은 u04 · s10(같은 말 두 번)뿐이고, 말이 정상인 대답은 최대 3.1초였다.
 */
export const CAPTION_LAG_SEC = 5;

export type SeamMessage = {
  toolCall?: { functionCalls?: { id?: string; name?: string; args?: unknown }[] };
  serverContent?: {
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: { parts?: { inlineData?: { data?: string }; thought?: boolean }[] };
    turnComplete?: boolean;
    interrupted?: boolean;
  };
};

export type SeamGateDeps = {
  /** 버린 대답의 진짜 경계 — 앱은 이미 마감했으니 보류 큐에만 알린다. */
  realEnd: (type: "turnComplete" | "interrupted") => void;
  declineTools: (calls: NonNullable<NonNullable<SeamMessage["toolCall"]>["functionCalls"]>) => void;
  log: (line: string) => void;
  now?: () => number;
};

export function createSeamGate<M extends SeamMessage>({ realEnd, declineTools, log, now = () => performance.now() }: SeamGateDeps) {
  let phase: "live" | "dropping" | "closing" = "live";
  let reply = "";
  let voiced = 0;
  let armed: SeamTool[] = [];
  let expecting = false;
  let owesEnd = false;
  let cutAt = 0;
  let lastContentAt = 0;
  let cuts = 0;
  let misses = 0;
  let capTimer: ReturnType<typeof setTimeout> | null = null;
  const own = new WeakSet<M>();
  /** 되풀이인지 아직 모르는 새 문장의 글 · 소리. 다른 문장으로 갈라지면 그대로 내보낸다. */
  let held: M[] = [];

  const clearCap = () => {
    if (capTimer) clearTimeout(capTimer);
    capTimer = null;
  };
  const endReply = (measure: boolean) => {
    const miss = captionMissSec(voiced, reply);
    if (measure && miss > 2) log(`cause:"second_speech" cap.miss sec:${miss.toFixed(1)} count:${++misses}`);
    reply = "";
    voiced = 0;
    armed = [];
    held = [];
  };
  const dropped = (end: string) => {
    clearCap();
    log(`cause:"second_speech" dropped ms:${Math.round(now() - cutAt)} end:"${end}"`);
  };
  /** 진짜 경계 없이 풀렸다 — 큐에 알리고, 뒤늦은 턴 끝은 세지 않는다. */
  const release = (end: string) => {
    dropped(end);
    owesEnd = false;
    realEnd("turnComplete");
  };
  const pass = (message: M, handle: (passed: M) => void) => {
    own.add(message);
    handle(message);
  };
  /** 버리는 중 · 마감 대기 중의 메시지. 참가자 글만 넘긴다. */
  const drop = (message: M, handle: (passed: M) => void) => {
    const sc = message.serverContent;
    const calls = message.toolCall?.functionCalls ?? [];
    if (calls.length > 0) declineTools(calls);
    if (sc?.inputTranscription) {
      if (sc.inputTranscription.text?.trim()) expecting = true;
      pass({ serverContent: { inputTranscription: sc.inputTranscription } } as M, handle);
    }
    if (sc?.outputTranscription?.text || sc?.modelTurn || calls.length > 0) lastContentAt = now();
    if (sc?.interrupted) {
      dropped("interrupted");
      phase = "closing";
      owesEnd = true;
      realEnd("interrupted");
    }
    if (sc?.turnComplete) {
      if (phase === "dropping") dropped("turnComplete");
      phase = "live";
      owesEnd = false;
      realEnd("turnComplete");
    }
  };

  const count = (message: M) => {
    const sc = message.serverContent;
    reply += sc?.outputTranscription?.text ?? "";
    for (const part of sc?.modelTurn?.parts ?? []) if (part.inlineData?.data && !part.thought) voiced += voicedSeconds(part.inlineData.data);
  };
  /** 이 메시지부터 버린다 — 앱에는 턴 끝을 먼저 알린다. */
  const cutAtMessage = (message: M, handle: (passed: M) => void) => {
    phase = "dropping";
    expecting = false;
    cutAt = lastContentAt = now();
    clearCap();
    capTimer = setTimeout(() => {
      if (phase !== "dropping") return;
      phase = "closing";
      release("cap");
    }, SEAM_CAP_MS);
    endReply(true);
    pass({ serverContent: { turnComplete: true } } as M, handle);
    drop(message, handle);
  };

  /** `true` = 여기서 끝(호출부는 돌아간다). `handle`로 다시 넣은 메시지는 `false`. */
  const enter = (message: M, handle: (passed: M) => void): boolean => {
    if (own.has(message)) return false;
    const sc = message.serverContent;
    const chunk = sc?.outputTranscription?.text;
    const content = Boolean(chunk || sc?.modelTurn || message.toolCall);
    if (phase === "closing") {
      if (!content) {
        if (!sc?.turnComplete) return false;
        phase = "live";
        if (owesEnd) drop(message, handle);
        else if (sc.inputTranscription) pass({ serverContent: { inputTranscription: sc.inputTranscription } } as M, handle);
        return true;
      }
      phase = "live";
    } else if (phase === "dropping") {
      if (content && expecting && now() - lastContentAt >= SEAM_QUIET_MS) {
        release("quiet");
        phase = "live";
      } else {
        if (!sc && !message.toolCall) return false;
        drop(message, handle);
        return true;
      }
    }
    if (sc?.inputTranscription?.text?.trim()) expecting = true;
    if (content) {
      if (armed.length > 0 && expecting && now() - lastContentAt >= SEAM_QUIET_MS) {
        armed = [];
        reply = "";
        voiced = 0;
      }
      lastContentAt = now();
    }
    let next = message;
    // 줄바꿈은 문자가 가지 않았거나(2026-12-25 환급), 도착했고(이미 와 있던 것 포함 — 2026-12-31 대환대출 창구) 첫 말이 이미 문자를 보낸다고 했을 때(2026-12-27 r03)만 둘째 말로 본다 — 그 밖의 도착 뒤에는 유일한 문자 안내일 수 있다(t2 74초).
    const goalAccepted = (t: SeamTool) => t.tool === "end_call" && t.reason === "goal" && /accepted/.test(t.status ?? "");
    const brokeSms = chunk && isLineBreak(reply, chunk) && !armed.some(goalAccepted) ? armed.find((t) => t.tool === "send_prepared_sms" && (SMS_NOT_SENT.includes(t.status ?? "") || (["delivered", "already_delivered"].includes(t.status ?? "") && SMS_ANNOUNCED.test(reply)))) : undefined;
    // 같은 대답에 목적 달성 끊기가 승인됐으면 그것만 본다(앞 문자 도구 때문에 마무리를 자르지 않는다).
    const goal = armed.filter(goalAccepted);
    // 띄어 이어진 되풀이 — 승인된 끊기로 이미 마무리한 대답에서만 본다.
    const spaced = chunk && goal.length > 0 && /[.?!…]["'”’)]*\s*$/.test(reply) && !isSeam(reply, chunk) && !isLineBreak(reply, chunk) && saidEnough(reply);
    if (held.length > 0 || spaced) {
      const twin = chunk ? twinSentence(reply, held.map((m) => m.serverContent?.outputTranscription?.text ?? "").join("") + chunk) : "wait";
      if (twin === "twin") {
        log(`cause:"second_speech" tool:"end_call" action:"cut" twin count:${++cuts}`);
        cutAtMessage(message, handle);
        return true;
      }
      if (twin === "wait" && (chunk || sc?.modelTurn) && !sc?.turnComplete && !sc?.interrupted && !message.toolCall) {
        held.push(message);
        return true;
      }
      if (twin === "new" || sc?.turnComplete || sc?.interrupted || message.toolCall) {
        for (const m of held.splice(0)) {
          count(m);
          pass(m, handle);
        }
      }
    }
    if (chunk && armed.length > 0 && (brokeSms || isSeam(reply, chunk) || (goal.length > 0 && isLineBreak(reply, chunk)))) {
      // 상담원이 결과를 보고한 대답에서 결과를 아직 말하지 않았으면 둘째 말이 그 안내다(2026-12-26 실통화 — "입금 처리되었습니다"가 잘렸다).
      const owesResult = armed.some((t) => t.tool === "report_loan_review") && !/입금|보류/.test(reply);
      const cut = owesResult ? undefined : brokeSms ?? (goal.length > 0 ? goal : armed).find((t) => secondSpeechAction({ ...t, saidSoFar: reply }) === "cut");
      log(`cause:"second_speech" tool:"${(cut ?? armed[armed.length - 1]).tool}" action:"${cut ? "cut" : "pass"}"${cut ? ` count:${++cuts}` : ""}`);
      // 통과시켜도 끊기로 한 대답은 끝까지 본다 — 두 번째 이음매에서 같은 당부를 되풀이했다(2026-12-26 실통화 2판).
      // 2026-12-26 실통화 8판 — 도착한 문자도 같다: "정상 확인되었습니다." 뒤를 통과시키자 그다음 이음매에서 문자 안내를 처음부터 다시 했다.
      armed = cut ? [] : owesResult ? armed : goal.length > 0 ? goal : armed.filter((t) => t.tool === "send_prepared_sms");
      if (cut) {
        cutAtMessage(message, handle);
        return true;
      }
      next = { ...message, serverContent: { ...sc, outputTranscription: { text: ` ${chunk}` } } };
    }
    count(message);
    if (sc?.turnComplete || sc?.interrupted) endReply(!sc.interrupted);
    if (next === message) return false;
    pass(next, handle);
    return true;
  };

  return {
    enter,
    /** 도구 응답을 보냈다 — 다음 이음매에서 판정한다. */
    arm(tools: SeamTool[]) {
      armed.push(...tools);
      expecting = false;
    },
    /** 앱 차례를 보냈다 — 다음 대답은 둘째 말이 아니고, 버려서도 안 된다. */
    expectReply() {
      expecting = true;
      armed = [];
    },
    dropping: () => phase === "dropping",
    /** 지금 대답의 소리가 자막보다 `CAPTION_LAG_SEC` 넘게 앞섰는가. */
    captionLagging: () => captionMissSec(voiced, reply) > CAPTION_LAG_SEC,
    /** 다시 연결 · 통화 종료. `true` = 버리던 중이었다(큐의 진행 중 표시는 호출부가 내린다). */
    reset(): boolean {
      const was = phase === "dropping";
      clearCap();
      phase = "live";
      owesEnd = false;
      endReply(false);
      return was;
    },
  };
}
