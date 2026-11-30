// 버려진 active 세션 · 시작 안 한 created 사전 세션 정리(예약 함수 · 판정표 S · C) — 판정은 `staleSweep.ts` 판정표 하나. 이 파일은 쿼리 + 트랜잭션 배선만 한다
// (`challenge/index.ts` `purgeExpiredChallenges`와 같은 "순수 판정 + 얇은 onSchedule" 관례).
// ⛔ LLM · 음성 · 리포트 모듈 import 0 — 시크릿 선언 0(§41 시크릿 폐포 · G212). 정리는 `ended` 쓰기가 유발하는 `onSessionEnded`가 한다.
// ⛔ 리포트를 만들지 않는다 — `endSession` · sendMessage 한도 종료는 `triggerReportGeneration`을 부르지만 이 경로는 부르지 않는다
//    (자동 생성 여부는 이번 변경 범위 밖 · 참가자가 리포트 화면을 열면 `generateReport`가 만든다).
// ⚠️ 쿼리 = `status ==` + `createdAt <=` + `orderBy(createdAt)` → 복합 색인 `sessions(status ASC, createdAt ASC)`(firestore.indexes.json).
//    배포 순서: `firebase deploy --only firestore:indexes` → 색인 READY 확인 → functions 배포.
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { onSchedule } from "firebase-functions/v2/scheduler";
import type { SessionDoc } from "../shared/types";
import {
  judgeStalePresession,
  judgeStaleSession,
  STALE_SESSION_END_REASON,
  STALE_SESSION_SWEEP_LIMIT,
  staleSessionCreatedBeforeMs,
  stalePresessionCreatedBeforeMs,
} from "./staleSweep";

type Judge = (data: Partial<SessionDoc>, updateTimeMs: number | undefined, nowMs: number) => boolean;

const judgeActive: Judge = (data, _updateTimeMs, nowMs) =>
  judgeStaleSession(
    {
      status: data.status,
      createdAtMs: data.createdAt?.toMillis(),
      answeredAtMs: data.answeredAt?.toMillis(),
      maxSessionMs: data.maxSessionMs,
    },
    nowMs,
  ).action === "end";

// 판정표 C — 사전 세션은 다시 녹음하면 createdAt이 그대로라 문서 updateTime을 기점에 함께 쓴다.
const judgePresession: Judge = (data, updateTimeMs, nowMs) =>
  judgeStalePresession(
    { status: data.status, uid: data.uid, createdAtMs: data.createdAt?.toMillis(), updateTimeMs },
    nowMs,
  ).action === "end";

/** 한 상태의 후보를 읽어 트랜잭션 재판정 뒤 ended로 쓴다. 반환 = [후보 수, 종료 수]. */
async function sweep(status: "active" | "created", createdBeforeMs: number, judge: Judge): Promise<[number, number]> {
  const db = getFirestore();
  const candidates = await db
    .collection("sessions")
    .where("status", "==", status)
    .where("createdAt", "<=", Timestamp.fromMillis(createdBeforeMs))
    .orderBy("createdAt", "asc")
    .limit(STALE_SESSION_SWEEP_LIMIT)
    .get();

  let ended = 0;
  for (const doc of candidates.docs) {
    try {
      // 트랜잭션 안에서 다시 읽고 판정한다 — 그 사이 끝났거나(S1 · C1) 기점이 바뀐(S3 · C3) 세션은 쓰지 않는다.
      const didEnd = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        const data = fresh.data() as Partial<SessionDoc> | undefined;
        if (!data) return false;
        if (!judge(data, fresh.updateTime?.toMillis(), Date.now())) return false;
        tx.update(doc.ref, {
          status: "ended",
          endReason: STALE_SESSION_END_REASON,
          endedAt: Timestamp.now(),
        } satisfies Partial<SessionDoc>);
        return true;
      });
      if (didEnd) ended += 1;
    } catch (err) {
      // 한 세션 실패가 나머지를 막지 않는다 — 다음 실행에서 여전히 같은 상태면 다시 잡힌다.
      logger.error("endStaleSessions: 종료 중 예외", { sessionId: doc.id, status, err });
    }
  }
  return [candidates.size, ended];
}

export const endStaleSessions = onSchedule("every 60 minutes", async () => {
  const nowMs = Date.now();
  const [candidates, ended] = await sweep("active", staleSessionCreatedBeforeMs(nowMs), judgeActive);
  const [presessionCandidates, presessionsEnded] = await sweep(
    "created",
    stalePresessionCreatedBeforeMs(nowMs),
    judgePresession,
  );
  logger.info("endStaleSessions: 실행 완료", { candidates, ended, presessionCandidates, presessionsEnded });
});
