// §117(DECISIONS #232 · UX D-153) — 같은 모델 턴 안 도구 호출 앞뒤 두 발화의 전사 문단 경계(판정표 = `toolTurnTranscript.ts`) + 배선(소스 스캔).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appendScammerChunk, dropUnsentTail, shouldMarkToolBoundary } from "./toolTurnTranscript.ts";
import { SpeechTtsStream, takeSentenceChunk } from "./speechTts.ts";

/** 한 턴의 이벤트를 차례로 넣어 flush 직전 버퍼를 얻는다(호출부 `GeminiVoiceSession`과 같은 순서). */
function runTurn(events: Array<{ chunk: string } | { tool: true }>): string {
  let buffer = "";
  let pending = false;
  for (const e of events) {
    if ("tool" in e) {
      if (shouldMarkToolBoundary(buffer)) pending = true;
      continue;
    }
    ({ buffer, boundaryPending: pending } = appendScammerChunk(buffer, e.chunk, pending));
  }
  return buffer.trim();
}

test("[§117 판정표] 운영 세션 f7047187 재현 — 도구 앞 · 뒤 두 발화가 같은 턴 안의 두 문단으로 남는다(둘 다 남김)", () => {
  const text = runTurn([
    { chunk: "네, 알겠습니다. 본인 확인 마지막 절차로, " },
    { chunk: "문자 메시지로 발송해 드린 인증번호 여섯 자리를 불러 주시기 바랍니다." },
    { tool: true },
    { chunk: " 네, 문자로 발송해 드린 " },
    { chunk: "인증번호 여섯 자리를 불러주십시오." },
  ]);
  assert.equal(
    text,
    "네, 알겠습니다. 본인 확인 마지막 절차로, 문자 메시지로 발송해 드린 인증번호 여섯 자리를 불러 주시기 바랍니다.\n네, 문자로 발송해 드린 인증번호 여섯 자리를 불러주십시오.",
  );
});

test("[§117 판정표] 1행 — 도구 앞에 말이 없으면 표시 없음(종전과 바이트 동일)", () => {
  assert.equal(runTurn([{ tool: true }, { chunk: "문자 보내 드렸습니다." }, { chunk: " 확인해 주십시오." }]), "문자 보내 드렸습니다. 확인해 주십시오.");
  assert.equal(shouldMarkToolBoundary("   "), false, "공백뿐인 전사는 말이 아니다");
});

test("[§117 판정표] 3행 — 공백 조각은 표시를 소비하지 않는다 · 4행 — 도구 뒤 말이 없으면 꼬리 줄바꿈 0", () => {
  assert.equal(runTurn([{ chunk: "잠시만요." }, { tool: true }, { chunk: " " }, { chunk: "보냈습니다." }]), "잠시만요.\n보냈습니다.");
  assert.equal(runTurn([{ chunk: "잠시만요." }, { tool: true }]), "잠시만요.");
  const step = appendScammerChunk("가", " ", true);
  assert.deepEqual(step, { buffer: "가 ", boundaryPending: true });
});

test("[§117 판정표] 도구가 두 번이면 경계도 두 번 · 표시가 없을 때는 종전의 단순 이어 붙이기", () => {
  assert.equal(runTurn([{ chunk: "하나." }, { tool: true }, { chunk: "둘." }, { tool: true }, { chunk: "셋." }]), "하나.\n둘.\n셋.");
  assert.deepEqual(appendScammerChunk("가", "나", false), { buffer: "가나", boundaryPending: false });
});

test("[§117 배선] GeminiVoiceSession — 도구 호출에서 표시 · 출력 전사는 판정 함수로 적립 · flush 두 곳에서 초기화", () => {
  const src = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.ok(src.includes("if (shouldMarkToolBoundary(scammerBuffer)) scammerToolBoundary = true;"), "toolCall 분기");
  assert.ok(
    src.includes(
      "({ buffer: scammerBuffer, boundaryPending: scammerToolBoundary } = appendScammerChunk(\n            scammerBuffer,\n            sc.outputTranscription.text,\n            scammerToolBoundary,\n          ));",
    ),
    "출력 전사 적립",
  );
  assert.equal(src.split("scammerBuffer += ").length - 1, 0, "판정 함수를 거치지 않는 직접 적립 0");
  assert.equal((src.match(/^\s+scammerToolBoundary = false;$/gm) ?? []).length, 2, "flushTranscript · flushScammerTurn 두 곳에서 초기화(선언 제외)");
  // 문단이 화면에서 보이도록 — 되짚어보기 · 그 순간 다시 해보기에서 상대의 말은 줄바꿈을 지킨다(UX D-178 — 규칙은 화면 CSS에 있다)
  const replay = readFileSync("src/app/report/replay/page.tsx", "utf8");
  const replayCss = readFileSync("src/app/report/replay/replay.css", "utf8");
  assert.match(replay, /<p className="they">\s*<Lines text=\{text\} \/>/);
  assert.match(replayCss, /\n {2}\.they\{[^}]*white-space:pre-line/);
  assert.ok(replay.includes("<Say text={text} />"));
  assert.match(replayCss, /\n {2}\.sig \.say\{[^}]*white-space:pre-line/, "신호가 된 말");
  const rewind = readFileSync("src/app/report/rewind/page.tsx", "utf8");
  assert.match(rewind, /<Say\s+text=\{line\}/);
  assert.match(rewind, /<p className=\{`say \$\{turn\.role === "user" \? "me" : ""\}`\}>/);
  const rewindCss = readFileSync("src/app/report/rewind/rewind.css", "utf8");
  assert.match(rewindCss, /\n {2}\.say\{white-space:pre-line\}/);
  for (const css of [replayCss, rewindCss]) assert.doesNotMatch(css, /(?:\.they|\.say)(?:\.\w+)*\{[^}]*white-space:(?:normal|nowrap)/, "말 칸의 줄바꿈을 없앤다");
});

// ── 2026-12-23 운영 1판 — 끊기 승인 뒤 `turnComplete`가 안 온 채 전사를 제출해 마지막 두 줄이 빠졌다 ──
test("[운영 1판] 합성에 안 넘긴 꼬리('더 이상 ')만 떼고 소리 난 끝말은 남긴다(도구 경계 줄바꿈 포함)", async () => {
  const said: string[] = [];
  const stream = new SpeechTtsStream(
    "https://tts.invalid", "t", { onPcm() {}, onIdle() {}, onFatal() {}, guard: (t) => t }, takeSentenceChunk,
    async (_u, init) => { said.push(JSON.parse(String(init.body)).text); return new Response(new Uint8Array(2)); }, 60_000,
  );
  stream.push("나중에 책임지셔야 ");
  stream.push("합니다.");
  stream.push("더 이상 ");
  assert.equal(stream.unsentText().trim(), "더 이상");
  const buffer = appendScammerChunk("나중에 책임지셔야 합니다.", "더 이상 ", true).buffer;
  assert.equal(dropUnsentTail(buffer, stream.unsentText()), "나중에 책임지셔야 합니다.");
  stream.close();
  assert.deepEqual(said, ["나중에 책임지셔야 합니다."]);
});

test("[과잉 방지] 안 넘긴 글이 없거나 끝이 맞지 않으면 그대로", () => {
  assert.equal(dropUnsentTail("절차대로 진행해 주십시오.", ""), "절차대로 진행해 주십시오.");
  assert.equal(dropUnsentTail("절차대로 진행해 주십시오.", "  "), "절차대로 진행해 주십시오.");
  assert.equal(dropUnsentTail("절차대로 진행해 주십시오.", "더 이상"), "절차대로 진행해 주십시오.");
  assert.equal(dropUnsentTail("더 이상 ", "더 이상 "), "", "턴 전체가 안 넘긴 글이면 저장 0");
});

test("[운영 1판 배선] 통화를 끝내는 두 길이 먼저 마감하고, 마감은 1회 · 뒤 메시지 무시 · 참가자 줄 먼저", () => {
  const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const hook = read("./useRealtimeCall.ts");
  assert.match(hook, /const stop = useCallback\(\(\) => \{\s*finalizeTranscriptRef\.current\?\.\(\);/);
  assert.match(hook, /finalizeTranscriptRef\.current\?\.\(\);\s*statusRef\.current = "reconnecting";/, "suspendForLeg");
  const session = read("./GeminiVoiceSession.tsx");
  assert.match(session, /if \(finalizeTranscriptRef\) finalizeTranscriptRef\.current = finalizeTranscript;/);
  assert.match(session, /if \(transcriptFinalized\) return;\s*transcriptFinalized = true;\s*dropUnsoundedTail\(\);\s*flushTranscript\(\);/);
  assert.match(session, /if \(u && !transcriptFinalized && !handlersRef\.current\.isHangupLatched\(\)\)/, "마지막 올림에서 클라 턴 전송 0");
  assert.match(session, /if \(cancelled \|\| transcriptFinalized\) return;/);
  assert.match(session, /finalizeTranscript\(\);\s*cloneTts\?\.close\(\);/, "합성 스트림을 닫기 전 · 언마운트 경로");
  assert.ok(session.indexOf('onTranscriptTurn("user", u)') < session.indexOf('onTranscriptTurn("scammer", s)'));
  assert.match(read("../../app/session/play/page.tsx"), /finalizeTranscriptRef=\{realtime\.finalizeTranscriptRef\}/);
});
