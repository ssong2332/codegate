// T-TTS2 — Cloud TTS Chirp 3 HD 중계 HTTP 함수(판정표 SP는 `speechTts.ts`). 서비스 계정(ADC)으로 부른다 — 키 이동 0 · 새 시크릿 0.
// 조각마다 새 스트림(Q7 · 5초 무입력 끊김 회피) · TTS 클라이언트(gRPC 채널)는 인스턴스 전역으로 재사용한다(첫 연결 콜드는 `warm` 요청으로 데운다 — Q8).
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { ELEVENLABS_API_KEY, GSV_TOKEN_KEY } from "../shared/config";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { EL_USAGE_FIELD, usageDocPath } from "../session/voiceEngine";
import { gsvKey } from "./gsvKey";
import { handleSpeechRequest, SPEECH_TTS_SAMPLE_RATE, type SpeechDeps } from "./speechTts";

type StreamClient = { streamingSynthesize(): import("node:stream").Duplex & { cancel?: () => void } };
let clientPromise: Promise<StreamClient> | null = null;
// 라이브러리(gRPC)는 이 함수가 처음 불릴 때만 읽는다 — 다른 함수의 콜드 스타트에 얹지 않는다.
const getClient = (): Promise<StreamClient> =>
  (clientPromise ??= import("@google-cloud/text-to-speech").then((m) => new m.v1.TextToSpeechClient() as unknown as StreamClient));

async function* chirpStream(voice: string, rate: number, text: string, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  const stream = (await getClient()).streamingSynthesize();
  const stop = () => stream.destroy();
  signal.addEventListener("abort", stop, { once: true });
  try {
    stream.write({ streamingConfig: { voice: { languageCode: "ko-KR", name: voice }, streamingAudioConfig: { audioEncoding: "PCM", sampleRateHertz: SPEECH_TTS_SAMPLE_RATE, speakingRate: rate } } });
    stream.write({ input: { text } });
    stream.end();
    for await (const res of stream as AsyncIterable<{ audioContent?: Uint8Array | null }>) {
      if (res.audioContent?.length) yield res.audioContent;
    }
  } finally {
    signal.removeEventListener("abort", stop);
    stream.destroy();
  }
}

// T-TTS5 — 턴 합성 스트림: 같은 gRPC 스트림에 문장이 올 때마다 write(입력이 끝나면 end). 무입력 5초 끊김은 서버 TextQueue가 앞서 닫는다.
async function* chirpTurnStream(voice: string, rate: number, input: AsyncIterable<string>, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  const stream = (await getClient()).streamingSynthesize();
  const stop = () => stream.destroy();
  signal.addEventListener("abort", stop, { once: true });
  try {
    stream.write({ streamingConfig: { voice: { languageCode: "ko-KR", name: voice }, streamingAudioConfig: { audioEncoding: "PCM", sampleRateHertz: SPEECH_TTS_SAMPLE_RATE, speakingRate: rate } } });
    void (async () => {
      try {
        for await (const text of input) stream.write({ input: { text } });
        stream.end();
      } catch {
        stream.destroy();
      }
    })();
    for await (const res of stream as AsyncIterable<{ audioContent?: Uint8Array | null }>) {
      if (res.audioContent?.length) yield res.audioContent;
    }
  } finally {
    signal.removeEventListener("abort", stop);
    stream.destroy();
  }
}

// T-EL2 — ElevenLabs 스트리밍(PCM 24kHz 16bit LE · 키는 Secret만 · 응답 본문은 로그에 0). 실패는 `status`를 단 오류로 던진다 → 판정표 EF1이 Chirp로.
async function* elevenLabsStream(voiceId: string, model: string, text: string, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  const key = ELEVENLABS_API_KEY.value();
  if (!key) throw Object.assign(new Error("el-off"), { status: 0 });
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=pcm_${SPEECH_TTS_SAMPLE_RATE}`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: model, language_code: "ko" }), // 영어권 premade 목소리도 한국어로 읽게(2026-12-01 메인 확인)
    signal,
  });
  if (!res.ok || !res.body) {
    void res.body?.cancel();
    throw Object.assign(new Error("el-http"), { status: res.status });
  }
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value?.length) yield value;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

// U2 — uid 일일 ElevenLabs 글자(서버만 씀 · 규칙상 클라 쓰기 0). `createSession` EL5가 같은 문서를 읽는다.
const chargeElDaily = async (uid: string, chars: number): Promise<void> => {
  ensureFirebaseAdminApp();
  await getFirestore().doc(usageDocPath(uid, Date.now())).set({ [EL_USAGE_FIELD]: FieldValue.increment(chars) }, { merge: true });
};

export const speechTts = onRequest({ secrets: [GSV_TOKEN_KEY, ELEVENLABS_API_KEY], cors: true, timeoutSeconds: 120 }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }
  const key = gsvKey();
  if (!key) {
    res.status(503).json({ reason: "off" });
    return;
  }
  const ac = new AbortController();
  res.on("close", () => ac.abort()); // 끼어들기 = 클라가 요청을 끊음 → Chirp 스트림도 끊는다
  const deps: SpeechDeps = { key, nowMs: () => Date.now(), synth: chirpStream, synthTurn: chirpTurnStream, synthEl: elevenLabsStream, chargeElDaily };
  const r = await handleSpeechRequest(deps, req.body, ac.signal, {
    head: (status, json, headers) => {
      if (json) res.status(status).json(json);
      else {
        res.status(status);
        if (status === 200) res.set({ "content-type": "application/octet-stream", "cache-control": "no-store", "x-accel-buffering": "no", "access-control-expose-headers": "x-tts-turn", ...headers });
      }
    },
    write: (chunk) => res.write(chunk),
    end: () => {
      if (!res.writableEnded) res.end();
    },
  });
  logger.info("[T-TTS2] speech", { status: r.status, chars: r.chars, firstByteMs: r.firstByteMs, engine: r.engine, ...(r.elFallback !== null && r.elFallback !== undefined ? { elFallback: r.elFallback } : {}) }); // 숫자 · 엔진 이름만(글 · 토큰 · 키 0)
});
