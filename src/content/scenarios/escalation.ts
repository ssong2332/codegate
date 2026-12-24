// T194-a(docs/Architecture.md §84.4.1 · PRD AC-106 (i) · UX D-124) — 메신저 → 통화 전이 여부의 **(시나리오 × 난이도)
// 단일 술어**(클라 쪽). 서버 `functions/src/scenarios/escalation.ts`와 **같은 식**이며, 루트 테스트
// (`src/content/scenarios/escalation.test.ts`)가 전 시나리오 × 3난이도 × {자가 · 챌린지}에서 두 구현이 같은 값을 내는지 대조한다.
//
// ⛔ 화면이 `scenario.escalation` · `scenario.advancedEscalation`을 직접 읽지 않는다 — 이 파일만 읽는다(G580).
//   쓰는 곳: 난이도 화면(UX-025로 갈지 — D-124 ①) · 목소리 선택 진입 가드(UX-025) — 둘은 `needsVoiceSelect` · 메신저 셸의
//   시작 고지 열과 "전화로 확인" 버튼(D-124 ② — 둘이 같은 값). 2인 발송 목록 필터(`scenarios/messenger/page.tsx`)는 시나리오 단위
//   그대로다(§84.4.1 C-5 — 서버 챌린지 거부와 짝).
// ⚠️ 이 값은 **(시나리오 × 난이도)** 값이다 — 같은 난이도 안에서 어느 흐름이 배정됐는지와 무관하다(PRD AC-096 읽기 고지 4 ·
//   AC-106 (i)). 그 전제(같은 난이도의 허용 흐름은 통화 단계 유무가 같다)는 서버 테스트가 고정한다.
// ⚠️ 잎 모듈이다(타입 import만) — 루트 테스트 러너(`node --experimental-strip-types`)가 직접 불러온다.
import type { EscalationConfig, ScenarioDoc } from "./familyAccidentDeepvoice";

/** 술어가 읽는 메타 필드 2개만. */
export type EscalationMetaView = Pick<ScenarioDoc, "escalation" | "advancedEscalation" | "escalationCloneOnly">;

/**
 * (시나리오 × 난이도) → 전이 설정. `escalation`이 있으면 세 난이도 모두 그 값, 없으면 **고급에서만** `advancedEscalation`.
 * `level`은 원값을 받는다 — 서버 정규화(`normalizeDifficultyLevel`)는 정확히 `"advanced"`만 고급으로 확정하므로
 * (부재 · 오타 · enum 밖 = 중급) `level === "advanced"` 비교와 결과가 같다.
 */
export function resolveScenarioEscalation(
  meta: EscalationMetaView | null | undefined,
  level: unknown,
): EscalationConfig | undefined {
  if (!meta) return undefined;
  return meta.escalation ?? (level === "advanced" ? meta.advancedEscalation : undefined);
}

/**
 * 목소리 선택(UX-025)으로 가는가 — 통화로 이어지고 **거기서 고른 목소리가 그 통화에 쓰일 때만**.
 * `escalationCloneOnly`는 목소리 복제가 아니면 통화가 없으므로(아래 판정표 C1), 복제 선택지가 없는 본인 체험에서는 고를 이유가 없다.
 * `canClone` = 그 화면이 녹음 · 보관 목소리를 보여 주는가(`shouldShowCloneVoiceOptions`).
 */
export function needsVoiceSelect(meta: EscalationMetaView | null | undefined, level: unknown, canClone = false): boolean {
  return resolveScenarioEscalation(meta, level) !== undefined && (canClone || !meta?.escalationCloneOnly);
}

/** 세션(또는 세션 전 선택) 문서에서 술어가 읽는 값. */
export type EscalationSessionView = {
  scenarioId: string;
  difficultyLevel?: unknown;
  challengeId?: unknown;
};

/**
 * 세션 단위 전이 설정 — 2인 챌린지 수신자 세션은 **시나리오 단위 값 그대로**(PRD AC-106 (g) 기본값 — 챌린지에서는 현행 고급).
 */
export function resolveSessionEscalation(
  session: EscalationSessionView,
  catalog: Readonly<Record<string, EscalationMetaView>>,
): EscalationConfig | undefined {
  const meta = catalog[session.scenarioId];
  if (!meta) return undefined;
  if (typeof session.challengeId === "string" && session.challengeId.length > 0) return meta.escalation;
  return resolveScenarioEscalation(meta, session.difficultyLevel);
}

/** 판정표 C4 — 한 세션에서 메신저 → 통화로 넘어갈 수 있는 최대 횟수(시험의 정상 최대 2번 + 여유 1번). */
export const MAX_VOICE_ESCALATIONS = 3;

/**
 * ⭐ A2 ㉢(실기기 신고 2026-11-01 · 사용자 결정) — **지금 통화로 넘어가도 되는가**(실제 전환 지점 전용 — 요청 전이 · 자동 전이 · 대사 예고 전환 · 대화방 버튼).
 * 위 세션 술어(배정 풀 · 설치 화면 도달 · 단계 파생 · 화자 성별이 쓰는 (시나리오 × 난이도) 값)는 그대로 두고, `escalationCloneOnly` 시나리오만 아래 표로 거른다.
 * | # | If | Then |
 * |---|---|---|
 * | C1 | `escalationCloneOnly` ∧ 목소리 결정이 녹음 · 재사용(목소리 복제)이 아니다 | 전이 없음 |
 * | C2 | `escalationCloneOnly` ∧ 이미 한 번 메신저 → 통화로 넘어갔다 | 전이 없음(짧은 통화는 한 번) |
 * | C4 | 메신저 → 통화로 이미 `MAX_VOICE_ESCALATIONS`번 넘어갔다(모든 시나리오) | 전이 없음(저장소 감사 2026-11-17 · 사용자 결정 "최대 3번" — 전환 반복으로 유료 호출 · Live 토큰 무제한 차단) |
 * | C3 | 그 밖 | 세션 술어 그대로 |
 */
export function resolveTransitionNow(
  session: EscalationSessionView & {
    voiceSelectionSource?: unknown;
    channelHistory?: ReadonlyArray<{ from?: unknown; to?: unknown }>;
  },
  catalog: Readonly<Record<string, EscalationMetaView>>,
): EscalationConfig | undefined {
  const config = resolveSessionEscalation(session, catalog);
  if (!config) return undefined;
  const voiceEscalations = (session.channelHistory ?? []).filter((entry) => entry.from === "messenger" && entry.to === "voice").length;
  if (voiceEscalations >= MAX_VOICE_ESCALATIONS) return undefined; // C4
  if (!catalog[session.scenarioId]?.escalationCloneOnly) return config; // C3
  if (session.voiceSelectionSource !== "recorded" && session.voiceSelectionSource !== "reused") return undefined; // C1
  if (voiceEscalations > 0) return undefined; // C2
  return config;
}
