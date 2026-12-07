// 점검표 2026-12-07 U6 — 계정 · 기록 삭제 판정표 AD(순서 · 범위 · 실패 때 중단) + 콜러블 배선 스캔.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { deleteUserData, readDeleteScope, type DeleteDeps } from "../deleteAccount";

function fakeDeps(opts: { failSession?: boolean; failStorage?: boolean } = {}) {
  const calls: string[] = [];
  const rec = (name: string) => async (..._a: unknown[]) => void calls.push(name);
  const deps: DeleteDeps = {
    listVoiceProfileIds: async () => ["p1"],
    purgeVoiceProfile: rec("purgeVoiceProfile"),
    listChallenges: async () => [{ id: "c1", voiceId: "v1" }],
    purgeChallenge: rec("purgeChallenge"),
    deleteChallengeDoc: rec("deleteChallengeDoc"),
    listSessions: async () => [{ id: "s1", voiceId: "v2" }, { id: "s2" }],
    purgeSession: async (id: string) => {
      if (opts.failSession && id === "s2") throw new Error("storage down");
      calls.push(`purgeSession:${id}`);
    },
    deleteSessionTree: rec("deleteSessionTree"),
    listReportIds: async () => ["r1"],
    deleteReportTree: rec("deleteReportTree"),
    deleteStoragePrefix: async (p: string) => {
      if (opts.failStorage) throw new Error("x");
      calls.push(`storage:${p}`);
    },
    deleteDeletionLogs: rec("deleteDeletionLogs"),
    deleteUserTree: rec("deleteUserTree"),
    deleteAuthUser: rec("deleteAuthUser"),
  };
  return { deps, calls };
}

test("[AD] records: 기록은 다 지우고 계정(users 문서 · Auth)은 남긴다", async () => {
  const { deps, calls } = fakeDeps();
  const r = await deleteUserData("u1", "records", deps);
  assert.equal(r.ok, true);
  assert.equal(r.accountDeleted, false);
  assert.deepEqual(r.counts, { voiceProfiles: 1, challenges: 1, sessions: 2, reports: 1 });
  assert.ok(calls.includes("storage:users/u1/"));
  assert.ok(!calls.includes("deleteUserTree") && !calls.includes("deleteAuthUser"));
});

test("[AD] account: 기록 삭제가 모두 끝난 뒤에만 users 문서 → Auth 순으로 지운다 · 폐기 로그는 그 전에", async () => {
  const { deps, calls } = fakeDeps();
  const r = await deleteUserData("u1", "account", deps);
  assert.equal(r.accountDeleted, true);
  const at = (n: string) => calls.indexOf(n);
  assert.ok(at("purgeSession:s1") < at("deleteSessionTree"));
  assert.ok(at("deleteReportTree") < at("deleteDeletionLogs"));
  assert.ok(at("deleteDeletionLogs") < at("deleteUserTree"));
  assert.ok(at("deleteUserTree") < at("deleteAuthUser"));
});

test("[AD] 한 세션 폐기가 실패하면 그 세션 문서를 남기고 계정은 지우지 않는다(재시도 가능)", async () => {
  const { deps, calls } = fakeDeps({ failSession: true });
  const r = await deleteUserData("u1", "account", deps);
  assert.equal(r.ok, false);
  assert.deepEqual(r.failed, ["session"]);
  assert.equal(r.counts.sessions, 1);
  assert.equal(calls.filter((c) => c === "deleteSessionTree").length, 1, "실패한 세션의 문서는 지우지 않는다");
  assert.ok(!calls.includes("deleteUserTree") && !calls.includes("deleteAuthUser"));
  assert.equal(r.accountDeleted, false);
});

test("[AD] Storage 정리가 실패해도 계정은 지우지 않는다", async () => {
  const { deps, calls } = fakeDeps({ failStorage: true });
  const r = await deleteUserData("u1", "account", deps);
  assert.deepEqual(r.failed, ["storage"]);
  assert.ok(!calls.includes("deleteAuthUser"));
});

test("[AD] 범위 판독: records · account만", () => {
  assert.equal(readDeleteScope("records"), "records");
  assert.equal(readDeleteScope("account"), "account");
  for (const bad of [undefined, "all", "", 1, null]) assert.equal(readDeleteScope(bad), null);
});

test("[AD 배선] 콜러블은 익명 거부 → 범위 · 확인 검사 → 본인 uid만(요청 uid 0) · 폐기 함수 재사용", () => {
  const src = readFileSync(path.join(__dirname, "../../../src/account/index.ts"), "utf8");
  assert.ok(src.indexOf("denyAnonymous(request.auth)") < src.indexOf("getFirestore()"));
  assert.match(src, /request\.data\?\.confirm !== true/);
  assert.match(src, /const uid = request\.auth\.uid;/);
  assert.doesNotMatch(src, /request\.data\??\.uid/);
  for (const reuse of ["purgeSession", "purgeChallenge", "purgeVoiceProfile"]) assert.ok(src.includes(reuse), reuse);
  assert.match(src, /GSV_TOKEN_KEY/);
});
