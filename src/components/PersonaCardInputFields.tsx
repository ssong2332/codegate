"use client";

// §88(UX D-131 (1)~(3) · DECISIONS #199) — "이번 훈련 속 내 정보" / "받는 분 정보" 선택 입력 블록.
// self = UX-029 난이도 화면 · send = UX-019 챌린지 만들기 화면에서 같은 블록을 쓰고 제목 · 안내만 모드로 가른다.
// ⭐ 처음부터 펼쳐져 있고 모든 칸이 비어 있다(접기 토글 0 — OQ-U98). 필수 표시 0(전부 선택) · 가상 값 안내(`privacy`)는 첫 칸보다 앞.
// ⭐ UX D-133 (1) — 블록이 나타나는 순간(고급 × 대상 시나리오 선택 · send 화면 진입) 블록으로 스크롤한다(reduced-motion = 즉시).
//    포커스는 옮기지 않고(키보드 팝업 0) 제목만 스크린리더에 읽힌다. "끝까지 스크롤해야 버튼 활성화" 방식은 쓰지 않는다.
// ⭐ §93(UX D-136) — 카드 종류(`kind`)가 칸을 정한다: 기관형 = 이름 · 출생 연도 · 생일 · 사는 곳 · 하는 일(P6) / 본인 협박형 = 같은 칸 /
//    자녀 협박형 = 자녀 이름 · 자녀 학년 · 자녀가 다니는 학원만(자녀 칸은 자녀 납치 협박에만).
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  PERSONA_BIRTH_DAY_OPTIONS,
  PERSONA_BIRTH_MONTH_OPTIONS,
  PERSONA_CHILD_ACADEMY_OPTIONS,
  PERSONA_CHILD_GRADE_OPTIONS,
  PERSONA_INPUT_COPY,
  PERSONA_INPUT_FIELDS,
  personaJobOptionsFor,
  PERSONA_REGION_OPTIONS,
  personaInputGuide,
  personaRevealScroll,
  type PersonaCardForm,
  type PersonaCardKind,
} from "@/lib/personacard/personaCardInput";

type PersonaCardInputFieldsProps = {
  mode: "self" | "send";
  /** §93 — 부재 = 기관형(종전 칸). */
  kind?: PersonaCardKind;
  value: PersonaCardForm;
  onChange: (next: PersonaCardForm) => void;
  disabled?: boolean;
  /** ⭐ 2026-11-08 — 같은 블록 맨 아래에 덧붙일 칸(거래 은행 · 잔액 — `CardAccountFields`). 부재 = 종전 그대로. */
  extra?: ReactNode;
};

const FIELD_CLASS =
  "min-h-[52px] rounded-[8px] border-[1.5px] border-line-strong bg-white px-4 py-3 text-[18px] text-ink focus:border-brand focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50";

/** 첫 문장("…가상의 값을 넣어 주세요.")의 끝 — 여기까지만 굵게 그린다. */
const PRIVACY_LEAD_END = PERSONA_INPUT_COPY.privacy.indexOf(".") + 1;

export default function PersonaCardInputFields({ mode, kind = "identity", value, onChange, disabled, extra }: PersonaCardInputFieldsProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const birthdayHintId = `${id}-birthday-hint`;
  const childHintId = `${id}-child-hint`;
  const title = mode === "self" ? PERSONA_INPUT_COPY.selfTitle : PERSONA_INPUT_COPY.sendTitle;
  const sectionRef = useRef<HTMLElement>(null);
  const [announced, setAnnounced] = useState(false);

  // UX D-133 (1) — 나타난 직후 1회: 블록이 화면 밖이면 스크롤 · 제목 낭독(포커스 이동 0).
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const section = sectionRef.current;
      if (!section) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior = personaRevealScroll(section.getBoundingClientRect(), window.innerHeight, reducedMotion);
      if (behavior) section.scrollIntoView({ behavior, block: "start" });
      setAnnounced(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleId}
      /* 2열은 넓은 `@container` 안에서만(난이도 화면 PC) — 챌린지 만들기 화면은 종전 한 줄 그대로. */
      className="flex scroll-mt-28 flex-col gap-3 rounded-[8px] border-[1.5px] border-line bg-white p-4 @3xl:grid @3xl:grid-cols-2 @3xl:gap-x-6 @3xl:p-5"
    >
      <p aria-live="polite" className="sr-only">
        {announced ? title : ""}
      </p>
      <h2 id={titleId} className="text-[17px] font-bold leading-[1.4] text-ink @3xl:col-span-2">
        {title}
      </h2>
      {/* 어르신이 진짜 생년월일 · 잔액을 넣기 전에 읽도록 첫 칸보다 앞에 둔다. */}
      <div className="rounded-[8px] border-[1.5px] border-caution/40 bg-caution-tint p-3 @3xl:col-span-2">
        <p className="text-[16px] leading-relaxed text-ink-sub [word-break:keep-all]">
          <strong className="block text-[17px] font-bold text-ink">{PERSONA_INPUT_COPY.privacy.slice(0, PRIVACY_LEAD_END)}</strong>
          {PERSONA_INPUT_COPY.privacy.slice(PRIVACY_LEAD_END)}
        </p>
      </div>
      <p className="text-[17px] leading-relaxed text-ink-sub @3xl:col-span-2">{personaInputGuide(mode, kind)}</p>

      {kind === "child-threat" ? (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.childName.label}</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={20}
              value={value.childName}
              onChange={(event) => onChange({ ...value, childName: event.target.value })}
              placeholder={PERSONA_INPUT_FIELDS.childName.placeholder}
              disabled={disabled}
              className={FIELD_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.childGrade.label}</span>
            <select
              aria-describedby={childHintId}
              value={value.childGrade}
              onChange={(event) => onChange({ ...value, childGrade: event.target.value })}
              disabled={disabled}
              className={FIELD_CLASS}
            >
              <option value="">{PERSONA_INPUT_FIELDS.childGrade.noneLabel}</option>
              {PERSONA_CHILD_GRADE_OPTIONS.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.childAcademy.label}</span>
            <select
              aria-describedby={childHintId}
              value={value.childAcademy}
              onChange={(event) => onChange({ ...value, childAcademy: event.target.value })}
              disabled={disabled}
              className={FIELD_CLASS}
            >
              <option value="">{PERSONA_INPUT_FIELDS.childAcademy.noneLabel}</option>
              {PERSONA_CHILD_ACADEMY_OPTIONS.map((academy) => (
                <option key={academy} value={academy}>
                  {academy}
                </option>
              ))}
            </select>
          </label>
          <p id={childHintId} className="text-[15px] leading-relaxed text-ink-sub @3xl:self-center">
            {PERSONA_INPUT_COPY.childHint}
          </p>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.name.label}</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={20}
              value={value.name}
              onChange={(event) => onChange({ ...value, name: event.target.value })}
              placeholder={PERSONA_INPUT_FIELDS.name.placeholder}
              disabled={disabled}
              className={FIELD_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.birthYear.label}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={value.birthYear}
              onChange={(event) => onChange({ ...value, birthYear: event.target.value.replace(/\D/g, "") })}
              placeholder={PERSONA_INPUT_FIELDS.birthYear.placeholder}
              disabled={disabled}
              className={FIELD_CLASS}
            />
          </label>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.birthday.label}</legend>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={PERSONA_INPUT_FIELDS.birthday.monthLabel}
                aria-describedby={birthdayHintId}
                value={value.birthMonth}
                onChange={(event) => onChange({ ...value, birthMonth: event.target.value })}
                disabled={disabled}
                className={FIELD_CLASS}
              >
                <option value="">{PERSONA_INPUT_FIELDS.birthday.monthNone}</option>
                {PERSONA_BIRTH_MONTH_OPTIONS.map((month) => (
                  <option key={month} value={String(month)}>
                    {month}월
                  </option>
                ))}
              </select>
              <select
                aria-label={PERSONA_INPUT_FIELDS.birthday.dayLabel}
                aria-describedby={birthdayHintId}
                value={value.birthDay}
                onChange={(event) => onChange({ ...value, birthDay: event.target.value })}
                disabled={disabled}
                className={FIELD_CLASS}
              >
                <option value="">{PERSONA_INPUT_FIELDS.birthday.dayNone}</option>
                {PERSONA_BIRTH_DAY_OPTIONS.map((day) => (
                  <option key={day} value={String(day)}>
                    {day}일
                  </option>
                ))}
              </select>
            </div>
            <p id={birthdayHintId} className="text-[15px] leading-relaxed text-ink-sub">
              {PERSONA_INPUT_COPY.birthdayHint}
            </p>
          </fieldset>

          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.region.label}</span>
            <select
              value={value.region}
              onChange={(event) => onChange({ ...value, region: event.target.value })}
              disabled={disabled}
              className={FIELD_CLASS}
            >
              <option value="">{PERSONA_INPUT_FIELDS.region.noneLabel}</option>
              {PERSONA_REGION_OPTIONS.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </label>

          {/* P6(설계 D8 · N6) — 하는 일 칸은 기관형 · 본인 협박형 공통(학생 선택지 포함). */}
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{PERSONA_INPUT_FIELDS.job.label}</span>
            <select
              value={value.job}
              onChange={(event) => onChange({ ...value, job: event.target.value })}
              disabled={disabled}
              className={FIELD_CLASS}
            >
              <option value="">{PERSONA_INPUT_FIELDS.job.noneLabel}</option>
              {personaJobOptionsFor(kind).map((job) => (
                <option key={job} value={job}>
                  {job}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {extra}
    </section>
  );
}
