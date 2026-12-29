// 2026-12-28 통화 현실감 2 · 4 · 5 · 16 — 확인 창구로 넘어가면 다른 목소리 · 다른 사람(운영 은행 판 참가자 "목소리가 똑같은데").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSilentResumeContext } from "./liveResume.ts";

const turns = [
  { role: "scammer" as const, text: "금융사고대응팀입니다." },
  { role: "user" as const, text: "김가명이고 1990년 1월 1일이요." },
];
const covered = { start: 0, end: 0 };

test("[창구 맥락] 막 넘겨받은 새 세션 — 앞사람 말은 '앞 담당자' · '같은 인물' 머리말 0 · 이어 말하기 0", () => {
  const { context, continueTrigger } = buildSilentResumeContext({ turns, covered, droppedMidTurn: true, handedOverTurns: 2 });
  assert.ok(context!.includes("앞 담당자: 금융사고대응팀입니다.") && context!.includes("상대: 김가명"));
  assert.ok(!context!.includes("같은 인물") && !/^나: /m.test(context!));
  assert.equal(continueTrigger, null);
});

test("[창구 맥락] 그 뒤 연결이 끊겨 다시 이으면 앞사람 말과 내 말을 가른다 · 창구가 없는 통화는 종전 글자", () => {
  const later = [...turns, { role: "scammer" as const, text: "확인창구 류가온입니다." }];
  const { context } = buildSilentResumeContext({ turns: later, covered, droppedMidTurn: false, handedOverTurns: 2 });
  assert.ok(context!.includes("앞 담당자: 금융사고대응팀입니다.") && context!.includes("나: 확인창구 류가온입니다.") && context!.includes("같은 인물"));
  const before = buildSilentResumeContext({ turns, covered, droppedMidTurn: false });
  assert.deepEqual(buildSilentResumeContext({ turns, covered, droppedMidTurn: false, handedOverTurns: 0 }), before);
  assert.ok(before.context!.includes("나: 금융사고대응팀입니다.") && !before.context!.includes("앞 담당자"));
});

test("[배선] 창구 첫마디 앞에서 한 번만 목소리를 바꾸고, 실패해도 첫마디는 나간다", () => {
  const src = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const send = src.slice(src.indexOf("const sendClientTurn = (turn: ClientTurn) => {"), src.indexOf("const dispatchClientTurn = "));
  assert.ok(send.indexOf('turn.kind === "relayGreeting" && switchToDeskVoice') < send.indexOf("sendClientContent"));
  assert.ok(send.includes("switchToDeskVoice = null;") && /\.finally\(\(\) => \{\s*deskSwitching = false;\s*if \(!cancelled\) sendClientTurn\(turn\);/.test(send));
  // 실통화 a4 — 첫 소리가 나기 전에는 마이크를 열지 않는다(참가자 말이 첫마디를 밀어냈다) · 첫 소리에서 푼다.
  assert.ok(src.includes("performance.now() < deskGreetingDueBy") && src.includes("agentSpeaking = true;\n      deskGreetingDueBy = 0;"));
  assert.ok(src.includes("if (mutedRef.current || deskMicHeld()) {\n            noteMicFrame"));
  assert.equal(src.match(/switchToDeskVoice = (?:async )?\(\) =>/g)?.length, 2, "합성 목소리 · 자체 음성 두 길");
});

test("[창구 맥락] 앞 담당자 때 마친 화면(설치 · 이체)을 창구 세션에 다시 알린다 — 실통화 a3", () => {
  const { context } = buildSilentResumeContext({ turns, covered, droppedMidTurn: false, handedOverTurns: 2, nextStepMemo: "(설치를 마쳤다.)" });
  assert.ok(context!.endsWith("(설치를 마쳤다.)"));
  const src = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.ok(src.includes('delivery === "landingSubmitted" || delivery === "installConsented") screenDoneText = text;'));
  assert.ok(src.includes('readNextStepMemo?.() ?? (reason === "desk" ? screenDoneText : undefined)'));
});
