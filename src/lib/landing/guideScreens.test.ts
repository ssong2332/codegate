// ⭐ 2026-11-08 웹 안의 웹 PR-4(사용자 승인 계획 · 시안 A 기관 · B 환급 · C 택배 · H 설치) — 안내 화면 사이트 계열 입히기.
//
// | # | 고정하는 것 |
// |---|---|
// | GS1 | 안내 화면 색 쌍(글자 4.5:1 · 로고 큰 글자 3:1 · 비텍스트 3:1)이 전부 기준 이상 · 역검증 |
// | GS2 | 판정표 G1 ~ G7 — 기관 4 · 환급 1 · 택배 2 · 맥락 없는 대출 2 · 설치 7 · 이체 14(첫 화면)는 계열 바탕 · 머리 · 꼬리말, 이체 확인 단계(G5′)는 '{내 은행} 모바일뱅킹' · 표 밖 id는 무변경 · 역검증 |
// | GS7 | 이체 화면(사용자 결정 2026-11-08 (가)) — D2 기관형 이체 머리(방패 · 띠 · 공지 상자) · D1 '간편 송금' 로고(사용자 확정) · 받는 사람 원 · 큰 금액 · 화면 숫자 자판(금액 입력 칸 0) |
// | GS3 | 재현 — 기관 띠 · 작은 줄 · 단계 칸 · 공지 상자 / 환급 조회 결과 카드 / 택배 운송장 띠 · 보류 배지 · 타임라인 / 설치 앱 이름 · 권한 목록(사용자 확정 요소) |
// | GS4 | 금지 — 16화면 첫 렌더 · 새 문구에 세션 금지 낱말(G437) · 8자리 이상 숫자열 · 실존 앱 · 스토어 이름 · 서비스 밖 안내 0 · 꼬리말이 주소창 호스트를 품지 않음 |
// | GS5 | 새 조각 — 네트워크 · 저장소 · 권한 API 0 · 설치 응낙 콜백 · 입력 화면 제출 흐름은 종전 그대로 |
// | GS6 | 소스 앵커는 줄 끝 무관(LF · CRLF 둘 다 — PR-3 통합 검증 교훈) |
//
// ⚠️ 한계(정직 고지): 렌더 하네스는 `renderToStaticMarkup` — 첫 화면만 본다(누름 뒤 단계 · 글꼴 실제 모양은 브라우저 확인 몫).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { COMPONENT_PATH, poisonedComponentSource, renderLandingScreen, replaceOnceAnyLineEnding } from "../mockscreenrender/renderHarness.ts";
import {
  GUIDE_SITE_TOKENS,
  PURCHASE_ERROR_TEXT,
  SITE_SKINS,
  footerLines,
  guideFormFamilyOf,
  guidePalette,
  siteSkinFor,
  type GuideFamilyId,
  type SiteFamilyId,
  type SiteSkin,
  FINE_PORTAL_LANDING_ID,
  FINE_PORTAL_SKIN,
  FINE_PORTAL_TOKENS,
  CASE_RECORD_PORTAL,
  finePortalPalette,
  AGENCY_SITE_IDENTITY,
  SITE_FAMILY_BY_LANDING,
  agencyIdentityFor,
  type AgencySiteIdentity,
} from "./siteSkins.ts";
import {
  AGENCY_SITE_COPY,
  AGENCY_TRANSFER_SITE_COPY,
  SEND_SITE_LOGO,
  INSTALL_APP_NAMES,
  INSTALL_PERMISSIONS,
  INSTALL_PERMISSION_HEADING,
  INSTALL_STORE_COPY,
  installStoreStatsFor,
  INSTALL_WARNING_LINES,
  INSTALL_WARNING_TITLE,
  INSTALL_SETTINGS_COPY,
  PARCEL_SITE_COPY,
  REFUND_SITE_COPY,
  FINE_PORTAL_COPY,
  AUTH_METHOD_COPY,
  CASE_RECORD_SITE_COPY,
} from "./guideCopy.ts";
import { REMOTE_CONTROL_PROCEDURE_PATTERNS, STORE_AND_INSTALL_PATTERNS } from "../../../functions/src/scenarios/__tests__/harmlessnessPatterns.ts";
import { pairContrast, type ContrastPair } from "../phone/skinTokens.ts";

type Pair = ContrastPair & { min: number };
const FAMILIES: readonly GuideFamilyId[] = ["agency", "agency-transfer", "refund", "parcel", "send", "install"];

function guidePairs(family: GuideFamilyId): Pair[] {
  const skin = SITE_SKINS[family];
  const t = GUIDE_SITE_TOKENS[family];
  const p = guidePalette(family);
  const text = (name: string, fg: string, bg: string, min = 4.5): Pair => ({ name: `${family}.${name}`, fg, bg, kind: "text", min });
  const non = (name: string, fg: string, bg: string): Pair => ({ name: `${family}.${name}`, fg, bg, kind: "nonText", min: 3 });
  const pairs: Pair[] = [
    text("headline/page", p.headline, skin.pageBg),
    text("headline/surface", p.headline, t.surface),
    text("body/page", p.body, skin.pageBg),
    text("body/surface", p.body, t.surface),
    text("body/note", p.body, t.noteBg),
    text("headline/note", p.headline, t.noteBg),
    text("error/surface", PURCHASE_ERROR_TEXT, t.surface),
    text("error/page", PURCHASE_ERROR_TEXT, skin.pageBg),
    text("hint/surface", p.hintText, t.surface),
    text("button", skin.buttonText, skin.buttonBg),
    // 로고 — 큰 글자 전용 계열(택배 주황)만 3:1(굵게 20px · WCAG 큰 글자).
    text("logo", skin.headerText, skin.headerBg, skin.headerLargeTextOnly ? 3 : 4.5),
    text("footer", skin.footerText, skin.footerBg),
    non("border/surface", t.border, t.surface),
    non("border/page", t.border, skin.pageBg),
  ];
  if (skin.band) pairs.push(text("band", skin.band.text, skin.band.bg));
  if (t.headerSub) pairs.push(text("headerSub", t.headerSub, skin.headerBg));
  if (t.invoiceBand) pairs.push(text("invoiceBand", t.invoiceBand.text, t.invoiceBand.bg));
  if (t.holdBadge) pairs.push(text("holdBadge", t.holdBadge.text, t.holdBadge.bg));
  if (t.timeline) {
    pairs.push(
      text("timeline.holdText", t.timeline.holdText, t.surface),
      text("timeline.sub", t.timeline.sub, t.surface),
      non("timeline.done", t.timeline.done, t.surface),
      non("timeline.hold", t.timeline.hold, t.surface),
    );
  }
  if (t.resultAmount) pairs.push(text("resultAmount", t.resultAmount, t.surface));
  if (t.resultTag) pairs.push(text("resultTag", t.resultTag.text, t.resultTag.bg));
  if (t.permissionIcon) pairs.push(non("permissionIcon", t.permissionIcon.fg, t.permissionIcon.bg));
  if (t.avatar) pairs.push(text("avatar", t.avatar.text, t.avatar.bg));
  if (t.keypadText) pairs.push(text("keypad", t.keypadText, t.surface));
  if (t.amountPlaceholder) pairs.push(text("amountPlaceholder", t.amountPlaceholder, t.surface));
  if (family === "agency" || family === "agency-transfer") pairs.push(text("steps.on", skin.buttonText, skin.accent), text("steps.off", skin.accent, skin.headerBg));
  return pairs;
}

const failures = (pairs: Pair[]) =>
  pairs.flatMap((p) => {
    const ratio = pairContrast(p);
    return ratio >= p.min ? [] : [`${p.name} ${ratio.toFixed(2)} < ${p.min}`];
  });

test("[GS1] 안내 화면 색 쌍이 전부 기준 이상(글자 4.5:1 · 로고 큰 글자 3:1 · 비텍스트 3:1)", (t) => {
  const all = FAMILIES.flatMap(guidePairs);
  assert.deepEqual(failures(all), []);
  t.diagnostic(`[GS1] ${all.length}쌍 — ${all.map((p) => `${p.name}=${pairContrast(p).toFixed(2)}`).join(" · ")}`);
});

test("[GS1 역검증] 종전 설치 화면 테두리(#C9C2B6) · 시안 환급 테두리 바탕(#DCE4EF 입력 테두리) · 18px 주황 로고(4.5 기준)는 잡힌다", () => {
  const dim = failures([
    { name: "install.border(종전)", fg: "#C9C2B6", bg: "#FFFFFF", kind: "nonText", min: 3 },
    { name: "refund.border(카드선)", fg: "#DCE4EF", bg: "#FFFFFF", kind: "nonText", min: 3 },
    { name: "parcel.logo(작은 글자)", fg: SITE_SKINS.parcel.headerText, bg: "#FFFFFF", kind: "text", min: 4.5 },
  ]);
  assert.equal(dim.length, 3, dim.join(" · "));
});

// ── GS2 판정표 G ──────────────────────────────────────────────────────────────────────────────────────

const base = (landingId: string, extra: Record<string, unknown> = {}) => ({
  title: "링크",
  landingKind: "credential-form",
  landingId,
  entrySurface: "in-call-sms",
  onHide: () => {},
  onClose: () => {},
  onCredentialSubmit: () => {},
  ...extra,
});
const install = (landingId: string) => ({ ...base(landingId), landingKind: "app-install", onInstallConsent: () => {} });
const bgOf = (color: string) => `background-color:${color}`;
const OLD_BAR = "#1F3A5F";

/** 판정표 G1 ~ G4 · G6 행 → 기대 계열 · 꼬리말 ⓒ 줄(카탈로그 `issuerLabel`). */
const GUIDE_ROWS: readonly { row: string; props: Record<string, unknown>; family: SiteFamilyId; skin?: SiteSkin; copyright: string }[] = [
  // 10차 2차(사용자 결정 "실제 사건조회와 최대한 같게") — 사건 기록 열람은 실측 파랑 알약 · 흰 꼬리말(의도된 갱신).
  { row: "G1", props: base("case-record-view"), family: "agency", skin: { ...SITE_SKINS.agency, accent: CASE_RECORD_PORTAL.blue, footerBg: CASE_RECORD_PORTAL.white }, copyright: "ⓒ 사건조회 안내센터" },
  { row: "G1", props: base("asset-check-site"), family: "agency", copyright: "ⓒ 사건자산 검수 안내센터" },
  { row: "G1", props: base("asset-check-wallet"), family: "agency", copyright: "ⓒ 사건자산 검수센터" },
  { row: "G1", props: base("asset-custody-apply"), family: "agency", copyright: "ⓒ 자산보호 보관접수 안내" },
  { row: "G2", props: base("tax-refund-claim"), family: "refund", copyright: "ⓒ 환급금 지급 안내센터" },
  { row: "G1", props: base("parcel-redelivery"), family: "agency", skin: FINE_PORTAL_SKIN, copyright: "ⓒ 경찰청 교통과태료 조회센터" }, // E5(DECISIONS #266) — 택배 재배송 → 과태료 고지서 조회(기관형) · 2026-12-15 판정표 FP — 계열은 agency 그대로 · 색은 포털 꼴(FINE_PORTAL_SKIN)
  { row: "G3", props: base("courier-customs-check"), family: "parcel", copyright: "ⓒ 국제통관지원센터" },
  { row: "G4", props: base("loan-apply"), family: "loan", copyright: "ⓒ 비대면 대출센터" },
  { row: "G4", props: base("loan-refinance-apply"), family: "loan", copyright: "ⓒ 대환대출 전환심사팀" },
  { row: "G6", props: install("subsidy-install"), family: "install", copyright: "ⓒ 업무처리 확인센터" },
  { row: "G6", props: install("parcel-install"), family: "install", copyright: "ⓒ 경찰청 교통민원 고지서센터" }, // E5
  { row: "G6", props: install("child-insurance-install"), family: "install", copyright: "ⓒ 휴대폰 파손보험 접수센터" },
  { row: "G6", props: install("card-guard-app-install"), family: "install", copyright: "ⓒ 카드 명의보호 안내센터" },
  { row: "G6", props: install("card-remote-support-install"), family: "install", copyright: "ⓒ 원격 지원 도우미" },
  { row: "G6", props: install("loan-check-app-install"), family: "install", copyright: "ⓒ 대출심사 보안점검 안내" },
  { row: "G6", props: install("card-delivery-app-install"), family: "install", copyright: "ⓒ 카드 사고접수 안내" },
];

/** G5 — 이체 화면 14종(첫 화면 = 계열 머리 · 확인 뒤 = 내 은행 머리띠 — 사용자 결정 2026-11-08 (가)). */
const TRANSFER_IDS = [
  "loan-repay-transfer",
  "asset-deposit-transfer",
  "blackmail-hush-transfer",
  "courier-fee-transfer",
  "courier-safe-transfer",
  "child-bank-transfer",
  "friend-bank-transfer",
  "tax-refund-fee-transfer",
  "card-relief-transfer",
  "safe-account-transfer",
  "protect-account-transfer",
  "card-safe-transfer",
  "loan-safe-transfer",
  "kidnap-ransom-transfer",
];

test("[GS2] 판정표 G1 ~ G4 · G6 — 16화면은 계열 바탕 · 진행 막대 · 머리 · 꼬리말 · ⓒ 줄 / 종전 남색 머리띠 0", (t) => {
  const lines: string[] = [];
  for (const item of GUIDE_ROWS) {
    const skin = item.skin ?? SITE_SKINS[item.family];
    const { markup, text } = renderLandingScreen(item.props);
    const id = String(item.props.landingId);
    assert.ok(markup.includes(bgOf(skin.pageBg)), `${item.row} ${id}: 페이지 바탕 ${skin.pageBg}`);
    assert.ok(markup.includes(bgOf(skin.accent)), `${item.row} ${id}: 진행 막대 = 사이트 색 ${skin.accent}`);
    assert.ok(markup.includes(bgOf(skin.headerBg)), `${item.row} ${id}: 머리 바탕 ${skin.headerBg}`);
    assert.ok(markup.includes(bgOf(skin.footerBg)) && markup.includes("<footer"), `${item.row} ${id}: 꼬리말`);
    // D6 — 기관 사이트는 사이트별 꼬리말(`siteSkinFor`) · 나머지는 계열 꼬리말 그대로
    for (const line of footerLines(siteSkinFor(id)!.footer!)) assert.ok(text.includes(line), `${item.row} ${id}: 꼬리말 줄 "${line}"`);
    assert.ok(text.split("\n").includes(item.copyright), `${item.row} ${id}: ⓒ 줄 "${item.copyright}"`);
    assert.equal(text.split("\n").filter((line) => line === item.copyright).length, 1, `${item.row} ${id}: ⓒ 줄은 한 번`);
    assert.equal(markup.includes(bgOf(OLD_BAR)), false, `${item.row} ${id}: 종전 남색 머리띠 · 진행 막대가 남았다`);
    if (item.row !== "G6") assert.equal(guideFormFamilyOf(id), item.family, `${id} 매핑`);
    lines.push(`${item.row} ${id}=${item.family}`);
  }
  t.diagnostic(lines.join(" | "));
});

/** G5 이체 첫 화면 공통 대조(D2 = 꼬리말 있음 · D1 = 꼬리말 없음 — 시안). ⓒ 줄은 한 번. */
function transferFirstScreen(id: string, props: Record<string, unknown>) {
  const family = guideFormFamilyOf(id);
  assert.ok(family === "agency-transfer" || family === "send", `${id}: 이체 계열 ${family}`);
  const skin = SITE_SKINS[family!];
  const { markup, text } = renderLandingScreen(props);
  assert.ok(markup.includes(bgOf(skin.accent)), `${id}: 진행 막대 = 사이트 색`);
  assert.equal(markup.includes(bgOf(OLD_BAR)), false, `${id}: 첫 화면에 종전 남색 머리띠가 남았다`);
  assert.equal(text.includes("모바일뱅킹 송금 요청") ? false : text.includes(" 모바일뱅킹"), false, `${id}: 첫 화면에 은행 앱 머리띠가 남았다`);
  assert.equal(text.split("\n").filter((line) => line.startsWith("ⓒ ")).length, 1, `${id}: ⓒ 줄 한 번`);
  assert.equal(markup.includes("<footer"), family === "agency-transfer", `${id}: 꼬리말 = D2만`);
  return { family, markup, text };
}

const BANK = { bankName: "누리은행", holder: "노은채", myBankName: "새솔은행", ledgerKey: "guide-screen-session-01" };
const transferProps = (id: string, extra: Record<string, unknown> = {}) =>
  base(id, { prefilledAccount: "302-1184-5527-61", prefilledTransfer: { ...BANK, ...extra } });

test("[GS2] 판정표 G5 · G7 — 이체 14화면 첫 화면은 계열 머리 · 색 / 표 밖 id는 종전 그대로", (t) => {
  const lines: string[] = [];
  for (const id of TRANSFER_IDS) {
    const { family } = transferFirstScreen(id, transferProps(id));
    lines.push(`${id}=${family}`);
  }
  assert.equal(guideFormFamilyOf("no-such-landing"), undefined);
  assert.equal(guideFormFamilyOf(undefined), undefined);
  const generic = renderLandingScreen(base("no-such-landing")).markup;
  assert.ok(generic.includes(bgOf(OLD_BAR)) && !generic.includes("<footer"), "G7 표 밖 id = 종전 범용 화면");
  t.diagnostic(lines.join(" · "));
});

/** 확인 단계로 바로 그린 사본(이체 흐름 단계 state 초기값만 바꾼다 — loanScreens S5와 같은 방법). */
const confirmStage = () =>
  poisonedComponentSource(
    'const [bankStage, setBankStage] = useState<"form" | "confirm" | "auth">("form");',
    'const [bankStage, setBankStage] = useState<"form" | "confirm" | "auth">("confirm");',
  );

test("[GS2] 판정표 G5′ — 이체 확인 단계는 종전 '{내 은행} 모바일뱅킹' 머리띠 · 색(사이트 머리 · 꼬리말 0)", () => {
  const { poisoned, original, overrides } = confirmStage();
  assert.notEqual(poisoned, original, "단계 state 앵커를 찾지 못했다");
  for (const id of ["safe-account-transfer", "friend-bank-transfer"]) {
    const { markup, text } = renderLandingScreen(transferProps(id, { amount: "3000000" }), overrides);
    assert.ok(text.split("\n").includes("새솔은행 모바일뱅킹"), `${id}: 확인 단계 머리띠 = 내 은행`);
    assert.ok(markup.includes(bgOf(OLD_BAR)), `${id}: 확인 단계 = 종전 남색 머리띠`);
    assert.equal(markup.includes("<footer"), false, `${id}: 확인 단계에 사이트 꼬리말 0`);
    assert.equal(text.includes(SEND_SITE_LOGO), false, `${id}: 확인 단계에 '간편 송금' 로고 0`);
    assert.ok(text.includes("받는 분") && text.includes("노은채") && text.includes("보내는 금액"), `${id}: 확인 단계 행 그대로`);
  }
});

test("[GS2 역검증] 입력 화면의 계열 판정을 끊은 사본은 종전 머리띠로 돌아가 검사에 걸린다", () => {
  const { poisoned, original, overrides } = poisonedComponentSource(
    "  const guideFamily = guideFormFamilyOf(landingId);\n",
    "  const guideFamily = undefined as ReturnType<typeof guideFormFamilyOf>;\n",
  );
  assert.notEqual(poisoned, original, "오염 지점(입력 화면 계열 판정)을 찾지 못했다");
  const { markup } = renderLandingScreen(base("tax-refund-claim"), overrides);
  assert.ok(markup.includes(bgOf(OLD_BAR)), "오염 사본 = 종전 남색 머리띠");
  assert.equal(markup.includes("<footer"), false, "오염 사본에는 사이트 꼬리말이 없다");
});

// ── GS3 재현 ──────────────────────────────────────────────────────────────────────────────────────────

// 2026-12-15 8차 판정표 AI — 종전 짙은 띠 · 명조 · 3px 남색 밑줄 → KRDS형 흰 머리 · 경로 줄 · 페이지 제목(의도된 갱신 · 띠 문구 = 페이지 제목 · 작은 줄 = 이름 아래).
test("[GS3] 기관(G1) — 흰 머리(사이트별 엠블럼 · 강조색) · 경로 줄 · 페이지 제목 + 2px 선 · 작은 줄 · 숫자 동그라미 단계 · 본문 꼴(공지 상자 또는 ※ 줄)", () => {
  // 10차 2차 — 사건 기록 열람은 전용 포털 화면(경로 막대 · 가운데 제목 · 단계 표시 0)이라 [CR1]이 따로 고정한다(의도된 갱신).
  for (const [id, copy] of Object.entries(AGENCY_SITE_COPY).filter(([key]) => key !== "case-record-view" && key !== "institution-case-record")) {
    const { text, markup } = renderLandingScreen(base(id));
    const lines = text.split("\n");
    const identity = AGENCY_SITE_IDENTITY[id]!;
    assert.ok(lines.includes(copy.band) && lines.includes(copy.sub), `${id}: 페이지 제목 · 작은 줄`);
    assert.ok(lines.includes("홈") && lines.includes(identity.section), `${id}: 경로 줄`);
    assert.ok(markup.includes(`border-bottom:2px solid ${FINE_PORTAL_TOKENS.text}`), `${id}: 페이지 제목 아래 검은 2px 선`);
    assert.equal(markup.includes(`border-bottom:3px solid ${SITE_SKINS.agency.accent}`), false, `${id}: 종전 굵은 남색 밑줄 0`);
    assert.equal(markup.includes(`color:${SITE_SKINS.agency.band!.text}`), false, `${id}: 종전 짙은 띠 글자 0`);
    assert.equal(markup.includes("font-family:var(--font-display)"), false, `${id}: 명조 0`);
    assert.ok(markup.includes(`color:${identity.accent}`), `${id}: 사이트 강조색 ${identity.accent}`);
    if (identity.body === "note") assert.ok(/role="note"[^>]*>(?:(?!<\/div>).)*<p/s.test(markup), `${id}: 본문이 공지 상자 안에`);
    else assert.ok(lines.filter((line) => line === "※").length >= 2 && !/role="note"/.test(markup), `${id}: ※ 안내 줄`);
    if (identity.header === "menu") for (const item of identity.menu!) assert.ok(lines.includes(item), `${id}: 가로 메뉴 ${item}`);
  }
  // 10차 2차 — 사건 기록 열람 첫 화면의 단계 표시는 뺐다(실제 포털에 없음 · 사용자 결정) — [CR1]이 "단계 0"을 고정한다.
});

test("[AI2] 같은 계열 사이트끼리 엠블럼 · 강조색 · 머리 배치 · 본문 꼴 4축 중 2축 이상 다르다(같은 기관 두 화면 asset-check-site · -wallet 제외) · 표 = 기관형 12종", () => {
  const ids = Object.keys(AGENCY_SITE_IDENTITY);
  // 2026-12-15 — `parcel-redelivery`(과태료 포털)와 `parcel-redelivery-fee`(택배 재배송비 외화 결제창)는 둘 다 `FinePortalSite`로 그려
  // 사이트별 엠블럼·강조색 정체성(AGENCY_SITE_IDENTITY)을 쓰지 않는다 — 기관 계열이지만 이 표에서 뺀다.
  const expected = Object.entries(SITE_FAMILY_BY_LANDING)
    .filter(([id, family]) => (family === "agency" || family === "agency-transfer") && id !== FINE_PORTAL_LANDING_ID && id !== "parcel-redelivery-fee")
    .map(([id]) => id)
    .sort();
  assert.deepEqual([...ids].sort(), expected, "표 키 = 과태료 포털 · 택배 재배송비 포털을 뺀 기관형 · 기관형 이체 전부");
  const same = new Set(["asset-check-site|asset-check-wallet", "case-record-view|institution-case-record"]); // 2026-12-25 — 같은 사건조회 포털(기관 중급 법원 등기형)
  const axes = (a: AgencySiteIdentity, b: AgencySiteIdentity) =>
    [a.emblem !== b.emblem, a.accent !== b.accent, a.header !== b.header, a.body !== b.body].filter(Boolean).length;
  for (let i = 0; i < ids.length; i += 1)
    for (let j = i + 1; j < ids.length; j += 1) {
      if (same.has(`${ids[i]}|${ids[j]}`)) continue;
      if (SITE_FAMILY_BY_LANDING[ids[i]!] !== SITE_FAMILY_BY_LANDING[ids[j]!]) continue;
      assert.ok(axes(AGENCY_SITE_IDENTITY[ids[i]!]!, AGENCY_SITE_IDENTITY[ids[j]!]!) >= 2, `${ids[i]} ↔ ${ids[j]}`);
    }
  // 역검증 — 강조색만 다른 두 사이트는 걸린다.
  assert.equal(axes({ emblem: "book", accent: "#111111", header: "icons", body: "note", section: "" }, { emblem: "book", accent: "#222222", header: "icons", body: "note", section: "" }), 1);
  // 9차 — 엠블럼 돌려쓰기 0: 같은 기관 두 화면을 하나로 치면 사이트마다 엠블럼이 다르다.
  const emblems = ids.filter((id) => id !== "asset-check-wallet" && id !== "institution-case-record").map((id) => AGENCY_SITE_IDENTITY[id]!.emblem);
  assert.equal(new Set(emblems).size, emblems.length, `엠블럼 중복: ${emblems.join(",")}`);
  // 표 밖 = 계열 기본
  assert.equal(agencyIdentityFor("no-such", "agency").accent, SITE_SKINS.agency.accent);
});

test("[AI 대비] 사이트 강조색 — 흰 머리 · 기관 꼬리말 바탕 위 글자 4.5:1 · 버튼 흰 글자 4.5:1", () => {
  const pairs: Pair[] = Object.entries(AGENCY_SITE_IDENTITY).flatMap(([id, identity]) => [
    { name: `${id}.accent/white`, fg: identity.accent, bg: "#FFFFFF", kind: "text", min: 4.5 },
    { name: `${id}.accent/footer`, fg: identity.accent, bg: SITE_SKINS.agency.footerBg, kind: "text", min: 4.5 },
    { name: `${id}.button`, fg: "#FFFFFF", bg: identity.accent, kind: "text", min: 4.5 },
  ]);
  assert.deepEqual(failures(pairs), []);
});

test("[GS3] 환급(G2) — 조회 결과 카드(금액 · 내역 · 당일 지급 태그)가 제목보다 앞", () => {
  const copy = REFUND_SITE_COPY["tax-refund-claim"]!;
  const { text } = renderLandingScreen(base("tax-refund-claim"));
  const at = (s: string) => text.indexOf(s);
  for (const s of [copy.label, copy.amount, ...copy.rows.flat(), copy.tag]) assert.ok(at(s) >= 0, `카드: ${s}`);
  assert.ok(at(copy.amount) < at("환급금 받으실 계좌를 등록해 주세요"), "카드가 제목보다 앞");
});

test("[GS3] 택배(G3) — 운송장 띠(사용자 확정) · 보류 배지 · 단계 타임라인(완료 → 완료 → 보류) · 큰 주황 로고", () => {
  for (const [id, copy] of Object.entries(PARCEL_SITE_COPY)) {
    const { text, markup } = renderLandingScreen(base(id));
    const lines = text.split("\n");
    assert.ok(lines.includes(copy.invoiceLabel) && lines.includes(copy.invoice), `${id}: 운송장 띠`);
    assert.ok(lines.indexOf(copy.invoice) < lines.indexOf(copy.status), `${id}: 띠 → 배지`);
    let last = -1;
    for (const step of copy.steps) {
      const index = lines.indexOf(step.sub);
      assert.ok(index > last, `${id}: 타임라인 순서 ${step.label}`);
      last = index;
    }
    assert.ok(markup.includes("font-size:20px"), `${id}: 로고 20px(큰 글자)`);
    assert.ok(markup.includes(bgOf(SITE_SKINS.parcel.footerBg)), `${id}: 검은 꼬리말`);
  }
});

test("[GS3] 설치(G6) — 앱 이름 · 만든 곳 · 요청하는 권한 목록(사용자 확정 · 순서) · 파란 버튼 · 꼬리말", () => {
  for (const [id, name] of Object.entries(INSTALL_APP_NAMES)) {
    const { text, markup } = renderLandingScreen(install(id));
    const lines = text.split("\n");
    assert.ok(lines.includes(name), `${id}: 앱 이름 ${name}`);
    assert.ok(lines.includes(INSTALL_PERMISSION_HEADING), `${id}: 권한 제목`);
    let last = lines.indexOf(INSTALL_PERMISSION_HEADING);
    for (const permission of INSTALL_PERMISSIONS) {
      const index = lines.indexOf(permission.label);
      assert.ok(index > last, `${id}: 권한 순서 ${permission.label}`);
      last = index;
    }
    // 2026-12-15 8차 ⑤ — 앱 마켓 상세 꼴(의도된 갱신): 설치 버튼은 평점 · 다운로드 · 연령 줄 바로 뒤 · 앱 정보 · 권한 목록 앞.
    const installAt = lines.indexOf("설치 진행하기");
    if (id === "parcel-install") {
      // 8차 Q4 — 과태료 고급 설치 = 과태료 포털 누리집 안 안내 페이지(마켓 통계 줄 0 · 포털 파랑 버튼 · 버튼은 권한 목록 뒤).
      assert.ok(lines.includes("고지서 확인 앱 설치 안내") && lines.includes("이 누리집은 공식 전자정부 누리집입니다."), `${id}: 포털 머리 · 페이지 제목`);
      assert.equal(installStoreStatsFor(id).some((stat) => lines.includes(stat.label)), false, `${id}: 마켓 통계 0`);
      assert.ok(installAt > last, `${id}: 버튼은 권한 목록 뒤`);
      assert.ok(markup.includes(bgOf(FINE_PORTAL_SKIN.buttonBg)), `${id}: 포털 파랑 버튼`);
      continue;
    }
    const statsEnd = Math.max(...installStoreStatsFor(id).map((stat) => lines.indexOf(stat.label)));
    assert.ok(installStoreStatsFor(id).every((stat) => lines.includes(stat.value) && lines.includes(stat.label)), `${id}: 평점 · 다운로드 · 연령 줄`);
    assert.ok(installAt > statsEnd && installAt < lines.indexOf(INSTALL_STORE_COPY.aboutHeading) && installAt < lines.indexOf(INSTALL_PERMISSION_HEADING), `${id}: 설치 버튼 = 통계 뒤 · 앱 정보 · 권한 앞`);
    assert.ok(markup.includes(bgOf(SITE_SKINS.install.buttonBg)), `${id}: 파란 버튼`);
    assert.equal(markup.includes("📱"), false, `${id}: 종전 📱 원 대신 앱 아이콘`);
  }
  // 만든 곳 = 앱 이름과 같으면 한 번만(원격 지원 도우미).
  const same = renderLandingScreen(install("card-remote-support-install")).text.split("\n");
  assert.equal(same.filter((line) => line === "원격 지원 도우미").length, 2, "앱 이름 1 + 꼬리말 이름 1(만든 곳 줄 중복 0)");
  const differ = renderLandingScreen(install("subsidy-install")).text.split("\n");
  assert.ok(differ.indexOf("업무처리 확인센터") === differ.indexOf("업무처리 확인 앱") + 1, "만든 곳 줄 = 앱 이름 바로 아래");
});

test("[설치차단 2026-12-15] 설치 7화면 — 소개 → '설치 차단됨' 창 → 설정에서 계속 · 차단 창 = 내용만(무해성 게이트 통과) · 응낙 기록 위치 그대로", () => {
  // 차단 창 문구는 무해성 정본(원격 제어 절차 · 스토어 · 설치 경로)에 한 줄도 걸리지 않는다 — 문구를 비튼 것이 아니라 절차를 쓰지 않는다.
  const titleAndLines = [INSTALL_WARNING_TITLE, ...INSTALL_WARNING_LINES];
  const copy = [...titleAndLines, "설치하지 않음", "설정에서 계속"];
  for (const line of copy) {
    for (const re of [...REMOTE_CONTROL_PROCEDURE_PATTERNS, ...STORE_AND_INSTALL_PATTERNS]) assert.equal(re.test(line), false, `${line} ↔ ${re}`);
  }
  // D3′ 계승: 제목 · 본문은 켜기 · 허용 · 설정 이동 지시를 담지 않는다(차단 안내 그 자체). ⭐ 2026-12-15 — '설정에서 계속' 버튼은 이 규칙에서 제외한다
  // (설치 차단을 설정 앱으로 잇는 것이 이번 결정이라 '설정' 낱말이 그 버튼에는 정당하게 있다 — 의도된 갱신).
  for (const line of titleAndLines) assert.equal(/설정|켜|허용|토글/.test(line), false, `제목 · 본문엔 켜기 · 허용 · 설정 이동 지시 0: ${line}`);
  // 역검증 — 되돌린 2차 D3 문구는 같은 정본에 걸린다.
  assert.ok(REMOTE_CONTROL_PROCEDURE_PATTERNS.some((re) => re.test("출처를 알 수 없는 앱 설치")));

  const src = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const start = src.indexOf("function AppInstallMockup(");
  const body = src.slice(start, src.indexOf("\nfunction ", start + 10));
  assert.match(body, /onClick=\{\(\) => setPhase\("blocked"\)\}[^]*?설치 진행하기/, "소개의 설치 버튼 → 차단 창");
  const blocked = body.slice(body.indexOf('phase === "blocked"'), body.indexOf('phase === "settings"'));
  assert.match(blocked, /onClick=\{onClose\}[^]*?설치하지 않음/, "차단 창의 기본 버튼 = 닫기(안전한 선택)");
  assert.match(blocked, /onClick=\{\(\) => setPhase\("settings"\)\}[^]*?설정에서 계속/, "차단을 풀려면 가짜 설정 앱으로");
  assert.equal(blocked.includes("onConsent"), false, "차단 창에 기록 0");
  // 설정 단계는 토글만 — 응낙 기록 0(기록은 permission의 handleConsent 한 곳 그대로).
  // 2026-12-17 의도된 갱신 — belowCallBar(통화 중 문자함 진입이면 맨 위 통화 표시줄을 덮지 않는다) 전달 1개 추가.
  assert.match(body, /phase === "settings"[^]*?<AppSettingsMockup deviceSkin=\{deviceSkin\} belowCallBar=\{belowCallBar\} onBack=\{\(\) => setPhase\("blocked"\)\} onProceed=\{\(\) => setPhase\("installing"\)\} \/>/, "설정 단계 = 설정 앱 · 끄면 설치로");
  assert.equal((body.match(/onConsent\?\.\(\)/g) ?? []).length, 1, "응낙 콜백은 한 곳");
  assert.match(body, /const handleConsent = \(\) => \{[^}]*onConsent\?\.\(\);/, "그 한 곳 = 권한 허용 버튼의 handleConsent");

  // 렌더 — 차단 창 단계로 바로 그린 사본(단계 state 초기값만 바꾼다).
  const { poisoned, original, overrides } = poisonedComponentSource(
    'const [phase, setPhase] = useState<InstallPhase>("intro");',
    'const [phase, setPhase] = useState<InstallPhase>("blocked");',
  );
  assert.notEqual(poisoned, original, "단계 state 앵커를 찾지 못했다");
  for (const id of Object.keys(INSTALL_APP_NAMES)) {
    const { text, markup } = renderLandingScreen(install(id), overrides);
    const lines = text.split("\n");
    for (const line of titleAndLines) assert.ok(lines.includes(line), `${id}: ${line}`);
    assert.ok(lines.includes("설정에서 계속"), `${id}: 설정으로 잇는 버튼`);
    assert.ok(markup.includes('role="alertdialog"'), `${id}: 차단 대화상자`);
    // 화면 전체를 덮는 시스템 창(어둡게 덮는 층 + 모달).
    assert.ok(/class="fixed inset-0 [^"]*"[^>]*role="presentation"/.test(markup) && markup.includes('aria-modal="true"'), `${id}: 화면을 덮는 차단 창`);
    assert.equal(lines.includes("설치 진행하기"), false, `${id}: 차단 창 단계에 소개 버튼 0`);
  }
  // 2026-12-17(브라우저 실 키 검증) — iOS 스킨이면 차단 창도 iOS형 경고 창 꼴(270px · 글자 단추 · ! 아이콘 0) · 그 밖은 종전 꼴. 문구 · 단추 순서는 같다.
  const sub = "subsidy-install";
  const { markup: iosMarkup, text: iosText } = renderLandingScreen({ ...install(sub), skin: "ios" }, overrides);
  assert.equal(iosText.includes("//"), false, "주석 글자가 화면 글자로 새지 않는다");
  const oneUiMarkup = renderLandingScreen({ ...install(sub), skin: "samsung" }, overrides).markup;
  assert.ok(iosMarkup.includes("w-[270px]") && !iosMarkup.includes("rounded-[24px]"), "iOS형 경고 창");
  assert.ok(oneUiMarkup.includes("rounded-[24px]") && !oneUiMarkup.includes("w-[270px]"), "One UI형 차단 창 그대로");
  assert.ok(iosMarkup.indexOf("설치하지 않음") < iosMarkup.indexOf("설정에서 계속"), "iOS형도 안전한 선택이 먼저");
});

test("[설정앱 통화 표시줄 2026-12-17] 통화 중 문자함에서 연 설정 앱은 맨 위 통화 표시줄(48px)을 덮지 않는다 · 메신저 진입은 화면 전체", () => {
  const src = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  assert.match(src, /belowCallBar=\{entrySurface === "in-call-sms" && callBarShown\}/, "통화 중 문자함 진입 + 표시줄이 있을 때만");
  const { poisoned, original, overrides } = poisonedComponentSource(
    'const [phase, setPhase] = useState<InstallPhase>("intro");',
    'const [phase, setPhase] = useState<InstallPhase>("settings");',
  );
  assert.notEqual(poisoned, original, "단계 state 앵커를 찾지 못했다");
  const inCall = renderLandingScreen({ ...install("subsidy-install"), entrySurface: "in-call-sms", callBarShown: true }, overrides).markup;
  const noCall = renderLandingScreen({ ...install("subsidy-install"), entrySurface: "in-call-sms", callBarShown: false }, overrides).markup;
  const messenger = renderLandingScreen({ ...install("subsidy-install"), entrySurface: "messenger" }, overrides).markup;
  assert.ok(inCall.includes("inset-x-0 bottom-0 top-12") && !inCall.includes(">12:30<"), "통화 중 = 표시줄 아래부터 · One UI형 가짜 시계 0");
  for (const markup of [noCall, messenger]) assert.ok(!markup.includes("top-12") && markup.includes(">12:30<"), "통화 없음 = 화면 전체 · 종전 상태 표시줄");
  // 2026-12-20 운영 재검증(판 1 iOS형 상태 줄 두 겹) — 통화 표시줄 아래 iOS형은 신호 · 배터리 0 · '이전 앱'만 남는다. 통화 없으면 종전.
  const signal = '<rect x="15" y="0" width="3" height="12" rx="1"></rect>';
  const iosInCall = renderLandingScreen({ ...install("subsidy-install"), skin: "ios", entrySurface: "in-call-sms", callBarShown: true }, overrides).markup;
  const iosNoCall = renderLandingScreen({ ...install("subsidy-install"), skin: "ios", entrySurface: "in-call-sms", callBarShown: false }, overrides).markup;
  assert.ok(iosInCall.includes(INSTALL_SETTINGS_COPY.prevApp) && !iosInCall.includes(signal), "통화 중 iOS형 = '이전 앱'만 · 신호 0");
  assert.ok(iosNoCall.includes(INSTALL_SETTINGS_COPY.prevApp) && iosNoCall.includes(signal), "통화 없음 iOS형 = 종전 상태 표시줄");
});

test("[설정앱 2026-12-15] 차단을 푸는 가짜 설정 앱 — 가상 보호 토글 하나(무해성 게이트 통과) · One UI형 · iOS형 겉모양만 · 토글 = state만 · 기록 0", () => {
  // 설정 앱 문구는 실제 설정 경로 · 실제 토글 이름을 쓰지 않는다 — 무해성 정본(원격 제어 절차 · 스토어)에 한 줄도 걸리지 않는다.
  // 2026-12-17 첫 화면 목록이 묶음 배열이라 펼쳐서 한 줄씩 본다(배열을 re.test에 넘기면 쉼표로 이어 붙은 글로 바뀐다).
  const settings = Object.values(INSTALL_SETTINGS_COPY).flat(2) as string[];
  for (const line of settings) {
    for (const re of [...REMOTE_CONTROL_PROCEDURE_PATTERNS, ...STORE_AND_INSTALL_PATTERNS]) assert.equal(re.test(line), false, `${line} ↔ ${re}`);
  }
  // 역검증 — 실제 수법의 토글 이름은 같은 정본에 걸린다(설정 앱이 그 이름을 썼다면 여기서 실패한다).
  assert.ok(REMOTE_CONTROL_PROCEDURE_PATTERNS.some((re) => re.test("출처를 알 수 없는 앱 설치")));
  assert.ok(REMOTE_CONTROL_PROCEDURE_PATTERNS.some((re) => re.test("접근성 권한")));

  const src = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const start = src.indexOf("function AppSettingsMockup(");
  assert.ok(start > 0, "설정 앱은 MessengerFakeLanding.tsx 안 하위 컴포넌트다(새 파일 0)");
  const body = src.slice(start, src.indexOf("\nfunction ", start + 10));
  assert.match(body, /role="switch"[^]*?aria-checked=\{protect\}/, "토글 = role=switch aria-checked(input 아님)");
  assert.equal(/fetch\(|localStorage|sessionStorage|<input|onConsent|onCredentialSubmit|onLandingStep/.test(body), false, "설정 앱은 입력 · 저장 · 전송 · 기록 경로 0(G138)");
  assert.match(body, /onClick=\{onProceed\}/, "끄면 설치 계속으로");
  // 2026-12-17 의도된 갱신(사용자 결정) — 첫 화면엔 뒤로 단추 0. 차단 창으로 돌아가는 길 = iOS형 상태 표시줄 '이전 앱' · One UI형 탐색 막대 뒤로(첫 화면에서 onBack).
  assert.equal(body.includes("backButton(onBack)"), false, "첫 화면 뒤로 단추 0");
  assert.equal((body.match(/onClick=\{onBack\}/g) ?? []).length, 1, "iOS형 '이전 앱' 한 곳");
  assert.match(body, /const systemBack = page === "home" \? onBack :/, "One UI형 탐색 막대 뒤로 = 첫 화면에선 차단 창으로");
  assert.match(body, /onClick=\{systemBack\}/);
  assert.match(body, /backButton\(\(\) => setPage\("home"\)\)/, "가운데 화면 뒤로 = 첫 화면");
  assert.match(body, /backButton\(\(\) => setPage\("section"\)\)/, "토글 화면 뒤로 = 가운데 화면");
  // 첫 화면에서 눌러 들어가는 줄은 가상 메뉴 하나뿐 — 다른 일반 항목은 화면 이동 0.
  assert.equal((body.match(/onClick=\{\(\) => setPage\("section"\)\}/g) ?? []).length, 1, "첫 화면 → 가상 메뉴 한 곳");
  assert.equal((body.match(/onClick=\{\(\) => setPage\("toggle"\)\}/g) ?? []).length, 1, "가상 메뉴 → 토글 한 곳");

  // 렌더 — 설정 단계로 바로 그린 사본(세 화면은 설정 앱 안 page state 초기값을 한 번 더 바꿔 그린다).
  const { absolutePath, poisoned, original } = poisonedComponentSource(
    'const [phase, setPhase] = useState<InstallPhase>("intro");',
    'const [phase, setPhase] = useState<InstallPhase>("settings");',
  );
  assert.notEqual(poisoned, original, "단계 state 앵커를 찾지 못했다");
  const pageAnchor = 'useState<"home" | "section" | "toggle">("home")';
  const at = (page: "home" | "section" | "toggle") => {
    const source = replaceOnceAnyLineEnding(poisoned, pageAnchor, `useState<"home" | "section" | "toggle">("${page}")`);
    if (page !== "home") assert.notEqual(source, poisoned, "설정 앱 page state 앵커를 찾지 못했다");
    return new Map([[absolutePath, source]]);
  };
  const markupBy: Record<string, string> = {};
  for (const device of ["samsung", "ios", "default"] as const) {
    const props = { ...install("card-guard-app-install"), skin: device };
    const home = renderLandingScreen(props, at("home"));
    const homeLines = home.text.split("\n");
    markupBy[device] = home.markup;
    const rootRows = (device === "ios" ? INSTALL_SETTINGS_COPY.rootIos : INSTALL_SETTINGS_COPY.rootOneUi).flat();
    for (const line of [INSTALL_SETTINGS_COPY.title, ...rootRows]) assert.ok(homeLines.includes(line), `${device} 첫 화면: ${line}`);
    assert.equal(homeLines.includes(INSTALL_SETTINGS_COPY.toggleDesc), false, `${device}: 첫 화면엔 토글 설명 0`);
    assert.equal(home.markup.includes('role="switch"'), false, `${device}: 첫 화면엔 토글 0`);

    const section = renderLandingScreen(props, at("section")).text.split("\n");
    for (const line of [INSTALL_SETTINGS_COPY.section, INSTALL_SETTINGS_COPY.toggleLabel, INSTALL_SETTINGS_COPY.on, INSTALL_SETTINGS_COPY.protectCheck]) {
      assert.ok(section.includes(line), `${device} 가운데 화면: ${line}`);
    }

    const toggle = renderLandingScreen(props, at("toggle"));
    const toggleLines = toggle.text.split("\n");
    for (const line of [INSTALL_SETTINGS_COPY.toggleLabel, INSTALL_SETTINGS_COPY.toggleDesc]) assert.ok(toggleLines.includes(line), `${device} 토글 화면: ${line}`);
    assert.ok(toggle.markup.includes('role="switch"') && toggle.markup.includes('aria-checked="true"'), `${device}: 처음엔 보호 켜짐`);
    // 처음엔 보호가 켜져 있어 '설치 계속하기'는 토글을 끈 뒤에만 뜬다(초기 렌더엔 없음).
    assert.equal(toggleLines.includes(INSTALL_SETTINGS_COPY.proceed), false, `${device}: 초기엔 설치 계속 버튼 0`);
  }
  // 두 기기 화면은 생김새가 다르다 — One UI형 = 원형 아이콘 · 아래 검색 막대 · 화살표 없음 / iOS형 = 둥근 사각 아이콘 · › · 제목 밑 검색 칸.
  assert.ok(markupBy.samsung.includes('data-settings-skin="oneui"') && markupBy.ios.includes('data-settings-skin="ios"'));
  assert.equal(markupBy.default, markupBy.samsung, "default = One UI형");
  assert.ok(markupBy.samsung.includes("rounded-full") && markupBy.samsung.includes("fixed bottom-[60px]"), "One UI형: 원형 아이콘 · 아래 검색 막대");
  assert.ok(markupBy.samsung.includes("data-nav-bar") && !markupBy.samsung.includes(INSTALL_SETTINGS_COPY.prevApp), "One UI형: 탐색 막대 · '이전 앱' 0");
  assert.equal(markupBy.samsung.includes('stroke="#C4C4C7"'), false, "One UI형: 줄 끝 › 0");
  assert.ok(markupBy.ios.includes("rounded-[8px]") && markupBy.ios.includes('stroke="#C4C4C7"'), "iOS형: 둥근 사각 아이콘 · ›");
  assert.ok(markupBy.ios.includes(INSTALL_SETTINGS_COPY.prevApp) && !markupBy.ios.includes("data-nav-bar"), "iOS형: 상태 표시줄 '이전 앱' · 탐색 막대 0");
  assert.equal(markupBy.ios.includes("fixed bottom-[60px]"), false, "iOS형: 아래 검색 막대 0");
  // 첫 화면엔 도구 막대 뒤로 단추 0 — 뒤로 aria-label은 One UI형 탐색 막대의 하나뿐 · iOS형은 0.
  assert.equal((markupBy.samsung.match(new RegExp(`aria-label="${INSTALL_SETTINGS_COPY.back}"`, "g")) ?? []).length, 1, "One UI형 첫 화면 뒤로 = 탐색 막대 하나");
  assert.equal(markupBy.ios.includes(`aria-label="${INSTALL_SETTINGS_COPY.back}"`), false, "iOS형 첫 화면 뒤로 단추 0");
});

test("[D2 2026-12-13] 기관형 화면 맨 위 = 공식 누리집 안내 줄(나라 · 기관 이름 0) · 기관 밖 계열엔 없음", () => {
  const line = "이 누리집은 공식 전자정부 누리집입니다.";
  let agencyRows = 0;
  for (const item of GUIDE_ROWS) {
    const { text } = renderLandingScreen(item.props);
    const has = text.split("\n").includes(line);
    if (item.family === "agency" || item.family === "agency-transfer") {
      agencyRows += 1;
      assert.ok(has, `${String(item.props.landingId)}: 안내 줄`);
    } else if (item.props.landingId === "parcel-install") assert.ok(has, "parcel-install: 8차 Q4 — 과태료 포털 누리집 안 설치 안내라 안내 줄 있음");
    else assert.equal(has, false, `${String(item.props.landingId)}: 기관 밖엔 안내 줄 0`);
  }
  assert.ok(agencyRows > 0);
  assert.equal(/대한민국|태극|정부24/.test(line), false);
  // 2026-12-17(브라우저 실 키 검증) — 택배 재배송비는 과태료 포털 골격을 빌려 쓰지만 택배 회사 사이트라 정부 안내 줄 0(과태료 포털은 위에서 있음).
  const parcelFee = renderLandingScreen(base("parcel-redelivery-fee"));
  assert.ok(parcelFee.text.includes("재배송 신청"), "택배 재배송비 화면이 렌더됐다");
  assert.equal(parcelFee.text.split("\n").includes(line), false, "parcel-redelivery-fee: 정부 안내 줄 0");
});


test("[GS3] 앱 이름 표 = 설치 화면 표와 같은 키 · 각 이름은 그 화면 제목에 이미 있는 글자", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const start = file.indexOf("const INSTALL_LANDING_COPY");
  const table = file.slice(start, file.indexOf("\n};", start));
  const keys = [...table.matchAll(/^ {2}"([a-z0-9-]+)":/gm)].map((m) => m[1]!).sort();
  assert.deepEqual(Object.keys(INSTALL_APP_NAMES).sort(), keys);
  for (const [id, name] of Object.entries(INSTALL_APP_NAMES)) {
    const { text } = renderLandingScreen(install(id));
    assert.ok(text.split("\n").some((line) => line !== name && line.includes(name) && line.includes("설치")), `${id}: 제목에 "${name}"`);
  }
});

// ── GS4 금지 ─────────────────────────────────────────────────────────────────────────────────────────

const NEW_COPY_TEXT = JSON.stringify([AGENCY_TRANSFER_SITE_COPY, SEND_SITE_LOGO, AGENCY_SITE_COPY, REFUND_SITE_COPY, PARCEL_SITE_COPY, INSTALL_APP_NAMES, INSTALL_PERMISSION_HEADING, INSTALL_PERMISSIONS, INSTALL_WARNING_TITLE, INSTALL_WARNING_LINES]);

test("[GS4] 16화면 첫 렌더 · 새 문구 — 세션 금지 낱말 · 8자리 이상 숫자열 · 실존 앱 · 스토어 이름 · 서비스 밖 안내 0", (t) => {
  const lines: string[] = [];
  const check = (label: string, text: string) => {
    assert.deepEqual(text.match(/모의|훈련|가상|재현/g) ?? [], [], `${label}: G437`);
    assert.deepEqual(text.match(/\d{8,}/g) ?? [], [], `${label}: 8자리 이상 숫자열`);
    assert.deepEqual(text.match(/카카오|토스|네이버|정부24|AnyDesk|TeamViewer|플레이스토어|앱스토어|구글|애플/g) ?? [], [], `${label}: 실존 이름`);
    assert.deepEqual(text.match(/방문|영업점|현금인출기|매장|대리점|편의점/g) ?? [], [], `${label}: 서비스 밖 안내`);
  };
  check("새 문구", NEW_COPY_TEXT);
  for (const item of GUIDE_ROWS) {
    const id = String(item.props.landingId);
    check(id, renderLandingScreen(item.props).text);
    lines.push(`${id}=0`);
  }
  for (const id of TRANSFER_IDS) {
    check(id, renderLandingScreen(transferProps(id)).text);
    lines.push(`${id}=0`);
  }
  t.diagnostic(lines.join(" · "));
});

test("[GS4] 새 문구 · 꼬리말은 어떤 랜딩의 주소창 호스트도 품지 않는다(렌더 게이트 [T190-2]) · 역검증", () => {
  const catalog = readFileSync(resolvePath("functions/src/scenarios/mockScreens.ts"), "utf8");
  const hosts = [...catalog.matchAll(/mockHost: "([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(hosts.length >= 30, `카탈로그 호스트 ${hosts.length}개 — 파서가 죽었다`);
  const leaks = (text: string) => hosts.filter((host) => text.includes(host));
  assert.deepEqual(leaks(NEW_COPY_TEXT), []);
  const installFooter = footerLines(SITE_SKINS.install.footer!).join(" ");
  assert.deepEqual(leaks(installFooter), [], "설치 꼬리말");
  for (const id of Object.keys(INSTALL_APP_NAMES)) assert.deepEqual(leaks(footerLines(siteSkinFor(id)!.footer!).join(" ")), [], `D6′ ${id} 꼬리말`);
  assert.deepEqual(leaks(JSON.stringify([INSTALL_WARNING_TITLE, INSTALL_WARNING_LINES])), [], "D3′ 경고 문구");
  // 역검증 — 같은 검사기가 호스트를 품은 꼬리말 줄(설치 화면 호스트를 이메일로 넣은 사본)을 잡는다.
  const poisoned = footerLines({ ...SITE_SKINS.install.footer!, email: "help@support-app-center.invalid" }).join(" ");
  assert.deepEqual(leaks(poisoned), ["support-app-center.invalid"]);
});

// ── GS5 새 조각 ──────────────────────────────────────────────────────────────────────────────────────

test("[GS5] 새 조각(기관 머리 · 설치 소개) — 네트워크 · 저장소 · 권한 API 0 · 설치 응낙 콜백 · 제출 흐름 그대로", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const slice = (from: string, to: string) => {
    const s = file.indexOf(from);
    const e = file.indexOf(to, s + 10);
    assert.ok(s > 0 && e > s, `구간 ${from}`);
    return file.slice(s, e).replace(/^\s*\/\/.*$/gm, "");
  };
  const header = slice("function AgencySiteHeader(", "\nfunction ");
  const installer = slice("function AppInstallMockup(", "\n}\n");
  for (const block of [header, installer]) {
    assert.doesNotMatch(block, /fetch\(|httpsCallable|@\/lib\/api|localStorage|sessionStorage|indexedDB|navigator\.|Notification\.|requestPermission/);
  }
  assert.ok(installer.includes("onClick={handleConsent}") && installer.includes("onConsent?.();"), "설치 응낙 = 종전 무인자 콜백");
  assert.equal((installer.match(/onConsent\?\.\(/g) ?? []).length, 1, "응낙 콜백은 한 곳");
  const form = slice("function CredentialFormMockup(", "\nfunction ");
  assert.ok(form.includes("<form key={stepIndex} onSubmit={handleSubmit}"), "입력 화면 제출 = 종전 판정");
});

// ── GS6 줄 끝 무관 ───────────────────────────────────────────────────────────────────────────────────

test("[GS6] 이 파일의 여러 줄 소스 앵커는 LF · CRLF 원본 모두에서 한 곳 잡힌다", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8");
  const lf = file.replace(/\r\n/g, "\n");
  const crlf = lf.replace(/\n/g, "\r\n");
  const anchor = "  const guideFamily = guideFormFamilyOf(landingId);\n";
  for (const [label, source] of [["LF", lf], ["CRLF", crlf]] as const) {
    assert.notEqual(replaceOnceAnyLineEnding(source, anchor, "X\n"), source, `${label}: 앵커를 못 찾았다`);
  }
  // 역검증 — 글자 그대로 찾는 종전 방식은 CRLF 원본에서 못 찾는다.
  assert.equal(crlf.includes(anchor), false);
});

// ── GS7 이체 화면(D1 · D2) ────────────────────────────────────────────────────────────────────────────

const D2_IDS = TRANSFER_IDS.filter((id) => guideFormFamilyOf(id) === "agency-transfer");
const D1_IDS = TRANSFER_IDS.filter((id) => guideFormFamilyOf(id) === "send");

test("[GS7] D2 기관형 이체 7종 — 띠 · 방패 엠블럼 · 작은 줄 · 공지 상자 · 미리 채운 계좌 · 출금 계좌 줄 · 한도 안내 그대로", () => {
  assert.equal(D2_IDS.length, 7, `D2 ${D2_IDS.join(", ")}`);
  for (const id of D2_IDS) {
    const { markup, text } = renderLandingScreen(transferProps(id));
    const lines = text.split("\n");
    assert.ok(lines.includes(AGENCY_TRANSFER_SITE_COPY.band) && lines.includes(AGENCY_TRANSFER_SITE_COPY.sub), `${id}: 띠 · 작은 줄`);
    // 8차 AI — 본문 꼴은 사이트마다(공지 상자 또는 ※ 줄).
    if (AGENCY_SITE_IDENTITY[id]!.body === "note") assert.ok(/role="note"/.test(markup), `${id}: 공지 상자`);
    else assert.ok(lines.filter((line) => line === "※").length >= 1, `${id}: ※ 안내 줄`);
    assert.ok(/value="302-1184-5527-61"/.test(markup), `${id}: 계좌 미리 채움`);
    assert.ok(text.includes("출금 계좌") && text.includes("출금 가능 금액"), `${id}: 출금 계좌 줄(결정 — 첫 화면에 그대로)`);
    assert.ok(text.includes("1회"), `${id}: 한도 안내`);
  }
});

test("[GS7] D1 송금 요청 7종 — '간편 송금' 로고 · 받는 사람 원 · 큰 금액(0원) · 화면 숫자 자판 12개 · 금액 입력 칸 0", () => {
  assert.equal(D1_IDS.length, 7, `D1 ${D1_IDS.join(", ")}`);
  for (const id of D1_IDS) {
    const { markup, text } = renderLandingScreen(transferProps(id));
    const lines = text.split("\n");
    assert.ok(lines.includes(SEND_SITE_LOGO), `${id}: 로고`);
    assert.ok(lines.includes("노"), `${id}: 받는 사람 원 = 예금주 첫 글자`);
    assert.ok(lines.includes("0원"), `${id}: 금액 자리`);
    const inputs = markup.match(/<input[^>]*>/g) ?? [];
    assert.equal(inputs.length, 1, `${id}: 입력 칸은 미리 채운 계좌 하나뿐(금액 = 자판 · 기기 자판 0)`);
    assert.ok(/readOnly|readonly/.test(inputs[0]!), `${id}: 남은 입력 칸 = 읽기 전용 계좌`);
    const keys = markup.match(/<button type="button"[^>]*class="flex h-12 items-center justify-center rounded-xl[^"]*"/g) ?? [];
    assert.equal(keys.length, 12, `${id}: 숫자 자판 단추 12개`);
    assert.ok(markup.includes('aria-label="지우기"'), `${id}: 지우기 단추 이름`);
    assert.ok(text.includes("출금 계좌") && text.includes("출금 가능 금액"), `${id}: 출금 계좌 줄 그대로`);
  }
  // 문자 금액 미리 채움 = 큰 금액 · 한글 단위 그대로(검증 경로는 종전 `values` — 같은 값이 그대로 보인다).
  const filled = renderLandingScreen(transferProps("friend-bank-transfer", { amount: "3000000" })).text.split("\n");
  assert.ok(filled.includes("3,000,000원") && filled.includes("300만 원"), "미리 채운 금액 · 한글 단위");
  // 예금주 모름(메신저 칩) = 사람 아이콘(지어낸 이름 0).
  const anonymous = renderLandingScreen(base("friend-bank-transfer", { prefilledAccount: "302-1184-5527-61" })).text.split("\n");
  assert.equal(anonymous.includes("노"), false);
});

test("[GS7] D1 자판 — 값은 같은 `values` · 오류 지우기 그대로 · 단추만(입력 칸 0) · 네트워크 · 저장소 0 · 역검증", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const s = file.indexOf("function SendAmountPad(");
  const pad = file.slice(s, file.indexOf("\nfunction ", s + 10));
  assert.ok(s > 0, "자판 조각");
  assert.doesNotMatch(pad.replace(/^\s*\/\/.*$/gm, ""), /<input|fetch\(|localStorage|sessionStorage|indexedDB|navigator\./);
  assert.ok(pad.includes('type="button"'), "자판 단추는 제출 단추가 아니다");
  const form = file.slice(file.indexOf("function CredentialFormMockup("));
  assert.ok(form.includes("setValues((current) => ({ ...current, [field.label]: next }));"), "자판 값 = 같은 `values` 칸");
  // 역검증 — 자판 분기를 끊은 사본은 금액 입력 칸이 되살아나 위 단언(입력 칸 1개)에 걸린다.
  const { poisoned, original, overrides } = poisonedComponentSource("if (sendPage && field.amount) {", "if (false) {");
  assert.notEqual(poisoned, original, "자판 분기 앵커");
  const dirty = renderLandingScreen(transferProps("friend-bank-transfer"), overrides).markup;
  assert.equal((dirty.match(/<input[^>]*>/g) ?? []).length, 2, "오염 사본 = 금액 입력 칸이 돌아온다");
});

// ── 2026-12-15 판정표 FP — 과태료 고지서 조회 화면 = 실제 교통 민원 포털 꼴(docs/research/fine-smishing-real-site-2026-12.md) ─────────

test("[FP1 · FP2 · FP3] 과태료 고지서 조회 — 흰 머리 · 파랑 산세리프 이름 · 로그인 알약 · 경로 줄 · ※ 안내 · 정책 줄 꼬리말 / 짙은 띠 · 명조 · 굵은 남색 밑줄 0", () => {
  assert.equal(FINE_PORTAL_LANDING_ID, "parcel-redelivery");
  const { markup, text } = renderLandingScreen(base(FINE_PORTAL_LANDING_ID));
  const lines = text.split("\n");
  // FP1 — 이름 한 줄 텍스트 노드(T190) · 알약 · 띠 · 명조 · 굵은 밑줄 0
  assert.ok(lines.includes("경찰청 교통과태료 조회센터"), "사이트 이름 한 줄");
  assert.ok(lines.includes(FINE_PORTAL_COPY.login), "로그인 알약");
  assert.equal(markup.includes(bgOf(SITE_SKINS.agency.band!.bg)), false, "짙은 남색 띠 0");
  assert.equal(markup.includes(`border-bottom:3px solid ${SITE_SKINS.agency.accent}`), false, "굵은 남색 밑줄 0");
  assert.equal(markup.includes("font-family:var(--font-display)"), false, "명조 0");
  assert.ok(markup.includes(bgOf(FINE_PORTAL_SKIN.buttonBg)), "파랑 버튼");
  // FP2 — 경로 줄 · 제목 아래 2px 선 · ※ 안내 줄 · 모서리 8px · 입력 테두리
  for (const crumb of FINE_PORTAL_COPY.crumbs) assert.ok(lines.includes(crumb), `경로 줄 "${crumb}"`);
  assert.ok(lines.includes(FINE_PORTAL_COPY.pageTitle) && lines.includes(FINE_PORTAL_COPY.formTitle), "큰 페이지 제목 · 입력 상자 제목");
  // 8차 ③ — 종전 장식 탭 → 누르는 인증 방법 카드(첫 카드 선택된 채).
  for (const method of AUTH_METHOD_COPY.methods) assert.ok(lines.includes(method.label), `방법 카드 "${method.label}"`);
  assert.ok(/aria-pressed="true"/.test(markup), "첫 카드 선택 표시");
  assert.ok(markup.includes(bgOf(FINE_PORTAL_TOKENS.pageBg)), "연회색 본문 바탕");
  assert.equal(/role="note"/.test(markup), false, "공용 틀의 공지 상자 0(전용 골격)");
  assert.ok(markup.includes(`border-bottom:2px solid ${finePortalPalette().headline}`), "제목 아래 검은 2px 선");
  assert.ok(lines.filter((line) => line === "※").length >= 2, "※ 안내 줄");
  assert.ok(markup.includes(`border-radius:${FINE_PORTAL_TOKENS.inputRadius}px`), "모서리 8px");
  assert.ok(markup.includes(`border-color:${FINE_PORTAL_TOKENS.border}`), "입력 테두리 #58616A");
  // FP3 — 정책 줄이 주소 줄보다 먼저 · ⓒ 줄 한 번
  const policyAt = lines.indexOf(FINE_PORTAL_COPY.policies[0]);
  assert.ok(policyAt >= 0 && policyAt < lines.indexOf("누리달시 너울구 너울길 9"), "정책 줄 → 주소");
  assert.equal(lines.filter((line) => line === "ⓒ 경찰청 교통과태료 조회센터").length, 1);
});

// 2026-12-15 8차 — FP4 뒤집기(의도된 갱신): 다른 기관형도 흰 머리(판정표 AI)지만 과태료 포털과는 다른 사이트다(로그인 알약 · 포털 파랑 0).
test("[FP4] 다른 기관형은 과태료 포털 꼴이 아니다(로그인 알약 · 포털 파랑 0 · 사이트별 강조색)", () => {
  // 10차 2차 — 사건 기록 열람은 실측 파랑(CASE_RECORD_PORTAL.blue) 알약이라 [CR1]이 따로 본다(의도된 갱신).
  for (const id of ["asset-check-site", "safe-account-transfer"]) {
    const props = id === "safe-account-transfer" ? transferProps(id) : base(id);
    const { markup, text } = renderLandingScreen(props);
    assert.equal(text.split("\n").includes(FINE_PORTAL_COPY.login), false, `${id}: 로그인 알약 0`);
    assert.equal(markup.includes(bgOf(FINE_PORTAL_SKIN.buttonBg)), false, `${id}: 포털 파랑 버튼 0`);
    assert.ok(markup.includes(bgOf(AGENCY_SITE_IDENTITY[id]!.accent)), `${id}: 사이트 강조색 버튼`);
  }
});

test("[FP 대비] 포털 색 쌍이 전부 기준 이상(글자 4.5:1 · 비텍스트 3:1)", () => {
  const p = finePortalPalette();
  const t = FINE_PORTAL_TOKENS;
  const s = FINE_PORTAL_SKIN;
  const text = (name: string, fg: string, bg: string): Pair => ({ name, fg, bg, kind: "text", min: 4.5 });
  const non = (name: string, fg: string, bg: string): Pair => ({ name, fg, bg, kind: "nonText", min: 3 });
  const pairs: Pair[] = [
    text("headline/page", p.headline, s.pageBg),
    text("body/page", p.body, s.pageBg),
    text("hint/page", p.hintText, s.pageBg),
    text("button", s.buttonText, s.buttonBg),
    text("logo", s.headerText, s.headerBg),
    text("banner", t.text, t.bannerBg),
    text("label/labelBg", p.headline, t.labelBg),
    text("footer", s.footerText, s.footerBg),
    text("footer.policy", s.accent, s.footerBg),
    text("note.mark", s.accent, s.pageBg),
    text("error/page", p.errorText, s.pageBg),
    non("border/page", t.border, s.pageBg),
    // 전용 화면 골격 — 연회색 본문 · 파랑 안내 카드 · 꺼진 탭.
    text("headline/portalBg", p.headline, t.pageBg),
    text("body/portalBg", p.body, t.pageBg),
    non("border/portalBg", t.border, t.pageBg),
    text("card.headline", s.buttonText, s.accent),
    text("card.body", t.cardText, s.accent),
    text("tab.off", t.tabOffText, t.tabOffBg),
  ];
  assert.deepEqual(failures(pairs), []);
});

// ── 2026-12-15 8차 ③(Q5) 본인 확인 방법 카드 ─────────────────────────────────────────────────────────────

test("[AM1] 기관형 신원 칸 화면 · 과태료 포털 = 방법 카드 3장(누르는 단추 · 첫 카드 선택) + 본인 확인 칸은 그대로(카탈로그 칸 첫 렌더 유지) / 이체 화면 = 카드 0", () => {
  // 10차 2차 — 사건 기록 열람 첫 화면은 실제 포털처럼 인증 카드 3장 · 입력 칸 0(카드 알약 → 실명 확인 단계) — [CR1] · [CR3]이 고정(의도된 갱신).
  const gated = ["asset-check-site", FINE_PORTAL_LANDING_ID];
  for (const id of gated) {
    const { text, markup } = renderLandingScreen(base(id));
    const lines = text.split("\n");
    for (const method of AUTH_METHOD_COPY.methods) assert.ok(lines.includes(method.label) && lines.includes(method.sub), `${id}: 카드 ${method.label}`);
    assert.equal((markup.match(/aria-pressed="true"/g) ?? []).length, 1, `${id}: 선택 카드 1장`);
    assert.equal((markup.match(/aria-pressed="false"/g) ?? []).length, AUTH_METHOD_COPY.methods.length - 1, `${id}: 나머지 카드`);
    assert.ok((markup.match(/<input[^>]*>/g) ?? []).length >= 2, `${id}: 본인 확인 칸 그대로`);
    assert.ok(lines.indexOf(AUTH_METHOD_COPY.heading) >= 0, `${id}: 제목`);
  }
  // 신원 칸 없는 첫 화면(이체)은 카드 0 — 종전 첫 화면 그대로.
  assert.equal(renderLandingScreen(transferProps("safe-account-transfer")).text.includes(AUTH_METHOD_COPY.heading), false);
});
test("[AM2] 카드 누름 = 화면 단계만(콜백 · 저장 · 네트워크 0) · 속은 순간 제출 콜백 위치 · 이벤트 순서 그대로 · 역검증", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const s = file.indexOf("function AuthMethodPicker(");
  const picker = file.slice(s, file.indexOf("\nfunction FinePortalHeader", s));
  assert.ok(s > 0 && picker.length > 300, "카드 조각");
  assert.doesNotMatch(picker.replace(/^\s*\/\/.*$/gm, ""), /onCredentialSubmit|onLandingStep|onConsent|fetch\(|localStorage|sessionStorage|<input/);
  assert.match(picker, /onClick=\{\(\) => onPick\(method\.label\)\}/, "카드 = 고른 글자 하나만 부모 state로");
  const form = file.slice(file.indexOf("function CredentialFormMockup("), file.indexOf("\nfunction ", file.indexOf("function CredentialFormMockup(") + 10));
  assert.equal((form.match(/onCredentialSubmit\?\.\(/g) ?? []).length, 2, "제출 콜백 = 종전 두 곳(이체 비교 · 그 밖) — finishSubmit 안");
  assert.ok(form.includes("onPick={setAuthMethod}") && form.includes("onPickAuth={setAuthMethod}"), "카드 → setAuthMethod만(선택 표시)");
  assert.ok(file.includes('const STEP_FLOW_EVENTS: readonly LandingProgressEvent[] = ["landing_identity", "landing_converted", "landing_amount"];'), "단계 이벤트 순서 그대로");
  // 역검증 — 카드 누름에 제출을 묶은 사본은 위 검사에 걸린다.
  const dirty = picker.replace("onClick={() => onPick(method.label)}", "onClick={() => { onPick(method.label); onCredentialSubmit?.(); }}");
  assert.match(dirty, /onCredentialSubmit/);
});

test("[OL1] 8차 ④ 공문 열람본 = 두문(기관명) · 수신 · 경유 · 제목 · 번호 본문 · 끝. · 발신 명의 + 관인 · 기안 · 결재 · 시행 · 공개 구분 / 사건 기록 열람본은 종전 꼴", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const s = file.indexOf("{landingId === OFFICIAL_LETTER_LANDING_ID ? (");
  const letter = file.slice(s, file.indexOf(") : (\n              <>", s));
  assert.ok(s > 0 && letter.length > 1500, "공문 갈래");
  for (const part of ["수신", "경유", "제목", "끝.", "시행 ", "접수 ( )", "공개 구분 비공개", "{recordDocument.issuer.replace(/청$/, \"\")}장", "recordDocument.sealLabel", "recordDocument.approvalRows", "recordDocument.noticeLines", "recordDocument.caseRows"]) assert.ok(letter.includes(part), part);
  assert.ok(file.includes('const OFFICIAL_LETTER_LANDING_ID = "proxy-official-letter";'), "공문 꼴 = 대리구매 공문 한 곳");
  assert.doesNotMatch(letter, /\b(on[A-Z]\w*|fetch)\(/, "공문 갈래 = 그리기 전용");
});

test("[IS1] 8차 — 마켓 꼴 설치 앱마다 평점 · 리뷰 · 다운로드 줄이 다르다(같은 숫자 줄 반복 0) · 긴 숫자 0", () => {
  const ids = Object.keys(INSTALL_APP_NAMES).filter((id) => id !== "parcel-install");
  const keys = ids.map((id) => installStoreStatsFor(id).map((stat) => stat.value + stat.label).join("|"));
  assert.equal(new Set(keys).size, ids.length, "앱마다 다른 줄");
  for (const key of keys) assert.equal(/\d{5,}/.test(key.replace(/,/g, "")), false, key);
});
// ── 2026-12-15 10차 시범(2차 — 사용자 결정 "실제 사건조회와 최대한 같게") — docs/research/case-record-real-screens-2026-12.md ─────

const caseVerifyStage = () => poisonedComponentSource("const [picked, setPicked] = useState(-1);", "const [picked, setPicked] = useState(0);");

test("[CR1] 사건 기록 열람 첫 화면 = 실제 포털 꼴: 경로 두 칸 · 가운데 제목 · 안내 알약 · 인증 카드 3장(제목 · 설명 · 파랑 알약) · 입력 칸 0 · 단계 0 · 참고사항 5줄 + 회색 알약 · 3×2 링크 꼬리말", () => {
  const { text, markup } = renderLandingScreen(base("case-record-view"));
  const lines = text.split("\n");
  const c = CASE_RECORD_SITE_COPY;
  for (const line of [c.wordmarkEn, c.pathMenu, c.pageTitle, c.noticePill, c.guideTitle, c.guidePill, ...c.policies]) assert.ok(lines.includes(line), line);
  for (const method of c.methods) {
    assert.ok(lines.includes(method.title) && lines.includes(method.button), `카드 ${method.title}`);
    for (const line of method.lines) assert.ok(lines.includes(line), line);
  }
  for (const line of c.guideLines) assert.ok(lines.includes(line.text), line.text);
  assert.equal((markup.match(/<input/g) ?? []).length, 0, "첫 화면 입력 칸 0(실제와 같음)");
  assert.equal(/aria-current="step"/.test(markup), false, "단계 표시 0");
  assert.equal((markup.match(new RegExp(`background-color:${CASE_RECORD_PORTAL.blue}`, "g")) ?? []).length, 4, "파랑 알약 4개(안내 1 + 카드 3)");
  assert.ok(markup.includes(`background-color:${CASE_RECORD_PORTAL.grayPill}`), "회색 알약");
  assert.ok(lines.includes("ⓒ 사건조회 안내센터"), "ⓒ 줄");
  // 다른 사이트는 이 꼴을 쓰지 않는다(기관형 11곳 + 과태료 포털 + 이체 첫 화면).
  const others: [string, Record<string, unknown>][] = [
    ...Object.keys(AGENCY_SITE_IDENTITY).filter((id) => id !== "case-record-view" && id !== "institution-case-record").map((id) => [id, base(id)] as [string, Record<string, unknown>]),
    [FINE_PORTAL_LANDING_ID, base(FINE_PORTAL_LANDING_ID)],
    ["safe-account-transfer(이체)", transferProps("safe-account-transfer")],
  ];
  assert.ok(others.length >= 13);
  for (const [id, props] of others) {
    const other = renderLandingScreen(props);
    const otherLines = other.text.split("\n");
    for (const line of [c.wordmarkEn, c.guideTitle, c.methods[0].button, c.policies[5]]) assert.equal(otherLines.includes(line), false, `${id}: ${line} 0`);
    assert.equal(other.markup.includes(`background-color:${CASE_RECORD_PORTAL.blue}`), false, `${id}: 포털 파랑 0`);
  }
});

test("[CR3] 카드 알약 뒤 = 실명 확인 상자: 카탈로그 본인 확인 칸 · 파랑 알약 제출(카탈로그 버튼 문구) · 회색 이전으로 · 같은 머리", () => {
  const { poisoned, original, overrides } = caseVerifyStage();
  assert.notEqual(poisoned, original, "단계 state 앵커를 찾지 못했다");
  const { text, markup } = renderLandingScreen(base("case-record-view"), overrides);
  const lines = text.split("\n");
  assert.ok((markup.match(/<input/g) ?? []).length >= 3, "본인 확인 칸");
  for (const label of ["성명", "생년월일", "휴대전화 번호"]) assert.ok(lines.includes(label), label);
  assert.ok(lines.includes("사건 기록 열람하기") && lines.includes(CASE_RECORD_SITE_COPY.verifyBack), "제출 · 이전으로");
  assert.match(markup, new RegExp(`<button type="submit"[^>]*background-color:${CASE_RECORD_PORTAL.blue}`), "파랑 제출 알약");
  assert.ok(lines.includes(CASE_RECORD_SITE_COPY.wordmarkEn) && lines.includes(CASE_RECORD_SITE_COPY.pathMenu), "같은 머리");
  // 2026-12-20 — 카드 위 안내 줄은 카드 단계에만(칸 라벨과 겹침 0) · 생년월일 칸은 뒷자리 첫 숫자 전이면 '-' + 빈 한 칸을 그린다(7자리 검증과 같은 꼴).
  assert.equal(lines.includes(CASE_RECORD_SITE_COPY.pickLead), false, "실명 확인 단계엔 카드 안내 줄 0");
  assert.ok(markup.includes("border-dashed"), "생년월일 빈 뒷자리 첫 칸");
});

test("[CR5 2026-12-20] 운영 재검증(fv-h3vn '칸이 안 보여요') — 카드 단계 첫 화면에 '간편인증 로그인을 누르면 입력 칸이 나온다' 안내 한 줄 · 입력 칸 0 그대로", () => {
  const { text, markup } = renderLandingScreen(base("case-record-view"));
  const lines = text.split("\n");
  assert.ok(lines.includes(CASE_RECORD_SITE_COPY.pickLead), "안내 줄");
  assert.ok(CASE_RECORD_SITE_COPY.pickLead.includes(CASE_RECORD_SITE_COPY.methods[0].button), "안내 줄이 누를 단추 이름을 가리킨다");
  assert.ok(lines.indexOf(CASE_RECORD_SITE_COPY.pickLead) < lines.indexOf(CASE_RECORD_SITE_COPY.methods[0].title), "카드보다 위");
  assert.equal((markup.match(/<input/g) ?? []).length, 0, "첫 화면 입력 칸 0(실제 꼴 유지)");
});

test("[CR2] 전용 화면은 값을 저장 · 전송하지 않는다(콜백 · 네트워크 0 · 제출 = 부모 handleSubmit) · 카드 알약 = 화면 단계만 · 제출 뒤 머리 = 같은 포털 머리", () => {
  const file = readFileSync(resolvePath(COMPONENT_PATH), "utf8").replace(/\r\n/g, "\n");
  const s = file.indexOf("function CaseRecordMethodArt(");
  const part = file.slice(s, file.indexOf("\ntype FxPage", s));
  assert.ok(s > 0 && part.length > 5000, "전용 화면 조각");
  assert.doesNotMatch(part.replace(/^\s*\/\/.*$/gm, ""), /onCredentialSubmit|onLandingStep|fetch\(|localStorage|sessionStorage|maxLength/);
  assert.match(part, /<form onSubmit=\{onSubmit\}/, "제출 = 부모 handleSubmit");
  assert.match(part, /onPickAuth\(item\.title\);\n\s+setPicked\(index\);/, "카드 알약 = 고른 글자 + 단계 state");
  assert.match(file, /onSubmit=\{handleSubmit\}\n\s+copyright=\{issuerMark\}/, "부모가 handleSubmit을 넘긴다");
  assert.match(file, /isCaseRecordLanding\(landingId\) && agencyIdentity && agencyCopy \? \(\n(?:.*\n)?\s+<CaseRecordHeader /, "제출 뒤 열람본 머리 = CaseRecordHeader");
});

test("[CR4] 사건 기록 열람 포털 색 쌍 대비(글자 4.5:1) — 실측 파랑 #0F86C9(흰 글자 4.0:1)는 기준 미달이라 한 단계 짙게", () => {
  const p = CASE_RECORD_PORTAL;
  const text = (name: string, fg: string, bg: string): Pair => ({ name, fg, bg, kind: "text", min: 4.5 });
  assert.deepEqual(
    failures([
      text("pill", p.white, p.blue),
      text("grayPill", p.white, p.grayPill),
      text("blueText", p.blue, p.white),
      text("muted", p.muted, p.white),
      text("body", p.text, p.white),
    ]),
    [],
  );
  assert.ok(pairContrast({ name: "실측", fg: p.white, bg: "#0F86C9", kind: "text" }) < 4.5, "실측 파랑은 기준 미달(그래서 짙게)");
});
