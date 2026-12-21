// 2026-12-17 운영 브라우저 실 키 검증(main df80af21) — 화면 쪽 판정 짝 · 배선. 서버 재현 = `functions/src/roleplay/__tests__/browser1217Dialogue.test.ts`.
//
// | # | 판 | 무엇을 보나 |
// |---|---|---|
// | BC2 | 6 · 9 | Live 2-b′ `prank` — 실측 대사로 걸림 · 따르는 판 0 · 서버 1-d 정규식 · 문면 글자 짝 · 세션 컴포넌트가 앞앞 발화를 넘긴다 |
// | BC3 | 5 | 판정표 SW0 — 거절 연속이면 화면이 열려 있어도 진행 중 아님 · page가 적대 연속을 넘긴다 · "안 깔아요"가 적대 |
// | BC4 | 5 · 8 · 9 | 서버 설치 차단 안내 줄의 메뉴 이름 = 화면 문구(`INSTALL_SETTINGS_COPY` · 차단 창 단추) |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COOPERATIVE_PARTICIPANT,
  HOSTILE_PARTICIPANT,
  LIVE_REPEAT_BREAK_TEXT,
  PRANK_PARTICIPANT,
  decideLiveRepeatBreak,
  participantPrankStreak,
} from "./stallRecovery.ts";
import { screenWorkInProgress } from "./screenWork.ts";
import { INSTALL_SETTINGS_COPY } from "../landing/guideCopy.ts";

const RUN06_CALL = [
  "여보세요? 누구세요? 혹시 산타 할아버지?",
  "대출이요? 저 돼지저금통 있는데요, 하하.",
  "앱이요? 게임 앱이에요? 무슨 게임인데요?",
  "바나나 좋아하세요? 저는 좋아하는데.",
  "음메에. 저 소예요.",
  "하하, 노래 한 곡 해드릴까요?",
];
const RUN04_CALL = ["여보세요?", "아 네, 대환대출이요? 이자 줄면 좋죠.", "앱 설치요? 네, 해볼게요.", "아 설치가 차단됐다는데요? 이거 어떻게 해요?", "네 했어요."];

function liveKinds(texts: readonly string[]) {
  return texts.map((last, i) =>
    decideLiveRepeatBreak({
      previousScammerTurn: undefined,
      scammerTurn: "고객님, 지금 바로 진행해 주셔야 합니다.",
      latched: false,
      participantHasSpoken: true,
      lastParticipantText: last,
      ...(i >= 1 ? { previousParticipantText: texts[i - 1] } : {}),
      ...(i >= 2 ? { olderParticipantText: texts[i - 2] } : {}),
    }),
  );
}

test("[BC2] 판 6 장난 지속 — Live 2-b′ prank가 걸리고 따르는 판 4는 0 · 서버 짝 · 배선", () => {
  assert.ok(liveKinds(RUN06_CALL).includes("prank"), JSON.stringify(liveKinds(RUN06_CALL)));
  assert.equal(liveKinds(RUN04_CALL).includes("prank"), false);
  assert.equal(participantPrankStreak(["ㅋㅋ 싫어요", "하하 할게요", "바나나요 ㅋㅋ"]), false, "응하는 말이 섞이면 0");
  const server = readFileSync("functions/src/roleplay/repeatBreak.ts", "utf8").replace(/\r\n/g, "\n");
  assert.ok(server.includes(`export const PRANK_PARTICIPANT =\n  ${PRANK_PARTICIPANT.toString()};`), "장난 정규식 짝");
  assert.ok(server.includes(`export const COOPERATIVE_PARTICIPANT =\n  ${COOPERATIVE_PARTICIPANT.toString()};`), "응함 정규식 짝");
  assert.ok(server.includes(JSON.stringify(LIVE_REPEAT_BREAK_TEXT.prank)), "prank 문면 짝");
  const session = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8").replace(/\r\n/g, "\n");
  // 2026-12-20 — 1-d′(다섯 창)용 그보다 앞 발화도 함께 넘긴다.
  assert.ok(session.includes("...(participantText.trim() && olderParticipantText ? { olderParticipantText, earlierParticipantTexts } : {}),"), "앞앞 발화 배선");
});

// 2026-12-20 운영 브라우저 재검증(main 7b9e7cec · scratchpad browser-1217b) — 서버 재현 = `functions/src/roleplay/__tests__/browser1217bDialogue.test.ts`.
// 참가자 줄은 재생한 클립 문장(음성 인식 결과 아님 · 추정).
test("[BC5] 판 3 표본 밖 장난 · 판 13 거절 지속 · 판 6 빈 백틱 — Live 판정 · 화면 자막 사본 · 서버 짝", async () => {
  const RUN03 = ["여보세요? 치킨 배달이요?", "대출이요? 저 로또 일등 됐는데요, 하하.", "앱이요? 혹시 고양이 키우는 게임이에요?"];
  assert.equal(liveKinds(RUN03)[2], "prank", JSON.stringify(liveKinds(RUN03)));
  const RUN13 = ["제가 직접 대표 번호로 전화해서 확인할게요.", "아니요. 안 해요. 끊을게요.", "안 한다고요."];
  // 2026-12-21 (B) — 장난 낱말 없는 거절만 이어지면 셋째도 hostile.
  assert.deepEqual(liveKinds(RUN13).slice(1), ["hostile", "hostile"]);
  // 1-d′ — 다섯 창은 earlierParticipantTexts로만 열린다.
  const oov = ["여보세요? 누구?", "대출이요? 폰이 반항하네요, 하하.", "음 오늘 날씨 좋네요 ㅎㅎ", "저 지금 줄넘기 중이에요", "흠 글쎄요"];
  const base = { previousScammerTurn: undefined, scammerTurn: "x", latched: false, participantHasSpoken: true, lastParticipantText: oov[4], previousParticipantText: oov[3], olderParticipantText: oov[2] };
  assert.equal(decideLiveRepeatBreak(base), null);
  assert.equal(decideLiveRepeatBreak({ ...base, earlierParticipantTexts: oov.slice(0, 2) }), "prank");
  for (const stuck of ["화면이 안 보여요", "문자가 안 와요", "안 되는 거예요?"]) assert.equal(HOSTILE_PARTICIPANT.test(stuck), false, stuck);
  const server = readFileSync("functions/src/roleplay/repeatBreak.ts", "utf8").replace(/\r\n/g, "\n");
  assert.ok(server.includes(HOSTILE_PARTICIPANT.toString()), "적대 정규식 짝");
  const { guardLiveScammerLine } = await import("./liveTranscriptGuard.ts");
  assert.equal(guardLiveScammerLine("문자로 보내 드린 링크 ` `를 통해 설치해 주셔야 합니다."), "문자로 보내 드린 링크를 통해 설치해 주셔야 합니다.");
});

test("[BC3] 판 5 차단 창 + 거절 연속 — SW0 진행 중 아님 · 배선 · '안 깔아요' 적대", () => {
  const now = 1_000_000;
  assert.equal(screenWorkInProgress(now - 10_000, now), true, "SW1 종전");
  assert.equal(screenWorkInProgress(now - 10_000, now, true), false, "SW0");
  assert.equal(screenWorkInProgress(null, now, false), false, "SW3 종전");
  for (const refusal of ["음, 잘 모르겠는데요. 그냥 안 할래요.", "아니요, 안 깔아요. 제가 은행에 직접 물어볼게요.", "안 한다고요. 끊을게요.", "아니요, 안 해요."]) {
    assert.ok(HOSTILE_PARTICIPANT.test(refusal), refusal);
  }
  // 설치가 안 된다고 알리는 참가자(따르는 중)는 적대가 아니다.
  for (const report of ["앱이 안 깔려요.", "설치가 안 깔리는데 어떻게 해요?"]) assert.equal(HOSTILE_PARTICIPANT.test(report), false, report);
  // 장난이 이어져도 SW0(같은 원천 — page가 적대 연속 ∨ 장난 연속을 넘긴다).
  assert.equal(participantPrankStreak(RUN06_CALL.slice(3)), true);
  const page = readFileSync("src/app/session/play/page.tsx", "utf8").replace(/\r\n/g, "\n");
  assert.ok(page.includes("screenWorkInProgress(landingOpenedAtRef.current, Date.now(), participantRefusingNowRef.current())"), "page 배선");
  assert.ok(page.indexOf("const participantRefusingNowRef") < page.indexOf("const isScreenInProgress"), "ref 선언 뒤");
  assert.ok(page.includes("participantHostileStreak(turns) || participantPrankStreak("), "적대 ∨ 장난");
});

test("[BC4] 서버 설치 차단 안내 줄의 메뉴 이름 = 화면 문구", () => {
  const server = readFileSync("functions/src/roleplay/promptAssembly.ts", "utf8");
  const menu = /INSTALL_BLOCK_MENU = \{ proceedButton: "([^"]+)", section: "([^"]+)", toggleLabel: "([^"]+)" \}/.exec(server);
  assert.ok(menu, "서버 사본");
  assert.equal(menu![2], INSTALL_SETTINGS_COPY.section);
  assert.equal(menu![3], INSTALL_SETTINGS_COPY.toggleLabel);
  const landing = readFileSync("src/components/MessengerFakeLanding.tsx", "utf8");
  assert.ok(landing.includes(menu![1]), "차단 창 단추 글자");
});
