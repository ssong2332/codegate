// 공용 상수(계약 원천, Architecture.md §4·§10, DECISIONS #7/#9/#10).

// OQ-U4 확정(DECISIONS #10) — 세션 한도.
//
// 2026-07-25 상향(사용자 신고: "시나리오가 진행 중인데 강제로 끝나는 것 같다. 시나리오에서 시간적
// 제한을 두지 않았으면 좋겠다"). 기존 10턴/6분은 해커톤 데모 길이(DECISIONS #10)에 맞춘 값이라,
// T61에서 사기범이 실제 요구까지 진행하도록 고친 뒤로는 **시나리오가 끝까지 굴러가기 전에 한도가
// 먼저 걸려** 훈련이 중간에 잘렸다.
//
// ⚠️ 완전 제거가 아니라 대폭 상향으로 처리한 이유(정직하게 남긴다): 이 한도는 클라이언트가 아니라
// 서버가 강제하는 유일한 상한이라, 0으로 없애면 실시간 Live 세션이 무한정 열려 있을 수 있다 —
// Gemini 무료 티어(하루 20건)와 비용 측면의 안전망이 통째로 사라진다. 아래 값은 정상적인 훈련
// 세션에서는 **사실상 걸리지 않는** 크기이면서 폭주만 막는 백스톱이다. 사용자가 완전 제거를 원하면
// 이 두 값만 바꾸면 된다(다른 코드 변경 불필요).
export const MAX_USER_TURNS = 100;
export const MAX_SESSION_MS = 60 * 60 * 1000; // 60분

/** §66.2 — sendMessage `userText` 1턴 상한. 거절(절단 아님, AC-039). rewind 500 < 이 값 < 전사 2000. */
export const SEND_MESSAGE_MAX_LENGTH = 1000;

/** §66.3 — createSession 롤링 윈도우. ⛔ 쿼터 보호가 아니라 폭주 백스톱이다(G180 승계). */
export const CREATE_SESSION_WINDOW_MS = 10 * 60 * 1000; // 10분
export const CREATE_SESSION_WINDOW_MAX = 6;

// 합성 표식(AC-022, DECISIONS #7).
export const SYNTHETIC_LABEL = "AI 훈련용 합성" as const;

// OQ-U3 잠정 확정(DECISIONS #9) — T1 PoC 실측 후 확정 절차 있음(Architecture.md §11).
export const CLONE_SOFT_TIMEOUT_MS = 15_000;
export const CLONE_HARD_TIMEOUT_MS = 45_000;
export const TTS_HARD_TIMEOUT_MS = 20_000;

// 채널 전이 폴백 수치(T30, Architecture.md §13.3, DECISIONS #16) — ⚠️ PoC 전 가정치다. 근거 없는
// 확정 금지 원칙에 따라 잠정으로 남기고, T30 PoC 실측 대화 길이로 후속 확정한다(§13.3 표와 동일).
// 메신저 단계에서 사용자 턴이 이 수까지 신호([[SIGNAL:ESCALATE_VOICE]]) 없이 진행되면
// sendMessage가 자동으로 transitionChannel(..., "maxturn_fallback")을 호출한다.
export const MESSENGER_ESCALATION_FALLBACK_TURNS = 6;
// 에스컬레이션 가능 시나리오(scenario.escalation 존재)로 세션 생성 시 발급하는 maxUserTurns —
// 두 채널을 합쳐도 기존 10턴(DECISIONS #10) 안에 다 담기 어려워 상향한다(§13.3, PoC 전 가정치).
export const MESSENGER_ESCALATION_MAX_USER_TURNS = 14;

// 2인 소셜 챌린지(T36, Architecture.md §14.3/14.4/14.5, ADR-0005) — 무료 티어 확정값만 정의한다.
// 유료 티어 확장(§14.6 AC-050: tier는 용량 축에만 영향, 안전장치는 등급 무관 동일 코드경로)은 이번
// 범위 밖(P1) — 이름에 FREE_ 접두를 붙여 나중에 PAID_ 상수를 나란히 추가하기 쉽게 해둔다.
export const CHALLENGE_FREE_ACTIVE_CAP = 3; // 사용자1당 동시 활성(pending|consented|in_progress·미만료) 챌린지 상한
export const CHALLENGE_FREE_LINK_EXPIRY_MS = 3 * 24 * 60 * 60 * 1000; // 공유 링크 만료(3일, AC-048)
// 복제 음성 보존 = 링크 만료와 같은 3일(DECISIONS #258 · 사용자 결정 "3일로 맞춤" · §14.3). 같은 목소리 재사용은 목소리 프로필(7/30일 · §144)이 맡는다.
// 기간이 끝나면 **음성만** 폐기한다(판정표 RT — purge.ts). 챌린지 상태 · 결과 · 신고는 남고 통화 재개만 막힌다.
export const CHALLENGE_DEFAULT_RETENTION_MS = 3 * 24 * 60 * 60 * 1000; // = CHALLENGE_FREE_LINK_EXPIRY_MS(시험이 같음을 고정 · 개인정보처리방침 시험이 이 꼴을 읽는다)
// F6(2026-11-29 사용자 결정 "동의 뒤 1시간 보장") — 받은 사람이 동의한 뒤 최소 이만큼은 체험할 수 있게 동의 때 retentionDeleteAt을 늘린다(판정표 CR · purge.ts).
export const CHALLENGE_CONSENT_MIN_EXPERIENCE_MS = 60 * 60 * 1000;

// 자체 감사 결함 5 — 자유 텍스트 상한(architect 설계 불요, 기존 선례 rewind/judge.ts의
// REWIND_ANSWER_MAX_LENGTH=500 적용). 초과 시 조용히 자르지 않고 거절한다(AC-039와 동일 원칙).
// displayName은 화면 표시용(UX-020 목록·UX-021 동의 랜딩에 그대로 노출)이라 짧게, note는 신고
// 사유 자유서술이라 rewind 답변과 같은 길이로 잡았다.
export const CHALLENGE_DISPLAY_NAME_MAX_LENGTH = 50;
export const CHALLENGE_REPORT_NOTE_MAX_LENGTH = 500;

// generic 보이스 2인 챌린지(T56, MVP #23, Architecture.md §14.9.2/§14.9.6, AC-058) — 서버측
// GENERIC_VOICE_ID 상수. 클라 전용이던 `src/content/scenarios/index.ts`의 `GENERIC_VOICE_ID`와
// 반드시 동일한 값을 유지한다(consentChallenge가 generic 보이스 챌린지 오프닝을 self-training
// generic과 동일 값·동일 provider로 합성해야 하므로, §14.9.2). 값 자체는 현재 Mock/Gemini-generic이
// 무시하지만(placeholder), 실 TTS 전환 시 클라/서버 양쪽의 이 상수만 함께 교체하면 되게 한다.
export const GENERIC_VOICE_ID = "generic-default-voice";
