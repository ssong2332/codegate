// 기록 화면들의 날짜 표기(UX D-178) — 내 기록 · 보낸 훈련 · 방어 등급이 같은 꼴을 쓴다.

/** "12월 24일" — 올해가 아니면 연도를 붙인다. */
export function monthDay(date: Date, now: Date): string {
  const year = date.getFullYear() === now.getFullYear() ? "" : `${date.getFullYear()}년 `;
  return `${year}${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** "오늘" · "어제" · 그 밖은 `monthDay`. */
export function dayLabel(date: Date, now: Date): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  return days === 0 ? "오늘" : days === 1 ? "어제" : monthDay(date, now);
}

/** "오후 3:12". */
export function timeOfDay(date: Date): string {
  return date.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}
