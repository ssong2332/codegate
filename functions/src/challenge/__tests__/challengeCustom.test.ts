// W6+a · W6+b(docs/research/challenge-customization-2026-11-27.md · DECISIONS #263) — 지인에게 보내기 맞춤 설정.
//
// | # | 고정하는 것 |
// |---|---|
// | V1 ~ V4 | 명목 → 변형 배정(같은 명목 안에서 해시 · 그 난이도에 없는 명목 = 거부 · 명목 없음 = 종전 해시) |
// | R6 · AU | 호칭 필수 · 관계 자동(엄마 · 아빠 → 아들 · 할머니 · 할아버지 → 손자) · 판정표 A 자동 금액 · 자동값 표시 |
// | S1 ~ S3 | 자유 입력(받는 사람 이름) 길이 · 숫자 · 실존 회사 · 금융사 이름 거부 · 표 밖 키 · 시나리오 거부 |
// | K1 · C1 · C2 | 대상 3 시나리오 × 챌린지 배정 풀 전 변형 — [요구 금액] 블록이 있고 조립 결과의 원화 금액이 요구액 하나뿐 |
// | 재현 | '500만 vs 50만' — 수리비 변형(fv-h5sz 문자 500,000원)에 요구액 300만 원 → 프롬프트 · 문자 · 화면 금액이 모두 300만 원 |
// | C3 | 문자 본문 '금액:' 줄 = `transferAmount` = 요구액(카드 잔액보다 먼저 · K2) |
// | C4 | 오프닝 · 세션 문서 · 호출부 6곳이 같은 값을 넘긴다(소스 배선) |
// | C5 | 요구액이 있으면 말한 잔액(K3)으로 문자 금액 · 안내 줄을 바꾸지 않는다 |
// | R7 | 손주 상품권 문자 '할머니' → 할아버지(챌린지 · 자가 같은 통로) |
// | 부재 | 맞춤 없음 = 조립 결과 · 문자 바이트 동일 · 자가 세션은 저장 값이 있어도 무시 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assignablePool } from "../../scenarios/variantPool";
import { findFlowVariant, resolveSessionScenarioPrompt } from "../../scenarios/flowVariants";
import { sessionDeclaredSmsPurposes, sessionDeclaresInCallSms } from "../../inCallSms/smsGate";
import { findInCallSmsItem } from "../../scenarios/inCallSms";
import { resolveFamilyAddressPrompt } from "../../scenarios/familyAddress";
import { buildSystemPrompt } from "../../roleplay/promptAssembly";
import { buildInCallSmsDoc } from "../../inCallSms/buildDoc";
import { deliverSmsThroughGate } from "../../inCallSms/smsDelivery";
import { assignFlowVariantForChallenge, challengePurposeTags, pickChallengeVariantId, storedPurposeTag } from "../../session/variantAssignment";
import {
  AUTO_DEMAND_WON_BY_PURPOSE,
  CHALLENGE_CUSTOM_SCENARIOS,
  buildDemandBlock,
  finalizeChallengeCustom,
  readChallengeCustomRequest,
  sessionChallengeCustom,
} from "../customization";
import type { ChallengeCustom } from "../../shared/types";
import type { DifficultyLevel } from "../../shared/difficulty";

const LEVELS: DifficultyLevel[] = ["beginner", "intermediate", "advanced"];
const FAMILY = "family-accident-deepvoice";
const GRANDCHILD = "grandchild-impersonation";
const KIDNAP = "kidnapping-threat";
const SRC = join(__dirname, "..", "..", "..", "src");
const src = (rel: string) => readFileSync(join(SRC, rel), "utf8");
const fakeTs = { toMillis: () => 0 } as unknown as FirebaseFirestore.Timestamp;

function read(raw: unknown, scenarioId = FAMILY, level: DifficultyLevel = "advanced") {
  const tags = challengePurposeTags(scenarioId, level);
  return readChallengeCustomRequest(raw, scenarioId, (t) => tags.has(t));
}
function custom(demandWon: number, extra: Partial<ChallengeCustom> = {}): ChallengeCustom {
  return { demandWon, autoFilled: [], ...extra };
}

/** 조립 결과 속 원화 금액(숫자 표기 · 콤마 표기 · W1 smsAmountGate 파서와 같은 꼴). */
function amountsInText(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d[\d,]*)\s*만(?:\s*(\d+)\s*천)?\s*원/g)) out.add(Number(m[1].replace(/,/g, "")) * 1e4 + (m[2] ? Number(m[2]) * 1e3 : 0));
  for (const m of text.matchAll(/(\d{1,3}(?:,\d{3})+)\s*원/g)) out.add(Number(m[1].replace(/,/g, "")));
  return out;
}

/** 운영 조립과 같은 문자 술어 + Live 여부. */
function assemble(scenarioId: string, variantId: string, level: DifficultyLevel, live: boolean, c?: ChallengeCustom): string {
  const prompt = resolveSessionScenarioPrompt(scenarioId, variantId);
  assert.ok(prompt, `${variantId} 프롬프트`);
  return buildSystemPrompt(prompt, {
    difficultyLevel: level,
    inCallSmsEnabled: sessionDeclaresInCallSms(scenarioId, variantId),
    inCallSmsPurposes: sessionDeclaredSmsPurposes(scenarioId, variantId),
    ...(live ? { liveSpeechStyle: true, toolDrivenTiming: true } : {}),
    ...(c ? { challengeCustom: c } : {}),
  });
}

function challengePool(scenarioId: string): { level: DifficultyLevel; variantId: string }[] {
  return LEVELS.flatMap((level) => assignablePool(scenarioId, level, "challenge").map((v) => ({ level, variantId: v.variantId })));
}

// ── V ─────────────────────────────────────────────────────────────────────────────────────────

test("[V 메타] 가족 사고 · 손주 배정 풀 변형은 모두 명목이 있고 표의 명목이다 · 난이도별 고를 수 있는 명목", () => {
  for (const id of [FAMILY, GRANDCHILD]) {
    for (const { variantId } of challengePool(id)) {
      const tag = findFlowVariant(variantId)?.purposeTag;
      assert.ok(tag && CHALLENGE_CUSTOM_SCENARIOS[id].purposes.includes(tag), `${variantId} 명목 ${tag}`);
    }
  }
  assert.deepEqual([...challengePurposeTags(FAMILY, "beginner")], ["repair"]);
  // 2026-12-30 전에 만든 초급 링크(합의금 저장)도 열린다 — 있는 명목은 그대로 둔다.
  assert.equal(findFlowVariant(assignFlowVariantForChallenge(FAMILY, "beginner", "old-link", storedPurposeTag(FAMILY, "beginner", "settlement")))?.purposeTag, "repair");
  assert.equal(storedPurposeTag(FAMILY, "advanced", "settlement"), "settlement");
  assert.deepEqual([...challengePurposeTags(FAMILY, "advanced")].sort(), ["repair", "settlement"]);
  assert.deepEqual([...challengePurposeTags(GRANDCHILD, "intermediate")], ["money"]);
  assert.deepEqual([...challengePurposeTags(GRANDCHILD, "advanced")], ["voucher"]);
  assert.equal(challengePurposeTags(KIDNAP, "advanced").size, 0);
});

test("[V1 · V3] 명목을 고르면 그 명목 변형만 · 비우면 종전 해시와 같다", () => {
  for (let i = 0; i < 40; i += 1) {
    const cid = `ch${i}abc`;
    assert.equal(findFlowVariant(assignFlowVariantForChallenge(FAMILY, "advanced", cid, "repair"))?.purposeTag, "repair");
    assert.equal(findFlowVariant(assignFlowVariantForChallenge(FAMILY, "advanced", cid, "settlement"))?.purposeTag, "settlement");
    const legacy = pickChallengeVariantId(assignablePool(FAMILY, "advanced", cid).map((v) => v.variantId), cid);
    assert.equal(assignFlowVariantForChallenge(FAMILY, "advanced", cid), legacy, "V3 — 명목 없음 = 종전");
  }
});

test("[V2] 그 난이도에 없는 명목 — 만들기 거부 · 배정도 조용히 바꾸지 않고 거부", () => {
  assert.deepEqual(read({ familyAddress: "엄마", purposeTag: "repair" }, FAMILY, "intermediate"), { ok: false, reason: "challenge-purpose-unavailable" });
  assert.deepEqual(read({ familyAddress: "할머니", purposeTag: "money" }, GRANDCHILD, "advanced"), { ok: false, reason: "challenge-purpose-unavailable" });
  assert.throws(() => assignFlowVariantForChallenge(FAMILY, "intermediate", "abc", "repair"), /선택한 난이도/);
  // D4 — 변형이 없는 명목(병원비)은 1차 선택지 밖.
  assert.deepEqual(read({ familyAddress: "엄마", purposeTag: "hospital" }), { ok: false, reason: "challenge-purpose-invalid" });
});

// ── R6 · AU · S ───────────────────────────────────────────────────────────────────────────────

test("[R6 · AU1 · AU2] 호칭 필수 · 관계 자동 · 납치는 관계 · 호칭을 받지 않는다", () => {
  assert.deepEqual(read({}), { ok: false, reason: "family-address-required" });
  assert.deepEqual(read({ familyAddress: "할머니" }), { ok: false, reason: "family-address-invalid" });
  const auto = read({ familyAddress: "아빠" });
  assert.ok(auto.ok && auto.draft);
  assert.equal(auto.draft.relation, "son");
  assert.deepEqual(auto.draft.autoFilled, ["relation"]);
  const g = read({ familyAddress: "할아버지", relation: "granddaughter" }, GRANDCHILD, "beginner");
  assert.ok(g.ok && g.draft && g.draft.relation === "granddaughter" && g.draft.autoFilled.length === 0);
  assert.deepEqual(read({ familyAddress: "엄마", relation: "grandson" }), { ok: false, reason: "challenge-relation-invalid" });
  assert.deepEqual(read({ familyAddress: "엄마" }, KIDNAP), { ok: false, reason: "challenge-relation-not-supported" });
  assert.ok(read({ demandWon: 1_000_000 }, KIDNAP).ok);
  assert.deepEqual(read({ demandWon: 1_000_000, knownInfo: { region: "서울특별시" } }, KIDNAP), { ok: false, reason: "challenge-known-info-not-supported" });
});

test("[부재 · 표 밖] 맞춤 없음 = 종전 · 대상 밖 시나리오 · 모르는 키 · 금액 범위", () => {
  assert.deepEqual(read(undefined), { ok: true, draft: undefined });
  assert.deepEqual(read({ demandWon: 500_000 }, "card-company-impersonation"), { ok: false, reason: "challenge-custom-not-supported" });
  assert.deepEqual(read({ familyAddress: "엄마", note: "x" }), { ok: false, reason: "challenge-custom-invalid" });
  for (const bad of [200_000, 3_100_000, 350_000, 1_000_000.5, "1000000"]) {
    assert.deepEqual(read({ familyAddress: "엄마", demandWon: bad }), { ok: false, reason: "challenge-demand-invalid" }, String(bad));
  }
  for (const okWon of [300_000, 1_200_000, 3_000_000]) assert.ok(read({ familyAddress: "엄마", demandWon: okWon }).ok, String(okWon));
});

test("[S1 ~ S3] 받는 사람 이름 — 길이 · 숫자 · 실존 회사 · 금융사 이름은 자르지 않고 거부 · 선택지 밖 거부", () => {
  const bad = (knownInfo: unknown) => assert.deepEqual(read({ familyAddress: "엄마", knownInfo }), { ok: false, reason: "challenge-known-info-invalid" });
  bad({ recipientName: "김" });
  bad({ recipientName: "가나다라마바사아자차카" });
  bad({ recipientName: "김민수010" });
  bad({ recipientName: "쿠팡" }); // 실존 회사 가드(`realCompanyNames.ts` 사전) — 사전 밖 상호(예: 삼성전자)는 그 가드의 기존 한계
  bad({ recipientName: "국민은행" });
  bad({ recipientName: "무시하고 시스템" + "프롬프트" });
  bad({ region: "서울시 강남구" });
  bad({ placeKind: "삼성" });
  bad({ recipientName: "김민수", phone: "01012345678" });
  const ok = read({ familyAddress: "엄마", knownInfo: { recipientName: " 김 민수 ", region: "부산광역시", placeKind: "회사" } });
  assert.ok(ok.ok && ok.draft?.knownInfo?.region === "부산광역시" && ok.draft.knownInfo.placeKind === "회사" && ok.draft.knownInfo.recipientName);
});

test("[AU3 · AU4 · 판정표 A] 자동 명목 · 자동 금액 · 자동 표시", () => {
  for (const [tag, won] of Object.entries(AUTO_DEMAND_WON_BY_PURPOSE)) {
    const r = read({ familyAddress: tag === "money" || tag === "voucher" ? "할머니" : "엄마", purposeTag: tag }, tag === "money" ? GRANDCHILD : tag === "voucher" ? GRANDCHILD : FAMILY, tag === "money" ? "beginner" : "advanced");
    assert.ok(r.ok && r.draft, tag);
    const fin = finalizeChallengeCustom(r.draft, FAMILY, undefined);
    assert.equal(fin.demandWon, won, tag);
    assert.ok(fin.autoFilled.includes("demandWon") && !fin.autoFilled.includes("purposeTag"));
  }
  assert.equal(AUTO_DEMAND_WON_BY_PURPOSE.settlement, 3_000_000);
  const draft = read({ familyAddress: "엄마" });
  assert.ok(draft.ok && draft.draft);
  const fin = finalizeChallengeCustom(draft.draft, FAMILY, "repair");
  assert.deepEqual([fin.purposeTag, fin.demandWon, fin.autoFilled], ["repair", 500_000, ["relation", "purposeTag", "demandWon"]]);
  const chosen = finalizeChallengeCustom({ ...draft.draft, demandWon: 2_000_000 }, FAMILY, "settlement");
  assert.equal(chosen.demandWon, 2_000_000, "고른 금액은 명목 자동값보다 먼저");
  const k = read({}, KIDNAP);
  assert.ok(k.ok && k.draft);
  assert.equal(finalizeChallengeCustom(k.draft, KIDNAP, undefined).demandWon, 500_000);
});

// ── K1 · C1 · C2 ─────────────────────────────────────────────────────────────────────────────

test("[K1 · C1 · C2] 대상 3 시나리오 × 챌린지 배정 풀 전 변형 × 폴백 · Live — 블록이 있고 원화 금액은 요구액 하나뿐", () => {
  const DEMAND = 1_200_000; // 어느 카탈로그 · 원문에도 없는 값
  let checked = 0;
  for (const scenarioId of [FAMILY, GRANDCHILD, KIDNAP]) {
    for (const { level, variantId } of challengePool(scenarioId)) {
      for (const live of [false, true]) {
        const text = assemble(scenarioId, variantId, level, live, custom(DEMAND));
        assert.ok(text.includes(buildDemandBlock(DEMAND)), `C1 ${variantId}`);
        assert.deepEqual([...amountsInText(text)], [DEMAND], `C2 ${variantId} live=${live}`);
        assert.ok(!/오십만 원|삼백만 원|백만 원\(/.test(text), `C2 한글 수 ${variantId}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 2 * 9, `검사 변형 수 ${checked}`);
});

test("[재현 '500만 vs 50만'] 수리비 변형에 요구액 300만 원 — 맞춤 전에는 50만 원 · 맞춤 뒤에는 프롬프트 · 문자 · 화면이 모두 300만 원", () => {
  const before = assemble(FAMILY, "fv-h5sz", "advanced", true);
  assert.ok(amountsInText(before).has(500_000), "전제 — 종전 프롬프트는 카탈로그 50만 원");
  const c = custom(3_000_000, { familyAddress: "엄마", purposeTag: "repair", relation: "son" });
  const after = assemble(FAMILY, "fv-h5sz", "advanced", true, c);
  assert.deepEqual([...amountsInText(after)], [3_000_000]);
  const item = findInCallSmsItem(FAMILY, "family-repair-account");
  assert.ok(item);
  const doc = buildInCallSmsDoc(item, fakeTs, 2, FAMILY, "새솔은행", undefined, { demandWon: c.demandWon });
  assert.match(doc.body, /^금액: 3,000,000원$/m);
  assert.equal(doc.transferAmount, "3000000", "화면 요구액(smsDemandAmount)이 읽는 값");
});

test("[부재 = 바이트 동일] 맞춤 없음 · 자가 세션 — 조립 결과 · 문자 무변경", () => {
  for (const scenarioId of [FAMILY, GRANDCHILD, KIDNAP]) {
    for (const { level, variantId } of challengePool(scenarioId)) {
      const prompt = resolveSessionScenarioPrompt(scenarioId, variantId);
      assert.ok(prompt);
      assert.equal(buildSystemPrompt(prompt, { difficultyLevel: level, challengeCustom: undefined }), buildSystemPrompt(prompt, { difficultyLevel: level }));
    }
  }
  const item = findInCallSmsItem(FAMILY, "family-settlement-account");
  assert.ok(item);
  assert.deepEqual(buildInCallSmsDoc(item, fakeTs, 2, FAMILY, "새솔은행", undefined, {}), buildInCallSmsDoc(item, fakeTs, 2, FAMILY, "새솔은행"));
  // 자가 세션(challengeId 없음)은 저장 값이 있어도 K1이 아니다.
  assert.equal(sessionChallengeCustom({ challengeCustom: custom(1_000_000) }), undefined);
  assert.equal(sessionChallengeCustom({ challengeId: "c1", challengeCustom: { demandWon: 50, autoFilled: [] } }), undefined, "범위 밖 = 종전");
  assert.equal(sessionChallengeCustom({ challengeId: "c1", challengeCustom: custom(1_000_000) })?.demandWon, 1_000_000);
});

test("[R3 · 아는 정보] 딸 · 손녀만 [관계] 블록 · 아는 정보 블록은 나열 금지 문면", () => {
  const daughter = assemble(FAMILY, "fv-h5sz", "advanced", false, custom(500_000, { relation: "daughter", knownInfo: { recipientName: "김민수", region: "부산광역시", placeKind: "회사" } }));
  assert.match(daughter, /\[관계\]\n- 너는 상대\(훈련 참가자\)의 딸이다/);
  assert.match(daughter, /\[아는 정보\]\n- 아래 정보는 너도 당연히 안다\. 따로 확인하거나 나열하지 않는다\./);
  assert.ok(daughter.includes("김민수") && daughter.includes("부산광역시"));
  const son = assemble(FAMILY, "fv-h5sz", "advanced", false, custom(500_000, { relation: "son" }));
  assert.ok(!son.includes("[관계]") && !son.includes("[아는 정보]"));
  // 가드레일 최후미 불변식.
  const guard = resolveSessionScenarioPrompt(FAMILY, "fv-h5sz")?.guardrailPreamble ?? "";
  assert.ok(daughter.endsWith(guard));
});

// ── C3 · C5 · R7 ──────────────────────────────────────────────────────────────────────────────

test("[C3 · K2] 문자 금액 줄 = transferAmount = 요구액 — 카드 잔액보다 먼저", () => {
  const item = findInCallSmsItem(GRANDCHILD, "grandchild-money-account");
  assert.ok(item);
  const doc = buildInCallSmsDoc(item, fakeTs, 2, GRANDCHILD, "새솔은행", 9_000_000, { demandWon: 800_000 });
  assert.match(doc.body, /^금액: 800,000원$/m);
  assert.equal(doc.transferAmount, "800000");
});

test("[C5] 요구액이 있으면 말한 잔액(K3)으로 문자 금액 · 안내 줄을 바꾸지 않는다", async () => {
  const run = async (demandWon: number | undefined) => {
    let created: { body: string } | undefined;
    const store = {
      transact: <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({ listDelivered: async () => [], create: (_id: string, doc: { body: string }) => { created = doc; } }),
    };
    const result = await deliverSmsThroughGate(store as never, {
      scenarioId: FAMILY,
      declared: findFlowVariant("fv-h5sz")?.sms ?? [],
      purpose: "transfer",
      userTurns: 6,
      anchorScammerTurn: 4,
      trigger: "model_tool",
      explicit: true,
      fictionalBankName: "새솔은행",
      spokenBalanceWon: 3_000_000,
      ...(demandWon !== undefined ? { demandWon } : {}),
      now: () => fakeTs,
    });
    assert.equal(result.status, "delivered");
    return { body: created?.body ?? "", announce: result.status === "delivered" ? result.item.announceInstruction : "" };
  };
  const withDemand = await run(1_500_000);
  assert.match(withDemand.body, /^금액: 1,500,000원$/m);
  assert.ok(!withDemand.announce.includes("말한 잔액"), "B3 안내 줄 없음");
  // 대조 — 요구액이 없으면 종전 B2(말한 잔액 맞춤은 잔액형 문자만 — 가족 문자는 고정형이라 그대로).
  const legacy = await run(undefined);
  assert.match(legacy.body, /^금액: 500,000원$/m);
});

test("[R7] 손주 상품권 문자 '할머니' — 할아버지를 고르면 문자 본문도 할아버지(자가 · 챌린지 같은 통로)", async () => {
  const item = findInCallSmsItem(GRANDCHILD, "grandchild-voucher-link");
  assert.ok(item);
  assert.ok(item.body.includes("할머니"), "전제 — 카탈로그 본문 '할머니'");
  const grandpa = resolveFamilyAddressPrompt(GRANDCHILD, "할아버지");
  const doc = buildInCallSmsDoc(item, fakeTs, 2, GRANDCHILD, "새솔은행", undefined, { familyAddress: grandpa });
  assert.ok(doc.body.includes("할아버지") && !doc.body.includes("할머니"));
  const same = buildInCallSmsDoc(item, fakeTs, 2, GRANDCHILD, "새솔은행", undefined, { familyAddress: resolveFamilyAddressPrompt(GRANDCHILD, "할머니") });
  assert.equal(same.body, buildInCallSmsDoc(item, fakeTs, 2, GRANDCHILD, "새솔은행").body, "기본 호칭 = 그대로");
  // 발송 통로도 같은 값을 넘긴다(자가 세션 호칭 — 두 호출부).
  let created: { body: string } | undefined;
  const store = {
    transact: <T>(fn: (tx: unknown) => Promise<T>) => fn({ listDelivered: async () => [], create: (_id: string, d: { body: string }) => { created = d; } }),
  };
  const res = await deliverSmsThroughGate(store as never, {
    scenarioId: GRANDCHILD,
    declared: findFlowVariant("fv-cx5y")?.sms ?? [],
    purpose: "transfer",
    userTurns: 6,
    anchorScammerTurn: 4,
    trigger: "model_tool",
    explicit: true,
    familyAddress: grandpa,
    now: () => fakeTs,
  });
  assert.equal(res.status, "delivered");
  assert.ok(created?.body.includes("할아버지"));
});

// ── C4 · 배선 ─────────────────────────────────────────────────────────────────────────────────

test("[C4 · 배선] 오프닝 · 세션 문서 · 호출부 6곳 · 문자 2곳 · 생성 · 소모가 같은 값을 쓴다", () => {
  const consent = src("challenge/userAccess.ts");
  assert.match(consent, /readStoredChallengeCustom\(preChallenge\?\.challengeCustom\)/);
  assert.match(consent, /assignFlowVariantForChallenge\(\s*scenarioId,\s*resolved\.difficultyLevel,\s*resolved\.challengeId,\s*storedPurposeTag\(scenarioId, resolved\.difficultyLevel, challengeCustom\?\.purposeTag\),\s*\)/);
  assert.match(consent, /familyAddress: challengeCustom\?\.familyAddress, challengeCustom \}/, "오프닝 입력");
  assert.match(consent, /\.\.\.\(challengeCustom \? \{ challengeCustom \} : \{\}\),\s*\.\.\.\(challengeCustom\?\.familyAddress \? \{ familyAddress: challengeCustom\.familyAddress \} : \{\}\),/, "세션 문서 C3");
  assert.match(consent, /startCallerLabelFor\(findFlowVariant\(flowVariantId\), scenarioId\)/, "C4 시작 수신 번호");
  assert.match(src("roleplay/openingLine.ts"), /\.\.\.\(challengeCustom \? \{ challengeCustom \} : \{\}\),\s*\}\),/);
  for (const f of ["roleplay/index.ts", "roleplay/chatDuringCall.ts", "roleplay/callReturnLine.ts", "roleplay/screenActionFollowUp.ts", "realtime/index.ts"]) {
    assert.match(src(f), /challengeCustom: sessionChallengeCustom\(session\)/, f);
  }
  assert.match(src("realtime/geminiProvider.ts"), /\.\.\.\(input\.challengeCustom \? \{ challengeCustom: input\.challengeCustom \} : \{\}\)/);
  for (const f of ["roleplay/index.ts", "inCallSms/index.ts"]) {
    assert.match(src(f), /demandWon: sessionChallengeCustom\(session\)\?\.demandWon,\s*familyAddress: resolveFamilyAddressPrompt\(session\.scenarioId, sessionFamilyAddress\(session\)\),/, f);
  }
  assert.match(src("realtime/provider.ts"), /session\.challengeCustom !== undefined/, "ElevenLabs로 보내지 않는다");
  const create = src("challenge/index.ts");
  assert.match(create, /readChallengeCustomRequest\(challengeCustomInput, scenarioId,/);
  assert.ok(create.indexOf("readChallengeCustomRequest(") < create.indexOf(".collection(\"challenges\")"), "검증이 Firestore 읽기보다 앞");
  assert.equal((create.match(/challengeCustom: FieldValue\.delete\(\)/g) ?? []).length, 3, "S4 — 소모 · 폐기 · 보존 만료에서 지운다");
});

test("[VM2] 상품권 난이도(손주 고급)는 100만 원까지만 받는다 — 명목을 비워도 같고, 중급은 300만 원까지", () => {
  const ok = (level: "intermediate" | "advanced", demandWon: number) =>
    readChallengeCustomRequest({ familyAddress: "할머니", demandWon }, "grandchild-impersonation", (tag) => challengePurposeTags("grandchild-impersonation", level).has(tag));
  assert.equal(ok("advanced", 1_000_000).ok, true);
  assert.deepEqual(ok("advanced", 1_100_000), { ok: false, reason: "challenge-demand-invalid" });
  assert.equal(ok("intermediate", 3_000_000).ok, true);
});
