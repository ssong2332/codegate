// 시험 스위치 LIVE_NATIVE_VOICE_TEST — 꺼짐 = 종전(3.8 · 종전 목소리), 켜짐 = gemini-4-live · 성별 · 레그 자리별 한국인 목소리.
// 값은 `남성들;여성들;변형들` 세 칸 — 셋째 칸에 적은 변형의 통화만 켜진다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isNativeVoiceCall } from "../../inCallSms/toolGuidance";
import { GeminiRealtimeProvider } from "../geminiProvider";

async function issue(env: string | undefined, speakerGender: "male" | "female", voiceSlot?: number, cloneCall?: boolean, call: { scenarioId: string; flowVariantId?: string; legIndex?: number } = { scenarioId: "institutional-impersonation", flowVariantId: "fv-c5fj" }) {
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
      sessionId: "s", scenarioId: call.scenarioId, ...(call.flowVariantId ? { flowVariantId: call.flowVariantId } : {}), voiceId: "", channel: undefined, hangupRelay: undefined, speakerGender,
      ...(voiceSlot === undefined ? {} : { callLeg: { legIndex: call.legIndex ?? 0, voiceSlot } }),
      ...(cloneCall ? { cloneCall } : {}),
    });
    const setup = JSON.stringify((JSON.parse(body) as { bidiGenerateContentSetup: unknown }).bidiGenerateContentSetup);
    return { model: creds.geminiModel, voice: creds.speechVoiceName ?? "", body, setup };
  } finally {
    globalThis.fetch = before.fetch;
    if (before.env === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = before.env;
  }
}

test("[NV] 꺼짐 · 형식이 다른 값 = 종전", async () => {
  for (const env of [undefined, "", "true", "Charon", "ko-kr-csagent-8", "ko-kr-csagent-8;", "ko-kr-csagent-8;Kore",
    // 옛 두 칸 값 · 셋째 칸이 비었거나 꼴이 다른 값 · 네 칸
    "ko-kr-csagent-8;ko-kr-techagent-7", "ko-kr-csagent-8;ko-kr-techagent-7;", "ko-kr-csagent-8;ko-kr-techagent-7;all",
    "ko-kr-csagent-8;ko-kr-techagent-7;*", "ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj,", "ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj;x"]) {
    const r = await issue(env, "male");
    assert.equal(r.model, "gemini-3.8-live");
    assert.ok(!r.voice.startsWith("ko-kr-") && !r.body.includes("gemini-4-live"));
  }
});

test("[NV] 켜짐 = 토큰 · 응답 모델이 같고 성별 · 레그 자리로 목소리를 고른다", async () => {
  const on = "ko-kr-csagent-8;ko-kr-techagent-7,ko-kr-csagent-9;fv-c5fj";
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
  const r = await issue("ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj", "male", undefined, true);
  assert.equal(r.model, "gemini-3.8-live");
  assert.ok(!r.voice.startsWith("ko-kr-") && !r.body.includes("gemini-4-live"));
});

const LISTED = "ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj, fv-b6tz";

test("[NV 변형] 목록 밖 · 변형 없는 세션 = 스위치 꺼짐과 같은 모델 · 목소리 · 지시문 · 도구", async () => {
  for (const call of [{ scenarioId: "institutional-impersonation", flowVariantId: "fv-q7cn" }, { scenarioId: "institutional-impersonation" }]) {
    const off = await issue(undefined, "male", undefined, false, call);
    const on = await issue(LISTED, "male", undefined, false, call);
    assert.deepEqual([on.model, on.voice, on.setup], [off.model, off.voice, off.setup], call.flowVariantId ?? "변형 없음");
  }
});

test("[NV 변형] 토큰 · 문자 도구의 판정이 같은 세션에서 같다 — 여러 통화 변형은 모든 통화가 같다", async () => {
  const calls = [
    { scenarioId: "institutional-impersonation", flowVariantId: "fv-c5fj", listed: true },
    { scenarioId: "proxy-purchase-noshow", flowVariantId: "fv-b6tz", legIndex: 0, listed: true },
    { scenarioId: "proxy-purchase-noshow", flowVariantId: "fv-b6tz", legIndex: 1, listed: true },
    { scenarioId: "institutional-impersonation", flowVariantId: "fv-q7cn", listed: false },
    { scenarioId: "institutional-impersonation", listed: false },
  ];
  const saved = process.env.LIVE_NATIVE_VOICE_TEST;
  try {
    for (const env of ["", "ko-kr-csagent-8;ko-kr-techagent-7", LISTED]) {
      for (const call of calls) {
        const expected = env === LISTED && call.listed;
        const tag = `${env} ${call.flowVariantId} ${call.legIndex}`;
        const r = await issue(env, "male", call.legIndex, false, call);
        assert.equal(r.model === "gemini-4-live", expected, tag);
        process.env.LIVE_NATIVE_VOICE_TEST = env;
        assert.equal(isNativeVoiceCall({ scenarioId: call.scenarioId, flowVariantId: call.flowVariantId }), expected, tag);
      }
    }
  } finally {
    if (saved === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = saved;
  }
});

test("[NV 배선] 읽는 곳은 셋뿐이고 모두 세션의 변형 id를 넘긴다", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  const index = read("src/realtime/index.ts");
  assert.match(index, /\.\.\.\(session\.flowVariantId \? \{ flowVariantId: session\.flowVariantId \} : \{\}\),/);
  assert.match(index, /if \(liveNativeVoiceTest\(session\.flowVariantId\)\) return/);
  assert.match(read("src/realtime/geminiProvider.ts"), /liveNativeVoiceTest\(input\.flowVariantId\)/);
  assert.match(read("src/inCallSms/toolGuidance.ts"), /liveNativeVoiceTest\(session\.flowVariantId\)/);
});
