# 유료 사용자용 ElevenLabs 발화 모델 선택 설계 (T-EL1 · 2026-12-01 · 설계만)

> 사용자 요청: *"일레븐랩스도 같이 구현하자. 그 대신 이건 유료 사용자에게 활용할 수 있게 하는 개념으로, 훈련 전에 발화 모델을 선택할 수 있도록"*
> 상태: **설계안 — 사용자 결정(§9 Q1~Q12) 전.** 구현 코드 0줄 · 실 키 호출 0회 · 병합 · 배포 0.

## 0. 금지 · 범위

| 금지 | 내용 |
|---|---|
| ⛔ 안전장치 등급 분기 | 금지어 검사(SP4) · 글자 예산(SP5) · 토큰 봉인 · 무해화는 **엔진 · 등급과 무관하게 같은 코드**를 지난다(PRD AC-050 `docs/PRD.md:1054`) |
| ⛔ 키 노출 | `ELEVENLABS_API_KEY`는 `functions/.secret.local` · Secret Manager에만. 클라 · 응답 · 로그 · 토큰 안에 0 |
| ⛔ `provider: "elevenlabs"` 재사용 | 응답의 `credentials.provider`는 **`"gemini"` 그대로**. `"elevenlabs"`는 ConvAI 에이전트 경로 이름이며 문자 백스톱 EP2 · 확인 전화(`verifyIntercept/index.ts:103`) · 챌린지 분기(`realtime/index.ts:367`)의 **차단 조건**이다 — 이 이름을 쓰면 그 기능들이 꺼진다 |
| ⛔ 복제 통화 변경 | 목소리 복제 통화(Live 자막 → GSV on Modal)는 그대로. ElevenLabs 선택은 복제 통화에 적용하지 않는다 |
| ⛔ 실 키 호출 | 이 문서 작성 중 0회. §7 측정은 계획만(실 과금 = 사용자 승인) |
| 범위 밖 | 결제 · 구독 연동(Q2) · ConvAI 에이전트 경로(`realtime/elevenLabsProvider.ts`) 수정 · 메신저 채널 |

## 1. 현재 상태 (조사 결과)

| 항목 | 사실 | 근거 |
|---|---|---|
| 기존 ElevenLabs 코드 ① | **ConvAI(Agents Platform) speech-to-speech 경로.** 시나리오별 에이전트에 프롬프트를 저장하고 서버는 서명 URL만 발급 | `functions/src/realtime/elevenLabsProvider.ts:1-10` · `:31-50` · `agentMap.ts:3-6` |
| ① 켜지는 조건 | `ELEVENLABS_API_KEY` **그리고** `ELEVENLABS_AGENT_IDS`에 그 시나리오 매핑 | `functions/src/realtime/provider.ts:131-138` · `shared/config.ts:79-81` |
| ① 운영에서 켜져 있나 | **꺼진 것으로 추정** — 메인 체크아웃 `functions/.env`의 `ELEVENLABS_AGENT_IDS=` 값이 빈 값(줄 수 grep `ELEVENLABS_AGENT_IDS=.` = 0). ⚠️ 배포된 함수 환경변수는 보지 않았다. 확인: `gcloud run services describe createrealtimecall --region <리전> --format="value(spec.template.spec.containers[0].env)"`에서 `ELEVENLABS_AGENT_IDS` 값이 빈지 |
| ① 한계 | 난이도 · 카드 · 문자 · 확인 전화 주입 지점이 없다 → 서버 프롬프트가 필요한 세션은 이 경로로 안 보낸다 | `elevenLabsProvider.ts:56-61` · `provider.ts:123-132` |
| 기존 ElevenLabs 코드 ② | `voice/provider.ts`의 `ElevenLabsVoiceProvider`(목소리 복제)는 **TODO 주석만** — 구현 0 | `functions/src/voice/provider.ts:69-74` · `voice/index.ts:3` |
| 키 | `ELEVENLABS_API_KEY = defineSecret(...)` · `createRealtimeCall` · `verifyIntercept` 두 함수가 이미 선언 | `shared/config.ts:6` · `realtime/index.ts:100` · `verifyIntercept/index.ts:183` |
| 키가 운영 Secret Manager에 있나 | **있는 것으로 추정** — 선언된 시크릿이 없으면 배포가 실패하는데 `createRealtimeCall`은 배포돼 있다. 확인: `firebase functions:secrets:get ELEVENLABS_API_KEY`(값 출력 없음 · 버전 목록만) |
| 일반 통화 음성 경로(지금) | Gemini Live가 자막만 → 클라가 문장 단위로 자름(판정표 SC) → `speechTts` HTTP 함수 → Chirp 3 HD 스트림 PCM 24kHz 16bit → 재생 | `src/lib/realtime/speechTts.ts:13-25` · `functions/src/voice/speechTtsHttp.ts:15-30` |
| 자격 발급 | `createRealtimeCall`이 Gemini · 비복제 · 중계 주소 · 키가 있으면 봉인 토큰(목소리 이름 · 말 속도 · 예산 · 금지어)을 붙인다 | `functions/src/realtime/index.ts:335-345` · `voice/speechTts.ts:32-54` |
| 중계 판정 | SP1 토큰 → SP3 글 → SP4 금지어 → SP5 예산(토큰 jti별 **인스턴스 메모리** 합계 8,000자) → 합성 | `voice/speechTts.ts:5-13` · `:18` · `:89-109` |
| 클라 실패 처리 | 판정표 F: 데우기 실패 · 연속 3조각 실패 → **Live 음성**으로 이어감 | `src/lib/realtime/speechTts.ts:5-10` |
| "유료 사용자" 코드 | **사용자 등급 필드 없음.** `UserDoc` = uid · displayName · email · createdAt · lastLoginAt · defenseGrade · sessionCount · ageVerified. `tier`는 **챌린지 문서**의 필드(`ChallengeTier`)일 뿐 | `functions/src/shared/types.ts:11-20` · `:805` · `:835` · `docs/Architecture.md:518` |
| 문서상 유료 개념 | 수익화 로드맵: 결제는 장기 항목, 유료는 "용량 · 편의 · 심화분석 · 시나리오 확장" 축만. 목소리 품질 항목은 표에 없다 | `docs/PRD.md:1146-1161` · AC-050 `docs/PRD.md:1054` |
| 사용자 문서 쓰기 | 클라는 허용 목록 6필드만 쓸 수 있다 → **서버 전용 새 필드는 클라가 못 켠다** | `firestore.rules:16-24` |
| 들어본 샘플 | ElevenLabs **flash v2.5**, 무료 요금제 · 145크레딧, 사람다움 = Harry Kim · Yohan Koo(남) · Han Aim(여) | `.artifacts/handoff/ORCHESTRATOR/board.md:119` · `.artifacts/voice-samples-2026-12-01/1_남_HarryKim.mp3` · `3_남_YohanKoo.mp3` · `4_여_HanAim.mp3` |
| voice_id | **저장소에 없음.** `prototypes/voice-cascade/out/eleven-voices.json`(21개)에 세 이름이 없다(이름 검색에 걸린 것은 "Harry - Fierce Warrior" · 영어 · 다른 목소리) ⇒ 세 목소리는 **공유 Voice Library 목소리로 추정** | 같은 파일 node 검색 |
| 여성 이름 표기 | 과제 "Hana Im" · 파일 `HanAim` · board "Han Aim" — **어느 것이 라이브러리 이름인지 미확인** | 위 세 곳 |

**판단: 최소 변경 = 같은 "자막 → TTS" 자리(`speechTts` 중계)에 엔진을 하나 더 꽂는다.** 클라 스트림 계층(`SpeechTtsStream`) · 자르기(SC) · 실패표(F) · 끼어들기 · 자막 · 리포트 전사는 그대로 두고, 봉인 토큰에 엔진 필드를 더해 서버 `synth`만 갈래로 나눈다. ConvAI 경로(①)는 프롬프트 주입 지점이 없어 이 서비스의 판정표(난이도 · 카드 · 문자)를 못 따르므로 쓰지 않는다.

## 2. 판정표 EL — 누가 · 무엇을 · 언제

### 2-1. 선택 가능 여부 (`createSession`에서 판정 · 판정 순서대로)

| 행 | 조건 | 결과 (세션 문서 `ttsEngine`) |
|---|---|---|
| EL1 | 요청에 `voiceEngine` 없음 · 또는 `"chirp"` | `chirp` (기본 = 지금과 같음) |
| EL2 | `voiceEngine: "elevenlabs"` ∧ 사용자 문서 `voicePremium !== true` | **거절** `failed-precondition` · reason `voice_engine_not_allowed` (조용히 Chirp로 바꾸지 않는다 — 클라가 선택지를 띄운 것 자체가 잘못이므로) |
| EL3 | `"elevenlabs"` ∧ 유료 ∧ 메신저 채널 | `chirp` (메신저는 음성 없음 — 통화로 넘어갈 때 Q8) |
| EL4 | `"elevenlabs"` ∧ 유료 ∧ 복제 목소리 통화(`voiceMode` = clone) | `chirp`와 무관 — **복제 경로 그대로**(GSV). 화면은 애초에 선택지를 숨긴다 |
| EL5 | `"elevenlabs"` ∧ 유료 ∧ 오늘 사용 한도 초과(§5 U2) | 거절 reason `voice_engine_quota` · 화면이 "오늘 프리미엄 목소리 한도를 다 썼어요 — 기본 목소리로 시작" 버튼 제공(문면은 UX 소관) |
| EL6 | `"elevenlabs"` ∧ 유료 ∧ 그 밖 | `elevenlabs` |
| EL7 | 챌린지 참가자 세션(익명 uid · `challengeId` 있음) | `chirp` 고정 (Q7 — 권고: 만든 사람 등급을 따르지 않는다) |

⭐ 자격 판정은 **서버만** 한다 — `voicePremium`은 `firestore.rules:16-24` 허용 목록 밖이라 클라가 쓸 수 없다. 클라는 자기 문서를 읽어 선택지 표시 여부만 정한다(읽기 = `firestore.rules:17`).

### 2-2. 통화 자격 · 합성 (`createRealtimeCall` → `speechTts`)

| 행 | 조건 | 동작 |
|---|---|---|
| ET1 | 세션 `ttsEngine` 부재 · `chirp` | 지금 그대로(토큰 `engine` 부재 = chirp) |
| ET2 | `elevenlabs` ∧ Gemini · 비복제 · 중계 설정 있음 | 토큰에 `engine:"elevenlabs"` · `elVoiceId`(§3 표) · `elModel:"eleven_flash_v2_5"` · **`voice`(Chirp 폴백 목소리 — T-VOICE1 표 그대로)** · `charBudget`(§5 U1) 봉인 |
| ET3 | `elevenlabs`인데 Chirp 조건(ET2) 미충족(중계 꺼짐 · Mock) | 지금 그대로(Live 음성 · 텍스트 폴백) — 엔진은 무관 |
| ET4 | 응답 `provider` | **항상 `"gemini"`**(§0) |

### 2-3. ElevenLabs 실패 → Chirp 폴백 (서버 `speechTts` 안)

| 행 | 조건 | 동작 |
|---|---|---|
| EF1 | ElevenLabs 요청이 머리글 전에 실패(4xx · 5xx · 시간 초과 · 크레딧 소진 · 동시 요청 한도) | **같은 요청 안에서** 토큰의 Chirp 목소리로 다시 합성해 흘린다. 로그 `elFallback:<status>`(숫자만) |
| EF2 | EF1 뒤 그 통화(같은 jti) | Q5 — 권고 **(가) 통화 끝까지 Chirp 고정**(인스턴스 메모리 표시 · 조각마다 목소리가 오락가락하면 사기범이 바뀐 것처럼 들린다) |
| EF3 | 머리글 뒤(소리 일부 나간 뒤) 끊김 | 그 조각은 거기서 끝(지금 Chirp와 같다) · 다음 조각은 EF2 규칙 |
| EF4 | Chirp도 실패 | 지금 판정표 F 그대로(F3 조각 건너뜀 · F2 연속 3회 → Live 음성) |
| EF5 | 데우기(`warm`) | ElevenLabs는 **데우지 않는다**(돈이 든다 · HTTP 요청이라 채널 콜드가 없음 — 추정) · Chirp 데우기는 그대로(폴백 대비) |

### 2-4. 다른 경로와의 관계

| 경로 | ElevenLabs 선택의 영향 |
|---|---|
| 목소리 복제 통화(GSV) | 없음. 선택지 숨김(EL4) |
| ConvAI 에이전트 경로(①) | 없음. 별개 경로 · 이름 충돌 금지(§0) |
| 메신저 | 없음(EL3) |
| 다통화(§142 레그) | 레그마다 같은 토큰 규칙. 후보가 모자라면 §3-2 |
| 챌린지(사용자2) | 없음(EL7 · Q7) |
| 리포트 · 자막 | 없음 — 전사는 Live 자막이 원천(엔진 무관) |

## 3. ElevenLabs 목소리 후보표 (T-VOICE1 Chirp 표와 같은 칸)

> T-VOICE1 표(브랜치 `voice-pool-by-scenario` 작업 중 · `functions/src/realtime/geminiProvider.ts` `MALE_POOL_BY_SCENARIO` / `FEMALE_POOL_BY_SCENARIO`)의 **시나리오 × 성별 칸을 그대로** 쓰고, ElevenLabs 후보와 Chirp 폴백을 나란히 둔다. Chirp 폴백 = 그 칸의 Chirp 목소리(같은 sessionId 해시 · 같은 slot).

| 칸(성별) | 시나리오 | ElevenLabs 후보 | Chirp 폴백 |
|---|---|---|---|
| 남 · 기관 | institutional-impersonation · prosecution-cooperation-call | Yohan Koo → Harry Kim | Alnilam · Orus · Charon |
| 남 · 은행 · 자산 | bank-security-verify-scam · asset-protection-notice-call | Harry Kim → Yohan Koo | Algieba · Iapetus · Schedar · Sadaltager |
| 남 · 협박 | kidnapping-threat · reputation-blackmail-scam | Yohan Koo → Harry Kim | Algenib · Orus · Charon |
| 여 · 금융 · 카드 | loan-refinance-scam · card-company-impersonation · card-delivery-call | Han Aim | Despina · Erinome · Gacrux · Kore |
| 여 · 환급 · 지원금 | tax-refund-scam · messenger-subsidy-smishing-sms | Han Aim | Erinome · Gacrux · Vindemiatrix · Sulafat |
| 여 · 택배 | courier-customs-scam | Han Aim | Aoede · Callirrhoe · Sulafat · Achernar |
| 표 밖 | (성별 합집합) | 남 = 두 남성 · 여 = Han Aim | T-VOICE1 합집합 |

- ⚠️ 칸 배정(누가 기관 · 누가 은행)은 **추정** — 사용자는 "가장 사람 같다"만 말했고 칸별 청취는 안 했다. 확인: §7 M-E2 칸별 청취.
- 모델 = **`eleven_flash_v2_5` 고정**(사용자가 들은 모델 · `board.md:119`). 다른 모델은 소리 · 단가 · 지연이 다르다.
- voice_id는 **구현 전 메인 세션이 확인**(§7 M-E0) — 상수로 두고 출처(라이브러리 이름 · 확인 날짜)를 주석에 남긴다.

### 3-1. 후보 부족 (남 2 · 여 1)

| 행 | 상황 | 동작 |
|---|---|---|
| EV1 | 단일 통화 | 칸 첫 후보(sessionId 해시로 칸 안 회전) |
| EV2 | 다통화 레그 slot이 ElevenLabs 후보 수 이상(남 slot ≥ 2 · 여 slot ≥ 1) | Q6 — 권고 **(가) 그 레그만 Chirp 폴백 목소리**(다른 인물이 같은 목소리면 더 어색하다 · 엔진 차이는 인물 차이로 들린다 — 추정) |
| EV3 | 후보를 늘리기 | Q4 — 라이브러리에서 한국어 목소리 추가 청취(남 4 · 여 4 목표) |

## 4. 서버 · 클라 변경 지점 (구현 단계용 체크리스트)

| 곳 | 지금 | 바꿀 것 |
|---|---|---|
| `functions/src/shared/types.ts:11-20` `UserDoc` | 등급 없음 | `voicePremium?: boolean`(서버 전용) |
| `firestore.rules:18-24` | 허용 목록 6필드 | **무변경**(새 필드가 목록 밖 = 클라 쓰기 거부가 곧 보호). 규칙 시험에 "클라가 `voicePremium` 쓰기 → 거부" 1건 추가 |
| `functions/src/session/index.ts:137` · `:149` | `voiceSelectionSource` 읽기 · 자격 검증 | 같은 패턴으로 `voiceEngine` 읽기(`readOptionalEnum` `["chirp","elevenlabs"]`) → 판정표 EL(새 순수 모듈 `session/voiceEngine.ts`) → 세션 `ttsEngine` 저장 |
| `functions/src/realtime/index.ts:335-345` | Chirp 토큰 | 세션 `ttsEngine`만 읽어(클라 요청값 0) ET2 필드 봉인 |
| `functions/src/voice/speechTts.ts:32-54` · `:89-139` | Chirp 하나 | 토큰 `engine` 갈래 · `SpeechDeps.synthEl` 추가 · EF1 폴백 · ElevenLabs 예산(U1) |
| `functions/src/voice/speechTtsHttp.ts:32` | `secrets: [GSV_TOKEN_KEY]` | `+ ELEVENLABS_API_KEY` · `elStream` = `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream?output_format=pcm_24000` · 헤더 `xi-api-key` · body `{ text, model_id }` · abort 연결 |
| 시험 게이트 | — | `secretDeclarationGate`(speechTts 시크릿 +1) · `anonymousGate`(진입점 변화 없음 — 확인) · 판정표 EL · ET · EF 시험 · 역검증(폴백 끈 사본 fail) |
| `src/app/scenarios/difficulty/page.tsx:487-509` 아래 | 호칭 radiogroup | 같은 꼴 fieldset **"사기범 목소리"**: 기본 / 프리미엄(ElevenLabs). 조건 = 음성 통화 ∧ 비복제 ∧ `voicePremium` 참. 무료 사용자 표시는 Q3 |
| 같은 파일 `:227-240` `createSession` 요청 | — | `voiceEngine` 필드(고른 때만) |
| 개인정보처리방침 · FAQ | 처리자 목록 | ElevenLabs(미국) 추가 여부 Q9 |
| `.env.example` · README | — | 새 환경 값이 생기면(예 일일 한도) 기재. 키는 이미 있음 |

⚠️ **T-VOICE1 의존**: T-VOICE1이 `voice/speechTts.ts` · `realtime/geminiProvider.ts`를 고치는 중이다(`voice-pool-by-scenario` 워크트리 미커밋 diff). ⇒ EL-P1은 **T-VOICE1 병합 뒤** 그 위에서 시작한다(충돌 회피 · Chirp 폴백 목소리 = T-VOICE1 표).

⚠️ **문서 확인 항목(실 호출 없이 공식 문서로)**: ① 스트리밍 엔드포인트가 `pcm_24000`(원시 16bit LE)을 주는지 · 요금제 제한(일부 PCM 형식은 상위 요금제 전용이라는 기억 — 추정) ② flash v2.5 한국어 지원 ③ 요금제별 동시 요청 한도 ④ Voice Library 공유 목소리의 API 사용 조건 · 소유자 삭제 시 동작 ⑤ 상업 사용 가능 요금제 ⑥ 사용 정책(사기 시나리오 낭독 — 훈련 목적이어도 금지 조항에 걸리는지).

## 5. 비용 · 남용 방지

### 5-1. 단가 (⚠️ 전부 추정 — 출처가 엇갈림)

| 항목 | 값 | 근거 · 확인 |
|---|---|---|
| ElevenLabs flash v2.5 API | **$0.04~0.05 / 1,000자**(= $40~50 / 100만 자) · 크레딧 환산 0.5~1크레딧/자로 출처마다 다름 · OpenRouter $20/100만(한시 할인 표기) | 검색 요약(2026-12-01) — elevenlabs.io/pricing/api · developer.puter.com · openrouter.ai. **확인: elevenlabs.io/pricing/api 직접 열기** |
| 비교: Chirp 3 HD | $30 / 100만 자 | `docs/research/gemini-tts-call-voice-design-2026-12-01.md:44`(같은 추정 표기) |
| 구독 고정비 | 무료 요금제는 상업 사용 불가로 기억(추정). 유료 구독 = **사용자 0명이어도 월 고정비** — Architecture §44 목표("사용자 0명이어도 나가는 돈 0", `docs/Architecture.md:8844` 절)와 충돌 | Q10. 확인: 요금 페이지 |

### 5-2. 통화 · 월 추정

| 항목 | 값 | 계산 |
|---|---|---|
| 통화 1건 | 사기범 발화 1,000~2,400자(기존 추정 재사용) × $0.04~0.05/1K ≈ **$0.04~0.12**(약 60~170원) | `gemini-tts-call-voice-design-2026-12-01.md:141`의 글자 수 추정 |
| 통화 1건 상한(예산 꽉 참) | U1 6,000자 × $0.05/1K = **$0.30** | U1 |
| 월(예) | 유료 10명 × 하루 2통화 × 30일 × $0.08 ≈ **$48/월** | 사용 가정 — 순전히 예시 |
| ⚠️ GCP 예산 알림 밖 | ElevenLabs 청구는 GCP ₩5,000 알림에 **안 잡힌다** → ElevenLabs 대시보드의 사용량 알림 · 크레딧 한도를 따로 걸어야 한다 | Q11 |

### 5-3. 남용 방지 판정표 U

| 행 | 장치 | 값(제안) | 위치 |
|---|---|---|---|
| U1 | 통화(토큰)당 글자 예산 | **6,000자**(Chirp 8,000보다 작게 — 20분 통화 상한 위 · 추정) · 넘으면 SP5 대신 **EF1처럼 Chirp로 이어감**(통화를 끊지 않는다) | 토큰 `elCharBudget` |
| U2 | uid별 **일일** 글자 상한 | 예 20,000자/일(≈ 통화 8~20건) · Firestore 카운터 `users/{uid}/usage/{yyyymmdd}` 서버만 씀 | `createSession` EL5(시작 판정) + `speechTts` 증가 |
| U3 | 기존 인스턴스 메모리 예산의 구멍 | `voice/speechTts.ts:13` shortcut — 인스턴스 여럿이면 늘어남 · **자격을 새로 받으면 초기화** ⇒ U2가 메운다 | — |
| U4 | 데우기 | ElevenLabs 데우기 0(EF5) | — |
| U5 | 계정 차원 하드 상한 | ElevenLabs 대시보드 사용량 상한 · 알림(사람이 설정) | Q11 |

⚠️ shortcut 후보: U2를 1차에 빼고 U1 + U5만으로 시작할 수 있다(코드 최소). 단 U3 구멍 때문에 남용 시 한 사람이 통화를 반복해 크레딧을 태울 수 있다 — Q12.

## 6. 지연

| 항목 | 값 | 근거 |
|---|---|---|
| 목표 | **문장 끝(자막) → 첫 소리 ≤ 0.6초**(Chirp 데워진 첫 바이트 153~187ms + 여유) · 통화 체감 = Live 말 끝 → 첫 소리 중앙값 **≤ 1.5초**(Chirp 혼합안 1.3초 수준) | `gemini-tts-call-voice-design-2026-12-01.md:23` · `:25` |
| 예상 | flash v2.5 모델 지연은 짧다고 광고(수치 미확인) · **Functions(리전 지정 없음 → 기본 리전 추정) ↔ api.elevenlabs.io 왕복 + TLS**가 더해짐 · 연결 재사용 안 하면 요청마다 TLS(추정 +100~300ms) | 추정 — M-E1로 확인 |
| 완화 | Node `fetch` keep-alive(인스턴스 전역 에이전트) · 실패 시 EF1이 Chirp로 메우므로 상한 = F3 조각 시간 초과 12초가 아니라 **EF1 전환 상한**(예 2.5초 — 측정 뒤 결정) | — |

## 7. 측정 계획 (⛔ 실 키 · 과금 = 사용자 승인 뒤에만)

| 번호 | 무엇 | 방법 | 예상 소모 |
|---|---|---|---|
| M-E0 | voice_id · 이름 확정(Harry Kim · Yohan Koo · Han Aim/Hana Im) · 계정 라이브러리에 추가 | ElevenLabs 대시보드 Voice Library 검색(메인 세션 · 사람이) — API `GET /v1/shared-voices?search=` 도 가능 | 0크레딧(검색) |
| M-E1 | 첫 바이트 지연 | `prototypes/voice-cascade/chirp-voices.mjs`와 같은 방식 스크립트: `/stream?output_format=pcm_24000` · 같은 대사 16요청 · 첫 바이트 ms · 로컬 + 배포 함수(에뮬레이터 아님) 각각 | 대사 40자 × 16 × 2 ≈ 1,300자 |
| M-E2 | 칸별 청취(§3 배정 확인) | 칸마다 대표 대사 2줄 × 3목소리 | 약 600자 |
| M-E3 | 실통화 1건(구현 뒤) | 기존 실통화 측정과 같은 절차 · `ttsFirstAudio` 로그 비교 Chirp vs ElevenLabs | 통화 1건(1,000~2,400자) |
| 기준 | 합격 = M-E1 데워진 중앙값 ≤ 0.6초 · M-E3 체감 ≤ 1.5초 · 폴백(EF1) 0회 | | |

## 8. 키 관리

| 항목 | 규칙 |
|---|---|
| 저장 | `functions/.secret.local`(로컬) · Secret Manager(운영) — 이미 `ELEVENLABS_API_KEY`로 선언(`shared/config.ts:6`) · 새 시크릿 0 |
| 쓰는 함수 | `speechTts`에 `secrets:` 추가(유일한 신규 사용처) · `createRealtimeCall`은 이미 선언(`realtime/index.ts:100`) · 토큰엔 voice_id만, 키는 0 |
| 클라 | 키 0 · 응답에 voice_id도 0(토큰 암호문 안에만) |
| 로그 | 상태 코드 · 글자 수 · ms 숫자만(지금 `speechTtsHttp.ts:58`과 같은 원칙) · ElevenLabs 응답 본문 0 |
| ⚠️ `.env` 충돌 | 시크릿 키를 `functions/.env`에 두면 배포 400(CLAUDE.md 배포 행 주의) — 지금 `.env`에 없음 확인 |

## 9. 사용자 결정 목록 (⭐ = 추천)

| Q | 질문 | 선택지 |
|---|---|---|
| Q1 | 유료 사용자를 어떻게 정하나 | ⭐ (가) 사용자 문서 `voicePremium` 서버 전용 플래그 · 관리자만 켬(스크립트) (나) 결제 연동까지 |
| Q2 | 결제 · 구독 연동 | ⭐ (가) 이번 범위 밖(PRD 수익화 로드맵 `docs/PRD.md:1146` 그대로) (나) 지금 함께 설계 |
| Q3 | 무료 사용자에게 선택지를 보이나 | ⭐ (가) 안 보임 (나) 잠긴 선택지 + "프리미엄" 안내 |
| Q4 | 목소리 후보 | ⭐ (가) 들은 3개로 시작(§3) · 측정 M-E2 뒤 칸 확정 (나) 라이브러리에서 남 4 · 여 4로 늘린 뒤 시작 |
| Q5 | ElevenLabs가 한 번 실패하면 | ⭐ (가) 그 통화 끝까지 Chirp (나) 조각마다 다시 시도 |
| Q6 | 다통화에서 후보가 모자라면 | ⭐ (가) 그 레그만 Chirp (나) 같은 ElevenLabs 목소리 재사용 |
| Q7 | 챌린지 참가자(사용자2) | ⭐ (가) 항상 Chirp (나) 만든 사람 등급을 따름 |
| Q8 | 메신저 → 통화로 넘어간 통화 | ⭐ (가) 메신저 시작 전 화면에서도 고르게 하지 않음 → Chirp (나) 메신저 시작 화면에도 선택지 |
| Q9 | 개인정보처리방침에 ElevenLabs(미국 · 사기범 대사만 · 대사에 참가자가 넣은 이름이 섞일 수 있음) 추가 | ⭐ (가) 구현 PR에서 함께 추가 (나) 대사에서 카드 이름을 가린 뒤 보냄(복잡) |
| Q10 | ElevenLabs 요금제 | ⭐ (가) 사용량제/최소 유료 요금제 — 월 고정비 수용 여부를 요금 페이지 확인 뒤 결정 (나) 무료 요금제 유지(상업 사용 불가면 운영 불가 — 추정) |
| Q11 | 비용 알림 | ⭐ (가) ElevenLabs 대시보드 사용량 상한 · 알림을 사람이 설정 (나) 서버 일일 카운터만 |
| Q12 | uid별 일일 상한(U2)을 1차에 넣나 | ⭐ (가) 넣는다(예 20,000자/일) (나) 2차로 미룸 |
| Q13 | PRD 수익화 표(`docs/PRD.md:1155`)에 "통화 목소리 품질" 행 추가 | ⭐ (가) planner 패스로 추가(AC-050 "편의 축" 판정 — 안전장치 무관) (나) 설계 문서만 |

**AC-050 검증 1줄**: 엔진은 합성 목소리만 바꾸고, 금지어(SP4) · 예산 · 토큰 · 무해화 · 세션 전후 고지 · 종료 컨트롤은 같은 코드를 지난다 ⇒ 안전장치 게이팅 0 · "편의 축"(`docs/PRD.md:1054` · `:1151`).

## 10. 구현 단계 (PR 단위)

| PR | 내용 | 의존 | 배포 대상 | 끝 기준 |
|---|---|---|---|---|
| EL-P0 (코드 0) | M-E0 voice_id · §4 문서 확인 6항 · M-E1 · M-E2 | Q4 · Q10 · 실측 승인 | — | 숫자 표 · voice_id 확정 |
| EL-P1 서버 합성 | `speechTts` 엔진 갈래 · EF1~EF5 · U1 · 시크릿 선언 · 시험(역검증 포함) | **T-VOICE1 병합** · EL-P0 | `speechTts` | functions 시험 통과 |
| EL-P2 서버 자격 | `UserDoc.voicePremium` · 판정표 EL(`createSession`) · ET(`createRealtimeCall`) · U2 카운터(Q12) · 관리자 플래그 스크립트 · 규칙 시험 | EL-P1 | `createSession` · `createRealtimeCall` (+ `speechTts` U2 증가) | functions 시험 · 에뮬레이터 스모크(무료 거절 · 유료 토큰 · 폴백) |
| EL-P3 클라 | 난이도 화면 fieldset · 요청 필드 · 개인정보처리방침(Q9) | EL-P2 | Hosting | 루트 시험 · 빌드 · 실통화 M-E3 |

배포 순서: 서버(P1 → P2) 먼저 · Hosting 나중 — 옛 화면은 `voiceEngine`을 안 보내므로 EL1(= 지금 동작). 함수 3개가 함께 바뀌는 P2는 일부 배포 금지(CLAUDE.md 전체 배포 행 ⛔ 참고) 대상인지 구현 때 판단.

## 11. 문제 · 위험

| 위험 | 내용 | 대응 |
|---|---|---|
| 공유 목소리 소멸 | Voice Library 목소리는 소유자가 내리면 사라질 수 있다(추정) | EF1 폴백이 통화를 지킴 · 문서 확인 ④ |
| 사용 정책 | 사기 대사 낭독이 ElevenLabs 금지 조항에 걸릴 가능성(추정) | 문서 확인 ⑥ — 걸리면 이 기능 보류 |
| 비용 감시 사각 | GCP 알림 밖 | Q11 |
| 목소리 바뀜 | 폴백 · 다통화에서 Chirp와 섞임 | Q5 · Q6 |
| 외부 처리자 | 대사가 미국 서버로 | Q9 |
