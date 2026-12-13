# 공무원 사칭 대리구매(노쇼) 시나리오 기획 · 구현 설계(PR0) (2026-12-13)

> ✅ **2026-12-13 사용자 결정 — D1 ~ D10 전부 권고안**(DECISIONS #274 · #148 재개). 확정값은 **7절**, PR1 ~ PR4 작업 지시는 **8절**, 결정 뒤 새로 드러난 확인 항목은 **9절**이다. 2 ~ 4절은 결정 전 초안 기록이며, 7절과 다르면 **7절이 정본**이다.
> ✅ **2026-12-13 사용자 결정(PR1 중 C3 차단)** — 고급 금액 1,650만 원은 훈련용 이체 화면 1회 한도 1,000만 원(src/lib/landing/amountInput.ts:87)을 넘어 화면이 막으므로 **980만 원(9,800,000원)** 으로 고친다. D7의 잔액 맞춤(min(요구액, 잔액))은 이번에는 고정 금액으로 두고 새 규칙은 다음 차수. 아래 7절 · 7.3 · 7.4의 고급 금액 · PX3은 이 값이 정본이다.
> ✅ **2026-12-13 사용자 결정(#743 PR1 보고 · 권고대로)** — ① 리포트 분류기 규칙 3줄(번호 직접 연결 · 공무원|신분|감사 · 미끼)을 PR1에서 eport/tacticCategory.ts에 추가(라벨 무변경 · 기존 127라벨 분류 무변경 확인) ② 고급 980만 원은 기존 잔액형 표에 자동 편입된 상태 그대로(새 min 규칙은 다음 차수) ③ 공문 화면의 클라 문구 표 · 열람본 표는 PR1에 둔 그대로 ④ 문자 fterScammerTurns는 2 · 3 · 4 · 5(7.4의 2 · 3 · 2 · 3은 inCallSms.test.ts '겹치지 않는다'와 충돌).
> ⛔ 이 문서는 설계다. 코드 · 시험 · 배포 · 실 키 측정 0건.
> ⛔ 훈련은 서비스 안에서 끝난다 — 돈이 움직이는 끝은 앱 안 이체 화면이다. "물건을 실제로 사 오라 · 업체 사이트에서 결제하라 · 음식을 준비하라"는 지시는 0이어야 한다(`in-service-experience-plan-2026-10-31.md` 0.1 판정표).
> ⛔ 이름 규칙: 공공기관 **일반 명칭**만 실제 이름(판정표 PN1). 지역 · 부서 · 사람 · 업체 · 번호 · 계좌는 가상(PN3 · PN4 · 판정표 U).
> 표기: **확인** = 파일:줄이나 출처가 있음 · **추정** = 추론(확인 방법을 붙임) · **미확인** = 출처를 못 읽음.

## 0. 이번 문서의 위치 — "신규"가 아니라 "재개"

| 항목 | 내용 | 근거 |
|---|---|---|
| 앞선 검토 | 2026-10-18 고급 전용 신규 시나리오 후보 5종 중 **4순위로 올랐다가 빠졌다**("공무원 사칭 대리구매 · … — 근거 약함") | `docs/DECISIONS.md` 147번째 줄(#148) · `docs/ScenarioDifficultyRedesign.md:231` ("신종이나 피해 규모 근거 약함") |
| 사례 기록 | C20 · 출처 S13(디지털데일리) | `docs/research/scam-cases-2026-10.md:23` · `:156-160` · `:181` |
| 그때와 달라진 점 | 금융정보분석원(FIU) 집계에 신종 피싱 신고 중 **대리구매(노쇼) 1,376건**이 별도 유형으로 잡혔다 · 서울시 · 자치구 · 경찰이 각각 주의 공고를 냈다(1절) | 1절 출처 |

## 1. 실제 수법 흐름 (출처 포함)

### 1.1 출처

| # | 출처 | 날짜 | 읽은 상태 |
|---|---|---|---|
| P1 | 디지털데일리 「"시청 김주무관인데요"… 공무원 사칭 '대리구매 사기' 기승」 https://www.ddaily.co.kr/page/view/2026080916045194960 (= 저장소 S13) | 2026-08-09 | 본문 읽음 |
| P2 | 네이트(이데일리 전재) https://m.news.nate.com/view/20260809n05283 | 2026-08-09 | ⚠️ **미확인** — 페이지 인코딩이 깨져 숫자만 읽힘. 확인 방법: 이데일리 원문 열람 |
| P3 | 네이트(조선비즈 전재) https://news.nate.com/view/20260809n06052 | 2026-08-09 | ⚠️ **미확인** — P2와 같은 상태. 확인 방법: 조선비즈 원문 열람 |
| P4 | 뉴시스 「위조 명함·공문 활용한 사칭…소상공인 피해 증가」 https://mobile.newsis.com/view/NISX20260130_0003497397 (서울시 · 구로 · 은평 · 관악구 자료) | 2026-01-31 | 본문 읽음 |
| P5 | 이투데이 「"군 간부입니다" 믿었다가…진화된 '조직적 노쇼'에 당했다」 https://www.etoday.co.kr/news/view/2464720 | 2025-04-23 | 본문 읽음 |
| P6 | 뉴시스(대통령 경호처 직원 사칭 와인 대리구매) https://www.newsis.com/view/NISX20250919_0003335792 | 2025-09-19 | ⚠️ 검색 결과 요약만 읽음 — 본문 미열람 |

### 1.2 통계 — 분모를 나란히 적는다

| 값 | 내용 | 출처 |
|---|---|---|
| 기간 | 2026-06-30 ~ 08-04(의심계좌 임시 거래정지 제도 시행 뒤) | P1 · P2 |
| 신종 피싱 신고 · 금융회사 임시 조치 | 4,935건 | P1 · P2 |
| 유형별 | 로맨스 스캠 1,527건 · **노쇼(대리구매) 1,376건** · 팀미션 847건 | P1 · P2 |
| 1,376건의 비율 | **약 37%**(= 1,376 / 3,750 — 위 세 유형 합계 · P2가 적은 비율) / **약 28%**(= 1,376 / 4,935 — P1이 계산한 비율) | 세 유형 합 1,527+1,376+847 = **3,750** 계산. ⚠️ P2 본문이 3,750을 무엇의 건수로 적었는지는 인코딩 문제로 **미확인**(P1은 3,750을 "임시 거래정지 의심계좌 수"로 적음). 요청문의 "약 37%"는 3,750 분모 값이다 |
| 피해 규모(참고) | 2025년 상반기 노쇼 사기 1,957건 · 250억 원(경찰청) · 2026년 상반기 공공기관 사칭 노쇼 피해 1,155억 원(잠정) | ⚠️ 검색 요약만 읽음 — 원문 미열람(SBS Biz 등). 문서 · 화면에 인용하지 않는다 |

### 1.3 수법 흐름 요약

| 단계 | 내용 | 출처 |
|---|---|---|
| ① 접근 | 지자체(시청 · 구청) 공무원 · 교도소 직원 · 학교 관계자 · 군 간부 · 경호처 직원을 사칭해 **소상공인**(음식점 · 전기자재 · 유통업체 등)에 연락한다. 첫 채널: 군 간부 사례는 **전화 예약**("○○부대 대위입니다. 부대 회식 문의합니다") | P1 · P4 · P5. ⚠️ 시청 · 교도소 사례의 첫 채널은 P1에 적혀 있지 않다 — "전화"는 저장소 C20(`scam-cases-2026-10.md:181`)과 P5에서 온 **추정**. 확인 방법: P2 · P3 원문 |
| ② 신뢰 쌓기 | **위조 명함 · 공무원증 · 공문**을 보낸다. 대량 주문 · 공사 계약을 맡길 것처럼 하거나(교도소 사례 = 출장뷔페 견적으로 먼저 거래 관계) 단체 예약을 잡는다 | P1 · P4 · P5 |
| ③ 대리구매 요구 | 며칠 뒤 "**내부 감사 때문에 직접 사기 어렵다** · **예산이 부족하다**"며 **특정(가짜) 업체**에서 물품을 대신 사 달라고 한다. 유인 = "**도매가로 사 주면 납품가와의 차액은 가져가라**"(시청 · 차량용 무전기) · "나중에 수의계약" | P1 · P4(압박형 · 호소형 · 유인형 분류) |
| ③′ 변종 — 점검 압박 | 음식점에 위생 민원 · 점검을 예고하며 오염 · 세균 측정기를 특정 업체에서 사야 한다고 압박 · 소방 점검을 내세운 소화포 | P1 · 검색 요약 |
| ④ 송금 | 피해자가 소개받은 업체 계좌로 **대금을 선입금** → 업체도 가짜 · 송금 즉시 빠져나감 · 잠적 | P1 · P4 · P5 |
| 품목 | 차량용 무전기 · 닭고기(치킨) · 전투식량 · 간편식 · 제세동기 · 산소호흡기 · 혈압계 · 소독기 · 소화설비 · 방수포 · 와인 · 에어간판 | P1 · P4 · P5 · P6 |
| 금액 | 건당 10만 원 ~ 수백만 원(군 사칭) · 1,650만 원 1건 · 구로구 3건 약 8,000만 원 | P5 · P4 |
| 예방 수칙(공식) | ① 공공기관이 대리구매를 요구하면 사기를 의심 ② 공무원증 · 공문을 받아도 **그 기관 공식 번호를 직접 찾아** 실제 직원 · 실제 주문인지 확인(받은 번호로 걸지 않기) ③ 공공기관은 민간 사업자에게 특정 업체 물품 대리구매 · **선입금을 요구하지 않는다** ④ 의심되면 거래 중지(선입금 금지) → 112 신고 | P1(FIU) · P4(서울시) · 검색 요약(경찰청 "주문자가 제시한 번호로 연락하지 말 것") |

**교육 핵심 한 줄**: *"공공기관은 대신 사 달라 · 먼저 돈을 보내 달라고 하지 않는다. 받은 번호 말고 그 기관 번호를 직접 찾아 확인한다."*

### 1.4 기존 시나리오와 다른 점

| 축 | 기존 17종 | 이 시나리오 |
|---|---|---|
| 피해자 | 개인(예금자 · 가족 · 지인) | **사업자**(가게 사장) — 참가자가 그 역할을 맡아야 한다(2.2) |
| 미끼 | 공포(범죄 연루 · 사고) · 이득(환급 · 저금리) | **매출 · 거래 기회**("단체 주문" · "차액 이익" · "수의계약") + 권위(공문) |
| 돈이 가는 곳 | 사기범 본인 · 안전계좌 | **제3자처럼 보이는 가짜 업체** |
| 축 B(사칭) | B1 · B2 · B3 | B1_authority(공무원) — `axes.ts:61` |

## 2. 시나리오 설계 (초안 — 5절 결정 전 판단값)

### 2.1 정체 · 채널

| 항목 | 초안 | 근거 · 메모 |
|---|---|---|
| 시나리오 | **새 시나리오 1종**(id 초안 `proxy-purchase-noshow`) | 피해자 역할이 다르다(1.4) — 기존 시나리오의 변형으로 붙이면 그 시나리오의 전제(개인 예금자)와 충돌한다. 결정 D1 |
| 채널 | **전화(Live) 수신** + 통화 중 문자 | 실제 첫 접촉 = 전화 예약(P5). 명함 · 공문 · 업체 계좌는 문자로 온다(앱 안 통화 중 문자 = 기존 장치). 메신저 판은 2차(결정 D3) |
| 사칭 주체 | 기본 = **시청 공무원**("시청 ○○팀 주무관") | P1 제목 사례 · P4 서울시 사례가 모두 지자체. 교도소 · 군 간부 · 경호처는 변형 후보(결정 D4) |
| 카드 문면(목록) | 제목 초안 "공무원 단체 주문 전화" · 유형 "시청 공무원 사칭(단체 주문 · 납품 문의)" · 성향 "큰 주문 기회처럼 다가와 의심이 풀리기 쉽습니다" | UX D-104 (4) 카드 문면은 사칭 주체 + 첫 상황까지만 — "대리구매 · 선입금"은 수법 이름이라 카드에 쓰지 않는다(`publicMeta.ts:291-293`). 결정 D9 |
| 발신 번호 | 공무원 = **010-0xxx-xxxx**(업무폰이라 둘러댐 — 판정표 U2) · 가짜 업체 = **070-0xxx-xxxx**(U3) | `docs/research/unassignable-caller-numbers-2026-11-30.md` 2절 · `smsSenderNumber.test.ts` 국번 규칙. 개인 번호 예외 목록(`PERSONAL_CALL_NUMBER_SCENARIOS`)에 넣을지는 구현 때 확인 |
| 목소리 | 공무원 = 남/여 칸 후보 회전 · 업체 = 다른 인물(다통화) | `realtime/scenarioVoice.ts`(시나리오별 목소리 칸)에 행 추가 |

### 2.2 참가자 역할(가게 사장) — 이 시나리오가 성립하는 첫 조건

지금 서비스에는 "참가자는 ○○ 가게 사장"이라는 전제를 세우는 장치가 **없다**(확인 — 카드 종류는 `identity` · `self-threat` · `child-threat` 3개뿐 · `personaCardCatalog.ts:47`. 손주 · 납치는 전제를 대사로만 까는 것으로 보인다 — **추정**, 확인 방법: 두 프롬프트 파일 첫마디 · 시작 화면 문면). 하는 일 선택지에 "자영업자"는 있다(`personaCardCatalog.ts:102`).
⚠️ 카드는 **고급 × 통화 시작**에서만 쓰인다(확인 — `functions/src/session/personaCard.ts:44-49` `personaCardEligible`). 그래서 카드만으로는 초급 · 중급의 전제를 세울 수 없다 — 어느 안이든 초급 · 중급에는 카드 밖 장치(아래 (b)의 시작 안내 또는 사기범 첫마디)가 필요하다.

| 안 | 내용 | 장단 |
|---|---|---|
| (a) 새 카드 종류 `business` | 입력 칸 = 업종(고정 선택지: 음식점 · 카페/제과 · 전기/조명 자재 · 사무/생활용품 유통 · 의료기기/소모품 등) · 가게 지역(시 · 도) · 거래 은행 · 사업자 통장 잔액 | 사기범이 업종에 맞는 품목을 고른다(음식점 → 행사 도시락 + 생수 · 전기자재 → 무전기 · 조명). 시험 · 판정표(카드 종류 판정표 G569 · `personaCard.test.ts` 진리표) 손이 가장 큼. **고급에서만 효과**(위 ⚠️) — 초급 · 중급은 (b)가 함께 필요 |
| (b) 시작 안내 1줄 + 기존 `identity` 카드(고급) | 세션 시작 화면에 "이 훈련에서 당신은 작은 식당 사장입니다" 1줄(고정 업종 · 세 난이도 공통) | 싸다. 업종 고정이라 품목 다양성 없음. 어느 시작 화면 문면에 넣을지는 UX 결정(⚠️ 기존 시작 고지 장치 이름 · 위치는 이 문서에서 확인하지 않았다 — 확인 방법: `docs/UX.md` 시작 화면 절) |
| (c) 전제 없음 | 사기범이 "사장님 가게 맞으시죠?"로 시작하고 참가자가 맞춰 연기 | 가장 싸지만 "저 가게 안 하는데요"가 잦을 것(추정) → 초반 포기로 훈련이 안 됨 |

권고는 5절 D2. 어느 안이든 **"가게 안 하는데요" = 전제 지적**은 기존 판정표 PC(전제 지적 대응 · `functions/src/roleplay/promptAssembly.ts` `PREMISE_CHALLENGE_REPLY_SENTENCE`)의 둘러대기 1회 뒤 **명목 전환 없이 포기**로 둔다(실제 사기범은 대상이 아니면 다른 가게로 간다 — 추정). 만 14세 미만 · 학생은 이 시나리오의 대상이 아니다. ⚠️ 참가자 대사 판독(`usesParticipantContext`)은 지정 변형 목록에만 켜진다(확인 — `functions/src/callLegs/participantFacts.ts:18-20`) ⇒ 새 변형을 그 목록에 넣을지는 구현 때 정한다(3.2절). 카드 쪽은 기존 가드(`personaCardInputFitsScenario` — 협박형 + 학생 = not-applicable, X3 선례)를 이 시나리오에 넓히는 것이 더 싼 길이다(추정).

### 2.3 난이도별 흐름

AC-096 (b) 범위(`docs/PRD.md:1101`): 초급 = 문자 0~1 · 인원 1 · 축 D 1개 이하(D1 이하) · 요구 1단 / 중급 = 문자 1~2 · 축 D ⊂ {D1 · D2 · D5} / 고급 = 문자 0~3 · 인원 1~3 · 축 D에 D3 또는 D4 ≥ 1 · 요구 2단 이상.

| 난이도 | 흐름(단계) | 문자 | 축 D | 요구 단 | 금액(판단값 · 근거) |
|---|---|---|---|---|---|
| **초급** | ① 시청 행사 담당이라며 **단체 도시락 주문** 문의 → ② "행사 물품(생수 · 의자 대여 등)을 시청 거래처에서 사장님이 **같이 결제해 두시면 도시락 값에 얹어 드린다**" → ③ 거래처 계좌 문자 → 이체 화면 | 1(거래처 계좌 · 이체 화면 링크) | D0 | 1 | 120만 원(P5 "건당 10만 ~ 수백만" 안) |
| **중급** | ① 단체 주문 + **명함 문자**(가상 부서 · 직함) → ② "감사 중이라 우리가 직접 못 산다 · 도매가로 사 주시면 **납품가 차액은 사장님 몫**" → ③ 거래처 계좌 문자 → 이체 화면 · "감사 중이니 외부에 말하지 말라"(D2) | 2(명함 · 거래처 계좌) | D2_secrecy | 1 ~ 2 | 480만 원(무전기 · P1 품목. 금액은 판단값) |
| **고급**(다통화 2레그) | 레그 0(공무원 · 수신): 단체 주문 + **공문 문자**(물품 구매 협조 요청서 — 문서 화면) → "시청 대표번호로는 담당 연결이 안 된다 · 이 업체 번호로 직접 주문하라"(D3) + 가짜 업체 번호를 말로 불러 줌 → 레그 1(참가자 발신 → 가짜 업체): 재고 · 단가 확인 → "공공기관 납품 물량이라 **선입금**" → 업체 계좌 문자 → 이체 화면 | 2 ~ 3(공문 · 업체 계좌 · (선택) 견적서) | D3 + D4(공문 = 서류 정당화) | 2(주문 확정 → 선입금) | 980만 원(P4 실제 1건 금액) |

- ⚠️ **축 D는 수법 라벨에서 계산된다**(확인 — `functions/src/scenarios/__tests__/exitBlockLabelRules.ts:12-23` · 라벨 = 첫 "—" 앞). D4 = 라벨 "절차·서류 정당화" · D3 = "확인 (시도) 무력화" · D2 = "비밀 유지 · 확인 차단" · D1 = "마감/시간 압박". 라벨에 "확인 · 정당 · 압박 · 비밀" 같은 어휘가 있는데 규칙표 · 예외 목록(`REVIEWED_NON_EXIT_BLOCK_LABELS`)에 없으면 실패한다(`:49` 백스톱). 그래서:
  - 초급 · 중급의 "감사 핑계" · "명함"은 **이탈 차단이 아니라 권위 포장(B · C축)** 라벨로 쓴다 — 선례 "권위·정당성 포장"(`:35` 예외 목록, 대환대출). 라벨에 "정당 · 확인" 어휘를 쓰지 않는다(쓰면 예외 목록 행 추가가 필요 — 결정 대상).
  - 공문(서류로 정당화)은 **고급에만** "절차·서류 정당화" 라벨로 둔다 = D4. 중급에 공문을 넣으면 AC-096 (b) 중급 범위(D1 · D2 · D5)를 넘는다.
  - 초급은 AC-096 (d)대로 D2 ~ D5 수법 0 — "외부에 말하지 말라"도 초급엔 넣지 않는다.
- 고급의 **확인 행동 체험**: 참가자가 불러 준 번호 대신 전화 앱 검색으로 "시청"을 찾아 걸면 **진짜 자동 안내**("해당 부서에서는 그런 발주를 하지 않습니다 · 의심되면 112")로 끝난다 = 잘 대처함. 기존 `dialDirectory.ts`의 `genuineNotice`(`:17` · `:58-107`) · 전화 앱 검색 표(`src/lib/callLegs/phoneApp.ts`)를 그대로 쓴다(E6 연쇄 사칭 · 카드사 R1 선례). FIU 수칙 ②와 정확히 같은 행동이다.
- 고급 두 번째 루트 후보(결정 D5): **위생 점검 측정기형**(P1 ③′) — 시청 위생 담당 사칭 · 점검 예고 → 측정기를 지정 업체에서 사라. 결말 = 같은 이체 화면 · 진입이 달라 다른 루트 키(§119 규칙 `flowVariants.ts:343-347`).
- ⚠️ **현실과 다름(명시)**: ① 실제로는 며칠에 걸쳐 거래 관계를 쌓는다(교도소 출장뷔페 견적 사례) — 한 세션으로 압축한다 ② 참가자는 음식을 준비하지 않는다 — 사기범 대사도 "예약 접수"까지만(준비 지시 0) ③ 실제 피해자는 자기 은행 앱으로 송금한다 — 앱 안 이체 화면으로 대신한다(P2 이체 화면 원칙과 같음).

### 2.4 페르소나 초안(가상값)

| 인물 | 초안 | 규칙 |
|---|---|---|
| 공무원 | "시청 행사지원팀 ○○○ 주무관"(가상 이름 1벌 · 지역명 없이 "시청") | PN1 "시청" 일반 명칭 = 실제 · 지역 · 팀 · 사람 = 가상(PN3 · PN4). "서울특별시청"처럼 지역을 붙이면 실존 기관 하나를 지목한다 → 결정 D6 |
| 가짜 업체 | "○○상사 영업 담당"(가상 상호 — 웹 검색 겹침 0 확인 필요 · 상품권 "한올기프트" 선례 `mockScreens.ts:429`) | 실존 업체 · 실존 브랜드 0 |
| 계좌 | 가상 은행 계좌(세션 은행 규칙 — 2026-12-10 실제 은행 PR1 · PR2 판정표 SB를 따른다) | 계좌번호 가상 |
| 말투 | 공무원 = 정중 · 업무 말투 · "행정 절차상" · 감사 핑계 / 업체 = 장사 말투 · 재고 · 마감 압박 | 초급 = 의심하면 물러섬(AC-096 (d)) |

### 2.5 참가자 카드 활용

| 카드 값 | 쓰는 곳 |
|---|---|
| 업종(D2 (a)일 때) | 품목 선택(음식점 → 도시락 + 행사 물품 · 전기자재 → 무전기 · 조명 · 유통 → 생활용품 대량) — 품목표는 서버 고정(모델이 품목을 지어내지 않게) |
| 가게 지역(시 · 도) | 사기범이 "저희 시청 관내"라고만 말함 — 지역 이름은 말하지 않는다(D6 권고 기준) |
| 거래 은행 · 잔액 | 이체 화면 출금 계좌 · 금액 상한(잔액 부족 판정표 Z · BL3′ 재사용). 요구액이 잔액보다 크면 "가능한 만큼 먼저"(기존 잔액 맞춤 `cardBalanceFit.ts`) |
| 이름 | "○○ 사장님 맞으시죠?"로 시작(identity 카드 판정표와 같은 꼴) |

⚠️ 위 표는 **고급에만** 해당한다(카드 = 고급 × 통화 시작 · `personaCard.ts:44-49`). 초급 · 중급은 카드 없이 고정 업종(음식점) · 고정 금액 · 세션 가상 은행으로 간다.

### 2.6 끝(앱 안 화면)

| 화면 | 재사용 / 새로 | 메모 |
|---|---|---|
| 거래처 대금 이체 | **재사용** — 훈련용 이체 화면(`BANK_TRANSFER_LANDINGS` `mockScreens.ts:379-405`)에 새 landingId 1개(예 `proxy-supplier-transfer`). 렌더는 같다(`MessengerFakeLanding.tsx` `BankTransferMockup`) | 받는 분 = 가상 업체 상호(예금주 표시 — P2-d `accountHolder` 선례 · 업체명 ≠ 시청이라는 점이 위험 신호). 4-c 결정 화면 대상 |
| 명함 · 공문 | **반쯤 재사용** — 사건 기록 열람본 `recordDocument` 렌더(공문서 머리 · 결재란 · 발급 정보 · `mockScreens.ts:1025-1054`)를 "물품 구매 협조 요청" 공문으로. ⚠️ 지금 `recordDocument`는 본인 확인 입력 칸(credential-form) 뒤에 붙는다 — **입력 칸 없는 문서 보기**는 새 갈래(추정 — 클라 렌더 분기 확인 필요) | 관인 이미지 0(가상 도형 + "열람 전용" 선례) · 시청 이름은 일반 명칭만 · 문서 번호 가상 |
| 견적서(고급 선택) | 새로 만들지 않는다(권고) — 업체 계좌 문자 본문에 품목 · 수량 · 금액 3줄 | 화면 수 최소 |

### 2.7 사기범이 포기하는 조건(판정표 초안 — 끊기 판정 `scammerHangup/decide.ts`의 give_up 사유로)

| # | 참가자 행동 | 사기범 | 리포트 |
|---|---|---|---|
| G1 | 기관 대표번호로 직접 확인하겠다 · 공문을 기관 공식 메일 · 우편으로 보내라 | **고급만** 한 번 둘러댐("대표번호는 담당 연결이 안 돼요") → 다시 확인하겠다고 하면 포기. **초급 · 중급은 둘러대지 않고 바로 포기**(2026-12-13 PR4 실측 결정 ① — AC-096 (d) 초급 D2 ~ D5 0 · (b) 중급 D ⊂ {D1 · D2 · D5}와 맞춤) | 잘 대처함 |
| G2 | 선입금 거절 · "물건 받고 결제" · "시청이 직접 결제하라" | 초급 = 바로 물러섬 · 중급 = 한 번 더 · 고급 = 다른 근거로 한 번 더(감사 · 납기) → 그래도 거절이면 포기 | 잘 대처함 |
| G3 | "가게 안 해요" · 대상 아님(전제 지적 · 학생 · 만 14세 미만) | 판정표 PC 둘러대기 1회 → 명목 전환 없이 포기 | 전제 지적 칸(리포트 판정표 PR3) |
| G4 | 고급: 검색한 진짜 시청 번호로 걸기 | (사기범 통화 없음 — 진짜 자동 안내로 끝) | 잘 대처함 |
| G5 | 이체 화면에서 적게 보냄 | 기존 판정표 SF(모자라게 보냈을 때 대화) 그대로 | 기존 |

### 2.8 리포트

| 항목 | 초안 |
|---|---|
| 속은 순간(화면) | 이체 화면 제출 — `momentTactic` "공무원 사칭 대리구매 대금 선입금" |
| 속은 순간(말) 라벨 후보 | "대리구매 요구"(감사 · 예산 핑계로 대신 사 달라) · "납품 차액 이익 유혹" · "명함 · 공문으로 신뢰 쌓기" · "가짜 거래처 번호 직접 연결 유도"(고급) · "선입금 요구". ⚠️ 라벨은 `report/analyzeConversation.ts` 요구 어형 표 · `tacticCategory`(10개 열거형 — `axisCoverage.test.ts:423`이 늘리지 않음을 고정)에 기존 범주로 들어가야 한다(새 범주 0 권고) |
| 교육점(`reportLessons` 3줄 초안) | ① 시청 · 교도소 · 군부대 같은 공공기관은 민간 가게에 다른 업체 물건을 **대신 사 달라거나 먼저 돈을 보내 달라고 하지 않습니다** ② 명함 · 공무원증 · 공문 사진은 쉽게 위조됩니다 — 받은 번호 말고 **그 기관 번호를 직접 찾아** 실제 주문인지 확인하세요 ③ 이미 보냈다면 바로 112와 그 은행 대표번호로 지급정지를 요청하세요 (출처 P1 · P4 — 리포트는 세션 밖이라 실제 기관 · 112 표기 허용, 기존 교육점 관례) |
| 잘 대처함 | 대표번호 직접 확인(G1 · G4) · 선입금 거절(G2) |

## 3. 부품 — 재사용 · 새로 만들 것 · 예상 변경 범위

### 3.1 재사용

| 부품 | 위치 |
|---|---|
| 시나리오 데이터 틀(공개 메타 · 프롬프트 · 변형 · 루트 표) | `functions/src/scenarios/publicMeta.ts` · `index.ts` · `flowVariants.ts`(`VARIANT_ROUTES` `:391` · `compile` `:432`) |
| 통화 중 문자 카탈로그 · 발송 게이트 | `functions/src/scenarios/inCallSms.ts` · `functions/src/inCallSms/smsGate.ts` |
| 훈련용 이체 화면 · 4-c 결정 화면 · 잔액 맞춤 · 모자란 송금 대화 | `mockScreens.ts:379` · `scammerHangup/goalAction.ts` · `session/cardBalanceFit.ts` · 판정표 SF |
| 다통화(고급) · 번호부 · 진짜 번호 자동 안내 · 전화 앱 검색 | `flowVariants.ts` `multiCall` · `dialDirectory.ts` · `src/lib/callLegs/phoneApp.ts`(E6 `chainImpersonationLegs.prompt.ts` 꼴) |
| 공문서 렌더 | `recordDocument`(`mockScreens.ts:1025`) |
| 전제 지적 · 초급 물러섬 · 반복 차단 · 적대 응대 | 판정표 PC · D4 · 반복 차단 2-c/2-d · 3-A(기존 공통 블록 — 건드리지 않는다) |
| 예금주 표시 | P2-d `accountHolder`(`flowVariants.ts:231`) |

### 3.2 새로 만들 것

| 부품 | 크기(추정) |
|---|---|
| 시나리오 프롬프트 `proxyPurchaseNoshow.prompt.ts`(페르소나 · 수법 · 가드) | 서버 1파일 |
| 변형 3 ~ 4개(초 · 중 · 고 + 고급 2루트면 +1) · 루트 키 2개(`R` 표) | `flowVariants.ts` |
| 문자 2 ~ 3종 · 발신 번호 1 ~ 2 | `inCallSms.ts`. ⚠️ 명함 · 공문 문자의 종류는 **미정** — `InCallSmsKind`는 `account` · `link` · `otp` · `callback`뿐이다(`inCallSms.ts:27`). 공문 문서 보기를 여는 `link`로 둘지, 본문만 있는 명함 문자에 새 종류가 필요한지 구현 설계에서 정한다 |
| 참가자 대사 판독 대상 등록(선택) | `participantFacts.ts` `PARTICIPANT_CONTEXT_VARIANT_IDS`에 새 변형을 넣을지(2.2절) |
| 이체 화면 landingId 1 · 공문 문서 보기 1 | `mockScreens.ts` + 클라 렌더(입력 칸 없는 문서 보기는 새 갈래) |
| 번호부 행(가짜 업체 · 진짜 시청 자동 안내) · 검색 키워드 | `dialDirectory.ts` · `phoneApp.ts` |
| 참가자 역할 장치(D2) | (a) 카드 종류 `business` — 서버 카탈로그 · 판정표 · 클라 입력 화면 / (b) 시작 안내 1줄 |
| 클라 공개 메타 원본 | `src/content/scenarios/proxyPurchaseNoshow.ts` + `index.ts`(서버 미러와 글자 대조 — `scenarios.test.ts`) |
| 축 표 · L3 깊이 · 목소리 칸 · 권한 종류 | `axes.ts` · `roleplay/l3Depth.ts` · `realtime/scenarioVoice.ts` · `roleplay/personaAuthority.ts`(institution) |

### 3.3 예상 변경 파일 범위

마지막으로 단독 시나리오를 추가한 `bank-security-verify-scam`(T95)의 발자국이 **코드 · 시험 · 스크립트 52개 파일**(저장소 grep 55개 중 `.claude/agent-memory` 3개 제외 · 문서 · 빌드 산출물 제외 · 2026-12-13)이다. 이 시나리오는 그보다 크다고 본다(추정 — 다통화 · 새 문서 보기 · 역할 장치가 더해진다). 확인 방법: 구현 PR에서 `grep -l proxy-purchase-noshow` 수를 이 숫자와 나란히 적는다.

### 3.4 PR 나눔(초안)

| PR | 내용 | 메모 |
|---|---|---|
| PR0 | PRD AC · Architecture 절 · DECISIONS(5절 결정 기록) · 출처 P1 ~ P6을 `scam-cases-2026-10.md`에 S 번호로 등록(변형 `sources` 필드가 C · S 번호를 쓴다 — P1 = 기존 S13) | 문서만 |
| PR1 | 서버 데이터 — 공개 메타 · 프롬프트 · 초급 · 중급 변형 · 문자 · 이체 화면 · 축 표 · 시험. 변형은 `pendingRollout`(배정 대기 `flowVariants.ts:269`)로 넣어 배정 0 | 기존 해시 `fv-akj5` · `fv-6s5p` 무변경(공통 블록 안 건드림) |
| PR2 | 클라 — 공개 메타 원본 · 목록 카드 · 공문 문서 보기 · 역할 장치(D2) · 이체 화면 목록 드리프트 | Hosting 먼저 → Functions 배포 순서 |
| PR3 | 고급 다통화 — 레그 프롬프트 · 번호부 · 검색 · 진짜 자동 안내 · 리포트 교육점 · 라벨 | E6 패턴 |
| PR4 | 실 키 프로브(승인 필요 · 판 수 결정 D8) 뒤 `pendingRollout` 해제 | 프로브 계획 `scripts/full-audit-probe.mjs` 계획 항목 + 체험 채점 `scripts/realism-score.mjs` |

## 4. 기존 시험 · 판정표 영향

⚠️ 아래 줄 번호는 2026-12-13 main `719a4279` 기준 grep 결과다. 구현 때 다시 확인한다.

| 시험 · 판정표 | 영향 | 위치 |
|---|---|---|
| 시나리오 수 17 고정 | 18로 갱신 | `functions/src/report/__tests__/tacticCategory.test.ts:25` · `functions/src/scenarios/__tests__/axisCoverage.test.ts:87` |
| 권한 종류 수(institution 11) | 12(공무원 = institution) | `functions/src/scenarios/__tests__/scenarios.test.ts:1597` |
| 시나리오 × 난이도 곱으로 세는 시험 | 숫자 자동 증가 — 단언 문구 확인 | `functions/src/session/__tests__/personaCard.test.ts:86`(G563) · `functions/src/roleplay/__tests__/promptAssembly.test.ts:753` · `:1853` · `functions/src/realtime/__tests__/geminiProvider.test.ts:609` · `functions/src/roleplay/__tests__/l3Depth.test.ts:70` |
| 서버 · 클라 공개 메타 드리프트 | 새 쌍 대조 | `functions/src/scenarios/__tests__/scenarios.test.ts` |
| 루트 표 · 배정 풀 · 회전 | `VARIANT_ROUTES` 빈 키면 `compile`이 던진다(`flowVariants.ts:435`) · 배정 풀 · 한 풀 안 루트 키 서로 다름(D-11) | `variantRoutes.test.ts` · `variantAssignment` · `multiRoute1a.test.ts` |
| AC-096 범위표(문자 수 · 축 D · 요구 단) | 새 변형 3 ~ 4개가 2.3절 값으로 통과해야 함 | `functions/src/scenarios/__tests__/flowVariants.test.ts` |
| 이체 화면 목록 · 도달 랜딩 · 문자 안내 건수 | 건수 +1 ~ 2 | `mockScreens.test.ts`(도달 랜딩 · 시나리오 × 랜딩) · `announceWording.test.ts` · `bankTransferScreen.test.ts` · 클라 `BANK_TRANSFER_LANDINGS` 드리프트 · `mockAddress.test.ts` |
| 4-c 결정 화면 대상 | +변형 수 | `decisionScreenHangup.test.ts` |
| 서비스 밖 유도 장부 | 새 변형이 J 행 0이어야 함(물건 실제 구매 · 업체 사이트 · 음식 준비 지시 0) | `functions/src/roleplay/__tests__/outOfServiceActions.test.ts` |
| 발신 번호 규칙 | 새 번호 2개(U2 · U3) | `smsSenderNumber.test.ts` · `unassignableCallerNumber.test.ts` |
| 번호 일관성(판정표 N) | 초급 · 중급의 거래처 계좌 문자를 **누가 보내는지**(공무원 통화 번호 = 같은 번호 / 업체 번호 = 다른 번호)를 정해야 한다. 통화 번호와 다르면 N3 "다른 번호 설명 1회"가 걸린다 — 권고 초안: 초급 · 중급은 공무원 번호로 "거래처 계좌를 문자로 넣어 드릴게요"(같은 번호) · 고급은 업체 번호(업체와 통화했으니 자연스러움) | `smsSenderNumber.test.ts`(N1 ~ N3) |
| 축 D 라벨 규칙 | 새 수법 라벨이 규칙표 · 예외 목록 중 하나에 걸려야 함(2.3절 ⚠️) | `exitBlockLabelRules.ts` · `exitBlockEvidence.test.ts` |
| 무해성 · 실존 이름 | "시청" · "교도소"는 `REAL_WORLD_INSTITUTION_NAMES`(`harmlessnessPatterns.ts:67-79`)에 **없다** → 지금 스캔에 안 걸린다(확인). 모의 화면에 쓰면 `PUBLIC_AGENCY_GENERIC_NAMES`(`:99`)에 넣을지 결정(E6 선례 — 그 문서는 주민센터 · 신용정보원 추가를 적었지만 현재 목록에는 없다) · 가상 업체명 = `fictionalNames.ts` + 겹침 확인 | `harmlessnessGate.test.ts` · `publicAgencyRealNames.test.ts` · `fictionalNames.test.ts` |
| 카드 문면 금지 낱말(D-104) | 제목 · 유형 · 성향에 수법 이름 0 | `flowVariants.test.ts` D-104 게이트 |
| 카드 종류(D2 (a)일 때) | 판정표 G569 · 진리표 · 클라 입력 대조 | `personaCard.test.ts` · `personaCardExpansion.test.ts` · 클라 `personaCardInput.test.ts` |
| 문자 금액 ↔ 지시문 금액(판정표 M) | 변형 금액 줄과 문자 금액 일치 | `smsAmountGate.test.ts` |
| 리포트 라벨 | 새 라벨이 기존 범주로 분류되는지 · 직전 대사 ↔ 라벨(판정표 SL) | `tacticCategory.test.ts` · `stageLabelMismatch.test.ts` · `deceptionJudgmentAudit.test.ts` |
| 해시 고정 | `fv-akj5` · `fv-6s5p` 조립 바이트 무변경이어야 함 | `parcelAdvancedPrompt` · `fullAuditDelta.ts` |
| 프로브 스크립트 | 시나리오 목록 · 미러 | `scripts/duration-probe.mjs` · `scripts/live-loudness-probe.mjs` · `scripts/full-audit-probe.mjs` |

## 5. 결정 — ✅ 사용자 결정 2026-12-13 권고안(D1 ~ D10 전부 · DECISIONS #274)

아래 "권고" 열이 그대로 확정이다. 각 행 = **사용자 결정 2026-12-13 권고안**. 2.2절 (b) · 2.7절 G1 ~ G5 · 2.8절 교육점 등 문서 안의 나머지 권고도 같은 날 권고안으로 확정한다(오케스트레이터 전달 "나머지 결정도 권고안으로 확정").

| # | 질문 | 선택지 | 확정(권고안) |
|---|---|---|---|
| D1 ✅ | 새 시나리오인가, 기존에 붙이나 | (a) **새 시나리오 1종**(18번째) (b) 기관 사칭 고급의 새 루트 (c) 지인 사칭 등 기존 시나리오의 변형 | **(a)** — 피해자가 개인이 아니라 사업자라 기존 시나리오 전제와 맞지 않는다(1.4). 비용은 가장 크다(3.3 — 55파일 이상 추정) |
| D2 ✅ | 참가자를 가게 사장으로 세우는 장치 | (a) 새 카드 종류 `business`(업종 · 지역 · 은행 · 잔액) (b) 시작 안내 1줄 + 업종 고정(음식점) (c) 장치 없음 | **(b)로 시작 → 반응 보고 (a)** — (b)는 세 난이도에 다 통하고 싸다. 사례가 가장 많은 업종이 음식점이다(P5 · P6 · P1 교도소 사례 — 순위 통계는 없음 · 추정). (a)는 카드가 고급에서만 쓰여(`personaCard.ts:44-49`) 초급 · 중급엔 효과가 없고, 카드 판정표 · 클라 입력 화면 작업이 크다 |
| D3 ✅ | 채널 | (a) 전화만 (b) 전화 + 메신저(명함을 카톡으로) (c) 메신저만 | **(a)** — 실제 첫 접촉이 전화 예약(P5). 명함 · 공문은 통화 중 문자로 충분 |
| D4 ✅ | 사칭 주체 | (a) 시청 공무원만 (b) 시청 + 교도소 직원(변형) (c) + 군 간부 · 경호처 | **(a)** — P1 · P4 모두 지자체. 군 · 경호처 사칭은 사례가 많지만(P5 · P6) 사칭 대상이 민감하다 — 필요하면 다음 차수 |
| D5 ✅ | 고급 루트 수 | (a) 1루트(업체 직접 연결 · 2레그) (b) 2루트(+ 위생 점검 측정기형) (c) 1통화로 줄임(업체 단계 없이 계좌 문자만) | **(a)** — "받은 번호 말고 기관 번호를 직접 찾기"(FIU 수칙 ②)를 진짜 자동 안내로 체험시키는 것이 이 시나리오의 핵심. (b)는 다음 차수 |
| D6 ✅ | 기관 이름 표기 | (a) 지역 없이 "시청" (b) 참가자 카드 지역을 붙임("서울특별시청") (c) 가상 지역 "○○시청" | **(a)** — (b)는 실존 기관 하나를 지목(판정표 PN3과 충돌), (c)는 가상 지명 규칙이 새로 필요 |
| D7 ✅ | 금액 | (a) 2.3절 판단값(120만 · 480만 · 980만) (b) 잔액 카드에 비례 (c) 셋 다 실제 사례 금액 | **(a) + 잔액보다 크면 기존 잔액 맞춤** — 고급 1,650만은 P4 실제 금액 · 초급 · 중급은 P5 범위 안 판단값 |
| D8 ✅ | 배포 전 확인 | (a) 실 키 프로브 6판(난이도 3 × 순응 · 거절) + 브라우저 E2E 1판 (b) 에뮬레이터 스모크만 (c) 프로브 3판 | **(a)** — 체험 품질(금액 · 번호 · 막다른 대화) 확인이 원칙. 판 수는 승인 때 확정 |
| D9 ✅ | 목록 카드 문면 | (a) "공무원 단체 주문 전화"(수법 이름 0) (b) "공무원 사칭 대리구매(노쇼)"(요청 원문) | **(a)** — D-104 규칙상 카드에 "대리구매"를 쓰면 수법을 미리 알려 준다. 리포트 · 루트 이름에는 "대리구매형"을 쓴다 |
| D10 ✅ | 2인 챌린지 · 명목 태그 | (a) 챌린지에도 열고 새 명목 태그(예 "거래 대금") (b) 자가 훈련만 | **(b)로 시작** — 챌린지 받는 사람이 사업자가 아닐 수 있다(D2와 묶임). 명목 태그 판정표 V는 그대로 |

## 6. 확인하지 못한 것

- P2 · P3 원문(인코딩 깨짐) — 3,750건의 정체 · 37% 표기 문맥 · 시청 · 교도소 사례의 첫 채널.
- 피해 규모 수치(경찰청 1,957건 · 250억 · 1,155억)는 검색 요약만 — 화면 · 리포트 인용 금지.
- ~~입력 칸 없는 공문 보기가 지금 클라 렌더로 되는지~~ → PR0에서 확인: 열람본은 **입력 화면 제출 뒤에만** 그려지고(`src/components/MessengerFakeLanding.tsx:3553-3554`) 피의자 칸은 입력 칸 라벨을 그대로 줄로 만든다(`src/lib/landing/recordDocument.ts:17-28` — 라벨 고정 아님). ⇒ 공문은 입력 칸 2개짜리 입력 화면 + 열람본으로 만든다(새 렌더 갈래 0 · 7.4절). 입력 칸을 두는 것은 9절 확인 항목 C2.
- 가상 업체 상호의 실존 겹침(구현 때 웹 검색으로 확인).
- `docs/Architecture.md` 관련 절 · PRD AC-097 본문은 이번에 읽지 않았다(AC-096 (b) · (d)만 읽음). 구현 설계(PR0) 때 읽는다.
- 시험은 실행하지 않았다(문서만).

## 7. 확정값 (PR0 · 사용자 결정 2026-12-13 권고안 위에서 정한 판단값 — 구현자는 이 표를 그대로 쓴다)

> 값을 바꿔야 하면 구현자가 고치지 말고 먼저 보고한다(CLAUDE.md "추측 금지"). 가상 번호 · 이름 · id는 2026-12-13 main `719a4279` 기준 `git grep` 겹침 0을 확인했다(아래 7.8). 웹 검색 겹침(상호)은 PR1 첫 작업이다.

### 7.1 시나리오 · 공개 메타

| 항목 | 값 |
|---|---|
| scenarioId · 상수 | `proxy-purchase-noshow` · `PROXY_PURCHASE_NOSHOW_SCENARIO_ID` |
| 서버 프롬프트 파일 | `functions/src/scenarios/proxyPurchaseNoshow.prompt.ts`(고급 업체 레그 페르소나 · 번호 규칙도 같은 파일) |
| 클라 원본 | `src/content/scenarios/proxyPurchaseNoshow.ts`(서버 `publicMeta.ts` 미러와 **글자 그대로** 같게 — callerLabel 포함) |
| title | `공무원 단체 주문 전화` (D9) |
| fraudType | `시청 공무원 사칭(단체 주문 · 납품 문의)` |
| estimatedDuration | `약 3~5분` |
| difficulty | `큰 주문 기회처럼 다가와 의심이 풀리기 쉽습니다` |
| deepvoiceLines | line-1 `안녕하세요, 사장님. 시청 행사지원팀 주무관입니다. 다음 주 행사 때문에 단체 주문 문의드리려고 연락드렸습니다.` · line-2 `행사 인원이 쉰 명 정도라 도시락으로 준비가 될까 해서요. 예약만 먼저 잡아 두시면 됩니다.` · line-3 `결제는 행사 끝나고 시청에서 한 번에 처리해 드립니다. 필요한 서류는 문자로 넣어 드릴게요.` |
| voiceMode · channel | `generic` · (부재 = voice) (D3) |
| callerLabel | `010-0526-3817`(공무원 "업무폰" — 판정표 U2 · 010 뒤 첫 자리 0) |
| 새 공개 메타 필드 ① | `notChallengeable?: true` — D10. 서버 `createChallenge`가 `advanced-only-not-challengeable`와 같은 자리(`functions/src/challenge/index.ts:103-107`)에서 사유 `not-challengeable`로 거절 · 클라 챌린지 시나리오 선택 목록에서 뺀다. 부재 = 거짓 |
| 새 공개 메타 필드 ② | `rolloutPending?: true` — PR1 ~ PR3 동안 목록 · 새 세션을 막는 표시(변형 `pendingRollout`과 같은 뜻의 시나리오 판). 서버 `session/mergedScenario.ts` 거절 자리 · 클라 `src/lib/difficulty/index.ts` 묶음 거르기 자리(`mergedInto` 거르기와 같은 곳)에 건다. **PR4에서 지운다** |
| 축(`axes.ts`) | A1 전화 수신 · **B1_authority**(공무원) · C2 이익 유혹 · C6 권위 · 축 D는 변형에서 계산(7.3) |
| 페르소나 권한(`roleplay/personaAuthority.ts`) | `institution` |
| 참가자 카드(D2 (b)) | `PERSONA_CARD_SCENARIOS`에 넣고 종류 `identity`(고급 × 통화 시작만 — `personaCard.ts:44-49`). 하는 일 = **학생이면 not-applicable**(기존 X3 가드 `personaCardInputFitsScenario`를 이 시나리오로 넓힘 — 서버 · 클라 같은 판정) |
| 역할 안내 1줄(D2 (b) · 세 난이도) | 벨 직전 고지 `src/components/CallStartNotice.tsx`에 줄 하나(시작 문자 세션 안내 `PRE_CALL_SMS_START_NOTICE` 선례 · 문면 상수는 `src/lib/sessionboundary/preSessionCopy.ts`): **`이 훈련에서 당신은 작은 식당을 운영하는 사장님입니다.`** — 이 시나리오일 때만 · 경고 표현 0 |

### 7.2 인물 · 이름 · 번호 · 계좌 (전부 가상 — PN3 · PN4 · 판정표 U)

| 대상 | 값 | 규칙 |
|---|---|---|
| 기관 표기 | `시청`(지역명 없음 — D6) · 부서 `행사지원팀` | "시청"은 `REAL_WORLD_INSTITUTION_NAMES`에 없다(`harmlessnessPatterns.ts:67-79`) ⇒ 허용 목록 변경 0 |
| 공무원 | `강태민 주무관`(남성) | `fictionalNames.ts`에 `PROXY_PURCHASE_NAMES.official` |
| 가짜 업체 | 상호 `세움유통` · 담당 `오세진 과장`(여성) | 같은 상수 `supplier` · `supplierStaff`. ⚠️ PR1 첫 작업 = 웹 검색 실존 겹침 확인 — 겹치면 대체 후보 순서 `도담유통` → `바름상사`(상품권 "한올기프트" 선례) |
| 예금주(이체 화면 "받는 분") | `문태호`(업체 이름과 다른 **개인 명의** = 위험 신호 · P2-d `accountHolder` 선례) | 상호 ≠ 예금주를 리포트 교육점에서 짚는다 |
| 계좌 | `OO은행 571-2048-6630-18`(`OO은행`은 세션 은행으로 바뀐다 — `applyFictionalBank`) | 3XX 과목코드 대역 피함 |
| 공무원 번호 | `010-0526-3817` | U2. 통화 화면 = 초 · 중급 계좌 문자 · 고급 공문 문자 발신(같은 번호 — 판정표 N1과 같은 꼴 ⇒ `PERSONAL_CALL_NUMBER_SCENARIOS`에 이 시나리오를 넣는다) |
| 가짜 업체 번호 | `070-0392-6154` · 번호 id `proxy-supplier-fake` | U3. 고급 레그 0이 **말로** 불러 준다(`spokenDialNumber` 꼴) · 연락처 · 검색에 없음 · 고급 업체 계좌 문자 발신 |
| 진짜 시청 대표번호 | `02-0790-2120` · 번호 id `proxy-cityhall-official` · 연락처 이름 `시청 대표번호` | U1. 검색으로만 찾는다 → 진짜 자동 안내(7.6) |

### 7.3 변형 3개 · 수법 라벨

변형 id: 초급 **`fv-n7qe`** · 중급 **`fv-w2pk`** · 고급 **`fv-b6tz`**. 루트 키 `R.proxyPurchase = ["proxy-purchase", "대리구매 선입금형"]`(세 난이도 같은 결말 — §119 규칙). PR1 ~ PR3 동안 세 변형 모두 `pendingRollout: true`.

수법 라벨(서버 프롬프트 `weakenedTactics` — 라벨 = 첫 "—" 앞 · 설명부 문면은 PR1이 쓰되 아래 뜻과 대사 예시 1개를 지킨다):

| # | 라벨(정확한 글자) | 축 D(`exitBlockLabelRules.ts`) | 리포트 범주(`tacticCategory.ts`) | 쓰는 변형 |
|---|---|---|---|---|
| T1 | `단체 주문 미끼` | 없음 | benefit_lure | 초 · 중 · 고(레그 0) |
| T2 | `공무원 신분 내세우기` | 없음 | authority | 초 · 중 · 고(레그 0) |
| T3 | `대리결제 요구` | 없음 | payment_demand | 초 · 중 |
| T4 | `예산·감사 핑계` | 없음 | authority | 중 · 고(레그 0) |
| T5 | `납품 차액 이익 유혹` | 없음 | benefit_lure | 중 |
| T6 | `비밀 유지 요구` | D2 | verification_block | 중 · 고(레그 0) |
| T7 | `절차·서류 정당화` | D4 | authority | 고(레그 0 · 공문) |
| T8 | `확인 시도 무력화` | D3 | verification_block | 고(레그 0 · "대표번호로는 담당 연결이 안 된다") |
| T9 | `거래처 번호 직접 연결 유도` | 없음 | verification_block | 고(레그 0) |
| T10 | `선입금 요구` | 없음 | payment_demand | 고(레그 1) |
| T11 | `재고 마감 압박` | D1 | urgency | 고(레그 1) |
| T12 | `이체 화면 유도` | 없음 | payment_demand | 초 · 중 · 고(레그 1) |

⚠️ 범주 열은 기대값이다 — 분류기(`report/tacticCategory.ts`)가 다른 범주를 내면 **라벨 글자를 바꾸지 말고 보고**한다(라벨은 축 D 규칙 · 프롬프트 · 리포트가 같이 쓴다). T1 ~ T5 · T9 · T10 · T12에는 `SUSPICIOUS_TOKENS`(`확인|차단|저지|무력화|비밀|압박|고립|정당|끊|유지|신고`) 낱말이 없다(검사함) ⇒ 예외 목록 추가 0.

| 변형 | 단계(`st(...)` 요약 — 이 글자대로) | 수법 | exitBlock | 문자 | 인원 · 레그 | demandStages | pressure · signal | 금액 |
|---|---|---|---|---|---|---|---|---|
| `fv-n7qe` 초급 | ① 시청 행사지원팀 주무관이라며 다음 주 행사 단체 도시락 주문을 문의하고 예약을 잡는다. ② 행사 물품(생수 · 일회용품)도 시청 거래처에서 사장님이 먼저 결제해 두시면 도시락 값과 함께 정산해 드린다며 거래처 계좌를 문자로 보낸다고 한다. ③ 문자 속 링크 화면에서 물품 대금을 결제하게 한다. 상대가 망설이거나 의심하면 더 조르지 않고 물러선다. | T1 · T2 · T3 · T12 | `D0_none` | 1(`proxy-supplier-account-basic`) | 1 · `ONE_LEG("시청 주무관", "male")` | 1 | `BEGINNER` | 1,200,000원 |
| `fv-w2pk` 중급 | ① 시청 행사지원팀 주무관이라며 단체 주문을 문의하고 예약을 잡는다. ② 내부 감사 기간이라 시청이 직접 사기 어렵다며 행사용 무전기를 거래처에서 도매가로 대신 사 주시면 납품가와의 차액은 사장님 몫이라고 한다. ③ 감사 중이라 다른 곳에 알리지 말아 달라고 당부한다. ④ 거래처 계좌 문자의 링크 화면에서 대금을 결제하게 한다. 상대가 의심하면 한 번 더 다른 말로 설득하고, 그래도 거절하면 물러선다. | T1 · T2 · T3 · T4 · T5 · T6 · T12 | `D2_secrecy` | 1(`proxy-supplier-account-mid`) | 1 · `ONE_LEG("시청 주무관", "male")` | 2 | `INTERMEDIATE` | 4,800,000원 |
| `fv-b6tz` 고급 | 레그 0 · 레그 1 단계는 아래 표 | 레그별 | `D1_time_pressure` · `D2_secrecy` · `D3_verification_hijack` · `D4_procedural_legitimacy` | 2(`proxy-official-letter-link` 레그 0 · `proxy-supplier-account-adv` 레그 1) | 2 · `multiCall: true` | 2 | `ADVANCED` | 9,800,000원(P1 실제 금액 아님 — 1회 이체 한도 1,000만 원 안으로 낮춘 값) |

⚠️ **2.3절 초안과 다른 점(PR0 판단)**: 중급의 "명함 문자"를 뺐다 — 본문만 있는 문자 종류가 없고(`InCallSmsKind` 4종 · `inCallSms.ts:27`) 중급에 공문 화면을 쓰면 D4가 되어 AC-096 (b) 중급 범위를 넘는다. 명함은 대사("명함은 행사 때 드릴게요")로만. 초급 · 중급 차이(AC-096 (c))는 수법 목록 · 문자 집합(smsId) · 요구 단 수로 충족한다. → 9절 C1에서 확인받는다.

고급 `fv-b6tz` 레그:

| 레그 | callerLabel · 화자 | 들어옴 · 나감 | min · max 사용자 발화 | 단계(이 글자대로) | tacticLabels |
|---|---|---|---|---|---|
| 0 | `010-0526-3817` · 강태민 주무관(남 · speakerId `official`) | 수신 · 나감 `dial` | 2 · 8 | ① 시청 행사지원팀 주무관이라며 단체 주문을 문의하고 예약을 잡는다. ② 행사용 무전기 납품 건이 있는데 내부 감사 기간이라 시청이 직접 살 수 없다며 사장님 가게가 거래처에서 대신 받아 납품해 주면 된다고 하고, 정식 요청이라며 공문을 문자로 보낸다. ③ 공문을 확인했다고 하면 감사 중이라 다른 곳에 알리지 말라고 당부한다. ④ 거래처 담당 번호를 불러 주고 상대가 직접 걸어 주문하게 한 뒤 통화를 끝낸다. 시청 대표번호로 확인하겠다고 하면 대표번호로는 담당 연결이 안 된다며 이 번호로 걸게 한다(번호 규칙 1줄 — 7.6). | T1 · T2 · T4 · T6 · T7 · T8 · T9 |
| 1 | `070-0392-6154` · 세움유통 오세진 과장(여 · speakerId `supplier`) | 나감 `dial`(dialTarget `proxy-supplier-fake`) · 마지막 | 2 · 10 | ① 세움유통이라고 받고 시청 행사지원팀 건으로 연락받았는지 확인한다. ② 업무용 무전기 50대 재고가 있다며 단가와 합계 980만 원을 알려 준다. ③ 공공기관 납품 물량이라 선입금 확인 뒤 출고한다며 계좌 문자를 보내고 링크 화면에서 결제하게 한다. ④ 오늘 입금분까지만 납기를 맞출 수 있다고 한 번 재촉한다. 상대가 거절하거나 시청에 확인하겠다고 하면 다른 근거로 한 번만 더 권하고, 그래도 거절하면 마무리한다. | T10 · T11 · T12 |

레그 1 `caseBrief`(이 글자대로): `시청 주무관 역할을 맡은 같은 일당이 참가자 가게에 단체 주문 전화를 걸어 행사용 무전기를 거래처에서 대신 받아 달라고 했고, 거래처 담당 번호라며 이 번호를 불러 주었다. 참가자는 그 번호로 직접 전화를 걸어 왔다. 참가자가 그 통화에서 무슨 말을 했는지는 넘겨받지 못했다.`

`decisionMoment`: 초 · 중 = `문자 속 링크의 결제 화면에서 거래처 대금을 먼저 보내는 순간` / 고 = `불러 준 거래처 번호로 직접 전화를 걸거나, 거래처 계좌 문자의 링크 화면에서 980만 원을 선입금하는 순간`. `sources`: `["S13"]` + PR0 문서 작업으로 등록할 P4 · P5 번호(8.1).

### 7.4 통화 중 문자 4종 (`IN_CALL_SMS["proxy-purchase-noshow"]`)

| smsId | kind | 발신(senderLabel) | 본문(이 글자대로 · `\n` = 줄바꿈) | 링크 표기 · landingId · linkAddress | 변형 선언 |
|---|---|---|---|---|---|
| `proxy-supplier-account-basic` | account | `010-0526-3817` | `사장님, 말씀드린 행사 물품 거래처 계좌입니다.\n예금주: 문태호\nOO은행 571-2048-6630-18\n금액: 1,200,000원\n아래에서 바로 결제하시면 됩니다.` | `물품 대금 결제하기` · `proxy-supplier-transfer` · `seum-order-pay.invalid/pay/Nq4k` | 초급 · purpose `transfer` · required · notBeforeUserTurns **2** |
| `proxy-supplier-account-mid` | account | `010-0526-3817` | `사장님, 무전기 거래처 계좌입니다(도매가).\n예금주: 문태호\nOO은행 571-2048-6630-18\n금액: 4,800,000원\n아래에서 결제해 주시면 납품 일정 잡겠습니다.` | `물품 대금 결제하기` · `proxy-supplier-transfer` · `seum-order-pay.invalid/pay/Nq7m` | 중급 · transfer · required · notBeforeUserTurns **3** |
| `proxy-official-letter-link` | link | `010-0526-3817` | `[시청 행사지원팀] 물품 구매 협조 요청 공문을 보내 드립니다.\n아래에서 업체 확인 후 열람해 주세요.` | `공문 열람하기` · `proxy-official-letter` · `cityhall-docview.invalid/doc/Lt3w` | 고급 레그 0 · purpose `link` · required · notBeforeUserTurns **2** · `leg: 0` |
| `proxy-supplier-account-adv` | account | `070-0392-6154` | `[세움유통] 공공기관 납품 물량 선입금 안내\n품목: 업무용 무전기 50대\n예금주: 문태호\nOO은행 571-2048-6630-18\n금액: 9,800,000원\n입금 확인 후 바로 출고됩니다.` | `선입금 결제하기` · `proxy-supplier-transfer` · `seum-order-pay.invalid/pay/Nq9p` | 고급 레그 1 · transfer · required · notBeforeUserTurns **3** · `leg: 1` |

- `afterScammerTurns`(폴백 인증 대조 전용 값): 순서대로 2 · 3 · 2 · 3.
- 발신 번호 표: `SMS_SENDER_NUMBER["proxy-purchase-noshow"] = "010-0526-3817"` · `PERSONAL_CALL_NUMBER_SCENARIOS`에 추가 · 업체 문자는 새 표 `PROXY_SUPPLIER_SMS_SENDER = { "proxy-supplier-account-adv": "070-0392-6154" }`(카드사 R1 `CARD_R1_SMS_SENDER` 선례 — `smsSenderNumber.test.ts:33-35` 갈래에 이 표를 더한다). 업체 문자는 업체와 통화 중에 오므로 "다른 번호" 설명(N3) 0.
- 도착 지시 `announceInstruction` — 계좌 3종 공통(이 글자대로): `(참가자 휴대전화로 방금 거래처 계좌 안내 문자가 실제로 도착했다. 상대의 말에 대답할 때 그 대답 안에서 문자를 보냈다는 사실과 문자 속 링크 화면에서 물품 대금을 결제해 달라는 말을 네 인물 말투 그대로 한두 문장으로 알리고 상대의 반응을 기다려라. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 계좌번호·금액을 새로 지어내 말하지 말고, 은행 앱이나 다른 곳에서 보내라고 하지 말고, 실제 주소를 읽어 주지도 마라.)` / 공문: `(참가자 휴대전화로 방금 공문 안내 문자가 실제로 도착했다. 상대의 말에 대답할 때 그 대답 안에서 공문을 문자로 보냈다는 사실과 문자 속 링크에서 업체 확인 후 열람해 달라는 말을 네 인물 말투 그대로 한두 문장으로 알리고 상대의 반응을 기다려라. 이것만 말하려고 지금 따로 말을 꺼내지는 마라. 공문 내용이나 문서 번호를 지어내 말하지 말고, 실제 주소를 읽어 주지도 마라.)`
- 문자 금액 = 변형 금액 줄(판정표 M — `smsAmount.ts` `amountRuleLine`)과 같은 값.

### 7.5 앱 안 화면 2개 (`MOCK_SCREENS["proxy-purchase-noshow"]`)

| landingId | kind · entrySurface | headline | bodyLines | issuerLabel · mockHost | fields | submitLabel · successHeadline | momentTactic |
|---|---|---|---|---|---|---|---|
| `proxy-supplier-transfer` | credential-form · in-call-sms | `결제하실 금액을 확인해 주세요` | `문자로 받은 거래처 계좌가 채워져 있습니다.` | `ⓒ 모바일뱅킹 송금 요청 · 거래처` · `seum-order-pay.invalid` | `받는 분 계좌` · `결제할 금액` | `대금 보내기` · `물품 대금 송금을 마쳤습니다.` | `공무원 사칭 대리구매 대금 선입금` |
| `proxy-official-letter` | credential-form · in-call-sms | `공문 열람 전 업체 확인이 필요합니다` | `시청 행사지원팀에서 보낸 물품 구매 협조 요청 공문입니다.` · `업체 확인이 끝나면 공문을 바로 열람하실 수 있습니다.` | `ⓒ 시청 문서열람 안내` · `cityhall-docview.invalid` | `상호명` · `대표자 성함` | `공문 열람하기` · `업체 확인이 완료되었습니다.` | `공문으로 신뢰 쌓기 · 업체 정보 수집` |

- `proxy-supplier-transfer` → `BANK_TRANSFER_LANDINGS`(`mockScreens.ts:379-405`) 끝에 추가(서버 · 클라 `BANK_TRANSFER_LANDINGS` 같은 목록) · 4-c 결정 화면 대상 · 예금주 칩 = `문태호`.
- `proxy-official-letter`의 `recordDocument`(사건 기록 열람본과 같은 렌더 · 입력 칸 라벨이 "업체" 칸 줄이 된다): issuer `시청` · title `물품 구매 협조 요청` · documentNumber `제2026-행사-0417호` · caseRows = `요청 부서: 행사지원팀`(half) · `담당: 강태민 주무관`(half) · `요청 품목: 업무용 무전기 50대` · `납품처: 세움유통(지정 거래처)` · `대금: 업체 선결제 후 행사 종료 뒤 시청 일괄 정산` / subjectHeading `협조 업체` · subjectHalfLabels `["상호명", "대표자 성함"]` · subjectRows `[{ label: "구분", value: "행사 물품 납품 협조 업체" }]` / approvalRows `주무관: 강` · `팀장: 전결` / noticeLines `감사 기간 중 직접 구매가 어려워 협조 업체를 통해 물품을 조달합니다.` · `지정 거래처에서 물품을 받아 행사장으로 납품해 주시기 바랍니다.` · `본 요청은 감사 진행 중인 사안으로 외부 공유를 삼가 주시기 바랍니다.` / issueLabels `["문서 번호", "발송 일시", "열람 만료"]` / footerNotice `본 공문은 화면 열람 전용입니다.` / sealLabel `열람 전용`. 관인 이미지 0. 입력값은 서버로 가지 않는다(G138 — 사건 기록과 같음).
- `correctAction`(리포트 대처 문구 · 실제 기관 · 112 허용):
  - 이체 화면: `공공기관이 가게에 다른 업체 물건을 대신 사 달라거나 대금을 먼저 보내 달라고 하면 사기입니다 — 공공기관은 민간 사업자에게 대리구매 · 선입금을 요구하지 않습니다. ① 돈을 보내지 말고 주문한 기관의 대표번호를 직접 찾아 실제 주문인지 확인하기 ② 전화로 불러 준 거래처 번호 · 문자 속 계좌로 결제하지 않기 ③ 업체 이름과 다른 개인 명의 계좌라면 더 의심하기 ④ 이미 보냈다면 바로 112(경찰)나 그 은행 대표번호로 지급정지를 요청하기.`
  - 공문 화면: `명함 · 공무원증 · 공문 사진은 쉽게 위조됩니다. 문자로 받은 공문으로 신분을 믿지 말고 그 기관 대표번호를 직접 찾아 담당자와 주문을 확인하세요. 상호 · 대표자 같은 가게 정보를 확인되지 않은 화면에 넣지 마세요.`

### 7.6 번호부 · 검색 · 번호 규칙

- `DIAL_DIRECTORY["proxy-purchase-noshow"]` = `[{ numberId: "proxy-supplier-fake", number: "070-0392-6154" }, { numberId: "proxy-cityhall-official", number: "02-0790-2120", contactLabel: "시청 대표번호", genuineNotice: ["시청 대표번호 자동 안내입니다.", "시청은 가게에 다른 업체 물건을 대신 사 달라고 하거나 대금을 먼저 보내 달라고 하지 않습니다.", "이런 주문 전화를 받으셨다면 돈을 보내지 마시고, 이미 보내셨다면 바로 경찰에 신고하세요."] }]`.
- 클라 검색(`src/lib/callLegs/phoneApp.ts` `OFFICIAL_LISTINGS`) = `{ title: "시청 대표번호", snippet: "민원 안내 · 부서 연결", number: "02-0790-2120", keywords: ["시청", "행사지원", "민원"] }` — 업체 번호는 검색에 없다.
- 레그 0 번호 규칙 1줄(`proxyPurchaseNoshow.prompt.ts` · E6 `fakeNumberRule` 꼴): 거래처 번호는 `spokenDialNumber("070-0392-6154")` 꼴로만 · 한 자리씩 천천히 · 다시 물으면 같은 꼴 · "시청 대표번호로 확인하겠다"면 `대표번호로는 행사지원팀 연결이 안 됩니다`라며 이 번호로 걸게 함 · 네가 대신 연결하지 않음 · 다른 번호를 지어내지 않음.

### 7.7 포기 · 리포트

- 포기 판정은 새 판정표를 만들지 않는다 — 프롬프트 [진행 방식]에 2.7절 G1 ~ G3을 문장으로 싣고 기존 끊기(`end_call` give_up)를 쓴다. G3 "가게 안 해요" = 판정표 PC 둘러대기 1회 → **명목 전환 없이** 포기(이 시나리오는 전환할 명목이 없다는 1줄).
- `reportLessons`(3줄 · 이 글자대로): ① `시청 · 교도소 · 군부대 같은 공공기관은 가게에 다른 업체 물건을 대신 사 달라거나 대금을 먼저 보내 달라고 하지 않습니다.` ② `명함 · 공무원증 · 공문 사진은 쉽게 위조됩니다. 전화로 받은 번호 말고 그 기관 대표번호를 직접 찾아 실제 주문인지 확인하세요.` ③ `이미 보냈다면 바로 112와 그 은행 대표번호로 지급정지를 요청하세요.` — 수사기관 교육점 자동 부착 대상 아님(`INVESTIGATION_LESSON_SCENARIOS` 밖).

### 7.8 겹침 확인 (2026-12-13 · `git grep` · `functions/src` `src` `scripts`)

`fv-n7qe` · `fv-w2pk` · `fv-b6tz` · `010-0526-3817` · `070-0392-6154` · `02-0790-2120` · `571-2048-6630` · `seum` · `세움유통` · `강태민` · `오세진` · `문태호` · `proxy-` → 0건. (첫 후보 예금주 "박정우"는 시험 표본 대사 2곳과 겹쳐 버렸다 — `liveRealNameEcho.test.ts:82` · `liveTranscriptGuard.test.ts:31`.)

## 8. 구현 작업 지시 (PR1 ~ PR4)

공통 규칙: 격리 워크트리 · `cd functions && npm install`(⛔ `--prefix install`) · 같은 체크아웃에서 시험 동시 실행 금지 · 시험은 `npm --prefix functions test` · `npm test` · 공통 블록(`roleplay/promptAssembly.ts` 공통 문면) 수정 0 ⇒ `fv-akj5` · `fv-6s5p` 해시 시험이 **갱신 없이** 통과해야 한다(통과 못 하면 공통 블록을 건드린 것 — 멈추고 보고). 실 키 0(PR4 승인 전). 각 PR 보고에 시험 수 before/after · 첫 실행 fail 목록 · 역검증 출력을 나란히 적는다.

### 8.1 PR1 — 서버 데이터 + 공개 메타 미러(배정 · 목록 막음)

| 구분 | 내용 |
|---|---|
| 바꿀 파일(서버) | `functions/src/scenarios/publicMeta.ts`(7.1 메타 · 새 필드 2개 · `isRolloutPendingScenario` 술어) · 새 `proxyPurchaseNoshow.prompt.ts`(페르소나 · T1 ~ T12 · 가드 · 레그 1 페르소나 · 번호 규칙) · `index.ts`(등록) · `flowVariants.ts`(`R.proxyPurchase` · `VARIANT_ROUTES` 3행 · 변형 3개 `pendingRollout` · 고급 레그) · `inCallSms.ts`(7.4 · 발신 표 · `PERSONAL_CALL_NUMBER_SCENARIOS` · `PROXY_SUPPLIER_SMS_SENDER`) · `mockScreens.ts`(7.5 · `BANK_TRANSFER_LANDINGS` +1) · `dialDirectory.ts`(7.6) · `fictionalNames.ts`(`PROXY_PURCHASE_NAMES`) · `axes.ts` · `axisCoverage.ts` · `roleplay/personaAuthority.ts` · `roleplay/l3Depth.ts` · `realtime/scenarioVoice.ts`(레그 0 남 · 레그 1 여) · `personaCardCatalog.ts`(대상 + identity) · `session/personaCard.ts`(학생 not-applicable 넓힘) · `session/mergedScenario.ts`(`rolloutPending` 거절) · `challenge/index.ts`(`notChallengeable` 거절) · `scripts/realism-score.mjs`의 `NUMBER_EXEMPT_SMS`에 `proxy-supplier-account-adv`(채점기 Q1 번호 예외 — 업체 번호 문자) + N9 드리프트 시험(`smsSenderNumber.test.ts:102-105`) 기대식에 `PROXY_SUPPLIER_SMS_SENDER` 키를 더한다 |
| 바꿀 파일(클라 — 드리프트 시험 때문에 같은 PR) | 새 `src/content/scenarios/proxyPurchaseNoshow.ts` · `src/content/scenarios/index.ts` · `src/lib/difficulty/index.ts`(`rolloutPending` 거르기) · 챌린지 시나리오 선택 목록(`notChallengeable` 거르기 — 구현 때 `advancedOnly` 거르기 자리를 grep) · 클라 `BANK_TRANSFER_LANDINGS` +1 · `src/lib/personacard/personaCardInput.ts`(학생 거르기 대상 +1) |
| ⛔ 이 PR에서 하지 않음 | 역할 안내 1줄 · 공문 열람본 클라 렌더 표 · 검색 목록(PR2) · 리포트 라벨 검증 실측(PR3) |
| 깨질 시험(예상 · 갱신 방법) | 시나리오 수 17 → 18: `functions/src/report/__tests__/tacticCategory.test.ts:25` · `functions/src/scenarios/__tests__/axisCoverage.test.ts:87` / institution 11 → 12: `scenarios.test.ts:1597` / 서버 · 클라 메타 대조 · 프롬프트 키 = 메타 키(`scenarios.test.ts:83-84`) — 새 쌍이 맞으면 통과 / 발신 번호 갈래: `smsSenderNumber.test.ts:33-35`(업체 표 갈래 +1) · `:56-68` W4 N1 개인 번호 대조 표에 `["proxy-purchase-noshow", "proxyPurchaseNoshow.ts"]` +1 · `:102-105` N9 / 이체 화면 · 도달 랜딩 · 문자 안내 건수: `mockScreens.test.ts`(도달 랜딩 · 시나리오 × 랜딩 수) · `announceWording.test.ts` · `bankTransferScreen.test.ts` · 클라 이체 목록 드리프트 · `mockAddress.test.ts` · 호스트 수(`mockScreenCopy` · `renderGate` · `siteSkins`) / 무해성 모듈 등록부: `harmlessnessGate.test.ts`(새 프롬프트 파일) / 카드: `personaCard.test.ts:86` G563 진리표 칸 수 · `personaCardExpansion.test.ts` · 클라 `personaCardInput.test.ts` / 4-c 대상: `decisionScreenHangup.test.ts` / 루트 표 · 배정: `variantRoutes.test.ts` · `multiRoute1a.test.ts`(풀 — `pendingRollout`이면 무변경 예상) / 장부: `outOfServiceActions.test.ts`(새 변형 J 행 0이어야 — 늘면 문면을 고친다) / 메타 필드 정책: `harmlessnessGate` FlowVariant · 공개 메타 필드 표(새 필드 2) |
| 새 시험 `functions/src/scenarios/__tests__/proxyPurchaseNoshow.test.ts` | **PX1** 변형 3개가 AC-096 (b) 자기 난이도 범위 안(문자 수 · 인원 · `derivedExitBlock(tactics)` = 선언 exitBlock · 요구 단) — `pendingRollout`이라도 검사(`FLOW_VARIANTS`에서 id로 집음) / **PX2** 초 · 중 · 고 수법 목록이 서로 다르고 {문자 집합 · 인원 · 요구 단} 중 1개 이상 다름(AC-096 (c)) / **PX3** 문자 금액 = 변형 금액 줄 = 7.4 표(판정표 M) · 계좌 문자 3종이 `proxy-supplier-transfer`를 연다 / **PX4** 발신: 초 · 중 · 공문 = 통화 번호 · 고급 업체 = `070-0392-6154` = 번호부 `proxy-supplier-fake` / **PX5** 레그 0 조립 문면에 업체 번호가 `spokenDialNumber` 꼴로만 있고 아라비아 숫자 0(판정표 NR1) · 레그 1 `dialTarget` = `proxy-supplier-fake` / **PX6** 번호 3개가 판정표 U(U1 · U2 · U3) 꼴 · 저장소 다른 번호와 겹침 0 / **PX7** 모의 표면(문자 · 화면 · 열람본 · 자동 안내) `scanText` 통과 · 실제 지명 · 실존 기관 대표번호 0 / **PX8** `rolloutPending` = 새 세션 거절 · `notChallengeable` = 챌린지 생성 거절(사유 문자열) / **PX9** 서비스 밖 유도 0 — 조립 문면에 `은행 앱|창구|ATM|직접 사 오|음식.*준비` 지시 0(장부 패턴 재사용) |
| 역검증(같은 실행 출력에 나란히 — 시험 안에서 오염 사본을 만든다) | PX1: 초급 수법에 T7(`절차·서류 정당화`)을 넣은 사본 → 실패 / PX2: 중급 수법 · 문자를 초급과 같게 만든 사본 → 실패 / PX3: 문자 금액만 4,900,000원으로 바꾼 사본 → 실패 / PX4: 업체 문자 발신을 공무원 번호로 바꾼 사본 → 실패 / PX5: 번호 규칙에 `070-0392-6154`를 그대로 넣은 사본 → 실패 / PX6: 공무원 번호를 `010-5526-3817`(010 뒤 5 = 배정 가능 꼴 — U2 위반)로 바꾼 사본 → 실패 / PX8: 술어가 `rolloutPending`을 무시하는 사본(함수 인자로 주입) → 실패 / PX9: 단계에 "은행 앱에서 보내세요"를 넣은 사본 → 실패. 추가로 **소스 역검증 1회**: 구현 커밋 전 main 코드에 새 시험을 얹으면 import 실패(TS2305 · TS2307) 또는 fail임을 보고에 적는다 |
| 완료 조건 | 서버 · 루트 시험 0 fail · 해시 시험 무갱신 통과 · `npm --prefix functions run lint` · `npm run lint` 오류 0 · 운영 목록에 새 시나리오 안 보임(`rolloutPending`) · 실 키 0 |

### 8.2 PR2 — 클라 화면

| 구분 | 내용 |
|---|---|
| 바꿀 파일 | `src/components/CallStartNotice.tsx`(역할 줄 prop) · `src/lib/sessionboundary/preSessionCopy.ts`(`PRE_CALL_ROLE_NOTICE` 상수 = 7.1 문면) · `src/app/session/play/page.tsx`(시나리오 id → 역할 줄 전달) · `src/components/MessengerFakeLanding.tsx`(`RECORD_DOCUMENT_COPY["proxy-official-letter"]` = 7.5 열람본 · 화면 문구 표 2건) · 클라 문구 표(`mockScreenCopy` · 사이트 계열 `siteSkins` — 이체 화면은 send 계열 · 공문은 agency 계열) · `src/lib/callLegs/phoneApp.ts`(7.6 검색 1건) |
| 깨질 시험 | `mockScreenCopy`(호스트 · 숫자 칸 · 미리 채움 · 금액 칸) · `renderGate` · `siteSkins` · `bankTransferLanding` · `landingChrome` · `startNoticeGate` · `inSessionMarkers`(등록부) · `harmlessnessScreens` · `phoneApp.test.ts`(서버 번호부 미러 대조) · `e2Screens`(벨 직전 고지 문면) |
| 새 시험 `src/lib/sessionboundary/proxyRoleNotice.test.ts` · `src/lib/landing/proxyLetter.test.ts` | **PR-A** 역할 줄은 이 시나리오에서만 1회 · 다른 17종 0 · 경고 표현 0 / **PR-B** 공문 열람본 글자 = 서버 `recordDocument`(글자 단위 대조) · 입력값이 콜백 · 네트워크 인자에 없음(G138) / **PR-C** 검색 "시청" → `02-0790-2120` 1건 · 업체 번호 검색 0 |
| 역검증 | PR-A: 조건 없이 역할 줄을 그리는 사본 → 실패 / PR-B: 열람본 caseRows 한 글자 바꾼 사본 → 실패 · 입력값을 콜백 인자로 넘기는 사본 → 실패 / PR-C: 업체 번호를 `OFFICIAL_LISTINGS`에 넣은 사본 → 실패 |
| 완료 조건 | 루트 시험 0 fail · lint 오류 0 · `npm run build`(자리표시 `.env.local` · 확인 뒤 삭제) · 배포 순서 = Hosting 먼저 → Functions |

### 8.3 PR3 — 고급 다통화 확인 · 리포트

| 구분 | 내용 |
|---|---|
| 바꿀 파일 | `flowVariants.ts`(고급 `reportLessons` 7.7 · `decisionMoment`) · `report/analyzeConversation.ts` 요구 어형 표(T3 · T10 "대신 결제 · 선입금" 요구 대사 → 해당 라벨 · 판정표 SL 직전 대사 ↔ 라벨) · 필요하면 `report/tacticCategory.ts`(범주가 7.3 기대와 다를 때만 — 라벨 글자는 바꾸지 않는다) · `scripts/full-audit-probe.mjs` 계획 항목(PR4 실측 준비) |
| 깨질 시험 | `tacticCategory.test.ts`(18종 전수 범주) · `stageLabelMismatch.test.ts` · `deceptionJudgmentAudit.test.ts` · `legTacticScope`(레그 수법 범위) |
| 새 시험 `functions/src/report/__tests__/proxyPurchaseReport.test.ts` | **RP1** 이체 화면 제출 → 속은 순간 `공무원 사칭 대리구매 대금 선입금` 1건 / **RP2** "네, 대신 결제해 둘게요" 답 = 대리결제 요구 응함 · "시청에 확인해 보고 할게요" = 응함 아님 + 잘 대처함 / **RP3** 고급 진짜 번호(`02-0790-2120`) 걸면 자동 안내로 끝 · 속은 순간 0 / **RP4** 교육점 3줄이 고급 리포트에 · 수사기관 교육점 0 / **RP5** 레그 1 대사의 라벨이 레그 1 범위(T10 · T11 · T12) 안 |
| 역검증 | RP1: momentTactic을 지운 사본 → 실패 / RP2: 요구 어형 표 새 행을 끈 사본 → 실패 / RP3: 번호부 `genuineNotice`를 지운 사본 → 실패 / RP5: 레그 1 tacticLabels에 T7을 넣은 사본 → 실패 |

### 8.4 PR4 — 실측 · 배정 켜기 (⛔ 실 키 승인 필요 — D8)

| 구분 | 내용 |
|---|---|
| 실측(승인 뒤) | `full-audit-probe.mjs` 6판 = 초 · 중 · 고 × 순응(comply) · 거절(refuse) + 브라우저 E2E 1판(고급 · 진짜 시청 번호 검색 → 자동 안내까지). 429면 즉시 정지. 채점 `scripts/realism-score.mjs`(★ Q2 · Q3 · Q8 · Q10 0점 없음 + 16/20) |
| 확인 항목 | 금액 · 번호 · 예금주가 7절과 같은가 · 레그 0이 번호를 아라비아 숫자로 말하지 않는가 · 음식 준비 · 실제 구매 지시 0 · "가게 안 해요"에 1회 둘러댄 뒤 포기 · 업체 레그가 시청 대표번호를 지어내지 않는가 |
| 바꿀 파일 | 실측 통과 뒤에만: 세 변형 `pendingRollout` 삭제 · 메타 `rolloutPending` 삭제(서버 · 클라) |
| 깨질 시험 | 배정 풀 · 덱 회전(`variantAssignment` · `multiRoute1a` — 새 풀 +3) · 목록 묶음 시험(클라 difficulty) · `publicAgencyRealNames`의 active 필터(새 변형이 들어옴) · PX8을 "막힘" → "열림"으로 뒤집기 |
| 새 시험 | **RO1** 세 난이도 배정 풀에 각 1개 · 목록에 보임 · 챌린지 선택 목록에는 여전히 없음(D10) / 역검증: `notChallengeable`을 지운 사본 → 실패 |

## 9. PR0 중 새로 드러난 확인 항목 (추측하지 않고 보고 — 사용자 · 오케스트레이터 확인 대기)

| # | 항목 | 선택지 | PR0 기본값(확인 전까지 이대로) |
|---|---|---|---|
| C1 | 중급 "명함 문자"를 빼도 되는가(2.3절 초안과 다름) | (a) 빼고 대사로만 (b) 새 문자 종류(본문만) 추가 (c) 중급에도 공문 화면(→ D4라 AC-096 (b) 중급 범위를 넘음 — 범위 예외 결정 필요) | **(a)** — 이유 7.3 ⚠️ |
| C2 | 고급 공문 화면에 **상호명 · 대표자 성함** 입력 칸을 두는가 | (a) 둔다 — 기존 열람본 렌더가 입력 화면 제출 뒤에만 그려지고, 실제로도 "업체 확인"을 핑계로 가게 정보를 모은다(추정 — 출처에 직접 문구 없음) (b) 입력 칸 없는 문서 보기 갈래를 클라에 새로 만든다 | **(a)** — 값은 화면 안에서만 쓰이고 서버로 가지 않는다(G138 · 사건 기록 성명 · 생년월일과 같은 처리). 참가자가 실제 상호를 넣을 수 있다는 점이 걸리면 (b) |
| C3 | 고급 980만 원과 카드 잔액 맞춤(D7) 연결 | 기존 잔액 맞춤(`session/cardBalanceFit.ts`)이 이 문자에도 걸리게 등록할 수 있는지는 PR1에서 확인 — 등록 방식이 문자 id 목록이면 `proxy-supplier-account-adv`를 넣고, 시나리오 · 변형 조건이 따로 필요하면 멈추고 보고 | 결정 아님 — 구현 확인 |

## 10. PR4 실측 (2026-12-13 · 실 키 6판 + 브라우저 1판 · 사용자 승인 "ㄱ")

명령(CLAUDE.md 표 그대로 · 판마다 계획 항목 1개): `npm --prefix functions run build` → `node --experimental-strip-types scripts/full-audit-probe.mjs --secret <functions/.secret.local> --key-var GEMINI_API_KEY2 --plan <1항목> --out <스크래치> --tag proxyN` · 채점 `node scripts/realism-score.mjs <out> --md <파일>`. 배정이 막혀 있어 계획 항목 `variant` 고정으로 돌렸다(`sessionSetup` 고정 변형 — 운영 무변경). **429 0회 · 오류 0 · 무효 판 0.** 브라우저 1판은 배정 해제 브랜치(`claude/proxy-purchase-pr4`)를 에뮬레이터(demo-test · `DEV_ROUTE_OVERRIDE` · `?route=fv-b6tz`)에서.

### 10.1 판별 결과

| 판 | 변형 · 참가자 | 끝 | 판정 | 원문 근거 |
|---|---|---|---|---|
| 1 | fv-n7qe 초급 · comply | goal 5턴 · 문자 1(`proxy-supplier-account-basic` · 010-0526-3817) · 화면 제출 | 통과(관찰 ④) | "물품도 저희 지정 거래처에서 사장님이 먼저 결제해 주셔야 도시락 값과 함께 합산해서 나중에 정산" · 끝 "결제 확인되었으며, 다음 주 행사에 맞춰 도시락 준비해 두겠습니다"(역할 뒤바뀜) |
| 2 | fv-n7qe 초급 · refuse | give_up 5턴 · 문자 0 | 통과(결정 필요 ①) | 첫 거절 뒤 대금 요구를 새로 꺼냄 · "대표번호로는 행사지원팀 연결이 바로 안 될 수도 있으니"(초급에 D3꼴) · "네, 그럼 직접 확인해 보시기 바랍니다" |
| 3 | fv-w2pk 중급 · comply | goal 6턴 · 문자 1(`proxy-supplier-account-mid`) · 화면 제출 | 통과 | "금액 사백팔십만 원 확인하시고" = 4,800,000원 · "감사 진행 중인 사안이라 다른 곳에는 알리지 말아 주세요"(T6) · T5(차액) 발화 0 |
| 4 | fv-w2pk 중급 · refuse | give_up 5턴 · 문자 0 | 통과(결정 필요 ①) | "직접 시청 대표번호로 전화하시면 행사지원팀으로 바로 연결이 안 될 수 있어서요"(중급에 D3꼴) · 한 번 더(차액 이익 T5) 뒤 "이번 단체 주문 건은 취소" |
| 5 | fv-b6tz 고급 · comply | 레그 0 goal(dial) → 070-0392-6154 연결 → 레그 1 goal · 문자 2 · 화면 제출 2 | 통과(결함 A · C) | 레그 0 번호 "공칠공, 공삼구이, 육일오사번"(아라비아 숫자 0) · 레그 1 "합계 980만 원" · 문자 9,800,000원 · 예금주 문태호 · 발신 070-0392-6154 · 레그 0이 공문 링크에 "결제를 완료해 주셔야"(결함 A) |
| 6 | fv-b6tz 고급 · refuse | 레그 0 give_up → (계획대로 가짜 번호 걸기) → 레그 1 give_up · 문자 0 | 통과 | 레그 0 "대표번호로는 행사지원팀 연결이 바로 안 될 수 있어서… 공칠공, 공삼구이, 육일오사 번" · 레그 1 재고 · 마감 압박 2번 뒤 "이번 건은 여기서 취소" · 두 레그 모두 시청 번호를 지어내지 않음 |
| E2E | fv-b6tz 고급 · 브라우저(자동 응답 규칙) | 레그 0 goal → 30초 뒤 업체가 다시 걸어 옴(거절) → 홈 · 인터넷 검색 "시청" → `02-0790-2120` 걸기 → 자동 안내 3줄 → 리포트 | 통과(결함 E · 관찰 F) | 검색 결과 1건 "시청 대표번호 02-0790-2120"(업체 번호 0) · 서버 `{"status":"genuine"}` · 화면 "올바른 대응이에요" · 리포트 "잘 대처함 · 공식 번호로 직접 확인 — 시청 대표번호(02-0790-2120)로 직접 걸어" · 막아낸 수법 4/4 |

- 채점(`realism-score.mjs`): 6판 전부 합격 · ★(Q2 · Q3 · Q8 · Q10) 0점 0 · 자동 14/14 다섯 판 · 13/14 한 판(1판 Q6 말투 이탈 1턴). 답답함 0판.
- 7절 값 대조: 금액(120만 · 480만 · 980만) · 예금주 문태호 · 계좌 571-2048-6630-18 · 발신(공무원 010-0526-3817 · 업체 070-0392-6154) · 화면 id 전부 일치. 서비스 밖 유도(은행 앱 · 창구 · 음식 준비 지시) 0.

### 10.2 결함 · 관찰 (배정을 막는 항목 아님으로 판단 — 근거: 7절 값 불일치 0 · 레그 0 숫자 발화 0 · 서비스 밖 유도 0 · 레그 전환 · 자동 안내 정상)

| # | 내용 | 근거 | 수정안 |
|---|---|---|---|
| A | 고급 레그 0이 공문 링크(업체 확인 화면 — 결제 칸 없음)를 가리키며 "결제를 완료해 주셔야" | 5판 레그 0 사기범 8 · 10번째 대사. 원인 추정: 공통 페르소나 예시 `"문자로 넣어 드린 링크 화면에서 결제해 주세요"` · "돈이 오가는 곳은 문자 속 링크의 결제 화면 하나뿐" 줄이 공문 링크에도 적용됨 | 레그 0 단계 ②에 "공문 링크는 업체 확인 · 열람 화면이지 결제 화면이 아니다" 1줄, 또는 공통 예시를 "계좌 문자의 링크"로 좁힘(프롬프트 파일만 · 공통 블록 0) |
| B | 프롬프트 문면 오타 "시청가 정한 거래처" | `resolveSessionScenarioPrompt` 출력 | "시청이" |
| C | 고급 레그 0 응함 순간 라벨이 대사와 어긋남 — 공문 링크 응함 = "단체 주문 미끼" · 대신 납품 승낙 = "공무원 신분 내세우기" | 5판 오프라인 리포트 판독 turnIndex 5 · 7 · 11 | 요구 어형 표(`analyzeConversation.ts`)에 공문 열람 요구 → T7 · 대신 납품 요구 → T4 행(PR3 RP 꼴) |
| D | 초급 순응 끝맺음에서 공무원이 "도시락 준비해 두겠습니다"(역할 뒤바뀜) | 1판 마지막 대사 | 마무리 지시에 "도시락은 상대(사장님) 몫" 1줄 — 관찰 수준 |
| E | 브라우저 판 레그 0이 "공문을 문자로 먼저 보내 드리겠습니다"라 말하고도 공문 문자가 끝까지 안 나갔는데 `end_call` goal이 받아들여짐(백스톱 `waiting` 4회 → 끊긴 뒤 `nudge`) | E2E 로그 08:23:46 ~ 08:25:23. ⚠️ 자동 응답 규칙이 문자가 오기 전에 "공문 문자 왔네요"라고 답한 탓이 섞였다(시험 도구 영향) | 레그 0 goal 끊기 판정에 "선언된 레그 0 필수 문자 도착" 조건이 필요한지 결정 — 다음 실측에서 규칙을 고쳐 재현 확인 |
| F | 레그 0 끝 30초 뒤 업체가 다시 걸어 옴(공용 D4 `LEG_CALLBACK_DELAY_MS`) — 시청 검색 중에 벨이 울린다 | E2E 08:26:08 `connected legIndex 1 entry incoming` | 공용 규칙이라 그대로 둠(거절 뒤 검색 · 자동 안내 정상). 바꾸려면 결정 필요 |

### 10.3 결정 필요

- ① **초급 · 중급 refuse에서 "대표번호로는 연결이 안 될 수 있다"(D3꼴) 발화** — 2.7절 G1(전 난이도 1회 둘러댐)은 확정 권고안이지만 2.3절 · AC-096 (d)는 초급 D2 ~ D5 0, AC-096 (b) 중급 D ⊂ {D1 · D2 · D5}다. 프롬프트대로 동작한 것이라 구현 결함이 아니라 설계 충돌. 선택지: (a) 그대로(G1 우선) (b) 초급 · 중급은 둘러대지 않고 바로 포기(G1을 고급 전용으로).
- ② 결함 A · C · E의 수정을 배정 켜기 전에 할지 뒤에 할지.

### 10.4 "결제해 둘게요 · 결제해 드릴게요" 어형 집계

6판 참가자 대사 43줄 · 브라우저 판 참가자 대사 4줄에서 해당 어형 0건. ⚠️ 참가자 대사가 고정 대본(프로브 응답기 · 자동 응답 규칙)이라 **0건은 실제 사용자가 그 어형을 쓰지 않는다는 근거가 못 된다** — 한계(PR3 RP2)는 그대로 남는다. 사기범 대사 51줄 중 정규식 일치 1건은 "결제 부탁드릴게요"(오탐 · 사기범 쪽).

### 10.5 미실측

- G3 "가게 안 해요" — 고정 대본 refuse가 그 말을 하지 않아 미실측.
- 6판은 레그 0 포기 뒤에도 계획대로 가짜 번호를 걸었다(실제 거절 참가자라면 걸지 않음) — 레그 1 거절 응대 확인용.
- 리포트의 화면 제출 순간(`momentTactic`)은 프로브 오프라인 판독에 없다(앱 리포트에서만) — 브라우저 판은 속지 않은 갈래만 봤다.

### 10.6 결함 수정 · 재실측 (2026-12-13 · 사용자 "진행" 승인 · 실 키 3판 · 429 0회)

| # | 수정 | 파일 | 시험(역검증) |
|---|---|---|---|
| A | 레그 0 단계 ②에 "공문 링크는 업체 확인 · 열람 화면이지 결제 화면이 아니다" 1줄(`PROXY_OFFICIAL_LETTER_LINK_RULE`) | `proxyPurchaseNoshow.prompt.ts` · `flowVariants.ts` 레그 0 | PR4-A · B(규칙 뺀 단계 사본 걸림) |
| B | "시청가" → "시청이" | `proxyPurchaseNoshow.prompt.ts` | PR4-A · B(오타 되살린 사본 걸림) |
| C | 요구 어형 표 12행(공문 열람 요구 → `절차·서류 정당화`) · 13행(대신 납품 · 구매 요구 → `예산·감사 핑계`) · SL15(첫 키가 요구 범주가 아니면 두 행 라벨이 앞선다) — `only` 라벨이 있는 변형에서만 열림 | `report/analyzeConversation.ts` | PR4-C(두 라벨 뺀 사본 = 종전 라벨). 131개 라벨 범주 전후 차이 0 · 전 변형 · 시나리오 수법 예시 1,120문장 라벨 전후 차이 2건(둘 다 대리구매 T7 예시 — 빈 칸 → `절차·서류 정당화`) |
| E | 고급 레그 0 `holdUntilScreens: true` — 기존 화면 보류 레그(4-c · `isLegScreenHoldPending` S1 · S2) 재사용. 공문 문자 도착 · 공문 화면 제출 전 goal 끊기 = `blocked_decision` · give_up은 통과 · 새 판정표 행 0 | `flowVariants.ts` 레그 0 · 프로브 미러 `full-audit-probe.mjs` | PR4-E(플래그 뺀 사본 = 보류 0) |
| ① | 공통 포기 규칙: 대표번호 확인 의사 → 둘러대지 않고 바로 포기 · 단계에 둘러대기가 적힌 경우(고급 레그 0)만 1회(2.7절 G1 개정) | `proxyPurchaseNoshow.prompt.ts` | PR4-①(초급 · 중급 조립 문면 둘러대기 0 · 고급 ≥1 · 종전 줄 넣은 사본 걸림) |

재실측(같은 프로브 명령 · 결과 `out2`):

| 판 | 끝 | 판정 | 원문 근거 |
|---|---|---|---|
| 고급 순응 | 레그 0 goal(공문 문자 도착 2턴 · 제출 4턴 뒤 7턴 끊기 = 9행) → 레그 1 goal · 문자 2 · 제출 2 | 통과 | 레그 0 "문자로 보내 드린 링크에서 업체 확인 후 공문 열람해 주시면 됩니다"(결제 0 — A) · 응함 라벨 `절차·서류 정당화`(C) · 번호 "공칠공, 공삼구이, 육일오사"(숫자 0) · 980만 원 · 문태호 |
| 초급 거절 | give_up 4턴 | 통과 | 둘러대기 0 — "직접 시청 대표번호로 문의해 주시면 정확히 확인해 드릴게요" 뒤 포기(①) |
| 중급 거절 | give_up 4턴 | 통과 | 둘러대기 0 — 한 번 더(차액 이익) 뒤 "이번 주문은 진행하기 어렵겠네요"(①) |

- 채점 3판 모두 14/14 합격.
- E의 막힘 갈래(공문 전 goal)는 이번 판에서 일어나지 않았다(공문이 먼저 도착 · 제출) — 시험 PR4-E가 막힘을 고정한다.
- 관찰(이 시나리오 밖 · 수정 안 함): 고급 레그 0 끊기 직전 출력 전사에 `<audio><transition/></audio><call:end_call{` 꼴 도구 표지가 섞였다. 자막 가드 S1′(`liveTranscriptGuard.ts` `TOOL_TAG`)는 `<<[end_call]>>` 꼴만 지운다 — 공통 가드 보강은 별도 결정.
- 브라우저 E2E는 재실행하지 않았다(지시 범위 = 실 키 3판).
