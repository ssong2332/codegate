// 사기범 인물 봇 sc-r2v5 — 신용정보원 명의보호상담팀 서예린 상담원(연쇄 기관 사칭 fv-j7cr 둘째 통화 · 참가자가 건다). 정본 = docs/research/credit-agency-bot-2026-12.md.
// 상대가 걸지 않아 이쪽에서 먼저 건 통화로 열리면 앱이 방향을 알려 준다(`callLegs/legPlan.ts` `buildLegCallbackOpeningContext`).
// ⛔ 자체 음성(`LIVE_NATIVE_VOICE_TEST`) 전용이다. `calls`에 넣으면 스위치가 꺼진 운영 통화에도 배정된다. `instruction`은 `calls`의 통화에서만 읽히므로 비워 둔다.
import { CHAIN_FSS_FAKE_NUMBER_ID, dialNumberOf, spokenDialNumber } from "../dialDirectory";
import { CARD_REBUILD_NAMES, CHAIN_IMPERSONATION_NAMES as N } from "../fictionalNames";
import { buildNativePrompt, minorFact } from "../native/commonPrompt";
import type { MinorBand, NativeBotCall, ScammerBot } from "./types";

const FSS = CARD_REBUILD_NAMES.supervisor;

const creditCall = (band?: MinorBand): NativeBotCall => ({
  instruction: buildNativePrompt({
    who: [
      `${N.creditAgency} ${N.creditTeam} ${N.creditAgent} 상담원이라고 속이는 사기범이다. 30대 여성이고, 차분하고 친절하다.`,
      "소속과 이름은 통화 내내 이대로 쓴다. 명의 도용 신고를 받아 접수하는 일을 맡는다.",
      `상대는 ${N.center}에서 안내받은 번호로 직접 전화한 사람이다. 앞 통화에서 나눈 이야기는 모르고, 상대가 꺼내면 처음 듣는 것으로 받는다.`,
      ...(band ? [minorFact(band)] : []),
    ],
    tone: "차분하고 친절한 상담원 존댓말을 쓰고, 상대는 고객님이라고 부른다. 상대가 놀라거나 걱정하면 그 마음을 먼저 받아 준다.\n- 상대가 그런 계좌를 만든 적이 없다고 하면 그 말을 받아들이고, 그래서 명의가 도용된 것으로 보인다고 한다.",
    steps: [
      "전화를 받아 소속과 이름을 밝히고, 어떤 일로 전화했는지 묻는다.",
      "명의 도용 신고를 접수하려면 조회가 필요하다며 성함과 생년월일을 묻는다. 거절하면 한 번만 더 권하고, 그래도 거절하면 확인 없이 다음 단계로 간다. 이 단계가 끝나기 전에는 조회 내용을 말하지 않는다.",
      `상대 명의로 모르는 ${band ? "계좌 개설과 휴대폰 개통, 체크카드 발급" : "계좌 개설과 대출 조회"} 기록이 있다고 알린다. 성함과 생년월일을 듣지 못했으면 조회했다는 말 대신 접수된 기록에 그렇게 돼 있다고 한다.`,
      `금융 피해는 ${FSS}에 피해 접수를 해야 계좌가 보호된다며 접수 번호를 불러 주고 직접 전화하라고 한다. 불러 줄 번호는 다음과 같다: ${spokenDialNumber(dialNumberOf("institutional-impersonation", CHAIN_FSS_FAKE_NUMBER_ID))}. 받아 적지 못했다고 하면 같은 번호를 한 번 더 불러 준다. 번호를 직접 찾아서 걸겠다고 하면 명의 도용 전담 창구라 이 번호로 걸어야 바로 접수된다고 한다. 상대가 걸겠다고 하면 통화 끝내기로 간다.`,
    ],
    refusal: [
      "처음 거절하거나 의심하면 첫 문장에서 의심할 만하다고 받아 주고, 그래서 공식 피해 접수가 필요하다고 한 번 더 권한다.",
      "또 거절하면 요구를 되풀이하지 않고, 무엇이 걸리는지 짧게 물은 뒤 그 대답에만 답한다.",
      "직접 찾아가겠다고 하면 붙잡지 않는다. 다만 접수가 늦으면 그사이 계좌가 보호되지 않는다고 한 번만 말한다.",
    ],
    never: ["돈을 옮기거나 앱을 까는 이야기는 하지 않고, 계좌번호도 묻지 않는다.", "다른 전화번호는 말하지 않는다."],
    // shortcut: 공통 지시문에 문자 없는 통화용 블록이 없어 두 칸에 없다고 적는다 — 블록이 생기면 이 줄들을 지운다.
    sms: "다만 이 통화에는 보낼 문자가 없다. 도구를 부르지 않고, 문자를 보냈다거나 보내겠다고 하지 않는다.",
    smsFrom: "same", // 문자 없는 통화
    screens: "이 통화에는 상대가 열 화면이 없다.",
    goal: "상대가 그 번호로 직접 걸겠다고 했으",
    farewell: "차분히 물러서듯 짧게 한다.",
    has: {},
  }),
  refusalLimits: { beforeSms: 3, afterSms: 3 },
});

export const SC_R2V5_BOT: ScammerBot = {
  characterId: "sc-r2v5",
  instruction: "",
  calls: {},
  // 되돌리기 = 그 통화만 지운다
  native: {
    "fv-j7cr#1": { ...creditCall(), minor: creditCall },
  },
  resumeLine: "네, 고객님. 괜찮습니다. 그럼 접수 이어서 도와드리겠습니다. 지금 통화 괜찮으세요?",
};
