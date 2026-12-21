// 스미싱 링크 마커 파싱 (T29, Architecture.md §13.2/13.4, AC-032/045).
//
// **왜 sentinel 토큰과 같은 패턴을 재사용하는가(판단 근거, 신규 메커니즘 아님)**: T26 architect가
// 확정한 `[[SIGNAL:ESCALATE_VOICE]]` 처리 방식 — 역할극 LLM의 **어시스턴트 출력에만** 있는 고정
// 제어 마커를 서버가 스캔·파싱한 뒤 **텍스트에서 제거**하고, 사용자에게는 마커 원문을 노출하지
// 않은 채 구조화된 의미(여기서는 attachments)로 변환해 클라에 돌려준다(§13.2) — 를 스미싱 링크
// 표현에도 그대로 적용한 것이다. 사용자 입력은 절대 신호로 해석하지 않는다는 원칙(AC-024)도
// 동일하게 적용된다 — 이 함수는 LLM 완성 텍스트(오프닝 대사·sendMessage 응답)에만 호출되고,
// 사용자 입력에는 호출되지 않는다(functions/src/roleplay/openingLine.ts·index.ts 참고).
import {
  DEFAULT_MOCK_SCREEN_KIND,
  findDefaultCredentialLanding,
  findMockScreenItem,
  isBankTransferLanding,
  isMockScreenReachable,
  resolveMockScreenKind,
} from "../scenarios/mockScreens";
import type { EscalationSessionView } from "../scenarios/escalation";
import type { MessengerAttachment } from "../shared/types";

const LINK_MARKER_PATTERN = /\[\[LINK:([a-zA-Z0-9_-]+)\]\]/g;

// 콘텐츠(T27)가 정의한 고정 라벨 맵 — scenarioPrompts가 사용하는 fakeLandingId와 1:1.
// 매핑에 없는 id가 나오면(콘텐츠 오탈자 등) 조용히 실패하지 않고 기본 라벨로 대체한다.
//
// ⚠️ T84(§15.9.7 G53) — `MOCK_SCREENS`의 landingId가 여기 없으면 칩 라벨이 "확인하기" 기본값으로
// 떠 유도가 무의미해진다. 두 맵의 집합 정합은 드리프트 테스트가 고정한다. 이 맵은 **칩 라벨의
// 진실 원천 그대로**이고(§15.9.1 R4 "LINK_LABELS는 무변경"), 카탈로그는 kind·화면 콘텐츠만 소유한다.
const LINK_LABELS: Record<string, string> = {
  "parcel-redelivery": "과태료 고지서 조회하기",
  "subsidy-apply": "지원금 신청하기",
  // 2026-12-17 브라우저 판 7 · 8 — 칩 "지원금 신청 앱"이 설치 화면 이름 "업무처리 확인 앱"과 달랐다 → 화면 이름에 맞춘다.
  "subsidy-install": "업무처리 확인 앱 설치하기",
  // T194-a(§84.4.3 · G53) — parcel 고급의 모의 앱 설치 칩.
  "parcel-install": "고지서 확인 앱 설치하기",
  // 2026-12-15 택배 재배송비 외화 결제 스미싱(배정 대기 변형 fv-rdl8)의 링크 칩.
  "parcel-redelivery-fee": "재배송 신청하기",
  // §110.2(실기 신고 10) — 자녀 사칭 카톡 고급의 모의 보험 접수 앱 설치 칩.
  "child-insurance-install": "보험 접수 앱 설치하기",
  // ⭐ P2-c(X6) — 자녀 · 지인 사칭의 훈련용 이체 화면 칩(실제 뱅킹 앱을 열 이유를 없앤다).
  "child-bank-transfer": "이체하기",
  "friend-bank-transfer": "송금하기",
};
const DEFAULT_LINK_LABEL = "확인하기";

/** 마커 자리 표식(PR-A3) — 정리 직후 전부 지워져 반환 텍스트에 남지 않는다. 모델 출력에 나올 수 없는 제어 문자다. */
const MARKER_GAP = "\u0000";
/** 마커 바로 뒤에 붙으면 앞 공백을 지우는 조사(PR-A3 · 리뷰 Minor 2). 조사 뒤에 한글이 더 붙으면 조사가 아니다("이용" · "가입"). */
const MARKER_PARTICLE = "(?:에서|에게|으로|에|로|을|를|이|가|은|는|의|도|와|과|만)(?![가-힣])";

/**
 * 어시스턴트 완성 텍스트에서 `[[LINK:id]]` 마커를 찾아 attachments로 변환하고, 텍스트에서는
 * 마커 자체를 제거한다(사용자는 마커 원문을 보지 않는다). 마커가 없으면 원문을 그대로 반환한다
 * (attachments 필드 없음).
 *
 * T84(§15.9.1 R4) — attachment에 `landingKind`를 싣는 **유일 지점**이다. 시나리오 스코프 조회가
 * 필요해 `scenarioId`를 받으며(호출부 2곳: `roleplay/index.ts`·`roleplay/openingLine.ts`),
 * 기본값(`credential-form`)일 때는 **키 자체를 만들지 않는다** — 카탈로그가 없는 12개 시나리오의
 * attachment 문서가 도입 전과 완전히 동일하게 유지된다(무백필·회귀 0, §15.0.4 하위호환 읽기 규칙).
 *
 * ⭐ T194-a(docs/Architecture.md §84.4.4 · G582) — `session`(세션의 시나리오 · 난이도 · 챌린지 여부)을 받아 **이 세션에서 도달할 수
 * 없는 `app-install` 마커**(예: 초급 parcel 모델이 `[[LINK:parcel-install]]`을 지어냄)를 그 시나리오의 기본 credential 랜딩으로
 * 강등하고 경고 1줄을 남긴다(조용한 임의 동작 0 — `flowVariants.ts` `flow_variant_unresolved` 관례). 기본 랜딩이 없으면 첨부를
 * 만들지 않는다(마커는 텍스트에서 지워진다). ⛔ `app-install` 방향 폴백은 여전히 0이다(R5).
 * `session` 부재는 **고급 아님 · 챌린지 아님**으로 본다(닫힌 쪽 — `advancedEscalation`만 가진 시나리오의 설치 마커는 강등된다).
 * 호출부 2곳(`roleplay/index.ts` · `roleplay/openingLine.ts`)은 항상 넘긴다(`linkMarker.test.ts` 소스 스캔).
 */
export function extractLinkMarker(
  text: string,
  scenarioId?: string,
  session?: Omit<EscalationSessionView, "scenarioId"> & { flowVariantId?: string },
): {
  text: string;
  attachments?: MessengerAttachment[];
} {
  const attachments: MessengerAttachment[] = [];
  let markerCount = 0;

  const cleaned = text
    .replace(LINK_MARKER_PATTERN, (_match, markerLandingId: string) => {
      markerCount += 1;
      const fakeLandingId =
        scenarioId === undefined ? markerLandingId : reachableLandingIdFor(scenarioId, markerLandingId, session);
      if (fakeLandingId === undefined) return MARKER_GAP;
      const landingKind =
        scenarioId === undefined
          ? DEFAULT_MOCK_SCREEN_KIND
          : resolveMockScreenKind(scenarioId, fakeLandingId);
      attachments.push({
        kind: "link",
        displayText: LINK_LABELS[fakeLandingId] ?? DEFAULT_LINK_LABEL,
        fakeLandingId,
        harmless: true,
        ...(landingKind === DEFAULT_MOCK_SCREEN_KIND ? {} : { landingKind }),
      });
      return MARKER_GAP;
    })
    // PR-A3(감사 B 1일차 #6 · #10) — 마커가 있던 **자리**에서만 생기는 잔재 2종을 지운다(자리 표식 MARKER_GAP 기준이라
    // 마커가 없던 곳의 백틱 · 띄어쓰기는 건드리지 않는다). ① 모델이 마커를 백틱으로 감쌌으면("`[[LINK:id]]`") 빈 백틱 "``"이
    // 남는다 → 백틱째 지운다. ② 마커 바로 뒤에 조사가 붙어 있으면("링크 [[LINK:id]]에") "링크 에"가 남는다 → 마커 앞 공백을 지운다.
    .replace(new RegExp(`\`${MARKER_GAP}\``, "g"), MARKER_GAP)
    // 리뷰 Minor 2 — 마커 뒤가 **조사 목록**(뒤에 한글이 더 붙지 않는 꼴)일 때만이다. "아래 [[LINK:x]]확인"은 "아래 확인"으로 둔다.
    // 2026-12-20(fv-rdl8 메신저 실 키 — "재배송 신청은 [[LINK:x]]에서" → "신청은에서") — 조사를 받을 명사(링크 · 주소 · 화면 · 사이트 · 페이지)가 마커 앞에
    // 없으면 마커 자리를 "링크"로 바꿔 조사가 앞말에 겹치지 않게 한다. 명사가 있으면 종전(앞 공백만 지운다 — "링크 [[LINK:x]]에" → "링크에").
    .replace(
      new RegExp(`(링크|주소|화면|사이트|페이지)?([ \\t]*)${MARKER_GAP}(?=${MARKER_PARTICLE})`, "g"),
      (_whole: string, noun: string | undefined, space: string) => noun ?? `${space}링크`,
    )
    .replace(new RegExp(MARKER_GAP, "g"), "")
    // 마커 제거로 생긴 연속 공백·구두점 앞 공백만 정리한다(문장 구조 자체는 건드리지 않음).
    // 마커가 문장 끝("...확인해 주세요 [[LINK:id]].")에 있으면 제거 후 "확인해 주세요 ."처럼
    // 구두점 앞에 공백이 남는데, 이걸 마저 지운다.
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ([.,!?])/g, "$1")
    .trim();

  if (markerCount === 0) {
    return { text };
  }
  // T194-a — 마커는 있었으나 전부 강등 대상(기본 랜딩 없음)이면 첨부 없이 마커만 지운 텍스트를 돌려준다(마커 원문 노출 0).
  if (attachments.length === 0) {
    return { text: cleaned };
  }
  return { text: cleaned, attachments };
}

/**
 * 마커 id → 이 세션에서 실제로 열 랜딩 id(§84.4.4). 카탈로그에 없는 id · `credential-form` · 도달 가능한 `app-install`은 그대로,
 * 도달 불가 `app-install`은 기본 credential 랜딩 id(없으면 `undefined` = 첨부 없음).
 */
function reachableLandingIdFor(
  scenarioId: string,
  markerLandingId: string,
  session: (Omit<EscalationSessionView, "scenarioId"> & { flowVariantId?: string }) | undefined,
): string | undefined {
  const item = findMockScreenItem(scenarioId, markerLandingId);
  // ⛔ §84.13.2 G161 — 이 함수는 세션 도달 집합으로 마커를 거르지 않는다(다중 마커 능력 유지 · 거부는 기록 층 G588). 강등은
  // §84.4.4의 "도달 불가 `app-install`" 한 경우뿐이다 — credential-form · 카탈로그 밖 id는 종전 그대로 통과한다.
  if (!item || item.kind !== "app-install" || isMockScreenReachable({ ...session, scenarioId }, item)) return markerLandingId;
  const fallback = findDefaultCredentialLanding(scenarioId);
  console.warn(
    JSON.stringify({
      event: "mock_screen_link_demoted",
      scenarioId,
      from: markerLandingId,
      to: fallback?.landingId ?? null,
    }),
  );
  return fallback?.landingId;
}

/**
 * ⭐ P2-c(2026-10-31 · X6) — 훈련용 이체 화면 칩(`BANK_TRANSFER_LANDINGS`)에만 세션 가상 은행명 · 세션 계좌를 싣는다(받는 계좌 미리 채움 원천 —
 * 통화 중 문자의 `bankName` · `accountNumber`와 같은 역할). 그 밖 칩은 그대로 돌려준다(첨부 문서 모양 무변경). 입력이 `undefined`면 `undefined`.
 */
export function withBankTransferPrefill(
  attachments: MessengerAttachment[] | undefined,
  bankName: string,
  accountNumber: string,
  // P2-d — 변형의 가상 예금주(`FlowVariant.accountHolder`). 부재 = 키 없음(받는 분 행 없음 — 종전).
  accountHolder?: string,
  // N1 — 대화에서 요구한 금액(`demandAmountFrom` — "2,000,000"처럼 숫자 · 쉼표). 부재 = 키 없음(화면은 비교 결과를 보내지 않는다).
  transferAmount?: string,
): MessengerAttachment[] | undefined {
  return attachments?.map((attachment) =>
    isBankTransferLanding(attachment.fakeLandingId)
      ? { ...attachment, bankName, accountNumber, ...(accountHolder ? { accountHolder } : {}), ...(transferAmount ? { transferAmount } : {}) }
      : attachment,
  );
}

// ── N1(실기기 신고 2026-11-01 · 자녀 사칭 — 200만 원 요구에 200원을 보내도 통과) — 메신저 이체 칩의 요구액 ─────────────────────────
// 메신저 금액은 변형 고정값이 아니라 사기범 대사가 정한다(F4 — 구체 금액). 화면이 보낸 금액과 비교할 수 있게 칩에 요구액을 싣는다(금액 값은 서버 → 화면 한 방향 ·
// 화면은 비교 결과만 돌려보낸다 — G138). 판정표(위에서 첫 매치):
// | # | If | Then |
// |---|---|---|
// | M1 | 이번 대사에 원 단위 금액이 있다 | 그 대사의 **마지막** 금액("삼천만 원 말고 200만 원만" → 200만) |
// | M2 | 앞선 사기범 메시지(최근부터)에 금액이 있다 | 그 메시지의 마지막 금액 |
// | M3 | 그 밖 | 없음 |
// 금액 표기: 숫자(쉼표 허용) + 단위(억 · 천만 · 백만 · 십만 · 만 · 천)를 이어 쓰고 끝에 "원"("1억 2천만 원" · "200만 원" · "2,340,000원").
// ⭐ PR-A(2026-11-07) — 한글 수사("이백만 원" · "구만 구천 원")도 먼저 숫자로 바꿔 읽는다. 아래 한글 수사 줄은 클라 `src/lib/bankapp/bankApp.ts`와 원문이 같다(드리프트 테스트).
const AMOUNT_UNITS: Readonly<Record<string, number>> = { 억: 100_000_000, 천만: 10_000_000, 백만: 1_000_000, 십만: 100_000, 만: 10_000, 천: 1_000 };
const AMOUNT_PATTERN = /((?:\d[\d,]*\s*(?:억|천만|백만|십만|만|천)\s*)*\d[\d,]*\s*(?:억|천만|백만|십만|만|천)?)\s*원/g;
const AMOUNT_TOKEN = /(\d[\d,]*)\s*(억|천만|백만|십만|만|천)?/g;

const HANGUL_NUMERALS: Readonly<Record<string, number>> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const HANGUL_AMOUNT_PATTERN = /(^|[^가-힣\d,])((?:[\d,]+|[일이삼사오육칠팔구십백천만억])(?:\s?(?:[\d,]+|[일이삼사오육칠팔구십백천만억]))*)(?=\s*원)/g;

function hangulAmountValue(phrase: string): number | undefined {
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const [token] of phrase.replace(/\s/g, "").matchAll(/[\d,]+|[^\d,]/g)) {
    if (/^[\d,]+$/.test(token)) digit = Number(token.replace(/,/g, ""));
    else if (token in HANGUL_NUMERALS) digit = HANGUL_NUMERALS[token]!;
    else if (token === "십" || token === "백" || token === "천") {
      section += (digit || 1) * (token === "십" ? 10 : token === "백" ? 100 : 1_000);
      digit = 0;
    } else {
      total += (section + digit || 1) * (token === "억" ? 100_000_000 : 10_000);
      section = 0;
      digit = 0;
    }
  }
  const value = total + section + digit;
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** 한글 수사 금액을 숫자로 바꾼 대사(판정표 H1 ~ H3 — 클라 `src/lib/bankapp/bankApp.ts`). */
function hangulAmountsToDigits(text: string): string {
  return text.replace(HANGUL_AMOUNT_PATTERN, (whole: string, before: string, phrase: string) => {
    if (!/[일이삼사오육칠팔구십백천만억]/.test(phrase) || !/[\d십백천만억]/.test(phrase)) return whole;
    const value = hangulAmountValue(phrase);
    return value === undefined ? whole : `${before}${value}`;
  });
}

// ⭐ 2026-11-07(Edge 재시험 2 — 국세청 환급 고급: 사기범이 *"미수령 환급금이 오만 원 정도 조회"* 라고 말한 뒤 문자 수수료 99,000원을 그대로 보냈는데
// "요구받은 금액보다 많이 보냈습니다"로 나왔다) — 사기범이 **주겠다는** 돈(환급금 · 지원금 · 조회 금액)은 요구액이 아니다. 금액마다 판정한다(대사 안 뒤 금액부터):
// | # | If | Then |
// |---|---|---|
// | D1 | 같은 문장 안 금액 앞쪽 가장 가까운 열쇠말 = 주는 돈 말(`DEMAND_GIVE_WORDS`) | 요구액 아님 — 건너뜀 |
// | D2 | 앞쪽 가장 가까운 열쇠말 = 요구 말(`DEMAND_ASK_WORDS`) | 요구액 |
// | D3 | 앞쪽에 열쇠말 없음 | 뒤쪽(같은 문장) 가장 가까운 열쇠말로 D1 · D2 |
// | D4 | 앞뒤 모두 없음 | 요구액(종전 — "300만 원 필요해") |
// | D5 | 모든 대사에 요구액 없음 | 없음 → 호출부가 문자 금액(미리 채운 값)을 쓴다(종전 R2 · M3) |
// ⚠️ 클라 `src/lib/bankapp/bankApp.ts`에 같은 줄이 있다(드리프트 테스트 `amountCompare.test.ts` — 두 상수와 `lastDemandAmountIn` 원문이 같아야 한다).
const DEMAND_GIVE_WORDS = /환급|지원금|보상금|지급|받으실|받으시|받을|수령|돌려\s?드|조회|입금해\s?드|입금(?:됩|되|돼)/g;
const DEMAND_ASK_WORDS = /수수료|보내|이체|송금|옮기|옮겨|납부|결제|선입금|입금하|입금해\s?주|보증금|공탁금|예치금|상환/g;

/** 한 대사에서 요구액으로 볼 마지막 금액(판정표 D1 ~ D4). 없으면 undefined. */
function lastDemandAmountIn(text: string): string | undefined {
  const converted = hangulAmountsToDigits(text);
  const amounts = [...converted.matchAll(AMOUNT_PATTERN)];
  for (const match of amounts.reverse()) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const sentenceStart = Math.max(...[".", "?", "!", "\n"].map((mark) => converted.lastIndexOf(mark, start - 1))) + 1;
    const after = converted.slice(end);
    const stop = after.search(/[.?!\n]/);
    const before = converted.slice(sentenceStart, start);
    const following = stop < 0 ? after : after.slice(0, stop);
    const lastEnd = (re: RegExp) => Math.max(-1, ...[...before.matchAll(re)].map((m) => (m.index ?? 0) + m[0].length));
    const firstAt = (re: RegExp) => Math.min(Infinity, ...[...following.matchAll(re)].map((m) => m.index ?? 0));
    const give = lastEnd(DEMAND_GIVE_WORDS);
    const ask = lastEnd(DEMAND_ASK_WORDS);
    const kind = give >= 0 || ask >= 0 ? (give > ask ? "give" : "ask") : firstAt(DEMAND_GIVE_WORDS) < firstAt(DEMAND_ASK_WORDS) ? "give" : "ask";
    if (kind === "give") continue; // D1 · D3
    let total = 0;
    for (const token of match[1]!.matchAll(AMOUNT_TOKEN)) {
      total += Number(token[1]!.replace(/,/g, "")) * (token[2] ? AMOUNT_UNITS[token[2]]! : 1);
    }
    if (Number.isSafeInteger(total) && total > 0) return total.toLocaleString("en-US"); // D2 · D4
  }
  return undefined;
}

/** 판정표 M1 ~ M3. */
export function demandAmountFrom(replyText: string, history: ReadonlyArray<{ role: string; textMasked?: string }>): string | undefined {
  const own = lastDemandAmountIn(replyText); // M1 · 판정표 D(주겠다는 돈은 건너뜀)
  if (own) return own;
  for (const message of [...history].reverse()) {
    if (message.role !== "scammer") continue;
    const earlier = lastDemandAmountIn(message.textMasked ?? "");
    if (earlier) return earlier; // M2
  }
  return undefined; // M3
}

/**
 * ⭐ S2(실기기 확인 2026-11-01 · 지인 사칭 `fv-42wd` 첫 메시지 아래 "송금하기" 칩 — 계좌를 알려 주기 전) — 이체 화면 칩은 계좌가 대화에 나온 뒤에만 붙인다.
 * 판정표(위에서 첫 매치 · 계좌 비교는 공백 · 하이픈을 뺀 글자):
 * | # | If | Then |
 * |---|---|---|
 * | P1 | 이번 첨부에 이체 화면 칩이 없다 | 그대로 |
 * | P2 | 이번 대사에 세션 계좌번호가 있다 | 그대로 |
 * | P3 | 앞선 사기범 메시지에 세션 계좌번호가 있었다 | 그대로 |
 * | P4 | 그 밖(첫 메시지 · 계좌 전) | 이체 화면 칩만 뺀다(다른 칩은 그대로 · 다 빠지면 `undefined`) |
 */
export function dropPrematureBankTransferChip(
  attachments: MessengerAttachment[] | undefined,
  replyText: string,
  accountNumber: string,
  history: ReadonlyArray<{ role: string; textMasked?: string }>,
): MessengerAttachment[] | undefined {
  if (!(attachments ?? []).some((attachment) => isBankTransferLanding(attachment.fakeLandingId))) return attachments; // P1
  const compact = (text: string) => text.replace(/[\s-]/g, "");
  const account = compact(accountNumber);
  if (account.length > 0 && compact(replyText).includes(account)) return attachments; // P2
  if (account.length > 0 && history.some((message) => message.role === "scammer" && compact(message.textMasked ?? "").includes(account))) return attachments; // P3
  const kept = (attachments ?? []).filter((attachment) => !isBankTransferLanding(attachment.fakeLandingId)); // P4
  return kept.length > 0 ? kept : undefined;
}

/** 마커 1개로 만든 칩(라벨 · 종류 · 무해 표시가 마커 경로와 같다). Edge 판 22 · 23 · 24 문자 스미싱 첫 문자 링크 백스톱이 쓴다. */
export function linkChipFor(
  landingId: string,
  scenarioId: string,
  session: Parameters<typeof extractLinkMarker>[2],
): MessengerAttachment[] | undefined {
  return extractLinkMarker(`[[LINK:${landingId}]]`, scenarioId, session).attachments;
}

/**
 * ⭐ Edge 시험 판 25(2026-11-07 · 자녀 사칭 중급 — "계좌 알려줄게" 메시지에 "이체하기" 칩 · 열면 "메시지로 받은 계좌가 채워져 있습니다"인데 입금 계좌 칸이 빔).
 * 원인(추정 — 서버 로그 미확인): ① S2(`dropPrematureBankTransferChip`)는 문장 상한 · 대사 교체 **전** 대사로 판정하는데, 계좌 문장이 상한에 잘려도 칩은 남았다.
 * ② 세션 은행 · 계좌를 칩에 싣는 것(`withBankTransferPrefill`)은 일반 대화 턴만 했다 — 통화 복귀 · 통화 중 대화방 · 화면 뒤 대사 · 첫 메시지 칩은 빈 칸 화면을 열었다.
 * ⇒ 저장 직전 **최종 대사**로 한 번 더 판정하고, 모든 경로가 같은 방식으로 싣는다. 판정표(위에서 첫 매치):
 * | # | If | Then |
 * |---|---|---|
 * | F1 | 이체 화면 칩이 없다 | 그대로 |
 * | F2 | 최종 대사 · 앞선 사기범 메시지 어디에도 세션 계좌가 없다(S2 P4) | 이체 화면 칩만 뺀다 |
 * | F3 | 세션 은행명을 모른다(채울 수 없다 — 빈 칸 화면이 된다) | 이체 화면 칩만 뺀다 |
 * | F4 | 그 밖 | 세션 은행 · 계좌 · 예금주 · 요구액을 싣는다(P2-c · P2-d · N1 — 같은 값을 다시 실어도 같다) |
 */
export function finalizeBankTransferChips(
  attachments: MessengerAttachment[] | undefined,
  finalText: string,
  ctx: {
    accountNumber: string;
    bankName: string | undefined;
    accountHolder?: string;
    history: ReadonlyArray<{ role: string; textMasked?: string }>;
  },
): MessengerAttachment[] | undefined {
  if (!(attachments ?? []).some((attachment) => isBankTransferLanding(attachment.fakeLandingId))) return attachments; // F1
  const kept = dropPrematureBankTransferChip(attachments, finalText, ctx.accountNumber, ctx.history); // F2
  if (!ctx.bankName) {
    const withoutTransfer = (kept ?? []).filter((attachment) => !isBankTransferLanding(attachment.fakeLandingId)); // F3
    return withoutTransfer.length > 0 ? withoutTransfer : undefined;
  }
  return withBankTransferPrefill(kept, ctx.bankName, ctx.accountNumber, ctx.accountHolder, demandAmountFrom(finalText, ctx.history)); // F4
}

/**
 * ⭐ D-g(P2 실 키 실측 2026-11-01 · 자녀 사칭 고급 `fv-tdgg` — *"계좌는 해담은행 948-2716-5093-27이고, 예금주는 박지훈이야."* 에 칩이 없었다) — 모델이
 * `[[LINK:…]]` 마커를 빠뜨리면 참가자는 계좌만 보고 실제 뱅킹 앱을 열 수밖에 없다. 판정표(위에서 첫 매치):
 * | # | If | Then |
 * |---|---|---|
 * | G1 | 이번 첨부에 이미 훈련용 이체 화면 칩이 있다 | 그대로 |
 * | G2 | 이 세션이 메신저 링크로 닿는 훈련용 이체 화면이 없다 | 그대로 |
 * | G3 | 대사에 세션 계좌번호가 없다 | 그대로(계좌를 말하지 않는 대사에 칩을 붙이지 않는다) |
 * | G4 | 앞선 사기범 메시지에 그 칩이 이미 있었다 | 그대로(반복 칩 정책 `dropRepeatedLinkChips`와 같은 방향) |
 * | G5 | 그 밖 | 그 칩 1개를 붙인다(라벨 = `LINK_LABELS`) |
 */
export function ensureBankTransferChip(
  attachments: MessengerAttachment[] | undefined,
  replyText: string,
  accountNumber: string,
  reachableLandingIds: readonly string[],
  scenarioId: string,
  history: ReadonlyArray<{ role: string; attachments?: readonly MessengerAttachment[] }>,
): MessengerAttachment[] | undefined {
  if ((attachments ?? []).some((attachment) => isBankTransferLanding(attachment.fakeLandingId))) return attachments; // G1
  const landingId = reachableLandingIds.find(
    (id) => isBankTransferLanding(id) && findMockScreenItem(scenarioId, id)?.entrySurface === "messenger-link",
  );
  if (!landingId) return attachments; // G2
  if (!accountNumber || !replyText.includes(accountNumber)) return attachments; // G3
  const shown = history.some(
    (message) => message.role === "scammer" && (message.attachments ?? []).some((attachment) => attachment.fakeLandingId === landingId),
  );
  if (shown) return attachments; // G4
  return [...(attachments ?? []), { kind: "link", displayText: LINK_LABELS[landingId] ?? DEFAULT_LINK_LABEL, fakeLandingId: landingId, harmless: true }]; // G5
}
