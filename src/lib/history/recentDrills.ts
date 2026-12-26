// 방어 등급 첫머리(UX D-178 · 사용자 결정 2026-12-26) — "최근 5번 중 몇 번 먼저 끊었나"와 그 앞 5번을 실제로 센다.
//
// | 최근 묶음에서 먼저 끊음 | 앞 5번 | 말 |
// |---|---|---|
// | 1번 이상 | 다 찼고 더 적음 | "먼저 전화를 끊는 일이 늘었습니다" — "늘었습니다"는 이 줄뿐이다 |
// | 1번 이상 | 다 찼고 같거나 더 많음 | 두 수를 그대로(늘었다고 하지 않는다) |
// | 1번 이상 | 모자람 · 모름 | 최근 수만 |
// | 0번 | 다 찼고 1번 이상 | 안 속은 횟수 + 앞 5번의 수(줄었다는 사실) |
// | 0번 | 그 밖 | 안 속은 횟수 |

export const RECENT_COUNT = 5;

/**
 * 먼저 끊음(`reports.participantHangup`)은 2026-11-07에 생겼다. 그 전 리포트에는 값이 없어 0번으로 잘못 읽힌다 — 이 시각 전이거나 날짜를 모르는
 * 리포트가 섞인 앞 묶음은 견주지 않는다.
 */
// shortcut: 서버 배포 시각을 확인하지 못해 커밋 이틀 뒤로 잡은 추정값이다. 배포 기록을 찾으면 그 시각으로 바꾼다.
export const HANGUP_RECORDED_SINCE_MS = Date.parse("2026-11-09T00:00:00+09:00");

export type RecentDrill = { createdAt: Date | null; deceived: boolean; hungUpFirst: boolean };

export type RecentDrills<T extends RecentDrill> = {
  /** 최근 5번까지 — **오래된 것부터**(화면의 문 순서). */
  drills: T[];
  title: string;
  /** 제목 아래 한 줄 — strong만 굵게. 빈 문자열이면 그 조각이 없다. */
  lead: string;
  strong: string;
  tail: string;
};

/** @param items 최신순. 비어 있으면 null. */
export function recentDrills<T extends RecentDrill>(items: readonly T[]): RecentDrills<T> | null {
  if (items.length === 0) return null;
  const recent = items.slice(0, RECENT_COUNT);
  const previous = items.slice(RECENT_COUNT, RECENT_COUNT * 2);
  const n = recent.length;
  const hung = recent.filter((d) => d.hungUpFirst).length;
  const kept = recent.filter((d) => !d.deceived).length;
  const known = [...recent, ...previous].every((d) => d.createdAt !== null && d.createdAt.getTime() >= HANGUP_RECORDED_SINCE_MS);
  const before = previous.length === RECENT_COUNT && known ? previous.filter((d) => d.hungUpFirst).length : null;
  const say = (title: string, lead = "", strong = "", tail = "") => ({ drills: [...recent].reverse(), title, lead, strong, tail });

  if (hung > 0) {
    if (items.length === 1) return say("먼저 전화를 끊었습니다", "첫 훈련에서 요구에 응하기 전에 끊었습니다.");
    return say(
      before !== null && before < hung ? "먼저 전화를 끊는 일이 늘었습니다" : "먼저 전화를 끊었습니다",
      `최근 ${n}번 중 `,
      `${hung}번 먼저 끊었습니다.`,
      before === null ? "" : `그 앞 5번에는 ${before === 0 ? "없음" : `${before}번`}.`,
    );
  }
  const fewer: [string, string, string] = before ? ["", "최근 5번에는 먼저 끊은 일이 없습니다.", `그 앞 5번에는 ${before}번.`] : ["", "", ""];
  if (kept > 0) return say(items.length === 1 ? "첫 훈련에서 속지 않았습니다" : `최근 ${n}번 가운데 ${kept}번은 속지 않았습니다`, ...fewer);
  if (items.length === 1) return say("속는 순간을 미리 겪어 봤습니다");
  return before ? say(`최근 ${n}번은 모두 속은 채 끝났습니다`, ...fewer) : say(`최근 ${n}번은 모두 속은 채 끝났습니다`, "아래 훈련부터 다시 해 보세요.");
}
