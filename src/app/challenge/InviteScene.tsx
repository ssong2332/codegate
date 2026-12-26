"use client";

// 받은 초대의 장면 부품(UX D-178) — 받는 화면(join)과 만들기의 미리보기 · 완료(create)가 같은 그림과 쪽지를 쓴다. 바깥 `Drill`에 `s-invite`를 준다.
import { useEffect, useLayoutEffect, useRef } from "react";
import { inviteSentence } from "@/lib/challenge/inviteCopy";
import { Pic } from "@/components/ui/drill/parts";
import room from "@/assets/drill/join-room.webp";
import roomWide from "@/assets/drill/join-wide.webp";
import "./invite.css";

/** 방 그림. 그림이 온 뒤에야 쪽지의 종이 바탕을 걷는다(`.seen`) — 늦거나 못 와도 글은 읽힌다. `wide` = 넓은 화면에서 가로 그림으로 바꾼다. */
export function InvitePic({ wide = false }: { wide?: boolean }) {
  const ref = useRef<HTMLPictureElement>(null);
  const seen = () => ref.current?.closest(".scene")?.classList.add("seen");
  useEffect(() => {
    if (ref.current?.querySelector("img")?.naturalWidth) seen();
  }, []);
  return (
    <picture ref={ref}>
      {wide && <source media="(min-width:900px)" srcSet={roomWide.src} />}
      <Pic src={room} className="pic" fetchPriority="high" onLoad={seen} />
    </picture>
  );
}

/** 이름 맞추기 — 쪽지는 늘 같은 크기, 이름은 그 안에서 가장 크게. 너무 길면 여러 줄로. */
function fit(note: HTMLElement, max: number) {
  const nameLine = note.querySelector<HTMLElement>(".nm")!;
  const rest = note.querySelector<HTMLElement>(".w")!;
  const width = note.clientWidth - parseFloat(getComputedStyle(note).paddingLeft) * 2;
  if (width <= 0) return;
  const set = (v: number) => nameLine.style.setProperty("--n", String(v));
  nameLine.classList.remove("many");
  nameLine.style.display = "inline-block";
  nameLine.style.alignSelf = "center";
  let v = max;
  for (set(v); v > 0.09 && nameLine.offsetWidth > width; set(v)) v = Math.max(0.09, v - 0.004);
  if (nameLine.offsetWidth > width) {
    nameLine.classList.add("many");
    const height = note.clientHeight * 0.6;
    for (v = 0.12, set(v); v > 0.045 && nameLine.offsetHeight > height; set(v)) v -= 0.004;
  }
  rest.style.fontSize = "";
  rest.style.width = "max-content";
  const ratio = width / rest.offsetWidth;
  rest.style.width = "";
  if (ratio < 1) rest.style.fontSize = `${parseFloat(getComputedStyle(rest).fontSize) * ratio * 0.99}px`;
}

/**
 * 보낸 사람이 붙이고 간 쪽지 — "{이름}님이 사기 전화 연습을 준비했어요".
 * 이름이 비면 견본 이름이 흐리게만 보인다(CSS의 장식 — 값으로도 낭독으로도 나가지 않게 부르는 쪽이 장면을 aria-hidden으로 둔다).
 */
export function InviteNote({ as: Tag = "span", name, messenger, writing = false, wide = false }: { as?: "h1" | "span"; name: string; messenger: boolean; writing?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLHeadingElement & HTMLSpanElement>(null);
  useLayoutEffect(() => {
    let gone = false;
    const run = () => {
      if (!gone && ref.current) fit(ref.current, wide && window.innerWidth > 899 ? 0.3 : 0.215);
    };
    run();
    void document.fonts?.ready.then(run);
    window.addEventListener("resize", run);
    return () => {
      gone = true;
      window.removeEventListener("resize", run);
    };
  }, [name, messenger, wide]);
  return (
    <Tag ref={ref} className={`lit${name ? "" : " none"}${writing ? " wr" : ""}`}>
      <span className="nm">
        <b>{name}</b>
        <span className="j">님이</span>
      </span>{" "}
      <span className="w">{inviteSentence(messenger)}</span>
    </Tag>
  );
}
