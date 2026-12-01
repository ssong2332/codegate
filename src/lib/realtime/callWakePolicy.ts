// T-TTS3 ② 깨우기 순수 판정(값 import 0 — 루트 시험이 Node 타입 지우기로 직접 읽는다). 판정표 PW는 wakeCallBackend.ts.
export const CALL_WAKE_MIN_GAP_MS = 4 * 60_000;
export const SPEECH_TTS_REGION = "us-central1";

/** `SPEECH_TTS_URL`(functions/.env)과 같은 기본 주소 규칙 — 프로젝트 · 리전이 다르면 서버 값이 우선이라 깨움만 빗나간다(통화는 영향 없음). */
export function speechTtsWakeUrl(projectId: string | undefined): string | null {
  return projectId ? `https://${SPEECH_TTS_REGION}-${projectId}.cloudfunctions.net/speechTts` : null;
}

export function shouldWake(lastWakeAt: number | null, nowMs: number): boolean {
  return lastWakeAt === null || nowMs - lastWakeAt >= CALL_WAKE_MIN_GAP_MS;
}

