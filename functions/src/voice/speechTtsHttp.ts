// T-TTS2 — Cloud TTS Chirp 3 HD 중계 HTTP 함수(판정표 SP는 `speechTts.ts`). 서비스 계정(ADC)으로 부른다 — 키 이동 0 · 새 시크릿 0.
// 조각마다 새 스트림(Q7 · 5초 무입력 끊김 회피) · TTS 클라이언트(gRPC 채널)는 인스턴스 전역으로 재사용한다(첫 연결 콜드는 `warm` 요청으로 데운다 — Q8).
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { GSV_TOKEN_KEY } from "../shared/config";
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

export const speechTts = onRequest({ secrets: [GSV_TOKEN_KEY], cors: true, timeoutSeconds: 60 }, async (req, res) => {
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
  const deps: SpeechDeps = { key, nowMs: () => Date.now(), synth: chirpStream };
  const r = await handleSpeechRequest(deps, req.body, ac.signal, {
    head: (status, json) => {
      if (json) res.status(status).json(json);
      else {
        res.status(status);
        if (status === 200) res.set({ "content-type": "application/octet-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
      }
    },
    write: (chunk) => res.write(chunk),
    end: () => {
      if (!res.writableEnded) res.end();
    },
  });
  logger.info("[T-TTS2] speech", { status: r.status, chars: r.chars, firstByteMs: r.firstByteMs }); // 숫자만(글 · 토큰 0)
});
