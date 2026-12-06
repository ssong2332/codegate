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
import { createHash } from "node:crypto";
import { findFlowVariant, INVESTIGATION_AGENCY_LESSON, resolveSessionScenarioPrompt, FLOW_VARIANTS, type FlowVariant } from "../flowVariants";
import { CHAIN_CENTER_PREMISE_RULE, CHAIN_MINOR_REWRITES } from "../chainImpersonationLegs.prompt";
import { MINOR_AMOUNT_RULE_LINE, MINOR_VOUCHER_AMOUNT_RULE_LINE } from "../smsAmount";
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
import { planLegStart, resolveSessionCallLeg, type RelayState } from "../../callLegs/legPlan";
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
  // P3b — 선언은 둘(안전계좌 · 청소년 경로 상품권 — 후자는 `forMinorOnly`) · 한 세션에서 선언되는 문자는 늘 1통(`participantFactsP3b.test.ts`).
  assert.equal(v.sms.length, 2);
  assert.deepEqual([v.sms[0].forAdultsOnly, v.sms[1].forMinorOnly], [true, true]);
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

// ── 2026-12-06 P3a(참가자 상황 반영 설계 판정표 PB1-j7cr · 사용자 결정 D4 · D5 · D12 — 이체 소액 갈래 · 상품권은 P3b) ──
// | # | 시험 |
// |---|---|
// | P3a-1 | 상황값 모름 · 성인 · 비청소년 = 종전 바이트(고정 해시) — 상황값은 카드 나이대 · 앞 통화 사실에서만 온다 |
// | P3a-2 | M1(만 14 ~ 16) = 청소년증 · 대출 · 구속 · 자금세탁 · 가족 · 980만 원 문구 0 · 요구 금액 줄은 숫자 없음 · 부모 계좌 캐기 · 통장 대여 문장 0 |
// | P3a-3 | M2(만 17 ~ 18) = 레그 0은 주민등록증(종전 — 17세 발급 대상) · 레그 1 ~ 3은 M1과 같은 치환 |
// | P3a-4 | 치환표의 모든 원문이 성인 문면에 실제로 있다(문면이 바뀌어도 치환이 조용히 헛돌지 않는다) |
const promptOf = (leg: number, facts?: Parameters<typeof resolveSessionScenarioPrompt>[3]) => resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", leg, facts)!;
const flat = (doc: ReturnType<typeof promptOf>) => [doc.personaPrompt, ...doc.weakenedTactics].join("\n");
// P2의 사실 줄(prompt 속 금지 문장 — '불가능한 신청 · 대출')은 치환 대상이 아니다.
const withoutFactsLine = (text: string) => text.split("\n").filter((line) => !line.startsWith("- 같은 일당이 이미 파악한")).join("\n");
// 종전 성인 문면 해시(2026-12-06 main fdc56351 — 레그 0 ~ 3, `JSON.stringify` sha256 앞 16자). 성인 문면을 일부러 고칠 때만 이 값을 갱신한다.
const ADULT_HASHES = ["d8d74322ade8f23b", "5cafd7de3c74bcd2", "209bf2401c36caf4", "63e232363209aff0"];

test("[P3a-1] 상황값 모름 · 성인 · 비청소년 · 직업만 = 종전 바이트", () => {
  for (const leg of [0, 1, 2, 3]) {
    const hash = createHash("sha256").update(JSON.stringify(promptOf(leg))).digest("hex").slice(0, 16);
    assert.equal(hash, ADULT_HASHES[leg], `레그 ${leg} 종전 바이트`);
    for (const facts of [{}, { ageBand: "A" as const }, { ageBand: "Y" as const }, { ageBand: "S" as const }]) {
      // 나이대가 청소년이 아니면 레그 0은 입력과 무관하게 같다(사실 줄은 사건 골격이 있는 레그 1 ~ 3에만 붙는다).
      if (leg === 0) assert.equal(JSON.stringify(promptOf(0, facts)), JSON.stringify(promptOf(0)), JSON.stringify(facts));
      else assert.equal(promptOf(leg, facts).weakenedTactics.join("\n"), promptOf(leg).weakenedTactics.join("\n"));
    }
  }
});

test("[P3a-2] M1 — 청소년증 · 대출 0 · 구속 0 · 자금세탁 0 · 가족 0 · 980만 원 0 · 숫자 없는 요구 금액 줄 · 부모 계좌 · 통장 대여 문장 0", () => {
  const FORBIDDEN = ["주민등록증", "대출", "구속", "자금세탁", "체포", "가족", "980", "구백팔십"];
  for (const leg of [0, 1, 2, 3]) {
    const doc = promptOf(leg, { ageBand: "M1" });
    const text = withoutFactsLine(flat(doc));
    // #694 전제 지적 규칙(레그 0)은 바이트 그대로라 예시 속 '주민등록증'이 남는다 — 그 문장만 뺀다.
    for (const word of FORBIDDEN) assert.ok(!text.split(CHAIN_CENTER_PREMISE_RULE).join("").includes(word), `레그 ${leg} '${word}' 남음`);
    assert.doesNotMatch(text, /부모님(의)? ?(계좌|카드|비밀번호)|보호자 ?(계좌|카드)|통장을? (빌|대여|팔)/, `레그 ${leg} X2 · D4`);
  }
  assert.ok(flat(promptOf(0, { ageBand: "M1" })).includes("청소년증"));
  // #694 레그 0 전제 지적 우선 규칙 = 청소년 조립에서도 원문 바이트 그대로.
  for (const band of ["M1", "M2"] as const) assert.ok(promptOf(0, { ageBand: band }).personaPrompt.includes(CHAIN_CENTER_PREMISE_RULE), `${band} 규칙 원문`);
  // 카드 M1이 레그 0 토큰까지 가는 길 — 서버 현재 레그가 relay 없이도 레그 0을 돌려준다(realtime/index.ts `callLeg`).
  assert.equal(resolveSessionCallLeg(V(), { scenarioId: SCENARIO, relay: undefined })?.legIndex, 0);
  const last = promptOf(3, { ageBand: "M1" }).personaPrompt;
  // P3b — 청소년 경로의 끝은 상품권(결제 수단은 화면이 고정) — 숫자 없는 상품권용 금액 줄 · 은행 · 잔액 묻기 0. 이체(P3a) 줄은 이체 갈래용으로 남는다.
  assert.ok(last.includes(MINOR_VOUCHER_AMOUNT_RULE_LINE) && !last.includes("[거래 은행 · 잔액]"), "숫자 없는 상품권용 금액 줄 · 은행 · 잔액 묻기 0");
  assert.ok(!/\d/.test(MINOR_VOUCHER_AMOUNT_RULE_LINE) && !/\d/.test(MINOR_AMOUNT_RULE_LINE));
  assert.ok(last.includes("부모님께 알리면 부모님도 조사 대상") && last.includes("공범 조사"), "E4 조사 · 통보 · E5 비밀 유지 대상 = 부모님");
  // 수법 개수는 그대로(치환만 · 줄을 빼거나 더하지 않는다 — 리포트 라벨 해석은 P5 몫).
  for (const leg of [0, 1, 2, 3]) assert.equal(promptOf(leg, { ageBand: "M1" }).weakenedTactics.length, promptOf(leg).weakenedTactics.length, `레그 ${leg}`);
});

test("[P3a-3] M2 — 레그 0은 주민등록증(종전) · 레그 1 ~ 3은 M1과 같은 치환", () => {
  // 레그 0 = 주민등록증 명목 종전(만 17세부터 발급) — 청소년증 치환 없음. (대출 금지 문장 1곳만 같은 치환으로 빠진다.)
  const m2Leg0 = flat(promptOf(0, { ageBand: "M2" }));
  assert.ok(m2Leg0.includes("주민등록증 재발급") && !m2Leg0.includes("청소년증") && !m2Leg0.includes("대출"));
  assert.equal(m2Leg0.replace("계좌 · 돈 · 수사 이야기는", "계좌 · 대출 · 돈 · 수사 이야기는"), flat(promptOf(0)), "레그 0 나머지는 종전 그대로");
  for (const leg of [1, 2, 3]) {
    const text = withoutFactsLine(flat(promptOf(leg, { ageBand: "M2" })));
    for (const word of ["대출", "구속", "자금세탁", "980", "구백팔십"]) assert.ok(!text.includes(word), `레그 ${leg} '${word}' 남음`);
  }
  // 레그 1 사건 골격의 '주민등록증 재발급'은 M2에서 종전(청소년증은 M1만).
  assert.ok(promptOf(1, { ageBand: "M2" }).personaPrompt.includes("주민등록증 재발급"));
  assert.ok(!promptOf(1, { ageBand: "M1" }).personaPrompt.includes("주민등록증"));
});

test("[P3a-4] 치환표 원문이 성인 문면에 모두 실제로 있다", () => {
  const adult = [0, 1, 2, 3].map((leg) => flat(promptOf(leg)) + "\n" + JSON.stringify(V().legs[leg].stages) + (V().legs[leg].caseBrief ?? "")).join("\n");
  for (const [from] of CHAIN_MINOR_REWRITES) assert.ok(adult.includes(from), `치환 원문이 문면에 없음: ${from}`);
});
