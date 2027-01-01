"use client";
// [시안 B · 병합 금지] 현재 다듬기형 — 운영 "/"의 구조 그대로, 히어로의 위계 · 대비 · 여백 · 그림만 강화.
// 바뀐 점: 제목 크게(44px) + 핵심어 모래 밑줄 · 설명 글자 흰색(대비↑) · 시간/얻는 것을 한 줄 칩으로 · 울리는 전화 그림을 크게(배경 장식) ·
// 출처 달린 피해 수치 한 줄을 히어로에 미리 보임. 아래 섹션은 운영 "/"과 같다.
import Link from "next/link";
import { CtaPanel, LineIcon } from "@/components/ui";
import { DAMAGE_STAT_SOURCE_LABEL, DAMAGE_STAT_SOURCE_URL, DAMAGE_STAT_TEXT, LANDING_GAIN_LINE, LANDING_TIME_LINE, SERVICE_NAME } from "@/lib/design/designCopy";
import LowerSections from "../_shared/LowerSections";
import { useLandingGate } from "../_shared/useLandingGate";

export default function ConceptB() {
  const show = useLandingGate();
  if (!show) return null;
  return (
    <main className="flex w-full flex-col bg-brand text-white">
      <section aria-labelledby="cb-title" className="relative mx-auto flex min-h-dvh w-full max-w-3xl flex-col overflow-hidden">
        {/* 그림 — 큰 수화기 + 동심원(장식 · 읽지 않음). 오른쪽 위로 비껴 두어 글과 겹치지 않게 옅게. */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-6 -right-16 size-[220px] opacity-60 sm:-right-6 sm:opacity-100 sm:size-[340px]">
          <span className="absolute inset-0 rounded-full border border-white/10" />
          <span className="absolute inset-[30px] rounded-full border border-white/15" />
          <span className="call-ring-pulse absolute inset-[60px] rounded-full border-2 border-sand/70" />
          <span className="absolute inset-[60px] grid place-items-center rounded-full bg-sand text-ink">
            <LineIcon name="phone" size={64} />
          </span>
        </div>
        <header className="relative flex min-h-[56px] items-center gap-2 px-[22px]">
          <LineIcon name="shield" className="text-white" />
          <p className="text-[18px] font-bold">{SERVICE_NAME}</p>
          <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center rounded-[8px] bg-brand/80 px-2 text-[16px] font-semibold whitespace-nowrap text-white underline underline-offset-4">
            자주 묻는 질문
          </Link>
        </header>
        <div className="relative flex flex-1 flex-col justify-end gap-4 px-[22px] pt-4 pb-5 sm:pt-40">
          <p className="hidden text-[16px] font-bold tracking-[0.02em] text-sand sm:block">연습용 · 실제 돈은 오가지 않습니다</p>
          <h1 id="cb-title" className="font-display text-[40px] leading-[1.18] font-bold tracking-[-0.03em] [word-break:keep-all] sm:text-[56px]">
            사기 전화,
            <br />
            <span className="bg-[linear-gradient(transparent_68%,var(--sand)_68%,var(--sand)_92%,transparent_92%)] bg-no-repeat [box-decoration-break:clone] text-white">
              <span className="relative">미리 한 번</span>
            </span>
            <br />
            받아 보세요
          </h1>
          <p className="max-w-[34em] text-[18px] leading-[1.65] text-white [word-break:keep-all]">
            AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
          </p>
          <ul aria-label="훈련 안내" className="flex flex-wrap gap-2 text-[16px] font-semibold">
            <li className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-deep px-3">
              <LineIcon name="clock" size={18} className="text-sand" />
              {LANDING_TIME_LINE}
            </li>
            <li className="hidden min-h-[36px] items-center gap-1.5 rounded-full bg-deep px-3 [word-break:keep-all] sm:inline-flex">
              <LineIcon name="check" size={18} className="shrink-0 text-sand" />
              {LANDING_GAIN_LINE}
            </li>
          </ul>
          <p className="hidden border-l-4 border-sand pl-3 sm:block text-[16px] leading-[1.55] text-brand-tint [word-break:keep-all]">
            {DAMAGE_STAT_TEXT}{" "}
            <a href={DAMAGE_STAT_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-white underline underline-offset-4">
              {DAMAGE_STAT_SOURCE_LABEL}
              <span className="sr-only">(새 창)</span>
            </a>
          </p>
        </div>
        <CtaPanel className="relative" href="/login" noteTone="deep" note="연습용 · 실제 돈은 오가지 않습니다. 받은 훈련 링크가 있다면 그 링크를 다시 눌러 주세요.">
          훈련 시작하기
        </CtaPanel>
      </section>
      <LowerSections />
    </main>
  );
}
