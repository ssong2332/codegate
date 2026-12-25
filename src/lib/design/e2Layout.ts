// 시안 E2 "큰 판 한 장씩"(UX D-141 · docs/Architecture.md §97) — 판 구조의 순수 규칙(렌더 · DOM 없음 → 단위 테스트 대상).
//

/** 시나리오 판 표시 — 묶음 제목이 이미 말하는 표면 이름을 제목 · 유형의 괄호에서 뺀다(판 한 장에 "카카오톡"이 네 번 나왔다). 데이터는 그대로다. */
export function withoutSurface(text: string): string {
  return text.replace(/\((?:카카오톡|문자)\)/, "").replace(/\((?:카카오톡|문자) /, "(");
}

/** 괄호 속 말이 같은 판의 다른 줄에 이미 있으면 그 괄호를 뺀다(제목 "기관 사칭(중대범죄수사청·금융감독원)" 아래 "중대범죄수사청·금융감독원 직원 사칭"). */
export function withoutRepeat(text: string, other: string): string {
  return text.replace(/\(([^)]+)\)/g, (paren, inner: string) => (other.includes(inner) ? "" : paren));
}

/** 첫 메시지 · 통화 첫마디 예시 — 카탈로그 첫 줄 그대로. 호칭을 고르기 전이므로 맨 앞 부름말("엄마, ")만 뺀다. */
export function firstMessageExample(line: string, addressTerms: readonly string[] = []): string {
  const term = addressTerms.find((t) => line.startsWith(`${t}, `));
  return term ? line.slice(term.length + 2) : line;
}

/** 리포트 큰 시계 표기 — 초 → `m:ss`(음수 · 소수는 0 · 내림). */
export function formatClock(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * 리포트 속은 순간 표기(`timeLabel` — 서버 `elapsedLabel()` = "101초 시점") → 초. 다른 꼴이면 null(시계를 그리지 않는다 —
 * 지어내지 않음). `functions/src/report/analyzeConversation.ts` elapsedLabel과 같은 꼴이어야 한다(G654).
 */
export function parseMomentSeconds(timeLabel: string | null | undefined): number | null {
  const m = typeof timeLabel === "string" ? timeLabel.trim().match(/^(\d+)초 시점$/) : null;
  return m ? Number(m[1]) : null;
}

/** 큰 시계 낭독용 — "1분 41초"("1:41"은 "1시 41분"으로 읽힐 수 있다). */
export function formatClockSpoken(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return m === 0 ? `${rest}초` : rest === 0 ? `${m}분` : `${m}분 ${rest}초`;
}

/** 시계 굴리기 곡선(ease-out cubic) — 진행률 p(0~1) → 표시 값 비율. */
export function clockEase(p: number): number {
  const t = Math.min(1, Math.max(0, p));
  return 1 - Math.pow(1 - t, 3);
}

/** 모션 수치(UX D-141 — motion.css 상한 ≤280ms · ≤8px의 **명시 예외**). 여기와 motion.css가 같은지 G646이 본다. */
export const E2_MOTION = {
  /** 판 확장(clip-path) */
  panelExpandMs: 380,
  /** 판 확장 뒤 덮개가 걷히는 시간 */
  panelFadeMs: 220,
  /** 서랍 곡선 */
  drawerEasing: "cubic-bezier(0.32, 0.72, 0, 1)",
  /** 순차 등장 상승 거리 · 시간 · 간격 */
  riseDistancePx: 22,
  riseMs: 380,
  riseStaggerMs: 50,
  /** 리포트 큰 시계 */
  clockMs: 1200,
  /** reduced-motion 대체(불투명도만) */
  reducedFadeMs: 160,
} as const;
