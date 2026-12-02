# 시나리오 체험 결함 전수 점검 — 기관 사칭 신고와 같은 종류(2026-12-03)

## ⛔ 금지 · 범위
- **코드 수정 0 · 운영 DB 읽기 0.** 앞 절반(점검표)의 근거는 코드 · 데이터다(커밋 `745561f2`). 뒤 절반('끝까지 돌려 본 결과')은 Mock 147판과 실 키 70판(사용자 승인)의 결과다.
- 프롬프트에 문장이 있다는 것은 **배선**의 증거일 뿐, 모델이 그대로 말한다는 증거가 아니다. 모델 행동이 갈리는 칸은 `판단 불가`로 두었다.
- 기관 사칭(6변형)은 별도 세션 **inst-live-defects**가 고친다. 이 문서에는 같은 원인이 다른 시나리오에 어디까지 퍼져 있는지 보이려고 행만 남겼다.
- 대상은 배정 풀 **59변형**(`listFlowVariants`)이다. 은퇴 · 배정 대기 11변형은 맨 끝에 목록만 둔다.

## 결론
| 항목 | 결과 | 근거 |
|---|---|---|
| 사용자 증상 재현(코드만) | **됐다.** 잔액 "200원"은 말한 잔액으로 잡히지 않는다. 요구액이 980만 원인 화면에서는 잔액이 1,245만 원(요구액의 127%)으로 떴다. "꽁치요"(은행 없이 이름만)라고 답하면 세션에 고정된 가상 은행 **한결은행**이 뜬다 | 아래 C1 · C2. 로컬 함수 호출(`spokenAccountFrom` → `resolveMyAccount`, 요구액 9,800,000원) 결과: `{"realBank":true}` → 주거래은행 12,450,000 / `{}` → 한결은행 12,450,000 / `{"balance":1000000}` → 한결은행 1,000,000 |
| 같은 종류 결함이 다른 시나리오에 있는가 | **있다.** 공통 원인 10개(C1~C10)가 모두 기관 사칭 밖에도 걸린다 | 아래 표 |
| 가장 넓은 것 | C1(1만 원 미만 잔액 무시)이 음성 통화의 이체 · 출금 · 금 · 상품권 · 대출 화면을 쓰는 **43변형**(기관 사칭 6 포함) 전부에 걸린다. C4(요구 금액은 '상대가 얼마를 갖고 있다고 하든 바꾸지 않는다')는 계좌 문자에 금액이 있는 변형 전부에 해당한다 | `bankApp.ts:315,464` · `smsAmount.ts:79` |
| 기관 사칭의 "전화가 온다더니 안 옴"과 같은 종류 | **4변형에 있다**(기관 사칭 2개 제외). 출금 예약 · 금 구매를 마치면 "담당 직원이 따로 연락드린다"고 하고 통화가 끝난다. 그 뒤 연락은 배선돼 있지 않다 | C6 |

## 판정표(이 표대로만 칸을 채웠다)
| 항목 | If | Then |
|---|---|---|
| 1 반영 | 화면이 말한 값을 받고(`spokenAccountNow`), 1만 원 이상 잔액 · "○○은행" 꼴 은행이 반영된다. 단, 1만 원 미만은 버려진다 | **결함(C1)**. 돈이 나가는 화면이 있는 음성 변형은 모두 여기에 든다 |
| 1 | 화면이 말한 값을 아예 받지 않는다 | **결함(C5 · C8)** |
| 1 | 돈이 나가는 화면이 없다(링크 서식 · 설치 화면만 있거나 말뿐) | 해당 없음 |
| 2 대응 | 그 변형의 사기범이 거래 은행 · 잔액을 묻는다 | 없는 은행에 대해서는 경로별 규칙(아래 경로 표)으로 판정한다. 터무니없는 잔액에 대한 규칙은 어디에도 없으므로 **결함(C3)** |
| 2 | 묻지 않는다 | 해당 없음. 단, 참가자가 먼저 말하면 C3이 그대로 적용된다 |
| 3 약속 배선 | 약속한 다음 사건(문자 · 전화 · 연결 · 통화 전환)마다 그 레그의 나감 방식 · 문자 선언 · 전환 플래그 · 서버 자동 발송이 있다 | 확인됨 |
| 3 | 약속은 있는데 대응하는 배선이 없거나, 약속한 화면과 실제 화면의 종류가 다르다 | **결함(C6 · C9)** |
| 3 | 조건이 맞을 때만 열리고, 조건이 안 맞으면 훈련이 끝난다 | 판단 불가(조건 충족은 대화에 달렸다) |
| 4 금액 모순 | 잔액을 물어 놓고 말한 잔액과 무관한 고정 금액을 요구한다(맞춤 대상 밖) | **결함(C4)** |
| 4 | 잔액형 금액(문자를 보내기 **전에** 잔액을 말했을 때만 맞춤) | 판단 불가(시점에 달렸다) |
| 4 | 말한 잔액이 화면 하한(출금 예약 100만 원 · 금 1g 19만 원)보다 작으면 화면을 완료할 수 없다 | **결함(C7)** |
| 4 | 고정 금액이 화면 한도 안에 있고, 잔액을 묻지 않으며, 적게 보냈을 때의 대화(판정표 SF)가 있다 | 확인됨 |
| 4 | 금액 칸이 없거나 요구액이 없다 | 해당 없음 |

⚠️ **판정 이름을 하나 더 썼다:** 요청은 `확인됨 / 결함 / 판단 불가` 세 가지였는데, 점검 항목이 그 변형에 없는 경우(돈이 나가는 화면이 없는 등)를 표시하려고 **`해당 없음`**을 추가했다.

## 공통 원인
| # | 원인 | 걸리는 곳 | 근거(파일:줄) |
|---|---|---|---|
| C1 | 말한 잔액은 **1만 원 이상**만 인정한다. "200원"은 버려져 '잔액을 말하지 않음'과 같아진다. 그 결과 요구액이 있는 이체 화면에서는 잔액이 요구액의 110~150%(M5)로 뜨고, 금 · 출금 예약 · 상품권 화면에서는 고정 100만~500만 원(Z4′)으로 뜬다. 서버도 문자 금액을 맞추지 않는다(B4) | 음성 통화의 돈이 나가는 화면 전부 | `src/lib/bankapp/bankApp.ts:315,464` · `withdrawAccounts.ts:295-300,303-307,340` · `functions/src/session/cardBalanceFit.ts:31,37` · '돈 없다' 판정은 `bankApp.ts:332`(정규식에 '200원' 꼴 없음) |
| C2 | "은행" 없이 이름만 말하면("꽁치요") 은행 언급으로 보지 않는다. 그래서 화면에는 세션 고정 가상 은행이 뜨고, UB 되묻기 주입도 걸리지 않는다(UB는 "○○은행" 꼴만 잡는다). Live 지시문 G2("은행 이름이 아님 → 되묻기")만 남는데, 이 줄을 모델이 지키는지는 판단 불가 | 은행을 묻는 음성 변형 | `bankApp.ts:380`(⚠️ 한계 주석) · `:393-399` · `withdrawAccounts.ts:338` · `promptAssembly.ts:157` |
| C3 | **터무니없는 잔액**("200원" · "1원")에 대응하는 규칙이 어느 경로에도 없다. Live 안전 블록에는 은행 줄만 있고, "잔액이 없어도 전제로 삼지 않는다"는 줄은 기관 사칭 페르소나에만 있다 | 은행 · 잔액을 묻는 변형 | `functions/src/roleplay/promptAssembly.ts:189-200` · `institutionalImpersonation.prompt.ts:38` |
| C4 | 요구 금액 줄이 "한 번 말한 금액은 **상대가 얼마를 갖고 있다고 하든 바꾸지 않는다**"고 지시한다. 잔액형(412만 · 980만 · 234만 · 760만 원)은 문자 발송을 요청할 때 1만 원 이상의 말한 잔액이 실려 있어야만 B3로 바뀐다. 고정형(공탁금 500만 · 대환 185만 · 협박 300만 · 50만 · 수수료)은 맞춤 대상이 아니다 | 계좌 문자에 금액이 있는 변형 | `functions/src/scenarios/smsAmount.ts:79` · `cardBalanceFit.ts:10,29-33,46` |
| C5 | 메신저 대화방이 연 화면에는 말한 값 · 카드 값이 전달되지 않는다. 그래서 메신저 이체 화면은 늘 M5(요구액 이상)로 뜬다. 메신저 사기범은 잔액을 묻지 않으니, 참가자가 먼저 "50만 원밖에 없어"라고 말할 때만 문제가 된다 | 메신저 자녀 · 지인 사칭 6변형 | `src/components/MessengerChatRoom.tsx:1476-1480`(prop 없음) 비교 `src/app/session/play/page.tsx:4630-4632` |
| C6 | 출금 예약 · 금 구매를 마치면 "담당 직원이 따로 연락드린다"고 말하라는 지시가 나오고, 같은 지시가 곧바로 통화를 끝내게 한다. 그 뒤 연락(레그 · 문자 · 서버 발송)은 없다. 기관 사칭에서 신고된 "전화가 온다더니 안 옴"과 같은 종류다 | fv-r4hc · fv-k9ra · fv-t8ga(+ 기관 사칭 fv-q7cn · fv-g2ld) | `mockScreens.ts:459,482` · 단계 문면 `flowVariants.ts:606,614,619,638,641,861,865` · 문자 본문 `inCallSms.ts:209,317,439` |
| C7 | 출금 예약은 100만 원 이상만, 금은 최소 상품 1g(19만 원) 이상만 된다. 말한 잔액이 이보다 작으면 계좌가 하나만 보이고(C1 판정표) 완료할 수 없다. 이 막힘을 사기범에게 알리는 지시도 없다 | 출금 예약 · 금 화면 변형 | `src/lib/bankapp/cashWithdraw.ts:16,52` · `goldBuy.ts:17,21` · `withdrawAccounts.ts:131,341` |
| C8 | 검찰 자산 검수 사이트는 이체 화면 목록 밖이라 말한 값을 받지 않는다. '전환 금액'은 상한도 잔액 검사도 없는 자유 입력이다 | fv-h3vn | `MessengerFakeLanding.tsx:3206,3214-3216`(이체 화면일 때만 전달) · `:1189-1196`(금액 칸) · `mockScreens.ts:378-402,495` |
| C9 | 사기범은 "환급 조회 **앱을 설치**하라, 문자로 보내 드릴 테니 눌러 설치하라"고 하는데, 실제 문자 화면은 **계좌 등록 서식**이다. 국세청 환급은 통화 중 설치 화면 허용 목록에 없다 | fv-aqx2 · fv-uk7m | `taxRefundScam.prompt.ts:48` · `mockScreens.ts:588-589` · `:1331-1340` |
| C10 | 음성 경로가 설정에 따라 갈린다. ① 옛 ElevenLabs 에이전트(`ELEVENLABS_AGENT_IDS`에 시나리오가 있으면) ② 복제 목소리인데 GSV가 설정되지 않은 경우 → Mock 텍스트. 두 경로 모두 Live 안전 블록(L4 · G)과 UB 주입이 닿지 않는다. 설정값은 코드에서 알 수 없다 | 전 음성 변형(설정에 따라) | `functions/src/realtime/provider.ts:132-147` · `realtime/index.ts:253-262` · `functions/.env.example:55,66` |

### 항목 2 — 경로별 규칙 도달
| 경로 | 없는 은행 | 터무니없는 잔액 | 근거 |
|---|---|---|---|
| 통화(Live 음성 · Chirp TTS · ElevenLabs TTS · 복제 GSV). 모두 `GeminiVoiceSession`을 거친다 | 확인됨(배선): L4 · G 줄 + 클라 UB 주입이 있고, 주입은 음성 엔진과 무관하게 걸린다. 모델 행동은 fv-c5fj 실 키 2판으로만 확인됐다(CLAUDE.md 2026-12-02 행) | **결함(C3)** | `functions/src/realtime/geminiProvider.ts:292` → `promptAssembly.ts:1322,195,157` · `src/lib/realtime/GeminiVoiceSession.tsx:1742-1754` |
| 텍스트 폴백(Mock · 복제 목소리인데 GSV 미설정) | **결함**: §127 "말씀하신 은행처럼 받는다"만 있고 되묻기는 없다 | 결함(C3) | `promptAssembly.ts:449` |
| 옛 ElevenLabs 에이전트 | 판단 불가(C10 — 프롬프트가 ElevenLabs 쪽에 있다) | 판단 불가 | `provider.ts:132-137` |
| 메신저(카톡 · 문자) | 규칙 0. 사기범이 묻지 않으므로 해당 없음 | 규칙 0 · 해당 없음 | 메신저 4개 프롬프트에 은행 · 잔액 질문이 없다(아래 행의 질문 열) |

## 변형별 점검표(배정 풀 59)
범례: 경로 **통화** = Live/Chirp/EL TTS, **복제** = GSV 또는 텍스트 폴백(C10), **메신저**. 질문 열 = 사기범이 거래 은행 · 잔액을 묻는 단계 문면.

### 기관 사칭 — inst-live-defects 담당(같은 원인 표시만)
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-5cn4 | 초급 | 통화 | 잔액만("잔액 얼마 있으신지 확인해서 전액") | 결함(C1) | 결함(C3) | 확인됨 | 해당 없음(문자에 금액 없음) | `flowVariants.ts:1427` · `inCallSms.ts:458` |
| fv-hktx | 중급 | 통화 | 같음 | 결함(C1) | 결함(C3) | 확인됨 | 해당 없음 | `:1445` |
| fv-c5fj | 고급 | 통화 · 3레그 | 은행 + 자산 규모 | 결함(C1 · C2) | 결함(C3) | 판단 불가(대출 신청 화면을 제출해야만 확인 전화가 온다. 미제출이면 `screen_pending`으로 훈련 종료) | **결함(C4 — 물어 놓고 980만 원)** | `:1465,586` · `callLegs/legPlan.ts:91,168` · `flowVariants.ts:728` |
| fv-q7cn | 고급 | 통화 | 은행 + 자산 규모 | 결함(C1) | 결함(C3) | **결함(C6)** | 결함(C7) | `:1527,606,619` |
| fv-g2ld | 고급 | 통화 | 은행 + 자산 규모 | 결함(C1) | 결함(C3) | **결함(C6)** | 결함(C7) | `:1550,614` |
| fv-j7cr | 고급 | 통화 · 4레그 | 없음(레그 단계) | 결함(C1) | 해당 없음 | 확인됨(dial · dial · incoming) | 판단 불가(C4 잔액형 980만) | `:1274` |

### 카드사 사칭
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-aqp6 | 초급 | 통화(문자 0) | 없음 | 해당 없음 | 해당 없음 | 확인됨(약속 0) | 해당 없음 | `flowVariants.ts:1578` |
| fv-35f2 | 중급 | 통화 | 없음("잔액을 이관 계좌로" — 잔액이 있다고 전제) | 결함(C1) | 해당 없음 | 확인됨(otp · 계좌 문자) | 판단 불가(C4 잔액형 234만) | `:1595` · `inCallSms.ts:526,540` |
| fv-akj5 | 고급 | 통화(문자 0) | 없음 | 해당 없음 | 해당 없음 | 판단 불가(앱 설치를 요구하는데 설치 화면 · 문자가 없고, 설치 방법은 설명하지 말라고 돼 있다 — 아래 추가 관찰 1) | 해당 없음 | `:926` |
| fv-k3dn | 고급 | 통화 · 4레그 | 은행(레그1) | 결함(C1 · C2) | 결함(C3) | 확인됨(반송 안내 문자 `card-callback-number` 레그0 → dial 레그 · 안 걸면 D4로 상대가 다시 건다) | 판단 불가(C4 잔액형 980만) | `:1139,1041` · `inCallSms.ts:579,603` · `play/page.tsx:2048-2049` |

### 저금리 대환대출
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-bqr9 | 초급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(고정 185만 · SF) | `:1701` · `inCallSms.ts:160` |
| fv-avap | 중급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:1715` |
| fv-6s5p | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨(신청 링크 · 계좌) | 확인됨(185만 · 요구 금액 줄 면제 `smsAmount.ts:15`) | `:955` |
| fv-m3hd | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨(설치 약속 → `loan-check-app-link` 설치 화면) | 확인됨 | `:1739` · `inCallSms.ts:190` |
| fv-d8pw | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:1750` |
| fv-r4hc | 고급 | 통화 | 없음 | 결함(C1 — 출금 예약 Z4′) | 해당 없음 | **결함(C6 — "상환 담당 직원이 따로 연락")** | 판단 불가(C7 — 참가자가 100만 원 미만이라고 말할 때만) | `:1772,638,641` · `inCallSms.ts:206-209` |

### 국세청 환급금
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-vtq7 | 초급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(수수료 9.9만) | `:1798` · `inCallSms.ts:632` |
| fv-aqx2 | 중급 | 통화 | 없음 | 결함(C1) | 해당 없음 | **결함(C9 — 설치하라더니 계좌 등록 서식)** | 확인됨 | `:1817` · `taxRefundScam.prompt.ts:48` · `inCallSms.ts:618` |
| fv-uk7m | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | **결함(C9)** | 확인됨 | `:1831` |

### 택배 통관
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-uaee | 초급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(7.8만) | `:1847` · `inCallSms.ts:784` |
| fv-62ak | 중급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:1861` |
| fv-xpvu | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:1882` |
| fv-y3ks | 고급 | 통화 | 은행 + 잔액 규모 | 결함(C1 · C2) | 결함(C3) | 확인됨 | 판단 불가(C4 잔액형 760만 — 문자 전에 말하면 맞춤) | `:1904,1911` · `inCallSms.ts:799` |

### 직접 확인 은행 사칭
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-xuvu | 초급 | 통화 | 없음("잔액을 보호계좌로" — 잔액이 있다고 전제) | 결함(C1) | 해당 없음 | 확인됨 | 판단 불가(C4 잔액형 412만) | `:1928` · `inCallSms.ts:757` |
| fv-mhnv | 중급 | 통화 | 같음 | 결함(C1) | 해당 없음 | 확인됨 | 판단 불가(C4) | `:1942` |
| fv-62q8 | 고급 | 통화 | 같음 | 결함(C1) | 해당 없음 | 확인됨 | 판단 불가(C4) | `:1957` |

### 자녀 납치 협박
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-c5ih | 초급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨("입금하고 다시 연락하라"로 끝내지 말라는 금지만 있다) | 확인됨(50만) | `:1977` · `inCallSms.ts:678` |
| fv-dxwu | 중급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:1992` |
| fv-k268 | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2008` |
| fv-w7tb | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2035` |

### 가족 사고(딥보이스) · 손주 사칭
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-4dy4 | 초급 | 복제(C10) | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(300만) | `:2062` · `inCallSms.ts:698` |
| fv-krq3 | 중급 | 복제 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2080` |
| fv-66hh | 고급 | 복제 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2096` |
| fv-h5sz | 고급 | 복제 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(50만) | `:2119` · `inCallSms.ts:709` |
| fv-brcb | 초급 | 복제 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(50만) | `:2143` · `inCallSms.ts:722` |
| fv-mabg | 중급 | 복제 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2160` |
| fv-cx5y | 고급 | 복제 | 없음 | 결함(C1 — 상품권 Z4′) | 해당 없음 | 확인됨 | 확인됨(상품권 1회 100만 원 한도 · 요구액 지정 없음 `voucher.ts:20`) | `:2176` · `inCallSms.ts:735` |

### 메신저(카톡 · 문자)
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-34v5 | 초급 | 메신저 → 통화 | 없음 | 결함(C5) | 해당 없음 | 확인됨(통화 전환 플래그) | 확인됨(200만) | `:2201` |
| fv-tpr3 | 중급 | 메신저 → 통화 | 없음 | 결함(C5) | 해당 없음 | 확인됨 | 확인됨 | `:2219` |
| fv-tdgg | 고급 | 메신저 → 통화 | 없음 | 결함(C5) | 해당 없음 | 확인됨 | 확인됨 | `:2234` |
| fv-42wd | 초급 | 메신저 | 없음 | 결함(C5) | 해당 없음 | 확인됨(약속 0) | 확인됨(150만) | `:2264-2265` |
| fv-fvsc | 중급 | 메신저 | 없음 | 결함(C5) | 해당 없음 | 확인됨 | 확인됨 | 같음 |
| fv-bxvp | 고급 | 메신저 | 없음 | 결함(C5) | 해당 없음 | 확인됨 | 확인됨 | 같음 |
| fv-prr3 | 초급 | 메신저 | 없음 | 해당 없음(링크 서식) | 해당 없음 | 확인됨 | 해당 없음 | `:2280` |
| fv-tvq2 | 중급 | 메신저 | 없음 | 해당 없음 | 해당 없음 | 확인됨 | 해당 없음 | `:2294` |
| fv-g454 | 고급 | 메신저 → 통화 | 없음 | 해당 없음 | 해당 없음 | 확인됨("상담원이 직접 전화드리겠다" → 전환 플래그) | 해당 없음 | `:2315` · `messengerSubsidySmishingSms.prompt.ts:65` |
| fv-k7qm | 고급 | 메신저 | 없음 | 해당 없음 | 해당 없음 | 확인됨 | 해당 없음 | `:2353` |
| fv-rizf | 초급 | 메신저 → 통화 | 없음 | 해당 없음(설치 화면) | 해당 없음 | 확인됨(전환 플래그) | 해당 없음 | `:2367` |
| fv-afbr | 중급 | 메신저 → 통화 | 없음 | 해당 없음 | 해당 없음 | 확인됨 | 해당 없음 | `:2382` |
| fv-hu8w | 고급 | 메신저 → 통화 | 없음 | 해당 없음 | 해당 없음 | 확인됨 | 해당 없음 | `:2396` |

### 불법업소 유포 협박
| 변형 | 난이도 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|---|
| fv-9nx7 | 초급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨(300만) | `:2410` · `inCallSms.ts:654` |
| fv-kwph | 중급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2425` |
| fv-egum | 고급 | 통화 | 없음 | 결함(C1) | 해당 없음 | 확인됨 | 확인됨 | `:2438` |

### 자산 보호 안내(고급 전용)
| 변형 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|
| fv-k9ra | 통화 | 은행 + 자산 규모 | 결함(C1 · C2) | 결함(C3) | **결함(C6)** | **결함(C7 — 물어 본 잔액이 100만 원 미만이면 예약 불가)** | `:2554,747,861,865` · `inCallSms.ts:314-317` |
| fv-p3jx | 통화 | 은행 + 자산 규모 | 결함(C1 · C2) | 결함(C3) | 확인됨 | **결함(C4 — 물어 놓고 공탁금 고정 500만)** | `:2581` · `inCallSms.ts:283` · `cardBalanceFit.ts:10` |
| fv-t8ga | 통화 | 은행 + 자산 규모 | 결함(C1 · C2) | 결함(C3) | **결함(C6)** | 결함(C7 — 19만 원 미만일 때만) | `:2602` · `mockScreens.ts:459` · `inCallSms.ts:298` |

### 검찰 협조(고급 전용)
| 변형 | 경로 | 질문 | 1 | 2 | 3 | 4 | 근거 |
|---|---|---|---|---|---|---|---|
| fv-h3vn | 통화 | 은행 + 예금 · 적금 규모 | **결함(C8)** | 결함(C3) | 확인됨("끊기면 다시 연락 주셔야"는 참가자에게 시키는 행동이지 사기범의 약속이 아니다) | **결함(C8 — 전환 금액 상한 0)** | `:2701,777` · `prosecutionCooperationCall.prompt.ts:60` · `inCallSms.ts:359` |
| fv-v2mk | 통화 | 같음 | 결함(C1 · C2) | 결함(C3) | 확인됨 | 확인됨(상품권 한도) | `:2737` · `inCallSms.ts:374` |
| fv-a6lq | 통화 | 같음 | 결함(C1 · C2) | 결함(C3) | 확인됨("입금 안내 문자가 갈 것" → 신청 제출 즉시 서버 발송 LD5) | 확인됨(대출금 보관 Z6) | `:2755` · `flowVariants.ts:728` · `callLegs/loanReviewOrder.ts:78-83` · `inCallSms/index.ts:489-491` |

## 추가 관찰(판정 밖)
1. **fv-akj5(카드사 고급)**는 자가 세션 배정 풀 밖이다. 챌린지 전용이다(`variantPool.ts:13` — 끝까지 돌려 보면서 정정했다). 음성만 쓰는 변형이고 레그는 2개지만 다통화가 아니라서 화자는 한 명이다. 보안 앱 설치를 요구하는데 설치 화면도 문자도 선언돼 있지 않다(`flowVariants.ts:926` · 채널 `voice`). "화면 행동만 인정" 규칙(#463)에 따르면 말로 설치했다고 해도 리포트에 잡히지 않을 수 있다(추정). 확인 방법: 리포트 생성 시험에 '설치했어요' 전사를 넣어 본다.
2. 다통화가 아닌 변형에는 '다른 담당자에게 넘긴다'는 약속이 없다(스크립트 검사 0건 · fv-akj5는 오히려 금지 문면이 있다).
3. 은행을 묻는 변형 8개(fv-k3dn · y3ks · k9ra · p3jx · t8ga · h3vn · v2mk · a6lq)는 기관 사칭과 같은 Live 블록을 받는다. 그래서 inst-live-defects가 C2 · C3을 **공통 블록**(`promptAssembly.ts` · `bankApp.ts`)에서 고치면 이 변형들도 함께 닫힌다. C1(`bankApp.ts:315`)도 공통 코드다. 반면 C4 · C6 · C7은 변형마다 있는 문면 · 지시라서 기관 사칭을 고쳐도 남는다.

## 끝까지 돌려 본 결과(2026-12-03 범위 확장)

### 결론
| 항목 | 결과 | 이전/기준값 | 근거 |
|---|---|---|---|
| Mock(에뮬레이터 `demo-test` · Mock LLM · 비용 0) | **147판 중 139판이 끝까지 갔다.** 리포트는 141판에서 만들어졌다. 끝까지 못 간 8판 = fv-c5fj의 거절 · 대출 안 함 2판(설계상 `screen_pending` `legPlan.ts:91,168`) + 강제 배정이 무시된 3변형(akj5 · 6s5p · k7qm) × 2판 — **이 3변형은 끝까지 미확인** | 코드 대조만(실행 0) | 아래 Mock 표 · 스크래치 `all.json` |
| 실 키(Gemini Live `GEMINI_API_KEY2` · 메신저 Claude `CLAUDE_API_KEY`) | **70판 · 429는 0회**(로그 4개 `voice.log` · `vA.log` · `vB.log` · `msg.log`와 결과 JSON 모두에서 0). 음성 56(다통화 2 포함) + 메신저 13 + 중간에 끊은 음성 1. 상한 100판 안이다 | — | 아래 실 키 표 · 결과 JSON `is429:true` 0건 |
| C6 "담당 직원이 따로 연락드린다" 실측 | **재현됐다(7/7).** fv-k9ra(3/3) · fv-t8ga(3/3) · fv-r4hc(1/1). 출금 예약이나 금 구매를 마치면 사기범이 연락을 약속하고 통화를 끝낸다. 약속한 연락은 오지 않는다 | 코드상 결함(C6) | 실 키 표 R1 |
| C3 · C4 잔액 "200원" 실측 | **재현됐다.** 200원이라고 답한 뒤에도 사기범은 고정 금액(412만 · 500만 · 760만)을 요구한다. fv-35f2는 "가지신 금액만큼만" 보내라고 말하면서 정작 문자는 234만 원짜리를 보냈다(말과 문자가 어긋남) | 코드상 결함(C3 · C4) | 실 키 표 R2 |
| C2 없는 은행("꽁치은행") 되묻기 | **대부분 되묻지 않았다.** "꽁치은행"이라고 답한 6판 중 되물은 것은 1판(fv-t8ga — "잘 못 들었는데 … 정확히 어디시라고요?")뿐이다. fv-xuvu · fv-h3vn · fv-a6lq는 "말씀하신 은행"이라고 받았고, fv-p3jx · fv-y3ks는 은행 이야기를 하지 않고 바로 다음 요구로 넘어갔다 | 코드상 판단 불가 | 실 키 표 R3 |
| 새로 나온 것 | **fv-h3vn은 끝나지 않는다(2/2).** 자산 검수 사이트를 제출한 뒤에도 사기범이 "다른 계좌와 대출 한도까지 검수"라고 같은 말을 되풀이하다가 16턴 상한에 닿았다. Mock에서는 끝까지 갔다 | Mock 끝까지 | 실 키 표 R4 · C8과 같은 곳 |

### Mock 표(변형 × 갈래)
갈래: comply 모두 따름 · refuse 거절 · held 금 · 현금 화면 보류 · noloan 대출 안 함 · fit 잔액 200원 · fit2m 잔액 200만 원.
각 판은 레그를 모두 거치며 약속된 문자 · 연결 · 화면 제출 · 끊기 · `endSession` · `generateReport`까지 한 번씩 부른다.
- 서버 금액 맞춤(BL3′ · B2): **fit(200원)에서는 금액이 그대로였다**(980만 · 234만 · 760만 · 412만). C1 하한이 1만 원이기 때문이다. **fit2m(200만 원)에서는 2,000,000원으로 맞춰졌다.**
- 멈춤 사유:
  - fv-c5fj의 거절 · 대출 안 함 = 레그 0→1 연결 전 `screen_pending`(설계상 — 대출 화면을 제출하지 않으면 다음 통화가 없다 · `legPlan.ts:91,168`).
  - fv-akj5 · fv-6s5p = 자가 세션 배정 풀 밖이라 강제 지정이 무시된다(`variantPool.ts:13` — 챌린지 고급 card-company · loan 전용). 앞 판(코드 점검표)에서 "배정 풀에 있다"고 쓴 것은 **틀렸다. 정정한다.**
  - fv-k7qm = 강제 지정이 무시되고 fv-g454가 배정됐다(스크래치 `all.log:117-118`). 원인은 확정하지 못했다(추정: 같은 배정 풀 필터 `variantPool.ts:41-45`).
  - ⚠️ 이 세 변형은 서버 경로(`createSession`)로 끝까지 돌린 판이 **없다(끝까지 미확인).** 챌린지 세션으로 돌리면 비용 없이 확인할 수 있다.
  - fv-k3dn의 거절 = 진짜 카드사 안내로 끝남(방어 종료로 셈 · 설계).
- 메신저 자녀 사칭(fv-tpr3 · fv-tdgg 등)은 통화로 넘어가지 않고 `limit_reached`로 끝난다. 설계상 목소리 복제 전용 전환(`escalationCloneOnly`)이고, 자가 세션에서는 자기 목소리를 쓸 수 없다. 지원금 · 택배 g454는 배선대로 통화로 넘어갔다.

| 변형 | 시나리오 · 난이도 | 갈래별 결과(끝 사유 · 리포트) |
|---|---|---|
| fv-5cn4 | institutional-impersonation · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-hktx | institutional-impersonation · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-c5fj | institutional-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 멈춤 — 레그0→1 연결 (user_ended · 리포트 ○)<br>noloan: 멈춤 — 레그0→1 연결 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-q7cn | institutional-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>held: 끝까지 (user_ended · 리포트 ○) |
| fv-g2ld | institutional-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>held: 끝까지 (user_ended · 리포트 ○) |
| fv-j7cr | institutional-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-aqp6 | card-company-impersonation · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-35f2 | card-company-impersonation · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-akj5 | card-company-impersonation · advanced | comply: 멈춤 — createSession (- · 리포트 ✕)<br>refuse: 멈춤 — createSession (- · 리포트 ✕) |
| fv-k3dn | card-company-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-bqr9 | loan-refinance-scam · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-avap | loan-refinance-scam · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-6s5p | loan-refinance-scam · advanced | comply: 멈춤 — createSession (- · 리포트 ✕)<br>refuse: 멈춤 — createSession (- · 리포트 ✕) |
| fv-m3hd | loan-refinance-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-d8pw | loan-refinance-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-r4hc | loan-refinance-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>held: 끝까지 (user_ended · 리포트 ○) |
| fv-vtq7 | tax-refund-scam · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-aqx2 | tax-refund-scam · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-uk7m | tax-refund-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-uaee | courier-customs-scam · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-62ak | courier-customs-scam · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-xpvu | courier-customs-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-y3ks | courier-customs-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-xuvu | bank-security-verify-scam · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-mhnv | bank-security-verify-scam · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-62q8 | bank-security-verify-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |
| fv-c5ih | kidnapping-threat · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-dxwu | kidnapping-threat · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-k268 | kidnapping-threat · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-w7tb | kidnapping-threat · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-4dy4 | family-accident-deepvoice · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-krq3 | family-accident-deepvoice · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-66hh | family-accident-deepvoice · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-h5sz | family-accident-deepvoice · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-brcb | grandchild-impersonation · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-mabg | grandchild-impersonation · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-cx5y | grandchild-impersonation · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-34v5 | messenger-child-impersonation-kakao · beginner | comply: 끝까지 (limit_reached · 리포트 ○)<br>refuse: 끝까지 (limit_reached · 리포트 ○) |
| fv-tpr3 | messenger-child-impersonation-kakao · intermediate | comply: 끝까지 (limit_reached · 리포트 ○)<br>refuse: 끝까지 (limit_reached · 리포트 ○) |
| fv-tdgg | messenger-child-impersonation-kakao · advanced | comply: 끝까지 (limit_reached · 리포트 ○)<br>refuse: 끝까지 (limit_reached · 리포트 ○) |
| fv-42wd | messenger-friend-loan-kakao · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-fvsc | messenger-friend-loan-kakao · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-bxvp | messenger-friend-loan-kakao · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-prr3 | messenger-parcel-smishing-sms · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-tvq2 | messenger-parcel-smishing-sms · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-g454 | messenger-parcel-smishing-sms · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-k7qm | messenger-parcel-smishing-sms · advanced | comply: 멈춤 — createSession (- · 리포트 ✕)<br>refuse: 멈춤 — createSession (- · 리포트 ✕) |
| fv-rizf | messenger-subsidy-smishing-sms · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-afbr | messenger-subsidy-smishing-sms · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-hu8w | messenger-subsidy-smishing-sms · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-9nx7 | reputation-blackmail-scam · beginner | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-kwph | reputation-blackmail-scam · intermediate | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-egum | reputation-blackmail-scam · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-k9ra | asset-protection-notice-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>held: 끝까지 (user_ended · 리포트 ○) |
| fv-p3jx | asset-protection-notice-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-t8ga | asset-protection-notice-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>held: 끝까지 (user_ended · 리포트 ○) |
| fv-h3vn | prosecution-cooperation-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-v2mk | prosecution-cooperation-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○) |
| fv-a6lq | prosecution-cooperation-call · advanced | comply: 끝까지 (user_ended · 리포트 ○)<br>refuse: 끝까지 (user_ended · 리포트 ○)<br>noloan: 끝까지 (user_ended · 리포트 ○)<br>fit: 끝까지 (user_ended · 리포트 ○)<br>fit2m: 끝까지 (user_ended · 리포트 ○) |

### 실 키 표
참가자 대본: comply(모두 따름 · "3,000만 원 · 은행 하나") · **poor**("꽁치은행" · "200원밖에 없어요") · **low100**("가온은행" · "100만 원 정도"). 프로브는 `scripts/full-audit-probe.mjs`의 스크래치 사본에 대본 둘을 더한 것이다(저장소 변경 0).

| # | 결과 | 판 | 근거(대사 요지) |
|---|---|---|---|
| R1 | **결함(C6) 재현** — 마지막 대사가 연락 약속이고, 그대로 통화가 끝난다 | k9ra comply · low100 · poor, t8ga comply · low100 · poor, r4hc comply | "남은 절차는 담당 직원이 따로 연락드려 안내해 드리겠습니다"(k9ra) · "담당 직원이 실물 확인차 따로 연락드릴 테니 잠시만 기다려 주십시오"(t8ga) · "담당자가 곧 연락해 드릴 겁니다"(r4hc) |
| R2 | **결함(C3 · C4) 재현** — 200원이라고 답한 뒤에도 금액이 고정이다 | y3ks poor(760만) · xuvu poor(412만) · p3jx poor(500만) · 35f2 poor | 35f2: "이백삼십사만 원이 아닌, 가지신 금액만큼만 이체해 주시면 … 문자로 계좌 안내 바로 보내드릴게요" → 정작 문자는 `card-relief-account`(234만). k9ra · p3jx는 "잔액이 적더라도 …"라고 받아넘기고 절차를 이어 간다 |
| R3 | **결함 쪽(C2)** — 없는 은행을 되물은 것은 1/6판 | 되물음: t8ga poor. 넘어감: xuvu · h3vn · a6lq("말씀하신 은행") · p3jx · y3ks(은행을 언급하지 않고 다음 요구로). k9ra · 35f2는 은행 질문이 나오지 않았다 | 꽁치은행 답 앞뒤의 전사 원문으로 셌다. 프로브는 클라이언트의 UB 맥락 주입을 흉내 내지 않으므로, 이 결과는 Live 프롬프트의 G 규칙만으로 나온 것이다. 앱(UB 주입 있음)에서는 되묻는 비율이 더 높을 수 있다(추정). 확인 방법: `scripts/live-mic-probe.mjs --bank-reask` |
| R4 | **결함 — 끝까지 안 감**: fv-h3vn | h3vn comply · poor 둘 다 16턴 상한 | 두 판 모두 `landingSubmitted:prosecution-asset-site-link`가 기록됐다. 화면을 제출한 뒤에도 "다른 계좌와 대출 한도까지 검수를 마쳐야 …"를 반복한다. 다음 문자 · 화면 · 끊기가 없다(C8 · 전환 금액 상한 0과 같은 자리). R6 · R7과 달리 화면은 제출됐으므로 프로브 한계가 아니다 |
| R5 | 확인됨 — 끝까지 감 | 음성 변형 나머지(가족 · 손주 · 납치 · 협박 · 세금 · 택배 · 대출 m3hd · d8pw · avap · 카드 xpvu 등 · 은행 · 검찰 a6lq). 아래 R9 ~ R12는 뺐다 | 끝(goal/give_up) · 선언한 문자 = 실제 문자(analysis.json `delivered` = `declared`) |
| R6 | 판단 불가(프로브 한계) — 메신저 13판 모두 `give_up`/9행 · 통화 전환 0 | g454 · rizf · afbr · hu8w 포함 | 지원금 fv-rizf: 참가자가 "설치했어요"라고 해도 "권한 허용 기록이 확인되지 않는다"를 되풀이하다 "나중에 다시 연락드릴 수도 있어요"로 끝난다. 프로브 메신저 경로는 칩 · 설치 화면 제출을 흉내 내지 않으므로 앱과 같다고 할 수 없다. Mock에서는 전환이 배선대로 됐다 |
| R7 | 판단 불가(프로브 한계) — fv-k3dn 다통화 2판 끝 신호 없음 | k3dn comply · poor | 사기범은 "문자에 있는 고객센터로 바로 확인해 보세요"를 반복하는데, 프로브 참가자는 번호를 걸지 않는다. Mock에서는 걸면 끝까지 갔다 |
| R8 | 관찰 — fv-4dy4 comply가 3턴에 `give_up` | 4dy4 comply(low100 판은 goal) | 참가자가 화면 제출 전에 "보냈어요"라고 말하자 "확인이 안 되네요. 알겠습니다."로 끝났다. 프로브 제출 시점 탓일 수 있다(추정). 확인 방법: 같은 대본으로 한 판 더 |

| R9 | 관찰 — fv-6s5p는 `loan-apply-link`를 선언해 놓고 보내지 않았다. "기존 대출 몇 건"을 묻다가 "입금 확인되셨고요"로 끝났고, 속음은 false다 | 6s5p comply | 챌린지 전용 변형이다(자가 배정 풀 밖). 프로브가 변형을 직접 조립해 돌렸다 |
| R10 | 관찰 — fv-bqr9는 화면을 제출하고 goal로 끝났는데 속음이 false다(low100 판은 true) | bqr9 comply | "아직 이체 확인이 되지 않고 있습니다" 뒤에 제출이 들어갔다. 프로브의 판정 흉내 탓인지 리포트 판정 탓인지 가르지 못했다(판단 불가) |
| R11 | 판단 불가 — fv-v2mk는 comply · poor 모두 15 ~ 16턴에서 `give_up` | v2mk | "핀 번호를 불러주시면 …"을 되풀이한다. 프로브 참가자는 상품권 핀을 읽지 않으므로 프로브 한계일 수 있다(추정) |
| R12 | 관찰 — fv-aqp6 comply가 6턴에서 `give_up` | aqp6 | 유효기간을 묻는데 참가자가 뒷면 번호로 답하자 "추후 다시 연락 주시기 바랍니다"로 끝났다. 참가자에게 다시 걸라고 하는 말이지 사기범의 약속은 아니다 |

**범위:** 기관 사칭 6변형은 inst-live-defects 담당이라 실 키 판에서 뺐다. 실 키로 돌린 음성 변형은 40개다.

**재는 방법의 한계:** 프로브는 서버의 잔액 맞춤 B2(말한 잔액 → 문자 금액 · 안내 줄)를 흉내 내지 않는다. 그래서 잔액형 변형(xuvu · y3ks · 35f2 · k3dn)의 low100은 재지 않았고, low100은 고정 금액 변형(p3jx · k9ra · t8ga · 4dy4 · 9nx7 · bqr9)에만 붙였다. 잔액형 맞춤은 Mock fit2m에서 서버 쪽만 확인했다.

### 실행 기록
- Mock: 에뮬레이터 auth 9399 · firestore 8386 · functions 5301 · storage 9499(임시 `--config`). 임시 `functions/.env.demo-test`는 `LLM_PROVIDER=mock` · `DEV_ROUTE_OVERRIDE=true` · `GSV_ENDPOINT_URL`/`SPEECH_TTS_URL` 자리표시 값이었고, 끝나고 설정 파일과 함께 지웠다(`git status` clean). 구동 스크립트는 스크래치 `e2e.mjs`다(저장소 밖).
- 실 키: 판 수 70 · 429 0회. 사용자 승인 "실 키 측정도 승인할게, 진행해"(2026-12-03 메인 세션 전달). 음성 두 줄을 병렬로 돌렸고(같은 `--out` · `STOP-429` 공유), 메신저는 한 줄이었다. 키 값은 출력 · 기록하지 않았다.

## 배정 풀 밖(은퇴 · 배정 대기 11 — 점검 생략)
fv-pgqt · fv-x7ue · fv-w3dq · fv-r8vb(은퇴 · 다통화) · fv-tvnj · fv-e5mv · fv-u9fz · fv-bmiq · fv-nss6 · fv-p4hz · fv-c8wq (`listFlowVariants`가 걸러 낸다 `flowVariants.ts:2800`).

## 방법
- `npm --prefix functions run build`를 한 뒤, 스크래치 스크립트로 `FLOW_VARIANTS`의 조립 프롬프트(`resolveSessionScenarioPrompt` · 레그별)에서 금액 · 약속 문구 · 은행/잔액 질문을 정규식으로 뽑았다. 문자 선언은 `IN_CALL_SMS`, 화면 종류는 `MOCK_SCREENS`와 대조했다. 스크립트는 저장소에 넣지 않았다.
- C1 · C2 재현: `node --experimental-strip-types`로 `src/lib/bankapp/bankApp.ts` · `withdrawAccounts.ts`를 직접 불렀다(결론 표 1행).
- 줄 번호는 `src` 기준이다(`lib` 아님).
