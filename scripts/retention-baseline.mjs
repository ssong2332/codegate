#!/usr/bin/env node
// 반복학습 · 완주 기획 11절 PR-0 — 최근 N일 완주율 · 재방문 기준선(읽기 전용 · 집계 숫자만 출력).
// ⛔ 운영 DB 실행은 사용자 승인 뒤에만. 기본은 Firestore 에뮬레이터만 허용 — 운영은 `--live <projectId>`를 명시해야 읽는다(쓰기 0).
// 사용법: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/retention-baseline.mjs [--days 30] [--out <file>]
//         node scripts/retention-baseline.mjs --live <projectId>   (승인 뒤 · 서비스 계정 자격 필요)
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeBaseline } from "./retention-baseline-lib.mjs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const live = opt("--live");
if (!live && !process.env.FIRESTORE_EMULATOR_HOST) {
  console.error("에뮬레이터 호스트(FIRESTORE_EMULATOR_HOST)가 없다. 운영 읽기는 사용자 승인 뒤 `--live <projectId>`로만 한다.");
  process.exit(2);
}
if (live && process.env.FIRESTORE_EMULATOR_HOST) {
  console.error("`--live`와 FIRESTORE_EMULATOR_HOST를 함께 쓸 수 없다.");
  process.exit(2);
}
const days = Number(opt("--days") ?? 30);
if (!Number.isFinite(days) || days < 1 || days > 365) {
  console.error("--days는 1 ~ 365");
  process.exit(2);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const fnRequire = createRequire(path.join(here, "../functions/package.json"));
const { initializeApp, getApps } = fnRequire("firebase-admin/app");
const { getFirestore, Timestamp } = fnRequire("firebase-admin/firestore");
if (getApps().length === 0) initializeApp({ projectId: live ?? process.env.GCLOUD_PROJECT ?? "demo-test" });
const db = getFirestore();

const nowMs = Date.now();
const since = Timestamp.fromMillis(nowMs - days * 86_400_000);
// 필요한 필드만 select — 본문 · 대화는 읽지 않는다.
const [sSnap, rSnap] = await Promise.all([
  db.collection("sessions").where("createdAt", ">=", since).select("status", "createdAt").get(),
  db.collection("reports").where("createdAt", ">=", since).select("sessionId", "uid", "createdAt").get(),
]);
const result = computeBaseline(
  sSnap.docs.map((d) => ({ sessionId: d.id, status: d.get("status"), createdAtMs: d.get("createdAt").toMillis() })),
  rSnap.docs.map((d) => ({ sessionId: d.get("sessionId") ?? d.id, uid: d.get("uid"), createdAtMs: d.get("createdAt").toMillis() })),
  { nowMs, windowDays: days },
);
const text = JSON.stringify(result, null, 2);
console.log(text);
const out = opt("--out");
if (out) writeFileSync(out, text);
