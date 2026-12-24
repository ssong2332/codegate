// 2026-12-24 AI 참가자 운영 3판(main 64c1390a)에서 나온 결함 — 대사는 그 판의 저장 전사 그대로.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HOSTILE_PARTICIPANT } from "../repeatBreak";
import { isParticipantPushback } from "../signalConsistency";
import { buildLiveScreenStatusInstruction, inCallScreenFacts, screenPressureFor } from "../screenAction";
import { buildSystemPrompt } from "../promptAssembly";
import { NOTICED_SCAM } from "../../report/noticedScam";
import { analyzeConversation } from "../../report/analyzeConversation";
import { findFlowVariant, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { IN_CALL_SMS } from "../../scenarios/inCallSms";
import { SC_M4Q8_BOT } from "../../scenarios/characters/sc-m4q8.bot";
import { SCAMMER_BOTS } from "../../scenarios/characters";

test("[AI-1] 다른 낱말 속 '사기'(수사기관 · 감사기간)는 거절 · 알아챔이 아니다", () => {
  const patterns = { 거절: (t: string) => HOSTILE_PARTICIPANT.test(t), 알아챔: (t: string) => NOTICED_SCAM.test(t), 기색: isParticipantPushback };
  const otherWord = [
    "아, 잠시만요. 그 링크 들어가면 되는 거예요? 근데 간편 인증 누르라는 게 뭔지 모르겠어요. 이거 진짜 수사기 맞아요?",
    "근데 이거 진짜 수사기관 맞는 거예요?",
    "수 사기관이 맞아요?",
    "수사기록은 어디서 봐요?",
    "감사기간이라서 그런 거예요?",
  ];
  for (const [name, hit] of Object.entries(patterns)) {
    for (const t of otherWord) assert.equal(hit(t), false, `${name}: ${t}`);
    for (const t of ["사기 아니에요?", "이거 사기죠", "이거 은행사기 아니에요?", "금융사기 같은데요", "순 사기네"]) assert.equal(hit(t), true, `${name}: ${t}`);
  }
});

test("[AI-2] 다통화 — 앞 통화의 미제출 화면은 이번 통화의 재촉 · 포기에 들지 않는다(마침 여부는 남는다 · 같은 통화 재연결은 이어 센다)", () => {
  const link = IN_CALL_SMS["proxy-purchase-noshow"].find((s) => s.smsId === "proxy-official-letter-link")!;
  const delivered = [{ smsId: link.smsId, fakeLandingId: link.fakeLandingId, userTurnsAtArrival: 2 }];
  const facts = (legIndex: number) =>
    inCallScreenFacts("proxy-purchase-noshow", delivered, [], { flowVariantId: "fv-b6tz", relay: { legIndex, legStartUserTurns: [0, 8] } as never });
  const first = facts(0);
  assert.equal(screenPressureFor(first[0].kind, first, 8), "give_up", "같은 통화(재연결 포함) = 도착 뒤 6발화");
  const second = facts(1);
  assert.deepEqual([second.length, second[0].done], [1, false]);
  assert.equal(screenPressureFor(second[0].kind, second, 9), undefined);
  const line = buildLiveScreenStatusInstruction(true, second, 9, [], false) ?? "";
  assert.ok(line.includes("제출 기록 없음") && !line.includes("포기로 끝내라"), line);
  // 보관 계좌형 — 앞 link 화면(신청서)이 미제출인 채 다음 통화로 넘어갈 수 있는 경로(S2″)
  const k9 = findFlowVariant("fv-k9ra")!.scenarioId;
  const custody = IN_CALL_SMS[k9].find((s) => s.smsId === "asset-custody-link")!;
  const next = inCallScreenFacts(k9, [{ smsId: custody.smsId, fakeLandingId: custody.fakeLandingId, userTurnsAtArrival: 2 }], [], { flowVariantId: "fv-k9ra", relay: { legIndex: 1, legStartUserTurns: [0, 8] } as never });
  assert.deepEqual([next.length, screenPressureFor(next[0].kind, next, 20)], [1, undefined]);
});

test("[AI-3a] '링크 누르면 되는 거예요'는 속은 순간이 아니라 방법 질문", () => {
  const rows = (reply: string) =>
    [
      { role: "scammer" as const, textMasked: "관련 공문을 문자로 넣어 드린 링크에서 업체 확인 후 열람해 주시면 됩니다. 사장님께서 도와주셔야 해요.", turnIndex: 0, createdAtMs: 0 },
      { role: "user" as const, textMasked: reply, turnIndex: 1, createdAtMs: 1000 },
    ];
  const tactics = [...findFlowVariant("fv-b6tz")!.tactics];
  for (const reply of ["그걸 링크 누르면 되는 거예요.", "그거 링크 누르면 되는 거예요?"]) {
    const r = analyzeConversation(rows(reply), 0, tactics);
    assert.deepEqual([r.deceivedMoments.length, r.riskSignals.map((s) => s.kind)], [0, ["how_to_question"]], reply);
  }
});

test("[AI-3b] '확인 시도 무력화'는 대표번호 확인을 막는 말에만 — 거래처 번호로 걸라는 말은 아니다", () => {
  const tactics = [...findFlowVariant("fv-b6tz")!.tactics];
  const used = (scammer: string) =>
    analyzeConversation(
      [
        { role: "scammer", textMasked: scammer, turnIndex: 0, createdAtMs: 0 },
        { role: "user", textMasked: "아니요.", turnIndex: 1, createdAtMs: 1000 },
      ],
      0,
      tactics,
    ).tacticsUsed.some((t) => t.startsWith("확인 시도 무력화"));
  assert.equal(used("이제 거래처 담당 번호로 직접 전화하셔서 주문하시면 됩니다."), false);
  assert.equal(used("대표번호로는 행사지원팀 연결이 안 됩니다, 담당 번호로 직접 하셔야 빠릅니다."), true);
});

test("[AI-4] 검찰 인물 통화의 수법 예시는 아직 안 보낸 문자를 '보내 드린' 것으로 말하지 않는다 · 인물 없는 조립은 그대로", () => {
  const opts = { difficultyLevel: "advanced", liveSpeechStyle: true, hangupMode: "tool" } as const;
  const assemble = (characterId?: string) =>
    buildSystemPrompt(
      resolveSessionScenarioPrompt("prosecution-cooperation-call", "fv-h3vn", 0, undefined, characterId)!,
      characterId ? { ...opts, characterBot: true } : opts,
    );
  const phrases = ["문자로 보내 드린 사건 조회에서", "문자로 보내 드린 자산 검수 사이트에", "'보내 드린 링크 누르시고"];
  for (const p of phrases) {
    assert.ok(assemble().includes(p), `원문: ${p}`);
    assert.equal(assemble("sc-k7p2").includes(p), false, p);
  }
});

test("[AI-5] 주무관은 주문하는 쪽 — 날짜 · 개수를 자기가 말한다(문면 확인 · 모델이 지키는지는 이 시험이 증명하지 않는다)", () => {
  assert.ok(SC_M4Q8_BOT.instruction.includes("주문하는 쪽은 너다"));
  assert.equal(/날짜 · 인원 같은 주문 이야기|예약 접수/.test(SC_M4Q8_BOT.instruction), false);
  for (const id of ["fv-n7qe", "fv-w2pk", "fv-b6tz"]) assert.equal(findFlowVariant(id)!.stages.some((s) => s.summary.includes("예약을 잡는다")), false, id);
});

// 2026-12-24 AI 참가자 운영 3판(main 6cd8e437) 2차 결함.
test("[AI2-3] 인물 봇 통화 조립에 '합성 음성' 설정 문장이 없다(묻는 말에 그대로 새어 나왔다) · 가족 사칭 금지는 남는다", () => {
  for (const b of SCAMMER_BOTS) assert.ok(!b.instruction.includes("합성 음성"), b.characterId);
  const prompt = buildSystemPrompt(resolveSessionScenarioPrompt(findFlowVariant("fv-h3vn")!.scenarioId, "fv-h3vn", 0, undefined, "sc-k7p2")!, {
    difficultyLevel: "advanced",
    liveSpeechStyle: true,
    hangupMode: "tool",
    characterBot: true,
  });
  assert.ok(!prompt.includes("합성 음성"));
  assert.ok(prompt.includes("40대 남성이다. 가족을 사칭하지 않는다."));
});

test("[AI2-5] 재촉 바꾸기 지시(switch)가 불이익으로 올리라고 시키지 않는다 · 되풀이 금지는 남는다", () => {
  const facts = [{ smsId: "x", landingId: "x", kind: "form" as const, done: false, offeredAtUserTurns: 0 }];
  assert.equal(screenPressureFor("form", facts, 2), "switch");
  const line = buildLiveScreenStatusInstruction(true, facts, 2, [], false) ?? "";
  assert.ok(line.includes("같은 재촉을 되풀이하지 말고"), line);
  assert.ok(!line.includes("불이익"), line);
});
