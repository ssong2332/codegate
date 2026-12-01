# 일반 통화 사기범 음성 → Cloud TTS Chirp 3 HD 전환 설계 (T-TTS1 · 2026-12-01 · 개정 1)

> 상태: **설계만**(코드 · 배포 · 실 키 호출 0). 결정 질문 §9 승인 전 구현 금지.
> 개정 1(같은 날 · 오케스트레이터 요청): 대상 엔진을 Gemini TTS → **Cloud Text-to-Speech Chirp 3 HD**로 바꿈. Gemini TTS 탈락 사유는 §1-2.
> 근거 표기: `파일:줄` = 이 브랜치 코드 · [문서] = Google 공식 문서(2026-12-01 열람) · [메인 실측] = 오케스트레이터 세션 실측(12-01) · **추정** = 확인 안 한 값(확인 방법 함께).
> 파일 이름은 PR 링크를 지키려고 그대로 둔다(내용은 Chirp 3 HD).

## 0. 금지 · 범위

- ⛔ 복제(clone) 통화 경로(§143 GSV)는 바꾸지 않는다 — 이 설계는 `voiceMode: "generic"` 통화만.
- ⛔ 키 · 서비스 계정 자격을 브라우저로 보내지 않는다(§2).
- ⛔ 실 키 측정은 매번 사용자 승인.
- ⛔ TTS 실패 시 조용히 다른 목소리로 바꾸지 않는다 — 판정표 F(§5)대로만, 진단 로그 남김.
- 범위 밖: ElevenLabs · 메신저 텍스트 경로 · 리포트 채점 규칙.

## 1. 전제와 기준선

| 항목 | 값 | 근거 |
|---|---|---|
| 지금 일반 통화 소리 | Gemini Live(`gemini-3.8-live`) 네이티브 오디오 직접 재생 | `functions/src/realtime/geminiProvider.ts:350` · `GeminiVoiceSession.tsx` `if (!cloneTts)` 재생 분기 |
| 재사용할 구조 | 복제 통화: Live는 오디오를 만들되 재생 안 함 → 출력 전사를 조각으로 잘라 합성 서버로 → 받은 PCM 재생 | `src/lib/realtime/cloneTts.ts` · `GeminiVoiceSession.tsx`(push · endTurn · cancel) |
| Live 말 끝 → 첫 오디오 | 중앙값 **0.64초**(0.52~0.80 · 10발화) · 첫 자막 = 첫 오디오 시각 · C2 첫 조각까지 +0.01~0.03초 | [메인 실측] M-T1 |
| Chirp 3 HD 스트리밍 첫 소리 | 데워진 연결 **153~187ms**(16요청 · 429 0) · **첫 연결 약 14.8초(콜드)** · 일반(비스트리밍) 합성 1.0~1.35초 | [메인 실측] `prototypes/voice-cascade/chirp-voices.mjs` |
| 스트림 무입력 끊김 | 입력 5초 없으면 스트림이 끊김 | 10-20 프로토타입 기록([메인 실측] 전달) · ⚠️ 공식 문서에는 시간 제한 언급 없음 |
| 혼합안(Live 자막 → Chirp) | 중앙값 약 1.3초(6/6) | 같은 프로토타입 기록 |
| 사용자 청취 | Chirp 3 HD ≥ Gemini TTS ≫ Live | [메인 실측] 사용자 판정 |

### 1-1. 공식 문서 확인 결과 [문서]

| 질문 | 답 | 출처 |
|---|---|---|
| 한국어 | 언어 표에 "Korean (South Korea) \| ko-KR" | docs.cloud.google.com/text-to-speech/docs/chirp3-hd |
| 목소리 이름 | 형식 `<locale>-<model>-<voice>`(예 `en-US-Chirp3-HD-Kore`) → `ko-KR-Chirp3-HD-<이름>` | 같음 |
| 남성(표 기준) | Achird · Algenib · Algieba · Alnilam · **Charon** · Enceladus · **Fenrir** · Iapetus · Orus · **Puck** · Rasalgethi · Sadachbia · Sadaltager · Schedar · Umbriel · Zubenelgenubi | 같음 |
| 여성(표 기준) | Achernar · **Aoede** · Autonoe · Callirrhoe · Despina · Erinome · Gacrux · **Kore** · Laomedeia · **Leda** · Pulcherrima · Sulafat · Vindemiatrix · Zephyr | 같음 |
| 스트리밍 | 양방향 스트리밍(`StreamingSynthesize` · 첫 메시지 = 설정, 다음 = 글) · "only compatible with Chirp 3: HD voices" · 출력 ALAW · MULAW · OGG_OPUS · PCM | docs/create-audio-text-streaming |
| SSML | "SSML tags are not currently supported for streaming requests" | chirp3-hd |
| 말 속도 | `speaking_rate` 0.25~2.0 · 스트리밍 설정(`streaming_audio_config`)에서도 됨 | 같음 |
| 쉼 | `markup` 필드의 `[pause short]` · `[pause]` · `[pause long]` — 스트리밍 입력에서도 됨 · "might occasionally disregard" · Preview | 같음 |
| 발음 지정 | `custom_pronunciations`(IPA · X-SAMPA) · 스트리밍 예시에 있음 · ko-KR 제외 목록에 없음 | 같음 |
| 말투(감정) 지시문 | **없음** — Gemini TTS의 `style` 같은 자연어 지시 항목이 문서에 없다 | 같음(항목 부재) |
| 할당량 | `Chirp3RequestsPerMinutePerProject` **200** · `ConcurrentStreamingSessionsPerProject` **100** · 요청당 5,000바이트(늘릴 수 없음) · 요청 수 한도만 콘솔에서 올릴 수 있음 | docs.cloud.google.com/text-to-speech/quotas |
| 인증 | 문서 = ADC(서비스 계정) · gcloud 자격. "attaching a service account … preferred" for Google Cloud 컴퓨트. API 키는 이 페이지에 언급 없음(단 프로토타입이 API 키로 동작 — `chirp-voices.mjs` `new TextToSpeechClient({ apiKey })`) | docs/authentication |
| 단가 | Chirp 3 HD **$30 / 100만 글자**(0~100만 구간 · 글자 = 공백 · 줄바꿈 포함) · 결제 계정 필수 · Chirp 3 HD 월 무료 글자 수는 **확인 못 함** | cloud.google.com/text-to-speech/pricing — ⚠️ 원문 페이지 추출 실패 · 검색 결과 요약 값(현지화 페이지 여러 개 같은 값). 확인: 콘솔 가격 페이지 직접 열기 |

### 1-2. Gemini TTS 탈락 사유(개정 전 대상)

| 항목 | 값 | 근거 |
|---|---|---|
| 무료 등급 Flash TTS | RPM 3 · RPD 10 | [메인 실측] AI Studio 콘솔(프로젝트 voicefishing) |
| Tier 1 | RPM 10 · RPD 100 · TPM 10K | 같음 |
| 결론 | 통화당 15~30요청 → 하루 약 5통화 — 운영 불가. Lite도 같음 | 같음 |
| 첫 소리 | 0.81~0.98초(`streamGenerateContent` · n=3) 뒤 429 | [메인 실측] M-T1 |
비교: Live는 무료 등급 RPM · RPD 무제한([메인 실측] 콘솔) · Chirp 3 HD는 RPM 200 · 동시 스트림 100([문서]).

## 2. 키 보호 · 중계 위치 (질문 1)

Cloud TTS 스트리밍은 gRPC 양방향 스트림이다(클라이언트 라이브러리 `@google-cloud/text-to-speech` `streamingSynthesize()`) — 브라우저에서 직접 부르지 않는다(브라우저 gRPC 불가 · 자격 노출). **서버 중계**가 필요하다.

자격 선택:
- **서비스 계정(ADC) — 권고.** Functions는 같은 GCP 프로젝트 기본 서비스 계정으로 부를 수 있어 **키 이동 0 · 새 시크릿 0**(문서의 "preferred" 방법). 필요 조건: 그 프로젝트에 Text-to-Speech API 사용 설정 · 결제 연결(**확인 필요** — 콘솔 API 목록). ⚠️ `GOOGLE_TTS_API_KEY`가 어느 프로젝트 키인지 확인 못 함 — 할당량 · 과금이 그 프로젝트에 붙는다.
- API 키 — 프로토타입에서 동작 확인. Modal 등 GCP 밖 중계면 이것뿐. 키를 TTS API 전용으로 제한(프로토타입 주석에 이미 제한했다고 적힘).

| 안 | 내용 | 장점 | 단점 · 위험 |
|---|---|---|---|
| **A. Cloud Functions(권고)** | 조각마다 HTTP 요청(텍스트 + 봉인 토큰) → 함수가 Chirp 스트림을 열어 PCM을 응답 본문으로 흘려보냄. TTS 클라이언트는 모듈 전역(같은 인스턴스에서 gRPC 채널 재사용) | 서비스 계정 = 키 이동 0 · 같은 프로젝트 · 새 서비스 0 · 동시 실행 인스턴스가 채널 공유 | ① **HTTP 응답 스트리밍이 실제로 청크 단위로 브라우저에 오는지 확인 필요**(추정 — Functions v2 = Cloud Run이라 될 것으로 보나 미측정 · 안 되면 조각 전체 합성 뒤 한 번에 = 짧은 조각은 수백 ms 손해 추정) ② WS가 아니라 클라 스트림 계층을 조금 새로 씀(cancel = `AbortController`) ③ 함수 콜드 + 채널 콜드(14.8초) — §3 데우기 ④ 진입점 +1 → `anonymousGate` · 시크릿 선언 시험 갱신 |
| B. Modal CPU 클래스 | `services/` 새 클래스(GPU 0 · `@modal.concurrent(max_inputs` 수십)) · 같은 `/ws` 규약 · 토큰 봉인(`gsvtoken`) · `Budget`/금지어(`textguard`) 재사용 | 클라 `CloneTtsStream` · 넘겨받기 HO · 끊기 대기 UI3 그대로 · 연결 1개 · cancel 즉시 | API 키를 Modal Secret에 둠(키 위치 +1) · Modal us-east ↔ 한국 왕복 · Modal 콜드 + 채널 콜드 · 운영 서비스 +1 · ⛔ 기존 `Gsv` 클래스(T4 · `max_inputs=1`) 재사용 금지 |
| C. Cloud Run WS | 같은 프로젝트에 WS 서버 | 서비스 계정 · WS | 새 배포 절차 · 운영 대상 +1 |

**권고 A**(키 이동 0이 가장 큰 이유). 단 P0에서 응답 스트리밍 확인이 실패하면 B로. → 결정 Q2.
토큰: `createRealtimeCall`이 봉인 토큰(만료 25분 · 목소리 이름 · 말 속도 · 글자 예산 · 금지어)을 내려주고, 함수는 토큰만 믿는다(클라가 목소리 · 예산을 바꿀 수 없게 — ADR-0004와 같은 원칙). 키 봉인 방식은 `functions/src/voice/gsvToken.ts` 재사용.

## 3. 콜드 14.8초 · 5초 무입력 끊김 대응

| 행 | 상황 | 대응 |
|---|---|---|
| K1 | 채널 콜드(첫 연결 14.8초) | 벨이 울리는 동안(클라가 자격 미리 받기 직후 — §143.21 HO1과 같은 자리) **데우기 요청 1회**: 함수가 TTS 클라이언트를 만들고 아주 짧은 글(예 "네.")을 합성해 버림 → 같은 인스턴스 채널이 따뜻해짐. ⚠️ 데우기 요청과 통화 요청이 **같은 인스턴스**에 간다는 보장 없음(추정 위험 — 확인: P0에서 데우기 뒤 첫 조각 지연 측정). 보장하려면 `minInstances: 1`(상시 과금) — 결정 Q8 |
| K2 | 14.8초 중 무엇이 콜드인지 | 라이브러리 로드 · 인증 토큰 · TLS · gRPC 채널 중 어디인지 **모름**(확인: P0에서 단계별 시각) |
| K3 | 5초 무입력 끊김 | **조각마다 새 스트림**(설정 1 + 글 1 + 닫기) — 무입력 구간이 생기지 않는다. 데워진 채널 위 새 스트림 = 153~187ms 실측(프로토타입은 요청마다 새 `streamingSynthesize()` 호출). 통화 내내 스트림 하나를 유지하는 안은 무입력 5초 때문에 keep-alive가 필요하고 이득이 없다 → 탈락 |
| K4 | 통화 중 인스턴스 교체(스케일 · 재시작) | 그 조각만 콜드 → 판정표 F의 F3(조각 시간 초과) |

## 4. 억양 · 목소리 (질문 3 · 4)

### 4-1. 억양
- Chirp 3 HD는 **자연어 말투 지시가 없다**([문서] 항목 부재). 스트리밍에서는 SSML도 안 된다.
- 쓸 수 있는 것: ① 목소리 고르기 ② `speaking_rate`(시나리오별 값 — 예 협박 1.0 · 기관 1.1 · 상담원 1.05 — 청취로 정함) ③ `markup` 쉼 태그(1차 범위 밖 — 모델 자막에 태그가 없음) ④ `custom_pronunciations`(가상 기관명 · 숫자 읽기 문제 생기면).
- 감정은 **글에서 모델이 추론하는 억양뿐**(Live의 턴별 감정 표현은 잃는다). 사용자 청취(Chirp ≥ Gemini TTS)는 이 조건에서 나온 판정이다.

### 4-2. 목소리
- 지금 풀의 이름이 Chirp 3 HD 목록에 **모두 있다**: 남 Puck(`geminiProvider.ts:369`) · 레그 Puck · Charon · Fenrir(374줄) / 여 Aoede(368줄) · 레그 Aoede · Kore · Leda(375줄) — 성별도 문서 표와 일치. 원천 함수 `pickGeminiVoiceName` · `pickLegVoiceName` · 성별 표 `SCENARIO_SPEAKER_GENDER`(`scenarioVoice.ts`)를 그대로 쓰고 `ko-KR-Chirp3-HD-` 앞붙이기만 → **폴백(Live 음성)으로 넘어가도 같은 이름**.
- 다통화 레그: 레그마다 `createRealtimeCall`이 새 토큰 → 그 레그 목소리 자리가 들어감(구조 변경 0).
- 풀 교체(예: 남 Charon · Orus · Iapetus 청취 비교 — 프로토타입 기본 목록)는 결정 Q5.

## 5. 실패 · 끼어들기 · 전사 · 판정표 영향 (질문 5)

### 판정표 F — TTS 실패 시
| 행 | 조건 | 동작 |
|---|---|---|
| F1 | 통화 시작 때 데우기 · 첫 조각이 상한(8초 — 추정값, P0 측정으로 정함) 안에 안 됨 | 이 통화는 Live 음성(종전)으로 · 로그 `ttsFallback:"connect"` |
| F2 | 통화 중 연속 3조각 실패 | 남은 통화 Live 음성 · 로그 `"failing"` |
| F3 | 한 조각 실패(429 · 시간 초과 · 5xx) | 그 조각 건너뜀 + 로그(1차) — 그 턴을 Live 오디오로 메우는 것은 문장 겹침 · 빠짐 위험이라 측정 뒤(P5) |
| F4 | 복제 통화 | 종전 D5 그대로 |
⚠️ F1 · F2는 통화 중 목소리 결이 바뀐다(같은 이름이라도 Live와 Chirp 소리가 다름). 대안 = 실패하면 통화 종료(복제 D5와 같음) — 결정 Q6.

### 끼어들기 · 끊기
- 끼어들기: `stopAllPlayback` → `cancel()`(`GeminiVoiceSession.tsx` 644줄 부근) → A안 = 진행 중 요청 abort(함수는 클라 연결 끊김을 보고 Chirp 스트림 `cancel`) · B안 = WS `cancel`.
- 사기범 끊기 대기 UI3 `if (cloneTts?.busy()) return`(722줄) · 반이중 `onIdle → scheduleGateClose`(1505줄) 그대로.

### 자막 · 리포트 전사
- 화면 자막 · 저장 전사 = Live 출력 전사(무변경).
- ⚠️ 들리는 말 = 자막 글: (a) 숫자 · 계좌 · 금액 표기를 Chirp가 다르게 읽을 수 있음(확인: M-T2 대본에 숫자 문장) (b) `guardScammer`가 바꾼 글("OO은행")이 소리로도 들림 (c) 사고 문장 차단(§116)은 더 확실해짐 (d) 요청당 5,000바이트 — 한국어 1글자 3바이트(UTF-8)라 조각 약 1,600자 상한(C1 60자라 문제 없음).

### 바뀌는 · 깨지는 곳 (구현 체크리스트)
| 곳 | 지금 | 바꿀 것 |
|---|---|---|
| `cloneTts.ts:10` `CLONE_TTS_SAMPLE_RATE = 32000` · `GeminiVoiceSession.tsx:1315` | 32kHz 고정 | Chirp PCM 24kHz 분기(프로토타입: 스트림 앞에 WAV 헤더가 붙어 올 때가 있어 떼는 처리 필요 — `chirp-voices.mjs` "RIFF" 검사) |
| `gsvProvider.ts` `CLONE_TTS_CHAR_BUDGET = 3000` | 통화당 3000자 | 20분 일반 통화엔 모자람(추정) → 별도 예산(예 8000) |
| `connectTimeoutMs(Boolean(credentials.cloneTts))` · CW 판정표 | 복제면 150초 대기 | 필드를 `cloneTts`와 분리(`speechTts` 등) — CW · D5가 안 걸리게 |
| `useRealtimeCall.ts:402` `handleCloneTtsFailed` | 통화 종료(D5) | TTS는 판정표 F 처리기 따로 |
| 음량 정규화 `normalizeChunk`(§114) | Live 기준 RMS | Chirp 원본 크기 측정 뒤(M-T2) |
| §140 10분 무음 재연결 | Live만 | 조각마다 새 요청이라 영향 없음(추정) · 토큰 25분 만료와 맞음 |
| `provider.ts:142` · `index.ts:251` | 복제만 자격 부착 | generic + TTS 설정 있음 → TTS 자격 |
| 시험 게이트 | — | `anonymousGate`(진입점 +1) · `secretDeclarationGate` · 판정표 C · CW · HO · UI · `cloneTts.test.ts` |
| 진단 | `cloneSetup` 줄 | `ttsFirstAudio` 같은 계측 |

## 6. 지연 추정(갱신)

- 지금: 0.64초(중앙값).
- Chirp 경로(**추정**): 첫 자막 0.64 + C2 첫 조각 0.02 + 중계 왕복(한국 ↔ Functions 지역 — 지역 확인 못 함 · 0.15~0.3) + Chirp 첫 소리 0.15~0.19 ≈ **0.96~1.15초** → 턴마다 **약 0.3~0.5초 늘어남**.
- 프로토타입 혼합안 실측 중앙값 약 1.3초와 대체로 맞음(혼합안은 중계 없이 PC에서 직접 — 조건 다름).
- A안에서 응답 스트리밍이 안 되면 조각 전체 합성 시간이 더해짐(추정 +0.2~0.5초).
- 확인: P4 실통화 `ttsFirstAudio`.

## 7. 요청 한도 · 비용

| 항목 | 값 | 근거 |
|---|---|---|
| RPM | 프로젝트당 200 | [문서] quotas |
| 동시 스트림 | 프로젝트당 100(조각마다 짧게 열고 닫으므로 동시 통화 수보다 작게 잡힘) | 같음 |
| 동시 통화 상한(추정) | 통화당 분당 조각 3~5 → 200 RPM ÷ 4 ≈ **약 50통화 동시** | 계산 · 추정 |
| 통화 1건 비용(추정) | 사기범 발화 4~8분 × 분당 250~300자 ≈ 1,000~2,400자 × $30/100만 ≈ **$0.03~0.07** | 단가 = 검색 요약 값 |
| 월 무료 글자 | Chirp 3 HD는 확인 못 함(Standard 음성 400만 자 무료라는 언급만) | 확인: 가격 페이지 · 콘솔 |
⚠️ Live 오디오는 계속 생성되고 버려진다(Live 무료 등급 · 비용 0 — [메인 실측] 콘솔).

## 8. 작업 단위(PR) · 측정 계획

| PR | 내용 | 의존 | 끝 기준 |
|---|---|---|---|
| P0 확인(코드 거의 0) | ① 프로젝트 TTS API 사용 설정 · 서비스 계정 호출 가능 ② `GOOGLE_TTS_API_KEY` 프로젝트 ③ Functions HTTP 응답 스트리밍 청크 도착 시각(에뮬레이터 + 배포 1회) ④ 콜드 14.8초 단계 분해 · 데우기 효과 | 승인 | 숫자 표 |
| P1 서버 중계 | A안 함수 · 봉인 토큰 검사 · Chirp 스트림 → PCM 응답 · abort → cancel · 예산 · 금지어 · 데우기 경로 · 시험 | Q2 · P0 | functions 시험 통과 |
| P2 서버 자격 | `createRealtimeCall`이 generic이면 TTS 토큰(목소리 · 말 속도 봉인) · 시나리오별 속도 표 · 시험 | P1 | 시험 통과 |
| P3 클라 | 스트림 계층(조각 요청 · 24kHz · 헤더 떼기 · abort) · 판정표 F · 데우기 호출(벨 울릴 때) · 계측 · 시험 | P2 | 루트 시험 통과 |
| P4 실통화 | 배포(Hosting → Functions) · M-T4 · 청취 | 사용자 승인 | 지연 · 청취 |
| P5(선택) | F3 Live 메우기 · 쉼 태그 · 발음 사전 | 결과 | — |

| ID | 무엇 | 방법 | 세션 |
|---|---|---|---|
| M-T1 | ✅ 끝([메인 실측]) | — | — |
| M-T2 | 청취 · 음량 · 숫자 읽기 | 같은 대본(숫자 · 금액 · 계좌 포함)을 목소리 3~4개 × 속도 2개로 | 약 2,000자 |
| M-T3 | 중계 경유 첫 소리 · 콜드 분해 | P0 ③ ④ | 데우기 포함 10요청 |
| M-T4 | 배포 뒤 실통화 | `[gemini-latency]` `ttsFirstAudio` | 사용자 |

## 9. 사용자 결정 질문 (if/then)

| # | 질문 | 선택지 → 그러면 | 권고 |
|---|---|---|---|
| Q1 | 턴마다 약 0.3~0.5초(추정) 늦어지는 것을 받아들이나? | 예 → P0부터 · 아니오 → 보류 | **예**(청취 차이가 큼 · 혼합안 실측 1.3초) |
| Q2 | 중계 위치 | A Functions(서비스 계정 · 키 이동 0) → P0 ③ 확인 뒤 P1 · B Modal CPU(API 키를 Modal에) → 클라 재사용 최대 · C Cloud Run | **A**(P0 ③ 실패하면 B) |
| Q3 | 결제 · 무료 글자 | 결제 연결된 프로젝트에서 쓰기(통화당 추정 $0.03~0.07) → 진행 · 무료 안에서만 → 월 글자 상한 가드 추가 | **진행 + 월 사용량 알림(콘솔 예산 알림)** |
| Q4 | 억양 | 목소리 + 시나리오별 말 속도만(감정 지시 불가) → P2 · 속도도 고정 1.0 → 표 0 | **시나리오별 속도(청취로 값 결정)** |
| Q5 | 목소리 풀 | 지금 이름 유지(Puck · Aoede · 레그 Charon · Fenrir · Kore · Leda — 전부 Chirp 목록에 있음) → 변경 0 · 청취로 교체 → 표 한 줄 | **M-T2 청취 뒤** |
| Q6 | 통화 중 TTS 실패 | Live 음성으로 이어감(목소리 결 바뀜) → 판정표 F · 통화 종료(복제 D5와 같음) | **Live로 이어감** |
| Q7 | 스트림 방식 | 조각마다 새 스트림(K3 · 5초 끊김 없음) · 통화 내내 하나 유지(keep-alive 필요) | **조각마다 새 스트림** |
| Q8 | 콜드 14.8초 | 벨 울릴 때 데우기 요청만(같은 인스턴스 보장 없음) · `minInstances: 1`(상시 과금 · 확실) | **데우기만 먼저 · P0 ④ 결과로 재결정** |

## 10. 확인 안 한 것

- Chirp 3 HD 가격 원문(검색 요약 $30/100만 자) · 월 무료 글자 수.
- 5초 무입력 끊김 — 공식 문서에 없음(프로토타입 기록만).
- `GOOGLE_TTS_API_KEY`의 프로젝트 · 운영 프로젝트의 TTS API 사용 설정 · 서비스 계정 호출 가능 여부.
- Functions HTTP 응답 스트리밍(A안 성립) · Functions 지역과 한국 왕복 시간.
- 콜드 14.8초의 구성 · 데우기가 같은 인스턴스에 닿는지.
- Chirp 출력 음량 · 숫자 · 가상 기관명 읽기 품질.
