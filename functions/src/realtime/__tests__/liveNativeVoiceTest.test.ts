// 시험 스위치 LIVE_NATIVE_VOICE_TEST — 꺼짐 = 종전(3.8 · 종전 목소리), 켜짐 = gemini-4-live · 성별 · 레그 자리별 한국인 목소리.
import assert from "node:assert/strict";
import test from "node:test";
import { GeminiRealtimeProvider } from "../geminiProvider";

async function issue(env: string | undefined, speakerGender: "male" | "female", voiceSlot?: number, cloneCall?: boolean) {
  const before = { fetch: globalThis.fetch, env: process.env.LIVE_NATIVE_VOICE_TEST };
  let body = "";
  globalThis.fetch = (async (_u: string, init?: { body?: string }) => {
    body = init?.body ?? "";
    return new Response(JSON.stringify({ name: "auth_tokens/t" }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof globalThis.fetch;
  if (env === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
  else process.env.LIVE_NATIVE_VOICE_TEST = env;
  try {
    const creds = await new GeminiRealtimeProvider("k").createCallCredentials({
      sessionId: "s", scenarioId: "institutional-impersonation", voiceId: "", channel: undefined, hangupRelay: undefined, speakerGender,
      ...(voiceSlot === undefined ? {} : { callLeg: { legIndex: 0, voiceSlot } }),
      ...(cloneCall ? { cloneCall } : {}),
    });
    return { model: creds.geminiModel, voice: creds.speechVoiceName ?? "", body };
  } finally {
    globalThis.fetch = before.fetch;
    if (before.env === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = before.env;
  }
}

test("[NV] 꺼짐 · 형식이 다른 값 = 종전", async () => {
  for (const env of [undefined, "", "true", "Charon", "ko-kr-csagent-8", "ko-kr-csagent-8;", "ko-kr-csagent-8;Kore"]) {
    const r = await issue(env, "male");
    assert.equal(r.model, "gemini-3.8-live");
    assert.ok(!r.voice.startsWith("ko-kr-") && !r.body.includes("gemini-4-live"));
  }
});

test("[NV] 켜짐 = 토큰 · 응답 모델이 같고 성별 · 레그 자리로 목소리를 고른다", async () => {
  const on = "ko-kr-csagent-8;ko-kr-techagent-7,ko-kr-csagent-9";
  const m = await issue(on, "male");
  assert.equal(m.model, "gemini-4-live");
  assert.ok(m.body.includes("gemini-4-live") && m.body.includes("ko-kr-csagent-8") && !m.body.includes("gemini-3.8-live"));
  const voices: string[] = [];
  for (const slot of [undefined, 0, 1, 2]) {
    const f = await issue(on, "female", slot);
    assert.equal(f.model, "gemini-4-live");
    voices.push(/ko-kr-[a-z]+-\d+/.exec(f.body)?.[0] ?? "");
  }
  assert.deepEqual([...new Set(voices)].sort(), ["ko-kr-csagent-9", "ko-kr-techagent-7"]);
  assert.ok(voices[0] === voices[1] && voices[1] !== voices[2] && voices[3] === voices[1]); // 첫 인물 = 같은 목소리 · 둘째 인물 = 다른 목소리
});

test("[NV] 복제 목소리 통화는 켜져 있어도 종전 모델 · 목소리", async () => {
  const r = await issue("ko-kr-csagent-8;ko-kr-techagent-7", "male", undefined, true);
  assert.equal(r.model, "gemini-3.8-live");
  assert.ok(!r.voice.startsWith("ko-kr-") && !r.body.includes("gemini-4-live"));
});
