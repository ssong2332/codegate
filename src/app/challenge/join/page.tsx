"use client";

// UX-021 사용자2 동의 랜딩 (Track A/C, T37, AC-040/048/049, §14.7/ADR-0006).
//
// Entry: 사용자1이 공유한 링크(`/challenge/join?token=...`)를 로그인 없이 연다(AC-048). next.config.ts
// `output:"export"` 제약상 동적 경로 세그먼트 대신 이 앱의 기존 관례(report/replay 등)와 동일한
// query-param 패턴을 쓴다.
//
// **동의 흐름(§14.7/ADR-0006 A1)**: "동의하고 시작" 탭 → `signInAnonymously`(로그인 UI 없음, 익명
// uid 확보) → `consentChallenge({token})`(체험 세션 생성) → 그 sessionId를 세션 화면(UX-014,
// session/play)이 읽는 방식(getPendingSessionId, query param 아님)에 맞춰 `setPendingSessionId`로
// 채택한 뒤 `/session/play`로 이동한다(record/clone/wait 화면의 기존 관례와 동일).
// T186(R-5) — 이미 비익명(Google)으로 로그인한 브라우저는 `signInAnonymously`를 건너뛰고 그 계정으로
// 동의한다(needsAnonymousSignInForConsent). 그 체험 리포트는 /history · 방어 등급에서 빠진다(UX-012).
//
// **무동의 경로 없음(AC-040)**: 이 화면에는 "동의하고 시작" 외에 체험(통화)로 진입하는 버튼/링크가
// 존재하지 않는다 — 동의 전에는 어떤 복제 음성도 재생되지 않는다.
//
// **T49(#20 · MVP #20 · Architecture.md §14.8.2) — 채널 인지 랜딩(D-28)**: `getChallengeLanding`이
// 이제 `channel`을 함께 반환한다. 메신저 챌린지(AC-051)는 (1) 고지 문구에서 음성/전화 프레이밍·
// "복제 음성" 표현을 빼고 "메시지(카톡/문자)"로 바꾸고(음성 없는 챌린지엔 재생할 복제 음성이
// 없음), (2) 동의 성공 후 `/session/play`(UX-014) 대신 `/session/messenger`(UX-022)로 이동한다.
// 동의 게이트(AC-040)·무동의 차단·신고(AC-049)·만료 처리는 채널 무관으로 완전히 동일하다.
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signInAnonymously } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { getChallengeLanding, consentChallenge, reportChallenge, warmCloneEngineByLink } from "@/lib/api";
import { createCloneWarmup, needsFreshWarmCheck, type CloneWarmup } from "@/lib/realtime/cloneWarmup";
import CloneWarmWait from "@/components/CloneWarmWait";
import type { ChallengeReportReason } from "@/lib/api";
import {
  setPendingSessionId,
  setOpeningAudioUrl,
  setOpeningMessageText,
  setChallengeToken,
  setPendingChallengeName,
} from "@/lib/recording";
import { DIFFICULTY_LABEL, type DifficultyLevel } from "@/lib/difficulty";
import {
  COMPLETED_LANDING_BODY,
  COMPLETED_LANDING_TITLE,
  needsAnonymousSignInForConsent,
  resolveChallengeLandingView,
  resolveConsentFailureView,
} from "@/lib/challenge";
import { INVITE_LINK_LIFE, blockedParts, inviteLead } from "@/lib/challenge/inviteCopy";
import Drill from "@/components/ui/drill/Drill";
import { Sign } from "@/components/ui/drill/art";
import { DrillState, Wait } from "@/components/ui/drill/parts";
import CollectionNoticeBox from "@/components/CollectionNoticeBox";
import { RECIPIENT_COLLECTION_NOTICE } from "@/lib/consent/collectionNotice";
import { AGE_BLOCKED_BODY, AGE_BLOCKED_TITLE, MIN_AGE, resolveAgeGateDecision } from "@/lib/age/resolveAgeGateDecision";
import { CHALLENGE_INVALID_LINK_MESSAGE, classifyLoadError } from "@/lib/loaderror/loadErrorView";
import InviteRoom, { InviteLogo } from "./InviteRoom";
import "./join.css";

const SCREEN = "s-invite s-join";

// T181 C5(UX v1.27 D-75) — "completed" = UX-021 Error (c) 완료 안내(체험이 끝난 훈련의 링크 재진입).
type PageState = "no-token" | "loading" | "blocked" | "load-error" | "ready" | "completed";

const REPORT_REASON_LABELS: { value: ChallengeReportReason; label: string }[] = [
  { value: "unwanted", label: "원치 않는 체험이에요" },
  { value: "harassment", label: "괴롭힘·악용으로 느껴져요" },
  { value: "impersonation_concern", label: "사칭 오남용이 걱정돼요" },
  { value: "other", label: "기타" },
];

export default function ChallengeJoinPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [state, setState] = useState<PageState>(token ? "loading" : "no-token");
  const [blockedMessage, setBlockedMessage] = useState<string>("이 링크는 더 이상 이용할 수 없습니다.");
  const [displayName, setDisplayName] = useState<string>("");
  // T49(#20, D-28) — 부재 없이 항상 확정값이나, 로드 전 기본값은 "voice"(기존 문구 유지).
  const [channel, setChannel] = useState<"voice" | "messenger">("voice");
  // T72(UX-021 v1.11) — 발신자가 고른 강도. 로드 전에는 null이라 아무 것도 표기하지 않는다
  // (근거 없는 표기 금지 — 서버가 확정값을 줄 때만 화면에 나타난다).
  const [difficultyLevel, setDifficultyLevel] = useState<DifficultyLevel | null>(null);
  const [consenting, setConsenting] = useState(false);
  // 점검표 U3 — 들어가기 전 만 14세 이상 확인(받는 분 자기신고). 미만이라고 밝히면 연령 확인 화면과 같은 차단 안내로 끝난다.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [ageBlocked, setAgeBlocked] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState<ChallengeReportReason>("unwanted");
  const [reportNote, setReportNote] = useState("");
  const [reportState, setReportState] = useState<"idle" | "submitting" | "submitted" | "error">(
    "idle",
  );
  // T181 C5(UX-021 v1.27 노트 (8)) — 완료 안내로 바뀌면 제목에 포커스한다(UX-007 종료 고지와 같은 관례).
  const completedHeadingRef = useRef<HTMLHeadingElement>(null);
  // §143.22 — 링크가 열린 순간부터 복제 목소리 서버를 켠다(동의 전 = 서버 GPU만 · 녹음 · 개인정보 · 통화 0). 복제 목소리 챌린지가 아니면 서버가 off.
  const [warmup] = useState<CloneWarmup | null>(() =>
    token
      ? createCloneWarmup({
          call: () => warmCloneEngineByLink(token),
          now: () => Date.now(),
          sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        })
      : null,
  );
  const [voiceWait, setVoiceWait] = useState(false);
  // UX D-178 — 아래에 붙은 단추는 지금 할 일을 말한다: 아직 나이 확인까지 안 내려왔나, 보고 있나.
  const [ageSeen, setAgeSeen] = useState(false);
  const agePickRef = useRef<HTMLLabelElement>(null);
  const footRef = useRef<HTMLDivElement>(null);

  const loadLanding = async (t: string) => {
    const result = await getChallengeLanding({ token: t });
    // AC-048/§14.4 — 만료됐거나(expired) 더 이상 진행 불가능한 status면 진입을 차단한다. status가
    // pending/consented/in_progress면(§14.4 "중도 이탈 복귀") 동의 화면을 그대로 보여준다 — 실제
    // "이미 다른 사람이 동의함" 판정은 consentChallenge가 서버에서 최종 검증한다(AC-040 재확인).
    // T181 C5(§69.15.2 · UX v1.27 D-75) — 판정은 resolveChallengeLandingView 1곳에 둔다(14칸 진리표
    // W-1T). 체험이 끝난 챌린지(completed)는 링크 만료와 무관하게 Error (c) 완료 안내다(차단 유지). 그
    // 밖의 판정 · 문구는 T181 전과 같다.
    const view = resolveChallengeLandingView(result);
    if (view === "completed") {
      setState("completed");
      return;
    }
    if (view !== "consent") {
      setBlockedMessage(
        view === "expired" ? "이 링크는 만료되었습니다." : "이 챌린지는 더 이상 이용할 수 없습니다.",
      );
      setState("blocked");
      return;
    }
    setDisplayName(result.displayName);
    setChannel(result.channel);
    // T72(UX-021 v1.11, AC-040/064) — 발신자가 고른 난이도를 동의 **전에** 함께 보여준다.
    // 이는 사전 동의의 정보량을 늘리는 방향이며, 동의 게이트 로직은 아무것도 바뀌지 않는다(D-42).
    setDifficultyLevel(result.difficultyLevel);
    setState("ready");
  };

  // UX-01(외부 보안 점검 2026-11-01) — 잘못된 · 없는 링크(not-found · invalid-argument)는 다시 시도해도
  // 같으므로 차단 안내로 끝낸다. 네트워크 · 일시 오류만 "다시 시도" 화면(load-error)이다.
  const handleLoadFailure = (error: unknown) => {
    if (classifyLoadError(error) === "retryable") {
      setState("load-error");
      return;
    }
    setBlockedMessage(CHALLENGE_INVALID_LINK_MESSAGE);
    setState("blocked");
  };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        await loadLanding(token);
      } catch (error) {
        if (!cancelled) handleLoadFailure(error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!warmup) return;
    warmup.start();
    return () => warmup.stop();
  }, [warmup]);

  // T181 C5 — Error (c) 진입 시 1회 제목으로 포커스(경고 알림 대신 제목 → 본문 순으로 읽힌다).
  useEffect(() => {
    if (state === "completed") completedHeadingRef.current?.focus();
  }, [state]);

  useEffect(() => {
    const pick = agePickRef.current;
    if (state !== "ready" || !pick) return;
    const observer = new IntersectionObserver(([entry]) => setAgeSeen(entry.isIntersecting || entry.boundingClientRect.top < 0), {
      rootMargin: "0px 0px -170px 0px",
    });
    observer.observe(pick);
    return () => observer.disconnect();
  }, [state]);

  /** 동의 단추가 아니다 — 아직 안 읽은 안내로, 다 읽었으면 나이 확인으로 데려간다. */
  const handleShowNext = () => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (ageSeen) {
      agePickRef.current?.scrollIntoView({ behavior, block: "center" });
      agePickRef.current?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    const tops = Array.from(document.querySelectorAll("[data-stop]"), (el) => el.getBoundingClientRect().top);
    const next = tops.find((top) => top > 60) ?? tops[tops.length - 1];
    window.scrollBy({ top: Math.min(next - 4, window.innerHeight - 240), behavior });
  };

  const handleRetryLoad = () => {
    if (!token) return;
    setState("loading");
    loadLanding(token).catch(handleLoadFailure);
  };

  const handleConsent = async () => {
    if (!token || consenting || !ageConfirmed) return;
    setConsentError(null);
    setConsenting(true);
    // §143.22 — 동의와 나란히 서버 상태를 다시 확인한다(멈췄거나 오래된 '준비 완료'만 · 진행 중이면 그대로).
    if (channel === "voice" && warmup) {
      if (needsFreshWarmCheck(warmup.get(), Date.now())) warmup.retry();
      else warmup.start();
    }
    try {
      // §14.7/ADR-0006 A1 — 로그인 UI 없이 익명 uid만 확보한다. 이미 같은 브라우저에 익명 세션이
      // 있으면(로컬 persistence) 같은 uid가 그대로 재사용된다(중도 이탈 복귀와 자연히 정합).
      // T186(R-5) — 이미 Google 등으로 로그인돼 있으면 익명 로그인을 건너뛰고 그 계정으로 동의한다
      // (부르면 SDK가 Google 세션을 익명으로 교체한다). 저장된 로그인 복원이 끝난 뒤에 판정한다.
      await auth.authStateReady();
      if (needsAnonymousSignInForConsent(auth.currentUser)) {
        await signInAnonymously(auth);
      }
      const result = await consentChallenge({ token });
      setPendingSessionId(result.sessionId);
      setChallengeToken(token);
      setPendingChallengeName(result.sessionId, displayName);
      if (result.openingAudioUrl) setOpeningAudioUrl(result.openingAudioUrl);
      // 사용자 신고(2026-07-24) — 실시간 통화 "AI가 먼저 말해야" 수정, ScenarioListView.tsx와
      // 동일 근거.
      if (result.openingMessageText) setOpeningMessageText(result.openingMessageText);
      // T49(#20, D-28) — 메신저 챌린지는 UX-022(채팅 셸)로, 보이스 챌린지는 기존대로 UX-014로.
      // §143.22 판정표 WW — 복제 목소리 서버가 아직이면 벨로 가지 않고 대기 화면(준비되면 스스로 넘어간다).
      if (channel === "voice" && warmup && warmup.get().decision !== "advance") {
        setVoiceWait(true);
        return;
      }
      router.push(channel === "messenger" ? "/session/messenger" : "/session/play");
    } catch {
      // T181 C6(§69.15.2 (4) W-2 · OQ-U52) — 동의 화면을 띄워 둔 사이 체험이 끝났으면 재시도는 성공할 수
      // 없다 ⇒ 랜딩을 1회 다시 조회해 완료면 랜딩 로드와 같은 Error (c) 화면으로 바꾼다. 서버 거절
      // 메시지 · 오류 코드는 보지 않는다. 그 밖의 상태 · 재조회 실패는 아래 기존 문구 그대로다.
      if ((await resolveConsentFailureView(() => getChallengeLanding({ token }))) === "completed") {
        setState("completed");
        return;
      }
      setConsentError("동의 처리에 실패했습니다. 다시 시도해 주세요.");
      setConsenting(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!token || reportState === "submitting") return;
    setReportState("submitting");
    try {
      await reportChallenge({
        token,
        reason: reportReason,
        ...(reportNote.trim() ? { note: reportNote.trim() } : {}),
      });
      setReportState("submitted");
    } catch {
      setReportState("error");
    }
  };

  if (voiceWait && warmup) {
    return (
      <Drill className={SCREEN} themeColor="#003A22">
        <CloneWarmWait
          warmup={warmup}
          displayName={displayName}
          onReady={() => router.push("/session/play")}
          onExit={() => router.push("/")}
        />
      </Drill>
    );
  }

  if (ageBlocked) {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo />
          <DrillState kind="error" title={AGE_BLOCKED_TITLE} body={AGE_BLOCKED_BODY} />
        </main>
      </Drill>
    );
  }

  if (state === "no-token") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo />
          <DrillState kind="error" title="유효한 링크가 아닙니다." body="받은 링크를 다시 확인해 주세요.">
            {/* 시안 A 8번(UX D-132 (4)) — 오류 화면에 "다음에 할 일" 한 줄. */}
            <p>링크가 열리지 않으면 보낸 분께 새 링크를 부탁하세요.</p>
            <button type="button" className="go" onClick={() => router.push("/")}>
              처음으로
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  if (state === "loading") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo />
          <DrillState kind="loading" title="링크를 확인하는 중입니다" />
        </main>
      </Drill>
    );
  }

  if (state === "blocked") {
    const { title, body } = blockedParts(blockedMessage);
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo />
          <DrillState kind="error" title={title} body={body} />
        </main>
      </Drill>
    );
  }

  // T181 C5 — UX-021 Error (c) "이미 끝난 훈련"(UX v1.27 D-75 · 노트 (1)(2)(8)). 차단은 그대로다 —
  // 동의 · 신고 · 다시 시도 · 처음으로 버튼이 하나도 없다. 경고가 아니라 완료 안내라 ⚠ · 경고색 ·
  // role="alert"를 쓰지 않고, 이미 나온 사람의 표식 + 제목 → 본문으로 말한다(UX D-178). 상시 고지 · 난이도 ·
  // 표시 이름은 동의 화면의 요소라 두지 않고, 서비스 이름도 여기서는 누르는 것이 아니다.
  if (state === "completed") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo link={false} />
          <div className="state">
            <Sign aria-hidden="true" />
            <h1 ref={completedHeadingRef} tabIndex={-1} className="h2">
              {COMPLETED_LANDING_TITLE}
            </h1>
            {COMPLETED_LANDING_BODY.map((sentence) => (
              <p key={sentence}>{sentence}</p>
            ))}
          </div>
        </main>
      </Drill>
    );
  }

  if (state === "load-error") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          <InviteLogo />
          <DrillState kind="error" title="링크 정보를 불러오지 못했습니다." body="다시 시도해 주세요.">
            <button type="button" className="go" onClick={handleRetryLoad}>
              다시 시도
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  // state === "ready"
  // 안내 요점 3개(챌린지 플로우.dc.html "화면 2" 안내 포인트 카드 재현) — 기존 한 문단이 담고
  // 있던 문장을 그대로 셋으로 나눈 것뿐, 새 정보를 추가하지 않았다(제목에 이미 있는 표시 이름
  // 소개 문장만 중복이라 제외).
  // T49(#20, D-28 채널 인지 문구) — 메신저 챌린지는 음성/전화 프레이밍·"복제 음성" 표현을 빼고
  // "메시지(카톡/문자)"로 바꾼다(재생할 복제 음성 자체가 없음, AC-051/054). 게이트 로직(AC-040)은
  // 채널 무관으로 완전히 동일 — 문구만 다르다.
  // UX D-178 — 문장은 그대로 두고 핵심 말만 굵게 한다([문장, 굵게 할 부분]).
  const consentPoints: [string, string][] = [
    channel === "messenger"
      ? ["지금부터 받는 메시지(카톡·문자)는 실제가 아닌 훈련입니다.", "실제가 아닌 훈련입니다."]
      : ["지금부터 받는 전화·문자는 실제가 아닌 훈련입니다.", "실제가 아닌 훈련입니다."],
    ["실제로 돈이 오가지 않습니다. 실제 계좌번호·비밀번호는 말하거나 입력하지 마세요.", "실제로 돈이 오가지 않습니다."],
    [channel === "messenger" ? "대화 중 언제든 끊을 수 있습니다." : "통화 중 언제든 끊을 수 있습니다.", "언제든 끊을 수 있습니다."],
  ];

  const messenger = channel === "messenger";
  return (
    <Drill className={SCREEN} themeColor="#003A22">
      <main>
        <InviteRoom displayName={displayName} messenger={messenger} footRef={footRef} />
        <div className="wrap big">
          <section className="sec" data-stop>
            <h2 className="sr-only">시작하기 전에 알아 두실 것</h2>
            <p className="after3">{INVITE_LINK_LIFE}</p>
            <p className="lead off">{inviteLead(messenger)}</p>
            <ul className="vow">
              {consentPoints.map(([text, strong]) => {
                const at = text.indexOf(strong);
                return (
                  <li key={text}>
                    {text.slice(0, at)}
                    <b>{strong}</b>
                    {text.slice(at + strong.length)}
                  </li>
                );
              })}
            </ul>
            {/* T72(UX-021 v1.11, AC-040/064) — 발신자가 고른 강도를 동의 전에 알린다. 고급이면 "강한
                압박이 이어질 수 있습니다"를 **동의 전에 명시**한다(정보량 증가 방향). 난이도는 동의
                게이트를 우회·완화·게이팅하지 않는다(D-42) — 위 안내 3개·신고·차단은 전부 무변경. */}
            {difficultyLevel && (
              <p className="lv">
                훈련 강도: <b>{DIFFICULTY_LABEL[difficultyLevel]}</b>
                {difficultyLevel === "advanced" && (
                  <>
                    {" "}
                    — <b>실제와 가깝게 강한 압박이 이어질 수 있습니다.</b>
                  </>
                )}
              </p>
            )}
          </section>

          <section className="sec agree" data-stop aria-label="동의">
            <CollectionNoticeBox notice={RECIPIENT_COLLECTION_NOTICE} />
            <div>
              <div className="age" data-stop>
                <label className="pick" ref={agePickRef}>
                  <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} />
                  <span>만 {MIN_AGE}세 이상입니다.</span>
                </label>
                <button type="button" className="txt ink" onClick={() => setAgeBlocked(resolveAgeGateDecision(false) === "blocked")}>
                  만 {MIN_AGE}세 미만이에요
                </button>
              </div>

              {/* AC-049 — 신고 버튼 위치(이 랜딩). 정책·데이터 모델은 architect(§14.5), 이 화면은 UI만. */}
              <div className="rep">
                {!showReportForm ? (
                  <button type="button" className="txt ink" onClick={() => setShowReportForm(true)}>
                    원치 않는 챌린지인가요? 신고하기
                  </button>
                ) : reportState === "submitted" ? (
                  <p role="status" className="done">
                    신고가 접수되었습니다. 이 챌린지는 더 이상 재생되지 않습니다.
                  </p>
                ) : (
                  <>
                    <fieldset>
                      <legend>신고 사유를 선택해 주세요</legend>
                      {REPORT_REASON_LABELS.map((option) => (
                        <label key={option.value} className="pick">
                          <input
                            type="radio"
                            name="report-reason"
                            value={option.value}
                            checked={reportReason === option.value}
                            onChange={() => setReportReason(option.value)}
                            disabled={reportState === "submitting"}
                          />
                          <span>{option.label}</span>
                        </label>
                      ))}
                    </fieldset>
                    <label className="field">
                      <b>추가 메모(선택)</b>
                      <textarea
                        value={reportNote}
                        onChange={(event) => setReportNote(event.target.value)}
                        disabled={reportState === "submitting"}
                        rows={3}
                      />
                    </label>
                    {reportState === "error" && (
                      <p role="alert" className="err">
                        <span>신고 접수에 실패했습니다. 다시 시도해 주세요.</span>
                      </p>
                    )}
                    <div className="two">
                      <button
                        type="button"
                        className="btn2 on"
                        onClick={() => void handleSubmitReport()}
                        disabled={reportState === "submitting"}
                      >
                        {reportState === "submitting" ? "접수하는 중..." : "신고하기"}
                      </button>
                      <button type="button" className="btn2" onClick={() => setShowReportForm(false)} disabled={reportState === "submitting"}>
                        취소
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="foot room" ref={footRef}>
          {consentError && (
            <p role="alert" className="err">
              <span>{consentError}</span>
            </p>
          )}
          <div className="in2">
            {/* AC-040 — 무동의로 체험(통화)에 진입하는 버튼/경로는 이 화면에 존재하지 않는다. 나이를 확인하기 전의 단추는 안내로 데려갈 뿐이다. */}
            {ageConfirmed || consenting ? (
              <button type="button" className="go" onClick={() => void handleConsent()} disabled={consenting || !ageConfirmed}>
                {consenting ? (
                  <>
                    <span role="status">시작하는 중</span>
                    <Wait />
                  </>
                ) : (
                  <span>동의하고 시작</span>
                )}
              </button>
            ) : (
              <button type="button" className="go down" onClick={handleShowNext} aria-disabled={ageSeen}>
                <span>{ageSeen ? `만 ${MIN_AGE}세 이상인지 확인해 주세요` : "아래 안내 읽기"}</span>
              </button>
            )}
            {/* 상시 노출 훈련 초대 고지 — 닫을 수 없다. 동의 전 무동의 재생 없음(AC-040)을 화면 진입 즉시 재확인시킨다. */}
            <p className="said">
              <b>훈련 초대입니다.</b> 동의 전에는 전화가 오지 않고, 어떤 목소리도 재생되지 않아요.
            </p>
          </div>
        </div>
      </main>
    </Drill>
  );
}
