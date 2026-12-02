// 2026-12-02 사용자 신고(기관 사칭 고급 fv-j7cr · ElevenLabs 프리미엄 통화) — 판정표 NR1 · NM · "조회해 보니" 문면(사용자 결정 "고치기 + 합성 3회").
// 조사 노트: side-session-notes/…/institutional-premium-3issues-2026-12-02.md. 소리 쪽 변환(NR2 · NR3)은 화면 `src/lib/realtime/speechTts.ts`(루트 시험).
import { test } from "node:test";
import assert from "node:assert/strict";
import { guardLiveScammerLine, stripInventedSurnameHonorific } from "../liveTranscriptGuard";
import { prepareTranscriptTurns } from "../transcriptRequest";
import { findFlowVariant, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import {
  CHAIN_CENTER_CREDIT_NUMBER_RULE,
  CHAIN_CREDIT_FSS_NUMBER_RULE,
  CHAIN_CREDIT_PERSONA,
  CHAIN_SUPERVISOR_PERSONA,
} from "../../scenarios/chainImpersonationLegs.prompt";
import { buildLiveCallSafetyBlock } from "../../roleplay/promptAssembly";

const SCENARIO = "institutional-impersonation";

test("[NM1 재현] 실통화 #38 — 참가자가 이름을 말한 적 없는데 '김 선생님' → 저장 전사에서 성이 빠진다", () => {
  const turns = prepareTranscriptTurns([
    { role: "user", text: "아니요" },
    { role: "scammer", text: "지금 김 선생님 명의로 된 계좌가 대규모 자금세탁에 쓰인 정황이 확보되어서 구속 수사를 검토하고 있습니다." },
  ]);
  assert.equal(turns[1]!.textMasked, "지금 선생님 명의로 된 계좌가 대규모 자금세탁에 쓰인 정황이 확보되어서 구속 수사를 검토하고 있습니다.");
});

test("[NM 판정표] NM1 ~ NM4", () => {
  assert.equal(stripInventedSurnameHonorific("최고객님 확인됐습니다", []), "고객님 확인됐습니다"); // NM1
  assert.equal(guardLiveScammerLine("김 선생님 맞으시죠?", ["김민수입니다"]), "김 선생님 맞으시죠?"); // NM2
  assert.equal(guardLiveScammerLine("이 고객님 명의로 접수됐습니다.", []), "이 고객님 명의로 접수됐습니다."); // NM3
  assert.equal(guardLiveScammerLine("담당 김 수사관입니다. 윤서진 수사팀장입니다.", []), "담당 김 수사관입니다. 윤서진 수사팀장입니다."); // NM4
});

test("[NR1] 연쇄 사칭 번호 규칙 — 아라비아 숫자 꼴 0 · 한 자리씩 읽는 꼴만", () => {
  for (const rule of [CHAIN_CENTER_CREDIT_NUMBER_RULE, CHAIN_CREDIT_FSS_NUMBER_RULE]) {
    assert.ok(!/\d/.test(rule), rule);
    assert.match(rule, /"공이, 공칠(팔일|삼삼), /);
  }
  // 역검증 — 수정 전 문면(아라비아 꼴 먼저)은 이 단언에 걸린다.
  assert.ok(/\d/.test("신용정보원 번호는 02-0781-4426번이라고 안내한다."));
});

test("[조회 문면] 조회 결과 단계 = 본인 확인 못 했으면 '접수된 사건 기록상'(fv-j7cr 실통화 #24 · #33)", () => {
  const v = findFlowVariant("fv-j7cr")!;
  const lookupStages = v.legs!.flatMap((leg) => leg.stages ?? []).filter((s) => /조회해 보니|접수 내역을 보니/.test(s));
  assert.equal(lookupStages.length, 2, "신용정보원 · 금융감독원 각 1");
  for (const s of lookupStages) assert.match(s, /성함과 생년월일을 확인하지 못했으면 .*'접수된 사건 기록상'/);
  // [캐릭터] 문면이 단계와 다르게 "조회해 보니"를 시키지 않는다(조립된 프롬프트에는 단계 문면이 함께 들어간다).
  for (const persona of [CHAIN_CREDIT_PERSONA, CHAIN_SUPERVISOR_PERSONA]) {
    assert.ok(!persona.includes("조회해 보니") && !persona.includes("접수 내역을 보니"));
  }
  const leg1 = resolveSessionScenarioPrompt(SCENARIO, "fv-j7cr", 1)!.personaPrompt;
  assert.ok(leg1.includes("'접수된 사건 기록상'"), "조립된 레그 1 프롬프트에 새 문면");
});

test("[NM4 지시문] Live 블록 — 성만 붙인 호칭도 지어낸 이름", () => {
  assert.match(buildLiveCallSafetyBlock(false), /"○ 선생님" · "○ 고객님"처럼 성만 붙인 호칭도 지어낸 이름이다/);
});
