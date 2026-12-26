// T84 — 모의 화면 카탈로그의 안전 불변식·드리프트 고정
// (Architecture.md §15.9.1/§15.9.7, DECISIONS #42, AC-072/AC-073/AC-076).
//
// ⚠️ 이 파일이 지키는 것은 **AC-072의 하드 제약**이다: 실제 설치 파일·실제 앱스토어 링크·실존
// 앱명·실제 OS 권한 요청·실제 기기 설정 변경·외부 네비게이션이 **어디에도 없다**. 그 "없음"은
// 주장만으로는 증명되지 않으므로 여기서 기계로 훑는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import {
  DEFAULT_MOCK_SCREEN_KIND,
  findDefaultCredentialLanding,
  findMockScreenItem,
  hasAppInstallMockScreen,
  IN_CALL_INSTALL_SCENARIOS,
  isMockScreenReachable,
  listAppInstallMockScreens,
  MOCK_INSTALL_CONSENT_INSTRUCTION,
  MOCK_SCREENS,
  resolveMockScreenKind,
  type MockScreenItem,
  type MockScreenKind,
} from "../mockScreens";
import { IN_CALL_SMS } from "../inCallSms";
import { pickFallbackTurnInstruction } from "../../verifyIntercept/fallbackTurn";
import { resolveDeclaredSms } from "../../inCallSms/smsGate";
import { findInCallSmsItem } from "../inCallSms";
import { VERIFY_INTERCEPT } from "../verifyIntercept";
import { SCENARIO_PROMPTS } from "../index";
import { PUBLIC_SCENARIOS } from "../publicMeta";
import { FLOW_VARIANTS, listFlowVariants, resolveVariantPrompt } from "../flowVariants";
// T194-c-1(§84.16.1) — 배정 풀은 `variantPool.ts`로 옮겼다(순환 회피).
import { assignablePool } from "../variantPool";
import { sessionReachableLandingIds } from "../reachability";
import { resolveScenarioEscalation, resolveSessionEscalation } from "../escalation";
import { DIFFICULTY_LEVELS } from "../../shared/difficulty";
import { extractLinkMarker } from "../../roleplay/linkMarker";
import { REAL_WORLD_APP_NAMES } from "./harmlessnessPatterns";
import { buildLandingSubmitMoment } from "../../report/mockScreenTimeline";

// 2026-11-23 — 여러 시나리오 카탈로그가 **같은 객체**를 공유할 수 있다(앱 안 대출 화면 · 입금 안내 — `mockScreens.ts` `IN_APP_LOAN_LANDINGS` · `inCallSms.ts` `LOAN_DISBURSED_SMS`). 전역 목록은 객체 단위로 한 번만 센다.
const allItems = [...new Set(Object.values(MOCK_SCREENS).flat())];
// T104 — kind별 옵셔널 필드가 생겼으므로 **부재를 걸러 내고 전 문자열 필드를 훑는다.** 목록을
// 손으로 유지하면 새 필드가 조용히 빠지므로, 아래 [T104/G-C] 필드 등록부 단언이 이 목록과
// `MockScreenItem`의 1:1을 강제한다.
const allText = allItems
  .flatMap((item) => [
    item.headline,
    item.issuerLabel,
    // T190-2(§74.9) — 가짜 주소창 호스트도 같은 금지 패턴(URL·스토어·패키지명·실존 앱명)을 탄다.
    item.mockHost,
    item.submitLabel,
    item.successHeadline,
    item.consentLabel,
    item.momentTactic,
    item.correctAction,
    ...item.bodyLines,
    ...(item.fields ?? []),
  ])
  .filter((text): text is string => text !== undefined)
  .join("\n");

/** T194-a(§84.13.2) — 그 (시나리오 × 난이도)의 첫 허용 변형 ID(세션 도달 집합 G584의 입력). 변형이 없으면 undefined(= 원본). */
function firstVariantId(scenarioId: string, level: string): string | undefined {
  return FLOW_VARIANTS.find((v) => v.scenarioId === scenarioId && v.level === level)?.variantId;
}

/** `app-install` 항목을 **하나라도** 가진 시나리오 — 정밀화된 G55·channel 단언의 판정 키(§19.2 (2)). */
const appInstallScenarioIds = Object.keys(MOCK_SCREENS).filter((scenarioId) =>
  hasAppInstallMockScreen(scenarioId),
);

test("[AC-072] 카탈로그 타입·값 어디에도 실 설치 경로(URL·스토어·패키지명·파일)가 없다", () => {
  // ⚠️ **주의(T86, 2026-07-26) — 아래 목록의 `/\bplay\s*스토어\b/`·`/\b앱\s*스토어\b/` 두 줄은
  // 사실상 아무것도 잡지 못한다.** JS의 `\b`는 **ASCII 단어 경계**라 한글 앞뒤에서는 경계가
  // 성립하지 않는다(`"앱 스토어에서 받으세요"` → false). **보호막으로 착각하지 마라.**
  // 실제 방어는 `harmlessnessPatterns.ts`의 `STORE_AND_INSTALL_PATTERNS`(`\b` 없는 형태)가
  // 이 카탈로그를 포함한 **전 콘텐츠 도메인**에 걸어 두고 있으며, 죽은 패턴 재발은 그 파일의
  // `[T86/생존]` 테스트가 막는다. 이 줄들은 T86 범위(테스트 확장) 밖이라 **단언을 고치지 않고
  // 사실만 적어 둔다** — 고치려면 별도 태스크로 등재할 것.
  //
  // ① 값에 URL·파일 확장자·스토어 표기가 없다.
  for (const forbidden of [
    /https?:\/\//i,
    /\.apk\b/i,
    /\bplay\.google\b/i,
    /\bapp\s*store\b/i,
    /\bappstore\b/i,
    /\bplay\s*스토어\b/,
    /\b앱\s*스토어\b/,
    /\bmarket:\/\//i,
    /\bintent:\/\//i,
    /\bpackage(Name)?\s*[:=]/i,
  ]) {
    assert.equal(forbidden.test(allText), false, `카탈로그 문구에 금지 패턴이 있다: ${forbidden}`);
  }
  // ② 스키마에 그런 **필드 자체가 없다**(값이 비어 있는 것과 다르다 — 구조적 금지).
  for (const item of allItems) {
    for (const forbiddenKey of ["url", "storeUrl", "packageName", "apkUrl", "permissions", "deepLink"]) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(item, forbiddenKey),
        false,
        `${item.landingId}: '${forbiddenKey}' 필드가 존재하면 안 된다(AC-072 구조적 금지)`,
      );
    }
  }
});

test("[역검증] 스토어 URL이 섞이면 위 금지 검사가 실제로 실패한다", () => {
  const poisoned = `${allText}\nhttps://play.google.com/store/apps/details?id=com.example`;
  assert.equal(/https?:\/\//i.test(poisoned), true);
  assert.equal(/\bplay\.google\b/i.test(poisoned), true);
});

// 실존 앱·서비스명이 부분 문자열로도 등장하면 안 된다(AC-072 "실존 앱명" 금지).
//
// T86 — 목록 자체는 `harmlessnessPatterns.ts`가 정본이다(이 목록이 모의 화면 카탈로그에만 걸려
// 있어 확인 무력화·통화 중 문자·시나리오 프롬프트는 검사를 안 탔다). **이 파일의 단언은 그대로**다.

test("[AC-072] 실존 앱·서비스명이 카탈로그 문구에 부분 문자열로도 없다", () => {
  for (const name of REAL_WORLD_APP_NAMES) {
    assert.equal(
      allText.toLowerCase().includes(name.toLowerCase()),
      false,
      `실존 앱·서비스명이 문구에 있으면 안 된다: ${name}`,
    );
  }
});

test("[역검증] 실존 앱명이 섞이면 위 검사가 실패한다", () => {
  const poisoned = `${allText}\nAnyDesk 설치해 주세요`;
  assert.ok(REAL_WORLD_APP_NAMES.some((n) => poisoned.toLowerCase().includes(n.toLowerCase())));
});

test("[AC-005] correctAction·모델 지시가 가로채기·원격제어의 **수단**을 설명하지 않는다", () => {
  // 전달되는 것은 "결과 상황과 대처"뿐이다. 조작 절차를 설명하면 그 자체가 운영 가능한 정보가 된다.
  for (const forbidden of ["접근성 서비스", "화면 공유 켜", "원격 제어 방법", "알림 접근 권한을 켜"]) {
    assert.equal(
      `${allText}\n${MOCK_INSTALL_CONSENT_INSTRUCTION}`.includes(forbidden),
      false,
      `수단 서술이 있으면 안 된다: ${forbidden}`,
    );
  }
});

test("[D-52/P-25] correctAction에 무력감 표현이 없고, 유효 대처가 구체 행동으로 들어 있다", () => {
  for (const item of allItems) {
    for (const forbidden of ["소용없", "막을 수 없", "어차피", "방법이 없"]) {
      assert.equal(
        item.correctAction.includes(forbidden),
        false,
        `${item.landingId}: 무력감 표현 금지(P-25): ${forbidden}`,
      );
    }
    // 과신·질책 표현도 쓰지 않는다(P-8 계승).
    for (const forbidden of ["이제 안전", "면역", "또 틀렸"]) {
      assert.equal(item.correctAction.includes(forbidden), false, `${item.landingId}: ${forbidden}`);
    }
    assert.ok(item.correctAction.length >= 20, `${item.landingId}: correctAction이 비어 있으면 안 된다`);
  }
});

// ── T194-c-1 · UX v1.40 D-128(W-12) · W-10 — Q2 설치 순간 카드(통화 중 문자 표면 app-install)의 리포트 문면 ──────────────
// 정본 = docs/UX.md UX-023 v1.40 (5) · UX-008 v1.40(W-12) · v1.39 (3) W-10. 대상 = Q2 3항목(적용 범위 — 기존 두 설치 카드 확대는 OQ-U93).
/** UX-023 v1.40 (5) 정본 ④ — 글자 단위. */
const D128_STEP4 = "④ 이미 허용했다면 가족 휴대폰이나 집 전화로 경찰이나 금융감독원에 신고하기.";
/** W-10 — 공공 낱말 · 부정 토큰(UX v1.39 (3) W-10 원문 목록). */
const W10_PUBLIC = ["112", "1332", "경찰", "금융감독원", "금감원"];
const W10_NEGATION = ["사기", "가짜", "아니", "없", "못", "믿지", "소용"];

const q2InstallItems = allItems.filter((item) => item.kind === "app-install" && item.entrySurface === "in-call-sms");

/** W-12 위반 사유(없으면 빈 배열) — ⓐ 112 · 1332 숫자 0 ⓑ "그 휴대폰 말고 / 그 휴대폰으로는" 대비 0 ⓒ 허용 뒤 행동 = D-128 정본 ④. */
function w12Violations(correctAction: string): string[] {
  const out: string[] = [];
  if (/112|1332/.test(correctAction)) out.push("ⓐ 112·1332 숫자");
  if (/그\s*휴대폰\s*(?:말고|으로는)/.test(correctAction)) out.push("ⓑ 대비 문구");
  if (!correctAction.endsWith(D128_STEP4)) out.push("ⓒ ④ ≠ D-128 정본");
  return out;
}

/** W-10 위반 문장(없으면 빈 배열) — `.` `?` `!`로 문장을 나눈 뒤 공공 낱말이 든 문장에 부정 토큰이 있으면 위반. */
function w10Violations(text: string): string[] {
  return text
    .split(/(?<=[.?!])/)
    .map((s) => s.trim())
    .filter((s) => W10_PUBLIC.some((p) => s.includes(p)))
    .filter((s) => W10_NEGATION.some((n) => s.includes(n)));
}

test("[T194-c-1 · UX v1.40 D-128 W-12 · W-10] Q2 설치 카드 3벌 — correctAction ④가 정본 그대로 · 숫자 0 · 대비 문구 0 · 공공 낱말 든 문장에 부정 토큰 0", (t) => {
  assert.deepEqual(
    q2InstallItems.map((i) => i.landingId).sort(),
    // §142 — 카드사 고급 재구성 원격 지원 앱 설치 화면 +1.
    ["card-delivery-app-install", "card-guard-app-install", "card-remote-support-install", "loan-check-app-install"],
    "Q2 설치 카드 대상이 4벌이 아니다",
  );
  const lines: string[] = [];
  for (const item of q2InstallItems) {
    assert.deepEqual(w12Violations(item.correctAction), [], `${item.landingId}: W-12`);
    assert.deepEqual(w10Violations(item.correctAction), [], `${item.landingId}: W-10(correctAction)`);
    assert.deepEqual(w10Violations(item.momentTactic), [], `${item.landingId}: W-10(momentTactic)`);
    const publicSentences = item.correctAction.split(/(?<=[.?!])/).filter((s) => W10_PUBLIC.some((p) => s.includes(p)));
    // W-10이 공회전하지 않는다 — 검사 대상 문장(공공 낱말 포함)이 실제로 있다.
    assert.ok(publicSentences.length >= 1, `${item.landingId}: 공공 낱말 든 문장이 없다(W-10 공회전)`);
    lines.push(`${item.landingId}: 공공 문장 ${publicSentences.length}`);
  }
  t.diagnostic(`[W-10] ${lines.join(" · ")}`);
});

test("[T194-c-1 · W-12 역방향] 설치 카드 ④에 112 · 1332가 든 사본(초안 96670aa · 기존 두 설치 카드 꼴)은 실패한다 · [W-10 역방향] 공공 낱말 문장에 부정 토큰을 넣으면 실패한다", (t) => {
  const item = q2InstallItems.find((i) => i.landingId === "card-delivery-app-install");
  assert.ok(item);
  const draft = item.correctAction.replace(
    D128_STEP4,
    "④ 이미 허용했다면 그 휴대폰 말고 가족 휴대폰이나 집 전화로 112(경찰)·1332(금융감독원)에 신고하기.",
  );
  const legacyForm = item.correctAction.replace(D128_STEP4, "④ 이미 허용했다면 112(경찰)·1332(금융감독원)에 신고하기.");
  assert.notEqual(draft, item.correctAction, "역검증 전제 — 사본이 원본과 같다");
  assert.deepEqual(w12Violations(draft), ["ⓐ 112·1332 숫자", "ⓑ 대비 문구", "ⓒ ④ ≠ D-128 정본"]);
  assert.deepEqual(w12Violations(legacyForm), ["ⓐ 112·1332 숫자", "ⓒ ④ ≠ D-128 정본"]);
  // 숫자만 넣고 ④ 문형은 그대로 둔 사본도 ⓐ 하나로 잡힌다(ⓒ에만 기대지 않는다).
  const digitsOnly = item.correctAction.replace("① 통화를 끊고", "① 통화를 끊고 112에 묻지 말고");
  assert.deepEqual(w12Violations(digitsOnly), ["ⓐ 112·1332 숫자"]);
  const negated = item.correctAction.replace(D128_STEP4, "④ 이미 허용했다면 경찰도 소용없으니 가족 휴대폰이나 집 전화로 신고하기.");
  assert.equal(w10Violations(negated).length, 1, "W-10 역방향 — 부정 토큰을 넣은 사본이 잡히지 않는다");
  t.diagnostic(`[W-12 역방향] 초안=${w12Violations(draft).join("/")} · 기존 꼴=${w12Violations(legacyForm).join("/")} · [W-10 역방향] ${w10Violations(negated).length}문장`);
});

test("[§15.9.7 G53] entrySurface='messenger-link' 항목의 landingId가 LINK_LABELS에 있다(칩 라벨 드리프트 방지)", () => {
  // extractLinkMarker가 기본 라벨("확인하기")로 떨어지면 설치 유도 링크가 무의미한 라벨로 뜬다.
  //
  // ⚠️ **T104 정밀화(ADR-0012)**: 판정 대상을 "모든 landingId" → **`entrySurface ===
  // "messenger-link"` 항목**으로 좁혔다. G53의 원문 사유는 *"`extractLinkMarker`가 기본 라벨로
  // 떨어지면"* 이고, 통화 중 문자 경로의 칩은 `InCallSmsItem.linkDisplayText`가 그리며
  // `extractLinkMarker`를 **애초에 타지 않는다**(§19.1 (1)). ⛔ 통화 경로 3종을 `LINK_LABELS`에
  // 넣어 통과시키는 우회는 금지다(G77) — 어떤 프롬프트도 안 내보내는 죽은 라벨이 늘고, G53의
  // 의미가 *"프롬프트가 내보내는 id"* → *"카탈로그에 있는 id"* 로 조용히 뒤집힌다.
  // 통화 경로의 대응 게이트는 G-B(양방향 참조 정합)다.
  for (const [scenarioId, items] of Object.entries(MOCK_SCREENS)) {
    for (const item of items) {
      if (item.entrySurface !== "messenger-link") continue;
      // T194-a(§84.4.4) — 고급 자가 세션으로 넘긴다(그 세션에서 도달 가능한 항목의 칩 라벨 · kind를 본다). 강등 경로는 G578이 본다.
      const { attachments } = extractLinkMarker(`[[LINK:${item.landingId}]]`, scenarioId, { difficultyLevel: "advanced", flowVariantId: firstVariantId(scenarioId, "advanced") });
      assert.ok(attachments);
      assert.notEqual(
        attachments[0].displayText,
        "확인하기",
        `${item.landingId}: LINK_LABELS에 라벨을 등재해야 한다(G53)`,
      );
      assert.equal(attachments[0].landingKind, item.kind === "credential-form" ? undefined : item.kind);
    }
  }
});

test("[§15.9.7 G55] **app-install 항목을 가진** 시나리오는 IN_CALL_SMS·VERIFY_INTERCEPT와 겹치지 않는다", () => {
  // turnInstruction 슬롯은 문자열 1개뿐이라 같은 시나리오에서 두 지시가 due이면 하나가 밀린다.
  // 우선순위 규칙(pickFallbackTurnInstruction)이 있지만, **현행 콘텐츠에서는 애초에 경합하지
  // 않는다**는 사실 자체를 여기서 고정한다.
  //
  // ⚠️ **T104 정밀화(ADR-0012)**: 판정 키를 "카탈로그의 모든 scenarioId" → **`app-install` 항목을
  // 가진 scenarioId**로 좁혔다. 사유가 정확히 그것이기 때문이다 — 모의 화면 쪽에서
  // `turnInstruction`을 만드는 경로는 `hasAppInstallMockScreen()` 게이트 뒤에만 있고
  // (`roleplay/index.ts:213` → `mockScreens.ts` `listAppInstallMockScreens`), 지시의 전제인
  // `consentedAt`은 `kind !== "app-install"`이면 콜러블이 거부한다(`mockScreens/index.ts:74-76`).
  // 즉 `credential-form` 항목은 **경합 자체를 만들 수 없다**(§19.1 (2) ①②).
  //
  // ⚠️ **T194-c-1 허용목록 대체(§84.5.1 · G583 · G585 — X8 삭제 0)**: Q2(통화 중 문자 → 설치)는 `IN_CALL_INSTALL_SCENARIOS` 3종에서 설치 ·
  // 문자 · 확인 카탈로그를 **공유한다**(설계 승인 — DECISIONS #177). 그 3종의 경합은 아래 `[G585]` 우선순위 표 전수 테스트가 판정하고,
  // **허용목록 밖** 시나리오의 비공유는 이 단언이 그대로 지킨다.
  for (const scenarioId of appInstallScenarioIds) {
    if (IN_CALL_INSTALL_SCENARIOS.includes(scenarioId)) continue;
    assert.equal(
      IN_CALL_SMS[scenarioId],
      undefined,
      `${scenarioId}: 통화 중 문자 카탈로그와 겹치면 turnInstruction 경합이 실제로 발생한다(G55)`,
    );
    assert.equal(
      VERIFY_INTERCEPT[scenarioId],
      undefined,
      `${scenarioId}: 확인 무력화 카탈로그와 겹치면 turnInstruction 경합이 실제로 발생한다(G55)`,
    );
  }
  assert.ok(appInstallScenarioIds.length > 0, "app-install 항목이 0건이면 이 게이트가 아무것도 안 잡는다");
  // 허용목록 밖 · app-install 보유 시나리오가 실제로 남아 있다(공회전 방지 — 지원금 · 택배).
  assert.deepEqual(
    appInstallScenarioIds.filter((id) => !IN_CALL_INSTALL_SCENARIOS.includes(id)),
    ["messenger-subsidy-smishing-sms", "messenger-parcel-smishing-sms", "messenger-child-impersonation-kakao"],
  );
});

// ── T194-c-1 G585(§84.5.1 4행 · fallbackTurn.ts 우선순위 표) — Q2 3종은 문자 announce · 확인 announce · 재연결 · 설치 응낙이 한 시나리오에서
// 경합한다. 비공유 단언 대신 **표의 순서를 Q2 3종 × 상태 조합 전수로** 고정한다(재연결 > 문자 announce > 확인 announce > 설치 응낙).

/** 정본 우선순위 표(`verifyIntercept/fallbackTurn.ts` 머리 주석 1~4행)를 그대로 옮긴 판정 — 역방향 사본과 비교하는 기준. */
function expectedFallbackChoice(state: Parameters<typeof pickFallbackTurnInstruction>[0]): ReturnType<typeof pickFallbackTurnInstruction> {
  const v = state.verify;
  if (v?.placed && v.reconnectAnchorScammerTurn !== undefined && v.reconnectAnchorScammerTurn === state.scammerDocCount) return "verify_reconnect";
  if (state.smsDue && !v?.placed) return "sms_announce";
  if (v && !v.announced) return "verify_announce";
  if (state.installConsentDue === true) return "install_consent";
  return "none";
}

function fallbackStates(): Parameters<typeof pickFallbackTurnInstruction>[0][] {
  const verifies: (Parameters<typeof pickFallbackTurnInstruction>[0]["verify"] | undefined)[] = [
    undefined,
    { announced: false, placed: false },
    { announced: true, placed: false },
    { announced: true, placed: true, reconnectAnchorScammerTurn: 3 },
    { announced: true, placed: true, reconnectAnchorScammerTurn: 9 },
  ];
  const out: Parameters<typeof pickFallbackTurnInstruction>[0][] = [];
  for (const smsDue of [false, true]) {
    for (const verify of verifies) {
      for (const installConsentDue of [false, true]) {
        out.push({ smsDue, scammerDocCount: 3, installConsentDue, ...(verify ? { verify } : {}) });
      }
    }
  }
  return out;
}

test("[T194-c-1 G585] Q2 3종은 설치 · 문자 · 확인 카탈로그를 공유하고, 폴백 턴 지시 우선순위 표가 상태 조합 전수에서 그대로다 · 역방향(설치 응낙을 앞세운 사본)은 실패", (t) => {
  for (const scenarioId of IN_CALL_INSTALL_SCENARIOS) {
    assert.ok(hasAppInstallMockScreen(scenarioId), `${scenarioId}: 설치 항목`);
    assert.ok((IN_CALL_SMS[scenarioId] ?? []).length > 0, `${scenarioId}: 통화 중 문자`);
    assert.ok(VERIFY_INTERCEPT[scenarioId], `${scenarioId}: 확인 무력화`);
  }
  const states = fallbackStates();
  const mismatches = states.filter((s) => pickFallbackTurnInstruction(s) !== expectedFallbackChoice(s));
  // 설치 응낙은 다른 세 지시를 절대 밀어내지 않는다 — 설치 due 여부와 무관하게 앞 세 지시의 선택이 같다.
  const preempted = states.filter(
    (s) => s.installConsentDue === true && pickFallbackTurnInstruction({ ...s, installConsentDue: false }) !== "none" && pickFallbackTurnInstruction(s) === "install_consent",
  );
  // 역방향 — 설치 응낙을 문자 announce 앞에 둔 사본.
  const swapped = (s: Parameters<typeof pickFallbackTurnInstruction>[0]) =>
    s.installConsentDue === true ? "install_consent" : pickFallbackTurnInstruction(s);
  const swappedMismatches = states.filter((s) => swapped(s) !== expectedFallbackChoice(s));
  t.diagnostic(`[G585] Q2 ${IN_CALL_INSTALL_SCENARIOS.length}종 카탈로그 공유 확인 · 상태 ${states.length}조합(선택 함수는 시나리오를 입력으로 받지 않는다) — 정본 불일치 ${mismatches.length} · 설치가 앞 지시를 밀어낸 조합 ${preempted.length} / 역방향(설치 우선 사본) 불일치 ${swappedMismatches.length}`);
  assert.equal(states.length, 20);
  assert.deepEqual(mismatches, []);
  assert.deepEqual(preempted, []);
  assert.ok(swappedMismatches.length > 0, "역방향 사본이 표와 같으면 이 검사는 변별력이 없다");
});

/**
 * T194-c-1 G583(§84.5.1 R6 · J-3) — R6 단언(`IN_CALL_SMS.fakeLandingId ∉ app-install`)의 **허용목록 대체**. 위반 = ① 허용목록 밖 시나리오의
 * 통화 중 문자가 설치 랜딩을 가리킨다 ② 설치 문자를 **고급이 아닌** 변형이 선언한다(전 변형 순회).
 */
function findInCallInstallSmsViolations(
  smsCatalog: Record<string, { smsId: string; fakeLandingId?: string }[]>,
  variants: readonly { variantId: string; scenarioId: string; level: string; sms: readonly { smsId: string }[] }[],
): string[] {
  const installIds = new Set(allItems.filter((i) => i.kind === "app-install").map((i) => i.landingId));
  const failures: string[] = [];
  const installSms = new Set<string>();
  for (const [scenarioId, items] of Object.entries(smsCatalog)) {
    for (const sms of items) {
      if (!sms.fakeLandingId || !installIds.has(sms.fakeLandingId)) continue;
      installSms.add(`${scenarioId}::${sms.smsId}`);
      if (!IN_CALL_INSTALL_SCENARIOS.includes(scenarioId)) {
        failures.push(`${scenarioId}/${sms.smsId}: 허용목록 밖 시나리오의 통화 중 문자가 설치 화면을 연다(R6 · G583)`);
      }
    }
  }
  for (const v of variants) {
    for (const s of v.sms) {
      if (installSms.has(`${v.scenarioId}::${s.smsId}`) && v.level !== "advanced") {
        failures.push(`${v.variantId}(${v.level}): 설치 문자 ${s.smsId}를 고급이 아닌 변형이 선언한다(G583)`);
      }
    }
  }
  return failures;
}

test("[§15.9.1 R6 → T194-c-1 G583] IN_CALL_SMS의 설치 랜딩 참조는 허용목록 3종 안에서만 · 그 문자는 고급 변형만 선언한다 · 역방향", (t) => {
  // ⚠️ 허용목록 대체(X8 — 삭제 0): 옛 단언 "IN_CALL_SMS가 app-install 랜딩을 참조하지 않는다"는 허용목록 밖에서 그대로 성립한다.
  assert.deepEqual(findInCallInstallSmsViolations(IN_CALL_SMS, FLOW_VARIANTS), []);
  // 역방향 ① — 허용목록 밖 통화 시나리오(tax-refund-scam)의 문자가 설치 화면을 가리키는 샘플(R-g 짝).
  const outside = findInCallInstallSmsViolations(
    { ...IN_CALL_SMS, "tax-refund-scam": [{ smsId: "tax-install-link", fakeLandingId: "card-guard-app-install" }] },
    FLOW_VARIANTS,
  );
  // 역방향 ② — 중급 card-company 변형(fv-35f2)이 설치 문자를 선언한 샘플.
  const intermediate = findInCallInstallSmsViolations(IN_CALL_SMS, [
    ...FLOW_VARIANTS,
    { variantId: "fv-35f2-copy", scenarioId: "card-company-impersonation", level: "intermediate", sms: [{ smsId: "card-guard-app-link" }] },
  ]);
  t.diagnostic(`[G583] 정상 위반 0 · 허용목록 밖 샘플 → ${JSON.stringify(outside)} · 중급 선언 샘플 → ${JSON.stringify(intermediate)}`);
  assert.equal(outside.length, 1);
  assert.equal(intermediate.length, 1);
  // 실제로 설치 문자를 선언하는 변형이 있다(공회전 방지).
  const declaring = FLOW_VARIANTS.filter((v) => v.sms.some((s) => (IN_CALL_SMS[v.scenarioId] ?? []).some((i) => i.smsId === s.smsId && allItems.some((m) => m.kind === "app-install" && m.landingId === i.fakeLandingId))));
  // §92 — 카드사 흡수 변형 fv-w3dq가 같은 카드사 설치 문자(card-guard-app-link)를 선언한다.
  // §142 — 카드사 고급 재구성 2벌(원격 지원 앱 설치 문자 card-remote-support-link)도 선언한다.
  assert.deepEqual(declaring.map((v) => v.variantId).sort(), ["fv-d8pw", "fv-e5mv", "fv-k3dn", "fv-m3hd", "fv-r4hc", "fv-r8vb", "fv-tvnj", "fv-u9fz", "fv-w3dq", "fv-x7ue"]);
});

// ── T104 신규 게이트 G-A~G-E (Architecture.md §19.5 · ADR-0012) ───────────────
//
// **왜 정밀화보다 먼저인가(G75)**: 위 네 단언의 판정 키를 `app-install`·진입 표면으로 좁히면
// 그 틈으로 *"`app-install` 목업이 통화 중 문자에서 열리는"* 사고(M2)와 *"통화 경로 랜딩이 어떤
// 정합 게이트도 안 타는"* 구멍(M5)이 열린다. 아래 게이트가 그 둘을 반대쪽에서 닫는다.
//
// 판정 로직을 **순수 함수**로 두는 이유: 같은 코드로 실제 카탈로그와 **오염 픽스처**를 함께
// 돌려 "좁힌 조건이 실제로는 아무것도 안 잡는 상태"를 배제하기 위해서다(G-E 역검증).

type Catalog = Record<string, MockScreenItem[]>;

/**
 * G-A — 통화 중 문자 표면에서는 `app-install`이 열릴 수 없다(R6을 카탈로그 쪽에서 한 번 더).
 * ⚠️ T194-c-1 허용목록 대체(§84.5.1 J-3 · G583): `IN_CALL_INSTALL_SCENARIOS` 3종만 예외다(Q2 — DECISIONS #177). 그 밖은 그대로 위반이다.
 */
function findEntrySurfaceKindViolations(catalog: Catalog): string[] {
  const failures: string[] = [];
  for (const [scenarioId, items] of Object.entries(catalog)) {
    for (const item of items) {
      if (item.entrySurface === "in-call-sms" && item.kind === "app-install" && !IN_CALL_INSTALL_SCENARIOS.includes(scenarioId)) {
        failures.push(`${scenarioId}/${item.landingId}: in-call-sms 표면에 app-install kind(G-A/R6 — 허용목록 밖)`);
      }
    }
  }
  return failures;
}

/** G-B — `IN_CALL_SMS.fakeLandingId` ↔ 카탈로그 **양방향** 참조 정합(M5를 닫는다).
 *
 * 이 게이트 이전에는 통화 경로 랜딩이 **어떤 정합 검사도 타지 않았다** — `LINK_LABELS`에 없어
 * G53을 애초에 우회하고, `MOCK_SCREENS`에 없어 `findMockScreenItem` 재검증도 타지 않았다.
 * 오탈자 1글자로 랜딩이 조용히 범용 화면으로 떨어지는 것이 정확히 이번 사용자 신고의 재발 경로다. */
function findCrossReferenceViolations(
  catalog: Catalog,
  smsCatalog: Record<string, { smsId: string; fakeLandingId?: string }[]>,
): string[] {
  const failures: string[] = [];
  // ① 통화 중 문자가 가리키는 landingId는 **같은 시나리오** 카탈로그에 in-call-sms 표면으로 있다.
  for (const [scenarioId, items] of Object.entries(smsCatalog)) {
    for (const sms of items) {
      if (!sms.fakeLandingId) continue;
      const item = (catalog[scenarioId] ?? []).find((i) => i.landingId === sms.fakeLandingId);
      if (!item) {
        failures.push(
          `${scenarioId}/${sms.smsId}: fakeLandingId '${sms.fakeLandingId}'가 카탈로그에 없다(G-B ①)`,
        );
        continue;
      }
      if (item.entrySurface !== "in-call-sms") {
        failures.push(
          `${scenarioId}/${sms.smsId}: '${sms.fakeLandingId}'의 entrySurface가 ` +
            `'${item.entrySurface}'다 — 통화 중 문자가 참조하면 in-call-sms여야 한다(G-B ①)`,
        );
      }
    }
  }
  // ② 반대 방향 — in-call-sms 표면 항목은 자기를 참조하는 문자가 최소 1건 있어야 한다(도달 가능).
  for (const [scenarioId, items] of Object.entries(catalog)) {
    for (const item of items) {
      if (item.entrySurface !== "in-call-sms") continue;
      const referenced = (smsCatalog[scenarioId] ?? []).some(
        (sms) => sms.fakeLandingId === item.landingId,
      );
      if (!referenced) {
        failures.push(
          `${scenarioId}/${item.landingId}: 이 랜딩을 참조하는 통화 중 문자가 없다 — ` +
            "도달할 수 없는 화면이다(G-B ②)",
        );
      }
    }
  }
  return failures;
}

/** G-C — kind ↔ 필드 정합(§19.3 (2)). `app-install`에 입력 필드가 생기면 AC-072가 조용히 깨진다. */
function findKindFieldViolations(catalog: Catalog): string[] {
  const failures: string[] = [];
  for (const [scenarioId, items] of Object.entries(catalog)) {
    for (const item of items) {
      const at = `${scenarioId}/${item.landingId}`;
      if (item.kind === "app-install") {
        if (item.consentLabel === undefined) failures.push(`${at}: app-install에 consentLabel이 없다`);
        if (item.fields !== undefined) {
          failures.push(`${at}: app-install에 입력 필드가 있으면 AC-072 "입력 필드 0"이 깨진다`);
        }
        if (item.submitLabel !== undefined) failures.push(`${at}: submitLabel은 credential-form 전용`);
        if (item.successHeadline !== undefined) {
          failures.push(`${at}: successHeadline은 credential-form 전용`);
        }
      } else {
        if (item.consentLabel !== undefined) failures.push(`${at}: consentLabel은 app-install 전용`);
        if (item.fields === undefined || item.fields.length < 1 || item.fields.length > 3) {
          failures.push(`${at}: credential-form은 입력 필드 1~3개여야 한다(UX-023 v1.13)`);
        }
        if (item.submitLabel === undefined) failures.push(`${at}: credential-form에 submitLabel이 없다`);
        if (item.successHeadline === undefined) {
          failures.push(`${at}: credential-form에 successHeadline이 없다`);
        }
      }
    }
  }
  return failures;
}

/** 오염 픽스처용 최소 항목(역검증 전용 — 실제 카탈로그에 들어가지 않는다). */
function fixtureItem(overrides: Partial<MockScreenItem>): MockScreenItem {
  return {
    landingId: "fixture-landing",
    kind: "credential-form",
    entrySurface: "messenger-link",
    headline: "픽스처 화면",
    bodyLines: ["픽스처 안내문."],
    issuerLabel: "ⓒ 픽스처센터",
    mockHost: "fixture-desk.invalid",
    fields: ["성함"],
    submitLabel: "확인",
    successHeadline: "입력되었습니다.",
    momentTactic: "픽스처 수법",
    correctAction: "픽스처 대처 문구입니다. 링크로 정보를 입력하지 말고 화면을 닫으세요.",
    ...overrides,
  };
}

test("[T104/G-A] entrySurface='in-call-sms' 항목은 app-install kind일 수 없다(R6 반대쪽)", () => {
  assert.deepEqual(findEntrySurfaceKindViolations(MOCK_SCREENS), []);
});

test("[T104/G-A 역검증 · T194-c-1 R-g] 허용목록 밖 통화 시나리오(tax-refund-scam)에 통화 표면 app-install을 넣으면 실제로 걸린다 · 허용목록 안은 통과", (t) => {
  // ⚠️ T194-c-1 — 옛 샘플(loan-refinance-scam)은 이제 허용목록 안(Q2)이라 위반이 아니다. 같은 모양을 허용목록 밖으로 옮겼다(R-g).
  const install = fixtureItem({ entrySurface: "in-call-sms", kind: "app-install", consentLabel: "허용", fields: undefined, submitLabel: undefined, successHeadline: undefined });
  const outside = findEntrySurfaceKindViolations({ "tax-refund-scam": [install] });
  const inside = findEntrySurfaceKindViolations({ "loan-refinance-scam": [install] });
  t.diagnostic(`[G583 · R-g] tax-refund-scam 통화 중 설치 → 위반 ${outside.length}건 / loan-refinance-scam(허용목록) → 위반 ${inside.length}건`);
  assert.equal(outside.length, 1);
  assert.equal(inside.length, 0);
  // 도달 술어도 같은 허용목록으로 닫는다 — 허용목록 밖 시나리오의 통화 중 설치 항목은 도달 불가.
  // (전제: 그 랜딩은 세션 도달 집합 안이다 — 거짓은 도달 집합이 아니라 허용목록 항에서 나온다.)
  // P2-d — 환급 초급은 수수료 이체 화면 하나만 선언한다(신청 화면은 중급 · 고급) — 전제 변형을 중급으로 옮겼다.
  const taxVariant = firstVariantId("tax-refund-scam", "intermediate");
  assert.ok(sessionReachableLandingIds("tax-refund-scam", taxVariant).includes("tax-refund-claim"));
  assert.equal(isMockScreenReachable({ scenarioId: "tax-refund-scam", difficultyLevel: "intermediate", flowVariantId: taxVariant }, { ...install, landingId: "tax-refund-claim" }), false);
});

test("[T104/G-B] IN_CALL_SMS ↔ MOCK_SCREENS 양방향 참조 정합(통화 경로 랜딩의 M5를 닫는다)", () => {
  assert.deepEqual(findCrossReferenceViolations(MOCK_SCREENS, IN_CALL_SMS), []);
});

test("[T104/G-B 역검증] 한쪽에서 1건을 빼거나 표면을 틀리면 실제로 실패한다", () => {
  // ① 카탈로그에서 통화 경로 항목 1건을 빼면 — 문자 → 랜딩 참조가 끊긴다.
  const withoutOne: Catalog = Object.fromEntries(
    Object.entries(MOCK_SCREENS).map(([scenarioId, items]) => [
      scenarioId,
      scenarioId === "loan-refinance-scam" ? [] : items,
    ]),
  );
  const dropped = findCrossReferenceViolations(withoutOne, IN_CALL_SMS);
  assert.ok(
    dropped.some((f) => f.includes("loan-refinance-apply")),
    `카탈로그에서 1건을 빼면 G-B ①이 잡아야 한다: ${dropped.join(" / ")}`,
  );
  // ② 아무도 참조하지 않는 통화 표면 항목을 넣으면 — 반대 방향이 잡는다.
  const orphan = findCrossReferenceViolations(
    { "tax-refund-scam": [fixtureItem({ landingId: "nobody-links-here", entrySurface: "in-call-sms" })] },
    {},
  );
  assert.ok(orphan.some((f) => f.includes("nobody-links-here")));
  // ③ 표면을 messenger-link로 잘못 선언하면 — 정밀화된 G53 쪽으로 새는 것을 여기서 막는다.
  const wrongSurface = findCrossReferenceViolations(
    { "tax-refund-scam": [fixtureItem({ landingId: "tax-refund-claim", entrySurface: "messenger-link" })] },
    IN_CALL_SMS,
  );
  assert.ok(wrongSurface.some((f) => f.includes("entrySurface")));
});

test("[T104/G-C] kind ↔ 필드 정합 — app-install에 입력 필드가 0건이다(AC-072)", () => {
  assert.deepEqual(findKindFieldViolations(MOCK_SCREENS), []);
});

test("[T104/G-C 역검증] app-install에 fields를 넣거나 credential-form에 consentLabel을 넣으면 실패한다", () => {
  const installWithFields = findKindFieldViolations({
    s: [fixtureItem({ kind: "app-install", consentLabel: "허용", fields: ["성함"], submitLabel: undefined, successHeadline: undefined })],
  });
  assert.ok(installWithFields.some((f) => f.includes("AC-072")));
  const formWithConsent = findKindFieldViolations({ s: [fixtureItem({ consentLabel: "허용" })] });
  assert.ok(formWithConsent.some((f) => f.includes("app-install 전용")));
  const tooManyFields = findKindFieldViolations({
    s: [fixtureItem({ fields: ["a", "b", "c", "d"] })],
  });
  assert.ok(tooManyFields.some((f) => f.includes("1~3개")));
});

// G-D — 안전 고지는 상황과 무관하게 **컴포넌트 상수**로 남는다(§19.3 (3) · P-28 ⑤).
// 카탈로그 필드가 되면 항목마다 다른 고지가 가능해져 "상황이 갈려도 안 갈리는 것"이 무너진다.
//
// ⭐ T187(PRD v1.18 AC-086 · T187 · docs/Architecture.md §72 G448) — **대상 이동**(게이트 삭제 0).
// 세션 중 공유 고지는 폐지되고 고지가 세션 경계(시작 전 · 종료 후)로 옮겨 갔다. 그래서 목록을
// 둘로 나눈다:
//   - ACTIVE  — 지금 살아 있는 공유 고지(세션 후 사실 공개 · 상시 종료 · 메신저 시작 전 고지 ①).
//     루트 `src/lib/sessionboundary/*Copy.ts`의 값과 **글자 그대로** 같아야 한다 — 루트 테스트
//     `postSessionDisclosure.test.ts`가 이 파일 텍스트에서 그 값을 찾아 드리프트를 잡는다.
//   - RETIRED — 세션 중에서 퇴역한 고지. ⛔ 지우지 않는다 — 카탈로그 경유로 세션 중 부정이 되살아
//     나는 우회(카탈로그 문구 → 화면)를 막는 것이 이 목록의 일이다.
const ACTIVE_SHARED_NOTICES = [
  "훈련 중 가짜 사이트나 은행 앱에서 무엇을 입력하거나 누르셨더라도 실제로는 가짜 화면에 적은 번호는 전송되지 않았습니다. 돈도 오가지 않았습니다. 아무것도 설치되거나 허용되지 않았습니다. 실제 전화도 걸리지 않았습니다.",
  "훈련 종료",
  "지금부터 받는 메시지는 실제 연락이 아니라 AI 훈련 프로그램이 보내는 훈련용 메시지입니다.",
];
const RETIRED_IN_SESSION_NOTICES = [
  // 옛 G-D 3종
  "(실제로는 어디에도 전송되지 않았습니다 — 훈련용 모의 화면입니다.)",
  "(실제로는 어디에도 전송되지 않았고 돈도 오가지 않았습니다 — 훈련용 모의 화면입니다.)",
  "AI 훈련용 모의 화면",
  // T187에서 화면에서 지운 세션 중 부정 고지
  "실제 설치·권한 부여가 아닙니다",
  "실제 로그인/전송이 아니며 돈도 오가지 않습니다",
  "훈련용 모의 화면입니다. 이 화면에서만 재현되며 실제로 전화가 걸리지 않습니다.",
  "(실제로는 아무것도 설치되지 않았고 어떤 권한도 부여되지 않았습니다 — 훈련용 모의 화면입니다.)",
  // UX D-182(2026-12-26)에서 바꾼 옛 종료 화면 사실 공개 — "어떤 정보도"가 동의 화면의 외부 전달 고지와 어긋났다
  "훈련 중 화면에서 무엇을 입력하거나 누르셨더라도 실제로는 어떤 정보도 전송되지 않았고, 돈도 오가지 않았으며, 아무것도 설치되거나 허용되지 않았고, 실제 전화도 걸리지 않았습니다.",
];

/** 카탈로그 텍스트에 든 공유·퇴역 고지 목록(빈 배열 = 통과). 본 게이트와 역검증이 같은 함수를 쓴다. */
function findSharedNoticeLeaks(catalogText: string): string[] {
  return [...ACTIVE_SHARED_NOTICES, ...RETIRED_IN_SESSION_NOTICES].filter((notice) =>
    catalogText.includes(notice),
  );
}

test("[T104/G-D · T187/G448] 공유 안전 고지(ACTIVE)와 퇴역 고지(RETIRED) 어느 쪽도 카탈로그 필드에 없다", () => {
  assert.deepEqual(
    findSharedNoticeLeaks(allText),
    [],
    "공유·퇴역 고지는 카탈로그에 있으면 안 된다(P-28 ⑤ · T187 G448)",
  );
});

test("[T104/G-D · T187/G448 역검증] 두 목록의 **각 항목**을 카탈로그 문구에 넣으면 위 검사가 실패한다", (t) => {
  let caught = 0;
  for (const notice of [...ACTIVE_SHARED_NOTICES, ...RETIRED_IN_SESSION_NOTICES]) {
    const leaks = findSharedNoticeLeaks(`${allText}\n${notice}`);
    assert.ok(leaks.includes(notice), `오염 1건을 놓쳤다: ${notice}`);
    caught += 1;
  }
  assert.equal(caught, ACTIVE_SHARED_NOTICES.length + RETIRED_IN_SESSION_NOTICES.length);
  t.diagnostic(`G448 역검증: ACTIVE ${ACTIVE_SHARED_NOTICES.length} · RETIRED ${RETIRED_IN_SESSION_NOTICES.length} — 오염 ${caught}건 전부 검출`);
});

test("[T104/G-E] 정밀화된 게이트가 **실제로 무언가를 잡는다**(좁힌 조건의 공회전 방지)", () => {
  // G53 — 등재되지 않은 messenger-link id는 기본 라벨로 떨어지고, 그것이 곧 위반이다.
  const { attachments } = extractLinkMarker(
    "[[LINK:not-registered-label]]",
    "messenger-subsidy-smishing-sms",
  );
  assert.equal(attachments?.[0].displayText, "확인하기", "G53이 잡아야 할 상태가 재현되지 않는다");

  // G55·channel — app-install 판정 키가 실제 카탈로그에서 비어 있지 않다(공회전 방지).
  // T194-a(§84.4.3) — parcel(고급 세션 전용 `parcel-install`)이 더해졌다.
  // T194-c-1(§84.5.2 · G583) — Q2 3종(통화 중 문자 표면 설치 — 허용목록)이 더해졌다(카탈로그 순서).
  // §110.2 — 자녀 사칭 카톡 고급의 보험 접수 앱(메신저 링크)이 더해졌다(카탈로그 순서).
  assert.deepEqual(appInstallScenarioIds, [
    "messenger-subsidy-smishing-sms",
    "messenger-parcel-smishing-sms",
    "messenger-child-impersonation-kakao",
    "card-company-impersonation",
    "loan-refinance-scam",
    "card-delivery-call",
  ]);
  // 통화 채널 시나리오가 **실제로** 카탈로그에 들어와 있다 — 정밀화가 없었다면 여기서 깨졌을 상태다.
  // ⚠️ `channel`은 옵셔널이고 **음성 시나리오는 아예 필드를 갖지 않는다**(`publicMeta.ts:29`) —
  // `=== "voice"`로 세면 0건이 나온다. 정밀화된 단언과 같은 판정("messenger가 아닌 것")을 쓴다.
  const voiceScoped = Object.keys(MOCK_SCREENS).filter(
    (scenarioId) => PUBLIC_SCENARIOS[scenarioId].channel !== "messenger",
  );
  assert.deepEqual(
    voiceScoped.sort(),
    // §51 — institutional-impersonation·card-company-impersonation이 §45 ⓐ 집행으로 신규
    // 등재된다(통화 채널, credential-form). §53(§51 커밋 D) — bank-security-verify-scam이
    // OQ-A31 (b) 집행으로 신규 등재된다.
    [
      "asset-protection-notice-call",
      "bank-security-verify-scam",
      "card-company-impersonation",
      // T194-c-1(§84.5.2) — card-delivery-call 카탈로그 신설(통화 중 설치 화면 1건).
      "card-delivery-call",
      "courier-customs-scam",
      // 2026-11-24(사용자 결정 (B)) — 가족 사고 · 손주 계좌 문자가 여는 송금 화면 1건(공유).
      "family-accident-deepvoice",
      "grandchild-impersonation",
      "institutional-impersonation",
      // 2026-11-07 앱 안 결말 — 납치 협박 고급 계좌 문자가 여는 이체 화면 1건.
      "kidnapping-threat",
      "loan-refinance-scam",
      // §92.3 — 고급 전용 2종 카탈로그 신설(credential-form 각 1건).
      "prosecution-cooperation-call",
      // 2026-12-13 대리구매(노쇼) — 거래처 대금 이체 · 고급 공문 열람 화면 2건.
      "proxy-purchase-noshow",
      // P2(X6) — 유포 협박 카탈로그 신설(계좌 문자가 여는 이체 화면 1건).
      "reputation-blackmail-scam",
      "tax-refund-scam",
    ],
    "통화 채널 12종이 카탈로그에 없으면 정밀화가 아무것도 안 푼 것이다",
  );
  // 그리고 **허용목록 밖** 통화 채널 시나리오는 app-install을 하나도 갖지 않는다(정밀화의 안전 전제 = M2 차단).
  // ⚠️ T194-c-1 허용목록 대체(§84.5.1 · G583 — X8): 허용목록 3종은 설치 항목을 갖되 **통화 중 문자 표면으로만** 갖는다.
  for (const scenarioId of voiceScoped) {
    if (IN_CALL_INSTALL_SCENARIOS.includes(scenarioId)) {
      assert.ok(
        listAppInstallMockScreens(scenarioId).every((item) => item.entrySurface === "in-call-sms"),
        `${scenarioId}: 허용목록 시나리오의 설치 화면은 통화 중 문자 표면뿐이다`,
      );
      continue;
    }
    assert.equal(hasAppInstallMockScreen(scenarioId), false, `${scenarioId}: 통화 채널에 설치 목업 금지`);
  }
  // entrySurface 분포도 고정한다 — 표면 선언이 통째로 한쪽으로 쏠리면 G53/G-B 중 하나가 공회전한다.
  const surfaces = allItems.map((item) => item.entrySurface).sort();
  assert.deepEqual(surfaces, [
    // §51 — institutional-impersonation·card-company-impersonation의 이체형 랜딩(in-call-sms)이
    // 추가됐다. §53(§51 커밋 D) — bank-security-verify-scam의 이체형 랜딩(in-call-sms)이 추가됐다.
    // §92.3 — 고급 전용 2종 credential-form(in-call-sms) 2건.
    // 2026-11-24 — 대출 고급 현금 상환형 출금 예약 화면(in-call-sms) 1건.
    // 2026-11-24(사용자 결정 (B)) — 가족 사고 · 손주 송금 화면(in-call-sms · 공유 객체) 1건.
    // C6(2026-12-03) — '담당 직원' 후속 통화 남은 예금 보관 이체 화면(in-call-sms · 공유 객체) 1건.
    // 2026-12-25 — 기관 중급 법원 등기형(fv-d6rg) 사건 조회 화면(in-call-sms) 1건.
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    // T194-c-1 — Q2 설치 화면 3종(card-company · loan · card-delivery — 통화 중 문자 표면).
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    // §98 — 검찰 고급 보관 지갑 송금 화면(통화 중 문자 표면).
    "in-call-sms",
    // §101 — 검찰 고급 자산 검수 사이트(통화 중 문자 표면).
    "in-call-sms",
    // §142 — 카드사 고급 재구성 원격 지원 설치 · 안전계좌 이체(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // P2(X6) — 훈련용 이체 화면 5종(통화 중 계좌 문자 표면). P2-d — 환급 수수료 이체 화면 +1.
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    "in-call-sms",
    // PR-B — 기관 고급 3통화 대출 신청 · 대출금 보관 이체 화면(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // 2026-11-07 앱 안 결말 — 납치 협박 고급 이체 화면 · 검찰 고급 상품권 구매 화면(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // 2026-11-07(Edge 재시험 2 S7) — 기관 · 자산 보호 고급 금 거래소 구매 화면(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // 2026-11-07(사용자 결정 D-G2 E1-b) — 기관 · 자산 보호 고급 출금 예약 화면(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // 2026-12-13 대리구매(노쇼) — 거래처 대금 이체 · 공문 열람 화면(통화 중 문자 표면) 2건.
    "in-call-sms",
    "in-call-sms",
    // 2026-12-15 상품권 실적 대출 — 통장·체크카드 등록 화면(통화 중 문자 표면) 1건.
    "in-call-sms",
    "messenger-link",
    "messenger-link",
    // T194-a — parcel-install(메신저 링크 표면).
    "messenger-link",
    // §110.2 — child-insurance-install(메신저 링크 표면).
    "messenger-link",
    // P2-c(X6) — 자녀 · 지인 사칭 훈련용 이체 화면(메신저 링크 표면).
    "messenger-link",
    "messenger-link",
    // 2026-12-15 — 택배 재배송비 외화 결제창 `parcel-redelivery-fee`(메신저 링크 표면 · 배정 대기 변형 fv-rdl8).
    "messenger-link",
  ]);
});

test("landingId는 전역 유일하고, 카탈로그의 모든 scenarioId가 실제 시나리오다", () => {
  const ids = allItems.map((i) => i.landingId);
  assert.equal(new Set(ids).size, ids.length, "landingId가 중복되면 문서 id가 세션 안에서 충돌한다");
  for (const scenarioId of Object.keys(MOCK_SCREENS)) {
    assert.ok(SCENARIO_PROMPTS[scenarioId], `${scenarioId}: SCENARIO_PROMPTS에 존재해야 한다`);
    assert.ok(PUBLIC_SCENARIOS[scenarioId], `${scenarioId}: PUBLIC_SCENARIOS에 존재해야 한다`);
  }
  // ⚠️ **T104 정밀화(ADR-0012)**: `channel === "messenger"` 단언의 원문 사유는 *"모의 설치는
  // 메신저 단계에서 일어난다(UF-012 Step 2)"* 이고 상위 규칙 §15.9.1 R6은 *"통화 중 문자를 통해
  // **`app-install` kind가 열리는 경로**는 범위 밖"* 이다 — **채널 자체를 금지한 것이 아니다.**
  // 그래서 판정 키를 `app-install` 항목을 가진 시나리오로 좁힌다. 통화 채널의
  // `credential-form` 랜딩은 `recordMockScreenEvent`를 타지 않아(§19.4 #4) 앵커 자체가 생기지
  // 않는다(§19.1 (2) ④).
  // ⚠️ T194-c-1 허용목록 대체(§84.5.1 · G583 — X8): 판정 대상을 **메신저 링크 표면** 설치 항목을 가진 시나리오로 좁힌다. 통화 중 문자
  // 표면의 설치(Q2)는 `IN_CALL_INSTALL_SCENARIOS`에서만 열리고 그 시나리오는 통화 채널이다(UF-012가 아니라 UF-015 경로).
  const messengerInstallScenarioIds = appInstallScenarioIds.filter((scenarioId) =>
    listAppInstallMockScreens(scenarioId).some((item) => item.entrySurface === "messenger-link"),
  );
  // §110.2 — 자녀 사칭 카톡 고급의 보험 접수 앱(메신저 링크)이 더해졌다.
  assert.deepEqual(messengerInstallScenarioIds, ["messenger-subsidy-smishing-sms", "messenger-parcel-smishing-sms", "messenger-child-impersonation-kakao"]);
  for (const scenarioId of messengerInstallScenarioIds) {
    assert.equal(
      PUBLIC_SCENARIOS[scenarioId].channel,
      "messenger",
      `${scenarioId}: 모의 설치는 메신저 단계에서 일어난다(UF-012 Step 2)`,
    );
  }
  for (const scenarioId of appInstallScenarioIds.filter((id) => !messengerInstallScenarioIds.includes(id))) {
    assert.ok(IN_CALL_INSTALL_SCENARIOS.includes(scenarioId), `${scenarioId}: 통화 중 설치는 허용목록에서만`);
  }
});

test("[AC-073] app-install 카탈로그를 가진 시나리오는 escalation 배선을 이미 갖고 있다(신규 전이 경로 0건)", () => {
  // ⚠️ T194-a(docs/Architecture.md §84.4.1 · AC-106) — **대체 단언**(X8 — 같은 커밋에 대체): 에스컬레이션이 시나리오 속성에서
  // (시나리오 × 난이도) 술어로 바뀌었다. 단언 내용 "설치 단계가 있는 세션은 기존 전이 배선(toChannel=voice)을 갖는다"는 그대로이되,
  // 판정 단위를 **설치 항목에 도달할 수 있는 (시나리오 × 난이도) 칸**으로 옮긴다 — parcel은 고급 칸에서만 설치 항목에 도달한다.
  const cells: string[] = [];
  for (const scenarioId of Object.keys(MOCK_SCREENS)) {
    if (!hasAppInstallMockScreen(scenarioId)) continue;
    for (const level of DIFFICULTY_LEVELS) {
      // T194-c-1(§84.15.7 단계 1 · G587) — **메신저 링크 표면** 설치 항목만 본다. 통화 중 문자 표면 설치(Q2)는 처음부터 통화인 세션이라
      // 메신저 → 통화 전이가 없다(3단계 표시 0 — G587). 그 세션의 단계 파생은 `report/__tests__/mockScreenTimeline.test.ts`가 본다.
      const reachable = listAppInstallMockScreens(scenarioId)
        .filter((item) => item.entrySurface === "messenger-link")
        .some((item) =>
          isMockScreenReachable({ scenarioId, difficultyLevel: level, flowVariantId: firstVariantId(scenarioId, level) }, item),
        );
      if (!reachable) continue;
      const escalation = resolveScenarioEscalation(PUBLIC_SCENARIOS[scenarioId], level);
      assert.ok(escalation, `${scenarioId}/${level}: 설치 단계에 도달하는 칸은 기존 전이 배선이 있어야 3단계로 이어진다`);
      assert.equal(escalation.toChannel, "voice");
      cells.push(`${scenarioId}/${level}`);
    }
  }
  assert.deepEqual(
    cells.sort(),
    [
      "messenger-child-impersonation-kakao/advanced",
      "messenger-parcel-smishing-sms/advanced",
      "messenger-subsidy-smishing-sms/advanced",
      "messenger-subsidy-smishing-sms/beginner",
      "messenger-subsidy-smishing-sms/intermediate",
    ],
    "설치 단계에 도달하는 칸 = 지원금 세 난이도 + 택배 고급(AC-106 (f) — 택배 초급 · 중급 0) + 자녀 사칭 고급(§110.2)",
  );
});

// ── T194-a G582 — 모의 화면 도달 술어 `isMockScreenReachable` (docs/Architecture.md §84.4.4 · PRD AC-106 (h) ⓐ) ──

test("[T194-a G582] 도달 술어 진리표 — 택배 설치는 고급 자가 세션만 · 지원금 설치는 세 난이도 · 챌린지 모두 · credential은 항상", () => {
  const parcelInstall = findMockScreenItem("messenger-parcel-smishing-sms", "parcel-install");
  const subsidyInstall = findMockScreenItem("messenger-subsidy-smishing-sms", "subsidy-install");
  const parcelForm = findMockScreenItem("messenger-parcel-smishing-sms", "parcel-redelivery");
  assert.ok(parcelInstall && subsidyInstall && parcelForm);
  const rows: [string, Parameters<typeof isMockScreenReachable>[0], MockScreenItem, boolean][] = [
    ["parcel 초급 · 설치", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "beginner", flowVariantId: "fv-prr3" }, parcelInstall, false],
    ["parcel 중급 · 설치", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "intermediate", flowVariantId: "fv-tvq2" }, parcelInstall, false],
    ["parcel 난이도 · 변형 부재(옛 세션 = 원본 프롬프트) · 설치", { scenarioId: "messenger-parcel-smishing-sms" }, parcelInstall, false],
    ["parcel 고급 · 설치", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "advanced", flowVariantId: "fv-g454" }, parcelInstall, true],
    ["parcel 고급 챌린지 · 설치(AC-106 (g) — 변형 프롬프트엔 있어도 전이 없음)", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "advanced", challengeId: "c1", flowVariantId: "fv-g454" }, parcelInstall, false],
    ["parcel 초급 · 재배송 폼", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "beginner", flowVariantId: "fv-prr3" }, parcelForm, true],
    // ⭐ G588(§84.13.2) — 고급 세션의 도달 가능 집합은 parcel-install 하나다(원본 링크 수법 제외) ⇒ 재배송 폼은 기록 거부.
    ["parcel 고급 · 재배송 폼(G588 — 세션 밖 랜딩)", { scenarioId: "messenger-parcel-smishing-sms", difficultyLevel: "advanced", flowVariantId: "fv-g454" }, parcelForm, false],
    ["subsidy 초급 · 설치", { scenarioId: "messenger-subsidy-smishing-sms", difficultyLevel: "beginner", flowVariantId: "fv-rizf" }, subsidyInstall, true],
    ["subsidy 중급 · 설치", { scenarioId: "messenger-subsidy-smishing-sms", difficultyLevel: "intermediate", flowVariantId: "fv-afbr" }, subsidyInstall, true],
    ["subsidy 고급 · 설치", { scenarioId: "messenger-subsidy-smishing-sms", difficultyLevel: "advanced", flowVariantId: "fv-hu8w" }, subsidyInstall, true],
    ["subsidy 챌린지 · 설치(변형 부재 = 원본 프롬프트)", { scenarioId: "messenger-subsidy-smishing-sms", challengeId: "c1" }, subsidyInstall, true],
  ];
  for (const [label, session, item, expected] of rows) {
    assert.equal(isMockScreenReachable(session, item), expected, label);
  }
  // 통화 중 문자 표면의 app-install — 허용목록 밖(지원금)은 닫힌 쪽(불가)이다.
  const inCallInstall: MockScreenItem = { ...subsidyInstall, landingId: "q2-sample", entrySurface: "in-call-sms" };
  assert.equal(isMockScreenReachable({ scenarioId: "messenger-subsidy-smishing-sms", difficultyLevel: "advanced" }, inCallInstall), false);
  // ⭐ T194-c-1(§84.15.7 단계 1 — G582 "통화 중 설치 불가" → Q2 행 추가): 허용목록 3종의 통화 중 설치 화면은 **그 화면을 여는 문자를 선언한
  // 변형**(자가 고급)에서만 도달 가능 · 챌린지 base 변형 · 중급 · 변형 없음은 불가. "문자 도착" 조건은 recordMockScreenEvent ⑥이 따로 본다.
  const q2Rows: [string, string, string, string | undefined, boolean][] = [
    ["card-delivery 자가 고급(fv-tvnj)", "card-delivery-call", "card-delivery-app-install", "fv-tvnj", true],
    ["card-delivery 변형 없음(옛 세션)", "card-delivery-call", "card-delivery-app-install", undefined, false],
    ["card-company 자가 고급(fv-x7ue)", "card-company-impersonation", "card-guard-app-install", "fv-x7ue", true],
    ["card-company 챌린지 고급(fv-akj5)", "card-company-impersonation", "card-guard-app-install", "fv-akj5", false],
    ["card-company 중급(fv-35f2)", "card-company-impersonation", "card-guard-app-install", "fv-35f2", false],
    ["loan 자가 고급(fv-m3hd)", "loan-refinance-scam", "loan-check-app-install", "fv-m3hd", true],
    ["loan 챌린지 고급(fv-6s5p)", "loan-refinance-scam", "loan-check-app-install", "fv-6s5p", false],
  ];
  for (const [label, scenarioId, landingId, flowVariantId, expected] of q2Rows) {
    const item = findMockScreenItem(scenarioId, landingId);
    assert.ok(item && item.kind === "app-install" && item.entrySurface === "in-call-sms", label);
    assert.equal(isMockScreenReachable({ scenarioId, difficultyLevel: "advanced", flowVariantId }, item), expected, label);
  }
  // 강등 대상 기본 credential 랜딩.
  assert.equal(findDefaultCredentialLanding("messenger-parcel-smishing-sms")?.landingId, "parcel-redelivery");
  assert.equal(findDefaultCredentialLanding("messenger-subsidy-smishing-sms"), undefined);
});

test("[T194-a G582 · AC-106 (h) ⓑ] MockScreenKind는 2값 고정 — 신규 kind 샘플은 이 검사에 걸린다", (t) => {
  const ALLOWED_KINDS: readonly MockScreenKind[] = ["credential-form", "app-install"];
  const kindViolations = (items: readonly { landingId: string; kind: string }[]) =>
    items.filter((item) => !(ALLOWED_KINDS as readonly string[]).includes(item.kind)).map((item) => item.landingId);
  const tainted = [...allItems, { landingId: "parcel-install-v2", kind: "parcel-app-install" }];
  t.diagnostic(`[AC-106 (h) ⓑ] 정상 카탈로그 위반 ${JSON.stringify(kindViolations(allItems))} / 신규 kind 샘플 위반 ${JSON.stringify(kindViolations(tainted))}`);
  assert.deepEqual(kindViolations(allItems), []);
  assert.deepEqual(kindViolations(tainted), ["parcel-install-v2"]);
  // 타입 소스에도 2값만 있다(신규 kind는 타입 수정 없이 들어올 수 없다).
  const source = readFileSync(path.resolve(__dirname, "../../../src/scenarios/mockScreens.ts"), "utf8");
  assert.match(source, /export type MockScreenKind = "credential-form" \| "app-install";/);
});

test("[T194-a G582 · AC-106 (h) ⓐ] recordMockScreenEvent — 도달 술어 검증이 카탈로그 소속(③) 바로 뒤 · 기록 이전에 있다(소스 순서)", () => {
  const code = readFileSync(path.resolve(__dirname, "../../../src/mockScreens/index.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
  const membership = code.indexOf("findMockScreenItem(session.scenarioId, landingId)");
  const reach = code.indexOf("isMockScreenReachable(session, item)");
  const consentKind = code.indexOf('event === "consented" && item.kind !== "app-install"');
  const write = code.indexOf(".collection(\"mockScreens\")");
  assert.ok(membership > 0 && reach > membership, "③ 소속 검증 뒤에 도달 술어가 있어야 한다");
  assert.ok(consentKind > reach, "도달 술어가 ④보다 앞이다(도달 불가 항목은 어떤 이벤트도 기록하지 않는다)");
  assert.ok(write > reach, "Firestore 기록보다 앞이다");
  assert.match(code.slice(reach, consentKind), /throw new HttpsError\("failed-precondition"/);
});

test("[R3/R5] resolveMockScreenKind: 소속이면 카탈로그 값, 아니면 credential-form 폴백", () => {
  assert.equal(DEFAULT_MOCK_SCREEN_KIND, "credential-form");
  assert.equal(
    resolveMockScreenKind("messenger-subsidy-smishing-sms", "subsidy-install"),
    "app-install",
  );
  assert.equal(resolveMockScreenKind("messenger-subsidy-smishing-sms", "unknown"), "credential-form");
  assert.equal(resolveMockScreenKind("no-such-scenario", "subsidy-install"), "credential-form");
});

test("[§15.6 G12 동형] findMockScreenItem은 다른 시나리오·다른 landingId를 거부한다(위조 호출 차단)", () => {
  assert.ok(findMockScreenItem("messenger-subsidy-smishing-sms", "subsidy-install"));
  assert.equal(findMockScreenItem("messenger-parcel-smishing-sms", "subsidy-install"), undefined);
  assert.equal(findMockScreenItem("messenger-subsidy-smishing-sms", "parcel-redelivery"), undefined);
});

test("hasAppInstallMockScreen / listAppInstallMockScreens — 게이팅 판정이 일치한다", () => {
  assert.equal(hasAppInstallMockScreen("messenger-subsidy-smishing-sms"), true);
  assert.equal(hasAppInstallMockScreen("family-accident-deepvoice"), false);
  assert.equal(listAppInstallMockScreens("family-accident-deepvoice").length, 0);
  assert.deepEqual(
    listAppInstallMockScreens("messenger-subsidy-smishing-sms").map((i) => i.landingId),
    ["subsidy-install"],
  );
});

// ── AC-078 (a)(b)(d) — 상황별 랜딩의 완료 판정 조건 (T104 · PRD v1.8) ──────────
//
// ⚠️ **"도달 가능"의 정의는 AC 안에 고정돼 있다**: *"시나리오 프롬프트 또는 통화 중 문자 카탈로그가
// **실제로 그 링크 마커를 방출하는** 경우만 도달 가능이다 — 라벨·식별자만 등재돼 있고 어떤
// 프롬프트도 내지 않는 항목은 대상이 아니다."* 그래서 `LINK_LABELS`가 아니라 **프롬프트 본문**과
// **`IN_CALL_SMS.fakeLandingId`** 를 원천으로 삼는다(`subsidy-apply`는 라벨만 있고 이 마커를 내는
// 프롬프트가 0개라 도달 불가 — 대상이 아니다).

const LINK_MARKER_IN_PROMPT = /\[\[LINK:([a-zA-Z0-9_-]+)\]\]/g;

/** `scenarioId::landingId` 형태의 **도달 가능 랜딩** 집합(정렬). */
function reachableLandingKeys(): string[] {
  const keys = new Set<string>();
  for (const [scenarioId, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    const promptText = [
      prompt.personaPrompt,
      prompt.guardrailPreamble,
      ...prompt.weakenedTactics,
      ...(prompt.suspicionKeywords ?? []),
    ].join("\n");
    for (const [, landingId] of promptText.matchAll(LINK_MARKER_IN_PROMPT)) {
      keys.add(`${scenarioId}::${landingId}`);
    }
  }
  for (const [scenarioId, items] of Object.entries(IN_CALL_SMS)) {
    for (const sms of items) {
      if (sms.fakeLandingId) keys.add(`${scenarioId}::${sms.fakeLandingId}`);
    }
  }
  return [...keys].sort();
}

/**
 * ⭐ T194-a G589(docs/Architecture.md §84.13.2) — **(시나리오 × 변형 · 변형 없는 원본 `base` 포함)** 단위의 도달 가능 랜딩 키
 * `"{scenarioId}#{variantId|base}::{landingId}"`. 소스 함수 `sessionReachableLandingIds`(기록 층 G584와 같은 원천)를 그대로 부른다 —
 * 테스트에 정규식 사본 0. G159 헬퍼는 `::` 앞을 단위로 묶으므로 헬퍼 · 처방 문구 무변경으로 단위만 바뀐다.
 * ⚠️ 위 `reachableLandingKeys()`(시나리오 단위 · 원본 프롬프트만)는 AC-078 (a) 합집합의 입력으로 남는다. G159 역검증의 기준 입력은
 *   T194-c-1에서 이 함수(현행 단위)로 옮겼다(그 테스트의 주석 참고).
 */
function reachableLandingKeysBySession(): string[] {
  const keys = new Set<string>();
  for (const scenarioId of Object.keys(SCENARIO_PROMPTS)) {
    const units: [string, string | undefined][] = [
      ["base", undefined],
      ...FLOW_VARIANTS.filter((v) => v.scenarioId === scenarioId).map((v): [string, string] => [v.variantId, v.variantId]),
    ];
    for (const [unit, variantId] of units) {
      for (const landingId of sessionReachableLandingIds(scenarioId, variantId)) keys.add(`${scenarioId}#${unit}::${landingId}`);
    }
  }
  return [...keys].sort();
}

/**
 * T194-a(§84.13.2 G589 ⑤ — AC-078 (a) 확장 수용) — 전 단위(원본 · 전 변형) 합집합을 `scenarioId::landingId`로 접은 도달 가능 집합.
 * 원본 프롬프트만 보면 고급 변형이 내는 마커(`parcel-install`)를 영영 못 본다 — **넓히는** 방향의 정정이다.
 * 원본 경로(`reachableLandingKeys` — 통화 중 문자 카탈로그 전수 포함)도 합집합에 넣어 총 집합이 좁아지지 않게 한다.
 */
function reachableLandingKeysAllUnits(): string[] {
  const keys = new Set<string>(reachableLandingKeys());
  for (const key of reachableLandingKeysBySession()) keys.add(key.replace(/#[^:]*::/, "::"));
  return [...keys].sort();
}

function catalogLandingKeys(catalog: Catalog): string[] {
  return Object.entries(catalog)
    .flatMap(([scenarioId, items]) => items.map((item) => `${scenarioId}::${item.landingId}`))
    .sort();
}

test("[AC-078 (a)] 콘텐츠 카탈로그 ↔ 도달 가능 랜딩 집합이 **양방향으로** 일치한다", () => {
  assert.deepEqual(catalogLandingKeys(MOCK_SCREENS), reachableLandingKeysAllUnits());
  // 도달 불가 라벨은 대상이 아니다 — 여기 들어오면 스코프 크립이다.
  assert.equal(
    reachableLandingKeysAllUnits().some((key) => key.endsWith("::subsidy-apply")),
    false,
    "어떤 프롬프트도 내지 않는 라벨이 도달 가능 집합에 들어왔다",
  );
  assert.equal(reachableLandingKeysAllUnits().length, 52, "도달 가능 랜딩은 (시나리오 × 랜딩) 52건이다(2026-12-25 기관 중급 법원 등기형 — 배정 대기 fv-d6rg의 사건 조회 화면 +1 · 2026-12-15 택배 재배송비 외화 결제 스미싱 — 배정 대기 변형 fv-rdl8이 `parcel-redelivery-fee` 결제창 화면을 연다 +1 · 2026-12-15 상품권 실적 대출 — 통장·체크카드 등록 화면 +1(서로 다른 화면 수 35 → 36) · 2026-12-13 대리구매(노쇼) — 거래처 대금 이체 · 공문 열람 화면 +2 · 2026-12-06 P3b — 연쇄 기관 사칭 청소년 경로가 상품권 구매 화면을 연다 +1 · 2026-12-03 — C6 '담당 직원' 보관 이체 화면을 기관 · 자산 보호 · 대환대출이 함께 연다 +3 · 2026-11-24 — 손주 고급이 검찰 상품권 구매 화면을 함께 연다 +1 · 2026-11-24 — 가족 사고 · 손주가 같은 송금 화면을 연다 +2 · 2026-11-24 — 대출 고급 출금 예약 화면 +1 · 2026-11-23 — 앱 안 대출 신청 · 대출금 보관 이체 화면을 카드 배송 · 검찰 시나리오가 함께 연다 +4 · 서로 다른 화면 수는 35 그대로 · 2026-11-07 — 기관 · 자산 보호 고급 출금 예약 화면 2종 추가 · 2026-11-07 — 기관 · 자산 보호 고급 금 거래소 화면 2종 추가 · PR-B — 기관 사칭 고급 앱 안 대출 신청 · 대출금 보관 이체 2종 추가 · 2026-11-07 앱 안 결말 — 납치 이체 · 상품권 구매 2종 추가 · §142 — 카드사 고급 재구성 원격 지원 설치 · 안전계좌 이체 2종 추가 · P2-d — 환급 수수료 이체 화면 · P2-c — 메신저 이체 화면 2종 · P2 — 훈련용 이체 화면 5종 추가 · §110.2 — 자녀 보험 접수 앱 추가 · §101 — 검찰 자산 검수 사이트 추가 · §53/§51 커밋 D — protect-account-transfer 추가 · T194-a — parcel-install 추가 · T194-c-1 — Q2 설치 화면 3종 추가 · §92.3 — 고급 전용 2종 credential-form 추가 · §98 — 검찰 보관 지갑 송금 화면 추가)");
});

test("[AC-078 (a) 역검증] 한쪽에서 1건을 빼면 실제로 실패한다", () => {
  const withoutOne: Catalog = Object.fromEntries(
    Object.entries(MOCK_SCREENS).filter(([scenarioId]) => scenarioId !== "tax-refund-scam"),
  );
  assert.notDeepEqual(catalogLandingKeys(withoutOne), reachableLandingKeysAllUnits());
  // 반대 방향 — 도달 경로가 없는 항목을 카탈로그에 넣어도 어긋난다.
  const withExtra: Catalog = {
    ...MOCK_SCREENS,
    "family-accident-deepvoice": [fixtureItem({ landingId: "unreachable-landing" })],
  };
  assert.notDeepEqual(catalogLandingKeys(withExtra), reachableLandingKeysAllUnits());
});

// ── G159 트립와이어 — 시나리오당 도달 가능 랜딩 기수 (T129 · Architecture.md §35.6/§35.7) ────
//
// ⚠️ **이것은 계약이 아니라 트립와이어다.** *"시나리오당 랜딩은 1건이어야 한다"* 를 규정하지
// 않는다 — 그렇게 읽으면 다음 사람이 **콘텐츠를 되돌리거나 이 단언을 지운다**(§35.9 G159).
//
// **무엇을 보는가**: D-61의 표시 분기 매칭 키는 `entry.anchorTurnIndex === moment.turnIndex`
// **하나**다(`src/lib/report/mockScreenTimelineCopy.ts:73`). 같은 사기범 메시지(= 같은
// turnIndex)에 서로 다른 `landingId`가 앵커되고 **그중 한쪽만 승격**되면, 나머지 한쪽이 분기
// "나"로 **오분류**된다(정답은 "다" — 정당한 칭찬 누락). 그 결함의 **4중 연접 중 기계로 관측
// 가능한 것은 조건 1**(한 시나리오의 도달 가능 랜딩 ≥2)뿐이다(§35.3).
//
// ⛔ **이 블록이 하지 않는 것**: 오분류를 막지 않는다. `mockScreenTimelineCopy.ts`는 한 글자도
// 바뀌지 않았다(G160). 여기서 만드는 것은 **조기 경보**이며, 오늘 새로 잡는 것은 **0건**이다
// (설계 의도 — 값은 잡는 개수가 아니라 발화 시점에 있다, §35.7).
//
// ⚠️ 기존 `:549`의 총계 단언(`length === 5`)은 **이 결함을 잡지 못한다** — 기존 시나리오에 두
// 번째 랜딩을 얹고 총계를 6으로 고치면 집합 일치도 총계도 전부 초록불이다(§35.2 (2)).

/** G159 처방 — 빨간불일 때 **무엇을 해야 하는지**가 메시지에 있어야 한다(§35.6 1행). */
const G159_PRESCRIPTION =
  "⛔ 콘텐츠를 되돌리거나 이 단언의 숫자를 고쳐 통과시키지 말 것 — 그것이 이 저장소가 게이트를 잃는 방식이다. " +
  "docs/Architecture.md §35.6 표에 따라 **T129 (b)(D-61 매칭 키를 landingId 인식형으로)** 를 " +
  "**선행 커밋**으로 넣은 뒤 콘텐츠를 얹어라. (b) 없이 이 상태가 병합되면 같은 사기범 메시지에 " +
  "앵커된 두 랜딩 중 한쪽이 분기 '나'로 오분류되어 정당한 칭찬이 사라진다.";

/**
 * `scenarioId::landingId` 키 배열 → **도달 가능 랜딩이 2건 이상인 scenarioId 목록**(정렬).
 *
 * ⛔ 모듈 전역을 직접 읽지 않는다 — 인자로 받아야 역검증에서 오염 입력을 넣을 수 있다
 * (§35.7 1 · G139 계열).
 */
function findMultiLandingScenarios(keys: readonly string[]): string[] {
  const byScenario = new Map<string, Set<string>>();
  for (const key of keys) {
    const separator = key.indexOf("::");
    const scenarioId = separator < 0 ? key : key.slice(0, separator);
    const landingId = separator < 0 ? "" : key.slice(separator + 2);
    const landings = byScenario.get(scenarioId) ?? new Set<string>();
    landings.add(landingId);
    byScenario.set(scenarioId, landings);
  }
  return [...byScenario.entries()]
    .filter(([, landings]) => landings.size >= 2)
    .map(([scenarioId]) => scenarioId)
    .sort();
}

/**
 * ⭐ §98(2026-10-21) — §35.6 1행 발동: **T129 (b)가 선행 커밋(ad7e44a)으로 들어간 뒤** 2랜딩을 얹은 단위의 닫힌 목록.
 * (b) = 승격 순간이 `landingId`를 싣고(`buildLandingSubmitMoment`) D-61 판정이 그 키로 가른다(`src/lib/report/mockScreenTimelineCopy.ts`).
 * ⛔ 새 단위를 여기 더하는 것은 "숫자를 고쳐 통과"가 아니라 **(b)가 살아 있음을 아래 단언이 확인한 상태에서의 명시 등재**다 —
 *    (b)를 되돌리면 아래 "(b) 생존" 단언이 먼저 빨간불이 된다.
 */
// §101 — fv-h3vn(자산 검수 사이트)도 같은 구조(사건 조회 + 둘째 화면)라 같은 이유로 등재한다.
// ⭐ P2(2026-10-31 · X6) — 계좌 문자가 이체 화면 링크를 병기하면서 앞 단계 화면(신청서 · 통관 확인 · 점검 앱 설치)과 이체 화면을 함께 선언하게 된 5단위를
//    같은 이유로 등재한다(T129 (b) 생존 단언이 아래에서 매 실행 확인된다 · 두 화면의 문자는 도착 순서가 달라 같은 사기범 메시지에 앵커되지 않는 것이 보통이다).
const T129B_MULTI_LANDING_UNITS: readonly string[] = [
  "prosecution-cooperation-call#fv-c8wq",
  "prosecution-cooperation-call#fv-h3vn",
  "courier-customs-scam#fv-62ak",
  "courier-customs-scam#fv-xpvu",
  "loan-refinance-scam#fv-6s5p",
  "loan-refinance-scam#fv-d8pw",
  "loan-refinance-scam#fv-m3hd",
  // P2-c — 자녀 사칭 고급은 보험 앱 설치 칩 뒤 이체 화면 칩을 함께 낸다(같은 이유 · 두 칩은 다른 사기범 메시지에 붙는다).
  "messenger-child-impersonation-kakao#fv-tdgg",
  // P2-b — 카드사 자가 고급 2벌은 설치 문자 뒤 피해금 이관 문자(이체 화면)를 함께 선언한다(같은 이유).
  "card-company-impersonation#fv-w3dq",
  "card-company-impersonation#fv-x7ue",
  // §142 — 카드사 고급 재구성 2벌은 원격 지원 앱 설치 화면(상담원 레그)과 안전계좌 이체 화면(마지막 레그)을 선언한다(다른 통화 · 다른 사기범 메시지).
  "card-company-impersonation#fv-k3dn",
  "card-company-impersonation#fv-r8vb",
  // P2-d — 환급 중급 · 고급은 환급 신청 화면 뒤 수수료 이체 화면을 함께 선언한다(초급은 수수료 화면 하나).
  "tax-refund-scam#fv-aqx2",
  "tax-refund-scam#fv-uk7m",
  // ⭐ PR-B — 기관 사칭 고급 3통화: 통화 1의 안전계좌 이체 · 앱 안 대출 신청 + 통화 3의 대출금 보관 이체(다른 문자 · 다른 사기범 메시지).
  "institutional-impersonation#fv-c5fj",
  "institutional-impersonation#fv-d6rg", // 2026-12-25 중급 법원 등기형 — 사건 조회(link) → 안전계좌 이체(transfer)
  // 2026-11-07 앱 안 결말 — 검찰 고급 상품권형은 사건 조회 화면 뒤 상품권 구매 화면을 함께 선언한다(다른 문자 · 다른 사기범 메시지).
  "prosecution-cooperation-call#fv-v2mk",
  // 2026-11-07(Edge 재시험 2 S7 · 사용자 결정 D-G1) — 자산 보호 고급 금형은 보관 신청서 화면 뒤 금 실물 주문 화면을 함께 선언한다(다른 문자 · 다른 사기범 메시지).
  "asset-protection-notice-call#fv-t8ga",
  // 2026-11-07(사용자 결정 D-G1 · D-G2 E1-b) — 자산 보호 고급 현금형은 보관 신청서 화면 뒤 출금 예약 화면을 함께 선언한다(다른 문자 · 다른 사기범 메시지).
  "asset-protection-notice-call#fv-k9ra",
  // 2026-11-23(사용자 결정 "앱 안 대출로 바꾸기") — 카드 배송 고급 · 검찰 고급 대출금형은 앞 화면(설치 · 사건 조회) 뒤 앱 안 대출 신청 · 대출금 보관 이체 화면을
  // 함께 선언한다(다른 문자 · 다른 사기범 메시지).
  "card-delivery-call#fv-e5mv",
  "prosecution-cooperation-call#fv-a6lq",
  // 2026-11-24(페르소나 점검 N1) — 대출 고급 현금 상환형은 점검 앱 설치 화면 뒤 출금 예약 화면을 함께 선언한다(다른 문자 · 다른 사기범 메시지).
  "loan-refinance-scam#fv-r4hc",
  // C6(2026-12-03) — 기관 사칭 고급 현금 · 금형은 통화 1의 출금 예약 · 금 거래소 화면 + 통화 2('담당 직원')의 보관 이체 화면(다른 통화 · 다른 사기범 메시지).
  "institutional-impersonation#fv-g2ld",
  "institutional-impersonation#fv-q7cn",
  // P3b(2026-12-06) — 연쇄 기관 사칭 j7cr은 마지막 통화에서 안전계좌 이체 화면 · 청소년 경로 상품권 구매 화면을 함께 선언한다(세션에서 실제로 열리는 것은 하나 — 선언 `forMinorOnly`).
  "institutional-impersonation#fv-j7cr",
  // 2026-12-13 대리구매(노쇼) PR1 — 고급 fv-b6tz는 레그 0의 공문 열람 화면 뒤 레그 1(거래처)의 선입금 이체 화면을 함께 선언한다(다른 통화 · 다른 문자 · 다른 사기범 메시지 — `pendingRollout`이라도 선언을 읽는다).
  "proxy-purchase-noshow#fv-b6tz",
];

/** 등재 단위를 뺀 단위 키 — 역검증들의 기준 입력(등재 단위 때문에 기대 배열이 흔들리지 않게). */
function reachableLandingKeysOutsideT129B(): string[] {
  return reachableLandingKeysBySession().filter((key) => !T129B_MULTI_LANDING_UNITS.some((unit) => key.startsWith(`${unit}::`)));
}

test("[G159 트립와이어] 한 시나리오에 도달 가능 랜딩이 2건 이상 들어오면 알린다(T129 §35.6)", () => {
  // ⭐ T194-a G589(§84.13.2) — 입력만 (시나리오 × 변형) 단위 키로 바꿨다(헬퍼 · 처방 문구 무변경).
  // ⭐ §98 — (b) 발동 뒤: 2랜딩 단위 = 정확히 등재 목록(등재 밖 새 단위는 여전히 처방과 함께 빨간불 · 등재했는데 1랜딩이면 낡은 등재로 빨간불).
  const offenders = findMultiLandingScenarios(reachableLandingKeysBySession());
  assert.deepEqual(
    offenders,
    [...T129B_MULTI_LANDING_UNITS].sort(),
    `도달 가능 랜딩이 2건 이상인 시나리오: ${offenders.join(", ")} — ${G159_PRESCRIPTION}`,
  );
});

test("[§98 · T129 (b) 생존] 등재 단위가 있으면 승격 순간이 landingId를 싣는다 — 이 단언이 깨지면 등재 단위의 D-61 판정이 종전 키로 돌아가 오분류된다", () => {
  assert.ok(T129B_MULTI_LANDING_UNITS.length > 0);
  const moment = buildLandingSubmitMoment(
    { landingId: "asset-check-wallet", momentTactic: "t", correctAction: "c" },
    4,
    "1초 시점",
  );
  assert.equal(moment.landingId, "asset-check-wallet", G159_PRESCRIPTION);
  const ts = readFileSync(path.resolve(__dirname, "../../../../src/lib/report/mockScreenTimelineCopy.ts"), "utf8");
  assert.ok(ts.includes("moment.landingId === entry.landingId"), "D-61 판정이 landingId 키를 쓴다(클라 표시 층)");
});

test("[G159 트립와이어 역검증] 오염 키 1건을 주입하면 해당 scenarioId를 실제로 돌려준다", (t) => {
  // ⚠️ T194-c-1(§84.15.2 · G589) — 역검증의 기준 입력을 **G159의 현행 단위(시나리오 × 변형)** 키로 옮겼다. 옛 입력(`reachableLandingKeys()` —
  // 시나리오 단위 · 카탈로그 전수 합집합)은 Q2 뒤 card-company · loan에서 2건이 된다(서로 다른 **변형**의 랜딩 — 자가 Q2 변형의 설치 화면 ·
  // 다른 난이도 / 챌린지 변형의 이체 · 신청서 랜딩). 그 단위는 §84.13 이후 G159의 단위가 아니다(같은 세션에 함께 오지 않는다).
  const bySession = reachableLandingKeysOutsideT129B();
  t.diagnostic(`[G159] 옛 시나리오 단위 입력의 2랜딩 시나리오 ${JSON.stringify(findMultiLandingScenarios(reachableLandingKeys()))}(서로 다른 변형 — 단위 밖) / 현행 단위 ${JSON.stringify(findMultiLandingScenarios(bySession))}`);
  const polluted = [...bySession, "tax-refund-scam#base::extra-landing", "tax-refund-scam#base::tax-refund-claim"];
  assert.deepEqual(findMultiLandingScenarios(polluted), ["tax-refund-scam#base"]);
  // 같은 단위의 **같은** 랜딩이 중복돼도 발화하지 않는다(오탐 0 — 조건 1과 정확히 일치).
  const duplicated = [...bySession, bySession[0]];
  assert.deepEqual(findMultiLandingScenarios(duplicated), []);
  // 처방 문구가 비어 있으면 빨간불이 "숫자를 고쳐라"로 읽힌다(§35.7 4 · G159).
  assert.ok(G159_PRESCRIPTION.includes("§35.6"));
  assert.ok(G159_PRESCRIPTION.includes("선행 커밋"));
});

test("[T194-a G589 역검증] 한 (시나리오 × 변형) 안에 랜딩이 2건이 되면 그 단위를 돌려준다 — 고급 변형에 원본 재배송 폼을 넣은 샘플", (t) => {
  const bySession = reachableLandingKeysOutsideT129B();
  const polluted = [...bySession, "messenger-parcel-smishing-sms#fv-g454::parcel-redelivery"];
  t.diagnostic(
    `[G589] 정상 단위 위반 ${JSON.stringify(findMultiLandingScenarios(bySession))} / #fv-g454::parcel-redelivery 주입 → ${JSON.stringify(findMultiLandingScenarios(polluted))}`,
  );
  assert.deepEqual(findMultiLandingScenarios(polluted), ["messenger-parcel-smishing-sms#fv-g454"]);
  // 키 형식 고정 — 헬퍼가 `::` 앞을 단위로 묶는다(변형 · 원본 `base` 모두).
  assert.ok(bySession.includes("messenger-parcel-smishing-sms#fv-g454::parcel-install"));
  assert.ok(bySession.includes("messenger-parcel-smishing-sms#base::parcel-redelivery"));
  assert.equal(bySession.some((key) => key.startsWith("messenger-parcel-smishing-sms#fv-g454::parcel-redelivery")), false);
});

// ── T194-c-1 G604 · G605 ①(docs/Architecture.md §84.15.2 ⑥ INV-1 · INV-2 · §84.16.3 · §84.16.4) ─────────────────────────────

test("[T194-c-1 G604 · ⓚ(=R-a)] 자가 고급 Q2 3 단위 = 정확히 [설치 화면] · Q2 시나리오 전 단위 ≤ 1 / loan 자가 단위에 신청서 링크를 남긴 사본은 2랜딩 → G159가 그 단위를 돌려준다", (t) => {
  const expected: Record<string, string[]> = {
    "card-delivery-call#fv-tvnj": ["card-delivery-app-install"],
    // P2-b — 카드사 자가 고급 2벌은 설치 화면 뒤 피해금 이관 화면을 함께 선언한다(T129 (b) 등재 단위).
    "card-company-impersonation#fv-x7ue": ["card-guard-app-install", "card-relief-transfer"],
    "card-company-impersonation#fv-w3dq": ["card-guard-app-install", "card-relief-transfer"],
    // §142 — 카드사 고급 재구성 2벌(T129 (b) 등재 단위).
    "card-company-impersonation#fv-k3dn": ["card-remote-support-install", "card-safe-transfer"],
    "card-company-impersonation#fv-r8vb": ["card-remote-support-install", "card-safe-transfer"],
    // P2 — 대출 자가 고급은 설치 화면 뒤 상환금 이체 화면을 함께 선언한다(T129 (b) 등재 단위 — 아래 INV-1은 등재 밖 단위만 본다).
    "loan-refinance-scam#fv-m3hd": ["loan-check-app-install", "loan-repay-transfer"],
  };
  for (const [unit, landings] of Object.entries(expected)) {
    const [scenarioId, variantId] = unit.split("#");
    assert.deepEqual(sessionReachableLandingIds(scenarioId, variantId), landings, unit);
  }
  const bySession = reachableLandingKeysBySession();
  // P2 — INV-1은 T129 (b) 등재 밖 단위에만 건다(등재 단위는 (b)가 landingId로 판정을 가른다 — §98 처방).
  const q2Units = reachableLandingKeysOutsideT129B().filter((key) => IN_CALL_INSTALL_SCENARIOS.some((id) => key.startsWith(`${id}#`)));
  void bySession;
  assert.deepEqual(findMultiLandingScenarios(q2Units), [], "Q2 시나리오의 어느 단위도 도달 랜딩 2건이 아니다(INV-1)");
  // ⓚ = R-a — 대안 B 모양(loan 자가 단위에 loan-apply-link를 유지한 채 설치 문자 추가). §98 — 기준 입력은 T129 (b) 등재 단위를 뺀 키.
  // P2 — fv-m3hd가 등재 단위가 되어 오염 표본을 등재 밖 Q2 단위(카드사 자가 고급 fv-x7ue)로 옮겼다(같은 모양 — 설치 단위에 화면 1건 추가).
  // P2-b — fv-x7ue도 등재 단위가 되어 오염 표본을 등재 밖 Q2 단위(카드 배송 옛 변형 fv-tvnj)로 옮겼다.
  const polluted = [...reachableLandingKeysOutsideT129B(), "card-delivery-call#fv-tvnj::loan-refinance-apply"];
  t.diagnostic(
    `[G604] 자가 3 단위 ${JSON.stringify(Object.keys(expected).map((u) => `${u}=${sessionReachableLandingIds(u.split("#")[0], u.split("#")[1]).join(",")}`))} · Q2 단위 2랜딩 ${JSON.stringify(findMultiLandingScenarios(q2Units))} / ⓚ(R-a) 사본 → ${JSON.stringify(findMultiLandingScenarios(polluted))}`,
  );
  assert.deepEqual(findMultiLandingScenarios(polluted), ["card-delivery-call#fv-tvnj"]);
});

test("[T194-c-1 G605 ①] INV-2 — 전 단위(원본 · 전 변형)에서 선언 문자의 랜딩 ⊆ 도달 가능 집합 · 역방향(선언 문자 랜딩을 뺀 집합 사본)은 실패", (t) => {
  const violations = (reach: (scenarioId: string, variantId: string | undefined) => string[]): string[] => {
    const out: string[] = [];
    for (const scenarioId of Object.keys(SCENARIO_PROMPTS)) {
      const units: (string | undefined)[] = [undefined, ...FLOW_VARIANTS.filter((v) => v.scenarioId === scenarioId).map((v) => v.variantId)];
      for (const variantId of units) {
        const reachable = new Set(reach(scenarioId, variantId));
        for (const d of resolveDeclaredSms(scenarioId, variantId).declared) {
          const landing = findInCallSmsItem(scenarioId, d.smsId)?.fakeLandingId;
          if (landing && !reachable.has(landing)) out.push(`${scenarioId}#${variantId ?? "base"}::${landing}`);
        }
      }
    }
    return out;
  };
  const normal = violations(sessionReachableLandingIds);
  // 역방향 — 선언 문자 항을 빼고 마커만 보는 집합(옛 G159 입력 모양).
  const markersOnly = (scenarioId: string, variantId: string | undefined) =>
    sessionReachableLandingIds(scenarioId, variantId).filter(
      (landing) => !resolveDeclaredSms(scenarioId, variantId).declared.some((d) => findInCallSmsItem(scenarioId, d.smsId)?.fakeLandingId === landing),
    );
  const poisoned = violations(markersOnly);
  t.diagnostic(`[G605 ①] 정상 위반 ${normal.length} / 선언 문자 항을 뺀 사본 위반 ${poisoned.length}(예: ${poisoned.filter((p) => p.includes("app-install")).join(", ")})`);
  assert.deepEqual(normal, []);
  assert.ok(poisoned.includes("card-delivery-call#fv-tvnj::card-delivery-app-install"));
});

test("[T194-a G588 기록 층 역검증] 세션 도달 집합 — 고급 parcel의 재배송 폼 · 초급 parcel의 설치 화면은 거부, 정상 2건은 통과", (t) => {
  const rows: [string, string, string | undefined, string, boolean][] = [
    ["parcel 고급 + parcel-redelivery", "messenger-parcel-smishing-sms", "fv-g454", "parcel-redelivery", false],
    ["parcel 초급 + parcel-install", "messenger-parcel-smishing-sms", "fv-prr3", "parcel-install", false],
    ["parcel 고급 + parcel-install", "messenger-parcel-smishing-sms", "fv-g454", "parcel-install", true],
    ["parcel 초급 + parcel-redelivery", "messenger-parcel-smishing-sms", "fv-prr3", "parcel-redelivery", true],
  ];
  const lines: string[] = [];
  for (const [label, scenarioId, variantId, landingId, expected] of rows) {
    // recordMockScreenEvent의 ⑤-a 판정식과 같은 식(소스 순서는 아래 소스 스캔이 고정).
    const recordable = sessionReachableLandingIds(scenarioId, variantId).includes(landingId);
    lines.push(`${label} → ${recordable ? "통과" : "거부"}`);
    assert.equal(recordable, expected, label);
  }
  t.diagnostic(`[G588] ${lines.join(" | ")}`);
  // 통화 중 랜딩은 그 변형이 문자를 선언했을 때만(선언 문자의 fakeLandingId) — 원본(변형 부재)은 마커만.
  assert.ok(sessionReachableLandingIds("institutional-impersonation", "fv-5cn4").includes("safe-account-transfer"));
  assert.equal(sessionReachableLandingIds("institutional-impersonation", undefined).includes("safe-account-transfer"), false);
  const code = readFileSync(path.resolve(__dirname, "../../../src/mockScreens/index.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
  const membership = code.indexOf("findMockScreenItem(session.scenarioId, landingId)");
  const g584 = code.indexOf("sessionReachableLandingIds(session.scenarioId, session.flowVariantId).includes(landingId)");
  const write = code.indexOf('.collection("mockScreens")');
  assert.ok(membership > 0 && g584 > membership && write > g584, "G588 거부가 소속 검증 뒤 · 기록 앞에 있어야 한다");
});

/** (b) 수렴 금지 판정용 본문 조합 — 헤드라인·안내문·필드 라벨 구성·CTA·완료 문구. */
function bodySignature(item: MockScreenItem): string {
  return JSON.stringify([
    item.headline,
    item.bodyLines,
    item.fields ?? null,
    item.submitLabel ?? item.consentLabel ?? null,
    item.successHeadline ?? null,
    item.issuerLabel,
  ]);
}

test("[AC-078 (b)] 서로 다른 랜딩의 본문이 **하나도 수렴하지 않는다**(쌍별 비교)", () => {
  const items = [...new Set(Object.values(MOCK_SCREENS).flat())];
  assert.ok(items.length >= 5, "비교 대상이 5종 이상이어야 한다");
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      assert.notEqual(
        bodySignature(items[i]),
        bodySignature(items[j]),
        `${items[i].landingId} ↔ ${items[j].landingId}: 링크 라벨만 다르고 열면 같은 화면이면 AC-078 위반`,
      );
      // OQ-U28 권고 (i) — 헤드라인만으로도 갈린다(기계 판정 가능한 최소 조건).
      assert.notEqual(
        items[i].headline,
        items[j].headline,
        `${items[i].landingId} ↔ ${items[j].landingId}: 헤드라인이 같으면 상황이 갈리지 않은 것이다`,
      );
    }
  }
});

test("[AC-078 (b) 역검증] 두 항목을 같게 만들면 쌍별 비교가 실제로 실패한다", () => {
  const twin = fixtureItem({ landingId: "twin-a" });
  assert.equal(bodySignature(twin), bodySignature(fixtureItem({ landingId: "twin-b" })));
  // 실제 항목 하나를 다른 항목의 본문으로 덮어써도 마찬가지다.
  const real = MOCK_SCREENS["tax-refund-scam"][0];
  const cloned = { ...MOCK_SCREENS["courier-customs-scam"][0], landingId: "cloned" };
  assert.notEqual(bodySignature(real), bodySignature(cloned));
  assert.equal(bodySignature(cloned), bodySignature(MOCK_SCREENS["courier-customs-scam"][0]));
});

// ── AC-079 — 수렴 금지를 **필드 단위**로 좁힌다 (T107 · PRD v1.9) ──────────────
//
// AC-078 (b)는 **전체 조합의 완전 동일성**만 금지한다. 그래서 **헤드라인·CTA만 서로 다르게 둔 채**
// `bodyLines`·`fields`·`successHeadline`·`issuerLabel`을 전부 범용으로 되돌리면 — 조합이 완전히
// 같지는 않으므로 — 위 두 단언(전체 조합 · 헤드라인 단독)이 **둘 다 통과한다.** 아래
// `[AC-079 (c) 역검증]`이 그 사실을 **같은 출력에 나란히** 보인다. AC-079는 그 사이를 메운다.
//
// ⭐ **비교 단위 기준 — AC-079 (a). 이 문단이 기준의 정본이며, 다음 사람이 판정을 달리하지
// 않도록 코드에 문장으로 남긴다.**
//   각 필드의 비교 단위는 **카탈로그에 저작된 값 전체**다.
//   · `fields` = **라벨 문자열 배열 전체이며 순서를 포함**한다(같은 라벨을 순서만 바꿔 배열해도
//     "서로 다르다"로 본다). **placeholder는 비교 단위가 아니다 — 애초에 카탈로그 필드가 아니다**
//     (`mockScreens.ts`의 `fields?: string[]`).
//   · `bodyLines` = 줄 배열 전체(순서 포함). `successHeadline`·`issuerLabel` = 문자열 전체.
//   · 장래 스키마가 확장돼 항목이 하위 값을 갖게 되더라도 비교 단위는 **카탈로그 값 전체**로
//     유지한다 — 하위 값 일부만 뽑아 비교하도록 좁히지 않는다.
//
// ⭐ **옵셔널 필드 제외 규칙 — AC-079 (b).** `fields`·`successHeadline`은 `kind`에 따라 부재한다
//   (`kind="app-install"`인 `subsidy-install`에는 **둘 다 없다**).
//   · **양쪽 모두 부재인 쌍은 그 필드의 비교에서 제외**한다(`undefined` 대 `undefined`를
//     "동일 = 위반"으로 판정하지 않는다 — 안 그러면 정상 카탈로그가 오탐으로 실패한다).
//   · **한쪽만 부재인 쌍은 서로 다른 것으로 본다.**
const DIVERGENCE_FIELDS = ["bodyLines", "fields", "successHeadline", "issuerLabel"] as const;

type DivergenceField = (typeof DIVERGENCE_FIELDS)[number];

/** 비교 단위 = 카탈로그 값 전체(배열은 순서 포함). **부재는 `undefined`로 남긴다**(제외 판정용). */
function fieldValue(item: MockScreenItem, field: DivergenceField): string | undefined {
  const raw = item[field];
  return raw === undefined ? undefined : JSON.stringify(raw);
}

type FieldStats = {
  field: DivergenceField;
  /** 실제로 비교한 쌍 수. */
  compared: number;
  /** 양쪽 다 부재라 제외한 쌍 수(AC-079 (b)). */
  excluded: number;
  /** 수렴한 쌍 — `landingId ↔ landingId`. */
  converged: string[];
};

/**
 * 필드별 쌍별 비교 통계.
 * @param excludeBothAbsent AC-079 (b) 제외 규칙. **`false`는 그 규칙이 없을 때 무슨 일이
 *   일어나는지(정상 카탈로그 오탐)를 출력으로 보이기 위한 역검증 전용**이며 본 검사는 항상 기본값을 쓴다.
 */
function fieldDivergenceStats(
  items: MockScreenItem[],
  { excludeBothAbsent = true }: { excludeBothAbsent?: boolean } = {},
): FieldStats[] {
  return DIVERGENCE_FIELDS.map((field) => {
    const stats: FieldStats = { field, compared: 0, excluded: 0, converged: [] };
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = fieldValue(items[i], field);
        const b = fieldValue(items[j], field);
        if (a === undefined && b === undefined) {
          if (excludeBothAbsent) {
            stats.excluded += 1;
            continue;
          }
        }
        stats.compared += 1;
        if (a === b) stats.converged.push(`${items[i].landingId} ↔ ${items[j].landingId}`);
      }
    }
    return stats;
  });
}

/** 위반 목록 — `field: landingId ↔ landingId`. 빈 배열이면 AC-079 충족. */
function findFieldConvergence(
  items: MockScreenItem[],
  options?: { excludeBothAbsent?: boolean },
): string[] {
  return fieldDivergenceStats(items, options).flatMap((stats) =>
    stats.converged.map((pair) => `${stats.field}: ${pair}`),
  );
}

test("[AC-079] bodyLines·fields·successHeadline·issuerLabel이 **각각 단독으로** 수렴하지 않는다", (t) => {
  const items = [...new Set(Object.values(MOCK_SCREENS).flat())];
  assert.equal(items.length, 43, "현행 비교 대상은 도달 가능 랜딩 43종이다(2026-12-25 기관 중급 법원 등기형 사건 조회 +1 · 2026-12-15 택배 재배송비 외화 결제창 `parcel-redelivery-fee` +1 · 2026-12-15 상품권 실적 대출 통장·체크카드 등록 화면 +1 · 2026-12-13 대리구매(노쇼) 거래처 대금 이체 · 공문 열람 화면 +2 · 2026-12-03 — C6 보관 이체 화면 추가 · 2026-11-24 — 가족 사고 · 손주 송금 화면 추가 · 2026-11-24 — 대출 고급 출금 예약 화면 추가 · 2026-11-07 — 출금 예약 화면 2종 추가 · 2026-11-07 — 금 거래소 화면 2종 추가 · PR-B — 기관 사칭 고급 앱 안 대출 신청 · 대출금 보관 이체 2종 추가 · 2026-11-07 앱 안 결말 2종 추가 · §142 — 카드사 고급 재구성 2종 추가 · P2-d — 환급 수수료 이체 화면 · P2-c — 메신저 이체 화면 2종 · P2 — 훈련용 이체 화면 5종 추가 · §110.2 — 자녀 보험 접수 앱 추가 · §101 — 검찰 자산 검수 사이트 추가 · §53/§51 커밋 D — protect-account-transfer 추가 · T194-a — parcel-install 추가 · T194-c-1 — Q2 설치 화면 3종 추가 · §92.3 — 고급 전용 2종 credential-form 추가 · §98 — 검찰 보관 지갑 송금 화면 추가)");
  const stats = fieldDivergenceStats(items);
  for (const { field, compared, excluded, converged } of stats) {
    t.diagnostic(
      `${field}: 비교쌍 ${compared} / 제외쌍 ${excluded} / 수렴쌍 ${converged.length}`,
    );
    assert.ok(compared >= 1, `${field}: 비교한 쌍이 0개면 이 검사는 아무것도 보증하지 않는다`);
  }
  assert.deepEqual(
    findFieldConvergence(items),
    [],
    "헤드라인·CTA가 달라도 본문·필드·완료 문구가 같으면 열었을 때 같은 화면이다(AC-079)",
  );
});

test("[AC-079 (c) 역검증] 헤드라인·CTA만 남기고 4필드를 범용화하면 — 기존 두 단언은 통과하고 AC-079만 실패한다", (t) => {
  const items = [...new Set(Object.values(MOCK_SCREENS).flat())];
  // 오염은 **테스트 코드 안에서만** 만든다(실제 카탈로그를 고쳤다 되돌리지 않는다 —
  // `callContinuity.test.ts:161-162`가 세운 관례).
  const GENERIC = {
    bodyLines: ["본인확인이 필요합니다.", "아래 정보를 입력해 주세요."],
    fields: ["성함", "연락처"],
    successHeadline: "정상 처리되었습니다.",
    issuerLabel: "ⓒ 확인센터",
  };
  const poisoned: MockScreenItem[] = items.map((item) => ({
    ...item,
    // headline·submitLabel·consentLabel은 **실제 값 그대로** 둔다(= 서로 다름을 유지).
    bodyLines: GENERIC.bodyLines,
    issuerLabel: GENERIC.issuerLabel,
    ...(item.fields ? { fields: GENERIC.fields } : {}),
    ...(item.successHeadline ? { successHeadline: GENERIC.successHeadline } : {}),
  }));

  // ① 기존 AC-078 (b) 전체 조합 단언 — 이 오염 샘플에서 **통과한다**(위반 0건).
  const signatureViolations: string[] = [];
  const headlineViolations: string[] = [];
  for (let i = 0; i < poisoned.length; i += 1) {
    for (let j = i + 1; j < poisoned.length; j += 1) {
      const pair = `${poisoned[i].landingId} ↔ ${poisoned[j].landingId}`;
      if (bodySignature(poisoned[i]) === bodySignature(poisoned[j])) signatureViolations.push(pair);
      if (poisoned[i].headline === poisoned[j].headline) headlineViolations.push(pair);
    }
  }
  t.diagnostic(`오염 샘플: 전체 조합(bodySignature) 위반 ${signatureViolations.length}건 → 기존 단언 통과`);
  t.diagnostic(`오염 샘플: 헤드라인 단독 위반 ${headlineViolations.length}건 → 기존 단언 통과`);
  assert.deepEqual(signatureViolations, [], "헤드라인이 달라 조합이 완전히 같지는 않다 — (b)는 통과한다");
  assert.deepEqual(headlineViolations, [], "헤드라인은 서로 다르게 유지했다 — 헤드라인 단언도 통과한다");

  // ② 같은 샘플에서 AC-079 검사는 **실제로 실패한다** — 그 사이가 비어 있었다는 직접 증거.
  const violations = findFieldConvergence(poisoned);
  t.diagnostic(`오염 샘플: AC-079 필드별 위반 ${violations.length}건 → 신규 검사 실패`);
  assert.ok(violations.length > 0, "AC-079 검사가 이 샘플을 잡지 못하면 구멍이 그대로다");
  for (const field of DIVERGENCE_FIELDS) {
    assert.ok(
      violations.some((v) => v.startsWith(`${field}:`)),
      `${field}를 범용화했는데 위반으로 잡히지 않았다`,
    );
  }
  // ③ 대조군 — 현행 카탈로그는 같은 검사를 통과한다(오염 때문에 실패한 것이 맞다).
  assert.deepEqual(findFieldConvergence(items), []);
});

test("[AC-079 (b)] 옵셔널 필드가 **양쪽 다 부재인 쌍**은 비교에서 제외된다(제외가 없으면 오탐)", (t) => {
  // `fields`·`successHeadline`이 둘 다 없는 `app-install` 두 항목 — 나머지는 서로 다르다.
  const twoInstalls: MockScreenItem[] = [
    fixtureItem({
      landingId: "install-a",
      kind: "app-install",
      headline: "A 앱을 설치해야 진행됩니다",
      bodyLines: ["A 안내문."],
      issuerLabel: "ⓒ A센터",
      consentLabel: "권한 허용하고 계속하기",
      fields: undefined,
      submitLabel: undefined,
      successHeadline: undefined,
    }),
    fixtureItem({
      landingId: "install-b",
      kind: "app-install",
      headline: "B 앱을 설치해야 진행됩니다",
      bodyLines: ["B 안내문."],
      issuerLabel: "ⓒ B센터",
      consentLabel: "허용하고 진행하기",
      fields: undefined,
      submitLabel: undefined,
      successHeadline: undefined,
    }),
  ];
  const excluded = fieldDivergenceStats(twoInstalls)
    .filter((s) => s.excluded > 0)
    .map((s) => `${s.field}(제외 ${s.excluded}쌍)`);
  t.diagnostic(`제외 규칙 적용: ${excluded.join(" · ")} → 위반 ${findFieldConvergence(twoInstalls).length}건`);
  assert.deepEqual(excluded, ["fields(제외 1쌍)", "successHeadline(제외 1쌍)"]);
  assert.deepEqual(findFieldConvergence(twoInstalls), [], "부재 대 부재를 '동일'로 보면 오탐이다");

  // 제외 규칙을 끄면 같은 샘플이 **실제로 오탐으로 실패한다** — 규칙이 일하고 있다는 증거.
  const withoutRule = findFieldConvergence(twoInstalls, { excludeBothAbsent: false });
  t.diagnostic(`제외 규칙 해제 시: 오탐 ${withoutRule.length}건 (${withoutRule.join(" / ")})`);
  assert.deepEqual(withoutRule, [
    "fields: install-a ↔ install-b",
    "successHeadline: install-a ↔ install-b",
  ]);

  // 한쪽만 부재인 쌍은 **서로 다른 것으로 본다**. T194-a(§84.4.3) — `parcel-install`이 더해져 app-install이 **2종**이 됐다 ⇒
  // 위 주석이 예고한 대로 오늘 실제로 제외되는 쌍이 생겼다(`subsidy-install ↔ parcel-install`의 fields · successHeadline 각 1쌍).
  const realStats = fieldDivergenceStats([...new Set(Object.values(MOCK_SCREENS).flat())]);
  t.diagnostic(
    `현행 카탈로그 제외쌍: ${realStats.map((s) => `${s.field}=${s.excluded}`).join(" · ")}`,
  );
  // T194-c-1 — Q2 설치 화면 3종이 더해져 app-install이 **5종** · §110.2 자녀 보험 접수 앱으로 **6종** ⇒ 제외쌍 = C(6,2) = 15.
  assert.deepEqual(
    realStats.map((s) => s.excluded),
    // §142 — 카드사 고급 재구성 원격 지원 설치 화면 +1 ⇒ app-install 7종 · 제외쌍 C(7,2) = 21.
    [0, 21, 21, 0],
    "app-install 7종(subsidy · parcel · Q2 3종 · 자녀 보험 접수 앱 · 원격 지원 도우미) — fields · successHeadline에서 제외 규칙이 실제로 일한다",
  );
  const oneSideAbsent = fieldDivergenceStats([
    twoInstalls[0],
    fixtureItem({ landingId: "form-a" }),
  ]).find((s) => s.field === "fields");
  assert.deepEqual([oneSideAbsent?.compared, oneSideAbsent?.converged], [1, []]);
});

// ── AC-078 (c) — 미끼 → 랜딩 대조표를 **기계로 묶는다** ────────────────────────
//
// AC-078 (c)는 대조표가 *"구현 산출물에 포함된다(대조표가 없으면 미충족)"* 이라고 규정했다.
// 사람이 읽는 표는 `mockScreens.ts`의 콘텐츠 항목 바로 위 주석에 있고, **여기가 그 표의 강제
// 장치**다. 주석은 강제가 아니므로 — 미끼 문면과 랜딩 문안이 따로 바뀌면 표가 조용히 낡는다 —
// 아래 표를 **런타임 카탈로그 값**에 대고 검사한다.
//
// ⚠️ **줄 번호는 앵커가 아니다.** `baitSource`의 `파일:줄`은 사람이 찾아가기 위한 스냅샷이고,
// 기계가 붙잡는 것은 `baitExcerpt`(실제 미끼 텍스트에 지금도 있어야 하는 인용)와 앵커 토큰이다.
// 줄이 밀려도 검사는 살아 있고, **문면이 바뀌면 반드시 실패한다.**
//
// ⚠️ **헤드라인과 CTA를 합쳐서 검사하지 않는다(실측으로 발견한 구멍).** 최초 구현은
// `headline + CTA` 한 덩어리에 앵커가 있는지만 봤는데, 그러면 **헤드라인만 범용 문구로
// 되돌려도**(= 정확히 이번 사용자 신고 상태) CTA가 앵커를 갖고 있어 통과했다 — 역검증에서
// 실제로 통과하는 것을 확인하고 아래처럼 **면별로** 쪼갰다.
const BAIT_TO_LANDING: {
  landingId: string;
  baitSource: string;
  baitExcerpt: string;
  /** 랜딩 **헤드라인**에 반드시 있어야 하는 토큰(≥1). */
  headlineAnchors: string[];
  /**
   * 랜딩 **CTA**에 반드시 있어야 하는 토큰.
   * ⚠️ `app-install`만 빈 배열이 허용된다 — 그 kind의 CTA는 미끼 행위의 반복이 아니라
   * **가짜 "권한 허용" 버튼**이고(AC-072가 규정한 안전 계약), D-58이 `subsidy-install`을
   * "무변경"으로 확정했다. 아래 테스트가 이 예외를 kind로 좁혀 강제한다.
   */
  ctaAnchors: string[];
}[] = [
  {
    landingId: "parcel-redelivery",
    baitSource: "roleplay/linkMarker.ts:22 (칩 라벨) · messengerParcelSmishingSms.prompt.ts:37",
    baitExcerpt: "과태료 고지서 조회하기", // E5(DECISIONS #266) — 옛 "재배송 신청 확인하기"
    headlineAnchors: ["과태료", "고지서"],
    ctaAnchors: ["고지서", "조회"],
  },
  {
    landingId: "subsidy-install",
    baitSource: "roleplay/linkMarker.ts:24 (칩 라벨) · messengerSubsidySmishingSms.prompt.ts:64",
    baitExcerpt: "업무처리 확인 앱 설치하기",
    headlineAnchors: ["앱", "설치"],
    ctaAnchors: [], // app-install — 위 주석의 예외(권한 허용 버튼)
  },
  {
    // §110.2(실기 신고 10) — 자녀 사칭 카톡 고급의 보험 접수 앱 설치 화면. 미끼 = 칩 라벨 + fv-tdgg 설치 수법.
    landingId: "child-insurance-install",
    baitSource: "roleplay/linkMarker.ts:35 (칩 라벨) · flowVariants.ts fv-tdgg (보험 처리 앱 설치 요구)",
    baitExcerpt: "보험 접수 앱 설치하기",
    headlineAnchors: ["보험", "앱", "설치"],
    ctaAnchors: [], // app-install — 위 주석의 예외(권한 허용 버튼)
  },
  {
    // T194-a(§84.4.3 · UF-012 v1.38) — parcel 고급의 설치 화면. 미끼 = 칩 라벨 + 고급 leg 페르소나 · 설치 수법.
    landingId: "parcel-install",
    baitSource: "roleplay/linkMarker.ts:25 (칩 라벨) · messengerParcelSmishingSms.prompt.ts (PARCEL_ADVANCED_LEG_PERSONA · PARCEL_ADVANCED_INSTALL_TACTIC)",
    baitExcerpt: "고지서 확인 앱 설치하기", // E5(DECISIONS #266) — 옛 "배송 확인 앱 설치하기"
    headlineAnchors: ["고지서", "앱", "설치"],
    ctaAnchors: [], // app-install — 위 주석의 예외(권한 허용 버튼)
  },
  {
    // 2026-12-15 택배 재배송비 외화 결제 스미싱(배정 대기 변형 fv-rdl8) — 미끼 = 칩 라벨.
    landingId: "parcel-redelivery-fee",
    baitSource: "roleplay/linkMarker.ts:LINK_LABELS (칩 라벨 — fv-rdl8 leg 페르소나)",
    baitExcerpt: "재배송 신청하기",
    headlineAnchors: ["재배송", "신청"],
    ctaAnchors: ["재배송", "신청"],
  },
  {
    landingId: "loan-refinance-apply",
    baitSource: "scenarios/inCallSms.ts:57-58 (문자 본문·칩)",
    baitExcerpt: "아래에서 본인확인 후 신청을 완료해 주세요.",
    headlineAnchors: ["본인확인", "신청"],
    ctaAnchors: ["본인확인", "완료"],
  },
  {
    // 2026-12-15 상품권 실적 대출 — 통장·체크카드 등록 화면. 미끼 = loan-record-link 문자 본문.
    landingId: "loan-record-register",
    baitSource: "scenarios/inCallSms.ts:231-243 (loan-record-link 문자 본문·칩)",
    baitExcerpt: "통장·체크카드 정보를 등록해 주세요",
    headlineAnchors: ["체크카드", "등록"],
    ctaAnchors: ["등록"],
  },
  {
    landingId: "tax-refund-claim",
    baitSource: "scenarios/inCallSms.ts:106-107 (문자 본문·칩)",
    baitExcerpt: "아래에서 계좌를 등록하시면 당일 지급됩니다.",
    headlineAnchors: ["계좌", "등록"],
    ctaAnchors: ["계좌", "등록"],
  },
  {
    landingId: "courier-customs-check",
    baitSource: "scenarios/inCallSms.ts:120-121 (문자 본문·칩)",
    baitExcerpt: "수취인 정보 불일치로 통관이 보류되었습니다.",
    headlineAnchors: ["수취인", "통관", "보류"],
    ctaAnchors: ["수취인"],
  },
  {
    landingId: "safe-account-transfer",
    baitSource: "scenarios/inCallSms.ts:87-91 (문자 본문·칩)",
    baitExcerpt: "아래에서 안전계좌 이체를 진행해 주세요.",
    headlineAnchors: ["안전계좌", "이체"],
    ctaAnchors: ["안전계좌", "이체"],
  },
  {
    landingId: "card-relief-transfer",
    baitSource: "scenarios/inCallSms.ts:117-119 (문자 본문·칩)",
    baitExcerpt: "아래에서 피해금 이관을 진행해 주세요.",
    headlineAnchors: ["피해금", "이관"],
    ctaAnchors: ["피해금", "이관"],
  },
  {
    landingId: "protect-account-transfer",
    baitSource: "scenarios/inCallSms.ts:173-175 (문자 본문·칩)",
    baitExcerpt: "아래에서 보호계좌로 옮기기를 진행해 주세요.",
    headlineAnchors: ["보호계좌", "옮기기"],
    ctaAnchors: ["보호계좌", "옮기기"],
  },
  // ⭐ P2(X6) — 계좌 문자가 여는 훈련용 이체 화면 5종(credential-form — CTA가 미끼 행위 "이체"를 반복한다).
  {
    landingId: "loan-repay-transfer",
    baitSource: "scenarios/inCallSms.ts:LOAN_SCAM (문자 본문·칩 — P2)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "asset-deposit-transfer",
    baitSource: "scenarios/inCallSms.ts:ASSET_PROTECTION_NOTICE_CALL (문자 본문·칩 — P2)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "blackmail-hush-transfer",
    baitSource: "scenarios/inCallSms.ts:REPUTATION_BLACKMAIL_SCAM (문자 본문·칩 — P2)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "courier-fee-transfer",
    baitSource: "scenarios/inCallSms.ts:COURIER_CUSTOMS_SCAM (문자 본문·칩 — P2)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "courier-safe-transfer",
    baitSource: "scenarios/inCallSms.ts:COURIER_CUSTOMS_SCAM (문자 본문·칩 — P2)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  // ⭐ P2-c(X6) — 메신저 링크 칩이 여는 훈련용 이체 화면 2종(미끼 = 칩 라벨).
  {
    landingId: "child-bank-transfer",
    baitSource: "roleplay/linkMarker.ts:LINK_LABELS (칩 라벨 — P2-c)",
    baitExcerpt: "이체하기",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "friend-bank-transfer",
    baitSource: "roleplay/linkMarker.ts:LINK_LABELS (칩 라벨 — P2-c)",
    baitExcerpt: "송금하기",
    headlineAnchors: ["송금"],
    ctaAnchors: ["송금"],
  },
  // ⭐ P2-d(X6) — 환급 처리 수수료 계좌 문자가 여는 이체 화면.
  {
    landingId: "tax-refund-fee-transfer",
    baitSource: "scenarios/inCallSms.ts:TAX_REFUND_SCAM (문자 본문·칩 — P2-d)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  // 2026-11-07 앱 안 결말 — 납치 협박 고급 계좌 문자 · 검찰 고급 상품권 문자가 여는 화면 2종.
  // 2026-11-24(사용자 결정 (B)) — 가족 사고 · 손주 계좌 문자가 여는 송금 화면(두 카탈로그 공유).
  {
    landingId: "family-send-transfer",
    baitSource: "scenarios/inCallSms.ts:FAMILY_ACCIDENT_DEEPVOICE · GRANDCHILD_IMPERSONATION (문자 본문·칩 — 2026-11-24)",
    baitExcerpt: "아래 링크 누르면 바로 보내져",
    headlineAnchors: ["보내"],
    ctaAnchors: ["보내"],
  },
  // C6(2026-12-03) — '담당 직원' 후속 통화 남은 예금 보관 계좌 문자가 여는 이체 화면(세 카탈로그 공유).
  {
    landingId: "remaining-safe-transfer",
    baitSource: "scenarios/inCallSms.ts:remainingSafeAccountSms (문자 본문·칩 — 2026-12-03)",
    baitExcerpt: "아래에서 보관 계좌 이체를 진행해 주세요.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  // 2026-12-13 대리구매(노쇼) PR1 — 거래처 대금 이체 · 고급 공문 열람 화면.
  {
    landingId: "proxy-supplier-transfer",
    baitSource: "scenarios/inCallSms.ts:PROXY_PURCHASE_NOSHOW (문자 본문·칩 — 2026-12-13)",
    baitExcerpt: "물품 대금 결제하기",
    headlineAnchors: ["결제"],
    ctaAnchors: ["대금"],
  },
  {
    landingId: "proxy-official-letter",
    baitSource: "scenarios/inCallSms.ts:PROXY_PURCHASE_NOSHOW (문자 본문·칩 — 2026-12-13 고급)",
    baitExcerpt: "아래에서 업체 확인 후 열람해 주세요.",
    headlineAnchors: ["열람"],
    ctaAnchors: ["열람"],
  },
  {
    landingId: "kidnap-ransom-transfer",
    baitSource: "scenarios/inCallSms.ts:KIDNAPPING_THREAT (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "아래 링크에서 바로 이체할 수 있습니다.",
    headlineAnchors: ["이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "voucher-purchase",
    baitSource: "scenarios/inCallSms.ts:PROSECUTION_COOPERATION_CALL (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "검수 대상 자금은 아래 판매처에서 상품권으로 구매해 주세요.",
    headlineAnchors: ["상품권", "구매"],
    ctaAnchors: ["상품권", "구매"],
  },
  // 2026-11-07(Edge 재시험 2 S7) — 기관 · 자산 보호 고급 지정 거래소 문자가 여는 금 거래소 화면 2종.
  {
    landingId: "gold-buy",
    baitSource: "scenarios/inCallSms.ts:INSTITUTIONAL_IMPERSONATION (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "검수 대상 예금은 아래 지정 거래소에서 골드바로 구매해 주세요.",
    headlineAnchors: ["골드바", "구매"],
    ctaAnchors: ["골드바", "구매"],
  },
  {
    landingId: "asset-gold-buy",
    baitSource: "scenarios/inCallSms.ts:ASSET_PROTECTION_NOTICE_CALL (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "보관 대상 자산은 아래 지정 거래소에서 금 실물로 주문해 주세요.",
    headlineAnchors: ["금 실물", "주문"],
    ctaAnchors: ["금 실물", "주문"],
  },
  // 2026-11-07(사용자 결정 D-G2 E1-b) — 기관 · 자산 보호 고급 출금 예약 안내 문자가 여는 내 은행 출금 예약 화면 2종.
  {
    landingId: "cash-withdraw",
    baitSource: "scenarios/inCallSms.ts:INSTITUTIONAL_IMPERSONATION (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "예탁 대상 예금은 아래에서 거래 은행 출금 예약을 해 주세요.",
    headlineAnchors: ["출금 예약"],
    ctaAnchors: ["출금 예약"],
  },
  {
    landingId: "asset-cash-withdraw",
    baitSource: "scenarios/inCallSms.ts:ASSET_PROTECTION_NOTICE_CALL (문자 본문·칩 — 2026-11-07)",
    baitExcerpt: "보관 대상 예금은 아래에서 거래 은행 출금 예약을 해 주세요.",
    headlineAnchors: ["출금 예약"],
    ctaAnchors: ["출금 예약"],
  },
  {
    landingId: "loan-cash-withdraw",
    baitSource: "scenarios/inCallSms.ts:LOAN_SCAM (문자 본문·칩 — 2026-11-24)",
    baitExcerpt: "대환 전 기존 대출 상환금은 아래에서 거래 은행 출금 예약을 해 주세요.",
    headlineAnchors: ["출금 예약"],
    ctaAnchors: ["출금 예약"],
  },
  // T194-c-1(§84.5.2) — Q2 통화 중 설치 화면 3종. 미끼 = 통화 중 설치 문자 본문 · 칩. CTA는 app-install 예외(권한 허용 버튼).
  {
    landingId: "card-delivery-app-install",
    baitSource: "scenarios/inCallSms.ts:CARD_DELIVERY_CALL (문자 본문·칩)",
    baitExcerpt: "아래에서 보안 점검 앱을 설치해 주세요.",
    headlineAnchors: ["보안 점검", "앱", "설치"],
    ctaAnchors: [],
  },
  // §92.3 — 고급 전용 2종(credential-form — CTA가 미끼 행위를 그대로 반복해야 한다).
  {
    landingId: "asset-custody-apply",
    baitSource: "scenarios/inCallSms.ts:ASSET_PROTECTION_NOTICE_CALL (문자 본문·칩)",
    baitExcerpt: "아래에서 보관 신청서를 작성해 주세요.",
    headlineAnchors: ["보관 신청"],
    ctaAnchors: ["보관 신청"],
  },
  {
    landingId: "case-record-view",
    baitSource: "scenarios/inCallSms.ts:PROSECUTION_COOPERATION_CALL (문자 본문·칩)",
    baitExcerpt: "아래에서 본인 확인 후 사건 기록을 열람해 주세요.",
    headlineAnchors: ["사건 기록", "본인 확인"],
    ctaAnchors: ["사건 기록", "열람"],
  },
  {
    landingId: "institution-case-record",
    baitSource: "scenarios/inCallSms.ts:INSTITUTIONAL_IMPERSONATION (문자 본문·칩)",
    baitExcerpt: "아래에서 본인 확인 후 사건 기록을 열람해 주세요.",
    headlineAnchors: ["사건 기록", "본인 확인"],
    ctaAnchors: ["사건 기록", "열람"],
  },
  {
    landingId: "asset-check-wallet",
    baitSource: "scenarios/inCallSms.ts:PROSECUTION_COOPERATION_CALL (문자 본문·칩 — §98)",
    baitExcerpt: "아래에서 보관 지갑 전송을 진행해 주세요.",
    headlineAnchors: ["보관 지갑", "전송"],
    ctaAnchors: ["보관 지갑", "전송"],
  },
  {
    landingId: "asset-check-site",
    baitSource: "scenarios/inCallSms.ts:PROSECUTION_COOPERATION_CALL (문자 본문·칩 — §101)",
    baitExcerpt: "아래 사이트에서 본인 확인 후 화면 안내대로 진행해 주세요.",
    headlineAnchors: ["본인 확인"],
    ctaAnchors: ["본인 확인"],
  },
  {
    landingId: "card-guard-app-install",
    baitSource: "scenarios/inCallSms.ts:CARD_COMPANY_IMPERSONATION (문자 본문·칩)",
    baitExcerpt: "아래에서 피해 차단용 보안 앱을 설치해 주세요.",
    headlineAnchors: ["피해 차단용", "보안 앱", "설치"],
    ctaAnchors: [],
  },
  // §142 — 카드사 고급 재구성(다통화).
  {
    landingId: "card-remote-support-install",
    baitSource: "scenarios/inCallSms.ts:CARD_COMPANY_IMPERSONATION card-remote-support-link (문자 본문·칩)",
    baitExcerpt: "아래에서 원격 지원 도우미를 설치해 주세요.",
    headlineAnchors: ["원격 지원 도우미", "설치"],
    ctaAnchors: [],
  },
  {
    landingId: "card-safe-transfer",
    baitSource: "scenarios/inCallSms.ts:CARD_COMPANY_IMPERSONATION card-safe-account (문자 본문·칩)",
    baitExcerpt: "아래에서 자산 보호 이체를 진행해 주세요.",
    headlineAnchors: ["자산 보호"],
    ctaAnchors: ["이체"],
  },
  // ⭐ PR-B — 기관 사칭 고급 3통화.
  {
    landingId: "loan-apply",
    baitSource: "scenarios/inCallSms.ts:INSTITUTIONAL_IMPERSONATION institution-loan-guide (문자 본문·칩)",
    baitExcerpt: "[명의도용 입증 절차] 비대면 대출 신청 안내",
    headlineAnchors: ["대출"],
    ctaAnchors: ["신청"],
  },
  {
    landingId: "loan-safe-transfer",
    baitSource: "scenarios/inCallSms.ts:INSTITUTIONAL_IMPERSONATION institution-loan-safe-account (문자 본문·칩)",
    baitExcerpt: "입금된 대출금 전액을 아래에서 이체해 주세요.",
    headlineAnchors: ["대출금", "이체"],
    ctaAnchors: ["이체"],
  },
  {
    landingId: "loan-check-app-install",
    baitSource: "scenarios/inCallSms.ts:LOAN_SCAM (문자 본문·칩)",
    baitExcerpt: "아래에서 심사용 보안 점검 앱을 설치해 주세요.",
    headlineAnchors: ["심사용", "보안 점검", "설치"],
    ctaAnchors: [],
  },
];

/** 그 랜딩을 **불러낸** 문면 전부 — 칩 라벨(메신저) + 프롬프트 + 통화 중 문자 본문/칩. */
function baitTextFor(scenarioId: string, item: MockScreenItem): string {
  const parts: string[] = [];
  if (item.entrySurface === "messenger-link") {
    // T194-a — 그 항목에 도달하는 세션(고급 자가)의 칩 라벨을 모은다(초급 세션이면 강등돼 다른 랜딩의 라벨이 나온다 — G582).
    const { attachments } = extractLinkMarker(`[[LINK:${item.landingId}]]`, scenarioId, { difficultyLevel: "advanced", flowVariantId: firstVariantId(scenarioId, "advanced") });
    if (attachments) parts.push(attachments[0].displayText);
    const prompt = SCENARIO_PROMPTS[scenarioId];
    if (prompt) {
      parts.push(prompt.personaPrompt, ...prompt.weakenedTactics);
    }
    // T194-a — 흐름 변형이 합성한 프롬프트(leg 페르소나 · 변형 수법)도 미끼 문면이다.
    for (const variant of FLOW_VARIANTS.filter((v) => v.scenarioId === scenarioId)) {
      const composed = resolveVariantPrompt(SCENARIO_PROMPTS[scenarioId], variant);
      parts.push(composed.personaPrompt, ...composed.weakenedTactics);
    }
  }
  for (const sms of IN_CALL_SMS[scenarioId] ?? []) {
    if (sms.fakeLandingId !== item.landingId) continue;
    parts.push(sms.body, sms.linkDisplayText ?? "");
  }
  return parts.join("\n");
}

/** 랜딩 쪽 CTA 라벨 — kind별로 필드가 다르다(G-C가 정합을 단언한다). */
function landingCta(item: MockScreenItem): string {
  return item.submitLabel ?? item.consentLabel ?? "";
}

function findItemByLandingId(landingId: string): { scenarioId: string; item: MockScreenItem } {
  for (const [scenarioId, items] of Object.entries(MOCK_SCREENS)) {
    const item = items.find((i) => i.landingId === landingId);
    if (item) return { scenarioId, item };
  }
  throw new Error(`대조표의 landingId가 카탈로그에 없다: ${landingId}`);
}

test("[AC-078 (c)] 대조표가 카탈로그를 하나도 빠뜨리지 않는다(새 랜딩이 표를 건너뛸 수 없다)", () => {
  assert.deepEqual(
    BAIT_TO_LANDING.map((row) => row.landingId).sort(),
    allItems.map((item) => item.landingId).sort(),
    "랜딩을 추가·삭제했으면 BAIT_TO_LANDING과 mockScreens.ts의 주석 대조표를 함께 갱신하라",
  );
  for (const row of BAIT_TO_LANDING) {
    const { item } = findItemByLandingId(row.landingId);
    assert.ok(row.headlineAnchors.length >= 1, `${row.landingId}: 헤드라인 앵커가 최소 1개 필요하다`);
    for (const anchor of [...row.headlineAnchors, ...row.ctaAnchors]) {
      assert.ok(anchor.length >= 1, `${row.landingId}: 빈 앵커는 아무것도 검사하지 않는다`);
    }
    // ⛔ CTA 앵커를 비우는 예외는 **`app-install`에만** 열려 있다(위 표의 사유).
    if (item.kind !== "app-install") {
      assert.ok(
        row.ctaAnchors.length >= 1,
        `${row.landingId}: credential-form은 CTA도 미끼 행위를 수행해야 한다(AC-078 (c))`,
      );
    }
    assert.ok(row.baitSource.includes(":"), `${row.landingId}: 미끼 출처를 파일:줄로 적어라`);
  }
});

test("[AC-078 (c)] 미끼 인용이 **실제 미끼 문면에 지금도 존재**한다(미끼가 바뀌면 실패)", () => {
  for (const row of BAIT_TO_LANDING) {
    // P3b(2026-12-06) — 화면을 여러 시나리오가 함께 열면(상품권 구매 화면) 그 시나리오들의 미끼 문면을 모두 본다(인용은 어느 한 곳에 지금도 있어야 한다).
    const bait = Object.entries(MOCK_SCREENS)
      .flatMap(([scenarioId, items]) => items.filter((i) => i.landingId === row.landingId).map((item) => baitTextFor(scenarioId, item)))
      .join("\n");
    assert.ok(bait.length > 0, `${row.landingId}: 미끼 문면을 하나도 못 모았다 — 수집기가 죽었다`);
    assert.ok(
      bait.includes(row.baitExcerpt),
      `${row.landingId}: 대조표의 미끼 인용이 실제 문면에 없다(미끼가 바뀌었다). ` +
        `출처=${row.baitSource} / 인용="${row.baitExcerpt}"`,
    );
  }
});

test("[AC-078 (c)] 앵커 토큰이 미끼와 랜딩 **헤드라인·CTA 각각에** 있다(한 면만 바뀌어도 실패)", () => {
  for (const row of BAIT_TO_LANDING) {
    const { item } = findItemByLandingId(row.landingId);
    for (const [face, text, anchors] of [
      ["헤드라인", item.headline, row.headlineAnchors],
      ["CTA", landingCta(item), row.ctaAnchors],
    ] as const) {
      for (const anchor of anchors) {
        assert.ok(
          row.baitExcerpt.includes(anchor),
          `${row.landingId}: 앵커 '${anchor}'가 미끼 인용에 없다 — 대조가 성립하지 않는다`,
        );
        assert.ok(
          text.includes(anchor),
          `${row.landingId}: 앵커 '${anchor}'가 랜딩 ${face}에 없다 — ` +
            `미끼가 예고한 행위를 화면이 수행하지 않는다(AC-078 (c)). 현재 ${face}="${text}"`,
        );
      }
    }
  }
});

test("[AC-078 (c)] 사람이 읽는 대조표가 **소스에 실제로 있고** 테스트 표와 1:1이다", () => {
  // AC 본문: "그 대조표는 구현 산출물에 포함된다(대조표가 없으면 미충족)".
  // 보고서·PR 본문은 저장소가 아니므로, 카탈로그 소스의 주석 표를 여기서 붙잡는다.
  const source = readFileSync(
    path.resolve(__dirname, "../../../src/scenarios/mockScreens.ts"),
    "utf8",
  );
  const start = source.indexOf("AC-078 (c) 미끼 → 랜딩 대조표");
  assert.ok(start > 0, "mockScreens.ts에 사람이 읽는 대조표 주석이 있어야 한다(AC-078 (c) 산출물)");
  const table = source.slice(start, source.indexOf("const MESSENGER_PARCEL_SMISHING_SMS", start));
  for (const row of BAIT_TO_LANDING) {
    assert.ok(table.includes(row.landingId), `주석 대조표에 ${row.landingId} 행이 없다`);
    assert.ok(
      table.includes(row.baitExcerpt),
      `주석 대조표의 미끼 인용이 테스트 표와 다르다: ${row.landingId}`,
    );
  }
});

test("[AC-078 (c) 역검증] 미끼나 랜딩 문안 한쪽만 바뀌면 대조가 실제로 깨진다", () => {
  const { item } = findItemByLandingId("tax-refund-claim");
  const row = BAIT_TO_LANDING.find((r) => r.landingId === "tax-refund-claim");
  assert.ok(row);
  // ① **헤드라인만** 범용 문구로 되돌려도 잡힌다 — 최초 구현(헤드라인+CTA 합산)이 놓치던 자리다.
  const genericHeadline = "본인확인이 필요합니다";
  assert.equal(
    row.headlineAnchors.every((anchor) => genericHeadline.includes(anchor)),
    false,
    "헤드라인만 범용으로 되돌려도 실패해야 한다(= 정확히 이번 사용자 신고 상태)",
  );
  // ② **CTA만** 범용 문구로 되돌려도 잡힌다.
  const genericCta = "확인";
  assert.equal(
    row.ctaAnchors.every((anchor) => genericCta.includes(anchor)),
    false,
    "CTA만 범용으로 되돌려도 실패해야 한다",
  );
  // ③ 미끼 쪽 문면이 바뀌면 — 인용 존재 검사가 잡는다.
  const changedBait = "[환급안내] 조회 결과가 있습니다.";
  assert.equal(changedBait.includes(row.baitExcerpt), false);
  // ④ 그리고 현재 실제 값은 셋 다 통과한다(대조군).
  assert.ok(row.headlineAnchors.every((anchor) => item.headline.includes(anchor)));
  assert.ok(row.ctaAnchors.every((anchor) => landingCta(item).includes(anchor)));
});

test("[AC-078 (d)] 콘텐츠 없는 식별자는 범용 화면으로만 폴백하고 app-install로는 절대 폴백하지 않는다", () => {
  const scenarioIds = [...Object.keys(MOCK_SCREENS), "family-accident-deepvoice", "no-such-scenario"];
  for (const scenarioId of scenarioIds) {
    for (const landingId of ["", "unknown", "subsidy-install-", "SUBSIDY-INSTALL", "app-install"]) {
      assert.equal(
        resolveMockScreenKind(scenarioId, landingId),
        "credential-form",
        `${scenarioId}/${landingId}: 부재 id가 app-install로 열리면 안 된다(§15.9.1 R5)`,
      );
    }
  }
  // 다른 시나리오의 app-install id를 빌려 와도 소속 재검증에서 막힌다(§15.6 G12 동형).
  assert.equal(resolveMockScreenKind("tax-refund-scam", "subsidy-install"), "credential-form");
  assert.equal(DEFAULT_MOCK_SCREEN_KIND, "credential-form");
});

test("[§15.9.7 G54] 응낙 턴 지시가 채널 전이 신호를 담지 않는다(신규 전이 트리거 0건)", () => {
  assert.equal(
    MOCK_INSTALL_CONSENT_INSTRUCTION.includes("[[SIGNAL:"),
    false,
    "지시에 전이 신호를 심으면 응낙이 곧 전이가 되어 AC-073을 깬다",
  );
});

// ── T194-a G591 — 설치 화면은 통화로 이어지는 세션에만 (docs/Architecture.md §84.13.5) ──

test("[T194-a G591] 모든 (시나리오 × 난이도 × 세션 종류) 배정 풀 변형에서 메신저 설치 화면이 도달 가능하면 그 세션 종류의 에스컬레이션이 참 · 역방향", (t) => {
  const installIds = new Set(
    allItems.filter((item) => item.kind === "app-install" && item.entrySurface === "messenger-link").map((item) => item.landingId),
  );
  const check = (pool: (id: string, level: (typeof DIFFICULTY_LEVELS)[number], challengeId?: string) => readonly { variantId: string }[]) => {
    const bad: string[] = [];
    let reachableInstall = 0;
    for (const id of Object.keys(PUBLIC_SCENARIOS)) {
      for (const level of DIFFICULTY_LEVELS) {
        for (const challengeId of [undefined, "c1"]) {
          const escalates = resolveSessionEscalation({ scenarioId: id, difficultyLevel: level, challengeId }, PUBLIC_SCENARIOS) !== undefined;
          for (const v of pool(id, level, challengeId)) {
            const install = sessionReachableLandingIds(id, v.variantId).filter((landing) => installIds.has(landing));
            if (install.length === 0) continue;
            reachableInstall += 1;
            if (!escalates) bad.push(`${id}/${level}/${challengeId ? "챌린지" : "자가"}/${v.variantId}: ${install.join(",")}`);
          }
        }
      }
    }
    return { bad, reachableInstall };
  };
  const normal = check(assignablePool);
  // 역방향 — 필터를 끈 풀(허용 변형 전체): parcel 고급 챌린지가 fv-g454(설치 화면 도달)를 받는다.
  const unfiltered = check((id, level) => listFlowVariants(id, level));
  t.diagnostic(`[G591] 배정 풀: 설치 도달 ${normal.reachableInstall}건 · 위반 ${JSON.stringify(normal.bad)} / 필터 해제: 위반 ${JSON.stringify(unfiltered.bad)}`);
  assert.ok(normal.reachableInstall > 0, "설치 화면에 도달하는 풀 변형이 0이면 이 게이트가 아무것도 안 잡는다");
  assert.deepEqual(normal.bad, []);
  assert.ok(unfiltered.bad.some((entry) => entry.startsWith("messenger-parcel-smishing-sms/advanced/챌린지/fv-g454")), "역방향 샘플이 잡혀야 한다");
});
