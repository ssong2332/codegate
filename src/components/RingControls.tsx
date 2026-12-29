"use client";

// 수신 화면의 받기 · 거절 — 첫 벨(play 화면)과 다시 걸려 온 전화(`CallLegScreens`)가 같은 조작을 쓴다(2026-12-24 play 화면에서 옮김).
//
// | 기기 | 모습 | 움직임 | 근거 |
// |---|---|---|---|
// | iOS형 | 어두운 트랙 · 흰 손잡이 + 초록 수화기 | 글자가 왼→오로 반짝임 · 밀면 글자가 옅어짐 · 덜 밀고 놓으면 되돌아감 | iOS 26 · 27 수신 화면 그림(Vodafone 기기 안내) · 반짝임 속도와 옅어짐은 추정 |
// | One UI형 | 초록 받기 왼쪽 · 빨강 거절 오른쪽 | 누르면 둘레에 큰 원이 퍼지고 그 원 밖으로 밀면 동작 | 갤럭시 S26 수신 화면 그림 · 큰 원은 One UI 안내 글(TechBone — 최신 판은 확인 못 함, 추정) |
//
// 되돌아가는 곡선은 두 회사 공식 기본값(`globals.css` `data-call-motion`). iOS형 거절 원은 실제 잠금 화면에 없지만 늘 끝낼 수 있어야 해서 둔다(AC-006).
import { useRef, useState } from "react";
import { lowerTextColor, type CallSkinTokens } from "@/lib/phone/skinTokens";
import { createSwipeAnswer, type SwipeAnswerController } from "@/lib/phone/swipeAnswer";
import PhoneIcon from "./PhoneIcon";

// 2026-10-21(실기 신고 — 두 스킨 통화 화면이 같아 보임) — 밀기 표시 상한(근사). iOS형 슬라이더 = 트랙(최대 340px · 안쪽
// 여백 4px)에서 받기 원(76px)이 375px 화면 기준 끝까지 가는 거리. One UI형 = 원이 제자리에서 벗어나는 최대 거리.
const IOS_SLIDE_MAX_PX = 243;
const ONE_UI_RING_DRAG_MAX_PX = 56;

/** One UI형 큰 원 — 원 밖 48px(`-inset-12`)이 실제 받기 판정 거리(`SWIPE_ACCEPT_MIN_PX`)다. 누르고 있을 때만 퍼진다. */
function DragHalo({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-12 rounded-full bg-white/[0.14] transition duration-[var(--call-dur)] ease-[var(--call-ease)] ${
        on ? "" : "scale-[0.44] opacity-0"
      }`}
    />
  );
}

export default function RingControls({
  tokens,
  onAnswer,
  onDecline,
  declineEndsTraining = false,
}: {
  tokens: CallSkinTokens;
  onAnswer: () => void;
  onDecline: () => void;
  /** 첫 벨의 거절은 훈련을 끝낸다. 다시 걸려 온 전화의 거절은 그 전화만 끝낸다. */
  declineEndsTraining?: boolean;
}) {
  const ios = tokens.layout === "ios";
  const swipeAnswerRef = useRef(createSwipeAnswer());
  // 거절 원도 같은 상태 기계(밀기 48px 또는 누르기 → pointerup/click 1회).
  const swipeDeclineRef = useRef(createSwipeAnswer());
  const ringDragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [ringDrag, setRingDrag] = useState<{ target: "accept" | "decline"; dx: number; dy: number } | null>(null);

  // 2026-10-21(실기 신고) — 밀기 중 원이 손가락을 따라오는 표시. iOS형 = 받기 원이 트랙 안에서 오른쪽으로만 ·
  // One UI형 = 두 원이 어느 방향이든 최대 56px. 판정(48px · pointerup에서 받기)은 `swipeAnswer.ts` 상태 기계만 한다.
  const beginRingDrag = (target: "accept" | "decline", x: number, y: number) => {
    ringDragOriginRef.current = { x, y };
    setRingDrag({ target, dx: 0, dy: 0 });
  };
  const followRingDrag = (target: "accept" | "decline", x: number, y: number) => {
    const origin = ringDragOriginRef.current;
    if (!origin) return;
    setRingDrag({ target, dx: x - origin.x, dy: y - origin.y });
  };
  // ⭐ 2026-10-21 실측(로컬 375×812 · 마우스 밀기) — 밀기로 받으면 pointerup 안에서 화면이 통화 중으로 바뀌어 받기 버튼이
  // 사라지고, 브라우저가 뒤이어 보내는 click이 **새로 그려진 음소거 버튼**에 떨어졌다(로그: pointerdown·pointerup = 전화 받기 →
  // click = 음소거). 상태 기계의 "다음 click 무시"는 받기 버튼에만 걸려 있어 못 막는다 ⇒ 밀기로 판정된 놓기 직후 click 1회를
  // 문서 단위로 삼킨다. 터치 기기는 밀기 뒤 click을 보내지 않으므로 600ms 뒤 스스로 풀린다(다음 진짜 탭을 먹지 않게).
  // 판정은 상태 기계의 것(`isArmed` — 이동 중 한 번이라도 48px)을 그대로 쓴다(리뷰 Major 2 — 놓은 위치만 보면 어긋난다).
  // 삼킨 click · 시한 만료 어느 쪽이든 상태 기계의 "다음 click 무시" 플래그를 비운다(리뷰 Major 1 — 낡은 플래그가 다음 받기 탭을 먹지 않게).
  const swallowClickAfterSwipe = (controller: SwipeAnswerController) => {
    if (!controller.isArmed()) return;
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer); // click이 이벤트 루프 뒤에 와서 아래 const는 이미 초기화돼 있다.
      controller.click(() => {}); // 밀기 뒤 남은 무시 플래그만 소비한다(받기 · 거절을 다시 부르지 않는다).
      endRingDrag();
    };
    const block = (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
      settle();
    };
    document.addEventListener("click", block, { capture: true, once: true });
    const timer = window.setTimeout(() => {
      document.removeEventListener("click", block, { capture: true });
      settle();
    }, 600);
  };
  const endRingDrag = () => {
    ringDragOriginRef.current = null;
    setRingDrag(null);
  };
  // 좁은 화면(예: 320px)에선 트랙이 짧다 — 트랙 폭(최대 340 · 좌우 여백 48) − 안쪽 여백 8 − 원 76(리뷰 Minor 5).
  const slideMax =
    typeof window === "undefined" ? IOS_SLIDE_MAX_PX : Math.max(0, Math.min(IOS_SLIDE_MAX_PX, Math.min(340, window.innerWidth - 48) - 8 - 76));
  const slidePx = ios && ringDrag?.target === "accept" ? Math.min(Math.max(ringDrag.dx, 0), slideMax) : 0;
  const ringDragStyle = (target: "accept" | "decline"): React.CSSProperties | undefined => {
    if (!ringDrag || ringDrag.target !== target) return undefined;
    if (ios) return target === "accept" ? { transform: `translateX(${slidePx}px)`, transition: "none" } : undefined;
    const length = Math.hypot(ringDrag.dx, ringDrag.dy);
    if (length === 0) return undefined; // 누르기만 한 동안은 눌림 모션을 그대로 둔다.
    const k = length > ONE_UI_RING_DRAG_MAX_PX ? ONE_UI_RING_DRAG_MAX_PX / length : 1;
    return { transform: `translate(${ringDrag.dx * k}px, ${ringDrag.dy * k}px)`, transition: "none" };
  };
  const circle =
    "relative flex shrink-0 touch-none items-center justify-center rounded-full shadow-lg transition duration-[var(--call-dur)] ease-[var(--call-ease)]";

  const declineButton = (
    <button
      type="button"
      onClick={() => swipeDeclineRef.current.click(onDecline)}
      aria-label={declineEndsTraining ? "전화 거절 — 훈련 종료" : "전화 거절"}
      onPointerDown={(event) => {
        swipeDeclineRef.current.down(event.clientX, event.clientY);
        beginRingDrag("decline", event.clientX, event.clientY);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        swipeDeclineRef.current.move(event.clientX, event.clientY);
        if (!ios) followRingDrag("decline", event.clientX, event.clientY);
      }}
      onPointerUp={() => swipeDeclineRef.current.up(onDecline)}
      onPointerUpCapture={() => swallowClickAfterSwipe(swipeDeclineRef.current)}
      onPointerCancel={() => swipeDeclineRef.current.cancel()}
      onLostPointerCapture={endRingDrag}
      className={`${circle} active:scale-95 ${ios ? "h-[68px] w-[68px]" : "h-[76px] w-[76px]"}`}
      style={{ backgroundColor: tokens.end, color: tokens.roundIcon, ...ringDragStyle("decline") }}
    >
      <PhoneIcon name="end-call" size={ios ? 30 : 32} />
    </button>
  );
  const acceptButton = (
    <button
      type="button"
      // 누르기 · 키보드(Enter/Space → click)는 종전대로 click에서 받는다. 바로 앞에서 밀기로 받았으면 그 click 1회만 무시.
      onClick={() => swipeAnswerRef.current.click(onAnswer)}
      aria-label="전화 받기"
      // §89.5 ⓑ(UX D-132 (5) ⓑ) — **밀기**도 받는다. 밀기 = 누른 채 48px 이상 이동.
      // ⭐ 독립 QA Major — pointermove는 사용자 활성화가 아니다. move에서는 판정만 하고, 받기(= 동기 오디오 prime ·
      // resume)는 활성화 이벤트인 pointerup 안에서 한다. `touch-none` — 밀기 중 스크롤이 가져가지 않게.
      onPointerDown={(event) => {
        swipeAnswerRef.current.down(event.clientX, event.clientY);
        beginRingDrag("accept", event.clientX, event.clientY);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        swipeAnswerRef.current.move(event.clientX, event.clientY);
        followRingDrag("accept", event.clientX, event.clientY);
      }}
      onPointerUp={() => swipeAnswerRef.current.up(onAnswer)}
      onPointerUpCapture={() => swallowClickAfterSwipe(swipeAnswerRef.current)}
      onPointerCancel={() => swipeAnswerRef.current.cancel()}
      onLostPointerCapture={endRingDrag}
      className={`${circle} h-[76px] w-[76px] ${ios ? "" : "active:scale-95"} ${tokens.ringStyle === "accept-pulse" ? "call-accept-pulse" : ""}`}
      // iOS형 손잡이는 흰 원 + 초록 수화기 — 초록 원 + 흰 수화기의 두 색을 맞바꿔 대비가 같다(G456 `acceptIcon`).
      style={{
        backgroundColor: ios ? tokens.roundIcon : tokens.accept,
        color: ios ? tokens.accept : tokens.roundIcon,
        ...ringDragStyle("accept"),
      }}
    >
      <PhoneIcon name="accept-call" size={32} />
    </button>
  );
  const caption = (text: string) => (
    <span className="relative text-[15px]" style={{ color: lowerTextColor(tokens) }}>
      {text}
    </span>
  );

  if (ios) {
    // 위 거절 원 하나 · 아래 **밀어서 받기 슬라이더**. 받기 원을 눌러도 받는다(어르신 접근성 · §89.5 ⓑ).
    return (
      <div className="call-enter flex flex-col items-center gap-9 px-6">
        <div className="flex flex-col items-center gap-2">
          {declineButton}
          {caption("거절")}
        </div>
        <div
          className="relative flex h-[84px] w-full max-w-[340px] items-center rounded-full p-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.10)]"
          style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
        >
          <span
            aria-hidden="true"
            className="call-slide-text pointer-events-none absolute inset-0 flex items-center justify-center pl-16 text-[19px]"
            style={{ opacity: Math.max(0, 1 - slidePx / (slideMax * 0.5 || 1)) }}
          >
            밀어서 받기
          </span>
          {acceptButton}
        </div>
      </div>
    );
  }
  // One UI형 · 기본 — **왼쪽 초록 받기 · 오른쪽 빨강 거절**. 두 원 모두 밀어서(48px) 또는 눌러서 동작한다.
  return (
    <div className="call-enter">
      <div className="flex justify-between px-12">
        <div className="flex flex-col items-center gap-2">
          <div className="relative">
            <DragHalo on={ringDrag?.target === "accept"} />
            {acceptButton}
          </div>
          {caption("받기")}
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="relative">
            <DragHalo on={ringDrag?.target === "decline"} />
            {declineButton}
          </div>
          {caption("거절")}
        </div>
      </div>
      <p aria-hidden="true" className="mt-4 text-center text-[16px]" style={{ color: lowerTextColor(tokens) }}>
        밀거나 눌러서 받기
      </p>
    </div>
  );
}
