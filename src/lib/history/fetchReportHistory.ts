// 본인 리포트 히스토리 조회 (Track B, T15, UX-012, AC-016).
// Database.md §Indexes가 `reports` uid+createdAt desc 복합 인덱스를 이미 요구하고 있고,
// firestore.rules의 reports read 규칙(`resource.data.uid == request.auth.uid`)이 본인 데이터만
// 허용하므로, generateReport.ts와 달리 콜러블 없이 클라 Firestore SDK로 직접 read한다
// (consent/index.ts의 hasGrantedConsent와 동일한 "본인 귀속 read는 직접" 판단).
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { scenarios } from "@/content/scenarios";
import type { ArchiveChannel, ArchiveMomentSource, ArchiveReportSource } from "@/lib/archive";
import { withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { readReplayCallLegs } from "@/lib/replay/replayCaller";
import { readTitleOverride } from "@/lib/report/routeSummaryCopy";
import type { ReportHistorySource } from "./mapHistoryItems";

/** `max` — 최근 몇 건만. 없으면 전부(리포트 문서가 통째로 오므로 기록이 많으면 수 초 걸린다). */
export async function fetchReportHistory(uid: string, max?: number): Promise<(ReportHistorySource & ArchiveReportSource)[]> {
  const historyQuery = query(
    collection(db, "reports"),
    where("uid", "==", uid),
    orderBy("createdAt", "desc"),
    ...(max ? [limit(max)] : []),
  );
  const snapshot = await getDocs(historyQuery);
  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
    const scenarioId = (data.scenarioId as string | undefined) ?? null;
    const scenario = scenarioId ? scenarios[scenarioId] : undefined;
    const titleOverride = readTitleOverride(data.titleOverride);
    return {
      reportId: (data.reportId as string | undefined) ?? docSnap.id,
      sessionId: data.sessionId as string,
      wasDeceived: Boolean(data.wasDeceived),
      createdAt,
      // T186 — 챌린지 체험 리포트 제외는 mapReportsToHistoryItems가 한다(fetchArchivePage.ts와 같은 형태).
      challengeId: (data.challengeId as string | undefined) ?? null,
      // UX D-178 — 목록이 "누가 걸었나"를 말한다. 이름은 리포트 머리와 같은 규칙(titleOverride 먼저), 없으면 null(지어내지 않는다).
      name: titleOverride ?? (scenario ? withoutSurface(withoutRepeat(scenario.title, scenario.fraudType)) : null),
      // 다통화 변형은 첫 통화의 번호가 시나리오 번호와 다를 수 있다 — 리포트에 남은 통화별 번호가 먼저다.
      callerLabel: readReplayCallLegs(data.callLegs)?.[0]?.callerLabel ?? scenario?.callerLabel ?? null,
      messenger: data.channel === "messenger",
      hungUpFirst: Boolean(data.participantHangup),
      // 방어 등급의 "다음에 연습할 것" — 실패 아카이브와 같은 묶음 함수(summarizeArchive)에 그대로 넘긴다.
      scenarioId,
      channel: (data.channel as ArchiveChannel | undefined) ?? null,
      titleOverride,
      deceivedMoments: Array.isArray(data.deceivedMoments) ? (data.deceivedMoments as ArchiveMomentSource[]) : [],
    };
  });
}
