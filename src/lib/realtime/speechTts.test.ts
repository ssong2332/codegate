// T-TTS2 — 일반 통화 Chirp 합성 스트림: 조각 순서 · PCM 변환(홀수 바이트 경계) · 취소 · 실패 판정표 F(F1 · F2 · F3) · 배선.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SpeechTtsStream, takeSentenceChunk } from "./speechTts.ts";
import { createCloneTtsHandoff } from "./cloneTts.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

function pcmResponse(parts: number[][], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(new Uint8Array(p));
      c.close();
    },
  });
  return new Response(body, { status });
}

function make(respond: (body: { text?: string; warm?: boolean }, signal: AbortSignal) => Promise<Response>) {
  const calls: { text?: string; warm?: boolean }[] = [];
  const pcm: Float32Array[] = [];
  const ev = { idle: 0, fatal: [] as string[] };
  const s = new SpeechTtsStream(
    "https://x/speechTts",
    "tok",
    { onPcm: (p) => pcm.push(p), onFatal: (w) => ev.fatal.push(w), onIdle: () => ev.idle++, guard: (t) => t },
    takeSentenceChunk,
    async (_u, init) => {
      const b = JSON.parse(String(init.body));
      calls.push(b);
      return respond(b, init.signal as AbortSignal);
    },
  );
  return { s, calls, pcm, ev };
}

test("[F1] 데우기 = warm 요청 · 204면 true · 오류 · 상한 초과면 false", async () => {
  const a = make(async () => new Response(null, { status: 204 }));
  assert.equal(await a.s.open(1000), true);
  assert.deepEqual(a.calls, [{ token: "tok", warm: true }]);
  const b = make(async () => new Response("{}", { status: 503 }));
  assert.equal(await b.s.open(1000), false);
  const c = make((_b, sig) => new Promise((_r, rej) => sig.addEventListener("abort", () => rej(new Error("abort")))));
  assert.equal(await c.s.open(20), false);
});

test("조각은 한 번에 하나 · 앞 조각이 끝나야 다음 · 홀수 바이트 경계도 샘플로 맞춘다", async () => {
  const { s, calls, pcm, ev } = make(async (b) => (b.text === "엄마." ? pcmResponse([[0x00, 0x40, 0x00], [0xc0]]) : pcmResponse([[0, 0]])));
  s.push("엄마. 나야. 빨리");
  assert.deepEqual(calls.map((c) => c.text), ["엄마."]); // 둘째 조각은 첫 조각 뒤
  await tick();
  await tick();
  await tick();
  assert.deepEqual(calls.map((c) => c.text), ["엄마.", "나야."]);
  // 0x4000 = 0.5 · 0xc000(음수) = -0.5 — 청크 경계(3바이트 + 1바이트)에서 쪼개진 샘플
  assert.equal(pcm[0][0], 0.5);
  assert.equal(pcm[1][0], -0.5);
  s.endTurn();
  await tick(); await tick(); await tick(); await tick();
  assert.deepEqual(calls.map((c) => c.text), ["엄마.", "나야.", "빨리"]);
  assert.equal(s.busy(), false);
  assert.ok(ev.idle >= 1);
});

test("cancel = 진행 요청 abort · 대기 글 버림 · 늦게 온 PCM 무시 · 실패로 세지 않는다", async () => {
  let release: (() => void) | null = null;
  const { s, pcm, ev } = make(
    (_b, sig) =>
      new Promise((resolve, reject) => {
        sig.addEventListener("abort", () => reject(new Error("abort")));
        release = () => resolve(pcmResponse([[0, 64]]));
      }),
  );
  s.push("엄마. 나야.");
  assert.equal(s.busy(), true);
  s.cancel();
  assert.equal(s.busy(), false);
  release?.();
  await tick(); await tick();
  assert.equal(pcm.length, 0);
  assert.deepEqual(ev.fatal, []);
});

test("[F3 · F2] 한 조각 실패는 건너뜀 · 연속 3조각 실패 = onFatal(failing) · 성공이 끼면 연속이 끊긴다", async () => {
  let n = 0;
  const { s, calls, ev } = make(async () => {
    n++;
    if (n === 2) return pcmResponse([[0, 0]]); // 성공 1번이 끼어 연속 수를 0으로
    return new Response("x", { status: 429 });
  });
  for (const t of ["가.", "나.", "다.", "라.", "마.", "바."]) {
    s.push(t);
    for (let i = 0; i < 6; i++) await tick();
  }
  // 429(1) · 성공 · 429 · 429 · 429 → 3연속에서 멈춘다(바. 는 보내지 않음)
  assert.deepEqual(ev.fatal, ["failing"]);
  assert.equal(calls.length, 5);
  assert.equal(s.isClosed(), true);
});

test("넘겨받기(판정표 HO)가 일반 스트림에도 같은 모양으로 돈다", async () => {
  const h = createCloneTtsHandoff((url, token, hh) => new SpeechTtsStream(url, token, hh, takeSentenceChunk, async () => new Response(null, { status: 204 })));
  h.start({ url: "u", token: "t" });
  const got = h.claim("t");
  assert.ok(got);
  assert.equal(await got.ready, true);
  assert.equal(h.claim("t"), null);
});

test("[배선] 세션 · 훅 · 타입이 speechTts를 같은 변수로 · 실패하면 Live로", () => {
  const norm = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const sess = norm("./GeminiVoiceSession.tsx");
  assert.match(sess, /else if \(credentials\.speechTts\) \{/);
  assert.match(sess, /outputContext\.createBuffer\(1, samples\.length, ttsSampleRate\)/);
  assert.match(sess, /if \(!ok\) fallbackToLive\("connect"\); \/\/ F1/);
  assert.match(sess, /cloneTts = null;\n\s+scheduleGateClose\(\);/);
  assert.match(norm("./speechTtsHandoff.ts"), /new SpeechTtsStream\(url, token, h, takeSentenceChunk\)/);
  assert.match(norm("./useRealtimeCall.ts"), /speechTtsHandoff\.start\(issued\.speechTts\)/);
  assert.match(norm("../api/types.ts"), /speechTts\?: \{ url: string; token: string; sampleRate: number \}/);
});

test("[SC] 문장 단위 자르기 — 쉼표 · 25자로 안 자르고 문장 끝까지(표 SC1~SC4)", () => {
  // SC1 — 첫 조각도 쉼표에서 안 자른다(실통화 2~7자 조각의 재현)
  assert.deepEqual(takeSentenceChunk("네, 맞습니다, 확인해 드릴게요. 잠시만요", false), { chunk: "네, 맞습니다, 확인해 드릴게요.", rest: " 잠시만요" });
  // 숫자 사이 점은 문장 끝이 아니다
  assert.deepEqual(takeSentenceChunk("이율은 3.5퍼센트입니다. 다음", false), { chunk: "이율은 3.5퍼센트입니다.", rest: " 다음" });
  // …?! 한 덩어리
  assert.equal(takeSentenceChunk("정말요?! 네", false)?.chunk, "정말요?!");
  // SC4 — 문장 끝 없음 = 기다림 · SC2 — 턴 끝이면 전부
  assert.equal(takeSentenceChunk("아직 말하는 중이고", false), null);
  assert.deepEqual(takeSentenceChunk("아직 말하는 중이고", true), { chunk: "아직 말하는 중이고", rest: "" });
  // SC3 — 200자 넘으면 마지막 공백 앞에서
  const long = "가나다 ".repeat(80);
  const t = takeSentenceChunk(long, false);
  assert.ok(t && t.chunk.length <= 200 && t.chunk.length > 150 && !t.chunk.endsWith(" "));
  assert.equal(takeSentenceChunk("   ", true), null);
});

// T-TTS4 결함 A 판정표 SC5 — 문장 끝 없는 꼬리가 턴 끝(endTurn) 없이 남으면(Live가 turnComplete 없이 멈춤 · 꼬리 자막이 turnComplete 뒤에 옴)
// 종전엔 busy()가 영영 true → 세션 게이트 타이머가 `if (cloneTts?.busy()) return`에서 멈춰 stall이 안 나가고 마이크도 닫힌 채,
// 타이핑은 큐(`clientTurnQueue` modelTurnActive)에 쌓였다가 나중에 한꺼번에 답을 받았다. 이제 새 글이 IDLE ms 동안 없으면 남은 글을 보낸다.
test("[SC5] 문장 끝 없는 꼬리 + 턴 끝 없음 = 새 글이 끊긴 뒤 보낸다(busy가 풀리고 onIdle)", async () => {
  const calls: string[] = [];
  const ev = { idle: 0 };
  const s = new SpeechTtsStream(
    "https://x/speechTts",
    "tok",
    { onPcm: () => {}, onFatal: () => {}, onIdle: () => ev.idle++, guard: (t) => t },
    takeSentenceChunk,
    async (_u, init) => {
      calls.push(JSON.parse(String(init.body)).text);
      return pcmResponse([[0, 0]]);
    },
    20,
  );
  s.push("네 고객님 말씀하세요");
  assert.deepEqual(calls, []); // SC4 — 아직은 기다린다
  await new Promise((r) => setTimeout(r, 60));
  await tick(); await tick(); await tick();
  assert.deepEqual(calls, ["네 고객님 말씀하세요"]);
  assert.equal(s.busy(), false);
  assert.equal(ev.idle, 1);
});

test("[SC5] 자막 조각 사이(IDLE 미만)에는 자르지 않는다 · cancel 뒤엔 보내지 않는다", async () => {
  const calls: string[] = [];
  const s = new SpeechTtsStream(
    "https://x/speechTts",
    "tok",
    { onPcm: () => {}, onFatal: () => {}, onIdle: () => {}, guard: (t) => t },
    takeSentenceChunk,
    async (_u, init) => {
      calls.push(JSON.parse(String(init.body)).text);
      return pcmResponse([[0, 0]]);
    },
    40,
  );
  s.push("네 고객");
  await new Promise((r) => setTimeout(r, 10));
  s.push("님 말씀하세요");
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(calls, []);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(calls, ["네 고객님 말씀하세요"]);
  s.push("남은 말");
  s.cancel();
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(calls, ["네 고객님 말씀하세요"]);
});
