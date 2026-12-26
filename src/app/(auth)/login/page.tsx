"use client";

// UX-013 로그인 — Firebase Auth Google Provider (Track C, T18, AC-027).
// Google 로그인 버튼 1개만 노출(OQ-U5 확정 — 이메일/비밀번호 폼 없음). 상태는 UX.md UX-013의
// States/Failure 스펙을 그대로 따른다: Loading(버튼 비활성+스피너) / Error(취소·팝업차단·
// 네트워크 구분 안내 + 다시 시도) / Success(RouteGuard가 다음 화면으로 이동).
import Drill from "@/components/ui/drill/Drill";
import { Pic, Wait } from "@/components/ui/drill/parts";
import Link from "next/link";
import LegalLinks from "@/components/LegalLinks";
import { LOGIN_BACK_LABEL, LOGIN_SCENE_TAG, LOGIN_TITLE_LINES, SCENE_CALLER } from "@/lib/design/designCopy";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getRedirectResult } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  DEV_AUTH_ENABLED,
  devSignIn,
  ensureUserProfile,
  signInWithGoogle,
  useCurrentUser,
} from "@/lib/auth";
import { ANONYMOUS_LOGIN_NOTICE } from "@/lib/auth/anonymousScope";
import roomOff from "@/assets/drill/login-off.webp";
import roomOn from "@/assets/drill/login-on.webp";
import phoneOff from "@/assets/drill/login-phone.webp";
import phoneOn from "@/assets/drill/login-phone-on.webp";
import { playLoginRing } from "./ring";
import "./login.css";

type ViewState = "idle" | "loading" | "error";

/** 마지막 문장을 굵게 — 글은 그대로다. */
function LastBold({ children }: { children: string }) {
  const at = children.lastIndexOf(". ") + 1;
  return (
    <>
      {children.slice(0, at)} <b>{children.slice(at).trim()}</b>
    </>
  );
}

const HANDSET = (
  <svg viewBox="0 0 24 24" fill="#fff">
    <path d="M12 8.600c-3.900 0-7.500 1-10 2.900-.9.700-1.200 1.900-.8 2.900l.7 1.700c.4.900 1.300 1.300 2.200 1l3-1c.8-.300 1.300-1 1.300-1.800v-1.500c2.300-.6 4.900-.6 7.200 0v1.500c0 .8.500 1.500 1.300 1.800l3 1c.9.300 1.800-.1 2.200-1l.7-1.700c.4-1 .1-2.200-.8-2.900-2.500-1.900-6.100-2.900-10-2.900z" />
  </svg>
);

export default function LoginPage() {
  const [viewState, setViewState] = useState<ViewState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // OQ-A84 — 챌린지 체험(익명) 세션이 남은 채 본인 훈련 경로에 오면 RouteGuard가 여기로 보낸다.
  // 익명 사용자는 이 화면에 머물 수 있고, Google 로그인이 성공하면 SDK가 익명 사용자를 교체한다.
  const { user } = useCurrentUser();
  const isAnonymousSession = user?.isAnonymous === true;

  // UX D-180 — 로그인에 성공하면 RouteGuard가 이 화면을 바로 뗀다. 떼어지는 순간에만, 그리고 Google 로그인이 실제로 된 때만 전화가 울린다
  // (실패 · 취소 · 익명 · 처음으로 나감 = currentUser가 없거나 익명 → 아무것도 안 한다. 이미 로그인한 사람에게는 이 화면이 그려지지 않는다).
  useLayoutEffect(
    () => () => {
      const signedIn = auth.currentUser;
      if (signedIn && !signedIn.isAnonymous) playLoginRing();
    },
    [],
  );

  // UX.md Accessibility "Focus Order: 오류 발생 시 포커스를 오류 메시지로." 오류 상태 진입 시
  // 포커스를 오류 메시지로 옮겨 스크린리더/키보드 사용자가 즉시 인지하게 한다.
  useEffect(() => {
    if (viewState === "error") {
      errorRef.current?.focus();
    }
  }, [viewState]);

  useEffect(() => {
    // 팝업 차단(auth/popup-blocked)으로 signInWithRedirect 폴백을 탄 경우, 리다이렉트로
    // 되돌아온 뒤 여기서 결과를 마무리 처리한다(UX-013 Failure (b)).
    let cancelled = false;
    getRedirectResult(auth)
      .then((result) => {
        if (!cancelled && result?.user) {
          return ensureUserProfile(result.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setViewState("error");
          setErrorMessage("Google 로그인에 실패했습니다. 다시 시도해 주세요.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignIn = async () => {
    setViewState("loading");
    setErrorMessage(null);

    const outcome = await signInWithGoogle();

    if (outcome.status === "success" || outcome.status === "redirecting") {
      // success: RouteGuard가 인증 상태 변화를 감지해 다음 화면(UX-001)으로 이동시킨다.
      // redirecting: 브라우저가 Google 로그인 페이지로 이동한다.
      return;
    }

    if (outcome.status === "cancelled") {
      setViewState("error");
      setErrorMessage("Google 로그인을 취소하셨습니다. 다시 시도해 주세요.");
      return;
    }

    setViewState("error");
    setErrorMessage(outcome.message);
  };

  // 개발 전용 빠른 로그인(아이디어 #1) — Google OAuth 팝업은 별도 창이라 자동화로 끝까지 클릭할
  // 수 없어 로그인 이후 화면 전체가 검증 사각지대였다. 인증만 에뮬레이터 이메일 계정 사인인으로
  // 대체하고(T176 §68.2 E2 — 이전엔 익명) 동의·연령 확인 화면은 그대로 거친다. 프로덕션 빌드에서는 DEV_AUTH_ENABLED가 false라 통째로 제거된다.
  const handleDevSignIn = async () => {
    setViewState("loading");
    setErrorMessage(null);
    const outcome = await devSignIn();
    if (outcome.status === "success") return; // RouteGuard가 다음 화면으로 보낸다.
    setViewState("error");
    setErrorMessage(outcome.message);
  };

  const isLoading = viewState === "loading";

  return (
    <Drill className="s-login" themeColor="#004A2B" data-anon={isAnonymousSession || undefined} data-s={viewState}>
      <main>
        <section className="room top">
          <Link href="/" className="home">
            {LOGIN_BACK_LABEL}
          </Link>
          <h1 className="h-sign">
            <span>{LOGIN_TITLE_LINES[0]}</span> <span>{LOGIN_TITLE_LINES[1]}</span>
          </h1>
          <div className="scene" aria-hidden="true">
            <div className="world">
              <div className="pl wl">
                <Pic src={roomOff} fetchPriority="high" />
                <Pic src={roomOn} />
              </div>
              <div className="pl fl">
                <Pic src={roomOff} />
                <Pic src={roomOn} />
              </div>
              <div className="pl ph">
                <Pic src={phoneOff} />
                <Pic src={phoneOn} />
              </div>
              <div className="scr">
                <em>연습 전화</em>
                <b>{SCENE_CALLER}</b>
                <p>수신 전화</p>
                <div>
                  <i>{HANDSET}</i>
                  <i>{HANDSET}</i>
                </div>
              </div>
            </div>
            <p className="tag">{LOGIN_SCENE_TAG}</p>
          </div>
        </section>
        <section className="low wrap">
          {isAnonymousSession && (
            <p role="status" className="an">
              <LastBold>{ANONYMOUS_LOGIN_NOTICE}</LastBold>
            </p>
          )}
          <p className="b">Google 계정으로 로그인하면 훈련 기록이 내 계정에 저장됩니다.</p>
          <p className="sub">
            개인정보는 훈련 진행·기록 보관·서비스 오류 확인에 쓰이며, 자세한 내용은 아래 개인정보처리방침에서 볼 수 있습니다.
          </p>
          {viewState === "error" && errorMessage && (
            <p ref={errorRef} role="alert" tabIndex={-1} className="er">
              <span>{errorMessage}</span>
            </p>
          )}
          <button
            type="button"
            className="go"
            onClick={handleSignIn}
            disabled={isLoading}
            aria-label="Google 계정으로 로그인"
            aria-busy={isLoading}
          >
            {isLoading ? (
              <span>
                <Wait />
                로그인 처리 중...
              </span>
            ) : (
              <span>
                <i className="g">
                  <svg width="24" height="24" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.7 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8C43.9 38 46.5 31.8 46.5 24.5z" />
                    <path fill="#FBBC05" d="M10.4 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6.1z" />
                    <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.6l-7.5-5.8c-2.1 1.4-4.8 2.2-7.7 2.2-6.3 0-11.7-3.7-13.6-9l-7.8 6.1C6.5 42.6 14.6 48 24 48z" />
                  </svg>
                </i>
                Google로 로그인
              </span>
            )}
          </button>

          {/* 개발 전용 — 실제 배포 빌드에는 이 블록 자체가 남지 않는다(DEV_AUTH_ENABLED 데드코드 제거).
              일반 사용자용 기능으로 오인되지 않도록 점선 테두리 + "개발 전용" 라벨로 명확히 구분한다. */}
          {process.env.NODE_ENV !== "production" && DEV_AUTH_ENABLED && (
            <div className="dev">
              <p>개발 전용 · 배포 빌드에는 표시되지 않습니다</p>
              <button type="button" onClick={handleDevSignIn} disabled={isLoading} aria-busy={isLoading}>
                {isLoading ? "로그인 처리 중..." : "에뮬레이터 테스트 계정으로 빠른 로그인"}
              </button>
            </div>
          )}

          <LegalLinks className="lg" />
        </section>
      </main>
    </Drill>
  );
}
