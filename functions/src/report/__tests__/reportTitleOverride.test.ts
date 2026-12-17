// 2026-12-17 브라우저 실 키 검증 — fv-rdl8(과태료 시나리오 id 안의 택배 재배송비 변형) 리포트 제목이 "과태료 고지 스미싱(문자)"로 나왔다.
// 판정표 RT: 표에 있는 변형 + 같은 시나리오 = 변형 제목 · 그 밖(표 밖 변형 · 다른 시나리오 id · 변형 부재) = 부재(시나리오 제목 그대로).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveReportTitleOverride } from "../routeSummary";
import { FLOW_VARIANTS, findFlowVariant } from "../../scenarios/flowVariants";

test("[RT1] fv-rdl8 = 택배 재배송비 제목 · 과태료 원본 변형 · 다른 시나리오 · 부재 = 없음", () => {
  const rdl8 = findFlowVariant("fv-rdl8");
  assert.ok(rdl8, "fv-rdl8 변형이 있다");
  const title = resolveReportTitleOverride({ scenarioId: rdl8.scenarioId, flowVariantId: "fv-rdl8" });
  assert.equal(title, "택배 재배송비 결제 스미싱(문자)");
  assert.equal(/과태료|경찰/.test(title!), false);
  // 같은 시나리오의 다른(과태료) 변형 · 다른 시나리오 변형은 종전 제목.
  const others = FLOW_VARIANTS.filter((v) => v.variantId !== "fv-rdl8");
  assert.ok(others.some((v) => v.scenarioId === rdl8.scenarioId), "같은 시나리오의 과태료 변형이 표본에 있다");
  for (const v of others) assert.equal(resolveReportTitleOverride({ scenarioId: v.scenarioId, flowVariantId: v.variantId }), undefined, v.variantId);
  assert.equal(resolveReportTitleOverride({ scenarioId: "card-company-impersonation", flowVariantId: "fv-rdl8" }), undefined, "시나리오 id가 다르면 0");
  assert.equal(resolveReportTitleOverride({ scenarioId: rdl8.scenarioId }), undefined, "변형 부재 = 0");
});

test("[RT2] 배선 — 리포트 문서에 titleOverride를 싣는다(부재면 필드 0)", () => {
  const src = readFileSync(join(__dirname, "..", "..", "..", "src", "report", "generateReportCore.ts"), "utf8");
  assert.ok(src.includes("resolveReportTitleOverride({ scenarioId: session.scenarioId, flowVariantId: session.flowVariantId })"));
  assert.ok(src.includes("...(titleOverride ? { titleOverride } : {}),"));
});
