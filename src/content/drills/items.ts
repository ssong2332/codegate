// 반복학습 · 완주 기획(docs/research/retention-and-completion-plan-2026-12.md 10.1절 · 11절 PR-1) — 판별 문항 은행 **틀**.
// 정적 배열(서버 · DB 0). 문항 내용은 PR-2(AI 초안) → 사용자 검수 → PR-3(`approved` 전환)에서만 채운다.
//
// | 규칙 | 내용 |
// |---|---|
// | R1 | `approved`인 문항만 화면에 나간다 — 모든 선택 함수가 `approvedItems`를 거친다(draft · rejected 노출 0) |
// | R2 | `approved`면 `reviewedBy` · `reviewedAt`(YYYY-MM-DD) 필수 |
// | R3 | 출처가 `real`이면 기관 · 날짜 · URL 필수 |
// | R4 | 실존 금융사 · 상표 · 실번호 · 실 URL 0 — 번호는 배정 불가 꼴(판정표 U), URL은 `.invalid`만 |
// | R5 | 노출할 문항이 있으면 `scam` · `safe` 둘 다 있어야 한다(정상 문자를 섞는다) |

export type DrillSource =
  | { kind: "scenario"; scenarioId: string }
  | { kind: "real"; org: string; date: string; url: string }
  | { kind: "original" };

export type DrillReviewStatus = "draft" | "approved" | "rejected";

export type DrillItem = {
  /** `dr-xxxx` — 고정 · 재사용 금지. */
  id: string;
  /** 문자 / 가짜 화면(텍스트 렌더). */
  kind: "sms" | "screen";
  /** 표시 발신자 — 실존 불가 번호 꼴 또는 번호 없는 표시. */
  sender: string;
  /** 본문 — 링크는 누를 수 없는 표시 글자만. */
  body: string;
  answer: "scam" | "safe";
  /** 해설 신호(최대 3). */
  signals: string[];
  explanation: string;
  source: DrillSource;
  reviewStatus: DrillReviewStatus;
  /** `approved`일 때 필수. */
  reviewedBy?: string;
  /** `approved`일 때 필수 — `YYYY-MM-DD`. */
  reviewedAt?: string;
  /** 맛보기(로그인 전)에 써도 되는가 — 강한 협박 문면은 false. */
  tasteEligible: boolean;
};

/** 형식 예시 1개(draft) — 화면에 나가지 않는다. 실제 문항은 PR-2 이후. */
export const DRILL_ITEMS: readonly DrillItem[] = [
  {
    id: "dr-0001",
    kind: "sms",
    sender: "070-1234-5678",
    body: "[Web발신] 고객님 택배가 주소 불명으로 보관 중입니다. 오늘 안에 확인하지 않으면 반송됩니다. parcel-check.invalid/x1",
    answer: "scam",
    signals: ["모르는 번호", "오늘 안에 하라는 재촉", "문자 속 링크로 확인하게 함"],
    explanation: "택배사는 문자 속 링크로 개인정보를 확인하게 하지 않아요. 링크를 누르지 말고 택배사 앱이나 대표번호로 직접 확인하세요.",
    source: { kind: "original" },
    reviewStatus: "draft",
    tasteEligible: true,
  },
];

const ID_FORMAT = /^dr-[0-9a-z]{4,}$/;
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** R1 — 화면에 나갈 수 있는 문항만. */
export function approvedItems(items: readonly DrillItem[] = DRILL_ITEMS): DrillItem[] {
  return items.filter((item) => item.reviewStatus === "approved");
}

/** 맛보기(로그인 전) 후보 — 승인 + `tasteEligible`. */
export function tasteCandidates(items: readonly DrillItem[] = DRILL_ITEMS): DrillItem[] {
  return approvedItems(items).filter((item) => item.tasteEligible);
}

/** 맛보기 1문항 — 후보가 없으면 null(화면은 "준비 중" 상태). `random`은 시험용 주입. */
export function pickTasteItem(items: readonly DrillItem[] = DRILL_ITEMS, random: () => number = Math.random): DrillItem | null {
  const pool = tasteCandidates(items);
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
}

/** FNV-1a 32비트 — 날짜 문자열 시드용(암호학적 목적 아님). */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * 오늘의 1분 문항 — 같은 날(`dateKey` = 한국 시간 `YYYY-MM-DD`)은 같은 문항들(날짜 시드),
 * 최근 7일 안에 본 문항(`recentSeenIds`)은 뒤로 미룬다. 승인 문항이 `count`보다 적으면 있는 만큼.
 */
export function pickDailyItems(
  dateKey: string,
  items: readonly DrillItem[] = DRILL_ITEMS,
  recentSeenIds: readonly string[] = [],
  count = 3,
): DrillItem[] {
  const seen = new Set(recentSeenIds);
  const ranked = approvedItems(items)
    .map((item) => ({ item, seen: seen.has(item.id), rank: hash32(`${dateKey}|${item.id}`) }))
    .sort((a, b) => Number(a.seen) - Number(b.seen) || a.rank - b.rank || a.item.id.localeCompare(b.item.id));
  return ranked.slice(0, count).map((r) => r.item);
}

// ── 검수 규칙 R2 ~ R5 ───────────────────────────────────────────────────────
// 실존 은행 이름은 화면 쪽 표 R · R′(`bankapp/withdrawAccounts.ts` `knownRealBankMentionsIn`)를 **받아서** 쓴다 — 이 파일은 잎 모듈(상대 import 0)이고
// 은행 이름을 두지 않는다(RB5 가드). 그 밖의 카드사 · 택배 · 쇼핑 상표는 서버 치환 표(`functions/src/guardrails/realCompanyNames.ts`)의 대표어만 옮긴 **최소 사본**이다.
const REAL_BRANDS =
  /(?:국민|삼성|현대|롯데|신한|하나|우리|비씨|BC)\s?카드|쿠팡|네이버|CJ대한통운|한진택배|롯데택배/i;
/** 배정 불가 번호 꼴(판정표 U1 ~ U5 — `functions/src/scenarios/__tests__/unassignableCallerNumber.test.ts`와 같은 정규식). */
const UNASSIGNABLE: readonly RegExp[] = [
  /^(?:02|0[3-6][1-5])-[01]\d{2,3}-\d{4}$/,
  /^010-[01]\d{3}-\d{4}$/,
  /^070-[01]\d{3}-\d{4}$/,
  /^1[79]\d{2}-\d{4}$/,
  /^\+86 10-[01]\d{3}-\d{4}$/,
];
const PHONE_LIKE = /\+86 10-\d{3,4}-\d{4}|\b0\d{1,2}-\d{3,4}-\d{4}\b|\b1\d{3}-\d{4}\b/g;
const URL_LIKE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi;

/** 문장 속 실존 은행 언급을 찾는 함수(`knownRealBankMentionsIn`) — 잎 모듈이라 호출부가 넘긴다. */
export type RealBankDetector = (text: string) => readonly unknown[];

/** 한 문항의 규칙 위반 목록(빈 배열 = 통과). */
export function drillItemIssues(item: DrillItem, detectRealBank: RealBankDetector): string[] {
  const issues: string[] = [];
  if (!ID_FORMAT.test(item.id)) issues.push(`id 형식(dr-xxxx): ${item.id}`);
  if (item.signals.length < 1 || item.signals.length > 3) issues.push("signals는 1 ~ 3개");
  if (!item.explanation.trim() || !item.body.trim()) issues.push("본문 · 해설이 비었다");
  // R2
  if (item.reviewStatus === "approved") {
    if (!item.reviewedBy?.trim()) issues.push("approved인데 reviewedBy 없음");
    if (!item.reviewedAt || !DATE_FORMAT.test(item.reviewedAt)) issues.push("approved인데 reviewedAt(YYYY-MM-DD) 없음");
  }
  // R3
  if (item.source.kind === "real") {
    const { org, date, url } = item.source;
    if (!org?.trim()) issues.push("real 출처에 org 없음");
    if (!date || !DATE_FORMAT.test(date)) issues.push("real 출처에 date(YYYY-MM-DD) 없음");
    if (!url || !/^https:\/\/\S+$/.test(url)) issues.push("real 출처에 url(https) 없음");
  }
  // R4 — 출처 URL(`source.url`)은 근거 링크라 검사 대상 밖, 화면에 그려지는 sender · body · signals · explanation만 본다.
  const shown = [item.sender, item.body, item.explanation, ...item.signals].join("\n");
  if (REAL_BRANDS.test(shown) || detectRealBank(shown).length > 0) issues.push("실존 상표 · 기관명(민간)이 보인다");
  for (const phone of `${item.sender}\n${item.body}`.match(PHONE_LIKE) ?? []) {
    if (!UNASSIGNABLE.some((re) => re.test(phone))) issues.push(`실번호 가능 꼴: ${phone}`);
  }
  for (const url of shown.match(URL_LIKE) ?? []) {
    const host = url.replace(/^https?:\/\//, "").split("/")[0]!.toLowerCase();
    if (!host.endsWith(".invalid")) issues.push(`실 URL 가능 꼴(.invalid만 허용): ${url}`);
  }
  return issues;
}

/** 은행 전체 검사 — 문항별 위반 + id 중복 + R5(노출할 문항이 있을 때 scam · safe 둘 다). */
export function drillBankIssues(items: readonly DrillItem[], detectRealBank: RealBankDetector): string[] {
  const issues = items.flatMap((item) => drillItemIssues(item, detectRealBank).map((m) => `${item.id}: ${m}`));
  const ids = items.map((i) => i.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) issues.push(`${id}: id 중복`);
  const shown = approvedItems(items);
  if (shown.length > 0) {
    if (!shown.some((i) => i.answer === "scam")) issues.push("승인 문항에 scam이 없다");
    if (!shown.some((i) => i.answer === "safe")) issues.push("승인 문항에 safe(정상 문자)가 없다");
  }
  return issues;
}
