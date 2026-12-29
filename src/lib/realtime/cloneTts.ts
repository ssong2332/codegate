// 복제 목소리 합성 스트림(Architecture.md §143.6 · §143.10) — Live 출력 전사를 조각으로 잘라 GPT-SoVITS(Modal WSS)에 보내고 PCM을 받는다.
// 재생 · 반이중 · 끊기 대기는 GeminiVoiceSession의 기존 재생 큐가 맡는다(이 모듈은 받은 PCM을 넘기기만 한다).
//
// 자르기 판정표 C(§143.6 · 2026-11-30 개정 — 쉼표 조각마다 따로 합성하면 말이 끊겨 들린다(VQ 청취) · 같은 날 C2 부활: 첫 소리가 조각 길이에 비례해 늦다 — 운영 실통화 24발화, 31~43자 조각 2.4~2.8초)
// | 행 | 조건 | 자르는 곳 |
// | C1 | 턴의 둘째 조각부터 | 첫 `.?!` · 60자 중 먼저 — 문장 단위 |
// | C2 | 턴의 첫 조각만 | 첫 `.?!` · 쉼표 · 25자 중 먼저 — 말을 일찍 시작한다 |
// | C3 | 턴 끝(`final`) | 남은 글 전부 |
// | C4 | 위 어디에도 안 닿음 | 자르지 않고 기다린다 |
export const CLONE_TTS_SAMPLE_RATE = 32000;
// 연결 대기 판정표 CW(§143.18 · 메인 결정 (b) "대기 150초+화면" — 콜드 스타트 실측 134초):
// | 행 | 조건 | 동작 |
// | CW1 | 복제 통화 · 합성 준비 전 | 화면 = 종전 "연결 중…"(status connecting) · 오프닝 · 마이크 전송 보류 |
// | CW2 | 상한 안에 준비 | 통화 연결(onActive) · 오프닝을 보낸다 |
// | CW3 | 상한(150초) 지남 | D5 — 통화를 끝내고 재시도 안내(기본 음성 · 텍스트로 넘어가지 않음) |
// | CW4 | 대기 중 참가자가 끊음 | 종전 끊기(언제든 — 연결 중 화면의 종료 버튼) |
// | CW5 | 준비 전 소켓 닫힘(기동 중 거절 등) | 상한 안이면 2초 뒤 다시 연결 · 상한 넘으면 CW3 |
// | CW6 | 복제 아닌 통화 | 종전 연결 상한 12초 |
export const CLONE_TTS_READY_TIMEOUT_MS = 150_000; // CW3
export const CLONE_TTS_RETRY_MS = 2_000; // CW5
/** 일반 통화의 "연결 중" 상한(종전 값 — CW6). */
export const CALL_CONNECT_TIMEOUT_MS = 12_000;
/** 화면 "연결 중" 상한 — 복제 통화는 합성 상한(CW3)보다 길게 둔다(그 전에 D5 안내가 먼저 나가게). */
export function connectTimeoutMs(cloneCall: boolean): number {
  return cloneCall ? CLONE_TTS_READY_TIMEOUT_MS + 15_000 : CALL_CONNECT_TIMEOUT_MS;
}

const END = /[.?!…。？！]/;
const END_OR_COMMA = /[.?!…。？！,，]/;

/** 버퍼에서 보낼 조각 하나를 떼어 낸다. null = 아직 보낼 것 없음. `first` = 턴의 첫 조각(C2). */
export function takeTtsChunk(buffer: string, final: boolean, first = false): { chunk: string; rest: string } | null {
  const text = buffer.replace(/^\s+/, "");
  if (!text) return null;
  const limit = first ? 25 : 60;
  const end = first ? END_OR_COMMA : END;
  let cut = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    // 숫자 속 쉼표 · 소수점(324,000 · 3.5)은 자르는 곳이 아니다 — 뒤가 아직 안 왔으면 기다린다
    const inNumber = (ch === "," || ch === ".") && /\d/.test(text[i - 1] ?? "") && (i + 1 < text.length ? /\d/.test(text[i + 1]) : !final);
    if (end.test(ch) && !inNumber) {
      // 마침표 여럿(…, ?!)은 한 덩어리로
      while (i + 1 < text.length && end.test(text[i + 1])) i++;
      cut = i + 1;
      break;
    }
    if (i + 1 >= limit) {
      // 낱말 중간에서 자르지 않는다 — 마지막 공백까지
      const sp = text.lastIndexOf(" ", i);
      cut = sp > 0 ? sp : i + 1;
      break;
    }
  }
  if (cut < 0) return final ? { chunk: text.trim(), rest: "" } : null;
  const chunk = text.slice(0, cut).trim();
  return chunk ? { chunk, rest: text.slice(cut) } : null;
}

export type CloneTtsHandlers = {
  onPcm: (samples: Float32Array) => void;
  /** D5 — 연결 실패 · 끊김(재연결 1회 뒤). 통화를 끝내고 재시도를 안내한다. */
  onFatal: (why: string) => void;
  /** 대기 조각 0이 됐다(마지막 PCM 뒤). 끊기 대기 · 마이크 게이트가 다시 판정한다. */
  onIdle: () => void;
  /** 보내기 직전 글 가드(실존 기관명 등 — 클라 Live 가드). 빈 문자열이면 보내지 않는다. */
  guard: (text: string) => string;
  /** 자막 — 소리가 있는 문장 1개(보낸 글). `fromEndSec` = 지금까지 넘긴 PCM의 끝에서 그 문장 첫 소리까지(0 이하). */
  onCaption?: (text: string, fromEndSec: number) => void;
};

type Sock = Pick<WebSocket, "send" | "close" | "readyState"> & {
  onopen: ((ev: Event) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  onerror: ((ev: Event) => void) | null;
  binaryType: BinaryType;
};

export class CloneTtsStream {
  private sock: Sock | null = null;
  private ready = false;
  private buffer = "";
  /** 턴이 끝났는데 아직 못 보낸 꼬리가 있다 — 앞 조각이 끝나면 문장부호 없이도 보낸다(C3). */
  private flushTail = false;
  /** 다음에 뗄 조각이 턴의 첫 조각이다(C2) — 새 통화 · 턴 꼬리까지 다 보냄 · cancel 뒤. */
  private turnFirst = true;
  private nextId = 1;
  /** 보냈지만 `done`이 안 온 조각 id. */
  private inFlight = new Set<number>();
  /** 첫 PCM을 아직 못 받은 조각의 글(자막). */
  private captions = new Map<number, string>();
  /** 지금 받아 들이는 id(취소 뒤 늦게 온 PCM은 버린다). */
  private acceptFrom = 1;
  private reconnects = 0;
  private closed = false;
  private readyWaiters: ((ok: boolean) => void)[] = [];
  /** CW5 — 준비 전 닫힘을 다시 연결해도 되는 마지막 시각(open이 정한다). */
  private openDeadline = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly url: string;
  private readonly token: string;
  private handlers: CloneTtsHandlers;
  private readonly makeSocket: (url: string) => Sock;
  private readonly now: () => number;

  // 매개변수 속성은 쓰지 않는다 — 루트 시험이 Node 타입 지우기(--experimental-strip-types)로 돈다.
  constructor(url: string, token: string, handlers: CloneTtsHandlers, makeSocket?: (url: string) => Sock, now: () => number = Date.now) {
    this.url = url;
    this.token = token;
    this.handlers = handlers;
    this.makeSocket = makeSocket ?? ((u) => new WebSocket(u) as unknown as Sock);
    this.now = now;
  }

  /** 연결 · 인증 · 참조 준비까지. 상한 안에 못 끝내면 false(D5 · CW3). */
  open(timeoutMs = CLONE_TTS_READY_TIMEOUT_MS): Promise<boolean> {
    this.openDeadline = this.now() + timeoutMs;
    this.connect();
    return new Promise((resolve) => {
      if (this.ready) return resolve(true);
      const waiter = (ok: boolean) => {
        clearTimeout(t);
        resolve(ok);
      };
      // CW3 — 상한: 기다리던 연결을 접는다(늦게 준비돼도 쓰지 않는다 · 닫힘이 onFatal을 다시 부르지 않게 closed 먼저).
      const t = setTimeout(() => {
        this.readyWaiters = this.readyWaiters.filter((w) => w !== waiter);
        this.close();
        resolve(false);
      }, timeoutMs);
      this.readyWaiters.push(waiter);
    });
  }

  private connect() {
    const s = this.makeSocket(this.url);
    this.sock = s;
    s.binaryType = "arraybuffer";
    s.onopen = () => s.send(JSON.stringify({ type: "auth", token: this.token }));
    s.onmessage = (ev) => this.onMessage(ev.data);
    s.onclose = () => this.onClose();
    s.onerror = () => {};
  }

  private onMessage(data: unknown) {
    if (typeof data === "string") {
      const m = JSON.parse(data) as { type: string; id?: number };
      if (m.type === "ready") {
        this.ready = true;
        this.readyWaiters.splice(0).forEach((w) => w(true));
        this.pump(false);
      } else if (m.type === "done" || m.type === "rejected") {
        if (m.id !== undefined) this.inFlight.delete(m.id);
        this.pump(false);
        if (!this.busy()) this.handlers.onIdle();
      }
      return;
    }
    const buf = data as ArrayBuffer;
    if (buf.byteLength < 6) return;
    const id = new DataView(buf).getUint32(0, true);
    if (id < this.acceptFrom || !this.inFlight.has(id)) return;
    const pcm = new Int16Array(buf.slice(4));
    const out = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;
    this.handlers.onPcm(out);
    const caption = this.captions.get(id);
    if (caption) {
      this.captions.delete(id);
      this.handlers.onCaption?.(caption, -out.length / CLONE_TTS_SAMPLE_RATE);
    }
  }

  private onClose() {
    const wasReady = this.ready;
    this.ready = false;
    this.sock = null;
    if (this.closed) return;
    this.inFlight.clear();
    if (wasReady && this.reconnects < 1) {
      this.reconnects++; // UI5 — 통화 중 1회 재연결(같은 토큰)
      this.connect();
      return;
    }
    // CW5 — 아직 준비 전(콜드 기동 중 거절 등)이면 상한 안에서 다시 잇는다(상한은 open의 타이머가 맡는다).
    if (!wasReady && this.readyWaiters.length > 0 && this.now() + CLONE_TTS_RETRY_MS < this.openDeadline) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (!this.closed) this.connect();
      }, CLONE_TTS_RETRY_MS);
      return;
    }
    this.readyWaiters.splice(0).forEach((w) => w(false));
    this.closed = true;
    this.handlers.onFatal(wasReady ? "closed" : "connect");
  }

  /** Live 출력 전사 조각. */
  push(text: string) {
    this.buffer += text;
    this.pump(false);
  }

  /** Live 턴 끝 — 남은 글을 다 보낸다(C3). */
  endTurn() {
    this.flushTail = true;
    this.pump(false);
  }

  /** 끼어들기 · 사고 문장 차단 — 대기 · 진행 중 합성 전부 버린다. */
  cancel() {
    this.buffer = "";
    this.flushTail = false;
    this.turnFirst = true;
    this.acceptFrom = this.nextId;
    const had = this.inFlight.size > 0;
    this.inFlight.clear();
    if (this.sock && this.ready) this.sock.send(JSON.stringify({ type: "cancel" }));
    if (had) this.handlers.onIdle();
  }

  /** 합성 대기 · 진행 중 조각이 있는가(Live 턴이 끝나도 사기범이 아직 말하는 중). */
  busy(): boolean {
    return this.inFlight.size > 0 || this.buffer.trim() !== "";
  }

  /** 아직 합성에 넘기지 않은 글 = 소리가 난 적 없는 꼬리(통화를 끝낼 때 저장에서 뺀다 — `dropUnsentTail`). */
  unsentText(): string {
    return this.buffer;
  }

  /** §143.21 판정표 HO — 벨 울리는 동안 미리 연 스트림을 통화 세션이 넘겨받을 때 처리기를 바꿔 낀다. */
  setHandlers(handlers: CloneTtsHandlers) {
    this.handlers = handlers;
  }

  /** 닫혔다(실패 · 상한 · close) — 넘겨받지 않고 새로 연다. */
  isClosed(): boolean {
    return this.closed;
  }

  close() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.readyWaiters.splice(0).forEach((w) => w(false)); // 기다리던 open = 실패(상한 타이머도 함께 푼다)
    this.sock?.close();
    this.sock = null;
  }

  // C4 — 한 번에 한 조각만 보낸다(앞 조각 합성이 끝나면 다음).
  private pump(final: boolean) {
    if (!this.ready || !this.sock) return;
    while (this.inFlight.size === 0) {
      const t = takeTtsChunk(this.buffer, final || this.flushTail, this.turnFirst);
      if (!t) {
        if (this.flushTail && !this.buffer.trim()) {
          this.flushTail = false;
          this.turnFirst = true;
        }
        return;
      }
      this.buffer = t.rest;
      this.turnFirst = false;
      const text = this.handlers.guard(t.chunk);
      if (!text) continue;
      const id = this.nextId++;
      this.inFlight.add(id);
      this.captions.set(id, text);
      this.sock.send(JSON.stringify({ type: "say", id, text }));
    }
  }
}

// ── §143.21 복제 통화 첫 음성 단축 — 벨이 울리는 동안(자격증명 미리 받기 직후) 합성 연결을 미리 열어 두고, 받기 뒤 통화 세션이
// 넘겨받는다(`micHandoff.ts`와 같은 발상). 합성 준비(참조 받기 · 첫 합성 준비)가 받기 전에 끝나 "연결 중" 대기가 0에 가까워진다.
//
// 넘겨받기 판정표 HO:
// | 행 | 조건 | 결과 |
// | HO1 | 미리 받은 자격증명에 cloneTts 있음 | 그 자리에서 스트림을 열어 둔다(앞서 열어 둔 것은 닫는다) |
// | HO2 | 세션이 같은 토큰으로 넘겨받음 · 아직 열려 있음 | 그 스트림 · 준비 약속을 넘긴다(한 번만) |
// | HO3 | 토큰이 다름(미리 받기가 상해 새로 발급 등) | 미리 연 것은 닫고 null — 세션이 새로 연다(종전) |
// | HO4 | 미리 연 스트림이 닫힘(실패 · 상한) | null — 세션이 새로 연다 |
// | HO5 | 통화 화면이 내려감(받지 않고 떠남) | 닫는다(GPU 연결을 붙잡아 두지 않는다) |

/** 세션이 같은 변수로 다루는 합성 스트림의 겉모양 — 복제(`CloneTtsStream`)와 일반 통화(`SpeechTtsStream` · T-TTS2)가 함께 맞춘다. */
export type TtsStreamLike = Pick<CloneTtsStream, "push" | "endTurn" | "cancel" | "busy" | "unsentText" | "close" | "setHandlers" | "isClosed"> & {
  open(timeoutMs?: number): Promise<boolean>;
  /** 이 대답의 말 속도 종류(일반 통화 Chirp만 · 복제는 없음). */
  setTone?(tone: string | undefined): void;
};

type Slot<S extends TtsStreamLike> = { token: string; stream: S; ready: Promise<boolean> };

const NOOP: CloneTtsHandlers = { onPcm: () => {}, onFatal: () => {}, onIdle: () => {}, guard: (t) => t };

export function createCloneTtsHandoff<S extends TtsStreamLike = CloneTtsStream>(make: (url: string, token: string, h: CloneTtsHandlers) => S) {
  let slot: Slot<S> | null = null;
  const release = () => {
    slot?.stream.close();
    slot = null;
  };
  return {
    /** HO1 */
    start(creds: { url: string; token: string }) {
      if (slot?.token === creds.token && !slot.stream.isClosed()) return;
      release();
      const stream = make(creds.url, creds.token, NOOP);
      slot = { token: creds.token, stream, ready: stream.open() };
    },
    /** HO2 ~ HO4 */
    claim(token: string): { stream: S; ready: Promise<boolean> } | null {
      const s = slot;
      slot = null;
      if (!s) return null;
      if (s.token !== token || s.stream.isClosed()) {
        s.stream.close();
        return null;
      }
      return { stream: s.stream, ready: s.ready };
    },
    /** HO5 */
    release,
  };
}

export const cloneTtsHandoff = createCloneTtsHandoff((url, token, h) => new CloneTtsStream(url, token, h));
