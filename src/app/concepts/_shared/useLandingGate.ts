"use client";
// 시안 공통 — 운영 "/"(src/app/page.tsx)의 로그인 사용자 이동(동의 → 연령 → /scenarios)을 그대로 옮긴 것.
// 반환값 true = 비로그인 · 판정 끝 → 소개 화면을 그린다.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";

export function useLandingGate(): boolean {
  const { user, loading } = useCurrentUser();
  const router = useRouter();
  useEffect(() => {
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
        if (!cancelled) router.replace(ageVerified ? "/scenarios" : "/onboarding/age-gate");
      } catch {
        if (!cancelled) router.replace("/onboarding/consent");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading, router]);
  return !loading && !user;
}
