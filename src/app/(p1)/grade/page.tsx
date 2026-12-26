"use client";

// UX-010 방어 등급 (P1, Track A, T13, AC-010/AC-011)
//
// ⚠️ OQ-5 미확정 — 등급 산정식은 임시 플레이스홀더(v1)다(functions/src/report/
// computeDefenseGrade.ts 참고). docs/Tasks.md는 "T13 착수 전 OQ-5 확정"을 게이팅으로 명시했으나,
// 사용자가 "간단한 플레이스홀더로 진행"이라고 명시적으로 결정(2026-07-21)해 최종 산정식 확정 전에
// 최소 구현으로 진행한다 — 등급명 옆 "(v1)" 표기 + 화면 하단 안내 문구로 임시값임을 드러낸다.
//
// Entry: UX-008(리포트)에서 "등급 보기"(경량 스케치, UX.md D-8). 서버
// (functions/src/report/generateReportCore.ts)가 매 리포트 생성 시 users/{uid}.defenseGrade·
// sessionCount(Database.md P1 필드)를 이미 갱신해 두므로, 등급은 users/{uid} 문서 1회 read로 끝난다 —
// 별도 산정 호출 없음.
// UX D-178(사용자 결정 2026-12-26) — 최근 5번에 무엇을 했는지가 먼저다. 지난 훈련 기록과 같은 조회(`fetchReportHistory`)로 실제로 센다.
// 그 조회만 실패하면 등급은 그대로 보이고 문 다섯만 빠진다("nolist").
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useCurrentUser } from "@/lib/auth";
import { scenarios } from "@/content/scenarios";
import { ARCHIVE_PAGE_SIZE, groupArchiveItemsByTactic, resolveRetrainTarget, summarizeArchive } from "@/lib/archive";
import { fetchReportHistory, mapReportsToHistoryItems, monthDay, recentDrills, type HistoryListItem } from "@/lib/history";
import { setExperienceMode, setSelectedTrainingType } from "@/lib/recording";
import { josa } from "@/lib/text/josa";
import Drill from "@/components/ui/drill/Drill";
import { RunMark, Sign } from "@/components/ui/drill/art";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import GradeDoors from "./GradeDoors";
import "./grade.css";

type PageState = "loading" | "empty" | "error" | "success";

type GradeData = {
  defenseGrade: string;
  sessionCount: number;
  /** 판마다의 결과(최신순 · 챌린지 체험 제외). 못 읽었으면 null. */
  drills: HistoryListItem[] | null;
  next: NextUp | null;
};

/** 다음에 연습할 것 — 실패 아카이브의 첫 묶음(가장 여러 번 넘어간 수법)과 그 묶음의 가장 최근 순간. */
type NextUp = { tactic: string; count: number; scenarioId: string | null; name: string | null };

type Reports = Awaited<ReturnType<typeof fetchReportHistory>>;

function nextUp(reports: Reports, drills: readonly HistoryListItem[]): NextUp | null {
  // 모아보기 첫 화면과 같은 범위(최근 50건)라 거기서 세는 수와 어긋나지 않는다.
  const group = groupArchiveItemsByTactic(summarizeArchive(reports.slice(0, ARCHIVE_PAGE_SIZE)).items).at(0);
  if (!group) return null;
  const latest = group.items[0];
  return {
    tactic: group.label,
    count: group.count,
    scenarioId: latest.scenarioId,
    name: drills.find((d) => d.reportId === latest.reportId)?.name ?? null,
  };
}

const times = (n: number) => `${n.toLocaleString("ko-KR")}번`;
/** 등급 이름 끝의 "(v1)"은 화면에서만 뗀다 — 임시 값이라는 안내는 아래 글로 남는다. */
const gradeName = (label: string) => label.replace(/ \(v\d+\)$/, "");
const objectJosa = (word: string) => {
  const subject = josa(word, "이/가");
  return subject === "이" ? "을" : subject === "가" ? "를" : "을(를)";
};

export default function GradePage() {
  const { user, loading: userLoading } = useCurrentUser();
  const [state, setState] = useState<PageState>("loading");
  const [grade, setGrade] = useState<GradeData | null>(null);

  // 네트워크 호출·조건 분기 전체를 effect 안의 인라인 IIFE로 감싼다(session/end/page.tsx,
  // report/page.tsx와 동일 패턴 — react-hooks/set-state-in-effect 규칙이 effect 본문에서 직접
  // 실행되는 동기 setState를 "cascading render 위험"으로 오탐하므로, `!user` 조기 분기까지
  // 포함한 모든 setState를 async IIFE 내부로 둔다).
  useEffect(() => {
    if (userLoading) return;
    let cancelled = false;
    (async () => {
      if (!user) {
        // 전역 RouteGuard(src/lib/auth/RouteGuard.tsx)가 이미 인증을 강제해 이 경로엔 원래
        // 도달하지 않지만, 방어적으로 "기록 없음"과 동일하게 처리한다(비차단).
        if (!cancelled) setState("empty");
        return;
      }
      try {
        const [snap, reports] = await Promise.all([getDoc(doc(db, "users", user.uid)), fetchReportHistory(user.uid).catch(() => null)]);
        if (cancelled) return;
        const data = snap.data();
        const sessionCount = typeof data?.sessionCount === "number" ? data.sessionCount : 0;
        const defenseGrade = typeof data?.defenseGrade === "string" ? data.defenseGrade : undefined;
        // UX-010 Empty: 첫 세션 전(=아직 리포트가 없어 서버가 등급을 써 준 적 없음) "기록 없음".
        if (!defenseGrade || sessionCount === 0) {
          setState("empty");
          return;
        }
        const drills = reports ? mapReportsToHistoryItems(reports) : [];
        setGrade({
          defenseGrade,
          sessionCount,
          drills: drills.length > 0 ? drills : null,
          next: reports ? nextUp(reports, drills) : null,
        });
        setState("success");
      } catch {
        // UX-010 Failure: "산정 실패 → 리포트만 표시하고 생략(비차단)". 이 화면 자체가 등급
        // 전용 화면이라 완전히 비워두는 대신, 경고가 아닌 담담한 안내 문구로 생략한다.
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, userLoading]);

  const [now] = useState(() => new Date());

  const foot = (label: string) => (
    <div className="foot">
      <Link className="go" href="/scenarios">
        {label}
      </Link>
      <Link className="txt" href="/">
        처음으로
      </Link>
    </div>
  );
  const temporary = <p>등급 기준은 임시이며 나중에 바뀔 수 있습니다.</p>;

  return (
    <Drill className="s-grade" themeColor="#FFFFFF">
      <main>
        <DrillBar backHref="/me">
          <h1>
            <b>방어 등급</b>
          </h1>
        </DrillBar>

        {state === "loading" && (
          <div className="g solo">
            <div className="state" role="status">
              <Sign color="#0B2A1C" />
              <h2>등급을 불러오는 중입니다</h2>
              <Wait />
            </div>
            {foot("다시 훈련")}
          </div>
        )}

        {state === "error" && (
          <div className="g solo">
            <DrillState kind="error" title="등급 정보를 지금은 불러올 수 없습니다." body="나중에 다시 확인해 주세요." />
            {foot("다시 훈련")}
          </div>
        )}

        {state === "empty" && (
          <div className="g solo">
            <h2>아직 완료한 훈련 기록이 없습니다.</h2>
            <p className="because">첫 훈련을 마치면 방어 등급이 표시됩니다.</p>
            <ul className="guide">
              <li>
                <RunMark deceived={false} />
                <span>
                  <small>안 속으면</small>열린 문
                </span>
              </li>
              <li>
                <RunMark deceived />
                <span>
                  <small>속으면</small>닫힌 문
                </span>
              </li>
            </ul>
            <div className="memo">
              <p>최근 훈련 5번이 이렇게 남습니다.</p>
            </div>
            {foot("훈련 시작하기")}
          </div>
        )}

        {/* AC-010/AC-011: 세션 결과로 산정된 등급 + 세션 간 지속되는 누적 세션 횟수를 함께 표시.
            Accessibility(UX.md): 등급을 색 배지가 아닌 텍스트로 표기. */}
        {state === "success" && grade && !grade.drills && (
          <div className="g solo">
            <div>
              <GradeName label={grade.defenseGrade} />
              <p className="because">훈련 {times(grade.sessionCount)}을 마쳤습니다.</p>
            </div>
            <div className="memo">
              <p>어느 훈련에서 속았는지는 지금 불러오지 못했습니다.</p>
              {temporary}
            </div>
            {foot("다시 훈련")}
          </div>
        )}

        {state === "success" && grade?.drills && (
          <div className="g">
            <Recent drills={grade.drills} now={now} />
            <Rank label={grade.defenseGrade} drills={grade.drills} />
            {grade.next && <Next next={grade.next} first={grade.drills.length === 1} />}
            <div className="memo">{temporary}</div>
            {grade.next ? (
              <div className="foot">
                <Link className="row" href="/scenarios">
                  <span>다른 훈련 고르기</span>
                </Link>
                <Link className="txt" href="/">
                  처음으로
                </Link>
              </div>
            ) : (
              foot("다시 훈련")
            )}
          </div>
        )}
      </main>
    </Drill>
  );
}

function GradeName({ label }: { label: string }) {
  return (
    <h2 className="name" aria-label={`현재 방어 등급: ${gradeName(label)}`}>
      {gradeName(label)}
    </h2>
  );
}

function Recent({ drills, now }: { drills: HistoryListItem[]; now: Date }) {
  // 문 그림이 다시 그려지지 않게 한 번만 센다(등급을 읽은 뒤에는 바뀌지 않는다).
  const [view] = useState(() => recentDrills(drills));
  if (!view) return null;
  const [oldest, latest] = [view.drills[0], view.drills[view.drills.length - 1]];
  return (
    <section className="now" aria-labelledby="grade-now">
      <h2 id="grade-now">{view.title}</h2>
      {(view.lead || view.strong) && (
        <p>
          {view.lead}
          {view.strong && <b>{view.strong}</b>} {view.tail && <span style={{ whiteSpace: "nowrap" }}>{view.tail}</span>}
        </p>
      )}
      <GradeDoors doors={view.drills} />
      <p className="when" aria-hidden="true">
        {view.drills.length === 1 ? (
          <span>첫 훈련</span>
        ) : (
          <>
            <span>{oldest.createdAt ? monthDay(oldest.createdAt, now) : "오래된 훈련"}</span>
            <span>{latest.createdAt ? monthDay(latest.createdAt, now) : "가장 최근"}</span>
          </>
        )}
      </p>
    </section>
  );
}

function Rank({ label, drills }: { label: string; drills: HistoryListItem[] }) {
  const total = drills.length;
  const kept = drills.filter((d) => !d.deceived).length;
  // 다섯 칸 = 서버 등급의 다섯 단계(안 속은 비율 20%씩 · functions/src/report/computeDefenseGrade.ts).
  const step = Math.min(4, Math.floor((kept * 5) / total));
  return (
    <section className="rank" aria-label="등급">
      <GradeName label={label} />
      {total > 1 && (
        <p className="because">
          {kept === 0 ? (
            `훈련 ${times(total)}에서 속는 순간을 미리 겪어 봤습니다.`
          ) : kept === total ? (
            <>
              훈련 {times(total)} 모두 <b>속지 않았습니다.</b>
            </>
          ) : (
            <>
              지금까지 {times(total)} 중 <b>{times(kept)} 속지 않았습니다.</b>
            </>
          )}
        </p>
      )}
      <div aria-hidden="true">
        <div className="scale">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={i === step ? "on" : undefined} />
          ))}
          <b style={{ left: `${Math.min(98, Math.max(2, (kept / total) * 100))}%` }} />
        </div>
        <p className="here">
          <span className={["a", "", "", "", "z"][step]} style={{ gridColumn: step + 1 }}>
            지금 등급
          </span>
        </p>
      </div>
    </section>
  );
}

function Next({ next, first }: { next: NextUp; first: boolean }) {
  const router = useRouter();
  const target = resolveRetrainTarget(next.scenarioId, next.scenarioId ? scenarios[next.scenarioId] : null);
  // 실패 아카이브의 "이 시나리오 다시 훈련"과 같은 길(같은 힌트 · 언제나 본인 체험).
  const goToRetrain = () => {
    if (target.trainingType) {
      setSelectedTrainingType(target.trainingType);
      setExperienceMode("self");
    }
    router.push(target.path);
  };
  return (
    <section className="next">
      <div>
        <h2>
          다음에는{" "}
          <span style={next.tactic.length > 12 ? { whiteSpace: "normal" } : undefined}>
            ‘{next.tactic}’{objectJosa(next.tactic)}
          </span>{" "}
          <span>연습하세요</span>
        </h2>
        {next.count > 1 ? (
          <p>
            최근 가장 많이, <b>{times(next.count)}</b> 넘어간 수법입니다.
          </p>
        ) : (
          <p>{first ? "첫 훈련에서" : "가장 최근에"} 넘어간 수법입니다.</p>
        )}
      </div>
      <div>
        <button type="button" className="go" onClick={goToRetrain}>
          {target.trainingType && next.name ? `${next.name} 다시 훈련` : "다시 훈련"}
        </button>
        <Link className="row" href="/report/archive">
          <span>그 순간 먼저 보기</span>
        </Link>
      </div>
    </section>
  );
}
