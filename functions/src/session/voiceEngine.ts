// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §2-1 · §5-3) — 훈련 전 고른 발화 모델(Chirp / ElevenLabs)의 서버 판정.
// 자격은 서버만 판정한다 — `users/{uid}.voicePremium`은 firestore.rules 클라 쓰기 허용 목록 밖(관리자만 켠다 · Q1).
//
// 판정표 EL(`createSession` · 판정 순서대로):
// | 행  | 조건                                                    | 결과 |
// | EL1 | 요청 `voiceEngine` 없음 · "chirp"                          | chirp(지금과 같음) |
// | EL2 | "elevenlabs" ∧ `voicePremium !== true`                    | 거절 `voice_engine_not_allowed`(조용히 바꾸지 않는다) |
// | EL3 | "elevenlabs" ∧ 유료 ∧ 메신저 채널                            | chirp(메신저는 음성 없음 · Q8) |
// | EL4 | "elevenlabs" ∧ 유료 ∧ 복제 목소리 시나리오                     | chirp(복제 통화 = GSV 그대로) |
// | EL0 | "elevenlabs" ∧ 유료 ∧ voice_id 미설정(상수가 모두 빈 값)          | chirp(TODO 메인 확인 — 무료 요금제는 라이브러리 목소리 API 불가) |
// | EL5 | "elevenlabs" ∧ 유료 ∧ 오늘 사용 ≥ 일일 상한(U2)                | 거절 `voice_engine_quota` |
// | EL6 | 그 밖                                                    | elevenlabs |
// | EL7 | 챌린지 참가자 세션                                           | chirp 고정(Q7) — 이 콜러블은 자가 세션만 만든다 · 통화 자격 쪽(`elevenLabsTtsFor`)이 한 번 더 막는다 |

export type TtsEngine = "chirp" | "elevenlabs";
export const VOICE_ENGINES: readonly TtsEngine[] = ["chirp", "elevenlabs"];
/** U2 — uid별 하루 ElevenLabs 글자 상한(Q12 ⭐ · 통화 8~20건 추정). */
export const EL_DAILY_CHAR_LIMIT = 20_000;

export type VoiceEngineDecision = { ok: true; engine: TtsEngine } | { ok: false; reason: "voice_engine_not_allowed" | "voice_engine_quota" };

export function decideVoiceEngine(input: {
  requested: unknown;
  premium: boolean;
  channel: unknown;
  cloneScenario: boolean;
  voiceIdsConfigured: boolean;
  dailyUsed: number;
}): VoiceEngineDecision {
  if (input.requested !== "elevenlabs") return { ok: true, engine: "chirp" }; // EL1
  if (!input.premium) return { ok: false, reason: "voice_engine_not_allowed" }; // EL2
  if (input.channel === "messenger" || input.cloneScenario || !input.voiceIdsConfigured) return { ok: true, engine: "chirp" }; // EL3 · EL4 · EL0
  if (input.dailyUsed >= EL_DAILY_CHAR_LIMIT) return { ok: false, reason: "voice_engine_quota" }; // EL5
  return { ok: true, engine: "elevenlabs" }; // EL6
}

/** U2 장부 문서 id — 한국 날짜(UTC+9) `yyyymmdd`. 시작 판정(`createSession`)과 더하기(`speechTts`)가 같은 함수를 쓴다. */
export function usageDayKey(nowMs: number): string {
  return new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
}
export const usageDocPath = (uid: string, nowMs: number): string => `users/${uid}/usage/${usageDayKey(nowMs)}`;

/** ET1 · ET2 · EL7 — 통화 자격에서 ElevenLabs를 쓰는가(세션 문서만 읽는다 · 클라 요청값 0). */
export function elevenLabsTtsFor(session: { ttsEngine?: unknown; challengeId?: unknown }): boolean {
  return session.ttsEngine === "elevenlabs" && !session.challengeId;
}
