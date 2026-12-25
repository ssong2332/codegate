// 봇 없는 통화의 자체 음성 지시문(`scenarios/native/`) — 등록된 통화 전부에 같은 규칙을 건다. 새 통화는 등록부에 줄을 더하면 이 시험이 함께 돈다.
// ⚠️ 한계: "그 글자가 있다 · 도구와 짝이 맞다"만 본다. 모델이 지키는지는 실통화로 확인한다.
import assert from "node:assert/strict";
import test from "node:test";
import { notYetSentSmsLabels, buildLiveScreenStatusInstruction, screenKindOf } from "../../roleplay/screenAction";
import { genuineLegOf } from "../../scenarios/flowVariants";
import { buildLiveToolDeclarations } from "../../realtime/liveTools";
import { findFlowVariant } from "../flowVariants";
import { IN_CALL_SMS } from "../inCallSms";
import { NATIVE_CALLS } from "../native";

const CALLS = Object.entries(NATIVE_CALLS).map(([key, call]) => {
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
    const sms = (variant.sms ?? []).filter((s) => (s.leg ?? 0) === legIndex);
    const names = [...notYetSentSmsLabels(variant.scenarioId, sms, [])];
    const catalog = sms.map((s) => IN_CALL_SMS[variant.scenarioId]!.find((i) => i.smsId === s.smsId)!);
    const facts = catalog.filter((c) => c.fakeLandingId && screenKindOf(variant.scenarioId, c.fakeLandingId)).map((c) => ({ smsId: c.smsId, landingId: c.fakeLandingId!, kind: screenKindOf(variant.scenarioId, c.fakeLandingId!)!, done: false, offeredAtUserTurns: 0 }));
    names.push(...[...(buildLiveScreenStatusInstruction(true, facts, 0, []) ?? "").matchAll(/(\S+ 화면) — /g)].map((m) => m[1]!));
    for (const name of [...names, "[이번 통화의 흐름]", "[미리 확보한 상대 정보]", "[화를 내도 되는 경우]", "화낼 때의 한도:"]) assert.ok(call.instruction.includes(name), `${key} ${name}`);
    assert.match(call.instruction, /\n\[진행 강제\]\n[\s\S]*- \*\*통화 끝내기\*\* —[\s\S]*\n\[절대 하지 않는 것\]/, key);
  }
});

test("[NC4 글] 따옴표 예문 · 긴 숫자 · 빈칸 0 · 길이 상한", () => {
  for (const { key, call } of CALLS) {
    assert.ok(!/["“”‘’']/.test(call.instruction), `${key} 따옴표`);
    assert.ok(!/\d{3,}|undefined|\$\{|○/.test(call.instruction), `${key} 숫자 · 빈칸`);
    assert.ok([...call.instruction].length <= 6500, `${key} ${[...call.instruction].length}자`);
  }
});

test("[NC5 환급 중급] 2026-12-25 실통화 결함 — 등록 문자 먼저 · 가지 않은 문자의 링크 · 입금 이야기 금지 · 기다리라는 끝말 금지", () => {
  const { instruction } = NATIVE_CALLS["fv-aqx2#0"]!;
  for (const line of ["3단계에서 purpose link로 먼저", "5단계에서 purpose transfer로", "3단계에서 transfer를 부르지 않는다", "가지 않은 문자의 링크를 누르라거나 그 문자로 돈을 보내라고 하지 않는다", "기다려 달라는 말로 마치지 않는다"]) assert.equal(instruction.split(line).length - 1, 1, line);
  assert.match(instruction, /\n3\. [^\n]*계좌 등록 문자를 보낸다[^\n]*\n4\. [^\n]*\n5\. [^\n]*수수료 계좌 문자를 보낸다/);
});
