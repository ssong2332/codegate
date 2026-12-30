// 온보딩 단계 "사전 세션 ID" 관리 (Track C, T3).
//
// 설계 판단(명시적 — 추정 아님, 근거는 아래): API.md `createVoiceClone`은 이미 존재하는
// `sessionId`를 요구하고, Storage 녹음 경로도 `users/{uid}/sessions/{sid}/voice_input.webm`
// (Database.md §Storage Layout)로 `sid`가 필요하다. 하지만 실제 `sessions/{sessionId}` Firestore
// 문서는 시나리오 선택 이후 `createSession`(T8, API.md)이 **서버에서 새로 생성**해서 반환하는
// 구조라, 온보딩(UX-002 녹음) 시점에는 아직 어떤 세션 id도 존재하지 않는다 — 이 시점과
// `createSession` 사이의 간극은 T3 태스크 지시문이 "네 판단으로 처리하라"고 명시한 부분이다.
//
// 채택한 처리: 녹음 화면 진입 시 `crypto.randomUUID()`로 클라이언트 전용 "사전 세션 ID"를
// 만들어 `sessionStorage`(탭 범위, Firestore에는 쓰지 않음)에 보관한다. 이 id를 Storage 업로드
// 경로와 향후 `createVoiceClone({sessionId})` 호출(T4, UX-003)에 그대로 재사용한다.
// **다만 이 id가 `createSession`이 반환하는 최종 sessionId와 같은 값이 되려면 T4/T8이
// `createSession`(또는 T4의 voiceId 발급 흐름)에서 이 사전 id를 그대로 채택하도록 맞춰야 한다**
// — 이는 API.md/T8 계약을 바꾸는 결정이라 T3(본 태스크)가 임의로 확정할 수 없어 구현 보고서에
// cross-track 이슈로 명시했다. T3 범위에서는 "온보딩 단계에서 일관된 id 하나를 만들어 넘겨준다"
// 까지만 책임진다.
//
// 본인 확인 체크 로그(AC-020, Database.md `sessions.identitySelfConfirmed`)도 같은 이유로 아직
// 존재하지 않는 세션 문서에는 쓸 수 없다 — 업로드 성공 시점에 sessionStorage에 함께 남겨
// T4/T8이 실제 `sessions/{sid}` 문서 생성 시 이 값을 채워 넣을 수 있게 한다.

import { isDifficultyLevel, type DifficultyLevel } from "@/lib/difficulty";
import type { EndSessionReason } from "@/lib/api/types";
import {
  END_REASON_HINT_DEFAULT,
  encodeCallEndedHint,
  encodeChallengeHint,
  readCallEndedAgoMs,
  readChallengeHint,
  encodeEndReasonHint,
  encodeHangupButtonHint,
  readEndReasonHint,
  readHangupButtonHint,
} from "./endReasonHint";

const SESSION_ID_KEY = "onboarding.pendingSessionId";
const IDENTITY_CONFIRMED_KEY = "onboarding.identityConfirmed";
// 실시간 음성 통화 전환(2026-07-22 사용자 결정, Phase A) — createSession이 반환하는 오프닝 대사
// 합성 오디오는 응답 1회성이라(Firestore messages 문서엔 텍스트만 저장) 채팅 화면(/session/chat)이
// 마운트 시점에 재생하려면 이 값을 넘겨줘야 한다. pendingSessionId와 동일하게 탭 범위 sessionStorage
// 사용(Firestore에는 쓰지 않음 — 오디오 URL 자체가 세션 상태의 일부가 아니라 1회성 재생 힌트일 뿐).

function hasSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

export function getOrCreatePendingSessionId(): string {
  if (!hasSessionStorage()) return "";
  const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.sessionStorage.setItem(SESSION_ID_KEY, id);
  return id;
}

export function getPendingSessionId(): string | null {
  if (!hasSessionStorage()) return null;
  return window.sessionStorage.getItem(SESSION_ID_KEY);
}

// T192 C4(Architecture.md §79.9 E6 · §79.19 (7) C4-1) — 종료 사유 힌트(통화 화면 → 종료 화면 1회성). 판정(허용목록 ·
// 세션 일치)은 순수 모듈 `endReasonHint.ts`. 저장소 접근 실패(사파리 사생활 모드 할당량 등)는 삼킨다 — 힌트가 없으면
// 종료 화면이 종전 고정값 `user_ended`를 보낸다(종료 자체는 막지 않는다 · AC-006).
const END_REASON_HINT_KEY = "session.pendingEndReason";

export function setPendingEndReason(sessionId: string, reason: EndSessionReason): void {
  if (!hasSessionStorage()) return;
  try {
    window.sessionStorage.setItem(END_REASON_HINT_KEY, encodeEndReasonHint(sessionId, reason));
  } catch {
    // 힌트 유실 = `user_ended`(종전 동작).
  }
}

/**
 * **읽기만 한다**(부수효과 0 — PR A 리뷰 Minor-2). 없음 · 다른 세션 · 허용목록 밖 · 저장소 오류 = `user_ended`.
 * 지우는 것은 `endSession` **성공 뒤** `clearPendingEndReason`(또는 `clearPendingSession`) — 종료 요청이 실패해 재시도하거나
 * 새로고침해도 같은 사유(예: `limit_reached`)가 남는다.
 */
export function peekPendingEndReason(sessionId: string): EndSessionReason {
  if (!hasSessionStorage()) return END_REASON_HINT_DEFAULT;
  try {
    return readEndReasonHint(window.sessionStorage.getItem(END_REASON_HINT_KEY), sessionId);
  } catch {
    return END_REASON_HINT_DEFAULT;
  }
}

// 2026-11-07 — 통화 종료 버튼 힌트(`endReasonHint.ts` B1 · B2). 저장소 오류는 삼킨다 — 유실 = 버튼 표식 없음(리포트 블록 0 · 보수적).
const HANGUP_BUTTON_HINT_KEY = "session.pendingHangupButton";

export function setPendingHangupButton(sessionId: string): void {
  if (!hasSessionStorage()) return;
  try {
    window.sessionStorage.setItem(HANGUP_BUTTON_HINT_KEY, encodeHangupButtonHint(sessionId));
  } catch {
    // 유실 = 표식 없음.
  }
}

/** 읽기만 한다. 없음 · 다른 세션 · 깨진 값 · 저장소 오류 = `false`. */
export function peekPendingHangupButton(sessionId: string): boolean {
  if (!hasSessionStorage()) return false;
  try {
    return readHangupButtonHint(window.sessionStorage.getItem(HANGUP_BUTTON_HINT_KEY), sessionId);
  } catch {
    return false;
  }
}

export function clearPendingHangupButton(): void {
  if (!hasSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(HANGUP_BUTTON_HINT_KEY);
  } catch {
    // 지우기 실패 = 다음 세션에서 세션 id 불일치로 버려진다.
  }
}

/** `endSession` 성공 뒤에만 부른다. */
export function clearPendingEndReason(): void {
  if (!hasSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(END_REASON_HINT_KEY);
  } catch {
    // 지우기 실패 = 다음 세션 종료에서 세션 id 불일치로 버려진다(`readEndReasonHint`).
  }
}

// T37(UF-005 사용자2) — consentChallenge는 (온보딩 클론 흐름과 달리) 클라가 사전 id를 먼저 만들어
// 넘기는 게 아니라 **서버가 새 sessionId를 발급**해 응답으로 돌려준다. session/play(UX-014)는
// 항상 getPendingSessionId()로 대상 세션을 읽으므로(기존 관례, query param 아님), 챌린지 동의
// 랜딩(challenge/join)이 응답받은 sessionId를 이 키에 그대로 채택해 넣어야 그 화면이 무개정으로
// 동작한다. getOrCreatePendingSessionId()와 달리 "생성"이 아니라 "주어진 값으로 설정"이다.
export function setPendingSessionId(sessionId: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(SESSION_ID_KEY, sessionId);
}

export function setIdentityConfirmed(confirmed: boolean): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(IDENTITY_CONFIRMED_KEY, confirmed ? "true" : "false");
}

export function getIdentityConfirmed(): boolean {
  if (!hasSessionStorage()) return false;
  return window.sessionStorage.getItem(IDENTITY_CONFIRMED_KEY) === "true";
}

const OPENING_AUDIO_URL_KEY = "session.openingAudioUrl";

export function setOpeningAudioUrl(url: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(OPENING_AUDIO_URL_KEY, url);
}

/** 1회성 힌트라 읽은 뒤 곧바로 지운다(재마운트/새로고침 시 중복 재생 방지). */
export function consumeOpeningAudioUrl(): string | null {
  if (!hasSessionStorage()) return null;
  const url = window.sessionStorage.getItem(OPENING_AUDIO_URL_KEY);
  if (url) window.sessionStorage.removeItem(OPENING_AUDIO_URL_KEY);
  return url;
}

// 사용자 신고(2026-07-24) 반영 — 실시간 음성 통화(ElevenLabs Agents)에서 사용자가 먼저 말해야
// 대화가 시작되는 문제. createSession이 이미 generateOpeningLine으로 만들어 둔 오프닝 대사
// (openingAudioUrl과 동일 시점에 생성되는 텍스트, Firestore messages 문서에도 저장됨)를 ElevenLabs
// 세션 시작 시 `overrides.agent.firstMessage`로 넘기면, 연결 직후 사용자 발화 없이 사기범 캐릭터가
// 먼저 말을 건다(openingAudioUrl과 동일한 "1회성 힌트, 읽은 뒤 삭제" 패턴).
const OPENING_MESSAGE_TEXT_KEY = "session.openingMessageText";

export function setOpeningMessageText(text: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(OPENING_MESSAGE_TEXT_KEY, text);
}

export function consumeOpeningMessageText(): string | null {
  if (!hasSessionStorage()) return null;
  const text = window.sessionStorage.getItem(OPENING_MESSAGE_TEXT_KEY);
  if (text) window.sessionStorage.removeItem(OPENING_MESSAGE_TEXT_KEY);
  return text;
}

// Phase B(2026-07-22 사용자 결정) — 시나리오 선택(UX-004)이 이제 녹음(UX-002)보다 먼저 온다
// (voiceMode:"generic" 시나리오는 녹음 자체를 생략하므로 먼저 골라야 분기가 가능하다). 녹음이
// 끝난 뒤(clone/wait 화면)에도 어떤 시나리오였는지 알아야 createSession을 호출할 수 있어, 선택한
// scenarioId를 pendingSessionId와 동일하게 탭 범위 sessionStorage에 넘긴다.
const SELECTED_SCENARIO_ID_KEY = "onboarding.selectedScenarioId";

export function setSelectedScenarioId(scenarioId: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(SELECTED_SCENARIO_ID_KEY, scenarioId);
}

export function getSelectedScenarioId(): string | null {
  if (!hasSessionStorage()) return null;
  return window.sessionStorage.getItem(SELECTED_SCENARIO_ID_KEY);
}

// 세션이 끝나면 사전 세션 id와 부수 힌트를 전부 지운다(2026-07-22 버그픽스). 이걸 안 하면 같은
// 탭에서 두 번째 훈련을 시작할 때 getOrCreatePendingSessionId가 종료된 세션 id를 그대로 반환해,
// createSession이 이미 ended된 문서를 되살려 쓰고(이전 대화·turnIndex 잔존) 리포트도 첫 훈련 것이
// 멱등 반환되던 치명 결함의 원인이었다. 종료 성공 시점(session/end)에서 호출한다.
export function clearPendingSession(): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.removeItem(SESSION_ID_KEY);
  window.sessionStorage.removeItem(IDENTITY_CONFIRMED_KEY);
  window.sessionStorage.removeItem(OPENING_AUDIO_URL_KEY);
  window.sessionStorage.removeItem(OPENING_MESSAGE_TEXT_KEY);
  window.sessionStorage.removeItem(SELECTED_SCENARIO_ID_KEY);
  window.sessionStorage.removeItem(ANSWERED_SESSION_KEY);
  // T192 C4 — 종료 사유 힌트도 같은 세션 단위로 비운다(종료 화면의 성공 경로 · 재시도 성공의 `clearPendingEndReason`과 겹쳐도 멱등).
  window.sessionStorage.removeItem(END_REASON_HINT_KEY);
  window.sessionStorage.removeItem(HANGUP_BUTTON_HINT_KEY);
  // T187(§72 D2 · G450) — 메신저 시작 고지 확인 기록도 같은 세션 단위로 비운다.
  window.sessionStorage.removeItem(START_NOTICE_ACK_SESSION_KEY);
  // T190-8b(§74.22 (3)) — 통화 벨 직전 고지 확인 기록도 같은 세션 단위로 비운다.
  window.sessionStorage.removeItem(PRE_CALL_NOTICE_SEEN_SESSION_KEY);
  window.sessionStorage.removeItem(SELECTED_TRAINING_TYPE_KEY);
  window.sessionStorage.removeItem(SELECTED_VOICE_MODE_CHOICE_KEY);
  window.sessionStorage.removeItem(MESSENGER_VOICE_SELECT_RETURN_KEY);
  window.sessionStorage.removeItem(EXPERIENCE_MODE_KEY);
  // T72 — 난이도도 훈련 1회 단위 선택이므로 함께 비운다(다음 훈련은 UX-029에서 다시 고른다,
  // UX-030 "이 시나리오 다시 훈련"도 난이도를 다시 고르게 하는 것과 같은 취지).
  window.sessionStorage.removeItem(SELECTED_DIFFICULTY_LEVEL_KEY);
}

// 드릴다운(UX-015 유형 → UX-016 방식 → UX-017 시나리오, T28/AC-028/AC-029) 단계 간 "뒤로가기 시
// 이전 선택 유지"(docs/UX.md P-12)용 힌트. 각 단계는 탭 즉시 다음 화면으로 이동하는 방식(별도
// "다음" 확인 버튼 없음)이라 선택 자체가 곧 네비게이션이지만, 뒤로가기(버튼·브라우저 둘 다)로
// 그 단계에 복귀했을 때 방금 전 선택했던 카드가 강조 표시된 채로 보여야 재입력을 강요하지 않는다
// (뒤로 온 사용자가 "내가 뭘 골랐었는지" 다시 읽지 않아도 되게). Firestore에는 쓰지 않는 순수
// 화면 힌트라 pendingSessionId와 동일하게 탭 범위 sessionStorage를 쓴다.
const SELECTED_TRAINING_TYPE_KEY = "onboarding.selectedTrainingType";

export type TrainingType = "voice" | "messenger";

export function setSelectedTrainingType(type: TrainingType): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(SELECTED_TRAINING_TYPE_KEY, type);
}

export function getSelectedTrainingType(): TrainingType | null {
  if (!hasSessionStorage()) return null;
  const value = window.sessionStorage.getItem(SELECTED_TRAINING_TYPE_KEY);
  return value === "voice" || value === "messenger" ? value : null;
}

const SELECTED_VOICE_MODE_CHOICE_KEY = "onboarding.selectedVoiceModeChoice";

export function setSelectedVoiceModeChoice(mode: "clone" | "generic"): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(SELECTED_VOICE_MODE_CHOICE_KEY, mode);
}

export function getSelectedVoiceModeChoice(): "clone" | "generic" | null {
  if (!hasSessionStorage()) return null;
  const value = window.sessionStorage.getItem(SELECTED_VOICE_MODE_CHOICE_KEY);
  return value === "clone" || value === "generic" ? value : null;
}

// 체험/발송 모드 힌트(T56, v1.10 D-31, Architecture.md §14.9.5, AC-056) — UX-026(체험 선택)이
// 유형 선택(UX-015) 직후로 상향되면서 "본인이 체험/지인에게 보내기" 결정이 UX-016 노출 여부·
// UX-017/UX-024 필터·최종 라우팅까지 **여러 화면 뒤**에서 소비돼야 한다. 형제 드릴다운 힌트
// (selectedTrainingType/selectedVoiceModeChoice)와 동일한 peek 방식(consume-on-read 아님 — 뒤로가기
// ·여러 소비자가 반복 읽어도 유효)을 그대로 따른다. T49가 은퇴시킨 단발 소비형 setChallengeMode
// 안티패턴(단일 진입점→단일 분기만 게이팅)을 재생성하지 않는다 — 이번엔 여러 소비자가 정상적으로
// 반복 peek하는 정식 드릴다운 상태로 편입한다(§14.9.5 "왜 재생성하지 않는가" 참고).
const EXPERIENCE_MODE_KEY = "onboarding.experienceMode";

export type ExperienceMode = "self" | "send";

export function setExperienceMode(mode: ExperienceMode): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(EXPERIENCE_MODE_KEY, mode);
}

export function getExperienceMode(): ExperienceMode | null {
  if (!hasSessionStorage()) return null;
  const value = window.sessionStorage.getItem(EXPERIENCE_MODE_KEY);
  return value === "self" || value === "send" ? value : null;
}

// 난이도 선택 힌트(T72, docs/UX.md UX-029/D-41, Architecture.md §15.3) — 드릴다운의 **마지막
// 단계**에서 고른 값이 하류 여러 지점(세션 생성·챌린지 생성·목소리 선택 경유 세션 생성·세션 셸
// 배지)에서 소비돼야 한다. 형제 드릴다운 힌트(selectedTrainingType/selectedVoiceModeChoice/
// experienceMode)와 완전히 동일한 peek 방식(consume-on-read 아님 — 뒤로가기·여러 소비자가 반복
// 읽어도 유효)을 따른다.
//
// ⚠️ 이 값은 **화면 힌트일 뿐 진실의 원천이 아니다.** 실제로 적용된 난이도는 서버가 세션·챌린지
// 문서에 기록한 값이며(§15.3.2), 세션 셸 배지·리포트 표기는 그 문서 값을 읽는다 — sessionStorage가
// 비어 있거나 어긋나도 표기가 거짓이 되지 않는다.
const SELECTED_DIFFICULTY_LEVEL_KEY = "onboarding.selectedDifficultyLevel";

export function setSelectedDifficultyLevel(level: DifficultyLevel): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(SELECTED_DIFFICULTY_LEVEL_KEY, level);
}

/** 고르지 않았으면 null을 돌려준다 — 호출부가 "미선택 시 진행 불가"(AC-064)를 판정할 수 있어야
 * 하므로 여기서 임의로 중급을 채워 넣지 않는다. */
export function getSelectedDifficultyLevel(): DifficultyLevel | null {
  if (!hasSessionStorage()) return null;
  const value = window.sessionStorage.getItem(SELECTED_DIFFICULTY_LEVEL_KEY);
  return isDifficultyLevel(value) ? value : null;
}

// 통화를 "받은" 세션 id를 기록한다(finding #4, 2026-07-23). 실시간 경로는 sendMessage를 안 타
// turnCount가 0에 머물러, 통화 중 새로고침하면 "이미 대화가 시작됐는지"를 turnCount로 판별할 수
// 없다. 이 플래그로 "받기를 누른 세션"을 구분해, 새로고침 시 벨 울리는 수신 화면이 아니라 통화
// 진행 상태로 복원한다. (실시간 소켓은 새로고침으로 끊기므로 복원은 텍스트 폴백으로 이어진다.)
const ANSWERED_SESSION_KEY = "session.answeredSessionId";

// §129 에뮬 D2(사용자 결정 2026-10-24 ㉠ — 리포트 시각 기준 = 통화를 받은 시각) — "받기"를 누른 시각(이 기기 시계)도 함께 남긴다.
// 텍스트 폴백의 첫 `sendMessage`가 "받은 뒤 지난 ms"(`answeredElapsedMs`)를 실어 서버가 받은 시각을 되짚는다(시계 차이 무관 — 상대값만 보낸다).
const ANSWERED_AT_KEY = "session.answeredAt";

export function markSessionAnswered(sessionId: string, nowMs: number = Date.now()): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(ANSWERED_SESSION_KEY, sessionId);
  window.sessionStorage.setItem(ANSWERED_AT_KEY, `${sessionId}|${nowMs}`);
}

/** 이 탭에서 이 세션의 "받기" 뒤 지난 ms. 기록이 없거나 다른 세션 · 값이 이상하면 `undefined`. */
export function readAnsweredElapsedMs(sessionId: string, nowMs: number = Date.now()): number | undefined {
  if (!hasSessionStorage()) return undefined;
  const raw = window.sessionStorage.getItem(ANSWERED_AT_KEY);
  if (!raw) return undefined;
  const sep = raw.lastIndexOf("|");
  if (sep < 0 || raw.slice(0, sep) !== sessionId) return undefined;
  const at = Number(raw.slice(sep + 1));
  const elapsed = nowMs - at;
  return Number.isFinite(at) && elapsed >= 0 ? elapsed : undefined;
}

export function isSessionAnswered(sessionId: string): boolean {
  if (!hasSessionStorage()) return false;
  return window.sessionStorage.getItem(ANSWERED_SESSION_KEY) === sessionId;
}

// T187(docs/Architecture.md §72.5 D2 · UX-022 `start-notice` N-1~N-4) — 메신저 시작 전 고지를
// 이 탭에서 이 세션에 대해 이미 확인했는지. `ANSWERED_SESSION_KEY`와 **같은 범위(탭 sessionStorage ·
// 값 = 세션 id) · 다른 키**다. ⛔ 같은 키를 쓰면 메신저→통화 에스컬레이션 도착 시
// `isSessionAnswered`가 참이 되어 벨 화면 프리롤을 건너뛴다(T30 회귀 재발 — §72.4 ⑥ · G450).
// 서버 필드가 아니다(API/DB 델타 0).
const START_NOTICE_ACK_SESSION_KEY = "session.startNoticeAckSessionId";

export function markStartNoticeAcknowledged(sessionId: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(START_NOTICE_ACK_SESSION_KEY, sessionId);
}

export function isStartNoticeAcknowledged(sessionId: string): boolean {
  if (!hasSessionStorage()) return false;
  return window.sessionStorage.getItem(START_NOTICE_ACK_SESSION_KEY) === sessionId;
}

// T190-8b(docs/Architecture.md §74.22 (3) · UX-014 v1.33 (11) ① · AC-087 (c) · AC-091 (b)) — 통화 벨 직전 고지
// (`pre-call-notice`)를 이 탭에서 이 세션에 대해 이미 확인했는지. 위 두 키와 **같은 범위 · 다른 키**다(세 기록이 서로의
// 뜻을 빌리지 않는다 — G450 같은 회귀 방지). 새로고침에서만 생략에 쓰인다. 서버 필드가 아니다(API/DB 델타 0).
const PRE_CALL_NOTICE_SEEN_SESSION_KEY = "session.preCallNoticeSeenSessionId";

export function markPreCallNoticeSeen(sessionId: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(PRE_CALL_NOTICE_SEEN_SESSION_KEY, sessionId);
}

export function isPreCallNoticeSeen(sessionId: string): boolean {
  if (!hasSessionStorage()) return false;
  return window.sessionStorage.getItem(PRE_CALL_NOTICE_SEEN_SESSION_KEY) === sessionId;
}

// UX-025 조건부 목소리 선택(T30, Architecture.md §13.6) — "즉시 녹음" 경로는 기존 UX-002/003
// 온보딩(record→clone/wait)을 그대로 재사용한 뒤 voice-select 화면으로 복귀해야 한다. clone/wait는
// 원래 클론이 끝나면 곧장 createSession→/session/play로 진행하는 화면(일반 보이스 온보딩)이라,
// 이 플래그가 설 때만 그 진행을 건너뛰고 voice-select로 돌려보낸다(비파괴적 분기 — 일반 흐름은
// 무변경). clone/wait는 이 플래그를 "peek"만 하고(재시도 시에도 계속 유효해야 하므로) 소비하지
// 않는다 — voice-select 쪽에서 실제로 다 쓴 뒤 clearPendingSession()을 통해 정리된다.
const MESSENGER_VOICE_SELECT_RETURN_KEY = "onboarding.messengerVoiceSelectReturn";

export function setMessengerVoiceSelectReturn(): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(MESSENGER_VOICE_SELECT_RETURN_KEY, "true");
}

export function hasMessengerVoiceSelectReturn(): boolean {
  if (!hasSessionStorage()) return false;
  return window.sessionStorage.getItem(MESSENGER_VOICE_SELECT_RETURN_KEY) === "true";
}

/** voice-select 화면이 복귀 트립을 실제로 처리할 때 호출한다(읽은 뒤 곧바로 지워 중복 처리 방지). */
export function consumeMessengerVoiceSelectReturn(): boolean {
  if (!hasSessionStorage()) return false;
  const had = window.sessionStorage.getItem(MESSENGER_VOICE_SELECT_RETURN_KEY) === "true";
  if (had) window.sessionStorage.removeItem(MESSENGER_VOICE_SELECT_RETURN_KEY);
  return had;
}

// (T49, v1.9 D-30) — 예전엔 여기에 UX-019 진입점용 setChallengeMode()/consumeChallengeMode()
// sessionStorage 플래그(T36)가 있었다. "지인에게 딥보이스 체험 보내기" 카드가 드릴다운 진입 전에
// 플래그를 세우고, ScenarioListView.handleStart가 시나리오 확정 후 그 플래그를 소비해
// `/challenge/create`로 분기하는 구조였다. D-30(UX.md v1.9)이 그 별도 진입점 자체를 은퇴시키고
// "본인이 체험/지인에게 보내기" 결정을 시나리오 확정 **직후** 화면(UX-026,
// src/app/scenarios/experience-select/page.tsx)으로 옮기면서, 화면 전환 없이 그 자리에서 바로
// `/challenge/create?scenarioId=...`로 이동할 수 있게 돼 화면 간 상태를 들고 다닐 플래그 자체가
// 불필요해졌다 — 그래서 이 메커니즘을 제거했다(챌린지 생성 동작 자체는 100% 동일, 진입 경로만
// 이동).

// T37(UF-005 사용자2 · UX-018 결과 공유 동의) — setChallengeResultSharing({token, share})는 API.md
// 계약상 평문 토큰이 필요하다(§14.4 "평문 미저장"은 *서버* 저장 금지 원칙이라 클라가 탭 범위로
// 잠깐 들고 다니는 것과는 무관). 동의 시점(challenge/join)에만 아는 이 토큰을, 통화(UX-014)→
// 종료(UX-007)→리플레이(UX-018)까지 이어지는 같은 탭 흐름 내내 들고 다녀야 리플레이 화면에서
// "결과 공유 동의" 콜러블을 호출할 수 있다. session/end의 clearPendingSession()이 다른 온보딩
// 힌트를 전부 지우는 시점에도 **이 키는 의도적으로 그 목록에서 제외**한다 — 안 그러면 리플레이
// 화면에 도달하기 전에 값이 사라져 그 화면의 결과 공유 UI 자체가 성립하지 않는다.
// getSelectedScenarioId()와 동일하게 peek 전용(자동 소비 없음) — 사용자가 리플레이 화면에서
// 공유 여부를 여러 번 바꿔 누를 수 있어야 하므로 "읽으면 지운다" 패턴(consumeOpeningAudioUrl 등)은
// 부적합하다.
const CHALLENGE_TOKEN_KEY = "challenge.token";

export function setChallengeToken(token: string): void {
  if (!hasSessionStorage()) return;
  window.sessionStorage.setItem(CHALLENGE_TOKEN_KEY, token);
}

export function getChallengeToken(): string | null {
  if (!hasSessionStorage()) return null;
  return window.sessionStorage.getItem(CHALLENGE_TOKEN_KEY);
}

// 2026-12-30 — 끊은 시각 · 지인 훈련 이름 힌트(`endReasonHint.ts`). 둘 다 세션 id에 묶여 다음 훈련에 섞이지 않는다. 저장소 오류 = 힌트 없음.
const CALL_ENDED_HINT_KEY = "session.pendingCallEnded";
const CHALLENGE_NAME_HINT_KEY = "session.pendingChallengeName";

function writeHint(key: string, value: string): void {
  if (!hasSessionStorage()) return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // 유실 = 힌트 없음.
  }
}

function readHint(key: string): string | null {
  if (!hasSessionStorage()) return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function setPendingCallEnded(sessionId: string): void {
  writeHint(CALL_ENDED_HINT_KEY, encodeCallEndedHint(sessionId, Date.now()));
}

export function peekPendingCallEndedAgoMs(sessionId: string): number | undefined {
  return readCallEndedAgoMs(readHint(CALL_ENDED_HINT_KEY), sessionId, Date.now());
}

export function setPendingChallengeName(sessionId: string, displayName: string): void {
  writeHint(CHALLENGE_NAME_HINT_KEY, encodeChallengeHint(sessionId, displayName));
}

export function peekPendingChallengeName(sessionId: string): string | null {
  return readChallengeHint(readHint(CHALLENGE_NAME_HINT_KEY), sessionId);
}
