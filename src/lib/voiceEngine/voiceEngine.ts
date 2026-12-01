// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §2-1 · Q3 · Q8) — 훈련 전 "사기범 목소리"(발화 모델) 선택지.
// 자격 판정은 서버만(`functions/src/session/voiceEngine.ts` 판정표 EL). 화면은 자기 사용자 문서를 읽어 선택지를 보일지만 정한다.
//
// 판정표 VO(선택지 표시):
// | 행  | 조건                                         | 결과 |
// | VO1 | `voicePremium !== true`                       | 안 보임(Q3 ⭐ — 잠긴 선택지 0) |
// | VO2 | 메신저 시나리오(Q8) · 복제 목소리 시나리오(EL4) · 챌린지 보내기(EL7) | 안 보임 |
// | VO3 | 그 밖                                          | 보임 · 기본 선택 = 기본 목소리(chirp) |

export type VoiceEngineChoice = "chirp" | "elevenlabs";

export function voiceEngineOptionVisible(input: { premium: boolean; channel?: string; voiceMode?: string; isSendMode: boolean }): boolean {
  if (input.premium !== true) return false; // VO1
  if (input.channel === "messenger" || input.voiceMode === "clone" || input.isSendMode) return false; // VO2
  return true; // VO3
}

export const VOICE_ENGINE_COPY = {
  label: "사기범 목소리",
  options: [
    { value: "chirp", title: "기본 목소리" },
    { value: "elevenlabs", title: "프리미엄 목소리" },
  ] as const,
  /** EL5 — 오늘 한도. 선택을 기본으로 되돌리고 다시 시작하게 한다. */
  quotaLine: "오늘 프리미엄 목소리 한도를 다 썼어요. 기본 목소리로 다시 시작해 주세요.",
  /** EL2 — 자격이 없어졌다(관리자가 끔 등). */
  notAllowedLine: "프리미엄 목소리를 쓸 수 없어요. 기본 목소리로 다시 시작해 주세요.",
};
export const VOICE_ENGINE_QUOTA_REASON = "voice_engine_quota";
export const VOICE_ENGINE_NOT_ALLOWED_REASON = "voice_engine_not_allowed";

/** 서버 거절 reason → 1줄(대상 밖 = null). */
export function voiceEngineErrorLine(reason: string | undefined): string | null {
  if (reason === VOICE_ENGINE_QUOTA_REASON) return VOICE_ENGINE_COPY.quotaLine;
  if (reason === VOICE_ENGINE_NOT_ALLOWED_REASON) return VOICE_ENGINE_COPY.notAllowedLine;
  return null;
}
