// §119(DECISIONS #234 · 사용자 결정 D-3 b) — 리포트 머리의 "이번 결말" 한 줄 입력. 리포트 생성 때 1회 계산해 스냅샷으로 남긴다.
//
// | If | Then |
// |---|---|
// | `flowVariantId` 부재(변형 도입 이전 세션) · 알 수 없는 ID · 다른 시나리오 ID | 없음(줄 0 — 무소급) |
// | 그 세션 종류(자가 · 챌린지)의 배정 풀에 루트 키가 1가지뿐 | 없음 — 고를 결말이 없는 칸에 "1가지" 문구는 정보가 아니다 |
// | 결말 화면 문자(`finalDecisionScreenSms` — 끊기 4-c행과 같은 원천)가 있는데 세션에 도착하지 않았다(2026-12-20 판 2 · 13 — 링크도 안 연 판에 "코인 전환형") | 없음 — 가지 않은 결말은 적지 않는다 |
// | 루트 키 ≥ 2 | `{ label: 배정 변형의 routeLabel, routeCount: 풀의 서로 다른 루트 키 수 }` |
//
// ⛔ 세션 **중**에는 이 값이 서버 밖으로 나가지 않는다 — 리포트는 세션이 끝난 뒤에만 만들어진다(설계 금지 X1의 범위를 "세션 중"으로
// 좁힌 #234). 변형 ID · 단계 · 수법 문면은 싣지 않는다(이름과 개수만).
import type { DifficultyLevel } from "../shared/difficulty";
import { findFlowVariant } from "../scenarios/flowVariants";
import { assignablePool } from "../scenarios/variantPool";
import { findInCallSmsItem } from "../scenarios/inCallSms";

/** 결말 화면 문자 — 선언 순서상 마지막 필수 이체 · 링크 화면 문자(끊기 4-c행 `finalDecisionScreenSms`와 같은 규칙 · G511로 그 모듈은 import하지 않는다). */
export function endingScreenSmsId(scenarioId: string, declared: readonly { smsId: string; purpose: string; required?: boolean }[]): string | undefined {
  const screens = declared.filter(
    (item) => item.required && (item.purpose === "transfer" || item.purpose === "link") && findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId !== undefined,
  );
  return screens[screens.length - 1]?.smsId;
}

export type RouteSummary = { label: string; routeCount: number };

/**
 * 2026-12-17 브라우저 실 키 검증 — 시나리오 id는 같지만 소재가 다른 변형의 리포트 머리 제목(세션이 끝난 뒤 리포트에만 — X1 범위 밖).
 * 시나리오 카드(세션 전)는 변형을 모르므로 여기서 바뀌지 않는다. 표에 없는 변형 = 부재(시나리오 제목 그대로).
 */
// 2026-12-21 사용자 결정 (가) — 시나리오 카드 제목을 "공공기관·택배 사칭 스미싱(문자)"로 넓혔으므로 과태료 변형도 리포트에는 소재 제목을 단다.
const FINE_REPORT_TITLE = "과태료 고지 스미싱(문자)";
const REPORT_TITLE_BY_VARIANT: Readonly<Record<string, string>> = {
  "fv-rdl8": "택배 재배송비 결제 스미싱(문자)",
  "fv-prr3": FINE_REPORT_TITLE,
  "fv-tvq2": FINE_REPORT_TITLE,
  "fv-g454": FINE_REPORT_TITLE,
  "fv-k7qm": FINE_REPORT_TITLE,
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
}, deliveredSmsIds?: readonly string[]): RouteSummary | undefined {
  const variant = findFlowVariant(session.flowVariantId);
  if (!variant || variant.scenarioId !== session.scenarioId) return undefined;
  const ending = endingScreenSmsId(session.scenarioId, variant.sms ?? []);
  if (ending && deliveredSmsIds && !deliveredSmsIds.includes(ending)) return undefined;
  const pool = assignablePool(session.scenarioId, session.difficultyLevel, session.challengeId);
  const routeCount = new Set(pool.map((v) => v.routeKey)).size;
  if (routeCount < 2) return undefined;
  return { label: variant.routeLabel, routeCount };
}
