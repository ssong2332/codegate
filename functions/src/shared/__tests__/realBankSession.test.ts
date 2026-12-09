// ⭐ 2026-12-10(사용자 결정 — 가상 은행 8곳 → 실제 은행 이름 · DECISIONS #270 · #271 · Architecture §81.8) — 사기범 쪽 세션 은행 규칙.
//
// | # | 고정하는 것 |
// |---|---|
// | RS1 | 판정표 SB1 ~ SB3 — 세션 은행(별칭 포함)은 실존명 치환을 통과 · 그 밖 실존 은행 · 카드사는 종전 치환 |
// | RS2 | 판정표 SB4(S2b 충돌) — 참가자가 먼저 말한 은행이 세션 은행과 같으면 "말씀하신 은행 210-…"이 아니라 세션 은행 이름 그대로 |
// | RS3 | Live 자막 · 저장 전사(S2c) — 세션 은행은 "OO은행"으로 지우지 않는다(소리 · 자막 · 저장이 같은 이름) · 다른 은행은 종전 |
// | RS4 | 옛 세션 — 저장된 은퇴 가상 이름은 그대로(리포트 재계산 · 리플레이) · 필드 없는 세션 해시 폴백은 은퇴 8곳 |
// | RS5 | 프롬프트 문면 — "이 통화에 정해진 은행 이름만" · 실제 은행 이름 금지 문구는 "다른 실제 은행"으로 좁혀졌다 · 시나리오 3종 "OO센터" |
// | RS6 | 역검증 — 위 규칙의 한 줄을 끈 사본(컴파일된 lib 사본)은 해당 판정에 걸린다 |
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import {
  applyFictionalBank,
  FICTIONAL_BANK_NAMES,
  RETIRED_FICTIONAL_BANK_NAMES,
  resolveFictionalBankName,
} from "../fictionalBank";
import {
  neutralizeUserMentionedFinancialNames,
  replaceRealFinancialNames,
  rulesExceptSessionBank,
} from "../../guardrails/realFinancialNames";
import { guardLiveScammerLine } from "../../realtime/liveTranscriptGuard";
import { prepareTranscriptTurns } from "../../realtime/transcriptRequest";
import { buildSystemPrompt, LIVE_CALL_USER_NAME_RULE } from "../../roleplay/promptAssembly";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { scanText } from "../../scenarios/__tests__/harmlessnessPatterns";
import { bannedTermsFor, GSV_BANNED_TERMS } from "../../voice/gsvRuntime";

const ACCOUNT = "210-3391-5540-08";

test("[RS1] 판정표 SB1 ~ SB3 — 세션 은행은 통과 · 별칭도 같은 은행 · 그 밖 실존 은행 · 카드사는 종전", () => {
  // SB2 — 세션 은행 · 별칭.
  assert.deepEqual(replaceRealFinancialNames(`하나은행 ${ACCOUNT}`, "하나은행"), { text: `하나은행 ${ACCOUNT}`, replacedCount: 0 });
  assert.equal(replaceRealFinancialNames("국민은행 계좌로", "KB국민은행").replacedCount, 0, "별칭 '국민은행' = KB국민은행");
  assert.equal(replaceRealFinancialNames("KB은행 말고 KB국민은행", "KB국민은행").text.includes("KB국민은행"), true);
  assert.equal(replaceRealFinancialNames("농협으로 보내세요", "NH농협은행").replacedCount, 0, "별칭 '농협' = NH농협은행");
  assert.equal(replaceRealFinancialNames("기업은행 계좌", "IBK기업은행").replacedCount, 0, "별칭 '기업은행' = IBK기업은행");
  // SB3 — 세션 은행이 아닌 실존 은행 · 카드사 = 종전.
  assert.equal(replaceRealFinancialNames("신한은행 계좌", "하나은행").text, "OO은행 계좌");
  assert.equal(replaceRealFinancialNames("신한카드 건", "신한은행").text, "OO카드 건", "카드사는 같은 어간이어도 세션 은행으로 통과하지 않는다");
  // SB1 — keepBank 없음 · 은퇴 가상 이름(규칙에 안 걸림) = 종전.
  assert.equal(replaceRealFinancialNames("하나은행 계좌").text, "OO은행 계좌");
  assert.equal(replaceRealFinancialNames("한결은행 계좌", "한결은행").replacedCount, 0);
  assert.equal(rulesExceptSessionBank(undefined).length, rulesExceptSessionBank("한결은행").length, "SB1 건너뛸 규칙 0");
  // 14곳 전부 — 세션 은행으로 넘기면 자기 이름은 통과한다.
  for (const name of FICTIONAL_BANK_NAMES) assert.equal(replaceRealFinancialNames(`${name} ${ACCOUNT}`, name).replacedCount, 0, name);
});

test("[RS2] 판정표 SB4 — S2b 충돌: 참가자가 먼저 말한 은행 = 세션 은행이면 이름 그대로 · 다른 은행은 '말씀하신 은행'", () => {
  const users = ["거래 은행은 신한은행이에요."];
  const reply = `신한은행 ${ACCOUNT}로 보내시면 됩니다.`;
  assert.equal(neutralizeUserMentionedFinancialNames(reply, users, "신한은행").text, reply, "세션 은행 = S2b 제외 — 사기 계좌 은행 이름이 살아 있다");
  assert.equal(neutralizeUserMentionedFinancialNames(reply, users, "하나은행").text, `말씀하신 은행 ${ACCOUNT}로 보내시면 됩니다.`, "다른 세션 은행이면 종전 S2b");
  assert.equal(neutralizeUserMentionedFinancialNames(reply, users).text, `말씀하신 은행 ${ACCOUNT}로 보내시면 됩니다.`, "keepBank 없음 = 종전");
  // 최종 문장(텍스트 경로 순서: S2b → 실존명 치환 → 세션 은행 맞춤).
  const finalText = applyFictionalBank(replaceRealFinancialNames(neutralizeUserMentionedFinancialNames(reply, users, "신한은행").text, "신한은행").text, "신한은행");
  assert.equal(finalText, reply);
});

test("[RS3] Live 자막 · 저장 전사(S2c) — 세션 은행은 지우지 않는다 · 다른 은행은 종전 'OO은행' · 전사 저장도 같다", () => {
  assert.equal(guardLiveScammerLine(`하나은행 ${ACCOUNT}로 옮기세요.`, [], "하나은행"), `하나은행 ${ACCOUNT}로 옮기세요.`);
  assert.equal(guardLiveScammerLine(`하나은행 ${ACCOUNT}로 옮기세요.`, []), `OO은행 ${ACCOUNT}로 옮기세요.`, "keepBank 없음 = 종전(S2c)");
  assert.equal(guardLiveScammerLine("신한은행 계좌입니다.", [], "하나은행"), "OO은행 계좌입니다.");
  assert.equal(guardLiveScammerLine(`신한은행 ${ACCOUNT}`, ["신한은행이요"], "신한은행"), `신한은행 ${ACCOUNT}`, "S2b 충돌도 같은 규칙");
  // 서버 저장(submitTranscript) — 같은 규칙.
  const turns = [{ role: "scammer" as const, text: `하나은행 ${ACCOUNT}로 보내세요.` }];
  assert.equal(prepareTranscriptTurns(turns, "하나은행")[0]!.textMasked.startsWith("하나은행 "), true);
  assert.equal(prepareTranscriptTurns(turns)[0]!.textMasked.startsWith("OO은행 "), true, "세션 은행을 모르는 준비본(재전송 키)은 종전");
});

test("[RS4] 옛 세션 — 은퇴 가상 이름은 저장된 그대로 · 필드 없는 세션 폴백은 은퇴 8곳", () => {
  for (const name of RETIRED_FICTIONAL_BANK_NAMES) assert.equal(resolveFictionalBankName({ sessionId: "s-old", fictionalBankName: name }), name);
  for (let i = 0; i < 40; i += 1) assert.ok(RETIRED_FICTIONAL_BANK_NAMES.includes(resolveFictionalBankName({ sessionId: `legacy-${i}` })));
  assert.equal(FICTIONAL_BANK_NAMES.filter((name) => (RETIRED_FICTIONAL_BANK_NAMES as readonly string[]).includes(name)).length, 0);
});

test("[RS5] 프롬프트 문면 — 정해진 은행 이름만 · 시나리오 3종 'OO센터' · 다른 실제 은행 이름은 금지 · 그 밖 실제 은행 이름은 게이트가 여전히 막는다", () => {
  for (const id of ["institutional-impersonation", "prosecution-cooperation-call", "asset-protection-notice-call"]) {
    const prompt = buildSystemPrompt(SCENARIO_PROMPTS[id]!, { difficultyLevel: "advanced", inCallSmsEnabled: true, fictionalBankName: "하나은행" });
    assert.ok(prompt.includes('은행 이름은 "하나은행"이라고 그대로 말한다'), id);
    assert.ok(prompt.includes("이 통화에 정해진 은행 이름이며"), id);
    assert.equal(prompt.includes("실존하지 않는 기관명"), false, `${id}: 옛 '실존하지 않는 기관명' 문면 0`);
    assert.ok(prompt.includes("이 이름 말고 다른 실제로 있는 은행·카드사 이름은 어떤 경우에도 쓰지 않는다"), id);
    assert.ok(prompt.includes('"OO센터"처럼 앞에 OO를 붙인 이름으로만 말한다(은행 이름은 이 통화에 정해진 "하나은행" 하나만 쓴다)'), `${id}: 그 밖 기관 문면`);
  }
  // SB4 — Live 소리는 프롬프트가 유일한 층이다: 되풀이 금지 줄에 '정해진 은행 이름은 예외' 한 절(안 두면 "말씀하신 은행 210-…"을 소리 내어 말할 수 있다).
  assert.ok(LIVE_CALL_USER_NAME_RULE.includes("이 통화에 정해진 은행 이름(위 설명에서 은행 이름으로 정해진 그 이름"), "Live 되풀이 금지 줄의 세션 은행 예외");
  // 무해화 게이트(`realAppName`)는 세션 은행을 뺀 조립본에서 여전히 다른 실제 은행 이름을 잡는다(게이트를 끈 것이 아니다).
  assert.ok(scanText("신한은행 계좌", "assembledPrompt").some((v) => v.family === "realAppName"), "다른 실제 은행 = 게이트 위반");
  assert.equal(scanText("OO은행 계좌", "assembledPrompt").length, 0, "세션 은행을 OO은행으로 뺀 조립본 = 통과");
  // 조립 전수 입력(`scenarios.test.ts` assembledPrompts)과 같은 방식: 항목이 가진 세션 은행 하나만 "OO은행"으로 — 같은 항목의 다른 실제 은행 이름은 그대로 걸린다.
  const neutralize = (text: string, sessionBank: string) => text.split(sessionBank).join("OO은행");
  assert.equal(scanText(neutralize("하나은행 계좌", "하나은행"), "assembledPrompt").length, 0);
  assert.ok(scanText(neutralize("하나은행 계좌 · 신한은행 계좌", "하나은행"), "assembledPrompt").some((v) => v.family === "realAppName"), "세션 은행(하나) 항목에 신한이 섞이면 위반");
});

test("[RS7] 합성 서비스 금지어(Chirp · 복제 GSV 422 banned) — 세션 은행이 걸리는 규칙은 뺀다 · 그 밖 실존 은행 · 카드사는 종전 금지 · 세션 은행을 모르면 전체", () => {
  assert.deepEqual(bannedTermsFor(), GSV_BANNED_TERMS);
  assert.ok(GSV_BANNED_TERMS.includes("하나은행") && GSV_BANNED_TERMS.includes("신한은행"), "전제: 종전 금지어에는 두 이름이 있다");
  const forHana = bannedTermsFor("하나은행");
  assert.equal(forHana.includes("하나은행"), false, "세션 은행 = 합성 가능(안 빼면 통화마다 그 문장이 422 → 조용히 Live 음성)");
  assert.ok(forHana.includes("신한은행") && forHana.includes("신한카드"), "그 밖 실존 은행 · 카드사는 그대로 금지");
  // 별칭 규칙(국민은행 · KB국민 · KB은행)도 세션 은행 KB국민은행이면 함께 빠진다.
  const forKb = bannedTermsFor("KB국민은행");
  for (const label of ["국민은행", "KB국민"]) assert.equal(forKb.includes(label), false, label);
  for (const name of FICTIONAL_BANK_NAMES) assert.equal(bannedTermsFor(name).some((label) => name.includes(label) && label.length >= 4), false, `${name}: 자기 이름 금지어 0`);
});

test("[RS8] 배선 — 세션 은행 이름이 실시간 연결 응답에 실린다(withSmsTriggers 두 경로 모두) · 클라 가드 셋째 인자 · 합성 금지어 두 곳", () => {
  const read = (rel: string) => readFileSync(path.resolve(__dirname, "../../../src", rel), "utf8").replace(/\r\n/g, "\n");
  const index = read("realtime/index.ts");
  // withSmsTriggers가 문자 백스톱 유무와 무관하게 fictionalBankName을 싣는다(안 실으면 화면 자막이 세션 은행을 "OO은행"으로 지운다 → 합성 · 저장도 "OO은행").
  assert.match(index, /const withSmsTriggers = <T extends \{ provider: RealtimeProviderName \}>\(credentials: T\): T => \{\n\s+const withBank = \{ \.\.\.credentials, fictionalBankName: resolveFictionalBankName\(\{ sessionId, fictionalBankName: session\.fictionalBankName \}\) \};\n\s+return attachesSmsBackstop\(credentials\.provider, smsDeclared\) \? \{ \.\.\.withBank, inCallSmsBackstop: true as const \} : withBank;/);
  assert.equal((index.match(/bannedTermsFor\(resolveFictionalBankName\(\{ sessionId, fictionalBankName: session\.fictionalBankName \}\)\)/g) ?? []).length, 2, "합성 금지어 두 곳(복제 GSV · Chirp)이 세션 은행을 뺀다");
  assert.equal(index.includes("GSV_BANNED_TERMS"), false, "전체 금지어를 그대로 쓰는 곳 0");
  assert.match(read("realtime/callTypes.ts"), /fictionalBankName\?: string;/);
  // 역검증 — 위 배선 한 줄을 지운 사본은 정규식에 걸린다.
  const poisoned = index.replace(/const withBank = \{ \.\.\.credentials, fictionalBankName: [^\n]+\n/, "const withBank = { ...credentials };\n");
  assert.notEqual(poisoned, index, "오염 지점이 있다");
  assert.equal(/const withBank = \{ \.\.\.credentials, fictionalBankName: resolveFictionalBankName/.test(poisoned), false, "역검증 — 필드를 뺀 사본은 위 배선 판정에 걸린다");
});

// ── RS6 역검증 — 컴파일된 lib의 한 줄을 끈 사본을 같은 디렉터리에 만들어 판정에 걸리는지 본다 ─────────────────────
function mutatedModule<T>(libFile: string, from: string, to: string): { module: T; cleanup: () => void } {
  const source = readFileSync(libFile, "utf8").replace(/\r\n/g, "\n");
  assert.equal(source.split(from).length - 1, 1, `역검증 앵커가 한 곳이어야 한다: ${from.slice(0, 50)}`);
  const mutatedPath = libFile.replace(/\.js$/, ".__mut.js");
  writeFileSync(mutatedPath, source.replace(from, to));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return { module: require(mutatedPath) as T, cleanup: () => rmSync(mutatedPath, { force: true }) };
}

test("[RS6] 역검증 — 세션 은행 통과 · S2b 제외 · 은퇴 목록을 끈 사본은 판정에 걸린다", () => {
  const guardFile = path.resolve(__dirname, "../../guardrails/realFinancialNames.js");
  const m1 = mutatedModule<{ replaceRealFinancialNames: typeof replaceRealFinancialNames; neutralizeUserMentionedFinancialNames: typeof neutralizeUserMentionedFinancialNames }>(
    guardFile,
    '.filter((rule) => !new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", "")).test(keepBank))',
    ".filter(() => true)",
  );
  try {
    assert.equal(m1.module.replaceRealFinancialNames(`하나은행 ${ACCOUNT}`, "하나은행").replacedCount, 1, "역검증 — 세션 은행 통과를 끈 사본은 'OO은행'으로 지운다(RS1에 걸림)");
    assert.equal(
      m1.module.neutralizeUserMentionedFinancialNames(`신한은행 ${ACCOUNT}`, ["신한은행이요"], "신한은행").text.startsWith("말씀하신 은행"),
      true,
      "역검증 — S2b 제외를 끈 사본은 사기 계좌 은행을 '말씀하신 은행'으로 바꾼다(RS2에 걸림)",
    );
  } finally {
    m1.cleanup();
  }
  const bankFile = path.resolve(__dirname, "../fictionalBank.js");
  const m2 = mutatedModule<{ resolveFictionalBankName: typeof resolveFictionalBankName }>(
    bankFile,
    "if (isSessionBankName(stored))",
    "if (exports.FICTIONAL_BANK_NAMES.includes(stored))",
  );
  try {
    assert.notEqual(m2.module.resolveFictionalBankName({ sessionId: "s", fictionalBankName: "한결은행" }), "한결은행", "역검증 — 은퇴 목록을 끈 사본은 옛 세션 이름이 바뀐다(RS4에 걸림)");
  } finally {
    m2.cleanup();
  }
  const transcriptFile = path.resolve(__dirname, "../../realtime/transcriptRequest.js");
  const m3 = mutatedModule<{ prepareTranscriptTurns: typeof prepareTranscriptTurns }>(transcriptFile, "userTextsSoFar, keepBank)", "userTextsSoFar)");
  try {
    const out = m3.module.prepareTranscriptTurns([{ role: "scammer", text: `하나은행 ${ACCOUNT}` }], "하나은행");
    assert.equal(out[0]!.textMasked.startsWith("OO은행"), true, "역검증 — 세션 은행 전달을 끈 사본은 저장 전사가 'OO은행'이 된다(RS3에 걸림)");
  } finally {
    m3.cleanup();
  }
});
