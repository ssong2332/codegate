// 사기범 인물 봇 문서 타입 — 잎 모듈(타입만).
/**
 * 인물 하나 = 봇 하나(2026-12-22 사용자 "시나리오별로 인물별 봇"). `instruction`이 이 봇의 시스템 지시 문서 전체(정체 · 말투 · 목표 · 행동 규칙 · 금지 말)다.
 * `calls`는 이 봇이 맡는 통화(키 = `${변형 id}#${레그 번호}` · 단일 통화 변형은 `#0`)마다 그 통화 단계를 정한다 — 변형의 단계를 받아 이 봇이 쓸 단계를 돌려준다
 * (변형 단계 문면을 다시 쓰지 않고 행동 규칙과 어긋나는 단계만 뺀다 · `flowVariants.ts`를 import하지 않아 순환이 없다). 키가 없는 통화에는 이 봇을 배정하지 않는다.
 */
export type ScammerBot = {
  characterId: string;
  instruction: string;
  calls: Readonly<Record<string, (variantStages: readonly string[]) => readonly string[]>>;
  /** `calls` 통화의 끊는 횟수(키 = `calls`와 같다 · 부재 = 인물 `endAfterRefusals`와 판정표 C). 자체 음성 통화는 `NativeBotCall.refusalLimits`를 쓴다. */
  refusalLimits?: Readonly<Record<string, RefusalLimits>>;
  /** 이 봇의 행동 규칙과 어긋나 조립에서만 빼는 수법 라벨(변형 수법 · 리포트 라벨은 그대로). */
  dropTactics?: readonly string[];
  /** 이 통화에서만 더 빼는 수법 라벨(키 = `calls`와 같다). */
  dropTacticsByCall?: Readonly<Record<string, readonly string[]>>;
  /**
   * 2026-12-23 — 끝 차례를 거둘 때 앱이 모델 대신 말하는 한 대사(클라 `characterPreempt.ts` R2). 어느 단계에서도 맞는 말만:
   * 위협 · 장난 · 끝인사 · 이미 받은 정보 · 문자 언급 0 · 대답할 수 있는 짧은 물음으로 끝낸다.
   */
  resumeLine: string;
  /** 2026-12-23 — 거절에 화낼 때 앱이 대신 말하는 대사 후보(거절에 화내는 인물만). 장난 · 방문 · 끊기 · 인사 · 단계 언급 0. */
  angerLines?: readonly string[];
  /**
   * 자체 음성(`LIVE_NATIVE_VOICE_TEST`) 통화에서 봇 문서와 공용 블록 전부를 대신하는 지시문(키 = `calls`와 같은 꼴). 그 줄을 빼면 종전 조립 · 종전 도구 설명.
   * `calls`에 없고 여기만 있는 통화 = 스위치가 켜진 변형에서만 이 인물이 맡는다(꺼지면 배정 0 = 종전 · `characterTakesCall`).
   */
  native?: Readonly<Record<string, NativeBotCall>>;
  /** 정의는 참가자가 거는 통화(`entry: "dial"`)인데 실제로는 이 봇 쪽이 먼저 건 통화로 열렸을 때 싣는 방향 표식(행동은 `instruction`이 정한다 · 부재 = 싣지 않음). */
  calledFirstOpening?: string;
};

/** 조립에 넘기는 이 통화의 봇(`flowVariants.ts` `resolveVariantPrompt`). */
export type CharacterBotCall = {
  instruction: string;
  stages: (variantStages: readonly string[]) => readonly string[];
  dropTactics: readonly string[];
  refusalLimits?: RefusalLimits;
};

/** 이어서 거절한 횟수가 이만큼이면 앱이 끝낸다 — 이 통화의 첫 문자 전 · 뒤. */
export type RefusalLimits = { beforeSms: number; afterSms: number };

/**
 * 자체 음성 통화용 — 지시문 전문 · `send_prepared_sms`의 transfer · link가 이 통화에서 실제로 보내는 문자 이름(부재 = 정본 도구 설명 그대로) ·
 * 끊는 횟수(부재 = 인물 `endAfterRefusals`와 판정표 C 그대로 · 있으면 판정표 L — `src/lib/realtime/stallRecovery.ts`).
 */
export type NativeBotCall = { instruction: string; transferSms?: string; linkSms?: string; refusalLimits?: RefusalLimits;
  /** 이 문자의 화면을 마친 뒤에 할 일 — 지시문에 없고, 앱이 화면을 기록한 순간에만 알려 준다(`inCallSms/nativeNextStep.ts`). */
  after?: { transfer?: string; link?: string };
  /** 상대가 청소년(만 14 ~ 16 `M1` · 만 17 ~ 18 `M2`)인 것을 이미 알 때 대신 쓰는 통화 — 옛 목소리의 `rewriteChainTextForMinor`와 같은 뜻. */
  minor?: (band: MinorBand) => NativeBotCall };
export type MinorBand = "M1" | "M2";
