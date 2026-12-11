// 2026-12-07 #703 이월 — (1) 텍스트 폴백도 만 14세 미만 포기 = 훈련 종료(Live `participantUnder14`와 같은 결과) · (2) 숫자만 붙여 말한 생년월일 판독.
//
// | # | If | Then |
// |---|---|---|
// | ND1 | 직전 사기범 대사가 생년월일(· 주민번호 앞자리 · 앞 6자리)을 물었다 ∧ 답이 숫자만(6 · 8 · 13자리, 띄어 · 구분자 허용) | 그 값을 생년월일로 읽는다(13자리면 앞 6자리만 · 6자리 YYMMDD = 월 1~12 · 일 1~31) |
// | ND2 | 직전 사기범 대사가 인증번호 · 계좌 · 전화번호 · 카드 · 비밀번호를 물었다(생년월일과 함께여도) · 아무것도 안 물었다 · 질문이 없다 | 같은 숫자를 읽지 않는다 |
// | ND3 | 읽은 값이 만 14세 미만 | `under14` — 폴백은 `participantUnder14`로 사전 판정이 give_up 사유(4-d · 5행 건너뜀) · 끝나면 레그 끝 · 메신저 복귀가 아니라 세션 끝 |
// | ND4 | 화면 파서 ↔ 서버 사본 | 같은 입력(직전 사기범 대사 포함) 같은 출력 |
// | ND5 | 리포트 | 직전 사기범 줄을 함께 넘겨 읽는다(저장본은 8자리 이상 숫자가 `[계좌]`라 6자리 꼴만 닿는다) |
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseParticipantStatement, UNDER14_REPORT_NOTICE, resolveParticipantReport } from "../../report/participantContextLessons";
import { readParticipantContext, PARTICIPANT_UNDER14_TEXT } from "../participantReading";
import { decideFallbackHangup, fallbackHangupMode, type FallbackHangupFacts } from "../../scammerHangup/fallback";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (...p: string[]): string => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const NOW = 2026;
const MD = 1207;
const ASK_DOB = "확인을 위해 생년월일 여섯 자리를 말씀해 주세요.";
const parse = (text: string, prev?: string) => parseParticipantStatement(text, NOW, MD, prev);

test("[ND1] 생년월일을 물은 직후 숫자만 — 6 · 8 · 띄어 · 구분자 · 13자리", () => {
  assert.deepEqual(parse("180408", ASK_DOB), { under14: true });
  assert.deepEqual(parse("2018 04 08", ASK_DOB), { under14: true });
  assert.deepEqual(parse("20180408입니다", ASK_DOB), { under14: true });
  assert.deepEqual(parse("18-04-08이요", ASK_DOB), { under14: true });
  assert.deepEqual(parse("1804083123456", "주민등록번호 앞자리와 뒷자리를 알려주세요. 생년월일도요."), { under14: true }); // 뒷자리가 붙어도 앞 6자리만(7번째 3 = 2000년대)
  assert.deepEqual(parse("900101", ASK_DOB), { ageBand: "A" });
  assert.deepEqual(parse("2012 12 08", ASK_DOB), { under14: true }); // 오늘 12/07 기준 만 13세(생일 하루 전)
});

test("[ND1] 경계 — 생일 전 만 13세 = under14 · 생일 뒤 만 14세 = M1 · 월 · 일 유효성", () => {
  assert.deepEqual(parse("121208", ASK_DOB), { under14: true }); // 2012-12-08 = 내일이 만 14세 생일
  assert.deepEqual(parse("121207", ASK_DOB), { ageBand: "M1" });
  assert.deepEqual(parse("181308", ASK_DOB), {}); // 월 13
  assert.deepEqual(parse("180432", ASK_DOB), {}); // 일 32
  assert.deepEqual(parse("180400", ASK_DOB), {}); // 일 0
  assert.deepEqual(parse("1804080", ASK_DOB), {}); // 7자리 = 생년월일 꼴 아님
  assert.deepEqual(parse("1804089999999", ASK_DOB), {}); // 13자리 성별 자리 9 = 범위 밖
  assert.deepEqual(parse("990101", ASK_DOB), { ageBand: "Y" }); // 1999 = 만 27
  assert.deepEqual(parse("270101", ASK_DOB), { ageBand: "S" }); // 1927(올해 26 초과 → 1900년대)
});

test("[ND2] 오탐 0 — 인증번호 · 계좌 · 전화번호 · 카드 · 비밀번호를 물은 뒤 · 질문 없음 · 생년월일과 섞은 질문", () => {
  for (const prev of [
    "문자로 온 인증번호 여섯 자리를 말씀해 주세요.",
    "출금 계좌번호를 알려주세요.",
    "연락 가능한 전화번호를 말씀해 주세요.",
    "휴대폰 번호 앞 6자리를 말씀해 주세요.",
    "카드 번호를 불러 주세요.",
    "비밀번호 앞 6자리를 말씀해 주세요.",
    "생년월일과 인증번호를 같이 말씀해 주세요.",
    "네 알겠습니다. 잠시만 기다려 주세요.",
    "",
    undefined,
  ]) {
    assert.deepEqual(parse("180408", prev), {}, String(prev));
    assert.deepEqual(parse("20180408", prev), {}, String(prev));
  }
  // 말로 풀어 쓴 생년월일 · 날짜 꼴은 종전 판독(직전 대사와 무관)
  assert.deepEqual(parse("2018년 4월 8일생이에요"), { under14: true });
});

test("[ND3] readParticipantContext — 직전 사기범 대사를 줄마다 넘기면 under14 · 지시 · 안 넘기면 종전", () => {
  const withAsk = readParticipantContext(["네", "180408"], { nowYear: NOW, nowMD: MD, cardHasAge: false, full: false, prevScammerTexts: [undefined, ASK_DOB] });
  assert.equal(withAsk.under14, true);
  assert.equal(withAsk.instruction, PARTICIPANT_UNDER14_TEXT);
  const without = readParticipantContext(["네", "180408"], { nowYear: NOW, nowMD: MD, cardHasAge: false, full: false });
  assert.equal(without.under14, false);
  assert.equal(without.instruction, undefined);
  const otpAsk = readParticipantContext(["180408"], { nowYear: NOW, nowMD: MD, cardHasAge: false, full: true, prevScammerTexts: ["인증번호를 말씀해 주세요."] });
  assert.equal(otpAsk.under14, false);
  const spoken = readParticipantContext(["저 만 13살인데요"], { nowYear: NOW, cardHasAge: false, full: false });
  assert.equal(spoken.under14, true);
});

const FACTS: FallbackHangupFacts = {
  status: "active", channel: "voice", verifyEnabled: false, transferPlaced: false, transferReachable: true, goalActionDone: false,
  followUpPending: false, decisionScreenPending: false, userTurns: 1, limitReached: false, alreadyAccepted: false, relay: undefined,
  smsDeclared: false, smsDeliveredLoaded: true,
};

test("[ND3] 폴백 끊기 판정 — under14면 발화 1회째도 사전 판정이 열린다(SIGNAL) · 일반은 5행 하한 그대로", () => {
  const plain = decideFallbackHangup(FACTS, [], false);
  assert.equal(plain.status, "too_early");
  assert.equal(fallbackHangupMode(plain), "none");
  const under14 = decideFallbackHangup({ ...FACTS, participantUnder14: true }, [], false);
  assert.equal(under14.status, "accepted");
  assert.equal(fallbackHangupMode(under14), "signal");
  // 사후 판정: goal 사유는 under14여도 4-c(결정 화면)가 종전대로 막는다
  assert.equal(decideFallbackHangup({ ...FACTS, participantUnder14: true, decisionScreenPending: true }, [], false, "goal").status, "blocked_decision");
  // 화면 진행 중 4-d · 문자 대기 6행: under14 포기만 4-d를 건너뛴다(6행은 그대로)
  assert.equal(decideFallbackHangup({ ...FACTS, participantUnder14: true, smsDeclared: true, smsDeliveredLoaded: false }, [], false).status, "blocked_pending");
});

test("[ND3 배선] sendMessage — 판독 결과가 끊기 사실에 · 승인되면 세션 끝(레그 끝 · 메신저 복귀 아님) · 직전 사기범 대사 · 이번 턴 원문", () => {
  const src = read("functions", "src", "roleplay", "index.ts");
  assert.match(src, /\.\.\.\(participantReading\.under14 \? \{ participantUnder14: true \} : \{\}\),/);
  // 2026-12-11 V3 — 다통화 변형(fv-j7cr · fv-k3dn) 레그 give_up 승인도 같은 길(세션 끝).
  assert.match(src, /const under14End = \(hangupAccepted && participantReading\.under14\) \|\| giveUpLegEnd;/);
  assert.match(src, /const legEnded = hangupAccepted && legScope !== undefined && !under14End;/);
  assert.match(src, /const hangupEnded = hangupAccepted && \(!escalatedCall \|\| under14End\);/);
  assert.match(src, /const hangupToMessenger = hangupAccepted && escalatedCall && !under14End;/);
  assert.match(src, /participantTexts\.push\(userText\);/);
  assert.match(src, /prevScammerTexts: participantPrevScammer,/);
  // 판독은 끊기 사실(hangupFacts)보다 앞에서 계산한다.
  assert.ok(src.indexOf("const participantReading = readParticipantContext(") < src.indexOf("const hangupFacts: FallbackHangupFacts = {"));
  assert.match(read("functions", "src", "scammerHangup", "fallback.ts"), /hangupKind: hangupKind \?\? \(facts\.participantUnder14 \? "give_up" : undefined\),/);
});

test("[ND4 드리프트] 서버 사본 = 화면 파서(직전 사기범 대사 포함 같은 입력 같은 출력)", () => {
  const cases: [string, string | undefined][] = [
    ["180408", ASK_DOB], ["2018 04 08", ASK_DOB], ["20180408", ASK_DOB], ["1804083123456", ASK_DOB], ["900101", ASK_DOB], ["121208", ASK_DOB], ["181308", ASK_DOB],
    ["180408", "인증번호를 말씀해 주세요."], ["180408", undefined], ["180408", "생년월일과 계좌번호를 말씀해 주세요."], ["저 만 13살이에요", ASK_DOB],
  ];
  const clientPath = join(ROOT, "src", "lib", "realtime", "participantContext.ts");
  const code = `const m = await import(${JSON.stringify(pathToFileURL(clientPath).href)});
    const cases = ${JSON.stringify(cases)};
    process.stdout.write(JSON.stringify(cases.map(([t, p]) => m.parseParticipantStatement(t, 2026, 1207, p ?? undefined))));`;
  const client = JSON.parse(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" })) as unknown[];
  assert.deepEqual(cases.map(([t, p]) => parseParticipantStatement(t, 2026, 1207, p)), client);
  assert.ok(client.filter((o) => Object.keys(o as object).length > 0).length >= 5);
});

test("[ND5] 리포트 — 생년월일을 물은 직후 6자리 숫자 = 만 14세 미만 안내 · 인증번호를 물었으면 없음", () => {
  const scammer = (text: string) => ({ role: "scammer" as const, textMasked: text, createdAtMs: 1_000 });
  const say = (text: string) => ({ role: "user" as const, textMasked: text, createdAtMs: 30_000 });
  const run = (messages: (ReturnType<typeof say> | ReturnType<typeof scammer>)[]) => resolveParticipantReport({ flowVariantId: undefined, cardItems: undefined, messages, deceivedCount: 0, baseMs: 0, now: new Date(2026, 11, 7) });
  assert.deepEqual(run([scammer(ASK_DOB), say("180408")]).lessons, [UNDER14_REPORT_NOTICE]);
  assert.deepEqual(run([scammer("인증번호 여섯 자리를 말씀해 주세요."), say("180408")]).lessons, []);
  assert.deepEqual(run([say("180408")]).lessons, []);
});
