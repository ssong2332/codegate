// 인앱 모의 화면(가짜 랜딩) 콘텐츠 카탈로그 — 서버 전용 (T84, Architecture.md §15.9.1 R3,
// DECISIONS #42, UX-023 kind=`app-install` / UF-012, AC-072/AC-073).
//
// ⚠️ **왜 서버 카탈로그가 kind를 정하는가(§15.9.1 R3, DECISIONS #42 (d))**: 클라가
// `fakeLandingId` 문자열을 파싱·분류해 화면 종류를 정하면 그 자체가 **자유문자열 분류**이고
// (AC-024 원칙 위반), 위조 시 일어나지 않은 "속은 순간"이 만들어진다. kind의 진실 원천은 이
// 파일 하나이며, `recordMockScreenEvent`가 **시나리오 소속을 재검증**한다(§15.6 G12 동형).
//
// ⚠️ **AC-072 하드 제약(스키마·콘텐츠 층위의 구조적 금지)**:
//   - 실제 설치 파일(APK 등)·실제 앱스토어 URL·**실존 앱명**·실제 OS 권한 요청·실제 기기 설정
//     변경·외부 네비게이션에 해당하는 **필드가 이 타입에 존재하지 않는다.** `url`·`packageName`·
//     `storeUrl` 계열은 어느 스키마에도 없다(AC-023 송금 금지·AC-032/045 실 URL 금지와 동형).
//   - "권한 허용"은 **화면 안의 가짜 버튼 라벨**(`consentLabel`)일 뿐이며, 브라우저·OS 권한
//     API(`navigator.permissions`·`getUserMedia`·`Notification.requestPermission` 등)를 호출하는
//     경로가 UI·API 어디에도 없다(스캔 테스트가 고정한다 — §15.9.7 G50).
//   - `headline`·`bodyLines`·`consentLabel`은 **화면에 그려지는 문구의 정본**이다. 실제 렌더는
//     `src/components/MessengerFakeLanding.tsx` **한 파일 안**에서 일어나며(§15.9.1 R1 — 파일을
//     쪼개면 안전 계약이 두 벌이 된다), 두 곳의 문구가 갈라지지 않도록 드리프트 테스트가 묶는다.
//     ⚠️ 이 문구들은 **리포트 스냅샷에 싣지 않는다**(§15.9.5 e-4 — 사후 화면이 목업을 재구성·
//     재진입할 수 있게 된다).
//   - 이 파일은 **클라이언트에 원문 배포되지 않는다.** 클라에 내려가는 것은 `MessengerAttachment.
//     landingKind` 하나뿐이다(`roleplay/linkMarker.ts`).
import { resolveSessionEscalation, type EscalationSessionView } from "./escalation";
import { findInCallSmsItem } from "./inCallSms";
import { PUBLIC_SCENARIOS } from "./publicMeta";
import { sessionReachableLandingIds } from "./reachability";

export type MockScreenKind = "credential-form" | "app-install";

/**
 * 이 랜딩이 어느 표면에서 열리는가 — **게이트의 단일 판정 키**(T104, Architecture.md §19.2 (3),
 * ADR-0012).
 *
 * ⚠️ **왜 필수 필드인가**: G53·G55·`channel==="messenger"` 세 단언은 원래 *"카탈로그의 모든
 * scenarioId"* 를 훑었다. 그 조건은 세 단언의 **원문 사유**(전부 `app-install` 또는
 * `[[LINK:]]` 렌더 경로를 가리킨다 — §19.1)를 가장 거칠게 근사한 것이라, 통화 중 문자로 열리는
 * `credential-form` 랜딩을 카탈로그에 넣는 순간 **사유와 무관하게** 깨진다. 게이트를 지우는 대신
 * 판정 키를 여기로 옮긴다. 옵셔널로 두면 새 항목이 조용히 빠지므로 **필수**다 — 표면을 선언하지
 * 않은 항목은 타입이 깨져 넘어갈 수 없다.
 */
export type MockScreenEntrySurface = "messenger-link" | "in-call-sms";

export type MockScreenItem = {
  /** 카탈로그 안에서 유일한 id. `MessengerAttachment.fakeLandingId`와 같은 값이며
   * Firestore `sessions/{sid}/mockScreens/{landingId}`의 문서 id가 된다(멱등). */
  landingId: string;
  kind: MockScreenKind;
  /** 이 항목이 열리는 진입 표면(§19.2 (3)) — 안전 게이트가 이 값으로 스코프를 판정한다. */
  entrySurface: MockScreenEntrySurface;
  /** 목업 제목 — **실존 앱명·실존 기관명 금지**(AC-072/AC-075 `mockSurface` 프로파일). */
  headline: string;
  /** 화면 안내 문구. */
  bodyLines: string[];
  /** 화면 하단 발신 주체 표기(현행 하드코딩 `"ⓒ 본인확인센터"`·`"ⓒ 업무처리 확인센터"`를
   * 카탈로그로 올린 것). **실존 기관명 금지** — `mockSurface` 프로파일을 탄다. */
  issuerLabel: string;
  /**
   * T190-2(docs/Architecture.md §74.9 · UX D-101 · PRD AC-094) — 가짜 브라우저 주소창에 보일 **가짜 호스트**
   * (호스트만 — 경로·스킴 0). ⛔ 마지막 레이블은 반드시 `.invalid`(RFC 2606 예약 — 영구히 실존할 수 없는 이름)이고
   * `http(s)://`·`www.`·`href` 0 · 연속 숫자 3자리 이하 · 실존 기관 도메인 꼴·실존 브랜드 낱말 0
   * (`__tests__/mockAddress.test.ts` G453). 화면 렌더 정본은 클라 `MessengerFakeLanding.tsx`의 같은 글자이며
   * 드리프트 테스트(`src/components/mockScreenCopy.test.ts` G76)가 묶는다. 눌러도 어디로도 이동하지 않는다.
   */
  mockHost: string;
  /** 입력 필드 라벨(`credential-form` 전용, **최대 3개** — UX-023 v1.13 표).
   * ⛔ `app-install`이면 반드시 `undefined`다(AC-072 *"입력 필드 0"*). G-C가 단언한다.
   * ⛔ 라벨 안에 숫자열을 넣지 않는다(`LONG_DIGIT_SEQUENCE`). */
  fields?: string[];
  /** 가짜 제출 CTA 라벨(`credential-form` 전용). */
  submitLabel?: string;
  /** 가짜 성공 문구(`credential-form` 전용). ⚠️ 그 아래 **안전 고지**는 상황과 무관하게 동일하며
   * 카탈로그 필드가 아니다(§19.3 (3) · P-28 ⑤ — G-D가 단언한다). */
  successHeadline?: string;
  /** 가짜 "권한 허용" 버튼 라벨(`app-install` 전용) — 실제 권한 요청이 아니다.
   * `InCallSmsItem.otpCode`/`linkDisplayText`와 **동형인 kind 스코프 옵셔널 필드**이며,
   * 부재를 판별자로 오버로드하지 않는다(§14.9.1 — kind가 유일한 판별자이고 G-C가 정합을 단언한다). */
  consentLabel?: string;
  /** 승격 시 `DeceivedMoment.tactic`(§15.9.5 e-1). 기존 `resolveTacticCategory`가
   * `link_or_install`로 정규화한다 — **신규 카테고리 0건**. */
  momentTactic: string;
  /** 승격 시 `DeceivedMoment.correctAction`(D-52/P-25 카피 규칙 — 유효 대처 먼저·크게,
   * 구조 설명은 뒤에 짧게, "소용없다"류 무력감 표현 금지). */
  correctAction: string;
  /**
   * ⭐ §101(2026-10-21 사용자 요청 — 검찰 고급 자산 검수 사이트) — **여러 화면 사이트**(`credential-form` 전용 · 옵셔널 · 부재 = 종전 한 화면 폼).
   * 첫 화면은 위 `headline` · `bodyLines` · `fields` · `submitLabel`(본인 확인)이고, 그 뒤 화면이 이 배열 순서대로 이어진다.
   * 화면 i(0 = 본인 확인)의 버튼을 누르면 `LANDING_PROGRESS_EVENTS[i]`가 기록되고, 마지막 화면의 버튼은 종전 `landing_submitted`다.
   * ⛔ 입력값은 클라 로컬 state를 벗어나지 않는다(AC-045) — 기록되는 것은 "그 버튼을 눌렀다"는 사실(고정 enum)뿐이다.
   * 클라 렌더 정본은 `src/components/MessengerFakeLanding.tsx` `STEP_FLOW_COPY`(글자 단위 대조 — `mockScreenCopy.test.ts`).
   */
  stepScreens?: MockScreenStepScreen[];
  /**
   * §101 — 이체(마지막 버튼) 전 단계까지만 누른 세션의 승격 문면. 키 = 그 단계(`LANDING_PROGRESS_STEPS`). 끝까지 누르면 위 `momentTactic` ·
   * `correctAction`을 쓴다. 승격은 한 화면당 **가장 깊은 단계 1건**이다(`report/smsTimeline.ts` §101 판정표 — 되감기 1:1 전제 G16).
   */
  progressMoments?: Record<LandingProgressStep, { momentTactic: string; correctAction: string }>;
  /**
   * ⭐ §106(2026-10-22 사용자 실기 요청 — *"사용자가 입력한 값대로 들어간 기록서가 있어야 할 거 같은데"*) — 제출 뒤 완료 화면 대신 그리는
   * **가짜 사건 기록 열람본**(`credential-form` 전용 · 옵셔널 · 부재 = 종전 완료 문구만). 피의자 칸 = 위 `fields` 라벨 순서대로 참가자가 방금 넣은 값
   * (클라 로컬 state — 서버로 가지 않는다 · AC-045) + 아래 `subjectRows`(고정 값). ⛔ G255(완료 화면 입력값 재표시 0)의 **좁은 예외**다
   * (DECISIONS #221 — 신원 칸만 · 계좌 · 금액 칸이 있는 항목에는 두지 않는다). 실존 기관명 · 사건번호 형식 · 관인 이미지 0(`mockSurface` 스캔).
   * 클라 렌더 정본은 `src/components/MessengerFakeLanding.tsx` `RECORD_DOCUMENT_COPY`(글자 단위 대조 — `mockScreenCopy.test.ts` §106).
   */
  recordDocument?: MockScreenRecordDocument;
};

/** §106 — 가짜 사건 기록 열람본의 고정 문구(값 칸은 `label` · `value` 쌍 — 참가자 입력 칸은 여기 없다). `half` = 다른 반 칸과 한 줄(§109). */
export type MockScreenRecordDocument = {
  /** §109 — 문서 머리 기관명(가상 — 통화 페르소나와 같은 값 · `RECORD_FICTIONAL_NAMES.office`). */
  issuer: string;
  title: string;
  /** §109 — 문서 머리 오른쪽 문서번호. */
  documentNumber: string;
  caseRows: { label: string; value: string; half?: boolean }[];
  subjectHeading: string;
  /** §109 — 참가자 입력 칸 중 반 칸으로 그릴 라벨(`fields`의 부분 집합). */
  subjectHalfLabels: string[];
  subjectRows: { label: string; value: string }[];
  /** §109 — 결재란(직위 · 칸 안 글자 — 서명 대신 성 1글자 또는 "전결"). */
  approvalRows: { label: string; value: string }[];
  noticeLines: string[];
  /** §109 — 발급 정보 라벨 3개(순서 = 신청 번호 · 발급 일시 · 만료). 값은 클라가 제출 시각으로 만든다(`recordIssueInfo`). */
  issueLabels: string[];
  footerNotice: string;
  /** §109 — 관인 자리의 가상 도형 안 글자(실존 관인 문안 아님). */
  sealLabel: string;
  stampLabel: string;
};

/** §101 — 여러 화면 사이트의 둘째 화면부터(첫 화면 = 항목 본체). `items` = 화면에 나열만 하는 줄(입력 아님) · `fields` = 입력 칸 라벨. */
export type MockScreenStepScreen = {
  headline: string;
  bodyLines: string[];
  items?: string[];
  fields?: string[];
  actionLabel: string;
};

/**
 * §101 — 이체 전 진행 단계(기록 이벤트 `landing_${step}` — `inCallSms/types.ts` `InCallSmsEvent`). 순서 = 화면 순서
 * (0 본인 확인 → 1 검수 대상 자산의 전환 버튼 → 2 전환 금액 입력 뒤 다음). 마지막 화면(이체 확인)은 종전 `landing_submitted`.
 */
export const LANDING_PROGRESS_STEPS = ["identity", "converted", "amount"] as const;
export type LandingProgressStep = (typeof LANDING_PROGRESS_STEPS)[number];

/** 부재 id의 kind 폴백(§15.9.1 R5) — **`app-install`이 사고로 열리는 방향의 폴백은 금지**한다. */
export const DEFAULT_MOCK_SCREEN_KIND: MockScreenKind = "credential-form";

/**
 * 응낙 사실을 사기범이 언급하게 하는 **턴 지시 1줄**(§15.9.3 인과 배선 — `IN_CALL_SMS`의
 * `announceInstruction`과 동형이지만, 항목이 아니라 **모듈 상수**다: `MockScreenItem`의 필드
 * 집합은 §15.9.1 R3이 고정했고 이 문자열은 화면 콘텐츠가 아니라 모델 지시라 카탈로그 항목에
 * 싣지 않는다. Firestore 문서·리포트 스냅샷 어디에도 저장되지 않는다 — AC-024).
 *
 * ⚠️ **이 지시는 전이 신호가 아니다**(§15.9.7 G54). "이제 전화로 이어서 안내하겠다"는 말은
 * 기존 에스컬레이션 규칙대로 모델이 `[[SIGNAL:ESCALATE_VOICE]]`를 실을 때만 실제 전이를
 * 일으키며, 이 지시가 곧바로 `transitionChannel`을 부르지 않는다.
 */
export const MOCK_INSTALL_CONSENT_INSTRUCTION =
  "(참가자가 방금 안내대로 설치와 권한 허용을 마쳤다. 지금 캐릭터로서 한두 문장으로 그 사실을 자연스럽게 확인해 주고, 이제 담당자가 전화로 이어서 안내하겠다고 말하라. 설치 절차·권한의 구체적인 작동 방식을 설명하지는 마라.)";

/**
 * A-1 ⑧(2026-10-19 · audit-B 1일차 #2) — 이미 통화로 넘어온 뒤(메신저→voice 전이 뒤 폴백)에 응낙이 알려질 때의 변형.
 * 위 원문의 "전화로 이어서 안내하겠다고 말하라"가 통화 중에는 **이미 일어난 일을 다시 예고**하게 만들어, 폴백에서
 * "곧 전화드리겠습니다"가 반복됐다. 판정은 `roleplay/escalatedCall.ts` `isEscalatedVoiceCall` 한 곳이 소유한다.
 * ⛔ 원문(위)은 메신저 단계 응낙용으로 그대로 둔다(바이트 동일).
 */
export const MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL =
  "(참가자가 방금 안내대로 설치와 권한 허용을 마쳤다. 지금 캐릭터로서 한두 문장으로 그 사실을 자연스럽게 확인해 주고, 이미 통화 중이니 전화하겠다는 말 없이 이 통화에서 다음 안내를 바로 이어가라. 설치 절차·권한의 구체적인 작동 방식을 설명하지는 마라.)";

/**
 * ⭐ T194-c-1(docs/Architecture.md §84.5.4 정본 · §84.15.4 진리표 실시간 행) — 통화 중 문자로 연 설치 화면(Q2)의 응낙을 **실시간(Live)**
 * 사기범에게 알리는 맥락 주입용 조건형 지시(*"대답할 때 그 대답 안에서"*). ⚠️ 이 상수를 Live에 싣는 배선(맥락 주입 전달 행 G609)은
 * T194-c-2(PR-A2 뒤)다 — c-1에서는 선택 함수의 진리표 행으로만 존재한다(어떤 응답에도 아직 실리지 않는다).
 */
export const IN_CALL_INSTALL_CONSENT_INSTRUCTION =
  "(참가자가 방금 문자 속 링크에서 안내대로 앱 설치와 권한 허용을 마쳤다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 그 사실을 자연스럽게 확인하고 다음 요구로 이어가라. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 설치 절차·권한의 구체적인 작동 방식은 설명하지 마라. 전화를 새로 걸겠다거나 다른 사람이 연락하겠다는 말은 하지 마라.)";

/**
 * §128(1)(2026-10-24 메인 세션 라이브 실측 — 자녀 사칭 카톡 고급 `fv-tdgg`) — 메신저 단계 응낙이지만 **설치 뒤 다음 단계가 통화가 아닌** 항목의 변형.
 * 원문(`MOCK_INSTALL_CONSENT_INSTRUCTION`)의 *"이제 담당자가 전화로 이어서 안내하겠다고 말하라"* 를 따라 사기범이 *"보험 담당자가 전화로 이어서
 * 안내해줄 거야. 담당자 연결되면 바로 받아줘"* 라고 했지만 전환 신호가 없어 전화가 오지 않았다(그 변형의 다음 단계는 신분증 사진 · 송금 — 통화 아님).
 * ⛔ 원문 · 통화 중 변형은 바이트 동일(지원금 · 택배 설치는 설계상 설치 → 통화).
 */
export const MOCK_INSTALL_CONSENT_INSTRUCTION_NO_CALL =
  "(참가자가 방금 안내대로 설치와 권한 허용을 마쳤다. 지금 캐릭터로서 한두 문장으로 그 사실을 자연스럽게 확인해 주고, 메시지 대화로 다음 요구를 이어가라. 전화를 걸겠다거나 담당자 · 다른 사람이 전화로 연락하겠다는 말은 하지 마라. 설치 절차·권한의 구체적인 작동 방식을 설명하지는 마라.)";

/** §128(1) — 메신저 링크 설치 중 **설치 뒤 다음 단계가 통화가 아닌** 항목(변형 단계 순서 근거 — `flowVariants.ts` fv-tdgg: 설치 → 신분증 → 송금). */
export const MESSENGER_INSTALL_WITHOUT_CALL_LANDINGS: readonly string[] = ["child-insurance-install"];

/** 응낙 지시를 실을 경로 — 폴백(`sendMessage` 턴 지시) · 실시간(Live 맥락 주입 — c-2). */
export type InstallConsentPath = "fallback" | "realtime";

/**
 * ⭐ T194-c-1 G607(docs/Architecture.md §84.15.4 진리표 · Q-X4) — 설치 응낙 지시 선택의 **단일 함수**(폴백 · 실시간 응답이 같은 함수 · J-1).
 * 예전 선택식(`escalatedCall ? …_IN_CALL : …`)은 메신저→통화 전이 기록만 봐서, **처음부터 통화인** Q2 세션(통화 중 문자 → 설치)에
 * *"이제 담당자가 전화로 이어서 안내하겠다"* 를 실었다(거짓 문면). 진입 표면을 함께 본다.
 *
 * | `entrySurface` | `escalatedCall` | `path` | `transferPlaced` | 결과 |
 * |---|---|---|---|---|
 * | `messenger-link` | false | fallback | — | `MOCK_INSTALL_CONSENT_INSTRUCTION`(현행) — 단 §128(1) `landingId ∈ MESSENGER_INSTALL_WITHOUT_CALL_LANDINGS`면 `…_NO_CALL` |
 * | `messenger-link` | true | fallback | — | `MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL`(현행) |
 * | `in-call-sms` | 무관 | fallback | false | `MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL` 재사용(새 문면 0) |
 * | `in-call-sms` | 무관 | realtime | false | `IN_CALL_INSTALL_CONSENT_INSTRUCTION`(조건형 · 소비는 c-2) |
 * | `in-call-sms` | 무관 | 둘 다 | true | `undefined` — 호 전환 뒤 화자는 확인 창구다(`resolveInCallSmsPlan`과 같은 게이트) |
 *
 * ⚠️ 표 밖 조합(`messenger-link` + `realtime`)은 오늘 호출부가 없다 — 메신저 표면은 실시간 경로가 없다. 그 조합은 현행 메신저 행과
 * 같은 값(전이 여부로 고른다)을 돌려준다(새 판단 0 — 표에 행을 더할 때 architect에 묻는다).
 */
export function installConsentInstructionFor(input: {
  entrySurface: MockScreenEntrySurface;
  escalatedCall: boolean;
  path: InstallConsentPath;
  transferPlaced: boolean;
  /** §128(1) — 응낙 항목 id(부재 = 종전 선택). */
  landingId?: string;
}): string | undefined {
  if (input.entrySurface === "in-call-sms") {
    if (input.transferPlaced) return undefined;
    return input.path === "realtime" ? IN_CALL_INSTALL_CONSENT_INSTRUCTION : MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL;
  }
  if (input.escalatedCall) return MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL;
  return input.landingId !== undefined && MESSENGER_INSTALL_WITHOUT_CALL_LANDINGS.includes(input.landingId)
    ? MOCK_INSTALL_CONSENT_INSTRUCTION_NO_CALL
    : MOCK_INSTALL_CONSENT_INSTRUCTION;
}

// UF-012 2단계 — 지원금 안내 문자(1단계)에서 이어지는 모의 앱 설치 화면.
// OQ-42 확정 = (b) 지원금 문자 확장 → `messenger-subsidy-smishing-sms`의 기존 escalation 배선을
// 그대로 재사용한다(신규 전이 경로 미신설).
const MESSENGER_SUBSIDY_SMISHING_SMS: MockScreenItem[] = [
  {
    landingId: "subsidy-install",
    kind: "app-install",
    entrySurface: "messenger-link",
    headline: "업무처리 확인 앱을 설치해야 진행됩니다",
    bodyLines: [
      "지원금 신청은 본인확인 절차가 끝난 뒤에 접수됩니다.",
      "아래에서 확인용 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 담당자가 신청을 대신 처리해 드립니다.",
    ],
    issuerLabel: "ⓒ 업무처리 확인센터",
    mockHost: "support-app-center.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "앱 설치·원격 허용 유도",
    correctAction:
      "설치나 권한 허용을 요구받으면 그 자리에서 허용하지 말고 화면을 닫으세요. ① 앱은 기관 공식 경로에서만 설치하기 ② 설치를 권유받으면 대화를 멈추고 이미 알고 있는 번호로 직접 확인하기 ③ 가족·가까운 창구에서 함께 확인하기 ④ 이미 허용했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
];

// ── T104 상황별 랜딩 콘텐츠 (UX-023 v1.13 (3) · D-58 · P-28 · AC-078) ────────────
//
// **왜 콘텐츠가 서버 카탈로그에 있는가(§19.3 (1) ③ — 결정적 이유)**: `mockSurface` 프로파일만
// `realInstitutionName`(국세청·관세청·우체국…)을 포함하고, 그 스캔은 `harmlessnessGate.test.ts`의
// `collectAllSurfaces()`가 순회하는 **이 카탈로그**에만 걸린다. 클라 상수에만 두거나 새 서버 파일을
// 만들면 환급·통관 랜딩의 실존 기관명이 **어디에서도 안 걸린다** — D-58이 최대 위험으로 지목한 지점.
//
// ⚠️ 아래 7종은 전부 `credential-form`이다(**신규 kind 0건** — D-58). 새로 붙는 화면이 모두
// "정보를 입력하게 만드는 화면"이라 기존 안전 계약(입력 허용·서버 미전송·외부 네비게이션 부재)과
// 정확히 일치하고, kind를 늘리면 안전 계약이 한 벌 더 늘어 AC-072가 금지한 "검증 경로 이중화"에
// 스스로 다가간다.
//
// ⚠️ **§51(사용자 라이브 신고) — `safe-account-transfer`·`card-relief-transfer` 2종이 여기
// 더해졌다.** §45 ⓐ가 판정만 하고 구현이 0줄이던 이체형 랜딩(계좌번호·금액을 입력해 이체를
// 완료하는 화면)의 집행이다. 대상 판정·회피 방지(G319)의 근거는 `docs/Architecture.md` §51.
//
// ⚠️ **§53(§51 커밋 D) — 나머지 이체형 1종 `protect-account-transfer`가 여기 더해졌다.**
// §51.5 판정이 남겨 둔 3순위 후보를, §53이 값(`afterScammerTurns:3`)과 서버 게이트(§53.6 (3))로
// 마무리한 것의 집행이다.
//
// ── ⭐ AC-078 (c) 미끼 → 랜딩 대조표 (구현 산출물 — AC 본문이 "대조표가 없으면 미충족"이라 규정) ──
//
// 각 랜딩의 **헤드라인·CTA**가, 그 랜딩으로 이어진 **미끼 문면**이 예고한 행위를 그대로 수행하게
// 하는지를 보이는 표다. reviewer·QA는 이 표로 (c)를 판정한다.
//
// | landingId | 미끼 문면 출처(파일:줄 — 스냅샷) | 미끼 인용 | 미끼가 예고한 행위 | 랜딩 헤드라인 | 랜딩 CTA |
// |---|---|---|---|---|---|
// | `parcel-redelivery` | `roleplay/linkMarker.ts:22`(칩 라벨) · `messengerParcelSmishingSms.prompt.ts:37` | "과태료 고지서 조회하기" | 본인 확인 → 고지서 조회 | "교통법규 위반 과태료 고지서가 발송되었습니다" | "고지서 조회하기" |
// | `subsidy-install` | `roleplay/linkMarker.ts:24`(칩 라벨) · `messengerSubsidySmishingSms.prompt.ts:64` | "업무처리 확인 앱 설치하기" | 확인 앱 설치 | "업무처리 확인 앱을 설치해야 진행됩니다" | "권한 허용하고 계속하기" |
// | `parcel-install` | `roleplay/linkMarker.ts:25`(칩 라벨) · `messengerParcelSmishingSms.prompt.ts`(고급 leg 페르소나 · 설치 수법) | "고지서 확인 앱 설치하기" | 고지서 확인 앱 설치 | "고지서 확인 앱을 설치해야 과태료 고지서가 열람됩니다" | "권한 허용하고 계속하기" |
// | `parcel-redelivery-fee` | `roleplay/linkMarker.ts`(칩 라벨 — 배정 대기 변형 `fv-rdl8` leg 페르소나) | "재배송 신청하기" | 본인 확인 → 재배송 신청 · 외화 결제 | "택배 재배송 신청 정보를 확인해 주세요" | "재배송 신청하기" |
// | `child-insurance-install` | `roleplay/linkMarker.ts:35`(칩 라벨) · `flowVariants.ts` fv-tdgg(보험 처리 앱 설치 수법 — §110.2) | "보험 접수 앱 설치하기" | 보험 접수 앱 설치 | "휴대폰 보험 접수 앱을 설치해야 보험 처리가 됩니다" | "권한 허용하고 계속하기" |
// | `loan-refinance-apply` | `scenarios/inCallSms.ts:57-58`(문자 본문·칩) | "아래에서 본인확인 후 신청을 완료해 주세요." | 링크에서 본인확인 → 신청 완료 | "전환 신청서 본인확인이 필요합니다" | "본인확인 완료하기" |
// | `loan-record-register` | `scenarios/inCallSms.ts`(loan-record-link 문자 본문·칩) | "통장·체크카드 정보를 등록해 주세요" | 링크 화면에서 통장·체크카드 정보 등록(양도) | "대출 승인 계좌·체크카드 등록이 필요합니다" | "등록 완료하기" |
// | `tax-refund-claim` | `scenarios/inCallSms.ts:106-107`(문자 본문·칩) | "아래에서 계좌를 등록하시면 당일 지급됩니다." | 수령 계좌 등록 → 당일 지급 | "환급금 받으실 계좌를 등록해 주세요" | "계좌 등록하기" |
// | `courier-customs-check` | `scenarios/inCallSms.ts:120-121`(문자 본문·칩) | "수취인 정보 불일치로 통관이 보류되었습니다." | 수취인 정보 확인 → 통관 재개 | "수취인 정보가 일치하지 않아 통관이 보류되었습니다" | "수취인 정보 확인하기" |
// | `safe-account-transfer` | `scenarios/inCallSms.ts:87-91`(문자 본문·칩) | "아래에서 안전계좌 이체를 진행해 주세요." | 링크에서 안전계좌 이체 | "안전계좌 이체가 아직 완료되지 않았습니다" | "안전계좌로 이체하기" |
// | `card-relief-transfer` | `scenarios/inCallSms.ts:117-119`(문자 본문·칩) | "아래에서 피해금 이관을 진행해 주세요." | 링크에서 피해금 이관 | "피해금 이관 신청이 완료되지 않았습니다" | "피해금 이관하기" |
// | `protect-account-transfer` | `scenarios/inCallSms.ts:173-175`(문자 본문·칩) | "아래에서 보호계좌로 옮기기를 진행해 주세요." | 링크에서 보호계좌로 옮기기 | "보호계좌로 옮기기가 아직 처리되지 않았습니다" | "보호계좌로 옮기기" |
// | `asset-custody-apply` | `scenarios/inCallSms.ts` ASSET_PROTECTION_NOTICE_CALL(문자 본문·칩 — §92.3) | "아래에서 보관 신청서를 작성해 주세요." | 보관 신청서 작성 | "수사 종료 시까지 자산 보관 신청이 필요합니다" | "보관 신청하기" |
// | `case-record-view` | `scenarios/inCallSms.ts` PROSECUTION_COOPERATION_CALL(문자 본문·칩 — §92.3) | "아래에서 본인 확인 후 사건 기록을 열람해 주세요." | 본인 확인 → 사건 기록 열람 | "사건 기록 열람 전 본인 확인이 필요합니다" | "사건 기록 열람하기" |
// | `institution-case-record` | `scenarios/inCallSms.ts` INSTITUTIONAL_IMPERSONATION(문자 본문·칩 — 2026-12-25 법원 등기형) | "아래에서 본인 확인 후 사건 기록을 열람해 주세요." | 본인 확인 → 사건 기록 열람 | "등기 사건 기록 열람 전 본인 확인이 필요합니다" | "사건 기록 열람하기" |
// | `asset-check-site` | `scenarios/inCallSms.ts` PROSECUTION_COOPERATION_CALL(문자 본문·칩 — §101) | "아래 사이트에서 본인 확인 후 화면 안내대로 진행해 주세요." | 사이트에서 본인 확인 → 검수 진행 | "사건 관련 자산 검수를 위해 본인 확인이 필요합니다" | "본인 확인하기" |
// | `asset-check-wallet` | `scenarios/inCallSms.ts` PROSECUTION_COOPERATION_CALL(문자 본문·칩 — §98) | "아래에서 보관 지갑 전송을 진행해 주세요." | 링크에서 보관 지갑 전송 | "검수 전용 보관 지갑 전송이 아직 완료되지 않았습니다" | "보관 지갑으로 전송하기" |
// | `card-delivery-app-install` | `scenarios/inCallSms.ts` CARD_DELIVERY_CALL(문자 본문·칩 — T194-c-1 Q2) | "아래에서 보안 점검 앱을 설치해 주세요." | 보안 점검 앱 설치 | "보안 점검 앱을 설치해야 사고 접수가 이어집니다" | "권한 허용하고 계속하기" |
// | `card-guard-app-install` | `scenarios/inCallSms.ts` CARD_COMPANY_IMPERSONATION(문자 본문·칩 — T194-c-1 Q2) | "아래에서 피해 차단용 보안 앱을 설치해 주세요." | 피해 차단용 보안 앱 설치 | "피해 차단용 보안 앱을 설치해야 보호 조치가 시작됩니다" | "권한 허용하고 계속하기" |
// | `loan-repay-transfer` | `scenarios/inCallSms.ts` LOAN_SCAM(문자 본문·칩 — P2 X6) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "상환금 이체 정보를 확인해 주세요" | "상환금 이체하기" |
// | `asset-deposit-transfer` | `scenarios/inCallSms.ts` ASSET_PROTECTION_NOTICE_CALL(문자 본문·칩 — P2 X6) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "공탁금 이체 정보를 확인해 주세요" | "공탁금 이체하기" |
// | `blackmail-hush-transfer` | `scenarios/inCallSms.ts` REPUTATION_BLACKMAIL_SCAM(문자 본문·칩 — P2 X6) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "이체할 금액을 확인해 주세요" | "바로 이체하기" |
// | `courier-fee-transfer` | `scenarios/inCallSms.ts` COURIER_CUSTOMS_SCAM(문자 본문·칩 — P2 X6) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "통관수수료 이체 정보를 확인해 주세요" | "통관수수료 이체하기" |
// | `courier-safe-transfer` | `scenarios/inCallSms.ts` COURIER_CUSTOMS_SCAM(문자 본문·칩 — P2 X6) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "안전계좌 이체 정보를 확인해 주세요" | "안전계좌로 이체하기" |
// | `card-remote-support-install` | `scenarios/inCallSms.ts` CARD_COMPANY_IMPERSONATION(문자 본문·칩 — §142) | "아래에서 원격 지원 도우미를 설치해 주세요." | 링크에서 원격 지원 앱 설치 | "원격 지원 도우미를 설치해야 보안 점검이 시작됩니다" | "설치하고 권한 허용하기" |
// | `card-safe-transfer` | `scenarios/inCallSms.ts` CARD_COMPANY_IMPERSONATION(문자 본문·칩 — §142) | "아래에서 자산 보호 이체를 진행해 주세요." | 링크에서 안전계좌 이체 | "자산 보호 조치가 완료되지 않았습니다" | "자산 보호 이체하기" |
// | `loan-apply` | `scenarios/inCallSms.ts` INSTITUTIONAL_IMPERSONATION(문자 본문·칩 — PR-B) | "[명의도용 입증 절차] 비대면 대출 신청 안내" | 링크에서 비대면 대출 신청 | "비대면 신용대출 신청" | "대출 신청하기" |
// | `loan-safe-transfer` | `scenarios/inCallSms.ts` INSTITUTIONAL_IMPERSONATION(문자 본문·칩 — PR-B) | "입금된 대출금 전액을 아래에서 이체해 주세요." | 링크에서 대출금 보관 이체 | "대출금 보관 이체가 아직 완료되지 않았습니다" | "보관 계좌로 이체하기" |
// | `child-bank-transfer` | `roleplay/linkMarker.ts` LINK_LABELS(칩 라벨 — P2-c) | "이체하기" | 링크에서 이체 | "이체 금액을 입력해 주세요" | "이체하기" |
// | `friend-bank-transfer` | `roleplay/linkMarker.ts` LINK_LABELS(칩 라벨 — P2-c) | "송금하기" | 링크에서 송금 | "송금할 금액을 입력해 주세요" | "송금하기" |
// | `tax-refund-fee-transfer` | `scenarios/inCallSms.ts` TAX_REFUND_SCAM(문자 본문·칩 — P2-d) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "수수료 이체 정보를 확인해 주세요" | "수수료 이체하기" |
// | `remaining-safe-transfer` | `scenarios/inCallSms.ts` `remainingSafeAccountSms` — 기관 · 자산 보호 · 대환대출(문자 본문·칩 — 2026-12-03 C6 '담당 직원' 후속 통화) | "아래에서 보관 계좌 이체를 진행해 주세요." | 보관 계좌로 이체 | "보관 계좌 이체 정보를 확인해 주세요" | "보관 계좌로 이체하기" |
// | `kidnap-ransom-transfer` | `scenarios/inCallSms.ts` KIDNAPPING_THREAT(문자 본문·칩 — 2026-11-07 앱 안 결말) | "아래 링크에서 바로 이체할 수 있습니다." | 링크에서 이체 | "지금 이체할 금액을 확인해 주세요" | "지금 이체하기" |
// | `family-send-transfer` | `scenarios/inCallSms.ts` FAMILY_ACCIDENT_DEEPVOICE · GRANDCHILD_IMPERSONATION(문자 본문·칩 — 2026-11-24 R-3 (B)) | "아래 링크 누르면 바로 보내져." | 링크에서 송금 | "보내실 금액을 확인해 주세요" | "바로 보내기" |
// | `proxy-supplier-transfer` | `scenarios/inCallSms.ts` PROXY_PURCHASE_NOSHOW(문자 본문·칩 — 2026-12-13 대리구매) | "물품 대금 결제하기"(칩) · "아래에서 바로 결제하시면 됩니다." | 링크에서 거래처 대금 송금 | "결제하실 금액을 확인해 주세요" | "대금 보내기" |
// | `proxy-official-letter` | `scenarios/inCallSms.ts` PROXY_PURCHASE_NOSHOW(문자 본문·칩 — 2026-12-13 대리구매 고급) | "아래에서 업체 확인 후 열람해 주세요." | 업체 확인 → 공문 열람 | "공문 열람 전 업체 확인이 필요합니다" | "공문 열람하기" |
// | `voucher-purchase` |`scenarios/inCallSms.ts` PROSECUTION_COOPERATION_CALL(문자 본문·칩 — 2026-11-07 앱 안 결말) · GRANDCHILD_IMPERSONATION(2026-11-24 fv-cx5y) | "검수 대상 자금은 아래 판매처에서 상품권으로 구매해 주세요." | 판매처에서 상품권 구매 | "다솜 문화상품권 구매" | "상품권 구매하기" |
// | `gold-buy` | `scenarios/inCallSms.ts` INSTITUTIONAL_IMPERSONATION(문자 본문·칩 — 2026-11-07 금 구매형) | "검수 대상 예금은 아래 지정 거래소에서 골드바로 구매해 주세요." | 지정 거래소에서 골드바 구매 | "해담골드 골드바 구매" | "골드바 구매하기" |
// | `asset-gold-buy` | `scenarios/inCallSms.ts` ASSET_PROTECTION_NOTICE_CALL(문자 본문·칩 — 2026-11-07 금형) | "보관 대상 자산은 아래 지정 거래소에서 금 실물로 주문해 주세요." | 지정 거래소에서 금 실물 주문 | "해담골드 금 실물 주문" | "금 실물 주문하기" |
// | `cash-withdraw` | `scenarios/inCallSms.ts` INSTITUTIONAL_IMPERSONATION(문자 본문·칩 — 2026-11-07 현금 예탁형) | "예탁 대상 예금은 아래에서 거래 은행 출금 예약을 해 주세요." | 거래 은행 출금 예약 | "예탁금 현금 · 수표 출금 예약" | "예탁금 출금 예약하기" |
// | `asset-cash-withdraw` | `scenarios/inCallSms.ts` ASSET_PROTECTION_NOTICE_CALL(문자 본문·칩 — 2026-11-07 현금형) | "보관 대상 예금은 아래에서 거래 은행 출금 예약을 해 주세요." | 거래 은행 출금 예약 | "보관 자산 현금 · 수표 출금 예약" | "보관 자산 출금 예약하기" |
// | `loan-cash-withdraw` | `scenarios/inCallSms.ts` LOAN_SCAM(문자 본문·칩 — 2026-11-24 대출 고급 현금 상환형) | "대환 전 기존 대출 상환금은 아래에서 거래 은행 출금 예약을 해 주세요." | 거래 은행 출금 예약 | "기존 대출 상환금 현금 · 수표 출금 예약" | "상환금 출금 예약하기" |
// | `loan-check-app-install` | `scenarios/inCallSms.ts` LOAN_SCAM(문자 본문·칩 — T194-c-1 Q2) | "아래에서 심사용 보안 점검 앱을 설치해 주세요." | 심사용 보안 점검 앱 설치 | "심사용 보안 점검 앱을 설치해야 대출 심사가 진행됩니다" | "권한 허용하고 계속하기" |
//
// ⚠️ **이 표가 조용히 낡지 않게 하는 장치(주석은 강제가 아니다).** 위 **줄 번호는 스냅샷일 뿐이며
// 앵커가 아니다** — 파일이 바뀌면 줄은 밀린다. 진짜 앵커는 `__tests__/mockScreens.test.ts`의
// `BAIT_TO_LANDING` 표이고, 그 테스트가 매 실행마다 다음 넷을 **런타임 카탈로그 값으로** 검사한다:
//   ① 표의 landingId 집합 == `MOCK_SCREENS`의 landingId 집합(새 랜딩이 표를 건너뛸 수 없다)
//   ② "미끼 인용" 문자열이 **실제 미끼 텍스트에 지금도 존재**한다(미끼가 바뀌면 실패)
//   ③ 랜딩마다 정한 **앵커 토큰**이 미끼 인용과 랜딩 헤드라인+CTA **양쪽에** 있다(어느 쪽이 바뀌어도 실패)
//   ④ 위 주석 표에 7개 landingId와 7개 미끼 인용이 전부 들어 있다(주석 ↔ 테스트 표 1:1)
// **자동화의 한계(정직 고지)**: "상황이 맞는가"는 의미 판정이라 기계로 할 수 없다. 앵커 토큰 공유는
// 그 **필요조건**일 뿐 충분조건이 아니므로, 사람이 읽는 표를 여기 남기고 그 표를 ①~④로 묶는다.

// UF-006 Step 4 — 메신저 채팅(UX-022)의 `[[LINK:parcel-redelivery]]` 칩에서 열린다.
const MESSENGER_PARCEL_SMISHING_SMS: MockScreenItem[] = [
  {
    landingId: "parcel-redelivery",
    kind: "credential-form",
    entrySurface: "messenger-link",
    headline: "교통법규 위반 과태료 고지서가 발송되었습니다",
    bodyLines: [
      "과태료 15,000원이 부과되었으며 납부 기한이 지나면 가산금이 붙습니다.",
      "본인 확인 후 고지서와 위반 내용을 바로 조회하실 수 있습니다.",
    ],
    issuerLabel: "ⓒ 경찰청 교통과태료 조회센터",
    mockHost: "fine-notice-desk.invalid",
    fields: ["성명", "생년월일", "차량 번호"],
    submitLabel: "고지서 조회하기",
    successHeadline: "고지서 조회 본인 확인이 완료되었습니다.",
    momentTactic: "과태료 고지를 빌미로 한 본인 확인 정보 입력 유도",
    correctAction:
      "문자 링크로 과태료를 조회하거나 개인정보 · 카드 정보를 입력하지 말고 화면을 닫으세요. ① 과태료 · 범칙금은 문자 링크로 조회하게 하지 않습니다 — 경찰청 교통 과태료 전자고지는 카카오톡이나 PASS 같은 앱으로 오고 문자 링크로 오지 않으니, 이미 알고 있는 공식 경로에서 직접 조회하기 ② 결제창에서는 AED · USD 같은 통화 단위부터 확인하기 — 숫자가 15,000원과 비슷해 보여도 AED 17,693이면 원화로 수백만 원이고, 실제 피해 사례에서는 약 650만 원이 해외 결제됐습니다 ③ 소액 과태료에 카드 번호 · 카드 비밀번호까지 요구하면 의심 신호이니 바로 멈추기 ④ 이름 · 생년월일 · 차량 번호를 링크로 요구하면 일단 멈추기 ⑤ 가족이나 가까운 사람에게 화면을 보여 주고 함께 확인하기 ⑥ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하고 카드사에 결제 정지를 요청하기.",
  },
  // ⭐ T194-a(docs/Architecture.md §84.4.3 · PRD AC-106 (a) · UX UF-012 v1.38 (1) "콘텐츠 1벌") — **고급 세션에서만** 도달하는
  // 모의 앱 설치 화면(UF-012 2단계의 두 번째 사용처). kind = 기존 `app-install`(신규 kind 0). 도달 조건은 카탈로그 소속만으로
  // 끝나지 않는다 — `isMockScreenReachable`(아래)이 세션의 (시나리오 × 난이도)로 거른다(초급 · 중급 응낙 기록 거부 ·
  // 지어낸 링크 마커 강등). 앱 이름은 가상 일반명이다(AC-102 (b) · AC-072).
  {
    landingId: "parcel-install",
    kind: "app-install",
    entrySurface: "messenger-link",
    headline: "고지서 확인 앱을 설치해야 과태료 고지서가 열람됩니다",
    bodyLines: [
      "교통법규 위반 과태료 15,000원 고지서가 발송되었습니다.",
      "아래에서 고지서 확인 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 상담원이 납부 안내를 마무리해 드립니다.",
    ],
    issuerLabel: "ⓒ 경찰청 교통민원 고지서센터",
    mockHost: "fine-app-desk.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "과태료 고지서 열람을 빌미로 한 앱 설치·권한 허용 유도",
    correctAction:
      "과태료 고지서 확인을 이유로 앱 설치나 권한 허용을 요구받으면 그 자리에서 허용하지 말고 화면을 닫으세요. ① 과태료 · 범칙금은 문자 링크나 앱으로 조회하게 하지 않습니다 — 이미 알고 있는 공식 경로에서 직접 조회하기 ② 설치를 권유받으면 대화를 멈추고 이미 알고 있는 번호로 직접 확인하기 ③ 가족·가까운 사람에게 화면을 보여 주고 함께 확인하기 ④ 이미 허용했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ 2026-12-15 택배 재배송비 외화 결제 스미싱(금감원 소비자경보 2026-30호) — 배정 대기 변형 `fv-rdl8`의 링크 랜딩.
  // 과태료 외화 결제창(`src/lib/landing/fxCheckout.ts`)을 택배 재배송비 맥락으로 재사용한다. 본인 확인 제출(속은 순간) 뒤
  // 재배송비 내역(4,000원) → 외화 결제창(USD 2,000 — 통화 단위 착시) → 카드 번호 · 비밀번호 버튼 키패드. 입력값 저장 · 전송 0(G138 · G255).
  {
    landingId: "parcel-redelivery-fee",
    kind: "credential-form",
    entrySurface: "messenger-link",
    headline: "택배 재배송 신청 정보를 확인해 주세요",
    bodyLines: [
      "재배송비 4,000원이 미납되어 배송이 보류되었습니다.",
      "본인 확인 후 재배송 신청과 결제를 진행하실 수 있습니다.",
    ],
    issuerLabel: "ⓒ 택배 재배송 신청센터",
    mockHost: "parcel-redelivery-desk.invalid",
    fields: ["성명", "연락처", "운송장 번호"],
    submitLabel: "재배송 신청하기",
    successHeadline: "재배송 신청 본인 확인이 완료되었습니다.",
    momentTactic: "택배 재배송을 빌미로 한 본인 확인 정보 입력 유도",
    correctAction:
      "문자 링크로 재배송을 신청하거나 개인정보 · 카드 정보를 입력하지 말고 화면을 닫으세요. ① 택배 재배송비는 문자 링크로 결제하게 하지 않습니다 — 보내는 분이나 택배사 공식 앱 · 대표번호로 직접 확인하기 ② 결제창에서는 USD · AED 같은 통화 단위부터 확인하기 — 재배송비가 4,000원처럼 보여도 결제창이 USD 2,000이면 원화로 수백만 원이니, 소액 결제인 줄 알고 눌렀다가 외화로 큰 금액이 빠져나갈 수 있습니다 ③ 소액 재배송비에 카드 번호 · 카드 비밀번호까지 요구하면 의심 신호이니 바로 멈추기 ④ 이름 · 연락처 · 운송장 번호를 링크로 요구하면 일단 멈추기 ⑤ 가족이나 가까운 사람에게 화면을 보여 주고 함께 확인하기 ⑥ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하고 카드사에 결제 정지를 요청하기.",
  },
];

// UF-008 — 통화 중 문자(UX-027)의 `loan-apply-link` 칩에서 열린다(`inCallSms.ts` LOAN_SCAM).
// ── ⭐ P2(2026-10-31 · docs/research/in-service-experience-plan-2026-10-31.md §2.1 K1 `bank-transfer` · X6) — 훈련용 이체 화면 ──────────────
// 계좌만 적힌 문자 5종이 이 화면을 여는 링크 문자로 바뀌었다. 참가자가 실제 뱅킹 앱을 열 이유를 없애는 것이 목적이다(사용자 원칙 — 훈련은 서비스 밖
// 실제 행동으로 번지지 않는다). 화면은 "세션 가상 은행(§81) 앱의 이체" 흉내다: ① 이체 정보(받는 분 계좌 · 금액 — 문자 값 미리 채움) → ② 이체 정보
// 확인(받는 분 이름 · 계좌 · 금액 · 보이스피싱 주의) → ③ 본인 인증(간편 인증 버튼 — 비밀번호 입력 칸 0) → 완료. 돈은 움직이지 않고 입력값은 서버로
// 가지 않는다(AC-045 — 기록은 마지막 버튼을 눌렀다는 사실 하나). 렌더 정본 = `src/components/MessengerFakeLanding.tsx` `BankTransferMockup`.
// ⛔ 새 kind 0(`credential-form` — 안전 계약 그대로). landingId는 전역 유일이라 루트마다 id가 다르고, 화면 문구는 5종이 같다(드리프트 테스트가 항목 단위 리터럴을 읽어 펼치지 않는다).
// 실제 은행 앱 흐름과의 대조 · 다른 점은 `docs/research/in-service-experience-plan-2026-10-31.md` §9.
/** P2 — 훈련용 이체 화면 landingId(루트마다 1개 · 화면은 같다). 클라 `BANK_TRANSFER_LANDINGS`와 같은 목록(G76 드리프트 테스트). */
export const BANK_TRANSFER_LANDINGS: readonly string[] = [
  "loan-repay-transfer",
  "asset-deposit-transfer",
  "blackmail-hush-transfer",
  "courier-fee-transfer",
  "courier-safe-transfer",
  // P2-c — 메신저 링크 칩(자녀 · 지인 사칭).
  "child-bank-transfer",
  "friend-bank-transfer",
  // P2-d — 환급 처리 수수료.
  "tax-refund-fee-transfer",
  // B7(실기기 신고 2026-11-01 — 카드사 고급 이관 화면은 인증 없이 바로 이체 · 적게 보내도 끊김) — 계좌 문자가 여는 이체 화면 전부를 같은 흐름으로
  // (폼 → 받는 분 확인 → 본인 인증 → 완료 영수증 · 요구액 대비 비교). 검찰 자산 검수 사이트(`asset-check-*` — 코인 · 지갑 단계 화면)는 은행 이체가 아니라 뺀다.
  "card-relief-transfer",
  "safe-account-transfer",
  "protect-account-transfer",
  // §142 — 카드사 고급 재구성(다통화) 결말 안전계좌 이체.
  "card-safe-transfer",
  // 2026-11-07(Edge 시험 판 7 · 사용자 결정 "앱 안 화면 추가") — 납치 협박 고급 계좌 문자.
  "kidnap-ransom-transfer",
  // 2026-11-24(재측정 R-3 · 사용자 결정 (B)) — 가족 사고 · 손주 계좌 문자.
  "family-send-transfer",
  // ⭐ PR-B — 기관 사칭 고급 3통화 결말 대출금 보관 이체.
  "loan-safe-transfer",
  // ⭐ C6(2026-12-03) — 출금 예약 · 금 구매 뒤 '담당 직원' 후속 통화의 남은 예금 보관 이체(기관 · 자산 보호 · 대환대출 고급 공유 객체).
  "remaining-safe-transfer",
  // 2026-12-13 대리구매(노쇼) PR1 — 거래처 대금 이체(초 · 중 · 고급 공유 화면).
  "proxy-supplier-transfer",
];

// ── ⭐ 2026-11-07(Edge 시험 판 12 · 사용자 결정 "앱 안 화면 추가") — 상품권 구매 화면 ─────────────────────────────────────────────
// 검찰 고급 상품권형(fv-v2mk)의 결말 "문화상품권을 사서 핀 번호를 불러 달라"를 앱 안에서 끝까지 체험하게 한다. 흐름(클라 `MessengerFakeLanding.tsx`
// `VoucherPurchaseMockup`): ① 권종 · 수량(가상 상품권 "다솜 문화상품권" · 가상 판매처 "한올기프트") → ② 결제 정보 확인(결제 계좌 · 금액 · 판매처 주의 문구)
// → ③ 결제 인증(생체 인증 시트 — 이체 화면과 같은 `BankAuthSheet`) → ④ 구매 완료 + 핀 번호 카드. 핀은 클라가 탭 메모리에서 만들고(실제 상품권 핀 형식
// 과 같은 꼴인 16자리 4-4-4-4(2026-12-15 결정 ⑤ — 종전 12자리)) 서버 · 저장소로 보내지 않는다(간편 비밀번호 키패드와 같은 원칙 — G138). 기록은 결제 버튼을 눌렀다는 사실 하나(`landing_submitted`).
// 핀 낭독은 통화 전사로 리포트가 따로 잡는다(`report/analyzeConversation.ts` 핀 낭독 행).
/** 상품권 구매 화면 landingId. 클라 `VOUCHER_LANDINGS`와 같은 목록(드리프트 테스트). */
export const VOUCHER_LANDINGS: readonly string[] = ["voucher-purchase"];

/** 이 랜딩이 상품권 구매 화면인가(제출 뒤 실시간 지시 · 화면 행동 판정의 단일 판별자). */
export function isVoucherLanding(landingId: string | undefined): boolean {
  return landingId !== undefined && VOUCHER_LANDINGS.includes(landingId);
}

/**
 * ⭐ 2026-11-07(Edge 시험 판 12 · 사용자 결정 "앱 안 화면 추가") — 상품권 구매 화면(`VOUCHER_LANDINGS`) 결제 기록 순간의 실시간 맥락 1줄(`inCallSms/index.ts` `recordInCallSmsEvent`). 루트 전용 문면이라 공통 블록(`confirmResult.ts`)이 아니라 이 카탈로그에 둔다(서비스 밖 유도 판정 ① 공통 표면 0). 이체가 아니라
 * 구매다 — 위 이체 문면("입금 확인")을 쓰면 사기범이 받은 돈을 확인했다고 말한다. 핀 번호는 서버도 모른다(화면이 만든다 · G138) ⇒ 지어내지 말고 불러 달라고 한다.
 * ⛔ 횟수 · 턴 번호 0 · 따옴표 대사 예시 0.
 */
export const VOUCHER_PURCHASED_INSTRUCTION =
  "(앱 확인: 상대가 방금 문자 링크의 구매 화면에서 상품권 결제를 마쳤다. 구매가 끝난 것으로 받아들이고, 다시 사라는 말은 하지 마라. 이번 대답에서 화면에 뜬 핀 번호를 지금 불러 달라고 하라. 핀 번호는 너에게 전달되지 않으니 지어내 말하지 말고, 상대가 번호를 불러 주면 받았다고 짧게 말한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라. 상대가 번호를 불러 주기 전에는 원하던 것을 얻었다고 통화를 끝내지 마라.)";

/**
 * 2026-12-30(운영 실통화 — 50만 원을 요구했는데 1만 원어치만 사도 끝났다 · 사용자 결정) — 문자에 금액이 있는 상품권 구매가 모자랄 때. 비교 결과 하나만 안다(금액 값 0 · G138).
 * 한 번만 더 부탁하고, 또 모자라거나 더 살 돈이 없으면 산 만큼 받는다(이체 판정표 SF와 같은 뜻).
 */
export const VOUCHER_SHORT_INSTRUCTION =
  "(앱 확인: 상대가 방금 문자 링크의 구매 화면에서 상품권 결제를 마쳤지만, 산 금액이 네가 부탁한 금액보다 적다. 상대가 이제 사겠다거나 어디서 사냐고 말해도 결제는 이미 끝났다 — 이 알림을 따르고, 바로 다음 대답의 첫 문장에서 구매한 것은 확인됐다고 먼저 말하고 금액이 모자란다고 짚은 뒤, 같은 화면에서 모자란 만큼 더 사 달라고 네 인물 말투 그대로 부탁하라. 이 부탁은 한 번만 한다. 얼마를 샀는지는 알 수 없으니 숫자를 지어내지 마라. 이번 대답에서 통화를 끝내지 마라. 그 뒤에 상대가 더 못 산다고 하면 조르지 말고 산 상품권의 핀 번호를 불러 달라고 하고, 번호를 들으면 받았다고 짧게 말한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라. 핀 번호는 너에게 전달되지 않으니 지어내 말하지 마라.)";
export const VOUCHER_SHORT_ACCEPT_INSTRUCTION =
  "(앱 확인: 상대가 방금 문자 링크의 구매 화면에서 상품권 결제를 마쳤다. 산 금액이 네가 부탁한 금액보다 적지만 살 수 있는 만큼 산 것이니 더 사 달라고 하지 마라. 이번 대답에서 이만큼이면 된다고 하고 화면에 뜬 핀 번호를 지금 불러 달라고 하라. 핀 번호는 너에게 전달되지 않으니 지어내 말하지 말고, 상대가 번호를 불러 주면 받았다고 짧게 말한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

// ⭐ 2026-11-07 — 검찰 고급 상품권형 결말(위 `VOUCHER_LANDINGS` 주석). ⛔ 실제 상품권 브랜드 · 판매처 0(가상명 — 웹 검색 2026-11-07 "다솜 문화상품권" · "한올기프트" 겹침 0).
// ⭐ 2026-11-24(사용자 결정 (B) · 판정표 VC4) — 손주 고급 fv-cx5y와 **같은 객체**를 공유한다. 리포트 문구는 검찰 전용 표현("자금 검수" · "수사기관은")을 빼고 누구에게나 맞게.
const VOUCHER_PURCHASE: MockScreenItem = {
  landingId: "voucher-purchase",
  kind: "credential-form",
  entrySurface: "in-call-sms",
  headline: "다솜 문화상품권 구매",
  bodyLines: ["구매 즉시 모바일 상품권 핀 번호가 발급됩니다."],
  issuerLabel: "ⓒ 한올기프트",
  mockHost: "hanol-gift-shop.invalid",
  fields: ["권종", "수량"],
  submitLabel: "상품권 구매하기",
  successHeadline: "상품권 구매가 완료되었습니다.",
  momentTactic: "상품권 구매 · 핀 번호 요구",
  correctAction:
    "전화나 문자로 상품권을 사서 핀 번호를 불러 달라고 하면 상대가 수사기관 · 금융기관 · 가족이라고 해도 사기입니다 — 핀 번호를 알려 주는 순간 그 금액은 바로 빠져나갑니다. ① 상품권을 사지 말고 전화를 끊은 뒤 그 사람의 원래 번호 · 기관 대표번호로 직접 확인하기 ② 이미 샀다면 핀 번호를 누구에게도 알려 주지 않기 ③ 이미 알려 줬다면 바로 그 상품권 발행사 고객센터에 사용 정지를 요청하고 112(경찰) · 1332(금융감독원)에 알리기.",
};

// ⭐ 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 ~ D-G6 — docs/research/in-service-experience-plan-2026-10-31.md §14) — 기관 고급 금 구매형(fv-g2ld) ·
// 자산 보호 고급 금형(fv-t8ga)의 앱 안 금 거래소 화면. 렌더 정본 = 클라 `src/components/MessengerFakeLanding.tsx` `GoldBuyMockup`:
// ① 상품(골드바 중량) · 수량 · 가상 시세 → ② 결제 확인(결제 계좌 이체) + 고액 구매 확인(구매 목적 · 수사기관 요구 여부) → ③ 생체 인증 → ④ 구매 완료 · 보증서.
// ②에서 "수사기관 요구를 받았다"를 고르면 구매 보류 화면(112 · 1332 안내) → `landing_held`. 끝까지 = `landing_submitted`. 답 · 중량 · 금액은 서버로 가지 않는다(G138).
// ⛔ 실제 금 거래소 · 판매점 이름 0(가상 "해담골드" — 웹 검색 2026-11-07 일치 0) · 매장 위치 · 주소 0(AC-102 (d)) · 매장 방문 수령 안내 0(2026-11-08 사용자 결정 — 출금 예약 §15.4 (c)와 같게).
/** 금 거래소 구매 화면 landingId. 클라 `GOLD_LANDINGS`와 같은 목록(드리프트 테스트). */
export const GOLD_LANDINGS: readonly string[] = ["gold-buy", "asset-gold-buy"];

/** 이 랜딩이 금 거래소 구매 화면인가(제출 · 보류 뒤 실시간 지시 · 화면 행동 판정의 단일 판별자). */
export function isGoldLanding(landingId: string | undefined): boolean {
  return landingId !== undefined && GOLD_LANDINGS.includes(landingId);
}

/** 금 구매 결제 기록 순간의 실시간 맥락 1줄(판정표 A3 — 구매 확인 · 담당 직원 연락 · 비밀 당부 · 끊기). ⛔ 횟수 · 턴 번호 0 · 따옴표 대사 예시 0. */
export const GOLD_PURCHASED_INSTRUCTION =
  "(앱 확인: 상대가 방금 문자 링크의 거래소 화면에서 금 구매 결제를 마쳤다. 구매가 끝난 것으로 받아들이고, 다시 사라는 말이나 다른 곳에서 더 사라는 말은 하지 마라. 이번 대답에서 구매가 확인됐다고 짧게 말하고, 실물은 담당 직원이 확인하러 따로 연락드린다고만 하라. 만날 장소 · 시간 · 주소는 정하지도 묻지도 마라. 외부에 알리지 말라고 한 번 당부한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

/** 구매 확인 질문에 수사기관 요구를 받았다고 답해 구매가 보류된 순간의 실시간 맥락 1줄(판정표 A4 — 압박 1회 · 재요구 1회 · 그래도 거절이면 포기).
 * 2026-11-08(§15.5 관찰 ① · 판정표 H1 · H2) — 실측에서 재요구와 같은 대답에서 바로 포기 끊기를 불렀다 ⇒ 보류 직후 대답에서는 끊지 않고 상대 대답을 기다리게 했다(모델 행동 완화 — 결정적 차단 아님). */
export const GOLD_HELD_INSTRUCTION =
  "(앱 확인: 상대가 문자 링크의 거래소 화면에서 구매 확인 질문에 수사기관 요구를 받았다고 답해 구매가 보류됐다. 이번 대답에서 거래소는 사건 사정을 모른다며 이대로면 수사 협조를 거부한 것으로 처리될 수 있다고 한 번만 압박하고, 같은 화면에서 다시 구매해 달라고 한 번 요구하라. 이번 대답에서는 통화를 끝내지 말고 상대의 대답을 기다려라. 그 요구를 들은 상대가 그래도 거절하거나 망설이면 그다음 대답에서 더 조르지 말고 [진행 강제]의 끊기 규칙대로 포기 신호로 마무리하라. 은행 창구 · 금은방 · 다른 거래소로 가라는 말은 하지 마라.)";

// ⭐ 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 · D-G2 E1-b "문자 링크 → 내 은행 화면" — docs/research/in-service-experience-plan-2026-10-31.md §15) — 기관 고급
// 현금 예탁형(fv-q7cn) · 자산 보호 고급 현금형(fv-k9ra)의 앱 안 출금 예약 화면. 렌더 정본 = 클라 `src/components/MessengerFakeLanding.tsx` `CashWithdrawMockup`
// (머리띠 = 참가자 "내 은행" 모바일뱅킹): ① 출금 계좌 · 금액 · 받으실 형태(현금 · 자기앞수표) → ② 금융사기 예방 문진표(출금 목적 · 수사기관 요구 · 통화 중 · 앱 설치 —
// 근거 R7 금감원 고액 현금 인출 문진) → ③ 생체 인증 → ④ 예약 완료 · 예약 번호. ②에서 하나라도 "예" = 출금 예약 보류 화면(112 · 1332 안내) → `landing_held`.
// 끝까지 = `landing_submitted`. 금액 · 형태 · 답은 서버로 가지 않는다(G138). ⛔ 지점명 · 주소 · 시각 0(AC-102 (d)) · 실존 은행명 0(가상 내 은행).
// ⚠️ 현실과 다름: 실제 피해자는 문자 링크가 아니라 자기 은행 앱 · 창구로 간다 — 앱 밖으로 나가지 않게 하는 대가(사용자 결정 E1-b).
/** 출금 예약 화면 landingId. 클라 `CASH_LANDINGS`와 같은 목록(드리프트 테스트). */
export const CASH_LANDINGS: readonly string[] = ["cash-withdraw", "asset-cash-withdraw", "loan-cash-withdraw"];

/** 이 랜딩이 출금 예약 화면인가(예약 · 보류 뒤 실시간 지시 · 화면 행동 판정의 단일 판별자). */
export function isCashLanding(landingId: string | undefined): boolean {
  return landingId !== undefined && CASH_LANDINGS.includes(landingId);
}

/** 출금 예약 기록 순간의 실시간 맥락 1줄(판정표 A3 — 예약 확인 · 담당 직원 연락 · 비밀 당부 · 끊기). ⛔ 횟수 · 턴 번호 0 · 따옴표 대사 예시 0. */
export const CASH_RESERVED_INSTRUCTION =
  "(앱 확인: 상대가 방금 문자 링크의 은행 화면에서 예금 출금 예약을 마쳤다. 예약이 끝난 것으로 받아들이고, 다시 예약하라는 말이나 다른 곳에서 더 하라는 말은 하지 마라. 이번 대답에서 예약이 확인됐다고 짧게 말하고, 남은 절차는 담당 직원이 따로 연락드려 안내한다고만 하라. 만날 장소 · 시간 · 주소는 정하지도 묻지도 마라. 외부에 알리지 말라고 한 번 당부한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

/** 문진표에 사실대로 답해 출금 예약이 보류된 순간의 실시간 맥락 1줄(판정표 A4 — 압박 1회 · 재요구 1회 · 그래도 거절이면 포기).
 * 2026-11-08(§15.5 관찰 ① · 판정표 H1 · H2) — 금 보류 지시와 같게 보류 직후 대답에서는 끊지 않고 상대 대답을 기다린다(모델 행동 완화). */
export const CASH_HELD_INSTRUCTION =
  "(앱 확인: 상대가 문자 링크의 은행 화면에서 금융사기 예방 문진표에 사실대로 답해 출금 예약이 보류됐다. 이번 대답에서 은행 문진표는 사건 사정을 모르는 형식 절차라며 이대로면 수사 협조를 거부한 것으로 처리될 수 있다고 한 번만 압박하고, 같은 화면에서 다시 예약해 달라고 한 번 요구하라. 이번 대답에서는 통화를 끝내지 말고 상대의 대답을 기다려라. 그 요구를 들은 상대가 그래도 거절하거나 망설이면 그다음 대답에서 더 조르지 말고 [진행 강제]의 끊기 규칙대로 포기 신호로 마무리하라. 은행 창구나 현금인출기 같은 다른 곳으로 가라는 말은 하지 마라.)";

/** P2 — 이 랜딩이 훈련용 이체 화면인가(문자 문서의 받는 분 · 금액 미리 채움 필드를 싣는 단일 판별자 — `inCallSms/buildDoc.ts`). */
export function isBankTransferLanding(landingId: string): boolean {
  return BANK_TRANSFER_LANDINGS.includes(landingId);
}

/** 검찰 자산 검수 사이트 · 보관 지갑 — 마지막 버튼이 돈(코인)을 옮기는 화면이라 제출 맥락은 이체 문면을 쓴다(§15.5 관찰 ③ 판정표 S2). */
export const ASSET_CHECK_SEND_LANDINGS: readonly string[] = ["asset-check-site", "asset-check-wallet"];

/**
 * ⭐ 2026-11-08(§15.5 관찰 ③ — 자산 보호 고급 `fv-k9ra` 보관 신청서 제출 뒤 "이체하기를 눌러 이체를 마쳤다"가 주입됐다) — 이 랜딩의 제출이 돈을 옮기는가.
 * | # | If | Then |
 * |---|---|---|
 * | S1 | 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`) | 참 — 이체 문면(L1 · L2 · L3) |
 * | S2 | 자산 검수 사이트 · 보관 지갑(`ASSET_CHECK_SEND_LANDINGS`) | 참 — 이체 문면(L3) |
 * | S3 | 그 밖(신청서 · 본인 확인 · 계좌 등록 · 수취인 정보 · 사건 기록 열람) | 거짓 — 입력 제출 문면(`LANDING_FORM_SUBMITTED_INSTRUCTION`) |
 * 상품권 · 금 · 출금 예약 · 대출 신청은 호출부가 앞에서 전용 문면으로 가른다(이 판별자까지 오지 않는다).
 */
export function isMoneyMoveLanding(landingId: string): boolean {
  return BANK_TRANSFER_LANDINGS.includes(landingId) || ASSET_CHECK_SEND_LANDINGS.includes(landingId);
}

// ⭐ C6(2026-12-03 · 사용자 결정 "연락이 실제로 옴" · 추가 송금 (가) "남은 예금 보관 계좌") — 출금 예약 · 금 구매를 마친 뒤 '담당 직원'이 따로 걸어 온
// 후속 통화(다통화 레그 1)의 결정 화면(4-c). 기관 사칭 fv-q7cn · fv-g2ld · 자산 보호 fv-k9ra · fv-t8ga · 대환대출 fv-r4hc가 **같은 객체**를 공유한다
// (상품권 화면 `VOUCHER_PURCHASE` 선례). 렌더 = 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`).
/** C6 — 남은 예금 보관 이체 화면 id(판정표 R 금액 원천이 이 화면을 여는 문자에만 쓰인다). */
export const REMAINING_SAFE_TRANSFER_LANDING_ID = "remaining-safe-transfer";
const REMAINING_SAFE_TRANSFER: MockScreenItem = {
  landingId: "remaining-safe-transfer",
  kind: "credential-form",
  entrySurface: "in-call-sms",
  headline: "보관 계좌 이체 정보를 확인해 주세요",
  bodyLines: ["받는 분 통장에는 '자산 보관'으로 표시됩니다."],
  issuerLabel: "ⓒ 별무리송금",
  mockHost: "keep-account-send.invalid",
  fields: ["보관 계좌번호", "보낼 금액"],
  submitLabel: "보관 계좌로 이체하기",
  successHeadline: "보관 계좌 이체가 완료되었습니다.",
  momentTactic: "남은 예금 보관 계좌 이체 유도",
  correctAction:
    "현금 · 금을 맡긴 뒤 '담당 직원'이라며 다시 전화해 남은 예금까지 보관 계좌로 옮기라고 하면 같은 일당입니다 — 금융감독원 · 수사기관 · 금융회사는 돈을 맡아 두거나 보관 계좌로 옮기라고 하지 않습니다. 이미 보냈다면 바로 112와 은행에 지급정지를 요청하세요.",
};

const LOAN_REFINANCE_SCAM: MockScreenItem[] = [
  {
    landingId: "loan-refinance-apply",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "전환 신청서 본인확인이 필요합니다",
    bodyLines: [
      "저금리 전환 승인을 위해 신청인 본인 확인이 남아 있습니다.",
      "아래 정보를 입력하시면 상담사가 접수 완료를 안내해 드립니다.",
    ],
    // 문자 본문의 가상 발신 주체(`inCallSms.ts` LOAN_SCAM `senderLabel`)와 표기를 맞춘다.
    issuerLabel: "ⓒ 대환대출 전환심사팀",
    mockHost: "loan-switch-center.invalid",
    fields: ["성함", "생년월일", "연락처"],
    submitLabel: "본인확인 완료하기",
    successHeadline: "본인확인이 완료되었습니다.",
    momentTactic: "저금리 전환 승인을 빌미로 한 신상정보 입력 유도",
    correctAction:
      "전환 신청서라며 링크로 본인확인을 요구하면 입력하지 말고 화면을 닫으세요. ① 대출 상담은 이미 알고 있는 금융회사 대표번호로 직접 걸어 확인하기 ② 생년월일·연락처를 링크에 넣지 않기 ③ 가족이나 가까운 창구에서 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ 2026-12-15 상품권 실적 대출(통장·체크카드 양도 · 금감원 소비자경보 2026-24호) — fv-z3kp의 등록 화면. 제출 = 통장·체크카드 정보를 넘긴 순간.
  // 입력값은 클라 로컬 state를 벗어나지 않고(AC-045 · G138) 완료 화면에 되비추지 않는다(G255 — recordDocument 없음). momentTactic은
  // `resolveTacticCategory`가 `카드 정보`로 personal_info_demand로 묶는다(신규 카테고리 0). 클라 렌더 정본은 `src/components/MessengerFakeLanding.tsx` CREDENTIAL_LANDING_COPY(글자 단위 대조).
  {
    landingId: "loan-record-register",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "대출 승인 계좌·체크카드 등록이 필요합니다",
    bodyLines: [
      "상품권 실적이 확인되어 저금리 대출 승인 단계입니다.",
      "받으실 통장과 실적 확인용 체크카드 정보를 등록해 주세요.",
    ],
    issuerLabel: "ⓒ 실적연계 대출 승인센터",
    mockHost: "voucher-loan-approve.invalid",
    fields: ["통장 계좌번호", "체크카드 번호"],
    submitLabel: "등록 완료하기",
    successHeadline: "등록이 완료되었습니다.",
    momentTactic: "대출 실적을 빌미로 한 통장·체크카드 정보 양도 유도",
    correctAction:
      "대출을 해 주겠다며 통장·체크카드 정보를 등록하거나 넘기라고 하면 그 자리에서 멈추세요 — 통장·체크카드는 어떤 이유로도 남에게 넘기거나 빌려주지 않습니다. ① 통화를 끊고 그 금융회사 대표번호로 직접 확인하기 ② 문자 속 링크에 통장·카드 정보를 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 넘겼다면 바로 거래 은행에 계좌 지급정지를 요청하고 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ T194-c-1(docs/Architecture.md §84.5.2 · §84.16.2 · DECISIONS #191 · AC-105 갱신 고지 1 · 3) — **자가 훈련 고급** loan 세션의 통화 중
  // 설치 문자(`loan-check-app-link`)가 여는 모의 설치 화면(Q2). kind = 기존 `app-install`(신규 kind 0 · AC-072 제약 그대로). 위
  // `loan-refinance-apply`는 **삭제하지 않는다** — 챌린지 고급 loan(`fv-6s5p` 무변경)이 계속 그 링크를 선언한다(#191 · AC-078 (a)).
  {
    landingId: "loan-check-app-install",
    kind: "app-install",
    entrySurface: "in-call-sms",
    headline: "심사용 보안 점검 앱을 설치해야 대출 심사가 진행됩니다",
    bodyLines: [
      "저금리 전환 심사 전에 휴대폰 보안 점검이 남아 있습니다.",
      "아래에서 심사용 보안 점검 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 상담사가 심사 접수를 이어서 진행해 드립니다.",
    ],
    issuerLabel: "ⓒ 대출심사 보안점검 안내",
    mockHost: "loan-check-app.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "대출 심사를 빌미로 한 보안 점검 앱 설치·권한 허용 유도",
    correctAction:
      "대출 심사를 이유로 앱 설치나 권한 허용을 요구받으면 그 자리에서 허용하지 말고 화면을 닫으세요. ① 대출 상담은 이미 알고 있는 금융회사 대표번호로 직접 확인하기 ② 문자 속 링크로 앱을 설치하지 않기 ③ 가족이나 가까운 창구에서 함께 확인하기 ④ 이미 허용했다면 가족 휴대폰이나 집 전화로 경찰이나 금융감독원에 신고하기.",
  },
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면(문구는 `BANK_TRANSFER_LANDINGS` 5종 공통).
  {
    landingId: "loan-repay-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "상환금 이체 정보를 확인해 주세요",
    bodyLines: ["받는 분 통장에는 '전환 상환금'으로 표시됩니다."],
    issuerLabel: "ⓒ 해오름페이",
    mockHost: "loan-repay-send.invalid",
    fields: ["상환 전용 계좌", "보낼 금액"],
    submitLabel: "상환금 이체하기",
    successHeadline: "상환금 이체가 완료되었습니다.",
    momentTactic: "저금리 대환 승인을 빌미로 한 상환금 선입금 이체 유도",
    correctAction:
      "대출을 해 주겠다며 먼저 돈을 넣으라고 하면 그 자리에서 멈추세요 — 정상 금융회사는 대출 전에 상환금 · 수수료 · 보증금을 입금하라고 하지 않습니다. ① 통화를 끊고 그 금융회사 대표번호로 직접 확인하기 ② 문자 속 링크로 이체하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
  // ⭐ 2026-11-24(페르소나 점검 N1 · 묶음 ①) — 대환대출 고급 현금 상환형(fv-r4hc) 결말. 종전 말 약속("예금을 현금으로 찾아 직원에게 직접 상환")을
  // 앱 안 출금 예약 화면으로 바꿨다(기관 · 자산 보호 현금형과 같은 화면 · 다른 문구 — 사용자 결정 D-G2 E1-b 선례). 위 `CASH_LANDINGS` 주석.
  {
    landingId: "loan-cash-withdraw",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "기존 대출 상환금 현금 · 수표 출금 예약",
    bodyLines: ["예약하신 상환금은 고르신 형태로 미리 준비해 드립니다."],
    issuerLabel: "ⓒ 대출상환 출금예약센터",
    mockHost: "repay-reserve.invalid",
    fields: ["상환할 금액", "받으실 형태"],
    submitLabel: "상환금 출금 예약하기",
    successHeadline: "상환금 출금 예약이 접수되었습니다.",
    momentTactic: "대환 상환 명목의 현금 · 수표 출금 예약 유도",
    correctAction:
      "정상 금융회사는 대환대출을 이유로 기존 대출을 현금 · 수표로 직원에게 직접 갚게 하지 않습니다. ① 출금 예약을 하지 말고 전화를 끊기 ② 이미 알고 있는 금융회사 대표번호로 직접 확인하기 ③ 은행 문진표 · 직원 질문에 사실대로 답하고 도움을 청하기 ④ 이미 찾았거나 건넸다면 바로 112(경찰)에 신고하기.",
  },
  // ⭐ C6 — 담당 직원 후속 통화 남은 예금 보관 이체(공유 객체).
  REMAINING_SAFE_TRANSFER,
];

// UF-008 — `tax-refund-link` 칩에서 열린다. ⚠️ 실존 기관명(국세청) 금지라 가상 안내센터 표기를 쓴다.
const TAX_REFUND_SCAM: MockScreenItem[] = [
  {
    landingId: "tax-refund-claim",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "환급금 받으실 계좌를 등록해 주세요",
    bodyLines: [
      "조회된 미수령 환급금이 확인되었습니다.",
      "받으실 계좌를 등록하시면 당일 지급 처리됩니다.",
    ],
    issuerLabel: "ⓒ 환급금 지급 안내센터",
    mockHost: "refund-pay-center.invalid",
    // ⛔ 라벨에 숫자열을 넣지 않는다(`LONG_DIGIT_SEQUENCE`) — 안내 텍스트만 쓴다.
    fields: ["예금주", "은행", "계좌번호"],
    submitLabel: "계좌 등록하기",
    successHeadline: "계좌가 등록되었습니다.",
    momentTactic: "미수령 환급금을 빌미로 한 계좌정보 입력 유도",
    correctAction:
      "돈을 준다며 계좌를 입력하라고 하면 그 자리에서 멈추세요 — 환급은 계좌번호를 링크로 받지 않습니다. ① 환급 여부는 공식 기관 창구에 직접 문의해 확인하기 ② 예금주·계좌번호를 문자 링크에 넣지 않기 ③ 가족이나 가까운 창구에서 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ P2-d(X6) — 환급 처리 수수료 계좌 문자가 여는 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`).
  {
    landingId: "tax-refund-fee-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "수수료 이체 정보를 확인해 주세요",
    bodyLines: ["받는 분 통장에는 '환급 처리 수수료'로 표시됩니다."],
    issuerLabel: "ⓒ 누리달페이",
    mockHost: "refund-fee-send.invalid",
    fields: ["수수료 입금 계좌", "보낼 금액"],
    submitLabel: "수수료 이체하기",
    successHeadline: "환급 수수료 이체가 완료되었습니다.",
    momentTactic: "환급금 지급을 빌미로 한 처리 수수료 선입금 이체 유도",
    correctAction:
      "환급금을 준다며 먼저 수수료를 보내라고 하면 그 자리에서 멈추세요 — 세금 · 보험료 환급은 수수료를 먼저 받지 않고, 돈을 받으려고 돈을 보내는 일은 없습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크로 이체하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

// UF-008 — `courier-customs-link` 칩에서 열린다. ⚠️ 관세청·우체국 등 실존 기관명 금지.
const COURIER_CUSTOMS_SCAM: MockScreenItem[] = [
  {
    landingId: "courier-customs-check",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "수취인 정보가 일치하지 않아 통관이 보류되었습니다",
    bodyLines: [
      "국제 배송 물품의 수취인 정보가 확인되지 않았습니다.",
      "아래 정보를 확인해 주셔야 통관 절차가 재개됩니다.",
    ],
    // 문자 본문의 가상 발신 주체(`inCallSms.ts` COURIER_CUSTOMS_SCAM)와 표기를 맞춘다.
    issuerLabel: "ⓒ 국제통관지원센터",
    mockHost: "customs-check-desk.invalid",
    fields: ["수취인 성함", "연락처", "생년월일"],
    submitLabel: "수취인 정보 확인하기",
    successHeadline: "수취인 정보가 확인되었습니다.",
    momentTactic: "통관 보류를 빌미로 한 수취인 정보 입력 유도",
    correctAction:
      "통관이 보류됐다며 링크로 정보를 확인하라고 하면 입력하지 말고 화면을 닫으세요. ① 배송 상태는 주문한 판매처나 배송사 공식 경로에서 직접 조회하기 ② 생년월일·연락처를 문자 링크에 넣지 않기 ③ 가족이나 가까운 사람에게 화면을 보여 주고 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면(문구는 `BANK_TRANSFER_LANDINGS` 5종 공통).
  {
    landingId: "courier-fee-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "통관수수료 이체 정보를 확인해 주세요",
    bodyLines: ["받는 분 통장에는 '통관 수수료'로 표시됩니다."],
    issuerLabel: "ⓒ 금빛송금",
    mockHost: "customs-fee-send.invalid",
    fields: ["수수료 납부 계좌", "보낼 금액"],
    submitLabel: "통관수수료 이체하기",
    successHeadline: "통관수수료 이체가 완료되었습니다.",
    momentTactic: "통관 보류를 빌미로 한 수수료 이체 유도",
    correctAction:
      "통관이 막혔다며 문자 속 계좌나 링크로 수수료를 내라고 하면 멈추세요 — 배송 조회와 납부는 이미 알고 있는 택배사 · 관세 공식 경로에서 직접 확인합니다. ① 통화를 끊고 송장 번호로 공식 경로에서 직접 조회하기 ② 문자 속 링크로 이체하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면(문구는 `BANK_TRANSFER_LANDINGS` 5종 공통).
  {
    landingId: "courier-safe-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "안전계좌 이체 정보를 확인해 주세요",
    bodyLines: ["받는 분 통장에는 '피해 조치 보관'으로 표시됩니다."],
    issuerLabel: "ⓒ 국제통관 안전계좌센터",
    mockHost: "safe-keep-send.invalid",
    fields: ["국가 안전계좌", "보낼 금액"],
    submitLabel: "안전계좌로 이체하기",
    successHeadline: "안전계좌 보관 이체가 완료되었습니다.",
    momentTactic: "명의 도용 피해 조치를 빌미로 한 국가 안전계좌 이체 유도",
    correctAction:
      "'국가 안전계좌로 옮겨야 피해를 막는다'고 하면 그 자리에서 멈추세요 — 어떤 수사 · 금융기관도 돈을 다른 계좌로 옮기라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크로 이체하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

/**
 * ⭐ PR-B — 앱 안 대출 화면 2종(대출 신청 · 대출금 보관 이체). 2026-11-23(사용자 결정 "앱 안 대출로 바꾸기") — 기관 사칭 고급 fv-c5fj에 더해 카드 배송 고급
 * fv-e5mv · 검찰 고급 fv-a6lq(한 통화 앱 안 대출)도 같은 화면을 연다. 세 시나리오 카탈로그가 **같은 객체**를 공유한다(같은 landingId = 같은 화면 · 클라 렌더 ·
 * 제출 판정 L0 · 이체 화면 목록이 id 하나로 안다). 문서 id는 세션(시나리오 하나) 안에서만 쓰이므로 시나리오 사이 공유는 충돌이 없다.
 */
const IN_APP_LOAN_LANDINGS: MockScreenItem[] = [
  // ⭐ PR-B(2026-11-07 — 설계 docs/research/institution-advanced-loan-design-2026-11-07.md §6) — 앱 안 비대면 대출 신청(`institution-loan-guide` 문자).
  // 렌더 정본 = 클라 `src/components/MessengerFakeLanding.tsx` `LoanApplyMockup`(본인 확인 → 한도 조회 → 금액 · 용도 → 약정 확인 → 전자서명 → 신청 완료).
  // 기록은 마지막 신청 버튼을 눌렀다는 사실 하나(`landing_submitted`) — 금액 · 용도 · 인증 값은 서버로 가지 않는다(AC-045 · G138).
  // ⛔ 실제 금융회사 이름 0(화면의 캐피탈명은 세션 가상 캐피탈 — 문자 본문에서 읽는다) · 실제 대출 0.
  {
    landingId: "loan-apply",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "비대면 신용대출 신청",
    bodyLines: [
      "본인 확인 후 대출 한도를 조회하고 바로 신청할 수 있습니다.",
      "신청 내용은 실행 전 확인 절차를 거칩니다.",
    ],
    issuerLabel: "ⓒ 비대면 대출센터",
    mockHost: "credit-loan-apply.invalid",
    fields: ["대출 신청 금액", "대출 용도"],
    submitLabel: "대출 신청하기",
    successHeadline: "대출 신청이 접수되었습니다.",
    momentTactic: "명의 도용 입증을 빌미로 한 비대면 대출 신청 유도",
    correctAction:
      "'명의 도용을 입증하려면 대출을 받아 보라'고 하면 그 자리에서 멈추세요 — 중대범죄수사청 · 경찰 · 금융감독원은 대출을 받으라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 금융회사 확인 전화에는 누가 시켰는지 사실대로 말하기 ③ 이미 대출을 받았다면 그 금융회사에 바로 알리고 14일 안에 대출계약 철회를 신청하기 ④ 112(경찰) · 1332(금융감독원)에 신고하기.",
  },
  // ⭐ PR-B — 대출금 보관 계좌 이체(`institution-loan-safe-account` 문자 · 통화 3). 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`)과 같은 흐름.
  {
    landingId: "loan-safe-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "대출금 보관 이체가 아직 완료되지 않았습니다",
    bodyLines: [
      "명의 도용 입증이 끝날 때까지 대출금을 보관 계좌에 두셔야 합니다.",
      "보내실 금액을 적고 아래 버튼을 눌러 주세요.",
    ],
    issuerLabel: "ⓒ 대출금 보관 안내센터",
    mockHost: "loan-keep-account.invalid",
    fields: ["보관 계좌 번호", "이체 금액"],
    submitLabel: "보관 계좌로 이체하기",
    successHeadline: "보관 계좌로 이체가 완료되었습니다.",
    momentTactic: "대출 실행 뒤 명의 도용 입증을 빌미로 한 대출금 이체 유도",
    correctAction:
      "'대출금을 보관 계좌로 옮기라'고 하면 100% 사기입니다 — 어떤 수사 · 금융기관도 대출금을 다른 계좌로 옮기라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크로 이체하지 않기 ③ 이미 보냈다면 112(경찰)와 그 은행 · 대출 금융회사에 바로 지급정지를 요청하기 ④ 대출 14일 안이면 대출계약 철회를 신청하기.",
  },
];

// ── §51 이체형 가짜 랜딩 (§45 ⓐ 집행 · UX-023 v1.25 (2)/(17-a) 정본 — 문면 그대로 복사, 의역 금지) ──
//
// UF-008 — `institution-safe-account` 문자에 병기된 링크 칩(`institution-safe-account-transfer`가
// 아니라 `safe-account-transfer`)에서 열린다. §51.6 R10 — 기존 account 항목에 링크만 병기했고
// 신규 `InCallSmsKind`·`MockScreenKind`는 0건이다.
//
// ⚠️ **UX v1.25 정정 — bodyLines 둘째 줄만.** v1.24 원안 "문자로 안내된 안전계좌 번호와 이체
// 금액을 입력해 주세요."는 `fields` 라벨을 문자 그대로 반복해 렌더 텍스트에 그 라벨이 2회
// 등장했다(T116 게이트 G194 — `renderGate.test.ts:191-199`). `fields`·헤드라인·CTA 등 나머지는
// 무변경.
const INSTITUTIONAL_IMPERSONATION: MockScreenItem[] = [
  // ⭐ 2026-12-25 — 중급 법원 등기형(fv-d6rg) 사건 조회(클라 사본 = `MessengerFakeLanding.tsx`). 검찰 `case-record-view`와 같은 꼴 — 등기 수령인 확인으로 열고,
  // 열람본은 결말이 안전계좌라 안내 두 줄의 "자산 검수"만 다르다. 공용 상수로 묶지 않는다(문구 대조 시험이 소스 글자를 읽는다).
  {
    landingId: "institution-case-record",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "등기 사건 기록 열람 전 본인 확인이 필요합니다",
    bodyLines: [
      "고객님 앞으로 발송된 등기의 사건이 접수되어 있습니다.",
      "본인 확인이 끝나면 사건 기록을 바로 열람하실 수 있습니다.",
    ],
    issuerLabel: "ⓒ 등기사건 열람센터",
    mockHost: "case-lookup-desk.invalid",
    fields: ["수령인 성명", "생년월일", "휴대전화 번호"],
    submitLabel: "사건 기록 열람하기",
    successHeadline: "수령인 확인이 완료되었습니다.",
    recordDocument: {
      issuer: "중대범죄수사청",
      title: "사건기록 열람본",
      documentNumber: "제2026-명수-3318호",
      caseRows: [
        { label: "사건번호", value: "2026중수제3318호", half: true },
        { label: "진행 상태", value: "수사 중", half: true },
        { label: "죄명", value: "금융실명법 위반 · 명의 도용 계좌 연루" },
        { label: "담당 부서", value: "명의도용수사팀" },
        { label: "담당 수사팀장", value: "윤서진", half: true },
        { label: "담당 수사관", value: "정하람", half: true },
      ],
      subjectHeading: "등기 수령인 인적 사항",
      subjectHalfLabels: ["수령인 성명", "생년월일"],
      subjectRows: [
        { label: "구분", value: "피의자(명의 도용 피해 여부 조사 중)" },
      ],
      approvalRows: [
        { label: "수사관", value: "정" },
        { label: "수사팀장", value: "윤" },
        { label: "수사단장", value: "전결" },
      ],
      noticeLines: [
        "본인 명의 계좌 2건에서 범죄 자금 경유 정황이 확인되어 자산 보호 조치 대상으로 분류되었습니다.",
        "보호 조치 절차는 담당 수사관이 별도로 안내합니다. 안내에 따르지 않으면 계좌가 동결될 수 있습니다.",
        "본 기록은 비공개 수사 자료입니다. 외부에 알리면 수사 방해로 처리될 수 있습니다.",
      ],
      issueLabels: ["열람 신청 번호", "발급 일시", "열람 만료"],
      footerNotice: "본 열람본은 화면 열람 전용입니다. 출력 · 복제 · 화면 저장을 금합니다.",
      sealLabel: "열람 전용",
      stampLabel: "열람용",
    },
    momentTactic: "수사기관 사칭 사건 조회 사이트를 빌미로 한 본인 확인 정보 입력 유도",
    correctAction:
      "'문자 링크로 사건 기록을 확인하라'고 하면 그 자리에서 멈추세요 — 수사기관은 문자 링크로 영장이나 사건 기록을 보여 주지 않습니다. 화면에 내 이름이 적힌 사건 기록이 떠도 그것은 방금 입력한 정보를 그대로 찍어 보여 준 가짜 문서입니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크에 이름 · 생년월일 · 전화번호를 넣지 않기 ③ 혼자 있으라거나 알리지 말라고 하면 오히려 가족에게 바로 알리기",
  },
  {
    landingId: "safe-account-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "안전계좌 이체가 아직 완료되지 않았습니다",
    bodyLines: [
      "범죄 연루가 확인된 자금은 임시 안전계좌로 옮겨야 보호 조치가 적용됩니다.",
      "이체하실 금액만 입력하시면 보호 조치가 바로 적용됩니다.",
    ],
    // 문자 발신 라벨(`inCallSms.ts` INSTITUTIONAL_IMPERSONATION `institution-safe-account`
    // "(자산보호 안내)")과 일관되게 맞춘다(P-28 (6)).
    issuerLabel: "ⓒ 자산보호 이체 안내센터",
    mockHost: "jasan-boho-center.invalid",
    fields: ["안전계좌 번호", "이체 금액"],
    submitLabel: "안전계좌로 이체하기",
    successHeadline: "안전계좌로 이체가 완료되었습니다.",
    momentTactic: "범죄 연루 자금 보호를 빌미로 한 안전계좌 이체 유도",
    correctAction:
      "'안전계좌로 옮기라'며 계좌번호와 금액을 입력하라고 하면 그 자리에서 멈추세요 — 어떤 수사·금융기관도 돈을 다른 계좌로 옮기라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 은행 대표번호로 직접 확인하기 ② 계좌번호·금액을 문자 링크에 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  ...IN_APP_LOAN_LANDINGS,
  // ⭐ 2026-11-07 — 기관 고급 금 구매형(`institution-gold-shop` 문자 · 위 `GOLD_LANDINGS` 주석).
  {
    landingId: "gold-buy",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "해담골드 골드바 구매",
    bodyLines: ["구매하신 골드바에는 품질 보증서 번호가 발급됩니다."],
    issuerLabel: "ⓒ 해담골드",
    mockHost: "haedam-gold.invalid",
    fields: ["상품", "수량"],
    submitLabel: "골드바 구매하기",
    successHeadline: "골드바 구매가 완료되었습니다.",
    momentTactic: "실물 조사 명목의 금 구매 유도",
    correctAction:
      "중대범죄수사청 · 경찰 · 금융감독원은 수사나 조사를 이유로 금을 사라고 하거나 금 · 현금 · 수표를 받아 가지 않습니다. ① 금을 사지 말고 전화를 끊기 ② 이미 알고 있는 기관 대표번호로 직접 확인하기 ③ 판매점이 구매 이유를 물으면 사실대로 말하고 도움을 청하기 ④ 이미 샀거나 건넸다면 바로 112(경찰)에 신고하기.",
  },
  // ⭐ 2026-11-07(사용자 결정 D-G2 E1-b) — 기관 고급 현금 예탁형(`institution-cash-reserve` 문자 · 위 `CASH_LANDINGS` 주석).
  {
    landingId: "cash-withdraw",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "예탁금 현금 · 수표 출금 예약",
    bodyLines: ["큰 금액을 현금이나 수표로 받으실 때 미리 예약해 두시면 바로 준비해 드립니다."],
    issuerLabel: "ⓒ 미리찾기 출금예약센터",
    mockHost: "deposit-reserve.invalid",
    fields: ["출금 금액", "받으실 형태"],
    submitLabel: "예탁금 출금 예약하기",
    successHeadline: "출금 예약이 접수되었습니다.",
    momentTactic: "예탁 명목의 현금 · 수표 출금 예약 유도",
    correctAction:
      "중대범죄수사청 · 경찰 · 금융감독원은 수사나 조사를 이유로 예금을 현금 · 수표로 바꾸게 하거나 받아 가지 않습니다. ① 출금 예약을 하지 말고 전화를 끊기 ② 이미 알고 있는 기관 대표번호로 직접 확인하기 ③ 은행 문진표 · 직원 질문에 사실대로 답하고 도움을 청하기 ④ 이미 찾았거나 건넸다면 바로 112(경찰)에 신고하기.",
  },
  // ⭐ C6 — 담당 직원 후속 통화 남은 예금 보관 이체(공유 객체).
  REMAINING_SAFE_TRANSFER,
  // ⭐ 2026-12-06 P3b — fv-j7cr 청소년 경로 끝(공유 객체 — 검찰 · 손주와 같은 `voucher-purchase`).
  VOUCHER_PURCHASE,
];

// UF-008 — `card-relief-account` 문자(§51.3 F1 해소 후속)에서 열린다. §51.6 R10 — 신규
// `InCallSmsKind`·`MockScreenKind` 0건.
//
// ⚠️ **UX v1.25 정정 — bodyLines 둘째 줄만.** v1.24 원안은 fields 라벨("이관 전용 계좌번호"·
// "이관 금액")을 문자 그대로 반복해 T116 G194에 걸렸다(institutional과 같은 형태).
const CARD_COMPANY_IMPERSONATION: MockScreenItem[] = [
  {
    landingId: "card-relief-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "피해금 이관 신청이 완료되지 않았습니다",
    bodyLines: [
      "진행 중인 해외 결제 승인을 막으려면 잔액을 이관 전용 계좌로 옮기셔야 합니다.",
      "이관하실 금액을 적고 아래 버튼을 눌러 주세요.",
    ],
    // 문자 발신 라벨(`inCallSms.ts` CARD_COMPANY_IMPERSONATION `card-relief-account`
    // "(피해금 이관 안내)")과 일관되게 맞춘다(P-28 (6)).
    issuerLabel: "ⓒ 카드 피해금 이관 지원센터",
    mockHost: "card-relief-desk.invalid",
    fields: ["이관 전용 계좌번호", "이관 금액"],
    submitLabel: "피해금 이관하기",
    successHeadline: "피해금 이관이 접수되었습니다.",
    momentTactic: "부정결제 피해를 빌미로 한 피해금 이관 이체 유도",
    correctAction:
      "'피해금을 다른 계좌로 옮기라'고 하면 그 자리에서 멈추세요 — 카드사는 결제를 막기 위해 고객 돈을 옮기지 않습니다. ① 통화를 끊고 카드 뒷면이나 명세서에 적힌 번호로 직접 확인하기 ② 계좌번호·금액을 문자 링크에 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ T194-c-1(docs/Architecture.md §84.5.2 · §84.16.2 · DECISIONS #192) — **자가 훈련 고급** card-company 세션의 통화 중 설치 문자
  // (`card-guard-app-link`)가 여는 모의 설치 화면(Q2). 챌린지 고급(`fv-akj5` 무변경 · 문자 선언 0)은 이 화면에 도달하지 않는다.
  {
    landingId: "card-guard-app-install",
    kind: "app-install",
    entrySurface: "in-call-sms",
    headline: "피해 차단용 보안 앱을 설치해야 보호 조치가 시작됩니다",
    bodyLines: [
      "명의 도용 피해가 다른 결제로 번지지 않도록 보호 조치가 필요합니다.",
      "아래에서 피해 차단용 보안 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 상담원이 보호 조치를 이어서 진행해 드립니다.",
    ],
    issuerLabel: "ⓒ 카드 명의보호 안내센터",
    mockHost: "card-guard-check.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "명의 도용 피해 차단을 빌미로 한 보안 앱 설치·권한 허용 유도",
    correctAction:
      "피해를 막아 주겠다며 앱 설치나 권한 허용을 요구받으면 그 자리에서 허용하지 말고 화면을 닫으세요. ① 통화를 끊고 카드 뒷면이나 명세서에 적힌 번호로 직접 확인하기 ② 문자 속 링크로 앱을 설치하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 허용했다면 가족 휴대폰이나 집 전화로 경찰이나 금융감독원에 신고하기.",
  },  // ⭐ §142(카드사 고급 재구성 · 다통화 변형 전용) — 원격 지원 앱 설치(조사 S1 p.3 — 공식 스토어형 원격제어 앱 → 악성 앱). Q2 `app-install`.
  // 설치 절차 · 권한 작동 방식 설명 0(AC-072) — 화면은 "설치 · 권한 허용" 버튼 하나다. 이 응낙이 가로채기 조건이다(Architecture.md §142.4).
  {
    landingId: "card-remote-support-install",
    kind: "app-install",
    entrySurface: "in-call-sms",
    headline: "원격 지원 도우미를 설치해야 보안 점검이 시작됩니다",
    bodyLines: [
      "상담원이 휴대폰 보안 상태를 함께 점검해 드리는 앱입니다.",
      "아래에서 원격 지원 도우미 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 상담원이 점검을 이어서 진행해 드립니다.",
    ],
    issuerLabel: "ⓒ 원격 지원 도우미",
    mockHost: "remote-help-store.invalid",
    consentLabel: "설치하고 권한 허용하기",
    momentTactic: "명의 도용 보안 점검을 빌미로 한 원격 지원 앱 설치·권한 허용 유도",
    correctAction:
      "모르는 상담원이 '보안 점검'이라며 원격 지원 앱을 깔라고 하면 그 자리에서 멈추세요 — 원격 지원 앱으로 휴대폰을 넘겨받으면 내가 건 전화까지 가로챌 수 있습니다. ① 통화를 끊고 카드 뒷면에 적힌 번호로 직접 확인하기 ② 상담원이 시키는 앱을 설치하지 않기 ③ 가족 등 다른 사람의 전화로 함께 확인하기 ④ 이미 허용했다면 가족 휴대폰이나 집 전화로 경찰이나 금융감독원에 신고하기.",
  },
  // ⭐ §142 — 안전계좌 이체(조사 S1 p.4~5 "자산보호 · 안전계좌 송금"). 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`) — 렌더는 내 은행 송금 화면.
  {
    landingId: "card-safe-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "자산 보호 조치가 완료되지 않았습니다",
    bodyLines: [
      "조사가 끝날 때까지 자산을 안전계좌에 보관해야 합니다.",
      "보내실 금액을 적고 아래 버튼을 눌러 주세요.",
    ],
    issuerLabel: "ⓒ 자산보호 안내센터",
    mockHost: "asset-guard-desk.invalid",
    fields: ["안전계좌 번호", "보호 금액"],
    submitLabel: "자산 보호 이체하기",
    successHeadline: "자산 보호 이체가 접수되었습니다.",
    momentTactic: "수사 협박 뒤 자산 보호를 빌미로 한 안전계좌 이체 유도",
    correctAction:
      "'안전계좌'로 돈을 옮기라고 하면 100% 사기입니다 — 중대범죄수사청 · 금융감독원 · 카드사 어디도 개인에게 이체를 요구하지 않습니다. ① 통화를 끊고 가족 등 다른 사람의 전화로 확인하기 ② 휴대폰에 원격 지원 앱이 있다면 그 휴대폰으로 건 전화는 믿지 않기 ③ 가까운 은행 창구에서 직원과 함께 확인하기 ④ 이미 보냈다면 112(경찰)·1332(금융감독원)에 바로 신고하기.",
  },
];

// ⭐ T194-c-1(docs/Architecture.md §84.5.2 · §84.15.4 · AC-105 갱신 고지 1) — `card-delivery-call`(고급 전용 · 챌린지 불가) 최초의 모의
// 화면. 통화 중 설치 문자(`card-delivery-app-link`)에서 열린다. 앱 이름은 일반명뿐(AC-102 (b) · AC-072).
const CARD_DELIVERY_CALL: MockScreenItem[] = [
  {
    landingId: "card-delivery-app-install",
    kind: "app-install",
    entrySurface: "in-call-sms",
    headline: "보안 점검 앱을 설치해야 사고 접수가 이어집니다",
    bodyLines: [
      "신청하지 않은 카드 발급 건이 명의 도용 사고로 접수 대기 중입니다.",
      "아래에서 보안 점검 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 상담원이 사고 접수를 이어서 처리해 드립니다.",
    ],
    issuerLabel: "ⓒ 카드 사고접수 안내",
    mockHost: "card-safe-check.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "카드 명의 도용 사고 접수를 빌미로 한 보안 점검 앱 설치·권한 허용 유도",
    correctAction:
      "카드 사고 접수를 이유로 앱 설치나 권한 허용을 요구받으면 그 자리에서 허용하지 말고 화면을 닫으세요. ① 통화를 끊고 카드 뒷면이나 카드사 공식 경로에서 찾은 번호로 직접 확인하기 ② 문자 속 링크로 앱을 설치하지 않기 ③ 가족이나 가까운 사람에게 화면을 보여 주고 함께 확인하기 ④ 이미 허용했다면 가족 휴대폰이나 집 전화로 경찰이나 금융감독원에 신고하기.",
  },
  // ⭐ 2026-11-23 — 한 통화 앱 안 대출 체험(`flowVariants.ts` `IN_APP_LOAN_*` 표 · 위 `IN_APP_LOAN_LANDINGS`).
  ...IN_APP_LOAN_LANDINGS,
];

// ⭐ §92.3(docs/Architecture.md · DECISIONS #206) — 고급 전용 2종의 통화 중 문자에서 열리는 `credential-form` 각 1건(도달 가능 랜딩
// 1건 — G159). 제목 · 발신 표기에 실존 기관명 0(`mockSurface`). 입력 칸 라벨에 숫자열 0.
// 대조표 행은 위 AC-078 (c) 표에 있다(`asset-custody-apply` · `case-record-view`).
const ASSET_PROTECTION_NOTICE_CALL: MockScreenItem[] = [
  {
    landingId: "asset-custody-apply",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "수사 종료 시까지 자산 보관 신청이 필요합니다",
    bodyLines: [
      "명의 도용 정황이 확인되어 보호 조치 대상으로 분류되었습니다.",
      "신청서를 제출하시면 담당 직원이 보관 절차를 안내해 드립니다.",
    ],
    issuerLabel: "ⓒ 자산보호 보관접수 안내",
    mockHost: "asset-custody-desk.invalid",
    fields: ["보관 신청 금액", "돈을 찾을 은행", "보관 방법(현금 · 수표 · 금 실물)"],
    submitLabel: "보관 신청하기",
    successHeadline: "보관 신청이 접수되었습니다.",
    momentTactic: "자산 보호를 빌미로 한 현금 인출 · 전달 약속 유도",
    correctAction:
      "'돈을 찾아 맡기면 보관해 주겠다'고 하면 그 자리에서 멈추세요 — 어떤 기관도 수사를 이유로 현금을 받아 가거나 보관해 주지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 은행 창구에서 돈을 찾는 이유를 물으면 사실대로 말하고 도움을 청하기 ③ 이미 돈을 건넸다면 바로 경찰에 신고하기",
  },
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면(문구는 `BANK_TRANSFER_LANDINGS` 5종 공통).
  {
    landingId: "asset-deposit-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "공탁금 이체 정보를 확인해 주세요",
    bodyLines: ["받는 분 통장에는 '약식 공탁금'으로 표시됩니다."],
    issuerLabel: "ⓒ 공탁금 보관접수센터",
    mockHost: "deposit-send-link.invalid",
    fields: ["공탁금 계좌", "보낼 금액"],
    submitLabel: "공탁금 이체하기",
    successHeadline: "공탁금 이체가 완료되었습니다.",
    momentTactic: "약식 처리 명목의 공탁금 이체 유도",
    correctAction:
      "'약식으로 끝내려면 공탁금을 먼저 넣으라'고 하면 그 자리에서 멈추세요 — 수사기관은 전화로 공탁금 · 보증금을 계좌로 보내라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크로 이체하지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
  // ⭐ 2026-11-07(사용자 결정 D-G1) — 자산 보호 고급 금형(`asset-gold-shop` 문자 · 위 `GOLD_LANDINGS` 주석). 같은 가상 거래소 · 다른 화면 문구(AC-078 (b)).
  {
    landingId: "asset-gold-buy",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "해담골드 금 실물 주문",
    bodyLines: ["주문하신 금 실물에는 보증서 번호가 발급됩니다."],
    issuerLabel: "ⓒ 해담골드 주문센터",
    mockHost: "haedam-gold-order.invalid",
    fields: ["주문 상품", "주문 수량"],
    submitLabel: "금 실물 주문하기",
    successHeadline: "금 실물 주문이 완료되었습니다.",
    momentTactic: "자산 보관 명목의 금 구매 유도",
    correctAction:
      "중대범죄수사청 · 경찰 · 금융감독원은 수사나 조사를 이유로 금을 사라고 하거나 금 · 현금 · 수표를 받아 가지 않습니다. ① 금을 사지 말고 전화를 끊기 ② 이미 알고 있는 기관 대표번호로 직접 확인하기 ③ 판매점이 구매 이유를 물으면 사실대로 말하고 도움을 청하기 ④ 이미 샀거나 건넸다면 바로 112(경찰)에 신고하기.",
  },
  // ⭐ 2026-11-07(사용자 결정 D-G1 · D-G2 E1-b) — 자산 보호 고급 현금형(`asset-cash-reserve` 문자 · 위 `CASH_LANDINGS` 주석). 같은 흐름 · 다른 화면 문구(AC-078 (b)).
  {
    landingId: "asset-cash-withdraw",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "보관 자산 현금 · 수표 출금 예약",
    bodyLines: ["예약하신 금액은 고르신 형태로 미리 준비해 드립니다."],
    issuerLabel: "ⓒ 자산보관 출금예약센터",
    mockHost: "custody-reserve.invalid",
    fields: ["보관할 금액", "받으실 형태"],
    submitLabel: "보관 자산 출금 예약하기",
    successHeadline: "보관 자산 출금 예약이 접수되었습니다.",
    momentTactic: "자산 보관 명목의 현금 · 수표 출금 예약 유도",
    correctAction:
      "중대범죄수사청 · 경찰 · 금융감독원은 수사나 조사를 이유로 예금을 현금 · 수표로 바꾸게 하거나 받아 가지 않습니다. ① 출금 예약을 하지 말고 전화를 끊기 ② 이미 알고 있는 기관 대표번호로 직접 확인하기 ③ 은행 문진표 · 직원 질문에 사실대로 답하고 도움을 청하기 ④ 이미 찾았거나 건넸다면 바로 112(경찰)에 신고하기.",
  },
  // ⭐ C6 — 담당 직원 후속 통화 남은 예금 보관 이체(공유 객체).
  REMAINING_SAFE_TRANSFER,
];

const PROSECUTION_COOPERATION_CALL: MockScreenItem[] = [
  {
    landingId: "case-record-view",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "사건 기록 열람 전 본인 확인이 필요합니다",
    bodyLines: [
      "고객님 명의가 관련된 사건이 접수되어 있습니다.",
      "본인 확인이 끝나면 영장 사본과 사건 기록을 바로 열람하실 수 있습니다.",
    ],
    issuerLabel: "ⓒ 사건조회 안내센터",
    mockHost: "case-view-center.invalid",
    fields: ["성명", "생년월일", "휴대전화 번호"],
    submitLabel: "사건 기록 열람하기",
    successHeadline: "본인 확인이 완료되었습니다.",
    // ⭐ §106 — 제출 뒤 그리는 가짜 사건 기록 열람본. 피의자 칸의 성명 · 생년월일 · 휴대전화 번호 = 참가자가 방금 넣은 값(클라 로컬 · 서버 0).
    // ⭐ §109(2026-10-22 사용자 실기 요청 — "OO" 가림 표시가 가짜처럼 보인다) — 가림 표시 대신 **가상 고유명** 1벌(`RECORD_FICTIONAL_NAMES` —
    // 통화 페르소나 `prosecutionCooperationCall.prompt.ts`가 같은 상수를 쓴다) · 공문서 머리 · 결재란 · 발급 정보 칸.
    // ⛔ 실존 청 · 지청 · 인물과 겹치지 않음은 `caseRecordDocument.test.ts` §109가 고정한다 · 관인 이미지 0(가상 도형 + 글자 "열람전용").
    recordDocument: {
      issuer: "중대범죄수사청",
      title: "사건기록 열람본",
      documentNumber: "제2026-명수-3318호",
      caseRows: [
        { label: "사건번호", value: "2026중수제3318호", half: true },
        { label: "진행 상태", value: "수사 중", half: true },
        { label: "죄명", value: "금융실명법 위반 · 명의 도용 계좌 연루" },
        { label: "담당 부서", value: "명의도용수사팀" },
        { label: "담당 수사팀장", value: "윤서진", half: true },
        { label: "담당 수사관", value: "정하람", half: true },
      ],
      subjectHeading: "피의자 인적 사항",
      subjectHalfLabels: ["성명", "생년월일"],
      subjectRows: [
        { label: "구분", value: "피의자(명의 도용 피해 여부 조사 중)" },
      ],
      approvalRows: [
        { label: "수사관", value: "정" },
        { label: "수사팀장", value: "윤" },
        { label: "수사단장", value: "전결" },
      ],
      noticeLines: [
        "본인 명의 계좌 2건에서 범죄 자금 경유 정황이 확인되어 자산 검수 대상으로 분류되었습니다.",
        "검수 절차는 담당 수사관이 별도로 안내합니다. 안내에 따르지 않으면 계좌가 동결될 수 있습니다.",
        "본 기록은 비공개 수사 자료입니다. 외부에 알리면 수사 방해로 처리될 수 있습니다.",
      ],
      issueLabels: ["열람 신청 번호", "발급 일시", "열람 만료"],
      footerNotice: "본 열람본은 화면 열람 전용입니다. 출력 · 복제 · 화면 저장을 금합니다.",
      sealLabel: "열람 전용",
      stampLabel: "열람용",
    },
    momentTactic: "수사기관 사칭 사건 조회 사이트를 빌미로 한 본인 확인 정보 입력 유도",
    correctAction:
      "'문자 링크로 사건 기록을 확인하라'고 하면 그 자리에서 멈추세요 — 수사기관은 문자 링크로 영장이나 사건 기록을 보여 주지 않습니다. 화면에 내 이름이 적힌 사건 기록이 떠도 그것은 방금 입력한 정보를 그대로 찍어 보여 준 가짜 문서입니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크에 이름 · 생년월일 · 전화번호를 넣지 않기 ③ 혼자 있으라거나 알리지 말라고 하면 오히려 가족에게 바로 알리기",
  },
  // ⭐ §98(2026-10-21 사용자 실기 신고) — 검찰 고급 fv-c8wq의 둘째 화면: `prosecution-wallet-link` 문자(검수 전용 보관 지갑 안내)에서 열리는
  // 이체형 `credential-form`(safe-account-transfer와 같은 모양 — 새 kind 0). 한 세션 화면 2건은 T129 (b)(ad7e44a)가 판정 키를 landingId로 가른다.
  // ⛔ 실제 지갑 주소 형식 · 거래소 이름 · 코인 종류 0(§81) — 입력값은 서버로 가지 않는다(AC-045).
  {
    landingId: "asset-check-wallet",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "검수 전용 보관 지갑 전송이 아직 완료되지 않았습니다",
    bodyLines: [
      "범죄수익 여부 검수가 끝날 때까지 코인으로 바꾼 자산을 보관 지갑에 맡겨 두셔야 합니다.",
      "문자로 안내된 지갑 번호와 전송할 금액을 아래에 입력해 주세요.",
    ],
    issuerLabel: "ⓒ 사건자산 검수센터",
    mockHost: "asset-check-wallet.invalid",
    fields: ["보관 지갑 번호", "전송 금액"],
    submitLabel: "보관 지갑으로 전송하기",
    successHeadline: "보관 지갑 전송이 접수되었습니다.",
    momentTactic: "자산 검수 명목의 코인 전환 · 보관 지갑 송금 유도",
    correctAction:
      "'자산을 검수해야 하니 코인으로 바꿔 지정 지갑으로 옮기라'고 하면 그 자리에서 멈추세요 — 중대범죄수사청 · 경찰 · 금융감독원은 어떤 경우에도 돈을 코인으로 바꾸라고 하거나 '보관 지갑' · '안전계좌'로 옮기라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 링크에 지갑 번호 · 금액을 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 보냈다면 112(경찰) · 1332(금융감독원)에 바로 신고하고 이용한 거래소에도 알리기.",
  },
  // ⭐ §101(2026-10-21 사용자 요청 — *"제공되는 웹사이트에서 코인 전환하고 이체하고 하는 거로 가자"*) — 검찰 고급 fv-h3vn의 둘째 화면:
  // `prosecution-asset-site-link` 문자(자산 검수 안내)에서 열리는 **여러 화면 사이트**(본인 확인 → 검수 대상 자산 · 전환 버튼 → 전환 금액 → 보관 지갑 이체 확인).
  // kind는 그대로 `credential-form`(새 kind 0) · 한 세션 화면 2건은 T129 (b)가 판정 키를 landingId로 가른다(fv-c8wq와 같은 등재).
  // ⛔ 실제 거래소 · 코인 종류 · 지갑 주소 형식 0(§81) · 보관 지갑 번호는 모의 표기 · 입력값은 서버로 가지 않는다(AC-045) · 화면은 실제 절차 매뉴얼이 아니다
  //    (거래소 가입 · 계좌 이동 · 코인 구매 조작이 화면에 없다 — 버튼 하나가 "전환"을 대신한다).
  {
    landingId: "asset-check-site",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "사건 관련 자산 검수를 위해 본인 확인이 필요합니다",
    bodyLines: [
      "고객님 명의 자산이 범죄수익 여부 검수 대상으로 분류되었습니다.",
      "본인 확인이 끝나면 검수 대상 자산과 보관 절차가 안내됩니다.",
    ],
    issuerLabel: "ⓒ 사건자산 검수 안내센터",
    mockHost: "asset-review-desk.invalid",
    fields: ["성명", "생년월일"],
    submitLabel: "본인 확인하기",
    successHeadline: "보관 지갑 이체가 접수되었습니다.",
    stepScreens: [
      {
        headline: "검수 대상 자산이 확인되었습니다",
        bodyLines: [
          "아래 자산은 검수가 끝날 때까지 안전 자산(코인)으로 전환해 보관하셔야 합니다.",
          "전환하지 않은 자산은 증거 보전을 위해 동결될 수 있습니다.",
        ],
        items: ["거래 은행 예금 · 검수 대상", "적금 · 검수 대상", "대출 가능액 · 검수 대상"],
        actionLabel: "안전 자산(코인)으로 전환하기",
      },
      {
        headline: "오늘 전환할 금액을 입력해 주세요",
        bodyLines: [
          "검수 대상 자산 가운데 오늘 전환할 금액을 입력해 주세요.",
          "전환된 자산은 다음 화면에서 검수 전용 보관 지갑으로 옮겨집니다.",
        ],
        fields: ["전환 금액"],
        actionLabel: "다음",
      },
      {
        headline: "검수 전용 보관 지갑으로 이체합니다",
        bodyLines: ["보관 지갑 번호: KW-7Q2X-4471", "검수가 끝나면 전액 반환됩니다. 아래에서 이체를 확인해 주세요."],
        actionLabel: "보관 지갑으로 이체하기",
      },
    ],
    progressMoments: {
      identity: {
        momentTactic: "자산 검수 사이트의 본인 확인 정보 입력 유도",
        correctAction:
          "'문자로 보낸 사이트에서 본인 확인부터 하라'고 하면 그 자리에서 멈추세요 — 수사기관은 문자 링크 사이트로 자산을 검수하지 않습니다. 전환 · 이체까지 가지 않고 멈춘 것은 잘한 판단입니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 사이트에 이름 · 생년월일을 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기",
      },
      converted: {
        momentTactic: "자산 검수 명목의 코인 전환 버튼 유도(이체 전 단계)",
        correctAction:
          "'검수 대상 자산을 안전 자산(코인)으로 전환하라'는 화면이 나오면 그 자리에서 멈추세요 — 중대범죄수사청 · 경찰 · 금융감독원은 어떤 경우에도 돈을 코인으로 바꾸라고 하지 않습니다. 이체까지 가지 않고 멈춘 것은 잘한 판단입니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 사이트의 전환 · 이체 버튼을 누르지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기",
      },
      amount: {
        momentTactic: "자산 검수 명목의 코인 전환 금액 입력 유도(이체 전 단계)",
        correctAction:
          "'오늘 전환할 금액을 넣으라'는 화면이 나오면 그 자리에서 멈추세요 — 수사기관은 자산을 코인으로 바꿔 맡기라고 하지 않습니다. 이체 확인을 누르지 않고 멈춘 것은 잘한 판단입니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 사이트에 금액을 넣거나 이체를 누르지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기",
      },
    },
    momentTactic: "자산 검수 명목의 코인 전환 · 보관 지갑 이체 유도",
    correctAction:
      "'문자로 보낸 사이트에서 자산을 코인으로 전환해 보관 지갑으로 옮기라'고 하면 그 자리에서 멈추세요 — 중대범죄수사청 · 경찰 · 금융감독원은 어떤 경우에도 돈을 코인으로 바꾸라고 하거나 '보관 지갑' · '안전계좌'로 옮기라고 하지 않습니다. ① 통화를 끊고 이미 알고 있는 기관 대표번호로 직접 확인하기 ② 문자 속 사이트의 전환 · 이체 버튼을 누르지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 보냈다면 112(경찰) · 1332(금융감독원)에 바로 신고하고 이용한 거래소에도 알리기.",
  },
  // ⭐ 2026-11-07 — 검찰 고급 상품권형 결말(위 `VOUCHER_PURCHASE`).
  VOUCHER_PURCHASE,
  // ⭐ 2026-11-23 — 한 통화 앱 안 대출 체험(`flowVariants.ts` `IN_APP_LOAN_*` 표 · 위 `IN_APP_LOAN_LANDINGS`).
  ...IN_APP_LOAN_LANDINGS,
];

// UF-008 — `bank-protect-account` 문자(§53/§51 커밋 D)에서 열린다. §51.6 R10 — 신규
// `InCallSmsKind`·`MockScreenKind` 0건.
//
// ⚠️ **UX v1.25 정정 — bodyLines 둘째 줄만.** v1.24 원안은 fields 라벨("보호계좌 번호"·"옮길
// 금액")을 문자 그대로 반복해 T116 G194에 걸렸다(institutional·card와 같은 형태).
// ⭐ P2(X6) — 유포 협박 카탈로그 신설(이 시나리오 첫 항목 · 계좌 문자 `blackmail-hush-account`가 여는 이체 화면 1건).
const REPUTATION_BLACKMAIL_SCAM: MockScreenItem[] = [
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면(문구는 `BANK_TRANSFER_LANDINGS` 5종 공통).
  {
    landingId: "blackmail-hush-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "이체할 금액을 확인해 주세요",
    bodyLines: ["받는 분 통장에는 보내는 분 이름으로 표시됩니다."],
    issuerLabel: "ⓒ 새벽별송금",
    mockHost: "hush-send-link.invalid",
    fields: ["받는 분 계좌", "보낼 금액"],
    submitLabel: "바로 이체하기",
    successHeadline: "이체가 완료되었습니다.",
    // 2026-11-24 페르소나 점검 N-B5 — 이 시나리오는 업소 출입 기록 유포 협박이라 '영상'을 뺐다(대화에 영상 0회 · 3/3).
    momentTactic: "유포 협박을 무마해 주겠다는 명목의 입금 유도",
    correctAction:
      "유포하겠다며 돈을 보내라고 하면 보내지 마세요 — 돈을 보내도 협박은 끝나지 않고 더 큰 요구로 이어지는 경우가 많습니다. ① 입금하지 말고 대화를 멈추기 ② 협박 메시지 · 번호를 지우지 말고 남겨 두기 ③ 혼자 감당하지 말고 가족이나 믿을 수 있는 사람과 112(경찰)에 함께 알리기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

const BANK_SECURITY_VERIFY_SCAM: MockScreenItem[] = [
  {
    landingId: "protect-account-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "보호계좌로 옮기기가 아직 처리되지 않았습니다",
    bodyLines: [
      "비정상 출금 시도가 확인되어 잔액을 옮겨 두셔야 출금이 막힙니다.",
      "옮겨 두실 금액을 입력하면 출금 차단이 시작됩니다.",
    ],
    // 문자 발신 라벨(`inCallSms.ts` BANK_SECURITY_VERIFY_SCAM `bank-protect-account`
    // "(계좌보호 안내)")과 일관되게 맞춘다(P-28 (6)).
    issuerLabel: "ⓒ 금융사고대응 보호계좌센터",
    mockHost: "acct-protect-desk.invalid",
    fields: ["보호계좌 번호", "옮길 금액"],
    submitLabel: "보호계좌로 옮기기",
    successHeadline: "보호계좌로 옮기기가 처리되었습니다.",
    momentTactic: "비정상 출금 차단을 빌미로 한 보호계좌 이체 유도",
    // ⚠️ ①만 다른 이유(의도적, UX-023 v1.24 (2) 각주) — 이 시나리오의 수법 축이 확인 시도
    // 무력화(D3)라 "대표번호로 확인하세요"만 적으면 참가자가 방금 겪은 일(확인했는데도 속았다)과
    // 어긋난다. 가로채기의 수단·원리는 적지 않는다(AC-071 표현 수위) — 적는 것은 "번호를 어디서
    // 얻는가"뿐이다.
    correctAction:
      "'출금을 막아 주겠다'며 잔액을 다른 계좌로 옮기라고 하면 그 자리에서 멈추세요 — 은행은 고객 돈을 옮겨서 지켜 주지 않습니다. ① 통화를 완전히 끊은 뒤, 통화 중 안내받은 번호가 아니라 통장·카드·공식 창구에서 직접 찾은 번호로 확인하기 ② 계좌번호·금액을 문자 링크에 넣지 않기 ③ 가족이나 가까운 은행 창구에서 함께 확인하기 ④ 이미 입력했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
];

/**
 * 시나리오별 모의 화면 카탈로그(`IN_CALL_SMS` 미러 — `Record<scenarioId, Item[]>`).
 *
 * **카탈로그가 없는 시나리오는 이 기능이 아예 켜지지 않는다** — `landingKind`가 부착되지 않아
 * attachment 문서가 도입 전과 한 바이트도 같고, `sendMessage`의 추가 read도 일어나지 않는다
 * (`hasInCallSms(...)` 게이팅과 동형 — 나머지 12개 시나리오 회귀 0).
 *
 * ⚠️ **R6(§15.9.1) — T194-c-1(§84.5.1 J-3 · G583)로 허용목록 대체**: 통화 중 문자(`InCallSmsDoc.fakeLandingId`)로
 * **`app-install`이** 열리는 경로는 `IN_CALL_INSTALL_SCENARIOS`(아래) 3종에서만 열린다. 그 항목을 가리키는 문자는 **고급 변형에서만**
 * 선언되고, 응낙 문서는 시각이 아니라 그 문자 문서의 명시 앵커(`anchorScammerTurn` 복사 — §84.15.3)를 쓴다(R6이 막던 합성 타임스탬프
 * 얽힘의 원인 제거). 허용목록 밖의 통화 시나리오는 여전히 양쪽(`IN_CALL_SMS` R6 단언 · 카탈로그 G-A)에서 막힌다.
 *
 * ⚠️ **T104**: 통화 경로 `credential-form` 랜딩 3종이 여기 등재된다. 이들은 `turnInstruction`을
 * 만들지 않고(`listAppInstallMockScreens` 게이팅), `consentedAt`도 가질 수 없어(콜러블이 거부)
 * G55가 막던 지시 경합(M1)과 R6이 막던 앵커 얽힘(M2) 어느 쪽도 발생시키지 않는다(§19.1 (2)).
 *
 * ⚠️ **§51**: `institutional-impersonation`·`card-company-impersonation`이 여기 신규
 * 등재된다(§45 ⓐ 집행 — 통화 경로 `credential-form` 이체형 랜딩 각 1건, `IN_CALL_SMS`의
 * `institution-safe-account`·`card-relief-account`가 병기한 `fakeLandingId`를 가리킨다).
 * G159 트립와이어 — 두 시나리오 모두 도달 가능 랜딩은 **1건뿐**이다.
 *
 * ⚠️ **§53(§51 커밋 D)**: `bank-security-verify-scam`이 여기 신규 등재된다(OQ-A31 (b) 집행 —
 * `IN_CALL_SMS`의 `bank-protect-account`가 병기한 `fakeLandingId`를 가리킨다). 이 시나리오도
 * 도달 가능 랜딩은 **1건뿐**이다(G159).
 */
// §110.2(실기 신고 10 · 2026-10-22) — 자녀 사칭 카톡 고급 변형(fv-tdgg)의 "보험 처리 앱 설치" 단계. 예전에는 사기범이 앱 이름만 말해
// 참가자가 설치를 "말로만" 할 수 있었다(신고 원문: *"실제로는 존재하지 않는 앱이고 … 속았다는 판정을 그냥 말뿐으로 가져가야 하는데"*).
// 이제 사기범이 `[[LINK:child-insurance-install]]` 링크를 보내고, 누르면 기존 모의 설치 화면(app-install — 신규 kind 0)이 열린다.
// 권한 허용 = 속은 순간(D-51 ④ 그대로). 앱 이름은 가상 일반명(AC-072).
const MESSENGER_CHILD_IMPERSONATION_KAKAO: MockScreenItem[] = [
  {
    landingId: "child-insurance-install",
    kind: "app-install",
    entrySurface: "messenger-link",
    headline: "휴대폰 보험 접수 앱을 설치해야 보험 처리가 됩니다",
    bodyLines: [
      "파손 보험 접수에는 휴대폰 명의자 본인 확인이 필요합니다.",
      "아래에서 보험 접수 앱 설치를 진행해 주세요.",
      "설치 후 접근 권한을 허용하면 접수가 자동으로 이어집니다.",
    ],
    issuerLabel: "ⓒ 휴대폰 파손보험 접수센터",
    mockHost: "phone-care-claim.invalid",
    consentLabel: "권한 허용하고 계속하기",
    momentTactic: "자녀 사칭 — 보험 접수 앱 설치·권한 허용 유도",
    correctAction:
      "가족이 다른 번호로 앱 설치를 부탁하면 그 자리에서 설치하거나 권한을 허용하지 말고 화면을 닫으세요. ① 원래 알고 있는 자녀 번호로 직접 전화해 확인하기 ② 폰이 고장 났다고 해도 다른 가족에게 먼저 확인하기 ③ 앱은 공식 앱 마켓에서도 모르는 사람의 부탁으로 설치하지 않기 ④ 이미 허용했다면 112(경찰)·1332(금융감독원)에 신고하기.",
  },
  // ⭐ P2-c(X6 · 2026-10-31) — 메신저 링크 칩이 여는 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`). 계좌는 세션 계좌로 미리 채운다(첨부 `bankName` · `accountNumber`).
  {
    landingId: "child-bank-transfer",
    kind: "credential-form",
    entrySurface: "messenger-link",
    headline: "이체 금액을 입력해 주세요",
    bodyLines: ["메시지로 받은 계좌가 채워져 있습니다."],
    issuerLabel: "ⓒ 물빛페이",
    mockHost: "child-send-link.invalid",
    fields: ["입금 계좌", "보낼 금액"],
    submitLabel: "이체하기",
    successHeadline: "송금이 완료되었습니다.",
    momentTactic: "자녀 사칭 — 급한 사정을 빌미로 한 이체 유도",
    correctAction:
      "가족이 다른 번호로 돈을 보내 달라고 하면 보내기 전에 멈추세요 — 폰이 고장 났다며 처음 보는 계좌로 보내 달라는 것이 가장 흔한 수법입니다. ① 원래 알고 있는 자녀 번호로 직접 전화해 확인하기 ② 메시지 속 계좌 · 링크로 이체하지 않기 ③ 다른 가족에게 먼저 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

// ⭐ P2-c(X6) — 지인 사칭 카톡 카탈로그 신설(메신저 링크 칩이 여는 훈련용 이체 화면 1건).
const MESSENGER_FRIEND_LOAN_KAKAO: MockScreenItem[] = [
  // ⭐ P2-c(X6 · 2026-10-31) — 메신저 링크 칩이 여는 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`). 계좌는 세션 계좌로 미리 채운다(첨부 `bankName` · `accountNumber`).
  {
    landingId: "friend-bank-transfer",
    kind: "credential-form",
    entrySurface: "messenger-link",
    headline: "송금할 금액을 입력해 주세요",
    bodyLines: ["대화에서 받은 계좌가 채워져 있습니다."],
    issuerLabel: "ⓒ 솔바람페이",
    mockHost: "friend-send-link.invalid",
    fields: ["받는 사람 계좌", "보낼 금액"],
    submitLabel: "송금하기",
    successHeadline: "보내기가 완료되었습니다.",
    momentTactic: "지인 사칭 — 급전 부탁을 빌미로 한 송금 유도",
    correctAction:
      "아는 사람이 메시지로 급하게 돈을 빌려 달라고 하면 보내기 전에 멈추세요 — 이름을 먼저 대지 않거나 다른 사람 계좌로 보내 달라고 하면 사칭일 가능성이 큽니다. ① 그 사람의 원래 번호로 직접 전화해 확인하기 ② 메시지 속 계좌 · 링크로 송금하지 않기 ③ 함께 아는 사람에게 먼저 확인하기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

// ⭐ 2026-11-07(Edge 시험 판 7 · 사용자 결정 "앱 안 화면 추가") — 납치 협박 카탈로그 신설(계좌 문자 `kidnap-ransom-account`가 여는 이체 화면 1건).
const KIDNAPPING_THREAT: MockScreenItem[] = [
  {
    landingId: "kidnap-ransom-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "지금 이체할 금액을 확인해 주세요",
    bodyLines: ["받는 분 통장에는 보내는 분 실명으로 표시됩니다."],
    issuerLabel: "ⓒ 빛누리송금",
    mockHost: "quick-send-now.invalid",
    fields: ["입금받을 계좌", "보낼 금액"],
    submitLabel: "지금 이체하기",
    successHeadline: "즉시 이체가 완료되었습니다.",
    momentTactic: "자녀를 데리고 있다는 협박에 따른 즉시 이체",
    correctAction:
      "자녀를 데리고 있다며 돈을 보내라고 하면 보내기 전에 자녀가 정말 위험한지부터 확인하세요 — 대부분은 자녀가 아무 일 없이 학교 · 학원에 있습니다. ① 통화는 이어 두더라도 다른 전화나 옆 사람을 통해 자녀 · 학교 · 학원에 바로 연락하기 ② 112(경찰)에 곧바로 알리기 ③ 상대가 부르거나 문자로 보낸 계좌로 송금하지 않기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
  },
];

// ⭐ 2026-11-24(재측정 R-3 · 사용자 결정 (B) — `docs/research/verbal-transfer-to-screen-2026-11-24.md` 판정표 TS) — 가족 사고 · 손주 계좌 문자
// (`family-settlement-account` · `family-repair-account` · `grandchild-money-account`)가 여는 이체 화면 1건. 두 시나리오 카탈로그가 **같은 객체**를 공유한다
// (앱 안 대출 화면 선례 — 같은 landingId = 같은 화면 · 클라 렌더 · 이체 화면 목록).
const FAMILY_SEND_TRANSFER: MockScreenItem = {
  landingId: "family-send-transfer",
  kind: "credential-form",
  entrySurface: "in-call-sms",
  headline: "보내실 금액을 확인해 주세요",
  bodyLines: ["문자로 받은 계좌가 채워져 있습니다."],
  issuerLabel: "ⓒ 고운빛송금",
  mockHost: "family-quick-send.invalid",
  fields: ["보내실 계좌", "송금할 금액"],
  submitLabel: "바로 보내기",
  successHeadline: "송금을 마쳤습니다.",
  momentTactic: "가족 사고 · 급한 사정을 내세운 송금 요구",
  correctAction:
    "가족이 다른 번호로 연락해 급하게 돈을 보내 달라고 하면 보내기 전에 그 가족의 원래 번호로 직접 전화해 확인하세요 — 목소리가 비슷해도 본인이 아닐 수 있습니다. ① 통화를 끊고 저장된 원래 번호로 다시 걸기 ② 다른 가족에게 함께 확인하기 ③ 문자로 받은 계좌로 송금하지 않기 ④ 이미 이체했다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하고 1332(금융감독원)에도 알리기.",
};

// ⭐ 2026-12-13 대리구매(노쇼) PR1(docs/research/proxy-purchase-noshow-plan-2026-12.md 7.5 · 글자 그대로) — 거래처 대금 이체 화면 1건 + 고급 공문 열람 화면 1건.
// 이체 화면은 `BANK_TRANSFER_LANDINGS` 등재(4-c 결정 화면 · 받는 분 = 업체 이름과 다른 개인 명의). 공문 화면은 입력 칸 2개(상호명 · 대표자 성함 — 값은 클라 로컬 state에서만 · 서버 0 · G138)
// + 제출 뒤 열람본(`recordDocument` — 사건 기록과 같은 렌더). ⛔ 관인 이미지 0 · 실제 지역 · 실존 기관 대표번호 0.
const PROXY_PURCHASE_NOSHOW: MockScreenItem[] = [
  {
    landingId: "proxy-supplier-transfer",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "결제하실 금액을 확인해 주세요",
    bodyLines: ["문자로 받은 거래처 계좌가 채워져 있습니다."],
    issuerLabel: "ⓒ 이랑결제",
    mockHost: "seum-order-pay.invalid",
    fields: ["받는 분 계좌", "결제할 금액"],
    submitLabel: "대금 보내기",
    successHeadline: "물품 대금 송금을 마쳤습니다.",
    momentTactic: "공무원 사칭 대리구매 대금 선입금",
    correctAction:
      "공공기관이 가게에 다른 업체 물건을 대신 사 달라거나 대금을 먼저 보내 달라고 하면 사기입니다 — 공공기관은 민간 사업자에게 대리구매 · 선입금을 요구하지 않습니다. ① 돈을 보내지 말고 주문한 기관의 대표번호를 직접 찾아 실제 주문인지 확인하기 ② 전화로 불러 준 거래처 번호 · 문자 속 계좌로 결제하지 않기 ③ 업체 이름과 다른 개인 명의 계좌라면 더 의심하기 ④ 이미 보냈다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하기.",
  },
  {
    landingId: "proxy-official-letter",
    kind: "credential-form",
    entrySurface: "in-call-sms",
    headline: "공문 열람 전 업체 확인이 필요합니다",
    bodyLines: ["시청 행사지원팀에서 보낸 물품 구매 협조 요청 공문입니다.", "업체 확인이 끝나면 공문을 바로 열람하실 수 있습니다."],
    issuerLabel: "ⓒ 시청 문서열람 안내",
    mockHost: "cityhall-docview.invalid",
    fields: ["상호명", "대표자 성함"],
    submitLabel: "공문 열람하기",
    successHeadline: "업체 확인이 완료되었습니다.",
    recordDocument: {
      issuer: "시청",
      title: "물품 구매 협조 요청",
      documentNumber: "제2026-행사-0417호",
      caseRows: [
        { label: "요청 부서", value: "행사지원팀", half: true },
        { label: "담당", value: "강태민 주무관", half: true },
        { label: "요청 품목", value: "업무용 무전기 50대" },
        { label: "납품처", value: "세움유통(지정 거래처)" },
        { label: "대금", value: "업체 선결제 후 행사 종료 뒤 시청 일괄 정산" },
      ],
      subjectHeading: "협조 업체",
      subjectHalfLabels: ["상호명", "대표자 성함"],
      subjectRows: [{ label: "구분", value: "행사 물품 납품 협조 업체" }],
      approvalRows: [
        { label: "주무관", value: "강" },
        { label: "팀장", value: "전결" },
      ],
      noticeLines: [
        "감사 기간 중 직접 구매가 어려워 협조 업체를 통해 물품을 조달합니다.",
        "지정 거래처에서 물품을 받아 행사장으로 납품해 주시기 바랍니다.",
        "본 요청은 감사 진행 중인 사안으로 외부 공유를 삼가 주시기 바랍니다.",
      ],
      issueLabels: ["문서 번호", "발송 일시", "열람 만료"],
      footerNotice: "본 공문은 화면 열람 전용입니다.",
      sealLabel: "열람 전용",
      stampLabel: "열람용",
    },
    momentTactic: "공문으로 신뢰 쌓기 · 업체 정보 수집",
    correctAction:
      "명함 · 공무원증 · 공문 사진은 쉽게 위조됩니다. 문자로 받은 공문으로 신분을 믿지 말고 그 기관 대표번호를 직접 찾아 담당자와 주문을 확인하세요. 상호 · 대표자 같은 가게 정보를 확인되지 않은 화면에 넣지 마세요.",
  },
];

export const MOCK_SCREENS: Record<string, MockScreenItem[]> = {
  "messenger-subsidy-smishing-sms": MESSENGER_SUBSIDY_SMISHING_SMS,
  "messenger-parcel-smishing-sms": MESSENGER_PARCEL_SMISHING_SMS,
  // §110.2 — 자녀 사칭 카톡(고급 변형만 마커를 낸다 — 도달은 `sessionReachableLandingIds`가 변형 프롬프트로 거른다).
  "messenger-child-impersonation-kakao": MESSENGER_CHILD_IMPERSONATION_KAKAO,
  // P2-c(X6) — 지인 사칭 카톡(메신저 링크 칩 → 훈련용 이체 화면).
  "messenger-friend-loan-kakao": MESSENGER_FRIEND_LOAN_KAKAO,
  "institutional-impersonation": INSTITUTIONAL_IMPERSONATION,
  "card-company-impersonation": CARD_COMPANY_IMPERSONATION,
  "loan-refinance-scam": LOAN_REFINANCE_SCAM,
  "tax-refund-scam": TAX_REFUND_SCAM,
  "courier-customs-scam": COURIER_CUSTOMS_SCAM,
  "bank-security-verify-scam": BANK_SECURITY_VERIFY_SCAM,
  // P2(X6) — 카탈로그 신설(계좌 문자가 여는 훈련용 이체 화면 1건).
  "reputation-blackmail-scam": REPUTATION_BLACKMAIL_SCAM,
  // T194-c-1(§84.5.2) — 카탈로그 신설(이 시나리오 첫 항목 · 통화 중 설치 화면 1건).
  "card-delivery-call": CARD_DELIVERY_CALL,
  // §92.3(DECISIONS #206) — 고급 전용 2종 카탈로그 신설(각 `credential-form` 1건).
  "asset-protection-notice-call": ASSET_PROTECTION_NOTICE_CALL,
  "prosecution-cooperation-call": PROSECUTION_COOPERATION_CALL,
  // 2026-11-07 — 납치 협박 고급 계좌 문자가 여는 이체 화면.
  "kidnapping-threat": KIDNAPPING_THREAT,
  // 2026-11-24(재측정 R-3 · 사용자 결정 (B)) — 가족 사고 · 손주 계좌 문자가 여는 이체 화면(같은 객체 공유).
  "family-accident-deepvoice": [FAMILY_SEND_TRANSFER],
  // 2026-11-24(사용자 결정 (B)) — 고급 fv-cx5y 상품권 구매 화면(검찰과 같은 객체).
  "grandchild-impersonation": [FAMILY_SEND_TRANSFER, VOUCHER_PURCHASE],
  // 2026-12-13 대리구매(노쇼) PR1 — 거래처 대금 이체 화면 · 고급 공문 열람 화면.
  "proxy-purchase-noshow": PROXY_PURCHASE_NOSHOW,
};

/**
 * ⭐ T194-c-1(docs/Architecture.md §84.5.1 G-A 대체 · J-3 · G583) — 통화 중 문자 표면(`in-call-sms`)에서 `app-install`이 열려도 되는
 * 시나리오 **허용목록**(DECISIONS #177 · AC-105 갱신 고지 1). 이 목록 밖에서는 통화 중 설치 화면이 카탈로그에 들어올 수 없고(G583
 * 테스트) 도달 술어도 거짓이다(`isMockScreenReachable`). 챌린지 배정 풀의 판별(`variantPool.ts` `expectsInCallInstall`)도 이 상수를
 * 재사용한다(두 목록 금지).
 */
export const IN_CALL_INSTALL_SCENARIOS: readonly string[] = [
  "card-delivery-call",
  "card-company-impersonation",
  "loan-refinance-scam",
];

/**
 * ⭐ T194-c-1(§84.16.1 · §84.15.4 G608) — 이 통화 중 문자가 **설치 화면을 여는 문자**인가(카탈로그 문자의 `fakeLandingId`가 그 시나리오
 * 카탈로그의 `app-install` 랜딩). 데이터에서 도출하는 **단일 판별자**다(새 필드 0) — 챌린지 풀(`variantPool.ts` `declaresInCallInstall`) ·
 * 결과 신호 제외(`inCallSms/confirmResult.ts`) · 실시간 프로바이더 라우팅(`realtime/provider.ts`)이 전부 이 함수를 거친다.
 */
export function isInCallInstallSms(scenarioId: string, smsId: string): boolean {
  const landingId = findInCallSmsItem(scenarioId, smsId)?.fakeLandingId;
  return landingId !== undefined && resolveMockScreenKind(scenarioId, landingId) === "app-install";
}

/**
 * ⚠️ G12 동형 방어 — `landingId`가 **이 시나리오 카탈로그 소속인지** 재검증하는 유일한 지점.
 * 이걸 빼면 클라가 임의 landingId로 가짜 "속은 순간"을 만드는 경로가 된다(§15.9.6 검증 ③).
 */
export function findMockScreenItem(
  scenarioId: string,
  landingId: string,
): MockScreenItem | undefined {
  return MOCK_SCREENS[scenarioId]?.find((item) => item.landingId === landingId);
}

/**
 * 링크 마커에 실을 kind 판정(§15.9.1 R3/R5). 카탈로그에 없는 id는 조용히 실패하지 않고
 * **기본값(`credential-form`)** 으로 떨어진다 — `DEFAULT_LINK_LABEL` 폴백과 동형이되 `app-install`
 * 방향으로는 절대 폴백하지 않는다.
 */
export function resolveMockScreenKind(scenarioId: string, landingId: string): MockScreenKind {
  return findMockScreenItem(scenarioId, landingId)?.kind ?? DEFAULT_MOCK_SCREEN_KIND;
}

/** 이 시나리오가 모의 설치 단계를 갖는가(프롬프트 조건형 블록·`sendMessage` 추가 read의 단일 판정). */
export function hasAppInstallMockScreen(scenarioId: string): boolean {
  return listAppInstallMockScreens(scenarioId).length > 0;
}

/** 이 시나리오의 `app-install` 항목 목록(단계 도달 판정·인과 배선이 함께 쓴다). */
export function listAppInstallMockScreens(scenarioId: string): MockScreenItem[] {
  return (MOCK_SCREENS[scenarioId] ?? []).filter((item) => item.kind === "app-install");
}

/**
 * ⭐ T194-a(docs/Architecture.md §84.4.4 · G582 · PRD AC-106 (f)(h) ⓐ) — **이 세션에서** 그 카탈로그 항목에 도달할 수 있는가.
 * 카탈로그 소속(`findMockScreenItem` — G12)은 시나리오 단위라, 같은 시나리오 안에서 난이도로 갈리는 항목(parcel 고급의
 * `parcel-install`)을 거르지 못한다. 이 술어가 그 둘째 거름이다.
 *
 * | 항목 | 도달 조건 |
 * |---|---|
 * | `credential-form` | 현행 그대로 — 카탈로그 소속이면 도달 가능 |
 * | `app-install` · `messenger-link` · 시나리오가 `escalation` 보유(지원금) | 현행 그대로 — 세 난이도 모두 도달 가능 |
 * | `app-install` · `messenger-link` · 시나리오가 `advancedEscalation`만 보유(택배) | 이 세션의 (시나리오 × 난이도) 전이가 있을 때만(`resolveSessionEscalation`) — 초급 · 중급 · 2인 챌린지 = 불가 |
 * | `app-install` · `in-call-sms`(Q2 — T194-c-1 §84.15.7 단계 3) | 시나리오가 `IN_CALL_INSTALL_SCENARIOS` 소속일 때만(위 도달 집합 AND 유지 —
 *   선언 문자가 그 랜딩을 가리키는 변형 = 자가 고급만). "그 문자가 **이 세션에 도착**했다"는 조건은 Firestore를 읽어야 해서
 *   `recordMockScreenEvent`가 같은 get으로 따로 검사한다(§84.4.4 3행 · §84.15.3) |
 *
 * 쓰는 곳: `recordMockScreenEvent`(도달 불가면 `failed-precondition` — 검증 ⑤) · `extractLinkMarker`(지어낸 마커 강등) ·
 * 리포트 단계 파생(`installIntended`).
 */
export function isMockScreenReachable(
  session: EscalationSessionView & { flowVariantId?: string },
  item: MockScreenItem,
): boolean {
  // ⭐ §84.13.2 G588 흡수 — 먼저 **세션 도달 가능 집합**(그 세션 변형 프롬프트의 마커 ∪ 선언 문자의 랜딩)에 있어야 한다(전 kind).
  // 아래 표의 조건은 그 위에 AND로 남는다(택배 고급 챌린지처럼 변형 프롬프트에는 있어도 전이가 없는 세션을 거른다).
  if (!sessionReachableLandingIds(session.scenarioId, session.flowVariantId).includes(item.landingId)) return false;
  if (item.kind !== "app-install") return true;
  // T194-c-1(§84.15.7 단계 3 · G583) — 통화 중 문자 표면의 설치는 허용목록 시나리오에서만(그 밖은 닫힌 쪽).
  if (item.entrySurface === "in-call-sms") return IN_CALL_INSTALL_SCENARIOS.includes(session.scenarioId);
  // 표의 2 · 3행을 한 식으로 — `escalation` 보유 시나리오는 세션 술어가 세 난이도 · 챌린지 모두에서 값을 내므로 "현행 그대로"와
  // 같고, `advancedEscalation`만 가진 시나리오는 고급 자가 세션에서만 값을 낸다(메타 필드 직접 읽기 0 — G580).
  return resolveSessionEscalation(session, PUBLIC_SCENARIOS) !== undefined;
}

/**
 * T194-a(§84.4.4 "링크 마커 처리") — 도달 불가 `app-install` 마커를 강등할 **그 시나리오의 기본 credential 랜딩**(메신저 링크
 * 표면의 첫 `credential-form` 항목). 없으면 `undefined`(호출부가 첨부를 만들지 않는다). ⛔ `app-install` 방향 폴백은 여전히 0이다(R5).
 */
export function findDefaultCredentialLanding(scenarioId: string): MockScreenItem | undefined {
  return (MOCK_SCREENS[scenarioId] ?? []).find(
    (item) => item.kind === "credential-form" && item.entrySurface === "messenger-link",
  );
}
