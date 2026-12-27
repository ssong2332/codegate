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
Record a command verbatim after its first success and reuse it without modification; if it has to change, state what and why first. Keep one row per command: its latest result and the hazards that still apply. When a command runs again, replace the result in its row instead of adding to it. Results up to 2026-12-24 are in `docs/VerificationLog.md`; newer ones belong in the PR that produced them. Probes, smokes, offline analysis and the GSV tests live in `docs/Commands.md` — read it before running one, and record their results there, not here.

> ⛔ **실 키 · 실 과금 프로브는 돈이 든다 — 매번 승인받는다.** 명령과 주의는 `docs/Commands.md`에 있다.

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
| Clean (functions) | `npm --prefix functions run clean` | 2026-07-27 — 멱등 |
| Deploy dry-run (functions) | `firebase deploy --only functions --dry-run` | 2026-09-30 — 통과. ⚠️ `functions/.env`가 있는 트리에서만 통과한다. ⚠️ 새 빌드 직후 첫 실행은 discovery 타임아웃(`Timeout after 10000`)으로 자주 실패한다 — 같은 명령을 다시 실행하고, **2회 연속** 실패할 때만 `FUNCTIONS_DISCOVERY_TIMEOUT=30`, 그래도 실패하면 `120`을 앞에 붙인다. |
| Deploy (functions, 일부) | `firebase deploy --only functions:<이름1>,functions:<이름2>` | 2026-09-30 — 성공. ⛔ 여러 함수가 함께 바뀌어야 안전한 변경은 일부 배포 금지. 타임아웃 주의는 위와 같다. |
| Deploy (functions, 전체) | `firebase deploy --only functions` | 2026-10-18 — `Deploy complete!`. ⛔ Firestore 쿼리(`where`/`orderBy` 조합)가 바뀌면 아래 인덱스 배포를 **별도로 반드시** 실행한다(빠뜨려 `createSession` 전체 장애가 났다). ⛔ `defineSecret` 키(예: `GROQ_API_KEY`)는 `functions/.secret.local`에만 둔다 — `functions/.env`에도 있으면 일부 함수만 갱신된 섞인 상태가 된다. 타임아웃 주의는 위와 같다. |
| Deploy (Firestore indexes) | `firebase deploy --only firestore:indexes` | 성공 기록 있음(§66). 라이브 인덱스 확인은 `firebase firestore:indexes` |
| Deploy (hosting) | `npm run build` → `npm run verify:build` → `firebase deploy --only hosting --project voicefishing-ff47f` | 2026-10-17 — `Deploy complete!`. ⛔ 메인 체크아웃의 `.env`는 에뮬레이터용(`demo-test`)이다 — 운영 빌드에 쓰지 않는다(라이브 로그인 약 40분 장애). `.env.production`만 워크트리로 복사하고 `.next` · `out`을 지운 뒤 빌드하며, 복사한 env 파일은 배포 뒤 지운다. ⛔ 배포 직전 확인: `grep -rho 'projectId:"[^"]*"' out/_next/static \| sort -u` = `voicefishing-ff47f` 하나 · `grep -rl demo-test out \| wc -l` = 0. ⚠️ 화면과 서버가 함께 바뀌면 Hosting → Functions 순서로 둘 다 배포한다. 라이브 확인은 `?nocache=1`, 마지막 배포 시각은 `firebase hosting:channel:list` |
| Runtime check (live) | `firebase functions:list` | 2026-09-30 — 26개, Runtime 열로 `nodejs22` 확인 |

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
