// T192 C3 — `requestScammerHangup` 요청 판독(Architecture.md §79.19 (6) ② ③ · G558).
//
// 핸들러(`index.ts`)는 onCall이라 에뮬레이터 없이 실행할 수 없다(관측 불가 지점) ⇒ 판독을 이 순수 함수로 내려
// 필드별 무효값 표로 고정한다. 핸들러는 세션 read **앞에서** 이 함수 하나를 부른다(소스 순서 — G558).
// ⛔ Firestore import 0. 무효값은 조용히 보정하지 않고 `invalid-argument`로 거절한다(6행 차단 무력화 방지).
// `userTurns`는 S5b `deliverInCallSms`와 **같은 판독 규칙**(정수 · 0~`MAX_CLAIMED_TURNS` — OQ-A120 같은 등급).
import { HttpsError } from "firebase-functions/v2/https";
import { isDocId } from "../shared/requestValidation";
import { MAX_CLAIMED_TURNS } from "../inCallSms/smsGate";
import type { ScammerHangupKind } from "../shared/types";
import { normalizeScammerHangupKind } from "./decide";

export type ScammerHangupRequestClaims = {
  sessionId: string;
  userTurns: number;
  pendingInstruction: boolean;
  kind: ScammerHangupKind;
  /** 판정표 VD(2026-11-24) — 참가자가 송금 이행 보고를 했는가(클라가 `transferClaim` 어형으로 센 값). 부재 · 비불리언 = 모름(VD1 · 종전). */
  participantSaidSent?: boolean;
  /** 2026-12-02 판정표 QC7(장난 참가자 결정 D4) — 클라 침묵 확인이 끝내기 신호까지 갔고 그 뒤 참가자 발화가 없다(클라 주장값). 참이면 `give_up` 끊기의 5행 하한 예외. 부재 = 종전. 비불리언 = 부재. */
  participantSilent?: boolean;
  /** ⭐ 2026-12-04 X2 판정표 SW(클라 `screenWork.ts`) — 참가자가 문자 속 화면을 진행 중(클라 주장값 · `true`만). 참이면 `give_up` 끊기를 4-d행이 막는다. 부재 = 종전. */
  screenInProgress?: boolean;
  /** ⭐ 2026-12-06 under14 포기 시점 — 참가자가 만 14세 미만이라 밝혀 클라가 포기 지시를 넣었다(클라 주장값 · `true`만). 참이면 `give_up` 끊기의 4-d · 5행을 건너뛴다(안전 장치 — 한 대답 안에서 끝낸다). 부재 = 종전. */
  participantUnder14?: boolean;
  /** ⭐ 2026-12-21 브라우저 재검증 판 5(fv-z3kp) — 사기범이 이번 차례에 아무 말 없이 곧바로 `end_call`을 불렀다(클라 주장값 · `true`만). 참이면 승인 문면이 마무리 한 문장을 반드시 말하게 한다(판정 무관 · 문면만). 부재 = 종전. */
  silentBeforeHangup?: boolean;
  /** ⭐ 2026-12-21 사용자 결정 — 참가자가 장난 · 거절만 이어 간다(클라 판정 · `true`만). 참이면 `give_up` 끊기가 4 · 4-b · 6행을 지난다. 부재 = 종전. */
  participantDisengaged?: boolean;
  /** 2026-12-28 판정표 TU — 마지막 화면 제출 뒤 참가자가 더 보내지 않겠다 · 못 보낸다고 했다(클라 주장값 · `true`만). 모자란 이체가 있을 때만 읽고, 참이면 `goal` 끊기를 막지 않는다. 부재 = 종전. */
  shortfallDeclined?: boolean;
};

export function readScammerHangupRequest(data: unknown): ScammerHangupRequestClaims {
  const raw = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const { sessionId, userTurns, pendingInstruction, kind, participantSaidSent, participantSilent, screenInProgress, participantUnder14, silentBeforeHangup, participantDisengaged, shortfallDeclined } = raw;
  // C1 Minor ② — `!sessionId`는 숫자 · 객체 같은 비문자열을 통과시켰다.
  // SEC-07 — `"a/b"` 같은 경로 모양도 문서 ID가 아니다.
  if (!isDocId(sessionId)) {
    throw new HttpsError("invalid-argument", "sessionId가 필요합니다.");
  }
  if (typeof userTurns !== "number" || !Number.isInteger(userTurns) || userTurns < 0 || userTurns > MAX_CLAIMED_TURNS) {
    throw new HttpsError("invalid-argument", `userTurns는 0~${MAX_CLAIMED_TURNS} 정수여야 합니다.`);
  }
  // 다른 값을 조용히 `false`로 떨어뜨리면 6행 차단이 무력화된다.
  if (typeof pendingInstruction !== "boolean") {
    throw new HttpsError("invalid-argument", "pendingInstruction은 true 또는 false여야 합니다.");
  }
  // 누락 · 오기입은 `unspecified`(거절하지 않는다 — §79.2).
  return {
    sessionId,
    userTurns,
    pendingInstruction,
    kind: normalizeScammerHangupKind(kind),
    ...(typeof participantSaidSent === "boolean" ? { participantSaidSent } : {}),
    ...(participantSilent === true ? { participantSilent: true } : {}),
    ...(screenInProgress === true ? { screenInProgress: true } : {}),
    ...(participantUnder14 === true ? { participantUnder14: true } : {}),
    ...(silentBeforeHangup === true ? { silentBeforeHangup: true } : {}),
    ...(participantDisengaged === true ? { participantDisengaged: true } : {}),
    ...(shortfallDeclined === true ? { shortfallDeclined: true } : {}),
  };
}
