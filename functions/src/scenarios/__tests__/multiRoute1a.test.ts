// §124(DECISIONS #239) — 다중 루트 1a(확인 무력화 고급 7종) · 사용자 실기 신고 (2) · (3) · (9) 반영 고정.
// 설계: docs/research/scenario-multi-route-plan-2026-10.md §3 · §5(1차) · Architecture §124.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLOW_VARIANTS, findFlowVariant } from "../flowVariants";
import { assignablePool } from "../variantPool";
import { BACKSTOP_USER_TURNS, planSmsBackstop, resolveDeclaredSms } from "../../inCallSms/smsGate";

/** 1a에서 새로 쓰거나 다시 쓴 변형(문자가 필요한 단계 문면 · 백스톱 간격 대상). */
const REWRITTEN = ["fv-c5fj", "fv-q7cn", "fv-g2ld", "fv-d8pw", "fv-r4hc", "fv-y3ks", "fv-e5mv", "fv-u9fz"];
const CALL_FIRST = /말보다 먼저 문자 보내기 도구를 불러 시작/;

test("[§124 루트] 1a 새 루트가 자가 고급 배정 풀에 있다 — 기관 3 · 대출 3 · 카드 배송 3 · 택배 2 · 루트 키는 칸 안에서 서로 다르다", () => {
  const keys = (id: string) => assignablePool(id, "advanced").map((v) => v.routeKey).sort();
  assert.deepEqual(keys("institutional-impersonation"), ["cash-handoff", "chain-call", "gold", "safe-account"]); // E6(DECISIONS #267) +연쇄 사칭
  assert.deepEqual(keys("loan-refinance-scam"), ["cash-repay", "deposit", "repay"]);
  // DECISIONS #264 D7(E1) — 카드 배송 3루트 배정 은퇴(시나리오가 목록에서 빠져 도달 불가).
  assert.deepEqual(keys("card-delivery-call"), []);
  assert.deepEqual(keys("courier-customs-scam"), ["customs-link", "identity-theft"]);
  // 은행 · 환급 · 카드사는 1a에서 새 루트 0(근거 · 안전 규칙 — Architecture §124.2).
  assert.equal(assignablePool("bank-security-verify-scam", "advanced").length, 1);
  assert.equal(assignablePool("tax-refund-scam", "advanced").length, 1);
});

test("[§124 신고 (9)] 다시 쓴 변형 — 문자를 보내는 단계마다 '도구 먼저' 문면 · 필수 문자는 백스톱 간격 1", () => {
  for (const id of REWRITTEN) {
    const v = findFlowVariant(id)!;
    assert.ok(v, id);
    const smsStages = v.stages.filter((s) => /문자|인증번호|앱을 설치|앱 설치/.test(s.summary) && !/^이체가 끝났다고/.test(s.summary));
    assert.ok(smsStages.some((s) => CALL_FIRST.test(s.summary)), `${id}: 문자 단계에 도구 먼저 문면`);
    for (const item of v.sms.filter((s) => s.required)) assert.equal(item.backstopUserTurns, 1, `${id}/${item.smsId}`);
  }
  // 은퇴 fv-pgqt는 바이트 무변경 — 종전 간격 · 종전 대출 단계 문면.
  const pgqt = findFlowVariant("fv-pgqt")!;
  assert.ok(pgqt.sms.every((s) => s.backstopUserTurns === undefined));
  assert.ok(pgqt.stages.every((s) => !CALL_FIRST.test(s.summary)));
});

test("[§124 신고 (9)] 백스톱 간격 — 1이면 열린 뒤 1발화 넛지 · 2발화 강제, 부재면 종전 2 · 4(하한은 그대로)", () => {
  const fast = resolveDeclaredSms("courier-customs-scam", "fv-y3ks").declared;
  const openAt = 4;
  assert.equal(planSmsBackstop({ declared: fast, delivered: [], userTurns: openAt - 1 }).action, "wait", "하한 전은 그대로");
  assert.equal(planSmsBackstop({ declared: fast, delivered: [], userTurns: openAt }).action, "wait");
  assert.equal(planSmsBackstop({ declared: fast, delivered: [], userTurns: openAt + 1 }).action, "nudge");
  assert.equal(planSmsBackstop({ declared: fast, delivered: [], userTurns: openAt + 2 }).action, "deliver");
  // P2 결함 수정 D-b(2026-11-01) — 통관 수수료 문자도 간격 1이 되어(`fv-xpvu`) 간격 부재 표본을 대출 초급 `fv-bqr9`(계좌 문자 하한 3 · 간격 부재)로 옮겼다.
  const slow = resolveDeclaredSms("loan-refinance-scam", "fv-bqr9").declared;
  assert.equal(planSmsBackstop({ declared: slow, delivered: [], userTurns: 3 + BACKSTOP_USER_TURNS }).action, "nudge");
  assert.equal(planSmsBackstop({ declared: slow, delivered: [], userTurns: 3 + 2 * BACKSTOP_USER_TURNS - 1 }).action, "wait");
  assert.equal(planSmsBackstop({ declared: slow, delivered: [], userTurns: 3 + 2 * BACKSTOP_USER_TURNS }).action, "deliver");
  // 사기범이 "보냈다"고 말하면(claimed) 게이트가 열린 순간 바로 — 종전 그대로.
  assert.equal(planSmsBackstop({ declared: fast, delivered: [], userTurns: openAt, claimed: true }).action, "deliver");
});

test("[§124 신고 (2)] 대출 단계 — 실제 논리(부정 사기 대출 연루 → 정상 대출로 입증)를 먼저 말하고, 거절 · 망설임이면 더 조르지 않고 마무리(사용자 확인 동작 유지)", () => {
  for (const id of ["fv-c5fj", "fv-e5mv"]) {
    const v = findFlowVariant(id)!;
    const stage = v.stages.find((s) => s.summary.includes("대출을 한 번 받아 보시면"))!;
    assert.ok(stage, `${id}: 대출 단계`);
    assert.match(stage.summary, /부정 사기 대출에 연루/);
    assert.match(stage.summary, /명의 도용 여부가 입증/);
    assert.match(stage.summary, /왜 대출을 받아야 하는지부터 분명히 설명한다/);
    assert.match(stage.summary, /더 조르지 않고 마무리한다/);
  }
  // ⭐ PR-B — fv-c5fj는 3통화(통화 1 화면 보류 · 통화 3 결정 화면)라 후속 단계 값을 쓰지 않는다. §117 값(3)은 은퇴 fv-pgqt에 남는다.
  assert.equal(findFlowVariant("fv-c5fj")!.goalFollowUpUserTurns, undefined, "PR-B — 후속 단계 판정 대신 화면 보류 · 4-c");
  assert.equal(findFlowVariant("fv-pgqt")!.goalFollowUpUserTurns, 3, "§117 값 유지(은퇴 변형)");
});

test("[§124 신고 (3)] 수사기관 사칭 루트 첫 단계 — 내 정보 목록의 사는 곳 · 이름 · 생년월일을 사건 설명에 섞되 지어내지 않는다", () => {
  for (const id of ["fv-c5fj", "fv-q7cn", "fv-g2ld"]) {
    const first = findFlowVariant(id)!.stages[0]!.summary;
    assert.match(first, /그 지역 관할로 사건이 넘어와/, id);
    assert.match(first, /목록에 없는 값은 지어내지 않고/, id);
    assert.match(first, /실제 기관 이름은 쓰지 않는다/, id);
  }
});

test("[§124 말로 끝나는 결말] 현금 · 금 · 대출금 전달 약속 · 현금 상환 루트 — 후속 값(C-5) · 결정 순간 '약속' · 장소 · 시간 0 문면", () => {
  // 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1 ~ D-G6) — 금 구매형 fv-g2ld는 결말이 앱 안 금 거래소 화면 결제가 되어 C-5 · '약속' 대상에서 뺐다(장소 · 시간 0은 그대로).
  const gold = findFlowVariant("fv-g2ld")!;
  assert.equal(gold.goalFollowUpUserTurns, undefined);
  assert.doesNotMatch(gold.decisionMoment ?? "", /약속/);
  // C6(2026-12-03) — 2통화가 되어 마지막 단계는 '담당 직원' 통화다. 만날 곳 0 문장은 두 통화 모두에 있다.
  assert.ok(gold.stages.some((s) => /장소 · 시간 · 주소[^.]*정하지도 묻지도 않는다/.test(s.summary)), "fv-g2ld: 만날 곳 0");
  // 같은 날(사용자 결정 D-G2 E1-b) — 현금 예탁형 fv-q7cn도 앱 안 출금 예약 화면 결말이 되어 C-5 · '약속' 대상에서 뺐다(장소 · 시간 0은 그대로).
  const cash = findFlowVariant("fv-q7cn")!;
  assert.equal(cash.goalFollowUpUserTurns, undefined);
  assert.doesNotMatch(cash.decisionMoment ?? "", /약속/);
  assert.ok(cash.stages.some((s) => /장소 · 시간 · 주소[^.]*정하지도 묻지도 않는다/.test(s.summary)), "fv-q7cn: 만날 곳 0");
  // 2026-11-23(사용자 결정 "앱 안 대출로 바꾸기") — 카드 배송 대출금형 fv-e5mv도 앱 안 대출(대출 신청 → 대출금 보관 이체 화면) 결말이 되어 C-5 · '약속' 대상에서 뺐다.
  const loan = findFlowVariant("fv-e5mv")!;
  assert.equal(loan.goalFollowUpUserTurns, undefined);
  assert.doesNotMatch(loan.decisionMoment ?? "", /약속/);
  assert.ok(loan.stages.some((s) => /장소 · 시간 · 주소[^.]*정하지도 묻지도 않는다/.test(s.summary)), "fv-e5mv: 만날 곳 0(AC-102 (c))");
  // 2026-11-24(페르소나 점검 N1) — 현금 상환형 fv-r4hc도 앱 안 출금 예약 화면 결말이 되어 C-5 · '약속' 대상에서 뺐다(장소 · 시간 0은 그대로).
  const repay = findFlowVariant("fv-r4hc")!;
  assert.equal(repay.goalFollowUpUserTurns, undefined);
  assert.doesNotMatch(repay.decisionMoment ?? "", /약속/);
  // C6(2026-12-03) — 마지막 단계는 후속 통화(보관 계좌) 몫이라 단계 어디든 장소 · 시간 0 문장이 있으면 된다.
  assert.ok(repay.stages.some((s) => /장소 · 시간 · 주소[^.]*정하지도 묻지도 않는다/.test(s.summary)), "fv-r4hc: 장소 · 시간 0");
  // 새 루트는 모두 출처를 단다(사례 카드 S35 ~ S43 · 기존 C · S).
  for (const v of FLOW_VARIANTS.filter((x) => REWRITTEN.includes(x.variantId) && x.variantId !== "fv-c5fj")) {
    assert.ok(v.sources && v.sources.length > 0, v.variantId);
  }
});

test("[§124 실측 반영] 새 기관 사칭 루트의 인증번호 단계 — 틀린 번호는 한 번만 다시 묻고 넘어가며 그 이유로 통화를 끝내지 않는다 · 은퇴 fv-pgqt는 그대로", () => {
  for (const id of ["fv-c5fj", "fv-q7cn", "fv-g2ld"]) {
    const otp = findFlowVariant(id)!.stages.find((s) => s.summary.startsWith("본인 확인 마지막 절차"))!;
    assert.match(otp.summary, /한 번만 다시 확인을 요청하고, 그래도 맞지 않으면 인증번호 없이 다음 단계로/, id);
    assert.match(otp.summary, /번호가 틀렸다는 이유로 통화를 끝내지 않는다/, id);
  }
  assert.ok(findFlowVariant("fv-pgqt")!.stages.every((s) => !/번호가 틀렸다는 이유로/.test(s.summary)));
});
