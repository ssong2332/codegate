import { callCallable } from "./callable";
import type { DeleteMyAccountRequest, DeleteMyAccountResponse } from "./types";

/** 점검표 U6 — 내 훈련 기록(records) 또는 계정까지(account) 삭제. 서버가 세션 수에 따라 오래 걸릴 수 있어 9분까지 기다린다. */
export async function deleteMyAccount(request: DeleteMyAccountRequest): Promise<DeleteMyAccountResponse> {
  return callCallable<DeleteMyAccountRequest, DeleteMyAccountResponse>("deleteMyAccount", request, 550_000);
}
