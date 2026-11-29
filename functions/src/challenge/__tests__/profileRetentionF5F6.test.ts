// F5 · F6(A01 점검 · 2026-11-29 사용자 결정) — docs/research/f5-f6-challenge-retention-2026-11-29.md
// F5 판정표 VD2′: 프로필 삭제 · 만료 때 완료된 챌린지는 결과를 남기고 음성만 폐기(RT3과 같은 함수).
// F6 판정표 CR: 첫 동의 때 retentionDeleteAt을 동의 + 1시간 이상으로 늘린다(보존 스캔 · 재개 · 통화 발급이 같은 값을 읽음).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { selectChallengesForProfile } from "../voiceProfileRules";
import { retentionAfterConsent, selectChallengesToPurge } from "../purge";
import { decideConsentGate, listedChallengeStatus } from "../consentGate";
import { CHALLENGE_CONSENT_MIN_EXPERIENCE_MS, CHALLENGE_DEFAULT_RETENTION_MS } from "../../shared/constants";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const read = (rel: string) =>
  readFileSync(path.resolve(__dirname, "../../../src", rel), "utf-8").replace(/\r\n/g, "\n"); // core.autocrlf 무관

test("[VD2′] 상태별 — 완료만 음성만 폐기, 나머지는 종전(deleted)", () => {
  const { purge, voiceOnly } = selectChallengesForProfile([
    { id: "a-deleted", status: "deleted" }, // VD2-a
    { id: "b-completed", status: "completed" }, // VD2-b
    { id: "c-completed-purged", status: "completed", retentionPurged: true }, // VD2-c
    { id: "d-pending", status: "pending" }, // VD2-d
    { id: "d-consented", status: "consented" },
    { id: "d-in-progress", status: "in_progress" },
    { id: "d-reported", status: "reported" }, // 열린 행 — 종전 유지
  ]);
  assert.deepEqual(voiceOnly, ["b-completed"]);
  assert.deepEqual(purge, ["d-pending", "d-consented", "d-in-progress", "d-reported"]);
});

test("[VD2-b 뒤] 완료 챌린지는 목록에 '완료'로 남고 보존 스캔이 다시 고르지 않는다", () => {
  const now = 10 * DAY;
  assert.equal(listedChallengeStatus("completed", now - DAY, now), "completed");
  // purgeChallengeVoice가 retentionPurgedAt을 찍으므로 RT4로 빠진다.
  assert.deepEqual(selectChallengesToPurge([{ id: "x", status: "completed", retentionDeleteAtMs: now - 1, retentionPurged: true }], now), []);
});

test("[F5 배선] 프로필 폐기 = 완료 챌린지는 purgeChallengeVoice(상태 · 결과 무변경), 그 밖은 purgeChallenge", () => {
  const src = read("challenge/voiceProfiles.ts");
  const fn = src.slice(src.indexOf("async function purgeVoiceProfile("), src.indexOf("export const deleteVoiceProfile"));
  assert.match(fn, /retentionPurged: c\.retentionPurgedAt !== undefined/);
  assert.match(fn, /for \(const id of purge\) await purgeChallenge\(id, uid, voiceIdOf\(id\)\);/);
  assert.match(fn, /for \(const id of voiceOnly\) await purgeChallengeVoice\(id, uid, voiceIdOf\(id\)\);/);
  const index = read("challenge/index.ts");
  assert.match(index, /export async function purgeChallengeVoice\(/);
});

test("[CR] 동의 뒤 최소 1시간 — 끝 무렵 동의만 늘린다", () => {
  assert.equal(CHALLENGE_CONSENT_MIN_EXPERIENCE_MS, HOUR);
  const created = 100 * DAY;
  const retention = created + CHALLENGE_DEFAULT_RETENTION_MS;
  // CR1 — 첫날 동의: 그대로.
  assert.equal(retentionAfterConsent(retention, created + DAY, HOUR), retention);
  // CR1 경계 — 정확히 1시간 남음: 그대로.
  assert.equal(retentionAfterConsent(retention, retention - HOUR, HOUR), retention);
  // CR2 — 1분 남기고 동의: 동의 + 1시간.
  const lateConsent = retention - 60 * 1000;
  assert.equal(retentionAfterConsent(retention, lateConsent, HOUR), lateConsent + HOUR);
  // 늘린 값으로 59분 뒤 재개가 허용된다(종전 값이면 거절 — A01 L13 재현).
  const at59 = lateConsent + 59 * 60 * 1000;
  const gate = (retentionMs: number) =>
    decideConsentGate({ linkExpired: true, retentionExpired: retentionMs <= at59, status: "consented", existingSessionUid: "u2", callerUid: "u2" }).action;
  assert.equal(gate(retention), "reject", "종전 — 동의 직후 보존이 끝나 체험 불가");
  assert.equal(gate(retentionAfterConsent(retention, lateConsent, HOUR)), "resume");
});

test("[CR 배선] 첫 동의(create) 트랜잭션의 소모 쓰기에 늘린 보존 시각을 함께 쓴다", () => {
  const access = read("challenge/userAccess.ts");
  const consume = access.indexOf("await markChallengeConsumed(");
  const resume = access.indexOf('if (decision.action === "resume")');
  assert.ok(resume > 0 && consume > resume, "재개는 먼저 반환 — 연장은 첫 동의에서만(CR3)");
  assert.match(access, /retentionAfterConsent\(retentionMs, nowMs, CHALLENGE_CONSENT_MIN_EXPERIENCE_MS\)/);
  assert.match(access, /consentRetentionMs > retentionMs \? Timestamp\.fromMillis\(consentRetentionMs\) : undefined/);
  const index = read("challenge/index.ts");
  const fn = index.slice(index.indexOf("export async function markChallengeConsumed("));
  assert.match(fn.slice(0, 900), /\.\.\.\(retentionDeleteAt \? \{ retentionDeleteAt \} : \{\}\),/);
  // 보존을 읽는 쪽은 retentionDeleteAt 하나(무변경) — 늘린 값이 그대로 따라온다.
  assert.match(read("realtime/index.ts"), /withinRetention = challenge \? challenge\.retentionDeleteAt\.toMillis\(\) > Date\.now\(\)/);
  assert.match(index, /where\("retentionDeleteAt", "<=", Timestamp\.fromMillis\(nowMs\)\)/);
});

test("[문구] 개인정보처리방침 — 동의 뒤 최대 1시간 · 완료 결과는 남김", () => {
  const legal = readFileSync(path.resolve(__dirname, "../../../../src/lib/legal/legalContent.ts"), "utf-8");
  assert.match(legal, /동의 뒤 최대 1시간 더 보관될 수 있습니다/);
  assert.match(legal, /이미 끝난 훈련은 결과만 남기고 목소리 정보를 삭제합니다/);
});
