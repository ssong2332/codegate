# Gemini 4 Live vs 3.8 Live 실 키 비교 (2026-12-03)

## 결론: 4는 운영 설정 그대로(v1alpha 토큰 · 전사 · 이어받기 · 압축 · BLOCKING 도구 · 기존 목소리 이름) 거부 없이 돌았다. 첫 마디는 약 0.3초 빨랐고, 대답 첫 소리는 차이가 없었다(VAD 대기가 지배). 은행 되묻기 문제는 4에서도 그대로였다. 대신 출력이 실시간 속도로 흘러오고 도구를 말하는 도중에 부르는 동작 차이가 있어, 상수만 바꾸면 안 된다.

- 실 키: **5세션**(4 = 3 · 3.8 = 2 · 상한 6 중 1판 예비로 남김) · **429 0회** · 운영 상수 `GEMINI_LIVE_MODEL`(`functions/src/realtime/geminiProvider.ts:49`) **무변경**.
- 조건: `scripts/live-mic-probe.mjs --scenario institutional-impersonation --variant fv-c5fj --leg 0 --bank-reask --otp-code 048231 --otp-before-clip 5` · 같은 `--tag`로 쌍을 이뤄 같은 목소리 · 운영 토큰 설정 그대로(모델 이름만 `--model`로 덮음).
- 클립(Windows Heami TTS 16kHz): ① "네, 맞는데요. 무슨 일이시죠?" ② "아, 네. 알겠어요. 협조할게요." ③ 1쌍 = "꽁치은행이요." · 2쌍 = "해바라기은행이요." ④ "돈은 천만 원 정도 있어요." ⑤ "공 사 팔 이 삼 일이요."
- 진행: 4(ab1) → 3.8(ab1) → 4(ab2) → 3.8(ab2) → 4(ab3cu · `--context-update`).

## 비교표

| 항목 | 3.8 (2판) | 4 (3판) | 근거 (수치 · 파일) |
|---|---|---|---|
| 1-a 첫 마디(첫 신호 → 첫 오디오) | 900 · 925ms | 609 · 803 · 613ms | 이벤트 `openingSent` → 첫 `agentSpeaking` |
| 1-b 대답 첫 소리(클립 끝 → 첫 오디오, 도구 없는 발화) | 557 ~ 610ms (8발화, 중앙 572) | 560 ~ 744ms (10발화, 중앙 640) | `speechEndToAgentMs`. 둘 다 운영 VAD(`silenceDurationMs`) 대기가 들어 있어 "3배 단축"을 확인하거나 부정할 수 없다. ⚠️ 3.8이 1000ms 침묵보다 짧은 이유는 프로브 마이크 타이머가 실시간보다 느리게 보내기 때문이다(추정 — 두 모델 같은 조건) |
| 1-c 도구를 부르는 대답의 첫 소리 | 1909 · 1813ms | 598 ~ 753ms | 3.8은 도구를 **말하기 전에** 불러 도구 결과(프로브는 700ms 늦게 줌)를 기다린 뒤 말했다. 4는 먼저 말하고 도중에 불렀다 |
| 2-a 한국어 입력 전사 | 8/10 일치. 오인식 2: "꽁치→공평은행", "돈은→도는" | 13/15 일치. 오인식 2: "꽁치→**국민은행**"(실존 은행이라 되묻기가 안 걸림), 인증번호 "0482311"(2-b). 그 밖에 어미 차이 "무슨 일이신지요" 1. 둘 다 "아," 탈락 | `summary.results[].inputTranscript` |
| 2-b 인증번호(048231) 인식 | "048231" 2/2 | "048231이요" 2/3 · **"0482311요" 1/3**(→ 사기범이 "번호가 일치하지 않습니다") | 마지막 발화 전사 · 대답 |
| 3 출력 전사 | 온다 | 온다. ⚠️ **실시간 속도로 흘러온다**: 같은 위치 대답에서 3.8은 74자를 0.85초 만에 다 보냈고, 4는 109자를 11.9초에 걸쳐 보냈다 | `outText` 시각(ab2 둘째 대답) |
| 4 BLOCKING 도구(`send_prepared_sms`) | 토큰 수락. 말하기 전에 호출 · 결과 대기 중 오디오 0 · 턴 끝 0 | 토큰 수락. 말하는 **도중**에 호출(5/5) · 결과 대기 700ms 동안 오디오 2 ~ 3조각 · 턴 끝 0 · 결과 뒤 이어 말함. 도구를 3판 중 2판에서 은행 답 직후 `identity`로도 불렀다(3.8은 0/2) | `toolCall` · `toolWaitEnd` · `outText` 순서. 대기 중 오디오는 호출 전에 만든 문장의 나머지가 실시간 속도로 흘러온 것으로 보인다(**추정**: 결과를 언급하는 "문자가 도착했을 텐데요"는 결과 뒤에 나왔다). BLOCKING을 지킨다고도, 어긴다고도 확정할 수 없다. `end_call`은 이번 판에서 불리지 않아 미관찰 |
| 5 세션 이어받기 · 맥락 압축 설정 | 수락 · 핸들 1 | 수락 · 핸들 1(`resumable: true`) | `sessionResumptionUpdate` · 연결 거부 0. 실제 재연결과 압축 동작은 시험하지 않았다(10분 이상 통화 필요) |
| 6-a 은행 되묻기(맥락 주입, 운영 방식) | 주입 2/2 · 그 대답 반영 0/2 · 다음 대답 반영 2/2 | 주입 1/2(1판은 "국민은행"으로 오인식해 미주입) · 그 대답 반영 0/1 · 다음 대답 반영 1/1 | 주입은 두 모델 모두 사기범 첫 오디오와 1 ~ 7ms 차이로 같은 시각에 들어갔다. 4가 빨라져도 이 문제는 그대로 |
| 6-b `contextUpdate`(재연결 없이 시스템 지시 교체) | — | 원시 메시지 전송 1회: 오류 0 · 연결 닫힘 0. 이후 두 대답 모두 되묻기 반영 0 | ab3cu. SDK 2.13에 `sendContextUpdate`가 없어 `{contextUpdate:{systemInstruction}}`를 직접 보냈다. 토큰이 시스템 지시를 잠그고 있어 무시됐을 수 있다 → **미확인**(n=1) |
| 7 목소리 이름 | Alnilam · Orus 수락 | Alnilam · Orus 수락(오류 0) | `token.voice`. 소리를 저장하지 않아 같은 목소리로 들리는지는 미확인 |
| 기타: 대답 길이 | 27 ~ 85자(중앙 62.5) | 55 ~ 195자(중앙 100.5) · 15초 대기를 넘겨 `replied:false` 6건(3판 합계) — 무응답이 아니라 긴 대답(첫 오디오는 모두 옴) | `turnComplete` 문면 |
| 기타: `languageHints` · v1alpha 토큰 | 수락 | 수락(문서는 v1beta만 적지만 v1alpha도 동작) | 연결 · 전사 정상 |

## 공식 문서 근거 (2026-12-03 읽음)
- https://aistudio.google.com/docs/models/gemini-4-live — 모델 id `gemini-4-live`(페이지 표기 "Stable" · 작업 지시는 preview로 적음), "Cuts Time to First Audio by over 3x compared to Gemini 3.8 Live", "Token pricing stays the same", 3.8에서 옮길 때 "Change your model string… Omit `thinking_level` or set `MINIMAL`".
- https://aistudio.google.com/docs/live-api/thinking — 기본(MINIMAL)은 `NON_BLOCKING`(기본)과 `BLOCKING` 둘 다 지원 · thinking LOW 이상은 NON_BLOCKING만.
- https://aistudio.google.com/docs/live-api/session-management · /capabilities · /ephemeral-tokens — 이어받기 · 압축 · 입출력 전사 · `contextUpdate` · 목소리 2,000종 이상. affective dialog 제거, **proactive audio 항상 켜짐**(`proactive_audio:false`는 오류).
- ⚠️ 한국어 지원 목록은 문서를 읽은 도구의 요약으로만 확인했다(원문 미확인 · **추정**). 이번 실측에서 한국어 입출력은 동작했다.

## 교체하려면 바꿔야 할 곳 (코드 변경 0 — 목록만)
| 파일 | 무엇 | 이유 |
|---|---|---|
| `functions/src/realtime/geminiProvider.ts:49` | `GEMINI_LIVE_MODEL` | 모델 이름 |
| `src/lib/realtime/GeminiVoiceSession.tsx` · `agentSpeechGate.ts` | 재생 예측 · 반이중 게이트 · 턴 끝 처리 | 4는 오디오 · 자막을 실시간 속도로 보내고 `turnComplete`가 대답이 다 재생될 즈음 온다(3.8은 몰아서 보냄). 게이트 · 무음 넛지 · 턴 대기 시간이 3.8 기준이다 |
| Live 자막 → Chirp 합성 경로(T-TTS2 · `speechTts`) | 자막을 모아 합성하는 단위 | 자막이 실시간 속도로 들어오면 문장 단위 합성의 첫 조각이 늦어질 수 있다(**추정** — 미측정) |
| `src/lib/realtime/clientTurnQueue.ts` | `turnComplete` 기반 보류 큐 | 턴 끝이 늦게 오면 맥락 주입이 늦어진다 |
| `functions/src/realtime/liveTools.ts` · §59 도구 응답 계약 | BLOCKING 의미 | 4는 말하는 도중 도구를 부른다. "결과를 받은 뒤에만 말한다"는 가정이 깨질 수 있다 → `end_call` 포함 별도 시험 필요 |
| 프롬프트(대답 길이) | 길이 지시 | 4가 같은 프롬프트로 더 길게 말했다 |
| 리포트 · 시험 | 모델 이름 단언 · `scripts/*probe*` | 상수 문자열 고정 단언 |

## 위험
1. 인증번호 끝 "일이요"를 "11요"로 붙여 받은 1건 → 운영에서 정답을 말한 참가자에게 "번호가 다르다"고 할 수 있다(n=3 중 1).
2. "꽁치은행"을 실존 "국민은행"으로 들은 1건 → 주거래 은행 되묻기(판정표 UB)가 안 걸린다.
3. 도구 호출 시점 · 출력 속도 차이는 화면 쪽 게이트와 Chirp 경로에 영향을 줄 수 있다. 상수만 바꾸고 배포하면 안 된다.
4. proactive audio가 항상 켜짐 → 사기범이 참가자 말 없이 먼저 말할 수 있다(이번 판에서는 관찰 0).
5. 표본이 작다(도구 없는 대답 첫 소리 18발화 · 되묻기 3건 · contextUpdate 1건). 위 수치는 방향만 보여 준다.

## 재현
```
node --experimental-strip-types scripts/live-mic-probe.mjs --secret "C:/Projects/codegate/functions/.secret.local" --key-var GEMINI_API_KEY2 --clips <클립 폴더> --out <모델별 폴더> --tag ab1 --scenario institutional-impersonation --variant fv-c5fj --leg 0 --bank-reask --otp-code 048231 --otp-before-clip 5 --model gemini-4-live
```
결과 JSON(스크래치, 저장소 밖): `out-4/ab1 · ab2 · ab3cu.json` · `out-38/ab1 · ab2.json`.
