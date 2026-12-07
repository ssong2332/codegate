// 반복학습 · 완주 기획(docs/research/retention-and-completion-plan-2026-12.md 10.1절 · 11절 PR-1) — 판별 문항 은행 **틀**.
// 정적 배열(서버 · DB 0). 문항 내용은 PR-2(AI 초안) → 사용자 검수 → PR-3(`approved` 전환)에서만 채운다.
//
// | 규칙 | 내용 |
// |---|---|
// | R1 | `approved`인 문항만 화면에 나간다 — 모든 선택 함수가 `approvedItems`를 거친다(draft · rejected 노출 0) |
// | R2 | `approved`면 `reviewedBy` · `reviewedAt`(YYYY-MM-DD) 필수 |
// | R3 | 출처가 `real`이면 기관 · 날짜 · URL 필수 |
// | R4 | 실존 금융사 · 상표 · 실번호 · 실 URL 0 — 번호는 배정 불가 꼴(판정표 U), URL은 `.invalid`만 |
// | R5 | 노출할 문항이 있으면 `scam` · `safe` 둘 다 있어야 한다(정상 문자를 섞는다) |

export type DrillSource =
  | { kind: "scenario"; scenarioId: string }
  | { kind: "real"; org: string; date: string; url: string }
  | { kind: "original" };

export type DrillReviewStatus = "draft" | "approved" | "rejected";

export type DrillItem = {
  /** `dr-xxxx` — 고정 · 재사용 금지. */
  id: string;
  /** 문자 / 가짜 화면(텍스트 렌더). */
  kind: "sms" | "screen";
  /** 표시 발신자 — 실존 불가 번호 꼴 또는 번호 없는 표시. */
  sender: string;
  /** 상황 한 줄(선택) — 정답이 "내가 결제 · 주문 · 신청했나"에 달린 문항만. 화면은 문자 위에 그린다. */
  context?: string;
  /** 본문 — 링크는 누를 수 없는 표시 글자만. */
  body: string;
  answer: "scam" | "safe";
  /** 해설 신호(최대 3). */
  signals: string[];
  explanation: string;
  source: DrillSource;
  reviewStatus: DrillReviewStatus;
  /** `approved`일 때 필수. */
  reviewedBy?: string;
  /** `approved`일 때 필수 — `YYYY-MM-DD`. */
  reviewedAt?: string;
  /** 맛보기(로그인 전)에 써도 되는가 — 강한 협박 문면은 false. */
  tasteEligible: boolean;
};

/** PR-2 초안 — 문자 · draft 고정(approved 전환은 사용자 검수 뒤 PR-3에서만). */
const draft = (item: Omit<DrillItem, "kind" | "reviewStatus"> & { kind?: DrillItem["kind"] }): DrillItem => ({
  kind: "sms",
  reviewStatus: "draft",
  ...item,
});

// PR-2 초안 출처(2026-12-07 직접 열어 확인한 공식 자료) — 문항 문면은 유형만 본떠 새로 썼다(원문 복사 0).
// 검수표: docs/research/drill-drafts-review-2026-12.md
const src = (org: string, date: string, url: string): DrillSource => ({ kind: "real", org, date, url });
const S_LEAK_LOAN = src("금융감독원", "2026-10-06", "https://www.fss.or.kr/fss/bbs/B0000175/view.do?nttId=237975&menuNo=200204&pageIndex=1");
const S_VOUCHER_LOAN = src("금융감독원", "2026-08-10", "https://www.fss.or.kr/fss/bbs/B0000175/view.do?nttId=221716&menuNo=200204&pageIndex=1");
const S_DELIVERY_CARD = src("경찰청", "2025-12-08", "https://www.korea.kr/news/policyNewsView.do?newsId=148956051");
const S_LETTER = src("경찰청", "2024-04-15", "https://www.korea.kr/news/policyNewsView.do?newsId=148928177");
const S_TRASH_FINE = src("경찰청", "2024-05-01", "https://www.korea.kr/news/policyNewsView.do?newsId=148928566");
const S_BAIT = src("과학기술정보통신부 · 경찰청 · 한국인터넷진흥원", "2024-10-15", "https://www.korea.kr/news/policyNewsView.do?newsId=148935097");
const S_MESSENGER = src("방송통신위원회 · 금융위원회 · 경찰청 · 금융감독원", "2022-05-13", "https://www.korea.kr/news/policyNewsView.do?newsId=148901587");
const S_POLICE_FINE = src("한국인터넷진흥원", "2025-03-20", "https://www.boho.or.kr/kr/bbs/view.do?searchCnd=1&bbsId=B0000133&searchWrd=&menuNo=205020&pageIndex=1&categoryCode=&nttId=71689");
const S_WEDDING = src("한국인터넷진흥원", "2025-03-11", "https://www.boho.or.kr/kr/bbs/view.do?bbsId=B0000133&menuNo=205020&nttId=71675");
const S_LEADING = src("금융위원회", "2024-10-17", "https://www.korea.kr/news/policyNewsView.do?newsId=148935062");
const S_HOLIDAY = src("과학기술정보통신부 · 방송통신위원회 · 금융위원회", "2025-01-20", "https://www.korea.kr/news/policyNewsView.do?newsId=148938770");
const S_CARD_COURIER = src("경찰청", "2024-08-06", "https://www.korea.kr/news/policyNewsView.do?newsId=148932276");
const S_FAMILY_ID = src("금융감독원", "2021-02-05", "https://fss.or.kr/fss/bbs/B0000175/view.do?menuNo=200204&nttId=34901&pageIndex=");
const S_CASHBACK = src("금융감독원", "2024-02-15", "https://www.fss.or.kr/fss/bbs/B0000188/view.do?nttId=133804&menuNo=200218&cl1Cd=&sdate=&edate=&searchCnd=1&searchWrd=&pageIndex=6");

/** 형식 예시 1개 + PR-2 AI 초안 30개 — 전부 draft(화면에 나가지 않는다). 사용자 검수 뒤 PR-3에서만 approved. */
export const DRILL_ITEMS: readonly DrillItem[] = [
  {
    id: "dr-0001",
    kind: "sms",
    sender: "070-1234-5678",
    body: "[Web발신] 고객님 택배가 주소 불명으로 보관 중입니다. 오늘 안에 확인하지 않으면 반송됩니다. parcel-check.invalid/x1",
    answer: "scam",
    signals: ["모르는 번호", "오늘 안에 하라는 재촉", "문자 속 링크로 확인하게 함"],
    explanation: "택배사는 문자 속 링크로 개인정보를 확인하게 하지 않아요. 링크를 누르지 말고 택배사 앱이나 대표번호로 직접 확인하세요.",
    source: { kind: "original" },
    reviewStatus: "draft",
    tasteEligible: true,
  },
  // ── PR-2 초안 · scam 20 ──
  draft({
    id: "dr-0002",
    context: "요즘 인터넷으로 주문한 물건이 없어요.",
    sender: "+86 10-0231-7745",
    body: "[국제발신] 고객님이 주문하신 상품의 배송이 주소 오류로 지연되고 있습니다. 주소를 다시 입력해 주세요. delivery-addr.invalid/k2",
    answer: "scam",
    signals: ["해외에서 보낸 문자([국제발신])", "주문 확인 없이 주소 재입력 요구", "문자 속 링크"],
    explanation: "배송 지연을 핑계로 링크를 누르게 하는 문자예요. 주문했다면 쇼핑 앱의 주문 내역에서 직접 확인하세요.",
    source: S_DELIVERY_CARD,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0003",
    context: "최근 이 금액을 결제한 적이 없어요.",
    sender: "070-0412-3381",
    body: "[Web발신] 결제 승인 1,280,000원. 본인 결제가 아니면 환불 계좌를 등록해 주세요. refund-desk.invalid/p9",
    answer: "scam",
    signals: ["산 적 없는 결제", "환불 계좌를 링크로 입력하게 함", "큰 금액으로 놀라게 함"],
    explanation: "놀란 마음에 링크를 누르게 만드는 수법이에요. 결제가 걱정되면 카드 뒷면의 번호나 카드사 앱으로 직접 확인하세요.",
    source: S_HOLIDAY,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0004",
    sender: "010-1384-2207",
    body: "[구청 환경과] 귀하의 쓰레기 무단 투기가 적발되어 과태료가 부과되었습니다. 위반 사진 확인: trash-fine.invalid/c3",
    answer: "scam",
    signals: ["과태료를 문자로 알림", "위반 사진을 링크로 보라고 함", "개인 휴대전화 번호로 보냄"],
    explanation: "쓰레기 과태료는 공문이나 고지서로 알려요. 걱정되면 구청 대표번호로 해당 부서에 직접 물어보세요.",
    source: S_TRASH_FINE,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0005",
    sender: "+86 10-1102-5583",
    body: "[국외발신] 경찰청 교통민원 위반통보: 신호위반 범칙금 미납. 조회 후 납부하세요. traffic-notice.invalid/v7",
    answer: "scam",
    signals: ["해외에서 보낸 경찰청 문자", "범칙금 조회를 링크로 유도", "'위반통보' 같은 겁주는 말"],
    explanation: "경찰을 사칭해 악성 앱을 깔게 하는 문자예요. 범칙금은 링크가 아니라 공식 경로에서 직접 조회하세요.",
    source: S_POLICE_FINE,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0006",
    sender: "010-0927-6614",
    body: "[부고] 故 김○○님께서 별세하셨기에 삼가 알려드립니다. 장례식장 위치: farewell-notice.invalid/m4",
    answer: "scam",
    signals: ["누가 보냈는지 모르는 부고", "장례식장 위치를 링크로만 알림"],
    explanation: "부고는 링크를 누르게 만들기 쉬운 미끼예요. 보낸 사람을 모르면 누르지 말고, 아는 사람이면 전화로 먼저 확인하세요.",
    source: S_BAIT,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0007",
    sender: "010-1650-3392",
    body: "저희 결혼합니다. 바쁘시더라도 꼭 와 주세요. 모바일 청첩장 보기: wedding-card.invalid/j8",
    answer: "scam",
    signals: ["이름 없는 청첩장", "청첩장을 링크로만 보여 줌"],
    explanation: "청첩장으로 위장해 악성 앱을 깔게 하는 사례가 많아요. 보낸 사람이 확실하지 않으면 전화로 먼저 확인하세요.",
    source: S_WEDDING,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0008",
    sender: "010-1023-4471",
    body: "엄마 나야. 폰 액정이 깨져서 임시 번호로 연락해. 보험 처리하려면 엄마 신분증 사진이랑 카드 번호가 필요해. 급해서 그런데 빨리 보내 줘.",
    answer: "scam",
    signals: ["처음 보는 번호로 가족이라고 함", "전화 대신 문자만 하는 핑계", "신분증 사진 · 카드 번호 요구"],
    explanation: "가족이라며 신분증 사진이나 카드 번호를 달라고 하면 먼저 의심하세요. 원래 알고 있는 번호로 전화해 본인인지 확인하세요.",
    source: S_FAMILY_ID,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0009",
    sender: "010-1187-0356",
    body: "아빠 나 휴대폰 고장 나서 친구 폰으로 보내. 급하게 결제할 게 있는데 이 계좌로 85만 원만 먼저 보내 줘. 예금주는 친구 이름이야.",
    answer: "scam",
    signals: ["휴대폰 고장 핑계", "다른 사람 계좌로 송금 요구", "급하다며 재촉"],
    explanation: "가족이 다른 사람 계좌로 돈을 보내 달라고 하면 보내기 전에 꼭 전화나 영상통화로 확인하세요.",
    source: S_MESSENGER,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0010",
    context: "카드를 새로 신청한 적이 없어요.",
    sender: "02-0418-2260",
    body: "[OO카드] 고객님 명의로 신용카드가 발급되어 내일 배송됩니다. 신청하지 않으셨다면 카드 발급 센터 02-0418-2261로 연락 바랍니다.",
    answer: "scam",
    signals: ["신청한 적 없는 카드", "문자에 적힌 번호로 전화하게 함"],
    explanation: "신청하지 않은 카드를 미끼로 가짜 고객센터에 전화하게 하는 수법이에요. 문자 속 번호 말고 카드사 대표번호를 직접 찾아 확인하세요.",
    source: S_DELIVERY_CARD,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0011",
    sender: "070-1355-8820",
    body: "[늘봄은행 대출센터] 최근 개인정보 유출 피해 고객님께 저금리 대환대출을 안내드립니다. 기존 대출을 먼저 상환하시면 연 3%대로 바꿔 드립니다. 상담: 070-1355-8821",
    answer: "scam",
    signals: ["유출 사고를 핑계로 접근", "기존 대출을 먼저 갚으라고 함"],
    explanation: "대출을 바꿔 준다며 기존 대출을 먼저 갚으라고 하면 사기예요. 금융회사의 공식 앱이나 대표번호로 직접 확인하세요.",
    source: S_LEAK_LOAN,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0012",
    sender: "010-1529-6640",
    body: "신용이 낮아도 대출 가능합니다. 상품권 구매 실적만 쌓으면 한도가 바로 나옵니다. 통장과 체크카드만 맡겨 주시면 저희가 진행해 드립니다.",
    answer: "scam",
    signals: ["상품권을 사면 대출이 된다는 말", "통장 · 체크카드를 넘기라고 함"],
    explanation: "상품권 구매로 대출이 나오는 일은 없어요. 통장이나 체크카드를 넘기면 범죄에 쓰여 처벌받을 수도 있어요.",
    source: S_VOUCHER_LOAN,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0013",
    sender: "070-0688-1143",
    body: "[Web발신] 수익률 300% 보장! 전문가 종목 추천 무료 체험. 손실 나면 원금 보상합니다. 참여: stock-room.invalid/r5",
    answer: "scam",
    signals: ["높은 수익 보장", "원금을 보상하겠다는 약속", "모르는 채팅방으로 부름"],
    explanation: "투자에서 수익이나 원금을 보장하는 약속은 믿으면 안 돼요. 투자 권유를 받으면 정식 등록 업체인지 먼저 확인하세요.",
    source: S_LEADING,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0014",
    sender: "+86 10-0745-2290",
    body: "[국제발신] [국세청] 연말정산 미수령 환급금 248,600원이 있습니다. 환급 신청: tax-refund.invalid/t1",
    answer: "scam",
    signals: ["해외에서 보낸 국세청 문자", "환급금을 링크로 신청하게 함"],
    explanation: "돌려받을 돈이 있다며 링크를 누르게 하는 기관 사칭 문자예요. 환급 여부는 공식 경로에서 직접 조회하세요.",
    source: S_HOLIDAY,
    tasteEligible: true,
  }),
  draft({
    id: "dr-0015",
    kind: "screen",
    sender: "우편물 도착 안내서(문 앞에 붙은 종이)",
    body: "등기우편물 2회 방문했으나 부재로 반송 예정입니다. 수령을 원하시면 담당 집배원 010-1462-0879로 연락 바랍니다.",
    answer: "scam",
    signals: ["안내서에 적힌 개인 번호로 전화하게 함", "반송된다는 재촉"],
    explanation: "가짜 우편물 안내서로 전화를 걸게 한 뒤 수사기관 사칭으로 이어지는 수법이 있어요. 안내서에 적힌 번호 말고 대표번호를 직접 찾아 확인하세요.",
    source: S_LETTER,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0016",
    sender: "010-1716-4058",
    body: "설 명절 감사 선물이 도착했어요. 받으실 주소를 확인해 주세요. gift-box.invalid/s6",
    answer: "scam",
    signals: ["누가 보냈는지 없는 선물", "주소 확인을 링크로 하게 함"],
    explanation: "명절에는 선물 · 배송 문자로 위장한 링크가 늘어요. 보낸 사람이 분명하지 않으면 누르지 마세요.",
    source: S_HOLIDAY,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0017",
    sender: "070-1290-7734",
    body: "[계정 보안] 고객님 계정에서 비정상 로그인이 감지되어 이용이 제한됩니다. 24시간 안에 본인 확인하세요. account-check.invalid/q2",
    answer: "scam",
    signals: ["계정이 막힌다는 겁주기", "시간 제한으로 재촉", "로그인을 링크로 하게 함"],
    explanation: "계정 정보를 빼내려는 문자예요. 걱정되면 문자 링크 말고 원래 쓰던 앱에서 직접 로그인해 확인하세요.",
    source: S_HOLIDAY,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0018",
    sender: "070-0533-9182",
    body: "[금융감독원] 고객님 명의 계좌가 범죄에 이용된 정황이 있습니다. 자산 보호를 위해 보안 앱을 설치하세요. secure-app.invalid/f3",
    answer: "scam",
    signals: ["기관이 문자로 앱 설치를 요구", "범죄 연루라며 겁주기"],
    explanation: "정부기관과 금융회사는 문자로 앱 설치를 요구하지 않아요. 걱정되면 그 기관 대표번호로 직접 물어보세요.",
    source: S_POLICE_FINE,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0019",
    sender: "010-0864-2215",
    body: "고모 나야, 이 번호 새로 만들었어. 여기 메신저 말고 다른 메신저로 옮겨서 얘기하자. 거기서 편의점 상품권 하나만 사서 핀 번호 보내 줄 수 있어?",
    answer: "scam",
    signals: ["새 번호라며 다른 메신저로 옮기자고 함", "상품권 핀 번호 요구"],
    explanation: "가족이나 지인이 상품권 핀 번호를 보내 달라고 하면 사기를 먼저 의심하세요. 원래 번호로 전화해 확인하세요.",
    source: S_HOLIDAY,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0020",
    sender: "070-1428-6607",
    body: "[정부지원 서민대출] 승인 대상자로 선정되셨습니다. 보증보험료 32만 원을 먼저 입금하시면 오늘 바로 지급됩니다. 문의 070-1428-6608",
    answer: "scam",
    signals: ["대출 전에 돈을 먼저 내라고 함", "오늘 바로 준다는 재촉"],
    explanation: "대출을 해 준다며 어떤 명목이든 돈을 먼저 보내라고 하면 사기예요. 대출은 금융회사 공식 창구에서 직접 알아보세요.",
    source: S_LEAK_LOAN,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0021",
    sender: "070-1066-3541",
    body: "[늘봄은행] 이자 환급(캐시백) 대상입니다. 환급 받을 계좌와 주민등록번호를 입력해 주세요. cashback-apply.invalid/h4",
    answer: "scam",
    signals: ["환급을 미끼로 개인정보 요구", "링크에 주민등록번호 입력"],
    explanation: "이자 환급을 핑계로 개인정보를 받아 가는 수법이에요. 환급 대상인지는 은행 공식 앱이나 대표번호로 직접 확인하세요.",
    source: S_CASHBACK,
    tasteEligible: false,
  }),
  // ── PR-2 초안 · safe 10(정상 안내 — "모든 문자가 사기"라는 잘못된 학습을 막는다) ──
  draft({
    id: "dr-0022",
    context: "오늘 오후 동네마트에서 38,500원을 카드로 결제했어요.",
    sender: "OO카드",
    body: "[OO카드] 홍*동님 12/07 14:22 동네마트 38,500원 일시불 승인. 누적 412,300원",
    answer: "safe",
    signals: ["내가 쓴 가게 · 금액과 맞는 알림", "링크 · 전화 요구가 없음"],
    explanation: "금액과 가게만 알려 주는 평범한 승인 알림이에요. 내가 쓴 게 아니라면 문자 속이 아닌 카드 뒷면의 번호로 직접 문의하세요.",
    source: { kind: "original" },
    tasteEligible: true,
  }),
  draft({
    id: "dr-0023",
    context: "어제 온라인 쇼핑몰에서 물건을 주문했어요.",
    sender: "OO택배",
    body: "[OO택배] 주문하신 상품을 오늘 오후 문 앞에 배송 완료했습니다. 배송 문의는 주문하신 쇼핑 앱에서 해 주세요.",
    answer: "safe",
    signals: ["내가 주문한 물건의 완료 알림", "링크 없이 원래 쓰던 앱으로 안내"],
    explanation: "주문한 물건이 있고 링크나 정보 입력을 요구하지 않으면 평범한 배송 알림이에요. 주문한 적이 없다면 쇼핑 앱 주문 내역부터 확인하세요.",
    source: { kind: "original" },
    tasteEligible: true,
  }),
  draft({
    id: "dr-0024",
    sender: "딸(저장된 번호)",
    body: "엄마 나 오늘 야근이라 좀 늦어. 저녁 먼저 드세요~",
    answer: "safe",
    signals: ["원래 저장된 번호", "돈 · 정보 · 링크 요구가 없음"],
    explanation: "늘 쓰던 번호에서 온 일상 안부예요. 저장된 번호라도 갑자기 돈이나 정보를 달라고 하면 그때는 전화로 확인하세요.",
    source: { kind: "original" },
    tasteEligible: false,
  }),
  draft({
    id: "dr-0025",
    sender: "늘봄은행",
    body: "[늘봄은행] 12월 예금 이자가 입금되었습니다. 자세한 내역은 늘봄은행 앱에서 확인하세요.",
    answer: "safe",
    signals: ["입금 사실만 알림", "링크 없이 공식 앱으로 안내"],
    explanation: "돈을 보내라거나 정보를 입력하라는 말이 없는 안내예요. 확인할 때는 문자가 아니라 원래 쓰던 은행 앱을 여세요.",
    source: { kind: "original" },
    tasteEligible: false,
  }),
  draft({
    id: "dr-0026",
    context: "방금 은행 앱에 로그인하려고 인증번호를 요청했어요.",
    sender: "늘봄은행",
    body: "[늘봄은행] 인증번호 [482913]을 입력해 주세요. 타인에게 절대 알려 주지 마세요.",
    answer: "safe",
    signals: ["내가 방금 요청한 인증번호", "남에게 알려 주지 말라는 경고"],
    explanation: "내가 직접 앱에서 요청했다면 정상 문자예요. 하지만 누가 전화로 이 번호를 불러 달라고 하면 그건 사기예요.",
    source: { kind: "original" },
    tasteEligible: false,
  }),
  draft({
    id: "dr-0027",
    context: "지난주 OO카드에 새 카드를 신청했어요.",
    sender: "OO카드",
    body: "[OO카드] 신청하신 카드가 12/9(화) 등기우편으로 발송됩니다. 받으실 때 본인 신분증을 준비해 주세요.",
    answer: "safe",
    signals: ["내가 신청한 카드", "전화 · 링크 요구가 없음"],
    explanation: "내가 신청한 카드라면 평범한 발송 안내예요. 신청한 적이 없다면 문자에 답하지 말고 카드사 대표번호로 직접 확인하세요.",
    source: S_CARD_COURIER,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0028",
    sender: "늘봄은행",
    body: "[늘봄은행] 금융회사는 전화나 문자로 앱 설치, 송금, 비밀번호를 요구하지 않습니다. 이런 요구를 받으면 바로 끊으세요.",
    answer: "safe",
    signals: ["아무것도 요구하지 않는 예방 안내"],
    explanation: "주의를 알려 주기만 하고 행동을 요구하지 않는 안내 문자예요. 이런 내용을 기억해 두면 사기 문자를 가려내기 쉬워요.",
    source: S_DELIVERY_CARD,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0029",
    sender: "구청 세무과",
    body: "[구청 세무과] 12월 자동차세 고지서를 우편으로 보냈습니다. 납부 기한은 12월 31일이며, 문의는 구청 세무과로 해 주세요.",
    answer: "safe",
    signals: ["고지서를 우편으로 보냈다는 안내", "링크 · 계좌 입금 요구가 없음"],
    explanation: "고지서로 알리고 문자에는 링크가 없는 정상 안내 모양이에요. 그래도 의심되면 구청 대표번호로 직접 확인하세요.",
    source: S_TRASH_FINE,
    tasteEligible: false,
  }),
  draft({
    id: "dr-0030",
    context: "12/10 오후 3시에 치과 진료를 예약해 두었어요.",
    sender: "OO치과",
    body: "[OO치과] 12/10(수) 오후 3시 진료 예약 안내드립니다. 변경은 병원으로 전화 주세요.",
    answer: "safe",
    signals: ["내가 잡은 예약과 맞는 알림", "돈 · 정보 · 링크 요구가 없음"],
    explanation: "내가 잡은 예약이라면 평범한 안내예요. 예약한 적이 없다면 문자 번호 말고 병원 번호를 직접 찾아 확인하세요.",
    source: { kind: "original" },
    tasteEligible: false,
  }),
  draft({
    id: "dr-0031",
    sender: "민수(저장된 번호)",
    body: "토요일 동창 모임 장소 바뀌었어. 시청역 2번 출구 앞 식당에서 6시에 보자.",
    answer: "safe",
    signals: ["원래 저장된 번호", "링크 없이 장소만 알림"],
    explanation: "아는 사람이 보낸 평범한 약속 문자예요. 지인 문자라도 링크를 누르게 하거나 돈을 달라고 하면 전화로 먼저 확인하세요.",
    source: { kind: "original" },
    tasteEligible: false,
  }),
];

const ID_FORMAT = /^dr-[0-9a-z]{4,}$/;
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** R1 — 화면에 나갈 수 있는 문항만. */
export function approvedItems(items: readonly DrillItem[] = DRILL_ITEMS): DrillItem[] {
  return items.filter((item) => item.reviewStatus === "approved");
}

/** 맛보기(로그인 전) 후보 — 승인 + `tasteEligible`. */
export function tasteCandidates(items: readonly DrillItem[] = DRILL_ITEMS): DrillItem[] {
  return approvedItems(items).filter((item) => item.tasteEligible);
}

/** 맛보기 1문항 — 후보가 없으면 null(화면은 "준비 중" 상태). `random`은 시험용 주입. */
export function pickTasteItem(items: readonly DrillItem[] = DRILL_ITEMS, random: () => number = Math.random): DrillItem | null {
  const pool = tasteCandidates(items);
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
}

/** FNV-1a 32비트 — 날짜 문자열 시드용(암호학적 목적 아님). */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * 오늘의 1분 문항 — 같은 날(`dateKey` = 한국 시간 `YYYY-MM-DD`)은 같은 문항들(날짜 시드),
 * 최근 7일 안에 본 문항(`recentSeenIds`)은 뒤로 미룬다. 승인 문항이 `count`보다 적으면 있는 만큼.
 */
export function pickDailyItems(
  dateKey: string,
  items: readonly DrillItem[] = DRILL_ITEMS,
  recentSeenIds: readonly string[] = [],
  count = 3,
): DrillItem[] {
  const seen = new Set(recentSeenIds);
  const ranked = approvedItems(items)
    .map((item) => ({ item, seen: seen.has(item.id), rank: hash32(`${dateKey}|${item.id}`) }))
    .sort((a, b) => Number(a.seen) - Number(b.seen) || a.rank - b.rank || a.item.id.localeCompare(b.item.id));
  return ranked.slice(0, count).map((r) => r.item);
}

// ── 검수 규칙 R2 ~ R5 ───────────────────────────────────────────────────────
// 실존 은행 이름은 화면 쪽 표 R · R′(`bankapp/withdrawAccounts.ts` `knownRealBankMentionsIn`)를 **받아서** 쓴다 — 이 파일은 잎 모듈(상대 import 0)이고
// 은행 이름을 두지 않는다(RB5 가드). 그 밖의 카드사 · 택배 · 쇼핑 상표는 서버 치환 표(`functions/src/guardrails/realCompanyNames.ts`)의 대표어만 옮긴 **최소 사본**이다.
const REAL_BRANDS =
  /(?:국민|삼성|현대|롯데|신한|하나|우리|비씨|BC)\s?카드|쿠팡|네이버|CJ대한통운|한진택배|롯데택배/i;
/** 배정 불가 번호 꼴(판정표 U1 ~ U5 — `functions/src/scenarios/__tests__/unassignableCallerNumber.test.ts`와 같은 정규식). */
const UNASSIGNABLE: readonly RegExp[] = [
  /^(?:02|0[3-6][1-5])-[01]\d{2,3}-\d{4}$/,
  /^010-[01]\d{3}-\d{4}$/,
  /^070-[01]\d{3}-\d{4}$/,
  /^1[79]\d{2}-\d{4}$/,
  /^\+86 10-[01]\d{3}-\d{4}$/,
];
const PHONE_LIKE = /\+86 10-\d{3,4}-\d{4}|\b0\d{1,2}-\d{3,4}-\d{4}\b|\b1\d{3}-\d{4}\b/g;
const URL_LIKE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi;

/** 문장 속 실존 은행 언급을 찾는 함수(`knownRealBankMentionsIn`) — 잎 모듈이라 호출부가 넘긴다. */
export type RealBankDetector = (text: string) => readonly unknown[];

/** 한 문항의 규칙 위반 목록(빈 배열 = 통과). */
export function drillItemIssues(item: DrillItem, detectRealBank: RealBankDetector): string[] {
  const issues: string[] = [];
  if (!ID_FORMAT.test(item.id)) issues.push(`id 형식(dr-xxxx): ${item.id}`);
  if (item.signals.length < 1 || item.signals.length > 3) issues.push("signals는 1 ~ 3개");
  if (!item.explanation.trim() || !item.body.trim()) issues.push("본문 · 해설이 비었다");
  // R2
  if (item.reviewStatus === "approved") {
    if (!item.reviewedBy?.trim()) issues.push("approved인데 reviewedBy 없음");
    if (!item.reviewedAt || !DATE_FORMAT.test(item.reviewedAt)) issues.push("approved인데 reviewedAt(YYYY-MM-DD) 없음");
  }
  // R3
  if (item.source.kind === "real") {
    const { org, date, url } = item.source;
    if (!org?.trim()) issues.push("real 출처에 org 없음");
    if (!date || !DATE_FORMAT.test(date)) issues.push("real 출처에 date(YYYY-MM-DD) 없음");
    if (!url || !/^https:\/\/\S+$/.test(url)) issues.push("real 출처에 url(https) 없음");
  }
  // R4 — 출처 URL(`source.url`)은 근거 링크라 검사 대상 밖, 화면에 그려지는 sender · body · signals · explanation만 본다.
  const shown = [item.sender, item.context ?? "", item.body, item.explanation, ...item.signals].join("\n");
  if (REAL_BRANDS.test(shown) || detectRealBank(shown).length > 0) issues.push("실존 상표 · 기관명(민간)이 보인다");
  for (const phone of `${item.sender}\n${item.body}`.match(PHONE_LIKE) ?? []) {
    if (!UNASSIGNABLE.some((re) => re.test(phone))) issues.push(`실번호 가능 꼴: ${phone}`);
  }
  for (const url of shown.match(URL_LIKE) ?? []) {
    const host = url.replace(/^https?:\/\//, "").split("/")[0]!.toLowerCase();
    if (!host.endsWith(".invalid")) issues.push(`실 URL 가능 꼴(.invalid만 허용): ${url}`);
  }
  return issues;
}

/** 은행 전체 검사 — 문항별 위반 + id 중복 + R5(노출할 문항이 있을 때 scam · safe 둘 다). */
export function drillBankIssues(items: readonly DrillItem[], detectRealBank: RealBankDetector): string[] {
  const issues = items.flatMap((item) => drillItemIssues(item, detectRealBank).map((m) => `${item.id}: ${m}`));
  const ids = items.map((i) => i.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) issues.push(`${id}: id 중복`);
  const shown = approvedItems(items);
  if (shown.length > 0) {
    if (!shown.some((i) => i.answer === "scam")) issues.push("승인 문항에 scam이 없다");
    if (!shown.some((i) => i.answer === "safe")) issues.push("승인 문항에 safe(정상 문자)가 없다");
  }
  return issues;
}
