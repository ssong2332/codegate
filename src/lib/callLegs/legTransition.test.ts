// §142(카드사 고급 재구성 PR-2) — 다통화 변형의 통화 사이 화면 흐름 · 서버 번호부 미러 · 화면 배선을 고정한다.
//
// ⚠️ CRLF 체크아웃에서도 맞도록 소스는 `\r\n`→`\n`으로 정규화해 읽는다(callAudio.test.ts 관례).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DIAL_MAX_DIGITS,
  LEG_CALLBACK_DELAY_MS,
  LEG_GENUINE_COPY,
  LEG_TRANSFER_CONNECT_MS,
  LEG_TRANSFER_HOLD_TONE,
  LEG_TRANSFER_HOLD_TONE_CAP_MS,
  backspaceDial,
  digitsOf,
  formatDialDigits,
  LEG_DIALED_OPENING_TURN,
  legCallerLabelOr,
  legOpeningTurnFor,
  pressDialKey,
  screenAfterLegEnd,
  labelAfterLegConnect,
  showsReconnectingNotice,
  legScreenCoversCallShell,
  hangupMeaning,
  LEG_START_RETRY_DELAYS_MS,
  startLegWithRetry,
} from "./legTransition.ts";
import { splitBodyAtDialNumber } from "../incallsms/inCallSms.ts";
import { RINGBACK_TONE } from "../messenger/voiceTalkDial.ts";
import { PRE_CALL_NOTICE, PRE_CALL_SMS_START_NOTICE } from "../sessionboundary/preSessionCopy.ts";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

test("[§142 표] 끝난 방식 → 화면: 호 전환 = 통화 화면 유지(holding · 2026-11-07) · 다시 걸기 = 빈 다이얼", () => {
  assert.deepEqual(screenAfterLegEnd("transfer"), { kind: "holding" });
  assert.deepEqual(screenAfterLegEnd("dial"), { kind: "dialer", digits: "" });
  assert.ok(LEG_CALLBACK_DELAY_MS >= 10_000, "D4 — 상대가 너무 빨리 다시 걸면 참가자가 스스로 확인할 틈이 없다");
});

test("[§142 키패드] 숫자 · * · #만 · 자리 수 상한 · 지우기 · 하이픈 번호 → 숫자", () => {
  assert.equal(pressDialKey("02", "0"), "020");
  assert.equal(pressDialKey("02", "a"), "02");
  assert.equal(pressDialKey("1".repeat(DIAL_MAX_DIGITS), "2"), "1".repeat(DIAL_MAX_DIGITS));
  assert.equal(backspaceDial("0207"), "020");
  assert.equal(backspaceDial(""), "");
  assert.equal(digitsOf("02-0762-5513"), "0207625513");
});

test("[§142 표기] 02 지역번호 · 휴대전화 하이픈 표기(표시 전용)", () => {
  assert.equal(formatDialDigits("0207625513"), "02-0762-5513");
  assert.equal(formatDialDigits("01007942261"), "010-0794-2261");
  assert.equal(formatDialDigits("021"), "02-1");
  assert.equal(formatDialDigits("*#"), "*#");
});

test("[11-07 판 27] 전국 대표번호(15xx · 16xx · 18xx) = 4-4 표기 · 입력 중에도 같은 꼴 · 02 · 010은 종전 그대로", () => {
  assert.equal(formatDialDigits("15887742"), "1588-7742", "종전 158-8-7742");
  assert.equal(formatDialDigits("16663390"), "1666-3390");
  assert.equal(formatDialDigits("17707742"), "1770-7742", "가상 대표번호 17xx(종전 177-0-7742)");
  assert.equal(formatDialDigits("19663390"), "1966-3390");
  assert.equal(formatDialDigits("18001234"), "1800-1234");
  assert.equal(formatDialDigits("15887"), "1588-7");
  assert.equal(formatDialDigits("1588"), "1588");
  assert.equal(formatDialDigits("112"), "112");
  assert.equal(formatDialDigits("0207158800"), "02-0715-8800");
  assert.equal(formatDialDigits("01007942261"), "010-0794-2261");
});

test("[§142 라벨] 다통화 통화 라벨이 있으면 이긴다 · 부재 = 종전 라벨", () => {
  assert.equal(legCallerLabelOr("02-0762-5513", "010-0794-2261"), "02-0762-5513");
  assert.equal(legCallerLabelOr(null, "010-0794-2261"), "010-0794-2261");
  assert.equal(legCallerLabelOr(undefined, "x"), "x");
});

test("[§142 문자] 안내 번호는 본문 첫 1회만 누를 수 있다 · 본문에 없으면 null(번호를 새로 그리지 않는다)", () => {
  const body = "반송 접수는 고객센터 02-0762-5513으로 문의하세요.";
  assert.deepEqual(splitBodyAtDialNumber(body, "02-0762-5513"), {
    before: "반송 접수는 고객센터 ",
    number: "02-0762-5513",
    after: "으로 문의하세요.",
  });
  assert.equal(splitBodyAtDialNumber(body, "02-0700-3324"), null);
  assert.equal(splitBodyAtDialNumber(body, undefined), null);
});

// 2026-11-07 실기기 신고 — "내 연락처에 왜 … 대표번호가 저장되어 있는 건데" → 기관 번호 연락처 미리 저장 0.
// 서버 번호부 미러(공식 번호 검색 결과)는 `phoneApp.test.ts`.
test("[11-07 R1 연락처] 기관 번호를 연락처에 미리 저장하지 않는다 — 클라 연락처 표 · 연락처 탭 0", () => {
  const lib = read("src/lib/callLegs/legTransition.ts").replace(/^\s*(\/\/|\*).*$/gm, "");
  assert.ok(!lib.includes("LEG_DIAL_CONTACTS") && !lib.includes("dialContactsFor"));
  const screens = read("src/components/CallLegScreens.tsx");
  assert.ok(!/\bcontacts\b/.test(screens), "연락처 목록 prop 0");
  assert.ok(!screens.includes('"연락처"'), "연락처 탭 0");
  assert.ok(!read("src/app/session/play/page.tsx").includes("dialContactsFor"));
});

test("[§142 배선] 통화 화면 — 끊기 legEnd는 종료 래치 대신 통화 사이로 · 다음 통화는 startCallLeg · 실시간 새 연결은 오프닝부터", () => {
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("const handleScammerHangupAccepted = (legEnd?: CallLegEnd, endTraining?: true) => {"));
  assert.ok(page.includes("void beginLegTransition(legEnd);"));
  assert.ok(page.includes("() => startCallLeg({ sessionId, action, ...(dialed ? { dialed } : {}), ...(participantFacts ? { participantFacts } : {}), attemptId }),"));
  assert.ok(page.includes("void realtime.startLeg(sessionId);"));
  // D2 — 레그 전환 연결은 `legOpeningTurnFor`(참가자가 건 통화 = 받는 쪽 신호 · 그 밖 = 기본 트리거 null).
  assert.ok(page.includes("resumeTurn={legOpeningTurn !== undefined ? legOpeningTurn : openingTurnFor({"));
  // 통화 사이의 Live close는 서버 close가 아니다(종료 셸 0).
  assert.ok(page.includes("if (legSwitchingRef.current) return;\n        await endCall(\"remote\");"));
  // 전사는 다음 통화를 열기 전에 제출한다(서버가 레그 시작 발화 수를 messages로 센다 — §142.8).
  // 2026-11-06 요청 2 — 같은 제출에 레그 진단 요약(`legDiag`)을 싣는다.
  const begin = page.slice(page.indexOf("const beginLegTransition = async"), page.indexOf("const dialLeg = () => {"));
  assert.ok(begin.indexOf("await flushTranscript(legDiag);") >= 0 && begin.indexOf("await flushTranscript(legDiag);") < begin.indexOf("setLegScreen(screenAfterLegEnd"));
  // 폴백 응답의 통화 끝도 같은 흐름.
  assert.ok(page.includes("if (result.legEnd) {"));
  const session = read("src/lib/realtime/GeminiVoiceSession.tsx");
  assert.ok(session.includes("else handlersRef.current.onScammerHangupAccepted(result.legEnd);"));
  const hook = read("src/lib/realtime/useRealtimeCall.ts");
  assert.ok(hook.includes("const suspendForLeg = useCallback(() => {"));
  assert.ok(hook.includes("const startLeg = useCallback(async (sessionId: string) => {"));
});

// 2026-12-22 run2(fv-b6tz) — 통화 1 끝: 모델 end_call(give_up) 요청 중 참가자가 먼저 끊음 → 세션 언마운트 뒤 늦게 온 승인(legEnd 실림)이
// handleScammerHangupAccepted(legEnd)를 불러 legEndRef가 남음 → 통화 2(마지막) give_up 승인 뒤 handleScammerHangupReady가 그 묵은 값으로
// beginLegTransition → 서버 로그 submitrealtimetranscript at:leg legIndex 1 · endsession 0 · 전화 앱 키패드에 머묾.
test("[run2 늦은 승인] 언마운트(cancelled) 뒤 온 end_call 승인은 부모 래치 · legEnd를 넘기지 않는다", () => {
  const session = read("src/lib/realtime/GeminiVoiceSession.tsx");
  const guard = 'if (!cancelled && (result.status === "accepted" || result.status === "already_accepted")) {';
  const at = session.indexOf(guard);
  assert.ok(at >= 0, "승인 분기에 cancelled 가드가 없다");
  assert.ok(session.indexOf("else handlersRef.current.onScammerHangupAccepted(result.legEnd);", at) > at, "가드 안에서 부모로 넘긴다");
  // legEndRef를 비우는 곳은 소비 지점 하나뿐 — 늦은 승인이 들어오면 다음 통화까지 남는다(가드가 유일한 차단).
  const page = read("src/app/session/play/page.tsx");
  assert.equal(page.split("legEndRef.current = null;").length - 1, 1);
  // 역검증 — 가드를 뺀 사본은 같은 검사에 걸린다.
  const poisoned = session.replace(guard, 'if (result.status === "accepted" || result.status === "already_accepted") {');
  assert.notEqual(poisoned, session);
  assert.equal(poisoned.indexOf(guard), -1);
});

test("[§142 화면] 다이얼 화면 — 실제 전화 발신 0(tel: 링크 0) · 세션 중 '모의' 표식 0", () => {
  const code = read("src/components/CallLegScreens.tsx").replace(/^\/\/.*$/gm, "");
  assert.ok(!code.includes("tel:"));
  assert.ok(!/모의|훈련용/.test(code));
});

test("[§142 PR-4 R2] 시작 문자 세션 — 벨 0 · 전화 앱 다이얼로 시작 · 첫 다이얼 탭에서 오디오 준비 · 첫 통화는 받기 경로", () => {
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes('setSmsStart(data.startSurface === "sms");'), "서버 값(세션 문서)으로만 정한다");
  assert.ok(page.includes("    if (smsStart) return;"), "시작 문자 세션은 벨이 울리지 않는다");
  assert.ok(page.includes('setLegScreen({ kind: "dialer", digits: "" });\n  }, [smsStart, pageState, phase]);'));
  const dial = page.slice(page.indexOf("const dialLeg = () => {"), page.indexOf("const answerLegCallback"));
  assert.ok(dial.indexOf("primeSmsStartDial();") >= 0 && dial.indexOf("primeSmsStartDial();") < dial.indexOf("openNextLeg("), "탭 안에서 동기로 준비한 뒤 서버에 묻는다");
  const connect = page.slice(page.indexOf("const connectLeg = "), page.indexOf("const openNextLeg = "));
  assert.ok(connect.includes("if (smsStart && !answerHandledRef.current) {\n      handleAnswer();"));
});

test("[§142 D2] 참가자가 건 통화의 첫 신호 = 받는 쪽(레그 전환 · R2 첫 통화) · 그 밖은 종전 판정", () => {
  assert.equal(legOpeningTurnFor({ legOpening: true, connectionSeq: 3, entry: "dial" }), LEG_DIALED_OPENING_TURN);
  assert.equal(legOpeningTurnFor({ legOpening: true, connectionSeq: 3, entry: "transfer" }), null);
  assert.equal(legOpeningTurnFor({ legOpening: true, connectionSeq: 3, entry: "incoming" }), null);
  assert.equal(legOpeningTurnFor({ legOpening: true, connectionSeq: 3, entry: undefined }), null);
  assert.equal(legOpeningTurnFor({ legOpening: false, connectionSeq: 0, entry: "dial" }), LEG_DIALED_OPENING_TURN);
  assert.equal(legOpeningTurnFor({ legOpening: false, connectionSeq: 0, entry: "incoming" }), undefined);
  assert.equal(legOpeningTurnFor({ legOpening: false, connectionSeq: 2, entry: "dial" }), undefined);
  assert.equal(legOpeningTurnFor({ legOpening: false, connectionSeq: 0, entry: undefined }), undefined);
  assert.ok(LEG_DIALED_OPENING_TURN.includes("네가 전화한 것이 아니다"));
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("const legOpeningTurn = legOpeningTurnFor({ legOpening, connectionSeq: realtime.connectionSeq, entry: realtime.credentials?.callLeg?.entry, rejoin: legRejoin });"));
  // 2026-11-07 — 같은 인물 재연결(`rejoin`) 입력이 더해졌다(`legRejoinCallClock.test.ts`).
  assert.ok(page.includes("resumeTurn={legOpeningTurn !== undefined ? legOpeningTurn : openingTurnFor({"));
});

test("[§142 D1 배선] 새 통화(레그)를 열면 문자 백스톱 질의를 다시 연다 — 앞 레그 none_pending · 마무리 1회 표시 초기화", () => {
  const page = read("src/app/session/play/page.tsx");
  // 2026-11-07 R1 — 서명에 최근 기록용 방향(`direction`)이 붙었다.
  const connectLeg = page.slice(page.indexOf('const connectLeg = (callerLabelForLeg: string, via?: "transfer", direction?: "in" | "out") => {'), page.indexOf("const openNextLeg = async"));
  assert.ok(connectLeg.length > 0);
  assert.ok(connectLeg.includes("smsBackstopRef.current.nonePending = false;"));
  assert.ok(connectLeg.includes("smsBackstopRef.current.wrapUpSent = false;"));
  assert.ok(connectLeg.indexOf("smsBackstopRef.current.nonePending = false;") < connectLeg.indexOf("handleAnswer();"));
});

test("[§142 D2 프로브 미러] 실측 프로브의 참가자 발신 첫 신호 = 클라 상수", () => {
  assert.ok(read("scripts/full-audit-probe.mjs").includes(JSON.stringify(LEG_DIALED_OPENING_TURN)));
});

// 실기기 신고(2026-11-02 · 카드사 고급) F1 · F4.
test("[F1] R2 시작 = 받은 문자 화면 — 받기 전에도 문자 구독 · 문자 도착 뒤 문자함 1회 자동 열기 · 통화 표시줄 없음 · 번호 누름 = 다이얼 채움", () => {
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes('if (!sessionId || phase === "pre-call-notice" || ((phase === "incoming" || phase === "connecting") && !smsStart)) return;'));
  assert.ok(page.includes("  }, [sessionId, phase, smsStart]);"));
  assert.ok(page.includes('if (!smsStart || pageState !== "ready" || phase !== "incoming" || smsStartInboxShownRef.current || inCallSms.length === 0) return;'));
  // 2026-11-07 R1 — 통화를 끊고 전화 앱에서 연 문자함에도 '통화 중' 표시줄 0.
  assert.ok(
    page.includes(
      'noActiveCall={(smsStart && (phase === "incoming" || phase === "connecting")) || legScreen.kind === "dialer" || legScreen.kind === "genuine"}',
    ),
  );
  // 번호 누름 경로(종전) — 문자함을 닫고 다이얼에 채운다.
  const dial = page.slice(page.indexOf("const handleDialNumber = "), page.indexOf("const handleDialNumber = ") + 400);
  assert.ok(dial.includes("setSmsOverlayOpen(false);") && dial.includes('setLegScreen({ kind: "dialer", digits });'));
  const overlay = read("src/components/InCallSmsOverlay.tsx");
  // 7차 — iOS형 알약 · 그 밖 띠 두 갈래 모두 통화가 있을 때만.
  assert.ok(
    overlay.includes('{!noActiveCall && skin === "ios" && (') && overlay.includes('{!noActiveCall && skin !== "ios" && ('),
    "통화가 없으면 '통화 중' 표시줄을 그리지 않는다",
  );
});

test("[F4] 진짜 기관 자동 안내 = 방어 성공 안내 · 세션 중 표식 낱말 0(G437)", () => {
  for (const text of [LEG_GENUINE_COPY.defenseTitle, LEG_GENUINE_COPY.defenseBody]) {
    assert.ok(text.length > 0);
    assert.ok(!/모의|훈련용|시뮬레이션/.test(text), text);
  }
  const screens = read("src/components/CallLegScreens.tsx");
  const genuine = screens.slice(screens.indexOf('screen.kind === "genuine"'), screens.indexOf("// 다이얼"));
  assert.ok(genuine.includes("{LEG_GENUINE_COPY.defenseTitle}") && genuine.includes("{LEG_GENUINE_COPY.defenseBody}"));
});

// 2026-11-07 실기기 신고 — 통화 중 넘김에서 검은 "연결 중" 화면 · "다시 연결하고 있어요" 배너가 몰입을 깼다(수정 3).
test("[11-07 수정 3 표] 넘김 뒤 라벨 — 넘김이면 보이던 라벨 그대로 · 그 밖(걸기 · 다시 걸려 옴 · 보이던 라벨 없음)은 새 라벨", () => {
  assert.equal(labelAfterLegConnect({ via: "transfer", shownLabel: "02-0715-8800", nextLabel: "한빛지방검찰청" }), "02-0715-8800");
  assert.equal(labelAfterLegConnect({ via: "transfer", shownLabel: null, nextLabel: "한빛지방검찰청" }), "한빛지방검찰청");
  assert.equal(labelAfterLegConnect({ via: "transfer", shownLabel: "", nextLabel: "한빛지방검찰청" }), "한빛지방검찰청");
  assert.equal(labelAfterLegConnect({ via: "dial", shownLabel: "02-0715-8800", nextLabel: "02-0700-3324" }), "02-0700-3324");
  assert.equal(labelAfterLegConnect({ via: "callback", shownLabel: "02-0715-8800", nextLabel: "02-0700-3324" }), "02-0700-3324");
});

test("[11-07 수정 3 표] 다시 연결 안내 — 통화 사이 · 새 통화 연결은 숨김 · 화면 꺼짐 뒤 다시 잇기만 보임", () => {
  assert.equal(showsReconnectingNotice({ reconnecting: false, legScreen: "none", legOpening: false, endLatched: false }), false);
  assert.equal(showsReconnectingNotice({ reconnecting: true, legScreen: "holding", legOpening: false, endLatched: false }), false);
  assert.equal(showsReconnectingNotice({ reconnecting: true, legScreen: "dialer", legOpening: false, endLatched: false }), false);
  assert.equal(showsReconnectingNotice({ reconnecting: true, legScreen: "none", legOpening: true, endLatched: false }), false);
  assert.equal(showsReconnectingNotice({ reconnecting: true, legScreen: "none", legOpening: false, endLatched: false }), true);
});

test("[11-07 수정 3] 대기음 = 합성 톤(음원 0) · 발신 연결음과 다른 소리 · 상한이 넘김 대기보다 길다", () => {
  assert.notDeepEqual([...LEG_TRANSFER_HOLD_TONE.freqsHz], [...RINGBACK_TONE.freqsHz]);
  assert.ok(LEG_TRANSFER_HOLD_TONE.peak <= RINGBACK_TONE.peak, "대기음이 연결음보다 크지 않다");
  assert.ok(LEG_TRANSFER_HOLD_TONE_CAP_MS > LEG_TRANSFER_CONNECT_MS);
  const page = read("src/app/session/play/page.tsx");
  const start = page.slice(page.indexOf("const startHoldTone = () => {"), page.indexOf("const clearLegTimers = "));
  assert.ok(start.includes("startRingback(primedCallAudioRef.current?.output ?? null, LEG_TRANSFER_HOLD_TONE)"), "기존 통화 출력 컨텍스트 · 합성 톤");
  assert.ok(!/new Audio\(|\.mp3|\.wav/.test(start), "음원 파일 0");
});

test("[11-07 수정 3 배선] 넘김 = 통화 화면 유지 · 대기음 · 연결되면 멈춤 · 라벨 고정 · 종료 버튼 = 훈련 종료 · 배너 판정", () => {
  const page = read("src/app/session/play/page.tsx");
  const begin = page.slice(page.indexOf("const beginLegTransition = async"), page.indexOf("const primeSmsStartDial = "));
  const transfer = begin.slice(begin.indexOf('if (legEnd.exit === "transfer") {'));
  assert.ok(transfer.includes("startHoldTone();"), "넘김 대기음");
  assert.ok(!transfer.slice(0, transfer.indexOf("return;")).includes("playLegRingback();"), "넘김에 발신 연결음 0");
  // 보이던 라벨은 정리(suspendForLeg) 전에 뜬다.
  assert.ok(begin.indexOf("transferShownLabelRef.current =") < begin.indexOf("realtime.suspendForLeg();"));
  const open = page.slice(page.indexOf("const openNextLeg = async"), page.indexOf("const beginLegTransition = async"));
  assert.ok(open.includes('connectLeg(labelAfterLegConnect({ via: action, shownLabel: transferShownLabelRef.current, nextLabel: result.callerLabel }), "transfer");'));
  const connect = page.slice(page.indexOf("const connectLeg = "), page.indexOf("const openNextLeg = "));
  assert.ok(connect.includes('clearLegTimers({ keepHoldTone: via === "transfer" && callMode === "realtime" && Boolean(sessionId) });'));
  // 새 통화가 연결되면(실시간 `reconnecting`을 벗어나면) 대기음을 멈춘다.
  assert.ok(page.includes('if (realtime.status !== "reconnecting") stopHoldTone();'));
  // 통화 화면의 종료 버튼 — 2026-11-07 R1: 넘김 대기 중이어도 그 통화만 끊는다(`hangupMeaning` 3행 · 훈련 종료는 전화 앱 오른쪽 위).
  const hangup = page.slice(page.indexOf("const handleHangup = async () => {"), page.indexOf("const handleHangup = async () => {") + 900);
  assert.ok(hangup.includes("const meaning = hangupMeaning({") && hangup.includes('void hangupCurrentLeg("hangup");'));
  // 배너는 순수 판정으로만.
  assert.ok(page.includes('reconnecting={showsReconnectingNotice({ reconnecting: realtime.status === "reconnecting", legScreen: legScreen.kind, legOpening, endLatched })}'));
  assert.ok(!page.includes('reconnecting={realtime.status === "reconnecting"}'));
  // 통화 사이 화면은 넘김 대기 때 아무것도 그리지 않는다(검은 화면 0).
  const screens = read("src/components/CallLegScreens.tsx");
  assert.ok(screens.includes('if (screen.kind === "none" || screen.kind === "holding") return null;'));
});

// 2026-11-07 실기기 신고 — "첫 화면에 문자 화면이 뜨니 당황스럽다"(수정 4).
test("[11-07 수정 4] 시작 문자 세션의 벨 직전 고지 — 제목 · 안내 한 줄 · 세션 전 화면에서만 · 행동 지시 0", () => {
  assert.notEqual(PRE_CALL_SMS_START_NOTICE.title, PRE_CALL_NOTICE.title);
  assert.ok(PRE_CALL_SMS_START_NOTICE.hint.includes("문자"));
  assert.ok(!/전화를 걸|번호로|누르/.test(PRE_CALL_SMS_START_NOTICE.hint), "무엇을 하라는 지시는 판단을 미리 알려 준다");
  const notice = read("src/components/CallStartNotice.tsx");
  assert.ok(notice.includes("{smsStart ? PRE_CALL_SMS_START_NOTICE.title : PRE_CALL_NOTICE.title}"));
  assert.ok(notice.includes("{smsStart && <p className=\"text-[17px] leading-[1.55] text-ink\">{PRE_CALL_SMS_START_NOTICE.hint}</p>}"));
  // 값의 원천 = 서버 세션 문서(`startSurface`)로 정한 같은 상태 · 고지 화면에만 넘긴다.
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes('setSmsStart(data.startSurface === "sms");'));
  assert.match(page, /<CallStartNotice[\s\S]*?smsStart=\{smsStart\}/);
  assert.equal((page.match(/PRE_CALL_SMS_START_NOTICE/g) ?? []).length, 0, "세션 중 화면(통화 화면)에 이 문구 0 — G437");
  assert.equal((read("src/components/CallLegScreens.tsx").match(/PRE_CALL_SMS_START_NOTICE/g) ?? []).length, 0);
});

// 2026-11-24 브라우저 A A4b(세션 32adfcb3 — 서버 로그: 사기범이 통화 2를 끊어 전화 앱으로 넘어간 뒤 그 통화 끊기 호출 0 · 18초 뒤 훈련 종료).
// 추정 원인: 전화 앱 아래 가려진 통화 셸 종료 버튼이 inert가 아니라 키보드 · 스크린리더 · 스크립트로 눌려 `hangupMeaning` 4행(훈련 종료). 판정표 CS.
test("[CS 재현] 통화 사이 화면이 셸을 덮으면 셸은 inert(가려진 종료 버튼 = 훈련 종료 경로 차단)", () => {
  // 재현 — 덮인 상태에서 그 버튼이 눌리면 훈련 종료다(그래서 눌리지 않게 해야 한다).
  assert.equal(hangupMeaning({ endLatched: false, messengerReturn: false, multiCall: true, legScreen: "dialer" }), "end_training");
  for (const kind of ["dialer", "connecting", "incoming", "genuine"] as const) assert.equal(legScreenCoversCallShell(kind), true, kind);
  for (const kind of ["none", "holding"] as const) assert.equal(legScreenCoversCallShell(kind), false, kind);
  const page = read("src/app/session/play/page.tsx");
  assert.ok(page.includes("inert={chatOpen || smsOverlayOpen || bankAppOpen || legScreenCoversCallShell(legScreen.kind) ? true : undefined}"));
});

// T-TTS4 결함 B 판정표 LP(`prefetchFreshness.ts` createLegPrefetchSlot) — 다음 통화도 벨 · 연결음 동안 자격을 받아 둔다.
test("[LP 배선] 서버가 다음 통화를 열면 바로 미리 받기 · 받기(startLeg)는 레그 슬롯에서 꺼내고 없을 때만 발급 · 복제 데우기 0", () => {
  const page = read("src/app/session/play/page.tsx");
  const open = page.slice(page.indexOf("const openNextLeg = async"), page.indexOf("const beginLegTransition = async"));
  const connected = open.indexOf('if (result.status === "connected") {');
  const pre = open.indexOf("realtime.prefetchLeg(sessionId);");
  assert.ok(connected >= 0 && pre > connected, "connected 직후 미리 받기");
  // 받기 화면(incoming) · 연결음(dial) · 넘김(transfer) 어느 갈래보다 먼저다.
  for (const anchor of ['if (action === "callback") {', 'if (action === "dial") {', 'connectLeg(labelAfterLegConnect(']) {
    assert.ok(pre < open.indexOf(anchor), anchor);
  }
  const hook = read("src/lib/realtime/useRealtimeCall.ts");
  const startLeg = hook.slice(hook.indexOf("const startLeg = useCallback"), hook.indexOf("const handleActive"));
  assert.ok(startLeg.indexOf("await getLegSlot().take(sessionId)") >= 0);
  assert.ok(startLeg.indexOf("await getLegSlot().take(sessionId)") < startLeg.indexOf("taken.issued ?? (await createRealtimeCall({ sessionId }))"));
  const legSlot = hook.slice(hook.indexOf("const getLegSlot = useCallback"), hook.indexOf("const statusRef"));
  assert.ok(legSlot.includes("speechTtsHandoff.start(issued.speechTts)"));
  assert.ok(!legSlot.includes("cloneTtsHandoff"), "복제 통화 데우기는 레그 경로에 넣지 않는다");
});

// 2026-12-22 운영 결함 — 콜백 `startCallLeg`가 상태 0으로 한 번 실패하자 훈련이 바로 끝났다.
const failing = (codes: (string | undefined)[]) => {
  const waits: number[] = [];
  let calls = 0;
  return {
    waits,
    count: () => calls,
    call: async () => {
      const i = calls++;
      if (i < codes.length) throw Object.assign(new Error("x"), codes[i] ? { code: codes[i] } : {});
      return "ok";
    },
    wait: async (ms: number) => void waits.push(ms),
  };
};

test("[RT1] 전송 계열 오류는 1 · 2 · 4초 간격으로 최대 3회 다시 보낸다", async () => {
  assert.deepEqual([...LEG_START_RETRY_DELAYS_MS], [1000, 2000, 4000]);
  for (const code of ["functions/internal", "functions/unavailable", "functions/deadline-exceeded"]) {
    const f = failing([code, code, code]);
    assert.equal(await startLegWithRetry(f.call, f.wait, () => false), "ok", code);
    assert.equal(f.count(), 4);
    assert.deepEqual(f.waits, [1000, 2000, 4000]);
  }
});

test("[RT2] 네 번 다 실패하면 던진다 · 그 밖의 오류는 한 번도 다시 보내지 않는다", async () => {
  const all = failing(Array(4).fill("functions/internal"));
  await assert.rejects(startLegWithRetry(all.call, all.wait, () => false));
  assert.equal(all.count(), 4);
  for (const code of ["functions/failed-precondition", "functions/permission-denied", "functions/unauthenticated", "functions/invalid-argument", "functions/resource-exhausted", "functions/unknown", "auth-invalidation/blocked", undefined]) {
    const f = failing([code]);
    await assert.rejects(startLegWithRetry(f.call, f.wait, () => false), undefined, String(code));
    assert.equal(f.count(), 1);
    assert.deepEqual(f.waits, []);
  }
});

test("[RT3] 버려진 시도(끊기 · 종료 · 화면 이탈)는 더 요청하지 않는다 — 요청 중 · 대기 중 둘 다", async () => {
  const inFlight = failing(["functions/internal"]);
  assert.equal(await startLegWithRetry(inFlight.call, inFlight.wait, () => true), null);
  assert.equal(inFlight.count(), 1);
  assert.deepEqual(inFlight.waits, []);
  const sleeping = failing(["functions/internal"]);
  let gone = false;
  assert.equal(await startLegWithRetry(sleeping.call, async () => void (gone = true), () => gone), null);
  assert.equal(sleeping.count(), 1);
});

test("[RT 배선] 다음 통화 요청만 재시도 · 시도 id(다이얼은 번호별 재사용) · 타이머 정리로 취소 · 대기음 · 다이얼 잠금 유지", () => {
  const page = read("src/app/session/play/page.tsx");
  const open = page.slice(page.indexOf("const openNextLeg = async"), page.indexOf("const beginLegTransition = async"));
  assert.equal((open.match(/startCallLeg\(/g) ?? []).length, 1);
  assert.ok(open.includes("(ms) => new Promise<void>((resolve) => legTimeout(resolve, ms)),"), "legTimeout 체계");
  assert.ok(open.includes("() => legTimerEpochRef.current !== epoch || !endCallMountedRef.current || isEndLatched(callEndingRef.current),"));
  assert.ok(open.includes("const attemptId = (dialDigits !== null && dialAttemptIdsRef.current.get(dialDigits)) || newTranscriptBatchId();"));
  assert.ok(open.indexOf("if (result === null || !endCallMountedRef.current) return;") < open.indexOf("dialAttemptIdsRef.current.clear();"));
  // 응답을 받기 전에는 다이얼 잠금(`legDialing`)을 풀지 않고 타이머(대기음 포함)를 지우지 않는다.
  const request = open.slice(open.indexOf("const participantFacts ="), open.indexOf("dialAttemptIdsRef.current.clear();"));
  assert.ok(!request.includes("setLegDialing(false)") && !request.includes("clearLegTimers(") && !request.includes("stopHoldTone("));
  const clear = page.slice(page.indexOf("const clearLegTimers = "), page.indexOf("const legTimeout = "));
  assert.ok(clear.includes("legTimerEpochRef.current += 1;"));
});
