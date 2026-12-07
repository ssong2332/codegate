"use client";

// UX-013 로그인 — Firebase Auth Google Provider (Track C, T18, AC-027).
// Google 로그인 버튼 1개만 노출(OQ-U5 확정 — 이메일/비밀번호 폼 없음). 상태는 UX.md UX-013의
// States/Failure 스펙을 그대로 따른다: Loading(버튼 비활성+스피너) / Error(취소·팝업차단·
// 네트워크 구분 안내 + 다시 시도) / Success(RouteGuard가 다음 화면으로 이동).
import { DisplayTitle, LineIcon } from "@/components/ui";
import LegalLinks from "@/components/LegalLinks";
import { useEffect, useRef, useState } from "react";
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

type ViewState = "idle" | "loading" | "error";

export default function LoginPage() {
  const [viewState, setViewState] = useState<ViewState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // OQ-A84 — 챌린지 체험(익명) 세션이 남은 채 본인 훈련 경로에 오면 RouteGuard가 여기로 보낸다.
  // 익명 사용자는 이 화면에 머물 수 있고, Google 로그인이 성공하면 SDK가 익명 사용자를 교체한다.
  const { user } = useCurrentUser();
  const isAnonymousSession = user?.isAnonymous === true;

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
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col bg-page px-6 pb-10 pt-16">
      {/* UX.md v1.18 P-30(세로 여백 상한) · D-62 · D-63 — 사용자 지적 "비율이 좀 별로야".
          기존 `justify-center` 한 개를 위·아래 두 개의 탄성 스페이서로 분해했다(중앙 정렬 =
          남는 높이를 위아래로 반씩 나눈 것과 산술적으로 동일하므로 짧은 화면 배치는 무변경).
          **상단 스페이서에만** 상한을 걸어(D-62 = max(375×812 실측 209.02px, 256px) = 256px)
          긴 화면에서 콘텐츠가 아래로 밀려나는 것을 끊고, 상한을 넘긴 높이는 전부 하단
          스페이서(= 본문 ↔ 로그인 버튼 사이)에 쌓이게 한다(D-63 — 버튼의 하단 고정 유지).
          ⛔ 뷰포트 높이에 대한 단일 규칙이다. sm:/md:/lg: 세로 분기 금지(D-57 ㄹ 계승). */}
      {/* UX D-141(시안 E2) — 왼쪽 정렬 · 함렛 큰 제목. Google 버튼은 Google 표기 규정대로 흰 바탕 그대로 둔다. */}
      <div className="flex flex-1 flex-col items-start text-left">
        <div aria-hidden="true" className="max-h-[256px] flex-1" />
        <div className="mb-6 flex h-[72px] w-[72px] items-center justify-center rounded-[8px] bg-brand-tint">
          <svg className="text-brand" width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2L4 5.5V11C4 16 7.4 20.4 12 21.8C16.6 20.4 20 16 20 11V5.5L12 2Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M8.5 11.5L11 14L15.5 9"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        {/* 시안 A 2번 화면(UX D-132 (4)) — 왜 로그인하는지를 제목으로, 무엇이 저장되는지를 체크 목록으로. 문장은 종전 두 문장을 나눈 것이다(새 약속 0). */}
        <DisplayTitle as="h1" size="xl" className="e2-rise text-ink">훈련 기록을 남기려면 로그인이 필요합니다</DisplayTitle>
        <ul className="mt-5 flex w-full max-w-sm flex-col gap-3 rounded-[8px] border border-line bg-surface p-4 text-left text-[17px] leading-[1.55] text-ink">
          {["Google 계정으로 로그인하면 훈련 기록이 내 계정에 저장됩니다.", "개인정보는 훈련 진행·기록 보관·서비스 오류 확인에 쓰이며, 자세한 내용은 아래 개인정보처리방침에서 볼 수 있습니다."].map((line) => (
            <li key={line} className="flex items-start gap-2.5">
              <LineIcon name="check" size={20} className="mt-[3px] shrink-0 text-success" />
              {line}
            </li>
          ))}
        </ul>
        {isAnonymousSession && (
          <p role="status" className="mt-5 max-w-sm rounded-[8px] bg-brand-tint px-4 py-3 text-[17px] leading-[1.6] text-ink">
            {ANONYMOUS_LOGIN_NOTICE}
          </p>
        )}
        <div aria-hidden="true" className="flex-1" />
      </div>

      <button
        type="button"
        onClick={handleSignIn}
        disabled={isLoading}
        aria-label="Google 계정으로 로그인"
        aria-busy={isLoading}
        className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-[8px] border-[1.5px] border-line-strong bg-white text-[18px] font-semibold text-ink transition-colors hover:bg-brand-tint focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:border-transparent disabled:bg-neutral-tint disabled:text-ink-sub"
      >
        {isLoading ? (
          <span
            aria-hidden="true"
            className="h-5 w-5 animate-spin rounded-full border-[2.5px] border-line-strong border-t-brand"
          />
        ) : (
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.7 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8C43.9 38 46.5 31.8 46.5 24.5z"
            />
            <path
              fill="#FBBC05"
              d="M10.4 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6.1z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.2 0 11.4-2 15.2-5.6l-7.5-5.8c-2.1 1.4-4.8 2.2-7.7 2.2-6.3 0-11.7-3.7-13.6-9l-7.8 6.1C6.5 42.6 14.6 48 24 48z"
            />
          </svg>
        )}
        {isLoading ? "로그인 처리 중..." : "Google로 로그인"}
      </button>

      {/* 개발 전용 — 실제 배포 빌드에는 이 블록 자체가 남지 않는다(DEV_AUTH_ENABLED 데드코드 제거).
          일반 사용자용 기능으로 오인되지 않도록 점선 테두리 + "개발 전용" 라벨로 명확히 구분한다. */}
      {process.env.NODE_ENV !== "production" && DEV_AUTH_ENABLED && (
        <div className="mt-6 rounded-[8px] border border-dashed border-line-strong p-3">
          <p className="mb-2 text-center text-[14px] font-semibold text-caution">
            개발 전용 · 배포 빌드에는 표시되지 않습니다
          </p>
          <button
            type="button"
            onClick={handleDevSignIn}
            disabled={isLoading}
            aria-busy={isLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] bg-avatar-bg text-[17px] font-semibold text-white disabled:opacity-50"
          >
            {/* reviewer Minor #4 — 기본 로그인 버튼은 로딩 중 스피너+문구로 바뀌는데 이 버튼만
                아무 피드백이 없어 눌러도 변화가 안 보였다. 같은 패턴으로 맞춘다.
                Minor #5 — 터치 타깃도 UX.md 접근성 기준(≥48px)에 맞춰 44→48px. */}
            {isLoading && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white"
              />
            )}
            {isLoading ? "로그인 처리 중..." : "에뮬레이터 테스트 계정으로 빠른 로그인"}
          </button>
        </div>
      )}

      {viewState === "error" && errorMessage && (
        <p
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="mt-4 flex items-center justify-center gap-2 text-[17px] text-danger outline-none"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-5 w-5 shrink-0"
          >
            <path
              fillRule="evenodd"
              d="M10 1.5c-4.694 0-8.5 3.806-8.5 8.5s3.806 8.5 8.5 8.5 8.5-3.806 8.5-8.5-3.806-8.5-8.5-8.5ZM10 6a.75.75 0 0 1 .75.75v4a.75.75 0 0 1-1.5 0v-4A.75.75 0 0 1 10 6Zm0 8.5a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8Z"
              clipRule="evenodd"
            />
          </svg>
          <span>{errorMessage}</span>
        </p>
      )}

      <LegalLinks className="mt-6" />
    </main>
  );
}
