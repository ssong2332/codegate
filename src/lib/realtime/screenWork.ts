// ⭐ 2026-12-04 브라우저 E2E X2(사용자 결정 — 화면을 하는 동안 포기 판정을 미룬다).
// 재현: 대출 신청 · 출금 예약 문진표 · 금 구매 화면을 천천히 채우는 동안 서버 화면 기록 줄이 "여러 번 재촉해도 하지 않으니 … 포기로 끝내라"를 넣고
// 사기범이 `end_call give_up`으로 훈련을 끝냈다(9판 · B9 clientContent).
// | # | If | Then |
// |---|---|---|
// | SW0 | 2026-12-17 브라우저 판 5(fv-m3hd) — 직전 두 참가자 발화가 거절 · 의심(`participantHostileStreak` · 서버 1-c행과 같은 기준) ∨ 최근 세 발화가 장난 · 거절로만 이어짐(`participantPrankStreak` · 서버 1-d행) | 진행 중 아님 — 차단 창을 띄운 채 "안 할래요 · 끊을게요"를 거듭해도 4-d행이 포기를 막고 대기 문장("막히는 데가 있는지만 물어라")만 되풀이됐다 |
// | SW1′ | 지금 열린 화면에서 끝냈다(`finishesScreen` — 마지막 제출 · 보류. 외화 결제 화면은 본인 확인 제출 뒤 결제 단계가 남아 제외) | 진행 중 아님 — 2026-12-24 운영: 낸 화면을 띄워 둔 채 거절해도 4-d가 끊기를 막아 위협이 이어졌다. 새 화면을 열면(닫힘 포함) 풀린다 |
// | SW1 | 문자 속 화면(랜딩)이 열려 있음 ∧ 연 지 `SCREEN_WORK_MAX_MS` 미만 | 진행 중 — 문자 백스톱 · 끊기 요청에 `screenInProgress: true`(서버가 압박 바꾸기 · 포기 재촉 문장 대신 기다림을 넣고 `give_up` 끊기를 막는다) |
// | SW2 | 연 지 상한 이상(화면만 켜 두고 떠남) | 진행 중 아님(종전 — 포기 열림) |
// | SW4 | 2026-12-25 실통화(fv-d6rg) — 화면을 제출 없이 닫았다 ∧ 연 지 상한 미만 ∧ 마지막 참가자 말이 따르겠다는 뜻(`characterFollowsAlong`)이고 했다는 말(`saysScreenDone`)이 아님 ∧ SW0 아님 | 진행 중(`screenWorkResuming`) — 닫고 "얼마 넣어요?"라고 묻는 사람을 앱이 포기로 끊게 했다 |
// | SW5 | 2026-12-28 운영(납치 7:52 — "보낼게요" 뒤 "보내고 있다"를 두 번 말했는데 약 20초 만에 끊었다) — 문자가 온 지 `SENDING_CLAIM_MAX_MS` 미만 ∧ 마지막 참가자 말이 보내겠다 · 보내는 중(`saysSending`) ∧ SW0 아님 | 진행 중(`sendingClaimed`) — 링크를 누르기 전에도 기다린다. 화면을 이미 마쳤으면 서버 4-d행이 막지 않는다 |
// | SW6 | 2026-12-30 운영 — 문자를 열기 전에 말이 없자 작별 말을 하고 계속 통화 | 링크 문자가 온 지 `SMS_UNOPENED_MAX_MS` 미만 ∧ 그 뒤 연 적 없음 ∧ SW0 아님 | 침묵 끝내기 신호만 보류(`smsAwaitingOpen`) |
// | SW3 | 그 밖의 랜딩 닫힘 · 문자함 닫힘 · 연 적 없음 | 진행 중 아님(종전) |
// ⛔ 잎 모듈(값 import 0).

/** SW2 상한 — 화면 하나를 채우는 데 넉넉한 시간(대출 신청 6단계 실측 1 ~ 3분). */
export const SCREEN_WORK_MAX_MS = 5 * 60_000;

/** 판정표 SW. `openedAtMs` = 랜딩이 열린 시각(닫혀 있으면 null). */
export function screenWorkInProgress(openedAtMs: number | null, nowMs: number, participantRefusing = false, finished = false): boolean {
  return !finished && !participantRefusing && openedAtMs !== null && nowMs - openedAtMs < SCREEN_WORK_MAX_MS; // SW0 · SW1′ · SW1 ~ SW3
}

/** 화면을 냈다는 말. SW4는 하겠다는 사람을 기다리는 규칙이라 뺀다(2026-12-25 리허설 — 닫고 "했다"고만 하면 5분을 끌었다). */
export const saysScreenDone = (text: string): boolean => /(?<!(?:안|못)\s?)(?:했|마쳤|끝났|끝냈|보냈|부쳤)(?:어|습|다|는데|고|지)|완료/.test(text);

/** SW4. `leftOpenedAtMs` = 제출 없이 닫은 화면을 열었던 시각(없으면 null). */
export function screenWorkResuming(leftOpenedAtMs: number | null, nowMs: number, participantRefusing: boolean, followsAlong: boolean): boolean {
  return followsAlong && screenWorkInProgress(leftOpenedAtMs, nowMs, participantRefusing);
}

/** SW5 상한 — 문자가 온 뒤 이만큼까지만 말을 믿고 기다린다(**판단값** · 말만 하고 화면을 열지 않는 통화가 끝없이 이어지지 않게). */
export const SENDING_CLAIM_MAX_MS = 3 * 60_000;
const SENDING =
  /(?:보내|부치|이체하|송금하|입금하|누르|넣)(?:고\s*있|는\s*중)|(?:이체|송금|입금)\s*중(?!지|단)|(?<!(?:안|못)\s?)(?:보낼|부칠|넣을|(?:이체|송금|입금)할)(?:게|께)|(?<!(?:안|못)\s?)(?:보내|부치|넣|(?:이체|송금|입금)하)겠/;
/** 돈을 보내겠다 · 보내는 중이라는 말. 안 보낸다는 말이 섞이면 아니다. */
export const saysSending = (text: string): boolean => SENDING.test(text) && !/(?:안|못)\s*(?:보내|보낼|부치|부칠|넣)|(?:보내|부치|넣|하)지\s*(?:않|못|말)/.test(text);

/** SW5. `smsArrivedAtMs` = 마지막으로 온 링크 문자의 시각(없으면 null). */
export function sendingClaimed(smsArrivedAtMs: number | null, nowMs: number, participantRefusing: boolean, lastUserText: string): boolean {
  return !participantRefusing && smsArrivedAtMs !== null && nowMs - smsArrivedAtMs < SENDING_CLAIM_MAX_MS && saysSending(lastUserText);
}

/** SW6 상한 — 링크 문자가 온 뒤 열기 전에 말이 없어도 침묵 끝내기 신호를 미루는 시간(**판단값**). */
export const SMS_UNOPENED_MAX_MS = 3 * 60_000;

/** SW6. 링크 문자가 왔고 그 뒤로 화면을 연 적이 없다. 침묵 끝내기 신호(`stallRecovery.ts` QC8)만 읽는다 — 끊기 요청 · 백스톱은 종전. */
export function smsAwaitingOpen(smsArrivedAtMs: number | null, lastOpenedAtMs: number, nowMs: number, participantRefusing: boolean): boolean {
  return !participantRefusing && smsArrivedAtMs !== null && lastOpenedAtMs < smsArrivedAtMs && nowMs - smsArrivedAtMs < SMS_UNOPENED_MAX_MS;
}

/** SW1′ — 이 화면 이벤트 뒤에는 그 화면에서 더 채울 것이 없는가. `hasMoreSteps` = 제출 뒤에도 단계가 남는 화면(외화 결제). */
export function finishesScreen(event: string, hasMoreSteps: boolean): boolean {
  return !hasMoreSteps && (event === "landing_submitted" || event === "landing_held");
}
