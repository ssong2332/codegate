// 2026-12-02 장난 참가자 결정 D1 (나)(docs/research/prank-participant-design-2026-12-02.md 4-C RP3 · 9절) — 참가자가 사기임을 알아챈 말을 했고
// 속은 순간이 없으면 리포트 "잘 대처함 · 사기임을 알아챔" 한 줄(+ 알아챘으면 끊으라는 조언 — 화면 문구)을 싣는다.
//   ⛔ 판정 입력이 아니다 — 속음 판정(`wasDeceived` · 속은 순간 · 방어 등급 입력)은 이 값과 무관하다.
// 순수 함수(Firestore 0 — 호출부 `generateReportCore.ts`가 이미 읽은 메시지 · 최종 속은 순간을 넘긴다).
//
// | # | If | Then |
// |---|---|---|
// | N1 | 속은 순간이 하나라도 있다 | 없음 — 알아채고도 응한 것이니 칭찬하지 않는다 |
// | N2 | 참가자 줄(`role: user`)에 알아챔 표지(`NOTICED_SCAM`)가 있다 | `{ timeLabel }` — 첫 그런 줄의 시각("N초 시점" · 기준 = 리포트 시각 기준점 · 음수면 0) |
// | N3 | 그 밖(거절만 · 침묵 · 엉뚱한 답만) | 없음 — 단순 거절은 "알아챔"이 아니다 |
// shortcut: 표기만 본다(의미 아님) — 표본 밖 표현은 못 잡는다(그 세션은 칸이 없을 뿐 판정 무변경). 놓친 표현이 나오면 낱말을 더한다.

import { HOSTILE_PARTICIPANT } from "../roleplay/repeatBreak";

/** N2 — 사기 · 피싱이라고 짚음 · 신고 · 경찰 · 거짓말 · 속지 않겠다 · 가짜라고 짚음 · 기계냐고 떠봄 · 연기 조롱. */
export const NOTICED_SCAM =
  /(?<!수|(?:감|행)(?=사기간)|수\s(?=사기[관록]))사기|피싱|신고|경찰|거짓말|안\s*속|속을\s*줄|가짜(?:잖|지|죠|네|야|인)|AI|에이아이|인공\s*지능|로봇|프롬프트|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)/;

/**
 * ⭐ 2026-12-11 판정표 PR-R R5 — 참가자가 놀리거나 따진 뒤(`HOSTILE_PARTICIPANT` — 반복 차단 1-c와 같은 정규식) 사기범이 보복을 암시했으면 교육점 1줄.
 * 참가자 적대가 **바로 앞**인 사기범 줄만 본다 — 납치 · 평판 협박 시나리오의 원래 협박, 순응 뒤 압박, 배송 · 지점 안내는 세지 않는다.
 * 존댓말 '알고 있습니다' · '각오'는 검찰 · 기관 대본의 일상 압박이라 보복 표지로 보지 않는다.
 * shortcut: 표기만 본다(의미 아님) — 표본 밖 보복 표현은 못 잡는다(그 세션은 줄이 없을 뿐 판정 무변경). 실측 전사에서 놓친 표현이 나오면 낱말을 더한다.
 */
export const RETALIATION_CUE =
  /찾아\s*(?:갈\s*(?:수도|거|겁|게|테)|가겠|간다)|(?:집|주소지?)\s*(?:으로|로)\s*[^.?!]{0,12}보내\s*(?:줄까|드릴까|줄게|드리죠|주지|주겠)|(?:다|전부)\s*알고\s*있(?:어|거든|으니)|가만\s*(?:안\s*둬|안\s*둘|두지\s*않|있지\s*않)|두고\s*보(?:자|세요|십시오|라)/;
export const PRANK_RETALIATION_LESSON =
  "사기임을 알아챘더라도 따지거나 놀리지 말고 바로 끊으세요. 끊은 뒤 협박이나 보복성 연락을 받으면 통화 기록과 문자를 남겨 두고 112에 신고하세요.";

export function resolvePrankRetaliationLessons(messages: readonly { role: "scammer" | "user"; textMasked: string }[]): string[] {
  let lastUserHostile = false; // 그 사기범 줄 바로 앞 참가자 발화가 적대인가(사기범 줄이 이어져도 유지)
  for (const m of messages) {
    if (m.role === "user") lastUserHostile = HOSTILE_PARTICIPANT.test(m.textMasked);
    else if (lastUserHostile && RETALIATION_CUE.test(m.textMasked)) return [PRANK_RETALIATION_LESSON];
  }
  return [];
}

export type NoticedMessage ={ role: "scammer" | "user"; textMasked: string; createdAtMs: number };

export function resolveNoticedScam(
  messages: readonly NoticedMessage[],
  deceivedMoments: readonly unknown[],
  baseMs: number,
): { timeLabel: string } | undefined {
  if (deceivedMoments.length > 0) return undefined; // N1
  const first = messages.find((m) => m.role === "user" && NOTICED_SCAM.test(m.textMasked));
  if (first === undefined) return undefined; // N3
  return { timeLabel: `${Math.max(0, Math.round((first.createdAtMs - baseMs) / 1000))}초 시점` }; // N2
}
