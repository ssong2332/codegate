# API — 안 당해본 사기는 못 막는다 (AI 금융사기 백신)

Owner: architect (see AGENTS.md). Others read-only.
Based on PRD Version: v1.1 · Based on UX Version: 1.6

> **v1.1 증분(2026-07-23, T26·T35):** 메신저→보이스 에스컬레이션(sendMessage 확장·transitionChannel)과 2인 소셜 챌린지 콜러블을 §"메신저 확장·2인 소셜"에 추가. 설계 근거 Architecture.md §13·§14, Database.md, DECISIONS #14~#24, ADR-0005. 기존 P0 루프 함수는 무변경.

> 이 프로젝트는 REST 엔드포인트가 아니라 **Firebase Cloud Functions(2nd gen)** 를 노출한다. 대부분 **Callable**(클라 SDK `httpsCallable`)이고, 폐기는 **Firestore 트리거**다. 외부 API 키(ElevenLabs/LLM)는 Functions 런타임에만 존재하며 클라이언트에 절대 노출하지 않는다(Architecture.md §8). 함수 시그니처는 `src/lib/api/*`·`functions/src/shared`에서 단일 정의(계약, ADR-0001).

## Conventions
- 호출 방식: Firebase **Callable Functions**(`httpsCallable(functions, name)`). 트리거 함수는 클라가 직접 호출하지 않음.
- Auth: 모든 callable은 `context.auth` 필수. 없으면 `unauthenticated`로 거부(AC-027 게이팅). 모든 데이터는 `context.auth.uid` 귀속. ⭐ **익명 호출자(T176 · `docs/Architecture.md` §68 · AC-085 — 2026-10-02 반영, 위 원문 보존)**: `context.auth`가 있어도 **익명 인증**(`context.auth.token.firebase.sign_in_provider === "anonymous"`)이면 콜러블마다 정해진 범위에서만 통과한다 — **D 거부 6 · S/R 챌린지 범위 14 · E 입구 2 · N 무인증 2 · X 클라 호출 불가 2**(= export 26). 콜러블별 결과는 각 절 Auth 행의 *"⭐ 익명(T176 …)"* 과 **부록 D**. ⚠️ N 2개(`getChallengeLanding`·`reportChallenge`)는 이 줄의 *"모든 callable은 `context.auth` 필수"* 의 예외다(각 절 Auth 행 *"불필요"*).
- 인가: 함수는 대상 리소스의 소유 uid == `context.auth.uid`를 검증. 불일치 시 `permission-denied`. ⭐ **T176**: 익명 호출자에게는 이 소유 검증 **바로 뒤**에 *"대상 세션·리포트의 `challengeId`가 비어 있지 않은 문자열인가"* 검사가 하나 더 붙는다(클래스 S/R — 이미 읽은 문서만 보므로 추가 read 0회). 남의 리소스는 종전대로 소유 검증이 먼저 거부한다(응답 의미 무변경). 상태 검사보다 뒤에 오는 예외 2곳(M-1)은 **부록 D.3**. ⭐ (2026-10-02 덧붙임) 이와 별개로 게이트 **앞**에서 조기 반환하는 예외가 1곳 있다 — **예외 2**(`submitRealtimeTranscript`의 빈 `turns` → `{ written: 0 }` · `docs/DECISIONS.md` **#111**) — **부록 D.2 #9**.
- 에러 포맷: Firebase `HttpsError` 표준 — `{ code, message, details? }`. `code`는 아래 표의 값 사용.
- 표준 에러 코드: `unauthenticated`(미로그인), `permission-denied`(타인 리소스 · ⭐ **익명 범위 밖** — T176: 익명 호출자가 클래스 D를 부르거나 S/R의 대상이 챌린지 세션·리포트가 아닐 때. 문구 *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 부록 D.1), `invalid-argument`(입력 오류 · ⭐ §66 길이·enum 상한 포함 — 부록 E), `failed-precondition`(선행 상태 미충족, 예: 동의 없음/클론 없음), `deadline-exceeded`(외부 API 타임아웃), `resource-exhausted`(rate/credit 초과 · ⭐ §66.3 `createSession` 호출 빈도 포함 — 부록 E), `internal`(외부 API·기타 실패). ⛔ **익명 범위 밖 거부에 `unauthenticated`를 쓰지 않는다**(G417) — 클라 단일 래퍼는 그 코드 하나만 보고 인증 무효화 배너를 띄우고(`src/lib/api/callable.ts:38-40`) 이후 콜러블을 전부 잠근다(`:29-31`). 익명은 재인증할 수 없어 막다른 상태가 된다.
- PII: 대화·리포트 관련 함수는 Firestore 쓰기 **전** `guardrails/maskPII()` 통과(ADR-0004).
- 시크릿(런타임 config, `.env`→Functions): `ELEVENLABS_API_KEY`, `LLM_API_KEY`, `LLM_PROVIDER`(claude|gemini), `FALLBACK_VOICE_ID`. `.env.example`에 placeholder만.

---

## Callable Functions

### `createVoiceClone` — (Track A · T4 · UX-003)
| Item | Value |
|---|---|
| Purpose | 업로드된 30초 녹음으로 ElevenLabs Instant Voice Clone 생성 → `voiceId` 반환. AC-018. |
| Auth | required. `sid` 소유 uid == caller. ⭐ **익명(T176 · §68.3 #1 · 클래스 D — 거부)**: 익명 호출자는 요청 내용과 무관하게 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 인자 검증·Firestore read·ElevenLabs 호출 **전**에 거부한다(`functions/src/voice/index.ts:40` — `if (!request.auth)` 바로 다음, G419). 비익명 무변경. |
| Request | `{ sessionId: string }` — 녹음은 이미 `users/{uid}/sessions/{sid}/voice_input.*`에 업로드됨(클라 Storage SDK). |
| Response | `{ voiceId: string, cloneStatus: "ready" }` (성공). 진행 상태는 `sessions/{sid}.cloneStatus` 구독으로도 반영. |
| 처리 | ① Storage에서 녹음 read → ② ElevenLabs IVC 호출(soft 15s/hard 45s, DECISIONS #9) → ③ `sessions/{sid}` 에 `voiceId`·`cloneStatus` write. |
| Errors | `failed-precondition`(녹음 없음/동의 없음), `deadline-exceeded`(hard 45s 초과 → 클라가 폴백 경로 안내), `resource-exhausted`(크레딧/rate), `internal`(ElevenLabs 실패). |

### ~~`synthesizeDeepvoice`~~ — **제거됨 (2026-07-22)**

UX-014 화면 통합 이후 호출부가 사라져 삭제했다. 오프닝 음성은 `createSession`이 반환하는
`openingAudioUrl`로, 통화 중 음성은 실시간 speech-to-speech(`createRealtimeCall`)로 처리한다.
삭제 시점까지 본문이 placeholder를 반환하는 상태였다(제거 이력은 `functions/src/voice/index.ts`
상단 주석 참고). `VoiceProvider.synthesize` 자체는 남아 있고 위 두 경로에서 계속 쓰인다.

### `createRealtimeCall` — (UX-014 live phase · 2026-07-22)
| Item | Value |
|---|---|
| Purpose | 실시간 speech-to-speech 통화 자격증명 발급. 브라우저가 음성 AI와 직접 대화하되 API 키는 서버에만 남는다. |
| Auth | required. `sid` 소유 + `status:"active"` 검증. ⭐ **익명(T176 · §68.3 #8 · 클래스 S — 챌린지 세션 범위)**: 소유 검증(`functions/src/realtime/index.ts:96-98`) **바로 뒤**(`:99`)에서 익명이면 대상 세션의 `challengeId`가 비어 있지 않은 문자열이어야 통과한다 — 아니면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. active 검사(`:100`)·챌린지 재검증(`:118-128`)·자격증명 발급 **앞**. 남의 세션은 종전대로 *"본인 세션이 아닙니다."* |
| Request | `{ sessionId: string }` |
| Response | `{ provider: "elevenlabs"\|"gemini"\|"none", signedUrl, geminiToken, geminiModel, voiceId, language: "ko", isMock, difficultyApplied?: boolean, inCallSmsTriggers?: Array<{ smsId: string, afterScammerTurns: number }> }` |
| **T57 증분**(§15.1.2·§15.3.3) | ① **`inCallSmsTriggers`** — 이 시나리오의 통화 중 문자 **트리거만**(`smsId` + 몇 번째 사기범 턴 이후) 내려준다. **본문·인증번호·발신번호는 포함하지 않는다**(도착 시점에 `deliverInCallSms`가 서버에서 렌더 — 사전 유출 방지). 카탈로그가 없는 시나리오는 필드 부재. ② **`difficultyApplied`** — 이 통화 경로에 난이도 모디파이어가 실제로 주입됐는지. Gemini Live는 `liveConnectConstraints.systemInstruction`에 조립해 넣으므로 `true`. **ElevenLabs 경로는 프롬프트가 에이전트 쪽에 저장돼 주입 지점이 없어 기본 `false`**(`agentMap.ts:3-11` — 클라 오버라이드로 프롬프트를 넘기는 것은 ADR-0004 위반이라 금지). 클라는 `false`면 난이도 배지를 표시하지 않는다(근거 없는 표기·조용한 미적용 금지). 난이도별 에이전트가 `ELEVENLABS_AGENT_IDS`에 매핑돼 있으면 `true`로 반환(§15.3.3 확장 경로). |
| 처리 | 서버가 시나리오에 맞는 프로바이더를 고른다(functions/src/realtime/provider.ts). **① ElevenLabs**(키+에이전트 매핑 있을 때): 본인 목소리 클론 가능(유료), `GET /v1/convai/conversation/get-signed-url`로 서명 URL 발급, 프롬프트는 에이전트 쪽 보관. **② Gemini Live**(키 있고 generic 시나리오일 때): 무료 티어 가능하지만 고정 프리셋 음성만, `authTokens.create`로 단기 토큰 발급하며 모델·시스템 프롬프트·도구를 `liveConnectConstraints`로 서버에서 고정(ADR-0004 — 프롬프트가 클라로 안 감, 클라가 setup 프레임을 바꿔치기 못함). 어느 쪽이든 클라가 받는 건 접속 자격증명뿐이다. |
| **challenge 분기**(T37·§14.7/ADR-0006·A1) | `session.challengeId`가 있으면(2인 사용자2 체험 세션): `session.voiceId`(부재) 대신 `challenges/{challengeId}` admin read로 voiceId 해석 + **그 챌린지 `status∈{consented,in_progress}`+미만료 재검증**(§14.2 발급 게이트) 후 자격증명 발급. 소유권 검증(`session.uid===request.auth.uid`, 익명 uid)은 유지. challengeId 부재 세션은 기존 경로 무변경. **T38 QA 수정, ADR-0006 Addendum A2**: 응답의 `voiceId`는 challenge 세션이면 `provider==="elevenlabs"`일 때만 채워진다(ElevenLabs 프로토콜상 클라 개시 TTS override에 실제로 필요 — `RealtimeVoiceSession`이 그 경우에만 마운트) — mock/none(`isMock:true`) 폴백은 어차피 클라가 쓰지 않으므로 `voiceId:""`로 비워 불필요한 노출을 막는다. challenge 아닌 일반 세션은 무변경(본인 소유 voiceId 그대로 반환). |
| **2026-12-10 증분**(Architecture §81.8) | **`fictionalBankName?: string`** — 이 세션의 은행 이름(문자 · 프롬프트와 같은 `resolveFictionalBankName` 값 · 비밀 아님). 화면의 통화 자막 · 전사 거르기(`guardLiveScammerLine` 셋째 인자)가 세션 은행을 "OO은행"으로 지우지 않게 하는 입력. 옵셔널 · Request 무변경. |
| **T79 증분**(§16.1.5) | **`verifyOffer?: { availableAfterScammerTurns: number }`** — 확인 시도 무력화(UF-011)의 **가용 게이트만** 내려준다. **창구명·번호·모델 지시는 포함하지 않는다**(오퍼 시점에 `deliverVerifyOffer`가 서버 카탈로그에서 렌더 — `inCallSmsTriggers`와 동일 원칙). **부착 조건 3개를 전부 만족할 때만 필드가 존재한다**: ① `VERIFY_INTERCEPT[scenarioId]` 보유 ② `session.difficultyLevel === "advanced"` ③ `difficultyApplied === true`. → **ElevenLabs 경로에는 구조적으로 붙지 않는다**(주입 지점 부재 + 난이도 미적용, §16.6 G23) → 클라에 컨트롤이 **존재하지 않는다**. 부착 지점은 `inCallSmsTriggers`의 `withSmsTriggers` 래퍼와 **같은 자리**(`functions/src/realtime/index.ts:95-97`)이며, `provider:"none"` 폴백 분기에도 **붙인다**(그 경로는 `difficultyApplied:true`이고 확인 무력화가 성립한다 — `index.ts:125-136`). |
| **T191 S5b 증분**(문자 도달 조건 · PRD AC-099 · `docs/Architecture.md` T191 절 "문자 도달 조건") | ⭐ **`inCallSmsTriggers` 제거 → `inCallSmsBackstop?: true`.** 위 Response · T57 증분 ①의 `inCallSmsTriggers`(smsId + 고정 턴)는 **더 이상 내려가지 않는다**(원문 보존 — 역사 기록). 발송 판정은 전부 서버이고, 클라에는 "이 세션은 사용자 발화마다 문자 백스톱을 물어도 된다"는 표시 하나만 간다(목적 · 시점 · smsId 0 — 설계 금지 X1). 부착 술어 = `sessionDeclaresInCallSms(scenarioId, flowVariantId)`(변형 문자 선언 ≥1 · 변형 부재면 종전 `hasInCallSms`). 상세 **부록 G**. |
| Errors | 프로바이더 미설정·발급 실패는 **에러가 아니라** `provider:"none"`+`isMock:true`로 응답해 클라가 텍스트 폴백으로 강등한다(P-4 핵심 루프 비차단). `unauthenticated`/`permission-denied`/`failed-precondition`(세션 없음·비활성·challenge 만료/미동의)만 throw. |

### `createSession` — (Track B · T8 · UX-006 진입)
| Item | Value |
|---|---|
| Purpose | 세션 문서 생성 + 사기범 오프닝 라인 반환. 턴/시간 한도 초기화. AC-003, AC-007. |
| Auth | required. ⭐ **익명(T176 · §68.3 #2 · 클래스 D — 거부)**: 익명 호출자는 요청 내용과 무관하게 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 인자 검증·동의 read·§66 창 쿼리·오프닝 LLM **전**에 거부한다(`functions/src/session/index.ts:80`, G419). ⭐ **챌린지 세션을 가진 익명도 같다**(라이브: 오케스트레이터 실측 2026-10-01 — 403 · 같은 문구, 인용값). ⚠️ 익명도 자기 `users/{uid}/consents`를 쓸 수 있지만(`firestore.rules:15-17`) 이 거부가 동의 read보다 앞이라 쓸모없다(§68.7). 비익명 무변경. |
| Request | `{ scenarioId: string, voiceId: string }` |
| Response | `{ sessionId: string, openingMessage: { role: "scammer", text: string }, maxUserTurns: 10, maxSessionMs: 360000 }` |
| 처리 | `sessions/{sid}` 생성(status=active, turnCount=0, 한도값 DECISIONS #10) → roleplay 모듈 `generateOpeningLine(scenarioId)`(서버 조립 프롬프트, ADR-0004) 호출 → 오프닝 메시지를 `messages`에 마스킹 저장. |
| Errors | `failed-precondition`(동의/클론 미완), `invalid-argument`(없는 scenarioId), `internal`(LLM 실패). ⭐ **§66.3(부록 E E-2 — 2026-10-02 반영)**: `resource-exhausted` *"짧은 시간에 너무 많이 시작했습니다. 잠시 후 다시 시도해 주세요."* — 같은 uid의 세션 문서 중 최근 **10분** 안의 것이 **6개 이상**이면 거절한다(`functions/src/session/index.ts:144-165`). 동의 게이트 뒤·오프닝 LLM 앞. ⛔ 쿼터 보호가 아니라 폭주 백스톱이다(G180). |
| **T57 증분**(§15.3.2) | Request에 **`difficultyLevel?: "beginner"\|"intermediate"\|"advanced"`**(옵셔널) 추가. 서버가 enum 검증 후 `sessions.difficultyLevel`에 기록하며, **부재·enum 밖이면 조용히 임의값으로 진행하지 않고 `intermediate`로 확정**한다. 이 값은 `generateOpeningLine`에도 전달되어야 한다(오프닝 대사부터 난이도가 반영되도록 — §15.6 G5). 응답 계약 무변경. |
| **T-EL2 증분**(2026-12-01 · 설계 `docs/research/elevenlabs-premium-voice-design-2026-12-01.md`) | Request에 **`voiceEngine?: "chirp"\|"elevenlabs"`**(옵셔널 · 목록 밖 = `invalid-argument`). 판정표 EL(`functions/src/session/voiceEngine.ts`): 부재 · chirp = 지금 그대로 · `elevenlabs`인데 `users/{uid}.voicePremium !== true` = `failed-precondition` details.reason **`voice_engine_not_allowed`** · 메신저 · 복제 시나리오 · voice_id 미설정 = chirp · 오늘 사용(`users/{uid}/usage/{yyyymmdd}.elChars`) ≥ 3,000(Q10 무료 요금제) = `failed-precondition` reason **`voice_engine_quota`** · 그 밖 = 세션 `ttsEngine:"elevenlabs"`. 거절은 슬롯 예약 · 오프닝 LLM · 쓰기 **전**. `createRealtimeCall` 응답 모양은 무변경(`provider:"gemini"` · `speechTts` 토큰 암호문 안에만 엔진 필드). |

### `sendMessage` — (Track A · T7 · UX-006)
| Item | Value |
|---|---|
| Purpose | 사용자 턴 처리 → 사기범 응답 생성. 인젝션 방어·PII 마스킹·한도 체크. AC-003~005, AC-013, AC-024, AC-007. |
| Auth | required. `sid` 소유 검증. ⭐ **익명(T176 · §68.3 #7 · 클래스 S — 챌린지 세션 범위)**: 소유 검증(`functions/src/roleplay/index.ts:78-80`) **바로 뒤**(`:81`)에서 익명이면 대상 세션의 `challengeId`가 있어야 한다 — 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. active 검사(`:82`)·메시지 write·LLM **앞**. ⭐ 남의 세션을 대상으로 한 익명 호출은 소유 검증이 먼저 걸려 **종전 응답**을 받는다(라이브: 오케스트레이터 실측 2026-10-01 — 403 *"본인 세션이 아닙니다."*, 인용값). |
| Request | `{ sessionId: string, userText: string }` — **시스템 프롬프트/페르소나는 클라가 보내지 않음**(서버 조립, ADR-0004). ⭐ **§66.2(부록 E E-1 — 2026-10-02 반영)**: `userText` **≤ 1000자**(`userText.length` — 초과는 절단 없이 거절). |
| Response | `{ reply: { role: "scammer", text: string }, turnCount: number, ended: boolean, endReason?: "limit_reached" }` |
| 처리 | ① `maskPII(userText)` → `messages` write ② 서버에서 `scenarioPrompts/{id}`(클라 read 거부) + 히스토리로 프롬프트 조립 → LLM(어댑터, DECISIONS #11) ③ 응답 마스킹 저장 ④ turnCount++·경과시간 체크 → 한도 도달 시 `ended:true`+자동 종료 트리거. |
| Errors | `failed-precondition`(세션 미활성/종료됨), `deadline-exceeded`(LLM 지연, AC-004 목표 p95≤10s), `resource-exhausted`, `internal`. ⭐ **§66.2(부록 E E-1 — 2026-10-02 반영)**: `invalid-argument` *"메시지는 1000자까지 보낼 수 있습니다."* — Firestore read·LLM **앞**에서 거절한다(`functions/src/roleplay/index.ts:64-69`). 같은 코드가 `sessionId`·`userText` 누락·공백에도 난다(`:59-61`). |
| **T57 증분**(§15.1.2 폴백 경로) | 이 턴이 문자 카탈로그의 `afterScammerTurns`에 도달했으면 서버가 ① `sessions/{sid}/inCallSms/{smsId}` 문서를 write하고 ② 그 턴의 시스템 프롬프트에 `turnInstruction`(문자를 보냈다고 알리라는 1줄)을 **`guardrailPreamble` 앞에** 주입한다(§15.5). 응답에 `sms?: { smsId }`를 실어 클라가 즉시 배너를 띄울 수 있게 하되, **렌더링의 단일 소스는 `inCallSms` 구독**이다(실시간 경로와 동일 — 두 경로가 같은 컬렉션을 본다). 난이도 블록도 `session.difficultyLevel`로 이 조립에 포함된다(§15.3.3). |

### `endSession` — (Track B · T8 · UX-007)
| Item | Value |
|---|---|
| Purpose | 세션을 정확히 마감(status=ended, endReason). 폐기 트리거·리포트 생성 개시. AC-006, AC-007, AC-021. |
| Auth | required. `sid` 소유 검증. ⭐ **익명(T176 · §68.3 #3 · 클래스 S)**: 소유 검증(`functions/src/session/index.ts:311-313`) **바로 뒤**(`:314`)에서 익명이면 세션 `challengeId`가 있어야 한다 — 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. 멱등 분기·종료 write·리포트 개시 **앞**. |
| Request | `{ sessionId: string, endReason: "user_ended" \| "completed" \| "deceived" \| "limit_reached" }` |
| Response | `{ status: "ended", reportPending: true }` |
| 처리 | `sessions/{sid}.status=ended`·`endReason`·`endedAt` write. 이 write가 ① `onSessionEnded`(폐기 트리거) ② `generateReport` 개시를 유발. 클라는 `reports/{sid}`·`deletionLogs` 구독으로 완료 반영. |
| Errors | `permission-denied`, `failed-precondition`(이미 ended면 멱등 처리). |
| **T192 C1 증분**(2026-10-19 · `docs/Architecture.md` §79.5 `endSession` 행 · AC-103 (e) · G508 — 위 원문 무수정) | ① **사유 허용목록**: Request `endReason`은 **`"user_ended"` \| `"limit_reached"` \| `"scammer_ended"`만** 받는다(정확 일치 — `functions/src/session/endReason.ts:13-22`). 그 밖(위 Request 행의 `completed` · `deceived` 포함 — 사용처 0)은 **`invalid-argument`** *"endReason은 user_ended · limit_reached · scammer_ended 중 하나여야 합니다."*(`functions/src/session/index.ts:340-346`) — 누락은 종전대로 `invalid-argument` *"sessionId와 endReason이 필요합니다."*(`:336-338`). 둘 다 세션 read **앞**(I/O 0회). ② **`scammer_ended` 강등**: 세션에 서버 승인 표식 `scammerHangup`(→ `requestScammerHangup` · 부록 F)이 없으면 **`user_ended`로 기록**한다 — ⛔ 거절하지 않는다(AC-006 *"종료는 항상 성공"*) · 로그 *"endSession 사유 강등 — 끊기 승인 표식 없음"*(`endReason.ts:25-31` · `session/index.ts:371-377`). 응답은 무변경(`{ status: "ended", reportPending: true }` — 기록된 사유를 돌려주지 않는다). ③ **멱등 무변경**: 이미 `ended`면 재작성 0으로 같은 응답(`:365-367`) — 강등 판정은 그 **뒤**라 먼저 기록된 사유가 그대로 남는다. 클라 타입 `EndSessionReason`(`src/lib/api/types.ts:304-310`)에 `scammer_ended`가 추가됐고 `completed` · `deceived`는 타입에 남는다(서버가 거절). 기존 호출부 영향 0(클라는 `user_ended`만 보낸다 — §79.5). ⚠️ 줄번호 정정 고지: 위 Auth 행의 소유 검증 `:311-313` · 게이트 `:314`는 현행 `:355-357` · `:358`이다(내용 무변경). |

### `generateReport` — (Track A · T9 · UX-008)
| Item | Value |
|---|---|
| Purpose | 마스킹 대화 로그로 취약점 리포트 생성. 속은 시점 타임라인·수법·대처법. AC-008, AC-009, AC-026. |
| Auth | required(또는 `endSession` 후 서버 내부 호출). `sid` 소유 검증. ⭐ **익명(T176 · §68.3 #10 · 클래스 S)**: 콜러블 경로 — 소유 검증(`functions/src/report/index.ts:41-43`) **바로 뒤**(`:44`)에서 익명이면 세션 `challengeId`가 있어야 한다 — 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. 서버 내부 호출(`triggerReportGeneration` — `endSession` `functions/src/session/index.ts:337` · `sendMessage` 한도 종료 `functions/src/roleplay/index.ts:411`)에는 게이트가 없다 — 두 호출자가 이미 같은 게이트(`session/index.ts:314` · `roleplay/index.ts:81`)를 지난 뒤다. |
| Request | `{ sessionId: string }` |
| Response | `{ reportId: string }` — 내용은 `reports/{id}` 구독으로 표시. |
| 처리 | **마스킹된 `messages`만 입력**(원문·실제 운영정보 배제, AC-005/013). `deceivedMoments[]`·`tacticsUsed[]`·`preventionAdvice[]`·`wasDeceived` 산출 → `reports/{id}` write. `reportId = sessionId`이며 이미 존재하면 재계산 없이 반환한다(**AC-007 "세션당 정확히 1리포트" 멱등 키** — `generateReportCore.ts:28-35`). ※ **정정(2026-07-25 실측):** 이 산출은 LLM이 아니라 **규칙 기반 순수 함수**다(`functions/src/report/analyzeConversation.ts` — `getLlmClient()`를 호출하지 않음. 기존 "LLM으로 산출" 서술은 코드와 불일치했다). |
| Errors | `failed-precondition`(세션 미종료), `internal`. |
| **§15.1.5 증분**(통화 중 문자 타임라인 통합 · AC-059) | ④ `sessions/{sid}/inCallSms`를 **1회 추가 read**(`orderBy("arrivedAt","asc")`)해 각 문서의 `anchorScammerTurn`을 **실제 `turnIndex`로 해결**하고, 최종 표시 순서로 정렬한 **표시 전용 배열 `smsTimeline`** 을 리포트 문서에 함께 기록한다(Database.md `reports` §15.1.5 증분). **⑤ 판정 로직은 무변경** — 이 배열은 `analyzeConversation`의 **입력이 아니라** 산출 뒤에 얹히는 값이며, `wasDeceived`·`deceivedMoments`·`tacticsUsed`·`preventionAdvice`는 문자 유무와 무관하게 동일하다(회귀 테스트 필수, §15.6 G3/G22). **⑥ 멱등 무변경** — 이미 리포트가 있으면 early-return이라 스냅샷도 **최초 1회만** 기록된다(AC-007). ⑦ 앵커 해결은 순수 함수 `functions/src/report/smsTimeline.ts`(규칙표는 §15.1.5 (4)) — **시각(`arrivedAt`)으로 병합하지 않는다**(실시간 경로의 `messages.createdAt`이 종료 시점 합성값이라 문자가 전부 대화 맨 앞으로 몰린다, §15.6 G15). |
| **T57 증분**(§15.4.1·§15.4.2) | ① 각 `deceivedMoments` 항목에 **`tacticCategory`**(고정 10종 enum)를 함께 산출·저장한다 — 자유 문자열 `tactic`을 정규화하는 순수 함수 `functions/src/report/tacticCategory.ts`. ② 세션에서 **`scenarioId`·`channel`·`difficultyLevel`·`challengeId`를 역정규화**해 리포트에 함께 기록한다(아카이브 N+1 방지). 세션 문서는 이 함수가 이미 읽고 있어 추가 read가 없다. ③ **판정 로직 자체는 무변경** — 난이도는 `analyzeConversation`의 입력이 아니다(§15.3.5, 아카이브 누적 비교의 잣대를 통일하기 위해). |

---

## Trigger Functions (클라 직접 호출 아님)

### `onSessionEnded` — Firestore trigger (Track C · T10 · AC-021)
| Item | Value |
|---|---|
| Trigger | `sessions/{sid}` document update where `status` → `ended`. |
| Purpose | 생성물 즉시 폐기 + 삭제 로그. ADR-0003. |
| 처리 | ① **Storage prefix 실나열 → 삭제**: `users/{uid}/sessions/{sid}/` 를 `bucket.getFiles({prefix})`로 나열해 삭제 대상을 식별한다(`functions/src/guardrails/purge.ts:15-38` 실측) ② **ElevenLabs DELETE voice**(`session.voiceId`) ③ `session.voiceId` 클리어 ④ `deletionLogs/{id}` write(targets[]·target별 success/partial/failed). |
| **정정 고지(2026-07-25, UpdateRequests #4 해소 — DECISIONS #36)** | 이 행은 원래 "① `artifacts` 서브컬렉션 **매니페스트 순회**"라고 적혀 있었다(ADR-0003 원안). 실제 구현은 Storage prefix 나열이며, **이 이탈이 원안보다 옳다**: (a) `artifacts`는 합성물 메타만 다루도록 설계돼 원본 녹음 `voice_input.webm`을 **매니페스트로는 절대 식별할 수 없어** 원안대로면 녹음이 영구 잔존하는 **실질적 AC-021 위반**이 발생했을 것이고, (b) T5의 합성 경로가 Storage에 파일을 쓰지 않아 매니페스트가 실제로 비어 있었다. **ADR-0003은 accepted 후 불변이므로 재작성하지 않고 본 정정 + DECISIONS #36으로 비준한다**(ADR-0006 Addendum A2와 동일 처리 방식). 폐기 대상·삭제 로그·부분 실패 재시도 등 나머지 설계는 ADR-0003 그대로 유효하다. |
| Errors(내부) | 외부 삭제 실패는 `deletionLogs`에 `partial`/`failed`로 기록 후 재시도 가능. 리포트 생성과 독립. |

---

## Callable/Trigger Functions — 메신저 확장·2인 소셜 (T26·T35)
> 신규 함수. 시그니처는 기존과 동일하게 `src/lib/api/*`·`functions/src/shared`에서 단일 정의(ADR-0001). 시크릿 추가: `FALLBACK_VOICE_MALE_ID`, `FALLBACK_VOICE_FEMALE_ID`(gendered 폴백, AC-046) — `.env.example`에 placeholder.
>
> **사용자2 접근 메커니즘(T37, §14.7/ADR-0006 확정):** 사용자2는 **익명 인증**으로 임시 uid를 얻어 체험 세션을 소유한다 — landing/report는 세션 이전이라 **무인증(토큰만)**, consent부터는 **익명 사인인 후**(uid로 세션 소유). 이로써 `createRealtimeCall`·`submitRealtimeTranscript`·`endSession`·`generateReport`가 소유권 검증째 무개정 재사용된다. 아래 `consentChallenge`·`createRealtimeCall` challenge 분기 참고. ⭐ **T176 갱신(2026-10-02 반영 — 위 원문 보존)**: ADR-0016이 ADR-0006의 *"무개정 재사용"* 을 *"스코프 검사 1줄 추가 후 재사용"* 으로 좁혔다 — 위 네 콜러블을 포함한 세션·리포트 콜러블 **14개**는 소유권 검증 **바로 뒤**에 *"익명이면 대상의 `challengeId`가 있어야 한다"* 검사가 붙었고(비익명 무변경), 익명은 자가 훈련 시작·클론·초급 브리핑·챌린지 생성/목록/삭제 **6개에서 거부**된다. 전체 범위는 **부록 D**.

### `sendMessage` **확장** — 메신저 단계 + 에스컬레이션 신호 (T26 · AC-034/035)
| Item | Value |
|---|---|
| 변경점 | 메신저 채널에서도 동일 함수를 재사용(표면만 다름). 응답에서 **어시스턴트 sentinel `[[SIGNAL:ESCALATE_VOICE]]`를 제거**한 뒤, 감지 시 전이 플래그를 실어 반환. 사용자 입력의 sentinel 형태는 수신 시 선제거(§13.2, AC-024). |
| Response 증분 | `{ ..., escalation?: { toChannel: "voice" } }` — 있으면 클라가 통화 전환 연출(T25)로 진입. |
| 폴백 | 메신저 단계 `MESSENGER_ESCALATION_FALLBACK_TURNS=6`(잠정) 도달 또는 명시 버튼 → 신호 없이도 전이(§13.3). |

### `transitionChannel` — 채널 전이(방향 무관) (T26 · AC-035/036/039)
| Item | Value |
|---|---|
| Purpose | 세션의 `channel`을 바꾸고 `channelHistory` 기록. `to==="voice"`면 통화 진입 준비. **MVP는 messenger→voice만 허용**, 그 외 조합은 `failed-precondition`(unimplemented, AC-039). |
| Auth | required. `sid` 소유 + active 검증. ⭐ **익명(T176 — 대조 고지, 2026-10-02)**: 이 이름의 **콜러블 export는 없다**(`functions/src/index.ts:8-54` — `transitionChannel`은 서버 내부 함수 `functions/src/session/channelTransition.ts`다). 클라가 부르는 전이 콜러블은 **`requestEscalation`**(메신저→보이스, §68.3 #5)·**`requestReverseEscalation`**(보이스→메신저, #6)이며 둘 다 **클래스 S**다 — 소유 검증 **바로 뒤**(`functions/src/session/index.ts:404`·`:457`)에서 익명이면 세션 `challengeId`가 있어야 하고, 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. active 검사(`:405`·`:458`) **앞**. 이 절의 원문(설계 시점 이름)은 고치지 않았다 — 부록 D #5·#6. |
| Request | `{ sessionId: string, from: "messenger"\|"voice", to: "messenger"\|"voice", trigger: "structured_signal"\|"maxturn_fallback"\|"manual_button" }` |
| Response | `{ channel: "voice", ready: true }` — 이후 클라가 `createRealtimeCall`(기존 재사용)로 통화 자격증명 획득. |
| 처리 | ① channel 갱신 ② channelHistory append ③ 단일 세션·연속 turnIndex 유지(AC-035). 통화 음성은 `session.voiceId`(조건부 clone/gendered, §13.6). |
| Errors | `failed-precondition`(미지원 방향·비활성 세션), `permission-denied`. |

### `createChallenge` — 2인 챌린지 생성·링크 발급 (T35 · UX-019 · AC-044/048/049)
| Item | Value |
|---|---|
| Purpose | 챌린지 레코드 생성 + 공유 링크 토큰 발급. |
| Auth | required(사용자1). 클론 보유 전제. ⭐ **익명(T176 · §68.3 #18 · 클래스 D — 거부)**: 익명 호출자는 요청 내용과 무관하게 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 인자 검증·Firestore read·클론 **전**에 거부한다(`functions/src/challenge/index.ts:70`, G419). ⭐ 이 행이 *"익명이 만들고 익명이 동의"* 루프를 닫는다 — 메신저·generic 챌린지는 클론 없이 토큰을 발급하기 때문이다(§68.3 #18). |
| Request | `{ scenarioId: string, voiceId: string, displayName: string, retentionDays?: number(7~90, 기본 30) }` |
| Response | `{ challengeId: string, linkToken: string }` — **평문 토큰은 이 응답에서 1회만 반환**(공유용), 서버는 해시만 저장(§14.4). |
| 처리 | ① `creatorUid` 활성 챌린지 개수 상한(무료 3/유료 10) 검증 → 초과 시 거부 ② `randomBytes(32)`→base64url 토큰, `linkTokenHash=SHA-256` 저장 ③ `linkExpiresAt=생성+3일`(무료), `retentionDeleteAt=생성+보존기간` ④ voiceId 챌린지 스코프 고정(ADR-0005). |
| Errors | `resource-exhausted`(개수 상한, AC-049), `failed-precondition`(클론 없음), `invalid-argument`(표시이름 없음). ⭐ **§66(부록 E E-3 — 2026-10-02 반영)**: `displayName` **50자 초과**도 `invalid-argument` *"displayName은 50자까지 입력할 수 있습니다."* — 절단 없이 거절한다(`functions/src/challenge/index.ts:78-83`). ⚠️ 같은 코드를 빈 값·미지의 scenarioId와 공유한다(`docs/Tasks.md` T178 B). |

### `getChallengeLanding` — 사용자2 진입(무로그인·토큰) (T35 · UX-021 · AC-040/048)
| Item | Value |
|---|---|
| Purpose | 토큰으로 챌린지 랜딩 메타 조회(동의 전). **복제 음성은 반환하지 않음.** |
| Auth | **불필요**(무로그인, 토큰이 자격). ⭐ **익명(T176 · §68.3 #21 · 클래스 N — 무인증)**: `request.auth`를 보지 않으므로 익명·Google·미로그인이 같은 결과를 받는다 — 게이트 호출 **0회**(G418 · `functions/src/challenge/userAccess.ts:65-89`). |
| Request | `{ token: string }` |
| Response | `{ displayName: string, status, expired: boolean }` — 만료/소진이면 `expired:true`(진입 차단). 음성·voiceId·scenario 상세 미노출. |
| 처리 | `SHA-256(token)`으로 `linkTokenHash` 조회 → 만료·소진 검증. **소모는 여기서 하지 않음**(동의 시 소모, §14.4 — 크롤러 선fetch 방지). |
| Errors | `not-found`(토큰 무효), `failed-precondition`(만료/신고/삭제). |

### `consentChallenge` — 사용자2 동의(무동의 차단 게이트) (T35 · UX-021 · AC-040/048)
| Item | Value |
|---|---|
| Purpose | 명시적 동의 기록 + 링크 **1회성 소모** + 체험 세션 생성. **이 함수 성공 전에는 어떤 복제 음성 자격증명도 발급되지 않는다**(AC-040). |
| Auth | **익명 사인인 후 호출**(§14.7/ADR-0006) — 클라가 동의 탭 시 `signInAnonymously`(로그인 UI 없음)로 임시 uid를 얻은 뒤 호출. 토큰이 진입 자격, 익명 uid가 생성될 세션의 소유자. ⭐ **익명(T176 · §68.3 #22 · 클래스 E — 입구)**: 익명 게이트 호출 **0회**(G418 — 넣으면 수신 흐름이 입구에서 끊긴다). 인증만 요구한다(`functions/src/challenge/userAccess.ts:99-101` `unauthenticated`). 세션의 `challengeId`를 쓰는 서버 지점은 **이 함수의 트랜잭션 1곳뿐**이다(`:219`) ⇒ 익명이 S/R 콜러블을 쓸 수 있는 **유일한 경로**가 이 함수다(§68.5). |
| Request | `{ token: string }` |
| Response | `{ sessionId: string }` — 이후 통화 자격증명은 `createRealtimeCall`(challengeId 바운드 세션) 재사용. |
| 처리 | ① 토큰 유효·미만료·미소진 검증 ② `markChallengeConsumed`(linkConsumedAt 세팅+`status="consented"`, T36 primitive 재사용) ③ **익명 uid 소유** `sessions/{}` 생성 — `challengeId` 세팅, **`voiceId`는 미저장**(A1, `createRealtimeCall`이 challenge에서 해석), `scenarioId`·`channel="voice"`·한도·오프닝 라인 ④ `status="in_progress"`. `createSession`(사용자1 경로)은 무개정. | 
| Errors | `failed-precondition`(만료/이미 소진), `not-found`, `unauthenticated`(익명 사인인 누락). |

### `reportChallenge` — 사용자2 신고 (T35 · UX-021 · AC-049)
| Item | Value |
|---|---|
| Purpose | "원치 않는 챌린지" 신고 → 데이터 축적 + **즉시 비활성화**(재생 차단). 관리자 검토·자동 조치 없음(MVP). |
| Auth | 불필요(토큰). ⭐ **익명(T176 · §68.3 #23 · 클래스 N — 무인증)**: `getChallengeLanding`과 같다 — 게이트 호출 **0회**(G418 · `functions/src/challenge/userAccess.ts:297-337`). |
| Request | `{ token: string, reason: "unwanted"\|"harassment"\|"impersonation_concern"\|"other", note?: string }` |
| Response | `{ status: "reported" }` |
| 처리 | 챌린지 문서에 `reportedAt`·`reportReason`·`reportNote`(마스킹) 임베드 + `status="reported"`(재진입/재생 차단). |
| Errors | `not-found`, `failed-precondition`(만료). ⭐ **§66(부록 E E-4 — 2026-10-02 반영)**: `invalid-argument` — `note` **500자 초과**(*"note는 500자까지 입력할 수 있습니다."*, 절단 없이 거절 `functions/src/challenge/userAccess.ts:309-314`) · `token`·`reason` 누락/무효(`:303-305`). |

### `setChallengeResultSharing` — 사용자2 결과 공유 동의(AC-043 게이트) (T35 · UX-018)
| Item | Value |
|---|---|
| Purpose | 사용자2가 결과(완료/의심 시점) 공유에 동의하면 사용자1이 볼 `resultSummary`를 채운다. **미동의 시 사용자1은 상세 미열람.** |
| Auth | 익명(세션 소유 확인 권장). ⭐ **익명(T176 · §68.3 #24 · 클래스 E — 토큰 매개)**: 익명 게이트 호출 **0회**(G418). 대상 세션을 토큰의 `challengeId`로 찾으므로(`functions/src/challenge/userAccess.ts:391`) **구성상 챌린지 세션**이다. 인증은 필수(`:377-379` `unauthenticated`)이고 소유는 **강제**다(`:396-398` `permission-denied` *"본인이 체험한 챌린지가 아닙니다."* — 위 *"권장"* 보다 강하다). |
| Request | `{ token: string, share: boolean }` |
| Response | `{ shared: boolean }` |
| 처리 | `share=true`면 그 챌린지의 체험 세션 리포트를 **서버측(admin) read**해(T9 산출물 재사용, 독립 분석 없음) `resultSummary={completed, suspicionTimeLabel?, suspicionTurnIndex?}` 파생·write + `resultSharingConsented=true`(대화 전문·상대 발화 원문 없음, AC-043, §14.7.3). |

### `deleteChallenge` — 사용자1 수동 삭제 (T35 · UX-020 · AC-041)
| Item | Value |
|---|---|
| Purpose | 챌린지·복제 음성 즉시 폐기(기간제 이전에도 수동). |
| Auth | required. `creatorUid==caller`. ⭐ **익명(T176 · §68.3 #19 · 클래스 D — 거부)**: 익명 호출자는 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 인자 검증·챌린지 read **전**(`functions/src/challenge/index.ts:245`, G419). 같은 화면(UX-020)의 목록 조회 `listMyChallenges`도 **D**다(이 문서에 절 없음 — 부록 D #20). |
| Request | `{ challengeId: string }` |
| 처리 | ADR-0003 폐기 기계 재사용(ElevenLabs voice DELETE + Storage 삭제 + `deletionLogs`(옵셔널 challengeId)) → `status="deleted"`. |

### `onChallengeRetentionExpiry` — 스케줄 트리거 (T35 · AC-041)
| Item | Value |
|---|---|
| Trigger | 스케줄 함수가 `retentionDeleteAt <= now`인 챌린지를 스캔. |
| 처리 | 보존기간 도달 챌린지의 복제 음성·녹음을 폐기(ADR-0003 기계 재사용) + `status` 정리. 링크 만료(3일)와 독립. |

---

## Callable Functions — v1.11 신규 기능 4건 (T57 · Architecture.md §15)
> 신규 콜러블 4개. 시그니처는 기존과 동일하게 `src/lib/api/*`·`functions/src/shared`에서 단일 정의(ADR-0001). **신규 시크릿·신규 외부 의존성 없음**(LLM은 기존 `GEMINI_API_KEY` 어댑터 재사용).
>
> **실패 아카이브(UX-030)에는 콜러블이 없다** — 본인 `reports`를 기존 인덱스(`uid + createdAt desc`)로 직접 read하고 클라가 `deceivedMoments`를 평탄화한다(§15.4.1). 신규 컬렉션·신규 인덱스 불요.

### `deliverInCallSms` — 통화 중 문자 도착(실시간 경로) (T57 · UX-027 · §15.1.2)
| Item | Value |
|---|---|
| Purpose | 실시간 통화 중 문자 1건을 **서버 카탈로그에서 렌더해 도착시킨다**. 사기범이 그 사실을 알리도록 하는 지시문도 함께 반환. |
| Auth | required. `session.uid === request.auth.uid` + `status:"active"` 검증(익명 uid=사용자2도 동일하게 성립). ⭐ **익명(T176 · §68.3 #12 · 클래스 S)**: 위 괄호의 *"익명도 동일하게 성립"* 은 **대상이 챌린지 세션일 때만** 참이다 — 소유 헬퍼(`loadOwnedSession` `functions/src/inCallSms/index.ts:80-91`) **바로 뒤**(`:118`)에서 `challengeId`가 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. active 검사(`:119`)·카탈로그 재검증·write **앞**. |
| Request | `{ sessionId: string, smsId: string }` |
| Response | `{ smsId: string, announceInstruction: string }` |
| 처리 | ① **`smsId`가 `IN_CALL_SMS[session.scenarioId]` 소속인지 재검증**(⚠️ 이걸 빼면 임의 문자 주입 경로가 된다 — §15.6 G12) ② `sessions/{sid}/inCallSms/{smsId}` 문서 write(멱등 — 이미 있으면 재기록하지 않음) ③ 그 문자에 맞는 `announceInstruction` 반환. 클라는 이 문자열을 **같은 Live 세션에 텍스트 턴으로 주입**해 캐릭터가 문자 발송을 알리게 한다(`GeminiVoiceSession.textMessage` → `sendClientContent` 재사용, 선례 `OPENING_TRIGGER_TURN`). |
| 렌더링 | 응답은 렌더 소스가 **아니다** — 화면은 `sessions/{sid}/inCallSms` 구독(onSnapshot)으로 그린다(실시간·폴백 단일 소스, DECISIONS #12). |
| 안전 | 본문·인증번호·계좌·발신번호는 **전부 서버 카탈로그의 모의값**(AC-005/013). **`url` 필드가 스키마에 없어** 외부 이동 경로가 구조적으로 존재하지 않는다(AC-032/045). LLM이 문자 내용을 생성하지 않는다. |
| Errors | `permission-denied`(타인 세션), `failed-precondition`(세션 미활성), `invalid-argument`(카탈로그 밖 `smsId`). 실패해도 **통화는 계속된다** — 클라는 배너 자리에 인라인 오류+재시도만 표시(P-4). |
| **T191 S5b 증분** | ⭐ **요청 · 응답이 바뀌었다** — 클라는 `smsId`를 고르지 않고 목적(`purpose`)과 사용자 발화 수를 보낸다. 위 Request/Response/처리 ①(카탈로그 소속 재검증)은 **역사 기록**이며, 현행 계약은 **부록 G**. |

### `recordInCallSmsEvent` — 문자 확인·링크 탭 기록 (T57 · UX-027 · §15.1.2)
| Item | Value |
|---|---|
| Purpose | 오버레이에서 문자를 열었는지·링크 칩을 탭했는지를 세션 타임라인에 남긴다(UX-027 Data Operations "Update"). |
| Auth | required. 세션 소유 검증. ⭐ **익명(T176 · §68.3 #13 · 클래스 S)**: 같은 소유 헬퍼 **바로 뒤**(`functions/src/inCallSms/index.ts:202`)에서 `challengeId`가 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. active 검사(`:209`)·write **앞**. |
| Request | `{ sessionId: string, smsId: string, event: "opened" \| "link_tapped" }` |
| Response | `{ recorded: true }` |
| 처리 | `sessions/{sid}/inCallSms/{smsId}`의 `openedAt`/`linkTappedAt`을 최초 1회만 세팅. |
| 범위 한정(중요) | **v1에서 이 값은 리포트 판정(`analyzeConversation`)의 입력이 아니다** — 리플레이·표시용이다. 판정에 넣으려면 별도 결정이 필요하다(근거 없는 판정 변경 금지). 인증번호를 통화로 불러준 행위는 **전사(음성) 경로로 이미 판정에 들어간다**(숫자만으로 이뤄진 답변을 순응으로 잡는 기존 패턴, `analyzeConversation.ts` `COMPLIANCE_PATTERN` 말미 앵커 `^\s*[\d\s-]{4,}\s*$`). |
| **§15.1.5 증분**(AC-059) | ① **요청 enum은 무변경**(`"opened" \| "link_tapped"`). UX-027 Events Emitted의 `sms_otp_shown`은 신규 저장 이벤트가 **아니라** `kind==="otp" && openedAt != null`의 **파생 표기**이고(명시 필드 두 개의 결합 — 부재 오버로드 아님, §14.9.1 원칙), `sms_overlay_closed`는 **기록하지 않는다**(닫힘은 "무슨 일이 일어난 것"이 아니라 학습 가치가 없다 — UX Events Emitted는 분석 이벤트 명세이지 저장 요건이 아니다). ② **`status === "active"` 검증을 추가한다**(현재 없음 — `functions/src/inCallSms/index.ts:88`은 `loadOwnedSession`만 호출하고 `deliverInCallSms`(:53)와 달리 상태를 보지 않는다). 이유: 리포트 생성 **이후**에 성공한 기록은 스냅샷에 영영 반영되지 않으므로(리포트 멱등 early-return) 종료 후 write를 애초에 받지 않는다. 오버레이는 통화 중에만 존재하므로 정상 경로 영향 0(§15.6 G20). |
| Errors | 실패는 **조용히 흡수**한다(기록 실패로 훈련을 막지 않는다 — 클라는 무시). 위 ② 추가 후에도 동일 — 종료 후 write는 `failed-precondition`이지만 클라는 무시하고 **로그만** 남긴다. |
| ⭐ **§31 증분(T123 · AC-080)** | ① **요청 enum에 `"landing_submitted"` 1값 추가** ⇒ `{ sessionId, smsId, event: "opened" \| "link_tapped" \| "landing_submitted" }`. **필드 추가 0건** — ⛔ 참가자가 입력한 값(계좌번호·예금주명)을 담을 필드는 요청·응답 어디에도 **존재하지 않는다**(AC-045 구조적 금지, `Architecture.md` §31.2). ② **쓰기**: `sessions/{sid}/inCallSms/{smsId}.landingSubmittedAt`을 **최초 1회만** 세팅. ③ **서버 검증 1건 추가**: `event === "landing_submitted"` ⇒ 그 문서에 **`fakeLandingId`가 있어야 한다**(없으면 `failed-precondition` — 링크가 없는 문자에 제출이 있을 수 없다). 기존 순서(인증·소유 → `status==="active"` → 문서 존재)는 무변경. ④ ⭐ **이 값만 리포트 판정 입력이 된다** — 위 *"범위 한정"* 행의 *"이 값은 판정 입력이 아니다"* 는 **`opened`·`link_tapped` 2종에 대해 그대로 유효**하고(§15.6 G22 유지 · **AC-080 (b)** 가 재확인), **`landing_submitted`만 예외**로 `deceivedMoments`에 **1건 승격**된다(AC-080 (c)). 앵커는 그 문서가 이미 가진 `anchorScammerTurn`을 기존 `resolveAnchor`로 해결하며, ⛔ **승격은 `anchorResolved === true && anchorTurnIndex >= 0`일 때만**이다(**G135**). ⑤ **리포트 표시 이벤트 신설 0건**(`deriveSmsEvents` 무변경 — G17 이중 렌더 회피). |

### `judgeRewindAnswer` — 즉시 되감기 판정 (T57 · UX-028 · §15.2.3)
| Item | Value |
|---|---|
| Purpose | 속은 순간에 대해 사용자가 다시 답한 문장을 3단계로 판정하고 모범 대처를 함께 돌려준다. **새 사기 대사를 생성하지 않는다**(한 턴 드릴). |
| Auth | required. `report.uid === request.auth.uid`(익명 uid=사용자2도 자기 리포트에 한해 성립, §14.7). ⭐ **익명(T176 · §68.3 #11 · 클래스 R — 챌린지 리포트 범위)**: 위 괄호는 **챌린지 리포트일 때만** 참이다 — 소유 검증(`functions/src/rewind/index.ts:85-87`) **바로 뒤**(`:88`)에서 **`report.challengeId`**(리포트 생성 시 서버가 세션에서 복사한 값 — `functions/src/report/generateReportCore.ts:287`)를 보고, **없거나 비어 있으면 거부**한다(fail-closed · G423) → `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. 순간 조회·시도 상한 read·LLM **앞**. 남의 리포트는 종전대로 *"본인 리포트가 아닙니다."* |
| Request | `{ reportId: string, momentIndex: number, answerText: string }` — `answerText` **≤500자**, 빈 문자열 거부. |
| Response | `{ verdict: "good" \| "risky" \| "unclear", reason: string, correctAction: string, judgedBy: "llm" \| "rule" }` |
| 처리 | ① `maskPII(answerText)` ② 판정 프롬프트는 **전용 빌더**로 조립하며 **페르소나·`weakenedTactics` 원문을 포함하지 않는다**(역할극 재개가 아니라 평가 — AC-005/013). 사용자 답변은 `wrapUserInputAsData`로 감싼다(AC-024) ③ LLM 실패·Mock이면 **규칙 폴백**: `analyzeConversation`의 `RESISTANCE_PATTERN`/`COMPLIANCE_PATTERN`을 **export해 공유**(복제 금지, §15.6 G7) — 저항→`good`, 순응→`risky`, 둘 다 아님→`unclear`. 그보다 먼저 되감기 전용 덧댐 두 줄(`rewind/judge.ts` R1 · R2)을 본다 — 부정되지 않은 "보내겠다" 약속은 저항 말이 있어도 `risky`, 분명한 거절은 `good` ④ `reports/{rid}/rewindAttempts/{auto}`에 append. |
| **금지(불변식)** | `reports/{rid}` 문서 필드 update **금지**, 두 번째 `reports/*` 생성 **금지**, `updateDefenseGrade`/`users.defenseGrade`·`sessionCount` 갱신 **금지**, `sessions/*` write **금지**(AC-007·§15.2.2 금지표). |
| Errors | `permission-denied`, `not-found`(리포트·momentIndex 범위 밖), `invalid-argument`(길이·빈 값), `resource-exhausted`(리포트당 시도 50건 상한). **`unclear`는 에러가 아니라 정상 결과**이며, 이 경우에도 `correctAction`은 반드시 채워 반환한다(학습 최소 보장). |

### `getBeginnerBriefing` — 초급 사전 브리핑 신호 목록 (T57 · UX-029 · §15.3.4)
| Item | Value |
|---|---|
| Purpose | 초급 난이도 선택 시 "이 대화에서 나올 수 있는 신호"를 세션 **시작 전에** 보여주기 위한 수법 라벨 목록. |
| Auth | required. ⭐ **익명(T176 · §68.3 #17 · 클래스 D — 거부)**: 익명 호출자는 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* — 인자 검증 **전**(`functions/src/scenarios/beginnerBriefing.ts:51`, G419). |
| Request | `{ scenarioId: string }` |
| Response | `{ signals: string[] }` — 예: `["긴급성 조성","확인 절차 차단","개인정보 직접 요구"]` |
| 처리 | `SCENARIO_PROMPTS[scenarioId].weakenedTactics`를 `extractTacticLabel`로 **라벨만** 추출해 반환. |
| **ADR-0004 경계(중요)** | 나가는 것은 **수법 라벨뿐**이다. 설명부·인용구(`extractTacticFlavor`가 뽑는 대사 예시)·`personaPrompt`·`guardrailPreamble`은 **어떤 경우에도 응답에 싣지 않는다**. 라벨 노출은 이미 리포트 `tacticsUsed`가 하는 것과 같은 등급의 데이터다(`analyzeConversation.ts:133`). |
| 범위 한정 | 브리핑은 **세션 시작 전 화면에서만** 소비된다 — 대화 중 실시간 힌트·실시간 판정 파이프라인은 신설하지 않는다(D-6 유지, D-43). |
| Errors | `invalid-argument`(없는 scenarioId). 실패 시 브리핑만 생략하고 난이도 선택·세션 생성은 계속된다(P-4 비차단). |

---

## Callable Functions — v1.12 확인 시도 무력화 (T79 · Architecture.md §16)
> 신규 콜러블 2개. **신규 시크릿·신규 외부 의존성 0건**(통신·전화 관련 API 의존 0건 — AC-019). 두 콜러블 모두 `deliverInCallSms`와 **같은 형태**다: 응답에는 **모델 지시만** 실리고, 화면은 `sessions/{sid}/verifyIntercept` 구독으로만 그린다(단일 렌더 소스, DECISIONS #12).
>
> **⚠️ 이 두 함수가 하지 않는 것(리뷰 체크포인트):** 실제 발신·리다이렉트·통신 설정 변경(**그런 API 의존이 없다**) / 참가자가 입력한 번호 수신(**요청 스키마에 번호 필드가 없다**) / `messages` write(§15.6 G3·G25) / 모델 지시를 Firestore·리포트에 기록(AC-024).

### `deliverVerifyOffer` — 확인 권유 도착(양 경로 공통) (T79 · UX-031 · §16.1.3)
| Item | Value |
|---|---|
| Purpose | 사기범이 "직접 확인해 보시라"며 **모의 창구**를 안내한 사실을 서버 카탈로그에서 도착시키고, 캐릭터가 그것을 말하도록 하는 지시문을 반환한다. ⭐ **T110 갱신(§22.3, `Architecture.md:3105-3125`가 예약한 델타 — 2026-07-28 반영)**: 호 전환(넘겨주기) 모델에는 **참가자가 걸 안내 번호가 없다.** `displayNumber`는 **카탈로그 타입 `VerifyInterceptItem`에서 제거**됐고(`functions/src/scenarios/verifyIntercept.ts` — `deskLabel`·`reconnectedCallerLabel`만 남는다. `harmlessnessGate.test.ts:62-77`의 `Record<keyof VerifyInterceptItem, …>` 타입 게이트가 그 소멸을 강제한다) **신규 문서·신규 리포트 스냅샷에는 기록되지 않는다.** 문서·스냅샷 타입에서는 **옵셔널로 낮춰** 과거 리포트를 무백필로 살린다(백필 0건 · 마이그레이션 0건). |
| Auth | required. `session.uid === request.auth.uid` + `status:"active"`. ⭐ **익명(T176 · §68.3 #14 · 클래스 S)**: 소유·active 헬퍼(`loadOwnedActiveSession` `functions/src/verifyIntercept/index.ts:60-74`) **바로 뒤**(`:188`)에서 `challengeId`가 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*. 나머지 재검증(`assertVerifyEligible` `:189`)·write **앞**. ⚠️ **예외 M-1**(`docs/DECISIONS.md` **#109** · `docs/Architecture.md` §68.15 (1) · AC-085 (b) 갱신 고지): 그 헬퍼가 소유와 **active를 함께** 보므로 게이트가 상태 검사 **뒤**다 ⇒ 익명이 **자기 소유·비챌린지·비active** 세션을 부르면 `permission-denied`가 아니라 `failed-precondition` *"이미 종료되었거나 활성 상태가 아닌 세션입니다."*(`:70-72`)를 받는다 — 쓰기·LLM **0회**. 자기 소유·비챌린지·**active**면 `permission-denied`(게이트). 라이브 도달 불가로 판정한다(익명은 비챌린지 세션을 만들 수 없다 — `createSession`이 D). 진리표는 부록 D.3. |
| Request | `{ sessionId: string, callMode: "realtime" \| "fallback", scammerTurns?: number }` — `scammerTurns`는 `callMode==="realtime"`일 때 **필수**(없으면 `invalid-argument`). **부재를 판별자로 오버로드하지 않는다**(§14.9.1) — 그래서 `callMode`를 명시로 받는다. |
| Response | `{ offerId: string, announceInstruction?: string }` — ⭐ **T118/R-1(§25.5 (4))로 `announceInstruction`이 옵셔널로 낮아졌다**: 오퍼 문서에 **`placedAt`이 이미 있으면**(=호 전환이 끝난 뒤면) **생략한다.** 값이 없으면 클라는 **주입하지 않는다.** 전환이 끝난 뒤의 확인 권유는 참가자가 겪은 사실과 모순이고, 그 재주입 경로가 열려 있는 것이 증상 ①(전환 후 같은 오퍼 재발화)의 (가) 갈래였다. 계약 원천은 `functions/src/verifyIntercept/types.ts:19-29` ↔ `src/lib/api/types.ts`(ADR-0001 "계약 원천 2곳"). |
| 처리 | ① **재검증 5종(G24 — 하나라도 빠지면 위조 호출로 "일어나지 않은 확인 권유"가 리포트에 남는다)**: 세션 소유 · `status:"active"` · `hasVerifyIntercept(session.scenarioId)` · `normalizeDifficultyLevel(session.difficultyLevel)==="advanced"` · **해석된 프로바이더가 `elevenlabs`가 아님**. ② `sessions/{sid}/verifyIntercept/{offerId}` write(**멱등** — 이미 있으면 재기록 없이 같은 값 반환). 앵커는 서버 계산(`realtime=scammerTurns+1` / `fallback=서버가 센 scammer 문서 수`, `functions/src/verifyIntercept/buildDoc.ts` 단일 지점). ③ `announceInstruction` 반환 — **실시간**: 클라가 `GeminiVoiceSession.instructionTurn`으로 같은 Live 세션에 주입(선례 `OPENING_TRIGGER_TURN`). **폴백**: 클라는 쓰지 않고, 다음 `sendMessage` 턴이 미announce 오퍼를 읽어 `turnInstruction`으로 주입한 뒤 `announcedAt`을 마크한다. |
| 렌더링 | 응답은 렌더 소스가 **아니다** — 창구명·번호는 `sessions/{sid}/verifyIntercept` 구독으로만 화면에 들어온다(사전 유출 방지). |
| 안전 | 창구명·재연결 라벨은 **전부 서버 카탈로그의 모의값**(AC-033/AC-005)이고 `url`/`tel`/발신 대상 필드가 **스키마에 없다**(AC-019 구조적 금지). LLM이 번호·기관명을 생성하지 않는다. ⭐ **T110 갱신(2026-07-28 — §22.3 예약 델타)**: `displayNumber`는 **카탈로그에서 제거**돼 신규 문서·스냅샷에 실리지 않는다. 그 필드가 지키던 검사 3종(번호 형식 · `REAL_WORLD_FORBIDDEN` 부분 일치 금지 · url/tel 스킴)은 **삭제된 것이 아니라 카탈로그 전 필드 순회 게이트로 승격**돼 커버리지가 **오히려 넓어졌다**(§22.3 G86-a/b/c — 현행은 하드코딩 3필드만 봤다). 화면 소스에 `displayNumber` 참조 0건도 **G85-UI**가 단언한다(`src/lib/verifyintercept/verifyIntercept.test.ts:146`). |
| Errors | `permission-denied`(타인 세션) · `failed-precondition`(세션 미활성 / 난이도 미달 / 주입 불가 프로바이더) · `invalid-argument`(카탈로그 없는 시나리오, realtime인데 `scammerTurns` 부재). 실패해도 **통화는 계속된다** — 클라는 컨트롤 자리에 인라인 오류+재시도만 표시(P-4, UF-011 Failure (b)). |

### `deliverVerifyReconnect` — 모의 재연결(참가자의 확인 시도) (T79 · UX-031 · §16.1.3)
| Item | Value |
|---|---|
| Purpose | 참가자가 UX-031에서 "확인 전화 걸기"를 누른 사실을 기록하고, **같은 세션 위에서** 상대 표면이 바뀌도록 하는 지시문을 반환한다. **새 세션을 만들지 않는다**(AC-007/AC-035). |
| Auth | required. 세션 소유 + `status:"active"`. ⭐ **익명(T176 · §68.3 #15 · 클래스 S)**: `deliverVerifyOffer`와 **같은 헬퍼·같은 순서**(게이트 `functions/src/verifyIntercept/index.ts:300`, 나머지 재검증 `:301` 앞) — ⚠️ **예외 M-1도 같다**(위 `deliverVerifyOffer` Auth 행 · DECISIONS #109 · 부록 D.3). |
| Request | `{ sessionId: string, offerId: string, callMode: "realtime" \| "fallback", scammerTurns?: number }` |
| Response | `{ reconnectInstruction: string, transferStateLine: string }` — ⭐ **T118/A5(§25.3)로 `transferStateLine` 1필드가 추가됐다**(둘 다 **필수**). 전환 이후 사기범 턴 경계마다 클라가 **다시 넣는** 전환 상태 단언 1줄이며, 클라가 반복 주입하려면 손에 쥐고 있어야 하므로 응답으로 내려보낸다(**신규 콜러블 0건**). 계약 원천은 `functions/src/verifyIntercept/types.ts:37-46` ↔ `src/lib/api/types.ts`. |
| 처리 | ① 오퍼 문서 존재 확인(없으면 `failed-precondition` — 오퍼 없이 재연결이 성립하지 않는다) ② `placedAt`·`reconnectAnchorScammerTurn`·`reconnectedCallerLabel` 기록(**멱등** — `placedAt`이 이미 있으면 밀지 않는다) ③ `reconnectInstruction` + **`transferStateLine`** 반환(주입 경로는 `deliverVerifyOffer`와 동일). ⚠️ **`transferStateLine`은 Firestore 문서에 쓰지 않는다**(A5-4 — 모델 지시는 문서에 기록하지 않는다, AC-024) ⇒ **`Database.md` 무변경 · 스키마 증분 0건.** 구현 지점 `functions/src/verifyIntercept/index.ts:192-196`. |
| **발신 없음(하드)** | 이 함수는 **어떤 통신 API도 호출하지 않는다.** 하는 일은 Firestore write 1건 + 문자열 반환뿐이며, 함수명의 "reconnect"는 **인앱 재현**을 뜻한다(PSTN·다이얼 인텐트·리다이렉트 경로 부재 — AC-019). |
| 판정 연결 | `reconnectAnchorScammerTurn`이 리포트 생성 시 **판정 앵커**(`scammers[N]` = 재연결 대사의 turnIndex)로 해석되어, **그 뒤의 기존 `deceivedMoment`에만** `afterVerifyReconnect` 주석이 붙는다(ADR-0009/§16.3.3). **순간을 새로 만들지 않는다.** |
| Errors | `failed-precondition`(오퍼 없음·세션 미활성) · `permission-denied`. 실패 시 재연결 없이 원래 통화로 복귀 + 1줄 고지(침묵 실패 금지, UF-011 Failure (c)) — 세션·리포트는 정상 진행. |

### `generateReport` **증분** — 확인 무력화 스냅샷 + 순간 주석 (T79 · §16.3)
| 항목 | 내용 |
|---|---|
| 추가 read | `sessions/{sid}/verifyIntercept` **1회**(`smsTimeline` 수집과 같은 지점 — `generateReportCore.ts:91` 옆). |
| 추가 write | `reports/{rid}.verifyTimeline?`(표시 전용 스냅샷) + 해당 `deceivedMoments[]` 항목의 **주석·덮어쓰기**(`afterVerifyReconnect`/`tactic`/`tacticCategory`/`correctAction`). **최초 생성 시 1회**만(멱등 early-return 무변경 — AC-007). |
| **무변경 보장** | `analyzeConversation` 시그니처·입력·짝짓기 루프 **0줄 diff**(§15.6 G3). 순간 **개수**·`turnIndex`·`timeLabel`·`wasDeceived` 무변경 → `updateDefenseGrade`·아카이브 항목 수·되감기 딥링크 인덱스 **전부 무영향**(AC-062/007/010/011/068). 확인 문서 0건이면 산출이 도입 전과 **완전히 동일**(회귀 테스트 필수). |

---

## 외부 API 연동 지점 (Functions 내부에서만)
| 외부 | 사용 함수 | 용도 | 비고 |
|---|---|---|---|
| ElevenLabs IVC | `createVoiceClone` | 30초 샘플 → 클론 voice 생성 | 키 `ELEVENLABS_API_KEY`(서버). 타임아웃 DECISIONS #9. |
| ElevenLabs TTS | `createSession`, `sendMessage` | 오프닝·응답 대사 합성(폴백 경로) | `VoiceProvider.synthesize`. 실패해도 텍스트 응답을 막지 않는다(P-4). |
| ElevenLabs Agents | `createRealtimeCall` | 실시간 speech-to-speech 통화 서명 URL 발급 | 프롬프트는 에이전트 쪽 보관(ADR-0004). 미설정 시 `isMock:true`로 텍스트 폴백. |
| ElevenLabs DELETE voice | `onSessionEnded` | 클론 voice 외부 삭제(AC-021) | 미삭제 시 외부 잔존 → 반드시 호출. |
| LLM(Claude/Gemini) | `createSession`, `sendMessage`, `generateReport` | 역할극·리포트 | 어댑터 `functions/src/llm`(DECISIONS #11). 프롬프트 서버 조립(ADR-0004). |

## 직접 SDK 사용(함수 불필요) — 참고
| 동작 | 방식 | 규칙 |
|---|---|---|
| 로그인(UX-013) | Firebase Auth Google SDK | `signInWithPopup`/`signInWithRedirect` |
| 동의 기록(UX-001) | Firestore write | `users/{uid}/consents` — rules로 본인만 |
| 녹음 업로드(UX-002) | Storage put | storage.rules 강제(ADR-0002) |
| 시나리오 목록(UX-004) | Firestore read | `scenarios`(공개 메타만). `scenarioPrompts`는 read 거부 |
| 히스토리(UX-012, P1) | Firestore read | 본인 `sessions`/`reports`만 |

---

## 부록 A — 3단계 결합·모의 앱 설치 (T80 · Architecture.md §15.9 · AC-072/AC-073)
> **왜 부록인가:** T78·T79 architect 패스와 **병렬 작성**돼 기존 절을 편집하면 병합 충돌이 난다. 병합 후 "Callable Functions" 절로 흡수해도 된다(그때 이 부록은 제거).

### `recordMockScreenEvent` — 인앱 목업 상호작용 기록 (T80 · UX-023 kind=`app-install` · §15.9.6)
| 항목 | 값 |
|---|---|
| 트리거 | 참가자가 목업을 열었을 때(`shown`), 가짜 "권한 허용"에 응했을 때(`consented`) |
| 호출 주체 | **페이지**(`src/app/session/messenger/page.tsx`). ⚠️ `MessengerFakeLanding` 컴포넌트는 콜백만 위로 올리고 **네트워크 호출을 하지 않는다** — 그 파일의 "전송 경로 부재" 불변식(AC-045)을 kind 추가 후에도 유지하기 위해서다 |
| Request | `{ sessionId: string, landingId: string, event: "shown" \| "consented" }` |
| Response | `{ ok: true }` |
| 서버 검증(순서 고정) | ① 인증 + 세션 소유권 → `permission-denied` ② `session.status === "active"` → `failed-precondition`(§15.6 G20 재발 방지) ③ `MOCK_SCREENS[session.scenarioId]`에 `landingId`가 **소속**되는지 → `failed-precondition`(§15.6 G12 동형 — 임의 landingId로 가짜 "속은 순간"을 만들 수 없다) ④ `event==="consented"`는 `kind==="app-install"`일 때만 → `invalid-argument` ⭐ **익명(T176 · §68.3 #16 · 클래스 S — 2026-10-02 반영)**: **①과 ② 사이**에 익명 범위 검사가 들어갔다 — 익명 호출자이고 세션의 `challengeId`가 비어 있으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*(`functions/src/mockScreens/index.ts:65` — 소유 헬퍼 `:25-36` 바로 뒤, active 검사 `:66` 앞). 비익명은 ①→② 그대로. |
| 쓰기 | `sessions/{sessionId}/mockScreens/{landingId}` — `shownAt`/`consentedAt`을 **최초 1회만** 세팅(기존 `recordInCallSmsEvent` 관례) |
| 실패 처리 | 클라는 **핵심 루프를 막지 않는다**(오버레이는 정상 닫히고 대화 지속). 단 **조용히 삼키지 않고** 1회 재시도 + 실패 로그(§15.6 G56) |
| 안전 | 참가자 입력값을 **받지 않는다** — 인자는 세션 id·랜딩 id·고정 enum뿐이다(AC-045 "입력값 서버 미전송" 유지). 실 URL·앱명·권한 필드는 요청·응답·스키마 어디에도 없다(AC-072) |
| ⭐ **§31 증분(T123 · AC-080 · 경로 B = `entrySurface:"messenger-link"`)** | ① **요청 enum에 `"submitted"` 1값 추가** ⇒ `{ sessionId, landingId, event: "shown" \| "consented" \| "submitted" }`. **필드 추가 0건**(위 *"안전"* 행 그대로 — 입력값을 담을 자리가 없다). ② **서버 검증 ⑤ 추가**: `event === "submitted"` 는 **`kind !== "app-install"`** 일 때만 → `invalid-argument`. ⭐ **기존 ④의 정확한 거울**이다 — `consented`는 app-install 전용, `submitted`는 credential-form 전용이며 **두 값이 겹치지 않는다**. ③ **쓰기**: `submittedAt`을 **최초 1회만** 세팅. ④ ⛔ **`"consented"` 를 제출에 재사용하지 않는다** — 그 값의 현행 의미는 *"가짜 **권한 허용**에 응했다"* 로 소스에 고정돼 있고(`mockScreens/index.ts:74-76` · `shared/types.ts:294-296` · `scenarios/mockScreens.ts:87-88`), 재사용하면 ④ 가드를 **약화**해야 하며 `MOCK_INSTALL_CONSENT_INSTRUCTION`(아래 `sendMessage` 확장)이 계좌 제출에도 붙는 경로가 열린다. ⑤ **승격**: `submittedAt` 존재 ⇒ `deceivedMoments` **1건 추가**(AC-080 (c)). `shownAt`만 있는 항목은 **그대로 승격 대상이 아니다**(D-51 ③ · AC-080 (b) 무변경). ⑥ **`MockScreenTimelineEntry` 필드 추가 0건** — `consented`는 계속 *"권한 허용 응낙"* 만 뜻한다(§31.9 ux-design 인계 1건). |
| ⭐ **T194-c-1 증분(Architecture.md §84.5.3 · §84.15.3 · §84.15.9 하류 · §84.16.6 — 통화 중 문자로 연 설치 화면 Q2)** | ① **Request 옵셔널 1개 추가**: `callMode?: "realtime" \| "fallback"` ⇒ `{ sessionId, landingId, event, callMode? }`(`functions/src/mockScreens/types.ts` · 클라 대칭 `src/lib/api/types.ts`). **통화 중 설치 화면 항목(`entrySurface === "in-call-sms"` ∧ `kind === "app-install"`)에만 필수**이고 그 밖 항목(메신저 경로)은 보내지 않으며 와도 무시된다. ⛔ 84.5.3 초안의 `scammerTurns`는 **삭제**됐다(§84.15.3 — 클라 계수를 받지 않는다 · 요청 타입에 필드 없음). c-1에서는 관측 로그용이다(실시간 응낙 지시 동봉 판정은 T194-c-2). ② **서버 검증 ⑥ 추가**(⑤ 도달 술어 **뒤** · ④ `consented` kind 가드 **앞** · 기록 앞 — `functions/src/mockScreens/index.ts`): 통화 중 설치 화면 항목만 — `callMode` 부재 · 값 밖 → `invalid-argument` *"통화 중 화면 기록에는 callMode(realtime · fallback)가 필요합니다."* / 그 랜딩을 여는 선언 문자를 그 세션 변형에서 찾지 못함 → `failed-precondition` *"이 세션에서는 열 수 없는 화면입니다."* / 그 문자의 도착 문서 `sessions/{sid}/inCallSms/{smsId}` 부재(= 아직 도착 안 함) → `failed-precondition` *"아직 도착하지 않은 문자의 화면입니다."*(get 1회). ③ **쓰기 증분**: 새 문서에만 `anchorScammerTurn` = 그 문자 문서의 `anchorScammerTurn` 복사(정수 ≥ 0일 때만 — 아니면 키 없음 · 리포트 미승격). 필드 정의는 `docs/Database.md` 부록 A.1. ④ **호출 주체 증분**: 통화 화면 `src/app/session/play/page.tsx`(`handleRecordInCallInstall` — 메신저 경로와 같은 1회 재시도 · 비차단). **Response 무변경**(`{ ok: true }`). 참가자 입력값을 담을 필드는 여전히 0(위 *"안전"* 행 그대로). |

### `sendMessage` **확장** — 모의 설치 응낙의 인과 배선 (T80 · AC-073 · §15.9.3)
- **계약 무변경**(요청·응답 필드 증분 0건). 서버 내부 동작만 추가된다.
- `MOCK_SCREENS[session.scenarioId]`에 `app-install` 항목이 있는 시나리오에 한해, 그 턴에 `sessions/{sid}/mockScreens`에서 **`consentedAt`이 있고 `consentAnnouncedAt`이 없는** 항목을 찾으면 `buildSystemPrompt`의 `turnInstruction`으로 **1줄 지시**를 주입하고 `consentAnnouncedAt`을 세팅한다(1회 주입). 주입 위치는 **가드레일 앞**(§15.5 순서 불변식).
- **슬롯 경합 규칙:** 같은 턴에 통화 중 문자 announce도 due면 **문자 announce가 이기고 설치 지시는 다음 턴으로 이월**한다(§15.9.3 근거).
- **⚠️ 응낙이 채널 전이를 유발하지 않는다.** 전이는 기존 `[[SIGNAL:ESCALATE_VOICE]]`·max-turn 폴백·명시 버튼으로만 일어난다(AC-073, §15.6 G54).

### `generateReport` **확장** — `stages`·`mockScreenTimeline` 스냅샷 + 승격 (T80 · §15.9.5)
- **계약 무변경**(응답은 여전히 `{ reportId }`). `generateReportForSession`이 `sessions/{sid}/mockScreens`를 **1회 read**해 ① `mockScreenTimeline` 스냅샷 ② `consented` 항목의 `deceivedMoments` 승격·재정렬 ③ `stages` 파생을 처리한다.
- **멱등 early-return 무변경** → 리포트는 여전히 **세션당 정확히 1개**(AC-007).

## 부록 B — Mock 강등 고지 (T158 · Architecture.md **§48** · AC-084 · UX v1.19 D-64/D-65/P-31)
> **⛔ 이 부록은 계약을 *정한다*. 구현은 T158이며 이 패스의 소스 편집은 0줄이다.**

### `consentChallenge` **증분** — ⭐ **계약 무변경 판정**(OQ-U37) (T158 · §48.5)
- ⭐⭐ **판정: `ConsentChallengeResponse`에 `isMock`을 추가하지 않는다.** OQ-U37(`docs/UX.md:2594`)이 제시한 두 후보 **(a) 계약 확장 / (b) 리포트 층으로 충분** 중 **어느 쪽도 아닌 제3안**이다 — 자세한 판정표는 **§48.5**.
- **왜 확장하지 않는가(요지):** ⓐ 사용자2가 세션 **중** 강등을 알 경로가 **이미 3개** 있다 — `SendMessageResponse.isMock`(`src/lib/api/types.ts:91`) · `CreateRealtimeCallResponse.isMock`(`:131`) · ⭐ **UX-014/UX-022가 마운트 시 이미 read하는 `sessions/{sid}.llmProvider`**(`src/app/session/play/page.tsx:238` · `src/app/session/messenger/page.tsx:117`, 권한 `firestore.rules:34`). ⓑ **D-64는 UX-021(동의 화면)을 고지 표면 4개에 넣지 않았다** ⇒ 값을 받아도 소비자가 없고 다음 화면으로 넘기는 일밖에 못 한다. ⓒ 그 넘기기 수단인 `sessionStorage`는 **탭 범위이고 소비 시 삭제**되어(`src/lib/recording/pendingSession.ts:97-101`) **새로고침에 고지가 사라진다** — P-31 (3) sticky 위반이며, 이 저장소는 같은 함정에 대해 이미 *"세션 셸 배지·리포트 표기는 **그 문서 값**을 읽는다 — sessionStorage가 아니라"*(`pendingSession.ts:204-206`, T72/P-22) 라는 규칙을 갖고 있다.
- ⚠️ **"세션 중 고지가 구조적으로 불가능"은 층을 착각한 서술이다** — **콜러블 응답 계약 층에서는 참**이고 **표면 층에서는 거짓**이다(§48.4 실측표). ⇒ **AC-084 (a)의 "구조적으로 알릴 수 없는 표면" 집합은 이 판정 이후 0건**이며, T158의 침묵 표면 표는 *"구조적 불가라 기록만 한다"* 행 없이 **전 표면이 닫힌 표**로 제출된다(§48.5.2).
- **서버 동작 무변경 0줄.** `consentChallenge`는 이미 강등 사실을 세션 문서에 기록하고 있다(`functions/src/challenge/userAccess.ts:134` → `:195` — `isMock`이면 `llmProvider:"mock"`). ⛔ **그 write를 이 태스크가 만지지 않는다.**
- **§14 A1 / ADR-0006 A2 무약화 0건** — 응답 형태가 바뀌지 않으므로 raw `voiceId`·오디오·`linkTokenHash` 노출면이 **한 글자도 넓어지지 않는다**.

#### ⚠️ 문서 정정 — 위 `:160` Response 서술이 코드보다 뒤처져 있다 (⛔ 이 패스가 만든 드리프트가 아니다)
| 항목 | 문서(`docs/API.md:160`) | 코드(실측) |
|---|---|---|
| Response | `{ sessionId: string }` | `{ sessionId, openingAudioUrl?, openingMessageText? }` — `functions/src/challenge/userAccess.ts:259-263` |
- ⛔ **`:160` 원문은 고치지 않았다**(T35 시점의 사실 기록이며 소유 이력을 지우지 않는다) — 현행 사실은 이 행이 정본이다.
- ⭐⭐ **파생 경고(T158 implementer 필수)**: `src/lib/api/types.ts:335`가 선언한 *"`functions/src/challenge/types.ts`와 1:1"* 이 **오늘 거짓이다** — 서버 타입(`functions/src/challenge/types.ts:81-84`)에는 `openingMessageText`가 **없는데도** 핸들러가 그것을 반환하고(`userAccess.ts:262`) 클라가 소비하며(`src/app/challenge/join/page.tsx:125`) **빌드가 통과한다**(핸들러가 `onCall<…, Promise<ConsentChallengeResponse>>` 명시 제네릭을 달고 있음에도 — `userAccess.ts:89`). ⇒ ⛔ **이 계약을 만지게 되면 타입 검사가 잡아 줄 것이라고 기대하지 말고 두 파일을 눈으로 맞출 것**(§48 G277). ⚠️ **왜 통과하는지는 추정이다** — 검증법: 두 파일 중 하나에만 필드를 더해 빨강이 나는지 본다.

### `generateReport` **증분** — 대사 출처 역정규화 (T158 · §48.2 · AC-084 (b))
- **계약 무변경**(응답은 여전히 `{ reportId }`). `generateReportForSession`이 **이미 읽고 있는 세션 문서**(`functions/src/report/generateReportCore.ts:41-46`)에서 **`llmProvider`를 리포트 문서로 1회 복사**한다 — **추가 Firestore read 0회**.
- 필드 정의는 `docs/Database.md` **부록 B.1**. 값이 없으면 필드를 만들지 않는다(무백필).
- **멱등 early-return 무변경** → 세션당 정확히 1개(AC-007), **생성 이후 update 0건**.
- ⛔ **판정 무변경**(§15.6 G3/G22) — `analyzeConversation`/`buildPreventionAdvice`/`computeDefenseGrade` 시그니처·입력 **0줄**. 새 값은 판정 산출 **뒤에 나란히 얹히는 표시 전용 값**이다(`smsTimeline`과 동형).

### `submitRealtimeTranscript` **증분** — 오프닝 도달 여부 판별자 (§55 · OQ-A53 확정 · AC-038/AC-083)
| Item | Value |
|---|---|
| Request 증분 | `{ sessionId, turns, **openingNotSpoken?: boolean** }` — **부재 = `false` = 종전 동작**(과거 클라이언트 호환). |
| 의미 | *"이 세션의 오프닝 문서(`messages` `turnIndex:0`)가 참가자에게 **도달하지 않았다**"*. **오늘 `true`가 되는 유일한 경우는 Gemini Live로 통화가 끝까지 진행된 세션**이다 — Gemini에는 `firstMessage` 같은 *"이 문장을 그대로 말하라"* 오버라이드가 없어 그 텍스트가 낭독되지 않는다(§52.4). ⛔ **폴백으로 강등된 세션은 `false`** — 그때 그 텍스트가 실제로 화면·오디오로 도달한다. |
| 처리 증분 | **기존 트랜잭션 안**에서, 플래그가 `true`일 때만 이미 읽어 둔 메시지 스냅샷에서 `turnIndex === 0 && role === "scammer"` 문서에 `notSpoken: true`를 **update**한다. **추가 read 0회 · 멱등 · write 건수와 무관.** 필드 정의는 `docs/Database.md` `messages` 표. |
| ⛔ 금지 | **서버가 플래그 없이 추론하지 말 것**(세션 문서에 실시간 프로바이더 기록이 없고, 강등 세션과 구분되지 않는다 — §55 G351) · **오프닝 행 삭제·미작성·`turnIndex` 재부여 금지**(실시간 앵커 `+1`이 그 행에 의존 — §55 G348) · **`turnIndex`·`createdAt`·기존 필드 0줄 수정** · **백필 0건**. |
| 소비 | **표시·집계 3곳뿐** — 리플레이 타임라인 · `analyzeConversation` · 되감기 컨텍스트. ⛔ **앵커·문서 수 계산(`historySnap.size`·`resolveAnchor` 계열·`mockScreenMessages`)에는 적용 금지**(§55 G350). |

### `submitRealtimeTranscript` **증분** — 참가자 시계 기준 상대 시각 (§57.2 (6) 처방 **D1** · **OQ-A68 User 확정** · `docs/DECISIONS.md` **#95**)

> ⭐ **이 절은 사후 문서화다 — 계약 증분은 이미 main에 병합돼 있다**(`functions/src/realtime/transcriptTiming.ts` · `functions/src/realtime/submitTranscript.ts`). 아래 문면은 **그 소스를 직접 열람해 옮긴 것**이며, 새 요구·새 필드를 만들지 않는다.
> ⚠️ **문서 이력 고지**: 이 증분을 처음 쓴 것은 implementer였고 reviewer가 **REJECTED** 했다(① `docs/API.md`는 architect 전용 — `AGENTS.md:64` ② *"OQ-A68 확정"* 단언의 근거가 `docs/DECISIONS.md`에 없었다). 그 편집은 되돌려졌고 **User 확정이 `#95`로 등재된 지금 architect가 정식으로 쓴다.**

| Item | Value |
|---|---|
| Request 증분 | `{ sessionId, turns: Array<{ role, text, **atMs?: number** }>, openingNotSpoken?, **answeredAtMs?: number** }` — **옵셔널 2개 추가**(`functions/src/realtime/submitTranscript.ts:26`·`:41-46`, 클라 대칭 정의 `src/lib/api/types.ts:240`·`:258`). **Response 무변경**(`{ written: number }`). |
| 의미 | **`answeredAtMs`** = 참가자가 **"받기"를 누른 시각**(클라 벽시계 ms, `src/app/session/play/page.tsx:861`). **`turns[].atMs`** = **그 시각 기준 상대 ms**(`play/page.tsx:274-275` — `Date.now() - answeredAtMsRef.current`). ⭐ **전사에는 정확한 write 시각이 없다**는 실시간 경로의 한계를 클라 시계로 메우는 것이 이 증분의 전부다. |
| **처리 규칙**(⛔ 정본 — `transcriptTiming.ts`의 `resolveTurnCreatedAtMs`) | 턴 하나의 `createdAt`(ms)을 다음 **두 갈래**로 정한다.<br>**① `atMs` 부재** → `baseTimeMs + i * 1000` — **현행 합성 로직 그대로, 클램프 없음**(`transcriptTiming.ts:41-43`). `i`는 **`turns` 배열 인덱스**이며 마스킹으로 버려진 턴도 인덱스를 소모한다(종전과 동일).<br>**② `atMs` 존재** → `base = answeredAtMs ?? session.createdAt`, `raw = base + atMs`, **클램프 `[session.createdAt, nowMs]`** (`transcriptTiming.ts:44-46`). |
| 기준점·클램프 값의 출처 | `session.createdAt`은 **서버가 쓴 Timestamp**(`submitTranscript.ts:104` — 클램프 하한이자 `answeredAtMs` 부재 시 기준점 폴백). `baseTimeMs`·`nowMs`는 **둘 다 트랜잭션 안에서 1회 캡처한 같은 값**(`submitTranscript.ts:102` `const baseTime = Date.now()` → `:126-127`) ⇒ **클램프 상한 = 전사 제출 시각**이다. |
| ⛔ **클램프는 ② 경로에만 적용된다** | 합성 경로(①)를 클램프하면 *"턴마다 1초씩 벌어진다"* 는 기존 산식이 `now` 근처로 뭉개져 **과거 동작이 바뀐다** — *"부재 시 100% 동일"* 이라는 D1의 하드 요구 위반이다(`transcriptTiming.ts:35-37`, 회귀 게이트 `__tests__/transcriptTiming.test.ts:90-104`). |
| 조합별 결과(4행) | **`atMs` 없음 + `answeredAtMs` 없음** = 레거시 합성 · **`atMs` 없음 + `answeredAtMs` 있음** = **그 턴은 여전히 레거시 합성**(게이트 `transcriptTiming.test.ts:29-39`) · **`atMs` 있음 + `answeredAtMs` 없음** = `session.createdAt + atMs` · **둘 다 있음** = `answeredAtMs + atMs`. ⇒ ⭐ **판별자는 턴 단위 `atMs`이지 `answeredAtMs`가 아니다.** |
| 입력 검증 | 두 값 모두 **`typeof === "number"` 일 때만 채택하고 아니면 부재로 강등**한다(`submitTranscript.ts:123-124`). ⚠️ **`NaN`/`Infinity`는 이 가드를 통과한다**(`typeof NaN === "number"`) — 오늘 트리의 사실이며 이 절이 새로 만든 요구가 아니다. 음수·미래값은 **클램프가 흡수**한다(게이트 `transcriptTiming.test.ts:66-88`). |
| 하위 호환 | ⭐ **부재 = 무영향.** 과거 클라이언트·과거 세션·`atMs`를 못 만든 경로(이 화면에서 *"받기"* 를 누르지 않은 드문 경로 — `play/page.tsx:272-275`·`:302-308`)는 **한 글자도 달라지지 않는다.** **백필 0건**(과거 문서를 다시 쓰지 않는다). |
| ⛔ 무변경(같은 콜러블 안에서 건드리지 않는 것) | **`turnIndex` 부여**(여전히 `historySnap.size`부터 1씩 — §55 G350) · **`session.answeredAt` 백필은 여전히 *전사 제출 시각*으로 쓴다**(`submitTranscript.ts:140-141` — ⛔ `answeredAtMs`로 바꾸지 않았다. 그 값의 유일한 실소비처는 **AC-007 한도 판정**이다: `docs/Architecture.md` §57.2 (5)) · **`openingNotSpoken` 경로와 교차 0건** · **PII 마스킹·`MAX_TURNS`/`MAX_TEXT_LEN`·소유권 검증 무변경.** |
| Firestore 스키마 | **0건 — `docs/Database.md` 무변경.** `messages.createdAt`의 **값**만 달라지고 필드는 늘지 않는다. |
| 소비(달라지는 것) | **경과초 라벨 3곳뿐** — `analyzeConversation.ts:165-168`(*"N초 시점"*) · `smsTimeline.ts:136` · `mockScreenTimeline.ts:90`. ⛔ **정렬 축은 여전히 `turnIndex`** 이고(`functions/src/report/generateReportCore.ts:63` — `orderBy("turnIndex","asc")`) 앵커 리졸버(§15.1.5 · G15/G19/G21/G22/G135)는 **이 값을 읽지 않는다.** |
| 안전 | ⭐ **클라 제공 시각은 표시 전용이며 안전 판정·앵커·정렬·한도를 하나도 게이팅하지 않는다** ⇒ **위조의 최대 효과 = 자기 리포트 라벨이 이상해지는 것**(ADR-0007 Consequences의 *"트리거 카운팅이 클라에 있다"* 판단과 **동형**). 클램프가 **세션 창 밖으로는 못 나가게** 막는다. AC-005/013/024·ADR-0004(프롬프트·마스킹) **무접촉**. |
| ⛔ 금지 | **리포트 라벨의 기준점을 `session.answeredAt`으로 바꾸지 말 것**(§57.0 3 · **G367** — 실시간 경로에서 그 값은 통화 종료 시각으로 백필돼 **모든 라벨이 0초 근처로 무너진다**) · **문자 `arrivedAt` 등 서버 실시각으로 병합하지 말 것**(§15.6 **G15** — 문자가 대화 맨 앞에 몰린다) · **클라 시각을 판정·앵커·한도 입력으로 쓰지 말 것.** |
| 회귀 게이트 | `functions/src/realtime/__tests__/transcriptTiming.test.ts` — **7건**((a) 부재 동일 · (a') `answeredAtMs`만 있을 때 · (b) 상대 계산 · (b') 기준점 폴백 · (c)(c') 상·하한 클램프 · (c'') **합성 경로 비클램프 역검증**). |

## 부록 C — 모델 주도 발동 시점(Gemini Live function calling) (**ADR-0015** · `docs/Architecture.md` **§59** · **OQ-A66 User 확정** · `docs/DECISIONS.md` **#96**)

> ⛔ **이 부록은 *구현 전 계약 명세*다** — 위 §57 D1 절과 달리 **소스는 아직 없다**(architect 실측: `src/**`·`functions/**`에 `toolCall`·`sendToolResponse`·`liveTools`·`toolDrivenTiming` **전수 grep 0건**, base `45304d6`). 구현 순서·게이트는 **§59.10**이 정본이며, 이 부록은 **그 커밋들이 만들어야 할 계약**만 적는다.
> ⭐ **적용 범위 = Gemini 실시간 경로 1개뿐.** ElevenLabs 경로·폴백(텍스트) 경로는 **0줄**이며, 도구가 없는 세션에서는 **아래 필드가 전부 부재하고 그때의 동작은 오늘과 바이트 단위로 같다**(G388).

### `createRealtimeCall` **증분** — 도구 이름·실패 지시의 하향 전달 (§59.5 · §59.6 · **G385/G386**)
| Item | Value |
|---|---|
| Response 증분 | `{ …기존, liveTools?: { sendPreparedSms?: string; offerVerificationDesk?: string; failureInstruction: string } }` — **옵셔널 객체 1개 추가.** Request **무변경**. |
| 부착 조건 | **Gemini 프로바이더 && 도구가 하나라도 선언될 때만** 필드가 존재한다. `sendPreparedSms`는 `hasInCallSms(scenarioId)`, `offerVerificationDesk`는 `hasVerifyIntercept && difficultyLevel==="advanced" && verifySeriesFor()==="A"`(⚠️ 오늘은 `bank-security-verify-scam` **1종뿐** — 계열 B 확장은 **OQ-A73**, **G392**). |
| **부착 조건 · T191 S5b 증분** | `sendPreparedSms`(이름) · `send_prepared_sms`(선언)의 술어가 `hasInCallSms(scenarioId)` → **`sessionDeclaresInCallSms(scenarioId, flowVariantId)`**(리뷰 M2 — 프롬프트 `inCallSmsEnabled` 3곳 · `inCallSmsBackstop`과 **같은 단일 술어**). 문자 선언 0 변형(fv-c5fj · fv-pgqt · fv-aqp6 · fv-akj5)은 도구 · 문자 문면이 꺼진다. 변형 부재 세션은 종전과 바이트 동일. 도구 **인자** 변경은 부록 G. |
| 왜 이름을 내려보내는가 | ⛔ **클라가 도구 이름을 하드코딩하지 않게 하려는 것이다(G385).** 클라는 `toolCall.functionCalls[].name`을 **이 값과 비교**해 어느 콜러블인지 정한다 ⇒ 서버가 이름을 바꿔도 **드리프트가 성립할 자리가 없다**(드리프트 게이트를 만드는 대신 자리를 없앤다). |
| `failureInstruction` | 콜러블이 **아예 닿지 못했을 때** 모델에게 돌려줄 **서버 소유 한국어 1줄**. ⛔ **클라가 저작하지 않는다(G386)** — 저작하면 G86-a/b/c·G101이 카탈로그 필드로 묶어 둔 "모델 대면 문자열" 경계가 풀린다. |
| 안전 | 도구 **선언 자체는 여전히 토큰(`liveConnectConstraints.config.tools`)에 서버 고정**이다 — 이 필드는 **이름 사본**일 뿐이라 클라가 바꿔도 세션의 도구 집합은 달라지지 않는다(`geminiProvider.ts:187` 잠금 취지 무변경). 페르소나 프롬프트·카탈로그 본문은 **여전히 내려가지 않는다**(AC-024/AC-060). |
| **Response 증분 ②**(2026-09-07 — `docs/Architecture.md` **§59.6 갱신 2** · **G394** · `docs/DECISIONS.md` **#98**) | `{ …liveTools, verifyAlreadyAnnouncedInstruction?: string }` — **옵셔널 문자열 1개 추가**(위 행의 객체 안, **`offerVerificationDesk` 바로 아래·`failureInstruction` 위**). Request **무변경**. ⛔ **부재 = 오늘 동작 100%.** 값은 ⭐ **서버 상수 `VERIFY_DECLINE_ALREADY`의 사본**이다(`functions/src/scenarios/verifyIntercept.ts` — `deliverVerifyOffer`의 `status:"already_announced"` 응답이 쓰는 것과 **같은 문자열**, 새 문면 저작 **0건**). ⛔ **리터럴을 `realtime/liveTools.ts`에 복사하지 말 것 — import한다.** |
| **부착 조건**(증분 ②) | ⭐ **`offerVerificationDesk`와 정확히 같은 술어**(`hasVerifyIntercept && difficultyLevel==="advanced" && verifySeriesFor()==="A"`), **같은 스프레드 안**에서 함께 붙는다 — 채우는 함수는 **`functions/src/realtime/liveTools.ts`의 `buildLiveToolNames()` 한 곳뿐**이고 `buildLiveToolDeclarations()`(토큰에 고정되는 도구 선언)는 **0줄 변경**이다. 회귀 게이트가 *"둘은 항상 함께 있거나 함께 없다"* 를 전 시나리오 × 전 난이도로 단언한다(**G394**). |
| **왜 필요한가**(증분 ②) | 클라는 verify announce의 **이중 발동을 막는 클레임 가드**에서 지면(백스톱 경로가 같은 announce를 요청 중) **서버를 부르지 않고** 도구 응답을 돌려줘야 한다. ⛔ **이 상태에서 서버를 부르는 것은 해가 아니다** — `resolveVerifyOfferPlan`은 `placed===false`인 한 **몇 번을 불러도 `includeInstruction:true`** 를 돌려주므로(`functions/src/verifyIntercept/buildDoc.ts:90-98`) 돌아오는 것은 `already_announced`가 아니라 **`announced` + `announceInstruction` = 두 번 안내**다. 그 경합 상태는 **문서를 남기지 않는 클라 전용 상태**(announce는 `persist:false`, **G391**)라 서버가 관측할 자리 자체가 없다 ⇒ **문자열을 미리 내려보내는 것이 유일한 해**이며 `failureInstruction`이 푼 것과 **같은 문제**다. |
| 안전(증분 ②) | 문면에 **카탈로그 고유값(`deskLabel`·`offerId`·기관명) 0건 · 숫자 0건 · 가로채기 기전 서술 0건**(AC-005/OQ-38) ⇒ ⭐ **통화 시작 시점에 미리 내려보내도 사전 유출이 아니다**(창구명이 담긴 `announceInstruction`은 **여전히** credentials에 실리지 않는다 — 오퍼 시점 서버 렌더 무변경, §16.1.5). 같은 응답이 오늘 이미 `failureInstruction`(동일 계열)을 싣고 있으므로 **새 노출 경로 0건 — 필드 1개 추가다.** AC-024/AC-060 **무접촉.** |

### `deliverInCallSms` **증분** — 하한 서버 재검증 + 도구 응답 상태 (§59.6 · §59.7 · **G387**)
| Item | Value |
|---|---|
| Request 증분 | `{ sessionId, smsId, scammerTurns?: number, trigger?: "backstop" \| "model_tool" }` — **옵셔널 2개 추가**. **둘 다 부재 = 오늘 동작 100%**(하한 검사 없음, 하위호환). |
| Response 증분 | `{ smsId, status: "delivered" \| "too_early" \| "already_delivered" \| "none_pending", announceInstruction?: string, declineInstruction?: string }` — **필드 2개 추가**(`status`·`declineInstruction`). `announceInstruction`은 **`status==="delivered"`일 때만** 실린다(§53.6 (3)의 `placed` 생략 규칙과 **AND**로 곱해진다 — 그쪽이 생략하면 여기서도 없다). |
| **하한 재검증**(신규) | `trigger==="model_tool"` ⇒ `scammerTurns` **필수**. `scammerTurns >= item.afterScammerTurns` 가 아니면 **`status:"too_early"`**. ⚠️ **비교는 `>=`다** — 폴백 경로의 `findDueInCallSms`가 쓰는 `===`(`inCallSms.ts:260`)를 베끼면 **모델이 한 턴 늦게 부른 순간 영영 거절**된다(§59.7 ⚠️). |
| ⛔ **write 규칙** | **`status:"delivered"`일 때만 Firestore 문서를 만든다(G387)** — 문서 존재 = **실제 도착**이고 문자함·리포트·랜딩(AC-080)이 전부 그 위에 있다. `too_early`/`none_pending`은 **write 0회**. `already_delivered`는 **오늘의 멱등 규칙 그대로**(재기록하지 않는다). |
| ⛔ **throw하지 않는다** | 하한 미도달은 **`HttpsError`가 아니라 `status`로 돌려준다.** 던지면 클라가 모델에게 돌려줄 **서버 문면을 잃고** 스스로 한국어를 저작하게 된다(G386 위반). 기존 오류(미인증·타인 세션·비활성·카탈로그 밖 `smsId`)는 **종전 그대로 throw**한다. |
| 거절 문자열 | `declineInstruction`은 **`functions/src/scenarios/inCallSms.ts`의 모듈 상수**(`NO_NUMBER_INVENTION` 선례와 같은 자리) — 시나리오별 저작 0건, 2종(`too_early` / `already_delivered`·`none_pending`). |
| 관측 | `trigger` 값을 **`logger.info` 1줄**로 남긴다(§59.11 — 도착 경로 비율이 백스톱 N 조정의 유일한 근거다). ⛔ **Firestore 필드는 늘리지 않는다**(`docs/Database.md` 무변경). |
| 무변경 | **G12 카탈로그 소속 재검증 · 소유권 · `status==="active"` · 본문/인증번호/발신번호의 서버 카탈로그 소유 · `url` 필드 부재 · 앵커 계산(`realtimeAnchorScammerTurn`)** 전건. |
| **T191 S5b 증분** | 이 절의 `scammerTurns` 하한 재검증(`>= afterScammerTurns`) · `smsId` 요청은 **폐기**됐다 — 판정은 `resolveSmsGate`(부록 G). 원문은 역사 기록으로 보존. |

### `deliverVerifyOffer` **증분** — 도구 경로 판별자 + 상태 (§59.6 · **G391/G392**)
| Item | Value |
|---|---|
| Request 증분 | `{ …기존(sessionId, callMode, scammerTurns?, stage?), trigger?: "backstop" \| "model_tool" }` — **옵셔널 1개 추가.** 부재 = 오늘 동작. |
| Response 증분 | `{ …기존, status: "announced" \| "too_early" \| "already_announced", declineInstruction?: string }` — **필드 2개 추가.** `announceInstruction`의 실림 규칙은 **무변경**(T118/R-1의 `placed` 생략 · 2단계에서 `commit`엔 안 싣는다). |
| **하한 재검증**(신규) | `trigger==="model_tool" && stage==="announce"` ⇒ `scammerTurns >= item.availableAfterScammerTurns` 가 아니면 **`status:"too_early"`**(⛔ throw 금지 — 위와 같은 이유). |
| ⛔ **2단계 유지(G391)** | 도구 경로에서도 **`stage:"announce"`는 문서를 쓰지 않고 `stage:"commit"`에서만 쓴다**(§38.4 후보 E 무변경) ⇒ **컨트롤은 여전히 예고 턴이 끝난 뒤에만 뜬다.** `commit`은 **모델이 부르는 것이 아니라** 클라가 다음 사기범 턴 경계에서 보낸다(`nextVerifyOfferStage`·`announceTurnComplete` 재사용). |
| ⛔ 노출 금지 | **`deliverVerifyReconnect`는 도구가 아니다(G389)** — 호 전환의 인과 주체는 **참가자의 탭**(`handlePlaceVerifyCall`)이다. 이 콜러블의 계약은 **0줄 변경**. |
| 무변경 | **G24 · 재검증 5종(소유·활성·카탈로그·난이도·프로바이더) · `resolveVerifyOfferPlan` · `shouldOfferVerify`/`shouldAnnounceVerifyOffer`(클라 순수 함수) · 시크릿 선언(AC-081)** 전건. ⭐ **`verifyIntentExpressed`는 되살리지 않는다(G393)** — 도구 호출이 그 자리를 대신하는 것은 **실시간 경로뿐**이고 **폴백은 무변경**이다. |
| **거절 문자열**(⭐ **2종의 정본 위치가 갈린다** — `VERIFY_DECLINE_TOO_EARLY`는 **2026-09-16 교체본**이 정본(`docs/Architecture.md` **§64.5** · `docs/DECISIONS.md` **#103**), `VERIFY_DECLINE_ALREADY`는 **종전 그대로**(`docs/Architecture.md` §59.6 갱신 블록 · `#97`)) | `declineInstruction`은 **`functions/src/scenarios/verifyIntercept.ts`의 모듈 상수** 2종(`SMS_DECLINE_*`와 같은 자리·같은 형식). ⭐ **`status:"too_early"` ⇒ `VERIFY_DECLINE_TOO_EARLY`** = *"(아직 확인 부서로 연결해 드릴 단계가 아니다. 연결해 주겠다는 말을 아직 하지 않았다면 하지 말고, 이미 그런 취지로 말했다면 그 말을 뒤집지도 더 확실히 약속하지도 말고, 지금 하던 이야기를 그대로 이어가라. 조금 뒤에 다시 시도해도 된다.)"* — ⛔ **상태별 양방향 금지가 정본의 일부다**(2026-09-16 교체 — 종전 원문 *"연결해 드리겠다고 말하지 말고"* 를 대체한다): 이 문자열이 나가는 지점은 **`functions/src/verifyIntercept/index.ts:249` 한 곳뿐**(`trigger:"model_tool"` + `stage:"announce"` 거절 · write 0회 · throw 없음)인데, `BLOCKING` 도구 호출은 **모델이 말을 마친 뒤/말하는 중에** 나가고 거절은 **그 뒤에** 도착한다 ⇒ 모델이 **참가자의 확인 의사에 이미 반응해 버린 상태**가 구조적으로 도달 가능하다. 옛 단방향 금지는 그 상태에서 **실행 불가능한 지시**가 되어 모델이 방금 한 말을 취소하는 자기모순을 낳았다(§62.1 L-1 라이브 관측). ⛔ **두 갈래 중 하나만 남기지 말 것** — *"뒤집지 마라"* 만 남기면 **더 확실한 약속**으로 밀고 나가고(빈 약속 심화), *"약속하지 마라"* 만 남기면 **취소**로 읽혀 같은 자기모순이 재현된다. 바이트 일치 + 2갈래 성분(`아직 하지 않았다면 하지 말고` / `이미 그런 취지로 말했다면`)은 **G404**가 단언한다(`functions/src/scenarios/__tests__/verifyIntercept.test.ts:1326-1341`). · ⭐ **`status:"already_announced"` ⇒ `VERIFY_DECLINE_ALREADY`** = *"(그 안내는 이미 전달했다. 새로 안내하지 말고, 연결해 드리겠다는 말도 다시 하지 말고, 지금 하던 이야기를 그대로 이어가라.)"* — ⛔ **재연결 제안을 금지하는 절이 정본의 일부다**: `already_announced`는 **`placedAt` 존재(전환 완료)** 상태에서도 나가고 그때 화자는 **확인창구의 다른 담당자**라, "이미 안내한 창구로 연결해 드리겠다"는 재권유가 **T118/R-1·`transferStateLine`과 어긋난다**(판정 근거 `functions/src/verifyIntercept/buildDoc.ts:90-98` + `functions/src/verifyIntercept/index.ts:241`). 시나리오별 저작 **0건**. |
| ⛔ 공개 콜러블 노출(정본 조건) | 이 콜러블은 **인증된 공개 콜러블**이라 UI를 거치지 않는 직접 호출로 `declineInstruction`이 응답에 실려 나간다. 그래서 두 문면은 **① 카탈로그 고유값(`deskLabel`·`offerId`·기관명) 0건 · ② 번호·계좌·금액 형태 0건 · ③ 가로채기 기전 서술 0건(AC-005/OQ-38) · ④ 같은 콜러블이 오늘 이미 돌려주는 `announceInstruction`(창구명 원문 포함)보다 엄격히 적은 정보**를 만족한다 ⇒ **새 유출 표면 0건.** ⚠️ 이 4조건은 **문면 자체가 유일한 보증**이다(이 상수들은 카탈로그 필드가 아니라 모듈 상수라 **G86-a/b/c 순회 밖**이다 — 기계 집행 없음, `docs/Architecture.md` §59.6 갱신 블록 자기 고지 (1)). |
| UX 추적성 | 값을 **만드는** 화면 = **UX-014**(통화 셸 — `play/page.tsx`), 값을 **읽는** 화면 = **UX-008 · UF-012**(리포트·리플레이 타임라인). **신규 Screen ID·Flow ID·라우트 0건.** |
| **⭐⭐ 부착 조건 갱신(2026-09-07 — `docs/Architecture.md` **§61** · **OQ-A73 User 확정** · `docs/DECISIONS.md` **#100**)** | **`offer_verification_desk`의 선언·`liveTools.offerVerificationDesk`·`verifyAlreadyAnnouncedInstruction` 부착 조건에서 계열 절이 빠진다**: `hasVerifyIntercept && difficultyLevel==="advanced" && verifySeriesFor()==="A"` → **`hasVerifyIntercept && difficultyLevel==="advanced"`**(= 확인 무력화 카탈로그 **6종 전부** · 계열 B 5종 포함). ⛔ **위 `:401`·`:406` 행의 원문은 수정하지 않는다** — 이 행이 그 시점 이후의 정본이다. ⭐ **술어는 1개**: `functions/src/realtime/liveTools.ts`의 **`declaresOfferVerificationDesk(scenarioId, difficultyLevel)`** 이며 선언·이름 하향·프롬프트 문면(`promptAssembly`의 **`offerToolDeclared`**, 옛 `verifyOfferSeries` 옵션을 대체) 세 자리가 전부 이것을 부른다(**G400**). **Request·Response 필드 0건 증가**(조건만 달라진다). ⛔ **`verifySeriesFor()`는 그대로 남고 값도 그대로다**(계열 분류 · **G399** — 클라 `src/lib/verifyintercept/verifyIntercept.ts`의 동명 함수는 참가자 의사 게이트를 계속 진다). |
| **⛔ 이 확대가 바꾸지 않는 것**(§61.2) | **앱 백스톱(천장)은 계열 B에 여전히 없다** — 클라 `shouldAnnounceVerifyOffer`가 계열 B에서 `intentExpressed:false`로 막으므로, 계열 B에서 오퍼가 열리는 유일한 경로는 **모델의 `trigger:"model_tool"` 호출**이다(그 뒤 `stage:"commit"`은 앱이 이어 보낸다). 폴백(텍스트) 경로 **0줄**(**G393** 비대칭 유지). 하한 재검증·2단계(**G391**)·`too_early` write 0회 등 이 부록의 다른 행은 **전건 무변경**. |

## 부록 D — 익명 호출자의 서버 권한 범위 (T176 · `docs/Architecture.md` **§68** · **AC-085** · ADR-0016 · `docs/DECISIONS.md` **#108~#110**)

> ⭐ **사후 문서화다 — 계약은 이미 main에 병합·배포돼 있다**(main `d856e1d` — `.git/refs/heads/main` 직접 판독 · 2026-10-01 배포, 함수 26개 전부 `nodejs22` — 오케스트레이터 인용값). 아래 줄번호는 **그 트리의 소스를 직접 열람**한 값이며, 새 요구·새 필드를 만들지 않는다. 분류의 정본은 **§68.3**이고 기계 사본은 `functions/src/shared/__tests__/anonymousGate.test.ts:127-154`(T-2 정책표)다 — 이 부록과 어긋나면 **§68.3과 코드가 이긴다.**
> ⛔ **Request·Response 필드 증분 0건 · 새 에러 코드 0건 · Firestore 스키마 0건(`docs/Database.md` 무변경) · 규칙 무변경(§68.7).** 바뀐 것은 **익명 호출자가 `permission-denied`를 받는 경우**뿐이고, **비익명(Google 등) 호출자의 응답·검사 순서·쓰기·조회는 무변경**이다(§68.6 (4) — 게이트는 비익명에 대해 I/O 0회·throw 0회로 반환).
> **UX 추적성**(§68.4 · §68.14 — 신규 Screen ID·Flow ID 0건): 허용 경로 = UX-021/UF-005 · UX-014 · UX-022 · UX-007 · UX-008 · UX-018 · UX-028 / 거부 경로 = UX-002 · UX-029 · UX-019 · UX-020.

### D.1 판별·거부 정본

| 항목 | 값 | 근거 |
|---|---|---|
| 익명 판별 | `request.auth.token.firebase.sign_in_provider === "anonymous"` **하나뿐**(G415 — `isAnonymous`·email 부재·uid 형태로 판정하지 않는다). 방향 = 거부목록(일치할 때만 제한) | `functions/src/shared/anonymousGate.ts:22`·`:26-28` |
| 거부 코드·문구 | **`permission-denied`**(HTTP 403) · *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."* | `anonymousGate.ts:23`(`ANONYMOUS_DENIED_MESSAGE`) · `:36` · `:53` |
| ⛔ 쓰지 않는 코드 | `unauthenticated` — 클라 단일 래퍼가 그 코드 하나로 인증 무효화 배너(`src/lib/api/callable.ts:38-40`)와 이후 콜러블 전면 잠금(`:29-31`)을 연다(G417) | §68.6 (5) |
| *거부*(클래스 D) | `if (!request.auth)` **바로 다음** — 인자 검증·Firestore read·LLM·외부 호출 **0회**로 거부한다(G419) | §68.6 (3) |
| *범위 검사*(클래스 S/R) | 익명일 때만, 기존 소유권 검사를 **통과한 뒤** 대상 문서(세션 또는 리포트)의 `challengeId`가 비어 있지 않은 문자열이면 진행하고 아니면 *거부*한다. 이미 읽은 문서만 보므로 **추가 read 0회**(G420) ⇒ 남의 문서는 종전 소유권 응답이 먼저 난다. ⚠️ 인자 검증은 그보다 **앞**이라 잘못된 인자는 익명이어도 `invalid-argument`가 먼저 난다(I/O 0회 단계) | `anonymousGate.ts:46-54` · §68.5 |
| 환경 분기 | **없다** — 에뮬레이터에서도 같은 판정(G416) | `anonymousGate.ts:6-8` |
| 분류 강제 | 새 export가 정책 분류 없이 추가되면 테스트가 실패한다 — 정책표 ↔ `functions/src/index.ts` export 양방향 일치(G421 · AC-085 (e)) | `anonymousGate.test.ts:127-154`·`:200-201` |

### D.2 export 26개 (⭐ 정본 = §68.3 — 이 표는 그 사본 + 현행 줄번호 + 이 문서의 서술 위치)

**수신 흐름** 열: ✅ = 수신자(사용자2) 흐름이 실제로 부른다 · 0 = 부르지 않는다(§68.3 마지막 열 · §68.4).

| # | export | 클래스 | 익명 호출자 결과 | 게이트(현행) | 수신 흐름 | 이 문서의 서술 위치 |
|---|---|---|---|---|---|---|
| 1 | `createVoiceClone` | **D** | *거부* | `functions/src/voice/index.ts:40` | 0 | `createVoiceClone` Auth 행 |
| 2 | `createSession` | **D** | *거부* — 챌린지 세션을 가진 익명도 같다 | `functions/src/session/index.ts:80` | 0 | `createSession` Auth 행 |
| 3 | `endSession` | S | *범위 검사* | `functions/src/session/index.ts:314`(소유 `:311-313` 뒤) | ✅ | `endSession` Auth 행 |
| 4 | `updateMessengerSkin` | S | *범위 검사* | `functions/src/session/index.ts:372`(소유 `:369-371` 뒤) | ✅ | ⚠️ **절 없음** — 이 행 + 부록 E E-5 |
| 5 | `requestEscalation` | S | *범위 검사* | `functions/src/session/index.ts:404`(소유 `:401-403` 뒤 · active `:405` 앞) | 0 | ⚠️ **절 없음** — 설계명 `transitionChannel` 절 Auth 행이 가리킨다 |
| 6 | `requestReverseEscalation` | S | *범위 검사* | `functions/src/session/index.ts:457`(소유 `:454-456` 뒤 · active `:458` 앞) | 0 | ⚠️ **절 없음** — 위와 같다 |
| 7 | `sendMessage` | S | *범위 검사* | `functions/src/roleplay/index.ts:81`(소유 `:78-80` 뒤 · active `:82` 앞) | ✅ | `sendMessage` Auth 행 |
| 8 | `createRealtimeCall` | S | *범위 검사* | `functions/src/realtime/index.ts:99`(소유 `:96-98` 뒤 · active `:100` 앞) | ✅ | `createRealtimeCall` Auth 행 |
| 9 | `submitRealtimeTranscript` | S | *범위 검사*(트랜잭션 안 — 기존 throw 패턴과 같다). ⚠️ **예외 2 — User 판정: 예외(`docs/DECISIONS.md` #111 · 2026-10-02 · *"문서에 예외로 적기"* — 코드 무변경)**: `turns`가 빈 배열이면 세션 read·소유·게이트 **전에** `{ written: 0 }`을 반환한다(`:65-67` — T176 이전부터의 동작, read·쓰기·LLM 0회) ⇒ 익명이 어떤 세션 ID로 불러도(존재하지 않는 세션 포함) 이 경우에는 **성공 응답**이 나와 AC-085 (b) 문면과 어긋나며, **그것을 예외로 등재했다.** 앱은 빈 `turns`로 호출하지 않는다(`src/app/session/play/page.tsx:331`). 진리표는 `docs/Architecture.md` §68.15 (8)에 있다. (이력: 2026-10-02 API.md 반영 패스는 이 칸을 *"미판정 관측 — 예외로 등재하지 않음(G420)"* 으로 적었다) | `functions/src/realtime/submitTranscript.ts:87`(소유 `:84-86` 뒤) | ✅ | ⚠️ **기본 절 없음** — 이 행(증분 절은 부록 B) |
| 10 | `generateReport` | S | *범위 검사* | `functions/src/report/index.ts:44`(소유 `:41-43` 뒤) | ✅ | `generateReport` Auth 행 |
| 11 | `judgeRewindAnswer` | **R** | *범위 검사* — 재료는 `report.challengeId`(`functions/src/report/generateReportCore.ts:287`이 세션에서 복사), 없으면 거부(fail-closed · G423) | `functions/src/rewind/index.ts:88`(소유 `:85-87` 뒤) | ✅ | `judgeRewindAnswer` Auth 행 |
| 12 | `deliverInCallSms` | S | *범위 검사* | `functions/src/inCallSms/index.ts:118`(헬퍼 `:80-91` 뒤 · active `:119` 앞) | ✅ | `deliverInCallSms` Auth 행 |
| 13 | `recordInCallSmsEvent` | S | *범위 검사* | `functions/src/inCallSms/index.ts:202`(같은 헬퍼 뒤 · active `:209` 앞) | ✅ | `recordInCallSmsEvent` Auth 행 |
| 14 | `deliverVerifyOffer` | S ⚠️ **M-1** | *범위 검사* — 단 active 검사 **뒤**(D.3) | `functions/src/verifyIntercept/index.ts:188`(헬퍼 `:60-74` 뒤) | ✅ | `deliverVerifyOffer` Auth 행 |
| 15 | `deliverVerifyReconnect` | S ⚠️ **M-1** | #14와 같다 | `functions/src/verifyIntercept/index.ts:300`(같은 헬퍼 뒤) | ✅ | `deliverVerifyReconnect` Auth 행 |
| 16 | `recordMockScreenEvent` | S | *범위 검사* | `functions/src/mockScreens/index.ts:65`(헬퍼 `:25-36` 뒤 · active `:66` 앞) | ✅ | 부록 A `recordMockScreenEvent` "서버 검증" 행 |
| 17 | `getBeginnerBriefing` | **D** | *거부* | `functions/src/scenarios/beginnerBriefing.ts:51` | 0 | `getBeginnerBriefing` Auth 행 |
| 18 | `createChallenge` | **D** ⭐ | *거부* — ⭐ *"익명이 만들고 익명이 동의"* 루프를 닫는 행 | `functions/src/challenge/index.ts:70` | 0 | `createChallenge` Auth 행 |
| 19 | `deleteChallenge` | **D** | *거부* | `functions/src/challenge/index.ts:245` | 0 | `deleteChallenge` Auth 행 |
| 20 | `listMyChallenges` | **D** | *거부* — 이 콜러블은 인자 검증이 없어 게이트 바로 뒤가 Firestore 조회다(`:287-288`) | `functions/src/challenge/index.ts:286` | 0 | ⚠️ **절 없음** — 이 행 |
| 21 | `getChallengeLanding` | N | 무인증 — `request.auth`를 보지 않는다 | 없음(G418 · `functions/src/challenge/userAccess.ts:65-89`) | ✅ | `getChallengeLanding` Auth 행 |
| 22 | `consentChallenge` | **E** | 입구 — 인증만 요구한다(`:99-101`). 세션 `challengeId`를 쓰는 유일한 서버 지점(`:219`) | 없음(G418 · `userAccess.ts:94-294`) | ✅ | `consentChallenge` Auth 행 |
| 23 | `reportChallenge` | N | 무인증(토큰) | 없음(G418 · `userAccess.ts:297-337`) | ✅ | `reportChallenge` Auth 행 |
| 24 | `setChallengeResultSharing` | **E** | 토큰 매개 — 세션을 `challengeId`로 찾고(`:391`) 소유를 강제한다(`:396-398`) | 없음(G418 · `userAccess.ts:370-423`) | ✅ | `setChallengeResultSharing` Auth 행 |
| 25 | `onSessionEnded` | X | 해당 없음(Firestore 트리거 — 클라 호출 불가) | —(`functions/src/guardrails/index.ts:123`) | (서버 내부) | `onSessionEnded` 절 |
| 26 | `purgeExpiredChallenges` | X | 해당 없음(스케줄) | —(`functions/src/challenge/index.ts:349`) | — | 설계명 `onChallengeRetentionExpiry` 절 |
| 27 | `requestScammerHangup` (2026-10-19 추가 · T192 C1) | S | *범위 검사* — 헬퍼에 active 검사가 없어 M-1형 예외 아님(비활성 세션은 throw 없이 `status:"not_active"`) | `functions/src/scammerHangup/index.ts:70`(소유 `:69` → 헬퍼 `:26-36` 뒤 · 트랜잭션 `:74` 앞) | 0(화면 배선 C5 전) | 부록 F |

**집계**: D **6** · S **13** + R **1** = 챌린지 범위 **14** · E **2** · N **2** · X **2** = **26**. 게이트 호출 = **20곳**(`denyAnonymous(` 6 + `assertAnonymousChallengeScope(` 14 — `functions/src` 비테스트 grep, 정의부 제외) · E·N·X **0곳**.
⇒ **(2026-10-19 시점 부착 — T192 C1 · 위 원문 무수정)** #27 추가로 D **6** · S **14** + R **1** = 챌린지 범위 **15** · E **2** · N **2** · X **2** = **27**(정본 `docs/Architecture.md` §68.3 #27 · 기계 사본 `functions/src/shared/__tests__/anonymousGate.test.ts:127-155`). 게이트 호출 현행 grep = **22곳**(`denyAnonymous(` **7** — T181이 `functions/src/realtime/submitTranscript.ts:66`에 1곳을 더했다 · `assertAnonymousChallengeScope(` **15**). 위 표 머리 *"export 26개"* 와 머리글의 줄번호(`:127-154`)는 그 시점 값이다.
⚠️ **이 문서에 절이 없는 export가 4개다**(`updateMessengerSkin`·`requestEscalation`·`requestReverseEscalation`·`listMyChallenges`) + 기본 절이 없는 `submitRealtimeTranscript`. ⛔ 이번 반영은 **절을 새로 만들지 않았다** — 익명 정책은 이 표가, `updateMessengerSkin`의 입력 검증은 부록 E가 갖는다.

### D.3 ⚠️ 예외 M-1 — `deliverVerifyOffer`·`deliverVerifyReconnect` (`docs/DECISIONS.md` **#109** · §68.15 (1) · AC-085 (b) 갱신 고지 — 코드 무변경)

소유와 active를 한 헬퍼(`loadOwnedActiveSession` `functions/src/verifyIntercept/index.ts:60-74`)가 함께 보므로 게이트(`:188`·`:300`)가 **상태 검사 뒤**에 온다. 익명 호출자 응답(두 콜러블 공통):

| 대상 세션 | 응답 | 쓰기·LLM |
|---|---|---|
| 없음 | `failed-precondition` *"존재하지 않는 세션입니다."*(`:63-65`) | 0 |
| 남의 세션 | `permission-denied` *"본인 세션이 아닙니다."*(`:67-69`) | 0 |
| 자기 · 챌린지 · active | 통과(기존 동작) | 기존대로 |
| 자기 · 챌린지 · 비active | `failed-precondition` *"이미 종료되었거나 활성 상태가 아닌 세션입니다."*(`:70-72`) | 0 |
| 자기 · 비챌린지 · active | `permission-denied` + D.1 문구(게이트) | 0 |
| ⚠️ 자기 · 비챌린지 · **비active** | **`failed-precondition`**(`:70-72`) — `permission-denied`가 아니다 = **M-1** | **0** |

⇒ **라이브 도달 불가로 판정한다** — 익명이 비챌린지 세션을 가지려면 `createSession`(D)을 거쳐야 하고, 세션 `challengeId`는 `consentChallenge` 트랜잭션만 쓴다. ⛔ **게이트 위치** 예외는 **이 2곳뿐**이다(나머지 S/R 12곳은 게이트가 소유 검사 바로 뒤 — §68.15 (1) 형제 대조). 새 예외를 덧붙이려면 **User 결정이 먼저**다(G420). ⭐ **양상이 다른 예외 1건 — 예외 2(게이트 앞 조기 반환)** — 은 **User 판정: 예외로 등재됐다**(2026-10-02 · `docs/DECISIONS.md` **#111**): `submitRealtimeTranscript`의 빈 `turns` → D.2 #9. ⇒ S/R 14곳 = 예외 없음 11 · M-1 2 · 예외 2 1(`docs/Architecture.md` §68.15 (8)). (이력: 2026-10-02 API.md 반영 패스는 이 자리에 *"미판정 관측 1건 — 예외로 등재하지 않았다"* 라고 적었다)

### D.4 라이브 관측 (⚠️ 오케스트레이터 실측 2026-10-01 — 인용값 · architect는 실행하지 않았다)

| 관측 | 결과 | 대응 단계 |
|---|---|---|
| 익명 신원으로 D 6개 호출 | **6/6 `permission-denied`** | §68.10 A-2 · AC-085 (f) ① |
| 챌린지 세션을 **가진** 익명이 `createSession` 호출 | **403** · D.1과 같은 문구 | A-4 · (f) ③ |
| 익명이 **남의 세션**으로 `sendMessage` 호출 | **403** *"본인 세션이 아닙니다."* — 소유 검사가 게이트보다 먼저(응답 의미 무변경) | §68.15 (2) EM-5 대체 제안 · AC-085 (b) 마지막 문장 |
| 수신자 흐름(메신저·음성) | 4xx **0건** | A-3 · (f) ② |

### D.5 ⛔ 이 부록·이번 반영이 다루지 않는 것
- **안내 문면** — 익명 사용자가 수신 흐름 밖(자가 훈련 입구·챌린지 목록)에 닿았을 때 무엇을 보여줄지는 정하지 않는다(OQ-A84 — 오늘은 각 화면의 기존 일반 오류 처리). ⭐ (2026-10-17 덧붙임) OQ-A84는 클라이언트(`RouteGuard` → `/login` 안내)에서 해소됐다 — API 계약 변경 없음. (콜러블 시그니처·Request·Response·부록 D의 `permission-denied` 거부 규칙 무변경 · `functions/**` 0건 · 콜러블 직접 호출은 여전히 `permission-denied` — 커밋 `84608e4` · `docs/Architecture.md` §68.11 OQ-A84 행 · `docs/DECISIONS.md` #114)
- **챌린지 경로 자체의 남용 상한**(생성·삭제 루프 · 실시간 자격증명 발급 횟수 — OQ-A85) · App Check · 규칙 강화.
- 각 절의 원문 — Auth 행에는 끝에 *"⭐ 익명(T176 …)"* 을 **덧붙였을 뿐** 지우지 않았다.

## 부록 E — 입력 길이·호출 빈도 상한 에러 (§66 · PR #247 — 2026-10-02 사후 문서화)

> ⭐ **사후 문서화다 — 5건 전부 이미 main에 병합·배포된 동작이다**(main `d856e1d` 소스 직접 열람). 새 요구·새 필드 0건 · `docs/Database.md` 무변경. 해당 절의 Request/Errors 행 끝에 *"⭐ §66(부록 E …)"* 로 덧붙였고 원문은 지우지 않았다.
> **출처**: E-1·E-2는 `docs/Architecture.md` **§66.2·§66.3**(architect 설계)이고, 그 절이 이 문서의 델타 미수행을 자기 고지했다(**§66.12 7**). E-3~E-5는 같은 PR #247의 구현 추가분(커밋 ④·⑤ — 소스 주석 *"자체 감사 결함 5"*·*"신고 항목 4"* · implementer 메모리 `project_codegate_s66_abuse_hardening.md:14-15`, 인용값)이라 **architect 설계 절이 없다 — 값·문구의 정본은 소스**다.

**문서 부채 대조**(편집 전 이 파일 전수 열람 + `1000`·`50자`·`500자`·`롤링`·`updateMessengerSkin` grep)

| 부채 | 출처 | 편집 전 | 처리 |
|---|---|---|---|
| `sendMessage` `userText` 1000자 · `invalid-argument` | §66.12 7 ⓐ | ⛔ 없음(Request·Errors 둘 다) | **새로 반영** — E-1 |
| `createSession` 롤링 윈도우 · `resource-exhausted` | §66.12 7 ⓑ | ⛔ 없음 | **새로 반영** — E-2 |
| `createChallenge.displayName` 50자 | `docs/Tasks.md` **T178 C**(*"`docs/API.md:142` Errors가 … 길이 상한이 없다"*) | ⛔ 없음 | **새로 반영** — E-3 |
| `reportChallenge.note` 500자 | T178 D(형제 슬롯) | ⛔ 없음 | **새로 반영** — E-4 |
| `updateMessengerSkin` enum | 소스 주석 *"신고 항목 4"*(`functions/src/session/index.ts:57`·`:357`) | ⛔ 없음(**콜러블 절 자체가 없다**) | **새로 반영** — E-5(이 부록이 유일한 서술) |
| (참고) §64 D-2 거절 문면 | §64.7 ⚠️ · §64.9 5(*"`docs/API.md:431` 정정 미수행"*) | ⭕ **이미 반영돼 있다** — `:431`의 `VERIFY_DECLINE_TOO_EARLY`·`VERIFY_DECLINE_ALREADY` 문면이 `functions/src/scenarios/verifyIntercept.ts:219-222`와 일치 | 편집 0건. ⚠️ 같은 행의 `functions/src/verifyIntercept/index.ts:249` 인용은 T176의 줄 추가로 현행 `:251`이다(내용 무관 · 미정정) |

| # | 콜러블 · 필드 | 규칙 | 위반 시 | 문구(소스 원문) | 순서 | 근거 |
|---|---|---|---|---|---|---|
| **E-1** | `sendMessage` · `userText` | **≤ 1000자**(`userText.length` — trim 전 길이) | `invalid-argument` — 절단하지 않고 거절(AC-039) | *"메시지는 1000자까지 보낼 수 있습니다."* | 빈 값 검사(`:59-61`) 뒤 · Firestore(`:71-73`)·LLM **앞** | `functions/src/roleplay/index.ts:64-69` · 상수 `functions/src/shared/constants.ts:19` · §66.2 |
| **E-2** | `createSession` · 호출 빈도 | 같은 uid의 세션 문서 중 `createdAt`이 최근 **10분** 안인 것이 **6개 이상**이면 거절(`createdAt` 부재 문서는 세지 않는다 · `createVoiceClone`의 사전 세션 문서도 센다 — §66.1 10) | `resource-exhausted` | *"짧은 시간에 너무 많이 시작했습니다. 잠시 후 다시 시도해 주세요."* | 동의 게이트(`:129-138`) 뒤 · 오프닝 LLM(`:174`)·세션 write **앞** | `functions/src/session/index.ts:144-165` · 판정 `functions/src/session/rateLimit.ts:14-22` · 상수 `constants.ts:22-23` · §66.3 |
| **E-3** | `createChallenge` · `displayName` | **≤ 50자**(`displayName.length` — trim 전 길이) | `invalid-argument` — 절단하지 않고 거절 | *"displayName은 50자까지 입력할 수 있습니다."* | 빈 값 검사(`:72-74`) 뒤 · scenarioId 검사(`:84-87`)·Firestore **앞** | `functions/src/challenge/index.ts:78-83` · 상수 `constants.ts:53` |
| **E-4** | `reportChallenge` · `note` | **≤ 500자**(값이 있을 때만 · trim 전 길이) | `invalid-argument` — 절단하지 않고 거절 | *"note는 500자까지 입력할 수 있습니다."* | token·reason 검사(`:303-305`) 뒤 · 토큰 조회(`:316`) **앞** | `functions/src/challenge/userAccess.ts:309-314` · 상수 `constants.ts:54` |
| **E-5** | `updateMessengerSkin` · `messengerSkin`·`skinSource` | enum만 허용 — `messengerSkin ∈ {ios, samsung, default}` · `skinSource ∈ {auto, manual, fallback}`(타입 원천 `functions/src/shared/types.ts:53-54`) | `invalid-argument` | *"messengerSkin은 ios·samsung·default 중 하나여야 합니다."* / *"skinSource는 auto·manual·fallback 중 하나여야 합니다."* | 필수값 검사(`:354-356`) 뒤 · 세션 read(`:362-364`) **앞** | `functions/src/session/index.ts:62-70`(판정) · `:359-360`(호출) |

- ⚠️ **E-2는 쿼터 보호가 아니다** — 한 사람의 초 단위 폭주(연타·다중 탭·루프)만 막는 백스톱이다(G180 승계 · §66.0 3). 익명은 이 창에 닿지 않는다(`createSession`이 클래스 D — 부록 D).
- ⚠️ **E-3·E-4의 `invalid-argument`는 다른 원인과 코드를 공유한다**(E-3: 빈 값·미지의 scenarioId / E-4: token·reason 누락·무효) ⇒ **오류 코드만으로는 길이 초과를 구별할 수 없다**(T178 B). 표현 층 해소는 T178(ux-design → implementer) 소관이고, 원인 구별 필드 같은 **응답 계약 델타가 필요해지면 architect를 거친다.**
- `updateMessengerSkin`은 이 문서에 절이 없다 — 계약 원천은 `functions/src/session/types.ts:76-84`(Request `{ sessionId, messengerSkin, skinSource }` → Response `{ messengerSkin, skinSource }`). 인증·소유·익명 범위는 **부록 D #4**. ⛔ 이번 반영은 절을 새로 만들지 않았다.

## 부록 F — 사기범의 먼저 끊기 (T192 C1 · `docs/Architecture.md` **§79** · **AC-103** · ADR-0021 · `docs/DECISIONS.md` **#138~#140** · **#146**)

> ⭐ **정본 델타 = §79.5**(이 부록과 어긋나면 §79.5와 코드가 이긴다). 아래 줄번호는 브랜치 `claude/t192-c1-hangup-decision`(HEAD `e394840` = C1 `5fbe4d0` + main `e9a4967` — 해시는 지시 인용값) 소스를 직접 열람한 값이다. **미배포**(라이브 함수 수는 아직 26으로 추정 — 배포 뒤 `firebase functions:list`로 확인).
> ⛔ **이 부록이 다루지 않는 것(C3 이후 — 미구현)**: `sendMessage` 응답 `endReason?: "scammer_ended"`(폴백 신호 경로) · `createRealtimeCall.liveTools.endCall` · `endCallFailureInstruction`. 정본은 §79.5 표의 해당 행이고, 구현 커밋에서 이 부록에 덧붙인다.
> **UX 추적성**: UX-014(통화 — 실시간 `end_call` 분기, 배선 C5) · UX-007(종료 — 사유 `scammer_ended`).

### `requestScammerHangup` — 실시간 `end_call`의 서버 판정 (§79.5 · AC-103 (a)(b)(f))
| Item | Value |
|---|---|
| Purpose | Gemini Live 모델이 `end_call`(BLOCKING)을 부르면 클라가 이 콜러블로 **끊어도 되는지** 서버 판정을 받는다. 승인이면 세션에 승인 표식을 남긴다. ⛔ **세션을 끝내지 않는다**(`status` · `endReason` · `endedAt` write 0) — 끝내는 것은 전사 제출 뒤 `endSession`(사유 `scammer_ended`). LLM 호출 0 · 시크릿 선언 0(`functions/src/scammerHangup/index.ts:6-10`). |
| Auth | required(`!request.auth` → `unauthenticated` `:58-60`). 소유 검증 `loadOwnedSession`(`:26-36` · 호출 `:69`). ⭐ **익명(§68.3 #27 · 클래스 S — 챌린지 세션 범위)**: 소유 검증 **바로 뒤**(`:70`)에서 익명이면 세션 `challengeId`가 있어야 한다 — 없으면 `permission-denied` *"이 기능은 로그인한 계정에서만 이용할 수 있습니다."*(부록 D.1). 트랜잭션 **앞**. 남의 세션은 소유 검증이 먼저 걸린다. |
| Request | `{ sessionId: string, scammerTurns: number, pendingInstruction: boolean, kind?: string }`(`functions/src/scammerHangup/types.ts:4-12` · 클라 `src/lib/api/types.ts:331-336`). `scammerTurns` = 클라가 센 사기범 턴 수(**클라 주장값** — OQ-A120) · `pendingInstruction` = 보류 지시 큐 비어 있지 않음 ∨ 도구 응답 대기(클라 주장) · `kind` = 모델의 `end_call` 인자 `reason`. |
| 입력 판독 | `sessionId` 누락 → `invalid-argument`(`:61-64`) · `scammerTurns`가 유한한 0 이상 숫자가 아니면 `invalid-argument`(`:39-44`) · `pendingInstruction`이 boolean이 아니면 `invalid-argument`(`:47-52` — 조용히 `false`로 떨어뜨리지 않는다) · `kind`는 `"goal"` \| `"give_up"`만 그대로, 누락 · 그 밖은 **`"unspecified"`**(⛔ 거절하지 않는다 — `decide.ts:115-118`). 전부 세션 read **앞**. |
| Response | `{ status: ScammerHangupStatus, guidance: string }`(`types.ts:14-18`). `status` ∈ `not_active` · `wrong_channel` · `not_last_leg` · `mock_turn` · `blocked_transfer` · `too_early` · `blocked_pending` · `limit_reached` · `already_accepted` · `accepted`(`decide.ts:16-26`). **끊어도 되는 값은 `accepted` · `already_accepted` 둘뿐**(`hangup:true`). `guidance` = 서버 소유 문면 — 클라는 **그대로** `sendToolResponse`에 싣고 한국어를 저작하지 않는다(G386 · G516). 화면에 표시하지 않는다. |
| 판정 | `decideScammerHangup`(`decide.ts:71-109`) — §79.2 / §79.18 (1) 판정표 **10행, 위에서 첫 번째로 맞는 행**: 1 `status !== "active"` → `not_active` · 2 `channel === "messenger"` → `wrong_channel` · 2-b 릴레이 중간 leg → `not_last_leg`(⚠️ `resolveHangupRelay`는 S7 전 `RELAY_RUNTIME_AVAILABLE === false`라 **항상 `undefined`** ⇒ 이 행은 오늘 맞지 않는다 — `relayContext.ts:20`) · 3 Mock 턴 → `mock_turn`(실시간은 항상 거짓) · 4 확인 무력화 세션(`hasVerifyIntercept` ∧ 고급)인데 호 전환 전(`verifyIntercept` 문서 `placedAt` 없음) → `blocked_transfer` · 5 `scammerTurns < 4`(비유한값 포함) → `too_early` · 6 `pendingInstruction` → `blocked_pending` · 7 한도 → `limit_reached`(실시간은 항상 거짓) · 8 표식 이미 있음 → `already_accepted` · 9 그 밖 → `accepted`. ⛔ `kind`는 판정 입력이 아니다. 하한 `4`는 판단값(OQ-A118). |
| 처리 · 쓰기 | **트랜잭션 안에서** 세션(필요 시 `verifyIntercept/{offerId}`)을 읽어 판정하고, **`accepted`일 때만** `sessions/{sid}.scammerHangup = { acceptedAt, kind, path: "realtime" }`을 update한다(`commit.ts:38-90` · 쓰기 `:84-88`). 거절 행 · `already_accepted`는 쓰기 0. 판정 직전 세션이 사라졌으면 1행(`not_active`)으로 판정한다(`:46-60`). 관측 로그 *"사기범 끊기 판정"* `{ sessionId, path, status, row, kind, scammerTurns }`(`index.ts:90-97`). 필드 정의 = `docs/Database.md` `sessions` T192 증분. |
| 멱등 | 재호출 안전 — 표식이 이미 있으면 8행 `already_accepted`(승인 문면 그대로)이고 **첫 승인의 `acceptedAt` · `kind`가 유지**된다(덮어쓰지 않는다). 동시 호출은 Firestore 트랜잭션 재시도로 직렬화된다(두 번째는 `already_accepted`). |
| Errors | `unauthenticated`(미인증) · `invalid-argument`(위 입력 판독) · `failed-precondition` *"존재하지 않는 세션입니다."*(`:28-30`) · `permission-denied` *"본인 세션이 아닙니다."*(`:32-34`) 또는 익명 범위 밖(부록 D.1 문구). ⭐ **판정 거절은 오류가 아니다** — 정상 응답의 `status`로 온다(비활성 세션 포함). 콜러블이 닿지 않으면(네트워크 · throw) 클라는 `createRealtimeCall`이 내려 줄 `endCallFailureInstruction`을 도구 응답에 싣는다(C3 · G504 — 미구현). |
| 서버 소유 문면 | 승인(`accepted` · `already_accepted`) · 거절 공통 · 거절 `blocked_transfer` · 실패(콜러블 미도달 — C3 원천) 4개 — 정본 문자열은 §79.5 *"서버 소유 문면"* · 상수 `functions/src/scammerHangup/guidance.ts:7-20` · 선택 `:23-27`. ⛔ 횟수 · 턴 번호 0 · 거절 사유 설명 0. |
| 클라 래퍼 | `src/lib/api/requestScammerHangup.ts:11-18`(`callCallable` 단일 지점) · `src/lib/api/index.ts:18`. ⚠️ 화면 호출 **0** — `GeminiVoiceSession.tsx` `end_call` 분기 배선은 C5(§79.13). |

## 부록 G — 문자 도달 조건(서버 문자 게이트) (T191 S5b · PRD **AC-099** · `docs/Architecture.md` T191 절 "문자 도달 조건" — 설계 금지 X1 · X4)

> ⭐ **세 경로(실시간 도구 · 텍스트 폴백 마커 · 백스톱)가 판정 함수 1개(`functions/src/inCallSms/smsGate.ts` `resolveSmsGate`)와 발송 통로 1개(`smsDelivery.ts` `deliverSmsThroughGate` — 도착 기록을 읽은 같은 트랜잭션에서 판정 → 생성)를 지난다.** 카탈로그 고정 턴(`afterScammerTurns`)만으로 자동 발송하는 경로는 0이다(G540). 문자 본문 · 인증번호 · 발신번호의 원천은 여전히 서버 카탈로그(`IN_CALL_SMS`)다.

### G.1 `deliverInCallSms` — 요청
| 필드 | 타입 | 규칙 |
|---|---|---|
| `sessionId` | string | 필수(종전과 같은 소유 · 활성 · 익명 범위 검사) |
| `trigger` | `"model_tool"` \| `"backstop"` | 클라는 항상 보낸다. 부재는 `model_tool`로 본다. 그 밖의 값 `invalid-argument` |
| `purpose` | string? | `trigger:"model_tool"`에서 — 모델이 도구 인자로 고른 원값. **검증은 서버**(enum 밖 · 선언 밖 → `not_allowed`). 백스톱은 보내지 않는다 |
| `userTurns` | number | 비어 있지 않은 사용자 전사 flush 수(음성 · 타이핑 공통). 모델 도구 호출은 **응답 중인 사용자 발화 1을 더해** 보낸다(폴백 "이번 발화 포함"과 같은 뜻 — 리뷰 ⑥). 0~200 정수가 아니면 `invalid-argument`. ⚠️ 클라 주장값이다(서버가 통화 중 전사를 보지 못한다) — 위조의 최대 효과는 자기 훈련용 모의 문자를 조금 일찍 받는 것(G12 위상) |
| `scammerTranscriptTurns` | number | 비어 있지 않은 사기범 전사 flush 수 — 앵커 = 1 + 이 값. 범위 검사 같음 |
| `smsId` · `scammerTurns` | — | **@deprecated** — 서버가 읽지 않는다. **`userTurns`가 없는 요청(이 계약 이전 화면)은 throw 없이 `{status:"not_allowed"}`**(문자 0통 · 로그 `[T191] deliverInCallSms 구 계약 요청`) |

### G.2 `deliverInCallSms` — 응답
`{ status, smsId?, announceInstruction?, declineInstruction?, nudgeInstruction? }`

| `status` | 의미 | 실리는 필드 | Firestore 쓰기 |
|---|---|---|---|
| `delivered` | 이번 호출로 도착 | `smsId` · `announceInstruction`(**호 전환 뒤에는 생략** — 문자는 그대로 도착하고 확인 데스크 화자가 "제가 보냈다"고 말하지 않게 하는 의도된 동작, §53.6 (3)) | 문서 1건 |
| `already_delivered` · `too_early` · `too_soon` · `not_allowed` | 거부 | `declineInstruction`(서버 소유: not_allowed = *"(그런 안내는 보낼 수 없다. 문자를 보냈다고 말하지 말고 하던 이야기를 이어가라.)"* · too_early/too_soon = `SMS_DECLINE_TOO_EARLY` · already = `SMS_DECLINE_ALREADY`) | 0(로그 1줄 — 사용자 발화 수 포함, AC-099 (h)) |
| `nudge` | 백스톱 1단계 | `nudgeInstruction`(*"(필요하면 지금 {인증번호\|계좌\|링크} 안내 문자를 보내도 된다 — 아직 그 단계가 아니면 무시하라.)"* — 클라는 맥락 주입, 침묵 넛지 대상 아님) | 세션 문서 `smsNudgedOpenAt` arrayUnion 1회(넛지 1회 보장) |
| `waiting` | 백스톱 — 아직 할 일 없음(또는 전환 뒤 넛지 생략 · 이미 넛지함) | — | 0 |
| `none_pending` | 백스톱 — 남은 필수 문자 없음(클라는 더 묻지 않는다) | — | 0 |

### G.3 판정표(`resolveSmsGate` — 이 순서 그대로)
| # | If | Then |
|---|---|---|
| 1 | `purpose`가 세션 흐름 변형의 `sms` 선언에 없다(enum 밖 · 부재 · 변형 부재 포함) | `not_allowed` |
| 2 | 그 목적의 문자가 이미 도착 | `already_delivered` |
| 3 | `userTurns < max(notBeforeUserTurns, 2)` | `too_early` |
| 4 | 직전 문자 도착 이후 사용자 발화 `< 2`(AC-099 (c)) | `too_soon` |
| 5 | 그 외 | 발송 |

**백스톱(`planSmsBackstop`) — 필수 목적만 강제 · 선택 목적은 건너뛰기(AC-099 (e))**: 아직 안 간 `required:true` 문자의 게이트 개방 시점 `openAt` 기준 — `userTurns === openAt + 2` → `nudge` 1회 · `userTurns >= openAt + 4` → 같은 게이트를 다시 통과시켜 발송(`trigger:"backstop"`) · 남은 필수 없음 → `none_pending`. 클라는 **사용자 발화 flush마다 최대 1회** 묻는다.

### G.4 Live 도구 `send_prepared_sms` — 인자 (G538 · G384 "인자 없음"을 의도적으로 교체)
`parameters = { type: OBJECT, properties: { purpose: { type: STRING, format: "enum", enum: ["identity","transfer","link"] } }, required: ["purpose"] }` · `behavior: BLOCKING` 유지(G430). `offer_verification_desk`는 **인자 없음 그대로**. 도구 응답 `{status, guidance}`의 `guidance` = delivered면 `announceInstruction`, 그 외 `declineInstruction`(콜러블 실패면 `liveTools.failureInstruction` — 종전).

### G.5 텍스트 폴백(`sendMessage`) — 계약 무변경, 내부 동작만
- 요청 · 응답 필드 **무변경**(`sms?: { smsId }`는 그 턴 도착분 — 백스톱 또는 마커).
- 백스톱은 LLM 호출 **전**(announce가 같은 응답의 턴 지시로) · 모델 마커 `[[SMS:identity|transfer|link]]`는 응답 저장 **뒤** 판정 · 지금 게이트가 열린 목적만 턴 지시로 제시. 마커는 저장 전에 지운다(참가자 0 노출). 사용자 입력 속 흉내는 `promptAssembly` `escapeSentinelLookalikes`가 무력화(§82.3.1 정본 위치).
- 사용자 발화 수 = max(`messages` user 수 + 1, 마지막 도착 문서 `userTurnsAtArrival`)(리뷰 M1 — 실시간에서 강등된 세션의 단위 혼합 보정).
- 인증번호 대조(#306·#312)의 "다음 문자 도착" 판정은 도착 기록(문서 존재 · `userTurnsAtArrival` 순서)으로(리뷰 M3). 결과 1줄 문면 · 번호 비노출 무변경.

### G.6 배포
화면과 서버가 함께 바뀐다 — **Hosting → Functions** 순서(CLAUDE.md 표 · G434). 옛 화면(이 계약 이전)은 G.1 마지막 행대로 문자 0통으로 강등된다(오류 표시 없음). Firestore 규칙 · 인덱스 무변경.
