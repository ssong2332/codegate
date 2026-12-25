# CLAUDE.md — Project Rules
## Project Startup Behavior

When a session opens without a task, don't ask a generic question. Search `docs/Tasks.md` (over 1 MB, so don't read it whole) for the highest-priority incomplete task and recommend that one.

---

## Environment Variables

### Secrets Management

- Never hardcode API keys, passwords, tokens, database credentials, or any other secrets in source code.
- Store all sensitive configuration in a `.env` file.
- Commit only `.env.example` with placeholder values.
- Ensure `.env` is listed in `.gitignore` and is never committed.
- When introducing a new environment variable, update both `.env.example` and the README configuration section.
- If required environment variables are missing, clearly inform the user instead of guessing or using placeholder secrets.
- Never print or expose secret values in logs, documentation, examples, generated code, or commit messages.

### Configuration

Before generating code:

- Check whether the required environment variables already exist.
- If a required variable is missing, instruct the user to add it to `.env` and update `.env.example`.
- Never invent API keys, tokens, passwords, secrets, or credentials.
- Use sensible placeholder names such as `YOUR_API_KEY`, `YOUR_SECRET`, or `DATABASE_URL` in examples.

---

## Documentation Maintenance

When introducing a new dependency, configuration option, environment variable, or setup step:

- Update `README.md` accordingly.
- Keep installation and configuration instructions synchronized with the current project state.
- Ensure new contributors can set up the project using only the README and `.env.example`.
## Prohibitions (override all other rules)
- No success reports without evidence (file:line, log, number).
- No unrequested modifications, refactoring, or deletions.
- No silent workarounds — report the blocker and get approval first.
- No guesses stated as facts — mark them as estimates and say how to verify.

## Project Overview
- Name: 금융사기 예방 훈련 (`fraud-vaccine-web`)
- Goal: AI 사기범과 실제 전화·문자처럼 대화하며 보이스피싱·메신저피싱을 미리 당해 보는 훈련 웹앱
- Stack: Next.js 16(App Router, 정적 export) · React 19 · TypeScript · Tailwind 4 / Firebase Functions 2nd gen(Node 22) · Firestore · Storage · Auth · Hosting (AI 공급자는 README.md "기술 스택")

## Verified Commands
Record a command verbatim after its first success and reuse it without modification; if it has to change, state what and why first. Keep one row per command: its latest result and the hazards that still apply. When a command runs again, replace the result in its row instead of adding to it. Results up to 2026-12-24 are in `docs/VerificationLog.md`; newer ones belong in the PR that produced them.

> ⚠️ **npm 스크립트를 거치지 않고 직접 명령을 치지 말 것.** `npx tsc` 같은 직접 실행은
> `functions/lib`의 스테일 컴파일 산출물을 지우는 단계를 건너뛰어 **테스트 수치를 조용히 오염시킨다**
> (T101 / `docs/Architecture.md` §20.7 (1) — 실측으로 확인된 유일한 잔여 구멍이며 이 표가 그 완화 수단이다).
> 이 오염으로 2026-07-26~27 세션에서 **테스트 수 오보가 3회** 발생했다.

> ⛔ **`npm --prefix <dir> install` 을 쓰지 말 것.** 이 형태에서만 `package.json`에
> `"fraud-vaccine-web": "file:.."` 의존성이 주입된다 — **T130에서 원인이 확정됐다**
> (`npm --prefix functions install` **3/3 오염** vs `cd functions && npm install` **0/3** ·
> 루트 `npm install` **0/3**). 저장소 밖 워크트리에서도 나므로 조상 디렉터리 문제가 아니다.
> ⇒ **필요하면 `cd functions && npm install`** 로 쓴다.
> ⚠️ 위 표의 `--prefix` 명령들(`test`·`run build`·`run lint`)은 **오염시키지 않는다**(실측) —
> **`install` 형태만** 문제다. `.githooks/pre-commit` 트립와이어가 오염된 커밋을 거부하지만,
> **`--no-verify`·`core.hooksPath` 미설정으로 뚫린다**(T130 잔여 한계).

> ⛔ **같은 체크아웃에서 `npm test` / `npm --prefix functions test` 를 동시에 두 번 이상 돌리지 말 것.**
> 이 스크립트는 매번 `clean-lib` → `tsc` 를 하므로, **한 실행이 `lib/`를 지우는 동안 다른 실행이 그것을 읽어**
> `MODULE_NOT_FOUND` 가 무더기로 난다 — **테스트 파일 자체가 실행 중 사라진다.**
> 2026-07-29 실측: 동시 실행 시 **437 tests / 13 fail**(제품 결함 아님) vs 단독 실행 **616 / 0**.
> ⇒ **동시에 검증할 때는 에이전트마다 격리 워크트리를 강제**하라(지시문으로 *"워크트리를 만들어라"* 라고
> 쓰는 것만으로는 안 막힌다 — 실제로 안 만들고 메인에서 돌린 사례가 있다).

| Purpose | Command | Latest result and standing hazards |
|---|---|---|
| Build (functions) | `npm --prefix functions run build` | 2026-07-27 |
| Test (functions) | `npm --prefix functions test` | 2026-12-25 — 3054 pass / 0 fail / 0 skip. 설치는 `cd functions && npm install`. ⚠️ 루트 `npm ci`와 겹쳐 돌리면 TS2688이 난다. ⚠️ 여유 메모리가 모자라면 실행이 중간에 강제 종료된다 — 시작 전에 확인한다(기록된 기준은 2026-12-14에 3GB, 2026-12-21에 1.5GB · 4.05GB에서 시작해 죽은 적도 있다). ⛔ `node_modules`를 접합(junction)한 워크트리는 접합을 먼저 끊고 지운다 — `git worktree remove --force`가 접합을 따라가 원본 `functions/node_modules`까지 지웠다. |
| Test (root) | `npm test` | 2026-12-25 — 2015 pass / 0 fail / 1 skip(skip = `out/` 없음). 설치는 루트 `npm ci`. `functions/lib`가 없으면 realism-score 11건이 실행되지 않아 건수가 줄어든다. 새 시험 파일은 `scripts/test-files.json`에 등록한다 — 빠지면 `src/lib/testRegistration.test.ts`가 실패한다. 실행 로그는 세션마다 다른 경로에 남긴다(다른 세션이 덮어쓴 적이 있다). |
| Build (root) | `npm run build` | 2026-12-24 — 통과(정적 생성 38/38). ⚠️ `.env`가 없는 트리에서는 정적 생성 단계에서 `auth/invalid-api-key`로 실패한다(코드 결함 아님) — `cp .env.example .env.local` 자리표시 값으로 빌드하고, 확인 뒤 `.env.local` · `out` · `.next`를 지운다. ⛔ 자리표시 값으로 만든 산출물은 배포 금지. ⚠️ 지운 라우트의 `.next/dev` 타입 파일이 남아 타입 검사가 실패하면 `.next`를 지우고 다시 빌드한다. `next.config.ts`의 `experimental.useTypeScriptCli: false`는 빼지 않는다 — 없으면 시험 파일 타입 오류로 실패한다. |
| Lint (functions) | `npm --prefix functions run lint` | 2026-12-25 — 통과 |
| Lint (root) | `npm run lint` | 2026-12-25 — 오류 0 · 경고 1(`scripts/live-turn-probe.mjs`) |
| Test (GSV 합성 서비스 · Python) | `python -m unittest discover -s services/gsv` | 2026-12-01 — 19 tests OK(말 속도 1.15 복구 = #660 되돌림 · 데워진 서버 대화 통화 v9 1.0 첫 소리 중앙값 1.25초 → 같은 방식으로 1.15 재측정 · 앞선 '1.15가 느리다'는 막 켜진 서버 첫 문장과 비교한 잘못된 결론) · 2026-12-01 — 19 tests OK(말 속도 1.15 되돌림 = speed_factor 인자 제거 · `git diff 70210ebc -- services/gsv/app.py` 빈 출력 · 시험 `test_no_speed_factor`(speed_factor 없음 단언)로 교체 · 역검증 = #655 app.py로 되돌리면 1 fail · 사유 = 실통화 첫 소리 중앙값 1.3 → 2.43초(6발화) · Modal 배포는 오케스트레이터) · 2026-11-30 — 19 tests OK(말 속도 `SPEED_FACTOR` 1.15 +1 · 라이브러리 `TTS.py` 6d51ffce에서 `speed_factor` 인자 확인 · 역검증 = 수정 전 app.py 1 fail · Modal 실측 0) · 2026-11-30 — 18 tests OK(라이브러리 print 끄기 +2 · Modal 실측 앱 로그 한글 줄 0 — 끄기 전 실측 앱 190~750줄) · 2026-11-26 — 16 tests OK(§143.22 판정표 BS +3 · 역검증 = main app.py BS 배선 1 fail) · 2026-11-26 — 13 tests OK(§143.21 판정표 B +2 · 역검증 = 수정 전 app.py 2/2 fail) · 2026-11-26 — 11 tests OK(§143.20 판정표 G 기본 생성 설정 = 조합 C · +2 · 역검증 = 수정 전 textguard 2/3 fail(통과 1 = app.py 배선 행)) · 2026-11-26 — 9 tests OK(§143.19 gen_params 허용 범위 +1) · 2026-11-26 — 8 tests OK(§143 · 토큰 Node 벡터 · 참조 고르기 · 글자 상한 · Modal 영속 저장 0 · GPU · 네트워크 0) |
| Probe (복제 합성 서비스 · Modal 실 과금) | `GSV_BENCH_KEY=<서비스와 같은 32바이트 base64 키> PYTHONUTF8=1 python services/gsv/bench_client.py <엔드포인트 https://…modal.run> <참조 녹음 wav(합성 음성만 — 실제 사람 녹음 금지)> <출력 폴더>` (저장소 루트에서 실행하면 import 실패 — `services/gsv`에서 `python bench_client.py …`) · 억양 시험 = 끝에 `sweep`(조합 4 · 받아쓰기 CER) | 2026-11-26 — sweep 1세션(데워진 컨테이너 warm 24.5초 · 조합 A ~ D · 메인 승인 "1세션 · 약 $0.05") · 2026-11-26 — M1 데워진 T4 1세션(첫 소리 평균 1.76초 · RTF 0.687 · ws 준비 2.82초 · prepare 7.6초) · M3 콜드 스타트 1세션 · 메인 승인 "M1~M3 3세션 · 약 $0.3". ⛔ 실 과금 — 매번 승인. 참조는 Windows Heami TTS(`PromptBuilder` ko-KR · 대본 11줄) |
| Probe (복제 통화 Live 자막 지연 · 실 키) | `node scripts/live-mic-probe.mjs --secret "C:/Projects/codegate/functions/.secret.local" --key-var GEMINI_API_KEY2 --clips <Heami 16kHz 클립 폴더> --out <폴더> --tag m2 --scenario family-accident-deepvoice --leg none` → 이벤트 `outText`(자막 도착 시각) | 2026-11-26 — 1세션 · 429 0회(§143 M2 · 5발화 모두 응답 · 클립 끝 → 첫 자막 조각 0.57~0.67초). ⛔ 실 키 과금 — 매번 승인 |
| Clean (functions) | `npm --prefix functions run clean` | 2026-07-27 — 멱등 |
| Deploy dry-run (functions) | `firebase deploy --only functions --dry-run` | 2026-09-30 — `Dry run complete!` (main `d96c0e4`). ⚠️ **`functions/.env`가 있는 트리에서만 통과한다**(없으면 defineString 파라미터 누락으로 실패). ⚠️ 새 빌드 직후 첫 실행이 `User code failed to load ... Timeout after 10000`(discovery 10초)으로 자주 실패하고 같은 명령 재시도로 통과한다 — **2회 연속** 실패할 때만 `FUNCTIONS_DISCOVERY_TIMEOUT=30` 설정(OQ-A83, DECISIONS #107) |
| Deploy (functions, 일부) | `firebase deploy --only functions:<이름1>,functions:<이름2>` | 2026-09-30 — `functions:getBeginnerBriefing` 카나리 성공(T147). discovery 타임아웃 주의는 위와 같다 |
| Deploy (functions, 전체) | `firebase deploy --only functions` | 2026-09-30 — 26개 성공, 전부 `nodejs22`(T147). 2026-10-01 — 26/26 업데이트 재확인(T176, 1회차 discovery 타임아웃 → 재실행 성공). ⛔ 익명 게이트(T176)처럼 **여러 함수가 함께 바뀌어야 안전한 변경은 일부 배포 금지**(§68.10). ⛔ **Firestore 쿼리(`where`/`orderBy` 조합)가 바뀐 배포는 아래 인덱스 배포를 별도로 반드시 실행할 것**(§66 배포 직후 `createSession` 전체 장애의 원인) · 2026-10-17 — 26/26 `Successful update operation` · `Deploy complete!`(T186, main `a9cca63`, **새로 `cd functions && npm install`한 격리 워크트리**). ⚠️ 이 환경에서는 discovery 타임아웃이 10초·10초·30초(`FUNCTIONS_DISCOVERY_TIMEOUT=30`) 연속 3회 실패했고 **`FUNCTIONS_DISCOVERY_TIMEOUT=120 firebase deploy --only functions`로 성공**했다. 로컬 재현: `functions.yaml` 응답 15초 → 재측정 8초(첫 로드만 느림 — 원인은 새 `node_modules`의 콜드 로드로 추정, 미확정) · 2026-10-18 — `Deploy complete!`(main `733b9da`, 메인 체크아웃). ⛔ **`defineSecret`으로 선언한 키(예: `GROQ_API_KEY`)가 `functions/.env`에도 있으면 배포가 함수별로 `Secret environment variable overlaps non secret environment variable`(400)로 실패하고 일부 함수만 갱신된 섞인 상태가 된다**(26개 중 11개 실패 실측) — 시크릿 키는 `functions/.secret.local`에만 둘 것 (PR #307에서 옮김) |
| Deploy (hosting) | `npm run build` 후 `firebase deploy --only hosting` | 2026-10-17 — `release complete` · `Deploy complete!`(main `d1f7e26`, 메인 체크아웃 — `.env` 필요). ⚠️ **화면과 서버가 함께 바뀐 변경(예: 3.8 Live 전환 #280)은 Hosting → Functions 순서로 둘 다 배포할 것** — 2026-10-17 Functions만 먼저 배포돼(07:53 UTC) 새 서버 + 옛 화면 조합이 Hosting 재배포 전까지 라이브에 있었다. 마지막 Hosting 배포 시각 확인: `firebase hosting:channel:list` |
| Deploy (Firestore indexes) | `firebase deploy --only firestore:indexes` | §66 긴급 복구 때 성공(인수인계 기록). 라이브 인덱스 확인은 `firebase firestore:indexes` — 2026-09-30 선언 3 = 라이브 3 |
| Deploy (hosting) | `firebase deploy --only hosting --project voicefishing-ff47f` | 2026-10-17 — `Deploy complete!`(T185, 브랜치 `fix/T185-anonymous-route-exit` = main `086287a` + 수정). ⚠️ 직전에 `npm run build`(운영 값 = `.env.production`) → `npm run verify:build` 통과 산출물(`out/`)이어야 한다. 복사한 env 파일은 배포 뒤 지운다(아래 ⛔ 참고) · 2026-10-17 — `release complete` · `Deploy complete!`(T186, main `a9cca63`). ⛔ **메인 체크아웃의 `.env`는 에뮬레이터용(`demo-test`)이다 — 복사하지 말 것.** 운영 빌드는 메인 체크아웃의 **`.env.production`만** 워크트리로 복사하고, `.next`·`out`을 지운 뒤 빌드한다(같은 날 `.env`로 빌드·배포해 라이브 로그인이 약 40분 장애 — 상위 세션 보고). 배포 직전 `grep -rho 'projectId:"[^"]*"' out/_next/static \| sort -u` = `voicefishing-ff47f` 하나 · `grep -rl demo-test out \| wc -l` = 0 확인. 라이브 확인은 `?nocache=1`(HTML `max-age=3600`) |
| Runtime check (live) | `firebase functions:list` | 2026-09-30 — 26개, Runtime 열로 `nodejs22` 확인 |
| Probe (시나리오 소요 시간 · 실 키) | `npm --prefix functions run build` 후 `node scripts/duration-probe.mjs --secret <메인 체크아웃 functions/.secret.local> --key-var GEMINI_API_KEY2 --out <스크래치 폴더> --only <id:level,...> --tag <흐름>` (§98 옵션: `--variant fv-xxxx` 변형 고정 · `--responder refuse-coin` 코인 단계 거절 · §101: `--responder site` 문자 사이트 단계 진행) | 2026-10-21 — 15세션 · 429 0회(§99 — 검찰 11 · 인증번호 4, 이번 요청 범위로 사전 승인 15세션 이내) · 2026-10-21 — 16세션 · 429 0회(§98 — 이번 요청 범위로 사전 승인, 20세션 이내) · 2026-10-21 — 29세션 · 429 0회(메인 승인 "30세션 이내"). ⛔ **실 키 과금 — 매번 메인 승인 필요.** 병렬 흐름은 `--out`을 같게 두면 `STOP-429` 파일로 함께 멈춘다. 결과 분석은 `docs/research/scenario-catalog-review-2026-10.md` §5 |
| Probe (Live 입력 전사 언어 · 실 키) | `node scripts/live-asr-language-probe.mjs --secret <메인 체크아웃 functions/.secret.local> --key-var GEMINI_API_KEY2 --clips <16kHz wav 폴더(clipN.wav + phrases.json)> --out <스크래치 폴더> --modes none,hints,vocab` | 2026-10-22 — 3세션 · 429 0회(§105.2.5 — `--runs clips:hints:150,echo:hints:300,echo:hints:150` · 메인 승인 "3세션 승인 (권장)") · 2026-10-22 — 3세션 · 429 0회(메인 승인 "3세션 (권장)"). 음성은 Windows 한국어 TTS(Microsoft Heami)로 만들었다. ⛔ 실 키 과금 — 매번 메인 승인 필요. 세션 상한 3(스크립트 고정) · 429면 즉시 멈춘다 |
| Probe (메신저 모델 비교 · 실 키) | `npm --prefix functions run build` 후 `node scripts/messenger-model-compare-probe.mjs --secret <메인 체크아웃 functions/.secret.local> --model <A~F> --out <스크래치 폴더> --budget-usd <상한> [--reps 2] [--skip-done]` → `node scripts/messenger-model-compare-analyze.mjs <out 폴더> --dump <md>` | 2026-10-22 — 모델 6종 · 실비용 $2.82 · 429 2회(gemini-3.8-flash · Groq 토큰 한도 → 규칙대로 전체 정지). ⛔ 실 키 과금 — 매번 사용자 승인 필요. 키 변수: Gemini `GEMINI_API_KEY2` · Groq `GROQ_API_KEY` · Claude `CLAUDE_API_KEY`. 모델마다 프로세스를 따로 띄우고 같은 `--out`이면 `STOP-429`로 함께 멈춘다. Groq는 호출 간격 30초여도 토큰 한도 429가 났다 |
| Probe (전수 대화 검수 · 실 키) | `npm --prefix functions run build` 후 `node scripts/full-audit-probe.mjs --secret <메인 체크아웃 functions/.secret.local> --key-var GEMINI_API_KEY2 --plan <계획 json> --out <스크래치 폴더> --tag <흐름>` → `node scripts/full-audit-analyze.mjs <out 폴더>` (계획 항목 `variant` · `maxTurns`(메신저에도 적용) · `script` · `personaCard` · `cardBirthYear` · `voiceSelectionSource` · 옵션 `--claude-key-var CLAUDE_API_KEY`(메신저) · `--force-scammer-fallback` · `--participant-facts` · `--live-leg-budget`(기본 0) · 수정 전 기준은 `--fn-root <기준 워크트리>/functions` · 최근 실행은 `node --experimental-strip-types scripts/full-audit-probe.mjs …`) | 2026-12-22 — 14판 · 429 0회. 계획 파일은 BOM 없이 저장한다(BOM이면 JSON.parse 실패). 판마다 여유 메모리 1.5GB 이상을 확인한다. ⛔ 실 키 과금 — 매번 메인 승인 필요. 메신저는 주 모델 503이면 대체 모델로(앱과 같음). 같은 `--out`이면 `STOP-429`로 함께 멈춘다. 결과 해석은 `docs/research/full-scenario-live-audit-2026-10.md` |
| Probe (Live 입력 음성 인식 · 문장 누락 · 숫자 · 실 키) | `npm --prefix functions run build` 후 `node scripts/live-mic-probe.mjs --secret "C:/Projects/codegate/functions/.secret.local" --key-var GEMINI_API_KEY2 --clips <Heami 클립 폴더(clipN.wav + phrases.json)> --out <스크래치 폴더> --tag <이름> [--silence-ms 400] [--prefix-ms 300]` | 2026-11-08 — 3세션 · 429 0회(관찰 e · 사용자 승인 "3세션" — 400/300 · 1000/300 · 1000/150 · 결과 `docs/research/asr-digits-drop-2026-11-08.md` 4절 · 결과 json에 발화별 `speechEndToAgentMs`). ⛔ 실 키 과금 — 매번 승인 필요 |
| Probe (끝 차례 취소 반복 시험 · 실 키 전/후) | 세션 스크래치 `repeat-1223f/probe.mjs`(저장소 밖 · 로컬 브랜치 `claude/live-resume-probe` 프로브를 고친 것) — `node --experimental-strip-types probe.mjs --repo <체크아웃> --secret <functions/.secret.local> --key-var GEMINI_API_KEY2 --clips clips --out <폴더> --tag <이름> [--fake ok]` | 2026-12-23 — 10세션(main `19d5e9da` 5 · 브랜치 5) · 429 0회(사용자 승인 최대 10). 취소 직후 위협 0/5 → 0/5 · give_up으로 끊김 0/5 → 0/5(전/후 모두 재현 안 됨) · 거절 화의 '장난' 4/5 → 3/5(안 고쳐짐) · 앱 대사 5/5. ⛔ 실 키 과금 — 매번 승인 |
| Probe (Live 음량 · 시나리오별 원본 RMS · 실 키) | `npm --prefix functions run build` 후 `node --experimental-strip-types scripts/live-loudness-probe.mjs --secret <메인 체크아웃 functions/.secret.local> --key-var GEMINI_API_KEY2 --out <스크래치 폴더>` (`--only id,id` · `--repeat <id>` 기본 기관 사칭) | 2026-10-23 — 14세션 · 429 0회(§114.1 — 사용자 승인 "14세션 승인 (권장)"). ⛔ 실 키 과금 — 매번 승인 필요. 세션 상한 14(스크립트 고정) · 429면 `STOP-429`로 즉시 멈춘다. 세션별 원본 WAV를 `--out`에 남긴다 |
| Probe (Live 목소리 높낮이 · 턴 경계 · 실 키) | `npm --prefix functions run build` 후 `node --experimental-strip-types scripts/live-loudness-probe.mjs --secret "C:\Projects\codegate\functions\.secret.local" --key-var GEMINI_API_KEY2 --out <스크래치 폴더> --only institutional-impersonation --turns 10` (수정 전 기준은 `--fn-root <기준 워크트리>/functions` 추가 — `git worktree add --detach <스크래치>/base origin/main` · `functions/node_modules` 접합 · `npm --prefix <base>/functions run build`) | 2026-10-27 — 4세션(수정 전 2 · 후 2 · 각 11턴) · 429 0회(사용자 승인 "4세션 승인"). ⛔ 실 키 과금 — 매번 승인 필요. `--only` 1종이면 `--repeat` 기본값으로 2세션 |
| Probe (Gemini 4 Live A/B · 실 키) | `node --experimental-strip-types scripts/live-mic-probe.mjs --secret "C:/Projects/codegate/functions/.secret.local" --key-var GEMINI_API_KEY2 --clips <클립 폴더> --out <모델별 폴더> --tag <같은 이름> --scenario institutional-impersonation --variant fv-c5fj --leg 0 --bank-reask --otp-code 048231 --otp-before-clip 5 --model gemini-4-live` (`--model gemini-3.8-live`로 대조 · `--context-update` · `--api-version`) | 2026-12-03 — **목소리 12세션 · 429 0회**(`--voice` 남 Alnilam · Orus · Charon · 여 Despina · Erinome · Gacrux × 3.8 · 4 · 사용자 지시 "남성 여성 각각 3개씩" · WAV `.artifacts/gemini4-voice/v12/`) · 2026-12-03 — **녹음 2세션 · 429 0회**(`--save-audio` · 같은 `--tag voice` = 같은 목소리 Orus · 3.8 1 · 4 1 · 메인이 사용자 요청 "자연스러운지 비교"로 1판 추가 승인 · WAV `.artifacts/gemini4-voice/`) · 2026-12-03 — **5세션 · 429 0회**(4 = 3 · 3.8 = 2 · 상한 6 · 사용자 "비교 측정" · 운영 상수 무변경 · 결과 `docs/research/gemini-4-live-ab-2026-12.md`). ⛔ 실 키 과금 — 매번 승인 필요. 모델별 `--out`을 나누면 `STOP-429`를 서로 못 본다 — 판마다 직접 확인 |
| Probe (Live 마이크 입력 · 클라 반이중 흉내 · 실 키) | `npm --prefix functions run build` 후 `node scripts/live-mic-probe.mjs --secret "C:/Projects/codegate/functions/.secret.local" --key-var GEMINI_API_KEY2 --clips <16kHz wav 폴더(clipN.wav + phrases.json)> --out <스크래치 폴더> --tag <이름>` (옵션 `--gain-db` · `--overlap-ms` · `--silence-ms` · `--scenario` · `--variant` · `--leg` · `--leg none` · `--otp-code <정답>` 인증번호 판정 측정 · `--bank <세션 은행 이름>` 세션 은행 주입 · `--bank-reask` 주거래 은행 답 판정표 UB 주입 흉내 · `--bq-hold`(`--bank-reask` 필요) · `--otp-before-clip <번호>` · `--participant-ctx` · `--participant-ctx-under14-only` — `--bank-reask` · `--participant-ctx`를 쓸 때는 `node --experimental-strip-types scripts/live-mic-probe.mjs …`) | 2026-12-10 — 2세션 · 429 0회. ⚠️ 사기범 답 중 도구 호출이 있으면 turnComplete가 대기 시간을 넘겨 `replied:false`로 나온다 — 이벤트 원문을 확인한다. ⛔ 실 키 과금 — 매번 승인 필요. 1실행 = 1세션 · 429면 `STOP-429` |
| Probe (브라우저 E2E · 실 키 · 실제 클라) | 워크트리에 메인 체크아웃 `.env`(에뮬레이터 `demo-test`) · `functions/.env`(`SPEECH_TTS_URL=` 비움 · `DEV_ROUTE_OVERRIDE=true`) · `functions/.secret.local` 복사 → PowerShell `$env:FUNCTIONS_DISCOVERY_TIMEOUT = "120"; firebase emulators:start --only auth,firestore,functions,storage --project demo-test --non-interactive` · `npm run dev` → 공유 노트 `e2e/`에서 `./start.sh <판> <fv-id> "<시나리오 제목 앞부분>" "실제처럼 정교합니다"` → `./call.sh "$(cat rules-<…>.json)"` → `./tr.sh` | 2026-12-04 — 4판 · 429 0회(브라우저 E2E D1 ~ D4 · X2 확인 · 사용자 승인 4판 — C1 q7cn 시험 도구 무효(드라이버가 문자 목록 행을 '오후'로만 찾음 → '오전|오후'로 고침) · C2 c5fj D1 통과 · C3 q7cn CH 상한 3 너무 짧음 발견 → 6 · C4 k9ra D4 · C6 통과(보관 계좌 문자 5,000,000원)). ⛔ 실 키 과금 — 매번 승인. 끝나면 복사한 env 파일 · `.next` 지우고 에뮬레이터 · dev 서버 내림 · 빌드 뒤 에뮬레이터 다시 띄울 것 |
| Analyze (Live 목소리 높낮이 F0 · 오프라인) | `node scripts/live-pitch-analyze.mjs <wav 폴더> --out <폴더>/pitch-analysis.md` · 분석기 자가 검증 `node scripts/live-pitch-analyze.mjs --selftest` | 2026-10-27 — 자가 검증 10/10 통과 · 4세션 분석(결과 `side-session-notes/.../live-voice-pitch-2026-10-27/`). 실 키 0 · 과금 0 |
| Analyze (입력 음성 쉼 · 오프라인 · 관찰 e) | 클립 생성(PowerShell · `System.Speech` · `Microsoft Heami Desktop` · `SpeechAudioFormatInfo(16000, Sixteen, Mono)` → `clipN.wav` + `phrases.json`) 후 `node scripts/asr-pause-measure.mjs <클립 폴더>` | 2026-11-08 — 6클립 측정(문장 사이 쉼 860 · 870ms · 띄어 읽은 숫자 음절 200~330ms · 쉼 500~580ms — `docs/research/asr-digits-drop-2026-11-08.md`). 실 키 0 · 과금 0 |
| Baseline (반복학습 완주율 · 재방문 기준선 · 읽기 전용 · 집계 숫자만 출력) | `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/retention-baseline.mjs [--days 30] [--out <파일>]` (운영 읽기 = `node scripts/retention-baseline.mjs --live <projectId>`) | **미실행 · 사용자 승인 필요**(운영 DB 읽기). 시험은 `node --experimental-strip-types --test scripts/retention-baseline.test.mjs`(표본 데이터 · DB 접근 0) 4건 통과(2026-12-07). 기본은 에뮬레이터 호스트가 없으면 거절한다(`--live` 명시 때만 운영) · 쓰기 호출 0 · uid · 세션 id는 출력하지 않는다 |
| Score (체험 품질 채점 · 오프라인 · W0) | `npm --prefix functions run build` 후 `node scripts/realism-score.mjs <프로브 out 폴더> --md <파일>` (기준선 계획 생성 `node scripts/realism-baseline-plan.mjs --out <폴더>` · 자체 시험 `node --test scripts/realism-score.test.mjs`) | 2026-11-27 보정(Q10 설치 화면 · 부정 어형 예외 · 다통화 `dials`) — 루트 `npm test` **1593 pass / 0 fail / 1 skip** · lint 오류 0 · 2026-11-27 — 루트 `npm test` **1590 pass / 0 fail / 1 skip**(변경 전 1582 pass / 1 fail = 시험 파일만 있고 미등재일 때 `testRegistration` 가드 · 새 시험 7건) · `npm run lint` 오류 0 · 경고 1(변경 밖 `scripts/live-turn-probe.mjs`) · 시험은 `functions/lib`가 없으면 건너뜀. Q1·Q2·Q3·Q4·Q6·Q8·Q10 자동 채점 · Q5·Q7·Q9 수동 칸(`--manual <json>`) · 합격선 ★(Q2·Q3·Q8·Q10) 0점 없음 + 16/20. 실 키 0 · 과금 0. 프로브(`full-audit-probe.mjs`)에 문자 발신 번호 · 화면 제출 미러(보낸 금액 · 비교 · 남은 합계) · 참가자 `allIn` · `asker` 추가 · `--mirror-selftest` |
| Render (음량 오프라인 · §122) | `node --experimental-strip-types scripts/loudness-offline-render.mjs <wav 폴더> <저장소 루트> [청크 샘플 수=7680] [정규화 결과 폴더]` | 2026-10-23 — 14세션(§114.1 실측 원본 WAV) · 통화 최종 RMS 폭 0.76dB. 실 키 0 · 과금 0 |
| Smoke (에뮬레이터 · 다중 루트 덱 §119) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-route-deck-smoke.mjs --out <파일>` (`--rounds N` 기본 6) | 2026-10-23 — **16/16 PASS**(§125 · F 파트 = 검찰 · 자산 보호 · 납치 · 가족 사고 첫 바퀴, 브랜치 `claude/multi-route-1b`) · 2026-10-23 — **12/12 PASS**(§124 · 기관 사칭 고급 3루트 첫 바퀴, 브랜치 `claude/multi-route-1a`) · 2026-10-23 — **10/10 PASS**(카드사 고급 6세션 연속 0 · 바퀴마다 두 루트 · 회전 문서 deck · 리포트 routeSummary · 기관 고급 1루트 · 옛 문서 호환, 브랜치 `claude/multi-route-stage0`). ⚠️ 에뮬레이터는 PowerShell에서 `$env:FUNCTIONS_DISCOVERY_TIMEOUT = "120"; firebase emulators:start --only auth,firestore,functions --project demo-test --non-interactive` 로 띄웠다(Git Bash 리디렉션으로는 출력 0인 채 멈춤). 임시 `functions/.env.demo-test`(자리표시 값)는 끝나고 지웠다 |
| Smoke (에뮬레이터 · 초급 물러섬 D4 3차) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-beginner-retreat-smoke.mjs --out <파일>` | 2026-11-08 — **5/5 PASS**(브랜치 `claude/beginner-retreat-3` · Mock LLM · 함수 로그 `[D4] sendMessage 초급 물러섬 지시` retreat → wrapUp → wrapUp · `[D4] 초급 물러섬 턴 대사 교체` time_pressure · money_demand). ⚠️ 에뮬레이터는 lib를 다시 빌드해도 새 코드를 읽지 않았다 — 빌드 뒤 에뮬레이터를 다시 띄울 것. 기동 · 임시 `functions/.env.demo-test`(자리표시 값 `LLM_PROVIDER=mock` · `FALLBACK_VOICE_*` · `DEV_ROUTE_OVERRIDE`)는 아래 행과 같다(끝나고 지웠다) |
| Smoke (에뮬레이터 · 버려진 active 세션 정리 `endStaleSessions`) | `npm --prefix functions run build` 후 에뮬레이터(firestore·functions·storage · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-stale-session-sweep-smoke.mjs --out <파일>` | 2026-11-30 — **15/15 PASS**(판정표 C 추가 6행 — 5시간 전 · 30시간 전 생성 · 방금 재녹음 created 유지(C3) · 기점 + 25시간 사전 세션 ended · deletionLogs 1 · voiceId 클리어 · Storage 녹음 삭제 · **목소리 프로필 녹음 그대로** · uid 없는 created 유지(C2) · C4 실행만 프로세스 `Date.now` +25시간(에뮬레이터는 updateTime을 꾸밀 수 없다) · 브랜치 `claude/stale-recording-sweep-1c1625` · 첫 실행 13/15 = 기존 active 2행 onSessionEnded 콜드 스타트 30초 초과 → 재실행 통과 · 에뮬레이터는 `--only auth,firestore,functions,storage`) · 2026-11-17 — **9/9 PASS**(브랜치 `claude/stale-session-sweep-d08202` · 3시간 전 버려진 세션 · 챌린지 세션 → ended limit_reached · 20분 통화 · 다통화(받은 지 70분) · 이미 끝난 세션 · 클론 대기 created 무변경 · onSessionEnded deletionLogs 2 · voiceId 클리어 · 재실행 멱등). 에뮬레이터는 예약 함수를 돌리지 않는다(pubsub 없음 → "function ignored") — 스크립트가 빌드된 lib의 `endStaleSessions.run()`을 직접 부른다. Firestore 에뮬레이터는 복합 색인을 검사하지 않는다. 기동 · 임시 `functions/.env.demo-test`(자리표시 값)는 위 행과 같다(끝나고 지웠다) |
| Smoke (에뮬레이터 · 감사 C5 신고 되살림 · C6 onSessionEnded 재실행) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions·storage · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-c5-c6-smoke.mjs --out <파일>` (포트가 기본과 다르면 `FIRESTORE_EMULATOR_HOST` · `FN_PORT`) | 2026-11-17 — **5/5 PASS**(브랜치 `claude/audit-c5-c6-data-integrity-6ed062` · RP1 pending 신고 · RP2 이미 신고 = 첫 사유 유지 · RP3 deleted = NOT_FOUND · status deleted 그대로 · PC1 첫 종료 deletionLogs 1 · purgeClaimedAt · voiceId 클리어 · PC2 같은 세션 두 번째 종료 = deletionLogs 1 그대로) · 수정 전 main 코드 **1/5**(RP3 deleted → reported 되살림 재현 · RP2 첫 사유 덮음 · deletionLogs 2 · 첫 실행은 콜드 스타트로 트리거가 늦어 판정 불가 → 데워진 뒤 재실행). ⚠️ 다른 세션 에뮬레이터가 4000 · 4400 · 4500 · 8080을 잡고 있어 임시 설정 파일(포트 auth 9199 · firestore 8186 · functions 5101 · storage 9299 · hub 4510 · logging 4610 · `--config`)로 띄웠다. 임시 설정 · `functions/.env.demo-test`(자리표시 값)는 끝나고 지웠다 |
| Smoke (에뮬레이터 · 보안 점검 후속 — 같은 사전 id 동시 시작 · 오래된 세션 발급) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-security-round3-smoke.mjs --out <파일>` | 2026-11-02 — **9/9 PASS**(브랜치 `claude/sec-followup-dup-start`) · 수정 전 main `d2b79c25` 빌드 **6/9**(FAIL 3 = 동시 3개 성공 3 · 오프닝 3 · 2시간 · 61분 세션 발급 성공 — 통과 6은 대조 행). 같은 에뮬레이터에서 `node scripts/emulator-security-round2-smoke.mjs` 26/26(회귀 0). ⚠️ 에뮬레이터 기동 · 임시 `functions/.env.demo-test`는 아래 P2 행과 같다(끝나고 지웠다) |
| Smoke (에뮬레이터 · 계정 삭제 deleteMyAccount) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions·storage · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-delete-account-smoke.mjs --out <파일>` | 2026-12-07 — **10/10 PASS**(브랜치 `claude/compliance-integration-1` · confirm 없음 · 문자열 · 익명 · 비로그인 · scope 오류 거부 · 사용자 A 전부 삭제(users + 하위 · 세션 2 + 턴 · 리포트 + 답변 · 챌린지 · 목소리 프로필 · deletionLogs · Storage · Auth) · 사용자 B 무변경 · B `records` 범위 = 기록만 삭제 · 계정 유지). ⚠️ 포트 4400 · 4500을 다른 세션이 잡아 임시 설정(`firebase.emu.json` — hub 4410 · logging 4510 · ui 끔)과 `functions/.env.demo-test`(자리표시 값 + `GSV_ENDPOINT_URL=` 빈 값 — 없으면 대화형 질문으로 멈춘다)로 띄웠고 끝나고 지웠다 |
| Smoke (에뮬레이터 · 훈련용 이체 화면 P2) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-bank-transfer-smoke.mjs --out <파일>` | 2026-11-01 — **13/13 PASS**(새 (C) D-e 이체 완료 화면 캡처 턴 4건 — 저장 문면 · `photoKind` · 서버 이미지 0 · 허용 밖 종류, main `3204c476` lib · 브랜치 `claude/p2-confirm-probe`) · 2026-10-31 — **9/9 PASS**(통화 중 문자 제출 → 4-c 거절 `blocked_decision` → 제출 뒤 goal `accepted` → 리포트 속은 순간 · 메신저 칩 제출 → 리포트 속은 순간, 브랜치 `claude/p2c-messenger-transfer-chip`). ⚠️ 에뮬레이터는 PowerShell에서 `$env:FUNCTIONS_DISCOVERY_TIMEOUT = "120"; firebase emulators:start --only auth,firestore,functions --project demo-test --non-interactive`. 임시 `functions/.env.demo-test`(자리표시 값 — `LLM_PROVIDER` · `FALLBACK_VOICE_*` · `DEV_ROUTE_OVERRIDE`)는 gitignore 밖이라 끝나고 지웠다 |
| Smoke (에뮬레이터 · 기관 고급 앱 안 대출 3통화 fv-c5fj) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-loan-route-smoke.mjs --out <파일>` | 2026-11-08 — **58/58 PASS × 2회**(브랜치 `claude/loan-route-check` = main `856ca024` + 변경 · A 실행 갈래 · B 보류 갈래 · C 대출 안 함 갈래 · 리포트). ⚠️ 에뮬레이터 기동은 위 P2 행과 같다. 임시 `functions/.env.demo-test`(자리표시 값 · `DEV_ROUTE_OVERRIDE=true`로 fv-c5fj 강제 — 없으면 덱을 최대 4회 돌린다)는 끝나고 지웠다. LLM은 Mock — 모델 발화 · 도구 호출은 보지 않는다 |
| Smoke (에뮬레이터 · 보안 점검 2차 SEC-05 ~ 08) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-security-round2-smoke.mjs --out <파일>` | 2026-11-02 — **26/26 PASS**(브랜치 `claude/sec-05-08-limits`) vs 수정 전 main `b4fe802b` 빌드 **5/26**(통과 5 = 대조 행). 수정 전 측정은 `git worktree add --detach <스크래치>/base origin/main` · `functions/node_modules` 접합 · 그 폴더에서 에뮬레이터를 띄웠다. ⚠️ 에뮬레이터는 PowerShell `$env:FUNCTIONS_DISCOVERY_TIMEOUT = "120"; firebase emulators:start --only auth,firestore,functions --project demo-test --non-interactive`. 임시 `functions/.env.demo-test`(자리표시 값 — `LLM_PROVIDER` · `FALLBACK_VOICE_*` · `DEV_ROUTE_OVERRIDE`)는 끝나고 지웠다 |
| Smoke (에뮬레이터 · 지인에게 보내기 결과 공유 U03) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions·storage · `demo-test`)가 떠 있는 상태에서 `node --experimental-strip-types scripts/emulator-challenge-share-smoke.mjs --out <파일>` (`SCENARIO=<id>` · 포트는 `AUTH_PORT` · `FIRESTORE_PORT` · `FN_PORT` · `STORAGE_PORT`) | 2026-11-26 — **11/11 PASS × 2**(clone `family-accident-deepvoice` · generic `card-company-impersonation`, 브랜치 `claude/u03-share-not-shown-7460ee`) · 수정 전 main `6975ead2` **9/10**(10 공유 라벨 = '완료' — 배지와 같아 상세 줄 숨음 · 11은 수정 뒤 추가). ⚠️ 임시 설정(`--config` 포트 auth 9299 · firestore 8286 · functions 5201 · storage 9399 · hub 4610 · logging 4710 · eventarc 9499)과 `functions/.env.demo-test`(자리표시 값 `LLM_PROVIDER=mock`)는 끝나고 지웠다 · 빌드 뒤 에뮬레이터 재기동 필요 |
| Smoke (에뮬레이터 · 챌린지 받는 분 정보 §88) | `npm --prefix functions run build` 후 에뮬레이터(auth·firestore·functions · `demo-test`)가 떠 있는 상태에서 `node scripts/emulator-persona-challenge-smoke.mjs --out <파일>` (`--scenario <id>`로 대상 4종 중 선택, 기본 `card-company-impersonation`) | 2026-10-21 — **185/185 PASS × 11 시나리오**(§93 — 챌린지 가능 8종 × 22 · 고급 전용 3종은 자가 세션 파트 E만 × 3, main `7dcabcf` + §92). ⚠️ `functions/.env`가 없는 워크트리는 비밀이 아닌 파라미터(LLM_PROVIDER · FALLBACK_VOICE_*)를 대화형으로 물어 멈춘다 — 임시 `functions/.env.demo-test`(자리표시 값)를 만들고 끝나면 지웠다(이 파일은 gitignore 밖 — 커밋 금지) · 2026-10-20 — **18/18 PASS × 4 시나리오**(card-company · institutional · loan-refinance · courier-customs, main `6156c95`, LLM 키 없음 = Mock). ⚠️ 에뮬레이터 포트 9099/8080/5001 고정 |

## Report Template
```
### 결론: {한 줄 — 됐는가/안 됐는가/얼마나}
| 항목 | 결과 | 이전/기준값 | 근거 (파일:줄, 로그, 수치) |
### 문제/다음 단계: {있으면}
```

## Agent Workflow
- Agent contract (I/O, ownership, priority): AGENTS.md
- How to invoke agents: docs/PromptRules.md
- Completion criteria: docs/DefinitionOfDone.md
- Git rules: docs/GitWorkflow.md


## Change Workflow

Do not restart the entire workflow for every change.

Choose the earliest affected agent.

Examples:

- Documentation only → Docs
- Bug fix → Implementer → Reviewer → QA → Docs
- UI change → UX → Architect → Implementer → Reviewer → QA → Docs
- Feature addition → Planner → UX → Architect → Implementer → Reviewer → QA → Docs
- Architecture change → Architect → Implementer → Reviewer → QA → Docs

Never invoke upstream agents unless the change affects their responsibility.
