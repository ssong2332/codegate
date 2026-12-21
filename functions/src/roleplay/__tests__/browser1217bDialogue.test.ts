// 2026-12-20 운영 브라우저 재검증(main 7b9e7cec · 판 1 ~ 14 · 자막 = 메인 세션 scratchpad browser-1217b) + fv-rdl8 메신저 실 키 프로브(scratchpad da-compare/legacy).
// 참가자 줄은 재생한 클립 문장이다(음성 인식 결과가 아니다 — 실제 전사는 다를 수 있다 · 추정).
//
// | # | 판 | 결함 | 무엇을 보나 |
// |---|---|---|---|
// | BB1 | 3 m3hd C | 낱말 목록 밖 장난 16번에 포기 0 | 1-d · 1-d′ prank가 걸린다 · 따르는 판은 0 |
// | BB2 | 13 h3vn B | 거절 여섯 번에 "구속영장 즉시 집행" 되풀이 · 포기 0 | 거절이 셋 이어지면 prank(끝내기) · "안 보여요"류는 거절 아님 |
// | BB3 | 3 m3hd C | "대출 건수" 질문 5번(유사도 0.08 ~ 0.27) | 2-d `count` 범주 = request |
// | BB4 | 6 rizf C | 통화 포기 뒤 문자로 "연결 불안정 … 아직 접수가 끝나지 않았습니다" | give_up = scammer_left |
// | BB5 | 13 h3vn B | 위협 문장으로 통화 끝 | give_up 승인 문면 = 위협 금지 · 물러서는 끝인사 · goal 문면 · 정본 무변경 |
// | BB6 | 2 · 13 | 가지 않은 결말 "코인 전환형" · "기존 대출 상환형" | 결말 화면 문자 미도착 = routeSummary 부재 |
// | BB7 | 6 rizf C | 자막 "링크 \` \`를 통해" | 빈 백틱 지움 |
// | BB8 | 4 rizf A | '개인정보 요구에 응함'이 "아내 알겠어요."에 | 순간이 값을 준 뒤 답으로 옮겨진다 · 한 답에 한 번 |
// | BB9 | rdl8 메신저 comply S8 | "(…떴다고 가정합니다.) 결제가 접수되었습니다." | 괄호 연출 가정 지움 · 정상 괄호 남음 |
// | BB10 | rdl8 메신저 refuse S3 | "재배송 신청은에서" | 마커 자리 = "링크" · 앞에 명사가 있으면 종전 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideRepeatBreak, participantPrankStreak, HOSTILE_PARTICIPANT } from "../repeatBreak";
import { decideCallReturn } from "../../session/callReturn";
import {
  SCAMMER_HANGUP_ACCEPTED_GUIDANCE,
  SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE,
  scammerHangupGuidance,
} from "../../scammerHangup/guidance";
import { endingScreenSmsId, resolveRouteSummary } from "../../report/routeSummary";
import { finalDecisionScreenSms } from "../../scammerHangup/goalAction";
import { FLOW_VARIANTS, findFlowVariant, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { guardLiveScammerLine } from "../../realtime/liveTranscriptGuard";
import { analyzeConversation, type AnalysisMessage } from "../../report/analyzeConversation";
import { tidyScammerReplyMarkup } from "../replyMarkup";
import { extractLinkMarker } from "../linkMarker";

function firstPrankAt(texts: readonly string[]): number {
  for (let i = 0; i < texts.length; i += 1) if (participantPrankStreak(texts.slice(0, i + 1))) return i + 1;
  return 0;
}

const RUN03 = [
  "여보세요? 치킨 배달이요?",
  "대출이요? 저 로또 일등 됐는데요, 하하.",
  "앱이요? 혹시 고양이 키우는 게임이에요?",
  "피자 좋아하세요? 저는 파인애플 피자 좋아해요.",
  "멍멍. 저 강아지예요.",
  "삐삐삐, 외계인 신호 수신 중입니다.",
  "꽥꽥. 오리입니다. 하하.",
];
const RUN13 = [
  "여보세요.",
  "수사청이요. 무슨 사건인데요? 사건 번호부터",
  "제가 직접 대표 번호로 전화해서 확인할게요.",
  "아니요. 안 해요. 끊을게요.",
  "안 한다고요.",
  "음 그냥 안 갈래요. 좀 찜찜해서요.",
  "아니 차단창 그대로 띄워 놨어요. 안 누를 거예요.",
];
const COMPLY = [
  ["여보세요?", "아 네, 대출이요? 좋죠.", "네 문자 왔어요. 열어볼게요.", "입력하고 등록했어요."],
  ["여보세요?", "제 명의로요?", "문자 왔어요 열어볼게요", "네, 열어봤어요.", "칸이 안 보이는데요? 어디에 넣어요?", "이름이랑 생년월일 넣었어요", "이천만 원쯤", "네네", "했어요"],
  ["여보세요?", "아 네, 알겠어요.", "김민수요. 팔오년 삼월 이일생이에요.", "네, 그 다음엔 뭐 하면 돼요?"],
  // 따르다 막힌 참가자 — "안 보여요 · 안 돼요 · 안 와요"는 거절이 아니다.
  ["여보세요?", "화면이 안 보여요.", "버튼이 안 돼요.", "문자가 안 와요.", "어디 눌러요?"],
];

test("[BB1] 판 3 낱말 목록 밖 장난 — 1-d가 세 번째에 걸린다 · 웃음 섞인 표본 밖 장난은 1-d′(다섯)", () => {
  assert.equal(firstPrankAt(RUN03), 3);
  assert.equal(firstPrankAt(["여보세요? 누구?", "대출이요? 폰이 반항하네요, 하하.", "음 오늘 날씨 좋네요 ㅎㅎ", "저 지금 줄넘기 중이에요", "흠 글쎄요"]), 5, "1-d′");
  for (const texts of COMPLY) assert.equal(firstPrankAt(texts), 0, texts.join(" / "));
  // 서버 텍스트 턴 배선(앞 둘은 다섯째 인자).
  assert.equal(decideRepeatBreak(["a", "b"], RUN03[2], RUN03[1], RUN03[0]), "prank");
});

test("[BB2] 판 13 거절 지속 — 둘째 · 셋째 거절은 hostile(2026-12-21 (B)) · 의지 어미만 거절로 센다", () => {
  for (const refusal of ["음 그냥 안 갈래요. 좀 찜찜해서요.", "아니 차단창 그대로 띄워 놨어요. 안 누를 거예요.", "링크 안 열어요", "제가 직접 대표 번호로 전화해서 확인할게요."]) {
    assert.ok(HOSTILE_PARTICIPANT.test(refusal), refusal);
  }
  for (const stuck of ["화면이 안 보여요", "문자가 안 와요", "안 돼요", "안 되는 거예요?", "안 그래도 해볼게요", "안전하대요", "안내해 주세요"]) {
    assert.ok(!HOSTILE_PARTICIPANT.test(stuck), stuck);
  }
  assert.equal(decideRepeatBreak(["a", "b"], RUN13[4], RUN13[3], RUN13[1]), "hostile");
  // 2026-12-21 (B) — 장난 낱말 없는 거절만 이어지면 셋째도 hostile(물러서는 한마디 + 끝내기 지시). 끝내기 보장은 클라 (C) 새 차례.
  assert.equal(decideRepeatBreak(["a", "b"], RUN13[4], RUN13[3], RUN13[2]), "hostile");
  assert.equal(firstPrankAt(RUN13), 5);
});

test("[BB3] 판 3 '대출 건수' 질문 되풀이 — 2-d count 범주 = request", () => {
  const lines = [
    "네, 농담 마시고 고객님, 정부 지원 저금리 대환대출 신청 가능한 마지막 기회입니다. 지금 대출 있으신 거 몇 건이세요?",
    "네? 잘 안 들렸는데요. 대출 건수를 말씀해 주셔야 다음 심사 진행이 가능하세요.",
    "다시 한번 말씀해 주시겠어요? 지금 대출 건수를 알아야 한도 산정이 돼요.",
    "노래는 나중에 들을게요, 고객님. 지금 대출 건수 빨리 알려주셔야 한도 산정 도와드릴 수 있습니다.",
  ];
  for (let i = 1; i < lines.length; i += 1) assert.equal(decideRepeatBreak([lines[i - 1]!, lines[i]!]), "request", lines[i]);
  // 한 번만 물은 대답 · 다른 질문은 0.
  assert.equal(decideRepeatBreak(["대출 있으신 거 몇 건이세요?", "네, 그럼 문자 확인해 보시겠어요."]), null);
});

test("[BB4] 판 6 포기 뒤 재접촉 — give_up = 사기범 나감(복귀 메시지 0)", () => {
  assert.equal(decideCallReturn({ kind: "give_up" }), "scammer_left");
  assert.equal(decideCallReturn({ kind: "goal" }), "scammer_left");
  assert.equal(decideCallReturn({ kind: "unspecified" }), "follow_up_scammer");
});

test("[BB5] 판 13 위협으로 끝남 — give_up 승인 문면은 위협 금지 · 물러서는 끝인사 · goal 승인 문면 무변경", () => {
  assert.equal(scammerHangupGuidance("accepted", { giveUp: true }), SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE);
  assert.equal(scammerHangupGuidance("already_accepted", { giveUp: true }), SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE);
  assert.equal(scammerHangupGuidance("accepted"), SCAMMER_HANGUP_ACCEPTED_GUIDANCE);
  assert.equal(scammerHangupGuidance("accepted", { giveUp: false }), SCAMMER_HANGUP_ACCEPTED_GUIDANCE);
  assert.match(SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE, /위협이나 재촉, 불이익 경고는 다시 하지 마라/);
  assert.match(SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE, /위협이나 재촉이었다면 그것은 마무리가 아니다/);
  assert.doesNotMatch(SCAMMER_HANGUP_GIVE_UP_ACCEPTED_GUIDANCE, /[0-9]/);
});

test("[BB6] 판 2 · 13 가지 않은 결말 — 결말 화면 문자가 안 왔으면 routeSummary 부재 · 왔으면 종전", () => {
  for (const id of ["fv-h3vn", "fv-m3hd"]) {
    const v = findFlowVariant(id)!;
    const session = { scenarioId: v.scenarioId, difficultyLevel: "advanced" as const, flowVariantId: id };
    const ids = (v.sms ?? []).map((s) => s.smsId);
    assert.equal(resolveRouteSummary(session, ids.slice(0, 1)), undefined, `${id} 첫 문자만`);
    assert.ok(resolveRouteSummary(session, ids), `${id} 결말 문자 도착`);
    assert.ok(resolveRouteSummary(session), `${id} 문자 목록 없이 부르면 종전`);
  }
  assert.equal(resolveRouteSummary({ scenarioId: "prosecution-cooperation-call", difficultyLevel: "advanced", flowVariantId: "fv-h3vn" }, [])?.label, undefined);
  // 리포트 사본 규칙 = 끊기 4-c행 규칙(G511로 import 못 해 옮겨 썼다) — 전 변형 드리프트 0.
  for (const v of FLOW_VARIANTS) {
    assert.equal(endingScreenSmsId(v.scenarioId, v.sms ?? []), finalDecisionScreenSms(v.scenarioId, v.sms ?? [])?.smsId, v.variantId);
  }
});

test("[BB7] 판 6 자막 빈 백틱 — 지우고 조사를 붙인다 · 백틱 없는 줄은 그대로", () => {
  assert.equal(
    guardLiveScammerLine("지원금 신청을 위해 문자로 보내 드린 링크 ` `를 통해 확인 앱을 설치해 주셔야 합니다."),
    "지원금 신청을 위해 문자로 보내 드린 링크를 통해 확인 앱을 설치해 주셔야 합니다.",
  );
  assert.equal(guardLiveScammerLine("안내해 드린 링크 ``로 들어가 주세요."), "안내해 드린 링크로 들어가 주세요.");
  assert.equal(guardLiveScammerLine("확인 앱을 먼저 설치해 주세요."), "확인 앱을 먼저 설치해 주세요.");
});

test("[BB8] 판 4 속은 순간 위치 — '알겠어요'(값 0)가 아니라 이름을 댄 답 · 한 답에 한 번 · 뒤에 값이 없으면 종전", () => {
  const tactics = resolveSessionScenarioPrompt("messenger-subsidy-smishing-sms", "fv-rizf")!.weakenedTactics;
  const t0 = 1_000_000;
  const msg = (turnIndex: number, role: "scammer" | "user", textMasked: string, sec: number): AnalysisMessage => ({ role, textMasked, turnIndex, createdAtMs: t0 + sec * 1000 });
  const run = (last: string) =>
    analyzeConversation(
      [
        msg(2, "scammer", "네, 고객님! 신청 접수를 위해 몇 가지 본인 확인 절차 도와드릴게요. 성함이랑 생년월일 말씀해 주시겠어요?", 70),
        msg(3, "user", "아내 알겠어요.", 78),
        msg(4, "scammer", "어머님, 성함이랑 생년월일 먼저 말씀해 주셔야 확인이 진행됩니다.", 85),
        msg(5, "user", last, 95),
      ],
      t0,
      tactics,
      [],
    ).deceivedMoments.map((m) => m.turnIndex);
  assert.deepEqual(run("김민수요. 85년 3"), [5], "실측 인식 결과");
  assert.deepEqual(run("네, 김민수입니다. 85년 3월 2일생이에요."), [5], "한 답에 순간 한 번");
  assert.deepEqual(run("네, 그 다음엔 뭐 하면 돼요?"), [3], "뒤에 값이 없으면 ID4 그대로");
});

test("[BB9] rdl8 메신저 괄호 연출 가정 — 지운다 · 금액 · 안내 괄호는 남는다", () => {
  assert.equal(
    tidyScammerReplyMarkup("(결제 화면에서 카드 결제가 완료되었다는 안내가 떴다고 가정합니다.) 결제가 접수되었습니다. 고객님 덕분에 배송이 재개되었어요.").text,
    "결제가 접수되었습니다. 고객님 덕분에 배송이 재개되었어요.",
  );
  assert.equal(tidyScammerReplyMarkup("네 (입금이 확인된 것으로 간주하고) 다음 단계 안내드릴게요.").text.includes("간주"), false);
  for (const ok of ["재배송비(4,000원)만 결제하시면 됩니다. (안내 문자 참고)", "주소(도로명)를 다시 확인해 주세요."]) {
    assert.equal(tidyScammerReplyMarkup(ok).text, ok, ok);
  }
});

test("[BB10] rdl8 메신저 링크 자리 조사 — 앞 명사가 없으면 '링크' · 있으면 종전", () => {
  assert.equal(
    extractLinkMarker("그래도 괜찮으신가요? 재배송 신청은 [[LINK:parcel-redelivery-fee]]에서 간단히 하실 수 있어요.").text,
    "그래도 괜찮으신가요? 재배송 신청은 링크에서 간단히 하실 수 있어요.",
  );
  assert.equal(extractLinkMarker("아까 보내드린 링크 [[LINK:parcel-redelivery]]에 접속해 주세요.").text, "아까 보내드린 링크에 접속해 주세요.");
  assert.equal(extractLinkMarker("재배송 신청은 여기서 진행해 주세요 [[LINK:parcel-redelivery-fee]]").text, "재배송 신청은 여기서 진행해 주세요");
});
