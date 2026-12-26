// 다시 답하기(UX-028)의 화면 글(UX D-181 — 바로 위아래와 같은 뜻인 문장을 뺐다). 판정 이유 · 모범 대처는 서버 글이라 여기 없다.
// ⛔ "말없이 끊기"는 서버를 부르지 않고 시도 기록에도 남지 않는다 — 저장했다 · 판정했다고 말하지 않는다.
export const REWIND_ONE_TURN = "이 한 턴만 다시 해봅니다.";
/** 통화의 순간 / 대화방의 순간(끊을 전화가 없다). */
export const REWIND_ASK_CALL = "뭐라고 답하시겠어요? 말없이 끊으셔도 됩니다.";
export const REWIND_ASK_MESSENGER = "뭐라고 답하시겠어요?";
export const REWIND_HANG_UP = "말없이 끊기";
export const REWIND_HUNG_UP = ["말없이 ", "끊었습니다"] as const;
export const REWIND_HUNG_UP_REASON = "의심이 들면 바로 끊는 것이 가장 빠르고 확실한 대처입니다.";
export const REWIND_NEXT_TIME = "다음에는 이렇게 해 보세요";
export const REWIND_FAILED = "이번 답변은 판정하지 못했습니다.";
/** 위험 · 판단 어려움 · 판정 실패에만. */
export const REWIND_CALM =
  "한 번 놓쳤다고 잘못한 것은 아닙니다. 여러 번 연습해 두면 실제 상황에서 조금 더 빨리 알아챌 수 있습니다.";

/** 누가 판정했는지 숨기지 않는다(ADR-0008). */
export const REWIND_JUDGED_BY = {
  llm: "이 판정은 AI가 답변 내용을 보고 매겼습니다.",
  rule: "이 판정은 키워드 규칙으로 매겼습니다 — 표현에 따라 다르게 볼 수 있습니다.",
  none: "말없이 끊은 것은 AI가 판정하지 않습니다.",
} as const;

/** 끊은 자리 아래 — 끝 시각을 아는, 통화가 하나인 판에만. */
export function hungUpRestText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const span = [minutes > 0 && `${minutes}분`, (rest > 0 || minutes === 0) && `${rest}초`].filter(Boolean).join(" ");
  return `뒤에 이어진 ${span}${rest > 0 || minutes === 0 ? "는" : "은"} 없었을 통화입니다.`;
}
