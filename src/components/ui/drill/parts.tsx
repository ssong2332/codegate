"use client";

// 여러 화면이 함께 쓰는 부품(UX D-178). 모양은 모두 `src/app/drill.css`에 있다 — 단추 · 줄 · 입력칸은 class만으로 충분해 컴포넌트가 없다.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { StaticImageData } from "next/image";
import { penOf } from "@/lib/drill/penOf";
import { Door, Sign } from "./art";

/** 머리줄 — 뒤로 · 지금 무엇 · 오른쪽 하나(`<button className="txt">`). 뒤로는 주소(`backHref`)나 동작(`onBack`) 하나. */
export function DrillBar({
  children,
  backHref,
  onBack,
  backLabel = "뒤로",
  right,
}: {
  children?: ReactNode;
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
}) {
  return (
    <div className="bar">
      {backHref ? (
        <Link className="back" href={backHref} aria-label={backLabel} />
      ) : onBack ? (
        <button type="button" className="back" onClick={onBack} aria-label={backLabel} />
      ) : (
        <span style={{ width: 12 }} />
      )}
      <div>{children}</div>
      {right}
    </div>
  );
}

/** 가는 길 화살 셋 — 기다리는 중(장식). 버튼 안에도 쓴다. */
export function Wait() {
  return (
    <span className="wait" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** 상태 화면 — 불러오는 중(표식 + 화살) · 비어 있음(열린 문) · 오류(닫힌 문 · `!`). 오류만 role="alert". 단추는 children으로(`className="txt"`). */
export function DrillState({
  kind,
  title,
  body,
  children,
}: {
  kind: "loading" | "empty" | "error";
  title: ReactNode;
  body?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`state ${kind === "error" ? "bad" : ""}`} role={kind === "error" ? "alert" : kind === "loading" ? "status" : undefined}>
      {kind === "loading" ? <Sign /> : kind === "empty" ? <Door open /> : <Door color="#0B2A1C" />}
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {kind === "loading" && <Wait />}
      {children}
    </div>
  );
}

/** 상대의 말 — 위험한 말 한 곳에 노랑(`penOf`), 못 고르면 말 전체를 두른다. 수법 이름이 없으면 그 줄이 빠진다. */
export function Say({ text, tactic, style }: { text: string; tactic?: string | null; style?: ComponentProps<"div">["style"] }) {
  const pen = penOf(text);
  const at = pen ? text.lastIndexOf(pen) : -1;
  return (
    <div className={`say ${pen ? "" : "all"}`} style={style}>
      {pen ? (
        <>
          {text.slice(0, at)}
          <mark>{pen}</mark>
          {text.slice(at + pen.length)}
        </>
      ) : (
        text
      )}
      {tactic && (
        <p className="why">
          <span>쓰인 수법</span>
          {tactic}
        </p>
      )}
    </div>
  );
}

/** 장면 그림 — 정적 import(주소에 해시)를 그대로 받는다. 장식이므로 alt는 기본으로 비운다. ⚠️ Tailwind 초기화가 height를 auto로 두니 높이가 필요하면 CSS에 적는다. */
export function Pic({ src, alt = "", ...rest }: Omit<ComponentProps<"img">, "src"> & { src: StaticImageData }) {
  // eslint-disable-next-line @next/next/no-img-element -- 정적 export(unoptimized) + 장면이 크기 · 자리를 직접 정한다
  return <img src={src.src} width={src.width} height={src.height} alt={alt} {...rest} />;
}
