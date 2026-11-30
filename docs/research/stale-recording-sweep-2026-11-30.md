# 시작 안 한 사전 세션(created) 녹음 폐기 — 판정표 (2026-11-30)

> 상태: **확정** — 사용자 결정 2026-11-30(오케스트레이터 전달 원문): C3 "24시간 (Recommended)" · C5 "고치기 (Recommended)"
> 발단: 운영 DB 점검(S1) — 통화를 시작하지 않은 `created` 세션에 녹음(`voice_input.webm`)이 영구 잔존 1건.

## ⛔ 금지
- 목소리 프로필 녹음(`users/{uid}/voiceProfiles/{profileId}/`) · 챌린지 복제 음성은 건드리지 않는다.
- 진행 중인 클론 대기 · 녹음 직후 사전 세션을 끊지 않는다.
- 새 삭제 코드를 만들지 않는다 — 기존 `onSessionEnded` → `purgeSession`(guardrails) 경로만 쓴다.
- 운영 DB의 그 1건은 손대지 않는다(배포 뒤 예약 함수가 처리하는지 오케스트레이터가 확인).

## 1. 코드로 확인한 사실

| 항목 | 사실 | 근거 |
|---|---|---|
| `created` 문서를 만드는 곳 | `createVoiceClone`만(문서가 없을 때 `status: "created"` · `createdAt` · voiceId) | `functions/src/voice/index.ts:86-93` |
| 녹음 위치 | `users/{uid}/sessions/{sid}/voice_input.webm` — 클라가 **먼저** 업로드한 뒤 `createVoiceClone` 호출 | `voice/index.ts:34` · `src/app/onboarding/record/page.tsx:191-196` |
| 사전 세션 id 수명 | 탭 범위 `sessionStorage`만 — 탭을 닫으면 다시 이어 쓸 길 없음 | `src/lib/recording/pendingSession.ts:44-51` |
| `created` → `active` | `createSession`이 사전 id를 채택해 `status: "active"` · `createdAt: now`로 덮어씀(merge) | `session/index.ts:226-241 · 302-313` |
| 목소리 프로필 녹음 | `saveVoiceProfile`이 사전 세션 녹음을 **복사**(`voiceProfiles/…`) 뒤 사전 세션을 `purgeSession`으로 폐기 | `challenge/voiceProfiles.ts:59-104` |
| 챌린지 복제 | 프로필 녹음 사본으로 챌린지 전용 새 클론 — 사전 세션 voiceId 재사용 0 | `challenge/index.ts:183-220` |
| 폐기 경로 | `status` → `ended` 쓰기 → `onSessionEnded` → `claimSessionPurge`(PC) → `purgeSession` = `users/{uid}/sessions/{sid}/**` 삭제 · voiceId 삭제 · `deletionLogs` · voiceId 필드 삭제 | `guardrails/index.ts:73-150` · `guardrails/purge.ts` |
| 기존 예약 함수 | `endStaleSessions`는 `status == "active"`만 조회 · `created` = S1 유지 | `session/staleSweep.ts` · `staleSweepSchedule.ts` |
| 클론 준비 최대 | `createVoiceClone` 제한 240초(GSV `/prepare` 콜드 스타트 약 3분) | `voice/index.ts:38-40` |
| 개인정보처리방침 | "목소리 녹음 파일: 해당 훈련이 끝나면 바로 삭제" · 시작 안 한 녹음의 기간 문구 없음 | `src/lib/legal/legalContent.ts:95` |
| 색인 | `sessions(status ASC, createdAt ASC)` — `status == "created"` 조회도 같은 색인 | `firestore.indexes.json` |

⇒ 사전 세션 녹음은 **세션 종료를 영영 타지 않으면** 지워질 길이 없다. 프로필 · 챌린지 녹음은 다른 경로라 사전 세션 폐기의 사정거리 밖이다(시험으로 경로 서로소를 단언).

## 2. 판정표 C (created 사전 세션 · 트랜잭션 안에서 다시 읽은 값)

기점 = `max(createdAt, 문서 updateTime)` — 같은 사전 id로 다시 녹음(`createVoiceClone` 재호출)하면 `createdAt`은 그대로지만 문서가 다시 쓰여 `updateTime`이 새로워진다.

| # | If | Then |
|---|---|---|
| C1 | `status` ≠ "created" | 이 표 밖(active = 기존 S1~S4 · ended = 유지) |
| C2 | created ∧ `uid`가 문자열 아님 ∨ 기점이 숫자 아님 | 유지(fail-closed — 잘못된 접두를 지우지 않는다) |
| C3 | created ∧ 지금 < 기점 + **`STALE_PRESESSION_MS` = 24시간** | 유지 — 클론 대기(≤ 4분) · 녹음 뒤 시나리오 고르기 · 프로필 저장 전 |
| C4 | created ∧ 지금 ≥ 기점 + `STALE_PRESESSION_MS` | 종료 — `status: "ended"` · `endReason: "limit_reached"` · `endedAt` → `onSessionEnded`가 폐기 · `deletionLogs` |
| C5 | (같은 탭) C4로 끝난 사전 id로 다시 녹음 → `createVoiceClone`이 ended 문서에 voiceId를 덧씀 | `createVoiceClone`이 `ended` ∧ `scenarioId` 없음(= 시작 안 한 사전 세션) 문서면 새 `created` 문서로 다시 씀(merge 없이 · `createdAt` 새로 · `purgeClaimedAt` 사라짐 → 다음 C4에서 다시 폐기). `scenarioId` 있는 ended(실제 훈련 세션)는 종전 동작 |

C5 수정 전에는: 탭을 24시간 넘게 열어 둔 뒤 다시 녹음 → 새 녹음 · 새 클론이 `ended` + `purgeClaimedAt` 문서 밑에 남고(다시 폐기될 길 없음 = 이번 결함 재발) `createSession` · `saveVoiceProfile`은 둘 다 거절(막다른 길).

## 3. 알려진 한계(이 변경 범위 밖)
- 녹음만 올라가고 `createVoiceClone`이 문서를 쓰기 전에 실패한 경우(문서 0) — Firestore 쿼리로 찾을 수 없다.
- `saveVoiceProfile`이 이미 폐기한 사전 세션(created 그대로)은 C4에서 대상 0인 `deletionLogs` 1장을 더 남긴다.
- C4 커밋과 `createSession`(채택 검사 통과 뒤 · 커밋 전 몇 초)이 겹치면 `active`가 폐기된 문서를 덮을 수 있다 — 기점 + 기준 시간이 지난 사전 id에서 그 몇 초가 겹칠 때만.

## 4. 구현 (판정표 C 그대로)
| 곳 | 변경 |
|---|---|
| `functions/src/session/staleSweep.ts` | `STALE_PRESESSION_MS`(24시간) · `judgeStalePresession`(C1~C4) · `stalePresessionCreatedBeforeMs` · `isEndedPresession`(C5) — 잎 모듈 그대로 |
| `functions/src/session/staleSweepSchedule.ts` | 같은 쿼리 · 트랜잭션 재판정 · `ended` 쓰기를 `sweep(status, …)`로 묶고 `created`도 한 번 더(각 limit 200 · 같은 복합 색인). 기점에 트랜잭션 재읽기 스냅숏 `updateTime` |
| `functions/src/voice/index.ts` | C5 — `ended` ∧ 시나리오 없음 문서면 `merge` 없이 새 `created` 문서 |
| 폐기 | 새 삭제 코드 0 — `ended` 쓰기 → 기존 `onSessionEnded`(PC 선점 · `purgeSession` · `deletionLogs` · voiceId 클리어) |

## 5. 검증
| 항목 | 결과 |
|---|---|
| 단위 시험 `session/__tests__/stalePresessionSweep.test.ts` | 8건 — 재현 · C1 · C2 · C3(재녹음 updateTime) · C4 경계 · C5 · 프로필 경로 서로소 · 배선 |
| 역검증 | 빌드 산출물에서 C4를 keep으로 바꾸면 새 시험 2/8 fail(재현 · C4 경계) · 되돌리면 8/8 |
| 에뮬레이터 스모크 | `scripts/emulator-stale-session-sweep-smoke.mjs` 15/15(1차 13/15 = 기존 active 행의 onSessionEnded 콜드 스타트 지연 → 재실행 통과). C4 행은 프로세스 `Date.now` +25시간으로 실행(에뮬레이터는 updateTime을 꾸밀 수 없다) — 사전 세션 녹음 삭제 · deletionLogs 1 · voiceId 클리어 · **프로필 녹음 그대로** · uid 없는 created 유지 |
| 미검증 | C5(`createVoiceClone` 다시 쓰기)는 단위 배선 단언만 — 콜러블을 에뮬레이터로 부르지 않았다 |
