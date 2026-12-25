// `laterRefusal.ts` L1 ~ L3 — 문장은 2026-12-25 운영 실통화 전사 그대로.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveLaterRefusal, type RefusalMessage } from "../laterRefusal";

const user = (sec: number, textMasked: string, legIndex?: number): RefusalMessage => ({ role: "user", textMasked, turnIndex: sec, createdAtMs: sec * 1000, ...(legIndex !== undefined ? { legIndex } : {}) });
const run = (messages: RefusalMessage[], moments = [148], screenConsentMs: number[] = [], genuineLegIndexes: number[] = []) =>
  resolveLaterRefusal({ messages, deceivedMoments: moments.map((turnIndex) => ({ turnIndex })), screenConsentMs, genuineLegIndexes, baseMs: 0 })?.timeLabel;

const OK = "네네, 알겠어요.";
const LIVE = [user(148, OK), user(161, "좀 이상한데요. 제가 카드 뒤에 있는 번호로 직접 전화해 볼게요."), user(176, "아니요. 안 할래요."), user(190, "됐어요. 그만 끊을게요.")];

test("[L2] 마지막으로 응한 뒤 첫 거절의 시각", () => {
  assert.equal(run(LIVE), "161초 시점");
});

test("[L1] 속은 순간이 없으면 없음", () => {
  assert.equal(run(LIVE, []), undefined);
});

test("[L2 · L3] 거절 뒤 다시 응했으면 그 뒤의 거절부터 · 응하고 끝났으면 없음", () => {
  assert.equal(run([...LIVE.slice(0, 2), user(170, "네, 그럼 할게요."), user(180, "아니요. 안 할래요.")]), "180초 시점");
  assert.equal(run([...LIVE, user(200, "네, 알겠어요.")]), undefined);
  assert.equal(run([user(120, "아니요. 안 할래요."), user(148, OK)]), undefined, "응하기 전 거절");
});

test("[L2] 화면을 제출한 뒤의 거절만 센다", () => {
  assert.equal(run(LIVE, [148], [170_000]), "176초 시점");
  assert.equal(run(LIVE, [148], [195_000]), undefined);
});

test("[L3] 웃음 · 문자 확인 · 비밀 유지 응낙 · 정당한 제3자 통화의 말은 거절이 아니다", () => {
  for (const text of ["ㅋㅋ 네", "네, 문자 확인해 볼게요", "가족한테 말 안 할게요", "여보세요?"]) assert.equal(run([user(148, OK), user(160, text)]), undefined, text);
  assert.equal(run([user(148, OK, 0), user(160, "아니요. 안 할래요.", 1)], [148], [], [1]), undefined);
});

test("[배선] 리포트 문서에만 싣는다 — 판정 · 등급 입력으로 넘기지 않는다", () => {
  const core = readFileSync("src/report/generateReportCore.ts", "utf8");
  assert.equal((core.match(/\blaterRefusal\b/g) ?? []).length, 4, "가져오기 경로 1 · 계산 1 · 문서 칸 2");
  assert.ok(core.includes("...(laterRefusal ? { laterRefusal } : {}),"));
});
