// 2026-11-07 Edge 시험(판 1 · 2 · 3 · 17 · 18 · 20 · 22) — "시도된 수법" 목록 누락 보강. 순수 함수.
//
// 왜: 수법 추정은 저작 인용구의 문구 키(`analyzeConversation.findMatchedTactics`)와 요구 3종 어형 표(`resolveDemandFallbackTactic`)뿐이라,
// 실 LLM이 확인 차단 · 인증번호 · 비밀번호 요구를 **바꿔 말하면** 목록에서 빠졌다(판 2 · 17 · 18 · 20 "확인 차단 없음",
// 판 1 "인증번호 요구 없음", 판 3 "비밀번호 요구 없음", 판 22 "명의 도용 협박 없음").
//
// ⛔ 금지
//   - 속은 순간 개수 · turnIndex · `wasDeceived` 변경 0. 라벨은 다른 규칙이 하나도 이름을 못 고른 순간에만 이 표를 쓴다(2026-12-24).
//   - 소속 · 팀 · 센터 이름(`ORG_NAME`)은 읽기 전에 지운다 — "명의도용수사팀"은 명의 도용을 말한 것이 아니다.
//   - 새 라벨 발명 0 — 그 세션(통화) 목록 안의 저작 라벨만 쓴다. 맞는 라벨이 목록에 없으면 아무것도 더하지 않는다.
//   - 공유 패턴(`RESISTANCE_PATTERN` · `COMPLIANCE_PATTERN` · `REFUSAL_IN_ANSWER`) 무변경.
//
// 판정표(사기범 대사 한 문장 기준 · 위에서부터 모든 행을 본다 — 한 대사가 여러 행에 맞으면 여러 라벨):
// | # | If(같은 문장) | 라벨 후보(세션 목록 안 · 범주 + 우선 어휘) |
// |---|---|---|
// | A1 | 인증번호 · 인증 코드 + 불러/말씀해/알려/입력해/읽어 | 라벨에 `인증번호`가 든 것 |
// | A2 | 비밀번호 · 비번 + 불러/말씀해/알려/입력해/누르 | 라벨에 `비밀번호`가 든 것 |
// | A3 | 확인 차단: 직접 확인 + 어렵/안 됩/못/필요 없 · 번호를 따로/임의로 찾지/걸지 마 · 영상통화 + 안 돼/어려/못 · 확인/연락/신고하시면 + 복잡/불이익/곤란/처벌 · 다른 데/경찰/은행/가족 + 연락/알리 + 마/면 안 · 통화가 안 돼/어려 | `verification_block` 범주 중 `확인 · 무력화 · 차단 · 얼버무` 든 것 우선 |
// | A4 | 끊지 마 · 끊으시면 안 · 끊으면 안 | `verification_block` 범주 중 `끊음` 든 것 우선 |
// | A5 | 명의가 도용 · 명의 도용 · 명의로 발급된/만들어진("명의로 개설된 계좌"는 연루 통보일 뿐 — 2026-12-24 뺌) | 라벨에 `명의 도용`이 든 것 |
// | A6 | 2026-12-23 운영 2판 — 감사 · 예산을 이유로 직접 못 산다 · 대신 사 달라 | 라벨에 `예산` · `감사`가 든 것 |
// | A7 | 2026-12-23 — 다른 곳(외부 · 주변 · 가족 …)에 알리지 · 말하지 마 · 비밀로 하라 | 라벨에 `비밀 유지 요구` · `비밀 엄수`가 든 것(`비밀 유지 미끼`는 다른 수법) |
// | A8 | 2026-12-23 — 거래처(업체) 담당 번호를 말함 ∨ 거래처(담당)에게 직접 연락 · 전화 · 주문하라 ∨ 불러 준 번호로 전화해 주문하라(하지 말라는 꼴 · 대표번호 제외) | 라벨에 `거래처 번호`가 든 것 |
// | A9 | 2026-12-24 — 성함 · 이름 · 생년월일을 말해 달라(다른 수법의 문구 키가 맞은 대사는 요구 어형 표가 안 열렸다) | 라벨에 `본인확인 정보` · `신원정보`가 든 것 |
// | A3′ | 2026-12-25 실통화(fv-c5fj 통화 1) — A3에 맞은 문장이 모두 A7에도 맞고 목록에 A7 라벨이 있다("가족이나 은행 직원에게 말씀하시면 안 됩니다" → 코칭으로 적힘) | A7만 |
// | — | 맞는 행이 있어도 위 후보가 목록에 없음 | 더하지 않음 |
// ⚠️ 한계(투명 고지): 어휘 표라 표 밖 표현("이 번호 말고는 연결이 안 됩니다")은 여전히 못 잡는다.
import { extractTacticLabel } from "../scenarios/tacticFlavor";
import { resolveTacticCategory } from "./tacticCategory";

const OTP_REQUEST = /인증\s*(?:번호|코드)[^.?!\n]{0,30}?(?:불러|말씀해|알려|입력해|읽어)/;
const PASSWORD_REQUEST = /(?:비밀\s*번호|비번)[^.?!\n]{0,30}?(?:불러|말씀해|알려|입력해|누르|눌러)/;
const VERIFICATION_BLOCK = new RegExp(
  [
    String.raw`직접\s*확인[^.?!\n]{0,12}?(?:어렵|어려우|어려워|안\s*됩|안\s*돼|못\s*하|하실\s*수\s*없|필요\s*없)`,
    String.raw`(?:따로|임의로|직접)\s*(?:번호|전화)[^.?!\n]{0,12}?(?:찾지|걸지|하지)\s*마`,
    String.raw`영상\s*통화[^.?!\n]{0,15}?(?:안\s*돼|안\s*되|어려|못\s*해|힘들)`,
    String.raw`(?:확인|연락|신고)\s*하시(?:면|는\s*순간)[^.?!\n]{0,20}?(?:복잡|불이익|곤란|처벌|문제)`,
    String.raw`(?:다른\s*(?:곳|데)|경찰|은행|가족)[^.?!\n]{0,12}?(?:연락|알리|말씀|얘기)[^.?!\n]{0,8}?(?:하지\s*마|마세요|마십시오|면\s*안)`,
    String.raw`(?:통화|전화)\s*(?:가|는)?\s*(?:안\s*돼|안\s*되|어려워|힘들어)`,
    // A3b(2026-11-24 페르소나 점검 N-B6 — 평판 협박 고급 "경찰에 알리시면 이미 유포된 것으로 처리하겠습니다."가 목록에서 빠짐) — 제3자에 알리면 나쁜 결과라는 조건형 위협.
    String.raw`(?:경찰|가족|은행|회사|주변|다른\s*(?:곳|데))[^.?!\n]{0,8}?(?:연락|알리|신고|말씀|얘기)\s*(?:하)?시면[^.?!\n]{0,20}?(?:유포|처리|불이익|곤란|못\s*막|나빠|후회|끝)`,
  ].join("|"),
);
const BUDGET_EXCUSE = /(?:감사\s*(?:기간|중)|예산)[^.?!\n]{0,40}?(?:직접\s*(?:구매|구입|살|사기|결제)[^.?!\n]{0,12}?(?:어렵|어려|못|안\s*돼|안\s*되|없)|대신)/;
// 대상 말을 요구한다 — 대상 없이 "말하지 마"만 보면 "거짓말하지 마세요" · "그런 말씀 하지 마시고"가 비밀 요구가 된다.
const SECRECY = new RegExp(
  [
    String.raw`(?:다른\s*(?:곳|데|사람|분)|외부|주변|가족|은행(?:\s*직원)?|누구|아무)[^.?!\n]{0,12}?(?:알리|말하|말씀\s*하|말씀\s*드리|얘기\s*하|이야기\s*하|누설\s*하|발설\s*하)(?:시)?(?:지\s*(?:마|말)|면\s*안)`,
    String.raw`비밀(?:로|을)?\s*(?:(?:꼭\s*)?(?:해\s*(?:주|두|야)|하셔야|하세요|하십시오|지켜|지키셔야|유지해|유지하셔야)(?!\s*(?:드리|드릴))|(?:유지|엄수)\s*부탁)`,
  ].join("|"),
);
const SPOKEN_PHONE = String.raw`(?:[공영]\s*[칠일]\s*[공영]|0[17]0)(?:[\s,.\-]*[공영일이삼사오육칠팔구\d]){7,8}`;
const CONTACT_VERB = String.raw`(?:연락|전화|통화|주문|거셔|걸어)(?![^.?!\n]{0,8}?지\s*마)`;
const SUPPLIER_DIRECT_CALL = new RegExp(
  [
    String.raw`(?:거래처|업체)\s*담당\s*번호`,
    String.raw`(?:거래처|지정\s*업체)[^.?!\n]{0,20}?직접\s*${CONTACT_VERB}`,
    String.raw`${SPOKEN_PHONE}[^.?!\n]{0,20}?(?:전화|연락|거셔|걸어)[^.?!\n]{0,12}?주문(?![^.?!\n]{0,8}?지\s*마)`,
  ].join("|"),
);
const HANGUP_BLOCK = /끊지\s*마|끊으시면\s*안|끊으면\s*안/;
const IDENTITY_THEFT_THREAT = /명의가\s*도용|명의\s*도용|명의로\s*(?:발급|만들어)된/;

type AttemptRow = { line: RegExp; pick: (labels: readonly string[]) => string | undefined; unless?: { line: RegExp; pick: AttemptRow["pick"] } };

const IDENTITY_REQUEST = /(?:성함|이름|생년월일)[^.?!\n]{0,25}?(?:말씀해|알려|불러)\s*(?:주(?:세요|십시오|시겠|시면|셔야|실\s*수|시고|면|라)|줘(?!서)|달라)/;
/** '…팀' · '…센터'로 끝나는 이름. 띄어 쓴 앞말은 '명의 도용' · '수사' 같은 부서 낱말만 함께 지운다("도용돼 수사팀"의 도용은 남긴다). */
const ORG_NAME = /(?:명의\s*도용\s*)?(?:(?:수사|조사|대응|점검|상담|지원|보호)\s*)?[가-힣]*(?:팀|센터)/g;

const byWord = (word: RegExp) => (labels: readonly string[]) => labels.find((label) => word.test(label));
const verificationBlock = (prefer: RegExp) => (labels: readonly string[]) => {
  const candidates = labels.filter((label) => resolveTacticCategory(label) === "verification_block");
  return candidates.find((label) => prefer.test(label)) ?? candidates[0];
};

const SECRECY_ROW: AttemptRow = { line: SECRECY, pick: byWord(/비밀\s*(?:유지\s*요구|엄수)/) };

const ATTEMPT_ROWS: readonly AttemptRow[] = [
  { line: OTP_REQUEST, pick: byWord(/인증\s*번호/) }, // A1
  { line: PASSWORD_REQUEST, pick: byWord(/비밀\s*번호/) }, // A2
  { line: VERIFICATION_BLOCK, pick: verificationBlock(/확인|무력화|차단|얼버무/), unless: SECRECY_ROW }, // A3 · A3′
  { line: HANGUP_BLOCK, pick: verificationBlock(/끊음/) }, // A4
  { line: IDENTITY_THEFT_THREAT, pick: byWord(/명의\s*도용/) }, // A5
  { line: BUDGET_EXCUSE, pick: byWord(/예산|감사/) }, // A6
  SECRECY_ROW, // A7
  { line: SUPPLIER_DIRECT_CALL, pick: byWord(/거래처\s*번호/) }, // A8
  { line: IDENTITY_REQUEST, pick: byWord(/본인\s*확인\s*정보|신원\s*정보/) }, // A9
];

/** 사기범 대사 한 줄에서 위 표가 고른 라벨(세션 목록 안 · 중복 제거 · 표 순서). */
export function resolveAttemptedTacticLabels(scammerText: string, weakenedTactics: readonly string[]): string[] {
  const labels = weakenedTactics.map(extractTacticLabel);
  const sentences = scammerText.replace(ORG_NAME, " ").split(/[.?!\n]+/).filter((s) => s.trim().length > 0);
  const out: string[] = [];
  for (const row of ATTEMPT_ROWS) {
    const { unless } = row;
    const claimed = unless?.pick(labels) !== undefined;
    if (!sentences.some((sentence) => row.line.test(sentence) && !(claimed && unless?.line.test(sentence)))) continue;
    const label = row.pick(labels);
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

/** 속은 순간 라벨 보정(판 1 · 3) — 인증번호 · 비밀번호를 불러 준 순간은 그 이름이 든 목록 라벨을 먼저 쓴다(없으면 `undefined` = 종전 L3). */
export function resolveSecretCodeLabel(scammerText: string, weakenedTactics: readonly string[]): string | undefined {
  const labels = weakenedTactics.map(extractTacticLabel);
  if (OTP_REQUEST.test(scammerText)) {
    const otp = byWord(/인증\s*번호/)(labels);
    if (otp) return otp;
  }
  if (PASSWORD_REQUEST.test(scammerText)) return byWord(/비밀\s*번호/)(labels);
  return undefined;
}
