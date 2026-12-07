#!/usr/bin/env node
// 2026-12-07 계정 · 기록 삭제 콜러블(deleteMyAccount · 점검표 U6 · 판정표 AD) 에뮬레이터 스모크.
// ⛔ 측정 전용 — 에뮬레이터(auth + firestore + functions + storage · 프로젝트 demo-test · 127.0.0.1)에만 쓴다. 실 키 0 · 과금 0.
// 사전: npm --prefix functions run build → (다른 셸) firebase emulators:start --only auth,firestore,functions,storage --project demo-test
// 사용법: node scripts/emulator-delete-account-smoke.mjs [--out <file>]
// 포트가 기본과 다르면 AUTH_PORT · FIRESTORE_PORT · FN_PORT · STORAGE_PORT.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = "demo-test";
const AUTH = `127.0.0.1:${process.env.AUTH_PORT ?? "9099"}`;
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIRESTORE_EMULATOR_HOST ??= `127.0.0.1:${process.env.FIRESTORE_PORT ?? "8080"}`;
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= AUTH;
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= `127.0.0.1:${process.env.STORAGE_PORT ?? "9199"}`;
const FN = `http://127.0.0.1:${process.env.FN_PORT ?? "5001"}/${PROJECT}/us-central1`;
const here = path.dirname(fileURLToPath(import.meta.url));
const fnRequire = createRequire(path.join(here, "../functions/package.json"));
const { initializeApp, getApps } = fnRequire("firebase-admin/app");
const { getFirestore } = fnRequire("firebase-admin/firestore");
const { getAuth } = fnRequire("firebase-admin/auth");
const { getStorage } = fnRequire("firebase-admin/storage");
if (getApps().length === 0) initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` });

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outFile = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : "emulator-delete-account-result.json";
const db = getFirestore();
const bucket = getStorage().bucket();
const tag = `del-${Date.now()}`;
const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

async function signUp(body) {
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, returnSecureToken: true }),
  });
  const j = await res.json();
  return { uid: j.localId, token: j.idToken };
}
async function call(token, data) {
  const res = await fetch(`${FN}/deleteMyAccount`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ data }),
  });
  const j = await res.json().catch(() => ({}));
  return j.error ? { ok: false, status: j.error.status } : { ok: true, result: j.result };
}
const exists = async (ref) => (await ref.get()).exists;
const countWhere = async (col, uid, f = "uid") => (await db.collection(col).where(f, "==", uid).get()).size;

async function seed(uid, label) {
  await db.collection("users").doc(uid).set({ label });
  await db.collection("users").doc(uid).collection("usage").doc("u1").set({ n: 1 });
  await db.collection("users").doc(uid).collection("voices").doc(`${label}-v1`).set({ createdAt: Date.now(), status: "ready" });
  for (const n of [1, 2]) {
    await db.collection("sessions").doc(`${label}-s${n}`).set({ uid, status: "ended", scenarioId: "card-company-impersonation" });
    await db.collection("sessions").doc(`${label}-s${n}`).collection("turns").doc("t1").set({ text: "x" });
  }
  await db.collection("reports").doc(`${label}-r1`).set({ uid });
  await db.collection("reports").doc(`${label}-r1`).collection("answers").doc("a1").set({ text: "x" });
  await db.collection("challenges").doc(`${label}-c1`).set({ creatorUid: uid, status: "pending" });
  await db.collection("deletionLogs").doc(`${label}-l1`).set({ uid });
  await bucket.file(`users/${uid}/rec/${label}.wav`).save(Buffer.from("fake"));
}
async function snapshot(uid, label) {
  return {
    user: await exists(db.collection("users").doc(uid)),
    userSub: (await db.collection("users").doc(uid).collection("voices").get()).size,
    sessions: await countWhere("sessions", uid),
    sessionTurns: (await db.collection("sessions").doc(`${label}-s1`).collection("turns").get()).size,
    reports: await countWhere("reports", uid),
    reportAnswers: (await db.collection("reports").doc(`${label}-r1`).collection("answers").get()).size,
    challenges: await countWhere("challenges", uid, "creatorUid"),
    logs: await countWhere("deletionLogs", uid),
    files: (await bucket.getFiles({ prefix: `users/${uid}/` }))[0].length,
    auth: await getAuth().getUser(uid).then(() => true, () => false),
  };
}

const A = await signUp({ email: `${tag}-a@example.com`, password: "smokepass1" });
const B = await signUp({ email: `${tag}-b@example.com`, password: "smokepass1" });
const anon = await signUp({});
await seed(A.uid, `${tag}-A`);
await seed(B.uid, `${tag}-B`);
const bBefore = JSON.stringify(await snapshot(B.uid, `${tag}-B`));

// 거부 행
const r1 = await call(A.token, { scope: "account" });
check("confirm 없음 → failed-precondition", !r1.ok && r1.status === "FAILED_PRECONDITION", r1.status);
const r2 = await call(A.token, { scope: "account", confirm: "true" });
check("confirm 문자열 → 거부", !r2.ok, r2.status);
const r3 = await call(anon.token, { scope: "account", confirm: true });
check("익명 → 거부", !r3.ok, r3.status);
const r4 = await call(undefined, { scope: "account", confirm: true });
check("로그인 없음 → UNAUTHENTICATED", !r4.ok && r4.status === "UNAUTHENTICATED", r4.status);
const r5 = await call(A.token, { scope: "bogus", confirm: true });
check("scope 잘못 → INVALID_ARGUMENT", !r5.ok && r5.status === "INVALID_ARGUMENT", r5.status);
const r6 = await call(A.token, { scope: "account", confirm: true, uid: B.uid });
// uid 필드는 무시된다 — 지워지는 것은 호출자(A)뿐이어야 한다(아래 B 무변경으로 확인).
check("남의 uid 필드를 실어도 호출자 본인 데이터만 처리", r6.ok && r6.result.ok === true, JSON.stringify(r6.result?.counts));

const aAfter = await snapshot(A.uid, `${tag}-A`);
check(
  "A 전부 삭제(users·하위·세션·턴·리포트·답변·챌린지·로그·Storage·Auth)",
  !aAfter.user && aAfter.userSub === 0 && aAfter.sessions === 0 && aAfter.sessionTurns === 0 && aAfter.reports === 0 &&
    aAfter.reportAnswers === 0 && aAfter.challenges === 0 && aAfter.logs === 0 && aAfter.files === 0 && !aAfter.auth,
  JSON.stringify(aAfter),
);
check("A 응답 accountDeleted · counts(세션 2 · 리포트 1 · 챌린지 1 · 목소리 1)", r6.result?.accountDeleted === true &&
  r6.result.counts.sessions === 2 && r6.result.counts.reports === 1 && r6.result.counts.challenges === 1 && r6.result.counts.voiceProfiles === 1,
  JSON.stringify(r6.result));
check("B(다른 사용자) 무변경", JSON.stringify(await snapshot(B.uid, `${tag}-B`)) === bBefore, bBefore);

// records 범위: B는 훈련 기록만 지우고 계정은 남는다
const r7 = await call(B.token, { scope: "records", confirm: true });
const bRec = await snapshot(B.uid, `${tag}-B`);
check("B records 범위 = 기록 삭제 · users · Auth 유지", r7.ok && bRec.sessions === 0 && bRec.reports === 0 && bRec.files === 0 && bRec.user && bRec.auth, JSON.stringify(bRec));

// 정리
await db.recursiveDelete(db.collection("users").doc(B.uid));
await getAuth().deleteUser(B.uid).catch(() => {});
await getAuth().deleteUser(anon.uid).catch(() => {});
const pass = results.filter((r) => r.pass).length;
console.log(`\n${pass}/${results.length} PASS`);
writeFileSync(outFile, JSON.stringify(results, null, 2));
process.exit(pass === results.length ? 0 : 1);
