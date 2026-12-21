// DECISIONS #266(#264 D6 E5 · 사용자 원문 "권고안 A대로 (Recommended)") — 판정표 FN
// (docs/research/scenario-relevance-2026-11-27.md 12절). 택배 문자 → 경찰청 사칭 과태료 고지 문자.
//
// | # | 무엇을 보나 | 기대 |
// |---|---|---|
// | FN1 · FN7 | 첫 문자 · 제목 | "[경찰청] 교통법규 위반 과태료 15,000원" · 제목 "과태료 고지 스미싱(문자)" · 택배 · 배송 0 |
// | FN2 | 금액 | 첫 문자 15,000원 = 페르소나 두 벌 = 화면(W1 M1) — 2026-12-13 신종 수법 반영으로 40,000원에서 변경 |
// | FN8 | 리포트 교육점 | 화면 `correctAction`에 전자고지 경로 · 결제창 통화 단위 · 소액 과태료 카드 비밀번호 요구 의심 |
// | FN3 | 기관 이름 | 모의 표면 스캔 통과(경찰청 허용) · 목록 밖 기관(관세청)은 여전히 걸린다 |
// | FN4 | 호환 | 시나리오 id · landingId · 덱 루트 id 유지 |
// | FN5 · FN6 | 화면 · 통화 | 초 · 중급 = 고지서 조회 본인 확인 · 고급 = 고지서 확인 앱 · 교통민원 상담원 · 가상 호스트 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { messengerParcelSmishingSmsScenario as meta, MESSENGER_PARCEL_SMISHING_SMS_SCENARIO_ID as ID } from "../publicMeta";
import { messengerParcelSmishingSmsPrompt, PARCEL_ADVANCED_LEG_PERSONA } from "../messengerParcelSmishingSms.prompt";
import { FLOW_VARIANTS } from "../flowVariants";
import { findMockScreenItem } from "../mockScreens";
import { PUBLIC_AGENCY_GENERIC_NAMES, scanText } from "./harmlessnessPatterns";

// 2026-12-15 — 이 가드는 라이브 과태료 흐름이 대상이다. 같은 시나리오 id의 배정 대기(pendingRollout) 택배 재배송비 변형(fv-rdl8)은
// 택배 소재 · "택배 고객센터" 화자라 일부러 제외한다(배정을 켤 때 공개 메타 제목을 넓히는 결정과 함께 이 가드를 다시 본다).
const variants = FLOW_VARIANTS.filter((v) => v.scenarioId === ID && v.retired !== true && v.pendingRollout !== true);
const redelivery = findMockScreenItem(ID, "parcel-redelivery")!;
const install = findMockScreenItem(ID, "parcel-install")!;
const OLD = /택배|배송|재배송|운송장|송장/;

test("[FN1 · FN7] 첫 문자 · 제목 = 경찰청 과태료 고지 · 택배 소재 0", () => {
  assert.equal(ID, "messenger-parcel-smishing-sms");
  // 2026-12-21 사용자 결정 (가) — 카드 제목 · 유형 · 성향은 택배 재배송비 변형(fv-rdl8)까지 덮게 넓혔다. 과태료 판의 첫 문자 · 프롬프트에는 여전히 택배 소재 0.
  assert.equal(meta.title, "공공기관·택배 사칭 스미싱(문자)");
  const opening = meta.deepvoiceLines[0].text;
  assert.match(opening, /^\[경찰청\] 교통법규 위반 과태료 15,000원 고지서/);
  const scenarioText = JSON.stringify(meta.deepvoiceLines) + meta.callerLabel + messengerParcelSmishingSmsPrompt.personaPrompt + messengerParcelSmishingSmsPrompt.weakenedTactics.join("\n") + PARCEL_ADVANCED_LEG_PERSONA;
  assert.equal(OLD.test(scenarioText), false, `택배 소재 잔존: ${scenarioText.match(OLD)?.[0]}`);
});

test("[FN2] 금액 15,000원 — 첫 문자 = 페르소나 두 벌 = 화면 (2026-12-13 금감원 소비자경보 신종 수법 — 소액 과태료 · 40,000원에서 변경)", () => {
  for (const persona of [messengerParcelSmishingSmsPrompt.personaPrompt, PARCEL_ADVANCED_LEG_PERSONA]) {
    assert.ok(persona.includes("15,000원 그대로 쓰고 바꾸지 않는다"));
    assert.equal(persona.includes("40,000"), false);
  }
  assert.ok(redelivery.bodyLines!.some((l) => l.includes("15,000원")));
  assert.ok(install.bodyLines!.some((l) => l.includes("15,000원")));
  assert.match(meta.deepvoiceLines[0].text, /과태료 15,000원/);
});

// FN8(2026-12-13 금감원 소비자경보 — 외화 결제창 통화 단위 착시): 리포트 교육점은 기존 `correctAction` 구조(① ② ③ ④)를 재사용한다.
test("[FN8] 리포트 교육점 — 전자고지 경로(카카오톡 · PASS) · 결제창 통화 단위 · 소액에 카드 비밀번호 요구", () => {
  const text = redelivery.correctAction;
  assert.match(text, /카카오톡/);
  assert.match(text, /PASS/);
  assert.match(text, /문자 링크로 오지 않/);
  assert.match(text, /AED/);
  assert.match(text, /통화 단위/);
  assert.match(text, /카드 비밀번호/);
  assert.match(text, /의심/);
  assert.equal(/교통민원24/.test(text), false, "실존 사이트 이름 금지");
});

test("[FN3] 경찰청은 모의 표면 허용 · 목록 밖 기관은 여전히 걸린다", () => {
  assert.ok(PUBLIC_AGENCY_GENERIC_NAMES.includes("경찰청"));
  for (const item of [redelivery, install]) {
    assert.deepEqual(scanText(`${item.issuerLabel} ${item.headline}`, "mockSurface"), [], item.landingId);
  }
  assert.notDeepEqual(scanText("관세청 안내", "mockSurface"), [], "역검증 — 허용 목록 밖");
});

test("[FN4] 호환 — landingId · 덱 루트 id 유지", () => {
  assert.equal(redelivery.landingId, "parcel-redelivery");
  assert.equal(install.landingId, "parcel-install");
  const routes = new Set(variants.map((v) => v.routeKey));
  assert.ok(routes.has("redelivery-link") && routes.has("delivery-app"), [...routes].join(","));
});

test("[FN5 · FN6] 화면 · 통화 — 고지서 조회 본인 확인 · 고지서 확인 앱 · 교통민원 상담원 · 가상 호스트", () => {
  assert.equal(redelivery.headline, "교통법규 위반 과태료 고지서가 발송되었습니다");
  assert.deepEqual(redelivery.fields, ["성명", "생년월일", "차량 번호"]);
  assert.match(redelivery.mockHost!, /\.invalid$/);
  assert.match(install.headline!, /고지서 확인 앱/);
  assert.match(install.mockHost!, /\.invalid$/);
  const legLabels = variants.flatMap((v) => v.legs.map((l) => l.callerLabel));
  assert.ok(legLabels.length > 0 && legLabels.every((l) => l === "경찰청 교통민원 안내"), legLabels.join(","));
  assert.ok(PARCEL_ADVANCED_LEG_PERSONA.includes("교통민원 상담원이 직접 전화드릴게요"));
});
