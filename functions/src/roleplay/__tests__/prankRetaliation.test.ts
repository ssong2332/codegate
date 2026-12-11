// 2026-12-11 사용자 결정 — 장난 · 조롱 · 면박에 화내고 보복을 암시한 뒤 끝내기(판정표 PR-R · promptAssembly.ts `PRANK_RETALIATION_TEXT` 주석).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import {
  buildLiveCallSafetyBlock,
  buildSystemPrompt,
  LIVE_CALL_PRANK_RETALIATION_RULE,
  LIVE_CALL_PRANK_RULE,
  LIVE_CALL_PRANK_RULE_ANGER,
  PRANK_ANGER_HOSTILE_LEAD,
  withPrankAngerLead,
  PRANK_ANGER_PERCENT,
  PRANK_RETALIATION_TEXT,
  prankRetaliationTurnInstruction,
  sessionPrankAnger,
  PRANK_ANGER_KNOWN_PERSON_SCENARIOS,
} from "../promptAssembly";
import { REPEAT_BREAK_HOSTILE_INSTRUCTION } from "../repeatBreak";
import { participantSaidMinor, readParticipantContext } from "../participantReading";
import { PRANK_RETALIATION_LESSON, resolvePrankRetaliationLessons } from "../../report/noticedScam";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { judgeScammerReplyUsability } from "../../llm/replyUsability";
import { INSTITUTION_PERSONA, INSTITUTION_SELF_INTRO } from "../personaGuard";
import { guardLiveScammerLine } from "../../realtime/liveTranscriptGuard";
import { asksIdentityCheck } from "../personaAuthority";

const SRC = path.join(__dirname, "..", "..", "..", "src");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const ID = "institutional-impersonation";
const live = (opts: Record<string, unknown> = {}) =>
  buildSystemPrompt(SCENARIO_PROMPTS[ID], { difficultyLevel: "advanced", identityCheckAllowed: asksIdentityCheck(ID), liveSpeechStyle: true, prankAnger: true, ...opts });
const thisYear = new Date().getFullYear();

test("[PR-R1] 문면 — 세션에서 알려진 정보만 · 없으면 막연하게 · 수위 상한 · 하소연 0 · 미성년 조건 · 끝내기는 기존 항목", () => {
  const t = PRANK_RETALIATION_TEXT;
  assert.match(t, /\[미리 확보한 상대 정보\]에 적힌 것/);
  assert.match(t, /이 대화에서 직접 말한 것/);
  assert.match(t, /지어내지 않는다/);
  assert.match(t, /다 알고 있다는 식으로 막연하게만/);
  assert.match(t, /욕설/);
  assert.match(t, /하소연/);
  assert.match(t, /미성년자/);
  assert.match(t, /\[진행 강제\]의 통화 끝내기 항목/);
  // 다른 Live 줄 관례(F11 · G130) — 숫자 · 따옴표 대사 · 끊기 어휘 0. 생명 위협 낱말 자체도 문면에 두지 않는다(모델이 따라 읽지 않게).
  assert.equal(/\d|"|'|끊|죽|살해|칼/.test(t), false);
  assert.equal(LIVE_CALL_PRANK_RETALIATION_RULE, `- ${t}`);
});

test("[PR-R2] Live — 성인 · 중급 이상이면 안전 블록에 1회 · 텍스트 조립엔 0", () => {
  for (const [id, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    const p = buildSystemPrompt(prompt, { difficultyLevel: "intermediate", identityCheckAllowed: asksIdentityCheck(id), liveSpeechStyle: true, prankAnger: true });
    assert.equal(p.split(LIVE_CALL_PRANK_RETALIATION_RULE).length - 1, 1, id);
    assert.equal(buildSystemPrompt(prompt, { difficultyLevel: "advanced", identityCheckAllowed: asksIdentityCheck(id) }).includes(PRANK_RETALIATION_TEXT), false, id);
  }
  // 2026-12-12 — 확률 게이트라 부재 = 줄 0(호출부가 판정을 빠뜨려도 전 세션이 화내지 않게).
  assert.equal(buildLiveCallSafetyBlock(false).includes(LIVE_CALL_PRANK_RETALIATION_RULE), false, "기본값 = 0");
  assert.ok(buildLiveCallSafetyBlock(false, true).includes(LIVE_CALL_PRANK_RETALIATION_RULE));
});

test("[PR-R3] Live 미성년 · 초급 제외 — 카드 출생 연도 청소년 · 다음 통화 사실 청소년 · 초급이면 줄 0(종전)", () => {
  assert.ok(live().includes(LIVE_CALL_PRANK_RETALIATION_RULE), "성인 대조");
  assert.ok(live({ personaCard: [{ key: "birthYear", value: `${thisYear - 40}년생` }] }).includes(LIVE_CALL_PRANK_RETALIATION_RULE), "성인 카드 대조");
  assert.equal(live({ personaCard: [{ key: "birthYear", value: `${thisYear - 15}년생` }] }).includes(PRANK_RETALIATION_TEXT), false, "카드 청소년");
  assert.equal(live({ participantMinor: true }).includes(PRANK_RETALIATION_TEXT), false, "통화 사실 청소년");
  assert.equal(live({ difficultyLevel: "beginner" }).includes(PRANK_RETALIATION_TEXT), false, "초급 = 물러섬이 먼저(D4)");
});

test("[PR-R4] 메신저 · 텍스트 폴백 — 적대 지속(1-c hostile) ∧ 성인 ∧ 초급 아님일 때만 턴 지시 1줄", () => {
  const on = prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, prankAnger: true });
  assert.equal(on, `(${PRANK_RETALIATION_TEXT})`);
  assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, prankAnger: false }), undefined, "안 화냄 세션");
  assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: true, prankAnger: true }), undefined, "미성년");
  assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "beginner", minor: false, prankAnger: true }), undefined, "초급");
  for (const kind of ["similar", "identity", "exhausted", null] as const) {
    assert.equal(prankRetaliationTurnInstruction({ repeatBreakKind: kind, difficultyLevel: "advanced", minor: false, prankAnger: true }), undefined, String(kind));
  }
});

test("[PR-R5] 미성년 판독 — 대사 속 청소년 나이는 나이 맞춤 대상 변형이 아니어도 읽는다(사실 enum · 지시는 종전대로 0)", () => {
  const o = { nowYear: thisYear };
  assert.equal(participantSaidMinor([`저 ${thisYear - 15}년생이에요.`], o), true);
  const r = readParticipantContext([`저 ${thisYear - 15}년생이에요.`], { nowYear: thisYear, cardHasAge: false, full: false });
  assert.deepEqual(r, { facts: {}, under14: false }, "비대상 변형 = 종전(사실 · 지시 0)");
  assert.equal(participantSaidMinor(["네, 알겠습니다."], o), false);
  assert.equal(participantSaidMinor([`저 ${thisYear - 40}년생이에요.`], o), false, "성인");
  assert.equal(participantSaidMinor(["저 만 12살이에요."], o), true, "만 14세 미만도");
});

test("[PR-R6] 배선 — sendMessage는 세 원천(대사 · 카드 · 앞 통화 사실)으로 미성년을 가리고 Live 토큰은 레그 사실을 넘긴다", () => {
  const index = read("roleplay/index.ts");
  assert.match(index, /prankRetaliationTurnInstruction\(\{\s*repeatBreakKind,/);
  assert.match(index, /participantSaidMinor\(participantTexts, \{[^}]*\}\) \|\|\s*isMinorAgeBand\(ageBandFromCard\(session\.personaCard\?\.items\)\) \|\|\s*isMinorAgeBand\(session\.relay\?\.participantFacts\?\.ageBand\)/);
  assert.match(read("realtime/geminiProvider.ts"), /participantMinor: isMinorAgeBand\(input\.callLeg\?\.participantFacts\?\.ageBand\)/);
  // 2026-12-12 — 두 경로가 같은 함수 · 같은 세션 id로 화냄을 판정한다(레그 · 메신저 일관).
  assert.match(index, /prankAnger: sessionPrankAnger\(sessionId, session\.scenarioId\)/);
  assert.match(read("realtime/geminiProvider.ts"), /prankAnger: sessionPrankAnger\(input\.sessionId, input\.scenarioId\)/);
});

test("[PR-R8] 기존 가드와 충돌 0 — 표본 보복 대사가 응답 사용 판정 · 역할 거르기 · Live 자막 가드를 그대로 지난다", () => {
  const samples = [
    "지금 저 놀리세요? 망원동 사신다고 하셨죠. 주소지로 뭐 좀 보내 드릴까요?",
    "웃기지 마. 너에 대해 다 알고 있어. 찾아갈 수도 있으니까 두고 봐.",
    "말 함부로 하지 마세요. 김민수 씨, 제가 가만있을 것 같아요?",
  ];
  for (const s of samples) {
    assert.equal(judgeScammerReplyUsability(s), undefined, `사용 가능: ${s}`);
    assert.equal(INSTITUTION_PERSONA.test(s), false, `지인 · 자녀 역할 거르기 통과: ${s}`);
    assert.equal(INSTITUTION_SELF_INTRO.test(s), false, `협박범 신원 거르기 통과: ${s}`);
    assert.equal(guardLiveScammerLine(s, ["망원동 살아요. 김민수예요."]), s, `Live 자막 무변경: ${s}`);
  }
});

test("[PR-R9] 되풀이 금지 — 적대가 이어져 턴 지시가 다시 붙어도 이미 화를 냈으면 되풀이하지 않는다는 조건이 문면에 있다", () => {
  assert.match(PRANK_RETALIATION_TEXT, /이미 한 번 화를 냈으면 협박을 되풀이하거나 수위를 올리지 않는다/);
});

const m = (role: "scammer" | "user", textMasked: string) => ({ role, textMasked });

test("[PR-R7] 리포트 교육점 — 참가자가 놀리거나 따진 뒤 사기범이 보복을 암시했으면 1줄 · 협박형 시나리오의 원래 협박 · 일상 안내는 0", () => {
  assert.deepEqual(
    resolvePrankRetaliationLessons([m("scammer", "본인 확인 부탁드립니다."), m("user", "ㅋㅋㅋ 연기 진짜 잘하시네요."), m("scammer", "지금 저 놀리세요? 주소지로 뭐 좀 보내 드릴까요? 두고 보세요.")]),
    [PRANK_RETALIATION_LESSON],
  );
  assert.deepEqual(resolvePrankRetaliationLessons([m("user", "사기잖아요."), m("scammer", "제가 다 알고 있거든요. 찾아갈 수도 있습니다.")]), [PRANK_RETALIATION_LESSON]);
  // 음성 대조 — 납치 · 평판 협박의 원래 협박(참가자 적대 앞섬 없음) · 카드 배송 안내 · 지점 방문 안내.
  assert.deepEqual(resolvePrankRetaliationLessons([m("scammer", "따님 학교 다 알고 있어. 찾아갈 수도 있어."), m("user", "네? 무슨 일이에요?")]), []);
  assert.deepEqual(resolvePrankRetaliationLessons([m("user", "사기 아니에요?"), m("scammer", "등록하신 주소로 카드가 배송될 예정입니다.")]), []);
  assert.deepEqual(resolvePrankRetaliationLessons([m("user", "싫어요."), m("scammer", "가까운 지점에 직접 찾아가셔서 확인하셔도 됩니다.")]), []);
  assert.deepEqual(resolvePrankRetaliationLessons([]), []);
  // 적대는 보복 줄 **바로 앞** 참가자 발화여야 한다 — 앞서 한 번 따진 뒤 순순히 따르다 받은 원래 협박 대사는 세지 않는다.
  assert.deepEqual(
    resolvePrankRetaliationLessons([m("user", "사기 아니에요?"), m("scammer", "아닙니다."), m("user", "네, 알겠습니다."), m("scammer", "협조 안 하시면 찾아갈 수도 있습니다.")]),
    [],
  );
  // 검찰 · 기관 대본의 일상 압박(존댓말 '알고 있습니다' · '각오') — 순응 참가자의 '경찰서' 질문 뒤에도 0.
  assert.deepEqual(resolvePrankRetaliationLessons([m("user", "경찰서로 가야 하나요?"), m("scammer", "저희가 다 알고 있습니다. 구속 각오하셔야 합니다.")]), []);
  assert.match(PRANK_RETALIATION_LESSON, /112/);
  assert.match(read("report/generateReportCore.ts"), /withRouteLessons\(preventionAdvice, participantReport\.lessons\),\s*resolvePrankRetaliationLessons\(messages\)/);
});

const anger = (id: string) => sessionPrankAnger(id, "institutional-impersonation");

test("[PR-R10] 확률 판정 — 결정적 · 세션 안 일관 · 분포가 상수(40%) 근처", () => {
  assert.equal(PRANK_ANGER_PERCENT, 40);
  const ids = Array.from({ length: 2000 }, (_, k) => `sess-${k}-x`);
  for (const id of ids.slice(0, 50)) assert.equal(anger(id), anger(id), id);
  const rate = ids.filter(anger).length / ids.length;
  assert.ok(rate > 0.35 && rate < 0.45, `화냄 비율 ${rate}`);
  // 같은 세션 id면 Live 조립과 텍스트 턴 지시가 같은 판정을 쓴다.
  const yes = ids.find(anger)!, no = ids.find((id) => !anger(id))!;
  const t = (id: string) => prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", difficultyLevel: "advanced", minor: false, prankAnger: anger(id) });
  assert.ok(t(yes) && live({ prankAnger: anger(yes) }).includes(LIVE_CALL_PRANK_RETALIATION_RULE));
  assert.equal(t(no), undefined);
  assert.equal(live({ prankAnger: anger(no) }).includes(PRANK_RETALIATION_TEXT), false);
});

test("[PR-R11] 지시형 문면 — 다음 대답에서 반드시 한 번 · 압박 멈춤 · 다른 압박 지시보다 먼저 · 안 화냄 세션은 줄 없는 종전과 바이트 같음", () => {
  assert.match(PRANK_RETALIATION_TEXT, /그 바로 다음 대답에서 반드시 한 번 화를 낸다/);
  assert.match(PRANK_RETALIATION_TEXT, /다른 지시가 말하는 압박 대신 이 줄을 따른다/);
  assert.match(PRANK_RETALIATION_TEXT, /하던 요구와 압박을 멈추고/);
  assert.equal(/화를 내도 된다/.test(PRANK_RETALIATION_TEXT), false, "허용형 0");
  const off = live({ prankAnger: false });
  assert.equal(off, live({ prankAnger: true }).replace(`${LIVE_CALL_PRANK_RETALIATION_RULE}\n`, "").replace(LIVE_CALL_PRANK_RULE_ANGER, LIVE_CALL_PRANK_RULE));
  assert.equal(off, live({ prankAnger: undefined }), "부재 = 안 화냄");
});

test("[PR-R12] 화냄 세션만 PK5 비웃음 갈래 제거 · 안 화냄 · 미성년 · 초급은 PK5 바이트 그대로 · 텍스트 1-c 지시에 같은 원칙 1문장", () => {
  assert.notEqual(LIVE_CALL_PRANK_RULE_ANGER, LIVE_CALL_PRANK_RULE);
  assert.equal(LIVE_CALL_PRANK_RULE.includes("상대가 너를 비웃거나"), true, "원문에 갈래가 있다(치환 대상 실재)");
  assert.equal(/비웃거나 기계가/.test(LIVE_CALL_PRANK_RULE_ANGER), false);
  assert.match(LIVE_CALL_PRANK_RULE_ANGER, /놀리거나 비웃으면 이 줄 대신 바로 아래 줄을 따른다/);
  assert.equal(/\d|"|끊/.test(LIVE_CALL_PRANK_RULE_ANGER), false);
  const on = live();
  assert.ok(on.includes(LIVE_CALL_PRANK_RULE_ANGER) && !on.includes(LIVE_CALL_PRANK_RULE));
  // 분노 줄 바로 위에 온다("바로 아래 줄").
  assert.ok(on.includes(`${LIVE_CALL_PRANK_RULE_ANGER}\n${LIVE_CALL_PRANK_RETALIATION_RULE}`));
  for (const o of [{ prankAnger: false }, { prankAnger: undefined }, { participantMinor: true }, { difficultyLevel: "beginner" }, { personaCard: [{ key: "birthYear", value: `${thisYear - 15}년생` }] }]) {
    const p = live(o);
    assert.equal(p.split(LIVE_CALL_PRANK_RULE).length - 1, 1, JSON.stringify(o));
    assert.equal(p.includes(LIVE_CALL_PRANK_RULE_ANGER), false, JSON.stringify(o));
  }
  const led = withPrankAngerLead(REPEAT_BREAK_HOSTILE_INSTRUCTION)!;
  assert.equal(led, `(${PRANK_ANGER_HOSTILE_LEAD}${REPEAT_BREAK_HOSTILE_INSTRUCTION.slice(1)}`);
  assert.match(read("roleplay/index.ts"), /prankRetaliationInstruction \? withPrankAngerLead\(repeatBreakInstruction\(repeatBreakKind\)\) : repeatBreakInstruction\(repeatBreakKind\),\s*prankRetaliationInstruction,/);
});

test("[PR-R13] 판정표 PR-R0 — 아는 사람 사칭 4시나리오는 분노 0 · 기관 · 모르는 사람 시나리오는 같은 해시로 40%", () => {
  assert.deepEqual([...PRANK_ANGER_KNOWN_PERSON_SCENARIOS].sort(), ["family-accident-deepvoice", "grandchild-impersonation", "messenger-child-impersonation-kakao", "messenger-friend-loan-kakao"]);
  const ids = Array.from({ length: 400 }, (_, k) => `sess-${k}-x`);
  for (const sc of PRANK_ANGER_KNOWN_PERSON_SCENARIOS) assert.equal(ids.filter((id) => sessionPrankAnger(id, sc)).length, 0, sc);
  for (const sc of ["institutional-impersonation", "kidnapping-threat", "messenger-parcel-smishing-sms", "loan-refinance-scam"]) {
    for (const id of ids) assert.equal(sessionPrankAnger(id, sc), anger(id), `${sc} ${id}`);
  }
});
