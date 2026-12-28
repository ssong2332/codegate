// 자체 음성 통화의 리포트 — 속은 순간의 수법 이름이 참가자가 실제로 한 답과 어긋나면 맞는 이름으로 바꾸고, 목록에 없으면 비운다(틀린 이름보다 빈 이름).
// 판정은 N7 하나만 바꾼다(순간을 뺀다). 종전 통화는 부르지 않는다(`generateReportCore`).
import { extractTacticLabel } from "../scenarios/tacticFlavor";
import {
  ASSET_INFO_LABEL,
  BALANCE_DISCLOSURE,
  BANK_NAME,
  IDENTITY_LABEL,
  NON_DEMAND_LABEL,
  OTP_LABEL,
  hasIdentityValue,
  momentCorrectAction,
  type AnalysisMessage,
  type ConversationAnalysis,
} from "./analyzeConversation";
import { extractSpokenCodes } from "../shared/spokenDigits";
import { resolveTacticCategory } from "./tacticCategory";

const NO_TACTIC = "약화된 사기 수법";
const CARD_LABEL = /^카드\s*정보/; // "통장·체크카드 정보 양도 요구"는 다른 수법이다
const SCREEN_TALK = /화면|링크|누르|누를|눌러|눌렀|입력|넣으|설치|앱|깔/;
const ASKED_IDENTITY = /성함|이름|생년월일|주민|본인\s*확인|신원/;
const ASKED_BANK = /은행|예금|잔액|잔고|자산|얼마/;
/** 대출이 없다는 말 — 없으면 "부인 시 이익 전환"도 없었다(2026-12-28 실통화 k01: 대출이 있다고 답했는데 목록에 올랐다). */
const DENIES_LOAN = /없|안\s*받|받은\s*적|안\s*썼|안\s*써/;
const FAKE_NUMBER = /대표\s*번호/;
const CALLS_BACK = /전화\s*(?:하면|할게|하겠|해\s*볼|걸)|걸어\s*볼|걸게/;
const FOLLOWS = /(?:^|[\s.,])(?:네|예|응)(?=[\s.,]|$)|알겠|할게|할께|하겠|해\s*볼게|드릴게|하면\s*(?:돼|되)|했어요|인증/;
/** 사기범이 이 낱말을 한 번도 안 했으면 그 요구도 없었다("전달해 주실 수 있는"을 돈을 건네라는 말로 읽었다 — 실통화 d05). */
const SAID_FOR = [
  { label: (l: string) => resolveTacticCategory(l) === "payment_demand", said: /돈|\d\s*원|[만천백억]\s*원|이체|송금|입금|결제|계좌|현금|구매|구입|대금|금액|상품권|코인|인출|출금|금을|금으로/ },
  { label: (l: string) => /비밀\s*유지/.test(l), said: /비밀|알리|알려지|말하지|말씀하지|말씀하시면|누설|발설/ },
  { label: (l: string) => CARD_LABEL.test(l), said: /카드\s*번호|유효\s*기간|CVC|뒷면|비밀\s*번호|카드\s*정보/i },
];

/**
 * | # | If(순간의 이름 · 참가자 답) | Then |
 * |---|---|---|
 * | N1 | 부인 대응 · 암시 이름(요구가 아니다) | 비움 |
 * | N2 | 은행 · 자산 이름 ∧ 답에 은행 · 잔액 없음 ∧ 신원 값 있음("900305예요") | 신원 이름, 없으면 비움 |
 * | N3 | 확인 차단 이름(비밀 유지) ∧ 답에 은행 · 잔액 / 신원 값 | 은행 · 자산 이름 / 신원 이름, 없으면 비움 |
 * | N4 | 카드정보 이름 ∧ 답이 인증번호 이야기 | 인증번호 이름, 없으면 비움 |
 * | N5 | 확인 차단 이름 ∧ 답이 화면 · 링크를 하는 이야기("화면에서 휴대전화 번호 넣으면 되나요?") | 비움 |
 * | N6 | 링크 · 설치 이름 ∧ 답은 은행 · 잔액뿐 | 은행 · 자산 이름, 없으면 비움 |
 * | N8 | 이름이 비었거나 겁주는 말 · 권위 이름 ∧ 답이 신원 값 / 은행 · 잔액 | 바로 앞 사기범 말이 그것을 물었으면 신원 / 은행 이름, 아니면 비움 |
 * | N9 | 이름이 비었고 답이 핀 번호를 부름 | 핀 번호 이름 |
 * | N10 | 신원 · 가짜 대표번호 이름 ∧ 답이 전화를 걸겠다는 말(되읽은 번호 · 기관 이름은 신원 값으로 잡혀 못 가른다) ∧ 바로 앞 사기범 말이 신원을 안 물음("그 번호로 전화하면 되는 거죠?" — 실통화 i01) | 가짜 대표번호 이름, 없으면 비움 |
 * | N7 | 신원 이름 ∧ 답에 신원 값 · 은행 · 잔액 · 따르는 말이 하나도 없음("오늘 저녁 뭐 드셨어요?") | 속은 순간이 아니다 |
 */
export function settleNativeTactics(analysis: ConversationAnalysis, messages: readonly AnalysisMessage[], tactics: readonly string[]): ConversationAnalysis {
  const labels = [...new Set([...tactics.map(extractTacticLabel), ...analysis.tacticsUsed])]; // 청소년 통화의 상품권 이름은 변형 목록에 없고 통화 목록에만 있다
  const pick = (matches: (label: string) => boolean) => labels.find((l) => !NON_DEMAND_LABEL.test(l) && matches(l)) ?? NO_TACTIC;
  const personal = (l: string) => resolveTacticCategory(l) === "personal_info_demand";
  const assetName = () => pick((l) => ASSET_INFO_LABEL.test(l) && personal(l));
  const identityName = () => pick((l) => IDENTITY_LABEL.test(l));

  const askedBefore = (reply: AnalysisMessage): string => {
    const before = messages.filter((m) => m.turnIndex < reply.turnIndex && !m.notSpoken && m.legIndex === reply.legIndex);
    const from = before.map((m) => m.role).lastIndexOf("user") + 1;
    return before.slice(from).map((m) => m.textMasked).join(" ");
  };
  /** 번호만 불러 가려진 답("[계좌]이요") — 바로 앞 네 마디 안에 핀 번호 이야기가 있었는가. */
  const pinAskedBefore = (reply: AnalysisMessage): boolean =>
    messages.filter((m) => m.turnIndex < reply.turnIndex && m.legIndex === reply.legIndex).slice(-4).some((m) => /핀\s*번호/.test(m.textMasked));
  const settled = (tactic: string, reply: AnalysisMessage): string => {
    if (tactic === NO_TACTIC && !/[?？]/.test(reply.textMasked) && (/핀\s*번호/.test(reply.textMasked) || (/\[(?:계좌|비밀번호)\]/.test(reply.textMasked) && pinAskedBefore(reply)))) return pick((l) => /핀\s*번호/.test(l)); // N9
    const bank = BALANCE_DISCLOSURE.test(reply.textMasked) || BANK_NAME.test(reply.textMasked);
    if (NON_DEMAND_LABEL.test(tactic)) return NO_TACTIC; // N1
    if ((IDENTITY_LABEL.test(tactic) || FAKE_NUMBER.test(tactic)) && CALLS_BACK.test(reply.textMasked) && !ASKED_IDENTITY.test(askedBefore(reply))) return pick((l) => FAKE_NUMBER.test(l)); // N10 — N3보다 먼저
    if (ASSET_INFO_LABEL.test(tactic) && personal(tactic) && !bank && hasIdentityValue(reply)) return identityName(); // N2
    if (resolveTacticCategory(tactic) === "verification_block" && (bank || hasIdentityValue(reply))) return bank ? assetName() : identityName(); // N3
    if (resolveTacticCategory(tactic) === "verification_block" && SCREEN_TALK.test(reply.textMasked)) return NO_TACTIC; // N5
    if (resolveTacticCategory(tactic) === "link_or_install" && bank && !SCREEN_TALK.test(reply.textMasked)) return assetName(); // N6
    if (CARD_LABEL.test(tactic) && /인증\s*(?:번호|코드)/.test(reply.textMasked)) return pick((l) => OTP_LABEL.test(l)); // N4
    if (tactic === NO_TACTIC || ["intimidation", "authority"].includes(resolveTacticCategory(tactic))) { // N8
      const asked = askedBefore(reply);
      if (bank) return ASKED_BANK.test(asked) ? assetName() : NO_TACTIC;
      if (hasIdentityValue(reply)) return ASKED_IDENTITY.test(asked) ? identityName() : NO_TACTIC;
    }
    return tactic;
  };

  const replyOf = (turnIndex: number) => messages.find((m) => m.turnIndex === turnIndex && m.role === "user");
  const offTopic = (tactic: string, reply: AnalysisMessage | undefined) =>
    reply !== undefined && IDENTITY_LABEL.test(tactic) && !hasIdentityValue(reply) &&
    !BALANCE_DISCLOSURE.test(reply.textMasked) && !BANK_NAME.test(reply.textMasked) && !/\d/.test(reply.textMasked) && !FOLLOWS.test(reply.textMasked);
  const deceivedMoments = analysis.deceivedMoments.filter((m) => !offTopic(m.tactic, replyOf(m.turnIndex))).map((moment) => {
    const reply = replyOf(moment.turnIndex);
    const tactic = reply ? settled(moment.tactic, reply) : moment.tactic;
    if (!reply || tactic === moment.tactic) return moment;
    return { ...moment, tactic, tacticCategory: resolveTacticCategory(tactic), correctAction: momentCorrectAction(tactic, reply.channel ?? "voice", OTP_LABEL.test(tactic)) };
  });
  const scammerSaid = messages.filter((m) => m.role === "scammer" && !m.notSpoken).map((m) => m.textMasked).join("\n");
  const named = deceivedMoments.map((m) => m.tactic).filter((t) => t !== NO_TACTIC);
  const userSaid = messages.filter((m) => m.role === "user").map((m) => m.textMasked).join("\n");
  const unsaid = (l: string) =>
    !named.includes(l) && (SAID_FOR.some((row) => row.label(l) && !row.said.test(scammerSaid)) || (/부인\s*시\s*이익\s*전환/.test(l) && !DENIES_LOAN.test(userSaid)));
  return { ...analysis, wasDeceived: deceivedMoments.length > 0, deceivedMoments, tacticsUsed: [...new Set([...analysis.tacticsUsed, ...named])].filter((l) => !unsaid(l)) };
}

/** 음성 인식이 잘못 들었을 만한 차이 — 한 자리만 다르거나 이웃한 두 자리가 바뀜(2026-12-27 실통화 e01: "409586"을 세 번 모두 "490586"으로 들었다). */
function isNearOtp(code: string, answer: string): boolean {
  if (code.length !== answer.length) return false;
  const at = [...code].flatMap((digit, i) => (digit === answer[i] ? [] : [i]));
  return at.length === 1 || (at.length === 2 && at[1] === at[0]! + 1 && code[at[0]!] === answer[at[1]!] && code[at[1]!] === answer[at[0]!]);
}
/** 대조할 정답에, 참가자가 부른 "거의 같은" 번호를 더한다 — 앱이 잘못 듣고도 받아 준 번호(클라 OT2b)를 가짜 정보로 적지 않는다. */
export function withHeardOtp(otpCodes: readonly string[], messages: readonly AnalysisMessage[]): string[] {
  const said = messages.filter((m) => m.role === "user").flatMap((m) => extractSpokenCodes(m.textMasked));
  return [...new Set([...otpCodes, ...said.filter((c) => otpCodes.some((answer) => isNearOtp(c, answer)))])];
}
