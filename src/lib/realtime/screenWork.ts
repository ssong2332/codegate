// ⭐ 2026-12-04 브라우저 E2E X2(사용자 결정 — 화면을 하는 동안 포기 판정을 미룬다).
// 재현: 대출 신청 · 출금 예약 문진표 · 금 구매 화면을 천천히 채우는 동안 서버 화면 기록 줄이 "여러 번 재촉해도 하지 않으니 … 포기로 끝내라"를 넣고
// 사기범이 `end_call give_up`으로 훈련을 끝냈다(9판 · B9 clientContent).
// | # | If | Then |
// |---|---|---|
// | SW1 | 문자 속 화면(랜딩)이 열려 있음 ∧ 연 지 `SCREEN_WORK_MAX_MS` 미만 | 진행 중 — 문자 백스톱 · 끊기 요청에 `screenInProgress: true`(서버가 포기 재촉 문장을 빼고 `give_up` 끊기를 막는다) |
// | SW2 | 연 지 상한 이상(화면만 켜 두고 떠남) | 진행 중 아님(종전 — 포기 열림) |
// | SW3 | 랜딩 닫힘 · 문자함 닫힘 · 연 적 없음 | 진행 중 아님(종전) |
// ⛔ 잎 모듈(값 import 0).

/** SW2 상한 — 화면 하나를 채우는 데 넉넉한 시간(대출 신청 6단계 실측 1 ~ 3분). */
export const SCREEN_WORK_MAX_MS = 5 * 60_000;

/** 판정표 SW. `openedAtMs` = 랜딩이 열린 시각(닫혀 있으면 null). */
export function screenWorkInProgress(openedAtMs: number | null, nowMs: number): boolean {
  return openedAtMs !== null && nowMs - openedAtMs < SCREEN_WORK_MAX_MS;
}
