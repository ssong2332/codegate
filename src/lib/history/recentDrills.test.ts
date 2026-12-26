// 방어 등급의 "늘었습니다" — 두 묶음(최근 5 · 그 앞 5)이 다 차고 실제로 늘었을 때만(사용자 결정 2026-12-26).
import test from "node:test";
import assert from "node:assert/strict";
import { recentDrills, type RecentDrill } from "./recentDrills.ts";
import { mapReportsToHistoryItems } from "./mapHistoryItems.ts";
import { dayLabel, monthDay } from "./when.ts";

/** 최신순 — h 먼저 끊음 · k 안 속음 · x 속음. */
const drills = (marks: string, day = "2026-12-20"): RecentDrill[] =>
  [...marks].map((m) => ({ createdAt: new Date(`${day}T10:00:00+09:00`), deceived: m === "x", hungUpFirst: m === "h" }));
const GREW = /늘었/;

test("늘었을 때만 늘었다고 한다 — 두 수를 함께 적는다", () => {
  const view = recentDrills(drills("hxhhx" + "xhxxk"));
  assert.match(view!.title, GREW);
  assert.equal(view!.lead + view!.strong + view!.tail, "최근 5번 중 3번 먼저 끊었습니다.그 앞 5번에는 1번.");
  assert.equal(recentDrills(drills("hxxxx" + "xxxxx"))!.tail, "그 앞 5번에는 없음.");
});

test("같거나 줄었으면 늘었다고 하지 않고 두 수를 그대로 적는다", () => {
  for (const [marks, before] of [["hhxxx" + "hhxxx", "2번"], ["hxxxx" + "hhhxx", "3번"]] as const) {
    const view = recentDrills(drills(marks))!;
    assert.doesNotMatch(view.title, GREW);
    assert.equal(view.tail, `그 앞 5번에는 ${before}.`);
  }
  const none = recentDrills(drills("kkxxx" + "hhxxx"))!;
  assert.equal(none.title, "최근 5번 가운데 2번은 속지 않았습니다");
  assert.equal(none.strong + none.tail, "최근 5번에는 먼저 끊은 일이 없습니다.그 앞 5번에는 2번.");
});

test("앞 묶음이 모자라거나, 값이 없던 때 · 날짜 모르는 리포트가 섞이면 견주지 않는다", () => {
  const short = recentDrills(drills("hhhhx" + "xxxx"))!;
  const old = recentDrills([...drills("hhhhx" + "xxxx"), ...drills("x", "2026-10-01")])!;
  const lost = recentDrills([...drills("hhhhx" + "xxxx"), { createdAt: null, deceived: true, hungUpFirst: false }])!;
  for (const view of [short, old, lost]) {
    assert.doesNotMatch(view.title, GREW);
    assert.equal(view.tail, "");
  }
});

test("문은 오래된 것부터 · 기록 0 = null · 첫 훈련의 말", () => {
  assert.deepEqual(recentDrills(drills("hxk"))!.drills.map((d) => d.deceived), [false, true, false]);
  assert.equal(recentDrills(drills("hx"))!.drills.at(-1)!.hungUpFirst, true);
  assert.equal(recentDrills([]), null);
  assert.equal(recentDrills(drills("x"))!.title, "속는 순간을 미리 겪어 봤습니다");
});

test("챌린지로 받은 체험은 세지 않고, 이름이 없으면 null이다", () => {
  const items = mapReportsToHistoryItems([
    { reportId: "a", sessionId: "a", wasDeceived: false, createdAt: null, challengeId: "ch", hungUpFirst: true },
    { reportId: "b", sessionId: "b", wasDeceived: true, createdAt: null },
  ]);
  assert.deepEqual(items.map((i) => [i.reportId, i.name, i.hungUpFirst]), [["b", null, false]]);
});

test("날짜 — 오늘 · 어제 · 그 밖, 올해가 아니면 연도", () => {
  const now = new Date(2026, 11, 25, 0, 5);
  assert.equal(dayLabel(new Date(2026, 11, 25, 0, 1), now), "오늘");
  assert.equal(dayLabel(new Date(2026, 11, 24, 23, 59), now), "어제");
  assert.equal(dayLabel(new Date(2026, 11, 23), now), "12월 23일");
  assert.equal(monthDay(new Date(2025, 11, 23), now), "2025년 12월 23일");
});
