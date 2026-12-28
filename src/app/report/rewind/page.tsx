"use client";

// UX-028 즉시 되감기 — 그 순간 다시 답해보기 (T70, UF-009, AC-062/AC-063)
//
// Entry: UX-007(session/end) · UX-008(report) · UX-018(report/replay)의 "그 순간 다시 해보기"가
// `/report/rewind?reportId=...&moment=N`으로 이동시킨다. 진입점 노출 규칙은 화면마다 다시 쓰지 않고
// `resolveRewindEntry`(src/lib/rewind/rewindEntry.ts) 하나를 공유한다(D-39/D-40, AC-042).
//
// ⚠️ 이 화면은 통화가 아니다(ADR-0008) — 원 세션을 재개하지 않고, 사기범 대사가 이어지지 않으며,
// 원 리포트를 읽기 전용으로만 참조한다. 사용자가 다시 답한 문장은 `judgeRewindAnswer` 콜러블이
// 판정하고 `reports/{rid}/rewindAttempts`에만 append된다(AC-007 불변식은 서버가 구조적으로 보장).
// 표시되는 대화는 저장 시점에 이미 마스킹된 텍스트뿐이다(AC-024).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, doc, getDoc, getDocs, orderBy, query, type Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { judgeRewindAnswer } from "@/lib/api";
import type { JudgeRewindAnswerResponse, RewindVerdict } from "@/lib/api";
import { scenarios } from "@/content/scenarios";
import { readTitleOverride } from "@/lib/report/routeSummaryCopy";
import { cleanStoredLine } from "@/lib/realtime/thoughtLeak";
import { formatClock, parseMomentSeconds, withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { snd } from "@/lib/drill/snd";
import { trackEndSeconds } from "@/lib/report/momentTrack";
import { readableMask, reportTimeBaseMs } from "@/lib/report/reportAccuracy";
import { displayTactic, formatMomentLabel } from "@/lib/report/reportSummaryCopy";
import { Sign } from "@/components/ui/drill/art";
import Drill from "@/components/ui/drill/Drill";
import { useFitLines } from "@/components/ui/drill/fitLines";
import { DrillBar, DrillState, Say, Wait } from "@/components/ui/drill/parts";
import {
  hungUpRestText,
  REWIND_ASK_CALL,
  REWIND_ASK_MESSENGER,
  REWIND_CALM,
  REWIND_FAILED,
  REWIND_HANG_UP,
  REWIND_HUNG_UP,
  REWIND_HUNG_UP_REASON,
  REWIND_JUDGED_BY,
  REWIND_NEXT_TIME,
  REWIND_ONE_TURN,
} from "@/lib/rewind/rewindCopy";
import {
  buildRewindContext,
  type RewindContextTurn,
  type RewindMessageSource,
  type RewindMomentSource,
} from "@/lib/rewind/buildRewindContext";
import DoorScene, { preloadDoor } from "./DoorScene";
import "./rewind.css";

// API.md judgeRewindAnswer Request "answerText ≤500자" — 서버가 invalid-argument로 거부하기 전에
// 입력 단계에서 먼저 막는다(P-5 "실패를 미리 막는다"). 서버 상수와 값이 갈라지면 사용자가 서버
// 에러를 먼저 보게 되므로 같은 값을 유지한다(functions/src/rewind/judge.ts).
const ANSWER_MAX_LENGTH = 500;

// 3단계 판정 라벨(고정 매핑, Architecture.md §15.2.3) — 색이 아니라 글로 말한다(UX-028 Accessibility). 표시는 잘 답한 것만 체크다.
const VERDICT_LABEL: Record<RewindVerdict, string> = {
  good: "잘 대응했습니다",
  risky: "아직 위험합니다",
  unclear: "판단하기 어렵습니다",
};

type ReportContext = {
  reportId: string;
  sessionId: string;
  moments: RewindMomentSource[];
  messages: RewindMessageSource[];
  scenarioTitle: string | null;
  callerLabel: string;
  /** 대화방에서 있었던 순간의 turnIndex — 끊을 전화가 없어 "말없이 끊기"를 두지 않는다. */
  messengerTurns: ReadonlySet<number>;
  /** 통화가 끝난 시각(초). 통화가 하나인 판에서만 알고, 그 밖은 null(지어내지 않는다). */
  endSeconds: number | null;
};

type PageState = "no-report" | "loading" | "error" | "loaded";
type AnswerState = "idle" | "judging" | "judged" | "judge-failed";

export default function RewindPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reportId = searchParams.get("reportId");
  const momentParam = Number(searchParams.get("moment") ?? "0");

  const [state, setState] = useState<PageState>(reportId ? "loading" : "no-report");
  const [context, setContext] = useState<ReportContext | null>(null);
  const [momentIndex, setMomentIndex] = useState(Number.isInteger(momentParam) && momentParam > 0 ? momentParam : 0);
  const [answer, setAnswer] = useState("");
  const [answerState, setAnswerState] = useState<AnswerState>("idle");
  const [judgement, setJudgement] = useState<JudgeRewindAnswerResponse | null>(null);
  const [modelAnswerShown, setModelAnswerShown] = useState(false);
  const [expandedContext, setExpandedContext] = useState(false);
  // 말없이 끊기 — 화면에서만 처리한다. 서버를 부르지 않으므로 판정도, 시도 기록도 없다.
  const [hungUp, setHungUp] = useState(false);
  const answerLabelRef = useRef<HTMLLabelElement>(null);

  // 네트워크 호출은 setState를 하지 않는 순수 헬퍼로 분리한다(report/page.tsx·replay/page.tsx와
  // 동일한 react-hooks/set-state-in-effect 회피 관례).
  const fetchContext = useCallback(async (rid: string): Promise<ReportContext> => {
    const reportSnap = await getDoc(doc(db, "reports", rid));
    const reportData = reportSnap.data();
    if (!reportData) throw new Error("report-not-found");

    const sessionId = (reportData.sessionId as string | undefined) ?? rid;
    const moments = Array.isArray(reportData.deceivedMoments)
      ? (reportData.deceivedMoments as RewindMomentSource[])
      : [];

    const messagesSnap = await getDocs(
      query(collection(db, "sessions", sessionId, "messages"), orderBy("turnIndex", "asc")),
    );
    const messages: RewindMessageSource[] = messagesSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        role: data.role as "scammer" | "user",
        // §116 — 이미 저장된 사기범 전사에 남은 영어 사고 문장은 그리지 않는다(저장 문서는 고치지 않는다).
        textMasked: cleanStoredLine(data.role as "scammer" | "user", data.textMasked as string),
        turnIndex: data.turnIndex as number,
        // §55 D3 — 낭독되지 않은 문서 표시를 그대로 넘긴다(제외 판단은 순수 함수가 한다).
        ...(data.notSpoken === true ? { notSpoken: true as const } : {}),
      };
    });

    const messengerTurns = new Set(
      messagesSnap.docs.filter((d) => d.data().channel === "messenger").map((d) => d.data().turnIndex as number),
    );

    // 시나리오 제목·발신자 라벨은 장식용이라 조회 실패해도 드릴 자체를 막지 않는다(비차단, P-4).
    let scenarioTitle: string | null = null;
    let callerLabel = "상대방";
    let endSeconds: number | null = null;
    try {
      const sessionSnap = await getDoc(doc(db, "sessions", sessionId));
      const session = sessionSnap.data();
      const scenarioId = session?.scenarioId as string | undefined;
      const scenario = scenarioId ? scenarios[scenarioId] : undefined;
      // 2026-12-17 — 소재가 다른 변형이면 리포트 문서의 머리 제목이 먼저(부재 = 시나리오 제목).
      scenarioTitle = readTitleOverride(reportData.titleOverride) ?? (scenario ? withoutSurface(withoutRepeat(scenario.title, scenario.fraudType)) : null);
      callerLabel = scenario?.callerLabel ?? "상대방";
      if (session && messengerTurns.size === 0 && !Array.isArray(reportData.callLegs)) {
        endSeconds = trackEndSeconds(
          (session.endedAt as Timestamp | undefined)?.toMillis(),
          (messagesSnap.docs.at(-1)?.data().createdAt as Timestamp | undefined)?.toMillis(),
          reportTimeBaseMs(session as Parameters<typeof reportTimeBaseMs>[0]),
        );
      }
    } catch {
      // 무시 — 되감기 본체와 무관하다.
    }

    return { reportId: rid, sessionId, moments, messages, scenarioTitle, callerLabel, messengerTurns, endSeconds };
  }, []);

  useEffect(() => {
    if (!reportId) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchContext(reportId);
        if (cancelled) return;
        setContext(result);
        // 쿼리로 들어온 순간 인덱스가 범위를 벗어나면 첫 순간으로 되돌린다(직접 URL 진입 대비).
        // 순간이 아예 0건이면 아래 Empty 상태가 담당한다(D-40).
        setMomentIndex((current) => (current < result.moments.length ? current : 0));
        setState("loaded");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reportId, fetchContext]);

  // UX-028 Focus Order — 진입 시 포커스는 "다시 답해보기" 입력 라벨로.
  useEffect(() => {
    if (state === "loaded") answerLabelRef.current?.focus();
  }, [state]);

  // 화면이 이어지며 바뀌는 움직임(상대의 말이 뜬 전화 → 문). 못 하는 브라우저 · 움직임 줄이기는 바로 바뀐다.
  const mountedRef = useRef(false);
  const morphRef = useRef<Promise<unknown> | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const swap = (update: () => void) => {
    if (!mountedRef.current) return; // 판정을 기다리는 동안 화면을 떠났다
    const run = () => {
      flushSync(update);
      window.scrollTo(0, 0);
      answerLabelRef.current?.focus({ preventScroll: true });
    };
    morphRef.current = null;
    if (isStill() || !document.startViewTransition) return run();
    const morph = document.startViewTransition(run);
    morph.ready.catch(() => {});
    morphRef.current = morph.finished.catch(() => {});
  };
  useEffect(() => {
    if (state === "loaded") preloadDoor(isStill());
  }, [state]);

  const moment = context?.moments[momentIndex] ?? null;
  const rewindContext = useMemo(
    () =>
      context && moment
        ? buildRewindContext(context.messages, moment, { before: expandedContext ? 6 : 2, after: 1 })
        : null,
    [context, moment, expandedContext],
  );

  const handleRetryLoad = () => {
    if (!reportId) return;
    setState("loading");
    fetchContext(reportId)
      .then((result) => {
        setContext(result);
        setState("loaded");
      })
      .catch(() => setState("error"));
  };

  const resetAnswer = () => {
    setAnswer("");
    setAnswerState("idle");
    setJudgement(null);
    setModelAnswerShown(false);
    setHungUp(false);
  };

  const handleSubmit = async () => {
    if (!reportId || !answer.trim() || answerState === "judging") return;
    setAnswerState("judging");
    try {
      const result = await judgeRewindAnswer({
        reportId,
        momentIndex,
        answerText: answer.trim().slice(0, ANSWER_MAX_LENGTH),
      });
      swap(() => {
        setJudgement(result);
        setAnswerState("judged");
      });
    } catch {
      // Judge-failed(UX-028 States) — 조용히 넘기지 않고 실패를 명시한 뒤 모범 대처는 반드시
      // 보여준다(학습 가치 보존, P-4/AC-062).
      swap(() => {
        setJudgement(null);
        setAnswerState("judge-failed");
      });
    }
  };

  const goToMoment = (nextIndex: number) => {
    if (!context || nextIndex < 0 || nextIndex >= context.moments.length) return;
    setMomentIndex(nextIndex);
    setExpandedContext(false);
    resetAnswer();
  };

  const handleGoHome = () => router.push("/");
  const handleGoToReport = () => {
    if (!context) return;
    router.push(`/report?sessionId=${encodeURIComponent(context.sessionId)}`);
  };
  const handleGoToReplay = () => {
    if (!context) return;
    router.push(`/report/replay?sessionId=${encodeURIComponent(context.sessionId)}`);
  };
  // UX-028 Exit — "속았던 순간 모아보기" → UX-030(실패 아카이브, T74). 누적 화면이라 이 세션
  // 컨텍스트를 넘기지 않는다(아카이브가 본인 uid 전체를 스스로 조회한다).
  const handleGoToArchive = () => router.push("/report/archive");

  const title = <h1>그 순간 다시 답해보기</h1>;
  const backToReport = () =>
    router.push(`/report?sessionId=${encodeURIComponent(context?.sessionId ?? reportId ?? "")}`);

  if (state === "no-report") {
    return (
      <Drill className="s-rewind" themeColor="#FFFFFF">
        <DrillBar>{title}</DrillBar>
        <main className="wrap">
          <DrillState kind="error" title="되감을 리포트 정보가 없습니다." body="처음 화면으로 돌아가 다시 시작해 주세요." />
          <button type="button" className="go" onClick={handleGoHome}>
            처음으로
          </button>
        </main>
      </Drill>
    );
  }

  if (state === "loading") {
    return (
      <Drill className="s-rewind" themeColor="#FFFFFF">
        <DrillBar onBack={backToReport} backLabel="리포트로 돌아가기">
          {title}
        </DrillBar>
        <main className="wrap">
          <DrillState kind="loading" title="그 순간의 대화를 불러오는 중입니다" />
        </main>
      </Drill>
    );
  }

  if (state === "error" || !context) {
    return (
      <Drill className="s-rewind" themeColor="#FFFFFF">
        <DrillBar onBack={backToReport} backLabel="리포트로 돌아가기">
          {title}
        </DrillBar>
        <main className="wrap">
          <DrillState kind="error" title="그 순간의 대화를 불러오지 못했습니다." body="다시 시도해 주세요." />
          <button type="button" className="go" onClick={handleRetryLoad}>
            다시 시도
          </button>
        </main>
      </Drill>
    );
  }

  // Empty(UX-028 States, D-40) — 정상 경로에서는 진입점 자체가 뜨지 않지만 직접 URL 진입 등을
  // 대비한다. 없는 순간(near-miss)을 발명하지 않고 리플레이 해설로 안내한다.
  if (!moment) {
    return (
      <Drill className="s-rewind" themeColor="#FFFFFF">
        <DrillBar onBack={handleGoToReport} backLabel="리포트로 돌아가기">
          {title}
        </DrillBar>
        <main className="wrap">
          <DrillState
            kind="empty"
            title={<span role="status">이번 대화에서는 되감을 순간이 없습니다.</span>}
            body="상대의 요구에 응한 순간이 없었습니다. 대신 대화를 처음부터 되짚어보며 잘 대응한 지점을 확인해 보세요."
          />
          <button type="button" className="go" onClick={handleGoToReplay}>
            잘 대응한 지점 되짚어보기
          </button>
          <button type="button" className="row" style={{ marginTop: 12 }} onClick={handleGoToReport}>
            <span>리포트로 돌아가기</span>
          </button>
        </main>
      </Drill>
    );
  }

  const answerTooLong = answer.length > ANSWER_MAX_LENGTH;
  const hasNext = momentIndex + 1 < context.moments.length;
  const again = () => swap(resetAnswer);
  const next = () => {
    snd("next");
    swap(() => goToMoment(momentIndex + 1));
  };
  const turns = rewindContext?.turns ?? [];
  const missing = turns.length === 0; // 전사 누락 등으로 그 순간의 대화를 못 찾았다
  const line = rewindContext?.scammerLine?.textMasked ?? null;
  const original = rewindContext?.originalAnswer ? readableMask(rewindContext.originalAnswer.textMasked) : null;

  const links = (rows: ReactNode, rowsName: string, options: { nextLink?: boolean; report?: boolean } = {}) => (
    // 답할 칸과 단추가 한 화면에 들어오게, 떠나는 길은 한 줄로 접어 둔다.
    <details className="links fold">
      <summary className="row">
        <span>{rows ? `${rowsName} · 다른 화면으로 가기` : "다른 화면으로 가기"}</span>
      </summary>
      {rows && <div className="rows">{rows}</div>}
      <nav className="etc" aria-label="다른 화면으로 가기">
        {options.nextLink && (
          <button type="button" className="txt" onClick={next}>
            다음 순간 다시 해보기
          </button>
        )}
        {options.report !== false && (
          <button type="button" className="txt" onClick={handleGoToReport}>
            리포트로 돌아가기
          </button>
        )}
        <button type="button" className="txt" onClick={handleGoToReplay}>
          대화 전체 되짚어보기
        </button>
        {/* UX-028 Exit "속았던 순간 모아보기" → UX-030(실패 아카이브, T74/UF-010). */}
        <button type="button" className="txt" onClick={handleGoToArchive}>
          속았던 순간 모아보기
        </button>
        <button type="button" className="txt" onClick={handleGoHome}>
          처음으로
        </button>
      </nav>
    </details>
  );

  if (hungUp || answerState === "judged" || answerState === "judge-failed") {
    const verdict = hungUp ? "good" : (judgement?.verdict ?? null); // null = 판정하지 못했다
    const good = verdict === "good";
    // 규칙이 "판단하기 어렵다"고 한 이유 문장은 바로 위 판정과 같은 말이라 그리지 않는다(UX D-181).
    const reason = hungUp
      ? REWIND_HUNG_UP_REASON
      : judgement && !(judgement.verdict === "unclear" && judgement.judgedBy === "rule")
        ? judgement.reason
        : null;
    const againRow = (
      <button type="button" className="row" onClick={again}>
        <span>같은 순간 한 번 더 답해보기</span>
      </button>
    );
    const momentSeconds = parseMomentSeconds(moment.timeLabel);
    return (
      <Drill className="s-rewind" themeColor="#004726">
        <style>{VIEW_TRANSITION}</style>
        <Result
          kind={hungUp ? "hung" : (verdict ?? "failed")}
          good={good}
          answer={hungUp ? null : answer.trim()}
          original={original}
          caller={context.callerLabel}
          line={line}
          before={morphRef}
          bar={
            <DrillBar onBack={handleGoToReport} backLabel="리포트로 돌아가기">
              {title}
            </DrillBar>
          }
        >
          {hungUp && context.endSeconds !== null && momentSeconds !== null && momentSeconds < context.endSeconds && (
            <CutLine at={momentSeconds} end={context.endSeconds} />
          )}
          <div id="rewind-verdict" className="verdict">
            <div className={`kept ${good ? "" : verdict ? "none" : "bang"}`} role={verdict ? "status" : "alert"}>
              <b>{verdict ? VERDICT_LABEL[verdict] : REWIND_FAILED}</b>
            </div>
            {reason && <p className="why-t">{reason}</p>}
          </div>
          {!good && <NextTime text={judgement?.correctAction ?? moment.correctAction} />}
          {!good ? (
            <button type="button" className="go" onClick={again}>
              같은 순간 한 번 더 답해보기
            </button>
          ) : hasNext ? (
            <button type="button" className="go" onClick={next}>
              다음 순간 다시 해보기
            </button>
          ) : (
            <button type="button" className="go" onClick={handleGoToReport}>
              리포트로 돌아가기
            </button>
          )}
          {/* 어느 경로가 판정했는지 숨기지 않는다(ADR-0008 — 판정 품질이 두 종류로 갈린다). */}
          {hungUp ? (
            <p className="by">{REWIND_JUDGED_BY.none}</p>
          ) : (
            judgement && <p className="by">{REWIND_JUDGED_BY[judgement.judgedBy === "llm" ? "llm" : "rule"]}</p>
          )}
          {links(good ? againRow : null, "다시 답해 보기", { nextLink: !good && hasNext, report: !good || hasNext })}
          {/* 톤(P-8/P-21) — 과신("이제 안전")·질책("또 틀렸습니다") 표현을 쓰지 않는다. */}
          {!good && <p className="calm">{REWIND_CALM}</p>}
        </Result>
      </Drill>
    );
  }

  const judging = answerState === "judging";
  const messenger = context.messengerTurns.has(moment.turnIndex);
  const focusAt = turns.findIndex((turn) => turn.kind === "scammer-focus");
  const answerAt = turns.findIndex((turn) => turn.kind === "original-answer");
  const bubble = (turn: RewindContextTurn) => (
    <div key={turn.id}>
      <span className={`who ${turn.role === "user" ? "me-who" : ""}`}>{turn.role === "user" ? "나" : context.callerLabel}</span>
      <p className={`say ${turn.role === "user" ? "me" : ""}`}>{turn.role === "user" ? readableMask(turn.textMasked) : turn.textMasked}</p>
    </div>
  );
  const around = (list: RewindContextTurn[]) => list.length > 0 && <div className="ctx">{list.map(bubble)}</div>;
  const canOpen = !expandedContext && !missing && (rewindContext?.hasMoreBefore || focusAt > 0);

  return (
    <Drill className="s-rewind" themeColor="#FFFFFF">
      <style>{VIEW_TRANSITION}</style>
      <DrillBar
        onBack={handleGoToReport}
        backLabel="리포트로 돌아가기"
        right={
          canOpen && (
            <button type="button" className="txt" onClick={() => setExpandedContext(true)}>
              앞의 대화 더 보기
            </button>
          )
        }
      >
        {title}
      </DrillBar>
      <main className="wrap">
        <p className="meta">
          {[
            context.scenarioTitle,
            moment.timeLabel && formatMomentLabel(moment.timeLabel),
            context.moments.length > 1 && `속은 순간 ${momentIndex + 1} / ${context.moments.length}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="cols">
          {/* 문제의 그 대사가 전화 화면에 떠 있고, 끊기는 그 화면 안에 있다. 앞뒤 대화는 펼쳤을 때만(읽기 전용 · 마스킹된 글). */}
          <section aria-label="속은 순간의 대화">
            {expandedContext && around(turns.slice(0, Math.max(0, focusAt)))}
            <div className="phone">
              <p className="no">{context.callerLabel}</p>
              {line !== null ? (
                <>
                  <span className="sr-only">문제의 그 대사: </span>
                  <Say
                    text={line}
                    tactic={displayTactic(moment.tactic)}
                    style={{ "--q": `${lineSize(line.length)}px` } as CSSProperties}
                  />
                </>
              ) : (
                <p className="say">{moment.tactic}</p>
              )}
              {missing && (
                <p role="status" className="lost">
                  그때의 대화 내용을 불러오지 못했지만, 이 수법에 대해 다시 답해볼 수 있습니다.
                </p>
              )}
              {!messenger && (
                <button
                  type="button"
                  className="hang"
                  disabled={judging}
                  onClick={() => {
                    snd("hang");
                    swap(() => setHungUp(true));
                  }}
                >
                  {REWIND_HANG_UP}
                </button>
              )}
            </div>
            {answerAt >= 0 && around(turns.slice(focusAt + 1, answerAt))}
            {original !== null && (
              <div className="did">
                <span className="who me-who">이때 당신은 이렇게 답했습니다</span>
                <p className="say me">{original}</p>
              </div>
            )}
            {expandedContext && answerAt >= 0 && around(turns.slice(answerAt + 1))}
          </section>
          {/* 다시 답하기(텍스트 전용 — 음성 입력은 v1 미제공, §15.2.4). */}
          <section className="form">
            <label ref={answerLabelRef} tabIndex={-1} htmlFor="rewind-answer" className="ask">
              여기서 다시 답해보기
            </label>
            <p className="hint">{messenger ? REWIND_ASK_MESSENGER : REWIND_ASK_CALL}</p>
            {modelAnswerShown && <NextTime text={moment.correctAction} role="status" />}
            <div className="seat">
              <textarea
                id="rewind-answer"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                maxLength={ANSWER_MAX_LENGTH}
                rows={2}
                disabled={judging}
                aria-describedby="rewind-count"
                placeholder="예: 확인해 볼 테니 제가 아는 번호로 다시 걸겠습니다."
              />
              <p id="rewind-count" className="count">
                {answer.length} / {ANSWER_MAX_LENGTH}자
              </p>
            </div>
            <p className="once">{REWIND_ONE_TURN}</p>
            {judging ? (
              <button type="button" className="go busy" disabled>
                <span role="status">답변을 살펴보는 중입니다</span>
                <Wait />
              </button>
            ) : (
              <>
                <button type="button" className="go" onClick={() => void handleSubmit()} disabled={!answer.trim() || answerTooLong}>
                  이렇게 답해보기
                </button>
                {links(
                  !modelAnswerShown && (
                    <button type="button" className="row" onClick={() => setModelAnswerShown(true)}>
                      <span>답하지 않고 모범 대처만 보기</span>
                    </button>
                  ),
                  "모범 대처 보기",
                  { nextLink: hasNext },
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </Drill>
  );
}

const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isWide = () => window.innerWidth >= 900;
const isShort = () => window.innerHeight <= 720 && !isWide();

/** 긴 말도 화면을 넘지 않게 글자 크기를 길이로 고른다. */
const bySize = (length: number, sizes: readonly [number, number, number, number]) =>
  sizes[length <= 26 ? 0 : length <= 48 ? 1 : length <= 100 ? 2 : 3];
const lineSize = (length: number) => bySize(length - 22, isWide() ? [30, 27, 24, 22] : isShort() ? [21, 19, 18, 18] : [24, 22, 20, 19]);
const doorQuoteSize = (length: number) => Math.min(window.innerWidth * 0.066, bySize(length, isShort() ? [24, 21, 19, 17] : [27, 24, 21, 18]));
/** 내가 한 답 — 아직 위험한 답은 상대의 말보다 작다. */
const mineSize = (length: number, good: boolean) =>
  good
    ? Math.min(isWide() ? 99 : window.innerWidth * 0.106, bySize(length, isWide() ? [76, 60, 40, 26] : isShort() ? [38, 31, 25, 19] : [44, 37, 27, 20]))
    : bySize(length, isWide() ? [48, 42, 32, 24] : isShort() ? [25, 23, 20, 18] : [28, 25, 22, 18]);

// 화면이 이어지는 움직임은 문서 뿌리(::view-transition-*)에만 걸 수 있어 rewind.css의 이름표 안에 두지 못한다. 이 화면이 떠 있는 동안만 넣는다.
const VIEW_TRANSITION = `
:root:has(.s-rewind)::view-transition-group(*){animation-duration:.5s;animation-timing-function:cubic-bezier(.55,0,.12,1)}
:root:has(.s-rewind)::view-transition-old(root){animation:s-rewind-fadeout .2s cubic-bezier(.5,0,.9,.4) both}
:root:has(.s-rewind)::view-transition-new(root){animation:s-rewind-fadein2 .34s cubic-bezier(.16,1,.3,1) .08s both}
:root:has(.s-rewind)::view-transition-old(door){animation:s-rewind-fadeout .15s cubic-bezier(.5,0,.9,.4) both}
:root:has(.s-rewind)::view-transition-new(door){animation:s-rewind-fadein2 .3s cubic-bezier(.16,1,.3,1) .1s both}
:root:has(.s-rewind)::view-transition-old(door),:root:has(.s-rewind)::view-transition-new(door){height:100%;width:100%;object-fit:cover;overflow:clip;border-radius:22px}
`;

function NextTime({ text, role }: { text: string; role?: "status" }) {
  return (
    <div className="out-say fix" role={role}>
      <h3>
        <Sign />
        {REWIND_NEXT_TIME}
      </h3>
      <q>{text}</q>
    </div>
  );
}

/** 끊은 자리 — 통화는 여기서 끝났고, 뒤는 점선으로만 남는다. */
function CutLine({ at, end }: { at: number; end: number }) {
  const left = Math.min(93, Math.max(7, (at / end) * 100));
  return (
    <div className="life" style={{ "--at": left.toFixed(1) } as CSSProperties}>
      <div className="t" aria-hidden="true">
        <i>
          <svg viewBox="0 0 24 24" fill="#fff">
            <path d="M12 8.6c-3.9 0-7.5 1-10 2.9-.9.7-1.2 1.9-.8 2.9l.7 1.7c.4.9 1.3 1.3 2.2 1l3-1c.8-.3 1.3-1 1.3-1.800v-1.500c2.300-.6 4.900-.6 7.200 0v1.500c0 .8.500 1.500 1.300 1.800l3 1c.9.300 1.800-.1 2.200-1l.7-1.700c.4-1 .1-2.200-.8-2.900-2.500-1.900-6.100-2.900-10-2.900z" />
          </svg>
        </i>
      </div>
      <p className="n" aria-hidden="true">
        <b className="clock">{formatClock(at)}</b>
        <span>{left < 80 ? formatClock(end) : ""}</span>
      </p>
      <p className="gone">{hungUpRestText(end - at)}</p>
    </div>
  );
}

/** 결과(크게) — 다시 한 답이 화면을 채우고, 그 뒤에서 문이 열리거나(잘 답함 · 끊음) 닫힌 채로 있다. 판정은 문이 다 열린 뒤에 찍힌다. */
function Result({
  kind,
  good,
  answer,
  original,
  caller,
  line,
  before,
  bar,
  children,
}: {
  kind: "hung" | "failed" | RewindVerdict;
  good: boolean;
  /** 다시 한 답. 말없이 끊었으면 null. */
  answer: string | null;
  original: string | null;
  caller: string;
  line: string | null;
  before: RefObject<Promise<unknown> | null>;
  bar: ReactNode;
  children: ReactNode;
}) {
  const [still] = useState(isStill);
  const [open, setOpen] = useState(!good || still);
  const mineRef = useRef<HTMLParagraphElement>(null);
  const hungRef = useRef<HTMLParagraphElement>(null);
  const bodyRef = useRef<HTMLElement>(null);
  useFitLines(hungRef);

  useLayoutEffect(() => {
    (mineRef.current ?? hungRef.current)?.focus({ preventScroll: true });
  }, []);

  // 내 말은 "다음에는 이렇게 해 보세요"(없으면 단추)가 첫 장에 온전히 들어올 때까지만 크다(답이 길든 화면이 낮든).
  useLayoutEffect(() => {
    const mine = mineRef.current;
    const settle = () => {
      const foot = bodyRef.current?.querySelector(".fix") ?? bodyRef.current?.querySelector(".go");
      if (!mine || !foot || !answer || isWide()) return;
      for (let size = mineSize(answer.length, good); size > 22 && foot.getBoundingClientRect().bottom + window.scrollY > window.innerHeight - 6; )
        mine.style.setProperty("--m", `${(size -= 1)}px`);
    };
    settle();
    void document.fonts?.ready.then(settle);
  }, [answer, good]);

  return (
    <>
      <section className={`room res ${kind} ${good ? "" : "shut"} ${!still && "startViewTransition" in document ? "vt" : ""}`} aria-label="다시 한 답">
        {bar}
        {original !== null && (
          <p className="first">
            <b>처음에 한 답</b>
            <span className={good ? "x" : ""}>“{original}”</span>
          </p>
        )}
        {answer === null ? (
          <p ref={hungRef} className="mine" tabIndex={-1} aria-describedby="rewind-verdict">
            {REWIND_HUNG_UP.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </p>
        ) : (
          <p
            ref={mineRef}
            className={`mine ${answer.length > 100 ? "cl" : ""}`}
            tabIndex={-1}
            aria-describedby="rewind-verdict"
            style={{ "--m": `${mineSize(answer.length, good)}px` } as CSSProperties}
          >
            “{answer}”
          </p>
        )}
        <DoorScene
          opens={good}
          still={still}
          caller={caller}
          line={line}
          quoteSize={doorQuoteSize}
          holdMs={kind === "hung" ? 60 : 620}
          sound={good ? "good" : kind === "failed" ? "fail" : "again"}
          before={before}
          onOpen={() => setOpen(true)}
        />
      </section>
      <main ref={bodyRef} className={`wrap body ${open ? "" : "wait4"}`}>
        {children}
      </main>
    </>
  );
}
