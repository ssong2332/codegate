// T-EL2 판정표 EL · EV · ET · EF · U — 실 키 · 네트워크 · Firestore 0.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { openGsvToken, sealGsvToken } from "../gsvToken";
import { EL_CHAR_BUDGET, EL_MODEL, buildSpeechTtsCredentials, handleSpeechRequest, resetSpeechUsage, type SpeechDeps } from "../speechTts";
import { ELEVENLABS_VOICE_IDS, elevenLabsVoicesConfigured } from "../elevenLabsVoices";
import { pickElevenLabsVoiceId } from "../../realtime/geminiProvider";
import { EL_DAILY_CHAR_LIMIT, decideVoiceEngine, elDailyUnderLimit, elevenLabsTtsFor, usageDayKey, usageDocPath } from "../../session/voiceEngine";

const KEY = randomBytes(32).toString("base64");
const NOW = 1_800_000_000_000;
const elToken = (over: Record<string, unknown> = {}) =>
  sealGsvToken(
    { kind: "tts", exp: Math.floor(NOW / 1000) + 600, jti: "e1", voice: "ko-KR-Chirp3-HD-Orus", rate: 1, charBudget: 8000, banned: ["국민은행"], engine: "elevenlabs", elVoice: "VID", elModel: EL_MODEL, elCharBudget: 20, uid: "U1", ...over },
    KEY,
  );

type ElMode = "ok" | "throwBefore" | "throwAfter" | "empty" | "hang";
function run(body: unknown, opts: { el?: ElMode; elStatus?: number; signal?: AbortController; abortDuringEl?: boolean } = {}) {
  const log = { head: undefined as unknown, written: [] as number[][], ended: false, chirp: 0, el: 0, daily: [] as [string, number][] };
  const ac = opts.signal ?? new AbortController();
  const deps: SpeechDeps = {
    key: KEY,
    nowMs: () => NOW,
    elFirstByteTimeoutMs: 30,
    async *synth() {
      log.chirp++;
      yield new Uint8Array([1, 1]);
    },
    async *synthEl(_v, _m, _t, signal) {
      log.el++;
      const mode = opts.el ?? "ok";
      if (opts.abortDuringEl) {
        ac.abort();
        throw new Error("aborted");
      }
      if (mode === "throwBefore") throw Object.assign(new Error("x"), { status: opts.elStatus ?? 503 });
      if (mode === "empty") return;
      if (mode === "hang") {
        await new Promise<void>((resolve, reject) => signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true }));
      }
      yield new Uint8Array([7, 7]);
      if (mode === "throwAfter") throw Object.assign(new Error("x"), { status: 500 });
    },
    chargeElDaily: async (uid, chars) => void log.daily.push([uid, chars]),
  };
  return handleSpeechRequest(deps, body, ac.signal, {
    head: (s, j) => (log.head = j ? [s, j] : s),
    write: (b) => log.written.push([...b]),
    end: () => (log.ended = true),
  }).then((r) => ({ r, log }));
}

// --- 판정표 EL(createSession) ---
test("[EL1~EL7] 발화 모델 판정 — 행마다", () => {
  const base = { requested: "elevenlabs", premium: true, channel: undefined, cloneScenario: false, voiceIdsConfigured: true, dailyUsed: 0 };
  assert.deepEqual(decideVoiceEngine({ ...base, requested: undefined }), { ok: true, engine: "chirp" }, "EL1 부재");
  assert.deepEqual(decideVoiceEngine({ ...base, requested: "chirp" }), { ok: true, engine: "chirp" }, "EL1 chirp");
  assert.deepEqual(decideVoiceEngine({ ...base, premium: false }), { ok: false, reason: "voice_engine_not_allowed" }, "EL2 무료 = 거절(조용히 바꾸지 않음)");
  assert.deepEqual(decideVoiceEngine({ ...base, channel: "messenger" }), { ok: true, engine: "chirp" }, "EL3 메신저");
  assert.deepEqual(decideVoiceEngine({ ...base, cloneScenario: true }), { ok: true, engine: "chirp" }, "EL4 복제");
  assert.deepEqual(decideVoiceEngine({ ...base, voiceIdsConfigured: false }), { ok: true, engine: "chirp" }, "EL0 voice_id 미설정");
  assert.deepEqual(decideVoiceEngine({ ...base, dailyUsed: EL_DAILY_CHAR_LIMIT }), { ok: false, reason: "voice_engine_quota" }, "EL5 한도");
  assert.deepEqual(decideVoiceEngine({ ...base, dailyUsed: EL_DAILY_CHAR_LIMIT - 1 }), { ok: true, engine: "elevenlabs" }, "EL6");
  assert.deepEqual(decideVoiceEngine({ ...base, premium: false, channel: "messenger" }), { ok: false, reason: "voice_engine_not_allowed" }, "EL2가 EL3보다 앞");
  assert.equal(elevenLabsTtsFor({ ttsEngine: "elevenlabs" }), true, "ET2");
  assert.equal(elevenLabsTtsFor({ ttsEngine: "elevenlabs", challengeId: "c1" }), false, "EL7 챌린지 참가자 = Chirp");
  assert.equal(elevenLabsTtsFor({}), false, "ET1 옛 세션");
  assert.deepEqual(decideVoiceEngine({ ...base, dailyUsed: undefined }), { ok: true, engine: "elevenlabs" }, "장부 없음 = 오늘 처음");
});

test("[ET5] 발급 때 하루 상한 — 상한 이상 · 읽기 실패(Infinity) = Chirp 토큰", () => {
  assert.equal(elDailyUnderLimit(undefined), true);
  assert.equal(elDailyUnderLimit(EL_DAILY_CHAR_LIMIT - 1), true);
  assert.equal(elDailyUnderLimit(EL_DAILY_CHAR_LIMIT), false);
  assert.equal(elDailyUnderLimit(Infinity), false);
});

test("[U2] 장부 날짜 = 한국 날짜(UTC+9) · 시작 판정과 더하기가 같은 경로", () => {
  assert.equal(usageDayKey(Date.UTC(2026, 11, 1, 14, 59)), "20261201");
  assert.equal(usageDayKey(Date.UTC(2026, 11, 1, 15, 0)), "20261202");
  assert.equal(usageDocPath("U", Date.UTC(2026, 11, 1, 0, 0)), "users/U/usage/20261201");
});

// --- 판정표 EV(목소리) ---
const IDS = { male: ["M1", "M2"], female: ["F"] };
test("[EV0~EV4] ElevenLabs 목소리 고르기", () => {
  // 2026-12-01 메인 확인 값 — 무료 요금제(Q10) 후보 풀: 계정 소유(목소리 디자인) + premade. 라이브러리 목소리 0.
  const M = ["Qth9SqHuJ1puUgByMJBP", "IKne3meq5aSn9XLyUdCD", "cjVigY5qzO86Huf0OWal"];
  const F = ["A62JosFZ7SuIuedWZbbv", "EXAVITQu4vr4xnSDxMaL", "Xb7hH8MSUJpSbSDYk0k2", "cgSgspJ2msm6clMCkdW9"];
  assert.deepEqual(ELEVENLABS_VOICE_IDS, { male: M, female: F });
  assert.equal(elevenLabsVoicesConfigured(), true);
  assert.equal(elevenLabsVoicesConfigured({ male: [], female: [""] }), false, "EV0 · EL0 — 다 비면 늘 Chirp");
  // 지금 표 — 세션마다 풀에서 회전 · 다통화 인물끼리 안 겹침 · 후보 수 넘는 인물부터 Chirp(EV1 · EV2 · Q6)
  const sessions = Array.from({ length: 40 }, (_, i) => `sess-${i}`);
  for (const [g, pool] of [["male", M], ["female", F]] as const) {
    for (const sc of ["institutional-impersonation", "kidnapping-threat", "card-company-impersonation", "표-밖"]) {
      for (const s of sessions) {
        const legs = pool.map((_, slot) => pickElevenLabsVoiceId(sc, s, g, slot));
        assert.deepEqual([...legs].sort(), [...pool].sort(), `${g} ${sc} ${s} — 인물끼리 겹치지 않고 풀 전부`);
        assert.equal(pickElevenLabsVoiceId(sc, s, g, pool.length), null, `${g} EV2`);
      }
    }
    assert.deepEqual(new Set(sessions.map((s) => pickElevenLabsVoiceId("x", s, g, 0))), new Set(pool), `${g} — 첫 인물이 세션마다 풀 전부에 걸친다`);
  }
  // EV1 — 후보가 늘면 같은 sessionId는 같은 목소리 · slot 0과 1은 다르고 칸 안에서 회전
  const a = pickElevenLabsVoiceId("x", "sess-1", "male", 0, IDS);
  const b = pickElevenLabsVoiceId("x", "sess-1", "male", 1, IDS);
  assert.ok(a && b && a !== b);
  assert.equal(pickElevenLabsVoiceId("x", "sess-1", "male", 0, IDS), a);
  assert.deepEqual(new Set(["s1", "s2", "s3", "s4", "s5", "s6"].map((s) => pickElevenLabsVoiceId("x", s, "male", 0, IDS))), new Set(["M1", "M2"]));
  assert.equal(pickElevenLabsVoiceId("x", "sess-1", "male", 2, IDS), null, "EV2");
  // EV0 — 빈 id는 회전 전에 뺀다
  for (const s of ["s1", "s2", "s3", "s4"]) assert.equal(pickElevenLabsVoiceId("x", s, "male", 0, { male: ["M1", ""], female: [] }), "M1");
  assert.equal(pickElevenLabsVoiceId("x", "s1", "female", 0, { male: ["M1"], female: [] }), null);
  // EV3
  assert.equal(pickElevenLabsVoiceId("family-accident-deepvoice", "s1", "notApplicable", 0), null);
  assert.equal(pickElevenLabsVoiceId("family-accident-deepvoice", "s1", undefined, 0), null);
});

// --- 토큰 ET ---
test("[ET1 · ET2] 토큰 — 부재면 지금 그대로 · 있으면 엔진 · Chirp 폴백 목소리 · 예산 · uid 봉인(키 0)", () => {
  const plain = openGsvToken(buildSpeechTtsCredentials({ url: "u", key: KEY, nowMs: NOW, liveVoiceName: "Orus", scenarioId: "x", banned: [], jti: "J" }).token, KEY)!;
  assert.equal(plain.engine, undefined);
  assert.equal(plain.elVoice, undefined);
  const c = buildSpeechTtsCredentials({ url: "u", key: KEY, nowMs: NOW, liveVoiceName: "Orus", scenarioId: "x", banned: [], jti: "J", elevenLabs: { voiceId: "VID", uid: "U9" } });
  assert.equal(openGsvToken(c.token, randomBytes(32).toString("base64")), null, "id · uid는 암호문 안에만(다른 키로 못 연다)");
  const t = openGsvToken(c.token, KEY)!;
  assert.deepEqual([t.engine, t.elVoice, t.elModel, t.elCharBudget, t.uid, t.voice], ["elevenlabs", "VID", "eleven_flash_v2_5", EL_CHAR_BUDGET, "U9", "ko-KR-Chirp3-HD-Orus"]);
});

// --- 판정표 EF · U(중계) ---
test("[EF6] ElevenLabs 성공 = ElevenLabs 소리만 · Chirp 0 · 일일 사용량에 글자 수(요청당 1회)", async () => {
  resetSpeechUsage();
  const { r, log } = await run({ token: elToken(), text: "안녕하세요" });
  assert.equal(r.status, 200);
  assert.equal(r.engine, "elevenlabs");
  assert.deepEqual(log.written, [[7, 7]]);
  assert.equal(log.chirp, 0);
  assert.deepEqual(log.daily, [["U1", 5]]);
});

test("[EF1 · EF2] 첫 소리 전 실패 = 같은 요청에서 Chirp · 그 통화 끝까지 Chirp · 일일 사용량 0", async () => {
  resetSpeechUsage();
  const tok = elToken();
  const first = await run({ token: tok, text: "안녕" }, { el: "throwBefore", elStatus: 503 });
  assert.equal(first.r.status, 200);
  assert.equal(first.r.engine, "chirp");
  assert.equal(first.r.elFallback, 503);
  assert.deepEqual(first.log.written, [[1, 1]]);
  assert.deepEqual(first.log.daily, []);
  const next = await run({ token: tok, text: "다음" });
  assert.equal(next.log.el, 0, "EF2 — 다시 시도하지 않는다");
  assert.equal(next.r.engine, "chirp");
  const other = await run({ token: elToken({ jti: "e2" }), text: "다른 통화" });
  assert.equal(other.r.engine, "elevenlabs", "다른 통화는 영향 없음(계정 한도 아닌 실패 — EF7과 대조)");
});

test("[EF1] 첫 바이트 시한 초과 · 빈 스트림도 Chirp로", async () => {
  resetSpeechUsage();
  const hang = await run({ token: elToken(), text: "안녕" }, { el: "hang" });
  assert.equal(hang.r.engine, "chirp");
  assert.deepEqual(hang.log.written, [[1, 1]]);
  const empty = await run({ token: elToken({ jti: "e3" }), text: "안녕" }, { el: "empty" });
  assert.equal(empty.r.engine, "chirp");
  assert.equal(empty.r.status, 200);
});

test("[EF3] 소리 낸 뒤 끊김 = 그 조각은 끝 · Chirp 덧붙이지 않음 · 다음 조각부터 Chirp", async () => {
  resetSpeechUsage();
  const tok = elToken();
  const mid = await run({ token: tok, text: "안녕" }, { el: "throwAfter" });
  assert.equal(mid.r.status, 200);
  assert.deepEqual(mid.log.written, [[7, 7]]);
  assert.equal(mid.log.chirp, 0);
  assert.equal(mid.log.ended, true);
  assert.equal((await run({ token: tok, text: "다음" })).log.el, 0);
});

test("[EF0] 끼어들기(클라 abort)는 실패가 아니다 — Chirp 합성 0 · 통화 엔진 유지", async () => {
  resetSpeechUsage();
  const tok = elToken();
  const cut = await run({ token: tok, text: "안녕" }, { abortDuringEl: true });
  assert.equal(cut.log.chirp, 0);
  assert.equal(cut.r.elFallback, null);
  const next = await run({ token: tok, text: "다음" });
  assert.equal(next.r.engine, "elevenlabs");
});

test("[EF7] 계정 한도 계열(401 · 402 · 429) = 그 통화 Chirp + 이 인스턴스 10분간 다른 통화도 ElevenLabs 시도 0 · 그 밖 상태(500)는 그 통화만", async () => {
  for (const status of [401, 402, 429]) {
    resetSpeechUsage();
    const first = await run({ token: elToken(), text: "안녕" }, { el: "throwBefore", elStatus: status });
    assert.equal(first.r.engine, "chirp", String(status));
    const other = await run({ token: elToken({ jti: "다른 통화" }), text: "안녕" });
    assert.equal(other.log.el, 0, `${status} — 다른 통화도 시도 0`);
    assert.equal(other.r.engine, "chirp");
  }
  resetSpeechUsage();
  await run({ token: elToken(), text: "안녕" }, { el: "throwBefore", elStatus: 500 });
  assert.equal((await run({ token: elToken({ jti: "다른 통화" }), text: "안녕" })).r.engine, "elevenlabs", "500은 계정 한도 아님");
});

test("[EF5] warm = Chirp만 데운다(ElevenLabs 0회)", async () => {
  resetSpeechUsage();
  const { r, log } = await run({ token: elToken(), warm: true });
  assert.equal(r.status, 204);
  assert.equal(log.el, 0);
  assert.equal(log.chirp, 1);
});

test("[U1] ElevenLabs 예산을 넘는 조각부터 Chirp(429 아님) · 금지어 · 전체 예산은 엔진 무관(AC-050)", async () => {
  resetSpeechUsage();
  const tok = elToken(); // elCharBudget 20
  assert.equal((await run({ token: tok, text: "가".repeat(15) })).r.engine, "elevenlabs");
  const over = await run({ token: tok, text: "가".repeat(6) });
  assert.equal(over.r.status, 200);
  assert.equal(over.r.engine, "chirp");
  assert.equal(over.log.el, 0);
  assert.equal((await run({ token: tok, text: "국민은행" })).r.status, 422, "SP4 — 엔진 앞");
  const small = elToken({ jti: "e9", charBudget: 3 });
  assert.equal((await run({ token: small, text: "가가가가" })).r.status, 429, "SP5 — 엔진 앞");
});

test("[배선] createSession · createRealtimeCall · speechTts — 판정표 자리 · 응답에서 id 제거 · 시크릿", () => {
  const root = path.resolve(__dirname, "../../../src");
  const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
  const ses = read("session/index.ts");
  const reserve = ses.indexOf("await reserveCreateSessionSlot(");
  const decide = ses.indexOf("decideVoiceEngine({");
  assert.ok(decide > 0 && decide < reserve, "거절이 슬롯 예약 앞");
  assert.match(ses, /readOptionalEnum\(voiceEngine, "voiceEngine", VOICE_ENGINES\)/);
  assert.match(ses, /voiceIdsConfigured: elevenLabsVoicesConfigured\(\)/);
  assert.match(ses, /\.\.\.\(ttsEngine === "elevenlabs" \? \{ ttsEngine \} : \{\}\)/);
  const rt = read("realtime/index.ts");
  assert.match(rt, /const \{ speechVoiceName, speechElVoiceId, \.\.\.rest \} = c;/);
  assert.match(rt, /elevenLabsTtsFor\(session\) &&\s*speechElVoiceId &&\s*elDailyUnderLimit\(await db\.doc\(usageDocPath\(session\.uid, Date\.now\(\)\)\)\.get\(\)\.then\(\(d\) => d\.get\(EL_USAGE_FIELD\), \(\) => Infinity\)\)/);
  assert.match(ses, /dailyUsed: usageSnap\.get\(EL_USAGE_FIELD\)/);
  const http = read("voice/speechTtsHttp.ts");
  assert.match(http, /\[EL_USAGE_FIELD\]: FieldValue\.increment\(chars\)/);
  assert.match(http, /secrets: \[GSV_TOKEN_KEY, ELEVENLABS_API_KEY\]/);
  assert.match(http, /synthEl: elevenLabsStream, chargeElDaily/);
  assert.match(http, /JSON\.stringify\(\{ text, model_id: model, language_code: "ko" \}\)/, "premade 목소리도 한국어로");
  assert.doesNotMatch(http, /logger\.[a-z]+\([^)]*(text|token|key)\b/, "로그에 글 · 토큰 · 키 0");
});
