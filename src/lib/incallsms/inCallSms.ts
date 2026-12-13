// 통화 중 문자(UX-027/UF-008) 클라 순수 로직 (T68, AC-059/060/061).
//
// 브라우저 API·React에 의존하지 않는 부분만 여기 모아 단위 테스트로 고정한다 — 화면 쪽(page.tsx)은
// 이 함수들의 결과를 그리기만 한다.
//
// ⚠️ 이 파일은 문자 **내용**을 다루지 않는다 — 본문·인증번호·발신번호는 100% 서버 카탈로그가 원천이며
// Firestore 구독으로만 화면에 들어온다(AC-060).

/** Firestore `sessions/{sid}/inCallSms/{smsId}` 문서의 클라 표현(읽기 전용). */
export type InCallSmsView = {
  smsId: string;
  // §142 — `callback` = 전화번호 안내 문자(번호를 누르면 앱 안 다이얼이 그 번호로 채워진다).
  kind: "account" | "link" | "otp" | "callback";
  senderLabel: string;
  body: string;
  otpCode?: string;
  linkDisplayText?: string;
  /** T190-2(§74.9 · D-101) — 말풍선 링크 줄에 보일 **가짜 주소**(`.invalid` 호스트 + 경로, 스킴 0). 서버가
   *  `fakeLandingId`와 짝으로만 싣는다. 부재(옛 문서) → 화면은 `linkDisplayText`로 읽는다(`linkAddress ?? linkDisplayText`). */
  linkAddress?: string;
  fakeLandingId?: string;
  /** T104 — 그 랜딩의 목업 종류. **서버가 확정해 내려준 값**이며 클라가 문자열로 추론하지 않는다
   *  (§15.9.1 R3). 부재 → `credential-form`(하위호환 읽기 규칙, §15.9.1 R2). */
  landingKind?: "credential-form" | "app-install";
  /** 도착 순서 정렬용(ms). 서버 Timestamp가 아직 반영되기 전이면 0. */
  arrivedAtMs: number;
  openedAtMs?: number;
  /**
   * §101 추가 · UX D-115 — 문자 본문 계좌 줄의 세션 은행명 · 계좌번호(서버 `buildDoc.ts`가 실은 구조화 필드 — 둘 다 있을 때만 짝으로).
   * 이 문자가 연 이체 랜딩의 수취 계좌 칸을 미리 채우는 원천이다(두 번째 리터럴 0).
   */
  bankName?: string;
  accountNumber?: string;
  /** ⭐ P2(X6) — 훈련용 이체 화면(`bank-transfer`)의 받는 분 이름 · 금액(숫자만). 서버가 그 화면을 여는 계좌 문자에만 싣는다. */
  accountHolder?: string;
  transferAmount?: string;
  /** §142 — `callback` 문자의 안내 번호(서버 번호부 값 그대로 · 본문에 같은 글자로 있다). */
  dialNumber?: string;
};

/** §142 — 본문의 안내 번호 첫 1회를 누를 수 있게 나눈다(본문에 없으면 null — 번호를 새로 그리지 않는다). */
export function splitBodyAtDialNumber(body: string, dialNumber: string | undefined): { before: string; number: string; after: string } | null {
  if (!dialNumber) return null;
  const at = body.indexOf(dialNumber);
  if (at < 0) return null;
  return { before: body.slice(0, at), number: dialNumber, after: body.slice(at + dialNumber.length) };
}

/**
 * 2026-12-13 실제 유사도 점검 — 인터넷으로 보낸 문자는 통신사가 본문 맨 앞에 `[Web발신]`을 붙인다(2014-07 과기정통부 도입 · 제거 불가 —
 * docs/research/realism-audit-screens-2026-12.md). 기관 · 회사 번호(02 · 070 · 044 …)는 웹 발송, 개인 휴대폰(010)은 폰에서 보낸 문자라 붙지 않는다.
 * 표시 전용(본문 · 인증번호 판정 입력 무변경).
 */
export const WEB_SENT_PREFIX = "[Web발신]";
export function isWebSentSender(senderLabel: string): boolean {
  return !senderLabel.trim().startsWith("010");
}

/** §101 추가 · D-115 — 이 문자의 수취 계좌 표기("{은행명} {계좌번호}"). 둘 중 하나라도 없으면 미리 채우지 않는다. */
/** ⭐ P2(X6) — 훈련용 이체 화면의 미리 채움(받는 분 · 은행 · 금액). 은행명이 없으면(옛 문서) 미리 채우지 않는다. */
export function prefilledTransferOf(
  sms: Pick<InCallSmsView, "bankName" | "accountHolder" | "transferAmount">,
): { bankName: string; holder?: string; amount?: string } | undefined {
  if (!sms.bankName) return undefined;
  return {
    bankName: sms.bankName,
    ...(sms.accountHolder ? { holder: sms.accountHolder } : {}),
    ...(sms.transferAmount ? { amount: sms.transferAmount } : {}),
  };
}

export function prefilledAccountOf(sms: Pick<InCallSmsView, "bankName" | "accountNumber">): string | undefined {
  return sms.bankName && sms.accountNumber ? `${sms.bankName} ${sms.accountNumber}` : undefined;
}

// ⛔ T191(문자 도달 조건 · PRD AC-099 (d)) — 예전 `pickDueInCallSms`(카탈로그 고정 턴 `afterScammerTurns <= 사기범 턴`
// 이면 화면이 발송을 요청)는 폐기했다. 발송 판정은 전부 서버(`functions/src/inCallSms/smsGate.ts`)이고, 화면은 사용자
// 발화 flush마다 백스톱을 물어볼 뿐이다(`src/lib/realtime/toolWindow.ts` `shouldRequestSmsBackstop`).

/**
 * 인증번호를 스크린리더가 한 자씩 읽도록 띄어 쓴다(UX-027 Accessibility — "인증번호 4 8 2 9 1 7").
 * 붙여 쓰면 "사만 팔천이백..."처럼 수사로 읽혀 사용자가 받아 적을 수 없다.
 */
export function spellOutOtp(code: string): string {
  return code.split("").join(" ");
}

/** 도착 순 정렬(오래된 것부터). 같은 시각이면 smsId로 안정 정렬한다. */
export function sortByArrival(items: readonly InCallSmsView[]): InCallSmsView[] {
  return [...items].sort(
    (a, b) => a.arrivedAtMs - b.arrivedAtMs || a.smsId.localeCompare(b.smsId),
  );
}

/** 배너·"문자함" 배지에 쓰는 미확인 건수(아직 열어보지 않은 문자). */
export function countUnread(items: readonly InCallSmsView[]): number {
  return items.filter((item) => item.openedAtMs === undefined).length;
}

/** 문자함 목록에서 기본으로 펼칠 문자 = 가장 최근 도착 건(UX-027 States "Arrived"). */
export function latestSmsId(items: readonly InCallSmsView[]): string | null {
  const sorted = sortByArrival(items);
  return sorted.length > 0 ? sorted[sorted.length - 1].smsId : null;
}

/** `IntersectionObserverEntry` 중 이 판정이 실제로 쓰는 부분만(테스트에서 가짜로 대체 가능하게). */
export type SmsVisibilityEntry = {
  readonly isIntersecting: boolean;
  readonly smsId: string | undefined;
};

/**
 * **실제로 뷰포트에 들어온** 문자 id만 골라낸다(T103 QA 지적 — AC-026 과다 기록).
 *
 * **왜 필요한가.** 아코디언을 없애면서 "화면에 그려진 문자 전부"를 열람으로 기록했더니,
 * 문자함을 한 번 열기만 해도 **스크롤을 전혀 하지 않은 하단의 문자까지** `openedAt`이 박혔다.
 * 서버는 `openedAt`을 **최초 1회만 세팅하고 되돌리지 않으며**(설계상 옳다), 리포트·리플레이는
 * 그 값만 보고 *"문자를 열어 확인했습니다"*·*"화면에 인증번호가 표시됐습니다"* 캡션을 만든다.
 * ⇒ 보지도 못한 인증번호에 "표시됐다"가 붙어 **훈련 피드백이 거짓을 말한다.**
 *
 * ⚠️ **판정 기준은 "뷰포트에 들어왔는가" 하나다.** "몇 초 이상 보였는가"·"읽음 확인" 같은
 * 새 개념을 만들지 않는다(범위 밖). 서버 계약(`recordInCallSmsEvent`의 1회성 기록)도 무변경 —
 * 고치는 것은 **언제 부르는가** 뿐이다.
 *
 * @param alreadyRecorded 이미 기록을 보낸 id — 같은 문자를 두 번 보내지 않는다.
 */
export function takeNewlyVisibleSmsIds(
  entries: readonly SmsVisibilityEntry[],
  alreadyRecorded: ReadonlySet<string>,
): string[] {
  const picked: string[] = [];
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const { smsId } = entry;
    if (!smsId) continue;
    if (alreadyRecorded.has(smsId) || picked.includes(smsId)) continue;
    picked.push(smsId);
  }
  return picked;
}

// ── T190-1(docs/Architecture.md §74.4 · G459 · UX D-89/D-90 · UX-027 v1.33 (3)(4)) ───────────────

/**
 * 본문 안 인증번호를 **정확 일치 첫 1회**로 갈라낸다(D-90 — 본문 안에서 강조 표시하고 큰 박스를 따로 두지
 * 않는다). 본문에 코드가 없으면(또는 코드가 비면) `null` → 화면은 기존 인증번호 박스로 폴백한다 —
 * **인증번호가 화면 어디에도 없는 상태 0**(AC-061 · G459).
 * ⛔ 정규식·부분 패턴으로 "숫자처럼 보이는 것"을 찾지 않는다 — 서버가 준 `otpCode` 문자열 그대로만 찾는다.
 */
export function splitBodyAtOtp(
  body: string,
  otpCode: string | undefined,
): { before: string; code: string; after: string } | null {
  if (!otpCode) return null;
  const at = body.indexOf(otpCode);
  if (at < 0) return null;
  return { before: body.slice(0, at), code: otpCode, after: body.slice(at + otpCode.length) };
}

/** 여러 발신처가 섞인 스레드의 헤더 라벨(UX-027 v1.33 (3)) — 이 낱말 외의 새 문구를 만들지 않는다. */
export const MIXED_THREAD_HEADER_LABEL = "메시지";

/**
 * 문자함 헤더 라벨 — 전부 같은 `senderLabel`이면 그 값, 아니면 `"메시지"`(이때 말풍선마다 발신처를 따로
 * 표기한다 — UX-027 v1.33 (3)). 빈 목록이면 `"메시지"`.
 */
export function threadHeaderLabel(sorted: readonly InCallSmsView[]): string {
  const first = sorted[0]?.senderLabel;
  if (first === undefined) return MIXED_THREAD_HEADER_LABEL;
  // S3(실기기 확인 2026-11-01) — 같은 번호면 문자마다 붙은 안내 이름이 달라도 한 방이다(실제 휴대폰) — 제목은 첫 문자의 발신 라벨로 고정한다.
  return sorted.every((item) => sameSenderNumber(item.senderLabel, first)) ? first : MIXED_THREAD_HEADER_LABEL;
}

/**
 * S3 — 발신 라벨의 번호 부분(`"02-0762-4180 (카드 명의보호 안내)"` → `"02-0762-4180"`). 괄호 안내 이름이 없으면 라벨 그대로.
 * 서버 라벨 꼴 = `${번호} (${안내 이름})`(`functions/src/scenarios/inCallSms.ts` senderLabel).
 */
export function senderNumberOf(senderLabel: string): string {
  const cut = senderLabel.indexOf(" (");
  return (cut >= 0 ? senderLabel.slice(0, cut) : senderLabel).trim();
}

/** S3 — 두 발신 라벨이 같은 번호인가(같은 방 · 같은 제목 · 말풍선 위 발신처 반복 0). */
export function sameSenderNumber(a: string, b: string): boolean {
  return senderNumberOf(a) === senderNumberOf(b);
}

// ── 2026-11-07 실기기 신고 "문자 발신처는 다른데 한 곳에서 오는 걸로 되어 있다" — 받은 문자 목록 · 번호별 대화방 ──────
//
// 실제 휴대폰 메시지 앱은 **보낸 번호마다 대화방 하나**다. 첫 화면 = 번호별 행(번호 · 마지막 문자 미리보기 · 시각 ·
// 안 읽음), 행을 누르면 그 번호의 문자만. 묶는 열쇠 = `senderNumberOf(senderLabel)`(S3와 같은 판정 — 같은 번호 · 다른
// 안내 이름 = 한 방). 서버가 라벨을 번호만으로 보내든(R1) 옛 꼴 `번호 (안내 이름)`로 보내든 같은 번호면 한 방이다.

/** 번호별 대화방 하나(목록 한 행 = 대화방 하나). */
export type SmsThreadSummary = {
  /** 묶는 열쇠 = 발신 번호(`senderNumberOf`). */
  number: string;
  /** 머리줄 · 목록 제목 = 이 방 **첫 문자**의 발신 라벨(서버 라벨 그대로 — 번호만이면 번호, 옛 꼴이면 종전 표기). */
  title: string;
  /** 이 방의 문자 — 도착 순(오래된 것부터). */
  messages: InCallSmsView[];
  /** 목록 미리보기 · 시각의 원천 = 가장 최근 문자. */
  latest: InCallSmsView;
  /** 아직 열어 보지 않은 문자 수(`openedAtMs` 부재 — `countUnread`와 같은 판정). */
  unreadCount: number;
};

/** 대화방 열쇠 — 발신 라벨의 번호 부분. */
export function threadKeyOf(senderLabel: string): string {
  return senderNumberOf(senderLabel);
}

/**
 * 받은 문자를 번호별 대화방으로 묶는다. 목록 순서 = **가장 최근 문자가 온 방이 위**(실제 메시지 앱). 같은 시각이면
 * 그 방 최신 문자의 smsId 역순으로 안정 정렬한다(입력 순서와 무관하게 같은 결과).
 */
export function groupSmsThreads(items: readonly InCallSmsView[]): SmsThreadSummary[] {
  const byNumber = new Map<string, InCallSmsView[]>();
  for (const sms of sortByArrival(items)) {
    const key = threadKeyOf(sms.senderLabel);
    const list = byNumber.get(key);
    if (list) list.push(sms);
    else byNumber.set(key, [sms]);
  }
  const threads: SmsThreadSummary[] = [];
  for (const [number, messages] of byNumber) {
    threads.push({
      number,
      title: messages[0].senderLabel,
      messages,
      latest: messages[messages.length - 1],
      unreadCount: countUnread(messages),
    });
  }
  return threads.sort(
    (a, b) => b.latest.arrivedAtMs - a.latest.arrivedAtMs || b.latest.smsId.localeCompare(a.latest.smsId),
  );
}

/** 목록 미리보기 — 본문 줄바꿈을 한 칸 띄움으로 펴고 앞뒤 공백을 지운다(잘라 내기는 화면의 줄 수 제한이 맡는다). */
export function threadPreviewText(sms: Pick<InCallSmsView, "body"> & Partial<Pick<InCallSmsView, "senderLabel">>): string {
  const text = sms.body.replace(/\s*\n+\s*/g, " ").trim();
  // 2026-12-13 사용자 결정 D9 — 목록 미리보기도 본문 맨 앞의 `[Web발신]`부터 보인다(실제 메시지 앱 — 통신사가 본문에 넣은 글자다).
  return sms.senderLabel !== undefined && isWebSentSender(sms.senderLabel) ? `${WEB_SENT_PREFIX} ${text}` : text;
}

/** D9 — 도착 배너 한 줄(본문 첫 줄 · 웹 발송이면 `[Web발신]`부터). */
export function smsBannerLine(sms: Pick<InCallSmsView, "body" | "senderLabel">): string {
  const first = sms.body.split("\n")[0] ?? "";
  return isWebSentSender(sms.senderLabel) ? `${WEB_SENT_PREFIX} ${first}` : first;
}

/**
 * 문자함을 열 때 처음 보일 대화방. 요청한 번호(배너 탭 = 그 문자를 보낸 번호)가 실제로 있으면 그 방, 아니면 `null`(= 목록).
 * 요청한 값이 옛 꼴 라벨 전체여도 번호 부분으로 맞춘다.
 */
export function initialThreadNumber(
  threads: readonly Pick<SmsThreadSummary, "number">[],
  requested: string | null | undefined,
): string | null {
  if (!requested) return null;
  const key = threadKeyOf(requested);
  return threads.some((thread) => thread.number === key) ? key : null;
}

// ── T190-5(UX-027 v1.33 (4) — 스레드 시각) ────────────────────────────────────────────────────────

/** iOS형 구분줄을 다시 넣는 간격(UX-027 v1.33 (4) — 앞 문자와 5분 이상 떨어질 때만). */
export const TIME_SEPARATOR_GAP_MS = 5 * 60 * 1000;

/**
 * 도착 시각 → `"오후 3:05"` 꼴(기기 현지 시각 · 신규 데이터 0 — `arrivedAtMs`만 쓴다). 서버 시각이 아직 반영되지
 * 않았으면(`arrivedAtMs` 0 이하) `null` — 화면은 시각을 그리지 않는다(지어내지 않는다).
 * @param tzOffsetMinutes 테스트용 고정 오프셋(`Date#getTimezoneOffset`과 같은 부호). 생략하면 기기 현지 시각.
 */
export function formatSmsClock(arrivedAtMs: number, tzOffsetMinutes?: number): string | null {
  if (!(arrivedAtMs > 0)) return null;
  const date = new Date(arrivedAtMs);
  const offset = tzOffsetMinutes ?? date.getTimezoneOffset();
  const local = new Date(arrivedAtMs - offset * 60 * 1000);
  const hours24 = local.getUTCHours();
  const minutes = local.getUTCMinutes();
  const period = hours24 < 12 ? "오전" : "오후";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${period} ${hours12}:${minutes.toString().padStart(2, "0")}`;
}

/**
 * 2026-12-13 3차 — 삼성형 문자 대화방의 날짜 머리("2026년 12월 14일 월요일"). 실제 메시지 앱은 그날 첫 문자 위에 날짜를 한 줄 둔다.
 * 시각을 모르면 null(그리지 않는다). 표시 전용.
 */
export function formatSmsDateHeader(arrivedAtMs: number, tzOffsetMinutes?: number): string | null {
  if (!(arrivedAtMs > 0)) return null;
  const offset = tzOffsetMinutes ?? new Date(arrivedAtMs).getTimezoneOffset();
  const local = new Date(arrivedAtMs - offset * 60 * 1000);
  const day = "일월화수목금토"[local.getUTCDay()];
  return `${local.getUTCFullYear()}년 ${local.getUTCMonth() + 1}월 ${local.getUTCDate()}일 ${day}요일`;
}

/** iOS형 구분줄 판정 — 첫 문자이거나 앞 문자와 5분 이상 떨어졌을 때(시각을 모르면 그리지 않는다). */
export function needsTimeSeparator(previousArrivedAtMs: number | null, arrivedAtMs: number): boolean {
  if (!(arrivedAtMs > 0)) return false;
  if (previousArrivedAtMs === null || !(previousArrivedAtMs > 0)) return true;
  return arrivedAtMs - previousArrivedAtMs >= TIME_SEPARATOR_GAP_MS;
}
