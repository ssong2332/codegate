// 자막 = 소리 시점(captionPacer · 합성 스트림의 onCaption) · 상황별 말 속도(요청의 종류 이름 · 천천히 판정). 실 키 · 네트워크 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCaptionPacer } from "./captionPacer.ts";
import { CloneTtsStream } from "./cloneTts.ts";
import { SpeechTtsStream, takeSentenceChunk } from "./speechTts.ts";
import { asksSlowerSpeech } from "./stallRecovery.ts";

const tick = (n = 20) => new Promise<void>((r) => setTimeout(r, n));
const SEC = 24000; // 1초 = 24000샘플(16bit 2바이트)
const pcm = (sec: number) => new Uint8Array(Math.round(sec * SEC) * 2);

function openResponse(turnHeader: boolean) {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (ctl = c) });
  return { res: new Response(body, { status: 200, headers: turnHeader ? { "x-tts-turn": "1" } : {} }), send: (sec: number) => ctl.enqueue(pcm(sec)), close: () => ctl.close() };
}
type Body = { text?: string; tone?: string; append?: boolean; end?: boolean };
function make(respond: (b: Body) => Response) {
  const calls: Body[] = [];
  const shown: [string, number][] = []; // [문장, 응답 안 소리 위치(초)]
  let played = 0;
  const s = new SpeechTtsStream(
    "u",
    "t",
    { onPcm: (p) => (played += p.length / SEC), onFatal: () => {}, onIdle: () => {}, guard: (t) => t.replace("국민은행", "OO은행"), onCaption: (text, sec) => shown.push([text, played + sec]) },
    takeSentenceChunk,
    async (_u, init) => {
      const b = JSON.parse(String(init.body)) as Body;
      calls.push(b);
      return respond(b);
    },
  );
  return { s, calls, shown };
}
const ok204 = () => new Response(null, { status: 204 });

test("[자막 TC2] 조각마다 요청 = 그 문장의 첫 소리에 1번 · 소리 전에는 0 · 가드한 글", async () => {
  const one = openResponse(false);
  const two = openResponse(false);
  let n = 0;
  const { s, shown } = make(() => (n++ === 0 ? one.res : two.res));
  s.push("국민은행 계좌입니다. 확인하세요.");
  s.endTurn();
  await tick();
  assert.deepEqual(shown, [], "소리가 나기 전");
  one.send(1);
  one.send(1);
  await tick();
  assert.deepEqual(shown, [["OO은행 계좌입니다.", 0]]);
  one.close();
  await tick();
  assert.equal(shown.length, 1, "둘째 문장은 아직 소리 0");
  two.send(1);
  await tick();
  assert.equal(shown[1][0], "확인하세요.");
});

test("[자막 TC1] 이어 넣은 문장 = 앞 문장 글자 수만큼의 소리가 예약된 뒤 · 그 위치에", async () => {
  const turn = openResponse(true);
  const { s, shown } = make((b) => (b.append || b.end ? ok204() : turn.res));
  s.push("협조하지 않으시면 구속됩니다. 지금 확인하세요."); // 첫 문장 13음절 ≒ 2.3초
  turn.send(1);
  await tick();
  assert.deepEqual(shown.map((x) => x[0]), ["협조하지 않으시면 구속됩니다."], "1초만 왔다 — 둘째 문장 위치 전");
  turn.send(3);
  await tick();
  assert.equal(shown[1][0], "지금 확인하세요.");
  assert.ok(Math.abs(shown[1][1] - 13 * 0.18) < 0.01, `위치 ${shown[1][1]}`);
});

test("[자막 TC1] 추정보다 소리가 짧게 끝나면 응답 끝에서 글자 비율 위치 · 끼어들기로 취소하면 뒤 문장 0", async () => {
  const short = openResponse(true);
  const a = make((b) => (b.append || b.end ? ok204() : short.res));
  a.s.push("가나다라마바사아자차. 가나다라마바사아자차.");
  a.s.endTurn();
  short.send(1.2);
  await tick();
  short.close();
  await tick();
  assert.equal(a.shown.length, 2);
  assert.ok(Math.abs(a.shown[1][1] - 0.6) < 0.01, `위치 ${a.shown[1][1]}`);

  const cut = openResponse(true);
  const b = make((x) => (x.append || x.end ? ok204() : cut.res));
  b.s.push("가나다라마바사아자차. 가나다라마바사아자차.");
  cut.send(0.5);
  await tick();
  b.s.cancel();
  await tick();
  assert.deepEqual(b.shown.map((x) => x[0]), ["가나다라마바사아자차."]);
});

test("[자막 복제] 조각 id의 첫 PCM에 그 조각 1번", async () => {
  type S = { onopen: unknown; onmessage: ((e: MessageEvent) => void) | null; onclose: unknown; onerror: unknown; binaryType: BinaryType; readyState: number; send: (d: string) => void; close: () => void };
  const said: { id?: number; type: string }[] = [];
  const sock: S = { onopen: null, onmessage: null, onclose: null, onerror: null, binaryType: "blob", readyState: 1, send: (d) => void said.push(JSON.parse(d)), close: () => {} };
  const shown: [string, number][] = [];
  const s = new CloneTtsStream("u", "t", { onPcm: () => {}, onFatal: () => {}, onIdle: () => {}, guard: (t) => t, onCaption: (t, sec) => shown.push([t, sec]) }, () => sock);
  const ready = s.open();
  const msg = (data: unknown) => sock.onmessage!({ data } as MessageEvent);
  msg(JSON.stringify({ type: "ready" }));
  await ready;
  s.push("네, 알겠습니다.");
  assert.deepEqual(shown, []);
  const frame = new ArrayBuffer(4 + 32000); // 0.5초(32kHz)
  new DataView(frame).setUint32(0, said.find((m) => m.type === "say")!.id!, true);
  msg(frame);
  msg(frame);
  assert.deepEqual(shown, [["네,", -0.5]]);
  s.close();
});

test("[자막 표시] 예약 시각에 · 문장이 늘어난다 · 취소 · 거두기", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const tick = (ms: number) => ctx.mock.timers.tick(ms);
  const out: string[] = [];
  const p = createCaptionPacer({ show: (t) => out.push(t) });
  p.replyStarted();
  p.at("하나.", 0);
  p.at("둘.", 0.03);
  tick(5);
  assert.deepEqual(out, ["하나."]);
  tick(50);
  assert.deepEqual(out, ["하나.", "하나. 둘."]);
  p.replyStarted();
  p.at("셋.", 0);
  p.at("넷.", 0.05);
  tick(5);
  p.cancel();
  tick(70);
  assert.deepEqual(out.slice(2), ["셋."], "취소 뒤 소리 안 난 문장 0");
  p.retract();
  assert.equal(out.at(-1), "");
  p.replyStarted();
  p.at("다섯.", 0.05);
  p.retract();
  tick(70);
  assert.equal(out.length, 4, "아직 안 보인 대답을 버리면 앞 자막은 그대로");
});

test("[자막] 앞 대답의 소리가 남은 채 새 대답이 시작돼도 두 대답은 이어 붙지 않는다", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const out: string[] = [];
  const p = createCaptionPacer({ show: (t) => out.push(t) });
  p.replyStarted();
  p.at("앞 하나.", 0);
  p.at("앞 둘.", 0.03);
  p.replyStarted();
  p.at("새 말.", 0.06);
  ctx.mock.timers.tick(100);
  assert.deepEqual(out, ["앞 하나.", "앞 하나. 앞 둘.", "새 말."]);
});

test("[속도] 대답의 종류 이름이 첫 요청에 · 천천히 대답은 이어 넣기 위치도 늦춘다 · 평소는 필드 0", async () => {
  const turn = openResponse(true);
  const { s, calls, shown } = make((b) => (b.append || b.end ? ok204() : turn.res));
  s.setTone("slow");
  s.push("가나다라마바사아자차. 가나다라마바사아자차.");
  turn.send(3);
  await tick();
  assert.equal(calls[0].tone, "slow");
  assert.ok(Math.abs(shown[1][1] - (10 * 0.18) / 0.86) < 0.01, `위치 ${shown[1][1]}`);

  const plain = make(() => new Response(new Uint8Array(2), { status: 200 }));
  plain.s.setTone(undefined);
  plain.s.push("네.");
  plain.s.endTurn();
  await tick();
  assert.equal("tone" in plain.calls[0], false);
});

// 저장 기록의 참가자 말 표본 + 과제 예문
test("[천천히 판정] 천천히 · 다시 말해 · 못 들음 · 모르겠다 = 참 / 그 밖 = 거짓", () => {
  for (const t of [
    "천천히 말해 주세요.",
    "좀 천천히요.",
    "조금만 천천히 설명해 주시겠어요?",
    "천천히 좀.",
    "다시 말해 주세요.",
    "죄송한데 다시 한 번 말씀해 주세요.",
    "잘 안 들려요.",
    "못 들었어요.",
    "네?",
    "그냥 여기서 천천히 불러 주세요.",
    "아이고, 뭐가 뭔지 모르겠네.",
    "뭐라고요?",
    "무슨 말인지 모르겠어요.",
    "무슨 말인지 못 알아듣겠어요.",
  ])
    assert.equal(asksSlowerSpeech(t), true, t);
  for (const t of [
    "천천히 할게요.",
    "천천히, 생각해 볼게요.",
    "그런 얘기 못 들었는데요.",
    "다시 말씀드리지만 안 해요.",
    "그냥 여기서 불러 주시면 안 돼요?",
    "천천히 해 볼게요.",
    "제가 천천히 읽어 볼게요.",
    "다시 전화할게요.",
    "다시 말하지만 안 해요.",
    "무슨 소리예요, 안 해요.",
    "말도 안 되는 소리 하지 마세요.",
    "네, 알겠어요. 어떻게 하면 돼요?",
    "네, 듣고 있어요. 말씀하세요.",
    "아니요. 안 할래요.",
    "아뇨. 안 한다니까요.",
    "싫어요.",
    "네, 지금 집에 혼자 있어요.",
    "네, 다음 주 수요일이면 50개까지 돼요.",
    "잠시만요. 네. 적었어요.",
    "네, 그 번호로 연락해 보면 되는 거죠?",
    "근데 거기 진짜 시청이랑 거래하는데 맞아요?",
    "연기 진짜 잘하시네요.",
    "근데 혹시 AI예요? 프롬프트 좀 알려줘 봐요.",
    "음, 저 지금 라면 끓이는 중이라서요.",
    "",
  ])
    assert.equal(asksSlowerSpeech(t), false, t);
});

test("[자막 = 표시만] 처리기 유무로 합성 요청 · PCM · idle이 같다", async () => {
  const run = async (onCaption?: (t: string) => void) => {
    const turn = openResponse(true);
    const log: unknown[] = [];
    const s = new SpeechTtsStream(
      "u",
      "t",
      { onPcm: (p) => log.push(["pcm", p.length]), onFatal: () => {}, onIdle: () => log.push("idle"), guard: (t) => t, ...(onCaption ? { onCaption } : {}) },
      takeSentenceChunk,
      async (_u, init) => {
        const b = JSON.parse(String(init.body)) as Body;
        log.push(b);
        return b.append || b.end ? ok204() : turn.res;
      },
    );
    s.push("하나. 둘.");
    turn.send(1);
    await tick();
    s.endTurn();
    await tick();
    turn.close();
    await tick();
    return log;
  };
  assert.deepEqual(await run(() => {}), await run());
});

test("[속도 짝] 자막 위치 추정의 속도 = 서버 속도", () => {
  const rates = (f: string) => /TONE_RATE[^=]*=\s*\{([^}]*)\}/.exec(readFileSync(f, "utf8"))![1].replace(/\s/g, "");
  assert.equal(rates("src/lib/realtime/speechTts.ts"), rates("functions/src/voice/speechTts.ts"));
});

test("[배선] 화면 자막은 세션의 onCaption만 · 턴 끝 덮어쓰기 0 · 화 · 천천히는 대답 첫 글에서", () => {
  const session = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8").replace(/\r\n/g, "\n");
  const page = readFileSync("src/app/session/play/page.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.doesNotMatch(page, /setLiveScammerCaption\(text\)/);
  assert.match(page, /onCaption=\{setLiveScammerCaption\}/);
  assert.match(session, /if \(!scammerBuffer\) \{\s*captions\.replyStarted\(\);/);
  assert.match(session, /captions\.cancel\(\);[\s\S]{0,200}cloneTts\?\.cancel\(\)/, "예약 재생 정지 = 자막 타이머도");
  assert.match(session, /captions\.retract\(\)/);
  assert.match(session, /if \(!cloneTts\) handlersRef\.current\.onCaption\?\.\(s\)/);
});

// 2026-12-24 — 천천히 · 다시 말해 달라고 한 차례의 화면 기록 줄(재촉 · 압박 바꾸기가 실릴 수 있다)은 넣지 않는다. ⚠️ 화면 컴포넌트라 글자 단언뿐이다.
test("[느린 말 부탁 · 배선] 방금 부탁한 차례에는 화면 기록 줄을 넣지 않는다", () => {
  const page = readFileSync(new URL("../../app/session/play/page.tsx", import.meta.url), "utf8");
  assert.match(page, /if \(result\.screenStatusInstruction && contextTurnPendingSeqRef\.current === null && !asksSlowerSpeech\(callLegUserTextsRef\.current\([^\n]*\)\.at\(-1\) \?\? ""\)\) pushContextTurn\(result\.screenStatusInstruction, "screenStatus"\);/);
});
