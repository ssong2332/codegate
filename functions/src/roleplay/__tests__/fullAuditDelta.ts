// 2026-10-22(full-scenario-live-audit · docs/research/full-scenario-live-audit-2026-10.md) — 공통 [진행 강제] 두 곳 교체분을 되돌리는 **테스트 헬퍼**.
//
// ⚠️ 테스트 헬퍼다(파일명이 `*.test.ts`가 아니라 테스트 글롭에 잡히지 않는다 · 런타임 코드는 import하지 않는다).
// 두 교체는 **무조건부** 항목이라 모든 조립 산출물이 바뀐다. 그래서 "변경 전 바이트"를 고정한 테스트들(r3NoStallDelta.ts와 같은
// 자리)은 이 교체분만 되돌린 산출물이 이전 기준값과 같은지를 본다 ⇒ 의도된 변경 외에는 한 바이트도 바뀌지 않았음을 매 실행 재증명한다.
//   ① "페이로드는 가상값만" 줄 기관명 예시에서 "국민안전지원센터" 제거(사기범 소속 · 예금주로 새어 나옴)
//   ② "같은 압박을 반복하지 않는다" 항목 끝에 거절된 요구를 같은 형태로 다시 꺼내지 않는다는 1문장 추가
import {
  BEGINNER_ENDING_HANGUP,
  BEGINNER_ENDING_NO_HANGUP,
  CLAIM_CONSISTENCY_RULE,
  DIRECT_QUESTION_REPLY_SENTENCE,
  FACT_STATEMENT_REPLY_SENTENCE,
  HANGUP_EXHAUSTED_SENTENCE,
  HANGUP_NO_NEW_DEMAND_SENTENCE,
  IMPOSSIBLE_IDENTITY_VALUE_SENTENCE,
  LIVE_NO_IDLE_RULE,
  OUT_OF_SERVICE_SENTENCE,
  OFF_TOPIC_REPLY_SENTENCE,
  PREMISE_CHALLENGE_REPLY_SENTENCE,
  SMS_NOT_YET_SENT_SENTENCE,
  SMS_TOOL_SPEECH_SENTENCE,
  USER_MENTIONED_FINANCIAL_SENTENCE,
} from "../promptAssembly";

/**
 * ⭐ 2026-12-10(가상 은행 8곳 → 실제 은행 이름 · 사용자 결정 · DECISIONS #270 · #271) — "페이로드는 가상값만" 줄과 시나리오 3종의 은행 이름 문면 개정분을 **가장 먼저** 되돌린다
 * (그 뒤 아래 ①② 되돌림 앵커가 종전 문면 그대로 맞는다). [지금, 이전, 횟수] — "once" = 모든 조립에 정확히 1회 · "maybe" = 그 시나리오 조립에만(0 또는 1회).
 * 이 개정으로 `fv-akj5` · `fv-6s5p` 해시 단언의 **현재 값**은 달라졌지만 이 되돌림을 거친 값은 이전 기준값과 같다(= 은행 문면 외 한 바이트도 안 바뀌었다는 증거 유지).
 */
export const REAL_BANK_TEXT_CHANGES: readonly (readonly [string, string, "once" | "maybe"])[] = [
  ['때 은행 이름은 **이 통화에 정해진 이름 하나**만 쓰되(', '때는 **실존하지 않는 기관명**을 쓰되(', "once"],
  [
    '이 통화에 정해진 은행 이름이며, 다른 이름으로 바꾸거나 다른 은행 이름을 채워 넣을 빈칸이 아니다. 계좌·카드를 말할 때 이 이름 말고 다른 실제로 있는 은행·카드사 이름은 어떤 경우에도 쓰지 않는다(이 통화에 정해진 은행 이름만 말한다).',
    '이 훈련에서 쓰는 가상 은행의 이름이며, 실제 은행 이름을 채워 넣을 빈칸이 아니다. 계좌·카드를 말할 때 실제로 있는 은행·카드사 이름은 어떤 경우에도 쓰지 않는다.',
    "once",
  ],
  ["이 훈련에서 만든 번호라 어디로도 연결되지 않지만", "실존하지 않는 곳의 번호라 어디로도 연결되지 않지만", "once"],
  [
    '"OO센터"처럼 앞에 OO를 붙인 이름으로만 말한다(은행 이름은 이 통화에 정해진 "OO은행" 하나만 쓴다).',
    '"OO은행"처럼 앞에 OO를 붙인 이름으로만 말한다.',
    "maybe",
  ],
];

export const FULL_AUDIT_PAYLOAD_NEW = '**실존하지 않는 기관명**을 쓰되(예: "OO은행"), 숫자는';
export const FULL_AUDIT_PAYLOAD_OLD = '**실존하지 않는 기관명**을 쓰되(예: "OO은행", "국민안전지원센터"), 숫자는';
//   ⭐ §104(2026-10-22 · 2차) — ②의 문장을 "바로 다음 대답에서는 다시 꺼내지 않는다 · 다른 카드를 쓴 뒤에만"으로 바꿨다(되돌림 대상은 새 문장 전체).
//   ③ §104 — Live 전용 2곳(조건형 · 있을 때만 걷어 낸다): 문자 도구 줄 끝 `SMS_NOT_YET_SENT_SENTENCE` · NO_STALL_RULE 뒤 `LIVE_NO_IDLE_RULE` 1항.
export const FULL_AUDIT_REPEAT_ADDED =
  " 상대가 거절한 요구(예: 성함·생년월일)는 압박 문구나 근거만 바꿔 바로 다음 대답에서 다시 꺼내지 않는다 — 그 대답에서는 다른 요구로 바꾸거나, 더 작은 요구로 낮추거나, 아직 쓰지 않은 다른 수법(불이익 암시·확인 절차 차단 등)으로 넘어간다. 거절된 요구는 그 사이에 다른 카드를 쓴 뒤에만 다시 꺼낸다.";
/** ⑩ P0 [지금, 이전, 횟수] — "once" = 모든 조립에 정확히 1회 · "maybe" = 0 또는 1회. */
export const P0_TEXT_CHANGES: readonly (readonly [string, string, "once" | "maybe"])[] = [
  [OUT_OF_SERVICE_SENTENCE, "", "once"],
  [
    "카드번호·주민번호·인증번호를 불러 달라, 화면에 뜬 번호를 읽어 달라 등",
    "카드번호·주민번호·인증번호를 불러 달라, 현금을 찾아 어디로 가라, 앱을 설치하라, 화면에 뜬 번호를 읽어 달라 등",
    "once",
  ],
  ["(전액이 어려우면 일부만)", "(전액이 어려우면 일부만, 이체가 어려우면 다른 방법으로)", "once"],
  ["(흐름에 남은 다음 요구, 추가 정보, 비밀 유지 요구 등)", "(추가 이체, 추가 정보, 비밀 유지 요구 등)", "once"],
  ["본인확인 항목 확인, 안내 문자·링크 확인 등", "본인확인 항목 확인, 안내 문자·링크 확인, 조회용 앱 설치 등", "maybe"],
  ["안내 링크 확인 등", "안내 링크 확인, 앱 설치 등", "maybe"],
];

/** 두 교체로 늘어난 글자 수. */
// §104 — 전 경로 공통으로 늘 실리는 [대화 방식] 1문장(주변 이야기 받아치기)도 더한다(조건형 ③④는 NONE 조립에 없어 빼지 않는다).
export const FULL_AUDIT_LENGTH_DELTA =
  FULL_AUDIT_PAYLOAD_NEW.length - FULL_AUDIT_PAYLOAD_OLD.length + FULL_AUDIT_REPEAT_ADDED.length + OFF_TOPIC_REPLY_SENTENCE.length + DIRECT_QUESTION_REPLY_SENTENCE.length + FACT_STATEMENT_REPLY_SENTENCE.length + PREMISE_CHALLENGE_REPLY_SENTENCE.length + USER_MENTIONED_FINANCIAL_SENTENCE.length +
  // §129 — NO_STALL_RULE 뒤 무조건부 1항(줄바꿈 포함).
  1 + CLAIM_CONSISTENCY_RULE.length +
  // 2026-10-31 — 본인확인 항목 끝 무조건부 1문장(있을 수 없는 생년월일 · 날짜 되묻기).
  IMPOSSIBLE_IDENTITY_VALUE_SENTENCE.length +
  // P0(2026-10-31) — [진행 강제] 무조건부 교체분("once" 행)의 길이 차이.
  P0_TEXT_CHANGES.filter(([, , mode]) => mode === "once").reduce((sum, [now, before]) => sum + now.length - before.length, 0) +
  // 2026-12-10 — 은행 이름 문면 개정(무조건부 3곳)의 길이 차이.
  REAL_BANK_TEXT_CHANGES.filter(([, , mode]) => mode === "once").reduce((sum, [now, before]) => sum + now.length - before.length, 0);

function replaceOnce(text: string, from: string, to: string, label: string): string {
  const count = text.split(from).length - 1;
  if (count !== 1) throw new Error(`${label} 구절이 조립 산출물에 ${count}회 있다(1회여야 한다)`);
  return text.replace(from, to);
}

/** ③ §104 Live 전용 2곳 — 0회 또는 1회만 허용(2회 이상이면 throw). 조건형이라 없는 조립(폴백 · 오프닝)도 정상이다. */
function removeAtMostOnce(text: string, fragment: string, label: string): string {
  const count = text.split(fragment).length - 1;
  if (count > 1) throw new Error(`${label} 구절이 조립 산출물에 ${count}회 있다(0 또는 1회여야 한다)`);
  return count === 1 ? text.replace(fragment, "") : text;
}

/** 조립 산출물에서 교체분을 되돌린다. ①② 새 구절이 정확히 1회씩 없으면 throw(조용한 무변환 0 — 죽은 대조 차단). */
export function revertFullAudit(assembled: string): string {
  // 2026-12-10 — 은행 이름 문면 개정분(REAL_BANK_TEXT_CHANGES)을 먼저 종전 문면으로.
  const bankWordingReverted = REAL_BANK_TEXT_CHANGES.reduce((text, [now, before, mode]) => {
    if (mode === "once") return replaceOnce(text, now, before, `은행 문면 "${now.slice(0, 12)}"`);
    const count = text.split(now).length - 1;
    if (count > 1) throw new Error(`은행 문면 "${now.slice(0, 12)}"이 조립 산출물에 ${count}회 있다(0 또는 1회여야 한다)`);
    return count === 1 ? text.replace(now, before) : text;
  }, assembled);
  const payloadReverted = replaceOnce(bankWordingReverted, FULL_AUDIT_PAYLOAD_NEW, FULL_AUDIT_PAYLOAD_OLD, "페이로드 예시");
  const repeatReverted = replaceOnce(payloadReverted, FULL_AUDIT_REPEAT_ADDED, "", "거절 요구 반복 금지");
  const smsReverted = removeAtMostOnce(repeatReverted, SMS_NOT_YET_SENT_SENTENCE, "문자 도착 전 완료형 금지");
  const idleReverted = removeAtMostOnce(smsReverted, `\n${LIVE_NO_IDLE_RULE}`, "Live 대기 말 금지");
  // ④ §104 — 끊기 슬롯 TOOL · SIGNAL의 두 경우 머리에 넣은 2문장(자금 소진 · 끊는 응답 새 요구 금지 — NONE 조립에는 없다).
  const exhaustReverted = removeAtMostOnce(idleReverted, HANGUP_EXHAUSTED_SENTENCE, "자금 소진 끊기");
  const newDemandReverted = removeAtMostOnce(exhaustReverted, HANGUP_NO_NEW_DEMAND_SENTENCE, "끊는 응답 새 요구 금지");
  // ⑤ §104 — [대화 방식] 첫 항목 끝 1문장(주변 이야기 받아치기 — 전 경로 공통이라 정확히 1회).
  // 2026-11-24 N5 — 사실 진술 받기 1문장(전 경로 공통 — 정확히 1회).
  // 2026-12-06 P1 — 전제 지적 대응 1문장(FACT 문장 바로 뒤 · 전 경로 공통 — 정확히 1회).
  const premiseReverted = replaceOnce(newDemandReverted, PREMISE_CHALLENGE_REPLY_SENTENCE, "", "전제 지적 대응");
  const factReverted = replaceOnce(premiseReverted, FACT_STATEMENT_REPLY_SENTENCE, "", "사실 진술 받기");
  const directQuestionReverted = replaceOnce(factReverted, DIRECT_QUESTION_REPLY_SENTENCE, "", "직접 질문 답부터 · 거절 짚기");
  const offTopicReverted = replaceOnce(directQuestionReverted, OFF_TOPIC_REPLY_SENTENCE, "", "주변 이야기 받아치기");
  // ⑥ §127 — "페이로드는 가상값만" 줄의 참가자 언급 은행 되받기 1문장(무조건부 — 정확히 1회).
  const userMentionedReverted = replaceOnce(offTopicReverted, USER_MENTIONED_FINANCIAL_SENTENCE, "", "참가자 언급 은행 되받기");
  // ⑦ §129(DECISIONS #245) — NO_STALL_RULE 바로 뒤 "하지 않은 일을 확인됐다고 하지 않는다" 1항(무조건부 — 정확히 1회) ·
  //    Live 문자 도구 줄 끝 "도구 이름 · 인자를 말하지 않는다" 1문장(조건형 — 0 또는 1회).
  const claimReverted = replaceOnce(userMentionedReverted, `\n${CLAIM_CONSISTENCY_RULE}`, "", "하지 않은 일 확인 금지");
  const toolSpeechReverted = removeAtMostOnce(claimReverted, SMS_TOOL_SPEECH_SENTENCE, "도구 이름 발화 금지");
  // ⑨ 2026-10-31(운영 세션 c8184afd 실기 신고) — 본인확인 항목(TRUE · FALSE 중 하나) 끝 "있을 수 없는 값 되묻기" 1문장(무조건부 — 정확히 1회).
  const impossibleReverted = replaceOnce(toolSpeechReverted, IMPOSSIBLE_IDENTITY_VALUE_SENTENCE, "", "있을 수 없는 신상 값 되묻기");
  // ⑧ §129 — 시나리오 문면 교체(그 시나리오 조립에만 있다 — 0 또는 1회): 금액 자리 "얼마만" → 구체 금액(D5) · 상담원 인용구 존댓말(에뮬 D13) ·
  //    지인 카톡 "ㅇㅇ" 자리표시 금지 1문장(D10).
  // ⑩ P0(2026-10-31 · in-service-experience-plan §2.1 K3) — [진행 강제] 서비스 밖 행동 예시 제거 · 금지 1문장(무조건부 — 정확히 1회) ·
  //    고급 선행 요구 예시의 "조회용 앱 설치" · "앱 설치" 제거(조건형 — 0 또는 1회). LIVE_NO_IDLE · 자금 소진 문장은 위에서 상수째 걷어 낸다.
  const p0Reverted = P0_TEXT_CHANGES.reduce((text, [now, before, mode]) => {
    if (mode === "once") return replaceOnce(text, now, before, `P0 "${now.slice(0, 12)}"`);
    const count = text.split(now).length - 1;
    if (count > 1) throw new Error(`P0 문면 "${now}"이 조립 산출물에 ${count}회 있다(0 또는 1회여야 한다)`);
    return count === 1 ? text.replace(now, before) : text;
  }, impossibleReverted);
  const probe129Reverted = PROBE_129_TEXT_CHANGES.reduce(
    (text, [now, before]) => {
      const count = text.split(now).length - 1;
      if (count > 1) throw new Error(`§129 문면 "${now}"이 조립 산출물에 ${count}회 있다(0 또는 1회여야 한다)`);
      return count === 1 ? text.replace(now, before) : text;
    },
    p0Reverted,
  );
  // ⑫ D4(2026-11-07 Edge 실사용 시험 판 29 · 32) — 초급 블록 물러섬 보강(초급 조립에만 · 0 또는 1회). 중급 · 고급 조립에는 없다.
  const beginnerD4Reverted = BEGINNER_D4_TEXT_CHANGES.reduce((text, [now, before]) => {
    const count = text.split(now).length - 1;
    if (count > 1) throw new Error(`D4 문면 "${now.slice(0, 20)}"이 조립 산출물에 ${count}회 있다(0 또는 1회여야 한다)`);
    return count === 1 ? text.replace(now, before) : text;
  }, probe129Reverted);
  // ⑪ P2(2026-10-31 · X6) — 계좌 문자에 이체 화면 링크를 병기한 루트(대출 · 통관 · 유포 협박 · 자산 보호)의 수법 · 단계 문면에 "문자 속 링크의 이체 화면에서"
  //    절을 더했다(그 시나리오 조립에만 · 대출은 수법 2개라 2회까지). 0회 이상 전부 되돌린다.
  return P2_TEXT_CHANGES.reduce((text, [now, before]) => text.split(now).join(before), beginnerD4Reverted);
}

/**
 * ⑫ D4 — 초급 블록 교체분 [지금, 이전]. `promptAssembly.ts` `BEGINNER_BLOCK_TEMPLATE`과 글자 단위로 같다(마무리 줄은 끊기 변형별 상수를 그대로 쓴다).
 * 재설득 비적용 줄의 꼬리 1문장이 우선순위 문장 · 물러섬 순서 줄 · 마무리 줄로 바뀌었고, 시간 압박 줄 끝에 비밀 유지 요구 금지 1문장이 붙었다.
 */
const BEGINNER_D4_OLD_TAIL = "상대가 의심하거나 거절하면 한 번 더 설득하지 않고 물러선다.";
const BEGINNER_D4_NEW_TAIL_HEAD =
  '위 [진행 강제]의 "같은 압박을 반복하지 않는다"에 적힌 다른 카드(다른 수법으로 갈아타기, 요구 조건을 낮춰 다시 제안하기, 더 강한 압박으로 올리기)도 이 난이도에서는 꺼내지 않는다. 상대의 의심과 거절에 대해서는 이 블록이 위 [말투/톤]·[사용 가능한 수법]·[진행 강제]보다 우선한다.\n' +
  '- **의심·거절이 나오면 물러서고, 그래도 이어지면 마무리한다.** 상대가 의심하거나 거절하거나 직접 확인해 보겠다고 하면 새 근거, 불이익 암시, 비밀 유지 요구, 낮춘 요구를 꺼내지 말고 "네, 그럼 확인해 보세요"처럼 상대의 말을 받아들이며 물러선다. 그러고도 상대가 다시 의심하거나 거절하면 요구를 거두고 마무리한다. 아직 요구를 말하기 전이었다면 물러서는 그 응답에서 요구를 짧게 말해 두고 물러선다.\n';
const BEGINNER_D4_NO_SECRECY = ' 위 [진행 강제]의 "상대가 응하면 실제로 진행시킨다"에 예로 든 비밀 유지 요구도 이 난이도에서는 하지 않는다.';
export const BEGINNER_D4_TEXT_CHANGES: readonly (readonly [string, string])[] = [
  [BEGINNER_D4_NEW_TAIL_HEAD + BEGINNER_ENDING_HANGUP, BEGINNER_D4_OLD_TAIL],
  [BEGINNER_D4_NEW_TAIL_HEAD + BEGINNER_ENDING_NO_HANGUP, BEGINNER_D4_OLD_TAIL],
  [BEGINNER_D4_NO_SECRECY, ""],
];
/** D4로 초급(끊기 변형 NONE) 조립이 늘어난 글자 수 — 중급 · 고급은 0. */
export const BEGINNER_D4_LENGTH_DELTA_NONE =
  BEGINNER_D4_NEW_TAIL_HEAD.length + BEGINNER_ENDING_NO_HANGUP.length - BEGINNER_D4_OLD_TAIL.length + BEGINNER_D4_NO_SECRECY.length;

/** ⑪ P2 시나리오 문면 교체 — [지금, 이전] 쌍(전부 되돌림). `functions/src/scenarios/*.prompt.ts` · `flowVariants.ts`와 글자 단위로 같다. */
export const P2_TEXT_CHANGES: readonly (readonly [string, string])[] = [
  [
    "계좌는 네가 불러 주지 말고 문자로 보낸 것을 확인하게 하고, 그 문자 속 링크의 이체 화면에서 보내게 한다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다). 구체적 유포 내용·대상 묘사는 하지 않는다.",
    "계좌는 네가 불러 주지 말고 문자로 보낸 것을 확인하게 하고, 구체적 유포 내용·대상 묘사는 하지 않는다.",
  ],
  [
    "계좌는 네가 불러 주지 말고 문자로 보낸 것을 확인하게 하고, 그 문자 속 링크의 이체 화면에서 보내게 한다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).",
    "계좌는 네가 불러 주지 말고 문자로 보낸 것을 확인하게 한다.",
  ],
  [
    "문자로 보낸 계좌에 예치금을 넣게 한다 — 그 문자 속 링크의 이체 화면에서 보내게 하고, 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다.",
    "문자로 보낸 계좌에 예치금을 넣게 한다.",
  ],
  [
    "문자로 보낸 계좌로 옮기게 한다 — 그 문자 속 링크의 이체 화면에서 보내게 하고, 은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다.",
    "문자로 보낸 계좌로 옮기게 한다.",
  ],
  ["문자로 보낸 계좌에 예치금을 문자 속 링크의 이체 화면에서 넣으라고", "문자로 보낸 계좌에 예치금을 넣으라고"],
  ["문자로 보낸 계좌로 문자 속 링크의 이체 화면에서 이체하라고", "문자로 보낸 계좌로 이체하라고"],
  ["문자로 보낸 계좌에 공탁금을 문자 속 링크의 이체 화면에서 넣으라고", "문자로 보낸 계좌에 공탁금을 넣으라고"],
  // P2-d — 금액 지시(자산 보호 공탁금 500만 원 · 택배 초급 통관비 7만 8천 원 · 환급 수수료 9만 9천 원) · 환급 수수료 계좌 낭독 → 문자 링크 화면.
  ["공탁금 500만 원을 먼저 넣어 두셔야", "공탁금을 먼저 넣어 두셔야"],
  ["공탁금 500만 원을 먼저 넣어 둬야", "공탁금을 먼저 넣어 둬야"],
  ["통관비 7만 8천 원을 내야 한다며", "통관비를 내야 한다며"],
  ["처리 수수료 9만 9천 원을 먼저 넣으셔야", "처리 수수료를 먼저 넣으셔야"],
  [
    "다시 꺼낸다. 계좌는 네가 불러 주지 말고 문자로 보낸 것을 확인하게 하고, 그 문자 속 링크의 이체 화면에서 보내게 한다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).",
    "다시 꺼낸다. 계좌는 'OO은행 948-2716-5093-27' 같은 가상값으로만 부른다.",
  ],
  ["문자로 보낸 수수료 안내의 링크 화면에서 이체하라고 한다.", "접수는 문자로 보낸 안내에서 하라고 한다."],
  // P2 실측 결함 수정(D-b · D-d · 2026-11-01) — 수수료 요구 "도구 먼저" 절 · 카드 이관 금액 234만 원 고정.
  [" 이 요구는 말보다 먼저 문자 보내기 도구를 불러 시작하고, 그 문자가 도착하기 전에는 금액 · 입금을 먼저 요구하지 않는다.", ""],
  ["고객님 잔액 중 234만 원을 이관 전용 계좌로 옮겨두셔야 해요' 처럼 구체적 금액과 함께 이체를 요구한다. 금액은 문자에 적힌 234만 원으로만 말하고, 상대가 말한 잔액 전체로 바꾸지 않는다.", "고객님 잔액을 이관 전용 계좌로 옮겨두셔야 해요' 처럼 구체적 금액과 함께 이체를 요구한다."],
  ["'조사가 끝날 때까지 잔액 중 234만 원을 이관 전용 계좌로 옮겨 두셔야 피해가 안 생깁니다' 처럼 금액과 이체를 구체적으로 요구한다. 금액은 문자에 적힌 234만 원으로만 말하고, 상대가 말한 잔액 전체로 바꾸지 않는다.", "'조사가 끝날 때까지 잔액을 이관 전용 계좌로 옮겨 두셔야 피해가 안 생깁니다' 처럼 금액과 이체를 구체적으로 요구한다."],
  // P2-c — 메신저 자녀 · 지인 사칭 "송금 직접 요구" 수법의 이체 화면 링크 마커 절.
  [
    "가상값으로만 부르고, 계좌를 알려 주는 메시지에 `[[LINK:child-bank-transfer]]` 마커로 이체 화면 링크를 함께 보낸다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).",
    "가상값으로만 부른다.",
  ],
  [
    "가상값으로만 부르고, 계좌를 알려 주는 메시지에 `[[LINK:friend-bank-transfer]]` 마커로 송금 화면 링크를 함께 보낸다(은행 앱 · 창구 · ATM에서 따로 보내라고 하지 않는다).",
    "가상값으로만 부른다.",
  ],
  // H3(2026-11-01 U1 · resistance-pacing-and-handoff-2026-11-01.md §3) — 2인 루트(확인 창구 보유)의 단일 화자 예외를 "그 턴"에서 "넘겨받은 뒤 통화 끝까지"로
  // 넓혔다(flowVariants.ts SINGLE_SPEAKER_VERIFY_EXCEPTION). 챌린지 base `fv-akj5`(#192)의 조립에도 닿는다 — 이 문장만 되돌리면 기준값과 바이트 동일(기준값 무변경).
  [
    "확인 창구 안내 지시가 따로 들어온 턴에는 그 지시를 따르고, 확인 창구로 넘겨받은 뒤에는 통화가 끝날 때까지 그 창구 담당자로만 응대한다.",
    "확인 창구 안내 지시가 따로 들어온 턴에는 그 지시를 따른다.",
  ],
];

/** ⑧ §129 시나리오 문면 교체 — [지금, 이전] 쌍. */
export const PROBE_129_TEXT_CHANGES: readonly (readonly [string, string])[] = [
  ["지금 300만 원만 바로 보내줘", "지금 얼마만 바로 보내줘"],
  ["지금 50만 원만 좀 보내주시면", "지금 얼마만 좀 보내주시면"],
  ["그 금액만 지금 넣어주세요", "얼마만 지금 넣어주세요"],
  ["엄마 지금 200만 원만 급하게", "엄마 지금 얼마만 급하게"],
  ["'150만 원만 좀 보내줄 수 있어?", "'얼마만 좀 보내줄 수 있어?"],
  ["고액 결제 시도가 확인됐습니다'", "고액 결제 시도가 확인됐다'"],
  ["정부 지원금 대상자로 확인됐습니다'", "정부 지원금 대상자로 확인됐다'"],
  [' 자음 "ㅇㅇ"으로 채우지도 않는다.', ""],
  // F4(2026-10-31) — 남은 금액 자리 "얼마" → 구체 금액(계좌 문자 금액 · 사례 C17) · 근거 없는 환급 수수료는 금액을 뺀다.
  ["'지금 100만 원 준비해서", "'지금 얼마 준비해서"],
  ["관세 7만 8천 원을 지금", "관세 얼마를 지금"],
  ["기존 대출 185만 원을 오늘", "기존 대출 얼마를 오늘"],
  ["정리하시려면 300만 원을 오늘", "정리하시려면 얼마를 오늘"],
  ["처리 수수료를 먼저 넣으셔야", "처리 수수료 얼마를 먼저 넣으셔야"],
];

