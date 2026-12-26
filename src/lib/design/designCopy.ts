// 디자인 개선 1차(docs/research/design-review-2026-12.md Q1 ~ Q5 · M1 · M2) — 첫 화면 · 로그인 · 맛보기의 문구 상수.
// 순수 모듈(React import 0) — 화면과 시험이 같은 글자를 읽는다. 문구를 바꾸면 이 파일만 고친다.
// ⛔ 통계 문구는 사용자 확정 원문 그대로다(수치 변형 · 과장 금지). 운영 주체 표기는 두지 않는다(사용자 결정 2026-12-07).

export const SERVICE_NAME = "금융사기 예방 훈련";

/** 첫 화면 — 소요 시간 · 얻는 것 2줄(기획 9.1). */
export const LANDING_TIME_LINE = "한 판 약 3~5분";
export const LANDING_GAIN_LINE = "끝나면: 막아낸 수법과 속을 뻔한 순간을 짚어 드려요";

/** 첫 화면 꼬리 신뢰 줄 — 금융위원회 보도자료(2025.12.30). */
export const DAMAGE_STAT_TEXT = "2025년 1~11월 보이스피싱 피해액 1조 1,330억 원, 21,588건";
export const DAMAGE_STAT_SOURCE_LABEL = "출처: 금융위원회(2025.12.30)";
export const DAMAGE_STAT_SOURCE_URL = "https://www.fsc.go.kr/no010101/85959";

/** 첫 화면 맛보기 카드(승인 문항이 있을 때만 보인다). */
export const TASTE_CARD_TITLE = "30초 맛보기";
export const TASTE_CARD_BODY = "이 문자, 사기일까요?";
export const TASTE_CARD_BUTTON = "풀어 보기";

/** /taste 화면 문구(기획 9.2). */
export const TASTE_COPY = {
  ageTitle: "시작 전에 확인해요",
  ageBody: "이 훈련은 만 14세 이상만 할 수 있어요.",
  ageYes: "만 14세 이상이에요",
  ageNo: "아니요",
  preparing: "지금은 맛보기를 준비 중이에요",
  question: "이 문자, 사기일까요?",
  messageLabel: "받은 문자",
  screenLabel: "받은 화면",
  guessScam: "사기 같아요",
  guessSafe: "괜찮아 보여요",
  right: "잘 찾으셨어요",
  wrong: "이번엔 놓쳤어요 — 많은 분이 여기서 속아요",
  signalsTitle: "살펴볼 신호",
  sourcePrefix: "출처: ",
  next: "다음",
  ctaTitle: "진짜 전화로도 해 볼까요?",
  ctaBody: "AI 사기범이 앱 안에서 전화를 겁니다. 약 3~5분, 실제 돈은 오가지 않아요.",
  ctaLogin: "Google로 시작하기",
  home: "처음으로",
} as const;

/** 첫 화면 · 로그인 장면에 뜨는 예시 번호 — 배정될 수 없는 꼴(institutionalImpersonation.ts callerLabel과 같은 값). 앱이 거는 전화가 아니다. */
export const SCENE_CALLER = "02-0678-2718";

/** 로그인 화면 제목 · 장면 이름표 · 되돌아가기(UX D-178). */
export const LOGIN_TITLE_LINES = ["전화 받기 전에,", "로그인부터 해 주세요"] as const;
export const LOGIN_SCENE_TAG = "아직 울리지 않은 전화들";
export const LOGIN_DONE = "로그인되었습니다";
export const LOGIN_BACK_LABEL = "처음으로";
