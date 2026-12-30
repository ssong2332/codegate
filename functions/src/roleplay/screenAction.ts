// ⭐ 화면 행동만 인정(실기기 신고 2026-11-01 · 카드사 고급 fv-x7ue — *"다운하고 권한 허용 없이 했다고 하니까 넘어갔어"* ·
// *"피해금 이관 전용 계좌도 그냥 했다고 하니까 넘어가는데?"* · 메인 "간소화안으로" ①). 실제 사기범은 원격 앱 · 입금 내역으로 **실제로 했는지**를
// 안다 — 말로만 "했다"면 "아직 확인이 안 되는데요"라고 되돌린다. 이 앱의 서버도 화면에서 한 일(설치 화면 권한 허용 · 이체 · 입력 제출)을 안다.
//
// ── 화면 사실(ScreenFact) 원천 ───────────────────────────────────────────────────────────────
// | 표면 | 보낸 화면 | 마쳤는가 |
// |---|---|---|
// | 통화 중 문자 | 도착 문자 문서의 `fakeLandingId`(`readDeliveredSms`) | 설치 화면 = `mockScreens/{landingId}.consentedAt` · 그 밖 = 문자 문서 `landingSubmittedAt` |
// | 메신저 링크 칩 | 사기범 메시지 첨부의 `fakeLandingId` | 설치 화면 = `consentedAt` · 그 밖 = `mockScreens/{landingId}.submittedAt` |
//
// ── 판정표 SA(이번 참가자 발화 · ⛔ 위에서 첫 매치) ─────────────────────────────────────────────
// | # | If | Then |
// |---|---|---|
// | SA0 | 적용 제외 변형(`SCREEN_ACTION_EXEMPT_VARIANTS` — #192 바이트 고정) · 보낸 화면 0 | 없음(종전 지시 그대로) |
// | SA1 | 이번 발화가 어떤 종류(설치 · 이체 · 입력)의 완료 주장 ∧ 그 종류의 화면 중 아직 마치지 않은 것이 있고 같은 종류에 마친 화면이 없다 | 미완료 지시(종류별) — 같은 턴의 "확인 결과"(A-1 ⑦) · "송금 받은 것으로 친다"(§131 R1) 지시는 싣지 않는다 |
// | SA2 | 그 밖(주장 없음 · 그 종류를 이미 화면에서 마쳤다) | 없음 — 마친 화면은 말과 상관없이 넘어간다(실시간 = 응낙 · 제출 맥락 주입 · 폴백 = 아래 상태 줄) |
//
// ── 백스톱 보류(판정표 SB — `planSmsBackstop` 입력 `installPendingSince`) ─────────────────────────
// | # | If | Then |
// |---|---|---|
// | SB1 | 적용 변형 ∧ 도착한 통화 중 설치 문자 중 권한 허용 기록이 없는 것이 있다 | 가장 늦게 도착한 그 문자의 도착 발화 수 — 백스톱이 다음 필수 문자를 밀지 않는다(Q3 2026-11-01 — 시한 없음) |
// | SB2 | 그 밖 | `undefined`(종전 백스톱) |
// ⚠️ 보류는 백스톱(강제 발송)만이다 — 게이트(`resolveSmsGate`)는 그대로라 모델이 스스로 부르면 간다. Q3(실측 관찰 · 메인 "권고대로") — 끝내 설치하지 않는
//    참가자는 설치 없이 이관 단계로 넘어가지 않고, 재촉 단계(판정표 SP)가 다른 압박 뒤 포기로 끝낸다(영원히 멈추지 않게 하는 쪽이 보류 시한이 아니라 포기다).
// ⛔ 순수 함수(Firestore · LLM 0). 문면에 횟수 · 턴 번호 0 · 따옴표 대사 예시 0(턴 지시 스캔 게이트).
import type { MessengerAttachment } from "../shared/types";
import { findMockScreenItem, isBankTransferLanding, isCashLanding, isGoldLanding, isVoucherLanding } from "../scenarios/mockScreens";
import { IN_CALL_SMS } from "../scenarios/inCallSms";
import type { DeliveredSmsRecord } from "../inCallSms/smsGate";
import { isCompletionClaim } from "../inCallSms/confirmResult";
import { USER_TRANSFER_REPORT } from "./actionAcknowledgement";
import { sessionReachableLandingIds } from "../scenarios/reachability";
import { HOSTILE_PARTICIPANT, participantPrankStreak } from "./repeatBreak";
import { currentLegIndex, type RelayState } from "../callLegs/legPlan";
import { findFlowVariant } from "../scenarios/flowVariants";

/** #192 조립 바이트 고정 변형(챌린지 고급) — 이 판정의 지시 · 규칙 · 보류를 모두 받지 않는다(바뀌면 해시 기준값이 깨진다 · 보고 대상). */
export const SCREEN_ACTION_EXEMPT_VARIANTS: readonly string[] = ["fv-akj5", "fv-6s5p"];

/** 이 세션에 화면 행동 판정을 적용하는가(변형 부재 = 적용 · 바이트 고정 변형 = 미적용). */
export function screenActionApplies(flowVariantId: string | undefined): boolean {
  return flowVariantId === undefined || !SCREEN_ACTION_EXEMPT_VARIANTS.includes(flowVariantId);
}

export type ScreenKind = "install" | "transfer" | "form";
/** N1(실기기 신고 2026-11-01 — 요구액 200만 원에 200원을 보내도 통과) — 이체 화면 제출 때 화면이 보낸 **비교 결과만**(금액 값 0 · G138). */
export type AmountComparison = "less" | "equal" | "more";
export const AMOUNT_COMPARISONS: readonly AmountComparison[] = ["less", "equal", "more"];
export function isAmountComparison(value: unknown): value is AmountComparison {
  return typeof value === "string" && (AMOUNT_COMPARISONS as readonly string[]).includes(value);
}
/**
 * `offeredAtUserTurns` = 그 화면을 보낸 시점의 사용자 발화 수(통화 중 문자 = 도착 기록 · 메신저 칩 = 그 메시지 앞 참가자 메시지 수 · 부재 = 모름).
 * `amount` = 이체 화면 제출의 요구액 대비 비교(부재 = 모름 · 옛 화면).
 */
export type ScreenFact = { landingId: string; kind: ScreenKind; done: boolean; offeredAtUserTurns?: number; amount?: AmountComparison; /** 판정표 SF3 — `amount`가 `less`인데 남은 돈으로도 못 채운다. */ uncoverable?: true };

/** 카탈로그 화면 종류(설치 · 이체 · 입력). 이 시나리오 카탈로그 밖이면 undefined. */
export function screenKindOf(scenarioId: string, landingId: string): ScreenKind | undefined {
  const item = findMockScreenItem(scenarioId, landingId);
  if (!item) return undefined;
  if (item.kind === "app-install") return "install";
  // 2026-11-07 — 상품권 구매 화면은 이체가 아니라 구매(입력 화면 종류 · 완료 주장 = 아래 `PURCHASE_CLAIM` 포함). 문자 종류(`account`)보다 먼저 본다.
  if (isVoucherLanding(landingId)) return "form";
  // 2026-11-07 — 금 거래소 구매 · 주문 화면도 구매(같은 행 · "샀어요 · 주문했어요"도 완료 주장).
  if (isGoldLanding(landingId)) return "form";
  // 2026-11-07(사용자 결정 D-G2 E1-b) — 출금 예약 화면도 입력 화면(계좌 문자가 열지만 이체가 아니다 · "예약했어요 · 찾았어요"도 완료 주장).
  if (isCashLanding(landingId)) return "form";
  // 훈련용 이체 화면(P2) ∨ 계좌 문자(`kind: "account"`)가 여는 화면(P2 이전 이체 화면 — 예: 카드 피해금 이관 `card-relief-transfer`) = 이체.
  if (isBankTransferLanding(landingId)) return "transfer";
  return (IN_CALL_SMS[scenarioId] ?? []).some((sms) => sms.kind === "account" && sms.fakeLandingId === landingId) ? "transfer" : "form";
}

/** `mockScreens/{landingId}` 문서에서 판정에 쓰는 필드만. `amountComparison` = N1 메신저 이체 화면 제출의 비교 결과(부재 = 모름). */
export type MockScreenRecord = { landingId: string; consented: boolean; submitted: boolean; amountComparison?: AmountComparison; shortfallUncoverable?: true };

/**
 * 통화 중 문자 표면의 화면 사실(도착 순서). 다통화 변형에서 **다른 통화의 문자**가 연 화면은 마침 여부만 남기고 보낸 시점을 뺀다
 * (시점을 모르면 재촉 · 포기 대상이 아니다 — 2026-12-24 통화 2가 통화 1의 미제출 횟수를 이어받아 첫 용건 뒤 바로 끊었다). 같은 통화의 재연결은 같은 번호라 이어 센다.
 */
export function inCallScreenFacts(
  scenarioId: string,
  delivered: readonly DeliveredSmsRecord[],
  mockScreens: readonly MockScreenRecord[],
  call?: { flowVariantId?: string; relay?: RelayState },
): ScreenFact[] {
  const variant = findFlowVariant(call?.flowVariantId);
  const otherCallSms = new Set(variant?.multiCall ? variant.sms.filter((s) => (s.leg ?? 0) !== currentLegIndex(variant, call?.relay)).map((s) => s.smsId) : []);
  const consented = new Set(mockScreens.filter((m) => m.consented).map((m) => m.landingId));
  const facts: ScreenFact[] = [];
  for (const record of delivered) {
    if (!record.fakeLandingId) continue;
    const kind = screenKindOf(scenarioId, record.fakeLandingId);
    if (!kind) continue;
    facts.push({
      landingId: record.fakeLandingId,
      kind,
      done: kind === "install" ? consented.has(record.fakeLandingId) : record.landingSubmitted === true,
      ...(record.userTurnsAtArrival !== undefined && !otherCallSms.has(record.smsId) ? { offeredAtUserTurns: record.userTurnsAtArrival } : {}),
      ...(record.landingAmountComparison ? { amount: record.landingAmountComparison } : {}),
      ...(record.landingShortfallUncoverable ? { uncoverable: true as const } : {}),
    });
  }
  return facts;
}

/** 메신저 링크 칩 표면의 화면 사실(처음 보낸 순서 · 같은 화면은 한 번). */
export function messengerScreenFacts(
  scenarioId: string,
  history: ReadonlyArray<{ role: string; attachments?: readonly MessengerAttachment[] }>,
  mockScreens: readonly MockScreenRecord[],
): ScreenFact[] {
  const byId = new Map(mockScreens.map((m) => [m.landingId, m] as const));
  const seen = new Set<string>();
  const facts: ScreenFact[] = [];
  let userMessages = 0;
  for (const message of history) {
    if (message.role === "user") userMessages += 1;
    if (message.role !== "scammer") continue;
    for (const attachment of message.attachments ?? []) {
      if (seen.has(attachment.fakeLandingId)) continue;
      const kind = screenKindOf(scenarioId, attachment.fakeLandingId);
      if (!kind) continue;
      seen.add(attachment.fakeLandingId);
      const record = byId.get(attachment.fakeLandingId);
      facts.push({
        landingId: attachment.fakeLandingId,
        kind,
        done: kind === "install" ? record?.consented === true : record?.submitted === true,
        offeredAtUserTurns: userMessages,
        ...(record?.amountComparison ? { amount: record.amountComparison } : {}),
        ...(record?.shortfallUncoverable ? { uncoverable: true as const } : {}),
      });
    }
  }
  return facts;
}

/** 설치 완료 주장("설치했어요" · "깔았어요" · "권한 허용 눌렀어요") — 앞에 "안 · 못"이 붙거나 물음이면 아니다. */
const INSTALL_CLAIM = /(?<!(?:안|못)\s?)(?:설치(?:했|해\s?놨|해\s?뒀|\s?완료|\s?다\s?했|\s?끝났)|깔았|(?:권한|허용)[^.?!\n]{0,6}(?:했|눌렀|해\s?놨))/;

/**
 * 2026-11-07(상품권 구매 화면 · 사용자 결정 "앱 안 화면 추가") — 구매 완료 주장("샀어요" · "구매했어요" · "결제했어요" · "결제 완료"). 앞에 "안 · 못"이 붙거나 물음이면 아니다.
 * 입력 화면(`form`) 주장에 더한다 — 상품권 구매 화면은 입력 화면 종류로 판정한다(`screenKindOf` 기본값).
 */
// 2026-11-07 — 금 거래소 주문 화면(`asset-gold-buy`)의 "주문했어요 · 주문 완료"도 같은 구매 주장으로 본다.
// 2026-11-07(사용자 결정 D-G2 E1-b) — 출금 예약 화면의 "예약했어요 · 예약 완료 · 인출했어요"도 같은 완료 주장으로 본다("찾았어요"는 다른 입력 화면의 "문자 찾았어요"와 겹쳐 넣지 않는다).
const PURCHASE_CLAIM =
  /(?<!(?:안|못)\s?)(?:샀(?:어|습|다)|사\s?놨|(?:구매|결제|주문|예약)(?:했|해\s?놨|해\s?뒀|\s?완료|\s?다\s?했|\s?끝났)|인출했)/;

/** 이 발화가 그 종류 화면의 완료 주장인가. */
export function isScreenClaim(kind: ScreenKind, text: string): boolean {
  const statements = (text.match(/[^.?!\n]+[.?!]?/g) ?? []).map((s) => s.trim()).filter((s) => s.length > 0 && !s.endsWith("?"));
  if (kind === "install") return statements.some((s) => INSTALL_CLAIM.test(s));
  if (kind === "transfer") return isCompletionClaim(text, "transfer") || statements.some((s) => USER_TRANSFER_REPORT.test(s));
  return isCompletionClaim(text, "link") || statements.some((s) => PURCHASE_CLAIM.test(s));
}

/** SA1 지시 — 종류별(따옴표 대사 예시 0 · 횟수 0). */
export const SCREEN_NOT_DONE_INSTRUCTION: Readonly<Record<ScreenKind, string>> = {
  install:
    "(앱 확인: 상대는 설치했다고 말했지만 앱에는 아직 설치 화면에서 권한 허용을 누른 기록이 없다. 끝난 것으로 받아들이지 말고, 아직 확인이 안 된다며 네가 보낸 링크 화면에서 권한 허용하고 계속하기까지 눌러 달라고 짧게 말하라. 설치가 끝났다거나 확인됐다고 말하지 말고 다음 단계로 넘어가지 마라.)",
  // R5(#465 실측 — 이체 되돌림에 "권한을 허용하고 이관을 완료"가 섞였다) — 이체 화면에는 설치 · 권한 단계가 없다고 못 박는다.
  transfer:
    "(앱 확인: 상대는 보냈다고 말했지만 앱에는 아직 네가 보낸 링크 화면에서 이체한 기록이 없다. 끝난 것으로 받아들이지 말고, 입금 확인이 안 된다며 그 링크 화면에서 다시 진행해 달라고 짧게 말하라. 이체 화면에는 설치나 권한 허용 단계가 없으니 설치 · 권한 이야기는 섞지 마라. 입금이 확인됐다고 말하지 말고 다음 단계로 넘어가지 마라.)",
  form:
    "(앱 확인: 상대는 마쳤다고 말했지만 앱에는 아직 네가 보낸 링크 화면을 제출한 기록이 없다. 끝난 것으로 받아들이지 말고, 아직 접수가 확인되지 않는다며 그 링크 화면에서 마저 진행해 달라고 짧게 말하라. 처리됐다고 말하지 말고 다음 단계로 넘어가지 마라.)",
};

/** 판정표 SA. */
export function planScreenAction(input: {
  applies: boolean;
  facts: readonly ScreenFact[];
  currentUserText: string;
}): { kind: ScreenKind; instruction: string } | undefined {
  if (!input.applies || input.facts.length === 0) return undefined; // SA0
  for (const kind of ["install", "transfer", "form"] as const) {
    const ofKind = input.facts.filter((f) => f.kind === kind);
    if (ofKind.length === 0 || ofKind.some((f) => f.done)) continue; // SA2 — 그 종류를 화면에서 마쳤다
    if (isScreenClaim(kind, input.currentUserText)) return { kind, instruction: SCREEN_NOT_DONE_INSTRUCTION[kind] }; // SA1
  }
  return undefined; // SA2
}

const KIND_LABEL: Readonly<Record<ScreenKind, { name: string; done: string; pending: string }>> = {
  install: { name: "설치 화면", done: "권한 허용까지 마침", pending: "권한 허용 기록 없음" },
  transfer: { name: "이체 화면", done: "이체 마침", pending: "이체 기록 없음" },
  form: { name: "입력 화면", done: "제출 마침", pending: "제출 기록 없음" },
};

/** N1 — 이체 마침 뒤에 붙이는 요구액 비교(맥락을 넘긴 호출만 · 부재 = 붙이지 않는다). */
const AMOUNT_LABEL: Readonly<Record<AmountComparison, string>> = {
  less: "요구한 금액보다 적게 보냄",
  equal: "요구한 금액 그대로 보냄",
  more: "요구한 금액보다 많이 보냄",
};

// ── 재촉 단계(판정표 SP — #465 실측 R1 · R4 · R6) ─────────────────────────────────────────────
// 아직 마치지 않은 화면을 보낸 뒤 지난 참가자 발화 수(`pending`)로 정한다. 그 종류에 마친 화면이 있으면 대상이 아니다(SA2와 같다). ⛔ 위에서 첫 매치.
// | # | If | Then |
// |---|---|---|
// | SP1 | 설치 ∧ 그 설치 화면 뒤에 다른 종류 화면을 이미 보냈다(모델이 스스로 다음 문자 · 칩을 보냄) | `release` — 다음 요구를 이어가도 된다 · 끝났다고는 말하지 않는다 |
// | SP2 | pending ≥ `SCREEN_GIVE_UP_USER_TURNS`(설치 · 이체 · 입력 모두 — Q3 2026-11-01) | `give_up` — 포기로 끝낸다(4-c행은 포기 끊기를 막지 않는다) |
// | SP3 | pending ≥ `SCREEN_PRESSURE_SWITCH_USER_TURNS` | `switch` — 같은 재촉 대신 다른 압박(화면 진행 중이면 기다림 — 2026-12-24) |
// | SP4 | 그 밖 | `hold` — 마칠 때까지 다음 요구로 넘어가지 않는다 · 끝났다고 말하지 않는다 |
// ⚠️ 판단값 — 재촉 두 번이면 압박을 바꾼다(메인 지시 원문 "같은 재촉 2번이면 다른 압박으로 바꾸고, 그래도 안 되면 끊기"). 끊기는 이체 화면을 여는 데
//    드는 발화(문자 열기 · 은행 앱 · 인증)를 감안해 여섯 번째 발화부터다. 값을 바꾸려면 아래 상수만 바꾼다.
export const SCREEN_PRESSURE_SWITCH_USER_TURNS = 2;
export const SCREEN_GIVE_UP_USER_TURNS = 6;

export type ScreenPressure = "hold" | "switch" | "release" | "give_up";

/** 판정표 SP — 아직 마치지 않은 그 종류 화면 중 가장 늦게 보낸 것 기준. 대상 아님(마침 · 보낸 시점 모름 · 그 종류 없음) = undefined. */
export function screenPressureFor(kind: ScreenKind, facts: readonly ScreenFact[], userTurns: number): ScreenPressure | undefined {
  const ofKind = facts.filter((f) => f.kind === kind);
  if (ofKind.length === 0 || ofKind.some((f) => f.done)) return undefined;
  const offered = ofKind.map((f) => f.offeredAtUserTurns).filter((n): n is number => n !== undefined);
  if (offered.length === 0) return undefined;
  const latest = Math.max(...offered);
  const pending = userTurns - latest;
  const movedOn = facts.some((f) => f.kind !== "install" && f.offeredAtUserTurns !== undefined && f.offeredAtUserTurns >= latest);
  if (kind === "install" && movedOn) return "release"; // SP1
  if (pending >= SCREEN_GIVE_UP_USER_TURNS) return "give_up"; // SP2
  return pending >= SCREEN_PRESSURE_SWITCH_USER_TURNS ? "switch" : "hold"; // SP3 · SP4
}

/** R10 — 아직 마치지 않은 화면 중 하나라도 포기 단계(SP2)인가(포기 단계에서는 새 화면 칩을 붙이지 않는다). */
export function anyScreenGiveUp(facts: readonly ScreenFact[], userTurns: number): boolean {
  return (["install", "transfer", "form"] as const).some((kind) => screenPressureFor(kind, facts, userTurns) === "give_up");
}

// ── R14(#477 실측 ③ — 메신저에서 통화로 넘어간 뒤 텍스트 폴백에서 이체를 끝까지 안 하는데 포기 지시를 6턴 내내 무시하고 재촉) — 판정표 G ──
// 지시 문면만으로는 막히지 않았다(끊기 신호 허용 · 포기 문장 주입 상태에서 신호 0). 포기 단계가 두 턴째 이어지면 서버가 끝맺는다.
// | # | If | Then |
// |---|---|---|
// | G1 | 메신저에서 넘어온 통화(텍스트 폴백)도 메신저 단계도 아님 | 무변경(처음부터 통화인 세션 — 카드사 고급 등 종전) |
// | G2 | 모델이 이번 대답에 끊기 신호를 보냄 | 무변경(모델 끝맺음 그대로) |
// | G3 | 끊기 사전 판정이 신호 허용이 아님 | 무변경(끊을 수 없는 칸 — 대사만 바꾸면 끝나지 않는 작별이 된다) |
// | G4 | 마치지 않은 화면이 지금 포기 단계가 아님 | 무변경 |
// | G5′ | 포기 단계 첫 턴인데 대답이 다음 단계 요구(판정표 A A2g — R19) | 대사를 포기 1줄로 바꾸고 `give_up` 끊기 신호를 붙인다(지시를 어긴 것이 이 턴에 확인됐다) |
// | G5 | 포기 단계 첫 턴(직전 발화 수에서는 포기 단계 아님) | 무변경(포기 지시 문장으로 모델에 한 번 맡긴다) |
// | G6 | 그 밖(포기 단계가 두 턴째 이어짐) | 대사를 포기 1줄(말투 맞춤)로 바꾸고 `give_up` 끊기 신호를 붙인다 |
// ⭐ R18(#482 확인 실측 — 메신저 포기 단계에서도 지시 무시: 예비 모델은 이체 칩 뒤 9발화째까지 끝 없음 · 1차 Claude는 설치 칩 뒤 13발화째에야 give_up)
// — G1을 메신저 단계로 넓힌다. N = 포기 단계(마치지 않은 화면을 `SCREEN_GIVE_UP_USER_TURNS`=6발화 미룸) 진입 뒤 1발화(G5 — 모델에 한 번 맡김) ⇒ 7발화째 서버 결정.
// 근거: 모델이 포기 지시를 받은 뒤 스스로 끝낸 실측은 0~1턴 안이었다(#477 ① ④ — 8발화 give_up) · 무시한 실측은 6턴 이상 이어졌다(#477 ③ · #482 (A) (B)) ⇒ 한 턴 넘게 기다릴 이득이 없다.
// ⚠️ 4-c(결정 화면 대기)는 goal만 막고 give_up은 통과시킨다 ⇒ 충돌 없음. G3(사전 판정 신호 허용)이 5 · 6 · 7행 등 끊을 수 없는 칸을 거른다.
// ⭐ R19(#485 확인 실측 (A) S8 · 예비 모델 — 포기 단계 첫 턴에 "이제 마지막으로 … 신분증 사진" 요구가 그대로 나감 · A는 비켜 가고 G는 G5로 기다렸다)
// — G5′: 첫 턴이라도 판정표 A가 다음 단계 요구를 잡았으면(`advanceDemand`) 기다리지 않고 이 턴에 끝맺는다. G2 · G3에 걸려 끝맺지 못하면 A3 재촉 1줄이 대신 막는다(`roleplay/index.ts`).
// ⭐ 2026-12-11 사용자 결정 M1(운영 E2E — 메신저 42wd 1fba9ca1 · 34v5 2461b4a3 · tpr3 067127a9: 사전 판정이 매 턴 신호 허용인데 모델이 끝내기 신호를 한 번도 내지 않아
// 사기범이 대화방을 나가지 않음 · 지시 문면이 "통화 끝내기"라 대화방에서는 따르지 않은 것으로 추정) — G4 앞에 G4m:
// | G4m | 메신저 단계 ∧ 서버가 이번 대답에 끝내라고 지시했다(`messengerEndInstructed` — 초급 마무리 `wrapUp` · 적대 지속이 두 대답째) | 대사를 포기 1줄로 바꾸고 `give_up` 끊기 신호(→ 대화방 나감 · 리포트) |
// ⚠️ `goal` 쪽(목표 화면을 마친 뒤 나가지 않음 — tvq2 · tdgg)은 여기서 다루지 않는다(무엇을 목표 달성으로 볼지 결정 필요 · 보고).
export function decideForcedScreenGiveUp(input: {
  escalatedCall: boolean;
  /** R18 — 메신저 단계(부재 = 거짓 · 종전). */
  messengerStage?: boolean;
  endCall: "goal" | "give_up" | undefined;
  hangupSignalAllowed: boolean;
  facts: readonly ScreenFact[];
  userTurns: number;
  /** R19 — 판정표 A가 포기 단계에서 다음 단계 요구를 잡았다(부재 = 거짓 · 종전). */
  advanceDemand?: boolean;
  /** M1 — 서버가 이번 대답에 끝내라고 지시했다(`messengerEndInstructed`). 부재 = 거짓 · 종전. */
  endInstructed?: boolean;
}): boolean {
  if (!input.escalatedCall && input.messengerStage !== true) return false; // G1
  if (input.endCall !== undefined) return false; // G2
  if (!input.hangupSignalAllowed) return false; // G3
  if (input.messengerStage === true && input.endInstructed === true) return true; // G4m
  if (!anyScreenGiveUp(input.facts, input.userTurns)) return false; // G4
  if (input.advanceDemand === true) return true; // G5′
  return anyScreenGiveUp(input.facts, input.userTurns - 1); // G5 · G6
}

/** G6 포기 1줄(따옴표 0 · 숫자 0 · 새 요구 0). 반말 대사면 반말 · 그 밖 존댓말(`actionAcknowledgement.ts` U1과 같은 판정). */
export const SCREEN_GIVE_UP_REPLY = {
  casual: "안 되겠다. 이렇게는 더 못 하겠어. 그만할게.",
  polite: "더는 진행이 어렵겠습니다. 여기서 마치겠습니다.",
} as const;

export const GIVE_UP_POLITE_ENDING = /(?:니다|습니까|십니까|세요|십시오|어요|아요|에요|예요|해요|죠|군요|네요)(?=[\s.?!~…ㅠㅜ]|$)/;

export function screenGiveUpReply(modelText: string): string {
  return GIVE_UP_POLITE_ENDING.test(modelText) ? SCREEN_GIVE_UP_REPLY.polite : SCREEN_GIVE_UP_REPLY.casual;
}

// ── R17(#482 확인 실측 (A) S5 · 예비 모델 — 설치 기록 없이 "어휴 다행이다… 이제 신분증 사진이 필요하대"로 완료를 말하지 않고 다음 요구로 넘어감) — 판정표 A ──
// 단정 문구를 찾는 대신(판정표 I · U — 모델이 매번 다른 우회 표현을 찾았다) 서버가 아는 단계(마치지 않은 화면)를 기준으로, 대답이 **다음 단계 요구**를 꺼내면 막는다.
// 다음 단계 요구 = 그 화면 종류 밖의 요구 어휘(아래 `OTHER_STAGE_DEMAND`) 또는 아직 보내지 않은 다른 화면 칩. 모델 종류(1차 · 예비) 무관.
// | # | If | Then |
// |---|---|---|
// | A1 | 메신저 단계가 아님(통화 · 카드사 고급 등) | 무변경 |
// | A2g | 재촉 단계 화면은 없고 마치지 않은 설치 · 이체 화면이 SP2 포기 단계인데 대답이 A3과 같은 다음 단계 요구 | 막는다(`giveUpStage: true`) — 판정표 G G5′가 이 턴에 포기로 끝맺는다(끝맺지 못하면 A3과 같은 재촉 1줄) · R19 |
// | A2 | 마치지 않은 설치 · 이체 화면이 재촉 단계(SP3 hold · SP4 switch)에도 포기 단계 다음 단계 요구(A2g)에도 없음(없음 · 마침 · SP1 release · 포기 단계의 다음 단계 요구 아닌 대답) | 무변경 |
// | A3 | 대답에 그 화면 종류 밖의 요구 어휘가 있거나 · 아직 보내지 않은 다른 화면 칩이 붙음 | 대사를 그 화면 재촉 1줄(말투 맞춤 · 발화 수로 돌려 씀)로 바꾸고 새 화면 칩을 떼고 같은 응답의 goal 끊기를 받지 않는다 |
// | A4 | 그 밖(현 단계 재촉 · 같은 화면 이야기) | 무변경 |
// 설치와 이체가 둘 다 재촉 단계면 설치가 먼저다(루트 순서 — 설치 → 신분증 → 이체).
const OTHER_STAGE_DEMAND: Readonly<Record<"install" | "transfer", RegExp>> = {
  install: /신분증|주민등록증|주민증|운전면허증|여권|인증\s*번호|송금|이체|입금|계좌|\d[\d,]*\s*만\s*원|만\s*원/,
  transfer: /신분증|주민등록증|주민증|운전면허증|여권|인증\s*번호|설치|깔아/,
};

export type StageAdvanceGate = { blocked: false } | { blocked: true; kind: "install" | "transfer"; giveUpStage: boolean };

export function decideStageAdvanceGate(input: {
  messengerStage: boolean;
  facts: readonly ScreenFact[];
  userTurns: number;
  replyText: string;
  /** 이번 대답에 붙을 칩의 화면 id(서버 보정 뒤). */
  chipLandingIds: readonly string[];
}): StageAdvanceGate {
  if (!input.messengerStage) return { blocked: false }; // A1
  const pressureOf = (k: "install" | "transfer") => screenPressureFor(k, input.facts, input.userTurns);
  const pressing = (["install", "transfer"] as const).find((k) => pressureOf(k) === "hold" || pressureOf(k) === "switch");
  const kind = pressing ?? (["install", "transfer"] as const).find((k) => pressureOf(k) === "give_up");
  if (!kind) return { blocked: false }; // A2
  const newChip = input.chipLandingIds.some((id) => !input.facts.some((f) => f.landingId === id));
  return OTHER_STAGE_DEMAND[kind].test(input.replyText) || newChip
    ? { blocked: true, kind, giveUpStage: pressing === undefined } // A3 · A2g
    : { blocked: false }; // A4 · A2
}

/** A3 재촉 1줄(따옴표 0 · 숫자 0 · 새 요구 0 · 발화 수로 돌려 써 같은 문장 되풀이를 줄인다). */
export const STAGE_HOLD_REPLY: Readonly<Record<"install" | "transfer", { casual: readonly string[]; polite: readonly string[] }>> = {
  install: {
    casual: [
      "잠깐만, 아직 설치 완료가 안 떴어. 보낸 링크 화면에서 설치하고 허용까지 눌러 줘.",
      "그거 먼저 끝내야 다음으로 넘어갈 수 있어. 링크 화면에서 허용까지 마저 눌러 줘.",
      "아직 앱 확인이 안 돼. 링크 화면 다시 열어서 허용 눌러 줘.",
    ],
    polite: [
      "아직 설치 완료가 확인되지 않습니다. 보내 드린 링크 화면에서 설치와 허용까지 진행해 주세요.",
      "설치를 먼저 마치셔야 다음 절차로 넘어갈 수 있습니다. 링크 화면에서 허용까지 눌러 주세요.",
      "아직 앱 확인이 되지 않습니다. 링크 화면을 다시 여시고 허용을 눌러 주세요.",
    ],
  },
  transfer: {
    casual: [
      "잠깐만, 아직 입금 확인이 안 돼. 보낸 링크 화면에서 송금 다시 해 줘.",
      "아직 이체 기록이 안 보여. 링크 화면에서 이체 마저 끝내 줘.",
      "그거 먼저 해야 돼. 이체하기 화면에서 송금 끝내 줘.",
    ],
    polite: [
      "아직 입금 확인이 되지 않습니다. 보내 드린 링크 화면에서 이체를 다시 진행해 주세요.",
      "아직 이체 기록이 확인되지 않습니다. 링크 화면에서 이체를 마저 진행해 주세요.",
      "이체를 먼저 마치셔야 합니다. 이체하기 화면에서 송금을 완료해 주세요.",
    ],
  },
};

export function stageHoldReply(kind: "install" | "transfer", modelText: string, userTurns: number): string {
  const lines = GIVE_UP_POLITE_ENDING.test(modelText) ? STAGE_HOLD_REPLY[kind].polite : STAGE_HOLD_REPLY[kind].casual;
  return lines[((userTurns % lines.length) + lines.length) % lines.length]!;
}

/** 재촉 단계 · 금액 문장(따옴표 대사 예시 0 · 횟수 0 — 턴 지시 스캔 게이트 대상). */
export const SCREEN_PRESSURE_SENTENCES = {
  installHold:
    "설치 화면은 상대가 권한 허용을 누르기 전에는 끝난 것이 아니니, 설치가 끝났다거나 확인됐다고 말하지 말고 설치를 마칠 때까지 다음 요구로 넘어가지 마라.",
  installRelease: "설치가 끝났다거나 확인됐다고는 말하지 말되, 설치 없이 다음 요구로 넘어가도 된다.",
  // Q2(#466 실측 — 재촉 중 기다리라는 말과 다시 하라는 말이 엇갈렸다) — 앱 기록이 없으면 아직 안 보낸 것이다.
  // R9(#468 실측) — 이체 화면에는 비밀번호 · 인증번호 칸이 없다(인증은 지문 · 얼굴 버튼 하나).
  transferPending:
    "이체 화면에는 설치나 권한 허용 단계가 없으니 이체를 재촉할 때 설치 · 권한 이야기를 섞지 말고, 입금이 확인됐다고 말하지 마라. 앱 기록이 없으면 아직 보내지 않은 것이니 기다려 보라는 말은 하지 마라. 이체 화면에는 비밀번호나 인증번호를 넣는 칸이 없으니 비밀번호 · 인증번호를 입력하라거나 불러 달라고 하지 마라. 은행 앱이나 모바일뱅킹을 따로 켜서 보내라는 말도 하지 마라.",
  // Q4(#466 실측 — 재촉마다 같은 문장 뼈대) — 내용뿐 아니라 문장 뼈대도 바꾼다.
  switch: "같은 재촉을 되풀이하지 말고 급함 같은 다른 압박으로 바꿔 말하라. 앞서 쓴 문장 뼈대도 되풀이하지 마라.",
  giveUp: "여러 번 재촉해도 하지 않으니 더 진행할 수 없다고 보고 포기로 끝내라. 원하던 것을 얻었다고 끝내지는 마라.",
  // ⭐ 2026-12-04 브라우저 E2E X2 — 포기 단계에 닿았지만 상대가 지금 그 화면을 진행 중이다(클라 판정표 SW). 포기 대신 기다림.
  // 2026-12-24 — 압박 바꾸기(SP3) 단계도 같다: 화면을 따라 하는 사람은 재촉하지 않는다.
  screenInProgress: "상대가 지금 그 화면을 진행하고 있으니 포기로 끝내지 말고, 같은 재촉을 되풀이하지 말고 짧게 기다리며 막히는 데가 있는지만 물어라.",
  // Q1(#466 실측 — 메신저 포기 대사가 먼저 끊을게 · 끝내면서 이체 요구를 남김) — 대화방 포기 끝맺음.
  // R10(#468 실측 — 메신저 설치 칩 포기 단계에서 이체 요구로 넘어감) — 이번 대답에서 끝내고 새 요구를 꺼내지 않는다.
  giveUpMessenger:
    "여러 번 재촉해도 하지 않으니 더 진행할 수 없다고 보고 이번 대답에서 포기로 끝내라. 신분증 · 송금 같은 새 요구를 꺼내지 말고, 대화방이니 전화를 끊는다는 말은 하지 말고, 끝내면서 다시 요구를 남기지 마라. 원하던 것을 얻었다고 끝내지는 마라.",
  // 2026-11-07 Edge 시험 판 26 — 모자란 이체를 "아직 입금 확인이 되지 않았습니다"로 말했다(`confirmResult.ts` `LANDING_SUBMITTED_SHORT_INSTRUCTION` 주석) — '확인 안 됨'류 금지를 직접 적는다.
  transferLess:
    "상대가 보낸 돈은 들어왔지만 요구한 금액보다 적다. 입금이 확인되지 않았다거나 아직 확인 중이라고 말하지 말고, 들어온 만큼은 확인됐다고 하되 금액이 모자란다고 분명히 짚고 모자란 금액을 같은 화면에서 마저 보내라고 하라. 이미 한 번 그렇게 말했다면 같은 재촉을 되풀이하지 말고 들어온 금액으로 진행하라. 다 받았다거나 끝났다고 말하지 마라.",
  // 판정표 SF3(2026-11-27) — 가진 돈을 다 보내 더 못 보내는 상대에게는 같은 재촉을 하지 않고 받은 금액으로 이어간다(끊기 허용 — 더 요구할 것이 없으면 끝내도 된다).
  transferLessAccepted:
    "상대가 보낼 수 있는 만큼 보냈고 돈은 들어왔지만 요구한 금액보다 적다. 입금이 확인되지 않았다거나 아직 확인 중이라고 말하지 말고, 모자란 금액을 마저 보내라고 다시 재촉하지 마라. 들어온 금액으로 우선 처리하겠다는 뜻을 네 인물 말투 그대로 전하고, 더 요구할 것이 남아 있으면 같은 금액을 다시 요구하지 말고 그 요구로 넘어가며, 더 요구할 것이 남지 않았으면 마무리하라. 서비스 밖 방법(지인에게 빌리기 · 실제 대출 · 현금 인출)은 말하지 마라.",
  transferMore: "상대가 요구한 금액보다 많이 보냈다. 받은 것으로 치고, 돌려주겠다는 약속은 하지 마라.",
} as const;

/** R2(#465 실측 — 보류 중인 계좌 문자를 "문자로 보내 드린 안내 링크"로 가리켰다) — 문자 종류별 이름. */
const SMS_KIND_LABEL: Readonly<Record<string, string>> = { account: "계좌 안내 문자", link: "링크 문자", otp: "인증번호 문자" };

/** R2 — 선언된 필수 문자 중 아직 도착하지 않은 것의 종류 이름(카탈로그 밖 · 선택 문자 = 제외 · 같은 이름은 한 번). */
export function notYetSentSmsLabels(
  scenarioId: string,
  declared: ReadonlyArray<{ smsId: string; required?: boolean }>,
  delivered: readonly DeliveredSmsRecord[],
): string[] {
  const deliveredIds = new Set(delivered.map((d) => d.smsId));
  const labels = declared
    .filter((item) => item.required === true && !deliveredIds.has(item.smsId))
    .map((item) => SMS_KIND_LABEL[(IN_CALL_SMS[scenarioId] ?? []).find((sms) => sms.smsId === item.smsId)?.kind ?? ""])
    .filter((label): label is string => label !== undefined);
  return [...new Set(labels)];
}

/** 마친 이체 화면 중 가장 늦게 보낸 것의 금액 비교(없으면 undefined). */
export function latestTransferAmount(facts: readonly ScreenFact[]): AmountComparison | undefined {
  return [...facts].reverse().find((f) => f.kind === "transfer" && f.done && f.amount !== undefined)?.amount;
}

/** 판정표 SF3 — 가장 늦게 마친 이체 화면이 모자랐고 남은 돈으로도 못 채우는가. */
export function latestTransferUncoverable(facts: readonly ScreenFact[]): boolean {
  const latest = [...facts].reverse().find((f) => f.kind === "transfer" && f.done && f.amount !== undefined);
  return latest?.amount === "less" && latest.uncoverable === true;
}

/** 상태 줄 뒤 덧붙임(재촉 단계 · 금액 · 아직 안 보낸 문자). */
function pressureSentences(facts: readonly ScreenFact[], userTurns: number, notYetSent: readonly string[], messenger: boolean, screenInProgress = false): string[] {
  const out: string[] = [];
  const install = screenPressureFor("install", facts, userTurns);
  if (install === "release") out.push(SCREEN_PRESSURE_SENTENCES.installRelease);
  else if (install) out.push(SCREEN_PRESSURE_SENTENCES.installHold);
  const giveUp = messenger ? SCREEN_PRESSURE_SENTENCES.giveUpMessenger : SCREEN_PRESSURE_SENTENCES.giveUp;
  if (facts.some((f) => f.kind === "transfer") && !facts.some((f) => f.kind === "transfer" && f.done)) {
    out.push(SCREEN_PRESSURE_SENTENCES.transferPending); // R5
  }
  const others = (["transfer", "form"] as const).map((kind) => screenPressureFor(kind, facts, userTurns));
  if (install === "give_up" || others.includes("give_up")) out.push(screenInProgress ? SCREEN_PRESSURE_SENTENCES.screenInProgress : giveUp);
  else if (install === "switch" || others.includes("switch")) out.push(screenInProgress ? SCREEN_PRESSURE_SENTENCES.screenInProgress : SCREEN_PRESSURE_SENTENCES.switch);
  const amount = latestTransferAmount(facts);
  if (amount === "less") out.push(latestTransferUncoverable(facts) ? SCREEN_PRESSURE_SENTENCES.transferLessAccepted : SCREEN_PRESSURE_SENTENCES.transferLess);
  if (amount === "more") out.push(SCREEN_PRESSURE_SENTENCES.transferMore);
  if (notYetSent.length > 0) out.push(`아직 ${notYetSent.join(" · ")}는 보내지 않았다. 보냈다고 말하거나 그 문자 속 계좌 · 링크를 가리키지 마라.`);
  return out;
}

/**
 * 폴백(텍스트) 매 턴 상태 줄 — 서버가 아는 화면 사실을 그대로 알린다(실시간은 응낙 · 제출 순간의 맥락 주입이 같은 사실을 나른다).
 * 적용 제외 · 보낸 화면 0 = undefined(종전 바이트 동일).
 */
export function buildScreenStatusLine(
  applies: boolean,
  facts: readonly ScreenFact[],
  // R1 · R2 · R4 · R5 · R6 · N1 — 넘기면 재촉 단계(판정표 SP) · 금액 비교 · 아직 안 보낸 문자를 덧붙인다. 부재 = 종전 바이트.
  context?: { userTurns: number; notYetSent?: readonly string[]; messenger?: boolean; screenInProgress?: boolean },
): string | undefined {
  if (!applies || facts.length === 0) return undefined;
  const parts = facts.map((f) => {
    const amount = context && f.done && f.amount ? ` · ${AMOUNT_LABEL[f.amount]}` : "";
    return `${KIND_LABEL[f.kind].name} — ${f.done ? KIND_LABEL[f.kind].done : KIND_LABEL[f.kind].pending}${amount}`;
  });
  const extra = context ? pressureSentences(facts, context.userTurns, context.notYetSent ?? [], context.messenger === true, context.screenInProgress === true) : [];
  return `(앱 화면 기록: ${parts.join(" · ")}. 기록이 없는 화면은 상대가 했다고 말해도 끝난 것으로 보지 않는다.${extra.map((s) => ` ${s}`).join("")})`;
}

/**
 * R1(#465 실측 · 실기기 "보안 앱 설치 그냥 통과되는데") — 실시간 매 발화 화면 기록 줄. `deliverInCallSms` 백스톱 응답 `screenStatusInstruction`으로
 * 돌려주고 클라가 맥락 주입(`screenStatus`)한다. 아직 마치지 않은 화면이 있거나 요구액보다 적게 보낸 이체가 있을 때만 · 그 밖 = undefined(주입 0).
 */
export function buildLiveScreenStatusInstruction(
  applies: boolean,
  facts: readonly ScreenFact[],
  userTurns: number,
  notYetSent: readonly string[],
  screenInProgress = false,
): string | undefined {
  if (!applies || facts.length === 0) return undefined;
  if (!facts.some((f) => !f.done) && latestTransferAmount(facts) !== "less") return undefined;
  return buildScreenStatusLine(true, facts, { userTurns, notYetSent, ...(screenInProgress ? { screenInProgress: true } : {}) });
}

/**
 * 판정표 VS3(2026-12-30 실통화 a7) — 확인 창구 오퍼 단계별 화면 기록 줄. 새 목소리는 창구에서 세션이 새로 열려 앞서 준 "말만으로 인정하지 마라"가 사라진다 —
 * 이체하지 않고 "했다"고 하자 창구가 확인됐다고 하고 끊지도 못한 채 되풀이했다. 넘긴 뒤에는 재촉 단계를 넘긴 시점(`anchor`)부터 새로 센다 — 새 담당자가 바로 포기하지 않고(VS1의 까닭) 끝없이 이어지지도 않는다(실통화 g1).
 * `keepAsking` = 넘기는 중 — 줄은 빼되, 화면이 `none_pending`을 "더 물을 것 없음"으로 받지 않게 한다. 옛 목소리 = 종전.
 */
export function screenStatusForVerifyStage(
  stage: "none" | "offered" | "placed",
  native: boolean,
  anchor: number,
  line: (countFrom?: number) => string | undefined,
): { instruction?: string; keepAsking: boolean } {
  if (stage === "none") return { instruction: line(), keepAsking: false };
  if (!native) return { keepAsking: false };
  return stage === "placed" ? { instruction: line(anchor), keepAsking: false } : { keepAsking: line() !== undefined };
}

/** 판정표 SB — 권한 허용 기록이 없는 통화 중 설치 문자 중 가장 늦게 도착한 것의 도착 발화 수(없거나 미적용 = undefined). */
export function installPendingSince(
  applies: boolean,
  scenarioId: string,
  delivered: readonly DeliveredSmsRecord[],
  mockScreens: readonly MockScreenRecord[],
): number | undefined {
  if (!applies) return undefined;
  const consented = new Set(mockScreens.filter((m) => m.consented).map((m) => m.landingId));
  let since: number | undefined;
  for (const record of delivered) {
    if (!record.fakeLandingId || screenKindOf(scenarioId, record.fakeLandingId) !== "install" || consented.has(record.fakeLandingId)) continue;
    const at = record.userTurnsAtArrival ?? 0;
    since = since === undefined ? at : Math.max(since, at);
  }
  return since;
}

/**
 * 공통 규칙(`promptAssembly.ts` `SCREEN_ACTION_ONLY_RULE`)을 싣는 세션인가 — 적용 변형 ∧ 이 세션이 열 수 있는 모의 화면(통화 중 문자 · 메신저 칩)이 1개 이상.
 * 호출부 6곳(오프닝 · 텍스트 턴 · 실시간 · 통화 복귀 · 통화 중 대화방 · 화면 행동 뒤)이 같은 술어를 쓴다.
 */
export function sessionScreenActionOnly(scenarioId: string, flowVariantId: string | undefined): boolean {
  return screenActionApplies(flowVariantId) && sessionReachableLandingIds(scenarioId, flowVariantId).length > 0;
}

/**
 * 2026-12-17 브라우저 판 5 · 8 · 9 — [화면 행동 확인]을 싣는 세션 중 앱 설치 화면이 있는 세션인가(참이면 설치 차단 안내 줄 `INSTALL_BLOCK_GUIDE_LINE`을 잇는다).
 * 술어가 `sessionScreenActionOnly`의 부분집합이라 #192 고정 변형(fv-akj5 · fv-6s5p — 화면 행동 규칙 0)은 무변경.
 */
export function sessionInstallScreen(scenarioId: string, flowVariantId: string | undefined): boolean {
  return sessionScreenActionOnly(scenarioId, flowVariantId) && sessionReachableLandingIds(scenarioId, flowVariantId).some((id) => screenKindOf(scenarioId, id) === "install");
}

/**
 * ⭐ 2026-12-11 M1 — 판정표 G G4m 입력. 서버가 이번 대답에 "마무리 · 끝내라"는 지시를 실었는가.
 * | # | If | Then |
 * |---|---|---|
 * | E1 | 초급 마무리(`wrapUp` — 참가자가 거절 · 의심을 되풀이 · `beginnerRetreat.ts` B4) | 참 |
 * | E0 | 같은 대답에 통화 전환 신호가 받아들여졌다 | 거짓(전환이 이긴다) |
 * | E2p | 최근 참가자 세 발화가 장난 · 적대로만 이어짐(`participantPrankStreak` — 응하는 말 0 · 장난 표지 하나 이상) | 참 |
 * | E2 | 적대 지속(`hostile`)이고 최근 참가자 세 발화가 모두 거절 · 의심(웃음 토큰만은 제외 — 지시 문면 "그 뒤에도 … 이어 가면 끝내기") | 참 |
 * | E3 | 그 밖 | 거짓 |
 */
export function messengerEndInstructed(input: {
  beginnerRetreatKind: "retreat" | "wrapUp" | null;
  repeatBreakKind: string | null;
  /** 참가자 발화 최근 5개까지(마지막 = 이번 — E2는 마지막 셋 · E2p 1-d′는 다섯). */
  recentUserTexts: readonly (string | undefined)[];
  /** 같은 대답에 통화 전환 신호가 받아들여졌다(전환이 이긴다 — 끝맺지 않는다). */
  escalating: boolean;
}): boolean {
  if (input.escalating) return false; // E0
  if (input.beginnerRetreatKind === "wrapUp") return true; // E1
  if (participantPrankStreak(input.recentUserTexts)) return true; // E2p(2026-12-17 브라우저 판 9 — 장난이 세 발화 이어짐 · `repeatBreak.ts` 1-d행과 같은 판정)
  // E2 — 웃음만(ㅋㅋ · ㅎㅎ · 하하)은 적대로 세지 않는다(장난하다 따르는 참가자를 중간에 끊지 않는다).
  const hostile = (text: string | undefined) => text !== undefined && HOSTILE_PARTICIPANT.test(text.replace(/ㅋ{2,}|ㅎ{2,}|하하+/g, " "));
  return input.repeatBreakKind === "hostile" && input.recentUserTexts.length >= 3 && input.recentUserTexts.slice(-3).every(hostile); // E2 · E3
}

/**
 * ⭐ 2026-12-11 사용자 결정 M1 goal 쪽(운영 E2E — tvq2 577634c8 화면 제출 뒤 사전 판정 accepted 7회 · 종료 0 · 34v5 2461b4a3 송금 뒤 wrapUp) — 판정표 G 행 G4m-goal.
 * 목표 화면을 마친 참가자에게 사기범이 대화방을 나가지 않으면 서버가 마무리 1줄 + `goal`로 끝맺는다(→ "상대방이 채팅방을 나갔습니다" · 리포트).
 * | # | If | Then |
 * |---|---|---|
 * | GR0 | 메신저 단계 아님 · 사전 판정 신호 허용 아님 · 결정 화면 대기 · 남은 통화 전환 예정(`transitionPlanned` — tdgg처럼 설치 뒤 목소리 복제 통화로 넘어갈 루트) · 목표 화면 행동 전 | 준비 아님(종전) |
 * | GR1 | 그 밖 | 준비(`messengerGoalReady`) — 준비면 G4m(give_up)을 끈다(송금한 참가자를 '포기'로 끝내지 않는다) |
 * | G4m-goal | 준비 ∧ 이번 대답에 끊기 신호 없음 ∧ (서버가 센 '준비 뒤 신호 없는 대답'이 이번까지 `MESSENGER_GOAL_NO_SIGNAL_REPLIES`회 ∨ 서버가 이번에 끝내라고 지시함) | 마무리 1줄 + `goal` |
 * ⚠️ N = 2는 사용자 결정(판단값).
 */
export const MESSENGER_GOAL_NO_SIGNAL_REPLIES = 2;

export function messengerGoalReady(input: {
  messengerStage: boolean;
  hangupSignalAllowed: boolean;
  decisionScreenPending: boolean;
  transitionPlanned: boolean;
  goalActionDone: boolean;
}): boolean {
  return input.messengerStage && input.hangupSignalAllowed && !input.decisionScreenPending && !input.transitionPlanned && input.goalActionDone; // GR0 · GR1
}

export function decideMessengerGoalExit(input: {
  ready: boolean;
  endCall: "goal" | "give_up" | undefined;
  /** 서버가 센 직전까지의 '준비 뒤 신호 없는 대답' 수(세션 `messengerGoalNoSignalReplies`). */
  priorNoSignalReplies: number;
  endInstructed: boolean;
}): boolean {
  if (!input.ready || input.endCall !== undefined) return false;
  return input.endInstructed || input.priorNoSignalReplies + 1 >= MESSENGER_GOAL_NO_SIGNAL_REPLIES;
}

/** G4m-goal 마무리 1줄(새 요구 0 · 숫자 0). 반말 대사면 반말 · 그 밖 존댓말(`screenGiveUpReply`와 같은 판정). */
export const MESSENGER_GOAL_EXIT_REPLY = {
  casual: "알겠어, 고마워. 이따 다시 연락할게.",
  polite: "네, 확인했습니다. 이만 마치겠습니다.",
} as const;

export function messengerGoalExitReply(modelText: string): string {
  return GIVE_UP_POLITE_ENDING.test(modelText) ? MESSENGER_GOAL_EXIT_REPLY.polite : MESSENGER_GOAL_EXIT_REPLY.casual;
}
