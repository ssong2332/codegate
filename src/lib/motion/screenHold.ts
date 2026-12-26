// 화면 이어짐(UX D-180) — 앞 화면을 body 위에 남겨 두고, 다음 화면이 **실제로 그려진 뒤** 걷는다. panelExpand.ts와 같은 틀이다.
//
// 앱에서 흰 화면이 끼는 자리는 둘이다: ① 게이트가 확인하는 동안의 `null`(동의 → 나이 → 유형이 이어서 넘어갈 때도) ② template.tsx의 페이드.
// 동작: ① `holdScreen()` — 지금 화면을 복제해(또는 장면이 만든 노드를) 덮개에 담는다. 이동은 부른 쪽이 바로 한다(이동을 늦추지 않는다).
//       ② 다음 화면의 `Drill`이 붙으면 `releaseHold()` — 두 프레임 뒤 걷는다. `until`이 있으면 그것(장면이 끝남)도 함께 기다린다.
//       ③ 덮개가 있는 동안 template.tsx는 페이드를 하지 않는다.
// ⛔ 훈련 화면으로 가는 이동에는 쓰지 않는다 — 그래도 들어가면 template.tsx가 `dropHold()`로 바로 걷는다.
// shortcut: 복제본의 <canvas>는 비어 보인다 — 그런 화면은 `node`로 넘길 것.

/** 다음 화면이 끝내 안 붙어도(이동 실패 · 끊긴 연결) 덮인 채 남지 않게. */
export const HOLD_SAFETY_MS = 5000;

type Hold = { el: HTMLElement; until: Promise<unknown>; safety: number; releasing: boolean };
let current: Hold | null = null;

/** 덮개 하나 — 안쪽은 초점을 못 받고(inert), 누름은 바깥 덮개가 받아 멈춘다(뒤의 화면을 두 번 누르지 않는다). */
function cover(content: Node, still = false): HTMLElement {
  const el = document.createElement("div");
  el.className = `drill drill-hold${still ? " drill-still" : ""}`;
  el.setAttribute("aria-hidden", "true");
  const inner = document.createElement("div");
  inner.inert = true;
  inner.append(content);
  el.append(inner);
  return el;
}

/** 지금 `.drill` 화면을 그 모습 그대로 굳혀 복제한다. 돌려주는 함수를 부르면 body 위에 덮는다(걷는 것은 부른 쪽). */
export function stillScreen(): (() => HTMLElement) | null {
  const screen = document.querySelector<HTMLElement>(".page-enter .drill");
  if (!screen) return null;
  // 끝 모습으로 멈춰 있는 움직임(fill: both)은 복제되지 않는다 — 인라인 스타일로 굳힌 뒤 복제한다.
  for (const animation of screen.getAnimations?.({ subtree: true }) ?? []) {
    try {
      animation.commitStyles();
    } catch {
      // 화면에 그려지지 않은 요소 — 굳힐 모습이 없다.
    }
  }
  const el = cover(screen.cloneNode(true), true);
  const y = window.scrollY;
  return () => {
    document.body.append(el);
    el.scrollTop = y; // 덮개가 스크롤 상자라 안쪽 sticky도 같은 자리에 선다.
    return el;
  };
}

/**
 * 앞 화면을 덮개로 남긴다. 돌려주는 덮개는 `.drill`이라 장면을 그 안에서 계속 움직일 수 있다(화면이 떼어져도 산다).
 * @param node 장면이 직접 만든 노드(옮겨 담는다 — ⛔ React가 그린 노드는 넘기지 않는다). 없으면 지금 `.drill` 화면을 복제한다.
 * @param until 이것이 끝나기 전에는 걷지 않는다(예: 전화 속으로 들어가는 1.9초).
 */
export function holdScreen({ node, until = Promise.resolve() }: { node?: HTMLElement; until?: Promise<unknown> } = {}): HTMLElement | null {
  const put = node ? () => document.body.appendChild(cover(node)) : stillScreen();
  if (!put) return null;
  dropHold();
  const el = put();
  current = { el, until, safety: window.setTimeout(dropHold, HOLD_SAFETY_MS), releasing: false };
  return el;
}

export function isHolding(): boolean {
  return current !== null;
}

/** 다음 화면이 그려졌다 — 두 프레임 뒤(그 화면이 실제로 칠해진 뒤) 걷는다. 덮개가 없으면 아무것도 안 한다. */
export function releaseHold(): void {
  const hold = current;
  if (!hold || hold.releasing) return;
  hold.releasing = true;
  void hold.until
    .catch(() => undefined)
    .then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (current === hold) dropHold();
        }),
      ),
    );
}

/** 바로 걷는다. */
export function dropHold(): void {
  if (!current) return;
  window.clearTimeout(current.safety);
  current.el.remove();
  current = null;
}
