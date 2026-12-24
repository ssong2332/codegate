// T-TTS2(docs/research/gemini-tts-call-voice-design-2026-12-01.md) — 일반 통화 목소리: Live 출력 전사를 조각으로 잘라 조각마다 HTTP 요청 →
// 서버 중계(`functions/src/voice/speechTts.ts` 판정표 SP · Cloud TTS Chirp 3 HD) → 응답 본문 PCM(16bit · 24kHz)을 받아 재생한다.
// 조각 자르기(`takeTtsChunk` 판정표 C) · 재생 · 반이중 · 끊기 대기는 복제 통화와 같다 — 이 클래스는 `CloneTtsStream`과 같은 겉모양(session이 같은 변수로 다룬다).
//
// 실패 판정표 F(설계 §5 · Q6 = Live 음성으로 이어감 · 조용히 바꾸지 않고 `onFatal` 사유 + 진단 로그):
// | 행 | 조건                                     | 동작 |
// | F1 | 통화 시작 데우기(`open`)가 상한(8초) 안에 안 됨 | open = false → 세션이 이 통화를 Live 음성으로(사유 "connect") |
// | F2 | 통화 중 연속 3조각 실패                       | onFatal("failing") → 세션이 남은 통화를 Live 음성으로 |
// | F3 | 한 조각 실패(429 · 시간 초과 · 5xx · 네트워크)    | 그 조각만 건너뜀(실패 연속 수 +1) · 다음 조각 진행 |
// 조각 성공 = 첫 PCM을 받음. 끼어들기(cancel)로 끊긴 요청은 실패로 세지 않는다.
// 값 import 0 — 루트 시험이 Node 타입 지우기로 이 파일을 직접 읽는다(상대 값 import는 확장자 없이 못 푼다). 자르기 함수는 생성자로 받는다.
import type { CloneTtsHandlers } from "./cloneTts.ts";

// T-TTS3 ① 자르기 판정표 SC(일반 통화 Chirp 전용 — 복제 GSV의 표 C `takeTtsChunk`는 무변경). 조각마다 억양이 새로 시작해 어색하다(실통화 조각 2~7자 다수) →
// 문장이 끝날 때까지 모아 한 번에 합성한다.
// | 행  | 조건                                    | 자르는 곳 |
// | SC1 | `.?!…` 또는 줄바꿈(숫자 사이 `.`은 제외)       | 그 문장 끝까지(첫 조각도 같다 — 쉼표 · 25자 자르기 없음) |
// | SC2 | 턴 끝(`final`)                            | 남은 글 전부 |
// | SC3 | 문장 끝이 없이 200자 넘음(서버 상한 400자 · Chirp 5,000바이트 안) | 200자 앞 마지막 공백(없으면 200자) |
// | SC4 | 위 어디에도 안 닿음                          | 자르지 않고 기다린다 |
// | SC5 | SC4로 기다리는데 새 글이 `SPEECH_TAIL_IDLE_MS` 동안 없음 | 남은 글 전부(T-TTS4 결함 A — 턴 끝 없이 남은 꼬리가 busy()를 영영 잡아 세션 stall · 마이크 · 타이핑 큐가 멈췄다) |
export const SPEECH_SENTENCE_MAX_CHARS = 200;
/** SC5 판단값 — Live 자막 조각은 말하는 동안 0.1~0.3초 간격(실측 이벤트 기록)이라 1.5초 공백 = 그 말은 끝났다. */
export const SPEECH_TAIL_IDLE_MS = 1_500;
const SENTENCE_END = /[.?!…。？！\n]/;
export function takeSentenceChunk(buffer: string, final: boolean): { chunk: string; rest: string } | null {
  const text = buffer.replace(/^\s+/, "");
  if (!text) return null;
  let cut = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (SENTENCE_END.test(ch)) {
      if (ch === "." && /\d/.test(text[i - 1] ?? "") && /\d/.test(text[i + 1] ?? "")) continue; // 3.5 · 1.2
      while (i + 1 < text.length && SENTENCE_END.test(text[i + 1])) i++; // …, ?! 한 덩어리
      cut = i + 1;
      break;
    }
    if (i + 1 >= SPEECH_SENTENCE_MAX_CHARS) {
      const sp = text.lastIndexOf(" ", i);
      cut = sp > 0 ? sp : i + 1;
      break;
    }
  }
  if (cut < 0) return final ? { chunk: text.trim(), rest: "" } : null;
  const chunk = text.slice(0, cut).trim();
  return chunk ? { chunk, rest: text.slice(cut) } : null;
}

// T-TTS5 턴 이어 넣기(서버 `functions/src/voice/speechTts.ts` 판정표 TT) — 문장이 끝날 때마다 새 합성 요청 대신, 턴의 첫 요청 응답(머리글 `x-tts-turn: 1`)을 턴 내내 열어 두고
// 다음 문장은 `append` 요청으로 같은 합성 스트림에 넣는다(문장 사이 억양 문맥 · 첫 소리 지연은 조각마다 요청과 같다 — 2026-12-02 실측).
// | 행  | 조건                                          | 동작 |
// | TC1 | 첫 응답에 `x-tts-turn: 1`                       | 그 턴은 이어 넣기 — 이후 문장은 append(요청은 한 줄로 차례대로) · 응답이 끝나야 이 턴 끝 |
// | TC2 | 머리글 없음(ElevenLabs · 폴백 · 옛 서버)           | 종전 — 조각마다 요청 하나(앞 조각 응답이 끝나야 다음) |
// | TC3 | append가 409(열린 턴 없음)                       | 그 글(과 뒤따르는 append 글)은 대기열로 → 응답이 끝나면 새 턴으로 연다(소리는 종전 수준 — 틀리지 않는다) |
// | TC4 | append 422 · 429 · 오류                        | 그 조각만 건너뜀(실패 연속 수 +1 — F2 · F3 그대로) |
// | TC5 | 턴 끝(`endTurn` · SC5 꼬리 비움)으로 글이 다 나감       | `end` 요청 1번(서버가 입력을 닫는다) · 이 턴에는 더 append 안 함(새 글은 응답이 끝난 뒤 새 턴) |
// | TC6 | cancel · close                               | 응답 abort · 대기열 · append 줄 버림(`gen`) |
// 판정표 NR(2026-12-02 사용자 신고 "번호를 왜 이리 빨리 불러" — 기관 사칭 고급 fv-j7cr · ElevenLabs Flash v2.5). 합성 서버로 보내기 직전 사기범 조각만 바꾼다
// (자막 · 저장 전사는 그대로). ElevenLabs 문서: Flash v2.5는 숫자 읽기를 일반화하지 못한다 · 권장 = 숫자를 낱말로 · 묶음 사이 쉼표.
// 꼴 결정 = 합성 3회 비교(`.artifacts/el-number-compare` — 아라비아 / 한글 붙임 / 한글 띄움) → 한 자리마다 띄운 꼴(문서 권장 꼴과 같다).
// | 행  | If | Then |
// | NR2 | 전화번호 꼴(숫자 2~4 - 숫자 3~4 - 숫자 4) | 한 자리씩 한글 낱말 · 자리 사이 공백 · 묶음 사이 ", " ("02-0781-4426" → "공 이, 공 칠 팔 일, 사 사 이 육") |
// | NR3 | 한글 숫자 낱말 묶음 3개가 쉼표로 이어짐(첫 묶음 "공"으로 시작 · 각 2~4자 — "공이, 공칠팔일, 사사이육") | 같은 띄운 꼴 |
// | NR4 | 그 밖(금액 · 시각 · 인증번호 · 일반 낱말 "이사" · "사이") | 그대로 |
const DIGIT_WORD = ["공", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const PHONE_DIGITS = /(?<![\d-])(\d{2,4})-(\d{3,4})-(\d{4})(?![\d-])/g;
const SPOKEN_PHONE = /(?<![가-힣])(공[공영일이삼사오육칠팔구]{1,3}), ?([공영일이삼사오육칠팔구]{2,4}), ?([공영일이삼사오육칠팔구]{2,4})(?=[^가-힣]|번|입|이|으|$)/g;
export function spellPhoneNumbersForTts(text: string): string {
  const spaced = (groups: string[]) => groups.map((g) => [...g].join(" ")).join(", ");
  return text
    .replace(PHONE_DIGITS, (_m, a: string, b: string, c: string) => spaced([a, b, c].map((g) => [...g].map((d) => DIGIT_WORD[Number(d)]).join(""))))
    .replace(SPOKEN_PHONE, (_m, a: string, b: string, c: string) => spaced([a, b, c]));
}

// 자막 위치 — 이어 넣기(TC1)는 한 응답에 여러 문장이 경계 없이 온다. 둘째 문장부터는 앞 문장 글자 수 × 음절당 초로 첫 소리 위치를 추정하고,
// 추정보다 소리가 짧게 끝나면 글자 비율로 나눈다. 첫 문장 · 조각마다 요청(TC2)은 정확하다.
/** 음절당 초(1.0 속도 · 문장 사이 쉼 포함) — 2026-12-24 운영 2판 Chirp 소리 실측 0.155~0.24, 대부분 0.17~0.20. */
export const SPEECH_SEC_PER_SYLLABLE = 0.18;
const PCM_RATE = 24_000;
/** 서버 속도와 같은 값(`functions/src/voice/speechTts.ts` `TONE_RATE`) — 여기서는 자막 위치 추정에만 쓴다. */
const TONE_RATE: Record<string, number> = { angry: 1.12, slow: 0.86 };
const syllables = (text: string) => (text.match(/[가-힣0-9A-Za-z]/g) ?? []).length;
type Turn = { id: string; capable: boolean | null; ended: boolean; sent: number; syl: number; marks: { text: string; before: number; at: number }[] };

export const SPEECH_TTS_OPEN_TIMEOUT_MS = 8_000; // F1(추정값 — P4 실통화 측정으로 재결정)
export const SPEECH_TTS_MAX_FAILS = 3; // F2
const CHUNK_TIMEOUT_MS = 12_000; // F3 — 한 조각이 이 안에 첫 소리를 못 내면 실패

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class SpeechTtsStream {
  private buffer = "";
  private flushTail = false;
  private turnFirst = true;
  private inFlight = false;
  /** cancel마다 +1 — 취소 전 요청의 늦은 결과(PCM · 완료)를 버린다. */
  private gen = 0;
  private abort: AbortController | null = null;
  private fails = 0;
  private closed = false;
  private tailTimer: ReturnType<typeof setTimeout> | null = null;
  /** T-TTS5 — 열린 응답(턴). `capable` null = 머리글 대기 · true = 이어 넣기(TC1) · false = 종전(TC2 · TC3). */
  private turn: Turn | null = null;
  private tone: string | undefined;
  private turnSeq = 0;
  /** TC3 — 이어 넣기가 거절돼 새 턴으로 다시 열 글(이미 guard 통과). */
  private carry: { text: string; caption: string }[] = [];
  private chain: Promise<void> = Promise.resolve();
  private readonly tailIdleMs: number;
  private handlers: CloneTtsHandlers;
  private readonly url: string;
  private readonly token: string;
  private readonly doFetch: FetchLike;
  private readonly take: (buffer: string, final: boolean, first: boolean) => { chunk: string; rest: string } | null;

  // 매개변수 속성은 쓰지 않는다 — 루트 시험이 Node 타입 지우기(--experimental-strip-types)로 돈다.
  constructor(url: string, token: string, handlers: CloneTtsHandlers, take: (buffer: string, final: boolean, first: boolean) => { chunk: string; rest: string } | null, doFetch?: FetchLike, tailIdleMs = SPEECH_TAIL_IDLE_MS) {
    this.take = take;
    this.tailIdleMs = tailIdleMs;
    this.url = url;
    this.token = token;
    this.handlers = handlers;
    this.doFetch = doFetch ?? ((u, init) => fetch(u, init));
  }

  /** F1 — 데우기 요청(서버가 TTS 채널을 만들고 짧은 글을 합성해 버림). 상한 안에 204가 오면 true. */
  async open(timeoutMs = SPEECH_TTS_OPEN_TIMEOUT_MS): Promise<boolean> {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await this.doFetch(this.url, this.post({ token: this.token, warm: true }, ac.signal));
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }

  push(text: string) {
    this.buffer += text;
    this.armTail();
    this.pump();
  }

  // SC5 — 새 글이 끊긴 채 꼬리가 남으면 턴 끝처럼 비운다.
  private armTail() {
    if (this.tailTimer) clearTimeout(this.tailTimer);
    this.tailTimer = setTimeout(() => {
      this.tailTimer = null;
      if (this.closed || !this.buffer.trim()) return;
      this.flushTail = true;
      this.pump();
    }, this.tailIdleMs);
  }

  private clearTail() {
    if (this.tailTimer) clearTimeout(this.tailTimer);
    this.tailTimer = null;
  }

  /** 대답 하나의 말 속도 종류 — 세션이 대답 첫 글에서 정한다(턴 스트림은 열 때 속도가 고정). */
  setTone(tone: string | undefined) {
    this.tone = tone;
  }

  endTurn() {
    this.flushTail = true;
    this.pump();
  }

  /** 끼어들기 · 사고 문장 차단 — 대기 · 진행 중 합성 전부 버린다. */
  cancel() {
    this.clearTail();
    this.buffer = "";
    this.flushTail = false;
    this.turnFirst = true;
    this.gen++;
    this.abort?.abort();
    this.abort = null;
    this.turn = null;
    this.carry = [];
    this.chain = Promise.resolve();
    const had = this.inFlight;
    this.inFlight = false;
    if (had) this.handlers.onIdle();
  }

  busy(): boolean {
    return this.inFlight || this.buffer.trim() !== "" || this.carry.length > 0;
  }

  /** 아직 합성에 넘기지 않은 글 = 소리가 난 적 없는 꼬리(통화를 끝낼 때 저장에서 뺀다 — `dropUnsentTail`). */
  unsentText(): string {
    return this.buffer;
  }

  setHandlers(handlers: CloneTtsHandlers) {
    this.handlers = handlers;
  }

  isClosed(): boolean {
    return this.closed;
  }

  close() {
    this.clearTail();
    this.closed = true;
    this.gen++;
    this.abort?.abort();
    this.abort = null;
    this.turn = null;
    this.carry = [];
  }

  private post(body: unknown, signal: AbortSignal): RequestInit {
    return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal, cache: "no-store" };
  }

  // 턴 응답이 이어 넣기(TC1)면 문장마다 append · 아니면 한 번에 한 조각(복제와 같다) — 앞 조각 응답이 끝나면 다음.
  private pump() {
    if (this.closed) return;
    for (;;) {
      if (this.inFlight && (this.turn?.capable !== true || this.turn.ended)) return;
      let next = this.carry.shift();
      if (next === undefined) {
        const t = this.take(this.buffer, this.flushTail, this.turnFirst);
        if (!t) {
          if (this.flushTail && !this.buffer.trim()) {
            if (this.turn?.capable === true && !this.turn.ended) this.endTurnStream(); // TC5
            this.flushTail = false;
            this.turnFirst = true;
          }
          return;
        }
        this.buffer = t.rest;
        this.turnFirst = false;
        const caption = this.handlers.guard(t.chunk);
        next = { caption, text: spellPhoneNumbersForTts(caption) }; // NR2 · NR3 — 소리로만(자막 · 저장은 guard 그대로)
        if (!next.text) continue;
      }
      if (this.inFlight) {
        this.append(next);
        continue;
      }
      this.inFlight = true;
      void this.say(next, this.gen);
      return;
    }
  }

  private fail() {
    this.fails++;
    if (this.fails >= SPEECH_TTS_MAX_FAILS) {
      this.buffer = "";
      this.close();
      this.handlers.onFatal("failing"); // F2
    }
  }

  private mark(turn: Turn, item: { text: string; caption: string }) {
    const at = (turn.syl * SPEECH_SEC_PER_SYLLABLE) / (TONE_RATE[this.tone ?? ""] ?? 1);
    turn.marks.push({ text: item.caption, before: turn.syl, at });
    turn.syl += syllables(item.text);
  }

  /** 첫 소리 위치까지 PCM이 온 문장을 알린다. */
  private emitCaptions(turn: Turn) {
    const sent = turn.sent / PCM_RATE;
    while (turn.marks.length && turn.marks[0].at < sent) {
      const m = turn.marks.shift()!;
      this.handlers.onCaption?.(m.text, m.at - sent);
    }
  }

  private append(item: { text: string; caption: string }) {
    const turn = this.turn;
    const gen = this.gen;
    if (!turn) return;
    this.chain = this.chain.then(async () => {
      if (gen !== this.gen) return;
      if (turn.capable === false || this.turn !== turn) {
        this.carry.push(item); // TC3 — 앞 append가 409였거나 응답이 이미 끝남
        if (!this.inFlight) this.pump();
        return;
      }
      try {
        const res = await this.doFetch(this.url, this.post({ token: this.token, turn: turn.id, append: true, text: item.text }, AbortSignal.timeout(CHUNK_TIMEOUT_MS)));
        if (gen !== this.gen) return;
        if (res.status === 409) {
          turn.capable = false;
          this.carry.push(item); // TC3
          if (!this.inFlight) this.pump();
        } else if (!res.ok) this.fail(); // TC4
        else {
          this.mark(turn, item);
          this.emitCaptions(turn); // 그 위치의 소리가 응답보다 먼저 왔을 수 있다
        }
      } catch {
        if (gen === this.gen) this.fail(); // TC4
      }
    });
  }

  private endTurnStream() {
    const turn = this.turn;
    const gen = this.gen;
    if (!turn) return;
    turn.ended = true;
    this.chain = this.chain.then(async () => {
      if (gen !== this.gen || turn.capable === false) return;
      try {
        await this.doFetch(this.url, this.post({ token: this.token, turn: turn.id, end: true }, AbortSignal.timeout(CHUNK_TIMEOUT_MS)));
      } catch {
        // 서버가 무입력 시한(TT5)으로 닫는다
      }
    });
  }

  private async say(item: { text: string; caption: string }, gen: number) {
    const ac = new AbortController();
    this.abort = ac;
    const turn: Turn = { id: `${++this.turnSeq}`, capable: null, ended: false, sent: 0, syl: 0, marks: [] };
    this.turn = turn;
    this.mark(turn, item);
    const timer = setTimeout(() => ac.abort(), CHUNK_TIMEOUT_MS);
    let ok = false;
    try {
      const res = await this.doFetch(this.url, this.post({ token: this.token, text: item.text, turn: turn.id, tone: this.tone }, ac.signal));
      if (!res.ok || !res.body) throw new Error(`speech ${res.status}`);
      if (gen !== this.gen) return;
      turn.capable = res.headers?.get("x-tts-turn") === "1"; // TC1 · TC2
      if (turn.capable) this.pump(); // 머리글 기다리며 쌓인 글을 이어 넣는다
      const reader = res.body.getReader();
      let odd: number | null = null; // 16bit 샘플이 청크 경계에서 쪼개졌을 때의 앞 바이트
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (gen !== this.gen) return;
        if (!ok) {
          ok = true;
          clearTimeout(timer); // 첫 소리 이후엔 시간 상한을 걸지 않는다(스트림은 끼어들기가 끊는다)
        }
        let bytes = value;
        if (odd !== null) {
          const merged = new Uint8Array(bytes.length + 1);
          merged[0] = odd;
          merged.set(bytes, 1);
          bytes = merged;
          odd = null;
        }
        if (bytes.length % 2 === 1) {
          odd = bytes[bytes.length - 1];
          bytes = bytes.subarray(0, bytes.length - 1);
        }
        if (bytes.length === 0) continue;
        const pcm = new Int16Array(bytes.slice().buffer); // 복사 — 바이트 오프셋이 홀수여도 안전
        const out = new Float32Array(pcm.length);
        for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;
        this.handlers.onPcm(out);
        turn.sent += out.length;
        this.emitCaptions(turn);
      }
      // 추정 위치보다 소리가 짧았던 문장 = 글자 비율 위치.
      const total = turn.sent / PCM_RATE;
      if (ok && gen === this.gen) for (const m of turn.marks.splice(0)) this.handlers.onCaption?.(m.text, (total * m.before) / turn.syl - total);
    } catch {
      if (gen !== this.gen) return; // 끼어들기 · 닫힘 = 실패 아님
      ok = false;
    } finally {
      clearTimeout(timer);
    }
    if (gen !== this.gen) return;
    this.inFlight = false;
    this.abort = null;
    this.turn = null;
    this.fails = ok ? 0 : this.fails + 1; // F3
    if (this.fails >= SPEECH_TTS_MAX_FAILS) {
      this.closed = true;
      this.buffer = "";
      this.carry = [];
      this.handlers.onFatal("failing"); // F2
      return;
    }
    this.pump();
    if (!this.busy()) this.handlers.onIdle();
  }
}

