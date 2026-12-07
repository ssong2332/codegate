// 기준선 집계(retention-baseline-lib) 시험 — 표본 데이터. 운영 DB 접근 0.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { computeBaseline } from "./retention-baseline-lib.mjs";

const DAY = 86_400_000;
const NOW = 100 * DAY;
const s = (id, status, ago) => ({ sessionId: id, status, createdAtMs: NOW - ago * DAY });
const r = (id, uid, ago) => ({ sessionId: id, uid, createdAtMs: NOW - ago * DAY });

test("PR-0: 완주 깔때기 — 사전 세션(created)은 분모에서 빠진다", () => {
  const sessions = [s("a", "ended", 1), s("b", "ended", 2), s("c", "active", 3), s("d", "created", 4), s("old", "ended", 40)];
  const reports = [r("a", "u1", 1)];
  const b = computeBaseline(sessions, reports, { nowMs: NOW });
  assert.equal(b.sessionsCreated, 4); // 윈도 밖(40일 전) 제외
  assert.equal(b.started, 3);
  assert.equal(b.ended, 2);
  assert.equal(b.endedWithReport, 1);
  assert.equal(b.startToEndedRate, 0.667);
  assert.equal(b.endedToReportRate, 0.5);
  assert.equal(b.startToReportRate, 0.333);
});

test("PR-0: 재방문 — 7일 이상 지난 첫 리포트만 분모 · 7일 안 두 번째가 있어야 센다", () => {
  const reports = [
    r("1", "u1", 20), r("2", "u1", 15), // 5일 뒤 재방문 → 센다
    r("3", "u2", 20), r("4", "u2", 5), // 15일 뒤 → 안 센다
    r("5", "u3", 2), r("6", "u3", 1), // 관찰 기간 미달 → 분모 제외
    r("7", "u4", 10), // 한 번뿐
  ];
  const b = computeBaseline([], reports, { nowMs: NOW });
  assert.equal(b.reportUsers, 4);
  assert.equal(b.maturedReportUsers, 3);
  assert.equal(b.revisitedUsers, 1);
  assert.equal(b.revisitRate, 0.333);
});

test("PR-0: 빈 입력은 비율 null · 결과에 식별값 0", () => {
  const b = computeBaseline([], [], { nowMs: NOW });
  assert.equal(b.startToEndedRate, null);
  assert.equal(b.revisitRate, null);
  const withUid = computeBaseline([s("zz-secret-session", "ended", 1)], [r("zz-secret-session", "uid-secret", 1)], { nowMs: NOW });
  const json = JSON.stringify(withUid);
  assert.ok(!json.includes("uid-secret") && !json.includes("zz-secret-session"));
  assert.ok(Object.values(withUid).every((v) => v === null || typeof v === "number"));
});

test("PR-0: 스크립트는 읽기 전용 · 에뮬레이터 아니면 --live 명시 필요", () => {
  const src = fs.readFileSync(new URL("./retention-baseline.mjs", import.meta.url), "utf8");
  assert.ok(!/\.(set|update|delete|add|create)\(/.test(src.replace(/\/\/.*$/gm, "")), "쓰기 호출 0");
  assert.match(src, /FIRESTORE_EMULATOR_HOST/);
  assert.match(src, /--live/);
});
