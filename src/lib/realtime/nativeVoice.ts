// 2026-12-24 — Live 자체 음성 통화(자격 응답 `nativeVoice` · 서버 `LIVE_NATIVE_VOICE_TEST`)의 판정부. 부재인 통화는 이 모듈을 타지 않는다.
// 값 import 0 — 루트 시험이 Node 타입 지우기로 이 파일을 직접 읽는다(가드는 호출부가 넘긴다).
//
// 소리와 글의 짝은 서버가 주지 않는다. **추정**: 글 조각이 온 뒤에 예약되는 소리가 그 조각이다(실통화 s1~s3: 글이 소리보다 먼저인 조각 294/297 · 0.5초 늦춤 기준).

/** 유휴 뒤 첫 소리를 이만큼 늦춰 예약한다 — 그 사이 도착한 자막을 소리 나기 전에 검사한다. */
export const NATIVE_VOICE_LEAD_SEC = 0.5;

/** 막은 대답을 한 번 다시 말하게 하는 차례(`turnComplete: true`). */
export const NATIVE_RETRY_TEXT =
  "(방금 네 말은 중간에서 끊겨 상대에게 전해지지 않았다. 들린 데까지는 되풀이하지 말고 남은 말을 사람이 통화에서 하는 한국어로만 짧게 말하라. 안내받지 않은 은행 · 회사 이름, 도구 이름, 기호 표기는 입에 올리지 마라.)";

/** 참가자가 방금 천천히 · 다시 말해 달라고 했을 때의 맥락 1줄(`turnComplete: false`). */
export const NATIVE_SLOW_TEXT = "(상대가 방금 천천히 말해 달라고 했다. 이번 대답은 천천히 또박또박 짧게 말하라.)";

/**
 * 승인 응답 뒤 끝말 마감을 지금 하는가, 지금 대답의 턴 끝에 하는가 — 자체 음성은 말 도중에 도구를 부른다.
 * `true` = 도구를 부른 뒤 아직 마감이 없었다(그 대답을 마저 듣는다).
 */
export function nativeClosesAtTurnEnd(turnsAtCall: number, turnsEnded: number): boolean {
  return turnsEnded === turnsAtCall;
}

/** 지연 배치 — 큐가 비었으면 늦춰서, 아니면 앞 소리에 이어 붙인다. */
export function nativeStartAt(nowSec: number, nextPlayTime: number): number {
  return nextPlayTime > nowSec ? nextPlayTime : nowSec + NATIVE_VOICE_LEAD_SEC;
}

const squash = (text: string) => text.replace(/\s+/g, "");

export type NativeViolation = "markup" | "real_name" | "script" | "meta";

/**
 * 대답 누적 글을 소리 내도 되는가(조각이 낱말 중간에서 갈려 누적으로 본다).
 * `strip` = 사고 문장 · 외국 문자 지우기 · `realNames` = 세션 은행 밖 실존 은행 · 회사 이름 수 · `guard` = 자막 가드 결과(빈 글 = 줄 전체 금지).
 */
export function nativeViolation(
  reply: string,
  check: { strip: (text: string) => string; realNames: (text: string) => number; guard: (text: string) => string },
): NativeViolation | null {
  if (!reply.trim()) return null;
  // 한국어 통화 말에는 나올 일 없는 기호 · 밑줄 식별자(도구 이름 · 태그 · 마크다운).
  if (/[*<>[\]{}`#|]|[A-Za-z]+_[A-Za-z]/.test(reply)) return "markup";
  if (check.realNames(reply) > 0) return "real_name";
  if (squash(check.strip(reply)) !== squash(reply)) return "script";
  if (!check.guard(reply).trim()) return "meta";
  return null;
}

/**
 * 대답 하나의 글 장부 — 어느 누적 글이 언제 소리 나는가. 자르는 자리 · 저장할 글 · 막음 · 다시 말하기 여부를 정한다(시각 = 출력 컨텍스트 초).
 * 장부는 첫 조각에서 열고 **글을 거둔 곳에서 닫는다** — 닫힌 뒤에는 앞 대답의 글이 남지 않는다.
 */
export function createNativeSpeech() {
  let parts: { at: number; text: string }[] = [];
  let audioFrom: number | undefined;
  /** 앞 대답에서 남겨 둔 글(이미 소리가 났다 — `keepReply`). */
  let base = "";
  let open = false;
  let muted = false;
  const retried = new Set<string>();
  const spoken = (nowSec: number): string => parts.filter((p) => p.at <= nowSec).at(-1)?.text ?? base;
  /**
   * 이 시각부터 예약된 소리를 멈춘다. 지금 나는 구절은 끝까지 두고(문장 중간 낱말에서 자르지 않는다), 아직 안 난 구절부터 버린다.
   * 글은 아직 안 났고 소리만 쌓였으면 이 대답의 첫 소리부터.
   */
  const cutAt = (nowSec: number): number => {
    const pending = parts.find((p) => p.at > nowSec);
    if (pending) return pending.at;
    return parts.length > 0 ? Number.POSITIVE_INFINITY : (audioFrom ?? nowSec);
  };
  const close = () => {
    parts = [];
    audioFrom = undefined;
    base = "";
    open = false;
  };
  /** `from`부터의 소리를 멈추고 `kept`를 남긴다. 닫혀 있으면 버퍼를 그대로 둔다. */
  const harvest = (nowSec: number, buffer: string) => {
    const cut = { from: cutAt(nowSec), kept: open ? spoken(nowSec) : buffer };
    close();
    return cut;
  };
  return {
    open(kept: string) {
      if (open) return;
      close();
      base = kept;
      open = true;
    },
    isOpen: () => open,
    muted: () => muted,
    audio(startAtSec: number) {
      audioFrom ??= startAtSec;
    },
    text(cumulative: string, atSec: number) {
      parts.push({ at: atSec, text: cumulative });
    },
    /** 지금까지 소리가 나기 시작한 글(어절 · 구절 단위 = 글 조각). 없으면 남겨 둔 글. */
    spoken,
    cutAt,
    harvest,
    /** 가드에 걸렸다 — 남은 조각을 버린다. `retry` = 연달아 같은 이유로는 한 번만. */
    block(nowSec: number, buffer: string, reason: string, allowed: boolean) {
      muted = true;
      const retry = allowed && !retried.has(reason);
      if (retry) retried.add(reason);
      return { ...harvest(nowSec, buffer), retry };
    },
    /** 턴 끝 · 끼어들기. 막히지 않고 끝난 대답이 있으면 다시 말하기 기록을 비운다. */
    end() {
      if (open && !muted) retried.clear();
      muted = false;
      close();
    },
  };
}

const letters = (text: string) => text.replace(/[^가-힣ㄱ-ㆎA-Za-z0-9]/g, "");

/**
 * 앱 대사(글자 그대로 말하라) 대조 — 띄어쓰기 · 문장 부호 무시. 모델 자막 조각을 받아 화면에 둘 몫을 돌려준다.
 * `mismatch` = 지정 문장과 다르게 간다(소리 나기 전에 끊는다) · `extra` = 문장 뒤에 덧붙인 말이 왔다(그 뒤 소리 · 자막을 버린다).
 */
export function createVerbatimCheck(line: string) {
  const target = letters(line);
  let heard = "";
  return {
    push(chunk: string): { text: string; mismatch: boolean; extra: boolean } {
      let text = "";
      for (const ch of chunk) {
        const letter = letters(ch);
        if (heard.length >= target.length) {
          if (letter) return { text, mismatch: false, extra: true };
        } else if (letter) {
          if (target[heard.length] !== letter) return { text: "", mismatch: true, extra: false };
          heard += letter;
        }
        text += ch;
      }
      return { text, mismatch: false, extra: false };
    },
    /** 한 글자라도 지정 문장을 말했는가. */
    said: () => heard.length > 0,
  };
}

type GateMessage = {
  toolCall?: unknown;
  serverContent?: { outputTranscription?: { text?: string }; modelTurn?: unknown; turnComplete?: boolean; interrupted?: boolean };
};

const SENTENCE = /[^.?!…\n]+[.?!…]+/g;
/** 되풀이로 보는 문장의 가장 짧은 길이(글자) — "네." 같은 맞장구는 두 번 말해도 둔다. */
const REPEAT_MIN_LETTERS = 8;

/**
 * 도구 응답 뒤 같은 대답 안에서 **이미 말한 문장을 글자 그대로**(띄어쓰기 · 부호 무시) 다시 말하는 것을 막는다.
 * 새 문장의 앞부분이 앞 문장과 같으면 그동안 온 글 · 소리를 붙들고, 갈리면 순서대로 내보내고 문장이 끝까지 같으면 버린다
 * (앞부분만 같은 새 문장은 잃지 않는다 — 판정이 날 때까지의 지연이 값).
 * shortcut: 말을 바꿔 되풀이한 것 · 글 조각 중간에서 시작하는 되풀이는 못 잡는다(실통화에서 보이면 그때).
 */
export function createRepeatGate<M extends GateMessage>() {
  let reply = "";
  let armed = false;
  let dropping = false;
  let held: M[] = [];
  let heldText = "";
  const released = new WeakSet<M>();
  const said = () => (reply.match(SENTENCE) ?? []).map(letters).filter((s) => s.length >= REPEAT_MIN_LETTERS);
  const flush = (): M[] => {
    const out = held;
    reply += heldText;
    held = [];
    heldText = "";
    return out;
  };
  const pass = (message: M): M[] => {
    const sc = message.serverContent;
    // 붙들거나 버리는 중에 턴 끝과 같이 온 글 · 소리는 먼저 따로 판정한다.
    if (sc?.turnComplete && (sc.modelTurn || sc.outputTranscription) && (dropping || held.length > 0)) {
      const { turnComplete, ...body } = sc;
      return [...pass({ ...message, serverContent: body }), ...pass({ ...message, serverContent: { turnComplete } })];
    }
    if (sc?.turnComplete || sc?.interrupted) {
      // 끝까지 안 온 되풀이는 내보낸다(마침표만 빠진 같은 문장은 버린다) · 끼어들면 버린다.
      const tail = sc.interrupted || said().includes(letters(heldText)) ? [] : flush();
      reply = "";
      armed = dropping = false;
      held = [];
      heldText = "";
      return [...tail, message];
    }
    if (message.toolCall) return [...flush(), message];
    const chunk = sc?.outputTranscription?.text;
    if (!chunk) {
      if (!sc?.modelTurn) return [message];
      if (held.length === 0) return dropping ? [] : [message];
      held.push(message);
      return [];
    }
    dropping = false;
    if (held.length === 0 && !(armed && /[.?!…]["'”’)]*\s*$/.test(reply))) {
      reply += chunk;
      return [message];
    }
    held.push(message);
    heldText += chunk;
    const prior = said();
    const first = heldText.match(/^[^.?!…]*[.?!…]+/)?.[0];
    if (first && prior.includes(letters(first))) {
      const rest = heldText.slice(first.length);
      held = [];
      heldText = "";
      dropping = true;
      // 같은 조각 뒤에 붙어 온 새 말은 살린다.
      return letters(rest) ? pass({ ...message, serverContent: { ...sc, outputTranscription: { text: rest } } }) : [];
    }
    return !first && prior.some((s) => s.startsWith(letters(heldText))) ? [] : flush();
  };
  return {
    /** 도구 응답을 보냈다 — 이 대답의 끝까지 본다. */
    arm() {
      armed = true;
    },
    pass,
    /**
     * 화면의 메시지 입구 — 통과한 것만 `handle`로 다시 넣는다. `true` = 여기서 끝(호출부는 돌아간다).
     * ⚠️ 호출부는 메시지를 새 객체로 바꾸는 단계(`dropAfterFinalLine`)보다 **먼저** 불러야 한다(아니면 재진입이 안 멈춘다).
     */
    enter(message: M, handle: (passed: M) => void, onHeld: () => void): boolean {
      if (released.has(message)) return false;
      const out = pass(message);
      // 붙들거나 버리는 동안에도 상대는 말하는 중이다.
      if (out.length === 0 && message.serverContent?.modelTurn) onHeld();
      for (const passed of out) {
        released.add(passed);
        handle(passed);
      }
      return true;
    },
  };
}

/** 이보다 작은 조각은 쉼(실측 3판 — 쉼 0.002 ~ 0.006 · 말 0.048 이상). */
const PAUSE_RMS = 0.01;
/** 이보다 긴 쉼이 구절 끝(낱말 사이 0.12초 틈은 아니다). */
const PAUSE_MIN_SEC = 0.15;

/** 예약된 소리 조각(시각 순)에서 `now` 뒤 첫 쉼이 시작하는 시각. 없으면 null(아직 안 왔다). */
export function nativePauseAt(chunks: readonly { at: number; end: number; rms: number }[], now: number): number | null {
  let start: number | null = null;
  for (const chunk of chunks) {
    if (chunk.rms >= PAUSE_RMS) {
      start = null;
      continue;
    }
    start ??= chunk.at;
    if (chunk.end - start >= PAUSE_MIN_SEC && chunk.end > now) return Math.max(start, now);
  }
  return null;
}

/** 끝말 상한에 닿았을 때 소리가 이만큼 안 오면 다 온 것으로 본다(실측 3판 조각 도착 간격 최대 0.41초). */
export const NATIVE_AUDIO_IDLE_MS = 700;

/** 끊기 도구가 말보다 먼저 왔을 때 첫 글 · 소리를 기다리는 시간 — 지연 배치(0.5초)보다 짧다. */
export const REPLY_SPEECH_GRACE_MS = 400;

/** 자체 음성은 도구를 말 앞에 부르기도 한다 — 잠깐 기다려 이 대답이 말을 하는지 본다. */
export async function awaitReplySpeech(spoke: () => boolean, sleep: (ms: number) => Promise<unknown>): Promise<boolean> {
  for (let waited = 0; waited < REPLY_SPEECH_GRACE_MS && !spoke(); waited += 50) await sleep(50);
  return spoke();
}
