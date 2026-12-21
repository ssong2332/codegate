// §101 추가 — 모의 랜딩 금액 칸의 검증 · 한글 단위 표기(amountInput.ts 머리 표).
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountDisplay, amountError, amountHint, balanceCapError, formatKoreanAmount, numberFieldError, parseAmount, requiredFieldError } from "./amountInput.ts";
import { readFileSync } from "node:fs";
import { spokenAccountFrom } from "../bankapp/bankApp.ts";

test("[§101 금액 표기] 은행 앱 관례 — 47억 원 · 1,234만 5,000원 · 3만 원 · 1,500원", () => {
  const cases: [string, string][] = [
    ["4700000000", "47억 원"],
    ["12345000", "1,234만 5,000원"],
    ["30000", "3만 원"],
    ["1500", "1,500원"],
    ["1", "1원"],
    ["100000000", "1억 원"],
    ["1000000001", "10억 1원"],
    ["123456789012", "1,234억 5,678만 9,012원"],
    ["2000000000000", "2조 원"],
    ["4,700,000,000", "47억 원"],
    [" 30000 ", "3만 원"],
  ];
  for (const [raw, expected] of cases) assert.equal(amountHint(raw), expected, raw);
});

test("[§101 금액 검증] 빈 칸 · 숫자 아님 · 0은 막고 안내한다 · 통과면 안내 없음", () => {
  assert.deepEqual(parseAmount(""), { kind: "empty" });
  assert.equal(amountError("  "), "금액을 입력해 주세요.");
  assert.equal(amountError("삼천만"), "금액은 숫자로만 입력해 주세요.");
  assert.equal(amountError("12.5"), "금액은 숫자로만 입력해 주세요.");
  assert.equal(amountError("-100"), "금액은 숫자로만 입력해 주세요.");
  assert.equal(amountError("000"), "0원보다 큰 금액을 입력해 주세요.");
  assert.equal(amountError("4700000000"), undefined);
  assert.equal(amountHint("abc"), undefined);
  assert.equal(amountHint("0"), undefined);
  // 큰 수도 정확하다(Number 정밀도 밖).
  assert.equal(formatKoreanAmount(BigInt("9007199254740993")), "9,007조 1,992억 5,474만 993원");
});

test("[§101 필수 칸] 빈 칸 안내 — 받침에 따라 을/를", () => {
  assert.equal(requiredFieldError("성명", ""), "성명을 입력해 주세요.");
  assert.equal(requiredFieldError("생년월일", " "), "생년월일을 입력해 주세요.");
  assert.equal(requiredFieldError("연락처", ""), "연락처를 입력해 주세요.");
  assert.equal(requiredFieldError("받는 분 성함", ""), "받는 분 성함을 입력해 주세요.");
  assert.equal(requiredFieldError("은행", "가온"), undefined);
});

test("[C8 자산 검수] 전환 금액 상한 = 예금 잔액 · 화면 배선", () => {
  // 재현 — 고치기 전에는 상한이 없어 잔액보다 큰 금액이 넘어갔다(점검 기록 C8).
  assert.match(balanceCapError("5000000", 2_000_000) ?? "", /전환 가능 금액\(예금 잔액 200만 원\)/);
  assert.equal(balanceCapError("2000000", 2_000_000), undefined, "잔액과 같으면 통과");
  assert.equal(balanceCapError("100", 2_000_000), undefined);
  assert.equal(balanceCapError("5000000", undefined), undefined, "잔액 모름 = 막지 않음");
  assert.equal(balanceCapError("abc", 2_000_000), undefined, "형식 오류는 amountError가 맡는다");
  // #680 S8′ 뒤 — 말한 잔액 200원 · '돈 없다'(0원)도 상한이 된다. 이체 화면 W3(잔액 초과 거절)과 같은 동작이다.
  // ⚠️ 0원이면 이 화면은 제출할 수 없다 — 잔액이 없을 때의 사기범 대응(포기 · 대출 유도)은 C4 · C7(기관 사칭 PR B 뒤) 몫이다.
  assert.equal(balanceCapError("200", 200), undefined, "200원 잔액 = 200원까지 제출 가능");
  assert.match(balanceCapError("1", 0) ?? "", /예금 잔액 0원\)/, "0원 잔액 = 어떤 금액도 막힘(W3과 같음)");
  // 배선 — 자산 검수 사이트는 말한 값 · 카드 값을 받고, 금액 칸이 이 상한으로 막는다(역검증: 아래 줄을 지우면 실패).
  const src = readFileSync(new URL("../../components/MessengerFakeLanding.tsx", import.meta.url), "utf8");
  assert.match(src, /const assetSite = landingId === "asset-check-site";/);
  assert.match(src, /const spoken = ownsBalance \? spokenAccountNow\?\.\(\) : undefined;/); // C6 판정표 R — 여는 순간 한 번 읽어 보관 계좌 판정 값과 함께 쓴다
  assert.match(src, /assetSite \? balanceCapError\(raw, mine\.balance\)/);
});

test("[C5 메신저] 대화방 이체 화면도 참가자가 먼저 말한 잔액을 출금 계좌로 받는다", () => {
  // 재현 — 메신저 참가자가 먼저 잔액을 말한 대사. 고치기 전에는 화면이 이 값을 받지 않고 요구액 이상(M5)으로 떴다.
  const turns = [
    { role: "scammer" as const, text: "엄마 급해서 그런데 200만 원만 보내줄 수 있어?" },
    { role: "user" as const, text: "지금 통장에 50만 원밖에 없어." },
  ];
  assert.equal(spokenAccountFrom(turns).balance, 500_000);
  const room = readFileSync(new URL("../../components/MessengerChatRoom.tsx", import.meta.url), "utf8");
  assert.match(room, /spokenAccountNow=\{\(\) => \(\{ \.\.\.spokenAccountFrom\(messages, realBankMentionsIn\), \.\.\.\(bankAskedIn\(messages\) \? \{ bankAsked: true as const \} : \{\}\) \}\)\}/, "기본 이체 화면 배선(2026-12-10 판정표 PK2′ — 은행 질문 사실을 붙인다)");
  assert.match(room, /balance=\{spokenAccountFrom\(messages\)\.balance \?\? enoughDemandBalance/, "내 은행 송금 화면(진단 플래그) 배선");
});

test("[D7 2026-12-13] 금액 칸 보이는 값만 쉼표 · 저장 값 · 판정 무변경", () => {
  assert.equal(amountDisplay("3200000"), "3,200,000");
  assert.equal(amountDisplay("3,200,000"), "3,200,000");
  assert.equal(amountDisplay(""), "");
  assert.equal(amountDisplay("32만"), "32만", "숫자 아닌 글자 = 그대로(오류 안내 종전)");
  assert.deepEqual(parseAmount(amountDisplay("3200000")), parseAmount("3200000"), "쉼표 표시가 판정을 바꾸지 않는다");
  const src = readFileSync(new URL("../../components/MessengerFakeLanding.tsx", import.meta.url), "utf8");
  assert.match(src, /value=\{field\.amount \? amountDisplay\(values\[field\.label\] \?\? ""\)/);
  // 2026-12-20 의도된 갱신 — 금액 아닌 숫자 칸(계좌 · 카드 번호)의 글자 거르기 분기가 뒤에 붙었다(금액 칸 저장 규칙은 그대로).
  assert.match(src, /const stored = field\.amount \? next\.replace\(\/,\/g, ""\) : field\.inputMode === "numeric" \? next\.replace\(\/\[\^\\d\\s-\]\/g, ""\) : next;/, "저장 값은 쉼표 뺀 입력");
});

test("[2026-12-20 숫자 칸] 계좌 · 카드 번호 — 운영 재검증 'abcd' · '훈련가' 막음 · 숫자 · 하이픈 10~16자리만 통과 · 화면 배선", () => {
  const bad = "숫자와 하이픈(-)으로 10~16자리를 정확히 입력해 주세요.";
  assert.equal(numberFieldError("통장 계좌번호", ""), "통장 계좌번호를 입력해 주세요.");
  for (const raw of ["abcd", "훈련가", "302-1184-55ab", "-", "1", "123456789", "12345678901234567"]) assert.equal(numberFieldError("통장 계좌번호", raw), bad, raw);
  for (const raw of ["302-1184-5527-61", "3021184552761", "1234 5678 9012 3456", "1234567890"]) assert.equal(numberFieldError("체크카드 번호", raw), undefined, raw);
  const src = readFileSync("src/components/MessengerFakeLanding.tsx", "utf8");
  assert.ok(src.includes('if (field.inputMode === "numeric" && !field.amount) return numberFieldError(field.label, raw);'), "제출 검증(errorFor)");
  assert.ok(src.includes('field.inputMode === "numeric" ? next.replace(/[^\\d\\s-]/g, "") : next;'), "입력 중 글자 거르기");
});