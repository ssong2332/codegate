import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createCallRouter, pickRouteDevice, readCallRouteFlag } from "./callRoute.ts";
import { liveStageFor, trimGainFor } from "./outputGain.ts";

const mic = (label: string, deviceId = label) => ({ kind: "audioinput", label, deviceId });
const PHONE = [mic("Default", "default"), mic("Speakerphone"), mic("Headset earpiece")];

test("R1~R4 — 수화부가 있을 때만 실제로 옮기고, 이어폰이 있으면 통화 모드는 그 이어폰이다", () => {
  assert.equal(pickRouteDevice([mic("Default", "default"), mic("Realtek Mic")], false), null);
  assert.equal(pickRouteDevice([mic("", "")], true), null, "권한 전에는 이름이 비어 있다");
  assert.deepEqual(pickRouteDevice(PHONE, true), { deviceId: "Speakerphone", result: "speaker" });
  assert.deepEqual(pickRouteDevice(PHONE, false), { deviceId: "Headset earpiece", result: "earpiece" });
  for (const label of ["Wired headset", "USB audio", "Bluetooth headset"])
    assert.deepEqual(pickRouteDevice([...PHONE, mic(label)], false), { deviceId: label, result: "headset" }, "기본 장치로 열면 스피커에서 안 돌아온다");
  assert.equal(pickRouteDevice([...PHONE, mic("Bluetooth headset"), mic("USB audio")], false)?.deviceId, "USB audio", "크롬의 기본 순서");
  assert.deepEqual(pickRouteDevice([...PHONE, mic("Bluetooth headset")], true), { deviceId: "Speakerphone", result: "speaker" });
});

test("전환용 마이크는 바로 닫고, 연달아 누르면 마지막 요청만 적용한다", async () => {
  const opened: unknown[] = [];
  let stopped = 0;
  const route = createCallRouter(
    {
      enumerateDevices: async () => PHONE,
      getUserMedia: async (c) => {
        opened.push((c.audio as MediaTrackConstraints).deviceId);
        return { getTracks: () => [{ stop: () => (stopped += 1) }] };
      },
    },
    { echoCancellation: true },
  );
  const results = await Promise.all([route(true), route(false), route(true)]);
  assert.deepEqual(results, [null, null, "speaker"]);
  assert.deepEqual(opened, [{ exact: "Headset earpiece" }, { exact: "Speakerphone" }], "처음부터 스피커면 수화부를 거쳐야 '통화' 스트림이 된다");
  assert.equal(stopped, 2);
  await route(false);
  await route(true);
  assert.deepEqual(opened.slice(2), [{ exact: "Headset earpiece" }, { exact: "Speakerphone" }], "그 뒤에는 바로 옮긴다");
});

test("R5 — 실패해도 던지지 않고, 다음 전환은 계속 된다", async () => {
  let fail = true;
  const route = createCallRouter(
    {
      enumerateDevices: async () => PHONE,
      getUserMedia: async () => {
        if (fail) throw new Error("NotReadableError");
        return { getTracks: () => [] };
      },
    },
    {},
  );
  assert.equal(await route(false), "failed");
  fail = false;
  assert.equal(await route(false), "earpiece");
});

test("실제로 옮겨졌으면 압축 · 증폭 · '통화' 감쇠를 쓰지 않는다 — 안 옮겨졌으면 종전 그대로", () => {
  assert.deepEqual(liveStageFor(1, true), { gain: 1, compressorRatio: 1, makeup: 1, untrimmed: true });
  assert.deepEqual(liveStageFor(0.6, true), { gain: 0.6, compressorRatio: 1, makeup: 1, untrimmed: true });
  assert.equal(trimGainFor(liveStageFor(0.6, true), 0.35), 1);
  assert.equal(trimGainFor(liveStageFor(0.6), 0.35), 0.35);
  assert.equal(liveStageFor(1).makeup, 2.5);
  // 아이폰 · PC: 자리는 안 바뀌지만 통화 모드가 감쇠돼 있으면 스피커 모드는 증폭 없이 감쇠만 푼다.
  assert.deepEqual(liveStageFor(1, false, false), { gain: 1, compressorRatio: 1, makeup: 1, untrimmed: true });
  assert.equal(trimGainFor(liveStageFor(0.6, false, false), 0.35), 0.35);
});

test("`callroute=0`만 끈다", () => {
  assert.equal(readCallRouteFlag(""), true);
  assert.equal(readCallRouteFlag("?callroute=0"), false);
});

test("배선 — 마이크가 열린 뒤 · 버튼 · 마이크 재획득 · 장치 변경 때 옮긴다", () => {
  const src = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8");
  assert.ok(src.includes("requestRouteRef.current = requestRoute;"));
  assert.ok(src.includes("requestRouteRef.current?.();"));
  assert.ok(src.includes(".finally(requestRoute);"), "기본 제약으로 다시 열면 크롬이 하단 스피커로 되돌린다");
  assert.ok(src.includes('addEventListener?.("devicechange", requestRoute)'));
  assert.ok(src.includes('removeEventListener?.("devicechange", requestRoute)'));
});
