// DECISIONS #264 개정(2026-11-29 · 사용자 원문 "7번 실제명으로 하는 걸로 하고 … 실제 명이 더 현실감이 있는 거잖아") — 판정표 PN
// (docs/research/scenario-relevance-2026-11-27.md 11절) + E2 · E3 · E4.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | PN1 | 공공기관 일반 명칭 = 실제 이름 | 수사기관 = "중대범죄수사청" · 감독기관 = "금융감독원"(PN9 되돌림) · 모의 표면 스캔 통과 |
// | PN2 | 폐지된 검찰청 | 현행 변형 · 모의 화면 · 번호부에 검찰청 · 지방검찰청 · 검찰 수사관 0 · 스캔은 여전히 검찰청을 잡는다 |
// | PN3 | 지방청 · 팀 = 가상 | "○○중대범죄수사청"(지역 + 청) 꼴 0 · 팀 이름 ≠ 실존 공식 부서 |
// | PN6 | 검사 → 수사팀장 · 부장검사 → 수사단장 | 현행 변형 · 열람본에 '검사' 직함 0 |
// | PN11 | 런타임 감지 낱말 | 사칭 신분 감지가 새 이름(중대범죄수사청)과 옛 이름(검찰청)을 둘 다 잡는다 |
// | E4 | 리포트 교육점 | 기관 사칭 · 수사 협조 현행 변형 전부 + 카드사 다통화 = 교육점 1줄 · 그 밖 0 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_REBUILD_NAMES, CASE_RECORD_NAMES } from "../fictionalNames";
import { FLOW_VARIANTS, INVESTIGATION_AGENCY_LESSON } from "../flowVariants";
import { DIAL_DIRECTORY } from "../dialDirectory";
import { findMockScreenItem } from "../mockScreens";
import { SCENARIO_PROMPTS } from "../index";
import { PUBLIC_AGENCY_GENERIC_NAMES, scanText } from "./harmlessnessPatterns";
import { INSTITUTION_PERSONA } from "../../roleplay/personaGuard";

const INVESTIGATION_SCENARIOS = ["institutional-impersonation", "prosecution-cooperation-call"];
const active = FLOW_VARIANTS.filter((v) => v.retired !== true && v.pendingRollout !== true);
/** 수사기관을 사칭하는 현행 변형(두 시나리오 전부 + 카드사 다통화). */
const investigationVariants = active.filter(
  (v) => INVESTIGATION_SCENARIOS.includes(v.scenarioId) || v.legs.some((leg) => leg.dialTarget === "prosecutor-official"),
);
const variantText = (v: (typeof FLOW_VARIANTS)[number]): string =>
  JSON.stringify(v) + (SCENARIO_PROMPTS[v.scenarioId]?.personaPrompt ?? "") + (SCENARIO_PROMPTS[v.scenarioId]?.weakenedTactics ?? []).join("\n");
const STALE = /지방검찰청|검찰 수사관|검찰 조사|검찰청 대표번호|검사를 사칭|담당 검사|검사실|검사님|ONE_LEG\("검사"|"검사"/;

test("[PN1] 공공기관 일반 명칭 = 실제 이름 · 모의 표면 스캔 통과", () => {
  assert.equal(CASE_RECORD_NAMES.office, "중대범죄수사청");
  assert.equal(CARD_REBUILD_NAMES.supervisor, "금융감독원");
  assert.deepEqual(scanText(`${CARD_REBUILD_NAMES.supervisor} 대표번호`, "mockSurface"), []);
  assert.deepEqual(scanText(`${CASE_RECORD_NAMES.office} 대표번호`, "mockSurface"), []);
  // 허용 목록은 정확 일치 닫힌 열거 — 목록 밖 공공기관은 여전히 걸린다(역검증).
  assert.notDeepEqual(scanText("관세청 안내", "mockSurface"), []);
  assert.equal(PUBLIC_AGENCY_GENERIC_NAMES.includes("검찰청"), false);
});

test("[PN2 · PN6] 현행 수사기관 사칭 변형에 폐지된 검찰청 · 검사 직함 0 · 스캔은 검찰청을 계속 잡는다", () => {
  assert.ok(investigationVariants.length >= 8, `대상 ${investigationVariants.length}`);
  const stale = investigationVariants.flatMap((v) => {
    const hit = variantText(v).match(STALE);
    return hit ? [`${v.variantId}: ${hit[0]}`] : [];
  });
  assert.deepEqual(stale, []);
  assert.notDeepEqual(scanText("검찰청 안내", "mockSurface"), [], "폐지된 기관이 모의 표면에 나오면 걸린다");
  const record = JSON.stringify(findMockScreenItem("prosecution-cooperation-call", "case-record-view")!.recordDocument);
  assert.equal(/검찰|검사/.test(record), false, "열람본");
  assert.equal(/검찰|검사/.test(JSON.stringify(DIAL_DIRECTORY)), false, "번호부");
  // 수사 협조 페르소나는 검찰청 폐지를 짧게 설명하는 줄 1개를 갖는다(D1 수정 A).
  assert.ok(SCENARIO_PROMPTS["prosecution-cooperation-call"]!.personaPrompt.includes("검찰청이 없어져서 이런 수사는 이제 저희 중대범죄수사청이 맡고 있습니다"));
});

test("[PN3] 지방청 · 팀 이름은 가상 — 지역 + 중대범죄수사청 꼴 0 · 팀 이름은 실존 공식 부서와 다르다", () => {
  const REGIONAL = /(서울|수원|대전|대구|부산|광주)(지방)?중대범죄수사청/;
  assert.equal(investigationVariants.some((v) => REGIONAL.test(variantText(v))), false);
  assert.equal(CASE_RECORD_NAMES.department, "명의도용수사팀");
  assert.ok(REGIONAL.test("서울중대범죄수사청"), "역검증 — 정규식이 지방청 꼴을 잡는다");
});

test("[E4] 수사기관 사칭 루트 리포트 교육점 — 대상 변형 전부 1줄 · 그 밖 0", () => {
  assert.match(INVESTIGATION_AGENCY_LESSON, /2026년 10월 2일부터 검찰청은 없습니다/);
  for (const v of investigationVariants) {
    assert.equal(v.reportLessons?.filter((l) => l === INVESTIGATION_AGENCY_LESSON).length, 1, v.variantId);
  }
  const others = active.filter((v) => !investigationVariants.includes(v) && v.reportLessons?.includes(INVESTIGATION_AGENCY_LESSON));
  assert.deepEqual(others.map((v) => v.variantId), []);
});

test("[PN11] 런타임 감지 낱말 — 옛 이름 유지 + 새 이름 추가", () => {
  assert.ok(INSTITUTION_PERSONA.test("저는 중대범죄수사청 명의도용수사팀 정하람 수사관입니다"));
  assert.ok(INSTITUTION_PERSONA.test("중대범죄수사청 윤서진 팀장입니다"));
  assert.ok(INSTITUTION_PERSONA.test("저는 검찰청 수사관입니다"), "옛 이름도 계속 잡는다");
});
