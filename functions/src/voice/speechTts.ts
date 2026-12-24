// T-TTS2(docs/research/gemini-tts-call-voice-design-2026-12-01.md) — 일반 통화 사기범 목소리를 Cloud TTS Chirp 3 HD로 합성하는 중계의 순수 로직.
// 클라(`src/lib/realtime/speechTts.ts`)가 Live 출력 전사를 조각으로 잘라 조각마다 HTTP 요청 → 이 판정 → Chirp 스트림 PCM(24kHz · 16bit)을 응답 본문으로 흘린다.
// 토큰(`createRealtimeCall`이 봉인 · 키는 GSV_TOKEN_KEY 재사용)만 믿는다 — 클라가 목소리 · 예산을 바꿀 수 없다. 속도는 종류 이름(`tone`)만 받고 숫자는 `TONE_RATE`가 정한다.
//
// 요청 판정표 SP(조각 하나 = 요청 하나 · 판정 순서대로):
// | 행  | 조건                                           | 결과 |
// | SP1 | 토큰 열기 실패 · kind ≠ tts · 만료                  | 401 `token` |
// | SP2 | `warm` 요청                                     | 합성 후 버림 · 204 (예산 안 씀) |
// | SP3 | 글이 비었거나 문자열이 아님 · 400자 초과              | 400 `text` |
// | SP4 | 글에 금지어(실존 금융기관 이름)                      | 422 `banned` |
// | SP5 | 이 토큰의 누적 글자 + 이번 글자 > 예산                | 429 `budget` |
// | SP6 | 그 밖                                           | 200 · PCM 스트림 |
//
// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §2-3 · §5-3) — 토큰 `engine:"elevenlabs"`면 합성만 갈래(위 SP 판정은 엔진 무관 · AC-050):
// | 행  | 조건                                                        | 동작 |
// | EF0 | 끼어들기(클라 abort)로 실패                                    | ElevenLabs 실패로 치지 않는다 — 폴백 0 · 그 통화 엔진 유지 |
// | EF1 | ElevenLabs가 첫 소리 전에 실패(4xx · 5xx · 첫 바이트 시한 초과 · 키 없음) | 같은 요청 안에서 토큰의 Chirp 목소리로 다시 합성 |
// | EF2 | EF1 · EF3 뒤 같은 jti                                         | 통화 끝까지 Chirp(Q5 ⭐ (가)) |
// | EF3 | 소리 일부 나간 뒤 끊김                                         | 그 조각은 거기서 끝 · 다음 조각은 EF2 |
// | EF5 | `warm`                                                     | Chirp만 데운다(ElevenLabs 0원) |
// | EF7 | 계정 한도 계열 실패(401 quota · 402 · 429 — 무료 요금제 월 10,000크레딧 소진 · 동시 요청 한도) | EF1 · EF2 + 이 인스턴스 10분간 모든 통화 ElevenLabs 시도 0(그 통화부터 Chirp · 헛요청 지연 0) |
// | U1  | 이 jti의 ElevenLabs 누적 + 이번 글자 > `elCharBudget`(3,000)       | 그 조각부터 Chirp(429 아님 · 통화를 끊지 않는다) |
// | U2  | ElevenLabs 첫 소리가 나간 조각                                  | uid 일일 사용량에 글자 수 더함(요청당 1회 · 폴백 조각 0) |
// T-TTS5 — 턴 이어 넣기(Chirp만 · 엔진 무관 SP 판정은 그대로). 클라가 `turn`(≤40자)을 실어 첫 글을 보내면 그 응답이 턴 스트림이 된다(머리글 `x-tts-turn: 1`) —
// Chirp 합성 스트림 하나를 턴 동안 열어 두고 문장이 올 때마다 같은 스트림에 넣어 문장 사이 억양 문맥을 잇는다(2026-12-02 실측: 첫 소리 지연 조각마다 요청과 같다).
// | 행  | 조건                                                        | 결과 |
// | TT1 | `turn` 있음 · 글 있음 · 이 요청이 Chirp로 합성(ElevenLabs 아님)       | 턴 스트림 열기 · 응답에 `x-tts-turn: 1` · 턴 레지스트리에 등록 |
// | TT2 | `turn` + `append` + 글 · 열린 턴 있음(SP3 · SP4 · SP5 통과)          | 그 스트림에 글 넣기 · 204 |
// | TT3 | `turn` + `append` · 열린 턴 없음(끝남 · 다른 인스턴스 · ElevenLabs)     | 409 `turn`(예산 안 씀) — 클라가 새 턴으로 연다 |
// | TT4 | `turn` + `end`                                             | 입력 닫기(남은 합성은 끝까지) · 204(없어도 204) |
// | TT5 | 마지막 글 뒤 `TURN_IDLE_MS` 무입력                                | 서버가 입력 닫기(Google 스트림 5초 무입력 끊김보다 앞) |
// | TT6 | 클라 abort(끼어들기) · 합성 실패                                 | 스트림 · 레지스트리 정리 — 뒤 append는 TT3 |
// `turn` 없음 = 종전(조각 = 요청 하나). ElevenLabs · EF1 폴백 · warm은 턴 스트림이 아니다(머리글 없음 → 클라는 조각마다 요청 = 종전).
// ⚠️ shortcut: 열린 턴은 그 인스턴스 메모리에만 있다 — append가 다른 인스턴스로 가면 TT3(409)이라 그 문장부터 새 턴(= 종전 소리). 인스턴스가 여럿일수록 문맥 이음이 줄 뿐 틀리지는 않는다.
// ⚠️ shortcut: 예산은 인스턴스 메모리 합계다 — 인스턴스가 여럿이면 인스턴스 수만큼 늘 수 있다(상한은 토큰 수명 25분 · 요청당 400자). 정확한 합계가 필요해지면 Firestore 카운터로.
import { openGsvToken, gsvExp, sealGsvToken } from "./gsvToken";

export const SPEECH_TTS_SAMPLE_RATE = 24000;
export const SPEECH_TTS_TOKEN_TTL_MS = 25 * 60_000; // 통화 20분 + 여유(클론 토큰과 같다)
export const SPEECH_TTS_CHAR_BUDGET = 8000; // 20분 통화의 사기범 발화(추정 분당 250~300자 × 절반) 위로 넉넉히
export const SPEECH_TTS_MAX_CHARS = 400; // 클라 조각은 60자 이하 — 오작동 · 악용 상한
export const SPEECH_TTS_WARM_TEXT = "네.";
export const TURN_ID_MAX = 40;
/** TT5 — Google 스트리밍은 입력이 5초 끊기면 끊긴다(Q7). 그 앞에 서버가 입력을 닫는다. */
export const TURN_IDLE_MS = 4000;
const TURN_REGISTRY_MAX = 200;
/** U1 — 통화(토큰)당 ElevenLabs 글자 예산. Q10 무료 요금제(월 10,000크레딧 · Flash v2.5 글자당 0.5 = 월 약 20,000자 · 추정)라 하루 상한(U2)과 같게 작게 · 넘으면 Chirp로 이어감. */
export const EL_CHAR_BUDGET = 3000;
/** EF7 — 계정 한도 계열 상태 코드 · 그 뒤 이 인스턴스가 ElevenLabs를 쉬는 시간. */
export const EL_ACCOUNT_LIMIT_STATUSES: readonly number[] = [401, 402, 429];
export const EL_ACCOUNT_COOLDOWN_MS = 10 * 60_000;
/** ⭐ 사용자가 들은 모델(설계 §3) — 다른 모델은 소리 · 단가 · 지연이 다르다. */
export const EL_MODEL = "eleven_flash_v2_5";
/** EF1 — ElevenLabs 첫 바이트 시한. 넘으면 Chirp로(클라 조각 시한 12초 · 연속 3회 → Live 음성보다 훨씬 앞). ⚠️ 추정값 — 측정 M-E1 뒤 조정. */
export const EL_FIRST_BYTE_TIMEOUT_MS = 2500;
const VOICE_PREFIX = "ko-KR-Chirp3-HD-";

/** Q4 — 시나리오별 말 속도(부재 = 1.0). 2026-12-01 사용자 승인: 전 시나리오 1.0이라 비워 둔다(예외가 생기면 여기에만 넣는다). */
export const SPEECH_RATE_BY_SCENARIO: Readonly<Record<string, number>> = {};
export const speechRate = (scenarioId: string): number => SPEECH_RATE_BY_SCENARIO[scenarioId] ?? 1.0;
/** 상황별 말 속도(2026-12-24 사용자가 샘플을 듣고 정함) — 요청은 종류 이름만 싣고 숫자는 여기만 안다. 부재 · 모르는 값 = 토큰 값(1.0). */
export const TONE_RATE = { angry: 1.12, slow: 0.86 } as const;
export const chirpVoiceName = (liveVoiceName: string): string => `${VOICE_PREFIX}${liveVoiceName}`;

/** `createRealtimeCall`이 클라에 내리는 자격. 이름 · 속도 · 예산 · 금지어는 암호문 안에만 있다. */
export function buildSpeechTtsCredentials(input: {
  url: string;
  key: string;
  nowMs: number;
  liveVoiceName: string;
  scenarioId: string;
  banned: readonly string[];
  jti: string;
  /** T-EL2 ET2 — 있으면 ElevenLabs 엔진(`voice`는 Chirp 폴백으로 그대로 봉인). 부재 = 지금 그대로(ET1). */
  elevenLabs?: { voiceId: string; uid: string };
}): { url: string; token: string; sampleRate: number } {
  const token = sealGsvToken(
    {
      kind: "tts",
      exp: gsvExp(input.nowMs, SPEECH_TTS_TOKEN_TTL_MS),
      jti: input.jti,
      voice: chirpVoiceName(input.liveVoiceName),
      rate: speechRate(input.scenarioId),
      charBudget: SPEECH_TTS_CHAR_BUDGET,
      banned: [...input.banned],
      ...(input.elevenLabs
        ? { engine: "elevenlabs", elVoice: input.elevenLabs.voiceId, elModel: EL_MODEL, elCharBudget: EL_CHAR_BUDGET, uid: input.elevenLabs.uid }
        : {}),
    },
    input.key,
  );
  return { url: input.url, token, sampleRate: SPEECH_TTS_SAMPLE_RATE };
}

/** 첫 조각이 WAV 헤더("RIFF" · 44바이트)로 시작하면 뗀다(프로토타입 실측 — 스트림 앞에 붙어 올 때가 있다). */
export function stripWavHeader(first: Uint8Array): Uint8Array {
  const isRiff = first.length >= 44 && first[0] === 0x52 && first[1] === 0x49 && first[2] === 0x46 && first[3] === 0x46;
  return isRiff ? first.subarray(44) : first;
}

/** 턴 스트림의 입력 — 글을 넣으면 합성 스트림이 읽어 간다. `close()` · 무입력 `idleMs`면 끝난다. */
export class TextQueue implements AsyncIterable<string> {
  closed = false;
  private items: string[] = [];
  private wake: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleMs: number;
  constructor(idleMs: number) {
    this.idleMs = idleMs;
    this.arm();
  }
  private arm() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.closed ? null : setTimeout(() => this.close(), this.idleMs);
  }
  push(text: string) {
    if (this.closed) return;
    this.items.push(text);
    this.arm();
    this.wake?.();
  }
  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.wake?.();
  }
  async *[Symbol.asyncIterator](): AsyncGenerator<string> {
    for (;;) {
      const t = this.items.shift();
      if (t !== undefined) yield t;
      else if (this.closed) return;
      else await new Promise<void>((r) => (this.wake = r));
    }
  }
}
const turns = new Map<string, TextQueue>();

const usage = new Map<string, { exp: number; used: number }>();
function chargeBudget(jti: string, exp: number, chars: number, budget: number, nowSec: number): boolean {
  if (usage.size > 500) for (const [k, v] of usage) if (v.exp < nowSec) usage.delete(k);
  const cur = usage.get(jti) ?? { exp, used: 0 };
  if (cur.used + chars > budget) return false;
  cur.used += chars;
  usage.set(jti, cur);
  return true;
}
// T-EL2 — jti별 ElevenLabs 누적 글자(U1) · Chirp로 굳은 통화(EF2). 같은 인스턴스 메모리 shortcut(위와 같은 한계 · 일일 상한 U2가 메운다).
const elUsage = new Map<string, number>();
const elPinnedChirp = new Set<string>();
let elAccountCooldownUntil = 0; // EF7
/** 시험용 — 예산 장부 비우기. */
export function resetSpeechUsage(): void {
  usage.clear();
  turns.clear();
  elUsage.clear();
  elPinnedChirp.clear();
  elAccountCooldownUntil = 0;
}

export type SpeechDeps = {
  key: string;
  nowMs: () => number;
  /** 한 조각 합성 스트림(PCM 청크). `signal`이 중단되면 멈춘다. */
  synth: (voice: string, rate: number, text: string, signal: AbortSignal) => AsyncIterable<Uint8Array>;
  /** T-TTS5 — 턴 합성 스트림(입력 글이 올 때마다 같은 스트림에 넣는다). 부재 = 턴 이어 넣기 끔(늘 조각마다). */
  synthTurn?: (voice: string, rate: number, input: AsyncIterable<string>, signal: AbortSignal) => AsyncIterable<Uint8Array>;
  /** 시험용 — 턴 무입력 시한(기본 `TURN_IDLE_MS`). */
  turnIdleMs?: number;
  /** T-EL2 — ElevenLabs 한 조각 스트림(PCM 24kHz). 실패는 던진다(`status` 숫자가 있으면 로그에). 부재 = ElevenLabs 끔(늘 Chirp). */
  synthEl?: (voiceId: string, model: string, text: string, signal: AbortSignal) => AsyncIterable<Uint8Array>;
  /** U2 — uid 일일 ElevenLabs 글자 더하기. 응답을 끝내기 전에 기다린다. */
  chargeElDaily?: (uid: string, chars: number) => Promise<void>;
  /** 시험용 — 첫 바이트 시한(기본 `EL_FIRST_BYTE_TIMEOUT_MS`). */
  elFirstByteTimeoutMs?: number;
};
export type SpeechSink = {
  head(status: number, json?: Record<string, unknown>, headers?: Record<string, string>): void;
  write(chunk: Uint8Array): void;
  end(): void;
};

/** 판정표 SP — 결과를 sink에 쓴다. 던지지 않는다(합성 실패는 아직 머리글을 안 보냈으면 502 · 보냈으면 그냥 끊는다). */
export async function handleSpeechRequest(deps: SpeechDeps, body: unknown, signal: AbortSignal, sink: SpeechSink): Promise<{ status: number; chars: number; firstByteMs: number | null; engine?: "chirp" | "elevenlabs"; elFallback?: number | null }> {
  const t0 = deps.nowMs();
  const fail = (status: number, reason: string) => {
    sink.head(status, { reason });
    sink.end();
    return { status, chars: 0, firstByteMs: null };
  };
  const b = (body && typeof body === "object" ? body : {}) as { token?: unknown; text?: unknown; warm?: unknown; turn?: unknown; append?: unknown; end?: unknown; tone?: unknown };
  const p = typeof b.token === "string" ? openGsvToken(b.token, deps.key) : null;
  const nowSec = Math.floor(deps.nowMs() / 1000);
  if (!p || p.kind !== "tts" || p.exp <= nowSec || typeof p.voice !== "string" || typeof p.rate !== "number") return fail(401, "token"); // SP1
  const warm = b.warm === true;
  const jti = typeof p.jti === "string" ? p.jti : "-";
  const tkey = typeof b.turn === "string" && b.turn && b.turn.length <= TURN_ID_MAX && !warm ? `${jti}:${b.turn}` : null;
  if (tkey && b.end === true) {
    turns.get(tkey)?.close(); // TT4
    sink.head(204);
    sink.end();
    return { status: 204, chars: 0, firstByteMs: null };
  }
  let text: string = SPEECH_TTS_WARM_TEXT;
  if (!warm) {
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > SPEECH_TTS_MAX_CHARS) return fail(400, "text"); // SP3
    text = b.text;
    const banned = Array.isArray(p.banned) ? (p.banned as unknown[]).filter((x): x is string => typeof x === "string") : [];
    if (banned.some((w) => text.includes(w))) return fail(422, "banned"); // SP4
    const budget = typeof p.charBudget === "number" ? p.charBudget : SPEECH_TTS_CHAR_BUDGET;
    if (tkey && b.append === true) {
      const q = turns.get(tkey);
      if (!q || q.closed) return fail(409, "turn"); // TT3 — 예산은 새 턴이 낸다
      if (!chargeBudget(jti, p.exp, text.length, budget, nowSec)) return fail(429, "budget"); // SP5
      q.push(text); // TT2
      sink.head(204);
      sink.end();
      return { status: 204, chars: text.length, firstByteMs: null };
    }
    if (!chargeBudget(jti, p.exp, text.length, budget, nowSec)) return fail(429, "budget"); // SP5
  }
  const rate = b.tone === "angry" || b.tone === "slow" ? TONE_RATE[b.tone] : p.rate;
  let first = true;
  let firstByteMs: number | null = null;
  let headSent = false;
  let turnMode = false;
  let lastStatus = 0;
  /** 한 스트림을 흘린다. 'ok' · 첫 소리 전 실패 'before' · 소리 낸 뒤 실패 'after'. */
  const pump = async (it: AsyncIterable<Uint8Array>, onFirst?: () => void): Promise<"ok" | "before" | "after"> => {
    try {
      for await (const chunk of it) {
        if (signal.aborted) break;
        if (warm) continue; // SP2 — 버린다
        let out = chunk;
        if (first) {
          out = stripWavHeader(chunk);
          first = false;
        }
        if (!out.length) continue;
        if (!headSent) {
          sink.head(200, undefined, turnMode ? { "x-tts-turn": "1" } : undefined);
          headSent = true;
          firstByteMs = deps.nowMs() - t0;
          onFirst?.();
        }
        sink.write(out);
      }
      return "ok";
    } catch (e) {
      lastStatus = typeof (e as { status?: unknown })?.status === "number" ? (e as { status: number }).status : 0;
      return headSent ? "after" : "before";
    }
  };
  let engine: "chirp" | "elevenlabs" = "chirp";
  let elFallback: number | null = null;
  const daily: { p?: Promise<void> } = {};
  const elVoice = p.engine === "elevenlabs" && typeof p.elVoice === "string" ? p.elVoice : null;
  const elBudget = typeof p.elCharBudget === "number" ? p.elCharBudget : EL_CHAR_BUDGET;
  // EF5 · EF2 · U1 — 데우기 · 굳은 통화 · 예산 초과는 Chirp.
  const useEl =
    !warm && elVoice !== null && deps.synthEl !== undefined && !elPinnedChirp.has(jti) && deps.nowMs() >= elAccountCooldownUntil && (elUsage.get(jti) ?? 0) + text.length <= elBudget;
  let res: "ok" | "before" | "after" = "before";
  if (useEl) {
    engine = "elevenlabs";
    const timeout = new AbortController();
    const onAbort = () => timeout.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => timeout.abort(), deps.elFirstByteTimeoutMs ?? EL_FIRST_BYTE_TIMEOUT_MS);
    const model = typeof p.elModel === "string" ? p.elModel : EL_MODEL;
    res = await pump(deps.synthEl!(elVoice, model, text, timeout.signal), () => {
      clearTimeout(timer);
      elUsage.set(jti, (elUsage.get(jti) ?? 0) + text.length);
      if (typeof p.uid === "string" && deps.chargeElDaily) daily.p = deps.chargeElDaily(p.uid, text.length).catch(() => undefined); // U2
    });
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
    if (res === "ok" && !headSent && !signal.aborted) res = "before"; // 빈 스트림도 실패
    if (signal.aborted) res = "ok"; // EF0 — 끼어들기는 실패가 아니다(폴백 · 고정 0)
    else if (res !== "ok") {
      elPinnedChirp.add(jti); // EF2
      elFallback = lastStatus;
      if (EL_ACCOUNT_LIMIT_STATUSES.includes(lastStatus)) elAccountCooldownUntil = deps.nowMs() + EL_ACCOUNT_COOLDOWN_MS; // EF7
    }
    if (res === "before") engine = "chirp"; // EF1 — 같은 요청 안에서 Chirp로
  }
  if (!useEl || res === "before") {
    first = true;
    let q: TextQueue | null = null;
    if (tkey && !warm && !useEl && deps.synthTurn && turns.size < TURN_REGISTRY_MAX) {
      q = new TextQueue(deps.turnIdleMs ?? TURN_IDLE_MS); // TT1
      q.push(text);
      turns.set(tkey, q);
      turnMode = true;
    }
    try {
      res = await pump(q ? deps.synthTurn!(p.voice, rate, q, signal) : deps.synth(p.voice, rate, text, signal));
    } finally {
      if (q) {
        q.close(); // TT6
        if (turns.get(tkey!) === q) turns.delete(tkey!);
      }
    }
    if (res === "before") return fail(502, "synth");
  }
  if (warm) {
    sink.head(204);
  } else if (!headSent && !signal.aborted) {
    return fail(502, "empty");
  }
  if (daily.p) await daily.p;
  sink.end();
  return { status: warm ? 204 : headSent ? 200 : 499, chars: warm ? 0 : text.length, firstByteMs, engine, elFallback };
}
