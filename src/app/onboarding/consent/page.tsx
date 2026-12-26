"use client";

// UX-001 사전고지 + 명시적 동의 게이팅 (Track C, T3, AC-012/AC-017).
// RouteGuard(lib/auth, T18)가 이미 인증되지 않은 사용자를 /login으로 보내므로, 이 화면은
// "인증된 사용자"를 전제로 한다(UX.md UX-001 Architect Handoff Assumptions).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { grantConsent, hasGrantedConsent } from "@/lib/consent";
import Drill from "@/components/ui/drill/Drill";
import CollectionNoticeBox from "@/components/CollectionNoticeBox";
import { SELF_COLLECTION_GIST, SELF_COLLECTION_NOTICE } from "@/lib/consent/collectionNotice";
import { isHolding } from "@/lib/motion/screenHold";
import "./consent.css";

// checking: 기존 동의 여부 조회 중 / ready: 미동의 — 폼 노출 / redirecting: 이미 동의 — 다음
// 화면으로 넘어가는 중이라 폼을 그리지 않음. age-gate/page.tsx의 hasVerifiedAge 스킵 패턴과 동일.
type GateState = "checking" | "ready" | "redirecting";

export default function ConsentPage() {
  const { user, loading: userLoading } = useCurrentUser();
  const router = useRouter();
  const [gateState, setGateState] = useState<GateState>("checking");
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // 로그인의 전화 속으로 들어와 도착했나(UX D-180) — 덮개가 이 화면의 머리를 미리 비추고 있다(`login/ring.ts`).
  const [fromRing] = useState(isHolding);
  const footRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // 안내의 제목이 동의 칸 위로 올라오면 '읽기' 표시를 치운다(위로 돌아가면 다시 나온다).
  useEffect(() => {
    const doc = docRef.current;
    const foot = footRef.current;
    if (gateState !== "ready" || !doc || !foot) return;
    const observer = new IntersectionObserver(
      ([entry]) => readRef.current?.classList.toggle("off", entry.isIntersecting || entry.boundingClientRect.top < 0),
      { rootMargin: `0px 0px -${foot.offsetHeight + 10}px` },
    );
    observer.observe(doc);
    return () => observer.disconnect();
  }, [gateState]);

  useEffect(() => {
    if (userLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        // 재방문 사용자는 매 로그인마다 동의를 다시 체크하지 않는다 — age-gate가 hasVerifiedAge로
        // 이미 하는 것과 같은 판단이다(동의는 계정 단위 플래그이지 세션 단위가 아니다).
        const granted = await hasGrantedConsent(user.uid);
        if (cancelled) return;
        if (granted) {
          setGateState("redirecting");
          router.replace("/onboarding/age-gate");
          return;
        }
        setGateState("ready");
      } catch {
        // 조회 실패 시 안전한 기본값은 "동의 화면을 보여준다"다 — 이미 동의한 사용자를 잘못
        // 건너뛰어 AC-012 고지를 누락시키는 쪽보다, 이미 동의한 사용자가 한 번 더 보는 쪽이 낫다.
        if (!cancelled) setGateState("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, userLoading, router]);

  const handleSubmit = async () => {
    if (!user || !checked || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await grantConsent(user.uid);
      // T14: 연령 확인(UX-011)이 동의 직후·녹음 이전에 끼워 들어간다(AC-014) — 근거는
      // src/app/onboarding/age-gate/page.tsx 상단 주석 참조. record로의 직행이었던 이전 경로를
      // age-gate 경유로 1줄만 변경했다(그 외 동의 로직은 무변경).
      router.push("/onboarding/age-gate");
    } catch {
      setError("동의 저장에 실패했습니다. 연결 상태를 확인하고 다시 시도해 주세요.");
      setSubmitting(false);
    }
  };

  if (userLoading || gateState === "checking" || gateState === "redirecting") return null;

  return (
    <Drill className={`s-consent ${fromRing ? "from" : ""}`} themeColor="#F3F8F4">
      {/* AC-012 사전 고지 — 닫기 불가(높이 720px 이하 휴대폰에서는 글과 함께 올라간다). */}
      <div className="drill-note" role="status">
        <p className="wrap">
          <b>모의 훈련입니다.</b> 지금 보시는 내용은 실제 상황이 아닙니다.
        </p>
      </div>
      <main className="wrap">
        <section className="know">
          <h1>
            시작하기 전에
            <br />
            꼭 알아두세요
          </h1>
          {/* AC-012 필수 3요소: (1) 시뮬레이션임 (2) 실제 금전·자격증명 미관여 (3) 언제든 종료 가능. ⛔ 글을 줄이거나 바꾸지 않는다. */}
          <ul>
            <li>
              <b>이것은 실제 사기가 아니라,</b> 미리 겪어보고 대처법을 익히는 훈련용 시뮬레이션입니다.
            </li>
            <li>
              <b>실제 돈이 오가지 않습니다.</b> 훈련 중에는{" "}
              <u>
                <span>실제 계좌번호·비밀번호를</span> 말하거나 입력하지 마세요.
              </u>
            </li>
            <li>
              훈련 중 언제든지 화면의 &quot;훈련 종료&quot; 버튼을 누르면 <b>그 자리에서 바로 멈출 수 있습니다.</b>
              <div className="top-of-call" aria-hidden="true">
                <i>
                  곧 훈련 전화가
                  <br />
                  걸려 옵니다
                </i>
                <span>훈련 종료</span>
              </div>
            </li>
          </ul>
        </section>
        <div className="doc" id="privacy" ref={docRef} tabIndex={-1}>
          <CollectionNoticeBox notice={SELF_COLLECTION_NOTICE} />
        </div>
      </main>
      <div className="foot" ref={footRef}>
        <div className="wrap">
          <a className="gist" href="#privacy">
            <span className="g1">개인정보 수집·이용 안내</span>
            <span className="g3">
              {SELF_COLLECTION_GIST.map((row) => (
                <span key={row.label}>
                  <b>{row.label}</b> {row.text}{" "}
                </span>
              ))}
            </span>
            <span className="rd" ref={readRef}>
              읽기<span className="sr"> — 개인정보 수집·이용 안내로 내려가기</span>
            </span>
          </a>
          <label className="pick">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
              aria-describedby="consent-checkbox-label"
            />
            <span id="consent-checkbox-label">
              위 내용과 개인정보 수집·이용 안내를 모두 확인했으며, 이 훈련 시뮬레이션에 참여하는 것에 동의합니다.
            </span>
          </label>
          <div>
            {error && (
              <p ref={errorRef} role="alert" tabIndex={-1} className="er">
                <span>{error}</span>
              </p>
            )}
            <button
              type="button"
              className="go"
              onClick={handleSubmit}
              disabled={!checked || submitting || !user}
              aria-busy={submitting}
            >
              {submitting ? "저장 중..." : "동의하고 시작"}
            </button>
          </div>
        </div>
      </div>
    </Drill>
  );
}
