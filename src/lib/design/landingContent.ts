// 첫 화면 긴 랜딩(상품 페이지형 시안 · 2026-12-07) — 섹션 문구 · 숫자 띠 카운트업 값 · 시나리오 유형 카드.
// 순수 모듈(React import 0) — 화면과 시험이 같은 글자를 읽는다.
// ⛔ 숫자 띠는 DAMAGE_STAT_TEXT(designCopy.ts · 사용자 확정 원문)의 두 값만 쓴다 — 다른 수치 추가 금지.
// ⛔ 공포 조장 · 과신 문구 금지("당신도 당합니다" · "이제 안전"). 실존 민간 상호 금지 — 공공기관은 일반 명칭만.

/** 숫자 띠 — 카운트업 끝값(억 원 단위 · 건). 최종 표기는 아래 포맷 함수로 원문 글자와 같아진다(시험이 확인). */
export const DAMAGE_AMOUNT_EOK = 11330;
export const DAMAGE_CASES = 21588;

/** 억 단위 정수 → "1조 1,330억 원" 꼴(1만 억 미만이면 "n억 원"). */
export function formatEokWon(eok: number): string {
  const n = Math.max(0, Math.round(eok));
  const jo = Math.floor(n / 10000);
  const rest = (n % 10000).toLocaleString("ko-KR");
  return jo > 0 ? `${jo}조 ${rest}억 원` : `${rest}억 원`;
}

export function formatCases(cases: number): string {
  return `${Math.max(0, Math.round(cases)).toLocaleString("ko-KR")}건`;
}

export const LANDING_COPY = {
  heroTitle: ["사기 전화,", "끊고 나오는 연습"],
  /** 넓은 화면의 제목 아래에만. */
  heroBody: "AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다. 끝나면 막아낸 수법과 속을 뻔한 순간을 짚어 드려요.",
  /** 장면의 낭독 설명(그림은 모두 장식). */
  heroScene:
    "예시 장면: 02-0678-2718에서 온 전화가 “지금 통화를 끊지 말고 계속 진행해 주십시오.”라고 말합니다. 끊으면 휴대폰이 문짝처럼 열리고, 문짝 안쪽은 누름대가 달린 비상문입니다. 문 위 표지판에 통화 종료라고 뜹니다. 비상구 표지의 사람이 그 문으로 뛰어나옵니다.",
  heroFact: "AI가 사기범 역할을 맡습니다",
  statHeading: "피해는 지금도 이어지고 있습니다",
  statAmountLabel: "보이스피싱 피해액",
  statCasesLabel: "피해 건수",
  statPeriod: "2025년 1~11월",
  statNote: "수법은 대개 비슷하게 흘러갑니다. 한 번 겪어 보면 다음에 알아차리는 데 도움이 됩니다.",
  stepsHeading: "이렇게 진행됩니다",
  typesHeading: "이런 수법을 체험합니다",
  typesNote: "실제 피해 사례에서 자주 쓰이는 흐름을 바탕으로 만들었습니다.",
  safeHeading: "안심하고 해 보세요",
  finalHeading: ["사기 전화,", "미리 한 번 받아 보세요"],
  finalCta: "훈련 시작하기",
  faqLink: "자주 묻는 질문",
} as const;

/** 섹션 3 — 어떻게 하나 3단계. */
export const LANDING_FLOW_STEPS = [
  {
    title: "전화가 걸려 옵니다",
    body: "AI가 사기범 역할을 맡아 앱 화면 안에서 전화를 걸고 문자를 보냅니다.",
  },
  {
    title: "실제처럼 대응해 보세요",
    body: "평소처럼 말하고, 화면을 누르고, 이상하면 끊어도 됩니다.",
  },
  {
    title: "속을 뻔한 순간을 짚어 드립니다",
    body: "끝나면 막아낸 수법과 속을 뻔한 순간을 해설과 함께 보여 드립니다.",
  },
] as const;

/** 섹션 4 — 시나리오 유형 카드. `scenarioIds`는 실제 시나리오(src/content/scenarios)에 있는 것만(시험이 확인). */
export const LANDING_SCENARIO_TYPES = [
  {
    icon: "list",
    title: "수사기관 · 금융당국 사칭",
    body: "사건에 연루됐다며 돈을 옮기라고 하거나, 환급금을 준다며 정보를 묻습니다.",
    scenarioIds: ["institutional-impersonation", "prosecution-cooperation-call", "asset-protection-notice-call", "tax-refund-scam"],
  },
  {
    icon: "user",
    title: "가족 · 지인 사칭",
    body: "가족 목소리를 흉내 내거나, 메신저로 급히 돈을 보내 달라고 합니다.",
    scenarioIds: ["family-accident-deepvoice", "grandchild-impersonation", "messenger-child-impersonation-kakao", "messenger-friend-loan-kakao"],
  },
  {
    icon: "lock",
    title: "카드사 · 은행 · 대출 사칭",
    body: "부정결제를 막아 준다거나 낮은 이자로 바꿔 준다며 앱 설치나 이체를 요구합니다.",
    scenarioIds: ["card-company-impersonation", "bank-security-verify-scam", "loan-refinance-scam"],
  },
  {
    icon: "chat",
    title: "문자 속 링크",
    body: "과태료 · 지원금 · 택배 안내처럼 보이는 문자로 링크를 누르게 합니다.",
    scenarioIds: ["messenger-parcel-smishing-sms", "messenger-subsidy-smishing-sms", "courier-customs-scam"],
  },
  {
    icon: "alert",
    title: "협박형 전화",
    body: "겁을 주며 생각할 틈 없이 돈을 보내라고 몰아붙입니다.",
    scenarioIds: ["kidnapping-threat", "reputation-blackmail-scam"],
  },
] as const;

/** 섹션 6 — 안심 문구. 개인정보처리방침(src/lib/legal/legalContent.ts)에 적힌 사실만. */
export const LANDING_SAFETY_POINTS = [
  "연습용입니다. 실제 돈은 오가지 않습니다.",
  "진짜 전화 · 문자는 오지 않습니다. 모든 체험은 앱 화면 안에서 일어납니다.",
  "목소리 녹음 파일은 해당 훈련이 끝나면 바로 삭제합니다.",
  "훈련 기록은 '내 정보' 화면에서 언제든 직접 삭제할 수 있습니다.",
  "만 14세 이상만 이용할 수 있습니다.",
] as const;
