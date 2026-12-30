import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { endOrConfirm } from "./endOrConfirm.ts";

const timeout = new Error("deadline-exceeded");
const fail = () => Promise.reject(timeout);

test("요청이 성공하면 세션을 다시 읽지 않는다", async () => {
  let reads = 0;
  await endOrConfirm(async () => "ok", async () => (reads++, true));
  assert.equal(reads, 0);
});

test("응답은 실패했지만 서버에서 이미 끝난 세션이면 성공으로 친다", async () => {
  await endOrConfirm(fail, async () => true);
});

test("끝나지 않았거나 확인도 실패하면 원래 오류를 던진다", async () => {
  await assert.rejects(endOrConfirm(fail, async () => false), timeout);
  await assert.rejects(endOrConfirm(fail, () => Promise.reject(new Error("offline"))), timeout);
});

test("배선 — 종료 화면은 첫 요청과 재시도 모두 확인을 거치고, 서버 값을 읽는다", () => {
  const src = readFileSync(new URL("../../app/session/end/page.tsx", import.meta.url), "utf8");
  assert.equal(src.split("requestEndSession(sessionId, endReason)").length - 1, 2);
  assert.equal(src.split(" endSession({").length - 1, 1);
  assert.ok(src.includes("return endOrConfirm("));
  assert.ok(src.includes('getDocFromServer(doc(db, "sessions", sid))).data()?.status === "ended"'));
});
