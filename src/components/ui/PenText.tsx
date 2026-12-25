// 붉은 펜이 그어진 문장(UX D-174 · D-175) — ⛔ 수상한 말 한 곳에만 긋는다. 펜 자리는 `lib/design/listPreview.ts`.
// ⚠️ ui 배럴 — `@/` 별칭 금지(상대 경로만).
import type { CSSProperties } from "react";
import { splitAtPen } from "../../lib/design/listPreview";

export default function PenText({ text, pen, className = "", style }: { text: string; pen?: string; className?: string; style?: CSSProperties }) {
  const [before, clue, after] = splitAtPen(text, pen);
  return (
    <>
      {before}
      {clue && (
        <span className={`pen ${className}`} style={style}>
          {clue}
        </span>
      )}
      {after}
    </>
  );
}
