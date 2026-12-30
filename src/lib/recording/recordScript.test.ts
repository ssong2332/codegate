// 2026-11-26 사용자 결정 — UX-002 녹음은 최대 1분 · 1분 안에서 상황을 최대한 다양하게 담은 대본.
// 2026-12-29 — VoxCPM2 참조용 평소 말투 9줄(연기 지시 없음).
// 2026-12-30 — 앞 · 가운데 · 끝마다 3줄 묶음 4개 중 하나를 뽑는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BLOCKS, pickScript } from "../../app/onboarding/record/tone.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// 훅 파일은 react를 import해 이 러너에서 불러올 수 없다 — 상수 줄만 읽는다.
const RECORDER = fs.readFileSync(path.join(REPO_ROOT, "src/lib/recording/useVoiceRecorder.ts"), "utf8");
const constOf = (name: string) => Number(RECORDER.match(new RegExp(`export const ${name} = (\\d+);`))?.[1]);
const MAX_RECORDING_SECONDS = constOf("MAX_RECORDING_SECONDS");
const MIN_RECORDING_SECONDS = constOf("MIN_RECORDING_SECONDS");
const syllables = (s: string) => s.replace(/[^가-힣0-9]/g, "").length;
const textOf = (block: (typeof BLOCKS)[number][number]) => block.map((line) => line.join(" "));
const sum = (lines: string[]) => lines.reduce((n, l) => n + syllables(l), 0);

test("[UX-002 1분] 녹음 상한 60초 · 최소 길이는 상한보다 짧다", () => {
  assert.equal(MAX_RECORDING_SECONDS, 60);
  assert.ok(MIN_RECORDING_SECONDS < MAX_RECORDING_SECONDS);
});

test("[UX-002 1분] 대본 = 앞 · 가운데 · 끝 × 묶음 4개 × 3줄 · 뽑으면 9줄 · 줄이 겹치지 않는다", () => {
  assert.deepEqual(BLOCKS.map((pool) => pool.map((block) => block.length)), [[3, 3, 3, 3], [3, 3, 3, 3], [3, 3, 3, 3]]);
  const all = BLOCKS.flatMap((pool) => pool.flatMap(textOf));
  assert.equal(new Set(all).size, 36);
  assert.equal(pickScript(() => 0).length, 9);
  assert.deepEqual(pickScript(() => 0.999).map((l) => l.text), BLOCKS.flatMap((pool) => textOf(pool[3])));
});

test("[UX-002 1분] 어느 묶음이든 참조 길이(6 ~ 18초)에 든다 — 초당 4 ~ 5.16음절", () => {
  for (const block of BLOCKS.flat()) {
    const n = sum(textOf(block));
    assert.ok(n / 5.16 >= 6 && n / 4 + 2 * 0.6 <= 18, `${textOf(block)[0]} = ${n}음절`);
  }
});

test("[UX-002 1분] 가장 긴 대본도 느리게 1분 안 · 가장 짧은 대본도 20초 이상", () => {
  const lengths = BLOCKS.map((pool) => pool.map((block) => sum(textOf(block))));
  const longest = lengths.reduce((n, pool) => n + Math.max(...pool), 0);
  const shortest = lengths.reduce((n, pool) => n + Math.min(...pool), 0);
  assert.ok(longest / 4 + 9 * 0.6 < MAX_RECORDING_SECONDS, `${longest}음절`);
  assert.ok(shortest / 5.16 >= MIN_RECORDING_SECONDS, `${shortest}음절`); // 5.16 = 실측 낭독 속도(2026-11-24)
});

test("[UX-002 1분] ⛔ 본인 목소리로 돈 · 이체 · 계좌 · 인증 요구를 녹음시키지 않는다", () => {
  for (const l of BLOCKS.flatMap((pool) => pool.flatMap(textOf))) {
    assert.doesNotMatch(l, /(송금|이체|입금|계좌|돈|비밀번호|인증번호|카드번호|보내 ?줘|보내 ?줄)/, l);
    assert.doesNotMatch(l, /[0-9]/, l);
  }
});
