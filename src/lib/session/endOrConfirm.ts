// 2026-12-30 — 종료 요청이 실패로 보여도(응답이 70초를 넘김 · 연결 끊김) 서버는 이미 세션을 끝냈을 수 있다.
// 그때 오류 화면 대신 종료 완료로 넘긴다. 확인이 안 되면 원래 오류를 그대로 던진다(재시도 버튼).
// ⛔ 순수 모듈 — React · Firebase import 0(루트 테스트 러너에서 그대로 돈다).
export async function endOrConfirm(end: () => Promise<unknown>, isEnded: () => Promise<boolean>): Promise<void> {
  try {
    await end();
  } catch (err) {
    if (!(await isEnded().catch(() => false))) throw err;
  }
}
