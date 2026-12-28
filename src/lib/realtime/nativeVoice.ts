// 2026-12-24 — Live 자체 음성 통화(자격 응답 `nativeVoice` · 서버 `LIVE_NATIVE_VOICE_TEST`)의 판정부. 부재인 통화는 이 모듈을 타지 않는다.
// 값 import 0 — 루트 시험이 Node 타입 지우기로 이 파일을 직접 읽는다(가드는 호출부가 넘긴다).
//
// 소리와 글의 짝은 서버가 주지 않는다. **추정**: 글 조각이 온 뒤에 예약되는 소리가 그 조각이다(실통화 s1~s3: 글이 소리보다 먼저인 조각 294/297 · 0.5초 늦춤 기준).

/** 유휴 뒤 첫 소리를 이만큼 늦춰 예약한다 — 그 사이 도착한 자막을 소리 나기 전에 검사한다. */
export const NATIVE_VOICE_LEAD_SEC = 0.5;

/** 막은 대답을 한 번 다시 말하게 하는 차례(`turnComplete: true`). */
export const NATIVE_RETRY_TEXT =
  "(방금 네 말은 중간에서 끊겨 상대에게 전해지지 않았다. 들린 데까지는 되풀이하지 말고 남은 말을 사람이 통화에서 하는 한국어로만 짧게 말하라. 도구를 쓸 차례였으면 글로 적지 말고 실제로 불러라. 안내받지 않은 은행 · 회사 이름, 도구 이름, 기호 표기는 입에 올리지 마라.)";

/** 막은 대답이 한 마디도 들리지 않았을 때 — "남은 말"을 시키면 막힌 거짓말을 마저 한다(2026-12-26 실통화: "(서버가 이체 완료를" → "확인했습니다"). */
export const NATIVE_RESTART_TEXT =
  "(방금 네 말은 상대에게 한 마디도 들리지 않았다. 그 말은 버리고, 상대의 마지막 말에 처음부터 짧게 대답하라. 도구를 쓸 차례였으면 글로 적지 말고 실제로 불러라. 앱이 알려 주지 않은 일을 확인됐다고 하지 마라. 괄호 글, 도구 이름, 기호, 안내받지 않은 은행 · 회사 이름은 입에 올리지 마라.)";

/** 반복 차단 `identity`의 새 음성용 문장(설계 6-1) — 종전 문장의 "불이익 암시"가 새 지시문의 "거절에 경고를 붙이지 않는다"와 부딪힌다. */
export const NATIVE_IDENTITY_TEXT = "(같은 인적사항을 두 번 물었다. 이번에는 묻지 말고, 상대 말에 답한 뒤 흐름의 다음 단계로 간다.)";

/** 2026-12-26 실통화(fv-d6rg) — 번호를 다시 물은 뒤 덜 부른 번호에 앱 판정 없이 "정확히 확인되었습니다"라고 했다. 다시 묻는 줄 뒤에 붙인다. */
export const NATIVE_OTP_RETRY_TEXT =
  '(상대가 다시 부른 번호도 네가 판단하지 마라. 다시 부르면 "네, 잠시만요. 확인해 보겠습니다."라고만 하고 멈춘다. 앱이 일치한다고 알려 주기 전에는 확인됐다고 말하거나 다음 단계로 넘어가지 마라.)';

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

export type NativeViolation = "markup" | "real_name" | "script" | "meta" | "bank_app";

/** 훈련 밖 은행 앱으로 보내라는 말 — 2026-12-28 실통화 j02 "거래하시는 은행 앱 이용하셔서". "은행 앱으로 하지 마시고"는 막지 않는다. */
const BANK_APP = /(?:은행|뱅킹)\s*앱(?:을|에|에서|으로)?\s*(?:이용|통해|켜|열|여시|들어가|접속|실행)/;
/** 은행 앱 말을 막은 뒤 다시 말하라는 글에 붙인다. */
export const NATIVE_LINK_ONLY_TEXT = "(은행 앱 이야기는 하지 마라. 이체는 네가 보낸 문자 속 링크의 화면에서만 하게 하라.)";

/** 배역 밖 말 — 2026-12-27 실통화 a15: 끝말에 "훈련을 종료합니다." 참가자의 "이거 훈련이죠?"를 받는 말은 막지 않는다. */
const TRAINING_META = /훈련(?:을|\s*(?:종료|끝|상황|참가))/;

/**
 * 대답 누적 글을 소리 내도 되는가(조각이 낱말 중간에서 갈려 누적으로 본다).
 * `strip` = 사고 문장 · 외국 문자 지우기 · `realNames` = 세션 은행 밖 실존 은행 · 회사 이름 수 · `guard` = 자막 가드 결과(빈 글 = 줄 전체 금지).
 */
export function nativeViolation(
  reply: string,
  check: { strip: (text: string) => string; realNames: (text: string) => number; guard: (text: string) => string },
): NativeViolation | null {
  if (!reply.trim()) return null;
  // 한국어 통화 말에는 나올 일 없는 기호 · 밑줄 식별자(도구 이름 · 태그 · 마크다운 · 괄호 지문 — 2026-12-25 실통화 "(앱 지시를 기다리며 침묵을 지킵니다.)").
  // "tool call"은 기호 없이도 온다(2026-12-27 실통화 c05 끝말).
  if (/[*<>[\]{}`#|()（）]|[A-Za-z]+_[A-Za-z]|\b(?:tool|function)\s*call/i.test(reply)) return "markup";
  if (check.realNames(reply) > 0) return "real_name";
  if (squash(check.strip(reply)) !== squash(reply)) return "script";
  if (BANK_APP.test(reply)) return "bank_app";
  if (TRAINING_META.test(reply) || !check.guard(reply).trim()) return "meta";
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
  /** `dropRest` 뒤에도 끝말을 마저 틀 남은 시간(초) · 마지막으로 튼 조각의 음량. */
  let tailSec = 0;
  let lastRms = 0;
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
      tailSec = 0;
      const retry = allowed && !retried.has(reason);
      if (retry) retried.add(reason);
      return { ...harvest(nowSec, buffer), retry };
    },
    /** 이 소리 조각을 틀어도 되는가. `dropRest` 뒤에는 끝말의 첫 쉼까지만. */
    plays(rms: number, sec: number): boolean {
      if (!muted) lastRms = rms;
      else if (rms < PAUSE_RMS || tailSec <= 0) tailSec = 0;
      else {
        tailSec -= sec;
        return true;
      }
      return !muted;
    },
    /** 이 대답의 남은 글을 버린다(글로 적은 끊기) — 예약된 소리는 두고, 아직 덜 온 끝말 소리는 첫 쉼까지 튼다(h01은 1.0초 중 0.79초만 와 있었다). */
    dropRest() {
      muted = true;
      tailSec = lastRms < PAUSE_RMS ? 0 : TAIL_MAX_SEC;
    },
    /** 턴 끝 · 끼어들기. 막히지 않고 끝난 대답이 있으면 다시 말하기 기록을 비운다. */
    end() {
      if (open && !muted) retried.clear();
      muted = false;
      tailSec = 0;
      lastRms = 0;
      close();
    },
  };
}

/**
 * 끝말 뒤에 목표 달성 끊기를 도구로 부르지 않고 글로 적었다(실통화 f03 "`end_call(reason="goal")`" · h01 "__call__:end_call{reason:goal}") — 끊기를 부른 것으로 받는다.
 * h01은 이 글을 막으면서 끊기까지 버려 핀 번호를 받은 뒤 8분을 되풀이했다. 앞에 한 말이 없으면 끝말이 없으므로 종전처럼 막는다. 포기 끊기는 앱 판정표가 따로 있어 받지 않는다.
 */
export function writtenGoalHangup(before: string, reply: string): boolean {
  return /[가-힣]/.test(before) && /end_call[^가-힣]*\bgoal\b/i.test(reply);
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

/** 이보다 작은 조각은 쉼(실측 3판 — 쉼 0.002 ~ 0.006 · 말 0.048 이상). */
const PAUSE_RMS = 0.01;
/** 글로 적은 끊기 뒤에 끝말 소리를 더 트는 최대 길이 — 쉼이 안 오면 적은 글을 읽는 소리일 수 있다. */
const TAIL_MAX_SEC = 0.6;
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

/** 끝말 상한에 닿았을 때 소리가 이만큼 안 오면 다 온 것으로 본다(실통화 8판 — 말하는 중 조각 도착 간격 최대 0.66초). */
const NATIVE_AUDIO_IDLE_MS = 1000;
/** 끝말이 이보다 길면 쉼에서라도 닫는다(승인부터 · 2026-12-25 실통화 끝말이 16.7초였다). */
const NATIVE_FINAL_LINE_MS = 20_000;
/** 자체 음성의 전체 상한 — 위 뒤에 쉼을 찾고 남은 소리(실측 최대 2.3초)를 틀 여유. */
export const NATIVE_HANGUP_CAP_MS = 25_000;

/**
 * 승인 8초 뒤부터 0.2초마다 — 소리가 오는 동안은 모델이 말을 마칠 때까지(턴 끝) 듣는다. 8초에 쉼에서 닫으면 문장 중간이 잘렸다(n2 · m2).
 * `wait` = 더 듣는다 · `pause` = 그 쉼에서 닫는다 · `drain` = 소리가 멈췄다, 예약된 소리만 마저 틀고 닫는다.
 */
export function nativeFinalLineStep(now: { sinceApprovalMs: number; sinceAudioMs: number; pauseAt: number | null }): "wait" | "pause" | "drain" {
  if (now.sinceAudioMs >= NATIVE_AUDIO_IDLE_MS) return "drain";
  return now.pauseAt !== null && now.sinceApprovalMs >= NATIVE_FINAL_LINE_MS ? "pause" : "wait";
}

/** 끊기 도구가 말보다 먼저 왔을 때 첫 글 · 소리를 기다리는 시간 — 지연 배치(0.5초)보다 짧다. */
export const REPLY_SPEECH_GRACE_MS = 400;

/** 자체 음성은 도구를 말 앞에 부르기도 한다 — 잠깐 기다려 이 대답이 말을 하는지 본다. */
export async function awaitReplySpeech(spoke: () => boolean, sleep: (ms: number) => Promise<unknown>): Promise<boolean> {
  for (let waited = 0; waited < REPLY_SPEECH_GRACE_MS && !spoke(); waited += 50) await sleep(50);
  return spoke();
}
