// T192 C1 — `requestScammerHangup` 요청/응답(Architecture.md §79.5 · src/lib/api/types.ts와 1:1).
// T192 C3(§79.19 (2) 8 · (5)) — 요청의 하한 입력을 사기범 턴에서 사용자 발화 `userTurns`로 바꿨다(화면 호출 0일 때만 무비용 — §79.19 (0) 4).
import type { ScammerHangupStatus } from "./decide";

export type RequestScammerHangupRequest = {
  sessionId: string;
  /** 클라가 센 사용자 발화 수(+ 응답 중 발화 1 — S5b `send_prepared_sms`와 같은 식 · 클라 주장값, OQ-A120). */
  userTurns: number;
  /** 클라 주장 — 지시 큐 ∨ busy ∨ 교대 대기 ∨ 같은 배치의 다른 도구(⛔ 컴포넌트 `toolPending` 제외 — §79.19 (3)). */
  pendingInstruction: boolean;
  /** 모델의 `end_call` 인자 `reason`. 누락 · 오기입은 `unspecified`(거절하지 않는다). */
  kind?: string;
  /** 판정표 VD(2026-11-24) — 참가자가 송금 이행 보고를 했는가(클라 주장값). 부재 = 모름(종전 판정). */
  participantSaidSent?: boolean;
  /** 2026-12-02 판정표 QC7(장난 참가자 결정 D4) — 클라 침묵 확인이 끝내기 신호까지 갔고 그 뒤 참가자 발화가 없다(클라 주장값). 참이면 `give_up` 끊기의 5행 하한 예외. 부재 = 종전. */
  participantSilent?: boolean;
  /** ⭐ 2026-12-04 X2 판정표 SW(클라 `screenWork.ts`) — 참가자가 문자 속 화면을 진행 중(클라 주장값 · `true`만). 참이면 `give_up` 끊기를 4-d행이 막는다. 부재 = 종전. */
  screenInProgress?: boolean;
  /** ⭐ 2026-12-06 under14 포기 시점 — 참가자가 만 14세 미만이라 밝혀 클라가 포기 지시를 넣었다(클라 주장값 · `true`만). 참이면 `give_up` 끊기의 4-d · 5행을 건너뛴다(안전 장치 — 한 대답 안에서 끝낸다). 부재 = 종전. */
  participantUnder14?: boolean;
  /** ⭐ 2026-12-21 브라우저 재검증 판 5 — 사기범이 이번 차례에 아무 말 없이 곧바로 끊으려 했다(클라 주장값 · `true`만). 승인 문면만 바뀐다(판정 무관). 부재 = 종전. */
  silentBeforeHangup?: boolean;
  /** ⭐ 2026-12-21 사용자 결정 — 참가자가 장난 · 거절만 이어 간다(클라 판정 · `true`만). 참이면 `give_up` 끊기가 4 · 4-b행을 지난다. 부재 = 종전. */
  participantDisengaged?: boolean;
  /** 2026-12-28 판정표 TU — 마지막 화면 제출 뒤 참가자가 더 보내지 않겠다 · 못 보낸다고 했다(클라 주장값 · `true`만). 모자란 이체가 있을 때만 읽고, 참이면 `goal` 끊기를 막지 않는다. 부재 = 종전. */
  shortfallDeclined?: boolean;
};

export type RequestScammerHangupResponse = {
  status: ScammerHangupStatus;
  /** 서버 소유 문면(모델에게만 — 클라는 그대로 `sendToolResponse`에 싣는다, G386). */
  guidance: string;
  /**
   * §142 — 다통화 변형의 마지막이 아닌 레그에서 승인된 끊기 = **레그 끝**(세션은 이어진다). 클라는 통화를 내리고 `exit`대로 다음 레그를 연다
   * (`dial` = 전화 앱 다이얼 · `transfer` = 대기음 뒤 자동 연결). 부재 = 종전(세션 끝).
   */
  legEnd?: { exit: "dial" | "transfer" | "incoming" };
};
