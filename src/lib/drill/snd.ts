// 화면 소리(UX D-179) — 확정된 23개. 시안과 같은 뜻의 API다: `snd(이름, { at })` · `sndStop()` · `sndOn()` · `sndSet()`.
//
// - 앞 소리를 끊지 않고 겹친다. 매번 높낮이를 ±3% 다르게 한다. 멈추는 것은 `sndStop`(장면을 건너뛸 때)뿐이다.
// - 소리 파일(약 190KB)은 처음 누를 때 받는다 — 첫 화면 용량에 들어가지 않는다. 브라우저가 막거나 못 받으면 조용히 넘어간다.
// ⛔ 내지 않는 자리는 여기서 막는다: 통화 · 대화 화면과 `/clone/wait`은 주소로(`isSndBlocked` — 예약한 소리도 **울리는 순간** 다시 본다),
//    녹음하는 동안과 받는 분의 목소리 준비 대기처럼 주소로 알 수 없는 자리는 그 화면이 `sndMute(true)`로.
// ⛔ 통화 오디오(`primeCallAudio`)와 섞이지 않는다 — 훈련 화면에 들어가면 template.tsx가 `sndQuiet()`로 이 오디오를 닫는다.
import { isTrainingSurfacePath } from "../motion/routeMotion.ts";

export const SND_NAMES = [
  "again", "back", "bar", "door", "fail", "good", "hang", "lamp", "level1", "level2", "level3", "msg",
  "next", "out", "pass", "pick", "ready", "rec", "recend", "ring", "run", "tap", "turn",
] as const;
export type SndName = (typeof SND_NAMES)[number];

/** 소리를 내지 않는 주소 — 통화 · 채팅 · 메신저 훈련 화면과 목소리 복제 대기. */
export function isSndBlocked(pathname: string): boolean {
  return isTrainingSurfacePath(pathname) || /^\/clone\/wait\/?$/.test(pathname);
}

const KEY = "fv.snd.v1";
const listeners = new Set<() => void>();
let on: boolean | undefined;
let muted = false;
let called = 0;
let era = 0; // sndStop을 부를 때마다 오른다 — 파일을 기다리던 소리가 멈춘 뒤에 울리지 않게
let context: AudioContext | undefined;
let data: Promise<Record<string, string>> | undefined;
const buffers: Partial<Record<SndName, Promise<AudioBuffer>>> = {};
const timers = new Set<number>();
const live = new Set<GainNode>();

/** 소리를 켜 두었나 — 이 기기에 저장한다(기본 켜짐). */
export function sndOn(): boolean {
  if (on === undefined) {
    try {
      on = localStorage.getItem(KEY) !== "off";
    } catch {
      on = true;
    }
  }
  return on;
}

export function sndSet(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(KEY, next ? "on" : "off");
  } catch {
    // 저장이 막힌 브라우저 — 이 탭에서만 유지한다.
  }
  if (next) snd("tap");
  else sndQuiet();
  listeners.forEach((l) => l());
}

export function sndSubscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const allowed = () => typeof window !== "undefined" && sndOn() && !muted && !isSndBlocked(location.pathname);

/** 누르기 직전에 파일을 받아 둔다(실패하면 다음 누름에 다시). */
export function sndWarm(): void {
  if (!allowed()) return;
  data ??= import("../../assets/drill/snd.json").then(
    (m) => m.default,
    () => {
      data = undefined;
      return {};
    },
  );
}

/** 소리 장치를 미리 만든다(소리는 나지 않는다) — 처음 누른 순간에 만들면 그동안(0.1 ~ 0.3초) 화면이 멎어 장면이 늦게 시작한다. */
export function sndOpen(): void {
  if (!allowed()) return;
  try {
    context ??= new AudioContext();
  } catch {
    // 못 만들면 누를 때 다시 해 본다.
  }
}

/** 누른 그 순간에 깨운다(iOS는 누름 밖에서 깨우지 못한다). 못 열면 false. */
function wake(): boolean {
  if (!allowed()) return false;
  sndWarm();
  try {
    context ??= new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

async function start(name: SndName): Promise<void> {
  if (!allowed() || !context || !data) return;
  const ctx = context;
  const mine = era;
  // 사용자 동작 없이 부르면 resume이 끝나지 않는다 — 나중에 뒤늦게 울리지 않게 기다리는 시간을 정해 둔다.
  if (ctx.state !== "running") await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  const source64 = (await data)[name];
  if (!source64) return;
  const buffer = await (buffers[name] ??= ctx.decodeAudioData(Uint8Array.from(atob(source64), (c) => c.charCodeAt(0)).buffer));
  if (mine !== era || !allowed() || ctx !== context || ctx.state !== "running") return;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 0.97 + Math.random() * 0.06;
  source.connect(gain).connect(ctx.destination);
  source.onended = () => live.delete(gain);
  live.add(gain);
  source.start();
}

/** 소리 하나. `at` = 지금부터 몇 ms 뒤(장면의 시각). */
export function snd(name: SndName, { at = 0 }: { at?: number } = {}): void {
  called++;
  if (!wake()) return;
  const timer = window.setTimeout(() => {
    timers.delete(timer);
    start(name).catch(() => {});
  }, at);
  timers.add(timer);
}

/** 예약한 소리를 지우고 나는 소리를 짧게 줄인다 — 장면을 건너뛰거나 멈출 때. */
export function sndStop(): void {
  era++;
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  live.forEach((g) => g.gain.setTargetAtTime(0, g.context.currentTime, 0.02));
  live.clear();
}

/** 멈추고 오디오 장치도 놓는다(통화 · 녹음과 섞이지 않게). 다음 `snd`가 다시 연다. */
export function sndQuiet(): void {
  sndStop();
  void context?.close().catch(() => {});
  context = undefined;
}

/** 녹음하는 동안 · 목소리 준비를 기다리는 동안 — 그 화면이 켜고, 끝나거나 떠날 때 끈다. */
export function sndMute(next: boolean): void {
  muted = next;
  if (next) sndQuiet();
}

/** 화면이 따로 소리를 부르지 않은 누름에만 기본 소리(뒤로 · 고르기 · 누름). `Drill`이 부른다. */
export function sndTap(target: Element): void {
  const hit = target.closest("a, button, input[type=checkbox], input[type=radio]");
  if (!hit) return;
  wake();
  const before = called;
  // 화면의 onClick이 먼저 부를 기회를 준 뒤에 본다.
  window.setTimeout(() => {
    if (called === before) snd(hit.matches(".back") ? "back" : hit.matches("input") ? "pick" : "tap");
  }, 0);
}
