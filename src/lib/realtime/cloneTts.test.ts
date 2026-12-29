// §143 — 복제 합성 스트림: 자르기 판정표 C · 한 번에 한 조각 · 취소 뒤 늦은 PCM 버림 · 재연결 1회 뒤 실패(D5) · 문구 · 대본 대조.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_CONNECT_TIMEOUT_MS, CLONE_TTS_READY_TIMEOUT_MS, CLONE_TTS_RETRY_MS, CloneTtsStream, connectTimeoutMs, createCloneTtsHandoff, takeTtsChunk } from "./cloneTts.ts";
import { buildCloneSetupRecord } from "./liveLatency.ts";
import { CLONE_CALL_FAILED_MESSAGE, isCloneCallFailedError } from "./cloneCallFailed.ts";

test("[§143 판정표 C] 문장 단위 · 턴 끝 · 기다림(2026-11-30 개정 — 쉼표에서 자르지 않음)", () => {
  assert.deepEqual(takeTtsChunk("엄마, 나 지금 급해. 빨리", false), { chunk: "엄마, 나 지금 급해.", rest: " 빨리" });
  assert.equal(takeTtsChunk("어머니 저 지금 경찰서에요, 사고가 나서", false), null); // 쉼표는 자르는 곳이 아니다(옛 C1 행 — 이제 기다림)
  assert.equal(takeTtsChunk("어머니 저 지금", false), null); // C4
  assert.deepEqual(takeTtsChunk("어머니 저 지금", true), { chunk: "어머니 저 지금", rest: "" }); // C3
  const long = "가나다 라마바 사아자 차카타 파하가 나다라 마바사 아자차 카타파 하가나 다라마 바사아 자차카 타파하 가나다 라마바";
  assert.equal(takeTtsChunk(long, false)?.chunk, "가나다 라마바 사아자 차카타 파하가 나다라 마바사 아자차 카타파 하가나 다라마 바사아 자차카 타파하 가나다"); // C1 60자째에서 · 낱말 경계로 물림
  assert.equal(takeTtsChunk("가나다 라마바 사아자 차카타 파하가 나다라 마바사", false), null); // 25자를 넘어도 60자 전이면 기다림
  assert.equal(takeTtsChunk("정말이요?! 그러면", false)?.chunk, "정말이요?!"); // 부호 여럿은 한 덩어리
  assert.equal(takeTtsChunk("   ", true), null);
});

test("[§143 판정표 C2] 턴의 첫 조각만 첫 쉼표 · 25자에서 자른다(문장 부호가 먼저면 그곳)", () => {
  assert.deepEqual(takeTtsChunk("어머니 저 지금 경찰서에요, 사고가 나서", false, true), { chunk: "어머니 저 지금 경찰서에요,", rest: " 사고가 나서" });
  assert.equal(takeTtsChunk("가나다 라마바 사아자 차카타 파하가 나다라 마바사", false, true)?.chunk, "가나다 라마바 사아자 차카타 파하가 나다라"); // 25자째 · 낱말 경계로 물림
  assert.equal(takeTtsChunk("가나다 라마바", false, true), null); // 쉼표 · 25자 전 = 기다림
  assert.equal(takeTtsChunk("엄마. 나야, 지금", false, true)?.chunk, "엄마."); // 부호가 쉼표보다 먼저
  assert.equal(takeTtsChunk("어머니 저 지금 경찰서에요, 사고가 나서", false, false), null); // 둘째 조각부터 = C1(쉼표 무시)
});

test("[§143 판정표 C2 · 스트림] 첫 조각 = 쉼표 · 둘째부터 문장 · 새 턴(꼬리까지 보낸 뒤)에 다시 첫 조각", async () => {
  const { s } = make();
  const opened = s.open(1000);
  const sock = FakeSock.all[0];
  sock.onopen?.({} as Event);
  sock.msg({ type: "ready", sr: 32000 });
  await opened;
  s.push("어머니 저 지금 경찰서에요, 사고가 나서, 돈이 필요해요. 빨리");
  assert.deepEqual(sock.says().map((m) => m.text), ["어머니 저 지금 경찰서에요,"]);
  sock.msg({ type: "done", id: 1 });
  assert.deepEqual(sock.says().map((m) => m.text).at(-1), "사고가 나서, 돈이 필요해요."); // 쉼표에서 자르지 않는다
  s.endTurn();
  sock.msg({ type: "done", id: 2 });
  assert.deepEqual(sock.says().map((m) => m.text).at(-1), "빨리");
  sock.msg({ type: "done", id: 3 });
  s.push("네, 알겠어요. 그럼");
  assert.deepEqual(sock.says().map((m) => m.text).at(-1), "네,"); // 새 턴 첫 조각
});

test("[§143 판정표 C] 숫자 속 쉼표 · 소수점에서 자르지 않는다", () => {
  assert.equal(takeTtsChunk("보험료 324,000원이 연체됐고, 금리", false, true)?.chunk, "보험료 324,000원이 연체됐고,");
  assert.equal(takeTtsChunk("보험료 324,", false, true), null);
  assert.equal(takeTtsChunk("금리는 3.5%입니다. 그리고", false)?.chunk, "금리는 3.5%입니다.");
  assert.equal(takeTtsChunk("번호는 3.", true)?.chunk, "번호는 3.");
});

class FakeSock {
  static all: FakeSock[] = [];
  sent: string[] = [];
  readyState = 1;
  binaryType: BinaryType = "blob";
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  constructor() {
    FakeSock.all.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.onclose?.({} as CloseEvent);
  }
  msg(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) } as MessageEvent);
  }
  pcm(id: number, samples: number[]) {
    const buf = new ArrayBuffer(4 + samples.length * 2);
    new DataView(buf).setUint32(0, id, true);
    samples.forEach((v, i) => new DataView(buf).setInt16(4 + i * 2, v, true));
    this.onmessage?.({ data: buf } as MessageEvent);
  }
  says() {
    return this.sent.map((s) => JSON.parse(s)).filter((m) => m.type === "say");
  }
}

function make() {
  FakeSock.all = [];
  const got: number[][] = [];
  const events: string[] = [];
  const s = new CloneTtsStream("wss://x/ws", "TOKEN", {
    onPcm: (f) => got.push([...f].map((v) => Math.round(v * 32768))),
    onFatal: (why) => events.push(`fatal:${why}`),
    onIdle: () => events.push("idle"),
    guard: (t) => t.replace("국민은행", "OO은행"),
  }, () => new FakeSock() as never);
  return { s, got, events };
}

test("[§143 CloneTtsStream] 인증 → ready → 한 번에 한 조각 · 가드 적용 · done 뒤 다음 · 끝나면 idle", async () => {
  const { s, got, events } = make();
  const opened = s.open(1000);
  const sock = FakeSock.all[0];
  sock.onopen?.({} as Event);
  assert.deepEqual(JSON.parse(sock.sent[0]), { type: "auth", token: "TOKEN" });
  sock.msg({ type: "ready", sr: 32000 });
  assert.equal(await opened, true);
  s.push("국민은행입니다. 고객님 맞으시죠? 확인");
  assert.deepEqual(sock.says().map((m) => m.text), ["OO은행입니다."]);
  sock.pcm(1, [100, -100]);
  assert.deepEqual(got, [[100, -100]]);
  sock.msg({ type: "done", id: 1 });
  assert.deepEqual(sock.says().map((m) => m.text), ["OO은행입니다.", "고객님 맞으시죠?"]);
  s.endTurn();
  sock.msg({ type: "done", id: 2 });
  assert.deepEqual(sock.says().map((m) => m.text).at(-1), "확인"); // C3 — 부호 없는 꼬리
  assert.equal(s.busy(), true);
  sock.msg({ type: "done", id: 3 });
  assert.equal(s.busy(), false);
  assert.equal(events.at(-1), "idle");
});

test("[§143 UI4] 취소 = cancel 전송 · 늦게 온 PCM 버림 · idle", async () => {
  const { s, got, events } = make();
  const opened = s.open(1000);
  const sock = FakeSock.all[0];
  sock.msg({ type: "ready", sr: 32000 });
  await opened;
  s.push("여보세요? ");
  s.cancel();
  assert.equal(JSON.parse(sock.sent.at(-1)!).type, "cancel");
  sock.pcm(1, [5]);
  assert.deepEqual(got, []);
  assert.deepEqual(events, ["idle"]);
});

test("[§143 UI5 · D5] 통화 중 끊김 = 1회 재연결, 두 번째 끊김 = 실패 · 시작 상한 초과 = false", async () => {
  const { s, events } = make();
  const opened = s.open(1000);
  FakeSock.all[0].msg({ type: "ready", sr: 32000 });
  await opened;
  FakeSock.all[0].close();
  assert.equal(FakeSock.all.length, 2);
  assert.deepEqual(events, []);
  FakeSock.all[1].msg({ type: "ready", sr: 32000 });
  FakeSock.all[1].close();
  assert.deepEqual(events, ["fatal:closed"]);

  const t = make();
  assert.equal(await t.s.open(10), false);
});

test("[§143 D5] 실패 문구 = 서버 문구 · 판별은 failed-precondition + 문구", () => {
  const server = readFileSync(new URL("../../../functions/src/realtime/index.ts", import.meta.url), "utf8");
  assert.ok(server.includes(`CLONE_CALL_FAILED_MESSAGE = "${CLONE_CALL_FAILED_MESSAGE}"`));
  assert.equal(isCloneCallFailedError({ code: "functions/failed-precondition", message: CLONE_CALL_FAILED_MESSAGE }), true);
  assert.equal(isCloneCallFailedError({ code: "functions/failed-precondition", message: "다른 오류" }), false);
  assert.equal(isCloneCallFailedError(null), false);
});

test("[§143.3] 합성 서비스의 대본 = 녹음 화면 대본(줄 순서 · 글 같음)", () => {
  const page = readFileSync(new URL("../../app/onboarding/record/page.tsx", import.meta.url), "utf8");
  const svc = readFileSync(new URL("../../../services/voxcpm/logic.py", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const pageLines = [...page.matchAll(/\{ text: "([^"]+)" \}/g)].map((m) => m[1]);
  const svcLines = [...svc.slice(svc.indexOf("SCRIPT = ["), svc.indexOf("\n]")).matchAll(/"([^"]+)",/g)].map((m) => m[1]);
  assert.equal(pageLines.length, 9);
  assert.deepEqual(svcLines, pageLines);
});

// ── §143.18 판정표 CW — 연결 대기 150초(메인 결정 (b) "대기 150초+화면") ──

const COLD_START_MEASURED_MS = 134_000 + 9_900; // §143.17 M3 — /warm 134초 + 콜드 뒤 ws 준비 9.9초

test("[§143 CW3 · CW6] 상한 = 150초(콜드 스타트 실측보다 길다) · 화면 '연결 중' 상한은 그보다 길고 · 일반 통화는 종전 12초", () => {
  assert.equal(CLONE_TTS_READY_TIMEOUT_MS, 150_000);
  assert.ok(CLONE_TTS_READY_TIMEOUT_MS > COLD_START_MEASURED_MS);
  assert.ok(connectTimeoutMs(true) > CLONE_TTS_READY_TIMEOUT_MS, "D5 안내가 일반 '연결 지연' 강등보다 먼저");
  assert.equal(connectTimeoutMs(false), 12_000);
  assert.equal(CALL_CONNECT_TIMEOUT_MS, 12_000);
});

function makeClock() {
  FakeSock.all = [];
  const events: string[] = [];
  const s = new CloneTtsStream("wss://x/ws", "T", {
    onPcm: () => {},
    onFatal: (why) => events.push(`fatal:${why}`),
    onIdle: () => {},
    guard: (t) => t,
  }, () => new FakeSock() as never, () => Date.now());
  return { s, events };
}

test("[§143 CW5 · CW2] 준비 전 닫힘 = 2초 뒤 다시 연결 · 그 뒤 준비되면 true · fatal 0", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const { s, events } = makeClock();
    const opened = s.open();
    FakeSock.all[0].close(); // 콜드 기동 중 거절
    assert.equal(FakeSock.all.length, 1);
    mock.timers.tick(CLONE_TTS_RETRY_MS);
    assert.equal(FakeSock.all.length, 2, "다시 연결");
    mock.timers.tick(60_000);
    FakeSock.all[1].msg({ type: "ready", sr: 32000 });
    assert.equal(await opened, true);
    assert.deepEqual(events, []);
  } finally {
    mock.timers.reset();
  }
});

test("[§143 CW3] 150초 안에 준비 안 됨 = false · 소켓 닫음 · 늦게 온 ready는 무시 · 상한 근처 닫힘은 다시 잇지 않는다", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const { s, events } = makeClock();
    const opened = s.open();
    mock.timers.tick(149_000);
    FakeSock.all[0].close(); // 남은 1초 < 재시도 2초 → 다시 잇지 않음
    assert.equal(FakeSock.all.length, 1);
    assert.equal(await opened, false);
    assert.deepEqual(events, ["fatal:connect"]);

    const b = makeClock();
    const late = b.s.open();
    mock.timers.tick(CLONE_TTS_READY_TIMEOUT_MS);
    assert.equal(await late, false);
    FakeSock.all[0].msg({ type: "ready", sr: 32000 });
    assert.equal(b.s.busy(), false);
    assert.deepEqual(b.events, [], "상한 실패는 open 결과(false)로만 알린다 — 부모가 D5");
  } finally {
    mock.timers.reset();
  }
});

test("[§143 CW1 · CW2 배선] 통화 연결 알림 · 오프닝은 합성 준비 뒤 · '연결 중' 상한은 판정 함수", () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const gvs = src("./GeminiVoiceSession.tsx");
  assert.match(gvs, /void cloneReady\.then\(\(ok\) => \{\n\s+if \(ok && !cancelled && generation === liveGeneration\) handlersRef\.current\.onActive\(\);/);
  assert.equal(gvs.split("handlersRef.current.onActive()").length - 1, 1, "통화 연결 알림은 그 한 곳");
  const gate = gvs.indexOf("if (!(await cloneReady) || cancelled) {");
  const opening = gvs.indexOf('turn: { kind: "opening", text: OPENING_TRIGGER_TURN }');
  assert.ok(gate > 0 && opening > gate, "오프닝 전에 합성 준비를 기다린다");
  const hook = src("./useRealtimeCall.ts");
  assert.ok(hook.includes("}, connectTimeoutMs(Boolean(credentials.cloneTts)));"));
  assert.equal(/\}, 12000\);/.test(hook), false);
});

// ── §143.21 판정표 HO — 벨 울리는 동안 미리 연 합성 연결을 받기 뒤 넘겨받는다(첫 음성 5 ~ 7초) ──

function makeHandoff() {
  FakeSock.all = [];
  const made: CloneTtsStream[] = [];
  const h = createCloneTtsHandoff((url, token, handlers) => {
    const s = new CloneTtsStream(url, token, handlers, () => new FakeSock() as never);
    made.push(s);
    return s;
  });
  return { h, made };
}

test("[§143.21 HO1 · HO2] 미리 받기 때 연결을 연다 · 같은 토큰이면 넘겨받는다(한 번만) · 처리기를 바꿔 낀다", async () => {
  const { h } = makeHandoff();
  h.start({ url: "wss://x/ws", token: "T1" });
  assert.equal(FakeSock.all.length, 1, "벨 울리는 동안 연결");
  FakeSock.all[0].onopen?.({} as Event);
  FakeSock.all[0].msg({ type: "ready", sr: 32000 });
  h.start({ url: "wss://x/ws", token: "T1" }); // 같은 토큰 재요청 = 다시 열지 않음
  assert.equal(FakeSock.all.length, 1);
  const got = h.claim("T1");
  assert.ok(got);
  assert.equal(await got.ready, true, "받기 전에 준비가 끝났다");
  const pcm: number[] = [];
  got.stream.setHandlers({ onPcm: (f) => pcm.push(f.length), onFatal: () => {}, onIdle: () => {}, guard: (t) => t });
  got.stream.push("여보세요?");
  FakeSock.all[0].pcm(1, [1, 2, 3]);
  assert.deepEqual(pcm, [3], "넘겨받은 뒤 소리는 통화 처리기로");
  assert.equal(h.claim("T1"), null, "한 번만");
});

test("[§143.21 HO3 · HO4 · HO5] 토큰이 다르면 닫고 null · 닫힌 것은 null · 떠나면 닫는다", async () => {
  const a = makeHandoff();
  a.h.start({ url: "wss://x/ws", token: "OLD" });
  assert.equal(a.h.claim("NEW"), null);
  assert.equal(a.made[0].isClosed(), true, "HO3 미리 연 것은 닫는다");

  const b = makeHandoff();
  b.h.start({ url: "wss://x/ws", token: "T" });
  b.made[0].close();
  assert.equal(b.h.claim("T"), null, "HO4");

  const c = makeHandoff();
  c.h.start({ url: "wss://x/ws", token: "T" });
  c.h.release();
  assert.equal(c.made[0].isClosed(), true, "HO5");
  assert.equal(c.h.claim("T"), null);
});

test("[§143.21 계측] 복제 준비 한 줄 = 받기 기준 실제 첫 소리 · 미리 열었는지", () => {
  const r = buildCloneSetupRecord({ accept: 0, clonePrewarmed: 10, cloneReady: 900, connectResolved: 2500, openingSent: 2600, cloneFirstAudio: 5100 });
  assert.deepEqual(r, { type: "cloneSetup", clonePrewarmed: true, acceptToCloneReadyMs: 900, acceptToConnectMs: 2500, connectToOpeningSentMs: 100, openingSentToCloneFirstAudioMs: 2500, acceptToCloneFirstAudioMs: 5100 });
  assert.equal(buildCloneSetupRecord({ accept: 0, cloneOpen: 5 }).clonePrewarmed, false);
});

test("[§143.21 배선] 미리 받기 → 연결 미리 열기 · 화면 내려가면 닫기 · 세션은 넘겨받기 먼저 · 첫 복제 음성 한 줄", () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const hook = src("./useRealtimeCall.ts");
  assert.match(hook, /mint: \(sessionId\) =>\n\s+createRealtimeCall\(\{ sessionId \}\)\.then\(\(issued\) => \{\n\s+if \(issued\.cloneTts && mountedRef\.current\) cloneTtsHandoff\.start\(issued\.cloneTts\);/);
  assert.ok(hook.includes("cloneTtsHandoff.release();"));
  const gvs = src("./GeminiVoiceSession.tsx");
  const claim = gvs.indexOf("const handed = cloneTtsHandoff.claim(credentials.cloneTts.token);");
  const fresh = gvs.indexOf("handed?.stream ?? new CloneTtsStream(");
  assert.ok(claim > 0 && fresh > claim);
  assert.ok(gvs.includes("cloneReady = (handed ? handed.ready : stream.open()).then((ok) => {"));
  assert.ok(gvs.includes('markCallSetup("cloneFirstAudio", performance.now());'));
});
