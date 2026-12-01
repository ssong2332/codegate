import { callCallable } from "./callable";
import { shouldWake, speechTtsWakeUrl } from "@/lib/realtime/callWakePolicy";

// T-TTS3 ② 통화 화면 전 서버 깨우기(실통화 14:35 — 받기 뒤 createRealtimeCall 콜드 약 6초 + speechTts 콜드 약 4초가 첫 소리 10초의 대부분).
// 세션 · 토큰은 만들지 않는다 — 인스턴스만 깨운다(만료 · 중복 발급 · 이탈 낭비 0 · 낭비 = 빈 호출 2회). 토큰 발급(자격증명 미리 받기)은 종전대로 통화 화면 고지에서.
// 판정표 PW:
// | 행  | 조건                                         | 동작 |
// | PW1 | 난이도 화면 진입(음성 통화 시나리오 · 메신저 제외)       | 깨운다 |
// | PW2 | 통화 화면 진입(직링크 · 새로고침 · 에스컬레이션)         | 깨운다(PW3 적용) |
// | PW3 | 마지막 깨움 뒤 4분 안                           | 건너뜀(인스턴스는 보통 15분 안팎 유지 — 추정) |
// | PW4 | 개발(에뮬레이터) 빌드                          | 건너뜀 |
// 깨움 = ① createRealtimeCall을 sessionId 없이 부름(서버가 Firestore 앞에서 invalid-argument — 인스턴스만 뜬다) ② speechTts에 토큰 없는 POST(401 — 인스턴스만 뜬다).
let lastWakeAt: number | null = null;

/** fire-and-forget — 실패 · 미설정은 조용히 무시한다(통화 발급이 최종 판정). */
export function wakeCallBackend(): void {
  if (process.env.NODE_ENV !== "production") return; // PW4
  const now = Date.now();
  if (!shouldWake(lastWakeAt, now)) return; // PW3
  lastWakeAt = now;
  void callCallable<Record<string, never>, unknown>("createRealtimeCall", {}).catch(() => {});
  const url = speechTtsWakeUrl(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  if (url) void fetch(url, { method: "POST", mode: "no-cors", body: "{}", cache: "no-store", keepalive: true }).catch(() => {});
}
