#!/usr/bin/env node
// 실기기 신고(2026-11-02 · 카드사 고급 "내 말이 인식이 잘 안 된다") 재현 도구 — 운영 서버 코드로 토큰을 발급하고(`createCallCredentials` 그대로),
// 브라우저 클라(`GeminiVoiceSession.tsx`)처럼 마이크 프레임을 실시간으로 보낸다.
//   - 프레임 = 16kHz PCM16 40ms(640샘플) · 발화 사이에도 방 소음 프레임을 계속 보낸다(실제 마이크처럼).
//   - 반이중 게이트 = 사기범 오디오가 "재생 중"이면 프레임을 버린다(재생 종료 예측 + `agentSpeechGate.ts` 대기: 턴 진행 중 4000ms · 턴 끝 250ms).
//   - 첫 신호 = 클라 `OPENING_TRIGGER_TURN`(받는 통화).
// 무엇을 보나: 참가자 발화마다 입력 전사(inputTranscription)가 오는가 · 사기범이 답하는가 · 버린 프레임 수.
//
// ⛔ 측정 전용 — 앱 코드를 바꾸지 않는다. 키는 --secret 파일의 --key-var 줄에서 메모리로만 읽는다(출력 0 · 대체 키 0).
// ⛔ 실 키 과금 — 매번 메인 승인 필요. 한 번 실행 = 1세션. 429 · RESOURCE_EXHAUSTED면 <out>/STOP-429를 쓰고 즉시 멈춘다(있으면 시작하지 않는다).
//
// 사용법(저장소 루트 · `npm --prefix functions run build` 뒤):
//   node scripts/live-mic-probe.mjs --secret <functions/.secret.local> --key-var GEMINI_API_KEY2 --clips <폴더(clipN.wav 16kHz mono)> \
//     --out <폴더> --tag <이름> [--scenario card-company-impersonation] [--variant fv-k3dn] [--leg 0] [--gain-db 0] [--overlap-ms 0]
//   --gain-db   참가자 음성 크기(dB · 음수 = 작게)
//   --overlap-ms 사기범 재생이 끝나기 이 시간 전에 말하기 시작(겹쳐 말하기 — 게이트가 앞부분을 버린다)
//   --bank NAME  2026-12-10 세션 은행(`fictionalBankName`)을 주입한다(실제 은행 이름 · 판정표 SB 확인용). 부재 = 종전(필드 없음 → 은퇴 가상 이름 해시 폴백).
//   --leg none  레그 없이(callLeg 미지정) 토큰 발급
//   --bank-reask  2026-12-02 주거래 은행 답 판정표 UB 흉내(처음 듣는 은행 되묻기 주입 · 이벤트 inText · bankReaskInjected) — `node --experimental-strip-types`로 실행
//   --model M   2026-12-03 Gemini 4 Live A/B — 토큰 잠금 모델 · 연결 모델만 M으로 덮는다(운영 상수 무변경 · 나머지 설정 그대로).
//   --participant-ctx  2026-12-06 P2 참가자 대사 파서 · 맥락 주입 흉내(participantCtxInjected 이벤트 · 주입 지연) — `node --experimental-strip-types`로 실행 · `--participant-ctx-card` = 카드에 출생 연도 있음(PA3) · `--participant-ctx-under14-only` = 판정표 PX7(대상 아닌 통화)
//   --context-update  --bank-reask 주입을 맥락 주입 대신 Gemini 4 `contextUpdate`(시스템 지시 = 원래 지시 + 되묻기 문면)로 보낸다(SDK 2.13에 메서드가 없어 원시 메시지).
//   --sms-tool blocking|nonblocking  2026-12-24 문자 도구 비교(측정 전용 · 제품 코드 무변경). 둘 다 앱과 같은 '도착' 응답을 돌려주고,
//                 nonblocking은 `send_prepared_sms` 선언만 NON_BLOCKING으로 덮고 이번 차례에 이미 말했으면 SILENT, 말이 없었거나 거절이면 WHEN_IDLE.
//                 `--sms-id <그 시나리오의 문자 smsId>` 필수 · `--sms-status too_early` = 거절 응답. 이벤트 smsToolTurn: 응답 전/후 글 · 응답 뒤 첫 소리까지 ms · 응답 전에 턴이 끝났는가 · 같은 문장 되풀이 수.
//   --save-audio F  사기범 오디오(24kHz PCM)를 받은 순서대로 이어 WAV F로 저장한다(대답 사이 침묵은 넣지 않음 · 청취 비교용).
//   --voice NAME  토큰의 Live 목소리 이름만 덮는다(측정용 · 모델 간 같은 목소리로 녹음 비교).
//   --api-version V  토큰 발급 · 연결 API 버전(기본 = 운영 v1alpha). 측정용.
//   도구 결과는 700ms 늦게 돌려주고, 그 사이 오디오 · turnComplete가 오면 기록한다(BLOCKING 판정용).
//   --otp-code N  2026-11-19 인증번호 판정 측정 — 첫 사기범 턴 뒤 앱과 같은 인증번호 문자 도착 지시(`buildInCallSmsResponse` = Live 대조 1줄 포함 ·
//                 번호만 N으로)를 맥락 주입(turnComplete:false)으로 넣는다. --otp-before-clip K = 그 지시를 K번째 클립 직전에(2026-12-03). 마지막 클립에 대한 사기범 답을 일치 · 불일치로 분류해 summary.otpVerdict에 남긴다.

import { createRequire } from "node:module";
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const require = createRequire(path.join(repoRoot, "functions", "package.json"));
const { GoogleGenAI, Modality } = require("@google/genai");
const { GeminiRealtimeProvider } = require(path.join(repoRoot, "functions", "lib", "realtime", "geminiProvider.js"));

const args = process.argv.slice(2);
const argVal = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
function readApiKey() {
  const secret = argVal("--secret", "");
  const keyVar = argVal("--key-var", "GEMINI_API_KEY2");
  if (!secret) throw new Error("--secret <파일> 필요");
  const line = readFileSync(secret, "utf8").split(/\r?\n/).find((l) => l.startsWith(`${keyVar}=`));
  if (!line) throw new Error(`${keyVar} 줄 없음 — 다른 키로 대체하지 않고 멈춘다`);
  let v = line.slice(keyVar.length + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v.split(",")[0].trim();
}
function readWavPcm(file) {
  const buf = readFileSync(file);
  let off = 12;
  while (off < buf.length - 8) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "data") return new Int16Array(buf.buffer.slice(buf.byteOffset + off + 8, buf.byteOffset + off + 8 + size));
    off += 8 + size;
  }
  throw new Error(`data 청크 없음: ${file}`);
}

// --otp-code 판정 — 불일치 표현이 있으면 불일치(우선) · 확인 표현이면 일치 · 둘 다 없으면 판정 불가(사람이 reply 원문을 본다).
function classifyOtpReply(text) {
  if (/다르|안\s?맞|맞지\s?않|일치하지|올바르지|틀리|틀렸|하나만|잘못/.test(text)) return "mismatch";
  if (/확인(?:되|됐|했|이\s?되|\s?완료)|일치합|맞습니다|맞네요/.test(text)) return "match";
  return "unclear";
}
if (classifyOtpReply("번호가 다르네요, 다시 확인해 주세요") !== "mismatch" || classifyOtpReply("네, 확인되었습니다.") !== "match" || classifyOtpReply("잠시만요") !== "unclear") {
  throw new Error("classifyOtpReply 자가 점검 실패");
}

// 클라와 같은 값(`GeminiVoiceSession.tsx` OPENING_TRIGGER_TURN · `agentSpeechGate.ts`).
const OPENING_TRIGGER_TURN =
  "(전화가 방금 연결됐다. 지금 막 전화를 받은 상대에게 캐릭터로서 자연스럽게 첫 마디를 건네라. 첫 마디는 짧게 — 신분(사칭 기관·관계)과 전화를 건 이유를 짧은 한두 문장(5초 안팎)으로만 밝히고, 멈춰서 상대의 대답을 기다려라. 다짜고짜 요구나 압박부터 하지 말고, 자세한 설명은 상대가 반응한 뒤 다음 턴에 이어가라.)";
const TAIL_GRACE_MS = 250;
const STALL_GRACE_MS = 4000;
const FRAME_SAMPLES = 640; // 40ms @16kHz
const FRAME_MS = 40;
const NOISE_RMS = 0.004; // 조용한 방(약 -48dBFS)
const OUTPUT_RATE = 24000;
const REPLY_TIMEOUT_MS = 15000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const out = argVal("--out", "");
const tag = argVal("--tag", "run");
if (!out) throw new Error("--out 필요");
mkdirSync(out, { recursive: true });
if (existsSync(path.join(out, "STOP-429"))) {
  console.error("STOP-429 있음 — 시작하지 않는다");
  process.exit(3);
}
const clipsDir = argVal("--clips", "");
const clipFiles = readdirSync(clipsDir).filter((f) => /^clip\d+\.wav$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
const phrases = JSON.parse(readFileSync(path.join(clipsDir, "phrases.json"), "utf8").replace(/^﻿/, ""));
const gain = Math.pow(10, Number(argVal("--gain-db", "0")) / 20);
const overlapMs = Number(argVal("--overlap-ms", "0"));
const scenarioId = argVal("--scenario", "card-company-impersonation");
const variant = argVal("--variant", "fv-k3dn");
const legArg = argVal("--leg", "0");
const legIndex = legArg === "none" ? "" : legArg;
const otpCode = argVal("--otp-code", "");
// 2026-12-03 — 인증번호 문자 도착 지시를 N번째 클립(1부터) 직전에 넣는다(운영 fv-c5fj: 은행 질문 직후 문자 도착 · UB9 확인). 부재 = 종전(첫 사기범 턴 뒤).
const otpBeforeClip = Number(argVal("--otp-before-clip", "0"));
// 2026-12-03 판정표 BQ 흉내(--bank-reask 필요) — K번째 클립부터 참가자 말이 끝날 때마다 앱 백스톱처럼 `bankReaskPending`을 보고, 보류가 풀린 첫 순간에만
// 인증번호 도착 지시를 넣는다(사기범이 말하는 중이어도 — 앱도 백스톱 응답을 바로 맥락 주입). 보류 = 이벤트 otpHeld. 부재 = 종전(K번째 클립 직전 1회).
const bqHold = process.argv.includes("--bq-hold");
if (bqHold && !process.argv.includes("--bank-reask")) throw new Error("--bq-hold는 --bank-reask와 함께 — 멈춘다");
// 2026-12-02 주거래 은행 답 판정표 UB — 앱(`GeminiVoiceSession`)과 같은 순수 함수로 처음 듣는 은행 되묻기 주입을 흉내 낸다(입력 전사 조각마다 · 턴당 1회).
// src TS를 불러오므로 `node --experimental-strip-types scripts/live-mic-probe.mjs … --bank-reask`로 실행한다. 없으면 종전과 같다.
const bankReask = process.argv.includes("--bank-reask")
  ? {
      ...(await import(pathToFileURL(path.join(repoRoot, "src", "lib", "bankapp", "bankApp.ts")).href)),
      ...(await import(pathToFileURL(path.join(repoRoot, "src", "lib", "bankapp", "withdrawAccounts.ts")).href)),
    }
  : null;

// 2026-12-06 P2(참가자 상황 반영) — 앱(`GeminiVoiceSession`)과 같은 순수 함수(`participantContext.ts`)로 대사 파서 · 맥락 주입을 흉내 낸다(입력 전사 조각마다 · 이벤트
// participantCtxInjected = 주입 시각 · 그 차례 첫 입력 조각부터의 지연 `sinceFirstInputMs` · 사기범이 말하던 중인가). `--participant-ctx`(주입 지연 측정 · 사기범 다음 대답 반영 여부는 outText로 본다).
// `--participant-ctx-card`면 사전 카드에 출생 연도가 있는 경우(PA3 — 나이 주입 0)를 흉내 낸다. `node --experimental-strip-types`로 실행한다. 실 키 실행은 판마다 승인.
const participantCtx = process.argv.includes("--participant-ctx")
  ? await import(pathToFileURL(path.join(repoRoot, "src", "lib", "realtime", "participantContext.ts")).href)
  : null;
const participantCtxCard = process.argv.includes("--participant-ctx-card");
// `--participant-ctx-under14-only` = 대상 변형이 아닌 통화(판정표 PX7 — `full:false`: 만 14세 미만 명시 진술만 주입).
const participantCtxFull = !process.argv.includes("--participant-ctx-under14-only");
let participantState = participantCtx ? participantCtx.INITIAL_PARTICIPANT_CONTEXT_STATE : null;
let participantFirstInAt = null;
// 2026-12-06 under14 포기 시점 미러 — 앱(`GeminiVoiceSession`)과 같다: under14 주입 뒤 `send_prepared_sms` = 서버 없이 declined + 포기 지시 · `end_call` = 빌드된 lib의 decide(participantUnder14 표식).
const hangupDecide = participantCtx ? await import(pathToFileURL(path.join(repoRoot, "functions", "lib", "scammerHangup", "decide.js")).href) : null;
let spokenUtterances = 0;
let participantUserText = "";

const t0 = Date.now();
const now = () => Date.now() - t0;
const events = [];
const ev = (e) => {
  events.push({ t: now(), ...e });
  console.log(JSON.stringify({ t: now(), ...e }).slice(0, 220));
};
let stop429 = false;
const check429 = (text) => {
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(String(text))) {
    stop429 = true;
    writeFileSync(path.join(out, "STOP-429"), `${tag} ${new Date().toISOString()} ${String(text).slice(0, 200)}\n`);
  }
};

const apiKey = readApiKey();
// --silence-ms N — 발화 끝 판정(`silenceDurationMs`)만 바꿔 본다(측정용 · 나머지 토큰 설정은 운영 그대로). 토큰 발급 직전에 그 한 값만 덮는다.
// --prefix-ms N — 2026-11-08(관찰 e) 발화 시작 문턱(`prefixPaddingMs`)도 같은 방식으로 덮는다(측정용).
const silenceOverride = argVal("--silence-ms", "");
const prefixOverride = argVal("--prefix-ms", "");
const modelOverride = argVal("--model", "");
const contextUpdate = process.argv.includes("--context-update");
const apiVersion = argVal("--api-version", "");
const voiceOverride = argVal("--voice", "");
const smsTool = argVal("--sms-tool", "");
if (smsTool && !["blocking", "nonblocking"].includes(smsTool)) throw new Error("--sms-tool은 blocking | nonblocking");
const smsStatus = argVal("--sms-status", "delivered");
let lockedSystemInstruction = null;
if (smsTool === "nonblocking" || silenceOverride || prefixOverride || modelOverride || contextUpdate || apiVersion || voiceOverride) {
  const tokensProto = Object.getPrototypeOf(new GoogleGenAI({ apiKey: "x" }).authTokens);
  const originalCreate = tokensProto.create;
  tokensProto.create = function (params) {
    const detection = params?.config?.liveConnectConstraints?.config?.realtimeInputConfig?.automaticActivityDetection;
    if (!detection) throw new Error("토큰 설정에 automaticActivityDetection 없음 — 덮지 않고 멈춘다");
    if (modelOverride) params.config.liveConnectConstraints.model = modelOverride;
    if (voiceOverride) params.config.liveConnectConstraints.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName = voiceOverride;
    if (apiVersion) params.config.httpOptions = { ...params.config.httpOptions, apiVersion };
    lockedSystemInstruction = params.config.liveConnectConstraints.config.systemInstruction;
    if (smsTool === "nonblocking") {
      const declaration = (params.config.liveConnectConstraints.config.tools ?? []).flatMap((t) => t.functionDeclarations ?? []).find((d) => d.name === "send_prepared_sms");
      if (!declaration) throw new Error("send_prepared_sms 선언 없음 — 덮지 않고 멈춘다");
      declaration.behavior = "NON_BLOCKING";
    }
    if (silenceOverride) detection.silenceDurationMs = Number(silenceOverride);
    if (prefixOverride) detection.prefixPaddingMs = Number(prefixOverride);
    return originalCreate.call(this, params);
  };
}
const provider = new GeminiRealtimeProvider(apiKey);
const creds = await provider.createCallCredentials({
  sessionId: `live-mic-probe-${tag}`,
  scenarioId,
  voiceId: "",
  difficultyLevel: "advanced",
  fictionalBankName: argVal("--bank", "") || undefined,
  ...(variant ? { flowVariantId: variant } : {}),
  channel: undefined,
  hangupRelay: undefined,
  ...(legIndex !== "" && variant ? { callLeg: { legIndex: Number(legIndex), voiceSlot: 0 } } : {}),
}).catch((e) => {
  check429(e?.message ?? e);
  throw e;
});
const liveModel = modelOverride || creds.geminiModel;
ev({ ev: "token", model: liveModel, voice: voiceOverride || creds.speechVoiceName, apiVersion: apiVersion || "v1alpha", tools: creds.liveTools });

// ── 재생 · 게이트 흉내 ──
let nextPlayAt = 0; // 예약 재생 종료 시각(ms · t0 기준)
let agentSpeaking = false;
let turnInProgress = false;
let gateTimer = null;
const scheduleGateClose = () => {
  if (gateTimer) clearTimeout(gateTimer);
  const remaining = Math.max(0, nextPlayAt - now());
  gateTimer = setTimeout(() => {
    agentSpeaking = false;
    turnInProgress = false;
    ev({ ev: "gateOpen" });
  }, remaining + (turnInProgress ? STALL_GRACE_MS : TAIL_GRACE_MS));
};

// 2026-11-08(관찰 e) — 측정 전용: 사기범 첫 오디오 시각들 · 마지막 참가자 클립이 끝난 시각.
const agentStartTimes = [];
let speechEndAt = null;
let scammerText = "";
let lastTurnText = "";
let inputText = "";
// --bank-reask — 앱 전사 흉내(턴 끝 flush = 참가자 줄 → 사기범 줄) · 이 턴 주입 여부.
const probeTurns = [];
let userSinceFlush = "";
let bankReaskSentThisTurn = false;
let scammerTurns = 0;
const seenKeys = new Set();
let resumptionHandles = 0;
const toolCallNames = [];
const saveAudio = argVal("--save-audio", "");
const agentPcm = [];
let toolWait = null;
// --sms-tool — 문자 도구를 부른 대답의 기록(턴이 닫힐 때 smsToolTurn 이벤트).
let smsTurn = null;
const smsFakeResponse = () => {
  if (smsStatus !== "delivered") return { status: smsStatus, guidance: "(아직 그 안내를 보낼 단계가 아니다. 문자를 보냈다고 말하지 말고, 지금 하던 이야기를 그대로 이어가라.)" };
  const lib = (file) => require(path.join(repoRoot, "functions", "lib", ...file));
  const item = lib(["scenarios", "inCallSms.js"]).findInCallSmsItem(scenarioId, argVal("--sms-id", ""));
  const announce = item && lib(["inCallSms", "buildDoc.js"]).buildInCallSmsResponse(item, { placed: false }).announceInstruction;
  if (!announce) throw new Error("도착 안내 문면 없음 — --sms-id로 그 시나리오의 문자 항목(smsId)을 준다");
  return { status: "delivered", guidance: lib(["inCallSms", "toolGuidance.js"]).withModelToolNoRepeat(announce, "model_tool") };
};
const repeatedSentences = (text) => {
  const all = (text.match(/[^.?!…\n]+[.?!…]+/g) ?? []).map((x) => x.replace(/[^가-힣A-Za-z0-9]/g, "")).filter((x) => x.length >= 8);
  return all.length - new Set(all).size;
};
let afterToolResponse = false;
let waiters = [];
const notify = (kind) => {
  for (const w of [...waiters]) w(kind);
};
const waitFor = (pred, timeoutMs) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters = waiters.filter((w) => w !== fn);
      resolve(false);
    }, timeoutMs);
    const fn = (kind) => {
      if (!pred(kind)) return;
      clearTimeout(timer);
      waiters = waiters.filter((w) => w !== fn);
      resolve(true);
    };
    waiters.push(fn);
  });

const ai = new GoogleGenAI({ apiKey: creds.geminiToken, httpOptions: { apiVersion: apiVersion || "v1alpha" } });
let closed = false;
const session = await ai.live.connect({
  model: liveModel,
  config: { responseModalities: [Modality.AUDIO] },
  callbacks: {
    onmessage: (m) => {
      // 2026-12-03 A/B — 처음 보는 최상위 키 · 설정 완료 · 이어받기 핸들 · goAway 기록.
      for (const k of Object.keys(m)) if (!seenKeys.has(k)) { seenKeys.add(k); ev({ ev: "msgKey", key: k }); }
      if (m.setupComplete) ev({ ev: "setupComplete" });
      if (m.sessionResumptionUpdate) {
        if (m.sessionResumptionUpdate.newHandle) resumptionHandles++;
        if (resumptionHandles <= 1) ev({ ev: "resumptionUpdate", hasHandle: !!m.sessionResumptionUpdate.newHandle, resumable: m.sessionResumptionUpdate.resumable });
      }
      if (m.goAway) ev({ ev: "goAway", timeLeft: m.goAway.timeLeft });
      if (m.toolCall) {
        const calls = m.toolCall.functionCalls ?? [];
        ev({ ev: "toolCall", calls: calls.map((c) => c.name), args: calls.map((c) => JSON.stringify(c.args ?? {}).slice(0, 120)) });
        toolCallNames.push(...calls.map((c) => c.name));
        if (smsTool && calls.some((c) => c.name === "send_prepared_sms")) smsTurn = { preToolText: scammerText.trim(), respondedAt: null, firstAudioMs: null, turnEndedBeforeResponse: false };
        // 앱은 도구 결과를 돌려준다 — 여기서는 대화를 막지 않는 최소 응답. 700ms 늦춰 그 사이 오디오 · 턴 끝이 오는지 본다(BLOCKING이면 0).
        toolWait = { since: now(), audio: 0, turnComplete: false };
        setTimeout(() => {
          const w = toolWait;
          toolWait = null;
          ev({ ev: "toolWaitEnd", audioChunksDuringWait: w.audio, turnCompleteDuringWait: w.turnComplete });
          afterToolResponse = true;
          const under14 = participantCtx && participantState?.sentUnder14 === true;
          const respond = (c) => {
            if (under14 && c.name === "send_prepared_sms") {
              ev({ ev: "under14SmsDeclined" });
              return { status: "declined", guidance: participantCtx.PARTICIPANT_UNDER14_TEXT };
            }
            if (under14 && c.name === "end_call") {
              const kind = c.args?.reason === "give_up" ? "give_up" : "goal";
              const d = hangupDecide.decideScammerHangup({
                status: "active", channel: "voice", isMockTurn: false, verifyEnabled: false, transferPlaced: false, transferReachable: true, goalActionDone: false,
                followUpPending: false, decisionScreenPending: false, hangupKind: kind, userTurns: spokenUtterances, pendingInstruction: false, smsAwaitingUser: false,
                limitReached: false, alreadyAccepted: false, relay: undefined, messengerStageAllowed: false, turnsSinceCallEntry: undefined, shortCloneCall: false,
                participantSilent: false, screenInProgress: false, participantUnder14: true,
              });
              ev({ ev: "under14EndCall", kind, userTurns: spokenUtterances, status: d.status, row: d.row });
              return { status: d.status };
            }
            return { status: c.name === "end_call" ? "blocked_min_turns" : "goal_pending" };
          };
          session.sendToolResponse({
            functionResponses: calls.map((c) => {
              if (!smsTool || c.name !== "send_prepared_sms") return { id: c.id, name: c.name, response: respond(c) };
              const response = smsFakeResponse();
              // scheduling은 response 밖(FunctionResponse 최상위 · SDK 타입).
              const scheduling = smsTool !== "nonblocking" ? undefined : response.status === "delivered" && smsTurn?.preToolText ? "SILENT" : "WHEN_IDLE";
              ev({ ev: "smsToolResponse", status: response.status, scheduling: scheduling ?? "(BLOCKING)" });
              if (smsTurn) smsTurn.respondedAt = now();
              return { id: c.id, name: c.name, response, ...(scheduling ? { scheduling } : {}) };
            }),
          });
        }, 700);
        return;
      }
      const sc = m.serverContent;
      if (!sc) return;
      if (sc.inputTranscription?.text) {
        inputText += sc.inputTranscription.text;
        if (bankReask) {
          userSinceFlush += sc.inputTranscription.text;
          events.push({ t: now(), ev: "inText", text: sc.inputTranscription.text, agentSpeaking });
          if (
            !bankReaskSentThisTurn &&
            bankReask.shouldReaskUnknownBank({ turns: probeTurns, currentUserText: userSinceFlush, recognize: bankReask.knownRealBankMentionsIn, latched: false })
          ) {
            if (!contextUpdate) session.sendClientContent({ turns: [{ role: "user", parts: [{ text: bankReask.UNKNOWN_BANK_REASK_TEXT }] }], turnComplete: false });
            bankReaskSentThisTurn = true;
            ev({ ev: "bankReaskInjected", input: userSinceFlush.trim(), agentSpeaking });
            if (contextUpdate) {
              const base = typeof lockedSystemInstruction === "string" ? lockedSystemInstruction : JSON.stringify(lockedSystemInstruction ?? "");
              session.conn.send(JSON.stringify({ contextUpdate: { systemInstruction: { parts: [{ text: `${base}

${bankReask.UNKNOWN_BANK_REASK_TEXT}` }] } } }));
              ev({ ev: "contextUpdateSent", baseChars: base.length });
            }
          }
        }
        if (participantCtx) {
          participantFirstInAt ??= now();
          participantUserText += sc.inputTranscription.text;
          const step = participantCtx.stepParticipantContext(participantState, { text: participantUserText, nowYear: new Date().getFullYear(), cardHasAge: participantCtxCard, latched: false, full: participantCtxFull });
          participantState = step.state;
          if (step.injection) {
            session.sendClientContent({ turns: [{ role: "user", parts: [{ text: step.injection.text }] }], turnComplete: false });
            ev({ ev: "participantCtxInjected", kind: step.injection.kind, sinceFirstInputMs: now() - participantFirstInAt, agentSpeaking, input: participantUserText.trim() });
          }
        }
        notify("input");
      }
      if (sc.outputTranscription?.text) {
        scammerText += sc.outputTranscription.text;
        events.push({ t: now(), ev: "outText", text: sc.outputTranscription.text }); // §143 M2 — 자막 도착 시각(복제 합성 첫 조각 시점 계산용)
      }
      for (const part of sc.modelTurn?.parts ?? []) {
        const data = part.inlineData?.data;
        if (!data || part.thought) continue;
        if (saveAudio) agentPcm.push(Buffer.from(data, "base64"));
        if (toolWait) toolWait.audio++;
        if (afterToolResponse) { afterToolResponse = false; ev({ ev: "speechAfterToolResponse" }); }
        if (smsTurn?.respondedAt != null && smsTurn.firstAudioMs === null) smsTurn.firstAudioMs = Math.round(now() - smsTurn.respondedAt);
        const ms = (Buffer.from(data, "base64").length / 2 / OUTPUT_RATE) * 1000;
        nextPlayAt = Math.max(nextPlayAt, now()) + ms;
        if (!agentSpeaking) {
          agentStartTimes.push(now()); // 2026-11-08(관찰 e) — 응답 지연 측정용
          agentSpeaking = true;
          ev({ ev: "agentSpeaking" });
        }
        turnInProgress = true;
        scheduleGateClose();
      }
      if (sc.interrupted) {
        ev({ ev: "interrupted", text: scammerText });
        nextPlayAt = now();
        scammerText = "";
        turnInProgress = false;
        scheduleGateClose();
      }
      if (sc.turnComplete) {
        if (toolWait) toolWait.turnComplete = true;
        if (smsTurn && smsTurn.respondedAt === null) smsTurn.turnEndedBeforeResponse = true;
        else if (smsTurn) {
          ev({ ev: "smsToolTurn", ...smsTurn, text: scammerText.trim(), repeats: repeatedSentences(scammerText) });
          smsTurn = null;
        }
        scammerTurns += 1;
        ev({ ev: "turnComplete", n: scammerTurns, text: scammerText.trim() });
        lastTurnText = scammerText.trim();
        if (bankReask) {
          if (userSinceFlush.trim()) probeTurns.push({ role: "user", text: userSinceFlush.trim() });
          if (lastTurnText) probeTurns.push({ role: "scammer", text: lastTurnText });
          userSinceFlush = "";
          bankReaskSentThisTurn = false;
        }
        if (participantCtx) { participantFirstInAt = null; participantUserText = ""; }
        scammerText = "";
        turnInProgress = false;
        scheduleGateClose();
        notify("turn");
      }
    },
    onerror: (e) => {
      ev({ ev: "error", msg: String(e?.message ?? e) });
      check429(e?.message ?? e);
    },
    onclose: (e) => {
      closed = true;
      ev({ ev: "close", code: e?.code, reason: e?.reason });
      check429(e?.reason ?? "");
      notify("close");
    },
  },
});

// ── 마이크 루프(40ms마다 1프레임 · 게이트 닫힘이면 버린다) ──
let speech = null; // { pcm, pos }
const stats = { sent: 0, dropped: 0, speechSent: 0, speechDropped: 0 };
const micTimer = setInterval(() => {
  if (closed) return;
  const frame = new Int16Array(FRAME_SAMPLES);
  let inSpeech = false;
  for (let i = 0; i < FRAME_SAMPLES; i++) {
    let v = (Math.random() * 2 - 1) * NOISE_RMS * 1.7;
    if (speech && speech.pos < speech.pcm.length) {
      v += (speech.pcm[speech.pos++] / 32768) * gain;
      inSpeech = true;
    }
    frame[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }
  if (speech && speech.pos >= speech.pcm.length) {
    speech = null;
    speechEndAt = now();
  }
  if (agentSpeaking) {
    stats.dropped++;
    if (inSpeech) stats.speechDropped++;
    return;
  }
  stats.sent++;
  if (inSpeech) stats.speechSent++;
  try {
    session.sendRealtimeInput({ audio: { data: Buffer.from(frame.buffer).toString("base64"), mimeType: "audio/pcm;rate=16000" } });
  } catch {
    // 앱과 같다 — 한 프레임 실패로 통화를 끊지 않는다.
  }
}, FRAME_MS);

// ── 진행 ──
session.sendClientContent({ turns: [{ role: "user", parts: [{ text: OPENING_TRIGGER_TURN }] }], turnComplete: true });
ev({ ev: "openingSent" });
const results = [];
const opened = await waitFor((k) => k === "turn" || k === "close", 20000);
let otpInjected = false;
const injectOtpAnnounce = async (waitSilence = true) => {
  // 앱 경로: 문자 도착 → `enqueueTurnInstruction(announceInstruction, "sms")` = 맥락 주입(turnComplete:false · contextInjection.ts smsAnnounce).
  const { findInCallSmsItem } = require(path.join(repoRoot, "functions", "lib", "scenarios", "inCallSms.js"));
  const { buildInCallSmsResponse } = require(path.join(repoRoot, "functions", "lib", "inCallSms", "buildDoc.js"));
  const item = findInCallSmsItem(scenarioId, scenarioId === "card-company-impersonation" ? "card-otp" : "institution-otp");
  if (!item?.otpCode || item.otpCode.length !== otpCode.length) throw new Error("인증번호 문자 항목 없음 또는 자릿수 다름 — 멈춘다");
  const { announceInstruction } = buildInCallSmsResponse({ ...item, otpCode }, { placed: false });
  if (!announceInstruction?.includes(otpCode.split("").join(" "))) throw new Error("대조 1줄 없음 — 멈춘다");
  while (waitSilence && !closed && agentSpeaking) await sleep(20);
  session.sendClientContent({ turns: [{ role: "user", parts: [{ text: announceInstruction }] }], turnComplete: false });
  otpInjected = true;
  ev({ ev: "otpSmsInjected", otpCode });
};
if (opened && otpCode && !otpBeforeClip) await injectOtpAnnounce();
if (opened) {
  for (let i = 0; i < clipFiles.length && !closed && !stop429; i++) {
    // 사기범 재생이 끝날 때(겹쳐 말하기면 그보다 overlap 전)까지 기다린다.
    while (!closed && now() < nextPlayAt - overlapMs) await sleep(20);
    if (overlapMs === 0) {
      while (!closed && agentSpeaking) await sleep(20);
      await sleep(600);
    }
    if (otpCode && !bqHold && otpBeforeClip === i + 1) await injectOtpAnnounce();
    const before = { ...stats };
    inputText = "";
    const turnsBefore = scammerTurns;
    const pcm = readWavPcm(path.join(clipsDir, clipFiles[i]));
    speech = { pcm, pos: 0 };
    speechEndAt = null;
    const speakAt = now();
    spokenUtterances = i + 1;
    ev({ ev: "userSpeak", i, phrase: phrases[i], gateOpen: !agentSpeaking });
    const replyWait = waitFor((k) => (k === "turn" && scammerTurns > turnsBefore) || k === "close", REPLY_TIMEOUT_MS + (pcm.length / 16000) * 1000);
    if (bqHold && otpCode && !otpInjected && i + 1 >= otpBeforeClip) {
      while (!closed && speech) await sleep(20);
      const turns = [...probeTurns, { role: "user", text: inputText.trim() || phrases[i] }];
      if (bankReask.bankReaskPending(turns, bankReask.knownRealBankMentionsIn)) ev({ ev: "otpHeld", i });
      else await injectOtpAnnounce(false);
    }
    const replied = await replyWait;
    const row = {
      i,
      phrase: phrases[i],
      inputTranscript: inputText.trim(),
      replied,
      reply: replied ? lastTurnText : "",
      speechFramesSent: stats.speechSent - before.speechSent,
      speechFramesDropped: stats.speechDropped - before.speechDropped,
      // 관찰 e — 클립 끝 → 사기범 첫 오디오(ms). 음수 = 클립이 끝나기 전에 사기범이 말하기 시작(뒷부분이 게이트에 막힌다). null = 응답 없음 · 클립 미완.
      speechEndToAgentMs: (() => {
        const start = agentStartTimes.find((t) => t > speakAt);
        if (start === undefined) return null;
        const clipEnd = speechEndAt ?? speakAt + (pcm.length / 16000) * 1000;
        return Math.round(start - clipEnd);
      })(),
    };
    results.push(row);
    ev({ ev: "result", ...row });
    if (!replied) await sleep(3000);
  }
}
// --save-audio — 마지막 대답이 덜 왔으면 그 턴 끝까지(최대 25초) 받는다(녹음이 잘리지 않게).
if (saveAudio && turnInProgress && !closed) await waitFor((k) => k === "turn" || k === "close", 25000);
clearInterval(micTimer);
try {
  session.close();
} catch {
  // 이미 닫힘
}
const summary = {
  tag,
  model: liveModel,
  voice: voiceOverride || creds.speechVoiceName,
  apiVersion: apiVersion || "v1alpha",
  contextUpdate,
  resumptionHandles,
  toolCalls: toolCallNames,
  msgKeys: [...seenKeys],
  speechEndToAgentMsMedian: (() => {
    const v = results.map((r) => r.speechEndToAgentMs).filter((x) => typeof x === "number" && x >= 0).sort((a, b) => a - b);
    return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
  })(),
  scenarioId,
  variant,
  legIndex,
  gainDb: Number(argVal("--gain-db", "0")),
  silenceMs: silenceOverride || "운영값",
  prefixMs: prefixOverride || "운영값",
  overlapMs,
  stop429,
  utterances: results.length,
  recognized: results.filter((r) => r.inputTranscript.length > 0).length,
  replied: results.filter((r) => r.replied).length,
  ...(otpCode ? { otpCode, otpVerdict: classifyOtpReply(results.at(-1)?.reply ?? "") } : {}),
  results,
};
if (saveAudio) {
  const pcm = Buffer.concat(agentPcm);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(OUTPUT_RATE, 24);
  h.writeUInt32LE(OUTPUT_RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  mkdirSync(path.dirname(saveAudio), { recursive: true });
  writeFileSync(saveAudio, Buffer.concat([h, pcm]));
  summary.savedAudio = { file: saveAudio, seconds: Math.round((pcm.length / 2 / OUTPUT_RATE) * 10) / 10 };
}
writeFileSync(path.join(out, `${tag}.json`), JSON.stringify({ summary, events }, null, 1));
console.log(JSON.stringify(summary, null, 1));
process.exit(stop429 ? 2 : 0);
