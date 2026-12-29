import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { callerNameEm, callerNameFontSize } from "./callerName.ts";

/** 폭 `vw`에서 실제로 나오는 글자 크기(px) — `callerNameFontSize`의 CSS 식을 그대로 계산한다. */
const pxAt = (label: string, base: number, vw: number) => Math.min(base, Math.max(22, (Math.min(vw, 430) - 48) / callerNameEm(label)));

test("[D-190] 보통 번호는 종전 크기 그대로 · 긴 이름은 폭 360px에서도 한 줄에 들어갈 만큼 줄인다", () => {
  for (const label of ["070-0133-2085", "010-1234-5678"]) assert.equal(pxAt(label, 36, 360), 36, label);
  const long = "국제통관지원센터 확인";
  assert.ok(pxAt(long, 36, 360) < 36);
  assert.ok(pxAt(long, 36, 360) * callerNameEm(long) <= 360 - 48 + 0.01);
  assert.match(callerNameFontSize(long, 36), /^clamp\(22px, calc\(\(min\(100vw, 430px\) - 48px\) \/ [\d.]+\), 36px\)$/);
});

test("[D-190] 통화 화면 · 통화 사이 화면의 발신자는 말줄임(truncate)으로 자르지 않는다", () => {
  for (const file of ["src/app/session/play/page.tsx", "src/components/CallLegScreens.tsx"]) {
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes("callerNameFontSize("), file);
    assert.ok(!src.includes("max-w-full truncate leading-tight"), file);
  }
});
