// §104.10(2026-10-22 사용자 결정 "지금 전체 변경" · DECISIONS #219 · UX D-145 (3)) — 통화 중 문자 발신번호 = 시나리오별 고정 가상 번호.
// 규칙: 지역번호(02 · 0NZ) 또는 070 뒤 **국번 첫 자리 0** — 시내전화 국번은 2~9로 시작한다(2026-11-30 세칙 원문 확인 — 판정표 U · `unassignableCallerNumber.test.ts`).
// 대표번호(15XX · 16XX · 18XX) · 휴대전화(01X) 금지. 같은 시나리오의 문자는 같은 번호(무작위 0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CARD_R1_SMS_SENDER, CUSTODY_SMS_SENDER, INSTITUTION_LOAN_SMS_SENDER, IN_CALL_SMS, PERSONAL_CALL_NUMBER_SCENARIOS, PROXY_SUPPLIER_SMS_SENDER, SMS_SENDER_NUMBER } from "../inCallSms";

const FICTIONAL_NUMBER = /^(?:02|0[3-6][1-5]|070)-0\d{3}-\d{4}$/;

// W4(판정표 N1 · 결정 2): 개인 인물(가족 · 손주)은 문자 번호 = 통화 번호라 이 규칙(국번 첫 자리 0 · 휴대전화 꼴 금지) 밖이다 — 면제는 `PERSONAL_CALL_NUMBER_SCENARIOS` 한 곳.
test("[§104.10] 발신번호 표 — 개인 인물 밖 모든 번호가 지역번호/070 + 국번 첫 자리 0 · 대표번호 · 휴대전화 0 · 번호끼리 중복 0", () => {
  const numbers = Object.entries(SMS_SENDER_NUMBER).filter(([id]) => !PERSONAL_CALL_NUMBER_SCENARIOS.includes(id)).map(([, n]) => n);
  for (const n of numbers) {
    assert.match(n, FICTIONAL_NUMBER, n);
    assert.equal(/^1[5-8]\d{2}/.test(n.replace(/-/g, "")), false, `대표번호 꼴: ${n}`);
    assert.equal(/^01\d/.test(n), false, `휴대전화 꼴: ${n}`);
  }
  assert.equal(new Set(numbers).size, numbers.length, "시나리오끼리 같은 번호");
});

test("[§104.10] 카탈로그 전 문자 — 자리표시 0000-0000 0 · 발신번호 = 그 시나리오 번호(고정) · 괄호 안 발신 이름은 그대로", () => {
  let checked = 0;
  for (const [scenarioId, items] of Object.entries(IN_CALL_SMS)) {
    const expected = SMS_SENDER_NUMBER[scenarioId];
    assert.ok(expected, `${scenarioId}: 번호 표에 없다`);
    for (const item of items) {
      assert.equal(item.senderLabel.includes("0000-0000"), false, item.smsId);
      // 2026-11-07(카드사 고급 R1 축소) — R1 문자 3통은 보낸 곳마다 다른 번호 · 번호만(`CARD_R1_SMS_SENDER` 표 — 단언은 `cardR1Reduce.test.ts`).
      // ⭐ PR-B — 입금 안내는 가상 캐피탈 대출센터 번호만(`INSTITUTION_LOAN_SMS_SENDER` — 사기범 번호 대화방에 묶이지 않는다). 2026-11-23 — 기관 사칭 · 카드 배송 ·
      // 검찰 고급이 같은 입금 안내 항목을 공유한다(시나리오 무관).
      const r1Sender =
        (scenarioId === "card-company-impersonation" ? CARD_R1_SMS_SENDER[item.smsId] : INSTITUTION_LOAN_SMS_SENDER[item.smsId]) ??
        PROXY_SUPPLIER_SMS_SENDER[item.smsId] ?? // 2026-12-13 대리구매 고급 — 업체 문자 = 업체 번호(070 · 번호부 proxy-supplier-fake와 같다)
        CUSTODY_SMS_SENDER[item.smsId]; // 2026-12-04b — C6 후속 통화 보관 계좌 문자 = 다른 부서 번호
      if (r1Sender !== undefined) {
        assert.equal(item.senderLabel, r1Sender, item.smsId);
        assert.match(r1Sender, FICTIONAL_NUMBER, item.smsId);
        checked += 1;
        continue;
      }
      assert.ok(item.senderLabel === expected || item.senderLabel.startsWith(`${expected} (`), `${item.smsId}: ${item.senderLabel}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 18, `문자 수 ${checked}`);
  // 사용자 신고 문자(검찰 자산 검수) — 발신 이름은 무변경.
  const asset = IN_CALL_SMS["prosecution-cooperation-call"]!.find((i) => i.smsId === "prosecution-asset-site-link")!;
  assert.equal(asset.senderLabel, "02-0714-3826 (자산검수 안내)");
});

// ── W4 · 판정표 N (docs/research/realism-criteria-2026-11-27.md) ─────────────────────────────────
const callNumberOf = (file: string): string =>
  /callerLabel:\s*"([^"]+)"/.exec(readFileSync(resolve(__dirname, "../../../../src/content/scenarios", file), "utf8"))![1]!;

test("[W4 N1 · 재현] 가족 · 손주 — 모든 문자 발신 번호 = 통화 화면 번호(종전 010 ↔ 070)", () => {
  const cases: Array<[string, string]> = [
    ["family-accident-deepvoice", "familyAccidentDeepvoice.ts"],
    ["grandchild-impersonation", "grandchildImpersonation.ts"],
    ["proxy-purchase-noshow", "proxyPurchaseNoshow.ts"], // 2026-12-13 대리구매 — 공무원 업무폰(업체 문자는 아래 예외)
  ];
  for (const [id, file] of cases) {
    const call = callNumberOf(file);
    assert.match(call, /^010-\d{4}-\d{4}$/, `${id} 통화 번호 꼴`);
    assert.equal(SMS_SENDER_NUMBER[id], call, id);
    assert.ok(IN_CALL_SMS[id]!.length > 0);
    for (const item of IN_CALL_SMS[id]!) {
      if (PROXY_SUPPLIER_SMS_SENDER[item.smsId] !== undefined) continue; // 업체와 통화 중에 오는 문자(N3 설명 0 — 업체 번호)
      assert.equal(item.senderLabel, call, item.smsId);
    }
  }
});

test("[W4 N2 · N3] 납치 = 다른 번호 설명 지시 · 기관 · 회사 문자 = '저희 번호' 지시 · 각 문자 1회", () => {
  for (const item of IN_CALL_SMS["kidnapping-threat"]!) {
    assert.equal(item.announceInstruction.split("번호 하나 따서").length - 1, 1, item.smsId);
    assert.ok(item.announceInstruction.endsWith(")"));
  }
  const ids = ["institutional-impersonation", "prosecution-cooperation-call", "tax-refund-scam", "courier-customs-scam", "loan-refinance-scam"];
  for (const id of ids) {
    for (const item of IN_CALL_SMS[id]!) {
      if (!item.senderLabel.startsWith(SMS_SENDER_NUMBER[id]!)) continue;
      assert.equal(item.announceInstruction.split("저희 쪽 번호로 문자 나갔다").length - 1, 1, `${id}/${item.smsId}`);
    }
  }
});

test("[W4 N1 · N3 제외 · N9] 가족 · 손주 지시는 무변경 · 표 밖(다른 발신처 문자 · 카드사 R1)에는 설명을 얹지 않는다", () => {
  for (const id of PERSONAL_CALL_NUMBER_SCENARIOS) for (const item of IN_CALL_SMS[id]!) assert.equal(/문자 번호|다른 번호/.test(item.announceInstruction), false, item.smsId);
  for (const item of IN_CALL_SMS["card-company-impersonation"]!) {
    if (CARD_R1_SMS_SENDER[item.smsId] !== undefined) assert.equal(item.announceInstruction.includes("번호로 나갔"), false, item.smsId);
  }
});

test("[N8 · 재현] 평판 협박 — 통화 번호(+86)와 문자 번호(070)가 다르고, 문자 도착 지시마다 '다른 번호' 설명이 1회", () => {
  const call = callNumberOf("reputationBlackmailScam.ts");
  assert.notEqual(call.replace(/\D/g, ""), SMS_SENDER_NUMBER["reputation-blackmail-scam"]!.replace(/\D/g, ""));
  const items = IN_CALL_SMS["reputation-blackmail-scam"]!;
  assert.ok(items.length > 0);
  for (const item of items) {
    assert.equal(item.announceInstruction.split("다른 번호로 나갔").length - 1, 1, item.smsId);
    assert.ok(item.announceInstruction.endsWith(")"), item.smsId);
  }
});

test("[N9] 채점기 Q1 예외 목록(scripts/realism-score.mjs) = 카드사 R1 3통 + 대출 입금 안내 + 대리구매 업체 문자의 smsId (드리프트 고정)", () => {
  const src = readFileSync(resolve(__dirname, "../../../../scripts/realism-score.mjs"), "utf8");
  const list = /NUMBER_EXEMPT_SMS = \[([^\]]+)\]/.exec(src)![1]!.match(/"([^"]+)"/g)!.map((x) => x.slice(1, -1));
  assert.deepEqual(list.sort(), [...Object.keys(CARD_R1_SMS_SENDER), ...Object.keys(INSTITUTION_LOAN_SMS_SENDER), ...Object.keys(PROXY_SUPPLIER_SMS_SENDER)].sort());
});
