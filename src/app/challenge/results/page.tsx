"use client";

// UX-020 사용자1 챌린지 결과 열람 (Track A/C, T36, AC-041/043).
//
// listMyChallenges 콜러블로 본인 챌린지 목록을 조회한다(reviewer 리뷰 Critical #1 수정 이후 —
// challenges 컬렉션 클라 직접 read는 voiceId/linkTokenHash 노출 문제로 전면 거부됨, 상세는
// src/lib/challenge/fetchChallenges.ts 참고). T37(사용자2 동의·체험)이 아직 없어 실제 데이터는
// 전부 "미완료" 또는 Empty 상태로만 보인다 — 이는 예상된 정상 상태이며 가짜 데이터를 채우지
// 않는다(태스크 지시).
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth";
import { deleteChallenge } from "@/lib/api";
import {
  EXPIRED_STATUS_LABEL,
  PENDING_STATUS_LABEL,
  fetchMyChallenges,
  mapChallengesToListItems,
  type ChallengeListItem,
  type ChallengeSource,
} from "@/lib/challenge";
import { monthDay, timeOfDay } from "@/lib/history/when";
import AskInline from "@/components/ui/AskInline";
import Drill from "@/components/ui/drill/Drill";
import { Sign } from "@/components/ui/drill/art";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import "./results.css";

type PageState = "loading" | "error" | "empty" | "success";

/** 목록 표시값 + 그 챌린지의 원값(무엇을 보냈는지 · 끝까지 안 속았는지). */
type SentItem = ChallengeListItem & { source: ChallengeSource };

/** 표지판 모양 — 대기 = 불이 들어온 판 · 완료 = 흰 판 · 만료 = 한쪽 줄이 끊긴 판(상태는 판의 글이 말한다). */
const PLATE = { caution: "wait-on", success: "over", neutral: "off" } as const;

function sentKind(source: ChallengeSource): string {
  if (source.channel === "messenger") return "문자 · 카카오톡";
  return source.voiceMode === "generic" ? "기본 AI 음성 전화" : "내 목소리 전화";
}

/** 한 줄 라벨(`mapChallengeItems` · 판정표 RS) → 제목 하나와 아래 줄들. "완료"는 표지판이 이미 말한다. 놓친 신호 안의 " · "는 가르지 않는다. */
function splitLabel(label: string): [string, ...string[]] {
  const missedAt = label.indexOf(" · 놓친 신호: ");
  const head = (missedAt < 0 ? label : label.slice(0, missedAt)).replace(/^완료 · /, "");
  const [title, ...rest] = head.split(" · ");
  return [title, ...rest, ...(missedAt < 0 ? [] : [label.slice(missedAt + 3)])];
}

// mapChallengeItems.ts의 resolveStatusLabel이 만드는 문장 중 "아직 안 해봄"에 해당하는 정확한
// 문자열 하나만 대기(caution) 배지로 취급하고, 그 외(전부 완료 계열 라벨)는 완료(success) 배지로
// 다룬다 — statusLabel 문자열에 결합된 판정이라 다소 취약하지만, 이 화면 파일만 손대라는 태스크
// 범위상 mapChallengeItems.ts에 원본 status를 노출하도록 바꿀 수 없어 택한 절충이다(구현 보고서
// 참고). D6(2026-11-07 Edge 실사용 시험 판 33) — 서버 목록이 만료 경과 미사용 링크를 "expired"로 내보내고 매핑이 만료 라벨을
// 따로 만들므로 "만료"(중립) 배지를 둔다 — 종전에는 만료가 대기 라벨에 묶여 3일이 지난 링크도 "대기"로 보였다.
const PENDING_LABEL = PENDING_STATUS_LABEL;

function resolveStatusBadge(statusLabel: string): { variant: "caution" | "success" | "neutral"; text: string } {
  if (statusLabel === PENDING_LABEL) {
    return { variant: "caution", text: "대기" };
  }
  if (statusLabel === EXPIRED_STATUS_LABEL) {
    return { variant: "neutral", text: "만료" };
  }
  return { variant: "success", text: "완료" };
}

export default function ChallengeResultsPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [state, setState] = useState<PageState>("loading");
  const [items, setItems] = useState<SentItem[]>([]);
  const [askId, setAskId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Firestore 조회는 setState 없는 순수 헬퍼로 분리한다(history/page.tsx와 동일 패턴,
  // react-hooks/set-state-in-effect 회피).
  const loadChallenges = useCallback(async (): Promise<SentItem[]> => {
    const raw = await fetchMyChallenges();
    const sorted = [...raw].sort(
      (a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
    );
    const byId = new Map(raw.map((source) => [source.challengeId, source]));
    return mapChallengesToListItems(sorted).map((item) => ({ ...item, source: byId.get(item.challengeId)! }));
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const nextItems = await loadChallenges();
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
  }, [user, loadChallenges]);

  const handleRetry = () => {
    if (!user) return;
    setState("loading");
    loadChallenges()
      .then((nextItems) => {
        setItems(nextItems);
        setState(nextItems.length > 0 ? "success" : "empty");
      })
      .catch(() => setState("error"));
  };

  const handleDelete = async (challengeId: string) => {
    // P-9(되돌릴 수 없는 작업은 확인) — 확인은 그 챌린지 바로 아래의 `AskInline`이 받은 뒤 여기로 온다.
    setAskId(null);
    setDeleteError(null);
    setDeletingId(challengeId);
    try {
      await deleteChallenge({ challengeId });
      setItems((prev) => {
        const next = prev.filter((item) => item.challengeId !== challengeId);
        if (next.length === 0) setState("empty");
        return next;
      });
    } catch {
      setDeleteError("삭제에 실패했습니다. 다시 시도해 주세요.");
    } finally {
      setDeletingId(null);
    }
  };

  const [now] = useState(() => new Date());
  const goCreate = () => router.push("/scenarios/voice");

  if (state !== "success") {
    return (
      <Drill className="s-results" themeColor="#FFFFFF">
        <main className="post">
          <DrillBar backHref="/me">
            <b>보낸 훈련</b>
          </DrillBar>
          {state === "loading" && (
            <div className="state" role="status">
              <Sign color="#0B2A1C" />
              <h2>보낸 훈련을 불러오는 중입니다</h2>
              <Wait />
            </div>
          )}
          {state === "error" && (
            <DrillState kind="error" title="보낸 훈련을 불러오지 못했습니다." body="다시 시도해 주세요.">
              <button type="button" className="go" onClick={handleRetry}>
                다시 시도
              </button>
            </DrillState>
          )}
          {state === "empty" && (
            <DrillState kind="empty" title="아직 보낸 훈련이 없습니다." body="가족에게 사기 전화 연습을 보내 보세요. 링크를 만들어 직접 전해 주시면 됩니다.">
              <button type="button" className="go" onClick={goCreate}>
                새 훈련 보내기
              </button>
            </DrillState>
          )}
        </main>
      </Drill>
    );
  }

  return (
    <Drill className="s-results" themeColor="#FFFFFF">
      <main className="page">
        <DrillBar backHref="/me">
          <h1 className="h3">보낸 훈련</h1>
        </DrillBar>
        <div className="wrap hd">
          <p className="sub">결과는 요약만 보여요. 대화 내용 전문은 본인만 볼 수 있어요.</p>
        </div>
        <div className="wrap list">
          {deleteError && (
            <p role="alert" className="err">
              <span>{deleteError}</span>
            </p>
          )}
          {items.map((item) => {
            const badge = resolveStatusBadge(item.statusLabel);
            const [title, ...details] = splitLabel(item.statusLabel);
            const held = item.source.resultSharingConsented && item.source.resultSummary?.outcome === "held" && badge.text === "완료";
            const when = item.source.createdAt ? `${monthDay(item.source.createdAt, now)} ${timeOfDay(item.source.createdAt)}` : item.dateLabel;
            const openerId = `challenge-delete-${item.challengeId}`;
            return (
              <article key={item.challengeId} className="it">
                {/* 상태는 색만이 아니라 표지판의 글로도 구분한다(UX-020 Accessibility). */}
                <span className={`plate ${PLATE[badge.variant]}`}>{badge.text}</span>
                <h2 className={held ? "kept" : undefined}>{title}</h2>
                <p className="meta">
                  {when}
                  <br />
                  {sentKind(item.source)} · 보낸 이름 {item.displayName}
                </p>
                {details.length > 0 && (
                  <ul>
                    {details.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  id={openerId}
                  className="txt"
                  onClick={() => setAskId(item.challengeId)}
                  disabled={deletingId === item.challengeId}
                  aria-label={deletingId === item.challengeId ? undefined : `${when}에 보낸 훈련 삭제`}
                >
                  {deletingId === item.challengeId ? "삭제하는 중..." : "삭제"}
                </button>
                {askId === item.challengeId && (
                  <AskInline
                    text="이 챌린지를 삭제하시겠어요? 복제 음성도 함께 폐기되며 되돌릴 수 없습니다."
                    yes="삭제하기"
                    openerId={openerId}
                    onYes={() => void handleDelete(item.challengeId)}
                    onNo={() => setAskId(null)}
                  />
                )}
              </article>
            );
          })}
          <p className="after">만료된 챌린지는 링크가 비활성화되고 기록이 30일 후 삭제됩니다.</p>
        </div>
        <div className="foot">
          <div className="wrap">
            <button type="button" className="go" onClick={goCreate}>
              새 훈련 보내기
            </button>
          </div>
        </div>
      </main>
    </Drill>
  );
}
