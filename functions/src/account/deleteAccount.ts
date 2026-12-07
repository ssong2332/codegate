// 계정 · 기록 삭제 순수 흐름(점검표 2026-12-07 U6 · 방침 5항). 부수효과는 전부 deps로 받는다 — 시험이 가짜 deps로 순서 · 중단을 본다.
//
// 판정표 AD(순서대로 · 한 단계라도 실패하면 그 뒤 "되돌릴 수 없는" 단계는 하지 않는다):
// | 행  | 단계                                                                 | scope=records | scope=account |
// | AD1 | 목소리 프로필 삭제(녹음 사본 · 그 목소리의 챌린지 폐기)                      | O | O |
// | AD2 | 내가 만든 챌린지 폐기(클론 삭제) 후 문서 삭제                              | O | O |
// | AD3 | 내 세션 폐기(Storage · 클론) 후 세션 문서 + 하위 컬렉션 삭제                | O | O |
// | AD4 | 내 리포트 문서 + 하위(다시 해 보기 답변) 삭제                             | O | O |
// | AD5 | 내 Storage 경로(`users/{uid}/`) 남은 파일 삭제                          | O | O |
// | AD6 | 이 사용자의 폐기 로그(deletionLogs) 삭제                                | O | O |
// | AD7 | `users/{uid}` 문서 + 하위(동의 · 사용량 · 한도) 삭제 · Auth 계정 삭제         | — | O (AD1 ~ AD6 전부 성공일 때만) |
// records는 계정(로그인 · 동의 기록 · 연령 확인)을 남기고 훈련 기록만 지운다.

export type DeleteScope = "records" | "account";
export type SessionRef = { id: string; voiceId?: string };
export type ChallengeRef = { id: string; voiceId?: string };

export type DeleteDeps = {
  listVoiceProfileIds(uid: string): Promise<string[]>;
  purgeVoiceProfile(uid: string, profileId: string): Promise<unknown>;
  listChallenges(uid: string): Promise<ChallengeRef[]>;
  purgeChallenge(id: string, uid: string, voiceId: string | undefined): Promise<unknown>;
  deleteChallengeDoc(id: string): Promise<unknown>;
  listSessions(uid: string): Promise<SessionRef[]>;
  purgeSession(id: string, uid: string, voiceId: string | undefined): Promise<unknown>;
  deleteSessionTree(id: string): Promise<unknown>;
  listReportIds(uid: string): Promise<string[]>;
  deleteReportTree(id: string): Promise<unknown>;
  deleteStoragePrefix(prefix: string): Promise<unknown>;
  deleteDeletionLogs(uid: string): Promise<unknown>;
  deleteUserTree(uid: string): Promise<unknown>;
  deleteAuthUser(uid: string): Promise<unknown>;
};

export type DeleteResult = {
  ok: boolean;
  scope: DeleteScope;
  counts: { voiceProfiles: number; challenges: number; sessions: number; reports: number };
  /** 실패한 단계 이름(본문 · 개인정보 없음). 비어 있으면 ok. */
  failed: string[];
  accountDeleted: boolean;
};

export function readDeleteScope(raw: unknown): DeleteScope | null {
  return raw === "records" || raw === "account" ? raw : null;
}

export async function deleteUserData(uid: string, scope: DeleteScope, deps: DeleteDeps): Promise<DeleteResult> {
  const counts = { voiceProfiles: 0, challenges: 0, sessions: 0, reports: 0 };
  const failed: string[] = [];
  const step = async (name: string, fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch {
      failed.push(name);
      return false;
    }
  };

  // AD1
  for (const id of await deps.listVoiceProfileIds(uid)) {
    if (await step("voiceProfile", () => deps.purgeVoiceProfile(uid, id))) counts.voiceProfiles += 1;
  }
  // AD2 — 폐기(클론 삭제)가 실패하면 문서를 남겨 다시 시도할 수 있게 한다.
  for (const c of await deps.listChallenges(uid)) {
    const ok = await step("challenge", async () => {
      await deps.purgeChallenge(c.id, uid, c.voiceId);
      await deps.deleteChallengeDoc(c.id);
    });
    if (ok) counts.challenges += 1;
  }
  // AD3
  for (const s of await deps.listSessions(uid)) {
    const ok = await step("session", async () => {
      await deps.purgeSession(s.id, uid, s.voiceId);
      await deps.deleteSessionTree(s.id);
    });
    if (ok) counts.sessions += 1;
  }
  // AD4
  for (const id of await deps.listReportIds(uid)) {
    if (await step("report", () => deps.deleteReportTree(id))) counts.reports += 1;
  }
  // AD5 · AD6 — 폐기 로그는 위 단계가 만든 것까지 지워야 하므로 마지막에.
  await step("storage", () => deps.deleteStoragePrefix(`users/${uid}/`));
  await step("deletionLogs", () => deps.deleteDeletionLogs(uid));

  // AD7 — 데이터가 하나라도 남았으면 계정을 지우지 않는다(재시도할 수 있게 · 남은 기록을 가리키는 주체가 사라지지 않게).
  let accountDeleted = false;
  if (scope === "account" && failed.length === 0) {
    const a = await step("userDoc", () => deps.deleteUserTree(uid));
    if (a && (await step("authUser", () => deps.deleteAuthUser(uid)))) accountDeleted = true;
  }
  return { ok: failed.length === 0, scope, counts, failed, accountDeleted };
}
