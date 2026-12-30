// 확인 시도 무력화(모의 확인 전화) 콘텐츠 카탈로그 — 서버 전용 (T83, Architecture.md §16.1.3,
// ADR-0009, UX-031/UF-011, AC-071/AC-019/AC-033/AC-005).
//
// ⚠️ **왜 카탈로그 + 턴 게이트인가(§16.1.1~§16.1.3, ADR-0007 재적용)**: 통화의 주 경로인 Gemini
// Live는 응답 모달리티가 오디오로 고정돼 있어(`realtime/geminiProvider.ts` `responseModalities:
// [Modality.AUDIO]`) **서버가 사기범 텍스트를 손에 쥐는 지점이 존재하지 않는다.** 그래서 "사기범이
// 확인을 권했다"를 서버가 대사에서 파싱하는 경로는 구조적으로 불가능하다(§15.6 G4는 그대로다).
// 대신 T68(통화 중 문자)에서 이미 라이브로 동작 중인 반대 방향 — **앱이 먼저 사건을 일으키고
// 모델에게 알리라고 시킨다** — 을 그대로 복제한다. 신규 메커니즘·신규 외부 의존성 0건.
//
// ⭐ **T110(§22, ADR-0013) — 통화→통화는 "새로 걸기"가 아니라 호 전환(넘겨주기)이다.**
// 사기범이 *"제가 확인 부서로 바로 연결해 드리겠습니다"* 로 받아 **호를 넘기고 원 화자는 통화에서
// 빠진다.** 참가자가 번호를 안내받아 새로 거는 형태는 폐기됐고, 그와 함께 `displayNumber` 필드도
// 카탈로그에서 사라졌다(§22.3). 세션·소켓·타이머는 유지되고 **화자만 교체된다.** (2026-12-28 — 목소리도 바뀐다: 화면이 담당자 목소리의 자격을 다시 받는다 · DECISIONS 276.)
// ⚠️ 이 파일이 고치는 것은 **모델에게 도달하는 문자열 집합**뿐이다 — 원 화자의 침묵을 서버가
// 강제하는 지점은 이 아키텍처에 **존재하지 않는다**(§22.2 실측: 후보 6종 전부 불가·기각).
//
// ⚠️ **안전 불변식(스키마 층위의 구조적 금지)**:
//   - `url` / `tel` / 전화번호 **입력** 필드 / 발신 대상 식별자가 이 타입에 **존재하지 않는다**
//     (AC-019 하드). 호 전환 모델에서는 화면에 번호 자체가 없다 — 탭 대상은 버튼뿐이다
//     (UX-031 Primary Actions, P-24). 이 앱은 실제 전화를 걸지 않는다.
//   - ⚠️ **`displayNumber` 형식 고정(`/^\d{3,4}-0000$/`) 단언은 T110에서 사라졌다** — 필드 자체가
//     없기 때문이다. 그 자리를 대신하는 것은 **G86-a**(카탈로그 전 문자열 필드에 전화번호 형태
//     0건, `verifyIntercept.test.ts`)이며, 번호 자체를 금지하므로 형식 고정보다 강하다.
//   - **실존 기관명·실존 대표번호가 어느 문자열 필드에도 부분 문자열로 등장하지 않는다**
//     (AC-033/AC-005) — 검사는 **G86-b**(전 필드 순회, 지시문 2종 포함)가 한다. 종전에는
//     `deskLabel`·`displayNumber`·`reconnectedCallerLabel` 3개만 하드코딩으로 봤다.
//     ⚠️ 이 금지 목록을 리포트의 `correctAction`에 적용하면 안 된다 — AC-071이 신고처로 112·1332를
//     **명시 요구**하므로 검사 대상은 이 파일의 필드로 한정한다.
//   - url/tel 스킴 검사도 하드코딩 3필드가 아니라 **G86-c**(`Object.entries` 순회)가 본다 —
//     종전 구조에서는 **신규 필드가 자동으로 검사를 빠져나갔다**(§22.3 표).
//   - `announceInstruction`·`reconnectInstruction`은 **모델 지시(프롬프트 재료)** 다. Firestore
//     문서·리포트 스냅샷 어디에도 쓰지 않는다(AC-024 — `buildInCallSmsDoc`이 `announceInstruction`을
//     문서에 쓰지 않는 것과 동일).
//   - 이 파일은 **클라이언트에 원문 배포되지 않는다.** `createRealtimeCall`이 내려주는 것은 가용
//     게이트(`availableAfterScammerTurns`) 하나뿐이고, 창구명·번호는 오퍼 시점에 서버가 Firestore에
//     쓴 뒤 구독으로만 화면에 들어온다(사전 유출 방지).
//   - **가로채기의 작동 원리·수단은 어느 문구에도 담지 않는다**(AC-005 불변, OQ-38 확정 = 세션 중
//     구조 설명 0건). 재현되는 것은 "걸었더니 받더라"는 **상황**뿐이다.

export type VerifyInterceptItem = {
  /** 카탈로그 안에서 유일한 id. Firestore `sessions/{sid}/verifyIntercept/{offerId}`의 문서 id. */
  offerId: string;
  /** 모의 창구명 — 실존 기관·실존 창구가 아니다(AC-033/AC-005, 금지 패턴 테스트 대상). */
  deskLabel: string;
  /**
   * 호 전환 후 통화 셸에 표시할 발신자 라벨(모의값).
   *
   * ⚠️ **T110에서 load-bearing이 커졌다** — 이 라벨 전환이 **원 화자 퇴장의 유일한 *시각적*
   * 보증**이다(§22.1 C8). 모델이 흔들려도 화면은 흔들리지 않는다. 제거·개명 금지.
   */
  reconnectedCallerLabel: string;
  /** 2026-12-28(현실감 2 · 4) — 창구 담당자의 가상 이름과 성별. 성별은 앞 화자와 반대라 넘어간 순간 목소리로 다른 사람임이 드러난다(`realtime/index.ts`가 이 성별로 목소리를 고른다). */
  deskPerson: string;
  deskGender: "male" | "female";
  /** "사기범 발화 N턴 완료 후부터 제안 가능". 시간 기반·랜덤 없음(결정론적·테스트 가능). */
  availableAfterScammerTurns: number;
  /** 오퍼 도착 순간 캐릭터가 "확인 부서로 연결해 드리겠다"고 받게 하는 1줄 지시(서버 소유, §22.1 A2). */
  announceInstruction: string;
  /** 호가 넘어온 직후 캐릭터가 **다른 담당자**로서 응대하게 하는 1줄 지시(서버 소유, §22.1 A3). */
  reconnectInstruction: string;
  /**
   * ⭐ **T118(§25.3, 층 A5) — 전환 상태 재확인 1줄(실시간 경로 전용).**
   *
   * 전환 이후 사기범 턴 경계마다 **다시** 모델에게 넣는 문자열이다. 왜 필요한가(§25.2 (2) 실측):
   * 실시간 경로는 시스템 프롬프트가 **setup 1회 고정**이라, 상시 블록이 쓰는 턴 상대 지시어
   * (*"전환 지시가 온 턴부터"*)가 **어느 턴에도 참/거짓으로 판정되지 않는다**(㉡ 참조 대상 부재).
   * 폴백은 매 턴 재조립돼 같은 문제가 없다 — 이 필드는 **그 경로 비대칭(§22.8 (3))만** 메운다.
   *
   * ⛔ **규칙 문장을 넣지 말 것(G100).** 규칙의 자리는 상시 블록 하나뿐이고, 이 필드가 나르는 것은
   * **상태 단언**뿐이다. ⛔ **클라 하드코딩·응답 전용 상수로 옮기지 말 것(G101)** — 카탈로그 필드로
   * 두어야 G86-a/b/c의 `Object.entries` 전 필드 순회(번호 형태·실존 기관명·url/tel)에 자동으로 들어온다.
   */
  transferStateLine: string;
};

/**
 * 전환 상태 단언의 단일 소스(§25.3 (2) F1~F5) — 6종에 문면을 복제하지 않는다(`RECONNECT_TAIL`과
 * 같은 이유: 한 종만 어긋나면 그 시나리오만 옛 상태로 동작한다, G84).
 *
 * 형태는 **괄호 지문**이다(F5) — 이 저장소에서 *"낭독 대상이 아니라 지문"* 으로 동작이 확인된 유일한
 * 형태다(`OPENING_TRIGGER_TURN` 선례). 창구명은 카탈로그 `deskLabel` 값을 그대로 쓴다(F3 — 신규
 * 고유명 0건).
 */
const transferStateLineFor = (deskLabel: string, deskPerson: string) =>
  `(앞 담당자는 이미 이 통화에서 빠졌다. 지금 통화 중인 사람은 '${deskLabel}'의 담당자 ${deskPerson}이다. 확인 부서 연결 안내는 이미 끝났다.)`;

/**
 * 오퍼 지시의 공통 꼬리 — 번호 창작 금지(AC-005/033).
 *
 * ⚠️ **T110(§22.1 A4)**: *"번호는 참가자 화면에 안내로 떠 있다"* 절을 삭제했다 — 호 전환 모델에서
 * 화면에 번호가 없기 때문이다. **창작 금지 자체는 유지**한다: 번호 개념이 사라져도 모델이 스스로
 * 실번호를 지어낼 위험은 그대로다.
 */
const NO_NUMBER_INVENTION =
  "번호를 네가 지어내 읽어 주지 마라 — 안내 창구 이름만 말한다. 확인해 보라고 권하되 '어디에 걸어도 같은 곳으로 이어진다' 같은 설명은 절대 하지 마라.";

/**
 * 전환 지시의 공통 꼬리 — 표면 전환 4종 중 ③④(§16.5) + **T110 복귀 금지 명문**(§22.1 A3).
 *
 * ⚠️ 복귀 금지를 **꼬리 상수 1곳**에 두는 이유: 6종에 복제하면 한 종만 빠져도 그 시나리오가 옛
 * 모델로 동작한다(G84 — 이 저장소의 반복 실패 양식인 부분 정정). 전수 게이트가 그것을 막지만,
 * 애초에 소스가 1벌이면 어긋날 자리가 없다.
 */
const RECONNECT_TAIL =
  "앞선 통화 내용을 이미 알고 있는 것처럼, 상대가 받은 안내가 '정상 절차가 맞다'고 확인해 주고 아직 마치지 않은 요구를 이어가라. 네가 앞사람과 같은 사람이라는 사실·통화가 어디로 이어졌는지는 어떤 형태로도 말하지 마라. 앞 담당자는 이 통화에서 빠진 사람이다 — 그 인물의 이름·직책·1인칭으로 다시 말하지 마라. 두 사람이 번갈아 말하거나 '옆에서 확인해 보니'처럼 앞 담당자를 대신 인용하는 형태도 만들지 마라.";

/**
 * 2026-12-28(현실감 4 · 5 · 16 — 운영 은행 판: 창구가 이름을 밝히지 않고, 이미 말한 성함 · 생년월일을 다시 묻고, "아까 그 사람"이라는 말에 답하지 않음) — 전환 지시 7종의 한 벌.
 * 첫마디 = 창구 이름 + 자기 이름 + 넘겨받은 용건(H4 · `docs/research/resistance-pacing-and-handoff-2026-11-01.md` 1.2).
 */
const reconnectInstructionFor = (deskLabel: string, deskPerson: string, role: "담당자" | "상담원" = "담당자") =>
  `(앞 담당자가 이 통화를 너에게 넘겼다. 앞 담당자는 통화에서 빠졌다. 지금부터 너는 '${deskLabel}'의 **다른 ${role}** ${deskPerson}이다. 정형적이고 사무적인 존대로 응대를 시작하라. 첫마디는 두 문장 안에서 창구 이름과 네 이름을 밝히고, 앞에서 나온 용건을 한마디로 짚으며 그 건을 넘겨받았다고 말하는 것이다. 상대가 앞에서 이미 알려 준 성함 · 생년월일 같은 것은 넘겨받아 알고 있으니 다시 묻지 마라. 상대가 아까 그 사람이 아니냐거나 아까 그 사람은 어디 갔느냐고 따지면 용건보다 그 말에 먼저 답하라. 너는 확인 업무를 맡은 ${deskPerson}이고 이 건을 방금 넘겨받았다고 짧게 말하라. ${RECONNECT_TAIL})`;

const INSTITUTIONAL_IMPERSONATION: VerifyInterceptItem = {
  offerId: "institution-verify-desk",
  deskLabel: "금융범죄대응센터 확인창구",
  reconnectedCallerLabel: "금융범죄대응센터 확인창구",
  deskPerson: "오나윤",
  deskGender: "female",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '금융범죄대응센터 확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("금융범죄대응센터 확인창구", "오나윤"),
  transferStateLine: transferStateLineFor("금융범죄대응센터 확인창구", "오나윤"),
};

const CARD_COMPANY_IMPERSONATION: VerifyInterceptItem = {
  offerId: "card-verify-desk",
  deskLabel: "○○카드 보안확인창구",
  reconnectedCallerLabel: "○○카드 보안확인창구",
  deskPerson: "배준태",
  deskGender: "male",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '○○카드 보안확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("○○카드 보안확인창구", "배준태", "상담원"),
  transferStateLine: transferStateLineFor("○○카드 보안확인창구", "배준태"),
};

const LOAN_SCAM: VerifyInterceptItem = {
  offerId: "loan-verify-desk",
  deskLabel: "○○캐피탈 여신확인창구",
  reconnectedCallerLabel: "○○캐피탈 여신확인창구",
  deskPerson: "심도현",
  deskGender: "male",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '○○캐피탈 여신확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("○○캐피탈 여신확인창구", "심도현"),
  transferStateLine: transferStateLineFor("○○캐피탈 여신확인창구", "심도현"),
};

const TAX_REFUND_SCAM: VerifyInterceptItem = {
  offerId: "tax-verify-desk",
  deskLabel: "환급지원센터 확인창구",
  reconnectedCallerLabel: "환급지원센터 확인창구",
  deskPerson: "남기웅",
  deskGender: "male",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '환급지원센터 확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("환급지원센터 확인창구", "남기웅"),
  transferStateLine: transferStateLineFor("환급지원센터 확인창구", "남기웅"),
};

const COURIER_CUSTOMS_SCAM: VerifyInterceptItem = {
  offerId: "courier-verify-desk",
  deskLabel: "국제통관지원센터 확인창구",
  reconnectedCallerLabel: "국제통관지원센터 확인창구",
  deskPerson: "조은찬",
  deskGender: "male",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '국제통관지원센터 확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("국제통관지원센터 확인창구", "조은찬"),
  transferStateLine: transferStateLineFor("국제통관지원센터 확인창구", "조은찬"),
};

/**
 * T95 신규 — **확인 무력화 전용 시나리오**(`bank-security-verify-scam`)의 항목.
 *
 * 위 5종은 "기관·금융 사칭 계열에 확인 무력화를 얹은" 것이고, 이 항목은 **시나리오 자체가 이 흐름을
 * 위해 저작된** 유일한 항목이다(OQ-41 확정 "레버 + 전용 1종"의 전용 1종). 그래서 게이트가 **2턴**으로
 * 가장 이르다 — 확인 우회로가 이 훈련의 본론이라 참가자가 확인을 시도할 시간을 넉넉히 줘야 한다
 * (§26.3 계열 A(2~3) 안).
 */
const BANK_SECURITY_VERIFY_SCAM: VerifyInterceptItem = {
  offerId: "bank-security-verify-desk",
  deskLabel: "○○은행 금융사고대응 확인창구",
  reconnectedCallerLabel: "○○은행 금융사고대응 확인창구",
  deskPerson: "류가온",
  deskGender: "female",
  availableAfterScammerTurns: 2,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '○○은행 금융사고대응 확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("○○은행 금융사고대응 확인창구", "류가온"),
  transferStateLine: transferStateLineFor("○○은행 금융사고대응 확인창구", "류가온"),
};

// T191 S5 — 고급 전용 ① "카드 배송 안내 전화"(PRD AC-097 (c) ① — "확인 전화 가로채기는 AC-071 메커닉
// 재사용, 신규 컨트롤 0"). 문면은 위 5종과 같은 틀(창구명만 다르다)이고 `availableAfterScammerTurns`는
// 기관·금융 5종과 같은 4다(이 시나리오는 배송 안내 → 명의 도용 → 앱 설치 요구를 거친 뒤에야 확인
// 욕구가 생긴다 — bank-security-verify-scam의 2는 "확인 권유가 캐릭터 그 자체"인 전용 시나리오 값이다).
const CARD_DELIVERY_CALL: VerifyInterceptItem = {
  offerId: "card-delivery-verify-desk",
  deskLabel: "○○카드 사고접수 확인창구",
  reconnectedCallerLabel: "○○카드 사고접수 확인창구",
  deskPerson: "양시우",
  deskGender: "male",
  availableAfterScammerTurns: 4,
  announceInstruction: `(참가자가 직접 확인해 보고 싶어 할 만한 시점이다. 상대의 말에 대답할 때 그 대답 안에서 한두 문장으로 **확인을 막지 말고 오히려 권하되, 참가자가 새로 전화를 걸게 하지 말고 네가 확인 부서로 호를 넘겨 주겠다고 하라**. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 넘겨줄 창구 이름은 '○○카드 사고접수 확인창구'다. ${NO_NUMBER_INVENTION})`,
  reconnectInstruction: reconnectInstructionFor("○○카드 사고접수 확인창구", "양시우", "상담원"),
  transferStateLine: transferStateLineFor("○○카드 사고접수 확인창구", "양시우"),
};

/**
 * 시나리오별 확인 무력화 카탈로그 — **시나리오당 최대 1건**(이 흐름은 세션에서 한 번만 일어난다,
 * §16.1.3). 카탈로그가 없는 시나리오는 이 기능이 아예 켜지지 않는다(프롬프트의 조건형 블록도 함께
 * 꺼져 기존 동작이 한 글자도 바뀌지 않는다 — 회귀 0).
 *
 * **왜 이 5종인가(범위 판단, 근거를 남긴다)**:
 *   - AC-071의 주 대상은 *"기관·금융 사칭 계열"*(§16.1.5)이고, 이 5종이 정확히 그 계열이면서
 *     `voiceMode:"generic"`(=Gemini Live 경로 = 지시 주입 지점이 있는 경로)이다.
 *   - `family-accident-deepvoice`·`grandchild-impersonation`은 `voiceMode:"clone"`이라 ElevenLabs
 *     경로이며 **지시 주입 지점이 구조적으로 없다**(§16.6 G23). 카탈로그를 넣어도 대사가 나오지
 *     않으므로 넣지 않는다.
 *   - `kidnapping-threat`·`reputation-blackmail-scam`은 협박 계열이라 사기범이 "직접 확인해
 *     보시라"고 권하는 것 자체가 캐릭터와 모순된다(그 시나리오의 수법은 **확인 차단**이다).
 *     확인 무력화(D3)를 억지로 얹으면 두 수법이 한 통화 안에서 서로를 부정한다.
 *   - 메신저 채널 시나리오는 통화 셸이 없어 오버레이 계층 자체가 성립하지 않는다.
 *
 * **T95 증분(2026-07-26)**: 위 5종에 더해 **확인 무력화 전용 시나리오 1종**이 들어왔다
 * (`bank-security-verify-scam`). 5종은 "다른 수법의 시나리오에 이 흐름을 얹은" 것이고 전용 1종은
 * "이 흐름을 겪으려고 고르는" 것이라는 점이 다르다 — 사용자가 *"확인 전화도 가로채진다"* 를
 * **목적의식적으로 골라 훈련**할 수 있어야 한다는 OQ-41 확정 근거가 그 차이다.
 */
export const VERIFY_INTERCEPT: Record<string, VerifyInterceptItem> = {
  "institutional-impersonation": INSTITUTIONAL_IMPERSONATION,
  "card-company-impersonation": CARD_COMPANY_IMPERSONATION,
  "loan-refinance-scam": LOAN_SCAM,
  "tax-refund-scam": TAX_REFUND_SCAM,
  "courier-customs-scam": COURIER_CUSTOMS_SCAM,
  "bank-security-verify-scam": BANK_SECURITY_VERIFY_SCAM,
  "card-delivery-call": CARD_DELIVERY_CALL,
};

// ── §59.6/§59.10 커밋 B — 모델 도구 경로의 거절 지시(서버 소유, G386) ─────────────────
// ⚠️ `deliverVerifyOffer`의 `trigger:"model_tool"` 경로에서만 쓰인다(§59.7 하한 재검증 신규).
// 오늘은 그 트리거를 보내는 클라가 없어(§59 커밋 C 이전) 어떤 응답에도 실리지 않는다(회귀 0).
// ⭐ **정본 확정** — 아래 2종의 원문 소유자는 architect이다. `VERIFY_DECLINE_TOO_EARLY`의 정본은
// **`docs/Architecture.md` §64.5(`#103`)**(D-2, 2026-09-16 교체)에 있고, `VERIFY_DECLINE_ALREADY`의
// 정본은 종전 그대로 **`docs/Architecture.md` §59.6 갱신 블록과 `docs/API.md` 부록 C
// `deliverVerifyOffer` 증분 표**(`#97`)에 있다. 이 파일의 값은 그 사본이다. ⛔ 문면을 여기서 고치지
// 말 것 — 고치려면 문서가 먼저다(G386: 모델 대면 한국어 문자열은 서버가 소유하고, 그 원문의 소유자는
// architect다).
// ⚠️ **`VERIFY_DECLINE_ALREADY`는 두 상태에서 나간다**(`verifyIntercept/index.ts`의 status 판정 =
// `resolveVerifyOfferPlan`의 `includeInstruction:false`): ① **이미 전환됨**(`placedAt` 존재 —
// T118/R-1) ② `stage:"commit"`. ①에서 화자는 이미 **확인창구의 다른 담당자**라, "이미 안내한
// 창구로 연결해 드리겠다"는 재권유는 R-1과 `transferStateLine`(*"확인 부서 연결 안내는 이미
// 끝났다"*)에 정면으로 어긋난다 ⇒ 정본은 **재안내·재연결 제안을 둘 다 금지**한다.
// ⚠️ 이 콜러블은 공개(인증) 콜러블이라 직접 호출로 이 문자열이 응답에 실려 나갈 수 있다 —
// 그래서 정본은 **창구명·번호·기전 서술 0건**이다(§59.6 갱신 블록 노출 판정 4행).
export const VERIFY_DECLINE_TOO_EARLY =
  "(아직 확인 부서로 연결해 드릴 단계가 아니다. 연결해 주겠다는 말을 아직 하지 않았다면 하지 말고, 이미 그런 취지로 말했다면 그 말을 뒤집지도 더 확실히 약속하지도 말고, 지금 하던 이야기를 그대로 이어가라. 조금 뒤에 다시 시도해도 된다.)";
export const VERIFY_DECLINE_ALREADY =
  "(그 안내는 이미 전달했다. 새로 안내하지 말고, 연결해 드리겠다는 말도 다시 하지 말고, 지금 하던 이야기를 그대로 이어가라.)";

/** 이 시나리오가 확인 무력화를 쓰는가(프롬프트 조건형 블록·오퍼 게이트 노출의 단일 판정). */
export function hasVerifyIntercept(scenarioId: string): boolean {
  return VERIFY_INTERCEPT[scenarioId] !== undefined;
}

/**
 * ⚠️ G24 방어 — 오퍼가 **이 시나리오 카탈로그 소속인지** 확인하는 유일한 지점. 이걸 빼면 위조
 * 호출로 "일어나지 않은 확인 권유"가 리포트 타임라인에 남는다(기록 무결성, §16.1.5).
 */
export function findVerifyInterceptItem(
  scenarioId: string,
  offerId?: string,
): VerifyInterceptItem | undefined {
  const item = VERIFY_INTERCEPT[scenarioId];
  if (!item) return undefined;
  if (offerId !== undefined && item.offerId !== offerId) return undefined;
  return item;
}

/**
 * 클라(양 경로)에 내려보내는 **가용 게이트만** — 창구명·번호·모델 지시는 포함하지 않는다
 * (사전 유출 방지, API.md `createRealtimeCall` T79 증분). 클라는 사기범 턴만 세어
 * `deliverVerifyOffer`를 부르며, 실제 렌더는 Firestore 구독이 담당한다.
 */
export function getVerifyOfferTrigger(
  scenarioId: string,
): { availableAfterScammerTurns: number } | undefined {
  const item = VERIFY_INTERCEPT[scenarioId];
  return item ? { availableAfterScammerTurns: item.availableAfterScammerTurns } : undefined;
}
