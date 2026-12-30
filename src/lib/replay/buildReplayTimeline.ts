// 리플레이 해설(UX-018, T33, AC-038) 타임라인 병합 — 순수 함수. Firestore SDK 타입에 의존하지
// 않아 node:test로 검증한다(functions/src/report/analyzeConversation.ts·
// src/lib/history/mapHistoryItems.ts와 동일한 "부수효과와 로직 분리" 관례).
//
// ⚠️ 이 함수는 새로운 "속았는지" 판정 로직을 도입하지 않는다(신규 분석 로직 금지, AC-038·
// UX.md UX-018 Architect Handoff "신규 분석 파이프라인을 도입하지 않는다"). 이미 T9
// (analyzeConversation)가 서버에서 계산해 reports/{sessionId}에 저장해 둔 deceivedMoments를
// turnIndex 기준으로 각 대화 메시지에 매칭시키는 표시용 병합(join)만 수행한다.
//
// T89(§15.1.5 (4)) — 통화 중 문자 이벤트도 같은 타임라인에 병합한다. **병합 축은 시계가 아니라
// 턴 앵커**이며(§15.6 G15), 문자는 언제나 같은 앵커의 메시지 **뒤**에 놓이고 메시지끼리의 상대
// 순서는 불변이다(문자가 0건이면 결과가 도입 전과 완전히 동일 — 회귀 테스트로 고정).

export type ReplayMessageSource = {
  id: string;
  role: "scammer" | "user";
  textMasked: string;
  turnIndex: number;
  channel?: "voice" | "messenger";
  /**
   * §55 D3 — 참가자에게 **도달하지 않은** 문서(부재 = 도달함, 무백필). 오늘 이 값이 붙는 것은
   * Gemini Live 세션의 오프닝 1건뿐이다. 리플레이는 **들린 적 없는 문장을 첫 말풍선으로 그리면
   * 안 된다.**
   */
  notSpoken?: true;
  /** §130(UX D-161 (10)) — 참가자가 사진을 보낸 턴(서버 문서 `photo: true` · 부재 = 글 턴). 되짚어보기는 사진 칸으로 그린다. */
  photo?: true;
  /** Edge 재시험 19 ② — 다통화 변형의 통화 번호(서버 문서 `legIndex` · 부재 = 다통화 아님 · 옛 문서). 발신 표시만 고른다(`replayCaller.ts`). */
  legIndex?: number;
};

export type ReplayDeceivedMomentSource = {
  turnIndex: number;
  timeLabel: string;
  tactic: string;
  correctAction: string;
  /** T129 (b)(Architecture §98) — 모의 화면 승격 순간에만. 화면 주석 판정 키(`resolveMockScreenCopy`)로만 쓴다. */
  landingId?: string;
};

/** `reports/{rid}.smsTimeline[]`의 클라 표현(읽기 전용, 표시 전용). 서버가 이미 **최종 표시
 * 순서로 정렬해** 내려주므로 화면·이 함수는 순서를 다시 해석하지 않는다(§15.1.5 (6)). */
export type ReplaySmsSource = {
  smsId: string;
  kind: "account" | "link" | "otp";
  senderLabel: string;
  body: string;
  linkDisplayText?: string;
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  // §129.8 — 이벤트별 실제 시각(부재 = 옛 리포트).
  // `anchorTurnIndex` — 문자가 온 뒤 나중에 한 일(열어 봄 · 링크 누름)이 놓일 자리(부재 = 문자 아래 · 옛 리포트).
  events: { event: string; what: string; correctAction?: string; timeLabel?: string; anchorTurnIndex?: number }[];
};

export type ReplayTimelineMessageItem = ReplayMessageSource & {
  kind: "message";
  annotation: ReplayDeceivedMomentSource | null;
};

/** 모의 화면에서 한 일(이체 · 설치 …)로 속은 순간 — 말이 아니라 행동이라 제 시각 자리에 따로 선다. */
export type ReplayTimelineMomentItem = {
  kind: "moment";
  id: string;
  /** 되감기가 쓰는 원래 앵커(그 화면을 권한 사기범 말). 놓인 자리와 다를 수 있다. */
  turnIndex: number;
  annotation: ReplayDeceivedMomentSource;
};

export type ReplayTimelineSmsItem = {
  kind: "sms";
  /** React key 전용. 메시지 id와 충돌하지 않도록 접두사를 붙인다. */
  id: string;
  /** 정렬·배치에 쓰는 값 = 서버가 해결한 `anchorTurnIndex`(이 turnIndex의 메시지 '뒤'에 놓인다). */
  turnIndex: number;
  /** `events`는 이 자리에 그릴 것만 담는다(합치면 서버가 준 전부). */
  sms: ReplaySmsSource;
  /** 문자가 온 뒤의 일 — 문자 말풍선을 다시 그리지 않고 카드만 놓는다. */
  followUp?: true;
};

/** `reports/{rid}.verifyTimeline[]`의 클라 표현(읽기 전용, 표시 전용) — T83, §16.3.5. */
export type ReplayVerifySource = {
  offerId: string;
  deskLabel: string;
  /**
   * **표시 텍스트 전용**. 링크·복사·재발신 컨트롤로 렌더하지 않는다(AC-019).
   * ⭐ T110(§22.3) — 옵셔널. 호 전환 모델의 **신규 리포트에는 없고** 과거 리포트에만 있다.
   * 화면은 **값이 있을 때만** 그린다(무백필 — 그때 실제로 본 것을 정직하게 보여준다).
   */
  displayNumber?: string;
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  reconnectTimeLabel?: string;
  outcome: "offered_not_placed" | "placed_not_complied" | "placed_and_complied";
  events: { event: string; what: string; correctAction?: string }[];
};

export type ReplayTimelineVerifyItem = {
  kind: "verify";
  id: string;
  turnIndex: number;
  verify: ReplayVerifySource;
};

/**
 * ⭐ **§38.6 S2** — *"상대가 통화를 넘겼다"* 를 말해도 되는 항목인가. **화면이 새로 판정하지 않고
 * 서버 스냅샷이 실어 보낸 이벤트를 그대로 읽는다**(§16.3.5 원칙).
 *
 * ⚠️ **`outcome`만으로 갈라선 안 된다.** §38.6 S3 이후 한 문서가 **오퍼 항목 + 전환 항목** 두 건으로
 * 갈라지는데 `outcome`은 **두 항목이 공유**한다 ⇒ `outcome`으로 분기하면 **오퍼 항목까지** 전환을
 * 단언한다. 그 항목이 실제로 서술하는 사실은 자기가 들고 있는 이벤트가 정본이다.
 *
 * ⚠️ **하위호환(무백필)**: S3 이전에 생성된 과거 리포트는 한 항목에 이벤트 2건이 함께 들어 있다 —
 * 그 경우에도 `verify_reconnected`가 있으므로 종전과 **같은 문면**이 나온다.
 */
export function hasVerifyTransfer(verify: ReplayVerifySource): boolean {
  return verify.events.some((event) => event.event === "verify_reconnected");
}

/** `reports/{rid}.mockScreenTimeline[]`의 클라 표현(읽기 전용, 표시 전용) — T84, §15.9.5 e-4.
 *  ⚠️ 화면 콘텐츠 원문·`fakeLandingId` 재진입 컨트롤에 해당하는 값이 **타입에 없다** — 사후 화면이
 *  목업을 재구성하거나 다시 열 수 없다(§15.6 G19 동형 취지). */
export type ReplayMockScreenSource = {
  landingId: string;
  kind: "credential-form" | "app-install";
  anchorTurnIndex: number;
  anchorResolved: boolean;
  timeLabel?: string;
  /** true면 같은 순간이 `deceivedMoments`에도 있다 — 교육 문구는 그쪽 주석이 전담한다. */
  consented: boolean;
  /** 2026-11-24(browser-c N4) — 서버 스냅샷에 이미 있는 화면 사실(`mockScreenTimeline.ts`). 부재 = 옛 리포트(종전 문구). */
  bankTransfer?: boolean;
  submitted?: boolean;
  amountComparison?: "less" | "equal" | "more";
};

export type ReplayTimelineMockScreenItem = {
  kind: "mockScreen";
  id: string;
  turnIndex: number;
  mockScreen: ReplayMockScreenSource;
};

export type ReplayTimelineItem =
  | ReplayTimelineMessageItem
  | ReplayTimelineMomentItem
  | ReplayTimelineSmsItem
  | ReplayTimelineVerifyItem
  | ReplayTimelineMockScreenItem;

/** messages를 turnIndex 오름차순으로 정렬하고, deceivedMoments 중 같은 turnIndex를 가진 항목을
 * annotation으로 매칭시킨다(§13.1 "turnIndex는 채널을 넘어 단조 증가" — 교차채널 세션도 하나의
 * 시간축으로 자연 병합된다, 별도 채널 병합 로직 불필요). 문자 이벤트(T89)는 같은 축에 얹되
 * **주석 매칭 대상이 아니다**(§15.6 G17 — turnIndex 하나로 Map을 조회하면 앵커 메시지와 값이 같아
 * 같은 주석 카드가 두 번 렌더된다). */
export function buildReplayTimeline(
  messages: readonly ReplayMessageSource[],
  deceivedMoments: readonly ReplayDeceivedMomentSource[],
  smsTimeline: readonly ReplaySmsSource[] = [],
  verifyTimeline: readonly ReplayVerifySource[] = [],
  mockScreenTimeline: readonly ReplayMockScreenSource[] = [],
  /** 메시지 id → 대화 시작부터의 초. 비어 있으면(옛 문서) 모의 화면의 일도 앵커 자리에 남는다. */
  messageSeconds: ReadonlyMap<string, number> = new Map(),
): ReplayTimelineItem[] {
  // ⭐ §55 D3 — 낭독되지 않은 문서는 타임라인에 넣지 않는다. ⛔ **문자·확인·모의화면 항목의
  // `anchorTurnIndex`는 손대지 않는다**(G350) — 앵커는 서버가 문서 **개수**로 계산한 값이고, 그
  // 행은 지워지지도 재인덱싱되지도 않았다(G348). 즉 이 필터는 **표시에서 한 행을 빼는 것뿐**이며
  // 카드 위치는 한 칸도 밀리지 않는다.
  const visibleMessages = messages.filter((message) => !message.notSpoken);
  // 모의 화면의 앵커는 그 화면을 권한 말이라, 한참 뒤에 한 일이 그 말에 붙으면 사이의 대화보다 먼저 나온다
  // (2026-12-27 실통화: 2:55 이체가 1:31 말에 붙어 1:49 · 2:44보다 앞). 그 시각까지 오간 마지막 말 뒤에 놓는다.
  // null = 시각을 모른다 → 앵커 자리 그대로.
  const seatOf = (anchorTurnIndex: number, timeLabel: string | undefined): number | null => {
    const seconds = Number.parseInt(timeLabel ?? "", 10); // 서버 표기 "N초 시점" — 다른 꼴이면 NaN이라 아래가 모두 거짓이다.
    const before = visibleMessages.filter(
      (message) => message.turnIndex >= anchorTurnIndex && (messageSeconds.get(message.id) ?? Infinity) <= seconds,
    );
    return before.length > 0 ? Math.max(...before.map((message) => message.turnIndex)) : null;
  };
  const seated = deceivedMoments.flatMap((moment, seq) => {
    const seat = moment.landingId === undefined ? null : seatOf(moment.turnIndex, moment.timeLabel);
    return seat === null ? [] : [{ moment, seat, seq }];
  });
  const momentsByTurn = new Map(
    deceivedMoments.filter((moment) => !seated.some((s) => s.moment === moment)).map((moment) => [moment.turnIndex, moment]),
  );
  // 정렬 키 = (turnIndex | anchorTurnIndex, kindRank, seq). 메시지는 rank 0, 문자는 rank 1,
  // 확인 항목은 rank 2라(§16.3.5) 같은 앵커에서 **항상 메시지 뒤**에 온다. seq는 서버가 준 배열
  // 순서를 그대로 보존한다. 문자·확인이 모두 0건이면 결과가 도입 전과 완전히 동일하다.
  const keyed: { sortKey: [number, number, number]; item: ReplayTimelineItem }[] = [
    ...visibleMessages.map((message, seq) => ({
      sortKey: [message.turnIndex, 0, seq] as [number, number, number],
      item: {
        ...message,
        kind: "message" as const,
        annotation: momentsByTurn.get(message.turnIndex) ?? null,
      },
    })),
    ...smsTimeline.map((sms, seq) => ({
      sortKey: [sms.anchorTurnIndex, 1, seq] as [number, number, number],
      item: {
        kind: "sms" as const,
        id: `sms-${sms.smsId}`,
        turnIndex: sms.anchorTurnIndex,
        sms: { ...sms, events: sms.events.filter((event) => event.anchorTurnIndex === undefined) },
      },
    })),
    // 나중에 열어 본 일 · 링크를 누른 일은 제 시각 자리로 나눠 놓는다(문자 도착 카드 뒤 순서).
    ...smsTimeline.flatMap((sms) =>
      sms.events.flatMap((event) =>
        event.anchorTurnIndex === undefined
          ? []
          : [
              {
                sortKey: [event.anchorTurnIndex, 1, smsTimeline.length] as [number, number, number],
                item: {
                  kind: "sms" as const,
                  id: `sms-${sms.smsId}-${event.event}`,
                  turnIndex: event.anchorTurnIndex,
                  sms: { ...sms, events: [event] },
                  followUp: true as const,
                },
              },
            ],
      ),
    ),
    ...verifyTimeline.map((verify, seq) => ({
      sortKey: [verify.anchorTurnIndex, 2, seq] as [number, number, number],
      item: {
        kind: "verify" as const,
        // ⭐ §38.6 S3 — 한 문서가 **오퍼 항목 + 전환 항목**으로 갈라지므로 `offerId`만으로는 id가
        // 중복된다(React key 충돌). 배열 순서(`seq`)를 붙여 유일하게 만든다 — 순서는 서버가 준
        // 그대로이므로 G182(오퍼 → 전환)도 함께 보존된다.
        id: `verify-${verify.offerId}-${seq}`,
        turnIndex: verify.anchorTurnIndex,
        verify,
      },
    })),
    // rank 2.5 — 모의 화면 항목 바로 앞(그 항목의 문구가 "위"의 대처 방법을 가리킨다).
    ...seated.map(({ moment, seat, seq }) => ({
      sortKey: [seat, 2.5, seq] as [number, number, number],
      item: { kind: "moment" as const, id: `moment-${moment.landingId}-${seq}`, turnIndex: moment.turnIndex, annotation: moment },
    })),
    // T84 — 모의 화면은 rank 3이라 같은 앵커에서 **항상 메시지 뒤**에 온다(§15.9.5 e-2 (5)는
    // rank 2라고 적었지만 T79가 이미 2를 썼다 — 의도는 그대로, 번호만 3). 모의 화면 항목도
    // **주석 매칭 대상이 아니다**(§15.6 G17 — 앵커가 사기범 메시지라 turnIndex가 같아 Map으로
    // 조회하면 같은 주석 카드가 두 번 렌더된다).
    ...mockScreenTimeline.map((mockScreen, seq) => ({
      sortKey: [seatOf(mockScreen.anchorTurnIndex, mockScreen.timeLabel) ?? mockScreen.anchorTurnIndex, 3, seq] as [number, number, number],
      item: {
        kind: "mockScreen" as const,
        id: `mock-${mockScreen.landingId}`,
        turnIndex: mockScreen.anchorTurnIndex,
        mockScreen,
      },
    })),
  ];
  keyed.sort(
    (a, b) =>
      a.sortKey[0] - b.sortKey[0] || a.sortKey[1] - b.sortKey[1] || a.sortKey[2] - b.sortKey[2],
  );
  return keyed.map((entry) => entry.item);
}

/** 속은 순간이 달린 항목만 **놓인 순서대로** 추출 — 스텝 내비게이션("다음/이전 신호로 점프", P-13)이 이동할 대상이다.
 *
 * ⚠️ **문자·확인·모의 화면 항목을 절대 포함하지 않는다**(§15.6 G16 / §16.3.5) — 개수가 `deceivedMoments`와 같다는 전제로
 * 되감기 진입 조건(`resolveRewindEntry({ deceivedMomentCount })`)에 쓰인다. 섞으면 속은 순간 0건 세션에 되감기 진입점이 떠
 * AC-062가 깨진다(T70/T74 동반 파손).
 * ⚠️ 이 목록의 **순서**는 `deceivedMoments`와 다를 수 있다(모의 화면의 순간은 제 시각 자리) — 딥링크(`?moment=`)의 번호는
 * 언제나 `deceivedMoments`에서 찾는다. */
export function getAnnotatedItems(timeline: readonly ReplayTimelineItem[]) {
  return timeline.flatMap((item) =>
    (item.kind === "message" || item.kind === "moment") && item.annotation !== null
      ? [{ turnIndex: item.turnIndex, annotation: item.annotation }]
      : [],
  );
}

export function getAnnotatedTurnIndexes(timeline: readonly ReplayTimelineItem[]): number[] {
  return getAnnotatedItems(timeline).map((item) => item.turnIndex);
}

/** 문자 카드 왼쪽 시각 = 도착 사건의 실제 시각(본문 "N초 시점"과 같은 값). 옛 리포트(사건 시각 없음)는 앵커 말의 시각. */
export function smsCardTimeLabel(sms: { timeLabel?: string; events: readonly { event: string; timeLabel?: string }[] }): string | undefined {
  return sms.events.find((event) => event.event === "sms_received")?.timeLabel ?? sms.timeLabel;
}
