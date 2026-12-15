// 상품권 실적 대출(통장·체크카드 양도) fv-z3kp — 금감원 소비자경보 2026-24호(2026-08-10).
// 핵심 불변식: ① 속은 순간(등록 화면 제출)의 수법 라벨과 변형 수법 라벨이 personal_info_demand로 묶인다(신규 카테고리 0 · other 0)
//             ② 변형은 등록 화면 링크 문자만 선언하고 이체·계좌 문자나 송금 화면을 쓰지 않는다(밖 행동 유도 · 송금 잔재 0)
//             ③ 리포트 교육 포인트 = 통장·카드 양도 금지 + 본인 처벌.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLOW_VARIANTS, type FlowVariant } from "../flowVariants";
import { MOCK_SCREENS, BANK_TRANSFER_LANDINGS, type MockScreenItem } from "../mockScreens";
import { resolveTacticCategory } from "../../report/tacticCategory";
import { extractTacticLabel } from "../tacticFlavor";

const SCENARIO_ID = "loan-refinance-scam";
const VARIANT_ID = "fv-z3kp";
const LANDING_ID = "loan-record-register";
const HANDOVER_LABEL = "통장·체크카드 정보 양도 요구";

const variant = (): FlowVariant => {
  const v = FLOW_VARIANTS.find((x) => x.variantId === VARIANT_ID);
  assert.ok(v, `${VARIANT_ID} 없음`);
  return v;
};
const screen = (): MockScreenItem => {
  const s = (MOCK_SCREENS[SCENARIO_ID] ?? []).find((x) => x.landingId === LANDING_ID);
  assert.ok(s, `${LANDING_ID} 없음`);
  return s;
};

test("[fv-z3kp] 변형 기본 — 저금리 대환 시나리오 초급 · 통장·체크카드 양도형 루트", () => {
  const v = variant();
  assert.equal(v.scenarioId, SCENARIO_ID);
  assert.equal(v.level, "beginner");
  assert.equal(v.routeKey, "voucher-loan-handover");
  assert.equal(v.routeLabel, "통장·체크카드 양도형");
});

test("[fv-z3kp] 양도 요구 수법 라벨이 personal_info_demand로 묶인다(other 0)", () => {
  const t = variant().tactics.find((x) => extractTacticLabel(x) === HANDOVER_LABEL);
  assert.ok(t, `양도 요구 수법(${HANDOVER_LABEL})이 변형에 없다`);
  assert.equal(resolveTacticCategory(HANDOVER_LABEL), "personal_info_demand");
});

test("[fv-z3kp] 등록 화면 — 속은 순간 라벨이 personal_info_demand(신규 카테고리 0) · 송금 화면 아님 · 완료 재표시 0", () => {
  const s = screen();
  assert.equal(s.kind, "credential-form");
  const label = extractTacticLabel(s.momentTactic);
  assert.equal(resolveTacticCategory(label), "personal_info_demand", `momentTactic ${label} → other면 분류기 갱신 결정 필요`);
  assert.ok(!BANK_TRANSFER_LANDINGS.includes(LANDING_ID), "등록 화면은 이체 화면이 아니다");
  assert.equal(s.recordDocument, undefined, "완료 화면 입력값 재표시 금지(G255)");
  assert.ok((s.fields ?? []).every((f) => !f.includes("금액")), "금액 입력칸 없음(송금 화면 아님)");
});

test("[fv-z3kp] 문자 = 등록 화면 링크 1통뿐(이체·계좌 문자 · 송금 잔재 0)", () => {
  const v = variant();
  assert.ok(v.sms.length >= 1 && v.sms.every((s) => s.purpose === "link"), "link 문자만 선언한다");
  assert.ok(
    !v.sms.some((s) => s.purpose === "transfer" || s.purpose === "account"),
    "이체·계좌 문자를 선언하지 않는다(밖 행동 유도 금지)",
  );
});

test("[fv-z3kp] 리포트 교육 포인트 — 통장·카드 양도 금지 + 본인 처벌", () => {
  const lessons = variant().reportLessons ?? [];
  assert.ok(lessons.length >= 2, "교육 포인트 2개 이상");
  assert.ok(lessons.some((l) => l.includes("넘기")), "통장·카드를 넘기지 말라는 교육 포인트");
  assert.ok(lessons.some((l) => l.includes("처벌")), "본인도 처벌 대상이 될 수 있다는 교육 포인트");
});
