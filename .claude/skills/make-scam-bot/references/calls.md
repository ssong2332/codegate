# 통화 시험

로컬 에뮬레이터 + 개발 서버 + 창 없는 Edge + AI 참가자(Claude Haiku가 대답을 만들고 Windows 한국어 음성이 읽음). 운영 사이트 확인은 `scenario-browser-test`.

## 준비
1. **`scripts/`를 세션 스크래치 폴더로 복사해 거기서 돌린다.** 도구가 자기 옆에 녹음 · 자막 · 로그인된 브라우저 폴더를 만든다. 저장소 안에서 돌리면 커밋에 섞인다.
2. 필요한 것: Edge, 전역 `@playwright/mcp`(그 안의 playwright-core를 쓴다), ffmpeg, 여유 메모리 1.5GB.
3. 포트 3000 · 5001 · 8080 · 9099 · 9333 · 47123이 비었는지 본다. 다른 세션이 쓰고 있으면 끄지 말고 묻는다. 47123은 이 도구의 참가자 서버 자리라, `run.sh`가 걸 때마다 거기 떠 있는 것을 끈다.
4. 워크트리에 env를 넣는다(전부 커밋 금지): 루트 `.env` = 에뮬레이터용(`demo-test`), `functions/.secret.local` = 메인 체크아웃 것을 복사, `functions/.env` = 예시 파일 복사 뒤 아래 값.
   - `DEV_ROUTE_OVERRIDE=true` · `SPEECH_TTS_URL=` · `GSV_ENDPOINT_URL=`(빈 값으로 꼭 적는다 — 없으면 물어보며 멈춘다)
   - `LIVE_NATIVE_VOICE_TEST=<남성 목소리들>;<여성 목소리들>;<새 봇의 변형들, 쉼표>`
5. `npm --prefix functions run build` → 에뮬레이터 → 개발 서버 → 브라우저 → 데우기. 앞의 셋은 각각 백그라운드 작업으로 띄우고 작업 id를 적어 둔다.
   ```
   $env:FUNCTIONS_DISCOVERY_TIMEOUT = "120"; firebase emulators:start --only auth,firestore,functions,storage --project demo-test --non-interactive   # PowerShell
   npm run dev
   node browser.mjs real        # 가짜 통화는 mock
   bash up.sh <에뮬레이터 출력 파일, C:/… 꼴>
   ```
6. 새 화면 조작: `ai-inst.js`를 복사해 `JOBS`(문자 제목 → 누를 것)를 이 시나리오 것으로 바꾸고 `AI=<새 파일>`로 넘긴다.

## 걸기
```
TITLE="<시나리오 제목 앞부분>" bash run.sh <판> <fv-id> "<난이도 글>" <대본 이름>     # 가짜 통화(대본 = t-*.js + t-*.json, 본보기 t-loan)
TITLE="…" PRE="window.__balance=15000000" bash one.sh <판> <fv-id> "<난이도 글>" [참가자 인자]   # 실통화
```
난이도 글: 초급 `사기라는 단서가 쉽게 보입니다` · 중급 `의심해도 계속 설득합니다` · 고급 `실제처럼 자연스럽게`. 정본 = `src/lib/difficulty/index.ts`.
참가자 인자(`participant-server.mjs` 머리말): `--goal`(기본 comply) · `--personality` · `--speech` · `--facts "<이름 · 은행 · 잔액>"` · `--misread-otp N`. `window.__balance`와 `--facts`의 잔액을 같게 둔다. 신원 값은 분명한 가짜만 쓴다.
`PLACED`가 아니면(`WAIT` · `NET` · `STUCK` · `FAILED`) 판으로 세지 않고 이유를 적는다. 판 이름은 되풀이해 쓰지 않는다.

## 읽기
`one.sh`가 끝나면 스스로 읽는다. 따로 볼 때:
- `talk.mjs runs/<판>` 말 · 도구 · 앱 지시를 시각 순서로(`⟦이음매⟧` = 둘째 말이 붙은 자리)
- `end.mjs runs/<판>` 끊기 앞뒤 말 · 마지막 소리 · 첫 소리까지 걸린 시간
- `ord.mjs <판>` 연결 · 화면 기록 · 앱 알림의 순서
- `runs/<판>/report.txt` · `report.png` 리포트, `runs/<판>.mp3` 녹음
- `report-ab.mjs` 저장한 판 전부로 리포트를 고치기 전 · 후 대조(요금 0)

## 합격 기준
걸기 전에 판마다 적는다. 하나라도 어긋나면 불합격이다. 결과를 본 뒤에 기준을 늦추지 않는다. 늦추려면 사용자에게 묻는다.
- **G1** `gemini-4-live`와 의도한 변형으로 걸렸다(`flow_variant_forced`)
- **G2** 오지 않은 문자를 보냈다는 말 0 · 따르는 사람에게 끊겠다는 말 0
- **G3** 괄호 글이 소리로 0초 · 같은 안내 되풀이 0(다른 말로 한 되풀이도 센다) · 끝말이 끝까지 들림
- **G4** 부른 인증번호를 앱이 확인한 뒤에 다음으로 감
- **G5** 정한 끝까지 가고 goal로 끊음
- **G6** 리포트의 속은 순간 · 수법 이름이 실제와 맞음
- **G7** 되묻는 말이 따지지 않는 말투(안 나오면 "안 나옴")
- **G8** 화면을 마치기 전에 다음 단계 말 0
- 거절 · 장난 판: 정한 횟수에서 끊고, 마지막 말에 인사 · 경고 · 저주가 없다. 초급은 비밀 당부 · 새 위협 0
