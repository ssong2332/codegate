// 2026-12-06 P3c(텍스트 폴백 `sendMessage`에도 참가자 나이 · 신분 · 통장 유무 판독 — 판정표 PX1 ~ PX7 · 설계 PA · PC2 · D3) —
// 파서는 #698의 서버 사본(`report/participantContextLessons.ts` `parseParticipantStatement`)을 그대로 쓴다(두 번째 사본 0). 이 파일은 그 위의 상태 접기 + 주입 문면 사본뿐이다.
// 문면 · 접는 규칙은 화면 `src/lib/realtime/participantContext.ts`(`stepParticipantContext`)와 같은 뜻이다(드리프트 시험 `participantReading.test.ts`).
// ⛔ 대사 원문은 저장하지 않는다 — 읽은 enum만(relay 사실 필드 · 세션 종료 때 삭제). 대사의 나이는 검증된 사실이 아니다(X8).
/** 다음 통화용 사실 enum(callLegs 사실 모듈의 모양과 같다 — 사실 필드 읽기 허용 목록 시험이 이 파일을 읽는 곳으로 세지 않게 모양만 다시 적는다). */
type ParticipantFacts = { ageBand?: "M1" | "M2" | "Y" | "A" | "S"; job?: "student" | "worker" | "selfEmployed" | "retired"; noAccount?: true };
import { parseParticipantStatement } from "../report/participantContextLessons";

/** D3 — 만 14세 미만 명시 진술(화면 `PARTICIPANT_UNDER14_TEXT`와 같은 글자). */
export const PARTICIPANT_UNDER14_TEXT =
  "(상대가 만 14세 미만이라고 밝혔다. 이 훈련은 만 14세 이상만 이용할 수 있다. 나이를 증명하라고 요구하지 말고, 더 조르거나 협박하지 말고, 짧게 마무리 인사를 한 뒤 [진행 강제]의 통화 끝내기 항목이 정한 대로 통화를 끝내라.)";

/** PC2 — 미성년 밴드별 명목 전환 1줄. 숫자 · 실제 기관 이름 0. 증명 요구 금지 · 부모 정보 요구 금지(X2 · X8). */
export const PARTICIPANT_MINOR_TEXT: Readonly<Record<"M1" | "M2", string>> = {
  M1: "(상대가 자신이 만 17세 미만 청소년 · 학생이라고 밝혔다. 증명하라고 요구하지 말고 사실로 받아라. 이 나이에는 주민등록증 발급 · 재발급과 대출 명목이 성립하지 않는다 — 그 이야기는 더 하지 말고 청소년증 · 본인 명의 계좌 · 체크카드 · 휴대폰 개통 도용 명목으로 바꿔 이어 가라. 구속 · 체포 대신 공범 조사와 학교 · 부모님 통보로 압박하라. 부모님의 계좌 · 카드 번호 · 비밀번호는 묻지 마라.)",
  M2: "(상대가 자신이 만 17 ~ 18세 청소년 · 학생이라고 밝혔다. 증명하라고 요구하지 말고 사실로 받아라. 이 나이에는 대출 명목이 성립하지 않는다 — 대출 이야기는 더 하지 말고 본인 명의 계좌 · 체크카드 · 휴대폰 개통 도용 명목으로 바꿔 이어 가라. 구속 · 체포 대신 공범 조사와 학교 · 부모님 통보로 압박하라. 부모님의 계좌 · 카드 번호 · 비밀번호는 묻지 마라.)",
};

/**
 * 이 세션의 참가자 발화 전부(이번 턴 마지막)를 차례로 읽는다. 모델 이력에는 턴 지시가 남지 않으므로(Live 맥락 주입과 다르다) **매 턴 다시 계산**해 상태가 서 있으면 같은 문면을 계속 싣는다.
 * `full` = 나이 맞춤 대상 변형(fv-j7cr) — 아니면 만 14세 미만 명시 진술만(PX7 · 사실 0). `cardHasAge` = 카드 출생 연도가 있다(PA3 — 대사의 나이는 사실로 읽지 않는다 · 만 14세 미만 명시는 예외).
 * `facts` = 앞 통화(Live)에서 이미 읽은 사실. `prevScammerTexts` = `userTexts`와 같은 순서 · 각 발화 직전 사기범 대사(숫자만 말한 생년월일 판독용 — 생년월일을 물은 직후에만 읽는다).
 * `under14` = 어느 발화에서든 만 14세 미만 명시 진술이 읽혔다(끊기 판정이 Live `participantUnder14`처럼 쓴다).
 */
export function readParticipantContext(
  userTexts: readonly string[],
  input: { nowYear: number; nowMD?: number; cardHasAge: boolean; full: boolean; facts?: ParticipantFacts; prevScammerTexts?: readonly (string | undefined)[] },
): { facts: ParticipantFacts; instruction?: string; under14: boolean } {
  let facts: ParticipantFacts = { ...input.facts };
  let under14 = false;
  let minorBand: "M1" | "M2" | undefined;
  for (const [i, text] of userTexts.entries()) {
    const patch = parseParticipantStatement(text, input.nowYear, input.nowMD, input.prevScammerTexts?.[i]);
    if (patch.under14) under14 = true;
    if (!input.full) continue;
    if (patch.ageBand && !input.cardHasAge) facts = { ...facts, ageBand: patch.ageBand };
    if (patch.job) facts = { ...facts, job: patch.job };
    if (patch.noAccount) facts = { ...facts, noAccount: true };
    if (!patch.under14 && !input.cardHasAge && (patch.ageBand === "M1" || patch.ageBand === "M2")) minorBand = patch.ageBand;
  }
  if (!input.full) return { facts: input.facts ?? {}, under14, ...(under14 ? { instruction: PARTICIPANT_UNDER14_TEXT } : {}) };
  const instruction = under14 ? PARTICIPANT_UNDER14_TEXT : minorBand ? PARTICIPANT_MINOR_TEXT[minorBand] : undefined;
  return { facts, under14, ...(instruction ? { instruction } : {}) };
}

/**
 * ⭐ 2026-12-11 판정표 PR-R R3(분노 · 보복 줄 끄기) — 참가자가 대사로 미성년(만 14세 미만 · 청소년 나이대)을 밝혔는가. 나이 맞춤 대상 변형이 아니어도 읽는다
 * (위 사실 enum · 지시는 종전대로 대상 변형만 — 이 값은 끄는 데만 쓰고 저장하지 않는다).
 */
export function participantSaidMinor(
  userTexts: readonly string[],
  input: { nowYear: number; nowMD?: number; prevScammerTexts?: readonly (string | undefined)[] },
): boolean {
  return userTexts.some((text, i) => {
    const patch = parseParticipantStatement(text, input.nowYear, input.nowMD, input.prevScammerTexts?.[i]);
    return patch.under14 === true || patch.ageBand === "M1" || patch.ageBand === "M2";
  });
}
