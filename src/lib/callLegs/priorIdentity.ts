// ⭐ 2026-12-04b(q7cn 재시험 신고 3 — 통화 1에서 "김민수 · 03년 8월 4일", 통화 2 '자산 보관 담당'에게 "김박수"라고 했는데 "김박수 님 맞으신가요?"로 넘어감).
// 서버 메시지는 가린 전사(`textMasked`)라 앞 통화의 이름 · 생년월일이 없다 ⇒ 화면이 앞 통화의 본인 확인 문답(참가자 원문)을 메모 1줄로 넣는다.
// ⛔ 이름을 코드로 대조하지 않는다(음성 인식 오인식으로 거짓 추궁이 생긴다) — 대답 원문을 넘기고 모델이 한 번만 짚게 한다.
// ⛔ 서버가 `carryIdentity`를 준 레그(C6 후속 통화 '담당 직원' — `staffIdentity`)만 — 카드사 R1처럼 앞 통화를 몰라야 하는 레그는 그대로(사용자 결정 2026-11-07).
//
// 판정표 PI:
// | # | If | Then |
// |---|---|---|
// | PI1 | 참가자 말의 바로 앞 사기범 말이 이름 · 성함 · 생년월일 · 생일을 물었다 | 그 참가자 말(앞 40자)을 메모에 넣는다(최대 3개 · 앞에서부터) |
// | PI2 | 그런 문답 0 | 메모 없음 |
const IDENTITY_ASK = /성함|이름|생년월일|생일/;
const MAX_ANSWERS = 3;
const MAX_CHARS = 40;

export function priorIdentityMemo(turns: readonly { role: "scammer" | "user"; text: string }[]): string | undefined {
  const answers: string[] = [];
  for (let i = 1; i < turns.length && answers.length < MAX_ANSWERS; i++) {
    const turn = turns[i];
    const prev = turns[i - 1];
    if (turn.role === "user" && prev.role === "scammer" && IDENTITY_ASK.test(prev.text) && turn.text.trim()) {
      answers.push(turn.text.trim().slice(0, MAX_CHARS)); // PI1
    }
  }
  if (answers.length === 0) return undefined; // PI2
  return `(앱 메모 — 앞 통화에서 상대가 본인 확인 질문에 한 대답: ${answers.map((a) => `"${a}"`).join(" · ")}. 이번 통화에서 상대가 밝힌 이름 · 생년월일이 이와 다르면 한 번만 "아까는 ○○ 님이라고 하셨는데요?"처럼 앞 대답의 이름으로 짚고 어느 쪽이 맞는지 묻는다. 그래도 우기면 더 따지지 않는다. 이 메모를 먼저 읽어 주지는 않는다.)`;
}
