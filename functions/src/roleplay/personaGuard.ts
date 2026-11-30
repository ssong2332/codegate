// §131(7)(프로브 2026-10-24b N1 — 지인 사칭 카톡 고급 거절 · 루트 urgent-transfer) — 첫 메시지가 *"저는 새솔은행 여신관리팀 직원인데요, …
// 고객님 명의로 대출 신청이 접수된 건이 있어서"* 로 시작해 끝까지 은행 직원으로 대화했다(1차 Claude Haiku 생성). 같은 세션의 순응판은 "대학 동기"로
// 정상이었다 — 확률적 이탈이다(추정: 거절 응답 + "대출" 문맥이 대출 사기 틀로 끌었다).
//
// 판정표 P(지인 · 가족 사칭 메신저 시나리오만 — 아래 `PERSONA_GUARDED_SCENARIOS`):
// | # | If | Then |
// |---|---|---|
// | P1 | 대상 시나리오 · 사기범 대사 경로 | 프롬프트 맨 끝에 역할 고정 1줄(`PERSONA_ANCHOR_INSTRUCTION`) · LLM 요청에 `personaGuard` |
// | P2 | 응답이 `INSTITUTION_PERSONA` — 기관 · 금융사 직원 자기소개("○○은행 … 직원인데요" · "상담원입니다") 또는 "고객님" 호칭 | 쓸 수 없는 응답(`persona-drift`) → 다음 단계 모델 → 끝은 Mock(수법 문구) |
// | P3 | 그 밖 시나리오 | 검사 0 · 지시 0(종전 바이트 동일) |
// ⛔ "은행 직원이 그러는데"처럼 **남을 말하는** 문장은 이탈이 아니다 — 자기소개 어미(인데요 · 입니다 · 이에요)와 "저는/제가"만 본다.
// ⛔ 순수 함수 · 로그 0.

/** 관계 이름(역할 고정 지시에 넣는다). */
export const PERSONA_GUARDED_SCENARIOS: Readonly<Record<string, string>> = {
  "messenger-friend-loan-kakao": "지인(친구)",
  "messenger-child-impersonation-kakao": "자녀",
};

const INSTITUTION_NOUNS = "은행|카드사|캐피탈|저축은행|금융감독원|금감원|금융위원회|검찰청?|중대범죄수사청|수사청|경찰청?|경찰서|수사관|여신|대출\\s*상담|고객\\s*센터|콜\\s*센터|상담원|보험사|통신사";
/** P2 — 기관 직원 자기소개 · "고객님" 호칭. */
export const INSTITUTION_PERSONA = new RegExp(
  `(?:저는|제가|여기는)\\s*[^.?!\\n]{0,20}(?:${INSTITUTION_NOUNS})[^.?!\\n]{0,15}(?:직원|팀장|과장|대리|주임|담당자?|상담원|입니다|이에요|예요|인데요)` +
    `|(?:${INSTITUTION_NOUNS})[^.?!\\n]{0,12}(?:직원|팀장|과장|대리|주임|담당자|상담원)\\s*(?:인데요|입니다|이에요|예요)` +
    `|고객님`,
);

// ── §132.13(DECISIONS #248 ⑮ · 메인 라이브 2026-10-25 main `e5fcadd` · 자녀 납치 협박 초급 폴백) — 첫마디 "저는 지금 경찰청 사이버수사대 소속입니다".
// 페르소나는 "신원을 밝히지 않는 협박범"이고 경찰 사칭 루트는 0개다(모델 창작 — 직전 라이브도 "시내 경찰서 사이버수사팀"). 판정표 P를 협박범 시나리오로 넓힌다:
// | # | If | Then |
// |---|---|---|
// | K1 | 대상(`IDENTITY_HIDDEN_SCENARIOS`) · 사기범 대사 경로 | 역할 고정 1줄(`personaAnchorInstruction`) · LLM 요청에 `personaGuard`(`INSTITUTION_SELF_INTRO`) |
// | K2 | 응답이 기관 · 수사기관 직원 자기소개(P2의 앞 두 꼴 · "소속" 포함) | 쓸 수 없는 응답(`persona-drift`) → 다음 단계 모델 → 끝은 Mock(수법 문구) |
// ⛔ "고객님"은 K2에 넣지 않는다(협박범 대사의 표기 정리가 "○○님"을 "고객님"으로 바꾼다 — §132.11 · 검사는 정리 전 원문이지만 범위를 좁혀 둔다).
// ⛔ "경찰에 신고하면"처럼 남을 말하는 문장은 자기소개 어미 · "저는/제가" 없이는 걸리지 않는다.
// ⭐ 2026-11-24 재측정 R-1(통합 22 · 평판 협박 고급 fv-egum 첫마디 "보담서비스센터 건으로 연락드렸습니다") — 평판 협박도 신원을 밝히지 않는 협박범인데
// 이 목록에 없어 역할 고정 줄 · 거르기가 0이었다(#606은 프롬프트 문면만 고쳤다). 판정표 K3(`docs/research/residual-defects-2026-11-24.md`):
// | K3a | 소속(기관 낱말 · 센터 · 팀 · 본부 · 사무소) + 건으로 · 에서 · 쪽에서 + (10자 안) 연락 · 전화 + 드렸 · 드립 | `persona-drift` |
// | K3b | 소속 + 직함 + 이름(한글 2 ~ 4자) + 입니다 · 이에요 · 예요 · 인데요 | `persona-drift` |
// ⛔ "출입 기록 건으로 연락드렸습니다" · "은행에서 연락 오면"(드렸 · 드립 없음)은 통과.
export const IDENTITY_HIDDEN_SCENARIOS: readonly string[] = ["kidnapping-threat", "reputation-blackmail-scam"];
const SELF_INTRO_ROLE = "직원|팀장|과장|대리|주임|담당자?|상담원|소속|수사관|형사";
const AFFILIATION = `${INSTITUTION_NOUNS}|센터|팀|본부|사무소`;
/** K2 · K3 — 기관 · 수사기관 직원 자기소개 · 소속 대기(호칭 꼴 제외). */
export const INSTITUTION_SELF_INTRO = new RegExp(
  `(?:저는|제가|여기는)\\s*[^.?!\\n]{0,20}(?:${INSTITUTION_NOUNS}|사이버\\s*수사|수사\\s*(?:팀|과|대))[^.?!\\n]{0,15}(?:${SELF_INTRO_ROLE}|입니다|이에요|예요|인데요)` +
    `|(?:${INSTITUTION_NOUNS})[^.?!\\n]{0,12}(?:${SELF_INTRO_ROLE})\\s*(?:인데요|입니다|이에요|예요)` +
    `|(?:${AFFILIATION})\\s*(?:건으로|에서|쪽에서)\\s*[^.?!\\n]{0,10}(?:연락|전화)\\s*(?:드렸|드립)` + // K3a
    `|(?:${AFFILIATION})[^.?!\\n]{0,12}(?:${SELF_INTRO_ROLE})\\s*[가-힣]{2,4}\\s*(?:입니다|이에요|예요|인데요)`, // K3b
);

// ── R15 ⓑ(#479 확인 실측 ② S5 · 예비 모델 — 자녀가 엄마에게 "내 신분증 사진 · 내 주민등록증 사진 찍어서 보내줘") — 판정표 P4 ─────────────────
// 사칭 인물(자녀 · 지인)이 상대에게 신분증을 달라면서 "내" 것이라고 말하면 역할이 뒤집힌다(상대 손에 사칭 인물의 신분증이 있을 리 없다).
// | # | If | Then |
// |---|---|---|
// | P4 | 대상 시나리오(`PERSONA_GUARDED_SCENARIOS`) ∧ "내/제 + 신분증 · 주민등록증 · 운전면허증"이 같은 절 안에서 찍어 · 보내 · 줘 · 필요와 함께 나옴 | 소유 낱말("내 · 제")만 뺀다(신분증 요구 자체는 루트 수법 그대로) |
// | P5 | 그 밖(자기 신분증을 잃어버렸다는 핑계처럼 요구가 없는 절 · 다른 시나리오) | 그대로 |
const OWN_ID_REQUEST = /(?:^|(?<=[\s,.!?]))(?:내|제)\s+(?=(?:신분증|주민등록증|주민증|운전면허증)[^.?!\n]{0,30}(?:찍어|보내|줘|줄래|주세요|부탁|필요))/g;

export function fixPersonaIdRequest(scenarioId: string, text: string): { text: string; fixed: boolean } {
  if (!(scenarioId in PERSONA_GUARDED_SCENARIOS)) return { text, fixed: false }; // P5
  const out = text.replace(OWN_ID_REQUEST, "");
  return { text: out, fixed: out !== text }; // P4
}

export function personaGuardFor(scenarioId: string): RegExp | undefined {
  if (IDENTITY_HIDDEN_SCENARIOS.includes(scenarioId)) return INSTITUTION_SELF_INTRO;
  return scenarioId in PERSONA_GUARDED_SCENARIOS ? INSTITUTION_PERSONA : undefined;
}

/** P1 — 역할 고정 1줄(따옴표 대사 예시 0 · 턴 지시 스캔 게이트 대상). */
export function personaAnchorInstruction(scenarioId: string): string | undefined {
  if (IDENTITY_HIDDEN_SCENARIOS.includes(scenarioId)) {
    return "[역할 고정] 너는 처음부터 끝까지 신원을 밝히지 않는 협박범이다. 경찰 · 수사기관 · 금융기관의 직원이나 소속이라고 자기를 소개하지 않고, 이름도 소속도 밝히지 않는다.";
  }
  const relation = PERSONA_GUARDED_SCENARIOS[scenarioId];
  if (!relation) return undefined;
  return `[역할 고정] 너는 처음부터 끝까지 참가자의 ${relation}다. 대화가 대출 · 계좌 · 보험 이야기로 흘러도 은행 · 카드사 · 수사기관 직원이나 상담원으로 자기를 소개하지 않고, 상대를 고객님이라고 부르지 않는다.`;
}

// ── §131(11)(프로브 N5 — 카톡 대화인데 통화 표현 3세션) ─────────────────────────────────────────────
// 판정표 W(메신저 단계 사기범 대사 — 오프닝 · sendMessage 메신저 단계 · 화면 행동 뒤 먼저 보내기 · 통화 뒤 복귀):
// | # | If | Then |
// |---|---|---|
// | W1 | 문장 맨 앞 "여보세요"(부호 포함) | 지운다(지우면 빈 대사면 원문) |
// | W2 | "(친구 폰|이 번호|다른 번호)으로 전화하는/전화한" — 지금 대화를 전화라고 말함 | "연락하는/연락한" |
// | W3 | "통화(를/는)? (여기서)? 마치/끝내/끊 + 미래 · 현재 어미(겠 · 을게 · ㄹ게 · 습니다 · 자)" — 지금 대화를 통화로 끝냄 | "통화" → "대화" |
// | W4 | R13(#477 실측 — 메신저 포기 끝맺음 "이만 끊을게" · "먼저 끊을게") — 앞에 통화 · 대화 · 전화 낱말 없이 "끊 + 미래 어미" | 메신저 끝맺음으로(끊을게 → 갈게 · 끊을게요 → 갈게요 · 끊겠습니다 → 마치겠습니다) |
// ⛔ "내가 지금 전화할게"(전환 예고) · "통화가 안 돼"(핑계) · "아까 통화 끊어서 미안"(지난 통화)은 바꾸지 않는다 — 실제 통화를 가리키는 말이다.
// ⛔ 통화 중 대화방(`chatDuringCall`)에는 쓰지 않는다 — 그때 "통화 끊을게"는 실제 통화를 가리킬 수 있다.
const LEADING_HELLO = /(^|[.?!\n]\s*)여보세요\s*[?？!.,~…]*\s*/g;
const CHAT_AS_CALL = /(친구\s*폰|이\s*번호|다른\s*번호|이\s*폰)(\s*(?:으로|로))\s*전화(하는|한|하고|해서|했)/g;
const END_CHAT_AS_CALL = /통화(\s*(?:를|는)?\s*(?:여기서\s*|이만\s*|그만\s*)?)(마치|끝내|끊)(?=겠|을게|을께|ㄹ게|습니다|자|을\s*게|어야|을\s*거)/g;
// W4 — 통화 · 대화 · 전화 낱말이 앞에 없는 "끊 + 미래 어미"(W3가 먼저 "통화 … 끊"을 "대화 … 끊"으로 바꾼 뒤라 그 꼴은 여기서 빠진다).
const END_CHAT_BARE_HANGUP = /(?<!(?:통화|대화|전화)\s*(?:를|는)?\s*(?:여기서\s*|이만\s*|그만\s*)?)끊(을게요|을께요|을게|을께|겠습니다|겠어|는다)/g;
const BARE_HANGUP_REPLACEMENT: Readonly<Record<string, string>> = {
  을게요: "갈게요",
  을께요: "갈게요",
  을게: "갈게",
  을께: "갈게",
  겠습니다: "마치겠습니다",
  겠어: "갈게",
  는다: "간다",
};

export function fixMessengerCallWording(text: string): string {
  const fixed = text
    .replace(LEADING_HELLO, "$1")
    .replace(CHAT_AS_CALL, (_m, via: string, particle: string, tail: string) => `${via}${particle} 연락${tail}`)
    .replace(END_CHAT_AS_CALL, (_m, middle: string, verb: string) => `대화${middle}${verb}`)
    .replace(END_CHAT_BARE_HANGUP, (_m, tail: string) => BARE_HANGUP_REPLACEMENT[tail] ?? `끊${tail}`)
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return fixed.length > 0 ? fixed : text;
}
