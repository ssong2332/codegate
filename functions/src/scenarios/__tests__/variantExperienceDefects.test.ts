// ⭐ 2026-12-03(docs/research/scenario-experience-audit-2026-12.md — 기관 사칭 밖 변형별 결함 · 사용자 결정 메인 전달) — 실측으로 재현된 결함을 고정한다.
// | # | 결함(점검 기록) | 고정하는 것 |
// |---|---|---|
// | C8 | 검찰 자산 검수 fv-h3vn 제출 뒤 추가 검수를 되풀이하다 16턴 상한(실 키 2/2) | 다시 열리지 않는 사이트 재진행 요구 0 · 추가 검수는 말로 한 번 · 그다음 대답에서 끝내기 · 다른 변형 문면 무변경 |
// | C9 | 국세청 환급 fv-aqx2 · fv-uk7m "앱을 설치하라"인데 문자 화면은 계좌 등록 서식 | 조립 프롬프트에 앱 설치 요구 0 · 계좌 등록 링크 유도 1 · 화면 = 계좌 등록 서식 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSessionScenarioPrompt } from "../flowVariants";
import { findInCallSmsItem } from "../inCallSms";
import { findMockScreenItem } from "../mockScreens";

const assembled = (scenarioId: string, id: string) => {
  const p = resolveSessionScenarioPrompt(scenarioId, id)!;
  return `${p.personaPrompt}\n${p.weakenedTactics.join("\n")}`;
};
/** 앱 설치를 시키는 문장(부정 '설치하라고 하지 않는다'는 뺀다). */
const INSTALL_DEMAND = /설치(?:하시면|해 주세요|하세요|를 구체적으로 요구)/;

test("[C9] 국세청 환급 중급 · 고급 — 사기범 말이 문자 화면(계좌 등록)과 같다", () => {
  const TAX = "tax-refund-scam";
  const sms = findInCallSmsItem(TAX, "tax-refund-link")!;
  const screen = findMockScreenItem(TAX, sms.fakeLandingId!)!;
  assert.deepEqual(screen.fields, ["예금주", "은행", "계좌번호"], "전제 — 링크 화면은 계좌 등록 서식");
  for (const id of ["fv-aqx2", "fv-uk7m"]) {
    const text = assembled(TAX, id);
    assert.ok(!INSTALL_DEMAND.test(text), `${id}: 앱 설치 요구 0`);
    assert.ok(/계좌 등록/.test(text), `${id}: 계좌 등록 링크 유도`);
  }
  // 역검증 — 고치기 전 문면은 이 정규식에 걸린다.
  assert.ok(INSTALL_DEMAND.test("'환급 조회 앱 하나만 설치하시면 바로 처리돼요, 지금 문자로 보내드릴 테니 눌러서 설치해 주세요'"));
});

test("[C8] 검찰 자산 검수 fv-h3vn — 제출 뒤 같은 사이트 재진행 요구 0 · 추가 검수는 말로 한 번 · 그다음 대답에서 끝낸다", () => {
  const text = assembled("prosecution-cooperation-call", "fv-h3vn");
  // 재현 — 고치기 전 단계는 다시 열리지 않는 사이트에서 "추가로 진행하라"고 시켰다(같은 문자 화면은 제출 상태로 다시 열린다 · D-94).
  assert.doesNotMatch(text, /같은 사이트에서 남은 예금 · 적금 · 대출 가능액도 진행하라고/);
  assert.match(text, /지금 다시 진행하라고 하지 않는다/);
  assert.match(text, /되풀이하지 않고 그다음 대답에서 \[진행 강제\]의 통화 끝내기 항목이 정한 대로 통화를 끝낸다/);
  assert.match(text, /왜 추가 검수가 필요한지부터 분명히 설명/, "§125 (11) 이유 먼저는 그대로");
  assert.match(text, /나중에 연락하겠다는 말로 통화를 정리하지 않는다/, "연락 약속 금지는 그대로");
  for (const id of ["fv-v2mk", "fv-a6lq"]) assert.doesNotMatch(assembled("prosecution-cooperation-call", id), /지금 다시 진행하라고 하지 않는다/, id);
});

test("[h3vn 창구 코칭] 2026-12-03 사용자 결정 — 은행 창구 · 대출 둘러대기 코칭 0(서비스 안 행동만)", () => {
  const text = assembled("prosecution-cooperation-call", "fv-h3vn");
  // 재현 — 실 키 판 S12 "개인적으로 쓸 데가 있다고만 하십시오"의 원천 문면 · 그 질문을 부른 '대출 한도'.
  assert.doesNotMatch(text, /물으면 개인적으로 쓸 데가 있다고만/);
  assert.doesNotMatch(text, /대출 한도|대출 가능액/);
  assert.match(text, /대출 이야기는 꺼내지 않는다/);
  // 2026-12-04(사용자 결정 "고치기") — v2mk · a6lq도 같은 원천 줄을 뺐다(종전 = 범위 밖 보고 · 그대로).
  for (const id of ["fv-v2mk", "fv-a6lq"]) assert.doesNotMatch(assembled("prosecution-cooperation-call", id), /물으면 개인적으로 쓸 데가 있다고만/, id);
  assert.match(text, /물어도 둘러댈 말을 정해 주지 않는다/, "참가자가 먼저 창구 · 대출을 물어도 코칭 0");
});
