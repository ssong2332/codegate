// T-TTS5 판정표 TT1 ~ TT6 — 턴 합성 스트림 하나에 문장을 이어 넣는다. 실 키 · 네트워크 0.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { sealGsvToken } from "../gsvToken";
import { handleSpeechRequest, resetSpeechUsage, TextQueue, type SpeechDeps, type SpeechSink } from "../speechTts";

const KEY = randomBytes(32).toString("base64");
const NOW = 1_800_000_000_000;
const mkToken = (over: Record<string, unknown> = {}) =>
  sealGsvToken({ kind: "tts", exp: Math.floor(NOW / 1000) + 600, jti: "j1", voice: "ko-KR-Chirp3-HD-Orus", rate: 1, charBudget: 40, banned: ["국민은행"], ...over }, KEY);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Log = { head?: [number, unknown, Record<string, string> | undefined]; written: string[]; ended: boolean };
function sinkOf(): { sink: SpeechSink; log: Log } {
  const log: Log = { written: [], ended: false };
  return {
    log,
    sink: { head: (s, j, h) => (log.head = [s, j, h]), write: (b) => log.written.push(Buffer.from(b).toString()), end: () => (log.ended = true) },
  };
}
/** 턴 합성 흉내 — 입력 글 하나당 PCM 한 덩어리(그 글 자체) · 입력이 끝나면 끝. */
const synthTurnLog: { inputs: string[][] } = { inputs: [] };
function deps(over: Partial<SpeechDeps> = {}): SpeechDeps {
  return {
    key: KEY,
    nowMs: () => NOW,
    async *synth(_v, _r, text) {
      yield Buffer.from(`S:${text}`);
    },
    async *synthTurn(_v, _r, input, signal) {
      const seen: string[] = [];
      synthTurnLog.inputs.push(seen);
      for await (const t of input) {
        if (signal.aborted) return;
        seen.push(t);
        yield Buffer.from(`T:${t}`);
      }
    },
    turnIdleMs: 150,
    ...over,
  };
}
const send = (d: SpeechDeps, body: unknown, signal = new AbortController().signal) => {
  const { sink, log } = sinkOf();
  return { done: handleSpeechRequest(d, body, signal, sink), log };
};

test("[TT1 · TT2 · TT4] 턴 열기 = 머리글 · 같은 스트림에 append(204) · end로 응답이 끝난다", async () => {
  resetSpeechUsage();
  synthTurnLog.inputs = [];
  const d = deps();
  const t = mkToken();
  const open = send(d, { token: t, text: "엄마.", turn: "a" });
  await sleep(10);
  assert.deepEqual(open.log.head, [200, undefined, { "x-tts-turn": "1" }]);
  const ap = send(d, { token: t, text: "나야.", turn: "a", append: true });
  const r = await ap.done;
  assert.equal(r.status, 204);
  await sleep(10);
  assert.deepEqual(open.log.written, ["T:엄마.", "T:나야."]);
  assert.equal(open.log.ended, false, "end 전에는 응답이 열려 있다");
  assert.equal((await send(d, { token: t, turn: "a", end: true }).done).status, 204);
  await open.done;
  assert.equal(open.log.ended, true);
  assert.deepEqual(synthTurnLog.inputs, [["엄마.", "나야."]], "합성 스트림은 하나");
  assert.equal((await send(d, { token: t, turn: "a", end: true }).done).status, 204, "없는 턴 end도 204");
});

test("[TT3] 열린 턴 없음 · ElevenLabs 요청 = append 409(예산 안 씀) · 머리글 없음", async () => {
  resetSpeechUsage();
  const d = deps({ async *synthEl(_v, _m, text) { yield Buffer.from(`E:${text}`); } });
  const t = mkToken({ charBudget: 6 });
  const none = await send(d, { token: t, text: "나야.", turn: "zz", append: true }).done;
  assert.equal(none.status, 409);
  // 409가 예산을 안 썼다 — 6자(= "엄마." 3자 × 2)가 그대로 남아 있다
  assert.equal((await send(d, { token: t, text: "엄마.", turn: "q" }).done).status, 200);
  assert.equal((await send(d, { token: t, text: "엄마.", turn: "r" }).done).status, 200);
  const el = mkToken({ engine: "elevenlabs", elVoice: "v", elModel: "m", elCharBudget: 100, jti: "j-el" });
  const open = send(d, { token: el, text: "엄마.", turn: "e" });
  await open.done;
  assert.equal(open.log.head?.[2], undefined, "ElevenLabs 응답은 턴 스트림이 아니다");
  assert.deepEqual(open.log.written, ["E:엄마."]);
  assert.equal((await send(d, { token: el, text: "나야.", turn: "e", append: true }).done).status, 409);
});

test("[SP 판정 유지] append도 금지어 422 · 예산 429 · 글 없음 400 · 토큰 401", async () => {
  resetSpeechUsage();
  const d = deps();
  const t = mkToken({ charBudget: 8 });
  const open = send(d, { token: t, text: "엄마.", turn: "a" }); // 3자
  await sleep(10);
  assert.equal((await send(d, { token: t, text: "국민은행이야.", turn: "a", append: true }).done).status, 422);
  assert.equal((await send(d, { token: t, text: "", turn: "a", append: true }).done).status, 400);
  assert.equal((await send(d, { token: mkToken({ kind: "x" }), text: "나야.", turn: "a", append: true }).done).status, 401);
  assert.equal((await send(d, { token: t, text: "나는 너무너무 많은 글.", turn: "a", append: true }).done).status, 429);
  assert.equal((await send(d, { token: t, text: "나야.", turn: "a", append: true }).done).status, 204);
  await send(d, { token: t, turn: "a", end: true }).done;
  await open.done;
  assert.deepEqual(open.log.written, ["T:엄마.", "T:나야."]);
});

test("[TT5] 무입력 시한이면 서버가 입력을 닫아 응답이 끝난다", async () => {
  resetSpeechUsage();
  const d = deps({ turnIdleMs: 30 });
  const open = send(d, { token: mkToken(), text: "엄마.", turn: "a" });
  await open.done;
  assert.equal(open.log.ended, true);
  assert.equal((await send(d, { token: mkToken(), text: "나야.", turn: "a", append: true }).done).status, 409, "끝난 턴은 레지스트리에서 빠진다");
});

test("[TT6] 클라 abort = 스트림 · 레지스트리 정리 → 뒤 append는 409", async () => {
  resetSpeechUsage();
  const d = deps();
  const ac = new AbortController();
  const t = mkToken();
  const open = send(d, { token: t, text: "엄마.", turn: "a" }, ac.signal);
  await sleep(10);
  ac.abort();
  const q = send(d, { token: t, text: "나야.", turn: "a", append: true });
  assert.equal((await q.done).status, 204, "abort 직후에도 응답은 아직 닫히기 전일 수 있다(입력 큐가 열려 있는 동안)");
  await sleep(10);
  // 합성기가 abort를 보고 끝나면 레지스트리가 비어 있어야 한다 — 입력 하나 더 넣어 깨운다.
  assert.equal((await open.done).status, 200);
  assert.equal((await send(d, { token: t, text: "또.", turn: "a", append: true }).done).status, 409);
});

test("[종전 유지] turn 없는 요청 = 조각마다 합성 · 머리글 없음 / synthTurn 없음 = 턴이어도 종전", async () => {
  resetSpeechUsage();
  const a = send(deps(), { token: mkToken(), text: "엄마." });
  await a.done;
  assert.deepEqual(a.log.written, ["S:엄마."]);
  assert.equal(a.log.head?.[2], undefined);
  const b = send(deps({ synthTurn: undefined }), { token: mkToken(), text: "엄마.", turn: "a" });
  await b.done;
  assert.deepEqual(b.log.written, ["S:엄마."]);
  assert.equal(b.log.head?.[2], undefined);
  // warm은 turn을 실어도 턴이 아니다
  const w = send(deps(), { token: mkToken(), warm: true, turn: "w" });
  assert.equal((await w.done).status, 204);
});

test("TextQueue — 글 순서 · close 뒤 push 무시 · 무입력 시한", async () => {
  const q = new TextQueue(30);
  q.push("a");
  q.push("b");
  const got: string[] = [];
  for await (const t of q) got.push(t);
  assert.deepEqual(got, ["a", "b"], "무입력 30ms 뒤 끝난다");
  q.push("c");
  assert.equal(q.closed, true);
});
