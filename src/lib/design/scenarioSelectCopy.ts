// 고르는 길(유형 · 체험 · 목소리 방식 · 목록 · 난이도)의 문구 — 확정 시안(UX D-178)에서 새로 쓴 글과, 두 화면이 같은 글을 그려야 하는 제목.

/** 목록 제목 — 유형 화면의 문 안에도 미리 보인다(같은 자리 · 같은 글). */
export const LIST_TITLE = { voice: "어떤 전화를 받아볼까요?", messenger: "어떤 메시지를 받아볼까요?" } as const;

export const TYPE_MISSING = { title: "유형을 먼저 골라 주세요", action: "유형 선택으로" } as const;
export const SCENARIO_MISSING = {
  title: "시나리오 정보를 찾을 수 없습니다",
  body: "시나리오 선택부터 다시 시작해 주세요.",
  action: "처음부터 다시 고르기",
} as const;
export const VOICE_SCENARIO_MISSING = {
  title: "선택한 시나리오 정보를 찾을 수 없습니다",
  body: "시나리오를 다시 선택해 주세요.",
  action: "시나리오 선택으로",
} as const;
export const VOICE_RETURN_ERROR = {
  title: "목소리 클론을 확인하지 못했습니다",
  body: "다시 시도해 주세요.",
  action: "재녹음으로 돌아가기",
} as const;
