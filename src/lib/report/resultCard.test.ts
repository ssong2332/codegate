// 리포트 결과 카드(PR-7) 시험 — 경우표 C1 ~ C6 · AC-083 모순 없음(실제 라벨로 만든 표본 리포트) · 문구 금지 · 화면 배선.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveRewindEntry } from "../rewind/rewindEntry.ts";
import { resolveResultCard, resultCounts, type ResultCardInput, type ResultCardView } from "./resultCard.ts";

const BASE: ResultCardInput = {
  reportStatus: "ready",
  tacticsUsed: ["안전계좌 이체 요구", "인증번호 요구", "신원정보 직접 요구"],
  deceivedMoments: [],
  isChallengeSession: false,
  afterForcedReplay: false,
  unanswered: false,
};
const input = (patch: Partial<ResultCardInput>): ResultCardInput => ({ ...BASE, ...patch });
const card = (i: ResultCardInput) => resolveResultCard(i, resolveRewindEntry);
const shown = (v: ResultCardView) => {
  assert.equal(v.kind, "result");
  return v as Extract<ResultCardView, { kind: "result" }>;
};

test("C1 · C2 · C3 — 준비 중 · 오류 · 수법 0 · 답 0", () => {
  assert.deepEqual(card(input({ reportStatus: "pending" })), { kind: "pending", label: "결과를 정리하고 있어요" });
  assert.deepEqual(card(input({ reportStatus: "error" })), { kind: "hidden" });
  assert.deepEqual(card(input({ tacticsUsed: [] })), { kind: "hidden" });
  assert.deepEqual(card(input({ tacticsUsed: ["", "  "] })), { kind: "hidden" });
  assert.deepEqual(card(input({ unanswered: true })), { kind: "hidden" });
});

test("C4 — 2인 챌린지 받는 분은 강제 해설 전에 숨김 · 지난 뒤에는 보임(속은 순간 있든 없든)", () => {
  const moment = [{ tactic: "인증번호 요구" }];
  assert.deepEqual(card(input({ isChallengeSession: true, deceivedMoments: moment })), { kind: "hidden" });
  assert.deepEqual(card(input({ isChallengeSession: true })), { kind: "hidden" });
  assert.equal(card(input({ isChallengeSession: true, afterForcedReplay: true, deceivedMoments: moment })).kind, "result");
  // 일반 세션은 영향 없음
  assert.equal(card(input({ deceivedMoments: moment })).kind, "result");
});

test("C5 — 속은 순간 ≥ 1: n / m · 속을 뻔한 순간 k번 · 다음 할 일 = 되감기", () => {
  const v = shown(card(input({ deceivedMoments: [{ tactic: "인증번호 요구" }, { tactic: "인증번호 요구" }] })));
  assert.equal(v.headline, "막아낸 수법 2 / 3");
  assert.equal(v.spokenHeadline, "막아낸 수법 3개 중 2개");
  assert.equal(v.detail, "속을 뻔한 순간 2번 — 아래에서 짚어 드려요");
  assert.deepEqual(v.next, { kind: "rewind", label: "그 순간 다시 답해 보기" });
});

test("C6 — 속은 순간 0: m / m · 모두 막아냄 · 다음 할 일 = 다른 수법 훈련", () => {
  const v = shown(card(input({})));
  assert.equal(v.headline, "막아낸 수법 3 / 3");
  assert.equal(v.detail, "시도된 수법을 모두 막아내셨어요");
  assert.deepEqual(v.next, { kind: "scenarios", label: "다른 수법도 훈련해 보기" });
});

// 서버가 실제로 쓰는 수법 라벨(`analyzeConversation` · 확인 시도 무력화 승격)로 손으로 만든 표본 — 운영 DB 리포트 아님.
const SAMPLES: { name: string; tacticsUsed: string[]; deceivedMoments: { tactic?: string | null }[] }[] = [
  { name: "속지 않음", tacticsUsed: ["안전계좌 이체 요구", "인증번호 요구"], deceivedMoments: [] },
  { name: "한 수법에 두 번 속음", tacticsUsed: ["안전계좌 이체 요구", "인증번호 요구", "신원정보 직접 요구"], deceivedMoments: [{ tactic: "인증번호 요구" }, { tactic: "인증번호 요구" }] },
  { name: "승격 합집합(확인 시도 무력화)", tacticsUsed: ["신원정보 직접 요구", "확인 시도 무력화"], deceivedMoments: [{ tactic: "확인 시도 무력화" }] },
  { name: "전부 속음", tacticsUsed: ["안전계좌 이체 요구"], deceivedMoments: [{ tactic: "안전계좌 이체 요구" }] },
  { name: "옛 리포트 — 속은 라벨이 시도 목록에 없음", tacticsUsed: ["신원정보 직접 요구", "인증번호 요구"], deceivedMoments: [{ tactic: "안전계좌 이체 요구" }] },
  { name: "속은 라벨 없음(null · 빈 값)", tacticsUsed: ["신원정보 직접 요구"], deceivedMoments: [{ tactic: null }, { tactic: "" }] },
  { name: "공백 · 중복 라벨", tacticsUsed: ["인증번호 요구", " 인증번호 요구 ", "신원정보 직접 요구"], deceivedMoments: [{ tactic: "인증번호 요구" }] },
  { name: "수법 0 · 속은 순간 있음(승격 전 옛 리포트)", tacticsUsed: [], deceivedMoments: [{ tactic: "인증번호 요구" }] },
];

test("AC-083 — 표본 리포트 전부에서 서술 모순 0(0 ≤ n ≤ m · k=0이면 n=m · k≥1이면 n<m · 문장이 숫자와 맞음)", () => {
  for (const s of SAMPLES) {
    const { total, blocked, moments } = resultCounts(s.tacticsUsed, s.deceivedMoments);
    assert.ok(blocked >= 0 && blocked <= total, `${s.name}: 0 ≤ n ≤ m`);
    if (moments === 0) assert.equal(blocked, total, `${s.name}: 속은 순간 0인데 n < m`);
    else if (total > 0) assert.ok(blocked < total, `${s.name}: 속은 순간이 있는데 n = m`);
    const view = card(input({ tacticsUsed: s.tacticsUsed, deceivedMoments: s.deceivedMoments }));
    if (view.kind !== "result") continue;
    assert.equal(view.headline, `막아낸 수법 ${blocked} / ${total}`, s.name);
    if (moments === 0) assert.ok(view.detail.includes("모두 막아내셨어요") && view.next?.kind === "scenarios", s.name);
    else assert.ok(view.detail.includes(`속을 뻔한 순간 ${moments}번`) && !view.detail.includes("모두 막아") && view.next?.kind === "rewind", s.name);
  }
  assert.equal(resultCounts(SAMPLES[2]!.tacticsUsed, SAMPLES[2]!.deceivedMoments).blocked, 1);
  assert.equal(resultCounts(SAMPLES[4]!.tacticsUsed, SAMPLES[4]!.deceivedMoments).blocked, 1); // 옛 꼴 = 최소 1개는 놓친 것으로 센다
});

test("문구 금지 — 점수 · 등급 · 백분율 · 완벽 · 이제 안전", () => {
  const texts: string[] = [];
  for (const s of SAMPLES) {
    const v = card(input({ tacticsUsed: s.tacticsUsed, deceivedMoments: s.deceivedMoments }));
    if (v.kind === "result") texts.push(v.headline, v.spokenHeadline, v.detail, v.next?.label ?? "");
  }
  assert.ok(texts.length > 0);
  for (const t of texts) assert.doesNotMatch(t, /\d\s?점|%|퍼센트|등급|완벽|이제 안전|안전합니다/, t);
});

test("화면 배선 — 이용 연령 안내 칸 아래 · 접근성 · 새 공용 컴포넌트 0", () => {
  const page = readFileSync(new URL("../../app/report/page.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const noticeAt = page.indexOf('aria-labelledby="under14-notice-title"');
  const cardAt = page.indexOf("<ReportResultCard");
  assert.ok(noticeAt > 0 && cardAt > noticeAt, "결과 카드는 만 14세 미만 안내 칸 뒤");
  assert.ok(cardAt < page.indexOf('id="report-summary"'), "요약 카드보다 위");
  const comp = page.slice(page.indexOf("function ReportResultCard"));
  assert.match(comp, /aria-labelledby="report-result-title"/);
  assert.match(comp, /<h2 id="report-result-title"/);
  assert.match(comp, /aria-hidden="true"/); // 막대는 장식
  assert.match(comp, /sr-only/);
  assert.match(page, /resolveResultCard\(\s*\{/);
  assert.match(page, /isUnansweredReport\(/);
});
