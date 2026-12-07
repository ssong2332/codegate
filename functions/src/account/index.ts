// 계정 · 기록 삭제 콜러블(점검표 2026-12-07 U6). 흐름 판정은 deleteAccount.ts(판정표 AD) — 여기는 Firebase 배선만.
// 본인(request.auth.uid)의 데이터만 지운다 — uid를 요청으로 받지 않는다. 익명(챌린지 받는 사람)은 거부(클래스 D).
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { ensureFirebaseAdminApp } from "../firebaseAdmin";
import { denyAnonymous } from "../shared/anonymousGate";
import { GSV_TOKEN_KEY } from "../shared/config";
import { purgeChallenge } from "../challenge";
import { purgeVoiceProfile } from "../challenge/voiceProfiles";
import { purgeSession } from "../guardrails";
import { deleteUserData, readDeleteScope, type DeleteDeps, type DeleteResult } from "./deleteAccount";

ensureFirebaseAdminApp();

export type DeleteMyAccountRequest = { scope?: unknown; confirm?: unknown };
export type DeleteMyAccountResponse = DeleteResult;

// GSV_TOKEN_KEY — 세션 · 챌린지 폐기가 getVoiceProvider().deleteVoice를 거친다(voiceProfiles.ts와 같은 선언).
export const deleteMyAccount = onCall<DeleteMyAccountRequest, Promise<DeleteMyAccountResponse>>(
  { secrets: [GSV_TOKEN_KEY], timeoutSeconds: 540 },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    denyAnonymous(request.auth);
    const scope = readDeleteScope(request.data?.scope);
    if (!scope) throw new HttpsError("invalid-argument", "삭제 범위가 올바르지 않습니다.");
    // 되돌릴 수 없는 작업 — 화면의 확인 단계를 거치지 않은 호출을 막는다.
    if (request.data?.confirm !== true) throw new HttpsError("failed-precondition", "삭제 확인이 필요합니다.");
    const uid = request.auth.uid;
    const db = getFirestore();
    const bucket = getStorage().bucket();

    const deps: DeleteDeps = {
      listVoiceProfileIds: async (u) => (await db.collection("users").doc(u).collection("voices").get()).docs.map((d) => d.id),
      purgeVoiceProfile,
      listChallenges: async (u) =>
        (await db.collection("challenges").where("creatorUid", "==", u).get()).docs.map((d) => ({
          id: d.id,
          voiceId: d.get("voiceId") as string | undefined,
        })),
      purgeChallenge,
      deleteChallengeDoc: (id) => db.recursiveDelete(db.collection("challenges").doc(id)),
      listSessions: async (u) =>
        (await db.collection("sessions").where("uid", "==", u).get()).docs.map((d) => ({
          id: d.id,
          voiceId: d.get("voiceId") as string | undefined,
        })),
      purgeSession,
      deleteSessionTree: (id) => db.recursiveDelete(db.collection("sessions").doc(id)),
      listReportIds: async (u) => (await db.collection("reports").where("uid", "==", u).get()).docs.map((d) => d.id),
      deleteReportTree: (id) => db.recursiveDelete(db.collection("reports").doc(id)),
      deleteStoragePrefix: (prefix) => bucket.deleteFiles({ prefix, force: true }),
      deleteDeletionLogs: async (u) => {
        const logs = await db.collection("deletionLogs").where("uid", "==", u).get();
        await Promise.all(logs.docs.map((d) => d.ref.delete()));
      },
      deleteUserTree: (u) => db.recursiveDelete(db.collection("users").doc(u)),
      deleteAuthUser: (u) => getAuth().deleteUser(u),
    };

    const result = await deleteUserData(uid, scope, deps);
    // 로그는 범위 · 건수 · 실패 단계 이름뿐(uid · 본문 없음).
    logger.info("deleteMyAccount", { scope, counts: result.counts, failed: result.failed, accountDeleted: result.accountDeleted });
    return result;
  },
);
