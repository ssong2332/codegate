"use client";

// 반복학습 기획 9.2 — 30초 맛보기(공개 라우트 · 로그인 불필요 · 저장 0 · 서버 호출 0).
// ① 연령 확인(기존 `resolveAgeGateDecision` — 결과는 이 화면 상태에만) → ② 문제 → ③ 해설 → ④ 로그인 유도.
// 문항은 `src/content/drills/items.ts`의 승인 + `tasteEligible`만(`pickTasteItem`). 후보가 0개면 "준비 중" 상태를 보인다.
// 정답 · 오답은 색이 아니라 아이콘 + 글자로 말한다. 세션 화면이 아니라 세션 밖 화면이다(통화 · 메신저 화면 추가 0).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Card, LineIcon } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import { pickTasteItem, type DrillItem } from "@/content/drills/items";
import { AGE_BLOCKED_BODY, AGE_BLOCKED_TITLE, resolveAgeGateDecision } from "@/lib/age/resolveAgeGateDecision";
import { SERVICE_NAME, TASTE_COPY as C } from "@/lib/design/designCopy";

type Step = "age" | "blocked" | "preparing" | "question" | "explain" | "cta";

export default function TastePage() {
  const [step, setStep] = useState<Step>("age");
  const [item, setItem] = useState<DrillItem | null>(null);
  const [guess, setGuess] = useState<"scam" | "safe" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // 화면이 바뀔 때마다 제목으로 포커스를 옮겨 스크린리더가 새 내용을 읽게 한다(첫 렌더는 제외).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const answerAge = (isAtLeast14: boolean) => {
    if (resolveAgeGateDecision(isAtLeast14) === "blocked") {
      setStep("blocked");
      return;
    }
    const picked = pickTasteItem();
    setItem(picked);
    setStep(picked ? "question" : "preparing");
  };

  const answer = (value: "scam" | "safe") => {
    setGuess(value);
    setStep("explain");
  };

  const correct = item !== null && guess === item.answer;
  const h2 = "text-[26px] font-bold leading-[1.35] text-ink [word-break:keep-all] outline-none";
  const homeLink = (
    <Link
      href="/"
      className="flex min-h-[56px] items-center justify-center rounded-[8px] border-[1.5px] border-line-strong bg-surface px-6 text-[17px] font-semibold text-ink hover:bg-brand-tint"
    >
      {C.home}
    </Link>
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-page">
      <header className="flex min-h-[56px] items-center gap-2 border-b border-line bg-surface px-4">
        <Link href="/" className="flex min-h-[48px] items-center gap-2 text-ink" aria-label="처음 화면으로">
          <LineIcon name="shield" className="text-brand" />
          <span className="text-[18px] font-bold">{SERVICE_NAME}</span>
        </Link>
      </header>
      <div className="flex flex-1 flex-col gap-5 px-5 pb-8 pt-6" aria-live="polite">
        {step === "age" && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className={h2}>{C.ageTitle}</h1>
            <p className="text-[18px] leading-[1.7] text-ink-sub">{C.ageBody}</p>
            <div className="flex flex-col gap-3">
              <Button type="button" variant="primary" onClick={() => answerAge(true)}>{C.ageYes}</Button>
              <Button type="button" variant="secondary" onClick={() => answerAge(false)}>{C.ageNo}</Button>
            </div>
          </>
        )}

        {step === "blocked" && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="flex items-start gap-2 text-[22px] font-bold leading-[1.4] text-danger outline-none">
              <span aria-hidden="true">⚠</span>
              <span>{AGE_BLOCKED_TITLE}</span>
            </h1>
            <p className="text-[18px] leading-[1.7] text-ink-sub">{AGE_BLOCKED_BODY}</p>
            {homeLink}
          </>
        )}

        {step === "preparing" && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className={h2}>{C.preparing}</h1>
            {homeLink}
          </>
        )}

        {step === "question" && item && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className={h2}>{C.question}</h1>
            {/* 문항의 문자 · 화면은 텍스트로만 그린다 — 링크는 누를 수 없는 글자(외부 이동 0). */}
            {/* 상황 한 줄 — 정답이 "내가 결제 · 주문 · 신청했나"에 달린 문항만(없으면 줄 없음). */}
            {item.context && (
              <p className="text-[16px] leading-[1.6] text-ink-sub [word-break:keep-all]">
                <span className="font-semibold">{C.contextLabel}</span>
                {item.context}
              </p>
            )}
            <div role="group" aria-label={item.kind === "sms" ? C.messageLabel : C.screenLabel}>
              <Card title={item.sender}>
                <p className="whitespace-pre-line break-words text-[18px] leading-[1.7]">{item.body}</p>
              </Card>
            </div>
            <div className="flex flex-col gap-3">
              <Button type="button" variant="secondary" onClick={() => answer("scam")}>{C.guessScam}</Button>
              <Button type="button" variant="secondary" onClick={() => answer("safe")}>{C.guessSafe}</Button>
            </div>
          </>
        )}

        {step === "explain" && item && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className={`${h2} flex items-start gap-2`}>
              <LineIcon name={correct ? "check" : "alert"} size={28} className={`mt-1 shrink-0 ${correct ? "text-success" : "text-caution"}`} />
              <span>{correct ? C.right : C.wrong}</span>
            </h1>
            <Card title={C.signalsTitle}>
              <ol className="flex list-decimal flex-col gap-1.5 pl-6 text-[18px] leading-[1.6]">
                {item.signals.map((signal) => (
                  <li key={signal}>{signal}</li>
                ))}
              </ol>
            </Card>
            <p className="text-[18px] leading-[1.7] text-ink-sub [word-break:keep-all]">{item.explanation}</p>
            {item.source.kind === "real" && (
              <p className="text-[16px] leading-[1.6] text-ink-sub">
                {C.sourcePrefix}
                {item.source.org} · {item.source.date}
              </p>
            )}
            <Button type="button" variant="primary" onClick={() => setStep("cta")}>{C.next}</Button>
          </>
        )}

        {step === "cta" && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className={h2}>{C.ctaTitle}</h1>
            <p className="text-[18px] leading-[1.7] text-ink-sub [word-break:keep-all]">{C.ctaBody}</p>
            <div className="flex flex-col gap-3">
              <Link
                href="/login"
                className="flex min-h-[56px] items-center justify-center rounded-[8px] bg-brand px-6 text-[18px] font-semibold text-white hover:bg-brand-hover"
              >
                {C.ctaLogin}
              </Link>
              {homeLink}
            </div>
          </>
        )}
      </div>
      <LegalLinks className="pb-6" />
    </main>
  );
}
