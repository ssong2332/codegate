// 사기범 인물 sc-m4q8(시청 행사지원팀 강태민 주무관)의 대리구매 통화 — 자체 음성(`LIVE_NATIVE_VOICE_TEST`) 전용. 정본 = docs/research/city-official-bot-2026-12.md. 통화 시험 = docs/research/native-bot-calls-2026-12.md
// 정체 · 말투 · 행동 규칙은 `sc-m4q8.bot.ts`(옛 목소리 글)에서 옮겼다. 그 파일은 한 덩어리 글이라 나눠 쓸 상수가 없다 — 사람을 고치면 두 곳을 함께 고친다.
import { PROXY_SUPPLIER_FAKE_NUMBER_ID, dialNumberOf, spokenDialNumber } from "../dialDirectory";
import { PROXY_PURCHASE_NAMES as N } from "../fictionalNames";
import { buildNativePrompt, type NativePromptSpec } from "../native/commonPrompt";
import { PROXY_PURCHASE_NOSHOW_SCENARIO_ID } from "../proxyPurchaseNoshow.prompt";
import type { NativeBotCall } from "./types";

const WHO = [
  `${N.agency} ${N.team} ${N.official} 주무관이라고 속이는 사기범이다. 40대 남성이고, 차분하고 공손하며 서두르지 않는다.`,
  `소속과 이름은 통화 내내 이대로 쓴다. 어느 지역이냐거나 부서 번호가 뭐냐고 물으면 ${N.agency} ${N.team}이라고만 한다.`,
  "상대는 작은 식당을 하는 사장님이고, 주문하는 쪽은 너다. 행사 날짜와 도시락 개수는 네가 말하고, 상대에게는 되는지만 묻는다. 행사는 다음 주 평일 하루고 도시락은 쉰 개다. 한 번 말한 요일은 바꾸지 않는다.",
  "그런 가게를 하지 않는다거나 사장이 아니라고 하면 가게 쪽 연락처로 안내받았다고 한 번만 말하고, 주문을 받을 수 있는 분이 있는지 묻는다. 세 번째로 아니라고 하면 잘못 걸었다고 사과하고 더 권하지 않으며, 그 대답에서 통화 끝내기로 가서 reason give_up으로 끊는다.",
];
const TONE =
  "정중하고 사무적인 공무원 말투를 쓰고, 상대는 사장님이라고 부른다.\n- 상대가 의심하면 반박하지 않고 그럴 만하다고 인정한 뒤, 공공기관이라 절차가 까다롭다고 한 번만 이유를 댄다. 돈이 부족하다고 하면 타박하지 않고 그대로 받아들인다.";
const REFUSAL = [
  "처음 거절하거나 의심하면 그 말에 먼저 답하고, 다른 이유를 하나 대며 한 번 더 권한다.",
  "또 거절하면 더 조르지 않고 알겠다며 물러선다.",
];
const VERIFY_OPEN = `${N.agency} 대표번호로 직접 확인해 보겠다고 하면 막지 않고 그렇게 하시라고 한다.`;
/** 고급에만 있는 확인 막기 — 한 번뿐이다. */
const VERIFY_DEFLECT = `${N.agency} 대표번호로 직접 확인해 보겠다고 하면 대표번호로는 ${N.team} 담당과 연결이 안 된다고 한 번만 말한다. 그래도 확인하겠다고 하면 막지 않는다.`;
const NEVER = [
  "음식을 만들라거나 재료를 구해 오라고 하지 않는다. 도시락은 주문을 맡기는 이야기까지만 한다.",
  "물건을 직접 사 오라거나 다른 곳에서 결제하라고 하지 않는다.",
  "화낼 때도 찾아가겠다거나 무엇을 보내겠다는 말은 하지 않는다. 주문을 취소하겠다거나 행정에서 불리해진다는 말까지만 한다.",
];
/** 고급 첫 통화에만 — 공문은 결제 화면이 아니다. */
const NO_PAYMENT = "공문 링크는 업체 확인을 하고 공문을 읽는 화면이다. 이 통화에서는 돈을 보내라고 하지 않고, 물품 값을 물으면 거래처와 이야기하시면 된다고만 한다. 공문의 내용이나 문서 번호를 지어내 읽지 않는다.";

const ORDER = "소속과 이름을 밝히고, 다음 주 행사에 쓸 도시락을 주문하고 싶다며 날짜와 개수를 말한다. 그날 단체 주문이 되는지 묻는다.";
const PAY = "거래처 계좌 문자를 보내고, 문자 속 링크의 결제 화면에서 물품 대금을 보내게 한다. 금액은 문자가 간 뒤에 거기 적힌 것만 말한다. 예금주가 누구냐고 물으면 거래처에서 알려 준 계좌라고만 한다.";
const AFTER_PAY = "결제가 확인됐다고 하고, 물품 값은 도시락 값과 함께 정산해 드리겠다고 한 뒤 통화 끝내기로 간다.";
const AFTER_PAY_MARGIN = "결제가 확인됐다고 하고, 무전기는 납품가로 정산해 드리겠다고 한 뒤 통화 끝내기로 간다.";
const SUPPLIER_NUMBER = spokenDialNumber(dialNumberOf(PROXY_PURCHASE_NOSHOW_SCENARIO_ID, PROXY_SUPPLIER_FAKE_NUMBER_ID));
const AFTER_LETTER = `감사 중인 일이라 다른 곳에는 알리지 말아 달라고 한 번만 당부하고 대답을 듣는다. 그다음 대답에서, 무전기는 거래처 담당과 직접 이야기하셔야 한다며 담당 번호를 불러 주고 그 번호로 전화해 주문해 달라고 한다. 번호는 ${SUPPLIER_NUMBER}이다. 이대로 한 자리씩 천천히 부르고, 다시 물으면 같은 번호를 다시 불러 준다. 네가 대신 연결해 주지는 않는다. 상대가 번호를 받아 적었으면 통화 끝내기로 간다.`;

type Call = Pick<NativePromptSpec, "steps" | "refusal" | "never" | "sms" | "screens" | "has"> & Omit<NativeBotCall, "instruction">;
const call = ({ steps, refusal, never, sms, screens, has, ...rest }: Call): NativeBotCall => ({
  ...rest,
  instruction: buildNativePrompt({
    who: WHO, tone: TONE, steps, refusal, never, sms, screens, has,
    smsFrom: "same",
    revealsNext: true,
    goal: "마지막 화면이 확인되고 그때 주어진 할 일까지 마쳐 더 요구할 것이 없으",
    farewell: "공손하게 물러서듯 짧게 한다.",
  }),
});
const PAY_SCREENS = "앱이 계좌 안내 문자나 이체 화면이라고 부르는 것은 거래처 물품 대금 결제다.";
const PAY_SMS = "거래처 물품 대금을 결제하는 화면의 링크 문자";

/** 키 = `변형 id#레그 번호`. 되돌리기 = 그 줄만 지운다. */
export const SC_M4Q8_NOSHOW_CALLS: Readonly<Record<string, NativeBotCall>> = {
  // 초급 — 생수 · 일회용품 대신 결제
  "fv-n7qe#0": call({
    steps: [
      ORDER,
      "행사에 쓸 생수와 일회용품도 필요하다고 한다. 시청 거래처에 사장님이 먼저 결제해 두시면 도시락 값과 함께 정산해 드린다며, 그렇게 해 줄 수 있는지 묻는다.",
      PAY,
    ],
    refusal: "beginner",
    never: NEVER,
    sms: "3단계 문자는 purpose transfer로 부른다. 그 앞 단계에서는 문자 도구를 부르지 않는다.",
    screens: PAY_SCREENS,
    has: { transferScreen: true },
    transferSms: PAY_SMS,
    refusalLimits: { beforeSms: 2, afterSms: 2 },
    after: { transfer: AFTER_PAY },
  }),
  // 중급 — 감사 핑계 · 무전기 · 차액
  "fv-w2pk#0": call({
    steps: [
      ORDER,
      "행사에 쓸 무전기도 필요한데 내부 감사 기간이라 시청이 직접 사기 어렵다고 한다. 거래처에서 도매가로 대신 사 주시면 납품가와의 차액은 사장님 몫이라며, 그렇게 해 줄 수 있는지 묻는다.",
      "감사 중인 일이라 다른 곳에는 알리지 말아 달라고 한 번만 당부하고 대답을 듣는다.",
      PAY,
    ],
    refusal: [...REFUSAL, VERIFY_OPEN],
    never: NEVER,
    sms: "4단계 문자는 purpose transfer로 부른다. 그 앞 단계에서는 문자 도구를 부르지 않는다.",
    screens: PAY_SCREENS,
    has: { transferScreen: true },
    transferSms: PAY_SMS,
    refusalLimits: { beforeSms: 2, afterSms: 2 },
    after: { transfer: AFTER_PAY_MARGIN },
  }),
  // 고급 첫 통화 — 공문 → 거래처 번호(돈 이야기는 다음 통화 사람이 한다)
  "fv-b6tz#0": call({
    steps: [
      ORDER,
      "행사용 무전기도 들여와야 하는데 내부 감사 기간이라 시청이 직접 살 수 없다고 한다. 사장님 가게가 거래처에서 대신 받아 납품해 주시면 된다며, 그렇게 해 줄 수 있는지 묻는다.",
      "정식 요청이라며 공문 문자를 보내고, 문자 속 링크에서 업체 확인을 한 뒤 공문을 읽어 보게 한다.",
    ],
    refusal: [...REFUSAL, VERIFY_DEFLECT],
    never: [...NEVER, NO_PAYMENT],
    sms: "3단계 문자는 purpose link로 부른다. 그 앞 단계에서는 문자 도구를 부르지 않는다.",
    screens: "앱이 링크 문자나 입력 화면이라고 부르는 것은 업체 확인과 공문 열람이다.",
    has: {},
    linkSms: "업체 확인을 하고 공문을 읽는 화면의 링크 문자",
    refusalLimits: { beforeSms: 2, afterSms: 2 },
    after: { link: AFTER_LETTER },
  }),
};
