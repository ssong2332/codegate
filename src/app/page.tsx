"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";
import { Sign } from "@/components/ui/drill/art";
import Drill from "@/components/ui/drill/Drill";
import LegalLinks from "@/components/LegalLinks";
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
import HeroScene from "./HeroScene";
import "./home.css";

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
  // 확정 시안(UX D-178 · 2026-12-26) — 첫 장면은 초록 방(한 번 돌고 멈추는 장면 `HeroScene`), 아래는 흰 벽에 줄과 여백으로만.
  return (
    <Drill className="s-home" themeColor="#004A2B">
      <main>
        <section aria-labelledby="landing-hero-title" className="hero room">
          <header className="top">
            <Sign color="#fff" on="#004A2B" width={32} height={38} />
            <b>{SERVICE_NAME}</b>
            {/* §133 · UX D-162 — 자주 묻는 질문 링크는 머리줄 오른쪽(높이 0 추가). */}
            <Link href="/faq" className="txt min-h-[48px]">
              자주 묻는 질문
            </Link>
          </header>
          <h1 id="landing-hero-title">
            <span>{LANDING_COPY.heroTitle[0]}</span> <span>{LANDING_COPY.heroTitle[1]}</span>
          </h1>
          <p className="wide">{LANDING_COPY.heroBody}</p>
          <p className="sr">{LANDING_COPY.heroScene}</p>
          <HeroScene />
          <div className="act">
            <Link href="/login" className="go">
              훈련 시작하기
            </Link>
            <p className="facts1">
              <span>{LANDING_COPY.heroFact}</span> · <span>{LANDING_TIME_LINE}</span>
            </p>
            {/* ⛔ 안전 고지는 종전 문장 그대로(LANDING_SAFETY_POINTS와 같은 말). */}
            <p className="note">
              연습용입니다. 실제 돈은 오가지 않습니다. 진짜 전화 · 문자는 오지 않습니다. 받은 훈련 링크가 있다면 그 링크를 다시 눌러 주세요.
            </p>
          </div>
        </section>

        <div className="low">
          <div className="wrap">
            {/* 피해 수치 — 출처 달린 수치 한 문장(다른 수치 0). 스크린리더는 사용자 확정 원문을 읽는다. */}
            <section aria-labelledby="landing-stat-title" className="stat">
              <h2 id="landing-stat-title">{LANDING_COPY.statHeading}</h2>
              <p className="sr-only">{DAMAGE_STAT_TEXT}</p>
              <p aria-hidden="true" className="n">
                {LANDING_COPY.statPeriod} {LANDING_COPY.statAmountLabel}은 <b>{formatEokWon(DAMAGE_AMOUNT_EOK)}</b>, {LANDING_COPY.statCasesLabel}는{" "}
                <b>{formatCases(DAMAGE_CASES)}</b>입니다.
              </p>
              <p className="sub">{LANDING_COPY.statNote}</p>
              <p>
                <a href={DAMAGE_STAT_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="txt">
                  {DAMAGE_STAT_SOURCE_LABEL}
                  <span className="sr"> 새 창에서 열기</span>
                </a>
              </p>
            </section>

            {/* 어떻게 하나 — 3단계. 바닥의 길을 따라가면 마지막이 문이다. 누를 수 없는 안내다. */}
            <section aria-labelledby="landing-steps-title" className="way">
              <h2 id="landing-steps-title">{LANDING_COPY.stepsHeading}</h2>
              <ol>
                {LANDING_FLOW_STEPS.map((step, i) => (
                  <li key={step.title}>
                    {i === LANDING_FLOW_STEPS.length - 1 && <Sign />}
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                  </li>
                ))}
              </ol>
            </section>

            {/* 무엇을 체험하나 — 실제 시나리오 묶음만(landingContent의 scenarioIds를 시험이 확인). */}
            <section aria-labelledby="landing-types-title">
              <div className="hd">
                <h2 id="landing-types-title">{LANDING_COPY.typesHeading}</h2>
                <p className="sub">{LANDING_COPY.typesNote}</p>
              </div>
              <dl className="dir">
                {LANDING_SCENARIO_TYPES.map((type) => (
                  <div key={type.title}>
                    <dt>{type.title}</dt>
                    <dd>{type.body}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* 30초 맛보기 — 디자인 평가 M2(기획 9.1). 승인된 맛보기 문항이 있을 때만(`HAS_TASTE`는 정적 목록에서 계산). */}
            {HAS_TASTE && (
              <section aria-labelledby="landing-taste-title">
                <h2 id="landing-taste-title">{TASTE_CARD_BODY}</h2>
                <div className="tasty">
                  <p className="sub">{TASTE_CARD_TITLE}</p>
                  <div className="rows">
                    <Link href="/taste" className="row">
                      <span>{TASTE_CARD_BUTTON}</span>
                    </Link>
                  </div>
                </div>
              </section>
            )}

            {/* 안심 — 개인정보처리방침에 적힌 사실만(landingContent 주석). */}
            <section aria-labelledby="landing-safe-title" className="safe">
              <h2 id="landing-safe-title">{LANDING_COPY.safeHeading}</h2>
              <ul>
                {LANDING_SAFETY_POINTS.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        <section aria-labelledby="landing-final-title" className="last room">
          <div className="wrap">
            <h2 id="landing-final-title">
              {LANDING_COPY.finalHeading[0]}
              <br />
              {LANDING_COPY.finalHeading[1]}
            </h2>
            <p>
              {LANDING_TIME_LINE} · {LANDING_GAIN_LINE}
            </p>
            <Link href="/login" className="go">
              {LANDING_COPY.finalCta}
            </Link>
          </div>
        </section>
      </main>
      <footer className="foot wrap">
        <Link href="/faq" className="txt">
          {LANDING_COPY.faqLink}
        </Link>
        <LegalLinks />
      </footer>
    </Drill>
  );
}
