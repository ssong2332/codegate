// G633 — 메신저형 대화방 표시 규칙 + 앱 이름 표기 0 (docs/Architecture.md §89.5 ⓐ · UX D-132 (5) ⓐ).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chatEndedNotice, endsRun, formatChatTime, isUnreadByPeer, smsTimeHelpersForTest, smsTimeMarks, startsPeerRun } from "./chatPresentation.ts";
import { formatSmsClock, formatSmsDateHeader, needsTimeSeparator } from "../incallsms/inCallSms.ts";

test("[잎 모듈 드리프트] 복제한 문자 시각 함수 = inCallSms.ts 원본", () => {
  const base = Date.UTC(2026, 11, 14, 0, 0, 0);
  const samples = [0, -1, NaN, 1, base, base + 59_000, base + 3 * 3600_000, base + 12 * 3600_000 + 5 * 60_000, base + 15 * 3600_000 + 9 * 60_000, base + 23 * 3600_000 + 59 * 60_000, Date.UTC(2027, 0, 1, 15, 30)];
  for (const ms of samples) {
    assert.equal(smsTimeHelpersForTest.formatSmsClock(ms), formatSmsClock(ms), `clock ${ms}`);
    assert.equal(smsTimeHelpersForTest.formatSmsDateHeader(ms), formatSmsDateHeader(ms), `header ${ms}`);
    for (const prev of [null, 0, ms - 5 * 60_000, ms - 5 * 60_000 + 1, ms - 1]) {
      assert.equal(smsTimeHelpersForTest.needsTimeSeparator(prev, ms), needsTimeSeparator(prev, ms), `sep ${prev}→${ms}`);
    }
  }
});
import type { ThreadItem, ThreadMessage } from "./threadItems.ts";

const m = (id: string, role: "scammer" | "user"): ThreadItem<ThreadMessage> => ({
  kind: "message",
  message: { id, role, turnIndex: Number(id) },
});
const call: ThreadItem<ThreadMessage> = { kind: "call", id: "c", turnCount: 2 };
// 상대 · 상대 · 나 · 통화 · 상대 · 나 · 나
const items = [m("0", "scammer"), m("1", "scammer"), m("2", "user"), call, m("4", "scammer"), m("5", "user"), m("6", "user")];

test("[G633] 이름 · 프로필 = 상대 연속 메시지의 첫 말풍선만(통화 줄은 연속을 끊는다)", () => {
  assert.deepEqual(items.map((_, i) => startsPeerRun(items, i)), [true, false, false, false, true, false, false]);
});

test("[G633] 시각 = 같은 쪽 연속의 마지막만", () => {
  assert.deepEqual(items.map((_, i) => endsRun(items, i)), [false, true, true, false, true, false, true]);
});

test("[G633] 숫자 1 = 뒤에 상대 메시지가 없는 내 메시지만", () => {
  assert.deepEqual(items.map((_, i) => isUnreadByPeer(items, i)), [false, false, false, false, false, true, true]);
});

test("[G633] 시각 형식 — 오전/오후 12시간제 · 시각 없음이면 빈 문자열", () => {
  assert.equal(formatChatTime(new Date(2026, 9, 20, 14, 5).getTime()), "오후 2:05");
  assert.equal(formatChatTime(new Date(2026, 9, 20, 0, 30).getTime()), "오전 12:30");
  assert.equal(formatChatTime(undefined), "");
});

test("[G633] 대화방 화면에 메신저 앱 이름 표기가 없다(UX D-132 (5) ⓐ · 사용자 결정 ②)", () => {
  const code = readFileSync("src/components/MessengerChatRoom.tsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  assert.ok(!code.includes("카카오톡"), "messenger/page.tsx 코드(주석 제외)에 앱 이름 표기가 남았다");
});

// §104.9 · UX D-145 (2) — 메신저 단계 사기범 종료 문구(E-1~E-3).
test("[§104.9 · D-145 (2)] 종료 줄 — 사기범 종료면 카톡형 '나갔습니다' · 문자형 '답장하지 않습니다' · 그 밖은 종전", () => {
  assert.equal(chatEndedNotice(true, "kakao"), "상대방이 채팅방을 나갔습니다.");
  assert.equal(chatEndedNotice(true, "sms"), "상대가 더 이상 답장하지 않습니다.");
  assert.equal(chatEndedNotice(false, "kakao"), "대화가 종료되었습니다.");
  assert.equal(chatEndedNotice(false, "sms"), "대화가 종료되었습니다.");
  for (const text of [chatEndedNotice(true, "kakao"), chatEndedNotice(true, "sms")]) {
    assert.equal(/훈련|\[|\]/.test(text), false, "세션 표식 · 메타 표기 0");
  }
  const page = readFileSync("src/components/MessengerChatRoom.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.ok(page.includes('scammerEnded: result.ended === true && result.endReason === "scammer_ended",'), "서버 종료 사유를 결과에 싣는다");
  // §112 — 이미 끝난 세션(목표를 이루고 통화를 끊고 돌아옴)도 세션 endReason으로 같은 줄을 쓴다.
  assert.ok(page.includes('{chatEndedNotice(pending?.outcome?.scammerEnded === true || endedByScammer, isSms ? "sms" : "kakao")}'), "종료 줄이 판정 함수를 쓴다");
});

// 2026-12-14 4차 D11 — 메신저 문자형 대화방: "…로부터 문자 메시지가 도착했습니다." 줄 대신 날짜 머리 · 시각(통화 중 문자함과 같은 규칙).
test("[D11 2026-12-14] 문자형 시각 표시 — 삼성형 날짜 머리 · 옆 시각 / iOS형 5분 구분줄 / 시각 모름 · 통화 줄 건너뜀", () => {
  type T = ThreadMessage & { createdAtMs?: number };
  const at = (id: string, role: "scammer" | "user", ms?: number): ThreadItem<T> => ({ kind: "message", message: { id, role, turnIndex: Number(id), createdAtMs: ms } });
  const d1 = new Date(2026, 11, 14, 15, 5).getTime();
  const list: ThreadItem<T>[] = [
    at("0", "scammer", d1),
    { kind: "call", id: "c", turnCount: 1, attachments: [] },
    at("2", "user", d1 + 60_000),
    at("3", "scammer", d1 + 7 * 60_000),
    at("4", "user", undefined),
    at("5", "scammer", new Date(2026, 11, 15, 9, 0).getTime()),
  ];
  const beside = list.map((_, i) => smsTimeMarks(list, i, "beside"));
  assert.deepEqual(beside.map((x) => x.dateHeader), ["2026년 12월 14일 월요일", null, null, null, null, "2026년 12월 15일 화요일"]);
  assert.deepEqual(beside.map((x) => x.clock), ["오후 3:05", null, "오후 3:06", "오후 3:12", null, "오전 9:00"]);
  const sep = list.map((_, i) => smsTimeMarks(list, i, "separator"));
  assert.deepEqual(sep.map((x) => x.separator), ["오늘 오후 3:05", null, null, "오늘 오후 3:12", null, "오늘 오전 9:00"]);
  assert.ok(sep.every((x) => x.dateHeader === null && x.clock === null), "iOS형은 구분줄만");
  // 화면 배선 — 시스템 줄 문구 0 · 판정 함수 사용.
  const page = readFileSync("src/components/MessengerChatRoom.tsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  assert.equal(page.includes("부터 문자 메시지가 도착했습니다"), false, "시스템 줄(주석 밖) 0");
  assert.ok(page.includes("smsTimeMarks(threadItems, index, threadTokens.timeStyle)"));
});