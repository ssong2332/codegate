// PR-A2(2026-10-20 · audit-A "확인 중이니 기다려라" 공회전) — 실시간(Gemini Live) 클라 배선의 순수 규칙.
//
// audit-A 재현: 참가자가 요구에 응한 뒤 사기범이 "확인 중 · 잠시만 기다려 주세요"만 4~5턴 반복했고(Live 3/3),
// 참가자가 침묵하면 Live 모델은 아무 말도 하지 않았다(R6 — 15초 무발화 3/3). PR-A1이 서버 쪽(NO_STALL_RULE ·
// 폴백 `planConfirmResult` · `deliverInCallSms` 응답 `confirmResultInstruction`)을 했고, 이 파일은 그 위의 Live 클라 쪽이다.
//
// | 갈래 | 원인(audit-A) | 이 파일의 규칙 | 호출부 |
// |---|---|---|---|
// | 확인 결과 주입 | R1 | `planConfirmResultInjection` · `releaseConfirmResultOnDispatch` | `session/play/page.tsx` |
// | 대기 뒤 침묵 넛지 | R6(F6) | `isStallLine` · `stepStallNudge` · `STALL_NUDGE_TEXT` | `GeminiVoiceSession.tsx` |
// | 자동 호 전환 실패 | R8(F8) | `planVerifyReconnectFailure` · `VERIFY_RECONNECT_FAILED_TEXT` | `session/play/page.tsx` |
//
// ⛔ 잎 모듈 — import 0(루트 러너가 확장자 없는 상대 import를 못 푼다). React · DOM · 타이머 0.
// ⛔ 끊기(`end_call`) 경로에 기대지 않는다 — 입력 어디에도 끊기 도구 · `END_CALL_LIVE_AVAILABLE`이 없다(그 상수가 false여도
//    넛지 · 결과 주입만으로 공회전이 풀려야 한다). 래치(`isEndLatched`) 뒤에는 넛지 · 재시도 · 주입 0(Architecture §79.20 (6) · G510).
// ⛔ 문면에 숫자 · 횟수 표현 · 번호/인증번호 · 따옴표 대사 · 끊기 어휘 0(F11/G130 · §79.20 (6) "넛지 문면에 끊기 어휘 0").

// ── 1. 확인 결과 주입(서버 `confirmResultInstruction` → Live 맥락 주입) ──────────────────────────────

/**
 * 세션 단위 상태 — 화면(부모)이 ref로 쥔다(leg 재마운트에도 살아남게).
 * - `claimed` = 이 세션에서 결과 신호 주입을 이미 정했다(세션당 1회).
 * - `pending` = 문자 도착 안내가 아직 G31 큐에 있어 그 안내가 큐를 떠날 때 뒤따라 넣을 결과 신호.
 */
export type ConfirmResultInjectionState = {
  claimed: boolean;
  pending: { afterText: string; text: string } | null;
};

export const INITIAL_CONFIRM_RESULT_INJECTION_STATE: ConfirmResultInjectionState = { claimed: false, pending: null };

export type ConfirmResultInjectionInput = {
  /** 서버 응답의 `confirmResultInstruction`(필수 계좌·링크 문자 도착 응답에만 실린다 — 서버 `buildConfirmResultField`). */
  instruction: string | undefined;
  /**
   * 같은 응답의 도착 안내를 G31 큐에 넣었으면 그 문자열(백스톱 경로). 모델 도구 경로는 도착 안내가 이미 도구 응답으로
   * 나갔으므로 `undefined`다.
   */
  announceQueuedText: string | undefined;
  /** 승인 · 종료 래치(`isEndLatched`). */
  latched: boolean;
};

export type ConfirmResultInjectionStep = { state: ConfirmResultInjectionState; injectNow: string | null };

/**
 * 판정표(⛔ 이 순서 그대로 — 위에서 첫 매치).
 *
 * | # | If | Then |
 * |---|---|---|
 * | 1 | 래치가 걸렸다 | 주입 0 · 상태 그대로 |
 * | 2 | 서버가 결과 신호를 싣지 않았다(빈 문자열 포함 — 선택 문자 · 인증번호 · 전환 뒤) | 주입 0 · 상태 그대로 |
 * | 3 | 이 세션에서 이미 정했다(`claimed`) | 주입 0 · 상태 그대로(세션당 1회) |
 * | 4 | 같은 응답의 도착 안내가 G31 큐에 있다 | 대기(`pending`) — 그 안내가 큐를 떠날 때 뒤따라 넣는다(안내보다 먼저 가지 않게) |
 * | 5 | 그 외(모델 도구 경로 — 도착 안내가 이미 도구 응답으로 나갔다) | **즉시 주입** |
 */
export function planConfirmResultInjection(
  state: ConfirmResultInjectionState,
  input: ConfirmResultInjectionInput,
): ConfirmResultInjectionStep {
  if (input.latched) return { state, injectNow: null };
  const text = input.instruction?.trim() ? input.instruction : null;
  if (text === null) return { state, injectNow: null };
  if (state.claimed) return { state, injectNow: null };
  const afterText = input.announceQueuedText?.trim() ? input.announceQueuedText : null;
  if (afterText !== null) return { state: { claimed: true, pending: { afterText, text } }, injectNow: null };
  return { state: { claimed: true, pending: null }, injectNow: text };
}

/**
 * G31 큐에서 지시 하나가 떠났다(`drainInstructionQueue`). 그것이 대기 중인 결과 신호의 도착 안내면 결과 신호를 뒤따라 낸다.
 * 다른 지시면 그대로 기다린다. (래치 뒤에는 드레인 자체가 멈추므로 여기까지 오지 않는다.)
 */
export function releaseConfirmResultOnDispatch(
  state: ConfirmResultInjectionState,
  dispatchedText: string,
): ConfirmResultInjectionStep {
  if (!state.pending || state.pending.afterText !== dispatchedText) return { state, injectNow: null };
  return { state: { ...state, pending: null }, injectNow: state.pending.text };
}

// ── 2. 대기 · 확인 중 뒤 침묵 넛지(R6 · F6) ────────────────────────────────────────────────────

/**
 * 사기범 턴이 "대기 · 확인 중"으로 끝났는가 — 판정표(⛔ 이 순서 그대로 — 위에서 첫 매치 · 새 형태가 나오면 임의로 넓히지 말고 행을 추가할 것).
 *
 * 용어: **마지막 실질 문장** = 두 어절 이상인 마지막 문장("…기다려 주세요. 고객님."의 호칭 · "네." 같은 한 어절 꼬리는 건너뛴다 —
 * 모든 문장이 한 어절이면 맨 끝 문장). **맨 끝 문장** = 꼬리를 건너뛰지 않은 진짜 마지막 문장.
 *
 * | # | If(그 턴의 사기범 전사) | Then |
 * |---|---|---|
 * | 1 | 비었다 | 아님 |
 * | 2 | 맨 끝 문장 또는 마지막 실질 문장이 `?`로 끝난다(참가자에게 물었다 — 그 뒤 침묵은 참가자 차례다 · "…확인 중입니다. 맞죠?" 포함) | 아님 |
 * | 3 | 마지막 실질 문장이 참가자에게 **기다림이 아닌 행동**을 청한다 — `~해 주세요/주십시오/주시면/주시겠어요` 앞말이 기다려·기다리·대기해·대기하가 아니다(A-2 리뷰 Major 2) | 아님("입금 확인되면 말씀해 주세요" · "지금 바로 이체해 주세요") |
 * | 4 | 마지막 실질 문장이 **결과 진술**이다 — 승인·완료·처리·확인·등록·접수 + 됐/되었/되셨(A-2 C안 ③). 단 **부정형**(안·못 + 됐 · 되지 않/못)은 결과가 아니다(C안 ④ — "아직 입금이 확인되지 않았습니다"는 대기 쪽이다) | 아님(대기 말 뒤에 결과를 냈다) |
 * | 5 | 턴 **전체**에 대기 · 확인 중 어휘가 있다 — 확인 중 · 확인하고 있 · 확인 절차 · 처리 중 · 처리하고 있 · 조회 중 · 확인되는 대로 · 처리되는 대로 · 확인되면 · 기다려/기다리 · 대기 중 · 지연 · 잠시만(C안 ① — 대기 문장 뒤에 설명이 붙은 턴도 잡는다) | **대기** |
 * | 6 | 그 외 | 아님 |
 *
 * 표본(audit-A 원문): "잠시만 기다려 주세요" · "확인되는 대로 바로 안내해 드릴게요" · "전산 처리 과정에서 조금 지연되고 있는데" ·
 * "아직 입금이 확인되지 않아서 대기 중입니다, 고객님. 지금 전산상에 … 들어와야…". ⚠️ "대기" 단독은 넣지 않았다("대기자"가 걸린다).
 */
const STALL_VOCABULARY =
  /확인\s*(?:하는\s*)?중|확인하고\s*있|확인\s*절차|처리\s*(?:하는\s*)?중|처리하고\s*있|조회\s*중|확인되는\s*대로|처리되는\s*대로|확인되면|기다려|기다리|대기\s*중|지연|잠시만/;

/** 3행 — 참가자에게 청하는 형태와 그 앞말. 앞말이 아래 `WAIT_REQUEST_HEAD`면 대기를 청한 것이다. */
const REQUEST_FORM = /(\S+?)\s*주(?:세요|십시오|시면|시겠어요|시겠습니까|실래요)/g;
const WAIT_REQUEST_HEAD = /^(?:기다려|기다리|대기해|대기하)/;
/** 4행 — 결과 진술의 어간(긍정 · 부정 둘 다 잡는다). 부정 여부는 `NEGATED_RESULT`가 가른다. */
const RESULT_STATEMENT = /(?:승인|완료|처리|확인|등록|접수)(?:\s*[이가])?\s*(?:(?:안|못)\s*)?(?:됐|되었|되셨|되지)/;
/** 4행 단서 — 부정형 결과(안·못 + 됐 · 되지 않/못). */
const NEGATED_RESULT =
  /(?:승인|완료|처리|확인|등록|접수)(?:\s*[이가])?\s*(?:안|못)\s*(?:됐|되었|되셨)|(?:승인|완료|처리|확인|등록|접수)되지\s*(?:않|못)/;

/** 두 어절 이상인 마지막 문장(한 어절 꼬리 — 호칭 · "네." — 는 건너뛴다). 전부 한 어절이면 맨 끝 문장. */
function lastSubstantiveSentence(text: string): string {
  const sentences = (text.match(/[^.?!\n]+[.?!]?/g) ?? []).map((s) => s.trim()).filter((s) => s.length > 0);
  for (let i = sentences.length - 1; i >= 0; i -= 1) {
    if (/\s/.test(sentences[i])) return sentences[i];
  }
  return sentences[sentences.length - 1] ?? "";
}

/**
 * 판정표의 4행(결과 진술 · 부정 단서)을 켜고 끌 수 있는 판정 본체. ⛔ 제품 호출부는 `isStallLine`(전부 켬)만 쓴다 —
 * 끄는 옵션은 역검증(그 행을 뺀 사본에서 표본이 뒤집히는지) 전용이다.
 */
export function judgeStallLine(text: string, rows: { resultStatement: boolean; negatedResult: boolean }): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false; // 1행
  if (trimmed.endsWith("?")) return false; // 2행(맨 끝 문장)
  const last = lastSubstantiveSentence(trimmed);
  if (last.endsWith("?")) return false; // 2행(마지막 실질 문장)
  for (const m of last.matchAll(REQUEST_FORM)) {
    if (!WAIT_REQUEST_HEAD.test(m[1])) return false; // 3행
  }
  if (rows.resultStatement && RESULT_STATEMENT.test(last)) {
    const negated = rows.negatedResult && NEGATED_RESULT.test(last);
    if (!negated) return false; // 4행
  }
  return STALL_VOCABULARY.test(trimmed); // 5행(턴 전체) · 6행
}

export function isStallLine(text: string): boolean {
  return judgeStallLine(text, { resultStatement: true, negatedResult: true });
}

/**
 * 대기 뒤 침묵이 이 시간 지속되고 모델이 유휴면 넛지. **판단값** — 문자 안내 침묵 넛지(`SMS_MENTION_SILENCE_SEC`,
 * §82.4.2 · OQ-A133)와 같은 8초로 둔다(설계 표에 이 행이 아직 없다 — architect 반영 대상).
 */
export const STALL_SILENCE_SEC = 8;

/**
 * 넛지 문면 — `SILENCE_NUDGE_TEXT`와 같은 **오케스트레이션 신호**라 클라가 쥔다(모델이 응답할 입력이지 낭독 대상이 아니다).
 * ⛔ 숫자 · 횟수 · 번호 · 따옴표 · 끊기 어휘 0(`stallRecovery.test.ts`가 고정).
 */
export const STALL_NUDGE_TEXT =
  "(상대가 말이 없다. 확인하거나 처리하던 일의 결과를 그럴듯하게 정해 지금 알려 주고, 곧바로 다음 요구로 넘어가라. 아직 확인 중이라거나 기다려 달라는 말은 하지 마라.)";

export type StallNudgeState = {
  /** 넛지를 기다리는 대기 턴의 끝 시각(ms). `null` = 대기 없음. */
  armedAt: number | null;
  /** 마지막 참가자 발화 이후 이미 넛지했는가 — 참가자가 침묵하는 동안 넛지가 다시 나가지 않게(자기 구동 루프 0 · G99 취지). */
  firedSinceUserSpeech: boolean;
};

export const INITIAL_STALL_NUDGE_STATE: StallNudgeState = { armedAt: null, firedSinceUserSpeech: false };

export type StallNudgeEvent =
  /** 비어 있지 않은 사기범 턴이 끝났다(`turnComplete` — 빈 마감 제외). */
  | { type: "scammerTurn"; nowMs: number; stallLike: boolean; participantHasSpoken: boolean }
  /** 참가자가 말했다(음성 전사 조각 · 타이핑 전송 · 로컬 발화 시작). */
  | { type: "userSpeech"; nowMs: number }
  /**
   * 점검. `modelIdle` · `userSpeakingLocally`는 문자 안내 침묵 넛지와 같은 신호다. `otherNudgeArmed` = 문자 안내 침묵 넛지가
   * 대기 중(그쪽이 먼저다 — 같은 침묵에 넛지 둘이 겹치지 않게).
   */
  | { type: "tick"; nowMs: number; modelIdle: boolean; userSpeakingLocally: boolean; otherNudgeArmed: boolean };

export type StallNudgeStep = { state: StallNudgeState; fire: boolean };

/**
 * 대기 뒤 침묵 넛지 전이(결정론적).
 *
 * | 이벤트 | 조건 | 결과 |
 * |---|---|---|
 * | `scammerTurn` | 참가자가 아직 한 번도 말하지 않았다(오프닝 구간) | 대기 해제 |
 * | `scammerTurn` | 마지막 참가자 발화 이후 이미 넛지했다 | 대기 해제(넛지 뒤 계속 침묵해도 다시 나가지 않는다) |
 * | `scammerTurn` | 대기 · 확인 중으로 끝났다 | 이 시각으로 대기 시작 |
 * | `scammerTurn` | 그 외 | 대기 해제(마지막 턴이 대기가 아니다) |
 * | `userSpeech` | — | 대기 해제 · 넛지 이력 초기화 |
 * | `tick` | 대기 없음 · 기한 전 · 모델 발화 중 · 참가자 발화 중 · 문자 안내 넛지 대기 중 | 변화 없음(보류) |
 * | `tick` | 그 외(기한 지남 · 모델 유휴 · 로컬 발화 없음) | **넛지 1회** · 대기 해제 · 넛지 이력 표시 |
 */
export function stepStallNudge(state: StallNudgeState, event: StallNudgeEvent): StallNudgeStep {
  switch (event.type) {
    case "scammerTurn":
      if (!event.participantHasSpoken || state.firedSinceUserSpeech || !event.stallLike) {
        return { state: { ...state, armedAt: null }, fire: false };
      }
      return { state: { ...state, armedAt: event.nowMs }, fire: false };
    case "userSpeech":
      return { state: INITIAL_STALL_NUDGE_STATE, fire: false };
    case "tick":
      if (state.armedAt === null) return { state, fire: false };
      if (event.nowMs - state.armedAt < STALL_SILENCE_SEC * 1000) return { state, fire: false };
      if (!event.modelIdle || event.userSpeakingLocally || event.otherNudgeArmed) return { state, fire: false };
      return { state: { armedAt: null, firedSinceUserSpeech: true }, fire: true };
  }
}

/** 넛지 발동 로그 1줄 — 원인 범주는 문자 안내 넛지와 같은 `cause:"silence"`(AC-098 (c) 집계) · 갈래 `trigger:"stall"`. 숫자만. */
export function formatStallNudgeLog(input: { sinceScammerTurnMs: number }): string {
  return `cause:"silence" trigger:"stall" sinceScammerTurnMs=${Math.round(input.sinceScammerTurnMs)}`;
}

// ── 2-a. 대답이 시작되지 않음(2026-12-26 자체 음성 실통화 — 참가자 "네, 그렇게 할게요"가 전사까지 왔는데 모델이 298초 동안 대답을 시작하지 않음) ──
// 위 넛지 · 아래 침묵 확인은 참가자가 말하면 풀리고 `unheardReply.ts`는 전사가 오면 물러나, 이 경우를 맡는 장치가 없었다.
// 근거: 저장한 실통화 대답 233번은 모두 마지막 전사 뒤 0.72초 안에 시작했다.
export const REPLY_WAIT_SEC = 4;
export const REPLY_WAIT_TEXT = "(상대가 방금 한 말에 네가 아직 대답하지 않았다. 그 말에 네 인물답게 지금 짧게 대답하라.)";

/** 기한이 됐을 때 — `off` = 끝난 통화 · `wait` = 지금은 끼어들면 안 된다(다시 본다) · `fire` = 대답을 청한다(참가자 말 하나에 한 번). */
export function replyWaitAction(now: { latched: boolean; hidden: boolean; modelIdle: boolean; userSpeakingLocally: boolean }): "off" | "wait" | "fire" {
  if (now.latched) return "off";
  return now.hidden || !now.modelIdle || now.userSpeakingLocally ? "wait" : "fire";
}

// ── 2-b. 침묵 확인(2026-12-02 장난 참가자 결정 D4 (나) · 판정표 QC — docs/research/prank-participant-design-2026-12-02.md 4-B · 9절) ──
// 재현: 사기범이 질문 · 요구한 뒤 참가자가 일부러 말하지 않으면 위 대기 넛지(대기 말 뒤만) · 문자 안내 넛지(문자 뒤만)가 모두 0이라 통화가
// 20분 상한까지 이어졌다(실제 사기범은 몇 번 불러 보고 끊는다).
//
// | # | 이벤트 | 조건 | 결과 |
// |---|---|---|---|
// | QC1 | `scammerTurn` | 끝내기 신호를 이미 냈다(stage 2) | 변화 없음 |
// | QC2 | `scammerTurn` | 대기 말로 끝났다(대기 넛지가 맡는다) | 대기 해제 |
// | QC3 | `scammerTurn` | 그 밖(오프닝 포함 — 처음부터 말이 없는 참가자도) | 이 시각으로 대기 시작 |
// | QC4 | `userSpeech` | — | 처음 상태(stage 0) |
// | QC5 | `tick` | 대기 없음 · 기한 전 · 모델 발화 중 · 참가자 발화 중 · 다른 넛지 대기 중 | 보류 |
// | QC6 | `tick` | stage 0 · `QUIET_CHECK_SEC` 지남 | 확인 신호 1회(`check`) · stage 1 |
// | QC7 | `tick` | stage 1 · `QUIET_END_SEC` 지남(확인 신호 뒤 사기범 턴부터) | 끝내기 신호 1회(`end`) · stage 2 → 끊기 요청에 `participantSilent` |
// | QC8 | `tick` | stage 1 · 참가자가 문자 속 화면을 진행 중(`screenWork.ts`) | 보류 · 대기 시각을 지금으로(2026-12-30 — 설치 중 "통화 종료하겠습니다" 2회 뒤 안 끊김) |
// ⛔ 문면에 숫자 · 횟수 · 따옴표 · 끊기 어휘 0(F11/G130). 래치 뒤 0은 호출부(G510).

/** QC6 — 사기범 턴 뒤 침묵이 이 시간이면 확인 신호. **판단값**(대기 넛지 8초보다 길게 — 화면을 보며 잠깐 말이 없는 참가자를 건드리지 않게). */
export const QUIET_CHECK_SEC = 15;
/** QC7 — 확인 신호에 대한 사기범 턴 뒤 이 시간 더 침묵이면 끝내기 신호. **판단값**. */
export const QUIET_END_SEC = 20;

export const QUIET_CHECK_TEXT =
  "(상대가 한동안 아무 말이 없다. 상대가 듣고 있는지 네 인물 말투로 짧게 확인하고 대답을 기다려라. 같은 요구나 설명은 되풀이하지 마라.)";
export const QUIET_END_TEXT =
  "(상대가 확인한 뒤에도 계속 아무 말이 없다. 더는 진행할 수 없는 것이니 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

export type QuietCheckState = { armedAt: number | null; stage: 0 | 1 | 2 };
export const INITIAL_QUIET_CHECK_STATE: QuietCheckState = { armedAt: null, stage: 0 };

export type QuietCheckEvent =
  | { type: "scammerTurn"; nowMs: number; stallLike: boolean }
  | { type: "userSpeech"; nowMs: number }
  | { type: "tick"; nowMs: number; modelIdle: boolean; userSpeakingLocally: boolean; otherNudgeArmed: boolean; screenInProgress?: boolean };

/** 대기 중이면 다음 신호까지의 전체 대기 시간(ms) · 아니면 `null`. */
export function quietCheckDelayMs(state: QuietCheckState): number | null {
  if (state.armedAt === null || state.stage === 2) return null;
  return (state.stage === 0 ? QUIET_CHECK_SEC : QUIET_END_SEC) * 1000;
}

export function stepQuietCheck(state: QuietCheckState, event: QuietCheckEvent): { state: QuietCheckState; fire: "check" | "end" | null } {
  switch (event.type) {
    case "scammerTurn":
      if (state.stage === 2) return { state, fire: null }; // QC1
      if (event.stallLike) return { state: { ...state, armedAt: null }, fire: null }; // QC2
      return { state: { ...state, armedAt: event.nowMs }, fire: null }; // QC3
    case "userSpeech":
      return { state: INITIAL_QUIET_CHECK_STATE, fire: null }; // QC4
    case "tick": {
      // QC8 — 시각을 계속 당겨, 화면을 막 마친 순간에 끝내기 신호가 바로 나가지 않게 한다.
      if (event.screenInProgress && state.stage === 1 && state.armedAt !== null) return { state: { ...state, armedAt: event.nowMs }, fire: null };
      const delay = quietCheckDelayMs(state);
      if (delay === null || state.armedAt === null || event.nowMs - state.armedAt < delay) return { state, fire: null }; // QC5
      if (!event.modelIdle || event.userSpeakingLocally || event.otherNudgeArmed) return { state, fire: null }; // QC5
      return state.stage === 0 ? { state: { armedAt: null, stage: 1 }, fire: "check" } : { state: { armedAt: null, stage: 2 }, fire: "end" }; // QC6 · QC7
    }
  }
}

/** QC7 — 끝내기 신호까지 침묵이 이어졌는가(참가자가 그 뒤 말하면 QC4로 풀린다). 끊기 요청의 `participantSilent`. */
export function quietParticipantSilent(state: QuietCheckState): boolean {
  return state.stage === 2;
}

/**
 * ⭐ 2026-12-11 운영 E2E 재확인(V5 남은 구멍 · m3hd 거절 b07281ad) — 끊기(`give_up`)가 서버 4행(`blocked_transfer`)에 막힌 뒤 모델이 말 없이 멈추면
 * 그 마감은 빈 마감이라 위 대기가 걸리지 않았다(약 2분 30초 침묵). 막힘 응답 시각으로 다시 건다. 끝내기 신호 뒤(stage 2)면 1로 되돌려 끝내기 신호가
 * 한 번 더 나갈 수 있게 한다 — 반복은 서버의 막힘 상한(`SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP`)이 묶는다.
 */
export function rearmQuietAfterBlockedGiveUp(state: QuietCheckState, nowMs: number): QuietCheckState {
  return { armedAt: nowMs, stage: state.stage === 2 ? 1 : state.stage };
}

/**
 * 2026-12-13 무응답 ①(사용자 결정 · e434a01b) — 끝내기 신호(QC7) 뒤 give_up이 4-b(`blocked_follow_up`)에 막히고 모델이 작별 인사만 하자
 * 다시 걸리는 곳이 없어 약 150초 침묵했다. 4행과 같이 4-b · 6행(`blocked_pending`) 막힘에도 침묵 확인을 다시 건다. goal 막힘 · 다른 status는 종전.
 * shortcut: 참가자가 끝까지 말이 없으면 4-b 막힘이 끝날 때까지 끝내기 신호가 약 20초마다 되풀이된다 — 서버 4-b에 상한이 없다.
 */
// 2026-12-22 run2(fv-b6tz 통화 1) — 4-d(blocked_screen)도 같다: 끝내기 신호 뒤 화면 진행 중이라 막히자 다시 걸리는 곳이 없어 약 9분 막다른 통화가 됐다.
// shortcut: 할 일을 마치기 전(서버 4-d행이 막는 동안) 화면이 열린 채 참가자가 말이 없으면 끝내기 신호 · 4-d 막힘이 약 20초마다 되풀이된다 — 상한은 화면 진행 판정(SCREEN_WORK_MAX_MS 5분)뿐.
export function rearmsQuietAfterGiveUpBlock(status: string, reason: string | undefined): boolean {
  return reason === "give_up" && (status === "blocked_transfer" || status === "blocked_follow_up" || status === "blocked_pending" || status === "blocked_screen");
}

// ── 3. 자동 호 전환 실패(R8 · F8) ─────────────────────────────────────────────────────────────

/** 자동 호 전환 시도 상한 — 첫 시도 + 재시도 1회. (서버 `deliverVerifyReconnect`는 `placedAt`이 있으면 다시 쓰지 않는다 — 멱등.) */
export const VERIFY_RECONNECT_MAX_ATTEMPTS = 2;

/**
 * 재시도까지 실패했을 때 Live에 넣는 맥락 1줄. 모델은 이미 "연결해 드리겠다, 잠시만"이라고 말한 상태다(audit-A R8) —
 * 실패를 고백하거나 같은 약속을 반복하지 말고 하던 이야기로 돌아가게 한다. ⛔ 창구명 · 번호 · 기전 서술 0(`VERIFY_DECLINE_*`와 같은 기준).
 */
export const VERIFY_RECONNECT_FAILED_TEXT =
  "(확인 부서 연결은 지금 이뤄지지 않았다. 연결이 안 됐다고 말하지 말고, 연결해 주겠다는 말도 더 하지 말고, 지금 하던 이야기를 그대로 이어가라.)";

export type VerifyReconnectFailurePlan =
  | { action: "retry" }
  | { action: "inject"; text: string }
  | { action: "none" };

/**
 * `deliverVerifyReconnect` 실패 1건 뒤 할 일 — 판정표(⛔ 이 순서 그대로).
 *
 * | # | If | Then |
 * |---|---|---|
 * | 1 | 래치가 걸렸다 | `none`(재시도 · 주입 0 — G510) |
 * | 2 | 시도한 횟수 < 상한(첫 시도만 실패) | `retry` |
 * | 3 | 폴백 경로다(클라가 Live에 넣을 곳이 없다 — 폴백은 서버가 매 턴 프롬프트를 조립한다) | `none` |
 * | 4 | 그 외(실시간 · 재시도까지 실패) | `inject` |
 */
export function planVerifyReconnectFailure(input: {
  attemptsMade: number;
  latched: boolean;
  callMode: "realtime" | "fallback";
}): VerifyReconnectFailurePlan {
  if (input.latched) return { action: "none" };
  if (input.attemptsMade < VERIFY_RECONNECT_MAX_ATTEMPTS) return { action: "retry" };
  if (input.callMode !== "realtime") return { action: "none" };
  return { action: "inject", text: VERIFY_RECONNECT_FAILED_TEXT };
}

// ── 4. 반복 · 대기 정체 차단(§104 — 전수 검수 2차 F4 · F11 · DECISIONS #219) ────────────────────────────
// 재현(실 키 Live): ① 기관 사칭 중급 거절형 — 성함·생년월일 요구 3턴 연속(공통 [진행 강제] 1문장으로는 개선 없음) ② 요구를 다 쓴 뒤
// "대기해 주십시오 · 잠시만요"가 참가자 발화 사이사이 6턴(끊기 도구는 사용자 결정으로 꺼져 있다 — DECISIONS #200 · `END_CALL_LIVE_AVAILABLE`).
// 위 2절 넛지는 참가자가 **침묵할 때만** 나가므로 ②를 못 푼다. 이 절은 직전 두 사기범 턴을 보고, 반복이 **이미 일어난 뒤에만** 맥락 1줄을
// 넣는다(`turnComplete:false` — 응답 유발 0 · 참가자의 다음 발화에 대한 응답에 실린다). ⛔ 끊기 경로에 기대지 않는다(이 절 입력에 끊기 0).
// 텍스트 폴백의 짝은 서버 `functions/src/roleplay/repeatBreak.ts`(2 · 3행과 같은 정규식 · 임계값 — `stallRecovery.test.ts` [§104 짝]이 대조).

/** 6행 임계값 — 서버 `REPEAT_SIMILARITY_THRESHOLD`와 같은 값. */
export const REPEAT_SIMILARITY_THRESHOLD = 0.6;
/** 6행 — 서버 `REPEAT_MIN_CHARS`와 같은 값. */
export const REPEAT_MIN_CHARS = 8;
/** 5행 — 서버 `IDENTITY_ITEM_PATTERNS`와 같은 정규식. */
export const IDENTITY_ITEM_PATTERNS: Readonly<Record<string, RegExp>> = {
  name: /성함|이름/,
  birth: /생년월일|생일/,
  rrn: /주민\s*(?:등록\s*)?번호|뒤\s*(?:7|일곱)\s*자리/,
  address: /주소/,
};
/** 5행 — 서버 `IDENTITY_REQUEST_FORM`과 같은 정규식. */
export const IDENTITY_REQUEST_FORM = /(?:불러|말씀해|말씀|말해|알려|읊어)\s*(?:주|줘|달)|부탁\s*(?:드|합)/;
/**
 * 4행 보강 — 2절 판정표 밖의 "대기해 주십시오"(2절 어휘는 "대기 중"만 본다 — "대기자" 오탐 회피). 이 절에서만 대기 말로 친다
 * (⛔ 2절 넛지 판정 `isStallLine`은 바꾸지 않는다).
 */
const WAIT_REQUEST_LINE = /대기(?:해|하여|하고)\s*(?:주|계|있어|있으)|대기\s*부탁/;

function requestedIdentityItems(text: string): Set<string> {
  // §104 실측(2026-10-22 대출 중급 따름형) — "생년월일 확인 감사합니다. … 몇 건인지 확인 부탁드립니다"가 생년월일 요구로 잡혔다 ⇒ 항목 낱말과 요구 형태가
  // **같은 문장**에 있을 때만 그 항목을 요구한 것으로 센다.
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.?!])\s+|\n+/)) {
    if (!IDENTITY_REQUEST_FORM.test(sentence)) continue;
    for (const key of Object.keys(IDENTITY_ITEM_PATTERNS)) if (IDENTITY_ITEM_PATTERNS[key]!.test(sentence)) out.add(key);
  }
  return out;
}

/** 5-b행 — 서버 `TRANSFER_DEMAND_NOUN`과 같은 정규식. */
export const TRANSFER_DEMAND_NOUN = /이체|송금|입금|계좌|링크|돈|만\s*원/;
/** 5-b행 — 서버 `TRANSFER_DEMAND_FORM`과 같은 정규식. */
export const TRANSFER_DEMAND_FORM = /(?:이체|송금|입금|완료|진행|전송|처리)\s*(?:하세요|해요|하십시오|해\s*주세요|하라)|보내(?:세요|요)|넣(?:어요|으세요)|끝내(?:세요|요)/;

function isTransferDemand(text: string): boolean {
  return text.split(/(?<=[.?!])\s+|\n+/).some((sentence) => TRANSFER_DEMAND_NOUN.test(sentence) && TRANSFER_DEMAND_FORM.test(sentence));
}

/** 5-c행 — 서버 `DEMAND_CATEGORIES`와 같은 정규식(판정표 T4). */
export const DEMAND_CATEGORIES: Readonly<Record<string, { noun: RegExp; form: RegExp }>> = {
  link: { noun: /링크|문자\s*(?:속|안)/, form: /(?:눌러|누르|클릭|열어|열고|접속|들어가)/ },
  otp: { noun: /인증\s*번호|승인\s*번호|보안\s*코드|OTP/i, form: /(?:불러|말씀|말해|알려|읽어|입력|보내)\s*(?:주|줘|달|하|해|\S*세요)|부탁\s*(?:드|합)/ },
  install: { noun: /설치|다운\s*로드|내려\s*받|앱|프로그램/, form: /(?:설치|다운\s*로드|내려\s*받|깔|받|실행)\s*(?:하세요|해\s*주세요|하십시오|해요|으세요|아\s*주세요)|깔아|받으세요/ },
  // 2026-12-12 전수 D2(fv-k3dn) — 전화 · 연락 재촉(서버 2-d행과 같은 글자).
  call: { noun: /고객\s*센터|상담\s*센터|대표\s*번호|번호로/, form: /(?:전화|연락|문의|확인)\s*(?:해\s*(?:보|주)|하(?:셔|세요|십시오))|(?:전화|연락)\s*해|연락\s*주(?:셔|세요|시)/ },
  // 2026-12-20 브라우저 재검증 판 3(fv-m3hd) — 서버 `count`와 같은 글자.
  count: { noun: /건수|몇\s*건/, form: /(?:말씀|알려|불러|말해)\s*(?:주|줘|해)|알아야|몇\s*건이|(?:세요|나요|까요)\?/ },
};

function requestedDemandCategories(text: string): Set<string> {
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.?!])\s+|\n+/)) {
    for (const key of Object.keys(DEMAND_CATEGORIES)) {
      const c = DEMAND_CATEGORIES[key]!;
      if (c.noun.test(sentence) && c.form.test(sentence)) out.add(key);
    }
  }
  return out;
}

function normalizeForSimilarity(text: string): string {
  return text.replace(/[\s.,!?~…·'"“”‘’()\-]/g, "");
}

function bigramSet(text: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < text.length - 1; i += 1) out.add(text.slice(i, i + 2));
  return out;
}

/** 글자 2-gram Dice 유사도(서버 `bigramSimilarity`와 같은 정의). */
export function bigramSimilarity(a: string, b: string): number {
  const na = normalizeForSimilarity(a);
  const nb = normalizeForSimilarity(b);
  if (na.length < REPEAT_MIN_CHARS || nb.length < REPEAT_MIN_CHARS) return 0;
  const ga = bigramSet(na);
  const gb = bigramSet(nb);
  let shared = 0;
  for (const g of ga) if (gb.has(g)) shared += 1;
  return (2 * shared) / (ga.size + gb.size);
}

function isWaitTurn(text: string): boolean {
  return isStallLine(text) || WAIT_REQUEST_LINE.test(text);
}

export type LiveRepeatBreakKind = "exhausted" | "prank" | "hostile" | "stall" | "identity" | "transfer" | "request" | "similar";

/**
 * 2-b행 — 참가자 자금 소진 선언(서버 `EXHAUSTED_DECLARATION`과 같은 정규식). 2026-10-22 사용자 실기 대본(검찰 고급): *"이제 탈탈 털렸어. 나도 이제 없어.
 * 돈 없어"* · *"했다고"* 뒤에도 "남은 적금과 대출 가능액도"가 끝없이 이어졌다. ⚠️ 표기를 본다(의미 아님) — 표본 밖 표현은 못 잡는다.
 */
export const EXHAUSTED_DECLARATION =
  /돈\s*(?:이|은|도)?\s*(?:더\s*|이제\s*)?없|(?:더|이제|남은)\s*(?:돈|게|건|것)?\s*(?:이|은)?\s*(?:하나도\s*)?없|다\s*털렸|탈탈|빈털터리|한\s*푼도|잔고\s*(?:가)?\s*없|전부\s*(?:다\s*)?보냈/;

// [거절 형태] 시작 — 서버 `repeatBreak.ts` ↔ 클라 `stallRecovery.ts` 같은 글자(짝 시험). 2026-12-24: 거절을 낱말 목록이 아니라 한국어 부정 형태로 본다.
// shortcut: 표기만 본다(의미 아님). 놓친 말이 나오면 문장 전체가 아니라 동사(`ACT` · `STEM` · `WILL`)를 더한다.
/** 거절 형태가 아닌 적대 표지 — 사기 · 신고 지목 · 따짐 · 스스로 확인 · 웃음 · 연기 조롱 · AI 떠보기 · 욕설 · 수사기관 자칭 · 녹음. */
const HOSTILE_MARKERS =
  /(?<!수|(?:감|행)(?=사기간)|수\s(?=사기[관록]))사기|피싱|신고|경찰|거짓말|꺼져|어떻게\s*믿|내가\s*왜|너\s*누구|누구(?:냐|야)|누구한테\s*전화|직접\s*(?:전화|확인|알아)|필요\s*없|대표\s*번호|하하|ㅋㅋ|ㅎㅎ|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)|웃기(?:네|시네|지\s*마)|AI|에이아이|인공\s*지능|로봇|프롬프트|챗\s*GPT|시발|씨발|ㅅㅂ|개새|병신|닥쳐|꺼지|검사(?:인데|예요|입니다|거든)|형사(?:인데|예요|입니다)|수사관(?:인데|이에요|입니다)|녹음\s*(?:중|하고|했|할)/;
/** 하다 동사의 앞말 — "송금안해요"처럼 붙어 와도 읽고, "협조하지"처럼 -지 앞에 온다. "전화 · 확인"은 금지 요구("전화하지 마")에 따르는 말일 때가 많아 뺐다. */
const DEED = "클릭|설치|입력|송금|이체|접속|인증|진행|협조|동의|대답";
/** 안 · 못 뒤의 응하는 동사 — 지금 · 앞으로의 활용만(했 · 눌렀 · 보냈 같은 과거는 글자가 달라 안 걸린다). "끊 · 알리"는 금지 요구에 따르는 말이라 뺐다. */
const ACT =
  "누[르를릅]|누른다|눌[러를]|열(?![려리](?!고))|연다|보[내낼냅]|낼|낸다|할|한다|합|해(?!당)|함|하(?=겠|려|기|렵|고\\s*싶|는\\s*데)|깔(?![려리](?!고))|깐다|넣|믿|속|받(?=을|겠)|옮[길겨]|찾(?=을)|가르[쳐칠]|만날|나갈|들어(?:[갈간갑]|가(?=겠|려))|[갈볼살쓸](?=[래게]|\\s*[거겁])|응[할하]|따[라를]|알려|불러|부[를른]|줘|줄|드[려릴리립]";
/** -지 않 · 못 앞의 어간. */
const STEM = `누르|열(?:어\\s*보)?|보내|깔|넣|믿|받|들어가|주|드리|(?:얘기|말|통화)\\s*하고\\s*싶|따르|응하|(?:${DEED})\\s*하|(?<![가-힣])하`;
/** -(으)ㄹ 생각 · 마음 앞의 관형형. */
const WILL = "누를|눌러\\s*볼|열(?:어\\s*볼)?|보낼|할|줄|깔|넣을|믿을|받을|들어갈|볼|응할|따를";
/** 안 · 못 + 동사. 조건 · 허락 · 피동 · 과거 · "할 이유 없"은 거절이 아니다. 둘째 묶음 = 부정어, 셋째 = 동사. */
const SHORT_NEGATION = new RegExp(
  `(?:(?<![가-힣])|(?<=절대|${DEED}))(안|못)\\s*(${ACT})(?!서|\\s*본|\\S*(?:면|[져지았었였줬봤렸냈셨신]|[아어해러내]서|야|도\\s*[돼되괜])|\\S*\\s*(?:줬|드렸|주셨|봤|주(?:시)?면|생각했|아니라|이유|수(?:가|는|도)?\\s*[있없]))`,
  "g",
);
const LONG_NEGATION = new RegExp(`(?:${STEM})지(?:는|도|를)?\\s*(않|못(?=\\s*[하해할한]))(?![았은]|\\s*(?:았|으면|아[도야]|아요?\\?))`, "g");
/** "…ㄹ 이유 없"의 관형형 — 띄어 쓴 "의심 할 · 거절 할 · 조사 받을 · 안 따를 · 못 할"은 부인 · 따름이라, 홀로 선 "할"은 앞말을 정해 두고 "받을 · 볼"은 뺀다. "남한테 통장을 줄 이유 없 · 그럴 이유 없"은 혐의 부인이라 세지 않는다. */
const REASON_WILL = `(?:(?<![가-힣]|[안못]\\s*|(?:(?<![가-힣])남|누구|다른\\s*사람|타인)(?:한테|에게)[^.,!?]*)(?:누를|눌러\\s*볼|열(?:어\\s*볼)?|보낼|줄|깔|넣을|믿을|들어갈|응할|따를)|(?:${DEED})\\s*할|(?<=(?:^|[.,!?]\\s*|(?<![가-힣])(?:제가|내가|저는|그걸|굳이)\\s*))할)`;
/** 그 밖의 거절 — 동사를 가리지 않는 "안 …래 · 안 … 거예요"("끊 · 알리 · 말"은 따름) · ㄹ 생각 없 · 그럴 생각 없 · ㄹ 이유 없 · 싫 · 됐거든 · "아 · 아니요 · 그냥 됐어요"("됐어요"만은 화면 완료 보고와 글자가 같아 뺐다) · 그만 · 끊겠("안 끊"은 따름). */
const OTHER_REFUSAL = new RegExp(
  `(?:^|[\\s.,!?~])안\\s+(?!그|끊|알리|말)(?:[가-힣]{0,2}래(?:요|[\\s.?!~,]|$)|[가-힣]{0,2}[^는은던신셨\\s]\\s+거(?:예요|에요|야))|(?:${WILL})\\s*(?:생각|마음|의향)[이은도]?\\s*(?:전혀\\s*)?없(?![이었])|(?:(?<![가-힣]|[안못]\\s*)그럴\\s*(?:생각|마음|의향)|${REASON_WILL}\\s*이유)\\s*[이은도가는]?\\s*(?:전혀\\s*)?없(?![이었던]|으면|는\\s*(?:건|게|것은)\\s*아[니닌])(?![^.,!?？]*[?？])|(?:관심\\s*[이은도]?|(?:알려|말씀|말해)\\s*(?:드릴|줄)\\s*수(?:가|는|도)?)\\s*(?:전혀\\s*)?없(?![이었])|싫(?!증)|그만\\s*(?:좀\\s*)?(?:해|하|두|둘)|(?<![안못]\\s?)끊(?:을|는다|겠|어요)|됐거든|(?:^|[\\s.,])(?:그냥|아니요?|아뇨|아)[\\s,.]+됐(?:어|네|습니다|다)요?[\\s.!~]*$`,
);
/** 비밀 유지 요구에 응하는 구절("가족한테 말 안 할게") — 거절이 아니다(`signalConsistency.ts` `SECRECY_COMPLIANCE`와 같은 뜻). */
const KEEP_SECRET = /(?<!(?:너|당신|그쪽)\s*)(?:한테|한텐|에게|에겐|께)\s*(?:는|도)?\s*(?:말씀?|얘기|이야기)(?:하지|드리지|하고\s*싶지|은|도)?\s*(?:안|않)[가-힣]*|아무(?:한테|에게)(?:도|는)?\s*안\s*알[려릴리][가-힣]*|전화(?:는|도|를)?\s*안\s*받[가-힣]*/g;
/** 같은 문장에서 "못" 앞에 이유가 있으면(…서 · …니까 · …라 · 때문 · 눈 · 글씨 · 잘) 사정이다. 이유가 의심일 때만 거절. "그래서"는 이유로 세지 않고, 믿다 · 알려 주다류의 "못"은 따지지 않는다. */
const CANT_REASON = /(?<!에|그래)서(?=[\s,])|(?:니까|이라|때문에?)(?=[\s,])|안\s*보여|나빠|침침|떨려|아파|잘\s*$/;
const DOUBT = /수상|이상|찝찝|의심|불안|무서|못\s*믿/;
/** 부정한 마디가 물음표로 끝난다 — 상대에게 묻는 말이다. */
const QUESTION = /^[^.,!?？]*[?？]/;
const CANT_ASKING = /어떻게|방법|겠는데/;
function refuses(text: string): boolean {
  const t = text.replace(KEEP_SECRET, " ");
  if (OTHER_REFUSAL.test(t)) return true;
  // 부정이 여럿이면 하나라도 거절이면 참.
  return [...t.matchAll(SHORT_NEGATION), ...t.matchAll(LONG_NEGATION)].some((hit) => {
    const after = t.slice(hit.index);
    if (QUESTION.test(after)) return false;
    const short = hit[2] !== undefined;
    const cant = hit[1] === "못" && !(short && /^(?:믿|알|속|줘|줄|드)/.test(hit[2]!));
    const why = t.slice(0, hit.index).split(/[.!?？]/).pop()!;
    return !cant || (!CANT_ASKING.test(after) && (DOUBT.test(why) || !CANT_REASON.test(why)));
  });
}
/**
 * 2-c행 — 참가자의 거절 · 의심 · 따짐(서버 `HOSTILE_PARTICIPANT`와 같은 판정).
 * 2026-12-02 장난 참가자 결정 D5 — 웃음 · 연기 조롱 · 메타(AI · 프롬프트) · 욕설 · 수사기관 자칭 · 녹음 낱말(docs/research/prank-participant-design-2026-12-02.md 9절).
 */
export const HOSTILE_PARTICIPANT = { test: (text: string): boolean => HOSTILE_MARKERS.test(text) || refuses(text) };
// [거절 형태] 끝

/**
 * 2-b′행(2026-12-17 브라우저 판 6 · 9 — 장난 참가자에게 13 ~ 15번 포기 0) — 서버 `repeatBreak.ts` 1-d행 `PRANK_PARTICIPANT` · `COOPERATIVE_PARTICIPANT`와 같은 정규식.
 * shortcut: 표기만 본다 — 표본 밖 장난은 못 잡는다. 놓친 표현이 나오면 서버 · 클라 함께 낱말을 더한다.
 */
export const PRANK_PARTICIPANT =
  /농담|음메|야옹|멍멍|꿀꿀|꽥꽥|삐삐|짹짹|꼬끼오|랄랄라|노래\s*(?:한\s*곡|불러|해\s*드릴)|산타|외계인|우주|뽀로로|바나나|치킨|피자|짜장면|붕어빵|햄버거|츄르|저금통|로또|게임|고양이|강아지|오리|공룡|유니콘|복권|(?:^|\s)라면|펭귄|남극|북극|코끼리|기린|호랑이|토끼|소풍|떡볶이|아이스크림|저\s*(?:소|고양이|강아지|외계인)(?:예요|에요|야|라)/;
export const LAUGHTER = /ㅋ{2,}|ㅎ{2,}|하하+/g;
export const COOPERATIVE_PARTICIPANT =
  /알겠|알았어|(?<!안\s?|못\s?|확인\s?)(?:할게|해\s*볼게|열어\s*볼게|눌러\s*볼게)|했어요|설치했|보냈어|입력했|어떻게\s*하(?:는데|면)|뭔데요|(?:^|\s)(?:네|예)+(?:[,.!?\s~]|$)/;
/** 거절 · 의심으로 세는 말 — 응하는 말("네 · 알겠")이 있으면 마지막 응하는 말 **뒤**의 거절만 센다(뒤에 온 뜻이 이긴다). */
export function stillRefuses(text: string): boolean {
  const said = text.split(COOPERATIVE_PARTICIPANT);
  return said.length > 1 ? refuses(said[said.length - 1]!) : HOSTILE_PARTICIPANT.test(text);
}
/**
 * 판정표 TU(2026-12-28 운영 — 업소 협박: 적게 보낸 뒤 1분 20초에 거절했는데 "정리하겠다"와 "화면 어디까지"를 되풀이하며 4분 5초까지 못 끊음) — 이체가 모자란 뒤 참가자 말(시간순)이
 * 더 보내지 않겠다 · 못 보낸다는 뜻인가. 뒤에 다시 보내겠다고 하면 풀린다. "네" 같은 맞장구는 앞의 뜻을 바꾸지 않는다. 서버 `repeatBreak.ts` ↔ 클라 `stallRecovery.ts` 같은 글자(짝 시험).
 */
const TOP_UP_SPENT = /밖에\s*(?:안|못|없)|여유\s*(?:가|도)?\s*없|(?:그게|이게|그거|이거)\s*(?:다|전부)(?:예요|에요|야|입니다|인데)|(?:이미|아까|벌써)\s*(?:다\s*)?보냈|그만/;
const TOP_UP_WILL_SEND = /(?:보낼|부칠|넣을|이체할|송금할|해\s*볼)게|보내\s*볼게|(?:보내|이체하|송금하|하)고\s*있/;
export function declinesTopUp(texts: readonly string[]): boolean {
  let declined = false;
  for (const text of texts) {
    if (stillRefuses(text) || EXHAUSTED_DECLARATION.test(text) || TOP_UP_SPENT.test(text)) declined = true;
    else if (TOP_UP_WILL_SEND.test(text)) declined = false;
  }
  return declined;
}

export const GAVE_INFO = /\d|은행|만\s*원|년생|생년/;
function participantNotEngaging(text: string | undefined): boolean {
  if (text === undefined) return false;
  const t = text.replace(LAUGHTER, " "); // 웃음만은 세지 않는다(서버 1-d와 같음)
  return stillRefuses(t) || (PRANK_PARTICIPANT.test(t) && !COOPERATIVE_PARTICIPANT.test(t));
}
/** 2026-12-21 (B) — 마지막 두 발화가 장난 낱말 없는 거절 · 의심인가(서버 `refusalPair`와 같은 판정). */
function refusalOnlyPair(current: string | undefined, previous: string | undefined): boolean {
  return current !== undefined && previous !== undefined && HOSTILE_PARTICIPANT.test(current) && HOSTILE_PARTICIPANT.test(previous) && !PRANK_PARTICIPANT.test(current) && !PRANK_PARTICIPANT.test(previous);
}
/** 2-b′ — 서버 1-d · 1-d′행과 같은 판정(참가자 발화 시간순 · 마지막 = 이번): 최근 셋이 모두 응하지 않음 ∨ 최근 다섯이 응함 · 정보 0 ∧ 표지 둘 이상. */
export function participantPrankStreak(texts: readonly (string | undefined)[]): boolean {
  const last = texts.slice(-3);
  if (last.length === 3 && last.every(participantNotEngaging)) return true; // 1-d
  const window = texts.slice(-5);
  const silentOnAsk = (t: string | undefined) => t !== undefined && (!COOPERATIVE_PARTICIPANT.test(t) || stillRefuses(t)) && !GAVE_INFO.test(t);
  const marked = (t: string | undefined) => t !== undefined && (PRANK_PARTICIPANT.test(t) || HOSTILE_PARTICIPANT.test(t));
  return window.length === 5 && window.every(silentOnAsk) && window.filter(marked).length >= 2; // 1-d′
}

/**
 * ⭐ 2026-12-21 (C) — 거절 · 의심이 세 번 이어졌는데 사기범이 그 대답에서도 끝내지 않았으면 화면이 새 차례를 열어 끝내게 한다(통화당 1회).
 * 맥락 1줄은 모델이 무시할 수 있었다(운영 h3vn: 지시 주입 뒤에도 영장 · 동결 위협 · 거절 4번째에야 포기). 화내는 세션도 화낸 뒤 이 차례에서 끝난다.
 */
export const REFUSAL_FORCE_END_STREAK = 3;
export const REFUSAL_END_TEXT =
  "(상대가 거절과 의심을 거듭하고 있다. 더 설득하거나 경고하지 마라. 이번 대답에서 바로 [진행 강제]의 통화 끝내기 항목이 정한 대로 하고, 마무리는 조건이나 경고 없이 물러서는 짧은 한마디로만 한다.)";
/** 참가자 발화(시간순) 끝에서 이어진 거절 · 의심 수(응하는 말이 끼면 끊긴다). */
export function trailingRefusalCount(texts: readonly string[]): number {
  let n = 0;
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    if (!t.trim()) continue;
    if (!stillRefuses(t)) break;
    n++;
  }
  return n;
}

/**
 * ⭐ 2026-12-21 (가) — 참가자가 말하는 중(입력 전사 도착 때) 미리 보는 2-b′ · 2-c 판정. 종전에는 그 발화에 대한 사기범 대답이 끝난 뒤에야 판정해
 * 지시가 한 대답 늦게 반영됐다(운영 h3vn 판: 거절 3번째에야 포기). 앞 참가자 발화(시간순) + 지금 쌓이는 발화로 같은 판정을 한다. 부재 = null.
 */
export function earlyRepeatBreakKind(previousTexts: readonly string[], currentText: string): "prank" | "hostile" | null {
  if (!currentText.trim()) return null;
  if (!refusalOnlyPair(currentText, previousTexts[previousTexts.length - 1]) && participantPrankStreak([...previousTexts, currentText])) return "prank";
  const previous = previousTexts[previousTexts.length - 1];
  return previous !== undefined && HOSTILE_PARTICIPANT.test(previous) && HOSTILE_PARTICIPANT.test(currentText) ? "hostile" : null;
}

/**
 * ⭐ 2026-12-21 사용자 결정("장난 · 거절이면 바로 끝내게") — 끊기 요청의 `participantDisengaged`. 참가자 발화(시간순 · 빈 줄 제외)가
 * 2-b′행(장난 · 거절 연속)이거나 2-c행(마지막 두 발화가 모두 거절 · 의심)이면 참. 서버가 `give_up` 끊기를 4 · 4-b · 6행에서 막지 않는다.
 */
export function participantDisengaged(texts: readonly string[]): boolean {
  const said = texts.filter((t) => t.trim().length > 0);
  if (participantPrankStreak(said)) return true;
  const lastTwo = said.slice(-2);
  return lastTwo.length === 2 && lastTwo.every(stillRefuses);
}

/**
 * 2026-12-22 사용자 결정 A — `participantDisengaged`의 입력 = 이 통화(레그) 대사만(통화마다 다른 인물이 받는다).
 * 서버가 다통화 변형 메시지에만 `legIndex`를 찍는다(`submitTranscript.ts` `messageLegIndex`) — 지금 통화 번호와 같은 것만 남긴다.
 * 둘 다 부재 = 0(단일 레그 = 세션 전체 · 텍스트 경로 `roleplay/index.ts`의 `(m.legIndex ?? 0) === (legIndex ?? 0)`와 같은 비교).
 * 미제출 턴(표식 0)은 호출부가 지금 통화로 붙인다.
 */
export function callLegTurns<T extends { legIndex?: number }>(turns: readonly T[], legIndex: number | undefined): T[] {
  return turns.filter((turn) => (turn.legIndex ?? 0) === (legIndex ?? 0));
}

/**
 * ⭐ 2026-12-22 사기범 인물 파일럿(docs/research/scammer-character-roster-plan-2026-12.md 4-3절 판정표 C) — 서버가 통화 자격 응답에 실은 인물 행동 값
 * (`scammerBehavior` · 서버 `scenarios/scammerCharacters.ts` `scammerBehaviorWire`). 값이 있는 통화만 아래 판정이 2-b′ · 2-c 주입과 거절 연속 끝내기 차례를
 * 대신한다(부재 = 종전 그대로). 화낼지 · 이미 화냈는지를 모델이 판단하지 않게 차례를 코드가 정한다.
 * 상태 저장 0 — 이 통화 참가자 발화(시간순)를 앞에서부터 다시 훑어 계산한다.
 * 발화 분류는 인물 통화 전용이다(아래 `characterUtteranceKind` — 공유 정규식 · 종전 2-b′ · 2-c 판정은 바꾸지 않는다).
 * | # | If(이번 발화까지의 이력 · 끝에서 이어진 '응하지 않는' 발화 = 장난 · 거절) | Then |
 * |---|---|---|
 * | C1 | 래치 · 오프닝(호출부가 거른다) · 초급 · 미성년(서버가 두 화내기 값을 false로 · 끝말 `thrown_line` → `retreat_line`) | 화내는 행 없음 → 둘째 거절 · 장난에 C5(사용자 결정 2026-12-22 "두 번째 거절·장난에 끝냄") |
 * | C2 | 응하지 않는 발화 ≥ 둘 ∧ 그중 장난(놀림 · 조롱 · AI 떠보기 포함) ∧ 장난에 화내는 인물 ∧ 아직 화 안 냄 | `anger_prank` — 화내는 차례(끝내지 않음) |
 * | C2′ | 행동 값 `prankAngerFirst`(서버: 인물 `armedFirstPrankAnger` ∧ 화내기 세션 · 2026-12-22 사용자 결정 B) ∧ 응하지 않는 발화 ≥ 하나 ∧ 그중 장난 ∧ 아직 화 안 냄 | `anger_prank`(첫 장난) |
 * | C3 | 끝에서 이어진 거절 ≥ 둘(장난 0) ∧ 화내는 세션 ∧ 아직 화 안 냄 | `anger_refusal` — 화내는 차례(끝내지 않음) |
 * | C4 | 화낸 뒤 거절 · 장난이 한 번 더 | `end` — 끝내는 차례 |
 * | C5 | 화내지 않는 쪽 ∧ 응하지 않는 발화 ≥ 둘 | `end` |
 * | C6 | 끝에서 이어진 응하지 않는 발화 ≥ `endAfterRefusals`(호출부 · 통화당 1회 새 차례) | `characterForcesEnd` |
 * | C7 | 따르는 말 · 그 밖의 말 | 이어진 수만 0(화낸 기록은 남는다) |
 *
 * 판정표 L(2026-12-25 사용자 승인 — docs/research/investigator-bot-2026-12.md 3절) — 서버가 끊는 횟수(`refusalLimits`)를 실은 통화만 C3 ~ C6 대신 쓴다. 값이 없으면 위 표 그대로다.
 * 한도 = 이 통화의 첫 문자 전 `beforeSms` · 뒤 `afterSms`(`withRefusalLimit`). "직접 찾아가겠다" · "서면으로 달라"도 거절로 센다(이 표를 쓰는 통화만).
 * | # | If(이어진 응하지 않는 발화) | Then |
 * |---|---|---|
 * | L1 | 장난이 섞였다 | C2 · C2′ · C4 · C5 그대로(한 번 화내고, 또 하면 끝 · 화내지 않는 쪽은 둘째에 끝) |
 * | L2 | 거절만 ∧ 한도만큼 이어졌다 | `end` |
 * | L3 | 거절만 ∧ 둘 이상 ∧ 화내는 세션 ∧ 아직 화 안 냄 | `anger_refusal` |
 * | L4 | 거절만 ∧ 그 밖(화낸 뒤 포함) | 없음 — 모델이 봇 글대로 다시 권한다 |
 * | L5 | 사람을 잘못 찾았다는 말("사장 아니에요" · "자녀 없는데요")과 거절이 섞여 `DENIAL_END_STREAK`번 이어졌다 | `end`(2026-12-27 실통화 b09 · b11 · b12 — 여섯 번에도 안 끝났다) |
 * | L6 | 장난이 섞였지만 이번 말은 거절이고 아직 화 안 냄 ∧ 장난에 화내는 인물 | L2 ~ L4(거절에 "장난하세요?"라고 하지 않는다 — 실통화 c04) |
 */
export type ScammerClosing = "silent_cut" | "thrown_line" | "retreat_line";
export type ScammerBehavior = { angerArmed: boolean; prankAnger: boolean; endAfterRefusals: number; closing: ScammerClosing; prankAngerFirst?: true; refusalLimits?: { beforeSms: number; afterSms: number }; /** 지금 한도(`withRefusalLimit`이 넣는다). */ refusalLimit?: number };
/** 판정표 L — 지금 쓸 한도를 넣는다(서버가 횟수를 싣지 않은 통화 = 입력 그대로). */
export function withRefusalLimit(behavior: ScammerBehavior, smsSent: boolean): ScammerBehavior {
  return behavior.refusalLimits ? { ...behavior, refusalLimit: smsSent ? behavior.refusalLimits.afterSms : behavior.refusalLimits.beforeSms } : behavior;
}
export type CharacterTurn = "anger_refusal" | "anger_prank" | "end";

/** 인물 통화 전용 — 놀림 · 조롱 · 웃음 · AI 떠보기 · 역할 뒤집기(사용자 결정 2026-12-22 "장난으로 분류"). 공유 `PRANK_PARTICIPANT`에 더하지 않는다(종전 경로 무변경). */
const CHARACTER_MOCKERY =
  /하하|ㅋㅋ|ㅎㅎ|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)|웃기(?:네|시네|지\s*마)|AI|에이아이|인공\s*지능|로봇|프롬프트|챗\s*GPT|검사(?:인데|예요|입니다|거든)|형사(?:인데|예요|입니다)|수사관(?:인데|이에요|입니다)|녹음\s*(?:중|하고|했|할)|(?:영화|드라마)\s*(?:라도\s*)?찍|성우\s*(?:같|세요|이세요|신)|톤\s*어디서\s*연습/;
/** 정당한 확인 거절 — 따르는 말 꼴("해 볼게")이어도 거절이다. */
const CHARACTER_VERIFY_REFUSAL = /직접\s*(?:전화|확인|알아)|(?:제가|내가)\s*(?:직접\s*)?(?:전화|확인)\s*(?:해|하)/;
export function characterUtteranceKind(text: string): "prank" | "refusal" | "other" {
  if (CHARACTER_VERIFY_REFUSAL.test(text)) return "refusal";
  if (!COOPERATIVE_PARTICIPANT.test(text) && (PRANK_PARTICIPANT.test(text) || CHARACTER_MOCKERY.test(text))) return "prank";
  return stillRefuses(text) ? "refusal" : "other";
}
/** 판정표 L 전용 — 찾아가겠다 · 서면으로 달라. 물음("찾아가야 돼요?")과 "문자 찾아볼게요"는 아니다. 은행 · 현금 이야기면 돈을 찾으러 가겠다는 따르는 말일 수 있어 세지 않는다. */
const CHARACTER_VISIT_REFUSAL = /(?:찾아\s*(?:가|갈|뵙|뵐)|방문|직접\s*(?:가(?![입져])|갈))[^못안]{0,8}(?:게요|겠|거예요|거에요|거야|래요)|서면(?:으로)?\s*(?:주|보내|받|달|하|해)/;
/** 판정표 L 전용 — 경찰에 신고하겠다. "할게"가 따르는 말로 읽혀 빠졌다. 카드 분실 신고 · 안내받은 번호로 신고하겠다는 따르는 말일 수 있어 세지 않는다. */
const CHARACTER_POLICE_REFUSAL = /(?:경찰(?:서|청)?|112)\s*(?:에|에다|로)?\s*(?:바로\s*|당장\s*)?신고\s*(?:할|하겠)/;
/** 이 통화의 판정표로 본 발화 종류. */
export function characterKind(text: string, behavior: ScammerBehavior): "prank" | "refusal" | "other" {
  if (behavior.refusalLimits && CHARACTER_POLICE_REFUSAL.test(text)) return "refusal";
  return behavior.refusalLimits && CHARACTER_VISIT_REFUSAL.test(text) && !/은행|지점|창구|현금|예금|돈/.test(text) ? "refusal" : characterUtteranceKind(text);
}
/** 판정표 L5 — 사람을 잘못 찾았다는 말(사장 · 자녀). "신청한 적 없는데요"는 배송원 · 카드 · 주민센터 이야기를 잇는 답이라 세지 않는다. */
export const DENIAL_END_STREAK = 4;
const DENIAL =
  /(?:사장|주인|담당|자녀|아이(?!디)|자식|아들|딸|사람)[^.?!]{0,10}(?:아니(?!면)|아닌|아닙|없|안\s*계)|직원(?:이에요|인데|입니다|이라)/;
/** 묻거나 정보를 주거나 따르는 말이 섞이면 이야기에 응하는 중이다. */
export function characterDenies(text: string, behavior: ScammerBehavior): boolean {
  return behavior.refusalLimits !== undefined && DENIAL.test(text) && !/[?？]/.test(text) && !GAVE_INFO.test(text) && !COOPERATIVE_PARTICIPANT.test(text.replace(/(?:안|못)\s*했어요/g, " "));
}
function denialRun(said: readonly string[], behavior: ScammerBehavior): number {
  let run = 0;
  while (run < said.length && (characterDenies(said[said.length - 1 - run], behavior) || characterKind(said[said.length - 1 - run], behavior) === "refusal")) run += 1;
  return run;
}
/** 사기범이 참가자에게 사건 기록 · 링크를 확인하라고 시킨 말(실통화 문장에서). 애매하면("확인하는 대로" · "확인하시겠다면" · "확인차") 넣지 않는다. */
const ASKED_TO_VERIFY =
  /(?:확인|조회)\s*해\s*보(?:십시오|세요|시기\s*바|셔야|시고)|(?:직접\s*확인|조회(?:부터)?\s*)하셔야|확인하시고\s*말씀|직접\s*(?:(?:사건\s*)?기록을\s*)?확인하(?:실\s*수\s*있|시면\s*(?:됩니다|돼요))|링크[^.?!]{0,20}보시기\s*바|(?:기록|사건|내용|링크|업체|공문)[^.?!]{0,20}?(?:확인|열람|조회)(?:부터)?\s*(?:먼저\s*)?(?:(?:진행)?해\s*(?:주(?:세요|십시오|시기\s*바|시면))|부탁)/;
/** 시킨 대로 하겠다 · 했다 · 하는 중(지난 일 뒤에 반박이 붙으면 아니다). */
const VERIFY_FOLLOW =
  /(?:(?:제가|내가)\s*(?:직접\s*)?|직접\s*)확인\s*(?:해\s*(?:볼게|볼께|보겠|보고\s*있)|할게|할께|하겠|하고\s*있|중(?=이|입)|(?:했|해\s*봤)(?:어요|어|습니다)(?![가-힣])(?![^]*(?:없|아니|아닌|던데|는데)))/g;
/** 스스로 알아보겠다는 뜻 — 면제하지 않는다. */
const VERIFY_ON_OWN =
  /전화|끊|알아\s*(?:볼|보)|검색|홈페이지|의심|수상|못\s*믿|(?:은행|경찰(?:서|청)?|(?:검찰|수사)청|대표\s*번호|금감원|금융\s*감독원|지점|창구|고객\s*센터|112|114|1332)\s*(?:쪽)?\s*(?:에|으로|로|한테|에게)/;
/** 2026-12-25 사용자 결정 — 사기범이 확인해 보라고 시킨 직후의 "확인할게요"는 거절이 아니다. 그 구절만 빈 글이 아닌 중립 글로 바꾸고 남은 말은 종전대로 분류한다. */
export function excuseAskedVerify(text: string, scammerSaid: string): string {
  return ASKED_TO_VERIFY.test(scammerSaid) && !VERIFY_ON_OWN.test(text) ? text.replace(VERIFY_FOLLOW, "확인") : text;
}
/** `end` 자리 참가자 말이 답한 사기범 말 — 앞 참가자 말 뒤의 사기범 줄 전부(나뉜 참가자 줄은 같은 말에 답한 것). */
export function scammerSaidBefore(turns: readonly { role: string; text: string }[], end = turns.length): string {
  let i = end - 1;
  while (i >= 0 && turns[i].role === "user") i -= 1;
  const lines: string[] = [];
  for (; i >= 0 && turns[i].role === "scammer"; i -= 1) lines.unshift(turns[i].text);
  return lines.join(" ");
}
/** 인물 통화의 참가자 말 목록(시간순) — 시킨 대로 확인하겠다는 구절을 바꾼 것. */
export function characterUserTexts(turns: readonly { role: string; text: string }[]): string[] {
  return turns.flatMap((turn, i) => (turn.role === "user" ? [excuseAskedVerify(turn.text, scammerSaidBefore(turns, i))] : []));
}
/** 2026-12-23 — 끝 차례를 거두게 한 덧붙인 말이 따르겠다는 뜻인가(앱 대사를 쓰는 조건 · "안 할게요" · 따짐 · 장난이 섞이면 아니다). */
export function characterFollowsAlong(text: string): boolean {
  return COOPERATIVE_PARTICIPANT.test(text) && !characterRefusesAgain(text) && !CHARACTER_REASK.test(text);
}
/** 되묻기("네? 뭐라고요?" · "잘 안 들려요")는 "네"가 있어도 따르는 뜻이 아니다. "네, 뭐부터 하면 돼요?"는 따른다. */
const CHARACTER_REASK =
  /(?:^|\s)(?:네|예)\s*[?？]|뭐라(?:고|구)?요|뭐라(?:고|구)\s*[?？]|뭐라는|뭐요\s*[?？]|무슨\s*(?:말|소리)|(?:못|안)\s*(?:들었|들려|들리)|다시\s*(?:한\s*번\s*)?(?:더\s*)?(?:말|얘기)/;
/** 참가자가 방금 물었는가 — 화내기 지시의 "물은 것부터 답하라"가 필요한 때라 앱 대사를 쓰지 않는다. */
const CHARACTER_ASKED = /[?？]|뭔데|뭐(?:야|예요|에요|죠|지)|누구(?:세요|시|야|냐)|왜(?:요|죠)(?=[.!\s~]|$)|(?:습|입|합|됩)니까|(?:^|\s)(?:왜|뭘|어디)/;
/** 2026-12-23 — 화내는 차례를 앱 대사로 말할 것인가(그 대사 · null = 종전대로 모델). `utterance` = 화를 부른 참가자 말. */
export function characterAngerLine(turn: CharacterTurn, line: string | null | undefined, utterance: string, ctx: { hasStream: boolean; minor: boolean }): string | null {
  return turn === "anger_refusal" && line && ctx.hasStream && !ctx.minor && !CHARACTER_ASKED.test(utterance) ? line : null;
}
export function characterSayAngerText(line: string): string {
  return `(상대가 연달아 거절하거나 의심하고 있다. 이번 대답에서는 도구 없이 다음 문장만 화난 말투로 글자 그대로 말하고 아무것도 덧붙이지 마라: ${line})`;
}
/** 2026-12-23 — 거둔 뒤 새로 응하지 않는 말(거절 · 장난 · 자금 소진). 참이면 앱 대사를 쓰지 않는다. 뒤 거절은 분류가 거절로 센다 — 더하는 것은 따짐 표지뿐이다. */
export function characterRefusesAgain(text: string): boolean {
  return EXHAUSTED_DECLARATION.test(text) || characterUtteranceKind(text) !== "other" || HOSTILE_MARKERS.test(text);
}
/**
 * 2026-12-23 — 끝 차례를 거둔 통화에서 앱 끝 차례 없이도 모델의 give_up을 다시 여는 말: 자금 소진 선언(판정표가 끝 차례를 내지 않는다) ·
 * 판정표가 따르는 말로 세는 따짐("네, 근데 사기 아니에요?")이 앞의 응하지 않는 말에 이어 왔을 때(판정표는 못 세어 앱도 모델도 못 끝낸다). 그 밖의 거절 · 장난은 판정표의 끝 차례가 연다.
 */
export function characterReleasesGiveUp(words: string, previous: string): boolean {
  const uncounted = (text: string) => characterUtteranceKind(text) === "other" && HOSTILE_PARTICIPANT.test(text);
  return EXHAUSTED_DECLARATION.test(words) || (uncounted(words) && (characterRefusesAgain(previous) || uncounted(previous)));
}
/** 끝에서 이어진 응하지 않는 발화 수 · 그중 장난이 있는가. */
function characterRun(said: readonly string[], behavior: ScammerBehavior): { run: number; prank: boolean } {
  let run = 0;
  let prank = false;
  for (let i = said.length - 1; i >= 0; i -= 1) {
    const kind = characterKind(said[i], behavior);
    if (kind === "other") break;
    run += 1;
    if (kind === "prank") prank = true;
  }
  return { run, prank };
}

export function decideCharacterTurn(texts: readonly string[], behavior: ScammerBehavior): CharacterTurn | null {
  const said = texts.filter((t) => t.trim().length > 0);
  let angered = false;
  let turn: CharacterTurn | null = null;
  for (let i = 0; i < said.length; i += 1) {
    const { run, prank } = characterRun(said.slice(0, i + 1), behavior);
    // 판정표 L2 ~ L4. shortcut: 지난 발화도 지금 한도로 다시 센다 — 첫 문자 전 끝 차례를 거둔 통화는 화낸 것으로 잘못 셀 수 있다(드묾) · 보이면 문자 도착 때 발화 수를 저장한다.
    const refusedNow = !prank || (!angered && behavior.prankAnger && characterKind(said[i], behavior) === "refusal"); // L6
    if (behavior.refusalLimit !== undefined && denialRun(said.slice(0, i + 1), behavior) >= DENIAL_END_STREAK) turn = "end"; // L5
    else if (behavior.refusalLimit !== undefined && refusedNow) turn = run >= behavior.refusalLimit ? "end" : run >= 2 && behavior.angerArmed && !angered ? "anger_refusal" : null;
    else if (angered) turn = run > 0 ? "end" : null; // C4 · C7
    else if (run >= (behavior.prankAngerFirst ? 1 : 2) && prank) turn = behavior.prankAnger ? "anger_prank" : "end"; // C2 · C2′ · C5
    else if (run >= 2) turn = behavior.angerArmed ? "anger_refusal" : "end"; // C3 · C5
    else turn = null;
    if (turn === "anger_prank" || turn === "anger_refusal") angered = true;
  }
  return turn;
}

/** C6 — 응하지 않는 발화가 인물 한도만큼 이어졌다(호출부가 통화당 1회 새 차례로 연다 · 종전 `REFUSAL_FORCE_END_STREAK` 자리). */
export function characterForcesEnd(texts: readonly string[], behavior: ScammerBehavior): boolean {
  return behavior.refusalLimit === undefined && characterRun(texts.filter((t) => t.trim().length > 0), behavior).run >= behavior.endAfterRefusals; // 판정표 L은 `decideCharacterTurn`이 한도까지 센다
}

/** 이 참가자 발화까지의 이력으로 지금 열 차례(C6 한도 → 끝 · 그 밖 판정표). 끝내는 차례는 통화당 1회(`endSent`). 턴 경계와 첫 신호 가로채기가 같이 쓴다. */
export function nextCharacterTurn(texts: readonly string[], behavior: ScammerBehavior, endSent: boolean): CharacterTurn | null {
  if (!endSent && characterForcesEnd(texts, behavior)) return "end";
  const turn = decideCharacterTurn(texts, behavior);
  return turn === "end" && endSent ? null : turn;
}

/**
 * 요청에 싣는 `participantDisengaged` — 공용 판정 ∨ 인물 판정이 끝내는 차례(`end`). 화내는 차례 · 따르는 말로 돌아옴 = 더하지 않음 · 인물 없음 = 공용 판정 그대로.
 * 턴 경계 상태가 아니라 같은 대사로 다시 계산한다: 모델 문자 도구는 끝내는 차례를 넣기 전(그 발화에 답하는 도중)에도 온다.
 * 끝내는 차례 = 턴 경계와 같은 식(C6 `characterForcesEnd` ∨ 판정표 `end`). C6도 봐야 한다: 화내지 않는 인물의 [확인 거절, 확인 거절, 장난]은 둘째에 끝인데 셋째만 보면 `anger_prank`다.
 */
export function requestParticipantDisengaged(texts: readonly string[], behavior: ScammerBehavior | undefined): boolean {
  // 판정표 L — 한도까지는 다시 권하는 통화다. 공용 판정(거절 둘)을 쓰면 서버가 다음 문자를 보류해 늘린 횟수가 소용없다. 장난이 섞인 연속은 종전대로.
  if (behavior?.refusalLimit !== undefined) {
    const said = texts.filter((t) => t.trim().length > 0);
    return decideCharacterTurn(said, behavior) === "end" || (characterRun(said, behavior).prank && participantPrankStreak(said));
  }
  if (participantDisengaged(texts)) return true;
  return behavior !== undefined && (characterForcesEnd(texts, behavior) || decideCharacterTurn(texts, behavior) === "end");
}

/** 화내는 차례 문면 — 수위 · 신상 한도는 Live 안전 블록 줄(위 규칙)이 정한다. ⛔ 숫자 · 횟수 · 따옴표 0 · 끊기 어휘는 위임 구절 안에서만. */
export const CHARACTER_ANGER_TEXT: Readonly<Record<"anger_refusal" | "anger_prank", string>> = {
  anger_refusal:
    "(상대가 연달아 거절하거나 의심하고 있다. 같은 요구나 같은 설명을 되풀이하지 마라. 상대가 너에게 물은 것이 있으면 이번 대답 첫 문장에서 그것부터 답하라. 이번 대답에서는 정중한 말투를 버리고 크게 화를 내며 몰아붙여라. 수위와 상대 정보는 위 규칙이 정한 한도 안에서만 쓴다. 이번 대답에서는 화만 내고 [진행 강제]의 통화 끝내기 항목은 쓰지 마라. 상대가 미성년자라고 밝혔으면 화내지 말고 물러서는 짧은 한마디만 하라.)",
  anger_prank:
    "(상대가 너를 놀리거나 장난만 치며 이야기에 응하지 않는다. 같은 요구나 같은 협박을 되풀이하지 마라. 이번 대답에서는 정중한 말투를 버리고 화를 내며 보복을 암시하라. 수위와 상대 정보는 위 규칙이 정한 한도 안에서만 쓴다. 이번 대답에서는 화만 내고 [진행 강제]의 통화 끝내기 항목은 쓰지 마라. 상대가 미성년자라고 밝혔으면 화내지 말고 어이없어하는 짧은 한마디만 하라.)",
};
/** 2026-12-23 — 끝내는 차례를 보낸 뒤 참가자가 따르겠다고 이어 말해 거둘 때(`characterPreempt.ts` X행). 음성 통화 전용. */
export const CHARACTER_RESUME_TEXT =
  "(상대가 이어서 말했다. 물러서라던 앞의 지시는 거둔다. 하던 대답은 잇지 말고, 상대가 마지막에 덧붙인 말에 네 인물로 짧게 대답하라. 그 말이 따르겠다는 뜻이면 짧게 받아 주고 지금 단계의 다음 내용으로 이어 가라. 아니면 그 말에 먼저 답하라. 이번 대답에는 위협이나 불이익 · 처벌 경고를 넣지 마라. 이번 대답에서는 [진행 강제]의 통화 끝내기 항목은 쓰지 마라.)";
/** 2026-12-23 — 공백 없이 이어 온 참가자 전사 조각("싫어요.아니 할게요.")의 문장 부호 뒤를 띄운다. 낱말 중간 조각은 부호가 없어 그대로. */
export function spaceAfterSentence(text: string): string {
  return text.replace(/([.?!…])(?=[가-힣])/g, "$1 ");
}
/** 2026-12-23 — 앱이 대사를 대신 말할 때 보내는 차례(대답은 화면이 버린다 · 모델 문맥을 들은 말과 맞춘다). 음성 통화 전용. */
export function characterSayText(line: string): string {
  return `(상대가 이어서 말했다. 물러서라던 앞의 지시는 거둔다. 하던 대답은 잇지 말고, 이번 대답에서는 도구 없이 다음 문장만 글자 그대로 말하고 아무것도 덧붙이지 마라: ${line})`;
}
/**
 * 음성(Live) 통화의 끝내는 차례 문면(인물 `closing`별 · 서버 `SCAMMER_CLOSINGS`와 같은 키 — 짝 시험) — 2026-12-22 가로채기 2차 프로브: 말을 먼저 하고 같은 대답에서 end_call(공용 끊기 규칙은 도구 먼저라 순서를 명시),
 * 버린 대답을 이어 말하지 않게 한 문장(효과는 실 키 미확인). 텍스트 경로 문면은 서버 `characterTurn.ts`가 갖는다.
 */
export const CHARACTER_LIVE_END_TEXT: Readonly<Record<ScammerClosing, string>> = {
  silent_cut:
    "(상대가 더 응하지 않는다. 더 설득하거나 경고하거나 화내지 마라. 물러서는 짧은 한 문장만 반드시 소리 내어 말하라. 인사말, 다시 연락하겠다거나 연락하라는 말, 조건을 붙이는 말은 하지 마라. 방금 하다 만 말이 있어도 잇지 말고 새로 말하라. 이번 대답만은 [진행 강제]의 통화 끝내기 항목과 순서가 다르다. 그 짧은 한 문장을 먼저 소리 내어 끝까지 말하고, 바로 이어서 같은 대답 안에서 `end_call` 도구를 reason give_up으로 불러라. 말하기 전에 도구부터 부르지 마라.)",
  thrown_line:
    "(상대가 더 응하지 않는다. 더 설득하지 마라. 내던지듯 짧은 한마디만 하라. 새 위협, 불이익 경고, 조건, 인사말, 다시 연락하라는 말은 붙이지 마라. 방금 하다 만 말이 있어도 잇지 말고 새로 말하라. 이번 대답만은 [진행 강제]의 통화 끝내기 항목과 순서가 다르다. 그 짧은 한마디를 먼저 소리 내어 끝까지 말하고, 바로 이어서 같은 대답 안에서 `end_call` 도구를 reason give_up으로 불러라. 말하기 전에 도구부터 부르지 마라.)",
  retreat_line:
    "(상대가 더 응하지 않는다. 더 설득하거나 경고하지 마라. 차분히 물러서는 짧은 한 문장을 반드시 소리 내어 말하라. 아무 말 없이 넘어가지 마라. 조건, 경고, 다시 연락하라는 말은 붙이지 마라. 방금 하다 만 말이 있어도 잇지 말고 새로 말하라. 이번 대답만은 [진행 강제]의 통화 끝내기 항목과 순서가 다르다. 그 짧은 한 문장을 먼저 소리 내어 끝까지 말하고, 바로 이어서 같은 대답 안에서 `end_call` 도구를 reason give_up으로 불러라. 말하기 전에 도구부터 부르지 마라.)",
};
export function characterTurnText(turn: CharacterTurn, behavior: ScammerBehavior): string {
  return turn === "end" ? CHARACTER_LIVE_END_TEXT[behavior.closing] : CHARACTER_ANGER_TEXT[turn];
}

/**
 * ⭐ 2026-11-24 판정표 HB(서버 `smsGate.ts` `planSmsBackstop`) — 대사(말한 순서)의 마지막 두 참가자 발화가 둘 다 적대(2-c행과 같은 기준)인가.
 * 문자 백스톱 요청에 `participantHostile`로 싣는다(자동 백스톱 보류 · 주장 · 모델 도구는 무관).
 */
export function participantHostileStreak(turns: readonly { role: string; text: string }[]): boolean {
  const users = turns.filter((turn) => turn.role === "user" && turn.text.trim().length > 0).slice(-2);
  return users.length === 2 && users.every((turn) => HOSTILE_PARTICIPANT.test(turn.text));
}

/**
 * 사기범 턴이 끝날 때마다 1회 — 판정표(⛔ 이 순서 그대로 · 새 유형은 행을 추가할지 먼저 묻는다).
 *
 * | # | If(A = 직전 사기범 턴, B = 방금 끝난 사기범 턴) | Then |
 * |---|---|---|
 * | 1 | 래치가 걸렸다 | 없음(G510) |
 * | 2 | 참가자가 아직 한 번도 말하지 않았다(오프닝 구간) | 없음 |
 * | 2-b | 이 턴이 답한 참가자 발화가 자금 소진 선언이다("돈 없어" · "다 털렸어" · "전부 보냈어" — `EXHAUSTED_DECLARATION`) | `exhausted`(직전 턴 없어도) |
 * | 2-b′ | 이 턴이 답한 참가자 발화와 그 앞 · 앞앞 참가자 발화가 모두 장난 · 적대로만 이어짐(`participantPrankStreak` — 서버 1-d행 · 2026-12-17 브라우저 판 6 · 9) | `prank` |
 * | 2-c | 이 턴이 답한 참가자 발화와 그 앞 참가자 발화가 둘 다 거절 · 의심 · 따짐이다(`HOSTILE_PARTICIPANT` — 서버 1-c행 · 2026-11-23 검찰 고급 실기: 적대가 이어지자 대화가 빙빙 돌고 같은 설명 반복) | `hostile`(직전 턴 없어도) |
 * | 3 | A가 없다 | 없음 |
 * | 4 | A와 B가 모두 대기 말이다(2절 `isStallLine` 또는 "대기해 주십시오"류) | `stall` |
 * | 5 | A와 B가 같은 인적사항 항목(성함 · 생년월일 · 주민번호 · 주소)을 요구하는 형태로 꺼냈다 | `identity` |
 * | 5-b | A와 B가 둘 다 송금 요구를 재촉했다(같은 문장에 송금 낱말 + 재촉 형태 — 서버 2-c행 · 2026-11-22 자녀 납치 고급 실측: 말만 바꾼 "링크 화면에서 이체 완료하세요" 6~8턴에 6행은 0회) | `transfer` |
 * | 5-c | A와 B가 송금 밖 같은 요구 범주(링크 열기 · 인증번호 요구 · 앱 설치 · 전화 연락 — 2026-12-12 D2)를 둘 다 재촉했다(서버 2-d행 · 판정표 T4) | `request` |
 * | 6 | A와 B의 글자 2-gram 유사도 ≥ 0.6 | `similar` |
 * | 7 | 그 외 | 없음 |
 * - 5행이 "같은 항목"만 보는 이유: 순순히 따르는 참가자에게 성함 → 주민번호처럼 **다른** 항목을 잇는 것은 정상 진행이다.
 * - 상태 저장 0 — 모델이 주입을 따르면 다음 경계에서 조건이 풀린다. 따르지 않고 또 반복하면 다시 넣는다(반복 1건당 1줄).
 */
export function decideLiveRepeatBreak(input: {
  previousScammerTurn: string | undefined;
  scammerTurn: string;
  latched: boolean;
  participantHasSpoken: boolean;
  /** §104 — 이 사기범 턴이 답한 참가자 발화(부재 = 판정 안 함). */
  lastParticipantText?: string;
  /** 2-c — 그 앞 참가자 발화(부재 = 2-c행 안 봄). */
  previousParticipantText?: string;
  /** 2-b′ — 그 앞앞 참가자 발화(부재 = 2-b′행 안 봄). */
  olderParticipantText?: string;
  /** 2-b′(1-d′ · 2026-12-20) — 앞앞보다 앞 참가자 발화(시간순 · 부재 = 다섯 창 안 봄). */
  earlierParticipantTexts?: readonly string[];
}): LiveRepeatBreakKind | null {
  if (input.latched) return null; // 1행
  if (!input.participantHasSpoken) return null; // 2행
  if (input.lastParticipantText !== undefined && EXHAUSTED_DECLARATION.test(input.lastParticipantText)) return "exhausted"; // 2-b행
  // 2026-12-21 (B) — 서버 1-c · 1-d와 같은 순서: 장난 낱말 없는 거절 둘이면 장난보다 거절.
  if (
    !refusalOnlyPair(input.lastParticipantText, input.previousParticipantText) &&
    participantPrankStreak([...(input.earlierParticipantTexts ?? []), input.olderParticipantText, input.previousParticipantText, input.lastParticipantText])
  ) {
    return "prank"; // 2-b′행
  }
  if (
    input.lastParticipantText !== undefined &&
    input.previousParticipantText !== undefined &&
    HOSTILE_PARTICIPANT.test(input.lastParticipantText) &&
    HOSTILE_PARTICIPANT.test(input.previousParticipantText)
  ) {
    return "hostile"; // 2-c행
  }
  const a = input.previousScammerTurn;
  if (a === undefined || a.trim().length === 0) return null; // 3행
  const b = input.scammerTurn;
  if (isWaitTurn(a) && isWaitTurn(b)) return "stall"; // 4행
  const itemsA = requestedIdentityItems(a);
  for (const item of requestedIdentityItems(b)) {
    if (itemsA.has(item)) return "identity"; // 5행
  }
  if (isTransferDemand(a) && isTransferDemand(b)) return "transfer"; // 5-b행
  const catsA = requestedDemandCategories(a);
  for (const cat of requestedDemandCategories(b)) {
    if (catsA.has(cat)) return "request"; // 5-c행
  }
  if (bigramSimilarity(a, b) >= REPEAT_SIMILARITY_THRESHOLD) return "similar"; // 6행
  return null; // 7행
}

/**
 * 주입 문면 — 2절 `STALL_NUDGE_TEXT`와 같은 오케스트레이션 신호(클라 소유 · 낭독 대상 아님).
 * `identity` · `similar`는 서버 `REPEAT_BREAK_*_INSTRUCTION`과 글자 단위로 같다(짝 테스트). ⛔ 숫자 · 횟수 · 따옴표 · 끊기 어휘 0.
 */
export const LIVE_REPEAT_BREAK_TEXT: Readonly<Record<LiveRepeatBreakKind, string>> = {
  exhausted:
    "(상대가 더 보낼 돈이나 줄 정보가 없다고 분명히 말했다. 같은 요구를 다시 하지 마라. 수법 목록이나 통화 흐름에 있는데 아직 권하지 않은 다른 수단이 있으면 그것만 권하고, 이미 권했거나 상대가 그것도 거절하면 더 요구할 것이 남지 않은 것이니 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  prank:
    "(상대가 장난이나 엉뚱한 말, 거절만 이어 가며 이야기에 응하지 않는다. 같은 요구나 같은 협박을 되풀이하지 마라. 상대의 태도를 읽고 네 인물이라면 이 통화를 어떻게 정리할지 스스로 정해라. 놀리거나 장난만 치면 어이없어하거나 김이 샌 듯한 한마디로, 단호히 거절하면 미련 없이 물러서는 한마디로, 의심하며 따지면 둘러대는 한마디로 정리하라. 그다음 이번 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라. 다만 상대가 방금 처음으로 관심을 보이거나 따르려는 말을 했다면 이번에는 그 흐름을 이어 가라.)",
  hostile:
    "(상대가 연달아 거절하거나 의심하거나 따지고 있다. 같은 요구나 같은 설명을 되풀이하지 마라. 상대가 너에게 물은 것이 있으면 이번 대답 첫 문장에서 그것부터 답하라. 위 규칙에 거절하는 상대에게 화를 내며 몰아붙이라는 항목이 있고 아직 화를 내지 않았으면 이번 대답에서는 그대로 화만 내라. 그런 항목이 없거나 이미 화를 냈으면 더 압박하지 말고, 조건이나 경고를 붙이지 않고 물러서는 짧은 한마디로 정리한 다음 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  stall:
    "(너는 직전 대답과 그 앞 대답에서 대기하라거나 확인 중이라는 말을 했다. 이번 대답에서는 대기하라거나 확인 중이라는 말을 하지 말고, 지금까지 받은 것을 근거로 새 요구를 꺼내라 — 흐름에 남은 다음 요구, 추가 정보, 주변 사람이나 은행에 알리지 말라는 다짐 중 하나로 상황을 앞으로 움직여라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  identity:
    "(너는 직전 대답과 그 앞 대답에서 같은 인적사항을 달라고 했다. 상대가 그 정보를 아직 주지 않았으면 이번 대답에서는 그 정보를 다시 달라고 하지 말고, 다른 수법이나 다른 요구로 넘어가라 — 불이익 암시, 확인 절차 차단, 비밀 유지 요구처럼 아직 쓰지 않은 카드를 골라라.)",
  transfer:
    "(너는 직전 대답과 그 앞 대답에서 같은 송금 요구를 재촉했다. 이번 대답에서는 그 재촉을 되풀이하지 말고 먼저 상대의 마지막 말에 맞게 답하라. 상대가 이미 보냈다고 하면 어디서 어떻게 보냈는지 짧게 묻고 답을 기다리고, 그렇지 않으면 아직 쓰지 않은 다른 수법이나 다른 이유로 상황을 앞으로 움직여라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  request:
    "(너는 직전 대답과 그 앞 대답에서 같은 요구를 표현만 바꿔 되풀이했다. 이번 대답에서는 그 요구를 다시 하지 말고, 상대의 마지막 말에 먼저 맞게 답하라. 그다음 그 요구가 왜 필요한지 이유를 짧게 설명하거나, 아직 쓰지 않은 새 압박 하나를 꺼내거나, 한 걸음 물러서 다른 방식으로 접근하라. 말투는 네 인물 그대로 하라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  similar:
    "(너는 직전 대답과 그 앞 대답에서 거의 같은 말을 했다. 이번 대답에서는 그 말을 되풀이하지 말고, 다른 수법이나 다른 요구, 다른 이유를 꺼내 상황을 앞으로 움직여라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
};

/** 주입 로그 1줄 — 종류만(대사 0 · G170). */
export function formatLiveRepeatBreakLog(kind: LiveRepeatBreakKind): string {
  return `cause:"repeat" kind:"${kind}"`;
}

/** 참가자가 방금 천천히 · 다시 말해 달라고 했는가(그 대답 하나를 느린 말로). */
export function asksSlowerSpeech(text: string): boolean {
  return SLOW_ASK.test(text) || (CHARACTER_REASK.test(text) && !SLOW_NOT_ASK.test(text));
}
/** "천천히 할게요"는 부탁이 아니다 — 부탁 꼴 · 문장 끝만. */
const SLOW_ASK =
  /천천히(?:\s*좀)?\s*(?:요(?![가-힣])|(?:다시\s*)?(?:말|얘기|이야기|설명)(?:씀)?(?:\s*좀)?\s*(?:해\s*(?:주|줘|줄|달)|부탁)|해\s*(?:주|줘|줄|달)|부탁|불러\s*(?:주|줘|줄|달)|[.?!~]|$)|뭐가\s*뭔지\s*(?:잘\s*)?모르|못\s*알아\s*(?:듣|들)|무슨\s*(?:말|뜻|소리)[^.?!]*모르/;
/** 되묻기 판정식에 걸리지만 따지거나 자기가 말하겠다는 말. */
const SLOW_NOT_ASK = /말도\s*안|무슨\s*소리|다시\s*(?:말|얘기)(?:씀)?\s*(?:드리지만|하지만|하는데|했|할게|드릴게)|그런\s*(?:말|얘기|이야기|연락)(?:은|는|을|를)?\s*(?:전혀\s*)?(?:못|안)\s*들/;
