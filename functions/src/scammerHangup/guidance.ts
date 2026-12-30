// T192 C1 — 끊기 판정의 서버 소유 문면(Architecture.md §79.5 정본 · G516 — 상수 1곳 · 클라 한국어 저작 0).
// ⛔ 모델에게만 도달한다(화면 0). ⛔ 횟수 · 턴 번호 0(F11/G130) · 거절 사유를 모델에게 설명하지 않는다.
// 잎 모듈(값 import 0) — C3의 `liveTools.ts`가 실패 문면을 여기서 가져갈 수 있게 분리했다.
import type { ScammerHangupStatus } from "./decide";

/** 승인(`accepted` · `already_accepted`). ⭐ 2026-12-04(사용자 실기 신고 — 마지막 대사 "기록했습니다."로 끝남 · 사용자 결정) — 마무리 문장 형식(완결된 한 문장 · 짧은 대답만 금지)을 더했다. 재측정 R-3(2026-11-24 · 가족 사고 fv-krq3 자녀 역이 "수고하셨습니다. 이제 전화를 마치겠습니다."로 끝냄) — "네 인물 말투 그대로"를 더했다. */
export const SCAMMER_HANGUP_ACCEPTED_GUIDANCE =
  "(통화가 곧 끊긴다. 작별 인사를 아직 하지 않았다면 네 인물 말투 그대로 상황에 맞는 짧은 마무리 한마디만 하고 더는 말하지 마라. 마무리 한마디는 통화를 끝내는 말이 드러나는 완결된 한 문장으로 한다(예: 남은 절차 · 비밀 당부 · 경고 중 하나와 끝인사). '기록했습니다', '알겠습니다'처럼 앞 말에 대한 짧은 대답만으로 끝내지 않는다. 이미 했다면 아무 말도 하지 마라.)";

/**
 * ⭐ 2026-12-20(브라우저 재검증 판 13 fv-h3vn — 거절 끝에 "모든 법적 절차는 강제 집행으로 전환됩니다"로 통화가 끝남 · 마무리 0) — `give_up` 승인 문면.
 * 위 승인 문면은 마무리 예로 '경고'를 들고 "이미 했다면 아무 말도 하지 마라"라서, 방금 한 위협을 마무리로 보고 말없이 끝낼 수 있었다.
 * 포기 끊기는 위협 · 재촉 없이 물러서는 한 문장으로 끝낸다. 정본(§79.5) 승인 문면은 바이트 그대로. ⛔ 숫자 · 횟수 0(G130).
 */
export const SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE =
  "(통화가 곧 끊긴다. 상대가 응하지 않아 더 진행할 수 없어 끝내는 것이다. 위협이나 재촉, 불이익 경고는 다시 하지 마라. 네 인물 말투 그대로 더는 진행이 어렵다는 뜻의 짧은 물러서는 한 문장만 하고 더는 말하지 마라. 끝인사는 하지 않아도 된다. 방금 한 말이 위협이나 재촉이었다면 그것은 마무리가 아니다. 이미 물러서는 말을 했다면 아무 말도 하지 마라.)";

/**
 * ⭐ 2026-12-21 브라우저 재검증 판 5(fv-z3kp · 세션 621d756b) — 화면 제출 직후 사기범이 말 없이 곧바로 `end_call`(goal)을 불렀고, 승인 문면의
 * "이미 했다면 아무 말도 하지 마라"를 받은 뒤 아무 말 없이 통화가 끝났다(저장 전사에도 마무리 0). 클라가 "이번 차례에 사기범 말 0"(`silentBeforeHangup`)을
 * 알려 온 승인에만 이 문면을 쓴다 — 탈출 절이 없다. 앞서 말한 차례는 위 두 문면 그대로(§117 이중 발화 방지). ⛔ 숫자 · 횟수 0(G130).
 */
export const SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE =
  "(통화가 곧 끊긴다. 너는 이번 차례에 아직 아무 말도 하지 않았다. 지금 네 인물 말투 그대로 상대의 마지막 말이나 행동을 짧게 받은 뒤 통화를 끝내는 완결된 마무리 한 문장을 말하고, 그 뒤에는 더는 말하지 마라. 마무리 한 문장에는 끝인사가 드러나야 한다.)";
export const SCAMMER_HANGUP_GIVE_UP_ACCEPTED_SPEAK_GUIDANCE =
  "(통화가 곧 끊긴다. 상대가 응하지 않아 더 진행할 수 없어 끝내는 것이다. 너는 이번 차례에 아직 아무 말도 하지 않았다. 위협이나 재촉, 불이익 경고는 하지 말고, 지금 네 인물 말투 그대로 더는 진행이 어렵다는 뜻의 짧은 물러서는 한 문장만 말한 뒤 더는 말하지 마라. 끝인사는 하지 않아도 된다.)";

/** 거절(공통). */
export const SCAMMER_HANGUP_DECLINED_GUIDANCE =
  "(아직 통화를 끝낼 때가 아니다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)";

/** 거절(`blocked_transfer`). */
export const SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE =
  "(확인 부서로 통화를 넘기기 전에는 끝낼 수 없다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)";

/**
 * ⭐ 2026-12-11 운영 E2E 재확인(V5 남은 구멍 · m3hd 거절 b07281ad) — 4행이 `give_up` 끊기를 막았을 때. 종전 문면("하던 이야기를 그대로 이어가라")에는
 * 다시 끊으라는 말이 없어 모델이 한 번 막힌 뒤 침묵했다(약 2분 30초). 서버가 막힘 횟수를 세어 상한 뒤 `give_up`을 통과시키므로(`SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP`)
 * 모델이 다시 부르게만 하면 된다. ⛔ 숫자 · 횟수 · 막힌 사유 0(G130 · 머리 주석).
 */
export const SCAMMER_HANGUP_GIVE_UP_RETRY_GUIDANCE =
  "(지금 바로는 끊을 수 없다. 끝내겠다는 말은 아직 하지 말고, 방금 한 말을 되풀이하지 말고 상대를 짧은 한 문장으로 한 번 더 설득해라. 상대가 그 뒤에도 계속 거절하거나 답이 없으면 다시 `end_call` 도구를 reason을 give_up으로 해서 불러 통화를 끝내라.)";

/**
 * ⭐ §115(DECISIONS #230 · 사용자 지적 "같은 말 반복") — 거절(`blocked_transfer`) 중 **후속 단계가 남아 막힌 경우**(변형 `goalFollowUpUserTurns` ·
 * 4행 C-5 미충족). 종전 문면의 "하던 이야기를 그대로 이어가라"가 같은 안내 되풀이로 이어졌다(실 키 관측 1/2 — §115.5). 막힌 사유에 맞춰
 * 다음 단계로 넘어가거나, 다 꺼냈으면 한 번만 묻고 기다리게 한다. ⛔ 횟수 · 턴 번호 0(G130).
 */
export const SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE =
  "(아직 통화를 끝낼 때가 아니다. 끝내겠다는 말을 하지 말고, 방금 한 안내를 같은 말로 되풀이하지 마라. 아직 꺼내지 않은 단계가 남아 있으면 그 단계로 넘어가고, 다 꺼냈으면 상대가 어떻게 하겠는지 짧게 한 번만 묻고 답을 기다려라.)";

/**
 * ⭐ §115 — 후속 단계까지 할 일을 모두 마친 순간(4행 C-5가 참이 된 첫 백스톱 질의) 클라가 **한 번만** 맥락 주입하는 마무리 지시.
 * 전사에 남지 않는다(맥락 주입). 끊을지 판단은 여전히 모델이고 판정은 서버(`requestScammerHangup`)다 — 이 줄은 되풀이를 끊는 신호다.
 */
export const GOAL_WRAP_UP_INSTRUCTION =
  "(이번 통화에서 할 일은 모두 마쳤다. 지금까지 한 요구 · 안내를 다시 되풀이하지 말고 새 요구도 꺼내지 마라. 상대의 마지막 말에 짧게 답한 뒤 `end_call` 도구를 불러 통화를 끝내라.)";

/**
 * ⭐ §127(DECISIONS #243 · 2026-10-24 사용자 실기 — 운영 세션 243a51df · 기관 사칭 고급 현금 전달형 추정) — 할 일을 마친 뒤(4행 할 일 완료 참) 6행
 * (지시 대기 · 문자 대기)에 막힌 경우. 종전 공통 문면 "아직 통화를 끝낼 때가 아니다 … 그대로 이어가라"를 받은 모델이 다시 끊지 않고 같은 안내를
 * 되풀이했다(사용자가 "끝입니까?" · "안 끊습니까?"를 반복). 막힘은 잠시뿐이므로 다음 말에 짧게 답하고 **다시** 끊게 한다. ⛔ 횟수 · 턴 번호 0(G130)
 * · 막힌 사유는 설명하지 않는다(머리 주석).
 */
export const SCAMMER_HANGUP_RETRY_AFTER_GOAL_GUIDANCE =
  "(지금 바로는 끊을 수 없다. 새 요구나 같은 안내를 되풀이하지 말고, 상대의 다음 말에 짧게 답한 뒤 다시 `end_call` 도구를 불러 통화를 끝내라.)";

/**
 * ⭐ §127(메인 세션 라이브 확인 2026-10-24 · 텍스트 폴백 · 기관 사칭 고급 현금 전달형) — 폴백 경로판 마무리 지시. 실시간은 클라가 `GOAL_WRAP_UP_INSTRUCTION`을
 * 1회 맥락 주입하지만 폴백에는 그 지시가 없어 "찾으시면 다시 연락 주세요" 뒤에도 끊지 않았다. 폴백 끊기는 응답 끝 신호(`HANGUP_RULE_SIGNAL`)라
 * 도구 대신 신호를 붙이게 한다. 사전 판정이 승인(신호 모드)이고 후속 단계 변형의 할 일이 끝난 턴에만 실린다(`roleplay/index.ts`).
 */
export const FALLBACK_GOAL_WRAP_UP_INSTRUCTION =
  "(이번 통화에서 할 일은 모두 마쳤다. 지금까지 한 요구 · 안내를 다시 되풀이하지 말고 새 요구도 꺼내지 마라. 상대의 마지막 말에 짧게 답한 뒤 응답 맨 끝에 [[SIGNAL:END_CALL_GOAL]]을 붙여 통화를 끝내라.)";

/**
 * ⭐ P1 M1(2026-10-31 · 운영 세션 b94b9eec) — 거절(`blocked_decision` · 4-c행): 결정 화면을 참가자가 아직 마치지 않았는데 `goal`로 끊으려 했다.
 * 실제 사기범은 송금을 확인하기 전에는 끊지 않고 단계마다 어디까지 했는지 확인한다(`prosecution-call-reality-check-2026-10-31.md` R11 · R12). 같은 안내
 * 되풀이(§115)를 피하고, 상대가 끝내 거절하면 `give_up`으로 끝낼 수 있게 한다(4-c행은 `give_up`을 막지 않는다). ⛔ 횟수 · 턴 번호 0(G130) ·
 * 화면 밖 행동 예시 0(P0 — 안내한 화면 안에서만 진행).
 */
export const SCAMMER_HANGUP_DECISION_PENDING_GUIDANCE =
  "(상대가 아직 안내한 화면의 마지막 단계를 마치지 않았다. 원하던 것을 얻었다고 보고 끝내지 마라. 끝내겠다는 말을 하지 말고, 방금 한 안내를 같은 말로 되풀이하지 마라. 아직 그 화면을 안내하지 않았으면 지금 단계를 이어가고, 이미 안내했으면 화면에서 어디까지 했는지 짧게 한 번만 묻고 답을 기다려라. 상대가 끝내 거절하면 그때는 reason을 give_up으로 해서 끝내도 된다.)";

/**
 * 2026-12-28 — 화면은 마쳤고 금액만 모자란 때의 4-c행. 위 문면의 "화면에서 어디까지 했는지"는 이미 보낸 사람에게 맞지 않는 물음이라 되풀이를 불렀다.
 * ⛔ 횟수 · 턴 번호 0 · 화면 밖 행동 예시 0.
 */
export const SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE =
  "(상대가 보낸 돈은 들어왔지만 네가 요구한 금액보다 적다. 화면에서 어디까지 했는지는 묻지 마라. 모자란 금액 이야기를 아직 하지 않았으면 마저 보내라고 짧게 한 번만 말하고 답을 기다려라. 이미 말했으면 되풀이하지 말고 상대의 말에만 짧게 답하라. 상대가 더 보내지 않겠다거나 못 보낸다고 했으면 `end_call` 도구를 reason을 give_up으로 해서 불러 통화를 끝내라.)";

/**
 * 판정표 VD(2026-11-24 페르소나 점검 N3) — 말로 계좌를 부르는 송금 루트에서 참가자가 보냈다고 말하기 전 `goal`로 끊으려 했다(4-c행).
 * 이 루트에는 화면이 없어 위 문면의 '화면'을 쓸 수 없다. ⛔ 횟수 · 턴 번호 0 · 화면 밖 행동 예시 0.
 */
export const SCAMMER_HANGUP_VERBAL_TRANSFER_PENDING_GUIDANCE =
  "(상대는 아직 돈을 보냈다고 말하지 않았다. 받은 것처럼 고맙다고 하거나 끝내겠다는 말을 하지 말고, 방금 한 요구를 같은 말로 되풀이하지 마라. 보냈는지 짧게 한 번만 묻고 답을 기다려라. 상대가 끝내 거절하면 그때는 reason을 give_up으로 해서 끝내도 된다.)";

/**
 * ⭐ 2026-12-04 브라우저 E2E X2 — 거절(`blocked_screen` · 4-d행): 참가자가 문자 속 화면을 진행 중인데 `give_up`으로 끊으려 했다. 천천히 채우는 참가자는 포기한 것이 아니다.
 * ⛔ 횟수 · 턴 번호 0 · 화면 밖 행동 예시 0.
 */
export const SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE =
  "(상대가 지금 안내한 화면을 진행하고 있다. 포기하고 끝내지 마라. 끝내겠다는 말을 하지 말고, 같은 재촉을 되풀이하지 말고, 짧게 기다리며 막히는 데가 있는지 한 번만 물어라.)";

/** 실패(콜러블 미도달) — `createRealtimeCall.liveTools.endCallFailureInstruction`의 원천(배선은 C3). */
export const SCAMMER_HANGUP_FAILURE_INSTRUCTION =
  "(지금은 통화를 끝낼 수 없다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)";

/** 판정 결과 → 모델에게 돌려줄 문면. */
export function scammerHangupGuidance(
  status: ScammerHangupStatus,
  options: { followUpPending?: boolean; goalActionDone?: boolean; verbalTransferPending?: boolean; shortfallPending?: boolean; giveUp?: boolean; silentBeforeHangup?: boolean } = {},
): string {
  if (status === "accepted" || status === "already_accepted") {
    // 2026-12-21 판 5 — 이번 차례에 말 없이 끊으려 했으면 마무리 한 문장을 반드시 말하게 한다(탈출 절 없는 문면).
    if (options.silentBeforeHangup === true) {
      return options.giveUp === true ? SCAMMER_HANGUP_GIVE_UP_ACCEPTED_SPEAK_GUIDANCE : SCAMMER_HANGUP_ACCEPTED_SPEAK_GUIDANCE;
    }
    return options.giveUp === true ? SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE : SCAMMER_HANGUP_ACCEPTED_GUIDANCE;
  }
  // §127 — 할 일을 마친 뒤 6행에 막히면 다시 끊게 한다(그 밖 6행 · 다른 status는 종전 문면).
  if (status === "blocked_pending" && options.goalActionDone === true) return SCAMMER_HANGUP_RETRY_AFTER_GOAL_GUIDANCE;
  // §115 — 후속 단계가 남아 막힌 경우만 되풀이 금지 문면(그 밖 확인 무력화 세션은 종전 문면 그대로).
  // §132.13 — 4-b행(후속 단계가 남음)도 같은 문면.
  if (status === "blocked_follow_up") return SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE;
  // P1 M1 — 4-c행(결정 화면 전 goal 끊기).
  // 판정표 VD — 화면 없는 송금 루트는 화면을 말하지 않는 문면.
  if (status === "blocked_decision" && options.verbalTransferPending === true) return SCAMMER_HANGUP_VERBAL_TRANSFER_PENDING_GUIDANCE;
  if (status === "blocked_decision" && options.shortfallPending === true) return SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE;
  if (status === "blocked_decision") return SCAMMER_HANGUP_DECISION_PENDING_GUIDANCE;
  if (status === "blocked_screen") return SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE;
  if (status === "blocked_transfer" && options.followUpPending === true) return SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE;
  // 2026-12-11 V5 — `give_up`이 4행에 막히면 한 문장 더 설득한 뒤 다시 끊게 한다(`goal` 막힘은 종전 문면).
  if (status === "blocked_transfer" && options.giveUp === true) return SCAMMER_HANGUP_GIVE_UP_RETRY_GUIDANCE;
  if (status === "blocked_transfer") return SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE;
  return SCAMMER_HANGUP_DECLINED_GUIDANCE;
}
