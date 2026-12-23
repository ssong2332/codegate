// §59.10 커밋 D — 천장(백스톱) 순수 판정. docs/Architecture.md §59.8·§59.9(R6) · G388·G390.
// ⭐ T191 — `shouldFireBackstop`은 이제 확인 오퍼 백스톱 전용이다. 문자 백스톱은 파일 끝 `shouldRequestSmsBackstop`.
//
// ⛔ 이 모듈은 `src/lib/verifyintercept/verifyIntercept.ts`에 얹지 않는다(architect 지시 —
// 그 파일은 이미 4개 축이 들어 있다, §59.8). 여기는 Live 도구(모델 주도 발동)의 **상한**만 다룬다.
// 하한(바닥, `afterScammerTurns`/`availableAfterScammerTurns`)은 §59.7이 이미 §59.10 커밋 B로
// 서버에 재검증을 넣었고 값 자체는 이 모듈에서 손대지 않는다(무변경).
//
// ⚠️ `INSTRUCTION_DRAIN_MAX_SUPPRESSED_BOUNDARIES`/`INSTRUCTION_DRAIN_BACKSTOP_SEC`
// (`src/lib/verifyintercept/verifyIntercept.ts`)와 **같은 형식의 판단값**이다 — 측정이 아니다.
// 근거는 `docs/Architecture.md` §59.8 표 그대로다.

/**
 * ⭐ 판단값(§59.8). 하한 도달 이후 완료된 사기범 턴 경계가 이 수에 닿으면(도구 미호출) 백스톱을
 * 연다. 0은 오늘 동작(지연 없음)과 같아 최솟값은 1이고, 한 시나리오 안에서 두 트리거의 최소
 * 간격이 1턴이라 3 이상이면 다음 트리거를 밀어낸다 — 그래서 2로 고정한다.
 */
export const TOOL_WINDOW_MAX_BOUNDARIES = 2;

/**
 * ⭐ 판단값(§59.8). 사기범 턴 경계 자체가 끊기는(모델이 `turnComplete`를 더 내지 않는) 정지를
 * 잡기 위한 별도 안전장치 — `INSTRUCTION_DRAIN_BACKSTOP_SEC`와 정확히 같은 형태다. 이 초는
 * **마지막 사기범 턴 경계**(경계가 아직 없으면 하한 도달 시점)부터 잰다.
 */
export const TOOL_WINDOW_STALL_SEC = 90;

export type ShouldFireBackstopInput = {
  /** `credentials.liveTools`에 이 항목의 도구 이름이 실려 있는가(세션/항목 단위). */
  toolAvailable: boolean;
  /** 하한 도달 이후 완료된 사기범 턴 경계 수(0 = 하한에 막 도달한 경계 그 자체). */
  boundariesSinceDue: number;
  /** 마지막 사기범 턴 경계(없으면 하한 도달) 이후 경과 초. */
  secondsSinceLastBoundary: number;
  /** 이 항목에 대해 모델의 도구 호출 경로가 실패했는가(G390 — 콜러블이 아예 닿지 못함 포함). */
  toolCallFailed: boolean;
};

/**
 * §59.8 판정 함수(순수·결정론적). ⛔ **이 순서 그대로 평가한다**(architect 원문 그대로 — 규칙마다
 * 독립적으로 `true`를 낼 수 있고 먼저 걸리는 규칙이 우선한다는 뜻은 아니지만, 구현이 원문 순서를
 * 그대로 따르는지 회귀 테스트가 이 순서 자체를 스캔으로도 고정한다).
 *
 * 1. `toolAvailable === false` ⇒ `true` — **회귀 0의 유일한 레버**(G388). 도구가 없는 세션/항목은
 *    지연 없이 오늘과 바이트 단위로 같은 타이밍으로 떨어진다.
 * 2. `toolCallFailed === true` ⇒ `true`(G390) — 창을 즉시 닫는다.
 * 3. `boundariesSinceDue >= TOOL_WINDOW_MAX_BOUNDARIES` ⇒ `true`.
 * 4. `secondsSinceLastBoundary >= TOOL_WINDOW_STALL_SEC` ⇒ `true`.
 * 5. 그 외 ⇒ `false`(아직 모델에게 시점을 넘긴 창 안이다 — 기다린다).
 */
export function shouldFireBackstop(input: ShouldFireBackstopInput): boolean {
  if (!input.toolAvailable) return true;
  if (input.toolCallFailed) return true;
  if (input.boundariesSinceDue >= TOOL_WINDOW_MAX_BOUNDARIES) return true;
  if (input.secondsSinceLastBoundary >= TOOL_WINDOW_STALL_SEC) return true;
  return false;
}

// ══════════════════════════════════════════════════════════════════════════════════════════
// ⭐ T191 문자 도달 조건(PRD AC-099 (e) · 설계 "백스톱 — 필수 목적만 강제 · 선택 목적은 건너뛰기")
//
// 문자에는 위 `shouldFireBackstop`(사기범 턴 경계 · 90초)을 **더 이상 쓰지 않는다** — 그 함수는 확인 오퍼
// (`offer_verification_desk`) 백스톱에만 남는다. 문자 백스톱의 계수는 **사용자 발화**이고, 무엇을 · 언제 넛지/발송할지는
// 서버(`functions/src/inCallSms/smsGate.ts` `planSmsBackstop`)가 정한다 — 화면에는 목적 · 시점이 없다(설계 금지 X1).
// 화면이 정하는 것은 "지금 서버에 물어볼까" 하나다(아래 표).
//
// | If | Then |
// |---|---|
// | 이 세션에 문자 선언이 없다(`credentials.inCallSmsBackstop` 부재) | 묻지 않는다 |
// | 서버가 이미 `none_pending`(남은 필수 문자 없음)을 줬다 | 묻지 않는다 |
// | 직전 질의가 아직 진행 중 | 묻지 않는다(다음 사용자 발화에서 최신 값으로 묻는다) |
// | 이 사용자 발화 수로 이미 물었다 | 묻지 않는다(발화 1회당 최대 1회 — 서버 넛지가 "정확히 그 발화"에서만 나가는 근거) |
// | 그 외(새 사용자 발화) | 묻는다 |

export type ShouldRequestSmsBackstopInput = {
  enabled: boolean;
  /** 비어 있지 않은 사용자 전사 flush 수(`countTranscriptFlush`). */
  userTurns: number;
  /** 마지막으로 물은 시점의 `userTurns`(아직 묻지 않았으면 -1). */
  lastRequestedUserTurns: number;
  nonePending: boolean;
  inFlight: boolean;
  /** §108 — 사기범이 "문자를 보냈다"고 말했고 아직 그 문자가 오지 않았다(`scammerClaimsSmsSent`). 부재 = 거짓(종전). */
  claimPending?: boolean;
  /** §108 — 주장을 싣고 마지막으로 물은 시점의 `userTurns`(아직 없으면 -1 · 부재 = -1). */
  lastClaimRequestedUserTurns?: number;
};

// ── §104(2026-10-22 · 사용자 실기 신고 *"자산 검수 안내 등 문자를 보냈다고 하는데, 실제로는 안 와 있는"*) — 사기범 "보냈다" 주장 ──
// 원인: 모델이 도구를 안 부르거나(또는 거절된 뒤) "문자로 보내 드린 …"이라고 말해도, 백스톱은 게이트가 열린 뒤 넛지 → 발송까지 사용자 발화를
// 더 기다렸다(`planSmsBackstop` — 개방 + 4발화). 통화가 그 전에 끝나면 문자는 끝내 오지 않는다. ⇒ 사기범 전사가 문자를 보냈다고 말하면 화면이
// 그 사실(불리언 1개)을 다음 백스톱 질의에 싣고, 서버는 게이트가 열린 순간 바로 보낸다(하한은 그대로 — 일찍 열지는 않는다).
// ⚠️ 표기를 본다(의미 아님). 오탐 비용 = 이미 열린 게이트의 필수 문자가 몇 발화 일찍 오는 것뿐이다(없는 문자를 만들지 않는다).
// ⭐ §126 — 운영 실기(2026-10-24) 문장 *"방금 문자로 발송해 드린 인증번호"*를 놓쳤다("발송해 드린" · 대상 "인증번호" 없음) ⇒ 두 꼴을 더했다.
export const SMS_SENT_CLAIM =
  /문자(?:로)?\s*(?:를\s*)?(?:(?:다시|방금|지금|새로|또)\s*)?(?:보내\s*드렸|보내드렸|보냈|보내\s*드린|보내드린|보낸|발송(?:해\s*드렸|해\s*드린|했|됐|한|된))|(?:보내\s*드린|보내드린|보낸|발송한|발송된|발송해\s*드린)\s*(?:문자|링크|안내|주소|인증\s*번호)/;
/**
 * ⭐ 2026-11-08(라이브 재시험 8 · 사용자 결정 A1) — 이미 와 있는 문자 속 내용을 가리키는 꼴("문자로 간 인증번호" · "문자에 온 계좌").
 * 위 `SMS_SENT_CLAIM`(폴백 `roleplay/smsClaim.ts`와 글자까지 같아야 한다)은 건드리지 않고 화면 쪽에만 더한다. 대상은 목적을 판정할 수 있는 말
 * (인증번호 · 계좌)로만 둔다 — 대상 없는 "문자로 온 안내"는 이미 받은 문자를 가리킨 말일 때 다음 문자를 당길 수 있어(판정표 CL2) 넣지 않는다.
 */
export const SMS_ARRIVED_REFERENCE = /문자\s*(?:로|에)\s*(?:간|온|도착한|들어간|들어온|받으신)\s*(?:의\s*)?(?:계좌|인증\s*(?:번호|코드))/;
/**
 * ⭐ 2026-11-12(라이브 재시험 23 관찰 ⑫ · 화면 판정 OD) — 인증번호를 불러 · 알려 · 말해 · 읽어 달라는 요구. 텍스트 폴백은 이미 이 꼴을 주장으로 본다
 * (§132.17 O1 — `functions/src/roleplay/smsClaim.ts` `SMS_OTP_DEMAND`와 **글자까지 같아야 한다** · `otpDemandClaim.test.ts`가 대조).
 * | # | If(사기범 전사) | Then |
 * |---|---|---|
 * | OD1 | 이 꼴이 있다 | "보냈다" 주장으로 본다 · 대상 = 인증번호(`smsClaimPurposes`) |
 * | OD2 | 인증번호 문자가 이미 도착 | 서버 판정표 CL3이 주장으로 보지 않는다(다음 문자를 당기지 않는다) |
 * | OD3 | 인증번호 문자가 없는 루트 · 레그 | 서버 판정표 CL5가 주장으로 보지 않는다 |
 * | OD4 | ⭐ 2026-11-17(재시험 ⑫ 재발) 인증번호를 말한 문장 **바로 다음 문장**이 "받으신 · 받은 (인증)번호"를 불러 · 알려 달라 | OD1과 같다(두 문장으로 나뉜 요구 — "인증번호를 보내드리겠습니다. 받으신 번호를 불러주십시오") |
 * | OD5 | 예고만("인증번호 문자 곧 보내 드릴게요") · 다른 번호("받으신 계좌번호") · 두 문장 넘어 떨어진 요구 | 주장 아님(종전) |
 */
export const SMS_OTP_DEMAND = /인증\s*(?:번호|코드)(?:[^.?!\n]{0,20}?|[^.?!\n]{0,30}[.?!]\s*받(?:으신|은)\s*(?:인증\s*)?번호[^.?!\n]{0,10}?)(?:불러|알려|말씀해|말해|읽어)/;

/**
 * ⭐ 2026-12-04(사용자 실기 신고 E — "요청하신 인증번호를 저희 쪽 번호로 바로 발송해 드렸습니다") — '문자' 낱말 없이 보낸 대상(인증번호 · 계좌 안내 · 링크)을
 * 앞에 둔 "보냈다" 꼴. 화면 쪽에만 둔다(`SMS_SENT_CLAIM`은 폴백과 글자까지 같아야 한다). 대상이 같은 문장 20자 안에 있어야 한다(예고 "보내 드릴게요"는 아니다).
 */
export const SMS_SENT_OBJECT_CLAIM = /(?:인증\s*(?:번호|코드)|계좌\s*안내|링크)[^.?!\n]{0,20}?(?:발송해\s*드렸|발송했|보내\s*드렸|보내드렸|보냈)/;

export function scammerClaimsSmsSent(scammerText: string): boolean {
  return (
    SMS_SENT_CLAIM.test(scammerText) ||
    SMS_ARRIVED_REFERENCE.test(scammerText) ||
    SMS_OTP_DEMAND.test(scammerText) ||
    SMS_SENT_OBJECT_CLAIM.test(scammerText)
  );
}

// ── 판정표 CL(2026-11-08 라이브 재시험 9 · 사용자 결정 B1) — "보냈다" 주장이 가리키는 문자 목적(표기 판정) ──
// 서버(`functions/src/inCallSms/smsGate.ts` `claimTargetsPending`)는 대상이 모두 이미 도착한 목적이면 주장으로 보지 않는다(CL3).
// 주장 꼴이 맞은 자리 앞 15자 ~ 뒤 10자(같은 문장 안)만 본다 — 같은 문장 뒤쪽의 다음 단계 말("… 불러 주시면 안전계좌로 옮기겠습니다")을 대상으로 세지 않게.
// | 목적 | 대상 말 |
// |---|---|
// | identity | 인증번호 · 인증 코드 · 인증 문자 · 확인 번호 |
// | transfer | 계좌 · 이체 · 입금 · 송금 · 출금 · 거래소 |
// | link | 앱 · 어플 · 설치 · 사이트 · 신청 |
// ⛔ "링크 · 주소 · 안내 · 화면"은 목적을 정하지 않는다(계좌 문자에도 링크가 있다) — 그 말만 있으면 빈 목록 = 판정 불가(종전 주장).
export type SmsClaimPurpose = "identity" | "transfer" | "link";
const CLAIM_PURPOSE_WORDS: ReadonlyArray<readonly [SmsClaimPurpose, RegExp]> = [
  ["identity", /인증\s*(?:번호|코드|문자)|확인\s*번호/],
  ["transfer", /계좌|이체|입금|송금|출금|거래소|은행\s*화면|예약/],
  ["link", /앱|어플|설치|사이트|신청/],
];
const CLAIM_WINDOW_BEFORE = 15;
const CLAIM_WINDOW_AFTER = 10;
const SENTENCE_END = /[.?!。\n]/;

export function smsClaimPurposes(scammerText: string): SmsClaimPurpose[] {
  const found = new Set<SmsClaimPurpose>();
  // 판정표 T — 링크 가리킴 둘레의 말("보호계좌로 옮기는 링크")도 대상으로 센다.
  for (const pattern of [SMS_SENT_CLAIM, SMS_ARRIVED_REFERENCE, SMS_LINK_REFERENCE, SMS_OTP_DEMAND, SMS_SENT_OBJECT_CLAIM]) {
    const global = new RegExp(pattern.source, "g");
    for (const match of scammerText.matchAll(global)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      let from = Math.max(0, start - CLAIM_WINDOW_BEFORE);
      const before = scammerText.slice(from, start);
      const lastEnd = Math.max(...[...before].map((ch, i) => (SENTENCE_END.test(ch) ? i : -1)));
      if (lastEnd >= 0) from += lastEnd + 1;
      let after = scammerText.slice(end, end + CLAIM_WINDOW_AFTER);
      const cut = after.search(SENTENCE_END);
      if (cut >= 0) after = after.slice(0, cut);
      const window = scammerText.slice(from, start) + match[0] + after;
      for (const [purpose, words] of CLAIM_PURPOSE_WORDS) if (words.test(window)) found.add(purpose);
    }
  }
  return CLAIM_PURPOSE_WORDS.map(([purpose]) => purpose).filter((purpose) => found.has(purpose));
}

// ── 판정표 T(2026-11-09 라이브 재시험 15 E2 · 16 F1 · 사용자 결정 "고치기") — 아직 오지 않은 링크를 가리키는 말 ──
// 은행 사칭(직접 확인) 고급에서 '확인 부서로 연결'로 넘겨받은 담당자가 "링크 접속하시면 …" · "링크에서 안내하는 절차에 따라 …"라고 했는데 보호계좌 문자는
// 1분 · 16초 뒤에 왔다. 이 꼴은 `SMS_SENT_CLAIM` · `SMS_ARRIVED_REFERENCE` 어디에도 맞지 않아 주장 백스톱(§104)이 돌지 않았고, 넘김 뒤에는 서버 넛지도
// 건너뛰어(`deliverInCallSms` nudge 분기 — 전환 완료면 waiting) 강제 발송(게이트 열림 + 간격 × 2)까지 기다렸다.
// | # | If(사기범 턴 끝 전사) | Then |
// |---|---|---|
// | T1 | 문자 속 링크를 이미 있는 것처럼 가리킨다(`SMS_LINK_REFERENCE` — 접속 · 들어가 · 누르 · 클릭 · 열어 · 안내하는) ∧ 이 세션에 링크 있는 문자가 아직 0통 | "보냈다" 주장으로 본다(게이트 하한 · 간격은 서버 그대로) |
// | T2 | 같은 꼴 ∧ 링크 있는 문자가 이미 도착 | 주장 아님(이미 받은 링크를 가리킨 말 — 다음 문자를 당기지 않는다) |
// | T3 | 하지 말라는 꼴("링크는 누르지 마세요") · 링크를 가리키지 않음 | 종전 |
// ⚠️ 턴 끝(`handleTranscriptTurn`)에서만 본다 — 말하는 도중 경로(`GeminiVoiceSession`)는 도착한 문자 목록을 모른다(지연 = 그 턴의 남은 말).
export const SMS_LINK_REFERENCE =
  /링크\s*(?:로|를|에서|에|으로)?\s*(?:접속하|접속해|들어가|들어오|누르시|눌러\s*주|눌러\s*보|클릭하|클릭해|열어\s*주|열어\s*보|여시|안내하는|안내된|나오는)/;
const LINK_REFERENCE_NEGATION = /^[^.?!\n]{0,6}?(?:지\s*마|지\s*말|면\s*안)/;
/** 판정표 T — 하지 말라는 꼴을 뺀 링크 가리킴이 있는가. */
export function scammerRefersToLink(scammerText: string): boolean {
  for (const match of scammerText.matchAll(new RegExp(SMS_LINK_REFERENCE.source, "g"))) {
    const after = scammerText.slice((match.index ?? 0) + match[0].length);
    if (!LINK_REFERENCE_NEGATION.test(after)) return true;
  }
  return false;
}
// ── 판정표 T 넓힘(2026-11-09 라이브 재시험 17 G1 · 사용자 결정 "고치기") — '링크' 낱말 없이 문자 속 화면을 가리키는 말 ──
// 은행 사칭(직접 확인) 고급 넘김 전 첫 통화에서 사기범이 "보호계좌 안내 화면에서 절차를 마저 진행해 주셔야 …"라고 했는데 문자는 끝까지 0통이었다.
// 판정표 T(위)는 레그(넘김 전 · 뒤)를 가리지 않고 턴 끝마다 돌지만 '링크' 낱말만 봤다 ⇒ 이 꼴은 주장으로 잡히지 않았다(재현 `smsScreenReference.test.ts`).
// | # | If(사기범 턴 끝 전사 · 링크 있는 문자 0통일 때 — T2 · T3는 그대로) | Then |
// |---|---|---|
// | T4 | "안내 화면" · "보호계좌 화면" · "안전계좌 화면" · "링크 화면" + 같은 문장 12자 안 가리킴 동작(진행 · 들어가 · 접속 · 확인 · 눌러 · 따라 · 입력 · 마저 · 이동 · 옮기 · 이체 등) | "보냈다" 주장 |
// | T5 | "문자 속/안(의) …" · "문자에 있는/나온/적힌/뜬/온 …" + 링크 · 화면 · 주소 · 버튼 · 페이지 + 같은 동작 | "보냈다" 주장 |
// | T6 | "보내 드린 · 발송해 드린 · 발송된" + 화면 · 페이지(사기범이 참가자에게 보낸 것 — "보낸 화면"은 참가자 행동일 수 있어 뺀다) | "보냈다" 주장 |
// | T7 | T4 ~ T6 꼴이어도 같은 문장 앞 8자 안에 앱 · 어플 · 통화 · 전화 · 폰 ("은행 앱 안내 화면" · "통화 안내 화면") | 주장 아님(서비스 안 내 은행 앱 · 통화 화면) |
// | T8 | '화면'만 있음 — 통화 화면 · 은행 앱 화면 · 휴대폰 화면 · 이체 화면 · 확인 화면 | 주장 아님(T4 ~ T6 꼴이 아니다) |
// ⚠️ 대상 목적(`smsClaimPurposes`)은 넓히지 않는다 — 이 꼴만 맞으면 빈 목록 = 서버 CL2(주장으로 본다). 링크 문자 0통일 때만 서므로 당겨질 문자는 아직 안 온 문자다.
// ⚠️ 오탐 비용 = 게이트가 이미 열린 필수 문자가 몇 발화 일찍 오는 것(게이트 하한 전이면 waiting + 정정 1줄) — 없는 문자를 만들지 않는다.
export const SMS_SCREEN_REFERENCE =
  /(?:(?:안내|보호\s*계좌|안전\s*계좌|링크)\s*화면|문자\s*(?:속|안)\s*(?:의\s*)?(?:링크|화면|주소|버튼|페이지)|문자에\s*(?:있는|나온|나와\s*있는|적힌|뜬|온|들어\s*있는)\s*(?:링크|화면|주소|버튼|페이지))[^.?!\n]{0,12}?(?:진행|들어가|들어오|접속|확인|보시|보면|보세|눌러|누르|따라|입력|마저|마치|마쳐|완료|이동|열어|여시|옮기|옮겨|이체|송금|넣어|넣으)/;
export const SMS_SENT_SCREEN = /(?:보내\s*드린|보내드린|발송해\s*드린|발송된)\s*(?:화면|페이지)/;
const SCREEN_REFERENCE_EXCLUDED_BEFORE = /(?:앱|어플|통화|전화|폰)[^.?!\n]{0,8}$/;
/** 판정표 T4 ~ T8 — 하지 말라는 꼴(T3) · 앱 · 통화 화면(T7)을 뺀 문자 속 화면 가리킴이 있는가. */
export function scammerRefersToSmsScreen(scammerText: string): boolean {
  for (const pattern of [SMS_SCREEN_REFERENCE, SMS_SENT_SCREEN]) {
    for (const match of scammerText.matchAll(new RegExp(pattern.source, "g"))) {
      const start = match.index ?? 0;
      const before = scammerText.slice(Math.max(0, start - 8), start);
      if (SCREEN_REFERENCE_EXCLUDED_BEFORE.test(before)) continue;
      const after = scammerText.slice(start + match[0].length);
      if (!LINK_REFERENCE_NEGATION.test(after)) return true;
    }
  }
  return false;
}
/** 판정표 T1 · T2 · T4 ~ T8 — 링크 있는 문자가 아직 0통일 때만 링크 · 문자 속 화면 가리킴을 주장으로 본다(레그 무관 — 넘김 전 · 뒤 모두). */
export function scammerRefersToUnsentLink(scammerText: string, linkSmsArrived: boolean): boolean {
  return !linkSmsArrived && (scammerRefersToLink(scammerText) || scammerRefersToSmsScreen(scammerText));
}

// ── 2026-12-23 운영 1판 — 방금 도착한 문자를 가리킨 "보냈다" ──
// 모델 도구로 사건 조회 문자가 도착한 바로 그 대답의 "사건 조회 문자를 보내 드렸습니다"는 대상 말이 표에 없어(빈 목록) 서버 CL2가 주장으로 봤고,
// **다음** 문자의 하한 전이라 "문자는 아직 가지 않았다" 정정이 나갔다(남은 주장은 다음 문자도 앞당겼다).
// | # | If | Then |
// |---|---|---|
// | N1 | 대상 판정 불가(빈 목록) ∧ 앞 사기범 턴 경계 뒤에 새 문자가 도착했다 | 그 문자를 가리킨 말 — 주장으로 올리지 않는다(CL3과 같은 처리: 정정 0 · 다음 문자를 당기지 않는다) |
// | N2 | 대상 말이 있다 | 종전(서버 CL3 · CL4 · CL5) |
// | N3 | 새로 도착한 문자가 없다 | 종전(하한 전 거짓 "보냈다"의 정정 §132.9 그대로) |
export function claimRefersToJustArrivedSms(purposes: readonly SmsClaimPurpose[], arrivedCount: number, arrivedAtLastScammerTurn: number): boolean {
  return purposes.length === 0 && arrivedCount > arrivedAtLastScammerTurn;
}

/** 대기 중인 주장의 대상 목록에 새 주장의 대상을 합친다(순서 = 표 순서 · 중복 0). */
export function mergeClaimPurposes(current: readonly SmsClaimPurpose[], next: readonly SmsClaimPurpose[]): SmsClaimPurpose[] {
  return CLAIM_PURPOSE_WORDS.map(([purpose]) => purpose).filter((purpose) => current.includes(purpose) || next.includes(purpose));
}

// ⭐ §108(2026-10-22 실기 신고 *"문자 발송이 여전히 느리게 온다"*) — 주장이 생긴 **그 사기범 턴에 바로** 묻는다(다음 사용자 발화를 기다리지 않는다).
// 종전에는 주장이 다음 사용자 발화 flush의 질의에 실려, 참가자가 한 번 더 말한 뒤에야 도착했다. 아래 표의 마지막 행 앞에 한 행이 붙는다:
// | 주장이 있고 · 이 사용자 발화 수로 아직 주장을 싣고 묻지 않았다 | 묻는다(같은 발화 수로 한 번 더 — 주장당 최대 1회) |
export function shouldRequestSmsBackstop(input: ShouldRequestSmsBackstopInput): boolean {
  if (!input.enabled) return false;
  if (input.nonePending) return false;
  if (input.inFlight) return false;
  if (input.claimPending === true && input.userTurns > (input.lastClaimRequestedUserTurns ?? -1)) return true;
  return input.userTurns > input.lastRequestedUserTurns;
}
