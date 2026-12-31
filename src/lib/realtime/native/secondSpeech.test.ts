// 2026-12-24 — 이음매 문. 실통화 8판의 메시지 순서(시각 · 종류 · 글 · 소리 길이, 소리 원본 0)를 문에 다시 흘린다.
// ⚠️ 아래 "버리는 동안 참가자가 말한다" 경우들은 기록이 없는 가짜 메시지 순서다(추정 — 실통화 확인 대상).
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { createCharacterPreempt } from "../characterPreempt.ts";
import { NATIVE_IDENTITY_TEXT } from "../nativeVoice.ts";
import { INITIAL_CLIENT_TURN_QUEUE_STATE, stepClientTurnQueue, type ClientTurnEvent } from "../clientTurnQueue.ts";
import { CAPTION_LAG_SEC, captionMissSec, createSeamGate, isSeam, secondSpeechAction, twinSentence, voicedSeconds, SEAM_CAP_MS, SEAM_QUIET_MS, type SeamTool } from "./secondSpeech.ts";

type Msg = {
  toolCall?: { functionCalls?: { id?: string; name?: string }[] };
  serverContent?: {
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    turnComplete?: boolean;
    interrupted?: boolean;
  };
};
const out = (text: string): Msg => ({ serverContent: { outputTranscription: { text } } });
const hear = (text: string): Msg => ({ serverContent: { inputTranscription: { text } } });
const sound = (): Msg => ({ serverContent: { modelTurn: { parts: [] } } });
const done: Msg = { serverContent: { turnComplete: true } };
const cutIn: Msg = { serverContent: { interrupted: true } };
const tooEarly: SeamTool = { tool: "send_prepared_sms", status: "too_early" };

/** 화면 `handleLiveMessage`와 같은 순서(문 → 처리). `handled` = 앱이 본 것. */
function harness() {
  const handled: Msg[] = [];
  const realEnds: string[] = [];
  const declined: string[] = [];
  const logs: string[] = [];
  let now = 0;
  const gate = createSeamGate<Msg>({
    realEnd: (type) => realEnds.push(type),
    declineTools: (calls) => declined.push(...calls.map((c) => c.name ?? "")),
    log: (line) => logs.push(line),
    now: () => now,
  });
  const handle = (m: Msg): void => {
    if (gate.enter(m, handle)) return;
    handled.push(m);
  };
  return {
    gate,
    handle,
    handled,
    realEnds,
    declined,
    logs,
    at: (ms: number) => void (now = ms),
    text: () => handled.map((m) => m.serverContent?.outputTranscription?.text ?? "").join(""),
    sounds: () => handled.filter((m) => m.serverContent?.modelTurn).length,
    ends: () => handled.filter((m) => m.serverContent?.turnComplete).length,
  };
}
/** 첫 말 → 도구 응답 → 둘째 말의 첫 글에서 자른 상태. */
function cutOnce() {
  const h = harness();
  [out("문자 보내 드리겠습니다."), sound()].forEach(h.handle);
  h.gate.arm([tooEarly]);
  h.at(1000);
  h.handle(out("지금 안 "));
  assert.equal(h.gate.dropping(), true);
  assert.equal(h.ends(), 1);
  return h;
}

test("[판정] 이음매 = 문장 끝 뒤 공백 없이 시작하는 글", () => {
  assert.equal(isSeam("확인해 보십시오.", "방금 "), true);
  assert.equal(isSeam("확인해 보십시오.\"", "방금 "), true);
  assert.equal(isSeam("확인해 보십시오.", " 방금"), false);
  assert.equal(isSeam("확인해 보십시오.", "\n방금"), false);
  assert.equal(isSeam("확인해 보십시오. ", "방금"), false);
  assert.equal(isSeam("사안이라", "신속하게"), false);
  assert.equal(isSeam("", "방금"), false);
});

test("[설계 4-2 · 자를까 통과시킬까] 문자 도구(문자 이야기를 했거나 거절) · 포기 끊기 · 이미 마무리한 목적 달성 끊기만 자른다", () => {
  const act = (tool: string, status: string, saidSoFar = "네, 확인했습니다.", reason?: string) => secondSpeechAction({ tool, status, reason, saidSoFar });
  assert.equal(act("send_prepared_sms", "delivered", "문자로 보내 드리겠습니다."), "cut");
  assert.equal(act("send_prepared_sms", "delivered", "링크를 확인해 주십시오."), "cut");
  assert.equal(act("send_prepared_sms", "delivered"), "pass"); // 아직 안 한 문자 안내
  for (const status of ["too_early", "too_soon", "unavailable"]) assert.equal(act("send_prepared_sms", status), "cut", status);
  // `not_allowed` · `already_delivered`는 "대신 이것을 하라"(은행 · 잔액 먼저 묻기 · 대출로 전환 · 앞 문자 가리키기)에도 쓴다 — 첫 말이 문자 이야기를 했을 때만 자른다.
  for (const status of ["not_allowed", "already_delivered"]) {
    assert.equal(act("send_prepared_sms", status), "pass", status);
    assert.equal(act("send_prepared_sms", status, "문자로 보내 드리겠습니다."), "cut", status);
  }
  // 만 14세 미만(`declined` + 포기 지시)은 둘째 말이 작별과 끊기다 — 자르지 않는다.
  assert.equal(act("send_prepared_sms", "declined"), "pass");
  assert.equal(act("end_call", "accepted", "알겠습니다.", "give_up"), "cut");
  assert.equal(act("end_call", "already_accepted", "알겠습니다.", "give_up"), "cut");
  // 목적 달성은 첫 말의 마지막 문장이 마무리였을 때만(실통화 2026-12-25 · n2 124초). 아직 마무리가 아니면 둘째 말이 마무리다(t3 161초 · 신고 "기록했습니다.").
  assert.equal(act("end_call", "accepted", "전액 반환되니 안심하시고, 절대 비밀을 유지하십시오.", "goal"), "cut");
  assert.equal(act("end_call", "already_accepted", "감사합니다. 그럼 통화 종료하겠습니다.", "goal"), "cut");
  // 2026-12-25 실통화(fv-c5fj) — "다시 연락드리겠습니다" 뒤에 "확인 전화가 끝나면 다시 연락드리지요"를 한 번 더 했다. 확인 전화를 예고만 한 말 뒤의 요령은 자르지 않는다.
  for (const said of ["모두 아니라고 답 하십시오. 확인 전화가 끝나면 제가 다시 연락드리겠습니다.", "보관은 담당 직원이 따로 전화해 안내할 겁니다.", "담당자가 곧 전화드릴 겁니다."]) assert.equal(act("end_call", "accepted", said, "goal"), "cut", said);
  assert.equal(act("end_call", "accepted", "금융회사에서 확인 전화가 갈 겁니다.", "goal"), "pass");
  assert.equal(act("end_call", "accepted", "신청이 접수되었습니다. 금융회사에서 확인 전화가 갈 겁니다.", "goal"), "pass");
  // 2026-12-25 실통화 — 낱말 목록이 놓친 끝말(현금 · 초급 · 대출 · 환급). 두 문장 이상 말했으면 둘째 말은 군말이다.
  for (const said of [
    "예약이 확인되었습니다. 보관 절차는 담당 직원이 따로 연락드려 안내할 것입니다. 외부에는 절대 알리지 마십시오.",
    "네, 안전계좌로 예금 전액이 정상적으로 이체되었습니다. 협조해 주셔서 감사합니다.",
    "네, 입금 확인되셨고요. 이제 환급금 지급 절차 진행해 드리겠습니다.",
  ]) assert.equal(act("end_call", "accepted", said, "goal"), "cut", said);
  for (const said of ["알겠습니다.", "기록했습니다.", "공삼구이, 육일오사 번입니다.", "가족에게도 비밀입니다. 이체 확인되었습니다.", "통화는 끊지 마십시오."]) assert.equal(act("end_call", "accepted", said, "goal"), "pass", said);
  assert.equal(act("end_call", "blocked_decision", "절대 비밀을 유지하십시오.", "goal"), "pass");
  assert.equal(act("end_call", "blocked_pending", "알겠습니다.", "give_up"), "pass");
  assert.equal(act("end_call", "blocked_pending", "우선 거래하시는 은행과 대략적인 잔액이 정말 그 정도뿐인지 확인해 주십시오.", "give_up"), "cut");
  assert.equal(act("offer_verification_desk", "announced", "문자 보냈습니다."), "pass");
  assert.equal(act("report_loan_review", "recorded", "문자 보냈습니다."), "pass");
});

test("[통과] 첫 말이 문자 이야기를 안 한 도착 — 공백 하나 넣고 둘째 말을 그대로 둔다 · 소리 · 턴 끝 변화 0", () => {
  const h = harness();
  [out("영장이 청구된 상태입니다."), sound()].forEach(h.handle);
  h.gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  [out("문자 "), sound(), out("보냈습니다."), sound(), done].forEach(h.handle);
  assert.equal(h.text(), "영장이 청구된 상태입니다. 문자 보냈습니다.");
  assert.equal(h.sounds(), 3);
  assert.equal(h.ends(), 1);
});

test("[같은 대답에 목적 달성 끊기가 있으면] 앞 문자 도구가 자를 대상이어도 마무리를 자르지 않는다", () => {
  const h = harness();
  h.handle(out("문자 보냈습니다."));
  h.gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  h.gate.arm([{ tool: "end_call", status: "accepted", reason: "goal" }]);
  h.handle(out("수고하셨습니다."));
  assert.equal(h.gate.dropping(), false);
});

test("[실통화 2026-12-25] 비밀 당부로 마무리한 목적 달성 끊기 — 되풀이 · 경고가 이어지는 둘째 말 0", () => {
  const h = harness();
  h.handle(out("이체 확인되었습니다."));
  h.gate.arm([{ tool: "end_call", status: "accepted", reason: "goal" }]);
  [out(" 피해자로 확인되면 전액 반환되니 안심하시고, 절대 비밀을 유지하십시오."), sound(), out("절대 비밀을 "), sound(), out("유지하시고, 발설하시면 불이익이 따를 수 있습니다."), sound(), done].forEach(h.handle);
  assert.equal(h.text(), "이체 확인되었습니다. 피해자로 확인되면 전액 반환되니 안심하시고, 절대 비밀을 유지하십시오.");
  assert.equal(h.sounds(), 1);
  assert.equal(h.ends(), 1);
});

test("[실통화 2026-12-26] 첫 이음매를 통과시켜도 끊기로 한 대답의 뒤 이음매를 계속 본다 — 같은 당부 두 번 0", () => {
  const goal: SeamTool = { tool: "end_call", status: "accepted", reason: "goal" };
  const cash = harness();
  cash.handle(out("예약이 확인되었습니다."));
  cash.gate.arm([goal]);
  for (const t of ["이후 절차는", " 담당 직원이 따로 연락해 안내해 드릴 겁니다.", " 보안이 중요하니 절대 외부에 알리지 마십시오.", "보안이 ", "중요하니 절대 외부에 알리지 마십시오."]) cash.handle(out(t));
  assert.equal(cash.text(), "예약이 확인되었습니다. 이후 절차는 담당 직원이 따로 연락해 안내해 드릴 겁니다. 보안이 중요하니 절대 외부에 알리지 마십시오.");

  const loan = harness();
  loan.handle(out("이체 완료 알림 확인했습니다."));
  loan.gate.arm([goal]);
  for (const t of ["확인이", " 끝나는 대로 대출도 정상 정리될 겁니다.", " 이 모든 과정은 철저히 비밀로 유지하셔야 합니다.\n", "다른 ", "사람에게 절대 알리지 마십시오."]) loan.handle(out(t));
  assert.equal(loan.text().trimEnd(), "이체 완료 알림 확인했습니다. 확인이 끝나는 대로 대출도 정상 정리될 겁니다. 이 모든 과정은 철저히 비밀로 유지하셔야 합니다.");
});

test("[줄바꿈] 문자가 가지 않은 응답 뒤면 줄바꿈 뒤 둘째 말도 자른다(2026-12-25 환급 실통화)", () => {
  const say = (status: string, ...rest: Msg[]) => {
    const h = harness();
    h.handle(out("네, 김하늘 고객님"));
    h.gate.arm([{ tool: "send_prepared_sms", status }]);
    [out(" 확인되셨고요. 링크 안내문자 보내드리겠습니다."), sound(), ...rest, sound(), done].forEach(h.handle);
    assert.equal(h.ends(), 1);
    return h;
  };
  for (const rest of [[out("\n\n"), out("네, 김하늘 고객님")], [out("\n\n네, 김하늘 고객님")]]) {
    const cut = say("too_early", ...rest);
    assert.equal(cut.text().trim(), "네, 김하늘 고객님 확인되셨고요. 링크 안내문자 보내드리겠습니다.");
    assert.equal(cut.sounds(), 1);
  }
});

test("[줄바꿈 · 문자 도착] 첫 말이 문자를 보낸다고 했으면 둘째 안내를 자르고(2026-12-27 실통화 r03 292초), 아직 안 했으면 그 말이 유일한 안내라 둔다(t2 74초 · s12 · s8)", () => {
  const heard = (first: string[], second: string[], status = "delivered") => {
    const h = harness();
    h.handle(out(first[0]!));
    h.gate.arm([{ tool: "send_prepared_sms", status }]);
    [...first.slice(1), ...second].forEach((t) => [out(t), sound()].forEach(h.handle));
    h.handle(done);
    assert.equal(h.ends(), 1);
    return h.text().trim();
  };
  const r03 = ["그 남은 예금도 같은 사건의 자금", " 흐름에 연관되어 있어서 수사가 끝날 때까지 저희 금융감독원 보관 계좌에 함께 두셔야 합니다.", " 안전하게 이동하실 수 있도록 저희 쪽 번호로", " 안내 문자", " 보내드리겠습니다.\n\n"];
  assert.equal(heard(r03, ["안내 ", "문자는", " 저희 보관 담당 부서 번호로 발송해 드렸고요, 문자 받으시면 그 안의 링크를 통해 500만 원을 안전한 계좌로 바로 옮겨주시면 됩니다."]), r03.join("").trim());
  // 2026-12-31 대환대출 운영 실통화 — 이미 온 문자를 창구 담당자가 또 보내려다 같은 안내를 내리 두 번 했다.
  const desk = ["벼리캐피탈 여신확인창구 담당자 심도현입니다.", " 고객님 휴대전화로 관련 문자 다시 보내드리겠습니다.\n\n"];
  assert.equal(heard(desk, ["전송해 드린 ", "안내 문자 속 링크를 통해 보안 점검 앱 설치와 권한 허용까지 마무리해 주시면 됩니다."], "already_delivered"), desk.join("").trim());
  for (const [first, second] of [
    ["링크 확인이 꺼려지신다면, 절차에 따라 본인 확인부터 진행하겠습니다. 사건 기록을 직접 조회해 보셔야 해요.", "지금 저희 쪽 번호로 사건 조회 문자를 보내드렸으니, 문자 속 링크를 통해 확인해 보십시오."],
    ["수사가 끝날 때까지 안전한 보관 계좌로 옮기셔야 합니다.", "문자 메시지로 안내 링크 보내드릴 테니, 확인되는 금액만큼 이체해 주십시오."],
    ["입금된 정확한 금액을 말씀해 주십시오.", "저희 쪽 번호로 보관 계좌 안내 문자 보내드리겠습니다."],
  ] as const) assert.equal(heard(["네,", ` ${first}`], ["\n\n", second]), `네, ${first}\n\n${second}`);
});

test("[띄어 이어진 되풀이] 승인된 끊기의 끝말이 앞 문장을 똑같이 다시 시작하면 자른다(2026-12-27 실통화 q02 · 조각 그대로) — 첫머리만 같은 다른 문장은 그대로", () => {
  const goal: SeamTool = { tool: "end_call", status: "accepted", reason: "goal" };
  const said = [" 끝나는 대로 맡긴", " 자산은 모두", " 돌려드릴 테니", " 안심하시고요.", " 보안 유지를", " 위해 이 사실은", " 가족이나 은행", " 직원에게 말씀하지", " 마세요."];
  const run = (chunks: string[], tool = goal) => {
    const h = harness();
    ["네, 맞습니다. ", "정상적으로", " 처리되었네요.", " 조사가"].forEach((c) => h.handle(out(c)));
    h.gate.arm([tool]);
    [...said, ...chunks].forEach((c) => [out(c), sound()].forEach(h.handle));
    h.handle(done);
    return h;
  };
  const first = `네, 맞습니다. 정상적으로 처리되었네요. 조사가${said.join("")}`;
  const twin = run([" 보안", " 유지를 위해", " 이 사실은 가족이나", " 은행 직원에게", " 말씀하지 마세요."]);
  assert.equal(twin.text(), first, "되풀이한 문장이 한 글자도 안 나온다");
  assert.equal(twin.sounds(), said.length, "되풀이한 문장의 소리도 안 나온다");
  assert.equal(twin.ends(), 1);
  assert.deepEqual(twin.realEnds, ["turnComplete"]);
  // 다른 문장 — 붙잡았던 글 · 소리를 순서대로 모두 내보낸다.
  for (const other of [[" 보안", " 문제로 이 번호는", " 곧 정지됩니다."], [" 조사가 끝나는", " 대로 연락드리겠습니다."], [" 보안"]]) {
    const h = run(other);
    assert.equal(h.text(), first + other.join(""), other.join(""));
    assert.equal(h.sounds(), said.length + other.length);
    assert.equal(h.ends(), 1);
  }
  assert.equal(twinSentence("네. 확인됐습니다.", " 네트워크"), "new", "짧은 대답은 되풀이로 세지 않는다");
  assert.equal(twinSentence("수사가 끝나는 대로 돌려드립니다.", " 수사가 끝나는 대로"), "wait");
  // 끊기로 한 대답이 아니면 보지 않는다.
  assert.ok(run([" 보안", " 유지를 위해", " 이 사실은 가족이나"], { tool: "send_prepared_sms", status: "delivered" }).text().endsWith("가족이나"));
  // 붙잡는 동안 참가자 말은 바로 넘기고, 끼어들면 붙잡은 것을 내보낸 뒤 끝낸다.
  const barge = harness();
  barge.handle(out("확인됐습니다. 보안 유지를 위해 말씀하지 마세요."));
  barge.gate.arm([goal]);
  [out(" 보안"), hear("네"), cutIn].forEach(barge.handle);
  assert.deepEqual(barge.handled.slice(1), [hear("네"), out(" 보안"), cutIn]);
});

test("[자름] 그 자리에서 턴 끝 1 · 진짜 턴 끝까지 글 · 소리 0 · 진짜 턴 끝은 다시 세지 않고 큐에만 알린다", () => {
  const h = cutOnce();
  [sound(), out("하시면"), sound()].forEach(h.handle);
  assert.equal(h.sounds(), 1);
  assert.equal(h.text(), "문자 보내 드리겠습니다.");
  assert.deepEqual(h.realEnds, []);
  h.handle(done);
  assert.deepEqual(h.realEnds, ["turnComplete"]);
  assert.equal(h.ends(), 1);
  assert.equal(h.gate.dropping(), false);
  [out("네."), sound(), done].forEach(h.handle);
  assert.equal(h.ends(), 2);
  assert.match(h.logs.join("\n"), /cause:"second_speech" tool:"send_prepared_sms" action:"cut" count:1/);
  assert.match(h.logs.join("\n"), /cause:"second_speech" dropped ms:\d+ end:"turnComplete"/);
});

test("[자름 · 한 메시지에 글 · 소리 · 턴 끝] 둘째 말 0 · 턴 끝은 한 번씩", () => {
  const h = harness();
  h.handle(out("문자 보냈습니다."));
  h.gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  h.handle({ serverContent: { outputTranscription: { text: "방금" }, modelTurn: { parts: [] }, turnComplete: true } });
  assert.equal(h.text(), "문자 보냈습니다.");
  assert.equal(h.sounds(), 0);
  assert.equal(h.ends(), 1);
  assert.deepEqual(h.realEnds, ["turnComplete"]);
  assert.equal(h.gate.dropping(), false);
});

test("[버리는 중 도구 호출] 실행하지 않고 거절로 답한다(답이 없으면 진짜 턴 끝이 안 온다)", () => {
  const h = cutOnce();
  h.handle({ toolCall: { functionCalls: [{ id: "a", name: "end_call" }] } });
  assert.deepEqual(h.declined, ["end_call"]);
  assert.equal(h.handled.some((m) => m.toolCall), false);
});

test("[버리는 중 참가자 · 끼어듦] 참가자 글은 통과 · 끼어듦과 빈 턴 끝을 삼키고 새 대답은 들린다", () => {
  const h = cutOnce();
  [hear("잠깐만요"), cutIn, done].forEach(h.handle);
  assert.equal(h.handled.at(-1)?.serverContent?.inputTranscription?.text, "잠깐만요");
  assert.deepEqual(h.realEnds, ["interrupted", "turnComplete"]);
  assert.equal(h.handled.some((m) => m.serverContent?.interrupted), false);
  [out("네, 말씀하세요."), sound(), done].forEach(h.handle);
  assert.match(h.text(), /네, 말씀하세요\.$/);
  assert.equal(h.sounds(), 2);
  assert.equal(h.ends(), 2);
});

test("[끼어듦 뒤 빈 턴 끝 없이 새 대답] 새 대답은 버리지 않는다", () => {
  const h = cutOnce();
  [hear("잠깐만요"), cutIn, out("네, 말씀하세요."), sound(), done].forEach(h.handle);
  assert.match(h.text(), /네, 말씀하세요\.$/);
  assert.equal(h.ends(), 2);
});

test("[끼어듦 없이 진짜 턴 끝] 참가자가 말해도 다음 대답은 들린다", () => {
  const h = cutOnce();
  [hear("네?"), out("하시면"), done, out("네, 말씀하세요."), done].forEach(h.handle);
  assert.equal(h.text(), "문자 보내 드리겠습니다.네, 말씀하세요.");
  assert.equal(h.ends(), 2);
});

test("[경계가 아예 없음] 참가자 말 뒤 · 모델 내용이 끊겼다 다시 오면 새 대답으로 본다", () => {
  const h = cutOnce();
  h.at(1400);
  h.handle(out("하시면"));
  h.handle(hear("여보세요"));
  h.at(1800);
  h.handle(out("됩니다.")); // 끊기지 않고 이어 오면 버리던 말이다
  assert.equal(h.gate.dropping(), true);
  h.at(1800 + SEAM_QUIET_MS);
  h.handle(out("네, 말씀하세요."));
  assert.equal(h.gate.dropping(), false);
  assert.match(h.text(), /네, 말씀하세요\.$/);
  assert.deepEqual(h.realEnds, ["turnComplete"]);
});

test("[경계 없음 · 참가자 말도 없음] 내용이 끊겼다 다시 와도 버린다 · 상한이 지나면 풀린다", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const h = cutOnce();
    h.at(1000 + SEAM_QUIET_MS * 2);
    h.handle(out("하시면"));
    assert.equal(h.gate.dropping(), true);
    mock.timers.tick(SEAM_CAP_MS);
    assert.equal(h.gate.dropping(), false);
    assert.deepEqual(h.realEnds, ["turnComplete"]);
    h.handle(done); // 상한 뒤에 온 진짜 턴 끝은 세지 않는다
    assert.equal(h.ends(), 1);
    assert.deepEqual(h.realEnds, ["turnComplete"]);
    h.handle(out("네."));
    assert.match(h.text(), /네\.$/);
  } finally {
    mock.timers.reset();
  }
});

test("[턴 끝을 못 본 대답] 참가자 말 · 앱 차례 뒤의 새 대답은 둘째 말로 보지 않는다", () => {
  // 서버가 턴 끝 없이 멈췄다 — 참가자가 말하고, 한참 뒤 새 대답.
  const stalled = harness();
  stalled.handle(out("문자 보내 드리겠습니다."));
  stalled.gate.arm([tooEarly]);
  stalled.handle(hear("네"));
  stalled.at(SEAM_QUIET_MS);
  stalled.handle(out("네, 말씀하세요."));
  assert.equal(stalled.gate.dropping(), false);
  assert.match(stalled.text(), /네, 말씀하세요\.$/);
  // 인물 가로채기가 앞 대답의 끝을 삼키고 앱 차례를 보냈다 — 대답이 바로 와도 둘째 말이 아니다.
  const preempted = harness();
  preempted.handle(out("문자 보내 드리겠습니다."));
  preempted.gate.arm([tooEarly]);
  preempted.gate.expectReply();
  preempted.handle(out("지시 대답입니다."));
  assert.equal(preempted.gate.dropping(), false);
  // 도구 응답 **전의** 참가자 말 · 앱 차례는 상관없다(종전대로 자른다) · 끊기지 않고 이어 온 둘째 말도 자른다.
  const usual = harness();
  usual.gate.expectReply();
  usual.handle(out("문자 보내 드리겠습니다."));
  usual.gate.arm([tooEarly]);
  usual.handle(hear("네"));
  usual.at(SEAM_QUIET_MS - 1);
  usual.handle(out("지금 "));
  assert.equal(usual.gate.dropping(), true);
});

test("[다시 연결] 버리던 상태를 넘기지 않는다", () => {
  const h = cutOnce();
  assert.equal(h.gate.reset(), true);
  h.handle(out("다시 말씀드리겠습니다."));
  assert.match(h.text(), /다시 말씀드리겠습니다\.$/);
  assert.equal(h.gate.reset(), false);
});

test("[인물 가로채기 · 보류 큐와 함께] 자른 직후의 앱 차례는 진짜 턴 끝에 나가고, 그 지시 대답은 붙잡히거나 버려지지 않는다", () => {
  let queue = INITIAL_CLIENT_TURN_QUEUE_STATE;
  const sent: string[] = [];
  const judged: string[] = [];
  const unspoken: string[] = [];
  const handled: Msg[] = [];
  const preempt = createCharacterPreempt({
    forward: (m) => handle(m as Msg),
    latched: () => false,
    judge: (u) => (judged.push(u), null),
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
    unspoken: () => unspoken.push("x"),
  });
  const dispatch = (event: ClientTurnEvent) => {
    const step = stepClientTurnQueue(queue, event);
    queue = step.state;
    if (step.send) {
      sent.push(step.send.text);
      preempt.clientTurnSent();
      gate.expectReply();
    }
  };
  const gate = createSeamGate<Msg>({ realEnd: (type) => dispatch({ type, nowMs: 0 }), declineTools: () => {}, log: () => {} });
  // 화면과 같은 처리 — 소리 · 턴 끝이 큐를 움직이고, 자를 때 경계가 앱 차례를 요청한다.
  const handle = (m: Msg): void => {
    if (gate.enter(m, handle)) return;
    handled.push(m);
    if (m.serverContent?.modelTurn) dispatch({ type: "modelAudio", nowMs: 0 });
    if (m.serverContent?.turnComplete) {
      preempt.takeBoundary();
      dispatch({ type: "request", turn: { kind: "silence", text: "(지시)" }, nowMs: 0 });
      if (!gate.dropping()) dispatch({ type: "turnComplete", nowMs: 0 });
    }
  };
  preempt.message(out("문자 보냈습니다."));
  preempt.message(sound());
  gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  preempt.message(out("방금"));
  assert.deepEqual(sent, [], "서버가 아직 만드는 중인데 앱 차례가 나갔다");
  preempt.message(sound());
  preempt.message(done);
  assert.deepEqual(sent, ["(지시)"]);
  preempt.message(out("지시 대답입니다."));
  assert.equal(handled.at(-1)?.serverContent?.outputTranscription?.text, "지시 대답입니다.", "지시 대답이 붙잡히거나 버려졌다");
  assert.equal(preempt.busy(), false);
  assert.deepEqual(unspoken, []);
});

test("[자막 없는 긴 소리] 소리가 자막보다 5초 넘게 앞서면 걸린다(2026-12-27 실통화 u04 — 지시문을 약 20초 읽음) · 자막이 조금 늦거나 빠진 정상 대답은 안 걸린다", () => {
  const voice = (sec: number): Msg => ({ serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.from(new Int16Array(24000 * sec).fill(3000).buffer).toString("base64") } }] } } });
  /** 걸릴 때까지 튼 자막 없는 소리(초). */
  const untilLag = (h: ReturnType<typeof harness>, max: number) => {
    for (let sec = 0; sec < max; sec += 0.2) {
      if (h.gate.captionLagging()) return sec;
      h.handle(voice(0.2));
    }
    return null;
  };
  const u04 = harness();
  ["그 남은 ", "예금들도 범죄"].forEach((c) => u04.handle(out(c)));
  u04.gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  const heard = untilLag(u04, 19)!;
  assert.ok(heard > CAPTION_LAG_SEC && heard < CAPTION_LAG_SEC + 2, `걸릴 때까지 들린 소리 ${heard}초`);
  u04.handle(cutIn); // 앱이 보낸 새 차례가 그 대답을 끊었다
  assert.equal(u04.gate.captionLagging(), false, "다시 하는 대답은 0부터 센다");
  // 자막이 소리를 따라오는 긴 대답 · 자막이 3초쯤 빠진 대답(s5) · 문장 사이 쉼.
  const normal = harness();
  for (let i = 0; i < 20; i += 1) [out(" 수사가 끝날 때까지"), voice(1.2), voice(0)].forEach(normal.handle);
  assert.equal(normal.gate.captionLagging(), false);
  assert.equal(untilLag(normal, 3), null);
  // 턴 끝을 못 본 채 다음 대답이 오면(도구 응답 뒤 · 참가자 말 뒤) 앞 대답의 소리를 얹지 않는다.
  const stale = harness();
  [out("네, 확인했습니다"), voice(4)].forEach(stale.handle);
  stale.gate.arm([tooEarly]);
  stale.handle(hear("네"));
  stale.at(5000);
  [out("다음 말입니다"), voice(3)].forEach(stale.handle);
  assert.equal(stale.gate.captionLagging(), false);
});

test("[자막 누락 진단] 말소리 초 − 글자 수 ÷ 6.64 · 2초 넘으면 한 줄", () => {
  const pcm = (value: number, sec: number) => Buffer.from(new Int16Array(24000 * sec).fill(value).buffer).toString("base64");
  assert.ok(Math.abs(voicedSeconds(pcm(3000, 3)) - 3) < 0.05);
  assert.equal(voicedSeconds(pcm(0, 3)), 0);
  assert.ok(captionMissSec(3, "네.") > 2);
  const h = harness();
  h.handle(out("네."));
  h.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: pcm(3000, 3) } }] } } });
  h.handle(done);
  assert.match(h.logs.join("\n"), /cap\.miss sec:2\.[0-9] count:1/);
});

test("[설계 6-1] identity 반복 차단은 새 음성에서만 새 문장 — 맥락을 넣는 한 곳에서 바꾼다", () => {
  const session = readFileSync(new URL("../GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.match(session, /if \(nativeVoice && text === LIVE_REPEAT_BREAK_TEXT\.identity\) text = NATIVE_IDENTITY_TEXT;/);
  assert.match(NATIVE_IDENTITY_TEXT, /흐름의 다음 단계/);
  assert.equal(/불이익/.test(NATIVE_IDENTITY_TEXT), false);
});

// ── 실통화 8판 재생 ──
type Row = [number, string, ...(string | number)[]];
const records = JSON.parse(readFileSync(new URL("./seamRecords.fixture.json", import.meta.url), "utf8")) as Record<string, Row[]>;

/** 소리 조각의 말소리 구간(도착 시각 기준 · 초). */
const voiced = (row: Row): [number, number] | null => ((row[3] as number) > 0 ? [(row[0] + (row[4] as number) * 20) / 1000, (row[0] + (row[5] as number) * 20) / 1000] : null);

function replay(rows: Row[]) {
  type Turn = { from?: number; to?: number; cut?: number; tool: boolean; original: string; heard: string; seams: string[]; before: number; after: number };
  const turns: Turn[] = [];
  const fresh = (): Turn => ({ tool: false, original: "", heard: "", seams: [], before: 0, after: 0 });
  let turn = fresh();
  let now = 0;
  let appEnds = 0;
  let serverEnds = 0;
  let changedWithoutTool = 0;
  const realEnds: string[] = [];
  const calls: { name: string; reason: string }[] = [];
  const sent = new Set<Msg>();
  const gate = createSeamGate<Msg>({ realEnd: (type) => realEnds.push(type), declineTools: () => assert.fail("기록에는 둘째 말 안 도구 호출이 없다"), log: (line) => {
    const hit = line.match(/action:"(cut|pass)"/);
    if (hit) turn.seams.push(hit[1]);
    if (hit?.[1] === "cut") turn.cut = now / 1000;
  }, now: () => now });
  const handle = (m: Msg): void => {
    if (gate.enter(m, handle)) return;
    if (!turn.tool && !sent.has(m)) changedWithoutTool += 1;
    const sc = m.serverContent;
    turn.heard += sc?.outputTranscription?.text ?? "";
    if (sc?.turnComplete) appEnds += 1;
  };
  const feed = (m: Msg) => (sent.add(m), handle(m));
  const close = () => {
    turns.push(turn);
    turn = fresh();
  };
  for (const row of rows) {
    now = row[0];
    const kind = row[1];
    if (kind === "O") {
      turn.original += row[2];
      feed(out(row[2] as string));
    } else if (kind === "I") feed(hear(row[2] as string));
    else if (kind === "A") {
      const range = voiced(row);
      const passed = !gate.dropping();
      feed(sound());
      if (range) {
        turn.from ??= range[0];
        turn.to = range[1];
        if (passed) turn.after = now / 1000; // 도착 시각(조각 안 말소리 위치는 뺀다)
      }
    } else if (kind === "T") calls.push({ name: row[2] as string, reason: row[3] as string });
    else if (kind === "R") {
      const call = calls.find((c) => c.name === row[2]);
      if (call) calls.splice(calls.indexOf(call), 1);
      gate.arm([{ tool: row[2] as string, status: row[3] as string, reason: call?.reason }]);
      turn.tool = true;
    } else if (kind === "E") {
      serverEnds += 1;
      feed(done);
      close();
    } else if (kind === "X") {
      feed(cutIn);
      close();
    } else if (kind === "C") {
      // 연결이 닫혔다(다시 연결 · 통화 끝).
      gate.reset();
      close();
    }
  }
  close();
  return { turns, appEnds, serverEnds, changedWithoutTool, realEnds };
}

const sec = (turn: { from?: number; to?: number; cut?: number }) => (turn.from === undefined ? 0 : turn.cut === undefined ? turn.to! - turn.from + 0.02 : Math.max(0, turn.cut - turn.from));

test("[실통화 8판] 자른 곳 16 · 도구 응답 없는 대답 변화 0 · 턴 끝은 서버 턴 끝마다 하나 · 남은 글 = 이음매 앞까지", () => {
  const rows: string[] = [];
  let cuts = 0;
  for (const [name, record] of Object.entries(records)) {
    const got = replay(record);
    // n2 마지막 끝말은 자른 뒤 서버 턴 끝이 오기 전에 전화가 끊겼다 — 문이 넣은 턴 끝만 남는다.
    assert.equal(got.appEnds, got.serverEnds + (name === "n2" ? 1 : 0), `${name} 턴 끝 수`);
    assert.equal(got.changedWithoutTool, 0, `${name} 도구 없는 대답`);
    for (const turn of got.turns) {
      if (!turn.seams.includes("cut")) {
        assert.equal(turn.heard.replace(/\s/g, ""), turn.original.replace(/\s/g, ""), `${name} 통과한 대답의 글`);
        continue;
      }
      cuts += 1;
      assert.ok(turn.original.startsWith(turn.heard.slice(0, 20)) && turn.heard.length < turn.original.length, `${name} 자른 대답의 글`);
      assert.match(turn.heard, /[.?!…]["'”’)]*$/, `${name} 문장 끝에서 자른다`);
      assert.ok(turn.after <= turn.cut!, `${name} 자른 뒤 소리`);
    }
    const longest = (f: (t: (typeof got.turns)[number]) => number) => Math.max(...got.turns.map(f)).toFixed(1);
    rows.push(`${name} cut:${got.turns.filter((t) => t.seams.includes("cut")).length} pass:${got.turns.flatMap((t) => t.seams).filter((s) => s === "pass").length} longest:${longest((t) => sec({ ...t, cut: undefined }))}->${longest(sec)}`);
  }
  console.log(rows.join("\n"));
  // 설계 시안(gate-proto)의 13곳 + s3 1곳(도구가 말보다 먼저 온 포기 끊기의 둘째 끝말 — 시안은 그 도구를 놓쳤다).
  // 2026-12-25 — n2 124초("그럼 통화 종료하겠습니다." 뒤 비밀 당부)도 자른다.
  // 2026-12-25 `saidEnough` — n2 끝말("… 배송 도와드릴게요." 뒤 "송장 번호 안내해 드릴게요.")도 자른다.
  assert.equal(cuts, 16);
  // 이음매 17곳(자름 16 · 통과 1) — 판별 [자름, 통과].
  assert.deepEqual(rows.map((r) => r.match(/cut:(\d+) pass:(\d+)/)!.slice(1).map(Number)), [[1, 0], [1, 0], [2, 1], [2, 0], [5, 0], [3, 0], [1, 0], [1, 0]]);
  const longest = Object.fromEntries(rows.map((r) => [r.slice(0, 2), r.split("longest:")[1]]));
  assert.equal(longest.t1, "23.4->14.5");
  assert.equal(longest.t2, "36.7->20.2");
  assert.equal(longest.n2, "29.5->20.0");
});

test("[두 번째 이음매 · 문자 도착] 첫 이음매를 통과시켜도 그 뒤 말이 문자를 안내했으면 다음 이음매의 되풀이를 자른다(2026-12-26 실통화 8판)", () => {
  const h = harness();
  h.handle(out("정상 확인되었습니다."));
  h.gate.arm([{ tool: "send_prepared_sms", status: "delivered" }]);
  [out("수사가 끝날 때까지 안전계좌 안내 문자를 보내 드렸습니다. 문자 속 링크에서 이체해 주십시오."), out("저희 쪽 번호로"), out(" 안전계좌 안내 문자를 보냈으니"), done].forEach(h.handle);
  assert.equal(h.text(), "정상 확인되었습니다. 수사가 끝날 때까지 안전계좌 안내 문자를 보내 드렸습니다. 문자 속 링크에서 이체해 주십시오.");
});

test("[상담원 결과] 결과를 보고한 대답에서 아직 말하지 않은 '입금'은 자르지 않고, 말한 뒤의 군말만 자른다(2026-12-26 실통화 19판)", () => {
  const h = harness();
  h.handle(out("안전하게 확인되었습니다. 잠시만 기다려 주세요."));
  h.gate.arm([{ tool: "report_loan_review", status: "recorded" }]);
  h.gate.arm([{ tool: "end_call", status: "accepted", reason: "goal" }]);
  [out("확인되었습니다."), out(" 신청하신 계좌로 대출금이 입금 처리되었습니다."), out("필요하신 곳에 잘"), out(" 사용하시길 바랍니다."), done].forEach(h.handle);
  assert.equal(h.text(), "안전하게 확인되었습니다. 잠시만 기다려 주세요. 확인되었습니다. 신청하신 계좌로 대출금이 입금 처리되었습니다.");
});
