// 2026-10-27 — One UI 9 통화 화면(`samsung` 스킨) 재현: 부제 표 · 토큰 · 배선(종전 스킨 무변경 포함).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { oneUi9CallerSubtitle } from "./oneUi9Call.ts";
import { callTokensFor, contrastViolations, oneUi9Pairs, voiceTalkCallTokens } from "./skinTokens.ts";

test("[One UI 9] 부제 — 휴대전화 · 전화 · 그 밖 없음", () => {
  assert.equal(oneUi9CallerSubtitle("010-1234-5678"), "휴대전화");
  assert.equal(oneUi9CallerSubtitle("02-0678-2718"), "전화");
  assert.equal(oneUi9CallerSubtitle("031-123-4567"), "전화");
  assert.equal(oneUi9CallerSubtitle("070-1234-5678"), "전화");
  assert.equal(oneUi9CallerSubtitle("1588-1234"), "전화");
  assert.equal(oneUi9CallerSubtitle("1770-7742"), "전화", "가상 대표번호 17xx(종전 null)");
  assert.equal(oneUi9CallerSubtitle("1966-3390"), "전화", "가상 대표번호 19xx");
  assert.equal(oneUi9CallerSubtitle("발신번호 표시제한"), null);
  assert.equal(oneUi9CallerSubtitle("+82 10-1234-5678"), null);
});

test("[One UI 9] samsung만 oneui9 — 라이트 · 다크 같은 화면 · iOS · 기본 · 보이스톡은 classic", () => {
  assert.equal(callTokensFor("samsung").controls, "oneui9");
  assert.deepEqual(callTokensFor("samsung", "light"), callTokensFor("samsung", "dark"));
  assert.ok(callTokensFor("samsung").shellGradient?.includes("gradient("));
  assert.equal(callTokensFor("samsung").hasAvatar, false);
  // 2026-10-27 — iOS형은 iOS 26 화면(`ios26Call.test.ts`) · 기본은 classic.
  assert.equal(callTokensFor("default").controls, "classic");
  assert.equal(callTokensFor("default").shellGradient, null);
  assert.equal(callTokensFor("ios").controls, "ios26");
  for (const skin of ["ios", "samsung", "default"] as const) assert.equal(voiceTalkCallTokens(skin).controls, "classic");
  // 보이스톡 통화의 samsung 바탕 아래 버튼은 종전 One UI형(판) 그대로.
  assert.equal(voiceTalkCallTokens("samsung").gridPanelBg, "#1E252C");
});

test("[One UI 9 · G456] 띠 두 끝 대비 — 흰 라벨 4.5:1 · 어두운 눌림 3:1 · 역검증(실기 밝은 띠 #78798D는 라벨에서 실패)", () => {
  const call = callTokensFor("samsung");
  const pairs = oneUi9Pairs("samsung", call);
  assert.equal(pairs.length, 8);
  assert.deepEqual(contrastViolations(pairs), []);
  const poisoned = { ...call, gridBandStops: ["#5C5E7A", "#78798D"] as const };
  assert.ok(contrastViolations(oneUi9Pairs("samsung", poisoned)).some((v) => v.startsWith("samsung.call9.label@light ")));
  assert.deepEqual(oneUi9Pairs("ios", callTokensFor("ios")), []);
});

test("[One UI 9] 배선 — 통화 셸이 oneui9일 때만 새 버튼 묶음 · 그라데이션 · 장식 버튼은 aria-hidden", () => {
  const play = readFileSync("src/app/session/play/page.tsx", "utf8");
  assert.match(play, /const oneUi9 = callTokens\.controls === "oneui9";/);
  assert.match(play, /\) : oneUi9 \? \(\s*<OneUiCallControls/);
  assert.match(play, /callTokens\.shellGradient \?\? callTokens\.bg/);
  // 종료 버튼 이름(G441)은 그대로 — 스킨과 무관하게 한 버튼.
  assert.equal(play.split('aria-label={returnsToMessengerOnHangup || multiCallSession ? "통화 종료" : "통화 종료 — 훈련 종료"}').length, 2);
  const controls = readFileSync("src/components/OneUiCallControls.tsx", "utf8");
  // 2026-10-27 — 시트 항목은 두 스킨 공용 `CallExtraSheets`로 옮겨 갔다.
  const withSheets = controls + readFileSync("src/components/CallExtraSheets.tsx", "utf8");
  for (const word of ["녹음", "블루투스", "통화 대기", "연락처 보기", "COPY.captionsTitle"]) assert.ok(withSheets.includes(word), word);
  // 2026-10-27 — 장식이던 버튼에 대략적인 기능이 붙었다(`callExtras.test.ts`가 판정표를 고정한다).
  assert.ok(!/samsung|galaxy|갤럭시|삼성/i.test(controls.replace(/\/\/.*$/gm, "")), "상표 표기 0");
});

// 2026-12-24 — 통화 중 문자 알림(위에서 103px까지)이 번호를 덮었다. 번호를 갤럭시 S26 수신 화면 자리(폰 상태 줄을 뺀 14.3%)로 내렸다.
test("[2026-12-24] 번호 자리 — 벨 · 통화 중 · 다시 걸려 온 전화의 상태 줄이 같은 높이 · 같은 간격, 알림 본문은 번호가 위에 있는 화면에서만 한 줄", () => {
  const play = readFileSync("src/app/session/play/page.tsx", "utf8");
  const legs = readFileSync("src/components/CallLegScreens.tsx", "utf8");
  assert.ok(play.includes('oneUi9 ? "call-fade-in order-first mb-11 min-h-[30px] text-[17px]"'), "벨 · 연결 중 상태 줄");
  assert.ok(play.includes('order-first ${recordingStartedAt !== null ? "mb-1" : "mb-11"} inline-flex min-h-[30px]'), "통화 중 시간 줄");
  assert.ok(legs.includes('<p className="mb-11 min-h-[30px] text-[17px]" role="status">'), "다시 걸려 온 전화 상태 줄");
  // 녹음 줄(위 4px · 글 22.5px)이 끼어도 번호가 0.5px 안에서 그대로다: 4 + 22.5 + 18 ≈ 44(mb-11).
  assert.ok(play.includes('oneUi9 ? "order-first mb-[18px]" : "mt-1"'), "녹음 줄");
  assert.ok(play.includes('const bannerBodyClass = callExtras || showTextInput ? "truncate tracking-tight" : "line-clamp-2";'), "기본 · 보이스톡은 키패드가 열렸을 때만 한 줄");
  assert.equal(play.split("${bannerBodyClass} text-[15px] leading-snug").length - 1, 2, "iOS형 · One UI형 알림 모두");
});
