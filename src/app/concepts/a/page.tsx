"use client";
// [시안 A · 병합 금지] 체험 예고편형 — 히어로에 실제 통화 화면 모양의 휴대폰 예고편. 신뢰(남색 · 큰 글자)는 그대로, 긴장감은 휴대폰이 맡는다.
// 모바일: 제목 → 휴대폰 → 시작 판(360×640 첫 화면 안). 넓은 화면: 왼쪽 글 · 오른쪽 휴대폰. 아래 섹션은 운영 "/"과 같다.
import Link from "next/link";
import { CtaPanel, DisplayTitle, LineIcon } from "@/components/ui";
import { LANDING_GAIN_LINE, LANDING_TIME_LINE, SERVICE_NAME } from "@/lib/design/designCopy";
import CallTrailer from "../_shared/CallTrailer";
import LowerSections from "../_shared/LowerSections";
import { useLandingGate } from "../_shared/useLandingGate";

export default function ConceptA() {
  const show = useLandingGate();
  if (!show) return null;
  return (
    <main className="flex w-full flex-col bg-brand text-white">
      <section aria-labelledby="ca-title" className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col">
        <header className="flex min-h-[56px] items-center gap-2 px-[22px]">
          <LineIcon name="shield" className="text-white" />
          <p className="text-[18px] font-bold">{SERVICE_NAME}</p>
          <Link href="/faq" className="ml-auto inline-flex min-h-[48px] shrink-0 items-center px-1 text-[16px] font-semibold whitespace-nowrap text-white underline underline-offset-4">
            자주 묻는 질문
          </Link>
        </header>
        <div className="flex flex-1 flex-col gap-3 px-[22px] pt-1 pb-3 md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-12">
          <div className="flex flex-col gap-4">
            <DisplayTitle as="h1" size="lg" className="md:text-[46px]! md:leading-[1.2]!">
              <span id="ca-title">
                사기 전화, <br />
                미리 한 번 받아 보세요
              </span>
            </DisplayTitle>
            <div className="hidden flex-col gap-4 md:flex">
              <span className="self-start bg-sand px-[10px] py-1 text-[16px] font-bold text-ink">연습용 · 실제 돈은 오가지 않습니다</span>
              <p className="text-[19px] leading-[1.65] text-brand-tint [word-break:keep-all]">
                AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
              </p>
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
        <CtaPanel href="/login" noteTone="deep" note="연습용 · 실제 돈은 오가지 않습니다. 받은 훈련 링크가 있다면 그 링크를 다시 눌러 주세요.">
          훈련 시작하기
        </CtaPanel>
      </section>
      {/* 모바일에서 히어로에 못 넣은 소개 문장 — 넓은 화면은 히어로 왼쪽에 이미 있다. */}
      <section aria-label="훈련 소개" className="mx-auto w-full max-w-3xl px-[22px] pt-10 md:hidden">
        <p className="text-[18px] leading-[1.65] text-brand-tint [word-break:keep-all]">
          AI가 사기범 역할을 맡아 앱 화면 안에서 전화와 문자를 재현합니다(진짜 전화 · 문자는 오지 않습니다). 끝나면 어디서 속을 뻔했는지 짚어 드립니다.
        </p>
        <p className="mt-2 text-[18px] font-semibold">
          {LANDING_TIME_LINE} · {LANDING_GAIN_LINE}
        </p>
      </section>
      <LowerSections />
    </main>
  );
}
