// T-EL2(docs/research/elevenlabs-premium-voice-design-2026-12-01.md §3) — ElevenLabs 목소리 id 표(잎 모듈 · import 0).
// 칸 배정 · 고르기는 `realtime/geminiProvider.ts` `pickElevenLabsVoiceId`(Chirp 칸과 같은 시나리오 키).
/**
 * TODO(메인 확인): voice_id 값. 들은 세 목소리는 공유 Voice Library 목소리로 추정 — 무료 요금제는 "Voice Library voices cannot be used
 * through the API on Free"(elevenlabs.io/pricing/api). 확인 뒤 계정 라이브러리에 추가하고 id · 확인 날짜를 여기 적는다.
 * 빈 값 = 그 후보 없음(`pickElevenLabsVoiceId` 판정표 EV0 — 모두 비면 서버가 늘 Chirp · `createSession` EL0).
 */
export const ELEVENLABS_VOICE_IDS = {
  harryKim: "", // TODO(메인 확인) — Harry Kim(남)
  yohanKoo: "", // TODO(메인 확인) — Yohan Koo(남)
  hanaIm: "", // TODO(메인 확인) — Hana Im / Han Aim(여 · 라이브러리 표기 미확인)
} as const;
export type ElevenLabsVoiceIds = { harryKim: string; yohanKoo: string; hanaIm: string };
/** 판정표 EL0 — 하나라도 있으면 ElevenLabs를 고를 수 있다. */
export const elevenLabsVoicesConfigured = (ids: ElevenLabsVoiceIds = ELEVENLABS_VOICE_IDS): boolean => Object.values(ids).some(Boolean);

