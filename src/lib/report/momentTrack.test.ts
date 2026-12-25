// UX D-177 — 리포트 시간 막대: 끝 시각을 모르거나 어긋나면 그리지 않고, 붙은 시각은 겹치지 않게 아래 줄로 내린다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { momentTrack, trackEndSeconds } from "./momentTrack.ts";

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

test("[D-177 T2] 떨어져 있으면 표시 바로 아래 · 가장자리는 안으로 민다", () => {
  const apart = momentTrack([101, 214], 252)!;
  assert.deepEqual(apart.marks.map(Math.round), [40, 85]);
  assert.deepEqual(apart.tabs?.map(Math.round), [40, 85]);
  const edge = momentTrack([0, 252], 252)!;
  assert.deepEqual(edge.marks, [0, 100]);
  assert.deepEqual(edge.tabs?.map(Math.round), [9, 91], "화면 밖으로 잘리지 않는다");
});

test("[D-177 T2] 2026-12-25 운영 확인 — 붙어 있는 시각도 겹치지 않고 제 표시 가까이에 선다", () => {
  // [순간(초), 끝(초), 표시에서 밀려도 되는 거리(%)]
  const cases: [number[], number, number][] = [
    [[90, 150], 350, 1], // 1:30 · 2:30 — 종전에는 2:30이 1:30 표시 아래에 있었다
    [[109, 120, 135, 148], 200, 17], // 1:49 ~ 2:28 — 종전에는 네 시각이 모두 왼쪽 끝에 몰렸다
    [[2, 5, 8], 300, 42], // 시작에 몰림
    [[290, 295, 299], 300, 42], // 끝에 몰림
    [[610, 700, 790], 800, 30], // 10분이 넘는 시각(넓은 칸 셋이 오른쪽 끝에 몰림)
  ];
  for (const [seconds, end, limit] of cases) {
    const { marks, tabs, tabWidth } = momentTrack(seconds, end)!;
    assert.ok(tabs, String(seconds));
    tabs.forEach((t, i) => {
      assert.ok(t >= tabWidth / 2 - 1e-9 && t <= 100 - tabWidth / 2 + 1e-9, `${seconds} 화면 안`);
      if (i > 0) assert.ok(t - tabs[i - 1] >= tabWidth - 1e-9, `${seconds} 겹침 0`);
      assert.ok(Math.abs(t - marks[i]) <= limit, `${seconds}[${i}] ${t} ↔ ${marks[i]}`);
    });
  }
});

test("[D-177 T3] 한 줄에 다 못 들어가면 아래 줄로", () => {
  assert.ok(momentTrack([10, 20, 30, 40, 50], 252)!.tabs);
  assert.equal(momentTrack([10, 20, 30, 40, 50, 60], 252)!.tabs, null);
  assert.equal(momentTrack([10, 20, 30, 40, 610], 700)!.tabs, null);
});
