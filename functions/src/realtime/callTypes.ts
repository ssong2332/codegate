// createRealtimeCall 콜러블 요청/응답 — src/lib/api/types.ts(클라 계약)와 1:1(API.md 관례).
export type CreateRealtimeCallRequest = { sessionId: string };
export type CreateRealtimeCallResponse = {
  /** 접속할 실시간 프로바이더. `none`이면 실시간 불가 → 텍스트 폴백. */
  provider: "elevenlabs" | "gemini" | "none";
  /** ElevenLabs 서명 WebSocket URL. 그 외 프로바이더면 빈 문자열. */
  signedUrl: string;
  /** Gemini 단기 토큰(모델·프롬프트가 서버에서 고정돼 있음). 그 외면 빈 문자열. */
  geminiToken: string;
  /** Gemini 접속 모델명. 그 외면 빈 문자열. */
  geminiModel: string;
  /** ElevenLabs에서 쓸 목소리(clone 시나리오는 본인 클론 id). Gemini는 고정 음성이라 빈 문자열. */
  voiceId: string;
  language: "ko";
  /** true = 실시간 대화 불가(키/설정 미비 또는 발급 실패) → 클라는 텍스트 폴백으로 진행. */
  isMock: boolean;
  /**
   * T72(§15.3.3/§15.6 G6) — 사용자가 고른 난이도가 이 통화 경로에 실제로 반영됐는가.
   * ElevenLabs 경로는 프롬프트가 에이전트 쪽에 있어 주입 지점이 없으므로 false.
   * 클라는 false면 난이도 배지를 표시하지 않는다(근거 없는 표기 금지).
   */
  difficultyApplied: boolean;
  /**
   * ⭐ T191(문자 도달 조건 · PRD AC-099) — 예전 `inCallSmsTriggers`(`smsId` + 고정 턴)를 대체한다. `true`면 이 세션의
   * 흐름 변형이 통화 중 문자를 선언했다는 뜻이고, 클라는 **사용자 발화 flush마다** `deliverInCallSms({ trigger:"backstop" })`
   * 로 서버에 묻는다(서버가 `none_pending`을 주면 멈춘다). 목적 · 시점 · smsId는 내려가지 않는다(설계 금지 X1 —
   * 도착 전 흐름 0). 선언이 없으면 필드 부재.
   *
   * ⚠️ 클라 카운팅은 §13.5 스킨과 같은 **프레젠테이션 층위**다 — 어떤 안전 판정도 게이팅하지 않는다.
   */
  inCallSmsBackstop?: true;
  /**
   * T83(§16.1.5, API.md T79 증분) — 확인 시도 무력화(UF-011)의 **가용 게이트만**. 창구명·번호·모델
   * 지시는 포함하지 않는다(오퍼 시점에 `deliverVerifyOffer`가 서버 카탈로그에서 렌더 — 사전 유출
   * 방지). **부착 조건 3개를 전부 만족할 때만 필드가 존재한다**: ① 카탈로그 보유 ② 세션 난이도
   * advanced ③ `difficultyApplied === true`. → **ElevenLabs 경로에는 구조적으로 붙지 않는다**
   * (주입 지점 부재 + 난이도 미적용, §16.6 G23) → 클라에 컨트롤이 **존재하지 않는다**.
   *
   * ⚠️ 이 카운팅도 §13.5 스킨과 같은 **프레젠테이션 층위**다 — 어떤 안전 판정도 게이팅하지 않으며,
   * 콜러블이 소유·활성·카탈로그·난이도·프로바이더를 전부 재검증한다(G24).
   */
  verifyOffer?: { availableAfterScammerTurns: number };
  /**
   * ⭐ §59.6/§59.10 커밋 C(G385/G386, `docs/API.md` 부록 C `createRealtimeCall` 증분) — Live 도구
   * 이름의 하향 전달. 클라는 `toolCall.functionCalls[].name`을 이 값과 **비교**해 어느 콜러블인지
   * 정한다(하드코딩 금지, G385) — 드리프트 게이트를 만드는 대신 드리프트가 성립할 자리를 없앤다.
   *
   * **부착 조건 = Gemini 프로바이더 && 도구가 하나라도 선언될 때만.** `sendPreparedSms`는
   * `hasInCallSms(scenarioId)`, `offerVerificationDesk`는 `declaresOfferVerificationDesk(scenarioId,
   * difficultyLevel)` = `hasVerifyIntercept && difficultyLevel==="advanced"`(§61(OQ-A73 User
   * 확정) — 확인 무력화 카탈로그 6종 전부의 advanced에서 선언된다. 계열 A/B 구분은 선언 조건이
   * 아니다, G399/G400). 도구 선언 자체는 여전히 토큰(`liveConnectConstraints.config.tools`)에
   * 서버 고정이다 — 이 필드는 **이름 사본**일 뿐이라 클라가 바꿔도 세션의 도구 집합은 달라지지 않는다.
   *
   * `failureInstruction`은 콜러블이 아예 닿지 못했을 때 모델에게 돌려줄 서버 소유 한국어 1줄
   * (G386 — 클라가 저작하지 않는다).
   */
  liveTools?: {
    sendPreparedSms?: string;
    offerVerificationDesk?: string;
    /** 클레임 실패 조기 응답 전용(§59.6 갱신 2) — 값은 서버 `VERIFY_DECLINE_ALREADY`의 사본이다. */
    verifyAlreadyAnnouncedInstruction?: string;
    failureInstruction: string;
  };
  /**
   * ⭐ 판정표 SB(2026-12-10 · Architecture §81.7) — 이 세션의 은행 이름(`resolveFictionalBankName` — 문자 · 대사 · 프롬프트와 같은 값). 화면의 통화 자막 · 전사 거르기가
   * 실존 은행 이름을 "OO은행"으로 지울 때 **세션 은행은 지우지 않게** 하는 입력이다(소리 "신한은행" · 자막 "신한은행" 일치). 항상 실린다. functions/src/realtime/callTypes.ts와 1:1.
   */
  fictionalBankName?: string;
  /**
   * §142(다통화 변형) — 이번 통화의 레그(서버 `relay`가 원천). 클라는 통화 화면 발신자 라벨을 이 값으로 바꾼다. 부재 = 다통화 아님(종전).
   */
  /** 2026-12-06 P2 — `participantContext` = 이 통화의 화면이 참가자 대사 파서 · 맥락 주입을 켠다(1단계 = fv-j7cr만 · 서버 `usesParticipantContext`). */
  callLeg?: { legIndex: number; callerLabel: string; entry?: "dial" | "transfer" | "incoming"; participantContext?: true; /** 2026-12-06 이월 ② — 이 통화가 청소년이면 상품권 갈래로 바뀌는 레그(안전계좌 요구 수법 레그). */ minorVoucherLeg?: true };
  /**
   * 2026-12-22 사기범 인물 파일럿(설계 4-4절) — 이 통화 인물의 행동 값(값만 · 인물 · 수법 서술 0). 인물 있는 Gemini 통화만 · 부재 = 종전 판정.
   * 화면은 이 값으로 화내는 차례 · 끝내는 차례를 정한다(`src/lib/realtime/stallRecovery.ts` 판정표 C). src/lib/api/types.ts와 1:1.
   */
  scammerBehavior?: { angerArmed: boolean; prankAnger: boolean; endAfterRefusals: number; closing: "silent_cut" | "thrown_line" | "retreat_line"; refusalLimits?: { beforeSms: number; afterSms: number } };
};
