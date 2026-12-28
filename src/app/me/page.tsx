"use client";

// '내 정보' 허브(§144 · DECISIONS #257 · UX D-164) — 저장한 목소리 · 내가 만든 챌린지 · 내 리포트를 한 화면에서 요약하고
// 기존 화면(/challenge/results · /history · /report/archive · /grade)으로 들어간다. 목록 화면을 새로 만들지 않는다.
// 익명(챌린지 받는 사람)은 이 경로가 수신 흐름 허용 목록(anonymousScope.ts)에 없어 RouteGuard가 /login 안내로 보낸다(AC-090).
// 서버 쪽 판정도 그대로다(listMyChallenges · deleteVoiceProfile = 익명 거부 · AC-085).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { gradeName } from "@/lib/report/gradeName";
import { useSubView } from "@/lib/motion/useSubView";
import { deleteMyAccount, deleteVoiceProfile } from "@/lib/api";
import { fetchMyChallenges, mapChallengesToListItems } from "@/lib/challenge";
import { dayLabel, fetchReportHistory, mapReportsToHistoryItems, timeOfDay, type HistoryListItem } from "@/lib/history";
import { fetchVoiceProfiles } from "@/lib/voices/fetchStoredVoices";
import { voiceUsageCounts, type VoiceProfileSummary } from "@/lib/voices/voiceProfileConsent";
import VoiceProfileList from "@/components/VoiceProfileList";
import Drill from "@/components/ui/drill/Drill";
import SndToggle from "@/components/ui/drill/SndToggle";
import { Door } from "@/components/ui/drill/art";
import { DrillBar, Wait } from "@/components/ui/drill/parts";
import "./me.css";

/** 최근 훈련은 많아야 다섯 — 몇 줄까지 보일지는 화면 높이가 정한다(me.css · UX D-188). 나머지는 "모두 보기"로. */
const RECENT_CALLS = 5;
/** 한 번에 받는 기록 — 지인이 보낸 훈련은 목록에서 빠지므로 넉넉히(UX D-189). */
const RECENT_FETCH = 20;

type Loaded<T> = { status: "loading" } | { status: "error" } | { status: "ok"; data: T };

type VoicesData = { profiles: VoiceProfileSummary[]; nowMs: number };
type ChallengesData = { total: number; usage: Record<string, number> };
type ReportsData = { recent: HistoryListItem[] };

const count = (n: number) => `${n.toLocaleString("ko-KR")}개`;

function Section({ title, heading = true, className = "sec p", children }: { title: string; heading?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={className}>
      {heading && <h2>{title}</h2>}
      {children}
    </section>
  );
}

// 점검표 U6 — 앱 안 삭제. 되돌릴 수 없어 확인 단계를 한 번 더 둔다(눌러서 바로 지우지 않는다).
type DeleteScope = "records" | "account";
type DeletePhase = "idle" | "confirm" | "working" | "done-records" | "error";

function StateLine({ state, empty = false }: { state: Loaded<unknown>; empty?: boolean }) {
  if (state.status === "loading") {
    return (
      <p role="status" className="now">
        <Wait />
        불러오는 중
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p role="alert" className="bang">
        불러오지 못했습니다. 새로고침해 주세요.
      </p>
    );
  }
  return empty ? <p>아직 없습니다.</p> : null;
}

/** 시간표 한 줄 — 언제 · 누가 · 어떻게 끝났나. 누르면 그 리포트가 열린다. */
function Trip({ item, now }: { item: HistoryListItem; now: Date }) {
  return (
    <li>
      <Link className="t" href={`/report?sessionId=${item.sessionId}`} prefetch={false}>
        <span className="w">
          {item.createdAt ? (
            <>
              <b>{dayLabel(item.createdAt, now)}</b> {timeOfDay(item.createdAt)}
            </>
          ) : (
            <b>{item.dateLabel}</b>
          )}
        </span>
        <span className="n">{item.name ?? "훈련 기록"}</span>
        {item.callerLabel && (
          <span className="no">
            {item.messenger ? "문자" : "전화"} <span style={{ whiteSpace: "nowrap" }}>{item.callerLabel}</span>
          </span>
        )}
        <span className={`r ${item.deceived ? "" : "ok"}`}>{item.resultLabel}</span>
      </Link>
    </li>
  );
}

export default function MyHubPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [voices, setVoices] = useState<Loaded<VoicesData>>({ status: "loading" });
  const [challenges, setChallenges] = useState<Loaded<ChallengesData>>({ status: "loading" });
  const [reports, setReports] = useState<Loaded<ReportsData>>({ status: "loading" });
  const [grade, setGrade] = useState<Loaded<string | null>>({ status: "loading" });
  // UX D-188 — 허브는 한 화면. 목소리와 삭제는 눌러서 들어간다.
  const { view, go, back } = useSubView<"hub" | "voices" | "erase">("hub");
  const [reload, setReload] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [wipeScope, setWipeScope] = useState<DeleteScope>("records");
  const [wipePhase, setWipePhase] = useState<DeletePhase>("idle");
  const [wipeUnderstood, setWipeUnderstood] = useState(false);
  const [now] = useState(() => new Date());
  // UX D-178 — 삭제 확인은 화면을 통째로 바꾼다. 열면 맨 위의 제목부터, 닫으면 떠났던 단추 자리로 돌아온다.
  const wiping = wipePhase !== "idle" && wipePhase !== "done-records";
  const wasWiping = useRef(false);
  const wipeTitleRef = useRef<HTMLHeadingElement>(null);
  const wipeRowsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (wasWiping.current === wiping) return;
    wasWiping.current = wiping;
    window.scrollTo(0, 0);
    (wiping ? wipeTitleRef : wipeRowsRef).current?.focus({ preventScroll: true });
  }, [wiping]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    // 네 묶음은 서로 기다리지 않는다 — 하나가 실패해도 나머지는 보인다.
    (async () => {
      try {
        const profiles = await fetchVoiceProfiles(user.uid);
        const nowMs = Date.now();
        if (!cancelled) setVoices({ status: "ok", data: { profiles: profiles.filter((p) => p.retentionDeleteAtMs > nowMs), nowMs } });
      } catch {
        if (!cancelled) setVoices({ status: "error" });
      }
    })();
    (async () => {
      try {
        const raw = await fetchMyChallenges();
        if (!cancelled) setChallenges({ status: "ok", data: { total: mapChallengesToListItems(raw).length, usage: voiceUsageCounts(raw) } });
      } catch {
        if (!cancelled) setChallenges({ status: "error" });
      }
    })();
    (async () => {
      try {
        const raw = await fetchReportHistory(user.uid, RECENT_FETCH);
        let items = mapReportsToHistoryItems(raw);
        // 받은 것이 모두 지인이 보낸 훈련이면 더 오래된 내 기록이 있을 수 있다 — "없습니다"라고 하기 전에 전부 본다.
        if (items.length === 0 && raw.length === RECENT_FETCH) items = mapReportsToHistoryItems(await fetchReportHistory(user.uid));
        if (!cancelled) setReports({ status: "ok", data: { recent: items.slice(0, RECENT_CALLS) } });
      } catch {
        if (!cancelled) setReports({ status: "error" });
      }
    })();
    (async () => {
      try {
        const label = (await getDoc(doc(db, "users", user.uid))).data()?.defenseGrade;
        if (!cancelled) setGrade({ status: "ok", data: typeof label === "string" ? gradeName(label) : null });
      } catch {
        if (!cancelled) setGrade({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  const handleDelete = async (profile: VoiceProfileSummary) => {
    setDeletingId(profile.profileId);
    setDeleteError(null);
    try {
      await deleteVoiceProfile({ profileId: profile.profileId });
      setReload((n) => n + 1); // 함께 폐기된 챌린지도 다시 센다
    } catch {
      setDeleteError("목소리를 지우지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setDeletingId(null);
    }
  };

  const openWipe = (scope: DeleteScope) => {
    setWipeScope(scope);
    setWipeUnderstood(false);
    setWipePhase("confirm");
  };

  const handleWipe = async () => {
    if (!wipeUnderstood || wipePhase === "working") return;
    setWipePhase("working");
    try {
      const result = await deleteMyAccount({ scope: wipeScope, confirm: true });
      if (!result.ok) {
        setWipePhase("error"); // 일부만 지워졌다 — 다시 누르면 남은 것을 이어서 지운다.
        return;
      }
      if (wipeScope === "account") {
        await signOut(auth).catch(() => undefined);
        router.replace("/");
        return;
      }
      setWipePhase("done-records");
      setReload((n) => n + 1);
    } catch {
      setWipePhase("error");
    }
  };

  if (wiping) {
    const working = wipePhase === "working";
    const gone = [
      ...(wipeScope === "account" ? ["로그인 계정", "동의 · 연령 확인 기록", "훈련 기록 · 리포트"] : ["대화 · 리포트 · 녹음"]),
      "저장한 목소리",
      "내가 만든 챌린지",
    ];
    return (
      <Drill className="s-me" themeColor="#FFFFFF">
        <main>
          <DrillBar onBack={working ? undefined : () => setWipePhase("idle")}>
            <b>기록 삭제 · 탈퇴</b>
          </DrillBar>
          <div className="wipe">
            <h1 ref={wipeTitleRef} tabIndex={-1} className="h2">
              {wipeScope === "account" ? "계정과 모든 기록을 삭제합니다." : "훈련 기록을 모두 삭제합니다."}
            </h1>
            <ul className="gone" aria-label="사라지는 것">
              {gone.map((name) => (
                <li key={name}>
                  <span>{name}</span>
                </li>
              ))}
            </ul>
            <p>
              {wipeScope === "account"
                ? "로그인 계정, 동의 · 연령 확인 기록, 훈련 기록, 리포트, 저장한 목소리, 내가 만든 챌린지가 모두 사라지고 되돌릴 수 없습니다. 다시 이용하려면 새로 가입해야 합니다."
                : "대화 · 리포트 · 녹음 · 저장한 목소리 · 내가 만든 챌린지가 사라지고 되돌릴 수 없습니다. 계정은 그대로 남습니다."}
            </p>
            {wipePhase === "error" && (
              <p role="alert" className="bang">
                일부를 지우지 못했습니다. 잠시 뒤 다시 눌러 남은 것을 지워 주세요.
              </p>
            )}
            <label className="pick">
              <input
                type="checkbox"
                checked={wipeUnderstood}
                onChange={(event) => setWipeUnderstood(event.target.checked)}
                disabled={wipePhase === "working"}
              />
              <span>되돌릴 수 없다는 것을 이해했습니다.</span>
            </label>
            <button type="button" className="ink" onClick={() => void handleWipe()} disabled={!wipeUnderstood || wipePhase === "working"}>
              {wipePhase === "working" ? "삭제하는 중…" : "삭제하기"}
            </button>
            <button type="button" className="txt" onClick={() => setWipePhase("idle")} disabled={wipePhase === "working"}>
              취소
            </button>
          </div>
        </main>
      </Drill>
    );
  }

  if (view === "voices") {
    return (
      <Drill className="s-me" themeColor="#FFFFFF">
        <main>
          <DrillBar onBack={() => back("hub")}>
            <h1>
              <b>저장한 목소리</b>
            </h1>
          </DrillBar>
          <Section title="저장한 목소리" heading={false} className="sub-view p">
            <StateLine state={voices} empty={voices.status === "ok" && voices.data.profiles.length === 0} />
            {voices.status === "ok" && (
              <VoiceProfileList
                profiles={voices.data.profiles}
                nowMs={voices.data.nowMs}
                onDelete={(profile) => void handleDelete(profile)}
                deletingId={deletingId}
                usage={challenges.status === "ok" ? challenges.data.usage : undefined}
              />
            )}
            {deleteError && (
              <p role="alert" className="bang">
                {deleteError}
              </p>
            )}
            <p className="sub">목소리는 지인에게 보내기에서 녹음해 저장합니다. 지우면 그 목소리로 만든 챌린지 링크도 함께 사라집니다.</p>
          </Section>
        </main>
      </Drill>
    );
  }

  if (view === "erase") {
    return (
      <Drill className="s-me" themeColor="#FFFFFF">
        <main>
          <DrillBar onBack={() => back("hub")}>
            <h1>
              <b>기록 삭제 · 탈퇴</b>
            </h1>
          </DrillBar>
          <Section title="기록 삭제 · 탈퇴" heading={false} className="sub-view p">
            {wipePhase === "done-records" && (
              <p role="status" className="done">
                훈련 기록을 모두 삭제했습니다.
              </p>
            )}
            <p className="sub">훈련 기록(대화 · 리포트 · 녹음)과 저장한 목소리, 내가 만든 챌린지를 지웁니다. 삭제하면 되돌릴 수 없습니다.</p>
            <div ref={wipeRowsRef} tabIndex={-1} className="ways">
              <button type="button" className="btn2" onClick={() => openWipe("records")}>
                훈련 기록 모두 삭제
              </button>
              <button type="button" className="btn2" onClick={() => openWipe("account")}>
                계정 삭제(탈퇴)
              </button>
            </div>
          </Section>
        </main>
      </Drill>
    );
  }

  const noCalls = reports.status === "ok" && reports.data.recent.length === 0;
  /** 칸 안의 한마디 — 못 읽은 것을 0개라고 말하지 않는다. */
  const say = <T,>(state: Loaded<T>, text: (data: T) => string) => (state.status === "ok" ? text(state.data) : state.status === "error" ? "불러오지 못함" : "…");
  return (
    <Drill className="s-me" themeColor="#FFFFFF">
      <main className="hub">
        <DrillBar backHref="/scenarios">
          <h1>
            <b>내 기록 · 목소리</b>
          </h1>
        </DrillBar>
        <div className="cols p">
          <Section title="최근 훈련" heading={false} className="recent">
            {!noCalls && (
              <div className="hd">
                <h2>최근 훈련</h2>
                <button type="button" className="txt" onClick={() => router.push("/history")}>
                  모두 보기
                </button>
              </div>
            )}
            {reports.status === "error" ? (
              <div className="fail">
                <StateLine state={reports} />
                <button type="button" className="txt" onClick={() => window.location.reload()}>
                  새로고침
                </button>
              </div>
            ) : (
              <StateLine state={reports} />
            )}
            {noCalls && (
              <div className="none">
                <Door open color="#0B2A1C" />
                <div>
                  <h2>아직 받은 훈련 전화가 없습니다</h2>
                  <p>한 번 받아 보면 누가 걸었는지, 어떻게 끝났는지가 여기에 남습니다.</p>
                </div>
                <Link className="go" href="/scenarios">
                  훈련 시작하기
                </Link>
              </div>
            )}
            {reports.status === "ok" && !noCalls && (
              <ul className="trips">
                {reports.data.recent.map((item) => (
                  <Trip key={item.reportId} item={item} now={now} />
                ))}
              </ul>
            )}
          </Section>
          <div className="side">
            <nav className="tiles" aria-label="기록 더 보기">
              <button type="button" className="on" onClick={() => router.push("/grade")}>
                방어 등급 <i>{say(grade, (name) => name ?? "아직 없음")}</i>
              </button>
              <button type="button" onClick={() => router.push("/report/archive")}>
                속았던 순간 <i>모아보기</i>
              </button>
              <button type="button" onClick={() => go("voices")}>
                저장한 목소리 <i>{say(voices, (data) => count(data.profiles.length))}</i>
              </button>
              <button type="button" onClick={() => router.push("/challenge/results")}>
                보낸 챌린지 <i>{say(challenges, (data) => count(data.total))}</i>
              </button>
            </nav>
            <SndToggle />
            <button type="button" className="row" onClick={() => go("erase")}>
              <span>기록 삭제 · 탈퇴</span>
            </button>
          </div>
        </div>
      </main>
    </Drill>
  );
}
