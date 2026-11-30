// 2026-11-30 운영 DB 점검 S1 — 시작 안 한 사전 세션(created)의 녹음 잔존. 판정표 C1 ~ C5(`session/staleSweep.ts` ·
// docs/research/stale-recording-sweep-2026-11-30.md · 사용자 결정 C3 "24시간" · C5 "고치기").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  isEndedPresession,
  judgeStalePresession,
  judgeStaleSession,
  STALE_PRESESSION_MS,
  stalePresessionCreatedBeforeMs,
} from "../staleSweep";
import { sessionStoragePrefix } from "../../guardrails/purge";
import { voiceProfileStoragePrefix, voiceProfileRecordingPath } from "../../challenge/voiceProfileRules";
import { voiceInputStoragePath } from "../../voice";

const ROOT = path.resolve(__dirname, "../../../..");
const readRepo = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Date.parse("2026-11-30T12:00:00Z");

test("[재현] 녹음 · 클론 뒤 시작 안 한 사전 세션(2일 전 · created)은 종전 판정표로는 영원히 유지 · 판정표 C로는 종료(C4)", () => {
  const presession = { status: "created", uid: "u1", createdAtMs: NOW - 48 * HOUR, updateTimeMs: NOW - 48 * HOUR };
  // 종전 판정표 S는 created를 S1(유지)로 둔다 — 이것이 잔존의 원인이다.
  assert.equal(judgeStaleSession(presession, NOW).action, "keep");
  assert.deepEqual(judgeStalePresession(presession, NOW), { action: "end", row: "C4" });
  assert.equal(STALE_PRESESSION_MS, 24 * HOUR);
});

test("[C1] created가 아니면 이 표 밖(유지)", () => {
  const old = NOW - 30 * 24 * HOUR;
  for (const status of ["active", "ended", undefined, "CREATED"]) {
    assert.deepEqual(judgeStalePresession({ status, uid: "u1", createdAtMs: old }, NOW), { action: "keep", row: "C1" }, String(status));
  }
});

test("[C2] uid · 기점이 깨진 created는 유지(fail-closed)", () => {
  const old = NOW - 30 * 24 * HOUR;
  for (const uid of [undefined, "", 42]) {
    assert.deepEqual(judgeStalePresession({ status: "created", uid, createdAtMs: old }, NOW), { action: "keep", row: "C2" });
  }
  assert.deepEqual(judgeStalePresession({ status: "created", uid: "u1" }, NOW), { action: "keep", row: "C2" });
  assert.deepEqual(judgeStalePresession({ status: "created", uid: "u1", createdAtMs: Number.NaN }, NOW), { action: "keep", row: "C2" });
});

test("[C3] 클론 대기 · 녹음 직후 · 시나리오 고르는 중은 유지 — 다시 녹음하면 updateTime이 기점", () => {
  // 클론 준비 최대 240초(createVoiceClone timeoutSeconds) 한가운데
  assert.deepEqual(judgeStalePresession({ status: "created", uid: "u1", createdAtMs: NOW - 4 * MIN }, NOW), { action: "keep", row: "C3" });
  // 23시간 59분
  assert.equal(judgeStalePresession({ status: "created", uid: "u1", createdAtMs: NOW - 24 * HOUR + MIN }, NOW).action, "keep");
  // createdAt은 사흘 전이지만 같은 사전 id로 방금 다시 녹음(문서 updateTime 갱신) → 유지
  assert.deepEqual(
    judgeStalePresession({ status: "created", uid: "u1", createdAtMs: NOW - 72 * HOUR, updateTimeMs: NOW - 2 * MIN }, NOW),
    { action: "keep", row: "C3" },
  );
  // createdAt만 깨져도 updateTime으로 판정
  assert.equal(judgeStalePresession({ status: "created", uid: "u1", updateTimeMs: NOW - 2 * MIN }, NOW).action, "keep");
});

test("[C4 경계] 기점 + 24시간 정확히 = 종료 · 1ms 전 = 유지 · 쿼리 상한보다 늦게 만든 문서는 종료 아님", () => {
  const anchor = NOW - STALE_PRESESSION_MS;
  assert.equal(judgeStalePresession({ status: "created", uid: "u1", createdAtMs: anchor }, NOW).action, "end");
  assert.equal(judgeStalePresession({ status: "created", uid: "u1", createdAtMs: anchor }, NOW - 1).action, "keep");
  const cutoff = stalePresessionCreatedBeforeMs(NOW);
  assert.equal(cutoff, anchor);
  for (const createdAtMs of [cutoff + 1, NOW]) {
    for (const updateTimeMs of [undefined, createdAtMs, createdAtMs + MIN]) {
      assert.equal(judgeStalePresession({ status: "created", uid: "u1", createdAtMs, updateTimeMs }, NOW).action, "keep");
    }
  }
});

test("[C5] 끝난 사전 세션(시나리오 없음)만 다시 쓴다 — 실제 훈련 세션(시나리오 있음) · 진행 중 · 문서 없음은 아님", () => {
  assert.equal(isEndedPresession({ status: "ended" }), true);
  assert.equal(isEndedPresession({ status: "ended", scenarioId: "" }), true);
  assert.equal(isEndedPresession({ status: "ended", scenarioId: "card-company-impersonation" }), false);
  assert.equal(isEndedPresession({ status: "created" }), false);
  assert.equal(isEndedPresession({ status: "active" }), false);
  assert.equal(isEndedPresession(undefined), false);
});

test("[프로필 안전] 사전 세션 폐기 접두는 목소리 프로필 녹음 경로와 서로소 · 녹음 경로는 폐기 접두 안", () => {
  const sessionPrefix = sessionStoragePrefix("u1", "s1");
  const profilePrefix = voiceProfileStoragePrefix("u1", "s1");
  assert.ok(voiceInputStoragePath("u1", "s1").startsWith(sessionPrefix));
  assert.ok(!profilePrefix.startsWith(sessionPrefix) && !sessionPrefix.startsWith(profilePrefix));
  assert.ok(!voiceProfileRecordingPath("u1", "s1").startsWith(sessionPrefix));
});

test("[배선] created 쿼리 · 기점 updateTime · 같은 종료 쓰기 · createVoiceClone C5 덮어쓰기(merge 없음)", () => {
  const src = readRepo("functions/src/session/staleSweepSchedule.ts");
  assert.match(src, /sweep\(\s*"created",\s*stalePresessionCreatedBeforeMs\(nowMs\),\s*judgePresession,?\s*\)/);
  assert.match(src, /const judgePresession: Judge =[\s\S]*?judgeStalePresession\([\s\S]*?updateTimeMs[\s\S]*?\)/);
  const voice = readRepo("functions/src/voice/index.ts");
  assert.match(voice, /if \(existingSnap\.exists && !isEndedPresession\(existingSnap\.data\(\)\)\) \{\n\s*await sessionRef\.set\(patch, \{ merge: true \}\);/);
  assert.match(voice, /\{ sessionId, status: "created", createdAt: Timestamp\.now\(\), \.\.\.patch \},\n\s*\{ merge: !existingSnap\.exists \},/);
});
