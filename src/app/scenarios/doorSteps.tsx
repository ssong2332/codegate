// 문으로 고르는 세 화면(유형 · 체험 · 목소리 방식)의 내용과 그림 — 지금 화면과, 앞 화면의 문 안에 미리 보이는 화면이 같은 것을 그린다(UX D-178).
import type { CSSProperties, ReactNode } from "react";
import flood0 from "@/assets/drill/flood0.webp";
import flood1 from "@/assets/drill/flood1.webp";
import flood2 from "@/assets/drill/flood2.webp";
import gate0 from "@/assets/drill/gate0.webp";
import gate1 from "@/assets/drill/gate1.webp";
import gate2 from "@/assets/drill/gate2.webp";
import pic0 from "@/assets/drill/pic0.webp";
import pic1 from "@/assets/drill/pic1.webp";
import pic2 from "@/assets/drill/pic2.webp";
import pic3 from "@/assets/drill/pic3.webp";
import SelectScreenHeader from "@/components/SelectScreenHeader";
import { Pic } from "@/components/ui/drill/parts";
import { LIST_TITLE } from "@/lib/design/scenarioSelectCopy";
import type { TrainingType } from "@/lib/recording";
import type { DoorKey } from "./doorScene";

/** 방의 빛 — 흰 벽 · 깊은 초록(전화) · 서늘한 청록(문자 · 목소리) · 흰 목록. */
type Light = "day" | "night" | "cool" | "list";
const GATE = { day: gate0, night: gate1, cool: gate2 } as const;
const FLOOD = { night: flood0, cool: flood1, list: flood2 } as const;

export type Door = {
  k: DoorKey;
  /** 이 문이 이어지는 방 = 틈으로 새는 빛의 색 */
  lead: Exclude<Light, "day">;
  /** 휴대폰 화면 안(장식 — 낭독하지 않는다) */
  leaf: ReactNode;
  title: ReactNode;
  sub: string;
  /** 넓은 화면에만 보이는 수법 */
  kinds?: readonly string[];
  last?: boolean;
};
export type Step = {
  name: "type" | "who" | "voice";
  light: Exclude<Light, "list">;
  at: string;
  title: ReactNode;
  lead?: string;
  /** 문 말고 글이 쓰는 높이(px) — 문의 크기를 정한다 */
  used: number;
  doors: readonly [Door, Door];
};

/** 체험 선택(UX-026). 목적지의 방: 본인 체험 = 목록, 보내기 = 보이스면 목소리 방식 · 메신저면 목록. */
export function whoStep(type: TrainingType): Step {
  const messenger = type === "messenger";
  return {
    name: "who",
    light: messenger ? "cool" : "night",
    at: `${messenger ? "메신저피싱" : "보이스피싱"} › ② 체험 선택`,
    title: <>이 유형,<br /> 어떻게 체험할까요?</>,
    lead: "직접 훈련해볼지, 지인에게 링크로 보내 테스트해볼지 골라주세요.",
    used: 375,
    doors: [
      { k: "self", lead: "list", leaf: <Pic className="pic" src={pic0} />, title: <>본인이 <br />체험</>, sub: "직접 훈련해봅니다" },
      { k: "send", lead: messenger ? "list" : "cool", leaf: <Pic className="pic" src={pic1} />, title: <>지인에게 <br />보내기</>, sub: "지인에게 링크로 보내 테스트합니다" },
    ],
  };
}

/** 보이스피싱 목소리 방식(UX-016) — 보내기에서만 지나간다. */
export function voiceStep(last: "clone" | "generic" | null = null): Step {
  return {
    name: "voice",
    light: "cool",
    at: "보이스피싱 › ③ 방식",
    title: <>지인에게 어떤<br /> 목소리로 보낼까요?</>,
    lead: "내 목소리(딥보이스)로 보낼지, 기본 AI 음성으로 보낼지 골라주세요. 고르면 바로 다음 단계로 넘어갑니다.",
    used: 448,
    doors: [
      { k: "clone", lead: "list", leaf: <Pic className="pic" src={pic2} />, title: <>내 목소리 <br />복제</>, sub: "내 목소리 1분 녹음 후, 지인에게 그 목소리(딥보이스)로 걸려오는 전화를 보냅니다", last: last === "clone" },
      { k: "generic", lead: "list", leaf: <Pic className="pic" src={pic3} />, title: <>기본 <br />AI 음성</>, sub: "녹음 없이, 지인에게 기본 AI 음성으로 걸려오는 전화를 보냅니다", last: last === "generic" },
    ],
  };
}

/** 화면 하나 — 벽 · 머리 · 문 둘. 자리와 크기는 type.css, 구멍과 바닥선은 doorScene.ts가 잰다. */
export function DoorRoom({ step, low }: { step: Step; low?: ReactNode }) {
  return (
    <div className={`scr ${step.light} at-${step.name}`}>
      <div className="bg" />
      <SelectScreenHeader step={step.at} title={step.title}>
        {step.lead}
      </SelectScreenHeader>
      <div className="pair" style={{ "--used": `${step.used}px` } as CSSProperties}>
        {step.doors.map((door, i) => (
          <button key={door.k} type="button" className={`door d-${door.lead}${i ? " r" : ""}`} data-k={door.k}>
            <span className="fr" aria-hidden="true">
              <span className="glow" />
              <span className="leaf">
                {door.leaf}
                <span className="pill" />
              </span>
              <Pic className="gate" src={GATE[step.light]} />
              <Pic className="leak lit" src={FLOOD[door.lead]} />
              <span className="spill" />
            </span>
            {door.last && <span className="last">지난번 선택</span>}
            <span className="sign">{door.title}</span>
            <small>
              {door.sub}
              {door.kinds && (
                <span className="kinds">
                  {door.kinds.map((kind) => (
                    <span key={kind} style={{ display: "block" }}>
                      {kind}
                    </span>
                  ))}
                </span>
              )}
            </small>
          </button>
        ))}
      </div>
      {low && <div className="low">{low}</div>}
      <div className="dim" />
    </div>
  );
}

/** 문을 지나 도착하는 목록의 흰 바탕과 제목 자리(진짜 화면은 목록이 이어받는다). */
export function ListRoom({ type }: { type: TrainingType }) {
  return (
    <div className="scr list">
      <div className="bg" />
      <div className="bar">
        <span className="back" />
      </div>
      <div className="head">
        <h1>{LIST_TITLE[type]}</h1>
      </div>
      <div className="dim" />
    </div>
  );
}
