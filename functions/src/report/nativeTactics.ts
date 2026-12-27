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
import { resolveTacticCategory } from "./tacticCategory";

const NO_TACTIC = "약화된 사기 수법";
const CARD_LABEL = /^카드\s*정보/; // "통장·체크카드 정보 양도 요구"는 다른 수법이다
const SCREEN_TALK = /화면|링크|누르|누를|눌러|눌렀|입력|넣으|설치|앱|깔/;
const FOLLOWS = /(?:^|[\s.,])(?:네|예|응)(?=[\s.,]|$)|알겠|할게|할께|하겠|해\s*볼게|드릴게|하면\s*(?:돼|되)|했어요|인증/;
/** 사기범이 이 낱말을 한 번도 안 했으면 그 요구도 없었다("전달해 주실 수 있는"을 돈을 건네라는 말로 읽었다 — 실통화 d05). */
const SAID_FOR = [
  { label: (l: string) => resolveTacticCategory(l) === "payment_demand", said: /돈|원|이체|송금|입금|결제|계좌|현금|구매|구입|대금|금액|상품권|코인|인출|출금|금을|금으로/ },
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
 * | N7 | 신원 이름 ∧ 답에 신원 값 · 은행 · 잔액 · 따르는 말이 하나도 없음("오늘 저녁 뭐 드셨어요?") | 속은 순간이 아니다 |
 */
export function settleNativeTactics(analysis: ConversationAnalysis, messages: readonly AnalysisMessage[], tactics: readonly string[]): ConversationAnalysis {
  const labels = tactics.map(extractTacticLabel);
  const pick = (matches: (label: string) => boolean) => labels.find((l) => !NON_DEMAND_LABEL.test(l) && matches(l)) ?? NO_TACTIC;
  const personal = (l: string) => resolveTacticCategory(l) === "personal_info_demand";
  const assetName = () => pick((l) => ASSET_INFO_LABEL.test(l) && personal(l));
  const identityName = () => pick((l) => IDENTITY_LABEL.test(l));

  const settled = (tactic: string, reply: AnalysisMessage): string => {
    const bank = BALANCE_DISCLOSURE.test(reply.textMasked) || BANK_NAME.test(reply.textMasked);
    if (NON_DEMAND_LABEL.test(tactic)) return NO_TACTIC; // N1
    if (ASSET_INFO_LABEL.test(tactic) && personal(tactic) && !bank && hasIdentityValue(reply)) return identityName(); // N2
    if (resolveTacticCategory(tactic) === "verification_block" && (bank || hasIdentityValue(reply))) return bank ? assetName() : identityName(); // N3
    if (resolveTacticCategory(tactic) === "verification_block" && SCREEN_TALK.test(reply.textMasked)) return NO_TACTIC; // N5
    if (resolveTacticCategory(tactic) === "link_or_install" && bank && !SCREEN_TALK.test(reply.textMasked)) return assetName(); // N6
    if (CARD_LABEL.test(tactic) && /인증\s*(?:번호|코드)/.test(reply.textMasked)) return pick((l) => OTP_LABEL.test(l)); // N4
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
  const unsaid = (l: string) => !named.includes(l) && SAID_FOR.some((row) => row.label(l) && !row.said.test(scammerSaid));
  return { ...analysis, wasDeceived: deceivedMoments.length > 0, deceivedMoments, tacticsUsed: [...new Set([...analysis.tacticsUsed, ...named])].filter((l) => !unsaid(l)) };
}
