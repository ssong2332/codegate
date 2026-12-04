// 2026-12-04 기관 사칭 실기 신고(금 구매형 g2ld · C6 후속 통화) 수정 — 서버 쪽 재현 시험(사용자 결정 A · D · E · G).
// A 판정표 SI(`flowVariants.ts` `withStaffIdentity`) · D 판정표 AK(`smsAmount.ts` `accountAskLine`) ·
// E 통화별 선언 목적 + 판정표 CL5′(`smsGate.ts` `claimTargetsUndeclared`) · G 끊기 승인 마무리 문장 형식(`scammerHangup/guidance.ts`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { findFlowVariant, resolveSessionScenarioPrompt, withStaffIdentity } from "../flowVariants";
import { ACCOUNT_ASK_LINE, ACCOUNT_ASK_MARK, accountAskLine, MY_ACCOUNT_LANDINGS } from "../smsAmount";
import { IN_CALL_SMS } from "../inCallSms";
import { CUSTODY_STAFF_NAME } from "../fictionalNames";
import {
  claimTargetsUndeclared,
  resolveDeclaredSms,
  sessionDeclaredSmsPurposes,
  SMS_CLAIM_UNDECLARED,
} from "../../inCallSms/smsGate";
import { SCAMMER_HANGUP_ACCEPTED_GUIDANCE } from "../../scammerHangup/guidance";

const C6_VARIANTS = ["fv-g2ld", "fv-q7cn", "fv-k9ra", "fv-t8ga", "fv-r4hc"] as const;
const PRIOR_NAMES = ["정하람", "윤서진", "권도하"];
const legPrompt = (id: string, leg: number) => {
  const v = findFlowVariant(id)!;
  return resolveSessionScenarioPrompt(v.scenarioId, id, leg)!.personaPrompt;
};
const src = (rel: string) => readFileSync(path.join(__dirname, "..", "..", "..", "src", rel), "utf8").replace(/\r\n/g, "\n");

test("[A 재현] 후속 통화(담당 직원) 페르소나에 앞 통화 인물 이름 0 · 가상 이름 백지안 · 이름 규칙도 그 사람", () => {
  for (const id of C6_VARIANTS) {
    const p1 = legPrompt(id, 1);
    for (const name of PRIOR_NAMES) assert.ok(!p1.includes(name), `${id}: 후속 통화에 앞 통화 인물 '${name}'`);
    assert.ok(p1.includes(CUSTODY_STAFF_NAME), `${id}: 담당 직원 이름 없음`);
    assert.ok(p1.includes("[이번 통화의 인물]"), id);
    // 통화 1은 그대로(앞 인물 이름 · 담당 직원 이름 0).
    const p0 = legPrompt(id, 0);
    assert.ok(!p0.includes(CUSTODY_STAFF_NAME), `${id}: 통화 1에 담당 직원 이름`);
  }
  // 이름 규칙 줄이 있는 페르소나는 그 줄이 담당 직원으로 바뀐다(SI2).
  assert.match(legPrompt("fv-g2ld", 1), new RegExp(`소속과 이름을 밝힐 때는 "자산 보관 담당 ${CUSTODY_STAFF_NAME}"이라고만 말하고 바꾸지 않는다\\.`));
  assert.ok(legPrompt("fv-g2ld", 0).includes("정하람"), "통화 1의 수사관 이름은 그대로");
});

test("[A 판정표 SI] SI1 부재 = 그대로 · SI2 이름 규칙 교체 · SI3 남은 이름 교체 · SI4 블록", () => {
  const persona = '소속과 이름을 밝힐 때는 "OO지검 정하람 수사관"이라고만 말하고 바꾸지 않는다. 정하람은 침착하다.';
  assert.equal(withStaffIdentity(persona, undefined), persona); // SI1
  const out = withStaffIdentity(persona, { name: "백지안", role: "자산 보관 담당" });
  assert.ok(out.startsWith('소속과 이름을 밝힐 때는 "자산 보관 담당 백지안"이라고만 말하고 바꾸지 않는다.')); // SI2
  assert.ok(out.includes("백지안은 침착하다") && !out.includes("정하람")); // SI3
  assert.ok(out.includes("[이번 통화의 인물]")); // SI4
});

test("[D 재현 · 판정표 AK] 금 · 출금 · 이체 화면 문자를 보내는 통화에는 거래 은행 · 잔액 먼저 묻기 줄", () => {
  // g2ld 통화 1 = 금 거래소 문자(gold-buy) — 신고 판: 묻지 않고 문자를 보내 화면에 가상 은행이 떴다.
  for (const id of ["fv-g2ld", "fv-q7cn", "fv-k9ra", "fv-t8ga", "fv-r4hc"]) {
    const p0 = legPrompt(id, 0);
    assert.ok(p0.includes(ACCOUNT_ASK_LINE), `${id}: 통화 1 흐름 블록에 묻기 줄 없음`);
    assert.equal(p0.split(ACCOUNT_ASK_MARK).length - 1, 1, `${id}: 한 번만`);
  }
  // 묻기 줄은 문자 보내기 전 · 답이 없으면 조르지 않고 진행(가상 계좌 = 화면 종전 A4).
  assert.match(ACCOUNT_ASK_LINE, /문자를 보내기 전에/);
  assert.match(ACCOUNT_ASK_LINE, /거래 은행과 그 계좌 잔액/);
  assert.match(ACCOUNT_ASK_LINE, /다시 조르지 말고 그대로 진행한다/);
  // AK2 — C6 후속 통화(남은 예금 보관 계좌 · 자기 질문이 따로 있다) · 바이트 고정 변형(fv-6s5p) · 그런 화면 없는 변형 = 없음.
  for (const id of C6_VARIANTS) assert.ok(!legPrompt(id, 1).includes(ACCOUNT_ASK_MARK), `${id} 레그 1`);
  assert.equal(accountAskLine(findFlowVariant("fv-6s5p")!), undefined);
  assert.equal(accountAskLine(findFlowVariant("fv-akj5")!), undefined);
  // 대상 화면 id 오타 0 — 전부 카탈로그 문자 링크에 실재.
  const landings = new Set(Object.values(IN_CALL_SMS).flat().map((i) => i.fakeLandingId));
  for (const id of MY_ACCOUNT_LANDINGS) assert.ok(landings.has(id), id);
});

test("[E 재현] 후속 통화(레그 1)의 Live 선언 목적 = 이 통화 문자(보관 계좌)만 · 인증번호(identity) 0", () => {
  const v = findFlowVariant("fv-g2ld")!;
  // 신고 판: 담당 직원이 "인증번호를 바로 발송해 드렸습니다" — 그 통화가 선언한 문자는 보관 계좌 하나뿐이었다.
  const leg1Declared = resolveDeclaredSms(v.scenarioId, "fv-g2ld", { relay: { legIndex: 1, legStartUserTurns: [0, 14] } }).declared;
  assert.deepEqual([...new Set(leg1Declared.map((s) => s.purpose))], ["transfer"]);
  assert.deepEqual(sessionDeclaredSmsPurposes(v.scenarioId, "fv-g2ld", 1), ["transfer"]);
  // 부재 = 종전(변형 전체 — 폴백 · 오프닝).
  assert.deepEqual(sessionDeclaredSmsPurposes(v.scenarioId, "fv-g2ld"), ["identity", "transfer"]);
  // 범위 밖 통화 번호 = 마지막 통화(발송 판정 `currentLegIndex`와 같다).
  assert.deepEqual(sessionDeclaredSmsPurposes(v.scenarioId, "fv-g2ld", 7), ["transfer"]);
  // 다통화가 아닌 변형은 legIndex를 읽지 않는다.
  const plain = findFlowVariant("fv-akj5")!;
  assert.deepEqual(sessionDeclaredSmsPurposes(plain.scenarioId, "fv-akj5", 3), sessionDeclaredSmsPurposes(plain.scenarioId, "fv-akj5"));
  // Live 지시문 배선 — 통화 번호를 넘긴다.
  assert.match(src("realtime/geminiProvider.ts"), /sessionDeclaredSmsPurposes\(input\.scenarioId, input\.flowVariantId, input\.callLeg\?\.legIndex\)/);
});

test("[E 판정표 CL5′] 주장 대상이 모두 이 통화 선언 밖 = 정정 1줄 · 선언 안 · 판정 불가 = 없음", () => {
  const v = findFlowVariant("fv-g2ld")!;
  const leg1 = resolveDeclaredSms(v.scenarioId, "fv-g2ld", { relay: { legIndex: 1, legStartUserTurns: [0, 14] } }).declared;
  assert.equal(claimTargetsUndeclared(["identity"], leg1), true);
  assert.equal(claimTargetsUndeclared(["transfer"], leg1), false);
  assert.equal(claimTargetsUndeclared(["identity", "transfer"], leg1), false);
  assert.equal(claimTargetsUndeclared([], leg1), false);
  assert.equal(claimTargetsUndeclared(undefined, leg1), false);
  assert.ok(SMS_CLAIM_UNDECLARED.startsWith("(") && SMS_CLAIM_UNDECLARED.includes("보내지 않았"));
  assert.ok(!/["“”]/.test(SMS_CLAIM_UNDECLARED), "따옴표 대사 예시 0");
  // 배선 — 백스톱 응답에 실린다.
  const index = src("inCallSms/index.ts");
  assert.match(index, /claimTargetsUndeclared\(request\.data\?\.smsClaimedPurposes, declared\)\) claimUndeclared = true;/);
  assert.match(index, /claimUndeclared \? \{ claimUndeclaredInstruction: SMS_CLAIM_UNDECLARED \}/);
});

test("[G 재현] 끊기 승인 지시 = 마무리 한마디를 완결된 한 문장으로 · '기록했습니다' 같은 짧은 대답만 금지", () => {
  assert.match(SCAMMER_HANGUP_ACCEPTED_GUIDANCE, /완결된 한 문장/);
  assert.match(SCAMMER_HANGUP_ACCEPTED_GUIDANCE, /'기록했습니다'/);
  assert.match(SCAMMER_HANGUP_ACCEPTED_GUIDANCE, /짧은 대답만으로 끝내지 않는다/);
  assert.match(SCAMMER_HANGUP_ACCEPTED_GUIDANCE, /네 인물 말투 그대로/);
});
