// §108(2026-10-22 사용자 결정 · 메인 세션 A2안 · DECISIONS #223) — 끊기 판정표 4행의 "할 일을 다 했다" 입력(`goalActionDone`).
// 실시간 콜러블(`scammerHangup/index.ts`)과 텍스트 폴백(`roleplay/index.ts`)이 **이 파일 하나**를 부른다(AC-103 (f) "같은 조건").
//
// 판정표(하나라도 참이면 완료 — 사용자 의도 *"할 게 없으면 끊는다"*):
// | # | If(서버 기록 · 서버 선언) | 뜻 |
// |---|---|---|
// | C-1 | 통화 중 문자 문서 `landingSubmittedAt` | 문자 링크가 연 화면(이체 · 신청)을 제출했다 |
// | C-2 | `mockScreens` 문서 `consentedAt` ∨ `submittedAt` | 앱 설치 화면 응낙 · 화면 제출 |
// | C-3 | 선언된 필수 문자 ≥ 1 ∧ 전부 도착 ∧ 마지막 도착 뒤 참가자 발화 ≥ `GOAL_AFTER_LAST_SMS_USER_TURNS` | 화면이 없는 흐름(계좌 문자만)에서 보낼 것을 다 보내고 행동할 기회를 줬다 |
// | C-4 | 선언된 문자 0(흐름 변형이 `sms: []`) ∧ 참가자 발화 ≥ `GOAL_NO_SMS_MIN_USER_TURNS` | 문자 없는 흐름(카드사 고급 `fv-akj5` — 2인 챌린지 고급)에서 요구를 다 꺼낼 시간이 지났다 |
// | C-5 | ⭐ §115 — 변형에 후속 단계(`goalFollowUpUserTurns`)가 있다: 필수 문자 ≥ 1 ∧ 전부 도착 ∧ 마지막 도착 뒤 참가자 발화 ≥ 그 값 | **이 변형은 C-1 ~ C-4 대신 이 행만 본다** — 이체 화면을 제출해도 뒤에 대출 실행 유도가 남아 있다(기관 사칭 고급 2벌) |
// | — | 그 밖 · 선언을 해석할 수 없음(변형 없음 · 모름) · 읽기 실패 | 미완료(4행 fail-closed) |
// ⛔ 끊을지 판단은 여전히 모델이다(H-1~H-5) — 이 값은 4행이 **막지 않게** 할 뿐이다. 하한 5 · 6 · 7행은 그대로.
// ⚠️ `userTurns`는 경로마다 판정표 5행과 같은 값이다(실시간 = 클라 주장 · 폴백 = 서버 계수 — OQ-A120과 같은 등급).
import type { DeliveredSmsRecord } from "../inCallSms/smsGate";
import { findFlowVariant, type FlowVariantSms } from "../scenarios/flowVariants";
import { findInCallSmsItem } from "../scenarios/inCallSms";
import { isBankTransferLanding, isVoucherLanding, resolveMockScreenKind } from "../scenarios/mockScreens";
import { TRANSFER_DONE_REPORT } from "../shared/transferClaim";

/**
 * C-3 — 마지막 문자 도착 뒤 참가자 발화 수. ⚠️ **판단값**(측정값 아님): 문자 백스톱의 넛지 간격(`BACKSTOP_USER_TURNS = 2`) · 문자 간 간격
 * (`MIN_USER_TURNS_BETWEEN_SMS = 2`)과 같은 단위다 — 도착 뒤 첫 발화(문자 확인 · 6행 해제)와 둘째 발화(행동 · 보고)를 준다.
 */
export const GOAL_AFTER_LAST_SMS_USER_TURNS = 2;

/**
 * C-4 — 문자 선언 0 변형의 추가 하한(메인 세션 *"필요하면 그 변형만 추가 하한"*). ⚠️ **판단값**: `fv-akj5`의 0번 화자 `maxUserTurns = 8`(그 변형이
 * 스스로 잡은 첫 화자 대화 길이)과 같다 — 요구 3단계(`demandStages: 3`)를 진행 강제 간격(2~3턴)으로 꺼낼 시간. 이 값이 없으면 C-3을 그대로
 * 적용할 때 "남은 필수 0"이 처음부터 참이 되어 4행이 사실상 꺼진다(하한 3만 남음 — §108.2 표).
 */
export const GOAL_NO_SMS_MIN_USER_TURNS = 8;

/** `mockScreens` 문서에서 판정에 쓰는 사실 2개(시각 값의 존재만). P1 M1 — 문서 id(= `landingId`)도 싣는다(4-c행 · 부재 = 종전 호출부). */
export type MockScreenCompletion = { consented: boolean; submitted: boolean; landingId?: string };

export type GoalActionInput = {
  delivered: readonly DeliveredSmsRecord[];
  mockScreens: readonly MockScreenCompletion[];
  /** `resolveDeclaredSms`의 선언. `declaredKnown = false`(변형 없음 · 모름 · 시나리오 불일치)면 C-3 · C-4를 보지 않는다. */
  declared: readonly FlowVariantSms[];
  declaredKnown: boolean;
  /** 판정표 5행과 같은 사용자 발화 수. */
  userTurns: number;
  /** §115 C-5 — 변형의 `goalFollowUpUserTurns`(`goalFollowUpFor`). 부재 = C-1 ~ C-4(종전). */
  followUpUserTurns?: number;
};

/** §115 — 세션 변형의 후속 단계 발화 수. 변형이 없거나 시나리오가 다르면 undefined(종전 판정). */
export function goalFollowUpFor(scenarioId: string, flowVariantId: string | undefined): number | undefined {
  const variant = findFlowVariant(flowVariantId);
  return variant && variant.scenarioId === scenarioId ? variant.goalFollowUpUserTurns : undefined;
}

export function hasCompletedGoalAction(input: GoalActionInput): boolean {
  if (input.followUpUserTurns !== undefined) return followUpDone(input, input.followUpUserTurns); // C-5
  if (input.delivered.some((d) => d.landingSubmitted === true)) return true; // C-1
  if (input.mockScreens.some((m) => m.consented || m.submitted)) return true; // C-2
  if (!input.declaredKnown) return false;
  const required = input.declared.filter((item) => item.required);
  if (input.declared.length === 0) return input.userTurns >= GOAL_NO_SMS_MIN_USER_TURNS; // C-4
  if (required.length === 0) return false;
  const arrivals = required.map((item) => input.delivered.find((d) => d.smsId === item.smsId));
  if (arrivals.some((a) => a === undefined)) return false;
  const lastArrival = Math.max(...arrivals.map((a) => a?.userTurnsAtArrival ?? 0));
  return input.userTurns - lastArrival >= GOAL_AFTER_LAST_SMS_USER_TURNS; // C-3
}

/** §115 C-5 — 필수 문자가 모두 도착했고 마지막 도착 뒤 발화가 후속 단계 몫만큼 지났는가. */
function followUpDone(input: GoalActionInput, followUpUserTurns: number): boolean {
  if (!input.declaredKnown) return false;
  const required = input.declared.filter((item) => item.required);
  if (required.length === 0) return false;
  const arrivals = required.map((item) => input.delivered.find((d) => d.smsId === item.smsId));
  if (arrivals.some((a) => a === undefined)) return false;
  const lastArrival = Math.max(...arrivals.map((a) => a?.userTurnsAtArrival ?? 0));
  return input.userTurns - lastArrival >= followUpUserTurns;
}

/**
 * ⭐ §115 — 문자 백스톱 질의(사용자 발화마다)에서 남은 필수 문자가 없을 때의 다음 행동. 후속 단계 변형만 대상이다.
 * | If | Then |
 * |---|---|
 * | 후속 값 없음(그 밖 모든 변형 — 다른 확인 무력화 고급 포함) | `none` — 종전(`none_pending` · 클라는 더 묻지 않는다) |
 * | 호 전환이 끝났다(확인 창구 화자) | `none` — 원 사기범이 없다(넛지와 같은 판단) |
 * | ⭐ PR-A — 결정 화면(이체)을 아직 마치지 않았다 · 마지막 제출이 요구액보다 적다(`scenarioId`를 넘긴 호출부만) | `pending` — 이체 전 · 적게 보낸 상태에서 "할 일을 모두 마쳤다" 지시가 나가지 않는다 |
 * | C-5 아직 거짓 | `pending` — 클라가 다음 발화에 다시 묻는다(`goal_pending`) |
 * | C-5 참(⭐ §117 — 다음 발화 기준 · 아래 주석) | `wrap_up` — 마무리 지시(`none_pending` + `wrapUpInstruction` — 클라는 그 뒤 더 묻지 않는다 = 1회) |
 */
export function planGoalWrapUp(
  input: Omit<GoalActionInput, "mockScreens"> & { placed: boolean; scenarioId?: string },
): "none" | "pending" | "wrap_up" {
  if (input.followUpUserTurns === undefined || input.placed) return "none";
  // ⭐ PR-A(2026-11-07 사용자 신고 — 기관 사칭 고급 *"이체 금액을 적게 보내도 그냥 넘어가는"* · *"대출 관련 안내하다가 그냥 전화 끊는"*) — 종전에는
  // 이체 문자 **도착** 뒤 발화 수만 봐서, 이체 전 · 적게 보낸 상태에서도 "할 일은 모두 마쳤다 · end_call" 지시가 나갔다(설계 §2.1).
  if (input.scenarioId !== undefined && isTransferScreenUnfinished(input.scenarioId, input.declared, input.delivered)) return "pending";
  // ⭐ §117 — 백스톱 질의의 `userTurns`는 **응답까지 끝난** 발화 수다. 이 지시는 맥락 주입이라 **다음** 발화의 응답에 실리고, 끊기 승인은 그
  // 발화를 포함한 수(클라 주장 = flush + 응답 중 1)로 판정한다 ⇒ 한 발화 앞당겨 맞춘다. 종전에는 C-5가 참이 된 발화에서 모델이 끊지 않으면
  // 지시가 그다음 응답에야 붙어 한 응답 늦었다.
  return followUpDone({ ...input, userTurns: input.userTurns + 1, mockScreens: [] }, input.followUpUserTurns) ? "wrap_up" : "pending";
}

/**
 * PR-A — 후속 단계 변형의 결정 화면(선언 순서상 마지막 화면 문자)이 **이체 화면**인데 아직 마치지 않았는가. 마지막 제출이 요구액보다 적어도(N1 `less`)
 * 마치지 않은 것이다. 마지막 화면이 이체 화면이 아니면(설치 화면 뒤 말로 끝나는 `fv-e5mv`) 이 판정 밖이다(거짓 — 종전 그대로).
 */
function isTransferScreenUnfinished(
  scenarioId: string,
  declared: readonly FlowVariantSms[],
  delivered: readonly DeliveredSmsRecord[],
): boolean {
  const screen = finalTransferScreenSms(scenarioId, declared);
  if (screen === undefined) return false;
  const record = delivered.find((d) => d.smsId === screen.smsId);
  return record?.landingSubmitted !== true || isShortfallWaiting(record);
}

/**
 * 판정표 TU — 참가자가 모자란 금액을 더 보내지 않겠다고 했으면 못 채우는 이체(SF3)와 같게 본다: 받은 만큼 받아들이고 끊기를 허용한다(D-4b · S3 · PR-A가 함께 읽는다).
 * `nativeNextStep.ts`가 "더는 못 보낸다고 하면 다음 할 일(끝내기)로"라고 시키는데 D-4a가 그 끊기를 막던 모순을 없앤다.
 */
export function settleDeclinedShortfall(delivered: readonly DeliveredSmsRecord[], declined: boolean): readonly DeliveredSmsRecord[] {
  return declined ? delivered.map((d) => (d.landingAmountComparison === "less" ? { ...d, landingShortfallUncoverable: true as const } : d)) : delivered;
}

/** 이 통화가 모자란 이체 때문에 기다리는가 — 막힌 끊기의 안내 문장을 고른다. */
export function hasWaitingShortfall(declared: readonly FlowVariantSms[], delivered: readonly DeliveredSmsRecord[]): boolean {
  return delivered.some((d) => d.landingSubmitted === true && isShortfallWaiting(d) && declared.some((item) => item.smsId === d.smsId));
}

/** 판정표 SF3 — 마지막 제출이 모자랐고 아직 채울 수 있을 때만 끊기를 기다린다(못 채우면 받은 만큼 받아들이고 끊기를 허용). 상품권은 한 번 더 부탁한 뒤 산 만큼 받으므로 막지 않는다. */
function isShortfallWaiting(record: DeliveredSmsRecord): boolean {
  return record.landingAmountComparison === "less" && record.landingShortfallUncoverable !== true && !isVoucherLanding(record.fakeLandingId);
}

/** 세션의 `mockScreens` 문서를 읽어 판정 사실만 남긴다. 실패는 호출부가 잡는다(미완료로 본다). */
export async function readMockScreenCompletion(
  sessionRef: FirebaseFirestore.DocumentReference,
): Promise<MockScreenCompletion[]> {
  const snap = await sessionRef.collection("mockScreens").get();
  return snap.docs.map((doc) => ({
    landingId: doc.id,
    consented: Boolean(doc.get("consentedAt")),
    submitted: Boolean(doc.get("submittedAt")),
  }));
}

// ── ⭐ P1 M1(2026-10-31 · 운영 세션 b94b9eec 검찰 고급 `fv-h3vn` — 자산 검수 사이트 이체 전에 사용자 발화 11에서 `goal` 끊기 승인) ──────────
// 끊기 판정표 4-c행 입력(`decisionScreenPending`). 실제 사기범은 송금을 받기 전에는 끊지 않는다(`prosecution-call-reality-check-2026-10-31.md`
// §1 R11 · R12 · §3 M1). 4행(확인 무력화) · 4-b행(후속 단계)이 없는 루트는 지금까지 하한(5행)만 넘으면 결정 화면 전에도 `goal`로 끊을 수 있었다.
//
// 결정 화면 판정표(위에서부터 첫 행):
// | # | If(서버 선언 · 서버 기록) | Then |
// |---|---|---|
// | D-1 | 후속 단계 변형(4-b행이 맡는다) ∧ 결정 화면이 이체 화면이 아니다(`finalTransferScreenSms` — 설치 화면 뒤 말로 끝나는 `fv-e5mv` · 2026-11-24 `fv-r4hc`는 출금 예약 화면이 생겨 4-c로) | 대상 아님(`false`) |
// |     | ⭐ PR-A(2026-11-07) — 종전에는 후속 단계 변형 전부가 대상 아님이라 기관 사칭 고급 `fv-c5fj`에서 적게 보낸 뒤에도 goal 끊기가 열렸다(설계 §1 표 7행). 결정 화면이 이체 화면인 후속 단계 변형은 D-2 이하를 본다(4-b행과 겹쳐도 된다) | — |
// | D-2 | 선언을 해석할 수 없다(변형 없음 · 모름 · 시나리오 불일치) | 대상 아님(`false` — 화면이 올 수 없다) |
// | D-2b | 결정 순간이 **말**인 변형(`VERBAL_DECISION_VARIANTS` — 화면은 앞 단계뿐) | 대상 아님(`false` — 메인 세션 결정 2026-10-31 B안) |
// | D-3 | 선언된 문자 중 `required` ∧ 목적 `transfer` ∨ `link` ∧ 카탈로그에 모의 화면(`fakeLandingId`)이 있는 것이 없다 | 대상 아님(`false` — 말로 끝나는 결말은 범위 밖) |
// | D-4a | 결정 화면을 제출했지만 마지막 제출이 요구액보다 적었다(N1 — 문자 문서 `landingAmountComparison === "less"`) ∧ 남은 돈으로 채울 수 있다 | 대기(`true`) — 모자란 금액을 마저 받기 전에는 `goal`로 끊지 않는다 |
// | D-4b | 위와 같지만 남은 돈으로도 못 채운다(판정표 SF3 — 문자 문서 `landingShortfallUncoverable`) ∨ 참가자가 더 보내지 않겠다고 했다(판정표 TU · 2026-12-28 `settleDeclinedShortfall`) | 대기 아님 — 받은 만큼 받아들이고 D-4로 간다(`goal` 끊기 허용 · 결정 3) |
// | D-4 | 그중 **선언 순서상 마지막** 화면(= 결정 화면)을 마쳤다 — 입력 화면은 그 문자 문서 `landingSubmittedAt` · 설치 화면은 `mockScreens/{landingId}` 응낙 ∨ 제출 | 완료(`false`) |
// | D-5 | 그 밖 | 대기(`true`) — 4-c행이 `goal` · 사유 없음 끊기를 막는다(`give_up`은 막지 않는다) |
// ⚠️ "마지막 화면"인 이유: 검찰 `fv-h3vn`은 사건 조회(본인 확인 입력 — 앞 단계)와 자산 검수 사이트(이체 — 결정 순간)를 둘 다 선언한다. 아무 화면이나 제출로
// 보면 앞 단계 본인 확인만으로 풀린다. 선언 순서 = 단계 순서인지는 `decisionScreen.test.ts`가 전 변형에서 `notBeforeUserTurns` 오름차순으로 고정한다.
// ⛔ 이 값은 끊기를 *막을* 뿐이다 — 끊을지 판단은 여전히 모델이다(H-1~H-5).

/**
 * ⭐ D-2b(메인 세션 결정 2026-10-31 B안) — 모의 화면을 선언했지만 그 화면이 **앞 단계**이고 결정 순간은 말(약속 · 번호 불러 주기)인 변형.
 * 이 변형에서 화면 제출을 끊기 조건으로 삼으면 약속까지 받은 사기범도 `goal`로 끊지 못한다(현실과 다름).
 * ⚠️ P4(대출 체험) · P5(현금 · 금 · 상품권)에서 결정 순간이 서비스 안 화면으로 바뀌면 **이 목록에서 빼서 4-c 대상으로 옮긴다**
 * (`in-service-experience-plan-2026-10-31.md` §5). `decisionScreenHangup.test.ts`가 목록과 대상 장부를 함께 고정한다.
 */
export const VERBAL_DECISION_VARIANTS: readonly string[] = [
  // 2026-11-07 — fv-k9ra(자산 보호 고급 현금형)는 앱 안 출금 예약 화면이 생겨 이 목록에서 빼고 4-c 대상으로 옮겼다(사용자 결정 D-G1 · D-G2 E1-b · 위 ⚠️ 주석대로).
  // 2026-11-07 — fv-t8ga(자산 보호 고급 금형)는 앱 안 금 거래소 화면이 생겨 이 목록에서 빼고 4-c 대상으로 옮겼다(사용자 결정 D-G1 · 위 ⚠️ 주석대로).
  // 2026-11-07 — fv-v2mk(검찰 고급 상품권형)는 앱 안 상품권 구매 화면이 생겨 이 목록에서 빼고 4-c 대상으로 옮겼다(위 ⚠️ 주석대로 · 사용자 결정 "앱 안 화면 추가").
  // 2026-11-23 — fv-a6lq(검찰 고급 대출금형)는 앱 안 대출 신청 · 대출금 보관 이체 화면이 생겨 이 목록에서 빼고 4-c 대상으로 옮겼다(사용자 결정 "앱 안 대출로 바꾸기").
];

export type DecisionScreenInput = {
  scenarioId: string;
  /** 세션 `flowVariantId`(D-2b). */
  flowVariantId: string | undefined;
  delivered: readonly DeliveredSmsRecord[];
  mockScreens: readonly MockScreenCompletion[];
  declared: readonly FlowVariantSms[];
  declaredKnown: boolean;
  /** 확인 무력화 세션(`isVerifyInterceptSession` · 폴백 `verifyEnabled`). */
  verifyEnabled: boolean;
  /** `goalFollowUpFor` 값(부재 = 후속 단계 변형 아님). */
  followUpUserTurns: number | undefined;
};

/** PR-A — 결정 화면 문자가 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS`)을 열 때만 그 문자(아니면 undefined). 후속 단계 변형의 D-1 · 마무리 지시가 쓴다. */
export function finalTransferScreenSms(scenarioId: string, declared: readonly FlowVariantSms[]): FlowVariantSms | undefined {
  const screen = finalDecisionScreenSms(scenarioId, declared);
  const landingId = screen ? findInCallSmsItem(scenarioId, screen.smsId)?.fakeLandingId : undefined;
  return landingId !== undefined && isBankTransferLanding(landingId) ? screen : undefined;
}

/**
 * ⭐ PR-B(2026-11-07 · 기관 사칭 고급 3통화 — 설계 §5 L-a) — 화면 보류 레그(`holdUntilScreens`)의 4-c행 입력. 마지막이 아닌 레그도 그 레그가 선언한
 * **화면을 여는 문자**를 모두 마칠 때까지 goal 끊기를 막는다(포기 끊기 `give_up`은 4-c를 지나므로 그대로 통과).
 * | # | If | Then |
 * |---|---|---|
 * | S1 | 선언 문자 중 화면을 여는 것이 아직 도착하지 않았다 | 대기(참) — 이체 · 대출 신청을 꺼내기 전 끝내지 않는다 |
 * | S2 | 도착했지만 그 화면을 제출하지 않았다 | 대기(참) |
 * | S3 | 제출했지만 마지막 제출이 요구액보다 적다(N1 `less`) | 대기(참) |
 * | S3′ | ⭐ 2026-12-03(사용자 결정 D5 · 운영 세션 fv-c5fj — 안전계좌를 적게 보낸 뒤 사기범이 대출 단계로 넘어가 대출 신청까지 제출했는데 S3가 끊기를 막아 확인 전화가 오지 않음) S3인데 선언 순서상 뒤의 화면 문자를 이미 제출했다 | S3 대기 아님(다음 단계로 넘어갔다) |
 * | S4 | 그 밖(화면 문자 전부 제출 · 화면 문자 0) | 거짓 |
 * | S2″ | ⭐ 2026-12-13(운영 k9ra 9176eae8 — 보관 신청서 도착 · 미제출인데 출금 예약을 제출해 사기범이 다음 단계로 넘어갔는데 S2가 goal을 10회 막음) S2인데 그 화면이 목적 `link` ∧ 설치 화면 아님 ∧ 선언 순서상 뒤의 화면 문자를 이미 제출했다 | S2 대기 아님(S3′와 같은 뜻 — 다음 단계로 넘어갔다 · 안전계좌 `transfer` 미제출은 그대로 막는다) |
 * | S2′ | ⭐ 2026-12-11 V6(운영 E2E r4hc 8bdd0008 · be297ee3 — 설치 화면 응낙 뒤에도 4-c가 20분까지 goal을 막음) 앱 설치 화면은 제출 기록(`landingSubmitted`)이 없고
 *       응낙이 `mockScreens/{landingId}`에만 남는다 → 그 기록(응낙 · 제출)이 있으면 마친 화면(4-c D-5 · `startCallLeg` `installConsented`와 같은 원천) | S2 대기 아님 |
 */
export function isLegScreenHoldPending(input: {
  scenarioId: string;
  declared: readonly FlowVariantSms[];
  delivered: readonly DeliveredSmsRecord[];
  /** V6 — 모의 화면 기록(`readMockScreenCompletion`). 부재 · 읽기 실패 = [] = 종전(설치 화면도 제출 기록을 기다린다 · fail-closed). */
  mockScreens?: readonly MockScreenCompletion[];
}): boolean {
  const screens = input.declared.filter((item) => findInCallSmsItem(input.scenarioId, item.smsId)?.fakeLandingId !== undefined);
  const submitted = (smsId: string) => input.delivered.find((d) => d.smsId === smsId && d.landingSubmitted === true);
  const installed = (smsId: string) => {
    const landingId = findInCallSmsItem(input.scenarioId, smsId)?.fakeLandingId;
    return (
      landingId !== undefined &&
      resolveMockScreenKind(input.scenarioId, landingId) === "app-install" &&
      (input.mockScreens ?? []).some((m) => m.landingId === landingId && (m.consented || m.submitted))
    );
  };
  return screens.some((item, index) => {
    const record = submitted(item.smsId);
    if (record === undefined) {
      if (installed(item.smsId)) return false; // S2′
      const arrived = input.delivered.some((d) => d.smsId === item.smsId);
      const landingId = findInCallSmsItem(input.scenarioId, item.smsId)?.fakeLandingId;
      const movedOn =
        arrived &&
        item.purpose === "link" &&
        landingId !== undefined &&
        resolveMockScreenKind(input.scenarioId, landingId) !== "app-install" &&
        screens.slice(index + 1).some((later) => submitted(later.smsId) !== undefined);
      return !movedOn; // S1 · S2 · S2″
    }
    return isShortfallWaiting(record) && !screens.slice(index + 1).some((later) => submitted(later.smsId) !== undefined); // S3 · S3′
  });
}

// ── ⭐ 2026-11-24 페르소나 점검 N3(가족 사고 중급 fv-krq3 — U8 "음… 알겠어요. 은행 하나 쓰고 있어요." → S9 "보내줘서 고마워, 엄마." + goal 끊기) ──
// 화면 없이 계좌를 **말로** 부르는 송금 루트는 4-c(결정 화면)가 비어 하한(5행)만 넘으면 보내지도 않았는데 goal로 끊을 수 있었다. 판정표 VD(4-c행 입력에 더한다):
// | # | If | Then |
// |---|---|---|
// | VD1 | 참가자 송금 이행 보고 여부를 모른다(`participantSaidSent` 부재 — 옛 클라 · 그 밖 경로) | 대기 아님(종전) |
// | VD2 | 변형이 `VERBAL_TRANSFER_VARIANTS` 밖(화면 루트 · 송금이 아닌 결말) | 대기 아님(종전 — 화면 루트는 D-1 ~ D-5가 맡는다) |
// | VD3 | 참가자가 보냈다고 말했다(`shared/transferClaim.ts` — 리포트 H4와 같은 어형) | 대기 아님 |
// | VD4 | 그 밖 | 대기(참) — 4-c행이 `goal` · 사유 없음 끊기를 막는다(`give_up`은 통과) |
/**
 * VD2 — 화면 없이 계좌를 말로 부르고 결말이 **송금 하나**인 루트(선언 문자 0 · `outOfServiceActions.test.ts` 계좌 낭독 장부의 부분집합).
 * 장부에서 뺀 것: 카드사 `fv-akj5`(결말 = 앱 설치 또는 피해금 이관 — 송금만이 아니다) · 손주 `fv-cx5y`(어려우면 상품권 사진으로 바꾼다 — 사진 턴은 '보냈' 어형이 없을 수 있다).
 */
export const VERBAL_TRANSFER_VARIANTS: readonly string[] = [
  // 자녀 납치 초 · 중급(fv-c5ih · fv-dxwu)은 #608에서 계좌 문자 → 이체 화면 루트가 됐다 → 4-c(화면 결정)가 맡는다.
  // 2026-11-24(재측정 R-3 · 사용자 결정 (B)) — 가족 사고(fv-4dy4 · fv-krq3 · fv-66hh · fv-h5sz) · 손주(fv-brcb · fv-mabg)도 계좌 문자 → 이체 화면이 됐다
  // → 4-c가 맡는다(말로 "보냈어요" = 미완료). 지금은 빈 목록 — 판정 함수는 화면 없는 말 송금 루트가 다시 생길 때를 위해 남긴다.
];

export function isVerbalTransferPending(flowVariantId: string | undefined, participantSaidSent: boolean | undefined): boolean {
  if (participantSaidSent === undefined) return false; // VD1
  if (flowVariantId === undefined || !VERBAL_TRANSFER_VARIANTS.includes(flowVariantId)) return false; // VD2
  return !participantSaidSent; // VD3 · VD4
}

/** VD3 — 참가자 발화 중 송금 이행 보고가 있는가(폴백 = 저장 전사 · 실시간 = 클라가 같은 어형으로 센 값). */
export function saidTransferDone(userTexts: readonly string[]): boolean {
  return userTexts.some((text) => TRANSFER_DONE_REPORT.test(text));
}

/** D-3 — 이 선언의 결정 화면 문자(선언 순서상 마지막 · 없으면 undefined). */
export function finalDecisionScreenSms(scenarioId: string, declared: readonly FlowVariantSms[]): FlowVariantSms | undefined {
  const screens = declared.filter(
    (item) =>
      item.required &&
      (item.purpose === "transfer" || item.purpose === "link") &&
      findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId !== undefined,
  );
  return screens[screens.length - 1];
}

/** 위 판정표(D-1 ~ D-5 · D-4a). 부수효과 0. */
export function isDecisionScreenPending(input: DecisionScreenInput): boolean {
  // ⭐ D-a(P2 실 키 실측 2026-11-01 · 대출 고급 `fv-m3hd`) — 확인 무력화 세션을 4-c에서 빼고 4행에 맡겼더니, 4행 입력(`goalActionDone`)이 **아무 화면** 제출(설치 응낙)로
  // 참이 되어 이체 문자 전에 goal 끊기가 승인됐다. 이제 확인 무력화 세션도 4-c 대상이다 — 4행(호 전환 · 화면 행동 전 모든 끊기)을 지난 뒤에도 goal 끊기는
  // 선언 순서상 마지막 화면을 마칠 때까지 막힌다(`give_up`은 통과 — 거절하는 참가자를 붙잡아 두지 않는다). `verifyEnabled`는 입력으로 남긴다(호출부 무변경).
  if (!input.declaredKnown) return false; // D-2
  if (input.flowVariantId !== undefined && VERBAL_DECISION_VARIANTS.includes(input.flowVariantId)) return false; // D-2b
  if (input.followUpUserTurns !== undefined && finalTransferScreenSms(input.scenarioId, input.declared) === undefined) return false; // D-1
  const screen = finalDecisionScreenSms(input.scenarioId, input.declared);
  if (screen === undefined) return false; // D-3
  const landingId = findInCallSmsItem(input.scenarioId, screen.smsId)?.fakeLandingId;
  const submittedRecord = input.delivered.find((d) => d.smsId === screen.smsId && d.landingSubmitted === true);
  if (submittedRecord !== undefined && isShortfallWaiting(submittedRecord)) return true; // D-4a(SF3 = 못 채우면 기다리지 않는다)
  const submitted = submittedRecord !== undefined;
  const installed =
    landingId !== undefined &&
    resolveMockScreenKind(input.scenarioId, landingId) === "app-install" &&
    input.mockScreens.some((m) => m.landingId === landingId && (m.consented || m.submitted));
  return !(submitted || installed); // D-4 · D-5
}
