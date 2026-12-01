// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §3) — ElevenLabs 목소리 id 표(잎 모듈 · import 0).
// 칸 배정 · 고르기는 `realtime/geminiProvider.ts` `pickElevenLabsVoiceId`(Chirp 칸과 같은 시나리오 키).
/**
 * 2026-12-01 메인 확인(무료 API 실측 200 OK) · Q10 사용자 결정 = **무료 요금제만**.
 * ⛔ Voice Library 공유 목소리(Harry Kim · Yohan Koo · Hana Im 등)는 무료 API에서 402 `paid_plan_required` — 넣지 말 것.
 * 무료에서 쓸 수 있는 것 = 계정 기본(premade) 목소리 · 계정이 직접 만든(목소리 디자인) 목소리뿐.
 * 사용자 결정 "둘 다 후보로" — 성별마다 계정 소유(목소리 디자인) + premade 후보 풀. 세션마다 sessionId 해시로 돌린 순서(Chirp 칸과 같은 방식) ·
 * 다통화는 같은 성별 인물끼리 겹치지 않게 slot 번째 · 후보 수보다 인물이 많으면 그 인물부터 Chirp(판정표 EV2 · Q6).
 * 2026-12-01 메인 확인: 7개 모두 무료 API Flash v2.5 `language_code: "ko"` 합성 200 OK(premade 첫 소리 0.19~0.45초 · 첫 호출만 느림) · pcm_24000 스트리밍 10회 200 OK.
 * 빈 목록 = 그 성별 후보 없음(`pickElevenLabsVoiceId` 판정표 EV0 — 모두 비면 서버가 늘 Chirp · `createSession` EL0).
 */
export const ELEVENLABS_VOICE_IDS: ElevenLabsVoiceIds = {
  male: [
    "O0vfNb89mnHJ9WzjevXh", // "codegate-남-검찰수사관" — 목소리 디자인(40대) · 계정 소유 · 사용자 선택 2026-12-01 (옛 수사관은 부자연스러워 교체)
    "IKne3meq5aSn9XLyUdCD", // Charlie — premade
    "cjVigY5qzO86Huf0OWal", // Eric — premade
  ],
  female: [
    "vlK30ZM4lnS1CH5cPiJp", // "codegate-여-공무원" — 목소리 디자인(30대) · 계정 소유 · 사용자 선택 2026-12-01 (옛 상담원은 부자연스러워 교체)
    "EXAVITQu4vr4xnSDxMaL", // Sarah — premade
    "Xb7hH8MSUJpSbSDYk0k2", // Alice — premade
    "cgSgspJ2msm6clMCkdW9", // Jessica — premade
  ],
};
export type ElevenLabsVoiceIds = { male: readonly string[]; female: readonly string[] };
/** 판정표 EL0 — 하나라도 있으면 ElevenLabs를 고를 수 있다. */
export const elevenLabsVoicesConfigured = (ids: ElevenLabsVoiceIds = ELEVENLABS_VOICE_IDS): boolean => [...ids.male, ...ids.female].some(Boolean);
