// 반복학습 · 완주 기획 9.4 · 10.4절(PR-7) — 리포트 맨 위 "이번 훈련 결과" 카드의 표시 판정(순수 함수 · 서버 · 저장 0).
// 값은 기존 리포트 필드(`tacticsUsed` · `deceivedMoments`)에서만 계산한다 — 새 저장 필드 0.
//
// | 행 | 조건(위에서 먼저 매치) | 카드 | 다음 할 일 1개 |
// |---|---|---|---|
// | C1 | 리포트 준비 중 | `pending`(LoadingStatus "결과를 정리하고 있어요") | 없음 |
// | C2 | 리포트 오류 | 숨김 | 없음 |
// | C3 | m = 0(수법 0 — 0턴 종료 등) 또는 참가자 답 0 | 숨김(기존 0턴 · 답 0 문구가 담당) | 없음 |
// | C4 | 2인 챌린지 받는 분 · 강제 해설 전 | 숨김(AC-042 — `resolveRewindEntry`와 같은 조건) | 없음 |
// | C5 | 속은 순간 k ≥ 1 | "막아낸 수법 n / m" · "속을 뻔한 순간 k번" | "그 순간 다시 답해 보기"(되감기 available일 때만) |
// | C6 | 속은 순간 0 | "막아낸 수법 m / m" · "시도된 수법을 모두 막아내셨어요" | "다른 수법도 훈련해 보기"(`/scenarios`) |
//
// ⚠️ 기획 9.4 표는 챌린지 행(C4)이 맨 아래지만 "위에서 먼저 매치"라 C5 · C6이 먼저 잡으면 도달 불가 — 의도(AC-042 순서 보호)대로 C5 앞에 둔다.
// ⚠️ C3의 "참가자 답 0"은 표에 없던 경우다 — 답 0 리포트는 "끝까지 지켰어요"조차 말하지 않는 화면(`isUnansweredReport`)이라 "모두 막아내셨어요"와 모순된다. 숨기는 쪽으로 보수 처리(결정 요청).
// ⛔ 문구 금지: "n점" · 등급 · 백분율 · "완벽" · "이제 안전"(OQ-5 미정 · X7).

/** `rewind/rewindEntry.ts`의 `resolveRewindEntry` 모양 — 이 파일은 잎 모듈(상대 import 0)이라 호출부가 같은 함수를 넘긴다. */
export type RewindResolver = (input: {
  reportStatus: "pending" | "ready" | "error";
  deceivedMomentCount: number;
  isChallengeSession: boolean;
  afterForcedReplay: boolean;
}) => "hidden" | "pending" | "available";

export type ResultCardInput = {
  reportStatus: "pending" | "ready" | "error";
  /** 리포트 `tacticsUsed` — 시도된 수법 라벨. */
  tacticsUsed: readonly string[];
  /** 리포트 `deceivedMoments` — 길이 = k, 각 `tactic` = 속은 수법 라벨(옛 리포트는 목록에 없을 수 있다). */
  deceivedMoments: readonly { tactic?: string | null }[];
  isChallengeSession: boolean;
  afterForcedReplay: boolean;
  /** `isUnansweredReport` 결과 — 속지 않았고 참가자 답이 0. */
  unanswered: boolean;
};

export type ResultCardView =
  | { kind: "hidden" }
  | { kind: "pending"; label: string }
  | {
      kind: "result";
      /** m — 시도된 수법 수. */
      total: number;
      /** n — 막아낸 수법 수. */
      blocked: number;
      /** k — 속을 뻔한 순간 수. */
      moments: number;
      headline: string;
      /** 스크린리더용 — 화면의 "n / m"을 풀어 읽는다. */
      spokenHeadline: string;
      detail: string;
      next: { kind: "rewind" | "scenarios"; label: string } | null;
    };

export const RESULT_CARD_TITLE = "이번 훈련 결과";
export const RESULT_CARD_PENDING = "결과를 정리하고 있어요";
export const RESULT_CARD_ALL_BLOCKED = "시도된 수법을 모두 막아내셨어요";
export const RESULT_CARD_NEXT_REWIND = "그 순간 다시 답해 보기";
export const RESULT_CARD_NEXT_SCENARIOS = "다른 수법도 훈련해 보기";

const distinct = (labels: readonly (string | null | undefined)[]): string[] => [
  ...new Set(labels.map((l) => l?.trim() ?? "").filter((l) => l !== "")),
];

/**
 * 10.4절 산정 — m = 서로 다른 시도 라벨 수, n = m − (속은 수법 중 시도 목록에 있는 것의 수).
 * AC-083 모순 방지 불변식(시험으로 고정): 0 ≤ n ≤ m, k = 0이면 n = m, k ≥ 1이면 n ≤ m − 1
 * (옛 리포트처럼 속은 수법 라벨이 시도 목록에 없어도 "속은 순간이 있는데 전부 막아냄"이 나오지 않는다).
 */
export function resultCounts(
  tacticsUsed: readonly string[],
  deceivedMoments: readonly { tactic?: string | null }[],
): { total: number; blocked: number; moments: number } {
  const used = distinct(tacticsUsed);
  const moments = deceivedMoments.length;
  const total = used.length;
  const deceivedInUsed = distinct(deceivedMoments.map((m) => m.tactic)).filter((t) => used.includes(t)).length;
  let blocked = Math.max(0, total - deceivedInUsed);
  if (moments === 0) blocked = total;
  else if (total > 0) blocked = Math.min(blocked, total - 1);
  return { total, blocked, moments };
}

export function resolveResultCard(input: ResultCardInput, resolveRewindEntry: RewindResolver): ResultCardView {
  if (input.reportStatus === "pending") return { kind: "pending", label: RESULT_CARD_PENDING }; // C1
  if (input.reportStatus === "error") return { kind: "hidden" }; // C2
  const { total, blocked, moments } = resultCounts(input.tacticsUsed, input.deceivedMoments);
  if (total === 0 || input.unanswered) return { kind: "hidden" }; // C3
  // C4 — 되감기 진입점과 같은 판정(`resolveRewindEntry` 첫 행)을 그대로 빌린다: 속은 순간 1건으로 물으면 챌린지 보호만 hidden을 만든다.
  const protectedByChallenge =
    resolveRewindEntry({
      reportStatus: "ready",
      deceivedMomentCount: 1,
      isChallengeSession: input.isChallengeSession,
      afterForcedReplay: input.afterForcedReplay,
    }) === "hidden";
  if (protectedByChallenge) return { kind: "hidden" };

  const headline = `막아낸 수법 ${blocked} / ${total}`;
  const spokenHeadline = `막아낸 수법 ${total}개 중 ${blocked}개`;
  if (moments >= 1) {
    const rewind = resolveRewindEntry({
      reportStatus: "ready",
      deceivedMomentCount: moments,
      isChallengeSession: input.isChallengeSession,
      afterForcedReplay: input.afterForcedReplay,
    });
    return {
      kind: "result",
      total,
      blocked,
      moments,
      headline,
      spokenHeadline,
      detail: `속을 뻔한 순간 ${moments}번 — 아래에서 짚어 드려요`, // C5
      next: rewind === "available" ? { kind: "rewind", label: RESULT_CARD_NEXT_REWIND } : null,
    };
  }
  return {
    kind: "result",
    total,
    blocked,
    moments,
    headline,
    spokenHeadline,
    detail: RESULT_CARD_ALL_BLOCKED, // C6
    next: { kind: "scenarios", label: RESULT_CARD_NEXT_SCENARIOS },
  };
}

// 디자인 평가 Q1 — 리포트에서 주(남색) 버튼은 **하나만**이다. 위에서 먼저 매치:
// | 행 | 조건 | 주 버튼 | 나머지 |
// |---|---|---|---|
// | P1 | 결과 카드에 다음 할 일이 있다(C5 되감기 available · C6) | `card` — 카드 안 "다음 할 일" 버튼 | 아래 되감기 · 다른 시나리오 = 보조 |
// | P2 | 카드 없음(C1 ~ C4) · 되감기 available | `rewind` — 아래 "그 순간 다시 해보기" | 다른 시나리오 = 보조 |
// | P3 | 카드 없음 · 되감기 없음 | `scenarios` — 아래 "다른 시나리오 훈련하기" | — |
export type ReportPrimaryAction = "card" | "rewind" | "scenarios";

export function reportPrimaryAction(card: ResultCardView, rewindAvailable: boolean): ReportPrimaryAction {
  if (card.kind === "result" && card.next !== null) return "card"; // P1
  if (rewindAvailable) return "rewind"; // P2
  return "scenarios"; // P3
}
