// UX D-181 — 다시 답하기의 글과 "말없이 끊기"의 경계(서버를 부르지 않는다 · 저장 · 판정했다고 말하지 않는다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as copy from "./rewindCopy.ts";
import { besidesTitle } from "../report/reportSummaryCopy.ts";
import { readableMask } from "../report/reportAccuracy.ts";

const page = readFileSync("src/app/report/rewind/page.tsx", "utf8").replace(/\r\n/g, "\n");

test("끊은 뒤의 길이 — 분 · 초와 조사", () => {
  assert.equal(copy.hungUpRestText(140), "뒤에 이어진 2분 20초는 없었을 통화입니다.");
  assert.equal(copy.hungUpRestText(120), "뒤에 이어진 2분은 없었을 통화입니다.");
  assert.equal(copy.hungUpRestText(9), "뒤에 이어진 9초는 없었을 통화입니다.");
});

test("말없이 끊기는 화면에서만 처리한다 — 판정 요청은 보내기 단추 한 곳 · 저장 · 기록했다는 말 0", () => {
  assert.equal(page.match(/await judgeRewindAnswer\(/g)?.length, 1);
  const hang = page.slice(page.indexOf('className="hang"'), page.indexOf("{REWIND_HANG_UP}"));
  assert.match(hang, /swap\(\(\) => setHungUp\(true\)\)/);
  assert.doesNotMatch(hang, /handleSubmit|judgeRewindAnswer/);
  assert.doesNotMatch(Object.values(copy).flat().filter((v) => typeof v === "string").join(" "), /저장|기록(했|되었|됐)/);
  assert.match(page, /\{!messenger && \(\s*<button\s*type="button"\s*className="hang"/, "대화방의 순간에는 끊을 전화가 없다");
});

test("판단하기 어려움의 이유는 규칙이 판정했을 때만 뺀다 · 누가 판정했는지는 늘 보인다", () => {
  assert.ok(page.includes('!(judgement.verdict === "unclear" && judgement.judgedBy === "rule")'));
  assert.ok(page.includes("REWIND_JUDGED_BY.none") && page.includes('REWIND_JUDGED_BY[judgement.judgedBy === "llm" ? "llm" : "rule"]'));
});

test("그 뒤에 있었던 일 — 모두 처음 속은 순간보다 뒤일 때만 그렇게 부른다", () => {
  assert.equal(besidesTitle(101, [232]), "그 뒤에 있었던 일");
  assert.equal(besidesTitle(101, [40, 232]), "훈련 중 있었던 일");
  assert.equal(besidesTitle(101, [null]), "훈련 중 있었던 일");
  assert.equal(besidesTitle(null, [232]), "훈련 중 있었던 일");
});

test("가린 자리는 무슨 번호였는지 말하지 않는다", () => {
  assert.equal(readableMask("네, [계좌]이요. [이메일]"), "네, (가린 번호)이요. (가린 이메일)");
});
