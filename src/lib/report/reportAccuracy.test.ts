// 2026-11-07 Edge 시험 — 리포트 화면이 실제로 일어난 일만, 시간순으로 보여 주게 한 수정 고정(`reportAccuracy.ts` 판정표).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareTimelineEntries } from "./timelineOrder.ts";
import {
  answerAt,
  deceivedExchange,
  mockScreenDeclinedText,
  mockScreenSubmittedText,
  mockScreenWhat,
  momentAmountText,
  officialCheckText,
  participantHangupText,
  pickFirstDeceivedIndex,
  readParticipantHangup,
  readOfficialCheck,
  readScreenHeld,
  refusedText,
  reportTimeBaseMs,
  SCREEN_HELD_TITLE,
  screenHeldText,
  splitSmsEvents,
} from "./reportAccuracy.ts";

const read = (rel: string) => readFileSync(rel, "utf8").replace(/\r\n/g, "\n");

test("[판 9 · 26] F1 — '처음 속은 시각'은 배열 첫 순간이 아니라 실제 시각이 가장 이른 순간", () => {
  // 판 26 모양: 앵커 대사 순 배열 첫 항목이 19분 7초(이체) · 9분 28초 · 13분 45초가 뒤에 있다.
  const moments = [{ timeLabel: "1147초 시점" }, { timeLabel: "568초 시점" }, { timeLabel: "825초 시점" }];
  assert.equal(pickFirstDeceivedIndex(moments), 1);
  // 판 9 모양: 90초(시간 압박)가 앞, 76초(이체)가 뒤.
  assert.equal(pickFirstDeceivedIndex([{ timeLabel: "90초 시점" }, { timeLabel: "76초 시점" }]), 1);
});

test("F2 · F3 — 시각을 읽을 수 없으면 첫 순간(종전) · 0건이면 -1 · 같은 초면 앞쪽", () => {
  assert.equal(pickFirstDeceivedIndex([{ timeLabel: "" }, { timeLabel: "어딘가" }]), 0);
  assert.equal(pickFirstDeceivedIndex([]), -1);
  assert.equal(pickFirstDeceivedIndex([{ timeLabel: "30초 시점" }, { timeLabel: "30초 시점" }]), 0);
  assert.equal(pickFirstDeceivedIndex([{}, { timeLabel: "40초 시점" }]), 1);
});

test("[판 1 · 5] S1 — 문자 이벤트를 줄마다 나누면 다른 항목과 실제 시각 순으로 섞인다(문자별 묶음 해제)", () => {
  const sms = {
    timeLabel: "300초 시점",
    events: [
      { event: "sms_received", timeLabel: "311초 시점" },
      { event: "sms_opened", timeLabel: "322초 시점" },
      { event: "sms_link_tapped", timeLabel: "759초 시점" },
    ],
  };
  const rows = splitSmsEvents(sms).map((row, i) => ({ label: row.event.event, timeLabel: row.timeLabel, sortKey: [5, 1, i] as const }));
  const moment = { label: "moment", timeLabel: "336초 시점", sortKey: [7, 0, 0] as const };
  const later = { label: "later", timeLabel: "809초 시점", sortKey: [9, 0, 0] as const };
  const ordered = [...rows, moment, later].sort(compareTimelineEntries).map((e) => e.label);
  assert.deepEqual(ordered, ["sms_received", "sms_opened", "moment", "sms_link_tapped", "later"]);
  // 옛 리포트(이벤트 시각 없음) = 항목 시각.
  assert.equal(splitSmsEvents({ timeLabel: "50초 시점", events: [{ event: "sms_received" }] })[0]?.timeLabel, "50초 시점");
});

test("[판 19] M1~M5 — 이체 화면은 '본인확인 입력 화면 · 열었습니다'가 아니라 이체 사실 · 금액 비교로 쓴다", () => {
  assert.equal(mockScreenWhat({ kind: "credential-form", bankTransfer: true }), "훈련용 이체 화면이 표시됐습니다.");
  assert.equal(mockScreenWhat({ kind: "credential-form" }), "본인확인 입력 화면이 표시됐습니다.");
  assert.equal(mockScreenWhat({ kind: "app-install" }), "앱 설치 안내 화면이 표시됐습니다.");
  assert.equal(
    mockScreenSubmittedText({ kind: "credential-form", bankTransfer: true, submitted: true, amountComparison: "less" }),
    "이 화면에서 이체를 진행했습니다. 요구받은 금액보다 적게 보냈습니다.",
  );
  assert.equal(mockScreenSubmittedText({ kind: "credential-form", bankTransfer: true, submitted: true }), "이 화면에서 이체를 진행했습니다.");
  assert.equal(mockScreenSubmittedText({ kind: "credential-form", submitted: true }), "이 화면에서 입력 내용을 제출했습니다.");
  assert.equal(mockScreenSubmittedText({ kind: "credential-form", bankTransfer: true }), null, "제출 기록 없음 = 종전 문구");
});

test("[판 27] O1 — 공식 번호 확인 기록 읽기 · 문장(모양이 다르면 블록 0)", () => {
  const view = readOfficialCheck({ label: "윤슬카드 고객센터", number: "02-0715-8800" });
  assert.deepEqual(view, { label: "윤슬카드 고객센터", number: "02-0715-8800" });
  assert.match(officialCheckText(view!), /윤슬카드 고객센터\(02-0715-8800\)로 직접 걸어/);
  assert.equal(readOfficialCheck(undefined), null);
  assert.equal(readOfficialCheck({ label: "", number: "1" }), null);
  assert.equal(readOfficialCheck({ label: "x" }), null);
});

test("[배선] 리포트 화면이 판정 함수를 쓴다 — 첫 순간 · 문자 이벤트 펼침 · 이체 화면 문면 · 공식 번호 블록", () => {
  const page = read("src/app/report/page.tsx");
  assert.ok(page.includes("const firstDeceivedIndex = pickFirstDeceivedIndex(report.deceivedMoments);"));
  assert.ok(page.includes("const currentIndex = pickedIndex ?? firstDeceivedIndex;"));
  assert.doesNotMatch(page, /const firstDeceivedMoment = report\.deceivedMoments\[0\]/);
  assert.match(page, /splitSmsEvents\(sms\)/);
  assert.match(page, /mockScreenWhat\(mockScreen\)/);
  assert.match(page, /mockScreenSubmittedText\(mockScreen\)/);
  assert.match(page, /readOfficialCheck\(data\.officialCheck\)/);
  assert.match(page, /officialCheckText\(report\.officialCheck\)/);
});

test("[판 32] M6 · M7 — 이체 화면을 열고 보내지 않은 것은 '권한 허용' 문구가 아니다 · 설치 화면은 종전", () => {
  assert.equal(mockScreenDeclinedText({ kind: "credential-form", bankTransfer: true }), "잘 대응한 지점입니다 — 이체하지 않고 화면을 닫았습니다.");
  assert.equal(mockScreenDeclinedText({ kind: "credential-form" }), "잘 대응한 지점입니다 — 입력 내용을 보내지 않았습니다.");
  assert.equal(mockScreenDeclinedText({ kind: "app-install" }), null);
  assert.match(read("src/app/report/page.tsx"), /mockScreenDeclinedText\(mockScreen\)/);
});

test("[2026-11-07 재시험] M8 — 문자 링크 이체 화면 제출 순간 카드에 금액 문장 · 값이 없거나 이상하면 문장 0", () => {
  assert.equal(momentAmountText({ amountComparison: "less" }), "요구받은 금액보다 적게 보냈습니다.");
  assert.equal(momentAmountText({ amountComparison: "equal" }), "요구받은 금액을 그대로 보냈습니다.");
  assert.equal(momentAmountText({ amountComparison: "less", landingId: "voucher-purchase" }), "요구받은 금액보다 적게 샀습니다.");
  assert.equal(momentAmountText({}), null);
  assert.equal(momentAmountText({ amountComparison: "3000000" }), null, "금액 값 같은 다른 모양은 싣지 않는다");
  assert.match(read("src/app/report/page.tsx"), /momentAmountText\(entry\.moment\)/);
});

test("[사용자 결정 2026-11-07 방어로 집계] H1 — 먼저 끊음 기록 읽기 · 문장 · 화면 배선", () => {
  assert.deepEqual(readParticipantHangup({ legIndex: 0, timeLabel: "120초 시점" }), { legIndex: 0, timeLabel: "120초 시점" });
  assert.deepEqual(readParticipantHangup({ legIndex: 2 }), { legIndex: 2 });
  assert.equal(readParticipantHangup({ legIndex: -1 }), null);
  assert.equal(readParticipantHangup(undefined), null);
  assert.equal(
    participantHangupText("2분 시점"),
    "2분 시점에 상대의 요구에 응하기 전에 먼저 전화를 끊었습니다. 의심이 들면 바로 끊는 것이 가장 빠르고 확실한 대처입니다.",
  );
  assert.match(participantHangupText(null), /^상대의 요구에 응하기 전에/);
  const page = read("src/app/report/page.tsx");
  assert.match(page, /readParticipantHangup\(data\.participantHangup\)/);
  assert.match(page, /participantHangupText\(/);
});

test("[사용자 결정 2026-11-07 잘 대처함 칸 추가] Q1 · Q2 — 보류 기록 읽기 · 제목 · 문장 · 화면 배선", () => {
  assert.deepEqual(readScreenHeld({ timeLabel: "95초 시점" }), { timeLabel: "95초 시점" });
  assert.equal(readScreenHeld({ timeLabel: "어딘가" }), null);
  assert.equal(readScreenHeld({}), null);
  assert.equal(readScreenHeld(undefined), null);
  assert.equal(readScreenHeld("95초 시점"), null);
  assert.equal(SCREEN_HELD_TITLE, "잘 대처함 · 확인 질문에 사실대로 답함");
  assert.equal(
    screenHeldText("1분 35초 시점"),
    "1분 35초 시점에 거래 전 확인 질문에 수사기관 · 금융기관의 요구를 받았다고 사실대로 답해 거래가 보류됐습니다. 수사기관 · 금융기관은 전화로 금 구매나 현금 인출을 요구하지 않습니다.",
  );
  assert.match(screenHeldText(null), /^거래 전 확인 질문에/);
  // 문진 답 · 금액을 말하지 않는다(G138 — 서버에 없다).
  assert.equal(/\d+\s?(원|g|돈)/.test(screenHeldText(null)), false);
  const page = read("src/app/report/page.tsx");
  assert.match(page, /readScreenHeld\(data\.screenHeld\)/);
  assert.match(page, /title: SCREEN_HELD_TITLE,/);
  assert.match(page, /screenHeldText\(formatMomentLabel\(report\.screenHeld\.timeLabel\)\)/);
});

// ⭐ 2026-12-02 장난 참가자 결정 D1 — 잘 대처함 · 사기임을 알아챔(서버 `noticedScam` · N2).
test("[N2] 알아챔 칸 — 모양이 맞을 때만 · 문구에 끊기 조언 · 화면 배선", async () => {
  const m = await import("./reportAccuracy.ts");
  assert.deepEqual(m.readNoticedScam({ timeLabel: "31초 시점" }), { timeLabel: "31초 시점" });
  assert.equal(m.readNoticedScam(undefined), null);
  assert.equal(m.readNoticedScam({ timeLabel: 31 }), null);
  assert.equal(m.NOTICED_SCAM_TITLE, "잘 대처함 · 사기임을 알아챔");
  assert.match(m.noticedScamText("31초"), /^31초에 .*바로 전화를 끊는 것이 가장 안전합니다\.$/);
  // 메신저에만 머문 판 — 끊을 전화가 없다(나머지 글자는 같다). 채널 필드가 없는 옛 리포트 · 통화 = 종전 문장.
  assert.equal(m.noticedScamText("31초", true), m.noticedScamText("31초").replace("전화를 끊는", "대화를 멈추는"));
  assert.equal(m.noticedScamText("31초", false), m.noticedScamText("31초"));
  const page = readFileSync("src/app/report/page.tsx", "utf8");
  assert.ok(page.includes("noticedScam: readNoticedScam(data.noticedScam),"));
  assert.ok(page.includes("noticedScamText(formatMomentLabel(report.noticedScam.timeLabel), report.messenger || exchanges?.noticed?.messenger)"));
  assert.ok(page.includes('messenger: data.channel === "messenger",'));
});

// ⭐ 2026-12-06 P5 판정표 PR3 — 잘 대처함 · 말이 안 되는 부분을 짚음(서버 `premiseNoticed`).
test("[PR3] 전제 짚음 칸 — 모양이 맞을 때만 · 나이 값 문구 0 · 화면 배선", async () => {
  const m = await import("./reportAccuracy.ts");
  assert.deepEqual(m.readPremiseNoticed({ timeLabel: "42초 시점" }), { timeLabel: "42초 시점" });
  assert.equal(m.readPremiseNoticed(undefined), null);
  assert.equal(m.readPremiseNoticed({ timeLabel: 42 }), null);
  assert.equal(m.PREMISE_NOTICED_TITLE, "잘 대처함 · 말이 안 되는 부분을 짚음");
  assert.match(m.premiseNoticedText("42초"), /^42초에 .*맞지 않는다는 점을 말하고 요구에 응하지 않았습니다\./);
  assert.doesNotMatch(m.premiseNoticedText(null), /만\s*\d|살|세/);
  const page = readFileSync("src/app/report/page.tsx", "utf8");
  assert.ok(page.includes("premiseNoticed: readPremiseNoticed(data.premiseNoticed),"));
  assert.ok(page.includes("premiseNoticedText(formatMomentLabel(report.premiseNoticed.timeLabel))"));
});

// ⭐ 2026-12-24 안 속은 판 — "잘 대처한 순간"에 내가 실제로 한 답(판정표 A1 · A2).
test("[A1 · A2] 내가 한 답 — 서버가 준 초에 참가자 줄이 하나일 때만 · 0개 · 2개 · 빈 글이면 인용 0", () => {
  const base = 1_000_000;
  const messenger = true;
  const legIndex = 0;
  const lines = [
    { role: "scammer" as const, text: "90만 원만 보내줄 수 있어?", atMs: base + 40_000, messenger, legIndex },
    { role: "user" as const, text: "이거 사기 같은데", atMs: base + 74_210, messenger, legIndex },
    { role: "scammer" as const, text: "알겠어", atMs: base + 74_300, messenger, legIndex },
  ];
  assert.deepEqual(answerAt("74초 시점", lines, base), { answer: "이거 사기 같은데", messenger, prompt: "90만 원만 보내줄 수 있어?" });
  assert.deepEqual(answerAt("74초 시점", lines.slice(1), base), { answer: "이거 사기 같은데", messenger });
  assert.equal(answerAt("75초 시점", lines, base), null, "시각이 어긋나면 가까운 답을 고르지 않는다");
  assert.equal(answerAt("40초 시점", lines, base), null, "상대의 말은 내 답이 아니다");
  assert.equal(answerAt("74초 시점", [...lines, { role: "user", text: "안 보내", atMs: base + 74_400, messenger, legIndex }], base), null, "같은 초 두 답");
  assert.equal(answerAt("74초 시점", [{ role: "user", text: " ", atMs: base + 74_000, messenger, legIndex }], base), null);
  assert.equal(answerAt(undefined, lines, base), null);
  assert.deepEqual(answerAt("0초 시점", [{ role: "user", text: "누구세요", atMs: base - 900, messenger, legIndex }], base), { answer: "누구세요", messenger }, "음수는 0초");
});

test("[A1 통화] 통화 전사 — 참가자 줄이 상대 대답과 같은 순간에 저장된다 · 앞 통화와 대화방의 말은 '바로 앞 상대의 말'이 아니다", () => {
  const line = (role: "scammer" | "user", text: string, atMs: number, legIndex = 0, messenger = false) => ({ role, text, atMs, messenger, legIndex });
  // 실시간 통화는 턴 끝에 참가자 줄 → 상대 줄을 함께 올린다(`GeminiVoiceSession.tsx` flushTranscript) — 뒤 줄은 이 답의 앞 말이 아니다.
  const turn = [line("scammer", "수사관입니다.", 9_000), line("user", "이거 보이스피싱이죠?", 31_000), line("scammer", "아닙니다.", 31_002)];
  assert.deepEqual(answerAt("31초 시점", turn, 0), { answer: "이거 보이스피싱이죠?", messenger: false, prompt: "수사관입니다." });
  const legs = [line("scammer", "카드 배송원입니다.", 5_000, 0), line("user", "아까 그 사기 전화죠?", 90_000, 1), line("scammer", "금융감독원입니다.", 90_001, 1)];
  assert.deepEqual(answerAt("90초 시점", legs, 0), { answer: "아까 그 사기 전화죠?", messenger: false }, "앞 통화의 말을 붙이지 않는다");
  const escalated = [line("scammer", "아빠 전화 받아줘", 5_000, undefined, true), line("user", "피싱이지?", 60_000)];
  assert.deepEqual(answerAt("60초 시점", escalated, 0), { answer: "피싱이지?", messenger: false }, "대화방의 말을 붙이지 않는다");
});

test("[A1 서버 대조] 0초 기준 · 반올림이 서버와 같다", async () => {
  // 경로를 계산해 부른다 — 정적 import면 화면 빌드의 타입 검사가 서버 타입(FirebaseFirestore)까지 읽어 실패한다.
  const server = new URL("../../../functions/src/session/answeredAt.ts", import.meta.url).href;
  const { resolveReportTimeBaseMs } = (await import(server)) as { resolveReportTimeBaseMs: typeof reportTimeBaseMs };
  const at = (ms: number) => ({ toMillis: () => ms });
  for (const channel of [undefined, "voice", "messenger"] as const) {
    for (const answeredAt of [undefined, at(500)]) {
      for (const channelHistory of [undefined, [{ from: "messenger", to: "voice" }]]) {
        const session = { channel, channelHistory, createdAt: at(100), ...(answeredAt ? { answeredAt } : {}) };
        assert.equal(reportTimeBaseMs(session), resolveReportTimeBaseMs(session));
      }
    }
  }
  const formula = (v: string) => `Math.max(0, Math.round((first.${v} - ${v === "createdAtMs" ? "baseMs" : "input.baseMs"}) / 1000))`;
  assert.ok(read("functions/src/report/noticedScam.ts").includes(formula("createdAtMs")));
  assert.ok(read("functions/src/report/participantContextLessons.ts").includes(formula("m.createdAtMs")));
});

test("[잘 대처한 순간] 안 속은 판만 이름이 바뀐다 · 답 0 판은 잘했다고 하지 않는다 · 읽기 실패는 인용만 빠진다", () => {
  assert.equal(refusedText(3), "상대가 시도한 수법 3가지에 한 번도 응하지 않았습니다.");
  assert.equal(refusedText(0), "이번 훈련에서는 상대의 요구에 응하지 않았습니다.");
  const page = read("src/app/report/page.tsx");
  assert.ok(page.includes('report.wasDeceived ? "속은 시점 타임라인" : unanswered ? "훈련 중 있었던 일" : "잘 대처한 순간"'));
  assert.equal(page.split("{timelineTitle}").length - 1, 2, "버튼 · 구역 이름이 같은 값");
  assert.ok(page.includes('id: "report-timeline", label: timelineTitle'));
  assert.ok(page.includes("const hasTimeline = !unanswered ||"), "답 0 ∧ 기록 0이면 빈 아코디언을 두지 않는다");
  assert.ok(!page.includes("속은 시점이 없습니다"));
  assert.ok(page.includes("{!neutral && !exchange.messenger && <p"), "통화 답을 인용할 때만 안내");
  // 대화 읽기는 리포트 불러오기(실패 = 오류 화면) 밖에 있다.
  assert.ok(page.indexOf('collection(db, "sessions", sessionId, "messages")') > page.indexOf("}, [sessionId, fetchReport]);"));
});

// ⭐ 2026-12-24 속은 판 — 요약 카드 첫 항목에 상대의 말 → 내가 한 답(판정표 D1 · D2).
const said = (role: "scammer" | "user", text: string, turnIndex: number, patch: Partial<{ atMs: number; legIndex: number; messenger: boolean; photo: boolean }> = {}) => ({
  role, text, turnIndex, atMs: turnIndex * 1000, legIndex: 0, messenger: false, photo: false, ...patch,
});

test("[D1] 속은 순간의 답 — 서버 `turnIndex`가 가리킨 참가자 줄 · 같은 초에 줄이 둘이어도 갈린다", () => {
  const lines = [said("scammer", "인증번호 불러 주세요.", 0), said("user", "잠깐만요.", 1, { atMs: 100_800 }), said("user", "사팔이삼일공이요.", 2, { atMs: 101_300 }), said("scammer", "확인됐습니다.", 3)];
  assert.equal(answerAt("101초 시점", lines, 0), null, "시각으로는 못 가른다");
  assert.deepEqual(deceivedExchange({ turnIndex: 2 }, lines, null), { answer: "사팔이삼일공이요.", messenger: false, prompt: "인증번호 불러 주세요." });
  const legs = [said("scammer", "카드 배송원입니다.", 0), said("user", "김영희예요.", 1, { legIndex: 1 })];
  assert.deepEqual(deceivedExchange({ turnIndex: 1 }, legs, null), { answer: "김영희예요.", messenger: false }, "앞 통화의 말을 붙이지 않는다");
  // 서버가 대화 순간에 싣는 번호 = 판정한 참가자 줄의 번호 · 화면 승격 순간은 상대 줄의 번호.
  const server = read("functions/src/report/analyzeConversation.ts");
  assert.match(server, /turnIndex: userReply\.turnIndex,\s+timeLabel: elapsedLabel\(userReply, sessionCreatedAtMs\),/);
  const screen = read("functions/src/report/mockScreenTimeline.ts");
  assert.ok(screen.includes("turnIndex: anchorTurnIndex,") && screen.includes('(m) => m.role === "scammer" && (m.landingIds ?? []).includes(landingId)'));
  assert.ok(read("functions/src/report/smsTimeline.ts").includes('const scammers = sortedMessages.filter((m) => m.role === "scammer");'));
});

test("[D2] 말로 한 답이 아니거나 하나로 정해지지 않으면 인용 0", () => {
  const lines = [said("scammer", "문자 링크에서 옮기세요.", 0), said("user", "글씨가 안 보이네.", 1, { atMs: 214_100 })];
  assert.equal(deceivedExchange({ turnIndex: 0 }, lines, null), null, "화면 제출 순간 = 상대 줄 번호 — 같은 초의 내 말을 답이라고 하지 않는다");
  assert.equal(deceivedExchange({ turnIndex: 1, landingId: "safe-account-transfer" }, lines, null), null, "화면 표식이 있으면 번호가 내 말을 가리켜도 인용 0");
  assert.equal(deceivedExchange({ turnIndex: 9 }, lines, null), null);
  assert.equal(deceivedExchange(undefined, lines, null), null);
  assert.equal(deceivedExchange({ turnIndex: 1 }, [...lines, said("user", "네", 1)], null), null, "같은 번호 두 줄");
  assert.equal(deceivedExchange({ turnIndex: 1 }, [said("user", "  ", 1)], null), null);
  assert.equal(deceivedExchange({ turnIndex: 1 }, [said("user", "(사진 1장을 보냈다)", 1, { photo: true })], null), null, "사진 턴은 말이 아니다");
  // 진짜 금융회사 확인 전화의 순간은 서버가 그 통화 마지막 말에 걸어 둔 자리일 뿐이다(G2).
  const checkCall = [said("scammer", "대출이 실행됐습니다.", 0, { legIndex: 1 }), said("user", "네, 감사합니다.", 1, { legIndex: 1 })];
  assert.equal(deceivedExchange({ turnIndex: 1 }, checkCall, [{}, { genuine: true }]), null);
  assert.equal(deceivedExchange({ turnIndex: 1 }, checkCall, [{}, {}])?.answer, "네, 감사합니다.");
});

test("[D1 가림] 저장된 가림 표지를 모두 쉬운 말로 · 번호 종류는 단정하지 않는다(8자리 생년월일도 서버는 [계좌])", () => {
  const answer = (text: string) => deceivedExchange({ turnIndex: 0 }, [said("user", text, 0)], null)?.answer;
  assert.equal(answer("김영희고요. 주민번호는 [주민번호]이에요."), "김영희고요. 주민번호는 (가린 번호)이에요.");
  const tokens = [...read("functions/src/guardrails/index.ts").matchAll(/"\[([가-힣]+)\]"/g)].map((m) => m[1]);
  tokens.push(read("functions/src/realtime/liveTranscriptGuard.ts").match(/PASSWORD_MASK = "\[([가-힣]+)\]"/)![1]);
  assert.deepEqual(tokens, ["이메일", "주민번호", "전화", "계좌", "비밀번호"]);
  for (const token of tokens) assert.match(answer(`[${token}]요`)!, /^\(가린 (?:번호|이메일)\)요$/, token);
});

test("[D 배선] 속은 판 요약 카드 — 인용 · 되감기가 여는 순간 = 요약이 보여 준 순간 · 받는 분은 해설 전이라 인용 0", () => {
  const page = read("src/app/report/page.tsx");
  assert.ok(page.includes("report.deceivedMoments.map((moment) => deceivedExchange(moment, lines, report.callLegs))"));
  assert.ok(page.includes("deceived: session?.challengeId ? [] : report.deceivedMoments.map("), "늦게 오는 화면 상태가 아니라 같은 읽기로 가른다(AC-042)");
  assert.ok(!page.includes("goToRewind(0)"));
  assert.equal(page.split("goToRewind(currentIndex)").length - 1, 2, "근거 아래 버튼 · 맨 아래 버튼");
  const end = readFileSync(new URL("../../app/session/end/page.tsx", import.meta.url), "utf8");
  assert.ok(end.includes("setRewindMoment(pickFirstDeceivedIndex(moments))") && end.includes("&moment=${rewindMoment}`"), "종료 화면 버튼도 리포트와 같은 순간");
});

// 2026-12-25 — 속은 판에서 마지막으로 응한 뒤 끝까지 따르지 않음(서버 `laterRefusal`). 막아 냈다 · 알아챘다고 하지 않는다.
test("[laterRefusal] 모양이 다르면 줄 0 · 문장은 시각과 사실만", async () => {
  const m = await import("./reportAccuracy.ts");
  assert.deepEqual(m.readLaterRefusal({ timeLabel: "161초 시점" }), { timeLabel: "161초 시점" });
  assert.equal(m.readLaterRefusal(undefined), null);
  assert.equal(m.readLaterRefusal({ timeLabel: "나중" }), null);
  const text = m.LATER_REFUSAL_TITLE + m.laterRefusalText("2분 41초 시점");
  assert.match(text, /2분 41초 시점부터는 상대의 요구에 따르지 않았습니다\./);
  assert.doesNotMatch(text, /잘 대처함|막아|알아/);
});
