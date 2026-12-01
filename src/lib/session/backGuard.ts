// T-BACK1 — 훈련 중 뒤로가기 가드의 순수 판정(판정표 BK). 화면 배선은 `useBackGuard.ts` · 확인 창은 `LeaveTrainingDialog.tsx`.
//
// | 행 | 상황 | 동작 |
// |---|---|---|
// | BK1 | 겹친 화면(키패드 · 통화 중 채팅 · 은행 앱 · 문자함 · 확인 시트 …)이 열려 있음 | 뒤로가기 = 가장 위 화면 하나만 닫기 |
// | BK2 | 겹친 화면 없이 통화 중(다통화 레그 · 다이얼 화면 포함) | 확인 창 "훈련을 그만둘까요?" — 기본 [계속하기] · [끝내기] = 훈련 종료 버튼과 같은 경로 |
// | BK3 | 통화 전 준비 화면(스킨 선택 · 시작 안내 · 수신 벨) | 같은 확인 창(끝내기 = 훈련 종료 경로) |
// | BK4 | 새로고침 · 탭 닫기 | 브라우저 기본 경고(가드가 켜져 있는 동안만) |
// | BK5 | 결과로 나갈 때 | 가드 항목을 걷고 `replace`로 이동 — 뒤로가기가 끝난 통화 화면으로 돌아가지 않는다 |
// | BK6 | 메신저 피싱 진행 화면 | BK1 · BK2와 같은 규칙 |
// | BK7 | 확인 창이 이미 떠 있는데 또 뒤로가기 | 창을 닫고 계속(= 계속하기) |
// | BK8 | 통화가 이미 끝난 셸("통화가 종료되었습니다") | 확인 없이 결과로(= 그 셸의 "결과 확인하러 가기") |

export type BackAction = "close_layer" | "dismiss_confirm" | "proceed_to_result" | "confirm_leave";

export function decideBack(input: { layerCount: number; confirmOpen: boolean; callEnded: boolean }): BackAction {
  // BK7 — 확인 창이 맨 위다(겹친 화면보다 나중에 떴다).
  if (input.confirmOpen) return "dismiss_confirm";
  if (input.layerCount > 0) return "close_layer";
  if (input.callEnded) return "proceed_to_result";
  return "confirm_leave";
}

/** 가드가 history에 심는 표식(다른 코드가 이 값으로 가드 항목을 알아본다). */
export const BACK_GUARD_STATE_KEY = "__trainingBackGuard";

// 겹친 화면 레지스트리 — 열린 순서대로 쌓이고 가장 나중에 열린 것이 먼저 닫힌다(BK1). 모듈 하나가 한 탭의 유일한 스택이다
// (통화 화면 안에 겹친 대화방 안의 시트처럼 서로 다른 컴포넌트의 겹침도 한 스택에 쌓인다).
const layers: Array<{ close: () => void }> = [];

export function registerBackLayer(close: () => void): () => void {
  const layer = { close };
  layers.push(layer);
  return () => {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
  };
}

export function backLayerCount(): number {
  return layers.length;
}

/** 가장 위 겹친 화면을 닫는다. 닫을 것이 없으면 false. (닫기 핸들러가 상태를 바꾸면 그 화면의 effect cleanup이 등록을 지운다.) */
export function closeTopBackLayer(): boolean {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/** 테스트 전용 — 스택 비우기. */
export function resetBackLayersForTest(): void {
  layers.length = 0;
}
