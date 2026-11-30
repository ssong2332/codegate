// 2026-11-30 배포 점검 S3 문제 2 — 사기범 통화 발신 번호 16종이 실제 배정 가능 꼴이었다.
// 판정표 U(docs/research/unassignable-caller-numbers-2026-11-30.md) — 근거 = 전기통신번호관리세칙(과기정통부고시 제2021-93호).
// | 행 | 꼴 | 배정 불가인 이유(원문) |
// |---|---|---|
// | U1 | 지역번호(02 · 0[3-6][1-5]) 뒤 국번 첫 자리 0 · 1 | 제7조② 국번 첫자리 2~9 |
// | U2 | 010 뒤 첫 자리 0 · 1 | 제20조④1 "010-ABYY-YYYY(A=2～9)" |
// | U3 | 070 뒤 첫 자리 0 · 1 | 제20조⑤1 · 2 "070-ABYY-YYYY(A=2～9)" |
// | U4 | 17YY · 19YY 대표번호 꼴 | 제11조① 표 "17YY, 19YY 예비" |
// | U5 | +86 10 뒤 첫 자리 0 · 1 | ⚠️ 추정 — 중국 원문 미확인(문서 참조) |
// 숫자가 없는 표시("발신번호 표시제한" · "금융감독원 직원" 등)는 번호가 아니라 범위 밖.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLOW_VARIANTS } from "../flowVariants";
import { CARD_R1_SMS_SENDER, INSTITUTION_LOAN_SMS_SENDER, SMS_SENDER_NUMBER } from "../inCallSms";
import { DIAL_DIRECTORY } from "../dialDirectory";

const UNASSIGNABLE: readonly RegExp[] = [
  /^(?:02|0[3-6][1-5])-[01]\d{2,3}-\d{4}$/, // U1
  /^010-[01]\d{3}-\d{4}$/, // U2
  /^070-[01]\d{3}-\d{4}$/, // U3
  /^1[79]\d{2}-\d{4}$/, // U4
  /^\+86 10-[01]\d{3}-\d{4}$/, // U5
];
const isUnassignable = (n: string): boolean => UNASSIGNABLE.some((re) => re.test(n));
/** 번호 부분만(괄호 안 발신 이름은 뗀다). 숫자가 없으면 undefined. */
const numberPart = (label: string): string | undefined => {
  const head = label.split(" (")[0]!.trim();
  return /\d/.test(head) ? head : undefined;
};

const CONTENT_DIR = resolve(__dirname, "../../../../src/content/scenarios");

function allCallerNumbers(): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const file of readdirSync(CONTENT_DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    for (const m of readFileSync(resolve(CONTENT_DIR, file), "utf8").matchAll(/callerLabel:\s*"([^"]+)"/g)) {
      const n = numberPart(m[1]!);
      if (n) out.push([`content/${file}`, n]);
    }
  }
  for (const m of readFileSync(resolve(__dirname, "../../../src/scenarios/publicMeta.ts"), "utf8").matchAll(/callerLabel:\s*"([^"]+)"/g)) {
    const n = numberPart(m[1]!);
    if (n) out.push(["publicMeta.ts", n]);
  }
  for (const v of FLOW_VARIANTS) {
    for (const [i, leg] of (v.legs ?? []).entries()) {
      const n = numberPart(leg.callerLabel);
      if (n) out.push([`${v.variantId} 레그 ${i}`, n]);
    }
  }
  for (const [k, v] of Object.entries({ ...SMS_SENDER_NUMBER, ...CARD_R1_SMS_SENDER, ...INSTITUTION_LOAN_SMS_SENDER })) out.push([`문자 ${k}`, v]);
  for (const [id, entries] of Object.entries(DIAL_DIRECTORY)) for (const e of entries) out.push([`번호부 ${id}/${e.numberId}`, e.number]);
  return out;
}

test("[U · 재현 역검증] 점검 S3가 찾은 종전 16종은 판정표 U로 전부 '배정 가능'", () => {
  const old = [
    "010-2447-8815", "010-9038-4472", "010-4471-2298", "010-3320-7714", "02-6478-2718", "02-3187-9041",
    "070-8842-1907", "070-4133-2085", "070-5217-3364", "070-4218-9930", "070-8842-1176", "070-7731-4408", "070-3359-6610",
    "1588-7742", "1666-3390", "+86 131-8842-0067",
  ];
  for (const n of old) assert.equal(isUnassignable(n), false, n);
  // 판정표 경계 — 국번 첫 자리 2 · 대표번호 15YY · 18YY · 베이징 국번 2는 배정 가능 쪽.
  for (const n of ["02-2000-0000", "010-2000-0000", "070-2000-0000", "1500-0000", "1800-0000", "+86 10-2000-0000"]) assert.equal(isUnassignable(n), false, n);
});

test("[U] 사기범 통화 · 문자 · 번호부의 모든 번호가 배정 불가 꼴(시나리오 화면 · 서버 미러 · 다통화 레그)", () => {
  const all = allCallerNumbers();
  assert.ok(all.filter(([w]) => w.startsWith("content/")).length >= 16, `화면 번호 수 ${all.length}`);
  const bad = all.filter(([, n]) => !isUnassignable(n));
  assert.deepEqual(bad, []);
});

test("[U] 화면 번호 = 서버 미러 — publicMeta 번호와 다통화 레그 번호가 시나리오 화면 번호와 같다", () => {
  const screen = new Set(allCallerNumbers().filter(([w]) => w.startsWith("content/")).map(([, n]) => n));
  for (const [where, n] of allCallerNumbers().filter(([w]) => w === "publicMeta.ts")) assert.ok(screen.has(n), `${where} ${n}`);
  const legInstitution = FLOW_VARIANTS.flatMap((v) => v.legs ?? []).map((l) => l.callerLabel);
  const institution = /callerLabel:\s*"([^"]+)"/.exec(readFileSync(resolve(CONTENT_DIR, "institutionalImpersonation.ts"), "utf8"))![1]!;
  assert.ok(legInstitution.includes(institution), `기관 사칭 고급 통화 1 · 3 = 화면 번호 ${institution}`);
});
