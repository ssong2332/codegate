/** `drill.css`의 움직임 곡선(--settle · --out …)을 Web Animations에 넣을 값으로 — `linear()`를 모르는 브라우저에서는 `ease-out`(그대로 넣으면 `animate`가 예외를 던져 장면이 멈춘다). */
export function easeOf(within: Element, name: "out" | "heavy" | "settle" | "pass" | "leave"): string {
  const curve = getComputedStyle(within.closest(".drill") ?? within).getPropertyValue(`--${name}`).trim();
  return curve && CSS.supports("animation-timing-function", curve) ? curve : "ease-out";
}
