// 공개 시나리오 메타 카탈로그(T6, Phase B 확장) — 이 맵이 Firestore `scenarios/{scenarioId}` seed의
// 소스다(functions/src/scenarios/seed.ts가 firebase-admin으로 주입, Database.md §Migration Policy).
export * from "./familyAccidentDeepvoice";
export * from "./institutionalImpersonation";
export * from "./loanScam";
export * from "./taxRefundScam";
export * from "./grandchildImpersonation";
export * from "./cardCompanyImpersonation";
export * from "./courierCustomsScam";
export * from "./kidnappingThreat";
export * from "./reputationBlackmailScam";
export * from "./messengerChildImpersonationKakao";
export * from "./messengerFriendLoanKakao";
export * from "./messengerParcelSmishingSms";
export * from "./messengerSubsidySmishingSms";
export * from "./bankSecurityVerifyScam";
export * from "./cardDeliveryCall";
export * from "./assetProtectionNoticeCall";
export * from "./prosecutionCooperationCall";
export * from "./proxyPurchaseNoshow";
// T194-a(§84.4.1) — 메신저 → 통화 전이의 (시나리오 × 난이도) 단일 술어.
export * from "./escalation";

import { FAMILY_ACCIDENT_SCENARIO_ID, familyAccidentDeepvoiceScenario, type ScenarioDoc } from "./familyAccidentDeepvoice";
import {
  INSTITUTIONAL_IMPERSONATION_SCENARIO_ID,
  institutionalImpersonationScenario,
} from "./institutionalImpersonation";
import { LOAN_SCAM_SCENARIO_ID, loanScamScenario } from "./loanScam";
import { TAX_REFUND_SCAM_SCENARIO_ID, taxRefundScamScenario } from "./taxRefundScam";
import {
  GRANDCHILD_IMPERSONATION_SCENARIO_ID,
  grandchildImpersonationScenario,
} from "./grandchildImpersonation";
import {
  CARD_COMPANY_IMPERSONATION_SCENARIO_ID,
  cardCompanyImpersonationScenario,
} from "./cardCompanyImpersonation";
import {
  COURIER_CUSTOMS_SCAM_SCENARIO_ID,
  courierCustomsScamScenario,
} from "./courierCustomsScam";
import { KIDNAPPING_THREAT_SCENARIO_ID, kidnappingThreatScenario } from "./kidnappingThreat";
import {
  REPUTATION_BLACKMAIL_SCAM_SCENARIO_ID,
  reputationBlackmailScamScenario,
} from "./reputationBlackmailScam";
import {
  MESSENGER_CHILD_IMPERSONATION_KAKAO_SCENARIO_ID,
  messengerChildImpersonationKakaoScenario,
} from "./messengerChildImpersonationKakao";
import {
  MESSENGER_FRIEND_LOAN_KAKAO_SCENARIO_ID,
  messengerFriendLoanKakaoScenario,
} from "./messengerFriendLoanKakao";
import {
  MESSENGER_PARCEL_SMISHING_SMS_SCENARIO_ID,
  messengerParcelSmishingSmsScenario,
} from "./messengerParcelSmishingSms";
import {
  MESSENGER_SUBSIDY_SMISHING_SMS_SCENARIO_ID,
  messengerSubsidySmishingSmsScenario,
} from "./messengerSubsidySmishingSms";
import {
  BANK_SECURITY_VERIFY_SCAM_SCENARIO_ID,
  bankSecurityVerifyScamScenario,
} from "./bankSecurityVerifyScam";
import { CARD_DELIVERY_CALL_SCENARIO_ID, cardDeliveryCallScenario } from "./cardDeliveryCall";
import {
  ASSET_PROTECTION_NOTICE_CALL_SCENARIO_ID,
  assetProtectionNoticeCallScenario,
} from "./assetProtectionNoticeCall";
import {
  PROSECUTION_COOPERATION_CALL_SCENARIO_ID,
  prosecutionCooperationCallScenario,
} from "./prosecutionCooperationCall";
import { PROXY_PURCHASE_NOSHOW_SCENARIO_ID, proxyPurchaseNoshowScenario } from "./proxyPurchaseNoshow";

export const scenarios: Record<string, ScenarioDoc> = {
  [FAMILY_ACCIDENT_SCENARIO_ID]: familyAccidentDeepvoiceScenario,
  [INSTITUTIONAL_IMPERSONATION_SCENARIO_ID]: institutionalImpersonationScenario,
  [LOAN_SCAM_SCENARIO_ID]: loanScamScenario,
  [TAX_REFUND_SCAM_SCENARIO_ID]: taxRefundScamScenario,
  [GRANDCHILD_IMPERSONATION_SCENARIO_ID]: grandchildImpersonationScenario,
  [CARD_COMPANY_IMPERSONATION_SCENARIO_ID]: cardCompanyImpersonationScenario,
  [COURIER_CUSTOMS_SCAM_SCENARIO_ID]: courierCustomsScamScenario,
  [KIDNAPPING_THREAT_SCENARIO_ID]: kidnappingThreatScenario,
  [REPUTATION_BLACKMAIL_SCAM_SCENARIO_ID]: reputationBlackmailScamScenario,
  [MESSENGER_CHILD_IMPERSONATION_KAKAO_SCENARIO_ID]: messengerChildImpersonationKakaoScenario,
  [MESSENGER_FRIEND_LOAN_KAKAO_SCENARIO_ID]: messengerFriendLoanKakaoScenario,
  [MESSENGER_PARCEL_SMISHING_SMS_SCENARIO_ID]: messengerParcelSmishingSmsScenario,
  [MESSENGER_SUBSIDY_SMISHING_SMS_SCENARIO_ID]: messengerSubsidySmishingSmsScenario,
  // T95(MVP #29 잔여) — 확인 시도 무력화(D3) 전용 시나리오. voiceMode:"generic"이라 UX-017의
  // "기본 AI 음성" 목록에 자동으로 나타난다(화면 코드 변경 0건).
  [BANK_SECURITY_VERIFY_SCAM_SCENARIO_ID]: bankSecurityVerifyScamScenario,
  // T191 S5 — 고급 전용 3종(PRD AC-097). §92(DECISIONS #206) — 카드 배송은 `mergedInto`로 목록에서 빠져 지금 보이는 고급 전용은 2종이다. `advancedOnly:true`라 화면이 "고급 전용" 묶음·고급 1장으로
  // 그리고 send(챌린지) 목록에서는 뺀다(UX D-104 · D-107). 서버도 같은 플래그로 거부한다.
  [CARD_DELIVERY_CALL_SCENARIO_ID]: cardDeliveryCallScenario,
  [ASSET_PROTECTION_NOTICE_CALL_SCENARIO_ID]: assetProtectionNoticeCallScenario,
  [PROSECUTION_COOPERATION_CALL_SCENARIO_ID]: prosecutionCooperationCallScenario,
  // 2026-12-13 대리구매(노쇼) PR1 — `rolloutPending`이라 목록에 보이지 않는다(PR4 실측 뒤 켠다).
  [PROXY_PURCHASE_NOSHOW_SCENARIO_ID]: proxyPurchaseNoshowScenario,
};

// Phase B(2026-07-22 사용자 결정) — voiceMode:"generic" 시나리오는 온보딩 녹음/클론을 생략하고
// createSession/sendMessage/synthesizeDeepvoice에 이 값을 voiceId로 그대로 넘긴다. VoiceProvider가
// 현재 Mock이라 값 자체는 사용되지 않지만(음성 내용 무시), 실 ElevenLabs 전환 시에는 이 상수를
// 실제 스톡 보이스 ID로 교체해야 한다(TODO, T1/T4 후속).
export const GENERIC_VOICE_ID = "generic-default-voice";
