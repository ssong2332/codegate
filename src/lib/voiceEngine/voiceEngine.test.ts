// T-EL2 판정표 VO · 거절 문면 · 화면 배선(실 키 · 네트워크 0).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { VOICE_ENGINE_COPY, voiceEngineErrorLine, voiceEngineOptionVisible } from "./voiceEngine.ts";

test("[VO1~VO3] 선택지 표시", () => {
  const base = { premium: true, channel: "voice", voiceMode: "generic", isSendMode: false };
  assert.equal(voiceEngineOptionVisible(base), true, "VO3");
  assert.equal(voiceEngineOptionVisible({ ...base, premium: false }), false, "VO1 무료 = 안 보임");
  assert.equal(voiceEngineOptionVisible({ ...base, channel: "messenger" }), false, "VO2 메신저");
  assert.equal(voiceEngineOptionVisible({ ...base, voiceMode: "clone" }), false, "VO2 복제");
  assert.equal(voiceEngineOptionVisible({ ...base, isSendMode: true }), false, "VO2 챌린지 보내기");
});

test("[EL2 · EL5] 서버 거절 reason → 1줄 · 대상 밖 = null", () => {
  assert.equal(voiceEngineErrorLine("voice_engine_quota"), VOICE_ENGINE_COPY.quotaLine);
  assert.equal(voiceEngineErrorLine("voice_engine_not_allowed"), VOICE_ENGINE_COPY.notAllowedLine);
  assert.equal(voiceEngineErrorLine("scenario-merged"), null);
  assert.equal(voiceEngineErrorLine(undefined), null);
});

test("[배선] 난이도 화면 — 고른 때만 voiceEngine 요청 · 표시 판정 · 거절 문면 · 기본 선택 chirp", () => {
  const page = fs.readFileSync(fileURLToPath(new URL("../../app/scenarios/difficulty/page.tsx", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  assert.match(page, /\.\.\.\(showVoiceEngine && voiceEngine === "elevenlabs" \? \{ voiceEngine \} : \{\}\)/);
  assert.match(page, /voiceEngineOptionVisible\(\{/);
  assert.match(page, /voiceEngineErrorLine\(reason \?\? undefined\)/);
  assert.match(page, /useState<VoiceEngineChoice>\("chirp"\)/);
});
