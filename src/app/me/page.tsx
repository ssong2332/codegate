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
import { auth } from "@/lib/firebase";
import { deleteMyAccount, deleteVoiceProfile } from "@/lib/api";
import { fetchMyChallenges, mapChallengesToListItems, type ChallengeListItem } from "@/lib/challenge";
import { dayLabel, fetchReportHistory, mapReportsToHistoryItems, monthDay, timeOfDay, type HistoryListItem } from "@/lib/history";
import { fetchVoiceProfiles } from "@/lib/voices/fetchStoredVoices";
import { voiceUsageCounts, type VoiceProfileSummary } from "@/lib/voices/voiceProfileConsent";
import VoiceProfileList from "@/components/VoiceProfileList";
import Drill from "@/components/ui/drill/Drill";
import SndToggle from "@/components/ui/drill/SndToggle";
import { Door, RunMark } from "@/components/ui/drill/art";
import { DrillBar, Wait } from "@/components/ui/drill/parts";
import "./me.css";

/** 최근 훈련은 다섯, 챌린지는 셋 — 나머지는 "모두 보기"로. */
const RECENT_CALLS = 5;
const RECENT_CHALLENGES = 3;

type Loaded<T> = { status: "loading" } | { status: "error" } | { status: "ok"; data: T };

type VoicesData = { profiles: VoiceProfileSummary[]; nowMs: number };
type SentItem = ChallengeListItem & { createdAt: Date | null; messenger: boolean };
type ChallengesData = { recent: SentItem[]; total: number; usage: Record<string, number> };
type ReportsData = { recent: HistoryListItem[]; total: number };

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
        <span className="r">
          <RunMark deceived={item.deceived} className="mk" />
          {item.resultLabel}
        </span>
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
  const [reload, setReload] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [wipeScope, setWipeScope] = useState<DeleteScope>("records");
  const [wipePhase, setWipePhase] = useState<DeletePhase>("idle");
  const [wipeUnderstood, setWipeUnderstood] = useState(false);
  const [now] = useState(() => new Date());
  // UX D-178 — 삭제 확인은 화면을 통째로 바꾼다. 열면 맨 위의 제목부터, 닫으면 떠났던 맨 아래로 돌아온다.
  const wiping = wipePhase !== "idle" && wipePhase !== "done-records";
  const wasWiping = useRef(false);
  const wipeTitleRef = useRef<HTMLHeadingElement>(null);
  const wipeRowsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (wasWiping.current === wiping) return;
    wasWiping.current = wiping;
    window.scrollTo(0, wiping ? 0 : document.body.scrollHeight);
    (wiping ? wipeTitleRef : wipeRowsRef).current?.focus({ preventScroll: true });
  }, [wiping]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    // 세 묶음은 서로 기다리지 않는다 — 하나가 실패해도 나머지는 보인다.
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
        const sorted = [...raw].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
        const byId = new Map(raw.map((c) => [c.challengeId, c]));
        const items = mapChallengesToListItems(sorted);
        if (!cancelled) {
          setChallenges({
            status: "ok",
            data: {
              recent: items.slice(0, RECENT_CHALLENGES).map((item) => ({
                ...item,
                createdAt: byId.get(item.challengeId)?.createdAt ?? null,
                messenger: byId.get(item.challengeId)?.channel === "messenger",
              })),
              total: items.length,
              usage: voiceUsageCounts(raw),
            },
          });
        }
      } catch {
        if (!cancelled) setChallenges({ status: "error" });
      }
    })();
    (async () => {
      try {
        const items = mapReportsToHistoryItems(await fetchReportHistory(user.uid));
        if (!cancelled) setReports({ status: "ok", data: { recent: items.slice(0, RECENT_CALLS), total: items.length } });
      } catch {
        if (!cancelled) setReports({ status: "error" });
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

  const noCalls = reports.status === "ok" && reports.data.total === 0;
  return (
    <Drill className="s-me" themeColor="#FFFFFF">
      <main>
        <DrillBar backHref="/scenarios">
          <h1>
            <b>내 기록 · 목소리</b>
          </h1>
        </DrillBar>
        <div className="cols">
          <div>
            <Section title="최근 훈련" heading={!noCalls} className="sec first p">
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
                <>
                  <div className="state" style={{ paddingInline: 0, minHeight: 0 }}>
                    <Door open color="#0B2A1C" />
                    <h2>아직 받은 훈련 전화가 없습니다</h2>
                    <p>한 번 받아 보면 누가 걸었는지, 어떻게 끝났는지가 여기에 남습니다.</p>
                  </div>
                  <Link className="go" href="/scenarios" style={{ marginBottom: 20 }}>
                    훈련 시작하기
                  </Link>
                </>
              )}
              {reports.status === "ok" && !noCalls && (
                <ul className="trips">
                  {reports.data.recent.map((item) => (
                    <Trip key={item.reportId} item={item} now={now} />
                  ))}
                </ul>
              )}
              <nav className="rows" aria-label="기록 더 보기">
                <button type="button" className="row" onClick={() => router.push("/history")}>
                  <span>지난 훈련 기록 모두 보기</span>
                  {reports.status === "ok" && <b>{count(reports.data.total)}</b>}
                </button>
                <button type="button" className="row" onClick={() => router.push("/report/archive")}>
                  <span>속았던 순간 모아보기</span>
                </button>
                <button type="button" className="row" onClick={() => router.push("/grade")}>
                  <span>방어 등급</span>
                </button>
              </nav>
            </Section>
          </div>
          <div className="side">
            <Section title="저장한 목소리">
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
              <p className="sub">
                목소리는 지인에게 보내기에서 녹음해 저장합니다. 지우면 그 목소리로 만든 챌린지 링크도 함께 사라집니다.
              </p>
            </Section>
            <Section title="내가 만든 챌린지">
              <StateLine state={challenges} empty={challenges.status === "ok" && challenges.data.total === 0} />
              {challenges.status === "ok" && challenges.data.total > 0 && (
                <ul className="sent">
                  {challenges.data.recent.map((item) => (
                    <li key={item.challengeId}>
                      <p>{item.statusLabel}</p>
                      <small>
                        {item.createdAt ? `${monthDay(item.createdAt, now)} ${timeOfDay(item.createdAt)}` : item.dateLabel} ·{" "}
                        {item.messenger ? "문자" : "전화"} · ‘{item.displayName}’ 이름으로 보냄
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              <div className="rows">
                <button type="button" className="row" onClick={() => router.push("/challenge/results")}>
                  <span>챌린지 모두 보기</span>
                  {challenges.status === "ok" && <b>{count(challenges.data.total)}</b>}
                </button>
              </div>
            </Section>
          </div>
        </div>
        <Section title="화면 소리">
          <SndToggle />
        </Section>
        <Section title="기록 삭제 · 탈퇴" className="end p">
          {wipePhase === "done-records" && (
            <p role="status" className="done">
              훈련 기록을 모두 삭제했습니다.
            </p>
          )}
          <p>훈련 기록(대화 · 리포트 · 녹음)과 저장한 목소리, 내가 만든 챌린지를 지웁니다. 삭제하면 되돌릴 수 없습니다.</p>
          <div ref={wipeRowsRef} tabIndex={-1}>
            <button type="button" className="txt" onClick={() => openWipe("records")}>
              훈련 기록 모두 삭제
            </button>
            <button type="button" className="txt" onClick={() => openWipe("account")}>
              계정 삭제(탈퇴)
            </button>
          </div>
        </Section>
      </main>
    </Drill>
  );
}
