# 일반 통화 사기범 음성 → Gemini TTS 전환 설계 (T-TTS1 · 2026-12-01)

> 상태: **설계만**(코드 · 배포 · 실 키 호출 0). 결정 질문 §9 승인 전 구현 금지.
> 근거 표기: `파일:줄` = 이 브랜치(main `7717df1c`) 코드 · [문서] = Google 공식 문서(2026-12-01 열람) · **추정** = 확인 안 한 값(확인 방법 함께 적음).

## 0. 금지 · 범위

- ⛔ 복제(clone) 통화 경로(§143 GSV)는 바꾸지 않는다 — 이 설계는 `voiceMode: "generic"` 통화만.
- ⛔ API 키를 브라우저로 보내지 않는다(§1).
- ⛔ 실 키 측정은 매번 사용자 승인(§8 측정 계획의 세션 수 = 승인 단위).
- ⛔ TTS 실패 시 "조용히" 다른 목소리로 바꾸지 않는다 — 폴백 규칙(§5 판정표 F)대로만, 진단 로그 남김.
- 범위 밖: ElevenLabs(보류) · 메신저 텍스트 경로 · 리포트 채점 규칙.

## 1. 전제와 기준선 (먼저 읽을 것)

| 항목 | 값 | 근거 |
|---|---|---|
| 지금 일반 통화 소리 | Gemini Live(`gemini-3.8-live`) 네이티브 오디오를 그대로 재생 | `functions/src/realtime/geminiProvider.ts:350` · `src/lib/realtime/GeminiVoiceSession.tsx` `if (!cloneTts)` 재생 분기 |
| 복제 통화 구조(재사용 대상) | Live는 그대로 오디오를 만들지만 재생 안 함 → 출력 전사를 문장 조각으로 잘라 Modal GSV WS로 → 받은 PCM 재생 | `src/lib/realtime/cloneTts.ts` 전체 · `GeminiVoiceSession.tsx`(push · endTurn · cancel) |
| Live 첫 자막 조각 | 참가자 말 끝 → 0.57~0.67초 · **Live 첫 오디오와 거의 같은 때** | `docs/Architecture.md` §143.17 M2 |
| TTS 첫 소리(실측 · Puck · 12초 간격) | 0.70 · 0.94 · 1.13초(13~49자) · lite 0.73~1.10초 · lite 503 1회 | 메인 보드 `.artifacts/handoff/ORCHESTRATOR/board.md` 120행 |
| 간격 없는 연속 요청 | 7번째에 429 | 같은 보드 121행 |

⚠️ **지연은 나빠진다(회귀).** 비교 대상은 GSV가 아니라 *지금의 Live 직접 재생*이다.
- 지금: 참가자 말 끝 → Live 첫 오디오 ≈ 0.6초(자막과 같은 때 — §143.17).
- TTS 경로(**추정**): 첫 자막 0.6 + 첫 조각 자를 때까지 대기(C2: 쉼표 · 25자 중 먼저 — 0.2~0.8) + 중계 왕복(§2 — 0.1~0.3) + TTS 첫 조각 0.7~1.1 ≈ **1.6~2.8초**. 즉 턴마다 **약 1~2초 늦어진다**.
- 확인 방법: §8 측정 M-T1(실통화에서 `[gemini-latency]` 줄 — 복제 통화의 `cloneSetup`과 같은 계측을 붙여 Live 방식과 나란히).
- 이 회귀를 받아들일지가 결정 질문 Q1이다.

⚠️ 보드의 TTS 실측이 어느 엔드포인트였는지(아래 Interactions API인지 `streamGenerateContent`인지) 이 세션에서 확인 못 했다 — 메인 세션이 측정 스크립트를 보면 된다. 설계는 공식 문서의 스트리밍 방식(§1-1)을 기준으로 한다.

### 1-1. 공식 문서 확인 결과 [문서]

| 질문 | 답 | 출처 |
|---|---|---|
| 모델 | `gemini-3.8-flash-tts` · `gemini-3.8-flash-lite-tts`(옛: 3.1 preview · 2.5 preview) | aistudio.google.com/docs/speech-generation · /docs/models |
| 스트리밍 | Interactions API `/v1beta/interactions` + `stream: true` → `step.delta` 이벤트로 오디오 조각 | speech-generation "Streaming speech generation" |
| 출력 형식 | 스트리밍 = 헤더 없는 16비트 PCM **24kHz** 모노(`audio/l16`) · `sample_rate` 지정 가능 | 같음 |
| 한국어 | 두 모델 모두 지원 표에 Korean ✔ | 같음 "Supported languages" |
| 목소리 | 프리셋 30종(Puck · Charon · Kore …) + 확장 목소리 목록(`GET /v1beta/voices`) | 같음 "Prebuilt voices" |
| 말투 지시 | `speech_metadata.style`(예 "whispered urgently") + 본문 안 꺾쇠 태그(`<short pause>` · `<sigh>` · `<gasp>` 등) · **본문은 그대로 읽을 글만**(무대 지시 금지) | 같음 "Control speech style with metadata and tags" |
| 브라우저용 임시 토큰 | "ephemeral tokens are only compatible with Live API" — **TTS에 못 씀** | aistudio.google.com/docs/live-api/ephemeral-tokens |
| 요청 한도(RPM · RPD) | **문서 표에 TTS 행 없음** — "View your active rate limits in AI Studio" · "Rate limits are applied per project, not per API key" | aistudio.google.com/docs/rate-limits |
| 단가(유료 · 1M 토큰) | 3.8 flash-tts: 입력 $0.50 · **출력 오디오 $9.00(2026-12-31까지) → $18.00(2027-01-01부터)** · lite: 출력 $6.00 → $12.00 · 무료 등급 "Free of charge" | aistudio.google.com/docs/pricing(원문 확인) |
| 오디오 토큰 | "25 tokens per second of audio" · flash-tts = "$0.00225 per 10s audio"(2026년) | 같음 |
| Live 단가(참고) | 무료 등급 Free · 유료 출력 오디오 $0.018/분 · 입력 오디오 $0.005/분 | 같음 |

## 2. API 키 보호 — 중계 위치 (질문 1)

TTS에는 임시 토큰이 없으므로 **키를 가진 서버가 중계**해야 한다. 브라우저 ↔ 중계는 복제 경로와 같은 WS 규약(auth → ready → say/cancel · 바이너리 = id(uint32 LE) + PCM16)을 쓰면 클라 `CloneTtsStream`을 거의 그대로 쓸 수 있다(`cloneTts.ts` 134~305줄).

| 안 | 내용 | 장점 | 단점 · 위험 |
|---|---|---|---|
| A. Cloud Functions 스트리밍 HTTP | 문장마다 `onRequest`(또는 스트리밍 콜러블) → Gemini 스트림을 그대로 흘려보냄 | 키가 이미 Functions 시크릿(`functions/src/shared/config.ts:13 · 24`) · 새 서비스 0 · 자동 확장 | 문장마다 HTTP 1회(통화당 25~30회 함수 호출) · WS가 아니라 클라 스트림 계층을 새로 써야 함 · cancel = 요청 abort · **Functions의 응답 스트리밍 지원 여부 · 버퍼링은 확인 필요**(추정 — 확인: 에뮬레이터에서 청크 도착 시각 측정) · 진입점 +1 → `anonymousGate` · `secretDeclarationGate` 시험 갱신 |
| B. 기존 Modal 서비스에 모드 추가 | `services/` 안 **새 CPU 클래스**(GPU 없음 · `@modal.concurrent(max_inputs` 수십)) · 같은 `/ws` 규약 · 토큰 봉인(`gsvtoken`) · `Budget`/금지어(`textguard`) 재사용 | 클라 스트림 · 토큰 · 금지어 백스톱 그대로 · 연결 1개로 cancel 즉시 | ⛔ `Gsv` 클래스 재사용 금지(T4 · `max_inputs=1` · 콜드 134초 — `services/gsv/app.py` §143.17) · **Gemini 키를 Modal Secret에 하나 더 둔다**(키 위치 2곳) · CPU 컨테이너도 콜드 스타트 있음(추정 수 초 — 확인: /warm 측정) · Modal 비용 소액 |
| C. 새 서비스(Cloud Run WS) | Functions와 같은 프로젝트에 WS 서버 | 키가 GCP 안에 머묾 · WS | 새 배포 경로 · 운영 대상 +1 · 이 저장소에 Cloud Run 배포 절차 없음 |

**권고: B(별도 CPU 클래스)** — 클라 재사용이 가장 크고(규약 · 넘겨받기 HO · 끊기 대기 UI3 전부 그대로) cancel이 즉시 된다. 키 위치가 하나 늘어나는 것이 대가다. 키 위치를 늘리기 싫으면 A(단, 스트리밍 확인 PR을 먼저). → 결정 Q2.

토큰 봉인 내용(서버 `createRealtimeCall`이 만든다 — 클라 값 0): `kind:"tts"` · 만료 25분 · 목소리 이름 · 말투 문구 · 글자 예산 · 금지어. 프롬프트처럼 클라가 바꿀 수 없게(ADR-0004와 같은 원칙).

## 3. 요청 한도 · 비용 (질문 2)

| 항목 | 값 | 근거 |
|---|---|---|
| 통화당 TTS 요청 | 25~30회(사기범 턴 × 조각 수) | 과업 전제 |
| 공식 RPM/RPD | **문서에 없음** — AI Studio 콘솔 "Rate limits"에서 프로젝트별로 봐야 함 | §1-1 |
| 실측 | 무간격 7번째 429 → 무료 등급 분당 한도가 낮은 것으로 **추정**(정확한 값 = 콘솔) | 보드 121행 |
| 키 여러 개 | **한도는 프로젝트 단위** — 같은 프로젝트의 키 2개는 효과 0. `GEMINI_API_KEY2`가 다른 프로젝트인지 확인 필요(이 세션 미확인) | [문서] rate-limits |

통화 1건 비용(**추정** — 유료 등급일 때): 사기범이 말하는 시간 4~8분 가정 → 240~480초 × 25토큰 = 6,000~12,000토큰 × $9/1M ≈ **$0.05~0.11**(2026년) · **$0.11~0.22**(2027년부터 2배). 입력 글 토큰은 무시할 만함. 확인: §8 M-T3에서 통화 1건 실제 사기범 발화 초 합계.
⚠️ Live 오디오는 계속 생성되고 버려진다(복제 경로와 같음) — 유료 전환 시 비용 = Live + TTS. 같은 프로젝트에서 결제를 켜면 Live도 유료 단가가 되는지는 문서 원문으로 확인 못 함(**추정** 위험 — 확인: AI Studio 결제 화면 / 프로젝트 등급 표시).

대응(우선순위):
1. **문장 묶기** — 첫 조각만 짧게(C2) · 둘째부터 문장 단위 60자(C1)는 이미 있음. TTS는 GSV보다 빠르므로 둘째 조각부터 **턴 끝까지 한 번에** 보내는 행(C1′)을 두면 턴당 2회로 줄어 통화당 약 2×턴 수(추정 15~20회).
2. 한도 넘음(429) → §5 판정표 F의 F3(그 턴은 Live 음성).
3. 동시 통화 늘면 유료 등급(Tier 1) — 결정 Q3.
4. 여러 키 = 여러 프로젝트일 때만 의미 — 권고 안 함(운영 · 약관 확인 부담).

## 4. 억양 · 목소리 (질문 3 · 4)

### 4-1. 억양
- `speech_metadata.style`에 시나리오별 고정 문구(서버 표 · 토큰에 봉인). 예(초안 — 청취로 정함): 기관 사칭 "calm, firm, bureaucratic, slightly hurried" · 납치 협박 "low, cold, threatening" · 카드사 상담 "polite but urgent".
- 본문은 Live 자막 그대로(무대 지시 금지 — [문서]). 꺾쇠 태그는 1차 범위 밖(모델이 자막에 태그를 내지 않으므로).
- ⚠️ 잃는 것: Live는 턴마다 감정이 따라 변했지만 TTS는 고정 스타일 + 글에서 추론한 억양만. 턴 단위로 스타일을 바꾸는 것(예: 참가자 거절 뒤 "더 다급하게")은 2차 후보 — 결정 Q4.

### 4-2. 목소리 고르기
- 원천은 지금과 같다: `pickGeminiVoiceName`(`geminiProvider.ts:392`) · 다통화 레그 `pickLegVoiceName`(같은 파일 376줄) · 성별 표 `SCENARIO_SPEAKER_GENDER`(`scenarioVoice.ts`). 서버가 이름을 골라 **TTS 토큰과 Live 설정에 같은 이름**을 넣는다 → 폴백(Live 음성)으로 넘어가도 같은 이름의 목소리.
- 다통화 레그: 레그마다 `createRealtimeCall`을 새로 부르므로 레그 토큰에 그 레그 목소리 자리가 들어간다(추가 구조 0).
- 풀 교체(예: 남 Puck → Charon)는 사용자 청취 결과로 — 결정 Q5. 샘플 `.artifacts/voice-samples-2026-12-01/G0*`.

## 5. 실패 · 끼어들기 · 전사 · 판정표 영향 (질문 5)

### 판정표 F — TTS 실패 시
| 행 | 조건 | 동작 |
|---|---|---|
| F1 | 통화 시작 때 TTS 연결 준비가 상한(일반 통화 8초 — 추정값, 측정으로 정함) 안에 안 됨 | 이 통화는 Live 음성(종전)으로 시작 · 진단 로그 `ttsFallback:"connect"` |
| F2 | 통화 중 연결 끊김(재연결 1회 뒤) | 남은 통화는 Live 음성 · 로그 `"closed"` |
| F3 | 한 조각 429 · 503 · 시간 초과 | 그 턴 남은 부분은 Live 오디오를 재생(이미 받고 있음) · 다음 턴부터 다시 TTS · 연속 3회면 F2처럼 전환 |
| F4 | 복제 통화 | 종전 D5(통화 종료 · 재시도 안내) 그대로 |
⚠️ F2 · F3은 **통화 중 목소리 결이 바뀐다**(같은 이름이라도 Live와 TTS 소리가 다름 — 사용자 청취로 "압도적" 차이 확인됨). 대안은 "실패하면 통화 종료"(복제와 같음) — 결정 Q6.
⚠️ F3을 하려면 Live 오디오를 턴 동안 버퍼에 들고 있어야 하고, TTS가 일부 말한 뒤 Live로 이어 붙이면 문장이 겹치거나 빠진다 → 1차는 **F3 없이 F1 · F2만** 권고(조각 실패 = 그 조각 건너뜀 + 로그), F3은 측정 뒤.

### 끼어들기 · 끊기
- 끼어들기: `stopAllPlayback` → `cloneTts.cancel()`(`GeminiVoiceSession.tsx` 644줄 부근) 그대로 — 서버가 `cancel`을 받으면 Gemini 스트림을 끊는다(B안) / 요청 abort(A안).
- 사기범 끊기 대기: UI3 `if (cloneTts?.busy()) return`(같은 파일 722줄)이 TTS에도 그대로 적용 — 합성 남은 조각을 다 말한 뒤 끊는다.
- 반이중 · 마이크 게이트: `onIdle → scheduleGateClose`(1505줄) 그대로.

### 자막 · 리포트 전사
- 화면 자막 · 저장 전사 = Live 출력 전사(종전과 같음) — 바뀌지 않는다.
- ⚠️ 들리는 말 = 자막 글. 그래서 (a) 음성 인식식 숫자 표기(계좌 · 금액 · 전화번호)가 TTS에서 다르게 읽힐 수 있다 — 예 "010-1234" 읽기 방식(추정 — 확인: M-T2 청취 대본에 숫자 문장 넣기). (b) `guardScammer`가 바꾼 글("OO은행" 등)이 **소리로도** 들린다(지금 Live는 원래 말을 소리 내고 자막만 가림). (c) 사고 문장 차단(§116)은 지금보다 확실해진다(글이 안 가면 소리도 없음).

### 바뀌는 · 깨지는 곳 목록 (구현 PR 체크리스트)
| 곳 | 지금 | 바꿀 것 |
|---|---|---|
| `cloneTts.ts:10` `CLONE_TTS_SAMPLE_RATE = 32000` · `GeminiVoiceSession.tsx:1315` 버퍼 생성 | 32kHz 고정 | `ready` 메시지의 `sr`(app.py는 이미 보냄)을 쓰거나 24kHz 상수 분기 |
| `gsvProvider.ts` `CLONE_TTS_CHAR_BUDGET = 3000` | 통화당 3000자 | 20분 일반 통화엔 모자람(추정 — 사기범 발화 분당 200~300자 × 10분 ≈ 3000) → TTS 예산 별도(예 8000) |
| `cloneTts.ts` `connectTimeoutMs(Boolean(credentials.cloneTts))` · CW 판정표 | 복제면 150초 대기 | TTS는 일반 상한(F1) — 필드 이름을 `cloneTts`와 분리(`speechTts` 등)해 CW가 안 걸리게 |
| `useRealtimeCall.ts:402` `handleCloneTtsFailed` | 통화 종료(D5) | TTS는 판정표 F — 별도 처리기 |
| 음량 정규화 `normalizeChunk`(§114) | Live 기준 목표 RMS | TTS 원본 크기 측정 뒤 목표 확인(M-T2) |
| §140 10분 무음 재연결 | Live만 다시 연결 | TTS 연결은 유지되는지 · 25분 토큰과 맞는지 확인 |
| `functions/src/realtime/provider.ts:142` 분기 · `index.ts:251` `cloneTts` 부착 | 복제만 | generic + TTS 설정 있음 → TTS 자격 부착 |
| 시험 게이트 | — | `anonymousGate`(진입점 수 — A안이면 +1) · `secretDeclarationGate`(키 읽는 진입점) · 판정표 C · CW · HO · UI 시험 · `cloneTts.test.ts` |
| 진단 | `cloneSetup` 줄 | 같은 계측을 TTS에 — `ttsFirstAudio` |

## 6. 작업 단위(PR) — 차례대로

| PR | 내용 | 의존 | 끝 기준 |
|---|---|---|---|
| P0 측정(코드 0) | §8 M-T1(스크립트) · 콘솔 한도 확인 · `GEMINI_API_KEY2` 프로젝트 확인 | 승인 | 숫자 표 |
| P1 중계 서비스 | B안: `services/` CPU 클래스 · `kind:"tts"` 토큰 · Gemini 스트림 → id+PCM · cancel · Budget/금지어 · 단위 시험(GPU · 네트워크 0) | Q2 | Python 시험 통과 · 실 키 1세션(승인) |
| P2 서버 자격 | `createRealtimeCall`이 generic + 설정 있으면 TTS 토큰(목소리 · 스타일 봉인) · 스타일 표 · 시험 | P1 | functions 시험 통과 |
| P3 클라 | 스트림 일반화(sr · 필드 분리 · 예산) · 판정표 F(F1 · F2) · 계측 · 시험 | P2 | 루트 시험 통과 |
| P4 실통화 확인 | 배포(Hosting → Functions → Modal) · M-T1 · M-T2 | 사용자 승인 | 지연 · 청취 결과 |
| P5(선택) | C1′ 묶기 · F3 · 턴별 스타일 | 측정 결과 | — |

## 7. 남은 위험

- 지연 회귀 1~2초(§1) — 사기범이 "생각하는" 틈이 길어져 통화 현실감이 떨어질 수 있다.
- 무료 등급 한도(값 모름) · 동시 통화 2~3건에서 429 가능성(추정).
- 2027-01-01 단가 2배.
- TTS 모델 이름 변경 · 폐기(3.1 preview가 이미 "옛" 표기) — 모델 이름은 서버 상수 1곳.

## 8. 측정 계획 (⛔ 실 키 = 매번 승인)

| ID | 무엇 | 방법 | 세션 |
|---|---|---|---|
| M-T1 | 참가자 말 끝 → 첫 소리: Live 직접 vs 자막→TTS | `live-mic-probe.mjs`(Heami 클립)에 TTS 호출을 붙인 시험판 · 같은 클립 5발화 | Live 2 + TTS 2 |
| M-T2 | 사용자 청취 | 같은 대본(숫자 · 금액 · 계좌 문장 포함)을 Live 자막 → TTS로 합성한 파일 vs Live 원음 · 스타일 문구 2~3종 | TTS 약 15요청(간격 12초) |
| M-T3 | 분당 한도 | AI Studio 콘솔 값 읽기(호출 0) · 필요하면 간격 2초 연속 10요청 1회 | 0~1 |
| M-T4 | 배포 뒤 실통화 | `[gemini-latency]` `ttsFirstAudio` 줄 · 사용자 실기 | 사용자 |

## 9. 사용자 결정 질문 (if/then)

| # | 질문 | 선택지 → 그러면 | 권고 |
|---|---|---|---|
| Q1 | 턴마다 약 1~2초 늦어지는 것(§1)을 받아들이나? | 예 → P1부터 진행 · 아니오 → 보류(또는 M-T1 실측 뒤 다시 결정) | **M-T1 실측 뒤 결정** |
| Q2 | 중계 위치 | B(Modal CPU 클래스 · 키 Modal에 추가) → P1을 B로 · A(Functions · 키 이동 0) → 스트리밍 확인 PR 먼저 · C → Cloud Run 절차 추가 | **B** |
| Q3 | 결제 등급 | 무료 유지 → 동시 통화 적을 때만 · Tier 1 결제 → 한도 상향(Live도 유료 단가 될 수 있음 — 확인 필요) | **무료로 시작 · 429 로그 보고 결정** |
| Q4 | 억양 | 시나리오별 고정 스타일만 → P2 범위 · 턴별 감정 바꾸기도 → P5 | **고정만(1차)** |
| Q5 | 목소리 풀 | 지금 이름 유지(Puck · Aoede · 레그 Charon 등) → 변경 0 · 청취로 교체 → 표 한 줄 | **M-T2 청취 뒤** |
| Q6 | 통화 중 TTS 실패 | Live 음성으로 이어감(목소리 결 바뀜 · F2) → 판정표 F · 통화 종료(복제 D5와 같음) → 재시도 안내 | **Live로 이어감** |
| Q7 | 모델 | flash-tts($9) → 기본 · flash-lite-tts($6 · 503 1회 관찰) → 비용 우선 | **flash-tts** |

## 10. 확인 안 한 것

- 보드 TTS 실측의 엔드포인트(Interactions vs streamGenerateContent).
- AI Studio 콘솔의 실제 TTS RPM · RPD.
- `GEMINI_API_KEY2`의 프로젝트(한도 분리 여부).
- 결제 켜면 Live 무료 사용이 바뀌는지.
- Functions 응답 스트리밍(A안 성립 여부).
- Modal CPU 컨테이너 콜드 스타트 시간.
- TTS 출력 음량 · 숫자 읽기 품질.
