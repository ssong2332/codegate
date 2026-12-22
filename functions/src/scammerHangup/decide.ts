// T192 C1 — 사기범 끊기 승인 판정표(Architecture.md §79.2 · AC-103 (a)(b)(f) · G501).
// T192 C3 — S5b 병합 뒤 재판정(§79.19 (2)~(4)): 하한 단위 = 사용자 발화 · 6행 = 지시 대기 ∨ 문자 대기 · 8행 위치 이동.
//
// ⛔ 잎 모듈 — Firestore · 네트워크 · LLM import 0(값 import 0, 타입 import만). 텍스트 폴백(`sendMessage`)과
//    실시간 콜러블(`requestScammerHangup`)이 **이 함수 하나**를 부른다(AC-103 (f) "같은 조건").
// ⛔ 행은 위에서부터 **첫 번째로 맞는 행**이 이긴다. 표에 없는 경우는 행 추가를 묻는다(§79.2 머리).
// ⛔ 끊는 판단은 모델이 하고 서버 하한은 *막는* 쪽만 맡는다. ⭐ P1 M1(2026-10-31) — 사유(`hangupKind`)는 **4-c행 하나만** 읽는다
//    (결정 화면 전 `goal` 끊기는 막고 `give_up`은 막지 않는다). 그 밖 행은 종전대로 사유를 보지 않는다.
import type { MessengerChannel, ScammerHangupKind, SessionStatus } from "../shared/types";

/**
 * 하한 — **사용자 발화 수**가 이 값보다 작으면 `too_early`(§79.2 #5 · T192 C3 = §79.19 (2) 6).
 * 옛 `SCAMMER_HANGUP_MIN_SCAMMER_TURNS = 4`(사기범 턴)는 폴백 교대 엄격에서 `userTurns ≥ 3`과 동치였고, 실시간에서는
 * 한 발화 늦게 열려 AC-103 (f) *"같은 조건"* 을 어겼다(§79.19 (2) 3). 계수는 S5b 문자 게이트와 **같은** 사용자 발화
 * 수다(새 계수기 0 — §79.19 (0) 1).
 * ⚠️ **판단값**(OQ-A118 — 진행 강제가 요구를 "2~3턴 안"에 내게 하고 그 뒤 대처 기회). 라이브 관측 뒤 User가 확정한다.
 */
export const SCAMMER_HANGUP_MIN_USER_TURNS = 3;

/**
 * ⭐ 2026-12-11 사용자 결정 V5(운영 E2E — 확인 무력화 대출 고급 m3hd · d8pw: 거절 · 장난 참가자 상대로 `give_up`이 4행에 막혀 10분 동안 23회 · 20분 상한까지 못 끊음) —
 * 4행이 `give_up`을 막는 것은 이 횟수까지만(서버가 센 값 · 세션 문서 `hangupGiveUpTransferBlocks`). 그 뒤 `give_up`은 4행을 지난다(그 아래 행은 그대로). `goal`은 종전.
 * 근거: 금감원 10계명 "사기범은 전화를 끊지 못하게 한다" + 언론(정체가 드러나거나 경찰서에 가겠다면 당황해 끊는다). ⚠️ 판단값(기본 2회).
 */
export const SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP = 2;

export type ScammerHangupStatus =
  | "not_active"
  | "wrong_channel"
  | "not_last_leg"
  | "mock_turn"
  | "blocked_transfer"
  | "blocked_follow_up"
  | "blocked_decision"
  | "blocked_screen"
  | "too_early"
  | "blocked_pending"
  | "limit_reached"
  | "already_accepted"
  | "accepted";

/**
 * 릴레이(통화 중 새 Live 연결 — scenario-review S7) 위치(§79.18 (1) 정본). `legIndex`는 0-기반, `legCount`는 전체 leg 수.
 * ⭐ 클라 주장값이 아니다 — 서버가 세션 문서 · 카탈로그에서 읽는다(해석 단일 지점 `relayContext.ts`의
 * `resolveHangupRelay`). S7 전에는 항상 `undefined`(= 릴레이 없음 = 기존 판정).
 */
export type HangupRelayContext = { legIndex: number; legCount: number };

export type ScammerHangupInput = {
  /** 세션 문서 `status`(서버 값). */
  status: SessionStatus;
  /** 세션 문서 `channel`(서버 값). 부재 = `"voice"`(하위호환). */
  channel: MessengerChannel | undefined;
  /** 이 턴이 Mock 강등인가 — 폴백만 참이 될 수 있다(실시간은 항상 `false`). */
  isMockTurn: boolean;
  /** 확인 무력화 세션인가(`hasVerifyIntercept && advanced` — `roleplay/index.ts`의 `verifyEnabled`와 같은 정의). */
  verifyEnabled: boolean;
  /** `verifyIntercept` 문서에 `placedAt`이 있는가(호 전환 완료). */
  transferPlaced: boolean;
  /**
   * ⭐ T192 C6-R(§79.20 (3) · OQ-A152 (가)) — 전환이 **이 경로에서** 일어날 수 있는가(`transferReach.ts`
   * `isVerifyTransferReachable` — 서버 값만). `false`인 칸은 폴백 ∧ 계열 B ∧ 오퍼 문서 없음 하나뿐이다.
   * ⭐ 옵셔널이 아니라 필수 키(빠뜨리면 컴파일 오류).
   */
  transferReachable: boolean;
  /**
   * ⭐ §108(2026-10-22 사용자 결정 원문 *"이체할 거 다 하고, 했는데, 할 게 없어도 전화를 안 끊는 모습이 보여"* → 메인 세션 A안 · DECISIONS #223 ·
   * OQ-A117 · OQ-A154 해소) — 참가자가 사기범이 노린 **화면 행동을 이미 마쳤는가**(서버 기록만 — `goalAction.ts` `hasCompletedGoalAction`).
   * 참이면 4행(호 전환 전 금지)이 비켜선다 — 이체를 끝낸 참가자에게 확인 무력화를 보여 줄 수 없고, 막으면 통화가 끝나지 않는다.
   * 그 아래 하한(5 · 6 · 7행)은 그대로다. ⭐ 옵셔널이 아니라 필수 키(빠뜨리면 컴파일 오류).
   */
  goalActionDone: boolean;
  /**
   * ⭐ §132.13(DECISIONS #248 ⑮ · 사용자 결정 2026-10-25 "끊기 판정으로 막기") — 변형에 후속 단계(`goalFollowUpUserTurns`)가 있는데 C-5(필수 문자 전부
   * 도착 + 그 뒤 발화 몫)가 아직 거짓인가(`goalAction.ts` `hasCompletedGoalAction` — 호출부가 확인 무력화 여부와 무관하게 계산). 참이면 4-b행이 막는다 —
   * 4행이 꺼진 경로(폴백 · 전환 도달 불가)에서도 실시간과 같게 결말 단계 전 끊기를 막는다. ⭐ 옵셔널이 아니라 필수 키.
   */
  followUpPending: boolean;
  /**
   * ⭐ P1 M1(2026-10-31 · 운영 세션 b94b9eec 검찰 고급 `fv-h3vn`) — 결정 화면(필수 계좌 · 링크 문자가 여는 모의 화면 중 선언 순서상 마지막)을 선언한 루트에서
   * 참가자가 그 화면을 아직 마치지 않았는가(`goalAction.ts` `isDecisionScreenPending` — 4행 · 4-b행 루트는 거짓). 참이면 4-c행이 `goal` 끊기를 막는다.
   * ⭐ 옵셔널이 아니라 필수 키(빠뜨리면 컴파일 오류).
   */
  decisionScreenPending: boolean;
  /**
   * ⭐ P1 M1 — 모델이 고른 끊기 사유. `undefined` = 아직 모른다(폴백 **사전** 판정 — LLM 전이라 신호가 없다). 4-c행만 읽는다:
   * `give_up` · `undefined`는 통과 · `goal` · `unspecified`(누락 · 오기입)는 막는다(fail-closed). ⭐ 필수 키.
   */
  hangupKind: ScammerHangupKind | undefined;
  /**
   * 사용자 발화 수(이번에 답하려는 발화 포함). 폴백 = 서버 `userTurnsNow` · 실시간 = **클라 주장값**(OQ-A120 —
   * S5b `deliverInCallSms`와 같은 등급 · 같은 판독 규칙 `readScammerHangupRequest`).
   */
  userTurns: number;
  /**
   * 지시 대기(클라 항) — 실시간 = 클라 주장(지시 큐 ∨ busy ∨ 교대 대기 ∨ 같은 배치의 다른 도구 · ⛔ 컴포넌트
   * `toolPending` 제외 — §79.19 (3)) · 폴백 = 항상 `false`(클라 큐가 없다).
   */
  pendingInstruction: boolean;
  /**
   * 문자 대기(서버 항) — 문자가 참가자에게 보인 뒤 참가자가 아직 말하지 않았다(`isSmsAwaitingUser` — 서버 도착 기록).
   * ⭐ 옵셔널이 아니라 필수 키(빠뜨리면 컴파일 오류 — §79.19 (4)).
   */
  smsAwaitingUser: boolean;
  /** 같은 턴 한도 도달 — 폴백만 참이 될 수 있다. */
  limitReached: boolean;
  /** 세션에 `scammerHangup` 표식이 이미 있는가. */
  alreadyAccepted: boolean;
  /**
   * 릴레이 위치(User 결정 · DECISIONS #146 — 마지막 화자만 먼저 끊는다). `undefined` = 릴레이 없음 = 행 2-b 통과.
   * ⭐ 옵셔널(`?:`)이 아니라 **필수 키**다 — 호출부가 빠뜨리면 컴파일 오류(§79.18 (1) · S7 뒤 "말없이 릴레이 없음" 방지).
   */
  relay: HangupRelayContext | undefined;
  /**
   * ⭐ §104.9(2026-10-22 사용자 결정 *"끝내게 하기"* — 대안 A · DECISIONS #219) — 메신저 단계에서도 끝낼 수 있는 경로인가. 참이면 2행이
   * 메신저를 막지 않는다(그 아래 하한 3 · 5 · 6 · 7행은 그대로 — 너무 이른 종료 방지). **폴백(`sendMessage`)만 참**이다 — 실시간 콜러블은
   * 메신저 단계가 없어 넘기지 않는다. 부재 = 거짓 = 종전 판정(2행이 메신저를 막는다).
   */
  messengerStageAllowed?: boolean;
  /**
   * ⭐ §131(14)(메인 세션 라이브 확인 2026-10-24 — 자녀 사칭 카톡 · 사기범이 건 통화에서 참가자 첫 텍스트 턴에 끊었다) — 메신저에서 넘어온 통화의
   * **통화 진입 뒤** 참가자 발화 수. `userTurns`는 세션 전체 발화라 메신저 단계 턴이 쌓여 5행 하한이 통화 첫 턴부터 넘어가 있었다. 값이 있으면
   * 5행은 두 값 모두 하한 이상이어야 통과한다. 부재 = 종전(`userTurns`만 — 처음부터 통화인 세션 · 실시간 콜러블).
   */
  turnsSinceCallEntry?: number;
  /**
   * ⭐ A2 ㉢(2026-11-01 · 사용자 결정) — 목소리 복제 짧은 딥보이스 통화(메신저발 · `escalationCloneOnly` 시나리오)인가. 참이고 사유가 `give_up`이면
   * 5행 하한(통화 뒤 사용자 발화 수)을 보지 않는다 — 우는 목소리 한두 마디 뒤 사기범이 끊고 대화방으로 돌아오는 것이 그 통화의 설계다.
   * 부재 = 거짓 = 종전.
   */
  shortCloneCall?: boolean;
  /**
   * ⭐ 2026-12-02 장난 참가자 결정 D4 (나) · 판정표 QC7 — 참가자가 침묵 확인 뒤에도 계속 말이 없다(실시간 클라 주장값). 참이고 사유가 `give_up`이면
   * 5행 하한을 보지 않는다 — 말이 없는 참가자는 발화가 쌓이지 않아 하한이 영영 안 열린다. 부재 = 거짓 = 종전. ⚠️ 4 · 4-b · 6행은 그대로(범위 밖 · 설계 9절).
   */
  participantSilent?: boolean;
  /**
   * ⭐ 2026-12-04 브라우저 E2E X2(사용자 결정 — 화면을 하는 동안 포기 판정을 미룬다) — 참가자가 문자 속 화면을 진행 중이다(클라 주장값 · 판정표 SW — 연 지 5분 미만).
   * 참이고 사유가 `give_up`이면 4-d행이 막는다 — 단 할 일을 이미 끝냈으면(`goalActionDone` ∧ ¬`decisionScreenPending`) 막지 않는다(2026-12-22 사용자 결정). 부재 = 거짓 = 종전.
   */
  screenInProgress?: boolean;
  /** ⭐ 2026-12-06 under14 포기 시점 — 참가자가 만 14세 미만이라 밝혀 클라가 포기 지시를 넣었다(클라 주장값 · `true`만). 참이면 `give_up` 끊기의 4-d · 5행을 건너뛴다(안전 장치 — 한 대답 안에서 끝낸다). 부재 = 종전. */
  participantUnder14?: boolean;
  /** ⭐ 2026-12-11 V5 — 이 세션에서 4행이 `give_up` 끊기를 이미 막은 횟수(서버 값 · 세션 문서 `hangupGiveUpTransferBlocks`). 상한 이상이면 `give_up`은 4행을 지난다. 부재 = 0 = 종전. */
  giveUpTransferBlocks?: number;
  /**
   * ⭐ 2026-12-21 사용자 결정("장난 · 거절이면 바로 끝내게") — 참가자가 장난 · 거절만 이어 간다(클라 판정 2-b′ · 2-c · `true`만). 참이고 사유가 `give_up`이면
   * 4행(확인 부서 넘김 전) · 4-b행(후속 단계 남음) · 6행(지시 · 문자 대기)이 막지 않는다 — 운영 재검증 판 2(fv-m3hd)에서 4행이 포기를 두 번 막아 장난 6번째에야 끝났고, 2026-12-23 fv-h3vn에서 6행이 막아 끝말 뒤 통화가 이어졌다. 5행은 그대로. 부재 = 종전.
   */
  participantDisengaged?: boolean;
};

export type ScammerHangupRule = {
  /** §79.2 행 번호(`2-b` = 릴레이 행). ⚠️ 번호와 배열 위치는 다르다 — 8행이 4번째다(§79.19 (3)). */
  row: string;
  status: ScammerHangupStatus;
  /** 끊기 허용 여부(`accepted` · `already_accepted`만 참). */
  hangup: boolean;
  when: (input: ScammerHangupInput) => boolean;
};

/**
 * 릴레이 중간 leg인가(§79.18 (1) 정본 조건 그대로). 행 2-b와 선언 층 `declaresEndCall`(`realtime/liveTools.ts` — 이중
 * 방어)이 이 함수 하나를 쓴다. 범위 밖 `legIndex ≥ legCount`는 마지막으로 본다(보정하지 않는다, §79.2 끝).
 */
export function isNonLastRelayLeg(relay: HangupRelayContext | undefined): boolean {
  return relay !== undefined && relay.legIndex < relay.legCount - 1;
}

/**
 * §79.2 판정표(13행 — §132.13 4-b · P1 M1 4-c · 2026-12-04 X2 4-d 포함) — 배열 순서 = 판정 순서. ⛔ 순서를 바꾸지 말 것(G501 · G553이 순서까지 고정한다).
 * ⭐ T192 C3(§79.19 (3) · C1 Minor-1) — 8행을 2-b 바로 뒤로: `1 · 2 · 2-b · 8 · 3 · 4 · 5 · 6 · 7 · 9`. 표식이 생긴 뒤
 * 3~7행 입력은 바뀔 수 없거나(단조) 바뀌어도 무의미하다(이미 끊는 중) ⇒ 승인 뒤 재호출이 판정을 뒤집지 않는다.
 * 1 · 2 · 2-b가 앞에 남는 이유: 세션이 끝났거나 · 메신저 단계거나 · 다른 leg면 승인 유지가 틀린 답이다.
 */
export const SCAMMER_HANGUP_RULES: readonly ScammerHangupRule[] = [
  { row: "1", status: "not_active", hangup: false, when: (i) => i.status !== "active" },
  // §104.9 — 메신저 단계는 폴백 경로가 허용할 때(`messengerStageAllowed`)만 통과한다.
  { row: "2", status: "wrong_channel", hangup: false, when: (i) => i.channel === "messenger" && i.messengerStageAllowed !== true },
  { row: "2-b", status: "not_last_leg", hangup: false, when: (i) => isNonLastRelayLeg(i.relay) },
  { row: "8", status: "already_accepted", hangup: true, when: (i) => i.alreadyAccepted },
  { row: "3", status: "mock_turn", hangup: false, when: (i) => i.isMockTurn },
  {
    row: "4",
    status: "blocked_transfer",
    hangup: false,
    // T192 C6-R — 전환이 이 경로에서 가능한데 아직 안 됐을 때만 막는다(열릴 길이 0인 칸은 다음 행으로).
    // §108 — 참가자가 목표 화면 행동(이체 화면 제출 · 앱 설치 응낙)을 마쳤으면 막지 않는다(DECISIONS #223).
    // ⭐ 2026-12-11 V5 — `give_up`은 이미 상한만큼 막혔으면 지난다(서버가 센 값 · `goal`은 종전).
    when: (i) =>
      i.verifyEnabled &&
      !i.transferPlaced &&
      i.transferReachable &&
      !i.goalActionDone &&
      !(i.hangupKind === "give_up" && (i.giveUpTransferBlocks ?? 0) >= SCAMMER_GIVE_UP_TRANSFER_BLOCK_CAP) &&
      // 2026-12-21 — 장난 · 거절만 이어 가는 참가자의 포기 끊기는 막지 않는다.
      !(i.hangupKind === "give_up" && i.participantDisengaged === true),
  },
  // §132.13 — 후속 단계 변형의 결말 단계가 남았으면 막는다(경로 무관 · 거절 끊기 포함 — 사용자 결정 2026-10-25 · 실시간은 종전에도 4행이 같은 칸을 막았다).
  // 2026-12-21 — 장난 · 거절만 이어 가는 참가자의 포기 끊기는 막지 않는다(만 14세 미만과 같은 예외).
  { row: "4-b", status: "blocked_follow_up", hangup: false, when: (i) => i.followUpPending && !((i.participantUnder14 === true || i.participantDisengaged === true) && i.hangupKind === "give_up") },
  // ⭐ P1 M1 — 결정 화면을 마치기 전 `goal` 끊기(사유 누락 포함)를 막는다. `give_up`(거절 · 의심으로 더 진행할 수 없음)과 사유를 아직 모르는 폴백 사전 판정은 통과.
  {
    row: "4-c",
    status: "blocked_decision",
    hangup: false,
    when: (i) => i.decisionScreenPending && i.hangupKind !== undefined && i.hangupKind !== "give_up",
  },
  // ⭐ 2026-12-04 X2 — 참가자가 문자 속 화면을 진행 중이면 `give_up` 끊기를 막는다(느리게 채우는 참가자 = 포기한 것이 아니다 · 화면을 닫거나 5분이 지나면 열린다).
  // ⭐ 2026-12-22 사용자 결정 — 더 할 화면이 없으면(결과 화면을 열어 둔 것) 막지 않는다. `goalActionDone`만으로는 모자란다: 화면 하나 제출 · 문자 도착 뒤 발화 수로도 참이라,
  // 다음 화면을 채우는 중일 수 있다 → `decisionScreenPending`이 거짓일 때만. (마지막이 아닌 레그의 입력은 `commit.ts`가 좁힌다.)
  {
    row: "4-d",
    status: "blocked_screen",
    hangup: false,
    when: (i) =>
      i.screenInProgress === true &&
      i.participantUnder14 !== true &&
      i.hangupKind === "give_up" &&
      !(i.goalActionDone && !i.decisionScreenPending),
  },
  {
    row: "5",
    status: "too_early",
    hangup: false,
    // `!(x >= 하한)` — 정본 `x < 하한`과 유한값에서 같고, 비유한값(NaN)은 막는 쪽으로 떨어진다(fail-closed).
    // A2 ㉢ — 목소리 복제 짧은 통화의 포기 끊기는 하한 예외. 2026-12-02 QC7 — 침묵이 이어진 참가자의 포기 끊기도 하한 예외.
    when: (i) =>
      !((i.shortCloneCall === true || i.participantSilent === true || i.participantUnder14 === true) && i.hangupKind === "give_up") &&
      (!(i.userTurns >= SCAMMER_HANGUP_MIN_USER_TURNS) ||
        (i.turnsSinceCallEntry !== undefined && !(i.turnsSinceCallEntry >= SCAMMER_HANGUP_MIN_USER_TURNS))),
  },
  {
    row: "6",
    status: "blocked_pending",
    hangup: false,
    // §79.19 (4) — 클라 항(지시 대기) ∨ 서버 항(문자 대기). 같은 status · 같은 로그 row.
    // 2026-12-23 — 장난 · 거절만 이어 가는 참가자의 포기 끊기는 막지 않는다(4 · 4-b행과 같은 예외 · 끝말을 한 뒤 통화가 이어지던 것).
    when: (i) => (i.pendingInstruction || i.smsAwaitingUser) && !(i.hangupKind === "give_up" && i.participantDisengaged === true),
  },
  { row: "7", status: "limit_reached", hangup: false, when: (i) => i.limitReached },
  { row: "9", status: "accepted", hangup: true, when: () => true },
];

export type ScammerHangupDecision = { status: ScammerHangupStatus; hangup: boolean; row: string };

export function decideScammerHangup(input: ScammerHangupInput): ScammerHangupDecision {
  for (const rule of SCAMMER_HANGUP_RULES) {
    if (rule.when(input)) return { status: rule.status, hangup: rule.hangup, row: rule.row };
  }
  // 9행이 항상 맞으므로 도달하지 않는다 — 도달하면 표가 깨진 것이다.
  throw new Error("decideScammerHangup: 판정표에 맞는 행이 없다");
}

/**
 * 모델이 보낸 사유 인자 판독. 누락 · 오기입은 `unspecified`(⛔ 거절하지 않는다 — 이미 작별을 준비한
 * 모델을 거절하면 신고 ⑪이 재발할 수 있다, §79.2).
 */
export function normalizeScammerHangupKind(raw: unknown): ScammerHangupKind {
  if (raw === "goal" || raw === "give_up") return raw;
  return "unspecified";
}
