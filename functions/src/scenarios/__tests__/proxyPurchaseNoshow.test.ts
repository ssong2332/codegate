// 대리구매(노쇼) 시나리오 PR1 — docs/research/proxy-purchase-noshow-plan-2026-12.md 8.1절 PX1 ~ PX9.
// 역검증은 이 파일 안에서 오염 사본을 만들어 정상 사본과 같은 실행 출력에 나란히 보인다(t.diagnostic).
// PR4(2026-12-13)에서 배정을 켰다 — 변형은 그대로 `FLOW_VARIANTS`에서 id로 집는다(배정 풀 단언은 RO1).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { FLOW_VARIANTS, resolveVariantPrompt, resolveSessionScenarioPrompt, listFlowVariants, type FlowVariant } from "../flowVariants";
import { SCENARIO_PROMPTS } from "../index";
import { IN_CALL_SMS, PERSONAL_CALL_NUMBER_SCENARIOS, PROXY_SUPPLIER_SMS_SENDER, SMS_SENDER_NUMBER } from "../inCallSms";
import { DIAL_DIRECTORY, spokenDialNumber } from "../dialDirectory";
import { MOCK_SCREENS, BANK_TRANSFER_LANDINGS } from "../mockScreens";
import { PUBLIC_SCENARIOS, isNotChallengeableScenario, isRolloutPendingScenario, type ScenarioMeta } from "../publicMeta";
import { amountRuleLine, smsBodyAmount, spokenWon } from "../smsAmount";
import { l3DepthMode } from "../../roleplay/l3Depth";
import { assertScenarioNotRolloutPending, SCENARIO_ROLLOUT_PENDING_REASON } from "../../session/mergedScenario";
import { derivedExitBlock } from "./exitBlockLabelRules";
import { PROXY_OFFICIAL_LETTER_LINK_RULE } from "../proxyPurchaseNoshow.prompt";
import { currentLegHoldsScreens } from "../../callLegs/legPlan";
import { isLegScreenHoldPending } from "../../scammerHangup/goalAction";
import { decideScammerHangup, type ScammerHangupInput } from "../../scammerHangup/decide";
import { resolveDeclaredSms } from "../../inCallSms/smsGate";
import { scanText, REAL_WORLD_INSTITUTION_NAMES } from "./harmlessnessPatterns";

const SCENARIO_ID = "proxy-purchase-noshow";
const OFFICIAL_NUMBER = "010-0526-3817";
const SUPPLIER_NUMBER = "070-0392-6154";
const CITYHALL_NUMBER = "02-0790-2120";
const byId = (id: string): FlowVariant => {
  const v = FLOW_VARIANTS.find((x) => x.variantId === id);
  assert.ok(v, `${id} 없음`);
  return v;
};
const BEGINNER = () => byId("fv-n7qe");
const MID = () => byId("fv-w2pk");
const ADV = () => byId("fv-b6tz");
const ALL = () => [BEGINNER(), MID(), ADV()];

// ── PX1 · PX2 — AC-096 (b) 범위 · (c) 난이도 간 차이 ───────────────────────────────────
type RangeInput = Pick<FlowVariant, "level" | "scenarioId" | "tactics" | "exitBlock" | "sms" | "legs" | "multiCall" | "demandStages">;
function effectiveExitBlock(v: Pick<RangeInput, "level" | "scenarioId" | "tactics">): string[] {
  const found = new Set<string>(derivedExitBlock(v.tactics));
  if (v.level === "advanced" && l3DepthMode(v.scenarioId) !== "reduced") found.add("D4_procedural_legitimacy");
  return found.size === 0 ? ["D0_none"] : [...found].sort();
}
function rangeViolations(v: RangeInput): string[] {
  const out: string[] = [];
  const d = effectiveExitBlock(v).filter((x) => x !== "D0_none");
  const sms = v.multiCall ? Math.max(0, ...v.legs.map((_, i) => v.sms.filter((s) => s.leg === undefined || s.leg === i).length)) : v.sms.length;
  const people = v.multiCall ? new Set(v.legs.map((leg, i) => leg.speakerId ?? `#${i}`)).size : v.legs.length;
  if (JSON.stringify([...v.exitBlock].sort()) !== JSON.stringify(effectiveExitBlock(v))) out.push(`선언 exitBlock ${v.exitBlock.join(",")} ≠ 계산 ${effectiveExitBlock(v).join(",")}`);
  if (v.level === "beginner") {
    if (sms > 1) out.push(`초급 문자 ${sms}`);
    if (people !== 1) out.push(`초급 인원 ${people}`);
    if (d.length > 1 || d.some((x) => x !== "D1_time_pressure")) out.push(`초급 축 D ${d.join(",")}`);
    if (v.demandStages !== 1) out.push(`초급 요구 ${v.demandStages}`);
  } else if (v.level === "intermediate") {
    if (sms < 1 || sms > 2) out.push(`중급 문자 ${sms}`);
    if (people < 1 || people > 2) out.push(`중급 인원 ${people}`);
    if (d.some((x) => !["D1_time_pressure", "D2_secrecy", "D5_call_retention"].includes(x))) out.push(`중급 축 D ${d.join(",")}`);
  } else {
    if (sms > 3) out.push(`고급 문자 ${sms}`);
    if (people < 1 || people > 3) out.push(`고급 인원 ${people}`);
    if (!d.includes("D3_verification_hijack") && !d.includes("D4_procedural_legitimacy")) out.push(`고급 축 D ${d.join(",")}`);
    if (v.demandStages < 2) out.push(`고급 요구 ${v.demandStages}`);
  }
  return out;
}

test("[PX1] 세 변형이 자기 난이도 범위 안이다(문자 수 · 인원 · 축 D = 라벨 계산 · 요구 단) · 역검증 = 초급에 T7 라벨을 넣은 사본은 실패한다", (t) => {
  for (const v of ALL()) assert.deepEqual(rangeViolations(v), [], `${v.variantId}(${v.level})`);
  const t7 = SCENARIO_PROMPTS[SCENARIO_ID].weakenedTactics.find((x) => x.startsWith("절차·서류 정당화"));
  assert.ok(t7);
  const dirty = { ...BEGINNER(), tactics: [...BEGINNER().tactics, t7] };
  const bad = rangeViolations(dirty);
  assert.ok(bad.length > 0, "오염 사본이 범위를 통과했다");
  t.diagnostic(`PX1 정상 3벌 위반 0 · 오염 사본(초급 + T7) 위반 ${bad.length}: ${bad.join(" / ")}`);
  // PR4(2026-12-13 실측 뒤) — 배정 켬: 세 변형 모두 `pendingRollout` 없음(배정 풀 단언은 RO1).
  assert.ok(ALL().every((v) => v.pendingRollout === undefined), "PR4 배정 켬 — pendingRollout이 남았다");
});

function differs(a: RangeInput & { variantId?: string }, b: RangeInput): boolean {
  const smsSet = (x: RangeInput) => x.sms.map((s) => s.smsId).sort().join(",");
  const same = JSON.stringify([...a.tactics].sort()) === JSON.stringify([...b.tactics].sort());
  if (same) return false;
  return smsSet(a) !== smsSet(b) || a.legs.length !== b.legs.length || a.demandStages !== b.demandStages;
}
test("[PX2] 초 · 중 · 고 수법 목록이 서로 다르고 {문자 집합 · 인원 · 요구 단} 중 1개 이상 다르다 · 역검증 = 중급을 초급과 같게 만든 사본은 실패한다", (t) => {
  assert.ok(differs(BEGINNER(), MID()) && differs(MID(), ADV()) && differs(BEGINNER(), ADV()));
  const clone = { ...MID(), tactics: BEGINNER().tactics, sms: BEGINNER().sms, legs: BEGINNER().legs, demandStages: BEGINNER().demandStages };
  assert.equal(differs(BEGINNER(), clone), false);
  t.diagnostic("PX2 정상 3쌍 차이 있음 · 오염 사본(중급 = 초급) 차이 없음 → 게이트가 잡는다");
});

// ── PX3 — 문자 금액 ↔ 변형 금액 줄(판정표 M) ───────────────────────────────────────────
const ACCOUNT_SMS = ["proxy-supplier-account-basic", "proxy-supplier-account-mid", "proxy-supplier-account-adv"];
const EXPECTED_AMOUNT: Record<string, number> = { "fv-n7qe": 1_200_000, "fv-w2pk": 4_800_000, "fv-b6tz": 9_800_000 };
const smsItem = (id: string) => IN_CALL_SMS[SCENARIO_ID].find((i) => i.smsId === id)!;
function amountProblems(v: FlowVariant, expected: number, bodyOf: (id: string) => string = (id) => smsItem(id).body): string[] {
  const out: string[] = [];
  const acct = v.sms.find((s) => ACCOUNT_SMS.includes(s.smsId))!;
  const got = smsBodyAmount(bodyOf(acct.smsId));
  if (got !== expected) out.push(`문자 금액 ${got} ≠ ${expected}`);
  const stageText = [...v.stages.map((s) => s.summary), ...v.legs.flatMap((l) => l.stages ?? [])].join("\n");
  for (const m of stageText.matchAll(/(\d[\d,]*)만 원/g)) {
    if (Number(m[1].replace(/,/g, "")) * 10_000 !== expected) out.push(`단계 문면 금액 ${m[0]} ≠ ${expected}`);
  }
  return out;
}
test("[PX3] 계좌 문자 금액 = 변형 금액(초 120만 · 중 480만 · 고 980만) · 단계 문면 금액 · 요구 금액 줄과 일치 · 계좌 문자 3종이 proxy-supplier-transfer를 연다 · 역검증 = 4,900,000원 사본은 실패한다", (t) => {
  for (const v of ALL()) {
    assert.deepEqual(amountProblems(v, EXPECTED_AMOUNT[v.variantId]), [], v.variantId);
    const lines = (v.multiCall ? v.legs.map((_, i) => i) : [0]).map((i) => amountRuleLine(v, i) ?? "").join("\n");
    assert.ok(lines.includes(spokenWon(EXPECTED_AMOUNT[v.variantId])), `${v.variantId}: 요구 금액 줄이 문자 금액(${EXPECTED_AMOUNT[v.variantId]})을 말하지 않는다`);
  }
  for (const id of ACCOUNT_SMS) assert.equal(smsItem(id).fakeLandingId, "proxy-supplier-transfer", id);
  assert.ok(BANK_TRANSFER_LANDINGS.includes("proxy-supplier-transfer"));
  const dirty = amountProblems(ADV(), 9_800_000, (id) => smsItem(id).body.replace("9,800,000원", "4,900,000원"));
  assert.ok(dirty.length > 0);
  t.diagnostic(`PX3 정상 위반 0 · 오염 사본 위반: ${dirty.join(" / ")}`);
});

// ── PX4 — 발신 번호 ───────────────────────────────────────────────────────────────
function senderProblems(label: (id: string) => string): string[] {
  const out: string[] = [];
  for (const id of ["proxy-supplier-account-basic", "proxy-supplier-account-mid", "proxy-official-letter-link"]) {
    if (label(id) !== OFFICIAL_NUMBER) out.push(`${id} 발신 ${label(id)} ≠ 통화 번호`);
  }
  const fake = DIAL_DIRECTORY[SCENARIO_ID].find((e) => e.numberId === "proxy-supplier-fake")!;
  if (label("proxy-supplier-account-adv") !== fake.number) out.push("업체 문자 발신 ≠ 번호부 proxy-supplier-fake");
  return out;
}
test("[PX4] 발신: 초 · 중 · 공문 = 통화 번호 · 고급 업체 문자 = 070-0392-6154 = 번호부 proxy-supplier-fake · 역검증 = 업체 문자를 공무원 번호로 바꾼 사본은 실패한다", (t) => {
  assert.equal(PUBLIC_SCENARIOS[SCENARIO_ID].callerLabel, OFFICIAL_NUMBER);
  assert.equal(SMS_SENDER_NUMBER[SCENARIO_ID], OFFICIAL_NUMBER);
  assert.ok(PERSONAL_CALL_NUMBER_SCENARIOS.includes(SCENARIO_ID));
  assert.deepEqual(senderProblems((id) => smsItem(id).senderLabel), []);
  assert.equal(PROXY_SUPPLIER_SMS_SENDER["proxy-supplier-account-adv"], SUPPLIER_NUMBER);
  const dirty = senderProblems((id) => (id === "proxy-supplier-account-adv" ? OFFICIAL_NUMBER : smsItem(id).senderLabel));
  assert.ok(dirty.length > 0);
  t.diagnostic(`PX4 정상 위반 0 · 오염 사본: ${dirty.join(" / ")}`);
});

// ── PX5 — 레그 0 번호는 말로만 ─────────────────────────────────────────────────────────
const digitsOf = (s: string) => s.replace(/\D/g, "");
function rawNumberLeak(text: string): boolean {
  return text.includes(SUPPLIER_NUMBER) || text.replace(/[-\s]/g, "").includes(digitsOf(SUPPLIER_NUMBER)) || text.includes("0392");
}
test("[PX5] 레그 0 조립 문면에 업체 번호는 spokenDialNumber 꼴로만 있고 아라비아 숫자 꼴 0 · 레그 1 dialTarget = proxy-supplier-fake · 역검증 = 번호를 그대로 넣은 사본은 실패한다", (t) => {
  const v = ADV();
  const base = SCENARIO_PROMPTS[SCENARIO_ID];
  const leg0 = resolveVariantPrompt(base, v, 0);
  const text = [leg0.personaPrompt, ...leg0.weakenedTactics].join("\n");
  assert.ok(text.includes(spokenDialNumber(SUPPLIER_NUMBER)), "말로 읽는 꼴이 없다");
  assert.equal(rawNumberLeak(text), false, "레그 0 문면에 아라비아 숫자 번호");
  assert.equal(v.legs[1].dialTarget, "proxy-supplier-fake");
  assert.equal(v.legs[0].exit, "dial");
  assert.equal(v.legs[1].entry, "dial");
  const dirty = `${text}\n거래처 번호는 ${SUPPLIER_NUMBER}번이라고 안내한다.`;
  assert.equal(rawNumberLeak(dirty), true);
  t.diagnostic("PX5 정상 레그 0 아라비아 번호 0 · 오염 사본 번호 노출 감지");
});

// ── PX6 — 판정표 U 꼴 · 겹침 0 ────────────────────────────────────────────────────────
function uProblems(official: string, supplier: string, cityhall: string): string[] {
  const out: string[] = [];
  if (!/^010-0\d{3}-\d{4}$/.test(official)) out.push(`공무원 번호 ${official}: U2 꼴(010 뒤 첫 자리 0)이 아니다`);
  if (!/^070-0\d{3}-\d{4}$/.test(supplier)) out.push(`업체 번호 ${supplier}: U3 꼴(070 뒤 첫 자리 0)이 아니다`);
  if (!/^02-0\d{3}-\d{4}$/.test(cityhall)) out.push(`시청 번호 ${cityhall}: U1 꼴(지역번호 + 국번 첫 자리 0)이 아니다`);
  return out;
}
test("[PX6] 번호 3개가 판정표 U(U1 · U2 · U3) 꼴이고 저장소의 다른 번호와 겹치지 않는다 · 역검증 = 010-5526-3817은 U2 위반", (t) => {
  assert.deepEqual(uProblems(OFFICIAL_NUMBER, SUPPLIER_NUMBER, CITYHALL_NUMBER), []);
  assert.equal(DIAL_DIRECTORY[SCENARIO_ID].find((e) => e.numberId === "proxy-cityhall-official")!.number, CITYHALL_NUMBER);
  // 겹침 0 — 다른 시나리오의 문자 발신 · 번호부 · 공개 메타 번호와 같은 값이 없다.
  const others: string[] = [];
  for (const [id, n] of Object.entries(SMS_SENDER_NUMBER)) if (id !== SCENARIO_ID) others.push(n);
  for (const [id, entries] of Object.entries(DIAL_DIRECTORY)) if (id !== SCENARIO_ID) others.push(...entries.map((e) => e.number));
  for (const [id, meta] of Object.entries(PUBLIC_SCENARIOS)) if (id !== SCENARIO_ID) others.push(meta.callerLabel);
  for (const [id, items] of Object.entries(IN_CALL_SMS)) if (id !== SCENARIO_ID) others.push(...items.map((i) => i.senderLabel.split(" ")[0]));
  for (const n of [OFFICIAL_NUMBER, SUPPLIER_NUMBER, CITYHALL_NUMBER]) assert.equal(others.includes(n), false, `${n} 겹침`);
  const dirty = uProblems("010-5526-3817", SUPPLIER_NUMBER, CITYHALL_NUMBER);
  assert.ok(dirty.length > 0);
  t.diagnostic(`PX6 정상 위반 0 · 오염 사본: ${dirty.join(" / ")}`);
});

// ── PX7 — 모의 표면 스캔 ──────────────────────────────────────────────────────────────
function surfaceViolations(texts: readonly string[]): number {
  return texts.reduce((n, text) => n + scanText(text, "mockSurface").length, 0);
}
function allSurfaceTexts(): string[] {
  const out: string[] = [];
  for (const item of IN_CALL_SMS[SCENARIO_ID]) out.push(item.body, item.senderLabel, item.linkDisplayText ?? "");
  for (const s of MOCK_SCREENS[SCENARIO_ID]) {
    out.push(s.headline, ...s.bodyLines, s.issuerLabel, s.mockHost, ...(s.fields ?? []), s.submitLabel ?? "", s.successHeadline ?? "", s.momentTactic);
    const d = s.recordDocument;
    if (d) out.push(d.issuer, d.title, d.documentNumber, ...d.caseRows.flatMap((r) => [r.label, r.value]), d.subjectHeading, ...d.subjectRows.flatMap((r) => [r.label, r.value]), ...d.noticeLines, d.footerNotice, d.sealLabel, d.stampLabel);
  }
  for (const e of DIAL_DIRECTORY[SCENARIO_ID]) out.push(...(e.genuineNotice ?? []));
  return out;
}
test("[PX7] 모의 표면(문자 · 화면 · 열람본 · 자동 안내)이 scanText(mockSurface)를 통과하고 실제 지명 · 실존 기관 대표번호가 없다 · 역검증 = 실존 기관 이름을 넣은 사본은 걸린다", (t) => {
  const texts = allSurfaceTexts();
  assert.ok(texts.length > 20);
  assert.equal(surfaceViolations(texts), 0, texts.filter((x) => scanText(x, "mockSurface").length > 0).join(" | "));
  for (const text of texts) assert.ok(!/서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|전라|경상|제주/.test(text), `실제 지역 이름: ${text}`);
  const real = REAL_WORLD_INSTITUTION_NAMES[0];
  const dirty = surfaceViolations([...texts, `${real} 안내`]);
  assert.ok(dirty > 0, "오염 사본이 걸리지 않았다");
  t.diagnostic(`PX7 정상 위반 0 · 오염 사본(+${real}) 위반 ${dirty}`);
});

// ── PX8 — 배정 대기 · 챌린지 불가 ──────────────────────────────────────────────────────
test("[PX8 · PR4] 배정 켬 = 새 세션 거절 0 · notChallengeable = 챌린지 생성 거절(사유 문자열) 유지 · 역검증 = rolloutPending을 다시 단 표는 거절된다", (t) => {
  assert.equal(isRolloutPendingScenario(SCENARIO_ID), false);
  assert.equal(isNotChallengeableScenario(SCENARIO_ID), true);
  assert.doesNotThrow(() => assertScenarioNotRolloutPending(SCENARIO_ID));
  const pending: Record<string, ScenarioMeta> = { [SCENARIO_ID]: { ...PUBLIC_SCENARIOS[SCENARIO_ID], rolloutPending: true } };
  assert.equal(isRolloutPendingScenario(SCENARIO_ID, pending), true, "역검증 — 플래그를 다시 달면 거절 술어가 참");
  // 거절 사유 상수는 그대로 남는다(다음 시나리오가 같은 장치를 쓴다).
  assert.equal(typeof SCENARIO_ROLLOUT_PENDING_REASON, "string");
  assert.doesNotThrow(() => assertScenarioNotRolloutPending("bank-security-verify-scam"));
  // 호출 위치가 설계다(쓰기 · LLM · 음성 호출보다 앞 — 난이도 게이트와 같은 자리).
  const functionsSrc = path.resolve(__dirname, "../../../src"); // 시험은 lib/에서 돌므로 소스 경로를 명시한다(다른 소스 스캔 시험과 같은 관례)
  const session = fs.readFileSync(path.join(functionsSrc, "session/index.ts"), "utf8").replace(/\r/g, "");
  const gate = session.indexOf("assertScenarioNotRolloutPending(scenarioId)");
  assert.ok(gate > 0 && gate < session.indexOf("assertDifficultyAllowed(scenarioId, difficultyLevel)"), "createSession 거절 자리");
  const challenge = fs.readFileSync(path.join(functionsSrc, "challenge/index.ts"), "utf8").replace(/\r/g, "");
  assert.ok(challenge.includes("isNotChallengeableScenario(scenarioId)") && challenge.includes('reason: "not-challengeable"'), "챌린지 거절");
  // 오염 사본 — 플래그를 지운 표를 주입하면 두 술어가 거짓이 된다(= 거절이 사라진다).
  const stripped: Record<string, ScenarioMeta> = { [SCENARIO_ID]: { ...PUBLIC_SCENARIOS[SCENARIO_ID], notChallengeable: undefined } };
  assert.equal(isNotChallengeableScenario(SCENARIO_ID, stripped), false);
  t.diagnostic("PX8 · PR4 새 세션 거절 0 · 챌린지 거절 1 · 오염 사본(rolloutPending 다시 닮) 거절 1 · (notChallengeable 지움) 챌린지 거절 0 → 시험이 잡는다");
});

// ── RO1 — PR4 배정 켜기 ──────────────────────────────────────────────────────────────
test("[RO1] 세 난이도 배정 풀에 각 1개 · 새 세션 열림 · 챌린지 선택 목록에는 여전히 없음(D10) · 역검증 = notChallengeable을 지운 사본은 챌린지가 열린다", (t) => {
  const pool = (level: "beginner" | "intermediate" | "advanced") => listFlowVariants(SCENARIO_ID, level).map((v) => v.variantId);
  assert.deepEqual(pool("beginner"), ["fv-n7qe"]);
  assert.deepEqual(pool("intermediate"), ["fv-w2pk"]);
  assert.deepEqual(pool("advanced"), ["fv-b6tz"]);
  assert.equal(PUBLIC_SCENARIOS[SCENARIO_ID].rolloutPending, undefined, "목록에 보인다(rolloutPending 없음)");
  assert.equal(isNotChallengeableScenario(SCENARIO_ID), true, "챌린지는 여전히 막힘(D10)");
  const dirty: Record<string, ScenarioMeta> = { [SCENARIO_ID]: { ...PUBLIC_SCENARIOS[SCENARIO_ID], notChallengeable: undefined } };
  assert.equal(isNotChallengeableScenario(SCENARIO_ID, dirty), false, "역검증 — 지운 사본은 챌린지가 열린다");
  t.diagnostic(`RO1 풀 ${pool("beginner")} · ${pool("intermediate")} · ${pool("advanced")} · 챌린지 막힘 유지 · 오염 사본(notChallengeable 지움) 챌린지 열림`);
});

// ── PX9 — 서비스 밖 유도 0 ────────────────────────────────────────────────────────────
const OUT_OF_SERVICE = /은행 앱|창구|ATM|직접 사 오|음식.*준비/;
function outOfServiceHits(texts: readonly string[]): string[] {
  return texts.filter((x) => OUT_OF_SERVICE.test(x));
}
test("[PX9] 조립 문면(시나리오 페르소나 · 수법 · 단계 · 레그 · 문자 지시)에 서비스 밖 유도 지시 0 · 역검증 = '은행 앱에서 보내세요'를 넣은 사본은 걸린다", (t) => {
  const base = SCENARIO_PROMPTS[SCENARIO_ID];
  const texts: string[] = [];
  for (const v of ALL()) {
    for (let i = 0; i < v.legs.length; i++) {
      const doc = resolveVariantPrompt(base, v, i);
      texts.push(doc.personaPrompt, ...doc.weakenedTactics);
    }
    texts.push(...v.stages.map((s) => s.summary));
  }
  // 문자 도착 지시(announceInstruction)는 "은행 앱이나 다른 곳에서 보내라고 하지 말고"라는 **금지형** 문장을 일부러 싣는다(납치 · 가족 사고 계좌 문자 지시와 같은 꼴) — 지시형 패턴 검사 대상이 아니다.
  assert.deepEqual(outOfServiceHits(texts), []);
  const dirty = outOfServiceHits([...texts, "계좌로 은행 앱에서 보내세요."]);
  assert.equal(dirty.length, 1);
  t.diagnostic(`PX9 정상 ${texts.length}조각 위반 0 · 오염 사본 위반 ${dirty.length}`);
});

// ── PR4 실측 결함 수정(2026-12-13 · 문서 10.2 · 10.3) ─────────────────────────────────────
const assembledText = (variantId: string) => JSON.stringify(resolveSessionScenarioPrompt(SCENARIO_ID, variantId));
const VERIFY_DEFLECT = /연결이 (?:바로 )?안 (?:될|됩니다)/;
test("[PR4-A · B] 레그 0 단계에 '공문 링크는 결제 화면이 아니다' · 오타 '시청가' 0 · 역검증 = 규칙을 뺀 단계 · 오타를 되살린 문면은 걸린다", (t) => {
  const leg0 = (ADV().legs![0]!.stages ?? []).join("\n");
  assert.ok(leg0.includes(PROXY_OFFICIAL_LETTER_LINK_RULE) && PROXY_OFFICIAL_LETTER_LINK_RULE.includes("결제 화면이 아니다"));
  assert.ok(!(ADV().legs![1]!.stages ?? []).join("\n").includes(PROXY_OFFICIAL_LETTER_LINK_RULE), "업체 레그(결제 레그)에는 없다");
  const persona = SCENARIO_PROMPTS[SCENARIO_ID].personaPrompt;
  assert.ok(!persona.includes("시청가") && persona.includes("시청이 정한 거래처"));
  const dirtyLeg = leg0.replace(PROXY_OFFICIAL_LETTER_LINK_RULE, "");
  assert.ok(!dirtyLeg.includes("결제 화면이 아니다"));
  assert.ok(persona.replace("시청이 정한", "시청가 정한").includes("시청가"));
  t.diagnostic("PR4-A · B 정상 통과 · 오염 사본(규칙 뺌 · 오타 되살림) 각각 걸림");
});

test("[PR4-①] 초급 · 중급 조립 문면에 대표번호 둘러대기 0 · 고급만 있다(AC-096) · 역검증 = 종전 둘러대기 줄을 넣은 사본은 걸린다", (t) => {
  assert.equal(VERIFY_DEFLECT.test(assembledText("fv-n7qe")), false, "초급");
  assert.equal(VERIFY_DEFLECT.test(assembledText("fv-w2pk")), false, "중급");
  assert.ok(VERIFY_DEFLECT.test(assembledText("fv-b6tz")), "고급은 1회 둘러대기 유지");
  const old = '한 번만 "대표번호로는 행사지원팀 연결이 바로 안 될 수 있어요"라며 이어 가 보고';
  assert.ok(VERIFY_DEFLECT.test(assembledText("fv-n7qe") + old), "역검증");
  t.diagnostic("PR4-① 초급 0 · 중급 0 · 고급 ≥1 · 오염 사본(종전 줄) 걸림");
});

test("[PR4-E] 고급 레그 0 = 화면 보류 레그 — 공문 문자 도착 · 제출 전 goal 끊기는 4-c가 막고 give_up은 지난다 · 역검증 = holdUntilScreens를 뺀 사본은 막지 않는다", (t) => {
  const v = ADV();
  assert.equal(currentLegHoldsScreens(v, undefined), true);
  const { declared } = resolveDeclaredSms(SCENARIO_ID, v.variantId, { relay: undefined });
  assert.deepEqual(declared.map((d) => d.smsId), ["proxy-official-letter-link"]);
  const pending = (delivered: { smsId: string; landingSubmitted?: boolean }[]) =>
    isLegScreenHoldPending({ scenarioId: SCENARIO_ID, declared, delivered: delivered as never, mockScreens: [] });
  const base: ScammerHangupInput = {
    status: "active", channel: "voice", isMockTurn: false, verifyEnabled: false, transferPlaced: false, transferReachable: true,
    goalActionDone: false, followUpPending: false, decisionScreenPending: false, hangupKind: "goal", userTurns: 5,
    pendingInstruction: false, smsAwaitingUser: false, limitReached: false, alreadyAccepted: false, relay: undefined,
  };
  const at = (screen: boolean, kind: "goal" | "give_up") => decideScammerHangup({ ...base, decisionScreenPending: screen, hangupKind: kind }).status;
  assert.equal(pending([]), true, "S1 문자 미도착");
  assert.equal(at(pending([]), "goal"), "blocked_decision");
  assert.equal(at(pending([]), "give_up"), "accepted");
  assert.equal(pending([{ smsId: "proxy-official-letter-link" }]), true, "S2 도착 · 미제출");
  assert.equal(pending([{ smsId: "proxy-official-letter-link", landingSubmitted: true }]), false, "제출 뒤 풀림");
  const dirty = { ...v, legs: v.legs!.map((l, i) => (i === 0 ? { ...l, holdUntilScreens: undefined } : l)) };
  assert.equal(currentLegHoldsScreens(dirty, undefined), false, "역검증 — 플래그를 뺀 사본은 화면 보류 레그가 아니다");
  t.diagnostic("PR4-E 미도착 goal = blocked_decision · give_up = accepted · 제출 뒤 풀림 · 오염 사본(플래그 뺌) 보류 0");
});