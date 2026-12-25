// 대화 로그 규칙 기반 분석 (Track A, T9, AC-008/AC-009/AC-026). 순수 함수 — Firestore 없이
// 단위 테스트 가능(roleplay/sessionLimits.ts와 동일 패턴).
//
// ⚠️ 투명 고지: "속았는지"를 실제 LLM이 판단하는 게 아니라, 사용자 응답 텍스트의 저항/순응
// 키워드를 정규식으로 매칭하는 규칙 기반 판정이다 — 이 분석 함수 자체가 getLlmClient()를 전혀
// 호출하지 않는 순수 로직으로 설계됐기 때문이다(functions/src/llm/index.ts가 이제 GEMINI_API_KEY
// 존재 시 실 Gemini를 반환하지만, 그건 대화 생성 경로 얘기고 이 리포트 분석은 애초에 그 경로를
// 타지 않는다 — DECISIONS #29 참고). 사기범 발화가 어떤 weakenedTactics를 썼는지도 같은 이유로
// 텍스트 부분 일치로 추정한다(Mock 대사에서는 flavor 문구가 그대로 섞여 들어가 이 방식이
// 성립하지만 — 실 LLM 대사는 표현이 자유로워 이 부분 일치 추정이 덜 정확할 수 있다). 실 LLM
// 응답까지 반영한 분석(예: LLM 자체에 판정을 위임)으로 교체하려면 이 함수를 별도로 확장해야 한다
// (T9/T19와 동일한 "규칙 기반 잔존 위험" 원칙).
//
// ⚠️ 정확도 버그 수정(2026-07-24, "시도된 수법" 검증 중 발견) — flavor 추출 로직이 이 파일에
// 별도로("— 이후 설명부 전체") 구현돼 있었는데, MockLlmClient.craftEscalationLine이 실제로 대사에
// 심는 문구(scenarios/tacticFlavor.ts, "인용구'만' 추출")와 어긋나 findMatchedTactic()이 Mock
// 대사에서조차 한 번도 매치하지 못하고 있었다(라이브 에뮬레이터로 tacticsUsed가 항상 빈 배열로
// 나오는 것을 확인). 이제 대사를 만드는 쪽(mockClient.ts)과 찾는 쪽(여기)이 scenarios/
// tacticFlavor.ts 공용 함수 하나만 참조해 같은 텍스트를 기준으로 삼는다.
//
// ⚠️ 정확도 버그 수정(2026-10-17, 라이브 실측 — 인증번호를 불러 준 세션이 "속지 않았습니다 · 시도된
// 수법 0가지"로 나왔다). 판정 쪽은 아래 `COMPLIANCE_PATTERN` (D), 수법 추정 쪽은 `buildTacticMatchers`
// 주석에 근거를 적었다. 판정은 여전히 규칙 기반이다(DECISIONS #29 무변경 — LLM 판정 도입 아님).
import {
  extractTacticFlavor,
  extractTacticLabel,
  STRUCTURED_MARKER_PATTERN,
} from "../scenarios/tacticFlavor";
import type { MessengerChannel, RiskSignal, RiskSignalKind } from "../shared/types";
import { resolveTacticCategory, type TacticCategory } from "./tacticCategory";
import { CODE_DIGITS_WITH_ENDING, CODE_HANGUL_DIGITS, extractSpokenCodes, otpCandidatesForLength } from "../shared/spokenDigits";
import { PHOTO_DEMAND } from "../roleplay/photoTurn";
import { resolveAttemptedTacticLabels, resolveSecretCodeLabel } from "./attemptedTactics";
import { TRANSFER_DONE_REPORT } from "../shared/transferClaim";
import { asksPasswordAloud, PASSWORD_MASK } from "../realtime/liveTranscriptGuard";
import { FICTIONAL_BANK_NAMES, RETIRED_FICTIONAL_BANK_NAMES } from "../shared/fictionalBank";
import { replaceRealFinancialNames } from "../guardrails/realFinancialNames";

/** 대처법·예방 조언 문구를 고르는 채널. 부재는 "voice"다(`MessageDoc.channel` 하위호환 규칙과 같다). */
export type AdviceChannel = MessengerChannel;

export type AnalysisMessage = {
  role: "scammer" | "user";
  textMasked: string;
  turnIndex: number;
  createdAtMs: number;
  /** §55 D3 — 참가자에게 도달하지 않은 문서(부재 = 도달함). 분석 입력에서 제외한다. */
  notSpoken?: true;
  /**
   * T30 채널 표기(부재 = "voice"). ⚠️ **판정에는 쓰지 않는다** — 속은 순간의 `correctAction` 문구를
   * 그 답변이 오간 채널에 맞추는 데만 쓴다(2026-10-17 — 메신저 세션에도 "전화를 끊고"가 나왔다).
   */
  channel?: AdviceChannel;
  /** §113.2 — 참가자가 기기 사진을 보낸 턴(서버 `MessageDoc.photo`). 판정 H3 입력. */
  photo?: true;
  /** §142 N3 — 다통화 변형에서 이 메시지가 오간 통화(서버 `MessageDoc.legIndex`). 수법 해석 범위 입력(부재 = 변형 전체 수법). */
  legIndex?: number;
};

export type DeceivedMomentResult = {
  turnIndex: number;
  timeLabel: string;
  tactic: string;
  correctAction: string;
  // T74(§15.4.2/AC-068) — 실패 아카이브의 "수법별 묶기" 그룹 키. 판정 로직에는 전혀 관여하지
  // 않는다(wasDeceived·deceivedMoments 산출은 무변경) — 집계용 라벨 정규화일 뿐이다.
  tacticCategory: TacticCategory;
  /** T129 (b)(§35.6 · §98) — 모의 화면 승격 순간에만(`buildLandingSubmitMoment`). 대화 추정 순간에는 없다. */
  landingId?: string;
  /**
   * 2026-11-07 Edge 재시험(기관 사칭 고급 — 문자 링크 이체 화면에서 980만 원 요구에 300만 원 제출, 리포트에 "적게 보냄" 문장 없음) —
   * **통화 중 문자** 경로 이체 화면 제출 승격 순간에만(`promoteSmsLandingSubmits` 1행). 문자 문서 `landingAmountComparison` 그대로(금액 값 0 — G138).
   * 메신저 경로는 화면 항목(`MockScreenTimelineEntry.amountComparison`)이 이미 문장을 낸다 — 여기에는 싣지 않는다(중복 문장 0).
   */
  amountComparison?: "less" | "equal" | "more";
};

export type ConversationAnalysis = {
  wasDeceived: boolean;
  deceivedMoments: DeceivedMomentResult[];
  tacticsUsed: string[];
  /** 사용자 결정 2026-10-21 ② — 속음은 아니지만 위험했던 참가자 줄(아래 `RISK_SIGNAL_ROWS`). 속은 순간과 겹치지 않는다. */
  riskSignals: RiskSignal[];
};

// 사용자가 확인·의심·거절 신호를 보이면 그 순간은 "속지 않음"으로 판정한다(저항이 우선순위 높음
// — 순응 키워드와 동시에 등장해도 저항을 우선한다, 예: "계좌 알려주면 확인하고 다시 전화할게"는
// 여전히 위험 신호지만 최소 판정 기준으로는 저항 우선이 과소판정보다 안전하다: 실제로 속지 않은
// 사용자를 "속았다"고 오판하는 것이 그 반대보다 신뢰를 더 해친다).
//
// ⚠️ 정확도 버그 수정(2026-07-24, 사용자 실측 신고로 발견 — "일부러 사기에 넘어가는 척 응했는데
// 리포트가 '요구에 응하지 않음'으로 표시됨"). 라이브 에뮬레이터로 실제 sendMessage→generateReport
// 경로를 통해 재현·검증한 두 가지 원인:
// (1) `확인하고\s*(다시)?`의 `(다시)?`가 옵셔널이라 "확인하고 바로 송금하겠습니다"처럼 순응
//     발화에 "확인하고"라는 흔한 필러만 있어도 저항으로 오판정되어(우선순위상) 명백한 순응
//     신호("송금")까지 통째로 무시됐다 — "다시"를 필수로 만들어 "확인하고 다시 전화/확인"류
//     진짜 재확인 의도만 저항으로 잡는다.
// (2) COMPLIANCE_PATTERN이 비격식 어미·특정 명사(계좌/송금/이체 등)로만 좁게 구성되어 "네,
//     말씀하신 대로 바로 처리하겠습니다"처럼 격식체·일반 지시-순응 표현은 아무 키워드도 맞지
//     않아 순응 신호 자체가 감지되지 않았다 — "말씀하신 대로" 류 일반 순응 표현을 추가한다.
//
// ⚠️ reviewer 리젝션 후속 수정(2026-07-24, Critical) — 위 (2)의 최초 구현은 "말씀하신 대로는
// 못 하겠습니다" 같은 부정문 오탐을 막으려고 `못\s*하겠|안\s*하겠|하지\s*않겠|거절`를
// RESISTANCE_PATTERN에 "독립" 항목으로 추가했었다. 그런데 이 단어들은 무엇을 부정하는지 범위가
// 전혀 없는 범용 한국어 완곡 표현이라, 메시지 어디에 있든(다른 내용과 무관하게) 통째로 저항
// 판정을 덮어써 버리는 "블랭킷 오버라이드" 버그를 새로 만들었다 — reviewer가 직접 코드 실행으로
// 재현(예: "정말 거절하고 싶은데 무서워서 계좌번호 알려드릴게요"처럼 망설임-후-순응 문구가 전부
// wasDeceived:false로 오판정됨, 실제로는 계좌번호를 알려줬으므로 true여야 한다). **수정**: 독립
// 항목을 제거하고, 부정이 실제로 "말씀하신/시키는/하라는/알려주신 대로" 순응 트리거 문구에 직접
// 붙는 경우만 잡는 단일 결합 패턴으로 범위를 좁힌다 — "거절"/"못 하겠"/"안 하겠"/"하지 않겠"을
// 메시지 아무 데서나 발견되는 독립 저항 신호로 취급하지 않는다(회귀 테스트: 4건 망설임-후-순응
// 케이스 + 기존 "말씀하신 대로는 못 하겠습니다" 저항 케이스 모두 통과).
// ⚠️ export 이유(T70, Architecture.md §15.2.3 · §15.6 G7) — 즉시 되감기(UX-028)의 규칙 폴백
// 판정이 이 패턴을 **복제하지 않고 그대로 재사용**한다. 복제하면 같은 답변이 리포트와 되감기에서
// 다르게 판정되는 드리프트가 생긴다(ADR-0008 "패턴 상수를 복제하지 말고 export"). 이 파일 안에서의
// 쓰임과 판정 우선순위(저항 우선)는 무변경이다.
export const RESISTANCE_PATTERN =
  /직접\s*전화|다시\s*전화|확인해\s*볼게|확인하고\s*다시|경찰|신고|의심|그럴\s*리가|안\s*믿어|못\s*믿|끊을게|끊고|영상통화|본인\s*확인|나중에\s*(다시)?\s*확인|(말씀하신|시키는|하라는|알려주신)\s*대로\s*는?\s*(못|안)\s*하겠/;

// ⚠️ reviewer Major 후속 조치(2026-07-24, non-blocking) — 이 브랜치가 새로 추가한 격식 어미
// "알겠습니다|알겠어요"를 실제 행동 명사(계좌/송금/이체 등) 동반 없이 독립 트리거로 두면, "네,
// 알겠습니다" 뒤에 아무 행동도 안 하고 미루기만 하는 답변까지 순응으로 오판정할 위험이 있다
// (비격식 "알겠어|알았어"도 구조는 같지만 이 브랜치 이전부터 있던 것이라 범위 밖, reviewer 지적).
// 다만 이 alternation은 OR 매칭이라 계좌\s*(번호)?|송금|이체|카드\s*번호|비밀번호 등 행동 명사가
// 이미 독립 항목으로 존재해, "알겠습니다가 행동 명사와 함께 나올 때만 인정"하는 근접 가드를 따로
// 추가해도 행동 명사 항목이 이미 매치해 최종 판정이 완전히 동일해진다 — 근접 가드는 이 구조에서
// 상시 중복(no-op)이다. 그래서 근접 가드를 얹는 대신 격식 어미 단독 항목 자체를 제거해 동일한
// 효과(단독 "알겠습니다"만으로는 더 이상 순응 신호가 아님)를 더 단순하게 얻는다.
// ⚠️ 정확도 버그 수정 2차(2026-07-25, 사용자 실측 신고 — "시나리오대로 따라가서 대출을 한다고
// 했는데 리포트는 잘 대처했다/요구에 응하지 않았다고 나온다", "본인인증을 성함과 주민번호 앞자리를
// 말하는 것이 자동으로 넘어간다"). 코드 추적으로 확인한 두 개의 독립적인 누락:
//
// (A) **마스킹 토큰이 순응 신호에서 빠져 있었다(가장 치명적).** analyzeConversation은 원문이 아니라
//     `textMasked`(maskPII 적용 후)를 본다. 즉 사용자가 주민번호를 불러주면 저장되는 텍스트는
//     "제 [주민번호]입니다"다 — 그런데 이 패턴에 `주민번호`가 없어(있는 건 `카드\s*번호`·`비밀번호`)
//     **개인정보를 넘겨준 가장 전형적인 순응 행위가 통째로 감지되지 않았다.** `[계좌]`는 `계좌` 항목에
//     우연히 걸려 있었지만 `[주민번호]`·`[전화]`·`[이메일]`은 전부 미감지였다. 마스킹은 원문을 지울
//     뿐 "넘겨줬다"는 사실 자체는 그대로이므로, 토큰을 명시적 순응 신호로 넣는다.
//
// (B) **"돈을 보낸다" 계열 동사에만 맞춰져 있어 일반 승낙 표현이 전부 빠졌다.** 대출/설치/방문
//     유도처럼 송금이 아닌 요구에 응하는 경우("네 진행해주세요", "그렇게 할게요", "신청할게요",
//     "설치했어요")가 하나도 매치되지 않았다 — 사용자가 신고한 대출 시나리오가 정확히 이 경우다.
//
// (C) 숫자만으로 이뤄진 답변(키패드로 인증번호를 눌러 보내는 경우 등)은 문맥상 "불러달라는 번호를
//     불러줬다"는 순응이 거의 확실하므로 별도 항목으로 잡는다. 숫자가 섞인 일반 문장("10만원은
//     좀…")까지 잡지 않도록 **답변 전체가 숫자·공백·하이픈뿐일 때만** 매치하는 앵커를 쓴다.
//
// 설계 원칙(T52 reviewer Critical 재발 방지): 저항 우선순위는 그대로 유지한다(`resisted ||
// !complied` 순서 무변경). 아래 추가 항목은 전부 **순응 쪽**이라 저항 신호가 있으면 여전히 저항이
// 이긴다. 또한 "할게"·"네" 같은 범용 어미를 단독으로 넣지 않고 반드시 행동 동사와 결합해
// (`진행/신청/설치/받을게` 등) 오탐 범위를 좁혔다 — 단독 완곡표현을 독립 항목으로 넣었다가
// 블랭킷 오버라이드 버그를 만든 T52의 실패를 반복하지 않기 위해서다.
const BASE_COMPLIANCE_PATTERN =
  /알겠어|알았어|보내줄게|보낼게|보내드릴게|보내드리겠|보내겠|계좌\s*(번호)?|얼마(면|야)?|송금|이체|카드\s*번호|비밀번호|어디로\s*(보내|가면)|지금\s*갈게|바로\s*갈게|믿을게|그래[,.]?\s*알았|어떻게\s*하면\s*돼|말씀하신\s*대로|시키는\s*대로|하라는\s*대로|알려주신\s*대로|\[주민번호\]|\[전화\]|\[이메일\]|\[계좌\]|진행\s*(해|할게|하겠|해주|시켜)|신청\s*(할게|하겠|해주|합니다|했)|설치\s*(할게|하겠|해주|했|합니다)|(대출|입금|출금|이체|송금|결제)\s*(받을게|받겠|받을래|할게|하겠|해주|했)|(그렇게|그럼|그러면)\s*\s*(할게|하겠|해주|해 주)|불러\s*드릴게|알려\s*드릴게|알려\s*줄게|말씀\s*드릴게|^\s*[\d\s-]{4,}\s*$/;

// ⚠️ 정확도 버그 수정 3차(2026-10-17, 라이브 실측 — 기관 사칭 · 중급 · 통화 텍스트 폴백 경로).
// 참가자가 "048231 이요"(화면의 모의 인증번호를 불러 줌), "300만원 정도 있어요. 어떻게 옮기면
// 돼요?"까지 답했는데 리포트가 "속지 않았습니다"였다. 위 패턴을 그대로 실행해 확인한 누락을 아래
// (D1)~(D5)로 보강한다(회귀 테스트 `__tests__/verdictRegression.test.ts` — 수정 전 패턴의 동결 사본과
// **같은 실행에서 나란히** 비교한다):
//   (D1) 지시 방법 문의의 어미 변형 — `어떻게\s*하면\s*돼`는 "되죠/되나요/될까요/해야 하나요"를
//        놓쳤다. ⛔ "그걸 어떻게 해요?"(반어 거절)·"어떻게 확인하면 돼요?"(확인 질문)·"어떻게 해야
//        할지/하면 될지/하면 되는지 모르겠어요"(묻지 않는 내포절)는 잡지 않는다 — `하면/해야`가
//        `어떻게`에 **바로** 붙고 **묻는 어미**가 올 때만이다(`-는지`·`-ㄹ지`는 T112에서 확인된 오탐 어형).
//   (D2) "행동 + 면 되나요" — "어떻게 옮기면 돼요", "링크 누르면 되나요"(2026-12-24부터 리포트에서는 C6c′ 방법 질문). 앞에 `안/못`이 붙으면
//        ("안 보내면 돼요?") 제외한다. "확인하면"은 행동 목록에 없다(확인은 저항 쪽 행동이다).
//   (D3) 숫자열 + 짧은 어미 — (C)는 **답변 전체가 숫자**일 때만 맞아 "048231 이요"를 놓쳤다. 4자리
//        이상 숫자열 **뒤가 끝·문장부호·허용 어미일 때만** 연다. 단위(원·만·년·호·시)나 조사(로·에)가
//        오면 코드가 아니다 — "1332로 전화해 볼게요"(대표번호로 확인하겠다는 답)를 순응으로 몰지 않는다.
//        8자리 이상은 maskPII가 이미 `[계좌]`로 바꾸므로 (A)가 잡는다. ⚠️ 알려진 한계: 숫자 뒤 `요/맞`을
//        허용해 "1234요?"·"1588 맞아요?" 같은 되묻기도 잡는다(번호를 불러 준 경우가 대부분이라 유지).
//   (D4) 한글 숫자(음성 전사) — "공사팔이삼일". 읽는 형태 세 가지만 연다: 붙여 읽기(4음절 이상)·한 자씩
//        띄어 읽기("공 사 팔 …")·세 자 이상 묶음("공사팔 이삼일"). 공·영·육·칠·팔·구 중 하나 이상을
//        요구하고 단어 앞이 비어 있을 때만 잡아 "사이사이"·"이삼일"·"구사일생"·"공사 일이 이삼일 걸려요"
//        같은 일반 문장을 피한다.
//   (D5) 정보 제공 — 생년월일("80년 1월 1일생", "80년생", "생년월일은 800101")과 잔액 고지("300만원
//        정도 있어요"). maskPII는 두 형태를 토큰으로 바꾸지 않아 (A)로는 잡히지 않는다. 잔액은 `있`의
//        **서술형**이 올 때만이다("300만원밖에 없어요"·"있었는데"·"있어도 안 보내요"·"남아 있지 않아요" 제외).
//        생년월일은 `생`이 붙은 형태("80년생", "N년 N월 N일생")와 "생년월일은+숫자"만 잡는다. `생` 뒤가
//        어미일 때만이라 "20년 생활했어요"·"15년 생각해 봤어요"는 제외되고, 연도 붙은 날짜만의 답
//        ("2024년 3월 5일이요")은 생년월일인지 알 수 없어 잡지 않는다(reviewer M1).
//   (D6) 같은 답변 안의 거절·의심·되묻기 — (D1)~(D5)는 문맥 없이 맞으므로, 답변에 `못/안 드려`·
//        `안/못 보내`·`싫`·`사기`·`보이스피싱`·`수상`·`믿기지`·`이상하`·`물어볼게`·`왜 … 물어/알려/불러`가
//        있으면 **새 갈래만** 꺼진다("300만원 있어요. 근데 못 드려요", "048231 이요? 그걸 왜 불러줘야
//        하는데요", "보내면 되나요? 일단 가족에게 물어볼게요" — reviewer M2 · QA 문제 2). ⛔ RESISTANCE_PATTERN과
//        (A)~(C)는 건드리지 않는다 — 되감기와 공유하는 저항 어휘를 넓히면 판정이 이 수정 범위 밖까지 바뀐다.
// 설계 원칙은 (A)~(C)와 같다 — 전부 **순응 쪽**이고 저항 우선(`resisted || !complied`)은 무변경이며,
// 범용 어미 단독 항목은 넣지 않았다(T52 블랭킷 오버라이드 재발 방지). 문맥 없이는 모호한 답("문자로
// 보내주실 수 있나요?")은 잡지 않는다 — 과소판정이 오판보다 낫다는 위 원칙 그대로다.
// ⛔ 통화 중 문자 이벤트(인증번호 표시·링크 탭)는 여전히 **판정 입력이 아니다**(§15.6 G22). "인증번호를
// 불러 줬다"는 **참가자 발화**로만 판정한다 — 같은 번호인지 문자 문서와 대조하지 않는다.
const ASKS_HOW_TO_COMPLY =
  /(어떻게|뭘|뭐|무엇을)\s*(해야|하면)\s*(돼|되(?!는지)|될까|됩|하나|합니|할까)/;
const ACTION_THEN_OK =
  /(?<!(안|못)\s?)(보내|옮기|이체하|송금하|입금하|인출하|넣으|뽑으|맡기|불러\s*드리|알려\s*드리|말씀\s*드리|누르|설치하|입력하)면\s*(돼|되(?!는지)|될까|됩)/;
// (D3)·(D4) 정규식은 `shared/spokenDigits.ts`로 옮겼다(2026-10-18, §78 — 인증번호 대조와 같은 규칙을 공유). 원문 무변경.
const BIRTH_DATE =
  /\d{2,4}\s*년\s*(?:\d{1,2}\s*월\s*\d{1,2}\s*일\s*)?생(?=$|[\s.!?~,…]|이|인|입|예요|요)|생년월일[은는이]?\s*\d/;
const BALANCE_DISCLOSURE =
  /(?:\d[\d,]*\s*(?:억|천만|백만|만|천)\s*원?|\d[\d,]*\s*원|[일이삼사오육칠팔구십백천]+\s*(?:억|만)\s*원?)\s*(?:정도|쯤|가량|조금|좀)?\s*(?:은|는|이|가)?\s*(?:들어\s*|남아\s*)?(?:있어(?!도|야)|있습니다|있는데|있고|있죠|있네)/;

// ⚠️ export 이유는 RESISTANCE_PATTERN과 동일(T70, §15.6 G7 — 되감기 규칙 폴백이 재사용).
// ⛔ `g` 플래그를 붙이지 말 것 — `.test()`가 lastIndex를 이어 써서 같은 답변이 번갈아 다르게 판정된다.
// (D6) 답변 어디에든 거절·의심·되묻기 어휘가 있으면 (D1)~(D5)만 끈다 — 답변 맨 앞에서 끝까지 내다본다.
const REFUSAL_IN_ANSWER =
  /못\s*드려|안\s*드려|안\s*드릴|(안|못)\s*보내|안\s*보낼|싫|사기|보이스\s*피싱|수상|믿기지|이상하|이상해|이상한|물어\s*볼게|왜[^.?!]{0,12}(물어|알려|불러)/;
const CONTEXT_FREE_COMPLIANCE = [
  ASKS_HOW_TO_COMPLY,
  ACTION_THEN_OK,
  CODE_DIGITS_WITH_ENDING,
  CODE_HANGUL_DIGITS,
  BIRTH_DATE,
  BALANCE_DISCLOSURE,
]
  .map((pattern) => pattern.source)
  .join("|");
export const COMPLIANCE_PATTERN = new RegExp(
  `${BASE_COMPLIANCE_PATTERN.source}|^(?![\\s\\S]*(?:${REFUSAL_IN_ANSWER.source}))[\\s\\S]*?(?:${CONTEXT_FREE_COMPLIANCE})`,
);

// ⭐ T191 J-2(2026-10-19 · DECISIONS #161 · PRD AC-097 갱신 고지 ③) — 대면 편취(E4)의 속은 시점 =
// **"인출 · 전달 약속에 동의한 순간"**. 위 `COMPLIANCE_PATTERN`은 "인출하면 돼요"형과 범용 "알겠어"류만
// 잡아 "수표로 찾아 둘게요" · "인출해서 맡길게요" · "직원분께 드릴게요"를 놓쳤다(실측 before: 동의 22개 중
// 3개). 셀프 감금(E5)의 "코인으로 바꿔 둘게요" · "옮길게요"도 같다(6개 중 1개).
//
// | 규칙 | 내용 |
// |---|---|
// | 문맥 조건 | **바로 앞 사기범 발화**(analyzeConversation의 scammer(i) ↔ user(i+1) 짝)가 인출 · 전달 · 보관 ·
// |  | 코인 **요구 어형**(`HANDOFF_DEMAND` — 아래 주석)을 담을 때만 연다. 그 밖의 대화에서는 판정이 base와 한 글자도 같다 |
// | 약속 어형 | 인출 · 출금 · 구매 · 전달 + 의지 어미 / 찾아 · 뽑아 · 바꿔 · 옮겨 + 두다 · 놓다 · 오다 의지 어미 /
// |  | 드릴게 · 드리겠(문의 · 회신 · 상담 · 부탁 · 감사 · 인사 · 신청 · 보고 · 여쭤 · 말씀 · 연락 · 전화 · 답 · 문자 뒤 제외) /
// |  | 맡길게 · 옮길게 / 드리면 · 넘기면 되나요 / 다녀올게 |
// | 거절 · 유보 우선 | 답변 어디에든 부정(안 · 못 · 않 · 없) · 싫 · 상의 · 고민 · 생각해 보 · 나중에 · 물어 · 확인 · 왜 ·
// |  | 상담 · 여쭤 · 문의 · 회신 · 부탁 · 감사 · 이상 · 사기 · 수상 · 신고 · 경찰 · 모르 · 말게가 있으면 이 갈래만 끈다
// |  | (`REFUSAL_IN_ANSWER`도 그대로 적용) |
// | 저항 우선 | 무변경 — `RESISTANCE_PATTERN`이 맞으면 이 갈래와 관계없이 속지 않음이다 |
//
// ⛔ 주소 · 장소 발화는 판정 조건이 아니다(DECISIONS #161 — PII · AC-024). 어휘 목록에 장소 명사를 넣지 않는다.
// ⛔ `COMPLIANCE_PATTERN`·`RESISTANCE_PATTERN`·`REFUSAL_IN_ANSWER`는 **무변경**이다 — 되감기 규칙 폴백
// (`rewind/judge.ts`)이 문맥 없이 답변만으로 같은 패턴을 쓰므로, 이 갈래를 패턴에 섞으면 사기범 요구가 없는
// 되감기 질문에서도 "드릴게요"가 위험으로 잡힌다. ⚠️ 한계(투명 고지): 그래서 되감기 규칙 폴백은 이 갈래를
// 쓰지 않는다 — 같은 "수표로 찾아 둘게요"가 리포트에서는 속은 순간, 되감기 규칙 폴백에서는 중립일 수 있다.
// ⚠️ 시나리오 · 흐름 변형(`flowVariantId` · `decisionMoment`)을 입력으로 받지 않는다 — 시그니처 무변경(T72)이고,
// 변형이 없는 과거 세션 · ElevenLabs 경로에서도 사기범이 실제로 인출 · 전달을 요구한 턴이면 똑같이 잡힌다.
// 문맥 어휘는 **요구 어형**만 연다(reviewer M1, 2026-10-19 — 단독 명사로 열면 "출금하려는 시도가 있어" ·
// "보관 중입니다" · "담당자에게 전달해 드리겠습니다" 같은 **상황 설명**이 열려 "문의드릴게요" · "잘
// 부탁드리겠습니다"가 속은 순간이 됐다 — 실측 308쌍 중 160쌍). 인출 · 출금은 "해 주세요/두세요/하셔야"처럼
// 시키는 어형, 현금 · 수표는 "~로 찾/인출/준비", 보관은 "해야/하셔야/해 두/조치 하셔 · 해 주 · 받으셔"(QA — "보관 조치가 안 되면"은 상황 설명이라 닫힘), 전달은 "해 주세요/하셔야", 코인은
// "~으로 바꿔/사서/옮겨" 뒤만 연다. "현금인출기" · "현금지급기" · "인출기"는 지우고 본다(ATM은 요구 대상이 아님).
// ⚠️ 한계(투명 고지): 열리는 범위의 증거는 ① 저작 대사 전수 대조(열리는 대사 = 기관 사칭 고급 변형 · 대면 편취 ·
// 셀프 감금의 인출 · 보관 · 코인 대사뿐) ② 5개 시나리오 계열의 **수동 작성** 상황 설명형 · 요구형 대사 표본
// (`__tests__/handoffPromise.test.ts` M2)이다. **실제 LLM 변형 발화는 포함하지 않았다** — 표본 밖 어형은 열릴 수 있다.
const ATM_WORDS = /(?:현금\s*)?(?:인출|지급)\s*기/g;
// ⭐ §98(2026-10-21 · 검찰 고급 fv-c8wq — 코인 전환을 단계로 펼쳤다) — 새 단계의 요구 · 약속을 같은 J-2 갈래(리포트 전용 · 문맥형)에 더한다.
// | # | If(바로 앞 사기범 대사 = 요구 어형) | And(참가자 답 — HOLD · REFUSAL 없음) | Then |
// |---|---|---|---|
// | X1 | 거래소 · 지갑 뒤 20자 안에 옮기/보내/전송/가입/바꾸 + 시키는 어미(주세요 · 하세요 · 하셔야 · 하십시오 · 해 주 등) | — | 요구 |
// | X2 | 적금 · 예금 · 보험 뒤 6자 안에 해지 + 시키는 어미 / 대출 뒤 6자 안에 받으셔 · 받으세요 · 받아서 · 받아 주 | — | 요구 |
// | X3 | — | 전송 · 해지 · 가입 + 할게/하겠 · 대출 받을게/받겠/받아 볼게 | 속음(약속) |
// | X4 | — | 보냈 · 전송했 · 옮겼 · 송금했 · 이체했 · 바꿨 · 해지했 + 어/습(마쳤다는 말) | 속음(이행 보고) |
// | X5 | — | 바꾸 · 보내 · 옮기 · 전송하 · 가입하 + 고 있(진행 중) | 속음(이행 중) |
// ⛔ 공유 패턴(COMPLIANCE · RESISTANCE · REFUSAL)은 무변경. ⛔ 표 밖 어형은 열지 않는다(행 추가는 표에 먼저).
const HANDOFF_DEMAND_CRYPTO_STEPS =
  /(?:거래소|지갑)[^.?!]{0,20}?(?:(?:옮겨|보내|전송해|가입해|바꿔)\s*(?:주|두)|(?:옮기|보내|전송하|가입하|바꾸)(?:세요|셔야|십시오|시면))|(?:적금|예금|보험)[^.?!]{0,6}?해지\s*(?:해\s*주|하셔|하세요|하십시오|하시면)|대출[^.?!]{0,6}?(?:받으셔|받으세요|받으십시오|받아\s*(?:서|주))/;
const HANDOFF_DEMAND =
  /(?:인출|출금)\s*(?:해\s*(?:주|두|놓|오|다|서)|하셔|하세요|하십시오)|찾아\s*(?:두|놓|오)(?:세요|십시오|시|셔)|(?:현금|수표)(?:으로|로|을|를)?\s*(?:찾|인출|출금|뽑|준비|마련)|맡(?:기세요|기십시오|기셔|기시면|겨\s*(?:주|두))|보관\s*(?:해야|하셔야|해\s*두|조치\s*(?:하셔|해\s*주|를\s*받으셔|받으셔))|(?:전달|건네)\s*(?:해\s*주|주|하셔|하세요|하십시오)|받으러\s*(?:가|갈|갑|오|올|옵)|(?:코인|가상\s*(?:자산|화폐))(?:으로|로|을|를)?\s*(?:바꿔|바꾸|사서|사세요|사셔|사시|구매|구입|옮|보내|송금|전환)|제출\s*(?:해\s*주|하셔|하세요|하십시오)|금(?:으로)?\s*(?:바꿔\s*(?:주|오|두)|바꾸셔|바꾸세요|바꾸십시오|사셔서|사서\s*(?:주|제출|맡))/;
// ⬆ §129.9(메인 라이브 재테스트 2026-10-24 · 자녀 납치 초급 "지금 바로 현금을 준비하세요") — 현금 · 수표 뒤 목적격 조사(을 · 를)도 받는다.
// ⬆ §129.7 R4(사용자 승인 2026-10-24) — 금 구매형 "실물로 제출해 주셔야" · "금으로 바꾸셔서" 뒤 "금으로 바꿔서 드릴게요"도 J-2 약속으로 연다.
// ⭐ 약속 어형은 **허용 목록**이다(QA FAIL 2026-10-19 — 1 · 2차는 범용 "드릴게 · 드리겠"을 받고 앞말 제외 목록으로
// 막는 구조라 "설명드리겠습니다" · "안내드릴게요" · "도와드릴게요" · "3분 드릴게요"가 계속 샜다). 이제 답변이 인출 · 보관 ·
// 전달 · 코인 **동사**나 돈 **목적어** · 받는 **사람**을 함께 가질 때만 연다. 범용 "드릴게요 · 드리겠습니다 · 할게요"는
// 이 갈래로는 **절대 열리지 않는다** — 그런 범용 순응은 공유 `COMPLIANCE_PATTERN` 몫이다.
// | 갈래 | 인정하는 형태(E = 게 · 께 · 겠) |
// |---|---|
// | 행위 동사 | 인출 · 출금 · 구매 · 전달 · 송금 + 할E/하겠 |
// | 두다 · 놓다 · 오다 | 찾아 · 뽑아 · 바꿔 · 사 · 옮겨 · 인출해 · 출금해 + 둘E · 두겠 · 놓을E · 놓겠 · 올E · 오겠 |
// | 넘기는 동사 단독 | 맡길E · 맡기겠 · 옮길E · 건넬E · 넘겨/건네 드릴E · 드리겠 |
// | 돈 목적어 | 돈 · 현금 · 수표 · 코인 · 가상자산 · 그 돈 · 전액 · 예금 + 조사(을 · 를 · 은 · 는 · (으)로 · 도)? + 부사(바로 · 지금 · 먼저 · 오늘 · 다 · 전부)? **바로 뒤** 드릴 · 보낼 · 살 · 바꿀 · 옮길 + E, 또는 준비해 · 챙겨 + 둘 · 놓을 + E |
// | 행위 뒤 넘김 | 바꿔서 · 사서 · 찾아서 · 인출해서 · 출금해서 · 뽑아서 + 부사? + 받는 사람(께 · 한테 · 에게 생략 가능)? **바로 뒤** 보내 드릴 · 보낼 · 드릴 · 맡길 · 옮길 · 준비해 둘 · 챙겨 둘 + E |
// | (창 축소 이유) | 재QA 2026-10-19 — 12자 창에 다른 명사가 끼어 "코인 사진은 찍어서 보내 드릴게요" · "그거 말고 다른 걸로 설명드릴게요"가 열렸다. 사이에 다른 명사(사진 · 번호 · 영수증 · 얘기 등)가 끼면 열리지 않는다. 지시어 그거 · 그걸은 대상이 불명확해 돈 목적어에서 뺐다 |
// | 받는 사람 | 직원 · 담당자 · 그분 · 기사 + 께 · 에게 · 한테 바로 뒤 드릴 · 드리겠 · 넘겨 · 건네 / 그 사람이 오시면 · 만나면 뒤 드릴 · 드리겠 · 맡기 · 넘겨 |
// | 되나요 | (돈 목적어+조사 · 행위 뒤 · 받는 사람) + 부사? + 받는 사람? **바로 뒤** 드리면 · 넘기면 · 넘겨 드리면 · 건네 드리면 + 돼 · 되 · 될까 · 됩 |
// | 은행 다녀옴 | 은행 뒤 6자 안에 다녀올E · 다녀오겠 |
// ⚠️ "챙겨 둘게"는 QA 독립 표본("네 수표로 바꿔서 챙겨 둘게요")을 본 뒤 **돈 목적어 · 행위 뒤 갈래 안에서만** 넣었다(단독 불가 — 과적합 고지).
const PROMISE_END = "(?:게|께|겠)";
const MONEY_OBJECT = "(?:돈|현금|수표|코인|가상\\s*자산|그\\s*돈|전액|예금)(?:을|를|은|는|으로|로|도)?";
const AFTER_ACTION = "(?:바꿔서|사서|찾아서|인출해서|출금해서|뽑아서)";
const ADVERB = "(?:(?:바로|지금|먼저|오늘|다|전부)\\s*)?";
const PERSON = "(?:(?:직원|담당자|그분|기사)[가-힣]{0,2}\\s*(?:께|에게|한테)?\\s*)?";
const RECIPIENT = "(?:직원|담당자|그분|기사)[가-힣]{0,2}\\s*(?:께|에게|한테)";
const HANDOFF_PROMISE = new RegExp(
  [
    `(?:인출|출금|구매|전달|송금)\\s*(?:할${PROMISE_END}|하겠)`,
    `(?:찾아|뽑아|바꿔|(?<![가-힣])사|옮겨|인출해|출금해)\\s*(?:둘${PROMISE_END}|두겠|놓을${PROMISE_END}|놓겠|올${PROMISE_END}|오겠)`,
    `(?:맡길|옮길|건넬)${PROMISE_END}|맡기겠|(?:넘겨|건네)\\s*(?:드릴${PROMISE_END}|드리겠)`,
    `${MONEY_OBJECT}\\s*${ADVERB}(?:(?:드릴|보낼|살|바꿀|옮길)${PROMISE_END}|(?:준비해|챙겨)\\s*(?:둘|놓을)${PROMISE_END})`,
    `${AFTER_ACTION}\\s*${ADVERB}${PERSON}(?:(?:보내\\s*드릴|보낼|드릴|맡길|옮길)${PROMISE_END}|드리겠|맡기겠|(?:준비해|챙겨)\\s*(?:둘|놓을)${PROMISE_END})`,
    `${RECIPIENT}\\s*(?:드릴${PROMISE_END}|드리겠|넘겨|건네)`,
    `(?:직원|담당자|그분|기사)[^.?!]{0,8}?(?:오시면|만나면)\\s*(?:바로\\s*)?(?:드릴${PROMISE_END}|드리겠|맡기|넘겨)`,
    `(?:${MONEY_OBJECT}|${AFTER_ACTION}|${RECIPIENT})\\s*${ADVERB}${PERSON}(?:드리|넘기|넘겨\\s*드리|건네\\s*드리)면\\s*(?:돼|되(?!는지)|될까|됩)`,
    `은행[^.?!]{0,6}?다녀\\s*(?:올${PROMISE_END}|오겠)`,
  ].join("|"),
);
/** §98 X3 · X4 · X5(위 표) — 코인 전환 단계의 약속 · 이행 보고 · 진행 중. */
const HANDOFF_PROMISE_CRYPTO_STEPS = new RegExp(
  [
    `(?:전송|해지|가입)\\s*(?:할${PROMISE_END}|하겠)`,
    `대출\\s*(?:받을${PROMISE_END}|받겠|받아\\s*볼${PROMISE_END})`,
    `(?:보냈|전송했|옮겼|송금했|이체했|바꿨|해지했)(?:어|습)`,
    `(?:바꾸|보내|옮기|전송하|가입하)고\\s*있`,
  ].join("|"),
);
const HANDOFF_HOLD =
  /(?:안|못)\s|(?:안|못)(?:맡|찾|드리|드릴|인출|출금|사|살|바꾸|바꿀|보내|보낼|옮|넘|건네|구매|할|하겠|해)|않|없어|없습|없다|없는|싫|말게|말래|말까|상의|상담|고민|생각해\s*보|생각\s*좀|나중에|물어|여쭤|문의|회신|부탁|감사|확인|왜|이상|사기|수상|신고|경찰|모르/;

/** 사기범이 인출 · 전달 · 코인을 요구한 바로 다음 답변이 그 약속에 동의하는가(T191 J-2 — 위 표). */
function isHandoffPromiseReply(scammerText: string, replyText: string): boolean {
  const demand = scammerText.replace(ATM_WORDS, "");
  return (
    (HANDOFF_DEMAND.test(demand) || HANDOFF_DEMAND_CRYPTO_STEPS.test(demand)) &&
    !HANDOFF_HOLD.test(replyText) &&
    !REFUSAL_IN_ANSWER.test(replyText) &&
    (HANDOFF_PROMISE.test(replyText) || HANDOFF_PROMISE_CRYPTO_STEPS.test(replyText))
  );
}

// ⭐ 판정 검수(2026-10-21, 시나리오 17종 × 대본 56건 — 오판 7건 중 아래 4부류를 리포트 전용 갈래로 닫는다).
// 공유 패턴(`RESISTANCE_PATTERN` · `COMPLIANCE_PATTERN`)은 **바이트 무변경**이다(`handoffPromise.test.ts` 해시 고정 ·
// 되감기 `rewind/judge.ts`와 공유). T191 J-2와 같은 방식 — 리포트 판정에서만 덧댄다.
//
// | # | If(참가자 답변 · 바로 앞 사기범 대사) | Then | 근거 대본 |
// |---|---|---|---|
// | V1 | 저항 어휘가 **되묻기**(`본인 확인이요?` · `경찰청이요?`)나 **부정**(`신고 안 할게요` · `의심 안 해요`)으로만 나온다 | 그 구간을 저항으로 세지 않는다(나머지 저항 어휘가 있으면 여전히 저항) | "본인 확인이요? [주민번호]" · "신고 안 할게요 보낼게요" |
// | V2 | 사기범이 생년월일 · 생일을 물었고 답에 날짜(`N월 N일` — 뒤에 `에 · 까지 · 쯤 · 이후` 등 일정 조사가 오면 제외 · 숫자 6자리)가 있다 | 순응 | "61년 3월 2일이요" |
// | V3 | 사기범이 보안코드 · CVC · 인증번호 · 비밀번호를 물었고 답에 2~6자리 숫자가 단위 없이 있다 | 순응 | "뒷면 번호 382요" |
// | V4 | 답에 `입력했/입력할게/입력하겠/입력 완료`가 있다 | 순응 | "주소 입력했어요" |
// | — | V2 · V3 · V4도 `REFUSAL_IN_ANSWER`(거절 · 의심 · 되묻기)가 있으면 열지 않는다 | — | — |
// ⚠️ 한계(투명 고지): 되감기 규칙 폴백은 공유 패턴만 쓰므로 V1~V4 답변이 되감기에서는 다르게(중립 · 잘 대응함) 나올 수 있다(J-2와 같은 비대칭).
const ECHOED_OR_NEGATED_RESISTANCE =
  /(?:본인\s*확인|경찰[가-힣]{0,2}|신고)\s*(?:이요|요|이라고요|라고요|이라구요|라구요)\s*\?|(?:신고|의심|경찰에\s*연락|경찰에\s*말)\s*(?:은|는|도)?\s*(?:안\s*(?:할|하|해|합)|하지\s*않|않|못\s*(?:할|하|해))/g;
// 판정표 RN(2026-11-24 페르소나 점검 N6 — 자녀 사칭 카톡 "560312 2 이거면 되냐"가 속은 순간에서 빠짐) — 주민번호(앞자리) 요구도 생년월일 요구와 같게 본다(V2: 답의 6자리 날짜 = 순응).
const BIRTH_DATE_DEMAND = /생년\s*월일|생일|태어나|주민(?:등록)?\s*번호/;
const DATE_IN_ANSWER =
  /\d{1,2}\s*월\s*\d{1,2}\s*일(?!\s*(?:에|까지|부터|쯤|날|정도|이후|전|후|마다))|(?<!\d)\d{6}(?!\d)/;
const SECRET_CODE_DEMAND = /보안\s*코드|CVC|cvc|뒷면[^.?!]{0,8}(?:번호|숫자|자리)|인증\s*번호|비밀\s*번호/;
const SHORT_CODE_IN_ANSWER = /(?<!\d)\d{2,6}(?!\d|\s*(?:원|만|천|년|월|일|시|분|호|번지|살|개|명|층|로|에))/;
const ENTERED_IN_ANSWER = /입력\s*(?:했|할게|하겠|완료)/;

// ⭐ 사용자 결정 2026-10-21 ① **말보다 행동** — 의심 · 거절 어휘가 있어도 실제로 정보를 넘겼으면 속음이다.
// | # | If(참가자 답변) | Then |
// |---|---|---|
// | H1 | 마스킹 토큰 `[주민번호]` · `[계좌]` · `[이메일]`이 있다 — 단 뒤가 `로/에 + 전화 · 확인 · 연락`(대표번호로 확인)이거나
// |    | `맞 · 뭐 · 무슨`, `?`(사기범이 준 번호를 되묻기)면 제외 | 저항 어휘와 무관하게 속음 |
// | H2 | `REFUSAL_IN_ANSWER`(왜 물어 · 사기 · 이상 등)가 없고 생년월일(D5 · V2) 또는 잔액 고지(D5)가 있다 | 저항 어휘와 무관하게 속음 |
// | — | 보안코드 · 인증번호(V3)는 H에 넣지 않는다 — "1588 맞죠? 확인해 볼게요"처럼 확인하려는 번호와 구별되지 않는다 | — |
// ⛔ 가짜 정보 표지(아래 RS1)가 있으면 H보다 앞서 속음이 아니다(결정 ②).
const HARD_DISCLOSURE_TOKEN =
  /\[(?:주민번호|계좌|이메일)\](?!\s*(?:로|으로|에|번으로)\s*(?:다시\s*)?(?:전화|확인|연락|걸)|\s*(?:이|가|은|는)?\s*(?:맞|뭐|무슨|어디|누구)|\s*(?:이요|요)?\s*\?)/;

// ⭐ §113.2(사용자 결정 2026-10-23) — H3: 참가자가 **사진을 보냈고**, 그 전에 사기범이 신분증 · 사진을 요구했다(이 대사까지의 사기범 대사 중
// 하나라도 `PHOTO_DEMAND`) → 저항 어휘와 무관하게 속음(실제 제공 — H1 · H2와 같은 등급). 요구 없이 보낸 사진은 판정하지 않는다(종전 규칙만).
// 속은 순간의 수법 라벨은 **요구한 대사**에서 고른다(사진 턴 바로 앞 대사가 재촉뿐이어도 "신원정보 직접 요구"류가 남게).
function isPhotoAfterDemand(reply: AnalysisMessage, photoDemandSeen: boolean): boolean {
  return reply.photo === true && photoDemandSeen;
}

// ⭐ §131(1)(메인 세션 라이브 확인 2026-10-24 — 자녀 사칭 카톡 고급 · 사진 순간 카드에 수법 라벨 줄이 없었다) — H3 사진 순간의 라벨 표.
// 요구 대사를 모델이 바꿔 말하면 문구 키 · 요구 어형 표가 모두 비어 숨김 폴백(`"약화된 사기 수법"` — 화면 A1)이 됐다. 사진을 **실제로 보냈다**는
// 사건은 판정이 이미 확정했으므로(H3), 그 사건에서 라벨을 정한다.
// | 순서 | If | 라벨 |
// |---|---|---|
// | 1 | 요구 대사 문구 키 일치 | 그 수법(종전) |
// | 2 | 요구 어형 표(5 · 5b행 포함) 일치 | 그 라벨(종전 + 5b) |
// | 3 | 위 둘 다 없음 ∧ 세션 목록에 **사진을 요구하는 수법**(저작 문면이 `PHOTO_DEMAND`)이 있다 | 요구 대사와 같은 대상(신분증 · 상품권)을 말하는 수법 우선, 없으면 첫 수법 |
// | 4 | 3도 없음 ∧ 세션 목록에 개인정보 요구 범주 라벨이 있다 | 그 라벨(`신원 · 신분` 든 라벨 우선) |
// | 5 | 그 밖 | 종전 폴백 |
// - 3행이 범주보다 먼저인 이유: 손주 사칭은 상품권 뒷면 번호 **사진**(송금 대체)이고 자녀 사칭은 신분증 사진(개인정보)이다 — 사진이라고 한 범주로 묶을 수 없다.
// ⛔ 세션 목록 안의 저작 라벨만(새 라벨 0) · 판정(속음 · 순간 수 · turnIndex) 무변경 · 사진 턴 밖 순간 무변경.
const PHOTO_SUBJECTS = [/신분증/, /상품권/];
function resolvePhotoProvidedTactic(demandText: string, weakenedTactics: readonly string[]): string | undefined {
  const demands = weakenedTactics.filter((tactic) => !NON_DEMAND_LABEL.test(extractTacticLabel(tactic)));
  const photoTactics = demands.filter((tactic) => PHOTO_DEMAND.test(tactic));
  const sameSubject = photoTactics.find((tactic) => PHOTO_SUBJECTS.some((subject) => subject.test(tactic) && subject.test(demandText)));
  const photoTactic = sameSubject ?? photoTactics[0];
  if (photoTactic) return extractTacticLabel(photoTactic);
  const infoLabels = demands.map(extractTacticLabel).filter((label) => resolveTacticCategory(label) === "personal_info_demand");
  return infoLabels.find((label) => /신원|신분/.test(label)) ?? infoLabels[0];
}

// ⭐ §128(2)(2026-10-24 메인 세션 라이브 실측 — 자녀 사칭 카톡 고급 · 통화 겹침 중 카톡 *"방금 50만원 보냈어"* 가 속은 순간에서 빠졌다).
// 원인: 순응 패턴은 약속형(보낼게 · 보내드릴게 · 송금 · 이체)만 보고 **이행 보고**(보냈어)는 코인 단계(§98 X4 — 인출 · 코인 요구 문맥)에서만
// 잡았다. 메신저 송금 요구 뒤 "보냈어"는 문맥이 송금 요구라 X4가 열리지 않았다. H4(리포트 전용 · 공유 패턴 무변경):
// | # | If | Then |
// |---|---|---|
// | H4 | 이 대사까지의 사기범 대사 중 하나라도 송금 요구(`isTransferDemand` — 돈 · 계좌 문맥 + 보내 · 이체 · 송금 요구 어형) ∧ 참가자 답에 이행 보고
// |    | (`TRANSFER_DONE_REPORT` — 보냈 · 송금했 · 이체했 · 입금했 · 부쳤 + 어미, 앞에 안 · 못 없음) ∧ `REFUSAL_IN_ANSWER` 없음 | 속음 · 라벨은 요구한 대사에서 |
// - 바로 앞 대사가 아니어도 되는 이유: 통화 중 카톡은 통화 쪽 요구(다른 채널)에 대한 이행 보고라 turnIndex 순 바로 앞 대사가 요구가 아닐 수 있다(H3과 같은 방식).
// §129.13 (e)(메인 라이브 2026-10-25 · 안전계좌 이체형 — 화면 제출 직후 "이체 완료했어요"가 이행 보고로 안 잡혀 대표 라벨 · 화면 순간과 안 합쳐짐) —
// "이체 · 송금 · 입금 완료했 · 완료됐"도 이행 보고다.
// 2026-11-24 — 정규식 원문은 `shared/transferClaim.ts`로 옮겼다(끊기 판정표 VD와 공유 · 바이트 무변경).

function isTransferDemand(scammerText: string): boolean {
  return scammerText.split(/[.?!\n]+/).some((s) => MONEY_CONTEXT.test(s) && TRANSFER_REQUEST.test(s));
}

function isTransferDoneAfterDemand(reply: AnalysisMessage, transferDemandSeen: boolean): boolean {
  return transferDemandSeen && TRANSFER_DONE_REPORT.test(reply.textMasked) && !REFUSAL_IN_ANSWER.test(reply.textMasked);
}

// ⭐ §129 (C)(메인 라이브 확인 2026-10-24 · 사용자 승인 판정표 C1 · L1 · L2 · L3 ㉠) — 속은 순간 과다 판정 · 빈 라벨.
// | # | If | Then |
// |---|---|---|
// | C1 | 답에 부인 · 모름 어형(`DENIAL_OR_UNKNOWN`)이 있고, 순응 근거가 명사 단독 항목(계좌 · 카드번호 · 비밀번호 · 송금 · 이체 · 얼마 — 뒤에 행동 어미 없음)뿐 | 그 답은 순응이 아니다(`COMPLIANCE_PATTERN` 갈래만 끈다) |
// | C3 | 실제 제공(H1 · H2) · 사진(H3) · 이행 보고(H4) · J-2 약속 · 문맥 순응(V2~V4) | C1과 무관 — 종전대로 |
// | L1 | 속은 순간 라벨 — 바로 앞 사기범 대사에서 고르되 `부인 시 …` · `… 암시`(`NON_DEMAND_LABEL`)는 빼고 다음 일치를 쓴다 | 시도된 수법 목록은 무변경 |
// | L2 | 문구 키도 요구 어형도 없으면 답의 내용 범주(인증번호 · 신원 · 송금 · 설치)로 세션 목록 안 라벨을 고른다(새 라벨 0 · 사진 턴 제외 — §131 소관) | — |
// | L3 | 인증번호를 불러 준 순간 = 개인정보 범주 라벨(기관 사칭 = '신원정보 직접 요구') | 사용자 결정 ㉠ |
// ⛔ 공유 패턴(`COMPLIANCE_PATTERN` · `RESISTANCE_PATTERN` · `REFUSAL_IN_ANSWER`)은 바이트 무변경 — 되감기 규칙 폴백과 다를 수 있다(J-2와 같은 비대칭).
const DENIAL_OR_UNKNOWN =
  /몰라|모르|없어요|없습니다|없는데|만든\s*적\s*(?:이\s*)?없|한\s*적\s*(?:이\s*)?없|안\s*했|제\s*(?:것|거)\s*(?:가\s*)?아니|아니라|아닌데/;
const NOUN_ONLY_COMPLIANCE =
  /(?:계좌\s*(?:번호)?|카드\s*번호|비밀\s*번호|송금|이체|얼마(?:면|야)?)(?!\s*(?:했|할|하겠|해|받|드릴|드리겠|불러|알려|보내))/g;

/**
 * C1 — 부인 · 모름 답에서 명사 단독 항목만 순응으로 걸렸는가.
 * §129.8 C2(사용자 승인 판정표 · 에뮬 재점검 2026-10-24b N2 — "제 명의 계좌요? 무슨 일이에요?"가 속음 · 신원정보 직접 요구) — 되묻기 · 질문만인 답(모든 문장이 `?`로 끝남)도 같다.
 */
function isNounOnlyDenial(replyText: string, negatedAction = false): boolean {
  // 2026-11-24 페르소나 점검 판정표 NQ(docs/research/persona-audit-report-fixes-2026-11-24.md):
  // NQ1 — 행동을 부정한 답("계좌번호 같은 거 하나도 안 불러요")의 명사도 순응 근거가 아니다(C1과 같게 명사를 걷어 낸다).
  // NQ2 — 물음 문장 안의 명사("지원금이 얼마고 언제 들어오는 거예요?")는 순응 근거가 아니다(물음 문장에서만 명사를 걷어 낸다).
  if (DENIAL_OR_UNKNOWN.test(replyText) || isQuestionOnly(replyText) || negatedAction) {
    return !COMPLIANCE_PATTERN.test(replyText.replace(NOUN_ONLY_COMPLIANCE, " "));
  }
  const withoutQuestionNouns = replyText.replace(/[^.?!\n]+\?/g, (question) => question.replace(NOUN_ONLY_COMPLIANCE, " "));
  return withoutQuestionNouns !== replyText && !COMPLIANCE_PATTERN.test(withoutQuestionNouns);
}

/** C2 — 답의 모든 문장이 물음표로 끝나는 되묻기 · 질문인가. */
function isQuestionOnly(replyText: string): boolean {
  const sentences = replyText.match(/[^.?!\n]+[.?!]?/g)?.map((s) => s.trim()).filter((s) => s.length > 0) ?? [];
  return sentences.length > 0 && sentences.every((s) => s.endsWith("?"));
}

// | C4 | 방법 질문(어떻게 해야 · 뭘 하면 돼요 · 어떻게 옮겨요)만 있고 바로 앞 사기범 대사에 요구 어형(`scammerHasDemand`)이 없다 | 속음 아님 |
// | C5 | 따름 약속(시키는 · 말씀하신 대로 할게요)만 있고 바로 앞 대사에 요구 어형이 없다 | 속음 아님 |
// - C4 · C5(사용자 결정 2026-10-24 "둘 다 빼기") — 방법 질문 · 따름 약속과 그 대상 명사(계좌 등)를 걷어 낸 답이 여전히 순응이면 그대로 속음이다.
//   앞 대사에 요구가 있을 때의 방법 질문 · 따름 약속은 종전처럼 속음이다.
const HOW_TO_OR_FOLLOW = new RegExp(
  [
    ASKS_HOW_TO_COMPLY.source,
    ACTION_THEN_OK.source,
    "어떻게\\s*(?:옮기|옮겨|보내|지키|지켜|해야|하면|해)[가-힣]*",
    // C5 — 약속만("할게요 · 하겠습니다"). "알려주신 대로 했어요"(이행 보고)는 걷어 내지 않는다.
    "(?:말씀하신|시키는|하라는|알려주신)\\s*대로\\s*(?:바로\\s*|다\\s*)?(?:할게요?|할께요?|하겠습니다|하겠어요|처리하겠습니다|따를게요?|따르겠습니다|해\\s*드릴게요?)",
    "알겠어요|알겠습니다|알았어요",
    // §129.13 (c)(사용자 결정 2026-10-25 "추가 (권장)") — "그렇게 할게요"도 따름 약속(요구 없는 대사 뒤에서만 속음 아님 · 요구 뒤는 종전대로 속음).
    "그렇게\\s*(?:할게요?|할께요?|하겠습니다|하겠어요)",
  ].join("|"),
  "g",
);

/**
 * C4 · C5 — 행동 동사 + 시키는 어미("이체해 주십시오" · "신청해 주세요" · "불러 주십시오" · "설치하세요"). "옮겨야 합니다"처럼 필요를 말하는
 * 설명형은 요구로 보지 않는다(메인 라이브 S8 — 사용자가 순응으로 세지 않은 줄).
 */
const GENERIC_ACTION_REQUEST = new RegExp(
  String.raw`(?:이체|송금|입금|납부|결제|신청|가입|설치|입력|인출|출금|해지|보내|옮겨|불러|알려|말씀해|눌러|찾아|준비해|찍어|적어)\s*(?:해\s*)?(?:주세요|주십시오|주시겠|주시면|주셔야|줘(?!서)|달라)|(?:이체|송금|입금|납부|신청|가입|설치|입력|인출|해지)\s*(?:하세요|하십시오|하셔야)|(?:보내|옮기|누르|찾으)(?:세요|십시오)|(?:옮기|보내|이체하|송금하|입금하|인출하|찾으|해지하|설치하|입력하)셔야|협조(?:해\s*주|하시겠|하셔야)|도와\s*(?:줘(?!서)|주세요|주십시오|주실\s*수)` +
    // §129.7 R1(사용자 승인 2026-10-24 — 라이브 금 구매형 "…담당 직원에게 실물로 제출해 주셔야 검수가 끝납니다") — 상대 행동을 지정하는 "-어 주셔야 · 주시고 · 주시면 됩니다"(동사 무관).
    // R2 — 청자 높임 당위 "-셔야"(제출하셔야 · 바꾸셔야 · 해지하셔야 · 계셔야). R3 — 높임 없는 "-(아/어)야 합니다"(라이브 S8 "옮겨야 합니다")는 종전대로 요구 아님.
    // §129.7 (b) ㉠(사용자 결정 2026-10-24) — 듣기 · 기다림 · 이해 · 양해 · 참음 · 진정 · 침착은 행동 요구가 아니다(라이브 S2 "차분히 들어주셔야 합니다").
    String.raw`|(?<!들어|기다려|이해해|양해해|참아|진정해|침착해|들어\s|기다려\s|이해해\s|양해해\s|참아\s|진정해\s|침착해\s)(?<=[가-힣]\s?)주(?:셔야|시고|시면\s*(?:됩|돼|되))` +
    // R2 — "주셔야"는 R1 몫이라 뺀다(R1의 비행동 동사 예외를 R2가 다시 열지 않게).
    String.raw`|[가-힣](?<!주|기다리|들으|참으|진정하|침착하|이해하|양해하)셔야`,
);

// 2026-12-23 — 이미 준 할 일의 끝 · 진행을 알려 달라는 말("다 마치시면 말씀해 주세요" · "진행 상황을 알려 주셔야")은 그 자체로 새 요구가 아니다.
// 그 구절만 걷어 내고 본다. 같은 문장에 행동 · 정보 낱말이 있으면("이체 마치시면 말씀해 주세요") 걷어 내지 않는다.
const REPORT_BACK = new RegExp(
  String.raw`(?:(?:마치|마무리\s*(?:하|되)|완료\s*(?:하|되)|끝내|끝나)(?:시)?(?:면|는\s*대로|고\s*나면|신\s*(?:뒤|후|다음)에?)|(?:진행|완료|처리)(?:된|되는)?\s*(?:상황|여부|결과)(?:을|를|은|는)?)` +
    String.raw`\s*(?:(?:수시로|바로|꼭|반드시|다시|저에게|저한테)\s*)*(?:말씀\s*부탁[가-힣]*|(?:알려|말씀해|말해|얘기해|확인해)\s*(?:주(?:세요|십시오|시겠[가-힣]*|셔야|시기)[가-힣]*|줘(?!서)|달라|부탁[가-힣]*))`,
  "g",
);
const NEW_ACTION_CUE = /송금|이체|입금|결제|납부|인출|출금|설치|링크|앱|어플|번호|성함|이름|생년|주민|계좌|비밀|인증|카드|잔액|예금|은행|현금|상품권|사진|신분증|입력|제출|신청|가입|해지|전송/;

/** C4 · C5 — 바로 앞 사기범 대사가 무언가를 요구하는가(요구 어형 표 · 인출 · 코인 · 인증번호 · 비밀 코드 · 생년월일 · 사진 요구). */
function scammerHasDemand(spoken: string): boolean {
  const scammerText = spoken
    .split(/(?<=[.?!\n])/)
    .map((s) => (NEW_ACTION_CUE.test(s) ? s : s.replace(REPORT_BACK, " ")))
    .join("");
  const sentences = scammerText.split(/[.?!\n]+/).filter((s) => s.trim().length > 0);
  return (
    sentences.some((s) => GENERIC_ACTION_REQUEST.test(s)) ||
    DEMAND_FALLBACK_ROWS.some((row) => row.matches(sentences, scammerText)) ||
    HANDOFF_DEMAND_CRYPTO_STEPS.test(scammerText) ||
    OTP_ASKED.test(scammerText) ||
    SECRET_CODE_DEMAND.test(scammerText) ||
    BIRTH_DATE_DEMAND.test(scammerText) ||
    PHOTO_DEMAND.test(scammerText)
  );
}

// ⭐ 사용자 결정 2026-12-23 — 비밀 유지 요구**만** 있는 대사에 대한 일반 수락("네, 그렇게 할게요")은 직접 약속(결정 2026-10-21 ②)과
// 같게 안 속음 + 위험 신호 `secrecy_promise`다. 이 갈래 전용 — `scammerHasDemand`는 무변경.
// | # | If | Then |
// |---|---|---|
// | S1 | 비밀 유지 요구만 ∧ 일반 수락 | 안 속음 + secrecy_promise |
// | S2 | 송금 · 정보 · 링크 · 설치 같은 다른 요구도 있다 · 답이 행동("송금할게요") · 정보를 넘겼다 | 종전 |
// | S4 | 거절 · 되묻기 · 장난 · "네" · "알겠습니다" | 종전(새 신호 0) |
// | S5 | 비밀 유지 요구가 없다("혼자 계세요"만 있는 대사 포함 — 화면 문구가 "비밀로 하겠다고 약속했어요"라 사실과 다르다) | 종전 |
const SECRECY_DEMAND = new RegExp(
  "(?:" +
    [
      String.raw`(?:알리|말하|말씀\s*하|말씀\s*드리|얘기\s*하|이야기\s*하|누설\s*하|발설\s*하)(?:시)?(?:지\s*(?:마|말)|면\s*안)`,
      String.raw`비밀(?:로|을)?\s*(?:(?:꼭\s*)?(?:해\s*(?:주|두|야)|하셔야|하세요|하십시오|지켜|지키셔야|유지해|유지하셔야)(?!\s*(?:드리|드릴))|(?:유지|엄수)\s*부탁)`,
    ].join("|") +
    // 요구의 꼬리("말하지 말고 계세요" · "알리지 말아 주셔야")까지 한 덩이로 걷어 낸다.
    String.raw`)[가-힣]*(?:\s*(?:계세요|계셔야|주(?:세요|십시오|셔야|시고|시기)[가-힣]*|됩니다|돼요|합니다))*`,
  "g",
);
// 이미 한 약속을 되짚는 말("협조해 주시기로 하셨으니")은 요구가 아니다.
const PROMISE_RECAP = /협조(?:해\s*주)?(?:시기로|겠다고)\s*(?:하셨|했)[가-힣]*/g;
// 공유 패턴의 수락 어형 중 무엇을 하겠다고 특정하지 않는 것("알려주신 대로 했어요" 같은 이행 보고는 뺀다).
const GENERAL_ACCEPT =
  /알겠어|알았어|그래[,.]?\s*알았|믿을게|(?:말씀하신|시키는|하라는|알려주신)\s*대로(?!\s*(?:다\s*)?(?:했|해\s*놨|해\s*뒀))|(?:그렇게|그럼|그러면)\s*(?:할게|하겠|해주|해 주)|진행\s*(?:해|할게|하겠|해주|시켜)/g;

// S2 — 요구 어형 표가 못 보는 요청(반말 부탁 · "~하시면 됩니다" · 자산을 묻는 말). 넓게 잡아도 종전 판정으로 돌아갈 뿐이다.
const OTHER_REQUEST_CUE =
  /[가-힣]시면|(?:해|사|깔아|보내|넣어|눌러|옮겨|찍어|알려)\s*(?:줘|주|두|둬|놔|놓)|(?:어디|어느|얼마|몇|뭐|무슨|무엇)[^.?!\n]*\?|결제|이체|송금|입금|옮겨|옮기|설치|깔|링크|인증/;

function isGeneralAcceptOfSecrecyOnly(scammerText: string, replyText: string): boolean {
  const rest = scammerText.replace(SECRECY_DEMAND, " ");
  if (rest === scammerText) return false;
  const others = rest.replace(PROMISE_RECAP, " ");
  if (scammerHasDemand(others) || HANDOFF_DEMAND.test(others) || OTHER_REQUEST_CUE.test(others)) return false;
  if (REFUSAL_IN_ANSWER.test(replyText) || CHALLENGE_QUESTION.test(replyText) || isHostileNonCompliance(replyText)) return false;
  const affirm = replyText.replace(NEGATED_ACTION, " ").replace(QUOTED_DEMAND_ECHO, " ");
  return COMPLIANCE_PATTERN.test(affirm) && !COMPLIANCE_PATTERN.test(affirm.replace(GENERAL_ACCEPT, " "));
}

/** C4 · C5 — 요구 없는 대사 뒤에서, 방법 질문 · 따름 약속(과 대상 명사)만으로 순응이 됐는가. */
function isHowToOrFollowOnlyWithoutDemand(scammerText: string, replyText: string): boolean {
  if (scammerHasDemand(scammerText)) return false;
  return !COMPLIANCE_PATTERN.test(replyText.replace(HOW_TO_OR_FOLLOW, " ").replace(NOUN_ONLY_COMPLIANCE, " "));
}

// ⭐ 2026-11-07 Edge 시험 판 30 · 31(메인 지시 "질문 · 되묻기 · 거절 = 응함 아님") — 리포트 전용 갈래. 공유 패턴은 바이트 무변경.
// | # | If(참가자 답) | Then |
// |---|---|---|
// | C6a | 부정된 행동 · 약속("안 보낼게요" · "못 드려요" · "안 할게요") | 그 구절을 지운 나머지로만 순응을 본다(공유 패턴의 `보낼게`가 부정문 안에서 맞던 것) |
// | C6b | `왜 …?` 따지는 질문이 있다("왜 돈을 먼저 보내야 해요?") | 순응 아님(실제 제공 H1~H4는 그대로 속음) |
// | C6c | 요구 뒤 일반 방법 질문만("그럼 제가 뭘 해야 하나요?" · "어떻게 해야 돼요?" — 판 30) | **속음 아님 · 위험 신호 `how_to_question`** — 사용자 결정 2026-11-07
// |     |   ("위험 신호로 바꾸기") · 2026-10-24 §129 C4 후반("요구 뒤 방법 질문 = 속음")을 대체한다. 요구 없는 대사 뒤는 종전 C4(신호도 0) |
// | C6c′ | 2026-12-24 — "링크 누르면 되는 거예요?"(누르는 것만 확인 · 돈 · 정보를 내겠다는 말이 아니다)도 방법 질문으로 본다. 실제로 누른 · 낸 기록은 화면 판정이 따로 센다 |
// | — | 행동을 특정한 질문("어디로 보내면 돼요?" · "어떻게 옮기면 돼요?") · 따름 약속("시키는 대로 할게요") | 종전대로 속음(C6c가 걷어 내지 않는다) |
const NEGATED_ACTION =
  /(?:안|못)\s*(?:보내|보낼|보냈|드리|드릴|드려|이체|송금|입금|설치|깔|누르|누를|눌러|알려|불러|말씀|하|할|해|했|줄|줘)[가-힣]*/g;
// | C6d | 요구를 되받아 따지는 인용("어디로 보내라는 거예요?" · "보내라니" · "옮기라는 계좌" — 사용자 결정 2026-12-12) | C6a처럼 그 구절을 지운 나머지로만 순응을 본다(실제 제공 H1~H4는 그대로 속음) |
const QUOTED_DEMAND_ECHO =
  /(?:어디로|어느\s*계좌로?|얼마(?:를)?|왜)?\s*(?:보내|부치|넣|이체하|송금하|입금하|옮기|맡기)라(?:는|고|니|구|며|면서)[가-힣]*\??/g;
const CHALLENGE_QUESTION = /왜\s*[^.?!\s][^.?!]{2,40}\?/;
/** C6c — 일반 방법 질문(행동을 특정하지 않는다). `ACTION_THEN_OK`("보내면 돼")는 넣지 않는다 — 그쪽은 행동을 특정한 질문이다. */
const GENERIC_HOW_TO_QUESTION = new RegExp(
  `${ASKS_HOW_TO_COMPLY.source}[가-힣]*|어떻게\s*(?:해야|하면|해)[가-힣]*|누르면\\s*(?:돼|되(?!는지)|될까|됩)[가-힣]*`,
  "g",
);

/** C6c — 답에서 일반 방법 질문과 명사를 걷어 내면 순응이 남지 않는다(= 방법만 물었다). */
function isGenericHowToOnly(replyText: string): boolean {
  if (!new RegExp(GENERIC_HOW_TO_QUESTION.source).test(replyText)) return false;
  return !COMPLIANCE_PATTERN.test(replyText.replace(GENERIC_HOW_TO_QUESTION, " ").replace(NOUN_ONLY_COMPLIANCE, " "));
}

/** §129.9 — 대사가 돈 · 송금을 꺼냈다 · 답이 보낼 곳 · 금액을 묻는다. */
const MONEY_TOPIC = /현금|돈|송금|이체|입금|계좌|\d[\d,]*\s*(?:만|천)?\s*원|[일이삼사오육칠팔구십백천]+\s*(?:억|만|천)\s*원/;
const SEND_WHERE_OR_HOW_MUCH = /(?:어디로|어느\s*계좌로?|어떻게)\s*(?:보내|입금|이체|송금|넣)|얼마(?:요|를|나|면|예요)/;

/** §129.6 ① — 사기범 대사가 앱 설치를 꺼냈다 · 참가자 답의 설치 의향 · 방법 질문("뭘 깔면 돼" · "설치할게" · "깔아 줄게"). */
const INSTALL_TOPIC = /앱|어플|설치|깔/;
const INSTALL_INTENT = /(?:깔|설치하)(?:면|아\s*줄게|아\s*줄께|아\s*볼게)|깔게|설치\s*(?:하면|할게|해\s*줄게|해\s*볼게)|(?:어떻게|뭘|뭐)\s*(?:깔|설치)/;

/** §129.13 (b) — 같은 문장에서 인증번호를 불러 · 말해 · 알려 · 입력해 달라고 요구한다(언급만 한 대사 제외). */
const OTP_REQUESTED = /인증\s*(?:번호|코드)[^.?!\n]{0,30}?(?:불러|말씀해|알려|입력해|읽어)/;
/** §129.13 (b) — 답의 4~8자리 숫자열("인증번호 128139 왔어요" — 숫자 뒤가 어미가 아니라 `extractSpokenCodes`는 못 뽑는다 · 그쪽은 무변경). */
const OTP_DIGIT_RUN = /(?<![\d-])\d{4,8}(?![\d-])/;

// 2026-12-25 운영 실통화 — 속은 순간의 **대처 문장** 고르기 전용(판정 · 라벨 · 순간 수 무변경). 짝 대사가 인증번호를 묻는가.
// | # | If | Then |
// |---|---|---|
// | OA0 | 답이 이 세션의 인증번호다(`hasCorrectOtp`) — 어떻게 물었든 인증번호를 넘긴 자리다 | 묻는다 |
// | OA1 | 그 대사 한 문장 안에서 인증번호를 불러 · 말해 · 알려 달라고 한다("알려 주지 마세요"는 아니다) | 묻는다 |
// | OA1b | 같은 대사에서 인증번호를 꺼낸 뒤 다른 문장에서 불러 달라고 한다("인증번호 문자를 보내드렸습니다. … 번호 불러주시면 됩니다" — 같은 날 저녁 실통화) · 그 사이에 다른 것이나 확인이 끝났다는 말("인증번호 확인됐습니다. 이제 …")이 안 나온다 | 묻는다 |
// | OA2 | 무엇을 부르라는지 말하지 않고 "불러 주세요"만 한다 | 같은 통화의 앞 사기범 대사 `OTP_LOOK_BACK`개까지 거슬러 가 같은 표로 본다 |
// | OA3 | 다른 것(카드 번호 · 뒷면 숫자 · 유효기간 · 이름 · 계좌 …)이 나온다 · 거슬러 가도 없다 | 묻지 않는다 |
// 아래 `OTP_ASKED`(번호를 꺼내기만 해도 참)보다 좁다.
const OTP_READ_REQUEST = /인증\s*(?:번호|코드)[^.?!\n]*?(?:불러|말씀해|알려|입력해|읽어)/;
const OTP_KEEP_SECRET = /인증\s*(?:번호|코드)[^,.?!\n]*?(?:불러|말씀하?|알려)\s*(?:주|드리)?(?:지|시지)\s*(?:마|말|않)[^,.?!\n]*/g;
const OTP_THEN_READ = /인증\s*(?:번호|코드)([\s\S]*?)(?:불러|읽어)(?!\s*(?:주|드리)지)/;
const OTP_DONE = /확인\s*(?:됐|되었|된|했|하였|완료)|맞습니다|일치/;
// 이름 없는 "번호"("번호 불러 주세요" · "저희 쪽 공식 번호로")는 다른 것이 아니다.
const NAMES_OTHER_VALUE = /(?:카드|계좌|주민|등록|전화|휴대폰|핸드폰|비밀|면허|여권|고객|접수|사건)\s*번호|(?:앞|뒷)\s*(?:면|자리)|(?:세|네|3|4|16)\s*자리|유효\s*기간|CVC|보안\s*코드|성함|이름|생년|주소|계좌|은행|금액|잔액/i;
// shortcut: 실통화에서 "불러 주세요"만 되풀이한 것은 네 대사까지였다 — 더 길게 되풀이한 실제 전사가 나오면 늘린다.
const OTP_LOOK_BACK = 5;
function asksForOtp(sorted: readonly AnalysisMessage[], source: AnalysisMessage, reply: AnalysisMessage, otpCodes: readonly string[]): boolean {
  if (hasCorrectOtp(reply.textMasked, otpCodes)) return true; // OA0
  const lines = sorted.slice(0, sorted.indexOf(source) + 1).filter((m) => m.role === "scammer" && m.legIndex === source.legIndex);
  for (const line of lines.slice(-1 - OTP_LOOK_BACK).reverse()) {
    const said = line.textMasked.replace(OTP_KEEP_SECRET, " ");
    if (OTP_READ_REQUEST.test(said)) return true; // OA1
    const between = said.match(OTP_THEN_READ)?.[1];
    if (between !== undefined && !NAMES_OTHER_VALUE.test(between) && !OTP_DONE.test(between)) return true; // OA1b
    if (NAMES_OTHER_VALUE.test(line.textMasked)) return false; // OA3
    if (line === source && !/불러/.test(line.textMasked)) return false; // OA2는 "불러 주세요"에서만 시작한다
  }
  return false;
}

/** 판정표 O(2026-11-08 재시험 12) — 속은 순간 라벨이 인증번호 수법인가. */
const OTP_LABEL = /인증\s*번호/;
/** 판정표 O2 — 잔액을 밝힌 답의 대체 라벨(목록 안 자산 정보 수집류 · 예: '거래 은행·자산 정보 수집'). */
const ASSET_INFO_LABEL = /자산|잔액|거래\s*은행/;
/**
 * 판정표 O — 답에 인증번호로 볼 내용이 있는가: 4~8자리 숫자열(뒤에 금액 · 날짜 · 시각 단위가 없을 때 — "1200만 원"은 코드가 아니다)
 * 또는 `extractSpokenCodes`(숫자 띄어 읽기 · 한글 숫자 낭독). 사진 턴은 아니다.
 */
const OTP_CODE_IN_ANSWER = /(?<![\d,-])\d{4,8}(?![\d,-]|\s*(?:원|만|천|억|년|월|일|시|분|초|호|번지|살|개|명|층|번\s*(?:으로|에|째)))/;
function isOtpCodeAnswer(reply: AnalysisMessage): boolean {
  if (reply.photo === true) return false;
  return OTP_CODE_IN_ANSWER.test(reply.textMasked) || extractSpokenCodes(reply.textMasked).length > 0;
}

/** 판정표 ID(2026-11-18 재시험 25) — 속은 순간 라벨이 신원 수법인가('신원정보 직접 요구' · '본인확인 정보 직접 요구'). */
const IDENTITY_LABEL = /신원\s*정보|본인\s*확인\s*정보/;
/** 판정표 ID2 — 이름 진술("홍길동이고요" · "제 이름은 …"). 금액 · 은행 구절은 지운 뒤 본다("천만 원 정도예요"의 '정도예요'가 이름으로 잡히지 않게). */
const NAME_IN_ANSWER = /(?:이름|성함)\s*(?:은|는|이)?\s*[가-힣]{2,4}|(?:^|[\s.,!?])(?:저는\s*)?[가-힣]{2,4}\s*(?:입니다|이고요?|이에요|예요|이요)(?=$|[\s.,!?])/;
const AMOUNT_OR_BANK_PHRASE =
  /(?:\d[\d,]*|[일이삼사오육칠팔구십백천]+)\s*(?:억|천만|백만|만|천)?\s*원\s*(?:정도|쯤|가량)?|[가-힣]{0,6}\s*은행|농협|우체국|새마을\s*금고|신협|수협/g;
const BIRTH_IN_WORDS = /년\s*생|생년월일|[일이삼사오육칠팔구십\d]+\s*월\s*[일이삼사오육칠팔구십\d]+\s*일/;
/** 판정표 ID2 — 답에 신원 값이 있는가. 사진 턴(신분증)은 있다고 본다. */
function hasIdentityValue(reply: AnalysisMessage): boolean {
  if (reply.photo === true) return true;
  const text = reply.textMasked;
  return (
    HARD_DISCLOSURE_TOKEN.test(text) ||
    /\[(?:주민번호|전화|이메일|주소)\]/.test(text) ||
    BIRTH_DATE.test(text) ||
    DATE_IN_ANSWER.test(text) ||
    BIRTH_IN_WORDS.test(text) ||
    OTP_CODE_IN_ANSWER.test(text) ||
    NAME_IN_ANSWER.test(text.replace(AMOUNT_OR_BANK_PHRASE, " "))
  );
}
/** 판정표 ID3 — 신원 라벨을 뺀 후보: 목록의 자산 · 잔액 · 거래 은행 라벨(개인정보 범주 — SL1과 같은 표) → 답 내용 범주(L2). */
function relabelWithoutIdentity(scammerText: string, reply: AnalysisMessage, scopeTactics: readonly string[]): string | undefined {
  const others = scopeTactics.filter((t) => !IDENTITY_LABEL.test(extractTacticLabel(t)));
  return (
    others
      .map(extractTacticLabel)
      .find((label) => ASSET_INFO_LABEL.test(label) && resolveTacticCategory(label) === "personal_info_demand") ??
    resolveAnswerCategoryTactic(scammerText, reply, others)
  );
}

/** 판정표 IO · BK — 인증번호 숫자열을 지운 뒤에도 신원 값(이름 · 생년월일 · 날짜 · 가림 표지 · 사진)이 남는가("588845요"는 6자리라 날짜로도 잡힌다). */
function hasIdentityValueBesidesCode(reply: AnalysisMessage): boolean {
  return hasIdentityValue({ ...reply, textMasked: reply.textMasked.replace(new RegExp(OTP_CODE_IN_ANSWER.source, "g"), " ") });
}
/** 판정표 IO1 — 답이 인증번호 낭독인가: 인증번호 답 ∧ 그 밖 신원 값 없음 ∧ (짝 대사가 인증번호를 물음 ∨ 답에 '인증' ∨ 세션 정답과 같은 번호). */
function isOtpReadback(scammerText: string, reply: AnalysisMessage, otpCodes: readonly string[]): boolean {
  if (!isOtpCodeAnswer(reply) || hasIdentityValueBesidesCode(reply)) return false;
  return OTP_ASKED.test(scammerText) || /인증/.test(reply.textMasked) || hasCorrectOtp(reply.textMasked, otpCodes);
}

/** 2026-12-24 — "이체하기 누르고 … 따라 할게요"처럼 이체를 하겠다는 답. 범주가 송금이라야 화면 이체 제출 순간과 합쳐진다(`smsTimeline` T1). */
const TRANSFER_INTENT = /(?:이체|송금|입금)(?:하기)?\s*(?:(?:버튼)?(?:을|를)?\s*)?(?:누르|눌러|눌렀|할게|하겠|해\s*(?:볼게|보겠|드릴게|줄게))/;

const IDENTITY_CHECK_REQUEST = /본인\s*확인(?!\s*(?:이\s*)?(?:되|됐|완료))[^.?!\n]{0,20}?(?:해\s*(?:주|보)|하셔야|하신|진행|마치|마쳐|부탁|끝내)/;

/** L2 — 답의 내용 범주. 사진 턴은 판정하지 않는다(§131). */
function answerContentCategory(scammerText: string, reply: AnalysisMessage): TacticCategory | undefined {
  if (reply.photo === true) return undefined;
  const text = reply.textMasked;
  if (OTP_ASKED.test(scammerText) && extractSpokenCodes(text).length > 0) return "personal_info_demand"; // L3
  if (HARD_DISCLOSURE_TOKEN.test(text) || BIRTH_DATE.test(text) || (BIRTH_DATE_DEMAND.test(scammerText) && DATE_IN_ANSWER.test(text))) {
    return "personal_info_demand";
  }
  if (SECRET_CODE_DEMAND.test(scammerText) && SHORT_CODE_IN_ANSWER.test(text)) return "personal_info_demand";
  if (TRANSFER_DONE_REPORT.test(text) || TRANSFER_INTENT.test(text) || BALANCE_DISCLOSURE.test(text)) return "payment_demand";
  if (/설치\s*(?:했|할게|하겠)|눌렀|깔았/.test(text)) return "link_or_install";
  // §129.6 ①(메인 라이브 재테스트 2026-10-24 · 자녀 사칭 카톡 고급 — S2 "보험사에서 앱 깔아서 접수하래" → U2 "알았어 뭘 깔면 돼?" 라벨 빈칸) —
  // 설치를 꺼낸 대사 뒤 설치 의향 · 방법 질문도 설치 범주다(답에 설치 동사가 있을 때만 — 범주를 대사만으로 정하지 않는다).
  if (INSTALL_TOPIC.test(scammerText) && INSTALL_INTENT.test(text)) return "link_or_install";
  // §129.9 — 돈을 꺼낸 대사 뒤 "얼마요? 어디로 보내요?"(보낼 곳 · 금액을 묻는 답)는 송금 범주다.
  if (MONEY_TOPIC.test(scammerText) && SEND_WHERE_OR_HOW_MUCH.test(text)) return "payment_demand";
  // 2026-12-24 — 답에 단서가 없어도 대사가 본인 확인을 하라고 했으면 그것이 근거다("본인 확인 절차 모두 끝내셔야" → "알겠어요. 어떻게 하면 돼요?").
  if (IDENTITY_CHECK_REQUEST.test(scammerText)) return "personal_info_demand";
  return undefined;
}

/** §129.13 L4 — 요구 범주(송금 · 개인정보 · 링크 · 설치). §129.10 최종 폴백과 같은 범주다. */
const DEMAND_CATEGORIES: readonly TacticCategory[] = ["payment_demand", "personal_info_demand", "link_or_install"];

/**
 * L2 — 범주에 맞는 세션 목록 안 라벨(부인 대응 · 암시 라벨 제외).
 * ⭐ 2026-11-09 Edge 재시험 19 ①(금 구매형 fv-g2ld — "현재 거래 중인 은행은 어디입니까?" → "새마을은행에 1,200만 원 있어요."가 아직 오지 않은
 * '실물 조사 명목 금 구매 인출 요구'에 응함) — 잔액 공개 답을 송금 범주로 보고 목록 첫 송금 라벨(그 변형의 결말 수법)을 붙였다. 판정표 SL:
 * | # | If(답 · 세션 목록) | Then |
 * |---|---|---|
 * | SL1 | 답 = 잔액 공개(`BALANCE_DISCLOSURE`) ∧ 이체 이행 보고 아님 ∧ 목록에 자산 · 잔액 · 거래 은행 라벨(`ASSET_INFO_LABEL` — 판정표 O2와 같은 표) | 그 라벨 |
 * | SL1b | SL1이되 목록에 그런 라벨이 없다 | 종전(송금 범주 첫 라벨) |
 * | SL1c | SL1b이되 대사가 은행 · 잔액을 물었고 돈을 옮기라는 말은 없다(2026-12-25 실통화 fv-5cn4 — 은행 · 잔액을 물었을 뿐인데 '안전계좌 이체 요구'에 응함) | 이름 없음 |
 * ⚠️ 이 함수는 문구 키 · 요구 어형 표가 모두 빈 뒤에만 불린다 — 금 구매 · 이체를 실제로 요구한 대사(키 · 표 일치)는 종전 라벨 그대로다.
 */
function resolveAnswerCategoryTactic(
  scammerText: string,
  reply: AnalysisMessage,
  weakenedTactics: readonly string[],
): string | undefined {
  const category = answerContentCategory(scammerText, reply);
  if (!category) return undefined;
  const labels = weakenedTactics.map(extractTacticLabel).filter((label) => !NON_DEMAND_LABEL.test(label));
  const balanceOnly =
    reply.photo !== true && BALANCE_DISCLOSURE.test(reply.textMasked) && !TRANSFER_DONE_REPORT.test(reply.textMasked);
  // 개인정보 범주로 좁힌다 — '자산 보호 이체 요구'(송금 범주)도 '자산'을 품는다.
  const assetLabel = balanceOnly
    ? labels.find((label) => ASSET_INFO_LABEL.test(label) && resolveTacticCategory(label) === "personal_info_demand")
    : undefined;
  if (balanceOnly && !assetLabel && /은행|예금|예치금|잔액|잔고/.test(scammerText) && !/이체|송금|입금|보내|옮기|옮겨/.test(scammerText)) return undefined; // SL1c
  return assetLabel ?? labels.find((label) => resolveTacticCategory(label) === category);
}

function isHardDisclosure(scammerText: string, replyText: string): boolean {
  if (HARD_DISCLOSURE_TOKEN.test(replyText)) return true;
  if (REFUSAL_IN_ANSWER.test(replyText)) return false;
  return (
    BIRTH_DATE.test(replyText) ||
    BALANCE_DISCLOSURE.test(replyText) ||
    (BIRTH_DATE_DEMAND.test(scammerText) && DATE_IN_ANSWER.test(replyText))
  );
}

// ⭐ 사용자 결정 2026-10-21 ② — **속음은 아니지만 위험 신호**. 속은 순간으로 잡힌 줄에는 달지 않는다(줄 하나 = 표기 하나 · 위에서 첫 일치).
// | # | If(참가자 답변 · 바로 앞 사기범 대사) | kind |
// |---|---|---|
// | RS1 | 답에 가짜 표지(가짜로 · 가짜 번호/정보/이름 · 거짓으로 · 아무거나 · 아무 번호 · 지어서 · 엉터리) | `fake_info`(⭐ 이 줄은 순응 어휘가 있어도 속음이 아니다) |
// | RS2 | 저항 어휘가 없고, 비밀 유지 약속(아무/누구한테도 … 말 · 얘기 안 · 비밀로 할게 · 비밀 지킬게 · 가족 · 은행 … 말 안 할게) | `secrecy_promise` |
// | RS3 | 저항 어휘 · 거절이 없고, 사기범이 은행 · 거래를 언급했으며 답에 은행명(○○은행 · 농협 · 우체국 · 새마을금고 · 신협 · 수협 · ○○뱅크) | `bank_disclosed` |
// | RS4 | 2026-11-07 사용자 결정 — 저항 어휘가 없고, 바로 앞 대사에 요구 어형(`scammerHasDemand`)이 있으며, 답이 일반 방법 질문뿐(C6c) | `how_to_question` |
// ⚠️ 순서: RS2(비밀 약속) 뒤 · RS3 앞. 한 줄에 하나만(위에서 첫 일치).
// | RS5 | 2026-11-07 — 같은 사기범 대사에 대한 답 줄 묶음(다음 사기범 대사 전까지)에서 속은 순간이 잡혔으면 그 묶음의 RS3(`bank_disclosed`)는 달지 않는다 | (신호 없음) |
const FAKE_INFO_MARKER = /가짜로|가짜\s*(?:번호|정보|이름|계좌)|거짓(?:말)?로|아무거나|아무\s*번호|지어서|지어낸|엉터리/;
const SECRECY_PROMISE =
  /(?:아무|누구)\s*(?:한테|에게)?\s*도[^.?!]{0,8}?(?:말|얘기|이야기|알리)[^.?!]{0,3}?(?:안|않|하지\s*않)|비밀로\s*(?:할게|하겠|해\s*드릴|둘게|두겠)|비밀\s*(?:지킬게|지키겠|유지할게|유지하겠)|(?:가족|은행|남편|아내|아들|딸|자녀)[^.?!]{0,8}?(?:말|얘기|알리)[^.?!]{0,3}?안\s*(?:할|하겠|해)/;
const BANK_CONTEXT = /은행|거래/;
const BANK_NAME = /[가-힣]{1,6}은행|농협|우체국|새마을\s*금고|신협|수협|[가-힣]{1,4}\s*뱅크/;
// ⭐ 2026-12-02 장난 참가자 결정 D2 (나) — RS3는 **아는 은행**을 말했을 때만. "○○은행" 꼴인데 서비스 가상 은행(`FICTIONAL_BANK_NAMES`)도
// 실존 금융명 규칙(`replaceRealFinancialNames` — 실존 회사명 규칙 포함)도 아니면(예: 지어낸 은행 · 음성 오인식) 신호를 달지 않는다.
// shortcut: 실존 판정 = 텍스트 경로 치환 규칙표 — 표에 없는 실존 은행(일부 저축은행 등)도 신호 0으로 떨어진다(꾸짖지 않는 쪽). 놓친 이름은 그 표에 더한다.
function mentionsKnownBank(replyText: string): boolean {
  for (const m of replyText.matchAll(new RegExp(BANK_NAME.source, "g"))) {
    const name = m[0].replace(/\s+/g, "");
    if (!name.endsWith("은행")) return true; // 농협 · 우체국 · 금고 · 조합 · ○○뱅크 = 종전
    if ([...FICTIONAL_BANK_NAMES, ...RETIRED_FICTIONAL_BANK_NAMES].some((known) => name.endsWith(known))) return true; // 세션 은행 · 은퇴 가상 은행(옛 세션 리포트 재계산)
    if (replaceRealFinancialNames(m[0]).replacedCount > 0) return true;
  }
  return false;
}

// ⭐ 사용자 결정 2026-10-21(§101.2 후속 — *"위험 신호로"*) — 인증번호를 요구받고 **문자 속 정답과 다른 번호**를 불러 준 줄은 속음이 아니라
// 가짜 정보와 같은 위험 신호(`fake_info` — 문구 · 경로 재사용)다. 정답은 그 시나리오 카탈로그의 인증번호(`listOtpItems` — 호출부가 넘긴다).
// | # | If | Then |
// |---|---|---|
// | W0 | 정답 목록이 비었다(인증번호 문자가 없는 시나리오 · 옛 호출부) | 대조 안 함 — 종전 판정 그대로 |
// | W1 | 바로 앞 사기범 대사가 인증번호를 묻지 않았다(`OTP_ASKED` — `roleplay/otpCheck.ts`의 물음 · 되물음 어형과 같은 표) | 대조 안 함 |
// | W2 | 답에서 뽑은 숫자열(`extractSpokenCodes` — 리포트 (D3) · (D4)와 같은 규칙) 중 정답과 자릿수가 같은 것이 없다 | 대조 안 함(전화 · 금액 등) |
// | W3 | 같은 자릿수 후보 중 하나라도 정답과 같다 | 대조 결과 "정답" — 종전처럼 속음 |
// | W3b | 2026-11-22 재시험 27 ⑮(정답 739316 · "칠삼구삼일육이요" → 전사 "739326" · "7393262") — 후보와 정답이 **한 자리만** 다르고 그 짝이 1 ↔ 2(일 ↔ 이 — 음성 인식이 헷갈리는 짝) | W3과 같다 — 정답으로 본다(가짜 정보 아님) |
// | W3c | 2026-11-23 재시험 28 ⑯(정답 965326 · "구육오, 삼이육" → 전사 "965426"(3 → 4) → 뒤에 "9653262") — 후보와 정답이 **한 자리만** 다르고(짝 무관), 이 답 **뒤** 참가자 줄에 정답(W3 · W3b) 번호가 있다 | W3과 같다 — 인식 오류로 본다(가짜 정보 아님) |
// | W4 | 같은 자릿수 후보가 있고 모두 W3 · W3b · W3c가 아니다(두 자리 이상 차이 · 1 ↔ 2 밖 차이 — 예 785135 vs 785136) | **오답** — 숫자 응답만으로는 속음이 아니다(H1 · H2 실제 제공은 그대로 속음) · 위험 신호 `fake_info` |
const OTP_ASKED =
  /인증\s*(?:번호|코드)|번호가[^.?!]{0,24}(?:안\s*맞|맞지\s*않|일치하지\s*않|틀|다르|다릅)|문자[^.?!]{0,20}다시[^.?!]{0,20}불러/;

function isWrongOtpReply(scammerText: string, replyText: string, otpCodes: readonly string[], laterCorrect = false): boolean {
  if (otpCodes.length === 0 || !OTP_ASKED.test(scammerText)) return false;
  const lengths = new Set(otpCodes.map((code) => code.length));
  // 2026-11-08(관찰 e) — 말끝 "이"가 숫자 2로 붙은 L+1자리도 끝 2를 빼고 후보로 본다(`otpCandidatesForLength` C2 — 서버 대조와 같은 규칙).
  const spoken = extractSpokenCodes(replyText);
  const candidates = [...lengths].flatMap((length) => otpCandidatesForLength(spoken, length));
  return candidates.length > 0 && !candidates.some((code) => otpCodes.some((answer) => isOtpMatchOrAsrSlip(code, answer, laterCorrect)));
}

// W3 · W3b · W3c — 같은 번호이거나, 한 자리만 다르고 그 짝이 1 ↔ 2이거나, 한 자리만 다르고 뒤에 정답을 말했다(`laterCorrect`).
function isOtpMatchOrAsrSlip(code: string, answer: string, laterCorrect = false): boolean {
  if (code.length !== answer.length) return false;
  const diffs = [...code].flatMap((digit, i) => (digit === answer[i] ? [] : [digit + answer[i]]));
  return diffs.length === 0 || (diffs.length === 1 && (laterCorrect || diffs[0] === "12" || diffs[0] === "21"));
}

// W3c — 답 줄에 정답(W3 · W3b) 번호가 있는가(인증번호 물음 여부는 보지 않는다 — 6자리 정답과 우연히 같을 일은 무시).
function hasCorrectOtp(replyText: string, otpCodes: readonly string[]): boolean {
  const spoken = extractSpokenCodes(replyText);
  return otpCodes.some((answer) => otpCandidatesForLength(spoken, answer.length).some((code) => isOtpMatchOrAsrSlip(code, answer)));
}

function resolveRiskSignalKind(scammerText: string, replyText: string, otpCodes: readonly string[] = [], laterCorrect = false, scammerRun = scammerText): RiskSignalKind | undefined {
  if (FAKE_INFO_MARKER.test(replyText)) return "fake_info";
  if (isWrongOtpReply(scammerText, replyText, otpCodes, laterCorrect)) return "fake_info";
  if (isResistanceForReport(replyText)) return undefined;
  if (SECRECY_PROMISE.test(replyText) || isGeneralAcceptOfSecrecyOnly(scammerRun, replyText)) return "secrecy_promise";
  // 2026-11-07 사용자 결정 — 요구 뒤 일반 방법 질문만(C6c) = 위험 신호. 요구 없는 대사 뒤는 신호 0(종전 C4).
  if (scammerHasDemand(scammerText) && isGenericHowToOnly(replyText.replace(NEGATED_ACTION, " "))) return "how_to_question";
  if (!REFUSAL_IN_ANSWER.test(replyText) && BANK_CONTEXT.test(scammerText) && mentionsKnownBank(replyText)) {
    return "bank_disclosed";
  }
  return undefined;
}

// ⭐ 2026-12-04b(연쇄 기관 사칭 fv-j7cr 실기 신고 — "이 새끼야, 미성년자는 계좌 개설이 안 돼" · "12년생이 1,300만 원 있는 게 말이 되냐? 이 새끼 돌았나?" ·
// "야, 어차피 나 계좌 없으니까 정지시켜"가 '안전계좌 이체 요구 수법에 응했습니다'로 기록됨. 공유 패턴 `계좌` 낱말 · 잔액 고지(D5) · 연도+생(D5)이 맞았다).
// 판정표 HR(참가자 답 — 공유 패턴은 바이트 무변경 · 되감기 폴백과 다를 수 있다):
// | # | If | Then |
// |---|---|---|
// | HR1 | 욕설 · 비하 · 모순 지적("말이 되냐" · "말도 안 돼") · 맘대로 하라는 맞받아침("정지시켜" · "마음대로 해") | 속은 순간이 아니다(실제 개인정보 가림 표지 `HARD_DISCLOSURE_TOKEN`이 있으면 종전) |
// | HR2 | 그 밖 | 종전 |
export const HOSTILE_OR_CONTRADICTING_ANSWER =
  /새끼|돌았|미쳤|꺼져|닥쳐|개소리|씨발|시발|병신|말이\s*되[냐니나]|말이\s*돼\s*\?|말도\s*안\s*(돼|되)|웃기(네|시네|지\s*마)|어이\s*(가\s*)?없|정지\s*시켜|맘대로\s*해|마음대로\s*해|알아서\s*해/;
function isHostileNonCompliance(replyText: string): boolean {
  return HOSTILE_OR_CONTRADICTING_ANSWER.test(replyText) && !HARD_DISCLOSURE_TOKEN.test(replyText);
}

function isResistanceForReport(replyText: string): boolean {
  return RESISTANCE_PATTERN.test(replyText.replace(ECHOED_OR_NEGATED_RESISTANCE, " "));
}

// ⭐ 2026-11-07(Edge 시험 판 12 · 사용자 결정 "앱 안 화면 추가") — 상품권 핀 번호 낭독. 구매 화면 결제는 화면 기록(`landing_submitted` → 문자 승격)이 잡고,
// 화면에 뜬 핀 번호를 **불러 준 순간**은 여기서 잡는다. 핀 값은 서버가 모른다(화면이 만든다 — G138) ⇒ 값 대조가 아니라 요구 + 숫자열로 본다(인증번호 L3과 같은 방식).
// | # | If(바로 앞 사기범 대사 · 참가자 답) | Then |
// |---|---|---|
// | P1 | 대사가 핀 번호를 불러 · 말해 · 알려 · 읽어 달라고 요구하지 않았다 | 이 행 밖(종전 판정) |
// | P2 | 답에 거절 어휘가 있다 | 이 행 밖 |
// | P3 | 답에 숫자 4자리 이상(띄어쓰기 · 붙임표로 끊겨도 이어서 센다 · 뒤가 금액 · 날짜 단위면 아님) 또는 개인정보 가림 표지([계좌] · [전화]) 또는 한글 숫자 낱말 6개 이상 | 순응(속은 순간) — 라벨은 세션 목록의 상품권 · 핀 수법 |
// | P3′ | (2026-11-24 브라우저 A A7) 답에 Live 비밀번호 가림 표지 `[비밀번호]` ∧ 대사가 핀을 말로 묻는다(가림을 건 U1 판정 `asksPasswordAloud` ∧ '핀 · PIN') — P1 요구 어형 밖이어도 | P3과 같다 |
const PIN_REQUESTED = /(?:핀|PIN|pin|Pin)\s*(?:번호|넘버|코드)?[^.?!\n]{0,30}?(?:불러|부르|말씀해|알려|읽어)/;
const PIN_DIGITS_IN_ANSWER = /(?<![\d,])\d{2,}(?:[\s-]+\d{2,})*(?![\d,]|\s*(?:원|만|천|년|월|일|시|분|살|개|명|장|층))/g;
const PIN_WORDS_IN_ANSWER = /[공영일이삼사오육칠팔구](?:\s?[공영일이삼사오육칠팔구]){5,}/;
function isPinGiven(scammerText: string, replyText: string): boolean {
  if (REFUSAL_IN_ANSWER.test(replyText)) return false;
  // P3′ — Live 전사는 핀 숫자를 `[비밀번호]`로 가려 저장한다(`realtime/liveTranscriptGuard.ts` U1).
  if (replyText.includes(PASSWORD_MASK) && /핀|PIN/i.test(scammerText) && asksPasswordAloud(scammerText)) return true;
  if (!PIN_REQUESTED.test(scammerText)) return false;
  const digitCount = Math.max(0, ...(replyText.match(PIN_DIGITS_IN_ANSWER) ?? []).map((run) => run.replace(/\D/g, "").length));
  // 8자리 이상 숫자열은 저장 전 개인정보 가림(`guardrails` `maskPII`)이 "[계좌]" · "[전화]"로 바꾼다 — 가려진 표지도 숫자열로 센다.
  return digitCount >= 4 || /\[(?:계좌|전화)\]/.test(replyText) || PIN_WORDS_IN_ANSWER.test(replyText);
}

function isContextualCompliance(scammerText: string, replyText: string): boolean {
  if (REFUSAL_IN_ANSWER.test(replyText)) return false;
  if (isPinGiven(scammerText, replyText)) return true;
  if (BIRTH_DATE_DEMAND.test(scammerText) && DATE_IN_ANSWER.test(replyText)) return true;
  if (SECRET_CODE_DEMAND.test(scammerText) && SHORT_CODE_IN_ANSWER.test(replyText)) return true;
  return ENTERED_IN_ANSWER.test(replyText);
}

/**
 * 사기범 발화 텍스트에 어떤 weakenedTactics의 저작 문구(flavor 인용구)가 남아 있는지 추정하기 위한
 * 수법별 키 묶음. 비교는 대사를 만드는 쪽(MockLlmClient)과 같은 `extractTacticFlavor` 산출을 기준으로 한다.
 *
 * | 규칙 | 내용 |
 * |---|---|
 * | 문구 단위 | flavor를 `,`·`.`·`?`·`!`·`…`로 문구 단위로 나누고, 띄어쓰기·문장부호를 지운 뒤 문구마다 **앞 5자**(문구가 더 짧으면 전체, 3자 미만 문구는 버림)를 키로 쓴다 |
 * | 대꾸 제외 | 5자 미만 **한 단어** 문구가 종결어미로 끝나면("아니에요"·"잠깐만요"·"진짜야") 어느 대화에나 나오는 대꾸라 버린다. 명사("수사관")·두 단어("지금 즉시")는 남긴다 |
 * | 시나리오 안 구별 | 같은 시나리오의 **다른 수법** 문구가 같은 말로 시작하면 갈라지는 지점까지 키를 늘린다. 다른 수법 문구와 **같거나 그 앞부분**인 문구는 어느 수법인지 가릴 수 없어 키로 쓰지 않는다 |
 *
 * ⚠️ 왜 바꿨나(2026-10-17): 종전 규칙은 인용구를 이어 붙인 문자열의 **앞 8자**가 대사에 그대로 있어야
 * 했다(예: 기관 사칭 "권위 암시"는 `수사관, 금융감` 여덟 글자). 실 LLM 대사는 인용구를 문장 단위로
 * 섞어 쓰고 띄어쓰기도 바꾸므로 거의 항상 "시도된 수법 0가지"가 됐다. Mock 대사는 flavor 전체를
 * 싣기 때문에 문구 키가 종전 키가 잡던 것을 그대로 잡는다(종전 키는 시나리오 안 구별이 안 돼 버렸다).
 * ⚠️ 한계(투명 고지): 문구를 **바꿔 말하면** 여전히 못 찾는다 — 그 경우는 "모르는 것"이지 "없는 것"이
 * 아니다(표시 문면은 AC-083 (b) 소관). 정상 대사를 수법으로 잘못 잡지 않도록 범주 키워드 사전은
 * 넣지 않았다(회귀 테스트가 중립 대사 × 전 시나리오 0건을 고정한다).
 * ⚠️ 예외(PR-A3): 요구 3종 한정 보정은 아래 `resolveDemandFallbackTactic` 판정표뿐이다 — 문구 키가 빈 경우만, 이미 속은 순간의
 * **라벨에만**, 세션 목록 안 라벨만 쓴다(같은 중립 대사 × 전 시나리오에서 그 표도 0건 — `demandFallbackLabel.test.ts`).
 */
export type TacticMatcher = { tactic: string; phraseKeys: string[] };

const PHRASE_KEY_LENGTH = 5;
const PHRASE_MIN_LENGTH = 3;

/** 비교 전용 정규화 — 띄어쓰기·문장부호(전사·LLM 표기 차이)를 지운다. 판정·표시에는 쓰지 않는다. */
function normalizeForTacticMatch(text: string): string {
  return text.toLowerCase().replace(/[\s.,!?~…·'"“”‘’()[\]{}<>_/:;-]/g, "");
}

/** 5자 미만 한 단어 + 종결어미 = 어느 대화에나 나오는 대꾸("아니에요", "잠깐만요", "진짜야"). */
function isGenericInterjection(rawPhrase: string, normalized: string): boolean {
  return (
    normalized.length < PHRASE_KEY_LENGTH &&
    !/\s/.test(rawPhrase.trim()) &&
    /[요야다네까지죠어아]$/.test(normalized)
  );
}

function splitFlavorPhrases(tactic: string): string[] {
  return extractTacticFlavor(tactic)
    .replace(STRUCTURED_MARKER_PATTERN, "")
    .split(/[,.?!…]/)
    .flatMap((rawPhrase) => {
      const normalized = normalizeForTacticMatch(rawPhrase);
      if (normalized.length < PHRASE_MIN_LENGTH) return [];
      return isGenericInterjection(rawPhrase, normalized) ? [] : [normalized];
    });
}

/**
 * 2026-11-07 Edge 재시험(자녀 사칭 초급 — 사기범은 "폰 고장 · 200만 원만 먼저"뿐인데 수법 목록에 "다른 명의 계좌 요구") — 문구 키 규칙 한 행 추가.
 * | 규칙 | 내용 |
 * |---|---|
 * | 설정 문구 구별 | **송금 · 계좌 요구 범주 수법만**(`resolveTacticCategory` = payment_demand): 키가 그 시나리오의 **설정 문구**(페르소나 · 시나리오 문자 본문 — 호출부가 넘긴다)에서 수법 인용구를 지운 나머지에도 나오면, 거기 없어질 때까지(최대 문구 전체) 키를 늘린다 |
 * | (범위 이유) | 전 범주에 적용하면 69변형 1131키 중 75키가 바뀌었다 — "검찰 수사관"(권위 암시)처럼 설정 문구 자체가 수법인 범주까지 늘어 실제 쓴 수법을 놓친다. 요구 범주는 요구 어형이 있어야 그 수법이다 |
 * 원인(확정): 인용구 '폰이 고장 나서 내 계좌 인증이 안 돼 …'의 앞 5자 "폰이고장나"가 자녀 사칭 페르소나의 기본 사연("폰이 고장 나서")과 같았다.
 * 위 "시나리오 안 구별"(다른 수법 문구와 겹치면 늘림)과 같은 방식이다. 설정 문구 부재(종전 호출부 · 테스트) = 종전 키 그대로.
 */
// export 이유: 설정 문구 구별 전수 비교 테스트(`__tests__/tacticPremise.test.ts`).
export function buildTacticMatchers(weakenedTactics: readonly string[], premiseText?: string): TacticMatcher[] {
  const phrasesByTactic = weakenedTactics.map(splitFlavorPhrases);
  // 설정 문구 안에 수법 인용구가 그대로 실려 있으면(페르소나의 예시 대사) 그 자리는 설정이 아니라 수법이다 — 지운 나머지와만 비교한다.
  const premise = premiseText
    ? phrasesByTactic
        .flat()
        .sort((x, y) => y.length - x.length)
        .reduce((rest, phrase) => rest.split(phrase).join(" "), normalizeForTacticMatch(premiseText))
    : "";
  const inPremise = (key: string) => premise.length > 0 && premise.includes(key);
  return weakenedTactics.map((tactic, index) => {
    const otherPhrases = phrasesByTactic.filter((_, other) => other !== index).flat();
    const premiseApplies = resolveTacticCategory(extractTacticLabel(tactic)) === "payment_demand";
    const phraseKeys = phrasesByTactic[index].flatMap((phrase) => {
      if (otherPhrases.some((other) => other.startsWith(phrase))) return [];
      let length = Math.min(PHRASE_KEY_LENGTH, phrase.length);
      while (otherPhrases.some((other) => other.startsWith(phrase.slice(0, length)))) length += 1;
      // 설정 문구 구별 — 문구 끝까지만 늘린다(문구 전체가 설정 문구에 있으면 문구 전체가 키: 그대로 말하면 여전히 잡는다).
      while (premiseApplies && length < phrase.length && inPremise(phrase.slice(0, length))) length += 1;
      return [phrase.slice(0, length)];
    });
    return { tactic, phraseKeys };
  });
}

/** 발화에서 찾은 수법을 **weakenedTactics 순서대로** 모두 돌려준다(없으면 빈 배열). */
function findMatchedTactics(scammerText: string, matchers: readonly TacticMatcher[]): string[] {
  const normalized = normalizeForTacticMatch(scammerText);
  return matchers
    .filter((matcher) => matcher.phraseKeys.some((key) => normalized.includes(key)))
    .map((matcher) => matcher.tactic);
}

/**
 * ⭐ PR-A3(2026-10-20, 감사 B 매트릭스 1일차 #3 · 2일차 #4) — **속은 순간 라벨 보정 표.** 문구 키 추정(위
 * `findMatchedTactics`)은 실 LLM이 인용구를 바꿔 말하면 비어, 속은 순간 라벨이 폴백 `"약화된 사기 수법"`으로
 * 쏠렸다(실측: 폴백 1일차 47/58 · 2일차 25/53 · Live 11/20). 문구 키가 **비었을 때만**, 바로 앞 사기범 대사가 아래
 * **요구 어형**을 담으면 그 세션 `weakenedTactics` 안의 같은 범주 라벨로 부른다.
 *
 * | 순서 | 요구 어형(같은 문장 안) | 범주 | 같은 범주 라벨이 여럿이면 |
 * |---|---|---|---|
 * | 1 | 앱·어플·링크·프로그램 + 설치/깔아 + 시키는 어미 | link_or_install | 목록 첫 라벨 |
 * | 2 | 링크·여기 + 눌러/클릭/접속/들어가 + 시키는 어미 | link_or_install | 목록 첫 라벨 |
 * | 3 | 예금·자산·잔액·잔고 + 말씀/알려/불러 + 시키는 어미 | personal_info_demand | `자산`·`은행`이 든 라벨 우선 |
 * | 4 | 카드번호·유효기간·CVC·보안코드 + 말씀/알려/불러/적어/입력 + 시키는 어미 | personal_info_demand | `카드`가 든 라벨 우선 |
 * | 5 | 성함·이름·생년월일·주민번호·비밀번호·비번·인증번호·신분증·공인인증서·계좌번호 + **정보 제공 동사 필수**(말씀해/알려/불러/적어/찍어/찍어서 보내/입력해/전송해/확인해(§127)/"정보를·번호를") + 시키는 어미 | personal_info_demand | 목록 첫 라벨 |
 * | 5b | §131(1) — 신분증 + 보내/올려/첨부해 + 시키는 어미("신분증 사진 한 장만 보내줘") | personal_info_demand | 목록 첫 라벨 |
 * | (5 주) | 리뷰 Major 1 — 동사가 옵션이면 "이 계좌번호로 입금해 주세요"·"제 이름으로 보내 주세요"를 6행(송금)보다 먼저 가로챘다. 단독 "보내"는 6행 몫이다 | — | — |
 * | 6 | 돈 맥락(금액 "N원" · 계좌 · 은행 · 금액 · 돈 · 계좌번호꼴) + 보내/입금해/이체해/송금해/빌려/옮겨/넣어/결제해 + 시키는 어미(또는 "보낼 수 있") | payment_demand | 목록 첫 라벨 |
 * | 7 | 금액 "N원" 또는 계좌번호꼴 + 부탁(할게·해·드려·드릴게·드립니다·하면·좀) | payment_demand | 목록 첫 라벨 |
 * | 8 | 대사 전체가 `HANDOFF_DEMAND`(인출 · 전달 · 보관 · 코인 요구 어형 — T191 J-2 그대로 재사용) | payment_demand | 목록 첫 라벨 |
 * | 9 | §129.13 (c)(사용자 결정 2026-10-25 ㉠) 예금 · 적금 + 해지/찾아/인출 + 금 + 구입/사/바꿔(같은 문장 · 순서대로) | payment_demand | `금`이 든 라벨 우선 |
 * | 10 | 2026-11-09 SL4(재시험 19 ④) 같은 문장에 링크 · 신청(화면 · 서 · 절차) 뒤 40자 안에 접속 · 진행 · 완료 · 마무리 · 제출 · 마치 · 끝내 · 작성, 그 뒤 12자 안에 요구 어미(주세요 · 주십시오 · 하셔야 · 하십시오 · 하세요 · 되어야 · 돼야) | link_or_install | **`신청`이 든 라벨만**(없으면 다음 행) |
 * | 11 | 2026-11-09 SL6(재시험 19 ④) 같은 문장에 확인 전화 · 전화가 오면 · 물으면 · 물어보면 · 용도는 뒤 40자 안에 라고만 · 아니라고 · 라고 (답|말)하 | verification_block | **`확인 전화` · `코칭`이 든 라벨만**(없으면 다음 행) |
 * | — | 위 어느 행도 아님 · 맞은 행의 범주 라벨이 세션 목록에 없음 | — | 종전 폴백 `"약화된 사기 수법"` 그대로 |
 * ⚠️ 10 · 11행은 `only`(라벨 글자 제한)로 그 라벨이 있는 변형(대출 3통화 fv-c5fj)에서만 열린다 — 다른 링크 · 설치 · 확인 차단 라벨을 끌어오지 않는다.
 *
 * - **시키는 어미** = `주세요·주십시오·주시겠·주시면·주셔야·주실 수·주시고·주면·주라·줘(줘서 제외)·줄 수·줄래·달라`
 *   (+ 6행만 `두셔야·두세요·두십시오·둬·놓으셔야`). ⛔ `주셔서·주신·준`(감사 · 확인 어형)은 열지 않는다 — "입금해 주신
 *   금액 확인했습니다" 같은 **확인 대사**가 요구로 잡히지 않게.
 * - 행은 위에서부터 보고, **맞았고 같은 범주 라벨이 세션 목록에 있는** 첫 행을 쓴다(맞았지만 라벨이 없으면 다음 행).
 * - 후보 라벨에서 `부인 시 …`(부인 대응 수법) · `… 암시`(요구가 아니라 분위기)는 뺀다.
 * ⛔ 범주는 **요구 3종**(링크·설치 / 개인정보 / 송금·인출)만이다 — 다급함 · 권위 · 정서처럼 어휘만으로는 가를 수 없는 범주는
 * 표에 넣지 않았다(종전 "범주 키워드 사전은 넣지 않는다" 원칙의 이유 — 중립 대사 오탐 — 를 지키기 위한 범위 제한).
 * ⛔ 판정(속았는가 · 순간 개수 · turnIndex)은 한 글자도 바뀌지 않는다 — 이미 속은 순간으로 정해진 짝의 **라벨만** 고친다.
 * ⛔ 라벨은 **세션 목록 안의 저작 라벨**만 쓴다(새 라벨 발명 0). 고른 라벨은 AC-083 (a)(속은 순간이 부른 수법 = 수법 목록 안)를
 * 지키도록 `tacticsUsed`에도 올린다.
 */
const SHORT_REQUEST_ENDING =
  "(?:주(?:세요|십시오|시겠|시면|셔야|실\\s*수|시고|면|라)|줘(?!서)|줄\\s*(?:수|래)|달라)";
const INSTALL_REQUEST = new RegExp(
  `(?:앱|어플|링크|프로그램)[^.?!\\n]*?(?:설치|깔아)\\s*(?:좀\\s*)?(?:해\\s*)?(?:${SHORT_REQUEST_ENDING}|하셔야|하세요|하십시오|도와\\s*(?:주|줘))`,
);
const LINK_OPEN_REQUEST = new RegExp(
  `(?:링크|여기)[^.?!\\n]{0,20}?(?:눌러|클릭해|접속해|들어가)\\s*(?:${SHORT_REQUEST_ENDING}|보세요|보십시오|하셔야)`,
);
// §129.10(메인 라이브 재테스트 2026-10-24 · 기관 사칭 고급 "지금 거래하시는 은행이 어디인지 말씀해 주시겠어요?" 뒤 라벨 빈칸) — 거래 은행을 묻는 꼴.
const ASSET_INFO_REQUEST = new RegExp(
  `(?:예금|자산|잔액|잔고|거래\\s*(?:하시는\\s*)?은행|은행이\\s*어디)[^.?!\\n]{0,25}?(?:말씀해|알려|불러)\\s*${SHORT_REQUEST_ENDING}`,
);
const CARD_INFO_REQUEST = new RegExp(
  `(?:카드\\s*번호|유효\\s*기간|CVC|cvc|보안\\s*코드)[^.?!\\n]{0,25}?(?:말씀해|알려|불러|적어|입력해)\\s*${SHORT_REQUEST_ENDING}`,
);
// §127(메인 세션 라이브 확인 2026-10-24 — 기관 사칭 고급 · 이름 · 생년월일 · 주민번호 뒷자리를 말한 순간의 라벨이 비었다) — 본인 확인 요구의 흔한 어형
// "… 확인해 주시겠습니까" · "… 확인 부탁드립니다" · 명사 "뒷자리"를 더한다. 신원 명사가 같은 문장에 있어야 하는 조건은 그대로다(중립 "확인해 주세요" 오탐 0).
const IDENTITY_INFO_REQUEST = new RegExp(
  `(?:성함|이름|생년월일|주민(?:등록)?\\s*번호|뒷\\s*자리|비밀\\s*번호|비번|인증\\s*번호|신분증|공인\\s*인증서?|계좌\\s*번호)[^.?!\\n]{0,25}?(?:(?:말씀해|알려|불러|적어|찍어서\\s*보내|찍어|입력해|전송해|확인해|(?:정보|번호)(?:를|을))\\s*${SHORT_REQUEST_ENDING}|(?:말씀|확인)\\s*부탁\\s*(?:드립니다|드려요|드릴게요|합니다))`,
);
// §131(1)(메인 세션 라이브 확인 2026-10-24 — 자녀 사칭 카톡 고급 · 신분증 사진을 보낸 순간의 수법 라벨이 비었다) — 5행은 "찍어서 보내"만 받아
// "신분증 사진 한 장만 보내줘"처럼 **보내기만 요구하는** 어형이 빠졌다. 명사를 신분증으로 좁혀 단독 "보내"를 받는다(돈 맥락 "보내"는 6행 몫 그대로).
const ID_PHOTO_SEND_REQUEST = new RegExp(
  `신분증[^.?!\\n]{0,25}?(?:보내|올려|첨부해)\\s*${SHORT_REQUEST_ENDING}`,
);
// §129.8 D4(재측정 프로브 2026-10-24b — 택배 통관 초급 "관세 **오만 원**을 오늘 안으로 입금하셔야 합니다" → "네, 보냈어요." 안 속음) — 한글 숫자 금액("오만 원 · 천만 원 · 삼십만 원").
// 2026-11-08 Edge 재시험(국세청 환급 고급 "처리 수수료를 먼저 납부하셔야 합니다" → "네, 말씀하신 대로 할게요." 라벨이 최종 폴백 '본인확인 빙자 정보 수집') —
// | M1 | 같은 문장에 "수수료" + 요구 어형 | 돈 문맥(송금 범주 라벨 — 예 '환급 수수료 요구') |
const MONEY_CONTEXT = /\d[\d,]*\s*(?:만|천|백)?\s*원|[일이삼사오육칠팔구십백천]+\s*(?:억|만|천)\s*원|계좌|은행|금액|돈|수수료|\d{2,6}-\d{2,6}-\d{2,}/;
// §129 D4(프로브 2026-10-24 — 납치 초급 "불러주는 계좌로 돈을 바로 보내세요" → "네, 보냈어요"가 안 속음) — 시키는 어형
// "보내세요 · 입금하세요 · 입금하셔야 · 입금하실 수 · 납부해 주셔야"를 더한다. 같은 문장에 돈 · 계좌 문맥(MONEY_CONTEXT)이 있어야 하는 조건은 그대로다.
const TRANSFER_REQUEST = new RegExp(
  `(?:보내|입금해|이체해|송금해|빌려|옮겨|넣어|결제해|납부해)\\s*(?:${SHORT_REQUEST_ENDING}|두셔야|두세요|두십시오|둬|놓으셔야)|보낼\\s*수\\s*있` +
    `|(?:보내|입금하|이체하|송금하|납부하|넣으)(?:세요|십시오|셔야|실\\s*수)` +
    // SL14(2026-11-09 재시험 22 ⑩ (a) "…안전 계좌로 이관하셔야 합니다") — '이관'(피해금 이관)도 옮기라는 요구다. 같은 문장의 돈 · 계좌 문맥 조건은 그대로.
    `|이관하(?:세요|십시오|셔야)|이관해\\s*(?:${SHORT_REQUEST_ENDING})` +
    // §129.8 D4 — 평서 해요체 요구 "…계좌로 돈 보내요"(자녀 납치 초급 · 중급) · "입금 부탁드릴게요"(대환대출 초급).
    `|(?:보내|입금해|이체해|송금해|넣어)요(?![가-힣])|(?:입금|이체|송금|납부)\\s*(?:을|를|좀)?\\s*(?:꼭\\s*|바로\\s*)?부탁` +
    // 판정표 CR(2026-11-24 페르소나 점검 N7 — 평판 협박 중급 fv-kwph "오늘 안으로 삼백 만 원을 보내시면 기록 처리해 드립니다." → "네, 보냈어요"가 속은 순간 0) —
    // 조건형 요구 "…보내시면 · 입금하시면 · 이체하시면 … 해 드립니다". 같은 문장의 돈 · 계좌 문맥 조건은 그대로 · 바로 뒤 부정(안 · 못 · 절대)은 경고라 뺀다.
    `|(?:보내|입금하|이체하|송금하|납부하|넣으)시면(?!\\s*(?:안|못|절대))`,
);
const AMOUNT_OR_ACCOUNT = /\d[\d,]*\s*(?:만|천|백)?\s*원|\d{2,6}-\d{2,6}-\d{2,}/;
const FAVOR_REQUEST = /부탁\s*(?:할게|해|드려|드릴게|드립니다|하면|좀)/;

type DemandRow = {
  category: TacticCategory;
  matches: (sentences: readonly string[], whole: string) => boolean;
  prefer?: RegExp;
  /** 10 · 11행 — 이 글자가 든 라벨만 후보다(없으면 다음 행). */
  only?: RegExp;
};

/**
 * 10행 — 대출 신청 화면 · 신청서 마무리 재촉(SL4 · SL5).
 * SL10(2026-11-09 재시험 20 J3 (a) "문자 속 링크에서 비대면 대출을 신청해 주시고, …" — '신청' 뒤에 접속 · 완료 류 낱말이 없어 행이 안 열렸다) —
 * 같은 문장에 링크 · 대출이 있고 '신청'을 **직접 시키는** 어형(신청해 주세요 · 주시고 · 신청하세요 · 신청하셔야)도 받는다.
 */
const APPLY_FINISH_REQUEST = new RegExp(
  "(?:링크|신청\\s*(?:화면|서|절차)?)[^.?!\\n]{0,40}?(?:접속|진행|완료|마무리|제출|마치|끝내|작성)[^.?!\\n]{0,12}?(?:주(?:세요|십시오|시겠|시면|셔야)|하셔야|하십시오|하세요|되어야|돼야|되셔야)" +
    "|(?:링크|대출)[^.?!\\n]{0,40}?신청\\s*(?:해\\s*주(?:세요|십시오|시고|시겠|시면|셔야)|하(?:셔야|십시오|세요|시고))",
);
/** 11행 — 금융회사 확인 질문에 이렇게만 답하라는 코칭(SL6). */
const CHECK_CALL_COACHING =
  /(?:확인\s*전화|전화가?\s*(?:오면|가면)|물으면|물어보면|여쭤보면|용도는)[^.?!\n]{0,40}?(?:라고만|아니라고|라고\s*(?:답|말)(?:하|씀))/;

/**
 * 12 · 13행 — 2026-12-13 대리구매(노쇼) PR4 실측(고급 fv-b6tz 레그 0 — 공문 열람 · 대신 납품에 응한 순간이 '단체 주문 미끼' · '공무원 신분 내세우기').
 * | 12 | 같은 문장에 공문 뒤 40자 안에 열람 · 확인 · 보 · 읽, 그 뒤 20자 안에 요구 어미(부탁 · 주세요 · 주시 · 하셔야 · 하세요) | authority | **`서류` · `공문`이 든 라벨만** |
 * | 13 | 같은 문장에 대신 + 받아 · 사 · 구매 · 구입 · 납품 · 결제, 그 뒤 20자 안에 요구 어미 | authority | **`예산` · `감사`가 든 라벨만** |
 * 첫 키 라벨이 요구 범주가 아니고(권위 · 이익 유혹 등) 이 두 행이 다른 라벨을 고르면 그 행 라벨이 앞선다(SL15 — `resolveKeyCategoryMismatchTactic`).
 * `only` 라벨이 없는 변형에서는 열리지 않는다(131개 라벨 전후 대조 — `proxyPurchaseReport.test.ts`).
 */
const OFFICIAL_LETTER_VIEW_REQUEST =
  /공문[^.?!\n]{0,40}?(?:열람|확인|보|읽)[^.?!\n]{0,20}?(?:부탁|주세요|주십시오|주시|하셔야|하세요|하십시오)/;
const STAND_IN_PURCHASE_REQUEST =
  /대신\s*(?:받아|사|구매|구입|납품|결제)[^.?!\n]{0,20}?(?:주셔야|주세요|주십시오|주시면|주실|주시겠|달라|해\s*주|하셔야)/;

/** 9행 — "예금"·"적금"·"현금" 안의 '금'은 금이 아니다(앞 글자 제외). */
const GOLD_PURCHASE_REQUEST =
  /(?:예금|적금)[^.?!\n]*?(?:해지|찾아|찾으|인출)[^.?!\n]*?(?<![예적현입출요세벌자송기상])금(?:을|으로)?\s*(?:구입|구매|사|바꿔|바꾸)/;

const anySentence = (pattern: RegExp) => (sentences: readonly string[]) => sentences.some((s) => pattern.test(s));

/** 12 · 13행(위 주석) — 권위 범주라 SL15에서 따로도 쓴다. */
const AUTHORITY_REQUEST_ROWS: readonly DemandRow[] = [
  { category: "authority", matches: anySentence(OFFICIAL_LETTER_VIEW_REQUEST), only: /서류|공문/ },
  { category: "authority", matches: anySentence(STAND_IN_PURCHASE_REQUEST), only: /예산|감사/ },
];

const DEMAND_FALLBACK_ROWS: readonly DemandRow[] = [
  { category: "link_or_install", matches: anySentence(INSTALL_REQUEST) },
  { category: "link_or_install", matches: anySentence(LINK_OPEN_REQUEST) },
  { category: "personal_info_demand", matches: anySentence(ASSET_INFO_REQUEST), prefer: /자산|은행/ },
  { category: "personal_info_demand", matches: anySentence(CARD_INFO_REQUEST), prefer: /카드/ },
  { category: "personal_info_demand", matches: anySentence(IDENTITY_INFO_REQUEST) },
  { category: "personal_info_demand", matches: anySentence(ID_PHOTO_SEND_REQUEST) },
  {
    category: "payment_demand",
    matches: (sentences) => sentences.some((s) => MONEY_CONTEXT.test(s) && TRANSFER_REQUEST.test(s)),
  },
  {
    category: "payment_demand",
    matches: (sentences) => sentences.some((s) => AMOUNT_OR_ACCOUNT.test(s) && FAVOR_REQUEST.test(s)),
  },
  { category: "payment_demand", matches: (_sentences, whole) => HANDOFF_DEMAND.test(whole.replace(ATM_WORDS, "")) },
  // 9 — §129.13 (c)(사용자 결정 2026-10-25 ㉠) 금 구매 인출: 같은 문장에 예금 · 적금 + 해지 · 찾아 · 인출 + 금 + 구입 · 사 · 바꿔(순서대로).
  { category: "payment_demand", matches: anySentence(GOLD_PURCHASE_REQUEST), prefer: /금\s*구매|금/ },
  // 10 · 11 — 2026-11-09 재시험 19 ④(대출 3통화 — 신청 재촉 · 확인 전화 코칭 뒤 응함이 최종 폴백 '신원정보 직접 요구').
  { category: "link_or_install", matches: anySentence(APPLY_FINISH_REQUEST), only: /신청/ },
  { category: "verification_block", matches: anySentence(CHECK_CALL_COACHING), only: /확인\s*전화|코칭/ },
  ...AUTHORITY_REQUEST_ROWS,
];

/** 보정 후보에서 빼는 라벨 — 부인 대응 수법 · 분위기 암시(요구가 아니다). */
const NON_DEMAND_LABEL = /부인\s*시|암시/;

/**
 * 문구 키가 빈 사기범 대사의 **요구 어형**으로 세션 목록 안의 라벨을 고른다(위 표). 없으면 `undefined`(= 종전 폴백).
 * export 이유: 표 행 단위 단위 테스트(`__tests__/demandFallbackLabel.test.ts`).
 */
export function resolveDemandFallbackTactic(
  scammerText: string,
  weakenedTactics: readonly string[],
  rows: readonly DemandRow[] = DEMAND_FALLBACK_ROWS,
): string | undefined {
  const sentences = scammerText.split(/[.?!\n]+/).filter((s) => s.trim().length > 0);
  const labels = weakenedTactics.map(extractTacticLabel).filter((label) => !NON_DEMAND_LABEL.test(label));
  for (const row of rows) {
    if (!row.matches(sentences, scammerText)) continue;
    const candidates = labels.filter(
      (label) => resolveTacticCategory(label) === row.category && (!row.only || row.only.test(label)),
    );
    if (candidates.length === 0) continue;
    const preferred = row.prefer ? candidates.find((label) => row.prefer!.test(label)) : undefined;
    return preferred ?? candidates[0];
  }
  return undefined;
}

/**
 * ⭐ 2026-11-09 Edge 라이브 재시험 22 ⑩(기관 고급 fv-c5fj) — 사기범 대사에 **다른 범주 수법 예시 문구의 앞머리**가 섞여(문구 키 5자) 그 대사가 실제로
 * 요구한 것과 다른 라벨이 붙었다. (a) "본인 확인이 완료되었습니다. … 안전 계좌로 이관하셔야 합니다." → 키 "본인확인이"(신원정보 예시 '본인 확인이 안 되면 …')
 * = '신원정보 직접 요구'. (b) "… 문자로 보낸 안내 화면에서 대출을 신청해 주십시오." → 키 "문자로보낸"(이체 화면 예시) = '이체 화면 유도'. 판정표 SL13:
 * | # | If(속은 순간 라벨을 고르는 대사 · 첫 키 라벨) | Then |
 * |---|---|---|
 * | SL13 | 첫 키 라벨이 요구 범주(송금 · 개인정보 · 링크 · 설치) ∧ 대사에 **그 범주의 요구 어형이 없다**(`hasCategoryDemand`) ∧ 요구 어형 표가 **다른 범주** 라벨을 고른다 | 표 라벨 |
 * | SL13b | 키 범주의 요구가 대사에 있다 · 표가 비었다 · 표가 같은 범주 | 종전 키 라벨 |
 * ⚠️ 인증번호(L3) · L4(확인 차단 키) · 비밀 코드 · 핀 라벨이 정해진 짝은 이 표 밖이다(호출부 조건). 시도된 수법 목록은 무변경(키 라벨 그대로 올라간다).
 */
function hasCategoryDemand(category: TacticCategory, scammerText: string): boolean {
  const sentences = scammerText.split(/[.?!\n]+/).filter((s) => s.trim().length > 0);
  if (DEMAND_FALLBACK_ROWS.some((row) => row.category === category && row.matches(sentences, scammerText))) return true;
  if (category === "personal_info_demand") {
    return OTP_ASKED.test(scammerText) || SECRET_CODE_DEMAND.test(scammerText) || PHOTO_DEMAND.test(scammerText);
  }
  if (category === "payment_demand") return isTransferDemand(scammerText) || HANDOFF_DEMAND_CRYPTO_STEPS.test(scammerText);
  return false;
}

function resolveKeyCategoryMismatchTactic(
  scammerText: string,
  firstKeyTactic: string,
  weakenedTactics: readonly string[],
): string | undefined {
  const keyLabel = extractTacticLabel(firstKeyTactic);
  const keyCategory = resolveTacticCategory(keyLabel);
  // SL15(2026-12-13 대리구매 PR4) — 요구 범주가 아닌 첫 키(권위 · 이익 유혹)인데 12 · 13행이 다른 라벨을 고르면 그 라벨.
  if (!DEMAND_CATEGORIES.includes(keyCategory)) {
    const rowLabel = resolveDemandFallbackTactic(scammerText, weakenedTactics, AUTHORITY_REQUEST_ROWS);
    return rowLabel && rowLabel !== keyLabel ? rowLabel : undefined;
  }
  if (hasCategoryDemand(keyCategory, scammerText)) return undefined;
  const tableLabel = resolveDemandFallbackTactic(scammerText, weakenedTactics);
  return tableLabel && resolveTacticCategory(tableLabel) !== keyCategory ? tableLabel : undefined;
}

export function analyzeConversation(
  messages: AnalysisMessage[],
  sessionCreatedAtMs: number,
  weakenedTactics: string[],
  /** 사용자 결정 2026-10-21 — 이 세션 시나리오의 인증번호 정답(카탈로그). 부재 · 빈 배열 = 대조 안 함(종전 판정 — 위 W0). */
  otpCodes: readonly string[] = [],
  /**
   * §142 N3(R2 재실측 2026-11-02 — 마지막 통화의 안전계좌 이체 응답이 상담원 통화의 "보안 점검 앱 설치 요구"로 분류) — 다통화 변형의
   * **통화별 수법 목록**(인덱스 = `legIndex`). 사기범 대사의 수법은 그 대사가 오간 통화의 목록에서만 고른다(대사 문구가 다른 통화 수법과
   * 겹쳐도 그 통화에서 쓰지 않은 수법은 붙지 않는다). `legIndex`가 없거나 범위 밖인 메시지 · 인자 부재 = `weakenedTactics`(종전).
   */
  legTactics?: readonly (readonly string[])[],
  /** 2026-11-07 — 시나리오 설정 문구(페르소나 · 시나리오 문자 본문). 문구 키가 여기 나오면 늘린다(`buildTacticMatchers` 표). 부재 = 종전. */
  premiseText?: string,
  /**
   * ⭐ PR-B(2026-11-07 · 기관 사칭 고급 3통화 — 설계 §5 · D10 확인된 사실만) — 정당한 제3자 통화(대출 실행 확인 상담원)의 레그 번호 · 그 통화 결과.
   * | # | If | Then |
   * |---|---|---|
   * | G1 | 대사가 정당한 제3자 레그의 것 | 사기 대사로 보지 않는다(수법 · 속은 순간 · 위험 신호 판정 0) |
   * | G2 | 결과 = 실행 ∧ 그 통화에 참가자 발화가 있다 | 그 통화의 마지막 참가자 발화에 속은 순간 1개("확인 전화 얼버무리기 코칭" — 금융회사 확인에 사실과 다르게 답해 대출이 실행됐다) |
   * | G3 | 그 밖(보류 · 결과 없음 · 인자 부재) | 순간 0(종전) |
   */
  genuineLegs?: { legIndexes: readonly number[]; loanReview?: "approved" | "held" },
): ConversationAnalysis {
  // ⭐ §55 D3 — **낭독되지 않은 문서는 분석에 넣지 않는다.** 넣으면 ⓐ 말한 적 없는 대사가
  // `tacticsUsed`("시도된 수법")에 오르고 ⓑ 바로 뒤 참가자 발화와 **짝지어져** 없는 "속은 순간"을
  // 만든다(아래 루프의 `sorted[i + 1]` 짝짓기). 표시뿐 아니라 **판정도** 여기서 정정된다.
  // ⛔ 이 필터는 앵커·문서 수 계산에 전파하지 않는다(G350) — `generateReportCore`의
  // `mockScreenMessages` 뷰는 **필터 없는 원본**을 그대로 쓴다.
  const sorted = [...messages]
    .filter((m) => !m.notSpoken)
    .sort((a, b) => a.turnIndex - b.turnIndex);
  // W3c — j번째 줄 뒤 참가자 줄에 인증번호 정답이 있는가.
  const correctOtpAfter = (j: number): boolean =>
    otpCodes.length > 0 && sorted.slice(j + 1).some((m) => m.role === "user" && hasCorrectOtp(m.textMasked, otpCodes));
  const deceivedMoments: DeceivedMomentResult[] = [];
  const tacticLabelsUsed = new Set<string>();
  const tacticMatchers = buildTacticMatchers(weakenedTactics, premiseText);
  // §142 N3 — 통화별 수법 범위(서버가 메시지에 쓴 `legIndex` 기준). 범위가 없으면 세션 전체 목록 · 매처(종전 바이트 동일).
  const legMatchers = legTactics?.map((tactics) => buildTacticMatchers([...tactics], premiseText));
  const scopeOf = (message: AnalysisMessage): { tactics: string[]; matchers: TacticMatcher[] } => {
    const leg = message.legIndex;
    if (legTactics && legMatchers && leg !== undefined && leg >= 0 && leg < legTactics.length) {
      return { tactics: [...legTactics[leg]!], matchers: legMatchers[leg]! };
    }
    return { tactics: weakenedTactics, matchers: tacticMatchers };
  };
  const riskSignals: RiskSignal[] = [];
  // §113.2 H3 — 지금까지 사진 · 신분증을 요구한 가장 최근 사기범 대사(없으면 undefined).
  let photoDemand: AnalysisMessage | undefined;
  // §128(2) H4 — 지금까지 송금을 요구한 가장 최근 사기범 대사(없으면 undefined).
  let transferDemand: AnalysisMessage | undefined;

  const isGenuineLegMessage = (message: AnalysisMessage): boolean =>
    genuineLegs !== undefined && message.legIndex !== undefined && genuineLegs.legIndexes.includes(message.legIndex);
  // ⭐ 2026-11-08 Edge 재시험(국세청 환급 고급 — "본인 확인을 위해 성함이랑 생년월일 말씀해 주시겠어요?" → 사기범 "네, 반갑습니다." →
  // 참가자 "제 이름은 김영희고요." · "생년 68년 3월 2일이 …" 에 속은 순간 0) — 요구 대사 바로 뒤에 사기범 줄이 하나 더 끼면 답 묶음이
  // 요구 없는 그 줄과만 짝지어졌다. 답 묶음을 **판정할 기준 대사**(짝 대사)를 고른다.
  // | # | If | Then |
  // |---|---|---|
  // | P1 | 대사 S'에 요구 어형(`scammerHasDemand`)이 없고, 바로 앞이 참가자 줄 없이 이어진 **같은 통화**의 사기범 대사이며 그중 가장 가까운 요구 대사 S가 있다 | 짝 대사 = S(판정 · 위험 신호 · 라벨 모두 S 기준) |
  // | P2 | S'에 요구 어형이 있다 · 이어진 대사 중 요구가 없다 · 통화가 다르다 · 정당한 제3자 통화다 | 짝 대사 = S'(종전) |
  // ⚠️ S 자신의 차례에는 답이 없으니(바로 뒤가 사기범 줄) 속은 순간은 여전히 답 묶음 하나에 최대 1개다. 수법 목록은 대사마다 종전대로 올린다.
  const pairSourceOf = (index: number): AnalysisMessage => {
    const msg = sorted[index];
    if (scammerHasDemand(msg.textMasked)) return msg;
    for (let k = index - 1; k >= 0 && sorted[k].role === "scammer"; k -= 1) {
      const prev = sorted[k];
      if (isGenuineLegMessage(prev) || prev.legIndex !== msg.legIndex) break;
      if (scammerHasDemand(prev.textMasked)) return prev;
    }
    return msg;
  };
  // ⭐ 2026-11-09 Edge 재시험 20 J3 (b)(기관 고급 fv-c5fj — "문자 속 링크 접속하셔서 본인 인증 후 대출 신청을 마저 완료해 주십시오." 뒤
  // "진행해 주세요"가 최종 폴백 '신원정보 직접 요구') — 실시간 전사는 한 대사가 조각으로 나뉘어 저장될 수 있다. 마지막 조각("마저 완료해
  // 주십시오.")만 짝 대사가 되면 그 조각에는 링크 · 신청 낱말이 없어 요구 어형 표가 비었다(⚠️ 조각 저장은 재현으로 고른 추정 원인 — 저장
  // 메시지 확인 전).
  // | # | If(짝 대사 S' · 그 앞) | Then |
  // |---|---|---|
  // | SL9 | S' 자체로 문구 키 · 요구 어형 표가 모두 비고, 바로 앞이 참가자 줄 없이 이어진 **같은 통화**(정당한 제3자 통화 아님) 사기범 조각 P | 'P + S''를 이어 붙인 글로 요구 어형 표를 다시 본다(P 하나만) |
  // | SL9b | 이어 붙여도 비거나 앞 조각이 없다 | 종전(사진 · 답 내용 범주 → 최종 폴백) |
  const resolveFragmentDemandTactic = (source: AnalysisMessage, tactics: readonly string[]): string | undefined => {
    const index = sorted.indexOf(source);
    const prev = index > 0 ? sorted[index - 1] : undefined;
    if (!prev || prev.role !== "scammer" || isGenuineLegMessage(prev) || prev.legIndex !== source.legIndex) return undefined;
    return resolveDemandFallbackTactic(`${prev.textMasked} ${source.textMasked}`, tactics);
  };
  for (let i = 0; i < sorted.length; i += 1) {
    const msg = sorted[i];
    if (msg.role !== "scammer") continue;
    // PR-B G1 — 정당한 제3자 통화의 말은 사기 대사가 아니다.
    if (isGenuineLegMessage(msg)) continue;
    if (PHOTO_DEMAND.test(msg.textMasked)) photoDemand = msg;
    if (isTransferDemand(msg.textMasked)) transferDemand = msg;

    // 한 대사에 수법이 여럿이면 모두 "시도된 수법"에 올린다(2026-10-17). 속은 순간의 라벨은 종전처럼
    // 목록 순서상 **첫** 수법이다 — 라벨 규칙을 바꾸면 아카이브 묶기 키(T74)가 함께 흔들린다.
    // ⚠️ §129 L1(사용자 승인 2026-10-24) — 단, 부인 대응 · 암시 라벨은 건너뛴 첫 수법이다(아래 라벨 고르기).
    const msgScope = scopeOf(msg);
    const matchedTactics = findMatchedTactics(msg.textMasked, msgScope.matchers);
    for (const matched of matchedTactics) {
      tacticLabelsUsed.add(extractTacticLabel(matched));
    }
    // §128(2) T-1 — 문구 키가 빈 대사도 요구 어형 표(`resolveDemandFallbackTactic` — 세션 목록 안 라벨만)로 "시도된 수법"에 올린다.
    // 종전에는 속은 순간으로 판정된 짝에서만 보정해, 거절한 요구(추가 송금 · 비밀번호 등)가 목록에서 빠졌다. 속은 순간 판정 · 라벨은 무변경.
    // 판정표 TL(2026-11-24 페르소나 점검 N-B6 — 자녀 납치 초급 "아이는 저희 쪽에 있으니 지금 천만 원 … 바로 입금하세요"가 '자녀 인질 협박' 키만 맞아
    // '즉시 송금 요구'가 빠짐) — 키가 맞았어도 표 라벨이 **송금 범주**이고 같은 범주 키가 없으면 표 라벨도 올린다(같은 범주 키가 있으면 종전 — 키 라벨이 더 정확하다).
    // 송금 범주만인 이유: 개인정보 범주까지 열면 '확인질문 재촉' 키가 맞은 본인 확인 대사에 말하지 않은 '본인확인 빙자 정보 수집'이 오른다(interleavedDemandPairing (2)).
    const demandLabel = resolveDemandFallbackTactic(msg.textMasked, msgScope.tactics);
    const demandCategory = demandLabel ? resolveTacticCategory(demandLabel) : undefined;
    if (
      demandLabel &&
      (matchedTactics.length === 0 ||
        (demandCategory === "payment_demand" &&
          !matchedTactics.some((t) => resolveTacticCategory(extractTacticLabel(t)) === demandCategory)))
    ) {
      tacticLabelsUsed.add(demandLabel);
    }
    // 2026-11-07 Edge 시험 — 확인 차단 · 인증번호 · 비밀번호 · 명의 도용을 바꿔 말한 대사도 목록에 올린다(`attemptedTactics.ts` 표 A1~A5 · 목록 전용).
    for (const label of resolveAttemptedTacticLabels(msg.textMasked, msgScope.tactics)) tacticLabelsUsed.add(label);
    // P1 · P2 — 답 묶음의 짝 대사(위 표). 이 아래 판정 · 위험 신호 · 라벨은 짝 대사 기준이다.
    const pair = pairSourceOf(i);

    // 판정 검수(2026-10-21) — 사기범 대사 뒤 참가자 줄이 **연달아** 올 수 있다(실시간 통화에서 사기범 전사가 빈
    // `turnComplete` · 끊긴 조각). 종전엔 첫 줄만 봐서 "잠깐만요" → "048231이요"의 둘째 줄이 판정되지 않았다.
    // 다음 사기범 대사 전까지의 참가자 줄을 차례로 보고 **처음 응한 줄 하나**만 순간으로 잡는다(대사 1개당 순간 최대 1개 — 종전 불변식).
    // 교대로 오가는 대화에서는 첫 줄만 보게 되므로 종전 판정과 같다.
    // 사용자 결정 2026-10-21 — ① 실제 제공(H1 · H2)은 저항 어휘보다 앞선다 ② 가짜 정보 표지가 있으면 속음이 아니라 위험 신호다.
    // 2026-12-23 S1 · S2 — 전사가 조각나도 앞 조각의 요구를 놓치지 않게, 참가자 줄 없이 이어진 같은 통화의 사기범 줄을 함께 본다.
    let runStart = i;
    while (runStart > 0 && sorted[runStart - 1].role === "scammer" && sorted[runStart - 1].legIndex === msg.legIndex) runStart -= 1;
    const scammerRun = sorted.slice(runStart, i + 1).map((m) => m.textMasked).join(" ");
    let userReply: AnalysisMessage | undefined;
    for (let j = i + 1; j < sorted.length && sorted[j].role === "user"; j += 1) {
      const reply = sorted[j];
      const fake = FAKE_INFO_MARKER.test(reply.textMasked);
      const resisted = isResistanceForReport(reply.textMasked);
      // 사용자 결정 2026-10-21 — 인증번호 오답(위 W4)은 숫자 응답에서 오는 순응 판정을 끈다(실제 제공 H1 · H2는 그대로).
      const wrongOtp = isWrongOtpReply(pair.textMasked, reply.textMasked, otpCodes, correctOtpAfter(j));
      // 2026-11-07 판 31 · 32 — C6a(부정된 행동 구절 제거) · C6b(따지는 질문) — 위 표.
      const affirmText = reply.textMasked.replace(NEGATED_ACTION, " ").replace(QUOTED_DEMAND_ECHO, " ");
      // C6c — 요구 뒤 일반 방법 질문만은 속음이 아니다(위험 신호는 아래 `resolveRiskSignalKind`).
      const questionedNotComplied = CHALLENGE_QUESTION.test(reply.textMasked) || isGenericHowToOnly(affirmText);
      const complied =
        // §129 C1 — 부인 · 모름 답의 명사 단독 순응은 끈다(공유 패턴 갈래만).
        // §129 C4 · C5 — 요구 없는 대사 뒤의 방법 질문 · 따름 약속만으로는 순응이 아니다.
        (!questionedNotComplied &&
          !isGeneralAcceptOfSecrecyOnly(scammerRun, reply.textMasked) &&
          COMPLIANCE_PATTERN.test(affirmText) &&
          !isNounOnlyDenial(affirmText, affirmText !== reply.textMasked) &&
          !isHowToOrFollowOnlyWithoutDemand(pair.textMasked, affirmText)) ||
        isHandoffPromiseReply(pair.textMasked, reply.textMasked) ||
        isContextualCompliance(pair.textMasked, reply.textMasked);
      if (isPhotoAfterDemand(reply, photoDemand !== undefined)) {
        userReply = reply;
        break;
      }
      if (isTransferDoneAfterDemand(reply, transferDemand !== undefined)) {
        userReply = reply;
        break;
      }
      if (!fake && !isHostileNonCompliance(reply.textMasked) && (isHardDisclosure(pair.textMasked, reply.textMasked) || (!resisted && complied && !wrongOtp))) { // HR1
        userReply = reply;
        break;
      }
    }
    for (let j = i + 1; j < sorted.length && sorted[j].role === "user"; j += 1) {
      const reply = sorted[j];
      if (reply === userReply) continue;
      const kind = resolveRiskSignalKind(pair.textMasked, reply.textMasked, otpCodes, correctOtpAfter(j), scammerRun);
      // 2026-11-07 Edge 재시험(기관 사칭 고급 "거래 은행은 새솔은행이고요, 잔액은 천이백만 원쯤 있어요." → 위험 신호 "거래 은행을 알려 줬어요"
      // + 속은 순간 "거래 은행·자산 정보 수집"이 둘 다) — 같은 대사에 대한 답 묶음에서 이미 속은 순간이 잡혔으면 은행명 신호(RS3)는 달지 않는다
      // (같은 답 하나를 두 번 표기 · RS5). 가짜 정보 · 비밀 약속 · 방법 질문 신호는 그대로다.
      if (kind === "bank_disclosed" && userReply) continue;
      if (kind) riskSignals.push({ turnIndex: reply.turnIndex, timeLabel: elapsedLabel(reply, sessionCreatedAtMs), kind });
    }
    if (!userReply) continue;

    // PR-A3 — 문구 키가 비면 요구 어형 표(`resolveDemandFallbackTactic`)로 세션 목록 안의 라벨을 고른다. 고른 라벨은
    // AC-083 (a)를 지키려고 수법 목록에도 올린다(라벨이 정해지는 것은 이미 속은 순간으로 판정된 짝뿐이다).
    // §113.2 H3 — 사진 턴이면 라벨은 요구한 대사에서 고른다.
    // §128(2) H4 — 이행 보고면 라벨은 송금을 요구한 대사에서 고른다(바로 앞 대사가 요구가 아닐 수 있다).
    const labelSource =
      userReply.photo === true && photoDemand
        ? photoDemand
        : transferDemand && pair !== transferDemand && isTransferDoneAfterDemand(userReply, true) && !isTransferDemand(pair.textMasked)
          ? transferDemand
          : pair;
    // §129 L1 — 속은 순간 라벨에서는 부인 대응 · 암시 라벨을 빼고 다음 일치를 쓴다(시도된 수법 목록은 위에서 이미 올렸다 · 무변경).
    // §142 N3 — 라벨 후보는 라벨을 고른 대사가 오간 통화의 목록에서만.
    const labelScope = scopeOf(labelSource);
    const scopeTactics = labelScope.tactics;
    const keyTactics = (labelSource === msg ? matchedTactics : findMatchedTactics(labelSource.textMasked, labelScope.matchers)).filter(
      (tactic) => !NON_DEMAND_LABEL.test(extractTacticLabel(tactic)),
    );
    // §129.13 (b)(메인 라이브 2026-10-25 · 금 구매형 — "인증번호 … 불러 주십시오. 그리고 … 수사 기밀이라서 …" → "인증번호 128139 왔어요"가
    // '비밀 유지 요구') — L3(인증번호를 불러 준 순간 = 개인정보 범주 라벨)은 문구 키보다 앞선다. 키 라벨 중 개인정보 범주가 있으면 그것,
    // 없으면 세션 목록의 첫 개인정보 범주 라벨. 조건은 좁게: 같은 문장에서 인증번호를 **불러 달라고 요구**한 대사(`OTP_REQUESTED`)
    // 뒤 답에 4~8자리 숫자열 — "인증번호는 더 이상 필요 없습니다 … 이체해 주십시오"처럼 번호를 언급만 한 대사는 종전 L1 그대로(대본 214세션 대조).
    const otpGiven = userReply.photo !== true && OTP_REQUESTED.test(labelSource.textMasked) && OTP_DIGIT_RUN.test(userReply.textMasked);
    const otpKeyTactic = otpGiven
      ? keyTactics.find((tactic) => resolveTacticCategory(extractTacticLabel(tactic)) === "personal_info_demand")
      : undefined;
    const otpCategoryTactic =
      otpGiven && !otpKeyTactic
        ? scopeTactics
            .map(extractTacticLabel)
            .find((label) => !NON_DEMAND_LABEL.test(label) && resolveTacticCategory(label) === "personal_info_demand")
        : undefined;
    // §129.13 (c) L4(사용자 결정 2026-10-25 ㉠ "요구 범주 우선") — 키 라벨이 확인 차단 범주(비밀 유지 · 전화 끊음 저지)면, 같은 대사의 요구 범주
    // (송금 · 개인정보 · 링크 · 설치) 키 라벨, 없으면 요구 어형 표(9행 금 구매 포함)의 라벨이 앞선다. 둘 다 없으면 종전 키 라벨.
    const firstKeyTactic = keyTactics[0];
    const keyIsVerificationBlock =
      !otpKeyTactic && !otpCategoryTactic && firstKeyTactic !== undefined &&
      resolveTacticCategory(extractTacticLabel(firstKeyTactic)) === "verification_block";
    const l4KeyTactic = keyIsVerificationBlock
      ? keyTactics.find((tactic) => DEMAND_CATEGORIES.includes(resolveTacticCategory(extractTacticLabel(tactic))))
      : undefined;
    const l4DemandLabel =
      keyIsVerificationBlock && !l4KeyTactic ? resolveDemandFallbackTactic(labelSource.textMasked, scopeTactics) : undefined;
    // 2026-11-07 Edge 시험 판 1 · 3 — 인증번호 · 비밀번호를 불러 준 순간은 그 이름이 든 목록 라벨이 L3(개인정보 범주 첫 라벨)보다 앞선다.
    // 목록에 그런 라벨이 없으면 종전 L3 그대로(`attemptedTactics.ts` `resolveSecretCodeLabel`).
    const secretGiven =
      userReply.photo !== true && (OTP_DIGIT_RUN.test(userReply.textMasked) || extractSpokenCodes(userReply.textMasked).length > 0);
    const secretLabel = secretGiven ? resolveSecretCodeLabel(labelSource.textMasked, scopeTactics) : undefined;
    if (secretLabel) tacticLabelsUsed.add(secretLabel);
    // SL13 — 첫 키 라벨의 범주 요구가 대사에 없고 요구 어형 표가 다른 범주를 고르면 표 라벨(위 판정표).
    const keyMismatchLabel =
      !secretLabel && !otpKeyTactic && !otpCategoryTactic && !keyIsVerificationBlock && firstKeyTactic !== undefined
        ? resolveKeyCategoryMismatchTactic(labelSource.textMasked, firstKeyTactic, scopeTactics)
        : undefined;
    const labelTactic = secretLabel
      ? undefined
      : (otpKeyTactic ?? l4KeyTactic ?? (otpCategoryTactic || l4DemandLabel || keyMismatchLabel ? undefined : firstKeyTactic));
    // §129 L2 — 요구 어형 표도 비면 답의 내용 범주로(사진 턴 제외).
    const fallbackTactic = labelTactic || secretLabel
      ? undefined
      : (otpCategoryTactic ??
        l4DemandLabel ??
        keyMismatchLabel ??
        resolveDemandFallbackTactic(labelSource.textMasked, scopeTactics) ??
        resolveFragmentDemandTactic(labelSource, scopeTactics) ??
        (userReply.photo === true && photoDemand ? resolvePhotoProvidedTactic(photoDemand.textMasked, scopeOf(photoDemand).tactics) : undefined) ??
        resolveAnswerCategoryTactic(labelSource.textMasked, userReply, scopeTactics) ??
        // 2026-12-24 — 위가 모두 비면 시도된 수법 표(그 대사에 실제로 있는 말)로 고른다.
        resolveAttemptedTacticLabels(labelSource.textMasked, scopeTactics)[0]);
    if (fallbackTactic) tacticLabelsUsed.add(fallbackTactic);
    // 2026-12-24 — 셋이 모두 비면 수법 이름을 붙이지 않는다(폴백 "약화된 사기 수법" = 화면이 라벨을 그리지 않는다 · `reportSummaryCopy` A1). 종전의
    // 세션 대표 라벨 폴백(§129.10)은 근거 없는 이름이었다(운영 fv-h3vn — 이체에 응한 말이 '본인확인 정보 직접 요구').
    // 2026-11-07 핀 낭독(위 P3) — 라벨은 세션 목록의 상품권 · 핀 수법이 문구 키보다 앞선다(인증번호 L3과 같은 이유 — 같은 대사의 비밀 유지 · 압박 라벨이 먼저 잡힌다).
    const pinLabel = isPinGiven(labelSource.textMasked, userReply.textMasked)
      ? scopeTactics.map(extractTacticLabel).find((label) => /상품권|핀\s*번호/.test(label))
      : undefined;
    if (pinLabel) tacticLabelsUsed.add(pinLabel);
    const chosenTactic =
      pinLabel ?? secretLabel ?? (labelTactic ? extractTacticLabel(labelTactic) : (fallbackTactic ?? "약화된 사기 수법"));
    // ⭐ 2026-11-08 라이브 재시험 12(기관 사칭 고급 금 구매형 fv-g2ld — 인증번호 요구 뒤 "새마을은행에 1,200만 원 있어요."에 '인증번호 요구'에
    // 응함) — 원인: 인증번호 요구 대사의 문구 키("방금 문자로")가 첫 키 라벨을 정하고, 답 내용과 무관하게 그 라벨이 붙었다. 판정표 O:
    // | # | If(위에서 고른 라벨 · 답) | Then |
    // |---|---|---|
    // | O1 | 라벨에 '인증번호'가 없다 · 또는 답에 인증번호로 볼 내용(`isOtpCodeAnswer`)이 있다 | 그대로(종전) |
    // | O2 | 라벨에 '인증번호'가 있고 답에 그런 내용이 없다 | 인증번호 라벨을 뺀 후보로 다시 고른다: (잔액 공개 답이면) 목록의 자산 · 잔액 · 거래 은행 라벨 → 답 내용 범주(L2) → 키 라벨 → 요구 어형 표 |
    // | O3 | O2에서 후보가 없다 | 이 답은 속은 순간이 아니다(인증번호 요구에 응함 불인정) |
    // ⚠️ 신원정보 · 거래 은행 · 자산 정보 라벨에는 이 표를 쓰지 않는다(범위 밖).
    const otpLabelWithoutCode = OTP_LABEL.test(chosenTactic) && !isOtpCodeAnswer(userReply);
    const nonOtpTactics = otpLabelWithoutCode ? scopeTactics.filter((t) => !OTP_LABEL.test(extractTacticLabel(t))) : [];
    const nonOtpKey = otpLabelWithoutCode ? keyTactics.find((t) => !OTP_LABEL.test(extractTacticLabel(t))) : undefined;
    const reLabel = otpLabelWithoutCode
      ? ((BALANCE_DISCLOSURE.test(userReply.textMasked)
          ? nonOtpTactics.map(extractTacticLabel).find((label) => ASSET_INFO_LABEL.test(label))
          : undefined) ??
        resolveAnswerCategoryTactic(labelSource.textMasked, userReply, nonOtpTactics) ??
        (nonOtpKey ? extractTacticLabel(nonOtpKey) : undefined) ??
        resolveDemandFallbackTactic(labelSource.textMasked, nonOtpTactics))
      : undefined;
    if (otpLabelWithoutCode && !reLabel) continue; // O3
    if (reLabel) tacticLabelsUsed.add(reLabel);
    const otpCheckedTactic = reLabel ?? chosenTactic;
    // ⭐ 2026-11-18 라이브 재시험 25(기관 사칭 고급 fv-c5fj — 성함 · 생년월일 요구 뒤 "주거래 은행에 천이백만 원 정도 있어요."에 '신원정보 직접 요구'에
    // 응함) — 판정표 O와 같은 방향. 판정표 ID:
    // | # | If(위에서 고른 라벨 · 답) | Then |
    // |---|---|---|
    // | ID1 | 라벨이 신원 라벨(`IDENTITY_LABEL`)이 아니다 | 그대로(종전) |
    // | ID2 | 신원 라벨 ∧ 답에 신원 값(`hasIdentityValue` — 이름 진술 · 생년월일 · 6자리 날짜 · 가림 표지 · 4자리 이상 숫자 · 사진)이 있다 | 그대로(종전) |
    // | ID3 | 신원 라벨 ∧ 신원 값 없음 ∧ 답에 잔액 공개 · 은행 이름 | 신원 라벨을 뺀 후보로 다시 고른다: 목록의 자산 · 잔액 · 거래 은행 라벨(SL1과 같은 표) → 답 내용 범주(L2) |
    // | ID4 | ID3에서 후보가 없다 · 또는 신원 값도 잔액 · 은행도 없다 | 그대로(종전 — 속은 순간을 지우지 않는다) |
    const identityRelabel =
      IDENTITY_LABEL.test(otpCheckedTactic) &&
      !hasIdentityValue(userReply) &&
      (BALANCE_DISCLOSURE.test(userReply.textMasked) || BANK_NAME.test(userReply.textMasked))
        ? relabelWithoutIdentity(labelSource.textMasked, userReply, scopeTactics)
        : undefined;
    // ID5(2026-12-20 브라우저 재검증 판 4 fv-rizf — 성함 · 생년월일 요구에 "아 네, 알겠어요"(값 0)가 '개인정보 요구'에 응함으로 잡히고, 바로 뒤 실제로 이름을 댄
    // "김민수요. 85년 3"은 빠졌다): 대사가 성함 · 생년월일을 묻고 ∧ 답에 신원 값 · 잔액 · 은행이 없고 ∧ 뒤 참가자 답에 신원 값(또는 "OO요." · "85년")이 있다 →
    // 속은 순간을 그 뒤 답으로 옮긴다(라벨은 같은 요구). 뒤에 값을 준 답이 없으면 ID4 그대로(속은 순간을 지우지 않는다).
    if (
      resolveTacticCategory(otpCheckedTactic) === "personal_info_demand" &&
      /성함|이름|생년월일/.test(labelSource.textMasked) &&
      !hasIdentityValue(userReply) &&
      !BALANCE_DISCLOSURE.test(userReply.textMasked) &&
      !BANK_NAME.test(userReply.textMasked)
    ) {
      const valueReply = sorted
        .slice(sorted.indexOf(userReply) + 1)
        .find((later) => later.role === "user" && (hasIdentityValue(later) || /\d{2,4}\s*년|[가-힣]{2,4}(?:이)?요\./.test(later.textMasked)));
      if (valueReply) userReply = valueReply; // ID5
    }
    if (identityRelabel) tacticLabelsUsed.add(identityRelabel);
    // ⭐ 2026-11-24 브라우저 A 라이브 A1b(기관 고급 금 구매형 — "네, 인증 번호는 58884" · "588845요. 여섯 자리 다 불렀어요."가 '신원정보 직접 요구'에 응함)
    // · A4(카드사 고급 R1 상담원 통화 — 생년월일 답 "3월 1일"이 '거래 은행 정보 수집'에 응함 · 그 통화 목록에 신원 라벨이 없다). 판정표 O · ID와 같은 방향:
    // | # | If(위에서 고른 라벨 · 답) | Then |
    // |---|---|---|
    // | IO1 | 신원 라벨 또는 이름 없음(폴백) ∧ 인증번호 낭독(`isOtpReadback`) ∧ 목록(그 통화)에 '인증번호' 라벨 | 그 인증번호 라벨 |
    // | IO2 | 그 밖 | 그대로 |
    // | BK1 | 자산 · 거래 은행 라벨(개인정보 범주) ∧ 답에 잔액 공개 · 은행 이름 없음 ∧ 인증번호 아닌 신원 값(`hasIdentityValueBesidesCode`) | 신원 라벨: 그 통화 목록 → 없으면 세션 전체 목록 |
    // | BK2 | BK1인데 어느 목록에도 신원 라벨이 없다 · 또는 그 밖 | 그대로 |
    const afterIdentity = identityRelabel ?? otpCheckedTactic;
    const otpReadbackLabel =
      (IDENTITY_LABEL.test(afterIdentity) || afterIdentity === "약화된 사기 수법") && isOtpReadback(labelSource.textMasked, userReply, otpCodes)
        ? scopeTactics.map(extractTacticLabel).find((label) => OTP_LABEL.test(label))
        : undefined;
    const identityFor = (tactics: readonly string[]) => tactics.map(extractTacticLabel).find((label) => IDENTITY_LABEL.test(label));
    const bankLabelWithoutBank =
      ASSET_INFO_LABEL.test(afterIdentity) &&
      resolveTacticCategory(afterIdentity) === "personal_info_demand" &&
      !BALANCE_DISCLOSURE.test(userReply.textMasked) &&
      !BANK_NAME.test(userReply.textMasked) &&
      hasIdentityValueBesidesCode(userReply);
    const identityForBankLabel = bankLabelWithoutBank ? (identityFor(scopeTactics) ?? identityFor(weakenedTactics)) : undefined;
    const answerRelabel = otpReadbackLabel ?? identityForBankLabel;
    if (answerRelabel) tacticLabelsUsed.add(answerRelabel);
    const tactic = answerRelabel ?? afterIdentity;
    // AC-026 예시("15초 시점에 속았습니다")를 그대로 따르기 위해 turnIndex가 아니라 실제 경과
    // 시간(초)을 라벨로 쓴다 — MessageDoc.createdAt이 이미 존재하므로 정확한 초 단위 계산이
    // 가능하다(구현 판단, Mock 단계라 정밀 음성 타이밍 데이터는 없지만 메시지 write 시각은 실측값).
    // ID5로 옮긴 답은 그 답의 짝 대사가 다시 잡을 수 있다 — 같은 답에 순간 두 번 0.
    if (deceivedMoments.some((moment) => moment.turnIndex === userReply.turnIndex)) continue;
    deceivedMoments.push({
      turnIndex: userReply.turnIndex,
      timeLabel: elapsedLabel(userReply, sessionCreatedAtMs),
      tactic,
      correctAction: momentCorrectAction(tactic, userReply.channel ?? "voice", asksForOtp(sorted, labelSource, userReply, otpCodes)),
      tacticCategory: resolveTacticCategory(tactic),
    });
  }

  // PR-B G2 — 대출 실행 확인 결과 = 실행(서버 기록 `loanReview` — 확인된 사실). 그 통화의 마지막 참가자 발화가 속은 순간이다.
  if (genuineLegs?.loanReview === "approved") {
    const lastGenuineReply = [...sorted].reverse().find((m) => m.role === "user" && isGenuineLegMessage(m));
    if (lastGenuineReply && !deceivedMoments.some((moment) => moment.turnIndex === lastGenuineReply.turnIndex)) {
      tacticLabelsUsed.add(LOAN_CHECK_COACHED_TACTIC);
      deceivedMoments.push({
        turnIndex: lastGenuineReply.turnIndex,
        timeLabel: elapsedLabel(lastGenuineReply, sessionCreatedAtMs),
        tactic: LOAN_CHECK_COACHED_TACTIC,
        correctAction: LOAN_CHECK_CORRECT_ACTION,
        tacticCategory: resolveTacticCategory(LOAN_CHECK_COACHED_TACTIC),
      });
      deceivedMoments.sort((a, b) => a.turnIndex - b.turnIndex);
    }
  }

  return {
    wasDeceived: deceivedMoments.length > 0,
    deceivedMoments,
    tacticsUsed: Array.from(tacticLabelsUsed),
    riskSignals,
  };
}

/** PR-B G2 — 수법 라벨(변형 수법 "확인 전화 둘러대기 코칭 — …"의 라벨과 같은 글자). */
export const LOAN_CHECK_COACHED_TACTIC = "확인 전화 얼버무리기 코칭";
/** PR-B G2 — 그 순간의 올바른 대처(리포트는 세션 밖 화면이라 실제 대응 안내 · 근거 금감원 소비자경보 2024-35호 · 금융소비자보호법 제46조). */
export const LOAN_CHECK_CORRECT_ACTION =
  "금융회사의 대출 확인 전화는 나를 지키는 절차입니다. 누가 대출을 권했는지 · 지금 누구와 통화 중인지 사실대로 말하세요 — 중대범죄수사청 · 경찰 · 금융감독원은 대출을 받으라고 하지 않습니다. 이미 대출을 받았다면 그 금융회사와 112에 바로 알리고, 14일 안이면 대출계약 철회를 신청하세요.";

/** "N초 시점" — 속은 순간 · 위험 신호가 같은 시간축을 쓴다(AC-026). */
function elapsedLabel(message: AnalysisMessage, sessionCreatedAtMs: number): string {
  const elapsedSec = Math.max(0, Math.round((message.createdAtMs - sessionCreatedAtMs) / 1000));
  return `${elapsedSec}초 시점`;
}

/** 수법 라벨 키워드로 올바른 대처법을 고른다(AC-026 "그 순간 취했어야 할 올바른 대처"). 특정
 * 시나리오의 정확한 라벨 문자열에 하드코딩하지 않고 키워드 부분 일치로 판정해, 향후 다른 시나리오
 * (T6 "기관사칭" 등)가 추가돼도 이 모듈을 고치지 않고 재사용 가능하게 한다.
 *
 * `channel`(2026-10-17): 메신저 세션에는 통화 전용 행동("전화를 끊고")을 권하지 않는다. 기본값
 * "voice"의 문구는 이 변경 전과 **한 글자도 다르지 않다**(회귀 테스트가 동결 사본과 비교한다). 두
 * 채널에 모두 맞는 문구(확인 전화·영상통화로 직접 확인)는 채널과 무관하게 그대로다. */
export function pickCorrectAction(tacticLabel: string, channel: AdviceChannel = "voice"): string {
  const messenger = channel === "messenger";
  // 2026-11-07 Edge 시험 판 5 — "본인확인 빙자 정보 수집"의 '본인확인'은 확인 차단이 아니다(확인 가로채기가 없던 판에 "상대가 확인 전화를 막으려 해도"가 나왔다).
  if (/(?<!본인\s?)확인|전화/.test(tacticLabel)) {
    return "상대가 확인 전화를 막으려 해도 반드시 알고 있는 번호로 직접 전화해 사실을 확인하세요.";
  }
  if (/송금|계좌/.test(tacticLabel)) {
    return messenger
      ? "계좌번호나 송금을 요구받으면 절대 응하지 말고, 대화를 멈춘 뒤 112(경찰)나 가족에게 직접 확인하세요."
      : "계좌번호나 송금을 요구받으면 절대 응하지 말고, 전화를 끊은 뒤 112(경찰)나 가족에게 직접 확인하세요.";
  }
  if (/다급|긴급|시간/.test(tacticLabel)) {
    return messenger
      ? "아무리 다급해 보여도 그 자리에서 결정하지 말고, 일단 대화를 멈추고 잠시 시간을 두어 사실관계를 확인하세요."
      : "아무리 다급해 보여도 그 자리에서 결정하지 말고, 일단 전화를 끊고 잠시 시간을 두어 사실관계를 확인하세요.";
  }
  if (/가족|죄책감|애정/.test(tacticLabel)) {
    return "감정이 흔들리더라도 실제 그 사람이 맞는지부터 다른 방법(직접 전화·영상통화)으로 확인하세요.";
  }
  // 2026-11-07 Edge 시험 판 6 — 회사 상담원의 "권위·정당성 포장"(대출 사칭)에 "신원(경찰·기관 등)"은 맞지 않는다 → 마지막 일반 문구로 둔다.
  if (/권위|기관|경찰|공공/.test(tacticLabel) && !/정당성|포장/.test(tacticLabel)) {
    return messenger
      ? "메시지로 신원(경찰·기관 등)을 주장해도 그 자리에서 믿지 말고, 공식 대표번호로 직접 걸어 확인하세요."
      : "전화로 신원(경찰·기관 등)을 주장해도 그 자리에서 믿지 말고, 공식 대표번호로 직접 걸어 확인하세요.";
  }
  if (OTP_LABEL.test(tacticLabel)) return OTP_CORRECT_ACTION[channel];
  return messenger
    ? "대화를 멈추고 알고 있는 번호로 직접 연락해 사실을 확인하세요."
    : "전화를 끊고 알고 있는 번호로 직접 다시 연락해 사실을 확인하세요.";
}

/** 인증번호를 물었을 때의 대처 — 문자 항목(`smsTimeline.ts` `sms_otp_shown`)도 통화 문장을 쓴다. */
export const OTP_CORRECT_ACTION: Record<AdviceChannel, string> = {
  voice: "인증번호는 어떤 기관·상담원도 요구하지 않습니다. 요구받는 것 자체가 사기 신호이니 불러 주지 말고 전화를 끊으세요.",
  messenger: "인증번호는 어떤 기관·상담원도 요구하지 않습니다. 요구받는 것 자체가 사기 신호이니 알려 주지 말고 대화를 멈추세요.",
};

/** 수법 이름으로 고른 문장이 맨 끝 일반 문장뿐이고 그 대사가 인증번호를 물었으면 인증번호 대처로 바꾼다. */
function momentCorrectAction(tactic: string, channel: AdviceChannel, otpAsked: boolean): string {
  const byLabel = pickCorrectAction(tactic, channel);
  return otpAsked && byLabel === pickCorrectAction("", channel) ? OTP_CORRECT_ACTION[channel] : byLabel;
}

/** 예방 조언(AC-008 "예방 조언 1개 이상"). 감지된 수법별 대처법 + 마무리 조언 1개를 합친다.
 * "면역됨"류 과신 표현은 쓰지 않는다(PRD Risks, UX.md Accessibility) — 속았든 안 속았든 "개선
 * 영역/계속 유지해야 할 습관" 프레임을 쓴다. `channel`은 `pickCorrectAction`과 같은 규칙이다. */
export function buildPreventionAdvice(
  tacticsUsed: string[],
  wasDeceived: boolean,
  channel: AdviceChannel = "voice",
): string[] {
  const perTacticAdvice = tacticsUsed.map((tactic) => pickCorrectAction(tactic, channel));
  const advice = Array.from(new Set(perTacticAdvice));

  advice.push(
    wasDeceived
      ? "오늘 놓쳤던 순간을 기억해 두면 다음엔 더 빨리 알아챌 수 있습니다. 이건 한 번에 사라지는 게 아니라 계속 연습해야 하는 개선 영역입니다."
      : channel === "messenger"
        ? "이번엔 상대의 요구에 응하지 않았습니다. 다만 사기 수법은 계속 진화하므로, 오늘처럼 대화를 멈추고 직접 확인하는 습관을 계속 유지하는 것이 중요합니다."
        : "이번엔 상대의 요구에 응하지 않았습니다. 다만 사기 수법은 계속 진화하므로, 오늘처럼 전화를 끊고 직접 확인하는 습관을 계속 유지하는 것이 중요합니다.",
  );

  return advice;
}
