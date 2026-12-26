// G649~G651 — 시안 E2 P2 선택 화면 배선(UX D-141 · docs/Architecture.md §97). 화면은 이 러너에서 렌더할 수 없어 소스로 본다.
//   G649 이동하는 선택 화면은 누른 것에서 다음 화면으로 끊김 없이 이어지고(UX D-180) 옛 카드(DrilldownOptionCard · SelectableCard)는 쓰지 않는다
//   G650 시나리오 목록은 줄 1탭으로 난이도 화면에 간다(옛 "다음 — 난이도 고르기" 하단 버튼 0)
//   G651 난이도 = 라디오 세 칸(중급이 골라져 있다) + 아래 붙은 시작 칸 — 안전 고지 그대로
// 모양은 UX D-178(대피 훈련) — 크기 · 색 · 붙는 자리는 화면마다의 CSS에 있어 거기서 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { firstMessageExample, withoutRepeat, withoutSurface } from "./e2Layout.ts";

const codeOnly = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const css = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const SELECT_SCREENS = [
  "src/app/scenarios/page.tsx",
  "src/app/scenarios/experience-select/page.tsx",
  "src/app/scenarios/voice/page.tsx",
  "src/app/scenarios/DoorScreen.tsx",
  "src/app/scenarios/doorSteps.tsx",
  "src/components/ScenarioPanelGroups.tsx",
  "src/app/scenarios/difficulty/page.tsx",
];
const SCENARIO_LISTS = ["src/app/scenarios/voice/ScenarioListView.tsx", "src/app/scenarios/messenger/page.tsx"];

test("[G649 · D-178 · D-180] 이동하는 선택 화면은 앞 화면을 남긴 채 이어지고 옛 카드는 쓰지 않는다 · 머리는 SelectScreenHeader(단계 표시 = 낭독 전용)", () => {
  for (const file of ["src/app/scenarios/page.tsx", "src/app/scenarios/experience-select/page.tsx", "src/app/scenarios/voice/page.tsx"]) {
    assert.match(codeOnly(file), /<DoorScreen\s+step=/, `${file}: 문 화면이 아니다`);
  }
  // 문 — 도착한 화면을 덮개로 남긴 다음 이동한다 · 고른 값은 누르는 즉시 저장한다(이동보다 먼저).
  const door = codeOnly("src/app/scenarios/DoorScreen.tsx");
  assert.match(door, /enter: \(k\) => \{\s*href = latest\.current\.onEnter\(k\);/);
  assert.match(door, /holdScreen\(\{ node \}\);[\s\S]*latest\.current\.router\.push\(href\);/);
  assert.match(codeOnly("src/app/scenarios/doorScene.ts"), /enter\(k\);\s*fly\([\s\S]*?arrive\(nx\);/, "문을 다 지나도 이동을 부르지 않는다");
  // 목록 — 이동을 먼저 부르고(지연 0) 덮개를 씌운다. 이동하지 않으면(false) 덮개 0 · 글쇠와 줄이기 설정에서는 바로 간다.
  const groups = codeOnly("src/components/ScenarioPanelGroups.tsx");
  assert.match(groups, /if \(onSelect\(id\) === false\) return;\s*if \(event\.detail === 0 \|\| reducedMotion\(\)\) return;[\s\S]*?holdScreen\(/);
  for (const file of [...SELECT_SCREENS, ...SCENARIO_LISTS]) {
    assert.ok(!/DrilldownOptionCard|SelectableCard/.test(codeOnly(file)), `${file}: 옛 카드가 남았다`);
  }
  // 문으로 고르는 세 화면의 머리는 DoorRoom이 그린다(DoorScreen이 그 화면을 그린다).
  assert.match(door, /<DoorRoom step=\{step\} low=\{low\} \/>/);
  for (const file of ["src/app/scenarios/doorSteps.tsx", "src/app/scenarios/difficulty/page.tsx", "src/app/scenarios/messenger/voice-select/page.tsx", ...SCENARIO_LISTS]) {
    assert.ok(codeOnly(file).includes("<SelectScreenHeader"), `${file}: 머리 컴포넌트 없음`);
  }
  // 단계 표시(P-12 #2)는 화면 낭독에 남는다(UX D-173) · 뒤로는 이름 있는 버튼.
  const header = codeOnly("src/components/SelectScreenHeader.tsx");
  assert.match(header, /<p className="sr-only" aria-current="step">\s*\{step\}/);
  assert.match(header, /<DrillBar onBack=\{onBack \?\? \(\(\) => router\.back\(\)\)\} right=\{right\}>/);
  const parts = codeOnly("src/components/ui/drill/parts.tsx");
  assert.ok(parts.includes('backLabel = "뒤로",') && parts.includes('<button type="button" className="back" onClick={onBack} aria-label={backLabel} />'));
});

test("[G650] 시나리오 목록 — 판을 누르면 시나리오를 확정하고 난이도 화면으로 간다 · 하단 '다음' 버튼 0", () => {
  for (const file of SCENARIO_LISTS) {
    const code = codeOnly(file);
    assert.ok(code.includes("<ScenarioPanelGroups"), `${file}: 판 묶음 없음`);
    const handler = code.slice(code.indexOf("const handleSelectScenario"), code.indexOf("const toItem"));
    assert.match(handler, /router\.push\("\/scenarios\/difficulty"\)/, `${file}: 판 탭이 난이도로 가지 않는다`);
    assert.ok(!code.includes("다음 — 난이도 고르기"), `${file}: 옛 하단 버튼이 남았다`);
    assert.ok(code.includes("trait: scenario.difficulty"), `${file}: AC-067 성향 문장이 빠졌다`);
  }
  // 미리 지목(T74)은 자동 시작하지 않는다 — 스크롤만.
  const groups = codeOnly("src/components/ScenarioPanelGroups.tsx");
  assert.ok(groups.includes("scrollIntoView") && !groups.includes("router"), "지목된 판은 보이게만 한다");
  // D-170 — 말머리는 목록에서 화면 낭독에만 있다. 난이도와 성향이 나란히 나오는 난이도 화면에는 눈에 보이게 둔다(AC-067).
  assert.ok(groups.includes('<span className="sr-only">{SCENARIO_TRAIT_LABEL}: </span>'), "성향 말머리가 낭독에서 사라졌다");
  assert.equal(codeOnly("src/app/scenarios/difficulty/page.tsx").split("{SCENARIO_TRAIT_LABEL}: {scenario.difficulty}").length - 1, 1);
});

test("[G650] 메신저 판 문구 — 표면 이름 괄호를 빼고(제목 · 유형) 첫 메시지는 카탈로그 첫 줄에서 맨 앞 부름말만 뺀다", () => {
  const card = (name: string) => {
    const src = readFileSync(`src/content/scenarios/${name}.ts`, "utf8");
    const field = (key: string) => src.match(new RegExp(`\\b${key}:\\s*"([^"]+)"`))?.[1] ?? "";
    return { title: withoutSurface(field("title")), type: withoutSurface(field("fraudType")), first: src.slice(src.indexOf("deepvoiceLines")).match(/text:\s*"([^"]+)"/)?.[1] ?? "" };
  };
  const child = card("messengerChildImpersonationKakao");
  assert.deepEqual([child.title, child.type], ["자녀 사칭 급전 요청", "자녀 사칭"]);
  assert.equal(firstMessageExample(child.first, ["엄마", "아빠"]), "나야. 폰 액정 깨져서 친구 폰으로 톡 보내.");
  assert.equal(firstMessageExample(child.first), child.first, "호칭이 없는 시나리오는 한 글자도 바꾸지 않는다");
  const friend = card("messengerFriendLoanKakao");
  assert.deepEqual([friend.title, friend.type], ["지인 사칭 급전 요청", "지인 사칭(급전 부탁)"]);
  // 표면 이름이 아닌 괄호 · 낱말은 그대로 둔다.
  const parcel = card("messengerParcelSmishingSms");
  assert.deepEqual([parcel.title, parcel.type], ["공공기관·택배 사칭 스미싱", "공공기관·택배 사칭 문자(과태료·재배송비 링크 누르기 유도)"]);
});

test("[G650] 보이스 판 문구 — 첫마디는 카탈로그 첫 줄 그대로(따옴표 · 말풍선 아님) · 제목과 유형이 되풀이하는 괄호만 뺀다", () => {
  const title = withoutRepeat("기관 사칭(중대범죄수사청·금융감독원)", "중대범죄수사청·금융감독원 직원 사칭");
  assert.equal(title, "기관 사칭");
  assert.equal(withoutRepeat("중대범죄수사청·금융감독원 직원 사칭", title), "중대범죄수사청·금융감독원 직원 사칭", "유형은 남는다");
  assert.equal(withoutRepeat("금융감독원 직원 사칭(자산 보호 안내)", "금융감독원 자산 보호 안내"), "금융감독원 직원 사칭");
  assert.equal(withoutRepeat("택배 고객센터 사칭(해외 택배 통관)", "택배 통관 지연 사칭"), "택배 고객센터 사칭(해외 택배 통관)", "되풀이가 아니면 그대로");
  assert.equal(firstMessageExample("할머니, 나예요... 나 폰이 고장 나서 다른 번호로 전화했어요.", ["할머니", "할아버지"]), "나예요... 나 폰이 고장 나서 다른 번호로 전화했어요.");
  const list = codeOnly("src/app/scenarios/voice/ScenarioListView.tsx");
  assert.ok(list.includes("callOpening: scenarioOpening(scenarioId, scenario)"));
  const opening = codeOnly("src/lib/design/scenarioOpening.ts");
  assert.match(opening, /scenario\.channel !== "messenger" && !showsCallOpening\(scenarioId, scenario\)\) return undefined;/, "협박 · 부담 고지 전화의 첫마디는 보이지 않는다");
  assert.match(opening, /firstMessageExample\(scenario\.deepvoiceLines\[0\]\.text\.replace\("○○은행", "은행"\), familyAddressOptionsFor\(scenarioId\)\)/);
  // 첫 화면 카드의 묶음 순서 = 목록 화면 순서(같은 정렬 함수).
  assert.match(codeOnly("src/app/scenarios/page.tsx"), /VOICE_KINDS = groupInOrder\(\s*partitionScenarioList\(/);
  assert.ok(!list.includes("firstMessage:"), "전화 목록에 메신저 말풍선을 쓰지 않는다");
  // 굵게 두르기만 하고 글자는 카탈로그 그대로다(앞 · 펜 자리 · 뒤를 이으면 원문).
  const groups = codeOnly("src/components/ScenarioPanelGroups.tsx");
  assert.match(groups, /통화 첫마디 예시 <\/span>“\{marked\(penSentence\(item\.callOpening, preview\?\.pen\)\)\}”/);
  assert.match(groups, /const \[before, pen, after\] = splitAtPen\(text, preview\?\.pen\);\s*return \(\s*<>\s*\{before\}\s*\{pen && <mark>\{pen\}<\/mark>\}\s*\{after\}\s*<\/>/);
});

test("[G651] 난이도 — 라디오 세 칸 · 중급이 골라져 있다 · 첫마디 표시가 난이도를 따른다 · 시작 칸은 아래에 붙는다 · 안전 고지 유지", () => {
  const code = codeOnly("src/app/scenarios/difficulty/page.tsx");
  assert.match(code, /advancedOnly === true \? "advanced" : RECOMMENDED_DIFFICULTY_LEVEL/, "처음 골라져 있는 값(UX-029 기본 강조 · D-175)");
  assert.match(code, /type="radio"\s+name="difficulty"/);
  // 노란 표시의 짙기가 난이도를 따른다: 초급 = 가득 · 중급 = 밑줄 · 고급 = 없음. 색으로만 말하지 않는다(한 줄 설명도 따라 바뀐다).
  assert.match(code, /<div data-level=\{selected\} className="say first">/);
  assert.match(code, /\{marked && <mark>\{marked\}<\/mark>\}/);
  assert.ok(code.includes('{PEN_LEVEL_NOTE[isMessenger ? "messenger" : "voice"][selected]}'));
  const level = css("src/app/scenarios/level.css");
  assert.match(level, /\.first\[data-level=beginner\] mark\{background-color:var\(--warn\)\}/);
  assert.match(level, /\.first\[data-level=intermediate\]\{--mk:3px;/);
  assert.match(level, /\.first\[data-level=advanced\]\{--mk:0%;/);
  assert.match(level, /\.first mark\{[^}]*transition:background-size var\(--t2\)/);
  assert.match(css("src/app/drill.css"), /@media \(prefers-reduced-motion: reduce\) \{\s*\.drill \{\s*--t: 0s;\s*--t2: 0s;/, "줄이기 설정에서도 표시가 움직인다");
  assert.match(code, /<div data-start-bar className="foot">/);
  assert.match(level, /\.foot\{position:sticky;bottom:0;/);
  // 버튼은 다음에 일어날 일을 그대로 말한다 — 이동과 같은 값(배선 · 표는 escalation.test.ts).
  assert.ok(code.includes('goesToVoiceSelect ? "다음: 목소리 고르기" : isSendMode ? "다음: 보낼 링크 만들기" : `${DIFFICULTY_LABEL[selected]}으로 연습 시작하기`'));
  assert.ok(!/이걸로 시작|이 난이도로 시작/.test(code), "옛 버튼 문구가 남았다");
  assert.match(code, /disabled=\{state === "starting" \|\| state === "difficulty-fallback"\}/);
  // 안전 고지 · 내 정보 · 미리 보기 · 대기 문구(D-134)는 그대로 있다.
  for (const needle of ["{PRE_SESSION_BURDEN_NOTICE}", "<PersonaCardInputFields", "위험 신호 미리 보기", "<TrainingPrepScreen", "advancedNotice"]) {
    assert.ok(code.includes(needle), needle);
  }
  // 대기 문구(D-134)는 준비 화면이 그린다 — §100부터는 오래 걸릴 때의 안심 문구만(0초 문구는 단계 목록이 대신한다).
  assert.ok(codeOnly("src/components/TrainingPrepScreen.tsx").includes("slowPrepHints(SESSION_PREP_HINTS)"));
});

// G652~G653 — P3 준비 화면 · 경계 판(§97.7). G652는 §100(UX D-143 · 2026-10-22)에서 "경과 초 · 보통 10~15초"를
// "서버가 실제로 끝낸 준비 단계만 체크"로 바꿨다(사용자 원문 "보통 10~15초가 나오는데, 다른 방식으로 전환").
test("[G652] 준비 화면 — 실제 준비 단계만 체크 · 경과 초 · 예상 시간 · 진행률 · 숫자 단계 표기 0(D-143 · D-134)", async () => {
  const { prepStepsFor, PREP_STAGE_ORDER, PREP_ALL_DONE, advancePrepDone, prepStepState, prepAnnouncement, slowPrepHints, PREP_TIPS, prepTipIndex, PREP_TIP_INTERVAL_MS } =
    await import("./e2Prep.ts");
  const mod = await import("./e2Prep.ts");
  assert.ok(!("formatElapsed" in mod) && !("PREP_USUAL_LINE" in mod), "경과 초 · '보통 10~15초' 규칙이 남았다");
  // 단계 — 서버 순서 그대로 3개 · 채널마다 둘째 단계 말만 다르다.
  assert.deepEqual([...PREP_STAGE_ORDER], ["scenario", "opening", "saved"]);
  assert.equal(PREP_ALL_DONE, 3);
  for (const channel of ["voice", "messenger"] as const) {
    const steps = prepStepsFor(channel);
    assert.deepEqual(steps.map((s) => s.stage), [...PREP_STAGE_ORDER], channel);
    for (const s of steps) {
      assert.match(s.active, /있어요$/, s.active);
      assert.doesNotMatch(s.waiting, /있어요|했어요|끝났어요/, "대기 줄이 이미 하는 중 · 끝난 것처럼 읽힌다");
      assert.doesNotMatch(`${s.waiting}${s.active}${s.done}`, /\d|초|%|단계/, "문면에 숫자 · 시간 · 단계 번호가 들어갔다");
    }
  }
  assert.ok(prepStepsFor("voice")[1].active.includes("첫마디"));
  assert.ok(prepStepsFor("messenger")[1].active.includes("첫 메시지"));
  // 체크는 신호로만 오른다 — 모르는 값 무시 · 줄지 않음 · 뒤 단계 신호는 앞 단계도 끝났다는 뜻.
  assert.equal(advancePrepDone(0, "scenario"), 1);
  assert.equal(advancePrepDone(1, "opening"), 2);
  assert.equal(advancePrepDone(0, "saved"), 3);
  assert.equal(advancePrepDone(2, "scenario"), 2, "늦게 온 앞 단계 신호가 체크를 지웠다");
  assert.equal(advancePrepDone(1, "bogus"), 1);
  assert.equal(advancePrepDone(1, undefined), 1);
  assert.deepEqual([0, 1, 2].map((i) => prepStepState(i, 1)), ["done", "active", "waiting"]);
  assert.deepEqual([0, 1, 2].map((i) => prepStepState(i, 3)), ["done", "done", "done"]);
  // 낭독 — 방금 끝난 단계 + 지금 하는 단계.
  const voice = prepStepsFor("voice");
  assert.equal(prepAnnouncement(voice, 0), "지금은 훈련 내용을 고르고 있어요.");
  assert.equal(prepAnnouncement(voice, 1), "훈련 내용을 골랐어요. 지금은 상대가 할 첫마디를 만들고 있어요.");
  assert.equal(prepAnnouncement(voice, 3), "훈련을 열 준비가 끝났어요.");
  // 안심 문구는 오래 걸릴 때만.
  assert.ok(slowPrepHints([{ afterMs: 0, text: "a" }, { afterMs: 8000, text: "b" }]).every((h) => h.afterMs > 0));
  assert.equal(prepTipIndex(0), 0);
  assert.equal(prepTipIndex(PREP_TIP_INTERVAL_MS * PREP_TIPS.length), 0, "요령은 돌아가며 보인다");
  assert.equal(prepTipIndex(PREP_TIP_INTERVAL_MS * 2, 2), 0, "요령 개수만큼 돈다");
  const screen = codeOnly("src/components/TrainingPrepScreen.tsx");
  for (const banned of [/\/3/, /%/, /진행률/, /formatElapsed/, /PREP_USUAL_LINE/, /e2-wait-bar/, /text-\[96px\]/]) {
    assert.doesNotMatch(screen, banned, `준비 화면에 ${banned}`);
  }
  assert.match(screen, /role="status" aria-live="polite" className="sr-only"/, "단계 변화를 낭독하는 라이브 영역이 없다");
  assert.match(screen, /prepAnnouncement\(steps, doneCount\)/);
  assert.match(screen, /prepStepState\(index, doneCount\)/, "체크는 서버 신호(doneCount)로만 정한다");
  assert.match(screen, /state === "active" \? step\.active : step\.waiting/, "대기 줄에 '…하고 있어요'를 쓰면 하지 않는 일을 한다고 말한다");
  assert.match(screen, /state === "active" \? step\.active : step\.waiting/, "대기 줄에 '…하고 있어요'를 쓰면 하지 않는 일을 한다고 말한다");
});

test("[G702] 난이도 화면 — 준비 단계는 createSession 스트리밍 신호와 최종 응답으로만 오른다(시간으로 올리지 않는다)", () => {
  const code = codeOnly("src/app/scenarios/difficulty/page.tsx");
  assert.match(code, /\(stage\) => setPrepDone\(\(done\) => advancePrepDone\(done, stage\)\)/);
  assert.match(code, /setPrepDone\(PREP_ALL_DONE\);/);
  assert.match(code, /setPrepDone\(0\);/, "다시 시작할 때 체크를 비운다");
  const setters = code.match(/setPrepDone\(/g) ?? [];
  assert.equal(setters.length, 3, "setPrepDone 호출이 늘었다 — 신호 아닌 곳에서 체크를 올리지 않는지 확인하라");
  assert.doesNotMatch(code, /setInterval\([^)]*setPrepDone|setTimeout\([^)]*setPrepDone/, "시간으로 체크를 올린다");
  assert.match(code, /doneCount=\{prepDone\}/);
  // 클라 래퍼는 onPrepStage가 있을 때만 스트리밍으로 부르고, 단일 헬퍼(callable.ts)를 거친다(G155).
  const wrapper = codeOnly("src/lib/api/createSession.ts");
  assert.match(wrapper, /callCallableStream</);
  const callable = codeOnly("src/lib/api/callable.ts");
  assert.match(callable, /callable\.stream\(request, \{ signal: abort\.signal \}\)/);
  assert.equal((callable.match(/rethrowAfterSignal\(err\)/g) ?? []).length, 2, "두 호출 모두 같은 감지 지점(G156)을 거친다");
  // 서버 단계 이름과 클라 단계 이름이 같다(G700 짝).
  const server = readFileSync("functions/src/session/prepStages.ts", "utf8");
  assert.match(server, /CREATE_SESSION_PREP_STAGES = \["scenario", "opening", "saved"\] as const/);
});

// G703 — §100.5(2026-10-22 실기 신고: 카드사 부정결제 사칭 × 초급 준비 화면에 "검찰·경찰·금감원은…"이 먼저 나왔다).
test("[G703] 준비 화면 요령 — 시나리오 사칭 유형에 맞고 · 문장은 앱 안 기존 문구 그대로 · 메신저에 '전화를 끊' 0", async () => {
  const { prepTipsFor, PREP_TIP_KIND_BY_SCENARIO, PREP_TIPS } = await import("./e2Prep.ts");
  const report = readFileSync("functions/src/report/analyzeConversation.ts", "utf8");
  const dir = "src/content/scenarios";
  const ids: { id: string; channel: "voice" | "messenger" }[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts") && !["index.ts", "escalation.ts"].includes(x))) {
    const src = readFileSync(`${dir}/${f}`, "utf8");
    const id = src.match(/_SCENARIO_ID = "([^"]+)"/)?.[1];
    if (id) ids.push({ id, channel: /channel: "messenger"/.test(src) ? "messenger" : "voice" });
  }
  assert.ok(ids.length >= 17, `시나리오가 ${ids.length}개뿐이다`);
  const rows: string[] = [];
  for (const { id, channel } of ids) {
    assert.ok(PREP_TIP_KIND_BY_SCENARIO[id], `${id}: 요령 유형 판정표에 없다 — 판정표에 한 줄을 더할 것`);
    const tips = prepTipsFor(id, channel);
    assert.ok(tips.length >= 2, id);
    for (const tip of tips) {
      assert.ok(PREP_TIPS.includes(tip) || report.includes(`"${tip}"`), `${id}: 앱 안 기존 문구가 아닌 요령 — ${tip}`);
      if (channel === "messenger") assert.ok(!tip.includes("전화를 끊"), `${id}: 메신저에 통화 전용 행동`);
    }
    const kind = PREP_TIP_KIND_BY_SCENARIO[id];
    // 기관(검찰 · 경찰 · 금감원) 문장은 그 기관 사칭에만.
    assert.equal(tips.includes(PREP_TIPS[0]), kind === "institution", `${id}: 기관 요령이 맞지 않는 시나리오에 나온다`);
    if (kind === "family") assert.ok(tips[0].includes("그 사람이 맞는지"), id);
    if (kind === "smishing") assert.equal(tips[0], PREP_TIPS[1], id);
    rows.push(`${id} | ${kind} | ${tips[0]}`);
  }
  // 신고 재현 — 카드사 시나리오의 첫 요령은 기관 문장이 아니다.
  assert.notEqual(prepTipsFor("card-company-impersonation", "voice")[0], PREP_TIPS[0]);
  // 표에 없는 시나리오는 공통 요령만(기관 · 링크 문장 0).
  assert.ok(!prepTipsFor("unknown-scenario", "voice").includes(PREP_TIPS[0]));
  console.log(`[G703] 시나리오 ${ids.length}개\n${rows.join("\n")}`);
  const screen = codeOnly("src/components/TrainingPrepScreen.tsx");
  assert.match(screen, /prepTipsFor\(scenarioId, channel\)/, "준비 화면이 시나리오에 맞춘 요령을 쓰지 않는다");
  assert.match(codeOnly("src/app/scenarios/difficulty/page.tsx"), /scenarioId=\{scenarioId\}/);
});

test("[G653] 경계 판 — 진입은 세션 생성 뒤(훈련 화면 코드 무변경) · 종료는 사실 공개 문장과 함께", async () => {
  const { entryBoardCopy, EXIT_BOARD, ENTRY_BOARD_MS } = await import("./e2Prep.ts");
  assert.equal(entryBoardCopy("voice").title, "지금부터 훈련");
  assert.ok(entryBoardCopy("messenger").lines[0].includes("메신저"));
  assert.ok(ENTRY_BOARD_MS <= 1500, "진입 판이 너무 오래 머문다");
  const difficulty = codeOnly("src/app/scenarios/difficulty/page.tsx");
  assert.match(difficulty, /setEntryBoardTo\(destination\);/, "세션 생성 성공 뒤 판을 보인다");
  const startSelf = difficulty.slice(difficulty.indexOf("const startSelfSession"), difficulty.indexOf("const handleStart"));
  assert.ok(!/router\.push\(/.test(startSelf), "판 없이 바로 가는 옛 경로가 남았다");
  // 판은 "바로 시작"과 타이머가 겹쳐도 한 번만 이동한다 · 판으로 포커스를 옮긴다.
  assert.match(difficulty, /if \(enteredRef\.current\) return;/);
  assert.match(difficulty, /focusOnMount/);
  // 통화 · 메신저 화면에는 경계 판을 넣지 않는다(받기 탭 오디오 잠금 해제 경로 무변경).
  // UX D-178 — 판은 준비 화면이 같은 방에서 그린다(`board`).
  assert.match(codeOnly("src/components/TrainingPrepScreen.tsx"), /\{board \? \([\s\S]*<button type="button" className="go" onClick=\{board\.onEnter\}>\s*바로 시작/);
  for (const f of ["src/app/session/play/page.tsx", "src/components/MessengerChatRoom.tsx", "src/components/CallStartNotice.tsx", "src/components/MessengerStartNotice.tsx"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /BoundaryPanel|TrainingPrepScreen|entryBoardCopy/, f);
  }
  // 종료 — 경계 문장은 세 갈래(2인 · 0턴 · 그 밖) 모두에 있고, 사실 공개는 조건 없이 함께 나온다(조건 검사는 postSessionDisclosure.test.ts G445).
  const end = codeOnly("src/app/session/end/page.tsx");
  assert.equal(EXIT_BOARD.line, "여기부터는 실제 화면입니다.");
  assert.match(end, /const lead: readonly string\[\] = challenge\s*\? \[[^\]]*\]\s*: zeroTurn\s*\? ZERO_TURN_REASSURANCE\s*: \[EXIT_BOARD\.line, /);
  assert.match(end, /const tail: readonly string\[\] = challenge\s*\? \[EXIT_BOARD\.line, [^\]]*\]\s*: zeroTurn\s*\? \[EXIT_BOARD\.line, /);
  assert.ok(end.includes("{POST_SESSION_FACT_LEAD}") && end.includes("{POST_SESSION_FACTS.map("));
});

// G654~G655 — P4 리포트 머리 · 랜딩 · 로그인 · 챌린지(§97.8).
test("[G654 · D-177] 리포트 시각 — 서버 표기 'N초 시점'만 읽는다 · 다른 꼴이면 시간 막대 0 · 안 속으면 '끝까지 지켰어요'", async () => {
  const { parseMomentSeconds } = await import("./e2Layout.ts");
  assert.equal(parseMomentSeconds("101초 시점"), 101);
  assert.equal(parseMomentSeconds(" 0초 시점 "), 0);
  assert.equal(parseMomentSeconds("1분 41초"), null);
  assert.equal(parseMomentSeconds(undefined), null);
  const server = readFileSync("functions/src/report/analyzeConversation.ts", "utf8");
  assert.ok(server.includes("return `${elapsedSec}초 시점`;"), "서버 표기 꼴이 바뀌면 화면 파서도 같이 바꿀 것");
  const report = codeOnly("src/app/report/page.tsx");
  assert.match(report, /<Hall moments=\{momentOrder\} endSeconds=\{endSeconds\}/);
  // 시각을 못 읽거나 끝을 모르면 시간 줄 대신 문만 차례로 늘어놓는다(번호 = 순서). 판정은 momentTrack T1.
  const hall = codeOnly("src/components/ui/drill/Hall.tsx");
  assert.match(hall, /momentTrack\(moments\.map\(\(m\) => m\.seconds\), endSeconds, /);
  assert.ok(hall.includes("const list = moments.length > 0 && !track?.tabs;") && hall.includes("{seconds === null ? i + 1 : formatClock(seconds)}"));
  assert.match(report, /\{report\.wasDeceived && \(\s*<>\s*<br \/>\s*<b>다시 살펴볼 순간 \{report\.deceivedMoments\.length\}곳<\/b>/);
  assert.ok(report.includes("끝까지 지켰어요"));
  // AC-009 · AC-008 문장은 그대로 있다.
  // §104 · UX D-145 — AC-009 상태 줄은 판정표 함수(NS-1~NS-3)가 고른다.
  assert.ok(report.includes("{notDeceivedStatusText(report.tacticsUsed.length, report.userTurnCount)}"));
  const tacticsCopy = readFileSync("src/lib/report/reportTacticsCopy.ts", "utf8");
  assert.ok(tacticsCopy.includes("return NOT_DECEIVED_HEAD; // NS-1 · NS-3"));
  assert.ok(tacticsCopy.includes('export const NOT_DECEIVED_HEAD = "이번 훈련에서는 속지 않았습니다.";'));
  // 고른 순간의 대처 문장은 서버 `correctAction` 그대로(지어낸 말 0) · 속은 답은 초록이 아니다.
  assert.match(report, /\{LEAVE_TITLE\}[\s\S]{0,500}<p className="d">\{currentMoment\.correctAction\}<\/p>/);
  const { LEAVE_TITLE } = await import("../report/reportSummaryCopy.ts");
  assert.equal(LEAVE_TITLE, "다음에는 이렇게 나오세요");
  assert.ok(report.includes('<p className="say me">{currentExchange.answer}</p>'));
  const mine = css("src/app/drill.css").match(/\.say\.me\{[^}]*\}/g) ?? [];
  assert.equal(mine.length, 1);
  assert.match(mine[0], /background:var\(--paper\);color:var\(--ink\)/);
  assert.doesNotMatch(css("src/app/report/report.css").match(/\.now[^{}]*\{[^}]*\}/g)?.join("") ?? "--green", /--(?:green|leaf|deep)|background/, "속은 답이 칭찬처럼 칠해졌다");
});

test("[G655 · D-178] 랜딩 · 로그인 · 챌린지 — 큰 제목 · 시작 단추 · 법적 링크 스위치 유지 · Google 표시는 흰 칸 위의 원색 로고", () => {
  const landing = codeOnly("src/app/page.tsx");
  assert.match(landing, /<Link href="\/login" className="go">\s*훈련 시작하기/);
  assert.ok(landing.includes("<LegalLinks"), "법적 링크 자리(SHOW_LEGAL_LINKS)가 빠졌다");
  assert.ok(landing.includes("진짜 전화 · 문자는 오지 않습니다"), "앱 안 체험 고지가 빠졌다");
  const login = codeOnly("src/app/(auth)/login/page.tsx");
  // 디자인 개선 1차(Q4) — 제목은 가치 중심 문구 상수(`LOGIN_TITLE_LINES`)로, 화면은 첫 화면과 같은 초록 방.
  assert.match(login, /<h1 className="h-sign">\s*<span>\{LOGIN_TITLE_LINES\[0\]\}<\/span> <span>\{LOGIN_TITLE_LINES\[1\]\}<\/span>\s*<\/h1>/);
  assert.match(login, /className="go"\s+onClick=\{handleSignIn\}[\s\S]*<i className="g">\s*<svg[\s\S]*<\/i>\s*Google로 로그인/);
  assert.match(css("src/app/(auth)/login/login.css"), /\.g\{[^}]*background:#fff\}/);
  const challenge = codeOnly("src/app/challenge/create/page.tsx");
  assert.match(challenge, /<h1 ref=\{doneTitleRef\} tabIndex=\{-1\} className="h2">\s*링크가 만들어졌습니다/);
  assert.ok(!challenge.includes("보냈어요"), "앱은 링크를 만들 뿐 보내지 않는다");
});

// G704~G706 — §103(UX D-144 · DECISIONS #218 · 2026-10-22 실기 피드백 3건). 화면은 이 러너에서 렌더할 수 없어 소스로 본다
// (실측 표는 docs/Architecture.md §103).
test("[G704 · D-178] 준비 화면 — 지금 하는 단계는 글과 표로 갈리고 그 단계의 등이 숨 쉰다 · 원 안의 점 세 개(LoadingDots)는 쓰지 않는다 · reduced-motion이면 멈춘다", () => {
  const screen = codeOnly("src/components/TrainingPrepScreen.tsx");
  assert.doesNotMatch(screen, /LoadingDots|<Wait/, "진행 중 표시로 점 · 화살 세 개를 다시 쓴다");
  assert.match(screen, /className=\{state === "done" \? "done" : state === "active" \? "now" : ""\}/);
  assert.match(screen, /<ReadyRoom skin=\{skin\} lit=\{board \? 3 : doneCount\}>/, "등은 서버가 끝낸 단계 수로만 켠다");
  assert.match(codeOnly("src/components/ui/drill/ReadyRoom.tsx"), /i < lit \? " on" : i === lit \? " now" : ""/);
  const ready = css("src/app/scenarios/ready.css");
  // 세 상태의 표가 서로 다르다: 빈 원 → 굵은 원 → 체크.
  assert.match(ready, /\.steps i\{[^}]*border:2px solid/);
  assert.match(ready, /\.steps \.now i\{border-width:7px/);
  assert.match(ready, /\.steps \.done i\{[^}]*url\("data:image\/svg/);
  assert.match(ready, /\.lamp\.now\{animation:s-breathe [^}]*infinite/, "진행 중 등이 움직이지 않는다");
  assert.match(ready, /@media\(prefers-reduced-motion:reduce\)\{\.lamp\.now\{animation:none;opacity:\.35\}\}/, "reduced-motion에서 등이 멈추지 않는다");
});

/** CSS에서 `min`px보다 작은 글씨를 쓰는 규칙(clamp는 가장 작은 값). */
const smallText = (code: string, min: number) =>
  [...code.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .filter(([, , body]) => [...body.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].some((m) => Number(m[1]) < min))
    .map(([, selector]) => selector.trim());

test("[G705 · D-178] 통화 벨 직전 고지 — 고지 ①과 '준비됐어요'는 아래에 붙고(sticky) · 고지 ①②는 17px 이상 · 카드 항목은 라벨 · 값 한 줄", () => {
  const notice = codeOnly("src/components/CallStartNotice.tsx");
  assert.match(notice, /<div className="foot">\s*<div className="wrap">\s*<p>\{PREROLL_NOTICE\}<\/p>\s*<button type="button" className="go" onClick=\{onConfirm\}>/, "주 버튼이 화면 밖으로 밀릴 수 있다");
  const ready = css("src/app/scenarios/ready.css");
  assert.match(ready, /\.foot\{position:sticky;bottom:0;/);
  assert.match(ready, /\.foot p\{font-weight:700;font-size:17px;/, "합성 음성 고지 크기가 줄었다");
  assert.ok(notice.includes("<li>{PRE_CALL_NOTICE.stopHint}</li>"));
  assert.match(ready, /\.nt li\{[^}]*font-size:18px;/, "종료 안내 크기가 줄었다");
  assert.match(notice, /<div key=\{row\.label\}>\s*<dt>\{row\.label\}<\/dt>[\s\S]*?<dd>/);
  assert.match(ready, /\.card dl div\{display:flex;/);
  // 글자 크기 하한 — 16px 미만 글씨 0(고지 ①이 16px로 주는 낮은 화면 포함). 예외 하나: 전화 그림 속 시계(.lock)는 확대해 그리는 장식이다(낭독 밖).
  assert.deepEqual([...new Set(smallText(ready, 16))], [".lock"]);
  assert.match(codeOnly("src/components/ui/drill/ReadyRoom.tsx"), /<div className="sc" aria-hidden="true">[\s\S]*<div className="lock" \/>/);
  assert.deepEqual(smallText(".a{font-size:15px}.b{font:700 14px/1.2 x}.c{font-size:clamp(13px,4vw,20px)}.d{font-size:16px}", 16), [".a", ".b", ".c"], "역검증");
});

test("[G706 · D-178] 시나리오 목록 묶음 제목 — 목록 이동 대상 · 16px 이상 굵은 글씨 · 개수(낭독 · 목록 단추)", () => {
  const groups = codeOnly("src/components/ScenarioPanelGroups.tsx");
  const h2 = groups.slice(groups.indexOf("<h2"), groups.indexOf("</h2>"));
  assert.match(h2, /^<h2 id=\{group\.id\} data-toc-target>/, "목록 이동 대상 표시가 빠졌다");
  assert.match(h2, /<span className="sr-only"> \{group\.items\.length\}개<\/span>/);
  assert.match(groups, /<section key=\{group\.id\} aria-labelledby=\{group\.id\}/);
  for (const file of SCENARIO_LISTS) assert.match(codeOnly(file), /label: `\$\{group\.label\} \(\$\{group\.entries\.length\}\)`/, `${file}: 목록 단추에 개수가 없다`);
  const list = css("src/app/scenarios/list.css");
  assert.match(list, /\.grp h2\{[^}]*font-size:17px;font-weight:700/);
  assert.deepEqual(smallText(list, 16), [], "16px 미만 글씨");
});

// G707 — §103.5(실기 신고 2026-10-22 · 삼성 키보드 답장 알약). 훈련 대화 입력칸 3곳은 키보드 추천 끔 묶음을 쓴다.
test("[G707] 훈련 대화 입력칸(메신저 · 통화 텍스트 2곳) — 키보드 추천 · 자동 완성 · 자동 수정 끔 · 우회 속성 0", async () => {
  const { TRAINING_INPUT_NO_SUGGEST } = await import("../messenger/keyboardViewport.ts");
  assert.equal(TRAINING_INPUT_NO_SUGGEST.autoComplete, "off", "Chromium이 NO_SUGGESTIONS로 넘기는 신호");
  assert.equal(TRAINING_INPUT_NO_SUGGEST.autoCorrect, "off");
  assert.equal(TRAINING_INPUT_NO_SUGGEST.spellCheck, false);
  const cases: [string, string][] = [
    ["src/components/MessengerChatRoom.tsx", "messenger-chat-input"],
    ["src/app/session/play/page.tsx", "realtime-text-input"],
    ["src/app/session/play/page.tsx", "chat-input"],
  ];
  for (const [file, id] of cases) {
    const code = codeOnly(file);
    const at = code.indexOf(`id="${id}"`);
    assert.ok(at > -1, `${file} ${id} 없음`);
    const tag = code.slice(at, code.indexOf("/>", at));
    assert.ok(tag.includes("{...TRAINING_INPUT_NO_SUGGEST}"), `${id}: 키보드 추천 끔 묶음이 없다`);
    assert.ok(!/one-time-code|type="password"|contentEditable/.test(tag), `${id}: 우회 속성`);
  }
});
