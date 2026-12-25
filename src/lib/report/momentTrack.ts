// 리포트 맨 위 시간 막대(UX D-177) — 통화(대화) 시작부터 끝까지의 선 위에 속은 순간을 표시한다. 순수 함수 · import 0.
//
// | # | 조건 | 결과 |
// |---|---|---|
// | T0 | 끝 시각이 마지막 말보다 2분 넘게 뒤다 · 남은 말이 없다 | 끝을 모르는 것으로 본다 — 버려진 통화는 서버가 몇 시간 뒤 정리하며 그때를 끝 시각으로 적는다(`endStaleSessions`) |
// | T1 | 끝 시각을 모른다 · 순간의 시각 표기를 못 읽는다 · 순간이 끝보다 늦다(서버 시각 차이) | `null` — 막대를 그리지 않는다(지어내지 않음) |
// | T2 | 표시 사이가 시각 글자 폭보다 넓다 | 시각을 표시 바로 아래에(`tabs` = 가장자리에서 잘리지 않게 안으로 민 자리) |
// | T3 | 표시가 서로 붙어 있다 | `tabs: null` — 시각은 아래 줄에 차례로 늘어놓는다(글자가 겹치지 않게) |

/** 시각 글자 칸 폭(%) — 360px 화면의 막대 316px에서 약 76px. */
export const TAB_WIDTH_PCT = 24;

export type MomentTrack = { marks: number[]; tabs: number[] | null };

const MAX_SILENT_END_MS = 2 * 60 * 1000;

/** 대화가 끝난 시각(초). 믿을 수 없으면 null(T0). */
export function trackEndSeconds(endedAtMs: number | undefined, lastLineMs: number | undefined, baseMs: number): number | null {
  if (endedAtMs === undefined || lastLineMs === undefined || endedAtMs - lastLineMs > MAX_SILENT_END_MS) return null;
  return Math.floor((endedAtMs - baseMs) / 1000);
}

/** `seconds` = 시간순으로 놓인 순간들의 시각(초). */
export function momentTrack(seconds: readonly (number | null)[], endSeconds: number | null): MomentTrack | null {
  if (endSeconds === null || endSeconds <= 0 || seconds.length === 0) return null; // T1
  const marks: number[] = [];
  for (const s of seconds) {
    if (s === null || s > endSeconds) return null; // T1
    marks.push((s / endSeconds) * 100);
  }
  const half = TAB_WIDTH_PCT / 2;
  const tabs = marks.map((m) => Math.min(100 - half, Math.max(half, m)));
  const apart = tabs.every((t, i) => i === 0 || t - tabs[i - 1] >= TAB_WIDTH_PCT);
  return { marks, tabs: apart ? tabs : null }; // T2 · T3
}
