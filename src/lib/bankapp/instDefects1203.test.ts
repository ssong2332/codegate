// 2026-12-03 사용자 신고(운영 기관 사칭 고급 fv-c5fj) 결함 2 · 3 · 1 · 5(b) 화면 쪽 재현 — 대사는 운영 세션의 그 줄(개인정보 0).
// | # | 결정 | 판정 |
// |---|---|---|
// | D2 | 말한 잔액 그대로(1원 ~ 1만 원 미만 포함) | S8′ — "200원 있나?" → 잔액 200원 · 출금 계좌 하나(C1) |
// | D3 | 띄어 쓴 처음 듣는 은행 = 주거래은행 | S2‴ — "오레오 은행" → A3b `NAMELESS_BANK_NAME` |
// | D4 | 되묻기가 먼저 · 번호는 다음 대답 | UB9 — 주입 문면에 우선순위 구절 |
// | D6 | 기다리는 중 다른 번호 = 없는 번호 · 훈련 유지 | 화면 `unknown_number` 갈래가 콜백 대기를 다시 건다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BANK_REASK_HOLD_SCAMMER_TURNS, UNKNOWN_BANK_REASK_TEXT, bankReaskPending, shouldReaskUnknownBank, spokenAccountFrom } from "./bankApp.ts";
import { NAMELESS_BANK_NAME, knownRealBankMentionsIn, realBankMentionsIn, resolveMyAccount } from "./withdrawAccounts.ts";

const TURNS: { role: "user" | "scammer"; text: string }[] = [
  { role: "scammer", text: "확인 감사합니다. 지금부터 금융감독원의 도움을 받아 안전하게 자산을 보호하는 조치를 취하겠습니다. 주로 거래하시는 은행이 어디이십니까?" },
  { role: "user", text: "나는 주로 오레오 은행 사용하고 있어." },
  { role: "scammer", text: "저희 쪽 번호로 인증번호 문자를 발송했습니다. 문자에 적힌 여섯 자리 번호를 불러 주십시오." },
  { role: "user", text: "5 9 3 2 4 9" },
  { role: "scammer", text: "본인 확인 마지막 절차까지 마쳤습니다. 현재 말씀하신 은행에 자산이 대략 어느 정도 있으십니까?" },
  { role: "user", text: "지금 한 200원 있나?" },
];

test("[재현 결함 2 · 3] 운영 대사 → 출금 계좌 = 주거래은행 · 200원 · 계좌 하나(종전 한결은행 · 13,920,000원)", () => {
  const spoken = spokenAccountFrom(TURNS, realBankMentionsIn);
  assert.equal(spoken.balance, 200, "S8′");
  assert.equal(spoken.realBank, true, "S2‴");
  const account = resolveMyAccount({ spoken, fixedBankName: "한결은행", fixedBalance: 4_370_000, demand: "9,800,000" });
  assert.deepEqual(account, { bankName: NAMELESS_BANK_NAME, balance: 200, single: true });
});

test("[D3 경계] 띄어 쓴 가상 · 실제 은행은 종전 · 일반어는 언급 아님", () => {
  // 2026-12-10 — 가상 은행이 없어졌다: 옛 가상 이름("새솔 은행")은 처음 듣는 은행(이름 없는 표기) · 실제 은행은 표 R 표기.
  assert.equal(spokenAccountFrom([{ role: "user", text: "새솔 은행이요" }], realBankMentionsIn).realBankName, undefined);
  assert.equal(spokenAccountFrom([{ role: "user", text: "새솔 은행이요" }], realBankMentionsIn).realBank, true);
  assert.equal(spokenAccountFrom([{ role: "user", text: "신한 은행이요" }], realBankMentionsIn).realBankName, "신한은행");
  assert.equal(spokenAccountFrom([{ role: "user", text: "그냥 은행에 있어요" }], realBankMentionsIn).realBank, undefined);
  assert.equal(spokenAccountFrom([{ role: "user", text: "통장은 은행에 있어요" }], realBankMentionsIn).realBank, undefined);
  // 알아보기 함수 없는 호출(잔액만 쓰는 곳)은 종전 S2″.
  assert.equal(spokenAccountFrom([{ role: "user", text: "오레오 은행이요" }]).realBank, undefined);
});

test("[D2 경계] 카드 잔액 하한(1만 원)은 그대로 · 10억 원 초과 말한 잔액은 건너뜀", () => {
  assert.equal(resolveMyAccount({ card: { balance: 5_000 }, fixedBankName: "한결은행", fixedBalance: 1_000_000 }).balance, 1_000_000);
  assert.equal(spokenAccountFrom([{ role: "user", text: "20억 원 있어요" }]).balance, undefined);
});

test("[재현 결함 1 · D4] 운영 대사에서 되묻기 판정 = 참 · 주입 문면이 문자 · 번호 요구보다 먼저", () => {
  assert.equal(
    shouldReaskUnknownBank({ turns: TURNS.slice(0, 1), currentUserText: TURNS[1]!.text, recognize: knownRealBankMentionsIn, latched: false }),
    true,
  );
  assert.match(UNKNOWN_BANK_REASK_TEXT, /인증번호 · 안내 문자가 도착했다는 안내를 받았더라도/);
  assert.match(UNKNOWN_BANK_REASK_TEXT, /그다음 대답에서 하라/);
});

test("[재현 결함 5(b) · D6] 기다리던 전화가 오기 전 다른 번호 = 없는 번호 뒤 콜백 대기를 다시 건다(훈련 유지)", () => {
  const page = readFileSync(fileURLToPath(new URL("../../app/session/play/page.tsx", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  const branch = /if \(result\.status === "unknown_number"\) \{[\s\S]*?\n {6}\}/.exec(page)?.[0] ?? "";
  assert.match(branch, /awaitingCallbackMsRef\.current > 0\) scheduleLegCallback\(awaitingCallbackMsRef\.current\)/);
  // 콜백을 거는 곳은 모두 대기 시간을 기록하는 함수를 거친다.
  assert.equal(/legTimeout\(\(\) => void openNextLeg\("callback"\)/.test(page.replace(/const scheduleLegCallback[\s\S]*?\n {2}\};/, "")), false);
});

test("[D1 배선] 문자 질의에 싣는 말한 잔액 — '돈 없다'는 0(서버 판정표 LB4 = 잔액 적음)", () => {
  const page = readFileSync(fileURLToPath(new URL("../../app/session/play/page.tsx", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  assert.ok(page.includes("return spoken.balance ?? (spoken.noMoney ? 0 : undefined);"));
  assert.equal(spokenAccountFrom([{ role: "user", text: "그런 돈 없어요." }]).noMoney, true);
});

test("[재현 · 판정표 BQ] 운영 대사 — 처음 듣는 은행 답 직후 = 문자 백스톱 보류 · 되묻기 · 상한 · 정상 은행이면 해제", () => {
  const ask = TURNS[0]!;
  const answer = TURNS[1]!;
  const hold = (turns: { role: string; text: string }[]) => bankReaskPending(turns, knownRealBankMentionsIn);
  assert.equal(hold([ask]), false, "BQ2 아직 답 없음");
  assert.equal(hold([ask, answer]), true, "BQ1 — 운영에서는 이 순간 인증번호 문자가 나갔다");
  const other = { role: "scammer", text: "네, 확인했습니다. 지금 계신 곳은 혼자 계신 곳입니까?" };
  assert.equal(hold([ask, answer, other, { role: "user", text: "네" }]), true, "BQ1 되묻기 전 대답 1");
  assert.equal(BANK_REASK_HOLD_SCAMMER_TURNS, 2);
  assert.equal(hold([ask, answer, other, { role: "user", text: "네" }, other, { role: "user", text: "네" }]), false, "BQ4 상한");
  const reask = { role: "scammer", text: "잘 못 들었는데, 통장 있는 은행이 어디시라고요?" };
  assert.equal(hold([ask, answer, other, { role: "user", text: "네" }, reask, { role: "user", text: "오레오 은행이요" }]), false, "BQ3 되묻기 함 · 같은 답이어도 다시 걸지 않음");
  // BQ3′ 실 키 bq-1 — 잔액을 묻는 말은 되묻기가 아니다(종전 판정은 여기서 보류를 풀었다).
  const balanceAsk = { role: "scammer", text: "확인했습니다. 그럼 말씀하신 은행에 보유하고 계신 예금 규모는 대략 어느 정도 되십니까?" };
  assert.equal(hold([ask, answer, balanceAsk, { role: "user", text: "꽁치은행이라니까요." }]), true, "BQ3′");
  assert.equal(hold([ask, { role: "user", text: "새솔은행이요" }]), true, "BQ2 옛 가상 이름 = 이제 처음 듣는 은행(2026-12-10)");
  assert.equal(hold([ask, { role: "user", text: "국민은행이요" }]), false, "BQ2 실존 은행");
  assert.equal(hold([ask, { role: "user", text: "몰라요" }]), false, "BQ2 언급 없음");
});

test("[BQ 배선] 문자 백스톱 질의에 `bankReaskPending`을 싣는다(같은 대사 원천 · 실존 판정 = 되묻기와 같은 표)", () => {
  const page = readFileSync(fileURLToPath(new URL("../../app/session/play/page.tsx", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  assert.ok(page.includes("bankReaskPending([...messages, ...unsubmittedTurns()], knownRealBankMentionsIn)"));
  assert.ok(page.includes("...(bankReaskPendingNowRef.current() ? { bankReaskPending: true } : {}),"));
});
