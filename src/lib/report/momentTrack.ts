// 리포트 맨 위 시간 막대(UX D-177) — 통화(대화) 시작부터 끝까지의 선 위에 속은 순간을 표시한다. 순수 함수 · import 0.
//
// | # | 조건 | 결과 |
// |---|---|---|
// | T0 | 끝 시각이 마지막 말보다 2분 넘게 뒤다 · 남은 말이 없다 | 끝을 모르는 것으로 본다 — 버려진 통화는 서버가 몇 시간 뒤 정리하며 그때를 끝 시각으로 적는다(`endStaleSessions`) |
// | T1 | 끝 시각을 모른다 · 순간의 시각 표기를 못 읽는다 · 순간이 끝보다 늦다(서버 시각 차이) | `null` — 막대를 그리지 않는다(지어내지 않음) |
// | T2 | 시각 글자 칸이 모두 한 줄에 들어간다 | 시각을 표시 아래에(`tabs`). 겹치면 겹친 것끼리 한 덩어리로 벌리고(덩어리의 가운데는 그대로) 가장자리에서는 안으로 민다 — 밀린 시각은 화면이 줄로 표시와 잇는다 |
// | T3 | 한 줄에 다 못 들어간다(1:49 꼴 6곳 · 12:34 꼴이 있으면 5곳부터) | `tabs: null` — 시각은 아래 줄에 차례로 늘어놓는다(글자가 겹치지 않게) |

/** 시각 글자 칸 폭(%) — 360px 화면의 막대 316px에서 55px(누르는 칸) · 10분이 넘으면 66px("12:34"). */
const TAB_PCT = 17.5;
const LONG_TAB_PCT = 21;

export type MomentTrack = { marks: number[]; tabs: number[] | null; tabWidth: number };

const MAX_SILENT_END_MS = 2 * 60 * 1000;

/** 대화가 끝난 시각(초). 믿을 수 없으면 null(T0). */
export function trackEndSeconds(endedAtMs: number | undefined, lastLineMs: number | undefined, baseMs: number): number | null {
  if (endedAtMs === undefined || lastLineMs === undefined || endedAtMs - lastLineMs > MAX_SILENT_END_MS) return null;
  return Math.floor((endedAtMs - baseMs) / 1000);
}

/** `seconds` = 시간순으로 놓인 순간들의 시각(초). `measuredTabPct` = 화면에서 잰 칸 폭(% — 복도 `Hall`), 없으면 360px 기준값. */
export function momentTrack(
  seconds: readonly (number | null)[],
  endSeconds: number | null,
  measuredTabPct?: number,
): MomentTrack | null {
  if (endSeconds === null || endSeconds <= 0 || seconds.length === 0) return null; // T1
  const marks: number[] = [];
  for (const s of seconds) {
    if (s === null || s > endSeconds) return null; // T1
    marks.push((s / endSeconds) * 100);
  }
  const tabWidth = measuredTabPct ?? (seconds.some((s) => s !== null && s >= 600) ? LONG_TAB_PCT : TAB_PCT);
  if (marks.length * tabWidth > 100) return { marks, tabs: null, tabWidth }; // T3
  // T2 — 칸 폭만큼 미리 뺀 자리(m - i × 폭)가 뒤로 가면 겹친 것이다. 겹친 이웃은 평균 자리로 묶는다.
  const groups: { sum: number; count: number }[] = [];
  marks.forEach((m, i) => {
    let group = { sum: m - i * tabWidth, count: 1 };
    for (let prev = groups.at(-1); prev && prev.sum / prev.count > group.sum / group.count; prev = groups.at(-1)) {
      group = { sum: prev.sum + group.sum, count: prev.count + group.count };
      groups.pop();
    }
    groups.push(group);
  });
  const last = 100 - tabWidth / 2 - (marks.length - 1) * tabWidth;
  const starts = groups.flatMap((g) => Array<number>(g.count).fill(Math.min(last, Math.max(tabWidth / 2, g.sum / g.count))));
  return { marks, tabs: starts.map((start, i) => start + i * tabWidth), tabWidth };
}
