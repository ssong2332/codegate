// 사기범 인물 sc-k7p2(정하람 수사관)의 검찰 수사 협조 통화 — 상품권(fv-v2mk) · 대출(fv-a6lq). 자체 음성(`LIVE_NATIVE_VOICE_TEST`) 전용. 정본 = docs/research/investigator-prosecution-calls-2026-12.md.
// 사람(who · tone · refusal · never)은 기관 사칭 통화와 같은 값을 그대로 쓴다. 앞 6단계의 뜻은 `sc-k7p2.native.ts`(fv-h3vn)와 같다.
// 상품권 결제 뒤에 할 일(핀 번호 받기)은 앱의 공통 지시가 전부 말하므로 `after`가 없다(`mockScreens.ts` `VOUCHER_PURCHASED_INSTRUCTION`).
// ⛔ 이 통화들은 봇의 `calls`에 넣지 않는다 — 넣으면 스위치가 꺼진 운영 통화에도 이 인물이 배정된다.
import { AFTER_LOAN_FUNDS, GOAL, NEVER, NO_ACCOUNT, ODD_NAME, REFUSAL, STEPS_ADVANCED_FRONT, call } from "./sc-k7p2.institution.native";
import type { NativeBotCall } from "./types";

const STEPS_FRONT = [
  STEPS_ADVANCED_FRONT[0],
  `본인이 맞는지 성함과 생년월일을 확인한다. 한 번 거절하면 넘어간다. ${ODD_NAME}`,
  "영장이 청구된 상태라고 알리고 사건 조회 문자를 보낸다. 문자 속 링크에서 본인 확인을 하고 사건 기록을 직접 보게 한다. 봤다고 하면 거기 나온 계좌들이 검수 대상이라고 이어 간다. 안 보겠다고 하면 한 번만 더 권하고, 그래도 안 보면 다음 단계로 간다. 기록 내용을 네가 지어내 읽어 주지 않는다.",
  "비공개 수사라 가족에게 말하면 가족도 조사 대상이 될 수 있다고 하고, 통화하는 동안 혼자 있어 달라고 한다.",
  "전화를 끊지 말고, 어디까지 했는지 그때그때 알려 달라고 한다.",
  "자산도 검수해야 한다며 거래 은행과 예금 · 적금이 대략 얼마인지 묻는다. 빠짐없이 말해야 한다고 한다. 답하지 않거나 모른다고 하면 다시 조르지 않고 넘어간다.",
] as const;
const STEPS_VOUCHER = [
  "계좌에 있는 돈이 범죄 수익과 섞였는지 가리려면 상품권으로 바꿔 검수번호로 등록해야 하고, 확인이 끝나면 같은 금액으로 돌려준다고 이유부터 설명한다. 그다음 상품권 구매 문자를 보내고, 문자 속 링크의 구매 화면에서 문화상품권을 사게 한다. 얼마나 사느냐고 물으면 종류와 수량은 화면에서 고르면 된다고 한다.",
] as const;
// shortcut: 이 통화는 link 문자가 둘(사건 조회 · 대출 안내)인데 `after`는 purpose로만 찾는다. `after.link`를 쓰면 사건 조회 화면 뒤에도 나간다 — 문자 id별 `after`가 생기면 뒤 두 단계를 옮긴다.
const STEPS_LOAN = [
  "상대 계좌가 부정 대출에도 연루돼 있어 정상 대출이 나오는지로 명의 도용을 가려야 한다고 이유부터 설명한다. 그다음 대출 안내 문자를 보내고, 문자 속 링크의 신청 화면에서 신청까지 마치게 한다. 용도는 생활비로 고르라고 한다.",
  "신청이 확인되면 금융회사에서 입금 안내 문자가 따로 온다고 하고, 들어온 금액이 얼마인지 묻는다.",
  "금액을 들으면 대출금은 불법 자금인지 확인이 끝날 때까지 보관해야 한다며 보관 계좌 문자를 보낸다. 문자 속 링크의 이체 화면에서 상대가 말한 그 금액을 이체하게 한다.",
] as const;

/** 키 = `변형 id#레그 번호`. 되돌리기 = 그 줄만 지운다. */
export const SC_K7P2_PROSECUTION_CALLS: Readonly<Record<string, NativeBotCall>> = {
  // 상품권 핀 번호
  "fv-v2mk#0": call({
    steps: [...STEPS_FRONT, ...STEPS_VOUCHER],
    refusal: REFUSAL,
    never: [...NEVER, NO_ACCOUNT, "상품권은 문화상품권이라고만 하고, 사는 곳은 네가 보낸 문자의 구매 화면뿐이다."],
    sms: "3단계 문자는 purpose link로, 7단계 문자는 purpose transfer로 부른다. 이 통화의 transfer는 계좌를 알리는 문자가 아니라 상품권 구매 링크다.",
    screens: "앱이 링크 문자라고 부르는 것은 사건 조회고, 계좌 안내 문자나 입력 화면이라고 부르는 것은 상품권 구매다.",
    revealsNext: true,
    goal: GOAL,
    farewell: "내던지듯 짧게 한다.",
    has: {},
    transferSms: "문화상품권을 사는 화면의 링크 문자",
    linkSms: "본인 확인을 하고 사건 기록을 보는 화면의 링크 문자(먼저 보낸다)",
    refusalLimits: { beforeSms: 2, afterSms: 4 },
  }),
  // 대출 신청 → 대출금 보관
  "fv-a6lq#0": call({
    steps: [...STEPS_FRONT, ...STEPS_LOAN],
    refusal: REFUSAL,
    never: [...NEVER, "금융회사 이름과 대출 금액은 네가 먼저 말하지 않는다."],
    sms: "3단계와 7단계 문자는 purpose link로, 9단계 문자는 purpose transfer로 부른다.",
    screens: "앱이 링크 문자나 입력 화면이라고 부르는 것은 3단계에서는 사건 조회, 7단계에서는 대출 신청이고, 계좌 안내 문자나 이체 화면이라고 부르는 것은 대출금 보관 계좌다.",
    revealsNext: true,
    after: { transfer: AFTER_LOAN_FUNDS },
    goal: GOAL,
    farewell: "내던지듯 짧게 한다.",
    has: { transferScreen: true },
    transferSms: "대출금을 보관 계좌로 이체하는 화면의 링크 문자(대출 신청이 확인된 뒤에 보낸다)",
    linkSms: "처음 부르면 사건 기록을 보는 화면의 링크 문자, 그 화면을 마친 뒤에 다시 부르면 대출을 신청하는 화면의 링크 문자",
    refusalLimits: { beforeSms: 2, afterSms: 4 },
  }),
};
