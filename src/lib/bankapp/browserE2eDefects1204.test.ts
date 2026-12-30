// ⭐ 2026-12-04 브라우저 E2E 결함(`docs/research/browser-e2e-2026-12-03.md` · 사용자 결정 2026-12-04) — 클라 쪽 재현 · 판정표 · 배선.
// | # | 고정하는 것 |
// |---|---|
// | B1 | D1 재현 — "잔액은 200원밖에 없어요"가 아직 Live 버퍼(턴 끝 전)에 있을 때 말한 잔액 = 없음(종전 → 서버 980만 문자) · 진행 중 발화를 넣으면 200 |
// | B2 | D2 재현 — "남은 건 500만 원 정도예요"가 버퍼에 있을 때 남은 예금 = 앞 답 2천만(종전 · B5 요청 본문) · 넣으면 500만 |
// | B3 | D4 — 답한 남은 예금(R1)만 `custodyAnswered` · 산술값(R2)은 없음 |
// | B4 | X2 판정표 SW — 화면 열림 ∧ 5분 미만만 진행 중 |
// | B5 | 배선 — 버퍼 → 턴 위상 ref → 말한 잔액 · 남은 예금 · 화면 / 문자 백스톱 · 끊기 요청의 화면 진행 중 / 문자함 → 페이지 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spokenAccountFrom, spokenBalanceField } from "./bankApp.ts";
import { custodySplit, withPendingUserTurn } from "./custodyRemaining.ts";
import { finishesScreen, SCREEN_WORK_MAX_MS, screenWorkInProgress, screenWorkResuming, saysScreenDone, SENDING_CLAIM_MAX_MS, sendingClaimed, SMS_UNOPENED_MAX_MS, smsAwaitingOpen } from "../realtime/screenWork.ts";
import { characterFollowsAlong } from "../realtime/stallRecovery.ts";

const scammer = (text: string) => ({ role: "scammer" as const, text });
const user = (text: string) => ({ role: "user" as const, text });
const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("[B1 · D1 재현] A5 — 같은 초 모델 도구: 버퍼의 '200원'을 못 읽으면 말한 잔액 없음 → 읽으면 200", () => {
  const flushed = [scammer("지금 통장에 잔액이 얼마나 있으세요?")];
  const pending = "잔액은 200원밖에 없어요.";
  assert.equal(spokenAccountFrom(flushed).balance, undefined, "종전 — 서버에 말한 잔액 0 → 980만 안전계좌 문자");
  assert.equal(spokenAccountFrom(withPendingUserTurn(flushed, pending)).balance, 200, "고친 뒤 — 서버 LB(100만 미만) 건너뜀");
  assert.deepEqual(withPendingUserTurn(flushed, "  "), flushed, "빈 버퍼 = 대사 그대로");
  assert.deepEqual(withPendingUserTurn(flushed, undefined), flushed);
});

test("[B2 · D2 재현] B5 — 남은 예금 답 '500만'이 버퍼에 있으면 종전 = 앞 답 2천만 · 고친 뒤 = 500만", () => {
  const before = [scammer("통장 잔액이 얼마나 되세요?"), user("2천만 원 있어요.")];
  const after = [scammer("다른 계좌나 적금에 남은 예금은요?"), user("2천만 원이요."), scammer("남은 예금이 얼마나 되십니까?")];
  const pending = "남은 건 500만 원 정도예요.";
  const old = custodySplit({ before: spokenAccountFrom(before), after: spokenAccountFrom(after), withdrawnMain: 20_000_000 });
  // 12-04 종전 = 20,000,000(B5 요청 본문) · 12-12 D3 R1′ 뒤 = 출금 전 잔액을 다시 말한 '2천만'은 같은 돈 → 0.
  assert.equal(old?.remainingWon, 0, "D3 R1′ — 버퍼를 못 읽어도 다시 말한 2천만을 남은 예금으로 보지 않는다");
  const fixed = custodySplit({ before: spokenAccountFrom(before), after: spokenAccountFrom(withPendingUserTurn(after, pending)), withdrawnMain: 20_000_000 });
  assert.equal(fixed?.remainingWon, 5_000_000);
});

test("[B3 · D4] 답한 남은 예금(R1)만 custodyAnswered — 산술값(R2) 0은 답이 아니다(서버 CH2 보류)", () => {
  assert.deepEqual(spokenBalanceField(20_000_000, { other: 0, remainingWon: 0 }), { spokenBalanceWon: 20_000_000, custodyRemainingWon: 0, custodyAnswered: true });
  assert.deepEqual(spokenBalanceField(20_000_000, { base: 20_000_000, remainingWon: 0 }), { spokenBalanceWon: 20_000_000, custodyRemainingWon: 0 }, "B10 — 연결 2초 백스톱");
  assert.deepEqual(spokenBalanceField(undefined, undefined), {});
});

test("[B4 · X2] 판정표 SW — 열림 ∧ 5분 미만 = 진행 중 · 상한 이상 · 닫힘 = 아님", () => {
  assert.equal(screenWorkInProgress(1_000, 1_000 + 100_000), true, "SW1 — 100초째(재시험에서 포기 재촉이 온 시점)");
  assert.equal(screenWorkInProgress(1_000, 1_000 + SCREEN_WORK_MAX_MS), false, "SW2");
  assert.equal(screenWorkInProgress(null, 5_000), false, "SW3");
});

test("[B5] 배선 — 진행 중 발화 · 남은 예금 답 표시 · 화면 진행 중", () => {
  // 역검증: 수정 전 GeminiVoiceSession은 턴 위상에 버퍼 원문을 싣지 않아 첫 단언이 깨진다(2026-12-04 실행 확인).
  const live = read("src/lib/realtime/GeminiVoiceSession.tsx");
  assert.match(live, /userSpeechBuffered: userBuffer\.trim\(\)\.length > 0,\n\s+pendingUserText: userBuffer,/);
  assert.match(live, /\.\.\.\(handlersRef\.current\.isScreenInProgress\?\.\(\) \? \{ screenInProgress: true \} : \{\}\),/, "끊기 요청");
  assert.match(live, /spokenBalanceField\(handlersRef\.current\.getSpokenBalanceWon\?\.\(\), handlersRef\.current\.getCustody\?\.\(\)\)/, "모델 도구");
  const page = read("src/app/session/play/page.tsx");
  assert.match(page, /spokenAccountFrom\(withPendingUserTurn\(\[\.\.\.messages, \.\.\.unsubmittedTurns\(\)\], liveTurnPhaseRef\.current\.pendingUserText\)\);/, "말한 잔액");
  assert.match(page, /const custodyNow = \(pending: string \| undefined = liveTurnPhaseRef\.current\.pendingUserText\) => \{/, "남은 예금");
  assert.match(page, /const turns = withPendingUserTurn\(\[\.\.\.messages, \.\.\.unsubmittedTurns\(\)\], pending\);/);
  assert.match(page, /\.\.\.spokenBalanceField\(spokenBalanceNowRef\.current\(\), custodyRemainingNowRef\.current\(\)\),\n\s+\.\.\.\(isScreenInProgress\(\) \? \{ screenInProgress: true \} : \{\}\),/, "문자 백스톱");
  assert.match(page, /custodyRemainingNowRef\.current\(text\)\) \}\);/, "텍스트 경로 = 지금 보내는 글");
  assert.match(page, /onLandingViewChange=\{handleLandingViewChange\}/);
  assert.match(page, /isScreenInProgress=\{isScreenInProgress\}/);
  assert.match(read("src/components/InCallSmsOverlay.tsx"), /useEffect\(\(\) => \{\n\s+onLandingViewChange\?\.\(landingOpen\);\n\s+return \(\) => onLandingViewChange\?\.\(false\);/);
});

// 2026-12-24 운영 — 본인 확인을 낸 화면을 열어 둔 채 거절하자 `blocked_screen`(4-d)이 끊기를 막아 위협이 이어졌다.
test("[SW1′] 지금 열린 화면에서 끝냈으면(제출 · 보류) 진행 중이 아니다 · 단계가 남으면 진행 중", () => {
  assert.equal(screenWorkInProgress(1_000, 5_000, false, false), true, "채우는 중 — 종전");
  assert.equal(screenWorkInProgress(1_000, 5_000, false, true), false, "끝낸 화면");
  assert.equal(finishesScreen("landing_submitted", false), true);
  assert.equal(finishesScreen("landing_held", false), true, "보류 = 더 채울 것 없음");
  assert.equal(finishesScreen("landing_submitted", true), false, "외화 결제 화면 — 본인 확인 제출 뒤 결제 단계가 남는다");
  for (const step of ["landing_identity", "landing_converted", "landing_amount"]) assert.equal(finishesScreen(step, false), false, step);
});

test("[SW1′ 배선] 끝냄 표식은 새 화면 · 닫힘에서 풀린다", () => {
  const page = read("src/app/session/play/page.tsx");
  assert.match(page, /if \(!open \|\| landingOpenedAtRef\.current === null\) landingSubmittedRef\.current = false;\n\s+landingOpenedAtRef\.current =/);
  assert.match(page, /finishesScreen\(event, FX_CHECKOUT_LANDING_IDS\.includes\(/);
});

test("[SW4] 2026-12-25 실통화(fv-d6rg) — 이체 화면을 못 마치고 닫은 뒤에도 하겠다고 하는 동안은 진행 중", () => {
  const opened = 167_000;
  const resuming = (said: string, now = 226_000, left: number | null = opened, refusing = false) => screenWorkResuming(left, now, refusing, characterFollowsAlong(said) && !saysScreenDone(said));
  for (const said of ["네. 지금 이체하기 누르고 진행해 볼게요.", "네, 근데 금액은 얼마 넣으면 되는 건지 정확히 알려주세요.", "네, 그렇게 할게요."]) assert.equal(resuming(said), true, said);
  for (const said of ["아니요, 안 할게요.", "이거 보이스피싱 아니에요?", "", "네, 다 했어요.", "네, 보냈다니까요.", "네, 이체 마쳤어요."]) assert.equal(resuming(said), false, said);
  assert.equal(resuming("네, 그렇게 할게요.", opened + SCREEN_WORK_MAX_MS), false, "상한");
  assert.equal(resuming("네, 그렇게 할게요.", 226_000, null), false, "냈거나 연 적 없음");
  assert.equal(resuming("네, 그렇게 할게요.", 226_000, opened, true), false, "SW0");
  const page = readFileSync(new URL("../../app/session/play/page.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(page.includes("if (open) landingLeftOpenedAtRef.current = null;\n    else if (landingOpenedAtRef.current !== null) landingLeftOpenedAtRef.current = landingSubmittedRef.current ? null : landingOpenedAtRef.current;"), "닫을 때만 남긴다 · 다시 열거나 내면 지운다");
  assert.ok(page.includes("screenWorkResuming(landingLeftOpenedAtRef.current, Date.now(), participantRefusingNowRef.current(), characterFollowsAlong(lastUserTextNowRef.current()) && !saysScreenDone(lastUserTextNowRef.current()))"), "page 배선");
});

test("[SW5] 2026-12-28 운영(납치) — 링크를 누르기 전이라도 보내겠다 · 보내는 중이라고 하면 진행 중", () => {
  const arrived = 100_000;
  const claimed = (said: string, now = 120_000, at: number | null = arrived, refusing = false) => sendingClaimed(at, now, refusing, said);
  for (const said of ["보낼게요", "지금 보내고 있어요", "보내고 있다고요", "이체하는 중이에요", "송금 중입니다", "네, 바로 이체할게요.", "누르고 있어요"]) assert.equal(claimed(said), true, said);
  for (const said of ["안 보낼게요", "못 보내겠어요", "보내지 않을게요", "보냈어요", "왜 보내야 돼요?", "네", "안 보내고 있어요", ""]) assert.equal(claimed(said), false, said);
  assert.equal(claimed("보낼게요", arrived + SENDING_CLAIM_MAX_MS), false, "상한");
  assert.equal(claimed("보낼게요", 120_000, null), false, "문자가 온 적 없음");
  assert.equal(claimed("보낼게요", 120_000, arrived, true), false, "SW0");
  const page = readFileSync(new URL("../../app/session/play/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("sendingClaimed(inCallSmsForOtpRef.current.filter((sms) => sms.fakeLandingId).at(-1)?.arrivedAtMs || null, Date.now(), participantRefusingNowRef.current(), lastUserTextNowRef.current())"), "page 배선");
});

test("[SW6] 2026-12-30 운영 — 문자를 열기 전 침묵에는 끝내기 신호를 미룬다", () => {
  assert.equal(smsAwaitingOpen(100_000, 0, 120_000, false), true, "안 열었다");
  assert.equal(smsAwaitingOpen(100_000, 110_000, 120_000, false), false, "문자 뒤에 열었다");
  assert.equal(smsAwaitingOpen(100_000, 50_000, 120_000, false), true, "새 문자는 다시 기다린다");
  assert.equal(smsAwaitingOpen(100_000, 0, 100_000 + SMS_UNOPENED_MAX_MS, false), false, "상한");
  assert.equal(smsAwaitingOpen(null, 0, 120_000, false), false, "문자 없음");
  assert.equal(smsAwaitingOpen(100_000, 0, 120_000, true), false, "SW0");
  const page = readFileSync(new URL("../../app/session/play/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("forQuietEnd === true && smsAwaitingOpen("), "page 배선");
  assert.ok(page.includes("if (open) lastLandingOpenedAtRef.current = Date.now();"), "연 시각");
});
