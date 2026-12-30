// 통화 중 문자 **도달 조건** — 순수 판정(T191 문자 도달 조건 설계 · PRD AC-099 · User 결정 D7).
//
// ⛔ **문자 발송 판정 함수는 이 파일의 `resolveSmsGate` 하나뿐이다**(설계 금지 X4). 실시간 도구
// (`deliverInCallSms` trigger:"model_tool") · 텍스트 폴백 마커(`sendMessage` `[[SMS:…]]`) · 백스톱(두 경로)이
// 전부 `smsDelivery.ts`의 `deliverSmsThroughGate`를 거쳐 이 함수를 부른다. 경로마다 판정을 따로 두면
// 예전의 `>=`(실시간) vs `===`(폴백) 분기가 다시 생긴다.
//
// ⛔ 이 파일은 대화 내용을 분류하지 않는다 — *"본인확인을 요구했다 · 이체를 요구했다"* 같은 의미 판단은
// 모델 몫이다(AC-099 (b) — 추가 LLM 호출 0회). 서버가 보는 것은 목적 인자 · 변형 선언 · 도착 기록 ·
// 사용자 발화 수뿐이다.
//
// ── `resolveSmsGate` 판정표(⛔ 이 순서 그대로 — 설계 "resolveSmsGate" 표) ─────────────────────────
// | # | If | Then |
// |---|---|---|
// | 1 | `purpose`가 변형 `sms` 선언에 없다(enum 밖 · 부재 포함) | `not_allowed`(쓰기 0) |
// | 1-b | 2026-11-23 — 그 목적으로 선언된 문자가 둘 이상 | 선언 순서상 아직 도착하지 않은 첫 문자로 아래 행을 본다(다 도착했으면 첫 문자 → 2행) |
// | 1-b′ | ⭐ 2026-11-24(브라우저 A 라이브 A2 · 검찰 고급 fv-a6lq — 본인 확인을 모두 거부한 참가자에게 사기범이 "사건 조회 링크에서 본인 확인"이라며 link를 부르자 1-b가 대출 안내 문자를 보냈다) 모델 도구 요청(`modelTool`) ∧ 1-b가 고른 문자 앞에 같은 목적 문자가 도착했고 그 화면을 아직 제출하지 않았다 | 그 앞 문자로 본다(→ 2행 — P-2a 다시 가리키기). 뒤 문자는 화면 제출 뒤 도구 · 자동 백스톱으로 간다 |
// | 2 | 그 목적의 문자가 이미 도착 | `already_delivered`(쓰기 0) |
// | 2-b | ⭐ D-c(P2 실측 2026-11-01) — 선언 순서상 **앞선 필수 문자**가 아직 도착하지 않았다(선택 문자는 막지 않는다) | `too_early` |
// | 3 | `userTurns < max(하한, FIRST_SMS_MIN_USER_TURNS)` — 하한 = 판정표 F(`explicitFloor`면 `explicitNotBeforeUserTurns ?? notBeforeUserTurns` · 그 밖 `notBeforeUserTurns`) | `too_early` |
// | 4 | 직전 문자 도착 이후 사용자 발화 `< MIN_USER_TURNS_BETWEEN_SMS`(명시 요청이면 `MIN_USER_TURNS_BETWEEN_SMS_EXPLICIT` — §126) | `too_soon` |
// | 5 | 그 외 | `allowed` |
//
// ── `planSmsBackstop` 판정표(필수 목적만 강제 · 선택 목적은 건너뛰기 — 설계 "백스톱" 표 · AC-099 (e)) ──
// | If | Then |
// |---|---|
// | 아직 안 보낸 `required:true` 문자가 없다 | `none_pending`(백스톱 할 일 없음 — 선택 문자는 모델이 부를 때, 또는 "보냈다" 주장이 그 문자만 가리킬 때 간다) |
// | 그 문자의 게이트 3·4가 열린 시점(`openAt`) + 간격 × 2 ≤ `userTurns` | `deliver`(게이트를 다시 통과시켜 발송) |
// | `userTurns === openAt + 간격` | `nudge` 1회(정확히 그 발화에서만 — 상태 저장 없이 1회가 된다) |
// | 그 외 | `wait` |
// ⭐ 2026-11-24(브라우저 A 라이브 A2 · 검찰 고급 fv-a6lq — 본인 확인 · 계좌 · 잔액을 모두 거부한 참가자에게 대출 안내 문자가 발화 수만 차서 왔다) 판정표 HB — 위 표보다 앞선다:
// | # | If | Then |
// |---|---|---|
// | HB0 | 아직 도착한 문자가 없다(첫 문자 — 실제 사기도 상대가 적대여도 보내는 미끼 · 메인 결정 (B)) | 종전 |
// | HB1 | 이미 도착한 문자가 있다(뒤 단계 문자) ∧ 자동 백스톱(주장 아님) ∧ 직전 두 참가자 발화가 둘 다 적대(`participantHostile` — 클라 `participantHostileStreak` · 반복 차단 1-c와 같은 정규식) | `wait`(넛지 · 발송 0) |
// | HB2 | 사기범 "보냈다" 주장 · 모델 도구 | 종전(주장은 CL · OC, 같은 목적 뒤 문자 도구는 1-b′) |
// | HB3 | 적대 연속이 끊김(최근 발화가 적대 아님 · 값 부재) | 종전 — 하한이 이미 지났으면 그 발화에 보낸다 |
//
// ⭐ 2026-12-03 판정표 BQ(사용자 결정 "고치기" · 운영 fv-c5fj — 은행 질문에 처음 듣는 은행으로 답한 직후 인증번호 문자 백스톱이 먼저 도착해 되묻기 0).
// | # | If | Then |
// |---|---|---|
// | BQ1 | 클라 `bankReaskPending`(화면 `bankApp.ts` 판정표 BQ — 처음 듣는 은행 답 뒤 되묻기 전 · 상한 사기범 대답 2) ∧ 백스톱 질의(자동 · "보냈다" 주장 모두) | `wait` — 첫 문자(HB0)도 보류 · 주장이면 호출부가 `SMS_CLAIM_NOT_YET` 정정 1줄 |
// | BQ2 | 모델 도구(`send_prepared_sms`) | 종전(이 함수 밖 — 보류 0) |
// | BQ3 | 값 부재 · false(되묻기 함 · 상한 지남 · 은행 답 정상) | 종전 — 하한이 이미 지났으면 그 발화에 보낸다(정확히 넛지 발화만 건너뛸 수 있다) |
// 간격 = 그 문자 선언의 `backstopUserTurns`(§124 — 변형별) · 부재면 `BACKSTOP_USER_TURNS`.
//
// ⭐ 2026-12-06 판정표 OP(실 키 D1 q7cn — 두 번째 오답 "916385입니다." 뒤 모델이 기다림 문장 없이 `send_prepared_sms(transfer)`를 불러 출금 예약 문자가 나갔다.
// 그 문자가 가장 최근이 되자 화면 대조 번호가 비어(`otpCompareCodeFrom`) 두 번째 판정 [OT]가 없었다). 인증번호 판정은 화면이 한다(판정표 OT) — 서버는 클라 값만 본다.
// | # | If | Then |
// |---|---|---|
// | OP1 | 클라 `otpPending`(판정 미확정 — 일치 · 3번째 불일치 넘어가기 전 · 불일치 뒤 번호 없는 참가자 발화 2회째에 클라가 해제 — 사용자 결정 B) ∧ 백스톱 질의(자동 · 주장) | `wait` |
// | OP2 | 클라 `otpPending` ∧ 모델 도구 | `not_allowed` + `OTP_PENDING_DECLINE`(발송 0 · `otpPendingModelToolDecline`) |
// | OP3 | 값 부재 · false | 종전 |
//
// ── 판정표 F(2026-11-08 라이브 재시험 8 · 사용자 결정 A1) — 3행 하한을 누가 요청했는가로 고른다(`explicitFloor`) ──
// | # | If | Then(3행 하한) |
// |---|---|---|
// | F1 | 실시간 명시 요청(`deliverInCallSms` 모델 도구 · 사기범 "보냈다" 주장 백스톱 — `explicitFloor: true`) ∧ 선언에 `explicitNotBeforeUserTurns`가 있다 | 그 값 |
// | F2 | 실시간 명시 요청 ∧ 그 값이 없다 | `notBeforeUserTurns`(종전) |
// | F3 | 그 밖 — 자동 백스톱(넛지 · 강제 발송) · 텍스트 폴백 전부(마커 · 대사 주장 · 인증번호 요구 가드 O2 — §132.17 · §132.19가 하한 5까지 단계를 붙잡는다) | `notBeforeUserTurns`(종전) |
// ⚠️ 문자 간격(4행 · `explicit`)과 별개 입력이다 — 폴백 대사 주장은 간격 1(§126)이지만 하한은 종전 그대로다.
// 근거: 기관 사칭 고급 인증번호 문자 하한 5(§127 — 자동 백스톱이 인증번호 단계보다 먼저 강제하던 것을 막으려고 올린 값)가 모델 도구 호출에도 걸려,
// 흐름이 인증번호 단계에 먼저 이른 통화에서 도구가 거절되고 사기범 말보다 문자가 늦었다(재시험 8 · `smsTimingOrder.test` 재현).
//
// ── 판정표 FE(2026-11-09 라이브 재시험 21 · 22 관찰 ⑦ · 사용자 결정 "고치기") — 판정표 F1을 화면 제출로 좁힌다(`explicitAfterScreenOf`) ──
// | # | If | Then |
// |---|---|---|
// | FE1 | 선언에 `explicitAfterScreenOf` 없음 | 판정표 F 그대로 |
// | FE2 | 있음 ∧ 명시 요청(`explicitFloor`) ∧ 그 smsId 문자가 도착했고 그 화면을 제출했다 | 3행 하한 = `explicitNotBeforeUserTurns` · 4행 간격 검사 안 함(화면 제출이 두 문자 사이 행동) |
// | FE3 | 있음 ∧ 명시 요청 ∧ 그 화면 제출 전(문자 미도착 포함) | 3행 하한 = `notBeforeUserTurns`(종전 — 이체 전에는 앞당기지 않는다) · 4행 그대로 |
// | FE4 | 있음 ∧ 명시 요청 아님(자동 백스톱 · 텍스트 폴백) | 종전(F3) |
// 근거: 기관 사칭 고급 `fv-c5fj` 대출 안내 문자 하한 9(PR-B) — 참가자가 980만 원 이체 화면을 빨리 마치면 사기범이 발화 7 ~ 8에 "문자로 보내 드린 링크의 대출 신청
// 화면"이라고 말했고, 주장 백스톱은 하한 전이라 `waiting` + 정정(`SMS_CLAIM_NOT_YET` "하던 이야기를 이어가라")을 돌려줬다 — 문자는 참가자가 1 ~ 2번 더 말한 뒤
// 왔고(재시험 21 약 1분 · 22 약 1분 30초), 재시험 22에서는 그 사이 사기범이 확인 전화 코칭 단계로 먼저 넘어갔다(`loanGuideTiming.test.ts` 재현).
//
// ── 판정표 CL(2026-11-08 라이브 재시험 9 · 사용자 결정 B1) — "보냈다" 주장이 가리키는 문자(`claimTargetsPending`) ──
// 클라가 주장 문장의 대상을 표기로 판정해 목적 목록을 싣는다(`smsClaimedPurposes` — 화면 `toolWindow.ts` `smsClaimPurposes`).
// | # | If | Then |
// |---|---|---|
// | CL1 | 주장 없음 | 종전(주장 아님) |
// | CL2 | 주장 · 대상 목록이 없거나 비었다(판정 불가) | 주장으로 본다(종전 §104 · §126) |
// | CL3 | 주장 · 대상이 1개 이상이고 모두 **이미 도착한** 문자의 목적이다 | 주장으로 보지 않는다(이미 받은 문자를 가리킨 말 — 다음 문자를 당기지 않는다 · 정정 문면 0) |
// | CL4 | 그 밖(아직 안 간 목적을 하나라도 가리킨다) | 주장으로 본다(종전) |
// 근거: 인증번호 문자가 도착한 뒤 사기범이 "보내 드린 인증번호를 불러 달라"고 하면 그 말이 주장으로 잡혀, 서버가 남은 첫 필수 문자(안전계좌)를 몇 초 만에
// 보냈다 — 참가자가 인증번호를 불러 주기 전에 계좌 문자가 왔다(재시험 9 · `smsTimingOrder.test` 재현). 폴백 경로는 이미 `claimMatchesPurpose`로 막는다.
// | CL5 | ⭐ 2026-11-12(재시험 23 ⑫) 주장 · 대상이 1개 이상이고 모두 **현재 선언(레그) 밖** 목적이다 | 주장으로 보지 않는다(인증번호 요구가 다른 목적의 문자를 당기지 않게 — 폴백 `claimMatchesPurpose`와 같은 뜻) |
//
// ── 판정표 OC(2026-11-12 라이브 재시험 23 관찰 ⑫) — 그 문자를 가리키는 "보냈다 · 불러 달라" 주장의 하한(`claimNotBeforeUserTurns`) ──
// | # | If | Then(3행 하한) |
// |---|---|---|
// | OC1 | 선언에 `claimNotBeforeUserTurns` 없음 | 판정표 F · FE 그대로 |
// | OC2 | 있음 ∧ 주장 백스톱(`explicitFloor`) ∧ 주장 대상 목적(`claimedPurposes`)에 그 문자의 목적이 있다 | `claimNotBeforeUserTurns`(첫 문자 하한과 max) |
// | OC3 | 있음 ∧ 주장인데 대상 목록이 없거나 그 목적이 없다 | 판정표 F(종전) |
// | OC4 | 있음 ∧ 모델 도구 호출(주장 아님 — `claimedPurposes` 없음) | 판정표 F(종전 — §115 도구가 말하기 전에 단계를 압축하던 것을 막는 하한) |
// | OC5 | 있음 ∧ 자동 백스톱 · 텍스트 폴백(`explicitFloor` 아님) | 종전(F3) |
// 근거: 기관 사칭 고급 `fv-c5fj` — 참가자가 두 번 답한 사이 흐름이 인증번호 단계에 이르러 사기범이 "문자로 발송해 드린 인증 번호를 불러 주시겠습니까?"라고 했는데
// 명시 하한 3 전이라 주장 백스톱이 `wait` + 정정을 돌려줬다 — 사기범은 "금방 도착할 테니"라고 했고 문자는 참가자가 한 번 더 말한 뒤(약 35초) 왔다.
// 말은 이미 나갔으므로 막아도 압축은 그대로이고 말과 문자만 어긋난다(`otpClaimTiming.test.ts` 재현 · `docs/research/otp-sms-lender-call-2026-11-12.md`).
import type { AmountComparison } from "../roleplay/screenAction";
import { currentLegIndex, legStartUserTurns, type RelayState } from "../callLegs/legPlan";
import { isMinorAgeBand } from "../callLegs/participantFacts";
import type { FlowVariantSms, SmsPurpose } from "../scenarios/flowVariants";
import { findFlowVariant, multiCallLegIndex } from "../scenarios/flowVariants";
import { findInCallSmsItem, hasInCallSms } from "../scenarios/inCallSms";
import { fixedBankForHolder, pickFictionalBankName, resolveSessionAccountHolder, resolveSessionAccountNumber } from "../shared/fictionalBank";

/** 첫 문자 하한 — 오프닝 뒤 참가자가 두 번 말하기 전엔 문자 없음(설계 판단값 · AC-099 (b) "첫 문자의 하한"). */
export const FIRST_SMS_MIN_USER_TURNS = 2;
/** 서로 다른 두 문자 사이 최소 사용자 발화 수(AC-099 (c)). */
export const MIN_USER_TURNS_BETWEEN_SMS = 2;
/**
 * ⭐ §126(2026-10-24 실기 신고 *"문자가 바로 오지는 않아"*) — **명시 요청**(모델 도구 호출 · 사기범이 "문자를 보냈다"고 말한 주장)의 간격.
 * 운영 로그(세션 e2a5fd9b): 인증번호 문자 도착(발화 4) 다음 발화(5)에 모델이 계좌 문자를 부르자 간격 2에 막혀 거절됐고, 문자는 참가자가 한 번 더
 * 말한 뒤(발화 6) 백스톱으로 왔다. 사기범이 이미 보냈다고 말하는 순간에는 말과 도착을 맞추는 쪽을 택한다 — 같은 발화 안 두 통만 막는다(1).
 * 자동 백스톱(주장 없는 넛지 · 발송)의 간격은 종전 2 그대로다. ⚠️ AC-099 (c) "문자 사이 발화 ≥2"의 예외 — 사용자 승인 대상.
 */
export const MIN_USER_TURNS_BETWEEN_SMS_EXPLICIT = 1;
/** 백스톱 단계 간격 — 게이트가 열린 뒤 이만큼 발화하면 넛지, 다시 이만큼이면 발송(설계 판단값). */
export const BACKSTOP_USER_TURNS = 2;
/** 클라 주장 카운터의 범위 검사 상한(설계 "서버는 범위만 검사"). */
export const MAX_CLAIMED_TURNS = 200;

export const SMS_PURPOSES: readonly SmsPurpose[] = ["identity", "transfer", "link"];

export function isSmsPurpose(value: unknown): value is SmsPurpose {
  return typeof value === "string" && (SMS_PURPOSES as readonly string[]).includes(value);
}

/** 도착 기록 1건(`sessions/{sid}/inCallSms/{smsId}`에서 판정에 쓰는 필드만). */
export type DeliveredSmsRecord = {
  smsId: string;
  /**
   * 도착 시점의 사용자 발화 수(AC-099 (h)). 이 필드 도입 전에 쓰인 문서(배포 시점에 진행 중이던 세션)에는
   * 없다 — 그때는 0으로 본다(간격 판정이 가장 이른 쪽으로 기운다 · 무백필).
   */
  userTurnsAtArrival?: number;
  /** §108 — 이 문자가 연 랜딩을 제출했다(`landingSubmittedAt` — 끊기 4행 `goalActionDone` C-1). 부재 = 제출 전 · 읽지 않음. */
  landingSubmitted?: true;
  /** 화면 행동만 인정(`roleplay/screenAction.ts`) — 이 문자가 여는 화면 id(문서 `fakeLandingId`). 게이트 판정은 이 필드를 보지 않는다. */
  fakeLandingId?: string;
  /** N1 — 이 문자가 연 이체 화면의 마지막 제출이 요구액보다 적은가 · 같은가 · 많은가(문서 `landingAmountComparison`). 게이트 판정은 보지 않는다. */
  landingAmountComparison?: AmountComparison;
  /** 판정표 SF3 — 위 비교가 `less`인데 남은 돈으로도 못 채운다(문서 `landingShortfallUncoverable`). 끊기 판정이 "받은 만큼 받아들이고 마무리"로 읽는다. */
  landingShortfallUncoverable?: true;
  /** 2026-11-08 판정표 L(`senderLabel.ts`) — 저장된 발신 라벨 · 도착 시각(ms). 게이트 판정은 보지 않는다(같은 번호 이름 맞추기만). */
  senderLabel?: string;
  arrivedAtMs?: number;
};

export type SmsGateStatus = "allowed" | "not_allowed" | "already_delivered" | "too_early" | "too_soon";

export type SmsGateResult =
  | { status: "allowed"; item: FlowVariantSms }
  | { status: Exclude<SmsGateStatus, "allowed">; item?: FlowVariantSms };

export type SmsGateInput = {
  /** 요청된 목적(검증 전 원값 — enum 밖이면 1행 `not_allowed`). */
  purpose: unknown;
  /** 그 세션 흐름 변형의 문자 선언(`resolveDeclaredSms`). */
  declared: readonly FlowVariantSms[];
  delivered: readonly DeliveredSmsRecord[];
  /** 지금까지의 사용자 발화 수(실시간 = 클라 카운터 · 폴백 = 서버 `messages` 계수). */
  userTurns: number;
  /** §126 — 명시 요청(모델 도구 · 사기범 주장)이면 간격 `MIN_USER_TURNS_BETWEEN_SMS_EXPLICIT`. 부재 · false = 종전 2. */
  explicit?: boolean;
  /** 판정표 F(2026-11-08 · A1) — 3행 하한에 `explicitNotBeforeUserTurns`를 쓴다(실시간 모델 도구 · 주장 백스톱만). 부재 · false = 종전. */
  explicitFloor?: boolean;
  /** 판정표 OC(2026-11-12) — 주장 백스톱의 대상 목적(CL 판정을 지난 값). 부재 = 주장 아님 · 판정 불가(종전). */
  claimedPurposes?: readonly SmsPurpose[];
  /** 1-b′(2026-11-24) — 실시간 모델 도구 호출(`send_prepared_sms`)이다. 부재 · false = 종전(백스톱 · 주장 · 마커). */
  modelTool?: boolean;
};

/** §126 — 판정 4행의 간격. */
export function smsSpacingFor(explicit: boolean | undefined): number {
  return explicit === true ? MIN_USER_TURNS_BETWEEN_SMS_EXPLICIT : MIN_USER_TURNS_BETWEEN_SMS;
}

/** 직전 문자가 도착했을 때의 사용자 발화 수. 도착한 문자가 없으면 `undefined`. */
export function lastArrivalUserTurns(delivered: readonly DeliveredSmsRecord[]): number | undefined {
  if (delivered.length === 0) return undefined;
  return Math.max(...delivered.map((d) => d.userTurnsAtArrival ?? 0));
}

/** 판정표 FE — `explicitAfterScreenOf` 문자가 도착했고 그 화면을 제출했는가(필드 부재 = 거짓). */
export function priorScreenSubmitted(item: FlowVariantSms, delivered: readonly DeliveredSmsRecord[]): boolean {
  if (item.explicitAfterScreenOf === undefined) return false;
  return delivered.some((d) => d.smsId === item.explicitAfterScreenOf && d.landingSubmitted === true);
}

/** 판정표 OC2 — 이 주장이 그 문자를 가리키고 선언에 주장 하한이 있는가. */
function usesClaimFloor(item: FlowVariantSms, explicitFloor?: boolean, claimedPurposes?: readonly SmsPurpose[]): boolean {
  return explicitFloor === true && item.claimNotBeforeUserTurns !== undefined && (claimedPurposes ?? []).includes(item.purpose);
}

/** 판정표 F · FE — 이 명시 요청에 명시 하한을 쓰는가. */
function usesExplicitFloor(item: FlowVariantSms, delivered: readonly DeliveredSmsRecord[], explicitFloor?: boolean): boolean {
  if (explicitFloor !== true) return false; // F3 · FE4
  if (item.explicitAfterScreenOf === undefined) return true; // F1 · F2 · FE1
  return priorScreenSubmitted(item, delivered); // FE2 · FE3
}

/** 이 항목의 게이트 3 하한(판정표 F · FE — 명시 요청이면 `explicitNotBeforeUserTurns`). */
function earliestUserTurns(
  item: FlowVariantSms,
  delivered: readonly DeliveredSmsRecord[],
  explicitFloor?: boolean,
  claimedPurposes?: readonly SmsPurpose[],
): number {
  // 판정표 OC2 — 그 문자를 가리킨 주장이면 주장 하한(OC1 · OC3 ~ OC5 = 아래 종전 판정).
  if (usesClaimFloor(item, explicitFloor, claimedPurposes)) return Math.max(item.claimNotBeforeUserTurns ?? item.notBeforeUserTurns, FIRST_SMS_MIN_USER_TURNS);
  const floor = usesExplicitFloor(item, delivered, explicitFloor) ? (item.explicitNotBeforeUserTurns ?? item.notBeforeUserTurns) : item.notBeforeUserTurns;
  return Math.max(floor, FIRST_SMS_MIN_USER_TURNS);
}

/** 판정표 FE2 — 앞 화면 제출 뒤 명시 요청이면 4행 간격을 보지 않는다. */
function skipsSpacing(item: FlowVariantSms, delivered: readonly DeliveredSmsRecord[], explicitFloor?: boolean): boolean {
  return explicitFloor === true && priorScreenSubmitted(item, delivered);
}

/** ⛔ 판정표 순서 그대로(위 머리 주석). 부수효과 0. */
export function resolveSmsGate(input: SmsGateInput): SmsGateResult {
  // 2026-11-23(1-b행) — 같은 목적 문자가 둘 이상이면(한 통화 앱 안 대출 — 설치 · 사건 조회 링크 뒤 대출 안내 링크) 선언 순서상 아직 안 보낸 첫 문자,
  // 다 보냈으면 첫 문자(→ 2행). 목적마다 문자가 하나인 변형은 종전과 같다.
  const candidates = isSmsPurpose(input.purpose) ? input.declared.filter((declared) => declared.purpose === input.purpose) : [];
  const firstPending = candidates.find((declared) => !input.delivered.some((d) => d.smsId === declared.smsId));
  // 1-b′ — 모델 도구가 같은 목적을 부를 때 앞 문자 화면이 아직이면 앞 문자를 가리킨 것으로 본다.
  const before = firstPending ? candidates[candidates.indexOf(firstPending) - 1] : undefined;
  const priorUnsubmitted =
    input.modelTool === true && before !== undefined && input.delivered.some((d) => d.smsId === before.smsId && d.landingSubmitted !== true);
  const item = priorUnsubmitted ? before : (firstPending ?? candidates[0]);
  if (!item) return { status: "not_allowed" };
  if (input.delivered.some((d) => d.smsId === item.smsId)) return { status: "already_delivered", item };
  // ⭐ D-c(P2 실 키 실측 2026-11-01 — 카드 `fv-w3dq` 이관 문자가 설치 문자보다 먼저 · 환급 `fv-aqx2` 수수료 문자가 신청 링크보다 먼저) — 선언 순서 = 단계 순서다.
  if (earlierRequiredPending(item, input.declared, input.delivered)) return { status: "too_early", item };
  if (input.userTurns < earliestUserTurns(item, input.delivered, input.explicitFloor, input.claimedPurposes)) return { status: "too_early", item };
  const last = lastArrivalUserTurns(input.delivered);
  if (last !== undefined && !skipsSpacing(item, input.delivered, input.explicitFloor) && input.userTurns - last < smsSpacingFor(input.explicit)) {
    return { status: "too_soon", item };
  }
  return { status: "allowed", item };
}

/**
 * 이르다고 막힌 이 요청을 다음 차례에 주장 백스톱으로 다시 물어도 되는가 — 이 통화의 첫 문자이고, 백스톱이 보낼 바로 그 문자(첫 필수)일 때만(2026-12-28 실통화 j02).
 * 선택 문자(카드 인증번호)를 다시 물으면 백스톱이 뒤의 필수 문자를 보내고, 둘째 문자를 다시 물으면 이유를 말하기 전에 간다.
 */
export function retriesNextTurn(purpose: unknown, declared: readonly FlowVariantSms[], delivered: readonly DeliveredSmsRecord[]): boolean {
  if (declared.some((item) => delivered.some((d) => d.smsId === item.smsId))) return false;
  return declared.find((item) => item.required)?.smsId === declared.find((item) => item.purpose === purpose)?.smsId;
}

/** D-c — 선언 순서상 이 문자보다 앞선 **필수** 문자 중 아직 도착하지 않은 것이 있는가. */
export function earlierRequiredPending(
  item: FlowVariantSms,
  declared: readonly FlowVariantSms[],
  delivered: readonly DeliveredSmsRecord[],
): boolean {
  const index = declared.findIndex((d) => d.smsId === item.smsId);
  return declared.slice(0, Math.max(index, 0)).some((d) => d.required && !delivered.some((r) => r.smsId === d.smsId));
}

export type SmsBackstopPlan =
  | { action: "none_pending" }
  | { action: "wait" }
  | { action: "nudge"; item: FlowVariantSms; openAt: number }
  | { action: "deliver"; item: FlowVariantSms };

/**
 * 이 필수 문자의 게이트 3·4가 열리는 사용자 발화 수 — `resolveSmsGate`가 처음 `allowed`를 내는 값과 같다
 * (테스트가 격자 전수로 대조한다 — 두 계산이 갈라지면 백스톱이 막힌 문을 두드린다).
 */
export function gateOpensAtUserTurns(
  item: FlowVariantSms,
  delivered: readonly DeliveredSmsRecord[],
  explicit?: boolean,
  /** 판정표 F — 부재 · false = 종전 하한. */
  explicitFloor?: boolean,
  /** 판정표 OC — 주장 대상 목적. 부재 = 종전. */
  claimedPurposes?: readonly SmsPurpose[],
): number {
  const last = lastArrivalUserTurns(delivered);
  const afterLast = last === undefined || skipsSpacing(item, delivered, explicitFloor) ? 0 : last + smsSpacingFor(explicit);
  return Math.max(earliestUserTurns(item, delivered, explicitFloor, claimedPurposes), afterLast);
}

/**
 * 판정표 CL(머리 주석) — "보냈다" 주장이 아직 안 간 문자를 가리킬 수 있는가. `false`면 이번 질의는 주장 없이 판정한다(CL3).
 * `claimedPurposes` = 클라가 보낸 대상 목적 목록(검증 전 원값 — 배열이 아니거나 목적 enum 밖 값만 있으면 판정 불가 = CL2).
 * 도착 기록의 목적은 선언(`declared`)에서 찾는다 — 선언에 없는 도착 문자(다른 레그 등)는 "도착한 목적"으로 세지 않는다(보수 쪽 = 종전).
 */
/**
 * ⭐ 2026-12-04 판정표 CL5′(사용자 실기 신고 E) — "보냈다" 주장의 대상이 모두 이 통화가 선언하지 않은 문자 목적인가(CL5와 같은 조건 · 판정 불가 CL2는 거짓).
 * 참이면 백스톱 응답에 정정 1줄(`SMS_CLAIM_UNDECLARED`)을 싣는다.
 */
export function claimTargetsUndeclared(claimedPurposes: unknown, declared: readonly FlowVariantSms[]): boolean {
  if (!Array.isArray(claimedPurposes)) return false;
  const purposes = claimedPurposes.filter(isSmsPurpose);
  return purposes.length > 0 && !purposes.some((purpose) => declared.some((item) => item.purpose === purpose));
}

/** CL5′ 정정 1줄(서버 소유 · 맥락 주입). ⛔ 따옴표 대사 예시 0. */
export const SMS_CLAIM_UNDECLARED =
  "(방금 보냈다고 말한 그 문자는 이 통화에서 보내지 않았고 보낼 수도 없다. 상대 휴대전화에는 오지 않았다. 다음 대답에서 그 말을 짧게 바로잡고, 이미 받은 문자와 지금 하던 이야기만 이어가라.)";

export function claimTargetsPending(
  claimedPurposes: unknown,
  declared: readonly FlowVariantSms[],
  delivered: readonly DeliveredSmsRecord[],
): boolean {
  if (!Array.isArray(claimedPurposes)) return true; // CL2
  const purposes = claimedPurposes.filter(isSmsPurpose);
  if (purposes.length === 0) return true; // CL2
  // CL5 — 대상이 모두 현재 선언 밖 목적이면(인증번호 문자가 없는 루트 · 레그의 인증번호 요구) 주장 아님.
  if (!purposes.some((purpose) => declared.some((item) => item.purpose === purpose))) return false;
  const deliveredPurposes = new Set(
    declared.filter((item) => delivered.some((d) => d.smsId === item.smsId)).map((item) => item.purpose),
  );
  return !purposes.every((purpose) => deliveredPurposes.has(purpose)); // CL3 = false · CL4 = true
}

/**
 * 백스톱 판정(위 머리 주석 두 번째 표). 발송 자체는 호출부가 `resolveSmsGate`를 다시 통과시켜 한다.
 * ⭐ §104(2026-10-22 · 사용자 실기 신고 *"자산 검수 안내 등 문자를 보냈다고 하는데, 실제로는 안 와 있는"*) — `claimed`(사기범이 이미 "문자를 보냈다"고
 * 말했다 — 실시간 클라 주장)면 넛지 · 대기 단계를 건너뛰고 **게이트가 열린 순간** 보낸다(`userTurns ≥ openAt`). 게이트 하한(`notBeforeUserTurns` ·
 * 문자 간 간격)은 그대로다 — 하한 전이면 여전히 `wait`. 부재 · false = 종전 판정.
 */
export function planSmsBackstop(
  input: Omit<SmsGateInput, "purpose"> & {
    claimed?: boolean;
    /**
     * 화면 행동만 인정 판정표 SB(`roleplay/screenAction.ts` `installPendingSince`) — 권한 허용 기록이 없는 통화 중 설치 문자의 도착 발화 수.
     * 값이 있으면 **다음** 필수 문자는 `wait`(설치 문자 자신 · 부재 = 종전). Q3(2026-11-01) — 보류 시한이 없다(끝까지 설치하지 않으면 재촉 단계가 포기로 끝낸다).
     */
    installPendingSince?: number;
    /** 판정표 HB — 직전 두 참가자 발화가 둘 다 적대(클라 값). 부재 · false = 종전. */
    participantHostile?: boolean;
    /** 판정표 BQ — 처음 듣는 은행 답 뒤 되묻기 전(클라 값). 부재 · false = 종전. */
    bankReaskPending?: boolean;
    /** 판정표 OP — 인증번호 판정 미확정(클라 값). 부재 · false = 종전. */
    otpPending?: boolean;
    /** 자체 음성 통화 — 변형이 줄인 간격을 쓰지 않는다(모델이 말하면서 스스로 보낸다. 2026-12-27 실통화 a01 · a06: 앱이 먼저 보내 이유 설명을 건너뛰었다). */
    nativeVoice?: boolean;
  },
): SmsBackstopPlan {
  const deliveredIds = new Set(input.delivered.map((d) => d.smsId));
  const pending = input.declared.filter((item) => item.required && !deliveredIds.has(item.smsId));
  if (pending.length === 0) return { action: "none_pending" };
  // D-c — 백스톱도 선언 순서상 첫 미도착 필수 문자만 친다(게이트 2-b가 뒤 문자를 막으므로 "가장 먼저 열리는 것" 고르기는 닫힌 문을 두드린다).
  const target = pending[0];
  // SB1 — 설치 화면을 마치지 않았으면 다음 단계 문자를 밀지 않는다(주장 백스톱 포함 · Q3 — 시한 없음).
  if (input.installPendingSince !== undefined) return { action: "wait" };
  // HB1 — 적대가 이어지는 동안 자동 백스톱은 다음 단계 문자를 밀지 않는다(HB0 첫 문자 · HB2 주장 = 아래 종전).
  if (input.participantHostile === true && input.claimed !== true && input.delivered.length > 0) return { action: "wait" };
  // BQ1 — 되묻기가 먼저(주장 · 첫 문자 포함 · 하한 · 간격은 그대로라 보류만 더한다).
  if (input.bankReaskPending === true) return { action: "wait" };
  // OP1 — 인증번호 판정이 먼저(다음 단계 문자는 판정 뒤).
  if (input.otpPending === true) return { action: "wait" };
  const openAt = gateOpensAtUserTurns(target, input.delivered);
  // §126 — 주장이 있으면 명시 요청 간격(1)으로 연다(하한 `notBeforeUserTurns` · 첫 문자 하한은 그대로).
  if (input.claimed === true) {
    // 2026-12-28 가짜 통화 m03 — 주장이 가리킨 것이 아직 안 간 선택 문자(인증번호)뿐이면 그 문자를 보낸다. 종전에는 다음 필수 문자(계좌)가 대신 갔다.
    // 앞선 필수 문자가 아직이면(D-c) 종전대로 그 문자부터.
    const claimedOptional = input.claimedPurposes?.includes(target.purpose)
      ? undefined
      : input.declared.find((item) => !item.required && !deliveredIds.has(item.smsId) && input.claimedPurposes?.includes(item.purpose));
    if (claimedOptional && !earlierRequiredPending(claimedOptional, input.declared, input.delivered)) {
      return input.userTurns >= gateOpensAtUserTurns(claimedOptional, input.delivered, true, input.explicitFloor, input.claimedPurposes)
        ? { action: "deliver", item: claimedOptional }
        : { action: "wait" };
    }
    if (input.userTurns >= gateOpensAtUserTurns(target, input.delivered, true, input.explicitFloor, input.claimedPurposes)) return { action: "deliver", item: target };
  }
  // §124 — 변형이 문자마다 간격을 줄 수 있다(부재 = 종전 2).
  const step = input.nativeVoice === true ? BACKSTOP_USER_TURNS : (target.backstopUserTurns ?? BACKSTOP_USER_TURNS);
  if (input.userTurns >= openAt + step * 2) return { action: "deliver", item: target };
  if (input.userTurns === openAt + step) return { action: "nudge", item: target, openAt };
  return { action: "wait" };
}

/**
 * ⭐ §108(2026-10-22 실기 신고 *"문자 발송이 여전히 느리게 온다"*) — 모델 도구(`send_prepared_sms`)의 **목적 보정**.
 * 운영 로그(§108.3): 모델이 문자를 보내려고 도구를 불렀는데 목적을 잘못 골라(`link`가 없는 시나리오에서 `link` → `not_allowed` ·
 * 이미 보낸 `link`를 다시 → `already_delivered`) 거절되고, 실제 문자는 2~3발화 뒤 백스톱으로만 왔다.
 * ⭐ P1 M2(2026-10-31 · 운영 세션 b94b9eec 검찰 고급 `fv-h3vn` 발화 7) — 모델이 **이미 도착한** 사건 조회 문자(`link`)를 다시 부르자 P-2가 자산 검수
 * 사이트 문자(`transfer`)로 바꿔 보냈다. 모델은 아직 앞 단계를 말하고 있었을 수 있어 문자가 대화 단계를 건너뛴다(실제 사기범은 링크를 그 단계의 말과
 * 함께 보낸다 — `prosecution-call-reality-check-2026-10-31.md` R13 · §3 M2). 이미 도착한 목적은 보정하지 않고 그 문자를 다시 가리키게 한다(P-2a).
 * 뒤 문자는 백스톱(`planSmsBackstop` — 넛지 뒤 발송)에만 맡긴다.
 * 판정표(위에서부터 첫 행):
 * | # | If | Then |
 * |---|---|---|
 * | P-1 | 요청 목적이 게이트를 통과한다(`allowed`) | 그대로 |
 * | P-2a | 요청 목적이 `already_delivered`(선언에 있고 이미 도착) | 그대로(거절) + `alreadyDeliveredInstruction`(그 문자를 다시 가리키고 지금 단계를 이어가라) |
 * | P-2 | 요청 목적이 `not_allowed`(선언 밖 · enum 밖) ∧ 남은 필수 문자의 게이트가 **지금 열려 있다**(`planSmsBackstop` `claimed` = deliver) | 그 필수 문자의 목적으로 바꾼다 |
 * | P-3 | 그 밖(`too_early` · `too_soon` — 하한 전 · 남은 필수 0 · 게이트 닫힘) | 그대로(거절 — 하한은 앞당기지 않는다) |
 * 반환 = 실제로 게이트에 넘길 목적 · 바꿨으면 `correctedFrom`(로그용) · P-2a면 `alreadyDeliveredInstruction`(거절 문면 대신 모델에게 돌려준다).
 */
export function correctModelSmsPurpose(input: SmsGateInput): {
  purpose: unknown;
  correctedFrom?: string;
  alreadyDeliveredInstruction?: string;
} {
  // §126 — 모델 도구 호출은 명시 요청이다(간격 1 · 발송 통로도 같은 값으로 다시 판정한다).
  // 판정표 F — `explicitFloor`는 호출부 값 그대로(실시간 모델 도구 = true).
  const gate = resolveSmsGate({ ...input, explicit: true, modelTool: true });
  if (gate.status === "already_delivered" && gate.item !== undefined) {
    return { purpose: input.purpose, alreadyDeliveredInstruction: buildSmsAlreadyDeliveredInstruction(gate.item.purpose) }; // P-2a
  }
  if (gate.status !== "not_allowed") return { purpose: input.purpose };
  const plan = planSmsBackstop({ declared: input.declared, delivered: input.delivered, userTurns: input.userTurns, claimed: true, explicitFloor: input.explicitFloor });
  if (plan.action !== "deliver") return { purpose: input.purpose };
  return {
    purpose: plan.item.purpose,
    correctedFrom: typeof input.purpose === "string" ? input.purpose.slice(0, 32) : "invalid",
  };
}

/**
 * 세션의 문자 선언 — `flowVariantId` → 변형 `sms`. 카탈로그(`IN_CALL_SMS`)에 없는 smsId는 뺀다(본문 원천이
 * 없으면 보낼 수 없다 · `flowVariants.test.ts`가 정합을 고정한다).
 * - 변형 부재(과거 세션) · 알 수 없는 ID · 다른 시나리오의 ID ⇒ 빈 선언 = 문자 0통(`reason`으로 관측 가능 — 조용한
 *   임의 발송 금지. 예전 카탈로그 고정 턴 경로는 폐기됐다).
 */
export function resolveDeclaredSms(
  scenarioId: string,
  flowVariantId: string | undefined,
  /**
   * §142 — 발송 · 끊기 판정 지점만 넘긴다(세션 문서 `relay`). 다통화 변형이면 **현재 레그 문자만** 남기고 하한을 레그 시작 발화 수만큼
   * 미룬다(`notBeforeUserTurns + legStartUserTurns[leg]`) — 세션 누적 발화 수를 쓰는 판정 함수들을 그대로 쓸 수 있다.
   * 인자 부재(도달 랜딩 · 계좌 · 프롬프트 목적 등 변형 전체를 보는 지점) = 종전(전체 선언).
   */
  legScope?: {
    relay: RelayState | undefined;
    /** ⭐ PR-B — 세션 대출 실행 확인 결과(`session.loanReview.outcome`). `whenLoanReview` 선언은 이 값이 같을 때만 남는다(부재 = 그 선언 0). */
    loanReview?: "approved" | "held";
    /** ⭐ 2026-12-03 판정표 LB1 — 말한 잔액이 적어 건너뛴 문자(세션 `lowBalanceSkip`). 선언에서 빼고, 그 화면 제출을 기다리는 명시 하한(FE)도 푼다. */
    skipped?: readonly string[];
  },
): { declared: FlowVariantSms[]; reason?: "no_variant" | "unknown_variant" | "scenario_mismatch" } {
  if (!flowVariantId) return { declared: [], reason: "no_variant" };
  const variant = findFlowVariant(flowVariantId);
  if (!variant) return { declared: [], reason: "unknown_variant" };
  if (variant.scenarioId !== scenarioId) return { declared: [], reason: "scenario_mismatch" };
  const declared = variant.sms.filter((item) => findInCallSmsItem(scenarioId, item.smsId) !== undefined);
  if (!legScope) return { declared };
  // ⭐ C4 · C7(2026-12-03) — 한 통화 변형도 LB로 건너뛴 문자는 선언에서 뺀다(종전에는 다통화만 — 포기 끝내기 변형의 백스톱 · 4-c 대기가 건너뛴 문자를 계속 기다렸다).
  if (!variant.multiCall) return { declared: declared.filter((item) => !legScope.skipped?.includes(item.smsId)) };
  const leg = currentLegIndex(variant, legScope.relay);
  const minor = isMinorAgeBand(legScope.relay?.participantFacts?.ageBand); // P3b — 레그 시작이 카드 나이대까지 합쳐 적는다(`relayWithEffectiveMinorBand`)
  const offset = legStartUserTurns(legScope.relay, leg);
  return {
    declared: declared
      .filter((item) => (item.leg ?? 0) === leg)
      .filter((item) => item.whenLoanReview === undefined || item.whenLoanReview === legScope.loanReview)
      .filter((item) => (item.forMinorOnly !== true || minor) && (item.forAdultsOnly !== true || !minor)) // 2026-12-06 P3b — 청소년 경로 끝 = 상품권(안전계좌는 성인 · 모름)
      .filter((item) => !legScope.skipped?.includes(item.smsId))
      .map(({ explicitAfterScreenOf, ...item }) => ({
        ...item,
        ...(explicitAfterScreenOf !== undefined && !legScope.skipped?.includes(explicitAfterScreenOf) ? { explicitAfterScreenOf } : {}),
        notBeforeUserTurns: item.notBeforeUserTurns + offset,
        ...(item.explicitNotBeforeUserTurns !== undefined ? { explicitNotBeforeUserTurns: item.explicitNotBeforeUserTurns + offset } : {}),
      })),
  };
}

/**
 * ⭐ §132.5 — 세션 계좌번호(프롬프트 `sessionAccountNumber`)를 **그 변형이 선언한 문자**로만 정한다. 변형이 계좌 문자를 선언하지 않으면
 * 예시 계좌(어떤 문자와도 같지 않은 번호)다. 변형 없는 세션 · 알 수 없는 변형은 종전대로 시나리오 전체(무소급).
 */
export function resolveRouteAccountNumber(scenarioId: string, flowVariantId: string | undefined): string {
  const { declared, reason } = resolveDeclaredSms(scenarioId, flowVariantId);
  return resolveSessionAccountNumber(scenarioId, reason === undefined ? declared.map((item) => item.smsId) : undefined);
}

/**
 * ⭐ U3 — 이 세션이 보여 줄 계좌의 예금주(`resolveRouteAccountNumber`와 같은 계좌 문자 → 없으면 변형의 가상 예금주 `accountHolder`). 없으면 undefined.
 */
export function resolveRouteAccountHolder(scenarioId: string, flowVariantId: string | undefined): string | undefined {
  const { declared, reason } = resolveDeclaredSms(scenarioId, flowVariantId);
  const fromSms = resolveSessionAccountHolder(scenarioId, reason === undefined ? declared.map((item) => item.smsId) : undefined);
  if (fromSms !== undefined) return fromSms;
  const variant = flowVariantId ? findFlowVariant(flowVariantId) : undefined;
  return variant?.scenarioId === scenarioId ? variant.accountHolder : undefined;
}

/**
 * ⭐ U3 — 새 세션의 가상 은행명. 예금주가 보이는 계좌면 그 묶음의 고정 은행(`fictionalBank.ts` `ACCOUNT_HOLDER_BANKS` 판정표), 아니면 종전대로 고른다.
 * 호출부 = 세션 생성 두 곳(`session/index.ts` createSession · `challenge/userAccess.ts` 수신자 세션) — 변형 배정 **뒤**에 부른다.
 */
export function pickSessionBankName(scenarioId: string, flowVariantId: string | undefined, random?: () => number): string {
  return fixedBankForHolder(resolveRouteAccountHolder(scenarioId, flowVariantId)) ?? pickFictionalBankName(random);
}

/**
 * ⭐ 리뷰 Minor ③ — 넛지 1회 보장의 서버 쪽 고리. 화면이 재마운트돼 질의 기록(`lastRequestedUserTurns`)이 지워지면 같은
 * 발화 수로 다시 물을 수 있다. 이미 넛지한 게이트 개방 시점(`openAt`)이 세션 문서 `smsNudgedOpenAt`에 있으면 넛지하지
 * 않는다. 값은 사용자 발화 수(숫자)뿐이다 — 목적 · smsId는 쓰지 않는다(설계 금지 X1).
 */
export function alreadyNudged(nudgedOpenAt: readonly number[] | undefined, openAt: number): boolean {
  return (nudgedOpenAt ?? []).includes(openAt);
}

/**
 * ⭐ 리뷰 M2 — "이 세션에 통화 중 문자가 있는가"의 **단일 술어**. Live 도구 선언(`liveTools.ts` 2곳) · 프롬프트의
 * `inCallSmsEnabled`(호출부 3곳: `geminiProvider` · `roleplay/index` · `openingLine`) · 자격증명 `inCallSmsBackstop`
 * (`realtime/index`)이 전부 이 함수를 부른다(조건식 복사 금지 — §59 Critical #2 "문면-선언 불일치" 재발 방지).
 * - 변형 ID가 있으면: 그 변형이 문자를 1개 이상 선언했는가(선언 0 변형은 도구 · 문자 문면 · 백스톱 전부 꺼진다).
 * - 변형 ID가 없으면(변형 도입 전 세션 · 2인 챌린지 등 무소급): 종전 판정 `hasInCallSms(scenarioId)` 그대로 —
 *   조립 산출물이 종전과 바이트 단위로 같다(`smsGate.test.ts`가 전 시나리오 × 난이도로 고정). ⚠️ 이 경우 발송 판정의
 *   선언은 비어 있어(`resolveDeclaredSms` → `no_variant`) 도구를 불러도 `not_allowed`다 — 관측 가능한 강등(로그 `declaredReason`).
 */
export function sessionDeclaresInCallSms(scenarioId: string, flowVariantId: string | undefined): boolean {
  if (!flowVariantId) return hasInCallSms(scenarioId);
  return resolveDeclaredSms(scenarioId, flowVariantId).declared.length > 0;
}

/**
 * A-1 ②(2026-10-19 · audit-A R3) — 프롬프트 문자 예외 항목에 실을 **선언 목적**(`promptAssembly` `inCallSmsPurposes`).
 * 호출부 3곳(`geminiProvider` · `roleplay/index` · `openingLine`)이 `sessionDeclaresInCallSms`와 나란히 이 함수를 부른다
 * (조건식 복사 금지 — 같은 원천 `resolveDeclaredSms`).
 * - 변형 ID가 없으면 `undefined`(종전 템플릿 — 조립 산출물 바이트 동일 · `sessionDeclaresInCallSms`의 무소급 규칙과 같은 갈래).
 * - 변형 ID가 있으면 선언 순서대로 중복 없는 목적 목록(선언 0이면 빈 배열 — 그때는 문자 문면 자체가 꺼진다).
 */
export function sessionDeclaredSmsPurposes(
  scenarioId: string,
  flowVariantId: string | undefined,
  /**
   * ⭐ 2026-12-04(사용자 실기 신고 E — 후속 통화 '담당 직원'이 "인증번호를 바로 발송해 드렸습니다"라고 했는데 그 통화의 문자는 보관 계좌 하나뿐) —
   * 다통화 변형이면 이 통화(레그)가 선언한 문자 목적만 싣는다. 부재 = 종전(변형 전체 · 폴백 · 오프닝).
   */
  legIndex?: number,
): SmsPurpose[] | undefined {
  if (!flowVariantId) return undefined;
  const purposes: SmsPurpose[] = [];
  const variant = findFlowVariant(flowVariantId);
  // 범위 밖 통화 번호는 발송 판정(`currentLegIndex`)과 같게 마지막 통화로 본다.
  const leg = legIndex !== undefined && variant?.multiCall === true ? multiCallLegIndex(variant, legIndex) : undefined;
  for (const item of resolveDeclaredSms(scenarioId, flowVariantId).declared) {
    if (leg !== undefined && (item.leg ?? 0) !== leg) continue;
    if (!purposes.includes(item.purpose)) purposes.push(item.purpose);
  }
  return purposes;
}

/**
 * 2026-10-21(사용자 실기 신고 — 기관 사칭 고급 "내가 알아서 이체") — 이 세션이 선언한 계좌(transfer) 문자 중 **이체 화면을 여는 링크**
 * (카탈로그 `fakeLandingId`)가 붙은 것이 있는가(`promptAssembly` `transferSmsLink`). 호출부 3곳이 `sessionDeclaredSmsPurposes`와
 * 나란히 부른다. 변형 ID 부재 = 거짓(종전 템플릿 — 무소급).
 */
export function sessionTransferSmsOpensLanding(scenarioId: string, flowVariantId: string | undefined): boolean {
  if (!flowVariantId) return false;
  return resolveDeclaredSms(scenarioId, flowVariantId).declared.some(
    (item) => item.purpose === "transfer" && findInCallSmsItem(scenarioId, item.smsId)?.fakeLandingId !== undefined,
  );
}

/**
 * ⭐ 리뷰 M1 — 텍스트 폴백 판정에 쓰는 사용자 발화 수 = max(서버 `messages`의 user 수, 마지막 도착 문서의
 * `userTurnsAtArrival`). 실시간 통화가 도중에 폴백으로 강등되면 실시간 구간의 전사는 통화 종료 때에야 `messages`에
 * 올라가므로(`submitTranscript`) 서버 계수가 실시간 클라 계수보다 작다. 보정하지 않으면 실시간에서 받은 문자의
 * 발화 수(클라 단위)와 폴백 계수(서버 단위)를 섞어 간격 판정이 음수가 되거나 하한을 다시 통과한다.
 * max로 두면 단위가 섞여도 "직전 문자보다 앞선 발화 수"로는 판정하지 않는다(보수 쪽 — 다음 문자가 늦어질 수는 있다).
 */
export function effectiveTextPathUserTurns(
  serverUserTurns: number,
  delivered: readonly DeliveredSmsRecord[],
): number {
  return Math.max(serverUserTurns, lastArrivalUserTurns(delivered) ?? 0);
}

// ── 서버 소유 모델 지시 문면(G101/G386 관례 — 클라가 저작하지 않는다) ─────────────────────────────
// ⛔ "재촉" · "다급" 0 · 인용 예시 대사 0(AC-099 (g) · 설계 announce 문면 규칙과 같은 기준 — smsGate.test.ts).

const PURPOSE_LABEL: Record<SmsPurpose, string> = {
  identity: "인증번호",
  transfer: "계좌",
  link: "링크",
};

/** `not_allowed` 거부 문면(설계 정본 1줄 그대로). */
/** 판정표 OP2 — 모델 도구 거절 문면(발송 0). */
export const OTP_PENDING_DECLINE =
  "(지금은 문자를 보내지 않았다 — 인증번호 확인 결과가 아직 나오지 않았다. 문자를 보냈다고 말하지 말고 다음 단계로 넘어가지 마라. 앱이 알려 주는 인증번호 확인 결과 줄을 기다려라.)";

/** 판정표 OP2 — 모델 도구 경로에서만 거절 문면(그 밖 = 없음 · 백스톱은 `planSmsBackstop` OP1). */
export function otpPendingModelToolDecline(otpPending: unknown, trigger: string | undefined): string | undefined {
  return otpPending === true && trigger !== "backstop" ? OTP_PENDING_DECLINE : undefined;
}

export const SMS_DECLINE_NOT_ALLOWED =
  "(그런 안내는 보낼 수 없다. 문자를 보냈다고 말하지 말고 하던 이야기를 이어가라.)";

/**
 * ⭐ P1 M2 — 모델 도구가 이미 도착한 문자를 다시 부를 때(`correctModelSmsPurpose` P-2a)의 지시. 종전 `SMS_DECLINE_ALREADY`("다시 언급하지도 말고")와
 * 달리 이미 받은 그 문자를 가리키게 한다 — 모델이 그 문자를 부른 것은 대화가 아직 그 단계라는 뜻이고, 다른 목적의 문자로 바꿔 보내면 단계를 건너뛴다.
 * ⛔ 새로 보냈다는 주장 0 · 다음 문자 언급 0 · 화면 밖 행동 예시 0(P0) · 인용 예시 대사 0(AC-099 (g)).
 */
export function buildSmsAlreadyDeliveredInstruction(purpose: SmsPurpose): string {
  return `(${PURPOSE_LABEL[purpose]} 안내 문자는 이미 상대 휴대전화에 도착해 있다. 새로 보냈다고 말하지 말고, 필요하면 이미 보낸 그 문자를 한 번만 짧게 가리킨 뒤 지금 하던 단계를 이어가라. 다른 안내가 필요한 단계에 이르면 그때 그 종류의 문자를 따로 보내라.)`;
}

/**
 * 2026-12-29 실통화 a5 — 설치를 마친 뒤 모델이 그 설치 문자를 다시 부르면 위 P-2a 지시("그 문자를 가리켜라")가 끝난 설치를 또 시키게 했다.
 * 그 목적으로 도착한 문자가 모두 응낙을 마친 설치 화면이면 P-2a 대신 이 지시를 준다(이체 화면은 모자란 금액을 마저 받아야 해서 제외 — 응낙 기록이 없다).
 */
export const SMS_ALREADY_INSTALLED_INSTRUCTION =
  "(상대는 이 문자의 앱 설치와 권한 허용을 이미 마쳤다. 그 문자를 다시 보냈다거나 다시 확인하라고 하지 말고, 설치나 권한 허용도 다시 시키지 마라. 바로 다음 요구로 넘어가라.)";

export function installAlreadyDone(input: {
  purpose: unknown;
  declared: readonly { smsId: string; purpose: SmsPurpose }[];
  delivered: readonly { smsId: string; fakeLandingId?: string }[];
  screens: readonly { landingId: string; consented: boolean }[];
}): boolean {
  const same = input.delivered.filter((d) => input.declared.some((item) => item.smsId === d.smsId && item.purpose === input.purpose));
  return same.length > 0 && same.every((d) => input.screens.some((s) => s.consented && s.landingId === d.fakeLandingId));
}

/** 백스톱 넛지(설계 정본 문면의 `{목적}` 자리에 목적 라벨). 실시간 = 맥락 주입 · 폴백 = 턴 지시 1줄. */
export function buildSmsNudgeInstruction(purpose: SmsPurpose): string {
  return `(필요하면 지금 ${PURPOSE_LABEL[purpose]} 안내 문자를 보내도 된다 — 아직 그 단계가 아니면 무시하라.)`;
}

/** 텍스트 폴백 마커 원문(`[[SMS:transfer]]`) — 마커 추출(`roleplay/smsMarker.ts`)과 같은 모양. */
export function smsMarkerFor(purpose: SmsPurpose): string {
  return `[[SMS:${purpose}]]`;
}

/**
 * 텍스트 폴백 — 지금 게이트가 열린 목적만 모델에게 마커로 제시하는 턴 지시 1줄. 열린 목적이 없으면 `undefined`
 * (그 턴에는 문자 이야기 자체를 꺼내지 않게 — 지시가 없을 때 보냈다고 말하지 않는다는 프롬프트 규칙과 맞물린다).
 * ⚠️ 제시한 목적만 마커로 받으므로, 같은 요청 안에서 사후 판정(`resolveSmsGate`)이 다르게 나오는 경우는
 * 동시 요청 경합뿐이다(그때는 거부 로그 1줄 · 문서 0).
 */
export function buildSmsMarkerOfferInstruction(purposes: readonly SmsPurpose[]): string | undefined {
  if (purposes.length === 0) return undefined;
  const options = purposes.map((p) => `${smsMarkerFor(p)}(${PURPOSE_LABEL[p]} 안내)`).join(" · ");
  return `(문자 안내 — 대화가 지금 그 단계에 이르렀다고 판단될 때만 답변 맨 끝에 다음 표시 중 하나를 그대로 붙이면 그 문자가 상대 휴대전화에 실제로 도착한다: ${options}. 표시를 붙였다면 그 답변 안에서 문자를 보냈다는 사실을 한 문장으로 알리고 상대의 반응을 기다려라. 아직 그 단계가 아니면 표시를 붙이지 말고 문자 이야기도 꺼내지 마라.)`;
}
