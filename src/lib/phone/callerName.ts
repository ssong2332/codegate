// UX D-190 — 통화 화면 발신자 글자 크기. 긴 이름 · 번호를 말줄임으로 자르지 않고 한 줄에 들어갈 때까지 줄인다(최소 22px — 그래도 길면 두 줄).
// ⚠️ 추정: 실제 전화 앱이 줄이는지 흘리는지는 자료가 엇갈린다(실기 녹화로 확인).

/** 글자 폭(em) — 한글 1 · 그 밖(숫자 · 영문 · 기호) 0.62. 굵은 글씨 기준 넉넉하게 잡았다. */
export function callerNameEm(label: string): number {
  return [...label].reduce((sum, ch) => sum + (/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/.test(ch) ? 1 : ch === " " ? 0.3 : 0.62), 0);
}

/** CSS `font-size` — 화면 폭(최대 430px)에서 좌우 여백 48px을 뺀 폭에 맞춘다. */
export function callerNameFontSize(label: string, basePx: number): string {
  return `clamp(22px, calc((min(100vw, 430px) - 48px) / ${callerNameEm(label).toFixed(2)}), ${basePx}px)`;
}
