// T-TTS3 ② 판정표 PW — 깨우기 순수 판정 · 주소 · 배선. 계측 ③ 판정표 TL은 liveLatency 타이머.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_WAKE_MIN_GAP_MS, shouldWake, speechTtsWakeUrl } from "../realtime/callWakePolicy.ts";
import { createTtsLatencyTimer, formatLatencyLine } from "../realtime/liveLatency.ts";

const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("[PW3] 4분 안 중복은 건너뛴다 · 처음 · 4분 뒤는 깨운다", () => {
  assert.equal(shouldWake(null, 1000), true);
  assert.equal(shouldWake(1000, 1000 + CALL_WAKE_MIN_GAP_MS - 1), false);
  assert.equal(shouldWake(1000, 1000 + CALL_WAKE_MIN_GAP_MS), true);
});

test("[PW] 깨움 주소 = 운영 SPEECH_TTS_URL 규칙 · 프로젝트 없으면 null", () => {
  assert.equal(speechTtsWakeUrl("voicefishing-ff47f"), "https://us-central1-voicefishing-ff47f.cloudfunctions.net/speechTts");
  assert.equal(speechTtsWakeUrl(undefined), null);
});

test("[PW 배선] 난이도 화면(메신저 제외) · 통화 화면이 깨운다 · 세션 생성은 앞당기지 않는다", () => {
  assert.match(src("../../app/scenarios/difficulty/page.tsx"), /scenario\.channel !== "messenger"\) wakeCallBackend\(\)/);
  assert.match(src("../../app/session/play/page.tsx"), /wakeCallBackend\(\);\n  \}, \[\]\);/);
  const w = src("./wakeCallBackend.ts");
  assert.match(w, /process\.env\.NODE_ENV !== "production"\) return; \/\/ PW4/);
  assert.doesNotMatch(w, /createSession/);
});

test("[TL] 첫 자막 → 첫 소리 ms — 자막 하나당 1회 · cancel이면 버림 · 숫자만", () => {
  const t = createTtsLatencyTimer();
  assert.equal(t.noteSound(5), null); // 자막 없는 소리 = 측정 아님
  t.noteCaption(100);
  t.noteCaption(150); // 두 번째 자막은 시각을 덮지 않는다(TL1)
  assert.deepEqual(t.noteSound(1100), { type: "ttsTurn", seq: 1, captionToSoundMs: 1000 });
  assert.equal(t.noteSound(1200), null); // 이미 비움(TL2)
  t.noteCaption(2000);
  t.cancel(); // TL3
  assert.equal(t.noteSound(2500), null);
  t.noteCaption(3000);
  const r = t.noteSound(3400);
  assert.equal(r?.seq, 2);
  const parsed = JSON.parse(formatLatencyLine("gemini-3.8-live", r!)) as Record<string, unknown>;
  assert.deepEqual(Object.entries(parsed).filter(([, v]) => typeof v === "string").map(([k]) => k).sort(), ["model", "type"]);
  assert.match(src("../realtime/GeminiVoiceSession.tsx"), /ttsTimer\.noteCaption\(performance\.now\(\)\); \/\/ TL1/);
});
