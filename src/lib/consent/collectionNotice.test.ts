// 점검표 2026-12-07 6 · 17(U3) — 동의 화면 고지 4가지 · 방침 링크 · 받는 분 만 14세 확인 · 사실과 다른 문구 제거 · 동의 문구 버전.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RECIPIENT_COLLECTION_NOTICE, SELF_COLLECTION_NOTICE } from "./collectionNotice.ts";
import { MIN_AGE, resolveAgeGateDecision } from "../age/resolveAgeGateDecision.ts";
import { PRIVACY_POLICY } from "../legal/legalContent.ts";

const read = (p: string) => readFileSync(p, "utf8");

test("고지 요약은 목적 · 항목 · 보유 · 거부 4가지를 모두 갖는다", () => {
  for (const n of [SELF_COLLECTION_NOTICE, RECIPIENT_COLLECTION_NOTICE]) {
    assert.deepEqual(n.rows.map((r) => r.label), ["목적", "항목", "보유", "거부"]);
    for (const r of n.rows) assert.ok(r.text.length > 10);
  }
});

test("고지 요약은 방침과 같은 사실이다(보유 · 선택 항목 · 시작 안 됨)", () => {
  const policy = JSON.stringify(PRIVACY_POLICY);
  assert.match(policy, /녹음 파일: 해당 훈련이 끝나면 바로 삭제/);
  assert.match(SELF_COLLECTION_NOTICE.rows[2].text, /통화 녹음은 훈련이 끝나면 삭제/);
  assert.match(SELF_COLLECTION_NOTICE.rows[1].text, /선택/);
  assert.match(RECIPIENT_COLLECTION_NOTICE.rows[3].text, /시작되지 않으며/);
});

test("두 동의 화면에 고지 상자(방침 링크 포함)가 그려지고 사실과 다른 문구가 없다", () => {
  assert.match(read("src/components/CollectionNoticeBox.tsx"), /href="\/privacy"/);
  for (const f of ["src/app/onboarding/consent/page.tsx", "src/app/challenge/join/page.tsx"]) {
    const s = read(f);
    assert.match(s, /<CollectionNoticeBox\b/, f);
    assert.doesNotMatch(s, /개인정보가 오가지 않습니다|개인 정보가 쓰이는 일은 전혀 없습니다/, f);
  }
  assert.doesNotMatch(read("src/app/(auth)/login/page.tsx"), /안전하게 저장|훈련 목적으로만/);
});

test("받는 분 동의: 만 14세 확인 없이는 시작 버튼이 눌리지 않고 미만이면 차단 안내다(U3)", () => {
  const s = read("src/app/challenge/join/page.tsx");
  assert.match(s, /disabled=\{consenting \|\| !ageConfirmed\}/);
  assert.match(s, /if \(!token \|\| consenting \|\| !ageConfirmed\) return;/);
  assert.match(s, /resolveAgeGateDecision\(false\) === "blocked"/);
  assert.equal(MIN_AGE, 14);
  assert.equal(resolveAgeGateDecision(false), "blocked");
  // 차단 문구는 연령 확인 화면과 같은 상수를 쓴다.
  assert.match(read("src/components/AgeGate.tsx"), /AGE_BLOCKED_TITLE/);
  assert.match(s, /AGE_BLOCKED_TITLE/);
});

test("동의 문구 버전이 올라갔고 옛 버전 동의자는 다시 동의한다", () => {
  const c = read("src/lib/consent/index.ts");
  assert.match(c, /export const CONSENT_TEXT_VERSION = "v2";/);
  assert.match(c, /where\("consentTextVersion", "==", CONSENT_TEXT_VERSION\)/);
  assert.equal((c.match(/export async function hasGrantedConsent/g) ?? []).length, 1);
});
