"use client";

// 시나리오 목록(UX D-141 (1) → D-174 확정 시안) — UX-017(보이스) · UX-024(메신저) 공용. 묶음(카테고리 · 표면)마다 제목(h2 ·
// 목록 이동 대상 `data-toc-target`)을 두고, 그 아래 띠를 쌓는다. 띠 하나 = 사기범이 하는 말(붉은 펜) + 그 전화에서 받게 되는 것.
// 띠를 누르면 그 띠가 화면 전체로 커지며 난이도 화면으로 간다(1탭).
// 미리 지목된 시나리오(실패 아카이브의 "이 시나리오 다시 훈련" · T74)는 자동 시작하지 않고 "다시 훈련" 표를 달아
// 처음 한 번 그 띠가 보이게 스크롤만 한다 — 시작은 여전히 사용자가 누른다.
import { useEffect, type ReactNode } from "react";
import { LineIcon, PanelBadge, PenText } from "@/components/ui";
import { LIST_PREVIEW, penSentence, type ListObject } from "@/lib/design/listPreview";
import { SCENARIO_TRAIT_LABEL } from "@/lib/difficulty";
import { expandPanelThen } from "@/lib/motion/panelExpand";

/** 띠 하나. AC-002 · AC-030의 네 항목(제목 · 유형 · 소요 시간 · 성향)은 모두 보인다. */
export type ScenarioBand = {
  id: string;
  title: string;
  /** 제목 옆 표(글자 — 색 단독 표기 금지 P-22) */
  tags: readonly string[];
  /** 통화 첫마디 예시(글자) */
  callOpening?: string;
  /** 메신저 첫 메시지(말풍선) */
  firstMessage?: { label: string; text: string };
  duration: string;
  fraudType: string;
  /** 시나리오 성향 한 문장. 말머리는 낭독에만 붙인다(D-170 · AC-067) */
  trait: string;
};

export type ScenarioPanelGroup = {
  /** 묶음 제목 id(목록 이동 대상) */
  id: string;
  label: ReactNode;
  items: readonly ScenarioBand[];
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

  // 펜은 위에서부터 차례로 긋는다 — 묶음을 넘어 순번을 잇는다.
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0));
  return (
    <>
      {groups.map((group, gi) => (
        <section key={group.id} aria-labelledby={group.id} className="flex flex-col">
          <h2
            id={group.id}
            data-toc-target
            className="flex items-baseline gap-2 px-5 pt-9 pb-3 font-body text-[22px] font-bold leading-[1.3] tracking-[-0.03em] text-ink first:pt-3 [word-break:keep-all] lg:px-[22px]"
          >
            {group.label}
            <span className="whitespace-nowrap text-[17px] font-medium tracking-normal text-ink-sub">{group.items.length}개</span>
          </h2>
          <ul className="flex flex-col border-b-[1.5px] border-panel-line lg:border-b-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:px-[22px]">
            {group.items.map((item, i) => (
              <li key={item.id} className="flex">
                <Band item={item} order={starts[gi] + i} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Band({ item, order, onSelect }: { item: ScenarioBand; order: number; onSelect: (scenarioId: string) => boolean | void }) {
  const preview = LIST_PREVIEW[item.id];
  // 펜은 위에서부터 차례로 — 화면 밖 띠가 나중에 늦게 그어지지 않게 순번은 5번째에서 멈춘다.
  const quote = (text: string) => (
    <PenText text={text} pen={preview?.pen} className="pen-draw" style={{ animationDelay: `${520 + Math.min(order, 5) * 300}ms` }} />
  );
  return (
    <button
      type="button"
      data-panel-key={item.id}
      onClick={(event) => expandPanelThen(event.currentTarget, () => onSelect(item.id))}
      className="flex w-full flex-col overflow-hidden border-t-[1.5px] border-panel-line bg-page pt-3.5 pl-5 text-left text-ink hover:bg-brand-tint focus-visible:outline-[3px] focus-visible:-outline-offset-[6px] focus-visible:outline-brand lg:rounded-[8px] lg:border-[1.5px] [word-break:keep-all]"
    >
      <span className="flex items-baseline justify-between gap-2.5 pr-4 tracking-[-0.02em]">
        <span className="text-[18px] font-semibold leading-[1.4]">
          {item.title}
          {item.tags.map((tag) => (
            <span key={tag}> <PanelBadge>{tag}</PanelBadge></span>
          ))}
        </span>
        <span className="flex shrink-0 items-center text-[16px] text-ink-sub">
          <span className="sr-only">소요 시간 </span>
          {item.duration}
          <LineIcon name="next" size={20} className="ml-0.5 -mr-1" />
        </span>
      </span>
      <span className="pr-4 text-[16px] leading-[1.45] text-ink-sub">{item.fraudType}</span>
      <span className="mt-2.5 flex flex-1 gap-3">
        <span className={`flex flex-col pb-5 ${preview?.object ? "w-[10.4em] shrink-0 text-[clamp(18px,5.13vw,20px)]" : "min-w-0 flex-1 pr-4"}`}>
          {item.callOpening && (
            <span className="text-[clamp(18px,5.13vw,20px)] font-bold leading-[1.42] tracking-[-0.03em]">
              <span className="sr-only">통화 첫마디 예시 </span>“{quote(penSentence(item.callOpening, preview?.pen))}”
            </span>
          )}
          {item.firstMessage && (
            <span className="self-start rounded-[4px_16px_16px_16px] border border-panel-line bg-surface px-4 pt-2.5 pb-3 text-[18px] font-medium leading-[1.5]">
              <span className="sr-only">{item.firstMessage.label} </span>
              {quote(item.firstMessage.text)}
            </span>
          )}
          <span className={`text-[16px] leading-[1.45] tracking-[-0.02em] text-ink-sub ${item.callOpening || item.firstMessage ? "mt-2" : ""}`}>
            <span className="sr-only">{SCENARIO_TRAIT_LABEL}: </span>
            {item.trait}
          </span>
        </span>
        {preview?.object && <ReceivedObject object={preview.object} />}
      </span>
    </button>
  );
}

/** 그 전화에서 받게 되는 문자 · 화면(장식 — 오른쪽 아래가 화면 밖으로 잘려 보인다). */
function ReceivedObject({ object }: { object: ListObject }) {
  const shell =
    "-mr-px flex min-w-0 flex-1 flex-col self-stretch overflow-hidden border-[1.5px] border-r-0 border-b-0 border-line-strong bg-surface text-[16px] leading-[1.4] tracking-[-0.03em] [font-family:var(--font-phone)]";
  if (object.kind === "sms") {
    return (
      <span aria-hidden="true" className={`${shell} rounded-tl-[18px] pt-3 pl-3`}>
        <span className="font-semibold whitespace-nowrap text-ink-sub">{object.sender}</span>
        <span>{object.line}</span>
        <span className={`font-bold whitespace-nowrap tabular-nums ${/^\d+$/.test(object.big) ? "text-[clamp(25px,7.5vw,30px)] tracking-[0.02em]" : "text-[20px]"}`}>
          {object.big}
        </span>
      </span>
    );
  }
  if (object.kind === "transfer") {
    return (
      <span aria-hidden="true" className={`${shell} rounded-tl-[8px] border-t-[9px] border-t-dusk-line pt-2.5 pl-3`}>
        {object.rows.map(([label, value], i) => (
          <span key={label} className={`flex flex-col whitespace-nowrap ${i > 0 ? "mt-2 border-t-[1.5px] border-panel-line pt-2" : ""}`}>
            <span>{label}</span>
            <span className={i === 0 ? "text-[20px] font-bold tabular-nums" : "tabular-nums tracking-[-0.06em]"}>{value}</span>
          </span>
        ))}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`${shell} rounded-tl-[10px]`}>
      <span className="h-[15px] shrink-0 border-b-[1.5px] border-line-strong bg-mist" />
      <span className="px-3 pt-2 font-bold">{object.headline}</span>
      <span className="mt-2 ml-3 border-t-[1.5px] border-panel-line pt-2 text-ink-sub">{object.field}</span>
    </span>
  );
}
