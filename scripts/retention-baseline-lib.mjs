// 반복학습 · 완주 기획(docs/research/retention-and-completion-plan-2026-12.md 11절 PR-0) — 기준선 집계 순수 계산.
// 입력 = 최소 필드만 가진 행(uid · sessionId는 계산에만 쓰고 결과에 싣지 않는다). 출력 = 집계 숫자만(개인 식별값 0).
const DAY = 86_400_000;

/**
 * @param {{ sessionId: string, status: string, createdAtMs: number }[]} sessions 윈도 안에서 만든 세션
 * @param {{ sessionId: string, uid: string, createdAtMs: number }[]} reports 윈도 안에서 만든 리포트
 * @param {{ nowMs: number, windowDays?: number, revisitDays?: number }} opts
 */
export function computeBaseline(sessions, reports, { nowMs, windowDays = 30, revisitDays = 7 }) {
  const since = nowMs - windowDays * DAY;
  const ss = sessions.filter((s) => s.createdAtMs >= since && s.createdAtMs <= nowMs);
  const rs = reports.filter((r) => r.createdAtMs >= since && r.createdAtMs <= nowMs);
  const reportIds = new Set(rs.map((r) => r.sessionId));

  // created = 시작 전 사전 세션(통화 안 함) — 완주 분모에서 뺀다.
  const started = ss.filter((s) => s.status === "active" || s.status === "ended");
  const ended = started.filter((s) => s.status === "ended");
  const withReport = ended.filter((s) => reportIds.has(s.sessionId));
  const ratio = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 1000);

  // 재방문: 윈도 안 첫 리포트가 revisitDays 이상 지난 사용자(관찰 기간이 찼다) 중, 그 뒤 revisitDays 안에 리포트가 또 있는 비율.
  const byUid = new Map();
  for (const r of rs) {
    const a = byUid.get(r.uid);
    if (a) a.push(r.createdAtMs);
    else byUid.set(r.uid, [r.createdAtMs]);
  }
  let matured = 0;
  let returned = 0;
  for (const times of byUid.values()) {
    times.sort((a, b) => a - b);
    if (times[0] > nowMs - revisitDays * DAY) continue;
    matured += 1;
    if (times.slice(1).some((t) => t - times[0] <= revisitDays * DAY)) returned += 1;
  }

  return {
    windowDays,
    revisitDays,
    sessionsCreated: ss.length,
    started: started.length,
    ended: ended.length,
    endedWithReport: withReport.length,
    startToEndedRate: ratio(ended.length, started.length),
    endedToReportRate: ratio(withReport.length, ended.length),
    startToReportRate: ratio(withReport.length, started.length),
    reportUsers: byUid.size,
    maturedReportUsers: matured,
    revisitedUsers: returned,
    revisitRate: ratio(returned, matured),
  };
}
