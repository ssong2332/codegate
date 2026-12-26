// 초대 화면의 글(UX D-178) — 받은 초대(/challenge/join)와 만들기의 미리보기가 같은 글을 쓴다. 확정 원본 `join.html` · `create.html` 그대로.
// ⛔ 시나리오가 무엇인지는 말하지 않는다(AC-040) — 전화인지 문자인지까지만.

/** "{이름}님이" 뒤에 오는 말. */
export const inviteSentence = (messenger: boolean) => `사기 ${messenger ? "문자" : "전화"} 연습을 준비했어요`;

export const inviteLead = (messenger: boolean) =>
  `진짜 사기 ${messenger ? "문자를" : "전화를"} 받기 전에, 안전한 곳에서 먼저 한 번 받아 보는 연습입니다.`;

/** 문 안의 글 — 모르는 링크를 의심한 것이 잘한 일이다. */
export const INVITE_DOUBT_LINES = ["모르는 링크라", "망설이셨다면,", "잘하신 겁니다"] as const;

export const INVITE_LINK_LIFE = "링크는 만든 날부터 3일 동안 열리니, 확인한 뒤에 시작하셔도 됩니다.";

/** 열 수 없는 링크 — 제목 문장 → 그다음에 할 일. */
const BLOCKED_NEXT: Readonly<Record<string, string>> = {
  "이 링크는 만료되었습니다.": "링크는 만든 날부터 3일 동안만 열립니다. 해 보고 싶으시면 보낸 분께 새 링크를 부탁하세요.",
  "이 챌린지는 더 이상 이용할 수 없습니다.": "이 화면은 닫으셔도 됩니다.",
};

/** 첫 문장은 제목, 나머지(없으면 위 표)는 그 아래 글. */
export function blockedParts(message: string): { title: string; body: string | undefined } {
  const end = message.indexOf(".") + 1;
  const title = end > 0 ? message.slice(0, end) : message;
  return { title, body: message.slice(title.length).trim() || BLOCKED_NEXT[title] };
}

/** 만들기 화면의 "링크가 도착한 모습" — 실제 공유 미리보기(`src/app/layout.tsx`의 SITE_TITLE · public/og-image.png의 글)와 같은 글이어야 한다. */
export const INVITE_LINK_PREVIEW = {
  image: "사기 전화, 끊고 나오는 연습",
  title: "금융사기 예방 훈련 — 설치 없이 해 보는 모의 전화와 문자",
} as const;
