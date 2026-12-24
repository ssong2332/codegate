// 상황별 말 속도 — 요청의 종류 이름만 받는다(속도 숫자는 서버). 실 키 · 네트워크 0.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { sealGsvToken } from "../gsvToken";
import { handleSpeechRequest, resetSpeechUsage, type SpeechDeps } from "../speechTts";

const KEY = randomBytes(32).toString("base64");
const NOW = 1_800_000_000_000;
const token = sealGsvToken({ kind: "tts", exp: Math.floor(NOW / 1000) + 600, jti: "t1", voice: "ko-KR-Chirp3-HD-Orus", rate: 1, charBudget: 500, banned: [] }, KEY);

async function rateOf(extra: Record<string, unknown>, turn = false): Promise<number[]> {
  const rates: number[] = [];
  const deps: SpeechDeps = {
    key: KEY,
    nowMs: () => NOW,
    async *synth(_v, rate) {
      rates.push(rate);
      yield Buffer.from("x");
    },
    ...(turn
      ? {
          turnIdleMs: 10,
          async *synthTurn(_v: string, rate: number) {
            rates.push(rate);
            yield Buffer.from("x");
          },
        }
      : {}),
  };
  await handleSpeechRequest(deps, { token, text: "네.", ...(turn ? { turn: "a" } : {}), ...extra }, new AbortController().signal, { head: () => {}, write: () => {}, end: () => {} });
  return rates;
}

test("[말 속도] angry 1.12 · slow 0.86 · 그 밖 · 부재 = 토큰 값(1.0) · 턴 스트림도 같다", async () => {
  resetSpeechUsage();
  for (const turn of [false, true]) {
    assert.deepEqual(await rateOf({ tone: "angry" }, turn), [1.12]);
    assert.deepEqual(await rateOf({ tone: "slow" }, turn), [0.86]);
    assert.deepEqual(await rateOf({}, turn), [1]);
    for (const tone of [2, "fast", "1.5", "__proto__", "constructor", null, { rate: 3 }]) assert.deepEqual(await rateOf({ tone, rate: 3 }, turn), [1], String(tone));
  }
});
