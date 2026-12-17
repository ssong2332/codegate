// §119(DECISIONS #234 · 사용자 결정 D-3 b) — 리포트 머리의 "이번 결말" 한 줄 입력. 리포트 생성 때 1회 계산해 스냅샷으로 남긴다.
//
// | If | Then |
// |---|---|
// | `flowVariantId` 부재(변형 도입 이전 세션) · 알 수 없는 ID · 다른 시나리오 ID | 없음(줄 0 — 무소급) |
// | 그 세션 종류(자가 · 챌린지)의 배정 풀에 루트 키가 1가지뿐 | 없음 — 고를 결말이 없는 칸에 "1가지" 문구는 정보가 아니다 |
// | 루트 키 ≥ 2 | `{ label: 배정 변형의 routeLabel, routeCount: 풀의 서로 다른 루트 키 수 }` |
//
// ⛔ 세션 **중**에는 이 값이 서버 밖으로 나가지 않는다 — 리포트는 세션이 끝난 뒤에만 만들어진다(설계 금지 X1의 범위를 "세션 중"으로
// 좁힌 #234). 변형 ID · 단계 · 수법 문면은 싣지 않는다(이름과 개수만).
import type { DifficultyLevel } from "../shared/difficulty";
import { findFlowVariant } from "../scenarios/flowVariants";
import { assignablePool } from "../scenarios/variantPool";

export type RouteSummary = { label: string; routeCount: number };

/**
 * 2026-12-17 브라우저 실 키 검증 — 시나리오 id는 같지만 소재가 다른 변형의 리포트 머리 제목(세션이 끝난 뒤 리포트에만 — X1 범위 밖).
 * 시나리오 카드(세션 전)는 변형을 모르므로 여기서 바뀌지 않는다. 표에 없는 변형 = 부재(시나리오 제목 그대로).
 */
const REPORT_TITLE_BY_VARIANT: Readonly<Record<string, string>> = {
  "fv-rdl8": "택배 재배송비 결제 스미싱(문자)",
};

export function resolveReportTitleOverride(session: { scenarioId: string; flowVariantId?: string }): string | undefined {
  const variant = findFlowVariant(session.flowVariantId);
  if (!variant || variant.scenarioId !== session.scenarioId) return undefined;
  return REPORT_TITLE_BY_VARIANT[variant.variantId];
}

export function resolveRouteSummary(session: {
  scenarioId: string;
  difficultyLevel: DifficultyLevel;
  flowVariantId?: string;
  challengeId?: string;
}): RouteSummary | undefined {
  const variant = findFlowVariant(session.flowVariantId);
  if (!variant || variant.scenarioId !== session.scenarioId) return undefined;
  const pool = assignablePool(session.scenarioId, session.difficultyLevel, session.challengeId);
  const routeCount = new Set(pool.map((v) => v.routeKey)).size;
  if (routeCount < 2) return undefined;
  return { label: variant.routeLabel, routeCount };
}
