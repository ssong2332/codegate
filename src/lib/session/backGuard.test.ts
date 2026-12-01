// T-BACK1 — 뒤로가기 가드 판정표 BK. 순수 판정 · 겹친 화면 스택은 직접 실행하고, 화면 배선은 소스 앵커로 고정한다(렌더 불가 지점).
// ⚠️ 줄바꿈 리터럴 앵커를 쓰지 않는다(CRLF 체크아웃) — 정규식은 `\s*`로 잇는다.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backLayerCount, closeTopBackLayer, decideBack, registerBackLayer, resetBackLayersForTest } from "./backGuard.ts";

beforeEach(() => resetBackLayersForTest());

test("[BK 판정표] 확인 창 > 겹친 화면 > 끝난 셸 > 확인 창 열기 순서", () => {
  assert.equal(decideBack({ layerCount: 0, confirmOpen: false, callEnded: false }), "confirm_leave"); // BK2 · BK3 · BK6
  assert.equal(decideBack({ layerCount: 2, confirmOpen: false, callEnded: false }), "close_layer"); // BK1
  assert.equal(decideBack({ layerCount: 1, confirmOpen: true, callEnded: false }), "dismiss_confirm"); // BK7
  assert.equal(decideBack({ layerCount: 0, confirmOpen: false, callEnded: true }), "proceed_to_result"); // BK8
  assert.equal(decideBack({ layerCount: 1, confirmOpen: false, callEnded: true }), "close_layer"); // 끝난 셸 위에 겹친 화면이 남아도 먼저 닫는다
});

test("[BK1] 겹친 화면은 나중에 열린 것부터 하나씩 닫힌다 · 등록 해제 뒤엔 닫을 것이 없다", () => {
  const closed: string[] = [];
  const offKeypad = registerBackLayer(() => closed.push("keypad"));
  const offChat = registerBackLayer(() => closed.push("chat"));
  registerBackLayer(() => closed.push("sheet"));
  assert.equal(backLayerCount(), 3);
  assert.equal(closeTopBackLayer(), true);
  assert.deepEqual(closed, ["sheet"]); // 가장 위 하나만
  offChat();
  offKeypad();
  offChat(); // 두 번 해제해도 다른 항목을 지우지 않는다
  assert.equal(backLayerCount(), 1);
  resetBackLayersForTest();
  assert.equal(closeTopBackLayer(), false);
});

const read = (path: string) => readFileSync(path, "utf8");
const page = read("src/app/session/play/page.tsx");
const room = read("src/components/MessengerChatRoom.tsx");
const hook = read("src/lib/session/useBackGuard.ts");
const dialog = read("src/components/LeaveTrainingDialog.tsx");

test("[배선] 통화 화면 — 겹친 화면 6종이 층으로 등록되고 가드 켜짐 · 끝내기 = 훈련 종료 경로", () => {
  for (const layer of [
    /useBackLayer\(callPanel !== null,/,
    /useBackLayer\(showTextInput,/,
    /useBackLayer\(chatOpen && /,
    /useBackLayer\(smsOverlayOpen, handleCloseSmsOverlay\)/,
    /useBackLayer\(bankAppEnabled && bankAppOpen && bankTransfer !== null,/,
    /useBackLayer\(verifyOverlayOpen && verifyOffer !== null, handleCloseVerifyOverlay\)/,
  ]) assert.match(page, layer);
  assert.match(page, /useBackGuard\(\{\s*active: pageState === "ready" && scenario !== null,/);
  assert.match(page, /onLeave: \(\) => \(multiCallSession \? endTrainingFromLeg\(\) : void handleEndTraining\(\)\)/);
  // 확인 창은 early return(벨 직전 고지 · 준비 화면)과 본 화면 모두에 그려진다.
  assert.equal((page.match(/\{leaveDialog\}/g) ?? []).length, 3);
});

test("[BK5] 결과로 나가는 곳은 push가 아니라 가드 해제 뒤 replace — 통화 화면 · 대화방 모두 /session/end push 0", () => {
  assert.doesNotMatch(page, /router\.push\("\/session\/end"\)/);
  assert.doesNotMatch(room, /router\.push\("\/session\/end"\)/);
  assert.match(page, /await backGuard\.release\(\);\s*if \(endCallMountedRef\.current\) router\.replace\("\/session\/end"\)/);
  assert.match(room, /await chatGuard\.release\(\);\s*router\.replace\("\/session\/end"\)/);
});

test("[BK6] 단독 대화방은 가드가 켜지고 통화 위 대화방(inCall)은 꺼진다 · 대화방 안 겹친 화면 3종 등록", () => {
  assert.match(room, /active: !inCall && pageState === "ready" && scenario !== null,/);
  for (const layer of [/useBackLayer\(profileOpen,/, /useBackLayer\(plusSheetOpen,/, /useBackLayer\(fakeLanding !== null,/]) assert.match(room, layer);
});

test("[BK4 · 가드 동작] popstate마다 가드 항목 재적재 · 새로고침 경고는 해제 뒤 · 끝난 셸에서 0", () => {
  assert.match(hook, /window\.history\.pushState\(\{ \[BACK_GUARD_STATE_KEY\]: true \}, ""\)/);
  assert.equal((hook.match(/pushState\(/g) ?? []).length, 2); // 켤 때 1 + popstate 재적재 1
  assert.match(hook, /if \(released\.current \|\| live\.current\.callEnded\) return;\s*event\.preventDefault\(\);/);
  assert.match(hook, /window\.history\.back\(\)/);
});

test("[접근성] 확인 창 — alertdialog · 제목 · 설명 · 기본 포커스 계속하기 · Esc = 계속하기", () => {
  assert.match(dialog, /role="alertdialog"/);
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /훈련을 그만둘까요\?/);
  assert.match(dialog, /keep\(\)\?\.focus\(\)/); // 기본 포커스
  assert.match(dialog, /event\.key === "Escape"/);
  assert.ok(dialog.indexOf("계속하기") < dialog.indexOf("끝내기")); // 위 = 안전한 쪽
});
