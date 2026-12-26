"use client";

// 그 자리에서 한 번 더 묻기(UX D-178) — 지우기 전 확인. 브라우저 기본 확인창 대신 지울 것 바로 아래에 펼친다(문장은 부르는 쪽이 그대로 넘긴다).
// 초점은 안전한 쪽("그대로 두기")에서 시작하고, 닫으면 부른 단추로 돌아간다. Esc = 그대로 두기. 모양(.ask)은 화면 CSS가 정한다.
import { useEffect, useRef } from "react";

export default function AskInline({
  text,
  yes,
  onYes,
  onNo,
  openerId,
  look = { row: "two", yes: "btn2 on", no: "btn2" },
}: {
  text: string;
  yes: string;
  onYes: () => void;
  onNo: () => void;
  /** 닫은 뒤 초점이 돌아갈 단추의 id. */
  openerId: string;
  look?: { row: string; yes: string; no: string };
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    noRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const close = () => {
    onNo();
    requestAnimationFrame(() => document.getElementById(openerId)?.focus({ preventScroll: true }));
  };
  return (
    <div
      ref={boxRef}
      className="ask"
      role="alertdialog"
      aria-labelledby={`${openerId}-ask`}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <p id={`${openerId}-ask`}>{text}</p>
      <div className={look.row}>
        <button type="button" className={look.yes} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className={look.no} ref={noRef} onClick={close}>
          그대로 두기
        </button>
      </div>
    </div>
  );
}
