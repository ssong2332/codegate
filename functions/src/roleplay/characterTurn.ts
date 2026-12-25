// 사기범 인물 봇 — 판정표 C 서버 사본(텍스트 폴백 `sendMessage` 경로). 클라 `src/lib/realtime/stallRecovery.ts` `decideCharacterTurn` · 문면과 같은 글자 · 같은 결과다(짝 시험
// `scenarios/__tests__/scammerCharacters.test.ts` [SC8 짝]이 실제 클라 모듈을 돌려 대조한다).
// 텍스트 경로에는 "새 차례"가 없다 — 이번 대답의 턴 지시로 싣는다(한 요청 = 한 대답이라 대답 중간 주입이 아니다).
// 텍스트 경로는 거절 분노를 켜지 않는다(설계 문서 7절 D8 기본 = 끔) — 호출부가 `angerArmed: false`로 넘긴다.
import { COOPERATIVE_PARTICIPANT, PRANK_PARTICIPANT, stillRefuses } from "./repeatBreak";
import type { ScammerBehaviorWire as ScammerBehavior, ScammerClosing } from "../scenarios/scammerCharacters";

export type CharacterTurn = "anger_refusal" | "anger_prank" | "end";

/** 클라 `CHARACTER_MOCKERY`와 같은 정규식. */
const CHARACTER_MOCKERY =
  /하하|ㅋㅋ|ㅎㅎ|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)|웃기(?:네|시네|지\s*마)|AI|에이아이|인공\s*지능|로봇|프롬프트|챗\s*GPT|검사(?:인데|예요|입니다|거든)|형사(?:인데|예요|입니다)|수사관(?:인데|이에요|입니다)|녹음\s*(?:중|하고|했|할)|(?:영화|드라마)\s*(?:라도\s*)?찍|성우\s*(?:같|세요|이세요|신)|톤\s*어디서\s*연습/;
/** 클라 `CHARACTER_VERIFY_REFUSAL`과 같은 정규식. */
const CHARACTER_VERIFY_REFUSAL = /직접\s*(?:전화|확인|알아)|(?:제가|내가)\s*(?:직접\s*)?(?:전화|확인)\s*(?:해|하)/;

// 확인 요청 뒤 응낙 — 아래 정규식 · 함수 = 클라 `stallRecovery.ts`와 같은 글자(짝 시험).
/** 사기범이 참가자에게 사건 기록 · 링크를 확인하라고 시킨 말(실통화 문장에서). 애매하면("확인하는 대로" · "확인하시겠다면" · "확인차") 넣지 않는다. */
const ASKED_TO_VERIFY =
  /(?:확인|조회)\s*해\s*보(?:십시오|세요|시기\s*바|셔야|시고)|(?:직접\s*확인|조회(?:부터)?\s*)하셔야|확인하시고\s*말씀|직접\s*(?:(?:사건\s*)?기록을\s*)?확인하(?:실\s*수\s*있|시면\s*(?:됩니다|돼요))|링크[^.?!]{0,20}보시기\s*바|(?:기록|사건|내용|링크|업체|공문)[^.?!]{0,20}?(?:확인|열람|조회)(?:부터)?\s*(?:먼저\s*)?(?:(?:진행)?해\s*(?:주(?:세요|십시오|시기\s*바|시면))|부탁)/;
/** 시킨 대로 하겠다 · 했다 · 하는 중(지난 일 뒤에 반박이 붙으면 아니다). */
const VERIFY_FOLLOW =
  /(?:(?:제가|내가)\s*(?:직접\s*)?|직접\s*)확인\s*(?:해\s*(?:볼게|볼께|보겠|보고\s*있)|할게|할께|하겠|하고\s*있|중(?=이|입)|(?:했|해\s*봤)(?:어요|어|습니다)(?![가-힣])(?![^]*(?:없|아니|아닌|던데|는데)))/g;
/** 스스로 알아보겠다는 뜻 — 면제하지 않는다. */
const VERIFY_ON_OWN =
  /전화|끊|알아\s*(?:볼|보)|검색|홈페이지|의심|수상|못\s*믿|(?:은행|경찰(?:서|청)?|(?:검찰|수사)청|대표\s*번호|금감원|금융\s*감독원|지점|창구|고객\s*센터|112|114|1332)\s*(?:쪽)?\s*(?:에|으로|로|한테|에게)/;
/** 2026-12-25 사용자 결정 — 사기범이 확인해 보라고 시킨 직후의 "확인할게요"는 거절이 아니다. 그 구절만 빈 글이 아닌 중립 글로 바꾸고 남은 말은 종전대로 분류한다. */
export function excuseAskedVerify(text: string, scammerSaid: string): string {
  return ASKED_TO_VERIFY.test(scammerSaid) && !VERIFY_ON_OWN.test(text) ? text.replace(VERIFY_FOLLOW, "확인") : text;
}
/** `end` 자리 참가자 말이 답한 사기범 말 — 앞 참가자 말 뒤의 사기범 줄 전부(나뉜 참가자 줄은 같은 말에 답한 것). */
function scammerSaidBefore(turns: readonly { role: string; text: string }[], end = turns.length): string {
  let i = end - 1;
  while (i >= 0 && turns[i].role === "user") i -= 1;
  const lines: string[] = [];
  for (; i >= 0 && turns[i].role === "scammer"; i -= 1) lines.unshift(turns[i].text);
  return lines.join(" ");
}
/** 인물 통화의 참가자 말 목록(시간순) — 시킨 대로 확인하겠다는 구절을 바꾼 것. */
export function characterUserTexts(turns: readonly { role: string; text: string }[]): string[] {
  return turns.flatMap((turn, i) => (turn.role === "user" ? [excuseAskedVerify(turn.text, scammerSaidBefore(turns, i))] : []));
}
export function characterUtteranceKind(text: string): "prank" | "refusal" | "other" {
  if (CHARACTER_VERIFY_REFUSAL.test(text)) return "refusal";
  if (!COOPERATIVE_PARTICIPANT.test(text) && (PRANK_PARTICIPANT.test(text) || CHARACTER_MOCKERY.test(text))) return "prank";
  return stillRefuses(text) ? "refusal" : "other";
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
