// 리포트 결과 카드(PR-7) 시험 — 경우표 C1 ~ C6 · AC-083 모순 없음(실제 라벨로 만든 표본 리포트) · 문구 금지 · 화면 배선.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveRewindEntry } from "../rewind/rewindEntry.ts";
import { reportPrimaryAction, resolveResultCard, type ResultCardInput, type ResultCardView } from "./resultCard.ts";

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

// 2026-12-24 사용자 결정 — 완주해 돈을 보낸 사람에게 "막아낸 수법 5 / 7"이 나왔다(속은 순간에 이름이 붙지 않은 수법을 모두 "막음"으로 셌다).
// 속은 순간이 1번이라도 있으면 막아낸 수는 보여 주지 않고 큰 글씨가 "속은 순간 N번"이다. 0번이면 종전 "막아낸 수법 n / n".
test("C5 — 속은 순간 ≥ 1: 큰 글씨 · 읽는 글 = 속은 순간 N번 · 막아낸 수 0 · 다음 할 일 = 되감기", () => {
  const v = shown(card(input({ deceivedMoments: [{ tactic: "인증번호 요구" }, { tactic: "인증번호 요구" }] })));
  assert.equal(v.headline, "속은 순간 2번");
  assert.equal(v.spokenHeadline, "속은 순간 2번");
  assert.equal(v.detail, "어느 대목이었는지 아래에서 짚어 드려요");
  assert.equal(v.moments, 2);
  assert.doesNotMatch(JSON.stringify(v), /막아/);
  assert.deepEqual(v.next, { kind: "rewind", label: "그 순간 다시 답해 보기" });
});

test("C6 — 속은 순간 0: m / m · 모두 막아냄 · 다음 할 일 = 다른 수법 훈련", () => {
  const v = shown(card(input({})));
  assert.equal(v.headline, "막아낸 수법 3 / 3");
  assert.equal(v.spokenHeadline, "막아낸 수법 3개 중 3개");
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

test("AC-083 — 표본 리포트 전부에서 서술 모순 0(속은 순간 0 = n / n · 1 이상 = 순간 수만 · 막아냈다는 말 0)", () => {
  for (const s of SAMPLES) {
    const view = card(input({ tacticsUsed: s.tacticsUsed, deceivedMoments: s.deceivedMoments }));
    if (view.kind !== "result") continue;
    const k = s.deceivedMoments.length;
    if (k === 0) {
      assert.equal(view.headline, `막아낸 수법 ${view.total} / ${view.total}`, s.name);
      assert.ok(view.detail.includes("모두 막아내셨어요") && view.next?.kind === "scenarios", s.name);
    } else {
      assert.equal(view.headline, `속은 순간 ${k}번`, s.name);
      assert.doesNotMatch(`${view.headline} ${view.spokenHeadline} ${view.detail}`, /막아/, s.name);
      assert.equal(view.next?.kind, "rewind", s.name);
    }
  }
});

test("P1 — 다음 할 일은 속은 판도 안 속은 판도 근거 아래 · 카드가 없으면 종전(P2 · P3)", () => {
  assert.equal(reportPrimaryAction(card(input({ deceivedMoments: [{ tactic: "인증번호 요구" }] })), true), "evidence");
  assert.equal(reportPrimaryAction(card(input({})), false), "evidence");
  assert.equal(reportPrimaryAction(card(input({ tacticsUsed: [], deceivedMoments: [{}] })), true), "rewind");
  assert.equal(reportPrimaryAction(card(input({ isChallengeSession: true })), false), "scenarios");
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
  const summaryAt = page.indexOf('id="report-summary"');
  assert.ok(cardAt < summaryAt, "요약 카드보다 위");
  // P1 — 다음 할 일 버튼은 속은 판도 안 속은 판도 근거(요약 카드) 뒤 · 아코디언 앞. 결과 카드 안에는 버튼 0.
  const evidenceAt = page.indexOf('{primaryAction === "evidence" && ');
  assert.ok(evidenceAt > summaryAt && evidenceAt < page.indexOf('id="report-timeline"'), "근거보다 버튼이 먼저다");
  assert.equal(page.split("{nextButton}").length - 1, 1, "버튼 자리는 한 곳");
  const comp = page.slice(page.indexOf("function ReportResultCard"));
  assert.match(comp, /aria-labelledby="report-result-title"/);
  assert.match(comp, /<h2 id="report-result-title"/);
  assert.match(comp, /aria-hidden="true"/); // 막대는 장식
  assert.match(comp, /view\.moments === 0 && \(\s*<div aria-hidden="true"/); // 속은 순간이 있으면 막아낸 비율 막대도 없다
  assert.match(comp, /sr-only/);
  assert.match(page, /resolveResultCard\(\s*\{/);
  assert.match(page, /isUnansweredReport\(/);
});
