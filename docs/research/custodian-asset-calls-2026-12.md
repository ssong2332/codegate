# 백지안 — 자산 보호 둘째 통화 두 개 (sc-b5j8)

2026-12-27 · **글과 코드만 썼다. 컴파일 · 시험 · 통화는 하지 않았다.** 등록도 하지 않았다. 코드: `functions/src/scenarios/characters/sc-b5j8.asset.native.ts` · 사람과 순서의 정본은 [자산 보관 담당 봇](custodian-bot-2026-12.md) 1 · 2절이다.

| 통화 | 앞 통화에서 한 일 | 글에 넣는 말 | 끊는 횟수 |
|---|---|---|---|
| fv-k9ra#1 | 현금 출금 예약 | "출금 예약" · "예약한 현금" | 3 · 3 |
| fv-t8ga#1 | 금 구매 | "금 구매" · "산 금" | 3 · 3 |

글은 기관 사칭 둘째 통화와 한 글자도 다르지 않다. 정본 문서가 "자산 보호 두 통화는 순서가 같아 글을 다시 쓰지 않아도 된다"고 정해 두었다. 앞 통화의 사람은 권도하(sc-f3n6)이고, 소속을 금융감독원으로 맞췄다. 문자(`asset-remaining-safe-account`) · 이체 화면은 지금 것 그대로다.

## 앱 설정
기관 사칭 둘째 통화와 같다: 문자 하나(transfer → 남은 예금 보관 계좌), `has`는 이체 화면만, 세 번 이어서 거절하면 끊음, 끝말은 차분히.

## 등록 값
지금 덩어리에서 한 줄만 바꾼다: `scenarioIds: ["institutional-impersonation", "asset-protection-notice-call"]`. 자리(`custody-staff`)와 행동 값은 같다.

## 공용 파일에 필요한 것
1. **export 필요** (`sc-b5j8.bot.ts`): `const call` 앞에 `export`. 없으면 컴파일되지 않는다.
2. **등록** (`characters/index.ts`): `sc-b5j8.bot.ts`가 이 파일을 import하면 서로 부르게 되어 `call`이 빈 채로 읽힌다. `SCAMMER_BOTS`에서 `SC_B5J8_BOT` 대신 `{ ...SC_B5J8_BOT, native: { ...SC_B5J8_BOT.native, ...SC_B5J8_ASSET_CALLS } }`를 넣는다. 대환 대출 묶음(`SC_B5J8_LOAN_CALLS`)도 같은 자리다.
3. **더 짧은 길**: 이 파일을 지우고 `sc-b5j8.bot.ts`의 `native`에 `"fv-k9ra#1": call("출금 예약", "예약한 현금"), "fv-t8ga#1": call("금 구매", "산 금")`을 넣어도 결과가 같다. 이러면 1 · 2번이 필요 없다.
4. **시험**: `nativeCalls.test.ts` CB1은 백지안의 통화가 둘뿐이고 fv-k9ra · fv-t8ga에는 배정이 없다고 본다. 그 줄을 고치고 CALLS에 `...SC_B5J8_ASSET_CALLS`를 넣는다. `scammerCharacters.test.ts` SC1의 허용 줄에 자산 보호를 더한다.

## 정할 것
- "수사관이 아닌데 왜 전화했느냐"는 답은 수사관과 먼저 통화한 사람에게 맞춘 글이다. 자산 보호는 앞 사람도 금융감독원이라 이 물음이 거의 나오지 않는다(추정) → **권함: 그대로 둔다.**
