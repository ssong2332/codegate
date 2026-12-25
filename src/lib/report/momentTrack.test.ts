// UX D-177 — 리포트 시간 막대: 끝 시각을 모르거나 어긋나면 그리지 않고, 붙은 시각은 겹치지 않게 아래 줄로 내린다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TAB_WIDTH_PCT, momentTrack, trackEndSeconds } from "./momentTrack.ts";

test("[D-177 T0] 버려진 통화를 서버가 나중에 정리한 시각은 끝으로 쓰지 않는다", () => {
  const base = 1_000_000;
  assert.equal(trackEndSeconds(base + 252_000, base + 235_000, base), 252);
  assert.equal(trackEndSeconds(base + 235_000 + 3 * 3600_000, base + 235_000, base), null, "3시간 뒤 정리");
  assert.equal(trackEndSeconds(undefined, base + 235_000, base), null);
  assert.equal(trackEndSeconds(base + 252_000, undefined, base), null);
});

test("[D-177 T1] 끝 시각 없음 · 읽지 못한 시각 · 끝보다 늦은 순간 · 순간 0 → 막대 0", () => {
  assert.equal(momentTrack([101], null), null);
  assert.equal(momentTrack([101], 0), null);
  assert.equal(momentTrack([101, null], 252), null);
  assert.equal(momentTrack([101, 253], 252), null);
  assert.equal(momentTrack([], 252), null);
});

test("[D-177 T2 · T3] 떨어져 있으면 표시 아래 · 가장자리는 안으로 민다 · 붙어 있으면 아래 줄로", () => {
  const apart = momentTrack([101, 214], 252)!;
  assert.deepEqual(apart.marks.map(Math.round), [40, 85]);
  assert.deepEqual(apart.tabs?.map(Math.round), [40, 85]);
  const edge = momentTrack([0, 252], 252)!;
  assert.deepEqual(edge.marks, [0, 100]);
  assert.deepEqual(edge.tabs, [TAB_WIDTH_PCT / 2, 100 - TAB_WIDTH_PCT / 2], "화면 밖으로 잘리지 않는다");
  assert.equal(momentTrack([101, 118, 214], 252)!.tabs, null, "글자가 겹친다");
});
