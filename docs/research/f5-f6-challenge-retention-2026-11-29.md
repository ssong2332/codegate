# F5 · F6 — 목소리 프로필 폐기 때 결과 남기기 · 동의 뒤 1시간 보장 (2026-11-29)

근거: A01 점검 `report.md` L13 · L14 · F5 · F6(저장소 밖 `.artifacts/handoff/A01/report.md` 79 · 80행).
사용자 결정(2026-11-29): F5 "결과는 남기고 음성만 삭제" · F6 "동의 뒤 1시간 보장".

## 금지
- 표에 없는 상태를 임의로 정하지 않는다 — 아래 "열린 행"으로 보고한다.
- 링크 만료(3일) · 기본 보존(3일) 값은 바꾸지 않는다(`shared/constants.ts` 같음 고정 시험 유지).

## 판정표 VD2′ — 프로필 삭제 · 만료 때 그 프로필로 만든 챌린지(`voiceProfileRules.ts` `selectChallengesForProfile`)

| 행 | If (챌린지 상태) | Then | 종전 대비 |
|---|---|---|---|
| VD2-a | `deleted` | 건너뜀 | 같음 |
| VD2-b | `completed` ∧ 음성 아직 남음(`retentionPurgedAt` 부재) | **음성만 폐기** = 판정표 RT3과 같은 함수(`purgeChallengeVoice`): 클론 · `voiceId` · 받는 분 정보 삭제, `retentionPurgedAt` 표식. 상태 · `resultSummary` · 공유 동의는 남는다 | **바뀜**(종전 = `deleted`, 목록에서 사라짐) |
| VD2-c | `completed` ∧ 이미 음성 폐기(`retentionPurgedAt` 있음) | 건너뜀(지울 음성 없음 · 재실행 멱등) | **바뀜**(종전 = `deleted`) |
| VD2-d | `pending` · `consented` · `in_progress` · `reported` · (그 밖) | 전부 폐기 = `purgeChallenge` → `deleted`(링크 무효) | 같음 |

열린 행(사용자 결정 범위 밖 — 종전 유지, 보고):
- `reported`: 결과가 있을 수도(완료 뒤 신고) 없을 수도(동의 전 신고) 있다. 종전대로 `deleted`.
- `consented` · `in_progress`: 받은 사람이 체험 중일 수 있다. 종전대로 `deleted`(음성이 없으니 이어 갈 수 없다).

## 판정표 CR — 동의 때 보존 시각(`purge.ts` `retentionAfterConsent`, `consentChallenge` 트랜잭션)

| 행 | If | Then |
|---|---|---|
| CR1 | 동의 시각 + 1시간 ≤ 현재 `retentionDeleteAt` | 그대로(대부분 — 3일 창 앞부분에 동의) |
| CR2 | 동의 시각 + 1시간 > 현재 `retentionDeleteAt` | `retentionDeleteAt` = 동의 시각 + 1시간(최대 1시간 연장) |
| CR3 | 재개(`resume`) · 거절 | 쓰지 않음(첫 동의 `create`에서만 · 연장은 한 번) |

설계 선택: 보존 폐기 스캔(`purgeExpiredChallenges`)에 "동의 시각 + 1시간"을 따로 넣는 대신, 동의 순간에 `retentionDeleteAt` 하나를 늘린다.
이 값을 읽는 세 곳(보존 스캔 쿼리 · `consentGate` 재개 판정 · `createRealtimeCall` `withinRetention`)이 그대로 따라온다 — 판정 코드 변경 0.
판정을 스캔에 넣으면 `createRealtimeCall`의 재개 거절도 같이 고쳐야 해 두 곳이 된다.

남는 한계: 보존 스캔이 하루 1회라 실제 음성 폐기는 연장 시각 뒤 최대 24시간 늦을 수 있다(종전과 같은 성질). 통화 상한 20분이라 1시간 안 통화 도중 폐기는 없다.

## 문구
- 개인정보처리방침 보유 기간: "받는 분이 기간 끝 무렵 동의하면 동의 뒤 최대 1시간 더 보관" 1줄 · 프로필 삭제 문장에 "이미 끝난 훈련은 결과만 남기고 목소리 정보를 삭제" 반영.

## 참고 — S1 운영 점검 "보존 만료 음성 폐기 성공 기록 0"
판정 로직(`selectChallengesToPurge`)은 바꾸지 않았다. 연장은 `retentionDeleteAt` 값만 늦춘다. 11-30 재확인 항목은 그대로 남는다.
