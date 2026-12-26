"use client";

// 반복학습 기획 9.2 — 30초 맛보기(공개 라우트 · 로그인 불필요 · 저장 0 · 서버 호출 0).
// ① 연령 확인(기존 `resolveAgeGateDecision` — 결과는 이 화면 상태에만) → ② 문제 → ③ 해설 → ④ 로그인 유도.
// 문항은 `src/content/drills/items.ts`의 승인 + `tasteEligible`만(`pickTasteItem`). 후보가 0개면 "준비 중" 상태를 보인다.
// 정답 · 오답은 색이 아니라 아이콘 + 글자로 말한다. 세션 화면이 아니라 세션 밖 화면이다(통화 · 메신저 화면 추가 0).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LineIcon } from "@/components/ui";
import { Door } from "@/components/ui/drill/art";
import Drill from "@/components/ui/drill/Drill";
import LegalLinks from "@/components/LegalLinks";
import { pickTasteItem, type DrillItem } from "@/content/drills/items";
import { AGE_BLOCKED_BODY, AGE_BLOCKED_TITLE, resolveAgeGateDecision } from "@/lib/age/resolveAgeGateDecision";
import { TASTE_COPY as C } from "@/lib/design/designCopy";
import SiteLogo from "../SiteLogo";
import "../reading.css";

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
  const homeLink = (
    <Link href="/" className="alt">
      {C.home}
    </Link>
  );

  return (
    <Drill className="s-reading" themeColor="#FFFFFF">
      <main className="taste">
        <SiteLogo />
        <div className="wrap flex flex-1 flex-col" aria-live="polite">
          {step === "age" && (
            <>
              <div className="q">
                <h1 ref={headingRef} tabIndex={-1}>{C.ageTitle}</h1>
                <p>{C.ageBody}</p>
              </div>
              <div className="acts">
                <button type="button" className="go" onClick={() => answerAge(true)}>{C.ageYes}</button>
                <button type="button" className="alt" onClick={() => answerAge(false)}>{C.ageNo}</button>
              </div>
            </>
          )}

          {step === "blocked" && (
            <>
              <div className="q">
                <h1 ref={headingRef} tabIndex={-1} className="bad">{AGE_BLOCKED_TITLE}</h1>
                <p>{AGE_BLOCKED_BODY}</p>
              </div>
              <div className="acts">{homeLink}</div>
            </>
          )}

          {step === "preparing" && (
            <>
              <div className="state">
                <Door open />
                <h1 ref={headingRef} tabIndex={-1}>{C.preparing}</h1>
              </div>
              <div className="acts">{homeLink}</div>
            </>
          )}

          {step === "question" && item && (
            <>
              <div className="q">
                <h1 ref={headingRef} tabIndex={-1}>{C.question}</h1>
              </div>
              {/* 문항의 문자 · 화면은 텍스트로만 그린다 — 링크는 누를 수 없는 글자(외부 이동 0). ⛔ 위험한 말 노랑(`Say`)을 쓰지 않는다 — 답을 미리 알려 준다. */}
              <div role="group" aria-label={item.kind === "sms" ? C.messageLabel : C.screenLabel}>
                <span className="who">{item.sender}</span>
                <p className="say">{item.body}</p>
              </div>
              <div className="acts">
                <button type="button" className="alt" onClick={() => answer("scam")}>{C.guessScam}</button>
                <button type="button" className="alt" onClick={() => answer("safe")}>{C.guessSafe}</button>
              </div>
            </>
          )}

          {step === "explain" && item && (
            <>
              <div className="q">
                <h1 ref={headingRef} tabIndex={-1} className="mark">
                  <LineIcon name={correct ? "check" : "alert"} size={32} />
                  <span>{correct ? C.right : C.wrong}</span>
                </h1>
              </div>
              <h2>{C.signalsTitle}</h2>
              <ol className="sig">
                {item.signals.map((signal) => (
                  <li key={signal}>{signal}</li>
                ))}
              </ol>
              <p className="ex">{item.explanation}</p>
              {item.source.kind === "real" && (
                <p className="sub">
                  {C.sourcePrefix}
                  {item.source.org} · {item.source.date}
                </p>
              )}
              <div className="acts">
                <button type="button" className="go" onClick={() => setStep("cta")}>{C.next}</button>
              </div>
            </>
          )}

          {step === "cta" && (
            <>
              <div className="q">
                <h1 ref={headingRef} tabIndex={-1}>{C.ctaTitle}</h1>
                <p>{C.ctaBody}</p>
              </div>
              <div className="acts">
                <Link href="/login" className="go">
                  {C.ctaLogin}
                </Link>
                {homeLink}
              </div>
            </>
          )}
        </div>
        <LegalLinks className="legal wrap" />
      </main>
    </Drill>
  );
}
