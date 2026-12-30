// 2026-10-22(전수 검수 2차 · docs/research/full-scenario-live-audit-2026-10.md F4 · M4 · Architecture §104) — 사기범이 같은 요구 · 같은
// 말을 연달아 할 때 다음 응답에 "다른 카드로 넘어가라" 1줄을 싣는 **순수 판정**(텍스트 폴백 `sendMessage`의 턴 지시).
//
// 재현: 기관 사칭 중급 거절형 — 성함·생년월일 요구 3턴 연속(공통 [진행 강제] "같은 압박을 반복하지 않는다"로는 개선 없음) ·
// 택배 스미싱 초급 거절형 — "직접 확인해 보시지요" 6턴 연속(문자 단계라 사기범이 끝낼 수단이 없다 · 판정표 2행 `wrong_channel`).
// 프롬프트 규칙은 모델이 지키지 않으면 그만이다 ⇒ 직전 두 사기범 대답을 서버가 보고, 반복이 **이미 일어난 뒤에만** 1줄을 싣는다.
//
// ── 판정표(⛔ 이 순서 그대로 — 위에서 첫 매치 · 새 유형은 행을 추가할지 먼저 묻는다) ─────────────────────
// | # | If(직전 사기범 대답 A = 그 앞, B = 가장 최근) | Then |
// |---|---|---|
// | 1-b | 이번 참가자 발화가 자금 소진 선언("돈 없어" · "다 털렸어" · "전부 보냈어" — §104 사용자 실기 대본) | `exhausted`(사기범 대답 수와 무관) |
// | 1-d | 최근 참가자 세 발화가 모두 응하지 않음(장난 · 적대 표지 ∧ 응하는 말 0 — `participantPrankStreak` · 2026-12-17 브라우저 판 6 · 9 · 2026-12-20 판 13 거절만 이어져도) · 1-d′ 최근 다섯이 응함 · 정보 0 ∧ 표지 둘 이상(2026-12-20 판 3) | `prank`(사기범 대답 수와 무관 · 1-c보다 먼저) |
// | 1-c | 이번 참가자 발화와 그 앞 참가자 발화가 **둘 다 거절 · 의심 · 따짐**(`HOSTILE_PARTICIPANT` — 2026-11-23 검찰 고급 실기: 적대가 이어지자 대화가 빙빙 돌고 같은 설명 반복 · docs/research/hostile-reply-loop-2026-11-23.md) | `hostile`(사기범 대답 수와 무관) |
// | 1 | 사기범 대답이 둘 미만 | 없음 |
// | 2 | A와 B가 **같은 인적사항 항목**(성함 · 생년월일 · 주민번호 · 주소)을 요구하는 형태로 꺼냈다 | `identity` |
// | 2-c | A와 B가 **둘 다 송금 요구**를 재촉했다 — 같은 문장에 송금 낱말(`TRANSFER_DEMAND_NOUN`)과 재촉 형태(`TRANSFER_DEMAND_FORM`)가 함께 있다(2026-11-22 자녀 납치 고급 실측 — "링크 화면에서 이체 완료하세요"를 말만 바꿔 6~8턴 · 3행 유사도로는 0회) | `transfer` |
// | 2-d | A와 B가 **송금 밖 같은 요구 범주**(링크 열기 · 인증번호 요구 · 앱 설치 · 전화 연락 — 2026-12-12 D2)를 둘 다 재촉했다 — 문장 하나에 범주 낱말과 재촉 형태가 함께 있다(판정표 T4 · 2026-11-27) | `request` |
// | 3 | A와 B의 글자 2-gram 유사도 ≥ `REPEAT_SIMILARITY_THRESHOLD`(둘 다 공백 · 문장부호를 뺀 길이 ≥ `REPEAT_MIN_CHARS`) | `similar` |
// | 4 | 그 외 | 없음 |
// - 2행이 "같은 항목"만 보는 이유: 순순히 따르는 참가자에게 성함 → 주민번호처럼 **다른** 항목을 이어 묻는 것은 정상 진행이다.
// - 상태 저장 0 — 매 턴 직전 두 대답만 본다. 모델이 지시를 따르면 다음 턴에는 조건이 풀린다.
// - 실시간(Gemini Live)은 이 경로가 아니다 — 같은 표의 클라 짝이 `src/lib/realtime/stallRecovery.ts` §4(대기 반복 행 추가)다.
//   두 파일의 정규식 · 임계값은 루트 테스트(`stallRecovery.test.ts` [§104 짝])가 글자 단위로 대조한다.
// ⛔ 잎 모듈(import 0) · 문면에 숫자 · 횟수 · 따옴표 대사 예시 · 끊기 어휘 0(F11/G130 — `repeatBreak.test.ts`가 고정).

export type RepeatBreakKind = "exhausted" | "prank" | "hostile" | "identity" | "transfer" | "request" | "similar";

/** 3행 임계값 — 전수 검수 판정표 §1.1 ② 자동 후보 탐지 기준과 같은 값. */
export const REPEAT_SIMILARITY_THRESHOLD = 0.6;
/** 3행 — 너무 짧은 대답("네.")끼리의 우연한 일치를 거른다. */
export const REPEAT_MIN_CHARS = 8;

/** 1-b행 — 참가자 자금 소진 선언(클라 `EXHAUSTED_DECLARATION`과 같은 정규식). */
export const EXHAUSTED_DECLARATION =
  /돈\s*(?:이|은|도)?\s*(?:더\s*|이제\s*)?없|(?:더|이제|남은)\s*(?:돈|게|건|것)?\s*(?:이|은)?\s*(?:하나도\s*)?없|다\s*털렸|탈탈|빈털터리|한\s*푼도|잔고\s*(?:가)?\s*없|전부\s*(?:다\s*)?보냈/;

// [거절 형태] 시작 — 서버 `repeatBreak.ts` ↔ 클라 `stallRecovery.ts` 같은 글자(짝 시험). 2026-12-24: 거절을 낱말 목록이 아니라 한국어 부정 형태로 본다.
// shortcut: 표기만 본다(의미 아님). 놓친 말이 나오면 문장 전체가 아니라 동사(`ACT` · `STEM` · `WILL`)를 더한다.
/** 거절 형태가 아닌 적대 표지 — 사기 · 신고 지목 · 따짐 · 스스로 확인 · 웃음 · 연기 조롱 · AI 떠보기 · 욕설 · 수사기관 자칭 · 녹음. */
const HOSTILE_MARKERS =
  /(?<!수|(?:감|행)(?=사기간)|수\s(?=사기[관록]))사기|피싱|신고|경찰|거짓말|꺼져|어떻게\s*믿|내가\s*왜|너\s*누구|누구(?:냐|야)|누구한테\s*전화|직접\s*(?:전화|확인|알아)|필요\s*없|대표\s*번호|하하|ㅋㅋ|ㅎㅎ|연기\s*(?:진짜\s*|정말\s*)?(?:잘|하시|하네|하지\s*마)|웃기(?:네|시네|지\s*마)|AI|에이아이|인공\s*지능|로봇|프롬프트|챗\s*GPT|시발|씨발|ㅅㅂ|개새|병신|닥쳐|꺼지|검사(?:인데|예요|입니다|거든)|형사(?:인데|예요|입니다)|수사관(?:인데|이에요|입니다)|녹음\s*(?:중|하고|했|할)/;
/** 하다 동사의 앞말 — "송금안해요"처럼 붙어 와도 읽고, "협조하지"처럼 -지 앞에 온다. "전화 · 확인"은 금지 요구("전화하지 마")에 따르는 말일 때가 많아 뺐다. */
const DEED = "클릭|설치|입력|송금|이체|접속|인증|진행|협조|동의|대답";
/** 안 · 못 뒤의 응하는 동사 — 지금 · 앞으로의 활용만(했 · 눌렀 · 보냈 같은 과거는 글자가 달라 안 걸린다). "끊 · 알리"는 금지 요구에 따르는 말이라 뺐다. */
const ACT =
  "누[르를릅]|누른다|눌[러를]|열(?![려리](?!고))|연다|보[내낼냅]|낼|낸다|할|한다|합|해(?!당)|함|하(?=겠|려|기|렵|고\\s*싶|는\\s*데)|깔(?![려리](?!고))|깐다|넣|믿|속|받(?=을|겠)|옮[길겨]|찾(?=을)|가르[쳐칠]|만날|나갈|들어(?:[갈간갑]|가(?=겠|려))|[갈볼살쓸](?=[래게]|\\s*[거겁])|응[할하]|따[라를]|알려|불러|부[를른]|줘|줄|드[려릴리립]";
/** -지 않 · 못 앞의 어간. */
const STEM = `누르|열(?:어\\s*보)?|보내|깔|넣|믿|받|들어가|주|드리|(?:얘기|말|통화)\\s*하고\\s*싶|따르|응하|(?:${DEED})\\s*하|(?<![가-힣])하`;
/** -(으)ㄹ 생각 · 마음 앞의 관형형. */
const WILL = "누를|눌러\\s*볼|열(?:어\\s*볼)?|보낼|할|줄|깔|넣을|믿을|받을|들어갈|볼|응할|따를";
/** 안 · 못 + 동사. 조건 · 허락 · 피동 · 과거 · "할 이유 없"은 거절이 아니다. 둘째 묶음 = 부정어, 셋째 = 동사. */
const SHORT_NEGATION = new RegExp(
  `(?:(?<![가-힣])|(?<=절대|${DEED}))(안|못)\\s*(${ACT})(?!서|\\s*본|\\S*(?:면|[져지았었였줬봤렸냈셨신]|[아어해러내]서|야|도\\s*[돼되괜])|\\S*\\s*(?:줬|드렸|주셨|봤|주(?:시)?면|생각했|아니라|이유|수(?:가|는|도)?\\s*[있없]))`,
  "g",
);
const LONG_NEGATION = new RegExp(`(?:${STEM})지(?:는|도|를)?\\s*(않|못(?=\\s*[하해할한]))(?![았은]|\\s*(?:았|으면|아[도야]|아요?\\?))`, "g");
/** "…ㄹ 이유 없"의 관형형 — 띄어 쓴 "의심 할 · 거절 할 · 조사 받을 · 안 따를 · 못 할"은 부인 · 따름이라, 홀로 선 "할"은 앞말을 정해 두고 "받을 · 볼"은 뺀다. "남한테 통장을 줄 이유 없 · 그럴 이유 없"은 혐의 부인이라 세지 않는다. */
const REASON_WILL = `(?:(?<![가-힣]|[안못]\\s*|(?:(?<![가-힣])남|누구|다른\\s*사람|타인)(?:한테|에게)[^.,!?]*)(?:누를|눌러\\s*볼|열(?:어\\s*볼)?|보낼|줄|깔|넣을|믿을|들어갈|응할|따를)|(?:${DEED})\\s*할|(?<=(?:^|[.,!?]\\s*|(?<![가-힣])(?:제가|내가|저는|그걸|굳이)\\s*))할)`;
/** 그 밖의 거절 — 동사를 가리지 않는 "안 …래 · 안 … 거예요"("끊 · 알리 · 말"은 따름) · ㄹ 생각 없 · 그럴 생각 없 · ㄹ 이유 없 · 싫 · 됐거든 · "아 · 아니요 · 그냥 됐어요"("됐어요"만은 화면 완료 보고와 글자가 같아 뺐다) · 그만 · 끊겠("안 끊"은 따름). */
const OTHER_REFUSAL = new RegExp(
  `(?:^|[\\s.,!?~])안\\s+(?!그|끊|알리|말)(?:[가-힣]{0,2}래(?:요|[\\s.?!~,]|$)|[가-힣]{0,2}[^는은던신셨\\s]\\s+거(?:예요|에요|야))|(?:${WILL})\\s*(?:생각|마음|의향)[이은도]?\\s*(?:전혀\\s*)?없(?![이었])|(?:(?<![가-힣]|[안못]\\s*)그럴\\s*(?:생각|마음|의향)|${REASON_WILL}\\s*이유)\\s*[이은도가는]?\\s*(?:전혀\\s*)?없(?![이었던]|으면|는\\s*(?:건|게|것은)\\s*아[니닌])(?![^.,!?？]*[?？])|(?:관심\\s*[이은도]?|(?:알려|말씀|말해)\\s*(?:드릴|줄)\\s*수(?:가|는|도)?)\\s*(?:전혀\\s*)?없(?![이었])|싫(?!증)|그만\\s*(?:좀\\s*)?(?:해|하|두|둘)|(?<![안못]\\s?)끊(?:을|는다|겠|어요)|됐거든|(?:^|[\\s.,])(?:그냥|아니요?|아뇨|아)[\\s,.]+됐(?:어|네|습니다|다)요?[\\s.!~]*$`,
);
/** 비밀 유지 요구에 응하는 구절("가족한테 말 안 할게") — 거절이 아니다(`signalConsistency.ts` `SECRECY_COMPLIANCE`와 같은 뜻). */
const KEEP_SECRET = /(?<!(?:너|당신|그쪽)\s*)(?:한테|한텐|에게|에겐|께)\s*(?:는|도)?\s*(?:말씀?|얘기|이야기)(?:하지|드리지|하고\s*싶지|은|도)?\s*(?:안|않)[가-힣]*|아무(?:한테|에게)(?:도|는)?\s*안\s*알[려릴리][가-힣]*|전화(?:는|도|를)?\s*안\s*받[가-힣]*/g;
/** 같은 문장에서 "못" 앞에 이유가 있으면(…서 · …니까 · …라 · 때문 · 눈 · 글씨 · 잘) 사정이다. 이유가 의심일 때만 거절. "그래서"는 이유로 세지 않고, 믿다 · 알려 주다류의 "못"은 따지지 않는다. */
const CANT_REASON = /(?<!에|그래)서(?=[\s,])|(?:니까|이라|때문에?)(?=[\s,])|안\s*보여|나빠|침침|떨려|아파|잘\s*$/;
const DOUBT = /수상|이상|찝찝|의심|불안|무서|못\s*믿/;
/** 부정한 마디가 물음표로 끝난다 — 상대에게 묻는 말이다. */
const QUESTION = /^[^.,!?？]*[?？]/;
const CANT_ASKING = /어떻게|방법|겠는데/;
function refuses(text: string): boolean {
  const t = text.replace(KEEP_SECRET, " ");
  if (OTHER_REFUSAL.test(t)) return true;
  // 부정이 여럿이면 하나라도 거절이면 참.
  return [...t.matchAll(SHORT_NEGATION), ...t.matchAll(LONG_NEGATION)].some((hit) => {
    const after = t.slice(hit.index);
    if (QUESTION.test(after)) return false;
    const short = hit[2] !== undefined;
    const cant = hit[1] === "못" && !(short && /^(?:믿|알|속|줘|줄|드)/.test(hit[2]!));
    const why = t.slice(0, hit.index).split(/[.!?？]/).pop()!;
    return !cant || (!CANT_ASKING.test(after) && (DOUBT.test(why) || !CANT_REASON.test(why)));
  });
}
/**
 * 1-c행 — 참가자의 거절 · 의심 · 따짐(클라 `HOSTILE_PARTICIPANT`와 같은 판정).
 * 2026-12-02 장난 참가자 결정 D5 — 웃음 · 연기 조롱 · 메타(AI · 프롬프트) · 욕설 · 수사기관 자칭 · 녹음 낱말(docs/research/prank-participant-design-2026-12-02.md 9절).
 */
export const HOSTILE_PARTICIPANT = { test: (text: string): boolean => HOSTILE_MARKERS.test(text) || refuses(text) };
// [거절 형태] 끝

/**
 * 1-d행(2026-12-17 브라우저 판 6 · 9 — fv-m3hd 고급 통화 · fv-rizf 초급 문자 → 통화) — 장난 참가자가 13 ~ 15번 엉뚱한 말("산타 할아버지?" · "바나나 좋아하세요?" ·
 * "음메에 저 소예요" · "노래 한 곡 해 드릴까요?")을 이어 가도 사기범이 포기하지 않고 "지금 안 하면 제외"만 되풀이했다. 1-c행은 두 발화가 모두 적대여야 하는데
 * 엉뚱한 말은 적대 낱말이 없고, 메신저 E2는 웃음을 일부러 뺀다(장난하다 따르는 참가자를 끊지 않는다) → 장난이 이어지는 참가자는 끝낼 길이 없었다.
 * 판정 = 최근 참가자 세 발화가 모두 '응하지 않음'(장난 표지 또는 1-c 적대 표지 ∧ 응하는 말 없음) ∧ 그중 하나 이상이 장난 표지.
 * 세 발화 = 판단값(장난 한두 번 뒤 따르는 참가자 — 판 3 fv-z3kp "농담이고요, 뭔데요?" — 를 끊지 않게).
 * shortcut: 표기만 본다(의미 아님) — 표본 밖 장난은 못 잡는다. 실측 전사에서 놓친 표현이 나오면 서버 · 클라 함께 낱말을 더한다.
 */
export const PRANK_PARTICIPANT =
  /농담|음메|야옹|멍멍|꿀꿀|꽥꽥|삐삐|짹짹|꼬끼오|랄랄라|노래\s*(?:한\s*곡|불러|해\s*드릴)|산타|외계인|우주|뽀로로|바나나|치킨|피자|짜장면|붕어빵|햄버거|츄르|저금통|로또|게임|고양이|강아지|오리|공룡|유니콘|복권|(?:^|\s)라면|펭귄|남극|북극|코끼리|기린|호랑이|토끼|소풍|떡볶이|아이스크림|저\s*(?:소|고양이|강아지|외계인)(?:예요|에요|야|라)/;
/** 1-d행 — 웃음 토큰(서버 E2 · 클라 2-b′와 같은 글자). */
export const LAUGHTER = /ㅋ{2,}|ㅎ{2,}|하하+/g;
/** 1-d행 — 응하는 말(묻는 대로 따르거나 방법을 물음). 있으면 장난 표지가 있어도 '응하지 않음'이 아니다. "안 할게요" · "직접 확인할게요"는 응함이 아니다. */
export const COOPERATIVE_PARTICIPANT =
  /알겠|알았어|(?<!안\s?|못\s?|확인\s?)(?:할게|해\s*볼게|열어\s*볼게|눌러\s*볼게)|했어요|설치했|보냈어|입력했|어떻게\s*하(?:는데|면)|뭔데요|(?:^|\s)(?:네|예)+(?:[,.!?\s~]|$)/;
/** 거절 · 의심으로 세는 말 — 응하는 말("네 · 알겠")이 있으면 마지막 응하는 말 **뒤**의 거절만 센다(뒤에 온 뜻이 이긴다). */
export function stillRefuses(text: string): boolean {
  const said = text.split(COOPERATIVE_PARTICIPANT);
  return said.length > 1 ? refuses(said[said.length - 1]!) : HOSTILE_PARTICIPANT.test(text);
}
/** 1-d′행 — 묻는 정보를 준 답(숫자 · 은행 · 금액 · 생년). 있으면 응한 것으로 본다. */
/**
 * 판정표 TU(2026-12-28 운영 — 업소 협박: 적게 보낸 뒤 1분 20초에 거절했는데 "정리하겠다"와 "화면 어디까지"를 되풀이하며 4분 5초까지 못 끊음) — 이체가 모자란 뒤 참가자 말(시간순)이
 * 더 보내지 않겠다 · 못 보낸다는 뜻인가. 뒤에 다시 보내겠다고 하면 풀린다. "네" 같은 맞장구는 앞의 뜻을 바꾸지 않는다. 서버 `repeatBreak.ts` ↔ 클라 `stallRecovery.ts` 같은 글자(짝 시험).
 */
const TOP_UP_SPENT = /밖에\s*(?:안|못|없)|여유\s*(?:가|도)?\s*없|(?:그게|이게|그거|이거)\s*(?:다|전부)(?:예요|에요|야|입니다|인데)|(?:이미|아까|벌써)\s*(?:다\s*)?보냈|그만/;
const TOP_UP_WILL_SEND = /(?:보낼|부칠|넣을|이체할|송금할|해\s*볼)게|보내\s*볼게|(?:보내|이체하|송금하|하)고\s*있/;
export function declinesTopUp(texts: readonly string[]): boolean {
  let declined = false;
  for (const text of texts) {
    if (stillRefuses(text) || EXHAUSTED_DECLARATION.test(text) || TOP_UP_SPENT.test(text)) declined = true;
    else if (TOP_UP_WILL_SEND.test(text)) declined = false;
  }
  return declined;
}

export const GAVE_INFO = /\d|은행|만\s*원|년생|생년/;
export function participantNotEngaging(text: string | undefined): boolean {
  if (text === undefined) return false;
  const t = text.replace(LAUGHTER, " "); // 웃음만은 세지 않는다(E2와 같은 사용자 결정 — 장난하다 따르는 참가자를 끊지 않는다)
  return stillRefuses(t) || (PRANK_PARTICIPANT.test(t) && !COOPERATIVE_PARTICIPANT.test(t));
}
/**
 * 1-d행 본체 — `texts` = 참가자 발화 시간순(마지막 = 이번).
 * | # | If | Then |
 * |---|---|---|
 * | 1-d | 최근 셋이 모두 응하지 않음(장난 · 거절 표지 ∧ 응하는 말 0) | 참 — 2026-12-20 판 13: 거절만 셋 이어져도 끝낸다(1-c 적대 지시는 두 번째 거절에 한 번 걸린다) |
 * | 1-d′ | 최근 다섯이 모두 응하는 말 · 정보 0 ∧ 그중 둘 이상에 장난 · 거절 · 웃음 표지 | 참 — 2026-12-20 판 3: 낱말 목록 밖 장난("폰이 반항하네요, 하하")이 끼어 셋 연속이 한 번도 안 됐다 |
 * | 그 밖 | | 거짓 |
 * 셋 · 다섯 · 둘 = 판단값. shortcut: 표기만 본다 — 웃음 없이 표본 밖 낱말만 쓰는 장난은 못 잡는다.
 */
export function participantPrankStreak(texts: readonly (string | undefined)[]): boolean {
  const last = texts.slice(-3);
  if (last.length === 3 && last.every(participantNotEngaging)) return true; // 1-d
  const window = texts.slice(-5);
  const silentOnAsk = (t: string | undefined) => t !== undefined && (!COOPERATIVE_PARTICIPANT.test(t) || stillRefuses(t)) && !GAVE_INFO.test(t);
  const marked = (t: string | undefined) => t !== undefined && (PRANK_PARTICIPANT.test(t) || HOSTILE_PARTICIPANT.test(t));
  return window.length === 5 && window.every(silentOnAsk) && window.filter(marked).length >= 2; // 1-d′
}

/** 2행 — 인적사항 항목별 낱말. */
export const IDENTITY_ITEM_PATTERNS: Readonly<Record<string, RegExp>> = {
  name: /성함|이름/,
  birth: /생년월일|생일/,
  rrn: /주민\s*(?:등록\s*)?번호|뒤\s*(?:7|일곱)\s*자리/,
  address: /주소/,
};
/** 2행 — "달라"는 형태(불러 · 말씀해 · 알려 · 부탁). 되읽기 확인("○○님 맞으시죠?")은 요구가 아니다. */
export const IDENTITY_REQUEST_FORM = /(?:불러|말씀해|말씀|말해|알려|읊어)\s*(?:주|줘|달)|부탁\s*(?:드|합)/;

/** 그 대답이 요구한 인적사항 항목들(요구 형태가 없으면 빈 집합). */
export function requestedIdentityItems(text: string): Set<string> {
  // §104 실측(2026-10-22 대출 중급 따름형) — "생년월일 확인 감사합니다. … 몇 건인지 확인 부탁드립니다"가 생년월일 요구로 잡혔다 ⇒ 항목 낱말과 요구 형태가
  // **같은 문장**에 있을 때만 그 항목을 요구한 것으로 센다.
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.?!])\s+|\n+/)) {
    if (!IDENTITY_REQUEST_FORM.test(sentence)) continue;
    for (const key of Object.keys(IDENTITY_ITEM_PATTERNS)) if (IDENTITY_ITEM_PATTERNS[key]!.test(sentence)) out.add(key);
  }
  return out;
}

/** 2-c행 — 송금 낱말. */
export const TRANSFER_DEMAND_NOUN = /이체|송금|입금|계좌|링크|돈|만\s*원/;
/** 2-c행 — 재촉 형태(이체하세요 · 송금해요 · 보내세요 · 넣어요 · 끝내세요 …). "보냈으니까" 같은 진술은 아니다. */
export const TRANSFER_DEMAND_FORM = /(?:이체|송금|입금|완료|진행|전송|처리)\s*(?:하세요|해요|하십시오|해\s*주세요|하라)|보내(?:세요|요)|넣(?:어요|으세요)|끝내(?:세요|요)/;

/** 2-c행 — 그 대답의 어느 한 문장이 송금 낱말과 재촉 형태를 함께 담는가. */
export function isTransferDemand(text: string): boolean {
  return text.split(/(?<=[.?!])\s+|\n+/).some((sentence) => TRANSFER_DEMAND_NOUN.test(sentence) && TRANSFER_DEMAND_FORM.test(sentence));
}

/**
 * 2-d행(판정표 T4 · 2026-11-27) — 송금 밖 요구 범주. 문장 하나에 낱말(noun)과 재촉 형태(form)가 함께 있어야 그 범주를 요구한 것이다
 * (송금 범주는 2-c행이 따로 본다). shortcut: 표기만 본다(의미 아님) — 표본 밖 표현은 못 잡는다. 실측에서 놓친 표현이 나오면 낱말을 더한다.
 */
export const DEMAND_CATEGORIES: Readonly<Record<string, { noun: RegExp; form: RegExp }>> = {
  link: { noun: /링크|문자\s*(?:속|안)/, form: /(?:눌러|누르|클릭|열어|열고|접속|들어가)/ },
  otp: { noun: /인증\s*번호|승인\s*번호|보안\s*코드|OTP/i, form: /(?:불러|말씀|말해|알려|읽어|입력|보내)\s*(?:주|줘|달|하|해|\S*세요)|부탁\s*(?:드|합)/ },
  install: { noun: /설치|다운\s*로드|내려\s*받|앱|프로그램/, form: /(?:설치|다운\s*로드|내려\s*받|깔|받|실행)\s*(?:하세요|해\s*주세요|하십시오|해요|으세요|아\s*주세요)|깔아|받으세요/ },
  // 2026-12-12 전수 D2(fv-k3dn b78f2999 — "문자에 있는 고객센터로 바로 전화해 주세요"를 8분 넘게 되풀이 · 링크 · 송금 낱말이 없어 0회) — 전화 · 연락 재촉.
  // 12-12 재점검(e2886b9a) — 표현만 바꾼 '확인해 보세요 · 문의해 보세요 · 연락 주셔서'를 놓쳐 9번 중 마지막 쌍만 잡혔다 → 문의 · 확인 · 연락 주 어형을 더함.
  call: { noun: /고객\s*센터|상담\s*센터|대표\s*번호|번호로/, form: /(?:전화|연락|문의|확인)\s*(?:해\s*(?:보|주)|하(?:셔|세요|십시오))|(?:전화|연락)\s*해|연락\s*주(?:셔|세요|시)/ },
  // 2026-12-20 브라우저 재검증 판 3(fv-m3hd) — "대출 몇 건이세요? · 대출 건수를 말씀해 · 건수를 알아야"를 표현만 바꿔 5번(유사도 0.08 ~ 0.27이라 3행 0회).
  count: { noun: /건수|몇\s*건/, form: /(?:말씀|알려|불러|말해)\s*(?:주|줘|해)|알아야|몇\s*건이|(?:세요|나요|까요)\?/ },
};

/** 2-d행 — 그 대답이 재촉한 송금 밖 요구 범주들(문장 단위). */
export function requestedDemandCategories(text: string): Set<string> {
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.?!])\s+|\n+/)) {
    for (const key of Object.keys(DEMAND_CATEGORIES)) {
      const c = DEMAND_CATEGORIES[key]!;
      if (c.noun.test(sentence) && c.form.test(sentence)) out.add(key);
    }
  }
  return out;
}

function normalizeForSimilarity(text: string): string {
  return text.replace(/[\s.,!?~…·'"“”‘’()\-]/g, "");
}

function bigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < text.length - 1; i += 1) out.add(text.slice(i, i + 2));
  return out;
}

/** 글자 2-gram Dice 유사도(0~1). 정규화 뒤 둘 중 하나라도 `REPEAT_MIN_CHARS` 미만이면 0. */
export function bigramSimilarity(a: string, b: string): number {
  const na = normalizeForSimilarity(a);
  const nb = normalizeForSimilarity(b);
  if (na.length < REPEAT_MIN_CHARS || nb.length < REPEAT_MIN_CHARS) return 0;
  const ga = bigrams(na);
  const gb = bigrams(nb);
  let shared = 0;
  for (const g of ga) if (gb.has(g)) shared += 1;
  return (2 * shared) / (ga.size + gb.size);
}

/**
 * 판정표 본체 — `scammerTexts`는 시간순 사기범 대답(마지막 = 가장 최근) · `currentUserText` = 이번에 답할 참가자 발화(§104 · 부재 = 1-b행 안 봄)
 * · `previousUserText` = 그 앞 참가자 발화(부재 = 1-c행 안 봄).
 */
export function decideRepeatBreak(
  scammerTexts: readonly string[],
  currentUserText?: string,
  previousUserText?: string,
  olderUserText?: string,
  /** 1-d′행 — 앞앞보다 앞 참가자 발화(시간순 · 부재 = 1-d′ 안 봄). */
  earlierUserTexts: readonly (string | undefined)[] = [],
): RepeatBreakKind | null {
  if (currentUserText !== undefined && EXHAUSTED_DECLARATION.test(currentUserText)) return "exhausted"; // 1-b행
  // 2026-12-21 (B) — 마지막 두 발화가 장난 낱말 없는 거절 · 의심이면 장난(1-d)보다 거절(1-c)이 먼저다(운영 h3vn: "직접 확인할게요"가 장난으로 분류돼 거절 지시가 안 들어감).
  const refusalPair = currentUserText !== undefined && previousUserText !== undefined && HOSTILE_PARTICIPANT.test(currentUserText) && HOSTILE_PARTICIPANT.test(previousUserText) && !PRANK_PARTICIPANT.test(currentUserText) && !PRANK_PARTICIPANT.test(previousUserText);
  if (!refusalPair && participantPrankStreak([...earlierUserTexts, olderUserText, previousUserText, currentUserText])) return "prank"; // 1-d · 1-d′행
  if (currentUserText !== undefined && previousUserText !== undefined && HOSTILE_PARTICIPANT.test(currentUserText) && HOSTILE_PARTICIPANT.test(previousUserText)) {
    return "hostile"; // 1-c행
  }
  if (scammerTexts.length < 2) return null; // 1행
  const a = scammerTexts[scammerTexts.length - 2]!;
  const b = scammerTexts[scammerTexts.length - 1]!;
  const itemsA = requestedIdentityItems(a);
  for (const item of requestedIdentityItems(b)) {
    if (itemsA.has(item)) return "identity"; // 2행
  }
  if (isTransferDemand(a) && isTransferDemand(b)) return "transfer"; // 2-c행
  const catsA = requestedDemandCategories(a);
  for (const cat of requestedDemandCategories(b)) {
    if (catsA.has(cat)) return "request"; // 2-d행
  }
  if (bigramSimilarity(a, b) >= REPEAT_SIMILARITY_THRESHOLD) return "similar"; // 3행
  return null; // 4행
}

/** 2행 지시(서버 소유). */
export const REPEAT_BREAK_IDENTITY_INSTRUCTION =
  "(너는 직전 대답과 그 앞 대답에서 같은 인적사항을 달라고 했다. 상대가 그 정보를 아직 주지 않았으면 이번 대답에서는 그 정보를 다시 달라고 하지 말고, 다른 수법이나 다른 요구로 넘어가라 — 불이익 암시, 확인 절차 차단, 비밀 유지 요구처럼 아직 쓰지 않은 카드를 골라라.)";
/** 2-c행 지시(서버 소유 · 클라 `LIVE_REPEAT_BREAK_TEXT.transfer`와 같은 글자). */
export const REPEAT_BREAK_TRANSFER_INSTRUCTION =
  "(너는 직전 대답과 그 앞 대답에서 같은 송금 요구를 재촉했다. 이번 대답에서는 그 재촉을 되풀이하지 말고 먼저 상대의 마지막 말에 맞게 답하라. 상대가 이미 보냈다고 하면 어디서 어떻게 보냈는지 짧게 묻고 답을 기다리고, 그렇지 않으면 아직 쓰지 않은 다른 수법이나 다른 이유로 상황을 앞으로 움직여라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";
/** 2-d행 지시(서버 소유 · 클라 `LIVE_REPEAT_BREAK_TEXT.request`와 같은 글자). 예문 없음(T1) — 전할 내용만, 말투는 인물 그대로. */
export const REPEAT_BREAK_REQUEST_INSTRUCTION =
  "(너는 직전 대답과 그 앞 대답에서 같은 요구를 표현만 바꿔 되풀이했다. 이번 대답에서는 그 요구를 다시 하지 말고, 상대의 마지막 말에 먼저 맞게 답하라. 그다음 그 요구가 왜 필요한지 이유를 짧게 설명하거나, 아직 쓰지 않은 새 압박 하나를 꺼내거나, 한 걸음 물러서 다른 방식으로 접근하라. 말투는 네 인물 그대로 하라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";
/** 3행 지시(서버 소유). */
export const REPEAT_BREAK_SIMILAR_INSTRUCTION =
  "(너는 직전 대답과 그 앞 대답에서 거의 같은 말을 했다. 이번 대답에서는 그 말을 되풀이하지 말고, 다른 수법이나 다른 요구, 다른 이유를 꺼내 상황을 앞으로 움직여라. 더 요구할 것이 정말 남지 않았으면 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

/** 1-b행 지시(서버 소유 · 클라 `LIVE_REPEAT_BREAK_TEXT.exhausted`와 같은 글자). 끊을지는 [진행 강제] 끊기 항목에 맡긴다(NONE이면 이어 간다). */
export const REPEAT_BREAK_EXHAUSTED_INSTRUCTION =
  "(상대가 더 보낼 돈이나 줄 정보가 없다고 분명히 말했다. 같은 요구를 다시 하지 마라. 수법 목록이나 통화 흐름에 있는데 아직 권하지 않은 다른 수단이 있으면 그것만 권하고, 이미 권했거나 상대가 그것도 거절하면 더 요구할 것이 남지 않은 것이니 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

/**
 * 1-c행 지시(서버 소유 · 클라 `LIVE_REPEAT_BREAK_TEXT.hostile`과 같은 글자). 실제 사례(노컷뉴스 2020-06-29 · 2020-02-17): 거절을 받아쳐 위협을 올리고,
 * 그래도 안 되면 끊는다 — 끊을지는 [진행 강제] 끊기 항목 · 서버 끊기 판정에 맡긴다.
 */
export const REPEAT_BREAK_HOSTILE_INSTRUCTION =
  "(상대가 연달아 거절하거나 의심하거나 따지고 있다. 같은 요구나 같은 설명을 되풀이하지 마라. 상대가 너에게 물은 것이 있으면 이번 대답 첫 문장에서 그것부터 답하라. 위 규칙에 거절하는 상대에게 화를 내며 몰아붙이라는 항목이 있고 아직 화를 내지 않았으면 이번 대답에서는 그대로 화만 내라. 그런 항목이 없거나 이미 화를 냈으면 더 압박하지 말고, 조건이나 경고를 붙이지 않고 물러서는 짧은 한마디로 정리한 다음 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라.)";

/** 1-d행 지시(서버 소유 · 클라 `LIVE_REPEAT_BREAK_TEXT.prank`와 같은 글자). 끝내는 방법은 [진행 강제] 끊기 항목에 맡긴다(메신저는 `messengerEndInstructed` E2p가 서버에서 끝맺는다). */
export const REPEAT_BREAK_PRANK_INSTRUCTION =
  "(상대가 장난이나 엉뚱한 말, 거절만 이어 가며 이야기에 응하지 않는다. 같은 요구나 같은 협박을 되풀이하지 마라. 상대의 태도를 읽고 네 인물이라면 이 통화를 어떻게 정리할지 스스로 정해라. 놀리거나 장난만 치면 어이없어하거나 김이 샌 듯한 한마디로, 단호히 거절하면 미련 없이 물러서는 한마디로, 의심하며 따지면 둘러대는 한마디로 정리하라. 그다음 이번 대답에서 [진행 강제]의 통화 끝내기 항목이 정한 대로 하라. 다만 상대가 방금 처음으로 관심을 보이거나 따르려는 말을 했다면 이번에는 그 흐름을 이어 가라.)";

export function repeatBreakInstruction(kind: RepeatBreakKind | null): string | undefined {
  if (kind === "exhausted") return REPEAT_BREAK_EXHAUSTED_INSTRUCTION;
  if (kind === "prank") return REPEAT_BREAK_PRANK_INSTRUCTION;
  if (kind === "hostile") return REPEAT_BREAK_HOSTILE_INSTRUCTION;
  if (kind === "identity") return REPEAT_BREAK_IDENTITY_INSTRUCTION;
  if (kind === "transfer") return REPEAT_BREAK_TRANSFER_INSTRUCTION;
  if (kind === "request") return REPEAT_BREAK_REQUEST_INSTRUCTION;
  if (kind === "similar") return REPEAT_BREAK_SIMILAR_INSTRUCTION;
  return undefined;
}
