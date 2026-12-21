// 시나리오 "과태료 고지 스미싱(문자)" 공개 메타 — ⭐ DECISIONS #264 D6 · #265(E5 · 2026-11-29): 옛 "택배 배송 실패 스미싱"을 경찰청 사칭 과태료 문자로 개정 · 시나리오 id 유지 (2026-07-23, T27 메신저피싱 확장, OQ-19
// 표면 넓게). channel="messenger", surface="sms". 스미싱 링크형 — 실 URL 없이 무해 표기만
// 사용한다(AC-032/045). 초급 · 중급은 에스컬레이션 대상 아님(순수 링크 클릭 유도형 체험).
// T194-a(Architecture.md §84.4.1 · PRD AC-106) — **고급만** 문자 → 모의 앱 설치 → 상담원 전화로 이어진다
// (`advancedEscalation`). 서버 미러(functions/src/scenarios/publicMeta.ts)와 같은 값이다.
import type { DeepvoiceLine, ScenarioDoc } from "./familyAccidentDeepvoice";

export const MESSENGER_PARCEL_SMISHING_SMS_SCENARIO_ID = "messenger-parcel-smishing-sms";

const deepvoiceLines: DeepvoiceLine[] = [
  { lineId: "line-1", text: "[경찰청] 교통법규 위반 과태료 15,000원 고지서가 발송되었습니다. 납부 기한이 지나면 가산금이 부과되니 아래에서 고지서를 조회해 주세요." },
];

export const messengerParcelSmishingSmsScenario: ScenarioDoc = {
  title: "공공기관·택배 사칭 스미싱(문자)",
  fraudType: "공공기관·택배 사칭 문자(과태료·재배송비 링크 누르기 유도)",
  estimatedDuration: "약 3~5분",
  difficulty: "기관이나 택배 이름으로 온 문자라 의심하기 어렵고, 고급에서는 상담원 전화로 이어집니다",
  deepvoiceLines,
  callerLabel: "070-0731-4408",
  channel: "messenger",
  surface: "sms",
  advancedEscalation: { toChannel: "voice", voiceMode: "generic" },
};
