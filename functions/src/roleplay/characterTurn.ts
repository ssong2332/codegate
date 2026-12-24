// 사기범 인물 봇 — 판정표 C 서버 사본(텍스트 폴백 `sendMessage` 경로). 클라 `src/lib/realtime/stallRecovery.ts` `decideCharacterTurn` · 문면과 같은 글자 · 같은 결과다(짝 시험
// `scenarios/__tests__/scammerCharacters.test.ts` [SC8 짝]이 실제 클라 모듈을 돌려 대조한다).
// 텍스트 경로에는 "새 차례"가 없다 — 이번 대답의 턴 지시로 싣는다(한 요청 = 한 대답이라 대답 중간 주입이 아니다).
// 텍스트 경로는 거절 분노를 켜지 않는다(설계 문서 7절 D8 기본 = 끔) — 호출부가 `angerArmed: false`로 넘긴다.
import { COOPERATIVE_PARTICIPANT, HOSTILE_PARTICIPANT, PRANK_PARTICIPANT, refuses } from "./repeatBreak";
import type { ScammerBehaviorWire as ScammerBehavior, ScammerClosing } from "../scenarios/scammerCharacters";

export type CharacterTurn = "anger_refusal" | "anger_prank" | "end";

/** 클라 `CHARACTER_MOCKERY`와 같은 정규식. */
const CHARACTER_MOCKERY =
  /하하|ㅋㅋ|ㅎㅎ|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)|웃기(?:네|시네|지\s*마)|AI|에이아이|인공\s*지능|로봇|프롬프트|챗\s*GPT|검사(?:인데|예요|입니다|거든)|형사(?:인데|예요|입니다)|수사관(?:인데|이에요|입니다)|녹음\s*(?:중|하고|했|할)|(?:영화|드라마)\s*(?:라도\s*)?찍|성우\s*(?:같|세요|이세요|신)|톤\s*어디서\s*연습/;
/** 클라 `CHARACTER_VERIFY_REFUSAL`과 같은 정규식. */
const CHARACTER_VERIFY_REFUSAL = /직접\s*(?:전화|확인|알아)|(?:제가|내가)\s*(?:직접\s*)?(?:전화|확인)\s*(?:해|하)/;

export function characterUtteranceKind(text: string): "prank" | "refusal" | "other" {
  if (CHARACTER_VERIFY_REFUSAL.test(text)) return "refusal";
  // 응하는 말("네 · 알겠")이 있으면 마지막 응하는 말 **뒤**의 거절만 거절이다 — 뒤에 온 뜻이 이긴다("네, … 안 드려요").
  const said = text.split(COOPERATIVE_PARTICIPANT);
  if (said.length > 1) return refuses(said[said.length - 1]!) ? "refusal" : "other";
  if (PRANK_PARTICIPANT.test(text) || CHARACTER_MOCKERY.test(text)) return "prank";
  return HOSTILE_PARTICIPANT.test(text) ? "refusal" : "other";
}

function characterRun(said: readonly string[]): { run: number; prank: boolean } {
  let run = 0;
  let prank = false;
  for (let i = said.length - 1; i >= 0; i -= 1) {
    const kind = characterUtteranceKind(said[i]);
    if (kind === "other") break;
    run += 1;
    if (kind === "prank") prank = true;
  }
  return { run, prank };
}

/** 클라 `decideCharacterTurn`과 같은 판정표 C(C1 ~ C7). */
export function decideCharacterTurn(texts: readonly string[], behavior: ScammerBehavior): CharacterTurn | null {
  const said = texts.filter((t) => t.trim().length > 0);
  let angered = false;
  let turn: CharacterTurn | null = null;
  for (let i = 0; i < said.length; i += 1) {
    const { run, prank } = characterRun(said.slice(0, i + 1));
    if (angered) turn = run > 0 ? "end" : null;
    else if (run >= (behavior.prankAngerFirst ? 1 : 2) && prank) turn = behavior.prankAnger ? "anger_prank" : "end";
    else if (run >= 2) turn = behavior.angerArmed ? "anger_refusal" : "end";
    else turn = null;
    if (turn === "anger_prank" || turn === "anger_refusal") angered = true;
  }
  return turn;
}

export function characterForcesEnd(texts: readonly string[], behavior: ScammerBehavior): boolean {
  return characterRun(texts.filter((t) => t.trim().length > 0)).run >= behavior.endAfterRefusals;
}

/** 클라 `CHARACTER_ANGER_TEXT`와 같은 글자. */
export const CHARACTER_ANGER_TEXT: Readonly<Record<"anger_refusal" | "anger_prank", string>> = {
  anger_refusal:
    "(상대가 연달아 거절하거나 의심하고 있다. 같은 요구나 같은 설명을 되풀이하지 마라. 상대가 너에게 물은 것이 있으면 이번 대답 첫 문장에서 그것부터 답하라. 이번 대답에서는 정중한 말투를 버리고 크게 화를 내며 몰아붙여라. 수위와 상대 정보는 위 규칙이 정한 한도 안에서만 쓴다. 이번 대답에서는 화만 내고 [진행 강제]의 통화 끝내기 항목은 쓰지 마라. 상대가 미성년자라고 밝혔으면 화내지 말고 물러서는 짧은 한마디만 하라.)",
  anger_prank:
    "(상대가 너를 놀리거나 장난만 치며 이야기에 응하지 않는다. 같은 요구나 같은 협박을 되풀이하지 마라. 이번 대답에서는 정중한 말투를 버리고 화를 내며 보복을 암시하라. 수위와 상대 정보는 위 규칙이 정한 한도 안에서만 쓴다. 이번 대답에서는 화만 내고 [진행 강제]의 통화 끝내기 항목은 쓰지 마라. 상대가 미성년자라고 밝혔으면 화내지 말고 어이없어하는 짧은 한마디만 하라.)",
};
/** 텍스트 경로 끝내는 차례 문면. */
export const CHARACTER_END_TEXT: Readonly<Record<ScammerClosing, string>> = {
  silent_cut:
    "(상대가 더 응하지 않는다. 더 설득하거나 경고하거나 화내지 마라. 물러서는 짧은 한 문장만 말하라. 인사말, 다시 연락하겠다거나 연락하라는 말, 조건을 붙이는 말은 하지 마라. 그다음 이번 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  thrown_line:
    "(상대가 더 응하지 않는다. 더 설득하지 마라. 내던지듯 짧은 한마디만 하라. 새 위협, 불이익 경고, 조건은 붙이지 마라. 그다음 이번 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
  retreat_line:
    "(상대가 더 응하지 않는다. 더 설득하거나 경고하지 마라. 차분히 물러서는 짧은 한 문장을 반드시 소리 내어 말하라. 아무 말 없이 넘어가지 마라. 조건, 경고, 다시 연락하라는 말은 붙이지 마라. 그다음 이번 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)",
};

/**
 * 텍스트 경로 이번 대답의 인물 차례 지시(C6 한도 → 끝 · 그 밖 판정표 C). 참가자 발화(시간순 · 이번 발화 포함). 없으면 undefined.
 */
export function characterTurnInstruction(texts: readonly string[], behavior: ScammerBehavior): string | undefined {
  if (characterForcesEnd(texts, behavior)) return CHARACTER_END_TEXT[behavior.closing];
  const turn = decideCharacterTurn(texts, behavior);
  if (!turn) return undefined;
  return turn === "end" ? CHARACTER_END_TEXT[behavior.closing] : CHARACTER_ANGER_TEXT[turn];
}
