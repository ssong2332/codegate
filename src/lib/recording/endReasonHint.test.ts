// T192 C4 · G512 — 종료 사유 힌트(Architecture.md §79.9 E6 · 종료 화면 글머리 · §79.10 · §79.16 G512).
// ⓐ 판정(순수 함수) ⓑ 종료 화면이 힌트를 읽어 허용목록 밖이면 `user_ended`(소스 스캔) ⓒ 실시간 한도 effect가 힌트
// `limit_reached`를 남기는 지점은 1곳(소스 스캔 — 화면은 테스트에서 렌더할 수 없는 관측 불가 지점).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  END_REASON_HINT_ALLOWED,
  encodeCallEndedHint,
  encodeChallengeHint,
  encodeEndReasonHint,
  encodeHangupButtonHint,
  readCallEndedAgoMs,
  readChallengeHint,
  readEndReasonHint,
  readHangupButtonHint,
  resolveEndReasonHint,
} from "./endReasonHint.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (rel: string): string => fs.readFileSync(path.join(REPO, rel), "utf8");

test("[G512] 허용목록 3값은 그대로 · 밖 · 없음 · 깨진 값은 user_ended", () => {
  assert.deepEqual([...END_REASON_HINT_ALLOWED], ["user_ended", "limit_reached", "scammer_ended"]);
  for (const ok of END_REASON_HINT_ALLOWED) assert.equal(resolveEndReasonHint(ok), ok);
  for (const bad of ["completed", "deceived", "LIMIT_REACHED", " limit_reached", "", null, undefined, 1, {}]) {
    assert.equal(resolveEndReasonHint(bad), "user_ended", `값=${String(bad)}`);
  }
});

test("[G512] 저장 형식 왕복 — 같은 세션이면 그 값 · 다른 세션 · 없음 · 파싱 실패 · 목록 밖은 user_ended", () => {
  const stored = encodeEndReasonHint("sess-a", "limit_reached");
  assert.equal(readEndReasonHint(stored, "sess-a"), "limit_reached");
  assert.equal(readEndReasonHint(stored, "sess-b"), "user_ended", "이전 훈련의 힌트가 다음 세션에 섞였다");
  assert.equal(readEndReasonHint(null, "sess-a"), "user_ended");
  assert.equal(readEndReasonHint("{not json", "sess-a"), "user_ended");
  assert.equal(readEndReasonHint("null", "sess-a"), "user_ended");
  assert.equal(readEndReasonHint(JSON.stringify({ sessionId: "sess-a", reason: "deceived" }), "sess-a"), "user_ended");
  assert.equal(readEndReasonHint(encodeEndReasonHint("sess-a", "scammer_ended"), "sess-a"), "scammer_ended");
});

/** `export function name(` 본문(다음 `export ` 앞까지). */
function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export function ${name}(`);
  assert.ok(start >= 0, `${name}를 찾지 못했다`);
  const next = src.indexOf("export ", start + 1);
  return src.slice(start, next < 0 ? src.length : next);
}

test("[G512 · C4-1 · Minor-2] pendingSession — set은 세션 저장소 · try/catch · peek는 읽기만(삭제 0) · clear가 지운다 · clearPendingSession도 지운다", () => {
  const src = read("src/lib/recording/pendingSession.ts");
  const setBody = fnBody(src, "setPendingEndReason");
  const peekBody = fnBody(src, "peekPendingEndReason");
  const clearHintBody = fnBody(src, "clearPendingEndReason");
  assert.ok(setBody.includes("window.sessionStorage.setItem(END_REASON_HINT_KEY") && setBody.includes("try {"), "set이 세션 저장소 · try/catch가 아니다");
  // Minor-2 — 읽기는 순수(초기화 함수에서 불려도 부수효과 0). 함수 머리 주석까지 잘리지 않게 본문의 코드만 본다.
  const peekCode = peekBody.slice(peekBody.indexOf("{"));
  assert.equal(/removeItem|setItem/.test(peekCode), false, "peek에 저장소 쓰기 · 삭제 부수효과가 있다(Minor-2)");
  assert.ok(
    peekCode.includes("readEndReasonHint(window.sessionStorage.getItem(END_REASON_HINT_KEY), sessionId)") && peekCode.includes("try {"),
    "peek이 순수 판정을 거치지 않는다",
  );
  assert.ok(clearHintBody.includes("window.sessionStorage.removeItem(END_REASON_HINT_KEY)") && clearHintBody.includes("try {"), "clear가 힌트를 지우지 않는다");
  assert.equal(src.includes("consumePendingEndReason"), false, "읽으며 지우는 옛 API가 남았다");
  const clearBody = src.slice(src.indexOf("export function clearPendingSession("));
  assert.ok(clearBody.includes("window.sessionStorage.removeItem(END_REASON_HINT_KEY)"), "clearPendingSession이 힌트를 남긴다");
  assert.equal(/localStorage/.test(setBody + peekBody + clearHintBody), false, "힌트는 탭 범위(세션 저장소)여야 한다");
});

test("[G512 · C4-2 · Minor-2] 종료 화면 — 힌트를 읽어 endSession에 싣는다 · 지우기는 endSession 성공 뒤에만 · 하드코딩 user_ended 0", () => {
  const src = read("src/app/session/end/page.tsx");
  assert.ok(src.includes("peekPendingEndReason(sessionId)"), "종료 화면이 힌트를 읽지 않는다");
  // 두 성공 경로: 마운트 effect(`clearPendingSession` — 힌트 키 포함) · 재시도(`.then` 안의 `clearPendingEndReason`).
  const effectAwait = src.indexOf("await requestEndSession(sessionId, endReason);");
  const effectClear = src.indexOf("clearPendingSession();");
  assert.ok(effectAwait >= 0 && effectClear > effectAwait, "마운트 경로의 정리가 endSession 성공 뒤가 아니다");
  const retryStart = src.indexOf("const handleRetry");
  const retryThen = src.indexOf(".then(", retryStart);
  const retryCatch = src.indexOf(".catch(", retryThen);
  const retryClear = src.indexOf("clearPendingEndReason();", retryStart);
  assert.ok(retryThen > 0 && retryClear > retryThen && retryClear < retryCatch, "재시도 경로의 힌트 삭제가 성공 콜백(.then) 안이 아니다");
  assert.equal(src.split("clearPendingEndReason(").length - 1, 1, "힌트 삭제 호출은 재시도 성공 콜백 1곳뿐이어야 한다");
  // 2026-11-06 요청 2 — 같은 요청에 통화 진단 요약(`diag`)을 함께 싣는다.
  assert.ok(src.includes("endSession({ sessionId: sid, endReason, ...(diag ? { diag } : {}), ...(hangupButton ? { hangupButton: true as const } : {}), ...(endedAgoMs !== undefined ? { endedAgoMs } : {}) })"), "endSession 요청에 힌트 값이 실리지 않는다");
  assert.equal(src.includes('endReason: "user_ended"'), false, "옛 고정값 요청이 남았다");
  // C4-2 주석 정정 — 옛 문장(C1 허용목록 뒤 거짓)이 원문 그대로 남아 있지 않다.
  assert.equal(src.includes("endSession 서버는 이미 어떤 endReason이든 멱등하게 처리한다"), false, "옛 거짓 주석이 그대로 남았다");
});

/**
 * ⭐ T192 C5(§79.9 E6) — 힌트 기록은 공통 종료 함수 `endCall`의 E6 **한 곳**으로 옮겨졌다(C4의 한도 effect 직접 기록 → 래치 사유).
 * 사유 값은 `beginCallEnding`이 래치한 `ending.reason`(`reasonForEndedBy` — limit → `limit_reached` · scammer → `scammer_ended`)이다.
 */
function endCallBody(src: string): string {
  const start = src.indexOf("const endCall = async (");
  assert.ok(start > 0, "공통 종료 함수를 찾지 못했다");
  return src.slice(start, src.indexOf("const handleEndTraining = async (", start));
}

test("[G512 · C4-3 → C5] 힌트는 공통 종료 함수 E6 한 곳 — 래치 사유 · flush 뒤 · 이동 앞 · 한도 effect는 endCall(\"limit\")", () => {
  const src = read("src/app/session/play/page.tsx");
  const calls = src.match(/setPendingEndReason\(/g) ?? [];
  assert.equal(calls.length, 1, "통화 화면의 힌트 기록이 1곳이 아니다");
  const body = endCallBody(src);
  const hintAt = body.indexOf("if (sessionId) setPendingEndReason(sessionId, ending.reason);");
  assert.ok(hintAt >= 0, "공통 종료 함수에 래치 사유 힌트가 없다");
  assert.ok(body.indexOf("await flushTranscript();") < hintAt, "힌트가 전사 flush 앞이다(§79.9 E5 → E6)");
  assert.ok(hintAt < body.lastIndexOf("void goToEnd();"), "힌트가 이동 뒤다 — 종료 화면이 못 읽는다");
  const effectStart = src.indexOf("autoEndedRef.current = true;");
  const effectEnd = src.indexOf("}, [callMode, phase, elapsedSec, maxSessionMs]);");
  assert.ok(effectStart > 0 && effectEnd > effectStart, "실시간 한도 effect를 찾지 못했다");
  assert.ok(src.slice(effectStart, effectEnd).includes('await endCall("limit")'), "한도 effect가 공통 종료 함수를 limit으로 부르지 않는다");
});

test("[G512 역검증] 힌트 줄을 지운 사본 · 고정값으로 되돌린 사본은 같은 판정식에 걸린다", () => {
  const play = read("src/app/session/play/page.tsx");
  const playPoisoned = play.replace("if (sessionId) setPendingEndReason(sessionId, ending.reason);", "");
  assert.notEqual(playPoisoned, play, "주입 앵커가 없다");
  assert.equal((playPoisoned.match(/setPendingEndReason\(/g) ?? []).length, 0);
  const end = read("src/app/session/end/page.tsx");
  const endPoisoned = end.replace("endSession({ sessionId: sid, endReason, ...(diag ? { diag } : {}), ...(hangupButton ? { hangupButton: true as const } : {}), ...(endedAgoMs !== undefined ? { endedAgoMs } : {}) })", 'endSession({ sessionId: sid, endReason: "user_ended" })');
  assert.notEqual(endPoisoned, end, "주입 앵커가 없다");
  assert.equal(endPoisoned.includes('endReason: "user_ended"'), true);
});

test("[2026-11-07 B1 · B2] 통화 종료 버튼 힌트 — 같은 세션 · true일 때만", () => {
  assert.equal(readHangupButtonHint(encodeHangupButtonHint("s1"), "s1"), true);
  assert.equal(readHangupButtonHint(encodeHangupButtonHint("s0"), "s1"), false, "다른 세션의 힌트");
  for (const stored of [null, "", "{", "null", JSON.stringify({ sessionId: "s1", hangupButton: "true" }), JSON.stringify({ sessionId: "s1" })]) {
    assert.equal(readHangupButtonHint(stored, "s1"), false, String(stored));
  }
});

test("[2026-11-07 배선] 버튼 힌트는 통화 종료 버튼 1곳에서만 · 사유 user_ended 래치일 때만 · 종료 화면은 user_ended일 때만 싣는다", () => {
  const play = read("src/app/session/play/page.tsx").replace(/\r\n/g, "\n");
  // 통화 화면: hangupButton: true 를 넘기는 호출은 handleHangup의 종료 1곳뿐.
  const calls = play.match(/endCall\([^)]*hangupButton: true[^)]*\)/g) ?? [];
  assert.deepEqual(calls, ['endCall("user", { hangupButton: true })']);
  const hangupStart = play.indexOf("const handleHangup = async () => {");
  const hangupEnd = play.indexOf("\n  };", hangupStart);
  const callAt = play.indexOf('endCall("user", { hangupButton: true })');
  assert.ok(hangupStart >= 0 && callAt > hangupStart && callAt < hangupEnd, "그 호출은 handleHangup 안");
  // 통화 종료 버튼의 onClick이 handleHangup이다(단일 통화 aria "통화 종료 — 훈련 종료").
  assert.match(play, /onClick=\{\(\) => void handleHangup\(\)\}/);
  // 저장은 1곳 · 조건 = 버튼으로 시작 ∧ 참가자 사유.
  assert.equal((play.match(/setPendingHangupButton\(/g) ?? []).length, 1);
  assert.ok(play.includes('opts?.hangupButton && ending.endedBy === "user" && ending.reason === "user_ended") setPendingHangupButton(sessionId)'));
  // 훈련 종료 버튼 경로는 플래그 없이 부른다.
  assert.ok(play.includes('const handleEndTraining = async () => {\n    await endCall("user");\n  };'));
  const end = read("src/app/session/end/page.tsx");
  assert.ok(end.includes('const hangupButton = endReason === "user_ended" && peekPendingHangupButton(sid);'));
  assert.ok(end.includes("...(hangupButton ? { hangupButton: true as const } : {})"));
});

test("2026-12-30 통화를 끊은 시각 — 종료 요청까지 지난 ms를 낸다(같은 세션만 · 음수 · 깨진 값 = 없음)", () => {
  const stored = encodeCallEndedHint("sess-a", 1_000);
  assert.equal(readCallEndedAgoMs(stored, "sess-a", 13_000), 12_000);
  assert.equal(readCallEndedAgoMs(stored, "sess-b", 13_000), undefined);
  assert.equal(readCallEndedAgoMs(stored, "sess-a", 500), undefined);
  assert.equal(readCallEndedAgoMs(null, "sess-a", 13_000), undefined);
  assert.equal(readCallEndedAgoMs("{x", "sess-a", 13_000), undefined);
});

test("2026-12-30 지인 훈련 힌트 — 종료 화면 첫 문구가 뜬 뒤에 바뀌지 않게 보낸 분 이름을 미리 넘긴다(같은 세션만)", () => {
  const stored = encodeChallengeHint("sess-a", "민수");
  assert.equal(readChallengeHint(stored, "sess-a"), "민수");
  assert.equal(readChallengeHint(stored, "sess-b"), null);
  assert.equal(readChallengeHint(null, "sess-a"), null);
  assert.equal(readChallengeHint("{x", "sess-a"), null);
});

test("2026-12-30 배선 — 통화 화면이 끊은 시각 · 지인 훈련 동의가 이름을 남기고 종료 화면이 첫 그림부터 읽는다", () => {
  assert.ok(read("src/app/session/play/page.tsx").includes("if (sessionId) setPendingCallEnded(sessionId);"));
  assert.ok(read("src/app/challenge/join/page.tsx").includes("setPendingChallengeName(result.sessionId, displayName);"));
  const end = read("src/app/session/end/page.tsx");
  assert.ok(end.includes("peekPendingCallEndedAgoMs(sid)"));
  assert.ok(end.includes("peekPendingChallengeName(sessionId)"));
});
