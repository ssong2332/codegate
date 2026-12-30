// Callable 함수 계약 — API.md와 1:1(Architecture.md §4 "계약 원천 2곳" 중 하나, ADR-0001).
// 클라이언트(src/)와 Functions(functions/)가 이 시그니처에 맞춰 병렬 개발한다.
// 계약 변경은 트랙 간 합의 후(Architecture.md §8).
import type { DifficultyLevel } from "@/lib/difficulty";
import type { PersonaCardInput } from "@/lib/personacard/personaCardInput";
import type { CallDiagSummary } from "@/lib/realtime/callDiagSummary";

// 메신저 표면 요소(T29, Architecture.md §13.4, AC-032/045) — 실 URL 필드가 존재하지 않는다.
// 링크는 displayText(모의 표기)·fakeLandingId(인앱 가짜 랜딩 참조)로만 표현된다.
// 인앱 목업의 종류(T84, UX-023 kind 축 · §15.9.1 R2/R3). **서버 카탈로그가 정한다** — 클라는
// fakeLandingId 문자열을 분류하지 않는다(AC-024 원칙 계승).
export type MockScreenKind = "credential-form" | "app-install";

export type MessengerAttachment = {
  kind: "link";
  displayText: string;
  fakeLandingId: string;
  harmless: true;
  // **부재 → `credential-form`**(하위호환 읽기 규칙, §15.9.1 R2). `app-install` 방향으로 폴백하지
  // 않는다 — 사고로 설치 목업이 열리는 방향은 금지다(R5).
  landingKind?: MockScreenKind;
  /** ⭐ P2-c(X6) — 훈련용 이체 화면 칩만: 세션 가상 은행명 · 세션 계좌(받는 계좌 미리 채움 — 서버 `withBankTransferPrefill`). */
  bankName?: string;
  accountNumber?: string;
  /** ⭐ P2-d — 변형의 가상 예금주(확인 화면 "받는 분"). 부재 = 받는 분 행 없음. */
  accountHolder?: string;
  /** N1 — 대화에서 요구한 금액("2,000,000" — 서버 `demandAmountFrom`). 화면은 비교 결과만 돌려보낸다. 부재 = 모름. */
  transferAmount?: string;
};

// attachments(T29 추가, 옵셔널·하위호환) — 메신저 채팅(UX-022)의 스미싱 링크. 보이스 세션은
// 항상 부재(functions/src/roleplay/types.ts와 1:1).
export type ScammerMessage = { role: "scammer"; text: string; attachments?: MessengerAttachment[] };
export type UserMessage = { role: "user"; text: string };

// --- createVoiceClone (Track A · T4 · UX-003 · AC-018) ---
// isMock(T19 추가): true면 서버가 VoiceProvider로 MockVoiceProvider를 썼다는 뜻 — 화면에
// "임시 목업 음성" 라벨을 노출해야 한다(ElevenLabs 실클론과 혼동 방지, PRD Risks).
export type CreateVoiceCloneRequest = { sessionId: string };
export type CreateVoiceCloneResponse = {
  voiceId: string;
  cloneStatus: "ready";
  isMock: boolean;
};

// synthesizeDeepvoice 계약은 2026-07-22에 제거됐다 — UX-014 통합 이후 오프닝 음성은
// createSession.openingAudioUrl로, 통화 중 음성은 실시간 speech-to-speech(createRealtimeCall)로
// 처리하면서 호출부가 사라졌다(functions/src/voice/index.ts 상단 제거 이력 참고).

// --- createSession (Track B · T8 · UX-006 진입 · AC-003/AC-007) ---
// sessionId(T4 추가, 옵셔널·하위호환): 온보딩 단계의 "사전 세션 id"(src/lib/recording/
// pendingSession.ts)를 넘기면 createVoiceClone이 만들어 둔 pending sessions/{sid} 문서를
// createSession이 채택한다(sessionId 불일치 갭 해소, functions/src/session/index.ts 참고).
// API.md에는 아직 반영 안 됨 — architect 확인/문서 갱신 권장.
// channel/surface/messengerSkin/skinSource(T29 추가, 옵셔널·하위호환) — 메신저 훈련(UX-024)에서만
// 채워진다. 부재 시 기존과 동일하게 voice 세션으로 생성된다(functions/src/session/types.ts와 1:1).
// voiceSelectionSource(T30 추가, 옵셔널·하위호환, Architecture.md §13.6/UX-025) — 에스컬레이션
// 가능한 메신저 시나리오의 조건부 목소리 선택 결과(functions/src/session/types.ts와 1:1).
export type VoiceSelectionSource = "recorded" | "reused" | "fallback_male" | "fallback_female";

// difficultyLevel(T72 추가, 옵셔널·하위호환, docs/UX.md UX-029 · Architecture.md §15.3.2 · AC-064) —
// 드릴다운 마지막 단계에서 고른 훈련 강도. 서버가 enum 검증 후 세션에 기록하고, **응답의
// difficultyLevel로 실제 적용값을 되돌려준다**(요청값과 다르면 폴백이 일어난 것 — 조용히 진행하지
// 않고 사용자에게 알린다). functions/src/session/types.ts와 1:1.
export type CreateSessionRequest = {
  scenarioId: string;
  voiceId: string;
  sessionId?: string;
  channel?: "voice" | "messenger";
  surface?: "kakao" | "sms";
  messengerSkin?: "ios" | "samsung" | "default";
  skinSource?: "auto" | "manual" | "fallback";
  voiceSelectionSource?: VoiceSelectionSource;
  difficultyLevel?: DifficultyLevel;
  /** §88(UX D-131) — "이번 훈련 속 내 정보" 원값(선택 · 부재 = 카드 0). 서버가 검증해 카드로 만든다. */
  personaCardInput?: PersonaCardInput;
  /** §110.5(실기 신고 14) — 가족 사칭 시나리오에서 사기범이 참가자를 부를 호칭(`@/lib/familyAddress`). 부재 = 종전(원문 호칭). */
  familyAddress?: string;
  /** T-EL2 판정표 EL — 훈련 전 고른 발화 모델(부재 = 기본 Chirp). "elevenlabs"는 서버가 `voicePremium` 사용자만 허용. */
  voiceEngine?: "chirp" | "elevenlabs";
  /** 개발 단계 루트 강제 지정(`@/lib/devroute/devRouteOverride`) — 서버 `DEV_ROUTE_OVERRIDE=true` ∧ 풀에 있을 때만 적용. */
  forceVariantId?: string;
};
// isMock(채팅 화면 구현 시 반영, 서버는 이미 반환 중 — functions/src/session/index.ts:96): 서버가
// LLM 어댑터로 MockLlmClient를 썼다는 뜻(계약 드리프트 해소, API.md 갱신 권장).
export type CreateSessionResponse = {
  sessionId: string;
  openingMessage: ScammerMessage;
  maxUserTurns: number; // 기본값 10 (DECISIONS #10)
  maxSessionMs: number; // 기본값 360000 (6분, DECISIONS #10)
  isMock: boolean;
  // 실시간 음성 통화 전환(2026-07-22 사용자 결정) — 오프닝 대사 합성 오디오(서버가 이미 반환 중,
  // functions/src/session/types.ts와 1:1).
  openingAudioUrl?: string;
  // T72 — 서버가 실제로 확정해 기록한 난이도(§15.3.2). 요청값과 다르면 폴백이 일어난 것이다.
  difficultyLevel: DifficultyLevel;
};

// --- sendMessage (Track A · T7 · UX-006 · AC-003~005/AC-013/AC-024/AC-007) ---
// §113.2 — `photo: true` = 참가자가 기기 사진을 보냈다(사실만 — 이미지 · 파일 정보는 실리지 않는다 · `userText`는 서버가 무시).
// §121.7 — `duringCall`: 통화 중 대화방에서 보낸 카톡(functions/src/roleplay/types.ts와 1:1).
export type SendMessageRequest = {
  sessionId: string;
  userText: string;
  photo?: boolean;
  /** D-e — 사진 턴 종류(`"transfer-receipt"` = 앱이 만든 이체 완료 화면 캡처 · functions/src/roleplay/types.ts와 1:1). */
  photoKind?: "transfer-receipt";
  duringCall?: boolean;
  /** §129 에뮬 D2 — 이 탭에서 "받기" 뒤 지난 ms(`sendMessage` 래퍼가 채운다 · functions/src/roleplay/types.ts와 1:1). */
  answeredElapsedMs?: number;
  /** 2026-11-23 판정표 BL3′ — 참가자가 통화에서 말한 통장 잔액(원). functions/src/roleplay/types.ts와 1:1. 부재 = 종전. */
  spokenBalanceWon?: number;
  /** ⭐ C6 판정표 R(`bankapp/custodyRemaining.ts`) — 통화 1 출금 뒤 남은 예금(원 · 0 허용). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. */
  custodyRemainingWon?: number;
  /** ⭐ 2026-12-04 D4 판정표 CH — 남은 예금이 참가자가 답한 값(R1)인가(`true`만). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. */
  custodyAnswered?: true;
};
// isMock: 서버가 이미 반환 중이었으나(functions/src/roleplay/index.ts:137) 클라 타입에 누락돼
// 있던 계약 드리프트를 채팅 화면 구현 시 해소.
export type SendMessageResponse = {
  reply: ScammerMessage;
  turnCount: number;
  ended: boolean;
  // T192 C3(Architecture.md §79.5 · §79.19 (6) ⑧) — functions/src/roleplay/types.ts와 1:1.
  endReason?: "limit_reached" | "scammer_ended";
  /** §112 — 메신저에서 넘어온 통화에서 사기범이 끊었다(세션은 active · 화면이 끊김 안내 뒤 대화방으로 돌아간다). */
  scammerHungUp?: true;
  /** §142(카드사 고급 재구성) — 다통화 변형의 마지막이 아닌 통화가 끝났다(`ended` false · 세션 계속). functions/src/roleplay/types.ts와 1:1. */
  legEnd?: CallLegEnd;
  isMock: boolean;
  // 실시간 음성 통화 전환(2026-07-22 사용자 결정) — 사기범 응답 합성 오디오(서버가 이미 반환 중,
  // functions/src/roleplay/types.ts와 1:1).
  audioUrl?: string;
  /**
   * T30 추가(옵셔널, 하위호환) — 서버가 구조화 신호 또는 max-turn 폴백으로 이미 채널을 voice로
   * 전이시켰다는 뜻(functions/src/roleplay/types.ts와 1:1). 클라는 이 플래그만 보고 통화 전환
   * 연출(P-18)로 넘어간다 — 자유텍스트를 직접 분류하지 않는다(AC-024).
   */
  escalation?: { toChannel: "voice" };
  /**
   * T68 추가(옵셔널, 하위호환) — 이번 턴에 통화 중 문자가 도착했다는 뜻(폴백 텍스트 경로).
   * ⚠️ **렌더 소스가 아니다** — 화면은 `sessions/{sid}/inCallSms` 구독으로 그린다(실시간 경로와
   * 동일한 단일 소스). functions/src/roleplay/types.ts와 1:1.
   */
  sms?: { smsId: string };
};

// --- createRealtimeCall (UX-014 live phase · 2026-07-22 실시간 음성 대화 전환) ---
// 서버가 ElevenLabs 서명 URL을 발급해 브라우저가 speech-to-speech로 직접 대화한다. API 키는
// 서버에만 남는다(functions/src/realtime/index.ts와 1:1).
export type CreateRealtimeCallRequest = { sessionId: string };
export type CreateRealtimeCallResponse = {
  /**
   * 접속할 실시간 프로바이더.
   * - `elevenlabs`: 서명 URL 접속. 본인 목소리 클론 사용 가능(유료).
   * - `gemini`: 단기 토큰 접속. 무료 티어 가능하지만 고정 프리셋 음성만(generic 시나리오 전용).
   * - `none`: 실시간 불가 → 텍스트 폴백.
   */
  provider: "elevenlabs" | "gemini" | "none";
  /** ElevenLabs 서명 WebSocket URL. 그 외 프로바이더면 빈 문자열. */
  signedUrl: string;
  /** Gemini 단기 토큰 — 모델·시스템 프롬프트가 서버에서 고정돼 있다(클라가 바꿀 수 없음). */
  geminiToken: string;
  /** Gemini 접속 모델명. 그 외면 빈 문자열. */
  geminiModel: string;
  /** ElevenLabs에서 쓸 목소리(clone 시나리오는 본인 클론 id). Gemini는 고정 음성이라 빈 문자열. */
  voiceId: string;
  language: "ko";
  /** true = 실시간 대화 불가(키/설정 미비 또는 발급 실패) → 텍스트 폴백으로 진행. */
  isMock: boolean;
  /**
   * T72(Architecture.md §15.3.3/§15.6 G6) — 고른 난이도가 이 통화 경로에 **실제로 반영됐는가**.
   * ElevenLabs 경로는 프롬프트가 에이전트 쪽에 저장돼 있어 주입 지점이 없어 false다. 클라는 false면
   * 난이도 배지를 띄우지 않고(근거 없는 표기 금지) 미적용 사실을 알린다(조용한 미적용 금지).
   */
  difficultyApplied: boolean;
  /**
   * ⭐ T191(문자 도달 조건 · PRD AC-099) — 예전 `inCallSmsTriggers`(`smsId` + 고정 턴)를 대체한다. `true`면 이 세션의
   * 흐름 변형이 통화 중 문자를 선언했다는 뜻이고, 화면은 **사용자 발화 flush마다** `deliverInCallSms({ trigger:"backstop" })`
   * 로 서버에 묻는다(`none_pending`이면 멈춘다). 목적 · 시점 · smsId는 오지 않는다 — 발송 판정은 전부 서버다.
   * 문자를 선언하지 않은 세션은 필드 부재. functions/src/realtime/callTypes.ts와 1:1.
   */
  inCallSmsBackstop?: true;
  /**
   * T83(Architecture.md §16.1.5, UX-031/UF-011) — 확인 시도 무력화의 **가용 게이트만**
   * (몇 번째 사기범 턴 이후부터 확인 권유가 가능한가). **창구명·번호는 오지 않는다** — 오퍼 시점에
   * `deliverVerifyOffer`가 서버 카탈로그에서 렌더해 Firestore에 쓰고, 화면은 그 구독으로만 그린다.
   * **필드가 없으면 이 세션에는 확인 컨트롤이 존재하지 않는다**(카탈로그 없음 / 고급 아님 /
   * 난이도가 반영되지 않는 경로).
   */
  verifyOffer?: VerifyOfferTrigger;
  /**
   * ⭐ §59.6/§59.10 커밋 C(Architecture.md §59, G385/G386) — Live 도구 이름의 하향 전달. 클라는
   * `toolCall.functionCalls[].name`을 이 값과 **비교**해 어느 콜러블인지 정한다(하드코딩 금지,
   * G385). **부착 조건 = Gemini 프로바이더 && 도구가 하나라도 선언될 때만**(functions/src/realtime/
   * liveTools.ts와 1:1). `failureInstruction`은 콜러블이 아예 닿지 못했을 때 모델에게 돌려줄 서버
   * 소유 한국어 1줄(G386 — 클라가 저작하지 않는다).
   */
  liveTools?: LiveTools;
  /** §143 — 복제 목소리 통화(gemini 경로만). 있으면 Live 음성 대신 출력 전사를 이 WSS(GPT-SoVITS)로 합성해 재생한다. token은 암호문. */
  cloneTts?: { url: string; token: string };
  /** T-TTS2 — 일반 통화 Chirp 3 HD 합성(gemini 경로 · 복제 아님). 있으면 Live 음성 대신 출력 전사를 이 HTTP 중계로 합성해 재생하고, 실패하면 Live 음성으로 이어간다. token은 암호문. */
  speechTts?: { url: string; token: string; sampleRate: number };
  /** ⭐ 판정표 SB(2026-12-10) — 이 세션의 은행 이름(서버 `resolveFictionalBankName`). 통화 자막 · 전사 거르기가 세션 은행을 지우지 않게 하는 입력(`guardLiveScammerLine` 셋째 인자). functions/src/realtime/callTypes.ts와 1:1. */
  fictionalBankName?: string;
  /** 2026-12-22 사기범 인물 파일럿 — 이 통화 인물의 행동 값(값만). 있으면 화면이 화내는 차례 · 끝내는 차례를 정한다(`stallRecovery.ts` 판정표 C). functions/src/realtime/callTypes.ts와 1:1. */
  scammerBehavior?: { angerArmed: boolean; prankAnger: boolean; endAfterRefusals: number; closing: "silent_cut" | "thrown_line" | "retreat_line"; prankAngerFirst?: true; refusalLimits?: { beforeSms: number; afterSms: number } };
  /** 2026-12-24 시험 스위치 — Live 자체 음성 통화(합성 토큰 없음). "합성 실패 폴백"과 구분한다. 부재 = 종전. */
  nativeVoice?: true;
  /** 2026-12-23 — 인물의 앱 대사(끝 차례를 거둘 때 합성 목소리로 말한다). */
  scammerResumeLine?: string;
  scammerAngerLine?: string;
  /** §142 — 다통화 변형이면 이 토큰이 맡은 통화(서버 `relay`가 정한다 · functions/src/realtime/callTypes.ts와 1:1). 부재 = 종전. */
  /** §142 D2 — `entry`: 이 통화가 실제로 열린 방식(서버 `relay.entry`) — `dial`이면 참가자가 건 통화다. */
  callLeg?: { legIndex: number; callerLabel: string; entry?: "dial" | "transfer" | "incoming"; participantContext?: true; minorVoucherLeg?: true };
};
export type VerifyOfferTrigger = { availableAfterScammerTurns: number };
export type LiveTools = {
  sendPreparedSms?: string;
  offerVerificationDesk?: string;
  /** 클레임 실패 조기 응답 전용(§59.6 갱신 2) — 값은 서버 `VERIFY_DECLINE_ALREADY`의 사본이다. */
  verifyAlreadyAnnouncedInstruction?: string;
  /**
   * T192 C5(Architecture.md §79.5 · §79.19 (5) 6) — `end_call` 도구 이름과 콜러블 미도달 실패 문면은 **쌍**이다(둘 다 있거나
   * 둘 다 없다 — 서버 `functions/src/realtime/liveTools.ts` `LiveToolNames`와 1:1). 문면은 서버 소유(G386).
   */
  endCall?: string;
  endCallFailureInstruction?: string;
  /** ⭐ PR-B — 정당한 제3자 레그(대출 실행 확인 상담원)만. 결과 보고 도구 이름과 보고 실패 문면(쌍 — 서버 `buildGenuineLegToolNames`). */
  reportLoanReview?: string;
  reportLoanReviewFailureInstruction?: string;
  failureInstruction: string;
};

// --- deliverInCallSms / recordInCallSmsEvent (T68 · UX-027/UF-008 · AC-059/060/061) ---
// 통화 중 문자. functions/src/inCallSms/types.ts와 1:1.
//
// ⚠️ **읽기 전용 계약(AC-060)**: 답장·전달·전송 요청 타입이 존재하지 않는다. 실 URL 필드도
// 어느 타입에도 없다 — 링크는 표시 텍스트 + 인앱 가짜 랜딩 참조로만 표현된다(AC-032/045).
// ⭐ T191(문자 도달 조건 · PRD AC-099) — 요청이 "어느 문자(smsId)"에서 "어떤 목적(purpose)"으로 바뀌었다. 화면은
// smsId를 고르지 않는다. 판정 입력은 사용자 발화 수(`userTurns`) · 앵커는 `scammerTranscriptTurns`(둘 다 비어 있지 않은
// 전사 flush 수 — `src/lib/realtime/contextInjection.ts` `countTranscriptFlush`). 계약 원천은 `functions/src/inCallSms/types.ts`.
export type DeliverInCallSmsTrigger = "backstop" | "model_tool";
export type DeliverInCallSmsRequest = {
  sessionId: string;
  /** `trigger:"model_tool"`에서 — 모델이 도구 인자로 고른 목적 원값(검증은 서버). 백스톱은 보내지 않는다. */
  purpose?: string;
  userTurns: number;
  scammerTranscriptTurns: number;
  trigger: DeliverInCallSmsTrigger;
  /** §104 — 백스톱에서만: 사기범이 이미 "문자를 보냈다"고 말했다(`scammerClaimsSmsSent`). 서버는 게이트가 열린 순간 바로 보낸다. 부재 = 종전. */
  smsClaimed?: boolean;
  /** 판정표 CL(2026-11-08 · B1) — `smsClaimed`일 때만: 주장 문장이 가리키는 문자 목적(`smsClaimPurposes`). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. */
  smsClaimedPurposes?: ("identity" | "transfer" | "link")[];
  /** ⭐ 2026-11-24 판정표 HB — 직전 두 참가자 발화가 둘 다 적대(`participantHostileStreak`). 자동 백스톱만 보류한다. 부재 = 종전. */
  participantHostile?: boolean;
  /** ⭐ 2026-12-21 (A) — 참가자가 장난 · 거절만 이어 간다(클라 `participantDisengaged` · `true`만). 첫 문자 · 주장 · 모델 도구까지 문자를 보류한다. 부재 = 종전. */
  participantDisengaged?: boolean;
  /** ⭐ 2026-12-03 판정표 BQ(`bankApp.ts` `bankReaskPending`) — 처음 듣는 은행 답 뒤 되묻기 전. `true`만 인정 · 문자 백스톱(자동 · 주장) 보류. 부재 = 종전. */
  bankReaskPending?: boolean;
  /** ⭐ 2026-12-04 X2 판정표 SW — 참가자가 문자 속 화면을 진행 중(`true`만). 서버가 화면 기록 줄의 포기 재촉을 뺀다. 부재 = 종전. */
  screenInProgress?: true;
  /** ⭐ 2026-12-06 판정표 OP(`otpVerdict.ts` `otpVerdictPending`) — 인증번호 판정 미확정(`true`만). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. 부재 = 종전. */
  otpPending?: true;
  /** 2026-11-23 판정표 BL3′ — 참가자가 통화에서 말한 통장 잔액(원 · `spokenAccountFrom`). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. 부재 = 종전. */
  spokenBalanceWon?: number;
  /** ⭐ C6 판정표 R(`bankapp/custodyRemaining.ts`) — 통화 1 출금 뒤 남은 예금(원 · 0 허용). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. */
  custodyRemainingWon?: number;
  /** ⭐ 2026-12-04 D4 판정표 CH — 남은 예금이 참가자가 답한 값(R1)인가(`true`만). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. */
  custodyAnswered?: true;
  /** ⭐ 2026-12-06 이월 ② — 통화 대사에서 읽은 참가자 사실(나이대 · 신분 · 통장 없음 enum). 서버 계약 `functions/src/inCallSms/types.ts`와 1:1. 비면 싣지 않는다. 부재 = 종전. */
  participantFacts?: { ageBand?: "M1" | "M2" | "Y" | "A" | "S"; job?: "student" | "worker" | "selfEmployed" | "retired"; noAccount?: true };
};
// ⭐ §53.6 (3)(T118/R-1과 동형) — 전환(호 전환)이 끝난 오퍼가 연 문자에는 `announceInstruction`이
// 생략된다. 값이 없으면 클라는 주입하지 않는다.
export type DeliverInCallSmsStatus =
  | "delivered"
  | "already_delivered"
  | "too_early"
  | "too_soon"
  | "not_allowed"
  | "nudge"
  | "waiting"
  | "none_pending"
  // §115 — 백스톱: 남은 필수 문자는 없지만 후속 단계(대출 실행 유도 등)가 남았다 — 클라는 다음 발화에 다시 묻는다.
  | "goal_pending";
export type DeliverInCallSmsResponse = {
  /** `status==="delivered"`일 때만. */
  smsId?: string;
  announceInstruction?: string;
  status: DeliverInCallSmsStatus;
  /** 거부 4종(already_delivered · too_early · too_soon · not_allowed)에서만 — 서버 소유 문면. */
  declineInstruction?: string;
  /** `status==="nudge"`에서만 — 백스톱 넛지 1줄(서버 소유 · 맥락 주입). */
  nudgeInstruction?: string;
  /**
   * §132.9 — 백스톱 · `smsClaimed`(사기범이 이미 "문자를 보냈다"고 말함)인데 게이트 하한 전이라 `waiting`일 때만: "아직 안 갔다" 정정 1줄
   * (서버 소유 · 맥락 주입). 클라는 주장 1건당 1회만 넣는다. 하한은 그대로다(문자는 게이트가 열리면 주장 간격으로 바로 간다).
   */
  claimNotYetInstruction?: string;
  /** 2026-12-04 판정표 CL5′ — "보냈다" 주장 대상이 모두 이 통화 선언 밖일 때 정정 1줄(주장 1건당 1회 · 그 주장은 내린다). */
  claimUndeclaredInstruction?: string;
  /** §115 — `none_pending`에서 후속 단계까지 할 일을 마쳤을 때만 — 마무리 지시 1줄(서버 소유 · 맥락 주입 · 전사 0 · 1회). */
  wrapUpInstruction?: string;
  /**
   * A-1 ⑦ — `delivered`이고 필수 계좌·링크 문자일 때만(전환 뒤 생략). 참가자가 문자대로 마쳤다고 말하면 결과를 알리고
   * 다음 단계로 넘어가게 하는 조건형 1줄(서버 소유). ⚠️ 아직 어디서도 주입하지 않는다(클라 배선은 A-2).
   */
  confirmResultInstruction?: string;
  /**
   * R1(#465 실측) — 백스톱이고 아직 마치지 않은 화면 · 요구액보다 적게 보낸 이체가 있을 때만: 화면 기록 · 재촉 단계 1줄(서버 소유).
   * 클라는 맥락 주입(`screenStatus`)으로 넣고, 이 값이 있으면 `none_pending`이어도 다음 발화에 다시 묻는다.
   */
  screenStatusInstruction?: string;
  /** 자체 음성 · 모델 도구 · `too_early`에서만 — 이 통화의 첫 필수 문자라 다음 차례에 주장처럼 다시 물어도 된다. */
  retryNextTurn?: true;
};
// T123/AC-080 — `landing_submitted` = "그 문자가 연 가짜 랜딩의 폼을 제출했다"는 **사실 하나**.
// ⛔ 참가자 입력값(계좌번호·예금주명)을 담을 필드가 아래 요청 타입에 **존재하지 않는다**(AC-045).
// §101 — 여러 화면 사이트(검찰 고급 자산 검수 사이트)의 이체 전 단계 버튼 3값(본인 확인 · 코인 전환 · 금액 입력 뒤 다음). 고정 값뿐이다.
export type InCallSmsEvent =
  | "opened"
  | "link_tapped"
  | "landing_submitted"
  | "landing_identity"
  | "landing_converted"
  | "landing_amount"
  // ⭐ 2026-11-07(사용자 결정 D-G4) — 금 거래소 구매 화면의 고액 구매 확인 질문에서 "수사기관 요구를 받았다"를 골라 구매가 보류됐다는 사실 하나(고정 값 ·
  // 답 내용 · 금액 · 중량은 싣지 않는다 — AC-045 · G138). 금 거래소 화면(`GOLD_LANDINGS`) 문서에서만 받는다.
  | "landing_held";
export type RecordInCallSmsEventRequest = {
  sessionId: string;
  smsId: string;
  event: InCallSmsEvent;
  /** N1 — `landing_submitted`에서만: 보낸 금액이 요구액보다 적은가 · 같은가 · 많은가(⛔ 금액 값 0 — G138). 부재 = 모름. */
  amountComparison?: AmountComparison;
  /** 판정표 SF3 — `amountComparison`이 `less`일 때만: 남은 출금 가능 합계로도 모자란 금액을 못 채운다(참 하나뿐 · ⛔ 금액 값 0 — G138). 부재 = 채울 수 있음 · 모름. */
  shortfallUncoverable?: true;
};
export type RecordInCallSmsEventResponse = {
  recorded: true;
  /**
   * §132.7 — `landing_submitted`를 **처음** 기록했을 때만: 실시간 사기범에게 넣을 맥락 1줄(서버 소유 문면 · 클라 저작 0).
   * 부재 = 넣을 것 없음(다른 이벤트 · 이미 기록됨). 폴백 경로는 쓰지 않는다.
   */
  contextInstruction?: string;
  /** 자체 음성 통화만 — 이 화면 뒤에 할 일(위 문장에도 들어 있다). 연결이 다시 맺어지면 화면이 새 세션에 다시 넣는다. */
  nextStepMemo?: string;
};

// --- recordMockScreenEvent (T84 · UX-023 kind=`app-install`/UF-012 · AC-072/AC-073) ---
// 인앱 모의 화면 상호작용 기록. functions/src/mockScreens/types.ts와 1:1(API.md 부록 A).
//
// ⚠️ **참가자 입력을 받지 않는다**(AC-045 유지): 인자는 세션 id·랜딩 id·고정 enum 3개뿐이다.
// ⚠️ **AC-072 구조적 금지**: 실 설치 파일·스토어 URL·실존 앱명·OS 권한 목록에 해당하는 필드가
// 요청·응답 어디에도 존재하지 않는다. 호출 주체는 **페이지**이고 목업 컴포넌트가 아니다 —
// `MessengerFakeLanding`의 "네트워크 경로 부재" 불변식을 kind 추가 후에도 유지하기 위해서다.
// T123/AC-080 — `submitted`("입력 폼 제출")는 `consented`("가짜 **권한 허용**")와 **다른 축**이다.
export type MockScreenEvent = "shown" | "consented" | "submitted";
export type RecordMockScreenEventRequest = {
  sessionId: string;
  landingId: string;
  event: MockScreenEvent;
  /**
   * T194-c-1(docs/Architecture.md §84.5.3 · §84.15.3) — 통화 중 문자로 연 설치 화면(Q2)에만 **필수**(서버가 부재면 거부) · 메신저 경로는 보내지
   * 않는다(무시된다). ⛔ 응낙 시점의 사기범 턴 계수는 보내지 않는다 — 앵커는 서버가 문자 문서에서 복사한다.
   */
  callMode?: "realtime" | "fallback";
  /** N1 — 이체 화면 `submitted`에서만: 보낸 금액이 요구액보다 적은가 · 같은가 · 많은가(⛔ 금액 값 0 — G138). 부재 = 모름. */
  amountComparison?: AmountComparison;
  /** 판정표 SF3 — 위 `RecordInCallSmsEventRequest.shortfallUncoverable`과 같다(이체 화면 `submitted` · `less`일 때만). */
  shortfallUncoverable?: true;
};
/** N1 — 이체 화면 제출의 요구액 대비 비교(서버 `roleplay/screenAction.ts` `AmountComparison`과 같은 값). */
export type AmountComparison = "less" | "equal" | "more";
export type RecordMockScreenEventResponse = {
  ok: true;
  /**
   * ⭐ U2(2026-11-01) — 통화 중 설치 화면(Q2)의 **첫 응낙**이 실시간 통화에서 왔을 때만: 실시간 사기범에게 넣을 맥락 지시 1줄(설치 · 권한 허용을 마쳤다).
   * 클라는 맥락 주입(`installConsented`)으로 넣는다. 폴백 · 두 번째 응낙 · 메신저 표면 · 호 전환 뒤 = 부재.
   */
  contextInstruction?: string;
};

// §128(7) — 화면 행동(설치 응낙 · 입력 제출) 뒤 사기범이 먼저 보내는 메시지(functions/src/roleplay/screenActionFollowUp.ts와 1:1).
// ⛔ 화면 입력값은 요청에 없다(AC-045 — 세션 id · 화면 id뿐).
export type RequestScreenActionFollowUpRequest = { sessionId: string; landingId: string };
export type RequestScreenActionFollowUpResponse = {
  /** 저장한 사기범 메시지의 turnIndex(저장 0이면 없음). */
  turnIndex?: number;
  /** 대사가 전화를 예고했고 서버가 통화로 전환했다. */
  escalation?: { toChannel: "voice" };
};

// --- deliverVerifyOffer / deliverVerifyReconnect (T83 · UX-031/UF-011 · AC-071/AC-019) ---
// 확인 시도 무력화(모의 확인 전화). functions/src/verifyIntercept/types.ts와 1:1.
//
// ⚠️ **실 발신 표면 부재(AC-019 하드)**: 요청 타입에 전화번호·URL·발신 대상 필드가 **존재하지
// 않는다** — 이 화면에는 자유 입력 필드가 없고, 참가자가 할 수 있는 것은 "안내받은 번호로
// 걸어보기" 버튼 탭뿐이다. 응답에도 창구명·번호가 없다(화면은 Firestore 구독으로만 그린다 —
// 단일 렌더 소스). 두 콜러블은 **어떤 통신·전화 API도 호출하지 않는다**(인앱 재현).
export type VerifyCallMode = "realtime" | "fallback";
/**
 * ⭐ **§38.4 후보 E — 2단 오퍼**(실시간 경로 전용). `announce`는 지시만 받고 **문서를 만들지
 * 않는다**, `commit`은 예고 턴이 끝난 뒤 문서를 만든다 ⇒ **문서 존재 = 예고 완료**가 성립해
 * 컨트롤이 예고보다 먼저 뜨지 않는다. **부재 = 종전 동작**(폴백 경로가 그대로 쓴다).
 */
export type VerifyOfferStage = "announce" | "commit";
// ⭐ §59.6/§59.10 커밋 B — `trigger?` 옵셔널 1개 추가. 부재 = 오늘 동작. 아직 이 필드를 보내는
// 호출부는 없다(§59 커밋 C 이전) — 회귀 0.
export type DeliverVerifyOfferTrigger = "backstop" | "model_tool";
export type DeliverVerifyOfferRequest = {
  sessionId: string;
  callMode: VerifyCallMode;
  /** `callMode==="realtime"`일 때만 필요(폴백은 서버가 직접 센다). */
  scammerTurns?: number;
  stage?: VerifyOfferStage;
  trigger?: DeliverVerifyOfferTrigger;
};
/**
 * ⚠️ **T118/R-1** — `announceInstruction`은 **옵셔널**이다. 호 전환이 이미 끝난(`placedAt`) 오퍼에는
 * 서버가 싣지 않는다(§25.5 (4)). 값이 없으면 클라는 **주입하지 않는다** — 전환 이후의 확인 권유는
 * 참가자가 겪은 사실과 모순이기 때문이다.
 */
export type DeliverVerifyOfferStatus = "announced" | "too_early" | "already_announced";
export type DeliverVerifyOfferResponse = {
  offerId: string;
  announceInstruction?: string;
  /** ⭐ §59.6/§59.11 — 관측용. 오늘 이 값을 읽는 호출부는 없다(추가만 됐다). */
  status: DeliverVerifyOfferStatus;
  declineInstruction?: string;
};
export type DeliverVerifyReconnectRequest = {
  sessionId: string;
  offerId: string;
  callMode: VerifyCallMode;
  scammerTurns?: number;
};
/**
 * ⚠️ **T118/A5** — `transferStateLine`은 전환 이후 사기범 턴 경계마다 클라가 **다시 넣는** 전환 상태
 * 단언 1줄이다(§25.3). 서버 카탈로그가 소유하며 클라는 값을 만들지 않는다(**G101**).
 */
export type DeliverVerifyReconnectResponse = {
  reconnectInstruction: string;
  transferStateLine: string;
};

// --- submitRealtimeTranscript (finding #1 · 2026-07-23) ---
// 실시간 음성 통화 대화를 리포트가 분석할 수 있도록 종료 직전에 전사를 제출한다.
/**
 * §57.2 (6) 처방 D1 — `atMs`: 이 턴이 실제로 발생한, `answeredAtMs` 기준 **상대 ms**. 부재 =
 * 서버가 현행 합성 로직(제출 시각 + 턴 인덱스×1초)을 그대로 쓴다(무백필 · 과거 세션 무영향).
 */
export type TranscriptTurn = { role: "user" | "scammer"; text: string; atMs?: number };
/**
 * §55 D3 — `openingNotSpoken`: 이 세션의 오프닝(`turnIndex:0`) 대사가 **참가자에게 낭독되지
 * 않았는가**. 부재 = `false` = 종전 동작.
 *
 * ⛔ 서버는 이 플래그 없이 추론하지 않는다(**G351**) — Gemini로 시작했다가 폴백으로 강등된
 * 세션에서는 그 대사가 **실제로 표시·재생되므로**, "전사를 제출했으니 안 들렸다"로 추론하면
 * 참가자가 본 대사를 리플레이에서 지운다. 판별자를 아는 층은 클라 하나뿐이다.
 */
/**
 * §57.2 (6) 처방 D1 — `answeredAtMs`: 참가자가 "받기"를 누른 시각(클라 타임스탬프). 부재 =
 * 서버가 `session.createdAt`으로 대체(둘 다 없으면 리포트 라벨 산출은 현행 합성 로직 그대로 —
 * `docs/Architecture.md` §57.2 (6)).
 */
/**
 * 전사 재전송(외부 보안 점검 2차) — `batchId`: 제출 1회마다 새로 만드는 값(`submitRealtimeTranscript.ts`가 채운다). 서버는 같은
 * 값으로 다시 온 제출을 저장하지 않는다(부재 = 서버가 내용 해시로 거른다).
 */
export type SubmitRealtimeTranscriptRequest = {
  sessionId: string;
  turns: TranscriptTurn[];
  openingNotSpoken?: boolean;
  answeredAtMs?: number;
  batchId?: string;
  /** 2026-11-06 — 레그 끝 통화 진단 요약(숫자 · 상태값만 · `src/lib/realtime/callDiagSummary.ts`). 부재 = 로그 없음. */
  diag?: CallDiagSummary;
};
export type SubmitRealtimeTranscriptResponse = { written: number };

// --- endSession (Track B · T8 · UX-007 · AC-006/AC-007/AC-021) ---
// T192 C4(Architecture.md §79.19 (6) ④ · G557) — 서버 허용목록 `END_SESSION_ALLOWED_REASONS`와 같은 3값(옛 `completed` ·
// `deceived`는 사용처 0 · 서버가 거절). `scammer_ended`는 서버 승인 표식이 없으면 서버가 `user_ended`로 기록한다.
export type EndSessionReason = "user_ended" | "limit_reached" | "scammer_ended";
export type EndSessionRequest = {
  sessionId: string;
  endReason: EndSessionReason;
  /** 통화를 끊은 뒤 지난 ms(서버 `resolveEndedAtMs`). 부재 = 서버가 받은 시각. */
  endedAgoMs?: number;
  /** 2026-11-06 — 세션 끝 통화 진단 요약(숫자 · 상태값만). 부재 = 로그 없음. */
  diag?: CallDiagSummary;
  /** 2026-11-07 — 통화 화면의 통화 종료 버튼으로 끝냈을 때만(`endReasonHint.ts` B1 · 서버 `session/endReason.ts` H1). 부재 = 그 밖 모든 종료. */
  hangupButton?: true;
};
export type EndSessionResponse = { status: "ended"; reportPending: true };

// --- requestScammerHangup (T192 C1 · Architecture.md §79.5 · AC-103) ---
// 실시간 `end_call` 도구 호출의 서버 판정(functions/src/scammerHangup/types.ts와 1:1). 세션을 끝내지 않는다.
// `guidance`는 서버 소유 문면이다 — 클라는 그대로 도구 응답에 싣고 한국어를 저작하지 않는다(G386 · G516).
export type ScammerHangupStatus =
  | "not_active"
  | "wrong_channel"
  | "not_last_leg"
  | "mock_turn"
  | "blocked_transfer"
  | "blocked_follow_up"
  | "blocked_decision"
  | "blocked_screen"
  | "too_early"
  | "blocked_pending"
  | "limit_reached"
  | "already_accepted"
  | "accepted";
export type RequestScammerHangupRequest = {
  sessionId: string;
  // T192 C3(§79.19 (2) 8) — 사용자 발화 수(S5b `send_prepared_sms`와 같은 클라 식 — 호출부 배선은 C5).
  userTurns: number;
  pendingInstruction: boolean;
  kind?: string;
  // 판정표 VD(2026-11-24) — 이 통화의 참가자 줄에 송금 이행 보고("보냈어요")가 있는가. 부재 = 모름(서버 종전 판정).
  participantSaidSent?: boolean;
  // 2026-12-02 판정표 QC7(장난 참가자 결정 D4) — 클라 침묵 확인이 끝내기 신호까지 갔고 그 뒤 참가자 발화가 없다(클라 주장값). 참이면 `give_up` 끊기의 5행 하한 예외. 부재 = 종전.
  participantSilent?: boolean;
  /** ⭐ 2026-12-04 X2 판정표 SW — 참가자가 문자 속 화면을 진행 중(`true`만). 서버 4-d행이 `give_up`을 막는다. */
  screenInProgress?: true;
  /** ⭐ 2026-12-06 under14 포기 시점 — 참가자가 만 14세 미만이라 밝혀 클라가 포기 지시를 넣었다(클라 주장값 · `true`만). 참이면 `give_up` 끊기의 4-d · 5행을 건너뛴다(안전 장치 — 한 대답 안에서 끝낸다). 부재 = 종전. */
  participantUnder14?: true;
  /** ⭐ 2026-12-21 브라우저 재검증 판 5 — 사기범이 이번 차례에 아무 말 없이 곧바로 끊으려 했다(`true`만). 서버가 승인 문면을 "마무리 한 문장을 말하라"로 고른다. 판정 무관. */
  silentBeforeHangup?: true;
  /** ⭐ 2026-12-21 사용자 결정 — 참가자가 장난 · 거절만 이어 간다(`true`만). 서버가 `give_up` 끊기를 4 · 4-b행에서 막지 않는다. */
  participantDisengaged?: true;
  /** 2026-12-28 판정표 TU — 마지막 화면 제출 뒤 참가자가 더 보내지 않겠다고 했다(`true`만 · `declinesTopUp`). 모자란 이체면 서버가 `goal` 끊기를 막지 않는다. */
  shortfallDeclined?: true;
};
export type RequestScammerHangupResponse = {
  status: ScammerHangupStatus;
  guidance: string;
  /** §142 — 다통화 변형의 마지막이 아닌 통화 끝(세션 계속 · 화면이 다음 통화를 연다). functions/src/scammerHangup/types.ts와 1:1. */
  legEnd?: CallLegEnd;
};

// --- startCallLeg (§142 카드사 고급 재구성 · functions/src/callLegs/request.ts와 1:1) ---
/** 통화가 끝난 방식 — `dial` = 참가자가 다시 건다(또는 상대가 다시 건다 · D4) · `transfer` = 호 전환. */
/** ⭐ PR-B — `incoming` = 이 통화가 끝난 뒤 다음 사람이 참가자에게 전화를 걸어 온다(조건 화면을 마쳤을 때만 — 서버 `not_ready(screen_pending)`이면 훈련 끝). */
export type CallLegEnd = { exit: "dial" | "transfer" | "incoming" };
// ⚠️ 2026-11-07 — `hangup`(참가자가 통화를 먼저 끊음 → `ended`)은 **클라가 먼저** 둔 계약이다(서버 구현은 서버 세션 몫 · 메인 세션 보고).
// 서버가 아직 모르면 `invalid-argument`로 거절하고, 화면은 종전대로 훈련을 끝낸다(`afterHangupResponse` 2행 — 배포 순서와 무관).
// 2026-12-06 P2(D1) — `participantFacts` = 대사에서 읽은 나이대 · 신분 · 통장 유무 판정값(서버가 enum만 검증 · 대화 원문 0).
export type StartCallLegRequest = {
  sessionId: string;
  action: "dial" | "transfer" | "callback" | "hangup";
  dialed?: string;
  participantFacts?: { ageBand?: "M1" | "M2" | "Y" | "A" | "S"; job?: "student" | "worker" | "selfEmployed" | "retired"; noAccount?: true };
  /** 2026-12-22 — 시도 id(`[A-Za-z0-9_-]` 8~64). 응답 유실 재시도 내내 같다 — 서버가 다음 통화를 두 번 열지 않는다. 옛 서버는 무시한다. */
  attemptId?: string;
};
export type StartCallLegResponse =
  // 2026-11-07 — `rejoin` = 참가자가 끊은 같은 레그를 같은 인물로 다시 이었다(서버 `callLegs/request.ts`와 같은 값 · 부재 = 새 통화).
  | { status: "connected"; legIndex: number; callerLabel: string; entry: "dial" | "transfer" | "incoming"; rejoin?: "redial" | "callback"; carryIdentity?: true }
  | { status: "ended" }
  | { status: "genuine"; number: string; contactLabel?: string; notice: readonly string[] }
  | { status: "unknown_number" }
  | { status: "not_ready"; reason: "not_multi_call" | "leg_in_progress" | "no_next_leg" | "wrong_action" | "screen_pending" };

// --- recordLoanReview (⭐ PR-B · functions/src/callLegs/loanReview.ts와 1:1) ---
export type LoanReviewOutcome = "approved" | "held";
/** ⭐ 2026-11-12 판정표 LR — `userTurns` = 세션 누적 사용자 발화 수(문자 콜러블과 같은 값 · 응답 중인 발화 포함). */
export type RecordLoanReviewRequest = { sessionId: string; outcome: LoanReviewOutcome; userTurns?: number };
/** `pending` = 판정표 LR3(확인 질문의 답을 다 듣지 않아 기록하지 않았다 — `guidance`가 남은 질문을 묻게 한다). */
export type RecordLoanReviewResponse = { recorded: boolean; outcome: LoanReviewOutcome; guidance: string; pending?: true };

// --- updateMessengerSkin (T29 · UX-022 · AC-031/P-16) ---
// 메신저 채팅(UX-022)의 UA 자동 감지·수동 전환 결과를 세션 문서에 지속한다(리포트·새로고침·
// 수동 전환 유지 목적). sessions/{sessionId}는 firestore.rules가 클라 write를 전부 거부하므로
// 콜러블이 필요하다(functions/src/session/types.ts와 1:1).
export type UpdateMessengerSkinRequest = {
  sessionId: string;
  messengerSkin: "ios" | "samsung" | "default";
  skinSource: "auto" | "manual" | "fallback";
};
export type UpdateMessengerSkinResponse = {
  messengerSkin: "ios" | "samsung" | "default";
  skinSource: "auto" | "manual" | "fallback";
};

// --- requestEscalation (T30 · UX-022 명시 "전화로 확인" 버튼 · §13.3/AC-034) ---
// functions/src/session/types.ts와 1:1.
// 실기 신고 4(2026-10-21) — `via: "voice_talk"`: 통화로 이어지지 않는 카톡형 세션이면 `{ voiceTalk: "unanswered", turnIndex }`(남긴 사기범 메시지의 turnIndex).
// §123 — `voice_talk_dial` = 대화방 보이스톡 발신(참가자가 건 통화로 기록 · functions/src/session/types.ts와 1:1).
export type RequestEscalationRequest = { sessionId: string; via?: "voice_talk" | "voice_talk_dial" };
export type RequestEscalationResponse = { escalation: { toChannel: "voice" } } | { voiceTalk: "unanswered"; turnIndex: number };

// --- requestReverseEscalation (T40 fast-follow · UX-014 명시 "메시지로 전환" 버튼 · §13.1/AC-039) ---
// functions/src/session/types.ts와 1:1. requestEscalation과 반대 방향(보이스→메신저), 명시 버튼만
// 지원(구조화 신호·max-turn 폴백 없음 — T40 판단, docs/Tasks.md T40 행 참고).
// §110.4(실기 신고 13) — `followUp: true` = 통화를 끊고 돌아가는 경우(사기범이 통화 내용을 반영한 메시지 1건을 먼저 보낸다).
export type RequestReverseEscalationRequest = { sessionId: string; followUp?: boolean };
// §112 — `scammerLeft` = 사기범이 목표를 이루고 통화를 끊어 세션이 끝났다(대화방은 "상대방이 채팅방을 나갔습니다").
export type RequestReverseEscalationResponse = {
  escalation: { toChannel: "messenger" };
  followUpTurnIndex?: number;
  scammerLeft?: true;
};

// --- generateReport (Track A · T9 · UX-008 · AC-008/AC-009/AC-026) ---
export type GenerateReportRequest = { sessionId: string };
export type GenerateReportResponse = { reportId: string };

// --- judgeRewindAnswer (T70 · UX-028/UF-009 · AC-062/AC-063, Architecture.md §15.2.3) ---
// functions/src/rewind/types.ts와 1:1. 원 리포트는 읽기 전용으로만 참조되며 이 호출은
// reports/{rid}/rewindAttempts에만 append한다(AC-007 불변식 보호, ADR-0008).
export type RewindVerdict = "good" | "risky" | "unclear";
export type JudgeRewindAnswerRequest = {
  reportId: string;
  momentIndex: number;
  answerText: string;
};
export type JudgeRewindAnswerResponse = {
  verdict: RewindVerdict;
  reason: string;
  /** 판정 불가(unclear)여도 항상 채워져 온다(학습 최소 보장). */
  correctAction: string;
  judgedBy: "llm" | "rule";
};

// --- createChallenge / deleteChallenge (Track A/C · T36 · UX-019/020 · AC-041/044/048/049) ---
// functions/src/challenge/types.ts와 1:1. shareToken은 createChallenge 응답에서만 평문 반환되고
// 서버 어디에도 저장되지 않는다(§14.4) — 클라도 sessionStorage 등에 지속시키지 않는다.
// difficultyLevel(T72 추가, UX-019/UX-029, AC-064) — 발신자가 고른 "상대가 겪을 강도".
export type CreateChallengeRequest = {
  scenarioId: string;
  displayName: string;
  difficultyLevel?: DifficultyLevel;
  /** §88(UX D-131) — 발신자가 넣은 받는 분 정보 원값(선택 · 부재 = 카드 0). 받는 사람에게는 통화가 끝날 때까지 보이지 않는다. */
  personaCardInput?: PersonaCardInput;
  /** §144 — 보이스 clone 시나리오에서 필수(보낼 목소리 프로필). */
  voiceProfileId?: string;
  /** W6+c — 맞춤 설정(가족 사고 · 손주 · 자녀 납치만 · 부재 = 종전). `autoFilled` · 표 밖 키는 싣지 않는다(서버가 거부). */
  challengeCustom?: ChallengeCustomRequest;
};
export type ChallengeRelation = "son" | "daughter" | "grandson" | "granddaughter";
export type ChallengePurposeTag = "settlement" | "repair" | "money" | "voucher";
export type ChallengePlaceKind = "회사" | "대학교" | "고등학교" | "학원" | "군부대" | "기타";
export type ChallengeCustomRequest = {
  relation?: ChallengeRelation;
  familyAddress?: "엄마" | "아빠" | "할머니" | "할아버지";
  purposeTag?: ChallengePurposeTag;
  demandWon?: number;
  knownInfo?: { recipientName?: string; region?: string; placeKind?: ChallengePlaceKind };
};
export type CreateChallengeResponse = {
  challengeId: string;
  shareToken: string;
  linkExpiresAt: string;
  /** W6+c Q1 — 서버가 확정한 맞춤 요약(자동값 포함). 부재 = 맞춤 요청 없음 · 옛 서버. */
  challengeCustom?: {
    familyAddress?: "엄마" | "아빠" | "할머니" | "할아버지";
    purposeTag?: ChallengePurposeTag;
    demandWon: number;
    autoFilled: ("relation" | "purposeTag" | "demandWon")[];
  };
};
export type DeleteChallengeRequest = { challengeId: string };
// --- 목소리 프로필(§144 · DECISIONS #257) — functions/src/challenge/types.ts와 1:1 ---
export type SaveVoiceProfileRequest = {
  sessionId: string;
  label: string;
  retentionDays: 7 | 30;
  consented: true;
  consentTextVersion: string;
};
export type SaveVoiceProfileResponse = { profileId: string };
export type DeleteVoiceProfileRequest = { profileId: string };
export type DeleteVoiceProfileResponse = { status: "deleted"; deletedChallengeCount: number };
export type DeleteChallengeResponse = { status: "deleted" };

// --- deleteMyAccount (점검표 U6 · functions/src/account/deleteAccount.ts와 1:1) ---
export type DeleteMyAccountRequest = { scope: "records" | "account"; confirm: true };
export type DeleteMyAccountResponse = {
  ok: boolean;
  scope: "records" | "account";
  counts: { voiceProfiles: number; challenges: number; sessions: number; reports: number };
  failed: string[];
  accountDeleted: boolean;
};

// --- listMyChallenges (Track A/C · T36 · UX-020 · reviewer 리뷰 Critical #1 수정) ---
// functions/src/challenge/types.ts와 1:1. voiceId/linkTokenHash 등 민감 필드는 응답에 절대 싣지
// 않는다 — firestore.rules의 challenges read는 전면 거부로 좁혀졌고 이 콜러블이 유일한 조회 경로다.
export type ListMyChallengesRequest = Record<string, never>;
export type ListMyChallengesItem = {
  challengeId: string;
  displayName: string;
  status: string;
  resultSharingConsented: boolean;
  suspicionTimeLabel: string | null;
  createdAt: string | null;
  // T49(#20 · MVP #20 · Architecture.md §14.8.3) — 부재 없이 항상 확정값. 메신저 챌린지는
  // suspicionTimeLabel이 항상 null임을 화면(UX-020)이 재확인할 수 있게 한다(AC-055/OQ-31).
  channel: "voice" | "messenger";
  // T56(#23 · MVP #23 · Architecture.md §14.9.3) — 부재→"clone". generic 보이스 챌린지도
  // suspicionTimeLabel이 항상 null임을 화면(UX-020)이 재확인할 수 있게 한다(AC-058/OQ-32).
  voiceMode: "clone" | "generic";
  /** §144 — 소스 목소리 프로필(부재 = null). */
  voiceProfileId: string | null;
  /** U03 — 공유 동의한 경우에만 결과 요약 · 아니면 null(functions/src/shared/types.ts ChallengeResultSummary와 1:1). */
  resultSummary: ChallengeResultSummarySource | null;
};
export type ChallengeResultSummarySource = {
  completed: boolean;
  suspicionTimeLabel?: string;
  outcome?: "held" | "deceived";
  paymentComplied?: true;
  defenseAction?: "hangup" | "screen_held" | "official_check";
  missedSignals?: { tactic: string; timeLabel: string }[];
};
export type ListMyChallengesResponse = { challenges: ListMyChallengesItem[] };

// --- getChallengeLanding / consentChallenge / reportChallenge / setChallengeResultSharing ---
// (Track A/C · T37 · UX-021/018 · AC-040/042/043/048/049, §14.7/ADR-0006)
// functions/src/challenge/types.ts와 1:1.
export type ChallengeReportReason = "unwanted" | "harassment" | "impersonation_concern" | "other";

export type GetChallengeLandingRequest = { token: string };
export type GetChallengeLandingResponse = {
  displayName: string;
  status: string;
  expired: boolean;
  // T49(#20 · MVP #20 · Architecture.md §14.8.2) — 부재 없이 항상 확정값. 동의 후 UX-014(voice)
  // vs UX-022(messenger) 라우팅을 이 값으로 분기한다(D-28).
  channel: "voice" | "messenger";
  // T72(§15.3.2 · UX-021 · AC-040/064) — 발신자가 고른 강도. 동의 **전에** 표시해 사전 동의의
  // 정보량을 늘린다(고급이면 "강한 압박" 고지). 게이트 로직은 무변경(D-42/AC-065).
  difficultyLevel: DifficultyLevel;
};

// consentChallenge는 익명 사인인 후(§14.7/ADR-0006 A1) 호출한다 — 클라가 동의 탭 시점에
// signInAnonymously로 임시 uid를 먼저 확보한 뒤 이 콜러블을 호출해야 한다.
export type ConsentChallengeRequest = { token: string };
export type ConsentChallengeResponse = {
  sessionId: string;
  openingAudioUrl?: string;
  // 사용자 신고(2026-07-24) — 실시간 통화에서 사용자가 먼저 말해야 하던 문제 수정. createSession과
  // 동일하게 generateOpeningLine 결과 텍스트를 함께 반환해 ElevenLabs 세션의 firstMessage로 쓴다.
  // resume(재개, 신규 동의 아님) 시에는 새 오프닝을 만들지 않으므로 비어 있다.
  openingMessageText?: string;
};

export type ReportChallengeRequest = {
  token: string;
  reason: ChallengeReportReason;
  note?: string;
};
export type ReportChallengeResponse = { status: "reported" };

export type SetChallengeResultSharingRequest = { token: string; share: boolean };
export type SetChallengeResultSharingResponse = { shared: boolean };

// --- getBeginnerBriefing (T72 · UX-029 초급 사전 브리핑 · Architecture.md §15.3.4 · AC-066) ---
// functions/src/scenarios/briefingTypes.ts와 1:1. 반환되는 것은 **수법 라벨뿐**이며 페르소나·대사
// 예시·가드레일 원문은 서버에 남는다(ADR-0004). 세션 **시작 전** 화면에서만 소비되고, 대화 중
// 실시간 판정 표시에는 쓰지 않는다(D-6 유지).
export type GetBeginnerBriefingRequest = { scenarioId: string };
export type GetBeginnerBriefingResponse = { signals: string[] };
