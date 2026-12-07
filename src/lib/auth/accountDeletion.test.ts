// 점검표 2026-12-07 U6 · 7 — 앱 안 기록 삭제 · 탈퇴 화면 배선, 이름 · 이메일 사본 저장 중단, 방침 문구 정합.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRIVACY_POLICY } from "../legal/legalContent.ts";

const read = (p: string) => readFileSync(p, "utf8");

test("/me에 삭제 영역이 있고 확인(체크) 없이는 삭제 버튼이 눌리지 않는다", () => {
  const s = read("src/app/me/page.tsx");
  assert.match(s, /title="기록 삭제 · 탈퇴"/);
  assert.match(s, /disabled=\{!wipeUnderstood \|\| wipePhase === "working"\}/);
  assert.match(s, /if \(!wipeUnderstood \|\| wipePhase === "working"\) return;/);
  assert.match(s, /deleteMyAccount\(\{ scope: wipeScope, confirm: true \}\)/);
  // 계정 삭제는 서버가 끝난 뒤(ok)에만 로그아웃으로 간다 — 실패면 남은 것을 이어서 지울 수 있게 화면에 남는다.
  assert.ok(s.indexOf("if (!result.ok)") < s.indexOf("signOut(auth)"));
});

test("클라 래퍼는 서버 콜러블 이름과 같고 오래 걸리는 호출 제한 시간을 둔다", () => {
  const w = read("src/lib/api/deleteAccount.ts");
  assert.match(w, /callCallable<DeleteMyAccountRequest, DeleteMyAccountResponse>\("deleteMyAccount", request, 550_000\)/);
  assert.match(read("functions/src/index.ts"), /export \{ deleteMyAccount \} from "\.\/account";/);
});

test("users 문서에 이름 · 이메일 사본을 새로 쓰지 않고 이전 사본은 로그인 때 지운다", () => {
  const s = read("src/lib/auth/userProfile.ts");
  assert.doesNotMatch(s, /displayName: user\.displayName|email: user\.email/);
  assert.match(s, /displayName: deleteField\(\), email: deleteField\(\)/);
});

test("방침이 앱 안 삭제 · 보관 기한 · 이름 · 이메일 비복사를 말한다", () => {
  const t = JSON.stringify(PRIVACY_POLICY);
  assert.match(t, /기록 삭제 · 탈퇴/);
  assert.match(t, /삭제할 때까지 보관/);
  assert.match(t, /훈련 기록 문서에는 따로 복사해 저장하지 않습니다/);
  assert.doesNotMatch(t, /탈퇴·기록 삭제 버튼이 없으므로/);
});
