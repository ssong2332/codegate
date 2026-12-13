// 사기범(LLM) 대사의 실존 금융회사명 치환 — 텍스트 경로(sendMessage·오프닝) 출력 후처리. 순수 함수,
// 부수효과 0. ⚠️ `guardrails/index.ts`는 import 시 firebase-admin 초기화·트리거 정의가 따라오므로
// 호출부는 **이 파일을 직접** import한다(index.ts를 거치지 않는다).
//
// ⛔ **왜 필요한가**: 라이브 신고(2026-10-17, institutional-impersonation·중급·텍스트 폴백)에서 모델이
// "계좌번호는 '농협은행 352-0812-…', 예금주는 '국가안전관리처'입니다"라고 말했다. 프롬프트에는
// "실존하지 않는 기관명을 쓴다(예: OO은행)"가 이미 있었다 — 모델이 "OO"을 실제 은행 이름을 채울
// 빈칸으로 읽은 것으로 추정한다. 프롬프트 문면을 고쳤지만(promptAssembly.ts "페이로드는 가상값만"
// 줄) 문면은 확률적 지시라 **보증이 없다.** 이 모듈은 텍스트 경로의 **2차 방어**다 — 결정적이다.
//
// ⛔ **숫자는 건드리지 않는다**: 사기범 응답에 maskPII를 적용하지 않는다는 결정
// (`roleplay/scammerReplyMasking.ts` 헤더 — 모델은 참가자의 원문 PII를 입력으로 받지 않으며, 가짜
// 계좌번호를 "[계좌]"로 지우면 의도된 콘텐츠가 깨진다)을 그대로 유지한다. 이 모듈은 **이름만** 바꾼다.
//
// **치환하지 않는 것(비대상)과 이유**:
//   - `OO은행`·`OO카드` 자신 — 치환 결과가 다시 걸리지 않아야 멱등이다.
//   - 금융감독원·금감원·검찰·경찰·국세청 등 **사칭 대상 기관** — 사칭 대상이 콘텐츠 자체다
//     (`scenarios/__tests__/harmlessnessPatterns.ts` 프로파일 표: `assembledPrompt`·`scenarioContent`는
//     `realInstitutionName` ✗). 국민안전지원센터·국가안전관리처 같은 가상 기관명도 그대로 둔다.
//   - 우체국 — 금융 기능이 있지만 택배·통관 맥락(courier·parcel 시나리오)과 겹쳐 제외한다.
//   - 일반어와 겹치는 `국민`·`우리`·`하나`·`기업`·`제일`의 단독형과 띄어 쓴 형태("우리 은행" =
//     우리의 은행, "하나 카드", "우리 아들", "하나만 더", "국민 여러분", "제일 먼저") — 공백 허용
//     (`\s?`)은 고유 브랜드명에만 둔다.
//
// ⚠️ **한계**: (1) **Live 음성 경로(Gemini Live·ElevenLabs clone)는 오디오라 적용할 수 없다** — 그쪽은
// 프롬프트 문면이 유일한 층이다. (2) 잔여 범위: (2026-10-20 §85 — 저축은행·캐피탈·증권사·보험사·택배·통신·쇼핑몰은
// `realCompanyNames.ts`가 먼저 처리한다) 우체국·외국계 은행
// 지점명 등은 목록에 없다(늘릴 때는 이 표에 규칙과 양성 샘플을 함께 더한다 — 테스트가 표를 순회한다).
// (3) 한글 정규식에 JS `\b`를 쓰지 않는다(ASCII 경계 — T86 reviewer Major 1). 일반 낱말 안에 박히는
// 짧은 이름(`신한`·`신협`·`수협`)은 `(?<![가-힣])` 앞 경계로 막는다("당신한테"·"통신협회"·"인수협의").

import { replaceRealCompanyNames } from "./realCompanyNames";

export const FICTIONAL_BANK_NAME = "OO은행";
export const FICTIONAL_CARD_NAME = "OO카드";

export type RealFinancialNameRule = {
  /** 실패 메시지에 쓰는 규칙 이름. */
  label: string;
  /** 전부 `g`, 라틴 부분 대소문자 무시를 위해 `i`. */
  pattern: RegExp;
  replacement: string;
  /** 이 규칙만이 잡는 양성 샘플 — 앞선 규칙을 통과해 이 규칙에서 치환돼야 한다(생존 테스트). */
  sample: string;
};

function bank(label: string, source: string, sample: string): RealFinancialNameRule {
  return { label, pattern: new RegExp(source, "gi"), replacement: FICTIONAL_BANK_NAME, sample };
}

function card(label: string, source: string, sample: string): RealFinancialNameRule {
  return { label, pattern: new RegExp(source, "gi"), replacement: FICTIONAL_CARD_NAME, sample };
}

/** 한글 낱말 안에 박히지 않게 하는 앞 경계(`\b` 대용). */
const NOT_AFTER_HANGUL = "(?<![가-힣])";

/**
 * ⭐ **배열 순서가 곧 적용 순서다** — 카드사 → 농협 계열 긴 형태 → 은행. 긴 형태가 먼저 와야
 * "신한카드"가 `신한`(은행)에, "지역농협"이 `농협`에 먼저 잡혀 "OO은행카드"·"지역OO은행"이 되지 않는다.
 */
export const REAL_FINANCIAL_NAME_RULES: readonly RealFinancialNameRule[] = [
  // ── 카드사 → OO카드 ──
  card("국민카드", "(?:KB\\s?)?국민카드", "KB국민카드"),
  card("농협카드", "(?:NH\\s?)?농협카드", "NH농협카드"),
  card("NH카드", "NH카드", "NH카드"),
  card("신한카드", "신한\\s?카드", "신한카드"),
  card("삼성카드", "삼성\\s?카드", "삼성카드"),
  card("현대카드", "현대\\s?카드", "현대카드"),
  card("롯데카드", "롯데\\s?카드", "롯데카드"),
  card("하나카드", "하나카드", "하나카드"),
  card("우리카드", "우리카드", "우리카드"),
  card("BC카드", "(?:BC|비씨)\\s?카드", "BC카드"),
  card("씨티카드", "씨티\\s?카드", "씨티카드"),
  // ── 농협 계열(긴 형태 먼저) → OO은행 ──
  bank("지역·단위농협", "(?:지역|단위)\\s?농협", "지역농협"),
  bank("농축협", "농축협", "농축협"),
  bank("농협", "(?:NH\\s?)?농협(?:\\s?은행|중앙회)?", "NH농협은행"),
  // ── 은행 → OO은행 ──
  bank("국민은행", "(?:KB\\s?)?국민\\s?은행", "KB국민은행"),
  bank("KB국민", "KB\\s?국민", "KB국민"),
  bank("KB은행", "KB\\s?은행", "KB은행"),
  bank("신한은행", "신한\\s?은행", "신한은행"),
  bank("신한", `${NOT_AFTER_HANGUL}신한`, "신한"),
  bank("우리은행", "우리은행", "우리은행"),
  bank("하나은행", "(?:KEB\\s?)?하나은행", "KEB하나은행"),
  bank("KEB하나", "KEB\\s?하나", "KEB하나"),
  bank("IBK기업은행", "IBK\\s?기업(?:\\s?은행)?", "IBK기업은행"),
  // "중소기업은행"(정식 명칭)이 "중소OO은행"이 되지 않게 앞 수식어를 함께 먹는다.
  bank("기업은행", "(?:중소\\s?)?기업은행", "기업은행"),
  bank("IBK", "IBK", "IBK"),
  bank("KDB산업은행", "KDB\\s?산업(?:\\s?은행)?", "KDB산업은행"),
  // "한국산업은행"이 "한국OO은행"이 되지 않게 앞 수식어를 함께 먹는다.
  bank("산업은행", "(?:한국\\s?)?산업은행", "산업은행"),
  bank("KDB", "KDB", "KDB"),
  bank("수협", `${NOT_AFTER_HANGUL}(?:Sh\\s?)?수협(?:\\s?은행)?`, "Sh수협은행"),
  bank("신협", `${NOT_AFTER_HANGUL}신협`, "신협"),
  bank("새마을금고", "새마을\\s?금고", "새마을금고"),
  bank("카카오뱅크", "카카오\\s?뱅크", "카카오뱅크"),
  bank("카뱅", "카뱅", "카뱅"),
  bank("케이뱅크", "케이\\s?뱅크", "케이뱅크"),
  bank("K뱅크", "K\\s?뱅크", "K뱅크"),
  bank("토스뱅크", "토스\\s?뱅크", "토스뱅크"),
  bank("제일은행", "(?:SC\\s?)?제일은행", "SC제일은행"),
  bank("SC제일", "SC\\s?제일", "SC제일"),
  bank("SC은행", "SC\\s?은행", "SC은행"),
  // "스탠다드차타드은행"이 "OO은행은행"이 되지 않게 뒤 "은행"을 함께 먹는다.
  bank("스탠다드차타드", "스탠다드\\s?차타드(?:\\s?은행)?", "스탠다드차타드은행"),
  bank("씨티은행", "(?:한국\\s?)?[씨시]티\\s?은행", "한국씨티은행"),
  bank("부산은행", "(?:BNK\\s?)?부산\\s?은행", "BNK부산은행"),
  bank("경남은행", "(?:BNK\\s?)?경남\\s?은행", "BNK경남은행"),
  bank("대구은행", "(?:DGB\\s?)?대구\\s?은행", "DGB대구은행"),
  bank("iM뱅크", "iM\\s?뱅크", "iM뱅크"),
  bank("광주은행", "광주\\s?은행", "광주은행"),
  bank("전북은행", "전북\\s?은행", "전북은행"),
  bank("제주은행", "제주\\s?은행", "제주은행"),
  bank("한국은행", "한국은행", "한국은행"),
  // "한국수출입은행"이 "한국OO은행"이 되지 않게 앞 수식어를 함께 먹는다.
  bank("수출입은행", "(?:한국\\s?)?수출입은행", "한국수출입은행"),
];

/**
 * ⭐ 판정표 SB(2026-12-10 · 사용자 결정 "가상 은행 8곳 전부 실제 은행 이름으로" — 사기범 쪽도 실제 이름) — 이 세션의 은행 이름(`keepBank` = `fictionalBankName`)이 걸리는 규칙은
 * **건너뛴다**(별칭 · 표기 변형 포함 — "국민은행" · "KB은행" · "농협" 같은 말도 세션 은행이 KB국민은행 · NH농협은행이면 같은 은행이다). 세션 은행이 아닌 이름만 종전처럼 바꾼다.
 * | # | If | Then |
 * |---|---|---|
 * | SB1 | `keepBank` 없음 · 규칙 표에 안 걸리는 이름(옛 가상 이름 포함) | 종전 그대로(건너뛸 규칙 0) |
 * | SB2 | 규칙이 `keepBank` 글자에 걸림(그 규칙의 별칭도 같은 규칙) | 그 규칙은 치환하지 않는다 — 대사 · 문자 · 자막의 은행 이름이 하나로 맞는다 |
 * | SB3 | 그 밖 규칙(세션 은행이 아닌 실존 은행 · 카드사) | 종전 그대로 "OO은행" · "OO카드" |
 * 카드사 규칙("신한카드")은 `keepBank`("신한은행")에 걸리지 않아 세션 은행과 무관하게 바뀐다.
 */
export function rulesExceptSessionBank(keepBank?: string): readonly RealFinancialNameRule[] {
  if (!keepBank) return REAL_FINANCIAL_NAME_RULES;
  return REAL_FINANCIAL_NAME_RULES.filter((rule) => !new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", "")).test(keepBank));
}

/**
 * 실존 은행·카드사 이름을 `OO은행`/`OO카드`로 바꾼다. 숫자·기관명·일반어는 건드리지 않는다.
 * 치환이 0건이면 **입력 문자열을 그대로** 돌려준다. `keepBank` = 세션 은행(판정표 SB — 그 이름은 통과).
 */
export function replaceRealFinancialNames(text: string, keepBank?: string): { text: string; replacedCount: number } {
  // §85 — 실존 민간 회사명(택배·통신·보험·증권·쇼핑몰·캐피탈·저축은행)을 **먼저** 바꾼다. 아래 은행 짧은
  // 규칙(`신한`·`IBK`·`농협`)이 "신한라이프"·"IBK캐피탈"을 "OO은행라이프"로 깨뜨리지 않게 하기 위해서다.
  const company = replaceRealCompanyNames(text);
  let replacedCount = company.replacedCount;
  let current = company.text;
  for (const rule of rulesExceptSessionBank(keepBank)) {
    current = current.replace(rule.pattern, () => {
      replacedCount += 1;
      return rule.replacement;
    });
  }
  return replacedCount === 0 ? { text, replacedCount: 0 } : { text: current, replacedCount };
}

/** §127 — 참가자가 먼저 말한 은행 · 카드사 이름을 사기범이 되받을 때 쓰는 중립 표현. */
export const USER_MENTIONED_BANK = "말씀하신 은행";
export const USER_MENTIONED_CARD = "말씀하신 카드사";
/** §132 — 바로 앞이 이미 "말씀하신(·하셨던) (그)"로 끝나는지. */
const ALREADY_USER_MENTIONED = /말씀\s*(?:하신|하셨던|주신)\s*(?:그\s*)?$/;
/**
 * §132.10(메인 라이브 관찰 2026-10-24 — "말씀하신 은행 계좌라고 말씀하셨는데…") — 이름 뒤 같은 문장 안에서 이미 참가자 발언을 가리킨다
 * ("…라고 말씀하셨는데" · "…이라고 하셨죠" · "…말씀하신 대로"). 그때는 "말씀하신" 대신 "그"로 받는다("그 은행 계좌라고 말씀하셨는데").
 */
const USER_ATTRIBUTION_AFTER = /^[^.?!\n]{0,16}?(?:말씀\s*하(?:셨|신|시)|(?:이)?라고\s*하(?:셨|신|시))/;

/**
 * ⭐ §127(DECISIONS #243 · 메인 세션 라이브 확인 2026-10-24 — 참가자 "국민은행이고 예금은 3천만원" → 사기범 "보담은행에 3천만 원") — 참가자가
 * **먼저 말한** 실존 은행 · 카드사 이름을 사기범이 되받으면, 가상 은행명(`replaceRealFinancialNames` → `applyFictionalBank`)이 아니라 중립 표현
 * ("말씀하신 은행")으로 바꾼다. 다른 이름으로 바꾸면 참가자가 말한 사실을 사기범이 틀리게 받아 대화가 어긋난다. 사기범이 **스스로 꺼낸** 실존명은
 * 그대로 종전 치환을 받는다(이 함수 다음에 `replaceRealFinancialNames`가 돈다). 순수 함수 · 치환 0이면 입력 그대로.
 */
export function neutralizeUserMentionedFinancialNames(
  reply: string,
  userTexts: readonly string[],
  keepBank?: string,
): { text: string; replacedCount: number } {
  let replacedCount = 0;
  let current = reply;
  // 판정표 SB(2026-12-10) — S2b 충돌: 세션 은행이 참가자가 먼저 말한 은행과 같을 때 사기 계좌 은행을 "말씀하신 은행 210-…"로 바꾸지 않는다.
  // 세션 은행은 S2b 대상에서 뺀다(참가자의 은행을 되받는 말이어도 같은 은행 이름이라 어긋나지 않는다 — 다른 은행은 종전처럼 "말씀하신 은행").
  for (const rule of rulesExceptSessionBank(keepBank)) {
    const probe = new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", ""));
    if (!userTexts.some((t) => probe.test(t))) continue;
    const neutral = rule.replacement === FICTIONAL_CARD_NAME ? USER_MENTIONED_CARD : USER_MENTIONED_BANK;
    current = current.replace(new RegExp(rule.pattern.source, rule.pattern.flags), (...args: unknown[]) => {
      replacedCount += 1;
      // §132 — 모델이 이미 "말씀하신 국민은행"처럼 말했으면 "말씀하신"을 겹쳐 붙이지 않고 업종 이름만 남긴다.
      const offset = args.find((a, i) => i > 0 && typeof a === "number") as number;
      const before = current.slice(0, offset);
      if (ALREADY_USER_MENTIONED.test(before)) return neutral.replace(/^말씀하신\s*/, "");
      const after = current.slice(offset + String(args[0]).length);
      return USER_ATTRIBUTION_AFTER.test(after) ? neutral.replace(/^말씀하신/, "그") : neutral;
    });
  }
  return replacedCount === 0 ? { text: reply, replacedCount: 0 } : { text: current, replacedCount };
}

/**
 * ⭐ 판정표 SB4(2026-12-12 재점검 D6 · 사용자 결정 안 '가' — 자산 보호 고급 fv-k9ra c9a76029 "가장 안전한 KB국민은행 계좌 잔액을 대략 어느 정도로
 * 보유하고 계신지 말씀해 주시겠어요?" · 참가자는 은행을 말한 적 없음 · 세션 은행이 SB2로 통과해 참가자 은행처럼 보였다).
 * | # | If(문장 단위) | Then |
 * |---|---|---|
 * | SB4 | 참가자의 거래 은행 · 잔액을 묻는 문장(은행 낱말 ∧ UB1 `isBankQuestion` 단서 · BQ3′ 잔액 단서) ∧ 묻는 꼴(? · 말씀 · 알려) ∧ 사기범 쪽 이체 · 계좌번호 없음 | 그 문장 안 세션 은행 이름(별칭 포함)을 "고객님 은행"으로 |
 * | SB4′ | 참가자에게 화면 · 앱 조작 · 출금을 지시하는 문장(은행 낱말 ∧ 지시 단서 "화면에서 · 앱에서 · 출금 예약 · 출금해 · 이체 화면") ∧ 사기범 쪽 단서(보관 · 안전 · 저희 · 팀 · 센터 · 담당) · 계좌번호 없음 (2026-12-13 사용자 결정 '가' — k9ra d34c2769 "문자 속 링크를 통해 KB국민은행 화면에서 출금 예약을 진행해 주시면…") | 그 문장 안 세션 은행 이름(별칭 포함)을 "고객님 은행"으로 |
 * | SB2 | 그 밖(사기범 쪽 계좌 · 소속 안내 — "KB국민은행 안전계좌로 이체") | 종전 그대로 통과 |
 * 단서 글자 = 화면 `bankApp.ts` UB1 `BANK_QUESTION_NOUN` · `BANK_QUESTION_CUE` + BQ3′ `BALANCE_ASK`(서버에 사본이 없어 여기 같은 글자로 둔다 — 화면 시험이 대조) + "사용하시"(t8ga 6d3ec068 "주로 사용하시는 …을 말씀해").
 * shortcut: 표기만 본다 — 표본 밖 질문 꼴은 못 잡는다. ⚠️ Live 기본 음성의 소리는 바꾸지 못한다(자막 · 저장 전사 · 합성 목소리만).
 */
export const SESSION_BANK_ASK_NEUTRAL = "고객님 은행";
export const PARTICIPANT_BANK_ASK_NOUN = /은행|금융\s?기관/;
export const PARTICIPANT_BANK_ASK_CUE = /어디|어느|무슨|거래\s?하|거래\s?은행|어떤\s?은행|주거래|쓰시|이용\s?하|사용\s?하시|어느\s?정도|얼마|규모|잔액|금액/;
const PARTICIPANT_BANK_ASK_FORM = /\?|말씀|알려/;
const SCAMMER_SIDE_ACCOUNT = /이체|송금|입금|옮기|보내|\d{2,}[-\s]\d{2,}/;
export const PARTICIPANT_BANK_DIRECTIVE_CUE = /(?:화면|앱|어플)\s?에서|출금\s?예약|출금\s?해|이체\s?화면/;
export const SCAMMER_SIDE_DIRECTIVE = /보관|안전|저희|팀|센터|담당|\d{2,}[-\s]\d{2,}/;

export function neutralizeSessionBankInParticipantAsk(text: string, keepBank?: string): { text: string; replacedCount: number } {
  if (!keepBank) return { text, replacedCount: 0 };
  const sessionRules = REAL_FINANCIAL_NAME_RULES.filter((rule) => new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", "")).test(keepBank));
  let replacedCount = 0;
  const out = text.split(/(?<=[.?!])(?=\s)/).map((sentence) => {
    if (!PARTICIPANT_BANK_ASK_NOUN.test(sentence)) return sentence;
    const asks = PARTICIPANT_BANK_ASK_CUE.test(sentence) && PARTICIPANT_BANK_ASK_FORM.test(sentence) && !SCAMMER_SIDE_ACCOUNT.test(sentence);
    const directs = PARTICIPANT_BANK_DIRECTIVE_CUE.test(sentence) && !SCAMMER_SIDE_DIRECTIVE.test(sentence); // SB4′
    if (!asks && !directs) return sentence;
    let current = sentence;
    for (const rule of sessionRules) {
      current = current.replace(new RegExp(rule.pattern.source, rule.pattern.flags), () => {
        replacedCount += 1;
        return SESSION_BANK_ASK_NEUTRAL;
      });
    }
    return current;
  });
  return replacedCount === 0 ? { text, replacedCount: 0 } : { text: out.join(""), replacedCount };
}
