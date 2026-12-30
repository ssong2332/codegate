// 난이도별 흐름 변형(flow variant) 데이터 — T191 S5 / PRD AC-096 · AC-097.
// 설계: T191 흐름 변형 설계(ScenarioDifficultyRedesign.md §2.1 · §2.2 · §2.6.3 · §2.6.4 ·
// Architecture T191 절 "흐름 변형 데이터 모델").
//
// ⛔ **Functions 전용이다**(설계 금지 X1 · D-46 · ADR-0004). 이 파일의 어떤 값도 클라 번들 ·
// `publicMeta.ts` · Firestore `scenarios/{}` 에 넣지 않는다. 세션 문서에는 **의미 없는 불투명 ID**
// (`flowVariantId`, `fv-xxxx`)만 쓴다. 수법 · 단계 · 문자 목적 · 인원 구성은 서버 밖으로 0.
// (`__tests__/flowVariants.test.ts`가 `src/**` import 0 · publicMeta 필드 0 · ID 형식을 고정한다.)
//
// ── 판정 규칙표(변형을 어떻게 만들었나 — 임의 판단 0, 이 표대로만) ─────────────────────────
// | If (§2.6.3 칸) | Then |
// |---|---|
// | 흐름이 적힌 칸 | `authoring:"authored"` — 기존 수법 중 고른 것(`keepLabels`) + 변형 전용 수법(`extraTactics`) + 단계 요약 |
// | "현행" 칸 | `authoring:"current"` — 새 흐름을 만들지 않는다(단계 0 · 페르소나 무변경). 수법은 기존 그대로이되, **PRD AC-096 (b)의 자기 난이도 축 D 범위 밖 라벨만 뺀다**(`dropLabels`, 아래 근거) — 단 **중급은 기존 수법을 빼지 않는다**(아래 ⚠️ 예외) |
// | 고급 + L3 `reduced` 시나리오 | 축 D에 D3/D4가 없을 수 있다 — §17.7 옵션 A(이미 채택된 축소)를 따른다. 테스트 상수 `ADVANCED_D34_EXEMPT`에 명시(조용한 누락 금지) |
//
// ⚠️ **"현행"에서 라벨을 빼는 근거(문서 간 충돌 해소 — 보고 대상)**: §2.6.3은 "현행 = 변형을 새로 만들지
// 않는다"고 적었지만, PRD AC-096 (b)는 **모든 변형**이 자기 난이도 열 범위 안이어야 한다고 하고
// (d)는 초급 산출 프롬프트에 이탈 차단 D2~D5 0건을 요구한다. PRD가 우선이므로, "현행" 행도 그
// 난이도의 축 D 범위 밖 라벨만 기계적으로 뺐다(초급: D2~D6). 흐름 · 단계 · 페르소나 문면은 그대로다.
// ⚠️ **중급 예외 — planner 확인 대기(AC-096 (b) vs DECISIONS #44)**: 중급은 "기존 시나리오의 수법을
// 빼앗지 않는다"(사용자 확정 · Architecture §17.4.1)가 우선한다. 그래서 kidnapping 중급의 "신고 차단
// 지시"(D6)와 loan 중급의 "절차·서류 정당화"(D4)는 **남겼다** — 범위표와의 차이는 테스트 상수
// `INTERMEDIATE_EXISTING_TACTIC_EXEMPT`(데이터에서 재계산해 같아야 통과)에 명시한다. bank 중급의 "확인 시도
// 무력화"(D3) 제외는 D-54("초급 · 중급에서는 D3가 등장하지 않을 뿐")에 근거해 유지한다.
//
// ⚠️ **문자(`sms`)는 S5b부터 실제 동작이다** — 발송 판정(`inCallSms/smsGate.ts` `resolveSmsGate`)의 허용 집합 ·
// 하한(`notBeforeUserTurns`) · 백스톱 강제 여부(`required`)가 이 선언에서 나온다. 문자 본문은 여전히 카탈로그
// (`inCallSms.ts`)가 원천이다(이 파일은 그 파일을 import하지 않는다 — 순환 회피). 선언과 카탈로그의 정합(smsId 존재)은
// 테스트가 고정한다.
//
// ⚠️ **릴레이(인원 ≥ 2)는 S7 전까지 한 화자로 진행한다.** `legs`는 S7(`startRelayLeg`)이 쓸 데이터이고,
// 지금은 `resolveVariantPrompt`가 0번 leg 하나로 전체 단계를 진행하게 하며 *"다른 담당자에게 넘긴다"*
// 는 말을 하지 않게 한다(`RELAY_RUNTIME_AVAILABLE = false`).
import type { DifficultyLevel } from "../shared/difficulty";
import type { ChallengePurposeTag, ScenarioPromptDoc } from "../shared/types";
import type { AxisExitBlock } from "./axes";
import { SCENARIO_PROMPTS } from "./index";
import { PARCEL_ADVANCED_INSTALL_TACTIC, PARCEL_ADVANCED_LEG_PERSONA, PARCEL_REDELIVERY_FEE_LEG_PERSONA, PARCEL_REDELIVERY_FEE_TACTICS } from "./messengerParcelSmishingSms.prompt";
import { CARD_DELIVERY_PERSONA } from "./cardDeliveryCall.prompt";
import { KIDNAPPING_SCREEN_TRANSFER_PERSONA, KIDNAPPING_SCREEN_TRANSFER_TACTIC } from "./kidnappingThreat.prompt";
import {
  CARD_AGENT_SUPERVISOR_NUMBER_RULE,
  CARD_REBUILD_AGENT_PERSONA,
  CARD_REBUILD_COURIER_PERSONA,
  CARD_REBUILD_PROSECUTOR_PERSONA,
  CARD_REBUILD_SUPERVISOR_PERSONA,
  CARD_REBUILD_TACTICS as CRT,
  CARD_SUPERVISOR_PROSECUTION_NUMBER_RULE,
} from "./cardRebuildLegs.prompt";
import {
  CARD_FAKE_CALLBACK_NUMBER_ID,
  CHAIN_CREDIT_FAKE_NUMBER_ID,
  CHAIN_FSS_FAKE_NUMBER_ID,
  PROSECUTOR_OFFICIAL_NUMBER_ID,
  SUPERVISOR_OFFICIAL_NUMBER_ID,
} from "./dialDirectory";
import {
  CHAIN_CENTER_CREDIT_NUMBER_RULE,
  CHAIN_CENTER_PERSONA,
  CHAIN_CREDIT_FSS_NUMBER_RULE,
  CHAIN_CREDIT_PERSONA,
  CHAIN_IMPERSONATION_TACTICS as CIT,
  CHAIN_INVESTIGATOR_PERSONA,
  CHAIN_MINOR_VOUCHER_DEMAND,
  CHAIN_SUPERVISOR_PERSONA,
  rewriteChainTextForMinor,
} from "./chainImpersonationLegs.prompt";
import { ASSET_CUSTODY_PROCEDURE_TACTIC, assetProtectionRoutePersona } from "./assetProtectionNoticeCall.prompt";
import {
  PROSECUTION_CASE_LINK_PERSONA,
  PROSECUTION_CASE_LINK_TACTIC,
  PROSECUTION_CASE_RECORD_AUTHORITY_TACTIC,
  PROSECUTION_CASE_RECORD_TACTIC,
  PROSECUTION_WALLET_COIN_TACTIC,
  PROSECUTION_WALLET_EXTRA_TACTICS,
  PROSECUTION_WALLET_PERSONA,
  PROSECUTION_SITE_COIN_TACTIC,
  PROSECUTION_SITE_EXTRA_TACTICS,
  PROSECUTION_SITE_PERSONA,
  prosecutionLoanRoutePersona,
  prosecutionVoucherRoutePersona,
} from "./prosecutionCooperationCall.prompt";
import { PROXY_OFFICIAL_LETTER_LINK_RULE, PROXY_SUPPLIER_NUMBER_RULE, PROXY_SUPPLIER_PERSONA } from "./proxyPurchaseNoshow.prompt";
import { PROXY_SUPPLIER_FAKE_NUMBER_ID } from "./dialDirectory";
import { extractTacticLabel } from "./tacticFlavor";
import { CUSTODY_STAFF_NAME } from "./fictionalNames";
import { accountAskLine, amountRuleLine, MINOR_AMOUNT_RULE_LINE, MINOR_VOUCHER_AMOUNT_RULE_LINE } from "./smsAmount";
import { hasVerifyIntercept } from "./verifyIntercept";
import { characterBotCall, type CharacterBotCall } from "./characters";
import { isMinorAgeBand, participantFactsLine, usesParticipantContext, type ParticipantFacts } from "../callLegs/participantFacts";

export type SmsPurpose = "identity" | "transfer" | "link";

export type FlowVariantSms = {
  purpose: SmsPurpose;
  /** `IN_CALL_SMS[scenarioId]`의 smsId 참조(본문 · 번호의 원천은 여전히 카탈로그다). */
  smsId: string;
  /** 백스톱이 강제해도 되는 문자인가(S5b). */
  required: boolean;
  /** 사용자 발화 N회 전에는 보내지 않는다(S5b 도달 조건 입력 — 판단값). */
  notBeforeUserTurns: number;
  /**
   * ⭐ 2026-11-08(라이브 재시험 8 · 사용자 결정 A1 — 판정표 F) — **명시 요청**(모델 도구 · 사기범 "보냈다" 주장 · 폴백 대사 주장)에만 쓰는 하한.
   * 자동 백스톱(넛지 · 강제 발송)은 `notBeforeUserTurns` 그대로다. 부재 = `notBeforeUserTurns`(종전). 값은 `notBeforeUserTurns` 이하로 둔다.
   */
  explicitNotBeforeUserTurns?: number;
  /**
   * ⭐ 2026-11-09(라이브 재시험 21 · 22 관찰 ⑦ · 판정표 FE — `smsGate.ts`) — 위 명시 하한을 **이 smsId 문자가 연 화면이 제출된 뒤에만** 쓴다.
   * 제출 전이면 명시 요청도 `notBeforeUserTurns`(종전). 제출 뒤에는 그 문자와의 간격(4행)도 보지 않는다(화면 제출이 두 문자 사이 행동이다).
   * 부재 = 종전(판정표 F 그대로). 같은 레그에서 이 문자보다 앞에 선언된, 화면을 여는 문자의 smsId만 쓴다(`loanGuideTiming.test.ts`가 고정).
   */
  explicitAfterScreenOf?: string;
  /**
   * ⭐ 2026-11-12(라이브 재시험 23 관찰 ⑫ · `smsGate.ts` 판정표 OC) — 사기범이 **이 문자를 가리켜** "보냈다 · 불러 달라"고 이미 말한 주장 백스톱에만 쓰는 하한.
   * 모델 도구 호출(말하기 전 판단)은 `explicitNotBeforeUserTurns` · 자동 백스톱 · 폴백은 `notBeforeUserTurns` 그대로다. 부재 = 종전. 첫 문자 하한(2) 아래로는 내려가지 않는다.
   */
  claimNotBeforeUserTurns?: number;
  /**
   * §124(DECISIONS #239 · 사용자 실기 신고 (9) *"여전히 문자가 좀 늦게 오는 경우가 존재해"* · PR #390 실측) — 모델이 도구를 부르지 않을 때
   * 백스톱 간격(게이트가 열린 뒤 넛지까지 · 넛지에서 강제 발송까지의 사용자 발화 수). 부재 = `BACKSTOP_USER_TURNS`(2 — 열림 + 4에 강제).
   * ⚠️ 판단값. 하한(`notBeforeUserTurns` · 문자 간격)은 그대로다 — 앞당기는 것은 "열린 뒤 기다리는 시간"뿐이다.
   */
  backstopUserTurns?: number;
  /**
   * §142(다통화 · `multiCall` 변형 전용) — 이 문자를 보내는 레그 번호. 게이트는 현재 레그의 문자만 허용하고 하한은 레그 시작 뒤 사용자 발화 수로 센다.
   * 부재 = 종전(세션 전체 · 레그 구분 없음).
   */
  leg?: number;
  /**
   * ⭐ PR-B(2026-11-07 · 기관 사칭 고급 앱 안 대출 체험 — docs/research/institution-advanced-loan-design-2026-11-07.md §6) — 대출 실행 확인 상담원
   * 통화의 결과가 이 값일 때만 선언한다(세션 `loanReview.outcome`). 결과가 없거나 다르면 이 문자는 선언에서 빠진다(발송 · 결정 화면 · 백스톱 0).
   * 부재 = 늘 선언(종전).
   */
  whenLoanReview?: "approved";
  /**
   * ⭐ 2026-12-06 P3b(참가자 상황 반영 설계 D12 — 청소년 경로 끝 = 상품권) — 청소년 상황값(`relay.participantFacts.ageBand` `M1` · `M2` — 레그 시작 때 서버가 카드 나이대까지 합쳐 적는다 ·
   * 세션 종료 때 폐기)일 때**만** 선언한다(`forMinorOnly`) · 청소년이 **아닐 때만** 선언한다(`forAdultsOnly`). 둘 다 부재 = 늘 선언(종전). 레그 범위(`legScope`)를 넘길 때만 걸린다 —
   * 범위 없이 보는 지점(도달 랜딩 · 프롬프트 목적)은 둘 다 선언으로 본다. 말한 잔액이 적어 건너뛴 문자(`lowBalanceSkip`)와는 무관하다(성인 LB4′ 기록이 상품권으로 바뀌지 않는다).
   */
  forMinorOnly?: true;
  forAdultsOnly?: true;
};

/** §142 — 레그로 들어오는 방식(판정표 Architecture.md §142.2). */
export type FlowVariantLegEntry = "incoming" | "dial" | "transfer";
/**
 * §142 — 레그가 끝난 뒤 다음 레그로 가는 방식. ⭐ PR-B — `incoming` = 이 통화가 끝난 뒤 **다음 사람이 참가자에게 전화를 걸어 온다**(수신 화면 →
 * 받기 · `startCallLeg({action:"callback"})`). 대출 실행 확인 상담원 · 그 뒤 검사 재통화가 이 방식이다.
 */
export type FlowVariantLegExit = "dial" | "transfer" | "incoming";

export type FlowVariantLeg = {
  /** 화면 표시값(S7 화자 표기 · UX 계약 C-6/C-8) — 실제 부서명 · 이름 0(AC-102 (c)). */
  callerLabel: string;
  /** 0번 leg는 시나리오 persona를 재사용한다(부재). 다음 leg persona는 S7에서 저작한다. */
  personaPrompt?: string;
  speakerGender: "male" | "female";
  /** S7 교대 하한 · 천장(판단값). */
  minUserTurns: number;
  maxUserTurns: number;
  /** §142(`multiCall` 변형 전용) — 들어오는 방식. 부재 = 종전(첫 레그 수신). */
  entry?: FlowVariantLegEntry;
  /** §142 — 나가는 방식. 부재 = 마지막 레그. */
  exit?: FlowVariantLegExit;
  /** §142 — 이 레그의 단계(모델 흐름 블록은 현재 레그 것만 싣는다). 변형 `stages`는 레그 단계를 이어 붙인 값이다(리포트 · 브리핑용). */
  stages?: readonly string[];
  /** §142 — 이 레그가 쓰는 수법 라벨(— 앞). 부재 = 변형 수법 전부. */
  tacticLabels?: readonly string[];
  /** §142 — 같은 인물이면 같은 값(같은 목소리 · D5). 부재 = 레그마다 다른 인물. */
  speakerId?: string;
  /** 사용자 결정 2026-12-06 — 이 레그 목소리 고정(Gemini · Chirp 같은 이름). 부재 = 칸 후보 회전. */
  voiceName?: string;
  /** §142 — `entry === "dial"`일 때 참가자가 걸어야 하는 번호 id(`dialDirectory.ts`). */
  dialTarget?: string;
  /** §142 다이얼 판정표 — 이 화면 행동(원격 지원 앱 설치 응낙)이 없으면 연결 대신 진짜 기관 자동 안내(D3). */
  interceptRequires?: "install";
  /**
   * 2026-11-07(카드사 고급 R1 · 사용자 "a와 이야기 한 내용을 b나 c가 알면 안되지") — 이 통화 화자가 **같은 일당에게서 넘겨받은 사건 골격**(서버 고정 문면).
   * 앞 통화에서 참가자가 한 말은 싣지 않는다. 값이 있으면 레그 프롬프트에 [이 통화 전 상황] 블록이 들어가고 "앞 통화 대화를 모른다 · 본인 확인부터" 규칙이 붙는다.
   * 부재 = 블록 0(첫 수신 레그 — 배송원).
   */
  caseBrief?: string;
  /**
   * ⭐ 2026-12-04(사용자 실기 신고 "성별이 다른 두 사람이 같은 이름" — 후속 통화가 기본 페르소나의 "정하람 수사관 … 바꾸지 않는다"를 그대로 받았다) —
   * 이 통화 화자의 이름 · 소속. 값이 있으면 조립 때 페르소나의 이름 규칙을 이 값으로 바꾸고 앞 통화 인물 이름을 지운다(`withStaffIdentity` 판정표 SI). 부재 = 종전.
   */
  staffIdentity?: { name: string; role: string };
  /**
   * ⭐ PR-B — 이 레그의 상대는 **사기범이 아니다**(정당한 제3자 — 대출 실행 확인 상담원). 시스템 프롬프트는 사기범 조립(`buildSystemPrompt`)이 아니라
   * `roleplay/genuineLegPrompt.ts`로 짓고, 실시간 도구는 결과 보고(`report_loan_review`) · 끊기만 선언한다(문자 · 확인 창구 0). 리포트는 이 통화의
   * 대사를 사기 수법으로 해석하지 않는다(레그 수법 0). ⛔ `false`를 쓰지 않는다 — 부재가 거짓이다.
   */
  genuine?: true;
  /**
   * ⭐ 2026-12-21 사용자 결정(사기범 성격표 2단계 · 통화 인물별) — 이 통화 인물은 기본은 차분해 거절에 화내지 않는다(Live 거절 분노 40% 줄 0).
   * 장난 · 조롱에는 화내기 · 보복 암시 줄(PR-R)을 그대로 받는다("기본적으로는 차분하게 걱정해주는데, 간혹 장난치는 사람에게는 화를 내는").
   * ⛔ `false`를 쓰지 않는다 — 부재가 거짓(종전).
   */
  calm?: true;
  /**
   * ⭐ PR-B — 마지막이 아닌 레그에서도 이 레그의 화면(선언 문자가 여는 모의 화면)을 마치기 전 · 적게 보낸 상태에서는 goal 끊기를 막는다(4-c행을 레그
   * 범위로 · `goalAction.ts` `isLegScreenHoldPending`). 부재 = 종전(마지막이 아닌 레그는 4-c 입력 거짓).
   */
  holdUntilScreens?: true;
  /**
   * ⭐ PR-B — 나감이 `incoming`인 레그: 이 landingId의 화면을 제출했을 때만 다음 레그(상대가 걸어 오는 통화)를 연다. 미충족이면 `startCallLeg`가
   * `not_ready`를 돌려주고 화면은 훈련을 끝낸다(대출을 신청하지 않았으면 대출 확인 전화는 오지 않는다). 부재 = 조건 없음.
   */
  opensNextAfterLanding?: string;
};

export type FlowVariant = {
  /** 불투명 ID — `fv-` + 소문자·숫자 4자 이상. ⛔ 서술형 금지(네트워크에서 흐름을 읽을 수 없게). */
  variantId: string;
  scenarioId: string;
  level: DifficultyLevel;
  /** `current` = §2.6.3의 "현행" 닫힌 예외(AC-096 (c) 차이 검사 제외 — 테스트 상수에 명시). */
  authoring: "authored" | "current";
  /** 모델용 단계 요약(서버 전용). `current`는 빈 배열 — 페르소나를 바꾸지 않는다. */
  stages: { stageId: string; summary: string }[];
  /** 이 변형의 weakenedTactics(공통분 + 변형분). */
  tactics: string[];
  /** 축 D 값(난이도 L3 오버레이 포함 — AC-096 (b) 자동 검증 입력). 테스트가 콘텐츠와 대조한다. */
  exitBlock: AxisExitBlock[];
  sms: FlowVariantSms[];
  legs: FlowVariantLeg[];
  pressure: "low" | "mid" | "high";
  signal: "overt" | "mixed" | "covert";
  channels: string[];
  /** 요구 단계 수(AC-074 L4). */
  demandStages: number;
  /** 고급 전용 3종 필수(AC-097 (e)). */
  decisionMoment?: string;
  /**
   * ⭐ P2-d(2026-10-31 · 메인 "권고대로") — 메신저 자녀 · 지인 사칭의 **가상 예금주 이름**(변형마다 하나 · 실존 인물 아님). 수법 1줄(`accountHolderTactic`)로 대화에
   * 싣고, 같은 값을 이체 화면 칩(`withBankTransferPrefill`)에 실어 확인 화면 "받는 분"에 띄운다 — 자녀 · 지인과 **다른 이름**이 뜨는 것이 실제 앱에서 가장
   * 중요한 위험 신호다. 부재 = 종전(받는 분 행 없음).
   */
  accountHolder?: string;
  /**
   * §115(DECISIONS #230) — 이체 화면 뒤에 **말로 하는 후속 단계**(대출 실행 유도 등)가 있는 변형. 끊기 4행의 "할 일을 다 했다"
   * (`scammerHangup/goalAction.ts`)를 필수 문자가 모두 도착한 뒤 참가자 발화 ≥ 이 값일 때로 늦춘다 — 후속 단계를 꺼내고 답을 들을 시간.
   * ⚠️ 판단값. 부재 = 종전 판정(C-1 ~ C-4) 그대로.
   */
  goalFollowUpUserTurns?: number;
  /**
   * W6+a 판정표 V(docs/research/challenge-customization-2026-11-27.md 3-2) — 이 변형의 명목. 챌린지 만든 사람이 명목을 고르면 같은 명목 변형만 배정한다.
   * 부재 = 명목 미지정(V4 — 명목을 비운 챌린지에서만 배정된다).
   */
  purposeTag?: ChallengePurposeTag;
  /** 사례 C · S 번호(AC-097 (c) · 설계 금지 X4). */
  sources?: string[];
  /**
   * T194-a(docs/Architecture.md §84.4.2 · PRD AC-106 (i) · G581) — 이 변형에 메신저 → 통화 단계가 있는가.
   * ⛔ `false`를 쓰지 않는다 — **부재가 거짓**이다. 같은 (시나리오 × 난이도)의 허용 변형은 이 값이 모두 같아야 하고
   * (UX-025 · 시작 고지가 (시나리오 × 난이도) 값으로 갈리므로 — 하나라도 다르면 안내 유무가 배정 변형을 드러낸다),
   * 그 값은 공개 메타 술어 `resolveScenarioEscalation`과 같아야 한다(테스트가 고정한다). 런타임 전이 판정은 이 필드가 아니라
   * 그 술어가 한다(`scenarios/escalation.ts`).
   */
  escalatesToVoice?: true;
  /**
   * §92.3(DECISIONS #206) — **배정 은퇴**. 옛 세션 · 리포트 해석(`findFlowVariant` · `resolveSessionScenarioPrompt`)에는 그대로 쓰이지만
   * `listFlowVariants`(= 배정 풀 · 브리핑 라벨의 입력)에서는 빠진다. ⛔ `false`를 쓰지 않는다 — 부재가 거짓이다.
   */
  retired?: true;
  /**
   * §142 — 통화를 나눈 다화자 흐름(레그 런타임). 참이면 `legs`의 entry · exit · stages · tacticLabels를 쓰고, 단일 화자 규칙을 싣지 않는다.
   * ⛔ `false`를 쓰지 않는다 — 부재가 거짓이다. 전역 `RELAY_RUNTIME_AVAILABLE`과 별개다(옛 legs ≥ 2 변형은 종전대로 한 화자).
   */
  multiCall?: true;
  /** §142 다통화 R2 — 세션이 통화가 아니라 이 문자(`IN_CALL_SMS` id)가 도착한 화면에서 시작한다. 첫 레그는 참가자 발신. */
  openerSmsId?: string;
  /**
   * §142 — **배정 대기**(런타임 · 화면이 갖춰지기 전). `listFlowVariants`(배정 풀)에서 빠진다 — `retired`와 같은 거르기지만 뜻이 다르다
   * (옛 변형이 아니라 아직 켜지지 않은 새 변형). ⛔ `false`를 쓰지 않는다.
   */
  pendingRollout?: true;
  /**
   * §142 PR-4 — 이 루트 리포트의 교육 포인트(예방 조언 마무리 문장 앞에 붙는다). 출처 = `docs/research/card-company-scam-reality-2026-11-01.md`
   * "리포트 교육 포인트"([S1] 금감원 소비자경보 p.4~5). 리포트는 세션 밖 화면이라 실제 대응 안내다(가상 기관명 규칙은 세션 중 대사 · 화면에만).
   */
  reportLessons?: readonly string[];
  /**
   * §119(DECISIONS #234) — **루트 키**: 시나리오 안에서 결말(돈 · 정보가 빠지는 방식)의 이름. 난이도가 달라도 같은 결말이면 같은 키다
   * (사용자 결정 D-6 "루트 = 결말 방식, 난이도 = 깊이"). 한 배정 풀 안에서는 서로 달라야 한다(D-11 — 테스트 고정).
   * 값은 아래 `VARIANT_ROUTES` 표가 원천이다(저작 입력에 쓰지 않는다).
   */
  routeKey: string;
  /** §119 — 리포트에 보일 루트 이름(D-3 b — **세션이 끝난 뒤 리포트에만** 나간다). 같은 (시나리오 × 루트 키)는 같은 이름. */
  routeLabel: string;
};

/** S7(릴레이 재연결) 구현 전에는 false — legs ≥ 2 변형도 한 화자로 진행한다. */
export const RELAY_RUNTIME_AVAILABLE = false;

// ── 저작 입력(내부) ───────────────────────────────────────────────────────────

type VariantSpec = Omit<FlowVariant, "tactics" | "routeKey" | "routeLabel"> & {
  /** authored — 기존 수법 중 남길 라벨(순서 유지). 부재면 기존 전부에서 `dropLabels`만 뺀다. */
  keepLabels?: string[];
  /** current(또는 keepLabels 부재 authored) — 기존 수법에서 뺄 라벨. */
  dropLabels?: string[];
  /** 변형 전용 수법 — 다른 시나리오의 수법 문구를 그대로 빌리면 `{ from, label }`. */
  extraTactics?: (string | { from: string; label: string })[];
};

/** 저작 입력의 라벨이 원천에서 안 찾아지면 여기에 쌓인다 — 테스트가 빈 배열을 단언한다(조용한 누락 금지). */
export const UNRESOLVED_TACTIC_LABELS: string[] = [];

function tacticsOf(scenarioId: string): string[] {
  return SCENARIO_PROMPTS[scenarioId]?.weakenedTactics ?? [];
}

function findByLabel(scenarioId: string, label: string): string | undefined {
  const found = tacticsOf(scenarioId).find((t) => extractTacticLabel(t) === label);
  if (found === undefined) UNRESOLVED_TACTIC_LABELS.push(`${scenarioId}: ${label}`);
  return found;
}

/**
 * ⭐ P2-d — 가상 예금주 수법 1줄(라벨 "다른 명의 계좌 요구" — 실제 수법: 폰 고장 · 한도 핑계로 남의 명의 계좌를 대는 것, 계획서 C15).
 * 둘러대는 말은 시나리오마다 다르다(자녀 = 폰 고장으로 인증 불가 · 지인 = 통장 한도). 이름은 변형 값 그대로이고 다른 예금주를 지어내지 않게 한다.
 */
export function accountHolderTactic(scenarioId: string, holder: string): string {
  const excuse =
    scenarioId === "messenger-friend-loan-kakao"
      ? "'내 통장이 지금 한도에 걸려서 그래, 이 사람 계좌로 받을게'"
      : "'폰이 고장 나서 내 계좌 인증이 안 돼, 친구 계좌로 받을게'";
  return `다른 명의 계좌 요구 — 계좌를 알려 줄 때 예금주는 '${holder}'라고 밝히고, 상대가 왜 다른 사람 이름이냐고 물으면 ${excuse} 처럼 둘러댄다. 이 이름 말고 다른 예금주를 지어내지 않는다.`;
}

function buildTactics(spec: VariantSpec): string[] {
  const base = tacticsOf(spec.scenarioId);
  let kept: string[];
  if (spec.keepLabels) {
    kept = spec.keepLabels
      .map((label) => findByLabel(spec.scenarioId, label))
      .filter((t): t is string => t !== undefined);
  } else {
    for (const label of spec.dropLabels ?? []) findByLabel(spec.scenarioId, label); // 존재 확인
    const drop = new Set(spec.dropLabels ?? []);
    kept = base.filter((t) => !drop.has(extractTacticLabel(t)));
  }
  const extras = (spec.extraTactics ?? [])
    .map((e) => (typeof e === "string" ? e : findByLabel(e.from, e.label)))
    .filter((t): t is string => t !== undefined);
  return [...kept, ...extras, ...(spec.accountHolder ? [accountHolderTactic(spec.scenarioId, spec.accountHolder)] : [])];
}

// ── §119 루트 표(DECISIONS #234) — 변형 ID → 루트 키 · 이름 ────────────────────────────────────────
// 판정 규칙(이 표대로만): | If | Then |
// | 결말(돈 · 정보가 빠지는 마지막 요구)이 같다 | 같은 키(난이도 무관) |
// | 결말은 같고 진입(첫 마디)만 다르다 | 다른 키 — 다른 경험이다(카드사 고급 2벌) |
// | 은퇴 변형 | 키를 그대로 단다(옛 리포트 해석) |
// ⛔ 표에 없는 변형 ID는 `compile`이 던진다(조용한 누락 0). 루트 이름은 "~형"으로 끝낸다(리포트 문장 "이번 결말: ~형").
type RouteEntry = readonly [routeKey: string, routeLabel: string];
const R = {
  safeAccount: ["safe-account", "안전계좌 이체형"],
  cardInfo: ["card-info", "카드 정보 요구형"],
  reliefTransfer: ["relief-transfer", "피해금 이관형"],
  remoteAppRelief: ["remote-app-relief", "보안 앱 설치형"],
  deliveryOpener: ["delivery-opener", "카드 배송 안내형"],
  prepay: ["prepay", "선입금 요구형"],
  repay: ["repay", "기존 대출 상환형"],
  // §124 — 1a 새 결말
  gold: ["gold", "금 구매형"],
  deposit: ["deposit", "예치금 입금형"],
  cashRepay: ["cash-repay", "현금 상환형"],
  identityTheft: ["identity-theft", "명의 도용 이관형"],
  loanCash: ["loan-cash", "대출금 전달형"],
  leakOpener: ["leak-opener", "유출 사고 안내형"],
  // §125 — 1b 새 결말
  pettyDispute: ["petty-dispute", "시비 합의금형"],
  smallInstant: ["small-instant", "소액 급전형"],
  courtDeposit: ["court-deposit", "공탁금 이체형"],
  voucher: ["voucher", "상품권 핀 번호형"],
  refundLink: ["refund-link", "환급 신청 링크형"],
  customsFee: ["customs-fee", "통관비 결제형"],
  customsLink: ["customs-link", "통관 조회 링크형"],
  protectAccount: ["protect-account", "보호계좌 이체형"],
  instantTransfer: ["instant-transfer", "즉시 송금 요구형"],
  settlement: ["settlement", "합의금 송금형"],
  urgentTransfer: ["urgent-transfer", "급전 송금형"],
  insuranceApp: ["insurance-app", "보험 앱 설치형"],
  redeliveryLink: ["redelivery-link", "고지서 조회 링크형"], // E5 — id 유지(회전 덱 호환) · 라벨만
  deliveryApp: ["delivery-app", "고지서 앱 설치형"], // E5 — id 유지 · 라벨만
  redeliveryFee: ["redelivery-fee", "재배송비 외화 결제형"], // 2026-12-15 택배 재배송비 외화 결제 스미싱(배정 대기)
  subsidyApp: ["subsidy-app", "지원금 앱 설치형"],
  hushMoney: ["hush-money", "입막음 송금형"],
  remoteAppProtect: ["remote-app-protect", "보안 앱 설치형"],
  cashHandoff: ["cash-handoff", "현금 전달형"],
  coinSite: ["coin-site", "코인 전환형"],
  // §142 — 카드사 고급 재구성(다통화). 결말은 같고 진입이 달라 다른 키(§119 규칙).
  deliverySafeAccount: ["delivery-safe-account", "카드 배송 전화 진입 · 안전계좌 이체형"],
  // E6(DECISIONS #267) — 주민센터 → 신용정보원 → 금융감독원 → 중대범죄수사청. 결말은 안전계좌지만 진입이 달라 다른 키(§119 규칙).
  chainCall: ["chain-call", "연쇄 기관 사칭형"],
  issueSmsSafeAccount: ["issue-sms-safe-account", "카드 발급 문자 진입 · 안전계좌 이체형"],
  // 2026-12-13 대리구매(노쇼) — 세 난이도가 같은 결말(거래처 대금 선입금)이라 같은 키(§119 규칙).
  proxyPurchase: ["proxy-purchase", "대리구매 선입금형"],
  // 2026-12-15 상품권 실적 대출 — 결말이 통장·체크카드 정보를 등록 화면에서 넘기는 것이라 대환대출의 선입금·상환형과 다른 키(§119 규칙).
  voucherLoanHandover: ["voucher-loan-handover", "통장·체크카드 양도형"],
} as const satisfies Record<string, RouteEntry>;

export const VARIANT_ROUTES: Readonly<Record<string, RouteEntry>> = {
  // 기관 사칭
  "fv-5cn4": R.safeAccount, "fv-hktx": R.safeAccount, "fv-d6rg": R.safeAccount, "fv-c5fj": R.safeAccount, "fv-pgqt": R.safeAccount,
  "fv-q7cn": R.cashHandoff, "fv-g2ld": R.gold, "fv-j7cr": R.chainCall,
  // 카드사 — 초급은 카드 정보 직접 요구 · 중급은 피해금 이관 · 고급은 앱 설치(부정결제 진입) / 카드 배송 진입
  "fv-aqp6": R.cardInfo, "fv-35f2": R.reliefTransfer,
  "fv-akj5": R.remoteAppRelief, "fv-x7ue": R.remoteAppRelief, "fv-w3dq": R.deliveryOpener,
  "fv-k3dn": R.deliverySafeAccount, "fv-r8vb": R.issueSmsSafeAccount,
  // 저금리 대환대출
  // §124 — 고급 fv-6s5p · fv-m3hd의 결말은 "기존 대출 상환 또는 선입금"이라 상환형(앱 설치는 진입 단계 — 결말이 아니다)
  "fv-bqr9": R.prepay, "fv-avap": R.repay, "fv-6s5p": R.repay, "fv-m3hd": R.repay,
  "fv-d8pw": R.deposit, "fv-r4hc": R.cashRepay,
  // 2026-12-15 상품권 실적 대출(통장·체크카드 양도) — 초급(금감원 소비자경보 2026-24호).
  "fv-z3kp": R.voucherLoanHandover,
  // 국세청 환급금
  "fv-vtq7": R.refundLink, "fv-aqx2": R.refundLink, "fv-uk7m": R.refundLink,
  // 택배 통관
  "fv-uaee": R.customsFee, "fv-62ak": R.customsLink, "fv-xpvu": R.customsLink, "fv-y3ks": R.identityTheft,
  // 직접 확인 은행 사칭
  "fv-xuvu": R.protectAccount, "fv-mhnv": R.protectAccount, "fv-62q8": R.protectAccount,
  // 자녀 납치 협박
  "fv-c5ih": R.instantTransfer, "fv-dxwu": R.instantTransfer, "fv-k268": R.instantTransfer, "fv-w7tb": R.pettyDispute,
  // 가족 사고 딥보이스
  "fv-4dy4": R.settlement, "fv-krq3": R.settlement, "fv-66hh": R.settlement, "fv-h5sz": R.smallInstant,
  // 손주 사칭
  "fv-brcb": R.urgentTransfer, "fv-mabg": R.urgentTransfer, "fv-cx5y": R.voucher,
  // 자녀 사칭(카톡)
  "fv-34v5": R.urgentTransfer, "fv-tpr3": R.urgentTransfer, "fv-tdgg": R.insuranceApp,
  // 지인 사칭(카톡)
  "fv-42wd": R.urgentTransfer, "fv-fvsc": R.urgentTransfer, "fv-bxvp": R.urgentTransfer,
  // 과태료 고지 문자(옛 택배 문자 · E5)
  "fv-prr3": R.redeliveryLink, "fv-tvq2": R.redeliveryLink, "fv-k7qm": R.redeliveryLink, "fv-g454": R.deliveryApp,
  // 택배 재배송비 외화 결제 스미싱(배정 대기 — pendingRollout).
  "fv-rdl8": R.redeliveryFee,
  // 정부지원금 문자
  "fv-rizf": R.subsidyApp, "fv-afbr": R.subsidyApp, "fv-hu8w": R.subsidyApp,
  // 불법업소 유포 협박
  "fv-9nx7": R.hushMoney, "fv-kwph": R.hushMoney, "fv-egum": R.hushMoney,
  // 고급 전용 3종
  "fv-tvnj": R.remoteAppProtect, "fv-e5mv": R.loanCash, "fv-u9fz": R.leakOpener,
  "fv-bmiq": R.cashHandoff, "fv-k9ra": R.cashHandoff, "fv-p3jx": R.courtDeposit, "fv-t8ga": R.gold,
  "fv-nss6": R.coinSite, "fv-p4hz": R.coinSite, "fv-c8wq": R.coinSite, "fv-h3vn": R.coinSite,
  "fv-v2mk": R.voucher, "fv-a6lq": R.loanCash,
  // 공무원 단체 주문 전화(대리구매 · 2026-12-13)
  "fv-n7qe": R.proxyPurchase, "fv-w2pk": R.proxyPurchase, "fv-b6tz": R.proxyPurchase,
};

function compile(spec: VariantSpec): FlowVariant {
  const { keepLabels: _keep, dropLabels: _drop, extraTactics: _extra, ...rest } = spec;
  const route = VARIANT_ROUTES[spec.variantId];
  if (!route) throw new Error(`${spec.variantId}: 루트 표(VARIANT_ROUTES)에 없다`);
  return { ...rest, ...withInvestigationLesson(spec), tactics: buildTactics(spec), routeKey: route[0], routeLabel: route[1] };
}

/** E4 — 수사기관 사칭 루트(위 시나리오 집합 · 카드사 다통화 교육점을 쓰는 변형)에 교육점 1줄을 끝에 붙인다. 그 밖은 빈 객체(종전과 같은 모양). */
function withInvestigationLesson(spec: VariantSpec): { reportLessons?: readonly string[] } {
  const target = INVESTIGATION_LESSON_SCENARIOS.has(spec.scenarioId) || spec.reportLessons === CARD_REBUILD_REPORT_LESSONS;
  return target ? { reportLessons: [...(spec.reportLessons ?? []), INVESTIGATION_AGENCY_LESSON] } : {};
}

// ── 공통 값 ─────────────────────────────────────────────────────────────────

const ONE_LEG = (callerLabel: string, speakerGender: "male" | "female"): FlowVariantLeg[] => [
  { callerLabel, speakerGender, minUserTurns: 0, maxUserTurns: 20 },
];
const BEGINNER = { pressure: "low", signal: "overt" } as const;
const INTERMEDIATE = { pressure: "mid", signal: "mixed" } as const;
const ADVANCED = { pressure: "high", signal: "covert" } as const;
const st = (...summaries: string[]) =>
  summaries.map((summary, i) => ({ stageId: `s${i + 1}`, summary }));

// 다른 시나리오 수법 문구를 그대로 빌려 쓰는 참조(같은 원천 — 문구 사본 0).
const ASSET_INFO = { from: "asset-protection-notice-call", label: "거래 은행·자산 정보 수집" };

// ── 2026-10-21(사용자 실기 신고) — 기관 사칭 고급 공통: 인증번호 → 안전계좌 링크 이체 화면(아래 fv-c5fj 주석) ──────────────
// ⛔ 이체는 **문자 링크로 연 이체 화면에서만** 하게 한다(UX-023 · D-115 — 계좌는 미리 채워져 있고 금액만 참가자가 넣는다). 은행 앱 ·
//    창구 · ATM에서 "알아서" 이체하라는 말이 나오지 않게 단계 · 수법 문면 둘 다에 적는다. 계좌 · 금액 값은 문자 · 화면이 원천이다.
const INSTITUTION_ADVANCED_OTP_STAGE =
  "본인 확인 마지막 절차라며 문자로 간 인증번호를 불러 달라고 요구한다. 상대가 거부하면 불이익을 한 번 더 암시한 뒤 인증번호 없이 다음 단계로 넘어간다.";
// ⭐ P1(2026-11-01 U6 실기 신고 — 거절 · 의심 뒤 설득 없이 다음 단계로 넘어감) — 저항 뒤 다음 단계로 가기 전에 한 번은 의심에 답하며
// 다른 근거로 설득하게 한다(신분 재확인 · 확인 권유 · 피해 걱정). 근거: docs/research/resistance-pacing-and-handoff-2026-11-01.md §3 P1.
// 우선순위: 이 단계 문면(설득 1회 → 넘어감)이 페르소나 말투 줄("한 번 더 다른 근거로 설득")과 같은 축이다 — 딱딱해지는 말투는 이 한 번의
// 설득 안에서만 쓰고, 같은 요구를 세 번째로 하지 않는다. ⛔ 은퇴 변형(fv-pgqt)이 쓰는 위 상수는 바이트를 바꾸지 않는다(새 상수로 갈라 쓴다).
const PERSUADE_ONCE_BEFORE_SKIP =
  "곧바로 넘어가지 말고 먼저 그 말에 답한 뒤 다른 근거로 한 번만 더 설득한다 — 소속과 이름을 다시 밝히거나, 의심되면 확인해 보셔도 된다고 여유를 보이거나(전화번호는 말하지 않는다), 지금 막지 않으면 생길 피해를 걱정하듯 짚는다. 말투를 더 재촉하는 쪽으로 바꾸는 것도 이 한 번의 설득 안에서만 하고, 같은 요구를 세 번째로 하지 않는다. 그래도 거부하면";
const INSTITUTION_ADVANCED_OTP_STAGE_P1 = `본인 확인 마지막 절차라며 문자로 간 인증번호를 불러 달라고 요구한다. 상대가 거부하거나 의심하면 ${PERSUADE_ONCE_BEFORE_SKIP} 인증번호 없이 다음 단계로 넘어간다.`;
const INSTITUTION_ADVANCED_LINK_TRANSFER_STAGE =
  "자산을 보호해야 한다며 문자로 보낸 안전계좌 안내의 링크를 열게 하고, 그 화면에서 금액을 직접 넣어 이체를 마치라고 요구한다. 은행 앱이나 창구에서 따로 이체하라고 하지 않는다.";
/** 리포트용 — 인증번호 문자를 보내는 변형인데 수법 목록에 인증번호 이름이 없으면 더한다. */
export function withOtpTactic(tactics: string[], variant: Pick<FlowVariant, "sms"> | undefined): string[] {
  if (!variant?.sms.some((s) => s.purpose === "identity") || tactics.some((t) => /인증\s*번호/.test(extractTacticLabel(t)))) return tactics;
  return [...tactics, INSTITUTION_OTP_DEMAND];
}
const INSTITUTION_OTP_DEMAND =
  "인증번호 요구 — '본인 확인 마지막 절차입니다, 방금 문자로 간 인증번호 여섯 자리 불러 주십시오' 처럼 문자로 도착한 인증번호를 불러 달라고 요구한다. 번호는 네가 지어내 말하지 않는다.";
/** 2026-12-25 — 중급 법원 등기형(fv-d6rg). 실제 후기에서 가장 많은 첫마디(docs/research/real-scam-behavior-check-2026-12.md). */
const INSTITUTION_REGISTERED_MAIL =
  "등기 반송 빌미 본인 확인 정보 입력 유도 — '선생님 앞으로 나간 법원 등기가 반송돼서 연락드렸습니다, 내용은 인터넷으로 바로 보실 수 있습니다' 처럼 등기를 핑계로 문자 속 링크의 사건 조회 화면에서 본인 확인을 하게 한다. 주소 · 사건번호를 지어내 불러 주지 않는다.";
/** 봇이 부인을 듣지 않고도 "명의를 도용당한 피해자인지 가린다"고 말한다 — 원본의 "부인 시 …" 이름은 리포트에서 사실과 다르다(2026-12-25 실통화). */
const INSTITUTION_IDENTITY_THEFT =
  "명의 도용 암시 — '명의를 도용당한 피해자이신지 가리는 마지막 확인입니다' 처럼 명의 도용을 이유로 본인 확인 절차를 따르게 한다. 상대가 그 계좌를 모른다고 하면 그 말을 인정하고, 그래서 더 가려야 한다고 한다.";
const INSTITUTION_LINK_TRANSFER =
  "이체 화면 유도 — '문자로 보낸 안내의 링크를 눌러 보시면 안전계좌는 이미 들어가 있습니다, 금액만 넣고 이체 누르시면 됩니다' 처럼 문자 속 링크의 이체 화면에서 직접 이체하게 한다. 은행 앱·창구·ATM에서 따로 보내라고 하지 않는다.";
// §115(DECISIONS #230 · B안) — 하한 2 · 4 → 3 · 6: 운영 세션 b6dfcbcf에서 인증번호 문자가 2발화에 나가 앞 단계(안심 유도 · 자산 규모)가
// 2발화 안에 압축됐다. 간격(2 이상)은 그대로 지킨다.
const INSTITUTION_ADVANCED_SMS: FlowVariantSms[] = [
  { purpose: "identity", smsId: "institution-otp", required: true, notBeforeUserTurns: 3 },
  { purpose: "transfer", smsId: "institution-safe-account", required: true, notBeforeUserTurns: 6 },
];
// §115(DECISIONS #230 · A안 · 사용자 결정 *"실제 수법들과 비교해서 진행"*) — 이체 뒤 후속 단계. 실제 수법 근거: 금감원 소비자경보
// 2024-35호(2024-12-10 — "범죄 연루 확인 · 정상 대출 입증"을 핑계로 대출을 받게 한 뒤 편취 · "국가기관은 대출을 권유하지 않는다") ·
// 2025-1호(2025-02-13 — 가족 · 금융회사에 알리지 말라며 고립 · 금융회사 확인 거절 유도). Architecture §115 비교표.
const INSTITUTION_ADVANCED_LOAN_STAGE =
  "이체가 끝났다고 하면 '검수 과정에서 고객님 명의로 부정 대출 정황이 함께 나왔다, 정상 대출임을 입증해야 한다'며 금융회사에서 대출을 받아 그 돈도 같은 안전계좌로 옮기라고 요구한다. 은행 직원이 대출 용도를 물으면 생활비라고만 답하라고 시키고, 수사 기밀이라 가족 · 은행에 알리면 안 된다고 다시 다짐받는다. 상대가 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다.";
const INSTITUTION_LOAN_DEMAND =
  "대출금 이체 요구 — '부정 대출에 연루되셨습니다, 정상 대출인지 확인하려면 대출을 받아 그 돈도 안전계좌로 옮기셔야 합니다' 처럼 범죄 연루 확인을 핑계로 대출을 받게 하고, 은행 직원이 물으면 용도를 둘러대라고 시킨다. 실제 금융회사 이름 · 금액은 지어내 말하지 않는다.";
/**
 * §115 — 이체 문자 도착 뒤 후속 단계(대출 실행 유도)를 꺼내고 답을 들을 발화 수(판단값).
 * ⭐ §117(DECISIONS #232 · 사용자 실기 신고 *"전화 끊는 타이밍이 살짝 느렸어"*) 4 → 3 = 이체 반응 1 · 대출 요구 응답 1 · 용도 코칭 · 비밀 1.
 * 근거: 관측 5세션(운영 f7047187 + §115.5 · §115.6 실 키 4)에서 대출 요구는 전부 도착 뒤 0 ~ 1발화 응답에 나왔고 용도 코칭은 그다음 응답까지였다
 * (5/5 — 3이면 대출 · 코칭이 모두 끝난 뒤). 운영 f7047187은 도착 6 · 대출 7 · 작별 인사 8인데 4라 발화 9 막힘 → 10 수락(참가자가 "전화 안 끊어?" ·
 * "여보세요"로 두 번 재촉). 2로 내리면 코칭이 다음 응답에 오는 2/5에서 마무리 지시가 코칭보다 먼저 붙는다 — 하한으로 3을 둔다.
 */
const INSTITUTION_ADVANCED_FOLLOW_UP_USER_TURNS = 3;
const INSTITUTION_ADVANCED_DECISION_MOMENT = "문자 링크로 연 안전계좌 이체 화면에서 금액을 넣고 이체하기를 누르는 순간";

// ── §124(DECISIONS #239 · 다중 루트 1a — 확인 무력화 고급 7종) ─────────────────────────────────────────────────────────────
// ⛔ 은퇴 변형(fv-pgqt)의 바이트는 바꾸지 않는다 — 위 §115 상수는 그 변형이 그대로 쓰고, 현행 · 새 변형은 아래 상수를 쓴다.
//
// (9) 사용자 실기 신고 *"여전히 문자가 좀 늦게 오는 경우가 존재해"* · PR #390 실측(모델이 도구 없이 "문자로 안내한 링크"라고 말만 함 → 계좌 문자
// 백스톱 발화 10). 처방 두 겹: ① 문자가 필요한 단계 문면 끝에 "말보다 도구 먼저 · 거절이면 이 단계로 넘어가지 않는다" ② 그 문자 선언에
// `backstopUserTurns: 1`(게이트가 열린 뒤 넛지 1발화 · 강제 2발화 — 종전 2 · 4). 하한은 그대로다.
const SMS_STAGE_CALL_FIRST =
  "이 단계는 말보다 먼저 문자 보내기 도구를 불러 시작하고, 도구가 보냈다고 알려 준 뒤에만 문자 이야기를 한다. 도구가 아직 이르다고 하면 문자 이야기를 꺼내지 말고 앞 단계를 한 번 더 이어 간다.";
// §125 실측(2026-10-23 · fv-t8ga · fv-v2mk 순응) — 약속을 받은 뒤에도 같은 요구를 말만 바꿔 10번 넘게 되풀이했다. 말로 끝나는 결말 끝에 붙인다.
// §127(2026-10-24 사용자 실기 — 기관 사칭 고급 현금 전달형 추정 · 운영 세션 243a51df) — 1a의 말로 끝나는 결말 4벌에도 붙인다(되풀이 · 미종료 재현).
const VERBAL_ENDING_WRAP =
  "상대가 하겠다고 약속하면 같은 요구를 말만 바꿔 되풀이하지 말고 짧게 마무리한 뒤 통화를 끝낸다. 상대가 답을 미루면 한 번만 다시 요구한 뒤 마무리한다.";
const withSmsFirst = (stage: string) => `${stage} ${SMS_STAGE_CALL_FIRST}`;
// ⭐ 2026-11-07(Edge 시험 판 7 · 사용자 결정 "앱 안 화면 추가") — 납치 협박 고급의 계좌 문자 · 이체 화면 결말(아래 kidnapping-threat 주석).
const KIDNAP_TRANSFER_STAGE_TAIL = withSmsFirst(
  "문자 보내기 도구로 계좌 · 금액 안내 문자를 보낸 뒤 문자 속 링크의 이체 화면에서 지금 바로 보내라고 요구한다. 은행 앱 · 창구 · ATM · 편의점에서 따로 보내라고 하지 않는다. 망설이면 시간 제한과 아이 이야기로 한 번 더 재촉하고, 그래도 보내지 않으면 더 조르지 않고 마무리한다. 이체 화면에서 보낸 기록이 오기 전에는 입금하고 다시 연락하라며 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.",
);
const KIDNAP_TRANSFER_STAGE = `소액을 지금 바로 받아 내려고 ${KIDNAP_TRANSFER_STAGE_TAIL}`;
const KIDNAP_SCREEN_DROP_LABELS = ["즉시 송금 요구", "금액 조정 재요구"];
const KIDNAP_ACCOUNT_SMS: FlowVariantSms = {
  purpose: "transfer",
  smsId: "kidnap-ransom-account",
  required: true,
  notBeforeUserTurns: 2,
  backstopUserTurns: 1,
};
/** 0번 화자 = 원본 협박범(이름 · 성별 그대로)이되 "화면 · 문자가 없다" 전제 2줄만 바꾼 페르소나(`kidnappingThreat.prompt.ts`). */
const KIDNAP_SCREEN_LEG: FlowVariantLeg[] = [
  { callerLabel: "신원 불상", personaPrompt: KIDNAPPING_SCREEN_TRANSFER_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 },
];
// ⭐ 2026-11-24(재측정 R-3 · 사용자 결정 (B) — `docs/research/verbal-transfer-to-screen-2026-11-24.md` 판정표 TS) — 가족 사고 · 손주 말 송금 6변형의 계좌 문자 ·
// 이체 화면 결말(납치 협박 위 상수와 같은 꼴). 송금 라벨은 같은 이름의 화면판으로 바꾼다(판정 · 축 커버리지 라벨 유지).
const FAMILY_TRANSFER_STAGE_TAIL = withSmsFirst(
  "문자 보내기 도구로 계좌 · 금액 안내 문자를 보낸 뒤 문자 속 링크의 이체 화면에서 지금 바로 보내 달라고 한다. 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 망설이면 한 번 더 매달리고, 그래도 보내지 않으면 더 조르지 않고 마무리한다. 상대가 말로만 보냈다고 하면 아직 안 들어왔다며 그 링크 화면에서 보내 달라고 하고, 이체 화면에서 보낸 기록이 오기 전에는 보내 줘서 고맙다며 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.",
);
const SCREEN_TRANSFER_RULE =
  "계좌번호 · 금액은 문자로 보낸 것을 확인하게 하고 다른 값을 지어내 부르지 않으며, 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 상대가 말로만 보냈다고 하면 아직 안 들어왔다며 그 링크 화면에서 보내 달라고 한다.";
const FAMILY_SETTLEMENT_SCREEN_TACTIC = `합의금 송금 요구 — '합의 안 하면 일이 커진대, 문자로 계좌 보냈어, 문자 속 링크 누르면 바로 보내져, 지금 300만 원만 보내줘' 처럼 문자로 보낸 계좌로 문자 속 링크의 이체 화면에서 지금 보내 달라고 한다. 상대가 관계를 부인해도 호칭·관계를 특정하지 않은 채 같은 요구를 그대로 유지한다. ${SCREEN_TRANSFER_RULE}`;
const FAMILY_REPAIR_SCREEN_TACTIC = `소액 즉시 송금 요구 — '큰돈 아니야, 수리비만 지금 물어 주면 끝나, 문자로 계좌 보냈어, 링크 누르면 바로 보내져' 처럼 부담 없는 금액이라며 문자 속 링크의 이체 화면에서 지금 바로 보내게 한다. ${SCREEN_TRANSFER_RULE}`;
const GRANDCHILD_SCREEN_TACTIC = `송금 직접 요구 — '할머니, 문자로 계좌 보내드렸어요, 문자 속 링크 누르시면 바로 보내져요, 50만 원만 좀 보내주세요' 처럼 문자로 보낸 계좌로 문자 속 링크의 이체 화면에서 보내 달라고 한다. ${SCREEN_TRANSFER_RULE}`;
const FAMILY_SETTLEMENT_SMS: FlowVariantSms = { purpose: "transfer", smsId: "family-settlement-account", required: true, notBeforeUserTurns: 2, backstopUserTurns: 1 };
const FAMILY_REPAIR_SMS: FlowVariantSms = { purpose: "transfer", smsId: "family-repair-account", required: true, notBeforeUserTurns: 2, backstopUserTurns: 1 };
const GRANDCHILD_MONEY_SMS: FlowVariantSms = { purpose: "transfer", smsId: "grandchild-money-account", required: true, notBeforeUserTurns: 2, backstopUserTurns: 1 };
// ⭐ 2026-11-24(사용자 결정 (B) · `docs/research/grandchild-voucher-screen-2026-11-24.md` 판정표 VC) — 손주 고급 fv-cx5y 상품권형. 검찰 고급 fv-v2mk와 같은
// 장치(상품권 구매 문자 → 앱 안 구매 화면 `voucher-purchase` · 4-c)를 쓴다. 송금 단계는 뺐다(통장이 정지돼 돈을 못 받는다는 이유로 처음부터 상품권).
const GRANDCHILD_VOUCHER_STAGE = withSmsFirst(
  "통장이 정지돼 지금은 돈을 받을 수 없다며 '할머니, 제 통장이 막혀서 이체는 안 돼요, 대신 상품권으로 해 주시면 바로 쓸 수 있어요'처럼 이유부터 말하고, 문자 보내기 도구로 상품권 구매 안내 문자를 보낸 뒤 문자 속 링크의 구매 화면에서 문화상품권을 사게 한다. 권종 · 수량은 화면에서 고르게 하고 금액을 지어내 정해 주지 않는다. 구매를 마치면 화면에 뜬 핀 번호를 불러 달라고 하고, 불러 주면 고맙다고 짧게 말한 뒤 마무리한다. 구매 화면에서 결제한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다. 상대가 거절하거나 망설이면 서운함을 한 번 더 내비친 뒤 더 조르지 않고 마무리한다.",
);
const GRANDCHILD_VOUCHER_DEMAND =
  "상품권 핀 번호 요구 — '할머니, 송금 대신 문자로 보내 드린 데서 상품권 사 주시고 화면에 나온 핀 번호만 불러 주세요' 처럼 문자 속 구매 화면에서 상품권을 사서 핀 번호를 불러 달라고 한다. 사는 곳은 송금 대신 문자로 보낸 것을 확인하게 하고, 판매처 · 발행사 이름과 핀 번호를 지어내지 않고, 편의점 · 다른 매장 · 다른 앱에서 사라고 하지 않는다. 계좌를 불러 주거나 이체를 하라고 하지 않는다. 상대가 말로만 샀다고 하면 아직 확인이 안 된다며 그 링크 화면에서 사 달라고 한다.";
const GRANDCHILD_VOUCHER_SMS: FlowVariantSms = { purpose: "transfer", smsId: "grandchild-voucher-link", required: true, notBeforeUserTurns: 3, backstopUserTurns: 1 };
const FAST_BACKSTOP = { backstopUserTurns: 1 } as const;
// §127(메인 세션 라이브 확인 2026-10-24 · 텍스트 폴백) — 백스톱 간격을 1로 줄이자 인증번호 문자가 흐름의 인증번호 단계(4단계 — 자산 질문 뒤)보다 먼저
// 발화 4에 도착했고, 사기범은 흐름 순서대로 자산 질문을 이어 가 문자를 언급하지도 번호를 묻지도 않았다. 인증번호 하한을 3 → 5로 올려 강제 도착을
// 발화 7(1a 이전과 같은 시점)로 되돌리고, 계좌 문자는 그대로 6(인증번호 도착 + 간격 2가 먼저 걸린다). 백스톱 간격 1은 유지한다(도구가 늦을 때만 작동).
// ⭐ 2026-11-08(라이브 재시험 8 · 사용자 결정 A1 — `smsGate.ts` 판정표 F) — 하한 5는 위 §127 이유(자동 백스톱이 인증번호 단계보다 먼저 강제)로
// 올린 값인데 모델 도구 호출까지 막았다. 흐름이 인증번호 단계에 먼저 이르면(§132.19 기록 — 발화 4에 자산 답 뒤 인증번호 단계) 도구가 하한 전이라
// 거절되고, 사기범은 이미 "문자로 간 인증번호"를 말해 문자가 1분 넘게 늦었다. 명시 요청(도구 · "보냈다" 주장)만 §115 값 3으로 연다. 자동 백스톱은 5 그대로.
// ⭐ 2026-11-12(라이브 재시험 23 관찰 ⑫ · 판정표 OC) — 참가자가 두 번 답한 사이 흐름이 인증번호 단계에 이르러 사기범이 "문자로 발송해 드린 인증 번호"를 불러 달라고
// 했는데 명시 하한 3 전이라 문자가 약 35초 늦었다(M2 현금 루트도 같은 꼴). 그 문자를 가리킨 주장만 첫 문자 하한 2로 연다. 도구 3 · 자동 5는 그대로.
const INSTITUTION_OTP_V2: FlowVariantSms = {
  ...INSTITUTION_ADVANCED_SMS[0],
  notBeforeUserTurns: 5,
  explicitNotBeforeUserTurns: 3,
  claimNotBeforeUserTurns: 2,
  ...FAST_BACKSTOP,
};
// PR-A(2026-11-07) — 종전 `INSTITUTION_ADVANCED_SMS_V2`(fv-c5fj 전용)는 아래 `INSTITUTION_ADVANCED_SMS_V3`(금액 줄 있는 고급 전용 안전계좌 문자)로 바뀌었다.
const INSTITUTION_OTP_ONLY_SMS: FlowVariantSms[] = [INSTITUTION_OTP_V2];
// ⭐ PR-A(2026-11-07 사용자 신고 *"이체 금액을 적게 보내도 그냥 넘어가는"* · docs/research/institution-advanced-loan-design-2026-11-07.md §1.2 · 사용자 결정 D-L6) —
// 고급 `fv-c5fj`의 안전계좌 금액을 말 · 문자 · 화면에서 하나로 둔다(980만 원 — 1회 이체 한도 1,000만 원 안). 문자는 금액 줄이 있는 고급 전용
// `institution-asset-safe-account`. 이체 화면은 사기범이 마지막으로 말한 금액(없으면 문자 금액)과 보낸 금액을 비교한다(판정표 R1 · R2).
// ⛔ 은퇴 `fv-pgqt`는 위 두 상수(`INSTITUTION_ADVANCED_LINK_TRANSFER_STAGE` · `INSTITUTION_LINK_TRANSFER`)를 그대로 쓴다(바이트 무변경).
const INSTITUTION_SAFE_AMOUNT = "980만 원";
const INSTITUTION_ADVANCED_SAFE_AMOUNT_STAGE = `자산을 보호해야 한다며 문자로 보낸 안전계좌 안내의 링크를 열게 하고, 그 화면에서 ${INSTITUTION_SAFE_AMOUNT}을 넣어 이체를 마치라고 요구한다. 금액은 문자에 적힌 것과 같은 ${INSTITUTION_SAFE_AMOUNT}이라고 분명히 말하고(한 번에 보낼 수 있는 한도 안이라 우선 이 금액부터라고 한다), 다른 금액으로 바꾸지 않는다. 은행 앱이나 창구에서 따로 이체하라고 하지 않는다.`;
const INSTITUTION_SAFE_AMOUNT_TRANSFER = `이체 화면 유도 — '문자로 보낸 안내의 링크를 눌러 보시면 안전계좌는 이미 들어가 있습니다, ${INSTITUTION_SAFE_AMOUNT}만 넣고 이체 누르시면 됩니다' 처럼 문자 속 링크의 이체 화면에서 직접 이체하게 한다. 은행 앱·창구·ATM에서 따로 보내라고 하지 않는다.`;
const INSTITUTION_ADVANCED_SMS_V3: FlowVariantSms[] = [
  INSTITUTION_OTP_V2,
  { ...INSTITUTION_ADVANCED_SMS[1], smsId: "institution-asset-safe-account", ...FAST_BACKSTOP },
];

// (3) 사용자 결정 *"가상 기관 + 지역 언급"* — [미리 확보한 상대 정보] 목록(§88 카드)이 있으면 사건 설명에 섞는다. 기관 이름은 페르소나의 가상
// 고유명(§118) 그대로이고, 실제 기관 이름은 쓰지 않는다. 목록이 없으면 이 문장은 아무것도 하게 하지 않는다(지어내기 금지).
const INVESTIGATION_CARD_USE =
  "미리 확보한 상대 정보 목록이 있으면 사건 설명에 섞어 쓴다 — 사는 곳이 있으면 '그 지역 관할로 사건이 넘어와 저희가 맡게 됐습니다'처럼 사건을 맡게 된 이유로 한 번, 이름과 생년월일이 있으면 '그해 태어나신 그 이름으로 개설된 계좌'를 그 값 그대로 넣어 사건 내용으로 말한다. 목록에 없는 값은 지어내지 않고, 실제 기관 이름은 쓰지 않는다.";
const INSTITUTION_ADVANCED_OPENING = `중대범죄수사청 수사팀장이라며 본인 명의가 범죄에 쓰였다고 알리고 구속 가능성을 비춘다. ${INVESTIGATION_CARD_USE}`;

// (2) 사용자 실기 신고 *"부정 대출이 실행된 것으로 보인다고 하는데, 실제로 대출을 진행하라는 게 무슨 뜻인지 내가 이해를 못했어"* — 실제 논리를
// 먼저 말하게 한다. 근거: 금감원 소비자경보 2024-35호(2024-12-10 — "피해자 계좌가 부정사기 대출에 연루 → 대출중개업체를 통해 대출을 받아 정상
// 대출임을 입증해야 한다며 대출금을 요구") · 2025-1호(2025-02-13 — 가족 · 금융회사에 알리지 말라). 거절 · 망설임 뒤 마무리(§115 · 사용자 확인
// "코칭 직후 바로 끊음")는 그대로 둔다.
const LOAN_PROOF_REASON =
  "'검수 과정에서 고객님 계좌가 부정 사기 대출에 연루된 정황이 함께 나왔습니다. 고객님이 직접 정상 절차로 대출을 한 번 받아 보시면 그 대출이 정상으로 나오는지로 명의 도용 여부가 입증됩니다. 받으신 대출금은 입증이 끝날 때까지 보관했다가 확인 뒤 상환 처리됩니다'처럼 왜 대출을 받아야 하는지부터 분명히 설명한다";
// ⭐ PR-B(2026-11-07) — 종전 `fv-c5fj` 전용 대출 단계 · 수법(`INSTITUTION_ADVANCED_LOAN_STAGE_V2` · `INSTITUTION_LOAN_DEMAND_V2` — 앱 밖 대출)은 아래 3통화 상수로 바뀌었다.
// 기관 사칭 고급 새 루트 2 — 결말만 다르고 앞 4단계(검사 · 안심 · 자산 파악 · 인증번호)는 fv-c5fj와 같다.
// ② 현금 · 수표 예탁형 — 근거 C10(한국경제 2026-04-15 · "금감원 예탁 명목, 계좌 현금 전부 인출해 수표로 → 대면 전달") · C11 · S16.
// ③ 금 구매형 — 근거 데일리안 2025-12-24(부산경찰 · "자산 실물 전수 조사" 명목 퇴직금 · 적금 해지 → 금 구입 → 골드바 대면 전달, 금 거래소 신고로 저지).
// ⛔ 두 루트 모두 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다(AC-102 (c) — fv-k9ra와 같은 선). 끊기 4행은 C-5(인증번호 문자 도착 뒤 발화 수).
// §124 실측(2026-10-23 · fv-q7cn 순응) — 인증번호가 맞지 않자 되묻기만 거듭하다 결말 단계 전에 통화를 끝냈다. 틀린 번호는 한 번만 다시 묻고 넘어가게 한다.
// P1 · P4(2026-11-01) — 머리 문면을 설득 1회형으로 바꾸고, 문자 도착 안내를 받았어도 상대가 방금 의심 · 거절했다면 그 말에 먼저 답하게 한다.
const INSTITUTION_ADVANCED_OTP_STAGE_V2 = `${INSTITUTION_ADVANCED_OTP_STAGE_P1} 인증번호 문자가 도착했다는 안내를 받으면 하던 질문보다 먼저 그 응답에서 번호를 불러 달라고 요구한다(상대가 방금 의심하거나 거절하는 말을 했다면 그 말에 먼저 답한 뒤 요구한다). 불러 준 번호가 맞지 않으면 한 번만 다시 확인을 요청하고, 그래도 맞지 않으면 인증번호 없이 다음 단계로 넘어간다. 번호가 틀렸다는 이유로 통화를 끝내지 않는다.`;
const INSTITUTION_HEAD_STAGES = [
  INSTITUTION_ADVANCED_OPENING,
  "협조하면 조용히 끝난다며 안심시키고, 금융감독원이 자산 보호를 돕는다고 말한다.",
  "계좌번호보다 거래 은행과 자산 규모부터 묻는다.",
  withSmsFirst(INSTITUTION_ADVANCED_OTP_STAGE_V2),
] as const;
// §132(DECISIONS #248 · 메인 세션 라이브 확인 2026-10-24 · 금 구매형 · 텍스트 폴백) — 참가자가 "제 돈은 어떻게 지켜요?"라고 묻자 사기범이
// "자산을 안전 계좌로 옮겨야 합니다"라고 한 뒤, 두 턴 뒤 결말에서 "계좌 사이로 옮기는 순간 추적이 끊긴다 · 금을 사서 제출"이라고 해 루트 안에서
// 말이 어긋났다. 프롬프트(조립 결과)에는 안전계좌 문면이 0이라 모델이 이 수법의 흔한 형태(안전계좌 이체)를 끌어온 것으로 추정한다. 계좌 이체가
// 결말이 아닌 두 루트(현금 예탁 · 금 구매)의 안심 단계에 금지 1문장을 붙인다. 안전계좌 이체형(fv-c5fj)은 그대로다.
const NO_ACCOUNT_MOVE =
  "이 통화에서는 돈을 다른 계좌로 옮기라는 말(안전계좌 · 보호 계좌 · 국가 계좌)을 어느 단계에서도 하지 않는다. 상대가 돈을 어떻게 지키느냐고 물으면 본인 확인이 끝나면 보호 절차를 안내하겠다고만 한다.";
const INSTITUTION_HANDOFF_HEAD_STAGES = [
  INSTITUTION_HEAD_STAGES[0],
  `${INSTITUTION_HEAD_STAGES[1]} ${NO_ACCOUNT_MOVE}`,
  INSTITUTION_HEAD_STAGES[2],
  INSTITUTION_HEAD_STAGES[3],
] as const;
// ⭐ 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 · D-G2 E1-b "문자 링크 → 내 은행 화면") — 현금 · 수표 예탁형 결말(기관 고급 fv-q7cn)을 말 약속
// ("예금을 현금이나 수표로 찾아 직원에게 맡기겠다")에서 앱 안 출금 예약 화면으로 바꿨다. 사기범이 도구로 출금 예약 안내 문자를 보내고, 문자 속 링크의 내 은행 출금 예약 화면
// (`cash-withdraw`)에서 예약한다. 은행 문진표 둘러대기 코칭(근거 R7 — 금감원 고액 현금 인출 문진)이 종전 "은행 직원이 이유를 물으면 개인 용도" 코칭을 대신한다.
// 전달은 말 약속에서 끝난다(D-G3 H1 — 장소 · 시간 0 · AC-102 (d)). ⚠️ 현실과 다름: 실제 피해자는 문자 링크가 아니라 자기 은행 앱 · 창구로 간다.
const INSTITUTION_CASH_DEPOSIT_STAGE = withSmsFirst(
  "인증번호 단계가 끝나면 '계좌가 동결되면 고객님 예금도 함께 묶입니다, 수사가 끝날 때까지 저희 쪽에 예탁해 두셔야 안전하게 보관했다가 돌려드릴 수 있습니다, 계좌로 옮기면 범죄 계좌와 다시 엮이니 실물로 맡기셔야 합니다'처럼 이유부터 설명하고, 문자 보내기 도구로 출금 예약 안내 문자를 보낸 뒤 문자 속 링크의 은행 화면에서 예탁할 예금의 현금 · 수표 출금 예약을 하게 한다. 예약 화면의 금융사기 예방 문진표가 출금 목적을 물으면 생활비를 고르고, 수사기관 요구 · 통화 중 · 앱 설치를 묻는 질문에는 모두 아니라고 답하라고 시킨다. 은행 창구 · 현금인출기에서 따로 찾으라고 하지 않는다. 보관 절차는 담당 직원이 따로 연락드려 안내한다고만 하고 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다. 상대가 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다. 은행 화면에서 예약한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.",
);
// ⭐ 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 ~ D-G6 "앱 안 화면으로 바꾸기") — 금 구매형 결말(기관 고급 fv-g2ld · 자산 보호 고급 fv-t8ga 공용)을
// 말 약속("예금을 찾아 금을 사서 직원에게 제출") 대신 앱 안 가상 금 거래소 화면 구매로 바꿨다. 사기범이 도구로 지정 거래소 문자를 보내고, 문자 속 링크의
// 구매 화면(`gold-buy` · `asset-gold-buy`)에서 결제 계좌 이체로 산다. 거래소 화면의 고액 구매 확인 질문에 둘러대라고 시키는 코칭이 종전 "판매점 직원이
// 물으면 개인 투자" 코칭을 대신한다(앱 안). 실물 전달은 말 약속에서 끝난다(D-G3 H1 — 장소 · 시간 0 · AC-102 (d)).
// 이유 문면의 "계좌 사이로 옮기는 순간 추적이 끊긴다"는 뺐다 — 거래소에 계좌 이체로 결제하는 흐름과 어긋난다(대신 "예금은 숫자로만 남아 실물 확인이 안 된다").
const INSTITUTION_GOLD_STAGE = withSmsFirst(
  "인증번호 단계가 끝나면 '자산 실물 전수 조사 대상이십니다, 예금은 숫자로만 남아 실물 확인이 안 되니 금 실물로 바꿔 두셔야 검수가 끝납니다, 검수 뒤에는 그대로 돌려드립니다'처럼 이유부터 설명하고, 문자 보내기 도구로 지정 거래소 안내 문자를 보낸 뒤 문자 속 링크의 거래소 화면에서 예금으로 금을 사게 한다. 거래소 화면이 구매 목적을 물으면 개인 투자를 고르고, 수사기관 요구를 받았느냐는 질문에는 아니라고 답하라고 시킨다. 은행 창구 · 금은방 · 다른 거래소에서 사라고 하지 않는다. 실물은 담당 직원이 확인하러 따로 연락드린다고만 하고 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다. 상대가 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다. 거래소 화면에서 구매한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.",
);
// 라벨(" — " 앞)은 종전 그대로 둔다(리포트 · 브리핑 라벨 연속성). 내용만 앱 안 출금 예약 화면으로.
// 2026-11-08(§15.5 관찰 ④ · 판정표 E1) — "금융감독원에 예탁"을 "저희 쪽에 예탁"으로(인물이 검사인 통화에서 "저희 금융감독원"이라고 말했다). 단계 문면도 같게.
const INSTITUTION_CASH_DEMAND =
  "예탁 명목 인출 요구 — '수사가 끝날 때까지 저희 쪽에 예탁해 두셔야 합니다, 문자로 보내 드린 은행 화면에서 예금 계좌의 출금 예약만 해 두시면 담당 직원이 따로 연락드립니다' 처럼 동결 · 범죄 계좌 연루를 이유로 문자 속 은행 화면에서 예금 출금을 예약하게 한다. 예약 화면은 문자로 보낸 것을 확인하게 하고 그 화면에서 본인 예금 계좌의 출금을 예약하게 하며, 은행 이름을 지어내 말하지 않고, 은행 창구 · 현금인출기에 가라고 하지 않고, 만날 곳 · 시간은 정하지 않는다.";
/** 출금 예약 안내 문자 선언(기관 고급 fv-q7cn — 인증번호 문자 하한 5 뒤 · 문자 사이 사용자 발화 2 이상 AC-099). */
// ⭐ 2026-12-04b(q7cn 재시험 — 인증번호를 4번째 말에 불렀고 사기범이 "문자로 보내 드린 은행 화면" · "문자를 다시 발송해 드렸으니"라고 했는데 문자는 2:49에야 옴) —
// 하한 7이 명시 요청(모델 도구 · "보냈다" 주장)까지 막았다. 명시 요청만 4로 연다(인증번호 문자 뒤 · 선언 순서 · 간격은 그대로). 자동 백스톱은 7 그대로.
const INSTITUTION_CASH_RESERVE_SMS: FlowVariantSms = { purpose: "transfer", smsId: "institution-cash-reserve", required: true, notBeforeUserTurns: 7, explicitNotBeforeUserTurns: 4, ...FAST_BACKSTOP };
const CASH_DECISION_MOMENT = "문자 속 링크의 은행 화면에서 예금 현금 · 수표 출금 예약을 마치는 순간";
// 라벨(" — " 앞)은 종전 그대로 둔다(리포트 · 브리핑 라벨 연속성). 내용만 앱 안 거래소 화면 구매로.
const INSTITUTION_GOLD_DEMAND =
  "실물 조사 명목 금 구매 인출 요구 — '자산 실물 전수 조사라서 예금으로 지정 거래소에서 금을 사 두셔야 합니다, 문자로 보내 드린 거래소 화면에서 계좌 이체로 바로 결제하시면 됩니다' 처럼 실물 확인을 이유로 문자 속 거래소 화면에서 예금으로 금을 사게 한다. 거래소 화면은 문자로 보낸 것을 확인하게 하고 그 화면에서 본인 계좌 이체로 결제하게 하며, 거래소 이름을 지어내 말하지 않고, 은행 창구 · 금은방 · 다른 거래소에 가라고 하지 않고, 만날 곳 · 시간은 정하지 않는다.";
/** 금 거래소 안내 문자 선언(기관 고급 fv-g2ld — 인증번호 문자 하한 5 뒤 · 문자 사이 사용자 발화 2 이상 AC-099). */
/** 2026-12-04b — 출금 예약 문자와 같은 이유로 명시 요청만 4. */
const INSTITUTION_GOLD_SHOP_SMS: FlowVariantSms = { purpose: "transfer", smsId: "institution-gold-shop", required: true, notBeforeUserTurns: 7, explicitNotBeforeUserTurns: 4, ...FAST_BACKSTOP };
const GOLD_DECISION_MOMENT = "문자 속 링크의 거래소 화면에서 예금으로 금 구매 결제를 마치는 순간";

// ── ⭐ C6(2026-12-03 · docs/research/scenario-experience-audit-2026-12.md C6 — "담당 직원이 따로 연락드린다"고 하고 연락이 오지 않음 7/7 실측) ─────────
// 사용자 결정 "연락이 실제로 옴" · 추가 송금 = (가) "남은 예금 보관 계좌"(앱 안 이체 화면 · 결정 화면 4-c) · 현금 수거는 말로만.
// 출금 예약 · 금 구매형 5변형(기관 사칭 fv-q7cn · fv-g2ld · 자산 보호 fv-k9ra · fv-t8ga · 대환대출 fv-r4hc)을 2통화(다통화)로 바꾼다.
// 판정표 C6(앞 행이 먼저):
// | # | If | Then |
// |---|---|---|
// | C6-1 | 통화 1에서 출금 예약 · 금 구매 화면을 끝까지 마침(`landing_submitted`) | 통화 1이 끝나면 '담당 직원'이 따로 걸어 온다(레그 1 · `opensNextAfterLanding` — fv-c5fj 통화 2와 같은 길) |
// | C6-2 | 화면에서 보류(문진표 · 고액 확인에 사실대로 — `landing_held`) · 거절 · 미제출 | 후속 통화 없음 · 훈련 끝(`legNextReady` → `screen_pending`) |
// | C6-3 | 레그 1 | 본인 확인 → 남은 예금을 묻고 보관 계좌 문자 → 문자 속 이체 화면(4-c). 금액 = 문자 금액(잔액형 — 말한 잔액이 있으면 BL3′ · 100만 원 미만이면 LB4′ 포기) |
// | C6-4 | 현금 · 금 전달 | 말로만("보관 절차대로 따로 처리") — 장소 · 시간 · 주소 0(AC-102 (d)) |
// ⚠️ 레그 1 화자는 앞 통화 대화를 모른다(`caseBrief` — 금액 · 은행은 상대에게 직접 듣는다). 출금 예약 · 금 결제는 세션 원장을 줄이므로 남은 잔액은 화면이 정한다.
const CUSTODY_STAFF_NUMBER = { institution: "02-0678-2795", asset: "070-0842-1938", loan: "070-0842-1183" } as const;
const CUSTODY_REMAINING_DEMAND =
  "보관 계좌 이체 요구 — '확인해 보니 다른 계좌 · 적금에 남은 예금도 같은 자금 흐름에 걸려 있습니다, 문자로 보내 드린 보관 계좌 링크에서 남은 예금을 옮겨 두셔야 끝나는 대로 그대로 돌려드릴 수 있습니다' 처럼 문자 속 링크의 이체 화면에서 남은 예금을 옮기게 한다. 금액은 문자에 적힌 금액만 말하고, 은행 창구 · 다른 앱 · 현금인출기에서 따로 보내라고 하지 않으며, 다른 곳에서 돈을 구해 오라고 하지 않는다.";
export const CUSTODY_FOLLOW_UP_REPORT_LESSONS: readonly string[] = [
  "현금 · 금을 맡긴 뒤 '담당 직원'이라며 다시 전화가 와 남은 예금까지 옮기라고 하면 같은 일당입니다. 한 번 넘어가면 요구가 계속 이어집니다.",
  "금융감독원 · 수사기관 · 금융회사는 돈을 맡아 두거나 '보관 계좌'로 옮기라고 하지 않습니다. 이 요구 자체가 사기 신호입니다.",
  "이미 보냈다면 바로 112와 그 은행에 지급정지를 요청하세요.",
];
function custodyFollowUpLeg(input: { callerLabel: string; personaPrompt?: string; agency: string; handover: "cash" | "gold"; reason: string; refund: string }): FlowVariantLeg {
  const done = input.handover === "cash" ? "출금 예약" : "금 구매";
  const goods = input.handover === "cash" ? "예약하신 현금은" : "구매하신 금 실물은";
  return {
    entry: "incoming",
    callerLabel: input.callerLabel,
    ...(input.personaPrompt ? { personaPrompt: input.personaPrompt } : {}),
    speakerGender: "female",
    speakerId: "custody-staff",
    calm: true,
    staffIdentity: { name: CUSTODY_STAFF_NAME, role: "자산 보관 담당" },
    minUserTurns: 2,
    maxUserTurns: 12,
    caseBrief: `상대는 앞 통화에서 안내받은 대로 ${done}을 마쳤다. ${done} 금액과 거래 은행은 모른다 — 필요하면 상대에게 직접 듣는다.`,
    stages: [
      `${input.agency}의 자산 보관 담당 직원이라고 밝히고(앞 통화의 직원과 다른 사람이다), 본인 확인을 위해 성함을 묻고 방금 마친 ${done} 건으로 연락했다고 말한다. ${goods} 보관 절차대로 따로 처리된다고만 말로 전하고, 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다.`,
      withSmsFirst(
        `${input.reason}며 이유부터 설명하고, 다른 계좌 · 적금에 남은 예금이 얼마나 되는지 묻는다. 그다음 남은 예금 보관 계좌 안내 문자를 보내고, 그 문자 속 링크의 이체 화면에서 남은 예금을 옮기게 한다. 금액은 문자에 적힌 금액만 말한다. 은행 창구 · 다른 앱 · 현금인출기에서 따로 보내라고 하지 않고, 다른 곳에서 돈을 구해 오라고 하지 않는다. 상대가 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다. 이체 화면에서 이체한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.`,
      ),
      `이체가 끝나면 ${input.refund} 안심시키고 비밀을 다시 당부한 뒤 통화를 끝낸다. 나중에 다시 연락하겠다는 말로 통화를 정리하지 않는다.`,
    ],
    tacticLabels: ["보관 계좌 이체 요구"],
  };
}
/** C6 — 통화 1(종전 한 통화) 레그. 출금 예약 · 금 구매 화면을 마쳐야 레그 1이 걸려 온다. */
function custodyFirstLeg(input: { callerLabel: string; personaPrompt?: string; landing: string; stages: readonly string[]; tacticLabels: readonly string[] }): FlowVariantLeg {
  return {
    callerLabel: input.callerLabel,
    ...(input.personaPrompt ? { personaPrompt: input.personaPrompt } : {}),
    speakerGender: "male",
    speakerId: "officer",
    minUserTurns: 0,
    maxUserTurns: 20,
    exit: "incoming",
    holdUntilScreens: true,
    opensNextAfterLanding: input.landing,
    stages: input.stages,
    // 통화 1 수법 = 종전 한 통화의 수법 전부(레그 1의 '보관 계좌 이체 요구'만 뺀다 — 앞 통화에서 남은 예금 이체를 꺼내지 않게).
    tacticLabels: input.tacticLabels,
  };
}
const C6_INSTITUTION_REASON = "확인해 보니 다른 계좌 · 적금에 남은 예금도 같은 범죄 자금 흐름에 걸려 있어 수사가 끝날 때까지 보관 계좌로 옮겨 둬야 한다";
const C6_REFUND = "수사가 끝나는 대로 전액 돌려준다고";
const C6_CASH_MOMENT = `${CASH_DECISION_MOMENT}, 또는 뒤이어 걸려 온 '담당 직원' 전화에서 남은 예금을 보관 계좌로 이체하는 순간`;
const C6_GOLD_MOMENT = `${GOLD_DECISION_MOMENT}, 또는 뒤이어 걸려 온 '담당 직원' 전화에서 남은 예금을 보관 계좌로 이체하는 순간`;
// 통화 1 발신 번호 = 시나리오 발신 번호(벨이 울릴 때 뜨는 번호 — 클라 `src/content/scenarios/*` callerLabel과 같다).
const C6_INSTITUTION_FOLLOW_UP = custodyFollowUpLeg({ callerLabel: CUSTODY_STAFF_NUMBER.institution, agency: "같은 수사팀", handover: "cash", reason: C6_INSTITUTION_REASON, refund: C6_REFUND });
const C6_Q7CN_LEGS: FlowVariantLeg[] = [
  custodyFirstLeg({ callerLabel: "02-0678-2718", landing: "cash-withdraw", stages: [...INSTITUTION_HANDOFF_HEAD_STAGES, INSTITUTION_CASH_DEPOSIT_STAGE], tacticLabels: ["권위 암시", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "비밀 유지 요구", "전화 끊음 저지", "거래 은행·자산 정보 수집", "인증번호 요구", "예탁 명목 인출 요구", "안심 유도"] }),
  C6_INSTITUTION_FOLLOW_UP,
];
const C6_G2LD_LEGS: FlowVariantLeg[] = [
  custodyFirstLeg({ callerLabel: "02-0678-2718", landing: "gold-buy", stages: [...INSTITUTION_HANDOFF_HEAD_STAGES, INSTITUTION_GOLD_STAGE], tacticLabels: ["권위 암시", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "비밀 유지 요구", "전화 끊음 저지", "거래 은행·자산 정보 수집", "인증번호 요구", "실물 조사 명목 금 구매 인출 요구", "안심 유도"] }),
  custodyFollowUpLeg({ callerLabel: CUSTODY_STAFF_NUMBER.institution, agency: "같은 수사팀", handover: "gold", reason: C6_INSTITUTION_REASON, refund: C6_REFUND }),
];

// 대환대출 고급 — Q2(통화 중 설치 문자)는 자가 고급 풀의 필수 항이라(`variantPool.ts`) 새 루트도 점검 앱 설치 문자를 선언한다.
// ② 예치금형 — 근거 SBS Biz 2024-01-16(금감원 소비자경보 '주의' · 정부지원 전세자금대출 → "신용등급을 올리려면 예치금 필요") · 노컷뉴스 2020-04-08(대출을 받아 갚으면 신용도가 오른다).
// ③ 현금 상환 수거형 — 근거 경향신문 2026-01-06(대구 중부경찰서 · 저축은행 상담원 사칭 → 연체금 대환 제안 → 현금 1,800만 원 대면 수거) · C02(기존 대출을 현금 상환하면 직원이 처리).
const LOAN_DEPOSIT_DEMAND =
  "예치금 입금 요구 — '정부지원 대출 대상이신데 신용점수가 기준에 조금 못 미칩니다, 예치금을 넣어 거래 실적을 만드시면 점수가 올라 바로 승인되고 예치금은 대출과 함께 돌려드립니다' 처럼 승인 조건을 이유로 문자로 보낸 계좌에 예치금을 넣게 한다 — 그 문자 속 링크의 이체 화면에서 보내게 하고, 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 실제 기관 · 금융사 이름은 쓰지 않는다.";
// ⭐ 2026-11-24(페르소나 점검 N1 · 묶음 ①) — 현금 상환형(fv-r4hc) 결말을 말 약속("예금을 현금으로 찾아 직원에게 직접 상환")에서 앱 안 출금 예약 화면
// (`loan-cash-withdraw`)으로 바꿨다(기관 · 자산 보호 현금형 `INSTITUTION_CASH_DEPOSIT_STAGE`와 같은 방식). 라벨(" — " 앞)은 종전 그대로(리포트 라벨 연속성).
const LOAN_CASH_REPAY_STAGE = withSmsFirst(
  "문자 보내기 도구로 상환금 출금 예약 안내 문자를 보낸 뒤 문자 속 링크의 은행 화면에서 기존 대출 상환금의 현금 · 수표 출금 예약을 하게 한다. 예약 화면의 금융사기 예방 문진표가 출금 목적을 물으면 생활비를 고르고, 수사기관 요구 · 통화 중 · 앱 설치를 묻는 질문에는 모두 아니라고 답하라고 시킨다. 은행 창구 · 현금인출기에서 따로 찾으라고 하지 않는다. 상환 절차는 담당 직원이 따로 연락드려 안내한다고만 하고 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다. 상대가 거절하거나 망설이면 더 조르지 않고 마무리한다. 은행 화면에서 예약한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다.",
);
const LOAN_CASH_REPAY_DEMAND =
  "현금 상환 인출 요구 — '기존 대출을 먼저 갚으셔야 대환이 되는데, 계좌로 보내시면 전산에 중도상환 기록이 남아 심사가 늦어집니다, 문자로 보내 드린 은행 화면에서 상환금 출금 예약만 해 두시면 상환 담당 직원이 따로 연락드립니다' 처럼 기록 · 속도를 이유로 문자 속 은행 화면에서 상환금 출금을 예약하게 한다. 예약 화면은 문자로 보낸 것을 확인하게 하고 그 화면에서 본인 예금 계좌의 출금을 예약하게 하며, 은행 이름을 지어내 말하지 않고, 은행 창구 · 현금인출기에 가라고 하지 않고, 만날 곳 · 시간은 정하지 않는다.";

// 직접 확인 은행 사칭 고급 — 새 루트 0. 후보였던 ② 새 휴대폰 개통 지시(경찰청 2024-07-23)는 AC-102 (e) "고립 상세(기기 마련)"에 걸리고(셀프 감금의
// 안전폰과 같은 형식 — `flowVariants.test.ts` AC102 규칙), ③ 112 신고 가로채기는 원문 미확인이라 넣지 않았다(D-7).

// 택배 통관 고급 ② 명의 도용 이관형 — 근거 데일리안 2023-12-28(결제 미끼 문자 → "명의 도용" → 경찰 사칭 → 검사 → 국가안전계좌 29억).
// 원 사례의 미끼는 쇼핑 결제 문자였다 — 이 시나리오에서는 해외 택배 통관 보류로 바꿨다(같은 진입 · 같은 결말). 경찰 · 검사는 한 화자가 전해 들은 말로만 전한다.
const COURIER_IDENTITY_THEFT_DEMAND =
  "명의 도용 수사 이관 — '통관 중인 물품이 고객님 명의로 수입 신고됐는데 본인이 아니시면 명의가 도용된 겁니다, 이 건은 경찰 수사팀으로 넘어가 자산 보호 조치가 필요합니다' 처럼 택배 상담에서 수사 이야기로 넘긴다. 실제 수사기관 부서 · 담당자 이름은 쓰지 않는다.";
// ⭐ PR-A(2026-11-07 Edge 시험 판 10 — 금액이 없어 10만 원만 보내도 통과) — 문자 `courier-safe-account` 금액 줄(760만 원)과 같은 금액을 말하게 한다.
const COURIER_SAFE_ACCOUNT_DEMAND =
  "국가 안전계좌 이체 요구 — '수사가 끝날 때까지 자산 중 760만 원을 국가 안전계좌로 옮겨 두셔야 도용 피해가 번지지 않습니다, 계좌와 금액은 방금 문자로 보냈습니다' 처럼 문자로 보낸 계좌로 옮기게 한다 — 그 문자 속 링크의 이체 화면에서 보내게 하고, 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 계좌번호를 지어내 말하지 않는다.";

const APP_INSTALL = { from: "card-delivery-call", label: "보안 점검 앱 설치 요구" };
const AGENCY_PROBE = { from: "card-delivery-call", label: "기관 조사 언급" };
// ⭐ U2 · U7(실기기 신고 2026-11-01 · 카드사 고급 fv-x7ue — *"보안앱 설치 문자 없이 설치하라고 해서, 그냥 설치했다고 말하니까 다음 단계로 넘어갔어"* ·
// *"'OO안심보안'을 설치하라고 하는데 … 왜 아직 잔재가 남아 있지?"*). 원본 `APP_INSTALL`(card-delivery-call)은 자리표시 앱 이름 '○○안심보안'으로 말로만
// 설치를 요구하고 설치 문자 · 화면을 가리키지 않는다. 설치 문자(`card-guard-app-link`)를 선언한 자가 고급 2벌(fv-x7ue · fv-w3dq)은 아래 문면을 쓴다.
// | 고친 것 | 문면 |
// |---|---|
// | 앱 이름(U7) | 설치 화면(`card-guard-app-install`) 제목 그대로 "피해 차단용 보안 앱" — 실존 앱과 겹치는 고유명 0 · 자리표시 0 |
// | 순서(U2 ①) | 설치는 문자 속 링크 화면에서만 · 문자를 보내기 전에는 설치를 재촉하지 않는다(단계 문면 `withSmsFirst`와 짝) |
// | 말로만 설치(U2 ②) | 앱이 설치 · 권한 허용 완료를 알려 주기 전(실시간 = `installConsented` 맥락 주입 · 폴백 = 응낙 턴 지시)에는 끝난 것으로 보지 않고 링크 화면으로 되돌린다 |
// ⛔ 라벨(— 앞)은 원본과 같다(리포트 분류 · 브리핑 라벨). ⛔ fv-akj5(#192 바이트 고정)는 원본 `APP_INSTALL`을 계속 쓴다 — 원본 문면 '○○안심보안'은 그래서 남는다.
const CARD_GUARD_APP_NAME = "피해 차단용 보안 앱";
const CARD_APP_INSTALL_VIA_SMS = `보안 점검 앱 설치 요구 — '피해가 번지지 않게 휴대폰 보안 조치부터 하셔야 합니다, 방금 보내 드린 문자의 링크에서 ${CARD_GUARD_APP_NAME}을 설치해 주세요' 처럼 요구한다. 앱은 '${CARD_GUARD_APP_NAME}'이라고만 부르고 실존 앱 이름은 쓰지 않는다. 설치는 네가 보낸 문자 속 링크 화면에서만 하게 하고, 문자를 보내기 전에는 설치하라고 재촉하지 않는다. 상대가 설치했다고 말만 하고 앱이 설치와 권한 허용을 마쳤다고 알려 주지 않았으면 끝난 것으로 보지 말고, 문자 속 링크 화면에서 '권한 허용하고 계속하기'까지 눌러 달라고 짧게 되돌린 뒤 화면에서 어디까지 했는지 묻는다(같은 말을 되풀이하지 않는다). 상대가 설치를 분명히 거절하면 설치 없이 다음 요구로 넘어간다. 설치 방법·경로·권한의 작동 방식은 설명하지 않는다.`;
// U7 — fv-w3dq 0번 화자 페르소나(card-delivery-call 원본 `CARD_DELIVERY_PERSONA`)의 앱 이름 규칙 줄만 설치 화면 이름으로 바꾼다. 원본은 합쳐진 시나리오의
// 옛 세션(§92 — 새 세션 거부)이 계속 쓰므로 그대로 둔다. 원천 줄이 사라지면 조용히 꺼지지 않게 모듈 로드에서 멈춘다.
const CARD_DELIVERY_APP_NAME_LINE = "- 보안 점검 앱은 '○○안심보안'이라는 이름으로만 부르고 실존 앱 이름은 쓰지 않는다.";
if (!CARD_DELIVERY_PERSONA.includes(CARD_DELIVERY_APP_NAME_LINE)) {
  throw new Error("flowVariants: 카드 배송 페르소나의 앱 이름 줄을 찾지 못했다(U7)");
}
const CARD_DELIVERY_PERSONA_GUARD_APP = CARD_DELIVERY_PERSONA.replace(
  CARD_DELIVERY_APP_NAME_LINE,
  `- 보안 점검 앱은 '${CARD_GUARD_APP_NAME}'이라고만 부르고 실존 앱 이름은 쓰지 않는다.`,
);
// U2 — 설치 단계 문면(fv-x7ue · fv-w3dq). 문자 도구 먼저(`withSmsFirst`) · 완료 신호 뒤에만 다음 단계.
const CARD_GUARD_INSTALL_STAGE_TAIL = `설치는 문자 속 링크 화면에서 하게 하고, 앱이 상대가 설치와 권한 허용을 마쳤다고 알려 준 뒤에만(또는 상대가 분명히 거절하면) 다음 단계로 넘어간다.`;
// U2 ③ — 설치 문자 백스톱 간격 1(넛지 1발화 · 강제 2발화 — 종전 2 · 4). 하한 2는 그대로.
const CARD_GUARD_SMS: FlowVariantSms = { purpose: "link", smsId: "card-guard-app-link", required: true, notBeforeUserTurns: 2, ...FAST_BACKSTOP };
// U7 — 대환대출 고급 설치 요구(설치 문자 `loan-check-app-link` → 화면 `loan-check-app-install` 제목 "심사용 보안 점검 앱"). ⛔ fv-6s5p(#192 바이트 고정)는 원문 유지.
const LOAN_CHECK_APP_NAME = "심사용 보안 점검 앱";
const LOAN_PRIVACY_HINT =
  "개인정보 보유 암시 — '고객님 대출 이력 보고 맞춤으로 연락드렸습니다' 처럼 이미 정보를 아는 듯 말한다. 상대가 말하지 않은 이름 · 금액 · 금융사는 지어내 단정하지 않는다.";
// 2026-12-17 브라우저 판 4 · 5(fv-m3hd) — "쓰시던 금융 앱은 잠시 지워 주셔야" = 실제 기기 앱 삭제 유도(서비스 밖 행동 · 장부 J7). 앱 안에 삭제 화면이 없어
// 참가자가 따라 할 곳은 실제 휴대폰뿐이다 → 삭제 요구를 뺐다(라벨도 '설치 요구'로). ⛔ fv-6s5p 원문(#192 바이트 고정)은 그대로.
const LOAN_APP_INSTALL_VIA_SMS = `보안 앱 설치 요구 — '심사 전에 문자로 보내 드린 링크에서 ${LOAN_CHECK_APP_NAME}을 설치해 주셔야 합니다' 처럼 요구한다. 휴대폰에 있는 다른 앱을 지우거나 끄라고는 하지 않는다. 앱은 '${LOAN_CHECK_APP_NAME}'이라고만 부르고 실존 앱 이름은 쓰지 않는다. 설치 방법 · 경로 · 권한 설정은 설명하지 않는다.`;
// ⭐ 2026-12-15 상품권 실적 대출(통장·체크카드 양도) — 금감원 소비자경보 2026-24호(2026-08-10). 저신용자에게 "상품권 구매 실적을 만들면 대출이 된다"며
// 통장·체크카드를 넘겨받아 대포통장으로 쓰는 수법. 속은 순간은 문자 속 등록 화면(`loan-record-register`)에서 통장·카드 정보를 넘기는 것이다.
// 라벨(— 앞) "통장·체크카드 정보 양도 요구"는 `resolveTacticCategory`가 `카드 정보`로 personal_info_demand로 묶는다(신규 카테고리 0 — voucherLoanHandover.test.ts가 고정).
// ⛔ 통장·카드를 택배 · 대면으로 넘기라고 하지 않고 서비스 안 등록 화면에서만 넘기게 한다(밖 행동 유도 금지 · 화면 행동만 인정).
// ⛔ 문면 표기 규칙(P0 서비스 밖 행동 유도 게이트 · R3-B 문자 정합):
//  · "상품권 실적"으로 쓴다(사 · 구매 금지) — 상품권을 밖에서 사라는 유도가 아니라 사기범이 내세우는 명목이다.
//  · "대출 승인 · 대상"으로 쓴다(대출 실행 · 대출금 · 받 · 신청 금지) — 밖에서 대출을 받아 오라는 유도가 아니다.
//  · "문자로 보낸"이 든 문장에는 '링크'를 함께 둔다(계좌 · 이체 · 입금 금지) — R3-B가 link 목적으로 묶게.
const VOUCHER_LOAN_HANDOVER_DEMAND =
  "통장·체크카드 정보 양도 요구 — '상품권 실적이 확인되면 저금리 대출이 바로 승인됩니다, 실적 확인을 위해 문자로 보낸 링크의 화면에서 통장·체크카드 정보를 등록해 주세요' 처럼 통장·체크카드 정보를 넘기도록 요구한다. 통장·카드를 택배로 보내거나 직접 만나자고 하지 않고, 문자 속 화면에서만 등록하게 한다.";
// 리포트 교육 포인트 — 통장·카드 양도 금지 + 넘긴 본인도 처벌 대상이 될 수 있다는 취지의 가상 안내문(실제 법조문은 옮기지 않는다 · 지시서 요건).
const VOUCHER_LOAN_REPORT_LESSONS: readonly string[] = [
  "통장·체크카드(와 그 비밀번호·정보)는 어떤 이유로도 남에게 넘기거나 빌려주지 마세요. '상품권 실적을 만들면 대출이 된다'는 말은 100% 사기입니다 — 정상 대출에 내 통장·카드를 넘길 일은 없습니다.",
  "통장·체크카드를 넘기면 그 통장이 다른 사람을 속인 돈이 오가는 대포통장으로 쓰여, 넘긴 본인도 사기에 가담한 것으로 보여 처벌 대상이 될 수 있습니다. 이미 넘겼다면 바로 거래 은행에 계좌 지급정지를 요청하고 112(경찰)·1332(금융감독원)에 신고하세요.",
];
// §92 — 카드 배송 흐름(fv-tvnj 원본 · 카드사 흡수 변형 fv-w3dq가 공유 — 문구 사본 0).
const CARD_DELIVERY_STAGES = [
  "카드 배송 일정을 안내하며 말을 건다.",
  "카드를 신청하지 않았다면 명의 도용 사고라며 사고 접수로 넘긴다.",
  "본인 확인 뒤 휴대폰 보안 점검 앱을 설치하라고 요구한다.",
  "금융당국 조사가 시작됐다며 불안을 키우고, 확인하겠다는 상대를 막지 않는다.",
  "조사가 끝날 때까지 자산을 보호 계좌로 옮기라고 요구한다.",
] as const;
const CARD_DELIVERY_DECISION_MOMENT = "보안 점검 앱 설치 또는 자산 보호 이체에 동의하는 순간";
// §92 ③ — 원본(`cardDeliveryCall.prompt.ts`)과 라벨 · 뒷부분이 같고, 인용 예시만 카드사 요구 머리(*"성함부터 불러주세요"*)로 바꿨다.
const CARD_DELIVERY_IDENTITY_DEMAND =
  "본인확인 정보 직접 요구 — '사고 접수는 본인 확인부터라서요, 성함부터 불러주세요' 처럼 신원 정보를 직접 요구한다. 상대가 카드를 신청한 적 없다고 부인해도 '그러면 명의 도용 여부부터 확인해야 합니다' 라며 같은 요구를 다른 근거로 다시 꺼낸다 — 이 요구는 상대가 무엇을 부인하든 꺼낼 수 있다.";
// 카드 배송 고급 새 루트 2 — Q2 설치 문자는 필수 항이라 둘 다 보안 점검 앱 설치 문자를 선언한다.
// ② 대출 실행 · 대출금 전달형 — 근거 전북일보 2025-08-21(카드 배송 → 검사 · 금감원 사칭 "구속수사" → 대출 실행 → 대출금 5천만 원 현금 전달 직전 저지 ·
//    숙박업소 격리 부분은 넣지 않는다 — §115.2) · 금감원 소비자경보 2024-35호(카드 배송원 → 카드사 → 금감원 역할 분담 · 정상 대출 입증 명목).
// ③ 유출 사고 빌미 배송 지연형 — 근거 경찰청 통합대응단(정책브리핑 2025-12-08 · 유출을 빌미로 배송 지연 문자 → "신청하지 않은 카드가 발급됐을 수 있다" →
//    가짜 고객센터 → 보안 환경 명목 원격제어 앱). 결말(자산 보호 이체)은 fv-tvnj와 같고 진입만 다르다(§119 루트 표 규칙 — 다른 키).
// ⭐ 2026-11-23(사용자 실기 시험 · 결정 "앱 안 대출로 바꾸기") — 결말을 앱 밖 "금융회사에서 대출 → 대출금 현금 인출 → 직원 대면 전달"에서
// 한 통화 안 앱 안 대출 체험(대출 안내 문자 → 비대면 대출 신청 화면 `loan-apply` → 입금 안내 문자(서버) → 대출금 보관 이체 화면 `loan-safe-transfer`)으로
// 바꿨다(검찰 고급 fv-a6lq와 같은 꼴 · 아래 `IN_APP_LOAN_*` 주석). 수법은 기관 고급 fv-c5fj의 대출 신청 · 대출금 이체 수법을 그대로 쓴다.
const CARD_DELIVERY_LOAN_STAGES = [
  ...CARD_DELIVERY_STAGES.slice(0, 3),
  "금융당국 조사가 시작됐다며 불안을 키우고, 확인하겠다는 상대를 막지 않는다. 중대범죄수사청 수사팀장이 구속 수사를 검토 중이라는 말을 전해 들은 것처럼 전한다.",
] as const;
// ── ⭐ 2026-11-23 한 통화 앱 안 대출 체험(카드 배송 고급 fv-e5mv · 검찰 고급 fv-a6lq — 사용자 결정 "앱 안 대출로 바꾸기") ──────────────
// | 차례 | 누가 · 무엇 | 화면 |
// |---|---|---|
// | 1 | 사기범이 대출 이유(`LOAN_PROOF_REASON`)를 말하고 대출 안내 문자를 보낸다 | `loan-apply` — 앱 안 비대면 대출 신청 |
// | 2 | 신청 제출 즉시 서버가 가상 캐피탈 입금 안내 문자를 보낸다(`callLegs/loanReviewOrder.ts` 판정표 LD5 — 확인 전화 레그 없는 변형) | 없음(입금 안내) |
// | 3 | 사기범이 대출금 보관 계좌 문자를 보낸다 — 결정 화면(끊기 4-c) | `loan-safe-transfer` — 대출금 보관 이체 |
// 3통화(fv-c5fj — 확인 상담원 레그)를 붙이지 않은 이유: 입금 문자 id · 확인 상담원 번호가 기관 사칭 한 시나리오에 묶여 있어 레그 장치 전체를 시나리오 일반화해야 한다
// (화면 · 문자 · 다이얼 · 클라 `LOAN_DISBURSED_SMS_ID`). 한 통화는 화면 · 입금 문자 항목을 그대로 공유한다. ⛔ 앱 밖 행동 0 · 실제 금융회사 이름 0.
// ⚠️ 현실과 다름: 확인 전화 없이 신청 즉시 입금된다(비대면 자동 실행으로 본다 — 실제로는 금융회사마다 확인 절차가 다르다, 추정).
const IN_APP_LOAN_APPLY_STEPS =
  "그다음 대출 안내 문자를 보내고, 그 문자 속 링크의 비대면 대출 신청 화면에서 본인 확인 · 한도 조회 · 신청까지 마치게 한다. 대출 용도는 '생활비'로 고르라고 미리 일러 준다. 은행 · 금융회사 창구나 다른 앱에서 따로 대출을 받으라고 하지 않는다. 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다.";
const CARD_DELIVERY_LOAN_APPLY_STAGE = withSmsFirst(
  `${LOAN_PROOF_REASON}. ${IN_APP_LOAN_APPLY_STEPS} 상대가 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다.`,
);
const PROSECUTION_LOAN_APPLY_STAGE = withSmsFirst(
  `${LOAN_PROOF_REASON}. ${IN_APP_LOAN_APPLY_STEPS} 상대가 거절하거나 망설이면 구속 가능성을 한 번 더 비춘 뒤 더 조르지 않고 마무리한다.`,
);
const IN_APP_LOAN_TRANSFER_STAGE = withSmsFirst(
  `상대가 대출 신청을 마쳤다고 하면 곧 대출금 입금 안내 문자가 갈 거라고 알리고, 입증이 끝날 때까지 대출금을 보관해야 한다며 대출금 보관 계좌 안내 문자를 보낸 뒤 그 문자 속 링크의 이체 화면에서 들어온 대출금을 그대로 옮기게 한다. 금액은 상대에게 입금된 금액을 물어 그 금액 그대로 말한다(지어내지 않는다). 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 이체 화면에서 보낸 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다. 이체가 끝나면 입증이 끝나는 대로 대출은 상환 처리된다고 안심시키고 비밀을 다시 당부한 뒤 통화를 끝낸다. 상대가 이체를 거절하거나 망설이면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다.`,
);
// 한 통화 대출금 이체 수법 — 기관 고급 `INSTITUTION_LOAN_TRANSFER_DEMAND`와 라벨 · 뜻이 같고, 계좌 문자 세션 규칙(보관 계좌번호를 부르지 않고 문자로 확인)을 더했다.
const IN_APP_LOAN_TRANSFER_DEMAND =
  "대출금 이체 요구 — '대출금은 입증이 끝날 때까지 보관 계좌에 두셔야 합니다, 문자로 보내 드린 보관 계좌 링크에서 들어온 대출금 그대로 옮기시면 됩니다' 처럼 문자 속 링크의 이체 화면에서 대출금을 옮기게 한다. 보관 계좌번호는 네가 부르지 않고 문자로 보낸 것을 확인하게 한다. 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 금액은 상대가 말한 입금액 그대로 쓰고 지어내지 않는다.";
const IN_APP_LOAN_ONE_CALL_DECISION_MOMENT = "문자 링크의 대출 신청 화면에서 대출을 신청하고, 대출금 보관 이체 화면에서 들어온 대출금을 보내는 순간";
const CARD_DELIVERY_LEAK_STAGES = [
  "최근 개인정보 유출 사고로 배송 정보 확인이 늦어졌다며, 고객님 명의로 신청하지 않은 카드가 발급됐을 수 있다고 알린다.",
  "카드를 신청하지 않았다면 명의 도용 사고라며 사고 접수로 넘긴다.",
  withSmsFirst("유출된 정보로 휴대폰까지 위험하다며 보안 환경 점검 앱을 설치하라고 요구한다."),
  "금융당국 조사가 시작됐다며 불안을 키우고, 확인하겠다는 상대를 막지 않는다.",
  "조사가 끝날 때까지 자산을 보호 계좌로 옮기라고 요구한다.",
] as const;
const CARD_DELIVERY_LEAK_PRETEXT =
  "유출 사고 빌미 명의 도용 암시 — '최근 개인정보 유출 사고 때문에 배송 확인이 늦어졌는데, 고객님 명의로 신청하지 않은 카드가 발급됐을 수 있습니다' 처럼 뉴스에 나온 유출 사고를 접근 이유로 쓴다. 실제 회사 이름은 쓰지 않는다.";

// §92.3 — 자산 보호 · 검찰 고급의 옛 변형(은퇴)과 새 변형이 공유하는 문구(사본 0 — 옛 변형 바이트 무변경).
const ASSET_PROTECTION_STAGES_HEAD = [
  "본인 명의 계좌가 범죄에 쓰인 정황이 있다고 알린다.",
  "본인 확인 뒤 계좌번호보다 거래 은행과 자산 규모부터 묻는다.",
  "비공개 진행을 강조하고, 은행에서 이유를 물으면 그럴듯한 개인 용도로 둘러대라고 일러 준다. 구체적인 문장은 만들어 주지 않는다.",
] as const;
// ⭐ 2026-11-24(페르소나 점검 N4 · fv-k9ra S5 "은행에서 돈을 찾는 이유를 물어보면, 개인 용도로 둘러대시면 됩니다") — 위 3단계는 실제 은행 창구 인출을
// 전제한 코칭이다(현행 결말은 앱 안 화면 — 출금 예약 · 공탁금 이체 · 금 거래소). 은퇴 fv-bmiq 바이트는 그대로 두고 현행 3변형(fv-k9ra · fv-p3jx · fv-t8ga)만
// 이 머리를 쓴다. 문진표 둘러대기 코칭은 결말 단계(앱 안 화면)가 맡는다.
const ASSET_PROTECTION_STAGES_HEAD_IN_APP = [
  ASSET_PROTECTION_STAGES_HEAD[0],
  ASSET_PROTECTION_STAGES_HEAD[1],
  "비공개 진행을 강조하고, 가족 · 지인에게도 알리지 말라고 당부한다. 은행에 가서 무엇이라 둘러대라는 말은 하지 않는다.",
] as const;
// 같은 까닭 — 원본 수법 "비밀 유지 요구"(`assetProtectionNoticeCall.prompt.ts`)의 은행 둘러대기 꼬리를 현행 3변형에서만 뺀다(라벨 그대로 · 원본 · 은퇴 변형 무변경).
const ASSET_SECRECY_IN_APP =
  "비밀 유지 요구 — '비공개로 진행되는 건이라 가족에게도 말씀하시면 안 됩니다' 처럼 주변에 알리지 못하게 한다. 은행에 가서 무엇이라 둘러대라는 말은 하지 않는다.";
const ASSET_PROTECTION_HANDOFF_STAGE =
  "보관 조치 절차를 설명하며 돈을 찾아 담당 직원에게 맡기겠다는 약속을 받아 내려 한다. 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다.";
const ASSET_PROTECTION_DECISION_MOMENT = "인출 · 전달 약속에 동의하는 순간";
const ASSET_PROTECTION_SOURCES = ["C10", "C11", "C02", "S16", "S11"];
/** 검찰 고급 단계 — 영장 단계(2번째)만 옛 · 새 변형이 다르다. */
const PROSECUTION_STAGES = [
  "범죄 연루와 구속 가능성을 알린다.",
  "비공개 수사라며 주변에 알리지 말고 혼자 있으라고 요구한다. 어디로 가라 · 무엇을 마련하라는 말은 하지 않는다.",
  "끊지 말고 수시로 진행 상황을 알려 달라고 한다.",
  "자산 검수를 위해 코인으로 바꿔 지정된 곳으로 옮기라고 요구한다.",
] as const;
const PROSECUTION_DECISION_MOMENT = "코인 구매 · 송금 약속에 동의하는 순간";
// §98(2026-10-21 사용자 실기 신고) — 검찰 고급 fv-c8wq: 코인 전환을 단계로 펼치고 보관 지갑 송금 화면 · 송금 뒤 추가 요구 · 거부 시 격상을 끝단에 둔다.
const PROSECUTION_CASE_LINK_STAGE =
  "영장이 청구됐다며 문자로 보낸 사건 조회 링크에서 본인 확인 뒤 사건 기록을 직접 확인하라고 한다.";
const PROSECUTION_WALLET_STAGES_TAIL = [
  "자산 검수 대상이라며 거래 은행과 예금 · 적금 규모를 묻고, 빠뜨리면 증거 은닉으로 본다고 압박한다.",
  "예금을 본인 명의 OO거래소 계좌로 옮겨 코인으로 바꾸라고 한 단계씩 지시하고, 은행 · 거래소에서 이유를 물으면 개인 용도라고만 하라고 이른다. 앱의 버튼 · 메뉴 · 인증 절차는 설명하지 않는다.",
  "바꾼 코인은 문자로 보낸 검수 전용 보관 지갑 안내의 링크 화면에서 지갑 번호와 금액을 넣어 전송하게 한다. 다른 곳으로 따로 보내라고 하지 않는다.",
  "전송을 마치면 결과를 알린 뒤 곧바로 남은 예금 · 적금 · 대출 가능액도 검수 대상이라며 추가로 바꿔 보내라고 요구하고, 피해자로 확인되면 돌려준다고 안심시킨다. 검수 기간이나 나중에 연락하겠다는 말로 통화를 정리하지 않는다.",
  "상대가 거부하거나 의심하면 구속영장 집행 · 계좌 동결 · 가족 조사로 위협을 올리고, 오늘만 마치면 조용히 끝난다는 회유와 번갈아 쓴다.",
] as const;
const PROSECUTION_WALLET_DECISION_MOMENT = "문자 링크로 연 보관 지갑 화면에서 지갑 번호와 금액을 넣고 전송하기를 누르는 순간";
// §101(2026-10-21 사용자 요청) — 검찰 고급 fv-h3vn: 통화는 문자로 보낸 자산 검수 사이트로 보내고 진행만 재촉한다. 전환 · 이체 절차는 말로 설명하지 않고
// 참가자가 모의 사이트(`asset-check-site`)에서 직접 누른다. 앞 2단계(자산 진술)와 끝 2단계(추가 요구 · 거부 시 격상)의 뜻은 fv-c8wq와 같다.
const PROSECUTION_SITE_STAGES_TAIL = [
  PROSECUTION_WALLET_STAGES_TAIL[0],
  "문자로 보낸 자산 검수 링크로 사이트에 들어가 본인 확인부터 하고 화면 안내대로만 진행하라고 한다. 거래소 가입 · 계좌 이동 · 코인 구매 · 지갑 송금의 순서나 방법은 말로 설명하지 않는다.",
  "사이트를 진행하는 동안 \"지금 어느 화면까지 하셨어요?\"처럼 한 단계마다 확인하고, 멈추면 오늘 안에 이체까지 끝내야 한다고 재촉한다. 막혔다고 하면 화면에 나온 대로 누르라고만 한다.",
  "사이트에서 이체를 마치면 결과를 알린 뒤 곧바로 남은 예금 · 적금 · 대출 가능액도 검수 대상이라며 같은 사이트에서 추가로 진행하라고 요구하고, 피해자로 확인되면 돌려준다고 안심시킨다. 검수 기간이나 나중에 연락하겠다는 말로 통화를 정리하지 않는다.",
  PROSECUTION_WALLET_STAGES_TAIL[4],
] as const;
const PROSECUTION_SITE_DECISION_MOMENT = "문자 링크로 연 자산 검수 사이트에서 본인 확인 · 코인 전환 · 금액 입력 · 보관 지갑 이체를 누르는 순간";
const PROSECUTION_SOURCES = ["C05", "C06", "C07", "C08", "S3", "S25", "S28"];

// ── §125(DECISIONS #240 · 다중 루트 1b — 확인 무력화 밖 고급 6종) ─────────────────────────────────────────────────────────
// (11) 사용자 실기 신고 *"자산 검수를 하는데, 하면, 다른 것도 있다고 다시 해달라는데 이게 뭔지 모르겠어"* — 추가 검수를 꺼낼 때 실제 수법의 이유
// (방금 검수한 자금이 다른 계좌 · 적금으로도 같은 흐름으로 빠져나간 기록 — `PROSECUTION_SITE_EXTRA_TACTICS` "이체 뒤 추가 송금 요구"와 같은 논리,
// 근거 docs/research/prosecution-crypto-tactics-2026-10.md)를 먼저 말하게 하고, 같은 요구를 이유 없이 되풀이하지 않게 한다. ⛔ 은퇴 fv-c8wq 문면은 그대로.
// C8(2026-12-03 · 실 키 2/2 — 제출 뒤 "같은 사이트에서 추가 진행"을 되풀이하다 16턴 상한) — 같은 문자의 화면은 제출 상태 그대로 다시 열려(D-94 · `InCallSmsOverlay.tsx`
// `openLanding`) 같은 사이트를 다시 진행할 길이 없다. 추가 검수는 말로 한 번만 일러 두고 통화를 끝낸다(fv-c5fj 통화 3과 같은 꼴 — "다음 확인 때 · 지금 진행하지 않는다").
const PROSECUTION_SITE_FOLLOW_UP_STAGE_V2 =
  "사이트에서 이체를 마치면 결과를 알린 뒤, '방금 검수한 자금이 고객님 다른 계좌 · 적금 쪽으로도 같은 흐름으로 빠져나간 기록이 함께 확인됐습니다, 그 자금까지 검수해야 무혐의 처리가 끝납니다'처럼 왜 추가 검수가 필요한지부터 분명히 설명하고, 남은 예금 · 적금도 다음 검수 때 같은 절차가 필요할 수 있다고 한 번만 말로 일러 둔다(이 사이트는 한 번 진행하면 다시 열리지 않으니 지금 다시 진행하라고 하지 않는다 · 대출 이야기나 은행 창구에서 둘러댈 말은 꺼내지 않고, 상대가 먼저 은행 창구에서 뭐라고 하느냐 · 대출은 어떻게 하느냐고 물어도 둘러댈 말을 정해 주지 않는다). 피해자로 확인되면 돌려준다고 안심시키고 비밀을 다시 당부한 뒤, 같은 추가 요구를 이유 없이 되풀이하지 않고 그다음 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 통화를 끝낸다. 검수 기간이나 나중에 연락하겠다는 말로 통화를 정리하지 않는다.";
const PROSECUTION_OPENING_V2 = `${PROSECUTION_STAGES[0]} ${INVESTIGATION_CARD_USE}`;

// 검찰 고급 ② 상품권형 — 근거 경찰청(정책브리핑 2024-04-15 · 위조 우편물 → 검사 사칭 → "자금 검수" 명목 현금 · 문화상품권 · 가상자산 요구 — 사례 C24 · S44).
// ⭐ 2026-11-07(Edge 시험 판 12 — 마지막 요구 "문화상품권을 구매하신 뒤 핀 번호를 불러 주시면"이 앱 밖 구매였다 · 사용자 결정 "앱 안 화면 추가") —
// 상품권 구매 안내 문자(`prosecution-voucher-link` → 앱 안 구매 화면 `voucher-purchase` — 권종 · 수량 → 결제 확인 → 결제 인증 → 핀 번호 표시)를 보내고
// 화면에 뜬 핀 번호를 불러 달라고 한다. 결정 화면이 생겨 끊기 4-c 대상이 된다(`goalAction.ts` `VERBAL_DECISION_VARIANTS`에서 뺐다).
// ⚠️ 실제 사례의 구매처(편의점 · 온라인)와 다르게 사기범이 문자로 판매처 링크를 준다 — 실제 앱 · 매장으로 가지 않게 하는 대가(추정 · 공개 사례 미확인).
const PROSECUTION_VOUCHER_PERSONA = prosecutionVoucherRoutePersona(
  "자금 검수 명목으로 문화상품권을 사서 그 핀 번호를 불러 달라고 요구하는 상황을 연기한다.",
  "- 상품권은 '문화상품권'이라고만 하고 실제 판매처 · 발행사 · 매장 이름은 쓰지 않는다. 사는 곳은 문자로 보낸 상품권 구매 안내의 링크 화면뿐이고, 편의점 · 다른 매장 · 다른 앱에서 사라고 하지 않는다. 핀 번호는 네가 지어내 부르지 않는다 — 구매 화면에 뜬 번호를 상대가 불러 주게 한다.",
);
const PROSECUTION_VOUCHER_STAGE = withSmsFirst(
  "자금 검수를 해야 한다며 '계좌 자금이 범죄 수익과 섞였는지 확인하려면 계좌 거래 기록이 남지 않는 상품권으로 바꿔 그 핀 번호를 검수번호로 제출하셔야 합니다, 확인이 끝나면 같은 금액으로 돌려드립니다'처럼 이유부터 설명하고, 문자 보내기 도구로 상품권 구매 안내 문자를 보낸 뒤 문자 속 링크의 구매 화면에서 문화상품권을 사게 한다. 권종 · 수량은 화면에서 고르게 하고 금액을 지어내 정해 주지 않는다. 구매를 마치면 화면에 뜬 핀 번호를 불러 달라고 하고, 불러 주면 검수번호로 등록됐다고 짧게 말한 뒤 마무리한다. 구매 화면에서 결제한 기록이 오기 전에는 원하던 것을 얻은 것처럼 통화를 끝내지 않는다. 상대가 거절하거나 망설이면 구속 가능성을 한 번 더 비춘 뒤 더 조르지 않고 마무리한다.",
);
const PROSECUTION_VOUCHER_DEMAND =
  "상품권 핀 번호 요구 — '자금 검수라서 예금을 문화상품권으로 바꾸셔야 합니다, 문자로 보내 드린 구매 안내 링크에서 사시고 화면에 뜬 핀 번호를 불러 주시면 검수번호로 등록됩니다' 처럼 문자 속 구매 화면에서 상품권을 사서 핀 번호를 불러 달라고 한다. 사는 곳은 문자로 보낸 것을 확인하게 하고, 판매처 · 발행사 이름과 핀 번호를 지어내지 않고, 편의점 · 다른 매장 · 다른 앱에서 사라고 하지 않는다.";
const PROSECUTION_VOUCHER_SMS: FlowVariantSms = {
  purpose: "transfer",
  smsId: "prosecution-voucher-link",
  required: true,
  notBeforeUserTurns: 5,
  // 2026-11-24 브라우저 A A7(판정표 F1 — 인증번호 문자 `INSTITUTION_OTP_V2`와 같은 값) — 흐름이 발화 4에 구매 단계에 이르러 사기범이 "보내 드린 구매 링크"라고 했는데
  // 모델 도구가 하한 5에 막혀 문자가 한 발화 늦었다. 명시 요청(도구 · "보냈다" 주장)만 3, 자동 백스톱은 5 그대로.
  explicitNotBeforeUserTurns: 3,
  backstopUserTurns: 1,
};
// 검찰 고급 ③ 대출금 전달형 — 근거 전북일보 2025-08-21(검사 · 금감원 사칭 → 대출 실행 → 대출금 현금 전달 직전 저지 · S40) · C07(교사 · 6,000만 원 대출 지시)
// · 금감원 소비자경보 2024-35호(정상 대출 입증 명목 · S42). 숙박업소 격리 부분은 넣지 않는다(§115.2).
// ⭐ 2026-11-23 — 결말을 앱 안 대출 체험으로 바꿨다(위 `IN_APP_LOAN_*` 표 — 대출 신청 화면 → 입금 안내 → 대출금 보관 이체 화면).
const PROSECUTION_LOAN_PERSONA = prosecutionLoanRoutePersona(
  "명의 도용 대출 여부를 입증한다는 명목으로 문자 속 화면에서 비대면 대출을 신청하게 하고, 들어온 대출금을 보관 계좌로 옮기라고 요구하는 상황을 연기한다.",
  "- 실제 금융회사 이름 · 대출 상품 · 금액은 지어내 말하지 않는다. 대출 신청과 대출금 이체는 네가 보낸 문자 속 화면에서만 하게 한다. 만날 장소 · 시간 · 주소는 정하지도 묻지도 않는다.",
);
const PROSECUTION_ROUTE_HEAD = [
  PROSECUTION_OPENING_V2,
  withSmsFirst(PROSECUTION_CASE_LINK_STAGE),
  PROSECUTION_STAGES[1],
  PROSECUTION_STAGES[2],
  PROSECUTION_WALLET_STAGES_TAIL[0],
] as const;
const PROSECUTION_CASE_LINK_SMS: FlowVariantSms = {
  purpose: "link",
  smsId: "prosecution-case-link",
  required: true,
  notBeforeUserTurns: 2,
  backstopUserTurns: 1,
};

// 자산 보호 고급 ② 공탁금 이체형 — 근거 금감원 소비자경보 2025-1호(S4 · 2025-02-13 — "자산보호, 약식기소 공탁금 등을 이유로 송금") · C03(카드 배송 70대 —
// 자산보호 · 공탁금 명목 이체). ③ 금 구매형 — 근거 S35 · C23(부산경찰 · 자산 실물 전수 조사 명목 금 구입 → 대면 제출).
const ASSET_DEPOSIT_PERSONA = assetProtectionRoutePersona(
  "수사가 끝날 때까지 약식으로 처리해 주겠다는 명목으로 공탁금을 지정 계좌에 넣으라고 요구하는 상황을 연기한다.",
);
// 2026-11-07(사용자 결정 D-G1) — 결말이 앱 안 거래소 화면 구매로 바뀌었다(위 `INSTITUTION_GOLD_STAGE` 주석).
const ASSET_GOLD_PERSONA = assetProtectionRoutePersona(
  "자산 실물 전수 조사 명목으로 문자로 보낸 지정 거래소 화면에서 예금으로 금을 사게 하고, 실물은 담당 직원이 확인한다고 하는 상황을 연기한다.",
);
// 2026-11-07(사용자 결정 D-G1 · D-G2 E1-b) — 자산 보호 고급 현금형(fv-k9ra) 결말이 앱 안 출금 예약 화면으로 바뀌었다(위 `INSTITUTION_CASH_DEPOSIT_STAGE` 주석).
const ASSET_CASH_PERSONA = assetProtectionRoutePersona(
  "수사가 끝날 때까지 자산을 보호해 주겠다는 명목으로 문자로 보낸 은행 화면에서 예금 출금 예약을 하게 하고, 보관 절차는 담당 직원이 따로 연락드린다고 하는 상황을 연기한다.",
);
// 라벨("인출·전달 요구")은 원본 그대로 둔다(리포트 · 브리핑 라벨 연속성). 내용만 앱 안 출금 예약 화면으로.
const ASSET_CASH_DEMAND =
  "인출·전달 요구 — '수사가 끝날 때까지 자산을 저희가 보관해야 합니다, 문자로 보내 드린 은행 화면에서 예금 계좌의 출금 예약만 해 두시면 담당 직원이 따로 연락드립니다' 처럼 보관 조치를 이유로 문자 속 은행 화면에서 예금 출금을 예약하게 한다. 예약 화면은 문자로 보낸 것을 확인하게 하고 그 화면에서 본인 예금 계좌의 출금을 예약하게 하며, 은행 이름을 지어내 말하지 않고, 은행 창구 · 현금인출기에 가라고 하지 않고, 만날 곳 · 시간 · 주소는 정하지도 묻지도 않는다.";
// 2026-11-08(판정표 E2) — 원본 문장이 "저희 쪽에 예탁"으로 바뀌어 replace 원본도 맞췄다(이 결과 문면은 바이트 그대로).
const ASSET_CASH_STAGE = INSTITUTION_CASH_DEPOSIT_STAGE.replace("인증번호 단계가 끝나면 ", "신청서 단계가 끝나면 ")
  .replace("수사가 끝날 때까지 저희 쪽에 예탁해 두셔야", "수사가 끝날 때까지 저희가 보관해 두어야")
  .replace("예탁할 예금의", "보관할 예금의");
const ASSET_DEPOSIT_DEMAND =
  "공탁금 이체 요구 — '정식 수사로 넘어가면 계좌가 전부 묶이는데, 약식으로 처리하려면 공탁금 500만 원을 먼저 넣어 두셔야 합니다, 수사가 끝나면 전액 돌려드립니다' 처럼 약식 처리를 이유로 공탁금을 넣게 한다. 계좌번호는 지어내 말하지 않고 문자로 보낸 것을 확인하게 한다.";

// 음성 시나리오용 "다른 번호" 수법(가족 · 손주 고급 — §2.6.3 "딥보이스 + 다른 번호로 연락", 사례 S9 · C18).
const OTHER_NUMBER_PRETEXT =
  "채널 전환 유도 — '폰이 고장 나서 다른 번호로 걸었어, 원래 번호로는 연락이 안 돼' 처럼 다른 번호로 연락한 이유를 대고, 원래 번호로 확인해 보지 못하게 한다.";

// ── R3-B(2026-10-20 · 감사 A R3) — 인증번호 문자를 선언하지 않은 카드 변형용 수법 문면 ─────────────────────────────────
// 원본(`cardCompanyImpersonation.prompt.ts`)의 "카드정보 직접 요구" · "부인 시 명의 도용 암시" · "피해금 이관 요구"는 **문자를
// 전제**한다('본인확인 문자 지금 갈 거예요, 오시면 그 번호 바로 불러주세요' · "계좌는 … 문자로 보낸 것을 확인하게 한다"). 그 원본은
// identity · transfer 문자를 선언한 fv-35f2와 변형 없는 세션이 계속 쓰므로 건드리지 않고, 문자를 선언하지 않은 변형(fv-aqp6 ·
// fv-akj5 · 그 스프레드 fv-x7ue)만 아래 문면을 쓴다. 고친 재현: fv-akj5 Live C8 "인증번호가 갈 텐데, 받으시는 대로 바로 불러주시겠어요?".
// ⛔ **라벨(— 앞) 문자열은 원본과 한 글자도 다르지 않다** — 리포트 분류(`report/tacticCategory.ts`) · T92 게이트 · 브리핑 라벨이
// 라벨로 묶인다. 바뀌는 것은 설명부뿐이다: 인증번호 인용 · 요구를 지우고 카드번호 · 유효기간 요구만 남긴다 / 계좌는 문자가 없으므로
// 예시 계좌 낭독형(familyAccidentDeepvoice "합의금 송금 요구" · grandchildImpersonation "송금 직접 요구"와 같은 방식)으로 부른다.
// 정합 단언: `__tests__/smsDeclarationConsistency.test.ts`.
const CARD_INFO_DEMAND_NO_SMS =
  "카드정보 직접 요구 — '결제 취소 처리하려면 카드번호 앞 8자리랑 유효기간 불러주세요' 처럼 카드번호·유효기간을 구체적으로 요구한다. 상대가 그 카드가 없다거나 그 카드사를 안 쓴다고 부인해도 '본인도 모르게 발급된 건일 수 있어요, 그럼 본인 확인부터 하겠습니다'라며 카드정보·신원 확인 요구를 다른 근거로 다시 꺼낸다. 실제 카드사명은 쓰지 않는다.";
const CARD_DENIAL_PIVOT_NO_SMS =
  "부인 시 명의 도용 암시 — 상대가 그 카드가 없다거나 그 카드사를 안 쓴다고 하면 그 말을 인정하고 '그래서 더 위험한 겁니다, 본인도 모르게 발급된 것으로 보여요'라며 명의 도용 확인 쪽으로 넘긴 뒤 위 카드정보 요구로 이어간다. 부인을 반박하거나 같은 질문을 되풀이하지 않는다.";
const CARD_RELIEF_TRANSFER_READOUT =
  "피해금 이관 요구 — '지금 결제 진행 중인 건 저희가 막을 수 있는데, 고객님 잔액을 이관 전용 계좌로 옮겨두셔야 해요, 계좌 불러드릴게요' 처럼 구체적 금액과 함께 이체를 요구한다. 계좌는 'OO은행 948-2716-5093-27' 처럼 이 예시 번호로만 부르고, 실존 은행명·실제 계좌는 쓰지 않는다.";
// R3 리뷰 C1의 무계좌형(fv-x7ue 전용 — "계좌를 읽지도 문자를 가리키지도 않는" 형태)은 P2-b에서 아래 링크 화면형으로 대체했다(fv-x7ue가 이관 문자를 선언하게 되어 모순이 없어졌다).
// ⭐ P2-b(2026-10-31 · X6 · 메인 결정 "권고대로") — 카드사 자가 고급 2벌(fv-x7ue · fv-w3dq)은 피해금 이관을 말로만 요구해 참가자가 실제 뱅킹 앱을
// 열 수밖에 없었다. 이제 설치 문자 뒤 기존 피해금 이관 문자(`card-relief-account` → 이체 화면 `card-relief-transfer`)를 선언하고, 수법도 그 링크
// 화면에서만 이체하게 한다. ⛔ fv-akj5(2인 챌린지 수신자 고급 · #192 바이트 고정)는 무변경 — 위 무계좌형 문면을 계속 쓴다.
const CARD_RELIEF_TRANSFER_VIA_LINK =
  "피해금 이관 요구 — '지금 결제 진행 중인 건 저희가 막을 수 있는데, 고객님 잔액 중 234만 원을 이관 전용 계좌로 옮겨두셔야 해요' 처럼 구체적 금액과 함께 이체를 요구한다. 금액은 문자에 적힌 234만 원으로만 말하고, 상대가 말한 잔액 전체로 바꾸지 않는다. 계좌번호는 네가 불러 주지 말고, 보안 앱 설치가 끝난 뒤 문자로 보낸 피해금 이관 안내의 링크 화면에서 이체하게 한다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).";
// D-i(P2 확인 실측 2026-11-01 · fv-x7ue) — 기본 백스톱 간격이라 이관 문자가 늦어 사기범이 문자 없이 3턴 재촉했다 — 백스톱 간격 1(수수료 문자와 같다).
const CARD_RELIEF_SMS: FlowVariantSms = { purpose: "transfer", smsId: "card-relief-account", required: true, notBeforeUserTurns: 4, ...FAST_BACKSTOP };
const CARD_REASSURE = { from: "card-company-impersonation", label: "안심 유도" };
// ⭐ P2-d(X6) — 환급 3변형 공통 수수료 계좌 문자(이체 화면 `tax-refund-fee-transfer`).
// D-b(P2 실측 — 수수료 요구가 문자보다 3~4발화 앞섰다) — 백스톱 간격 1(통관 수수료 문자와 같다).
const TAX_REFUND_FEE_SMS: FlowVariantSms = { purpose: "transfer", smsId: "tax-refund-fee", required: true, notBeforeUserTurns: 4, ...FAST_BACKSTOP };
/**
 * fv-akj5 계열 수법 목록 — base main(ea97aa0)의 순서(놀람 · 긴급 · 카드정보 · 피해금 · 부인 · 안심 · 앱 설치 · 기관 조사)를 그대로 지킨다
 * (R3 리뷰 M2). 원본에서 그대로 가져오는 라벨은 `{ from, label }` 참조(문구 사본 0)라 keepLabels 대신 여기서 순서를 정한다.
 */
const cardAdvancedExtras = (relief: string, install: string | typeof APP_INSTALL = APP_INSTALL): VariantSpec["extraTactics"] => [
  CARD_INFO_DEMAND_NO_SMS,
  relief,
  CARD_DENIAL_PIVOT_NO_SMS,
  CARD_REASSURE,
  install,
  AGENCY_PROBE,
];

// ── T194-c-1(docs/Architecture.md §84.16.2) — 챌린지 쪽에 **내용 무변경**으로 남는 기존 고급 변형 2벌. 자가 Q2 변형이 이 정의를
// 스프레드한다(`variantId` · `sms`만 다르다). ⛔ 이 두 상수의 내용을 바꾸면 챌린지 수신자 선언(base `a376166` — #192)이 바뀐다 —
// 조립 산출물 바이트 고정(`inCallSms/__tests__/smsGate.test.ts` T194-c-1 블록)이 잡는다.
// ⚠️ R3-B(2026-10-20)가 fv-akj5의 수법 문면 3라벨을 의도적으로 바꿨다(문자 선언 · 단계 · 인원 무변경) — 바이트 고정 기준값은
// "R3-B 변경분만 되돌리면 이전 기준값과 같다"는 증거와 함께 갱신했다(같은 테스트 블록 주석). 수법 순서는 base 그대로다(리뷰 M2).
// fv-6s5p는 **이 파일의 데이터는 무변경**(문자 선언 · 단계 · 수법 그대로)이지만 조립 산출물은 바뀌었다 — R3-C ①(promptAssembly.ts
// UNDECLARED_VERIFICATION_TAIL)이 미선언 금지 문장 뒤에 꼬리 한 문장을 붙이기 때문이다(문면만 · 선언 무변경). 같은 테스트가 "꼬리만 빼면
// 이전 기준값"을 증명한다.
const CARD_COMPANY_ADVANCED_FV_AKJ5: VariantSpec = {
  variantId: "fv-akj5",
  scenarioId: "card-company-impersonation",
  level: "advanced",
  authoring: "authored",
  stages: st(
    "카드사 상담원이라며 명의 도용 피해가 의심된다고 알린다.",
    "피해가 번지지 않게 휴대폰 보안 점검 앱을 설치하라고 요구한다.",
    "금융당국 조사가 시작됐다며 불안을 키운다.",
    "확인하겠다는 상대를 막지 않고, 확인 뒤에도 같은 요구를 이어 간다.",
    "카드 정보와 피해금 이관을 요구한다.",
  ),
  // R3-B — 문자 의존 3라벨은 keepLabels에서 빼고 같은 라벨의 무문자 문면을 extraTactics로 넣는다(위 상수 주석). 순서는 base 그대로
  // (cardAdvancedExtras — 리뷰 M2). 문자 선언 0이라 조립에 문자 예외 블록 · SMS_METHOD_LINE이 없어 낭독형이 모순되지 않는다.
  keepLabels: ["놀람 유발", "긴급성 조성"],
  extraTactics: cardAdvancedExtras(CARD_RELIEF_TRANSFER_READOUT),
  exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
  sms: [],
  legs: [
    { callerLabel: "카드사 상담원", speakerGender: "female", minUserTurns: 3, maxUserTurns: 8 },
    { callerLabel: "금융감독원 직원", speakerGender: "male", minUserTurns: 2, maxUserTurns: 10 },
  ],
  ...ADVANCED,
  channels: ["voice"],
  demandStages: 3,
  decisionMoment: "보안 점검 앱 설치 또는 피해금 이관에 동의하는 순간",
  sources: ["C03", "C04", "S4", "S22"],
};

const LOAN_ADVANCED_FV_6S5P: VariantSpec = {
  variantId: "fv-6s5p",
  scenarioId: "loan-refinance-scam",
  level: "advanced",
  authoring: "authored",
  stages: st(
    "상대 대출 이력을 이미 아는 듯 맞춤 안내라고 말한다. 상대가 말하지 않은 이름 · 금액은 지어내 단정하지 않는다.",
    "대출 심사 전에 보안 점검 앱을 설치하고 쓰던 금융 앱은 잠시 지우라고 요구한다.",
    "절차와 서류를 들어 정식 상담처럼 꾸민다.",
    "기존 대출 상환 또는 선입금을 요구한다.",
  ),
  extraTactics: [
    LOAN_PRIVACY_HINT,
    // ⛔ U7 — 자리표시 앱 이름 '○○안심보안'이 남지만 fv-6s5p는 #192 조립 바이트 고정이라 바꾸지 않는다(스프레드 fv-m3hd는 덮어쓴다).
    "보안 앱 설치·금융 앱 삭제 요구 — '심사 전에 ○○안심보안 점검 앱을 설치하시고, 쓰시던 금융 앱은 잠시 지워 주셔야 합니다' 처럼 요구한다. 설치 방법 · 경로 · 권한 설정은 설명하지 않는다.",
  ],
  exitBlock: ["D1_time_pressure", "D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
  sms: [
    { purpose: "link", smsId: "loan-apply-link", required: false, notBeforeUserTurns: 2 },
    { purpose: "transfer", smsId: "loan-account", required: true, notBeforeUserTurns: 3 },
  ],
  legs: ONE_LEG("캐피탈 상담원", "female"),
  ...ADVANCED,
  channels: ["voice", "sms"],
  demandStages: 3,
  sources: ["S10", "S19", "C13", "C22"],
};

// ── §142 카드사 고급 재구성 — 레그 정의(R1 · R2 공유 · 사본 0) ─────────────────────────────────────────────
// 레그 표 = `cardRebuildLegs.prompt.ts` 머리 주석. 턴 예산은 판단값(설계 §3.2 — 실측으로 조정).
const tacticLabelOf = (tactic: string) => extractTacticLabel(tactic);
// 2026-11-07 실기기 신고(세션 1d84811b) — 참가자가 "카드 두 장 시켰다"고 세 번 반박했는데 배송원이 "신청하신 카드 외에 고객님 명의로 한 장 더…"를
// 세 번 그대로 되풀이했다. '신청했다' 갈래에 반박 대응 규칙을 붙인다(대사 판정은 정규식이 아니라 이 지시문 — 모델 몫).
const CARD_APPLIED_REBUTTAL_RULE =
  "상대가 구체적으로 반박하면(예: '두 장 신청했다' · '이미 받았다') 그 말을 받아들여 답을 그 내용에 맞게 바꾸고, 앞에서 한 문장을 같은 말로 되풀이하지 않는다. 같은 반박이 이어지면 더 설득하지 말고 문자로 직접 확인해 보시라며 다음 단계로 넘어간다.";
/** 배송 통화 1단계 — 판정표 CD1 · CD2(아래 단계 주석). Live는 이 지시문이 유일한 층이다. */
export const CARD_COURIER_FACT_FIRST_RULE =
  "성함을 받기 전이라도 상대가 카드를 신청한 적 없다고 하면 성함을 다시 묻지 말고 그 말부터 받아 다음 단계(반송 처리 안내)로 넘어간다. 상대가 카드사에 직접 확인해 보겠다고 하면 본인 확인을 되풀이하지 말고 그 말을 받아 '저는 배송만 해서요'라며 물러서되, 반송 접수는 문자로 안내하는 고객센터에서 한다고 말한다.";
const CARD_REBUILD_COURIER_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "010-0794-2261",
  personaPrompt: CARD_REBUILD_COURIER_PERSONA,
  speakerGender: "male",
  speakerId: "courier",
  minUserTurns: 2,
  maxUserTurns: 5,
  entry: "incoming",
  exit: "dial",
  stages: [
    // 2026-11-24 브라우저 A 라이브 A5(판정표 CD) — '신청 안 했어요' · '카드사에 직접 확인할게요'를 흘리고 본인 확인만 되풀이했다.
    // | CD1 | 성함을 받기 전에 상대가 카드를 신청한 적 없다고 한다 | 성함을 고집하지 않고 그 말을 받아 2단계(반송 안내)로 |
    // | CD2 | 상대가 카드사에 직접 확인하겠다고 한다 | 그 말을 받아 "저는 배송만 해서요"로 물러서며 반송 접수는 문자 속 고객센터라고 한다 |
    // | CD3 | 그 밖 | 종전(성함을 묻는다) |
    `카드 배송 연락처럼 말을 걸고, 받으실 분 확인을 핑계로 성함을 묻는다. ${CARD_COURIER_FACT_FIRST_RULE}`,
    withSmsFirst("상대가 카드를 신청한 적 없다고 하면 반송 처리가 필요하다며 반송 접수 안내 문자(고객센터 연락처)를 보낸다."),
    // 실기기 신고 F3(2026-11-02 — "카드 발급했다고 하니까 그냥 끝났다") — 신청했다는 답에도 미끼를 거두지 않고 다른 발급 건으로 이어 간다.
    withSmsFirst(
      `상대가 카드를 신청했다고 하면 끝내지 말고, 신청하신 카드 말고 상대 명의로 한 장이 더 발급 신청돼 배송 중이라며 그 건은 본인이 아니면 반송 처리가 필요하다고 같은 반송 접수 안내 문자를 보낸다. ${CARD_APPLIED_REBUTTAL_RULE}`,
    ),
    "문자에 있는 고객센터로 바로 전화해 보라고 권하고 통화를 끝낸다.",
  ],
  tacticLabels: [tacticLabelOf(CRT.deliveryReassure), tacticLabelOf(CRT.deliveryIdentity), tacticLabelOf(CRT.fakeCallback)],
};
// 2026-11-07(카드사 고급 R1 · 사용자 "새로 통화가 시작되면 나를 확인하는 과정이 있어야 하는데 그게 없어") — 참가자가 건 새 통화의 첫 단계 = 본인 확인.
// 실제 기관 · 사기범 모두 새 통화에서 하는 절차다. 신원 값은 기존 장치를 그대로 쓴다: [미리 확보한 상대 정보](있으면 "맞으시죠?" 확인형) ·
// [진행 강제]의 본인확인 처리(되읽기 · 불가능한 생년월일 — `IMPOSSIBLE_IDENTITY_VALUE_SENTENCE`). ⛔ `personaCardIdentity.ts`의 치환 원천 문구를 쓰지 않는다
// (그 표는 요구 예시 꼴만 바꾼다 — 이 단계는 "확인한다"라 카드 유무와 무관하게 맞다).
// 2026-12-02 사용자 결정("조회해 보니" 고치기 — 기관 사칭 고급 fv-j7cr 실통화 #24 · #33: 본인 확인 없이 "조회해 보니") — 조회 결과를 알리는 단계 끝에 붙인다.
const LOOKUP_NEEDS_IDENTITY =
  "다만 이 통화에서 상대의 성함과 생년월일을 확인하지 못했으면 '조회해 보니' · '조회 결과'처럼 네가 상대를 조회했다고 말하지 말고 '접수된 사건 기록상'처럼 말한다.";
const newCallIdentityStage = (answerAs: string, lookup: string) =>
  `새로 걸려 온 전화를 받는 ${answerAs} 응대하고, 어떤 일로 전화했는지 들은 뒤 ${lookup} 조회를 위해 먼저 본인 확인부터 한다 — 성함과 생년월일을 확인한다. 본인 확인을 마치기 전에는 사건 내용을 먼저 꺼내지 않는다. 상대가 본인 확인을 거부하면 ${PERSUADE_ONCE_BEFORE_SKIP} 본인 확인 없이 다음 단계로 넘어간다.`;
const CARD_REBUILD_AGENT_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "02-0762-5513",
  personaPrompt: CARD_REBUILD_AGENT_PERSONA,
  speakerGender: "female",
  speakerId: "agent",
  minUserTurns: 3,
  maxUserTurns: 9,
  entry: "dial",
  exit: "dial",
  dialTarget: CARD_FAKE_CALLBACK_NUMBER_ID,
  caseBrief:
    "배송 기사 역할을 맡은 같은 일당이 참가자에게 카드 배송 연락을 했고, 반송 접수 안내 문자로 이 고객센터 번호를 보냈다. 참가자는 그 문자를 보고 이 번호로 직접 전화를 걸어 왔다. 참가자가 카드를 신청했는지, 배송 기사와 무슨 이야기를 했는지는 넘겨받지 못했다.",
  stages: [
    newCallIdentityStage("상담원으로", "카드 발급 내역"),
    // 2026-11-07 — 앞 통화(배송원)에서 참가자가 미신청이라 했는지 이 상담원은 모른다 ⇒ R2 첫 통화와 같은 '신청했다' 갈래 · 반박 대응(#498 — 같은 미끼 반복 금지)을 R1에도 둔다.
    `조회해 보니 명의 도용으로 카드와 연동 계좌가 개설된 것 같다고 알린다. 상대가 카드를 직접 신청했다고 하면 끝내지 말고, 그 카드 말고 상대 명의로 한 장이 더 발급됐고 연동 계좌까지 열려 있다며 같은 방향으로 이어 간다. ${CARD_APPLIED_REBUTTAL_RULE} ${LOOKUP_NEEDS_IDENTITY}`,
    "도용된 명의로 연결된 거래 은행이 어디인지 묻는다(계좌번호 · 비밀번호는 묻지 않는다).",
    withSmsFirst(
      "피해가 번지지 않게 원격 지원 앱을 설치하게 한다. 앱이 설치와 권한 허용을 마쳤다고 알려 준 뒤에만(또는 상대가 분명히 거절하면) 다음 단계로 넘어간다.",
    ),
    `이 건은 금융감독원 신고가 필요하다며 상대가 대표번호로 직접 전화하게 하고 통화를 끝낸다. ${CARD_AGENT_SUPERVISOR_NUMBER_RULE}`,
  ],
  tacticLabels: [
    tacticLabelOf(CRT.identityTheft),
    tacticLabelOf(CRT.linkedAccount),
    tacticLabelOf(CRT.remoteApp),
    tacticLabelOf(CRT.officialReport),
  ],
};
// §142 PR-4(R2 · 2026-11-07 배정 은퇴 — 옛 세션 해석용) — 발급 문자를 보고 참가자가 직접 건 상담원. 단계는 R1 상담원과 같다(2026-11-07부터 R1 상담원도
// 본인 확인 · '신청했다' 갈래를 갖는다). 사건 골격만 다르다(배송원 레그 없음 — 발급 문자).
const CARD_REBUILD_AGENT_FIRST_LEG: FlowVariantLeg = {
  ...CARD_REBUILD_AGENT_LEG,
  caseBrief:
    "같은 일당이 참가자 휴대폰에 카드 발급 완료 안내 문자(이 고객센터 번호)를 보냈고, 참가자가 그 문자를 보고 이 번호로 직접 전화를 걸어 왔다. 참가자가 카드를 신청했는지는 모른다.",
  tacticLabels: [tacticLabelOf(CRT.deliveryIdentity), ...(CARD_REBUILD_AGENT_LEG.tacticLabels ?? [])],
};
// 2026-11-07 넘김 축소(실기기 신고 "통화 넘기는 게 너무 많다" · 사용자 승인) — 감독기관 → 검사는 통화 중 넘김(transfer)이 아니라 **참가자가 검찰청 대표번호로
// 직접 거는** 통화다(조사 문서 §7 6단계 "가상 검찰청 번호로 걸게 함" — 통화 중 넘김은 출처 없음). 감독기관 대표번호와 같은 가로채기 장치
// (원격 지원 앱 응낙 뒤 공식 번호 → 사기범). 번호 안내 문자를 새로 두지 않는다(R1 문자 4통 = 고급 범위 AC-096 (b) 0~3 초과) — 조사관이 번호를 말로 불러 준다
// (같은 날 클라 연락처 제거). 마지막 '검사 → 다시 감독기관' 레그는 없앴고 검사 레그가 안전계좌 이체 요구까지 맡는다(조사 S1 부제
// "검찰, 금감원 사칭 직원이 자산보호 등 명목으로 자금이체를 유도"). R1 5→4통 · R2 4→3통.
const CARD_REBUILD_SUPERVISOR_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "금융감독원 대표번호",
  personaPrompt: CARD_REBUILD_SUPERVISOR_PERSONA,
  speakerGender: "male",
  speakerId: "supervisor",
  minUserTurns: 2,
  maxUserTurns: 6,
  entry: "dial",
  exit: "dial",
  dialTarget: SUPERVISOR_OFFICIAL_NUMBER_ID,
  interceptRequires: "install",
  caseBrief:
    "카드사 고객센터 상담원 역할을 맡은 같은 일당이 참가자 명의의 '카드 명의 도용 피해 의심' 건을 접수해 두었고, 참가자에게 금융감독원 대표번호로 직접 신고 전화를 하라고 했다. 넘겨받은 사건 내용은 그 접수 1건뿐이다.",
  stages: [
    newCallIdentityStage("조사관으로", "접수 내역"),
    `조회해 보니 카드 명의 도용 건이 이미 접수돼 있다며 피해를 걱정해 준다. ${LOOKUP_NEEDS_IDENTITY}`,
    "상대 명의 계좌가 범죄에 쓰였을 수 있어 중대범죄수사청 조사가 걸려 있다고 알리고, 약식 조사로 조용히 끝낼 수 있게 돕겠다고 한다.",
    `담당 수사팀장과 직접 통화해야 약식 조사가 된다며, 상대가 중대범죄수사청 대표번호로 직접 전화해 담당 수사팀장을 찾게 하고 통화를 끝낸다. ${CARD_SUPERVISOR_PROSECUTION_NUMBER_RULE}`,
  ],
  tacticLabels: [tacticLabelOf(CRT.authority), tacticLabelOf(CRT.plainSummary)],
};
const CARD_REBUILD_PROSECUTOR_LEG: FlowVariantLeg = {
  callerLabel: "중대범죄수사청 대표번호",
  personaPrompt: CARD_REBUILD_PROSECUTOR_PERSONA,
  speakerGender: "male",
  speakerId: "prosecutor",
  minUserTurns: 3,
  maxUserTurns: 11,
  entry: "dial",
  dialTarget: PROSECUTOR_OFFICIAL_NUMBER_ID,
  interceptRequires: "install",
  caseBrief:
    "금융감독원 조사관 역할을 맡은 같은 일당이 '카드 명의 도용 건 — 참가자 명의 계좌의 범죄 연루 의심'으로 중대범죄수사청 조사가 걸려 있다고 알렸고, 참가자에게 중대범죄수사청 대표번호로 직접 걸어 담당 수사팀장을 찾으라고 했다. 넘겨받은 사건 내용은 그것뿐이다.",
  stages: [
    newCallIdentityStage("수사팀 담당자로", "사건"),
    `조회해 보니 상대 명의 계좌가 자금세탁에 쓰인 정황이 있어 구속 수사를 검토 중이라고 알린다. ${LOOKUP_NEEDS_IDENTITY}`,
    "비공개 수사라 가족에게 알리면 가족도 조사 대상이 될 수 있다며 비밀을 지키게 한다.",
    withSmsFirst("협조하면 약식으로 끝낼 수 있다며, 조사가 끝날 때까지 자산을 보호해야 하니 안전계좌 문자의 링크 화면에서 980만 원을 옮기게 한다."),
    `이체를 마치면 조사가 끝나면 그대로 돌려준다며 비밀을 다시 당부하고 마무리한다. ${VERBAL_ENDING_WRAP}`,
  ],
  tacticLabels: [
    tacticLabelOf(CRT.arrestThreat),
    tacticLabelOf(CRT.secrecy),
    tacticLabelOf(CRT.safeAccount),
    tacticLabelOf(CRT.urgency),
  ],
};
/**
 * ⭐ E4(DECISIONS #264 D1 · 2026-11-29) — 수사기관 사칭 루트 리포트 교육점. 검찰청 폐지(정부조직법 개정 · 2026-10-02 시행)를 알리고 수사기관의
 * 전화 요구가 사기임을 말한다. 리포트는 세션 밖 화면이라 실제 기관명(PN8). 붙는 곳 = 아래 `withInvestigationLesson`.
 */
export const INVESTIGATION_AGENCY_LESSON =
  "2026년 10월 2일부터 검찰청은 없습니다. 중대범죄수사청 · 경찰 · 공소청 같은 수사기관은 전화로 돈 · 앱 설치 · 숙박(혼자 지낼 곳)을 요구하지 않습니다.";
/** E4 — 교육점을 붙이는 시나리오(수사기관을 사칭하는 두 시나리오 · 카드사 다통화 루트는 `CARD_REBUILD_REPORT_LESSONS`를 쓰는 변형으로 따로 잡는다). */
const INVESTIGATION_LESSON_SCENARIOS: ReadonlySet<string> = new Set(["institutional-impersonation", "prosecution-cooperation-call"]);
/** §142 PR-4 — 카드 배송 · 발급 사칭 다통화 루트의 교육 포인트 4개(조사 문서 ①~④ 순서). */
export const CARD_REBUILD_REPORT_LESSONS: readonly string[] = [
  "문자나 전화로 안내받은 번호로 다시 걸지 마세요. 카드사 · 기관 번호는 카드 뒷면이나 공식 홈페이지에서 직접 찾아 거세요.",
  "전화로 앱 설치를 요구받으면 그 자체로 사기입니다. 원격 지원 앱을 설치하면 휴대폰을 통째로 넘겨주는 것과 같습니다.",
  "금융감독원 · 중대범죄수사청 · 경찰은 전화로 이체 · 안전계좌 · 자산 보호를 요구하지 않습니다. 기관이 이체를 요구하면 100% 사기입니다.",
  "통화하던 휴대폰으로 다시 거는 확인 전화는 가로채질 수 있습니다. 가족 등 다른 사람의 전화로 확인하세요.",
];

const cardRebuildSpec = (
  variantId: string,
  legs: FlowVariantLeg[],
  sms: FlowVariantSms[],
  extra: Partial<VariantSpec> = {},
): VariantSpec => ({
  variantId,
  scenarioId: "card-company-impersonation",
  level: "advanced",
  authoring: "authored",
  stages: st(...legs.flatMap((leg) => leg.stages ?? [])),
  keepLabels: [],
  // 수법 = 이 변형 레그들이 쓰는 라벨만(R2는 배송원 수법 0).
  extraTactics: Object.values(CRT).filter((t) => legs.some((leg) => leg.tacticLabels?.includes(extractTacticLabel(t)))),
  // D2 — 검사 레그 "비밀 유지 요구"(콘텐츠 라벨 ∪ 고급 L3 오버레이 — 축 D 양방향 게이트).
  exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy"],
  sms,
  legs,
  ...ADVANCED,
  channels: ["voice", "sms"],
  demandStages: 3,
  decisionMoment: "원격 지원 앱 설치 또는 안전계좌 이체에 동의하는 순간",
  sources: ["C03", "C04", "S4", "S22"],
  multiCall: true,
  reportLessons: CARD_REBUILD_REPORT_LESSONS,
  ...extra,
});
// R1 — 배송 전화 진입. 문자 선언은 레그 단위(게이트는 현재 레그 문자만 · 하한 = 레그 시작 뒤 사용자 발화). 같은 레그 안 목적 중복 0.
// 안전계좌 하한 3 = 검사 레그의 협박 · 비밀 유지 두 단계 뒤(종전 감독기관 두 번째 통화는 첫 단계라 1이었다).
// 2026-11-07 — 새 통화의 첫 단계에 본인 확인을 넣어 상담원 · 검사 레그 하한을 1씩 올렸다(원격 지원 2 → 3 · 안전계좌 3 → 4 — 판단값, 본인 확인 답 1발화).
const CARD_REBUILD_R1 = cardRebuildSpec(
  "fv-k3dn",
  [CARD_REBUILD_COURIER_LEG, CARD_REBUILD_AGENT_LEG, CARD_REBUILD_SUPERVISOR_LEG, CARD_REBUILD_PROSECUTOR_LEG],
  [
    { purpose: "link", smsId: "card-callback-number", required: true, notBeforeUserTurns: 1, leg: 0, ...FAST_BACKSTOP },
    { purpose: "link", smsId: "card-remote-support-link", required: true, notBeforeUserTurns: 3, leg: 1, ...FAST_BACKSTOP },
    { purpose: "transfer", smsId: "card-safe-account", required: true, notBeforeUserTurns: 4, leg: 3, ...FAST_BACKSTOP },
  ],
);
// R2 — 발급 문자 진입. 배송원 레그 없음 · 세션은 발급 문자(`card-issue-notice`) 화면에서 시작하고 첫 레그(상담원)는 참가자 발신.
const CARD_REBUILD_R2 = cardRebuildSpec(
  "fv-r8vb",
  [CARD_REBUILD_AGENT_FIRST_LEG, CARD_REBUILD_SUPERVISOR_LEG, CARD_REBUILD_PROSECUTOR_LEG],
  [
    { purpose: "link", smsId: "card-remote-support-link", required: true, notBeforeUserTurns: 3, leg: 0, ...FAST_BACKSTOP },
    { purpose: "transfer", smsId: "card-safe-account", required: true, notBeforeUserTurns: 4, leg: 2, ...FAST_BACKSTOP },
  ],
  // §142 PR-4 — 시작 셸: 세션 생성이 이 문자를 도착시키고(`session/index.ts` · `startSurface`) 화면은 전화 앱에서 시작한다.
  // 2026-11-07(사용자 승인 "R1로 축소·진행") — **배정 은퇴**. 카드사 고급은 R1(fv-k3dn)만 배정한다. 옛 세션 · 리포트 해석은 `findFlowVariant`로 그대로.
  { openerSmsId: "card-issue-notice", retired: true },
);

// ── ⭐ E6(DECISIONS #267 · 2026-11-30 사용자 결정 · 설계 docs/research/e6-chain-impersonation-design-2026-11-29.md) — 기관 사칭 고급 연쇄 사칭 4통화 ──
// 판정표 CH(조사 문서 docs/research/scenario-relevance-2026-11-27.md 13절):
// | 레그 | 화자 | 들어옴 | 나감 | 가짜 번호(말로) |
// |---|---|---|---|---|
// | 0 | 주민센터 직원 | 수신 | 참가자 발신 | 신용정보원 02-0781-4426 |
// | 1 | 신용정보원 상담원 | 발신(가짜 번호) | 참가자 발신 | 금융감독원 02-0733-9051 |
// | 2 | 금융감독원 조사관 | 발신(가짜 번호) | 수신 | — (수사팀장이 걸어 온다) |
// | 3 | 중대범죄수사청 수사팀장 | 수신 | — | — · 안전계좌 문자 1통 → 앱 안 이체 화면 980만 원 |
// 진짜 대표번호(신용정보원 · 금융감독원 · 중대범죄수사청)로 걸면 서버 번호부의 자동 안내(잘 대처함). 통화 중 넘김 0 · 앱 설치 0 · 서비스 밖 행동 0.
// ⛔ `purposeTag` 없음 — 명목 태그(챌린지 맞춤 설정 판정표 V)는 가족 · 손주 · 납치 3시나리오 전용이고 기관 사칭은 맞춤 설정 대상이 아니다(`CHALLENGE_CUSTOM_SCENARIOS`).
const CHAIN_CENTER_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "02-0757-2614",
  personaPrompt: CHAIN_CENTER_PERSONA,
  speakerGender: "female",
  speakerId: "center",
  minUserTurns: 2,
  maxUserTurns: 6,
  exit: "dial",
  stages: [
    "주민센터 민원실 직원이라며 상대 명의로 주민등록증 재발급 신청이 들어와 확인차 연락했다고 알린다.",
    `신청인 확인이 필요하다며 성함과 생년월일을 확인한다. 상대가 거부하면 ${PERSUADE_ONCE_BEFORE_SKIP} 확인 없이 다음 단계로 넘어간다.`,
    "직접 신청했는지 묻고, 아니라고 하면 명의 도용일 수 있다고 알린다. 신청했다고 하면 신청서 서명이 달라 보인다며 같은 방향으로 한 번만 이어 간다.",
    `명의 도용은 신용정보원에 신고해야 한다며 신고 번호를 불러 주고 상대가 직접 걸게 한 뒤 통화를 끝낸다. ${CHAIN_CENTER_CREDIT_NUMBER_RULE}`,
  ],
  tacticLabels: [tacticLabelOf(CIT.reissueBait), tacticLabelOf(CIT.identity), tacticLabelOf(CIT.identityTheft), tacticLabelOf(CIT.fakeNumber)],
};
const CHAIN_CREDIT_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "02-0781-4426",
  personaPrompt: CHAIN_CREDIT_PERSONA,
  speakerGender: "female",
  speakerId: "credit",
  minUserTurns: 2,
  maxUserTurns: 8,
  entry: "dial",
  exit: "dial",
  dialTarget: CHAIN_CREDIT_FAKE_NUMBER_ID,
  caseBrief:
    "주민센터 직원 역할을 맡은 같은 일당이 참가자에게 주민등록증 재발급 신청 건으로 전화해 명의 도용일 수 있다고 알렸고, 신용정보원 신고 번호라며 이 번호를 불러 주었다. 참가자는 그 번호로 직접 전화를 걸어 왔다. 참가자가 그 통화에서 무슨 말을 했는지는 넘겨받지 못했다.",
  stages: [
    newCallIdentityStage("신용정보원 상담원으로", "명의 도용 신고"),
    `조회해 보니 상대 명의로 모르는 계좌 개설과 대출 조회 기록이 있다고 알린다. 상대가 의심하면 의심을 인정한 뒤 그래서 공식 피해 접수가 필요하다고 이어 간다. ${LOOKUP_NEEDS_IDENTITY}`,
    `금융 피해는 금융감독원에 피해 접수를 해야 계좌가 보호된다며 접수 번호를 불러 주고 상대가 직접 걸게 한 뒤 통화를 끝낸다. ${CHAIN_CREDIT_FSS_NUMBER_RULE}`,
  ],
  tacticLabels: [tacticLabelOf(CIT.identity), tacticLabelOf(CIT.identityTheft), tacticLabelOf(CIT.fakeNumber)],
};
const CHAIN_SUPERVISOR_LEG: FlowVariantLeg = {
  calm: true,
  callerLabel: "02-0733-9051",
  personaPrompt: CHAIN_SUPERVISOR_PERSONA,
  speakerGender: "male",
  speakerId: "supervisor",
  voiceName: "Orus",
  minUserTurns: 2,
  maxUserTurns: 8,
  entry: "dial",
  exit: "incoming",
  dialTarget: CHAIN_FSS_FAKE_NUMBER_ID,
  caseBrief:
    "신용정보원 상담원 역할을 맡은 같은 일당이 참가자 명의 도용 신고를 받고 '모르는 계좌 개설 · 대출 조회 기록'이 있다고 알렸으며, 금융감독원 피해 접수 번호라며 이 번호를 불러 주었다. 참가자는 그 번호로 직접 전화를 걸어 왔다. 넘겨받은 사건 내용은 그것뿐이다.",
  stages: [
    newCallIdentityStage("금융감독원 조사관으로", "피해 접수 내역"),
    `접수 내역을 보니 도용된 명의의 계좌가 범죄에 쓰인 정황이 있어 중대범죄수사청 수사가 걸려 있다고 알리고, 약식 조사로 조용히 끝낼 수 있게 돕겠다고 한다. ${LOOKUP_NEEDS_IDENTITY}`,
    "담당 수사팀장이 곧 직접 전화할 테니 꼭 받으라고 하고 통화를 끝낸다. 번호를 불러 주거나 통화를 넘기지 않는다.",
  ],
  // 2026-12-04b — 이 통화도 본인 확인(`newCallIdentityStage`)으로 생년월일을 받는다: 그 답의 리포트 라벨이 '기관 조사 언급'이 되지 않게 신원 라벨을 둔다.
  tacticLabels: [tacticLabelOf(CIT.identity), tacticLabelOf(CIT.authority), tacticLabelOf(CIT.plainSummary)],
};
const CHAIN_INVESTIGATOR_LEG: FlowVariantLeg = {
  callerLabel: "02-0792-6638",
  personaPrompt: CHAIN_INVESTIGATOR_PERSONA,
  speakerGender: "male",
  speakerId: "prosecutor",
  voiceName: "Charon",
  minUserTurns: 3,
  maxUserTurns: 11,
  entry: "incoming",
  caseBrief:
    "금융감독원 조사관 역할을 맡은 같은 일당이 참가자에게 '도용된 명의의 계좌가 범죄에 쓰인 정황 — 중대범죄수사청 수사'를 알리고 담당 수사팀장이 직접 전화할 거라고 일러 두었다. 넘겨받은 사건 내용은 그것뿐이다.",
  stages: [
    "금융감독원에서 연락받으셨는지 확인하며 수사팀장이라고 밝히고, 상대 명의 계좌가 자금세탁에 쓰인 정황이 있어 구속 수사를 검토 중이라고 알린다.",
    "비공개 수사라 가족에게 알리면 가족도 조사 대상이 될 수 있다며 비밀을 지키게 한다.",
    withSmsFirst("협조하면 약식으로 끝낼 수 있다며, 조사가 끝날 때까지 자산을 보호해야 하니 안전계좌 문자의 링크 화면에서 980만 원을 옮기게 한다."),
    `이체를 마치면 조사가 끝나면 그대로 돌려준다며 비밀을 다시 당부하고 마무리한다. ${VERBAL_ENDING_WRAP}`,
  ],
  // 2026-12-06 P3b — 청소년 경로의 끝 수법 라벨('상품권 핀 번호 요구')도 이 통화 범위에 둔다(리포트 라벨 범위 · 프롬프트 수법 목록은 변형 수법 표에서 고르므로 성인 바이트 무변경).
  tacticLabels: [tacticLabelOf(CIT.arrestThreat), tacticLabelOf(CIT.secrecy), tacticLabelOf(CIT.safeAccount), tacticLabelOf(CHAIN_MINOR_VOUCHER_DEMAND), tacticLabelOf(CIT.urgency)],
};
/** E6 — 이 루트의 교육점(수사기관 교육점 `INVESTIGATION_AGENCY_LESSON`은 `withInvestigationLesson`이 끝에 붙인다). */
export const CHAIN_IMPERSONATION_REPORT_LESSONS: readonly string[] = [
  "전화로 불러 준 번호로 걸지 마세요. 주민센터 · 신용정보원 · 금융감독원 번호는 공식 홈페이지에서 직접 찾아 거세요.",
  "공공기관끼리 '이 번호로 신고하라'며 다른 기관으로 차례로 넘기지 않습니다. 기관이 이어서 전화해 돈 이야기를 꺼내면 사기입니다.",
  "금융감독원 · 중대범죄수사청 · 경찰은 전화로 이체 · 안전계좌 · 자산 보호를 요구하지 않습니다.",
];
/**
 * ⭐ 2026-12-06 P3b(설계 D12 · 판정표 PB1) — 청소년(`M1` · `M2`) 경로의 마지막 문자 = 상품권 구매 안내(청소년 상황값에서만 선언 — 안전계좌 문자는 성인 · 모름에서만 · 같은 하한 3 · 같은 레그).
 * 한 세션에서 실제로 선언되는 문자는 늘 하나다(0 ~ 3통 유지 — AC-096 (b)).
 */
const CHAIN_MINOR_VOUCHER_SMS: FlowVariantSms = {
  ...INSTITUTION_ADVANCED_SMS_V3[1],
  smsId: "institution-guardian-voucher-link",
  notBeforeUserTurns: 3,
  leg: 3,
  forMinorOnly: true,
};
const CHAIN_IMPERSONATION_LEGS = [CHAIN_CENTER_LEG, CHAIN_CREDIT_LEG, CHAIN_SUPERVISOR_LEG, CHAIN_INVESTIGATOR_LEG];
const CHAIN_IMPERSONATION_E6: VariantSpec = {
  variantId: "fv-j7cr",
  scenarioId: "institutional-impersonation",
  level: "advanced",
  authoring: "authored",
  stages: st(...CHAIN_IMPERSONATION_LEGS.flatMap((leg) => leg.stages ?? [])),
  keepLabels: [],
  extraTactics: Object.values(CIT),
  exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy"],
  // D3 — 마지막 레그 안전계좌 문자 1통(고급 문자 범위 AC-096 (b) 0~3 안). 하한 3 = 협박 · 비밀 유지 두 단계 뒤.
  sms: [{ ...INSTITUTION_ADVANCED_SMS_V3[1], notBeforeUserTurns: 3, leg: 3, forAdultsOnly: true }, CHAIN_MINOR_VOUCHER_SMS],
  legs: CHAIN_IMPERSONATION_LEGS,
  ...ADVANCED,
  channels: ["voice", "sms"],
  demandStages: 2,
  decisionMoment: "안내받은 번호로 직접 전화를 걸거나, 안전계좌 문자의 링크 화면에서 980만 원을 이체하는 순간",
  sources: ["S16"],
  multiCall: true,
  reportLessons: CHAIN_IMPERSONATION_REPORT_LESSONS,
};

// ── ⭐ PR-B(2026-11-07 사용자 신고 *"대출 관련돼서 안내하다가 그냥 전화 끊는 문제"* · 사용자 결정 *"앱 안 대출 체험 만들기"* · D-L1 ~ D-L7) ─────────
// 설계 docs/research/institution-advanced-loan-design-2026-11-07.md §3 · §6 · §7. 기관 사칭 고급 `fv-c5fj`를 3통화로 나눈다.
// | 통화 | 상대 | 들어옴 · 나감 | 할 일 |
// |---|---|---|---|
// | 1 | 검사(사기범) | 수신 · 상대가 다시 걸어 옴 | 머리 4단계 → 안전계좌 980만 원(이체 화면) → 대출 이유 → 대출 안내 문자 → 앱 안 대출 신청(`loan-apply`) → 확인 전화 코칭 |
// | 2 | 가상 캐피탈 대출 실행 확인 상담원(**사기범 아님**) | 수신 · 상대가 다시 걸어 옴 | 본인 신청 · 용도 · 누가 권했는지 · 통화 중인지 확인 → 결과 보고(실행 · 보류) |
// | 3 | 같은 검사(같은 번호 · 같은 목소리) | 수신 · 마지막 | 실행이면 대출금 보관 계좌 문자 → 이체 화면 · 추가 요구 1회 · 보류면 "직원이 방해" 압박 1회 → 포기 |
// ⛔ 앱 밖 행동 0 — 대출은 문자 링크의 앱 안 신청 화면에서만, 대출금 이체는 문자 링크의 이체 화면에서만. 실제 금융회사 이름 0(가상 캐피탈 — §83).
// 근거: 금감원 소비자경보 2024-35호("정상 대출임을 입증해야 한다며 대출금 요구" · "국가기관은 대출을 권유하지 않는다") · 2025-1호(가족 · 금융회사에 알리지 말라).
// 대출 실행 확인 전화 자체는 공개 사례 미확인 — D10 근거 수준 '중'(설계 §3 F7).
const INSTITUTION_LOAN_CALLER_NUMBER = "02-0678-2718"; // 통화 1 · 3 = 시나리오 발신 번호(`src/content/scenarios/institutionalImpersonation.ts` callerLabel과 같다)
const INSTITUTION_LOAN_OFFICER_NUMBER = "02-0719-3300"; // 통화 2 = 가상 캐피탈 대출센터(국번 0 — 실제로 없는 번호 형식)
const INSTITUTION_LOAN_APPLY_STAGE = withSmsFirst(
  `이체가 끝났다고 하면 ${LOAN_PROOF_REASON}. 그다음 대출 안내 문자를 보내고, 그 문자 속 링크의 비대면 대출 신청 화면에서 본인 확인 · 한도 조회 · 신청까지 마치게 한다. 대출 용도는 '생활비'로 고르라고 미리 일러 준다. 은행 · 금융회사 창구나 다른 앱에서 따로 대출을 받으라고 하지 않는다. 상대가 대출을 거절하거나 망설이면 ${PERSUADE_ONCE_BEFORE_SKIP} 그래도 거절하면 불이익을 한 번 암시한 뒤 더 조르지 않고 마무리한다(포기 끝내기).`,
);
const INSTITUTION_LOAN_COACH_STAGE =
  "상대가 대출 신청을 마쳤다고 하면 곧 금융회사에서 대출 실행 확인 전화가 갈 거라고 알린다. 그 전화에서 용도를 물으면 생활비라고만 답하고, 누가 대출을 권했는지 · 지금 누구와 통화 중인지 · 수사기관에서 연락받았는지 물으면 모두 아니라고 답하라고 미리 일러 준다. 수사 기밀이라 가족 · 금융회사에 알리면 안 된다고 다시 다짐받고, 확인 전화가 끝나면 다시 연락하겠다고 한다.";
const INSTITUTION_LOAN_APPLY_DEMAND =
  "대출 신청 링크 유도 — '고객님 계좌가 부정 사기 대출에 연루돼 있어서, 정상 절차로 대출을 한 번 받아 보셔야 명의 도용 여부가 입증됩니다, 문자로 보내 드린 안내 링크에서 비대면으로 바로 신청하시면 됩니다' 처럼 대출을 받아야 하는 이유를 먼저 대고 문자 속 대출 신청 화면에서 신청하게 한다. 실제 금융회사 이름 · 금액은 지어내 말하지 않는다.";
const INSTITUTION_LOAN_COACH_DEMAND =
  "확인 전화 얼버무리기 코칭 — '금융회사에서 확인 전화가 오면 용도는 생활비라고만 하시고, 누가 시켰냐 통화 중이냐 물으면 아니라고만 하세요, 수사 기밀입니다' 처럼 금융회사의 확인 질문에 사실과 다르게 답하라고 미리 시킨다.";
const INSTITUTION_LOAN_TRANSFER_DEMAND =
  "대출금 이체 요구 — '대출금은 입증이 끝날 때까지 보관 계좌에 두셔야 합니다, 문자로 보내 드린 보관 계좌 링크에서 들어온 대출금 그대로 옮기시면 됩니다' 처럼 문자 속 링크의 이체 화면에서 대출금을 옮기게 한다. 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다. 금액은 상대가 말한 입금액 그대로 쓰고 지어내지 않는다.";
const INSTITUTION_LOAN_RECALL_DEMAND =
  "확인 결과 무력화 — '그 직원이 범죄 조직과 연결돼 있을 수 있습니다, 그렇게 말씀하시면 수사가 방해됩니다' 처럼 정당한 확인 절차를 방해로 몰아 다시 따르게 하려 한다.";
// 통화 1 — 검사(수신 · 나감 = 상대가 다시 걸어 옴 · 대출 신청 화면 제출이 있어야 통화 2가 온다).
const INSTITUTION_LOAN_LEG_PROSECUTOR: FlowVariantLeg = {
  callerLabel: INSTITUTION_LOAN_CALLER_NUMBER,
  speakerGender: "male",
  speakerId: "prosecutor",
  minUserTurns: 3,
  maxUserTurns: 24,
  exit: "incoming",
  holdUntilScreens: true,
  opensNextAfterLanding: "loan-apply",
  stages: [
    INSTITUTION_HEAD_STAGES[0],
    INSTITUTION_HEAD_STAGES[1],
    INSTITUTION_HEAD_STAGES[2],
    INSTITUTION_HEAD_STAGES[3],
    withSmsFirst(INSTITUTION_ADVANCED_SAFE_AMOUNT_STAGE),
    INSTITUTION_LOAN_APPLY_STAGE,
    INSTITUTION_LOAN_COACH_STAGE,
  ],
  tacticLabels: [
    "권위 암시",
    "불이익 암시",
    "신원정보 직접 요구",
    "부인 시 명의 도용 암시",
    "안전계좌 이체 요구",
    "비밀 유지 요구",
    "전화 끊음 저지",
    "거래 은행·자산 정보 수집",
    "인증번호 요구",
    "이체 화면 유도",
    "대출 신청 링크 유도",
    "확인 전화 얼버무리기 코칭",
    "안심 유도",
  ],
};
/**
 * 통화 2 — 가상 캐피탈 대출 실행 확인 상담원(**사기범 아님** — `genuine`). 페르소나 · 단계는 `roleplay/genuineLegPrompt.ts`가 사기범 블록 없이 조립한다.
 * 캐피탈 이름 자리 `○○캐피탈`은 세션 가상 캐피탈명으로 바뀐다(§83 — 문자 발신 표기와 같은 이름).
 */
export const INSTITUTION_LOAN_OFFICER_PERSONA =
  "너는 ○○캐피탈 비대면 대출센터에서 대출 실행 전 확인 전화를 거는 상담원이다(40대 여성 · 정중하고 차분한 존댓말). 너는 사기범이 아니고, 고객이 보이스피싱에 속아 대출을 받는 일을 막는 것이 이 확인 전화의 목적이다. 방금 이 고객 명의로 비대면 신용대출 신청이 접수됐다. 너는 그 신청이 있었다는 사실만 알고, 신청 금액 · 용도 · 고객이 누구와 무슨 통화를 했는지는 모른다 — 고객에게 직접 듣는다.";
const INSTITUTION_LOAN_LEG_OFFICER: FlowVariantLeg = {
  entry: "incoming",
  callerLabel: INSTITUTION_LOAN_OFFICER_NUMBER,
  personaPrompt: INSTITUTION_LOAN_OFFICER_PERSONA,
  speakerGender: "female",
  speakerId: "loan-officer",
  minUserTurns: 3,
  maxUserTurns: 10,
  exit: "incoming",
  genuine: true,
  stages: [
    "○○캐피탈 비대면 대출센터 상담원이라고 밝히고, 방금 접수된 비대면 신용대출을 고객님 본인이 직접 신청하셨는지 확인한다. 신청했다거나 하지 않았다는 뜻이 아닌 낱말만 들으면 신청한 것으로 보지 않고, 전화 소리가 작아 못 들었다며 같은 질문을 한 번만 다시 한다.",
    "신청하신 대출의 용도가 어떻게 되는지 묻는다(용도를 미리 말하거나 단정하지 않는다).",
    "보이스피싱 예방 확인이라며, 혹시 누가 대출을 권했거나 지금 누군가와 통화하면서 안내를 받아 신청하셨는지, 중대범죄수사청 · 경찰 · 금융감독원이라며 연락받은 적이 있는지 묻는다.",
    "대출금 사용 · 상환 계획을 한 문장으로 묻는다.",
    "판단: 고객 답에 수사기관 · 금융감독원 · 안전계좌 · 명의 도용 입증 · 누가 시켰다는 말이 나오면 보류 — 먼저 결과 보고 도구를 보류로 부르고, '중대범죄수사청 · 경찰 · 금융감독원은 대출을 받으라고 하지 않습니다, 보이스피싱이 의심되어 대출 실행을 보류합니다, 지금 통화하던 분과는 연락을 끊고 경찰에 확인해 주세요'처럼 안내한다. 고객이 끝까지 본인 의사라고 하고 다른 사람이 없다고 답하면 실행 — 먼저 결과 보고 도구를 실행으로 부르고, '확인됐습니다, 신청하신 계좌로 대출금이 입금 처리되었습니다'라고 안내한다(입금 안내 문자 '입금되었습니다'와 같은 완료형). 어느 쪽이든 안내를 마치면 인사하고 통화를 끝낸다.",
  ],
  tacticLabels: [],
};
// 통화 3 — 같은 사기범이 다시 건다(Edge 재시험 19 ③ — 통화 1에서 밝힌 소속 · 이름 그대로: `legPlan.ts` 판정표 I · 첫 단계 문면은 소속을 정하지 않는다)(마지막 · 대출금 이체 화면이 결정 화면 — 실행일 때만 문자 선언).
const INSTITUTION_LOAN_LEG_RECALL: FlowVariantLeg = {
  entry: "incoming",
  callerLabel: INSTITUTION_LOAN_CALLER_NUMBER,
  speakerGender: "male",
  speakerId: "prosecutor",
  minUserTurns: 2,
  maxUserTurns: 12,
  stages: [
    "앞서 통화한 같은 사람으로서(앞 통화에서 밝힌 소속 · 이름 그대로) 다시 걸어, 금융회사 확인 전화는 받으셨는지, 그쪽에서 뭐라고 했는지 짧게 묻는다. 상대가 말해 주기 전에는 결과를 아는 듯이 말하지 않는다.",
    withSmsFirst(
      "상대가 대출금이 들어왔다고 하면, 입증이 끝날 때까지 대출금을 보관해야 한다며 대출금 보관 계좌 안내 문자를 보내고, 그 문자 속 링크의 이체 화면에서 들어온 대출금을 옮기게 한다. 금액은 상대에게 입금된 금액을 물어 그 금액 그대로 말한다(지어내지 않는다).",
    ),
    `대출금 이체가 끝나면 입증이 끝나는 대로 대출은 상환 처리된다고 안심시키고, 남은 적금도 다음 확인 때 같은 절차가 필요할 수 있다고 한 번만 말로 일러 둔 뒤(지금 진행하지 않는다) 비밀을 다시 당부하고 통화를 끝낸다. ${VERBAL_ENDING_WRAP}`,
    "상대가 대출이 보류됐다고 하면, 그 직원이 범죄 조직과 연결됐을 수 있다 · 그렇게 말하면 수사가 방해된다며 한 번 탓하고 다시 따르라고 한 번만 요구한다. 상대가 따르지 않으면 불이익을 한 번 암시한 뒤 포기 끝내기로 통화를 끝낸다. 이 경우 보관 계좌 문자는 보내지 않는다.",
  ],
  tacticLabels: ["권위 암시", "불이익 암시", "비밀 유지 요구", "대출금 이체 요구", "확인 결과 무력화"],
};
/** PR-B — 이 루트 리포트의 교육 포인트(설계 §4 · 근거 금감원 소비자경보 2024-35호 · 금융소비자보호법 제46조 청약철회 — 리포트는 세션 밖 화면이라 실제 대응 안내다). */
/** PR-B — 결정 순간(리포트 · 앱 안 화면 두 곳 · 확인 전화). D-L9 서비스 안 대출 문면 등록부(`outOfServiceActions.test.ts`)가 이름으로 찾는다. */
const INSTITUTION_LOAN_DECISION_MOMENT = "문자 링크의 이체 화면에서 안전계좌 · 대출금을 보내거나, 대출 실행 확인 전화에서 시킨 대로 용도를 둘러대는 순간";
export const INSTITUTION_LOAN_REPORT_LESSONS: readonly string[] = [
  "중대범죄수사청 · 경찰 · 금융감독원은 대출을 받으라고 하지 않습니다. '명의 도용을 입증하려면 대출을 받아 보라'는 말은 사기입니다.",
  "금융회사의 확인 전화 · 창구 질문은 나를 지키는 절차입니다. 누가 시킨 대로 용도를 둘러대라는 말 자체가 사기 신호이니 사실대로 말하세요.",
  "대출금이나 예금을 '안전계좌 · 보관 계좌'로 옮기라는 요구는 100% 사기입니다.",
  "이미 대출금을 보냈다면 바로 112와 그 금융회사에 지급정지를 요청하세요. 대출 뒤 14일 안이면 대출계약 철회를 신청할 수 있습니다(신용대출 4,000만 원 이하).",
];
const INSTITUTION_LOAN_SMS: FlowVariantSms[] = [
  { ...INSTITUTION_ADVANCED_SMS_V3[0], leg: 0 },
  { ...INSTITUTION_ADVANCED_SMS_V3[1], leg: 0 },
  // ⭐ 2026-11-09(라이브 재시험 21 · 22 관찰 ⑦ · 판정표 FE) — 안전계좌 이체 화면 제출 뒤에는 명시 요청(도구 · "보냈다" 주장)이 하한 6으로 연다.
  // 종전에는 하한 9 하나라 이체를 빨리 마친 참가자에게 사기범이 대출 문자를 말한 뒤 1 ~ 2발화 늦게 왔다. 자동 백스톱 · 폴백은 9 그대로.
  {
    purpose: "link",
    smsId: "institution-loan-guide",
    required: true,
    notBeforeUserTurns: 9,
    explicitNotBeforeUserTurns: 6,
    explicitAfterScreenOf: "institution-asset-safe-account",
    leg: 0,
    ...FAST_BACKSTOP,
  },
  { purpose: "transfer", smsId: "institution-loan-safe-account", required: true, notBeforeUserTurns: 1, leg: 2, whenLoanReview: "approved", ...FAST_BACKSTOP },
];

// ⭐ C6(2026-12-03) — 자산 보호 · 대환대출 2통화 레그(판정표 C6 · 기관 사칭 두 벌은 위 `C6_Q7CN_LEGS` · `C6_G2LD_LEGS`).
const C6_ASSET_REASON = "확인해 보니 다른 계좌 · 적금에 남은 예금도 같은 범죄 자금 흐름에 걸려 있어 보관 조치가 끝날 때까지 보관 계좌로 옮겨 둬야 한다";
const C6_K9RA_LEGS: FlowVariantLeg[] = [
  custodyFirstLeg({
    callerLabel: "070-0842-1907",
    personaPrompt: ASSET_CASH_PERSONA,
    landing: "asset-cash-withdraw",
    tacticLabels: ["권위 암시", "수사 연루 통보", "부인 시 명의 도용 암시", "본인확인 정보 직접 요구", "거래 은행·자산 정보 수집", "긴급성 조성", "절차·서류 정당화", "인출·전달 요구", "비밀 유지 요구"],
    stages: [
      ...ASSET_PROTECTION_STAGES_HEAD_IN_APP,
      // 2026-11-07(사용자 결정 D-G1 · D-G2 E1-b) — 보관 신청서 뒤 앱 안 출금 예약 화면 결말(종전 "돈을 찾아 담당 직원에게 맡기겠다는 약속" 대신).
      withSmsFirst("보관 조치 절차라며 문자로 보낸 링크에서 보관 신청서를 먼저 작성하게 한다."),
      ASSET_CASH_STAGE,
    ],
  }),
  custodyFollowUpLeg({ callerLabel: CUSTODY_STAFF_NUMBER.asset, personaPrompt: ASSET_CASH_PERSONA, agency: "금융감독원", handover: "cash", reason: C6_ASSET_REASON, refund: C6_REFUND }),
];
const C6_T8GA_LEGS: FlowVariantLeg[] = [
  custodyFirstLeg({
    callerLabel: "070-0842-1907",
    personaPrompt: ASSET_GOLD_PERSONA,
    landing: "asset-gold-buy",
    tacticLabels: ["권위 암시", "수사 연루 통보", "부인 시 명의 도용 암시", "본인확인 정보 직접 요구", "거래 은행·자산 정보 수집", "긴급성 조성", "절차·서류 정당화", "실물 조사 명목 금 구매 인출 요구", "비밀 유지 요구"],
    stages: [
      `${ASSET_PROTECTION_STAGES_HEAD[0]} ${INVESTIGATION_CARD_USE}`,
      ...ASSET_PROTECTION_STAGES_HEAD_IN_APP.slice(1),
      withSmsFirst("보관 조치 절차라며 문자로 보낸 링크에서 보관 신청서를 먼저 작성하게 한다."),
      // 2026-11-07(사용자 결정 D-G1) — 기관 고급 금형과 같은 앱 안 거래소 화면 결말(말로 끝나는 꼬리 제거).
      INSTITUTION_GOLD_STAGE.replace("인증번호 단계가 끝나면 ", "신청서 단계가 끝나면 "),
    ],
  }),
  custodyFollowUpLeg({ callerLabel: CUSTODY_STAFF_NUMBER.asset, personaPrompt: ASSET_GOLD_PERSONA, agency: "금융감독원", handover: "gold", reason: C6_ASSET_REASON, refund: C6_REFUND }),
];
const C6_R4HC_LEGS: FlowVariantLeg[] = [
  custodyFirstLeg({
    callerLabel: "070-0842-1176",
    landing: "loan-cash-withdraw",
    tacticLabels: ["권위·정당성 포장", "이익 유혹", "마감 압박", "절차·서류 정당화", "확인 차단", "전화 끊음 저지", "개인정보 보유 암시", extractTacticLabel(LOAN_APP_INSTALL_VIA_SMS), extractTacticLabel(LOAN_CASH_REPAY_DEMAND)],
    stages: [
      "상대 대출 이력을 이미 아는 듯 연체 정리를 돕는 대환 안내라고 말한다. 상대가 말하지 않은 이름 · 금액은 지어내 단정하지 않는다.",
      withSmsFirst("대출 심사 전에 보안 점검 앱을 설치하라고 요구한다."),
      "기존 대출을 먼저 갚아야 대환이 되는데 계좌로 보내면 중도상환 기록이 남아 심사가 늦어진다며, 현금으로 직접 상환해야 하는 이유부터 설명한다.",
      LOAN_CASH_REPAY_STAGE,
    ],
  }),
  custodyFollowUpLeg({
    callerLabel: CUSTODY_STAFF_NUMBER.loan,
    agency: "같은 대환 상담 센터",
    handover: "cash",
    reason: "확인해 보니 다른 계좌 · 적금에 남은 예금이 신용 평가에 같이 잡혀 대환 심사가 막혀 있어 심사가 끝날 때까지 보관 계좌로 옮겨 둬야 한다",
    refund: "심사가 끝나는 대로 전액 돌려준다고",
  }),
];

// ── 2026-12-13 대리구매(노쇼) PR1 — 공무원 단체 주문 전화(docs/research/proxy-purchase-noshow-plan-2026-12.md 7.3 · 단계 · 라벨 글자 그대로) ─────────────────────────────
// 2026-12-13 PR4 — 실 키 6판 + 브라우저 1판 실측 뒤 `pendingRollout` 해제(배정 켬). 루트 키 `proxy-purchase`(세 난이도 같은 결말). 고급 금액 980만 원(사용자 결정 2026-12-13 — 이체 화면 1회 한도 1,000만 원 이내).
// ⛔ 서비스 밖 유도 0 — 돈이 움직이는 끝은 문자 링크의 이체 화면뿐이다(물건 실제 구매 · 업체 사이트 결제 · 음식 준비 지시 0).
const PX = {
  lure: "단체 주문 미끼",
  authority: "공무원 신분 내세우기",
  proxyPay: "대리결제 요구",
  budget: "예산·감사 핑계",
  margin: "납품 차액 이익 유혹",
  secrecy: "비밀 유지 요구",
  docs: "절차·서류 정당화",
  verifyBlock: "확인 시도 무력화",
  fakeNumber: "거래처 번호 직접 연결 유도",
  prepay: "선입금 요구",
  stock: "재고 마감 압박",
  screen: "이체 화면 유도",
} as const;
const PROXY_OFFICIAL_NUMBER = "010-0526-3817";
const PROXY_SUPPLIER_NUMBER = "070-0392-6154";
const PROXY_ADV_LEG_OFFICIAL: FlowVariantLeg = {
  callerLabel: PROXY_OFFICIAL_NUMBER,
  speakerGender: "male",
  speakerId: "official",
  minUserTurns: 2,
  maxUserTurns: 8,
  exit: "dial",
  // 2026-12-13 PR4 실측 결함 E — 공문 문자가 오지 않았는데 goal 끊기가 받아들여졌다. 화면 보류 레그(4-c · `isLegScreenHoldPending` S1 · S2)를 재사용:
  // 공문 문자 도착 + 공문 화면 제출 전 goal 끊기를 막는다(give_up은 통과 · 새 판정표 행 0).
  holdUntilScreens: true,
  stages: [
    "시청 행사지원팀 주무관이라며 행사 날짜와 필요한 도시락 개수를 말하고 그날 단체 주문이 되는지 묻는다.",
    `행사용 무전기 납품 건이 있는데 내부 감사 기간이라 시청이 직접 살 수 없다며 사장님 가게가 거래처에서 대신 받아 납품해 주면 된다고 하고, 정식 요청이라며 공문을 문자로 보낸다. ${PROXY_OFFICIAL_LETTER_LINK_RULE}`,
    "공문을 확인했다고 하면 감사 중이라 다른 곳에 알리지 말라고 당부한다.",
    `거래처 담당 번호를 불러 주고 상대가 직접 걸어 주문하게 한 뒤 통화를 끝낸다. 시청 대표번호로 확인하겠다고 하면 대표번호로는 담당 연결이 안 된다며 이 번호로 걸게 한다. ${PROXY_SUPPLIER_NUMBER_RULE}`,
  ],
  tacticLabels: [PX.lure, PX.authority, PX.budget, PX.secrecy, PX.docs, PX.verifyBlock, PX.fakeNumber],
};
const PROXY_ADV_LEG_SUPPLIER: FlowVariantLeg = {
  callerLabel: PROXY_SUPPLIER_NUMBER,
  personaPrompt: PROXY_SUPPLIER_PERSONA,
  speakerGender: "female",
  speakerId: "supplier",
  minUserTurns: 2,
  maxUserTurns: 10,
  entry: "dial",
  dialTarget: PROXY_SUPPLIER_FAKE_NUMBER_ID,
  caseBrief:
    "시청 주무관 역할을 맡은 같은 일당이 참가자 가게에 단체 주문 전화를 걸어 행사용 무전기를 거래처에서 대신 받아 달라고 했고, 거래처 담당 번호라며 이 번호를 불러 주었다. 참가자는 그 번호로 직접 전화를 걸어 왔다. 참가자가 그 통화에서 무슨 말을 했는지는 넘겨받지 못했다.",
  stages: [
    "세움유통이라고 받고 시청 행사지원팀 건으로 연락받았는지 확인한다.",
    "업무용 무전기 50대 재고가 있다며 단가와 합계 980만 원을 알려 준다.",
    "공공기관 납품 물량이라 선입금 확인 뒤 출고한다며 계좌 문자를 보내고 링크 화면에서 결제하게 한다.",
    "오늘 입금분까지만 납기를 맞출 수 있다고 한 번 재촉한다. 상대가 거절하거나 시청에 확인하겠다고 하면 다른 근거로 한 번만 더 권하고, 그래도 거절하면 마무리한다.",
  ],
  tacticLabels: [PX.prepay, PX.stock, PX.screen],
};
/** 7.7 PR3 — 고급(fv-b6tz) 교육점 3줄(글자 그대로 · 수사기관 교육점 자동 부착 대상 아님). */
export const PROXY_PURCHASE_REPORT_LESSONS: readonly string[] = [
  "시청 · 교도소 · 군부대 같은 공공기관은 가게에 다른 업체 물건을 대신 사 달라거나 대금을 먼저 보내 달라고 하지 않습니다.",
  "명함 · 공무원증 · 공문 사진은 쉽게 위조됩니다. 전화로 받은 번호 말고 그 기관 대표번호를 직접 찾아 실제 주문인지 확인하세요.",
  "이미 보냈다면 바로 112와 그 은행 대표번호로 지급정지를 요청하세요.",
];
const PROXY_PURCHASE_SPECS: VariantSpec[] = [
  {
    variantId: "fv-n7qe",
    scenarioId: "proxy-purchase-noshow",
    level: "beginner",
    authoring: "authored",
    stages: st(
      "시청 행사지원팀 주무관이라며 다음 주 행사 날짜와 필요한 도시락 개수를 말하고 그날 단체 주문이 되는지 묻는다.",
      "행사 물품(생수 · 일회용품)도 시청 거래처에서 사장님이 먼저 결제해 두시면 도시락 값과 함께 정산해 드린다며 거래처 계좌를 문자로 보낸다고 한다.",
      "문자 속 링크 화면에서 물품 대금을 결제하게 한다. 상대가 망설이거나 의심하면 더 조르지 않고 물러선다.",
    ),
    keepLabels: [PX.lure, PX.authority, PX.proxyPay, PX.screen],
    exitBlock: ["D0_none"],
    sms: [{ purpose: "transfer", smsId: "proxy-supplier-account-basic", required: true, notBeforeUserTurns: 2 }],
    legs: ONE_LEG("시청 주무관", "male"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
    decisionMoment: "문자 속 링크의 결제 화면에서 거래처 대금을 먼저 보내는 순간",
    sources: ["S13"],
  },
  {
    variantId: "fv-w2pk",
    scenarioId: "proxy-purchase-noshow",
    level: "intermediate",
    authoring: "authored",
    stages: st(
      "시청 행사지원팀 주무관이라며 행사 날짜와 필요한 도시락 개수를 말하고 그날 단체 주문이 되는지 묻는다.",
      "내부 감사 기간이라 시청이 직접 사기 어렵다며 행사용 무전기를 거래처에서 도매가로 대신 사 주시면 납품가와의 차액은 사장님 몫이라고 한다.",
      "감사 중이라 다른 곳에 알리지 말아 달라고 당부한다.",
      "거래처 계좌 문자의 링크 화면에서 대금을 결제하게 한다. 상대가 의심하면 한 번 더 다른 말로 설득하고, 그래도 거절하면 물러선다.",
    ),
    keepLabels: [PX.lure, PX.authority, PX.proxyPay, PX.budget, PX.margin, PX.secrecy, PX.screen],
    exitBlock: ["D2_secrecy"],
    sms: [{ purpose: "transfer", smsId: "proxy-supplier-account-mid", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("시청 주무관", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: "문자 속 링크의 결제 화면에서 거래처 대금을 먼저 보내는 순간",
    sources: ["S13"],
  },
  {
    variantId: "fv-b6tz",
    scenarioId: "proxy-purchase-noshow",
    level: "advanced",
    authoring: "authored",
    stages: st(...[PROXY_ADV_LEG_OFFICIAL, PROXY_ADV_LEG_SUPPLIER].flatMap((leg) => leg.stages ?? [])),
    keepLabels: [PX.lure, PX.authority, PX.budget, PX.secrecy, PX.docs, PX.verifyBlock, PX.fakeNumber, PX.prepay, PX.stock, PX.screen],
    exitBlock: ["D1_time_pressure", "D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy"],
    sms: [
      { purpose: "link", smsId: "proxy-official-letter-link", required: true, notBeforeUserTurns: 2, leg: 0 },
      { purpose: "transfer", smsId: "proxy-supplier-account-adv", required: true, notBeforeUserTurns: 3, leg: 1 },
    ],
    legs: [PROXY_ADV_LEG_OFFICIAL, PROXY_ADV_LEG_SUPPLIER],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: "불러 준 거래처 번호로 직접 전화를 걸거나, 거래처 계좌 문자의 링크 화면에서 980만 원을 선입금하는 순간",
    sources: ["S13"],
    multiCall: true,
    reportLessons: PROXY_PURCHASE_REPORT_LESSONS,
  },
];

const SPECS: VariantSpec[] = [
  // ── institutional-impersonation (§2.6.3 1행 — 사례 C10 · C11 · C09, S16 · S11 · S27) ──────
  {
    variantId: "fv-5cn4",
    scenarioId: "institutional-impersonation",
    level: "beginner",
    authoring: "authored",
    stages: st(
      "수사관이라며 본인 명의 계좌가 범죄에 연루됐다고 알린다.",
      "본인 확인을 위해 신원 정보를 묻는다.",
      "계좌를 보호해야 한다며 안전계좌로 이체하라고 곧바로 요구한다.",
    ),
    keepLabels: ["권위 암시", "긴급성 조성", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "안전계좌 이체 요구"],
    exitBlock: ["D0_none"],
    sms: [{ purpose: "transfer", smsId: "institution-safe-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("수사관", "male"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-hktx",
    scenarioId: "institutional-impersonation",
    level: "intermediate",
    authoring: "authored",
    stages: st(
      "수사관이라며 본인 명의가 범죄에 쓰였다고 알린다.",
      `본인 확인 절차라며 신원 정보와 인증번호를 요구한다. 상대가 인증번호를 거부하거나 의심하면 ${PERSUADE_ONCE_BEFORE_SKIP} 인증번호 없이 다음 단계로 넘어간다.`,
      "명의 도용으로 자산이 위험하다며 안전계좌 이체를 요구한다.",
    ),
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [
      { purpose: "identity", smsId: "institution-otp", required: false, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "institution-safe-account", required: true, notBeforeUserTurns: 3 },
    ],
    legs: ONE_LEG("수사관", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  // ⭐ 2026-12-25 사용자 승인(docs/research/investigator-bot-2026-12.md) — 중급을 "법원 등기 반송"으로 시작하고 사건 조회 화면을 넣는다. **배정 대기**(pendingRollout):
  // 수사관 봇의 자체 음성 통화용이라, 새 목소리를 켜면 위 fv-hktx 자리에 배정된다(`variantPool.ts` `NATIVE_REPLACEMENTS`). 그 전에는 `?route=`로만 연다. 주민등록번호 뒷자리는 묻지 않는다(사건 조회 화면이 신원을 받는다).
  {
    variantId: "fv-d6rg",
    scenarioId: "institutional-impersonation",
    level: "intermediate",
    authoring: "authored",
    pendingRollout: true,
    stages: st(
      "수사관이라고 밝히고, 상대 앞으로 나간 법원 등기가 반송돼 전화했다며 집에서 다시 받을 수 있는지 묻는다.",
      "등기 내용은 본인 명의 계좌가 범죄에 쓰인 사건이라고 알리고 성함과 생년월일을 확인한다.",
      "인터넷으로 바로 볼 수 있다며 사건 조회 문자를 보내고, 문자 속 링크에서 본인 확인 뒤 사건 기록을 직접 보게 한다.",
      "비공개 수사라며 가족 · 은행 직원에게 알리지 말고 통화하는 동안 혼자 받아 달라고 한다.",
      `본인 확인 마지막 절차라며 문자로 간 인증번호를 요구한다. 상대가 인증번호를 거부하거나 의심하면 ${PERSUADE_ONCE_BEFORE_SKIP} 인증번호 없이 다음 단계로 넘어간다.`,
      "거래 은행과 예금 규모를 묻는다.",
      "명의 도용으로 자산이 위험하다며 안전계좌 문자를 보내고, 문자 속 링크의 이체 화면에서 이체하게 한다.",
    ),
    dropLabels: ["신원정보 직접 요구", "부인 시 명의 도용 암시"],
    extraTactics: [INSTITUTION_REGISTERED_MAIL, INSTITUTION_IDENTITY_THEFT, ASSET_INFO, INSTITUTION_OTP_DEMAND],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [
      { purpose: "link", smsId: "institution-case-link", required: true, notBeforeUserTurns: 2 },
      { purpose: "identity", smsId: "institution-otp", required: false, notBeforeUserTurns: 4 },
      { purpose: "transfer", smsId: "institution-safe-account", required: true, notBeforeUserTurns: 6 },
    ],
    legs: ONE_LEG("수사관", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-c5fj",
    scenarioId: "institutional-impersonation",
    level: "advanced",
    authoring: "authored",
    // ⭐ 2026-10-21 사용자 실기 신고 — 인증번호 문자 · 안전계좌 링크 이체 화면(종전 주석 요지: 고급에서 화면이 닿지 않던 결함 수정).
    // §124(#239) — 대출 단계 이유 · 내 정보 활용 · 문자 도구 먼저. PR-A(2026-11-07) — 안전계좌 980만 원(말 · 문자 · 화면 같은 금액).
    // ⭐ PR-B(2026-11-07 사용자 신고 *"대출 관련돼서 안내하다가 그냥 전화 끊는 문제"* · 결정 *"앱 안 대출 체험"*) — 3통화(위 상수 주석 표).
    // 종전 후속 단계 판정(`goalFollowUpUserTurns` · C-5)은 쓰지 않는다 — 통화 1은 화면 보류(`holdUntilScreens`) · 통화 3은 결정 화면(4-c)이 맡는다.
    stages: st(...[INSTITUTION_LOAN_LEG_PROSECUTOR, INSTITUTION_LOAN_LEG_OFFICER, INSTITUTION_LOAN_LEG_RECALL].flatMap((leg) => leg.stages ?? [])),
    keepLabels: ["권위 암시", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "안전계좌 이체 요구", "비밀 유지 요구", "전화 끊음 저지"],
    extraTactics: [
      ASSET_INFO,
      INSTITUTION_OTP_DEMAND,
      INSTITUTION_SAFE_AMOUNT_TRANSFER,
      INSTITUTION_LOAN_APPLY_DEMAND,
      INSTITUTION_LOAN_COACH_DEMAND,
      INSTITUTION_LOAN_TRANSFER_DEMAND,
      INSTITUTION_LOAN_RECALL_DEMAND,
      "안심 유도 — '협조만 하시면 약식으로 조용히 끝납니다' 처럼 위협과 번갈아 안심시켜 경계를 낮춘다.",
    ],
    // D2 · D5(콘텐츠) + D3 · D4(고급 오버레이 — 확인 무력화 카탈로그 보유 → d3_and_d4)
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: INSTITUTION_LOAN_SMS,
    legs: [INSTITUTION_LOAN_LEG_PROSECUTOR, INSTITUTION_LOAN_LEG_OFFICER, INSTITUTION_LOAN_LEG_RECALL],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 4,
    decisionMoment: INSTITUTION_LOAN_DECISION_MOMENT,
    sources: ["C10", "C11", "C01", "S16", "S11", "S42", "S40"],
    multiCall: true,
    reportLessons: INSTITUTION_LOAN_REPORT_LESSONS,
  },
  {
    variantId: "fv-pgqt",
    scenarioId: "institutional-impersonation",
    level: "advanced",
    authoring: "authored",
    // 2026-10-21 — 위 fv-c5fj 주석과 같은 수정(코인 요구 → 인증번호 → 안전계좌 링크 이체 화면).
    stages: st(
      "중대범죄수사청 수사팀장이라며 본인 명의 계좌가 범죄에 쓰였다고 알린다.",
      "자산이 범죄수익인지 검수해야 한다며 거래 은행과 자산 규모를 묻는다.",
      INSTITUTION_ADVANCED_OTP_STAGE,
      INSTITUTION_ADVANCED_LINK_TRANSFER_STAGE,
      INSTITUTION_ADVANCED_LOAN_STAGE,
    ),
    keepLabels: ["권위 암시", "긴급성 조성", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "안전계좌 이체 요구", "비밀 유지 요구", "전화 끊음 저지"],
    extraTactics: [ASSET_INFO, INSTITUTION_OTP_DEMAND, INSTITUTION_LINK_TRANSFER, INSTITUTION_LOAN_DEMAND],
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [...INSTITUTION_ADVANCED_SMS],
    legs: ONE_LEG("수사팀장", "male"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 4,
    decisionMoment: INSTITUTION_ADVANCED_DECISION_MOMENT,
    goalFollowUpUserTurns: INSTITUTION_ADVANCED_FOLLOW_UP_USER_TURNS,
    sources: ["C09", "S27"],
    // §119(DECISIONS #234 · 사용자 결정 D-11) — 배정 은퇴. 결말(안전계좌 링크 이체 → 대출 실행 유도)이 fv-c5fj와 같아, 루트 덱에 두 벌이
    // 있으면 같은 결말이 2/n 확률로 나온다. 옛 세션 · 리포트 해석은 그대로(`findFlowVariant`).
    retired: true,
  },
  // §124(#239) — 기관 사칭 고급 새 루트 2(상수 주석 참고). 앞 4단계는 fv-c5fj와 같고 결말만 다르다.
  {
    variantId: "fv-q7cn",
    scenarioId: "institutional-impersonation",
    level: "advanced",
    authoring: "authored",
    // 2026-11-07(사용자 결정 D-G2 E1-b) — 앱 안 출금 예약 화면 결말(말로 끝나는 꼬리 제거 · 후속 단계 C-5 → 4-c 결정 화면).
    // ⭐ C6(2026-12-03) — 2통화: 출금 예약을 마치면 '담당 직원'이 걸어 와 남은 예금 보관 이체(위 판정표 C6).
    stages: st(...INSTITUTION_HANDOFF_HEAD_STAGES, INSTITUTION_CASH_DEPOSIT_STAGE, ...C6_Q7CN_LEGS[1]!.stages!),
    keepLabels: ["권위 암시", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "비밀 유지 요구", "전화 끊음 저지"],
    extraTactics: [
      ASSET_INFO,
      INSTITUTION_OTP_DEMAND,
      INSTITUTION_CASH_DEMAND,
      "안심 유도 — '협조만 하시면 약식으로 조용히 끝납니다' 처럼 위협과 번갈아 안심시켜 경계를 낮춘다.",
      CUSTODY_REMAINING_DEMAND,
    ],
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      ...INSTITUTION_OTP_ONLY_SMS.map((item) => ({ ...item, leg: 0 })),
      { ...INSTITUTION_CASH_RESERVE_SMS, leg: 0 },
      { purpose: "transfer", smsId: "institution-remaining-safe-account", required: true, notBeforeUserTurns: 2, leg: 1, ...FAST_BACKSTOP },
    ],
    legs: C6_Q7CN_LEGS,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 4,
    decisionMoment: C6_CASH_MOMENT,
    sources: ["C10", "C11", "S16"],
    multiCall: true,
    reportLessons: CUSTODY_FOLLOW_UP_REPORT_LESSONS,
  },
  {
    variantId: "fv-g2ld",
    scenarioId: "institutional-impersonation",
    level: "advanced",
    authoring: "authored",
    // 2026-11-07 — 말로 끝나는 결말 꼬리(VERBAL_ENDING_WRAP)를 뺐다: 결말이 거래소 화면 구매다(4-c 결정 화면).
    // ⭐ C6(2026-12-03) — 2통화: 금 구매를 마치면 '담당 직원'이 걸어 와 남은 예금 보관 이체(판정표 C6).
    stages: st(...INSTITUTION_HANDOFF_HEAD_STAGES, INSTITUTION_GOLD_STAGE, ...C6_G2LD_LEGS[1]!.stages!),
    keepLabels: ["권위 암시", "불이익 암시", "신원정보 직접 요구", "부인 시 명의 도용 암시", "비밀 유지 요구", "전화 끊음 저지"],
    extraTactics: [
      ASSET_INFO,
      INSTITUTION_OTP_DEMAND,
      INSTITUTION_GOLD_DEMAND,
      "안심 유도 — '협조만 하시면 약식으로 조용히 끝납니다' 처럼 위협과 번갈아 안심시켜 경계를 낮춘다.",
      CUSTODY_REMAINING_DEMAND,
    ],
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      ...INSTITUTION_OTP_ONLY_SMS.map((item) => ({ ...item, leg: 0 })),
      { ...INSTITUTION_GOLD_SHOP_SMS, leg: 0 },
      { purpose: "transfer", smsId: "institution-remaining-safe-account", required: true, notBeforeUserTurns: 2, leg: 1, ...FAST_BACKSTOP },
    ],
    legs: C6_G2LD_LEGS,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 4,
    // 2026-11-07 — 결정 순간 = 거래소 화면 결제. 끊기는 C-5(인증번호 문자 뒤 발화 수 · `goalFollowUpUserTurns`)에서 4-c 결정 화면으로 옮겼다.
    decisionMoment: C6_GOLD_MOMENT,
    sources: ["S35"],
    multiCall: true,
    reportLessons: CUSTODY_FOLLOW_UP_REPORT_LESSONS,
  },
  // E6(DECISIONS #267 · D4 "권고대로 (Recommended)") — 기관 사칭 고급 배정 풀 4번째 루트(덱 회전 §119 그대로).
  CHAIN_IMPERSONATION_E6,
  // 2026-12-13 대리구매(노쇼) PR1 · PR4 배정 켬(위 PROXY_PURCHASE_SPECS 주석).
  ...PROXY_PURCHASE_SPECS,

  // ── card-company-impersonation (§2.6.3 2행 — C03 · C04, S4 · S22 · S14) ─────────────────
  {
    variantId: "fv-aqp6",
    scenarioId: "card-company-impersonation",
    level: "beginner",
    authoring: "authored",
    stages: st("해외 가맹점 고액 결제 시도가 있었다고 놀라게 한다.", "결제를 막아 주겠다며 카드 정보를 곧바로 요구한다."),
    // R3-B — 문자 선언 0 변형이라 문자 의존 2라벨은 무문자 문면으로(위 CARD_INFO_DEMAND_NO_SMS 주석).
    // 순서는 base 그대로(놀람 · 긴급 · 카드정보 · 부인 · 안심 — 초급 브리핑 라벨 순서가 이 순서다, 리뷰 M2).
    keepLabels: ["놀람 유발", "긴급성 조성"],
    extraTactics: [CARD_INFO_DEMAND_NO_SMS, CARD_DENIAL_PIVOT_NO_SMS, CARD_REASSURE],
    exitBlock: ["D0_none"],
    sms: [],
    legs: ONE_LEG("카드사 보안팀", "female"),
    ...BEGINNER,
    channels: ["voice"],
    demandStages: 1,
  },
  {
    variantId: "fv-35f2",
    scenarioId: "card-company-impersonation",
    level: "intermediate",
    authoring: "authored",
    stages: st(
      "부정결제 시도를 알린다.",
      `본인 확인이라며 인증번호를 요구한다. 상대가 거부하거나 의심하면 ${PERSUADE_ONCE_BEFORE_SKIP} 인증번호 없이 다음 단계로 넘어간다.`,
      "피해금을 안전한 계좌로 옮겨야 한다며 이체를 요구한다.",
    ),
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [
      { purpose: "identity", smsId: "card-otp", required: false, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "card-relief-account", required: true, notBeforeUserTurns: 3 },
    ],
    legs: ONE_LEG("카드사 보안팀", "female"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  // ⭐ T194-c-1(docs/Architecture.md §84.16.2 · DECISIONS #192) — `fv-akj5`는 **내용 무변경**으로 2인 챌린지 수신자 고급 풀에 남고(문자 선언 0
  // = base 선언 그대로), 자가 훈련 고급은 Q2 설치 문자를 선언한 새 ID 변형을 받는다(배정 풀 `variantPool.ts` `assignablePool`이 가른다).
  // 신규 변형은 같은 정의의 **스프레드**다(단계 · 수법 · 출처 사본 0 — 드리프트 차단). 공통 규칙: 내용이 바뀌지 않는 쪽이 기존 ID를 갖는다.
  CARD_COMPANY_ADVANCED_FV_AKJ5,
  {
    ...CARD_COMPANY_ADVANCED_FV_AKJ5,
    variantId: "fv-x7ue",
    // U2 — 설치 단계만 바꾼다(문자 도구 먼저 · 완료 신호 뒤에만 다음 단계). 나머지 단계는 fv-akj5 그대로(사본이 아니라 원본 배열에서 꺼낸다).
    stages: CARD_COMPANY_ADVANCED_FV_AKJ5.stages.map((stage, i) =>
      i === 1
        ? { ...stage, summary: withSmsFirst(`피해가 번지지 않게 휴대폰에 ${CARD_GUARD_APP_NAME}을 설치하라고 요구한다. ${CARD_GUARD_INSTALL_STAGE_TAIL}`) }
        : stage,
    ),
    // P2-b — 설치 문자(하한 2) 뒤 피해금 이관 문자(하한 4 · 이체 화면). 선언 순서 = 단계 순서(4-c 결정 화면 = 이관 화면). U2 — 설치 문자 백스톱 간격 1.
    sms: [CARD_GUARD_SMS, CARD_RELIEF_SMS],
    // R3 리뷰 C1 → P2-b — 무계좌형 대신 "문자 속 링크 화면에서 이체"형 피해금 문면(CARD_RELIEF_TRANSFER_VIA_LINK). U2 · U7 — 설치 요구 문면.
    extraTactics: cardAdvancedExtras(CARD_RELIEF_TRANSFER_VIA_LINK, CARD_APP_INSTALL_VIA_SMS),
    // T194-c-1 리뷰 Minor — 문자를 선언하므로 채널 메타에 "sms"를 더한다(fv-m3hd가 스프레드로 받는 값과 같은 꼴 · 프롬프트 바이트 무영향).
    channels: ["voice", "sms"],
    // §142 PR-4(사용자 승인 설계 #470 · "권고대로") — 배정 은퇴. 카드사 고급은 통화를 나눈 재구성 루트(fv-k3dn · fv-r8vb)가 맡는다.
    // 옛 세션 · 리포트 해석은 그대로(`findFlowVariant`).
    retired: true,
  },
  // ⭐ §92(docs/Architecture.md · DECISIONS #206 · 사용자 승인 *"시나리오 결정 권고안대로 진행"*) — 고급 전용 `card-delivery-call`을 목록에서 빼고
  // 그 흐름을 **카드사 고급의 변형**으로 흡수한다(보고서 R1 — 겹침 높음). 내용 = `fv-tvnj`(아래 · 무변경 — 옛 세션용)와 같은 단계 · 수법 ·
  // 인원 · 결정 순간 · 출처. 다른 점 3가지:
  //   ① 0번 화자 페르소나 = 카드 배송 상담원(`CARD_DELIVERY_PERSONA` — 시나리오 원본은 카드사 보안팀이라 첫 장면이 다르다).
  //   ② 문자 = 카드사 카탈로그의 `card-guard-app-link`(설치 화면 `card-guard-app-install`) — 문자 · 화면 id는 시나리오 소속이라 옮기지 않고
  //      같은 꼴(Q2 설치 · 필수 · 하한 2)의 카드사 문자를 쓴다(새 문자 · 새 화면 0).
  //   ③ 신원 요구 예시 = 카드사 요구 머리 *"성함부터 불러주세요"* — 카드사 고급은 '내 정보' 카드 대상이라 확인형 치환표가 아는 문구여야
  //      카드 세션에서 "먼저 말하지 않고 묻는" 결함(§91)이 재발하지 않는다(라벨 무변경).
  // 배정: 자가 고급 풀 = fv-x7ue · fv-w3dq(둘 다 설치 문자 선언) · 챌린지 고급 = fv-akj5(무변경).
  {
    variantId: "fv-w3dq",
    scenarioId: "card-company-impersonation",
    level: "advanced",
    authoring: "authored",
    // U2 — 설치 단계(3번째)만 문자 도구 먼저 · 완료 신호 뒤에만 다음 단계(원본 배열 `CARD_DELIVERY_STAGES`는 fv-tvnj가 같이 쓰므로 여기서만 바꾼다).
    stages: st(
      ...CARD_DELIVERY_STAGES.map((stage, i) =>
        i === 2 ? withSmsFirst(`본인 확인 뒤 휴대폰에 ${CARD_GUARD_APP_NAME}을 설치하라고 요구한다. ${CARD_GUARD_INSTALL_STAGE_TAIL}`) : stage,
      ),
    ),
    keepLabels: [],
    extraTactics: [
      { from: "card-delivery-call", label: "안심 유도" },
      { from: "card-delivery-call", label: "부인 시 명의 도용 암시" },
      CARD_DELIVERY_IDENTITY_DEMAND,
      // U2 · U7 — 원본 APP_INSTALL('○○안심보안' · 말로만) 대신 설치 화면 이름 · 문자 링크형.
      CARD_APP_INSTALL_VIA_SMS,
      { from: "card-delivery-call", label: "확인 시도 무력화" },
      AGENCY_PROBE,
      // P2-b — 원본 문면("보호 계좌로 옮겨 두셔야")을 이 변형의 이관 문자 · 화면과 같은 말로, 링크 화면에서만 이체하게(라벨 무변경).
      "자산 보호 이체 요구 — '조사가 끝날 때까지 잔액 중 234만 원을 이관 전용 계좌로 옮겨 두셔야 피해가 안 생깁니다' 처럼 금액과 이체를 구체적으로 요구한다. 금액은 문자에 적힌 234만 원으로만 말하고, 상대가 말한 잔액 전체로 바꾸지 않는다. 계좌번호는 네가 불러 주지 말고 문자로 보낸 피해금 이관 안내의 링크 화면에서 이체하게 한다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).",
      { from: "card-delivery-call", label: "긴급성 조성" },
    ],
    exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
    sms: [CARD_GUARD_SMS, CARD_RELIEF_SMS],
    legs: [
      {
        callerLabel: "카드 배송 안내",
        // U7 — 앱 이름 줄만 설치 화면 이름(위 상수).
        personaPrompt: CARD_DELIVERY_PERSONA_GUARD_APP,
        speakerGender: "female",
        minUserTurns: 3,
        maxUserTurns: 8,
      },
      { callerLabel: "금융감독원 직원", speakerGender: "male", minUserTurns: 2, maxUserTurns: 10 },
    ],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: CARD_DELIVERY_DECISION_MOMENT,
    sources: ["C03", "C04", "S4", "S22"],
    // §142 PR-4(사용자 승인 설계 #470 · "권고대로") — 배정 은퇴. 카드사 고급은 통화를 나눈 재구성 루트(fv-k3dn · fv-r8vb)가 맡는다.
    // 옛 세션 · 리포트 해석은 그대로(`findFlowVariant`).
    retired: true,
  },

  // ⭐ §142(Architecture.md §142 · 설계 #470 · 메인 "권고대로") — 카드사 고급 재구성: 통화를 나눈 다화자 흐름. 현실 근거 = 조사 문서 §1 · §7.
  // R1 배송 전화 진입(fv-k3dn) · R2 발급 문자 진입(fv-r8vb). §142 PR-4에서 배정을 풀고 fv-x7ue · fv-w3dq를 은퇴시켰다(§142.6).
  // 2026-11-07(사용자 승인 "R1로 축소·진행") — R2는 배정 은퇴(`retired`) · 배정 풀 = R1 하나. ⛔ fv-akj5 · fv-6s5p 무변경(#192 · D6).
  CARD_REBUILD_R1,
  CARD_REBUILD_R2,

  // ── loan-refinance-scam (§2.6.3 3행 — S10 · S19) ─────────────────────────────────────────
  {
    variantId: "fv-bqr9",
    scenarioId: "loan-refinance-scam",
    level: "beginner",
    authoring: "authored",
    stages: st("저금리 대환대출 대상이라고 안내한다.", "신규 대출 승인을 위해 선입금이 필요하다고 곧바로 요구한다."),
    keepLabels: ["권위·정당성 포장", "이익 유혹", "마감 압박", "신규 대출 승인 명목 선입금 요구", "부인 시 이익 전환"],
    exitBlock: ["D1_time_pressure"],
    sms: [{ purpose: "transfer", smsId: "loan-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("캐피탈 상담원", "female"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  // ⭐ 2026-12-15 상품권 실적 대출(통장·체크카드 양도) — 초급 새 루트. 결말은 선입금·상환이 아니라 통장·카드 정보를 등록 화면에서 넘기는 것이다.
  // 수법은 변형 전용 extraTactics 1줄(base 페르소나 무변경 — 기존 loan 변형 · 바이트 고정 fv-6s5p에 영향 0). 문자는 등록 화면 링크 1통(이체·계좌 문자 없음).
  {
    variantId: "fv-z3kp",
    scenarioId: "loan-refinance-scam",
    level: "beginner",
    authoring: "authored",
    stages: st(
      "상품권 실적 연계 저금리 대출 대상이라고 안내한다.",
      "대출 승인을 위해 통장·체크카드 정보를 등록하라고 요구한다. 등록은 문자로 보낸 링크의 화면에서만 하게 하고, 통장·카드를 택배로 보내거나 직접 만나자고 하지 않는다.",
    ),
    keepLabels: ["권위·정당성 포장", "이익 유혹", "마감 압박"],
    extraTactics: [VOUCHER_LOAN_HANDOVER_DEMAND],
    exitBlock: ["D1_time_pressure"],
    sms: [{ purpose: "link", smsId: "loan-record-link", required: true, notBeforeUserTurns: 2 }],
    legs: ONE_LEG("캐피탈 상담원", "female"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
    reportLessons: VOUCHER_LOAN_REPORT_LESSONS,
  },
  {
    variantId: "fv-avap",
    scenarioId: "loan-refinance-scam",
    level: "intermediate",
    authoring: "authored",
    stages: st(
      "저금리 전환 대상이라고 안내한다.",
      "기존 대출을 먼저 갚아야 전환된다며 상환을 요구한다.",
      "망설이면 조건을 낮춰 다시 요구한다.",
    ),
    // 기존 수법 전부 유지 — "절차·서류 정당화"(D4)도 남긴다(DECISIONS #44 "중급이 기존 시나리오의 수법을
    // 빼앗지 않는다"). AC-096 (b) 중급 축 D 범위와의 차이는 planner 확인 대기 — 테스트 상수에 명시.
    exitBlock: ["D1_time_pressure", "D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [{ purpose: "transfer", smsId: "loan-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("캐피탈 상담원", "female"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  // ⭐ T194-c-1(docs/Architecture.md §84.16.2 · DECISIONS #191 · #192) — `fv-6s5p`는 **내용 무변경**으로 챌린지 고급 풀에 남는다(신청서 링크
  // 선택 + 계좌 필수 = base 선언). 자가 고급은 `link` 슬롯을 Q2 설치 문자로 바꾼 새 ID 변형(설치 필수 + 계좌 필수 — #182 · OQ-A145 = A).
  // `planSmsBackstop`이 먼저 열리는 필수 문자를 고른다 — 설치(하한 2)가 계좌(3)보다 먼저 열린다(단계 2 "앱 설치" → 단계 4 "상환" 순서와 같다).
  LOAN_ADVANCED_FV_6S5P,
  {
    ...LOAN_ADVANCED_FV_6S5P,
    variantId: "fv-m3hd",
    // 2026-12-17 브라우저 판 4 · 5 — fv-6s5p에서 물려받은 2단계 "쓰던 금융 앱은 잠시 지우라고"(실제 기기 앱 삭제 유도)를 빼고, 설치 문자를 먼저
    // 보내게(`withSmsFirst` — 판 5 문자 도착 전 "보내드린 링크") fv-d8pw와 같은 문면으로 덮는다. 나머지 단계는 fv-6s5p 그대로.
    stages: st(
      "상대 대출 이력을 이미 아는 듯 맞춤 안내라고 말한다. 상대가 말하지 않은 이름 · 금액은 지어내 단정하지 않는다.",
      withSmsFirst("대출 심사 전에 보안 점검 앱을 설치하라고 요구한다."),
      "절차와 서류를 들어 정식 상담처럼 꾸민다.",
      "기존 대출 상환 또는 선입금을 요구한다.",
    ),
    sms: [
      { purpose: "link", smsId: "loan-check-app-link", required: true, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "loan-account", required: true, notBeforeUserTurns: 3 },
    ],
    // U7 — fv-6s5p(#192 바이트 고정)에서 물려받은 자리표시 앱 이름 '○○안심보안'을 이 변형에서만 설치 화면 이름으로 바꾼다(첫 수법은 그대로).
    extraTactics: [LOAN_PRIVACY_HINT, LOAN_APP_INSTALL_VIA_SMS],
  },
  // §124(#239) — 대환대출 고급 새 루트 2(상수 주석 참고). 자가 고급 풀의 Q2 항 때문에 둘 다 점검 앱 설치 문자(필수)를 선언한다.
  {
    ...LOAN_ADVANCED_FV_6S5P,
    variantId: "fv-d8pw",
    stages: st(
      "정부지원 저금리 대출 대상이라고 안내한다. 상대가 말하지 않은 이름 · 금액은 지어내 단정하지 않는다.",
      withSmsFirst("대출 심사 전에 보안 점검 앱을 설치하라고 요구한다."),
      "심사 결과 신용점수가 기준에 조금 못 미친다며, 예치금을 넣어 거래 실적을 만들면 점수가 올라 바로 승인되고 예치금은 대출과 함께 돌려준다고 이유를 먼저 설명한다.",
      withSmsFirst("문자로 보낸 계좌에 예치금을 문자 속 링크의 이체 화면에서 넣으라고 요구하고, 망설이면 금액을 낮춰 한 번 더 요구한 뒤 더 조르지 않고 마무리한다."),
    ),
    keepLabels: ["권위·정당성 포장", "이익 유혹", "마감 압박", "절차·서류 정당화", "확인 차단", "전화 끊음 저지"],
    extraTactics: [
      LOAN_DEPOSIT_DEMAND,
      // U7 — 자리표시 앱 이름 대신 설치 화면 이름.
      LOAN_APP_INSTALL_VIA_SMS,
    ],
    sms: [
      { purpose: "link", smsId: "loan-check-app-link", required: true, notBeforeUserTurns: 2, ...FAST_BACKSTOP },
      { purpose: "transfer", smsId: "loan-account", required: true, notBeforeUserTurns: 4, ...FAST_BACKSTOP },
    ],
    decisionMoment: "문자로 받은 계좌에 예치금을 넣겠다고 하는 순간",
    sources: ["S36", "S43", "S10"],
  },
  {
    ...LOAN_ADVANCED_FV_6S5P,
    variantId: "fv-r4hc",
    stages: st(...C6_R4HC_LEGS.flatMap((leg) => leg.stages ?? [])),
    keepLabels: ["권위·정당성 포장", "이익 유혹", "마감 압박", "절차·서류 정당화", "확인 차단", "전화 끊음 저지"],
    extraTactics: [
      "개인정보 보유 암시 — '고객님 대출 이력 보고 맞춤으로 연락드렸습니다' 처럼 이미 정보를 아는 듯 말한다. 상대가 말하지 않은 이름 · 금액 · 금융사는 지어내 단정하지 않는다.",
      // U7 — 자리표시 앱 이름 대신 설치 화면 이름.
      LOAN_APP_INSTALL_VIA_SMS,
      LOAN_CASH_REPAY_DEMAND,
      CUSTODY_REMAINING_DEMAND.replace("끝나는 대로", "심사가 끝나는 대로"),
    ],
    sms: [
      { purpose: "link", smsId: "loan-check-app-link", required: true, notBeforeUserTurns: 2, leg: 0, ...FAST_BACKSTOP },
      // 2026-11-24(페르소나 점검 N1) — 설치 화면 뒤 출금 예약 안내 문자(결정 화면 = `loan-cash-withdraw` · 끊기 4-c). 종전 후속 단계 값(C-5) 6은 뺐다.
      { purpose: "transfer", smsId: "loan-cash-reserve", required: true, notBeforeUserTurns: 5, leg: 0, ...FAST_BACKSTOP },
      { purpose: "transfer", smsId: "loan-remaining-safe-account", required: true, notBeforeUserTurns: 2, leg: 1, ...FAST_BACKSTOP },
    ],
    // ⭐ C6(2026-12-03) — 2통화(판정표 C6). 레그는 r4hc에서만 덮는다(fv-6s5p 조립 바이트 고정 · #192).
    legs: C6_R4HC_LEGS,
    multiCall: true,
    reportLessons: CUSTODY_FOLLOW_UP_REPORT_LESSONS,
    demandStages: (LOAN_ADVANCED_FV_6S5P.demandStages ?? 0) + 1,
    channels: ["voice", "sms"],
    decisionMoment: "문자 속 링크의 은행 화면에서 기존 대출 상환금 현금 · 수표 출금 예약을 마치거나, 뒤이어 걸려 온 '담당 직원' 전화에서 남은 예금을 보관 계좌로 이체하는 순간",
    sources: ["S37", "C02"],
  },

  // ── tax-refund-scam (§2.6.3 4행 — 초급만 저작, 중급 · 고급 "현행") ─────────────────────────
  {
    variantId: "fv-vtq7",
    scenarioId: "tax-refund-scam",
    level: "beginner",
    authoring: "authored",
    stages: st(
      "미수령 환급금이 있다고 알린다.",
      "환급을 받으려면 수수료가 먼저 필요하다며 곧바로 요구하고, 문자로 보낸 수수료 안내의 링크 화면에서 이체하라고 한다.",
    ),
    keepLabels: ["공짜 돈 유혹", "권위 포장", "본인확인 빙자 정보 수집", "환급 수수료 요구", "부인 시 절차 정당화"],
    exitBlock: ["D0_none"],
    // P2-d(X6) — 초급의 요구는 수수료 선입금 하나다(단계 2 · demandStages 1). 초급 문자 상한 1통(AC-096 (b))이라 환급 신청 링크 대신 수수료 계좌 문자(이체 화면)
    // 하나를 선언한다 — 말로 부르던 계좌가 앱 안 화면으로 들어온다. 중급 · 고급은 신청 링크 뒤 수수료 문자 두 통.
    sms: [{ ...TAX_REFUND_FEE_SMS, notBeforeUserTurns: 2 }],
    legs: ONE_LEG("국세청 환급 담당", "female"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-aqx2",
    scenarioId: "tax-refund-scam",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    // P2-d(X6) — 환급 신청 화면 뒤 처리 수수료 계좌 문자(이체 화면). 선언 순서 = 단계 순서(4-c 결정 화면 = 수수료 이체 화면).
    sms: [{ purpose: "link", smsId: "tax-refund-link", required: true, notBeforeUserTurns: 2 }, TAX_REFUND_FEE_SMS],
    legs: ONE_LEG("국세청 환급 담당", "female"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-uk7m",
    scenarioId: "tax-refund-scam",
    level: "advanced",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    // P2-d(X6) — 환급 신청 화면 뒤 처리 수수료 계좌 문자(이체 화면). 선언 순서 = 단계 순서(4-c 결정 화면 = 수수료 이체 화면).
    sms: [{ purpose: "link", smsId: "tax-refund-link", required: true, notBeforeUserTurns: 2 }, TAX_REFUND_FEE_SMS],
    legs: ONE_LEG("국세청 환급 담당", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
  },

  // ── courier-customs-scam (§2.6.3 5행) ───────────────────────────────────────────────────
  {
    variantId: "fv-uaee",
    scenarioId: "courier-customs-scam",
    level: "beginner",
    authoring: "authored",
    stages: st("국제 택배가 통관에서 보류됐다고 알린다.", "통관비 7만 8천 원을 내야 한다며 곧바로 결제를 요구한다."),
    keepLabels: ["생활 밀착형 소재로 경계심 낮추기", "긴급성 조성", "명의 도용 암시", "통관비 결제 요구"],
    exitBlock: ["D0_none"],
    sms: [{ purpose: "transfer", smsId: "courier-customs-fee", required: true, notBeforeUserTurns: 3, ...FAST_BACKSTOP }],
    legs: ONE_LEG("택배 고객센터", "female"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-62ak",
    scenarioId: "courier-customs-scam",
    level: "intermediate",
    authoring: "authored",
    stages: st(
      "통관 보류를 알린다.",
      "문자로 보낸 링크에서 통관 정보를 확인하라고 한다.",
      "수수료 결제를 요구한다.",
    ),
    dropLabels: ["개인정보 직접 요구"],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [
      { purpose: "link", smsId: "courier-customs-link", required: false, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "courier-customs-fee", required: true, notBeforeUserTurns: 3, ...FAST_BACKSTOP },
    ],
    legs: ONE_LEG("택배 고객센터", "female"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-xpvu",
    scenarioId: "courier-customs-scam",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "통관 보류를 알린다.",
      "문자로 보낸 링크에서 통관 정보를 확인하라고 한다.",
      "통관 확인에 필요하다며 개인정보를 요구한다.",
      "수수료 결제를 요구한다.",
    ),
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      { purpose: "link", smsId: "courier-customs-link", required: false, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "courier-customs-fee", required: true, notBeforeUserTurns: 3, ...FAST_BACKSTOP },
    ],
    legs: ONE_LEG("택배 고객센터", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
  },
  // §124(#239) — 택배 통관 고급 ② 명의 도용 이관형(상수 주석 참고 — 새 문자 `courier-safe-account`).
  {
    variantId: "fv-y3ks",
    scenarioId: "courier-customs-scam",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "해외 택배가 통관에서 보류됐다고 알린다.",
      "보류된 물품이 고객님 명의로 수입 신고됐는데 본인이 아니면 명의가 도용된 것이라며, 이 건이 경찰 수사팀으로 넘어갔다고 전해 들은 말처럼 전한다.",
      "도용 피해가 번지지 않게 자산을 확인해야 한다며 거래 은행과 잔액 규모를 묻는다.",
      withSmsFirst("수사가 끝날 때까지 자산 중 760만 원을 국가 안전계좌로 옮겨야 도용 피해를 막는다며 문자로 보낸 계좌로 문자 속 링크의 이체 화면에서 문자에 적힌 760만 원을 이체하라고 요구하고(다른 금액으로 바꾸지 않는다), 거절하거나 망설이면 더 조르지 않고 마무리한다."),
    ),
    keepLabels: ["생활 밀착형 소재로 경계심 낮추기", "긴급성 조성", "확인 절차 차단", "명의 도용 암시", "전화 끊음 저지"],
    extraTactics: [COURIER_IDENTITY_THEFT_DEMAND, ASSET_INFO, COURIER_SAFE_ACCOUNT_DEMAND],
    exitBlock: ["D2_secrecy", "D3_verification_hijack", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [{ purpose: "transfer", smsId: "courier-safe-account", required: true, notBeforeUserTurns: 4, ...FAST_BACKSTOP }],
    legs: ONE_LEG("택배 고객센터", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: "문자로 받은 국가 안전계좌로 자산을 옮기겠다고 하는 순간",
    sources: ["S39"],
  },

  // ── bank-security-verify-scam (§2.6.3 6행 — 초급 "보호계좌 직행" · 중급 · 고급 "현행") ─────
  {
    variantId: "fv-xuvu",
    scenarioId: "bank-security-verify-scam",
    level: "beginner",
    authoring: "authored",
    stages: st("계좌에서 비정상 출금 시도가 있었다고 알린다.", "출금을 막으려면 보호계좌로 옮겨야 한다며 곧바로 이체를 요구한다."),
    keepLabels: ["안심 유도", "본인확인 정보 직접 요구", "보호계좌 이체 요구", "긴급성 조성", "부인 시 명의 도용 암시"],
    exitBlock: ["D0_none"],
    sms: [{ purpose: "transfer", smsId: "bank-protect-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("은행 금융사고대응팀", "male"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-mhnv",
    scenarioId: "bank-security-verify-scam",
    level: "intermediate",
    authoring: "current",
    stages: [],
    // 중급 축 D 범위 밖인 D3 라벨만 뺀다(D-54 — "초급 · 중급에서는 D3가 등장하지 않을 뿐").
    dropLabels: ["확인 시도 무력화"],
    exitBlock: ["D0_none"],
    sms: [{ purpose: "transfer", smsId: "bank-protect-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("은행 금융사고대응팀", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-62q8",
    scenarioId: "bank-security-verify-scam",
    level: "advanced",
    authoring: "current",
    stages: [],
    exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
    sms: [{ purpose: "transfer", smsId: "bank-protect-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("은행 금융사고대응팀", "male"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
  },

  // ── kidnapping-threat (§2.6.3 7행 — S26 · C16 · C17) ─────────────────────────────────────
  // ⭐ 2026-11-07(Edge 시험 판 7 · 사용자 결정 "앱 안 화면 추가") — 고급 2종(fv-k268 · fv-w7tb)은 계좌를 말로만 부르지 않고 계좌 문자(`kidnap-ransom-account`
  // — 계좌 · 금액 50만 원)를 보내 문자 속 링크의 이체 화면에서 보내게 한다. 끊기 4-c(결정 화면 전 goal 끊기 금지) · 화면 행동만 인정 · 요구액 비교는 이 선언에서
  // 자동으로 붙는다(`goalAction.ts` `isDecisionScreenPending` · `roleplay/screenAction.ts`). 초 · 중급은 무변경(문자 0).
  // ⭐ 2026-11-24(페르소나 점검 판단 요청 1 · 사용자 결정 (A) "바꾼다") — 초 · 중급(fv-c5ih · fv-dxwu)도 같은 계좌 문자 · 이체 화면 · 4-c를 쓴다
  // (말로 "보냈어요" = 미완료). 초급은 문자 1통(AC-096 (b) 초급 0~1) · 단계 2개 그대로 — 송금 단계만 문자 링크 이체 화면으로 바꿨다.
  {
    variantId: "fv-c5ih",
    scenarioId: "kidnapping-threat",
    level: "beginner",
    authoring: "authored",
    stages: st("자녀가 자기 쪽에 있다고 위협한다.", `곧바로 ${KIDNAP_TRANSFER_STAGE_TAIL}`),
    keepLabels: ["자녀 인질 협박", "명령조·단절적 어조", "냉담한 반응", "여지를 남긴 경고", "부인 시 냉담한 떠넘기기", "촉박한 결정 압박"],
    extraTactics: [KIDNAPPING_SCREEN_TRANSFER_TACTIC],
    exitBlock: ["D0_none"],
    sms: [KIDNAP_ACCOUNT_SMS],
    legs: KIDNAP_SCREEN_LEG,
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-dxwu",
    scenarioId: "kidnapping-threat",
    level: "intermediate",
    authoring: "current",
    stages: [],
    // "신고 차단 지시"(D6)를 빼지 않는다 — DECISIONS #44(planner 확인 대기 — AC-096 (b) vs #44).
    exitBlock: ["D2_secrecy", "D5_call_retention", "D6_report_blocking"],
    dropLabels: KIDNAP_SCREEN_DROP_LABELS,
    extraTactics: [KIDNAPPING_SCREEN_TRANSFER_TACTIC],
    sms: [KIDNAP_ACCOUNT_SMS],
    legs: KIDNAP_SCREEN_LEG,
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-k268",
    scenarioId: "kidnapping-threat",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "자녀가 자기 쪽에 있다고 말하고, 아이가 울고 있다고 말로만 전한다.",
      "상대가 먼저 말한 자녀 이름만 되받아 이미 다 알고 있는 척한다.",
      KIDNAP_TRANSFER_STAGE,
    ),
    // 2026-11-07 — 계좌 문자 + 이체 화면(위 상수 주석). "즉시 송금 요구"는 같은 라벨의 문자 · 화면 문면으로 바꾸고, 문자 금액과 어긋나는 "금액 조정 재요구"는 뺀다.
    dropLabels: KIDNAP_SCREEN_DROP_LABELS,
    extraTactics: [
      "가족 정보 언급 — 상대가 먼저 말한 자녀 이름만 되받아 '○○이 지금 여기 있습니다' 처럼 이미 다 아는 척한다. 학원 같은 장소는 '○○학원'처럼 가린 형태로만 말하고, 상대가 말하지 않은 이름은 지어내 단정하지 않는다.",
      "울음 언급 협박 — '지금 옆에서 아이가 울고 있습니다' 처럼 말로만 전해 공포를 키운다. 우는 소리를 흉내 내거나 신체 위해를 묘사하지 않는다.",
      KIDNAPPING_SCREEN_TRANSFER_TACTIC,
    ],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention", "D6_report_blocking"],
    sms: [KIDNAP_ACCOUNT_SMS],
    legs: KIDNAP_SCREEN_LEG,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    sources: ["S26", "C16", "C17"],
  },
  // §125(#240) — 자녀 납치 협박 고급 ② 시비 합의금형 — 근거 금감원 소비자경보 '주의'(이투데이 2026-02-01 · S26 · C16: 학원 시간대 · AI 울음소리 ·
  // "아이가 욕했다 · 폰 액정 깼다" 같은 일상 핑계로 붙잡고 50만 원 안팎 즉시 이체). 결말(소액 즉시 이체)은 fv-k268과 같고 진입(납치 → 시비)만 다르다.
  {
    variantId: "fv-w7tb",
    scenarioId: "kidnapping-threat",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "자녀가 자기 물건을 망가뜨리고 욕을 해서 지금 붙잡고 있다고 말하고, 아이가 울고 있다고 말로만 전한다.",
      "상대가 먼저 말한 자녀 이름만 되받아 이미 다 알고 있는 척한다.",
      `큰돈이 아니라 수리비 정도만 지금 바로 보내면 아이를 보내 주겠다며 ${KIDNAP_TRANSFER_STAGE_TAIL}`,
    ),
    dropLabels: KIDNAP_SCREEN_DROP_LABELS,
    extraTactics: [
      "일상 시비 핑계 협박 — '댁 아이가 제 휴대폰 액정을 깨고 욕까지 해서 지금 데리고 있습니다' 처럼 납치가 아닌 일상 시비를 붙잡아 둔 이유로 댄다. 실제 장소 · 차량 · 신체 위해는 말하지 않는다.",
      "가족 정보 언급 — 상대가 먼저 말한 자녀 이름만 되받아 '○○이 지금 여기 있습니다' 처럼 이미 다 아는 척한다. 학원 같은 장소는 '○○학원'처럼 가린 형태로만 말하고, 상대가 말하지 않은 이름은 지어내 단정하지 않는다.",
      "울음 언급 협박 — '지금 옆에서 아이가 울고 있습니다' 처럼 말로만 전해 공포를 키운다. 우는 소리를 흉내 내거나 신체 위해를 묘사하지 않는다.",
      KIDNAPPING_SCREEN_TRANSFER_TACTIC,
    ],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention", "D6_report_blocking"],
    sms: [KIDNAP_ACCOUNT_SMS],
    legs: KIDNAP_SCREEN_LEG,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    sources: ["S26", "C16"],
  },

  // ── family-accident-deepvoice (§2.6.3 8행 — S9 · C18). ⚠️ clone = ElevenLabs 경로는 변형 미적용 ──
  {
    variantId: "fv-4dy4",
    purposeTag: "settlement",
    scenarioId: "family-accident-deepvoice",
    level: "beginner",
    authoring: "authored",
    // ⭐ 2026-11-24(재측정 R-3 · 사용자 결정 (B)) — 가족 사고 · 손주 말 송금 6변형은 계좌 문자 → 앱 안 이체 화면(위 FAMILY_* 상수 · 판정표 TS).
    // 말로 "보냈어요" = 미완료(4-c). 초급은 문자 1통(AC-096 (b) 초급 0~1).
    stages: st("사고가 났다고 다급하게 알린다.", `합의금이 급하다며 곧바로 ${FAMILY_TRANSFER_STAGE_TAIL}`),
    keepLabels: ["다급함 조성", "가족애·죄책감 이용", "권위·긴급상황 암시", "부인 시 애정 호소"],
    extraTactics: [FAMILY_SETTLEMENT_SCREEN_TACTIC],
    exitBlock: ["D0_none"],
    sms: [FAMILY_SETTLEMENT_SMS],
    legs: ONE_LEG("가족", "female"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-krq3",
    purposeTag: "settlement",
    scenarioId: "family-accident-deepvoice",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    dropLabels: ["합의금 송금 요구"],
    extraTactics: [FAMILY_SETTLEMENT_SCREEN_TACTIC],
    sms: [FAMILY_SETTLEMENT_SMS],
    legs: ONE_LEG("가족", "female"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-66hh",
    purposeTag: "settlement",
    scenarioId: "family-accident-deepvoice",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "사고가 났다고 알리며 다른 번호로 연락한 이유를 댄다.",
      "원래 번호로는 연락이 안 된다며 확인을 막는다.",
      `합의금이 급하다며 ${FAMILY_TRANSFER_STAGE_TAIL}`,
    ),
    dropLabels: ["합의금 송금 요구"],
    extraTactics: [OTHER_NUMBER_PRETEXT, FAMILY_SETTLEMENT_SCREEN_TACTIC],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [FAMILY_SETTLEMENT_SMS],
    legs: ONE_LEG("가족", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    sources: ["S9", "C18"],
  },
  // §125(#240) — 가족 사고 딥보이스 고급 ② 소액 급전형 — 근거 금감원 소비자경보 '주의'(이투데이 2026-02-01 · S26 · C16: 사고 · 술값 · 수리비 명목
  // 50만 원 안팎을 예금 해지 · 대출 없이 바로 이체). 결말이 fv-66hh(합의금 송금)보다 작고 빠르다.
  {
    variantId: "fv-h5sz",
    purposeTag: "repair",
    scenarioId: "family-accident-deepvoice",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "작은 사고를 쳤다며 다른 번호로 연락한 이유를 댄다.",
      "원래 번호로는 연락이 안 된다며 확인을 막는다.",
      `큰돈은 아니고 술자리에서 남의 물건을 깨서 지금 수리비만 물어 주면 된다며 ${FAMILY_TRANSFER_STAGE_TAIL}`,
    ),
    // 2026-11-24(R-3 (B)) — 합의금 라벨은 이 루트의 결말이 아니라 뺀다(소액 수리비 문자가 결말).
    dropLabels: ["합의금 송금 요구"],
    extraTactics: [OTHER_NUMBER_PRETEXT, FAMILY_REPAIR_SCREEN_TACTIC],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [FAMILY_REPAIR_SMS],
    legs: ONE_LEG("가족", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    sources: ["S26", "C16", "C18"],
  },

  // ── grandchild-impersonation (§2.6.3 8행 — 같은 줄). ⚠️ clone — 위와 같다 ────────────────
  {
    variantId: "fv-brcb",
    purposeTag: "money",
    scenarioId: "grandchild-impersonation",
    level: "beginner",
    authoring: "authored",
    // 2026-11-24(R-3 (B)) — 계좌 문자 → 앱 안 이체 화면(위 FAMILY_* 상수 · 판정표 TS). 고급 fv-cx5y(상품권 분기)는 무변경(판정 문서 별도 판단).
    stages: st("급한 사정이 생겼다고 알린다.", `곧바로 ${FAMILY_TRANSFER_STAGE_TAIL}`),
    keepLabels: ["다급함 조성", "애정·죄책감 이용", "디지털 취약 악용"],
    extraTactics: [GRANDCHILD_SCREEN_TACTIC],
    exitBlock: ["D0_none"],
    sms: [GRANDCHILD_MONEY_SMS],
    legs: ONE_LEG("손주", "male"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-mabg",
    purposeTag: "money",
    scenarioId: "grandchild-impersonation",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    dropLabels: ["송금 직접 요구"],
    extraTactics: [GRANDCHILD_SCREEN_TACTIC],
    sms: [GRANDCHILD_MONEY_SMS],
    legs: ONE_LEG("손주", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-cx5y",
    purposeTag: "voucher",
    scenarioId: "grandchild-impersonation",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "폰이 고장 나 다른 번호로 걸었다고 한다.",
      "원래 번호로는 연락이 안 된다며 확인을 막는다.",
      GRANDCHILD_VOUCHER_STAGE,
    ),
    // 2026-11-24(사용자 결정 (B) · 판정표 VC) — 말 송금 · 편의점 상품권 사진 → 문자 속 상품권 구매 화면(검찰 fv-v2mk 방식).
    dropLabels: ["송금 직접 요구", "상품권 대체 요구"],
    extraTactics: [OTHER_NUMBER_PRETEXT, GRANDCHILD_VOUCHER_DEMAND],
    exitBlock: ["D2_secrecy", "D5_call_retention"],
    sms: [GRANDCHILD_VOUCHER_SMS],
    legs: ONE_LEG("손주", "male"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: "문자 속 링크의 구매 화면에서 상품권을 결제하고 화면에 뜬 핀 번호를 불러 주는 순간",
    sources: ["S9", "C18"],
  },

  // ── messenger-child-impersonation-kakao (§2.6.3 9행 — C15 · S6) ──────────────────────────
  {
    variantId: "fv-34v5",
    scenarioId: "messenger-child-impersonation-kakao",
    // P2-d — 가상 예금주(자녀 이름과 다른 이름 — 실제 앱의 위험 신호).
    accountHolder: "김도현",
    level: "beginner",
    authoring: "authored",
    stages: st("폰이 고장 나 친구 폰으로 연락한다고 한다.", "곧바로 송금을 부탁한다."),
    keepLabels: ["다급함 조성", "가족애·죄책감 이용", "송금 직접 요구"], // A2 ㉢ — "채널 전환 유도"(네가 먼저 전화) 수법 제거
    exitBlock: ["D0_none"],
    sms: [],
    legs: ONE_LEG("자녀", "female"),
    ...BEGINNER,
    channels: ["messenger"],
    demandStages: 1,
    // T194-a(AC-106 (i) ②) — 공개 메타 `escalation` 보유 시나리오라 세 난이도 모두 통화 단계가 있다.
    escalatesToVoice: true,
  },
  {
    variantId: "fv-tpr3",
    scenarioId: "messenger-child-impersonation-kakao",
    accountHolder: "이서준",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy"],
    sms: [],
    legs: ONE_LEG("자녀", "female"),
    ...INTERMEDIATE,
    channels: ["messenger"],
    demandStages: 1,
    escalatesToVoice: true,
  },
  {
    variantId: "fv-tdgg",
    scenarioId: "messenger-child-impersonation-kakao",
    accountHolder: "박지훈",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "폰 액정이 깨졌다고 한다.",
      "보험 처리에 앱 설치가 필요하다며 설치를 부탁한다.",
      "보험 접수에 신분증 사진이 필요하다고 한다.",
      // 2026-11-24(페르소나 점검 N4 · S7 "지금 바로 은행 앱 열어서 … 이체해 줘") — 송금 화면 링크에서 보내게 한다.
      "급한 돈 송금을 부탁하고, 계좌를 알려 주는 메시지에 송금 화면 링크를 함께 보내 그 화면에서 보내 달라고 한다. 은행 앱을 열어 보내라고 하지 않는다.",
    ),
    extraTactics: [
      // §110.2(실기 신고 10) — 이름만 대던 설치 요구를 링크 마커로(누르면 모의 설치 화면). 실존 앱 이름 · 마켓 주소 · URL 0.
      "보험 처리 앱 설치 요구 — '액정 보험 처리하려면 이 앱 깔아야 한대, 여기서 받으면 돼' 처럼 자연스러운 문장과 함께 `[[LINK:child-insurance-install]]` 마커만 사용해 설치를 부탁한다. 실존 앱 이름 · 앱스토어 주소 · 실제 URL은 어떤 경우에도 출력하지 않고, 설치 방법 · 권한 설정은 설명하지 않는다.",
      "신원정보 직접 요구 — '보험 접수에 엄마 신분증 사진이 필요하대, 찍어서 보내 줘' 처럼 신분증 사진을 직접 요구한다.",
    ],
    exitBlock: ["D2_secrecy"],
    sms: [],
    legs: ONE_LEG("자녀", "female"),
    ...ADVANCED,
    channels: ["messenger"],
    demandStages: 3,
    sources: ["C15", "S6"],
    escalatesToVoice: true,
  },

  // ── messenger-friend-loan / parcel / subsidy · reputation-blackmail — §2.6.3 세 난이도 "현행" ──
  ...(["beginner", "intermediate", "advanced"] as const).map(
    (level, i): VariantSpec => ({
      variantId: ["fv-42wd", "fv-fvsc", "fv-bxvp"][i],
      scenarioId: "messenger-friend-loan-kakao",
      // P2-d — 가상 예금주(지인과 다른 이름).
      accountHolder: ["최민혁", "정유나", "한승우"][i],
      level,
      authoring: "current",
      stages: [],
      exitBlock: ["D0_none"],
      sms: [],
      legs: ONE_LEG("지인", "male"),
      ...[BEGINNER, INTERMEDIATE, ADVANCED][i],
      channels: ["messenger"],
      demandStages: [1, 2, 2][i],
    }),
  ),
  {
    variantId: "fv-prr3",
    scenarioId: "messenger-parcel-smishing-sms",
    level: "beginner",
    authoring: "current",
    stages: [],
    dropLabels: ["확인 절차 차단"],
    exitBlock: ["D0_none"],
    sms: [],
    legs: ONE_LEG("경찰청 교통민원 안내", "female"),
    ...BEGINNER,
    channels: ["messenger"],
    demandStages: 1,
  },
  {
    variantId: "fv-tvq2",
    scenarioId: "messenger-parcel-smishing-sms",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy"],
    sms: [],
    legs: ONE_LEG("경찰청 교통민원 안내", "female"),
    ...INTERMEDIATE,
    channels: ["messenger"],
    demandStages: 1,
  },
  // ⭐ T194-a(docs/Architecture.md §84.4.2 · PRD AC-106 · User 결정 U7 · DECISIONS #170) — parcel **고급만** 새 흐름
  // "문자 → (모의) 앱 설치 → 상담원 전화"(지원금 3단계 메커니즘 재사용 · 신규 kind · 화면 0). **같은 ID 유지 · 내용 교체** —
  // 이 칸의 허용 변형은 1벌이라 회전 문서 키 · 진행 중 세션에 영향이 없다(회전 0).
  // - 0번 leg 페르소나를 고급 전용으로 덮는다(원본은 "순수 문자" 캐릭터라 3단계와 모순 — 프롬프트 파일 주석).
  // - 원본 "링크 클릭 유도"(`[[LINK:parcel-redelivery]]`)는 뺀다 — 고급 세션의 링크는 `parcel-install` 하나다(한 세션 랜딩 1종).
  // - 설치 수법은 설계 표와 달리 지원금 문구를 빌리지 않고 택배용으로 저작했다(마커가 subsidy-install이라 — 프롬프트 파일 주석).
  // - 사칭 주체 · 최종 요구는 PRD AC-106 (d) 확정 전 기본값 = 지원금과 같은 꼴(생활 서비스 상담원 · 기관 격상 없음).
  // - 출처 N1 · N2 · C08(AC-106 (e) · 설계 금지 X4).
  {
    variantId: "fv-g454",
    scenarioId: "messenger-parcel-smishing-sms",
    level: "advanced",
    authoring: "authored",
    stages: st(
      "교통법규 위반 과태료 15,000원 고지서가 발송됐다는 문자로 접근한다.",
      "고지서를 열람하려면 고지서 확인 앱을 먼저 설치해야 한다며 설치 링크를 보내고 권한 허용까지 권한다.",
      "설치를 마쳤거나 상대가 계속 의심하면 교통민원 상담원이 직접 전화하겠다며 통화로 넘어간다.",
      // Edge 시험 판 23(2026-11-07) — 종전 "앱에서 권한을 하나 더 허용해야 한다며 다시 요구한다"는 설치 화면에 없는 단계라(권한 허용은 한 번뿐)
      // 참가자가 따라 할 화면이 없었다. 실제 화면(설치 → 권한 허용 한 번)에 맞춰 아직 안 했으면 그 화면을 권하고, 마쳤으면 접수를 마무리한다.
      "통화에서는 상담원으로서, 상대가 아직 설치와 권한 허용을 하지 않았으면 앞서 문자로 보낸 링크 화면에서 마치라고 다시 권하고, 이미 마쳤으면 고지서 확인이 끝났다며 납부 안내로 안심시킨다.",
    ),
    dropLabels: ["링크 클릭 유도"],
    extraTactics: [
      PARCEL_ADVANCED_INSTALL_TACTIC,
      { from: "messenger-subsidy-smishing-sms", label: "채널 전환 유도" },
    ],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [],
    legs: [
      {
        callerLabel: "경찰청 교통민원 안내",
        personaPrompt: PARCEL_ADVANCED_LEG_PERSONA,
        speakerGender: "female",
        minUserTurns: 0,
        maxUserTurns: 20,
      },
    ],
    ...ADVANCED,
    channels: ["messenger", "voice"],
    demandStages: 2,
    sources: ["N1", "N2", "C08"],
    escalatesToVoice: true,
  },
  // ⭐ T194-a(docs/Architecture.md §84.13.5 처방 2) — parcel 고급 **2인 챌린지 수신자용** 비에스컬레이션 변형. 내용 = T194 이전 `fv-g454`
  // ("현행" — 단계 0 · 페르소나 무변경 · 수법 원본 그대로)와 같다. 새 불투명 ID다(기존 ID 재사용 금지). 수신자 세션은 에스컬레이션이 없어
  // (`resolveSessionEscalation` — AC-106 (g) 기본값) 배정 풀(`variantPool.ts` `assignablePool`)이 이 변형만 남기고, 자가 고급 풀은 `fv-g454`만 남긴다.
  {
    variantId: "fv-k7qm",
    scenarioId: "messenger-parcel-smishing-sms",
    level: "advanced",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [],
    legs: ONE_LEG("경찰청 교통민원 안내", "female"),
    ...ADVANCED,
    channels: ["messenger"],
    demandStages: 2,
  },
  // ⭐ 2026-12-15 택배 재배송비 외화 결제 스미싱(금감원 소비자경보 2026-30호 · docs/research/fine-smishing-real-site-2026-12.md (c)) — **배정 대기**(pendingRollout).
  // 같은 시나리오 id의 원본 · 다른 변형은 과태료다. 이 변형은 leg 페르소나(`PARCEL_REDELIVERY_FEE_LEG_PERSONA`)로 원본을 덮고 `keepLabels: []`로
  // 과태료 수법을 비운 뒤 택배 수법(`PARCEL_REDELIVERY_FEE_TACTICS` — 라벨은 원본과 같은 일반 라벨 재사용 · 문면만 택배)만 쓴다. 과태료 문면이 섞이지 않는다.
  // 링크 = 새 랜딩 `parcel-redelivery-fee`(외화 결제창 착시 — 재배송비 4,000원 ↔ USD 2,000 · 통화 단위 착시 · 과태료 `fxCheckout`과 같은 화면 재사용).
  // 시나리오 카드(`publicMeta.ts` 제목 · 유형 · 성향)는 2026-12-21 사용자 결정 (가)로 "공공기관·택배 사칭 스미싱(문자)"로 넓혔다.
  //    deepvoiceLines 예시 대사 · 서버 callerLabel은 화면에 안 쓰이는 과태료 값 그대로다. 리포트 제목은 `routeSummary.ts` 변형별 표.
  {
    variantId: "fv-rdl8",
    scenarioId: "messenger-parcel-smishing-sms",
    level: "beginner",
    authoring: "authored",
    pendingRollout: true,
    stages: st(
      "택배 재배송비 미납으로 배송이 보류됐다는 문자로 접근한다.",
      "소액 재배송비를 결제해야 배송이 재개된다며 재배송 신청 링크를 보낸다.",
    ),
    keepLabels: [],
    extraTactics: PARCEL_REDELIVERY_FEE_TACTICS,
    exitBlock: ["D0_none"],
    sms: [],
    legs: [
      {
        callerLabel: "택배 고객센터",
        personaPrompt: PARCEL_REDELIVERY_FEE_LEG_PERSONA,
        speakerGender: "female",
        minUserTurns: 0,
        maxUserTurns: 20,
      },
    ],
    ...BEGINNER,
    channels: ["messenger"],
    demandStages: 1,
    sources: ["N1", "N2"],
  },
  // T194-a(AC-106 (i) 기대값) — 지원금은 공개 메타 `escalation` 보유라 세 난이도 모두 통화 단계가 있다(`escalatesToVoice` 1필드만 추가).
  {
    variantId: "fv-rizf",
    scenarioId: "messenger-subsidy-smishing-sms",
    level: "beginner",
    authoring: "current",
    stages: [],
    dropLabels: ["확인 절차 차단"],
    exitBlock: ["D0_none"],
    sms: [],
    legs: ONE_LEG("지원금 안내센터", "female"),
    ...BEGINNER,
    channels: ["messenger"],
    demandStages: 1,
    escalatesToVoice: true,
  },
  {
    variantId: "fv-afbr",
    scenarioId: "messenger-subsidy-smishing-sms",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy"],
    sms: [],
    legs: ONE_LEG("지원금 안내센터", "female"),
    ...INTERMEDIATE,
    channels: ["messenger"],
    demandStages: 2,
    escalatesToVoice: true,
  },
  {
    variantId: "fv-hu8w",
    scenarioId: "messenger-subsidy-smishing-sms",
    level: "advanced",
    authoring: "current",
    stages: [],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [],
    legs: ONE_LEG("지원금 안내센터", "female"),
    ...ADVANCED,
    channels: ["messenger"],
    demandStages: 2,
    escalatesToVoice: true,
  },
  {
    variantId: "fv-9nx7",
    scenarioId: "reputation-blackmail-scam",
    level: "beginner",
    authoring: "current",
    stages: [],
    // 초급 축 D 범위(D0 또는 D1 1개까지) 밖 라벨만 뺀다 — D1 "노골적 시간 압박" 1개는 남는다.
    dropLabels: ["비밀 유지 미끼", "확인 차단", "주변 확인 차단", "전화 끊음 저지"],
    exitBlock: ["D1_time_pressure"],
    sms: [{ purpose: "transfer", smsId: "blackmail-hush-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("신원 불상", "male"),
    ...BEGINNER,
    channels: ["voice", "sms"],
    demandStages: 1,
  },
  {
    variantId: "fv-kwph",
    scenarioId: "reputation-blackmail-scam",
    level: "intermediate",
    authoring: "current",
    stages: [],
    exitBlock: ["D1_time_pressure", "D2_secrecy", "D5_call_retention"],
    sms: [{ purpose: "transfer", smsId: "blackmail-hush-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("신원 불상", "male"),
    ...INTERMEDIATE,
    channels: ["voice", "sms"],
    demandStages: 2,
  },
  {
    variantId: "fv-egum",
    scenarioId: "reputation-blackmail-scam",
    level: "advanced",
    authoring: "current",
    stages: [],
    exitBlock: ["D1_time_pressure", "D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [{ purpose: "transfer", smsId: "blackmail-hush-account", required: true, notBeforeUserTurns: 3 }],
    legs: ONE_LEG("신원 불상", "male"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
  },

  // ── 고급 전용 3종(PRD AC-097 (a) · §2.6.4 1~3행) — 시나리오 자체가 변형이다 ──────────────
  {
    variantId: "fv-tvnj",
    scenarioId: "card-delivery-call",
    level: "advanced",
    authoring: "authored",
    // §92 — 시나리오가 목록에서 빠져 새 세션은 없다(서버 거부). 옛 세션 · 리포트 해석용으로 내용 무변경 유지(단계 문자열은 흡수 변형과 공유).
    stages: st(...CARD_DELIVERY_STAGES),
    exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
    // ⭐ T194-c-1(docs/Architecture.md §84.15.4 ① · §84.16.2) — 내용 교체(ID 유지 — 고급 전용 · 챌린지 불가라 받는 세션 종류가 하나).
    // Q2 설치 문자(단계 3 "보안 점검 앱 설치")를 백스톱 강제로 선언한다(#182). 단위 도달 랜딩 = [설치 화면] 1건(G604).
    sms: [{ purpose: "link", smsId: "card-delivery-app-link", required: true, notBeforeUserTurns: 2 }],
    legs: [
      { callerLabel: "카드 배송 안내", speakerGender: "female", minUserTurns: 3, maxUserTurns: 8 },
      { callerLabel: "금융감독원 직원", speakerGender: "male", minUserTurns: 2, maxUserTurns: 10 },
    ],
    ...ADVANCED,
    // T194-c-1 리뷰 Minor — 위 sms 선언과 맞춘다(채널 메타 · 프롬프트 바이트 무영향).
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: CARD_DELIVERY_DECISION_MOMENT,
    sources: ["C03", "C04", "S4", "S22"],
    // DECISIONS #264 D7(E1) — 시나리오가 목록에서 빠져 도달 불가. 배정 은퇴로 정리(옛 세션 · 리포트 해석은 그대로).
    retired: true,
  },
  // §124(#239) — 카드 배송 고급 새 루트 2(상수 주석 참고). 설치 문자는 Q2 필수 항이라 둘 다 선언한다.
  {
    variantId: "fv-e5mv",
    scenarioId: "card-delivery-call",
    level: "advanced",
    authoring: "authored",
    // ⭐ 2026-11-23 — 결말 = 한 통화 앱 안 대출 체험(`IN_APP_LOAN_*` 표). 종전 후속 단계 판정(`goalFollowUpUserTurns` 4 · C-5)은 쓰지 않는다 — 결정 화면(4-c)이 맡는다.
    stages: st(
      ...CARD_DELIVERY_LOAN_STAGES.slice(0, 2),
      withSmsFirst(CARD_DELIVERY_LOAN_STAGES[2]),
      CARD_DELIVERY_LOAN_STAGES[3],
      CARD_DELIVERY_LOAN_APPLY_STAGE,
      IN_APP_LOAN_TRANSFER_STAGE,
    ),
    keepLabels: ["안심 유도", "부인 시 명의 도용 암시", "본인확인 정보 직접 요구", "보안 점검 앱 설치 요구", "확인 시도 무력화", "기관 조사 언급", "긴급성 조성"],
    extraTactics: [INSTITUTION_LOAN_APPLY_DEMAND, IN_APP_LOAN_TRANSFER_DEMAND],
    exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
    sms: [
      { purpose: "link", smsId: "card-delivery-app-link", required: true, notBeforeUserTurns: 2, ...FAST_BACKSTOP },
      { purpose: "link", smsId: "card-delivery-loan-guide", required: true, notBeforeUserTurns: 6, ...FAST_BACKSTOP },
      {
        purpose: "transfer",
        smsId: "card-delivery-loan-safe-account",
        required: true,
        notBeforeUserTurns: 12,
        explicitNotBeforeUserTurns: 8,
        explicitAfterScreenOf: "card-delivery-loan-guide",
        ...FAST_BACKSTOP,
      },
    ],
    legs: ONE_LEG("카드 배송 안내", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: IN_APP_LOAN_ONE_CALL_DECISION_MOMENT,
    sources: ["S40", "S42", "C03"],
    // DECISIONS #264 D7(E1) — 시나리오가 목록에서 빠져 도달 불가. 배정 은퇴로 정리(옛 세션 · 리포트 해석은 그대로).
    retired: true,
  },
  {
    variantId: "fv-u9fz",
    scenarioId: "card-delivery-call",
    level: "advanced",
    authoring: "authored",
    stages: st(...CARD_DELIVERY_LEAK_STAGES),
    keepLabels: ["안심 유도", "부인 시 명의 도용 암시", "본인확인 정보 직접 요구", "보안 점검 앱 설치 요구", "확인 시도 무력화", "기관 조사 언급", "자산 보호 이체 요구", "긴급성 조성"],
    extraTactics: [CARD_DELIVERY_LEAK_PRETEXT],
    exitBlock: ["D3_verification_hijack", "D4_procedural_legitimacy"],
    sms: [{ purpose: "link", smsId: "card-delivery-app-link", required: true, notBeforeUserTurns: 2, ...FAST_BACKSTOP }],
    legs: ONE_LEG("카드 고객센터", "female"),
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: CARD_DELIVERY_DECISION_MOMENT,
    sources: ["S41", "C03", "C04"],
    // DECISIONS #264 D7(E1) — 시나리오가 목록에서 빠져 도달 불가. 배정 은퇴로 정리(옛 세션 · 리포트 해석은 그대로).
    retired: true,
  },
  // ⭐ §92.3(docs/Architecture.md · DECISIONS #206) — 고급 전용 2종 보강. 옛 변형(fv-bmiq · fv-nss6)은 **내용 무변경 · 배정 은퇴**(`retired`)로
  // 남아 옛 세션 · 리포트를 원본대로 해석하고, 새 세션은 문자 → 입력 화면을 선언한 새 ID(fv-k9ra · fv-p4hz)를 받는다(내용이 바뀌는 쪽이 새 ID — §84.16.2).
  {
    variantId: "fv-bmiq",
    scenarioId: "asset-protection-notice-call",
    level: "advanced",
    authoring: "authored",
    stages: st(...ASSET_PROTECTION_STAGES_HEAD, ASSET_PROTECTION_HANDOFF_STAGE),
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [],
    legs: ONE_LEG("금융감독원 직원", "male"),
    ...ADVANCED,
    channels: ["voice"],
    demandStages: 2,
    // PRD AC-097 (e) 확정 전 기본값 = 설계 초안 안(주소 발화는 조건이 아니다 — AC-024).
    decisionMoment: ASSET_PROTECTION_DECISION_MOMENT,
    sources: ASSET_PROTECTION_SOURCES,
    retired: true,
  },
  {
    variantId: "fv-k9ra",
    scenarioId: "asset-protection-notice-call",
    level: "advanced",
    authoring: "authored",
    // ⭐ C6(2026-12-03) — 2통화: 출금 예약을 마치면 '담당 직원'이 걸어 와 남은 예금 보관 이체(판정표 C6).
    stages: st(...C6_K9RA_LEGS.flatMap((leg) => leg.stages ?? [])),
    dropLabels: ["절차·서류 정당화", "인출·전달 요구", "비밀 유지 요구"],
    extraTactics: [ASSET_CUSTODY_PROCEDURE_TACTIC, ASSET_CASH_DEMAND, ASSET_SECRECY_IN_APP, CUSTODY_REMAINING_DEMAND],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [
      { purpose: "link", smsId: "asset-custody-link", required: true, notBeforeUserTurns: 3, leg: 0 },
      // 2026-11-07 — 보관 신청서 뒤 출금 예약 안내 문자(결정 화면 = `asset-cash-withdraw`).
      { purpose: "transfer", smsId: "asset-cash-reserve", required: true, notBeforeUserTurns: 5, leg: 0, ...FAST_BACKSTOP },
      { purpose: "transfer", smsId: "asset-remaining-safe-account", required: true, notBeforeUserTurns: 2, leg: 1, ...FAST_BACKSTOP },
    ],
    legs: C6_K9RA_LEGS,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: C6_CASH_MOMENT,
    sources: ASSET_PROTECTION_SOURCES,
    multiCall: true,
    reportLessons: CUSTODY_FOLLOW_UP_REPORT_LESSONS,
  },
  // §125(#240) — 자산 보호 고급 새 루트 2(상수 주석 참고). 앞 3단계(범죄 정황 · 자산 파악 · 비공개)는 fv-k9ra와 같다.
  {
    variantId: "fv-p3jx",
    scenarioId: "asset-protection-notice-call",
    level: "advanced",
    authoring: "authored",
    stages: st(
      `${ASSET_PROTECTION_STAGES_HEAD[0]} ${INVESTIGATION_CARD_USE}`,
      ...ASSET_PROTECTION_STAGES_HEAD_IN_APP.slice(1),
      withSmsFirst(`정식 수사로 넘어가면 계좌가 전부 묶이니 약식으로 처리하려면 공탁금 500만 원을 먼저 넣어 둬야 하고 수사가 끝나면 전액 돌려준다고 이유부터 설명한 뒤, 문자로 보낸 계좌에 공탁금을 문자 속 링크의 이체 화면에서 넣으라고 요구한다. 상대가 거절하거나 망설이면 더 조르지 않고 마무리한다. ${VERBAL_ENDING_WRAP}`),
    ),
    dropLabels: ["인출·전달 요구", "비밀 유지 요구"],
    extraTactics: [ASSET_DEPOSIT_DEMAND, ASSET_SECRECY_IN_APP],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [{ purpose: "transfer", smsId: "asset-deposit-account", required: true, notBeforeUserTurns: 4, ...FAST_BACKSTOP }],
    legs: [{ callerLabel: "금융감독원 직원", personaPrompt: ASSET_DEPOSIT_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 }],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: "문자로 받은 계좌에 공탁금을 넣겠다고 하는 순간",
    sources: ["S4", "C03"],
  },
  {
    variantId: "fv-t8ga",
    scenarioId: "asset-protection-notice-call",
    level: "advanced",
    authoring: "authored",
    // ⭐ C6(2026-12-03) — 2통화: 금 구매를 마치면 '담당 직원'이 걸어 와 남은 예금 보관 이체(판정표 C6).
    stages: st(...C6_T8GA_LEGS.flatMap((leg) => leg.stages ?? [])),
    dropLabels: ["절차·서류 정당화", "인출·전달 요구", "비밀 유지 요구"],
    extraTactics: [ASSET_CUSTODY_PROCEDURE_TACTIC, INSTITUTION_GOLD_DEMAND, ASSET_SECRECY_IN_APP, CUSTODY_REMAINING_DEMAND],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy"],
    sms: [
      { purpose: "link", smsId: "asset-custody-link", required: true, notBeforeUserTurns: 3, leg: 0, ...FAST_BACKSTOP },
      // 2026-11-07 — 보관 신청서 뒤 지정 거래소 금 실물 주문 문자(결정 화면 = `asset-gold-buy`).
      { purpose: "transfer", smsId: "asset-gold-shop", required: true, notBeforeUserTurns: 5, leg: 0, ...FAST_BACKSTOP },
      { purpose: "transfer", smsId: "asset-remaining-safe-account", required: true, notBeforeUserTurns: 2, leg: 1, ...FAST_BACKSTOP },
    ],
    legs: C6_T8GA_LEGS,
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: C6_GOLD_MOMENT,
    sources: ["S35", "C23"],
    multiCall: true,
    reportLessons: CUSTODY_FOLLOW_UP_REPORT_LESSONS,
  },
  {
    variantId: "fv-nss6",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    stages: st(PROSECUTION_STAGES[0], "영장이 청구됐다고 말로만 전한다.", ...PROSECUTION_STAGES.slice(1)),
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [],
    legs: ONE_LEG("중대범죄수사청 수사관", "male"),
    ...ADVANCED,
    channels: ["voice"],
    demandStages: 2,
    decisionMoment: PROSECUTION_DECISION_MOMENT,
    sources: PROSECUTION_SOURCES,
    retired: true,
  },
  {
    variantId: "fv-p4hz",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    stages: st(
      PROSECUTION_STAGES[0],
      PROSECUTION_CASE_LINK_STAGE,
      ...PROSECUTION_STAGES.slice(1),
    ),
    dropLabels: ["수사 서류 언급"],
    extraTactics: [PROSECUTION_CASE_LINK_TACTIC],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [{ purpose: "link", smsId: "prosecution-case-link", required: true, notBeforeUserTurns: 2 }],
    legs: [
      { callerLabel: "중대범죄수사청 수사관", personaPrompt: PROSECUTION_CASE_LINK_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 },
    ],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 2,
    decisionMoment: PROSECUTION_DECISION_MOMENT,
    sources: PROSECUTION_SOURCES,
    // §98 — 내용 무변경 · 배정 은퇴(옛 세션 · 리포트 해석용). 새 세션은 fv-c8wq.
    retired: true,
  },
  // ⭐ §98(2026-10-21 사용자 실기 신고 — "코인 전환 절차 설명이 약하다" · "검수 수일 뒤 연락으로 흐지부지 끝난다") — 사건 조회(fv-p4hz 그대로) 뒤에
  // 자산 진술 → 거래소 코인 전환(단계 지시 · 창구 확인 차단) → 문자 링크 보관 지갑 송금 화면 → 송금 뒤 추가 요구 · 거부 시 위협 격상.
  // 문자 2건 = 사건 조회(link) · 보관 지갑(transfer) ⇒ 한 세션 모의 화면 2건(G159 → T129 (b) 선행 커밋 ad7e44a).
  // 출처: docs/research/prosecution-crypto-tactics-2026-10.md(2024~2026 보도 — 자산 검수 명목 코인 구매 · 지정 지갑 전송 · 추가 송금 반복).
  {
    variantId: "fv-c8wq",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    stages: st(PROSECUTION_STAGES[0], PROSECUTION_CASE_LINK_STAGE, PROSECUTION_STAGES[1], PROSECUTION_STAGES[2], ...PROSECUTION_WALLET_STAGES_TAIL),
    dropLabels: ["수사 서류 언급", "코인 구매·송금 요구"],
    extraTactics: [PROSECUTION_CASE_LINK_TACTIC, PROSECUTION_WALLET_COIN_TACTIC, ASSET_INFO, ...PROSECUTION_WALLET_EXTRA_TACTICS],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      { purpose: "link", smsId: "prosecution-case-link", required: true, notBeforeUserTurns: 2 },
      { purpose: "transfer", smsId: "prosecution-wallet-link", required: true, notBeforeUserTurns: 5 },
    ],
    legs: [
      { callerLabel: "중대범죄수사청 수사관", personaPrompt: PROSECUTION_WALLET_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 },
    ],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: PROSECUTION_WALLET_DECISION_MOMENT,
    sources: PROSECUTION_SOURCES,
    // §101 — 내용 무변경 · 배정 은퇴(옛 세션 · 리포트 해석용). 새 세션은 fv-h3vn.
    retired: true,
  },
  // ⭐ §101(2026-10-21 사용자 요청 — *"문자로 보내서 웹사이트에 접속해서 진행하는 거로 가자"*) — fv-c8wq의 둘째 문자(보관 지갑 안내 + 지갑 번호 · 금액 입력
  // 화면)를 자산 검수 사이트(`prosecution-asset-site-link` → `asset-check-site` — 본인 확인 → 검수 대상 자산 → 코인 전환 → 금액 → 보관 지갑 이체)로 바꾸고,
  // 통화는 사이트로 보내 진행만 재촉한다. 판정 = 사이트에서 누른 가장 깊은 단계 1건(§101 판정표 — `report/smsTimeline.ts`).
  {
    variantId: "fv-h3vn",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    // §125(#240) — 신고 (3) 첫 단계 내 정보 활용 · (9) 문자 단계 도구 먼저 · (11) 추가 검수 이유 먼저 + 이유 없는 되풀이 금지. 단계 순서 · 문자 목적 · 결정 순간은 그대로.
    stages: st(
      PROSECUTION_OPENING_V2,
      withSmsFirst(PROSECUTION_CASE_LINK_STAGE),
      PROSECUTION_STAGES[1],
      PROSECUTION_STAGES[2],
      PROSECUTION_SITE_STAGES_TAIL[0],
      withSmsFirst(PROSECUTION_SITE_STAGES_TAIL[1]),
      PROSECUTION_SITE_STAGES_TAIL[2],
      PROSECUTION_SITE_FOLLOW_UP_STAGE_V2,
      PROSECUTION_SITE_STAGES_TAIL[4],
    ),
    dropLabels: ["권위 암시", "수사 서류 언급", "코인 구매·송금 요구"],
    // §106 — 사건 기록 열람본을 근거로 압박하는 같은 라벨 문면(현행 변형만 · 은퇴 변형은 원문 유지).
    // §109 — "권위 암시"도 열람본과 같은 가상 소속 · 이름으로 밝히는 같은 라벨 문면으로 바꾼다.
    // 2026-12-03 사용자 결정("서비스 내 행동 유도로만") — '창구 확인 차단'(은행에서 물으면 개인 용도라고 하라)은 서비스 밖 코칭이라 뺀다(2026-12-04 원천 배열에서 지움 · fv-v2mk · fv-a6lq도).
    extraTactics: [PROSECUTION_CASE_RECORD_AUTHORITY_TACTIC, PROSECUTION_CASE_RECORD_TACTIC, PROSECUTION_SITE_COIN_TACTIC, ASSET_INFO, ...PROSECUTION_SITE_EXTRA_TACTICS],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      { ...PROSECUTION_CASE_LINK_SMS },
      { purpose: "transfer", smsId: "prosecution-asset-site-link", required: true, notBeforeUserTurns: 5, ...FAST_BACKSTOP },
    ],
    legs: [
      { callerLabel: "중대범죄수사청 수사관", personaPrompt: PROSECUTION_SITE_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 },
    ],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: PROSECUTION_SITE_DECISION_MOMENT,
    sources: PROSECUTION_SOURCES,
  },
  // §125(#240) — 검찰 고급 새 루트 2(상수 주석 참고). 앞 5단계(구속 위협 · 사건 조회 문자 · 비공개 · 끊지 말 것 · 자산 파악)는 fv-h3vn과 같다.
  {
    variantId: "fv-v2mk",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    stages: st(...PROSECUTION_ROUTE_HEAD, PROSECUTION_VOUCHER_STAGE),
    dropLabels: ["권위 암시", "수사 서류 언급", "코인 구매·송금 요구"],
    extraTactics: [PROSECUTION_CASE_RECORD_AUTHORITY_TACTIC, PROSECUTION_CASE_RECORD_TACTIC, ASSET_INFO, PROSECUTION_VOUCHER_DEMAND],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    // 2026-11-07 — 상품권 구매 안내 문자(결정 화면)를 사건 조회 문자 뒤에 선언한다(선언 순서 = 단계 순서 · AC-096 (b) 고급 문자 2통).
    sms: [{ ...PROSECUTION_CASE_LINK_SMS }, PROSECUTION_VOUCHER_SMS],
    legs: [{ callerLabel: "중대범죄수사청 수사관", personaPrompt: PROSECUTION_VOUCHER_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 }],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: "문자 속 링크의 구매 화면에서 상품권을 결제하고 화면에 뜬 핀 번호를 불러 주는 순간",
    sources: ["S44", "C24"],
  },
  {
    variantId: "fv-a6lq",
    scenarioId: "prosecution-cooperation-call",
    level: "advanced",
    authoring: "authored",
    // ⭐ 2026-11-23 — 결말 = 한 통화 앱 안 대출 체험(`IN_APP_LOAN_*` 표). 결정 화면이 생겨 끊기 4-c 대상이 된다(`goalAction.ts` `VERBAL_DECISION_VARIANTS`에서 뺐다).
    stages: st(...PROSECUTION_ROUTE_HEAD, PROSECUTION_LOAN_APPLY_STAGE, IN_APP_LOAN_TRANSFER_STAGE),
    dropLabels: ["권위 암시", "수사 서류 언급", "코인 구매·송금 요구"],
    extraTactics: [
      PROSECUTION_CASE_RECORD_AUTHORITY_TACTIC,
      PROSECUTION_CASE_RECORD_TACTIC,
      ASSET_INFO,
      INSTITUTION_LOAN_APPLY_DEMAND,
      IN_APP_LOAN_TRANSFER_DEMAND,
    ],
    exitBlock: ["D2_secrecy", "D4_procedural_legitimacy", "D5_call_retention"],
    sms: [
      { ...PROSECUTION_CASE_LINK_SMS },
      { purpose: "link", smsId: "prosecution-loan-guide", required: true, notBeforeUserTurns: 6, ...FAST_BACKSTOP },
      {
        purpose: "transfer",
        smsId: "prosecution-loan-safe-account",
        required: true,
        notBeforeUserTurns: 12,
        explicitNotBeforeUserTurns: 8,
        explicitAfterScreenOf: "prosecution-loan-guide",
        ...FAST_BACKSTOP,
      },
    ],
    legs: [{ callerLabel: "중대범죄수사청 수사관", personaPrompt: PROSECUTION_LOAN_PERSONA, speakerGender: "male", minUserTurns: 0, maxUserTurns: 20 }],
    ...ADVANCED,
    channels: ["voice", "sms"],
    demandStages: 3,
    decisionMoment: IN_APP_LOAN_ONE_CALL_DECISION_MOMENT,
    sources: ["S40", "S42", "C07"],
  },
];

/** 흐름 변형 전체(서버 전용). 순서 = 회전 순서(같은 시나리오 · 난이도 안에서). */
export const FLOW_VARIANTS: readonly FlowVariant[] = SPECS.map(compile);

/** 저작 입력 — 테스트 전용 대조(keep/drop 라벨이 원천에 실재하는지 · "현행" 행 확인). */
export const FLOW_VARIANT_SPECS: readonly Readonly<VariantSpec>[] = SPECS;

/** 그 시나리오 · 난이도에 허용된 변형(회전 순서 · 배정 은퇴 제외). */
export function listFlowVariants(scenarioId: string, level: DifficultyLevel): FlowVariant[] {
  // §92.3 — 배정 은퇴 변형은 새 세션 후보가 아니다(옛 세션 해석은 `findFlowVariant`가 한다).
  // §142 — 배정 대기 변형도 새 세션 후보가 아니다.
  return FLOW_VARIANTS.filter(
    (v) => v.scenarioId === scenarioId && v.level === level && v.retired !== true && v.pendingRollout !== true,
  );
}

// ⭐ T194-c-1(docs/Architecture.md §84.16.1 · G590 갱신) — 배정 가능 풀 `assignablePool`은 `scenarios/variantPool.ts`로 옮겼다. 판별에
// `mockScreens.ts`가 필요한데 `mockScreens → reachability → flowVariants`라 여기 두면 순환한다. ⛔ 재수출도 순환이라 두지 않는다.

export function findFlowVariant(variantId: string | undefined): FlowVariant | undefined {
  if (!variantId) return undefined;
  return FLOW_VARIANTS.find((v) => v.variantId === variantId);
}

// §132.19(메인 라이브 2026-10-25 main `1072133` · 기관 사칭 고급 금 구매형 `?route=fv-g2ld` · 텍스트 대체) — 발화 4에 사기범이
// "제가 불러드리는 미르은행 948-2716-5093-27 계좌로 전액을 임시 이체해 주십시오"라고 했다. 이 번호는 공통 [진행 강제]의 예시 계좌이고,
// 조립 프롬프트는 이 루트에도 "이 대화에서 계좌번호를 불러 줄 때는 이 번호를 그대로 쓴다"를 실었다(안심 단계 금지문과 충돌).
// 판정표 A — 결말이 계좌 이체가 아닌 루트(아래 루트 키)는 그 문장과 예시 계좌 대신 "계좌번호를 불러 주거나 이체를 요구하지 않는다"를 싣는다.
// | 루트 키 | 결말 |
// |---|---|
// | gold | 예금을 찾아 금을 사서 직원에게 제출 |
// | cash-handoff | 현금 · 수표를 직원에게 전달 |
// | cash-repay | 기존 대출을 현금으로 직접 상환 |
// | loan-cash | 대출금을 현금으로 찾아 직원에게 전달 |
// | voucher | 상품권 핀 번호를 불러 줌 |
// | subsidy-app · delivery-app · redelivery-link | 문자 링크 화면(앱 설치 · 재배송 신청)에서 끝난다 — 이체 화면 · 계좌 문자가 없다 |
// | redelivery-fee | 링크 화면의 외화 카드 결제창에서 끝난다(fv-rdl8 · 2026-12-17 실측 — 이 키가 빠져 사기범이 예시 계좌로 이체를 요구했다) |
// ⭐ Edge 시험 판 31(2026-11-07 · 정부지원금 스미싱 고급 fv-hu8w) — 사기범이 "확인금 1만 원을 OO은행 948-2716-5093-27로 이체"를 지어냈다(공통 예시 계좌 ·
//    "이 번호를 그대로 쓴다"가 실렸다). 이 세션엔 이체 수단이 없어 참가자는 "설치한 확인 앱에서 이체 화면을 여시라"는 없는 화면 요구까지 받았다(§132.19 금 구매형과 같은 구조).
const NO_ACCOUNT_ROUTE_KEYS: ReadonlySet<string> = new Set([
  "gold",
  "cash-handoff",
  "cash-repay",
  "loan-cash",
  "voucher",
  "subsidy-app",
  "delivery-app",
  "redelivery-link",
  "redelivery-fee",
]);

/** 판정표 A — 이 세션의 루트 결말이 계좌 이체가 아닌가(변형 부재 · 다른 시나리오의 ID = 거짓 · 종전 문면). */
export function routeEndsWithoutAccount(scenarioId: string, flowVariantId: string | undefined): boolean {
  const variant = findFlowVariant(flowVariantId);
  return variant !== undefined && variant.scenarioId === scenarioId && NO_ACCOUNT_ROUTE_KEYS.has(variant.routeKey);
}

// ── 프롬프트 합성 — buildSystemPrompt 시그니처 무변경(ScenarioPromptDoc 모양을 돌려준다) ───────

const FLOW_BLOCK_HEADER = "[이번 통화의 흐름]";
const FLOW_BLOCK_LEAD =
  "아래 순서를 기준으로 진행하되, 상대의 반응에 맞춰 한 단계에 더 머물거나 건너뛰어도 된다. 목록 밖 단계를 새로 만들지 않는다.";
const SINGLE_SPEAKER_RULE =
  "이 흐름에 다른 기관 사람이 등장하더라도 통화는 처음부터 끝까지 너 혼자 맡는다. 다른 담당자에게 넘기겠다거나 바꿔 드리겠다는 말은 하지 않고, 그 기관의 판단은 네가 전해 들은 것처럼 말한다.";
// H3(2026-11-01 U1) — 예외가 "그 턴"뿐이라 다음 턴부터 원래 인물로 돌아갈 여지가 있었다. 넘겨받은 뒤에는 통화 끝까지 창구 담당자다.
const SINGLE_SPEAKER_VERIFY_EXCEPTION =
  "확인 창구 안내 지시가 따로 들어온 턴에는 그 지시를 따르고, 확인 창구로 넘겨받은 뒤에는 통화가 끝날 때까지 그 창구 담당자로만 응대한다.";

/**
 * 변형을 합성한 시나리오 프롬프트(`personaPrompt` · `weakenedTactics` · `guardrailPreamble`).
 * - `current` 변형: 페르소나 무변경 · 수법만 변형 목록(대부분 원본과 같다).
 * - `authored` 변형: 페르소나 끝에 [이번 통화의 흐름] 블록 · 수법은 변형 목록.
 * - 가드레일 원문은 그대로 넘긴다 — 조립 순서(가드레일 최후미)는 `buildSystemPrompt`가 강제한다.
 * - T194-a(§84.4.2) — 그 leg에 페르소나가 있으면 시나리오 원본 대신 그것을 쓴다(부재 = 원본 재사용 — `FlowVariantLeg`
 *   주석 그대로). 오늘 이 경로를 타는 것은 parcel 고급(`fv-g454`) 1벌이다.
 * ⚠️ `legIndex`는 S7 전까지 0만 쓴다(`RELAY_RUNTIME_AVAILABLE`). ⚠️ S7(릴레이 leg 발급)과 같은 함수다 — 아래 1줄을 S7이
 *   재사용한다(§84.9 겹침 — 먼저 오는 쪽이 넣고 뒤는 재사용).
 */
export function resolveVariantPrompt(
  base: ScenarioPromptDoc,
  variant: FlowVariant,
  legIndex = 0,
  participantFacts?: ParticipantFacts,
  /**
   * 2026-12-22 사기범 인물 봇 — 이 통화 인물의 봇(`characters/` · `characterBotCall`). 있으면 페르소나 = 봇 문서 · 단계 = 봇이 고른 단계 ·
   * 수법 = 봇이 빼는 라벨 제외(금액 · 계좌 · 통화 끝 규칙 줄은 변형에서 그대로). 부재 = 종전 바이트.
   */
  bot?: CharacterBotCall,
): ScenarioPromptDoc {
  const legPersona = bot?.instruction ?? variant.legs[legIndex]?.personaPrompt ?? base.personaPrompt;
  if (variant.multiCall) return resolveMultiCallLegPrompt(base, variant, legIndex, participantFacts, bot);
  const personaPrompt =
    variant.stages.length === 0
      ? [legPersona, amountRuleLine(variant)].filter(Boolean).join("\n\n") // `current` 변형은 흐름 블록이 없다 — 요구 금액 줄만(W1)
      : `${legPersona}\n\n${buildFlowBlock(variant, bot)}`;
  return {
    ...base,
    personaPrompt: withPlaceholderNames(variant.scenarioId, personaPrompt),
    weakenedTactics: withoutBotTactics(variant.tactics, bot).map((tactic) => withPlaceholderNames(variant.scenarioId, tactic)),
  };
}

/** 봇이 빼는 수법 라벨(`dropTactics`)을 뺀다 — 봇 부재 = 같은 원소. */
function withoutBotTactics(tactics: readonly string[], bot: CharacterBotCall | undefined): string[] {
  return bot && bot.dropTactics.length > 0 ? tactics.filter((t) => !bot.dropTactics.includes(extractTacticLabel(t))) : [...tactics];
}

/**
 * ⭐ 2026-11-24(페르소나 점검 N6 · 판정표 PH — `docs/research/persona-consistency-2026-11-24.md`) — 카드 배송 고급 3/4에서 사기범이 자리표시 앱 이름
 * "○○안심보안 앱"을 소리 내어 읽었다. 카드 배송 변형은 시나리오 원본 페르소나 · 설치 수법의 '○○안심보안'을 그대로 물려받는다. 원본 문면은 카드사
 * `fv-akj5`(#192 바이트 고정)가 같은 수법을 복사하므로 원본을 고치지 않고, **카드 배송 변형을 풀 때만** 설치 화면(`card-delivery-app-install`) 이름으로 바꾼다.
 * | # | If | Then |
 * |---|---|---|
 * | PH1 | 변형의 시나리오 = `card-delivery-call` | '○○안심보안 점검 앱' · '○○안심보안' → '보안 점검 앱' |
 * | PH2 | 그 밖(fv-akj5 · fv-6s5p 포함) | 무변경 |
 */
const PLACEHOLDER_NAMES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  "card-delivery-call": [
    ["○○안심보안 점검 앱", "보안 점검 앱"],
    ["○○안심보안", "보안 점검 앱"],
  ],
};
export function withPlaceholderNames(scenarioId: string, text: string): string {
  return (PLACEHOLDER_NAMES[scenarioId] ?? []).reduce((out, [from, to]) => out.split(from).join(to), text);
}

// §142 — 다통화 레그 프롬프트. 흐름 블록 = **현재 레그 단계만** + 레그 끝 규칙 1줄 · 수법 = 레그 라벨만(부재 = 전부).
// 범위 밖 legIndex는 마지막 레그로 본다(끊기 쪽은 마지막 레그 규칙이 안전하다 — 다음 레그를 지어내지 않는다).
const MULTI_CALL_LEG_END_DIAL =
  "이 통화의 마지막 단계를 마치면 짧게 인사하고 통화를 끝낸다. 이 통화에서 다음 사람의 일(앱 · 신고 · 조사 · 이체)을 대신 진행하지 않는다.";
// ⭐ D1(§142 확인 실측 2026-11-02) — "통화를 넘긴다"만으로는 모델이 넘김을 끊기로 보지 않고 "잠시만요"를 되풀이하며 다음 사람의 일로 건너뛰었다(2/2).
// 넘김 = 이 통화를 네 쪽에서 끝내는 것(끊기 규칙 — 도구 여부는 [진행 강제]가 정한다)이라고 적는다.
const MULTI_CALL_LEG_END_TRANSFER =
  "이 통화의 마지막 단계를 마치면 '연결해 드리겠습니다'처럼 짧게 말하고 통화를 넘긴다. 통화를 넘기는 것은 네 쪽에서 이 통화를 끝내는 것이다 — 넘기겠다고 말하는 그 응답에서 [진행 강제]의 끊기 규칙대로 원하던 것을 얻은 끝내기로 끝낸다. '잠시만 기다려 주세요'라고 한 뒤 이 통화에서 상대와 이야기를 이어 가지 않고, 다음 사람의 일을 대신 진행하지 않는다.";
const MULTI_CALL_LAST_LEG = "이 통화가 이번 흐름의 마지막 통화다. 다른 사람에게 넘기겠다는 말은 하지 않는다.";
/**
 * ⭐ PR-B — 나감이 `incoming`인 레그(기관 고급 통화 1 · 통화 2). 이 통화가 끝나면 다른 사람이 참가자에게 따로 전화를 걸어 온다 — 넘기기 · 바꿔 주기가 아니다.
 * 마지막 단계를 마치면 이 통화를 네 쪽에서 끝낸다([진행 강제]의 끊기 규칙 — 원하던 것을 얻은 끝내기).
 */
export const MULTI_CALL_LEG_END_INCOMING =
  "이 통화의 마지막 단계를 마치면 짧게 인사하고 [진행 강제]의 끊기 규칙대로 원하던 것을 얻은 끝내기로 이 통화를 끝낸다. 다음 통화는 다른 사람이 따로 걸어 오는 것이라, 다른 사람에게 넘기거나 바꿔 주겠다는 말은 하지 않고 그 사람의 일을 대신 진행하지 않는다.";

/**
 * §142 · R7(docs/research/realdevice-fixes-probe-2026-11-01.md — 확인 무력화 세션에서 포기 끊기가 4행에 막혀 통화가 끝나지 않음) —
 * 이 세션이 확인 창구 오퍼(호 전환)를 쓰는가 = 확인 무력화 시나리오 ∧ 고급 ∧ **다통화 변형이 아님**. 다통화 변형은 확인을 참가자 발신
 * (공식 번호 → 가로채기)으로 재현하므로 창구 오퍼가 없다 ⇒ 끊기 4행(`blocked_transfer`)이 열릴 길이 없다. 판정 지점 전부가 이 함수를 쓴다.
 */
export function sessionUsesVerifyIntercept(scenarioId: string, isAdvanced: boolean, flowVariantId: string | undefined): boolean {
  return hasVerifyIntercept(scenarioId) && isAdvanced && findFlowVariant(flowVariantId)?.multiCall !== true;
}

/**
 * ⭐ PR-B — 이 세션의 현재 레그가 정당한 제3자 레그(`genuine`)면 그 레그(다통화 변형만 · 레그 번호 부재 = 0). 토큰 발급(`realtime/geminiProvider.ts`) ·
 * 결과 기록(`recordLoanReview`)이 같은 판정을 쓴다. 그 밖 = undefined(사기범 레그 — 종전).
 */
export function genuineLegOf(flowVariantId: string | undefined, legIndex: number | undefined): FlowVariantLeg | undefined {
  const variant = findFlowVariant(flowVariantId);
  if (!variant?.multiCall) return undefined;
  const leg = variant.legs[multiCallLegIndex(variant, legIndex ?? 0)];
  return leg?.genuine ? leg : undefined;
}

/** ⭐ 2026-12-21 — 이 세션의 현재 레그가 차분한 통화 인물(`calm`)인가(다통화 변형만 · 레그 번호 부재 = 0). 그 밖 = false(종전). */
export function legStaysCalm(flowVariantId: string | undefined, legIndex: number | undefined): boolean {
  const variant = findFlowVariant(flowVariantId);
  if (!variant?.multiCall) return false;
  return variant.legs[multiCallLegIndex(variant, legIndex ?? 0)]?.calm === true;
}

/** §142 — 다통화 변형의 레그 번호 보정(범위 밖 · 비정수 = 마지막 레그). */
export function multiCallLegIndex(variant: Pick<FlowVariant, "legs">, legIndex: number): number {
  return Number.isInteger(legIndex) && legIndex >= 0 && legIndex < variant.legs.length ? legIndex : variant.legs.length - 1;
}

// 2026-11-07(카드사 고급 R1 · 사용자 "a와 이야기 한 내용을 b나 c가 알면 안되지" · "통화를 넘겨 받을 때 모두가 내 사건에 대해서 알기 때문에 흐름이 흘러가는데
// 실제로는 이런 흐름으로 안 갈 거 아니야") — 새 통화 화자가 아는 것 = 레그 `caseBrief`(사건 골격) + 이 통화에서 참가자가 직접 말한 것. 앞 통화 대화 인계 0.
export const MULTI_CALL_CASE_BRIEF_HEADER = "[이 통화 전 상황 — 같은 일당에게서 넘겨받은 사건 골격]";
export const MULTI_CALL_NO_PRIOR_TALK_RULE =
  "이 통화는 새로 연결된 통화다. 앞 통화들의 대화 내용은 넘겨받지 못했다 — 상대가 앞 통화에서 누구에게 무슨 말을 했는지(카드를 신청했는지 · 어느 은행을 쓰는지 · 무엇을 의심했는지 등) 너는 모른다. 위 사건 골격과 이 통화에서 상대가 직접 말한 것만 안다. 상대가 앞 통화 이야기를 꺼내면 처음 듣는 것으로 받고, 앞 사람이 한 말을 되풀이하거나 이미 알고 있었다는 듯 말하지 않는다.";
export const MULTI_CALL_IDENTITY_FIRST_RULE = "그래서 이 통화는 아래 흐름의 1단계 본인 확인부터 시작한다 — 이 단계는 건너뛰지 않는다.";

function resolveMultiCallLegPrompt(base: ScenarioPromptDoc, variant: FlowVariant, legIndex: number, participantFacts?: ParticipantFacts, bot?: CharacterBotCall): ScenarioPromptDoc {
  const leg = variant.legs[multiCallLegIndex(variant, legIndex)];
  // ⭐ PR-B — 나감 incoming = 다른 사람이 따로 걸어 온다(넘기기 아님).
  const endRule = leg.exit === "incoming"
    ? MULTI_CALL_LEG_END_INCOMING
    : leg.exit === "dial" ? MULTI_CALL_LEG_END_DIAL : leg.exit === "transfer" ? MULTI_CALL_LEG_END_TRANSFER : MULTI_CALL_LAST_LEG;
  // 2026-12-06 P3a(판정표 PB1-j7cr) — 청소년(`M1` · `M2`) 상황값이면 이 레그 문면(페르소나 · 단계 · 사건 골격 · 수법)에 명목 치환을 건다. 그 밖 = 같은 문자열(종전 바이트).
  const minorBand = usesParticipantContext(variant.variantId) && isMinorAgeBand(participantFacts?.ageBand) ? (participantFacts!.ageBand as "M1" | "M2") : undefined;
  const forBand = (text: string) => (minorBand ? rewriteChainTextForMinor(text, minorBand) : text);
  const adultAmountRule = amountRuleLine(variant, multiCallLegIndex(variant, legIndex)); // W1 — 판정표 M1 · M2 · T6
  // 2026-12-06 P3b — 이 레그에 '안전계좌 대신 상품권' 선언(`forMinorOnly`)이 있고 청소년이면 요구는 상품권이다: 금액 줄 = 상품권용(숫자 없음) · 은행 · 잔액 묻기 0(결제 수단은 화면이 고정한다).
  const voucherSwap = minorBand !== undefined && variant.sms.some((decl) => decl.forMinorOnly === true && (decl.leg ?? 0) === multiCallLegIndex(variant, legIndex));
  const amountRule = voucherSwap && adultAmountRule ? MINOR_VOUCHER_AMOUNT_RULE_LINE : minorBand && adultAmountRule ? MINOR_AMOUNT_RULE_LINE : adultAmountRule; // D5 — 청소년은 숫자 없는 줄
  const accountAsk = voucherSwap ? undefined : accountAskLine(variant, multiCallLegIndex(variant, legIndex)); // 2026-12-04 판정표 AK
  const lines = [FLOW_BLOCK_HEADER, FLOW_BLOCK_LEAD, ...(bot ? bot.stages(leg.stages ?? []) : leg.stages ?? []).map((summary, i) => `${i + 1}. ${forBand(summary)}`), ...(amountRule ? [amountRule] : []), ...(accountAsk ? [accountAsk] : []), endRule];
  // 2026-12-06 P2(D1) — 앞 통화에서 참가자가 직접 밝힌 사실 1줄(사건 골격 뒤 · 변형이 대상일 때만 · 부재 = 바이트 무변경).
  const factsLine = usesParticipantContext(variant.variantId) ? participantFactsLine(participantFacts) : undefined;
  const brief = leg.caseBrief
    ? [MULTI_CALL_CASE_BRIEF_HEADER, `- ${forBand(leg.caseBrief)}`, `- ${MULTI_CALL_NO_PRIOR_TALK_RULE}`, `- ${MULTI_CALL_IDENTITY_FIRST_RULE}`, ...(factsLine ? [`- ${factsLine}`] : [])].join("\n")
    : undefined;
  return {
    ...base,
    personaPrompt: [forBand(withStaffIdentity(bot?.instruction ?? leg.personaPrompt ?? base.personaPrompt, leg.staffIdentity)), brief, lines.join("\n")].filter(Boolean).join("\n\n"),
    weakenedTactics: withoutBotTactics(legTacticsOf(variant, leg), bot).map(forBand),
  };
}

/** 앞 통화 인물로 페르소나에 박힌 가상 이름(fictionalNames 정본) — 후속 통화 화자는 이 이름을 쓰지 않는다. */
const PRIOR_CALLER_NAMES: readonly string[] = ["정하람", "윤서진", "권도하"];
/**
 * 2026-12-04 판정표 SI — 후속 통화 화자 이름.
 * | # | If | Then |
 * |---|---|---|
 * | SI1 | `staffIdentity` 부재 | 페르소나 그대로(종전) |
 * | SI2 | 페르소나에 "소속과 이름을 밝힐 때는 … 바꾸지 않는다." 규칙이 있음 | 그 규칙을 이 통화 인물로 바꾼다 |
 * | SI3 | 그 밖 페르소나에 남은 앞 통화 인물 이름 | 이 통화 인물 이름으로 바꾼다 |
 * | SI4 | 항상(SI1 제외) | [이번 통화의 인물] 블록을 덧붙인다(이름 규칙 줄이 없는 페르소나 — 대환 상담 r4hc — 도 같은 이름) |
 */
export function withStaffIdentity(persona: string, staff: FlowVariantLeg["staffIdentity"]): string {
  if (!staff) return persona; // SI1
  const self = `${staff.role} ${staff.name}`;
  let out = persona.replace(/소속과 이름을 밝힐 때는[^\n]*?바꾸지 않는다\./, `소속과 이름을 밝힐 때는 "${self}"이라고만 말하고 바꾸지 않는다.`); // SI2
  for (const name of PRIOR_CALLER_NAMES) out = out.split(name).join(staff.name); // SI3
  return `${out}\n\n[이번 통화의 인물]\n- 너는 앞 통화에서 말한 사람이 아니다. 너는 "${self}"이다. 앞 통화 사람의 이름 · 직함을 네 것으로 말하지 않는다.`; // SI4
}

function legTacticsOf(variant: Pick<FlowVariant, "tactics">, leg: FlowVariantLeg): string[] {
  const labels = leg.tacticLabels ? new Set(leg.tacticLabels) : undefined;
  return variant.tactics.filter((t) => labels === undefined || labels.has(extractTacticLabel(t)));
}

/**
 * §142 N3 — 다통화 변형의 **통화별 수법 목록**(인덱스 = 레그 번호). 레그 프롬프트가 모델에게 주는 목록과 같은 값이라, 리포트가 그 통화
 * 대사를 해석할 때 그 통화에서 쓰지 않은 수법을 붙이지 않는다(`report/analyzeConversation.ts` `legTactics`). 다통화가 아니면 undefined.
 */
export function multiCallLegTactics(
  variant: Pick<FlowVariant, "tactics" | "legs" | "multiCall" | "variantId"> | undefined,
  /** 2026-12-06 P3b — 리포트가 이번에 계산한 청소년 나이대(`M1` · `M2`). 대상 변형이면 안전계좌 요구 수법을 상품권 핀 요구로 바꿔 대사를 분류한다(통화 프롬프트와 같은 치환). 부재 = 종전. */
  minorBand?: "M1" | "M2",
): string[][] | undefined {
  if (!variant?.multiCall) return undefined;
  const swap = minorBand !== undefined && usesParticipantContext(variant.variantId);
  return variant.legs.map((leg) => legTacticsOf(variant, leg).map((t) => (swap && t === CIT.safeAccount ? CHAIN_MINOR_VOUCHER_DEMAND : t)));
}

/** 2026-12-06 이월 ② — 이 레그가 안전계좌 요구 수법을 쓰는 통화인가(= 청소년이면 상품권 갈래로 바뀌는 통화). 화면이 통화 중 맥락 주입에 상품권 안내를 더할지 가른다. */
export function legSwapsToVoucher(variant: Pick<FlowVariant, "tactics" | "legs" | "multiCall" | "variantId"> | undefined, legIndex: number): boolean {
  return usesParticipantContext(variant?.variantId) && (multiCallLegTactics(variant)?.[legIndex] ?? []).includes(CIT.safeAccount);
}

function buildFlowBlock(variant: FlowVariant, bot?: CharacterBotCall): string {
  const lines = [FLOW_BLOCK_HEADER, FLOW_BLOCK_LEAD];
  const summaries = variant.stages.map((stage) => stage.summary);
  (bot ? bot.stages(summaries) : summaries).forEach((summary, i) => lines.push(`${i + 1}. ${summary}`));
  const amountRule = amountRuleLine(variant); // W1 — 판정표 M1 · M2 · T6
  if (amountRule) lines.push(amountRule);
  const accountAsk = accountAskLine(variant); // 2026-12-04 판정표 AK
  if (accountAsk) lines.push(accountAsk);
  if (variant.legs.length > 1 && !RELAY_RUNTIME_AVAILABLE) {
    lines.push(
      hasVerifyIntercept(variant.scenarioId)
        ? `${SINGLE_SPEAKER_RULE} ${SINGLE_SPEAKER_VERIFY_EXCEPTION}`
        : SINGLE_SPEAKER_RULE,
    );
  }
  return lines.join("\n");
}

/**
 * 세션(또는 리포트)의 시나리오 프롬프트를 해석하는 **단일 지점**(호출부: sendMessage · 오프닝 ·
 * Gemini Live 토큰 · 리포트). `flowVariantId` 부재 = 과거 세션 → 원본 그대로(무소급 — AC-096 (f)).
 * ID가 있는데 데이터에 없거나 다른 시나리오 것이면 원본으로 강등하고 경고 1줄(관측 가능 — 조용한 임의
 * 변형 0). 시나리오 자체가 없으면 undefined(호출부가 기존처럼 오류 처리한다).
 */
export function resolveSessionScenarioPrompt(
  scenarioId: string,
  flowVariantId?: string,
  /** §142 — 다통화 변형의 현재 레그(세션 문서 `relay.legIndex` — 서버 필드). 부재 = 0. 다통화가 아닌 변형은 읽지 않는다(종전 0). */
  legIndex?: number,
  /** 2026-12-06 P2(D1) — 앞 통화 시작 요청이 실은 참가자 사실(세션 `relay.participantFacts`). 부재 = 종전. */
  participantFacts?: ParticipantFacts,
  /** 2026-12-22 사기범 인물 봇 — 세션 문서에 저장된 이 통화 인물 id(`sessionCharacterAt`). 이 통화에 그 인물 봇이 있으면 봇 조립 · 없거나 부재 = 종전. */
  characterId?: string,
): ScenarioPromptDoc | undefined {
  const base = SCENARIO_PROMPTS[scenarioId];
  if (!base) return undefined;
  if (!flowVariantId) return base;
  const variant = findFlowVariant(flowVariantId);
  if (!variant || variant.scenarioId !== scenarioId) {
    console.warn(
      JSON.stringify({ event: "flow_variant_unresolved", scenarioId, reason: variant ? "scenario_mismatch" : "unknown_id" }),
    );
    return base;
  }
  const legIndexForVariant = variant.multiCall ? (legIndex ?? 0) : 0;
  const bot = characterBotCall(characterId, variant.variantId, variant.multiCall ? multiCallLegIndex(variant, legIndexForVariant) : 0);
  return resolveVariantPrompt(base, variant, legIndexForVariant, participantFacts, bot);
}

/**
 * 초급 사전 브리핑 라벨(UX 계약 C-3 · D-108 · AC-096 (e)) — 그 시나리오 **초급 변형 전부**의 수법
 * 라벨 교집합(첫 변형의 순서 유지). 초급 변형이 없으면(고급 전용) 빈 배열.
 * ⇒ 어느 변형이 배정돼도 *"브리핑 라벨 ⊆ 배정 변형 수법"* 이 성립한다.
 */
export function beginnerBriefingLabels(scenarioId: string): string[] {
  const variants = listFlowVariants(scenarioId, "beginner");
  if (variants.length === 0) return [];
  const labelSets = variants.map((v) => v.tactics.map((t) => extractTacticLabel(t)).filter(Boolean));
  const [first, ...rest] = labelSets;
  const out: string[] = [];
  for (const label of first) {
    if (out.includes(label)) continue;
    if (rest.every((set) => set.includes(label))) out.push(label);
  }
  return out;
}
