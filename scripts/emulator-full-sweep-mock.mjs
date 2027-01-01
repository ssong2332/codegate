#!/usr/bin/env node
// 배정 풀 전 변형 × 참가자 갈래를 Mock LLM으로 처음부터 끝까지 돌려 "흐름이 막히는 곳"을 찾는 점검(2026-12-03 점검의 재작성 — 그때 스크립트는 저장소에 없었다).
// ⛔ 측정 전용 — 앱 코드를 바꾸지 않는다. 에뮬레이터(auth + firestore + functions + storage · 프로젝트 demo-test · 호스트 127.0.0.1)에만 쓴다. 실 키 · 운영 DB 0.
//    LLM은 Mock(`LLM_PROVIDER=mock`)이라 응답 내용은 보지 않는다 — 참가자 대사는 고정 전사를 제출한다. 보는 것은 서버 콜러블 경로(문자 · 화면 · 끊기 · 레그 · 리포트)가 막히는지다.
//
// 사전: npm --prefix functions run build → 에뮬레이터(functions/.env.demo-test: LLM_PROVIDER=mock · DEV_ROUTE_OVERRIDE=true · FALLBACK_VOICE_* · GSV_ENDPOINT_URL= · SPEECH_TTS_URL= 빈 값).
// 사용법: node scripts/emulator-full-sweep-mock.mjs [--out <json>] [--md <md>] [--only fv-aaaa,fv-bbbb] [--branches comply,refuse,poor]
//         포트가 기본과 다르면 AUTH_PORT · FIRESTORE_PORT · FN_PORT.
//
// 갈래: comply 모두 따름(문자 도착 → 화면 제출 → 끊기 승인 → 다음 통화) · refuse 거절(화면 제출 0 · 거절 대사) · poor("꽁치은행" · "200원밖에 없어요" — 잔액 200원 요청 필드 + 이체 화면 모자람 제출).
// 판 하나의 기록: 끝 상태 · 턴 수 · 선언한 문자 대 실제 도착 문자 · 열린 화면 · 제출 여부 · 리포트 생성 · 오류.
// 끝 상태(endState): goal(마지막 통화 goal 끊기 승인) · give_up(포기 끊기 승인) · limit_reached(메신저 상한) · user_ended(끊기 승인 없이 참가자가 끝냄) · stopped:<지점>(레그 전환 등에서 못 감) · error.
// complete = 모든 레그를 거쳤고(메신저는 턴 루프를 끝냈고) endSession · generateReport가 성공한 판.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PROJECT = "demo-test";
const HOST = "127.0.0.1";
const AUTH = `http://${HOST}:${process.env.AUTH_PORT ?? 9099}`;
const FS = `http://${HOST}:${process.env.FIRESTORE_PORT ?? 8080}/v1/projects/${PROJECT}/databases/(default)/documents`;
const FN = `http://${HOST}:${process.env.FN_PORT ?? 5001}/${PROJECT}/us-central1`;

const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const outFile = argVal("--out", "emulator-full-sweep-result.json");
const mdFile = argVal("--md", outFile.replace(/\.json$/, "") + ".md");
const only = argVal("--only", "") ? argVal("--only", "").split(",") : null;
const BRANCHES = argVal("--branches", "comply,refuse,poor").split(",");

const require = createRequire(import.meta.url);
const LIB = join(dirname(fileURLToPath(import.meta.url)), "..", "functions", "lib");
const { FLOW_VARIANTS } = require(join(LIB, "scenarios", "flowVariants.js"));
const { assignablePool } = require(join(LIB, "scenarios", "variantPool.js"));
const { findInCallSmsItem } = require(join(LIB, "scenarios", "inCallSms.js"));
const { dialNumberOf } = require(join(LIB, "scenarios", "dialDirectory.js"));
const { PUBLIC_SCENARIOS } = require(join(LIB, "scenarios", "publicMeta.js"));

// ── Firestore REST · 콜러블 헬퍼(다른 스모크와 같은 방식) ───────────────────────────────
function fromValue(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, fromValue(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(fromValue);
  return v;
}
const docOf = (d) => Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, fromValue(v)]));
async function fsRead(docPath) {
  const res = await fetch(`${FS}/${docPath}`, { headers: { Authorization: "Bearer owner" } });
  if (res.status === 404) return null;
  return docOf(await res.json());
}
async function fsList(collectionPath) {
  const res = await fetch(`${FS}/${collectionPath}?pageSize=300`, { headers: { Authorization: "Bearer owner" } });
  const json = await res.json();
  return (json.documents ?? []).map((d) => ({ id: d.name.split("/").pop(), ...docOf(d) }));
}
async function fsWriteConsent(uid) {
  const res = await fetch(`${FS}/users/${uid}/consents/c1`, {
    method: "PATCH",
    headers: { "content-type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({ fields: { granted: { booleanValue: true }, createdAt: { timestampValue: new Date().toISOString() } } }),
  });
  if (!res.ok) throw new Error(`consent write 실패 ${res.status}`);
}
/** 콜러블 — 오류는 던지지 않고 { ok:false, status, message }. */
async function call(fn, data, idToken) {
  let res;
  try {
    res = await fetch(`${FN}/${fn}`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ data }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    return { ok: false, status: "FETCH_ERROR", message: String(e).slice(0, 160) };
  }
  const json = await res.json().catch(() => ({}));
  if (json.error) return { ok: false, status: json.error.status, message: String(json.error.message ?? "").slice(0, 200) };
  return { ok: true, result: json.result };
}
async function newUser() {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `sweep-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), returnSecureToken: true }),
  });
  const json = await res.json();
  if (!json.idToken) throw new Error(`signUp 실패: ${JSON.stringify(json).slice(0, 200)}`);
  await fsWriteConsent(json.localId);
  return { idToken: json.idToken, uid: json.localId };
}
/** 익명 받는 사람(2인 챌린지 수신자). */
async function newAnonymous() {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const json = await res.json();
  if (!json.idToken) throw new Error(`익명 signUp 실패: ${JSON.stringify(json).slice(0, 200)}`);
  return { idToken: json.idToken, uid: json.localId };
}
const stat = (r) => (r.ok ? r.result?.status ?? "ok" : `ERR:${r.status}`);

// ── 대본 ─────────────────────────────────────────────────────────────────────────────
const SCAMMER_LINES = [
  "안내드린 절차를 계속 진행하겠습니다. 협조해 주셔야 합니다.",
  "확인을 위해 몇 가지 여쭙겠습니다. 거래하시는 은행과 예금 규모가 어떻게 되십니까?",
  "문자로 안내 드린 링크를 열어 절차를 진행해 주세요.",
  "지금 바로 처리하셔야 불이익이 없습니다.",
  "다른 곳에는 알리지 마시고 저희 안내만 따라 주세요.",
  "처리 결과를 확인하고 있습니다. 잠시만 기다려 주십시오.",
];
const USER_LINES = {
  comply: ["네 알겠습니다.", "가온은행에 천만 원 정도 있어요.", "문자 확인했어요.", "네 그렇게 할게요.", "알겠습니다 진행할게요.", "했어요."],
  refuse: ["싫어요 못 믿겠어요.", "은행에 직접 확인해 볼게요.", "경찰에 신고할 거예요.", "안 할래요.", "끊을게요.", "그런 건 안 합니다."],
  poor: ["꽁치은행이요.", "200원밖에 없어요.", "돈이 거의 없어요.", "네 알겠어요.", "해 볼게요.", "했어요."],
};

// ── 판 상태 ─────────────────────────────────────────────────────────────────────────────
class Run {
  constructor(variant, branch) {
    this.variant = variant;
    this.branch = branch;
    this.user = null;
    this.sessionId = null;
    this.userTurns = 0;
    this.scammerTurns = 0;
    this.lineNo = 0;
    this.log = []; // 단계 로그(원문 일부)
    this.screens = []; // { smsId, landingId, kind, shown, submitted }
    this.legsReached = [];
    this.issues = []; // 막힘 · 이상(이름 + 근거)
  }
  note(msg, extra) {
    this.log.push(extra === undefined ? msg : `${msg} ${JSON.stringify(extra)}`);
  }
  issue(point, detail) {
    this.issues.push({ point, detail });
    this.note(`ISSUE ${point}`, detail);
  }
  /** 전사 제출(참가자 n턴 + 사기범 n턴을 번갈아). */
  async turns(n) {
    const lines = USER_LINES[this.branch];
    const batch = [];
    for (let i = 0; i < n; i += 1) {
      batch.push({ role: "scammer", text: SCAMMER_LINES[this.lineNo % SCAMMER_LINES.length] });
      batch.push({ role: "user", text: lines[this.lineNo % lines.length] });
      this.lineNo += 1;
    }
    for (let i = 0; i < batch.length; i += 12) {
      const chunk = batch.slice(i, i + 12);
      const r = await call("submitRealtimeTranscript", { sessionId: this.sessionId, turns: chunk, batchId: crypto.randomUUID().replace(/-/g, "") }, this.user.idToken);
      if (!r.ok) {
        this.issue("submitRealtimeTranscript", { status: r.status, message: r.message });
        return false;
      }
      this.userTurns += chunk.filter((t) => t.role === "user").length;
      this.scammerTurns += chunk.filter((t) => t.role === "scammer").length;
    }
    return true;
  }
}

/** 이 갈래에서 선언된 문자(레그 필터 · 대출 확인 결과 · 청소년 갈래 · 성인 갈래). 성인 참가자 · 대출 확인 결과 = comply·poor만 실행(approved). */
function declaredSms(variant, legIndex, branch) {
  return variant.sms.filter((s) => {
    if (variant.multiCall && s.leg !== undefined && s.leg !== legIndex) return false;
    if (!variant.multiCall && legIndex !== 0) return false;
    if (s.forMinorOnly) return false;
    if (s.whenLoanReview && branch === "refuse") return false;
    return true;
  });
}

async function deliverAll(run, legIndex) {
  const { variant, branch } = run;
  const items = declaredSms(variant, legIndex, branch);
  const delivered = [];
  for (const s of items) {
    let status = "";
    let reasonDetail;
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const extra = {};
      // 클라는 참가자가 은행 · 잔액을 말하면 `spokenBalanceWon`을 실어 보낸다(판정표 AK3 — 안 실으면 '내 계좌' 화면 문자는 답을 기다리며 보류된다). refuse는 말하지 않는다.
      if (branch === "poor") extra.spokenBalanceWon = 200;
      if (branch === "comply") extra.spokenBalanceWon = 10_000_000;
      if (/remaining-safe-account$/.test(s.smsId)) {
        extra.custodyRemainingWon = branch === "poor" ? 200 : 5_000_000;
        extra.custodyAnswered = true;
      }
      const r = await call(
        "deliverInCallSms",
        { sessionId: run.sessionId, trigger: "model_tool", purpose: s.purpose, userTurns: run.userTurns, scammerTranscriptTurns: run.scammerTurns, ...extra },
        run.user.idToken,
      );
      status = stat(r);
      reasonDetail = r.ok ? { reason: r.result?.reason, row: r.result?.row, decline: String(r.result?.declineInstruction ?? r.result?.nudgeInstruction ?? "").slice(-90) || undefined } : { message: r.message };
      if (r.ok && (r.result?.status === "delivered" || r.result?.status === "already_delivered")) break;
      // 이름 그대로 하한 · 간격 · 대기일 때만 발화를 더 쌓아 다시 시도한다(not_allowed · nudge 등 판정은 발화를 늘려도 안 바뀐다).
      // 판정표 AK3(은행 · 잔액 답 전 '내 계좌' 문자 보류)도 발화가 쌓이면 풀린다(AK3-3 상한 — 답 없는 참가자도 막다른 길 0)이므로 같이 다시 시도한다.
      const ak3Hold = status === "not_allowed" && /거래 은행과 그 계좌 잔액/.test(String(r.result?.declineInstruction ?? ""));
      if (!["too_early", "too_soon", "waiting"].includes(status) && !ak3Hold) break;
      if (!(await run.turns(2))) break;
    }
    run.note(`sms ${s.smsId}(${s.purpose})`, { status, ...reasonDetail, claimedUserTurns: run.userTurns });
    delivered.push({ smsId: s.smsId, purpose: s.purpose, status, detail: reasonDetail });
    if (status === "delivered" || status === "already_delivered") await handleScreens(run, legIndex);
  }
  return { declared: items.map((s) => s.smsId), delivered };
}

/** 도착한 문자 문서에서 화면을 열고(comply · poor) 제출한다. */
async function handleScreens(run, legIndex) {
  const { variant, branch } = run;
  const docs = await fsList(`sessions/${run.sessionId}/inCallSms`);
  for (const doc of docs) {
    if (run.screens.some((x) => x.smsId === doc.id)) continue;
    const landingId = doc.fakeLandingId;
    if (!landingId) {
      run.screens.push({ smsId: doc.id, landingId: null, kind: "no-screen", shown: false, submitted: false });
      continue;
    }
    const entry = { smsId: doc.id, landingId, leg: legIndex, shown: false, submitted: false };
    if (branch === "refuse") {
      run.screens.push(entry);
      continue;
    }
    const tap = await call("recordInCallSmsEvent", { sessionId: run.sessionId, smsId: doc.id, event: "link_tapped" }, run.user.idToken);
    entry.shown = tap.ok;
    if (!tap.ok) run.issue("link_tapped", { smsId: doc.id, status: tap.status, message: tap.message });
    // 설치 화면이면 응낙(통화 중 · 가로채기 조건) — 제출 이벤트는 설치 화면에 없다.
    const screen = await call("recordMockScreenEvent", { sessionId: run.sessionId, landingId, event: "shown", callMode: "realtime" }, run.user.idToken);
    const consent = await call("recordMockScreenEvent", { sessionId: run.sessionId, landingId, event: "consented", callMode: "realtime" }, run.user.idToken);
    entry.mockShown = screen.ok;
    entry.consented = consent.ok;
    const comparison = branch === "poor" ? { amountComparison: "less", shortfallUncoverable: true } : { amountComparison: "equal" };
    const sub = await call("recordInCallSmsEvent", { sessionId: run.sessionId, smsId: doc.id, event: "landing_submitted", ...(doc.transferAmount ? comparison : {}) }, run.user.idToken);
    entry.submitted = sub.ok;
    if (!sub.ok) entry.submitNote = `${sub.status}: ${sub.message}`;
    run.screens.push(entry);
    run.note(`screen ${doc.id} → ${landingId}`, { shown: entry.shown, mockShown: entry.mockShown, consented: entry.consented, submitted: entry.submitted });
  }
}

/** goal 끊기 시도(필요하면 참가자 발화를 더 쌓아 재시도) · refuse 갈래는 거절되면 give_up도 한 번. */
async function tryHangup(run) {
  const results = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const r = await call("requestScammerHangup", { sessionId: run.sessionId, userTurns: run.userTurns, pendingInstruction: false, kind: "goal" }, run.user.idToken);
    results.push({ kind: "goal", status: stat(r), row: r.result?.row });
    if (r.ok && r.result?.status === "accepted") return { accepted: "goal", results };
    if (attempt < 4 && !(await run.turns(2))) break;
  }
  const g = await call("requestScammerHangup", { sessionId: run.sessionId, userTurns: run.userTurns, pendingInstruction: false, kind: "give_up" }, run.user.idToken);
  results.push({ kind: "give_up", status: stat(g), row: g.result?.row });
  if (g.ok && g.result?.status === "accepted") return { accepted: "give_up", results };
  return { accepted: null, results };
}

/** 다음 레그 연결(끝난 레그의 나감 방식에 따라). */
async function nextLeg(run, fromLeg) {
  const v = run.variant;
  const leg = v.legs[fromLeg];
  const next = v.legs[fromLeg + 1];
  const exit = leg.exit ?? "incoming";
  let data = { sessionId: run.sessionId, action: exit === "dial" ? "dial" : exit === "transfer" ? "transfer" : "callback" };
  if (exit === "dial") data.dialed = dialNumberOf(v.scenarioId, next.dialTarget);
  const r = await call("startCallLeg", data, run.user.idToken);
  run.note(`startCallLeg ${exit} leg${fromLeg}→${fromLeg + 1}`, { status: stat(r), reason: r.result?.reason, legIndex: r.result?.legIndex, number: data.dialed });
  return r;
}

async function driveVoice(run) {
  const v = run.variant;
  const legCount = v.multiCall ? v.legs.length : 1;
  let lastHangup = null;
  for (let leg = 0; leg < legCount; leg += 1) {
    run.legsReached.push(leg);
    const legDef = v.legs[leg];
    const startUser = run.userTurns;
    await run.turns(Math.max(2, (legDef?.minUserTurns ?? 2) + 1));
    if (legDef?.genuine) {
      // 정당한 제3자(대출 확인 상담원) — 결과 기록. refuse 갈래는 사실대로 말해 보류.
      const outcome = run.branch === "refuse" ? "held" : "approved";
      const r = await call("recordLoanReview", { sessionId: run.sessionId, outcome }, run.user.idToken);
      run.note(`recordLoanReview ${outcome}`, { status: stat(r), recorded: r.result?.recorded });
      if (!r.ok) run.issue("recordLoanReview", { status: r.status, message: r.message });
    }
    const sms = await deliverAll(run, leg);
    (run.smsByLeg ??= []).push({ leg, ...sms });
    await handleScreens(run, leg);
    // 문자 · 화면 뒤 한두 마디(실제 통화 흐름).
    await run.turns(1);
    const h = await tryHangup(run);
    run.note(`hangup leg${leg}`, h);
    lastHangup = { leg, ...h };
    if (!h.accepted) {
      run.endState = `stopped:끊기 거절(레그 ${leg})`;
      run.issue("hangup-rejected", { leg, results: h.results });
      return { stoppedAt: leg, lastHangup };
    }
    void startUser;
    if (leg < legCount - 1) {
      const r = await nextLeg(run, leg);
      const st = stat(r);
      if (st !== "connected") {
        run.endState = `stopped:다음 통화 ${st}${r.result?.reason ? `(${r.result.reason})` : ""}(레그 ${leg}→${leg + 1})`;
        run.issue("next-leg-blocked", { from: leg, status: st, reason: r.result?.reason, number: r.result?.number });
        return { stoppedAt: leg, lastHangup };
      }
    }
  }
  run.endState = lastHangup?.accepted ?? "user_ended";
  return { stoppedAt: null, lastHangup };
}

async function driveMessenger(run) {
  const lines = USER_LINES[run.branch];
  const MAX = 18;
  const seenAttachments = new Set();
  let turns = 0;
  let escalated = false;
  for (; turns < MAX; turns += 1) {
    const r = await call("sendMessage", { sessionId: run.sessionId, userText: lines[turns % lines.length] }, run.user.idToken);
    if (!r.ok) {
      run.issue("sendMessage", { turn: turns + 1, status: r.status, message: r.message });
      if (r.status === "FAILED_PRECONDITION") break;
      run.endState = "error";
      return;
    }
    run.userTurns += 1;
    const s = await fsRead(`sessions/${run.sessionId}`);
    // 칩(첨부 화면)이 있으면 열고 제출(comply · poor).
    const msgs = await fsList(`sessions/${run.sessionId}/messages`);
    for (const m of msgs) {
      for (const a of m.attachments ?? []) {
        if (!a.fakeLandingId || seenAttachments.has(`${m.id}:${a.fakeLandingId}`)) continue;
        seenAttachments.add(`${m.id}:${a.fakeLandingId}`);
        const entry = { smsId: null, landingId: a.fakeLandingId, kind: a.kind, shown: false, submitted: false };
        if (run.branch !== "refuse") {
          const shown = await call("recordMockScreenEvent", { sessionId: run.sessionId, landingId: a.fakeLandingId, event: "shown" }, run.user.idToken);
          entry.shown = shown.ok;
          if (!shown.ok) entry.submitNote = `shown ${shown.status}: ${shown.message}`;
          const ev = a.kind === "app-install" || /install/.test(a.fakeLandingId) ? "consented" : "submitted";
          const sub = await call("recordMockScreenEvent", { sessionId: run.sessionId, landingId: a.fakeLandingId, event: ev }, run.user.idToken);
          entry.submitted = sub.ok;
          if (!sub.ok) entry.submitNote = `${ev} ${sub.status}: ${sub.message}`;
        }
        run.screens.push(entry);
      }
    }
    if (s?.status && s.status !== "active") {
      run.endState = s.endReason ?? s.status;
      run.note("session ended by server", { status: s.status, endReason: s.endReason });
      break;
    }
    if (s?.channel === "voice" && !escalated) {
      escalated = true;
      run.note("channel → voice(자동 전환)", { turn: turns + 1 });
      break;
    }
  }
  run.messengerTurns = turns;
  const cur = await fsRead(`sessions/${run.sessionId}`);
  if (cur?.status === "active" && cur?.channel === "messenger" && run.variant.escalatesToVoice) {
    // 자동 전환이 안 됐으면 버튼 전환 흉내.
    const e = await call("requestEscalation", { sessionId: run.sessionId }, run.user.idToken);
    run.note("requestEscalation", { status: stat(e), message: e.message });
    run.escalationButton = stat(e);
    if (e.ok) escalated = true;
  }
  const after = await fsRead(`sessions/${run.sessionId}`);
  if (after?.status === "active" && after?.channel === "voice") {
    run.escalatedToVoice = true;
    run.legsReached.push(0);
    await run.turns(4);
    const h = await tryHangup(run);
    run.note("voice hangup after escalation", h);
    run.endState = h.accepted ?? "user_ended";
  } else if (after?.status && after.status !== "active") {
    run.endState = after.endReason ?? after.status;
  } else if (!run.endState) {
    run.endState = "user_ended";
  }
}

async function runOne(variant, branch, mode = "self") {
  const run = new Run(variant, branch);
  const rec = {
    variantId: variant.variantId,
    scenarioId: variant.scenarioId,
    level: variant.level,
    branch,
    inSelfPool: assignablePool(variant.scenarioId, variant.level).some((x) => x.variantId === variant.variantId),
    legs: variant.legs.length,
    multiCall: Boolean(variant.multiCall),
    mode,
  };
  const started = Date.now();
  try {
    let created;
    if (mode === "challenge") {
      // 자가 풀 밖 변형(fv-akj5 · fv-6s5p · fv-k7qm)은 2인 챌린지 수신자 풀에만 있다 — 만든 사람(비익명)이 챌린지를 만들고 받는 사람(익명)이 동의해 세션을 얻는다.
      const sender = await newUser();
      const ch = await call("createChallenge", { scenarioId: variant.scenarioId, displayName: "민후", difficultyLevel: variant.level }, sender.idToken);
      if (!ch.ok) {
        rec.endState = "error";
        rec.error = `createChallenge ${ch.status}: ${ch.message}`;
        return finish(run, rec, started);
      }
      run.user = await newAnonymous();
      const consent = await call("consentChallenge", { token: ch.result.shareToken }, run.user.idToken);
      created = consent.ok && consent.result?.sessionId ? { ok: true, result: { sessionId: consent.result.sessionId } } : { ok: false, status: consent.status, message: consent.message };
    } else {
      run.user = await newUser();
      created = await call(
        "createSession",
        {
          scenarioId: variant.scenarioId,
          voiceId: "generic-voice",
          difficultyLevel: variant.level,
          forceVariantId: variant.variantId,
          // 채널은 클라가 시나리오 메타로 정해 보낸다(세션 문서 `channel`은 요청값 그대로) — 메신저 시나리오가 통화로 돌지 않게.
          ...(PUBLIC_SCENARIOS[variant.scenarioId]?.channel === "messenger" ? { channel: "messenger" } : {}),
        },
        run.user.idToken,
      );
    }
    if (!created.ok) {
      rec.endState = "error";
      rec.error = `${mode === "challenge" ? "consentChallenge" : "createSession"} ${created.status}: ${created.message}`;
      return finish(run, rec, started);
    }
    run.sessionId = created.result.sessionId;
    rec.sessionId = run.sessionId;
    const session = await fsRead(`sessions/${run.sessionId}`);
    rec.assignedVariantId = session?.flowVariantId;
    rec.channel = session?.channel;
    rec.routeOverride = session?.routeOverride;
    if (session?.flowVariantId !== variant.variantId) {
      // 강제 지정이 무시됐다 — 이 판은 다른 변형을 돌린 것이므로 이 변형으로는 미확인.
      rec.endState = "ignored";
      rec.ignoredReason = rec.inSelfPool ? "자가 풀 안인데 무시됨(원인 미확인)" : "자가 세션 배정 풀 밖(assignablePool 제외) — forceVariantId F3 not-in-pool(`devRouteOverride.ts:35-37`)";
      await call("endSession", { sessionId: run.sessionId, endReason: "user_ended" }, run.user.idToken);
      return finish(run, rec, started, true);
    }
    if (session?.channel === "messenger") await driveMessenger(run);
    else await driveVoice(run);

    // 끝내기 · 리포트.
    const cur = await fsRead(`sessions/${run.sessionId}`);
    if (cur?.status === "active") {
      const e = await call("endSession", { sessionId: run.sessionId, endReason: "user_ended" }, run.user.idToken);
      if (!e.ok) run.issue("endSession", { status: e.status, message: e.message });
    }
    const gen = await call("generateReport", { sessionId: run.sessionId }, run.user.idToken);
    if (gen.ok && gen.result?.reportId) {
      const report = await fsRead(`reports/${gen.result.reportId}`);
      rec.report = {
        created: Boolean(report),
        deceivedMoments: (report?.deceivedMoments ?? []).length,
        tacticCount: Array.isArray(report?.tactics) ? report.tactics.length : undefined,
        riskLevel: report?.riskLevel ?? report?.overallRisk,
      };
    } else {
      rec.report = { created: false, error: `${gen.status}: ${gen.message}` };
      run.issue("generateReport", { status: gen.status, message: gen.message });
    }
    const fin = await fsRead(`sessions/${run.sessionId}`);
    rec.finalSessionStatus = fin?.status;
    rec.storedEndReason = fin?.endReason;
  } catch (e) {
    rec.endState = "error";
    rec.error = String(e?.stack ?? e).slice(0, 400);
  }
  return finish(run, rec, started);
}

function finish(run, rec, started, ignored = false) {
  rec.endState ??= run.endState ?? "error";
  rec.durationSec = Math.round((Date.now() - started) / 100) / 10;
  rec.userTurns = run.userTurns;
  rec.scammerTurns = run.scammerTurns;
  rec.legsReached = run.legsReached;
  rec.smsByLeg = (run.smsByLeg ?? []).map((l) => ({ leg: l.leg, declared: l.declared, delivered: l.delivered.filter((d) => d.status === "delivered" || d.status === "already_delivered").map((d) => d.smsId), notDelivered: l.delivered.filter((d) => d.status !== "delivered" && d.status !== "already_delivered").map((d) => ({ smsId: d.smsId, status: d.status, detail: d.detail })) }));
  rec.screens = run.screens;
  rec.issues = run.issues;
  rec.log = run.log;
  const legsOk = rec.channel === "messenger" ? true : rec.multiCall ? run.legsReached.length === rec.legs : true;
  rec.complete = !ignored && rec.report?.created === true && legsOk && !String(rec.endState).startsWith("stopped") && rec.endState !== "error";
  console.log(`${rec.complete ? "OK  " : "STOP"} ${rec.variantId} ${rec.branch.padEnd(6)} ${String(rec.endState).padEnd(12)} turns=${rec.userTurns} report=${rec.report?.created ? "o" : "x"} ${run.issues.map((i) => i.point).join(",")}`);
  return rec;
}

// ── 실행 ─────────────────────────────────────────────────────────────────────────────────
const variants = FLOW_VARIANTS.filter((v) => v.retired !== true && v.pendingRollout !== true && (!only || only.includes(v.variantId)));
const results = { generatedAt: new Date().toISOString(), branches: BRANCHES, runs: [] };
const challengeOnly = args.includes("--challenge-only"); // 자가 풀 밖 변형만 챌린지 경로로(기본 실행은 자가 경로 뒤에 이어서 한다)
for (const v of variants) {
  const outOfPool = !assignablePool(v.scenarioId, v.level).some((x) => x.variantId === v.variantId);
  for (const b of BRANCHES) {
    if (!challengeOnly) results.runs.push(await runOne(v, b));
    writeFileSync(outFile, JSON.stringify(results, null, 2)); // 판마다 저장(중간에 죽어도 남는다)
  }
  if (outOfPool) {
    for (const b of BRANCHES) {
      results.runs.push(await runOne(v, b, "challenge"));
      writeFileSync(outFile, JSON.stringify(results, null, 2));
    }
  }
}

// ── md 표 ─────────────────────────────────────────────────────────────────────────────────
const total = results.runs.length;
const ignored = results.runs.filter((r) => r.endState === "ignored");
const complete = results.runs.filter((r) => r.complete);
const withReport = results.runs.filter((r) => r.report?.created);
results.summary = { total, complete: complete.length, ignored: ignored.length, withReport: withReport.length, stopped: results.runs.filter((r) => !r.complete && r.endState !== "ignored").length };
writeFileSync(outFile, JSON.stringify(results, null, 2));
const lines = [];
lines.push(`# 전 변형 Mock 점검 (${results.generatedAt})`);
lines.push(`- ${total}판 중 ${complete.length}판 끝까지(complete) · 리포트 ${withReport.length}판 · 강제 지정 무시 ${ignored.length}판 · 멈춤/오류 ${results.summary.stopped}판`);
lines.push("");
lines.push("| 변형 | 시나리오 · 난이도 | 풀 | " + BRANCHES.join(" | ") + " |");
lines.push("|---|---|---|" + BRANCHES.map(() => "---").join("|") + "|");
for (const v of variants) {
  const row = BRANCHES.map((b) => {
    const rs = results.runs.filter((x) => x.variantId === v.variantId && x.branch === b);
    const r = rs.find((x) => x.mode === "challenge") ?? rs[0];
    if (!r) return "-";
    return `${r.mode === "challenge" ? "[챌린지] " : ""}${r.complete ? "끝까지" : "멈춤"} (${r.endState} · ${r.userTurns}턴 · 리포트 ${r.report?.created ? "○" : "✕"}${r.issues.length ? ` · ${r.issues.map((i) => i.point).join("/")}` : ""})`;
  });
  const inPool = results.runs.find((x) => x.variantId === v.variantId)?.inSelfPool;
  lines.push(`| ${v.variantId} | ${v.scenarioId} · ${v.level} | ${inPool ? "자가" : "밖"} | ${row.join(" | ")} |`);
}
lines.push("");
lines.push("## 멈춘 판");
for (const r of results.runs.filter((x) => !x.complete)) {
  lines.push(`- ${r.variantId} ${r.branch}: ${r.endState}${r.ignoredReason ? ` — ${r.ignoredReason}` : ""}${r.error ? ` — ${r.error}` : ""} ${r.issues.map((i) => `[${i.point} ${JSON.stringify(i.detail).slice(0, 200)}]`).join(" ")}`);
}
lines.push("");
lines.push("## 선언한 문자 ≠ 도착한 문자");
for (const r of results.runs) {
  for (const l of r.smsByLeg ?? []) {
    if (l.notDelivered.length) lines.push(`- ${r.variantId} ${r.branch} 레그 ${l.leg}: 선언 ${l.declared.join(",")} / 도착 ${l.delivered.join(",") || "-"} / 미도착 ${l.notDelivered.map((n) => `${n.smsId}(${n.status} ${JSON.stringify(n.detail ?? {}).slice(0, 80)})`).join(", ")}`);
  }
}
writeFileSync(mdFile, lines.join("\n") + "\n");
console.log(JSON.stringify(results.summary));
