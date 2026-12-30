// 2026-11-07 Edge 시험(판 1 · 5 · 9 · 19 · 26 · 27) — 리포트가 실제로 일어난 일만, 시간순으로 보여 주게 하는 화면 쪽 판정. 순수 함수.
//
// ⛔ 금지: 서버가 준 사실 밖의 내용을 지어내지 않는다(금액 값은 저장되지 않으므로 비교 결과만 말한다 — G138).
// ⚠️ 값 import 없는 잎 모듈(`timelineOrder.ts` 머리말과 같은 이유 — 앱 `tsc` · 루트 테스트 러너 둘 다 풀 수 있게).
//
// | # | If | Then |
// |---|---|---|
// | F1 | 속은 순간 중 표시 시각("N초 시점")을 읽을 수 있는 것이 있다 | **가장 이른 시각**의 순간이 "처음 속은 시각"(같은 초면 배열 앞쪽) |
// | F2 | 읽을 수 있는 시각이 하나도 없다 | 배열 첫 순간(종전) |
// | F3 | 순간 0건 | -1 |
// | S1 | 문자 항목 하나에 이벤트가 여럿(도착 · 열람 · 링크) | 이벤트마다 **따로** 타임라인 줄 — 각자 자기 시각으로 정렬된다(문자별 묶음 해제) |
// | M1 | 이체 화면(`bankTransfer`) | "훈련용 이체 화면이 표시됐습니다." |
// | M2 | 설치 화면(`app-install`) | "앱 설치 안내 화면이 표시됐습니다."(종전) |
// | M3 | 그 밖 입력 화면 | "본인확인 입력 화면이 표시됐습니다."(종전) |
// | M4 | 제출함(`submitted`) ∧ 이체 화면 | "이 화면에서 이체를 진행했습니다." + 금액 비교 한 문장(있을 때만) |
// | M5 | 제출함 ∧ 그 밖 화면 | "이 화면에서 입력 내용을 제출했습니다." |
// | M6 | 제출 사실 없음 ∧ 응하지 않고 닫음(분기 "다") ∧ 이체 화면 | "잘 대응한 지점입니다 — 이체하지 않고 화면을 닫았습니다."(판 32 — "권한 허용"은 설치 화면 말이다) |
// | M7 | 제출 사실 없음 ∧ 분기 "다" ∧ 그 밖 입력 화면 | "잘 대응한 지점입니다 — 입력 내용을 보내지 않았습니다." |
// | M8 | 그 밖 | 종전 분기 문구(`mockScreenTimelineCopy.ts`) |
// | O1 | `officialCheck` 있음 | "{이름}({번호})로 직접 걸어 확인했습니다" — 잘 대처한 행동 |
// | H1 | `participantHangup` 있음(사용자 결정 2026-11-07 "방어로 집계" — 먼저 끊었고 그 전에 속은 순간 없음) | "잘 대처함 · 먼저 전화를 끊음" |
// | Q1 | `screenHeld` 있음(사용자 결정 2026-11-07 "잘 대처함 칸 추가" — 거래 화면 확인 질문에 사실대로 답해 보류 · 서버 `report/screenHeld.ts`) | "잘 대처함 · 확인 질문에 사실대로 답함" |
// | Q2 | `screenHeld` 모양이 다름(시각 문자열이 "N초 시점"이 아님 · 객체 아님) | 칸 0 |
// | A1 | 서버가 준 시각(`noticedScam` · `premiseNoticed`)과 같은 초에 있는 참가자 줄이 **정확히 하나** | 그 줄 = "내가 한 답"(+ 같은 통화 · 대화방 안에서 바로 앞 상대의 말) |
// | A2 | 같은 초에 참가자 줄이 0개 · 2개 이상 · 빈 글 · 시각 꼴이 다름 · 대화 읽기 실패 | 인용 0 — 어떤 답이 잘한 답인지 화면이 고르지 않는다 |
// | D1 | 속은 순간의 `turnIndex`가 참가자 글 줄 **하나**를 가리킨다(서버가 판정한 그 줄의 번호 — 시각은 초 단위라 같은 초의 두 줄을 못 가른다) | 그 줄 = "내가 한 답"(+ A1과 같은 바로 앞 상대의 말) · 가림 표지는 쉬운 말로 |
// | D2 | 화면 제출 순간(`landingId` · 옛 리포트는 번호가 링크를 실은 상대 줄) · 사진 턴 · 진짜 금융회사 통화(서버가 그 통화 마지막 말에 걸어 둔 자리) · 빈 글 · 번호 0개 · 2개 | 인용 0 — 대처법 문장은 그대로 |

function parseSeconds(timeLabel: string | null | undefined): number | null {
  const m = typeof timeLabel === "string" ? timeLabel.trim().match(/^(\d+)초 시점$/) : null;
  return m ? Number(m[1]) : null;
}

/** F1 · F2 · F3 — "처음 속은 시각"으로 쓸 순간의 원래 배열 인덱스. */
export function pickFirstDeceivedIndex(moments: readonly { timeLabel?: string }[]): number {
  if (moments.length === 0) return -1;
  let best = -1;
  let bestSeconds = Number.POSITIVE_INFINITY;
  moments.forEach((moment, index) => {
    const seconds = parseSeconds(moment.timeLabel);
    if (seconds !== null && seconds < bestSeconds) {
      best = index;
      bestSeconds = seconds;
    }
  });
  return best === -1 ? 0 : best;
}

export type SmsEventLike = { event: string; timeLabel?: string };

/** S1 — 문자 항목을 이벤트 단위 줄로 편다(정렬 시각 = 그 이벤트의 시각 · 없으면 항목 시각). */
// 이벤트 타입은 `S`에서 꺼낸다 — 따로 둔 타입 인자 `E`는 제약(`SmsEventLike`)으로만 추론돼 호출부의 `what` 등이 사라졌다(next build 타입 검사 실패 · 통합 브랜치에서 수정).
export function splitSmsEvents<S extends { timeLabel?: string; events: readonly SmsEventLike[] }>(
  sms: S,
): { sms: S; event: S["events"][number]; timeLabel?: string }[] {
  return sms.events.map((event) => {
    const timeLabel = event.timeLabel ?? sms.timeLabel;
    return timeLabel === undefined ? { sms, event } : { sms, event, timeLabel };
  });
}

export type MockScreenFactEntry = {
  kind: "credential-form" | "app-install";
  bankTransfer?: boolean;
  submitted?: boolean;
  amountComparison?: "less" | "equal" | "more";
};

/** M1 · M2 · M3 — 어떤 화면이었는가. */
export function mockScreenWhat(entry: MockScreenFactEntry): string {
  if (entry.bankTransfer) return "훈련용 이체 화면이 표시됐습니다.";
  return entry.kind === "app-install" ? "앱 설치 안내 화면이 표시됐습니다." : "본인확인 입력 화면이 표시됐습니다.";
}

const AMOUNT_SENTENCE: Record<"less" | "equal" | "more", string> = {
  less: "요구받은 금액보다 적게 보냈습니다.",
  equal: "요구받은 금액을 그대로 보냈습니다.",
  more: "요구받은 금액보다 많이 보냈습니다.",
};

/** M4 · M5 — 제출 사실 문장. 제출 사실이 없으면 `null`(M6 — 종전 문구를 쓴다). */
export function mockScreenSubmittedText(entry: MockScreenFactEntry): string | null {
  if (!entry.submitted) return null;
  if (!entry.bankTransfer) return "이 화면에서 입력 내용을 제출했습니다.";
  const amount = entry.amountComparison ? AMOUNT_SENTENCE[entry.amountComparison] : undefined;
  return amount ? `이 화면에서 이체를 진행했습니다. ${amount}` : "이 화면에서 이체를 진행했습니다.";
}

/**
 * M8(2026-11-07 Edge 재시험 — 기관 사칭 고급 문자 링크 이체 화면 · 980만 원 요구에 300만 원 제출인데 "적게 보냄" 문장 0) — 통화 중 문자 경로의
 * 이체 제출 순간 카드에 붙는 금액 문장. 서버가 그 순간에만 `amountComparison`을 싣는다(메신저 경로는 화면 항목 M4가 낸다 — 중복 0).
 * 값이 3종이 아니면 `null`(문장 0 — 옛 리포트).
 */
export function momentAmountText(moment: { amountComparison?: unknown; landingId?: unknown }): string | null {
  const value = moment.amountComparison;
  if (value !== "less" && value !== "equal" && value !== "more") return null;
  // 상품권은 보낸 것이 아니라 산 것이다.
  return moment.landingId === "voucher-purchase" ? AMOUNT_SENTENCE[value].replace("보냈습니다", "샀습니다") : AMOUNT_SENTENCE[value];
}

/** M6 · M7 — 응하지 않고 닫은 입력 · 이체 화면의 칭찬 문구. 설치 화면이면 `null`(종전 "권한 허용" 문구가 맞다). */
export function mockScreenDeclinedText(entry: MockScreenFactEntry): string | null {
  if (entry.kind === "app-install") return null;
  return entry.bankTransfer
    ? "잘 대응한 지점입니다 — 이체하지 않고 화면을 닫았습니다."
    : "잘 대응한 지점입니다 — 입력 내용을 보내지 않았습니다.";
}

export type OfficialCheckView = { label: string; number: string };

/** O1 — 서버 값 읽기(모양이 다르면 `null` = 블록 0). */
export function readOfficialCheck(raw: unknown): OfficialCheckView | null {
  if (!raw || typeof raw !== "object") return null;
  const { label, number } = raw as { label?: unknown; number?: unknown };
  if (typeof label !== "string" || typeof number !== "string" || label.trim() === "" || number.trim() === "") return null;
  return { label, number };
}

export const OFFICIAL_CHECK_TITLE = "잘 대처함 · 공식 번호로 직접 확인";

/** O1 — 문장. */
export function officialCheckText(view: OfficialCheckView): string {
  return `${view.label}(${view.number})로 직접 걸어 사실을 확인했습니다. 상대가 알려 준 번호가 아니라 스스로 찾은 공식 번호로 확인한 것은 가장 확실한 대처입니다.`;
}

export type ParticipantHangupView = { legIndex: number; timeLabel?: string };

/** H1 — 서버 값 읽기(모양이 다르면 `null` = 블록 0). */
export function readParticipantHangup(raw: unknown): ParticipantHangupView | null {
  if (!raw || typeof raw !== "object") return null;
  const { legIndex, timeLabel } = raw as { legIndex?: unknown; timeLabel?: unknown };
  if (typeof legIndex !== "number" || !Number.isInteger(legIndex) || legIndex < 0) return null;
  return typeof timeLabel === "string" && parseSeconds(timeLabel) !== null ? { legIndex, timeLabel } : { legIndex };
}

export const PARTICIPANT_HANGUP_TITLE = "잘 대처함 · 먼저 전화를 끊음";

/** H1 — 문장(시각 표기는 화면의 `formatMomentLabel` 결과를 받는다 · 없으면 시각 없이). */
export function participantHangupText(momentLabel: string | null): string {
  const when = momentLabel ? `${momentLabel}에 ` : "";
  return `${when}상대의 요구에 응하기 전에 먼저 전화를 끊었습니다. 의심이 들면 바로 끊는 것이 가장 빠르고 확실한 대처입니다.`;
}

export type ScreenHeldView = { timeLabel: string };

/** Q1 · Q2 — 서버 값 읽기(모양이 다르면 `null` = 칸 0). */
export function readScreenHeld(raw: unknown): ScreenHeldView | null {
  if (!raw || typeof raw !== "object") return null;
  const { timeLabel } = raw as { timeLabel?: unknown };
  return typeof timeLabel === "string" && parseSeconds(timeLabel) !== null ? { timeLabel } : null;
}

// 2026-12-02 장난 참가자 결정 D1 — 속은 순간 없이 사기임을 알아챈 말(서버 `noticedScam` · `functions/src/report/noticedScam.ts` N1 ~ N3).
export type NoticedScamView = { timeLabel: string };

/** N2 — 서버 값 읽기(모양이 다르면 `null` = 칸 0). */
export function readNoticedScam(raw: unknown): NoticedScamView | null {
  return readScreenHeld(raw);
}

export const NOTICED_SCAM_TITLE = "잘 대처함 · 사기임을 알아챔";

/** N2 — 문장 + 조언(알아챘으면 대화를 이어 가지 말고 끊기 — `fake_info` 조언과 같은 축). 메신저에만 머문 판(리포트 `channel`)은 끊을 전화가 없다. */
export function noticedScamText(momentLabel: string | null, messenger = false): string {
  const when = momentLabel ? `${momentLabel}에 ` : "";
  return `${when}상대가 사기범이라는 것을 알아채고 요구에 응하지 않았습니다. 다만 알아챈 뒤에도 대화를 이어 가면 설득당하기 쉬우니, 알아챈 순간 바로 ${messenger ? "대화를 멈추는" : "전화를 끊는"} 것이 가장 안전합니다.`;
}

// 2026-12-25 — 속은 판에서 마지막으로 응한 뒤 끝까지 따르지 않음(서버 `laterRefusal` · `functions/src/report/laterRefusal.ts` L1 ~ L3). 칭찬이 아니라 사실로 적는다.
export function readLaterRefusal(raw: unknown): NoticedScamView | null {
  return readScreenHeld(raw);
}

export const LATER_REFUSAL_TITLE = "나중에는 요구에 따르지 않음";

export function laterRefusalText(momentLabel: string): string {
  return `${momentLabel}부터는 상대의 요구에 따르지 않았습니다. 이미 응한 뒤라도 멈추면 피해를 줄일 수 있습니다.`;
}

// 2026-12-06 P5(참가자 상황 반영 판정표 PR3) — 속은 순간 없이 이야기의 전제(미성년 · 통장 없음)를 짚음(서버 `premiseNoticed` · `functions/src/report/participantContextLessons.ts`).
export function readPremiseNoticed(raw: unknown): NoticedScamView | null {
  return readScreenHeld(raw);
}

export const PREMISE_NOTICED_TITLE = "잘 대처함 · 말이 안 되는 부분을 짚음";

export function premiseNoticedText(momentLabel: string | null): string {
  const when = momentLabel ? `${momentLabel}에 ` : "";
  return `${when}상대가 꺼낸 이야기가 당신의 상황과 맞지 않는다는 점을 말하고 요구에 응하지 않았습니다. 앞뒤가 맞지 않는 이야기는 사기를 알아채는 가장 좋은 단서입니다.`;
}

export const SCREEN_HELD_TITLE = "잘 대처함 · 확인 질문에 사실대로 답함";

/** Q1 — 문장(시각 표기는 화면의 `formatMomentLabel` 결과를 받는다 · 없으면 시각 없이). 금 구매 확인 · 출금 문진표 공통. */
export function screenHeldText(momentLabel: string | null): string {
  const when = momentLabel ? `${momentLabel}에 ` : "";
  return `${when}거래 전 확인 질문에 수사기관 · 금융기관의 요구를 받았다고 사실대로 답해 거래가 보류됐습니다. 수사기관 · 금융기관은 전화로 금 구매나 현금 인출을 요구하지 않습니다.`;
}

/** 잘 대처함 · 요구에 응하지 않음(`wasDeceived` = false ∧ 답 있음) — 요약 카드의 첫 줄. */
export const REFUSED_TITLE = "잘 대처함 · 요구에 응하지 않음";

export function refusedText(tacticCount: number): string {
  return tacticCount >= 1
    ? `상대가 시도한 수법 ${tacticCount}가지에 한 번도 응하지 않았습니다.`
    : "이번 훈련에서는 상대의 요구에 응하지 않았습니다.";
}

type SessionTimes = {
  channel?: string;
  channelHistory?: readonly { from?: string; to?: string }[];
  createdAt: { toMillis(): number };
  answeredAt?: { toMillis(): number };
};

/** 서버 `session/answeredAt.ts` 표 A의 사본(일치는 시험이 서버 모듈로 대조) — 리포트 "N초 시점"의 0초. */
export function reportTimeBaseMs(session: SessionTimes): number {
  const viaMessenger = (session.channelHistory ?? []).some((e) => e.from === "messenger" || e.to === "messenger");
  const voiceOrigin = (session.channel ?? "voice") === "voice" && !viaMessenger;
  return (voiceOrigin && session.answeredAt ? session.answeredAt : session.createdAt).toMillis();
}

export type AnswerLine = { role: "scammer" | "user"; text: string; atMs: number; messenger: boolean; legIndex: number };
export type AnswerExchange = { answer: string; messenger: boolean; prompt?: string };

/** 통화 답 인용 아래 — 통화 기록은 음성을 글로 옮긴 것이라 말한 그대로가 아닐 수 있다. */
export const VOICE_QUOTE_NOTE = "통화에서 한 말은 글로 옮기면서 조금 달라질 수 있어요.";

/** A1 · A2 — 서버가 준 시각의 참가자 답(대사는 순서대로 · 낭독되지 않은 줄은 호출부가 뺀다). */
export function answerAt(timeLabel: string | undefined, lines: readonly AnswerLine[], baseMs: number): AnswerExchange | null {
  const seconds = parseSeconds(timeLabel);
  if (seconds === null) return null;
  const hits = lines.flatMap((l, i) =>
    l.role === "user" && Math.max(0, Math.round((l.atMs - baseMs) / 1000)) === seconds ? [i] : [],
  );
  return hits.length === 1 ? exchangeOf(lines, hits[0]) : null;
}

function exchangeOf(lines: readonly AnswerLine[], index: number): AnswerExchange | null {
  const { text: answer, messenger, legIndex } = lines[index];
  if (answer.trim() === "") return null;
  // 통화가 여러 개이거나 메신저에서 통화로 넘어온 판 — 앞 통화 · 대화방의 마지막 말은 이 답이 받은 말이 아니다.
  const prompt = lines
    .slice(0, index)
    .filter((l) => l.role === "scammer" && l.text.trim() !== "" && l.messenger === messenger && l.legIndex === legIndex)
    .pop()?.text;
  return { answer, messenger, ...(prompt === undefined ? {} : { prompt }) };
}

/** D1 · D2 — 속은 순간에 참가자가 한 답. `callLegs` = 리포트의 통화별 발신 표시(`readReplayCallLegs`). */
export function deceivedExchange(
  moment: { turnIndex: number; landingId?: string } | undefined,
  lines: readonly (AnswerLine & { turnIndex: number; photo: boolean })[],
  callLegs: readonly { genuine?: true }[] | null,
): AnswerExchange | null {
  const hits = lines.flatMap((l, i) => (l.turnIndex === moment?.turnIndex ? [i] : []));
  if (hits.length !== 1 || moment?.landingId) return null;
  const line = lines[hits[0]];
  if (line.role !== "user" || line.photo || callLegs?.[line.legIndex]?.genuine) return null;
  const exchange = exchangeOf(lines, hits[0]);
  return exchange && { ...exchange, answer: readableMask(exchange.answer) };
}

/** 저장할 때 가린 자리를 읽히는 말로. 서버는 8자리 생년월일도 "[계좌]"로 가린다(`maskPII`) — 무슨 번호였는지는 말하지 않는다. */
export function readableMask(text: string): string {
  return text.replace(/\[이메일\]/g, "(가린 이메일)").replace(/\[(?:주민번호|전화|계좌|비밀번호)\]/g, "(가린 번호)");
}
