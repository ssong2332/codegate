"use client";

// 문으로 고르는 화면의 틀(UX D-178) — 유형(UX-015) · 체험(UX-026) · 목소리 방식(UX-016)이 함께 쓴다.
// 문을 누르면 ① 고른 값을 바로 저장하고(`onEnter`) ② 문을 지나 들어가고 ③ 도착한 화면을 덮개로 남긴 채 이동한다(screenHold).
// 뒤로(머리줄 단추 · 휴대폰의 뒤로 가기)로 돌아오면 들어갔던 문으로 나온다. 새로고침 · 주소로 바로 들어오거나 가장자리를 밀어 돌아오면(브라우저가 제 움직임을 보여 준다) 멈춘 화면이다.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Drill from "@/components/ui/drill/Drill";
import { popNow, usePassage, type PickStep } from "@/lib/drill/passage";
import { holdScreen } from "@/lib/motion/screenHold";
import { DoorRoom, type Step } from "./doorSteps";
import { holes, mountDoorScene, type DoorKey } from "./doorScene";
import "./type.css";

export default function DoorScreen({
  step,
  low,
  rooms,
  onEnter,
  backFrom,
}: {
  step: Step;
  /** 문 아래 한 줄 */
  low?: ReactNode;
  /** 문 안의 화면 — 숨겨 그려 두고 스크립트가 복제해 쓴다(그림도 이때 미리 받는다). */
  rooms: Partial<Record<DoorKey, ReactNode>>;
  /** 고른 값을 저장하고 갈 주소를 돌려준다. */
  onEnter: (key: DoorKey) => string;
  /** 그 화면에서 뒤로 왔으면 나올 문. 앞으로 온 것이면 null. */
  backFrom: (from: PickStep) => DoorKey | null;
}) {
  const router = useRouter();
  const app = useRef<HTMLElement>(null);
  const templates = useRef<HTMLDivElement>(null);
  const from = usePassage(step.name);
  const pop = useRef<ReturnType<typeof popNow> | null>(null);
  const latest = useRef({ router, onEnter, backFrom });
  useLayoutEffect(() => {
    latest.current = { router, onEnter, backFrom };
  });

  useLayoutEffect(() => {
    const root = app.current;
    if (!root) return;
    let href = "";
    const scene = mountDoorScene(root, {
      make: (k) => templates.current!.querySelector(`[data-room="${k}"]`)!.firstElementChild!.cloneNode(true) as HTMLElement,
      enter: (k) => {
        href = latest.current.onEnter(k);
        latest.current.router.prefetch(href);
      },
      arrive: (still) => {
        // 도착한 화면을 멈춘 모습으로 남겨, 다음 화면이 그려질 때까지 보인다.
        const node = document.createElement("div");
        node.className = "s-type";
        const stage = root.cloneNode(false) as HTMLElement;
        stage.append(Object.assign(document.createElement("div"), { className: "cam" }));
        stage.firstElementChild!.append(still);
        node.append(stage);
        holdScreen({ node });
        stage.style.background = getComputedStyle(still).getPropertyValue("--w0");
        stage.style.perspectiveOrigin = `50% ${innerHeight / 2}px`;
        holes(still);
        latest.current.router.push(href);
      },
    });
    const focus = () => root.querySelector("h1")?.focus({ preventScroll: true });
    pop.current ??= popNow();
    let veil: HTMLElement | undefined;
    const door = from.current && !pop.current.swiped && latest.current.backFrom(from.current);
    if (door) {
      // 떠난 화면의 진짜 모습(목록의 줄 · 스크롤한 자리 · 나오다 만 장면)이 문 안의 복제본으로 이어지게 잠깐 겹쳐 녹인다.
      veil = pop.current.still?.();
      veil?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-out", fill: "both" }).finished.then(() => veil?.remove(), () => {});
      scene.back(door, () => {
        from.current = pop.current = null;
        focus();
      });
    } else if (from.current) focus();
    return () => {
      veil?.remove();
      scene.stop();
    };
  }, [from]);

  // PC는 스크롤바 자리를 늘 비워 둔다(globals.css) — 그 줄이 초록 벽 옆에 희게 남지 않게 지금 방의 벽 색을 칠한다.
  useLayoutEffect(() => {
    const room = app.current?.querySelector(".cam > .scr");
    if (!room) return;
    const html = document.documentElement;
    html.style.background = getComputedStyle(room).getPropertyValue("--w0");
    return () => {
      html.style.background = "";
    };
  }, []);

  return (
    <Drill className="s-type">
      <main className="app" ref={app}>
        <div className="cam">
          <DoorRoom step={step} low={low} />
        </div>
      </main>
      <div hidden ref={templates}>
        {Object.entries(rooms).map(([key, room]) => (
          <div key={key} data-room={key}>
            {room}
          </div>
        ))}
      </div>
    </Drill>
  );
}
