// node:test 단위 테스트 (T33, UX-018, AC-038) — src/lib/history/mapHistoryItems.test.ts와 동일한
// 실행 방식(Node 내장 --experimental-strip-types, 프론트엔드 테스트 러너 부재 우회, T19 known gap).
// 실행: `npm test` (package.json 참고).
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReplayTimeline,
  getAnnotatedItems,
  getAnnotatedTurnIndexes,
  hasVerifyTransfer,
  smsCardTimeLabel,
  type ReplayTimelineItem,
  type ReplayTimelineMessageItem,
} from "./buildReplayTimeline.ts";

/** 타임라인이 T89 이후 메시지·문자 판별 유니온이라, 기존 메시지 단언은 이 좁히기를 거친다. */
function messagesOf(timeline: readonly ReplayTimelineItem[]): ReplayTimelineMessageItem[] {
  return timeline.filter((item): item is ReplayTimelineMessageItem => item.kind === "message");
}

test("AC-038: 속은 시점(deceivedMoments)이 같은 turnIndex의 메시지에 주석으로 매칭된다", () => {
  const timeline = buildReplayTimeline(
    [
      { id: "m0", role: "scammer", textMasked: "지금 사고가 나서 급해요", turnIndex: 0 },
      { id: "m1", role: "user", textMasked: "계좌번호 알려주세요", turnIndex: 1 },
      { id: "m2", role: "scammer", textMasked: "감사합니다", turnIndex: 2 },
    ],
    [
      { turnIndex: 1, timeLabel: "12초 시점", tactic: "긴급성 압박", correctAction: "전화를 끊고 직접 확인하세요." },
    ],
  );

  const items = messagesOf(timeline);
  assert.equal(timeline.length, 3);
  assert.equal(items[0].annotation, null);
  assert.equal(items[1].annotation?.tactic, "긴급성 압박");
  assert.equal(items[1].annotation?.timeLabel, "12초 시점");
  assert.equal(items[2].annotation, null);
});

test("AC-038: deceivedMoments가 비어 있으면(한 번도 안 속음) 모든 항목의 annotation이 null이다", () => {
  const timeline = buildReplayTimeline(
    [{ id: "m0", role: "scammer", textMasked: "안녕하세요", turnIndex: 0 }],
    [],
  );
  assert.equal(messagesOf(timeline).every((item) => item.annotation === null), true);
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), []);
});

test("AC-038: 입력 순서와 무관하게 turnIndex 오름차순으로 정렬한다(교차채널 세션의 단조 turnIndex 전제)", () => {
  const timeline = buildReplayTimeline(
    [
      { id: "m2", role: "scammer", textMasked: "b", turnIndex: 2, channel: "voice" },
      { id: "m0", role: "scammer", textMasked: "a", turnIndex: 0, channel: "messenger" },
      { id: "m1", role: "user", textMasked: "c", turnIndex: 1, channel: "messenger" },
    ],
    [],
  );
  assert.deepEqual(
    timeline.map((item) => item.id),
    ["m0", "m1", "m2"],
  );
});

test("AC-038: 주석이 달린 항목의 turnIndex만 순서대로 추출한다(스텝 내비게이션 대상)", () => {
  const timeline = buildReplayTimeline(
    [
      { id: "m0", role: "scammer", textMasked: "a", turnIndex: 0 },
      { id: "m1", role: "user", textMasked: "b", turnIndex: 1 },
      { id: "m2", role: "scammer", textMasked: "c", turnIndex: 2 },
      { id: "m3", role: "user", textMasked: "d", turnIndex: 3 },
    ],
    [
      { turnIndex: 1, timeLabel: "5초 시점", tactic: "t1", correctAction: "a1" },
      { turnIndex: 3, timeLabel: "20초 시점", tactic: "t2", correctAction: "a2" },
    ],
  );
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), [1, 3]);
});

// ── T89(§15.1.5 (4)) — 통화 중 문자 이벤트 병합 ──────────────────────────────────
const CONVERSATION = [
  { id: "m0", role: "scammer" as const, textMasked: "a", turnIndex: 0 },
  { id: "m1", role: "user" as const, textMasked: "b", turnIndex: 1 },
  { id: "m2", role: "scammer" as const, textMasked: "c", turnIndex: 2 },
  { id: "m3", role: "user" as const, textMasked: "d", turnIndex: 3 },
];

function smsSource(overrides: Record<string, unknown> = {}) {
  return {
    smsId: "otp-1",
    kind: "otp" as const,
    senderLabel: "0507-000-0000",
    body: "인증번호 [482917]",
    anchorTurnIndex: 2,
    anchorResolved: true,
    timeLabel: "12초 시점",
    events: [{ event: "sms_received", what: "문자가 도착했습니다." }],
    ...overrides,
  };
}

test("[T89] 문자는 같은 앵커 메시지 **뒤**에 놓이고 메시지끼리의 상대 순서는 불변이다", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [smsSource()]);
  assert.deepEqual(
    timeline.map((item) => item.id),
    ["m0", "m1", "m2", "sms-otp-1", "m3"],
  );
});

test("[T89 필수 회귀 §15.1.5 (2)②] 문자가 0건이면 결과가 도입 전과 완전히 동일하다", () => {
  const withoutArg = buildReplayTimeline(CONVERSATION, []);
  const withEmpty = buildReplayTimeline(CONVERSATION, [], []);
  assert.deepEqual(withEmpty, withoutArg);
  assert.deepEqual(withoutArg.map((i) => i.id), ["m0", "m1", "m2", "m3"]);
});

test("[T89] anchorTurnIndex -1(대화 맨 앞)이면 첫 메시지보다 앞에 놓인다", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [smsSource({ anchorTurnIndex: -1 })]);
  assert.equal(timeline[0].id, "sms-otp-1");
});

test("[T89] 같은 앵커의 문자 여러 건은 서버가 준 배열 순서를 그대로 보존한다(화면이 재해석하지 않는다)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [],
    [smsSource({ smsId: "first" }), smsSource({ smsId: "second" })],
  );
  assert.deepEqual(
    timeline.map((item) => item.id),
    ["m0", "m1", "m2", "sms-first", "sms-second", "m3"],
  );
});

// ⚠️ G16 — 이 두 테스트가 T70(되감기)·T74(아카이브) 동반 파손을 막는 회귀 고정이다.
test("[G16] 문자 항목은 getAnnotatedTurnIndexes에 절대 포함되지 않는다(되감기 인덱스 1:1 전제 보호)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [{ turnIndex: 3, timeLabel: "20초 시점", tactic: "t", correctAction: "a" }],
    [smsSource({ anchorTurnIndex: 2 }), smsSource({ smsId: "link-1", anchorTurnIndex: 3 })],
  );
  // deceivedMoments가 1건이므로 목록도 정확히 1건이어야 한다(문자 2건이 섞이면 3이 된다).
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), [3]);
});

test("[G16/AC-062] 속은 순간 0건 + 문자 있는 세션은 주석 목록이 비어 있다(되감기 진입점 미노출 근거)", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [smsSource(), smsSource({ smsId: "s2" })]);
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), []);
});

test("[G17] 앵커 메시지와 turnIndex가 같아도 문자 항목에는 주석이 붙지 않는다(주석 이중 렌더 방지)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [{ turnIndex: 2, timeLabel: "12초 시점", tactic: "t", correctAction: "a" }],
    [smsSource({ anchorTurnIndex: 2 })],
  );
  const annotated = timeline.filter(
    (item) => item.kind === "message" && item.annotation !== null,
  );
  assert.equal(annotated.length, 1, "같은 turnIndex를 공유해도 주석 카드는 메시지 1건에만 붙는다");
  const smsItem = timeline.find((item) => item.kind === "sms");
  assert.equal(
    (smsItem as unknown as Record<string, unknown>).annotation,
    undefined,
    "문자 항목에는 annotation 필드 자체가 없다",
  );
});

// ── T83(§16.3.5) 확인 항목 병합 ────────────────────────────────────────────────
function verifySource(overrides: Record<string, unknown> = {}) {
  return {
    offerId: "institution-verify-desk",
    deskLabel: "○○금융범죄대응센터 확인창구",
    displayNumber: "1500-0000",
    anchorTurnIndex: 2,
    anchorResolved: true,
    timeLabel: "20초 시점",
    outcome: "offered_not_placed" as const,
    events: [{ event: "verify_offer_shown", what: "직접 확인해 보라고 했습니다." }],
    ...overrides,
  };
}

test("[T83] 확인 항목이 0건이면 결과가 도입 전과 **완전히 동일**하다(회귀 0)", () => {
  const before = buildReplayTimeline(CONVERSATION, [], [smsSource()]);
  const after = buildReplayTimeline(CONVERSATION, [], [smsSource()], []);
  assert.deepEqual(after, before);
});

test("[T83/§16.3.5] 정렬 kindRank = 메시지 0 < 문자 1 < 확인 2 (같은 앵커에서 결정론적)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [],
    [smsSource({ anchorTurnIndex: 2 })],
    [verifySource({ anchorTurnIndex: 2 })],
  );
  assert.deepEqual(
    timeline.map((item) => item.id),
    ["m0", "m1", "m2", "sms-otp-1", "verify-institution-verify-desk-0", "m3"],
  );
});

test("[T83/G16] 확인 항목은 getAnnotatedTurnIndexes에 절대 포함되지 않는다(되감기 딥링크 보호)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [{ turnIndex: 3, timeLabel: "20초 시점", tactic: "t", correctAction: "a" }],
    [],
    [verifySource({ anchorTurnIndex: 2 }), verifySource({ offerId: "x", anchorTurnIndex: 3 })],
  );
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), [3]);
});

test("[T83/AC-062] 속은 순간 0건 + 확인 시도만 있는 세션은 주석 목록이 비어 있다(진입점 미노출)", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [], [verifySource()]);
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), []);
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §38.6 S2·S3 (E2) — **오퍼 항목과 전환 항목이 각자의 앵커로 정렬된다 + G182 tie-breaker**
// ══════════════════════════════════════════════════════════════════════════════
const offerItem = () =>
  verifySource({ anchorTurnIndex: 0, timeLabel: "5초 시점", outcome: "placed_and_complied" });
const reconnectItem = (anchorTurnIndex: number) =>
  verifySource({
    anchorTurnIndex,
    outcome: "placed_and_complied",
    reconnectTimeLabel: "40초 시점",
    events: [{ event: "verify_reconnected", what: "요구에 응했습니다." }],
  });

test("[§38.6 S3 / E2] 확인 항목 2건이 **서로 다른 앵커**로 갈라져 정렬된다", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [], [offerItem(), reconnectItem(2)]);
  const ids = timeline.map((item) => item.id);
  assert.deepEqual(ids, [
    "m0",
    "verify-institution-verify-desk-0",
    "m1",
    "m2",
    "verify-institution-verify-desk-1",
    "m3",
  ]);
  // ⭐ 전환 카드가 오퍼 카드와 **다른 메시지 뒤**에 온다 = 표시 층에서 순서가 바로잡혔다.
  assert.ok(ids.indexOf("verify-institution-verify-desk-0") < ids.indexOf("m2"));
  assert.ok(ids.indexOf("verify-institution-verify-desk-1") > ids.indexOf("m2"));
});

test("[§38.6 / G182 역검증] 같은 앵커로 해결돼도 배열 순서(오퍼 → 전환)가 보존된다", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [],
    [],
    [verifySource({ anchorTurnIndex: 2 }), reconnectItem(2)],
  );
  const events = timeline
    .filter((item) => item.kind === "verify")
    .map((item) => (item as { verify: { events: { event: string }[] } }).verify.events[0].event);
  assert.deepEqual(
    events,
    ["verify_offer_shown", "verify_reconnected"],
    "⛔ 서버 배열 순서를 뒤집으면 전환이 오퍼보다 앞에 온다(G182)",
  );
  // 역검증: 입력 순서를 실제로 뒤집으면 결과도 뒤집힌다 ⇒ 이 단언은 살아 있다.
  const reversed = buildReplayTimeline(
    CONVERSATION,
    [],
    [],
    [reconnectItem(2), verifySource({ anchorTurnIndex: 2 })],
  )
    .filter((item) => item.kind === "verify")
    .map((item) => (item as { verify: { events: { event: string }[] } }).verify.events[0].event);
  assert.deepEqual(reversed, ["verify_reconnected", "verify_offer_shown"]);
});

test("[§38.6 S2] hasVerifyTransfer — 전환 단언은 `verify_reconnected`를 든 항목에서만 참이다", () => {
  assert.equal(hasVerifyTransfer(verifySource()), false, "오퍼만 있는 항목은 전환을 말하지 않는다");
  assert.equal(
    hasVerifyTransfer(offerItem()),
    false,
    "⭐ outcome이 placed_*여도 **오퍼 항목**은 전환을 단언하지 않는다(두 항목이 outcome을 공유한다)",
  );
  assert.equal(hasVerifyTransfer(reconnectItem(2)), true);
  // 하위호환(무백필) — §38.6 S3 이전 리포트는 한 항목에 이벤트 2건이다.
  assert.equal(
    hasVerifyTransfer(
      verifySource({
        events: [
          { event: "verify_offer_shown", what: "a" },
          { event: "verify_reconnected", what: "b" },
        ],
      }),
    ),
    true,
    "과거 리포트는 종전과 같은 문면이 나와야 한다",
  );
});

test("[T83/G17] 앵커 메시지와 turnIndex가 같아도 확인 항목에는 주석이 붙지 않는다", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [{ turnIndex: 2, timeLabel: "12초 시점", tactic: "t", correctAction: "a" }],
    [],
    [verifySource({ anchorTurnIndex: 2 })],
  );
  const verifyItem = timeline.find((item) => item.kind === "verify");
  assert.equal(
    (verifyItem as unknown as Record<string, unknown>).annotation,
    undefined,
    "확인 항목에는 annotation 필드 자체가 없다",
  );
});

// ── T84(§15.9.5 e-2/e-4) — 모의 화면 항목 ─────────────────────────────────────

function mockScreenSource(overrides: Record<string, unknown> = {}) {
  return {
    landingId: "subsidy-install",
    kind: "app-install" as const,
    anchorTurnIndex: 2,
    anchorResolved: true,
    timeLabel: "12초 시점",
    consented: false,
    ...overrides,
  };
}

test("[T84] 모의 화면 항목이 0건이면 결과가 도입 전과 **완전히 동일**하다(회귀 0)", () => {
  const before = buildReplayTimeline(CONVERSATION, [], [smsSource()], [verifySource()]);
  const after = buildReplayTimeline(CONVERSATION, [], [smsSource()], [verifySource()], []);
  assert.deepEqual(after, before);
});

test("[T84] 정렬 kindRank = 메시지 0 < 문자 1 < 확인 2 < 모의 화면 3 (같은 앵커에서 결정론적)", () => {
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [],
    [smsSource({ anchorTurnIndex: 2 })],
    [verifySource({ anchorTurnIndex: 2 })],
    [mockScreenSource({ anchorTurnIndex: 2 })],
  );
  assert.deepEqual(
    timeline.map((item) => item.id),
    ["m0", "m1", "m2", "sms-otp-1", "verify-institution-verify-desk-0", "mock-subsidy-install", "m3"],
  );
});

test("[T84/G16] 모의 화면 항목은 getAnnotatedTurnIndexes에 절대 포함되지 않는다(되감기 딥링크 보호)", () => {
  // 승격된 순간(turnIndex 2 = 설치 링크를 실은 사기범 메시지)과 모의 화면 항목의 앵커가 **같다** —
  // 이 상태가 바로 §15.6 G17이 경고한 형태다.
  const timeline = buildReplayTimeline(
    CONVERSATION,
    [{ turnIndex: 2, timeLabel: "12초 시점", tactic: "앱 설치·권한 허용 유도", correctAction: "a" }],
    [],
    [],
    [mockScreenSource({ anchorTurnIndex: 2, consented: true })],
  );
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), [2], "주석은 사기범 말풍선 하나에만 붙는다");
  const mockItem = timeline.find((item) => item.kind === "mockScreen");
  assert.equal(
    (mockItem as unknown as Record<string, unknown>).annotation,
    undefined,
    "모의 화면 항목에는 annotation 필드 자체가 없다(중복 렌더 0건)",
  );
});

test("[T84/AC-062] 응낙 없이 닫은 세션은 주석 목록이 비어 있다(되감기 진입점 미노출)", () => {
  const timeline = buildReplayTimeline(CONVERSATION, [], [], [], [mockScreenSource()]);
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), []);
});

// 2026-12-25 — 문자를 나중에 열거나 링크를 누른 일은 문자 도착 자리가 아니라 제 시각 자리에 놓인다.
test("[열람 · 링크 자리] 나중에 한 일만 제 자리로 나뉘고 신호 카드 수 · 되감기 목록은 그대로다", () => {
  const events = [
    { event: "sms_received", what: "도착" },
    { event: "sms_opened", what: "열람", anchorTurnIndex: 2 },
    { event: "sms_link_tapped", what: "링크", anchorTurnIndex: 3 },
  ];
  const moments = [{ turnIndex: 1, timeLabel: "10초 시점", tactic: "t", correctAction: "c" }];
  const timeline = buildReplayTimeline(CONVERSATION, moments, [smsSource({ anchorTurnIndex: 0, events })]);
  assert.deepEqual(timeline.map((i) => i.id), ["m0", "sms-otp-1", "m1", "m2", "sms-otp-1-sms_opened", "m3", "sms-otp-1-sms_link_tapped"]);
  const cards = timeline.flatMap((i) => (i.kind === "sms" ? [[i.followUp ?? false, ...i.sms.events.map((e) => e.what)]] : []));
  assert.deepEqual(cards, [[false, "도착"], [true, "열람"], [true, "링크"]], "카드는 한 장도 늘거나 빠지지 않는다");
  assert.deepEqual(getAnnotatedTurnIndexes(timeline), [1]);
});

test("[열람 · 링크 자리] 자리 값이 없는 옛 리포트는 종전과 같다", () => {
  const old = smsSource({ events: [{ event: "sms_received", what: "도착" }, { event: "sms_opened", what: "열람" }] });
  const items = buildReplayTimeline(CONVERSATION, [], [old]).filter((i) => i.kind === "sms");
  assert.equal(items.length, 1);
  assert.deepEqual(items[0]!.kind === "sms" && items[0]!.sms, old);
});

// 2026-12-27 실통화(기관 사칭 중급) — 2:55 이체가 그 화면을 권한 1:31 말에 붙어 1:49 · 2:44보다 먼저 나왔다.
const CALL_1227 = (
  [
    ["s1", "scammer", 30],
    ["u1", "user", 43],
    ["s2", "scammer", 91],
    ["u2", "user", 109],
    ["s3", "scammer", 112],
    ["u3", "user", 164],
    ["s4", "scammer", 166],
    ["u4", "user", 177],
  ] as const
).map(([id, role, at], turnIndex) => ({ id, role, textMasked: id, turnIndex, at }));
const SECONDS_1227 = new Map(CALL_1227.map((m) => [m.id as string, m.at as number]));
const moment = (turnIndex: number, seconds: number, landingId?: string) => ({
  turnIndex,
  timeLabel: `${seconds}초 시점`,
  tactic: "t",
  correctAction: "c",
  ...(landingId ? { landingId } : {}),
});
const MOMENTS_1227 = [moment(1, 43), moment(2, 175, "transfer"), moment(3, 109), moment(5, 164)];

test("[화면에서 한 일의 자리] 이체한 순간은 권한 말이 아니라 실제로 한 시각의 자리에 놓인다", () => {
  const timeline = buildReplayTimeline(CALL_1227, MOMENTS_1227, [], [], [], SECONDS_1227);
  assert.deepEqual(timeline.map((i) => i.id), ["s1", "u1", "s2", "u2", "s3", "u3", "s4", "moment-transfer-1", "u4"]);
  const items = getAnnotatedItems(timeline);
  assert.deepEqual(items.map((i) => i.annotation.timeLabel), ["43초 시점", "109초 시점", "164초 시점", "175초 시점"], "신호는 시각 순이다");
  assert.deepEqual(items.map((i) => MOMENTS_1227.indexOf(i.annotation as (typeof MOMENTS_1227)[number])), [0, 2, 3, 1], "되감기 번호는 리포트 배열의 것이다");
  assert.equal(messagesOf(timeline).find((m) => m.id === "s2")!.annotation, null, "같은 순간이 두 번 나오지 않는다");
});

test("[화면에서 한 일의 자리] 모의 화면 항목도 같은 자리에, 순간 바로 뒤에 놓인다", () => {
  const screen = mockScreenSource({ landingId: "transfer", anchorTurnIndex: 2, timeLabel: "175초 시점", consented: true });
  const ids = buildReplayTimeline(CALL_1227, MOMENTS_1227, [], [], [screen], SECONDS_1227).map((i) => i.id);
  assert.deepEqual(ids.slice(-4), ["s4", "moment-transfer-1", "mock-transfer", "u4"]);
});

test("[화면에서 한 일의 자리] 시각을 모르면(옛 문서 · 빈 표기) 종전 자리 그대로다", () => {
  const annotated = (t: readonly ReplayTimelineItem[]) => messagesOf(t).filter((m) => m.annotation).map((m) => m.id);
  assert.deepEqual(annotated(buildReplayTimeline(CALL_1227, MOMENTS_1227)), ["u1", "s2", "u2", "u3"]);
  const unlabeled = [{ ...moment(2, 0, "transfer"), timeLabel: "" }];
  assert.deepEqual(annotated(buildReplayTimeline(CALL_1227, unlabeled, [], [], [], SECONDS_1227)), ["s2"]);
});

test("2026-12-30 문자 카드 왼쪽 시각 = 도착 시각(본문 '시점'과 같다) · 옛 리포트는 앵커 시각", () => {
  const sms = { timeLabel: "66초 시점", events: [{ event: "sms_received", what: "", timeLabel: "74초 시점" }] };
  assert.equal(smsCardTimeLabel(sms), "74초 시점");
  assert.equal(smsCardTimeLabel({ timeLabel: "66초 시점", events: [{ event: "sms_received", what: "" }] }), "66초 시점");
});
