"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";
import { CtaPanel, DisplayTitle, LineIcon } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import { tasteCandidates } from "@/content/drills/items";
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

// 리뷰 Major 2 — "받기"가 진짜 전화 · 문자로 읽히지 않게 앱 안 체험임을 밝힌다(PSTN 없음 · 인앱 모의).
const LANDING_STEPS = ["체험 고르기", "앱에서 전화 · 문자 체험하기", "결과와 해설 보기"] as const;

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

  // §89.4 · UX D-132 (4) — 시안 A 1번 화면(소개). "/"를 공개 경로로 두어 비로그인 사용자가 로그인 전에 무엇을 ·
  // 어떻게 · 안전한지 세 가지를 먼저 본다. 읽기 전용 — Firestore · Functions 호출 0.
  // UX D-141 (시안 E2) — 남색 전면 · 함렛 38px 제목 · 3단계 줄 목록 · 모래 CTA 판. 문면은 종전 그대로(새 약속 0).
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-brand text-white">
      <header className="flex min-h-[56px] items-center gap-2 px-[22px]">
        <LineIcon name="shield" className="text-white" />
        <p className="text-[18px] font-bold">{SERVICE_NAME}</p>
        {/* §133 · UX D-162 — 자주 묻는 질문 링크는 머리줄 오른쪽(높이 0 추가). 아래 띠에 한 줄로 두면 412×780에서 45px 넘쳤다(실측). */}
        <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center px-1 text-[16px] font-semibold whitespace-nowrap text-white underline underline-offset-4">
          자주 묻는 질문
        </Link>
      </header>
      <div className="flex flex-1 flex-col gap-5 px-[22px] pt-3">
        <span className="e2-rise self-start bg-sand px-[10px] py-1 text-[16px] font-bold text-ink">연습용 · 실제 돈은 오가지 않습니다</span>
        <DisplayTitle as="h1" size="xl" className="e2-rise">
          사기 전화,
          <br />
          미리 한 번
          <br />
          받아 보세요
        </DisplayTitle>
        <p className="e2-rise text-[18px] leading-[1.65] text-brand-tint [word-break:keep-all]">
          AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
        </p>
        {/* §130(UX D-161 (12) · 메인 결정 2026-10-24) — 높이 700px 이하(360×640 · 375×667)에서는 3단계 목록을 화면에서 숨겨 시작 버튼을
            첫 화면에 둔다(`landing-steps` — globals.css). 문구는 그대로이고 스크린리더는 계속 읽는다(숨김 글 방식). */}
        <section aria-labelledby="landing-steps-title" className="landing-steps e2-rise">
          <h2 id="landing-steps-title" className="sr-only">
            훈련 순서
          </h2>
          {/* 디자인 평가 Q3 — 누를 수 없는 순서 안내이므로 굵은 구분선 · 큰 번호를 걷어 행처럼 보이지 않게 한다(글자 18px 유지). */}
          <ol className="flex flex-col gap-1 text-[18px] text-brand-tint">
            {LANDING_STEPS.map((step, i) => (
              <li key={step}>
                {i + 1}. {step}
              </li>
            ))}
          </ol>
        </section>
        {/* 디자인 평가 Q2(기획 9.1) — 몇 분 · 무엇을 얻는지. 목록은 읽기 전용(링크 아님). */}
        <ul aria-label="훈련 안내" className="e2-rise flex flex-col gap-1.5 text-[18px] font-semibold">
          <li className="flex items-center gap-2.5">
            <LineIcon name="clock" size={22} className="shrink-0 text-sand" />
            {LANDING_TIME_LINE}
          </li>
          <li className="flex items-start gap-2.5 [word-break:keep-all]">
            <LineIcon name="check" size={22} className="mt-[3px] shrink-0 text-sand" />
            {LANDING_GAIN_LINE}
          </li>
        </ul>
        {/* 디자인 평가 M2(기획 9.1) — 승인된 맛보기 문항이 있을 때만 보인다(빈 기능을 홍보하지 않는다 — `HAS_TASTE`는 정적 목록에서 계산). */}
        {HAS_TASTE && (
          <section aria-labelledby="landing-taste-title" className="e2-rise flex items-center justify-between gap-3 rounded-[8px] bg-deep p-4">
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
          </section>
        )}
      </div>
      {/* UX D-144(§103) — 412×780(주소창 보임)에서 법적 고지 줄까지 한 화면에 들게 위 여백을 조금 줄였다(넘침 9 → 0). */}
      <CtaPanel
        className="mt-4"
        href="/login"
        noteTone="deep"
        note="가족에게 받은 훈련 링크가 있나요? 그 링크를 다시 눌러 주세요."
      >
        훈련 시작하기
      </CtaPanel>
      <div className="bg-deep">
        {/* 디자인 평가 M1 — 출처 달린 피해 수치 1줄(원문 그대로 · 운영 주체 표기 없음). 출처는 새 창으로 연다. */}
        <p className="px-[22px] pt-4 text-[16px] leading-[1.6] text-brand-tint [word-break:keep-all]">
          {DAMAGE_STAT_TEXT} —{" "}
          <a
            href={DAMAGE_STAT_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center font-semibold text-white underline underline-offset-4"
          >
            {DAMAGE_STAT_SOURCE_LABEL}
          </a>
        </p>
        <LegalLinks className="pb-6 [&_*]:text-brand-tint!" />
      </div>
    </main>
  );
}
