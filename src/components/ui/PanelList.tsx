"use client";

// 고르면 바로 다음 화면으로 가는 큰 버튼 목록(UX D-141 → D-173 확정 시안) — 체험/보내기 · 목소리 방식 화면이 쓴다.
// 누르면 그 버튼이 화면 전체로 커지며 다음 화면으로 간다(panelExpand.ts). 흰 바탕 + 진한 경계 + 아이콘 + 오른쪽 화살표.
// ⚠️ ui 배럴 안에서는 `@/` 별칭 금지(렌더 하네스가 못 푼다) — 상대 경로만 쓴다.
import type { ReactNode } from "react";
import LineIcon, { type LineIconName } from "./LineIcon";
import { expandPanelThen } from "../../lib/motion/panelExpand";

export type PanelItem = {
  key: string;
  title: ReactNode;
  description: ReactNode;
  icon: LineIconName;
  /** 제목 옆 작은 표(예: "지난번 선택") */
  badge?: ReactNode;
};

/** `onSelect`가 `false`를 돌려주면 "이동 안 함"(덮개 0 — panelExpand.ts) */
export default function PanelList({ items, onSelect }: { items: readonly PanelItem[]; onSelect: (key: string) => boolean | void }) {
  return (
    // 넓은 화면(1024px~)에서는 나란히 놓는다. 그보다 좁으면 한 줄 쌓기.
    <ul className="flex flex-col gap-3 px-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:px-[22px]">
      {items.map((item) => (
        <li key={item.key} className="flex">
          <button
            type="button"
            onClick={(event) => expandPanelThen(event.currentTarget, () => onSelect(item.key))}
            className="flex min-h-[132px] w-full items-center gap-4 rounded-[8px] border-[1.5px] border-line-strong bg-surface px-[18px] py-4 text-left text-ink hover:bg-brand-tint focus-visible:outline-[3px] focus-visible:-outline-offset-[6px] focus-visible:outline-brand"
          >
            <LineIcon name={item.icon} size={36} className="shrink-0 text-brand" />
            <span className="flex min-w-0 flex-1 flex-col gap-1 [word-break:keep-all]">
              <span className="text-[25px] leading-[1.3] font-bold tracking-[-0.03em]">
                {item.title}
                {/* 낭독 때 제목과 표가 붙어 읽히지 않게 공백 문자를 둔다(리뷰 Minor). */}
                {item.badge && <> <span className="ml-1 align-middle tracking-normal">{item.badge}</span></>}
              </span>
              <span className="text-[17px] leading-[1.45] text-ink-sub">{item.description}</span>
            </span>
            <LineIcon name="arrow" size={26} className="shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 제목 옆 작은 표(모래 바탕 · 진한 글자). */
export function PanelBadge({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-[4px] bg-sand px-[7px] text-[16px] font-semibold leading-[1.5] text-ink">{children}</span>;
}
