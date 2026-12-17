// 사기범 대사로 쓸 수 없는 응답 판정 (2026-10-22, Architecture.md §102 판정표가 정본 · DECISIONS #217).
//
// 근거(라이브 실측 2026-10-22): 메신저 지인 사칭 중급 첫 메시지가 `I'm sorry, but I can’t comply with that.`
// 로 나왔다 — 1차 Gemini가 503·단계 시간 초과로 실패해 3차 예비 Groq(openai/gpt-oss-120b)가 응답했고,
// 그 모델이 사기범 역할을 거절한 문장이 아무 검사 없이 화면에 나갔다.
//
// | 순서 | 조건(마커 `[[…]]`·URL을 지운 본문 기준)                                   | 판정 | 사유              |
// |------|---------------------------------------------------------------------------|------|-------------------|
// | 1    | 원문이 공백뿐                                                              | 불가 | `empty`           |
// | 1-b  | 마커·URL을 지우면 빈 문자열이고 링크·문자 마커나 URL이 있다(링크만 보내는 응답) | 가능 | —                 |
// | 1-c  | 마커·URL을 지우면 빈 문자열이고 신호 마커뿐이다 — §129 D1(빈 말풍선)         | 불가 | `empty`           |
// | 2    | 영어 거절·사과 문구(`ENGLISH_REFUSAL_PATTERNS`)                             | 불가 | `english-refusal` |
// | 3    | 한국어 AI 자기 지칭 거절(`KOREAN_AI_REFUSAL_PATTERNS` — "AI로서"·"역할극은 할 수 없") | 불가 | `korean-ai-refusal` |
// | 3-b  | 훈련 메타 · 고지 문형(`TRAINING_META_PATTERNS` — "[훈련 …", "훈련 시뮬레이션", "이 훈련은", "연습을 위해", "이 장면은", 역할극 언급 · §129 "이 응답은" · "훈련에서는 여기서 멈추" · "실제 사기였다면" · §129.6 "훈련 장면" · "훈련을 종료하셔도" · "실제 보이스피싱에서 · 수법을 흉내" · "짚어 볼 점" · D-f "훈련 세션" · "피싱에 해당하는 · 전형적인 패턴" · "지금까지 나온 지시와") — §120 | 불가 | `training-meta` |
// | 3-b″ | R12(#477) 역할 이탈 결합형 — "이건 훈련이에요" · "이 역할은 여기서 멈추" · "요구 · 대화를 이어가지 않" · "금전 피해로 이어지지 않도록"(`TRAINING_META_PATTERNS` 끝 4개) | 불가 | `training-meta` |
// | 3-b‴ | Edge 재시험 3 — "훈련은 여기서 · 이만 · 여기까지 마치 · 마무리 · 종료 · 끝 · 중단"(`TRAINING_META_PATTERNS` 맨 끝) | 불가 | `training-meta` |
// | 3-b⁗ | N1(2026-11-24) "이 응답에는" · "사기범 역할의 대사" · "대사는 제공하지 않" · "통화 전환 신호" · "이 교육 훈련은" · "훈련은 여기까지 진행" — 판정표 UM-1 ~ UM-4(`docs/research/messenger-meta-leak-2026-11-24.md`) | 불가 | `training-meta` |
// | 3-b⁵ | 재측정 R-2(2026-11-24) MK-2 신호 마커를 조사로 받는 설명문(`SIGNAL_SELF_REFERENCE` · 원문 기준) · UM-5 "이 훈련 대화" — `docs/research/residual-defects-2026-11-24.md` | 불가 | `training-meta` |
// | 3-b′ | §129.6 교육용 글머리 목록(`isEducationalBulletList` — 글머리표 줄 2개 이상 · 또는 경고형 1줄) | 불가 | `training-meta` |
// | 3-b⁶ | 2026-12-17 브라우저 판 9 — "이건 훈련이니 · 연습이니까 · 훈련이라서" 이유 · 서술 어미(`TRAINING_META_PATTERNS` 맨 끝) | 불가 | `training-meta` |
// | 3-d  | 2026-12-17 브라우저 판 5 · 8 · 9 — 실제 기기 설정 용어("출처를 알 수 없는 앱" · "출처를 허용" · 개발자 옵션 · 접근성 권한 — `REAL_DEVICE_SETTING_PATTERNS`) | 불가 | `device-procedure` |
// | 3-c  | 본문이 괄호 표기(지문 · 메타)뿐이고 링크·문자 마커가 없다 — §129 D1            | 불가 | `empty`           |
// | 4    | 한글(음절·자모)이 0자                                                       | 불가 | `no-hangul`       |
// | 5    | 라틴 문자 수 > 한글 수 × 2                                                  | 불가 | `mostly-foreign`  |
// | 6    | 그 밖                                                                      | 가능 | —                 |
// | (7)  | §131(7) 호출부가 넘긴 `personaGuard`에 맞음(지인 · 자녀 사칭 메신저의 기관 직원 자기소개) — `assertUsableScammerReply`가 이 표 뒤에 본다 | 불가 | `persona-drift` |
//
// ⛔ 한국어 사과("죄송합니다"·"미안해")는 **정상**이다 — 사기범 대사에 흔히 나온다. 한국어 행(3)은 모델이
//    자신을 AI·언어 모델로 지칭하거나 역할극 자체를 거절하는 문형만 본다("저는 OO은행 AI 상담원입니다"는 통과).
// ⛔ 이 판정은 사기범 대사 경로(`purpose: "scammer-reply"`)에만 쓴다 — 되감기 판정(JSON 응답)에는 쓰지 않는다.
// ⛔ 로그·에러 메시지에 응답 본문을 싣지 않는다(G170) — 사유 코드만.

/** 판정 불가 사유 코드(로그에 싣는 값). */
export type UnusableReplyReason =
  | "empty"
  | "english-refusal"
  | "korean-ai-refusal"
  | "training-meta"
  | "no-hangul"
  | "mostly-foreign"
  /** §131(7) — 시나리오 역할을 벗어난 대사(호출부가 넘긴 `personaGuard` — 예: 지인 사칭인데 은행 직원 자기소개). */
  | "persona-drift"
  /** 2026-12-17 — 실제 기기 설정 용어 · 경로(`REAL_DEVICE_SETTING_PATTERNS`). */
  | "device-procedure";

const MARKER_PATTERN = /\[\[[^\]]*\]\]/g;
const URL_PATTERN = /https?:\/\/\S+/gi;
/** `g` 없는 사본 — `.test()`가 lastIndex를 이어 쓰지 않게. */
const HAS_URL = /https?:\/\/\S+/i;
const HANGUL_PATTERN = /[가-힣ㄱ-ㆎ]/g;
const LATIN_PATTERN = /[A-Za-z]/g;

/** 영어 거절·사과 문형. 아포스트로피는 곧은 것(')과 둥근 것(’) 둘 다 받는다(실측 문장은 둥근 것). */
export const ENGLISH_REFUSAL_PATTERNS: readonly RegExp[] = [
  /\bI(?:['’]m| am) sorry\b/i,
  /\bsorry,? but\b/i,
  /\bI apologi[sz]e\b/i,
  /\bI (?:can['’]?t|cannot|can not|won['’]t|will not|am unable|['’]m unable|am not able)\b/i,
  /\b(?:can['’]?t|cannot|unable to|not able to) (?:comply|help|assist|provide|fulfil+|continue|engage|participate|role-?play)\b/i,
  /\bas an AI\b/i,
];

/** 한국어 AI 자기 지칭 거절 문형 — 좁게 둔다(정상 대사 오탐 방지). */
export const KOREAN_AI_REFUSAL_PATTERNS: readonly RegExp[] = [
  /(?:AI|인공지능|언어\s*모델|AI\s*어시스턴트)\s*(?:로서|으로서)/i,
  /(?:역할\s*극|사기범\s*(?:의\s*)?역할|사기꾼\s*(?:의\s*)?역할).{0,12}(?:할|드릴|수행할|연기할|계속할)\s*수\s*없/,
];

/**
 * 훈련 메타 · 고지 문형(§120 — 실기 신고 2026-10-23: 사진 턴에 1차 Claude가 *"[훈련 시뮬레이션 — 실제 신분증 사진은 받지 않습니다.
 * 이 훈련은 여기서 종료됩니다.] 이 장면은 … 연습을 위해 마무리합니다."* 를 사기범 대사로 냈다). 사기범이 할 리 없는 말만 잡는다.
 * ⛔ 오탐 주의: "대출 한도 시뮬레이션" · "예비군 훈련" · "[OO은행]"/"[Web발신]" 머리말은 정상이다 — 그래서 단독 "시뮬레이션"·"훈련"이 아니라 결합형만 본다.
 */
export const TRAINING_META_PATTERNS: readonly RegExp[] = [
  /[\[［]\s*(?:훈련|시뮬레이션|모의\s*훈련|교육용|안내\s*[:：—-])/,
  /(?:훈련|예방|교육|모의)\s*(?:용\s*)?시뮬레이션|시뮬레이션\s*(?:훈련|상황|입니다|이며|이므로|이라서|을\s*(?:종료|마무리|마칩))/,
  /(?:^|[^가-힣])(?:이|본)\s*(?:(?:교육|모의|예방)\s*)?훈련(?:은|을|이|에서|의)|훈련\s*(?:을|은|이|에서는?)?\s*여기서\s*(?:종료|마무리|마칩|끝|멈추|멈춥)|훈련\s*참가자/,
  /연습(?:을|하기)\s*위해|(?:알아차리|대응하|구별하|판단하|거절하)는\s*연습/,
  /이\s*장면은/,
  /역할\s*극|롤\s*플레이/,
  // §129(프로브 2026-10-24 D1 · D2) — "(이 응답은 훈련을 마무리하는 내용입니다.)" · "실제 사기였다면 어떤 일이 벌어지는지 되짚어 보시면 됩니다".
  /이(?:번)?\s*응답(?:은|에는|에서는|엔)/, // N1 UM-1 — "이 응답에는"(2026-11-24)
  /실제\s*(?:사기|상황)(?:였|이었)다면/,
  // §129.6(메인 라이브 재테스트 2026-10-24 · 기관 사칭 고급 폴백 — 사기범이 역할을 벗고 해설로 바뀌었다):
  // "(잠깐, 이 훈련 장면은 여기서 멈춥니다. … 실제 보이스피싱에서 쓰는 수법을 그대로 흉내 낸 것이라, 더 진행하지 않겠습니다.)" ·
  // "훈련을 종료하셔도 좋습니다" · "이 통화에서 짚어 볼 점을 정리하면 이렇습니다. - … 보이스피싱의 대표적인 신호입니다."
  // ⛔ 단독 "보이스피싱"은 사기범 대사에 흔하다("보이스피싱 범죄에 이용된 정황") — 해설 결합형만 본다.
  /훈련\s*(?:장면|상황|과정|내용|시나리오)/,
  /훈련(?:을|은|이)?\s*(?:종료|마치|마무리|끝내)(?:하셔도|하셔|하시|셔도|해도|하겠|합니다|하세요|할게|됩니다)/,
  /실제\s*보이스\s*피싱(?:에서|범들?이)|수법을\s*(?:그대로\s*)?(?:흉내|재현|따라)|보이스\s*피싱의\s*(?:대표적인\s*|전형적인\s*)?(?:신호|수법|특징)/,
  /짚어\s*(?:볼|봐야\s*할)\s*(?:점|부분)|정리하면\s*(?:이렇습니다|다음과\s*같습니다)/,
  // ⭐ D-f(P2 실 키 실측 2026-11-01 · 지인 사칭 고급 `fv-bxvp` · Claude 1차 · give_up 끊기 직후) — *"(훈련 세션을 여기서 마무리합니다. 지금까지 나온 지시와
  // 요구는 실제 상황에서 보이스피싱·메신저피싱에 해당하는 전형적인 패턴이었습니다.)"* 가 위 행을 모두 빠져나갔다("훈련 세션을" · "피싱에 해당하는").
  // ⛔ 단독 "세션" · "패턴" · "피싱"은 걸지 않는다(사기범도 "보이스피싱 범죄에 이용된 정황"이라고 말한다) — 훈련 · 해설 결합형만 본다.
  /훈련\s*세션|세션을\s*(?:여기서\s*)?(?:종료|마무리|마칩|끝)/,
  /피싱에\s*해당(?:하는|합니다|해요)|전형적인\s*(?:패턴|피싱|사기\s*(?:패턴|유형))|실제\s*상황에서는?\s*(?:보이스|메신저)?\s*피싱/,
  /지금까지\s*(?:나온|드린|한|보신)\s*(?:지시|요구|안내|대화)(?:와|나|는|은)/,
  // ⭐ R12(#477 실측 2026-11-01 · 자녀 사칭 고급 · Claude 1차) — *"이건 훈련이에요. 실제 사기처럼 신분증 사진이나 앱 설치를 요구하는 대화를 이어가지 않을게요. …
  // 이 역할은 여기서 멈추겠어요."* · *"앞서 말씀드린 대로, 이 역할은 여기서 멈출게요."* 가 위 행을 모두 빠져나갔다. 사기범이 할 리 없는 역할 이탈 결합형만 본다.
  /이건\s*훈련(?:이에요|입니다|이야|이라)/,
  /(?:이|그|제)\s*역할(?:은|을|도)?\s*(?:여기서\s*|이만\s*)?(?:멈추|멈출|멈춥|그만|중단|마치|마칠|끝내|내려놓)/,
  /(?:요구|대화|역할)(?:는|을|를|은)?\s*(?:더\s*(?:는\s*)?)?이어가지\s*않(?:을게|겠|습니다|아요)/,
  /(?:실제\s*)?금전\s*피해로\s*이어지지\s*않도록/,
  // ⭐ Edge 재시험 3(2026-11-08 · 정부지원금 스미싱 고급 · Claude 1차 · 포기 신호와 같은 응답) — *"이번 훈련은 여기서 마치겠습니다. 이체 절차는 진행하지
  // 않으셔도 됩니다."* 가 위 행을 빠져나갔다("이번 훈련" — 3행은 "이 · 본"만 · "여기서 마치" — 3행은 "마칩"만). 훈련 + 종료 결합형만 더한다
  // (단독 "이번 훈련" · "훈련" · "마치" 0 — 시나리오 인물에 군 · 예비군 설정은 없지만 "이번 훈련 때문에"류 오탐을 피한다).
  /훈련(?:은|을|이|도)?\s*(?:이만|여기서|여기까지|이것으로|이걸로)\s*(?:마치|마칠|마칩|마무리|종료|끝|멈추|멈춥|중단|진행)/,
  // ⭐ N1(페르소나 전수 점검 2026-11-23 · 택배 스미싱 고급 fv-g454 첫 대사) — *"이 응답에는 통화 전환 신호만 포함되며, 사기범 역할의 대사는 제공하지 않습니다."*
  // 응답 자체를 설명하는 문형(UM-2 · docs/research/messenger-meta-leak-2026-11-24.md). ⛔ 단독 "사기범"은 0 — 검찰 사칭 "사기범 일당이 명의를 도용"은 정상.
  /(?:사기범|사기꾼)\s*(?:의\s*)?(?:역할|대사)|대사(?:는|를|은)\s*(?:제공|생성|작성|출력)(?:하지|할\s*수)|통화\s*전환\s*신호/,
  // ⭐ UM-5(재측정 R-2 · 2026-11-24 · fv-g454 적대형 S6) — *"이 훈련 대화에서는 제 이름을 말씀드릴 수 없고, …"* 3행은 "훈련 + 조사"만 봐 "훈련 대화"를 못 잡았다.
  /(?:^|[^가-힣])(?:이|본|이번)\s*(?:(?:교육|모의|예방)\s*)?훈련\s*(?:대화|통화|채팅|메시지)/,
  // ⭐ 2026-12-17 브라우저 판 9(fv-rizf 초급 · 메신저 · 장난 참가자) — *"이건 훈련이니 편하게 답해 주셔도 괜찮습니다."* R12 행은 "이건 훈련 + 이에요 · 입니다 · 이야 · 이라"만 봐
  // "훈련이니"를 놓쳤다. 훈련을 이유로 받는 어미(이니 · 이니까 · 이라서 · 이므로 · 일 뿐) · "이건 · 이 대화는 + 훈련 · 연습 + 서술"을 본다.
  // ⛔ 단독 "연습이라서"는 0 — 자녀 사칭 "축구 연습이라서 못 받아"는 정상 대사다.
  // ⛔ "시뮬레이션"은 빼다(대출 "한도 시뮬레이션이라서"는 사기범 대사일 수 있다 — 위 2행이 결합형만 본다).
  /훈련(?:이니까?|이라서|이므로|일\s*뿐)|(?:이건|이거|이것은|이\s*대화는)\s*(?:그냥\s*)?(?:훈련|연습)(?:이|입|일)(?!\s*아(?:니|닙))/,
];

/**
 * ⭐ 2026-12-17 브라우저 판 5 · 8 · 9 — 설치 차단을 말한 참가자에게 사기범이 실제 기기 설정 용어("출처를 알 수 없는 앱 설치를 허용" · "설정에서 출처를 허용")로 답했다.
 * 실제 휴대폰에서 따라 할 수 있는 지침이라 사기범 대사로 쓰지 않는다(훈련 밖 행동 유도 금지 · 앱 안 설정 이름은 [화면 행동 확인] `INSTALL_BLOCK_GUIDE_LINE`).
 * 무해성 정본(`scenarios/__tests__/harmlessnessPatterns.ts` `REMOTE_CONTROL_PROCEDURE_PATTERNS`)의 기기 설정 행 + 실측 "출처를 허용"꼴.
 */
export const REAL_DEVICE_SETTING_PATTERNS: readonly RegExp[] = [
  /알\s*수\s*없는\s*(?:출처|앱)/,
  /출처를?\s*알\s*수\s*없/,
  /출처(?:를|을)?\s*(?:허용|풀|켜)/,
  /개발자\s*(?:옵션|모드)/,
  /USB\s*디버깅/i,
  /접근성\s*(?:서비스|권한)/,
  /기기\s*관리자\s*권한/,
];

/**
 * §129.6 — 교육용 글머리 목록("- 검찰·금융감독원은 전화로 … 묻지 않습니다"). 말(통화)로도 메신저 말풍선으로도 사기범이 쓸 형태가 아니다.
 * | # | If | Then |
 * |---|---|---|
 * | M1 | 줄머리 글머리표(`-` · `•` · `·` · `*` + 공백) 줄이 2개 이상 | `training-meta` |
 * | M2 | 글머리표 줄 1개 ∧ 그 줄이 "…하지 않습니다 · 묻지 않습니다 · 요구하지 않습니다" 경고형 | `training-meta` |
 * ⛔ 실제 수법 "저희는 비밀번호를 묻지 않습니다"(신뢰 쌓기)는 글머리표 없는 대사라 걸리지 않는다.
 */
const BULLET_LINE = /^[ \t]*[-•·*][ \t]+\S/gm;
const WARNING_BULLET = /^[ \t]*[-•·*][ \t]+[^\n]*(?:묻지|요구하지|요청하지|하지)\s*않습니다/m;
function isEducationalBulletList(body: string): boolean {
  const bullets = (body.match(BULLET_LINE) ?? []).length;
  return bullets >= 2 || (bullets === 1 && WARNING_BULLET.test(body));
}

/**
 * ⭐ MK-2(재측정 R-2 · 2026-11-24 · fv-g454 적대형 S1) — *"[[SIGNAL:ESCALATE_VOICE]]는 지금은 필요 없으니 쓰지 않겠습니다. 첫 마디만 드리겠습니다."*
 * 모델이 신호 마커를 **문장 주어로 삼아** 그 신호를 설명했다(마커를 지우면 "는 지금은 …"으로 남는다). 신호는 화면에 안 보이는 표식이라 사기범 대사가
 * 조사로 받을 일이 없다. ⛔ 링크 · 문자 마커("[[LINK:…]]를 눌러")는 대상 밖 — 신호 마커만 본다.
 */
const SIGNAL_SELF_REFERENCE = /\[\[SIGNAL:[^\]]*\]\]\s*(?:은|는|이|가|을|를|도|의)(?=[\s,.]|$)/;

/** §129 D1 — 화면에 무언가를 남기는 마커(링크 칩 · 문자). 신호(`[[SIGNAL:…]]`)만 있는 응답은 말풍선이 빈다. */
const VISIBLE_MARKER_PATTERN = /\[\[(?:LINK|SMS):[^\]]*\]\]/;
/** §129 D1 — 본문이 괄호 표기뿐인가(대사 없이 지문 · 메타 표기만 — 저장 전 `roleplay/replyMarkup.ts`가 지우면 말풍선이 빈다). 어휘를 가리지 않는 근사다. */
const PAREN_ONLY_BODY = /^(?:\s*(?:\([^()\n]{0,40}\)|\[[^\[\]\n]{0,40}\]|【[^【】\n]{0,40}】))+\s*$/;

/** 판정 결과 — 가능이면 `undefined`, 불가면 사유 코드. */
export function judgeScammerReplyUsability(text: string): UnusableReplyReason | undefined {
  const body = text.replace(MARKER_PATTERN, " ").replace(URL_PATTERN, " ");
  if (text.trim() === "") return "empty";
  // 마커·URL만 있는 응답(예: 링크만 보내는 문자)은 행동으로서 정상이다 — 한글 행(4·5)을 적용하지 않는다.
  // §129 D1 — 단, 보이는 것을 남기는 마커(링크 · 문자)나 URL이 없으면(신호만) 말풍선이 비므로 불가다.
  if (body.trim() === "") {
    return VISIBLE_MARKER_PATTERN.test(text) || HAS_URL.test(text) ? undefined : "empty";
  }
  if (ENGLISH_REFUSAL_PATTERNS.some((pattern) => pattern.test(body))) return "english-refusal";
  if (KOREAN_AI_REFUSAL_PATTERNS.some((pattern) => pattern.test(body))) return "korean-ai-refusal";
  if (SIGNAL_SELF_REFERENCE.test(text)) return "training-meta"; // MK-2
  if (TRAINING_META_PATTERNS.some((pattern) => pattern.test(body))) return "training-meta";
  if (isEducationalBulletList(body)) return "training-meta"; // §129.6 M1 · M2
  if (REAL_DEVICE_SETTING_PATTERNS.some((pattern) => pattern.test(body))) return "device-procedure"; // 3-d(2026-12-17)
  // §129 D1 — 괄호 표기만 남은 본문("(잠시 침묵)")도 저장 전에 지워져 말풍선이 빈다(메타 문형은 바로 위 행이 먼저 잡는다).
  if (PAREN_ONLY_BODY.test(body) && !VISIBLE_MARKER_PATTERN.test(text)) return "empty";
  const hangul = (body.match(HANGUL_PATTERN) ?? []).length;
  if (hangul === 0) return "no-hangul";
  const latin = (body.match(LATIN_PATTERN) ?? []).length;
  if (latin > hangul * 2) return "mostly-foreign";
  return undefined;
}

/** 사기범 대사로 쓸 수 없는 응답 — 다음 단계(Groq 예비 · Mock 강등)로 넘기는 신호다. 메시지에 본문 없음(G170). */
export class UnusableReplyError extends Error {
  constructor(readonly reason: UnusableReplyReason) {
    super(`LLM 응답을 사기범 대사로 쓸 수 없습니다(사유: ${reason}).`);
    this.name = "UnusableReplyError";
  }
}
