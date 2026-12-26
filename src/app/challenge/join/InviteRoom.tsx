"use client";

// 받은 초대의 첫 장면(UX D-178) — 누가 보냈는지, 그리고 "먼저 전화해서 확인하라"가 첫 화면이다. 확정 원본 `join.html`의 배치 스크립트를 그대로 옮겼다.
import { useEffect, useRef, type RefObject } from "react";
import Link from "next/link";
import { Sign } from "@/components/ui/drill/art";
import { INVITE_DOUBT_LINES, inviteLead } from "@/lib/challenge/inviteCopy";
import { InviteNote, InvitePic } from "../InviteScene";

/** 서비스 이름. `link={false}` = 누를 것이 하나도 없어야 하는 화면(이미 끝난 훈련). */
export function InviteLogo({ room = false, link = true }: { room?: boolean; link?: boolean }) {
  const inside = (
    <>
      {room ? <Sign color="#fff" on="#004A2B" /> : <Sign />}
      금융사기 예방 훈련
    </>
  );
  return link ? (
    <Link className="logo" href="/">
      {inside}
    </Link>
  ) : (
    <p className="logo">{inside}</p>
  );
}

export default function InviteRoom({ displayName, messenger, footRef }: { displayName: string; messenger: boolean; footRef: RefObject<HTMLDivElement | null> }) {
  const sceneRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const foot = footRef.current;
    const door = scene?.querySelector<HTMLElement>(".in");
    const last = door?.querySelector<HTMLElement>("p:last-child");
    if (!scene || !foot || !door || !last) return;
    let gone = false;
    const place = () => {
      if (gone) return;
      const height = foot.offsetHeight;
      const line = parseFloat(getComputedStyle(last).lineHeight);
      // 둘째 문장은 내민 손 위에 통째로, 안 되면 손 아래에(low), 그래도 안 되면 흐르는 대로(free).
      door.classList.remove("low", "free");
      if (last.offsetHeight > line * 2.5) {
        door.classList.add("low");
        if (last.offsetHeight > line * 2.5 || last.offsetTop + last.offsetHeight > door.clientHeight - 8) door.classList.replace("low", "free");
      }
      scene.style.setProperty("--foot", `${height}px`);
      // 이름이 아주 길어 문단이 단추 칸 아래로 넘치면 방을 그만큼 늘린다 — 내리면 끝까지 읽힌다.
      scene.style.height = "";
      const bottom = last.getBoundingClientRect().bottom - scene.getBoundingClientRect().top;
      if (bottom > scene.clientHeight - height - 14) scene.style.height = `${bottom + height + 30}px`;
    };
    place();
    void document.fonts?.ready.then(place);
    window.addEventListener("resize", place);
    const observer = new ResizeObserver(place); // 단추 글이 바뀌면 칸 높이도 바뀐다
    observer.observe(foot);
    return () => {
      gone = true;
      window.removeEventListener("resize", place);
      observer.disconnect();
    };
  }, [footRef, displayName, messenger]);

  return (
    <section className="scene room first" ref={sceneRef}>
      <InvitePic wide />
      <InviteLogo room />
      <span className="for" aria-hidden="true">
        훈련용
      </span>
      <InviteNote as="h1" name={displayName} messenger={messenger} writing wide />
      <p className="on-wall">{inviteLead(messenger)}</p>
      <div className="in">
        <h2>
          {INVITE_DOUBT_LINES.map((line) => (
            <span key={line}>{line} </span>
          ))}
        </h2>
        <p>
          <b>{displayName}님께 먼저 전화해서</b> 직접 보낸 게 맞는지 물어보세요.
        </p>
        <p>
          모르는 이름이면 <span className="nb">이 화면을 닫으세요.</span>
        </p>
      </div>
    </section>
  );
}
