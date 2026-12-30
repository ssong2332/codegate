// session 모듈 요청/응답 타입 — src/lib/api/types.ts(클라 계약)와 1:1 대응(API.md).
import type { ScammerMessage } from "../roleplay/types";
import type { DifficultyLevel } from "../shared/difficulty";
import type { AllowedEndSessionReason } from "./endReason";
import type {
  MessengerChannel,
  MessengerSkin,
  MessengerSkinSource,
  MessengerSurface,
  VoiceSelectionSource,
} from "../shared/types";

// sessionId(T4 추가, 옵셔널·하위호환): 온보딩 단계에서 클라가 만든 "사전 세션 id"
// (src/lib/recording/pendingSession.ts, createVoiceClone이 최소 필드로 미리 만들어 둔
// sessions/{sid} 문서)를 넘기면 createSession이 새 문서를 또 만들지 않고 그 문서를 채택한다
// (sessionId 불일치 갭 해소 — functions/src/session/index.ts 주석 참고). 생략 시 기존과 동일하게
// 새 id를 발급한다. API.md에는 아직 반영 안 됨 — architect 확인/문서 갱신 권장.
// channel/surface/messengerSkin/skinSource(T29 추가, 옵셔널·하위호환, Architecture.md §13.1/13.4):
// 메신저 훈련(UX-024)에서만 채워진다. 부재 시 기존과 동일하게 voice 세션으로 생성된다.
// voiceSelectionSource(T30 추가, 옵셔널·하위호환, Architecture.md §13.6/UX-025) — 에스컬레이션
// 가능한 메신저 시나리오에서만 채워진다. "fallback_male"|"fallback_female"이면 createSession이
// 클라가 보낸 voiceId를 FALLBACK_VOICE_MALE_ID/FEMALE_ID(shared/config.ts)로 서버측 재해석한다
// (미설정 시 클라 값 그대로, 조용한 실패 없음 — functions/src/session/index.ts 참고).
// difficultyLevel(T72 추가, 옵셔널·하위호환, Architecture.md §15.3.2/UX-029/AC-064) — 드릴다운
// 마지막 단계(UX-029)에서 사용자가 고른 훈련 강도. 서버가 enum 검증 후 세션 문서에 기록하고,
// 오프닝 대사 생성에도 그대로 넘긴다. 부재·enum 밖이면 "intermediate"로 확정하되 그 사실을
// 응답의 difficultyLevel로 돌려줘 클라가 사용자에게 알릴 수 있게 한다(조용한 임의 난이도 진행 금지).
export type CreateSessionRequest = {
  scenarioId: string;
  voiceId: string;
  sessionId?: string;
  channel?: MessengerChannel;
  surface?: MessengerSurface;
  messengerSkin?: MessengerSkin;
  skinSource?: MessengerSkinSource;
  voiceSelectionSource?: VoiceSelectionSource;
  difficultyLevel?: DifficultyLevel;
  /** T-EL2 판정표 EL — 훈련 전 고른 발화 모델(부재 = chirp). "elevenlabs"는 `users/{uid}.voicePremium`(서버 전용)인 사용자만. */
  voiceEngine?: "chirp" | "elevenlabs";
  /**
   * §88(DECISIONS #199 · UX D-131) — 참가자가 넣은 "이번 훈련 속 내 정보" 원값(선택 · 부재 = 카드 0). 서버 `readPersonaCardInput`이
   * 검증하고 카드로 만든다. 고급 × 대상 4종 × 통화가 아니면 입력이 있을 때 거부된다.
   */
  personaCardInput?: { name?: string; birthYear?: number; birthMonth?: number; birthDay?: number; region?: string };
  /**
   * §110.5(실기 신고 14) — 가족 사칭 시나리오에서 사기범이 참가자를 부를 호칭(`scenarios/familyAddress.ts` 선택지). 부재 = 종전(프롬프트 원문
   * 호칭). 선택지 밖 · 대상 밖 시나리오에 값이 있으면 `invalid-argument`(`details.reason = "family-address-invalid"`).
   */
  familyAddress?: string;
  /**
   * 개발 단계 루트 강제 지정(`devRouteOverride.ts`) — 화면 URL `?route=fv-xxxx`. 서버 파라미터 `DEV_ROUTE_OVERRIDE=true` ∧ 이 시나리오 · 난이도 풀에
   * 있을 때만 쓰고, 그 밖에는 무시한다(에러 0 · 경고 로그 1줄).
   */
  forceVariantId?: string;
};
export type CreateSessionResponse = {
  sessionId: string;
  openingMessage: ScammerMessage;
  maxUserTurns: number;
  maxSessionMs: number;
  /**
   * T7 추가(옵셔널, T19의 isMock 패턴과 동일) — true면 openingMessage가 MockLlmClient 산출물이라는
   * 뜻(LLM_API_KEY 미확보). API.md에는 아직 명시 안 됨 — 클라(src/lib/api/types.ts) 미러링은 이번
   * 태스크 범위 밖이라 별도 후속 필요(구현 보고서 참고).
   */
  isMock?: boolean;
  /**
   * 실시간 음성 통화 전환(2026-07-22 사용자 결정) — 오프닝 사기범 대사를 VoiceProvider로 합성한
   * 재생 URL(sendMessage.audioUrl과 동일 패턴). 합성 실패해도 세션 생성 자체는 막지 않는다.
   */
  openingAudioUrl?: string;
  /**
   * T72 추가(§15.3.2 "조용한 임의 난이도 진행 금지", AC-064) — 서버가 **실제로 확정해 세션에 기록한**
   * 난이도. 요청값이 없거나 enum 밖이면 "intermediate"가 담겨 돌아오므로, 클라는 자기가 보낸 값과
   * 비교해 폴백이 일어났음을 사용자에게 1줄로 알릴 수 있다(침묵 실패 금지).
   */
  difficultyLevel: DifficultyLevel;
};

// T192 C4(§79.19 (6) ④ · G557) — 요청 타입 = 허용목록 3값(`user_ended` · `limit_reached` · `scammer_ended`). 옛 5값의
// `completed` · `deceived`는 사용처 0이었고 C1부터 서버가 `invalid-argument`로 거절했다(타입과 판정이 갈려 있었다).
// 저장값 `SessionEndReason`(`shared/types.ts`)은 **무변경**(옛 문서 · 리포트 읽기 호환 — §79.5).
export type EndSessionReason = AllowedEndSessionReason;
export type EndSessionRequest = {
  sessionId: string;
  endReason: EndSessionReason;
  /** 통화를 끊은 뒤 지난 ms(`endReason.ts` `resolveEndedAtMs`). 부재 = 서버가 받은 시각. */
  endedAgoMs?: number;
  /** 2026-11-07 — 통화 화면의 통화 종료 버튼으로 끝냈을 때만 `true`(`endReason.ts` H1). 부재 = 그 밖 모든 종료. */
  hangupButton?: true;
};
export type EndSessionResponse = { status: "ended"; reportPending: true };

// --- updateMessengerSkin (T29 · UX-022 · AC-031/P-16) ---
// 클라 UA 감지·수동 전환 결과를 세션 문서에 지속한다(리포트·새로고침·수동 전환 유지 목적).
// firestore.rules가 sessions/{sessionId}에 클라 write를 전부 거부해 콜러블이 필요하다.
export type UpdateMessengerSkinRequest = {
  sessionId: string;
  messengerSkin: MessengerSkin;
  skinSource: MessengerSkinSource;
};
export type UpdateMessengerSkinResponse = {
  messengerSkin: MessengerSkin;
  skinSource: MessengerSkinSource;
};

// --- requestEscalation (T30 · UX-022 명시 "전화로 확인" 버튼 · §13.3/AC-034) ---
// 사용자가 언제든(1턴부터) 수동으로 메신저→보이스 전이를 요청한다. endSession/updateMessengerSkin과
// 동일한 인증·존재확인·소유uid·상태 검증 패턴을 따른다(functions/src/session/index.ts 참고).
// 실기 신고 4(2026-10-21) — `via: "voice_talk"`(카톡형 프로필 시트 보이스톡): 통화로 이어지지 않는 카톡형 세션이면 전이 대신
// 응답 없음(`{ voiceTalk: "unanswered", turnIndex }` — 남긴 메시지의 turnIndex)을 돌려준다(`voiceTalkUnanswered.ts`). 그 밖은 종전과 같다.
// §123 — `voice_talk_dial` = 대화방 보이스톡 발신(통화로 이어지는 세션 · 참가자가 건 통화로 기록).
export type RequestEscalationRequest = { sessionId: string; via?: "voice_talk" | "voice_talk_dial" };
export type RequestEscalationResponse = { escalation: { toChannel: "voice" } } | { voiceTalk: "unanswered"; turnIndex: number };

// --- requestReverseEscalation (T40 fast-follow · UX-014 명시 "메시지로 전환" 버튼 · §13.1/AC-039) ---
// 통화 중 사용자가 언제든 수동으로 보이스→메신저 전이를 요청한다. requestEscalation과 동일한
// 인증·존재확인·소유uid·상태 검증 패턴을 따르되, 방향이 반대다(functions/src/session/index.ts 참고).
// **스코프(T40 판단, docs/Tasks.md T40 행 참고)**: 정방향(T30/T25/T26)과 달리 구조화 신호·max-turn
// 폴백에 대응하는 UX/Architecture 설계 문서가 없어 명시 버튼만 지원한다.
export type RequestReverseEscalationRequest = {
  sessionId: string;
  /**
   * §110.4(실기 신고 13) — 참가자가 통화를 끊어 대화방으로 돌아가는 경우 `true`. 전이 뒤 사기범이 통화 내용을 반영한 메시지 1건을 먼저
   * 보낸다(`roleplay/callReturnLine.ts`). 부재 = 종전(전이만 — "채팅으로" 버튼의 옛 클라).
   */
  followUp?: boolean;
};
export type RequestReverseEscalationResponse = {
  escalation: { toChannel: "messenger" };
  /** §110.4 — 복귀 메시지를 저장했으면 그 turnIndex(클라가 다음 전송의 답장 기준점 하한으로 쓴다). 저장 0 = 부재. */
  followUpTurnIndex?: number;
  /** §112 — 사기범이 목표를 이루고 통화를 끊었다 → 세션 종료(`scammer_ended`). 대화방은 "상대방이 채팅방을 나갔습니다"로 끝난다. */
  scammerLeft?: true;
};
