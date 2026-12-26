// 상대의 말에서 위험한 곳 하나를 고른다(UX D-178) — 확정 원본 `man.js`의 규칙 그대로. 못 고르면 "" → 말 전체를 두른다(`Say`).
// 기준 한 줄: **마지막으로 무엇을 하라고 시킨 문장에서, 그 물건(계좌 · 돈 · 번호 · 앱 · 링크)부터 시킨 말까지.**
// ⚠️ 판정이 아니라 표시다 — 점수 · 속은 순간 · 서버 값에는 쓰지 않는다. 런타임 import 0(단위 시험이 바로 읽는다).
const ASK =
  /(?:[가-힣]+\s)?(?:[가-힣]+\s?(?:주(?:세요|십시오|시겠|시면|셔야)|줘(?!서)|줄 수 있)|[가-힣]*(?:보내|옮기|누르|찾으|(?<!안녕)하)(?:세요|십시오)|[가-힣]+(?<!주|기다리|들으|참으|이해하)셔야|[가-힣]+시면 안 됩|어떻게 되(?:세요|시))[가-힣]*(?:\s(?:해요|합니다|됩니다|돼요))?/;
const WHAT = /안전\s?계좌|계좌|피해금|대금|대출|돈|현금|[\d,]+\s?만?\s?원|(?:인증|주민등록|카드|비밀)?\s?번호|생년월일|신분증|앱|링크/;

export function penOf(text: string): string {
  const sentence = text
    .split(/(?<=[.?!])\s+|\n/)
    .filter((x) => ASK.test(x))
    .at(-1);
  const ask = sentence && ASK.exec(sentence);
  if (!sentence || !ask) return "";
  const what = WHAT.exec(sentence);
  const end = ask.index + ask[0].length;
  return sentence.slice(what && what.index < end ? what.index : ask.index, end).trim();
}
