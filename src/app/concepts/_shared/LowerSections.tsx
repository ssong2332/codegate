"use client";
// 시안 A 공통 — 운영 "/"(src/app/page.tsx) 섹션 2 ~ 7을 그대로 옮긴 것(숫자 띠 · 3단계 · 수법 유형 · 맛보기 · 안심 · 마지막 시작).
import Link from "next/link";
import { CountUp, CtaPanel, LineIcon, Reveal } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import { tasteCandidates } from "@/content/drills/items";
import {
  DAMAGE_AMOUNT_EOK,
  DAMAGE_CASES,
  LANDING_COPY,
  LANDING_FLOW_STEPS,
  LANDING_SAFETY_POINTS,
  LANDING_SCENARIO_TYPES,
} from "@/lib/design/landingContent";
import {
  DAMAGE_STAT_SOURCE_LABEL,
  DAMAGE_STAT_SOURCE_URL,
  DAMAGE_STAT_TEXT,
  LANDING_TIME_LINE,
  TASTE_CARD_BODY,
  TASTE_CARD_BUTTON,
  TASTE_CARD_TITLE,
} from "@/lib/design/designCopy";

const HAS_TASTE = tasteCandidates().length > 0;

export default function LowerSections() {
  const wrap = "mx-auto w-full max-w-3xl px-[22px]";
  return (
    <>
      {/* 2 숫자 띠 — 출처 달린 피해 수치(원문 그대로 · 다른 수치 0). 큰 숫자는 세는 모션(aria-hidden) · 스크린리더는 원문 한 문장만. */}
      <section aria-labelledby="landing-stat-title" className="bg-deep py-14">
        <div className={wrap}>
          <Reveal>
            <h2 id="landing-stat-title" className="font-display text-[28px] leading-[1.3] font-bold [word-break:keep-all]">
              {LANDING_COPY.statHeading}
            </h2>
            <p className="sr-only">{DAMAGE_STAT_TEXT}</p>
            <p aria-hidden="true" className="mt-2 text-[18px] text-brand-tint">
              {LANDING_COPY.statPeriod}
            </p>
          </Reveal>
          <div aria-hidden="true" className="mt-6 grid gap-6 sm:grid-cols-2">
            <Reveal index={1} className="border-l-4 border-sand pl-4">
              <p className="text-[18px] text-brand-tint">{LANDING_COPY.statAmountLabel}</p>
              <CountUp value={DAMAGE_AMOUNT_EOK} format="eokWon" className="font-display text-[40px] leading-[1.2] font-bold text-sand" />
            </Reveal>
            <Reveal index={2} className="border-l-4 border-sand pl-4">
              <p className="text-[18px] text-brand-tint">{LANDING_COPY.statCasesLabel}</p>
              <CountUp value={DAMAGE_CASES} format="cases" className="font-display text-[40px] leading-[1.2] font-bold text-sand" />
            </Reveal>
          </div>
          <Reveal index={3}>
            <p className="mt-6 text-[18px] leading-[1.65] text-brand-tint [word-break:keep-all]">{LANDING_COPY.statNote}</p>
            <a
              href={DAMAGE_STAT_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-[48px] items-center text-[16px] font-semibold text-white underline underline-offset-4"
            >
              {DAMAGE_STAT_SOURCE_LABEL}
              <span className="sr-only">(새 창)</span>
            </a>
          </Reveal>
        </div>
      </section>

      {/* 3 어떻게 하나 — 3단계(참고 시안의 큰 번호 01 · 02 · 03). 누를 수 없는 안내라 행처럼 그리지 않는다. */}
      <section aria-labelledby="landing-steps-title" className="py-14">
        <div className={wrap}>
          <Reveal>
            <h2 id="landing-steps-title" className="font-display text-[28px] leading-[1.3] font-bold">
              {LANDING_COPY.stepsHeading}
            </h2>
          </Reveal>
          <ol className="mt-6 flex flex-col gap-7 sm:grid sm:grid-cols-3 sm:gap-5">
            {LANDING_FLOW_STEPS.map((step, i) => (
              <li key={step.title}>
                <Reveal index={i}>
                  <span aria-hidden="true" className="font-display text-[44px] leading-none font-bold text-sand">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-2 text-[20px] font-bold [word-break:keep-all]">{step.title}</h3>
                  <p className="mt-1 text-[18px] leading-[1.6] text-brand-tint [word-break:keep-all]">{step.body}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4 무엇을 체험하나 — 실제 시나리오 묶음만(landingContent의 scenarioIds를 시험이 확인). 밝은 띠로 리듬을 준다. */}
      <section aria-labelledby="landing-types-title" className="bg-page py-14 text-ink">
        <div className={wrap}>
          <Reveal>
            <h2 id="landing-types-title" className="font-display text-[28px] leading-[1.3] font-bold">
              {LANDING_COPY.typesHeading}
            </h2>
            <p className="mt-2 text-[18px] leading-[1.6] text-ink-sub [word-break:keep-all]">{LANDING_COPY.typesNote}</p>
          </Reveal>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {LANDING_SCENARIO_TYPES.map((type, i) => (
              <li key={type.title}>
                <Reveal index={i} className="flex h-full gap-3 rounded-[8px] border border-line bg-surface p-4">
                  <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-tint text-brand">
                    <LineIcon name={type.icon} size={22} />
                  </span>
                  <div>
                    <h3 className="text-[19px] font-bold [word-break:keep-all]">{type.title}</h3>
                    <p className="mt-1 text-[18px] leading-[1.6] text-ink-sub [word-break:keep-all]">{type.body}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 5 30초 맛보기 — 디자인 평가 M2(기획 9.1). 승인된 맛보기 문항이 있을 때만(`HAS_TASTE`는 정적 목록에서 계산). */}
      {HAS_TASTE && (
        <section aria-labelledby="landing-taste-title" className="py-10">
          <div className={wrap}>
            <Reveal className="flex items-center justify-between gap-3 rounded-[8px] bg-deep p-4">
              <div>
                <h2 id="landing-taste-title" className="text-[18px] font-bold">{TASTE_CARD_TITLE}</h2>
                <p className="text-[18px] text-brand-tint">{TASTE_CARD_BODY}</p>
              </div>
              <Link
                href="/taste"
                className="inline-flex min-h-[48px] shrink-0 items-center rounded-[8px] border-[1.5px] border-white bg-transparent px-4 text-[17px] font-semibold text-white"
              >
                {TASTE_CARD_BUTTON}
              </Link>
            </Reveal>
          </div>
        </section>
      )}

      {/* 6 안심 — 개인정보처리방침에 적힌 사실만(landingContent 주석). */}
      <section aria-labelledby="landing-safe-title" className="bg-surface py-14 text-ink">
        <div className={wrap}>
          <Reveal>
            <h2 id="landing-safe-title" className="font-display text-[28px] leading-[1.3] font-bold">
              {LANDING_COPY.safeHeading}
            </h2>
          </Reveal>
          <ul className="mt-5 flex flex-col gap-3">
            {LANDING_SAFETY_POINTS.map((point, i) => (
              <li key={point}>
                <Reveal index={i} className="flex items-start gap-2.5 text-[18px] leading-[1.6] [word-break:keep-all]">
                  <LineIcon name="check" size={22} className="mt-[3px] shrink-0 text-brand" />
                  {point}
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 7 마지막 시작 — 같은 시작 판 · 자주 묻는 질문 · 법적 링크. */}
      <section aria-labelledby="landing-final-title" className="pt-14">
        <Reveal className={wrap}>
          <h2 id="landing-final-title" className="font-display text-[28px] leading-[1.3] font-bold [word-break:keep-all]">
            {LANDING_COPY.finalHeading}
          </h2>
          <p className="mt-2 text-[18px] text-brand-tint">{LANDING_TIME_LINE}</p>
        </Reveal>
        <div className="mx-auto mt-6 w-full max-w-3xl">
          <CtaPanel href="/login">{LANDING_COPY.finalCta}</CtaPanel>
        </div>
      </section>
      <div className="bg-deep">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center pt-4">
          <Link href="/faq" className="inline-flex min-h-[48px] items-center px-2 text-[16px] font-semibold text-white underline underline-offset-4">
            {LANDING_COPY.faqLink}
          </Link>
          <LegalLinks className="pb-6 [&_*]:text-brand-tint!" />
        </div>
      </div>
    </>
  );
}
