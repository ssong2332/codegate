"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";
import { CtaPanel } from "@/components/ui";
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
  formatCases,
  formatEokWon,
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
  // 확정 시안(UX D-171 · 2026-12-25) — 첫 장면만 어두운 단색, 아래는 밝은 바탕의 평평한 글과 가는 구분선.
  // 움직임은 히어로 예고편 하나뿐이다(스크롤 등장 · 숫자 세기 없음). 글은 가운데 max-w-3xl 칸.
  const wrap = "mx-auto w-full max-w-3xl px-[22px] pt-12";
  const heading = "font-body text-[25px] leading-[1.34] font-bold tracking-[-0.035em] [word-break:keep-all]";
  const body = "text-[18px] leading-[1.6] text-ink-sub [word-break:keep-all]";
  const row = "border-t border-panel-line py-3.5";
  return (
    // `animate-none` — 공통 진입 상승(motion.css 6px)이 있으면 새로고침 때마다 스크롤이 6px씩 밀려 어두운 첫 장면 아래로 흰 띠가 보인다.
    <main className="flex w-full flex-col bg-surface text-ink animate-none!">
      {/* 1 히어로 — 체험 예고편형(사용자 결정 2026-12-07 · 확정 시안 2026-12-25). 모바일: 제목 → 휴대폰 예고편 → 시작 버튼(360×640에서도 첫 화면 안).
          넓은 화면: 왼쪽 글 · 오른쪽 휴대폰. 소개 문장은 모바일에서 히어로 바로 아래 칸으로 내린다. */}
      <section aria-labelledby="landing-hero-title" className="bg-dusk text-white">
        <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col">
          <header className="flex items-center gap-2 px-[22px] pt-1">
            {/* 말풍선 속 검은 줄 = 상대의 말, 붉은 줄 = 수상한 말. */}
            <svg width="29" height="27" viewBox="0 0 29 27" fill="none" strokeLinecap="round" aria-hidden="true" className="shrink-0">
              <path d="M6 1h17a5 5 0 0 1 5 5v9a5 5 0 0 1-5 5H12l-6 6v-6a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5z" className="fill-surface" />
              <path d="M7 7.3h14" strokeWidth="2.4" className="stroke-dusk" />
              <path d="M6.5 14.4c4-1.5 9-2 14.5-1.2" strokeWidth="3" className="stroke-pen" />
            </svg>
            <p className="text-[17px] font-semibold">{SERVICE_NAME}</p>
            {/* §133 · UX D-162 — 자주 묻는 질문 링크는 머리줄 오른쪽(높이 0 추가). */}
            <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center text-[16px] font-medium whitespace-nowrap text-dusk-sub underline underline-offset-4">
              자주 묻는 질문
            </Link>
          </header>
          {/* `relative` — 예고편의 멈추기 단추가 모바일에서 제목 첫 줄 오른쪽에 앉는 기준 상자(CallTrailer). */}
          <div className="relative flex flex-1 flex-col md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-12 md:px-[22px]">
            <div className="px-[22px] pt-2 pb-3.5 md:p-0">
              {/* 글자 크기는 폭과 높이를 함께 따른다 — 390×844에서 37px, 360×640에서 32px. */}
              <h1
                id="landing-hero-title"
                className="font-body text-[clamp(28px,min(9.5vw,5svh),37px)] leading-[1.24] font-bold tracking-[-0.045em] [word-break:keep-all] md:text-[46px] md:leading-[1.2]"
              >
                사기 전화,
                <br />
                미리 한 번 받아 보세요
              </h1>
              <div className="mt-5 hidden flex-col gap-4 [word-break:keep-all] md:flex">
                <p className="text-[18px] font-bold">연습용 · 실제 돈은 오가지 않습니다</p>
                <p className="text-[19px] leading-[1.65] text-dusk-sub">
                  AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
                </p>
                {/* 디자인 평가 Q2(기획 9.1) — 몇 분 · 무엇을 얻는지. 목록은 읽기 전용(링크 아님). */}
                <ul aria-label="훈련 안내" className="flex flex-col gap-1.5 text-[18px] font-semibold">
                  <li>{LANDING_TIME_LINE}</li>
                  <li>{LANDING_GAIN_LINE}</li>
                </ul>
              </div>
            </div>
            <CallTrailer className="grow" />
          </div>
          <CtaPanel className="mt-4" href="/login" variant="dusk" note="연습용 · 실제 돈은 오가지 않습니다. 받은 훈련 링크가 있다면 그 링크를 다시 눌러 주세요.">
            훈련 시작하기
          </CtaPanel>
        </div>
      </section>

      {/* 1-b 모바일 소개 — 히어로에 못 넣은 소개 문장 · 시간 · 얻는 것(넓은 화면은 히어로 왼쪽에 이미 있다). */}
      <section aria-label="훈련 소개" className={`${wrap} md:hidden`}>
        <p className={body}>
          AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
        </p>
        <ul aria-label="훈련 안내" className="mt-3 flex flex-col gap-1.5 text-[18px] font-semibold [word-break:keep-all]">
          <li>{LANDING_TIME_LINE}</li>
          <li>{LANDING_GAIN_LINE}</li>
        </ul>
      </section>

      {/* 2 피해 수치 — 출처 달린 수치 한 문장(다른 수치 0). 스크린리더는 사용자 확정 원문을 읽는다. */}
      <section aria-labelledby="landing-stat-title" className={wrap}>
        <h2 id="landing-stat-title" className={heading}>
          {LANDING_COPY.statHeading}
        </h2>
        <p className="sr-only">{DAMAGE_STAT_TEXT}</p>
        <p aria-hidden="true" className="mt-3 text-[23px] leading-[1.52] font-medium tracking-[-0.03em] [word-break:keep-all] [&>b]:font-bold [&>b]:whitespace-nowrap">
          {LANDING_COPY.statPeriod} {LANDING_COPY.statAmountLabel}은 <b>{formatEokWon(DAMAGE_AMOUNT_EOK)}</b>, {LANDING_COPY.statCasesLabel}는{" "}
          <b>{formatCases(DAMAGE_CASES)}</b>입니다.
        </p>
        <p className={`mt-3 ${body}`}>{LANDING_COPY.statNote}</p>
        <a
          href={DAMAGE_STAT_SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-[48px] items-center text-[16px] text-ink-sub underline underline-offset-4"
        >
          {DAMAGE_STAT_SOURCE_LABEL}
          <span className="sr-only">(새 창)</span>
        </a>
      </section>

      {/* 3 어떻게 하나 — 3단계. 누를 수 없는 안내라 링크 · 버튼처럼 그리지 않는다. */}
      <section aria-labelledby="landing-steps-title" className={wrap}>
        <h2 id="landing-steps-title" className={heading}>
          {LANDING_COPY.stepsHeading}
        </h2>
        <ol className="mt-4 sm:grid sm:grid-cols-3 sm:gap-x-6">
          {LANDING_FLOW_STEPS.map((step, i) => (
            <li key={step.title} className={`${row} grid grid-cols-[44px_1fr] sm:block`}>
              <span aria-hidden="true" className="text-[34px] leading-none font-bold text-brand">
                {i + 1}
              </span>
              <div className="sm:mt-2">
                <h3 className="text-[19px] font-bold [word-break:keep-all]">{step.title}</h3>
                <p className={body}>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 4 무엇을 체험하나 — 실제 시나리오 묶음만(landingContent의 scenarioIds를 시험이 확인). */}
      <section aria-labelledby="landing-types-title" className={wrap}>
        <h2 id="landing-types-title" className={heading}>
          {LANDING_COPY.typesHeading}
        </h2>
        <p className={`mt-2 ${body}`}>{LANDING_COPY.typesNote}</p>
        <ul className="mt-4 sm:grid sm:grid-cols-2 sm:gap-x-8">
          {LANDING_SCENARIO_TYPES.map((type) => (
            <li key={type.title} className={row}>
              <h3 className="text-[19px] font-bold [word-break:keep-all]">{type.title}</h3>
              <p className={body}>{type.body}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 5 30초 맛보기 — 디자인 평가 M2(기획 9.1). 승인된 맛보기 문항이 있을 때만(`HAS_TASTE`는 정적 목록에서 계산). */}
      {HAS_TASTE && (
        <section aria-labelledby="landing-taste-title" className={wrap}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="landing-taste-title" className={heading}>
                {TASTE_CARD_TITLE}
              </h2>
              <p className={body}>{TASTE_CARD_BODY}</p>
            </div>
            <Link
              href="/taste"
              className="inline-flex min-h-[48px] shrink-0 items-center rounded-[8px] border-[1.5px] border-line-strong px-4 text-[17px] font-semibold text-brand"
            >
              {TASTE_CARD_BUTTON}
            </Link>
          </div>
        </section>
      )}

      {/* 6 안심 — 개인정보처리방침에 적힌 사실만(landingContent 주석). */}
      <section aria-labelledby="landing-safe-title" className={wrap}>
        <h2 id="landing-safe-title" className={heading}>
          {LANDING_COPY.safeHeading}
        </h2>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-[18px] leading-[1.6] [word-break:keep-all]">
          {LANDING_SAFETY_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      {/* 7 마지막 시작 — 히어로와 같은 모양의 버튼(밝은 바탕이라 남색) · 자주 묻는 질문 · 법적 링크. */}
      <section aria-labelledby="landing-final-title">
        <div className={wrap}>
          <h2 id="landing-final-title" className={heading}>
            {LANDING_COPY.finalHeading}
          </h2>
          <p className={`mt-2 ${body}`}>{LANDING_TIME_LINE}</p>
        </div>
        <div className="mx-auto mt-5 w-full max-w-3xl">
          <CtaPanel href="/login" variant="light">
            {LANDING_COPY.finalCta}
          </CtaPanel>
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center pt-4">
        <Link href="/faq" className="inline-flex min-h-[48px] items-center px-2 text-[16px] font-semibold underline underline-offset-4">
          {LANDING_COPY.faqLink}
        </Link>
        <LegalLinks className="pb-6 text-[16px]!" />
      </div>
    </main>
  );
}
