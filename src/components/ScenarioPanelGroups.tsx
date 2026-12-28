"use client";

// 시나리오 목록(UX D-178) — UX-017(보이스) · UX-024(메신저) 공용. 첫마디 색인: 사람은 제목이 아니라 첫마디로 알아본다.
// 묶음(카테고리 · 표면)마다 제목(h2 · 목록 이동 대상 `data-toc-target`)을 두고 그 아래 줄을 쌓는다. 전화는 그 사기에 쓰이는 물건 모양의 종이,
// 메신저는 휴대폰에 뜬 글이다. 줄을 누르면 그 말이 난이도 화면의 첫마디 칸으로 날아가며 넘어간다(1탭).
// 미리 지목된 시나리오(실패 아카이브의 "이 시나리오 다시 훈련" · T74)는 자동 시작하지 않고 "다시 훈련" 표를 달아
// 처음 한 번 그 줄이 보이게 스크롤만 한다 — 시작은 여전히 사용자가 누른다.
import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { scenarios } from "@/content/scenarios";
import { LIST_PREVIEW, penSentence, splitAtPen, type ListObject } from "@/lib/design/listPreview";
import { ADVANCED_ONLY_TAG, SCENARIO_TRAIT_LABEL } from "@/lib/difficulty";
import { flyLine } from "@/lib/drill/lineFlight";
import { RISE_FADE, riseDelay } from "@/lib/drill/lineRise";
import { lastPick, rememberPick, usePassage } from "@/lib/drill/passage";
import { snd } from "@/lib/drill/snd";
import { holdScreen } from "@/lib/motion/screenHold";
import { Msg, Stand } from "@/components/ui/drill/art";

/** 줄 하나. AC-002 · AC-030의 네 항목 가운데 제목 · 소요 시간은 보이고, 유형 · 성향은 낭독에 둔다(바로 다음 난이도 화면에 보인다 — UX D-178). */
export type ScenarioBand = {
  id: string;
  title: string;
  /** 제목 옆 표(글자 — 색 단독 표기 금지 P-22). 고급 전용은 묶음 제목이 말하므로 낭독에만 둔다. */
  tags: readonly string[];
  /** 통화 첫마디 예시(글자) */
  callOpening?: string;
  /** 메신저 첫 메시지 */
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

// 시나리오 → 물건의 모양(list.css). 표에 없으면 민무늬 종이.
const FORM: Readonly<Record<string, string>> = {
  "institutional-impersonation": "notice",
  "bank-security-verify-scam": "screen",
  "proxy-purchase-noshow": "order",
  "tax-refund-scam": "env",
  "loan-refinance-scam": "flyer",
  "card-company-impersonation": "card",
  "kidnapping-threat": "dark",
  "reputation-blackmail-scam": "dark",
  "courier-customs-scam": "box",
  "asset-protection-notice-call": "file",
  "prosecution-cooperation-call": "seal",
  "family-accident-deepvoice": "wave",
  "grandchild-impersonation": "photo",
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function ScenarioPanelGroups({
  groups,
  onSelect,
  presetId,
}: {
  groups: readonly ScenarioPanelGroup[];
  /** 이동하지 않으면 false(덮개 0) */
  onSelect: (scenarioId: string) => boolean | void;
  presetId: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const from = usePassage("list");

  // 난이도에서 돌아오면 고르던 자리에서 거꾸로 날아온다. 문을 지나 막 들어왔으면 줄이 아래에서 차례로 떠오른다.
  useLayoutEffect(() => {
    const root = box.current?.closest<HTMLElement>(".drill");
    if (!root) return;
    const item = from.current === "level" ? root.querySelector<HTMLElement>(`[data-panel-key="${CSS.escape(lastPick().id)}"]`) : null;
    if (item) window.scrollTo(0, lastPick().y);
    if (reducedMotion()) return;
    if (item) {
      const flight = flyLine(item, root, true);
      if (!flight) return;
      root.classList.add("off", "now");
      const timer = window.setTimeout(() => root.classList.remove("off", "now"), 170);
      flight.done.then(() => flight.node.remove(), () => {});
      return () => {
        window.clearTimeout(timer);
        root.classList.remove("off", "now");
        flight.node.remove();
      };
    }
    if (from.current !== "who" && from.current !== "voice") return;
    const settle = getComputedStyle(root).getPropertyValue("--settle");
    const rising = [...root.querySelectorAll<HTMLElement>(".sub,.grp h2,.it")]
      .filter((x) => x.getBoundingClientRect().top < window.innerHeight)
      .flatMap((x, i, { length }) => {
        // 앞은 빠르게, 뒤로 갈수록 조금씩 늦게. 종이는 살짝 기울어 놓였다가 반듯해진다
        const o: KeyframeAnimationOptions = { delay: riseDelay(i, length), fill: "backwards" };
        const tilt = x.matches(".it") ? (i % 2 ? 1.4 : -1.2) : 0;
        return [
          x.animate([{ opacity: 0 }, { opacity: 1 }], { ...o, duration: RISE_FADE }),
          x.animate([{ transform: `translateY(34px) rotate(${tilt}deg)` }, { transform: "none" }], { ...o, duration: 320, easing: settle }),
        ];
      });
    return () => rising.forEach((animation) => animation.cancel());
  }, [from]);

  useEffect(() => {
    if (!presetId || from.current === "level") return;
    const el = document.querySelector<HTMLElement>(`[data-panel-key="${CSS.escape(presetId)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
    // 처음 한 번만(지목은 마운트 때 정해진다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    const button = event.currentTarget;
    snd("pick");
    rememberPick(id, Math.round(window.scrollY));
    if (onSelect(id) === false) return;
    // 글쇠로 고르면(detail 0) 바로 간다. 이동은 기다리지 않는다 — 날아가는 줄은 덮개 안에서 움직인다.
    if (event.detail === 0 || reducedMotion()) return;
    let landed: (value?: unknown) => void = () => {};
    const hold = holdScreen({ until: new Promise((resolve) => (landed = resolve)) });
    const screen = hold?.querySelector<HTMLElement>(".s-list");
    const flight = screen && flyLine(button, screen);
    if (!flight) return landed();
    screen.querySelector("main")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" });
    flight.done.then(landed, landed);
  };

  return (
    <div ref={box} className={`wrap ${groups.some((group) => group.items.some((item) => item.firstMessage)) ? "ms" : "v"}`}>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={group.id} className="grp">
          <h2 id={group.id} data-toc-target>
            {group.label}
            <span className="sr-only"> {group.items.length}개</span>
          </h2>
          <ul>
            {group.items.map((item) => (
              <li key={item.id}>
                <Line item={item} onClick={(event) => select(event, item.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Line({ item, onClick }: { item: ScenarioBand; onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  const preview = LIST_PREVIEW[item.id];
  const marked = (text: string) => {
    const [before, pen, after] = splitAtPen(text, preview?.pen);
    return (
      <>
        {before}
        {pen && <mark>{pen}</mark>}
        {after}
      </>
    );
  };
  const kakao = scenarios[item.id]?.surface === "kakao";
  const form = item.firstMessage ? (kakao ? "" : "s") : (FORM[item.id] ?? "");
  const shown = item.callOpening || item.firstMessage;
  const cue = item.firstMessage ? null : receivedCue(preview?.object);
  return (
    <button type="button" data-panel-key={item.id} onClick={onClick} className={`it ${form}`}>
      {item.firstMessage ? (
        <span className={kakao ? "ch" : ""}>
          {kakao && (
            <i aria-hidden="true">
              <Stand color="#3C5648" child={item.id.includes("child")} viewBox={`-3.4 ${item.id.includes("child") ? 2.2 : -0.6} 6.8 6.8`} />
            </i>
          )}
          <span className={`say ${kakao ? "" : "sms"}`}>
            {!kakao && (
              <span className="f">
                <Msg color="#BFD6C9" />
                문자
              </span>
            )}
            <span className="sr-only">{item.firstMessage.label} </span>
            {marked(item.firstMessage.text)}
          </span>
        </span>
      ) : item.callOpening ? (
        <span className="q">
          <span className="sr-only">통화 첫마디 예시 </span>“{marked(penSentence(item.callOpening, preview?.pen))}”
        </span>
      ) : (
        <>
          {/* 협박 전화는 번호가 먼저 보인다(카탈로그의 발신 표시 그대로) */}
          {form === "dark" && (
            <span className="f">
              <svg viewBox="0 0 24 24" fill="#BFD6C9" aria-hidden="true">
                <path d="M6.600 10.800a15 15 0 0 0 6.600 6.600l2.200-2.200c.3-.3.7-.4 1-.2 1.100.4 2.300.6 3.600.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.400-1 1-1h3.500c.6 0 1 .4 1 1 0 1.300.2 2.500.6 3.600.1.300 0 .7-.2 1z" />
              </svg>
              {scenarios[item.id]?.callerLabel}
            </span>
          )}
          <span className="q t">{item.fraudType}</span>
        </>
      )}
      <span className="m">
        <span>
          {item.title}
          {item.tags.map((tag) =>
            tag === ADVANCED_ONLY_TAG ? (
              <span key={tag} className="sr-only">
                , {tag}
              </span>
            ) : (
              <span key={tag}>
                {" "}
                <span className="tag">{tag}</span>
              </span>
            ),
          )}
        </span>
        <span>
          <span className="sr-only">소요 시간 </span>
          {item.duration}
        </span>
      </span>
      {/* 유형과 성향은 난이도 화면에 보인다. 여기서는 낭독에만 남기되, 첫마디를 숨긴 훈련(부담이 큰 것)은 성향을 글로 보인다 */}
      {shown && <span className="sr-only">{item.fraudType}. </span>}
      <span className={shown ? "sr-only" : "c"}>
        <span className="sr-only">{SCENARIO_TRAIT_LABEL}: </span>
        {item.trait}
      </span>
      {cue && (
        <span className="c">
          <span>
            이어서 {cue[0]} · {cue[1]}
          </span>
          <b>{cue[2]}</b>
        </span>
      )}
    </button>
  );
}

/** 이어서 받게 되는 것 하나 — [어디에, 무엇이, 값]. */
function receivedCue(object: ListObject | undefined): readonly [string, string, string] | null {
  if (!object) return null;
  if (object.kind === "sms") return ["문자", object.line, object.big];
  if (object.kind === "transfer") return ["이체 화면", object.rows[0][0], object.rows[0][1]];
  return ["화면", "적으라는 칸", object.field];
}
