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
/**
 * U2 — uid별 하루 ElevenLabs 글자 상한. Q10 무료 요금제 = 계정 전체 월 10,000크레딧 · Flash v2.5 글자당 0.5크레딧 → 월 약 20,000자
 * (통화 8~20건 · 추정)라 한 사람이 하루에 계정 한도를 다 쓰지 않게 작게(통화 1~3건). 계정 한도 소진은 speechTts EF7이 Chirp로 메운다.
 */
export const EL_DAILY_CHAR_LIMIT = 3_000;

export type VoiceEngineDecision = { ok: true; engine: TtsEngine } | { ok: false; reason: "voice_engine_not_allowed" | "voice_engine_quota" };

export function decideVoiceEngine(input: {
  requested: unknown;
  premium: boolean;
  channel: unknown;
  cloneScenario: boolean;
  voiceIdsConfigured: boolean;
  dailyUsed: unknown;
}): VoiceEngineDecision {
  if (input.requested !== "elevenlabs") return { ok: true, engine: "chirp" }; // EL1
  if (!input.premium) return { ok: false, reason: "voice_engine_not_allowed" }; // EL2
  if (input.channel === "messenger" || input.cloneScenario || !input.voiceIdsConfigured) return { ok: true, engine: "chirp" }; // EL3 · EL4 · EL0
  if (!elDailyUnderLimit(input.dailyUsed)) return { ok: false, reason: "voice_engine_quota" }; // EL5
  return { ok: true, engine: "elevenlabs" }; // EL6
}

/** U2 장부 문서 id — 한국 날짜(UTC+9) `yyyymmdd`. 시작 판정(`createSession`)과 더하기(`speechTts`)가 같은 함수를 쓴다. */
export function usageDayKey(nowMs: number): string {
  return new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
}
/** U2 장부 필드 이름(시작 판정 · 발급 판정 · 더하기가 같은 상수를 쓴다 — 오타가 상한을 조용히 끄지 않게). */
export const EL_USAGE_FIELD = "elChars";
/** EL5 · ET5 — 오늘 사용(장부 값)이 상한 미만인가. 숫자가 아니면 0으로 본다(문서 없음 = 오늘 처음). */
export function elDailyUnderLimit(used: unknown): boolean {
  const n = typeof used === "number" ? used : 0;
  return n < EL_DAILY_CHAR_LIMIT;
}
export const usageDocPath = (uid: string, nowMs: number): string => `users/${uid}/usage/${usageDayKey(nowMs)}`;

// 통화 자격(`createRealtimeCall`) 판정표 ET:
// | ET1 | 세션 `ttsEngine` 부재 · chirp                 | 지금 그대로(토큰 engine 0) |
// | ET2 | elevenlabs ∧ 이 통화 · 레그 voice_id 있음(EV) ∧ 오늘 사용 < 상한 | 토큰에 엔진 필드 봉인 |
// | ET5 | elevenlabs인데 오늘 사용 ≥ 상한 · 장부 읽기 실패        | Chirp 토큰(통화는 그대로) |
// | EL7 | 챌린지 참가자 세션                             | Chirp |
/** ET1 · ET2 · EL7 — 통화 자격에서 ElevenLabs를 쓰는가(세션 문서만 읽는다 · 클라 요청값 0). */
export function elevenLabsTtsFor(session: { ttsEngine?: unknown; challengeId?: unknown }): boolean {
  return session.ttsEngine === "elevenlabs" && !session.challengeId;
}
