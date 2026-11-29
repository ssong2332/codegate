// W6+c — 선택 칩(button). 기존 `Chip`은 표시 전용이라 따로 둔다(docs/ux/challenge-custom-create.md 10절).
// 선택 표시 = 남색 채움 + 체크 + `aria-checked`/`aria-pressed`(색 단독 금지 P-22). 비활성(`unavailable`)은 회색 · `aria-disabled` ·
// 누르면 아무 일 없음(`disabled` 속성을 쓰지 않아 포커스는 닿고 이유 글을 읽을 수 있다).
import type { ReactNode } from "react";

type ChoiceChipProps = {
  children: ReactNode;
  selected: boolean;
  onClick: () => void;
  /** radio = 해제 없는 단일 선택 · toggle = 다시 누르면 해제(`aria-pressed`). */
  kind?: "radio" | "toggle";
  unavailable?: boolean;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
};

export default function ChoiceChip({ children, selected, onClick, kind = "radio", unavailable = false, disabled = false, describedBy, className = "" }: ChoiceChipProps) {
  const state = unavailable
    ? "border-line bg-neutral-tint text-ink-sub opacity-70"
    : selected
      ? "border-brand bg-brand-tint text-brand"
      : "border-line bg-white text-ink";
  return (
    <button
      type="button"
      {...(kind === "radio" ? { role: "radio" as const, "aria-checked": selected } : { "aria-pressed": selected })}
      aria-disabled={unavailable || undefined}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => {
        if (!unavailable) onClick();
      }}
      className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[8px] border-2 px-3 text-[17px] font-bold [word-break:keep-all] ${state} ${className}`}
    >
      {selected && !unavailable && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}
