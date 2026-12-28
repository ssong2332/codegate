"use client";

// 목소리 녹음의 화면 조각(UX D-178) — 대본 한 장 · 1분 줄 · 녹음 중 · 다시 듣기 · 막힌 때. 판단(게이트 · 녹음 · 올리기)은 page.tsx에 있다.
// 확정 원본 `record.html`의 장면을 그대로 옮겼다. 움직이는 것은 ref로만 그리고, 떠날 때 모두 걷는다.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { Door } from "@/components/ui/drill/art";
import { DrillBar, Wait } from "@/components/ui/drill/parts";
import { easeOf } from "@/lib/drill/ease";
import { sndMute } from "@/lib/drill/snd";
import { MAX_RECORDING_SECONDS, MIN_RECORDING_SECONDS } from "@/lib/recording";
import { createSheet, type Sheet } from "./sheet";
import { TONE } from "./tone";
import { DT, flow, minute, shown, wavPeaks, type Peak } from "./wave";

export type ScriptLine = { cue: string; text: string };
/** 이번 녹음의 파형과 문장을 넘긴 시각(초) — 화면에만 쓰고 저장 · 전송하지 않는다. */
export type Take = { peaks: Peak[]; turns: number[] };

export const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const isCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const grow = (z: number) => (1 + Math.max(-0.2, Math.min(0.5, (z - 1) * 0.55))).toFixed(2);

/** 녹음 전 미리보기 — 화면에 다 들어가면 펼쳐 두고, 넘치는 휴대폰에서는 접어 둔다(녹음 중에는 한 문장씩 크게 나온다). */
export function ScriptPreview({ lines }: { lines: readonly ScriptLine[] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const sheet = useRef<Sheet | null>(null);
  useEffect(() => {
    if (window.innerWidth < 900 && document.documentElement.scrollHeight > window.innerHeight) box.current!.open = false;
  }, []);
  return (
    <details className="fold script" open ref={box} onToggle={() => box.current?.open && sheet.current?.size()}>
      <summary className="row">
        <span>읽을 문장 {lines.length}개 미리 보기</span>
      </summary>
      <Script lines={lines} ref={sheet} />
    </details>
  );
}

/** 대본 한 장. 읽을 줄 표시와 크기는 `sheet.ts`가 붙인다(className을 React가 쓰지 않는다). */
export function Script({ lines, live = false, ref }: { lines: readonly ScriptLine[]; live?: boolean; ref?: Ref<Sheet | null> }) {
  const listRef = useRef<HTMLOListElement>(null);
  const sheetRef = useRef<Sheet | null>(null);
  useLayoutEffect(() => {
    if (!listRef.current) return;
    const sheet = createSheet(listRef.current, live);
    sheetRef.current = sheet;
    sheet.mark(live ? 0 : -1);
    sheet.size();
    return () => sheet.dispose();
  }, [live]);
  useImperativeHandle<Sheet | null, Sheet | null>(ref, () => sheetRef.current, []);
  return (
    <ol className="sheet" ref={listRef} aria-label={`1분 대본, 모두 ${lines.length}문장`}>
      {lines.map((line, i) => (
        <li key={line.cue}>
          <span className="cue">({line.cue})</span>
          <span className="t">
            {TONE[i].map(([size, words, weight = 800]) => (
              <span key={words} style={{ "--z": grow(size), "--w": weight } as CSSProperties}>
                {words}{" "}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 1분 한 줄 — 20초와 1분의 문이 때가 되면 열린다. */
function Minute({ canvas, seconds, children }: { canvas: RefObject<HTMLCanvasElement | null>; seconds: number; children?: ReactNode }) {
  return (
    <div className="min">
      <canvas ref={canvas} aria-hidden="true" />
      {[MIN_RECORDING_SECONDS, MAX_RECORDING_SECONDS].map((at, i) => {
        const open = seconds >= at;
        return (
          <span key={at} className={`door d${i + 1} ${open ? "open" : ""}`} aria-hidden="true">
            <Door color="currentColor" open={open} preserveAspectRatio="xMidYMax meet" />
          </span>
        );
      })}
      <span className="lb a">최소 {MIN_RECORDING_SECONDS}초</span>
      <span className="lb b">1분</span>
      {children}
    </div>
  );
}

export function EmptyMinute() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => minute(canvas.current, [], 0);
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);
  return <Minute canvas={canvas} seconds={0} />;
}

/** 녹음 중 — 문장은 사람이 넘긴다. 시작 소리가 나는 동안(lead)과 마이크를 여는 동안에는 넘기지 못한다. */
export function Live({
  lines,
  phase,
  seconds,
  readLevel,
  takeRef,
  onStop,
  onCancel,
}: {
  lines: readonly ScriptLine[];
  phase: "lead" | "asking" | "recording";
  seconds: number;
  readLevel: () => Peak | null;
  takeRef: RefObject<Take>;
  onStop: () => void;
  onCancel: () => void;
}) {
  const [line, setLine] = useState(0);
  const [askingLong, setAskingLong] = useState(false);
  const sheet = useRef<Sheet>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLCanvasElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const now = useRef(0);
  const recording = phase === "recording";
  const last = line === lines.length - 1;

  // 첫 문장이 그 자리에서 커진다 · 누르던 단추가 사라졌으니 초점을 다음 단추로.
  useEffect(() => {
    go.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    flow(wave.current, [], 0);
    minute(bar.current, [], 0);
    const first = document.querySelector(".s-record .live .sheet .on");
    if (!first || isCalm()) return;
    const animation = first.animate([{ transform: "scale(.55)", opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 620, easing: easeOf(first, "settle") });
    return () => animation.cancel();
  }, []);

  // 허락 창이 뜬 사람에게만 알린다 — 이미 허락한 사람은 눈 깜짝할 새 지나간다.
  useEffect(() => {
    if (phase !== "asking") return;
    const timer = window.setTimeout(() => setAskingLong(true), 400);
    return () => {
      window.clearTimeout(timer);
      setAskingLong(false);
    };
  }, [phase]);

  useEffect(() => {
    if (!recording) return;
    const t0 = performance.now(), calm = isCalm(), current: Take = { peaks: [], turns: [0] };
    takeRef.current = current;
    let frame = 0, drawn = -1;
    const step = () => {
      const t = Math.min(MAX_RECORDING_SECONDS, (performance.now() - t0) / 1000), second = Math.floor(t);
      now.current = t;
      const level = readLevel();
      if (level) current.peaks[Math.floor(t / DT)] = [shown(level[0]), shown(level[1])];
      // 프레임이 표본(0.03초)보다 드문 기기 — 바로 앞 빈칸 하나까지만 잇는다.
      const k = Math.floor(t / DT);
      if (level && !current.peaks[k - 1] && current.peaks[k - 2]) current.peaks[k - 1] = current.peaks[k];
      if (!calm || second !== drawn) {
        drawn = second;
        flow(wave.current, current.peaks, t);
        minute(bar.current, current.peaks, t);
      }
      frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [recording, readLevel, takeRef]);

  const next = () => {
    if (!recording) return;
    if (last) return onStop();
    takeRef.current.turns[line + 1] = now.current;
    setLine(line + 1);
    sheet.current?.turn(line + 1);
  };

  return (
    <main className="live">
      <div className="two">
        <div className="wrap shw">
          <Script lines={lines} live ref={sheet} />
        </div>
        <div className="wrap panel">
          <div className="wave">
            <canvas ref={wave} aria-hidden="true" />
            <p className="time">
              <b className="clock">
                <span className="sr">녹음한 시간 </span>
                {mmss(recording ? seconds : 0)}
              </b>
              <span>
                {!recording
                  ? "곧 시작합니다"
                  : seconds < MIN_RECORDING_SECONDS
                    ? `최소까지 ${MIN_RECORDING_SECONDS - seconds}초`
                    : `남은 ${mmss(Math.max(0, MAX_RECORDING_SECONDS - seconds))}`}
              </span>
            </p>
          </div>
          <Minute canvas={bar} seconds={recording ? seconds : 0} />
        </div>
      </div>
      <div className="wrap acts">
        <button type="button" className="txt" onClick={recording ? onStop : onCancel} disabled={phase === "asking"}>
          여기서 멈추기
        </button>
        {askingLong ? (
          <button type="button" className="go" aria-disabled="true">
            <span role="status">마이크 권한을 요청하는 중입니다</span>
            <Wait />
          </button>
        ) : (
          <button type="button" ref={go} className={`go ${last ? "" : "down"}`} onClick={next}>
            <span>{last ? "녹음 마치기" : "다음 문장"}</span>
          </button>
        )}
      </div>
    </main>
  );
}

const PLAY = "M7 3l16 10L7 23z";
const PAUSE = "M6 4h5v18H6zM15 4h5v18h-5z";

/** 다시 듣기 — 같은 대본과 같은 파형. 올린 파일에는 문장을 넘긴 시각이 없어 대본을 두지 않는다. */
export function After({
  lines,
  url,
  seconds,
  file = null,
  takeRef,
  title,
  lede,
  error,
  onBack,
  children,
}: {
  lines: readonly ScriptLine[];
  url: string;
  seconds: number;
  /** 올린 파일의 WAV(직접 녹음이면 null). */
  file?: Blob | null;
  takeRef: RefObject<Take>;
  title: string;
  lede: string;
  error: string | null;
  onBack: () => void;
  children: ReactNode;
}) {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const sheet = useRef<Sheet>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLCanvasElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => sheet.current?.size(), [error]);

  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    const listener = new AbortController();
    let peaks: readonly Peak[] = file ? [] : takeRef.current.peaks;
    let frame = 0, cue = -2, gone = false;
    // 브라우저 녹음 파일은 길이를 모른 채 열린다(Infinity) — 끝까지 한 번 옮겨 길이를 알아낸 뒤 처음으로 돌린다. 안 하면 자리를 못 옮긴다.
    let measuring = false;
    const draw = () => {
      const p = measuring ? 0 : Math.min(seconds, player.currentTime), started = !measuring && (!player.paused || p > 0);
      flow(wave.current, peaks, p, { end: seconds, head: started ? 0.5 : 0 });
      minute(bar.current, peaks, seconds, started ? p : null);
      if (clock.current) clock.current.textContent = mmss(p);
      if (seek.current) seek.current.value = String(p);
      const at = started && !file ? takeRef.current.turns.filter((x) => x <= p + 0.05).length - 1 : -1;
      if (at !== cue) {
        cue = at;
        sheet.current?.mark(at);
      }
    };
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    const on = (type: string, run: () => void) => player.addEventListener(type, run, { signal: listener.signal });
    on("play", () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      loop();
    });
    const rest = () => {
      setPlaying(false);
      sndMute(false);
      cancelAnimationFrame(frame);
      draw();
    };
    on("pause", rest);
    on("ended", rest);
    on("seeked", () => {
      if (measuring && player.currentTime > 0) player.currentTime = 0;
      else measuring = false;
      draw();
    });
    const measure = () => {
      if (player.duration !== Infinity) return;
      measuring = true;
      player.currentTime = 1e7;
    };
    if (player.readyState >= 1) measure();
    else on("loadedmetadata", measure);
    window.addEventListener("resize", draw, { signal: listener.signal });
    draw();
    if (file) {
      wavPeaks(file).then(
        (found) => {
          if (gone) return;
          peaks = found;
          draw();
        },
        () => {},
      );
    }
    return () => {
      gone = true;
      listener.abort();
      cancelAnimationFrame(frame);
      player.pause();
      sndMute(false);
    };
  }, [url, seconds, file, takeRef]);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) return player.pause();
    // 누르는 소리가 내 목소리 첫머리를 덮지 않게 — 멈추거나 끝나면 푼다.
    sndMute(true);
    player.play().catch(() => sndMute(false));
  };

  return (
    <main className={`after ${file ? "f" : ""}`}>
      <DrillBar onBack={onBack}>
        <b>목소리 녹음</b>
      </DrillBar>
      <div className="two">
        <div className="wrap top">
          <h1 className="h2" ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <p className="lede">{lede}</p>
        </div>
        {file ? (
          <div className="grow" />
        ) : (
          <div className="wrap shw">
            <Script lines={lines} ref={sheet} />
          </div>
        )}
        <div className="wrap panel">
          <audio ref={audio} src={url} preload="auto" />
          <div className="wave">
            <button type="button" onClick={toggle} aria-label={playing ? "잠깐 멈추기" : "다시 듣기"}>
              <svg width="26" height="26" viewBox="0 0 26 26" fill="currentColor" aria-hidden="true">
                <path d={playing ? PAUSE : PLAY} />
              </svg>
            </button>
            <canvas ref={wave} aria-hidden="true" />
            <p className="time">
              <span className="clock" ref={clock} /> / {mmss(seconds)}
            </p>
          </div>
          <Minute canvas={bar} seconds={seconds}>
            <input
              className="seek"
              ref={seek}
              type="range"
              min={0}
              max={seconds}
              step={1}
              defaultValue={0}
              aria-label="다시 듣기 위치"
              onChange={(event) => {
                if (audio.current) audio.current.currentTime = Number(event.target.value);
              }}
            />
          </Minute>
          {error && (
            <p role="alert" className="err" style={{ marginTop: 14 }}>
              <span>{error}</span>
            </p>
          )}
        </div>
      </div>
      <div className="grow" />
      <div className="wrap acts">{children}</div>
    </main>
  );
}

/** 막힌 때 — 닫힌 문. 단추는 자식으로. `text`의 첫 문장이 제목이 된다(`title`을 주면 통째로 본문). */
export function Broken({ title, text, onBack, children }: { title?: string; text: string; onBack: () => void; children?: ReactNode }) {
  const cut = title ? 0 : text.indexOf(". ") + 1 || text.length;
  const body = text.slice(cut).trim();
  return (
    <main className="full">
      <DrillBar onBack={onBack}>
        <b>목소리 녹음</b>
      </DrillBar>
      <div className="state bad" role="alert">
        <Door color="#0B2A1C" />
        <h1 className="h2">{title ?? text.slice(0, cut)}</h1>
        {body && <p>{body}</p>}
        {children}
      </div>
    </main>
  );
}
