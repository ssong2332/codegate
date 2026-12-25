"use client";

// UX-008 취약점 리포트 (Track A, T9, AC-008/AC-009/AC-026)
//
// Entry: UX-007(session/end/page.tsx)의 "리포트 보기"가 `/report?sessionId=...`로 이동시킨다.
// generateReport 콜러블(functions/src/report/index.ts)을 이 화면에서 직접 호출한다 — endSession이
// 내부적으로 부르는 triggerReportGeneration은 실패를 조용히 흡수하므로(세션 종료 응답을 막지 않기
// 위해, functions/src/report/index.ts 참고), 리포트 생성이 실패했을 가능성까지 이 화면에서 다시
// 시도할 수 있어야 UX-008의 "Error: 리포트 생성 실패 → 재시도" 상태가 실제로 의미를 가진다.
// generateReportForSession은 멱등이라(reports/{sessionId} 존재 시 재계산 없이 그대로 반환) 여러 번
// 호출해도 안전하다.
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, doc, getDoc, getDocs, orderBy, query, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { generateReport } from "@/lib/api";
import {
  classifyLoadError,
  REPORT_FORBIDDEN_ACTION_HREF,
  REPORT_FORBIDDEN_ACTION_LABEL,
  REPORT_FORBIDDEN_MESSAGE,
  REPORT_INVALID_LINK_MESSAGE,
  type LoadErrorKind,
} from "@/lib/loaderror/loadErrorView";
import {
  DIFFICULTY_LABEL,
  normalizeDifficultyLevel,
  type DifficultyLevel,
} from "@/lib/difficulty";
import { scenarios } from "@/content/scenarios";
import { Badge, Button, CtaPanel, LineIcon, LoadingStatus } from "@/components/ui";
import { formatClock, parseMomentSeconds, withoutRepeat } from "@/lib/design/e2Layout";
import { momentTrack, trackEndSeconds } from "@/lib/report/momentTrack";
import { cleanStoredLine } from "@/lib/realtime/thoughtLeak";
import { compareTimelineEntries } from "@/lib/report/timelineOrder";
import PageToc, { type PageTocEntry } from "@/components/PageToc";
import { resolveRewindEntry } from "@/lib/rewind/rewindEntry";
import { readReplayCallLegs, type ReplayCallLeg } from "@/lib/replay/replayCaller";
import { RESULT_CARD_TITLE, reportPrimaryAction, resolveResultCard, type ResultCardView } from "@/lib/report/resultCard";
import { buildStageNotice, type ReportStage } from "@/lib/report/stageNotice";
import { buildRouteSummaryLine, readRouteSummary, readTitleOverride, type RouteSummaryView } from "@/lib/report/routeSummaryCopy";
import {
  mockScreenDeclinedText,
  mockScreenSubmittedText,
  momentAmountText,
  mockScreenWhat,
  OFFICIAL_CHECK_TITLE,
  officialCheckText,
  PARTICIPANT_HANGUP_TITLE,
  participantHangupText,
  readParticipantHangup,
  readNoticedScam,
  readPremiseNoticed,
  PREMISE_NOTICED_TITLE,
  premiseNoticedText,
  NOTICED_SCAM_TITLE,
  noticedScamText,
  LATER_REFUSAL_TITLE,
  laterRefusalText,
  readLaterRefusal,
  type NoticedScamView,
  readScreenHeld,
  SCREEN_HELD_TITLE,
  screenHeldText,
  type ScreenHeldView,
  type ParticipantHangupView,
  pickFirstDeceivedIndex,
  readOfficialCheck,
  splitSmsEvents,
  type OfficialCheckView,
  answerAt,
  type AnswerExchange,
  deceivedExchange,
  VOICE_QUOTE_NOTE,
  REFUSED_TITLE,
  refusedText,
  reportTimeBaseMs,
} from "@/lib/report/reportAccuracy";
import { resolveMockScreenCopy } from "@/lib/report/mockScreenTimelineCopy";
import {
  isUnansweredReport,
  notDeceivedStatusText,
  tacticsAccordionLabel,
  TACTICS_NOT_FOUND_TEXT,
  UNANSWERED_HEADLINE,
  UNANSWERED_SUMMARY_BODY,
  UNANSWERED_SUMMARY_BODY_MESSENGER,
  UNANSWERED_SUMMARY_TITLE,
} from "@/lib/report/reportTacticsCopy";
import {
  deceivedSummaryTitle,
  displayTactic,
  formatMomentLabel,
  pickNextAction,
  REAL_DAMAGE_STEPS,
  REAL_DAMAGE_TITLE,
  splitUnder14Notice,
} from "@/lib/report/reportSummaryCopy";
import {
  readRiskSignals,
  riskSignalCopy,
  RISK_SIGNAL_HEADING,
  RISK_SIGNAL_SECTION_TITLE,
  type RiskSignalView,
} from "@/lib/report/riskSignalCopy";
import {
  isReportDialogueDegraded,
  REPORT_DEGRADED_NOTICE,
  type LlmProviderName,
} from "@/lib/report/degradedDisclosure";
import {
  MASK_ACCESSIBLE_NAME,
  personaEventLogLine,
  readPersonaBlock,
  resolvePersonaBlockCopy,
  splitMaskedValue,
  type PersonaBlockView,
} from "@/lib/personacard/personaCard";

type DeceivedMoment = {
  turnIndex: number;
  timeLabel: string;
  tactic: string;
  correctAction: string;
  /** T129 (b)(§98) — 모의 화면 승격 순간에만. 화면 항목 판정 키(`resolveMockScreenCopy`)로만 쓴다. */
  landingId?: string;
  /** 2026-11-07 Edge 재시험 — 통화 중 문자 이체 화면 제출 순간의 요구액 대비 비교(서버 값 · 금액 값 0). 문장은 `momentAmountText`. */
  amountComparison?: unknown;
};

// T89(§15.1.5, AC-059) — 리포트 문서 안의 **표시 전용** 문자 이벤트 스냅샷. 서버가 이미 최종 표시
// 순서로 정렬해 내려주므로 화면은 순서를 재해석하지 않는다(§15.1.5 (6)).
type SmsTimelineEntry = {
  smsId: string;
  kind: "account" | "link" | "otp";
  senderLabel: string;
  body: string;
  linkDisplayText?: string;
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  // §129.8 — 이벤트별 실제 시각(부재 = 옛 리포트 → 항목 `timeLabel`).
  events: { event: string; what: string; correctAction?: string; timeLabel?: string }[];
};

// T83(§16.3.1, AC-071) — 확인 시도 무력화의 **표시 전용** 스냅샷. 서버가 최종 표시 순서로 정렬해
// 내려주므로 화면은 순서를 재해석하지 않는다. `displayNumber`는 **텍스트로만** 렌더한다 — 링크·
// 복사 버튼·재발신 컨트롤을 만들지 않는다(사후 화면에 신규 상호작용 표면 0건, §16.3.1/AC-019).
type VerifyTimelineEntry = {
  offerId: string;
  deskLabel: string;
  /** ⭐ T110(§22.3) — 옵셔널. **신규 리포트에는 없다**(호 전환 모델). 과거 리포트만 값을 갖는다. */
  displayNumber?: string;
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  reconnectTimeLabel?: string;
  outcome: "offered_not_placed" | "placed_not_complied" | "placed_and_complied";
  events: { event: string; what: string; correctAction?: string }[];
};

// T84(§15.9.5 e-4, AC-072/AC-073) — 모의 화면 상호작용의 **표시 전용** 스냅샷. 화면 콘텐츠 원문
// (headline/bodyLines/consentLabel)이 이 타입에 **없다** — 사후 화면이 목업을 재구성·재진입할 수
// 있게 되면 안 되기 때문이다(§15.6 G19 동형 취지).
type MockScreenTimelineEntry = {
  landingId: string;
  kind: "credential-form" | "app-install";
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  /** true면 같은 순간이 `deceivedMoments`에도 있다 — 교육 문구는 그쪽이 전담한다(중복 카드 금지). */
  consented: boolean;
  // 2026-11-07 Edge 시험 판 19 — 이체 화면 · 제출 사실 · 금액 비교(부재 = 옛 리포트 → 종전 문구).
  bankTransfer?: boolean;
  submitted?: boolean;
  amountComparison?: "less" | "equal" | "more";
};

type ReportData = {
  reportId: string;
  wasDeceived: boolean;
  deceivedMoments: DeceivedMoment[];
  tacticsUsed: string[];
  preventionAdvice: string[];
  // 부재→빈 배열(무백필). 문자가 없던 세션·T89 이전 리포트는 기존과 완전히 동일하게 그려진다.
  smsTimeline: SmsTimelineEntry[];
  // 부재→빈 배열(무백필). D-51 ①/⑤(속은 순간 0건 + 확인 시도 있음)에서도 이 배열은 존재한다.
  verifyTimeline: VerifyTimelineEntry[];
  // T84 — 부재→빈 배열(무백필). `stages`는 **의도된 단계가 2개 이상일 때만** 서버가 만든다.
  mockScreenTimeline: MockScreenTimelineEntry[];
  stages: ReportStage[];
  // T72(P-22 / AC-064) — 리포트에 역정규화된 표기 전용 값. 난이도는 판정에 영향을 주지 않으며
  // (§15.3.5) 여기서도 "어떤 강도로 훈련했는가"를 알려주는 라벨로만 쓴다.
  difficultyLevel: DifficultyLevel;
  createdAt: Timestamp | null;
  // T158(§48.2.1, AC-084) — 리포트 생성 시점에 세션에서 복사된 대사 축 강등 태그. "mock"이면
  // 대화 일부가 미리 준비된 대사로 진행됐음을 P-31 ⓖ 고지의 근거로 쓴다. 부재는 "강등 관측 없음"
  // 이며(무백필) 긍정 표기("실제 AI로 진행됐습니다")로 렌더하지 않는다(G274).
  llmProvider?: LlmProviderName;
  // T194-b(§84.3.6 · UX-008 v1.38 (1) · D-120) — "상대가 먼저 꺼낸 '내 정보'" 블록. 부재 = R-4(블록 0 · 무백필).
  personaBlock: PersonaBlockView | null;
  // 사용자 결정 2026-10-21 ② — 속음은 아니지만 위험했던 행동. 부재 = 빈 배열(무백필 · 블록 0).
  riskSignals: RiskSignalView[];
  // §104(UX D-145) — 참가자 발화 수(표시 전용 · 부재 = 필드 이전 리포트 → NS-3).
  userTurnCount: number | undefined;
  // §119(D-3 b) — 이번 결말 이름 · 그 칸의 결말 수(결말 2가지 이상인 칸만 · 부재 = 줄 0).
  routeSummary: RouteSummaryView | null;
  // 2026-12-17 — 소재가 다른 변형의 머리 제목(부재 = 시나리오 메타 제목).
  titleOverride: string | null;
  // 2026-11-07 Edge 시험 판 27 — 진짜 기관 번호로 직접 걸어 확인함(부재 = 블록 0).
  officialCheck: OfficialCheckView | null;
  // 사용자 결정 2026-11-07 "방어로 집계" — 먼저 끊었고 그 전에 속은 순간 없음(부재 = 블록 0).
  participantHangup: ParticipantHangupView | null;
  // 사용자 결정 2026-11-07 "잘 대처함 칸 추가" — 거래 화면 확인 질문에 사실대로 답해 보류됨(부재 = 칸 0).
  screenHeld: ScreenHeldView | null;
  // 2026-12-02 장난 참가자 결정 D1 — 속은 순간 없이 사기임을 알아챈 말(부재 = 칸 0).
  noticedScam: NoticedScamView | null;
  // 2026-12-25 — 응한 뒤 끝까지 따르지 않음(부재 = 줄 0 · 옛 리포트).
  laterRefusal: NoticedScamView | null;
  // 2026-12-06 P5 판정표 PR3 — 속은 순간 없이 이야기의 전제를 짚음(부재 = 칸 0).
  premiseNoticed: NoticedScamView | null;
  /** 메신저에만 머문 판(리포트 `channel`). 통화 · 메신저에서 통화로 넘어간 판 · 필드 없는 옛 리포트 = false = 종전 문장. */
  messenger: boolean;
  /** 통화별 발신 표시(부재 = null) — 진짜 금융회사 통화의 말은 속은 답으로 인용하지 않는다. */
  callLegs: ReplayCallLeg[] | null;
};

/** 서버가 확인한 "잘 대처함" 한 건 — 제목 · 이유 문장은 `reportAccuracy.ts`, 답 인용은 시각이 맞을 때만(판정표 A1 · A2). */
type GoodMoment = { title: string; text: string; timeLabel?: string; exchange?: AnswerExchange | null; neutral?: boolean };

type PageState = "no-session" | "loading" | "error" | "loaded";

/** 평평한 한 줄 버튼(아코디언 · 다음 순간 보기) — 카드 대신 위 선으로 나눈다(D-177). */
const ROW =
  "flex min-h-[58px] w-full items-center justify-between gap-3 border-t-[1.5px] border-panel-line px-[22px] text-left text-lg font-semibold text-ink hover:bg-neutral-tint";

export default function ReportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");
  const [state, setState] = useState<PageState>(sessionId ? "loading" : "no-session");
  const [report, setReport] = useState<ReportData | null>(null);
  const [errorKind, setErrorKind] = useState<LoadErrorKind>("retryable");
  const [scenarioTitle, setScenarioTitle] = useState<string | null>(null);
  // T70(UX-028 진입점 조건) — 2인 챌린지 체험 세션이면 되감기는 강제 해설(UX-018) 이후 단계로만
  // 노출된다(AC-042). 아래 세션 조회 effect가 함께 채운다.
  const [isChallengeSession, setIsChallengeSession] = useState(false);
  // 리포트 검수(2026-10-22) — 구조 고지 1줄의 메신저 이름("메신저"/"문자"). 조회 실패 = undefined = 종전 표기.
  const [messengerSurface, setMessengerSurface] = useState<"kakao" | "sms" | undefined>(undefined);
  // 잘 대처한 순간 · 처음 속은 순간에 참가자가 실제로 한 답(`reportAccuracy.ts` 판정표 A · D). 못 찾거나 읽기 실패 = 인용만 빠진다.
  // `deceived`는 `deceivedMoments`와 같은 순서.
  const [exchanges, setExchanges] = useState<{ noticed: AnswerExchange | null; premise: AnswerExchange | null; laterRefusal: AnswerExchange | null; deceived: (AnswerExchange | null)[] } | null>(null);
  // 대화가 끝난 시각(초 · 서버 `endedAt`). 모르면 null = 시간 막대를 그리지 않는다.
  const [endSeconds, setEndSeconds] = useState<number | null>(null);
  // 위에서 고른 순간(`deceivedMoments` 위치). 고르기 전 = 가장 이른 순간.
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [expandedSection, setExpandedSection] = useState<
    "timeline" | "tactics" | "advice" | null
  >(null);

  // 네트워크 호출 자체는 setState를 하지 않는 순수 헬퍼로 분리하고(session/end/page.tsx와 동일
  // 패턴), 마운트 시 effect 안의 인라인 IIFE와 재시도 클릭 핸들러가 각자 결과에 따라 setState한다
  // (react-hooks/set-state-in-effect 규칙 — effect 안에서 이름 있는 함수를 통해 setState를
  // 호출하면 정적 분석이 "동기 setState"로 오탐하므로, effect 쪽은 인라인 IIFE로 둔다).
  const fetchReport = useCallback(async (sid: string): Promise<ReportData | null> => {
    const { reportId } = await generateReport({ sessionId: sid });
    const snapshot = await getDoc(doc(db, "reports", reportId));
    const data = snapshot.data();
    if (!data) return null;
    return {
      reportId,
      wasDeceived: Boolean(data.wasDeceived),
      deceivedMoments: Array.isArray(data.deceivedMoments) ? (data.deceivedMoments as DeceivedMoment[]) : [],
      tacticsUsed: Array.isArray(data.tacticsUsed) ? (data.tacticsUsed as string[]) : [],
      preventionAdvice: Array.isArray(data.preventionAdvice) ? (data.preventionAdvice as string[]) : [],
      smsTimeline: Array.isArray(data.smsTimeline) ? (data.smsTimeline as SmsTimelineEntry[]) : [],
      verifyTimeline: Array.isArray(data.verifyTimeline)
        ? (data.verifyTimeline as VerifyTimelineEntry[])
        : [],
      mockScreenTimeline: Array.isArray(data.mockScreenTimeline)
        ? (data.mockScreenTimeline as MockScreenTimelineEntry[])
        : [],
      stages: Array.isArray(data.stages) ? (data.stages as ReportStage[]) : [],
      difficultyLevel: normalizeDifficultyLevel(data.difficultyLevel),
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      llmProvider:
        data.llmProvider === "mock" || data.llmProvider === "claude" || data.llmProvider === "gemini"
          ? data.llmProvider
          : undefined,
      personaBlock: readPersonaBlock(data.personaBlock),
      riskSignals: readRiskSignals(data.riskSignals),
      // §104 — 표시 전용 참가자 발화 수(부재 = 필드 이전 리포트).
      userTurnCount:
        typeof data.userTurnCount === "number" && Number.isInteger(data.userTurnCount) && data.userTurnCount >= 0
          ? data.userTurnCount
          : undefined,
      routeSummary: readRouteSummary(data.routeSummary),
      titleOverride: readTitleOverride(data.titleOverride),
      officialCheck: readOfficialCheck(data.officialCheck),
      participantHangup: readParticipantHangup(data.participantHangup),
      screenHeld: readScreenHeld(data.screenHeld),
      noticedScam: readNoticedScam(data.noticedScam),
      laterRefusal: readLaterRefusal(data.laterRefusal),
      premiseNoticed: readPremiseNoticed(data.premiseNoticed),
      messenger: data.channel === "messenger",
      callLegs: readReplayCallLegs(data.callLegs),
    };
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchReport(sessionId);
        if (cancelled) return;
        if (!data) {
          setErrorKind("retryable");
          setState("error");
          return;
        }
        setReport(data);
        setState("loaded");
        // T194-b(T194-C10) — 블록이 그려지는 리포트 1회 = `persona_report_block_shown`(상태 · 행 수만 — 카드 값 · 식별자 0).
        if (data.personaBlock) {
          console.info(
            personaEventLogLine({
              kind: "persona_report_block_shown",
              state: data.personaBlock.state,
              rows: data.personaBlock.items.length,
            }),
          );
        }
      } catch (error) {
        if (cancelled) return;
        setErrorKind(classifyLoadError(error));
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, fetchReport]);

  // 화면 상단 요약 카드에 쓸 시나리오 제목(장식용) — 조회 실패해도 리포트 본체와 무관하게
  // 조용히 생략한다(비차단, UX.md Interaction Pattern P-4와 동일 원칙).
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const snapshot = await getDoc(doc(db, "sessions", sessionId));
        const scenarioId = snapshot.data()?.scenarioId as string | undefined;
        const scenario = scenarioId ? scenarios[scenarioId] : undefined;
        const surface = scenario?.surface;
        if (cancelled) return;
        if (scenario) setScenarioTitle(withoutRepeat(scenario.title, scenario.fraudType));
        if (surface) setMessengerSurface(surface);
        if (snapshot.data()?.challengeId) setIsChallengeSession(true);
      } catch {
        // 장식용 조회 실패는 무시 — 리포트 표시를 막지 않는다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // 되짚어보기(UX-018)와 같은 읽기(소유자만 · 규칙 무변경)로 대화를 가져와 그 순간의 답을 찾는다. 리포트 표시를 막지 않는다.
  useEffect(() => {
    if (!sessionId || !report || (!report.noticedScam && !report.premiseNoticed && !report.wasDeceived)) return;
    let cancelled = false;
    (async () => {
      try {
        const [sessionSnap, messagesSnap] = await Promise.all([
          getDoc(doc(db, "sessions", sessionId)),
          getDocs(query(collection(db, "sessions", sessionId, "messages"), orderBy("turnIndex", "asc"))),
        ]);
        const lines = messagesSnap.docs.flatMap((snap) => {
          const m = snap.data();
          if (m.notSpoken === true) return [];
          return [
            {
              role: m.role,
              text: cleanStoredLine(m.role, m.textMasked),
              atMs: (m.createdAt as Timestamp).toMillis(),
              messenger: m.channel === "messenger",
              legIndex: m.legIndex ?? 0, // 부재 = 통화가 하나인 판이거나 첫 통화의 첫마디
              turnIndex: m.turnIndex,
              photo: m.photo === true,
            },
          ];
        });
        const session = sessionSnap.data();
        const baseMs = reportTimeBaseMs(session as Parameters<typeof reportTimeBaseMs>[0]);
        if (cancelled) return;
        setEndSeconds(trackEndSeconds((session?.endedAt as Timestamp | undefined)?.toMillis(), lines.at(-1)?.atMs, baseMs));
        setExchanges({
          noticed: answerAt(report.noticedScam?.timeLabel, lines, baseMs),
          premise: answerAt(report.premiseNoticed?.timeLabel, lines, baseMs),
          laterRefusal: session?.challengeId ? null : answerAt(report.laterRefusal?.timeLabel, lines, baseMs),
          // 지인에게 받은 판은 되짚어보기(강제 해설)가 이 짝을 먼저 보여 준다 — 앞지르지 않는다(AC-042 · 되감기 · 결과 카드와 같은 기준).
          deceived: session?.challengeId ? [] : report.deceivedMoments.map((moment) => deceivedExchange(moment, lines, report.callLegs)),
        });
      } catch {
        // 인용은 덤이다 — 실패해도 나머지 화면은 그대로.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, report]);

  const handleRetry = () => {
    if (!sessionId) return;
    setState("loading");
    fetchReport(sessionId)
      .then((data) => {
        if (!data) {
          setErrorKind("retryable");
          setState("error");
          return;
        }
        setReport(data);
        setState("loaded");
      })
      .catch((error: unknown) => {
        setErrorKind(classifyLoadError(error));
        setState("error");
      });
  };

  const handleGoHome = () => {
    router.push("/");
  };

  if (state === "no-session") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>리포트를 찾을 세션 정보가 없습니다. 처음 화면으로 돌아가 다시 시작해 주세요.</span>
        </p>
        <button
          type="button"
          onClick={handleGoHome}
          className="min-h-[48px] rounded-[8px] border border-line-strong px-6 py-3 text-lg font-bold text-ink hover:bg-white"
        >
          처음으로
        </button>
      </main>
    );
  }

  if (state === "loading") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <LoadingStatus label="취약점 리포트를 준비하는 중입니다" />
      </main>
    );
  }

  if (state === "error" || !report) {
    // UX-01(외부 보안 점검 2026-11-01) — 권한 없음 · 잘못된 링크는 다시 시도해도 같다. 다시 시도는 일시 오류만.
    if (errorKind === "forbidden" || errorKind === "invalid-link") {
      return (
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
          <p role="alert" className="flex items-center gap-2 text-lg text-danger">
            <span aria-hidden="true">⚠</span>
            <span>{errorKind === "forbidden" ? REPORT_FORBIDDEN_MESSAGE : REPORT_INVALID_LINK_MESSAGE}</span>
          </p>
          {errorKind === "forbidden" ? (
            <button
              type="button"
              onClick={() => router.push(REPORT_FORBIDDEN_ACTION_HREF)}
              className="min-h-[48px] rounded-[8px] border border-line-strong px-6 py-3 text-lg font-bold text-ink hover:bg-white"
            >
              {REPORT_FORBIDDEN_ACTION_LABEL}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoHome}
              className="min-h-[48px] rounded-[8px] border border-line-strong px-6 py-3 text-lg font-bold text-ink hover:bg-white"
            >
              처음으로
            </button>
          )}
        </main>
      );
    }
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>리포트 생성에 실패했습니다. 다시 시도해 주세요.</span>
        </p>
        <button
          type="button"
          onClick={handleRetry}
          className="min-h-[48px] rounded-[8px] bg-brand px-6 py-3 text-lg font-bold text-white"
        >
          다시 시도
        </button>
      </main>
    );
  }

  // 화면 10(취약점 리포트) — claude.ai/design 옵션 탐색 1g "요약 우선 접이식"으로 교체(1i에서 변경,
  // 사용자 요청). 문서 자체가 1g를 "선택하신 밀도 방향"으로 표시해 둔 안이다. 상단 요약 카드 3항목
  // (개선 영역/잘 대처함/다음에 할 것) + 하단 아코디언 3개(타임라인/시도된 수법/대처법)로 구성한다.
  //
  // 데이터 근거(지어내지 않음): "잘 대처함" 항목은 리포트 스키마에 세부 저항 행동(mockup의 "목소리가
  // 이상하다며 되물었다" 같은 문장)이 없어 그 자리에 wasDeceived===false라는 실제로 검증된 사실만
  // 쓴다. "다음에 할 것"은 preventionAdvice[0]을 그대로 쓴다(없는 조언을 창작하지 않음).
  // 2026-11-07 Edge 시험 판 9 · 26 — "처음 속은 시각" = 실제 시각이 가장 이른 순간(배열 순서는 앵커 대사 순이라 시각과 어긋날 수 있다 · `reportAccuracy.ts` F1~F3).
  const firstDeceivedIndex = pickFirstDeceivedIndex(report.deceivedMoments);
  // UX D-177 — 위에서 고른 순간 하나를 크게 보여 준다. 시각은 서버 표기 "N초 시점"을 읽은 초(다른 꼴이면 null).
  const currentIndex = pickedIndex ?? firstDeceivedIndex;
  const currentMoment = report.deceivedMoments[currentIndex] ?? null;
  const momentOrder = report.deceivedMoments
    .map((moment, index) => ({ index, seconds: parseMomentSeconds(moment.timeLabel), label: formatMomentLabel(moment.timeLabel) }))
    .sort((a, b) => (a.seconds ?? Infinity) - (b.seconds ?? Infinity) || a.index - b.index);
  const nextMoment = momentOrder[(momentOrder.findIndex((m) => m.index === currentIndex) + 1) % momentOrder.length];
  const pickMoment = (index: number) => {
    setPickedIndex(index);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };
  // §129.6 · D-160 확장 — 속지 않았고 참가자 답이 0인 리포트(`reportTacticsCopy.ts` `isUnansweredReport`).
  // 만 14세 미만 안내는 맨 위 칸으로 올리고 조언 목록에선 뺀다(2026-12-07).
  const { notice: under14Notice, rest: adviceList } = splitUnder14Notice(report.preventionAdvice);
  const unanswered = isUnansweredReport(report.wasDeceived, report.userTurnCount);
  const dateLabel = report.createdAt
    ? new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(
        report.createdAt.toDate(),
      )
    : null;

  // 확인된 잘한 행동(서버 사실만) — 요약 카드는 제목 · 시각 · 내 답, 아코디언은 그 답 바로 앞 상대의 말과 이유 문장(같은 글을 두 번 싣지 않는다). 시각이 있는 것끼리는 시간순.
  const defended = !report.wasDeceived && !unanswered;
  const goodMoments: GoodMoment[] = [
    ...(defended ? [{ title: REFUSED_TITLE, text: refusedText(report.tacticsUsed.length) }] : []),
    ...[
      report.noticedScam && {
        title: NOTICED_SCAM_TITLE,
        timeLabel: report.noticedScam.timeLabel,
        // 메신저에서 알아챈 뒤 통화로 넘어간 판(리포트 채널 = 통화)도 알아챈 곳에 맞춰 말한다.
        text: noticedScamText(formatMomentLabel(report.noticedScam.timeLabel), report.messenger || exchanges?.noticed?.messenger),
        exchange: exchanges?.noticed,
      },
      report.premiseNoticed && {
        title: PREMISE_NOTICED_TITLE,
        timeLabel: report.premiseNoticed.timeLabel,
        text: premiseNoticedText(formatMomentLabel(report.premiseNoticed.timeLabel)),
        exchange: exchanges?.premise,
      },
      report.laterRefusal && {
        title: LATER_REFUSAL_TITLE,
        timeLabel: report.laterRefusal.timeLabel,
        text: laterRefusalText(formatMomentLabel(report.laterRefusal.timeLabel)),
        exchange: exchanges?.laterRefusal,
        neutral: true, // 이미 응한 판이라 칭찬(초록)하지 않는다.
      },
      report.screenHeld && {
        title: SCREEN_HELD_TITLE,
        timeLabel: report.screenHeld.timeLabel,
        text: screenHeldText(formatMomentLabel(report.screenHeld.timeLabel)),
      },
      report.participantHangup && {
        title: PARTICIPANT_HANGUP_TITLE,
        timeLabel: report.participantHangup.timeLabel,
        text: participantHangupText(report.participantHangup.timeLabel ? formatMomentLabel(report.participantHangup.timeLabel) : null),
      },
    ]
      .flatMap((moment, i) => (moment ? [{ ...moment, sortKey: [0, 0, i] as const }] : []))
      .sort(compareTimelineEntries),
    ...(report.officialCheck ? [{ title: OFFICIAL_CHECK_TITLE, text: officialCheckText(report.officialCheck) }] : []),
  ].map((moment) => (defended ? { ...moment, title: moment.title.replace("잘 대처함 · ", "") } : moment)); // "이렇게 막아냈어요" 제목 아래라 앞말을 뗀다.
  // 안 속은 판의 이 칸은 "속은 시점"이 아니다. 답 0 판은 잘했다고도 하지 않는다(D-160).
  // 답도 없고 문자 · 확인 · 모의 화면 기록도 없으면 펼쳐도 빈 칸이라 아예 두지 않는다.
  const hasTimeline = !unanswered || report.smsTimeline.length + report.verifyTimeline.length + report.mockScreenTimeline.length > 0;
  const timelineTitle = report.wasDeceived ? "속은 시점 타임라인" : unanswered ? "훈련 중 있었던 일" : "잘 대처한 순간";

  const toggleSection = (section: "timeline" | "tactics" | "advice") => {
    setExpandedSection((current) => (current === section ? null : section));
  };

  // UX D-140 (3) — 리포트 목록. 접힌 구역(아코디언)은 고르면 펼친 뒤 그 제목으로 간다. 없는 블록은 목록에도 없다.
  const tocSections: PageTocEntry[] = [
    { id: "report-summary", label: "요약" },
    ...(hasTimeline ? [{ id: "report-timeline", label: timelineTitle, onBeforeJump: () => setExpandedSection("timeline") }] : []),
    ...(report.personaBlock ? [{ id: "persona-block-title", label: resolvePersonaBlockCopy(report.personaBlock).title }] : []),
    ...(report.riskSignals.length > 0 ? [{ id: "risk-signal-title", label: RISK_SIGNAL_SECTION_TITLE }] : []),
    { id: "report-tactics", label: "시도된 수법", onBeforeJump: () => setExpandedSection("tactics") },
    { id: "report-advice", label: "상황별 대처법", onBeforeJump: () => setExpandedSection("advice") },
    { id: "report-real-damage", label: REAL_DAMAGE_TITLE },
    { id: "report-next", label: "다음에 할 일" },
  ];

  // T70(UX-028 즉시 되감기 진입점, AC-062/D-39/D-40) — 속은 순간이 1건 이상일 때만 노출한다.
  // 이 화면은 리포트가 이미 로드된 상태에서만 여기까지 오므로 reportStatus는 "ready"다.
  const rewindEntry = resolveRewindEntry({
    reportStatus: "ready",
    deceivedMomentCount: report.deceivedMoments.length,
    isChallengeSession,
    afterForcedReplay: false,
  });
  // 반복학습 기획 9.4(PR-7) — 맨 위 "이번 훈련 결과" 카드. 값은 위 리포트 필드만(저장 0) · 판정은 `resultCard.ts` 경우표.
  const resultCard = resolveResultCard(
    {
      reportStatus: "ready",
      tacticsUsed: report.tacticsUsed,
      deceivedMoments: report.deceivedMoments,
      isChallengeSession,
      afterForcedReplay: false,
      unanswered,
    },
    resolveRewindEntry,
  );
  // 디자인 평가 Q1 — 화면의 주 버튼은 하나(경우표 P1 ~ P3).
  const primaryAction = reportPrimaryAction(resultCard, rewindEntry === "available");
  // T84 — 의도된 단계가 2개 미만이면 null이라 기존 단일 표면 리포트는 한 글자도 바뀌지 않는다.
  const stageNotice = buildStageNotice(report.stages, messengerSurface);
  const goToRewind = (momentIndex: number) => {
    router.push(
      `/report/rewind?reportId=${encodeURIComponent(report.reportId)}&moment=${momentIndex}`,
    );
  };

  // 리포트 검수(2026-10-22) A4 · A5 — 위에서 이미 말한 문장 · 마무리 회고 문장은 건너뛴다.
  const nextAction = (
    <div className="flex items-start gap-2.5 border-t-[1.5px] border-panel-line px-[22px] py-5">
      <LineIcon name="shield" size={24} className="mt-0.5 shrink-0 text-brand" />
      <div>
        <p className="text-lg font-bold text-ink">다음에 해볼 것</p>
        <p className="mt-0.5 text-lg leading-relaxed text-ink">{pickNextAction(adviceList, currentMoment?.correctAction)}</p>
      </div>
    </div>
  );
  const next = resultCard.kind === "result" ? resultCard.next : null;
  const nextButton = next && (
    <CtaPanel variant="light" onClick={() => (next.kind === "rewind" ? goToRewind(currentIndex) : router.push("/scenarios"))}>
      {next.label}
    </CtaPanel>
  );

  // T89(§15.1.5 (5), AC-059) — 속은 순간(키 `turnIndex`)과 문자 이벤트(키 `anchorTurnIndex`)를
  // **같은 키로 정렬해 한 목록**으로 낸다. 값이 같으면 문자를 뒤에 둔다(리플레이 병합 규칙과 동일).
  //
  // ⚠️ `momentIndex`는 **원본 `deceivedMoments` 배열의 인덱스**를 그대로 들고 다닌다 — 병합 목록의
  // 위치가 아니다. 되감기 딥링크(`/report/rewind?moment=`)가 그 인덱스로 순간을 찾으므로, 문자가
  // 섞인 순서를 넘기면 엉뚱한 순간이 열린다(리플레이 쪽 §15.6 G16과 같은 함정).
  const timelineEntries = [
    ...report.deceivedMoments.map((moment, momentIndex) => ({
      sortKey: [moment.turnIndex, 0, momentIndex] as const,
      timeLabel: moment.timeLabel,
      kind: "moment" as const,
      moment,
      momentIndex,
    })),
    // 2026-11-07 Edge 시험 판 1 · 5 — 문자 이벤트(도착 · 열람 · 링크)를 한 줄로 묶으면 뒤 이벤트(12분 39초 링크)가 앞 시각 자리에 끼어
    // 시간순이 깨졌다. 이벤트마다 따로 자기 시각으로 정렬한다(`reportAccuracy.ts` S1).
    ...report.smsTimeline.flatMap((sms, seq) =>
      splitSmsEvents(sms).map((row, eventSeq) => ({
        sortKey: [sms.anchorTurnIndex, 1, seq * 10 + eventSeq] as const,
        timeLabel: row.timeLabel,
        kind: "sms" as const,
        sms: { ...sms, events: [row.event] },
      })),
    ),
    // T83(§16.3.5) — 확인 항목은 같은 축에 kindRank 2로 얹는다(메시지 0 < 문자 1 < 확인 2).
    // ⚠️ 되감기 버튼을 달지 않는다 — 되감기 대상은 여전히 `deceivedMoments`뿐이다. 다만 **주석된
    // 순간**에는 원래대로 달리고(그 순간은 진짜 deceivedMoment다) 덮어쓴 correctAction을 쓴다.
    ...report.verifyTimeline.map((verify, seq) => ({
      sortKey: [verify.anchorTurnIndex, 2, seq] as const,
      timeLabel: verify.timeLabel,
      kind: "verify" as const,
      verify,
    })),
    // T84 — 모의 화면 항목은 같은 축에 **kindRank 3**으로 얹는다(순간 0 < 문자 1 < 확인 2 < 모의
    // 화면 3). ⚠️ §15.9.5 e-2 (5)는 "kindRank 2"라고 적었지만 그 절은 T79(확인 항목)와 **병렬
    // 작성**돼 rank 2가 이미 쓰이는 것을 몰랐다 — 의도(메시지·문자 **뒤**에 온다)는 그대로 지키고
    // 번호만 3으로 내린다. 두 종류는 시나리오가 겹치지 않아 같은 앵커에서 만나지 않는다.
    // ⚠️ 되감기 버튼을 달지 않는다 — **응낙 순간에는 승격된 `deceivedMoments` 카드**에 원래대로
    // 달리고(그 순간이 진짜 속은 순간이다), 이 항목은 사실 1줄만 낸다(중복 카드 금지, e-4).
    ...report.mockScreenTimeline.map((mockScreen, seq) => ({
      sortKey: [mockScreen.anchorTurnIndex, 3, seq] as const,
      timeLabel: mockScreen.timeLabel,
      kind: "mockScreen" as const,
      mockScreen,
    })),
  ].sort(compareTimelineEntries); // §129.10 — 실제 시각 순(같은 초 · 시각 없음 = 종전 키 · `timelineOrder.ts` O1 · O2).

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col break-words bg-surface pb-8 [word-break:keep-all] lg:max-w-3xl">
      <PageToc sections={tocSections} className="px-5" />
      {/* UX D-177(확정 시안) — 밝은 머리: 몇 곳을 다시 살펴볼지 + 시간 막대 위 붉은 표시. 속지 않았으면 "끝까지 지켰어요". */}
      <header className="bg-neutral-tint px-[22px] pt-4 pb-5">
        {/* T72(P-22) — 선택(UX-029)·세션 셸과 **같은 3단계 어휘**로 표기한다. 표기 전용이며
            아래 판정(속은 시점·수법·조언)은 난이도와 무관하게 같은 잣대로 산출됐다(§15.3.5). */}
        <p className="text-[16px] leading-[1.5] text-ink-sub">
          {[report.titleOverride ?? scenarioTitle, `난이도 ${DIFFICULTY_LABEL[report.difficultyLevel]}`, dateLabel].filter(Boolean).join(" · ")}
        </p>
        {/* §119(D-3 b) — 같은 시나리오 · 난이도라도 결말이 여러 갈래일 때만 1줄. 세션이 끝난 뒤 리포트에서만 알린다. */}
        {report.routeSummary && <p className="text-[16px] leading-[1.5] text-ink-sub">{buildRouteSummaryLine(report.routeSummary)}</p>}
        <h1 className="mt-0.5 font-body text-[31px] leading-[1.28] font-bold tracking-[-0.04em] text-ink">
          {report.wasDeceived ? (
            <>
              다시 살펴볼 순간이 <br />
              {report.deceivedMoments.length}곳 있어요
            </>
          ) : (
            // §129.6 · D-160 확장 — 참가자 답 0(통화 벨 전 · 메신저 첫 메시지만)이면 "지켰다"고 하지 않는다.
            <>{unanswered ? UNANSWERED_HEADLINE : "끝까지 지켰어요"}</>
          )}
        </h1>
        {/* T84(§15.9.5 e-3, OQ-U24 판정) — 여러 표면으로 이어지는 세션의 **구조 고지 1줄**.
            ⚠️ 세션 중에는 단계 카운터를 두지 않는다(D-50) — 단계 구분은 **종료 후 리포트에서만**
            드러나며, 이 줄이 그 예외 안이다. 미도달 단계는 아래 타임라인에 **빈 항목으로 그리지
            않고**, 데이터(`stages`)에만 `reached:false`로 남는다. */}
        {stageNotice && <p className="mt-2 text-[17px] leading-relaxed text-ink-sub">{stageNotice}</p>}
        {momentOrder.length > 0 && (
          <MomentPicker moments={momentOrder} endSeconds={endSeconds} messenger={report.messenger} current={currentIndex} onPick={pickMoment} />
        )}
      </header>

      {under14Notice && (
        <section aria-labelledby="under14-notice-title" className="border-b-[1.5px] border-panel-line px-[22px] py-5">
          <h2 id="under14-notice-title" className="text-lg font-bold text-ink">이용 연령 안내</h2>
          <p className="mt-1 text-lg leading-relaxed text-ink-sub">{under14Notice}</p>
        </section>
      )}

      {/* 속은 순간이 있는 판은 머리가 몇 곳인지 이미 말한다 — 같은 숫자를 두 번 세지 않는다. */}
      {resultCard.kind !== "hidden" && !report.wasDeceived && <ReportResultCard view={resultCard} />}

      {/* AC-009: 한 번도 속지 않은 경우 이를 명시(요약 카드 상단, 색이 아닌 텍스트로). */}
      {!report.wasDeceived && (
        <p role="status" className="px-[22px] pt-4 text-lg font-semibold text-brand">
          {/* §104 · UX D-145 — 둘째 문장은 수법 목록이 있을 때만(NS-1~NS-3). */}
          {notDeceivedStatusText(report.tacticsUsed.length, report.userTurnCount)}
        </p>
      )}

      {/* 요약 — 속은 판 = 고른 순간(상대의 말 → 내가 한 답 → 다음에는) · 안 속은 판 = 잘 대처한 것과 다음에 해볼 것. */}
      <div id="report-summary" data-toc-target className="flex flex-col">
        {/* AC-008/AC-026 — 무엇에 · 언제 응했고 어떻게 했어야 하는가. */}
        {currentMoment && (
          <div aria-live="polite">
            <section aria-labelledby="report-moment-title" className="px-[22px] pt-5 pb-[22px]">
              <h2 id="report-moment-title" className="font-body text-[21px] leading-[1.4] font-bold tracking-[-0.03em] text-ink">
                {formatMomentLabel(currentMoment.timeLabel)}
                {/* 리포트 검수(2026-10-22) A2 · A3 — 상대 수법이 내 약점처럼 읽히지 않게 "에 응함"으로, 서버 폴백 라벨은 그리지 않는다. */}
                <span className="block text-[17px] font-medium tracking-[-0.01em] text-ink-sub">{deceivedSummaryTitle(currentMoment.tactic)}</span>
              </h2>
              {exchanges?.deceived[currentIndex] && <DeceivedExchange exchange={exchanges.deceived[currentIndex]} />}
              {momentAmountText(currentMoment) && <p className="mt-3 text-[17px] leading-[1.55] text-ink">{momentAmountText(currentMoment)}</p>}
            </section>
            <section aria-labelledby="report-instead-title" className="bg-panel-sand px-[22px] pt-[18px] pb-[21px] text-ink">
              <h3 id="report-instead-title" className="font-body text-[17px] font-semibold">
                다음에는 이렇게 해 보세요
              </h3>
              <p className="mt-1.5 text-[22px] leading-[1.45] font-bold tracking-[-0.03em]">{currentMoment.correctAction}</p>
            </section>
          </div>
        )}

        {defended || unanswered ? (
          <div className="flex flex-col gap-4 px-[22px] py-5">
            {unanswered && (
              <GoodMomentRow
                neutral
                title={UNANSWERED_SUMMARY_TITLE}
                text={report.messenger ? UNANSWERED_SUMMARY_BODY_MESSENGER : UNANSWERED_SUMMARY_BODY}
              />
            )}
            {defended && <h2 className="font-body text-[22px] font-bold leading-[1.35] text-ink">이렇게 막아냈어요</h2>}
            {/* 안 속은 판은 제목 · 시각 · 내 답만(이유 문장은 아래 "잘 대처한 순간"이 맡는다 — 되풀이 0). */}
            {goodMoments.map((moment) => (
              <GoodMomentRow
                key={moment.title}
                title={moment.title}
                timeLabel={defended ? moment.timeLabel : undefined}
                text={defended ? undefined : moment.text}
                exchange={defended ? moment.exchange : undefined}
              />
            ))}
            {defended && (
              <button
                type="button"
                onClick={() => router.push(`/report/replay?sessionId=${encodeURIComponent(sessionId ?? "")}`)}
                className="flex min-h-[48px] items-center gap-1 self-start text-lg font-semibold text-brand underline underline-offset-4 hover:text-brand-hover"
              >
                내가 한 답 전체 되짚어보기
                <span aria-hidden="true">›</span>
              </button>
            )}
          </div>
        ) : null}
        {!report.wasDeceived && nextAction}
      </div>

      {/* 경우표 P1 — 무엇에 어떻게 답했는지를 먼저 보고 그 아래에서 다음 할 일로 간다. */}
      {primaryAction === "evidence" && <div className={report.wasDeceived ? "pt-[18px]" : "py-[18px]"}>{nextButton}</div>}
      {report.wasDeceived && (
        <>
          {exchanges?.deceived[currentIndex]?.messenger === false && (
            <p className="px-[22px] pt-2.5 text-[16px] leading-[1.5] text-ink-sub">{VOICE_QUOTE_NOTE}</p>
          )}
          {momentOrder.length > 1 && (
            <button type="button" onClick={() => pickMoment(nextMoment.index)} className={`${ROW} mt-[18px]`}>
              {nextMoment.label.replace(" 시점", "")} 순간 보기
              <LineIcon name="arrow" size={26} />
            </button>
          )}
          {/* 속은 판에도 잘 대처한 것이 있으면 이유까지 여기서 말한다(이 판에는 "잘 대처한 순간" 칸이 없다). */}
          {goodMoments.length > 0 && (
            <div className={`flex flex-col gap-4 border-t-[1.5px] border-panel-line px-[22px] py-5 ${momentOrder.length > 1 ? "" : "mt-[18px]"}`}>
              {goodMoments.map((moment) => (
                <GoodMomentRow key={moment.title} title={moment.title} text={moment.text} exchange={moment.exchange} neutral={moment.neutral} />
              ))}
            </div>
          )}
          {nextAction}
        </>
      )}

      {/* P-31 ⓖ(§48.2.1, AC-084) — 대사 축 강등 고지. 타임라인 위, 접히지 않는 과거형 1줄.
          `report.llmProvider === "mock"` 조건자 하나만 쓴다(48.2.1 "화면 판정도 같은 조건자를
          쓴다"). 부재(undefined)는 아무 말도 하지 않는다 — 긍정 표기를 만들지 않는다(G274). */}
      {isReportDialogueDegraded(report.llmProvider) && (
        <p role="status" className="border-t-[1.5px] border-panel-line px-[22px] py-4 text-[17px] leading-relaxed text-ink-sub">
          {REPORT_DEGRADED_NOTICE}
        </p>
      )}

      {/* 아코디언 3종 — 타임라인/시도된 수법/대처법을 접어서 밀도를 낮춘다. */}
      <div className="flex flex-col">
        {hasTimeline && (
          <button
            id="report-timeline"
            data-toc-target
            type="button"
            onClick={() => toggleSection("timeline")}
            aria-expanded={expandedSection === "timeline"}
            className={ROW}
          >
            {timelineTitle} 보기
            <span
              aria-hidden="true"
              className={`inline-block text-ink-sub transition-transform duration-200 motion-reduce:transition-none ${expandedSection === "timeline" ? "rotate-180" : ""}`}
            >
              ▾
            </span>
          </button>
        )}
        {expandedSection === "timeline" && (
          <section aria-label={timelineTitle} className="motion-reveal flex flex-col gap-3 px-[22px] pb-5">
            {/* ⚠️ §15.6 G18 — 이 조건을 `report.wasDeceived`로 두면 **안 속은 세션의 문자 이벤트가
                통째로 사라진다**(AC-059 미충족). 속은 순간이 0건이어도 문자 이벤트가 있으면 목록을
                낸다. 판정은 그대로다 — 문자는 wasDeceived를 뒤집지 않는다(§15.6 G22). */}
            {defended && (
              <ul className="flex flex-col gap-3">
                {/* 첫 줄("요구에 응하지 않음")은 결과 카드 · 상태 줄이 이미 말한다 — 그것뿐일 때만 싣는다. */}
                {(goodMoments.length > 1 ? goodMoments.slice(1) : goodMoments).map((moment) => (
                  <GoodMomentCard key={moment.title} moment={moment} />
                ))}
              </ul>
            )}
            {/* T83(§16.6 G30) · T84 — 안 속은 판에도 문자 · 확인 시도 · 모의 화면 항목이 남는다. 잘한 순간과 섞이지 않게 제목을 따로 단다
                (항목마다 "문자" · "확인 시도" · "모의 화면" 배지가 무엇인지 말한다). */}
            {defended && timelineEntries.length > 0 && <h3 className="mt-1 text-lg font-bold text-ink">훈련 중 있었던 일</h3>}
            {timelineEntries.length > 0 && (
              <ol className="flex flex-col gap-3">
                {timelineEntries.map((entry) =>
                  entry.kind === "moment" ? (
                    <li
                      key={`moment-${entry.moment.turnIndex}-${entry.moment.timeLabel}`}
                      className="rounded-[8px] border-[1.5px] border-panel-line p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-lg font-semibold text-ink">
                          {formatMomentLabel(entry.moment.timeLabel)}에 속았습니다
                        </p>
                        {displayTactic(entry.moment.tactic) && (
                          <Badge variant="caution" className="text-[16px]!">{displayTactic(entry.moment.tactic)}</Badge>
                        )}
                      </div>
                      {momentAmountText(entry.moment) && (
                        <p className="mt-2 text-lg text-ink">{momentAmountText(entry.moment)}</p>
                      )}
                      <p className="mt-2 text-lg text-ink">
                        <span className="font-semibold">이렇게 했어야 해요: </span>
                        {entry.moment.correctAction}
                      </p>
                      {/* UX-008 v1.11 — 타임라인 항목마다 "이 순간"을 직접 지목해 되감을 수 있게 한다
                          (UX.md UX-008 갱신 문면, D-39). */}
                      {rewindEntry === "available" && (
                        <button
                          type="button"
                          onClick={() => goToRewind(entry.momentIndex)}
                          className="mt-3 min-h-[48px] w-full rounded-[8px] border border-brand bg-white px-4 text-lg font-semibold text-brand"
                        >
                          이 순간 다시 해보기
                        </button>
                      )}
                    </li>
                  ) : entry.kind === "sms" ? (
                    <ReportSmsTimelineItem key={`sms-${entry.sms.smsId}-${entry.sms.events[0]?.event ?? ""}`} sms={entry.sms} />
                  ) : entry.kind === "verify" ? (
                    // ⭐ §38.6 S3 — 한 문서가 오퍼 항목 + 전환 항목으로 갈라지므로 `offerId`만으로는
                    // key가 중복된다. 정렬 키의 seq(= 서버가 준 배열 순서)를 붙여 유일하게 만든다.
                    <ReportVerifyTimelineItem
                      key={`verify-${entry.verify.offerId}-${entry.sortKey[2]}`}
                      verify={entry.verify}
                    />
                  ) : (
                    <ReportMockScreenTimelineItem
                      key={`mock-${entry.mockScreen.landingId}`}
                      mockScreen={entry.mockScreen}
                      deceivedMoments={report.deceivedMoments}
                    />
                  ),
                )}
              </ol>
            )}
          </section>
        )}

        {/* T194-b(UX-008 v1.38 (1) · D-120) — "상대가 먼저 꺼낸 '내 정보'". 자리 = 속은 순간 카드들(타임라인) 아래 ·
            "시도된 수법" 아코디언 위 · 접히지 않음. 속은 순간이 아니라 되감기 진입점 0(D-51). 부재 = R-4(블록 0). */}
        {report.personaBlock && <ReportPersonaBlock block={report.personaBlock} />}

        {/* 사용자 결정 2026-10-21 ② — 속음은 아니지만 위험했던 행동. 자리 = "내 정보" 블록 아래 · 아코디언 위 · 접히지 않음.
            속은 순간이 아니므로 되감기 진입점 0(D-51). 0건이면 블록 0. */}
        {report.riskSignals.length > 0 && <ReportRiskSignals signals={report.riskSignals} />}

        <button
          id="report-tactics"
          data-toc-target
          type="button"
          onClick={() => toggleSection("tactics")}
          aria-expanded={expandedSection === "tactics"}
          className={ROW}
        >
          {tacticsAccordionLabel(report.tacticsUsed.length)}
          <span
            aria-hidden="true"
            className={`inline-block text-ink-sub transition-transform duration-200 motion-reduce:transition-none ${expandedSection === "tactics" ? "rotate-180" : ""}`}
          >
            ▾
          </span>
        </button>
        {expandedSection === "tactics" && (
          <section aria-label="시도된 수법" className="motion-reveal px-[22px] pb-5">
            {report.tacticsUsed.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {report.tacticsUsed.map((tactic) => (
                  <Badge key={tactic} variant="neutral" className="text-[16px]!">
                    {tactic}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-lg text-ink-sub">
                {TACTICS_NOT_FOUND_TEXT}
              </p>
            )}
          </section>
        )}

        <button
          id="report-advice"
          data-toc-target
          type="button"
          onClick={() => toggleSection("advice")}
          aria-expanded={expandedSection === "advice"}
          className={ROW}
        >
          상황별 대처법
          <span
            aria-hidden="true"
            className={`inline-block text-ink-sub transition-transform duration-200 motion-reduce:transition-none ${expandedSection === "advice" ? "rotate-180" : ""}`}
          >
            ▾
          </span>
        </button>
        {expandedSection === "advice" && (
          <section aria-label="개선 영역과 예방 조언" className="motion-reveal px-[22px] pb-3">
            <ul className="flex list-disc flex-col gap-2.5 pl-5">
              {adviceList.map((advice) => (
                <li key={advice} className="text-lg leading-relaxed text-ink">
                  {advice}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* 리포트 검수(2026-10-22) — 누락 블록 보강: 훈련 밖 실제 피해 때 할 일(공식 창구 · 텍스트만 — 링크 · 전화 걸기 컨트롤 0).
          속음 여부와 무관하게 늘 보인다(학습 목표 = 실제 대처 행동). 출처는 `reportSummaryCopy.ts` · 검수 보고서 §3. */}
      <section
        aria-labelledby="report-real-damage"
        className="flex flex-col gap-2 border-t-[1.5px] border-panel-line px-[22px] py-5"
      >
        <h2 id="report-real-damage" data-toc-target className="text-lg font-bold text-ink">
          {REAL_DAMAGE_TITLE}
        </h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-6">
          {REAL_DAMAGE_STEPS.map((step) => (
            <li key={step} className="text-lg leading-relaxed text-ink-sub">
              {step}
            </li>
          ))}
        </ol>
      </section>

      <div id="report-next" data-toc-target className="flex flex-col gap-2.5 border-t-[1.5px] border-panel-line px-4 pt-5">
        {/* UX-028(즉시 되감기) 진입점 — 속은 순간이 1건 이상일 때만 노출한다(D-40: 안 속았으면
            띄우지 않고 리플레이 해설만 권한다). 2인 사용자2는 강제 해설 이후 화면에서만 보인다
            (AC-042, resolveRewindEntry). */}
        {rewindEntry === "available" && (
          <Button type="button" variant={primaryAction === "rewind" ? "primary" : "secondary"} onClick={() => goToRewind(currentIndex)}>
            그 순간 다시 해보기
          </Button>
        )}
        <Button type="button" variant={primaryAction === "scenarios" ? "primary" : "secondary"} onClick={() => router.push("/scenarios")}>
          다른 시나리오 훈련하기
        </Button>
        {/* 디자인 평가 Q1 — 나머지 이동은 "더 보기" 한 묶음으로(버튼 5개가 같은 무게로 늘어서던 것을 접는다). 지운 버튼 0. */}
        <details className="rounded-[8px] border border-line bg-white">
          <summary className="flex min-h-[56px] cursor-pointer items-center justify-between px-[18px] text-lg font-semibold text-ink">
            더 보기
            <span aria-hidden="true" className="text-ink-sub">▾</span>
          </summary>
          <div className="flex flex-col gap-2.5 px-3 pb-3">
            {/* UX-018(리플레이 해설) 진입점 — UX.md UX-008 Primary Actions "대화 되짚어보기(리플레이
                해설)" → UX-018(T33, AC-038). 요약(무엇을·언제)과 별도 화면(D-18)이라 링크만 연결한다. */}
            {sessionId && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => router.push(`/report/replay?sessionId=${encodeURIComponent(sessionId)}`)}
              >
                대화 되짚어보기(리플레이 해설)
              </Button>
            )}
            {/* UX-030(실패 아카이브) 진입점 — UX.md UX-008 v1.11 갱신(D-44). 이번 세션이 아니라
                **누적된 과거 전체**의 속은 순간을 보는 동선이라, 이번 세션에서 안 속았어도 노출한다
                (그 경우 아카이브가 빈 상태 2종으로 스스로 구분해 안내한다, AC-068). */}
            <Button type="button" variant="secondary" onClick={() => router.push("/report/archive")}>
              내가 속았던 순간 모아보기
            </Button>
            {/* mockup의 "가족에게 리포트 공유"는 이 빌드 스코프에 없는 기능(OQ-15 미확정) — 실제로
                동작하지 않는 버튼을 두는 대신, 이미 구현·검증된 히스토리 화면(T15)으로 대체했다. */}
            <Button type="button" variant="secondary" onClick={() => router.push("/history")}>
              히스토리 보기
            </Button>
            <button
              type="button"
              onClick={handleGoHome}
              className="min-h-[48px] rounded-[8px] px-6 py-3 text-lg font-semibold text-ink-sub"
            >
              처음으로
            </button>
          </div>
        </details>
      </div>
    </main>
  );
}

/** 초록 동그라미 안 흰 체크 — 색만이 아니라 모양으로도 "잘함"(장식 · 글자가 뜻을 담는다). 답 0 판은 잘했다고 하지 않으므로 중립(D-160). */
function GoodMark({ neutral = false }: { neutral?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${neutral ? "bg-ink-sub" : "bg-success"}`}
    >
      <LineIcon name={neutral ? "chat" : "check"} size={neutral ? 14 : 16} />
    </span>
  );
}

/** 요약 카드의 "잘 대처함" 한 줄 — 제목 · 시각을 한눈에, 답이 확인되면 내가 한 말을 크게 인용한다. */
function GoodMomentRow({
  title,
  timeLabel,
  text,
  exchange,
  neutral,
}: {
  title: string;
  timeLabel?: string;
  text?: string;
  exchange?: AnswerExchange | null;
  neutral?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <GoodMark neutral={neutral} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-lg font-bold text-ink">{title}</p>
          {timeLabel && <p className="text-[16px] font-medium text-ink-sub">{formatMomentLabel(timeLabel)}</p>}
        </div>
        {text && <p className="mt-0.5 text-lg leading-relaxed text-ink-sub">{text}</p>}
        {exchange && <AnswerQuote exchange={exchange} neutral={neutral} />}
      </div>
    </div>
  );
}

/** 잘 대처한 답 인용 — 칭찬 초록은 잘 대처한 답에만 쓴다(속은 답 = `DeceivedExchange`). */
function AnswerQuote({ exchange, neutral }: { exchange: AnswerExchange; neutral?: boolean }) {
  return (
    <figure className={`mt-2 rounded-[8px] px-4 py-3 ${neutral ? "bg-neutral-tint" : "bg-success-tint"}`}>
      <figcaption className={`text-[16px] font-semibold ${neutral ? "text-ink-sub" : "text-success"}`}>내가 한 답</figcaption>
      <blockquote className="mt-1 line-clamp-4 text-[20px] font-semibold leading-[1.5] text-ink">“{exchange.answer}”</blockquote>
      {/* 중립 인용은 속은 판 — 같은 안내가 고른 순간 아래에 이미 있다. */}
      {!neutral && !exchange.messenger && <p className="mt-1.5 text-[16px] leading-[1.5] text-ink-sub">{VOICE_QUOTE_NOTE}</p>}
    </figure>
  );
}

/** 속은 순간의 주고받은 말 — 왼쪽 상대의 말 · 오른쪽 내가 한 답(흰 바탕 + 진한 테두리 — 초록 0). */
function DeceivedExchange({ exchange }: { exchange: AnswerExchange }) {
  return (
    <div className="flex flex-col text-[17px] leading-[1.5]">
      {exchange.prompt && (
        <figure className="mt-2.5 max-w-[92%] self-start">
          <figcaption className="mb-1 text-[16px] text-ink-sub">바로 앞 상대의 말</figcaption>
          <blockquote className="w-fit rounded-[4px_16px_16px_16px] bg-neutral-tint px-3.5 pt-2.5 pb-[11px] text-ink">{exchange.prompt}</blockquote>
        </figure>
      )}
      <figure className="mt-2.5 flex max-w-[92%] flex-col items-end self-end">
        <figcaption className="mb-1 text-[16px] text-ink-sub">내가 한 답</figcaption>
        <blockquote className="line-clamp-4 w-fit rounded-[16px_4px_16px_16px] border-[1.5px] border-ink bg-surface px-3.5 pt-2.5 pb-[11px] font-semibold text-ink">{exchange.answer}</blockquote>
      </figure>
    </div>
  );
}

/**
 * 시간 막대 + 순간 고르기(UX D-177). 막대는 끝 시각을 알 때만(`momentTrack.ts` T1) — 모르면 시각만 늘어놓는다.
 * 고른 시각에는 붉은 펜으로 동그라미를 친다(motion.css `.pen-ring` — 줄임 설정이면 바로 그려져 있다).
 */
function MomentPicker({
  moments,
  endSeconds,
  messenger,
  current,
  onPick,
}: {
  moments: readonly { index: number; seconds: number | null; label: string }[];
  endSeconds: number | null;
  messenger: boolean;
  current: number;
  onPick: (index: number) => void;
}) {
  const track = momentTrack(moments.map((m) => m.seconds), endSeconds);
  return (
    <div className="mt-4">
      {track && endSeconds !== null && (
        <div aria-hidden="true">
          <p className="mb-3 flex justify-between text-[16px] text-ink-sub">
            <span>{messenger ? "대화 시작" : "통화 시작"}</span>
            <span className="tabular-nums">{formatClock(endSeconds)} 끝</span>
          </p>
          <div className="relative h-1 bg-ink">
            {track.marks.map((left, i) => (
              <span
                key={moments[i].index}
                className={`absolute -ml-0.5 rotate-[9deg] rounded-[3px] bg-pen ${moments[i].index === current ? "-top-[15px] h-[34px] w-[7px]" : "-top-[11px] h-[26px] w-[5px]"}`}
                style={{ left: `${left}%` }}
              />
            ))}
          </div>
          {/* 옆으로 밀린 시각은 줄로 제 표시와 잇는다(T2). */}
          {track.tabs?.some((tab, i) => Math.abs(tab - track.marks[i]) > 1) && (
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="mt-[13px] -mb-3 h-[18px] w-full overflow-visible">
              {track.tabs.map((tab, i) => (
                <path key={moments[i].index} d={`M${track.marks[i]} 0L${tab} 10`} vectorEffect="non-scaling-stroke" strokeWidth="1.5" className="stroke-pen" />
              ))}
            </svg>
          )}
        </div>
      )}
      <div role="group" aria-label="속은 순간 고르기" className={track?.tabs ? "relative mt-3 h-12" : "mt-2 -ml-2 flex flex-wrap gap-x-1"}>
        {moments.map((moment, i) => (
          <button
            key={moment.index}
            type="button"
            aria-pressed={moment.index === current}
            onClick={() => onPick(moment.index)}
            className={`grid h-12 place-items-center text-[21px] font-bold tabular-nums text-ink ${track?.tabs ? "absolute top-0 -translate-x-1/2" : "relative min-w-[76px] px-4"}`}
            style={track?.tabs ? { left: `${track.tabs[i]}%`, width: `${track.tabWidth}%` } : undefined}
          >
            <span aria-hidden="true">{moment.seconds === null ? moment.label : formatClock(moment.seconds)}</span>
            <span className="sr-only">{moment.label}</span>
            <svg viewBox="0 0 90 48" preserveAspectRatio="none" aria-hidden="true" className={`pen-ring pointer-events-none absolute top-0 h-full overflow-visible ${track?.tabs ? "left-1/2 w-[68px] -translate-x-1/2" : "left-0 w-full"}`}>
              <path pathLength="1" d="M24 42C6 38 1 24 12 13 27 1 62 1 77 10c13 9 11 26-6 32C52 48 27 47 13 37 7 32 6 26 8 20" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

function PromptQuote({ text }: { text: string }) {
  return (
    <figure className="rounded-[8px] bg-neutral-tint px-4 py-3">
      <figcaption className="text-[16px] font-semibold text-ink-sub">바로 앞 상대의 말</figcaption>
      <blockquote className="mt-1 text-lg leading-relaxed text-ink">“{text}”</blockquote>
    </figure>
  );
}

/** "잘 대처한 순간" 아코디언의 한 건 — 내 답 바로 앞 상대의 말(확인될 때만) + 왜 잘한 대처인지. 내 답은 요약 카드에 있다. */
function GoodMomentCard({ moment }: { moment: GoodMoment }) {
  return (
    <li className="flex flex-col gap-3 rounded-[8px] border-[1.5px] border-panel-line p-4">
      <div className="flex items-start gap-2.5">
        <GoodMark />
        <p className="text-lg font-bold text-ink">{moment.title}</p>
      </div>
      {moment.exchange?.prompt && <PromptQuote text={moment.exchange.prompt} />}
      <p className="text-lg leading-relaxed text-ink-sub">{moment.text}</p>
    </li>
  );
}

/**
 * T89(§15.1.5 (5)) — 타임라인 아코디언 안의 문자 이벤트 항목.
 *
 * **기존 "속은 순간" 카드와 같은 형식**(시각 라벨 + 배지 + "이렇게 했어야 해요:" 줄)을 그대로 쓰고
 * 문구만 바꾼다. 신규 컴포넌트 스타일·신규 색·신규 표기 형식은 만들지 않는다(UX-008 v1.11
 * "신규 표기 형식 없음"). 이벤트 1건 = 카드 1장이므로 여러 이벤트는 같은 li 안에 이어 그린다.
 *
 * ⚠️ **되감기 버튼을 달지 않는다** — 되감기 대상은 `deceivedMoments`이고, 문자 순간에는 판정이
 * 전제하는 "그 순간의 사기범 대사"가 없다(§15.1.5 (5) 근거 4). 링크도 컨트롤로 렌더하지 않는다
 * (스냅샷에 `fakeLandingId`가 아예 없어 재진입 경로가 구조적으로 존재하지 않는다, §15.6 G19).
 */
function ReportSmsTimelineItem({ sms }: { sms: SmsTimelineEntry }) {
  return (
    <li className="flex flex-col gap-3">
      {sms.events.map((event) => (
        <div
          key={event.event}
          className="rounded-[8px] border-[1.5px] border-panel-line p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold text-ink">
              {/* §129.8 — 이벤트가 실제로 일어난 시각(옛 리포트 = 항목 앵커 시각). */}
              {(event.timeLabel ?? sms.timeLabel) ? `${formatMomentLabel(event.timeLabel ?? sms.timeLabel ?? "")}: ` : ""}
              {event.what}
            </p>
            <Badge variant="neutral" className="text-[16px]!">문자</Badge>
          </div>
          {/* 2026-11-07 판 1 · 5 — 이벤트를 줄마다 나눈 뒤에도 어느 문자인지 알 수 있게(도착 줄은 아래 원문이 있다). */}
          {event.event !== "sms_received" && (
            <p className="mt-1 text-base text-ink-sub">{sms.senderLabel}에서 온 문자</p>
          )}
          {/* 도착한 문자 원문 — 어떤 문자였는지 확인할 수 있어야 학습이 성립한다(모의 표식 유지). */}
          {event.event === "sms_received" && (
            <p className="mt-2 whitespace-pre-line rounded-[8px] bg-neutral-tint p-3 text-lg text-ink">
              {sms.body}
              {sms.linkDisplayText && (
                <span className="mt-1 block text-base text-ink-sub">
                  문자 속 링크 표기: {sms.linkDisplayText}
                </span>
              )}
            </p>
          )}
          {event.correctAction && (
            <p className="mt-2 text-lg text-ink">
              <span className="font-semibold">이렇게 했어야 해요: </span>
              {event.correctAction}
            </p>
          )}
          {/* 앵커 미해결(§15.1.5 (4) 규칙 3) — 조용히 버리지 않고 정직하게 고지한다(P-4). */}
          {!sms.anchorResolved && event.event === "sms_received" && (
            <p className="mt-2 text-base text-ink-sub">
              이 문자가 대화 중 어느 시점에 도착했는지는 확인하지 못했습니다.
            </p>
          )}
        </div>
      ))}
    </li>
  );
}

/**
 * T83(§16.3.5, AC-071) — 확인 시도 항목. **기존 문자 항목과 같은 카드 형식**을 쓴다(신규 표기
 * 형식·신규 컴포넌트 0건, UX-008 v1.12 노트).
 *
 * ⚠️ **P-25 톤(무력감 방지)**: `correctAction`(유효 대처)이 **먼저·크게**, 결과 상황 서술은 그
 * 위 한 줄, 구조 설명은 하지 않는다. "소용없다"·"막을 수 없다"류 표현이 이 화면 어디에도 없다 —
 * 문구는 전부 서버 상수에서 오고 금지 표현 테스트가 그것을 고정한다.
 * ⚠️ **되감기 버튼을 달지 않는다** — 되감기 대상은 `deceivedMoments`뿐이다. 확인 시도 자체는
 * 순간이 아니며(D-51 ①/⑤는 속은 순간이 아니다), 응낙 순간에는 **주석된 순간 카드**에 원래대로
 * 버튼이 달린다.
 * ⚠️ `displayNumber`는 **텍스트로만** 렌더한다 — 링크·복사·재발신 컨트롤을 만들지 않는다(AC-019).
 */
/**
 * T84(§15.9.5 e-4, AC-072/AC-073) — 모의 화면 항목. **기존 문자·확인 항목과 같은 카드 형식**을
 * 쓴다(신규 표기 형식·신규 컴포넌트 스타일 0건).
 *
 * ⚠️ **중복 카드 금지 규칙(§15.9.5 e-4)**: `consented === true`인 항목은 같은 순간이
 * `deceivedMoments`에도 있으므로 **교육 문구(`correctAction`)를 여기서 다시 내지 않는다** —
 * 그쪽 카드가 전담하고 여기서는 "설치 안내 화면이 표시됐습니다" 수준의 사실 1줄만 낸다.
 * ⚠️ **되감기 버튼을 달지 않는다** — 되감기 대상은 `deceivedMoments`이고, 응낙 순간에는 승격된
 * 그 카드에 원래대로 버튼이 달린다.
 * ⚠️ 화면 콘텐츠 원문(headline/bodyLines/consentLabel)·목업 재진입 컨트롤이 **스냅샷에 아예
 * 없어서** 여기서 그릴 수도 없다(구조적 금지, §15.6 G19 동형).
 *
 * ⭐ **D-61 / P-29 (8)** — 문구는 `consented` 한 필드로 이분하지 않는다. 제출은 했는데
 * `consented:false`인 항목이 실제로 생기므로(T123/AC-080), 그 값 하나로 *"응하지 않았습니다"* 를
 * 그리면 **속은 참가자에게 리포트가 거짓을 말한다** — 위쪽의 승격된 속은 시점 카드와 정면으로
 * 모순된다. 판정은 `deceivedMoments`와의 대조로만 하고 그 규칙은
 * `@/lib/report/mockScreenTimelineCopy`가 리플레이(UX-018)와 **공유**한다.
 */
function ReportMockScreenTimelineItem({
  mockScreen,
  deceivedMoments,
}: {
  mockScreen: MockScreenTimelineEntry;
  deceivedMoments: readonly DeceivedMoment[];
}) {
  // 2026-11-07 Edge 시험 판 19 — 화면 종류 · 제출 사실을 서버 기록대로(`reportAccuracy.ts` M1~M6). 이체 화면을 "본인확인 입력 화면 · 열었습니다"로 쓰지 않는다.
  const what = mockScreenWhat(mockScreen);
  // D-51 ③의 칭찬 문구는 **분기 "다"에서만** 나온다 — 살아 있되 제출 항목으로 새지 않는다.
  const branchCopy = resolveMockScreenCopy(mockScreen, deceivedMoments, "report");
  const submittedText = mockScreenSubmittedText(mockScreen);
  const declinedText = branchCopy.branch === "declined" ? mockScreenDeclinedText(mockScreen) : null;
  const copy = submittedText
    ? { tone: "neutral" as const, text: submittedText }
    : declinedText
      ? { tone: "praise" as const, text: declinedText }
      : branchCopy;
  return (
    <li className="flex flex-col gap-3">
      <div className="rounded-[8px] border-[1.5px] border-panel-line p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-lg font-semibold text-ink">
            {mockScreen.timeLabel ? `${formatMomentLabel(mockScreen.timeLabel)}: ` : ""}
            {what}
          </p>
          <Badge variant="neutral" className="text-[16px]!">모의 화면</Badge>
        </div>
        <p
          className={
            copy.tone === "praise"
              ? "mt-2 text-lg font-semibold text-brand"
              : "mt-2 text-lg text-ink"
          }
        >
          {copy.text}
        </p>
        {!mockScreen.anchorResolved && (
          <p className="mt-2 text-base text-ink-sub">
            이 화면이 대화 중 어느 시점에 표시됐는지는 확인하지 못했습니다.
          </p>
        )}
      </div>
    </li>
  );
}

function ReportVerifyTimelineItem({ verify }: { verify: VerifyTimelineEntry }) {
  return (
    <li className="flex flex-col gap-3">
      {verify.events.map((event) => (
        <div key={event.event} className="rounded-[8px] border-[1.5px] border-panel-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold text-ink">
              {(event.event === "verify_reconnected"
                ? verify.reconnectTimeLabel
                : verify.timeLabel)
                ? `${formatMomentLabel((event.event === "verify_reconnected" ? verify.reconnectTimeLabel : verify.timeLabel) ?? "")}: `
                : ""}
              {event.what}
            </p>
            <Badge variant="neutral" className="text-[16px]!">확인 시도</Badge>
          </div>
          {/* D-51 ⑤ — 걸었지만 응하지 않은 세션은 **잘 대응한 지점**으로 다룬다(AC-009/AC-038).
              과신 표현("이제 면역")은 쓰지 않고, 아래 유효 대처를 그대로 함께 제시한다. */}
          {event.event === "verify_reconnected" && verify.outcome === "placed_not_complied" && (
            <p className="mt-2 text-lg font-semibold text-brand">
              잘 대응한 지점입니다 — 확인 뒤에도 요구에 응하지 않았습니다.
            </p>
          )}
          {event.correctAction && (
            <p className="mt-2 text-lg text-ink">
              <span className="font-semibold">이렇게 하시면 됩니다: </span>
              {event.correctAction}
            </p>
          )}
          {/* ⭐ §38.6 S3 — 항목이 갈라진 뒤로 `anchorResolved`는 **그 항목 자신의** 앵커를 뜻한다
              (오퍼 항목 = 오퍼 앵커 / 전환 항목 = 재연결 앵커). 종전의 `verify_offer_shown` 한정은
              두 이벤트가 한 항목에 있던 시절의 조건이었고, 그대로 두면 **전환 항목의 미해결이 조용히
              누락**된다(P-4 "조용히 버리지 않는다"). 과거 리포트(이벤트 2건 한 항목)에서는 두 카드에
              같은 고지가 붙는데, 그 항목의 `anchorResolved`가 실제로 둘 다에 적용되므로 맞다. */}
          {!verify.anchorResolved && (
            <p className="mt-2 text-base text-ink-sub">
              이 안내가 대화 중 어느 시점에 있었는지는 확인하지 못했습니다.
            </p>
          )}
        </div>
      ))}
    </li>
  );
}

/** 사용자 결정 2026-10-21 ② — "속지는 않았지만 위험했던 행동" 블록(문면 = `riskSignalCopy` · 새 색 0 · 되감기 버튼 0). */
function ReportRiskSignals({ signals }: { signals: RiskSignalView[] }) {
  return (
    <section
      aria-labelledby="risk-signal-title"
      className="flex flex-col gap-2.5 border-t-[1.5px] border-panel-line px-[22px] py-5"
    >
      <h2 id="risk-signal-title" data-toc-target className="text-lg font-bold text-ink">
        {RISK_SIGNAL_SECTION_TITLE}
      </h2>
      <ul className="flex flex-col gap-3">
        {signals.map((signal) => {
          const copy = riskSignalCopy(signal.kind);
          return (
            <li key={`${signal.turnIndex}-${signal.kind}`} className="flex flex-col gap-1">
              <p className="text-[16px] font-bold text-caution">{RISK_SIGNAL_HEADING}</p>
              <p className="text-lg font-semibold text-ink">
                {formatMomentLabel(signal.timeLabel)} · {copy.title}
              </p>
              <p className="text-lg leading-relaxed text-ink-sub">{copy.explanation}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * T194-b(UX-008 v1.38 (1) · D-120 · §84.3.7) — "상대가 먼저 꺼낸 '내 정보'" 블록. 문면은 `resolvePersonaBlockCopy`(정본 글자 그대로)만
 * 쓴다. 대처(크게 · 먼저) → 설명(짧게) 순서 · 공통 꼬리 1줄. 경고 표현은 기존 리포트 카드 톤을 넘지 않는다(새 색 0).
 * ⚠️ 되감기 버튼을 달지 않는다 — 속은 순간이 아니다(AC-062 · D-51).
 */
function ReportPersonaBlock({ block }: { block: PersonaBlockView }) {
  const copy = resolvePersonaBlockCopy(block);
  return (
    <section
      aria-labelledby="persona-block-title"
      className="flex flex-col gap-2.5 border-t-[1.5px] border-panel-line px-[22px] py-5"
    >
      <h2 id="persona-block-title" data-toc-target className="text-lg font-bold text-ink">
        {copy.title}
      </h2>
      <p className="text-lg leading-relaxed text-ink">{copy.fact}</p>
      <dl className="flex flex-col gap-1.5 rounded-[8px] bg-page p-3">
        {block.items.map((item) => (
          <div key={item.label} className="flex flex-wrap gap-x-2">
            <dt className="text-lg text-ink-sub">{item.label}</dt>
            <dd className="break-words text-lg font-semibold text-ink">
              {splitMaskedValue(item.value).map((segment, i) =>
                segment.masked ? (
                  <span key={i}>
                    <span aria-hidden="true">{segment.text}</span>
                    <span className="sr-only">{MASK_ACCESSIBLE_NAME}</span>
                  </span>
                ) : (
                  <span key={i}>{segment.text}</span>
                ),
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-lg font-bold leading-relaxed text-brand">{copy.action}</p>
      <p className="text-lg leading-relaxed text-ink-sub">{copy.explanation}</p>
      <p className="text-base leading-relaxed text-ink-sub">{copy.tail}</p>
    </section>
  );
}

/**
 * 반복학습 기획 9.4(PR-7) — 리포트 맨 위 결과 카드. 표시 판정은 `resultCard.ts`(경우표 C1 ~ C6)가 하고 여기서는 그리기만 한다.
 * 막대는 장식(`aria-hidden`) — 정보는 숫자 글자가 담고, 스크린리더에는 "막아낸 수법 5개 중 5개" · "속은 순간 2번"으로 읽힌다.
 * 다음 할 일 버튼은 이 카드가 아니라 요약 카드 아래에 있다(`reportPrimaryAction` P1).
 */
function ReportResultCard({ view }: { view: Exclude<ResultCardView, { kind: "hidden" }> }) {
  if (view.kind === "pending") {
    return (
      <section aria-labelledby="report-result-title" aria-busy="true" className="border-b-[1.5px] border-panel-line px-[22px] py-5">
        <h2 id="report-result-title" className="text-lg font-bold text-ink">{RESULT_CARD_TITLE}</h2>
        <LoadingStatus label={view.label} />
      </section>
    );
  }
  return (
    <section aria-labelledby="report-result-title" className="border-b-[1.5px] border-panel-line px-[22px] py-5">
      <h2 id="report-result-title" className="text-lg font-bold text-ink">{RESULT_CARD_TITLE}</h2>
      <p className="mt-2 text-[28px] font-bold leading-[1.2] text-ink">
        <span aria-hidden="true">{view.headline}</span>
        <span className="sr-only">{view.spokenHeadline}</span>
      </p>
      {/* 막대 = 막아낸 비율 — 속은 순간이 있으면 막아낸 수를 말하지 않으므로 그리지 않는다. */}
      {view.moments === 0 && (
        <div aria-hidden="true" className="mt-2 h-2 w-full overflow-hidden rounded-full bg-success" />
      )}
      <p className="mt-2 text-lg leading-relaxed text-ink-sub">{view.detail}</p>
    </section>
  );
}
