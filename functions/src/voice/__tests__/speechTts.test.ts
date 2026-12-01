// T-TTS2 판정표 SP · 토큰 · 배선 — 실 키 · 네트워크 0.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { openGsvToken, sealGsvToken } from "../gsvToken";
import {
  SPEECH_TTS_CHAR_BUDGET,
  SPEECH_TTS_MAX_CHARS,
  SPEECH_TTS_SAMPLE_RATE,
  buildSpeechTtsCredentials,
  chirpVoiceName,
  handleSpeechRequest,
  resetSpeechUsage,
  speechRate,
  stripWavHeader,
  type SpeechDeps,
} from "../speechTts";

const KEY = randomBytes(32).toString("base64");
const NOW = 1_800_000_000_000;
const mkToken = (over: Record<string, unknown> = {}, key = KEY) =>
  sealGsvToken({ kind: "tts", exp: Math.floor(NOW / 1000) + 600, jti: "j1", voice: "ko-KR-Chirp3-HD-Puck", rate: 1.1, charBudget: 20, banned: ["국민은행"], ...over }, key);

function run(body: unknown, synthChunks: Uint8Array[] = [new Uint8Array([1, 2, 3, 4])], opts: { throwAt?: number; signal?: AbortSignal } = {}) {
  const log: { head?: [number, unknown]; written: number[][]; ended: boolean; synthArgs?: unknown[] } = { written: [], ended: false };
  const deps: SpeechDeps = {
    key: KEY,
    nowMs: () => NOW,
    async *synth(voice, rate, text) {
      log.synthArgs = [voice, rate, text];
      let i = 0;
      for (const c of synthChunks) {
        if (opts.throwAt === i) throw new Error("boom");
        i++;
        yield c;
      }
      if (opts.throwAt === i) throw new Error("boom");
    },
  };
  const p = handleSpeechRequest(deps, body, opts.signal ?? new AbortController().signal, {
    head: (s, j) => (log.head = [s, j]),
    write: (b) => log.written.push([...b]),
    end: () => (log.ended = true),
  });
  return p.then((r) => ({ r, log }));
}

test("[SP1] 토큰 없음 · 변조 · 다른 kind · 만료 = 401", async () => {
  resetSpeechUsage();
  for (const body of [{}, { token: "x", text: "안녕" }, { token: mkToken({}, randomBytes(32).toString("base64")), text: "안녕" }, { token: mkToken({ kind: "synth" }), text: "안녕" }, { token: mkToken({ exp: 1 }), text: "안녕" }]) {
    const { r, log } = await run(body);
    assert.equal(r.status, 401);
    assert.deepEqual(log.head, [401, { reason: "token" }]);
    assert.equal(log.synthArgs, undefined);
  }
});

test("[SP6] 정상 = 200 · 토큰 안 목소리 · 속도로 합성 · RIFF 머리 44바이트는 뗀다", async () => {
  resetSpeechUsage();
  const wav = new Uint8Array(48);
  wav.set([0x52, 0x49, 0x46, 0x46]);
  wav.set([9, 9, 9, 9], 44);
  const { r, log } = await run({ token: mkToken(), text: "안녕하세요" }, [wav, new Uint8Array([5, 6])]);
  assert.equal(r.status, 200);
  assert.deepEqual(log.synthArgs, ["ko-KR-Chirp3-HD-Puck", 1.1, "안녕하세요"]);
  assert.deepEqual(log.written, [[9, 9, 9, 9], [5, 6]]);
  assert.equal(log.ended, true);
  assert.equal(stripWavHeader(new Uint8Array([1, 2, 3])).length, 3);
});

test("[SP3] 빈 글 · 숫자 · 400자 초과 = 400", async () => {
  resetSpeechUsage();
  for (const text of ["", "  ", 5, "가".repeat(SPEECH_TTS_MAX_CHARS + 1)]) {
    const { r } = await run({ token: mkToken({ charBudget: 99999 }), text });
    assert.equal(r.status, 400);
  }
});

test("[SP4] 금지어(실존 금융기관 이름) = 422 · 합성 0", async () => {
  resetSpeechUsage();
  const { r, log } = await run({ token: mkToken(), text: "국민은행으로 이체하세요" });
  assert.equal(r.status, 422);
  assert.equal(log.synthArgs, undefined);
});

test("[SP5] 누적 글자가 예산을 넘으면 429 — 같은 토큰만 · 다른 토큰은 별도 장부", async () => {
  resetSpeechUsage();
  const tok = mkToken(); // 예산 20
  assert.equal((await run({ token: tok, text: "가".repeat(15) })).r.status, 200);
  assert.equal((await run({ token: tok, text: "가".repeat(6) })).r.status, 429);
  assert.equal((await run({ token: tok, text: "가".repeat(5) })).r.status, 200);
  assert.equal((await run({ token: mkToken({ jti: "j2" }), text: "가".repeat(15) })).r.status, 200);
});

test("[SP2] warm = 204 · 소리는 버림 · 예산 안 씀", async () => {
  resetSpeechUsage();
  const tok = mkToken({ charBudget: 3 });
  const { r, log } = await run({ token: tok, warm: true });
  assert.equal(r.status, 204);
  assert.deepEqual(log.written, []);
  assert.equal(log.synthArgs?.[2], "네.");
  assert.equal((await run({ token: tok, text: "가가가" })).r.status, 200);
});

test("합성이 첫 소리 전에 실패 = 502 · 소리 낸 뒤 실패 = 200으로 끊는다", async () => {
  resetSpeechUsage();
  assert.equal((await run({ token: mkToken(), text: "안녕" }, [new Uint8Array([1, 2])], { throwAt: 0 })).r.status, 502);
  const mid = await run({ token: mkToken({ jti: "j3" }), text: "안녕" }, [new Uint8Array([1, 2])], { throwAt: 1 });
  assert.equal(mid.r.status, 200);
  assert.equal(mid.log.ended, true);
});

test("[토큰] 봉인 → 열기 왕복 · 자격 모양 · 목소리 이름 · 속도 표", () => {
  const c = buildSpeechTtsCredentials({ url: "https://x/speechTts", key: KEY, nowMs: NOW, liveVoiceName: "Aoede", scenarioId: "card-company-impersonation", banned: ["a"], jti: "J" });
  assert.equal(c.sampleRate, SPEECH_TTS_SAMPLE_RATE);
  const body = openGsvToken(c.token, KEY)!;
  assert.equal(body.kind, "tts");
  assert.equal(body.voice, chirpVoiceName("Aoede"));
  assert.equal(body.rate, 1.0, "T-VOICE1 — 전 시나리오 말 속도 1.0");
  assert.equal(body.charBudget, SPEECH_TTS_CHAR_BUDGET);
  for (const id of ["institutional-impersonation", "card-company-impersonation", "kidnapping-threat"]) assert.equal(speechRate(id), 1.0, id);
  assert.equal(openGsvToken(c.token, randomBytes(32).toString("base64")), null);
});

test("[배선] index.ts가 speechTts를 export · createRealtimeCall이 복제가 아닐 때만 자격 부착 · 응답에서 speechVoiceName 제거", () => {
  const root = path.resolve(__dirname, "../../../src");
  const idx = fs.readFileSync(path.join(root, "index.ts"), "utf8");
  assert.match(idx, /export \{ speechTts \} from "\.\/voice\/speechTtsHttp"/);
  const rt = fs.readFileSync(path.join(root, "realtime/index.ts"), "utf8").replace(/\r\n/g, "\n");
  assert.match(rt, /const \{ speechVoiceName, speechElVoiceId, \.\.\.rest \} = c;/); // T-EL2 — ElevenLabs id도 뺀다
  assert.match(rt, /if \(cloneTts && c\.provider === "gemini"\) return \{ \.\.\.rest, cloneTts \};/);
  assert.match(rt, /speechTts: buildSpeechTtsCredentials\(/);
  const http = fs.readFileSync(path.join(root, "voice/speechTtsHttp.ts"), "utf8");
  assert.match(http, /secrets: \[GSV_TOKEN_KEY, ELEVENLABS_API_KEY\]/); // T-EL2 — ElevenLabs 키 +1
  assert.match(http, /res\.on\("close", \(\) => ac\.abort\(\)\)/);
});
