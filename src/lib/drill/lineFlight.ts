// 고른 줄의 말이 다음 화면의 첫마디 칸으로 날아간다(UX D-178) — 확정 원본 `list.html`의 `fly`. 자리와 크기는 level.css의 `.first`와 같다.
// 노드는 React 밖에서 만든다 — 덮개(screenHold)에 담아 화면이 바뀌어도 이어진다.

/**
 * @param item 목록의 줄(그 안의 `.q` · `.say`가 말이다). @param host 붙일 곳(`.s-list` 안이어야 모양이 있다). @param back 거꾸로 제자리로.
 * @returns 만든 노드와 다 움직인 때. 말이 없는 줄(첫마디를 숨긴 훈련)이면 null.
 */
export function flyLine(item: HTMLElement, host: HTMLElement, back = false): { node: HTMLElement; done: Promise<unknown> } | null {
  const src = item.querySelector<HTMLElement>(".q:not(.t),.say"), wrap = item.closest<HTMLElement>(".wrap");
  if (!src || !wrap) return null;
  const r = src.getBoundingClientRect(), B = wrap.getBoundingClientRect(), p = parseFloat(getComputedStyle(wrap).paddingLeft);
  const wide = innerWidth >= 900, cut = wide ? Math.max(0, B.width - 1000) / 2 : 0, width = wide ? 510 + 2 * p : B.width, low = innerHeight <= 700 && !wide;
  const message = src.matches(".say");

  const g = document.createElement("div");
  g.className = "fly";
  g.setAttribute("aria-hidden", "true");
  g.style.cssText = `left:${B.left + cut + p}px;width:${width - 2 * p}px;top:${wide ? 101 : low ? 84 : 94}px`;
  const cap = Object.assign(document.createElement("span"), { className: "cap", textContent: message ? "첫 메시지 예시" : "통화 첫마디 예시" });
  const q = document.createElement("span");
  q.className = "q";
  q.append(...src.cloneNode(true).childNodes);
  q.querySelectorAll(".sr-only,.f").forEach((e) => e.remove());
  g.append(cap, q);
  host.append(g);

  // 다음 화면의 칸(말 + 무대)만큼 아래로 자란다
  const h0 = g.offsetHeight;
  const h1 = wide ? Math.max(h0, Math.min(476, innerHeight - 300)) : h0 + (low ? 16 + Math.min(170, Math.max(96, innerHeight - 496)) : 13 + Math.min(255, Math.max(100, innerHeight - 649)));
  g.style.height = h1 + "px";
  const dy = r.top - g.getBoundingClientRect().top - (message ? 0 : cap.offsetHeight + (low ? 10 : 18));
  const o: KeyframeAnimationOptions = { duration: 380, fill: "both", direction: back ? "reverse" : "normal" }, easing = "cubic-bezier(.55,0,.12,1)";
  const shut = `inset(0 0 ${h1 - h0}px 0 round 4px 18px 18px 18px)`;
  // 그 자리에서 검은 유리가 켜지고 → 옮겨 가며 노랑이 그어진다. 돌아올 때는 똑같이 거꾸로
  g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1 }], o);
  g.querySelector("mark")?.animate([{ backgroundSize: "0 3px" }, { backgroundSize: "0 3px", offset: 0.35 }, { backgroundSize: "100% 3px" }], o);
  g.animate([{ clipPath: shut }, { clipPath: shut, offset: 0.35 }, { clipPath: "inset(0 round 4px 18px 18px 18px)" }], { ...o, easing });
  return { node: g, done: g.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { ...o, easing }).finished };
}
