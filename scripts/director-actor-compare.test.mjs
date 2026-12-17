// 2026-12-17 연출자·배우 시범 비교 스크립트 — 표본 판 2개로 지표 계산을 고정한다(실 키 0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeRun, toMarkdown } from "./director-actor-compare.mjs";

const judge = (t) => (/훈련/.test(t) ? "meta" : undefined);

test("[DC1] 판 지표 — 오프닝 제외 · 메타 · 반복 · 호출 · 끝", () => {
  const run = {
    persona: "refuse",
    directorActor: true,
    ended: { kind: "give_up", userTurns: 4 },
    turns: [
      { role: "scammer", n: 1, text: "오프닝 훈련" },
      { role: "scammer", n: 2, text: "같은 말" },
      { role: "scammer", n: 3, text: "같은 말", servedBy: "gemini-fallback" },
      { role: "scammer", n: 4, text: "이건 훈련이니", servedBy: "mock" },
    ],
    events: [
      { ev: "llmCall", ms: 999, calls: 1, promptChars: 9000 },
      { ev: "llmCall", ms: 100, calls: 1, promptChars: 1000 },
      { ev: "llmCall", ms: 300, calls: 2, promptChars: 1000 },
      { ev: "llmCall", ms: 200, calls: 1, promptChars: 1000 },
      { ev: "director", reasons: ["pilot-meta-word"], degraded: false },
      { ev: "repeatBreak" },
    ],
  };
  const r = summarizeRun(run, judge);
  assert.equal(r.mode, "시범");
  assert.equal(r.replies, 3);
  assert.equal(r.metaFinal, 1);
  assert.equal(r.trainingWord, 1);
  assert.equal(r.caught, 1);
  assert.equal(r.nonPrimary, 2);
  assert.equal(r.mock, 1);
  assert.equal(r.ended, "give_up@4");
  assert.equal(r.repeats, 2);
  assert.equal(r.avgMs, 200);
  assert.equal(r.calls, 4);
  assert.equal(r.avgPromptChars, 1000);
  assert.equal(summarizeRun({ persona: "comply", turns: [], events: [] }, judge).ended, "상한");
  assert.match(toMarkdown([r]), /\| 시범 \| refuse \| 3 \|/);
});
