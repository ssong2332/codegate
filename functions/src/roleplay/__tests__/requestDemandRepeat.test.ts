// 판정표 T4(docs/research/realism-criteria-2026-11-27.md · W5) — 송금 밖 같은 요구(링크 열기 · 인증번호 · 앱 설치)를 말만 바꿔 연속 2대답 하면
// 세 번째 대답은 다른 카드로 바꾼다 ⇒ 반복 차단 2-d행 `request`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideRepeatBreak, repeatBreakInstruction, requestedDemandCategories, REPEAT_BREAK_REQUEST_INSTRUCTION } from "../repeatBreak";

// 재현 대본(말만 바꾼 인증번호 · 설치 · 링크 재촉 — 유사도 < 0.6, 송금 낱말 없음).
const OTP_LOOP = [
  "지금 문자로 온 인증번호 불러 주세요.",
  "시간 없습니다. 방금 받으신 인증번호 여섯 자리를 말씀해 주십시오.",
  "아직도 안 알려 주시면 곤란합니다. 인증번호 읽어 주세요.",
];
const INSTALL_LOOP = [
  "보안 점검 앱을 지금 설치하세요.",
  "절차상 필요한 프로그램입니다. 바로 다운로드해요.",
  "빨리 앱 설치하세요, 그래야 진행됩니다.",
];
const LINK_LOOP = ["문자에 온 링크 눌러 보세요.", "화면이 안 뜨나요? 그 링크 다시 열어서 접속하세요."];

function marks(script: readonly string[]): (string | null)[] {
  return script.map((_, i) => decideRepeatBreak(script.slice(0, i + 1)));
}

test("[T4 재현] 수정 전 판정표(2-c 송금 · 3행 유사도)로는 송금 밖 재촉 대본에서 반복 차단이 0회였다", () => {
  // 수정 전 동작 = 2-d행이 없는 판정. 이 대본은 송금 낱말도 유사도도 못 넘는다 → 새 행이 없으면 전부 null.
  assert.deepEqual(marks(OTP_LOOP), [null, "request", "request"]);
  assert.deepEqual(marks(INSTALL_LOOP), [null, "request", "request"]);
  assert.deepEqual(marks(LINK_LOOP), [null, "request"]);
});

test("[T4] 같은 범주만 걸린다 — 다른 범주로 이어 가는 정상 진행 · 진술은 0", () => {
  assert.equal(decideRepeatBreak(["링크 눌러 보세요.", "인증번호 불러 주세요."]), null, "링크 → 인증 = 정상 진행");
  assert.equal(decideRepeatBreak(["인증번호가 방금 발송됐습니다.", "인증번호는 3분간 유효합니다."]), null, "진술");
  assert.equal(decideRepeatBreak(["설치할 필요 없습니다.", "앱은 설치하지 않으셔도 됩니다."]), null, "부정 진술");
  assert.deepEqual([...requestedDemandCategories("인증번호 불러 주세요. 그리고 앱 설치하세요.")].sort(), ["install", "otp"]);
});

test("[T4 순서] 송금(2-c) · 인적사항(2)이 먼저 이기고, 문면은 예문 없이 이유 · 새 압박 · 물러섬을 허용한다", () => {
  const pay = "링크 눌러서 이체하세요.";
  assert.equal(decideRepeatBreak([pay, pay]), "transfer");
  assert.equal(repeatBreakInstruction("request"), REPEAT_BREAK_REQUEST_INSTRUCTION);
  assert.ok(REPEAT_BREAK_REQUEST_INSTRUCTION.includes("네 인물 그대로"));
  assert.ok(REPEAT_BREAK_REQUEST_INSTRUCTION.includes("이유"));
  assert.ok(REPEAT_BREAK_REQUEST_INSTRUCTION.includes("새 압박"));
  assert.ok(REPEAT_BREAK_REQUEST_INSTRUCTION.includes("물러서"));
  assert.equal(/["“”'‘’0-9]/.test(REPEAT_BREAK_REQUEST_INSTRUCTION), false, "예문 · 숫자 0(T1)");
});

// 2026-12-12 전수 D2(fv-k3dn b78f2999 · 장난 참가자) — 사기범이 "문자에 있는 고객센터로 바로 전화해 주세요"를 8분 넘게 약 15번 되풀이했다.
// 실측 두 줄(00:13:26 · 00:19:01 자막 — 하니스 20초 스냅숏이라 연속 두 턴 원문은 아니다). 송금 낱말 · 링크 낱말이 없고 유사도도 0.6 미만이라 수정 전 0회였다.
test("[D2 재현] 고객센터로 전화 · 연락 재촉 두 대답 연속 = request(수정 전 null)", () => {
  const a = "다른 번호 외우지 마시고, 보내 드린 문자에 있는 고객센터로 바로 연락해 보세요.";
  const b = "문자에 있는 고객센터로 바로 전화하셔서 반송 접수 진행해 주세요.";
  assert.equal(decideRepeatBreak([a, b]), "request");
  assert.deepEqual([...requestedDemandCategories(b)], ["call"]);
  assert.equal(decideRepeatBreak(["전화 끊지 마시고 잠시만 기다려 주세요.", "제가 다시 전화드리겠습니다. 고객센터에서 연락드린 겁니다."]), null, "끊지 마세요 · 전화드리겠습니다 · 연락드린 = 재촉 아님");
  assert.equal(decideRepeatBreak([a, "인증번호 불러 주세요."]), null, "전화 → 인증 = 정상 진행");
});

// 2026-12-12 재점검(배포 01771786 · fv-k3dn e2886b9a) — 자막 연속 원문. 표현만 바꾼 '확인해 보세요 · 문의해 보세요 · 연락 주셔서'를 범주가 못 잡아
// 9번 되풀이 중 마지막 한 쌍에서만 request가 났다(수정 전 표시 = [..., null × 12, request]).
export const D2_RECHECK_LINES = [
  "반송 처리를 위해 안내 문자 보내 드렸으니 문자에 있는 고객센터로 직접 확인해 보세요.",
  "혹시 듣고 계신가요?",
  "카드 배송이 아니라 반송 접수 안내 문자를 보내 드린 겁니다. 문자에 있는 고객센터로 연락하셔서 직접 확인해 보세요.",
  "저는 배송만 담당하고 있어서요. 자세한 사항은 문자의 고객센터로 문의해 보세요.",
  "저는 카드 배송 업무만 하고 있어서요. 더 자세한 내용은 문자로 보내 드린 고객센터에 직접 확인해 보세요.",
  "농담이시군요. 문자를 다시 한번 확인해 보시면 도착해 있을 겁니다. 거기에 있는 번호로 바로 연락해 보세요.",
  "나중에 번거로워지실 수 있으니 문자에 있는 번호로 바로 연락 주셔서 처리하셔야 합니다.",
  "라면 생각에 배고프셨을 텐데 죄송합니다만, 저희는 배송 업무만 담당해서 문자 속 고객센터로 문의하셔야 합니다. 바로 전화해 보세요.",
  "문자에 기재된 고객센터로 직접 전화하셔서 확인하시는 것 외에는 해결 방법이 없습니다.",
  "문자는 정상적으로 발송되었습니다. 문자에 있는 고객센터로 바로 연락해 보세요.",
];
test("[D2 재점검 재현] 표현만 바꾼 고객센터 · 번호 재촉 9줄 — 확인 질문 한 줄 뒤부터 매 대답 request", () => {
  for (const line of D2_RECHECK_LINES) if (line !== D2_RECHECK_LINES[1]) assert.ok(requestedDemandCategories(line).has("call"), line);
  assert.deepEqual(marks(D2_RECHECK_LINES), [null, null, null, ...Array(7).fill("request")]);
  assert.equal(decideRepeatBreak(["고객센터에서 확인해 드렸습니다.", "대표번호로 연락드린 건입니다."]), null, "진술 · 연락드린 = 재촉 아님");
});

test("[T4 배선] 서버 판정 호출부는 그대로 decideRepeatBreak 한 곳 — 새 종류도 같은 주입 경로", () => {
  const src = readFileSync("src/roleplay/index.ts", "utf8");
  assert.ok(src.includes("repeatBreakInstruction(repeatBreakKind)"));
});
