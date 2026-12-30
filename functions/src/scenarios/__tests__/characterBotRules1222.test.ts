// 2026-12-22 운영 확인(인물 독립 봇 #785 브라우저 2판) 결함 2 · 3 — 사용자 지시 "각 봇에 규칙으로 명시해서 사용하지 않는 시나리오에서 따르지 않도록".
// 규칙은 인물 봇 문서(`characters/sc-*.bot.ts`)에만 · 코드 분기(방향 표식)는 인물 봇 통화에만 · 인물 없는 통화 = 종전 바이트.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { FLOW_VARIANTS, findFlowVariant, resolveSessionScenarioPrompt, type FlowVariant } from "../flowVariants";
import { SCAMMER_BOTS, characterBotCall, characterCalledFirstOpening } from "../characters";
import { SCAMMER_CHARACTERS, characterAngerLine, findScammerCharacter } from "../scammerCharacters";
import { buildSystemPrompt } from "../../roleplay/promptAssembly";
import { CASE_RECORD_NAMES } from "../fictionalNames";
import { LANDING_FORM_SUBMITTED_INSTRUCTION, LANDING_SUBMITTED_INSTRUCTION } from "../../inCallSms/confirmResult";
import { buildLegCallbackOpeningContext, planLegStart, type RelayState } from "../../callLegs/legPlan";

const read = (rel: string) => readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");
/** 봇 문서를 쓰는 봇(자체 음성 전용 봇 = `calls`가 비어 문서가 없다). */
const DOC_BOTS = SCAMMER_BOTS.filter((b) => Object.keys(b.calls).length > 0);
const bot = (id: string) => SCAMMER_BOTS.find((b) => b.characterId === id)!;
/** 봇 통화 조립(Live 토큰과 같은 옵션 꼴). */
const assembled = (variantId: string, legIndex: number, characterId: string) => {
  const v = findFlowVariant(variantId)!;
  return buildSystemPrompt(resolveSessionScenarioPrompt(v.scenarioId, variantId, legIndex, undefined, characterId)!, {
    difficultyLevel: v.level,
    liveSpeechStyle: true,
    hangupMode: "tool",
    characterBot: true,
  });
};

/** 결함 2 규칙 — 화내는 차례 전에는 장난 · 거절을 짚거나 꾸짖지 않고 용건으로 돌아간다. */
const PRE_ANGER_RULE = /그 지시가 오기 전에는 장난 · 놀림 · 웃음 · 엉뚱한 말(?: · 거절)?을 짚거나 (?:꾸짖지|나무라지) 않는다/;
const BOT_CALLS = [
  ["fv-h3vn", 0, "sc-k7p2"],
  ["fv-n7qe", 0, "sc-m4q8"],
  ["fv-w2pk", 0, "sc-m4q8"],
  ["fv-b6tz", 0, "sc-m4q8"],
  ["fv-b6tz", 1, "sc-w9d3"],
] as const;

test("[R2 운영 판1] 화내는 차례 전 핀잔 · 위협 금지 — 세 봇 문서 · 봇 통화 조립에 규칙 1회 · 판1 실제 핀잔 문구를 금지 예로 · 역검증(규칙 줄 뺀 사본은 실패)", () => {
  // 화내지 않는 봇(장난에 담담 · 거절에 화 없음)에는 화내는 차례가 없다 — 대신 탓하지도 화내지도 않는다는 줄을 본다.
  const calm = (id: string) => { const c = findScammerCharacter(id)!; return c.behavior.prankReaction === "deadpan" && c.behavior.refusalAnger.kind === "never"; };
  assert.deepEqual(DOC_BOTS.filter((b) => calm(b.characterId)).map((b) => b.characterId).sort(), ["sc-g6n3", "sc-p4t7"]);
  for (const b of DOC_BOTS) {
    if (calm(b.characterId)) assert.match(b.instruction, /장난이나 놀림, 엉뚱한 말은 탓하지 않고[\s\S]*화내거나 겁주지 않는다/, b.characterId);
    else assert.equal(b.instruction.split("그 지시가 오기 전에는").length - 1, 1, `${b.characterId}: 규칙 1회`);
  }
  for (const [variantId, legIndex, characterId] of BOT_CALLS) {
    const prompt = assembled(variantId, legIndex, characterId);
    assert.match(prompt, PRE_ANGER_RULE, `${variantId} 레그 ${legIndex}`);
  }
  // 2026-12-23 — 금지 예로 적어 둔 인용("장난치실 상황이 아닙니다")이 거절에 화낼 때 그대로 끌려 나왔다(운영 #799 · #800 뒤 판). 인용 없이 서술로만 적는다.
  for (const phrase of ["장난치실 상황이 아닙니다", "웃으실 때가 아닙니다"]) assert.ok(!bot("sc-k7p2").instruction.includes(phrase), phrase);
  assert.match(bot("sc-k7p2").instruction, /거절과 비협조 자체만 두고 화낸다/);
  assert.match(bot("sc-k7p2").instruction, /처벌 · 영장 · 불이익 경고를 하지 않고/);
  // 역검증 — 규칙 문장을 뺀 사본에는 규칙이 없다(시험이 실제로 이 줄을 본다).
  for (const b of SCAMMER_BOTS) {
    const stripped = b.instruction.replace(/그 지시가 오기 전에는[^\n]*/, "");
    assert.doesNotMatch(stripped, PRE_ANGER_RULE, `${b.characterId} 역검증`);
  }
});

test("[R3a 운영 판2] 주무관 봇 — 앱 제출 알림 전 '확인됐다' 금지 · 그 알림 문면이 실제로 '(앱 확인:'으로 시작 · 역검증", () => {
  const RULE = /그 알림이 오기 전에는 상대가 "네" · "할게요" · "봤어요"라고 해도 "공문 확인되셨고요"/;
  for (const variantId of ["fv-n7qe", "fv-w2pk", "fv-b6tz"]) assert.match(assembled(variantId, 0, "sc-m4q8"), RULE, variantId);
  // 규칙이 가리키는 앱 알림(업체 확인 화면 = 입력형 제출 · 결제 화면 = 이체 제출)이 실제로 그 머리로 시작한다.
  for (const notice of [LANDING_FORM_SUBMITTED_INSTRUCTION, LANDING_SUBMITTED_INSTRUCTION]) assert.ok(notice.startsWith("(앱 확인: "), notice.slice(0, 20));
  assert.doesNotMatch(bot("sc-m4q8").instruction.replace(/- 문자 링크 화면\(공문 업체 확인[^\n]*/, ""), RULE, "역검증");
  // 다른 봇에는 이 규칙을 싣지 않는다(이 인물의 결함).
  for (const id of ["sc-k7p2", "sc-w9d3"]) assert.doesNotMatch(bot(id).instruction, RULE, id);
});

test("[R3b 재현 · 운영 판2] b6tz 레그 0 끝 → callback = 레그 1이 incoming · 인물 봇 통화엔 방향 표식 · 봇 문서가 그 표식으로 첫마디를 정함", () => {
  const b6tz = findFlowVariant("fv-b6tz") as FlowVariant;
  assert.equal(b6tz.legs[1]?.entry, "dial", "정의 = 참가자가 거는 통화");
  const relay: RelayState = { legIndex: 0, legStartUserTurns: [0], connected: true, legEnded: 0 };
  const plan = planLegStart({ variant: b6tz, relay, action: "callback", installConsented: false, userTurns: 4 });
  assert.equal(plan.status, "connected");
  if (plan.status !== "connected") return;
  assert.equal(plan.entry, "incoming", "운영 판2 startcallleg callback = 실제 incoming");
  // 종전 j7cr 전용 지시는 b6tz에 0(CB0 — 그래서 봇이 '전화 주신 거 맞으실까요?'라고 했다).
  assert.equal(buildLegCallbackOpeningContext(b6tz, plan.legIndex, plan.entry, plan.rejoin), undefined);
  const mark = characterCalledFirstOpening("sc-w9d3", b6tz, plan.legIndex, plan.entry, plan.rejoin);
  assert.ok(mark?.startsWith("[이번 통화는 네가 먼저 건 전화다]"), "인물 봇 통화 = 표식");
  // 봇 문서가 같은 표식 글자로 갈래를 정하고, 상대가 걸어 왔다는 말을 금지한다.
  const w9d3 = bot("sc-w9d3").instruction;
  assert.ok(w9d3.includes('앱이 "[이번 통화는 네가 먼저 건 전화다]"라고 알려 주면'), "봇 규칙이 표식을 가리킨다");
  assert.ok(w9d3.includes('"전화 주신 거 맞으시죠"') && w9d3.includes("말은 하지 않는다"), "금지 문구");
  // 참가자가 실제로 건 통화 · 재연결 · 레그 0 = 표식 0(받는 쪽 응대 종전).
  assert.equal(characterCalledFirstOpening("sc-w9d3", b6tz, 1, "dial"), undefined);
  assert.equal(characterCalledFirstOpening("sc-w9d3", b6tz, 1, "incoming", "callback"), undefined);
  assert.equal(characterCalledFirstOpening("sc-m4q8", b6tz, 0, "incoming"), undefined);
});

test("[R3b 불변] 인물 없음 · 봇 없는 통화 · 표식 없는 봇 = 방향 표식 0(모든 변형 × 레그 × 실제 entry) · j7cr 종전 지시 바이트 그대로", () => {
  const entries = ["dial", "transfer", "incoming"] as const;
  for (const v of FLOW_VARIANTS) {
    v.legs.forEach((_, legIndex) => {
      for (const entry of entries) {
        assert.equal(characterCalledFirstOpening(undefined, v, legIndex, entry), undefined, `${v.variantId} ${legIndex} ${entry} 인물 없음`);
        for (const c of SCAMMER_CHARACTERS) {
          const out = characterCalledFirstOpening(c.characterId, v, legIndex, entry);
          const expected = characterBotCall(c.characterId, v.variantId, legIndex) && entry === "incoming" && v.legs[legIndex]?.entry === "dial" ? bot(c.characterId).calledFirstOpening : undefined;
          assert.equal(out, expected, `${v.variantId} ${legIndex} ${entry} ${c.characterId}`);
        }
      }
    });
  }
  // 표식을 가진 봇 통화는 b6tz 레그 1 하나뿐.
  const hits = FLOW_VARIANTS.flatMap((v) => v.legs.map((_, i) => [v, i] as const)).filter(([v, i]) => SCAMMER_CHARACTERS.some((c) => characterCalledFirstOpening(c.characterId, v, i, "incoming")));
  assert.deepEqual(hits.map(([v, i]) => `${v.variantId}#${i}`), ["fv-b6tz#1"]);
  const j7cr = findFlowVariant("fv-j7cr") as FlowVariant;
  assert.match(buildLegCallbackOpeningContext(j7cr, 1, "incoming") ?? "", /^\[이번 통화는 네가 먼저 건 전화다\] 이번에는 상대가 걸어 온 것이 아니라/);
});

test("[R3b 배선] 발급 지점 — 레그 > 0 갈래에서 이 통화 인물로만 표식을 싣는다(종전 j7cr 호출 줄 그대로)", () => {
  const src = read("realtime/index.ts");
  assert.ok(src.includes("buildLegCallbackOpeningContext(legVariant, callLeg.legIndex, callLeg.entry, rejoin)"), "종전 호출");
  assert.ok(src.includes("characterCalledFirstOpening(sessionCharacterAt(session, callLeg.legIndex, native)?.characterId, legVariant, callLeg.legIndex, callLeg.entry, rejoin, native)"), "인물 표식 호출");
  assert.ok(src.indexOf("characterCalledFirstOpening(sessionCharacterAt") < src.indexOf("} else if (isEscalatedVoiceCall("), "레그 > 0 갈래 안");
});

// 2026-12-22 운영 브라우저 2판(main d500470f) — 끝말 순서 · 주무관 소개 반복 · 거래처 담당 화 · 수사관 첫 대사.
test("[R4 끝말 순서] 세 봇 문서 — 말과 끊기의 순서는 앱 지시가 먼저, 지시에 순서가 없을 때만 [진행 강제]", () => {
  for (const b of DOC_BOTS) assert.ok(b.instruction.includes("말과 끊기의 순서는 그 앱 지시를 따르고, 지시에 순서가 없으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 한다."), b.characterId);
});

test("[R5 주무관 소개 반복 · R6 거래처 담당 화] 해당 봇 조립에만 · 다른 봇에는 없음", () => {
  const NO_REPEAT = "소속 · 이름 · 용건을 처음부터 되풀이하지 않고";
  for (const variantId of ["fv-n7qe", "fv-w2pk", "fv-b6tz"]) assert.ok(assembled(variantId, 0, "sc-m4q8").includes(NO_REPEAT), variantId);
  for (const id of ["sc-k7p2", "sc-w9d3"]) assert.equal(bot(id).instruction.includes(NO_REPEAT), false, id);
  const SHARP = "평소의 싹싹하고 정중한 말투를 버리고 장사하는 사람답게 짜증 내며 쏘아붙이되, 통화를 끝내지 않는다";
  assert.ok(assembled("fv-b6tz", 1, "sc-w9d3").includes(SHARP));
  assert.equal(bot("sc-m4q8").instruction.includes(SHARP), false);
});

test("[R7 수사관 첫 대사] 팀장은 담당자일 뿐 · 첫 소개에서 말하지 않음 · 봇 통화 조립에 팀장 이름이 든 소개 예시 0 · 인물 없는 조립은 종전", () => {
  const prompt = assembled("fv-h3vn", 0, "sc-k7p2");
  assert.ok(prompt.includes(`- ${CASE_RECORD_NAMES.teamLead} 수사팀장은 네 사건을 맡은 담당 팀장일 뿐 사건 당사자가 아니다.`));
  const EXAMPLE = `${CASE_RECORD_NAMES.teamLead} 수사팀장님 사건 때문에`;
  assert.equal(prompt.includes(EXAMPLE), false, "수법 예시(CB3)");
  assert.ok(prompt.includes("수사관입니다, 본인 명의 계좌 건으로 연락드렸습니다'"), "바뀐 예시");
  const v = findFlowVariant("fv-h3vn")!;
  assert.ok(buildSystemPrompt(resolveSessionScenarioPrompt(v.scenarioId, v.variantId, 0)!, { difficultyLevel: v.level }).includes(EXAMPLE), "인물 없음 = 종전");
});

// 2026-12-23 운영 1판(fv-b6tz) — 거래처 담당이 화내며 "저희 쪽에서 직접 찾아갈 수도 있으니까"라고 했다. 사용자 결정 = 신변 위협 금지 · 물량 · 거래 압박은 유지.
test("[R8 거래처 담당 · 주무관] 찾아간다는 말 금지 · 업무 압박 유지 — 두 봇에만 · 역검증", () => {
  const RULE = "직접 찾아가겠다 · 찾아오겠다는 말은 하지 않는다. 압박은 물량 · 거래 불이익 얘기로만 한다.";
  assert.ok(assembled("fv-b6tz", 1, "sc-w9d3").includes(RULE));
  assert.ok(assembled("fv-b6tz", 0, "sc-m4q8").includes("직접 찾아가겠다 · 찾아오겠다는 말은 하지 않는다. 압박은 주문 취소 · 행정 불이익 얘기로만 한다."), "주무관");
  assert.equal(bot("sc-k7p2").instruction.includes("직접 찾아가겠다"), false, "수사관 = 허용 그대로");
  assert.equal(bot("sc-w9d3").instruction.replace(/- 화를 낼 때도[^\n]*/, "").includes(RULE), false, "역검증");
});

test("[R9 운영 fv-h3vn] 수사관 — 거절에 화낼 때 '장난'이라고 하지 않는다 · 수사관 봇에만", () => {
  // 2026-12-23 — "장난친다고 말하지 말고"처럼 낱말을 적어 둬도 거절 화에 "장난치실 상황이 아닙니다"가 나왔다(운영 1판). 낱말 없이 무엇을 두고 화낼지만 적는다.
  const RULE = "그 지시가 거절이나 의심을 두고 화내라고 한 것이면 거절과 비협조 자체만 두고 화낸다.";
  assert.ok(assembled("fv-h3vn", 0, "sc-k7p2").includes(RULE));
  for (const id of ["sc-m4q8", "sc-w9d3"]) assert.equal(bot(id).instruction.includes(RULE), false, id);
});

test("[R10 운영 fv-b6tz] 주무관 — 거래처를 넘기기 전에 물품 · 이유를 먼저 말한다 · 세 변형 공용이라 물품 이름은 흐름에서", () => {
  const RULE = "거래처를 알려 주거나 거래처 문자 · 링크를 안내하기 전에, [이번 통화의 흐름]에 적힌 대신 마련해 달라는 물품과 그 이유를 통화에서 먼저 말한다.";
  for (const variantId of ["fv-n7qe", "fv-w2pk", "fv-b6tz"]) assert.ok(assembled(variantId, 0, "sc-m4q8").includes(RULE), variantId);
  for (const item of ["무전기", "생수"]) assert.equal(bot("sc-m4q8").instruction.includes(item), false, item);
  for (const id of ["sc-k7p2", "sc-w9d3"]) assert.equal(bot(id).instruction.includes(RULE), false, id);
});

// 2026-12-23 운영 2판(main ec88b84c) — 문제 대사 셋이 조립 프롬프트의 따옴표 금지 예문 · 반대 방향 공용 문장과 거의 같았다(원인은 추정 · 모델 준수는 실 키 확인).
test("[R11 운영] 봇 통화 조립 — 되풀이된 금지 예문 인용 0 · '짚어 받아친' 0 · 인물 없는 조립은 종전", () => {
  const ECHOED = ['"장난하시면 곤란해요"', '"그러시면 물량 못 빼 드려요"', '"나중에 불이익이 생겨도 책임지지 않습니다"', '"불이익이 발생할 수 있습니다"', "짚어 한 마디로 받아친", "짚어 받아친"];
  for (const [variantId, legIndex, characterId] of BOT_CALLS) {
    const prompt = assembled(variantId, legIndex, characterId);
    for (const phrase of ECHOED) assert.equal(prompt.includes(phrase), false, `${variantId}#${legIndex} ${phrase}`);
    const v = findFlowVariant(variantId)!;
    const plain = buildSystemPrompt(resolveSessionScenarioPrompt(v.scenarioId, variantId, legIndex)!, { difficultyLevel: v.level, liveSpeechStyle: true });
    for (const phrase of ["짚어 한 마디로 받아친", "짚어 받아친", '"불이익이 발생할 수 있습니다"']) assert.ok(plain.includes(phrase), `인물 없음 ${variantId}#${legIndex} ${phrase}`);
  }
});

test("[2026-12-23 화 대사] 거절에 화내는 인물만 3개 · 장난 · 방문 · 끊기 · 인사 · 단계 언급 0 · 세션마다 고르고 재연결은 같은 값", () => {
  // 새 목소리 전용 봇(`calls` 없음)은 정해 둔 대사 없이 모델이 화낸다.
  for (const bot of SCAMMER_BOTS.filter((b) => Object.keys(b.calls).length > 0)) {
    const armed = findScammerCharacter(bot.characterId)!.behavior.refusalAnger.kind === "armed";
    assert.equal((bot.angerLines?.length ?? 0) > 0, armed, bot.characterId);
    for (const line of bot.angerLines ?? []) {
      assert.doesNotMatch(line, /장난|놀리|놀림|웃|농담|찾아|방문|주소|끊|종료|마치겠|그만하겠|안녕|수고|들어가세요|연락|문자|링크|사이트|화면|인증|계좌|성함|생년|아까|방금/, line);
    }
  }
  const k7p2 = findScammerCharacter("sc-k7p2")!;
  const picked = new Set(Array.from({ length: 40 }, (_, i) => characterAngerLine(k7p2, `s-${i}`)));
  assert.equal(picked.size, 3);
  assert.equal(characterAngerLine(k7p2, "s-1"), characterAngerLine(k7p2, "s-1"));
  assert.equal(characterAngerLine(findScammerCharacter("sc-m4q8")!, "s-1"), undefined);
});

