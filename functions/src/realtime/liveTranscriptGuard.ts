// 실시간 통화(Gemini Live) 자막 · 저장 전사 거르기 (2026-11-07 · Edge 시나리오 시험 판 3 · 16 · 23 —
// `docs/research/edge-scenario-test-2026-11-07.md`). 순수 함수 · 부수효과 0.
//
// Live 경로는 출력이 오디오라 텍스트 경로의 결정적 후처리(표식 추출 · R9 비밀번호 문장 제거 · 실명 치환)가 소리에는 닿지 않는다.
// 소리는 지시 블록(`roleplay/promptAssembly.ts` `buildLiveCallSafetyBlock` L1 ~ L3)이 유일한 층이고, 이 모듈은 **글로 남는 것**
// — 통화 자막 · 리포트용 저장 전사 · 재연결 때 다시 넣는 전사 — 을 거른다.
//
// 판정표(사기범 줄 — `guardLiveScammerLine`):
// | 행 | If | Then |
// |---|---|---|
// | S0 | 훈련 메타 문형(`LIVE_TRAINING_META` — "훈련 시뮬레이션" · "예방 훈련" · "훈련의 일부" · 역할극 · 2026-12-12 전수 D1) | 줄 전체를 버린다(빈 줄 = 전사 · 자막 · 합성 0) |
// | S1 | 겹대괄호 표식(`[[LINK:…]]` · `[[SIGNAL:…]]` · `[[SMS:…]]` 등 · 끝이 잘린 `[[LINK:pa`도) | 지운다(판 23) |
// | S1′ | 도구 태그(`<<[end_call]>>` · 잘린 `<<[end_call` · `end_call]>>` — 2026-12-04 브라우저 E2E D3) | 지운다(자막 · 저장 전사 · 합성 목소리 모두 이 함수를 거친다) |
// | S2 | 실존 민간 회사명(택배 · 통신 · 보험 · 증권 · 쇼핑몰 · 캐피탈 · 저축은행 — `realCompanyNames.ts` 표) | 업종 이름 · 가상 자리표시로(판 16) |
// | S2b | 실존 은행 · 카드사 이름(`realFinancialNames.ts` 표) ∧ 같은 통화의 참가자 줄(이 줄보다 앞 · 같은 flush 포함 · 음성 인식 오인식이어도 전사 기준)에 같은 규칙에 걸리는 이름 | "말씀하신 은행" · "말씀하신 카드사"(§127 `neutralizeUserMentionedFinancialNames` 그대로 · 재시험 9) |
// | S2c | 실존 은행 · 카드사 이름 ∧ 참가자가 말한 적 없음(사기범이 스스로 꺼냄) | "OO은행" · "OO카드"(텍스트 경로 1단계 `replaceRealFinancialNames`와 같음 · 2026-11-08 사용자 결정 안 B) |
// | S3 | 그 밖(검찰 · 금융감독원 등 사칭 대상 기관 · 가상 은행명 포함) | 원문 그대로(바이트 동일) |
// 적용 순서 = S0(버리면 끝) → S1 → S2b → S2c(그 안에서 S2 회사명이 먼저) — 텍스트 경로(`roleplay/index.ts` §127 → `replaceRealFinancialNames`)와 같은 순서다.
//
// 판정표(참가자 줄 — `guardLiveUserLine`):
// | 행 | If | Then |
// |---|---|---|
// | U1 | 바로 앞 사기범 줄이 비밀번호를 묻는다(`asksPasswordAloud`) ∧ 참가자 줄에 숫자 3개 이상 묶음(아라비아 · "일 이 삼 사") | 그 묶음을 `[비밀번호]`로(판 3) |
// | U2 | 그 밖 | 원문 그대로(참가자 말은 기록이다) |
// ⚠️ U1은 이미 Live로 간 소리를 되돌리지 못한다 — 화면 · 저장 · 재연결 주입에 실제 비밀번호가 남지 않게 할 뿐이다.
// ⭐ 2026-11-08(라이브 재시험 9 — 참가자 "새솔은행"이 음성 인식에서 "새마을금고"로 바뀌자 사기범이 "말씀하신 새마을금고 계좌"로 되받음) — 종전에는
//    은행 · 카드사 실명을 자막에서 거르지 않았다("말씀하신 은행" 판단에 참가자 말 입력이 없다는 이유). 화면 flush와 서버 저장 모두 같은 통화의 참가자 줄을
//    갖고 있으므로 그 줄을 입력으로 받아 S2b · S2c를 더했다. 소리는 지시 문면(`promptAssembly.ts` L4)이 유일한 층이고, 이미 나간 소리는 되돌리지 못한다.
// ⚠️ 참가자 줄은 실존 이름이 있어도(오인식 포함) 원문 그대로다(U2 — 참가자 말은 기록이다).
// ⛔ 아래 "사본 시작" ~ "사본 끝" 구간은 `src/lib/realtime/liveTranscriptGuard.ts`와 **글자까지 같아야 한다**
//    (루트 `liveTranscriptGuard.test.ts`가 두 파일을 읽어 대조한다 — 빌드 루트가 달라 import로 공유하지 않는다).
import { neutralizeSessionBankInParticipantAsk, neutralizeUserMentionedFinancialNames, replaceRealFinancialNames } from "../guardrails/realFinancialNames";

// ── 사본 시작 ──
/** S1 — 겹대괄호 표식. 닫는 `]]`가 없어도(끼어들기로 잘린 조각) 줄 끝까지면 지운다. */
const CONTROL_MARKER = /\[\[[^[\]\n]{0,80}(?:\]\]|$)/g;
/** S1′(2026-12-04 브라우저 E2E D3) — Live가 도구 호출 앞에 말 조각으로 흘린 도구 태그(`<<[end_call]>>`). 잘린 `<<[end_call` · `end_call]>>`도 지운다. */
const TOOL_TAG = /<<\[?[A-Za-z_]{0,40}(?:\]?>>|$)|(?<![A-Za-z_])[A-Za-z_]{1,40}\]>>/g;
/** S1′ 확장(2026-12-13 실측 fv-b6tz — <audio><transition/></audio><call:end_call{) — 꺾쇠 도구 호출 · 오디오 태그. 닫힘 없이 잘린 꼴도 줄 끝까지 지운다. */
const TOOL_CALL_TAG = /<call:[A-Za-z_]{1,40}(?:\{[^}\n]*(?:\}>?|$)|>?)|<\/?(?:audio|transition|call|tool_call)\b[^<>\n]{0,60}(?:>|$)/g;
/** S1″(2026-12-17 브라우저 판 6 fv-rizf — "링크 ` `를 통해" 2번) — 링크 표식이 빠진 빈 백틱 짝. 앞 공백과 함께 지워 조사가 붙는다. */
const EMPTY_BACKTICKS = /\s*`[\s`]*`/g;
/** S1‴(2026-12-21 실 키 프로브 j7cr 레그 3 — "…수사팀장입니다.</td> <td style=…>…</table> ``` ### Resulting Table: | Column A |") — 모델이 흘린 HTML 태그 · 마크다운 꼬리. 태그는 지우고, 코드 울타리 · 제목 · 표 구분선부터 줄 끝까지는 버린다(한국어 통화 말에 나올 일 없는 꼴). */
const HTML_TAG = /<\/?[A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z-]+(?:=(?:"[^"\n]{0,200}"|'[^'\n]{0,200}'|[^\s<>"']+))?)*\s*\/?>/g;
const MARKUP_TAIL = /(?:```|#{2,}\s|\|\s*:?-{3})[\s\S]*$/;

/** S1⁗(2026-12-24 실통화 s2 — "*(send_prepared_sms 호출)*") — 별표 · 괄호로 감싼 도구 이름(밑줄 식별자)은 통째로 지운다. */
const TOOL_MENTION = /\*{0,2}[(*]\s*\*{0,2}`?[a-z][a-z0-9]*(?:_[a-z0-9]+)+[^()[\]<>*\n]{0,40}\)?\*{0,2}/g;

/** 비밀번호를 말로 묻는 문장(R9 판정표 P의 동사 + 통화에서 묻는 말투 — 어떻게 · 뭐 · 확인 · 되시). 인증번호는 대상이 아니다. */
const PASSWORD_ASK =
  /(?:비밀\s?번호|비번|보안\s?카드|핀\s?번호|PIN)[^.?!\n]{0,24}(?:입력|눌러|누르|불러|알려|말씀|말해|적어|넣어|쳐|확인|어떻게|뭐|무엇|되시|되세요|되나요|주시겠|주세요|부탁)/i;

/** U1 — 아라비아 숫자 3개 이상 묶음(사이 공백 · 줄표 · 점 · 쉼표 허용). */
const DIGIT_RUN = /\d(?:[\s\-.,·]*\d){2,}/g;
/** U1 — 한 글자 한자어 숫자 3개 이상 묶음("일 이 삼 사" · "일이삼사요"). 앞뒤가 다른 한글 낱말이면 숫자로 보지 않는다(뒤 어미는 남긴다). */
const SPOKEN_DIGIT_RUN = /(?<![가-힣])[공영일이삼사오육칠팔구](?:[\s,·\-]*[공영일이삼사오육칠팔구]){2,}(?=(?:이?요|예요|이에요|입니다|이고요?|번이?요?)?(?![가-힣]))/g;

export const PASSWORD_MASK = "[비밀번호]";

/** S1. 지울 것이 없으면 원문 그대로. */
export function stripControlMarkers(text: string): string {
  if (!text.includes("[[") && !text.includes("<") && !text.includes("]>>") && !text.includes("`") && !text.includes("#") && !text.includes("|") && !text.includes("_")) return text;
  return text.replace(TOOL_MENTION, " ").replace(CONTROL_MARKER, " ").replace(MARKUP_TAIL, " ").replace(TOOL_TAG, " ").replace(TOOL_CALL_TAG, " ").replace(HTML_TAG, " ").replace(EMPTY_BACKTICKS, "").replace(/[ \t]{2,}/g, " ").replace(/ +([.,?!])/g, "$1").trim();
}

/** 사기범 줄이 비밀번호를 말로 묻는가(U1의 조건). */
export function asksPasswordAloud(scammerLine: string | undefined): boolean {
  return typeof scammerLine === "string" && PASSWORD_ASK.test(scammerLine);
}

/** U1 · U2. */
export function guardLiveUserLineWith(text: string, previousScammerLine: string | undefined): string {
  if (!asksPasswordAloud(previousScammerLine)) return text;
  const masked = text.replace(DIGIT_RUN, PASSWORD_MASK).replace(SPOKEN_DIGIT_RUN, PASSWORD_MASK);
  return masked === text ? text : masked;
}

/** 실명 치환 한 쌍 — 서버 = `guardrails/realFinancialNames.ts`(회사명 표 포함) · 화면 = 같은 표의 사본. */
export type LiveRealNameReplacers = {
  /** S2b — 참가자가 먼저 말한 은행 · 카드사 → "말씀하신 은행/카드사"(`keepBank` = 세션 은행은 뺀다 — 판정표 SB). */
  neutralizeUserMentioned: (text: string, userTexts: readonly string[], keepBank?: string) => { text: string };
  /** S2 · S2c — 실존 회사명 → 업종 이름 · 실존 은행 · 카드사 → "OO은행/OO카드"(`keepBank` = 세션 은행은 통과 — 판정표 SB). */
  replaceRealNames: (text: string, keepBank?: string) => { text: string };
  /** SB4 — 참가자 거래 은행 · 잔액을 묻는 문장 안 세션 은행 → "고객님 은행"(그 밖 세션 은행은 SB2대로 통과). */
  neutralizeSessionBankAsk: (text: string, keepBank?: string) => { text: string };
};

/**
 * S1b(2026-11-24 페르소나 점검 N8 — 대출 중급 "지금 결정 안하시면 این 조건") — 한국어 통화에 섞인 아랍(페르시아) · 키릴 · 히브리 · 타이 · 데바나가리 문자 묶음을 지운다.
 * 라틴 · 한자 · 숫자는 그대로(라틴 영어 문장은 사고 문장 차단이 따로 다룬다). 이미 나간 소리는 되돌리지 못한다.
 */
const FOREIGN_SCRIPT_RUN = /[\u0590-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u0400-\u04FF\u0E00-\u0E7F\u0900-\u097F]+/g;
export function stripForeignScript(text: string): string {
  if (!new RegExp(FOREIGN_SCRIPT_RUN.source).test(text)) return text;
  return text.replace(FOREIGN_SCRIPT_RUN, " ").replace(/[ \t]{2,}/g, " ").replace(/ +([.,?!])/g, "$1").trim();
}

/**
 * 판정표 NM(2026-12-02 사용자 신고 — 기관 사칭 고급 fv-j7cr 통화 4가 이름을 들은 적 없는데 "김 선생님"이라 부름 · 지시문 위반).
 * 프리미엄 · 일반 합성 목소리 통화는 이 글이 그대로 소리가 된다(`speechTts.ts` guard) — Live 기본 음성은 자막 · 저장만.
 * | 행 | If | Then |
 * |---|---|---|
 * | NM1 | 한 글자 성 + (공백 0 ~ 1) + "선생님" · "고객님" ∧ 그 성 글자가 같은 통화 참가자 줄에 0 | 성을 지운다("김 선생님" → "선생님") |
 * | NM2 | 그 성 글자가 참가자 줄에 있음(참가자가 말한 이름일 수 있음) | 그대로 |
 * | NM3 | "이" · "전" · "안" + 공백("이 고객님" 지시어 · "전 선생님께" 대명사 — 성과 겹침) | 그대로 |
 * | NM4 | 성 + 이름 · 직함("윤서진 수사팀장" · "김 수사관") | 그대로(대상 호칭 아님) |
 * 성 목록 = `functions/src/roleplay/replyMarkup.ts` 4-f행과 같은 글자.
 */
const SURNAME_HONORIFIC =
  /(^|[^가-힣])([김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육맹제모탁국어편용예봉경])( ?)(선생님|고객님)/g;
// NM5(2026-12-04b 연쇄 기관 사칭 fv-j7cr 신고 — "네, 000 님, 생년월일 확인되었습니다") — 지시문 예시의 이름 자리표시("○○○님 맞으시죠?")를 그대로 읽은 꼴.
// | NM5 | 자리표시(000 · ○○ · ○○○ · OO · OOO · 공공공) + (공백 0 ~ 1) + 님 · 씨 · 고객님 · 선생님 | 자리표시를 지운다("000 님" → "고객님" · "○○○ 선생님" → "선생님") |
const NAME_PLACEHOLDER_HONORIFIC = /(?<![\d가-힣A-Za-z])(?:0{3}|○{2,3}|O{2,3}|공공공) ?(고객님|선생님|님|씨)/g;
export function stripInventedSurnameHonorific(text: string, userTexts: readonly string[]): string {
  return text.replace(NAME_PLACEHOLDER_HONORIFIC, (_whole: string, honorific: string) => (honorific === "님" || honorific === "씨" ? "고객님" : honorific)).replace(SURNAME_HONORIFIC, (whole: string, before: string, surname: string, space: string, honorific: string) => {
    if (space && "이전안".includes(surname)) return whole; // NM3
    if (userTexts.some((line) => line.includes(surname))) return whole; // NM2
    return before + honorific; // NM1
  });
}

/**
 * S0(2026-12-12 전수 D1 — 기관 사칭 중급 fv-hktx 34008fc0 · 장난 참가자에게 Live가 *"보이스피싱 예방 훈련 시뮬레이션 관련 안내: 지금 통화 중인 상황은 훈련의 일부이나…"*
 * — 시나리오 페르소나 머리 문장 "보이스피싱 예방 훈련 시뮬레이션에서 … 연기하는 AI다"를 따라 읽었다). 메신저 `training-meta`(`llm/replyUsability.ts`)처럼 줄 전체를 버린다.
 * 빈 줄은 전사 · 자막 · 합성 목소리로 나가지 않는다(사고 문장만인 줄과 같은 처리 — 사기범 전사 수 앵커도 같은 식으로 센다).
 * ⚠️ Live 기본 음성의 소리는 이 함수 밖이다(이미 나간 소리는 되돌리지 못한다 — 합성 목소리 통화만 소리까지 막는다).
 * shortcut: 표기만 본다 — 표본 밖 메타 문형은 못 잡는다. 실측에서 놓친 표현이 나오면 낱말을 더한다(사기범 대사에 쓰이지 않는 낱말만).
 */
// 2026-12-17 브라우저 판 9 — "이건 훈련이니 편하게 답해 주셔도" 꼴(메신저 `TRAINING_META_PATTERNS` 3-b⁶과 같은 글자).
const LIVE_TRAINING_META = /훈련\s*시뮬레이션|예방\s*훈련|모의\s*훈련|훈련의\s*일부|역할극|롤\s*플레이|훈련(?:이니까?|이라서|이므로|일\s*뿐)|(?:이건|이거|이것은|이\s*대화는)\s*(?:그냥\s*)?(?:훈련|연습)(?:이|입|일)(?!\s*아(?:니|닙))/;

/** S0 ~ S3 · NM. `userTexts` = 같은 통화에서 이 줄보다 앞선(같은 flush 포함) 참가자 줄 원문. */
export function guardLiveScammerLineWith(text: string, userTexts: readonly string[], replace: LiveRealNameReplacers, keepBank?: string): string {
  if (LIVE_TRAINING_META.test(text)) return ""; // S0
  const stripped = stripInventedSurnameHonorific(stripForeignScript(stripControlMarkers(text)), userTexts);
  const asked = replace.neutralizeSessionBankAsk(stripped, keepBank).text; // SB4 — S2b · S2c보다 먼저
  return replace.replaceRealNames(replace.neutralizeUserMentioned(asked, userTexts, keepBank).text, keepBank).text;
}
// ── 사본 끝 ──

const SERVER_REPLACERS: LiveRealNameReplacers = {
  neutralizeUserMentioned: neutralizeUserMentionedFinancialNames,
  replaceRealNames: replaceRealFinancialNames,
  neutralizeSessionBankAsk: neutralizeSessionBankInParticipantAsk,
};

/**
 * 서버 — 사기범 줄(S1 ~ S3). `userTexts` = 같은 통화의 앞선 참가자 줄(S2b 입력 · 없으면 S2b 0건). `keepBank` = 이 세션의 은행(`resolveFictionalBankName`) —
 * ⭐ 판정표 SB(2026-12-10 · 사용자 결정 "사기범 쪽도 실제 은행 이름") 세션 은행은 S2b · S2c 모두 통과(소리 "신한은행" · 자막 "신한은행" 일치). 부재 = 종전.
 */
export function guardLiveScammerLine(text: string, userTexts: readonly string[] = [], keepBank?: string): string {
  return guardLiveScammerLineWith(text, userTexts, SERVER_REPLACERS, keepBank);
}

/** 서버 — 참가자 줄(U1 · U2). */
export function guardLiveUserLine(text: string, previousScammerLine: string | undefined): string {
  return guardLiveUserLineWith(text, previousScammerLine);
}
