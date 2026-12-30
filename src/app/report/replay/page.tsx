"use client";

// UX-018 사후 리플레이 해설 (Track A, T33, AC-038) — D-18: UX-008(요약 리포트)의 확장이 아니라
// 별도 화면. 대화(transcript)를 시간순으로 되짚으며 각 사기 신호 시점(deceivedMoments)에 주석을
// 붙인다. 기존 T9 인프라(reports/{sessionId}, sessions/{sessionId}/messages)만 read하고 신규
// Firestore write·신규 분석 로직은 도입하지 않는다(UX.md UX-018 Architect Handoff
// "신규 데이터 모델·신규 분석 파이프라인을 도입하지 않는다").
//
// Entry: report/page.tsx(UX-008)의 "대화 되짚어보기(리플레이 해설)" → `/report/replay?sessionId=...`.
// Data Operations(UX-018): "Read(transcript·리포트 분석) — 신규 write 없음(리포트는 UX-007/UX-008
// 경로에서 이미 생성)". report/page.tsx는 재시도 가능성 때문에 generateReport(콜러블)를 호출한 뒤
// read하지만, 이 화면은 UX.md가 명시적으로 "신규 write 없음"이라 못박아 두어(리포트 생성 책임은
// UX-008 소관) reports/{sessionId}를 순수 read만 한다 — UX.md가 AGENTS.md Document Priority상
// Tasks.md보다 상위 문서라 이 지점만 판단 근거로 우선했다(문서 간 판단 근거 명시).
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, doc, getDoc, getDocs, orderBy, query, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { scenarios } from "@/content/scenarios";
import { setChallengeResultSharing } from "@/lib/api";
import {
  classifyLoadError,
  REPORT_FORBIDDEN_ACTION_HREF,
  REPORT_FORBIDDEN_ACTION_LABEL,
  REPORT_FORBIDDEN_MESSAGE,
  REPORT_INVALID_LINK_MESSAGE,
  type LoadErrorKind,
} from "@/lib/loaderror/loadErrorView";
import { getChallengeToken } from "@/lib/recording";
import { Door, Msg, Phone, Sign } from "@/components/ui/drill/art";
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState, Say } from "@/components/ui/drill/parts";
import { formatClock, parseMomentSeconds, withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { momentTrack, trackEndSeconds } from "@/lib/report/momentTrack";
import {
  buildReplayTimeline,
  getAnnotatedItems,
  hasVerifyTransfer,
  smsCardTimeLabel,
  type ReplayDeceivedMomentSource,
  type ReplayMockScreenSource,
  type ReplaySmsSource,
  type ReplayTimelineItem,
  type ReplayVerifySource,
} from "@/lib/replay/buildReplayTimeline";
import { readReplayCallLegs, replayCallerFor, type ReplayCallLeg } from "@/lib/replay/replayCaller";
import { resolveRewindEntry } from "@/lib/rewind/rewindEntry";
import { cleanStoredLine } from "@/lib/realtime/thoughtLeak";
import { resolveMockScreenCopy } from "@/lib/report/mockScreenTimelineCopy";
import { readTitleOverride } from "@/lib/report/routeSummaryCopy";
import {
  LATER_REFUSAL_TITLE,
  laterRefusalText,
  mockScreenDeclinedText,
  mockScreenSubmittedText,
  mockScreenWhat,
  NOTICED_SCAM_TITLE,
  noticedScamText,
  readableMask,
  readLaterRefusal,
  readNoticedScam,
  reportTimeBaseMs,
} from "@/lib/report/reportAccuracy";
import { displayTactic, formatMomentLabel, replayMomentNote } from "@/lib/report/reportSummaryCopy";
import { readRiskSignals, riskSignalCopy, RISK_SIGNAL_HEADING, type RiskSignalView } from "@/lib/report/riskSignalCopy";
import {
  countReplaySignalCards,
  isUnansweredReport,
  replayNavEmptyText,
  SIGNAL_CARD_HEADING,
  TACTICS_NOT_FOUND_TEXT,
  UNANSWERED_REPLAY_FOOTER,
  UNANSWERED_REPLAY_INTRO,
  UNANSWERED_REPLAY_STATUS,
} from "@/lib/report/reportTacticsCopy";
import {
  PERSONA_REPLAY_NOTE,
  personaReplayAnchor,
  readPersonaBlock,
  readReplaySenderPersona,
  type ReplaySenderPersonaView,
} from "@/lib/personacard/personaCard";
import { followRoad, type Road } from "./road";
import "./replay.css";

type ReportSummary = {
  wasDeceived: boolean;
  tacticsUsed: string[];
  /** §129.8 — 참가자 발화 수(리포트 문서 값 · 부재 = 옛 리포트). 답 0 문면 판정에만 쓴다. */
  userTurnCount: number | undefined;
  createdAt: Timestamp | null;
};

// T37(UF-005 2인 사용자2, UX-018 "결과 공유 동의") — session.challengeId가 있을 때만 채워진다.
type ChallengeContext = { challengeId: string; displayName: string };

/** 대화의 시각 — 저장된 말의 시각에서 셈한 초. 끝을 믿을 수 없으면 `end`가 null(막대를 그리지 않는다). `kept` = 서버가 확인한 "사기임을 알아챔" · "나중에는 따르지 않음"의 시각 표기. */
type Clock = { at: ReadonlyMap<string, number>; end: number | null; kept: { noticed?: string; later?: string } };

/** 화면의 신호 소제목 — 그림 문자를 뗀 같은 글(카드 수는 `reportTacticsCopy.ts`가 센다). */
const HERE = SIGNAL_CARD_HEADING.replace(/^\S+ /, "");
const NEXT_TIME = "다음에는 이렇게 해 보세요";
const ORDINAL = ["첫 번째", "두 번째", "세 번째", "네 번째", "다섯 번째"];

type PageState = "no-session" | "loading" | "error" | "loaded";

export default function ReplayPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");
  // T74(UX-030 → UX-018 "그때 대화 보기") — 실패 아카이브가 특정 순간을 지목해 들어온다. 값은
  // 리포트 `deceivedMoments` 배열의 인덱스다(화면의 신호 차례와 다를 수 있어 그 순간을 찾아 옮긴다).
  // 없거나 범위를 벗어나면 그냥 처음부터 보여준다(직접 URL 진입 대비).
  const momentParam = searchParams.get("moment");
  const [state, setState] = useState<PageState>(sessionId ? "loading" : "no-session");
  const [errorKind, setErrorKind] = useState<LoadErrorKind>("retryable");
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [timeline, setTimeline] = useState<ReplayTimelineItem[]>([]);
  // D-61 — 모의 화면 항목의 표시 문구는 **같은 순간에 승격된 `deceivedMoment`가 있는가**로 갈린다
  // (`consented` 한 필드로 이분하지 않는다). 타임라인의 `annotation`에서 역산하지 않고 원본 배열을
  // 그대로 들고 있는 이유: 주석 매칭은 **메시지 항목에만** 걸려(§15.6 G17) 앵커 미해결 등에서
  // 근거가 조용히 달라진다 — 판정 근거는 서버가 준 배열 하나로 고정한다.
  const [deceivedMoments, setDeceivedMoments] = useState<ReplayDeceivedMomentSource[]>([]);
  const [scenarioTitle, setScenarioTitle] = useState<string | null>(null);
  const [callerLabel, setCallerLabel] = useState<string>("상대방");
  // Edge 재시험 19 ② — 다통화 변형의 통화별 발신 표시(리포트 `callLegs` · null = 종전 시나리오 번호 하나 · `replayCaller.ts` 판정표 R).
  const [callLegs, setCallLegs] = useState<ReplayCallLeg[] | null>(null);
  // T194-b(UX-018 v1.38 ① · §84.3.7) — 사기범이 카드 값을 처음 말한 줄의 turnIndex(리포트 `personaBlock` 앵커 · 기록 없으면 null).
  const [personaAnchor, setPersonaAnchor] = useState<number | null>(null);
  // 사용자 결정 2026-10-21 ② — 위험 신호(참가자 줄 turnIndex → 항목). 부재 = 빈 배열.
  const [riskSignals, setRiskSignals] = useState<RiskSignalView[]>([]);
  // UX D-133 (5) — 챌린지 수신 세션 + 보낸 분이 넣은 카드일 때만(통화 뒤라 숨길 이유가 없다 · 카드 없으면 null).
  const [senderPersona, setSenderPersona] = useState<ReplaySenderPersonaView | null>(null);
  // 스텝 내비게이션(P-13) — 주석이 달린 항목 중 현재 위치(-1=아직 이동 안 함).
  const [stepPos, setStepPos] = useState(-1);
  const [stepAnnounce, setStepAnnounce] = useState("");
  const [clock, setClock] = useState<Clock>({ at: new Map(), end: null, kept: {} });
  const listRef = useRef<HTMLOListElement>(null);
  const itemRefs = useRef<Map<number, HTMLLIElement>>(new Map());
  const roadRef = useRef<Road | null>(null);
  // T74 — 아카이브(UX-030)에서 `?moment=`로 지목해 들어온 순간으로 딱 한 번 이동하기 위한 래치.
  const deepLinkAppliedRef = useRef(false);

  // T37(UF-005 2인 사용자2 · UX-018 "결과 공유 동의") — challenge가 non-null이면 이 세션은
  // consentChallenge로 만들어진 챌린지 체험 세션이다(session.challengeId 존재).
  const [challenge, setChallenge] = useState<ChallengeContext | null>(null);
  // setChallengeResultSharing({token, share})는 평문 토큰이 필요하다(§14.4) — 동의 시점
  // (challenge/join)에만 알던 값을 탭 범위로 들고 다닌 것을 여기서 읽는다(pendingSession.ts
  // setChallengeToken 주석 참고). 이 탭에서 그 동의 흐름을 거치지 않고(예: 새 탭에서 이 URL을
  // 직접 열어) 도달했다면 값이 없을 수 있다 — 그 경우는 아래에서 버튼 대신 안내만 보여준다.
  const [challengeToken] = useState<string | null>(() => getChallengeToken());
  const [shareState, setShareState] = useState<"idle" | "saving" | "shared" | "declined" | "error">(
    "idle",
  );

  // 네트워크 호출 자체는 setState를 하지 않는 순수 헬퍼로 분리(report/page.tsx·session/end/page.tsx와
  // 동일한 react-hooks/set-state-in-effect 회피 관례).
  const fetchReplay = useCallback(async (sid: string) => {
    const sessionSnap = await getDoc(doc(db, "sessions", sid));
    const sessionData = sessionSnap.data();
    if (!sessionData) throw new Error("session-not-found");

    const reportSnap = await getDoc(doc(db, "reports", sid));
    const reportData = reportSnap.data();
    if (!reportData) throw new Error("report-not-found");

    const messagesSnap = await getDocs(
      query(collection(db, "sessions", sid, "messages"), orderBy("turnIndex", "asc")),
    );
    const messages = messagesSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        role: data.role as "scammer" | "user",
        // §116 — 이미 저장된 사기범 전사에 남은 영어 사고 문장은 그리지 않는다(저장 문서는 고치지 않는다).
        textMasked: cleanStoredLine(data.role as "scammer" | "user", data.textMasked as string),
        turnIndex: data.turnIndex as number,
        channel: data.channel as "voice" | "messenger" | undefined,
        // §55 D3 — 낭독되지 않은 문서 표시를 그대로 넘긴다(제외 판단은 순수 함수가 한다).
        ...(data.notSpoken === true ? { notSpoken: true as const } : {}),
        // §130(UX D-161 (10)) — 사진 턴 표시(이미지는 저장되지 않는다 — 사실만).
        ...(data.photo === true ? { photo: true as const } : {}),
        // Edge 재시험 19 ② — 통화 번호(발신 표시만 고른다 · `replayCaller.ts`).
        ...(typeof data.legIndex === "number" ? { legIndex: data.legIndex as number } : {}),
      };
    });

    // 시각은 덤이다 — 옛 문서에 없으면 그 줄의 시각만 빠진다.
    const base = sessionData.createdAt ? reportTimeBaseMs(sessionData as Parameters<typeof reportTimeBaseMs>[0]) : null;
    const times = messagesSnap.docs.flatMap((docSnap) => {
      const at = docSnap.data().createdAt;
      return at instanceof Timestamp ? [[docSnap.id, at.toMillis()] as const] : [];
    });
    const clock: Clock =
      base === null
        ? { at: new Map(), end: null, kept: {} }
        : {
            at: new Map(times.map(([id, ms]) => [id, Math.max(0, Math.round((ms - base) / 1000))])),
            end: trackEndSeconds((sessionData.endedAt as Timestamp | undefined)?.toMillis(), times.at(-1)?.[1], base),
            kept: {
              noticed: readNoticedScam(reportData.noticedScam)?.timeLabel,
              later: sessionData.challengeId ? undefined : readLaterRefusal(reportData.laterRefusal)?.timeLabel,
            },
          };

    const deceivedMoments = Array.isArray(reportData.deceivedMoments)
      ? (reportData.deceivedMoments as (ReplayDeceivedMomentSource | null)[]).filter(
          (m): m is ReplayDeceivedMomentSource => m !== null,
        )
      : [];

    // T89(§15.1.5, AC-059) — 문자 이벤트는 **리포트 문서 안의 표시 전용 스냅샷**에서 온다.
    // sessions/{sid}/inCallSms를 이 화면이 직접 구독하지 않는 이유: 앵커 해석이 messages를 봐야
    // 가능해 화면마다 해석 로직이 갈라지기 때문이다(§15.1.5 (1) 기각 사유 3행). 부재→빈 배열.
    const smsTimeline = Array.isArray(reportData.smsTimeline)
      ? (reportData.smsTimeline as ReplaySmsSource[])
      : [];

    // T83(§16.3.5, AC-071/AC-038) — 확인 시도도 같은 리포트 스냅샷에서 온다(부재→빈 배열).
    const verifyTimeline = Array.isArray(reportData.verifyTimeline)
      ? (reportData.verifyTimeline as ReplayVerifySource[])
      : [];

    // T84(§15.9.5 e-4, AC-072/AC-073) — 모의 화면 항목도 같은 리포트 스냅샷에서 온다(부재→빈
    // 배열). 3단계 결합 세션은 세 단계가 **하나의 시간축에 병합**돼 표시된다(기존 AC-037 규칙의
    // 연장 — 신규 규칙 없음).
    const mockScreenTimeline = Array.isArray(reportData.mockScreenTimeline)
      ? (reportData.mockScreenTimeline as ReplayMockScreenSource[])
      : [];

    const scenarioId = sessionData.scenarioId as string | undefined;
    const scenario = scenarioId ? scenarios[scenarioId] : undefined;

    const challengeId = sessionData.challengeId as string | undefined;
    const challengeContext: ChallengeContext | null = challengeId
      ? {
          challengeId,
          displayName: (sessionData.challengeCreatorDisplayName as string | undefined) ?? "상대방",
        }
      : null;

    return {
      summary: {
        wasDeceived: Boolean(reportData.wasDeceived),
        tacticsUsed: Array.isArray(reportData.tacticsUsed) ? (reportData.tacticsUsed as string[]) : [],
        userTurnCount:
          typeof reportData.userTurnCount === "number" && Number.isInteger(reportData.userTurnCount) && reportData.userTurnCount >= 0
            ? reportData.userTurnCount
            : undefined,
        createdAt: reportData.createdAt instanceof Timestamp ? reportData.createdAt : null,
      } satisfies ReportSummary,
      timeline: buildReplayTimeline(
        messages,
        deceivedMoments,
        smsTimeline,
        verifyTimeline,
        mockScreenTimeline,
        clock.at,
      ),
      deceivedMoments,
      // 2026-12-17 — 소재가 다른 변형이면 리포트 문서의 머리 제목이 먼저(부재 = 시나리오 제목).
      scenarioTitle: readTitleOverride(reportData.titleOverride) ?? (scenario ? withoutSurface(withoutRepeat(scenario.title, scenario.fraudType)) : null),
      callerLabel: scenario?.callerLabel ?? "상대방",
      callLegs: readReplayCallLegs(reportData.callLegs),
      challenge: challengeContext,
      personaAnchor: personaReplayAnchor(readPersonaBlock(reportData.personaBlock)),
      riskSignals: readRiskSignals(reportData.riskSignals),
      senderPersona: readReplaySenderPersona(sessionData.personaCard, challengeContext !== null),
      clock,
    };
  }, []);

  // 마운트 시 effect 안의 인라인 IIFE와 재시도 클릭 핸들러가 각자 결과에 따라 setState한다
  // (report/page.tsx·session/end/page.tsx와 동일한 react-hooks/set-state-in-effect 회피 관례 —
  // effect 안에서 이름 있는 함수를 통해 setState를 호출하면 정적 분석이 "동기 setState"로 오탐한다).
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchReplay(sessionId);
        if (cancelled) return;
        setReport(result.summary);
        setTimeline(result.timeline);
        setDeceivedMoments(result.deceivedMoments);
        setScenarioTitle(result.scenarioTitle);
        setCallerLabel(result.callerLabel);
        setCallLegs(result.callLegs);
        setChallenge(result.challenge);
        setPersonaAnchor(result.personaAnchor);
        setRiskSignals(result.riskSignals);
        setSenderPersona(result.senderPersona);
        setClock(result.clock);
        setStepPos(-1);
        setState("loaded");
      } catch (error) {
        if (cancelled) return;
        setErrorKind(classifyLoadError(error));
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, fetchReplay]);

  // T37 — 결과 공유 동의/거부. share=false도 명시 기록한다(§14.1 부재=미동의와 구분되는 "명시적
  // 아니오", userAccess.ts 주석 참고). 실패해도 리플레이 열람 자체는 막지 않는다(비차단).
  const handleShareResult = async (share: boolean) => {
    if (!challengeToken || shareState === "saving") return;
    setShareState("saving");
    try {
      await setChallengeResultSharing({ token: challengeToken, share });
      setShareState(share ? "shared" : "declined");
    } catch {
      setShareState("error");
    }
  };

  const steps = getAnnotatedItems(timeline);
  // T189(UX-008 v1.31 (2)) — 타임라인이 말풍선 주석 밖에 그리는 "여기가 신호였어요" 카드 수.
  // 모의 화면 판정은 렌더(ReplayMockScreenItem)와 같은 함수·같은 deceivedMoments로 한다.
  // T194-b — "상대가 먼저 꺼낸 내 정보" 주석도 같은 소제목 카드라 함께 센다(렌더하는 카드 = 세는 카드 · TB 용어 정의 (2)).
  // 그 앵커 줄이 타임라인의 사기범 메시지일 때만 그려지므로 같은 조건으로 센다.
  const personaNoteRendered =
    personaAnchor !== null &&
    timeline.some((t) => t.kind === "message" && t.role === "scammer" && t.turnIndex === personaAnchor);
  const signalCardCount =
    countReplaySignalCards(timeline, (mockScreen) => resolveMockScreenCopy(mockScreen, deceivedMoments, "replay")) +
    (personaNoteRendered ? 1 : 0);

  // T70(UX-028 진입점, AC-062/AC-042) — 이 화면은 2인 사용자2의 **강제 해설 단계 그 자체**이므로
  // 여기서부터는 되감기를 선택 단계로 노출해도 강제 순서를 앞지르지 않는다(afterForcedReplay).
  // reportId는 기존 관례대로 sessionId와 같다(이 화면이 이미 reports/{sessionId}를 읽고 있다).
  const rewindEntry = resolveRewindEntry({
    reportStatus: state === "loaded" ? "ready" : "pending",
    deceivedMomentCount: steps.length,
    isChallengeSession: challenge !== null,
    afterForcedReplay: true,
  });
  const goToRewind = (momentIndex: number) => {
    if (!sessionId) return;
    router.push(`/report/rewind?reportId=${encodeURIComponent(sessionId)}&moment=${momentIndex}`);
  };
  const goToStep = (nextPos: number) => {
    if (nextPos < 0 || nextPos >= steps.length) return;
    setStepPos(nextPos);
    roadRef.current?.hold(nextPos);
    const el = itemRefs.current.get(nextPos);
    if (el) {
      // 신호가 시작되는 줄(상대의 그 말)이 따라오는 줄 바로 아래에 오게 한다.
      const strip = el.closest(".drill")?.querySelector<HTMLElement>(".strip")?.offsetHeight ?? 0;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - strip + 6, behavior: reduced ? "auto" : "smooth" });
      el.focus({ preventScroll: true });
    }
    const { annotation } = steps[nextPos];
    setStepAnnounce(
      `${nextPos + 1}번째 신호 / 총 ${steps.length}개. ${formatMomentLabel(annotation.timeLabel)}: ${displayTactic(annotation.tactic) ?? "상대의 요구"}에 응함.`,
    );
  };
  // T74 — 아카이브에서 지목해 들어온 순간으로 한 번만 이동한다(사용자가 이후 직접 스텝을 옮기면
  // 다시 끌어당기지 않도록 ref로 1회 실행을 고정한다). 목록이 렌더된 뒤여야 itemRefs가 채워져
  // 있으므로 로드 effect가 아니라 별도 effect이고, 의존성 배열 없이 매 렌더 후 실행하되 래치가
  // 실제 동작을 1회로 막는다(goToStep이 항상 최신 클로저라 stale 참조가 생기지 않는다).
  useEffect(() => {
    if (state !== "loaded" || deepLinkAppliedRef.current) return;
    if (momentParam === null) return;
    const index = steps.findIndex((step) => step.annotation === deceivedMoments[Number(momentParam)]);
    if (index < 0) return;
    deepLinkAppliedRef.current = true;
    // 스크롤·포커스는 목록 노드가 실제로 배치된 다음 프레임에 해야 정확하다. 같은 콜백에서
    // 스텝 위치도 함께 옮겨 "신호 N / M" 표시와 어긋나지 않게 한다(effect 본문에서 동기 setState를
    // 하지 않는 관례도 함께 지킨다 — react-hooks/set-state-in-effect).
    const frame = requestAnimationFrame(() => goToStep(index));
    return () => cancelAnimationFrame(frame);
    // goToStep은 매 렌더 재생성되지만 위 래치(deepLinkAppliedRef)가 실제 이동을 1회로 고정한다.
    // 의존성에 넣으면 매 렌더마다 effect가 재실행되며 cleanup이 예약된 프레임을 취소해 이동 자체가
    // 일어나지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, momentParam, steps.length]);

  // 읽는 자리를 따라 시간 줄 · 왼쪽 길이 나아가고, 지금 신호가 바뀐다.
  useEffect(() => {
    const root = listRef.current?.closest<HTMLElement>(".drill");
    if (state !== "loaded" || !root) return;
    const road = followRoad(root, clock.end, setStepPos);
    roadRef.current = road;
    return road.stop;
  }, [state, timeline, clock]);

  const handleRetry = () => {
    if (!sessionId) return;
    setState("loading");
    fetchReplay(sessionId)
      .then((result) => {
        setReport(result.summary);
        setTimeline(result.timeline);
        setDeceivedMoments(result.deceivedMoments);
        setScenarioTitle(result.scenarioTitle);
        setCallerLabel(result.callerLabel);
        setCallLegs(result.callLegs);
        setChallenge(result.challenge);
        setPersonaAnchor(result.personaAnchor);
        setRiskSignals(result.riskSignals);
        setSenderPersona(result.senderPersona);
        setClock(result.clock);
        setStepPos(-1);
        setState("loaded");
      })
      .catch((error: unknown) => {
        setErrorKind(classifyLoadError(error));
        setState("error");
      });
  };

  const handleGoToReport = () => {
    if (!sessionId) return;
    router.push(`/report?sessionId=${encodeURIComponent(sessionId)}`);
  };

  const handleGoHome = () => router.push("/");

  const title = <h1>대화 되짚어보기</h1>;
  if (state === "no-session") {
    return (
      <Drill className="s-replay" themeColor="#FFFFFF">
        <main>
          <DrillBar>{title}</DrillBar>
          <DrillState kind="error" title="되짚어볼 대화를 찾을 세션 정보가 없습니다." body="처음 화면으로 돌아가 다시 시작해 주세요.">
            <button type="button" className="txt" onClick={handleGoHome}>
              처음으로
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  if (state === "loading") {
    // 지인에게 받은 판인지 아직 모른다 — 리포트로 가는 뒤로를 두지 않는다(AC-042).
    return (
      <Drill className="s-replay" themeColor="#FFFFFF">
        <main>
          <DrillBar>{title}</DrillBar>
          <DrillState kind="loading" title="대화 되짚어보기를 준비하는 중입니다" />
        </main>
      </Drill>
    );
  }

  if (state === "error" || !report) {
    // UX-01(외부 보안 점검 2026-11-01) — 권한 없음 · 잘못된 링크는 다시 시도해도 같다. 다시 시도는 일시 오류만.
    if (errorKind === "forbidden" || errorKind === "invalid-link") {
      return (
        <Drill className="s-replay" themeColor="#FFFFFF">
          <main>
            <DrillBar>{title}</DrillBar>
            <DrillState kind="error" title={errorKind === "forbidden" ? REPORT_FORBIDDEN_MESSAGE : REPORT_INVALID_LINK_MESSAGE}>
              {errorKind === "forbidden" ? (
                <button type="button" className="txt" onClick={() => router.push(REPORT_FORBIDDEN_ACTION_HREF)}>
                  {REPORT_FORBIDDEN_ACTION_LABEL}
                </button>
              ) : (
                <button type="button" className="txt" onClick={handleGoHome}>
                  처음으로
                </button>
              )}
            </DrillState>
          </main>
        </Drill>
      );
    }
    return (
      <Drill className="s-replay" themeColor="#FFFFFF">
        <main>
          <DrillBar>{title}</DrillBar>
          <DrillState kind="error" title="대화 되짚어보기를 불러오지 못했습니다." body="다시 시도해 주세요.">
            <button type="button" className="txt" onClick={handleRetry}>
              다시 시도
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  const dateLabel = report.createdAt
    ? new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(
        report.createdAt.toDate(),
      )
    : null;

  // 통화(대화방) 구간 — 말의 채널이나 통화 번호가 바뀌는 자리마다 표지를 세운다. 문자 · 확인 · 모의 화면 항목은 구간을 바꾸지 않는다.
  const caps = new Map<string, { messenger: boolean; legIndex: number | undefined; call: number }>();
  const voiceStarts: string[] = [];
  let segment = "";
  for (const item of timeline) {
    if (item.kind !== "message") continue;
    const messenger = item.channel === "messenger";
    const key = messenger ? "messenger" : `call-${item.legIndex ?? 0}`;
    if (key === segment) continue;
    segment = key;
    if (!messenger) voiceStarts.push(item.id);
    caps.set(item.id, { messenger, legIndex: item.legIndex, call: voiceStarts.length });
  }
  const capLabel = (cap: { messenger: boolean; call: number }, first: boolean) =>
    caps.size === 1
      ? cap.messenger
        ? "대화 시작"
        : "통화 시작"
      : cap.messenger
        ? `메신저 대화${first ? " 시작" : ""}`
        : voiceStarts.length > 1
          ? `${ORDINAL[cap.call - 1] ?? `${cap.call}번째`} 통화`
          : "통화";

  // 신호 하나 = 상대의 그 말(문) + 거기에 응한 내 답. 바로 앞 말을 짚을 수 없으면(사진 · 가짜 화면 · 정당한 제3자의 통화) 문이 내 답에 선다.
  const signals: { turnIndex: number; headId: string; seconds: number | null; label: string }[] = [];
  let spokenId: string | null = null;
  for (const item of timeline) {
    if (item.kind === "moment") {
      signals.push({
        turnIndex: item.turnIndex,
        headId: item.id,
        seconds: parseMomentSeconds(item.annotation.timeLabel),
        label: formatMomentLabel(item.annotation.timeLabel),
      });
    }
    if (item.kind !== "message") continue;
    if (caps.has(item.id)) spokenId = null;
    if (item.annotation) {
      const own = item.role !== "user" || item.photo || item.annotation.landingId || callLegs?.[item.legIndex ?? 0]?.genuine;
      signals.push({
        turnIndex: item.turnIndex,
        headId: (own ? null : spokenId) ?? item.id,
        seconds: parseMomentSeconds(item.annotation.timeLabel),
        label: formatMomentLabel(item.annotation.timeLabel),
      });
    }
    if (item.role === "scammer") spokenId = item.id;
  }
  // 한 말에 두 번 응했으면 문은 하나뿐이다 — 두 번째부터는 제 답에 선다.
  signals.forEach((signal, i) => {
    if (signals.findIndex((s) => s.headId === signal.headId) === i) return;
    const own = timeline.find((t) => t.kind === "message" && t.turnIndex === signal.turnIndex);
    if (own) signal.headId = own.id;
  });
  // 신호로 가면 그 신호가 시작되는 줄(문)부터 보인다.
  const keepStep = (head: number, el: HTMLLIElement | null) => {
    if (head < 0) return;
    if (el) itemRefs.current.set(head, el);
    else itemRefs.current.delete(head);
  };
  const doorMark = (
    <>
      <i className="dr" aria-hidden="true">
        <Door color="#0B2A1C" viewBox="-9.2 -1.4 11.8 14.2" />
        <svg viewBox="-9.2 -1.4 11.8 14.2">
          <rect x="-4.7" y="-.55" width="6.6" height="11.6" rx="1.15" fill="#fff" stroke="#0B2A1C" strokeWidth="1" />
        </svg>
      </i>
      <p className="here">{HERE}</p>
    </>
  );
  const momentNotes = (annotation: ReplayDeceivedMomentSource) => (
    <>
      <p className="note" role="note">
        {replayMomentNote(annotation.timeLabel, annotation.tactic)}
      </p>
      <div className="side" role="note">
        <Tip text={annotation.correctAction} />
        {/* T70(UX-028) — "읽는 복기"에서 "다시 해보기"로 이어지는 지점(UX-018 Entry). 번호는 리포트 `deceivedMoments`의 것이다. */}
        {rewindEntry === "available" && (
          <button type="button" className="row redo" onClick={() => goToRewind(deceivedMoments.indexOf(annotation))}>
            <span>이 순간 다시 해보기</span>
          </button>
        )}
      </div>
    </>
  );
  const messengerOnly = voiceStarts.length === 0;
  /** 서버가 확인한 잘한 행동 — 시각이 같은 내 말이 하나뿐일 때만 그 말에 단다(`reportAccuracy.ts` A1). */
  const keptAt = (timeLabel: string | undefined) => {
    const seconds = parseMomentSeconds(timeLabel);
    const hits = timeline.filter((t) => t.kind === "message" && t.role === "user" && !t.photo && seconds !== null && clock.at.get(t.id) === seconds);
    return hits.length === 1 ? hits[0].id : null;
  };
  // 누구의 말인지는 처음 한 번만 글로 적고(그 뒤는 자리와 모양으로 보인다), 낭독에는 줄마다 있다.
  const firstOf = {
    user: timeline.find((t) => t.kind === "message" && t.role === "user")?.id,
    scammer: timeline.find((t) => t.kind === "message" && t.role === "scammer" && !signals.some((s) => s.headId === t.id))?.id,
  };
  const noticedId = keptAt(clock.kept.noticed);
  const laterId = keptAt(clock.kept.later);
  const strip = (
    <div className={`strip ${steps.length > 0 ? "" : "quiet"}`}>
      <div className="in">
        {steps.length > 0 && (
          <div className="nav">
            <button type="button" onClick={() => goToStep(Math.max(0, stepPos - 1))} disabled={stepPos < 0}>
              <Arrow d="M12 21V4M5 11l7-7 7 7" />
              이전 신호
            </button>
            <span className="now" aria-hidden="true">
              <strong className="clock" data-now="" />
              <span>{stepPos < 0 ? `신호 ${steps.length}곳` : `신호 ${stepPos + 1} / ${steps.length}`}</span>
            </span>
            <button type="button" onClick={() => goToStep(stepPos + 1)} disabled={stepPos >= steps.length - 1}>
              다음 신호
              <Arrow d="M12 3v17M5 13l7 7 7-7" />
            </button>
          </div>
        )}
        {clock.end !== null && (
          <div className="mini" aria-hidden="true">
            <Track signals={signals} end={clock.end} current={stepPos} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Drill className="s-replay" themeColor="#FFFFFF">
      <main>
        {/* 챌린지 세션은 UX-008(리포트)로 돌아가는 길을 두지 않는다(UX-007/UX-018 2인 변형). */}
        {challenge ? (
          <DrillBar>{title}</DrillBar>
        ) : (
          <DrillBar onBack={handleGoToReport} backLabel="요약 리포트로 돌아가기">
            {title}
          </DrillBar>
        )}
        <header className="in hd">
          <div>
            {scenarioTitle && <h2>{scenarioTitle}</h2>}
            {dateLabel && <p className="sub">{dateLabel}</p>}
            <p className="lead">대화를 처음부터 순서대로 다시 보며, 사기 신호가 있었던 지점을 확인해 보세요.</p>
          </div>
          {(clock.end !== null || signals.length > 0) && (
            <div className="time">
              {clock.end !== null && (
                <>
                  <p aria-hidden="true">
                    <span>{messengerOnly ? "대화 시작" : "통화 시작"}</span>
                    <span>{formatClock(clock.end)} 끝</span>
                  </p>
                  <div aria-hidden="true">
                    <Track signals={signals} end={clock.end} current={stepPos} />
                  </div>
                </>
              )}
              {signals.length > 0 && <Tabs signals={signals} end={clock.end} current={stepPos} onPick={goToStep} />}
            </div>
          )}
        </header>
        {steps.length > 0 && strip}
        {/* aria-live: 스텝 이동 시 스크린리더에 현재 신호를 알린다(P-13). */}
        <p aria-live="polite" className="sr-only">
          {stepAnnounce}
        </p>

        {/* UX D-133 (5) — 받는 사람에게 발신자가 넣은 카드 블록(챌린지 수신 세션 · `inputBy: "sender"` 카드만). 문면은 리포트 정본 재사용
            (`readReplaySenderPersona`) · 되감기 버튼 0(속은 순간이 아니다). */}
        {senderPersona && (
          <section aria-labelledby="replay-sender-persona-title" className="pre in">
            <div className="g">
              <div>
                <h2 id="replay-sender-persona-title">{senderPersona.title}</h2>
                <p>{senderPersona.fact}</p>
              </div>
              <div>
                <dl className="facts">
                  {senderPersona.rows.map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="fine">{senderPersona.tail}</p>
              </div>
            </div>
          </section>
        )}

        {/* Empty(AC-009 정합): 한 번도 속지 않은 경우 그 사실을 명시하고 시도된 수법을 나열한다.
            "면역됨/이제 안전"류 과신 표현은 쓰지 않는다(PRD Risk, P-8 "개선 영역" 프레임). */}
        {!report.wasDeceived && (
          <section className="pre in">
            <div className="g">
              <div>
                {/* §129.8 · D-160 확장(N8) — 답 0이면 대화가 없었다는 사실을 말한다(리포트 NS-0 · NS-2와 같은 판정). */}
                {isUnansweredReport(report.wasDeceived, report.userTurnCount) ? (
                  <>
                    <p role="status" className="h2">
                      {UNANSWERED_REPLAY_STATUS}
                    </p>
                    <p className="after">{UNANSWERED_REPLAY_INTRO}</p>
                  </>
                ) : (
                  <>
                    <p role="status" className="h2">
                      이번 대화에서는 한 번도 속지 않았습니다.
                    </p>
                    <p className="after">
                      사기 수법은 계속 진화하므로, 오늘 시도된 수법을 다시 확인하고 대화 흐름 속에서 어떻게 대응했는지 아래에서 되짚어 보세요. 이건
                      한 번에 끝나는 게 아니라 계속 유지해야 할 개선 영역입니다.
                    </p>
                  </>
                )}
              </div>
              <div>
                <h3>시도된 수법</h3>
                {report.tacticsUsed.length > 0 ? (
                  <ul className="dots">
                    {report.tacticsUsed.map((tactic) => (
                      <li key={tactic}>{tactic}</li>
                    ))}
                  </ul>
                ) : (
                  // TB-7(UX-008 v1.31) — 리포트 TB-4와 같은 문장. role 없음(칸 첫 줄이 이미 status).
                  <p>{TACTICS_NOT_FOUND_TEXT}</p>
                )}
              </div>
            </div>
          </section>
        )}

        {steps.length === 0 && (
          <>
            {/* Failure(UX-018): 이동할 속은 순간이 없으면 침묵하지 않고 명시한다 — 문면은 TB-9a~d
                (UX-008 v1.31). 한 문단 두 문장, role="status" 유지. */}
            <p className="in nosig" role="status">
              {replayNavEmptyText(report.wasDeceived, signalCardCount)}
            </p>
            {strip}
          </>
        )}

        {/* 대화 — 왼쪽은 시각과 길, 오른쪽은 말. 스크린리더가 항상 대화 순서(DOM 순서)대로 읽는다. */}
        <ol ref={listRef} className="tl">
          <li className={`rail ${clock.end === null ? "open" : ""}`} aria-hidden="true">
            <i />
          </li>
          {timeline.map((item) => {
            // T89(§15.1.5 (5)) — 문자 · 확인 · 모의 화면 항목에는 되감기 버튼을 달지 않는다 — 되감기 대상은
            // deceivedMoments이고 문자 순간에는 대응하는 사기범 대사가 없다(§15.1.5 (5) 근거 4).
            if (item.kind === "sms") {
              return <ReplaySmsItem key={item.id} sms={item.sms} followUp={item.followUp} />;
            }
            if (item.kind === "verify") {
              return <ReplayVerifyItem key={item.id} verify={item.verify} />;
            }
            if (item.kind === "mockScreen") {
              return <ReplayMockScreenItem key={item.id} mockScreen={item.mockScreen} deceivedMoments={deceivedMoments} />;
            }
            const head = signals.findIndex((signal) => signal.headId === item.id);
            if (item.kind === "moment") {
              // 말이 아니라 화면에서 한 일 — 권한 말이 아니라 실제로 한 시각의 자리에 선다(`buildReplayTimeline.ts` seatOf).
              const { seconds } = signals[head];
              return (
                <li
                  key={item.id}
                  ref={(el) => keepStep(head, el)}
                  tabIndex={-1}
                  className={`li ev fell own ${head <= stepPos ? "on" : ""}`}
                  data-t={seconds ?? undefined}
                  data-head={head}
                  data-at={seconds ?? undefined}
                  data-fell={head}
                >
                  {doorMark}
                  <When seconds={seconds} />
                  <p className="w">
                    <Phone color="#0B2A1C" />
                    <span>가짜 화면에서 한 일</span>
                  </p>
                  {momentNotes(item.annotation)}
                </li>
              );
            }
            const seconds = clock.at.get(item.id) ?? null;
            const cap = caps.get(item.id);
            const isUser = item.role === "user";
            const kept =
              item.id === noticedId
                ? { title: NOTICED_SCAM_TITLE.replace("잘 대처함 · ", ""), text: noticedScamText(null, item.channel === "messenger"), praise: true }
                : item.id === laterId
                  ? { title: LATER_REFUSAL_TITLE, text: laterRefusalText(formatMomentLabel(clock.kept.later ?? "")), praise: false }
                  : null;
            const risks = isUser ? riskSignals.filter((signal) => signal.turnIndex === item.turnIndex) : [];
            const showTime = Boolean(item.annotation || kept || risks.length > 0);
            const text = isUser ? readableMask(item.textMasked) : item.textMasked;
            return (
              <Fragment key={item.id}>
                {cap && (
                  <li className={`li cap ${item === timeline.find((t) => t.kind === "message") ? "" : "next"}`} data-t={seconds ?? undefined}>
                    <When seconds={seconds} />
                    <div>
                      <p className="n">
                        {(() => {
                          // Edge 재시험 19 ② — 통화별 번호 · 정당한 제3자 통화(대출 실행 확인 상담원)는 '(사칭)' 없이(`replayCaller.ts` 판정표 R).
                          const caller = replayCallerFor(item.legIndex, callLegs, callerLabel);
                          return (
                            <>
                              {caller.label}{" "}
                              {caller.impersonation && <span className="fake">(사칭)</span>}
                            </>
                          );
                        })()}
                      </p>
                      <p className="l">{capLabel(cap, cap === caps.values().next().value)}</p>
                    </div>
                  </li>
                )}
                <li
                  ref={(el) => keepStep(head, el)}
                  tabIndex={-1}
                  className={[
                    "li",
                    head >= 0 && !isUser && "sig",
                    item.annotation && isUser && "fell",
                    head >= 0 && isUser && "own",
                    kept?.praise && "keep",
                    head >= 0 && head <= stepPos && "on",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-t={seconds ?? undefined}
                  data-head={head >= 0 ? head : undefined}
                  data-at={head >= 0 ? (signals[head].seconds ?? undefined) : undefined}
                  data-fell={item.annotation ? signals.findIndex((signal) => signal.turnIndex === item.turnIndex) : undefined}
                >
                  {head >= 0 && doorMark}
                  {showTime && <When seconds={seconds} />}
                  {isUser ? (
                    <div className="mine">
                      <span className={item.id === firstOf.user ? "w1" : "sr-only"}>나</span>
                      {item.photo ? (
                        // §130(UX D-161 (10)) — 사진 턴은 서술 문장("(사진 1장을 보냈다)") 대신 대화방과 같은 사진 칸으로 보인다.
                        // 이미지는 기기 메모리에만 있었고 저장되지 않아(§113) 빈 사진 칸이다.
                        <span
                          role="img"
                          aria-label="보낸 사진"
                          className="photo"
                        >
                          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                            <path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9v.2" />
                          </svg>
                          사진
                        </span>
                      ) : (
                        // §130(UX D-161 (10)) — 참가자가 넣은 줄바꿈을 그대로 보인다(사기범 말과 같은 규칙 · replay.css `white-space: pre-line`).
                        <p className={item.annotation || kept?.praise ? "say me" : undefined}>
                          <Lines text={text} />
                        </p>
                      )}
                    </div>
                  ) : head >= 0 ? (
                    <>
                      <span className="sr-only">상대: </span>
                      <Say text={text} />
                    </>
                  ) : (
                    <div>
                      <span className={item.id === firstOf.scammer ? "w1" : "sr-only"}>상대</span>
                      <p className="they">
                        <Lines text={text} />
                      </p>
                    </div>
                  )}

                  {/* 신호 주석 — 리포트 검수(2026-10-22): 내 말을 수법으로 부르지 않고 응한 순간으로 부른다(색이 아니라 글로, P-13). */}
                  {item.annotation && momentNotes(item.annotation)}
                  {kept && (
                    <p className={`note kept ${kept.praise ? "" : "none"}`} role="note">
                      <b>{kept.title}</b>
                      {kept.text}
                    </p>
                  )}
                  {/* T194-b(UX-018 v1.38 ①) — R-1(기록 있음) 세션에서만 사기범이 카드 값을 처음 말한 줄에 단다.
                      기록이 없으면(R-2) 주석 0(근거 없는 지목 금지). 속은 순간이 아니므로 되감기 버튼 0(D-51). */}
                  {item.role === "scammer" && item.turnIndex === personaAnchor && (
                    <div role="note" className="mark">
                      {head < 0 && <p className="here">{HERE}</p>}
                      <p className="note">{PERSONA_REPLAY_NOTE}.</p>
                    </div>
                  )}
                  {/* 사용자 결정 2026-10-21 ② — 속음은 아니지만 위험했던 참가자 줄. 소제목이 속은 순간 카드와 달라 카드 수(`countSignalCards`)에
                      들지 않고, 속은 순간이 아니므로 되감기 버튼 0(D-51). */}
                  {risks.map((signal) => {
                    const copy = riskSignalCopy(signal.kind);
                    return (
                      <p key={signal.kind} role="note" className="note kept none">
                        <b>{RISK_SIGNAL_HEADING}</b>
                        {formatMomentLabel(signal.timeLabel)}: {copy.title}. {copy.explanation}
                      </p>
                    );
                  })}
                </li>
              </Fragment>
            );
          })}
          {clock.end !== null && (
            <li className="li fin-cap" data-t={clock.end}>
              <When seconds={clock.end} />
              <Sign color="#0B2A1C" />
              <p className="n">{messengerOnly ? "대화 끝" : "통화 끝"}</p>
            </li>
          )}
        </ol>

        <footer className="fin in">
          <div className="g">
            {/* 하단 안내 — "면역됐다" 류 과신 표현 대신 "이번에 놓쳤을 수 있는 부분"으로 프레이밍한다. */}
            <p className="m">
              {isUnansweredReport(report.wasDeceived, report.userTurnCount)
                ? UNANSWERED_REPLAY_FOOTER
                : "한 번의 훈련으로 끝이 아니에요. 이번에 놓쳤을 수 있는 부분은 다음 훈련에서 다시 연습할 수 있어요."}
            </p>

            {/* T37(UF-005 step5, UX-018 "결과 공유 동의", AC-043) — 챌린지 체험 세션에서만 노출된다.
                challenges/{}는 클라 직접 read가 전면 거부라(firestore.rules) 사용자2는 자기 이전 선택을
                되읽을 방법이 없다 — 그래서 서버 상태와 동기화된 "토글"이 아니라 액션 버튼 쌍 + 이번
                세션 동안의 로컬 확인 표시로 구현한다(1회성 결정이라도 여러 번 바꿔 누를 수는 있다). */}
            {challenge && (
              <section className="shr">
                <h2>이 결과를 {challenge.displayName}님과 공유하시겠어요?</h2>
                <p>
                  {/* U03(2026-11-26 · 사용자 결정 "확대 (B)") — 전달 범위 = 서버 판정표 RS(userAccess.ts deriveChallengeResultSummary). */}
                  동의하면 {challenge.displayName}님에게 이것만 전달됩니다: 끝까지 속지 않았는지, 의심하고 대처한
                  시점, 놓친 신호 최대 2개(수법 이름만). 대화 내용과 내가 말한 정보는 전달되지 않습니다.
                </p>

                {!challengeToken ? (
                  <p role="status" className="done">
                    결과 공유 동의는 이 훈련을 진행한 브라우저 탭에서만 가능합니다.
                  </p>
                ) : shareState === "shared" ? (
                  <p role="status" className="done">
                    공유하기로 했습니다.
                  </p>
                ) : shareState === "declined" ? (
                  <p role="status" className="done">
                    공유하지 않기로 했습니다.
                  </p>
                ) : (
                  <div className="two">
                    <button type="button" onClick={() => void handleShareResult(true)} disabled={shareState === "saving"}>
                      공유합니다
                    </button>
                    <button type="button" onClick={() => void handleShareResult(false)} disabled={shareState === "saving"}>
                      공유하지 않습니다
                    </button>
                  </div>
                )}
                {shareState === "error" && (
                  <p role="alert" className="done bang">
                    저장에 실패했습니다. 다시 시도해 주세요.
                  </p>
                )}
              </section>
            )}

            <div className="act">
              {/* UX-028(즉시 되감기) 진입점 — 속은 순간이 1건 이상일 때만(D-40). 2인 사용자2도 이
                  화면(강제 해설)을 지난 뒤이므로 여기서는 노출한다(AC-042 순서 유지). */}
              {rewindEntry === "available" && (
                <button type="button" className="go" onClick={() => goToRewind(0)}>
                  그 순간 다시 해보기
                </button>
              )}
              {/* UX-007/UX-018 Exit(2인 변형) — 챌린지 세션은 UX-008(리포트, UF-002 전용)로 돌아가는
                  경로를 제공하지 않는다. "(선택)결과 공유 동의 → 종료"만 남긴다. */}
              {!challenge && (
                <button type="button" className="row" onClick={handleGoToReport}>
                  <span>요약 리포트로 돌아가기</span>
                </button>
              )}
              <button type="button" className="txt" onClick={handleGoHome}>
                처음으로
              </button>
            </div>
          </div>
        </footer>
      </main>
    </Drill>
  );
}

function Arrow({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** 왼쪽 시각 — 눈에는 "1:52", 낭독은 "1분 52초 시점". 모르면 아무것도 없다. */
function When({ seconds }: { seconds: number | null }) {
  if (seconds === null) return null;
  return (
    <time className={`clock ${seconds >= 600 ? "x" : ""}`} dateTime={`PT${seconds}S`}>
      <span aria-hidden="true">{formatClock(seconds)}</span>
      <span className="sr-only">{formatMomentLabel(`${seconds}초 시점`)}</span>
    </time>
  );
}

/** 전화번호 · 계좌번호는 줄 사이에서 끊지 않는다. */
function Lines({ text }: { text: string }) {
  return text.split(/(\d[\d-]{7,}\d|\(가린 [^)]+\))/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="nb">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function Tip({ text, title = NEXT_TIME }: { text: string; title?: string }) {
  return (
    <div className="tip">
      <h3>{title}</h3>
      <p>{text.replace(/ (?=[①②③④])/g, "\n")}</p>
    </div>
  );
}

type Signal = { seconds: number | null; label: string };

/** 시간 줄 — 신호의 자리와 지금 읽는 자리(`road.ts`가 옮긴다). */
function Track({ signals, end, current }: { signals: readonly Signal[]; end: number; current: number }) {
  return (
    <div className="trk">
      <u />
      {signals.map(
        ({ seconds }, i) => seconds !== null && seconds <= end && <i key={i} className={i === current ? "on" : ""} style={{ left: `${(seconds / end) * 100}%` }} />,
      )}
      <b />
    </div>
  );
}

/** 시각 표지판 — 자리는 리포트와 같은 규칙(`momentTrack.ts`), 칸 폭만 화면에서 잰다. */
function Tabs({
  signals,
  end,
  current,
  onPick,
}: {
  signals: readonly Signal[];
  end: number | null;
  current: number;
  onPick: (index: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const inOrder = signals.every((s, i) => i === 0 || (s.seconds ?? 0) >= (signals[i - 1].seconds ?? 0));
  const track = width && inOrder ? momentTrack(signals.map((s) => s.seconds), end, (64 / width) * 100) : null;
  return (
    <div ref={ref}>
      {track?.tabs && (
        <svg className="lead-l" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
          {track.tabs.map((left, i) => (
            <path key={i} d={`M${track.marks[i]} 0L${left} 10`} />
          ))}
        </svg>
      )}
      <div className={`tabs ${track?.tabs ? "" : "flow"}`} role="group" aria-label="속은 순간으로 가기">
        {signals.map((signal, i) => (
          <button
            key={i}
            type="button"
            aria-current={i === current}
            onClick={() => onPick(i)}
            style={track?.tabs ? { left: `${track.tabs[i]}%` } : undefined}
          >
            <span className="plate day clock" aria-hidden="true">
              {signal.seconds === null ? i + 1 : formatClock(signal.seconds)}
            </span>
            <span className="sr-only">{signal.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 대화 도중에 있었던 일 한 줄(확인 시도 · 모의 화면 · 나중에 연 문자). */
function EventRow({ seconds, icon, children, note }: { seconds: number | null; icon: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <li className="li ev" data-t={seconds ?? undefined}>
      <When seconds={seconds} />
      <div>
        <p className="w">
          {icon}
          <span>{children}</span>
        </p>
        {note}
      </div>
    </li>
  );
}

/**
 * T89(§15.1.5 (5)) — 통화 중 도착한 문자 1건 + 그 문자에서 일어난 일들. `correctAction`이 없는 이벤트는 대처 칸만 생략한다.
 *
 * ⚠️ 여기서 하지 않는 것: 링크를 **컨트롤로 렌더하지 않는다**(`linkDisplayText`는 표시용 텍스트일
 * 뿐이고 스냅샷에 `fakeLandingId`가 아예 없어 가짜 랜딩 재진입 자체가 불가능하다 — §15.6 G19,
 * UX-018은 Read-only 열람 화면). 되감기 버튼도 달지 않는다(§15.1.5 (5) 근거 4).
 */
function ReplaySmsItem({ sms, followUp }: { sms: ReplaySmsSource; followUp?: true }) {
  const events = sms.events.map((event) => (
    <div key={event.event} role="note" className="mark">
      <p className="here">{HERE}</p>
      <p className="note">
        {/* §129.8 — 이벤트가 실제로 일어난 시각(옛 리포트 = 항목 앵커 시각). */}
        {(event.timeLabel ?? sms.timeLabel) ? `${formatMomentLabel(event.timeLabel ?? sms.timeLabel ?? "")}: ` : ""}
        {event.what}
      </p>
      {event.correctAction && <Tip text={event.correctAction} />}
    </div>
  ));
  if (followUp) {
    // 앞에서 온 문자를 나중에 열거나 누른 일 — 어느 문자인지만 적고 본문은 되풀이하지 않는다.
    return (
      <EventRow seconds={parseMomentSeconds(sms.events[0]?.timeLabel)} icon={<Msg color="#0B2A1C" />} note={events}>
        {sms.senderLabel} 문자
      </EventRow>
    );
  }
  const seconds = sms.anchorResolved ? parseMomentSeconds(smsCardTimeLabel(sms)) : null;
  return (
    <li className="li" data-t={seconds ?? undefined}>
      <When seconds={seconds} />
      <div>
        <div className="sms">
          <p className="f">
            <Msg color="#0B2A1C" />
            <span>{sms.senderLabel}</span>
          </p>
          <p className="b">
            <Lines text={sms.body} />
            {sms.linkDisplayText && (
              <span className="lk">
                <small>문자 속 링크 표기</small>
                <b>{sms.linkDisplayText}</b>
              </span>
            )}
          </p>
          {/* AC-022/032 계승 — 사후 화면에서도 모의 문자임을 표기한다. */}
          <p className="fine">AI 훈련용 모의 문자</p>
        </div>
        {/* 앵커 미해결 고지(§15.1.5 (4) 규칙 3) — 조용히 버리지 않고 위치를 모른다는 사실을 알린다. */}
        {!sms.anchorResolved && (
          <p className="fine" role="status">
            이 문자가 대화 중 어느 시점에 도착했는지는 확인하지 못했습니다.
          </p>
        )}
        {events}
      </div>
    </li>
  );
}

/**
 * T83(§16.3.5, AC-071/AC-038) — 확인 시도 항목.
 *
 * ⚠️ **P-25 톤**: 결과 상황 한 줄 → **유효 대처**(서버 상수) 순서다. 가로채기의 수단·작동 원리는
 * 여기서도 설명하지 않는다(AC-005 불변). 번호는 텍스트로만 나오고 재발신·복사 컨트롤이 없다.
 */
function ReplayVerifyItem({ verify }: { verify: ReplayVerifySource }) {
  const ownLabel = hasVerifyTransfer(verify) ? (verify.reconnectTimeLabel ?? verify.timeLabel) : verify.timeLabel;
  return (
    <EventRow
      seconds={verify.anchorResolved ? parseMomentSeconds(ownLabel) : null}
      icon={<Phone color="#0B2A1C" />}
      note={
        <>
          <p className="fine">{verify.deskLabel} · 확인 시도 · AI 훈련용 모의 창구</p>
          {!verify.anchorResolved && (
            <p className="fine" role="status">
              이 안내가 대화 중 어느 시점에 있었는지는 확인하지 못했습니다.
            </p>
          )}
          {verify.events.map((event) => (
            <div key={event.event} role="note" className="mark">
              <p className="here">{HERE}</p>
              <p className="note">
                {(event.event === "verify_reconnected" ? verify.reconnectTimeLabel : verify.timeLabel)
                  ? `${formatMomentLabel((event.event === "verify_reconnected" ? verify.reconnectTimeLabel : verify.timeLabel) ?? "")}: `
                  : ""}
                {event.what}
              </p>
              {event.correctAction && <Tip text={event.correctAction} title="이렇게 하시면 됩니다" />}
            </div>
          ))}
        </>
      }
    >
      {/* ⭐ T110(§22.3) — `displayNumber`는 **과거 리포트에만** 있다(무백필). 값이 있으면 그때 실제로 본 그대로 보여준다.
          ⭐⭐ §38.6 S2 — 넘긴 적 없는 세션에서 *"통화를 넘겼습니다"* 라고 단언하지 않는다. 판정은 `hasVerifyTransfer` 하나가
          소유하고 화면은 새로 판정하지 않는다. */}
      {verify.displayNumber !== undefined ? (
        <>
          안내받은 번호: <span className="nb">{verify.displayNumber}</span>
        </>
      ) : hasVerifyTransfer(verify) ? (
        <>상대가 {verify.deskLabel}로 통화를 넘겼습니다.</>
      ) : (
        <>상대가 {verify.deskLabel}로 연결해 주겠다고 했습니다.</>
      )}
    </EventRow>
  );
}

/**
 * T84(§15.9.5 e-4, AC-072/AC-073) — 모의 화면 항목.
 *
 * ⚠️ **중복 카드 금지(§15.9.5 e-4)**: `consented === true`면 같은 순간이 `deceivedMoments`에도
 * 있어 **바로 그 말에 주석이 이미 달린다** — 여기서 교육 문구를 다시 내지 않는다.
 * ⚠️ **되감기 버튼을 달지 않는다** — 대상은 `deceivedMoments`뿐이고, 승격된 순간에는 원래대로
 * 그 말에 달린다. 목업 재진입 컨트롤도 없다(스냅샷에 `fakeLandingId`가 아예 없다).
 *
 * ⭐ **D-61 / P-29 (8)** — 문구는 `consented` 한 필드로 이분하지 않는다. 폼을 **제출한** 참가자도
 * `consented:false`라(T123/AC-080은 `submittedAt`을 별도 축으로 신설했다) 그 값만 보고
 * *"응하지 않았습니다"* 를 그리면 **속은 참가자에게 거짓을 말한다**. 판정 규칙은 리포트(UX-008)와
 * 한 벌이며 `@/lib/report/mockScreenTimelineCopy`가 소유한다.
 */
function ReplayMockScreenItem({
  mockScreen,
  deceivedMoments,
}: {
  mockScreen: ReplayMockScreenSource;
  deceivedMoments: readonly ReplayDeceivedMomentSource[];
}) {
  // 2026-11-24 페르소나 점검 browser-c N4(2/2) — 리포트(`report/page.tsx` · `reportAccuracy.ts` M1~M7)와 같은 함수로 화면 종류 · 제출 사실을 쓴다.
  // 종전에는 이체 화면도 "본인확인 입력 화면 · 이 화면을 열었습니다."였다.
  const what = mockScreenWhat(mockScreen);
  // D-51 ③의 칭찬 문구는 **분기 "다"에서만** 나온다 — 살아 있되 제출 항목으로 새지 않는다.
  const branchCopy = resolveMockScreenCopy(mockScreen, deceivedMoments, "replay");
  const submittedText = mockScreenSubmittedText(mockScreen);
  const declinedText = branchCopy.branch === "declined" ? mockScreenDeclinedText(mockScreen) : null;
  // 소제목(`heading`)도 그린다 — 제출 사실은 사실 1줄(소제목 없음) · 응하지 않음은 분기 소제목을 그대로 둔다.
  const copy: { tone: "caution" | "neutral" | "praise"; heading?: string; text: string } = submittedText
    ? { tone: "neutral", text: submittedText }
    : declinedText
      ? { tone: "praise", heading: branchCopy.heading, text: declinedText }
      : branchCopy;
  return (
    <EventRow
      seconds={mockScreen.anchorResolved ? parseMomentSeconds(mockScreen.timeLabel) : null}
      icon={<Phone color="#0B2A1C" />}
      note={
        <>
          <p className="fine">AI 훈련용 모의 화면</p>
          {!mockScreen.anchorResolved && (
            <p className="fine" role="status">
              이 화면이 대화 중 어느 시점에 표시됐는지는 확인하지 못했습니다.
            </p>
          )}
          {copy.tone === "praise" ? (
            <p role="note" className="note kept">
              {copy.heading && <b>{copy.heading}</b>}
              {copy.text}
            </p>
          ) : (
            <div role="note" className="mark">
              {copy.heading && <p className="here">{copy.heading === SIGNAL_CARD_HEADING ? HERE : copy.heading}</p>}
              <p className="note">{copy.text}</p>
            </div>
          )}
        </>
      }
    >
      {what}
    </EventRow>
  );
}
