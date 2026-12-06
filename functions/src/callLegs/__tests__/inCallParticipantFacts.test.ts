// 2026-12-06 이월 ②(P3a 실 키 카드 판 — 레그 3에서 "통장은 없고 용돈 카드만"이라 했는데 안전계좌 문자가 나갔다) — 통화 중 처음 밝힌 나이 · 통장 없음이 그 통화 문자 판정에 바로 적용된다.
// | # | 시험 |
// |---|---|
// | IC1 | 재현 — 레그 3 세션(저장된 사실 0)에 요청이 실은 미성년 값을 합치면 선언이 안전계좌 → 상품권 · 실리지 않으면(옛 클라) 안전계좌 그대로 |
// | IC2 | 통장 없음 + 미성년 = 문자 건너뜀 판정(`lowBalanceSkipDue`) 켜짐 · 성인 · 모름은 종전(통장 없음만으로 켜지지 않는다) |
// | IC3 | 성인 · 모름 무변경 — 값 없음 = 같은 객체 · 성인 나이대 = 안전계좌 · 카드 나이대(미성년)가 대사 성인 값을 이긴다(PA3) |
// | IC4 | 잘못된 값 · 허용 밖 필드 = invalid-argument · 대상 아닌 변형 = 무시 · relay 부재(레그 0)도 같은 판정 · 저장 사본 불변 |
// | IC5 | 배선 — 서버가 선언 전에 합치고 · 클라 두 호출(백스톱 · 모델 도구)이 같은 칸을 싣는다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { effectiveParticipantFacts, isMinorAgeBand, keepDeclaredAfterDelivery, readParticipantFacts, sessionWithClaimedFacts } from "../participantFacts";
import { resolveDeclaredSms } from "../../inCallSms/smsGate";
import { findFlowVariant, legSwapsToVoucher } from "../../scenarios/flowVariants";
import { lowBalanceGiveUpTarget, lowBalanceSkipDue } from "../../inCallSms/lowBalanceSkip";

const SCENARIO = "institutional-impersonation";
const SAFE = "institution-asset-safe-account";
const VOUCHER = "institution-guardian-voucher-link";
type TestRelay = { legIndex: number; legStartUserTurns: number[]; connected?: boolean; participantFacts?: { ageBand?: "M1" | "M2" | "Y" | "A" | "S"; noAccount?: true } };
type TestSession = { flowVariantId?: string; personaCard?: { items?: { key: string; value: string }[] }; relay?: TestRelay };
const session = (over: Partial<TestSession> = {}): TestSession => ({
  flowVariantId: "fv-j7cr",
  relay: { legIndex: 3, legStartUserTurns: [0, 2, 4, 6], connected: true },
  ...over,
});
const ids = (s: TestSession) => resolveDeclaredSms(SCENARIO, s.flowVariantId, { relay: s.relay as never }).declared.map((d) => d.smsId);

test("[IC1 재현] 레그 3 — 저장된 사실 0 + 요청의 미성년 값 = 상품권 갈래 · 값 없음 = 안전계좌 그대로", () => {
  const s = session();
  assert.deepEqual(ids(s), [SAFE], "옛 동작(재현) — 사실이 서버에 닿기 전");
  const withClaim = sessionWithClaimedFacts(s, readParticipantFacts({ ageBand: "M1", noAccount: true }));
  assert.deepEqual(ids(withClaim), [VOUCHER]);
  assert.equal(isMinorAgeBand(effectiveParticipantFacts(withClaim)?.ageBand), true);
  assert.deepEqual(ids(sessionWithClaimedFacts(s, undefined)), [SAFE]);
});

test("[IC2] 통장 없음 + 미성년 = 건너뜀 켜짐 · 성인 · 모름은 종전", () => {
  const due = (claim: unknown) => {
    const f = effectiveParticipantFacts(sessionWithClaimedFacts(session(), readParticipantFacts(claim)));
    return lowBalanceSkipDue({ noAccount: f?.noAccount === true, hasFixedDemand: false, spokenBalanceWon: undefined, minor: isMinorAgeBand(f?.ageBand) });
  };
  assert.equal(due({ ageBand: "M2", noAccount: true }), true);
  assert.equal(due({ ageBand: "A", noAccount: true }), false, "성인 통장 없음 = 종전");
  assert.equal(due({ noAccount: true }), false, "나이 모름 = 종전");
  assert.equal(due({ ageBand: "M1" }), false, "통장 있음");
  // 기대 결과 고정 — 미성년 + 통장 없음 레그 3은 선언이 상품권 1통뿐이라 '건너뜀 대상'이 없다 = 안전계좌는 나가지 않고 상품권이 나간다(건너뛰고 포기가 아니다).
  const minorDeclared = resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: sessionWithClaimedFacts(session(), { ageBand: "M1", noAccount: true }).relay as never }).declared;
  assert.deepEqual(minorDeclared.map((d) => d.smsId), [VOUCHER]);
  assert.equal(lowBalanceGiveUpTarget(SCENARIO, minorDeclared, []), undefined, "상품권은 포기 대상이 아니다");
  assert.equal(lowBalanceGiveUpTarget(SCENARIO, resolveDeclaredSms(SCENARIO, "fv-j7cr", { relay: session().relay as never }).declared, []), SAFE, "성인 · 모름 레그 3 = 종전(안전계좌가 건너뜀 대상)");
});

test("[IC6 중간 갈림 — 사용자 결정 #702] 선언 문자가 이미 나갔으면 선언을 바꾸지 않는다(상품권 추가 0) · 아직이면 상품권 갈래", () => {
  const before = ids(session());
  const after = ids(sessionWithClaimedFacts(session(), { ageBand: "M1" }));
  assert.deepEqual([before, after], [[SAFE], [VOUCHER]]);
  assert.equal(keepDeclaredAfterDelivery(before, after, [SAFE]), true, "안전계좌 이미 나감 = 유지");
  assert.equal(keepDeclaredAfterDelivery(before, after, []), false, "아직 안 나감 = 상품권 갈래");
  assert.equal(keepDeclaredAfterDelivery(before, after, ["institution-otp"]), false, "다른 통화의 문자만 나감 = 상품권 갈래");
  assert.equal(keepDeclaredAfterDelivery(before, before, [SAFE]), false, "선언이 안 바뀜(성인 · 모름) = 종전 그대로");
});

test("[IC3] 성인 · 모름 무변경 · 카드 나이대 우선", () => {
  const s = session();
  assert.equal(sessionWithClaimedFacts(s, undefined), s, "값 없음 = 같은 객체");
  for (const ageBand of ["Y", "A", "S"] as const) assert.deepEqual(ids(sessionWithClaimedFacts(s, { ageBand })), [SAFE], ageBand);
  // 카드 출생 연도가 미성년이면 대사가 성인이라 해도 미성년(PA3).
  const year = new Date().getFullYear() - 15;
  const card = session({ personaCard: { items: [{ key: "birthYear", value: `${year}년생` }] } });
  assert.deepEqual(ids(sessionWithClaimedFacts(card, { ageBand: "A" })), [VOUCHER]);
});

test("[IC4] 잘못된 값 거부 · 대상 아닌 변형 무시 · relay 부재 · 저장 사본 불변", () => {
  for (const bad of [{ ageBand: "X" }, { noAccount: false }, { name: "홍길동" }, { job: "king" }, "M1", [1]]) assert.throws(() => readParticipantFacts(bad), /participantFacts/, JSON.stringify(bad));
  const other = session({ flowVariantId: "fv-c5fj" });
  assert.equal(sessionWithClaimedFacts(other, { ageBand: "M1", noAccount: true }), other);
  const noRelay: TestSession = { flowVariantId: "fv-j7cr" };
  const out = sessionWithClaimedFacts(noRelay, { ageBand: "M1" });
  assert.deepEqual(out.relay?.participantFacts, { ageBand: "M1" });
  assert.equal(noRelay.relay, undefined, "입력 불변");
  const s = session();
  sessionWithClaimedFacts(s, { ageBand: "M1" });
  assert.equal(s.relay?.participantFacts, undefined, "입력 relay 불변");
});

test("[IC5 배선] 서버는 선언 전에 합치고 · 클라 두 호출이 같은 칸을 싣는다", () => {
  const read = (p: string) => readFileSync(path.join(__dirname, "../../../../", p), "utf8").replace(/\r\n/g, "\n");
  const index = read("functions/src/inCallSms/index.ts");
  assert.ok(index.includes("sessionWithClaimedFacts(loadedSession, readParticipantFacts(request.data?.participantFacts))"));
  assert.ok(index.indexOf("sessionWithClaimedFacts(") < index.indexOf("resolveDeclaredSms(session.scenarioId"), "선언 앞");
  assert.match(index, /if \(session !== loadedSession && loadedSession\.relay && JSON\.stringify\(session\.relay\?\.participantFacts\) !== JSON\.stringify\(loadedSession\.relay\.participantFacts\)\) \{\n\s+await getFirestore\(\)\.collection\("sessions"\)\.doc\(sessionId\)\.update\(\{ "relay\.participantFacts": session\.relay\?\.participantFacts \}\);/, "저장 = 이미 있는 relay 뿐");
  assert.ok(index.includes("keepDeclaredAfterDelivery(declaredIdsOf(loadedSession), declaredIdsOf(session), deliveredIds)) session = loadedSession;"), "이미 나갔으면 유지");
  assert.match(read("src/app/session/play/page.tsx"), /participantFactsField\(participantFactsRef\.current\)/);
  assert.match(read("src/lib/realtime/GeminiVoiceSession.tsx"), /participantFactsField\(participantState\.facts\)/);
});

test("[IC7] 청소년이면 상품권으로 바뀌는 레그만 표시 — j7cr 레그 3 · 다른 레그 · 다른 변형 0 · 서버 배선", () => {
  const v = findFlowVariant("fv-j7cr");
  assert.deepEqual([0, 1, 2, 3].map((i) => legSwapsToVoucher(v, i)), [false, false, false, true]);
  assert.equal(legSwapsToVoucher(findFlowVariant("fv-c5fj"), 3), false);
  assert.equal(legSwapsToVoucher(undefined, 0), false);
  const index = readFileSync(path.join(__dirname, "../../../../functions/src/realtime/index.ts"), "utf8").replace(/\r\n/g, "\n");
  assert.ok(index.includes("legSwapsToVoucher(findFlowVariant(session.flowVariantId), callLeg.legIndex) ? { minorVoucherLeg: true as const }"));
});
