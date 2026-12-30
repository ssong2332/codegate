// 통화 소리가 나오는 자리(수화부 ↔ 하단 스피커)를 실제로 바꾼다 — 안드로이드 크롬 전용(docs/Architecture.md §74.2 ①-A 정정).
//
// 안드로이드 크롬은 출력 장치를 고르는 API가 없지만, **마이크 장치**를 고르면 '통화' 용도의 입출력이 함께 그 장치로 간다
// (Chromium `audio_manager_android.cc` `MakeLowLatencyInputStream` → `SetCommunicationDevice`). 마이크 목록의 이름은 코드에 박힌 영어다
// (`CommunicationDeviceSelector.java` `DEVICE_NAMES`). 고른 장치는 다른 마이크가 열려 있는 동안 유지되므로, 잠깐 열었다 닫으면 된다.
//
// | # | If | Then |
// |---|---|---|
// | R1 | 목록에 수화부가 없다(PC · 아이폰 · 태블릿) | `none` — 종전 음량 전환만 |
// | R2 | 스피커 모드 | "Speakerphone" — `speaker`(이 통화에서 아직 수화부로 간 적이 없으면 수화부를 거친다) |
// | R3 | 통화 모드 · 이어폰이나 블루투스가 있다 | 그 이어폰을 직접 연다 — `headset`. 기본 장치로 열면 크롬이 이미 열린 통화 마이크(기본 장치)를 다시 써서 자리가 안 바뀐다 |
// | R4 | 통화 모드 · 그 밖 | "Headset earpiece" — `earpiece` |
// | R5 | 마이크 열기 실패 | `failed` — 종전 음량 전환만 |
// 볼륨 키도 이것으로 먹는다: 장치가 **실제로 바뀔 때** 크롬이 출력 스트림을 '통화' 용도로 다시 만든다. 그 전에는 마이크 뒤에 만든 컨텍스트도
// '미디어'로 남았다. 실기(2026-12-30 · 갤럭시 S25 울트라 · 크롬 159 · `dumpsys audio`, 앱 밖 시험 페이지): 전환 없음 10/10 '미디어' ·
// 수화부로 전환 5/5 '통화' · 처음부터 스피커만 2/2 '미디어' · 수화부 → 스피커 2/2 '통화'. 그래서 R2가 수화부를 거친다.
// 되돌리기 · A/B = `?callroute=0`. 진단 = `out.route`.
//
// ⚠️ 이 파일은 잎 모듈이다(import 0) — node:test에서 직접 단위 테스트한다.

export type CallRouteResult = "earpiece" | "speaker" | "headset" | "none" | "failed";

const EARPIECE = "Headset earpiece";
const SPEAKERPHONE = "Speakerphone";
/** 크롬이 기본 장치를 고르는 순서(`selectDefaultDevice`). */
const HEADSETS = ["Wired headset", "USB audio", "Bluetooth headset"];

type DeviceView = { kind: string; label: string; deviceId: string };
type RouteDevices = {
  enumerateDevices: () => Promise<ReadonlyArray<DeviceView>>;
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<{ getTracks: () => ReadonlyArray<{ stop: () => void }> }>;
};

/** `callroute=0`이면 끈다. 기본 = 켬. */
export function readCallRouteFlag(search: string): boolean {
  try {
    return new URLSearchParams(search).get("callroute") !== "0";
  } catch {
    return true;
  }
}

/** 위 표 R1 ~ R4. */
export function pickRouteDevice(
  devices: ReadonlyArray<DeviceView>,
  speaker: boolean,
): { deviceId: string; result: CallRouteResult } | null {
  const inputs = devices.filter((d) => d.kind === "audioinput");
  const earpiece = inputs.find((d) => d.label === EARPIECE);
  if (!earpiece) return null;
  const headset = HEADSETS.map((label) => inputs.find((d) => d.label === label)).find(Boolean);
  const target = speaker ? inputs.find((d) => d.label === SPEAKERPHONE) : (headset ?? earpiece);
  return target ? { deviceId: target.deviceId, result: speaker ? "speaker" : headset ? "headset" : "earpiece" } : null;
}

/**
 * 전환 요청을 한 줄로 세운다. 빠르게 여러 번 눌러도 마지막 요청이 마지막에 적용되고, 밀린 요청은 건너뛴다(`null`).
 * `audio` = 통화 마이크와 같은 제약(에코 제거가 꺼진 채 열면 통화 모드가 아니다).
 */
export function createCallRouter(media: RouteDevices, audio: MediaTrackConstraints) {
  let latest = 0;
  let movedToEarpiece = false;
  const open = async (deviceId: string) => {
    const stream = await media.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } });
    stream.getTracks().forEach((track) => track.stop());
  };
  let tail: Promise<unknown> = Promise.resolve();
  return (speaker: boolean): Promise<CallRouteResult | null> => {
    const id = ++latest;
    const run = tail.then(async (): Promise<CallRouteResult | null> => {
      if (id !== latest) return null;
      try {
        const devices = await media.enumerateDevices();
        const target = pickRouteDevice(devices, speaker);
        if (!target) return "none";
        if (speaker && !movedToEarpiece) {
          await open(devices.find((d) => d.label === EARPIECE)!.deviceId);
          movedToEarpiece = true;
        }
        await open(target.deviceId);
        if (target.result === "earpiece") movedToEarpiece = true;
        return id === latest ? target.result : null;
      } catch {
        return id === latest ? "failed" : null;
      }
    });
    tail = run;
    return run;
  };
}
