"use client";

// 시안 E2 시나리오 목록(UX D-141 (1) · §97) — UX-017(보이스) · UX-024(메신저) 공용. 묶음(카테고리 · 표면)마다 제목(h2 ·
// 목록 이동 대상 `data-toc-target`)을 두고, 그 아래 화면 가로 판을 쌓는다. 번호 · 밝기 교차는 묶음을 넘어 이어진다.
// 판을 누르면 그 판이 화면 전체로 커지며 난이도 화면으로 간다(종전 "고르고 → 아래 '다음' 버튼" 2탭 → 1탭).
// 미리 지목된 시나리오(실패 아카이브의 "이 시나리오 다시 훈련" · T74)는 자동 시작하지 않고 "다시 훈련" 표를 달아
// 처음 한 번 그 판이 보이게 스크롤만 한다 — 시작은 여전히 사용자가 누른다.
import { useEffect, type ReactNode } from "react";
import { LineIcon, PanelBadge, PanelList, type LineIconName, type PanelItem } from "@/components/ui";
import { SCENARIO_TRAIT_LABEL } from "@/lib/difficulty";

export type ScenarioPanelGroup = {
  /** 묶음 제목 id(목록 이동 대상) */
  id: string;
  label: ReactNode;
  items: readonly PanelItem[];
};

export default function ScenarioPanelGroups({
  groups,
  onSelect,
  presetId,
}: {
  groups: readonly ScenarioPanelGroup[];
  /** 이동하지 않으면 false(판 확장 덮개 0) */
  onSelect: (scenarioId: string) => boolean | void;
  presetId: string | null;
}) {
  useEffect(() => {
    if (!presetId) return;
    const el = document.querySelector<HTMLElement>(`[data-panel-key="${CSS.escape(presetId)}"]`);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    // 처음 한 번만(지목은 마운트 때 정해진다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 묶음마다 번호 · 색 교차의 시작 순번(앞 묶음들의 판 수 합).
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0));
  return (
    <>
      {groups.map((group, gi) => {
        const startIndex = starts[gi];
        return (
          <section key={group.id} aria-labelledby={group.id} className="flex flex-col">
            {/* UX D-144(§103 · 2026-10-22 실기 피드백 "분류가 눈에 잘 안 들어온다") — 묶음 제목을 강한 색 판 사이에서 갈라 보이게:
                위 여백을 넓히고(앞 묶음과 끊기) · 큰 제목 글씨 + 모래색 막대 + 판 수 · 아래 굵은 선(첫 판과 한 묶음으로). */}
            <h2
              id={group.id}
              data-toc-target
              className="flex items-center gap-3 border-b-[3px] border-ink px-[22px] pb-3 pt-10 text-[26px] font-extrabold leading-[1.3] tracking-[-0.02em] text-ink [word-break:keep-all]"
            >
              <span aria-hidden="true" className="h-8 w-2 shrink-0 rounded-full bg-sand" />
              <span className="min-w-0">
                {group.label}
                <span className="ml-2 whitespace-nowrap text-[17px] font-semibold tracking-normal text-ink-sub">
                  {group.items.length}개
                </span>
              </span>
            </h2>
            <PanelList items={group.items} startIndex={startIndex} fill={false} onSelect={onSelect} className="lg:pt-4" />
          </section>
        );
      })}
    </>
  );
}

/**
 * 시나리오 판 하나 — 제목 · 표(고급 전용 · 다시 훈련) · (메신저) 첫 메시지 말풍선 · (전화) 첫마디 따옴표 · 소요 시간 · 사기 유형 · 성향.
 * 먼저 보여야 하는 것(첫 메시지 · 첫마디 · 소요 시간)을 위에 크게 둔다. 전화는 말풍선을 쓰지 않는다(메신저로 읽힌다). AC-002 · AC-030의 네 항목(제목 · 유형 · 소요 시간 · 성향)은 모두 남는다.
 */
export function scenarioPanelItem({
  id,
  icon,
  title,
  tags,
  firstMessage,
  callOpening,
  duration,
  fraudType,
  trait,
}: {
  id: string;
  icon: LineIconName;
  title: string;
  /** 제목 옆 표(글자 — 색 단독 표기 금지 P-22) */
  tags: readonly string[];
  firstMessage?: { label: string; text: string };
  /** 통화 첫마디 예시(글자) */
  callOpening?: string;
  duration: string;
  fraudType: string;
  /** 시나리오 성향 한 문장. 말머리는 낭독에만 붙인다(D-170 · AC-067) */
  trait: string;
}): PanelItem {
  return {
    key: id,
    icon,
    title,
    badge:
      tags.length > 0 ? (
        <span className="inline-flex flex-wrap gap-1">
          {tags.map((t) => (
            <PanelBadge key={t}>{t}</PanelBadge>
          ))}
        </span>
      ) : undefined,
    description: (
      <span className="flex flex-col gap-3">
        {firstMessage && (
          <span className="block rounded-[4px_16px_16px_16px] border border-panel-line bg-white px-4 py-3 text-ink">
            <span className="block text-[15px] font-semibold text-ink-sub">{firstMessage.label}</span>
            <span className="mt-0.5 line-clamp-3 text-[18px] font-medium leading-[1.5]">{firstMessage.text}</span>
          </span>
        )}
        {callOpening && (
          <span className="block text-ink">
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-ink-sub">
              <LineIcon name="speaker" size={18} />
              통화 첫마디 예시
            </span>
            <span className="mt-0.5 line-clamp-2 text-[18px] font-medium leading-[1.5]">“{callOpening}”</span>
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[20px] font-bold leading-[1.4] text-ink">
            <LineIcon name="clock" size={22} />
            <span className="sr-only">소요 시간 </span>
            {duration}
          </span>
          <span className="min-w-0">{fraudType}</span>
        </span>
        <span>
          <span className="sr-only">{SCENARIO_TRAIT_LABEL}: </span>
          {trait}
        </span>
      </span>
    ),
  };
}
