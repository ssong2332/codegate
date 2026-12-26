"use client";

// UX-012 (P1·스케치) 세션/리포트 히스토리 열람 (Track B, T15, AC-016).
// RouteGuard(lib/auth, T18)가 이미 인증되지 않은 사용자를 /login으로 보내므로, 이 화면은
// "인증된 사용자"를 전제로 한다(scenarios/page.tsx 등과 동일 패턴). **본인 열람만**(자녀의 부모
// 리포트 열람은 OQ-15 open, 이번 범위 아님 — UX.md UX-012 Purpose 명시).
//
// reports 컬렉션을 uid+createdAt desc로 직접 클라 read한다(Database.md §Indexes, firestore.rules
// reports read 규칙이 본인 귀속만 허용 — history/fetchReportHistory.ts 주석 참고). 항목 클릭 시
// report/page.tsx(UX-008)가 이미 쓰는 `?sessionId=` 규약을 그대로 재사용한다(reportId==sessionId,
// functions/src/report/generateReportCore.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useCurrentUser } from "@/lib/auth";
import { dayLabel, fetchReportHistory, mapReportsToHistoryItems, timeOfDay, type HistoryListItem } from "@/lib/history";
import Drill from "@/components/ui/drill/Drill";
import { Door, RunMark, Sign } from "@/components/ui/drill/art";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import "./history.css";

type PageState = "loading" | "error" | "empty" | "success";

const LOST = "날짜 미상";

type Day = { key: string; month: string; date: Date | null; opensMonth: boolean; items: HistoryListItem[] };
type Month = { key: string; name: string; count: number };

/** 날마다 · 달마다 묶는다(순서는 받은 그대로 — 최신순). */
function groupByDay(items: readonly HistoryListItem[]): { days: Day[]; months: Month[] } {
  const days: Day[] = [];
  const months: Month[] = [];
  for (const item of items) {
    const date = item.createdAt;
    const month = date ? `${date.getFullYear()}-${date.getMonth() + 1}` : "none";
    const key = date ? `${month}-${date.getDate()}` : "none";
    const lastMonth = months.at(-1);
    const opensMonth = lastMonth?.key !== month;
    if (opensMonth) months.push({ key: month, name: date ? `${date.getFullYear()}년 ${date.getMonth() + 1}월` : LOST, count: 1 });
    else lastMonth!.count += 1;
    const lastDay = days.at(-1);
    if (lastDay?.key === key) lastDay.items.push(item);
    else days.push({ key, month, date, opensMonth, items: [item] });
  }
  return { days, months };
}

function Row({ item }: { item: HistoryListItem }) {
  return (
    <li>
      <Link className="c" href={`/report?sessionId=${item.sessionId}`} prefetch={false}>
        <span>
          <span className="n">{item.name ?? "훈련 기록"}</span>
          {item.createdAt && (
            <span className="k">
              {timeOfDay(item.createdAt)}
              {item.name && ` · ${item.messenger ? "문자" : "전화"}`}
            </span>
          )}
        </span>
        <span className="r">
          <RunMark deceived={item.deceived} className="mk" />
          {item.resultLabel}
        </span>
      </Link>
    </li>
  );
}

function Timetable({ items }: { items: HistoryListItem[] }) {
  const { days, months } = useMemo(() => groupByDay(items), [items]);
  const [now] = useState(() => new Date());
  const [current, setCurrent] = useState(months[0].key);
  const stickyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 붙박이 줄 바로 아래에 걸린 날의 달을 읽는다(날이 많아도 절반씩 좁혀 찾는다).
  const sync = useCallback(() => {
    const sections = listRef.current?.children;
    if (!sections?.length) return;
    const y = (stickyRef.current?.offsetHeight ?? 0) + 2;
    let low = 0;
    let high = sections.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (sections[middle].getBoundingClientRect().top <= y) low = middle;
      else high = middle - 1;
    }
    setCurrent((sections[low] as HTMLElement).dataset.m!);
  }, []);
  useEffect(() => {
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [sync]);
  const goTo = (month: string) => {
    listRef.current?.querySelector(`[data-m="${month}"]`)?.scrollIntoView();
    sync();
  };

  // 달이 바뀔 때마다 기록 수백 줄을 다시 그리지 않는다.
  const list = useMemo(
    () => (
      <div className="list" ref={listRef}>
        {days.map((day) => {
          const month = months.find((m) => m.key === day.month)!;
          return (
            <section
              key={day.key}
              className={`day${day.opensMonth ? " m" : ""}`}
              data-m={day.month}
              aria-label={day.date?.toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" }) ?? LOST}
            >
              {day.opensMonth && (
                <h2 className="mh">
                  {month.name}
                  <span>{month.count}개</span>
                </h2>
              )}
              <div className={`dt${day.date ? "" : " lost"}`} aria-hidden="true">
                <p>
                  {day.date ? (
                    <>
                      <b>{day.date.getDate()}일</b>
                      {/^(오늘|어제)$/.test(dayLabel(day.date, now)) ? dayLabel(day.date, now) : day.date.toLocaleDateString("ko-KR", { weekday: "long" })}
                    </>
                  ) : (
                    <b>
                      날짜
                      <br />
                      미상
                    </b>
                  )}
                </p>
              </div>
              <ul>
                {day.items.map((item) => (
                  <Row key={item.reportId} item={item} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    ),
    [days, months, now],
  );

  const shown = months.find((m) => m.key === current) ?? months[0];
  return (
    <div className="two">
      <div className="side">
        <Bar />
        <div className="top">
          <p className="sub">모두 {items.length.toLocaleString("ko-KR")}개 · 최근 기록부터 보여 드립니다.</p>
          {/* UX-012 v1.11 갱신(D-44) — 이 화면은 여전히 **세션 단위** 목록이고, UX-030은 **속은 순간
              단위** 목록이다. 두 화면을 합치지 않고 진입점만 연결한다(T74/UF-010). */}
          <div className="rows">
            <Link className="row" href="/report/archive">
              <span>내가 속았던 순간 모아보기</span>
            </Link>
          </div>
          <nav className="months" aria-label="다른 달로 가기">
            {months.map((month) => (
              <button key={month.key} type="button" aria-current={month.key === shown.key || undefined} onClick={() => goTo(month.key)}>
                <span>{month.name}</span>
                <b>{month.count}개</b>
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="mon" ref={stickyRef}>
        <label>
          <span>{shown.name}</span>
          <select aria-label="다른 달로 가기" value={shown.key} onChange={(event) => goTo(event.target.value)}>
            {months.map((month) => (
              <option key={month.key} value={month.key}>
                {month.name} · {month.count}개
              </option>
            ))}
          </select>
        </label>
        <span className="cnt">{shown.count}개</span>
      </div>
      {list}
    </div>
  );
}

function Bar() {
  return (
    <DrillBar backHref="/me">
      <h1>
        <b>지난 훈련 기록</b>
      </h1>
    </DrillBar>
  );
}

export default function HistoryPage() {
  const { user } = useCurrentUser();
  const [state, setState] = useState<PageState>("loading");
  const [items, setItems] = useState<HistoryListItem[]>([]);

  // Firestore 조회는 setState 없는 순수 헬퍼로 분리하고(report/page.tsx와 동일 패턴), effect의
  // 인라인 IIFE와 재시도 버튼이 각자 결과에 따라 setState한다(react-hooks/set-state-in-effect 회피).
  const loadHistory = useCallback(async (uid: string): Promise<HistoryListItem[]> => {
    const reports = await fetchReportHistory(uid);
    return mapReportsToHistoryItems(reports);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const nextItems = await loadHistory(user.uid);
        if (cancelled) return;
        setItems(nextItems);
        setState(nextItems.length > 0 ? "success" : "empty");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loadHistory]);

  const handleRetry = () => {
    if (!user) return;
    setState("loading");
    loadHistory(user.uid)
      .then((nextItems) => {
        setItems(nextItems);
        setState(nextItems.length > 0 ? "success" : "empty");
      })
      .catch(() => setState("error"));
  };

  return (
    <Drill className="s-history" themeColor="#FFFFFF">
      <main>
        {state !== "success" && <Bar />}
        {state === "loading" && (
          <div className="state" role="status">
            <Sign color="#0B2A1C" />
            <h2>지난 기록을 불러오는 중입니다</h2>
            <Wait />
          </div>
        )}
        {state === "error" && (
          <DrillState kind="error" title="지난 기록을 불러오지 못했습니다." body="다시 시도해 주세요.">
            <button type="button" className="txt" onClick={handleRetry}>
              다시 시도
            </button>
          </DrillState>
        )}
        {state === "empty" && (
          <>
            <div className="state" role="status">
              <Door open color="#0B2A1C" />
              <h2>아직 완료한 훈련 기록이 없습니다.</h2>
              <p>훈련을 마칠 때마다 그날 날짜 아래에 한 줄씩 남습니다.</p>
            </div>
            <div className="foot">
              <Link className="go" href="/scenarios">
                훈련 시작하기
              </Link>
            </div>
          </>
        )}
        {state === "success" && <Timetable items={items} />}
      </main>
    </Drill>
  );
}
