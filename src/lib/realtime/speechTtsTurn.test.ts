// T-TTS5 판정표 TC1 ~ TC6 — 턴 이어 넣기(클라). 실 키 · 네트워크 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SpeechTtsStream, takeSentenceChunk } from "./speechTts.ts";

const tick = (n = 4) => new Promise<void>((r) => setTimeout(r, n));
type Body = { text?: string; warm?: boolean; turn?: string; append?: boolean; end?: boolean };

/** 열어 두는 턴 응답 — enqueue로 PCM을 흘리고 close로 끝낸다. */
function openResponse(turnHeader: boolean) {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (ctl = c) });
  const res = new Response(body, { status: 200, headers: turnHeader ? { "x-tts-turn": "1" } : {} });
  return { res, enqueue: (b: number[]) => ctl.enqueue(new Uint8Array(b)), close: () => ctl.close() };
}

function make(respond: (b: Body, signal: AbortSignal | null | undefined) => Promise<Response>) {
  const calls: Body[] = [];
  const pcm: Float32Array[] = [];
  const ev = { idle: 0, fatal: [] as string[] };
  const s = new SpeechTtsStream(
    "https://x/speechTts",
    "tok",
    { onPcm: (p) => pcm.push(p), onFatal: (w) => ev.fatal.push(w), onIdle: () => ev.idle++, guard: (t) => t },
    takeSentenceChunk,
    async (_u, init) => {
      const b = JSON.parse(String(init.body)) as Body;
      calls.push(b);
      return respond(b, init.signal);
    },
  );
  return { s, calls, pcm, ev };
}
const ok204 = () => new Response(null, { status: 204 });

test("[TC1] 머리글 있음 = 문장마다 새 요청 없이 append · 턴 끝에 end 1번 · 응답이 끝나야 idle", async () => {
  const turn = openResponse(true);
  const { s, calls, pcm, ev } = make(async (b) => (b.append || b.end ? ok204() : turn.res));
  s.push("엄마. 나야.");
  turn.enqueue([0x00, 0x40]);
  await tick(10);
  assert.deepEqual(calls.map((c) => [c.text, c.append === true, c.end === true]), [["엄마.", false, false], ["나야.", true, false]]);
  assert.equal(calls[1].turn, calls[0].turn, "같은 턴 id");
  s.push(" 빨리 와.");
  await tick(10);
  s.endTurn();
  await tick(10);
  assert.deepEqual(calls.slice(2).map((c) => [c.text, c.append === true, c.end === true]), [["빨리 와.", true, false], [undefined, false, true]]);
  assert.equal(calls.filter((c) => c.end).length, 1);
  assert.equal(s.busy(), true, "응답이 열려 있는 동안 busy");
  assert.equal(pcm[0][0], 0.5);
  turn.close();
  await tick(10);
  assert.equal(s.busy(), false);
  assert.ok(ev.idle >= 1);
});

test("[TC2] 머리글 없음(ElevenLabs · 옛 서버) = 종전 — 조각마다 요청 · append 0", async () => {
  const { s, calls } = make(async () => new Response(new Uint8Array([0, 0]), { status: 200 }));
  s.push("엄마. 나야. 빨리");
  s.endTurn();
  await tick(15);
  assert.deepEqual(calls.map((c) => c.text), ["엄마.", "나야.", "빨리"]);
  assert.equal(calls.some((c) => c.append || c.end), false);
});

test("[TC3] append 409 = 그 글 · 뒤따르는 글을 응답이 끝난 뒤 새 턴으로(순서 유지)", async () => {
  const first = openResponse(true);
  let opened = 0;
  const { s, calls } = make(async (b) => {
    if (b.append) return new Response('{"reason":"turn"}', { status: 409 });
    if (b.end) return ok204();
    opened++;
    return opened === 1 ? first.res : new Response(new Uint8Array([0, 0]), { status: 200, headers: { "x-tts-turn": "1" } });
  });
  s.push("엄마. 나야. 빨리 와.");
  first.enqueue([0, 0]);
  await tick(15);
  // 나야. = 409 → 대기 · 빨리 와.는 turn이 끊긴 것으로 보고 대기(append 요청 안 보냄)
  assert.deepEqual(calls.filter((c) => c.append).map((c) => c.text), ["나야."]);
  first.close();
  await tick(20);
  const opens = calls.filter((c) => !c.append && !c.end).map((c) => c.text);
  assert.deepEqual(opens, ["엄마.", "나야.", "빨리 와."], "대기 글이 새 턴 요청으로 · 순서 유지(뒤 글은 앞 append를 건너뛰지 않는다)");
});

test("[TC4] append 429 · 연속 3 = 그 조각 건너뜀 → F2 fatal", async () => {
  const turn = openResponse(true);
  const { s, ev } = make(async (b) => (b.append ? new Response("{}", { status: 429 }) : b.end ? ok204() : turn.res));
  s.push("엄마. 하나. 둘. 셋. 넷.");
  turn.enqueue([0, 0]);
  await tick(30);
  assert.deepEqual(ev.fatal, ["failing"]);
});

test("[TC6] cancel = 응답 abort · 이어 넣을 글 버림 · 뒤 요청 0", async () => {
  const turn = openResponse(true);
  let aborted = false;
  const { s, calls } = make(async (b, sig) => {
    sig?.addEventListener("abort", () => (aborted = true));
    return b.append || b.end ? ok204() : turn.res;
  });
  s.push("엄마.");
  turn.enqueue([0, 0]);
  await tick(10);
  s.cancel();
  assert.equal(aborted, true);
  s.push("나야.");
  await tick(10);
  assert.equal(calls.filter((c) => c.append).length, 0);
  assert.equal(calls.filter((c) => c.text === "나야." && !c.append).length, 1, "취소 뒤 새 글은 새 턴");
});

test("[TC1] 머리글을 받기 전에 온 문장은 기다렸다가 머리글 뒤에 append", async () => {
  const turn = openResponse(true);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { s, calls } = make(async (b) => (b.append || b.end ? ok204() : gate.then(() => turn.res)));
  s.push("엄마.");
  s.push(" 나야.");
  await tick(10);
  assert.deepEqual(calls.map((c) => [c.text, c.append === true]), [["엄마.", false]], "머리글 전에는 append 0");
  release();
  await tick(10);
  assert.deepEqual(calls.map((c) => [c.text, c.append === true]), [["엄마.", false], ["나야.", true]]);
  turn.close();
});
