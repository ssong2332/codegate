"use client";
// [시안 C · 병합 금지] 대담한 경고형 — 짙은 바탕 · 큰 숫자 · 타이포 중심. 장식 그림 0, 모션은 숫자 세기 · 줄 긋기 한 번씩.
// ⛔ 공포 조장 · 과장 금지: 숫자는 출처 원문(DAMAGE_STAT_TEXT) 두 값만, 숫자에 해석 문장을 붙이지 않는다. 빨간색 · 깜빡임 0.
// 색은 기존 토큰만(bg-ink · bg-deep · text-sand). 아래 섹션도 같은 짙은 결로 다시 그렸고 글은 landingContent 원문이다.
import Link from "next/link";
import { CountUp, CtaPanel, LineIcon } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import { tasteCandidates } from "@/content/drills/items";
import { DAMAGE_AMOUNT_EOK, DAMAGE_CASES, LANDING_COPY, LANDING_FLOW_STEPS, LANDING_SAFETY_POINTS, LANDING_SCENARIO_TYPES } from "@/lib/design/landingContent";
import {
  DAMAGE_STAT_SOURCE_LABEL,
  DAMAGE_STAT_SOURCE_URL,
  DAMAGE_STAT_TEXT,
  LANDING_GAIN_LINE,
  LANDING_TIME_LINE,
  SERVICE_NAME,
  TASTE_CARD_BODY,
  TASTE_CARD_BUTTON,
  TASTE_CARD_TITLE,
} from "@/lib/design/designCopy";
import { useLandingGate } from "../_shared/useLandingGate";

const HAS_TASTE = tasteCandidates().length > 0;
const H2 = "font-display text-[30px] leading-[1.25] font-bold tracking-[-0.02em] [word-break:keep-all] sm:text-[40px]";

export default function ConceptC() {
  const show = useLandingGate();
  if (!show) return null;
  const wrap = "mx-auto w-full max-w-4xl px-[22px]";
  return (
    <main className="flex w-full flex-col bg-ink text-white">
      <section aria-labelledby="cc-title" className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col">
        <header className="flex min-h-[56px] items-center gap-2 px-[22px]">
          <LineIcon name="shield" className="text-sand" />
          <p className="text-[18px] font-bold">{SERVICE_NAME}</p>
          <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center px-1 text-[16px] font-semibold whitespace-nowrap text-white underline underline-offset-4">
            자주 묻는 질문
          </Link>
        </header>
        <div className="flex flex-1 flex-col justify-center gap-5 px-[22px] py-4">
          <div>
            <p className="sr-only">{DAMAGE_STAT_TEXT}</p>
            <p aria-hidden="true" className="text-[17px] font-semibold text-brand-tint">
              {LANDING_COPY.statPeriod} · {LANDING_COPY.statAmountLabel}
            </p>
            <CountUp
              value={DAMAGE_AMOUNT_EOK}
              format="eokWon"
              className="mt-1 block font-display text-[clamp(38px,11.5vw,96px)] whitespace-nowrap leading-[1.1] font-bold tracking-[-0.03em] text-sand"
            />
            <div aria-hidden="true" className="cc-rule mt-3 h-[3px] w-full bg-sand/60" />
            <p aria-hidden="true" className="mt-3 flex items-baseline gap-2 text-[17px] text-brand-tint">
              {LANDING_COPY.statCasesLabel}
              <CountUp value={DAMAGE_CASES} format="cases" className="font-display text-[26px] font-bold text-white sm:text-[36px]" />
            </p>
            <a
              href={DAMAGE_STAT_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center text-[16px] font-semibold text-brand-tint underline underline-offset-4"
            >
              {DAMAGE_STAT_SOURCE_LABEL}
              <span className="sr-only">(새 창)</span>
            </a>
          </div>
          <div>
            <h1 id="cc-title" className="font-display text-[32px] leading-[1.25] font-bold tracking-[-0.02em] [word-break:keep-all] sm:text-[52px]">
              사기 전화, 미리 한 번 받아 보세요
            </h1>
            <p className="mt-2 text-[18px] font-semibold text-brand-tint [word-break:keep-all]">
              {LANDING_TIME_LINE} · 연습용 · 실제 돈은 오가지 않습니다
            </p>
          </div>
        </div>
        <CtaPanel href="/login" noteTone="deep" note="가족에게 받은 훈련 링크가 있나요? 그 링크를 다시 눌러 주세요.">
          훈련 시작하기
        </CtaPanel>
      </section>

      <section aria-labelledby="cc-what" className="py-16">
        <div className={wrap}>
          <h2 id="cc-what" className={H2}>
            {LANDING_COPY.stepsHeading}
          </h2>
          <p className="mt-3 max-w-[36em] text-[18px] leading-[1.65] text-brand-tint [word-break:keep-all]">
            AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). {LANDING_GAIN_LINE}
          </p>
          <ol className="mt-8 flex flex-col divide-y divide-white/15 border-y border-white/15">
            {LANDING_FLOW_STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-5 py-6">
                <span aria-hidden="true" className="font-display text-[56px] leading-none font-bold text-sand">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-[22px] font-bold [word-break:keep-all]">{step.title}</h3>
                  <p className="mt-1 text-[18px] leading-[1.6] text-brand-tint [word-break:keep-all]">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="cc-types" className="bg-deep py-16">
        <div className={wrap}>
          <h2 id="cc-types" className={H2}>
            {LANDING_COPY.typesHeading}
          </h2>
          <p className="mt-3 text-[18px] leading-[1.6] text-brand-tint [word-break:keep-all]">{LANDING_COPY.typesNote}</p>
          <ul className="mt-8 grid gap-x-10 sm:grid-cols-2">
            {LANDING_SCENARIO_TYPES.map((type) => (
              <li key={type.title} className="border-t border-white/15 py-5">
                <h3 className="flex items-center gap-2.5 text-[21px] font-bold [word-break:keep-all]">
                  <LineIcon name={type.icon} size={22} className="shrink-0 text-sand" />
                  {type.title}
                </h3>
                <p className="mt-1 text-[18px] leading-[1.6] text-brand-tint [word-break:keep-all]">{type.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {HAS_TASTE && (
        <section aria-labelledby="cc-taste" className="py-10">
          <div className={`${wrap} flex items-center justify-between gap-3`}>
            <div>
              <h2 id="cc-taste" className="text-[18px] font-bold">{TASTE_CARD_TITLE}</h2>
              <p className="text-[18px] text-brand-tint">{TASTE_CARD_BODY}</p>
            </div>
            <Link href="/taste" className="inline-flex min-h-[48px] shrink-0 items-center rounded-[8px] border-[1.5px] border-white px-4 text-[17px] font-semibold text-white">
              {TASTE_CARD_BUTTON}
            </Link>
          </div>
        </section>
      )}

      <section aria-labelledby="cc-safe" className="py-16">
        <div className={wrap}>
          <h2 id="cc-safe" className={H2}>
            {LANDING_COPY.safeHeading}
          </h2>
          <ul className="mt-6 flex flex-col gap-3">
            {LANDING_SAFETY_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-[18px] leading-[1.6] [word-break:keep-all]">
                <LineIcon name="check" size={22} className="mt-[3px] shrink-0 text-sand" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="cc-final" className="pt-6">
        <div className={wrap}>
          <h2 id="cc-final" className={H2}>
            {LANDING_COPY.finalHeading}
          </h2>
          <p className="mt-2 text-[18px] text-brand-tint">{LANDING_TIME_LINE}</p>
        </div>
        <div className="mx-auto mt-6 w-full max-w-4xl">
          <CtaPanel href="/login">{LANDING_COPY.finalCta}</CtaPanel>
        </div>
      </section>
      <div className="bg-deep">
        <div className="mx-auto flex w-full max-w-4xl flex-col items-center pt-4">
          <Link href="/faq" className="inline-flex min-h-[48px] items-center px-2 text-[16px] font-semibold text-white underline underline-offset-4">
            {LANDING_COPY.faqLink}
          </Link>
          <LegalLinks className="pb-6 [&_*]:text-brand-tint!" />
        </div>
      </div>
    </main>
  );
}
