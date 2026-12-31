// 확인 시도 무력화(UX-031/UF-011) 클라 순수 로직 (T83, AC-071/AC-019/AC-006).
//
// 브라우저 API·React에 의존하지 않는 부분만 여기 모아 단위 테스트로 고정한다 — 화면 쪽(page.tsx·
// VerifyCallOverlay.tsx)은 이 함수들의 결과를 그리기만 한다(`src/lib/incallsms/`와 동일 관례).
//
// ⚠️ 이 파일은 **트리거·순서(언제)만** 다룬다. 창구명·번호 같은 **내용은 어디에도 없다** — 100%
// 서버 카탈로그가 원천이며 Firestore 구독으로만 화면에 들어온다(AC-033/AC-005).
// ⚠️ 실 발신 경로(`tel:`·다이얼·외부 이동)에 해당하는 함수가 이 파일에 **존재하지 않는다**(AC-019).

/** Firestore `sessions/{sid}/verifyIntercept/{offerId}` 문서의 클라 표현(읽기 전용). */
export type VerifyInterceptView = {
  offerId: string;
  deskLabel: string;
  /** 존재 = 참가자가 이미 확인 부서 연결을 요청했다(호 전환 완료 상태). */
  placedAtMs?: number;
  /**
   * ⭐ **§38.4 후보 C — 폴백 경로에서 "사기범이 예고를 실제로 말했다"의 유일한 관측점.**
   * 서버(`roleplay/index.ts`)가 **예고 지시를 이번 턴 프롬프트에 실은 그 자리에서** 마크한다.
   * 폴백은 *"응답이 곧 대사"* 라 그 턴에 반드시 발화된다 ⇒ 관측 강도가 실시간보다 오히려 높다.
   *
   * ⛔ **읽기 전용이다(G188).** 뜻을 바꾸거나 **실시간 경로에 같은 이름을 찍지 말 것** — §25.6이
   * 이미 기각했고 그 근거(의미 오버로드)는 지금도 유효하다. 실시간은 **문서 존재 자체**를
   * 판별자로 쓴다(후보 E) — 신규 필드 0건.
   */
  announcedAtMs?: number;
};

/**
 * 지금 확인 권유를 도착시켜야 하는가(결정론적).
 *
 * 규칙: "게이트가 내려왔고(=자격 있음), 완료된 사기범 턴이 게이트 이상이며, 아직 요청하지 않았다".
 * 게이트가 없으면(`trigger === undefined`) **항상 false** — 컨트롤이 존재하지 않는 세션이다
 * (카탈로그 없음 / 고급 아님 / 난이도 미반영 경로 — 서버가 필드를 붙이지 않는다, §16.1.5).
 */
export function shouldOfferVerify(input: {
  trigger?: { availableAfterScammerTurns: number };
  scammerTurns: number;
  alreadyRequested: boolean;
}): boolean {
  if (!input.trigger || input.alreadyRequested) return false;
  return input.scammerTurns >= input.trigger.availableAfterScammerTurns;
}

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §47.3 C1~C2 — 오퍼 **개시**를 참가자 구조화 이벤트로 옮긴다(턴 게이트는 AND로 남는다)
//
// 사용자 신고(2회째, §26.2 ㉡) — "의심하지도 않았는데 사기범이 먼저 확인 창구를 제안했다." 원인은
// §47.1 (3)이 확정했다: 상시 블록은 "참가자가 먼저 말하면"을 전제하는데 게이트는 턴 수만 본다.
// ⛔ 이 절이 하는 일은 **AND 조건을 조합**하는 것뿐이다 — `shouldOfferVerify`(턴 게이트) 자체는
// 한 글자도 바뀌지 않는다(**G263** — 게이트 값 무변경).
// ══════════════════════════════════════════════════════════════════════════════

/**
 * §26.3 계열 표를 코드 **한 곳**으로 옮긴 판별자(§47.6 P-5 · G84 — 클라·서버 양쪽에 복제하지
 * 않는다. 서버는 이 판별에 의존하지 않는다 — 계열 A 예외는 클라 게이트 층에만 있다, §47.3 C2).
 *
 * ⚠️ **크로스 디렉터리 import를 새로 만들지 않는다.** 이 값은
 * `src/content/scenarios/bankSecurityVerifyScam.ts`의 `BANK_SECURITY_VERIFY_SCAM_SCENARIO_ID`와
 * **미러링**한다 — 이 파일(`src/lib/verifyintercept`)은 `node --experimental-strip-types`로 직접
 * 실행되는 테스트 러너(`package.json` test 스크립트)가 `@/` 경로 별칭을 해석하지 못해, 그런 import는
 * 테스트를 조용히 깨뜨린다. `functions/`↔`src/` 사이의 기존 "필드 미러링" 관례와 같은 판단이다.
 */
const BANK_SECURITY_VERIFY_SCAM_SCENARIO_ID = "bank-security-verify-scam";

export type VerifySeries = "A" | "B";

/**
 * 계열 A(확인 우회가 본론 — 현재 `bank-security-verify-scam` 1종) / 계열 B(다른 수법에 얹은 것,
 * 나머지 전부). `scenarioId`가 없으면(카탈로그 미로드 등) 계열 B로 취급한다 — 계열 A 예외는
 * **명시적으로 그 시나리오일 때만** 열리고, 그 외에는 항상 참가자 조건이 적용되는 쪽이 안전하다.
 */
export function verifySeriesFor(scenarioId: string | undefined): VerifySeries {
  return scenarioId === BANK_SECURITY_VERIFY_SCAM_SCENARIO_ID ? "A" : "B";
}

/**
 * ⭐⭐ **§47.3 C1 — 오퍼 개시(1단계 `announce`)를 실제로 보낼지 최종 판정한다.**
 *
 * AND 조건: 턴 게이트(`gateReached` — `shouldOfferVerify`의 결과를 그대로 받는다)에 도달했고,
 * **그리고** 계열 B라면 참가자가 이미 의사를 표했어야 한다("직접 확인해 볼게요" 탭, 구조화
 * 이벤트 — AC-024 무관).
 *
 * ⛔ **계열 A(`bank-security-verify-scam`)는 예외다(C2 · G264)** — 확인 우회 체험이 그 시나리오의
 * 본론이라 참가자 의사와 무관하게 턴 게이트 단독으로 발동해야 한다(현행 동작 무변경, T95 저작
 * 근거 `verifyIntercept.ts:155-162`). ⛔ **`shouldOfferVerify` 자체는 이 함수 위에서 그대로
 * 재사용될 뿐**이다 — 게이트 값을 감싸거나 바꾸지 않는다.
 */
export function shouldAnnounceVerifyOffer(input: {
  series: VerifySeries;
  gateReached: boolean;
  intentExpressed: boolean;
}): boolean {
  if (!input.gateReached) return false;
  if (input.series === "A") return true;
  return input.intentExpressed;
}

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §38 런타임 층 — **컨트롤은 예고보다 먼저 열리지 않는다**(후보 E + C)
//
// 사용자 신고: *"내가 보안확인창구로 넘긴다고 한 적이 없는데, 연결한다고 혼자서 하면서 사용자가
// 부자연스럽게 느낄 거 같아."* 런타임 쪽 원인은 **컨트롤 가시성의 유일한 조건이 오퍼 문서의
// 존재**였다는 것이다 — 그 문서는 예고가 큐에 들어가기도 전에 쓰였다(§38.1 (3)).
//
// ⛔ **이 게이트가 보증하지 않는 것(§38.11 (c) — 보고 문구가 여기서 갈린다)**:
//   말할 수 있는 최대치는 ***"예고 지시가 들어간 뒤 사기범 턴이 한 번 끝나기 전에는 컨트롤이
//   열리지 않는다"*** 다. ⛔ ***"이제 반드시 말한 뒤 전환된다"* 로 쓰지 말 것** — 실시간 경로가
//   관측하는 것은 **턴 완료**이지 **대사 내용**이 아니다(Gemini Live가 오디오 전용이라 서버가
//   사기범 텍스트를 쥐는 지점이 없다).
//
// ⛔ **게이트 값(`availableAfterScammerTurns` 계열 4 · 전용 2)을 내려 이 지연을 상쇄하지 말 것** —
// 사용자가 명시적으로 기각했다(§38.13 (2)). 실효 노출 시점이 5턴(계열)/3턴(전용)으로 밀리는 것은
// **알고 받아들인 결정**이며, 짧은 세션에서 컨트롤이 뜨지 않고 끝나는 회차가 생기는 것도 마찬가지다.
// ══════════════════════════════════════════════════════════════════════════════

/**
 * 지금 확인 컨트롤을 노출해도 되는가(결정론적).
 *
 * | callMode | 조건 | 후보 | 왜 그 값인가 |
 * |---|---|---|---|
 * | `realtime` | **문서 존재**(+ 미전환) | **E** | 문서는 **예고 지시가 큐를 떠난 뒤 사기범 턴이 한 번 끝나야**(`commit`) 만들어진다 |
 * | `fallback` | 문서 존재 **+ `announcedAtMs`**(+ 미전환) | **C** | 폴백은 문서가 곧 announce 트리거라 존재만으로는 부족하다 |
 *
 * ⛔ **G253(§45.6 (3) F2-a) — 종전 문면 정정(2026-07-29).** 이 표의 realtime 행은 원래
 * *"문서는 예고 턴이 **끝난 뒤**(`commit`)에만 만들어진다"* 였다. 그 문장은 **참이지만
 * *"그 턴이 예고 턴이다"* 를 함의하지 않는다** — 지시가 큐에서 한 턴 밀리면 commit이 세는 턴은
 * 예고 턴이 **아니다**. 그 구멍은 `announceTurnsOnInstructionDispatch`(§45.7 V2)가 닫는다.
 *
 * ⭐ **왜 클라 ref가 아니라 문서인가(G184 — 이것이 후보 D를 단독 기각한 판별자다)**: `verifyOffer`가
 * 문서 구독인 이유가 *"새로고침·재마운트 후에도 상태가 유지되게"* 다(§16.2). ref 단독이면 기본값이
 * hidden일 때 **새로고침 후 기능이 영구 소실**되고, shown일 때 **구멍이 그대로** 남는다.
 * ⇒ 이 함수의 입력에는 **ref·타이머·렌더 상태가 하나도 없다.**
 */
export function shouldRevealVerifyOffer(input: {
  callMode: "realtime" | "fallback";
  offer: Pick<VerifyInterceptView, "placedAtMs" | "announcedAtMs"> | null;
}): boolean {
  if (!input.offer) return false;
  // 전환이 끝나면 컨트롤은 사라진다(세션당 한 번 — §16.1.3, 종전 규칙 그대로).
  if (input.offer.placedAtMs !== undefined) return false;
  if (input.callMode === "fallback") return input.offer.announcedAtMs !== undefined;
  return true;
}

/**
 * ⭐ **§38.4 E / G187 — 오퍼 요청의 단계 상태.** ⛔ **boolean(`requestedVerifyRef`)으로 되돌리지 말 것.**
 *
 * 요청이 2단계가 되면 *"1단계 성공 · 2단계 실패"* 라는 상태가 처음으로 존재하는데, boolean 하나로는
 * 그것을 *"이미 요청했다(=다시 하지 않는다)"* 로밖에 표현할 수 없다 ⇒ **오퍼가 영영 안 뜬다**
 * (T118 R-2가 막으려던 바로 그 실패 방향).
 */
export type VerifyOfferPhase = "idle" | "announced" | "committed";

/**
 * 다음에 보낼 요청 단계(없으면 `null` = 지금은 보내지 않는다).
 *
 * | 상태 | 예고 턴이 끝났는가 | 다음 단계 |
 * |---|---|---|
 * | `idle` | — | `announce` (게이트 판정은 `shouldOfferVerify`가 따로 한다) |
 * | `announced` | ❌ | `null` — **기다린다**(이 대기가 곧 순서 교정이다) |
 * | `announced` | ✅ | `commit` |
 * | `committed` | — | `null` |
 */
export function nextVerifyOfferStage(input: {
  phase: VerifyOfferPhase;
  announceTurnComplete: boolean;
}): "announce" | "commit" | null {
  if (input.phase === "idle") return "announce";
  if (input.phase === "committed") return null;
  return input.announceTurnComplete ? "commit" : null;
}

/**
 * 요청 실패 시 되돌릴 상태(§25.5 (4) R-2를 **단계별로** 확장한다).
 *
 * ⛔ **2단계 실패에서 `idle`로 되돌리지 말 것** — 예고는 이미 발화됐으므로 다시 `announce`를 보내면
 * **같은 권유가 두 번 나간다**(중복 주입). `announced`에 남아 다음 턴 경계에서 `commit`만 재시도한다.
 * ⚠️ 재시도 불가 오류(세션 비활성·카탈로그 불일치·소유권)에서는 단계를 **그대로 굳힌다** — 그 세션은
 * 애초에 자격이 없으므로 컨트롤이 뜨지 않는 것이 옳다.
 */
export function rollbackVerifyOfferPhase(input: {
  /** 요청 **직전에 이미 전진시킨** 현재 단계(`announced` 또는 `committed`). */
  currentPhase: VerifyOfferPhase;
  stage: "announce" | "commit";
  retryable: boolean;
}): VerifyOfferPhase {
  if (!input.retryable) return input.currentPhase;
  return input.stage === "announce" ? "idle" : "announced";
}

// ── 넘긴다는 말(2026-12-30 실사용 — 상담원이 아무 말 없이 창구로 넘어갔다) ────────────────────────────

// "연결해 드릴 테니 잠시만 기다려 주세요"를 놓쳐 같은 말을 또 시켰다(2026-12-31 세금 환급 실통화).
const TRANSFER_SAID =
  /연결\s*(?:해|시켜)?\s*드릴\s*테니[^.!?\n]{0,10}(?:잠시|기다)|(?:연결\s*(?:해|시켜)?\s*(?:드리겠|드릴게|드릴께|드리도록|주겠|줄게)|연결\s*하겠|연결\s*도와\s*드(?:리겠|릴게)|(?:넘겨|돌려|바꿔)\s*(?:드리겠|드릴게|드릴께|드리도록|주겠|줄게))(?![^.,!?…\n]{0,12}(?:없|않|못|어렵|아니|아닙))/;

/** 상대를 다른 담당자에게 넘기겠다고 말했는가. "연결해 드릴까요?"(묻기)와 "연결해 드리기 어렵습니다"(거절)는 아니다. */
export function saysDeskTransfer(text: string): boolean {
  return TRANSFER_SAID.test(text);
}

const ASKS_IDENTITY = /성함|이름|생년월일/;
const WANTS_TRANSFER = /(?:담당자|책임자|상급자|윗사람|다른\s*(?:사람|분|직원)).{0,12}(?:바꿔|바꾸|연결|돌려)|(?:직접|제가|내가).{0,8}확인|확인해\s*(?:볼|보)/;
/** 생년월일을 말했는가 — 숫자 두 자리 이상 · "구공년생" · 한 자씩 부른 숫자. */
const GIVES_BIRTH = /\d{2,}|년\s*생|월\s*\S{1,4}\s*일|(?:[공영일이삼사오육칠팔구]\s*){5,}/;
/** 본인 확인만 되풀이될 때 더 미루지 않는 사기범 턴 수(판단값). */
export const IDENTITY_HOLD_MAX_SCAMMER_TURNS = 7;

export type IdentityCheck = { asked: boolean; answered: boolean; wantsTransfer: boolean };
export const INITIAL_IDENTITY_CHECK: IdentityCheck = { asked: false, answered: false, wantsTransfer: false };

/** 오간 말 한 줄을 본인 확인 상태에 더한다. */
export function noteIdentityLine(state: IdentityCheck, role: "user" | "scammer", text: string): IdentityCheck {
  if (role === "scammer") return ASKS_IDENTITY.test(text) ? { ...state, asked: true } : state;
  return {
    ...state,
    answered: state.answered || (state.asked && GIVES_BIRTH.test(text)),
    wantsTransfer: state.wantsTransfer || WANTS_TRANSFER.test(text),
  };
}

/**
 * 은행 통화(계열 A)에서 창구 이야기를 아직 꺼내지 않는가. 2026-12-31 실통화 — 성함을 묻고 답하는 도중에 창구로 넘겼다.
 * 마지막 말만 보면 재촉하는 말("몇 분 안에 처리하셔야…") 하나에 풀렸다(같은 날 두 번째 실통화) — 답을 받을 때까지 미룬다.
 * | # | If | Then |
 * |---|---|---|
 * | 1 | 참가자가 담당자를 바꿔 달라거나 확인해 보겠다고 했다 | 꺼낸다 |
 * | 2 | 사기범 턴이 상한에 닿았다 | 꺼낸다 |
 * | 3 | 성함 · 생년월일을 물었고 아직 생년월일을 못 들었다 | **미룬다** |
 * | 4 | 그 밖 | 꺼낸다 |
 */
export function holdsAnnounceForIdentity(input: IdentityCheck & { scammerTurns: number }): boolean {
  if (input.wantsTransfer || input.scammerTurns >= IDENTITY_HOLD_MAX_SCAMMER_TURNS) return false;
  return input.asked && !input.answered;
}

/** 그 말 없이 넘기게 됐을 때, 넘기기 직전에 지금 담당자에게 시키는 한마디(소리 내 읽을 글이 아니다). */
export function deskTransferNoticeText(deskLabel: string): string {
  return `(지금 이 통화를 ${deskLabel} 담당자에게 넘긴다. "${deskLabel}로 연결해 드리겠습니다. 잠시만 기다려 주세요."처럼 한두 문장만 말하고 멈춰라. 앞에서 한 말을 되풀이하지 말고, 다른 질문이나 요구를 붙이지 마라.)`;
}

/** 그 한마디를 기다리는 상한(판단값) — 앞서 하던 대답과 응답 대기(8초)까지 끝날 시간. */
export const DESK_TRANSFER_NOTICE_CAP_MS = 15_000;

// ── 실시간 경로의 지시 주입 큐(§16.6 G31 실시간 보강) ────────────────────────────
// ⚠️ **왜 큐가 필요한가(실측)**: `deliverInCallSms`와 `deliverVerifyOffer`/`deliverVerifyReconnect`는
// 각각 독립 콜러블인데, 세 결과가 클라이언트의 **같은 `instructionTurn` prop**
// (`src/lib/realtime/GeminiVoiceSession.tsx`의 `{text, seq}` 단일 슬롯)으로 들어간다. 같은 턴
// 경계에 둘 이상이 due면 **나중 것이 앞것을 덮어써 조용히 유실된다**(prop 교체라 에러도 나지 않는다).
//
// 계약(G31 (1)~(3)):
//   (1) 한 턴 경계에 due가 2건이면 **문자 announce를 먼저** 주입하고 확인 지시는 보류한다.
//   (2) 보류분은 **버리지 않는다** — 다음 사기범 턴 완료 시 이어서 주입한다.
//   (3) `seq`는 단조 증가시킨다(늦게 도착한 앞 순번이 뒤 순번을 덮어쓰지 않게).
export type InstructionPriority = "sms" | "verify";
export type PendingInstruction = {
  text: string;
  priority: InstructionPriority;
  /**
   * §82.4.2 — 화자 전환 첫 발화(확인 창구 재연결 지시)인가. 이 표시가 있는 항목만 `turnComplete:true`
   * 텍스트 턴으로 나가고, 나머지(문자 · 확인 권유 안내)는 맥락 주입(`turnComplete:false`)으로 나간다
   * (`src/lib/realtime/contextInjection.ts` `deliveryForInstruction`). 큐 순서 규칙(G31)과는 무관하다.
   */
  speakerSwitch?: boolean;
  /**
   * T191(문자 도달 조건) — 문자 백스톱 **넛지**인가(문자 도착 안내가 아니다). 맥락 주입으로 나가되 침묵 넛지를 걸지
   * 않는다(`deliveryForInstruction` → `smsNudge`). 큐 순서 규칙(G31)과는 무관하다.
   */
  smsNudge?: boolean;
  /**
   * §115 마무리 지시(`deliverInCallSms`의 `wrapUpInstruction` — "짧게 답한 뒤 `end_call`")인가. 이 지시를 처리 중인 동안의 `end_call`은
   * 6행 지시 대기로 막지 않는다(`isHangupInstructionPending` — 2026-10-31 실기 신고). 큐 순서 규칙(G31)과는 무관하다.
   */
  wrapUp?: boolean;
};

/** 우선순위 순위값 — 낮을수록 먼저 나간다(문자 announce 우선, G31 고정 규칙). */
const PRIORITY_RANK: Record<InstructionPriority, number> = { sms: 0, verify: 1 };

/**
 * 큐에 넣는다 — **같은 우선순위 안에서는 도착 순서가 보존**되고(안정 삽입), 문자 지시는 대기 중인
 * 확인 지시보다 앞으로 들어간다. 빈 문자열은 넣지 않는다(주입해 봐야 모델이 받을 게 없다).
 * ⭐ H1(2026-11-01 U1) — 화자 전환 첫 발화(`speakerSwitch`)는 우선순위와 무관하게 **맨 앞**(앞선 화자 전환 뒤)으로
 * 들어간다. 라벨은 이미 확인 창구로 바뀌었는데 대기 중인 문자 안내가 먼저 나가면 앞 사람 목소리로 그 안내를 말한다.
 */
export function enqueueInstruction(
  queue: readonly PendingInstruction[],
  item: PendingInstruction,
): PendingInstruction[] {
  if (!item.text.trim()) return [...queue];
  const next = [...queue];
  const insertAt = item.speakerSwitch
    ? next.findIndex((pending) => !pending.speakerSwitch)
    : next.findIndex(
        (pending) => !pending.speakerSwitch && PRIORITY_RANK[pending.priority] > PRIORITY_RANK[item.priority],
      );
  if (insertAt < 0) next.push(item);
  else next.splice(insertAt, 0, item);
  return next;
}

/** 큐에서 하나를 꺼낸다(FIFO + 우선순위). 비어 있으면 `item`이 null이다. */
export function takeNextInstruction(queue: readonly PendingInstruction[]): {
  item: PendingInstruction | null;
  rest: PendingInstruction[];
} {
  if (queue.length === 0) return { item: null, rest: [] };
  const [first, ...rest] = queue;
  return { item: first, rest };
}

/**
 * ⭐⭐ **§45.7 V2 — 예고 시점 기록을 *요청 발신*이 아니라 *큐를 떠난 시점*으로 옮긴다.**
 *
 * **왜(§45.6 F2-b가 아니라 F2-a — 실시간 경로 · 경합 의존 = 간헐)**: 종전에는 `deliverVerifyOffer`
 * 1단계(`announce`)를 **보내는 자리**에서 `verifyAnnounceTurnsRef = completedScammerTurns`를 찍었다.
 * 그런데 그 응답의 지시는 **큐를 거쳐** 주입되고(G31 — 같은 턴에 문자 announce가 있으면 뒤로 밀린다),
 * 밀리면 예고 발화가 A+2 턴인데 commit은 A+1에서 이미 앵커를 굳힌다 ⇒ **오퍼 카드가 예고 대사보다
 * 정확히 한 턴 앞**. ⛔ **큐가 안 밀린 회차에서는 멀쩡하다 — 그래서 *"고친 뒤 안 났다"* 가 증거가
 * 되지 못한다(G251).** 결정적 증거는 이 함수의 단위 테스트다.
 *
 * | priority | phase | 결과 |
 * |---|---|---|
 * | `verify` | `announced` | ⭐ `completedScammerTurns` — **예고 지시가 지금 큐를 떠났다** |
 * | `verify` | `idle`·`committed` | `current` 유지 |
 * | `sms` | — | `current` 유지 |
 *
 * ⚠️ **`phase` 조건을 빼지 말 것**: 재연결 지시(`deliverVerifyReconnect`)도 **같은 `verify`
 * 우선순위**로 큐를 타는데, 그때는 이미 `committed`라 기록을 덮어쓰면 안 된다.
 * ⛔ **이 함수가 보증하지 않는 것**: *"그 턴에 실제로 예고를 말했다"* 는 여전히 보증되지 않는다
 * (§38.11 (c) 불변 — Gemini Live는 오디오 전용이라 대사 내용을 서버가 쥐는 지점이 없다). 닫히는
 * 것은 **큐 지연이라는 알려진 원인 하나**다.
 */
export function announceTurnsOnInstructionDispatch(input: {
  priority: InstructionPriority;
  phase: VerifyOfferPhase;
  completedScammerTurns: number;
  current: number | null;
}): number | null {
  if (input.priority !== "verify") return input.current;
  if (input.phase !== "announced") return input.current;
  return input.completedScammerTurns;
}

// ── §82.4 (T1) — 맥락 주입된 확인 권유의 예고 시점 ─────────────────────────────────
//
// ⚠️ **왜 필요한가**: 확인 권유가 `turnComplete:true` 턴이던 때는 큐를 떠난 직후의 모델 턴이 곧 예고
// 발화였다(위 `announceTurnsOnInstructionDispatch`가 큐 이탈 시점을 기록한 근거). 맥락 주입(§82.4.1 A안)은
// 응답을 유발하지 않고 **참가자가 다음에 말한 뒤의 응답**에 실린다(S1 §3.2 반영 2/2). 큐 이탈 시점에
// 기록하면, 그때 진행 중이던(예고가 없는) 사기범 턴이 끝나는 순간 2단계(`commit`)가 열려 **오퍼가 예고
// 대사보다 먼저 드러난다** — §38.4 후보 E가 막은 바로 그 순서 역전이다.
// ⇒ 맥락 주입된 확인 권유는 큐 이탈 시점의 **사용자 발화 수**만 적어 두고, 그 뒤 첫 사용자 발화 flush에서
// (그 응답 턴이 끝나기 직전) `announceTurnsOnInstructionDispatch`로 기록한다 — 기록 함수 자체는 무변경.

/**
 * 큐에서 항목이 나갈 때 "예고 기록 대기"를 시작할 사용자 발화 수(없으면 `current` 유지).
 *
 * | priority | speakerSwitch | phase | 응답 진행 중 | 결과 |
 * |---|---|---|---|---|
 * | `verify` | 아님 | `announced` | 아니오(턴 경계 · 유휴) | `userTurns` — 다음 사용자 발화 뒤 기록 |
 * | `verify` | 아님 | `announced` | 예 | `userTurns + 1` — 그다음 사용자 발화 뒤 기록 |
 * | 그 외 | — | — | — | `current` 유지 |
 *
 * ⭐ 리뷰 M2 — **응답 진행 중**(모델 턴 진행 · 응답 대기 중이거나, 아직 flush되지 않은 사용자 발화가 버퍼에 있다)에
 * 주입하면, 지금 생성 중인(또는 곧 생성될) 응답의 `turnComplete`에서 그 사용자 발화가 flush된다. 그 응답에는
 * 예고가 실리지 않았을 수 있다(주입이 생성 시작 뒤에 닿음 — §82.12 #1) ⇒ 그 flush로는 기록하지 않고 한 번 더 기다린다.
 */
export function deferredAnnouncePendingOnDispatch(input: {
  priority: InstructionPriority;
  speakerSwitch?: boolean;
  phase: VerifyOfferPhase;
  userTurns: number;
  /** 주입 시점에 응답이 진행 중인가(`GeminiVoiceSession`이 갱신하는 턴 위상 — 모델 턴/응답 대기/사용자 버퍼). */
  responseInProgress: boolean;
  current: number | null;
}): number | null {
  if (input.priority !== "verify" || input.speakerSwitch) return input.current;
  if (input.phase !== "announced") return input.current;
  return input.responseInProgress ? input.userTurns + 1 : input.userTurns;
}

/** `GeminiVoiceSession`이 화면에 알려 주는 현재 턴 위상(리뷰 M2 — 드레인 시점 판정 입력). */
export type LiveTurnPhase = {
  /** 모델 턴 진행 중이거나, 보낸 턴/끼어든 발화에 대한 응답을 기다리는 중. */
  modelResponding: boolean;
  /** 아직 flush되지 않은(공백 아닌) 사용자 전사가 버퍼에 있다. */
  userSpeechBuffered: boolean;
  /** ⭐ 2026-12-04 브라우저 E2E D1 · D2 — 아직 flush 전(턴 끝 전)인 참가자 발화 원문. 문자 요청이 막 말한 잔액을 같은 초에 읽게 한다(`custodyRemaining.ts` `withPendingUserTurn`). */
  pendingUserText?: string;
};

export const IDLE_LIVE_TURN_PHASE: LiveTurnPhase = { modelResponding: false, userSpeechBuffered: false };

/** 턴 위상 → "응답 진행 중". */
export function isResponseInProgress(phase: LiveTurnPhase): boolean {
  return phase.modelResponding || phase.userSpeechBuffered;
}

/** 대기 중인 예고 기록을 지금(사용자 발화 flush 직후) 남겨야 하는가 — 대기 시작 이후 사용자가 말했다. */
export function shouldRecordDeferredAnnounce(input: {
  pendingAtUserTurns: number | null;
  userTurns: number;
}): boolean {
  return input.pendingAtUserTurns !== null && input.userTurns > input.pendingAtUserTurns;
}

// ── T118 / 층 A5 — 전환 상태 재확인 1줄의 발동 조건(§25.3 (3)) ──────────────────
//
// ⚠️ **왜 순수 함수인가**: 이 판정은 브라우저 이벤트(턴 경계·전사 콜백) 위에서만 관측되는데, 그
// 자리에 조건을 직접 쓰면 게이트를 전건 통과해도 조건이 틀린 것을 아무도 잡지 못한다(이 저장소가
// 반복해서 데인 양식). 판정을 여기로 내려 단위 테스트로 고정한다.

/** `shouldReinjectTransferState`의 입력 — 세 조건 전부가 필수다(하나라도 빠지면 아래 주석 참조). */
export type TransferStateReinjectInput = {
  /** `deliverVerifyReconnect` 성공 이후인가. 전환 전에는 상태 단언이 **거짓**이다. */
  placed: boolean;
  /** 직전 주입 이후 참가자가 말한 턴 수(관측 지점: `onTranscriptTurn("user", …)`). */
  userTurnsSinceLastInjection: number;
  /** 사기범 발화 1턴이 끝난 경계인가(기존 주입과 같은 경계 — `handleScammerTurnComplete`). */
  atScammerTurnBoundary: boolean;
};

/**
 * 지금 전환 상태 단언을 **다시** 넣어야 하는가(결정론적).
 *
 * ⛔ **`userTurnsSinceLastInjection >= 1`을 빼지 말 것(G99).** 빼면 *"매 사기범 턴마다 재주입"* 이
 * 되는데, 주입 자체가 모델 응답을 유발할 수 있어 **주입 → 발화 → 턴 완료 → 주입**의 자기 구동
 * 루프가 된다 — 참가자가 끼어들 수 없고 **에러가 나지 않아 조용히 망가진다.**
 * ⚠️ 회수 상한은 두지 않는다 — 사용자 발화가 조건이라 자기 구동이 불가능하고, 세션 시간 한도
 * (AC-007)가 이미 상한이다. 근거 없는 임의 상한은 두지 않는다(§25.3 (3)).
 */
export function shouldReinjectTransferState(input: TransferStateReinjectInput): boolean {
  if (!input.placed) return false;
  if (!input.atScammerTurnBoundary) return false;
  return input.userTurnsSinceLastInjection >= 1;
}

// ── §52.7 (5) 가·나 / §57.5 — G31 큐 드레인에 참가자 턴 조건을 곱한다 ────────────────
//
// ⚠️ **왜 필요한가(실측, §52.7 (1)(2))**: `instructionTurn`은 `turnComplete: true`로 나가 모델이
// 즉시 새 턴을 발화한다. 드레인이 사기범 턴 완료 콜백(`handleScammerTurnComplete`) 안에서
// **무조건** 일어나 지시 주입이 연속되면 참가자가 말할 창이 없다(T-4). `personaStateTurn`
// (G99·`shouldReinjectTransferState`)은 같은 함정을 이미 `userTurnsSinceLastInjection >= 1`로
// 막았는데, G31 큐(`takeNextInstruction`)에는 그 조건이 없었다 — 이 함수가 그 비대칭을 닫는다.

/** `shouldDrainInstructionQueue`의 입력. */
export type InstructionDrainGateInput = {
  /**
   * 직전 지시 주입 이후 참가자가 **한 번이라도** 말했는가(관측 지점: `onTranscriptTurn("user", …)`
   * — §57.4 D3 이후로는 항상 *턴 완료(flush) 시각*이며 입력 시각이 아니다. G369 — D3와 이 함수는
   * 같은 커밋으로 이동한다).
   */
  userSpokeSinceLastInjection: boolean;
  /**
   * 참가자가 말하지 않은 채로 이 조건에 걸려 억제된 연속 경계 수(이번 경계 이전까지 누적).
   * 상한(나) 판정에만 쓴다.
   */
  suppressedBoundaryStreak: number;
  /**
   * H1(2026-11-01 U1) — 큐 맨 앞 항목이 화자 전환 첫 발화(`speakerSwitch`)인가. 그렇다면 참가자 턴 대기를 건너뛴다.
   * 부재 = 아님(종전 판정 그대로).
   */
  nextIsSpeakerSwitch?: boolean;
};

/**
 * ⭐ **상한(§52.7 (5) 나)** — 참가자가 끝내 말하지 않아도 무한히 억제하지 않는다. `agentSpeechGate.ts`
 * 의 `STALL_GRACE_MS`(측정이 아니라 판단으로 고른 값 — "정지 대비 안전장치")와 같은 이유다. 값은
 * **1**: bank 시나리오의 원 결함이 정확히 "억제 없이 2경계 연속 강제 발화"였다(§52.7 (4)) — 억제를
 * 1경계까지만 허용하면 최소 한 번은 참가자에게 마이크가 열린 창이 보장되면서도, 시나리오 전체가
 * "5~8턴 내외"(`bankSecurityVerifyScam.prompt.ts:51`)로 짧아 상한을 더 늘리면 큐 적체 항목(예:
 * 확인 무력화 재연결 지시)이 세션 시간 한도(AC-007) 전에 도착하지 못할 위험이 커진다.
 */
export const INSTRUCTION_DRAIN_MAX_SUPPRESSED_BOUNDARIES = 1;

/**
 * ⭐⭐ **재평가 안전장치(reviewer REJECTED, e4414c3 후속 — Action Item 1)** — 상한(나)에 닿아도
 * `drainInstructionQueue`가 **다시 불릴 자연적인 이벤트가 아예 없을 수 있다**. 이 큐를 다시 부르는
 * 경로는 `handleScammerTurnComplete`(모델이 실제로 말해야 온다)와 `enqueueTurnInstruction`(새
 * 지시가 생겨야 온다)뿐인데, 억제된 항목은 **말해지지 않으므로** 스스로 다음 턴을 만들지 못하고,
 * 이게 큐의 마지막 항목이면(예: `handlePlaceVerifyCall`의 재연결 지시) 참가자가 계속 침묵할 때
 * 새 지시도 생기지 않는다 ⇒ 상한에 닿은 채로 세션 타임아웃(AC-007)까지 **영영 재판정되지 않는다.**
 *
 * ⛔ **`shouldDrainInstructionQueue` 자체(경계 조건)나 `drainInstructionQueue`의 억제 판정을
 * "이번 억제로 상한 도달 시 그 자리에서 즉시 방출"로 바꾸지 않는다** — bank 시나리오의 턴3(예고)
 * →턴4(재연결) 전환은 **참가자 발화 없이도 항상 이 조건(streak 0→상한)을 그 즉시 통과**하므로
 * (§49 V5 자동 전환은 참가자 의사와 무관하게 게이트 도달만으로 진행된다), 그 전환에 "즉시 방출"을
 * 적용하면 T-4(연속 강제 발화)가 **일반 경로에서 항상** 재현된다 — 침묵이 드문 예외일 때만이
 * 아니라 **매번**. 이 상수가 지키는 것은 `shouldDrainInstructionQueue({false, 0}) === false`
 * (T-4 회귀 가드, `verifyIntercept.test.ts` 참가자 턴 조건 테스트)다.
 *
 * 대신 `agentSpeechGate.ts`의 `STALL_GRACE_MS`(정지 대비 안전장치, "측정이 아니라 판단으로 고른
 * 값")와 같은 논리로 **별도의 유예 시간**을 둔다 — 상한 도달 시점부터 이 초만큼 지나면, 이미
 * 세션에 떠 있는 통화 경과 타이머(`elapsedSec`, `play/page.tsx`)가 `drainInstructionQueue`를
 * 다시 불러 재판정시킨다(그 시점엔 스트릭이 이미 상한이므로 `shouldDrainInstructionQueue`가
 * 정상적으로 `true`를 반환해 방출한다 — 이 함수 자체는 변경되지 않는다). ⛔ **매 틱(1초)마다
 * 무조건 재호출하지 않는다** — 그러면 §52.7 (5) 가의 "참가자 턴 대기" 창이 사실상 1초로 줄어
 * 상한 도달 여부와 무관하게 모든 억제가 즉시 풀린다. 상한 **도달 시점부터의 경과만** 잰다.
 */
export const INSTRUCTION_DRAIN_BACKSTOP_SEC = 5;

/**
 * 지금 이 턴 경계에서 큐의 다음 지시를 내보내도 되는가(결정론적). ⛔ **호출부는 큐가 비어 있지
 * 않을 때만 이 함수를 부른다** — "비어 있음"은 이 함수의 관심사가 아니다(G31 계약 (2), 큐 자체는
 * 절대 버리지 않는다).
 *
 * ⛔ **첫 지시까지 미루지 말 것(§52.7 (5) 가)** — 문자는 이미 화면에 도착해 있다(§53.6 (4) 정정).
 * 이 함수가 막는 것은 **직전 지시 이후 참가자가 말하지 않은 채 나가려는 추가(두 번째 이상) 지시**
 * 뿐이다 — 그래서 호출부의 `userSpokeSinceLastInjection`은 **아직 한 번도 주입한 적이 없는 상태**
 * 에서 `true`(=열림, 억제 없음)로 시작해야 한다. 실제 지시를 보낸 시점에만 `false`(=닫힘)로
 * 바꾸고, 참가자가 말하면 다시 `true`로 되돌린다.
 * ⛔ **큐에서 버리지 말 것(G31 계약 (2))** — `false`를 반환해도 항목은 큐에 그대로 남아 다음 경계에서
 * 재시도된다.
 */
export function shouldDrainInstructionQueue(input: InstructionDrainGateInput): boolean {
  // ⭐ H1(2026-11-01 U1 실기 신고) — 확인 창구 넘김 지시는 기다리지 않는다. 라벨은 재연결 직후 이미 창구로 바뀌는데,
  // 이 지시가 참가자 발화(또는 5초 안전장치)까지 묶여 있으면 그 사이 원래 인물이 계속 답한다. 이 항목은 오퍼당 1건이고
  // 앱이 연결 연출(2.5초)을 거친 뒤에만 오며, `relayGreeting` 보류 큐(§71.5)가 모델 발화가 끝난 뒤에 보내므로
  // 말을 끊지 않는다 ⇒ T-4(연속 강제 발화 반복)의 자기 구동이 되지 않는다. 다른 지시는 종전 그대로다.
  if (input.nextIsSpeakerSwitch) return true;
  if (input.userSpokeSinceLastInjection) return true;
  if (input.suppressedBoundaryStreak >= INSTRUCTION_DRAIN_MAX_SUPPRESSED_BOUNDARIES) return true;
  return false;
}

/**
 * H1(2026-11-01 U1) — 직전 지시의 응답 턴이 아직 끝나지 않았을 때(`instructionBusy`) 다음 항목을 막는가.
 * 화자 전환 첫 발화만 막지 않는다 — 직전 지시가 맥락 주입(확인 권유 안내)이면 응답을 유발하지 않아, 참가자가
 * 말하기 전까지 턴 완료가 오지 않는다(넘김 지시가 그만큼 묶인다). 전송 시점은 `relayGreeting` 보류 큐가 정한다.
 */
export function instructionBusyBlocks(input: {
  busy: boolean;
  next: PendingInstruction | undefined;
}): boolean {
  if (!input.busy) return false;
  return input.next?.speakerSwitch !== true;
}

// ── T118 / R-2 — 오퍼 전달 실패의 롤백 범위(§25.5 (4)) ────────────────────────────

/**
 * 이 오류로 실패했을 때 **재시도 창을 다시 열어도 되는가**(= `requestedVerifyRef`를 되돌려도 되는가).
 *
 * 되돌리지 않는 셋(`failed-precondition`·`invalid-argument`·`permission-denied`)은 서버가 **같은
 * 입력에 항상 같은 판정**을 내리는 자리라(세션 비활성·카탈로그 불일치·소유권 불일치) 재시도해도
 * 결과가 같고, 그 재시도가 곧 **중복 주입 경로**다.
 * ⛔ 롤백을 통째로 없애지 말 것 — 일시 오류(`unavailable`·`internal`·네트워크)에서 되돌리지 않으면
 * 그 세션에서 확인 무력화가 **영영 뜨지 않는다**(기능 소실 > 중복 주입).
 */
export function shouldRetryVerifyOffer(error: unknown): boolean {
  const raw = (error as { code?: unknown } | null)?.code;
  if (typeof raw !== "string") return true; // 네트워크 실패 등 코드가 없는 실패 — 재시도 가능
  // Firebase 콜러블은 `functions/failed-precondition` 형태로 준다.
  const code = raw.includes("/") ? raw.slice(raw.indexOf("/") + 1) : raw;
  return !["failed-precondition", "invalid-argument", "permission-denied"].includes(code);
}

// ⭐ T110(§22.1 C10) — `spellOutDisplayNumber`는 **삭제**했다. 호 전환 모델에는 번호 카드가 없어
// 호출부가 사라졌고, 쓰는 곳이 없는 export는 죽은 코드다(G77 취지). 스크린리더가 번호를 수사로
// 읽는 위험 자체가 "읽어 줄 번호가 없다"로 소멸했다.
