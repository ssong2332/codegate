// ⭐ 2026-12-04(사용자 실기 신고 C — 6자리 인증번호에 5자리만 불렀는데 사기범이 "확인됐습니다"로 넘어감 · 사용자 결정) —
// 실시간(Live) 경로의 인증번호 대조를 결정론으로. 종전엔 문자 도착 때 정답을 실은 1줄(`buildOtpLiveCompareLine`)로 모델이 직접 비교했다.
// 이제는 화면이 받은 문자 번호(`otpCode`)와 참가자 발화의 숫자를 직접 비교해 결과 1줄을 맥락 주입한다(전달 방식 `otpCompare`).
// 숫자 뽑기 · 후보 규칙은 서버 `functions/src/shared/spokenDigits.ts`, 물음 판정은 `roleplay/otpCheck.ts`의 사본이다(드리프트 시험 `otpVerdict.test.ts`).
//
// 판정표 OV(위에서부터 먼저 맞는 행):
// | # | If | Then |
// |---|---|---|
// | OV0 | 이 번호는 이미 일치로 확인됐다(`matchedCode`) | 없음 — 뒤의 생년월일 · 계좌 숫자를 인증번호로 대조하지 않는다 |
// | OV1 | 대조할 인증번호 문자가 없다(안 옴 · 그 뒤 다른 문자가 왔다 — 화면 `readOtpCompareCode`) | 없음 |
// | OV2 | 직전 사기범 발화가 인증번호를 묻지 않았다(`ASKED_FOR_OTP`) | 없음 |
// | OV3 | 이번 발화에 생년월일 단서 | 없음 |
// | OV4 | 불러 준 숫자열(4자리 이상) 없음 | 없음 |
// | OV5 | 후보(`otpCandidatesForLength` — 같은 자릿수 · 끝 "이" 한 자리 더) 중 정답과 같은 것 | `match` |
// | OV6 | 조각 도중(`final` 아님)이고 발화가 숫자로 끝남 — 다음 조각에서 숫자가 더 올 수 있다 | 없음(마지막 조각 뒤 `OTP_FINAL_QUIET_MS` 최종 판정에서 다시 본다) |
// | OV7 | 그 밖 — 자릿수가 모자람 · 넘침 · 다름 | `mismatch` |

const CODE_DIGITS_WITH_ENDING =
  /(?<!\d)\d(?:[\s-]?\d){3,}(?=\s*(?:$|[.!?~,…]|이요|요|입니다|이에요|예요|이고|이구|번이요|번입니다|맞|이죠|이지요|인데요|이거든|이라고|라고))/;
const HANGUL_DIGIT = "[공영일이삼사오육륙칠팔구]";
const HANGUL_COMMON_DIGIT = "[일이삼사오]";
const HANGUL_RARE_DIGIT = "[공영육륙칠팔구]";
const HANGUL_CODE_END = "(?=$|[\\s.!?~,…]|요|입니다|에요|예요|고요|구요|번|맞)";
const CODE_HANGUL_DIGITS = new RegExp(
  [
    `(?<![가-힣])(?=${HANGUL_COMMON_DIGIT}*${HANGUL_RARE_DIGIT})${HANGUL_DIGIT}{4,}${HANGUL_CODE_END}`,
    `(?<![가-힣])(?=(?:${HANGUL_COMMON_DIGIT}\\s)*${HANGUL_RARE_DIGIT})${HANGUL_DIGIT}(?:\\s${HANGUL_DIGIT}){3,}${HANGUL_CODE_END}`,
    `(?<![가-힣])(?=(?:${HANGUL_COMMON_DIGIT}|\\s)*${HANGUL_RARE_DIGIT})${HANGUL_DIGIT}{3,}(?:\\s${HANGUL_DIGIT}{3,})+${HANGUL_CODE_END}`,
  ].join("|"),
);
const HANGUL_TO_DIGIT: Record<string, string> = {
  공: "0", 영: "0", 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 륙: "6", 칠: "7", 팔: "8", 구: "9",
};

/** 서버 판정표 Z 사본 — 아라비아 숫자 옆에 홀로 선 0 읽기('공' · '영' · '빵')만 0으로. */
const ZERO_BESIDE_DIGIT = /(?<![가-힣])[공영빵](?=$|[^가-힣]|이요|요|입니다|이에요|예요)(?:(?<=\d[\s-]?.)|(?=[\s-]?\d))/g;

/** 서버 `extractSpokenCodes` 사본. */
export function extractSpokenCodes(rawText: string): string[] {
  const text = rawText.replace(ZERO_BESIDE_DIGIT, "0");
  const codes: string[] = [];
  const add = (raw: string): void => {
    const digits = [...raw].map((ch) => (/\d/.test(ch) ? ch : (HANGUL_TO_DIGIT[ch] ?? ""))).join("");
    if (digits.length >= 4 && !codes.includes(digits)) codes.push(digits);
  };
  for (const pattern of [CODE_DIGITS_WITH_ENDING, CODE_HANGUL_DIGITS]) {
    for (const m of text.matchAll(new RegExp(pattern.source, "g"))) {
      add(m[0]);
      const after = text.slice((m.index ?? 0) + m[0].length);
      if (m[0].endsWith("이") && /^요/.test(after)) add(m[0].slice(0, -1));
    }
  }
  return codes;
}

/**
 * 번호를 물은 뒤의 숫자열은 말끝이 무엇이든("114540이네요") · 띄어 불러도("1, 1, 4. 5. 4. 0 맞지요") 부른 번호로 본다(2026-12-26 실통화 — 맞는 번호를 세 번 못 읽었다).
 * 뒤에 금액 · 날짜 단위가 오면 아니다.
 */
function spokenCodes(text: string): string[] {
  const loose = [...text.matchAll(/\d(?:[\s,.\-]*\d){3,}/g)]
    .filter((m) => !/^\s*[만천백억원년월일시분]/.test(text.slice(m.index + m[0].length)))
    .map((m) => m[0].replace(/\D/g, ""));
  return [...new Set([...extractSpokenCodes(text), ...loose])];
}

/** 서버 `otpCandidatesForLength` 사본(C1 같은 자릿수 · C2 한 자리 더 + 끝 "2"). */
export function otpCandidatesForLength(codes: readonly string[], length: number): string[] {
  const out: string[] = [];
  for (const code of codes) {
    const candidate = code.length === length ? code : code.length === length + 1 && code.endsWith("2") ? code.slice(0, -1) : undefined;
    if (candidate !== undefined && !out.includes(candidate)) out.push(candidate);
  }
  return out;
}

/** 서버 `otpCheck.ts` 사본. */
export const ASKED_FOR_OTP =
  /인증\s*(?:번호|코드)|번호가[^.?!]{0,24}(?:안\s*맞|맞지\s*않|일치하지\s*않|틀)|문자[^.?!]{0,20}다시[^.?!]{0,20}불러/;
/** 서버 `otpCheck.ts` 사본 — 다른 숫자를 물은 말. 그 뒤에 부른 숫자는 인증번호 답이 아니다. */
export const ASKED_OTHER_NUMBER =
  /생년월일|생일|주민|뒷자리|연락처|(?:계좌|비밀|전화|휴대폰|핸드폰|카드)\s*번호|얼마|잔액|예금|금액|소득|한도/;
const REASKED_OTP = /번호가[^.?!]{0,24}(?:안\s*맞|맞지\s*않|일치하지\s*않|틀)/;
const BIRTHDATE_CUE = /생년월일|생일|년생|\d{2,4}\s*년\s*\d{1,2}\s*월/;
/** OV6 — 발화가 숫자(아라비아 · 한글 숫자 음절)로 끝나면 아직 부르는 중일 수 있다. */
const ENDS_IN_DIGIT = /[\d공영일이삼사오육륙칠팔구][\s-]*$/;

export type OtpVerdict = { result: "match" | "mismatch"; repeat: boolean };

/**
 * 마지막 입력 인식 조각 뒤 이만큼 새 조각이 없으면 최종 판정(OV6 없이). 음성 인식 전사는 "7851362"처럼 어미 없이 숫자로 끝나는 일이 많다
 * (`asr-digits-drop-2026-11-08.md` 4절). 서버는 말 끝 1000ms 침묵 뒤 턴을 닫으므로 그보다 짧게 둔다. **판단값**.
 */
export const OTP_FINAL_QUIET_MS = 500;

export function otpVerdict(input: {
  otpCode: string | undefined;
  lastScammerText: string | undefined;
  userText: string;
  /** 마지막 조각 뒤 최종 판정 — OV6을 건너뛴다. */
  final?: boolean;
  /** 이 통화에서 이미 일치로 확인된 번호(OV0). */
  matchedCode?: string;
}): OtpVerdict | null {
  const { otpCode, lastScammerText, userText } = input;
  if (otpCode && input.matchedCode === otpCode) return null; // OV0
  if (!otpCode) return null; // OV1
  if (!lastScammerText || !ASKED_FOR_OTP.test(lastScammerText)) return null; // OV2
  if (BIRTHDATE_CUE.test(userText)) return null; // OV3
  const codes = spokenCodes(userText);
  if (codes.length === 0) return null; // OV4
  const repeat = REASKED_OTP.test(lastScammerText);
  if (otpCandidatesForLength(codes, otpCode.length).includes(otpCode)) return { result: "match", repeat }; // OV5
  if (!input.final && ENDS_IN_DIGIT.test(userText.trim())) return null; // OV6
  return { result: "mismatch", repeat }; // OV7
}

/** 서버 `buildOtpCompareInstruction` 문면 사본(같은 글자 — 드리프트 시험). "서버 확인 결과" = 판정 주체를 밝힌 문면(§80 실측 3/3). */
export const OTP_MATCH_TEXT =
  "(서버 확인 결과 — 상대가 방금 불러 준 번호는 문자 속 인증번호와 일치한다. 확인됐다고 짧게 말하고 시나리오의 다음 단계로 이어 간다. 번호를 되읽지 않는다.)";
export const OTP_MISMATCH_TEXT =
  '(⚠️ 서버 확인 결과 — 상대가 방금 불러 준 번호는 문자 속 인증번호와 다르다. 이번 답변에서 "확인했습니다"·"확인됐습니다"라고 말하지 마라. 첫 문장에서 인증번호가 맞지 않는다고 말하고, 번호를 말하거나 힌트를 주지 말고 문자를 다시 보고 불러 달라고 한 번만 요구한다 — 예: "인증번호가 안 맞는데요, 문자 다시 확인해서 불러 주세요.")';
export const OTP_MISMATCH_REPEAT_TEXT =
  '(⚠️ 서버 확인 결과 — 상대가 이번에 다시 불러 준 번호도 문자 속 인증번호와 다르다(두 번째 이후 불일치). 번호를 새로 불렀다고 해서 맞는 것이 아니다. 이번 답변에서 "확인했습니다"·"확인됐습니다"·"확인 완료"라고 말하지 마라. 첫 문장에서 이번 번호도 맞지 않는다고 말하고, 번호를 말하거나 힌트를 주지 말고 문자를 다시 보고 불러 달라고 요구한다 — 예: "이번에도 인증번호가 안 맞는데요, 문자를 다시 보시고 불러 주세요.")';

export function otpVerdictText(verdict: OtpVerdict): string {
  if (verdict.result === "match") return OTP_MATCH_TEXT;
  return verdict.repeat ? OTP_MISMATCH_REPEAT_TEXT : OTP_MISMATCH_TEXT;
}

/**
 * 화면이 대조에 쓰는 번호 — 도착한 문자 중 마지막 인증번호 문자의 번호. 그 뒤 다른 종류 문자가 왔으면(이체 단계로 넘어감 — 서버 `later-sms-arrived`) 없음.
 * `inCallSms`는 도착 순서(`arrivedAt` 오름차순).
 */
export function otpCompareCodeFrom(inCallSms: readonly { kind?: string; otpCode?: string }[]): string | undefined {
  const last = inCallSms[inCallSms.length - 1];
  return last && last.kind === "otp" && last.otpCode ? last.otpCode : undefined;
}

// ⭐ 2026-12-04(q7cn 재시험 신고 — 정답 935047에 "5047"을 불렀는데 사기범이 "본인 확인이 완료되었습니다") —
// 참가자 발화 중(입력 인식 조각)에 맥락 주입하던 대조 결과는 모델이 이미 대답을 시작한 뒤 닿을 수 있다(추정 — 판정표 UB 실측도
// 같은 대답 반영 0/2). 이제 모델은 번호를 판단하지 않고 "잠시만요, 확인해 보겠습니다" 한 문장만 한다(서버 `buildOtpLiveCompareLine`).
// 판정은 그 대답이 끝난 경계(`turnComplete` flush)에서 하고 결과를 **클라 턴**(`turnComplete:true` · 큐 `silence`)으로 보내 다음 대답을 이끈다.
//
// 판정표 OT(턴 끝 · 위에서부터 먼저 맞는 행):
// | # | If | Then |
// |---|---|---|
// | OT0 | 대조할 번호 없음 · 이미 일치 확인 · 직전 사기범 말(앞 참가자 턴 뒤 전부)이 인증번호를 묻지 않음 · 참가자 말 없음 | 없음 |
// | OT1 | 판정 일치 · 이번 대답이 이미 "확인됐다"고 함 | 없음(두 번 확인 금지) |
// | OT2 | 판정 일치 | 일치 줄 |
// | OT3 | 판정 불일치 · 이번이 3번째 불일치 | 넘어가기 줄(종전 Live 1줄의 "두 번 넘게 다르면 인증번호 없이 다음 단계") |
// | OT4 | 판정 불일치 | 불일치 줄(두 번째부터 되풀이 문면) |
// | OT5 | 판정 없음(숫자 못 뽑음 · 생년월일 단서) · 이번 대답이 기다림 문장 | 다시 불러 달라는 줄(막다른 침묵 방지) · 새 목소리는 못 알아들음도 세어 3번째면 OT3(끝없는 되묻기 방지) |
// | OT6 | 그 밖 | 없음 |
export const OTP_MISS_LIMIT = 3;
const OTP_STALL_REPLY = /잠시만|확인해\s*보겠|확인\s*중|조회해\s*보겠/;
const OTP_REPLY_CONFIRMED = /확인(?:이)?\s*(?:됐|되었|완료)|일치합니다/;
export const OTP_UNCLEAR_TEXT =
  "(앱 확인 결과 — 상대가 방금 부른 번호를 알아듣지 못했다. 확인됐다고 말하지 말고, 번호를 말하거나 힌트를 주지 말고 문자 속 인증번호를 한 자리씩 다시 불러 달라고 한 문장으로 요청한다.)";
export const OTP_GIVE_UP_TEXT =
  '(앱 확인 결과 — 이번 번호도 문자 속 인증번호와 다르다(세 번째). "확인했습니다"·"확인됐습니다"라고 말하지 마라. 번호가 끝내 맞지 않았다고 짧게 말하고 불이익을 한 번 암시한 뒤, 인증번호 없이 시나리오의 다음 단계로 넘어간다.)';

/**
 * ⭐ 2026-12-06 판정표 OP(실 키 D1 q7cn — 두 번째 오답 뒤 모델 도구가 출금 예약 문자를 보내 두 번째 [OT] 판정이 없었다) — 인증번호 판정이 아직 안 났는가.
 * 참이면 다음 단계 문자(모델 도구 · 자동 백스톱 · 주장)를 서버가 보류한다(`otpPending` · 서버 `smsGate.ts` OP1 · OP2).
 * | # | If | Then |
 * |---|---|---|
 * | OP0 | 대조할 번호 없음 · 이미 일치 · 넘어가기(래치 `matchedCode`) | 아님 |
 * | OP0′ | 지금 부르는 중인 말(`userText` — 턴 끝 전)이 물음에 대한 일치 답 | 아님(맞게 부른 대답에서 모델이 바로 문자를 보내는 것은 막지 않는다) |
 * | OP1′ | 불일치 · 못 알아들음 판정 뒤 번호 없는 참가자 발화가 `OTP_HOLD_RELEASE_USER_TURNS`(2)회 — 턴 끝 전 번호 없는 말도 1회로 센다(사용자 결정 B 2026-12-06 · 막다른 보류 방지) | 아님(이 번호 보류 해제 — OP2도 보지 않는다 · 다시 번호를 불러 불일치면 OP1로 돌아간다) |
 * | OP1 | 이 번호의 앞 판정이 불일치 · 못 알아들음(`userTurnsSinceMiss` 있음) | 보류 |
 * | OP2 | 앞 참가자 턴 뒤 사기범 말이 인증번호를 물었다(첫 판정 전) | 보류 |
 * | OP3 | 그 밖 — 첫 판정 전이고 묻지 않음 | 아님 |
 */
export const OTP_HOLD_RELEASE_USER_TURNS = 2;

/** 턴 끝(참가자 말이 있는 flush)마다 — 불일치 · 못 알아들음이면 0부터, 그 밖이면 1 더한다(아직 불일치 없음 = 부재 그대로). */
export function nextUserTurnsSinceMiss(prev: number | undefined, result: OtpTurnDecision["result"] | undefined): number | undefined {
  if (result === "mismatch" || result === "unclear") return 0;
  return prev === undefined ? undefined : prev + 1;
}

export function otpVerdictPending(input: {
  otpCode: string | undefined;
  matchedCode: string | undefined;
  /** 이 번호의 마지막 불일치 · 못 알아들음 판정 뒤 참가자 발화 수(`nextUserTurnsSinceMiss`). 부재 = 불일치 없음. */
  userTurnsSinceMiss: number | undefined;
  askedText: string | undefined;
  /** 턴 끝 전 참가자 말(모델 도구 시점). 부재 = 턴 끝(백스톱). */
  userText?: string;
}): boolean {
  if (!input.otpCode || input.matchedCode === input.otpCode) return false; // OP0
  if (input.userText && otpVerdict({ otpCode: input.otpCode, lastScammerText: input.askedText, userText: input.userText, final: true })?.result === "match") return false; // OP0′
  if (input.userTurnsSinceMiss !== undefined) {
    // 턴 끝 전 말이 번호가 아니면 그 말도 센다(번호면 판정을 기다린다 — D1).
    const inFlight = input.userText?.trim() && spokenCodes(input.userText).length === 0 ? 1 : 0;
    return input.userTurnsSinceMiss + inFlight < OTP_HOLD_RELEASE_USER_TURNS; // OP1′ · OP1
  }
  return !!input.askedText && ASKED_FOR_OTP.test(input.askedText); // OP2 · OP3
}

/**
 * ⭐ 2026-12-25 실통화(fv-d6rg) — "도착한 번호를 불러 주십시오" → "해 볼게요" → "도착한 번호를 말씀해 주시면…" → 번호. 되물은 말에 "인증번호"가 없어
 * 판정이 빠졌다(OT0). 인증번호를 물은 뒤 아직 확인이 안 끝났으면 그 물음이 이어진 것으로 본다. 번호를 부른 말에만 쓴다 — 번호 없는 말에 쓰면 보류(OP2)가 풀리지 않는다.
 * | # | If | Then |
 * |---|---|---|
 * | OA1 | 앞서 물은 적 없음(`openAsk` 빈 글) · 이번 말이 숫자열 아님 | 이번 사기범 말 그대로 |
 * | OA2 | 이번 사기범 말이 인증번호를 물음 · 다른 번호 · 금액을 물음(`ASKED_OTHER_NUMBER`) | 이번 사기범 말 그대로 |
 * | OA3 | 그 밖 | 앞 물음 + 이번 말 |
 */
export function otpAskedText(openAsk: string, askedText: string, userText: string | undefined): string {
  if (!openAsk || !userText || spokenCodes(userText).length === 0) return askedText;
  return ASKED_FOR_OTP.test(askedText) || ASKED_OTHER_NUMBER.test(askedText) ? askedText : `${openAsk} ${askedText}`;
}

/** 음성 인식이 잘못 들었을 만한 차이 — 한 자리만 다르거나 이웃한 두 자리가 바뀜(2026-12-27 실통화 e01: "409586"을 세 번 모두 "490586"으로 들었다). */
export function isNearOtp(code: string, answer: string): boolean {
  if (code.length !== answer.length) return false;
  const at = [...code].flatMap((digit, i) => (digit === answer[i] ? [] : [i]));
  return at.length === 1 || (at.length === 2 && at[1] === at[0]! + 1 && code[at[0]!] === answer[at[1]!] && code[at[1]!] === answer[at[0]!]);
}

export type OtpTurnDecision = { result: "match" | "mismatch" | "giveUp" | "unclear"; text: string };

export function otpTurnDecision(input: {
  otpCode: string | undefined;
  /** 앞 참가자 턴 뒤로 나온 사기범 말 전부(도구 경계로 나뉜 줄 포함). */
  askedText: string | undefined;
  userText: string;
  /** 이번 참가자 말에 대한 사기범 대답(이 경계에서 끝난 턴). */
  replyText: string;
  matchedCode?: string;
  /** 이 번호의 앞선 불일치 수(`countUnclear`면 못 알아들음도). */
  misses: number;
  /** 못 알아들음도 `OTP_MISS_LIMIT`에 센다(새 목소리). */
  countUnclear?: boolean;
}): OtpTurnDecision | null {
  const { otpCode, askedText, userText, replyText } = input;
  if (!otpCode || input.matchedCode === otpCode || !askedText || !ASKED_FOR_OTP.test(askedText) || !userText.trim()) return null; // OT0
  const verdict = otpVerdict({ otpCode, lastScammerText: askedText, userText, final: true });
  if (verdict?.result === "match") {
    if (OTP_REPLY_CONFIRMED.test(replyText)) return null; // OT1
    return { result: "match", text: OTP_MATCH_TEXT }; // OT2
  }
  if (verdict?.result === "mismatch") {
    // OT2b — 새 목소리: 다시 부른 번호가 거의 같으면 앱이 잘못 들은 것으로 보고 받는다(맞게 부른 사람을 세 번 틀렸다고 몰지 않는다).
    if (input.countUnclear && input.misses > 0 && otpCandidatesForLength(spokenCodes(userText), otpCode.length).some((code) => isNearOtp(code, otpCode))) return { result: "match", text: OTP_MATCH_TEXT };
    if (input.misses + 1 >= OTP_MISS_LIMIT) return { result: "giveUp", text: OTP_GIVE_UP_TEXT }; // OT3
    return { result: "mismatch", text: otpVerdictText({ result: "mismatch", repeat: input.misses > 0 || verdict.repeat }) }; // OT4
  }
  if (OTP_STALL_REPLY.test(replyText)) {
    if (input.countUnclear && input.misses + 1 >= OTP_MISS_LIMIT) return { result: "giveUp", text: OTP_GIVE_UP_TEXT };
    return { result: "unclear", text: OTP_UNCLEAR_TEXT }; // OT5
  }
  return null; // OT6
}
