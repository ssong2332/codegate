// §118(DECISIONS #233) — 사기범 대사·프롬프트가 쓰는 **가상 고유명 정본**. "OO" 가림 표시는 음성으로 "오오"라고 들려 몰입을 깨므로,
// 실존과 겹치지 않는 이름 1벌씩을 쓴다. 허용은 **정확 일치 닫힌 열거**다(`__tests__/harmlessnessPatterns.ts` `FICTIONAL_INSTITUTION_NAMES`).
// ⛔ 늘리거나 바꿀 때: 실존 기관 · 인물과 겹치지 않음을 웹 검색으로 확인해 docs/Architecture.md §118 표에 남기고 `caseRecordDocument.test.ts`의 역검증 표를 함께 갱신한다.

/**
 * §109 — 사건 기록 열람본 · 통화 사기범 공통 이름(문서와 통화가 어긋나면 그것이 곧 가짜 신호).
 * ⭐ DECISIONS #264 개정(2026-11-29 · 판정표 PN — docs/research/scenario-relevance-2026-11-27.md 11절) — 검찰청 폐지(2026-10-02) 반영:
 * | 칸 | 값 | 판정 |
 * |---|---|---|
 * | office | 중대범죄수사청 | PN1 공공기관 일반 명칭 = 실제 이름(본청 · 지방청 이름은 쓰지 않는다 — PN3) |
 * | department | 명의도용수사팀 | PN3 팀 = 가상. 웹 검색 2026-11-29 "명의도용수사팀" — 실존 부서 겹침 0 |
 * | teamLead | 윤서진 (수사팀장) | PN6 검사 → 수사팀장(사용자 결정) · 이름 = 가상(종전 값) |
 * | investigator | 정하람 (수사관) | PN4 이름 = 가상(종전 값) |
 */
export const CASE_RECORD_NAMES = {
  office: "중대범죄수사청",
  department: "명의도용수사팀",
  teamLead: "윤서진",
  investigator: "정하람",
} as const;

/** §118 — 금융감독원 사칭(기관 사칭 시나리오). "금융감독원"은 사칭 대상으로 실존명을 쓰는 것이 콘텐츠다(PRD) · 팀 · 이름만 가상이다. */
export const FSS_CALLER_NAMES = {
  team: "계좌안전점검팀",
  investigator: "권도하",
} as const;

/** §118 — 자산 보호 안내 시나리오의 가상 센터 이름(통화 사기범이 밝히는 소속). */
export const ASSET_PROTECTION_CENTER_NAME = "새빛자산보호센터";

/**
 * 카드사 고급 재구성(2026-11-01 · 설계 `docs/research/card-company-advanced-redesign-2026-11-01.md` D1 · D2 · 메인 "권고대로").
 * | 이름 | 확인 |
 * |---|---|
 * | 윤슬카드 | 웹 검색 2026-11-01 "윤슬카드" · "윤슬카드 신용카드 고객센터" — 실존 카드사 · 카드 상품 겹침 0. 기각 후보: "가온카드"(KB국민카드 실존 상품) · "단비카드"(삼성카드 제휴 상품 "단비교육") |
 * | 금융감독원 | DECISIONS #264 개정 판정표 PN9(2026-11-29) — 공공기관 일반 명칭은 실제 이름(종전 일반 명사 "금융감독기관"을 되돌림). 팀 · 담당자는 §118 `FSS_CALLER_NAMES` 재사용 |
 */
export const CARD_REBUILD_NAMES = {
  cardCompany: "윤슬카드",
  supervisor: "금융감독원",
} as const;

/**
 * E6 연쇄 기관 사칭(DECISIONS #267 · 기관 사칭 고급 `fv-j7cr`). 기관 일반 명칭(주민센터 · 신용정보원)은 PN1 실제 · 팀 · 사람은 가상(PN3 · PN4).
 * | 칸 | 값 | 확인 |
 * |---|---|---|
 * | centerStaff | 한소율 (주무관) | 사람 이름 = 가상 |
 * | creditTeam | 명의보호상담팀 | 웹 검색 2026-11-30 `신용정보원 "명의보호상담팀"` — 실존 부서 겹침 0 |
 * | creditAgent | 서예린 (상담원) | 사람 이름 = 가상 |
 * 주민센터 · 신용정보원은 `REAL_WORLD_INSTITUTION_NAMES`에 없어 무해성 검사에 원래 걸리지 않는다(중대범죄수사청과 같다 — 허용 목록에 넣지 않는다).
 */
export const CHAIN_IMPERSONATION_NAMES = {
  center: "주민센터",
  centerStaff: "한소율",
  creditAgency: "신용정보원",
  creditTeam: "명의보호상담팀",
  creditAgent: "서예린",
} as const;

/**
 * 2026-12-13 대리구매(노쇼) PR1(docs/research/proxy-purchase-noshow-plan-2026-12.md 7.2) — 사람 · 업체 이름은 전부 가상(PN3 · PN4). "시청"은 일반 명칭(PN1)이라 지역 없이 쓴다.
 * | 칸 | 값 | 확인 |
 * |---|---|---|
 * | supplier | 세움유통 | 웹 검색 2026-12-13 "세움유통" 정확 일치 0 — "세움"(주식회사 세움 창원 · 세움 안성 식품 · 세움 광진구 폐업)은 있으나 상호가 다르다. 겹치면 대체 후보 순서 도담유통 → 바름상사 |
 * | official · supplierStaff · accountHolder | 강태민 · 오세진 · 문태호 | 사람 이름 = 가상 · git grep 겹침 0(2026-12-13) |
 */
export const PROXY_PURCHASE_NAMES = {
  agency: "시청",
  team: "행사지원팀",
  official: "강태민",
  supplier: "세움유통",
  supplierStaff: "오세진",
  accountHolder: "문태호",
} as const;

/**
 * ⭐ 2026-12-04(사용자 실기 신고 "성별이 다른 두 사람이 같은 이름" · 사용자 결정) — C6 후속 통화의 자산 보관 담당 직원 이름. 사람 이름 = 가상(PN4).
 * 앞 통화 인물(정하람 · 윤서진 · 권도하)과 겹치지 않는다(`flowVariants.ts` `staffIdentity`).
 */
export const CUSTODY_STAFF_NAME = "백지안";
