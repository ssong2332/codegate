"use client";

// UX-030 실패 아카이브 — 내가 속았던 순간 모아보기 (T74, UF-010, AC-068/AC-069)
//
// **UX-012(히스토리)와 단위가 다르다(D-44)** — UX-012는 세션 1건 = 항목 1건, 이 화면은 **속은 순간
// 1건 = 항목 1건**이다(한 세션에서 3번 속았으면 항목 3개). 그래서 별도 화면이고, 정렬(최신순/수법별
// 묶기)과 항목별 재훈련 동선이 이 화면에만 붙는다.
//
// **읽기 전용 화면이다** — Firestore write가 없다(UX-030 Data Operations "쓰기 없음"). 신규 분석
// 파이프라인도 도입하지 않고 기존 리포트 산출물(`deceivedMoments`)만 재사용한다.
//
// ⚠️ AC-069(협상 대상 아님): ① 쿼리는 본인 uid 조건 하나뿐이고(fetchArchiveReportPage), ②
// `challengeId`가 있는 리포트는 summarizeArchive가 한 번 더 배제한다(2차 방어, §15.4.3). ③ 세션
// 종료 시 합성 음성·생성물은 폐기되므로(AC-021) **이 화면에는 오디오 재생 경로가 존재하지 않는다**
// — 텍스트 정보만 그린다. ④ 검색·기간/채널 필터·통계 대시보드는 만들지 않는다(D-45 스코프 크립 방지).
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import type { DocumentData, QueryDocumentSnapshot } from "firebase/firestore";
import { useCurrentUser } from "@/lib/auth";
import { scenarios } from "@/content/scenarios";
import { setExperienceMode, setSelectedTrainingType } from "@/lib/recording";
import { Msg, Phone } from "@/components/ui/drill/art";
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState } from "@/components/ui/drill/parts";
import { withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { formatMomentLabel } from "@/lib/report/reportSummaryCopy";
import PageToc from "@/components/PageToc";
import {
  fetchArchiveReportPage,
  groupArchiveItemsByTactic,
  resolveRetrainTarget,
  summarizeArchive,
  type ArchiveMomentItem,
  type ArchiveReportSource,
} from "@/lib/archive";
import "./archive.css";

type PageState = "loading" | "error" | "empty-no-history" | "empty-never-deceived" | "success";
type SortMode = "recent" | "tactic";

const CHANNEL_LABEL: Record<"voice" | "messenger", string> = {
  voice: "보이스",
  messenger: "메신저",
};

export default function FailureArchivePage() {
  const router = useRouter();
  const { user } = useCurrentUser();

  const [state, setState] = useState<PageState>("loading");
  const [reports, setReports] = useState<ArchiveReportSource[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("tactic");
  // 펼친 항목 하나. undefined = 아직 고르지 않음(맨 위 항목이 펼쳐져 있다) · null = 모두 접음.
  const [expandedKey, setExpandedKey] = useState<string | null | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // 네트워크 호출은 setState 없는 순수 헬퍼로 분리한다(history/page.tsx·report/page.tsx와 동일한
  // react-hooks/set-state-in-effect 회피 관례).
  const loadFirstPage = useCallback((uid: string) => fetchArchiveReportPage(uid, null), []);

  const applyPage = useCallback(
    (nextReports: ArchiveReportSource[]) => {
      setReports(nextReports);
      const { items, ownedReportCount } = summarizeArchive(nextReports);
      if (items.length > 0) setState("success");
      else setState(ownedReportCount > 0 ? "empty-never-deceived" : "empty-no-history");
    },
    [],
  );

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const page = await loadFirstPage(user.uid);
        if (cancelled) return;
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        applyPage(page.reports);
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loadFirstPage, applyPage]);

  // UX-030 Focus Order — 진입 시 포커스는 목록 제목으로.
  useEffect(() => {
    if (state === "success") headingRef.current?.focus();
  }, [state]);

  const handleRetry = () => {
    if (!user) return;
    setState("loading");
    loadFirstPage(user.uid)
      .then((page) => {
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        applyPage(page.reports);
      })
      .catch(() => setState("error"));
  };

  const handleLoadMore = () => {
    if (!user || !cursor || loadingMore) return;
    setLoadingMore(true);
    fetchArchiveReportPage(user.uid, cursor)
      .then((page) => {
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        applyPage([...reports, ...page.reports]);
      })
      .catch(() => {
        // 추가 로드 실패는 이미 보고 있는 목록을 지우지 않는다(비차단) — 다시 누를 수 있게 둔다.
        setHasMore(true);
      })
      .finally(() => setLoadingMore(false));
  };

  const { items } = summarizeArchive(reports);
  const groups = groupArchiveItemsByTactic(items);

  const goToReplay = (item: ArchiveMomentItem) => {
    if (!item.sessionId) return;
    router.push(
      `/report/replay?sessionId=${encodeURIComponent(item.sessionId)}&moment=${item.momentIndex}`,
    );
  };
  const goToRewind = (item: ArchiveMomentItem) => {
    router.push(
      `/report/rewind?reportId=${encodeURIComponent(item.reportId)}&moment=${item.momentIndex}`,
    );
  };
  const goToRetrain = (item: ArchiveMomentItem) => {
    const target = resolveRetrainTarget(item.scenarioId, item.scenarioId ? scenarios[item.scenarioId] : null);
    // 드릴다운 화면들이 읽는 힌트를 미리 세팅한다(scenarios/page.tsx·experience-select와 동일 규약).
    // 재훈련은 언제나 "본인이 체험"이다 — 아카이브에서 지인 발송으로 새는 동선을 만들지 않는다.
    if (target.trainingType) {
      setSelectedTrainingType(target.trainingType);
      setExperienceMode("self");
    }
    router.push(target.path);
  };

  const bar = (
    <DrillBar backHref="/me">
      <h1 ref={headingRef} tabIndex={-1}>
        내가 속았던 순간
      </h1>
    </DrillBar>
  );
  const home = (
    <button type="button" className="txt" onClick={() => router.push("/")}>
      처음으로
    </button>
  );
  const start = (
    <button type="button" className="go" onClick={() => router.push("/scenarios")}>
      훈련 시작하기
    </button>
  );
  const historyRow = (
    <button type="button" className="row" onClick={() => router.push("/history")}>
      <span>지난 훈련 기록 보기</span>
    </button>
  );

  if (state === "loading") {
    return (
      <Drill className="s-archive" themeColor="#FFFFFF">
        <main>
          {bar}
          <DrillState kind="loading" title="속았던 순간을 불러오는 중입니다" />
        </main>
      </Drill>
    );
  }

  if (state === "error") {
    return (
      <Drill className="s-archive" themeColor="#FFFFFF">
        <main>
          {bar}
          <DrillState kind="error" title="속았던 순간을 불러오지 못했습니다." body="다시 시도해 주세요.">
            <button type="button" className="txt" onClick={handleRetry}>
              다시 시도
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  // Empty(A) — 훈련 이력 자체가 없음. Empty(B)와 **구분해서** 보여준다(UX-030 States).
  if (state === "empty-no-history") {
    return (
      <Drill className="s-archive" themeColor="#FFFFFF">
        <main>
          {bar}
          <DrillState
            kind="empty"
            title={<span role="status">아직 훈련 기록이 없습니다.</span>}
            body="훈련을 한 번 해보시면 여기에 되돌아볼 순간이 모입니다."
          />
          <div className="foot">
            {start}
            {home}
          </div>
        </main>
      </Drill>
    );
  }

  // Empty(B) — 훈련은 했지만 한 번도 속지 않음. ⚠️ "이제 면역됐습니다" 류 과신 표현 금지(P-8,
  // AC-009 정합) — 사실만 말하고 계속 훈련하도록 안내한다.
  if (state === "empty-never-deceived") {
    return (
      <Drill className="s-archive" themeColor="#FFFFFF">
        <main>
          {bar}
          <DrillState
            kind="empty"
            title={<span role="status">지금까지 넘어간 순간이 없습니다.</span>}
            body="사기 수법은 계속 바뀌기 때문에 이걸로 끝은 아닙니다. 계속 훈련해 보세요 · 난이도를 올려볼 수 있어요."
          />
          <div className="foot">
            {start}
            {historyRow}
            {home}
          </div>
        </main>
      </Drill>
    );
  }

  const openKey = expandedKey === undefined ? (sortMode === "tactic" ? groups[0]?.items[0] : items[0])?.key : expandedKey;
  const toggle = (key: string, row: HTMLElement) => {
    // 위에 펼쳐져 있던 항목이 접혀도 누른 줄은 그 자리에 있는다.
    const top = row.getBoundingClientRect().top;
    flushSync(() => setExpandedKey(openKey === key ? null : key));
    window.scrollBy(0, row.getBoundingClientRect().top - top);
  };
  const goToGroup = (index: number) => {
    setSortMode("tactic");
    // 수법 묶음이 그려진 다음 프레임에 찾는다.
    requestAnimationFrame(() => {
      const group = document.getElementById(`archive-group-${index + 1}`);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      group?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
      group?.querySelector("h2")?.focus({ preventScroll: true });
    });
  };

  // P-23 속은 순간 한 줄 — ① 언제 ② 어떤 상황 ③ 어떤 수법. 펼치면 ④ 올바른 대처(AC-026)와 재훈련 동선 3개.
  // shortcut: 상대의 말과 내 답은 싣지 않는다 — 이 화면은 리포트만 읽고, 말은 세션마다 대화를 따로 읽어야 한다. 읽기를 늘리기로 하면 여기에 넣는다.
  const renderCard = (item: ArchiveMomentItem) => {
    const scenario = item.scenarioId ? scenarios[item.scenarioId] : undefined;
    // 2026-12-17 — 소재가 다른 변형이면 리포트의 머리 제목이 먼저(부재 = 시나리오 제목).
    const scenarioTitle = item.titleOverride ?? (scenario ? withoutSurface(withoutRepeat(scenario.title, scenario.fraudType)) : "훈련 시나리오");
    const cardName = [item.dateLabel, scenarioTitle].filter(Boolean).join(" ");
    const expanded = openKey === item.key;

    return (
      <li key={item.key} className={`it ${expanded ? "open" : ""}`}>
        <button
          type="button"
          className="hdr"
          onClick={(event) => toggle(item.key, event.currentTarget)}
          aria-expanded={expanded}
        >
          <span className="q no">{scenarioTitle}</span>
          {/* 채널은 그림 + 낭독 글, 수법은 글로 적는다(UX-030 Accessibility — 색 단독 금지). */}
          <span className="w">
            {item.channel === "messenger" ? <Msg color="#0B2A1C" /> : <Phone color="#0B2A1C" />}
            <span className="sr-only">{CHANNEL_LABEL[item.channel]}</span>
            <span>
              <b>{item.tactic}</b>
              {[item.dateLabel, item.timeLabel && formatMomentLabel(item.timeLabel)].filter(Boolean).join(" · ")}
            </span>
          </span>
        </button>
        {expanded && (
          <div className="more">
            <div className="tip">
              <h3>다음에는 이렇게 해 보세요</h3>
              <p>{item.correctAction}</p>
            </div>
            {/* 재훈련 동선 3개(UX-030 Primary Actions). 접근 이름에 카드 제목을 붙여 스크린리더가
                "어느 순간의 버튼"인지 알 수 있게 한다(UX-030 Accessibility). */}
            <button type="button" className="go" onClick={() => goToRewind(item)} aria-label={`${cardName} — 그 순간 다시 해보기`}>
              그 순간 다시 해보기
            </button>
            {item.sessionId ? (
              <button type="button" className="row" onClick={() => goToReplay(item)} aria-label={`${cardName} — 그때 대화 보기`}>
                <span>그때 대화 보기</span>
              </button>
            ) : (
              // Failure(UX-030) — 침묵 실패 금지. 가리킬 원 대화가 없으면 그 동선만 비활성하고 사유를
              // 한 줄 남긴다. 나머지 정보·동선은 그대로 쓸 수 있다.
              <>
                <button type="button" className="row" disabled aria-label={`${cardName} — 그때 대화 보기(사용 불가)`}>
                  <span>그때 대화 보기</span>
                </button>
                <p className="no-talk">이 기록에는 원래 대화를 가리킬 정보가 없어 대화 보기를 열 수 없습니다.</p>
              </>
            )}
            <button type="button" className="row" onClick={() => goToRetrain(item)} aria-label={`${cardName} — 이 시나리오 다시 훈련`}>
              <span>이 시나리오 다시 훈련</span>
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <Drill className="s-archive" themeColor="#FFFFFF">
      <main className="two">
        <header className="side">
          {/* UX D-140 (3) — "수법별로 묶기"일 때만 수법 묶음이 구역이 된다(최신순은 구역이 없어 목록을 그리지 않는다). */}
          <DrillBar
            backHref="/me"
            right={
              sortMode === "tactic" && (
                <PageToc
                  sections={groups.map((group, index) => ({ id: `archive-group-${index + 1}`, label: `${group.label} (${group.count}건)` }))}
                />
              )
            }
          >
            <h1 ref={headingRef} tabIndex={-1}>
              내가 속았던 순간
            </h1>
          </DrillBar>
          <div className="top">
            {/* 톤(P-8) — 질책이 아니라 "개선 영역" 프레임. */}
            <h2>
              잘못한 기록이 아니라 <br />
              다시 연습해볼 지점입니다.
            </h2>
            <p>
              지난 훈련에서 넘어갔던 순간 <b>{items.length}개</b>를 모았습니다.
            </p>
            {/* 수법 안내판 — 다시 나와 볼 문이 몇 개인지(반복 횟수는 글로도 적는다 — P-23). */}
            <nav className="idx" aria-label="수법별로 가기">
              {groups.map((group, index) => (
                <button key={group.key} type="button" onClick={() => goToGroup(index)}>
                  <span>{group.label}</span>
                  <span className="drs" aria-hidden="true">
                    {Array.from({ length: Math.min(group.count, 12) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                  <b>{group.count}번</b>
                </button>
              ))}
            </nav>
          </div>
        </header>

        <div>
          <div className="list">
            {/* 정렬 전환 2종만 — 검색·기간 필터·통계는 제공하지 않는다(D-45). */}
            <div role="group" aria-label="정렬 방식" className="sort">
              <button type="button" onClick={() => setSortMode("recent")} aria-pressed={sortMode === "recent"}>
                최신순
              </button>
              <button type="button" onClick={() => setSortMode("tactic")} aria-pressed={sortMode === "tactic"}>
                수법별로 묶기
              </button>
            </div>

            {/* 정직성 요건(§15.4.1) — 아직 안 불러온 페이지가 있으면 집계가 "불러온 범위"임을 밝힌다. */}
            {hasMore && (
              <p role="status" className="part">
                지금까지 불러온 기록만 세고 있습니다. 아래 &quot;더 보기&quot;로 이전 기록을 더 불러올 수
                있습니다.
              </p>
            )}

            {sortMode === "recent" ? (
              <ul className="flat">{items.map(renderCard)}</ul>
            ) : (
              groups.map((group, index) => (
                <section
                  key={group.key}
                  className="grp"
                  id={`archive-group-${index + 1}`}
                  data-toc-target
                  aria-label={`${group.label} — ${group.count}건`}
                >
                  <div className="gh">
                    <h2 tabIndex={-1}>
                      {group.label} <span>{group.count}번</span>
                    </h2>
                  </div>
                  {group.otherLabels.length > 0 && <p className="gs">같은 수법의 다른 표기: {group.otherLabels.join(" · ")}</p>}
                  <ul>{group.items.map(renderCard)}</ul>
                </section>
              ))
            )}

            {hasMore && (
              <button type="button" className="load" onClick={handleLoadMore} disabled={loadingMore}>
                {loadingMore ? "불러오는 중입니다" : "더 보기"}
              </button>
            )}
          </div>

          <footer className="end">
            <p>
              같은 수법에 여러 번 넘어갔더라도 이상한 일이 아닙니다. 어디서 반복해 흔들리는지 알아두는
              것만으로도 다음에 알아챌 가능성이 올라갑니다.
            </p>
            {historyRow}
            {home}
          </footer>
        </div>
      </main>
    </Drill>
  );
}
