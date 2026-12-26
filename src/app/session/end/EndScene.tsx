"use client";

// 훈련 종료의 그림(UX D-178) — 확정 원본 `end.html`의 장면을 그대로 옮겼다. React는 자리만 그리고, 움직임은 아래 effect가 DOM으로 돌린다.
//   ① 들어오는 장면: 끝난 통화가 떠 있다 → 문이 무겁게 열린다 → 문틀과 건물 그늘을 지나 → 문 안에서부터 보이던 그 자리로 간다.
//      누르거나 아무 키나 치면 덮개를 떼기만 한다(끝 모습이 이미 밑에 있다). 번호를 모르거나 움직임을 줄이면 이 장면이 없다.
//   ② 쉬는 사람: 숨 · 고개. "그림 멈추기"로 멈춘다. 안 보이거나 탭이 숨으면 돌지 않는다.
// ⛔ 덮개는 보이기만 가린다 — 제목 · 고지는 이미 DOM에 있고 초점도 제목에 있다(UX-007 "고지 메시지는 항상 먼저").
// ⛔ 지인이 보낸 훈련이면 번호 · 시간을 보이지 않는다(AC-040). 못 읽어도 "훈련 종료"만 남는다(지어내지 않는다).
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { scenarios } from "@/content/scenarios";
import { formatClock } from "@/lib/design/e2Layout";
import { chatEndedNotice } from "@/lib/messenger/chatPresentation";
import { peekPendingCallDiag } from "@/lib/realtime/callDiagSummary";
import { isSessionAnswered, peekPendingEndReason, readAnsweredElapsedMs } from "@/lib/recording";
import { snd, sndStop, type SndName } from "@/lib/drill/snd";
import { TURN_DEG as DEG, TURN_SRC, TURN_STEP_MS as STEP } from "@/components/ui/drill/doorTurn";
import { Pic } from "@/components/ui/drill/parts";
import endBare from "@/assets/drill/end-bare.webp";
import endHead from "@/assets/drill/end-head.webp";
import endOut from "@/assets/drill/end-out.webp";
import endRail from "@/assets/drill/end-rail.webp";
import rest0 from "@/assets/drill/end-rest0.webp";
import rest1 from "@/assets/drill/end-rest1.webp";
import rest2 from "@/assets/drill/end-rest2.webp";
import rest3 from "@/assets/drill/end-rest3.webp";
import rest4 from "@/assets/drill/end-rest4.webp";
import endYard from "@/assets/drill/end-yard.webp";
import doorShut from "@/assets/drill/rewind-door0.webp";

/** 방금 끝난 것 — `who` 번호나 대화방 이름 · `how` 어떻게 끝났나. */
type Ended = { who: string; how: string; call: boolean };

/** 받기부터 지금까지(초). 참가자가 끊자마자 앱 안에서 넘어온 실시간 통화만 — 상대가 끊어 안내에 머물렀거나 새로고침했으면 그동안이 섞이므로 모른다고 한다. */
function readCallSeconds(sessionId: string): number | null {
  const navigation = performance.getEntriesByType("navigation")[0];
  if (navigation && new URL(navigation.name).pathname.startsWith("/session/end")) return null;
  if (peekPendingEndReason(sessionId) !== "user_ended" || peekPendingCallDiag(sessionId)?.mode !== "realtime") return null;
  const elapsed = readAnsweredElapsedMs(sessionId);
  return elapsed === undefined ? null : Math.floor(elapsed / 1000);
}

/** 표지판에 적을 것 — 세션 문서와 시나리오 자료에 있는 값만. 모르면 null. */
async function readEnded(sessionId: string, seconds: number | null): Promise<Ended | null> {
  const answered = isSessionAnswered(sessionId); // 끝나면 지워지는 값이라 기다리기 전에 읽는다
  try {
    const data = (await getDoc(doc(db, "sessions", sessionId))).data();
    const scenario = scenarios[data?.scenarioId as string];
    // 문자로 시작했거나 통화가 이어진 훈련은 마지막 번호가 시나리오 번호와 다를 수 있다 — 짐작해 적지 않는다.
    if (!data || !scenario || data.challengeId || data.startSurface === "sms" || data.relay?.legIndex > 0) return null;
    if (data.channel === "messenger") {
      const who = scenario.surface === "sms" ? scenario.callerLabel : (scenario.chatDisplayName ?? scenario.callerLabel);
      return { who, how: chatEndedNotice(false, scenario.surface ?? "kakao"), call: false }; // 누가 끝냈는지로 가르지 않는다(D-110)
    }
    if (!answered) return null; // 받지 않은 전화를 "통화 종료"라고 하지 않는다
    const who = typeof data.startCallerLabel === "string" ? data.startCallerLabel : scenario.callerLabel;
    return { who, how: seconds === null || data.channelHistory?.length ? "통화 종료" : `통화 종료 ${formatClock(seconds)}`, call: true };
  } catch {
    return null;
  }
}

export default function EndScene({ sessionId }: { sessionId: string | null }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef<HTMLButtonElement>(null);
  const [ended, setEnded] = useState<Ended | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const still = stillRef.current;
    const screen = stage?.closest<HTMLElement>(".drill");
    if (!stage || !still || !screen) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seconds = sessionId ? readCallSeconds(sessionId) : null; // 끝나면 지워지는 값이라 붙자마자 읽는다
    const show = (value: Ended | null) => flushSync(() => setEnded(value));

    if (!sessionId || reduced) {
      let gone = false;
      if (sessionId) void readEnded(sessionId, seconds).then((value) => !gone && show(value));
      const stopRest = reduced ? undefined : restingMan(stage, still);
      stopRest?.start();
      return () => {
        gone = true;
        stopRest?.stop();
      };
    }
    const man = restingMan(stage, still);
    const stopArrive = arrive(screen, stage, readEnded(sessionId, seconds), show, man.start);
    return () => {
      stopArrive();
      man.stop();
    };
  }, [sessionId]);

  return (
    <>
      <button ref={stillRef} type="button" className="still" hidden aria-pressed="false">
        그림 멈추기
      </button>
      <div ref={stageRef} className="stage">
        <div className="world">
          <Pic src={endOut} fetchPriority="high" />
          <canvas className="rest" width="320" height="416" aria-hidden="true" />
          <div className={`board ${ended && ended.how.length > 13 ? "long" : ""}`} role="group" aria-label="방금 끝난 훈련">
            {ended ? (
              <>
                <b>{ended.who}</b>
                <span>{ended.how}</span>
              </>
            ) : (
              <b>훈련 종료</b>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

const image = (src: string) => {
  const m = new Image();
  m.src = src;
  return m;
};

/** 쉬는 사람 — 숨에 따라 어깨가 오르내리는 몸 다섯 장을 섞고, 머리는 한 장을 따로 옮긴다(섞으면 두 겹으로 보인다). 숨은 가쁘다가 가라앉고, 길이와 깊이가 매번 조금씩 다르다. */
function restingMan(stage: HTMLElement, button: HTMLButtonElement): { start: () => void; stop: () => void } {
  const canvas = stage.querySelector<HTMLCanvasElement>(".world > .rest");
  const g = canvas?.getContext("2d");
  if (!canvas || !g) return { start: () => {}, stop: () => {} };
  const bodies = [rest0, rest1, rest2, rest3, rest4].map((s) => image(s.src));
  const head = image(endHead.src);
  const B = bodies.length;
  let dead = false;
  let ready = false;
  let arrived = false;
  let seen = true;
  let paused = false;
  let raf = 0;

  let hb = 0.1;
  let tilt = 0;
  const draw = (b: number, h: number) => {
    const x = b * (B - 1);
    const i = Math.max(0, Math.min(B - 2, x | 0));
    g.globalAlpha = 1;
    g.drawImage(bodies[i], 0, 0);
    g.globalAlpha = Math.max(0, x - i);
    g.drawImage(bodies[i + 1], 0, 0);
    g.globalAlpha = 1;
    const a = ((19 - 7 * h + tilt) * Math.PI) / 180; // 머리는 어깨보다 조금 늦게 따라오고, 목을 축으로 돈다(19도 = 기댄 자세 · tilt = 더 젖힘)
    g.drawImage(head, 5 * hb + 35 - 107 * Math.sin(a), -11 * hb + 101 - 107 * Math.cos(a));
  };
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const sm = (t: number) => t * t * (3 - 2 * t);
  let n = 0, t = 0, b0 = 0.1, look = 0.15, lv = 0, goal = 0.15, next = 9, last = 0, sigh = -1, again = 0.35, amp = 1, sb = 0;
  let cyc = { T: 1, top: 1, low: 0, from: 0.1, t: 0 };
  const breath = () => {
    const calm = Math.min(1, n++ / 5);
    cyc = { T: (2.5 + 2.1 * calm) * rnd(0.88, 1.14), top: (1 - 0.38 * calm) * rnd(0.86, 1), low: rnd(0, 0.1), from: b0, t: 0 };
  };
  breath();
  const tick = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    t += dt;
    cyc.t += dt;
    const a = cyc.t / cyc.T;
    let b = a < 0.38 ? cyc.from + (cyc.top - cyc.from) * sm(a / 0.38) : a < 0.9 ? cyc.top + (cyc.low - cyc.top) * sm((a - 0.38) / 0.52) ** 0.85 : cyc.low;
    if (a >= 1 && sigh < 0) {
      b0 = cyc.low;
      breath();
    }
    // 긴 숨 — 도착하자마자 한 번, 그 뒤 7~13초마다: 크게 들이쉬며 고개를 젖혀 하늘을 보고(1.5초) → 잠깐 머물고 → 길게 내쉬며 앞으로 떨군다 → 제자리
    if (sigh < 0 && t > again) {
      sigh = 0;
      sb = b;
      amp = again < 1 ? 1 : rnd(0.75, 1);
      goal = 0.1;
      next = t + rnd(8, 11);
    }
    if (sigh >= 0) {
      sigh += dt;
      const s = (x: number) => sm(Math.min(1, Math.max(0, x)));
      b = sb + (1 - sb) * s(sigh / 1.5) - s((sigh - 2.3) / 2.5);
      tilt = amp * (20 * s((sigh - 0.1) / 1.4) - 28 * s((sigh - 2.6) / 2.1) + 8 * s((sigh - 5) / 1.6));
      if (sigh > 6.6) {
        sigh = -1;
        tilt = 0;
        again = t + rnd(7, 13);
        b0 = b = 0;
        breath();
      }
    }
    if (t > next) {
      goal = goal > 0.5 ? rnd(0, 0.3) : Math.random() < 0.6 ? rnd(0.75, 1) : rnd(0.1, 0.4);
      next = t + (goal > 0.5 ? rnd(2.2, 4.2) : rnd(4.5, 9));
    }
    lv += ((goal - look) * 5 - lv * 4.4) * dt;
    look = Math.min(1, Math.max(0, look + lv * dt));
    hb += (b - hb) * Math.min(1, dt * 7);
    draw(b, look);
    go();
  };
  const go = () => {
    if (!raf && ready && arrived && seen && !paused && !dead && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const kick = () => {
    last = performance.now();
    go();
  };
  const toggle = () => {
    paused = !paused;
    button.setAttribute("aria-pressed", String(paused));
    button.textContent = paused ? "그림 움직이기" : "그림 멈추기";
    kick();
  };
  const watcher = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    kick();
  });
  Promise.all([head, ...bodies].map((m) => m.decode())).then(
    () => {
      if (dead) return;
      ready = true;
      draw(b0, look);
      button.hidden = false;
      button.addEventListener("click", toggle);
      watcher.observe(canvas);
      document.addEventListener("visibilitychange", kick);
      kick();
    },
    () => {}, // 못 받으면 그림 한 장(멈춘 모습)으로 남는다
  );
  return {
    start: () => {
      arrived = true;
      kick();
    },
    stop: () => {
      dead = true;
      cancelAnimationFrame(raf);
      watcher.disconnect();
      document.removeEventListener("visibilitychange", kick);
      button.removeEventListener("click", toggle);
      button.hidden = true;
      button.textContent = "그림 멈추기";
      button.setAttribute("aria-pressed", "false");
      g.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

// ── 들어오는 장면의 셈: 방(문 앞 8m) · 문짝 · 마당 · 앉은 사람의 벽(문에서 13m)을 카메라 하나로 잇는다. 그림마다 찍은 카메라 값을 알고 있으므로(초점 1200 ·
// 눈높이 1.4) 면마다 다시 투영하면 가까운 것이 먼 것보다 빨리 지나간다.
type V3 = [number, number, number];
type V2 = [number, number];
type Camera = { at: number; f: number; x: number; y: number };
const mul = (A: number[], B: number[]) =>
  A.map((_, i) => {
    const r = (i / 3) | 0;
    const c = i % 3;
    return A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6];
  });
const inv = (m: number[]) => {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, D = d * h - e * g;
  const k = a * A + b * B + c * D;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, D, b * g - a * h, a * e - b * d].map((v) => v / k);
};
const css = (m: number[]) => `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].map((v) => +v.toPrecision(10)).join(",")})`;
const EYE = 1.4;
const FAR = 13;
/** 면(O에서 U · V로 뻗는 평면, m)을 카메라 c(y · 초점 f · 소실점 x,y)로 본 투영. */
const see = (c: Camera, O: V3, U: V3, V: V3) => {
  const p = (q: V3): V3 => [c.f * q[0] + c.x * q[1], c.y * q[1] - c.f * q[2], q[1]];
  const u = p(U), v = p(V), o = p([O[0], O[1] - c.at, O[2] - EYE]);
  return [u[0], v[0], o[0], u[1], v[1], o[1], u[2], v[2], o[2]];
};
const wall = (c: Camera, y: number) => see(c, [0, y, 0], [1, 0, 0], [0, 0, 1]);
const ground = (c: Camera) => see(c, [0, 0, 0], [1, 0, 0], [0, 1, 0]);
// 문의 치수(m) — 그림을 뽑은 모형과 같다
const LAST = DEG.length - 1, LW = 1.29, LR = 0.215, Z0 = 0.01, Z1 = 2.4, T = 0.085, CUT = 30;
const rad = (deg: number) => (deg * Math.PI) / 180;
const leafAt = (i: number, x: number, off: number, z: number): V3 => {
  const t = rad(DEG[i]);
  return [-0.645 + Math.cos(t) * x + Math.sin(t) * off, -0.097 - Math.sin(t) * x + Math.cos(t) * off, z];
};
/** 그림(1240×620) 위의 자리. */
const px = ([x, y, z]: V3): V2 => [800 + (1200 * x) / (8 + y), 256 + (1200 * (EYE - z)) / (8 + y)];
const hull = (points: V3[]): V2[] => {
  const P = points.map(px).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (Q: V2[]) => {
    const o: V2[] = [];
    for (const p of Q) {
      while (o.length > 1) {
        const a = o[o.length - 2], b = o[o.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        o.pop();
      }
      o.push(p);
    }
    return o.slice(0, -1);
  };
  return [...half(P), ...half([...P].reverse())];
};
/** 문짝 둘레 · 누름대 둘레. */
const leafShape = (i: number): V2[][] => {
  const P: V3[] = [];
  const corners: V3[] = [[LW - LR, Z1 - LR, 0], [LR, Z1 - LR, 90], [LR, Z0 + LR, 180], [LW - LR, Z0 + LR, 270]];
  for (const off of [-0.002, T + 0.004])
    for (const [x, z, a] of corners)
      for (let k = 0; k < 9; k++) {
        const t = rad(a + k * 11.25);
        P.push(leafAt(i, x + (LR + 0.001) * Math.cos(t), off, z + (LR + 0.001) * Math.sin(t)));
      }
  const q = i > 14 ? (i > 16 ? 0 : 0.5) : 1;
  const bars = [
    [0.07, LW - 0.07, 0.051, 0.935, 1.105],
    [0.08, 0.18, 0.085, 0.935, 1.105],
    [LW - 0.215, LW - 0.065, 0.105, 0.925, 1.115],
    [0.18, LW - 0.235, 0.114 - 0.034 * q, 0.958, 1.082],
  ].map(([x0, x1, d, z0, z1]) => hull([x0, x1].flatMap((x) => [T, T + d].flatMap((o) => [z0, z1].map((z) => leafAt(i, x, o, z))))));
  return [hull(P), ...bars];
};
/** 문 구멍(앞쪽 모서리). */
const HOLE: V2[] = ([[0.43, 2.185, 0], [-0.43, 2.185, 90], [-0.43, 0.225, 180], [0.43, 0.225, 270]] as V3[]).flatMap(([x, z, a]) =>
  Array.from({ length: 9 }, (_, k) => {
    const t = rad(a + k * 11.25);
    return px([x + 0.17 * Math.cos(t), 0, z + 0.17 * Math.sin(t)]);
  }),
);
/** 망설이듯 출발 → 문턱에서 가장 빠르게 → 가라앉으며 도착(drill.css `--pass`와 같은 곡선). */
const pass = (x: number) => {
  x = Math.min(1, Math.max(0, x));
  let s = x;
  for (let k = 0; k < 9; k++) {
    const u = 1 - s;
    s -= (3 * u * u * s * 0.55 + 3 * u * s * s * 0.12 + s ** 3 - x) / (3 * u * u * 0.55 - 6 * u * s * 0.43 + 3 * s * s * 0.88);
    s = Math.min(1, Math.max(0, s));
  }
  return 3 * (1 - s) * s * s + s ** 3;
};
const HANDSET =
  '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 8.600c-3.900 0-7.500 1-10 2.900-.9.700-1.200 1.900-.8 2.900l.7 1.700c.4.900 1.300 1.300 2.200 1l3-1c.8-.300 1.300-1 1.300-1.800v-1.500c2.300-.6 4.900-.6 7.200 0v1.500c0 .8.500 1.500 1.300 1.800l3 1c.9.300 1.800-.1 2.200-1l.7-1.700c.4-1 .1-2.200-.8-2.900-2.500-1.900-6.100-2.900-10-2.900z"/></svg>';

/** ① 들어오는 장면. 돌려주는 함수는 도중에 떠날 때 부른다(덮개 · 타이머 · 움직임 · 예약한 소리를 걷는다). */
function arrive(screen: HTMLElement, stage: HTMLElement, ended: Promise<Ended | null>, show: (value: Ended | null) => void, arrived: () => void): () => void {
  const box = document.createElement("div");
  box.className = "in";
  box.setAttribute("aria-hidden", "true");
  screen.append(box);
  let done = false; // 장면이 끝났거나 건너뛰었다
  let left = false; // 화면을 떠났다
  let raf = 0;
  const timers = new Set<number>();
  const running: Animation[] = [];
  const nap = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        resolve();
      }, ms);
      timers.add(id);
    });
  const end = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    removeEventListener("keydown", skip);
    box.remove();
    if (!left) arrived();
  };
  function skip() {
    if (!done) sndStop();
    end();
  }
  box.addEventListener("click", skip);
  addEventListener("keydown", skip);

  void (async () => {
    const SHUT = image(doorShut.src), BARE = image(endBare.src), turns = TURN_SRC.map(image);
    const loaded = Promise.all([SHUT, BARE, ...turns, image(endYard.src), image(endRail.src)].map((m) => m.decode()));
    loaded.catch(() => {});
    const limit = nap(1500); // 덮개 아래에 고지가 있다 — 오래 비워 두지 않고 장면을 건너뛴다
    const value = await Promise.race([ended, limit.then(() => null)]);
    if (left) return;
    if (value) show(value);
    else void ended.then((late) => !left && late && show(late)); // 늦게 온 값은 표지판에만 적는다
    if (done || !value) return end();
    const ok = await Promise.race([loaded.then(() => true, () => false), limit.then(() => false)]);
    if (!ok || done || left) return end();
    const picture = stage.querySelector<HTMLImageElement>(".world > img");
    const world = stage.querySelector<HTMLElement>(".world");
    if (!picture || !world) return end();

    const W = innerWidth, H = innerHeight, R = picture.getBoundingClientRect(), st = stage.getBoundingClientRect();
    const u0 = Math.max(Math.min(H / 604, W / 206), W / 876), u1 = R.width / 1240, X0 = W / 2, Y0 = (H - 620 * u0) * 0.4;
    const A: Camera = { at: -8, f: 1200 * u0, x: X0, y: Y0 + 256 * u0 }; // 방에서 문을 볼 때
    const Z: Camera = { at: FAR - 8, f: 1200 * u1, x: R.left + 744 * u1, y: R.top + 256 * u1 }; // 종료 화면 그대로
    const el = <E extends HTMLElement>(parent: Element, html: string): E => {
      const t = document.createElement("template");
      t.innerHTML = html.trim();
      const e = t.content.firstElementChild as E;
      parent.append(e);
      return e;
    };
    const rel = (m: number[], base: number[]) => css(mul(m, inv(base)));
    const vis = (e: HTMLElement, on: boolean) => {
      e.style.visibility = on ? "visible" : "hidden";
    };
    const out = el(box, '<div class="g"></div>');
    const dim = el(el(box, '<div class="g"></div>'), '<div class="dim"></div>');
    const room = el(box, '<div class="g"></div>');
    box.style.setProperty("--d", `${361 * u0}px`);
    // 저쪽 — 종료 화면의 그림과 표지판을 그 자리에 그대로 두고, 카메라가 멀리 있을 때의 모습으로 되돌려 놓는다. 벽과 바닥을 나눠 편다
    const line = R.top + (256 + (1200 * EYE) / 8) * u1;
    const farWall = el(out, "<div></div>"), farFloor = el(out, "<div></div>");
    const yard = el<HTMLImageElement>(out, `<img class="yard" src="${endYard.src}" alt="">`);
    const rails = [-0.98, 0.98].map((x) => [x, el<HTMLImageElement>(out, `<img src="${endRail.src}" alt="">`)] as const);
    for (const [e, clip] of [
      [farWall, `inset(${-2 * H}px ${-W}px calc(100% - ${line}px) ${-W}px)`],
      [farFloor, `inset(${line - 0.6}px ${-W}px ${-H}px ${-W}px)`],
    ] as const) {
      e.style.cssText = `width:${W}px;height:${H}px;clip-path:${clip}`;
      const copy = world.cloneNode(true) as HTMLElement;
      copy.querySelector(".rest")?.remove();
      if (e === farFloor) copy.querySelector(".board")?.remove();
      el(e, `<div style="position:absolute;left:${st.left}px;top:${st.top}px;width:${st.width}px;height:${st.height}px;container-type:size"></div>`).append(copy);
    }
    // 방 — 캔버스 세 장(벽 · 바닥 · 문짝). 문짝은 벽에서 떼어 제 면에 세우고, 떼어 낸 자리는 문짝 없는 방으로 메운다
    const K = 1.5, FLOOR = 466;
    const layer = (y: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const e = el<HTMLCanvasElement>(
        room,
        `<canvas width="${1240 * K}" height="${Math.ceil(h * K)}" style="left:${X0 - 800 * u0}px;top:${Y0 + y * u0}px;width:${1240 * u0}px;height:${(Math.ceil(h * K) / K) * u0}px;transform-origin:${800 * u0 - X0}px ${-Y0 - y * u0}px"></canvas>`,
      );
      const g = e.getContext("2d")!;
      g.scale(K, K);
      g.translate(0, -y);
      return [e, g];
    };
    const cw = layer(0, FLOOR + 0.7), cf = layer(FLOOR, 620 - FLOOR), cl = layer(0, 620);
    // 문틀의 두께 — 뒤에서 앞으로 겹친 테 여섯. 지나갈 때 안쪽 면이 보인다
    const jambs = [0.19, 0.155, 0.12, 0.085, 0.05, 0.015].map(
      (y, k) => [y, el(room, `<div class="jm" style="width:288px;height:508px;border:24px solid ${["#B9D3C5", "#3C6350", "#2F5141", "#254234", "#1C3429", "#152820"][k]};border-radius:58px"></div>`)] as const,
    );
    jambs.forEach(([, e]) => cw[0].before(e));
    const fw = 195.9 * u0, fh = 363 * u0;
    const face = el(room, `<div class="fr" style="width:${fw}px;height:${fh}px"><b></b><p></p>${value.call ? `<i>${HANDSET}</i>` : ""}</div>`);
    face.children[0].textContent = value.who;
    face.children[1].textContent = value.how;
    // 도는 장은 첫 화면의 turn0~20을 같이 쓴다(가운데 720×590, 가장자리는 투명하게 녹는다). 문 안의 흰빛은 오려 내고 진짜 바깥을 보인다
    const full = (g: CanvasRenderingContext2D, m: HTMLImageElement) => g.drawImage(m, 0, 0, 1240, 620);
    const part = (g: CanvasRenderingContext2D, i: number) => g.drawImage(turns[i], 520, 30, 720, 590);
    const inside = (g: CanvasRenderingContext2D, shapes: V2[][], fill?: () => void) => {
      g.save();
      g.beginPath();
      shapes.forEach((shape) => {
        shape.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      });
      g.clip();
      g.clearRect(0, 0, 1240, 620);
      fill?.();
      g.restore();
    };
    let shown = -1;
    const turn = (i: number) => {
      if (i === shown) return;
      shown = i;
      const shape = i ? leafShape(i) : [];
      const cut = DEG[i] > CUT;
      for (const [, g] of [cw, cf]) {
        full(g, SHUT);
        if (!i) continue;
        g.globalAlpha = Math.min(1, DEG[i] / 100);
        full(g, BARE);
        g.globalAlpha = 1;
        part(g, i);
        if (cut) inside(g, shape, () => full(g, BARE));
        inside(g, [HOLE]);
        if (!cut) inside(g, shape, () => part(g, i));
      }
      const g = cl[1];
      g.clearRect(0, 0, 1240, 620);
      if (cut) inside(g, shape, () => part(g, i));
    };
    const wA = wall(A, 0), gA = ground(A), wZ = wall(Z, FAR), gZ = ground(Z);
    const leaf = (c: Camera, i: number) => {
      const t = rad(DEG[i]);
      return see(c, leafAt(i, 0, T, 0), [Math.cos(t), -Math.sin(t), 0], [0, 0, 1]);
    };
    const pose = (e: number, i: number) => {
      turn(i);
      const c: Camera = { at: A.at + (Z.at - A.at) * e, f: A.f * (Z.f / A.f) ** e, x: A.x + (Z.x - A.x) * e, y: A.y + (Z.y - A.y) * e };
      const cut = DEG[i] > CUT, t = rad(DEG[i]);
      cw[0].style.transform = rel(wall(c, 0), wA);
      cf[0].style.transform = rel(ground(c), gA);
      vis(cw[0], c.at < -0.02);
      vis(cf[0], c.at < -0.02);
      if (cut) cl[0].style.transform = rel(leaf(c, i), leaf(A, i));
      vis(cl[0], cut && c.at < -1.35); // 문짝 끝이 1.17m 앞까지 나와 있다 — 옆으로 다 비켜난 뒤에 뺀다
      vis(face, DEG[i] < 90); // 글자는 전화 유리와 같은 각도로만 선다
      if (DEG[i] < 90) face.style.transform = css(see(c, leafAt(i, 0, -0.004, Z1), [(Math.cos(t) * LW) / fw, (-Math.sin(t) * LW) / fw, 0], [0, 0, -(Z1 - Z0) / fh]));
      jambs.forEach(([y, q]) => {
        q.style.transform = css(see(c, [-0.72, y, 2.475], [0.005, 0, 0], [0, 0, -0.005]));
        vis(q, i > 0 && c.at < y - 0.02);
      });
      farWall.style.transform = rel(wall(c, FAR), wZ);
      farFloor.style.transform = rel(ground(c), gZ);
      const G = (yard.naturalWidth < yard.naturalHeight * 0.4 ? 4 : 7) / yard.naturalWidth, L = 6 / rails[0][1].naturalWidth;
      const near = String(Math.min(1, (1 - e) * 8));
      yard.style.transform = css(see(c, [(-G * yard.naturalWidth) / 2, FAR, 0], [G, 0, 0], [0, -G, 0]));
      yard.style.opacity = near;
      rails.forEach(([x, q]) => {
        q.style.transform = css(see(c, [x, 0.8, 1], [0, L, 0], [0, 0, -L]));
        q.style.opacity = near;
      });
      dim.style.opacity = String(Math.max(0, 1 - e / 0.72)); // 눈부시지 않게 — 저쪽 빛을 가라앉혔다가 다가가며 걷는다
    };
    await Promise.all([...box.querySelectorAll("img")].map((m) => m.decode().catch(() => {})));
    if (done || left) return;
    pose(0, 0);
    await nap(560);
    if (done || left) return;
    // 문은 장마다 36ms(각도가 곡선을 탄다). 문이 반쯤 열릴 때 발을 뗀다
    const GO = STEP * 8, WALK = 1420, from = performance.now();
    const sounds: [SndName, number][] = [["bar", 0], ["door", STEP * 4], ["pass", GO + WALK * 0.3], ["out", GO + WALK * 0.72]];
    sounds.forEach(([name, at]) => snd(name, { at }));
    let leaving = false;
    const frame = (now: number) => {
      if (done) return;
      const t = now - from;
      pose(pass((t - GO) / WALK), Math.max(0, Math.min(LAST, Math.floor(t / STEP))));
      if (t < GO + WALK) raf = requestAnimationFrame(frame);
      if (leaving || t < GO + WALK * 0.83) return;
      leaving = true; // 거의 다 왔을 때(남은 길 1%) 글이 나타나기 시작한다
      screen.querySelectorAll(".hero h1 span, .lead > span, .act > *").forEach((e, i) =>
        running.push(
          e.animate([{ transform: "translateY(14px)" }, { transform: "none" }], { duration: 480, delay: i * 34 + i * i * 3, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }),
        ),
      );
      const fade = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-out", fill: "forwards" });
      running.push(fade);
      fade.finished.then(end, () => {});
    };
    frame(from);
  })();

  return () => {
    left = true;
    if (!done) sndStop();
    timers.forEach((id) => window.clearTimeout(id));
    running.forEach((a) => a.cancel());
    end();
  };
}
