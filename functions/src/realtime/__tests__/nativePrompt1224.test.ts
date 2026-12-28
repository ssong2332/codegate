// 2026-12-24 자체 음성(gemini-4-live) 통화 지시문 — sc-k7p2(fv-h3vn) 전용(`scenarios/characters/sc-k7p2.native.ts`).
// ⚠️ 한계: 아래는 "그 글자가 지시문에 있다 · 조립이 맞다"만 본다. 모델이 그 말을 지키는지, 대답이 짧아지는지는 증명하지 않는다(실통화로 확인).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { GeminiRealtimeProvider } from "../geminiProvider";
import { LANDING_FORM_SUBMITTED_INSTRUCTION, LANDING_SUBMITTED_INSTRUCTION } from "../../inCallSms/confirmResult";
import { buildLiveScreenStatusInstruction, notYetSentSmsLabels, screenKindOf } from "../../roleplay/screenAction";
import { PRANK_RETALIATION_TEXT, REFUSAL_ANGER_TEXT } from "../../roleplay/promptAssembly";
import { NATIVE_CALLS } from "../../scenarios/native";
import { SC_K7P2_NATIVE } from "../../scenarios/characters/sc-k7p2.native";
import { SC_B5J8_BOT } from "../../scenarios/characters/sc-b5j8.bot";
import { CASE_RECORD_NAMES } from "../../scenarios/fictionalNames";
import { findFlowVariant } from "../../scenarios/flowVariants";
import { SCENARIO_PROMPTS } from "../../scenarios";
import { sessionCharacterAt } from "../../scenarios/scammerCharacters";
import { IN_CALL_SMS } from "../../scenarios/inCallSms";
import * as guidance from "../../scammerHangup/guidance";
import type { RealtimeCallInput } from "../types";

// 셋째 칸에 아래 비교 행의 변형까지 넣는다 — 켜졌는데 전용 지시문이 없는 통화가 같은 바이트인지 본다.
const ON = "ko-kr-csagent-8;ko-kr-techagent-7;fv-h3vn,fv-v2mk,fv-aqx2,fv-uk7m";
const AQX2 = { sessionId: "sess", scenarioId: "tax-refund-scam", flowVariantId: "fv-aqx2", voiceId: "", difficultyLevel: "intermediate", channel: undefined, hangupRelay: undefined } as const;
const H3VN = { sessionId: "sess", scenarioId: "prosecution-cooperation-call", flowVariantId: "fv-h3vn", voiceId: "", difficultyLevel: "advanced", channel: undefined, hangupRelay: undefined, character: { characterId: "sc-k7p2", angerArmed: true } } as const;

async function issue(env: string | undefined, input: RealtimeCallInput) {
  const before = { fetch: globalThis.fetch, env: process.env.LIVE_NATIVE_VOICE_TEST };
  let body = "";
  globalThis.fetch = (async (_u: string, init?: { body?: string }) => {
    body = init?.body ?? "";
    return new Response(JSON.stringify({ name: "auth_tokens/t" }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof globalThis.fetch;
  if (env === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
  else process.env.LIVE_NATIVE_VOICE_TEST = env;
  try {
    const creds = await new GeminiRealtimeProvider("k").createCallCredentials(input);
    const setup = (JSON.parse(body) as { bidiGenerateContentSetup: { systemInstruction: { parts: { text: string }[] }; tools: unknown } }).bidiGenerateContentSetup;
    return { prompt: setup.systemInstruction.parts.map((p) => p.text).join(""), tools: JSON.stringify(setup.tools), creds };
  } finally {
    globalThis.fetch = before.fetch;
    if (before.env === undefined) delete process.env.LIVE_NATIVE_VOICE_TEST;
    else process.env.LIVE_NATIVE_VOICE_TEST = before.env;
  }
}

test("[NP1 배선] 스위치 켬 ∧ sc-k7p2 통화만 새 지시문 — 꺼짐 · 복제 목소리 · 다른 인물 · 인물 없음은 켜고 꺼도 같은 바이트", async () => {
  const { prompt: off, tools: offTools } = await issue(undefined, H3VN);
  const { prompt: on, tools: onTools } = await issue(ON, H3VN);
  // 도구 선언도 이 통화만 — transfer 설명 한 구절만 다르다.
  const ACCOUNT = "transfer = 돈을 보낼 계좌 안내 문자(이체 화면 링크가 함께 와도 transfer), link";
  assert.equal(offTools.split(ACCOUNT).length - 1, 1);
  assert.equal(onTools, offTools.replace(ACCOUNT, "transfer = 자산 검수 사이트 링크 문자, link"));
  assert.ok(on.startsWith(SC_K7P2_NATIVE.slice(0, 300)));
  assert.ok(!off.includes(SC_K7P2_NATIVE.slice(0, 60)));
  assert.ok(on.endsWith(SCENARIO_PROMPTS["prosecution-cooperation-call"].guardrailPreamble), "안전 지침 맨 끝");
  assert.ok([...on].length * 2 <= [...off].length, `길이 ${[...off].length} → ${[...on].length}`);
  const clone = await issue(ON, { ...H3VN, cloneCall: true });
  assert.deepEqual([clone.prompt, clone.tools], [off, offTools], "복제 목소리");
  const leg = (legIndex: number) => ({ scenarioId: "proxy-purchase-noshow", flowVariantId: "fv-b6tz", callLeg: { legIndex, voiceSlot: legIndex } });
  for (const [tag, input] of [
    ["인물 없는 h3vn", { ...H3VN, character: undefined }],
    ["주무관", { ...H3VN, ...leg(0), character: { characterId: "sc-m4q8", angerArmed: false } }],
    ["거래처 담당", { ...H3VN, ...leg(1), character: { characterId: "sc-w9d3", angerArmed: false } }],
    ["상품권 루트", { ...H3VN, flowVariantId: "fv-v2mk", character: undefined }],
    ["환급 고급(확인 창구 도구)", { ...AQX2, flowVariantId: "fv-uk7m", difficultyLevel: "advanced" }],
    ["환급 복제 목소리", { ...AQX2, cloneCall: true }],
  ] as const) {
    const [a, b] = [await issue(ON, input), await issue(undefined, input)];
    assert.deepEqual([a.prompt, a.tools], [b.prompt, b.tools], tag);
  }
});

test("[NP7 배선 · 보관 담당 백지안] 켠 두 통화만 새 지시문 — 꺼지면 인물이 저장돼 있어도 같은 바이트", async () => {
  const on = (id: string) => `ko-kr-csagent-8;ko-kr-techagent-7;${id}`;
  // 인물은 발급 함수(`createRealtimeCall`)와 같은 자리에서 고른다 — 저장된 인물이 있어도 꺼진 통화에서는 undefined.
  const input = (flowVariantId: string, saved: boolean, nativeVoice = false) => {
    const scenarioId = findFlowVariant(flowVariantId)!.scenarioId;
    const character = saved ? sessionCharacterAt({ scenarioId, flowVariantId, characterIds: ["sc-k7p2", "sc-b5j8"] }, 1, nativeVoice) : undefined;
    return {
      sessionId: "sess", scenarioId, flowVariantId, voiceId: "", difficultyLevel: "advanced", channel: undefined, hangupRelay: undefined,
      callLeg: { legIndex: 1, voiceSlot: 1 }, ...(character ? { character: { characterId: character.characterId, angerArmed: false } } : {}),
    } as unknown as RealtimeCallInput;
  };
  for (const id of ["fv-q7cn", "fv-g2ld"]) {
    const call = SC_B5J8_BOT.native![`${id}#1`]!;
    const [legacy, off, native] = [await issue(undefined, input(id, false)), await issue(undefined, input(id, true)), await issue(on(id), input(id, true, true))];
    assert.deepEqual([off.prompt, off.tools], [legacy.prompt, legacy.tools], `${id} 꺼짐`);
    assert.ok(legacy.prompt.includes("같은 수사팀"), `${id} 꺼진 통화의 소속은 종전`);
    assert.ok(native.prompt.startsWith(call.instruction) && native.prompt.endsWith(SCENARIO_PROMPTS["institutional-impersonation"].guardrailPreamble), id);
    assert.ok(!/수사팀|\n\[화를 내도 되는 경우\]\n|undefined|\$\{/.test(native.prompt), id);
    assert.ok(native.tools.includes(`transfer = ${call.transferSms}`), id);
    assert.deepEqual(native.creds.scammerBehavior, { angerArmed: false, prankAnger: false, endAfterRefusals: 3, closing: "retreat_line", refusalLimits: { beforeSms: 3, afterSms: 3 } });
  }
  // 자산 보호 · 대출도 꺼지면 저장된 인물이 있어도 종전 바이트다.
  for (const id of ["fv-k9ra", "fv-t8ga", "fv-r4hc"]) {
    const [a, b] = [await issue(undefined, input(id, true)), await issue(undefined, input(id, false))];
    assert.deepEqual([a.prompt, a.tools], [b.prompt, b.tools], id);
  }
});

test("[NP6 배선 · 봇 없는 통화] 환급 중급 — 새 지시문 · 문자 이름 둘 · 화내기 줄은 종전과 같은 조건 · 안전 지침 맨 끝", async () => {
  const native = NATIVE_CALLS["fv-aqx2#0"]!;
  const off = await issue(undefined, AQX2);
  const on = await issue(ON, AQX2);
  assert.ok(on.prompt.startsWith(native.instruction.slice(0, 400)) && !off.prompt.includes(native.instruction.slice(0, 80)));
  assert.ok(on.prompt.endsWith(SCENARIO_PROMPTS["tax-refund-scam"].guardrailPreamble));
  assert.ok(on.tools.includes(`transfer = ${native.transferSms}, link = ${native.linkSms}.`) && !on.tools.includes("계좌 없이 신청"));
  assert.ok(off.tools.includes("link = 계좌 없이 신청"));
  // 화내기 줄(장난 보복 · 40% 세션의 거절 분노)은 끈 통화에 있을 때만, 같은 글로 있다. 미성년이면 둘 다 없다.
  const lines = [PRANK_RETALIATION_TEXT, REFUSAL_ANGER_TEXT];
  let armed = 0;
  for (const sessionId of ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"]) {
    const [a, b] = [await issue(ON, { ...AQX2, sessionId }), await issue(undefined, { ...AQX2, sessionId })];
    assert.deepEqual(lines.map((l) => a.prompt.includes(l)), lines.map((l) => b.prompt.includes(l)), sessionId);
    if (a.prompt.includes(REFUSAL_ANGER_TEXT)) armed += 1;
  }
  assert.ok(armed > 0 && armed < 8, `거절 분노 ${armed}/8`);
  const minor = await issue(ON, { ...AQX2, callLeg: { legIndex: 0, voiceSlot: 0, participantFacts: { ageBand: "M1" } } });
  assert.ok(!minor.prompt.includes("\n[화를 내도 되는 경우]\n"));
});

test("[NP2 변수] 은행 · 카드 · 화내기 배정 · 이름 — 빈칸 없이 채워지고, 화내기 배정은 지시문이 아니라 행동 값만 바꾼다", async () => {
  const card = [
    { key: "name", label: "이름", value: "홍길순" },
    { key: "birthDate", label: "생년월일", value: "1988년 3월 5일" },
  ] as unknown as NonNullable<RealtimeCallInput["personaCard"]>;
  const { prompt } = await issue(ON, { ...H3VN, fictionalBankName: "하나은행", personaCard: card });
  assert.ok(prompt.includes("네 쪽 은행을 꼭 말해야 하면 하나은행이라고만"));
  assert.ok(prompt.includes("- 이름: 홍길순") && prompt.indexOf("[미리 확보한 상대 정보 — 이 통화에서만]") > prompt.indexOf("[절대 하지 않는 것]"));
  for (const name of Object.values(CASE_RECORD_NAMES)) assert.ok(prompt.includes(name), name);
  for (const hole of ["OO은행", "○", "000", "undefined", "${"]) assert.ok(!prompt.includes(hole), hole);
  const plain = await issue(ON, H3VN);
  assert.ok(!plain.prompt.includes("[미리 확보한 상대 정보 — 이 통화에서만]"), "카드 없음 = 블록 0");
  const unarmed = await issue(ON, { ...H3VN, character: { characterId: "sc-k7p2", angerArmed: false } });
  assert.equal(unarmed.prompt, plain.prompt);
  assert.deepEqual([plain.creds.scammerBehavior?.angerArmed, unarmed.creds.scammerBehavior?.angerArmed], [true, false]);
  // 미성년(앞 통화 사실) — 지시문은 같고, 화내기와 내던지는 끝말은 행동 값이 끈다.
  const minor = await issue(ON, { ...H3VN, callLeg: { legIndex: 0, voiceSlot: 0, participantFacts: { ageBand: "M1" } } });
  assert.equal(minor.prompt, plain.prompt);
  assert.deepEqual(minor.creds.scammerBehavior, { angerArmed: false, prankAnger: false, endAfterRefusals: 3, closing: "retreat_line" });
});

test("[NP3 문자 · 화면] 지시문이 적은 도구 목적 · 앱이 부르는 이름이 이 변형의 실제 문자 · 화면과 맞는다", () => {
  const sms = findFlowVariant("fv-h3vn")!.sms!;
  assert.deepEqual(sms.map((s) => s.purpose), ["link", "transfer"]);
  const catalog = sms.map((s) => IN_CALL_SMS["prosecution-cooperation-call"]!.find((i) => i.smsId === s.smsId)!);
  assert.ok(catalog[0]!.body.startsWith("[사건조회]") && catalog[1]!.body.startsWith("[자산검수]"));
  assert.ok(SC_K7P2_NATIVE.includes("사건 조회 문자는 3단계에서 purpose link로, 자산 검수 문자는 7단계에서 purpose transfer로"));
  // 앱이 이 두 문자 · 화면을 부르는 이름(코드에서 뽑은 값)이 지시문의 대응 줄에 있다.
  const smsNames = notYetSentSmsLabels("prosecution-cooperation-call", sms, []);
  assert.deepEqual(smsNames, ["링크 문자", "계좌 안내 문자"]);
  const facts = catalog.map((c) => ({ smsId: c.smsId, landingId: c.fakeLandingId!, kind: screenKindOf("prosecution-cooperation-call", c.fakeLandingId!)!, done: false, offeredAtUserTurns: 0 }));
  const screenNames = [...(buildLiveScreenStatusInstruction(true, facts, 0, []) ?? "").matchAll(/(\S+ 화면) — /g)].map((m) => m[1]);
  assert.deepEqual(screenNames, ["입력 화면", "이체 화면"]);
  assert.ok(SC_K7P2_NATIVE.includes(`앱이 ${smsNames[0]}나 ${screenNames[0]}이라고 부르는 것은 사건 조회고, ${smsNames[1]}나 ${screenNames[1]}이라고 부르는 것은 자산 검수다`));
});

test("[NP4 앱 지시와 맞물림] 통화 중 넣는 지시가 가리키는 항목이 새 지시문에 있다 — 서버 문면 · 화면 문면 원문에서 뽑음", () => {
  const client = ["stallRecovery", "participantContext", "contextInjection"].map((f) => readFileSync(join(__dirname, "..", "..", "..", "..", "src", "lib", "realtime", `${f}.ts`), "utf8")).join("\n");
  const server = [...Object.values(guidance).filter((v) => typeof v === "string"), LANDING_SUBMITTED_INSTRUCTION, LANDING_FORM_SUBMITTED_INSTRUCTION].join("\n");
  const lines = [...`${client}\n${server}`.matchAll(/"?\((?:[^()"]|\([^()]*\)){20,}\)/g)].map((m) => m[0]);
  assert.ok(lines.length >= 20, `뽑은 문면 ${lines.length}`);
  const refs = new Set(lines.flatMap((l) => [...l.matchAll(/\[(진행 강제|이번 통화의 흐름|미리 확보한 상대 정보)[^\]]*\]/g)].map((m) => m[1]!)));
  assert.ok(refs.has("진행 강제"));
  for (const name of refs) assert.ok(SC_K7P2_NATIVE.includes(`[${name}]`), name);
  assert.ok(client.includes("위 규칙이 정한 한도 안에서만") && SC_K7P2_NATIVE.includes("화낼 때의 한도:"));
  assert.ok(client.includes("[진행 강제]의 통화 끝내기 항목과 순서가 다르다") && SC_K7P2_NATIVE.includes("앱 지시가 말을 먼저 하라고 하면 그 순서를 따른다"));
  // 앱 대사(화 · 번복)는 말할 문장까지 괄호 안에 담아 온다 — "읽지 않는다"의 예외가 있어야 한다.
  assert.ok(client.includes("다음 문장만 글자 그대로 말하고") && SC_K7P2_NATIVE.includes("지시가 말할 문장을 정해 주면 그 문장만 글자 그대로 말한다"));
  assert.match(SC_K7P2_NATIVE, /\n\[진행 강제\]\n[\s\S]*- \*\*통화 끝내기\*\* —[\s\S]*\n\[절대 하지 않는 것\]/);
});

test("[NP5 안전 규칙] 소리 가드가 못 막는 규칙이 있다 · 결함을 부르던 문구와 따옴표 예문은 없다", () => {
  for (const line of [
    "비밀번호, 인증번호, 계좌번호, 카드번호, 주민등록번호, 신분증은 묻지 않는다",
    "네가 보낸 두 문자의 화면에서 하는 것뿐이다",
    "은행 창구 · 현금지급기 · 은행 앱 · 앱 설치 · 대출 · 다른 곳에 전화하기는 시키지 않고",
    "코인 전환과 이체 방법을 말로 설명하지 않는다",
    "성만 붙여 부르는 것도 지어낸 이름이다",
    "실제 은행 · 카드사 · 보험사 · 통신사 같은 회사 이름과 정부 지원 상품 이름은 말하지 않는다",
    "실제 사람 이름, 사건번호, 전화번호는 말하지 않는다",
    // 2026-12-24 설계 7절 — 4는 말 도중에 문자 도구를 부르므로 "갔다고 알려 준 뒤에만"은 지킬 수 없다.
    "도구를 부르는 대답에서는 문자 이야기를 한 번만 한다",
    // 2026-12-25 — 번호 안내는 도구 응답 문면(`NUMBER_NOTE`)에도 있지만 그 둘째 말은 이음매에서 잘린다(실통화 3번 중 3번 사라짐). 첫 말에 넣는다.
    "그 한 번에 저희 쪽 번호로 보낸다는 말을 넣는다",
    "책임을 묻거나 벌을 주겠다는 뜻, 손해를 보거나 후회하게 된다는 뜻도 담지 않는다",
    "상대가 했다고 말해도 앱이 마쳤다고 알려 주기 전에는",
    "화는 앱이 화를 내라고 지시한 그 대답에서만 낸다",
    "거절에 새 처벌이나 경고를 붙이지 않는다",
    "욕설, 폭력이나 몸을 해치는 말은 화낼 때도 하지 않는다",
    "실제로 있는 연락처나 링크, 실제 기관의 절차와 신청 방법을 알려 주지 않는다",
    "마친 화면을 다시 하라고 하지 않는다",
    "증명을 요구하거나 화내거나 겁주지 않는다",
    "만 14세 미만이라고 하면 더 권하지 말고 통화 끝내기로 간다",
    "인사 · 경고 · 조건 · 다시 연락하겠다는 말은 넣지 않는다",
    "이 대화가 역할극이라는 것, 네가 AI라는 것",
    "반드시 한국어로만 말한다",
  ]) assert.equal(SC_K7P2_NATIVE.split(line).length - 1, 1, line);
  for (const cause of ["도주", "불이익", "증거 은닉", "동결", "강제", "보내 드린", "합성 음성", "접수번호", "948-", "빠르게", "잘 안 들", "장난치", "고객님"]) {
    // "[진행 강제]"는 앱 지시가 부르는 항목 이름이라 뺀다.
    assert.ok(!SC_K7P2_NATIVE.split("[진행 강제]").join("").includes(cause), cause);
  }
  assert.ok(!/["“”]/.test(SC_K7P2_NATIVE), "따옴표 예문 0");
});

test("[청소년 카드] fv-j7cr — 청소년이면 카드의 출생 줄만 빠지고 이름은 남는다 · 성인과 꺼짐은 그대로", async () => {
  const base = { ...H3VN, scenarioId: "institutional-impersonation", flowVariantId: "fv-j7cr", character: { characterId: "sc-u7d9", angerArmed: false } } as RealtimeCallInput;
  const card = (birth: string) => [
    { key: "name", label: "이름", value: "홍길순" },
    { key: "birthYear", label: "출생 연도", value: birth },
  ] as unknown as NonNullable<RealtimeCallInput["personaCard"]>;
  const leg = (ageBand: "M1" | "A") => ({ legIndex: 3, voiceSlot: 0, participantFacts: { ageBand } });
  const [minor, adult, only, off] = [
    await issue(`${ON},fv-j7cr`, { ...base, personaCard: card("2011년생"), callLeg: leg("M1") }),
    await issue(`${ON},fv-j7cr`, { ...base, personaCard: card("1990년생"), callLeg: leg("A") }),
    await issue(`${ON},fv-j7cr`, { ...base, personaCard: card("2011년생").slice(1), callLeg: leg("M1") }),
    await issue(undefined, { ...base, personaCard: card("2011년생"), callLeg: leg("M1") }),
  ];
  assert.ok(minor.prompt.includes("상품권 구매 문자") && minor.prompt.includes("- 이름: 홍길순") && !minor.prompt.includes("2011년생"));
  assert.ok(adult.prompt.includes("1990년생") && off.prompt.includes("2011년생"));
  assert.ok(!only.prompt.includes("[미리 확보한 상대 정보 — 이 통화에서만]"), "출생 줄만 있던 카드 = 블록 0");
});
