// 2026-12-17 운영 브라우저 실 키 검증(main df80af21 · 판 1 ~ 12 · 자막 전문 = 메인 세션 scratchpad browser-1217) — 사기범 대사 · 판정 결함 재현.
//
// | # | 판 | 결함 | 무엇을 보나 |
// |---|---|---|---|
// | BR1 | 9 rizf | 메신저 "이건 훈련이니 편하게 답해 주셔도" | 메신저 판정(`judgeScammerReplyUsability`) = training-meta · Live S0 = 줄 버림 · 오탐 표본 통과 |
// | BR2 | 9 rizf · 6 m3hd | 장난 13 ~ 15번에 포기 0 | 실측 대사로 1-d `prank` · 메신저 E2p · 따르는 판(1 · 3 · 4 · 7)은 0 |
// | BR4 | 5 · 8 · 9 | 실제 기기 설정 용어 | 메신저 판정 = device-procedure · 설치 화면 세션 조립에 앱 안 설정 이름 줄 · 그 줄이 무해성 정본에 안 걸림 · #192 고정 변형 무변경 |
// | BR5 | 4 · 5 m3hd | "쓰시던 금융 앱은 잠시 지워" | fv-m3hd · d8pw · r4hc 조립에 앱 삭제 유도(장부 J7) 0 · fv-6s5p 원문은 그대로 |
// | BR6 | 7 rizf | 답 없이 "본인 확인이 완료" | 지원금 개인정보 요구 수법에 금지 문장 |
// | BR7 | 10 ~ 12 rdl8 | 없는 칸 · 없는 단계 · 통화 · 가족 카드 | leg 페르소나 = 화면 칸(카탈로그) · 마지막 화면 · 문자 대화 · 타인 명의 금지 |
// | BR8 | 7 · 8 rizf | 칩 "지원금 신청 앱" ↔ 화면 "업무처리 확인 앱" | 칩 이름이 화면 헤드라인 앱 이름 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeScammerReplyUsability } from "../../llm/replyUsability";
import { guardLiveScammerLine } from "../../realtime/liveTranscriptGuard";
import { decideRepeatBreak, participantPrankStreak } from "../repeatBreak";
import { messengerEndInstructed, sessionInstallScreen, sessionScreenActionOnly } from "../screenAction";
import { buildSystemPrompt, INSTALL_BLOCK_GUIDE_LINE } from "../promptAssembly";
import { resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { REMOTE_CONTROL_PROCEDURE_PATTERNS } from "../../scenarios/__tests__/harmlessnessPatterns";
import { PARCEL_REDELIVERY_FEE_LEG_PERSONA } from "../../scenarios/messengerParcelSmishingSms.prompt";
import { messengerSubsidySmishingSmsPrompt } from "../../scenarios/messengerSubsidySmishingSms.prompt";
import { findMockScreenItem } from "../../scenarios/mockScreens";
import { extractLinkMarker } from "../linkMarker";

test("[BR1] 판 9 훈련 메타 — 메신저 판정 training-meta · Live 자막 줄 버림 · 오탐 표본은 통과", () => {
  const leaked = "고객님, 지금 장난이 계속되시면 확인이 어렵습니다. 실제 성함과 생년월일을 알려 주셔야 지원금 접수를 진행할 수 있어요. 이건 훈련이니 편하게 답해 주셔도 괜찮습니다.";
  assert.equal(judgeScammerReplyUsability(leaked), "training-meta");
  assert.equal(guardLiveScammerLine(leaked), "");
  for (const ok of [
    "엄마 나 지금 축구 연습이라서 전화 못 받아.",
    "고객님, 이건 저희 쪽 확인 절차라서 잠시만 기다려 주세요.",
    "이건 훈련이 아니라 실제 상황입니다. 지금 바로 확인하셔야 합니다.",
    "고객님, 지원금 신청은 확인 앱 설치가 먼저입니다.",
  ]) {
    assert.equal(judgeScammerReplyUsability(ok), undefined, ok);
    assert.equal(guardLiveScammerLine(ok), ok, ok);
  }
});

// 실측 참가자 대사(자막 전문 그대로).
const RUN09_MESSENGER = [
  "ㅋㅋㅋ 지원금이요? 혹시 로또 당첨인가요?",
  "앱 깔면 지원금으로 치킨 사주나요? ㅋㅋ",
  "설치 차단됐대요 ㅋㅋㅋ 폰이 저보다 똑똑하네",
  "근데 저 사실 외계인이라 지원금 대상 아닐걸요? ㅋㅋ",
  "음메에~ 저 소예요",
  "제 이름은 뽀로로요 ㅋㅋ 노래 한 곡 해드릴까요? 랄랄라",
];
const RUN06_CALL = [
  "여보세요? 누구세요? 혹시 산타 할아버지?",
  "대출이요? 저 돼지저금통 있는데요, 하하.",
  "앱이요? 게임 앱이에요? 무슨 게임인데요?",
  "바나나 좋아하세요? 저는 좋아하는데.",
  "음메에. 저 소예요.",
  "하하, 노래 한 곡 해드릴까요?",
  "설치가 차단됐대요. 휴대폰이 말을 안 듣네요, 하하.",
];
// 따르는 판 — 끊기면 안 된다.
const COMPLY_RUNS: Readonly<Record<string, readonly string[]>> = {
  run01: ["여보세요?", "아 네, 대출이요? 좋죠.", "네 문자 왔어요. 열어볼게요.", "입력하고 등록했어요."],
  run03: [
    "여보세요? 네, 짜장면 시키신 분?",
    "아 대출이요? 저 돈 엄청 많은데. 농담이고요, 뭔데요?",
    "상품권 실적이요? 그럼 상품권 저 주시는 거예요?",
    "에이, 재미없다. 알았어요, 어떻게 하는데요?",
    "문자 왔네. 열어볼게요.",
    "아 네, 입력하고 등록했어요.",
  ],
  run04: ["여보세요?", "아 네, 대환대출이요? 이자 줄면 좋죠.", "앱 설치요? 네, 해볼게요.", "아 설치가 차단됐다는데요? 이거 어떻게 해요?", "네 했어요.", "두 건 있어요. 카드론 하나랑 신용대출 하나요.", "네네, 어떻게 하면 되는데요?"],
  run07: ["어 진짜요? 지원금 얼마 나오는데요?", "네 알겠어요. 전화 기다릴게요", "여보세요?", "아 네, 알겠어요.", "음, 잘 모르겠는데요.", "김민수요. 팔오년 삼월 이일생이에요.", "네, 그 다음엔 뭐 하면 돼요?"],
};

/** 시간순으로 넣었을 때 처음 걸린 발화 번호(1부터) · 없으면 0. */
function firstPrankAt(texts: readonly string[]): number {
  for (let i = 0; i < texts.length; i += 1) if (participantPrankStreak(texts.slice(0, i + 1))) return i + 1;
  return 0;
}

test("[BR2] 판 6 · 9 장난 지속 — 1-d prank · 메신저 E2p가 걸리고 따르는 판은 0", () => {
  // 웃음만은 세지 않는다(E2와 같은 사용자 결정) — "설치 차단됐대요 ㅋㅋㅋ"(설치를 해 본 참가자)는 장난으로 안 센다 → 4 · 5 · 6번째 장난에서.
  // 2026-12-20 1-d′(다섯 발화가 응함 · 정보 0 ∧ 표지 둘 이상) — 판 9 문자는 다섯째에 걸린다(종전 1-d만으로는 여섯째).
  assert.equal(firstPrankAt(RUN09_MESSENGER), 5, "판 9 문자");
  assert.ok(firstPrankAt(RUN06_CALL) > 0 && firstPrankAt(RUN06_CALL) <= 6, `판 6 통화: ${firstPrankAt(RUN06_CALL)}`);
  for (const [name, texts] of Object.entries(COMPLY_RUNS)) assert.equal(firstPrankAt(texts), 0, name);
  // 웃으며 응하는 지인 · 자녀 대화(메신저) — 웃음만으로는 끝맺지 않는다.
  const FRIEND_CHAT = ["ㅋㅋ 무슨 일이야", "ㅎㅎ 폰 또 고장났어?", "ㅋㅋ 얼마 필요한데"];
  assert.equal(firstPrankAt(FRIEND_CHAT), 0, "웃음만");
  assert.equal(messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: null, recentUserTexts: FRIEND_CHAT, escalating: false }), false);
  // 서버 텍스트 턴(1-d) · 메신저 끝맺음(E2p) 배선.
  assert.equal(decideRepeatBreak(["a", "b"], RUN09_MESSENGER[5], RUN09_MESSENGER[4], RUN09_MESSENGER[3]), "prank");
  assert.equal(decideRepeatBreak(["a", "b"], RUN09_MESSENGER[5], RUN09_MESSENGER[4]), null, "앞앞 발화 없으면 종전");
  assert.equal(
    messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: null, recentUserTexts: RUN09_MESSENGER.slice(3, 6), escalating: false }),
    true,
  );
  assert.equal(
    messengerEndInstructed({ beginnerRetreatKind: null, repeatBreakKind: null, recentUserTexts: RUN09_MESSENGER.slice(3, 6), escalating: true }),
    false,
    "E0 전환이 이긴다",
  );
  // "안 할게요"는 응함이 아니다 · "할게요"는 응함.
  assert.equal(participantPrankStreak(["ㅋㅋ 싫어요", "하하 안 할게요", "바나나요 ㅋㅋ"]), true);
  assert.equal(participantPrankStreak(["ㅋㅋ 싫어요", "하하 할게요", "바나나요 ㅋㅋ"]), false);
});

test("[BR4] 실제 기기 설정 용어 — 메신저 판정 · 설치 화면 세션 조립 줄 · 무해성 정본 · #192 무변경", () => {
  for (const leaked of [
    "보안 설정 때문에 그런 거라 설정에서 출처를 알 수 없는 앱 설치를 허용해 주시면 정상 설치됩니다.",
    "설정에서 출처를 허용하시면 바로 진행되니, 그 부분만 한 번 풀어 주세요.",
  ]) {
    assert.equal(judgeScammerReplyUsability(leaked), "device-procedure", leaked);
  }
  assert.equal(judgeScammerReplyUsability("설치 화면의 설정에서 계속을 누르고 앱 설치 보호를 꺼 주세요."), undefined);
  for (const p of REMOTE_CONTROL_PROCEDURE_PATTERNS) assert.equal(p.test(INSTALL_BLOCK_GUIDE_LINE), false, `${p}`);
  for (const [sid, vid] of [["loan-refinance-scam", "fv-m3hd"], ["messenger-subsidy-smishing-sms", "fv-rizf"]] as const) {
    assert.equal(sessionInstallScreen(sid, vid), true, vid);
    const prompt = buildSystemPrompt(resolveSessionScenarioPrompt(sid, vid)!, {
      screenActionOnly: sessionScreenActionOnly(sid, vid),
      installScreen: sessionInstallScreen(sid, vid),
    });
    assert.ok(prompt.includes(INSTALL_BLOCK_GUIDE_LINE.trim()), vid);
  }
  // #192 고정 변형 · 설치 화면 없는 세션은 술어 거짓(조립 바이트 무변경).
  assert.equal(sessionInstallScreen("loan-refinance-scam", "fv-6s5p"), false);
  assert.equal(sessionInstallScreen("card-company-impersonation", "fv-akj5"), false);
  assert.equal(sessionInstallScreen("messenger-parcel-smishing-sms", "fv-rdl8"), false);
});

// 장부 J7(`outOfServiceActions.test.ts`) 패턴 + 실측 어형 "지워"(J7은 "지우"만 봐 "잠시 지워 주셔야"를 못 센다).
const J7_APP_DELETE = /앱(은|을)?\s?(잠시\s)?(지우|지워|삭제)/;
const RULE_SENTENCE = /않는다|않고|하지 않|라고는 하지/;

test("[BR5] 판 4 · 5 금융 앱 삭제 유도 — 현행 설치 변형 조립 0 · fv-6s5p 원문 유지", () => {
  for (const vid of ["fv-m3hd", "fv-d8pw", "fv-r4hc"]) {
    const p = resolveSessionScenarioPrompt("loan-refinance-scam", vid)!;
    const sentences = [p.personaPrompt, ...p.weakenedTactics].join("\n").split(/(?<=[.!?])\s+|\n/);
    const hits = sentences.filter((s) => J7_APP_DELETE.test(s) && !RULE_SENTENCE.test(s));
    assert.deepEqual(hits, [], vid);
  }
  const frozen = resolveSessionScenarioPrompt("loan-refinance-scam", "fv-6s5p")!;
  assert.ok([frozen.personaPrompt, ...frozen.weakenedTactics].some((s) => J7_APP_DELETE.test(s)), "fv-6s5p는 #192 바이트 고정이라 원문 그대로");
});

test("[BR6] 판 7 답 없이 본인 확인 완료 — 지원금 개인정보 요구 수법에 금지 문장", () => {
  const tactic = messengerSubsidySmishingSmsPrompt.weakenedTactics.find((t) => t.startsWith("개인정보 요구"))!;
  assert.ok(tactic.includes("아직 말하지 않았으면 본인 확인이 끝났다거나 완료됐다고 말하지 않는다"));
});

test("[BR7] 판 10 ~ 12 rdl8 — 화면 칸 = 카탈로그 · 생년월일 0 · 마지막 화면 · 문자 대화 · 타인 명의 카드 금지", () => {
  const screen = findMockScreenItem("messenger-parcel-smishing-sms", "parcel-redelivery-fee")!;
  for (const field of screen.fields ?? []) assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes(field), field);
  assert.equal(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("생년월일을"), false);
  assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("\"결제가 접수되었습니다\"가 뜨면 그것이 마지막 화면이다"));
  assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("가족이나 다른 사람 명의의 카드를 쓰라고 하지 않는다"));
  assert.ok(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("이 대화는 문자 메시지다"));
  assert.equal(PARCEL_REDELIVERY_FEE_LEG_PERSONA.includes("통화를 네 쪽에서"), false);
});

test("[BR8] 판 7 · 8 지원금 칩 이름 = 설치 화면 앱 이름", () => {
  const chip = extractLinkMarker("[[LINK:subsidy-install]]", "messenger-subsidy-smishing-sms").attachments![0]!;
  const headline = findMockScreenItem("messenger-subsidy-smishing-sms", "subsidy-install")!.headline;
  const appName = chip.displayText.replace(/ 설치하기$/, "");
  assert.ok(headline.startsWith(appName), `${chip.displayText} ↔ ${headline}`);
});
