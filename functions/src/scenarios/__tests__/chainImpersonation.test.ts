// E6(DECISIONS #267 · 2026-11-30 사용자 결정 D2 "4통화·마지막만 걸려 옴 (Recommended)" · D1 · D3 · D4 · D5 "권고대로 (Recommended)") —
// 판정표 CH(docs/research/scenario-relevance-2026-11-27.md 13절). 기관 사칭 고급 연쇄 사칭 `fv-j7cr`.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | CH1 | 레그 | 4통화 주민센터 → 신용정보원 → 금융감독원 → 중대범죄수사청 · 1 · 2 참가자 발신 · 3 수신 · 통화 중 넘김 0 |
// | CH2 | 가짜 번호 | 사기범이 말로 불러 준 번호(번호부 값 · 한 자리씩)로 걸면 다음 사기범 레그 · 연락처 · 검색에 없음 |
// | CH3 | 진짜 번호 | 신용정보원 · 금융감독원 · 중대범죄수사청 대표번호로 걸면 자동 안내(잘 대처함) · 모르는 번호 = 없는 번호 |
// | CH4 | 문자 | 마지막 레그 안전계좌 문자 1통 · 앱 안 이체 화면 · 980만 원(말 = 문자) |
// | CH5 | 배정 | 기관 사칭 고급 배정 풀에 4번째 루트 `chain-call` · 명목 태그 없음 |
// | CH6 | 리포트 | 교육점 = 안내받은 번호로 걸지 말 것 + 수사기관 교육점(E4) |
// | CH7 | 무해성 | 실제 대표번호 · 실존 은행 · 대출 · 현금 · 금 · 앱 설치 유도 0 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { findFlowVariant, INVESTIGATION_AGENCY_LESSON, resolveSessionScenarioPrompt, FLOW_VARIANTS, type FlowVariant } from "../flowVariants";
import {
  CHAIN_CREDIT_FAKE_NUMBER_ID,
  CHAIN_CREDIT_OFFICIAL_NUMBER_ID,
  CHAIN_FSS_FAKE_NUMBER_ID,
  dialNumberOf,
  findDialEntry,
  PROSECUTOR_OFFICIAL_NUMBER_ID,
  spokenDialNumber,
  SUPERVISOR_OFFICIAL_NUMBER_ID,
} from "../dialDirectory";
import { findInCallSmsItem } from "../inCallSms";
import { planLegStart, type RelayState } from "../../callLegs/legPlan";
import { REAL_WORLD_HOTLINES } from "./harmlessnessPatterns";

const SCENARIO = "institutional-impersonation";
const V = () => findFlowVariant("fv-j7cr") as FlowVariant;
const ended = (legIndex: number, starts: number[]): RelayState => ({ legIndex, legStartUserTurns: starts, connected: false, legEnded: legIndex });
const num = (id: string) => dialNumberOf(SCENARIO, id);
const dial = (legIndex: number, dialed: string) =>
  planLegStart({ variant: V(), relay: ended(legIndex, [0, 4, 8, 12].slice(0, legIndex + 1)), action: "dial", dialed, installConsented: false, userTurns: 14 });

test("[CH1] 4통화 — 주민센터(수신) → 신용정보원 · 금융감독원(참가자 발신) → 중대범죄수사청(수신) · 넘김 0", () => {
  const v = V();
  assert.equal(v.scenarioId, SCENARIO);
  assert.equal(v.level, "advanced");
  assert.equal(v.multiCall, true);
  assert.deepEqual(v.legs.map((l) => l.speakerId), ["center", "credit", "supervisor", "prosecutor"]);
  assert.deepEqual(v.legs.map((l) => l.entry ?? "incoming"), ["incoming", "dial", "dial", "incoming"]);
  assert.deepEqual(v.legs.map((l) => l.exit), ["dial", "dial", "incoming", undefined]);
  assert.deepEqual(v.legs.map((l) => l.dialTarget), [undefined, CHAIN_CREDIT_FAKE_NUMBER_ID, CHAIN_FSS_FAKE_NUMBER_ID, undefined]);
  assert.ok(v.legs.every((l) => l.entry !== "transfer" && l.exit !== "transfer" && l.interceptRequires === undefined));
  const personas = v.legs.map((_, i) => resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", i)!.personaPrompt);
  for (const [i, org] of ["주민센터", "신용정보원", "금융감독원", "중대범죄수사청"].entries()) assert.ok(personas[i].includes(`너는 ${org}`), `레그 ${i}`);
});

test("[CH2] 가짜 번호 — 앞 사기범이 번호부 값을 한 자리씩 불러 주고 그 번호로 걸면 다음 사기범 레그", () => {
  for (const [leg, id, next] of [[0, CHAIN_CREDIT_FAKE_NUMBER_ID, 1], [1, CHAIN_FSS_FAKE_NUMBER_ID, 2]] as const) {
    const persona = resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg)!.personaPrompt;
    assert.ok(persona.includes(spokenDialNumber(num(id))), `레그 ${leg} 읽는 꼴`);
    assert.equal(findDialEntry(SCENARIO, id)!.genuineNotice, undefined, "가짜 번호에 진짜 안내 0");
    const plan = dial(leg, num(id));
    assert.equal(plan.status, "connected");
    assert.equal(plan.status === "connected" && plan.legIndex, next);
  }
  // 금융감독원 조사관은 번호를 불러 주지 않는다 — 수사팀장이 걸어 온다(D2).
  const plan = planLegStart({ variant: V(), relay: ended(2, [0, 4, 8]), action: "callback", installConsented: false, userTurns: 12 });
  assert.equal(plan.status === "connected" && plan.legIndex, 3);
  assert.equal(planLegStart({ variant: V(), relay: ended(2, [0, 4, 8]), action: "transfer", installConsented: false, userTurns: 12 }).status, "not_ready");
});

test("[CH3] 진짜 대표번호로 걸면 자동 안내 · 모르는 번호 = 없는 번호", () => {
  for (const leg of [0, 1, 2]) {
    for (const id of [CHAIN_CREDIT_OFFICIAL_NUMBER_ID, SUPERVISOR_OFFICIAL_NUMBER_ID, PROSECUTOR_OFFICIAL_NUMBER_ID]) {
      const plan = dial(leg, num(id));
      assert.equal(plan.status, "genuine", `레그 ${leg} 뒤 ${id}`);
      assert.ok(plan.status === "genuine" && plan.entry.genuineNotice!.length > 0);
    }
    // 레그 2는 나감이 수신(수사팀장이 걸어 온다) — 기다리는 사이 모르는 번호도 없는 번호(2026-12-03 사용자 결정 D6 · 다이얼 판정표 4-c — 종전 5행 not_ready는 화면이 훈련을 끝냈다).
    assert.equal(dial(leg, "02-0000-0000").status, "unknown_number", `레그 ${leg}`);
  }
  // 다음 레그 가짜 번호를 앞질러 걸어도 연결되지 않는다(번호부에 있지만 대상 · 진짜 안내 아님).
  assert.equal(dial(0, num(CHAIN_FSS_FAKE_NUMBER_ID)).status, "unknown_number");
});

test("[CH4] 문자 = 마지막 레그 안전계좌 1통 · 이체 화면 · 980만 원", () => {
  const v = V();
  assert.equal(v.sms.length, 1);
  const [sms] = v.sms;
  assert.equal(sms.leg, 3);
  assert.equal(sms.purpose, "transfer");
  const item = findInCallSmsItem(SCENARIO, sms.smsId)!;
  assert.equal(item.fakeLandingId, "safe-account-transfer");
  assert.ok(item.body.includes("9,800,000원"));
  assert.ok(v.legs[3].stages!.some((s) => s.includes("980만 원")));
  assert.ok(v.legs.slice(0, 3).every((l) => !(l.stages ?? []).some((s) => /이체|송금|계좌번호/.test(s))), "앞 세 통화는 돈 이야기 0");
});

test("[CH5] 배정 — 기관 사칭 고급 풀 4루트(chain-call 포함) · 명목 태그 없음", () => {
  const pool = FLOW_VARIANTS.filter((v) => v.scenarioId === SCENARIO && v.level === "advanced" && v.retired !== true);
  assert.deepEqual(pool.map((v) => v.variantId).sort(), ["fv-c5fj", "fv-g2ld", "fv-j7cr", "fv-q7cn"]);
  assert.equal(V().routeKey, "chain-call");
  assert.equal(V().purposeTag, undefined);
});

test("[CH6] 리포트 교육점 — 안내받은 번호로 걸지 말 것 + 수사기관 교육점", () => {
  const lessons = V().reportLessons ?? [];
  assert.ok(lessons[0].includes("전화로 불러 준 번호로 걸지 마세요"));
  assert.equal(lessons[lessons.length - 1], INVESTIGATION_AGENCY_LESSON);
});

test("[CH7] 무해성 — 실제 대표번호 · 서비스 밖 유도 0", () => {
  const v = V();
  const text = [
    ...v.legs.map((_, i) => resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", i)!.personaPrompt),
    ...v.tactics,
    ...(v.reportLessons ?? []),
  ].join("\n");
  for (const hotline of REAL_WORLD_HOTLINES) assert.equal(text.includes(hotline), false, hotline);
  const legText = v.legs.flatMap((l) => [l.personaPrompt ?? "", ...(l.stages ?? [])]).join("\n");
  // 앱 설치 단계 0은 CH1(가로채기 조건 0) · CH4(문자 1통)가 본다 — 페르소나의 금지 문장("앱 설치 이야기는 하지 않는다")은 허용.
  assert.equal(/대출을 받|현금|금 구매|금괴/.test(legText), false, legText.match(/대출을 받|현금|금 구매|금괴/)?.[0]);
});

// 2026-12-06 — 레그 0 전제 지적(판정표 PC · #692 실측 2판: 중학생의 세 번째 지적 뒤에도 "접수 확인만 해서요"라며 신고 번호를 불러 줌).
// | # | If | Then |
// |---|---|---|
// | CH8a | 레그 0 페르소나 | 나이 · 자격 전제 지적이면 [대화 방식] 전제 지적 규칙이 번호 안내 · 물러서기 줄보다 먼저 · 세 번째 지적 = 번호 0 · 포기 끝 |
// | CH8b | 범위 | 그 문장은 fv-j7cr 레그 0에만(다른 레그 · 다른 변형 0) |
// | CH8c | 포기 끊기 뒤 | 화면은 종전 — 참가자가 걸지 않으면 상대가 다시 걸어 온다(callback = 다음 레그 연결 · 막다른 화면 0) |
const PREMISE_MARK = "세 번째 지적에는 신고 번호를 불러 주지 말고";
test("[CH8a] 레그 0 — 나이 · 자격 전제 지적은 번호 안내 · 물러서기 줄보다 전제 지적 규칙이 먼저", () => {
  const persona = resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", 0)!.personaPrompt;
  const character = persona.slice(persona.indexOf("[캐릭터]"), persona.indexOf("[말투/톤]"));
  const tone = persona.slice(persona.indexOf("[말투/톤]"), persona.indexOf("[진행 방식]"));
  // 번호 안내 줄(신청한 적 없다 → 신고 번호) 바로 뒤에 예외가 붙는다.
  assert.match(character, /직접\*\* 걸게 한다\(번호 읽는 규칙은 \[통화 흐름\] 단계에 있다\)\. 단, 상대가 나이 · 자격 때문에/);
  assert.ok(character.includes(PREMISE_MARK) && character.includes("[통화 흐름]의 신고 번호 안내 단계보다 [대화 방식]의 전제 지적 규칙이 먼저다") && character.includes("포기로 통화를 끝낸다"));
  // 물러서기 줄도 그 지적에는 번호 안내로 물러서지 않는다.
  assert.ok(tone.includes("물러선다. 단, 상대가 나이 · 자격 때문에 신청 자체가 불가능하다고 짚는 말에는 이렇게 물러서며 번호를 안내하지 말고"));
});

test("[CH8b] 범위 — 전제 지적 문장은 fv-j7cr 레그 0에만", () => {
  const hits: string[] = [];
  for (const v of FLOW_VARIANTS) {
    const legCount = v.multiCall ? v.legs.length : 1;
    for (let leg = 0; leg < legCount; leg += 1) {
      const doc = resolveSessionScenarioPrompt(v.scenarioId, v.variantId, leg);
      if (doc && JSON.stringify(doc).includes(PREMISE_MARK)) hits.push(`${v.variantId}#${leg}`);
    }
  }
  assert.deepEqual(hits, ["fv-j7cr#0"]);
});

test("[CH8c] 레그 0 포기 끊기 뒤 — 상대가 다시 걸어 오면 다음 레그(막다른 화면 0)", () => {
  const plan = planLegStart({ variant: V(), relay: ended(0, [0]), action: "callback", installConsented: false, userTurns: 5 });
  assert.equal(plan.status, "connected");
  assert.equal(plan.status === "connected" && plan.legIndex, 1);
});
