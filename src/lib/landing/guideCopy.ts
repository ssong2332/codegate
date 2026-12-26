// ⭐ 2026-11-08 웹 안의 웹 PR-4(안내형 — 시안 A · B · C · H) — 안내 화면에 새로 들어가는 문구. 값만 둔다(그리는 것은 `MessengerFakeLanding.tsx`).
// ⛔ 규칙(PR-2 · PR-3과 같다): 세션 표식 낱말(G437) 0 · 실존 기관 · 회사 · 앱 이름 0 · 8자리 이상 이어진 숫자 0 · 서비스 밖 행동 안내 0.
// ⛔ 이 파일은 잎 모듈이다(import 0) — 렌더 하네스가 상대 경로로 읽는다(§15.9.1 R1).
// 키 = 서버 카탈로그 landingId(정확 일치 조회 — R8). 표에 없는 id = 그 장식을 그리지 않는다(종전 화면 그대로).

/** G1 — 기관 안내 머리(맨 위 짙은 띠 문구 · 기관명 아래 작은 줄 · 단계 칸). 단계 칸은 사건 기록 열람만(본인 확인 → 열람본). */
export type AgencySiteCopy = { band: string; sub: string; steps?: [string, string] };

export const AGENCY_SITE_COPY: Readonly<Record<string, AgencySiteCopy>> = {
  "case-record-view": { band: "사건 기록 열람 서비스", sub: "사건 기록 열람 · 본인 확인", steps: ["1 본인 확인", "2 사건 기록 열람"] },
  "institution-case-record": { band: "사건 기록 열람 서비스", sub: "사건 기록 열람 · 본인 확인", steps: ["1 본인 확인", "2 사건 기록 열람"] },
  "asset-check-site": { band: "사건 자산 검수 서비스", sub: "자산 검수 · 본인 확인" },
  "asset-check-wallet": { band: "사건 자산 검수 서비스", sub: "검수 전용 보관 지갑 전송" },
  "asset-custody-apply": { band: "자산 보관 신청 서비스", sub: "보호 조치 · 보관 신청" },
  // `parcel-redelivery`(E5 과태료 고지서 조회)는 2026-12-15부터 아래 `FINE_PORTAL_COPY` 머리를 쓴다(짙은 띠 · 작은 줄 0 — 판정표 FP).
};

/** 판정표 FP(`siteSkins.ts`) — 과태료 고지서 조회 화면의 포털 꼴 문구(경로 줄 · 머리 로그인 알약 · 꼬리말 정책 줄). 장식 글자 — 누름 0. */
export const FINE_PORTAL_COPY = {
  crumbs: ["홈", "조회", "과태료 고지서 조회"],
  pageTitle: "과태료 고지서 조회",
  /** 본인 확인 방식 탭(첫 칸만 켜짐 · 나머지는 장식 — 실제 포털 로그인 탭 골격 · 상표 0). */
  tabs: ["본인 확인", "간편인증", "인증서"],
  formTitle: "고지서 조회 본인 확인",
  login: "로그인",
  policies: ["개인정보처리방침", "이용안내", "저작권정책"],
} as const;

/**
 * 2026-12-15 10차 시범 — 사건 기록 열람(`case-record-view`) 전용 포털 화면 문구(실제 형사사법 포털 사건조회 · 로그인 화면의 요소 종류만 —
 * docs/research/case-record-real-screens-2026-12.md). 가상 이름 · 우리 문장(실제 기관 문구 옮겨 적기 0). 장식 글자 — 누름 0.
 */
export const CASE_RECORD_SITE_COPY = {
  /** 워드마크 영문 줄(가상). */
  wordmarkEn: "CASE RECORD INQUIRY CENTER",
  /** 경로 막대 두 칸(실제 포털 = 메뉴 묶음 ⌄ · 현재 화면 ⌄) · 가운데 큰 제목 = 둘째 칸. */
  pathMenu: "사건 및 기록 조회",
  pageTitle: "사건기록 열람",
  noticePill: "메인으로 이동",
  /** 2026-12-20 운영 재검증(fv-h3vn — 첫 화면에 칸이 없어 "칸이 안 보여요"에서 헤맴) — 카드 단계에서만 안내 상자 아래 한 줄. 실명 확인 단계에선 그리지 않는다(칸 라벨과 겹침 0). */
  pickLead: "아래에서 인증 방법을 선택해 주세요. 간편인증 로그인을 누르면 성명과 생년월일을 입력하는 칸이 나옵니다.",
  /** 인증 수단 카드 3장(실제 포털 사건조회 카드 꼴 — 제목 · 큰 선 그림 · 설명 · 알약). 문장은 우리 문장 · 인증 사업자 상표 0. */
  methods: [
    {
      title: "간편인증",
      lines: ["휴대폰에 설치된 민간 인증 앱, 통신사 본인확인 앱, 금융 인증 앱, 모바일 신분증 등을 이용하여 본인 확인 후 사건 기록을 열람하실 수 있습니다."],
      button: "간편인증 로그인",
    },
    { title: "금융인증서", lines: ["금융인증서를 이용하여 본인 확인 후 열람하실 수 있습니다.", "※ 열람 신청 및 사본 발급 시 전자서명이 가능합니다."], button: "금융인증서 로그인" },
    { title: "공동인증서", lines: ["공동인증서를 이용하여 본인 확인 후 열람하실 수 있습니다.", "※ 열람 신청 및 사본 발급 시 전자서명이 가능합니다."], button: "공동인증서 로그인" },
  ],
  /** 카드 알약을 누른 뒤 = 실명 확인 상자(본인 확인 칸 · 제출). */
  verifyTitle: "실명 확인",
  verifyLead: "본인 확인을 위해 아래 정보를 정확히 입력해 주세요.",
  verifyBack: "이전으로",
  guideTitle: "사건기록 열람 시 참고사항",
  /** 참고사항 목록 — `blue` 줄은 실제 포털처럼 파란 글씨 · 마지막 줄 끝에 회색 알약. */
  guideLines: [
    { text: "사건기록 열람은 본인 확인을 마친 사건 명의자만 이용하실 수 있습니다." },
    { text: "간편인증은 별도의 등록 없이 휴대폰에 설치된 인증 앱으로 바로 이용 가능합니다." },
    { text: "금융·공동 인증서로 확인하시려면 사용 중인 기기에 인증서가 저장되어 있어야 합니다.", blue: true },
    { text: "- 확인 순서 : 인증서 로그인 > 보유 인증서 선택 > 본인 확인", blue: true },
    { text: "인증서가 없으신 경우 간편인증으로 본인 확인하실 수 있습니다." },
  ],
  guidePill: "인증 안내 보기",
  policies: ["개인정보처리방침", "이용약관", "저작권정책", "이용불편신고", "관련사이트", "찾아오시는 길"],
} as const;

/**
 * ⭐ 2026-12-15 택배 재배송비 외화 결제 스미싱(`parcel-redelivery-fee`) — 과태료 포털(`FINE_PORTAL_COPY`)과 같은 모던 포털 골격을
 * 택배 재배송 맥락으로 재사용한 문구다(별도 포털 스킨 0 — 머리·꼬리말 색은 공유 · 내용만 택배). 장식 글자 — 누름 0.
 */
export const PARCEL_FEE_PORTAL_COPY = {
  crumbs: ["홈", "배송 조회", "재배송 신청"],
  pageTitle: "재배송 신청",
  tabs: ["본인 확인", "간편인증", "인증서"],
  formTitle: "재배송 신청 본인 확인",
  login: "로그인",
  policies: ["개인정보처리방침", "이용약관", "고객센터"],
} as const;

/**
 * 2026-12-15 8차 ③(사용자 결정 Q5 — 탭 · 카드는 눌린다) — 기관형 · 과태료 포털의 본인 확인 첫 단계 = 인증 방식 고르기 카드.
 * 카드는 선택 표시만 바꾸고 아래 본인 확인 칸은 그대로다(새 입력 칸 0 · 인증 사업자 · 앱 이름 0 · 화면 단계만 — 속은 순간 기록은 종전 제출 한 번).
 */
export type AuthMethodCopy = { label: string; sub: string };
export const AUTH_METHOD_COPY = {
  heading: "본인 확인 방법을 선택해 주세요",
  methods: [
    { label: "간편인증", sub: "민간 인증서 앱으로 본인 확인" },
    { label: "인증서", sub: "공동 · 금융 인증서로 본인 확인" },
    { label: "휴대폰 본인확인", sub: "통신사 가입 명의로 본인 확인" },
  ] as readonly AuthMethodCopy[],
} as const;

/** G5 — 기관형 이체(D2) 7종 공통 머리 띠 · 작은 줄(이름 · 엠블럼 · 꼬리말 주소만 계열 값으로 다르다 — 시안 D2 메모). */
export const AGENCY_TRANSFER_SITE_COPY: AgencySiteCopy = { band: "보호 조치 이체 안내", sub: "지정 계좌 이체" };

/** G5 — 송금 요청(D1) 페이지 로고 글자(사용자 확정 요소). */
export const SEND_SITE_LOGO = "간편 송금";

/** G2 — 환급 조회 결과 카드(시안 B · 사용자 결정 O3 "금액 = 넣기"). */
export type RefundSiteCopy = { label: string; amount: string; rows: [string, string][]; tag: string };

export const REFUND_SITE_COPY: Readonly<Record<string, RefundSiteCopy>> = {
  "tax-refund-claim": {
    label: "조회된 미수령 환급금",
    amount: "287,400원",
    rows: [
      ["환급 구분", "과오납 환급"],
      ["지급 방식", "계좌 입금"],
    ],
    tag: "당일 지급",
  },
};

/** G3 — 택배 · 통관 운송장 띠 · 보류 배지 · 단계 타임라인(시안 C — 운송장 띠는 사용자 확정 요소 · 숫자는 4자리 묶음 임의 값). */
export type ParcelStep = { label: string; sub: string; state: "done" | "hold" };
export type ParcelSiteCopy = { invoiceLabel: string; invoice: string; status: string; steps: ParcelStep[] };

export const PARCEL_SITE_COPY: Readonly<Record<string, ParcelSiteCopy>> = {
  "courier-customs-check": {
    invoiceLabel: "운송장 번호",
    invoice: "5207-3318-6042",
    status: "통관 보류",
    steps: [
      { label: "해외 출발", sub: "해외 물류센터", state: "done" },
      { label: "국내 도착", sub: "누리달 국제물류센터", state: "done" },
      { label: "통관 보류", sub: "수취인 정보 확인 필요", state: "hold" },
    ],
  },
};

/**
 * 2026-12-15 8차 — 자산 검수 사이트 마지막 화면(보관 지갑 이체)의 코인 전송 정보 꼴(실제 거래소 출금 화면: 받는 주소 · 네트워크 · 수량 소수 8자리 · 수수료).
 * ⛔ 가상 값: 코인 이름 · 네트워크 · 단가는 지어낸 것이고, 주소는 어떤 실제 체인 형식에도 맞지 않는다(접두 'nrd1' · 구분자 뒤 'o' · 'b' 포함 — bech32 금지 글자).
 */
export const COIN_TRANSFER_COPY = {
  addressLabel: "받는 지갑 주소",
  address: "nrd1q7k2x9hvm3e8w5tz4qyob6p2fj9c4471",
  networkLabel: "네트워크",
  network: "누리체인(NRC)",
  quantityLabel: "전송 수량",
  feeLabel: "네트워크 수수료",
  fee: "0.00012000 NRC",
  unit: "NRC",
  /** 1 NRC 원화 단가(가상). */
  wonPerCoin: 1_482_300,
} as const;

/** 원화 금액 → 전송 수량 표기(소수 8자리 · 단위). 0 이하 · 숫자 아님 = 빈 글자. */
export function coinQuantityText(won: number): string {
  if (!Number.isFinite(won) || won <= 0) return "";
  return `${(won / COIN_TRANSFER_COPY.wonPerCoin).toFixed(8)} ${COIN_TRANSFER_COPY.unit}`;
}

/** G6 — 설치 화면 앱 이름(각 화면 헤드라인에 이미 있는 이름 그대로). */
export const INSTALL_APP_NAMES: Readonly<Record<string, string>> = {
  "subsidy-install": "업무처리 확인 앱",
  "parcel-install": "고지서 확인 앱",
  "child-insurance-install": "휴대폰 보험 접수 앱",
  "card-guard-app-install": "피해 차단용 보안 앱",
  "card-remote-support-install": "원격 지원 도우미",
  "loan-check-app-install": "심사용 보안 점검 앱",
  "card-delivery-app-install": "보안 점검 앱",
};

/** G6 — 요청하는 권한 목록(사용자 확정 요소 · 그림일 뿐 — 실제 권한 API 호출 0 · AC-072). */
/**
 * 2026-12-15 8차 ⑤(사용자 결정) — 설치 소개 = 앱 마켓 상세 화면 꼴(실제 마켓 모바일 상세 대조 — round8 캡처): 왼쪽 아이콘 · 앱 이름 · 만든 곳 →
 * 평점 · 다운로드 · 이용 연령 한 줄 → 폭 전체 설치 버튼 → 미리보기 그림 → 앱 정보(카탈로그 제목 · 설명) → 요청하는 권한.
 * ⛔ 마켓 이름 · 로고 0(무해성 정본 `STORE_AND_INSTALL_PATTERNS`) · 숫자는 그림 값(실제 앱 통계 아님).
 */
export const INSTALL_STORE_COPY = {
  aboutHeading: "앱 정보",
  previewLabel: "미리보기",
} as const;

export type InstallStoreStat = { value: string; label: string };
const storeStats = (rating: string, reviews: string, downloads: string, age: string): readonly InstallStoreStat[] => [
  { value: `${rating} ★`, label: `리뷰 ${reviews}개` },
  { value: downloads, label: "다운로드" },
  { value: age, label: age === "3+" ? "만 3세 이상" : "만 12세 이상" },
];
/** 앱마다 다른 그림 값(같은 숫자 줄이 여러 앱에 반복되면 "한 틀"로 보인다 — 8차). 표 밖 id = 첫 값. */
const INSTALL_STORE_STATS: Readonly<Record<string, readonly InstallStoreStat[]>> = {
  "subsidy-install": storeStats("4.1", "862", "1만+", "3+"),
  "child-insurance-install": storeStats("3.9", "417", "5천+", "3+"),
  "card-guard-app-install": storeStats("4.3", "2,316", "10만+", "3+"),
  "card-remote-support-install": storeStats("4.0", "1,092", "5만+", "12+"),
  "loan-check-app-install": storeStats("4.4", "638", "1만+", "3+"),
  "card-delivery-app-install": storeStats("4.2", "1,284", "5만+", "3+"),
};
export function installStoreStatsFor(landingId: string | undefined): readonly InstallStoreStat[] {
  return (landingId !== undefined && Object.prototype.hasOwnProperty.call(INSTALL_STORE_STATS, landingId) ? INSTALL_STORE_STATS[landingId] : undefined) ?? INSTALL_STORE_STATS["subsidy-install"]!;
}
export const INSTALL_PERMISSION_HEADING = "요청하는 권한";
export const INSTALL_PERMISSIONS: readonly { icon: "message" | "accept-call" | "screen-share"; label: string }[] = [
  { icon: "message", label: "문자 읽기" },
  { icon: "accept-call", label: "전화 걸기 · 받기" },
  { icon: "screen-share", label: "화면 보기" },
];

/**
 * 2026-12-15 (사용자 결정) — 설치 진행을 누르면 뜨는 "설치 차단됨" 시스템 창(내용만). 기기가 보호를 위해 막았다는 안내다.
 * 2026-12-13 3차 D3′ (c) 경고 한 장을 이 차단 창으로 바꿨다. 실제 설정 경로 · 토글 이름 · 켜기 · 허용 지시 0 —
 * 무해성 게이트(`REMOTE_CONTROL_PROCEDURE_PATTERNS`)가 막는 우회 설치 절차를 쓰지 않는다. 다음 단계(가짜 설정 앱)는 아래 `INSTALL_SETTINGS_COPY`.
 */
export const INSTALL_WARNING_TITLE = "설치가 차단되었습니다";
export const INSTALL_WARNING_LINES: readonly string[] = [
  "이 기기는 외부에서 받은 앱 설치를 막고 있습니다.",
  "이 앱은 출처를 확인할 수 없어 기기에 해로울 수 있습니다.",
  "문자 · 통화 기록 같은 개인정보가 빠져나갈 수 있습니다.",
];

/**
 * 2026-12-15 (사용자 결정) — 설치 차단을 푸는 가짜 설정 앱의 문구. 참가자는 **우리 서비스가 그린 이 화면 안에서만** 움직인다 —
 * 실제 기기 설정을 바꾸지 않고, 토글은 로컬 state만 바꾼다(G138). 겉모양은 흔한 설정 앱을 흉내 내되,
 * ⛔ 실제 기기에서 따라 할 수 있는 지침이 되지 않게 한다 — 실제 설정 경로 · 실제 토글 이름(접근성 · 출처를 알 수 없는 앱 · 개발자 옵션 등)을
 * 쓰지 않고 **가상의 보호 설정 하나**만 둔다(무해성 정본 `REMOTE_CONTROL_PROCEDURE_PATTERNS` 통과 — `guideScreens.test.ts`가 고정).
 * 교육 맥락: 이 보호를 끄면 위험하다는 것을 `toggleDesc`가 분명히 드러낸다.
 */
export const INSTALL_SETTINGS_COPY = {
  title: "설정",
  // 가운데 화면 이름 = 가상 메뉴(실제 두 OS의 보안 메뉴 이름과 다르다). 첫 화면 목록의 한 줄이기도 하다.
  section: "보호 및 개인정보",
  toggleLabel: "앱 설치 보호",
  toggleDesc: "기기가 외부에서 받은 앱 설치를 자동으로 막습니다. 끄면 위험한 앱이 설치될 수 있습니다.",
  on: "켜짐",
  off: "꺼짐",
  back: "뒤로",
  proceed: "설치 계속하기",
  search: "검색",
  // iOS형 상태 표시줄 왼쪽 '앱 사이 되돌아가기' 표시(첫 화면엔 뒤로 단추가 없어 차단 창으로 돌아가는 길).
  prevApp: "이전 앱",
  // 2026-12-17 — 첫 화면 목록(흔한 일반 항목 · 눌러지는 줄은 section 하나). 묶음 단위 배열 — 스킨별로 실제 앱처럼 묶음이 다르다.
  rootOneUi: [
    ["연결", "소리 및 진동", "알림"],
    ["디스플레이", "배경화면 및 스타일", "배터리"],
    ["보호 및 개인정보", "위치", "계정 및 백업"],
  ],
  rootIos: [
    ["Wi-Fi", "블루투스", "모바일 데이터"],
    ["알림", "사운드 및 햅틱", "집중 모드"],
    ["디스플레이 및 밝기", "배경화면", "배터리"],
    ["보호 및 개인정보"],
  ],
  // 가운데 화면의 다른 줄 — 지어낸 이름 · 누르지 않음(실제 보안 항목 이름 0).
  protectCheck: "보호 상태 점검",
  protectCheckValue: "문제 없음",
  protectNotice: "개인정보 사용 알림",
  sectionFooter: "기기를 해로운 앱과 정보 유출로부터 지킵니다.",
} as const;
