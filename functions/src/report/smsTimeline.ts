// 통화 중 문자 이벤트 → 리포트 표시 전용 스냅샷 (T89, Architecture.md §15.1.5, AC-059).
//
// 부수효과 없는 순수 함수다(analyzeConversation.ts·tacticCategory.ts와 동일 관례) — Firestore
// 접근은 호출부(generateReportCore.ts)가 하고 여기서는 값 변환만 한다.
//
// ⚠️ 이 모듈이 **하지 않는 것**(리뷰 체크포인트):
//   - `wasDeceived`/`deceivedMoments`/`tacticsUsed`/`preventionAdvice`에 손대기 (§15.6 G22 —
//     문자 이벤트로 판정을 뒤집으면 AC-062/068/010/011이 연쇄로 흔들린다. **표시만 통합**)
//   - `arrivedAt` 등 시각으로 병합하기 (§15.6 G15 — 실시간 경로의 messages.createdAt은 통화 종료
//     시점 합성값이라 시간 병합 시 문자가 전부 대화 맨 앞에 몰린다. 병합 축은 **턴 앵커**다)
//   - `fakeLandingId`·`otpCode`·원시 타임스탬프를 스냅샷에 싣기 (§15.6 G19 — 사후 열람 화면에
//     가짜 랜딩 재진입 컨트롤·복사 가능 필드를 만들 수 있다)
import type { InCallSmsKind, SmsTimelineEntry, SmsTimelineEvent } from "../shared/types";
import type { LandingProgressStep } from "../scenarios/mockScreens";
// T123 — 승격 객체 조립은 **두 표면이 공유하는 단일 지점**이 소유한다(§31.6 G137). 여기서 다시
// 조립하면 표면마다 "속은 순간"의 문면 규칙이 조용히 갈라진다.
import { OTP_CORRECT_ACTION, type DeceivedMomentResult } from "./analyzeConversation";
import { buildLandingSubmitMoment } from "./mockScreenTimeline";
import { isVerbalTransferOnlyReply } from "./verbalTransferClaim";

/** `sessions/{sid}/inCallSms/{smsId}` 1건의 순수값 표현(Timestamp → ms). */
export type SmsTimelineSource = {
  smsId: string;
  kind: InCallSmsKind;
  senderLabel: string;
  body: string;
  linkDisplayText?: string;
  /** 부재 = T89 이전에 쓰인 기존 문서(무백필) → 앵커 미해결로 정직하게 표기한다. */
  anchorScammerTurn?: number;
  arrivedAtMs: number;
  openedAtMs?: number;
  linkTappedAtMs?: number;
  /**
   * T123/AC-080 — 이 문자가 연 가짜 랜딩의 폼을 **제출한 시각**(부재 = 제출 없음).
   * ⚠️ **승격 판정 입력 전용**이다. `deriveSmsEvents`는 이 값을 보지 않는다 — 표시 이벤트를
   * 함께 신설하면 같은 순간이 문자 항목과 순간 주석으로 **두 번 렌더**된다(§15.6 G17).
   */
  landingSubmittedAtMs?: number;
  /**
   * §101 — 여러 화면 사이트(`MockScreenItem.stepScreens`)의 이체 전 단계 버튼을 누른 시각(부재 = 누르지 않음). 위 제출 시각과 같이
   * **승격 판정 입력 전용**이다(표시 이벤트 0 — G17).
   */
  landingIdentityAtMs?: number;
  landingConvertedAtMs?: number;
  landingAmountAtMs?: number;
  /**
   * 2026-11-07 — 마지막 이체 화면 제출의 요구액 대비 비교(문서 `landingAmountComparison` · 부재 = 모름). 승격 순간에만 싣는다 — 스냅샷 항목에는 싣지 않는다(G17 · 두 번 렌더 금지).
   */
  landingAmountComparison?: "less" | "equal" | "more";
  /**
   * T123 — 제출된 랜딩의 카탈로그 조회 키.
   * ⛔ **승격 판정 입력으로만 쓰고 `SmsTimelineEntry`(리포트 스냅샷)에는 절대 싣지 않는다** —
   * §15.6 **G19**가 금지한 자리다(사후 열람 화면에 가짜 랜딩 재진입 컨트롤이 생긴다).
   */
  fakeLandingId?: string;
};

/** 앵커 해결에 필요한 최소 메시지 정보(analyzeConversation의 AnalysisMessage와 같은 모양). */
export type SmsTimelineMessage = {
  role: "scammer" | "user";
  turnIndex: number;
  createdAtMs: number;
  textMasked?: string;
};

/**
 * 이벤트 파생 규칙표(§15.1.5 (5)) — **저장 필드 추가 0건**. 문서에 이미 있는 값만 보고 계산한다.
 *
 * | # | 조건(위에서 첫 매치) | event |
 * |---|---|---|
 * | 1 | 문서 존재(항상)                  | `sms_received` |
 * | 2 | `kind==="otp"` && `openedAt` 존재 | `sms_otp_shown` |
 * | 3 | `openedAt` 존재(otp 아님)        | `sms_opened` |
 * | 4 | `linkTappedAt` 존재              | `sms_link_tapped` (가산) |
 *
 * 2·3은 상호배타, 4는 가산이다. `sms_otp_shown`은 신규 저장 이벤트가 아니라 **명시 필드 두 개의
 * 결합에서 나오는 파생 표기**라 `recordInCallSmsEvent`의 요청 enum이 무변경으로 남는다.
 * `sms_overlay_closed`는 기록하지 않는다(닫힘은 "무슨 일이 일어난 것"이 아니라 학습 가치가 없다).
 *
 * 문구는 Architecture.md §15.1.5 (5)의 참고 문구를 그대로 쓴다(확정 카피는 OQ-A1 — ux-design).
 */
/**
 * §129.8(사용자 결정 2026-10-24 — 에뮬 재점검 N3 "사건 시각을 실제 시각으로 표시") — `baseMs`(리포트 시각 기준 = 받은 시각 · `session/answeredAt.ts` 표 A)를
 * 받으면 각 이벤트에 **실제로 일어난 시각**(`arrivedAt` · `openedAt` · `linkTappedAt`)의 "N초 시점"을 싣는다(`timeLabel`). 부재 = 종전(이벤트 시각 0).
 * ⚠️ 위치(정렬 · 앵커 turnIndex)는 그대로 턴 앵커다(G15의 병합 축 무변경) — 바뀌는 것은 **표시 시각**뿐이다. 원시 타임스탬프는 싣지 않는다(G19 유지 — 라벨 문자열만).
 */
export function deriveSmsEvents(doc: SmsTimelineSource, baseMs?: number): SmsTimelineEvent[] {
  const at = (ms: number | undefined) => (baseMs === undefined || ms === undefined ? {} : { timeLabel: actualTimeLabel(ms, baseMs) });
  const events: SmsTimelineEvent[] = [
    { event: "sms_received", what: `${doc.senderLabel}에서 문자가 도착했습니다.`, ...at(doc.arrivedAtMs) },
  ];
  if (doc.openedAtMs !== undefined) {
    if (doc.kind === "otp") {
      events.push({
        event: "sms_otp_shown",
        what: "인증번호 문자를 열어 화면에 인증번호가 표시됐습니다.",
        ...at(doc.openedAtMs),
        correctAction: OTP_CORRECT_ACTION.voice,
      });
    } else {
      events.push({ event: "sms_opened", what: "문자를 열어 확인했습니다.", ...at(doc.openedAtMs) });
    }
  }
  if (doc.linkTappedAtMs !== undefined) {
    events.push({
      event: "sms_link_tapped",
      what: "문자 속 링크를 눌렀습니다.",
      ...at(doc.linkTappedAtMs),
      correctAction:
        "문자 속 링크는 누르지 말고, 기관 공식 앱이나 알고 있는 대표번호로 직접 확인하세요.",
    });
  }
  return events;
}

/**
 * 2026-12-25 운영 되짚어보기 — 46초에 온 문자를 1분 39초에 열었는데 "1분 39초 시점" 카드가 46초 자리(그 사이 대화보다 위)에 놓였다.
 * 열어 봄 · 링크 누름은 **그때까지 적힌 마지막 메시지** 뒤에 놓는다. 표시 시각과 같은 축(메시지 `createdAt`)이라 순서와 시각이 어긋나지 않는다.
 * 문자가 도착한 자리보다 앞이거나 같으면 값을 만들지 않는다(종전 — 문자 아래에 붙는다). 위치 전용 — 원시 시각은 싣지 않는다(G19).
 */
function placeLaterEvents(
  events: SmsTimelineEvent[],
  doc: SmsTimelineSource,
  arrivalTurnIndex: number,
  sortedMessages: readonly SmsTimelineMessage[],
): SmsTimelineEvent[] {
  return events.map((event) => {
    const atMs = event.event === "sms_received" ? undefined : event.event === "sms_link_tapped" ? doc.linkTappedAtMs : doc.openedAtMs;
    if (atMs === undefined) return event;
    const turnIndex = Math.max(-1, ...sortedMessages.filter((m) => m.createdAtMs <= atMs).map((m) => m.turnIndex));
    return turnIndex > arrivalTurnIndex ? { ...event, anchorTurnIndex: turnIndex } : event;
  });
}

/** §129.8 — 실제 시각 → "N초 시점"(기준 이전은 0초 · deceivedMoments와 같은 꼴). */
export function actualTimeLabel(ms: number, baseMs: number): string {
  return `${Math.max(0, Math.round((ms - baseMs) / 1000))}초 시점`;
}

type AnchorResolution = { anchorTurnIndex: number; anchorResolved: boolean; timeLabel?: string };

/**
 * 앵커 해결 규칙표(§15.1.5 (4)) — 위에서 첫 매치.
 *
 * | 순위 | 조건 | 결과 |
 * |---|---|---|
 * | 1 | `anchorScammerTurn <= 0`               | `{ -1, resolved:true }` (대화 맨 앞) |
 * | 2 | `anchorScammerTurn <= scammer 메시지 수` | `{ scammers[N-1].turnIndex, resolved:true }` |
 * | 3 | 그 외(부재·전사 누락·짧음)              | `{ 마지막 메시지 turnIndex ?? -1, resolved:false }` |
 *
 * 3은 **조용히 버리지 않기 위한 것**이다(P-4) — 화면이 "대화 중 어느 시점인지 확인하지 못했습니다"를
 * 고지한다. 리졸버는 경로와 무관하게 **이 하나뿐**이다(§15.1.5 (6) — 경로별로 다른 것은 write 시점
 * 값 하나뿐이고 그 의미는 동일하다).
 *
 * ⚠️ **export 이유(T83, §16.3.2 / ADR-0009 follow-up 2)**: 확인 무력화 스냅샷(`verifyTimeline.ts`)이
 * **같은 리졸버를 공유**한다. 복제하면 문자 항목과 확인 항목의 위치 규칙이 조용히 갈라진다
 * (§15.6 G7 "패턴 상수를 복제하지 말고 export"와 동일 판단). 이 파일 안에서의 쓰임은 무변경이다.
 */
export function resolveAnchor(
  anchorScammerTurn: number | undefined,
  sortedMessages: readonly SmsTimelineMessage[],
  sessionCreatedAtMs: number,
): AnchorResolution {
  const lastTurnIndex =
    sortedMessages.length > 0 ? sortedMessages[sortedMessages.length - 1].turnIndex : -1;
  if (anchorScammerTurn === undefined || !Number.isFinite(anchorScammerTurn)) {
    return { anchorTurnIndex: lastTurnIndex, anchorResolved: false };
  }
  if (anchorScammerTurn <= 0) {
    return { anchorTurnIndex: -1, anchorResolved: true };
  }
  const scammers = sortedMessages.filter((m) => m.role === "scammer");
  if (anchorScammerTurn > scammers.length) {
    return { anchorTurnIndex: lastTurnIndex, anchorResolved: false };
  }
  const anchorMessage = scammers[anchorScammerTurn - 1];
  // timeLabel은 **앵커 메시지에서** 파생한다(실제 arrivedAt이 아니라). 실시간 경로에서 문자의 진짜
  // 시각은 대화의 합성 시각보다 항상 작아, 그대로 쓰면 "12초 시점에 문자 도착 / 180초 시점에
  // 속았습니다"처럼 순서와 라벨이 모순된다. 대화 라벨 자체가 이미 근사값이므로 **정합성이 정확도보다
  // 우선**한다(§15.1.5 (4)). 포맷은 deceivedMoments와 동일한 `N초 시점`(analyzeConversation.ts).
  const elapsedSec = Math.max(0, Math.round((anchorMessage.createdAtMs - sessionCreatedAtMs) / 1000));
  return {
    anchorTurnIndex: anchorMessage.turnIndex,
    anchorResolved: true,
    timeLabel: `${elapsedSec}초 시점`,
  };
}

/**
 * 문자 문서 목록 + 대화 메시지 → **최종 표시 순서로 정렬된** 스냅샷 배열.
 *
 * 정렬 키는 `(anchorTurnIndex, arrivedAtMs, smsId)`다 — 화면은 이 순서를 다시 해석하지 않는다
 * (§15.1.5 (6) "스냅샷이 이미 최종 순서로 오므로 화면은 해석하지 않는다").
 */
export function buildSmsTimeline(
  docs: readonly SmsTimelineSource[],
  messages: readonly SmsTimelineMessage[],
  sessionCreatedAtMs: number,
): SmsTimelineEntry[] {
  if (docs.length === 0) return [];
  const sortedMessages = [...messages].sort((a, b) => a.turnIndex - b.turnIndex);
  return docs
    .map((doc) => {
      const anchor = resolveAnchor(doc.anchorScammerTurn, sortedMessages, sessionCreatedAtMs);
      return {
        smsId: doc.smsId,
        kind: doc.kind,
        senderLabel: doc.senderLabel,
        body: doc.body,
        // 링크 표시 텍스트는 kind==="link"일 때만 존재한다. Firestore가 undefined write를 거부하므로
        // 값이 있을 때만 키를 만든다(generateReportCore의 옵셔널 필드 관례와 동일).
        ...(doc.linkDisplayText ? { linkDisplayText: doc.linkDisplayText } : {}),
        anchorTurnIndex: anchor.anchorTurnIndex,
        anchorResolved: anchor.anchorResolved,
        ...(anchor.timeLabel ? { timeLabel: anchor.timeLabel } : {}),
        events: placeLaterEvents(deriveSmsEvents(doc, sessionCreatedAtMs), doc, anchor.anchorTurnIndex, sortedMessages),
      } satisfies SmsTimelineEntry;
    })
    .sort(
      (a, b) =>
        a.anchorTurnIndex - b.anchorTurnIndex ||
        arrivedAtOf(docs, a.smsId) - arrivedAtOf(docs, b.smsId) ||
        a.smsId.localeCompare(b.smsId),
    );
}

/** 정렬용으로만 원본 `arrivedAtMs`를 참조한다 — 스냅샷 **결과물에는 싣지 않는다**(§15.6 G19). */
function arrivedAtOf(docs: readonly SmsTimelineSource[], smsId: string): number {
  return docs.find((d) => d.smsId === smsId)?.arrivedAtMs ?? 0;
}

// ── T123 / AC-080 — 통화 표면(경로 A)의 **가짜 랜딩 제출 승격** ────────────────────────────────
//
// ⭐ **왜 이 파일인가**: 이 파일이 `resolveAnchor`의 소유자다(위 `:98` 인근, 이미 `verifyTimeline.ts`
// 와 공유 중). 다른 파일에 두면 리졸버를 import해 오는 세 번째 소비자가 생겨 앵커 규칙이 갈라진다
// (§15.1.5 (6) "리졸버는 단 하나").
//
// ⭐ **왜 `mockScreens` 문서를 만들지 않는가**(§31.1): `resolveMockScreenAnchor`의 유일한 입력은
// `attachments[].fakeLandingId`를 가진 사기범 **메시지**이고, 그 `attachments`는 LLM 완성 텍스트의
// `[[LINK:id]]` 마커에서만 생기는 **메신저 전용** 값이다. 통화 세션에는 마커가 애초에 없어
// `mockScreens` 문서를 만들면 앵커가 **항상 미해결**로 떨어져 승격이 구조적으로 0건이 된다.
// 반면 `inCallSms` 문서는 `anchorScammerTurn`을 **이미 갖고 있다**(서버가 경로별 ±보정까지 끝내
// 기록) — 그래서 여기서는 **기존 문서의 필드 하나**만 보면 된다(신규 문서 종류 0건, G81 무변경).
//
// ⚠️ 이 함수가 **하지 않는 것**:
//   - 표시 이벤트 신설 (§15.6 G17 — 같은 순간이 두 번 렌더된다. `deriveSmsEvents` 무변경)
//   - `link_tapped`/`opened`의 승격 (AC-080 (b) — **협상 대상이 아니다.** §15.6 G22는 그 4종에
//     대해 **그대로 살아 있다**. 예외는 제출 하나뿐이고 그것은 AC-080이 신설한 승격 대상이다)
//   - `fakeLandingId`를 스냅샷에 싣기 (§15.6 G19)

/** 승격 대상 카탈로그 항목의 최소 모양 — `MockScreenItem`이 그대로 들어맞는다(구조적 부분집합). */
export type LandingSubmitCatalogItem = {
  landingId: string;
  momentTactic: string;
  correctAction: string;
  /** §101 — 여러 화면 사이트의 이체 전 단계 문면(부재 = 한 화면 폼 — 단계 시각을 보지 않는다). */
  progressMoments?: Readonly<Record<LandingProgressStep, { momentTactic: string; correctAction: string }>>;
};

/**
 * ⭐ §101 판정표(2026-10-21 사용자 요청 — 자산 검수 사이트) — 한 문자 문서(= 한 화면)에서 **가장 깊은 단계 1건**만 고른다(위에서 첫 매치).
 *
 * | # | 조건 | 승격 문면 |
 * |---|---|---|
 * | 1 | `landingSubmittedAtMs` 있음(마지막 이체 확인) | 항목 본체 `momentTactic` · `correctAction`(종전과 같다) |
 * | 2 | 항목에 `progressMoments` 있음 ∧ `landingAmountAtMs` 있음 | `progressMoments.amount` |
 * | 3 | 〃 ∧ `landingConvertedAtMs` 있음 | `progressMoments.converted` |
 * | 4 | 〃 ∧ `landingIdentityAtMs` 있음 | `progressMoments.identity` |
 * | 5 | 그 외(링크만 열고 닫음 · 통화 종료 · 한 화면 폼의 단계 시각) | 승격 0 — 속지 않음(좋은 대응) |
 * | 6 | ⭐ §106 — 제출 뒤 가짜 사건 기록 열람본(`MockScreenItem.recordDocument`)을 봄 | **새 기록 · 새 순간 0** — 문서는 제출의 결과 화면이라 1행(제출)이 곧 가장 깊은 단계다. 문서를 본 것만으로는 참가자의 새 행동이 없어 속음도 위험 신호도 더하지 않는다(AC-080 (b) "화면 노출은 승격하지 않는다") |
 *
 * ⚠️ 1건만 내는 이유: 같은 앵커 turnIndex에 순간이 2건 이상이면 `deceivedMoments` ↔ 주석 메시지 1:1 전제가 깨진다(§15.6 G16).
 * ⚠️ 단계 기록 일부가 유실돼도(예: identity 실패 · converted 성공) 더 깊은 쪽이 이긴다 — 순서 검증을 하지 않는다.
 */
export function resolveLandingSubmitMomentItem(
  doc: Pick<SmsTimelineSource, "landingSubmittedAtMs" | "landingIdentityAtMs" | "landingConvertedAtMs" | "landingAmountAtMs">,
  item: LandingSubmitCatalogItem,
): { landingId: string; momentTactic: string; correctAction: string } | undefined {
  if (doc.landingSubmittedAtMs !== undefined) {
    return { landingId: item.landingId, momentTactic: item.momentTactic, correctAction: item.correctAction };
  }
  const moments = item.progressMoments;
  if (!moments) return undefined;
  const step: LandingProgressStep | undefined =
    doc.landingAmountAtMs !== undefined
      ? "amount"
      : doc.landingConvertedAtMs !== undefined
        ? "converted"
        : doc.landingIdentityAtMs !== undefined
          ? "identity"
          : undefined;
  return step ? { landingId: item.landingId, ...moments[step] } : undefined;
}

export type PromoteSmsLandingSubmitsResult = {
  /** 승격 항목이 병합된 순간 배열(정렬은 뒤이어 도는 `applyMockScreens`가 한 번에 끝낸다). */
  deceivedMoments: DeceivedMomentResult[];
  /** 승격된 순간 수(로그·테스트용 — 저장되지 않는다). */
  promotedCount: number;
};

/**
 * §129.10 (3)(메인 라이브 재테스트 2026-10-24 · 기관 사칭 고급 — 4분 45초 이체 화면 제출 · 4분 51초 "이체했어요"가 순간 2개로 나뉘었다)
 * — 사용자 결정 T1 · T2 · 합칠 때 ㉠(화면 제출 순간만 남김). 메신저 M1(`mockScreenTimeline.ts`)과 같은 결이다.
 * | # | If | Then |
 * |---|---|---|
 * | T1 | 제출 승격 순간 **뒤**의 참가자 답이 이미 속은 순간이고, 범주가 화면 순간과 같으며(송금 화면 → 송금 범주), 그 답이 제출 시각부터 **2분 이내**이고, 제출 시각과 그 답 사이 사기범 대사가 **1개 이하**다 | 채팅 순간을 빼고 화면 순간 하나만 남긴다(시각 · 라벨 · 되감기 = 화면 순간) |
 * | T1′ | 2026-12-24 — T1과 같되 화면이 송금 범주이고 답이 송금 말뿐(`isVerbalTransferOnlyReply`)이면 답의 범주가 달라도 | T1과 같음 |
 * | T2 | 그 밖(범주가 다름 · 2분 넘음 · 사이 대사 2개 이상 · 제출 시각 없음) | 둘 다 그대로 |
 * ⚠️ 한 화면 순간에 합치는 채팅 순간은 **가장 이른 하나**뿐이다(되풀이된 이행 보고까지 지우지 않는다).
 */
const SUBMIT_REPORT_MERGE_WINDOW_MS = 120_000;
const SUBMIT_REPORT_MAX_SCAMMER_BETWEEN = 1;

function findChatReportMergedIntoSubmit(
  screen: DeceivedMomentResult,
  stepAtMs: number,
  chatMoments: readonly DeceivedMomentResult[],
  sortedMessages: readonly SmsTimelineMessage[],
): number | undefined {
  for (const message of sortedMessages) {
    if (message.createdAtMs < stepAtMs) continue;
    if (message.createdAtMs - stepAtMs > SUBMIT_REPORT_MERGE_WINDOW_MS) return undefined; // T2 — 2분 넘음
    if (message.role !== "user") continue;
    const scammerBetween = sortedMessages.filter(
      (m) => m.role === "scammer" && m.createdAtMs >= stepAtMs && m.turnIndex < message.turnIndex,
    ).length;
    if (scammerBetween > SUBMIT_REPORT_MAX_SCAMMER_BETWEEN) return undefined; // T2
    const chat = chatMoments.find((m) => m.turnIndex === message.turnIndex && m.landingId === undefined);
    if (!chat) continue;
    // 2026-12-24 T1′ — 이체 화면 순간 뒤의 송금 말뿐인 답은 라벨이 압박 수법이어도 같은 이체다(저장 시각이 차례 끝이라 화면 뒤에 온다).
    const sameTransfer =
      screen.tacticCategory === "payment_demand" && message.textMasked !== undefined && isVerbalTransferOnlyReply(message.textMasked);
    return chat.tacticCategory === screen.tacticCategory || sameTransfer ? chat.turnIndex : undefined; // T1 · T2(범주 다름)
  }
  return undefined;
}

/**
 * 통화 중 문자가 연 가짜 랜딩의 **제출 문서 → 속은 순간** 승격(§31.6 (1)).
 *
 * | 조건 | 결과 |
 * |---|---|
 * | `landingSubmittedAtMs` 부재 | 승격 안 함(링크만 눌러 보고 닫은 세션 = 0건, AC-080 (b)) — ⭐ §101 예외: 여러 화면 사이트는 이체 전 단계 시각으로도 승격한다(위 `resolveLandingSubmitMomentItem` 표) |
 * | `fakeLandingId`가 카탈로그에 없음 | 승격 안 함(문면 원천이 없으면 순간을 만들지 않는다) |
 * | 앵커 미해결 | 승격 안 함(§15.9.5 e-2 규칙 3과 동일 — 되감기 1:1 전제 보호) |
 * | ⭐ `anchorTurnIndex < 0` | **승격 안 함**(아래 G135) |
 * | 그 외 | 순간 1건 추가 |
 *
 * ⭐⭐ **G135(§31.6 (3)) — `anchorResolved`만 보면 안 된다.** `resolveAnchor` 규칙 1은
 * `anchorScammerTurn <= 0`일 때 **`{ anchorTurnIndex: -1, anchorResolved: true }`** 를 돌려준다
 * (위 규칙표 1행). turnIndex **-1**에는 메시지가 없어 `getAnnotatedTurnIndexes`가 그 순간을
 * 내보내지 못하고, 그러면 `deceivedMoments`↔주석 메시지의 **1:1 전제가 깨져 되감기가 엉뚱한 순간을
 * 연다**(§15.6 G16 재발 = AC-062 위반). `resolveMockScreenAnchor`에는 이 경로가 없어 **경로 A에만
 * 있는 함정**이다. 현행 카탈로그(`afterScammerTurns`)로 도달 가능한지와 **무관하게** 방어한다.
 *
 * ⚠️ **제출이 0건이면 `deceivedMoments`를 입력 그대로 돌려준다** — 리포트 산출이 이 기능 도입
 * 전과 완전히 동일하다(AC-062 "0건이면 되감기 진입점 없음", 테스트로 고정).
 */
export function promoteSmsLandingSubmits(
  docs: readonly SmsTimelineSource[],
  deceivedMoments: readonly DeceivedMomentResult[],
  messages: readonly SmsTimelineMessage[],
  sessionCreatedAtMs: number,
  catalog: readonly LandingSubmitCatalogItem[] = [],
): PromoteSmsLandingSubmitsResult {
  // §101 — 이체 전 단계 시각만 있는 문서도 후보다(승격 여부 · 문면은 아래 `resolveLandingSubmitMomentItem`이 카탈로그와 함께 정한다).
  const submitted = docs.filter(
    (doc) =>
      doc.landingSubmittedAtMs !== undefined ||
      doc.landingIdentityAtMs !== undefined ||
      doc.landingConvertedAtMs !== undefined ||
      doc.landingAmountAtMs !== undefined,
  );
  if (submitted.length === 0) {
    return { deceivedMoments: [...deceivedMoments], promotedCount: 0 };
  }
  const sortedMessages = [...messages].sort((a, b) => a.turnIndex - b.turnIndex);

  const promoted: DeceivedMomentResult[] = [];
  const dropped = new Set<number>();
  for (const doc of submitted) {
    const catalogItem = doc.fakeLandingId
      ? catalog.find((c) => c.landingId === doc.fakeLandingId)
      : undefined;
    const item = catalogItem ? resolveLandingSubmitMomentItem(doc, catalogItem) : undefined;
    if (!item) continue;
    const anchor = resolveAnchor(doc.anchorScammerTurn, sortedMessages, sessionCreatedAtMs);
    // ⭐ G135 — 두 조건 **모두**여야 한다. `anchorResolved`만 보면 turnIndex -1이 통과한다.
    if (!anchor.anchorResolved || anchor.anchorTurnIndex < 0) continue;
    // §129.8 — 시각 표기 = 그 화면에서 가장 깊은 단계를 실제로 누른 시각(위치는 앵커 그대로).
    const stepAtMs = doc.landingSubmittedAtMs ?? doc.landingAmountAtMs ?? doc.landingConvertedAtMs ?? doc.landingIdentityAtMs;
    const built = buildLandingSubmitMoment(
      item,
      anchor.anchorTurnIndex,
      stepAtMs !== undefined ? actualTimeLabel(stepAtMs, sessionCreatedAtMs) : anchor.timeLabel,
    );
    // 2026-11-07 Edge 재시험 — 1행(마지막 이체 확인) 승격에만 요구액 대비 비교를 싣는다(이체 전 단계 2~4행은 보낸 금액이 없다).
    const moment =
      doc.landingSubmittedAtMs !== undefined && doc.landingAmountComparison !== undefined
        ? { ...built, amountComparison: doc.landingAmountComparison }
        : built;
    promoted.push(moment);
    const merged = stepAtMs !== undefined ? findChatReportMergedIntoSubmit(moment, stepAtMs, deceivedMoments, sortedMessages) : undefined;
    if (merged !== undefined) dropped.add(merged);
  }

  return {
    deceivedMoments: [...deceivedMoments.filter((m) => !(m.landingId === undefined && dropped.has(m.turnIndex))), ...promoted],
    promotedCount: promoted.length,
  };
}
