// T187 → UX D-182(2026-12-26) — **세션 후** 화면(UX-007 `src/app/session/end/page.tsx`)의 문면 정본.
//
// 사실 공개(`POST_SESSION_FACT_LEAD` + `POST_SESSION_FACTS`)는 화면이 **조건 없이** 렌더한다(G445). 네 부정은 구조적 속성
// (무해화 M-8)이라 모든 세션에서 참이다 — 세션 내용으로 문장을 가르지 않는다(D-70 "갈래 0"). ⛔ 의역 금지.
//
// ⛔ "어떤 정보도 전송되지 않았다" · "아무것도 전송되지 않았다"고 넓히지 말 것. 2026-12-26 코드로 확인한 사실:
//   - 서버로 가지 않음: 가짜 화면에 적은 계좌 · 카드 · 주민 · 전화 · 인증번호와 이름 · 주소(요청에 담을 칸이 없다 — G138 · AC-045).
//   - 서버로 감: 열람 · 링크 누름 · 제출 · 권한 허용 사실, 요구액보다 적은가 · 같은가 · 많은가, 남은 돈으로 채울 수 있는가.
//   - ⚠️ 서버로 감: 앞 출금 뒤 "남은 예금" 금액(`custodyRemainingWon`) — 가짜 화면에 적은 금액 · 잔액으로 계산한 원 단위 값이고,
//     보관 계좌 문자 금액이 되어 문자 문서와 사기범 지시에 들어간다(`bankapp/custodyRemaining.ts` R2 · 판정표 PK3).
//   그래서 문장은 "**번호**는 전송되지 않았습니다"까지만 말한다(금액은 말하지 않는다).
export const POST_SESSION_FACT_LEAD = "훈련 중 가짜 사이트나 은행 앱에서 무엇을 입력하거나 누르셨더라도 실제로는";
export const POST_SESSION_FACTS = [
  "가짜 화면에 적은 번호는 전송되지 않았습니다",
  "돈도 오가지 않았습니다",
  "아무것도 설치되거나 허용되지 않았습니다",
  "실제 전화도 걸리지 않았습니다",
] as const;
/** 위 두 값을 한 문단으로 이은 정본 — 문서(UX-007) · 서버 시험의 고지 목록(G448)과 글자 단위로 대조하는 값. */
export const POST_SESSION_FACT_DISCLOSURE = `${POST_SESSION_FACT_LEAD} ${POST_SESSION_FACTS.join(". ")}.`;

/** 제목 바로 아래 — 첫 장에서 바로 보인다. */
export const POST_SESSION_NO_MONEY = "실제 돈은 오가지 않았습니다.";
export const POST_SESSION_SAFE = "사기범에게 넘어간 돈이나 개인정보는 없으니 안심하셔도 됩니다.";
/** 말 · 채팅 · 키패드는 동의 화면(`EXTERNAL_TRANSFER_NOTICE`)대로 외부 AI로 간다. 한마디도 안 한 판(0턴)에는 싣지 않는다. */
export const POST_SESSION_SPOKEN_DISCLOSURE =
  "말씀하시거나 채팅 · 키패드로 보내신 내용은 동의하신 대로 AI 처리를 위해 외부 업체로 전달되었습니다.";

/** AI 고지 — 단독 / 지인이 보낸 훈련. */
export const POST_SESSION_AI_SOLO = "지금까지 대화한 상대는 실제 사기범이 아니라 AI 훈련 프로그램이었습니다.";
export const POST_SESSION_AI_CHALLENGE = "지금까지 대화한 상대는 실제 사기범이 아니라 AI로 합성한 목소리였습니다.";
export const POST_SESSION_ENCOURAGE = "오늘 연습한 경험을 잘 기억해 두시면, 실제 상황에서도 도움이 될 거예요.";
