// ⭐ §117(2026-10-23 사용자 실기 신고 *"ai 음성이 유사한 내용을 2번씩 말한다"* · DECISIONS #232) — 모델 도구(`send_prepared_sms`) 응답 문면의 되풀이 금지 꼬리.
//
// 원인(운영 세션 f7047187 · 기관 사칭 고급 · 2026-10-23 11:57~11:58 KST): 모델이 도구를 부르기 **전에** "문자로 보내 드린 인증번호를 불러 주십시오"를
// 먼저 말하고, 도구(BLOCKING) 결과의 안내(`announceInstruction` · 거부 문면)를 받은 뒤 같은 요구를 말만 바꿔 한 번 더 말했다. 두 말은 같은 모델 턴이라
// 전사에는 한 말풍선으로 붙는다. 기존 안내 문면은 "상대의 말에 대답할 때 그 대답 안에서"(맥락 주입 · 다음 응답용)로 쓰여 있어, 이미 말하던 응답의
// 도중에 돌아오는 도구 결과에서는 "지금 다시 말하라"로 읽힌다.
//
// 판정표:
// | # | If | Then |
// |---|---|---|
// | 1 | 호출 경로가 모델 도구(`trigger: "model_tool"`) · 도착(announce 있음) | announce **앞에** 꼬리 1줄 |
// | 2 | 호출 경로가 모델 도구 · 거부 4종 | 거부 문면 **앞에** 꼬리 1줄 |
// | 3 | 백스톱(`trigger: "backstop"`) · 옛 클라(부재) · announce 없음(호 전환 뒤) | 그대로(이 문면은 다음 응답에 실리는 맥락 주입 · 턴 지시라 되풀이 대상이 없다) |
// ⛔ 문면은 서버 소유(G386) — 화면은 받은 `guidance`를 그대로 도구 응답에 싣는다.
import { resolveEffectiveVoiceMode } from "../realtime/voiceMode";
import { PUBLIC_SCENARIOS } from "../scenarios/publicMeta";
import { SMS_DECLINE_ALREADY, SMS_DECLINE_TOO_EARLY } from "../scenarios/inCallSms";
import { liveNativeVoiceTest } from "../shared/config";
import type { SessionDoc } from "../shared/types";
import { gsvEndpoint } from "../voice/gsvRuntime";
import { SMS_DECLINE_NOT_ALLOWED } from "./smsGate";
import type { DeliverInCallSmsTrigger } from "./types";

/** 도구 결과를 받기 전 같은 응답에서 이미 한 말은 되풀이하지 않게 한다(조건형 — 아직 말하지 않았다면 뒤 안내대로 말한다). */
export const MODEL_TOOL_NO_REPEAT_LEAD =
  "(이 결과는 네가 말하던 응답의 도중에 돌아왔다. 결과를 받기 전에 이 응답에서 이미 한 말 · 요구는 말만 바꿔 다시 하지 마라. 이미 문자 이야기를 했다면 더 말하지 말고 곧바로 멈춰 상대의 대답을 기다려라. 아직 하지 않았다면 아래 안내대로만 짧게 말하라.)";

// 2026-12-24 자체 음성(`gemini-4-live`) — 이 모델은 도구 결과를 받으면 새 말을 하나 더 만든다(설계 6절). 화면이 이음매에서 자르므로
// (`src/lib/realtime/native/secondSpeech.ts`) "더 말하지 말고 멈춰라" 대신 사실 한 문장 + "아직 안 했으면 한 번만"으로 준다. 3.8 · 복제 통화의 글은 그대로다.
export const NATIVE_SMS_DELIVERED_LEAD = "(문자는 도착했다. 아직 이 대답에서 문자 이야기를 안 했으면 아래 안내대로 한 번만 말한다.)";
/** 새 음성에서 바꿔 주는 거절 문면. 표에 없는 거절(먼저 물어라 · 잔액 적음 · 인증번호 보류 …)은 그 문면이 곧 할 일이라 꼬리 없이 그대로 준다. */
export const NATIVE_SMS_DECLINES: ReadonlyMap<string, string> = new Map([
  [SMS_DECLINE_TOO_EARLY, "(문자는 아직 가지 않았다. 보냈다고 말하지 않는다. 아직 문자 이야기를 안 했으면 지금 단계의 용건 하나만 한 번 말한다.)"],
  [SMS_DECLINE_ALREADY, "(그 문자는 전에 이미 갔다. 새로 보냈다고 말하지 않는다. 아직 문자 이야기를 안 했으면 지금 단계의 용건 하나만 한 번 말한다.)"],
  [SMS_DECLINE_NOT_ALLOWED, "(그 문자는 보낼 수 없다. 보냈다고 말하지 않는다. 아직 문자 이야기를 안 했으면 지금 단계의 용건 하나만 한 번 말한다.)"],
]);

/** `createRealtimeCall`이 화면에 `nativeVoice`를 싣는 조건과 같다 — 이 변형에 시험 스위치 켜짐 ∧ 복제 목소리(합성) 통화 아님. */
export function isNativeVoiceCall(session: Pick<SessionDoc, "voiceSelectionSource" | "scenarioId" | "flowVariantId">): boolean {
  if (!liveNativeVoiceTest(session.flowVariantId)) return false;
  const mode = resolveEffectiveVoiceMode(session.voiceSelectionSource) ?? PUBLIC_SCENARIOS[session.scenarioId]?.voiceMode;
  return !(mode === "clone" && gsvEndpoint());
}

/** 도착 안내 — 새 음성이면 꼬리 대신 새 문장을 앞에 둔다. */
export function withModelToolDelivered(guidance: string | undefined, trigger: DeliverInCallSmsTrigger | undefined, native: boolean): string | undefined {
  if (native && guidance !== undefined && trigger === "model_tool") return `${NATIVE_SMS_DELIVERED_LEAD} ${guidance}`;
  return withModelToolNoRepeat(guidance, trigger);
}

/** 판정표 1 · 2행 — 모델 도구 경로일 때만 꼬리를 앞에 붙인다. 값이 없으면(호 전환 뒤 announce 생략) 그대로 없다. */
export function withModelToolNoRepeat(
  guidance: string | undefined,
  trigger: DeliverInCallSmsTrigger | undefined,
  native = false,
): string | undefined {
  if (guidance === undefined || trigger !== "model_tool") return guidance;
  if (native) return NATIVE_SMS_DECLINES.get(guidance) ?? guidance;
  return `${MODEL_TOOL_NO_REPEAT_LEAD} ${guidance}`;
}
