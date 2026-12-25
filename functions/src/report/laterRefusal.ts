// 2026-12-25 운영 실통화(카드사 사칭 중급) — 네 번 응한 뒤 "카드 뒤에 있는 번호로 직접 전화해 볼게요" · "안 할래요" · "그만 끊을게요"로 끝냈는데
// 리포트에는 응한 순간만 나왔다. 응한 뒤 **끝까지** 따르지 않은 사실을 한 줄 싣는다.
//   ⛔ 판정 입력이 아니다 — 속음 판정(`wasDeceived` · 속은 순간 · 방어 등급 입력)은 이 값과 무관하다.
//   ⛔ `noticedScam.ts` N1(속은 판은 알아챘다고 칭찬하지 않는다) · `participantHangup.ts` P3(이미 속았으면 속음 그대로)는 그대로다 —
//      그 둘은 "알아채고도 응함 · 응한 뒤 끊음"을 막아 냈다고 하지 않는 규칙이고, 이 줄은 응한 뒤 멈춘 때를 사실로만 적는다.
//
// | # | If | Then |
// |---|---|---|
// | L1 | 속은 순간이 없다 | 없음(안 속은 판은 `noticedScam` 등 종전 줄이 맡는다) |
// | L2 | 마지막 속은 순간 · 화면 제출 · 화면 허용 · 그 뒤의 응하는 말(`COOPERATIVE_PARTICIPANT` ∧ 거절 아님)보다 뒤에 거절 · 의심하는 말이 있다 | `{ timeLabel }` — 첫 그런 말의 시각 |
// | L3 | 그 밖(거절 뒤 다시 응하고 끝남 · 정당한 제3자 통화에서 한 말뿐) | 없음 |
// 거절 · 의심 = 두 판정이 모두 참(`HOSTILE_PARTICIPANT` ∧ `isParticipantPushback`) — 앞의 것은 웃음을, 뒤의 것은 "문자 확인해 볼게요"를 거절로 센다.
// shortcut: 참가자 줄의 시각은 말한 때보다 몇 초 늦게 적힌다 — 제출 직전에 한 거절을 제출 뒤로 볼 수 있다. 실제로 나오면 화면을 연 시각까지 본다.
import { COOPERATIVE_PARTICIPANT, HOSTILE_PARTICIPANT } from "../roleplay/repeatBreak";
import { isParticipantPushback } from "../roleplay/signalConsistency";

export type RefusalMessage = { role: "scammer" | "user"; textMasked: string; turnIndex: number; createdAtMs: number; legIndex?: number };

export function resolveLaterRefusal(input: {
  messages: readonly RefusalMessage[];
  deceivedMoments: readonly { turnIndex: number }[];
  /** 가짜 화면을 제출 · 허용한 시각(ms). */
  screenConsentMs: readonly number[];
  /** 정당한 제3자 통화의 번호 — 사기범에게 한 말이 아니다. */
  genuineLegIndexes?: readonly number[];
  baseMs: number;
}): { timeLabel: string } | undefined {
  const { messages, deceivedMoments, screenConsentMs, genuineLegIndexes = [], baseMs } = input;
  if (deceivedMoments.length === 0) return undefined; // L1
  const lastTurn = Math.max(...deceivedMoments.map((m) => m.turnIndex));
  const lastConsent = Math.max(-Infinity, ...screenConsentMs);
  let first: RefusalMessage | undefined;
  for (const m of messages) {
    if (m.role !== "user" || m.turnIndex <= lastTurn || m.createdAtMs <= lastConsent) continue;
    if (m.legIndex !== undefined && genuineLegIndexes.includes(m.legIndex)) continue;
    if (HOSTILE_PARTICIPANT.test(m.textMasked) && isParticipantPushback(m.textMasked)) first ??= m;
    else if (COOPERATIVE_PARTICIPANT.test(m.textMasked)) first = undefined; // L3
  }
  return first && { timeLabel: `${Math.max(0, Math.round((first.createdAtMs - baseMs) / 1000))}초 시점` }; // L2
}
