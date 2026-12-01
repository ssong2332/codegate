// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §3) — ElevenLabs 목소리 id 표(잎 모듈 · import 0).
// 칸 배정 · 고르기는 `realtime/geminiProvider.ts` `pickElevenLabsVoiceId`(Chirp 칸과 같은 시나리오 키).
/**
 * 2026-12-01 메인 확인(무료 API 실측 200 OK) · Q10 사용자 결정 = **무료 요금제만**.
 * ⛔ Voice Library 공유 목소리(Harry Kim · Yohan Koo · Hana Im 등)는 무료 API에서 402 `paid_plan_required` — 넣지 말 것.
 * 무료에서 쓸 수 있는 것 = 계정 기본(premade) 목소리 · 계정이 직접 만든(목소리 디자인) 목소리뿐.
 * 남녀 각 1개라 모든 시나리오 칸이 같은 목소리 · 다통화 2번째 인물부터는 Chirp(판정표 EV2 · Q6).
 * 빈 목록 = 그 성별 후보 없음(`pickElevenLabsVoiceId` 판정표 EV0 — 모두 비면 서버가 늘 Chirp · `createSession` EL0).
 */
export const ELEVENLABS_VOICE_IDS: ElevenLabsVoiceIds = {
  male: ["Qth9SqHuJ1puUgByMJBP"], // "codegate-남-수사관" — 목소리 디자인 · 계정 소유 · 사용자 선택(2026-12-01 메인 확인 · 무료 API Flash v2.5 pcm_24000 첫 소리 중앙 0.19초)
  female: ["A62JosFZ7SuIuedWZbbv"], // "codegate-여-상담원" — 목소리 디자인으로 만든 계정 소유 목소리 · 사용자 선택(2026-12-01 메인 확인)
};
export type ElevenLabsVoiceIds = { male: readonly string[]; female: readonly string[] };
/** 판정표 EL0 — 하나라도 있으면 ElevenLabs를 고를 수 있다. */
export const elevenLabsVoicesConfigured = (ids: ElevenLabsVoiceIds = ELEVENLABS_VOICE_IDS): boolean => [...ids.male, ...ids.female].some(Boolean);
