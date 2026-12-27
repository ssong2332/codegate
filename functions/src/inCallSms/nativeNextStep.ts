// 자체 음성 통화의 다음 할 일 — 화면을 마친 뒤의 단계는 지시문에 미리 적지 않고, 앱이 그 화면을 기록한 순간에만 알려 준다.
// 근거(실통화 고급 6판 · 2026-12-25 ~ 26): 통화 중간 되풀이 9곳 중 7곳이 화면을 마치기 전에 다음 단계 말을 꺼내고 그 단계에서 또 한 것이었다. 지시문의 "미리 꺼내지 않는다"로는 막지 못했다.
import { currentLegIndex } from "../callLegs/legPlan";
import { effectiveParticipantFacts } from "../callLegs/participantFacts";
import { characterNativeCall } from "../scenarios/characters";
import { findFlowVariant } from "../scenarios/flowVariants";
import { sessionCharacterAt } from "../scenarios/scammerCharacters";
import type { SessionDoc } from "../shared/types";
import { LANDING_SUBMITTED_SHORT_INSTRUCTION } from "./confirmResult";
import { isNativeVoiceCall } from "./toolGuidance";

/** 이 통화에서 `purpose` 문자의 화면을 마친 뒤 할 일. 자체 음성 통화가 아니거나 적어 둔 것이 없으면 undefined(= 종전 그대로). */
export function nativeStepAfter(session: SessionDoc, purpose: string | undefined): string | undefined {
  const variant = findFlowVariant(session.flowVariantId);
  if (!variant || (purpose !== "transfer" && purpose !== "link") || !isNativeVoiceCall(session)) return undefined;
  const leg = currentLegIndex(variant, session.relay);
  return characterNativeCall(sessionCharacterAt(session, leg, true)?.characterId, variant.variantId, leg, effectiveParticipantFacts(session)?.ageBand)?.after?.[purpose];
}

/** 화면 결과 지시(괄호로 끝남)의 끝에 할 일을 붙인다. 모자란 이체는 마저 받는 것이 먼저다. */
export function withNextStep(instruction: string, step: string | undefined): string {
  if (!step) return instruction;
  const lead = instruction === LANDING_SUBMITTED_SHORT_INSTRUCTION ? "상대가 더는 못 보낸다고 하면 조르지 말고 다음 할 일로 넘어간다. 그때의" : "이제부터의";
  return `${instruction.replace(/\)$/, "")} ${lead} 다음 할 일은 이것이 전부다. ${step})`;
}

/** 연결이 다시 맺어진 새 세션에 다시 알려 주는 문장. */
export const nextStepMemo = (step: string): string =>
  `(앱 확인: 앞 화면은 이미 확인됐다. 그 뒤에 할 일은 이것이 전부다. ${step} 이 가운데 이미 한 말은 다시 하지 않는다.)`;
