// ⭐ 2026-11-08 웹 안의 웹 PR-2(사용자 승인 계획 · 시안 2절 · 4절 · 5절) — 가짜 사이트 랜딩의 **사이트 계열 데이터**.
//
// 지금은 랜딩 35종이 모두 `LANDING_PAGE_TOKENS` 한 벌(남색 머리띠 · 회색 버튼)이다. 이 모듈은 랜딩마다 그 사이트가 속한 계열
// (금 거래소 · 내 은행 · 기관 · 기관형 이체 · 환급 · 택배 · 상품권 · 대출 · 송금 요청 · 앱 설치)과 계열의 색 · 로고 모양 · 꼬리말 값을 정한다.
// ⛔ 값만 둔다(컴포넌트 0). 화면에 입히는 것은 PR-3(구매형) · PR-4(안내형)다. `LANDING_PAGE_TOKENS`는 지우지 않고 기본(폴백)으로 남는다.
// ⛔ 꼬리말 값은 실재 사업자와 겹칠 수 없는 임의 값이다(사용자 결정 O5 · 시안 4절 판정표 — `siteSkins.test.ts`가 규칙마다 단언 · 역검증):
//    사업자등록번호 = 앞 3자리 101 미만 · 가운데 00 · 끝자리 검증식 불일치 / 전화 = 지역번호 뒤 국번 첫 자리 0(`inCallSms.ts` 규칙) ·
//    저장소의 다른 번호와 겹치지 않음 / 신고번호 · 주소 = 실재하지 않는 지명 '누리달' / 이메일 = `.invalid`.
// ⛔ 꼬리말 **이름**은 여기 두지 않는다 — 렌더 때 그 랜딩의 카탈로그 `issuerLabel`(서버 정본)을 쓴다(새 상호 0).
// ⛔ 세션 중 화면 금지 낱말(G437) · 실존 기관 · 회사 이름 · 8자리 이상 숫자열 0. 계열 설명은 주석에만 둔다.
// ⚠️ 잎 모듈(값 import 0) — 렌더 하네스가 CommonJS require로 불러 `@/` 별칭을 풀지 못한다.

/** 계열 — 시안 5절의 "제안 계열" 10개. */
export type SiteFamilyId =
  | "gold" // E 금 거래소
  | "bank" // I 내 은행(출금 예약)
  | "agency" // A 수사 · 공공기관
  | "agency-transfer" // D2 기관형 이체
  | "refund" // B 환급
  | "parcel" // C 택배 · 통관
  | "gift" // F 상품권
  | "loan" // G 대출
  | "send" // D1 송금 요청
  | "install"; // H 앱 설치

/** 로고 자리 그림(선 아이콘 · 실제 휘장 · 상표 0). 그리는 것은 PR-3 · PR-4. */
export type SiteLogoMark = "seal" | "ring" | "scale" | "shield" | "agency" | "box" | "bow" | "leaf" | "diamond" | "app";

/** 로고 글꼴 결 — 본문은 폰 서체 그대로(G630). 로고 글자에만 쓴다. */
export type SiteLogoFont = "serif" | "black" | "rounded" | "sans";

/** 꼬리말 값(이름 제외 — 이름은 카탈로그 `issuerLabel`). 없는 칸은 그리지 않는다. */
export type SiteFooter = {
  representative?: string;
  businessNumber?: string;
  /** 통신판매업 신고번호(쇼핑 계열). */
  mailOrderNumber?: string;
  /** 대부업 등록번호(대출 계열). */
  lenderNumber?: string;
  address?: string;
  phone: string;
  /** 전화 앞말 — 회사형 "고객센터" · 기관형 "민원전화"(2026-12-14 5차 D16 — 실제 공공기관 누리집 꼴). */
  phoneLabel: "고객센터" | "민원전화";
  /** 전화 운영 시간(기관형만 — 실제 누리집 꼬리말 꼴). 없으면 그리지 않는다. */
  hours?: string;
  email?: string;
};

/** 2026-12-14 5차 D16 — 기관형 꼬리말 민원전화 운영 시간(실제 공공기관 누리집 표기 꼴 · 번호는 가상). */
export const AGENCY_PHONE_HOURS = "평일 09:00~18:00";

export type SiteSkin = {
  id: SiteFamilyId;
  /** 사이트 색(진행 막대 · 강조선). */
  accent: string;
  pageBg: string;
  text: string;
  headerBg: string;
  /** 로고 글자 색. */
  headerText: string;
  /** true = 로고가 큰 글씨(18px 이상 굵게)라 대비 3:1 기준(WCAG 큰 글자). 시안 "주황은 큰 글씨 로고에만". */
  headerLargeTextOnly?: true;
  /** 머리 위 · 아래 띠(기관 안내 띠 · 금 시세 띠). */
  band?: { bg: string; text: string };
  /** 짙은 머리 위 강조색(대출 진행 칩). */
  highlight?: string;
  buttonBg: string;
  buttonText: string;
  footerBg: string;
  footerText: string;
  logoMark: SiteLogoMark;
  logoFont: SiteLogoFont;
  /** 로고 아래 작은 영문 줄(금 거래소만). */
  logoSub?: string;
  /** null = 꼬리말 없음(송금 링크 페이지). */
  footer: SiteFooter | null;
};

export const SITE_SKINS: Readonly<Record<SiteFamilyId, SiteSkin>> = {
  gold: {
    id: "gold",
    accent: "#D9B45A",
    pageBg: "#FAF7F0",
    text: "#1F1A12",
    headerBg: "#15120D",
    headerText: "#E2C06A",
    band: { bg: "#221D14", text: "#E9DDBE" },
    buttonBg: "#D9B45A",
    buttonText: "#1A1408",
    footerBg: "#1C1812",
    footerText: "#BDB092",
    logoMark: "seal",
    logoFont: "serif",
    logoSub: "HAEDAM GOLD",
    footer: {
      representative: "한도윤",
      businessNumber: "072-00-38415",
      mailOrderNumber: "제2026-누리달-0371호",
      address: "누리달시 금빛구 윤슬로 112",
      phone: "02-0791-4406",
      phoneLabel: "고객센터",
      // PR-3 — 주소창 호스트(`haedam-gold.invalid`)를 품지 않는 도메인(렌더 게이트 [T190-2] "호스트는 주소창으로만" 신호 보존).
      email: "help@haedamgold.invalid",
    },
  },
  bank: {
    id: "bank",
    accent: "#1E3A5F",
    pageBg: "#F4F6FA",
    text: "#111827",
    headerBg: "#FFFFFF",
    headerText: "#1E3A5F",
    buttonBg: "#1E3A5F",
    buttonText: "#FFFFFF",
    footerBg: "#F4F6FA",
    footerText: "#4B5563",
    logoMark: "ring",
    logoFont: "black",
    footer: {
      businessNumber: "057-00-49152",
      address: "누리달시 금빛구 한결대로 1",
      phone: "02-0739-5520",
      phoneLabel: "고객센터",
    },
  },
  agency: {
    id: "agency",
    accent: "#14254A",
    pageBg: "#FFFFFF",
    text: "#111111",
    headerBg: "#FFFFFF",
    headerText: "#111111",
    band: { bg: "#14254A", text: "#DCE3F2" },
    buttonBg: "#14254A",
    buttonText: "#FFFFFF",
    footerBg: "#EEF1F5",
    footerText: "#3F4A5A",
    logoMark: "scale",
    logoFont: "serif",
    footer: { address: "누리달시 해오름구 별무리로 27", phone: "02-0716-5530", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  },
  "agency-transfer": {
    id: "agency-transfer",
    accent: "#14254A",
    pageBg: "#FFFFFF",
    text: "#111111",
    headerBg: "#FFFFFF",
    headerText: "#111111",
    band: { bg: "#14254A", text: "#DCE3F2" },
    buttonBg: "#14254A",
    buttonText: "#FFFFFF",
    footerBg: "#EEF1F5",
    footerText: "#3F4A5A",
    logoMark: "shield",
    logoFont: "serif",
    footer: { address: "누리달시 해오름구 별무리로 31", phone: "02-0742-6618", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  },
  refund: {
    id: "refund",
    accent: "#0B5CAD",
    pageBg: "#F2F6FB",
    text: "#14213D",
    headerBg: "#FFFFFF",
    headerText: "#0B3F78",
    buttonBg: "#0B5CAD",
    buttonText: "#FFFFFF",
    footerBg: "#F2F6FB",
    footerText: "#46607F",
    logoMark: "agency",
    logoFont: "sans",
    footer: { address: "누리달시 해오름구 별무리로 19", phone: "044-0832-1047", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  },
  parcel: {
    id: "parcel",
    accent: "#E8590C",
    pageBg: "#FFFFFF",
    text: "#1F1F1F",
    headerBg: "#FFFFFF",
    headerText: "#E8590C",
    headerLargeTextOnly: true,
    buttonBg: "#B4410A",
    buttonText: "#FFFFFF",
    footerBg: "#262626",
    footerText: "#C9C9C9",
    logoMark: "box",
    logoFont: "black",
    footer: {
      representative: "강태오",
      businessNumber: "081-00-27364",
      address: "누리달시 너울구 물류단지로 9",
      phone: "031-0628-1175",
      phoneLabel: "고객센터",
    },
  },
  gift: {
    id: "gift",
    accent: "#C2255C",
    pageBg: "#FFF8FA",
    text: "#2B1720",
    headerBg: "#FFFFFF",
    headerText: "#C2255C",
    buttonBg: "#C2255C",
    buttonText: "#FFFFFF",
    footerBg: "#FFF8FA",
    footerText: "#6E4B58",
    logoMark: "bow",
    logoFont: "rounded",
    footer: {
      representative: "서은재",
      businessNumber: "064-00-51927",
      mailOrderNumber: "제2026-누리달-0528호",
      address: "누리달시 해오름구 별무리로 27, 4층",
      phone: "02-0784-2213",
      phoneLabel: "고객센터",
    },
  },
  loan: {
    id: "loan",
    accent: "#0E5E52",
    pageBg: "#F2F6F5",
    text: "#10231F",
    headerBg: "#0E5E52",
    headerText: "#FFFFFF",
    highlight: "#C8F169",
    buttonBg: "#0E5E52",
    buttonText: "#FFFFFF",
    footerBg: "#F2F6F5",
    footerText: "#4F625E",
    logoMark: "leaf",
    logoFont: "black",
    footer: {
      representative: "문가람",
      businessNumber: "093-00-16238",
      lenderNumber: "2026-누리달-0042",
      address: "누리달시 금빛구 윤슬로 88",
      phone: "02-0795-2084",
      phoneLabel: "고객센터",
    },
  },
  send: {
    id: "send",
    accent: "#0A7C66",
    pageBg: "#FFFFFF",
    text: "#191F28",
    headerBg: "#FFFFFF",
    headerText: "#0A7C66",
    buttonBg: "#0A7C66",
    buttonText: "#FFFFFF",
    footerBg: "#FFFFFF",
    footerText: "#4E5968",
    logoMark: "diamond",
    logoFont: "sans",
    footer: null,
  },
  install: {
    id: "install",
    accent: "#2457C5",
    pageBg: "#F2F4F7",
    text: "#121826",
    headerBg: "#FFFFFF",
    headerText: "#121826",
    buttonBg: "#2457C5",
    buttonText: "#FFFFFF",
    footerBg: "#F2F4F7",
    footerText: "#4B5565",
    logoMark: "app",
    logoFont: "sans",
    footer: { businessNumber: "038-00-65174", phone: "02-0756-3391", phoneLabel: "고객센터" },
  },
};

/**
 * 랜딩 35종 → 계열(시안 5절 표 그대로). 키 = 서버 카탈로그(`functions/src/scenarios/mockScreens.ts`)의 landingId 전수 —
 * `siteSkins.test.ts`가 양방향(빠짐 0 · 남는 키 0)으로 대조한다.
 */
export const SITE_FAMILY_BY_LANDING: Readonly<Record<string, SiteFamilyId>> = {
  "parcel-redelivery": "agency", // E5 — 과태료 고지서 조회(기관형)
  "parcel-redelivery-fee": "agency", // 2026-12-15 택배 재배송비 외화 결제(과태료와 같은 포털 골격 재사용 — FinePortalSite)
  "parcel-install": "install",
  "subsidy-install": "install",
  "loan-refinance-apply": "loan",
  "loan-record-register": "loan", // 2026-12-15 상품권 실적 대출 통장·체크카드 등록 화면
  "loan-check-app-install": "install",
  "loan-repay-transfer": "send",
  "tax-refund-claim": "refund",
  "tax-refund-fee-transfer": "send",
  "courier-customs-check": "parcel",
  "courier-fee-transfer": "send",
  "courier-safe-transfer": "agency-transfer",
  "safe-account-transfer": "agency-transfer",
  "loan-apply": "loan",
  "loan-safe-transfer": "agency-transfer",
  "gold-buy": "gold",
  "cash-withdraw": "bank",
  "card-relief-transfer": "agency-transfer",
  "card-guard-app-install": "install",
  "card-remote-support-install": "install",
  "card-safe-transfer": "agency-transfer",
  "card-delivery-app-install": "install",
  "asset-custody-apply": "agency",
  "asset-deposit-transfer": "agency-transfer",
  "asset-gold-buy": "gold",
  "asset-cash-withdraw": "bank",
  "loan-cash-withdraw": "bank",
  "case-record-view": "agency",
  "institution-case-record": "agency",
  "asset-check-site": "agency",
  "asset-check-wallet": "agency",
  "voucher-purchase": "gift",
  "blackmail-hush-transfer": "send",
  "protect-account-transfer": "agency-transfer",
  "child-insurance-install": "install",
  "child-bank-transfer": "send",
  "friend-bank-transfer": "send",
  "kidnap-ransom-transfer": "send",
  "family-send-transfer": "send",
  "remaining-safe-transfer": "send",
  "proxy-supplier-transfer": "send", // 2026-12-13 대리구매(노쇼) — 거래처 대금 이체(send 계열)
  "proxy-official-letter": "agency", // 2026-12-13 대리구매(노쇼) 고급 — 시청 공문 열람(기관형 · 사건 기록 열람 `case-record-view`와 같은 계열)
};

/**
 * 판정표(정확 일치 조회만 — 문자열로 계열을 추론하지 않는다):
 * | landingId                    | 결과                                                       |
 * | 매핑표에 있음                 | 그 계열 스킨                                                |
 * | 없음 · 부재(옛 문서 · 범용 폴백) | undefined → 호출부가 기본 `LANDING_PAGE_TOKENS`(지금 화면)    |
 */
export function siteSkinFor(landingId?: string): SiteSkin | undefined {
  if (landingId === undefined || !Object.prototype.hasOwnProperty.call(SITE_FAMILY_BY_LANDING, landingId)) return undefined;
  const skin = SITE_SKINS[SITE_FAMILY_BY_LANDING[landingId]];
  const own = Object.prototype.hasOwnProperty.call(SITE_OWN_FOOTERS, landingId) ? SITE_OWN_FOOTERS[landingId] : undefined;
  return own ? { ...skin, footer: own } : skin;
}

/**
 * 2026-12-13 사용자 결정 D6 — 기관형 · 기관 이체형 사이트는 사이트마다 따로 가상 주소 · 민원전화를 단다
 * (2026-12-14 4차 D10 — 사업자등록번호 줄은 뺐다: 공공기관 누리집 꼬리말에는 없다 · 경찰청 · 교통민원24 대조)
 * (계열 하나에 꼬리말 한 벌이면 다른 기관 사이트가 같은 주소 · 번호를 써 어색하다). 값 규칙은 계열 꼬리말과 같다
 * (`siteSkins.test.ts` 실재 불가 규칙 · 서로 · 계열과 겹침 0).
 */
export const AGENCY_SITE_FOOTERS: Readonly<Record<string, SiteFooter>> = {
  "parcel-redelivery": { address: "누리달시 너울구 너울길 9", phone: "031-0876-7672", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  // 2026-12-17 — 택배 회사 사이트라 "민원전화"(관공서 꼴) 대신 "고객센터"(운영 시간은 택배 고객센터도 적는다 — 그대로).
  "parcel-redelivery-fee": { address: "누리달시 별무리구 물류로 12", phone: "02-0618-3140", phoneLabel: "고객센터", hours: AGENCY_PHONE_HOURS },
  "asset-custody-apply": { address: "누리달시 금빛구 너울길 23", phone: "02-0512-9152", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "case-record-view": { address: "누리달시 해오름구 윤슬로 59", phone: "031-0544-2072", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "institution-case-record": { address: "누리달시 해오름구 한결로 24", phone: "02-0731-8846", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "asset-check-site": { address: "누리달시 해오름구 다솜대로 83", phone: "02-0360-6224", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "asset-check-wallet": { address: "누리달시 해오름구 가람로 31", phone: "044-0736-4616", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "proxy-official-letter": { address: "누리달시 금빛구 윤슬로 81", phone: "031-0796-5736", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "courier-safe-transfer": { address: "누리달시 금빛구 윤슬로 143", phone: "044-0208-1760", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "safe-account-transfer": { address: "누리달시 해오름구 윤슬로 43", phone: "031-0124-5928", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "loan-safe-transfer": { address: "누리달시 금빛구 별무리로 107", phone: "02-0656-2496", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "card-relief-transfer": { address: "누리달시 해오름구 다솜대로 1", phone: "02-0176-6648", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "card-safe-transfer": { address: "누리달시 해오름구 다솜대로 47", phone: "031-0156-3064", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "asset-deposit-transfer": { address: "누리달시 너울구 윤슬로 3", phone: "044-0228-6696", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
  "protect-account-transfer": { address: "누리달시 해오름구 가람로 125", phone: "031-0388-9336", phoneLabel: "민원전화", hours: AGENCY_PHONE_HOURS },
};

/**
 * 2026-12-13 3차 D6′ — 설치 화면 7종도 앱마다 따로 사업자번호 · 고객센터(계열 꼬리말과 같은 칸 · 같은 실재 불가 규칙).
 * 종전에는 7종이 `SITE_SKINS.install.footer` 한 벌을 나눠 썼다.
 */
export const INSTALL_SITE_FOOTERS: Readonly<Record<string, SiteFooter>> = {
  "subsidy-install": { businessNumber: "063-00-89347", phone: "02-0737-7990", phoneLabel: "고객센터" },
  "parcel-install": { businessNumber: "088-00-82836", phone: "031-0560-8628", phoneLabel: "고객센터" },
  "child-insurance-install": { businessNumber: "040-00-80826", phone: "044-0579-1830", phoneLabel: "고객센터" },
  "card-guard-app-install": { businessNumber: "025-00-72782", phone: "032-0974-7546", phoneLabel: "고객센터" },
  "card-remote-support-install": { businessNumber: "090-00-75861", phone: "02-0448-7060", phoneLabel: "고객센터" },
  "loan-check-app-install": { businessNumber: "027-00-26167", phone: "031-0219-9232", phoneLabel: "고객센터" },
  "card-delivery-app-install": { businessNumber: "033-00-53967", phone: "044-0174-3802", phoneLabel: "고객센터" },
};

/** 사이트별 꼬리말 전부(기관 13 · 설치 7) — `siteSkinFor`가 계열 꼬리말 대신 쓴다. */
export const SITE_OWN_FOOTERS: Readonly<Record<string, SiteFooter>> = { ...AGENCY_SITE_FOOTERS, ...INSTALL_SITE_FOOTERS };

/** 꼬리말 한 칸씩(그리는 순서) — 이름 줄은 호출부가 앞에 붙인다. 테스트가 숫자열 · 금지 낱말 검사에 같이 쓴다. */
export function footerLines(footer: SiteFooter): string[] {
  const lines: string[] = [];
  const head = [
    footer.representative ? `대표 ${footer.representative}` : "",
    footer.businessNumber ? `사업자등록번호 ${footer.businessNumber}` : "",
  ].filter(Boolean);
  if (head.length > 0) lines.push(head.join(" · "));
  if (footer.mailOrderNumber) lines.push(`통신판매업 ${footer.mailOrderNumber}`);
  if (footer.lenderNumber) lines.push(`대부업 등록번호 ${footer.lenderNumber}`);
  // 5차 D16 — 운영 시간이 붙는 기관형은 주소 · 민원전화를 두 줄로(360px에서 '(평일' 뒤가 꺾이던 것 — 실제 누리집도 전화 줄을 따로 둔다).
  if (footer.hours) lines.push(...[footer.address ?? ""].filter(Boolean), `${footer.phoneLabel} ${footer.phone} (${footer.hours})`);
  else lines.push([footer.address, `${footer.phoneLabel} ${footer.phone}`].filter(Boolean).join(" · "));
  if (footer.email) lines.push(footer.email);
  return lines;
}

// ── ⭐ 2026-11-08 웹 안의 웹 PR-3(구매형 E 금 · F 상품권 · I 내 은행 출금 · G 대출 — 시안 E · F · I · G) ─────────────────
// 구매 화면 4종이 계열 기본값(위 `SITE_SKINS`) 밖에서 더 쓰는 색. 값만 둔다(그리는 것은 `MessengerFakeLanding.tsx`의 구매 화면).
// ⛔ 시안 값 중 비텍스트 대비 3:1 미만이던 테두리 3개(금 카드 #E7DEC8 · 은행 형태 칸 #9CA3AF · 상품권 칩 #D9A9BB)는 더 진한 값으로 바꿨다
//    (판정표 P C1 — `siteSkins.test.ts` [PR-3 대비]가 전부 잰다).

/** 구매 화면 계열(판정표 P1 ~ P4). */
export type PurchaseFamilyId = "gold" | "bank" | "gift" | "loan";

export type PurchaseSiteTokens = {
  /** 입력 카드 · 선택지 바탕. */
  surface: string;
  /** 보조 글자(본문 · 칸 설명) — `surface` · 계열 `pageBg` 둘 다 위에서 4.5:1. */
  muted: string;
  /** 선택지 · 입력 칸 테두리(비텍스트 3:1 — `surface` · `pageBg` 위). */
  border: string;
  /** 고른 선택지 테두리(2px) · 바탕 · 글자. */
  selectedBorder: string;
  selectedBg: string;
  selectedText: string;
  /** 안내 · 주의 상자 바탕(보조 글자 · 본문 글자 4.5:1). */
  noteBg: string;
  /** 금액 칸 아래 한글 단위 · 강조 글자(`surface` · `pageBg` 위 4.5:1). */
  hint: string;
  /** 배지(금 = 보증서 · 상품권 = 즉시 발송). */
  badge?: { bg: string; text: string };
  /** 아래 고정 결제 막대(금 · 상품권 — 판정표 B1). */
  payBar?: { bg: string; text: string; amount: string; error: string; border?: string };
  /** 대출 머리 아래 진행 칩(꺼진 칩). 켜진 칩 = 계열 `highlight` 바탕 위 `heroChipOnText`. */
  heroChipOff?: { bg: string; text: string };
  heroChipOnText?: string;
  /** 큰 제목 영역 보조 글자(금 = 연한 바탕 위 영문 줄 · 대출 = 짙은 머리 위). */
  heroMuted?: string;
  /** 머리 로고 아래 작은 줄(금 영문 · 은행 메뉴 이름) — 계열 `headerBg` 위. */
  headerSub?: string;
};

export const PURCHASE_SITE_TOKENS: Readonly<Record<PurchaseFamilyId, PurchaseSiteTokens>> = {
  gold: {
    surface: "#FFFFFF",
    muted: "#5E5236",
    border: "#9C8A5C",
    selectedBorder: "#7A5E22",
    selectedBg: "#FFF8E6",
    selectedText: "#1F1A12",
    noteBg: "#F3ECDB",
    hint: "#7A5E22",
    badge: { bg: "#F6EBCB", text: "#6E5212" },
    payBar: { bg: "#15120D", text: "#CDBF9C", amount: "#F0D48A", error: "#FF9C8F" },
    heroMuted: "#7A6A45",
    headerSub: "#A99260",
  },
  bank: {
    surface: "#FFFFFF",
    muted: "#4B5563",
    border: "#6B7280",
    selectedBorder: "#1E3A5F",
    selectedBg: "#EEF2F7",
    selectedText: "#1E3A5F",
    noteBg: "#EEF2F7",
    hint: "#1E3A5F",
    headerSub: "#4B5563",
  },
  gift: {
    surface: "#FFFFFF",
    muted: "#6E4B58",
    border: "#B5638A",
    selectedBorder: "#C2255C",
    selectedBg: "#FFF0F5",
    selectedText: "#2B1720",
    noteBg: "#FFF0F5",
    hint: "#C2255C",
    badge: { bg: "#E3F5E8", text: "#1E6B34" },
    payBar: { bg: "#FFFFFF", text: "#6E4B58", amount: "#2B1720", error: "#C0262D", border: "#F3D9E3" },
  },
  loan: {
    surface: "#FFFFFF",
    muted: "#4F625E",
    border: "#7C918C",
    selectedBorder: "#0E5E52",
    selectedBg: "#0E5E52",
    selectedText: "#FFFFFF",
    noteBg: "#E4EFEC",
    hint: "#0E5E52",
    heroChipOff: { bg: "#2B7468", text: "#E6F4F0" },
    heroChipOnText: "#0E3A33",
    heroMuted: "#D5ECE7",
  },
};

/** 판정표 P1 ~ P4 — 랜딩 id가 구매 계열이면 그 계열(정확 일치 조회 · `siteSkinFor`). 그 밖 = undefined. */
export function purchaseFamilyOf(landingId?: string): PurchaseFamilyId | undefined {
  const id = siteSkinFor(landingId)?.id;
  return id === "gold" || id === "bank" || id === "gift" || id === "loan" ? id : undefined;
}

/**
 * 구매 화면 단계(주문 확인 · 문진표 · 보류 · 완료 등)가 쓰는 색 한 벌 — 키는 `LANDING_PAGE_TOKENS`(`skinTokens.ts`)와 같은 이름이라 단계 코드가
 * 기본 토큰 대신 이것을 받으면 그대로 계열 색이 된다(흐름 코드 무변경). 오류 글자는 기본 토큰과 같은 빨강(모든 계열 바탕 위 5:1 이상).
 */
export type PurchasePalette = {
  pageBg: string;
  headline: string;
  body: string;
  inputBorder: string;
  inputBg: string;
  inputText: string;
  submitBg: string;
  submitText: string;
  issuerFooter: string;
  fieldReadonlyBg: string;
  errorText: string;
  hintText: string;
  selectedBorder: string;
  selectedBg: string;
  selectedText: string;
};

export const PURCHASE_ERROR_TEXT = "#C0262D";

export function purchasePalette(family: PurchaseFamilyId): PurchasePalette {
  const skin = SITE_SKINS[family];
  const t = PURCHASE_SITE_TOKENS[family];
  return {
    pageBg: skin.pageBg,
    headline: skin.text,
    body: t.muted,
    inputBorder: t.border,
    inputBg: t.surface,
    inputText: skin.text,
    submitBg: skin.buttonBg,
    submitText: skin.buttonText,
    issuerFooter: t.muted,
    fieldReadonlyBg: t.noteBg,
    errorText: PURCHASE_ERROR_TEXT,
    hintText: t.hint,
    selectedBorder: t.selectedBorder,
    selectedBg: t.selectedBg,
    selectedText: t.selectedText,
  };
}

// ── ⭐ 2026-11-08 웹 안의 웹 PR-4(안내형 A 기관 · B 환급 · C 택배 · H 설치 — 시안 A · B · C · H) ─────────────────────────────
// 안내 화면이 계열 기본값(위 `SITE_SKINS`) 밖에서 더 쓰는 색 · 모서리. 값만 둔다(그리는 것은 `MessengerFakeLanding.tsx`).
// 판정표 G(이 표대로만 — 그리는 쪽 주석과 같은 표):
// | # | If | Then |
// |---|---|---|
// | G1 | 입력 화면(`CredentialFormMockup`) · 이체 화면 아님 · 계열 = agency | 관공서 머리(띠 · 원형 엠블럼 · 명조 이름 · 굵은 밑줄) · 본문 = 왼쪽 굵은 선 공지 상자 · 모서리 3px |
// | G2 | 같은 조건 · 계열 = refund | 흰 머리 + 기관 마크 · 첫 화면 위 조회 결과 카드(금액 · 내역 · 태그) |
// | G3 | 같은 조건 · 계열 = parcel | 상자 마크 + 주황 큰 로고 · 운송장 띠 · 보류 배지 · 단계 타임라인 · 검은 꼬리말 |
// | G4 | 같은 조건 · 계열 = loan(맥락 없는 대출 · 대환 — PR-3 판정표 P5가 넘긴 것) | 대출 계열 머리 · 색(`purchasePalette("loan")`) · 꼬리말 |
// | G5 | 이체 화면(`BANK_TRANSFER_LANDINGS` — D1 송금 요청 · D2 기관형 이체) **첫 화면**(계좌 · 금액 입력) | D2 = 기관 머리(방패) · 공지 상자 · 꼬리말, D1 = '간편 송금' 로고 · 받는 사람 원 · 가운데 큰 금액 · 화면 숫자 자판(기기 자판 0) |
// | G5′ | 이체 화면의 확인 → 인증 → 영수증 | 종전 '{내 은행} 모바일뱅킹' 머리 그대로(사용자 결정 2026-11-08 (가) · N2) |
// | G6 | 설치 화면(`AppInstallMockup`) | 앱 소개 페이지(큰 앱 아이콘 · 이름 · 만든 곳 · 요청하는 권한 목록 · 파란 버튼 · 꼬리말) |
// | G7 | 표에 없는 id(범용 폴백 · 옛 문서) | 종전 화면 그대로 |
// | C1 | 모든 글자 | 바탕 위 4.5:1(로고 큰 글자 3:1) · 입력 칸 테두리 3:1 — `guideScreens.test.ts`가 전부 잰다 |

/** 안내 화면 계열(G1 ~ G3 · G5 · G6). 대출(G4)은 구매 계열 값을 그대로 쓴다. */
export type GuideFamilyId = "agency" | "agency-transfer" | "refund" | "parcel" | "send" | "install";

export type GuideSiteTokens = {
  /** 입력 칸 · 카드 바탕. */
  surface: string;
  /** 보조 글자(본문 · 칸 설명) — `surface` · 계열 `pageBg` 둘 다 위에서 4.5:1. */
  muted: string;
  /** 입력 칸 · 보조 버튼 테두리(비텍스트 3:1 — `surface` · `pageBg` 위). */
  border: string;
  /** 공지 상자 · 읽기 전용 칸 바탕(본문 글자 4.5:1). */
  noteBg: string;
  /** 금액 한글 단위 · 강조 글자. */
  hint: string;
  /** 입력 칸 · 버튼 모서리(px). */
  inputRadius: number;
  buttonRadius: number;
  /** 머리 이름 아래 작은 줄(기관). */
  headerSub?: string;
  /** 택배 — 운송장 띠 · 보류 배지 · 타임라인 점(완료 · 보류 · 대기). */
  invoiceBand?: { bg: string; text: string };
  holdBadge?: { bg: string; text: string };
  timeline?: { line: string; done: string; hold: string; pending: string; holdText: string; sub: string };
  /** 환급 — 조회 결과 카드의 큰 금액 · 태그. */
  resultAmount?: string;
  resultTag?: { bg: string; text: string };
  /** 송금 요청(D1) — 받는 사람 원 · 숫자 자판 글자 · 금액 0원 자리 글자. */
  avatar?: { bg: string; text: string };
  keypadText?: string;
  amountPlaceholder?: string;
  /** 설치 — 앱 아이콘 그라데이션 · 권한 아이콘 바탕. */
  appIcon?: { from: string; via: string; to: string };
  permissionIcon?: { bg: string; fg: string };
};

export const GUIDE_SITE_TOKENS: Readonly<Record<GuideFamilyId, GuideSiteTokens>> = {
  agency: {
    surface: "#FFFFFF",
    muted: "#4A5568",
    border: "#6B7280",
    noteBg: "#F7F9FC",
    hint: "#14254A",
    inputRadius: 3,
    buttonRadius: 3,
    headerSub: "#4A5568",
  },
  // D2 — 기관 머리(A)와 같은 문법 · 엠블럼만 방패(시안 D2).
  "agency-transfer": {
    surface: "#FFFFFF",
    muted: "#4A5568",
    border: "#6B7280",
    noteBg: "#F7F9FC",
    hint: "#14254A",
    inputRadius: 3,
    buttonRadius: 3,
    headerSub: "#4A5568",
  },
  refund: {
    surface: "#FFFFFF",
    muted: "#46607F",
    border: "#7D8CA3",
    noteBg: "#E3EFFB",
    hint: "#0B5CAD",
    inputRadius: 10,
    buttonRadius: 12,
    resultAmount: "#0B5CAD",
    resultTag: { bg: "#E3EFFB", text: "#0B5CAD" },
  },
  parcel: {
    surface: "#FFFFFF",
    muted: "#555555",
    border: "#8A8A8A",
    noteBg: "#F3F3F3",
    hint: "#B4410A",
    inputRadius: 6,
    buttonRadius: 8,
    invoiceBand: { bg: "#FFF4E6", text: "#7A3B06" },
    holdBadge: { bg: "#FDE2E2", text: "#A61B1B" },
    timeline: { line: "#D4D4D4", done: "#2B8A3E", hold: "#C92A2A", pending: "#8A8A8A", holdText: "#A61B1B", sub: "#666666" },
  },
  // D1 — 송금 링크 페이지(시안 D1). 테두리는 시안 #8B95A1(3.04)보다 진하게(3:1 여유).
  send: {
    surface: "#FFFFFF",
    muted: "#4E5968",
    border: "#848D99",
    noteBg: "#F2F4F6",
    hint: "#0A7C66",
    inputRadius: 12,
    buttonRadius: 14,
    avatar: { bg: "#E6F4F1", text: "#0A7C66" },
    keypadText: "#333D4B",
    amountPlaceholder: "#6B7684",
  },
  install: {
    surface: "#FFFFFF",
    muted: "#4B5565",
    border: "#7C8597",
    noteBg: "#E8EEFB",
    hint: "#2457C5",
    inputRadius: 12,
    buttonRadius: 12,
    appIcon: { from: "#5B8AF3", via: "#2457C5", to: "#183E92" },
    permissionIcon: { bg: "#E8EEFB", fg: "#2457C5" },
  },
};

// ── ⭐ 2026-12-15 과태료 고지서 조회(`parcel-redelivery`) — 실제 교통 민원 포털 · KRDS(범정부 UI/UX 디자인 시스템) 꼴 ──────────
// 사용자 실측 "로고뿐 아니라 느낌 자체가 다르다" → 공식 사이트 직접 캡처 대조(docs/research/fine-smishing-real-site-2026-12.md):
// 실제 포털은 흰 머리 · 밝은 파랑 · 산세리프 · 로그인 알약 · 메뉴 아이콘 · 페이지 제목 아래 검은 선 · ※ 안내 · 정책 링크 꼬리말이다.
// 종전 기관형(짙은 남색 띠 · 명조 · 저울 인장)은 사건 기록 열람 같은 문서 화면 꼴이라 이 한 화면만 바꾼다(정확 일치 R8).
// 판정표 FP(그리는 쪽 `MessengerFakeLanding.tsx` 주석과 같은 표):
// | # | If | Then |
// |---|---|---|
// | FP1 | landingId = `parcel-redelivery`(입력 화면 · 결제 단계) | 흰 머리 = 공식 배너 줄 + 가상 원형 마크 + 파랑 산세리프 사이트 이름 + 로그인 알약 · 메뉴 아이콘(장식 · 누름 0) · 짙은 띠 · 명조 · 굵은 남색 밑줄 0 |
// | FP2 | 같은 화면 본문 | 경로 줄 · 제목 아래 검은 2px 선 · ※ 안내 줄 · 입력 칸 · 버튼 모서리 8px · 입력 테두리 #58616A(KRDS gray-60) |
// | FP3 | 같은 화면 꼬리말 | 정책 줄(개인정보처리방침 강조) → 주소 · 민원전화 → ⓒ(꼬리말 값 = `AGENCY_SITE_FOOTERS` 그대로) |
// | FP4 | 다른 기관형 12종 · 표 밖 id | 종전 그대로 |
// ⛔ 실제 기관 휘장 · 태극 · 서비스 이름(교통민원24 · 이파인) · 간편인증 상표 0 — 색 · 배치 · 모서리 같은 공개 규격만 따른다.
export const FINE_PORTAL_LANDING_ID = "parcel-redelivery";

/** FP1 · FP3 — 머리 · 버튼 · 꼬리말 색(공식 포털 실측 #0054A5 계열 · KRDS gray-5 꼬리말 · 짙은 띠 0). 꼬리말 값은 호출부가 사이트별 값으로 덮는다. */
export const FINE_PORTAL_SKIN: SiteSkin = {
  ...SITE_SKINS.agency,
  band: undefined,
  accent: "#0054A5",
  headerText: "#003B73",
  buttonBg: "#0054A5",
  footerBg: "#F4F5F6",
  footerText: "#464C53",
  logoFont: "sans",
};

/** FP1 · FP2 — 본문 색 · 모서리(KRDS 토큰 값 · 실측). */
export const FINE_PORTAL_TOKENS = {
  /** 본문 바탕 — 실제 포털 실측 rgb(245,247,250)(흰 머리 · 흰 입력 상자와 구분). */
  pageBg: "#F5F7FA",
  surface: "#FFFFFF",
  /** 파랑 안내 카드 위 본문 글자. */
  cardText: "#E3EEFA",
  /** 꺼진 탭 바탕 · 글자(실측 #F7F7F7 · 글자는 4.5:1 되게 KRDS gray-60). */
  tabOffBg: "#F7F7F7",
  tabOffText: "#58616A",
  text: "#1E2124",
  muted: "#464C53",
  border: "#58616A",
  line: "#CDD1D5",
  noteBg: "#EEF2F7",
  bannerBg: "#EEF2F7",
  labelBg: "#F4F5F6",
  // 칸 아래 보조 글자 · 결제창 통화 줄 — 회색(결제창 통화 단위가 눈에 띄지 않는 착시 훈련 전제 유지 · 파랑이면 오히려 드러난다).
  hint: "#464C53",
  inputRadius: 8,
  buttonRadius: 8,
} as const;

/** FP2 — 과태료 화면이 쓰는 색 한 벌(키는 `PurchasePalette`와 같다 — 흐름 코드 무변경). */
export function finePortalPalette(): PurchasePalette {
  const t = FINE_PORTAL_TOKENS;
  return {
    pageBg: FINE_PORTAL_SKIN.pageBg,
    headline: t.text,
    body: t.muted,
    inputBorder: t.border,
    inputBg: t.surface,
    inputText: t.text,
    submitBg: FINE_PORTAL_SKIN.buttonBg,
    submitText: FINE_PORTAL_SKIN.buttonText,
    issuerFooter: t.muted,
    fieldReadonlyBg: t.noteBg,
    errorText: PURCHASE_ERROR_TEXT,
    hintText: t.hint,
    selectedBorder: FINE_PORTAL_SKIN.accent,
    selectedBg: t.noteBg,
    selectedText: t.text,
  };
}

// ── ⭐ 2026-12-15 8차 — 기관형 사이트 정체성(KRDS형 흰 머리 · 사이트마다 변주) ─────────────────────────────────────────────
// 근거: docs/research/site-identity-plan-2026-12.md 3절("같은 계열 둘을 나란히 놓고 이름을 가려도 다른 사이트로 보여야 한다 — 축 4개 중 2개 이상 다름")
// + 실제 공개 화면(경찰청 · 정부24 · 교통민원24 모바일 첫 화면 — round8 캡처): 공식 배너 줄 → 흰 머리(엠블럼 · 이름 · 메뉴 · 검색) → 경로 줄 · 페이지 제목.
// 판정표 AI(그리는 쪽 `MessengerFakeLanding.tsx` `AgencySiteHeader`와 같은 표):
// | # | If | Then |
// |---|---|---|
// | AI1 | 기관형 · 기관형 이체 입력 화면(과태료 포털 제외) · 표에 있는 id | 흰 머리 + 그 id의 엠블럼 · 강조색 · 머리 배치 · 본문 꼴 · 짙은 띠 · 명조 · 3px 밑줄 0 |
// | AI2 | 같은 계열 두 사이트 | 엠블럼 · 강조색 · 머리 배치 · 본문 꼴 4축 중 2축 이상 다르다(`guideScreens.test.ts` [AI2]) · 강조색은 남색 · 청록 · 초록 · 자주 · 보라 · 갈색으로 나눠 이름을 가려도 구별 |
// | AI3 | 표 밖 id | 계열 기본(첫 행 값) |
// ⛔ 엠블럼은 가상 휘장(원 · 방패 틀 + 흰 모티프 + 금색 포인트) — 태극(청홍 맞물림) · 무궁화 · 봉황 · 참수리 · 저울 · 원+물결 · 실제 휘장 0.
// 9차(2026-12-15) — 4종 돌려쓰기(경박) → 사이트마다 다른 마크 11종(같은 기관 두 화면 asset-check-site · -wallet만 같다).
// 메뉴 · 검색 · 전체메뉴는 장식 글자 · 아이콘(누름 0 — "틀 안 단추는 동작하는 것만").
export type AgencyEmblem =
  | "book"
  | "pillars"
  | "peaks"
  | "sunrise"
  | "gate"
  | "embrace"
  | "wreath"
  | "links"
  | "bridge"
  | "sprout"
  | "shieldKey";
export type AgencyHeaderLayout = "icons" | "center" | "menu";
export type AgencyBodyStyle = "note" | "bullets";
export type AgencySiteIdentity = {
  emblem: AgencyEmblem;
  /** 강조색(엠블럼 · 버튼 · 단계 · 정책 줄) — 흰 바탕 · 꼬리말 바탕 위 글자 4.5:1(`siteSkins.test.ts` [AI 대비]). */
  accent: string;
  header: AgencyHeaderLayout;
  /** header = "menu"일 때 머리 아래 가로 메뉴 글자(장식). */
  menu?: readonly string[];
  body: AgencyBodyStyle;
  /** 경로 줄 가운데 칸(홈 › 이 칸 › 페이지 제목). */
  section: string;
};

export const AGENCY_SITE_IDENTITY: Readonly<Record<string, AgencySiteIdentity>> = {
  "case-record-view": { emblem: "book", accent: "#14254A", header: "icons", body: "note", section: "사건 조회" },
  "institution-case-record": { emblem: "book", accent: "#14254A", header: "icons", body: "note", section: "사건 조회" },
  "asset-check-site": { emblem: "pillars", accent: "#0B4F6C", header: "menu", menu: ["사건 조회", "자산 검수", "민원 안내"], body: "bullets", section: "자산 검수" },
  "asset-check-wallet": { emblem: "pillars", accent: "#0B4F6C", header: "menu", menu: ["사건 조회", "자산 검수", "민원 안내"], body: "bullets", section: "자산 검수" },
  "asset-custody-apply": { emblem: "peaks", accent: "#1F5E3A", header: "center", body: "note", section: "보호 조치" },
  "proxy-official-letter": { emblem: "sunrise", accent: "#5B2A86", header: "menu", menu: ["시정 소식", "민원 서비스", "정보 공개"], body: "bullets", section: "민원 서비스" },
  "courier-safe-transfer": { emblem: "gate", accent: "#0F5257", header: "icons", body: "bullets", section: "통관 안내" },
  "safe-account-transfer": { emblem: "embrace", accent: "#7A1F2B", header: "center", body: "note", section: "보호 조치" },
  "loan-safe-transfer": { emblem: "wreath", accent: "#3A3F8F", header: "icons", body: "bullets", section: "보호 조치" },
  "card-relief-transfer": { emblem: "links", accent: "#23476B", header: "menu", menu: ["피해 구제", "보호 조치", "고객 안내"], body: "note", section: "피해 구제" },
  "card-safe-transfer": { emblem: "bridge", accent: "#5C4813", header: "center", body: "bullets", section: "보호 조치" },
  "asset-deposit-transfer": { emblem: "sprout", accent: "#0E4D64", header: "menu", menu: ["사건 조회", "보호 예치", "민원 안내"], body: "note", section: "보호 예치" },
  "protect-account-transfer": { emblem: "shieldKey", accent: "#2F5233", header: "center", body: "bullets", section: "계좌 보호" },
};

/** AI3 — 표 밖 id = 계열 기본(종전 계열 색 · 아이콘 머리 · 공지 상자). */
export function agencyIdentityFor(landingId: string | undefined, family: "agency" | "agency-transfer"): AgencySiteIdentity {
  if (landingId !== undefined && Object.prototype.hasOwnProperty.call(AGENCY_SITE_IDENTITY, landingId)) return AGENCY_SITE_IDENTITY[landingId]!;
  return { emblem: family === "agency" ? "book" : "shieldKey", accent: SITE_SKINS[family].accent, header: "icons", body: "note", section: "민원 안내" };
}

/**
 * 2026-12-15 10차 — 사건 기록 열람(`case-record-view`) 전용 포털 색 · 치수(실제 형사사법 포털 사건조회 390px 실측값 — 계산 스타일 · 사용자 결정 "최대한 같게").
 * 파랑 알약은 실측 #0F86C9(흰 글자 대비 4.0:1 — 기준 미달)를 4.5:1 이상으로 한 단계 짙게 = #0B78B5. 회색 선 #E1E1E1 · 본문 #111111 · 보조 #707070 · 회색 알약 #555555.
 */
export const CASE_RECORD_PORTAL = {
  blue: "#0B78B5",
  line: "#E1E1E1",
  text: "#111111",
  muted: "#707070",
  grayPill: "#555555",
  white: "#FFFFFF",
  inputBorder: "#8A8A8A",
} as const;
/** AI1 — 기관형 사이트 스킨(흰 머리 · 짙은 띠 0 · 강조색 = 버튼색 · 명조 0). 꼬리말 값은 호출부가 사이트별 값으로 덮는다. */
export function agencyIdentitySkin(base: SiteSkin, identity: AgencySiteIdentity): SiteSkin {
  return { ...base, band: undefined, accent: identity.accent, buttonBg: identity.accent, logoFont: "sans" };
}

export type GuideFormFamilyId ="agency" | "agency-transfer" | "refund" | "parcel" | "send" | "loan";

/**
 * 판정표 G1 ~ G5 · G7 — 입력 화면(`CredentialFormMockup`)이 입을 계열. 정확 일치 조회(`siteSkinFor`)만.
 * 이체 화면(G5)은 계열을 돌려주되 **첫 화면에만** 입힌다(확인 → 인증 → 영수증 = G5′ — 그리는 쪽이 단계로 가른다).
 * 설치 화면(G6)은 kind로 갈리므로 여기서 다루지 않는다.
 */
export function guideFormFamilyOf(landingId: string | undefined): GuideFormFamilyId | undefined {
  const id = siteSkinFor(landingId)?.id;
  return id === "agency" || id === "agency-transfer" || id === "refund" || id === "parcel" || id === "send" || id === "loan" ? id : undefined;
}

/** 안내 화면 단계가 쓰는 색 한 벌 — 키는 `PurchasePalette`(= `LANDING_PAGE_TOKENS` 키)와 같다(흐름 코드 무변경). */
export function guidePalette(family: GuideFamilyId): PurchasePalette {
  const skin = SITE_SKINS[family];
  const t = GUIDE_SITE_TOKENS[family];
  return {
    pageBg: skin.pageBg,
    headline: skin.text,
    body: t.muted,
    inputBorder: t.border,
    inputBg: t.surface,
    inputText: skin.text,
    submitBg: skin.buttonBg,
    submitText: skin.buttonText,
    issuerFooter: t.muted,
    fieldReadonlyBg: t.noteBg,
    errorText: PURCHASE_ERROR_TEXT,
    hintText: t.hint,
    selectedBorder: skin.accent,
    selectedBg: t.noteBg,
    selectedText: skin.text,
  };
}
