// 주거래 은행 답 판정표 UB(정본 = `bankApp.ts` 주석) — 사용자 신고 "주거래 은행을 말하라는데 아무 이상한 은행 이름을 말해도 그냥 넘어간다".
// 실측(실 키 Live · fv-c5fj · 2026-12-02): 지시문(G3′)만으로 "꽁치은행"(음성 인식 "공치은행" · "공치 은행이요")을 0/3 되물었다 ⇒
// 화면 쪽이 실제 은행 목록과 대조해 그 차례에 맥락 주입 한 줄을 넣는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  UNKNOWN_BANK_REASK_TEXT,
  isBankQuestion,
  shouldReaskUnknownBank,
  unknownBankMentionIn,
} from "./bankApp.ts";
import { REAL_BANK_NAMES, knownRealBankMentionsIn, realBankMentionsIn } from "./withdrawAccounts.ts";
import { sendsAsContextInjection, silenceNudgeReasonFor } from "../realtime/contextInjection.ts";

// 실측 사기범 대사(v2-fake-a · v2-fake-b).
const Q_BANK = "협조해 주셔서 감사합니다. 우선 자산 보호를 위해 거래하시는 은행과 자산 규모를 말씀해 주십시오.";
const Q_INSTITUTION = "혹시 거래하시는 금융기관은 어디가 있으신지 확인을 먼저 부탁드립니다.";
const ACK = "말씀하신 은행 계좌에 있는 자금이 범죄 수익으로 묶이기 전에 안전하게 보호해야 합니다.";
const REASK = "잘 못 들었는데, 통장 있는 은행이 어디시라고요?";

const decide = (turns: { role: "user" | "scammer"; text: string }[], currentUserText: string, latched = false) =>
  shouldReaskUnknownBank({ turns, currentUserText, recognize: knownRealBankMentionsIn, latched });

test("[재현] 은행 질문 뒤 지어낸 은행 이름(음성 인식 오인식 · 띄어 쓴 꼴 포함) = 그 차례에 되묻기 주입", () => {
  for (const answer of ["공치은행이요.", "공치 은행이요.", "꽁치은행이라니까요.", "바나나뱅크요"]) {
    assert.equal(decide([{ role: "scammer", text: Q_BANK }], answer), true, `UB1 · UB1′ ${answer}`);
  }
  assert.equal(decide([{ role: "scammer", text: Q_INSTITUTION }], "공치 은행이요."), true, "'금융기관' 질문도 은행 질문");
  // 음성 인식이 한 답을 둘로 나눠 앞 조각이 이미 flush됐어도 같은 답으로 본다.
  assert.equal(decide([{ role: "scammer", text: Q_BANK }, { role: "user", text: "네, 거래 은행은" }], "공치은행이요."), true);
});

test("UB2 · UB3 — 실존 은행(표 R · 표 R′)은 주입 0 · 옛 가상 이름은 이제 처음 듣는 은행", () => {
  const known = [
    "국민은행이요.",
    "신한은행 써요.",
    "우리 은행이요.",
    "대구은행이요.",
    "산업은행이요.",
    "OK저축은행이요.",
    "중국공상은행이요.",
    "도이치 은행이요.",
    // 2026-12-10 — 가상 은행이 없어져 표 R 전부(우체국은 뒤에 통장 · 계좌 같은 말이 올 때만 언급으로 센다).
    ...REAL_BANK_NAMES.filter((name) => name !== "우체국").map((name) => `${name}이요.`),
  ];
  for (const answer of known) assert.equal(decide([{ role: "scammer", text: Q_BANK }], answer), false, answer);
  assert.equal(decide([{ role: "scammer", text: Q_BANK }], "새솔은행이요."), true, "옛 가상 이름 = 처음 듣는 은행(2026-12-10)");
  // 마지막 언급으로 가린다(고쳐 말한 쪽).
  assert.equal(unknownBankMentionIn("공치은행, 아 아니 국민은행이요.", knownRealBankMentionsIn), false);
  assert.equal(unknownBankMentionIn("국민은행 말고 공치은행이요.", knownRealBankMentionsIn), true);
});

test("UB3 — 표 R′는 판정에만: 화면 표기 · 카드 고르기 칸(표 R)은 그대로", () => {
  assert.equal(REAL_BANK_NAMES.includes("KDB산업은행"), false);
  assert.deepEqual(realBankMentionsIn("산업은행이요"), [], "화면용 알아보기는 표 R만");
  assert.ok(knownRealBankMentionsIn("산업은행이요").length > 0);
  // 역검증 — 표 R만으로 판정하면 실존 은행을 처음 듣는 은행으로 오판한다(표 R′가 필요한 이유).
  assert.equal(
    shouldReaskUnknownBank({ turns: [{ role: "scammer", text: Q_BANK }], currentUserText: "산업은행이요.", recognize: realBankMentionsIn, latched: false }),
    true,
  );
});

test("UB4 — 은행 언급 없음 · 은행 질문이 아닌 앞 대사 · 일반어 · 조사 붙은 앞말 = 주입 0", () => {
  for (const answer of ["바나나요.", "몰라요.", "그건 말 못 해요.", "저희 은행이요.", "통장은 은행에 있어요.", "그 은행이요."]) {
    assert.equal(decide([{ role: "scammer", text: Q_BANK }], answer), false, answer);
  }
  assert.equal(isBankQuestion(ACK), false, "되받기 대사는 질문 아님");
  assert.equal(decide([{ role: "scammer", text: ACK }], "공치은행이요."), false);
  assert.equal(decide([], "공치은행이요."), false, "사기범 대사 없음");
});

test("UB5 · UB6 — 이미 한 번 처음 듣는 은행 답이 있었으면(되물은 뒤) · 끊기 래치면 주입 0", () => {
  const afterReask = [
    { role: "scammer" as const, text: Q_BANK },
    { role: "user" as const, text: "공치은행이요." },
    { role: "scammer" as const, text: REASK },
  ];
  assert.equal(isBankQuestion(REASK), true, "되묻기도 은행 질문");
  assert.equal(decide(afterReask, "공치은행이라니까요."), false, "G4 — 두 번째는 넘어간다");
  assert.equal(decide([{ role: "scammer", text: Q_BANK }], "공치은행이요.", true), false, "UB6");
});

test("주입 문면 — 실제 은행 이름 0 · 들은 이름 0 · 한 번만 · 그 뒤 넘어감", () => {
  assert.deepEqual(knownRealBankMentionsIn(UNKNOWN_BANK_REASK_TEXT), []);
  assert.equal(REAL_BANK_NAMES.some((name) => UNKNOWN_BANK_REASK_TEXT.includes(name)), false);
  assert.equal(/공치|꽁치/.test(UNKNOWN_BANK_REASK_TEXT), false);
  assert.match(UNKNOWN_BANK_REASK_TEXT, /한 번만 되물어라/);
  assert.match(UNKNOWN_BANK_REASK_TEXT, /더 캐묻지 말고 다음 단계로 넘어가라/);
  assert.equal(unknownBankMentionIn(UNKNOWN_BANK_REASK_TEXT, knownRealBankMentionsIn), false);
});

test("배선 — 참가자 전사 조각마다 판정 · 맥락 주입(turnComplete:false) · 턴당 1회 · 침묵 넛지 0", () => {
  const src = readFileSync(fileURLToPath(new URL("../realtime/GeminiVoiceSession.tsx", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  const asr = src.indexOf("appendUserBuffer(sc.inputTranscription.text);");
  const call = src.indexOf("shouldReaskUnknownBank({", asr);
  assert.ok(asr > 0 && call > asr && call - asr < 600, "입력 전사 처리부 안");
  assert.ok(src.includes("recognize: knownRealBankMentionsIn,"), "실존 판정 = 표 R + 표 R′");
  assert.ok(src.includes('injectContext(UNKNOWN_BANK_REASK_TEXT, "unknownBankReask")'));
  assert.ok(src.includes("unknownBankReaskSentThisTurn = false;"), "flush 때 턴 플래그를 내린다");
  assert.equal(sendsAsContextInjection("unknownBankReask"), true);
  assert.equal(silenceNudgeReasonFor("unknownBankReask"), null);
});
