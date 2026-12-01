// T-TTS2(docs/research/gemini-tts-call-voice-design-2026-12-01.md) — 일반 통화 사기범 목소리를 Cloud TTS Chirp 3 HD로 합성하는 중계의 순수 로직.
// 클라(`src/lib/realtime/speechTts.ts`)가 Live 출력 전사를 조각으로 잘라 조각마다 HTTP 요청 → 이 판정 → Chirp 스트림 PCM(24kHz · 16bit)을 응답 본문으로 흘린다.
// 토큰(`createRealtimeCall`이 봉인 · 키는 GSV_TOKEN_KEY 재사용)만 믿는다 — 클라가 목소리 · 속도 · 예산을 바꿀 수 없다.
//
// 요청 판정표 SP(조각 하나 = 요청 하나 · 판정 순서대로):
// | 행  | 조건                                           | 결과 |
// | SP1 | 토큰 열기 실패 · kind ≠ tts · 만료                  | 401 `token` |
// | SP2 | `warm` 요청                                     | 합성 후 버림 · 204 (예산 안 씀) |
// | SP3 | 글이 비었거나 문자열이 아님 · 400자 초과              | 400 `text` |
// | SP4 | 글에 금지어(실존 금융기관 이름)                      | 422 `banned` |
// | SP5 | 이 토큰의 누적 글자 + 이번 글자 > 예산                | 429 `budget` |
// | SP6 | 그 밖                                           | 200 · PCM 스트림 |
// ⚠️ shortcut: 예산은 인스턴스 메모리 합계다 — 인스턴스가 여럿이면 인스턴스 수만큼 늘 수 있다(상한은 토큰 수명 25분 · 요청당 400자). 정확한 합계가 필요해지면 Firestore 카운터로.
import { openGsvToken, gsvExp, sealGsvToken } from "./gsvToken";

export const SPEECH_TTS_SAMPLE_RATE = 24000;
export const SPEECH_TTS_TOKEN_TTL_MS = 25 * 60_000; // 통화 20분 + 여유(클론 토큰과 같다)
export const SPEECH_TTS_CHAR_BUDGET = 8000; // 20분 통화의 사기범 발화(추정 분당 250~300자 × 절반) 위로 넉넉히
export const SPEECH_TTS_MAX_CHARS = 400; // 클라 조각은 60자 이하 — 오작동 · 악용 상한
export const SPEECH_TTS_WARM_TEXT = "네.";
const VOICE_PREFIX = "ko-KR-Chirp3-HD-";

/** Q4 — 시나리오별 말 속도(잠정 — 청취로 정한다 · 부재 = 1.0). 문서 §4-1 예시 값. */
export const SPEECH_RATE_BY_SCENARIO: Readonly<Record<string, number>> = {
  "institutional-impersonation": 1.1,
  "card-company-impersonation": 1.05,
};
export const speechRate = (scenarioId: string): number => SPEECH_RATE_BY_SCENARIO[scenarioId] ?? 1.0;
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

const usage = new Map<string, { exp: number; used: number }>();
function chargeBudget(jti: string, exp: number, chars: number, budget: number, nowSec: number): boolean {
  if (usage.size > 500) for (const [k, v] of usage) if (v.exp < nowSec) usage.delete(k);
  const cur = usage.get(jti) ?? { exp, used: 0 };
  if (cur.used + chars > budget) return false;
  cur.used += chars;
  usage.set(jti, cur);
  return true;
}
/** 시험용 — 예산 장부 비우기. */
export function resetSpeechUsage(): void {
  usage.clear();
}

export type SpeechDeps = {
  key: string;
  nowMs: () => number;
  /** 한 조각 합성 스트림(PCM 청크). `signal`이 중단되면 멈춘다. */
  synth: (voice: string, rate: number, text: string, signal: AbortSignal) => AsyncIterable<Uint8Array>;
};
export type SpeechSink = {
  head(status: number, json?: Record<string, unknown>): void;
  write(chunk: Uint8Array): void;
  end(): void;
};

/** 판정표 SP — 결과를 sink에 쓴다. 던지지 않는다(합성 실패는 아직 머리글을 안 보냈으면 502 · 보냈으면 그냥 끊는다). */
export async function handleSpeechRequest(deps: SpeechDeps, body: unknown, signal: AbortSignal, sink: SpeechSink): Promise<{ status: number; chars: number; firstByteMs: number | null }> {
  const t0 = deps.nowMs();
  const fail = (status: number, reason: string) => {
    sink.head(status, { reason });
    sink.end();
    return { status, chars: 0, firstByteMs: null };
  };
  const b = (body && typeof body === "object" ? body : {}) as { token?: unknown; text?: unknown; warm?: unknown };
  const p = typeof b.token === "string" ? openGsvToken(b.token, deps.key) : null;
  const nowSec = Math.floor(deps.nowMs() / 1000);
  if (!p || p.kind !== "tts" || p.exp <= nowSec || typeof p.voice !== "string" || typeof p.rate !== "number") return fail(401, "token"); // SP1
  const warm = b.warm === true;
  let text: string = SPEECH_TTS_WARM_TEXT;
  if (!warm) {
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > SPEECH_TTS_MAX_CHARS) return fail(400, "text"); // SP3
    text = b.text;
    const banned = Array.isArray(p.banned) ? (p.banned as unknown[]).filter((x): x is string => typeof x === "string") : [];
    if (banned.some((w) => text.includes(w))) return fail(422, "banned"); // SP4
    const budget = typeof p.charBudget === "number" ? p.charBudget : SPEECH_TTS_CHAR_BUDGET;
    if (!chargeBudget(typeof p.jti === "string" ? p.jti : "-", p.exp, text.length, budget, nowSec)) return fail(429, "budget"); // SP5
  }
  let first = true;
  let firstByteMs: number | null = null;
  let headSent = false;
  try {
    for await (const chunk of deps.synth(p.voice, p.rate, text, signal)) {
      if (signal.aborted) break;
      if (warm) continue; // SP2 — 버린다
      let out = chunk;
      if (first) {
        out = stripWavHeader(chunk);
        first = false;
      }
      if (!out.length) continue;
      if (!headSent) {
        sink.head(200);
        headSent = true;
        firstByteMs = deps.nowMs() - t0;
      }
      sink.write(out);
    }
  } catch {
    if (!headSent) return fail(502, "synth");
  }
  if (warm) {
    sink.head(204);
  } else if (!headSent && !signal.aborted) {
    return fail(502, "empty");
  }
  sink.end();
  return { status: warm ? 204 : headSent ? 200 : 499, chars: warm ? 0 : text.length, firstByteMs };
}
