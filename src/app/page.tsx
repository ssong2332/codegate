"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";
import { CountUp, CtaPanel, DisplayTitle, LineIcon, Reveal } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import CallTrailer from "@/components/CallTrailer";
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
  LANDING_GAIN_LINE,
  LANDING_TIME_LINE,
  SERVICE_NAME,
  TASTE_CARD_BODY,
  TASTE_CARD_BUTTON,
  TASTE_CARD_TITLE,
} from "@/lib/design/designCopy";

// 승인된 맛보기 문항이 1개 이상일 때만 첫 화면에 맛보기 카드를 둔다(정적 목록 — 빌드 때 정해진다).
const HAS_TASTE = tasteCandidates().length > 0;

// 루트 진입점. §89.4(시안 A)부터 "/"는 공개 경로다 — 비로그인 사용자에게 소개 화면을 그린다.
// 로그인 사용자는 아래 effect가 게이트(동의 → 연령)를 조회해 다음 화면으로 보낸다(종전 그대로).
//
// 사용자 요청(2026-08-02) — 이미 온보딩(동의+연령 확인)을 마친 사용자는 유형 선택 화면
// (`/scenarios`, "보이스피싱/메신저피싱 고르기")으로 바로 가야 한다. `/scenarios`는 자체
// 게이트가 없다(온보딩 여부는 상류 화면만 확인한다, `onboarding/age-gate/page.tsx` 동일 패턴).
// 그래서 여기서 무조건 `/onboarding/consent`로 보내던 것을 age-gate와 같은 2단계 체크
// (동의 → 연령)로 바꿔, 둘 다 통과한 사용자만 `/scenarios`로 직행시키고 — 하나라도 미완료면
// 그 게이트로 보내 기존 보호를 그대로 유지한다(AC-012/AC-017 우회 금지). 렌더 여부는 `loading`/
// `user`만으로 파생된다(state 불필요) — 로그인 사용자는 리다이렉트가 끝나기 전까지 null만 그린다.
export default function Home() {
  const { user, loading } = useCurrentUser();
  const router = useRouter();

  useEffect(() => {
    // 리뷰 Minor — 익명 사용자는 RouteGuard가 /login으로 보낸다(조회 낭비 방지).
    if (loading || !user || user.isAnonymous) return;
    let cancelled = false;
    (async () => {
      try {
        const granted = await hasGrantedConsent(user.uid);
        if (cancelled) return;
        if (!granted) {
          router.replace("/onboarding/consent");
          return;
        }
        const ageVerified = await hasVerifiedAge(user.uid);
        if (cancelled) return;
        router.replace(ageVerified ? "/scenarios" : "/onboarding/age-gate");
      } catch {
        // 조회 실패 시 안전한 기본값은 "가장 상류 게이트로 보낸다"다 — 동의를 이미 마친
        // 사용자가 한 번 더 보는 쪽이, 미동의 사용자를 건너뛰는 쪽보다 낫다(consent/page.tsx
        // 의 동일한 폴백 판단).
        if (!cancelled) router.replace("/onboarding/consent");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading, router]);

  // 로딩 중이거나 로그인 사용자(게이트 조회·리다이렉트 중)면 아무것도 그리지 않아 스텁·중간
  // 상태가 잠깐이라도 노출되는 것을 막는다(RouteGuard의 동일한 "판정 전엔 null" 원칙). 여기
  // 도달하는 것은 로딩이 끝나고 비로그인일 때뿐이다.
  if (loading || user) return null;

  // §89.4 · UX D-132 (4) — "/"는 공개 경로다. 읽기 전용 — Firestore · Functions 호출 0.
  // 상품 페이지형 긴 랜딩(시안 · 2026-12-07) — 히어로 → 숫자 띠 → 3단계 → 수법 유형 → 맛보기 → 안심 → 마지막 시작.
  // 모션은 CSS · IntersectionObserver뿐이고 reduced-motion이면 전부 끈다. 띠는 화면 폭 전체, 글은 가운데 max-w-3xl 칸.
  const wrap = "mx-auto w-full max-w-3xl px-[22px]";
  return (
    <main className="flex w-full flex-col bg-brand text-white">
      {/* 1 히어로 — 시안 A 체험 예고편형(사용자 결정 2026-12-07). 모바일: 제목 → 휴대폰 예고편 → 시작 판(360×640에서도 첫 화면 안 · 실측).
          넓은 화면: 왼쪽 글 · 오른쪽 휴대폰(2단 정식 배치는 다음 작업). 소개 문장은 모바일에서 히어로 바로 아래 칸으로 내린다. */}
      <section aria-labelledby="landing-hero-title" className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col">
        <header className="flex min-h-[56px] items-center gap-2 px-[22px]">
          <LineIcon name="shield" className="text-white" />
          <p className="text-[18px] font-bold">{SERVICE_NAME}</p>
          {/* §133 · UX D-162 — 자주 묻는 질문 링크는 머리줄 오른쪽(높이 0 추가). */}
          <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center px-1 text-[16px] font-semibold whitespace-nowrap text-white underline underline-offset-4">
            자주 묻는 질문
          </Link>
        </header>
        <div className="flex flex-1 flex-col gap-3 px-[22px] pt-1 md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-12">
          <div className="flex flex-col gap-4">
            <DisplayTitle as="h1" size="lg" className="e2-rise md:text-[46px]! md:leading-[1.2]!">
              <span id="landing-hero-title">
                사기 전화,
                <br />
                미리 한 번 받아 보세요
              </span>
            </DisplayTitle>
            <div className="hidden flex-col gap-4 md:flex">
              <span className="self-start bg-sand px-[10px] py-1 text-[16px] font-bold text-ink">연습용 · 실제 돈은 오가지 않습니다</span>
              <p className="text-[19px] leading-[1.65] text-brand-tint [word-break:keep-all]">
                AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
              </p>
              {/* 디자인 평가 Q2(기획 9.1) — 몇 분 · 무엇을 얻는지. 목록은 읽기 전용(링크 아님). */}
              <ul aria-label="훈련 안내" className="flex flex-col gap-1.5 text-[18px] font-semibold">
                <li className="flex items-center gap-2.5">
                  <LineIcon name="clock" size={22} className="shrink-0 text-sand" />
                  {LANDING_TIME_LINE}
                </li>
                <li className="flex items-start gap-2.5 [word-break:keep-all]">
                  <LineIcon name="check" size={22} className="mt-[3px] shrink-0 text-sand" />
                  {LANDING_GAIN_LINE}
                </li>
              </ul>
            </div>
          </div>
          <CallTrailer className="w-full md:w-[340px]" />
        </div>
        <CtaPanel className="mt-4" href="/login" noteTone="deep" note="연습용 · 실제 돈은 오가지 않습니다. 받은 훈련 링크가 있다면 그 링크를 다시 눌러 주세요.">
          훈련 시작하기
        </CtaPanel>
      </section>

      {/* 1-b 모바일 소개 — 히어로에 못 넣은 소개 문장 · 시간 · 얻는 것(넓은 화면은 히어로 왼쪽에 이미 있다). */}
      <section aria-label="훈련 소개" className="mx-auto w-full max-w-3xl px-[22px] pt-10 pb-4 md:hidden">
        <p className="text-[18px] leading-[1.65] text-brand-tint [word-break:keep-all]">
          AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
        </p>
        <ul aria-label="훈련 안내" className="mt-3 flex flex-col gap-1.5 text-[18px] font-semibold">
          <li className="flex items-center gap-2.5">
            <LineIcon name="clock" size={22} className="shrink-0 text-sand" />
            {LANDING_TIME_LINE}
          </li>
          <li className="flex items-start gap-2.5 [word-break:keep-all]">
            <LineIcon name="check" size={22} className="mt-[3px] shrink-0 text-sand" />
            {LANDING_GAIN_LINE}
          </li>
        </ul>
      </section>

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
    </main>
  );
}
