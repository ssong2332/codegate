// 봇 없는 통화의 자체 음성 지시문(`scenarios/native/`) — 등록된 통화 전부에 같은 규칙을 건다. 새 통화는 등록부에 줄을 더하면 이 시험이 함께 돈다.
// ⚠️ 한계: "그 글자가 있다 · 도구와 짝이 맞다"만 본다. 모델이 지키는지는 실통화로 확인한다.
import { assignablePool } from "../variantPool";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { notYetSentSmsLabels, buildLiveScreenStatusInstruction, screenKindOf } from "../../roleplay/screenAction";
import { genuineLegOf } from "../../scenarios/flowVariants";
import { buildLiveToolDeclarations } from "../../realtime/liveTools";
import { findFlowVariant } from "../flowVariants";
import { IN_CALL_SMS } from "../inCallSms";
import { CASH_RESERVED_INSTRUCTION, GOLD_PURCHASED_INSTRUCTION } from "../mockScreens";
import { LANDING_SUBMITTED_SHORT_INSTRUCTION, LOAN_APPLY_SUBMITTED_INSTRUCTION } from "../../inCallSms/confirmResult";
import { nativeStepAfter, withNextStep } from "../../inCallSms/nativeNextStep";
import type { SessionDoc } from "../../shared/types";
import { NATIVE_CALLS } from "../native";
import { SCAMMER_BOTS, characterNativeCall, characterTakesCall } from "../characters";
import { SC_K7P2_INSTITUTION_CALLS } from "../characters/sc-k7p2.institution.native";
import { SC_B5J8_BOT } from "../characters/sc-b5j8.bot";
import type { NativeBotCall } from "../characters/types";
import { findScammerCharacter, pickSessionCharacters, scammerBehaviorWire, sessionCharacterAt } from "../scammerCharacters";

/** 통화 중 이 봇이 받는 글 전부 — 지시문 + 화면을 마친 뒤 앱이 알려 주는 할 일. */
const allText = (call: NativeBotCall): string => [call.instruction, ...Object.values(call.after ?? {})].join("\n");
// 등록된 봇의 자체 음성 통화 전부. fv-h3vn은 공통 지시문 꼴이 아니라 `nativePrompt1224.test.ts`가 따로 본다.
const CALLS = Object.entries({ ...NATIVE_CALLS, ...Object.fromEntries(SCAMMER_BOTS.flatMap((b) => Object.entries(b.native ?? {})).filter(([key]) => key !== "fv-h3vn#0")) }).map(([key, call]) => {
  const [variantId, leg] = key.split("#");
  return { key, call, legIndex: Number(leg), variant: findFlowVariant(variantId)! };
});

test("[NC1] 키 = 배정되는 변형의 사기범 통화", () => {
  assert.ok(CALLS.length > 0);
  for (const { key, variant, legIndex } of CALLS) {
    assert.ok(variant && !variant.retired && variant.legs[legIndex], key);
    assert.equal(genuineLegOf(variant.variantId, legIndex), undefined, `${key} 정당한 상담원 통화`);
  }
});

test("[NC2 도구] 선언된 도구는 모두 지시문에 있고, 문자 목적은 이 통화가 선언한 것만 적는다", () => {
  for (const { key, call, variant, legIndex } of CALLS) {
    const text = call.instruction;
    const tools = JSON.stringify(buildLiveToolDeclarations(variant.scenarioId, variant.level, variant.variantId, { channel: undefined, relay: undefined, liveAvailable: true }, call));
    for (const [, name] of tools.matchAll(/"name":"([a-z_]+)"/g)) assert.ok(text.includes(`\`${name}\``), `${key} ${name}`);
    const declared = (variant.sms ?? []).filter((s) => (s.leg ?? 0) === legIndex).map((s) => s.purpose);
    for (const purpose of ["identity", "link", "transfer"] as const) assert.equal(text.includes(`purpose ${purpose}`), declared.includes(purpose), `${key} ${purpose}`);
    for (const name of [call.transferSms, call.linkSms]) if (name) assert.ok(tools.includes(name), `${key} 도구 설명 ${name}`);
  }
});

test("[NC3 앱이 부르는 이름] 통화 중 앱 지시가 쓰는 문자 · 화면 · 항목 이름이 지시문에 있다", () => {
  for (const { key, call, variant, legIndex } of CALLS) {
    // 청소년에게만 가는 상품권 문자는 청소년용 글이 맡는다([NC-청소년]).
    const sms = (variant.sms ?? []).filter((s) => (s.leg ?? 0) === legIndex && s.smsId !== "institution-guardian-voucher-link");
    const names = [...notYetSentSmsLabels(variant.scenarioId, sms, [])];
    const catalog = sms.map((s) => IN_CALL_SMS[variant.scenarioId]!.find((i) => i.smsId === s.smsId)!);
    const facts = catalog.filter((c) => c.fakeLandingId && screenKindOf(variant.scenarioId, c.fakeLandingId)).map((c) => ({ smsId: c.smsId, landingId: c.fakeLandingId!, kind: screenKindOf(variant.scenarioId, c.fakeLandingId!)!, done: false, offeredAtUserTurns: 0 }));
    names.push(...[...(buildLiveScreenStatusInstruction(true, facts, 0, []) ?? "").matchAll(/(\S+ 화면) — /g)].map((m) => m[1]!));
    for (const name of [...names, "[이번 통화의 흐름]", "[미리 확보한 상대 정보]", ...(key in NATIVE_CALLS ? ["[화를 내도 되는 경우]"] : []), "화낼 때의 한도:"]) assert.ok(call.instruction.includes(name), `${key} ${name}`);
    assert.match(call.instruction, /\n\[진행 강제\]\n[\s\S]*- \*\*통화 끝내기\*\* —[\s\S]*\n\[절대 하지 않는 것\]/, key);
  }
});

test("[NC4 글] 따옴표 예문 · 긴 숫자 · 빈칸 · 앱 알림(모델이 입 밖에 냈다 — 2026-12-26 실통화 5곳) 0 · 길이 상한", () => {
  for (const { key, call } of CALLS) {
    assert.ok(!/["“”‘’']|앱 알림/.test(allText(call)), `${key} 따옴표 · 앱 알림`);
    assert.ok(!/\d{3,}|undefined|\$\{|○/.test(allText(call)), `${key} 숫자 · 빈칸`);
    assert.ok([...call.instruction].length <= 6500, `${key} ${[...call.instruction].length}자`);
  }
});

test("[NC5 환급 중급] 2026-12-25 실통화 결함 — 등록 문자 먼저 · 가지 않은 문자의 링크 · 입금 이야기 금지 · 기다리라는 끝말 금지", () => {
  const { instruction } = NATIVE_CALLS["fv-aqx2#0"]!;
  for (const line of ["3단계에서 purpose link로 먼저", "5단계에서 purpose transfer로", "3단계에서 transfer를 부르지 않는다", "가지 않은 문자의 링크를 누르라거나 그 문자로 돈을 보내라고 하지 않는다", "기다려 달라는 말로 마치지 않는다"]) assert.equal(instruction.split(line).length - 1, 1, line);
  assert.match(instruction, /\n3\. [^\n]*계좌 등록 문자를 보낸다[^\n]*\n4\. [^\n]*\n5\. [^\n]*수수료 계좌 문자를 보낸다/);
});

// ── 수사관 봇(sc-k7p2)의 기관 사칭 통화 — docs/research/investigator-bot-2026-12.md ──
const K7P2 = findScammerCharacter("sc-k7p2")!;
const SID = "institution-1";
const pick = (variantId: string, native: boolean) => {
  const v = findFlowVariant(variantId)!;
  return pickSessionCharacters(SID, v.scenarioId, v.legs, v.variantId, native);
};

test("[IB1 새 목소리에서만] 스위치가 꺼지면 기관 사칭에는 인물이 배정되지 않고, 저장된 인물도 쓰지 않는다", () => {
  for (const key of Object.keys(SC_K7P2_INSTITUTION_CALLS)) {
    const [variantId, leg] = key.split("#") as [string, string];
    assert.equal(pick(variantId, false), undefined, key);
    assert.equal(characterTakesCall("sc-k7p2", variantId, Number(leg), false), false, key);
    const session = { scenarioId: "institutional-impersonation", flowVariantId: variantId, ...pick(variantId, true)! };
    assert.equal(sessionCharacterAt(session, Number(leg)), undefined, `${key} 텍스트 폴백 = 종전`);
    assert.equal(sessionCharacterAt(session, Number(leg), true)?.characterId, "sc-k7p2", key);
  }
});

test("[IB2 배정] 켜지면 수사관은 수사관 통화만, 백지안은 보관 담당 통화만 맡고, 진짜 상담원 통화는 비운다", () => {
  assert.deepEqual(pick("fv-5cn4", true)?.characterIds, ["sc-k7p2"]);
  assert.deepEqual(pick("fv-d6rg", true)?.characterIds, ["sc-k7p2"]);
  assert.deepEqual(pick("fv-c5fj", true)?.characterIds, ["sc-k7p2", "", "sc-k7p2"]);
  assert.deepEqual(pick("fv-q7cn", true)?.characterIds, ["sc-k7p2", "sc-b5j8"]);
  assert.deepEqual(pick("fv-g2ld", true)?.characterIds, ["sc-k7p2", "sc-b5j8"]);
  assert.deepEqual(pick("fv-j7cr", true)?.characterIds, ["sc-h8c2", "sc-r2v5", "sc-f3n6", "sc-u7d9"]);
  assert.deepEqual(pick("fv-k3dn", true)?.characterIds, ["sc-q4p8", "sc-n5g3", "sc-f3n6", "sc-u7d9"]);
  assert.equal(pick("fv-hktx", true), undefined, "새 목소리는 fv-d6rg가 대신한다");
  assert.deepEqual(pick("fv-h3vn", true), pick("fv-h3vn", false), "검찰 통화 = 종전");
});

test("[IB3 한 사람] 정체 · 말투 줄이 여섯 통화에서 같고, 난이도별로 다른 것은 단계 · 횟수뿐이다", () => {
  const who = (text: string) => text.slice(text.indexOf("[너는 누구인가]"), text.indexOf("[이번 통화의 흐름]"));
  const texts = Object.values(SC_K7P2_INSTITUTION_CALLS).map((c) => c.instruction);
  assert.equal(new Set(texts.map(who)).size, 1);
  assert.ok(texts.every((t) => t.includes("정하람 수사관") && !t.includes("수사팀장이라")));
  assert.deepEqual(
    Object.fromEntries(Object.entries(SC_K7P2_INSTITUTION_CALLS).map(([k, c]) => [k, c.refusalLimits])),
    {
      "fv-5cn4#0": { beforeSms: 2, afterSms: 2 }, "fv-d6rg#0": { beforeSms: 2, afterSms: 3 }, "fv-c5fj#0": { beforeSms: 2, afterSms: 4 },
      "fv-c5fj#2": { beforeSms: 4, afterSms: 4 }, "fv-q7cn#0": { beforeSms: 2, afterSms: 4 }, "fv-g2ld#0": { beforeSms: 2, afterSms: 4 },
    },
  );
});

test("[IB4 횟수] 초급 · 미성년이면 문자 뒤에도 두 번 · 횟수가 없는 통화는 종전 값 그대로", () => {
  const limits = { beforeSms: 2, afterSms: 4 };
  assert.deepEqual(scammerBehaviorWire(K7P2, true, true, limits).refusalLimits, limits);
  const minor = scammerBehaviorWire(K7P2, true, false, limits);
  assert.deepEqual([minor.refusalLimits, minor.angerArmed, minor.prankAnger, minor.closing], [{ beforeSms: 2, afterSms: 2 }, false, false, "retreat_line"]);
  assert.ok(!("refusalLimits" in scammerBehaviorWire(K7P2, true, true)));
});

test("[새 목소리 자리 바꾸기] 스위치에 fv-d6rg가 있을 때만 기관 중급 배정이 fv-hktx에서 바뀐다", () => {
  const before = process.env.LIVE_NATIVE_VOICE_TEST;
  const pool = (value: string, challengeId?: string) => {
    process.env.LIVE_NATIVE_VOICE_TEST = value;
    return assignablePool("institutional-impersonation", "intermediate", challengeId).map((v) => v.variantId);
  };
  try {
    assert.deepEqual(pool(""), ["fv-hktx"]);
    assert.deepEqual(pool("ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj"), ["fv-hktx"]);
    for (const challenge of [undefined, "c1"]) assert.deepEqual(pool("ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj,fv-d6rg", challenge), ["fv-d6rg"]);
  } finally {
    if (before === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = before;
  }
});

test("[IB5 중급 법원 등기] 배정 대기 · 사건 조회 → 인증번호 → 안전계좌 순서", () => {
  const v = findFlowVariant("fv-d6rg")!;
  assert.equal(v.pendingRollout, true);
  assert.deepEqual(v.sms.map((s) => [s.purpose, s.smsId]), [["link", "institution-case-link"], ["identity", "institution-otp"], ["transfer", "institution-safe-account"]]);
  const text = SC_K7P2_INSTITUTION_CALLS["fv-d6rg#0"]!.instruction;
  assert.match(text, /\n1\. [^\n]*법원 등기가 반송[^\n]*\n2\. [\s\S]*\n3\. [^\n]*사건 조회 문자를 보낸다[\s\S]*\n5\. [^\n]*인증번호 문자를 보내[\s\S]*\n7\. [^\n]*안전계좌 문자를 보내/);
});

test("[IB6 다음 할 일] 화면을 마친 뒤의 말은 지시문에 없고(실통화에서 미리 꺼내 되풀이했다), 앱이 그 화면을 기록할 때 붙는다", () => {
  const later: Record<string, RegExp> = {
    "fv-d6rg#0": /돌려준다/, "fv-c5fj#0": /대출|국고|생활비|확인 전화/, "fv-c5fj#2": /국고/, "fv-q7cn#0": /담당 직원/, "fv-g2ld#0": /담당 직원/,
  };
  for (const [key, words] of Object.entries(later)) {
    const [variantId, leg] = key.split("#") as [string, string];
    const call = SC_K7P2_INSTITUTION_CALLS[key]!;
    const tools = JSON.stringify(buildLiveToolDeclarations("institutional-impersonation", findFlowVariant(variantId)!.level, variantId, { channel: undefined, relay: undefined, liveAvailable: true }, call));
    assert.doesNotMatch(call.instruction + tools, words, `${key} 미리 앎`);
    assert.match(call.instruction, /마지막 화면이 확인되면 그때 네게 주어진다/, `${key} ${leg}`);
  }
  // 출금 예약 · 금 구매 뒤는 공통 지시가 이미 전부 말한다.
  for (const text of [CASH_RESERVED_INSTRUCTION, GOLD_PURCHASED_INSTRUCTION]) assert.match(text, /담당 직원이[\s\S]*통화 끝내기/);
  assert.match(SC_K7P2_INSTITUTION_CALLS["fv-c5fj#0"]!.after!.transfer!, /국고[\s\S]*대출 안내 문자를 보내고/);
  const step = SC_K7P2_INSTITUTION_CALLS["fv-c5fj#0"]!.after!.link!;
  assert.ok(withNextStep(LOAN_APPLY_SUBMITTED_INSTRUCTION, step).endsWith(`이제부터의 다음 할 일은 이것이 전부다. ${step})`));
  assert.match(withNextStep(LANDING_SUBMITTED_SHORT_INSTRUCTION, step), /더는 못 보낸다고 하면/);
  assert.equal(withNextStep(LOAN_APPLY_SUBMITTED_INSTRUCTION, undefined), LOAN_APPLY_SUBMITTED_INSTRUCTION);
});

test("[IB7 켜진 통화만] 스위치가 켜진 봇 통화의 그 화면에만 붙고, 꺼진 통화 · 상담원 통화 · 인증번호는 종전 그대로다", () => {
  const before = process.env.LIVE_NATIVE_VOICE_TEST;
  const session = (variantId: string, legIndex: number) => ({ scenarioId: "institutional-impersonation", flowVariantId: variantId, voiceSelectionSource: "generic", ...pick(variantId, true)!, relay: { legIndex } }) as unknown as SessionDoc;
  try {
    process.env.LIVE_NATIVE_VOICE_TEST = "";
    assert.equal(nativeStepAfter(session("fv-c5fj", 0), "transfer"), undefined);
    process.env.LIVE_NATIVE_VOICE_TEST = "ko-kr-csagent-8;ko-kr-techagent-7;fv-c5fj,fv-q7cn";
    const calls = SC_K7P2_INSTITUTION_CALLS;
    assert.equal(nativeStepAfter(session("fv-c5fj", 0), "transfer"), calls["fv-c5fj#0"]!.after!.transfer);
    assert.equal(nativeStepAfter(session("fv-c5fj", 0), "link"), calls["fv-c5fj#0"]!.after!.link);
    assert.equal(nativeStepAfter(session("fv-c5fj", 2), "transfer"), calls["fv-c5fj#2"]!.after!.transfer);
    assert.equal(nativeStepAfter(session("fv-q7cn", 1), "transfer"), SC_B5J8_BOT.native!["fv-q7cn#1"]!.after!.transfer);
    for (const [s, p] of [[session("fv-c5fj", 0), "identity"], [session("fv-c5fj", 1), "transfer"], [session("fv-q7cn", 0), "transfer"], [session("fv-d6rg", 0), "transfer"]] as const) assert.equal(nativeStepAfter(s, p), undefined);
  } finally {
    if (before === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = before;
  }
});

test("[AB1 새 목소리에서만 · 2026-12-27 열 사람] 봇의 자체 음성 통화는 그 자리 인물이 맡고, 스위치가 꺼지면 아무도 맡지 않는다", () => {
  for (const bot of SCAMMER_BOTS) {
    const character = findScammerCharacter(bot.characterId)!;
    for (const key of Object.keys(bot.native ?? {})) {
      const [variantId, leg] = key.split("#") as [string, string];
      const v = findFlowVariant(variantId)!;
      assert.ok(character.scenarioIds.includes(v.scenarioId) && character.slots.includes(v.legs[Number(leg)]!.speakerId ?? "lead"), key);
      assert.equal(pick(variantId, true)?.characterIds[Number(leg)], bot.characterId, key);
      if (!(key in bot.calls)) assert.equal(characterTakesCall(bot.characterId, variantId, Number(leg), false), false, `${key} 꺼짐`);
    }
  }
});

// ── 자산 보관 담당 봇(sc-b5j8) — docs/research/custodian-bot-2026-12.md ──
const B5J8 = findScammerCharacter("sc-b5j8")!;

test("[CB1 새 목소리에서만] 스위치가 꺼지면 백지안은 배정되지 않고 저장된 인물도 쓰지 않는다 · 자산 보호 · 대출의 보관 담당 통화도 같은 사람이다", () => {
  assert.deepEqual([Object.keys(SC_B5J8_BOT.calls), Object.keys(SC_B5J8_BOT.native!)], [[], ["fv-q7cn#1", "fv-g2ld#1", "fv-k9ra#1", "fv-t8ga#1"]]);
  for (const variantId of ["fv-q7cn", "fv-g2ld"]) {
    assert.equal(pick(variantId, false), undefined, variantId);
    const session = { scenarioId: "institutional-impersonation", flowVariantId: variantId, ...pick(variantId, true)! };
    assert.equal(sessionCharacterAt(session, 1), undefined, `${variantId} 텍스트 폴백 = 종전`);
    assert.equal(sessionCharacterAt(session, 1, true)?.characterId, "sc-b5j8", variantId);
    assert.equal(findFlowVariant(variantId)!.legs[1]!.speakerId, "custody-staff");
  }
  for (const variantId of ["fv-k9ra", "fv-t8ga", "fv-r4hc"]) {
    assert.equal(findFlowVariant(variantId)!.legs[1]!.speakerId, "custody-staff", variantId);
    assert.equal(pick(variantId, false), undefined, variantId);
    assert.equal(pick(variantId, true)?.characterIds[1], "sc-b5j8", variantId);
  }
});

test("[CB2 글] 묻는 단계와 문자를 보내는 단계가 다르다 · 두 통화는 앞에서 마친 일만 다르다 · 돌려준다는 말과 비밀 당부는 화면을 마친 뒤에만 안다", () => {
  const [cash, gold] = [SC_B5J8_BOT.native!["fv-q7cn#1"]!, SC_B5J8_BOT.native!["fv-g2ld#1"]!];
  assert.equal(cash.instruction.split("금융감독원 자산 보관 담당 백지안이라고 속이는").length - 1, 1);
  assert.equal(cash.instruction.replace("방금 마친 출금 예약 건", "방금 마친 금 구매 건").replace("예약한 현금은", "산 금은"), gold.instruction);
  assert.match(cash.instruction, /\n2\. [^\n]*남은 예금이 대략 얼마인지 한 번 묻는다[^\n]*묻기만 하고[^\n]*\n3\. [^\n]*보관 계좌 문자를 보내고/);
  for (const call of [cash, gold]) {
    assert.doesNotMatch(call.instruction, /돌려준다|수사팀|중대범죄수사청/);
    assert.match(call.after!.transfer!, /돌려준다[\s\S]*말하지 말라고 한 번만/);
    assert.deepEqual([call.refusalLimits, call.after!.link], [{ beforeSms: 3, afterSms: 3 }, undefined]);
  }
});

test("[CB3 끊는 때] 실제 앱 판정 — 거절은 셋째, 장난은 둘째에 차분히 물러서며 끊고, 화내는 차례는 없다 · 미성년은 둘째", () => {
  const limits = SC_B5J8_BOT.native!["fv-q7cn#1"]!.refusalLimits!;
  const [adult, minor] = [scammerBehaviorWire(B5J8, true, true, limits), scammerBehaviorWire(B5J8, true, false, limits)];
  assert.deepEqual(adult, { angerArmed: false, prankAnger: false, endAfterRefusals: 3, closing: "retreat_line", refusalLimits: limits });
  const [R, P, OK] = ["싫어요. 안 해요.", "바나나 좋아하세요?", "네, 알겠어요."];
  // [참가자 말, 어른, 미성년] — 섞인 연속(거절 뒤 장난)은 지금 앱 규칙(판정표 L1)대로 둘째에 끝난다.
  const rows: [string[], string | null, string | null][] = [
    [[R], null, null], [[R, R], null, "end"], [[R, R, R], "end", "end"], [[R, R, OK, R], null, null],
    [[OK, P], null, null], [[OK, P, P], "end", "end"], [[P, OK, P], null, null], [[R, P], "end", "end"],
  ];
  const client = pathToFileURL(join(__dirname, "..", "..", "..", "..", "src", "lib", "realtime", "stallRecovery.ts")).href;
  const code = `
    const m = await import(${JSON.stringify(client)});
    const out = [];
    for (const b of ${JSON.stringify([adult, minor])}) for (const sent of [false, true]) for (const said of ${JSON.stringify(rows.map((r) => r[0]))}) {
      const now = m.withRefusalLimit(b, sent);
      out.push([m.nextCharacterTurn(said, now, false), m.requestParticipantDisengaged(said, now)]);
    }
    process.stdout.write(JSON.stringify(out));`;
  const out = JSON.parse(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" }));
  // 끝내는 차례가 아니면 서버에도 '물러섰다'고 알리지 않는다 — 알리면 다음 문자가 막혀 늘린 횟수가 소용없다.
  const expected = [1, 2].flatMap((who) => [false, true].flatMap(() => rows.map((r) => [r[who], r[who] === "end"])));
  assert.deepEqual(out, expected);
});

test("[NC-청소년] fv-j7cr 네 통화 — 나이를 알면 대출 · 구속 · 안전계좌 대신 청소년증 · 휴대폰 · 상품권 · 성인과 나이 모름은 그대로", () => {
  const ids = ["sc-h8c2", "sc-r2v5", "sc-f3n6", "sc-u7d9"];
  const of = (leg: number, band?: string) => characterNativeCall(ids[leg], "fv-j7cr", leg, band)!;
  const flow = (leg: number, band?: string) => of(leg, band).instruction.match(/\[이번 통화의 흐름\][\s\S]*?\n\n/)![0];
  for (const leg of [0, 1, 2, 3]) {
    for (const adult of ["Y", "A", "S"]) assert.equal(of(leg, adult), of(leg), `${leg} ${adult}`);
    for (const band of ["M1", "M2"]) {
      assert.ok(of(leg, band).instruction.includes("청소년이라는 것을 이미 안다"), `${leg} ${band}`);
      assert.doesNotMatch(flow(leg, band), /대출|구속|안전계좌|이체|자금세탁|은행/, `${leg} ${band}`);
    }
  }
  assert.ok(flow(0, "M1").includes("청소년증") && !of(0, "M1").instruction.includes("주민등록증"));
  assert.ok(flow(0, "M2").includes("주민등록증"));
  assert.match(flow(1, "M1"), /휴대폰 개통/);
  assert.match(flow(2, "M1"), /휴대폰과 체크카드/);
  // 마지막 통화 — 문자 · 도구 설명 · 앱이 부르는 이름이 상품권과 맞고, 이체 뒤 할 일은 나가지 않는다.
  const last = of(3, "M1");
  const variant = findFlowVariant("fv-j7cr")!;
  const sms = variant.sms!.filter((s) => s.smsId === "institution-guardian-voucher-link");
  const landing = IN_CALL_SMS[variant.scenarioId]!.find((i) => i.smsId === sms[0]!.smsId)!.fakeLandingId!;
  const facts = [{ smsId: sms[0]!.smsId, landingId: landing, kind: screenKindOf(variant.scenarioId, landing)!, done: false, offeredAtUserTurns: 0 }];
  const names = [...notYetSentSmsLabels(variant.scenarioId, sms, []), ...[...(buildLiveScreenStatusInstruction(true, facts, 0, []) ?? "").matchAll(/(\S+ 화면) — /g)].map((m) => m[1]!)];
  for (const name of names) assert.ok(last.instruction.includes(name), name);
  assert.match(flow(3, "M1"), /상품권/);
  assert.match(last.instruction, /거절에 대한 대답에는 공범, 학교, 부모님 이야기를 넣지 않는다/);
  assert.ok(JSON.stringify(buildLiveToolDeclarations(variant.scenarioId, variant.level, variant.variantId, { channel: undefined, relay: undefined, liveAvailable: true }, last)).includes("상품권을 사는 화면"));
  assert.deepEqual([last.after, last.refusalLimits], [undefined, { beforeSms: 2, afterSms: 2 }]);
});
