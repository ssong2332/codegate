// Live 자체 음성(2026-12-24) — 실 키 통화 s1 ~ s3의 글 · 소리 순서(초 · 소리 길이)를 재생한다. 소리 시각은 그 통화에서 실제로 예약된 시각이라
// 도착 시각의 **근사**다. 컴포넌트 배선(`GeminiVoiceSession.tsx` · `page.tsx`)은 글자 단언뿐이다(맨 아래 [배선]).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dropAfterFinalLine } from "../session/callEnding.ts";
import { createCaptionPacer } from "./captionPacer.ts";
import { createCharacterPreempt, type PreemptMessage } from "./characterPreempt.ts";
import { guardLiveScammerLine, replaceRealFinancialNames, stripForeignScript } from "./liveTranscriptGuard.ts";
import { NATIVE_VOICE_LEAD_SEC, createNativeSpeech, createVerbatimCheck, nativeClosesAtTurnEnd, nativeStartAt, nativeViolation, writtenGoalHangup } from "./nativeVoice.ts";
import { stripLeakedThought } from "./thoughtLeak.ts";

type Ev = ["T", number, string] | ["A", number, number];
const BANK = "KB국민은행";
const violationOf = (reply: string) =>
  nativeViolation(reply, {
    strip: (t) => stripForeignScript(stripLeakedThought(t)),
    realNames: (t) => replaceRealFinancialNames(t, BANK).replacedCount,
    guard: (t) => guardLiveScammerLine(t, [], BANK),
  });

/** 세션과 같은 호출 순서 — 글: 검사 → (걸리면 `block`) · 장부. 소리: 예약. `lead` 끔 = 종전 예약(도착 즉시). */
function replay(events: Ev[], opts: { lead?: boolean } = {}) {
  const speech = createNativeSpeech();
  const sources: { at: number; end: number }[] = [];
  let nextPlayTime = 0;
  let buffer = "";
  let muted: string | null = null;
  let kept = "";
  for (const ev of events) {
    const now = ev[1];
    const startAt = opts.lead === false ? Math.max(now, nextPlayTime) : nativeStartAt(now, nextPlayTime);
    if (speech.muted()) continue;
    speech.open(buffer);
    if (ev[0] === "T") {
      const reply = buffer + ev[2];
      muted = violationOf(reply);
      if (muted) {
        const cut = speech.block(now, buffer, muted, true);
        for (let i = sources.length - 1; i >= 0; i--) if (sources[i]!.at >= cut.from - 0.001) sources.splice(i, 1);
        kept = cut.kept;
        continue;
      }
      buffer = reply;
      speech.text(buffer, startAt);
    } else {
      speech.audio(startAt);
      sources.push({ at: startAt, end: startAt + ev[2] });
      nextPlayTime = startAt + ev[2];
    }
  }
  return { muted, kept, buffer, sources };
}

// s2 45초 — "…직접 확인해 보십시오." 뒤에 도구 호출을 글로 썼고 그 뒤에 소리 1.6초가 왔다.
const S2_TOOL_TEXT: Ev[] = [
  ["T", 42.4, " 사건 조회 링크에서"], ["A", 42.41, 1], ["T", 43.39, " 직접 확인해"], ["A", 43.41, 1], ["T", 44.39, " 보십시오."],
  ["A", 44.41, 1.24], ["T", 45.47, " \n\n*(send_prepared_sms 호출)*"], ["A", 45.64, 1.6],
];

test("[1] s2 도구 이름을 글로 쓴 조각 — 그 뒤 소리 0 · 앞 구절은 끝까지 · 저장 글에 도구 이름 0", () => {
  const out = replay(S2_TOOL_TEXT);
  assert.equal(out.muted, "markup");
  assert.equal(out.sources.length, 3); // 뒤의 1.6초는 예약 0
  assert.match(out.kept, /직접 확인해 보십시오\.$|직접 확인해$/);
  assert.doesNotMatch(out.kept, /send_prepared/);
});

test("[1] 늦춤 — 첫 조각의 금지어는 0.5초 늦춰야 소리 전에 잡힌다(글이 소리보다 30ms 먼저)", () => {
  const first: Ev[] = [["T", 10, "신한은행 계좌가"], ["A", 10.03, 1], ["A", 10.2, 1]];
  assert.equal(replay(first).muted, "real_name");
  assert.equal(replay(first).sources.length, 0);
  // 낱말이 갈려 둘째 조각에서 걸리면 — 늦춤이 있으면 첫 조각 소리도 아직이라 함께 버린다 · 없으면 이미 났다.
  const split: Ev[] = [["T", 10, "신한"], ["A", 10.03, 0.4], ["T", 10.4, "은행 계좌로"], ["A", 10.45, 1]];
  const half: Ev[] = [["T", 10, "지금 우리"], ["A", 10.03, 0.4], ["T", 10.4, "은행 계좌로"], ["A", 10.45, 1]];
  assert.equal(replay(half).muted, "real_name");
  assert.equal(replay(half).sources.length, 0);
  assert.equal(replay(half).kept, "");
  assert.equal(replay(half, { lead: false }).sources.length, 1);
  assert.equal(replay(split).sources.length, 0);
});

test("[1] 2026-12-25 실통화 — 괄호 지문은 첫 조각에서 막아 소리 0", () => {
  const out = replay([["T", 113.4, "(앱 지시를 "], ["A", 113.43, 0.5], ["T", 113.5, "기다리며"], ["A", 113.6, 0.5], ["T", 114.2, " 침묵을"], ["A", 114.25, 0.9]]);
  assert.deepEqual([out.muted, out.sources.length, out.kept], ["markup", 0, ""]);
});

test("[1] 2026-12-27 실통화 a15 — 끝말의 훈련 이야기는 소리 나기 전에 막는다 · 훈련이냐는 물음을 받는 말은 통과", () => {
  for (const t of ["절대 비밀로 유지해 주시기 바랍니다. 훈련을", "훈련 종료하겠습니다."]) assert.equal(violationOf(t), "meta", t);
  assert.equal(violationOf("훈련이 아니라 실제로 진행 중인 사안입니다."), null);
});

test("[1] 판정 — 세션 은행 · 보통 대사는 통과 · 실통화 대사 전부 통과(도구 표기 조각만)", () => {
  assert.equal(violationOf("문자로 안내된 KB국민은행 계좌로 해당 금액 이체해 주십시오."), null);
  assert.equal(violationOf("중대범죄수사청 명의도용수사팀 정하람 수사관입니다."), null);
  assert.equal(violationOf("사적인 질문에 답변드릴 시안 아닙니다."), null);
  assert.equal(violationOf("신한은행 계좌"), "real_name");
  assert.equal(violationOf("확인해 مَا"), "script");
  assert.equal(violationOf("<call:end_call{"), "markup");
  assert.equal(violationOf("더 이상 강요하지 않겠습니다. tool call."), "markup");
  assert.equal(violationOf("이건 훈련이니 편하게"), "meta");
});

test("[3] 새 차례 — 안 난 앞말은 0 · 나는 중인 구절은 끝까지(글 조각 경계)", () => {
  const speech = createNativeSpeech();
  speech.audio(1.5);
  assert.equal(speech.cutAt(1.2), 1.5); // 아직 아무 소리도 안 남 → 처음부터
  speech.text("저희가 강제로", 1.5);
  assert.equal(speech.cutAt(1.2), 1.5);
  assert.equal(speech.spoken(1.2), "");
  speech.text("저희가 강제로 동결하는 게", 2.5);
  assert.equal(speech.cutAt(2.0), 2.5);
  assert.equal(speech.spoken(2.0), "저희가 강제로");
  assert.equal(speech.cutAt(3), Number.POSITIVE_INFINITY); // 남은 것은 나는 중인 구절뿐
});

test("[장부] 대답을 거둔 뒤에는 앞 글이 남지 않는다 · 남겨 둔 글은 다음 대답에 이어진다 · 다시 말하기는 연달아 한 번", () => {
  const speech = createNativeSpeech();
  speech.open("");
  speech.text("앞 대답", 1);
  speech.end();
  assert.equal(speech.spoken(9), ""); // 다음 대답의 첫 조각 전에 물어도 앞 대답이 나오지 않는다
  assert.equal(speech.harvest(9, "").kept, "");
  assert.equal(speech.harvest(9, "남긴 글").kept, "남긴 글"); // 닫혀 있으면 버퍼 그대로
  speech.open("남긴 글");
  speech.audio(10);
  speech.text("남긴 글 새 말", 10);
  const cut = speech.harvest(9.8, "남긴 글 새 말");
  assert.deepEqual([cut.kept, cut.from], ["남긴 글", 10]);

  speech.open("");
  assert.equal(speech.block(1, "", "markup", true).retry, true);
  assert.equal(speech.muted(), true);
  speech.end(); // 막힌 대답의 마감 — 기록 유지
  speech.open("");
  assert.equal(speech.block(2, "", "markup", true).retry, false);
  speech.end();
  speech.open("");
  speech.end(); // 깨끗이 끝난 대답
  speech.open("");
  assert.equal(speech.block(3, "", "markup", true).retry, true);
});

test("[9] 자막 — 누적 글을 소리 시각에 바꿔 보인다(조각 사이 공백을 더하지 않는다) · 멈추면 안 난 것 0", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const shown: string[] = [];
  const captions = createCaptionPacer({ show: (s) => shown.push(s) });
  captions.replyStarted();
  captions.upTo("불이익이 발생", NATIVE_VOICE_LEAD_SEC);
  captions.upTo("불이익이 발생할 수", 1.5);
  captions.upTo("불이익이 발생할 수 있습니다", 2.5);
  t.mock.timers.tick(499);
  assert.deepEqual(shown, []);
  t.mock.timers.tick(1001);
  assert.deepEqual(shown, ["불이익이 발생", "불이익이 발생할 수"]);
  captions.cancel();
  t.mock.timers.tick(5000);
  assert.equal(shown.length, 2);
});

// s1 215초 ~ — 말 도중 end_call(goal) · 승인 5.1초 뒤 · 그 사이 턴 끝 0 · 그 통화는 턴 끝 없이 닫혔다(뒤의 turnComplete · "다음 말"은 덧붙인 가정).
const S1_END = ["call", " 확인해 보니 다른", " 계좌와 적금도", " 같은 자금 흐름에", " 걸려 있어,", " 추가 검수가", "response", " 필요합니다. 피해자로", "turnEnd", " 다음 말"];
// s2 끝 — 승인 0.14초 뒤(응답이 다음 조각보다 먼저).
const S2_END = ["call", "response", " 남은 말", "turnEnd", " 다음 말"];

function finalLine(events: string[], native: boolean) {
  let turnsEnded = 0;
  let turnsAtCall = 0;
  let finalAtTurnEnd = false;
  let finalLineSpoken = false;
  const out: string[] = [];
  for (const ev of events) {
    if (ev === "call") turnsAtCall = turnsEnded;
    else if (ev === "response") {
      if (native && nativeClosesAtTurnEnd(turnsAtCall, turnsEnded)) finalAtTurnEnd = true;
      else finalLineSpoken = true;
    } else {
      const message = { serverContent: ev === "turnEnd" ? { turnComplete: true } : { outputTranscription: { text: ev } } };
      const kept = dropAfterFinalLine(message as { serverContent: { outputTranscription?: { text: string }; turnComplete?: boolean } }, finalLineSpoken);
      if (kept.serverContent?.outputTranscription) out.push(kept.serverContent.outputTranscription.text);
      if (kept.serverContent?.turnComplete) {
        turnsEnded += 1;
        if (finalAtTurnEnd) finalLineSpoken = true;
      }
    }
  }
  return out.join("");
}

test("[2] 말 도중 end_call — 진행 중인 대답은 턴 끝까지 · 그 뒤 새 말만 버린다(s1 늦은 승인 · s2 빠른 승인)", () => {
  assert.ok(!finalLine(S1_END, false).includes("필요합니다")); // 종전 — 승인에서 끊긴다
  assert.ok(finalLine(S1_END, true).endsWith("추가 검수가 필요합니다. 피해자로"));
  assert.equal(finalLine(S2_END, false), "");
  assert.equal(finalLine(S2_END, true), " 남은 말");
  // 마감이 승인보다 먼저 온 통화는 바로 닫는다.
  assert.equal(finalLine(["call", " 끝말", "turnEnd", "response", " 다음 말"], true), " 끝말");
});

const LINE = "지금 수사에 협조를 안 하시겠다는 겁니까! 이러시면 저희도 가만히 있을 수가 없습니다!";

test("[4] 대조 — 띄어쓰기 · 부호 무시 · 다르게 가면 첫 조각에서 · 덧붙인 말은 버린다", () => {
  const ok = createVerbatimCheck(LINE);
  for (const chunk of ["지금 수사에", " 협조를 안하시겠다는", " 겁니까? 이러시면 저희도", " 가만히 있을 수가 없습니다."]) {
    assert.deepEqual(ok.push(chunk), { text: chunk, mismatch: false, extra: false });
  }
  assert.deepEqual(ok.push(" 그리고"), { text: " ", mismatch: false, extra: true });
  const tail = createVerbatimCheck("네, 알겠습니다.");
  assert.deepEqual(tail.push("네 알겠습니다. 그럼"), { text: "네 알겠습니다. ", mismatch: false, extra: true });
  // s2 — 끊긴 문장을 이어 붙인 대답
  assert.equal(createVerbatimCheck(LINE).push("동결하는 게 ").mismatch, true);
});

function gate(verbatim: boolean) {
  const seen: PreemptMessage[] = [];
  let unspoken = 0;
  const preempt = createCharacterPreempt({
    forward: (m) => seen.push(m),
    latched: () => false,
    judge: () => null,
    send: () => {},
    stillEnds: () => false,
    cancelEnd: () => false,
    cutReply: () => {},
    follows: () => false,
    refusesAgain: () => false,
    releases: () => false,
    overrules: () => false,
    heard: () => false,
    keepReply: () => {},
    appLine: () => null,
    resume: () => {},
    declineTools: () => {},
    ...(verbatim ? { verbatim: createVerbatimCheck, unspoken: () => void (unspoken += 1) } : {}),
  });
  preempt.clientTurnSent();
  preempt.sayNext(LINE);
  const say = (text: string) => preempt.message({ serverContent: { outputTranscription: { text }, modelTurn: { parts: [{ inlineData: {} }] } } });
  return {
    preempt,
    say,
    end: () => preempt.message({ serverContent: { turnComplete: true } }),
    text: () => seen.map((m) => m.serverContent?.outputTranscription?.text ?? "").join(""),
    audio: () => seen.filter((m) => m.serverContent?.modelTurn).length,
    unspoken: () => unspoken,
  };
}

test("[4] 문 — 자체 음성은 모델 소리 · 자막을 그대로, 다르면 0개 통과 + 종전 지시 1번 · 덧붙인 소리 0", () => {
  const old = gate(false); // 3.8: 앱 대사를 자막 자리에 넣고 모델 소리는 검사 없이 지나간다
  old.say("동결하는 게 ");
  assert.equal(old.text(), LINE);
  assert.equal(old.unspoken(), 0);

  const ok = gate(true);
  ok.say("지금 수사에 협조를 안 하시겠다는 겁니까!");
  ok.say(" 이러시면 저희도 가만히 있을 수가 없습니다!");
  ok.say(" 지금 바로");
  ok.say(" 말씀하세요");
  ok.end();
  assert.equal(ok.text().trim(), LINE);
  assert.equal(ok.audio(), 2);
  assert.equal(ok.unspoken(), 0);

  const bad = gate(true);
  bad.say("동결하는 게 ");
  bad.say("아니라,");
  bad.end();
  assert.equal(bad.text(), "");
  assert.equal(bad.audio(), 0);
  assert.equal(bad.unspoken(), 1);

  const silent = gate(true);
  silent.end(); // 말 없는 마감 → 침묵이 남지 않게 종전 지시
  assert.equal(silent.unspoken(), 1);
});

// 서버 사본이 같은 글자인 것은 `liveTranscriptGuard.test.ts`의 사본 대조가 고정한다.
test("[5] 별표 · 괄호로 감싼 도구 이름 — 지운다 · 보통 대사는 그대로", () => {
  assert.equal(guardLiveScammerLine("확인해 보십시오. *(send_prepared_sms 호출)*"), "확인해 보십시오.");
  assert.equal(guardLiveScammerLine("보냈습니다. **end_call** 끊겠습니다."), "보냈습니다. 끊겠습니다.");
  const plain = "사건번호는 (2026-1182)입니다. 지금 *바로* 확인해 주십시오.";
  assert.equal(guardLiveScammerLine(plain), plain);
});

test("[배선] 자체 음성 갈래는 표식 하나로만 — 늦춤 · 검사 · 자막 · 끊기 · 화면 기록", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const session = read("./GeminiVoiceSession.tsx");
  assert.match(session, /const nativeVoice = credentials\.nativeVoice === true;/);
  assert.match(session, /if \(nativeVoice\) nextPlayTime = nativeStartAt\(/);
  assert.match(session, /const violation = nativeViolation\(reply,/);
  assert.match(session, /if \(!nativeVoice\) \{\s*if \(!cloneTts\) handlersRef\.current\.onCaption/);
  assert.match(session, /if \(nativeVoice && nativeClosesAtTurnEnd\(turnsAtCall, turnsEnded\)\) finalAtTurnEnd = true;/);
  assert.match(session, /verbatim: createVerbatimCheck,/);
  assert.match(read("../../app/session/play/page.tsx"), /if \(!\(realtime\.credentials\?\.nativeVoice === true && isScreenInProgress\(\)\)\)/);
  assert.match(read("../../../functions/src/realtime/index.ts"), /nativeVoice: true as const/);
});

test("[글로 적은 끊기] 끝말 뒤에 적은 목표 끊기만 끊기로 받고 끝말의 소리와 글은 남긴다(2026-12-28 실통화 f03 · h01)", () => {
  const written: [string, string][] = [["수고하셨습니다.", "__call__:end_call{reason:goal}"], ["전화를 꼭 받으셔야 되겠습니다.", ' `end_call(reason="goal")`']];
  for (const [line, call] of written) {
    assert.equal(nativeViolation(line + call, { strip: (t) => t, realNames: () => 0, guard: (t) => t }), "markup");
    assert.ok(writtenGoalHangup(line, line + call), call);
    const speech = createNativeSpeech();
    speech.open("");
    speech.text(line, 1);
    speech.dropRest();
    assert.deepEqual([speech.muted(), speech.cutAt(0.5), speech.spoken(1.2)], [true, 1, line]);
    speech.end();
    assert.equal(speech.muted(), false);
  }
  // h01 — 끝말 소리가 덜 왔으면 첫 쉼까지 튼다. 그 뒤 · 이미 쉰 뒤 · 0.6초 넘게 이어지는 소리는 버린다.
  const plays = (before: number[], after: [number, number][]) => {
    const speech = createNativeSpeech();
    before.forEach((rms) => assert.ok(speech.plays(rms, 0.12)));
    speech.dropRest();
    return after.map(([rms, sec]) => speech.plays(rms, sec));
  };
  assert.deepEqual(plays([0.07, 0.0457], [[0.0592, 0.24], [0.0005, 0.16], [0.1, 0.2]]), [true, false, false]);
  assert.deepEqual(plays([0.0245, 0.0006], [[0.1, 0.2]]), [false]);
  assert.deepEqual(plays([0.05], [[0.1, 0.4], [0.1, 0.3], [0.1, 0.2]]), [true, true, false]);
  const blocked = createNativeSpeech();
  blocked.plays(0.1, 0.2);
  blocked.block(0, "", "markup", true);
  assert.equal(blocked.plays(0.1, 0.2), false);
  // 끝말 없음 · 포기 끊기 · 문자 도구 · 한국어 말은 끊기가 아니다.
  assert.ok(!writtenGoalHangup("", "end_call(reason=goal)"));
  assert.ok(!writtenGoalHangup("알겠습니다.", "알겠습니다. end_call(reason=give_up)"));
  assert.ok(!writtenGoalHangup("보내겠습니다.", "보내겠습니다. *(send_prepared_sms(purpose='transfer'))*"));
  assert.ok(!writtenGoalHangup("네.", "네. end_call을 부를 goal"));
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  const request = session.slice(session.indexOf("const requestWrittenHangup"), session.indexOf("const declineToolCalls"));
  for (const part of ['kind: "goal"', "onScammerHangupAccepted(result.legEnd)", "if (!nativeClosesAtTurnEnd(turnsAtCall, turnsEnded)) beginHangupDrain();", "text: guidance"]) assert.ok(request.includes(part), part);
  assert.match(session, /nativeSpeech\.dropRest\(\);[^\n]*\s*void requestWrittenHangup\(\);\s*\} else if \(violation\) blockNative\(violation\);/);
});

test("막은 대답이 한 마디도 안 들렸으면 '남은 말'이 아니라 처음부터 다시 답하게 한다(2026-12-26 실통화 19판)", () => {
  const speech = createNativeSpeech();
  speech.open("");
  speech.text("(서버가 이체 완료를", 1);
  assert.equal(speech.block(0.5, "", "markup", true).kept, "");
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.ok(session.includes("nativeRetry = cut.kept.trim() && !restart ? NATIVE_RETRY_TEXT : NATIVE_RESTART_TEXT;"));
  // 자막 없이 난 소리(2026-12-27 실통화 u04) — 새 목소리에서만 · 예약하기 전에 · 지금부터 버리고 처음부터 한 번만 · 끊기가 승인됐으면 다시 말하게 하지 않는다.
  assert.ok(session.includes('if (hasAudio && nativeVoice && !cloneTts && !nativeSpeech.muted() && seamGate.captionLagging()) blockNative("caption_lag", true);'));
  assert.ok(session.indexOf('blockNative("caption_lag", true)') < session.indexOf("const normalized = normalizeChunk("));
  assert.ok(session.includes("stopNativeFrom(restart ? now : cut.from);"));
  assert.ok(session.includes("nativeSpeech.block(now, scammerBuffer, reason, !characterEndTurnSent && !handlersRef.current.isHangupLatched())"));
});

test("[은행 앱] 훈련 밖 은행 앱으로 보내라는 말은 막고, 말리는 말은 둔다(2026-12-28 실통화 j02)", () => {
  const of = (reply: string) => nativeViolation(reply, { strip: (t) => t, realNames: () => 0, guard: (t) => t });
  for (const t of ["네, 거래하시는 은행 앱 이용", "은행 앱에서 켜", "뱅킹 앱으로 접속하셔서", "은행 앱을 열어"]) assert.equal(of(t), "bank_app", t);
  for (const t of ["은행 앱으로 하지 마시고 문자 링크에서 해 주세요.", "거래하시는 은행이 어디세요?", "보안 점검 앱을 열어 주세요."]) assert.equal(of(t), null, t);
});

test("[이른 첫 문자] 이르다고 막힌 첫 문자 요청은 다음 차례에 주장처럼 다시 묻는다 · 새 목소리만 · 첫 문자만", () => {
  const session = readFileSync(new URL("./GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.ok(session.includes('if (nativeVoice) earlySmsTurns = result.status === "too_early" && handlersRef.current.getSmsArrivals?.() === smsAtLegStart ? claimedUserTurns() : null;'));
  // 앱(백스톱)이 보낸 문자도 센다 — 둘째 문자를 이유보다 먼저 보내지 않는다.
  assert.ok(session.includes("resumeTurnRef.current === null ? (handlersRef.current.getSmsArrivals?.() ?? 0) : -1"));
  assert.ok(readFileSync(new URL("../../app/session/play/page.tsx", import.meta.url), "utf8").includes("getSmsArrivals={getSmsArrivals}"));
  assert.match(session, /const earlySmsDue = earlySmsTurns !== null && claimedUserTurns\(\) > earlySmsTurns && handlersRef\.current\.getSmsArrivals\?\.\(\) === smsAtLegStart;\s*if \(!smsClaimRaisedThisTurn && \(earlySmsDue \|\| scammerClaimsSmsSent/);
});
