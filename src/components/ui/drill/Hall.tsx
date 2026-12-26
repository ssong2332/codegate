"use client";

// 시간 줄(복도 · UX D-178) — 순간마다 문 하나. 문의 자리는 `momentTrack.ts`의 규칙(T1 ~ T3) 그대로이고, 칸 폭만 화면에서 잰다.
// `.room` 안에 둔다. 끝 시각을 모르거나 한 줄에 다 못 들어가면 간격 없이 나란히 늘어놓는다(지어내지 않는다).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { formatClock } from "@/lib/design/e2Layout";
import { momentTrack } from "@/lib/report/momentTrack";

const LAMP = "#FBFFFC";
const Y = 21;

export default function Hall({
  moments,
  endSeconds,
  messenger,
  current,
  onPick,
}: {
  /** 시각순. `seconds` = 초(시각을 모르면 null) · `label` = 낭독 이름. */
  moments: readonly { index: number; seconds: number | null; label: string }[];
  /** 끝난 시각(초). 모르면 null. */
  endSeconds: number | null;
  messenger: boolean;
  current: number;
  onPick: (index: number) => void;
}) {
  const probeRef = useRef<HTMLSpanElement>(null);
  const [{ inner, full }, setWidth] = useState({ inner: 0, full: 0 });
  useEffect(() => {
    const probe = probeRef.current;
    const hall = probe?.parentElement;
    if (!probe || !hall) return;
    const observer = new ResizeObserver(() =>
      setWidth({ inner: Math.max(1, probe.clientWidth), full: hall.clientWidth - probe.offsetLeft * 2 }),
    );
    observer.observe(hall);
    return () => observer.disconnect();
  }, []);

  const tab = moments.some((m) => m.seconds !== null && m.seconds >= 600) ? 66 : 54;
  const track = inner ? momentTrack(moments.map((m) => m.seconds), endSeconds, (tab / inner) * 100) : null;
  const list = moments.length > 0 && !track?.tabs;
  const known = endSeconds !== null && (track !== null || moments.length === 0);

  const door = (i: number, style?: CSSProperties) => {
    const { index, seconds, label } = moments[i];
    return (
      <button key={index} type="button" aria-pressed={index === current} aria-label={label} style={style} onClick={() => onPick(index)}>
        <i />
        <span className={`plate clock ${index === current ? "on" : ""}`}>{seconds === null ? i + 1 : formatClock(seconds)}</span>
      </button>
    );
  };

  const perRow = Math.max(1, Math.floor((full + 6) / 72));
  return (
    <div className={`hall ${list ? "list" : ""}`} style={inner ? undefined : { visibility: "hidden" }}>
      {/* 폭을 재는 자(보이지 않음) — 복도 안쪽 칸과 같은 자리 */}
      <span ref={probeRef} className="hall-t" style={{ bottom: "auto" }} aria-hidden="true" />
      {list ? (
        Array.from({ length: Math.ceil(moments.length / perRow) }, (_, r) => (
          <div key={r} className="hall-r">
            {moments.slice(r * perRow, (r + 1) * perRow).map((_, k) => door(r * perRow + k))}
          </div>
        ))
      ) : (
        <>
          <div className="hall-r">
            <div className="hall-t">
              {track?.tabs?.map((left, i) => door(i, { left: `${left}%`, "--w": `${tab}px` } as CSSProperties))}
              <svg aria-hidden="true" viewBox={`0 0 ${inner || 1} 33`} preserveAspectRatio="none" stroke={LAMP} strokeWidth="3.5" fill="none">
                <path d={`M0 ${Y}H${inner + 34}`} strokeDasharray="11 6" />
                {track?.tabs?.map((left, i) => {
                  const x = (track.marks[i] / 100) * inner;
                  return (
                    <g key={moments[i].index}>
                      <path d={`M${x} ${Y}L${(left / 100) * inner} 5`} />
                      <circle cx={x} cy={Y} r="5" fill={LAMP} stroke="none" />
                    </g>
                  );
                })}
              </svg>
            </div>
            {known && <i className="out" />}
          </div>
          <p className="hall-e">
            <span>{messenger ? "대화 시작" : "통화 시작"}</span>
            {known && <span>{formatClock(endSeconds)} 끝</span>}
          </p>
        </>
      )}
    </div>
  );
}
