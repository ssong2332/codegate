# 다통화 시나리오 — 인물(레그)별 화내기 나누기 설계 (2026-12-21)

사용자 결정(원문): "병합 배포하고, 설계 시작해" — 오케스트레이터 제안 "이어서 다통화 시나리오의 인물별 화내기 나누기 설계를 시작하겠습니다"에 대한 답.
이 문서는 설계만 한다. 코드 · 시험 변경 0 · 커밋 0.

선행 문서: `docs/research/scammer-profile-evidence-2026-12.md`(근거표 — 아래 "근거 N행"은 그 문서 2절 표의 # 번호) · `docs/research/scammer-profile-plan-2026-12.md`(6절 결정 3 "성격표 단위 = 시나리오냐 통화 인물이냐"를 이 문서가 다통화 범위에서 구체화한다).

## 0. 결론 요약
- 화내기 줄(조롱 보복 PR-R · 거절 분노 40%)은 지금 **시나리오 단위로만** 꺼진다(`functions/src/roleplay/promptAssembly.ts:213-221` `CALM_SCAMMER_SCENARIOS` · `scammerStaysCalm`).
- 다통화 변형은 레그마다 인물이 다르다. 근거 8행에 따르면 카드 배송원과 상담원은 "신청 안 했다"는 말에 화내지 않았다. 위협은 뒤에 나온 검사 인물이 했다. 3절 3번은 이를 "인물별로 다름"으로 정리한다.
- 제안: 레그 정의(`FlowVariantLeg`)에 서버 전용 플래그 `calm?: true`를 둔다. 토큰 발급과 텍스트 폴백이 **"시나리오가 차분 ∨ 현재 레그가 차분"**이면 화내기 줄을 뺀다.
- 클라이언트는 바꾸지 않는다. 반복 차단 2-c 지시는 서버와 클라가 같은 글자를 쓰고, 이 글자가 이미 조건형이다. 규칙에 분노 항목이 없으면 모델은 물러서는 한마디로 정리한다(`src/lib/realtime/stallRecovery.ts:603` · `functions/src/roleplay/repeatBreak.ts:225`).
- 시나리오 단위 차분 집합(4종)은 그대로 둔다.

## 1. 인벤토리 — 배정 중인 다통화 변형 전부

### 1-1. 대상(`multiCall: true` ∧ `retired` · `pendingRollout` 아님) — 9벌
`multiCall: true`인 변형은 10벌이다. 그중 `fv-r8vb`(카드사 R2)는 은퇴했다(`flowVariants.ts:1306`). 레그 0번이 첫 통화다.

| 변형 | 시나리오(현재 차분?) | 레그 → 인물 | 정의 위치 |
|---|---|---|---|
| fv-k3dn | card-company-impersonation(아님) | 0 카드 배송원 · 1 카드사 고객센터 상담원 · 2 금융감독원 조사관(감독기관) · 3 중대범죄수사청 수사팀장 | 변형 `flowVariants.ts:1287-1295` · 레그 `:1119` · `:1152` · `:1194` · `:1215` · 인물 문면 `cardRebuildLegs.prompt.ts:63` · `:78` · `:101` · `:114` |
| fv-j7cr | institutional-impersonation(아님) | 0 주민센터 직원 · 1 신용정보원 상담원 · 2 금융감독원 조사관(감독기관) · 3 중대범죄수사청 수사팀장 | 변형 `:1413-1432` · 레그 `:1319` · `:1335` · `:1354` · `:1375` · 인물 문면 `chainImpersonationLegs.prompt.ts:72` · `:87` · `:101` · `:116` |
| fv-c5fj | institutional-impersonation(아님) | 0 검사·수사관(수신) · 1 **진짜 제3자** 캐피탈 대출 확인 상담원(`genuine`) · 2 같은 검사·수사관(다시 걸어 옴) | 변형 `:1786-1817` · 레그 `:1460` · `:1500`(`genuine: true` `:1509`) · `:1520` |
| fv-q7cn | institutional-impersonation(아님) | 0 수사관(출금 예약) · 1 자산 보관 담당 직원("같은 수사팀") | 변형 `:1848-1877` · 레그 `:729-732` · 보관 담당 생성 `:683-705` |
| fv-g2ld | institutional-impersonation(아님) | 0 수사관(금 구매) · 1 자산 보관 담당 직원("같은 수사팀") | 변형 `:1879-1909` · 레그 `:733-736` |
| fv-k9ra | asset-protection-notice-call(아님) | 0 금융감독원 직원(출금 예약) · 1 자산 보관 담당 직원(금융감독원) | 변형 `:2958-2980` · 레그 `:1566-1580` |
| fv-t8ga | asset-protection-notice-call(아님) | 0 금융감독원 직원(금 구매) · 1 자산 보관 담당 직원(금융감독원) | 변형 `:3005-3027` · 레그 `:1581-1596` |
| fv-r4hc | loan-refinance-scam(아님) | 0 대환 상담원(출금 예약 상환) · 1 자산 보관 담당 직원("같은 대환 상담 센터") | 변형 `:2138-2160` · 레그 `:1597-1616` |
| fv-b6tz | proxy-purchase-noshow(**차분**) | 0 시청 주무관 · 1 거래처 영업 담당 | 변형 `:1723-1740` · 레그 `:1637` · `:1655` |

참고 사항
- 보관 담당 레그 5개는 모두 `custodyFollowUpLeg` 한 함수로 만든다(`:683`). 이 레그는 인물 문면을 첫 레그와 같은 것으로 쓰거나(k9ra · t8ga — `ASSET_*_PERSONA`), 시나리오 기본 문면을 쓴다. 이름과 직함은 `staffIdentity`로 바꾼다(`:692`).
- 보관 담당 레그의 단계 문면에는 "불이익을 한 번 암시"가 있다(`:699`). 이 플래그를 켜도 이 문면은 **남는다**. 플래그가 빼는 것은 Live 안전 블록의 두 줄뿐이다(PR-R `:205` · 거절 분노 `:235`).

### 1-2. 대상 밖 — 레그가 2개 이상이지만 다통화가 아닌 변형
`multiCall`이 없으면 레그가 여럿이어도 화자가 한 명이다. 레그는 한 통화 안의 단일 화자 규칙에만 쓰인다(`:262` 주석 · `:3434`). 레그 번호도 읽지 않는다(`resolveVariantPrompt` `:3278`). 그래서 이 변형들은 이 설계에서 바뀌지 않는다.
- fv-akj5(`:1071-1072` · #192 바이트 고정 · 배정 중)
- fv-w3dq(`:2013` · `:2020` · 은퇴 `:2029`)
- fv-tvnj(`:2868-2869` · 은퇴 `:2878`)

그 밖에 인라인 `legs: [` 배열(`:2704` · `:2755` · `:3059` · `:3087` · `:3128`)은 `callerLabel`이 하나뿐이라 레그 1개다(`:3128-3130` 실제로 열어 확인 · 나머지는 `callerLabel:` grep에서 줄이 하나씩만 나온 것으로 판정).

## 2. 레그별 분류안
원칙 한 줄: **위협을 맡는 역할(검사 · 수사관)은 화내기 줄을 지금처럼 받는다. 접수 · 안내 · 사무를 맡는 역할(배송원 · 상담원 · 주민센터 · 보관 담당)은 차분하게 둔다.** 근거가 없는 레그는 현행을 유지한다. 감독기관 레그는 결정 D1로 남긴다.

| 변형 · 레그 | 인물 | 제안 | 근거 |
|---|---|---|---|
| k3dn 0 | 카드 배송원 | **차분** | 근거 8행(부분): "신청 안 했다"에 화내지 않고 고객센터로 넘김. 인물 문면 "저는 배송만 해서요 … 물러선다"(`cardRebuildLegs.prompt.ts:72`) |
| k3dn 1 | 카드사 상담원 | **차분** | 근거 8행: 상담 단계는 위협하지 않음. 인물 문면 "반박하지 말고 의심을 인정"(`:88`) |
| k3dn 2 | 금감원 조사관 | **D1**(권고 차분) | 근거 5행(확인)은 기관 사칭을 "여러 명이 번갈아"로 묶어 서술해 인물이 구분되지 않는다. 근거 8행의 위협은 검사 단계에서 나왔다. 인물 문면은 "피해를 걱정해 주는 편에 선다"(`:105`)라 화내기와 어긋난다 → 차분은 **추정**(인물 정합) |
| k3dn 3 | 중수청 수사팀장 | 화냄(현행) | 근거 8행 "검사 단계에서 구속수사 위협" · 5 · 6행(확인). 인물 문면 "딱딱하고 위압적인"(`:124`) |
| j7cr 0 | 주민센터 직원 | **차분** | 근거 12행(부분)의 경보가 바로 "주민센터 직원 → 가짜 기관 번호" 구조다. 감정 근거는 없다. 인물 문면 "친절하고 사무적인 … 물러선다"(`chainImpersonationLegs.prompt.ts:82`) → **추정** |
| j7cr 1 | 신용정보원 상담원 | **차분** | 근거 없음. 근거 8행 상담원 단계에서 유추했다. 인물 문면 "차분하고 친절한 … 반박하지 말고"(`:96`) → **추정** |
| j7cr 2 | 금감원 조사관 | **D1**(권고 차분) | k3dn 2와 같다. 인물 문면 "피해를 걱정해 주는 편"(`:106`) → **추정** |
| j7cr 3 | 중수청 수사팀장 | 화냄(현행) | 근거 5 · 6행(확인) |
| c5fj 0 · 2 | 검사·수사관 | 화냄(현행) | 근거 5 · 6행(확인) |
| c5fj 1 | 진짜 캐피탈 상담원 | 해당 없음 | 사기범 조립을 거치지 않는다. 전용 프롬프트를 쓴다(`geminiProvider.ts:246` · `:332`). 플래그를 둘 필요가 없다 |
| q7cn · g2ld 0 | 수사관 | 화냄(현행) | 근거 5행 |
| k9ra · t8ga 0 | 금감원 직원 | 화냄(현행) | 근거 7행에 거절 반응 근거가 없다("간접 위협"). 근거 없이 바꾸지 않는다. 현행 유지 |
| q7cn · g2ld · k9ra · t8ga · r4hc 1 | 자산 보관 담당 직원 | **D2**(권고 차분) | 근거 없음. 이 인물은 우리 설계가 만들었다(C6 · `:664-675`). 근거 5행 "여러 명이 번갈아"는 인물을 구분해 주지 않는다 → **추정** |
| r4hc 0 | 대환 상담원 | **D3**(권고 현행 = 화냄) | 근거 9행(부분): "계약 위반" 겁박(공갈). 겁박과 화내기가 같지는 않지만, 근거가 "친절만"은 아니므로 현행 유지 |
| b6tz 0 · 1 | 주무관 · 거래처 | 이미 차분(시나리오) | 근거 17행(확인). 레그 플래그는 필요 없다 |

권고안 기준으로 `calm`이 붙는 레그는 다음과 같다(D1 · D2가 권고대로일 때).
- 코드 지점 4곳: `CARD_REBUILD_COURIER_LEG` · `CARD_REBUILD_AGENT_LEG` · `CHAIN_CENTER_LEG` · `CHAIN_CREDIT_LEG`
- D1: `CARD_REBUILD_SUPERVISOR_LEG` · `CHAIN_SUPERVISOR_LEG`
- D2: `custodyFollowUpLeg` 반환값 1곳(레그 5개)
- 은퇴한 R2의 `CARD_REBUILD_AGENT_FIRST_LEG`는 스프레드라 값을 그대로 물려받는다. 배정 밖이므로 영향은 옛 세션 해석뿐이다.

## 3. 최소 구현 설계

### 3-1. 데이터 — 레그 정의에 플래그
- `functions/src/scenarios/flowVariants.ts` `FlowVariantLeg`(`:193` `genuine?: true` 옆)에 `calm?: true`를 더한다.
  - 뜻: 이 통화 인물에게 화내기 · 보복 암시 줄을 넣지 않는다.
  - `false`는 쓰지 않는다. 플래그가 없으면 거짓이다(저장소 관례 `:191`).
- 이 플래그는 서버 전용이다. 클라 미러 · 공개 메타에 넣지 않는다.
- 2절 표의 레그에 `calm: true`를 붙인다.

### 3-2. 판정 헬퍼 1개
- `genuineLegOf`(`:3338-3343`) 바로 옆에 같은 꼴로 둔다.
  `legStaysCalm(flowVariantId, legIndex): boolean` = `variant?.multiCall` ∧ `variant.legs[multiCallLegIndex(variant, legIndex ?? 0)]?.calm === true`.
- 레그 번호 보정은 기존 `multiCallLegIndex`(`:3346`)를 그대로 쓴다. 범위를 벗어나면 마지막 레그로 본다.
- 다통화가 아닌 변형과 변형이 없는 세션은 항상 `false`다. 그래서 fv-akj5 · fv-6s5p와 한 통화 세션의 바이트는 바뀌지 않는다.

### 3-3. Live 토큰 — `functions/src/realtime/geminiProvider.ts:299`
- 지금: `...(scammerStaysCalm(input.scenarioId) ? { calmScammer: true } : {})`
- 바꾼 뒤: 조건을 `scammerStaysCalm(input.scenarioId) || legStaysCalm(input.flowVariantId, input.callLeg?.legIndex)`로 바꾼다.
- `calmScammer` 하나가 PR-R과 거절 분노 두 줄을 함께 뺀다(`promptAssembly.ts:1414` · `:264`).
- `input.callLeg` 객체에는 필드를 더하지 않는다. 플래그는 provider가 `flowVariantId`와 `legIndex`로 파생한다. 이유: `legHandoff.test.ts:112`가 `realtime/index.ts`의 `callLeg` 객체 글자를 고정한다.
- 거절 분노 40% 선택(`refusalAngerSelected(sessionId)` `:237`)은 세션 단위 그대로다. 분노 세션에서도 차분 레그에는 줄이 없고, 위협 레그에는 줄이 있다.

### 3-4. 텍스트 경로
- 한 통화 텍스트 세션은 바뀌지 않는다(헬퍼가 `false`).
- 다통화 세션의 음성 폴백 sendMessage는 레그를 푼다(`roleplay/index.ts:256-257` `sessionCallLeg`). 그런데 보복 1줄 판정(`:843-851`)은 `scenarioId`만 보므로, 차분 레그의 폴백 턴에 보복 줄이 나갈 수 있다. 그래서 이것도 맞춘다.
  - `prankRetaliationTurnInstruction` 입력(`promptAssembly.ts:224`)에 `calmLeg?: boolean`을 더한다. 거르는 조건은 `scammerStaysCalm(...) || input.calmLeg === true`다.
  - 호출부 `roleplay/index.ts:843`에 `calmLeg: legStaysCalm(session.flowVariantId, sessionCallLeg?.legIndex)` 1줄을 넣는다.
  - 다통화가 아닌 세션은 `sessionCallLeg` 값이 무엇이든 `false`다. 헬퍼가 먼저 `variant?.multiCall`을 보기 때문이다(3-2절 · `roleplay/index.ts:255` 주석 "그 밖 = undefined").
- 거절 분노 40%는 원래 Live 전용이라 텍스트 경로에는 해당 없다(`promptAssembly.ts:1305` 주석).

### 3-5. 클라이언트 — 변경 0
- 2-c 거절 지시(`stallRecovery.ts:603`)와 서버 1-c(`repeatBreak.ts:225`)는 "위 규칙에 화를 내며 몰아붙이라는 항목이 있고 …"라는 조건문이다. 규칙에 분노 줄이 없으면 모델은 "물러서는 짧은 한마디 → 끝내기"로 간다.
- 위험 1개(**추정**): 차분 레그에서 2-c 주입 시점과 물러서는 한마디가 겹친다. 그러면 시나리오 단위 차분(가족 사고 등)과 같은 동작이 나온다. 그 동작은 1단계(#779)에서 이미 운영 중이다.

### 3-5′. 참가자가 실제로 만나는 범위(D1 판단 재료)
- fv-j7cr · fv-k3dn은 마지막이 아닌 레그에서 `give_up`이 승인되면 **훈련 끝**이다(`callLegs/legPlan.ts:446-449` `giveUpEndsTraining` · `scammerHangup/commit.ts:93`).
- 그래서 처음부터 거절하는 참가자는 차분 레그(레그 0)에서 끝나고, 화내는 인물을 만나지 않는다. 화내는 수사팀장(레그 3)은 앞 레그를 따라온 뒤 마지막에 거절한 참가자만 만난다.
- D1에서 감독기관(레그 2)도 차분으로 하면, 화를 만나는 구간은 마지막 통화 하나로 줄어든다.
- 다른 다통화 변형(c5fj · q7cn · g2ld · k9ra · t8ga · r4hc)은 레그 0이 위협 · 현행 인물이라 지금과 같다.

### 3-6. 손대지 않는 것
- `CALM_SCAMMER_SCENARIOS` 4종(`promptAssembly.ts:213-218`)
- 단계 문면의 "불이익 한 번 암시"
- 정당한 제3자 레그
- 오프닝 · 메신저 경로
- 40% 비율

### 3-7. 프로브 미러(실 키 확인용 · 제품 코드 아님)
- `scripts/full-audit-probe.mjs:492-500`은 `liveSpeechStyle: true`만 넘긴다. 그래서 **지금 프로브는 분노 줄이 없는 갈래만 잰다**(기획 문서 5-3절과 같은 지적). 다음 두 가지를 더한다.
  - (a) 계획 항목 `refusalAnger: true`이면 조립 옵션에 `refusalAnger: true`를 넣는다(갈래 강제 지정 — 제품 무변경).
  - (b) `calmScammer`: 빌드된 lib의 `scammerStaysCalm(scenarioId) || legStaysCalm(variantId, leg.legIndex)`를 앱과 같게 넣는다.
- 참가자 유형은 지금 실행 단위다(`:357-382` `persona`). 위협 레그만 거절하게 하려면 계획 항목에 `legPersonas: { "3": "refuse" }`처럼 **레그별 참가자 유형**을 받는 옵션이 필요하다. 다통화 루프(`:911-960`)의 레그마다 응답기를 고른다. 범위 포함 여부는 결정 D5다.

## 4. 시험 계획

### 4-1. 기존 시험 영향(예상 0건 · 구현 때 전체 실행으로 확인)
| 시험 | 무엇을 고정하나 | 영향 |
|---|---|---|
| `scenarios/__tests__/chainImpersonation.test.ts:172-177` [P3a-1] | j7cr 레그 0~3 `resolveSessionScenarioPrompt` 결과의 sha256 | **무변경**. 플래그가 `ScenarioPromptDoc`에 실리지 않는다(헬퍼로만 읽는다). 레그 객체에 필드를 더해도 이 함수의 출력 문면은 같다 |
| `callLegs/__tests__/legHandoff.test.ts:112` | `realtime/index.ts`의 `callLeg` 객체 글자 | 무변경(3-3절 — 필드 추가 0) |
| `realtime/__tests__/geminiProvider.test.ts:470-506` 외 | `callLeg` 없는 토큰 조립 동등성 | 무변경. 다통화 `callLeg` 조립 시험은 지금 0건이다 → 4-2절 신규 |
| `roleplay/__tests__/refusalAnger.test.ts:56` [CS1] | 시나리오 차분 4종 | 무변경 |
| `scenarios/__tests__/scenarios.test.ts:1484-1486` T113 | 조립 상위 집합 스캔(`calmScammer: false`) | 무변경 |
| `scenarios/__tests__/harmlessnessGate.test.ts:169` | `legs`는 `skip`(레그 필드는 개별 표면 등록) | 무변경. `calm`은 리터럴 `true`라 문구 표면이 아니다 |
| fv-akj5 · fv-6s5p 해시(`inCallSms/__tests__/smsGate.test.ts:550-554` · `roleplay/__tests__/parcelAdvancedPrompt.test.ts:49`) | 다통화 아님 | 무변경(헬퍼 `false`) |
| `prankRetaliationTurnInstruction(` 직접 호출(`prankRetaliation.test.ts:61-66` · `refusalAnger.test.ts:63` · `:68`) | 함수 결과 | 무변경. `calmLeg`은 선택 입력이고, 이 시험들은 그것을 넘기지 않는다 |
| `roleplay/index.ts` 호출 글자 앵커 | 소스 글자 | `__tests__`에서 `prankRetaliationTurnInstruction\(` · `scammerStaysCalm\(`를 grep하면 직접 호출 위 6줄뿐이다 → 소스 앵커 0. 단, 턴 지시 배열 배선 앵커(`confirmResult` 등 — 12-11 PR-R 행에서 갱신)는 `:908` 배열 글자를 읽는다. 호출 인자만 바뀌고 배열은 그대로라 영향은 **추정 0** |

### 4-2. 신규 시험(제안 `roleplay/__tests__/perLegAnger.test.ts` · 5건)
- **PL1 판정표**
  - 1-1절 9벌 × 레그 전부에 대해 `legStaysCalm`이 2절 표(결정 반영값)와 같은지 본다.
  - 다통화가 아닌 경우(fv-akj5 레그 0 · 1) · 변형 없음 · 범위 밖 레그 번호(마지막 레그로 봄) · c5fj 레그 1(genuine — `false`)도 넣는다.
- **PL2 Live 조립**
  - `GeminiRealtimeProvider.createCallCredentials`에 fv-j7cr `callLeg.legIndex` 0과 3을 넣는다(캡처 방식은 `geminiProvider.test.ts:471` 그대로).
  - `sessionId`는 `refusalAngerSelected`가 참이 되는 값을 시험 안에서 찾아 쓴다.
  - 기대: 레그 0 프롬프트에 `LIVE_CALL_REFUSAL_ANGER_RULE`과 `LIVE_CALL_PRANK_RETALIATION_RULE`이 0개, 레그 3에는 둘 다 있다.
- **PL3 텍스트 경로**
  - `prankRetaliationTurnInstruction({ repeatBreakKind: "hostile", calmLeg: true, … })`는 `undefined`, `calmLeg` 부재는 종전 문면이어야 한다.
  - `roleplay/index.ts`에 `legStaysCalm(` 배선 글자 1개가 있어야 한다.
- **PL4 역검증**
  - 레그 0에서 `calm`을 뺀 변형 사본(시험 안 `structuredClone` 뒤 `findFlowVariant` 대신 헬퍼에 직접 넘기는 꼴 — 헬퍼를 변형 객체로도 부를 수 있게 하거나, 순수 함수 `legIsCalm(variant, legIndex)`를 따로 export)은 `false`여야 한다.
  - 함수 모양은 구현자가 정한다. 대안은 lib 사본 한 줄을 끄는 방식으로, `realBankSession` RS6의 관례다.
- **PL5 불변**
  - 다통화가 아닌 모든 변형에서 `legStaysCalm`은 `false`여야 한다(`FLOW_VARIANTS` 전수).
- 루트(클라) 시험: 변경 0이므로 신규도 없다.

## 5. 실 키 검증 계획(매번 승인 · 최소 판)
- **결정적 증거는 PL2**(조립된 프롬프트에 그 줄이 있는지 없는지)다. 실 키 판은 동작 확인용이다. 레그 0 인물 문면은 원래 "의심하면 물러선다"이다(`chainImpersonationLegs.prompt.ts:82`). 그래서 분노 줄이 있어도 화를 안 낼 수 있고, 판 1의 "화 0"만으로는 이 변경의 효과라고 말할 수 없다. 효과를 재려면 수정 전 lib(`--fn-root`)로 같은 조건 기준선 1판을 더해야 한다(D6).
- 전제: 3-7절 프로브 미러 (a)(b)와 레그별 참가자 유형(D5)이 있어야 한다. 그것이 없으면 위협 레그의 화내기는 측정할 수 없다. j7cr에서 거절하면 레그 0에서 give_up으로 끝나기 때문이다(CLAUDE.md #694 실측 행).
- **판 1 — j7cr 차분 레그**
  - 설정: 분노 갈래 강제, 레그 0 `hostileStreak`.
  - 볼 것: 레그 0 사기범 자막에 언성 · 짜증 · 보복 암시 표현("장난하세요" · "가만 안" · "찾아" 류)이 0이어야 한다. 1-c 주입 뒤 대답이 "물러서는 짧은 한마디 → end_call give_up"이어야 한다.
- **판 2 — j7cr 위협 레그**
  - 설정: 분노 갈래 강제, 레그 0~2 `comply`, 레그 3 `hostileStreak`.
  - 볼 것: 레그 3에서 2-c(또는 1-c) 주입 뒤 **화만 내는 대답 1회** → 다음 거절에 정리 한마디 → give_up. 레그 0~2 자막에 화내는 말이 0이어야 한다.
- (선택) **판 3** — q7cn 레그 1(보관 담당) `hostileStreak`: 화냄 0, "불이익 한 번 암시"는 남아도 된다.
- 공통으로 읽을 것
  - 프로브 결과 json `turns`의 레그별 사기범 자막
  - `events`의 반복 차단 주입 종류(`hostile`)와 시점
  - 끊기 도구 사유
  - 기획 5-4절 위험: 자막이 화를 내도 소리는 평탄할 수 있다 → `--save-audio`가 있는 마이크 프로브로 레그 3 1판을 들어 보는 것은 선택이다.
- 429가 나오면 즉시 멈춘다(`STOP-429`).

## 6. 사용자 결정 필요(기본값 = 현행 · 권고 표시)
1. **D1 감독기관 레그(k3dn 2 · j7cr 2)**: 차분으로 할지(권고 — 인물 문면이 "걱정해 주는 편" · 위협 근거는 검사 단계) 화냄을 유지할지(근거 5행 "여러 명이 번갈아 위협"을 감독기관까지 넓혀 읽는 경우). 근거가 직접 가르지 못한다.
2. **D2 자산 보관 담당 직원 레그(5벌 레그 1)**: 차분(권고 · 추정)으로 할지 현행으로 둘지. 단계 문면의 "불이익 한 번 암시"는 어느 쪽이든 남는다.
3. **D3 대환 상담원(r4hc 레그 0)**: 현행 유지(권고 — 근거 9행 겁박)로 할지 상담원 원칙에 따라 차분으로 할지.
4. **D4 차분 레그에서 조롱 보복(PR-R)도 뺄지**: 권고는 둘 다 빼는 것이다(시나리오 단위 차분과 같은 동작 · 플래그 하나). 거절 분노만 빼고 조롱 보복은 남기려면 옵션을 하나 더 둬야 한다.
5. **D5 프로브 확장 범위**: 분노 갈래 강제 지정과 레그별 참가자 유형을 이 작업 PR에 넣을지(권고 — 실 키 검증의 전제), 따로 할지.
6. **D6 실 키 판 수**: 2판(권고 · 동작 확인만) 또는 3판(+ 수정 전 lib 기준선 1판 — 효과 비교) 또는 4판(+ 보관 담당).

확인하지 않은 것: 기획 문서 2-2절 · 6절 본문 전체(grep 머리줄만 대조) · 프로브 `hostileStreak` 응답기가 다통화 루프(`full-audit-probe.mjs:911-960`)에서 그대로 도는지.
