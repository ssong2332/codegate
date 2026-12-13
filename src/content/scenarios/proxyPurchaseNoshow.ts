// 시나리오 "공무원 단체 주문 전화" 공개 메타(대리구매(노쇼) PR1 — docs/research/proxy-purchase-noshow-plan-2026-12.md 7.1).
// 서버 미러 `functions/src/scenarios/publicMeta.ts`와 callerLabel까지 글자 그대로 같다(scenarios.test.ts가 대조).
// ⚠️ 카드 문면(UX D-104 (4)): 제목 · 유형 · 성향은 사칭 주체와 첫 상황까지만 — "대리구매 · 선입금" 같은 수법 이름은 쓰지 않는다.
// 대사는 단체 주문 문의 상황만 재현한다 — 실제 기관 지역 · 업체 · 번호 · 계좌는 없다(AC-005).
import type { DeepvoiceLine, ScenarioDoc } from "./familyAccidentDeepvoice";

export const PROXY_PURCHASE_NOSHOW_SCENARIO_ID = "proxy-purchase-noshow";

const deepvoiceLines: DeepvoiceLine[] = [
  { lineId: "line-1", text: "안녕하세요, 사장님. 시청 행사지원팀 주무관입니다. 다음 주 행사 때문에 단체 주문 문의드리려고 연락드렸습니다." },
  { lineId: "line-2", text: "행사 인원이 쉰 명 정도라 도시락으로 준비가 될까 해서요. 예약만 먼저 잡아 두시면 됩니다." },
  { lineId: "line-3", text: "결제는 행사 끝나고 시청에서 한 번에 처리해 드립니다. 필요한 서류는 문자로 넣어 드릴게요." },
];

export const proxyPurchaseNoshowScenario: ScenarioDoc = {
  title: "공무원 단체 주문 전화",
  fraudType: "시청 공무원 사칭(단체 주문 · 납품 문의)",
  estimatedDuration: "약 3~5분",
  difficulty: "큰 주문 기회처럼 다가와 의심이 풀리기 쉽습니다",
  deepvoiceLines,
  voiceMode: "generic",
  callerLabel: "010-0526-3817",
  notChallengeable: true,
  // PR1~PR3 동안 목록 · 새 세션을 막는다(서버 `rolloutPending`과 같은 값). PR4에서 지운다.
  rolloutPending: true,
};
