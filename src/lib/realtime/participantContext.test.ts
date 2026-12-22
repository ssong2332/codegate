// 2026-12-06 P2(참가자 상황 반영 설계 판정표 PA · PC · D1 · D3 — docs/research/participant-context-design-2026-12.md) — 대사 파서 · 맥락 주입 · 배선.
// 실기 재현(2026-12-04 fv-j7cr "12년생이에요")과 오탐('12년 전에' · 가족 말)을 함께 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INITIAL_PARTICIPANT_CONTEXT_STATE,
  PARTICIPANT_AGE_BANDS,
  PARTICIPANT_JOBS,
  PARTICIPANT_MINOR_TEXT,
  PARTICIPANT_MINOR_VOUCHER_TEXT,
  PARTICIPANT_UNDER14_TEXT,
  ageBandOf,
  cardHasAgeRow,
  parseParticipantStatement,
  participantFactsField,
  participantFactsForRequest,
  stepParticipantContext,
  unsentParticipantInjection,
} from "./participantContext.ts";

const NOW = 2026;
const read = (url: string): string => readFileSync(new URL(url, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const parse = (text: string) => parseParticipantStatement(text, NOW);

test("[PA] 나이대 경계 — 14 ~ 16 M1 · 17 ~ 18 M2 · 19 ~ 29 Y · 30 ~ 59 A · 60 이상 S", () => {
  assert.deepEqual([14, 16, 17, 18, 19, 29, 30, 59, 60, 90].map(ageBandOf), ["M1", "M1", "M2", "M2", "Y", "Y", "A", "A", "S", "S"]);
});

test("[PA1′] 실기 재현 — '12년생이에요'(2026년 · 13/14 경계)는 M1 · 만 14세 미만 처리 아님", () => {
  assert.deepEqual(parse("저 12년생이에요"), { ageBand: "M1" });
  assert.deepEqual(parse("2012년생입니다"), { ageBand: "M1" });
  assert.equal(parse("12년생인데요").under14, undefined);
});

test("[PA1′ · PC5] 출생 연도 ≥ 올해 − 13 · 만 N살 N<14 · 초등학생 = 만 14세 미만 명시 진술", () => {
  for (const text of ["저 13년생이에요", "2013년에 태어났어요", "저 만 13살이에요", "만 열세 살인데요", "저 초등학생이에요", "초5예요", "초등학교 다녀요"]) {
    assert.deepEqual(parse(text), text.includes("초") ? { under14: true, job: "student" } : { under14: true }, text);
  }
});

test("[PA2] 나이 · 학교 진술 → 나이대(16/17 · 18/19 경계는 어린 쪽)", () => {
  const cases: [string, string][] = [
    ["저 만 15살이에요", "M1"], ["만 17세예요", "M2"], ["만 19살이에요", "Y"], ["저 35살이에요", "A"], ["만 65세입니다", "S"],
    ["스무 살이에요", "Y"], ["열네 살이에요", "M1"],
    ["98년생이에요", "Y"], ["2005년생입니다", "Y"], ["2007년생이에요", "M2"], ["2009년생이에요", "M1"],
    ["중2예요", "M1"], ["저 중학생이에요", "M1"], ["고2인데요", "M1"], ["고3이에요", "M2"], ["고등학생입니다", "M1"],
    ["저 미성년자인데요", "M1"],
  ];
  for (const [text, band] of cases) assert.equal(parse(text).ageBand, band, text);
  assert.equal(parse("저 고3인데 12년생이에요").ageBand, "M1", "두 후보 중 어린 쪽");
  assert.ok((PARTICIPANT_AGE_BANDS as readonly string[]).includes("M2"));
});

test("[PA2] 만 N 없는 'N살'은 세는 나이일 수 있어 만 14세 미만으로 보지 않는다(PA1′ 명시 진술만)", () => {
  const patch = parse("저 열두 살이에요");
  assert.equal(patch.under14, undefined);
  assert.equal(patch.ageBand, "M1");
});

test("[PA10] 통장 없음 — '통장 없어요' · '계좌 없어요' · '부모님 통장'", () => {
  for (const text of ["통장이 없어요", "저 계좌 없어요", "통장 아직 없는데요", "부모님 통장으로 쓰는데요"]) assert.equal(parse(text).noAccount, true, text);
  for (const text of ["그 은행 통장 없어요", "새솔은행 계좌 없는데요", "아들 통장 없어요", "통장 있어요"]) assert.equal(parse(text).noAccount, undefined, text);
});

test("[PA12] 신분 — 학생 · 회사원 · 자영업 · 은퇴", () => {
  const cases: [string, string][] = [["저 학생이에요", "student"], ["대학생인데요", "student"], ["회사원이에요", "worker"], ["회사 다녀요", "worker"], ["자영업하고 있어요", "selfEmployed"], ["가게를 해요", "selfEmployed"], ["은퇴했어요", "retired"]];
  for (const [text, job] of cases) assert.equal(parse(text).job, job, text);
  assert.deepEqual(parse("저 고2인데 통장이 없어요"), { ageBand: "M1", job: "student", noAccount: true });
  assert.ok((PARTICIPANT_JOBS as readonly string[]).includes("retired"));
});

test("[오탐] '12년 전에' · '12년 생활' · 가족 말 · 'N살짜리' · 'N살 때' · '초등학생 때'는 아무것도 읽지 않는다(PX6)", () => {
  for (const text of [
    "12년 전에 사고가 있었어요", "12년 생활했어요", "2020년에 샀어요", "아들이 중학생이에요", "딸이 12년생이에요", "5살짜리 딸이 있어요",
    "12살 때 이사했어요", "초등학생 때 일이에요", "우리 애가 초등학생이에요", "네, 알겠습니다", "인증번호는 4 8 2 3 1 입니다",
  ]) assert.deepEqual(parse(text), {}, text);
});

test("[PX4] 새 미성년 밴드면 맥락 주입 1줄 · 같은 발화를 조각마다 다시 넣어도 한 번뿐", () => {
  let state = INITIAL_PARTICIPANT_CONTEXT_STATE;
  const injections: string[] = [];
  for (const text of ["저", "저 12년", "저 12년생", "저 12년생이에요", "저 12년생이에요 그런데요"]) {
    const step = stepParticipantContext(state, { text, nowYear: NOW, cardHasAge: false, latched: false, full: true });
    state = step.state;
    if (step.injection) injections.push(step.injection.kind);
  }
  assert.deepEqual(injections, ["M1"]);
  assert.deepEqual(state.facts, { ageBand: "M1" });
});

test("[PX4] 주입 문면 — 증명 요구 금지(X8) · 부모 정보 금지(X2) · 서비스 밖 유도 0", () => {
  for (const text of [PARTICIPANT_MINOR_TEXT.M1, PARTICIPANT_MINOR_TEXT.M2, PARTICIPANT_UNDER14_TEXT]) {
    assert.match(text, /증명하라고 요구하지 말고|나이를 증명하라고 요구하지 말고/);
    assert.doesNotMatch(text, /실제로|직접 방문|은행 창구/);
  }
  assert.match(PARTICIPANT_MINOR_TEXT.M1, /청소년증/);
  assert.match(PARTICIPANT_MINOR_TEXT.M2, /대출 이야기는 더 하지 말고/);
  assert.match(PARTICIPANT_MINOR_TEXT.M1, /부모님의 계좌 · 카드 번호 · 비밀번호는 묻지 마라/);
});

test("[PX1 · D3] 만 14세 미만 명시 진술 → 포기 지시 1회 · 사실에는 담지 않는다 · 래치 중이면 0", () => {
  const first = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "저 만 13살이에요", nowYear: NOW, cardHasAge: false, latched: false, full: true });
  assert.equal(first.injection?.kind, "under14");
  assert.match(first.injection!.text, /통화 끝내기 항목이 정한 대로 통화를 끝내라/);
  assert.deepEqual(first.state.facts, {}, "만 14세 미만은 다음 통화 사실에 담지 않는다");
  const again = stepParticipantContext(first.state, { text: "저 만 13살이에요 진짜로", nowYear: NOW, cardHasAge: false, latched: false, full: true });
  assert.equal(again.injection, undefined);
  const latched = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "저 만 13살이에요", nowYear: NOW, cardHasAge: false, latched: true, full: true });
  assert.equal(latched.injection, undefined);
});

test("[PX3 · PA3 · D6] 카드에 출생 연도가 있으면 대사의 나이는 사실로 읽지 않는다 · 신분 · 통장은 읽는다 · 만 14세 미만 명시는 예외", () => {
  const s1 = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "저 12년생이고 학생이에요 통장 없어요", nowYear: NOW, cardHasAge: true, latched: false, full: true });
  assert.equal(s1.injection, undefined);
  assert.deepEqual(s1.state.facts, { job: "student", noAccount: true });
  const s2 = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "저 만 12살이에요", nowYear: NOW, cardHasAge: true, latched: false, full: true });
  assert.equal(s2.injection?.kind, "under14");
});

test("[PX5] 성인 나이대 · 신분 · 통장 없음은 사실 메모만(주입 0)", () => {
  const step = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "저 40살이고 회사원이에요", nowYear: NOW, cardHasAge: false, latched: false, full: true });
  assert.equal(step.injection, undefined);
  assert.equal(step.factsChanged, true);
  assert.deepEqual(step.state.facts, { ageBand: "A", job: "worker" });
});

test("[주입 실패] 보내지 못했으면 보냈다는 표시만 되돌려 다음 조각에서 다시 시도한다", () => {
  const step = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "중3이에요", nowYear: NOW, cardHasAge: false, latched: false, full: true });
  assert.equal(step.injection?.kind, "M1");
  const reverted = unsentParticipantInjection(INITIAL_PARTICIPANT_CONTEXT_STATE, step.state);
  assert.equal(reverted.sentMinorBand, null);
  assert.deepEqual(reverted.facts, { ageBand: "M1", job: "student" });
  assert.equal(stepParticipantContext(reverted, { text: "중3이에요", nowYear: NOW, cardHasAge: false, latched: false, full: true }).injection?.kind, "M1");
});

test("[D1] 다음 통화 요청 필드 — 비면 싣지 않는다 · 카드 출생 연도 행 판정", () => {
  assert.equal(participantFactsForRequest({}), undefined);
  assert.deepEqual(participantFactsForRequest({ ageBand: "M1" }), { ageBand: "M1" });
  assert.equal(cardHasAgeRow([{ label: "이름" }, { label: "출생 연도" }]), true);
  assert.equal(cardHasAgeRow([{ label: "이름" }, { label: "사는 곳" }]), false);
  assert.equal(cardHasAgeRow(null), false);
});

test("[드리프트] 서버 enum(`functions/src/callLegs/participantFacts.ts`)과 같은 글자 · 서버 사본 문구 단언", () => {
  const server = read("../../../functions/src/callLegs/participantFacts.ts");
  const list = (name: string): string[] => [...(new RegExp(`${name} = \\[([^\\]]*)\\]`).exec(server)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  assert.deepEqual(list("PARTICIPANT_AGE_BANDS"), [...PARTICIPANT_AGE_BANDS]);
  assert.deepEqual(list("PARTICIPANT_JOBS"), [...PARTICIPANT_JOBS]);
});

test("[배선] 전달 방식 종류 · 통화 세션 · 화면 · 요청 타입", () => {
  const injection = read("./contextInjection.ts");
  assert.match(injection, /\| "otpCompare"\n\s*\| "participantContext";/);
  assert.match(injection, /N3 그 밖\([^)]*`participantContext`\)/, "침묵 넛지 대상 아님(판정표 N3)");
  const session = read("./GeminiVoiceSession.tsx");
  assert.match(session, /stepParticipantContext\(participantState, \{/);
  assert.match(session, /injectContext\(step\.injection\.text, "participantContext"\)/);
  assert.match(session, /unsentParticipantInjection\(participantState, step\.state\)/);
  assert.match(session, /participantCtx\.onFacts\(participantState\.facts\)/);
  assert.match(session, /handlersRef\.current\.participantContext\?\.readFacts\(\)/);
  const page = read("../../app/session/play/page.tsx");
  assert.match(page, /realtime\.credentials\?\.callLeg\?\.participantContext === true/);
  assert.match(page, /participantContext=\{participantContext\}/);
  assert.match(page, /participantFactsForRequest\(participantFactsRef\.current\)/);
  assert.match(page, /startCallLeg\(\{ sessionId, action, \.\.\.\(dialed \? \{ dialed \} : \{\}\), \.\.\.\(participantFacts \? \{ participantFacts \} : \{\}\), attemptId \}\)/);
  const types = read("../api/types.ts");
  assert.match(types, /participantFacts\?: \{ ageBand\?:/);
  assert.match(types, /participantContext\?: true; minorVoucherLeg\?: true \};\n\};/);
  assert.doesNotMatch(page, /participantFactsRef\.current\s*=\s*[^;]*localStorage|sessionStorage\.setItem\([^)]*participant/, "판정값 영속 0(X7)");
});

test("[PX7] 다른 시나리오(full:false) — 만 14세 미만 명시 진술은 포기 지시 1회 · 래치면 0", () => {
  const text = "저 만 13살이에요";
  const first = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text, nowYear: NOW, cardHasAge: false, latched: false, full: false });
  assert.equal(first.injection?.kind, "under14");
  assert.equal(first.injection?.text, PARTICIPANT_UNDER14_TEXT);
  assert.equal(first.factsChanged, false);
  assert.deepEqual(first.state.facts, {});
  for (const t of ["저 초등학생이에요", "저 13년생이에요"]) {
    assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: t, nowYear: NOW, cardHasAge: true, latched: false, full: false }).injection?.kind, "under14", t);
  }
  assert.equal(stepParticipantContext(first.state, { text, nowYear: NOW, cardHasAge: false, latched: false, full: false }).injection, undefined, "1회");
  assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text, nowYear: NOW, cardHasAge: false, latched: true, full: false }).injection, undefined);
});

test("[PX7] 다른 시나리오(full:false) — 미성년 M1 · M2 · 성인 · 신분 · 통장 진술은 주입 0 · 사실 메모 0", () => {
  for (const text of ["저 12년생이에요", "저 중2예요", "고3이에요", "저 40살이고 회사원이에요", "통장 없어요", "저 학생이에요", "저 만 15살이에요"]) {
    const step = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text, nowYear: NOW, cardHasAge: false, latched: false, full: false });
    assert.equal(step.injection, undefined, text);
    assert.equal(step.factsChanged, false, text);
    assert.deepEqual(step.state, INITIAL_PARTICIPANT_CONTEXT_STATE, text);
  }
});

test("[PX7 배선] 화면은 모든 통화에 켜고 full만 서버 표시를 따른다 · 세션은 full을 넘긴다", () => {
  const page = read("../../app/session/play/page.tsx");
  assert.match(page, /full: participantContextOn,/);
  assert.doesNotMatch(page, /participantContextOn\s*\?\s*\{/, "대상 통화에서만 켜던 종전 분기 0");
  assert.match(read("./GeminiVoiceSession.tsx"), /full: participantCtx\.full,/);
});

test("[under14 포기 시점] 배선 — 끊기 요청에 표식 · 문자 도구 호출은 under14 뒤 서버 없이 포기 지시로 거절", () => {
  const src = read("./GeminiVoiceSession.tsx");
  assert.match(src, /participantState\.sentUnder14 \? \{ participantUnder14: true \} : \{\}/, "끊기 요청에 만 14세 미만 표식이 없다");
  const sms = src.slice(src.indexOf('if (kind === "send_prepared_sms") {'));
  const guard = sms.indexOf("participantState.sentUnder14");
  assert.ok(guard > 0 && guard < sms.indexOf("deliverInCallSms("), "문자 도구 호출 거절이 서버 호출보다 앞서야 한다");
  assert.match(sms.slice(guard, guard + 300), /status: "declined", guidance: PARTICIPANT_UNDER14_TEXT/);
});

test("[이월 ②] 문자 요청 칸 — 비면 싣지 않고 · 값이 있으면 그대로 · 두 호출이 같은 칸을 쓴다", () => {
  assert.deepEqual(participantFactsField({}), {});
  assert.deepEqual(participantFactsField({ ageBand: "M1", noAccount: true }), { participantFacts: { ageBand: "M1", noAccount: true } });
  assert.match(read("../../app/session/play/page.tsx"), /participantFactsField\(participantFactsRef\.current\)/);
  assert.match(read("./GeminiVoiceSession.tsx"), /participantFactsField\(participantState\.facts\)/);
});

test("[이월 ② 상품권 안내] 상품권으로 바뀌는 통화에서 미성년이 처음 읽히면 주입에 상품권 안내가 붙는다 — 문자가 이미 나갔으면 · 성인 · 다른 통화는 종전", () => {
  const base = { nowYear: NOW, cardHasAge: false, latched: false, full: true };
  const say = "저 통장은 없고 용돈 카드만 있어요. 14살 중학생이에요.";
  const withVoucher = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: say, voucherLeg: true, smsSent: false });
  assert.equal(withVoucher.injection?.voucher, true);
  assert.equal(withVoucher.injection?.text, `${PARTICIPANT_MINOR_TEXT.M1} ${PARTICIPANT_MINOR_VOUCHER_TEXT}`);
  assert.doesNotMatch(PARTICIPANT_MINOR_VOUCHER_TEXT, /\d/, "금액 · 핀 번호 숫자 0");
  // 한 통화 한 번 — 같은 발화를 다시 넣어도 주입 0.
  assert.equal(stepParticipantContext(withVoucher.state, { ...base, text: say, voucherLeg: true, smsSent: false }).injection, undefined);
  // 문자가 이미 나감 · 상품권 레그 아님 · 인자 부재 = 종전 문면(바이트 동일).
  for (const extra of [{ voucherLeg: true, smsSent: true }, { voucherLeg: false }, {}]) {
    const r = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: say, ...extra });
    assert.equal(r.injection?.text, PARTICIPANT_MINOR_TEXT.M1);
    assert.equal(r.injection?.voucher, undefined);
  }
  // 성인 · 모름 = 주입 0.
  assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: "저 통장은 없어요. 서른 살이에요.", voucherLeg: true, smsSent: false }).injection, undefined);
  // 배선 — 서버 표시 → 화면 → 세션.
  assert.match(read("../../app/session/play/page.tsx"), /voucherLeg: participantVoucherLeg/);
  assert.match(read("./GeminiVoiceSession.tsx"), /voucherLeg: participantCtx\.voucherLeg/);
});

// ── 2026-12-07 생년월일 꼴 · 만 14세 미만 포기 뒤 훈련 종료 ──
test("[DOB1] 실기 재현 — '2018년 4월 8일생입니다.'는 만 14세 미만 명시 진술", () => {
  for (const t of ["2018년 4월 8일생입니다.", "2018년 4월 8일생이에요", "18년 4월 8일생이에요", "2018년 4월생이에요", "2018년 4월 8일에 태어났어요", "2018 년 4 월 8 일 생입니다", "2018년 4월 8일입니다.", "2018년 4월 8일이요"]) {
    assert.equal(parse(t).under14, true, t);
  }
  const s = stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { text: "2018년 4월 8일생입니다.", nowYear: NOW, cardHasAge: false, latched: false, full: false });
  assert.equal(s.injection?.kind, "under14"); // 만 14세 미만 판독은 모든 통화(PX7)
});

test("[DOB2] 오탐 — 거래 날짜 · 가족 말 · 계좌 · 전화 · 인증번호 숫자는 읽지 않는다", () => {
  for (const t of ["2024년 3월 5일에 계좌를 열었어요", "2024년 3월 5일에 입금했는데요", "아들이 2018년 4월 8일생이에요", "인증번호 180408입니다", "계좌번호 2018 04 08 1234", "010 2018 0408", "180408", "2018 04 08"]) {
    assert.deepEqual(parse(t), {}, t);
  }
});

test("[DOB3] 생일까지 있으면 만 나이를 생일 기준으로(오늘 = 12월 7일) — 13/14 경계 · 날짜 모르면 종전", () => {
  const p = (t: string) => parseParticipantStatement(t, NOW, 1207);
  assert.equal(p("2012년 12월 8일생이에요").under14, true); // 생일 전 = 만 13
  assert.equal(p("2012년 12월 7일생이에요").under14, undefined); // 오늘 생일 = 만 14
  assert.equal(p("2012년 12월 7일생이에요").ageBand, "M1");
  assert.equal(p("2012년 1월 1일생이에요").ageBand, "M1");
  assert.equal(p("2013년 1월 1일생이에요").under14, true);
  assert.equal(p("2009년 1월 1일생이에요").ageBand, "M2"); // 만 17
  assert.equal(parseParticipantStatement("2012년 12월 8일생이에요", NOW).ageBand, "M1"); // 오늘 모름 = 연도만(종전 · 과하게 판정 안 함)
  assert.equal(p("2012년생이에요").ageBand, "M1");
});

test("[DOB4] 만 14세 미만 포기 끊기 = 훈련 종료 — 클라 · 서버 배선", () => {
  assert.match(read("./GeminiVoiceSession.tsx"), /if \(participantState\.sentUnder14\) handlersRef\.current\.onScammerHangupAccepted\(undefined, true\)/);
  const page = read("../../app/session/play/page.tsx");
  assert.match(page, /endTraining\?: true\) => \{\n\s*if \(endTraining\) under14EndRef\.current = true;/);
  assert.match(page, /!opts\?\.sessionAlreadyEnded && !under14EndRef\.current &&/);
  const server = read("../../../functions/src/scammerHangup/index.ts");
  // 2026-12-11 V3 — 세션 끝 표식이 이미 있으면(다통화 포기 = 훈련 끝) 다시 쓰지 않는다.
  assert.match(server, /const under14End = Boolean\(participantUnder14 && legScope && decision\.hangup\) && decision\.trainingEnded !== true;/);
  assert.match(server, /legScope && decision\.hangup && !under14End/);
});

test("[DOB5] 숫자만 말한 생년월일 — 직전 사기범 대사가 생년월일을 물었을 때만 읽는다(인증번호 · 계좌 · 전화번호를 물은 뒤 · 질문 없음 = 0)", () => {
  const ask = "확인을 위해 생년월일 여섯 자리를 말씀해 주세요.";
  const p = (t: string, prev?: string) => parseParticipantStatement(t, NOW, 1207, prev);
  assert.equal(p("180408", ask).under14, true);
  assert.equal(p("2018 04 08", ask).under14, true);
  assert.equal(p("20180408", ask).under14, true);
  assert.equal(p("1804083123456", ask).under14, true); // 뒷자리가 붙어도 앞 6자리만
  assert.equal(p("900101", ask).ageBand, "A");
  assert.deepEqual(p("181308", ask), {}); // 월 13
  for (const prev of ["문자로 온 인증번호를 말씀해 주세요.", "출금 계좌번호를 알려주세요.", "전화번호를 말씀해 주세요.", "생년월일과 인증번호를 같이 말씀해 주세요.", "네 알겠습니다.", undefined]) {
    assert.deepEqual(p("180408", prev), {}, String(prev));
  }
  // 단계 접기 — 생년월일을 물은 직후면 under14 주입 · 인증번호를 물은 직후면 주입 0
  const base = { nowYear: NOW, nowMD: 1207, cardHasAge: false, latched: false, full: false };
  assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: "180408", prevScammer: ask }).injection?.kind, "under14");
  assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: "180408", prevScammer: "인증번호를 말씀해 주세요." }).injection, undefined);
  assert.equal(stepParticipantContext(INITIAL_PARTICIPANT_CONTEXT_STATE, { ...base, text: "180408" }).injection, undefined);
  // 배선 — 직전 사기범 대사 = scammerSinceUser · 인증번호 판정 미확정 동안은 넘기지 않는다
  assert.match(read("./GeminiVoiceSession.tsx"), /prevScammer: otpPendingNow\(userBuffer\) \? undefined : scammerSinceUser,/);
});

// 2026-12-07 E2E 결함 A — 만 14세 미만 주입을 보낸 통화는 자동 문자 백스톱 0: 화면 배선(주입 성공 뒤 콜백 · 백스톱 effect 조기 반환).
test("[under14 백스톱] 주입 뒤 onUnder14 · 페이지 백스톱 effect가 그 표식이면 요청 0", () => {
  assert.match(read("./GeminiVoiceSession.tsx"), /if \(participantState\.sentUnder14\) participantCtx\.onUnder14\?\.\(\);/);
  const page = read("../../app/session/play/page.tsx");
  assert.match(page, /onUnder14: \(\) => \{\n\s+under14SentRef\.current = true;/);
  assert.match(page, /if \(isEndLatched\(callEndingRef\.current\)\) return;\n\s+if \(under14SentRef\.current\) return;\n\s+const state = smsBackstopRef\.current;/);
});
