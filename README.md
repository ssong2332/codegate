# 금융사기 예방 훈련

AI 사기범과 실제 전화·문자처럼 대화하며 보이스피싱·메신저피싱을 **미리 당해 보는** 훈련 웹앱이다.
사람들은 사기를 지식으로는 알아도 실제 상황의 압박(권위·긴급·공포·가족애)을 겪어 본 적이 없어 막상 당한다.
약화된 실전 공격에 안전하게 노출시키고 "어디서·언제 속았는지" 짚어 주는 예방접종(inoculation)형 서비스다.

- 라이브: https://voicefishing-ff47f.web.app (Google 로그인, **만 14세 이상**)
- 요구사항 정본: [docs/PRD.md](docs/PRD.md) · 설계 정본: [docs/Architecture.md](docs/Architecture.md)
- 작업 규칙 · 검증된 명령 원문: [CLAUDE.md](CLAUDE.md)

## 주요 기능 (배포됨)

| 기능 | 내용 |
|---|---|
| 실시간 음성 통화 훈련 | 걸려 오는 전화를 받으면 AI 사기범이 실시간 음성으로 대화한다. 화면은 실제 휴대폰 수신·통화 화면처럼 보인다. 통화 상한 20분 |
| 시나리오 | 기관 사칭 · 카드사 사칭 · 대출 빙자 · 환급금 · 택배/통관 · 검찰 수사 협조 · 은행 보안 인증 · 자산 보호 안내 · 납치 협박 · 평판 협박 · 가족 사고(딥보이스) · 손주 사칭. 메신저: 자녀 사칭(카카오형) · 지인 대출(카카오형) · 택배/지원금 스미싱(문자형). 난이도 초급·중급·고급 |
| 다통화 연쇄 사칭(고급) | 한 훈련 안에서 전화가 여러 번 이어진다(예: 감독기관 → 수사관). 통화마다 다른 인물·목소리 |
| 통화 중 문자 · 앱 안 화면 | 통화 도중 인증번호·링크 문자가 오고, 링크를 누르면 가짜 기관·이체·상품권·출금 예약 등 **앱 안 훈련 화면**이 열린다. 입력값은 어디에도 전송되지 않는다. 대출·금 환전 같은 **서비스 밖 행동은 유도하지 않는다** |
| 참가자 상황 반영 | 통화 중 밝힌 나이·신분·통장 유무 등을 다음 통화·문자에 반영한다. 만 14세 미만으로 읽히면 사기범이 포기하고 훈련이 끝난다 |
| 메신저피싱 훈련 | 카카오톡형·문자형 대화로 접근하고, 의심하면 전화로 넘어오는 에스컬레이션을 재현한다 |
| 취약점 리포트 | 대화가 끝나면 몇 초 시점에 어떤 수법에 속았는지 짚어 주고, 대화를 되짚는 다시보기 해설을 준다 |
| 지인 챌린지(딥보이스) | 내 목소리를 복제해 지인에게 딥보이스 사기 체험을 보낸다. 사전 동의·정체 공개·음성 유출 차단이 전제다. 목소리 프로필(저장 7일/30일 선택, 최대 3개) · 링크 만료 3일 |
| 내 정보 `/me` | 목소리 프로필 · 보낸 챌린지 관리 |

## 진행 중 · 기획 단계 (아직 배포되지 않음)

| 항목 | 상태 | 문서 |
|---|---|---|
| 매일 반복학습 · 첫 방문 완주(1분 판별 문항, 주간 횟수 표시 등) | 기획 초안 · 결정 일부 확정, 구현 전 | [docs/research/retention-and-completion-plan-2026-12.md](docs/research/retention-and-completion-plan-2026-12.md) |
| 출시 전 법 · 접근성 · 위험 점검(18항목) | 1단계 점검표만 완료. 처리방침·약관은 초안 표시 상태이며 법률 검토 전 | [docs/research/site-compliance-audit-2026-12.md](docs/research/site-compliance-audit-2026-12.md) |

## 안전 · 개인정보 원칙

| 원칙 | 내용 |
|---|---|
| 훈련은 서비스 안에서 | 실제 은행·대출·금 환전·실제 전화 걸기를 유도하지 않는다. 모든 체험은 앱 안 가상 화면에서 끝난다 |
| 연령 | 만 14세 미만 이용 불가. 온보딩 연령 확인 + 통화 중 미만으로 읽히면 즉시 종료 + 리포트 상단 안내 |
| 가상 이름 | 민간·세부 기관은 "OO은행" 같은 가상 명칭. 공공기관의 일반 명칭만 실제 이름을 쓴다 |
| 정체 공개 | 세션 중에는 '모의' 표식을 두지 않고, 시작 전 고지와 세션 후 정체 공개로 안전을 보장한다 |
| 프롬프트 비공개 | 사기범 프롬프트는 서버에서만 조립되고 브라우저로 내려가지 않는다(ADR-0004) |
| 보존 기간 | 통화 녹음: 훈련 종료 시 삭제 · 챌린지 링크 3일 · 복제 음성 3일 · 목소리 프로필 7일/30일 · 계정·훈련 기록·리포트는 현재 자동 삭제 기한 없음(삭제는 문의 요청). 근거: `src/lib/legal/legalContent.ts` |
| 비밀값 | 키·토큰은 `.env`/Secret Manager에만 둔다. 저장소·로그·리포트에 기록하지 않는다 |

## 동작 방식

```
브라우저(Next.js 정적 페이지)
  ├─ 실시간 음성: Gemini Live(gemini-3.8-live) — 서버가 프롬프트를 고정한 단기 토큰만 발급
  ├─ 사기범 대사(텍스트): Cloud Functions → claude-haiku-5-5 → gemini-3.5-flash-lite → Groq → 규칙 기반 목업
  ├─ 그 밖의 텍스트: gemini-3.1-flash-lite → gemini-3.5-flash-lite → Groq → 목업
  ├─ 음성 합성: Cloud TTS Chirp 3 HD · ElevenLabs(프리미엄 목소리) · 복제 통화는 Modal GPT-SoVITS
  └─ 저장·인증: Firebase Auth(Google·익명) / Firestore / Storage
결과 리포트: 대화 전사를 서버에서 규칙 기반으로 판정(functions/src/report/)
```

## 기술 스택

| 영역 | 사용 |
|---|---|
| 클라이언트 | Next.js 16(App Router, 정적 export) · React 19 · TypeScript · Tailwind 4 |
| 서버 | Firebase Cloud Functions 2nd gen(Node 22) · Firestore · Storage · Auth · Hosting |
| AI | Gemini Live · Claude · Gemini · Groq · ElevenLabs · GPT-SoVITS(Modal, `services/gsv`) |
| 디자인 토큰 | `src/lib/design/siteTokens.ts`가 원천, `src/app/globals.css`가 같은 값을 노출 |

## 폴더 구조

| 경로 | 내용 |
|---|---|
| `src/app` | 라우트(홈 · 시나리오 선택 · 세션 · 리포트 · 챌린지 · 내 정보 · 약관/처리방침 등) |
| `src/components` · `src/lib` | 화면 컴포넌트 · 클라이언트 로직(통화 · 가짜 앱 화면 · 법적 문구 등) |
| `functions/src` | Cloud Functions: `scenarios` · `roleplay` · `realtime` · `callLegs` · `inCallSms` · `report` · `challenge` · `session` · `voice` · `llm` · `guardrails` |
| `services/gsv` | 복제 목소리 합성 서비스(Modal, Python) |
| `scripts` | 프로브 · 점검 스크립트(실 키를 쓰는 것은 매번 승인 필요) |
| `docs` | PRD · Architecture · API · Database · DECISIONS · research 등 |

## 시작하기

### 1. 사전 준비
- Node.js 22(로컬 시험은 루트 22.6+ · functions 21+) · `npm install -g firebase-tools` · Java(OpenJDK 11+, Firestore/Storage 에뮬레이터용)
- 로컬 개발에는 실제 Firebase 프로젝트가 필요 없다(에뮬레이터 사용). 실제 배포·로그인 데모 때만 프로젝트를 연결한다.

### 2. 설치
```
npm install
cd functions && npm install && cd ..
```
⛔ `npm --prefix functions install` 금지 — 이 형태에서만 `functions/package.json`에 잘못된 로컬 의존성이 주입된다(T130). 항상 `cd functions && npm install`.

### 3. 환경 변수
두 개의 `.env`를 쓴다(클라 공개값 / 서버 비밀값을 섞지 않는다). 자리표시 값 전체는 각 `.env.example`을 따른다.
```
cp .env.example .env                       # 클라이언트(NEXT_PUBLIC_FIREBASE_* 6개)
cp functions/.env.example functions/.env   # 서버
```
로컬 에뮬레이터만 쓸 때는 `NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-test` 같은 `demo-` 값과 형식만 맞는 더미 API 키면 된다. 실제 키가 필요한 항목은 아래 "환경 변수 상세"를 본다. 시크릿 키는 `functions/.secret.local`(로컬) 또는 `firebase functions:secrets:set <NAME>`(운영)에만 두고 `functions/.env`에는 두지 않는다(배포가 400으로 실패한다).

### 4. 개발 실행
```
firebase emulators:start   # Auth(9099)/Firestore(8080)/Storage(9199)/Functions(5001)
npm run dev                # Next.js 개발 서버
```
개발 모드에서는 클라이언트가 자동으로 에뮬레이터에 연결된다(`src/lib/firebase/emulator.ts`). 에뮬레이터는 기동 시점의 `functions/lib`만 읽으므로, 다시 빌드한 뒤에는 `npm --prefix functions run emu:check`로 최신 여부를 확인하고 낡았으면 재기동한다. LLM 키가 없으면 규칙 기반 목업으로 강등되어 키 없이도 전체 흐름을 볼 수 있다.

### 5. 시험 · 빌드 · 린트 (CLAUDE.md "Verified Commands" 원문)

| 목적 | 명령 |
|---|---|
| functions 빌드 | `npm --prefix functions run build` |
| functions 시험 | `npm --prefix functions test` |
| 루트 시험 | `npm test` |
| 루트 빌드 | `npm run build` (`.env`가 있어야 정적 생성이 통과한다) |
| 린트 | `npm --prefix functions run lint` · `npm run lint` |

⚠️ `npx tsc` 등 npm 스크립트를 거치지 않는 직접 실행 금지(낡은 컴파일 산출물이 시험 수치를 오염시킨다). ⚠️ 같은 체크아웃에서 `npm test`를 동시에 두 번 이상 돌리지 않는다(`lib/`를 서로 지워 가짜 실패가 난다).

### 6. 배포 (실제 배포 시점에만)
```
firebase login && firebase use --add        # 최초 1회: 프로젝트 연결(.firebaserc)
npm run build && npm run verify:build       # 운영 값(.env.production)으로 빌드 · 검증
firebase deploy --only hosting --project voicefishing-ff47f
firebase deploy --only functions            # 전체 배포. Firestore 쿼리/인덱스가 바뀌면 firebase deploy --only firestore:indexes 별도 실행
```
- ⛔ 운영 빌드에는 메인 체크아웃의 **`.env.production`만** 쓴다. 에뮬레이터용 `.env`(`demo-test`)로 빌드·배포하면 라이브 로그인이 깨진다. 배포 직전 `grep -rl demo-test out | wc -l` = 0을 확인하고, 복사한 env 파일은 배포 뒤 지운다.
- 화면과 서버가 함께 바뀐 변경은 **Hosting → Functions** 순서로 배포한다.
- Functions 배포 discovery 타임아웃이 반복되면 `FUNCTIONS_DISCOVERY_TIMEOUT=120`을 붙여 재시도한다.
- Anonymous Provider는 익명 게이트가 들어간 Functions를 전체 배포한 **뒤에** 켠다(`docs/Architecture.md` §68).

## 환경 변수 상세

### 클라이언트 — 루트 `.env` (git-ignored)
`NEXT_PUBLIC_FIREBASE_API_KEY` · `_AUTH_DOMAIN` · `_PROJECT_ID` · `_STORAGE_BUCKET` · `_MESSAGING_SENDER_ID` · `_APP_ID`. Firebase Web SDK 공개 설정값이며 접근 제어는 `firestore.rules`/`storage.rules`가 담당한다.

### 서버 — `functions/.env` (git-ignored, 클라 번들에 절대 포함 금지)
| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | **무료** 실시간 음성 통화(Gemini Live, generic 3종) + **텍스트 대화(사기범 역할극) LLM**(DECISIONS #29) — 아래 설명 참조 |
| `GEMINI_API_KEY2` | (선택) 1번 키가 일일 할당량을 소진했을 때 넘어갈 **2번 키** — 아래 "키 순환" 참조. ⚠️ **반드시 다른 GCP 프로젝트의 키여야 한다** |
| `GROQ_API_KEY` | (선택) 텍스트 대사 생성 **3차 예비**(Groq `openai/gpt-oss-120b`) — 아래 "3차 예비 Groq" 참조. 키는 **하나만**. 로컬은 `functions/.secret.local` 권장 |
| `CLAUDE_API_KEY` | (선택) **사기범 대사 1차** LLM(Claude `claude-haiku-5-5`) — 아래 "사기범 대사 1차 Claude" 참조. 없으면 사기범 대사도 Gemini 체인. 로컬은 `functions/.secret.local` 권장 |
| `ELEVENLABS_API_KEY` | ElevenLabs Instant Voice Cloning + TTS + Agents(실시간 통화) API 키 |
| `ELEVENLABS_AGENT_IDS` | 실시간 음성 통화용 `scenarioId:agentId` 매핑(쉼표 구분) — 아래 설명 참조 |
| `GSV_ENDPOINT_URL` | (선택) 복제 목소리 통화 합성 서비스 주소(Modal GPT-SoVITS · `https://…modal.run`, 끝 `/` 없이) — 아래 "복제 목소리 통화" 참조. 비우면 종전 동작 |
| `GSV_TOKEN_KEY` | (선택) 합성 서비스 토큰 키(32바이트 base64). Modal Secret `gsv-token`과 같은 값. 운영은 `firebase functions:secrets:set GSV_TOKEN_KEY` — ⛔ 선언된 시크릿이라 **배포 전에 값이 있어야 한다** |
| `SPEECH_TTS_URL` | (선택) 일반 통화 목소리를 Cloud TTS Chirp 3 HD로 합성하는 `speechTts` 함수의 공개 주소(`https://…/speechTts`). 비우면 종전 Live 음성. 켜려면 운영 프로젝트에 **Cloud Text-to-Speech API 사용 설정 + 결제 연결**이 필요하다(Functions 서비스 계정으로 호출 · 새 시크릿 없음 — 토큰은 `GSV_TOKEN_KEY` 재사용). 비용 감시: 콘솔 월 예산 알림. 설계 `docs/research/gemini-tts-call-voice-design-2026-12-01.md` |
| (설정 아님) 프리미엄 목소리 — ElevenLabs | 새 환경 변수 0. 켜는 법: ① `ELEVENLABS_API_KEY`를 Secret Manager에 등록(`firebase functions:secrets:set ELEVENLABS_API_KEY` — `functions/.env`에 두면 배포 400) · `speechTts`가 이제 이 시크릿을 선언한다 ② voice_id는 `functions/src/voice/elevenLabsVoices.ts`(성별 후보 풀 — 남 3 "codegate-남-수사관" · Charlie · Eric / 여 4 "codegate-여-상담원" · Sarah · Alice · Jessica = 목소리 디자인 계정 소유 + premade · 세션마다 회전 · 다통화 인물끼리 안 겹침 · 2026-12-01 확인 · **무료 요금제만**이라 Voice Library 공유 목소리는 402로 못 씀) — 목록이 비면 늘 기본 목소리 ③ 유료 사용자는 Firestore 콘솔에서 `users/{uid}`에 `voicePremium: true`(boolean)를 직접 넣는다(클라는 못 씀) ④ ElevenLabs 대시보드에서 사용량 상한 · 알림(GCP 예산 알림에 안 잡힘). 서버 상한(무료 요금제 월 10,000크레딧 ≈ 20,000자 추정 기준): 통화당 3,000자 · uid당 하루 3,000자 · 계정 한도 소진(401 · 402 · 429)이면 그 통화부터 Chirp + 10분간 ElevenLabs 시도 0(`users/{uid}/usage/{yyyymmdd}`). 실패하면 Chirp로 이어감. 설계 `docs/research/elevenlabs-premium-voice-design-2026-12-01.md`(PR #667) |
| `LLM_API_KEY` | 사기범 역할극/리포트 생성용 LLM API 키 |
| `LLM_PROVIDER` | `claude` 또는 `gemini` (DECISIONS #11 어댑터 선택) |
| `FALLBACK_VOICE_ID` | 클론/합성 타임아웃 시 폴백용 사전 준비 voiceId(OQ-U3, DECISIONS #9) |
| `DEV_ROUTE_OVERRIDE` | 개발 단계 루트 강제 지정 — `true`면 시나리오 화면 주소에 `?route=fv-xxxx`를 붙여 그 루트로 세션을 만든다(그 시나리오 · 난이도 후보에 있을 때만 · 아니면 무시 + 경고 로그 `flow_variant_force_ignored`). 적용된 세션은 문서에 `routeOverride: "forced"`, 로그에 `flow_variant_forced`. `?route=off`로 해제. 기본 `false`. ⛔ **출시 전 반드시 `false`로 되돌릴 것** |
| `LIVE_NATIVE_VOICE_TEST` | 시험용 — `남성들;여성들;변형들` 세 칸(예: `ko-kr-csagent-8;ko-kr-techagent-7;fv-h3vn`)으로 넣으면 셋째 칸에 적은 변형의 일반 통화만 `gemini-4-live` 자체 음성으로 말한다(Chirp 합성 끔 · 목소리 id는 `functions/.env.example` 고른 목록). 칸이 빠진 값(옛 두 칸 값 포함) · 꼴이 다른 값 · 목록 밖 변형 = 꺼짐. 실통화로 확인한 변형만 적는다. 검찰 수사관(fv-h3vn) 통화는 이때만 전용 지시문(`functions/src/scenarios/characters/sc-k7p2.native.ts`)을 쓴다. 기본 빈 값 = 꺼짐. ⛔ **운영에서 켜지 말 것** — 소리를 0.5초 늦춰 자막 가드로 검사한 뒤 내보내지만, 소리와 글의 짝은 추정이라 막지 못하는 말이 있을 수 있다(실통화 귀 확인 전) 셋째 칸에 `fv-d6rg`가 있으면 기관 사칭 중급은 `fv-hktx` 대신 그 변형을 배정한다. |
| `FALLBACK_VOICE_MALE_ID` · `FALLBACK_VOICE_FEMALE_ID` | 성별별 폴백 voiceId(`functions/.env.example` 참조) |

새 환경변수를 도입할 때는 해당 `.env.example`과 이 표를 함께 갱신한다(CLAUDE.md 규칙).

#### 복제 목소리 통화 (GPT-SoVITS · Modal — `docs/Architecture.md` §143)

지인에게 보내기(챌린지)의 복제 목소리 통화는 Gemini Live의 출력 자막을 Modal GPU(T4)의 GPT-SoVITS로 합성해 재생한다.
1. 키 만들기: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
2. Modal Secret: `python -m modal secret create gsv-token GSV_TOKEN_KEY=<위 값>`
3. 서비스 배포(사용자 PC의 Modal 토큰): `python -m modal deploy services/gsv/app.py` → 출력된 `…-web.modal.run` 주소를 `GSV_ENDPOINT_URL`에
4. Functions: `firebase functions:secrets:set GSV_TOKEN_KEY` · `functions/.env`의 `GSV_ENDPOINT_URL`
5. Functions 실행 서비스 계정에 **서비스 계정 토큰 생성자**(`iam.serviceAccounts.signBlob`) 권한 — 참조 클립 서명 URL을 만든다

참조 클립은 Storage `voices/{voiceId}/`에만 두고 세션 종료 · 챌린지 폐기 때 지운다. Modal 쪽은 메모리 · 임시 파일만 쓴다(§143.7).
합성 서비스 단위 시험: `python -m unittest discover -s services/gsv` · `python -m unittest discover -s services/voxcpm`

**VoxCPM2 합성 서비스(`services/voxcpm`, 2026-12-30부터 운영)** — 위 GPT-SoVITS와 통신 방식이 같아 `GSV_ENDPOINT_URL`만 바꾸면 된다(토큰 키 · Modal Secret 그대로, GPU는 L4). 배포: `python -m modal deploy services/voxcpm/app.py`. ⚠️ 녹음 화면의 대본은 이 서비스 기준이다 — 옛 GPT-SoVITS 서비스는 새 대본 녹음을 받아들이지 않으므로, 되돌리려면 화면(Hosting)도 함께 되돌린다.

#### 실시간 음성 통화 설정

훈련 통화는 **speech-to-speech 실시간 대화**로 동작한다. 두 경로가 있고, 서버가 시나리오에 따라
자동으로 고른다(`functions/src/realtime/provider.ts`):

| 경로 | 비용 | 본인 목소리 클론 | 적용 시나리오 |
|---|---|---|---|
| **Gemini Live** | 무료 티어 가능 | ❌ 고정 프리셋 음성만 | generic 3종(기관사칭·대출·환급금) |
| **ElevenLabs Agents** | 유료 | ✅ 가능 | 전체(clone 2종은 이 경로에서만 성립) |

Gemini Live 경로의 모델은 `gemini-3.8-live`다(`functions/src/realtime/geminiProvider.ts`의 `GEMINI_LIVE_MODEL`,
2026-10-17 전환 — 이전 `gemini-2.5-flash-native-audio-preview-12-2025`는 2026-11-17 종료 예정). 근거와 주의점은
`docs/Architecture.md` §71 · ADR-0017에 있다. ⚠️ 이 상수만 바꾸지 말 것 — 도구 선언의 `behavior: BLOCKING`과
클라 보류 큐(`src/lib/realtime/clientTurnQueue.ts`)가 함께 있어야 한다. 배포는 Hosting → Functions 순서다.

- **지연 로그**: 실시간 통화 중 브라우저 콘솔에 `[gemini-latency]` 줄이 남는다(production 포함). 모델 턴마다
  "앵커(발화 끝·보낸 텍스트) → 첫 오디오" ms와 도구 대기 ms를 숫자로만 적고, 통화 시작 때 준비 구간(setup) 1줄,
  끝날 때 요약 1줄을 남긴다. 실기기는 원격 디버깅(Android `chrome://inspect` · iOS Safari)으로 읽는다.
- **기본 음량**: AI 음성은 게인 0.6으로 재생된다(`src/lib/realtime/outputGain.ts` — 실기기 확인 전 잠정값).

둘 다 없으면 텍스트 폴백으로 자동 강등되고 그 사실이 화면에 표시된다. 즉 키 없이도 전체 흐름을
개발·시연할 수 있다.

##### 무료로 시작하기 (`GEMINI_API_KEY`)

1. [aistudio.google.com](https://aistudio.google.com)에서 API 키 발급(카드 등록 불필요)
2. `functions/.env`에 `GEMINI_API_KEY=발급받은_키` 추가 후 에뮬레이터 재시작

**이 키 하나가 두 가지 경로를 동시에 활성화한다(DECISIONS #29):**
- generic 시나리오 3종(기관사칭·대출·환급금)의 실시간 음성 통화(Gemini Live, 고정 프리셋 음성만).
- **모든 시나리오**(보이스·메신저 공통)의 텍스트 대화(`sendMessage`/`createSession`) — `functions/src/llm/index.ts`의 `getLlmClient()`가 이 키가 있으면 규칙 기반 목업 대신 실제 Gemini로 사기범 캐릭터를 생성한다. 텍스트 생성은 음성과 별도 모델(`GEMINI_TEXT_MODEL` 상수 = 고정 버전 `gemini-3.1-flash-lite`, `functions/src/llm/geminiClient.ts`)을 쓰고 고정 프리셋 음성 제약이 없다 — 클론 시나리오의 채팅/에스컬레이션 전 텍스트 구간도 이 경로를 탄다. ⚠️ 부동 별칭(`gemini-flash-latest` 등)으로 되돌리지 말 것 — 과거 그 별칭이 조용히 재매핑되면서 텍스트 대화가 100% Mock으로 강등되는 장애를 낸 적이 있다(T98/T117, `docs/CHANGELOG.md` 참조). `geminiClient.test.ts`가 `latest`·`preview` 포함 금지를 회귀 게이트로 고정하고 있다. (2026-09-05 갱신 — 이전 값 `gemini-3.6-flash`는 **모델 자체의 서빙 지연**으로 최소 요청조차 47초가 걸려 텍스트 경로가 다시 100% Mock 강등됐다. 교체 근거 프로브 표는 `geminiClient.ts`의 상수 주석에 있다.)

키가 없으면 음성은 텍스트 폴백으로, 텍스트 대화는 규칙 기반 목업(`MockLlmClient`)으로 강등된다 —
즉 키 없이도 전체 흐름을 개발·시연할 수 있다. 시스템 프롬프트는 서버가 조립·고정해서 전달하므로
(음성: `liveConnectConstraints`로 단기 토큰에 고정, 텍스트: 서버 조립 후 클라로 전송한 적 없음)
브라우저로 내려가지 않고, 클라이언트가 모델·프롬프트·도구를 바꿔치기할 수도 없다(ADR-0004).
실 Gemini가 실패(안전필터 차단·타임아웃 등)해도 그 턴만 조용히 목업으로 강등되고 대화는 끊기지
않는다(`completeWithFallback`, `functions/src/llm/index.ts`).

> ⚠️ 무료 티어는 대화 내용이 구글 모델 학습에 사용된다. 실제 사용자를 대상으로 배포할 때는
> 유료 티어(학습 미사용)로 올릴 것.

##### 일일 할당량 소진 시 키 순환 (`GEMINI_API_KEY2` …)

무료 티어는 **모델·프로젝트당 하루 20호출**이라 훈련 1~2회차만 돌려도 그날의 텍스트 대화가 전부
목업으로 강등된다. 키를 **순서 있는 목록**으로 두면, 1번 키가 **일일 429**를 돌려줄 때 서버가
자동으로 다음 키로 넘어가 계속 진행한다(`functions/src/llm/rotatingClient.ts`).

1. 두 번째 키를 발급한다. ⛔ **반드시 다른 GCP 프로젝트에서 발급해야 한다** — 같은 프로젝트의
   키는 할당량을 공유하므로 순환이 아무 효과가 없는데, **코드는 그것을 감지할 방법이 없다**
   (429가 오기 전까지 두 키를 구분할 수 없다). **운영 규칙으로만 보장된다.**
2. `functions/.env`에 `GEMINI_API_KEY2=발급받은_키`를 추가하고 에뮬레이터를 재시작한다.
3. 3번째 이후 키가 필요하면 `functions/src/shared/config.ts`의 `GEMINI_KEY_SECRETS` 배열에
   슬롯을 한 줄 추가한다(핸들러는 한 곳도 고치지 않는다 — 배열을 스프레드하기 때문이다).
   ⛔ 1번 키를 `GEMINI_API_KEY1`로 개명하지 말 것(배포 시크릿·문서가 기존 이름에 묶여 있다).

**슬롯 이름 규약**: `GEMINI_API_KEY`(1번, 이름 불변) · `GEMINI_API_KEY2` · `GEMINI_API_KEY3` …
값이 없는 슬롯은 조용히 건너뛴다 — **2번 키가 없는 환경의 동작은 키 순환 도입 전과 동일하다.**

넘기는 조건은 **일일 소진(`quotaId`에 `PerDay`)뿐**이다. **분당 제한(`PerMinute`)에는 키를 바꾸지
않는다** — 분당 제한은 같은 키가 잠시 뒤 회복되므로, 거기서 넘기면 멀쩡한 키의 하루치를 조기에
태운다. 분류가 불확실하면(`unknown`) **키를 바꾸지 않는 쪽**이 기본값이다.

> ⚠️ **이것은 할당량 문제의 해결이 아니라 완충이다.** 1일 수요는 약 26호출이고 키 1개의 캡이
> 20이라, 키 2개(캡 40)로도 여유는 14회분뿐이다. 회차를 늘리면 다시 모자란다.

##### 3차 예비 Groq (`GROQ_API_KEY`, 2026-10-18 · `docs/Architecture.md` §75)

텍스트 대사 생성 순서는 **1차 `gemini-3.1-flash-lite` → 2차 `gemini-3.5-flash-lite`(503일 때) → 3차 Groq
`openai/gpt-oss-120b`** 다(`functions/src/llm/groqFallback.ts`·`groqClient.ts`). 실시간 음성(Gemini Live)은 바뀌지 않는다.

- **넘어가는 조건**: Gemini 쪽 최종 오류가 429·5xx이거나, Gemini 단계가 시간 상한을 넘겼을 때만 넘어간다.
  4xx 입력 오류·안전 차단·네트워크 오류에서는 넘어가지 않고 기존처럼 목업으로 강등한다.
- **시간 예산**: 전체 상한(일반 턴 10초 · 첫 턴 20초)은 그대로다. 키가 있으면 Gemini 단계가 3초를 남기고
  끝나야 한다(7초 · 17초). 넘기면 Gemini 요청을 취소하고 Groq를 1회 부른다.
- **개인정보**: 보내기 전에 대화의 이름·생년월일을 가명으로 바꾸고, 전화·주민번호·계좌는 기존 마스킹을
  한 번 더 적용한다. 응답에 가명이 나오면 원래 값으로 되돌려 보여 준다.
- **설정**: [console.groq.com/keys](https://console.groq.com/keys)에서 키를 발급해 `functions/.secret.local`에
  `GROQ_API_KEY=...`를 넣고 에뮬레이터를 재시작한다. 배포 전에는 `firebase functions:secrets:set GROQ_API_KEY`가
  **먼저** 필요하다. 등록하지 않고 배포하면 배포 분석 단계가 값을 요구하며 멈춘다. 키가 없으면 3차만 꺼지고
  `Groq 3차 예비 비활성 — GROQ_API_KEY 없음` 로그가 1줄 남는다.
- **확인**: `sendMessage LLM 응답 단계` 로그의 `servedBy`(`gemini-primary` · `gemini-fallback` · `groq` · `mock`)로
  라이브에서 어느 단계가 응답했는지 본다.

> ⚠️ **한도**: 이 모델의 한도는 분당 30회 · 하루 1,000회 · **분당 8,000토큰** · 하루 20만 토큰이다
> ([공식 한도표](https://console.groq.com/docs/rate-limits) + 이 키의 응답 헤더 실측. 조직 단위로 적용된다).
> 이 서비스의 요청 1건은 약 3,500~4,200토큰이라(2026-10-18 실측) **실제로는 분당 1~2건 · 하루 약 50건**까지만
> 처리된다. 넘치면 Groq가 429를 돌려주고 그 턴은 목업으로 강등된다. Gemini가 오래 장애일 때의 대체재가 아니라
> 짧은 순간 장애를 메우는 완충이다.

##### 사기범 대사 1차 Claude (`CLAUDE_API_KEY`, 2026-10-22 · `docs/Architecture.md` §107)

사기범 대사(메신저 답장 · 오프닝 첫마디)는 **1차 `claude-haiku-5-5` → 2차 `gemini-3.5-flash-lite` → 3차 Groq → 목업** 순서다
(`functions/src/llm/claudeClient.ts` · `claudeFallback.ts`). 되감기 판정처럼 용도가 다른 호출은 위 Gemini 체인 그대로다.

- **넘어가는 조건**: Claude가 실패하면(오류 종류 무관) · 거절하면 · 쓸 수 없는 대사를 내면 · 5초(첫 턴 15초) 안에 끝나지 않으면 2차로 1회 넘어간다.
- **시간 예산**: 전체 상한(10초 · 20초)은 그대로다. Claude 5초 → Gemini 2차에 2초 이상 → Groq 3초.
- **개인정보**: Groq와 같이 이름·생년월일을 가명으로 바꿔 보내고 응답에서 되돌린다.
- **비용**(§111): 1차를 Sonnet 5.5에서 Haiku 5.5로 내렸다. 실측 세션당 약 $0.0099(약 11호출 · 호출당 입력 약 8,000~9,700토큰 — 한국어라 추정의 약 1.7~2배) — 하루 50세션(월 1,500세션)이면 월 약 $15(Sonnet은 약 $298). 단가: 입력 $0.10 · 출력 $0.50 / MTok(프롬프트 10만 토큰 이하).
- **설정**: 로컬은 `functions/.secret.local`에 `CLAUDE_API_KEY=...`. 배포 전에는 `firebase functions:secrets:set CLAUDE_API_KEY`가
  **먼저** 필요하다(등록하지 않고 배포하면 배포 분석 단계가 값을 요구하며 멈춘다). 키가 없으면
  `Claude 1차 비활성 — CLAUDE_API_KEY 없음` 로그 1줄과 함께 사기범 대사도 Gemini 체인을 쓴다.
- **확인**: `sendMessage LLM 응답 단계` 로그의 `servedBy`가 `claude-primary`면 1차가 답한 것이다.

> 어느 키로 넘어갔는지는 **서버 로그에만** 남는다(`geminiKeySlot`·`geminiKeyIndex`·`quotaClass`).
> ⛔ 키 값은 로그·응답·리포트 어디에도 기록하지 않는다.

##### 본인 목소리 클론까지 (`ELEVENLABS_AGENT_IDS`)

clone 시나리오(가족 납치·손주 사칭)는 참가자 본인 목소리로 걸려오는 것이 핵심이라 ElevenLabs가
필요하다. 저지연 한국어 대화를 위해 에이전트 설정에서 `language=ko`와 저지연 모델(Flash 계열)을
선택하고, Security 탭에서 `voice_id`·`language` 오버라이드를 허용한다(허용하지 않으면 클론
목소리가 반영되지 않는다).

시나리오별로 에이전트를 하나씩 만들고 매핑을 넣는다:

```
ELEVENLABS_AGENT_IDS=family-accident-deepvoice:agent_xxx,tax-refund-scam:agent_yyy
```

**페르소나 프롬프트는 에이전트 쪽에 저장한다**(ADR-0004). ElevenLabs 오버라이드는 클라이언트가
보내는 값이라, 프롬프트를 오버라이드로 넘기면 브라우저에 민감 프롬프트가 노출되기 때문이다.
서버는 서명 URL만 발급하고, 클라가 보내는 오버라이드는 민감하지 않은 `voice_id`/`language`뿐이다.
각 에이전트에 넣을 프롬프트 원문은 `functions/src/scenarios/*.prompt.ts`를
`roleplay/promptAssembly.buildSystemPrompt()`로 조립해 그대로 붙여넣는다(손으로 다시 쓰면
드리프트가 난다).

새 환경변수를 도입할 때는 해당 `.env.example`과 이 표를 함께 갱신한다(CLAUDE.md 규칙).

## 문서

| 문서 | 내용 |
|---|---|
| [AGENTS.md](AGENTS.md) | 에이전트 계약(입출력 · 소유 · 우선순위) |
| [docs/PRD.md](docs/PRD.md) | 요구사항 · MVP 범위 |
| [docs/UX.md](docs/UX.md) | 화면 목록 · 상호작용 |
| [docs/Architecture.md](docs/Architecture.md) | 시스템 설계 |
| [docs/API.md](docs/API.md) | Cloud Functions 콜러블 계약 |
| [docs/Database.md](docs/Database.md) | Firestore/Storage 스키마 · 보안 규칙 |
| [docs/Tasks.md](docs/Tasks.md) | 구현 작업 · 상태 |
| [docs/CodingRules.md](docs/CodingRules.md) · [docs/GitWorkflow.md](docs/GitWorkflow.md) · [docs/DefinitionOfDone.md](docs/DefinitionOfDone.md) | 코딩 · Git · 완료 기준 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 결정 기록(상세는 docs/adr/) |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 변경 이력 |
| [docs/research](docs/research) | 조사 · 기획 · 점검 문서 |
