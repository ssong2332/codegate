// 통화 자막을 소리에 맞춘다 — 합성 문장은 그 소리가 예약된 재생 시각에 보이고, 대답 안에서 문장이 늘어난다. 표시 전용(저장 전사 · 판정은 턴 끝 그대로).
// 값 import 0 — 루트 시험이 Node 타입 지우기로 이 파일을 직접 읽는다.
export function createCaptionPacer(deps: { show: (text: string) => void }) {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let shown = "";
  // 앞 대답의 소리가 남은 채 새 대답이 시작될 수 있어 문장마다 대답 번호를 잡는다.
  let reply = 0;
  let shownReply = -1;
  const cancel = () => {
    timers.forEach(clearTimeout);
    timers.clear();
  };
  return {
    /** 새 사기범 대답 — 다음에 보이는 문장부터 새로 쌓는다. */
    replyStarted() {
      reply++;
    },
    /** Live 자체 음성 — 조각이 낱말 중간에서 갈려 누적 글을 통째로 바꿔 보인다. `delaySec` 뒤에 소리가 나는 지점까지. */
    upTo(text: string, delaySec: number) {
      const id = reply;
      const timer = setTimeout(
        () => {
          timers.delete(timer);
          shown = text;
          shownReply = id;
          deps.show(shown);
        },
        Math.max(0, delaySec) * 1000,
      );
      timers.add(timer);
    },
    /** `delaySec` 뒤에 소리가 나는 문장. */
    at(text: string, delaySec: number) {
      const id = reply;
      const timer = setTimeout(
        () => {
          timers.delete(timer);
          shown = shownReply === id ? `${shown} ${text}` : text;
          shownReply = id;
          deps.show(shown);
        },
        Math.max(0, delaySec) * 1000,
      );
      timers.add(timer);
    },
    /** 예약 재생이 멈췄다 — 아직 소리 안 난 문장은 보이지 않는다. */
    cancel,
    /** 대답을 저장에서도 버린다 — 이 대답에서 보인 자막을 거둔다. */
    retract() {
      cancel();
      if (shownReply !== reply) return;
      shownReply = -1;
      deps.show("");
    },
  };
}
