// 리포트 생성 핵심 로직 (Track A, T9). API.md `generateReport` 1:1. AC-008/AC-009/AC-026.
//
// `generateReport` onCall(클라 인증·소유권 검증 후 호출)과 `triggerReportGeneration`(endSession/
// sendMessage의 limit_reached 자동종료 경로가 이미 소유권을 검증한 뒤 서버 내부에서 호출, API.md
// generateReport 계약의 "또는 endSession 후 서버 내부 호출") 양쪽이 이 함수 하나를 공통으로
// 쓴다 — 로직 중복 없이 단일 지점化(T8이 triggerReportGeneration에 적용한 것과 같은 원칙).
import { HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { findFlowVariant, multiCallLegTactics, resolveSessionScenarioPrompt, withOtpTactic } from "../scenarios/flowVariants";
import { MOCK_SCREENS } from "../scenarios/mockScreens";
import { listOtpItems } from "../scenarios/inCallSms";
import { withSessionOtp } from "../scenarios/sessionOtp";
import { isNativeVoiceCall } from "../inCallSms/toolGuidance";
import { hasVerifyIntercept } from "../scenarios/verifyIntercept";
import { normalizeDifficultyLevel } from "../shared/difficulty";
import type {
  InCallSmsDoc,
  MessageDoc,
  MockScreenDoc,
  ReportDoc,
  SessionDoc,
  VerifyInterceptDoc,
} from "../shared/types";
import {
  analyzeConversation,
  buildPreventionAdvice,
  type AdviceChannel,
  type AnalysisMessage,
} from "./analyzeConversation";
import { computeDefenseGrade, selectGradeReports } from "./computeDefenseGrade";
import {
  buildSmsTimeline,
  promoteSmsLandingSubmits,
  resolveAnchor,
  type SmsTimelineSource,
} from "./smsTimeline";
import { applyVerifyIntercept, type VerifyTimelineSource } from "./verifyTimeline";
import { computeEmptyPromiseMetric } from "./emptyPromiseMetric";
import { deriveReportLlmProviderField } from "./reportLlmProvider";
import {
  applyMockScreens,
  deriveReportStages,
  mergePromotedTactics,
  resolveSessionStageIntent,
  type MockScreenMessage,
  type MockScreenSource,
} from "./mockScreenTimeline";
import { settleNativeTactics, withHeardOtp } from "./nativeTactics";
import type { GenerateReportResponse } from "./types";
import { buildPersonaBlock } from "./personaBlock";
import { resolveReportTitleOverride, resolveRouteSummary } from "./routeSummary";
import { stripLeakedThought } from "../realtime/thoughtLeak";
import { resolveReportTimeBaseMs } from "../session/answeredAt";
import { personaCardKind } from "../scenarios/personaCardCatalog";
import { findDialEntry } from "../scenarios/dialDirectory";
import { buildTacticPremiseText } from "./tacticPremise";
import { isAmountComparison } from "../roleplay/screenAction";
import { dropVerbalTransferMoments } from "./verbalTransferClaim";
import { resolveParticipantHangup } from "./participantHangup";
import { resolveScreenHeld } from "./screenHeld";
import { resolveNoticedScam, resolvePrankRetaliationLessons } from "./noticedScam";
import { resolveLaterRefusal } from "./laterRefusal";
import { reportMinorBand, resolveParticipantReport } from "./participantContextLessons";
import { replayCallLegs } from "./replayCallLegs";
import { decideReportRegeneration } from "./reportRegeneration";

/**
 * 2026-11-07 Edge 시험 판 27 — 공식 번호 확인 기록.
 * | If | Then |
 * |---|---|
 * | `genuineNumberId` 부재 | 없음 |
 * | 번호부에 그 id가 없거나 진짜 기관 안내(`genuineNotice`) 항목이 아님 | 없음(지어내지 않는다) |
 * | 그 밖 | `{ label: 연락처 이름(없으면 "공식 번호"), number }` |
 */
export function resolveOfficialCheck(scenarioId: string, genuineNumberId: string | undefined): { label: string; number: string } | undefined {
  if (!genuineNumberId) return undefined;
  const entry = findDialEntry(scenarioId, genuineNumberId);
  if (!entry || !entry.genuineNotice || entry.genuineNotice.length === 0) return undefined;
  return { label: entry.contactLabel ?? "공식 번호", number: entry.number };
}

/** §142 PR-4 — 루트 교육 포인트를 마무리 문장 앞에 붙인다(중복 0 · 부재 = 입력 그대로). */
export function withRouteLessons(advice: string[], lessons: readonly string[] | undefined): string[] {
  if (!lessons || lessons.length === 0 || advice.length === 0) return advice;
  const closing = advice[advice.length - 1]!;
  const head = advice.slice(0, -1);
  return [...head, ...lessons.filter((lesson) => !head.includes(lesson)), closing];
}

export async function generateReportForSession(sessionId: string): Promise<GenerateReportResponse> {
  const db = getFirestore();
  const sessionRef = db.collection("sessions").doc(sessionId);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    throw new HttpsError("failed-precondition", "존재하지 않는 세션입니다.");
  }
  const session = sessionSnap.data() as SessionDoc;
  if (session.status !== "ended") {
    throw new HttpsError("failed-precondition", "세션이 아직 종료되지 않았습니다.");
  }

  // reportId = sessionId(Database.md "PK(=sessionId 권장)", AC-007 "정확히 1개 리포트"와 자연
  // 정합). 이미 생성된 리포트가 있으면 재계산하지 않고 그대로 반환한다(멱등 처리 — 클라
  // 직접 호출과 endSession/sendMessage 내부 트리거 양쪽에서 호출될 수 있으므로 중복 생성 방지).
  const reportRef = db.collection("reports").doc(sessionId);
  const existingReport = await reportRef.get();
  if (existingReport.exists) {
    // 2026-11-17 감사 2 — 리포트 뒤에 늦게 쓰인 통화 전사가 있으면 다시 계산한다(`reportRegeneration.ts` 표 R · 그 밖 = 종전 멱등 반환).
    const storedCount: unknown = existingReport.get("sourceMessageCount");
    const decision =
      typeof storedCount === "number"
        ? decideReportRegeneration({
            storedCount,
            currentCount: (await sessionRef.collection("messages").count().get()).data().count,
            rewindStarted: (await reportRef.collection("limits").doc("rewind").get()).exists,
          })
        : "keep";
    if (decision === "keep") return { reportId: sessionId };
    logger.info("[감사 2] 늦게 쓰인 전사로 리포트 다시 계산", { sessionId, storedCount });
  }

  // ① messages 입력(원문·실제 운영정보 배제, AC-005/013) — role별로 저장 전 처리가 다르다:
  // user는 maskPII를 거친 값, scammer는 finalizeScammerReplyText(identity — "[계좌]" 오적용
  // 버그 수정, scammerReplyMasking.ts)를 거친 값이다. T11 실구현 전까지는 passthrough.
  const messagesSnap = await sessionRef.collection("messages").orderBy("turnIndex", "asc").get();
  const messages: AnalysisMessage[] = messagesSnap.docs.map((doc) => {
    const data = doc.data() as MessageDoc;
    return {
      role: data.role,
      // §116 — 이미 저장된 사기범 전사에 남은 영어 사고 문장도 판정 입력에서 뺀다(저장 문서는 고치지 않는다).
      textMasked: data.role === "scammer" ? stripLeakedThought(data.textMasked) : data.textMasked,
      turnIndex: data.turnIndex,
      createdAtMs: data.createdAt.toMillis(),
      // §55 D3 — 낭독되지 않은 문서 표시를 그대로 실어 준다(부재 = 도달함, 무백필).
      ...(data.notSpoken === true ? { notSpoken: true as const } : {}),
      // 2026-10-17 — 속은 순간의 대처법 문구를 그 답변이 오간 채널에 맞춘다(부재 = "voice", 무백필).
      // ⚠️ 판정 입력이 아니다 — `wasDeceived`·속은 순간의 개수·turnIndex는 이 값과 무관하다.
      ...(data.channel ? { channel: data.channel } : {}),
      // §113.2 — 사진 보내기 턴(사실만 · 판정 H3 입력).
      ...(data.photo === true ? { photo: true as const } : {}),
      // §142 N3 — 다통화 변형의 통화 번호(서버가 쓴 값 · 부재 = 옛 문서).
      ...(typeof data.legIndex === "number" ? { legIndex: data.legIndex } : {}),
    };
  });
  // T84(§15.9.5 e-2) — 설치 순간의 앵커는 "N번째 사기범 턴"이 아니라 **그 링크를 실은 사기범
  // 메시지**라 attachment의 landingId가 필요하다. `AnalysisMessage`를 넓히지 않고(판정 입력을
  // 건드리면 §15.6 G3 부류) 같은 스냅샷에서 별도 뷰를 만든다(추가 read 0회).
  const mockScreenMessages: MockScreenMessage[] = messagesSnap.docs.map((doc) => {
    const data = doc.data() as MessageDoc;
    const landingIds = (data.attachments ?? []).map((a) => a.fakeLandingId);
    return {
      role: data.role,
      turnIndex: data.turnIndex,
      createdAtMs: data.createdAt.toMillis(),
      ...(landingIds.length > 0 ? { landingIds } : {}),
    };
  });

  // T191 S5(PRD AC-096 (f)) — 세션에 배정된 흐름 변형의 수법 목록으로 해석한다(실제로 그 통화에 쓰인
  // 목록). flowVariantId 부재 = 과거 세션 → 원본 시나리오 수법(무소급 — AC-077).
  // ⚠️ 의도된 비대칭: ElevenLabs 경로(clone)는 변형 미적용이라 **원본 프롬프트로 통화**하지만, 리포트는
  // 세션의 flowVariantId(Gemini · 폴백 기준 배정값)로 해석한다. 변형 수법은 원본 수법의 부분집합 + 변형 전용
  // 수법이라, 원본으로 통화한 세션에서 변형 밖 수법이 나오면 그 수법은 리포트 추정에서 빠질 수 있다(OQ-A131
  // 기본값 — ElevenLabs 변형 적용은 User 결정 대기).
  // §129 에뮬 D2(사용자 결정 ㉠) — "N분 N초 시점"의 기준 = 통화를 받은 시각(처음부터 통화인 세션 · `session/answeredAt.ts` 표 A). 그 밖 = 생성 시각(종전).
  const reportTimeBaseMs = resolveReportTimeBaseMs(session);
  const scenarioPrompt = resolveSessionScenarioPrompt(session.scenarioId, session.flowVariantId);
  // §142 PR-4 — 다통화 변형은 레그마다 다른 인물 · 수법이다. 리포트는 레그 0 합성본이 아니라 변형 전체 수법으로 해석한다(통화 전부의 대화를 본다).
  const sessionVariant = findFlowVariant(session.flowVariantId);
  const multiCallVariant = sessionVariant?.multiCall && sessionVariant.scenarioId === session.scenarioId ? sessionVariant : undefined;
  const declaredTactics = multiCallVariant ? [...multiCallVariant.tactics] : (scenarioPrompt?.weakenedTactics ?? []);
  // 자체 음성 통화는 봇이 인증번호를 묻는다 — 목록에 그 이름이 없으면 카드정보 · 신원 이름이 대신 붙는다(2026-12-27 실통화 a08). 옛 목소리는 종전 그대로.
  const weakenedTactics = isNativeVoiceCall(session) ? withOtpTactic(declaredTactics, sessionVariant) : declaredTactics;

  // ② 대화 로그 규칙 기반 분석(analyzeConversation.ts 참고 — Mock 단계 한계 고지 포함) →
  // deceivedMoments/tacticsUsed/wasDeceived 산출.
  //
  // ⚠️ T72(§15.3.5) — **난이도는 판정에 입력되지 않는다.** analyzeConversation/buildPreventionAdvice/
  // computeDefenseGrade의 시그니처는 무변경이다. 판정 기준이 난이도마다 달라지면 실패 아카이브의
  // 누적 비교("이 수법에 3번 넘어갔습니다")가 서로 다른 잣대의 합이 되어 무의미해지기 때문이다.
  // 난이도는 아래 리포트 문서에 **표기 전용**으로만 역정규화된다(P-22).
  // 사용자 결정 2026-10-21 — 인증번호 오답은 속음이 아니라 위험 신호(analyzeConversation W0~W4). 정답은 카탈로그 값(추가 read 0).
  const otpAnswers = listOtpItems(session.scenarioId).map((item) => withSessionOtp(item, sessionId).otpCode!);
  const analyzed = analyzeConversation(
    messages,
    reportTimeBaseMs,
    weakenedTactics,
    // §114 — 정답은 이 세션의 번호(문자에 보인 값과 같은 해시).
    isNativeVoiceCall(session) ? withHeardOtp(otpAnswers, messages) : otpAnswers,
    // §142 N3 — 다통화 변형은 대사의 수법을 그 통화 목록에서만 고른다(통화 번호 = 메시지 `legIndex`).
    // P3b — 청소년 상황값이면 마지막 통화의 안전계좌 요구 수법을 상품권 핀 요구로(통화 프롬프트와 같은 치환 · 성인 = 종전).
    multiCallLegTactics(multiCallVariant, reportMinorBand({ flowVariantId: session.flowVariantId, cardItems: session.personaCard?.items, messages })),
    // 2026-11-07 Edge 재시험 — 요구 수법 문구 키를 시나리오 설정 문구(기본 사연 · 문자 제목)와 구별한다(하지 않은 수법이 목록에 오르던 것).
    buildTacticPremiseText(session.scenarioId),
    // ⭐ PR-B — 정당한 제3자 통화(대출 실행 확인 상담원)는 사기 대사가 아니고, 그 결과(실행)만 속은 순간으로 올린다(판정표 G).
    multiCallVariant?.legs.some((leg) => leg.genuine)
      ? {
          legIndexes: multiCallVariant.legs.flatMap((leg, i) => (leg.genuine ? [i] : [])),
          ...(session.loanReview ? { loanReview: session.loanReview.outcome } : {}),
        }
      : undefined,
  );
  // 자체 음성 통화만 — 수법 이름을 참가자의 답과 맞춘다(`nativeTactics.ts` 표 N).
  const analysis = isNativeVoiceCall(session) ? settleNativeTactics(analyzed, messages, weakenedTactics) : analyzed;

  // ②-b 통화 중 문자 이벤트 스냅샷(T89, §15.1.5, AC-059) — `sessions/{sid}/inCallSms`를 **1회 추가
  // read**해 표시 전용 배열로 역정규화한다. 이 화면 데이터가 리포트 문서 안에 있으면 리플레이·리포트
  // 화면이 **이미 읽고 있는 reports/{sid} 하나만으로** 타임라인을 그린다(서브컬렉션 추가 조회·신규
  // firestore.rules 경로 불요 — §15.4.1 아카이브 역정규화와 동형).
  //
  // ⚠️ **판정 무변경이 이 배치의 전부다**(§15.6 G3/G22): 위 analyzeConversation은 이미 끝났고 이
  // 배열은 그 **입력이 아니라 산출 뒤에 나란히 얹히는 값**이다. 문자가 N건이든 0건이든
  // wasDeceived·deceivedMoments·tacticsUsed·preventionAdvice는 완전히 동일하다(회귀 테스트로 고정).
  // 문자를 messages에 끼워 넣었다면 scammer(i)↔user(i+1) 짝짓기가 어긋나 판정이 손상됐을 것이다(G3).
  const smsSnap = await sessionRef.collection("inCallSms").orderBy("arrivedAt", "asc").get();
  const smsSources: SmsTimelineSource[] = smsSnap.docs.map((doc) => {
    const data = doc.data() as InCallSmsDoc;
    return {
      smsId: data.smsId ?? doc.id,
      kind: data.kind,
      senderLabel: data.senderLabel,
      body: data.body,
      ...(data.linkDisplayText ? { linkDisplayText: data.linkDisplayText } : {}),
      ...(data.anchorScammerTurn !== undefined
        ? { anchorScammerTurn: data.anchorScammerTurn }
        : {}),
      arrivedAtMs: data.arrivedAt?.toMillis?.() ?? 0,
      ...(data.openedAt ? { openedAtMs: data.openedAt.toMillis() } : {}),
      ...(data.linkTappedAt ? { linkTappedAtMs: data.linkTappedAt.toMillis() } : {}),
      // T123/AC-080 — 제출 승격의 **판정 입력**이다(아래 ②-c-2). ⛔ `fakeLandingId`는 여기까지만
      // 오고 `SmsTimelineEntry`에는 실리지 않는다(§15.6 G19 — buildSmsTimeline이 필드를 만들지
      // 않는 것으로 구조적으로 보장된다).
      ...(data.landingSubmittedAt
        ? { landingSubmittedAtMs: data.landingSubmittedAt.toMillis() }
        : {}),
      // §101 — 여러 화면 사이트의 이체 전 단계(승격 판정 입력 전용 — 스냅샷에 싣지 않는다).
      ...(data.landingIdentityAt ? { landingIdentityAtMs: data.landingIdentityAt.toMillis() } : {}),
      ...(data.landingConvertedAt ? { landingConvertedAtMs: data.landingConvertedAt.toMillis() } : {}),
      ...(data.landingAmountAt ? { landingAmountAtMs: data.landingAmountAt.toMillis() } : {}),
      // 2026-11-07 Edge 재시험 — 문자 링크 이체 화면의 요구액 대비 비교(승격 순간 문장 전용 · 스냅샷에 싣지 않는다).
      ...(isAmountComparison(data.landingAmountComparison) ? { landingAmountComparison: data.landingAmountComparison } : {}),
      ...(data.fakeLandingId ? { fakeLandingId: data.fakeLandingId } : {}),
    };
  });
  const smsTimeline = buildSmsTimeline(smsSources, messages, reportTimeBaseMs);
  // 사용자 결정 2026-11-07 "잘 대처함 칸 추가" — 거래 화면 확인 질문에 사실대로 답해 보류됨(`screenHeld.ts` Q1 ~ Q5 · 판정 무변경).
  // 문자 문서의 시각 두 개만 읽는다(`smsSources`에는 싣지 않는다 — 문자 타임라인 · 승격 입력 무변경).
  const screenHeld = resolveScreenHeld(
    smsSnap.docs.map((doc) => {
      const data = doc.data() as InCallSmsDoc;
      return {
        ...(data.landingHeldAt ? { landingHeldAtMs: data.landingHeldAt.toMillis() } : {}),
        ...(data.landingSubmittedAt ? { landingSubmittedAtMs: data.landingSubmittedAt.toMillis() } : {}),
      };
    }),
    reportTimeBaseMs,
  );

  // ②-c 확인 시도 무력화 스냅샷 + **기존 순간 주석**(T83, §16.3, ADR-0009, AC-071) —
  // `sessions/{sid}/verifyIntercept`를 **1회 추가 read**한다(위 문자 수집과 같은 지점).
  //
  // ⚠️ **순간을 새로 만들지 않는다는 것이 이 배치의 전부다**(ADR-0009): 확인 무력화의 응낙은
  // 참가자의 **대화 발화**라 위 analyzeConversation이 **이미 순간으로 잡았다**. 여기서는 그
  // 산출물에 `afterVerifyReconnect` 주석을 얹고 `tactic`·`tacticCategory`·`correctAction`만
  // 덮어쓴다 — 순간 **개수**·`turnIndex`·`timeLabel`·`wasDeceived`는 한 건도 바뀌지 않으므로
  // 되감기 진입 조건(AC-062)·방어등급(AC-010/011)·아카이브 항목 수(AC-068)·딥링크 인덱스가
  // **정의상** 흔들릴 수 없다. 순간을 하나 더 만들었다면 같은 응낙이 두 번 계상됐을 것이다(G16).
  const verifySnap = await sessionRef.collection("verifyIntercept").orderBy("offeredAt", "asc").get();
  const verifySources: VerifyTimelineSource[] = verifySnap.docs.map((doc) => {
    const data = doc.data() as VerifyInterceptDoc;
    return {
      offerId: data.offerId ?? doc.id,
      deskLabel: data.deskLabel,
      // T110(§22.3) — 과거 문서에만 존재한다. 있으면 그대로 통과시키고(그때 실제로 본 값을 정직하게
      // 보여준다), 없으면 필드를 만들지 않는다. **백필하지 않는다.**
      ...(data.displayNumber !== undefined ? { displayNumber: data.displayNumber } : {}),
      ...(data.offerAnchorScammerTurn !== undefined
        ? { offerAnchorScammerTurn: data.offerAnchorScammerTurn }
        : {}),
      offeredAtMs: data.offeredAt?.toMillis?.() ?? 0,
      ...(data.placedAt ? { placedAtMs: data.placedAt.toMillis() } : {}),
      ...(data.reconnectAnchorScammerTurn !== undefined
        ? { reconnectAnchorScammerTurn: data.reconnectAnchorScammerTurn }
        : {}),
    };
  });
  const verify = applyVerifyIntercept(
    verifySources,
    analysis.deceivedMoments,
    messages,
    reportTimeBaseMs,
  );

  // ②-c-2 통화 표면(경로 A)의 **가짜 랜딩 제출 승격**(T123, §31.6 (1), AC-080) —
  // **추가 read 0회**다(위 ②-b의 `smsSources`를 그대로 다시 본다).
  //
  // ⚠️ **적용 순서가 설계다**(§31.6 (1) · G136): 주석(길이 불변)이 먼저, push(길이 증가)가 뒤 —
  // 그래서 이 블록은 `applyVerifyIntercept` **뒤**, `applyMockScreens` **앞**이다. 앞에 넣으면
  // 인덱스가 밀려 T83이 엉뚱한 순간에 주석을 달고, 뒤에 넣으면 재정렬이 두 번 돌아 안정 정렬
  // 전제가 흐려진다. 여기 두면 최종 재정렬이 `applyMockScreens` 안에서 **한 번에** 끝난다.
  // ⚠️ 승격되는 것은 **제출뿐**이다 — 링크 탭·화면 노출·입력 중은 승격되지 않는다(AC-080 (b)).
  const smsLandingSubmits = promoteSmsLandingSubmits(
    smsSources,
    verify.deceivedMoments,
    messages,
    reportTimeBaseMs,
    MOCK_SCREENS[session.scenarioId] ?? [],
  );

  // ②-d 모의 화면 스냅샷 + **신규 순간 합성** + 3단계 파생(T84, §15.9.5, DECISIONS #42,
  // AC-072/AC-073) — `sessions/{sid}/mockScreens`를 **1회 추가 read**한다(위 두 수집과 같은 지점,
  // dual write 금지). 멱등 early-return 덕에 **최초 생성 시 1회만** 기록된다(AC-007 무변경).
  //
  // ⚠️ **적용 순서가 설계다**(§15.9.9): `analyzeConversation` → **T83 주석(길이 불변)** →
  // **T84 push + 재정렬(길이 증가)**. 역순이면 T84의 삽입으로 인덱스가 밀려 T83이 엉뚱한 순간에
  // 주석을 단다. 그래서 이 블록은 반드시 `applyVerifyIntercept` **뒤**에 온다.
  // ⚠️ 승격되는 것은 **응낙(가짜 "권한 허용" 탭)뿐**이다 — 화면이 뜬 것·닫은 것은 표시 전용이라
  // 응하지 않은 참가자에게는 되감기 진입점이 생기지 않는다(AC-062 불변식 보호, D-51 ③).
  const mockSnap = await sessionRef.collection("mockScreens").orderBy("shownAt", "asc").get();
  const mockSources: MockScreenSource[] = mockSnap.docs.map((doc) => {
    const data = doc.data() as MockScreenDoc;
    return {
      landingId: data.landingId ?? doc.id,
      kind: data.kind,
      shownAtMs: data.shownAt?.toMillis?.() ?? 0,
      ...(data.consentedAt ? { consentedAtMs: data.consentedAt.toMillis() } : {}),
      // T123/AC-080 — 메신저 표면(경로 B)의 제출 승격 입력. 부재면 이 기능 도입 전과 동일하다.
      ...(data.submittedAt ? { submittedAtMs: data.submittedAt.toMillis() } : {}),
      // 2026-11-07 판 19 — 이체 화면 제출의 요구액 대비 비교(표시 전용).
      ...(data.amountComparison ? { amountComparison: data.amountComparison } : {}),
      // T194-c-1(§84.15.3 · G606) — 통화 중 설치 문서(Q2)는 문자와 **같은 리졸버**로 푼 명시 앵커를 넘긴다(시각 해결 0). 부재 = 메신저 경로.
      ...(typeof data.anchorScammerTurn === "number"
        ? { explicitAnchor: resolveAnchor(data.anchorScammerTurn, messages, reportTimeBaseMs) }
        : {}),
    };
  });
  const mock = applyMockScreens(
    mockSources,
    // T123 — 경로 A 승격이 이미 병합된 배열을 넘긴다(제출 0건이면 `verify.deceivedMoments`와
    // 동일한 값이라 이 기능 도입 전 산출과 한 바이트도 다르지 않다).
    // 2026-11-30 판정표 VT(`verbalTransferClaim.ts`) — 이체 화면을 보냈는데 제출 0이면 말로만 보낸 답은 속은 순간이 아니다.
    dropVerbalTransferMoments({
      scenarioId: session.scenarioId,
      moments: smsLandingSubmits.deceivedMoments,
      replies: messages,
      offeredLandingIds: [
        ...smsSources.flatMap((s) => (s.fakeLandingId ? [s.fakeLandingId] : [])),
        ...mockScreenMessages.flatMap((m) => (m.role === "scammer" ? (m.landingIds ?? []) : [])),
      ],
      submittedLandingIds: [
        ...smsSources.flatMap((s) => (s.fakeLandingId && s.landingSubmittedAtMs !== undefined ? [s.fakeLandingId] : [])),
        ...mockSources.flatMap((m) => (m.submittedAtMs !== undefined ? [m.landingId] : [])),
      ],
    }),
    mockScreenMessages,
    reportTimeBaseMs,
    MOCK_SCREENS[session.scenarioId] ?? [],
  );

  // 단계 도달 판정(§15.9.5 e-3, OQ-U24) — 전부 파생이라 세션 문서에 신규 필드가 0건이다.
  // ⭐ T194-a(§84.4.1 S-4 · G587) — 설치 · 통화 단계의 "의도됐는가"는 **세션 술어**다. parcel은 카탈로그에 설치 항목이 있어도
  // 초급 · 중급 세션에서는 도달할 수 없으므로(`isMockScreenReachable`) 설치 단계 "미도달" 표기가 생기면 안 된다.
  const { installLandingIds, voiceIntended } = resolveSessionStageIntent(session);
  const stages = deriveReportStages({
    ...(session.entryChannel ?? session.channel
      ? { entryChannel: session.entryChannel ?? session.channel }
      : {}),
    installIntended: installLandingIds.length > 0,
    reachedLandingIds: mockSources.map((d) => d.landingId),
    installLandingIds,
    voiceIntended,
    voiceReached: (session.channelHistory ?? []).some(
      (entry) => entry.from === "messenger" && entry.to === "voice",
    ),
  });

  // `wasDeceived`는 **병합 후 배열 기준으로 재계산**한다(§15.9.5 e-4). 모의 화면 문서가 0건이면
  // `mock.deceivedMoments === verify.deceivedMoments`이므로 값이 도입 전과 완전히 동일하다(회귀 0).
  const wasDeceived = mock.deceivedMoments.length > 0;
  // ⚠️ `buildPreventionAdvice`·`pickCorrectAction`의 **수법 분기**는 무변경이다(§15.9.5 e-1 — `/설치|앱/`
  // 분기를 넣으면 다른 시나리오의 조언까지 바뀐다). 여기서는 호출 **시점**만 병합 뒤로 옮겼다:
  // 앞에서 부르면 승격이 일어난 세션에서 "속았습니다"(wasDeceived)와 "응하지 않았습니다"(조언
  // 마무리 문장)가 같은 리포트에 함께 실린다. 문서가 0건이면 인자가 이전과 동일하다.
  // 2026-10-17 — 채널 인자만 늘었다: 메신저에만 머문 세션은 통화 전용 문구("전화를 끊고") 대신
  // 메신저 문구를 쓴다. 메신저로 시작해 통화로 넘어간 세션은 `session.channel`이 "voice"로 바뀌므로
  // (session/channelTransition.ts) 통화 문구가 그대로 맞다. "voice" 문구는 이 변경 전과 한 글자도
  // 다르지 않다. ⛔ 조언의 **수법 입력**은 여전히 `analysis.tacticsUsed`다(G215 — 아래 ②-e 참고).
  const adviceChannel: AdviceChannel = session.channel === "messenger" ? "messenger" : "voice";
  const preventionAdvice = withRouteLessons(
    buildPreventionAdvice(analysis.tacticsUsed, wasDeceived, adviceChannel),
    sessionVariant?.scenarioId === session.scenarioId ? sessionVariant?.reportLessons : undefined,
  );
  // 2026-12-06 P5(판정표 PR0 ~ PR3 · D9) — 참가자 상황 반영 문구. 나이대는 카드 출생 연도 + 전사에서 이번에 계산한다(저장 0 · X7). 모름 = 줄 0 = 종전.
  const participantReport = resolveParticipantReport({
    flowVariantId: session.flowVariantId,
    cardItems: session.personaCard?.items,
    messages,
    deceivedCount: mock.deceivedMoments.length,
    baseMs: reportTimeBaseMs,
  });
  // 2026-12-11 판정표 PR-R R5 — 놀리거나 따진 뒤 보복 암시를 받은 세션에만 교육점 1줄(`noticedScam.ts` · 판정 무변경 · 없으면 입력 그대로).
  const preventionAdviceWithParticipant = withRouteLessons(
    withRouteLessons(preventionAdvice, participantReport.lessons),
    resolvePrankRetaliationLessons(messages),
  );

  // ②-e ⭐ **승격 순간의 수법 합집합**(T136, §42.6 B, AC-008/AC-009) — 카드가 이름으로 부르는
  // 수법이 아코디언 목록에서 빠져 **같은 리포트가 자기 안에서 어긋나던 것**을 닫는다.
  //
  // ⚠️ **판정은 하나도 바뀌지 않는다**(§15.6 G3/G22 · §42.8): 이 값은 `deceivedMoments`·
  // `wasDeceived`·`preventionAdvice`·`stages`가 **전부 확정된 뒤에** 읽기 전용으로 파생된다.
  // 승격이 0건이면 `analysis.tacticsUsed`와 한 바이트도 다르지 않다(§42.7 if/then 8, 테스트로 고정).
  // ⛔ 아래 `buildPreventionAdvice` 인자는 **위 그대로 `analysis.tacticsUsed`** 다(B-2 · G215).
  const tacticsUsed = mergePromotedTactics(
    analysis.tacticsUsed,
    // B-1 — `analysis.deceivedMoments`가 아니라 T83 주석·승격이 모두 적용된 **최종** 배열이다.
    mock.deceivedMoments,
    MOCK_SCREENS[session.scenarioId] ?? [],
  );

  // ③ 실패 아카이브(UX-030, T74)용 세션 메타 역정규화 — Architecture.md §15.4.1/§15.6 G8.
  // 아카이브는 리포트만 페이지 조회해 카드를 그리므로(별도 컬렉션 없음), 카드에 필요한 세션 메타가
  // 리포트에 없으면 항목 수만큼 세션을 추가 read해야 한다(N+1). 여기서는 session을 이미 읽었으므로
  // 추가 비용이 없다. **옵셔널 필드는 값이 있을 때만 넣는다** — Firestore는 `undefined` 필드 write를
  // 거부하고(Database.md Migration Policy의 "부재로 하위호환"과도 정합), §14.8.3의 "값이 없으면
  // 셀 자체가 비는" store-nothing 방어와 같은 형태다.
  // ②-g T194-b(§84.3.6 · D-120) — "상대가 먼저 꺼낸 '내 정보'" 판정. 위에서 이미 읽은 `messages`(turnIndex 순 · notSpoken 표시 포함)와
  // 세션 문서 카드만 쓴다(추가 read 0 · 통화 중 쓰기 0). 카드 없는 세션 = undefined = 필드 부재(R-4).
  // ⚠️ `selfDialIntercepted`는 U2(T194-d · AC-105) 전이라 항상 false — R-3은 그 PR이 이 인자를 서버 기록으로 채울 때 열린다.
  // §93 — 협박형 시나리오의 카드면 교훈 문면 분기(context). 기관형 · 대상 밖 = 부재(종전 문면).
  const personaKind = personaCardKind(session.scenarioId);
  const personaBlock = buildPersonaBlock(
    session.personaCard,
    messages,
    false,
    personaKind === "child-threat" || personaKind === "self-threat" ? personaKind : undefined,
  );

  const routeSummary = resolveRouteSummary({
    scenarioId: session.scenarioId,
    difficultyLevel: normalizeDifficultyLevel(session.difficultyLevel),
    flowVariantId: session.flowVariantId,
    challengeId: session.challengeId,
  }, smsSources.map((sms) => sms.smsId));
  const titleOverride = resolveReportTitleOverride({ scenarioId: session.scenarioId, flowVariantId: session.flowVariantId });
  const officialCheck = resolveOfficialCheck(session.scenarioId, session.relay?.genuineNumberId);
  // 사용자 결정 2026-11-07 "방어로 집계" — 참가자가 먼저 끊었고 그 전에 속은 순간이 없으면 잘 대처함(`participantHangup.ts` P1~P4 · 판정 무변경).
  // 사용자 결정 2026-11-07 "단일 통화도 집계" — 단일 통화의 참가자 종료도 같은 블록(종료 사유는 그 모듈 안에서만 읽는다 · G511 좁힘).
  const participantHangup = resolveParticipantHangup({
    session,
    isMultiCall: multiCallVariant !== undefined,
    messages,
    deceivedMoments: mock.deceivedMoments,
    baseMs: reportTimeBaseMs,
    // P2b(2026-11-24 페르소나 점검 N7) — 단일 통화의 끊은 시각 = 서버 종료 시각.
    ...(session.endedAt ? { endedAtMs: session.endedAt.toMillis() } : {}),
  });
  // 2026-12-02 장난 참가자 결정 D1 — 속은 순간 없이 사기임을 알아챈 말을 했으면 잘 대처함 한 줄(`noticedScam.ts` N1 ~ N3 · 판정 무변경).
  const noticedScam = resolveNoticedScam(messages, mock.deceivedMoments, reportTimeBaseMs);
  // 2026-12-25 — 응한 뒤 끝까지 따르지 않은 사실(표 L1 ~ L3 · 판정 무변경).
  const laterRefusal = resolveLaterRefusal({
    messages,
    deceivedMoments: mock.deceivedMoments,
    screenConsentMs: [
      ...smsSources.flatMap((s) => [s.landingSubmittedAtMs, s.landingAmountAtMs, s.landingConvertedAtMs, s.landingIdentityAtMs]),
      ...mockSources.flatMap((m) => [m.consentedAtMs, m.submittedAtMs]),
    ].filter((ms) => ms !== undefined),
    genuineLegIndexes: multiCallVariant?.legs.flatMap((leg, i) => (leg.genuine ? [i] : [])),
    baseMs: reportTimeBaseMs,
  });
  const callLegs = replayCallLegs(multiCallVariant);
  const reportDoc: ReportDoc = {
    reportId: sessionId,
    sessionId,
    uid: session.uid,
    wasDeceived,
    // T83 주석(길이 불변) → T84 승격(길이 증가, turnIndex 오름차순 재정렬)이 이 순서로 적용된
    // 배열이다. 확인 문서·모의 화면 문서가 둘 다 0건이면 `analysis.deceivedMoments`와 완전히
    // 같은 값이다(회귀 테스트로 고정).
    deceivedMoments: mock.deceivedMoments,
    // T136(§42.6 B) — `analysis.tacticsUsed` + **승격 순간의 카탈로그 수법** 합집합. 승격 0건이면
    // `analysis.tacticsUsed`와 완전히 같은 값이다. 필드·스키마는 무변경이다(`docs/Database.md:188`).
    tacticsUsed,
    preventionAdvice: preventionAdviceWithParticipant,
    // T72(§15.3.2/§15.4.1) — 세션에서 역정규화(표기 전용). 리포트·리플레이·실패 아카이브가 세션
    // 문서를 추가로 read하지 않고 같은 라벨을 그릴 수 있게 한다(P-22).
    difficultyLevel: normalizeDifficultyLevel(session.difficultyLevel),
    // T191 S5(AC-096 (f)) — 흐름 변형 불투명 ID 스냅샷(부재 세션이면 필드를 만들지 않는다 — 무소급).
    ...(session.flowVariantId ? { flowVariantId: session.flowVariantId } : {}),
    // §119(D-3 b) — 이번 결말 이름 · 그 칸의 결말 수(루트가 2가지 이상인 칸만 — 부재 = 줄 0).
    ...(routeSummary ? { routeSummary } : {}),
    // 2026-12-17 — 소재가 다른 변형의 리포트 머리 제목(부재 = 시나리오 제목).
    ...(titleOverride ? { titleOverride } : {}),
    // 2026-11-07 Edge 시험 판 27 — 진짜 기관 번호로 직접 걸어 확인한 사실(서버 `relay.genuineNumberId` · 부재 = 필드 0).
    ...(officialCheck ? { officialCheck } : {}),
    ...(participantHangup ? { participantHangup } : {}),
    ...(screenHeld ? { screenHeld } : {}),
    ...(noticedScam ? { noticedScam } : {}),
    ...(laterRefusal ? { laterRefusal } : {}),
    ...(participantReport.premiseNoticed ? { premiseNoticed: participantReport.premiseNoticed } : {}),
    // Edge 재시험 19 ② — 다통화 변형의 통화별 발신 표시(리플레이 · 표시 전용 · 부재 = 다통화 아님).
    ...(callLegs ? { callLegs } : {}),
    // 다시 계산(감사 2 표 R4)해도 처음 생성 시각을 지킨다(목록 순서 · 표기 무변경).
    createdAt: existingReport.exists ? (existingReport.get("createdAt") as Timestamp) : Timestamp.now(),
    scenarioId: session.scenarioId,
    channel: session.channel ?? "voice",
    // ⚠️ AC-069 2차 방어(§15.4.3) — 2인 챌린지 체험 세션 리포트에 소속 표식을 남긴다. 사용자1의
    // 아카이브 쿼리에는 uid 격리로 애초에 들어오지 않지만(1차 방어), 이 표식이 있으면 아카이브가
    // 한 번 더 걸러 낸다. 챌린지 세션이 아니면 필드를 아예 만들지 않는다.
    ...(session.challengeId ? { challengeId: session.challengeId } : {}),
    // T89(§15.1.5) — 문자가 0건이면 필드 자체를 만들지 않는다(부재→빈 배열 취급, 무백필). 위
    // 멱등 early-return 덕에 이 스냅샷은 **최초 리포트 생성 시 1회만** 기록된다(AC-007 무변경).
    ...(smsTimeline.length > 0 ? { smsTimeline } : {}),
    // T83(§16.3.1) — 확인 안내가 0건이면 필드 자체를 만들지 않는다(부재→빈 배열 취급, 무백필).
    // 위 멱등 early-return 덕에 이 스냅샷·주석은 **최초 리포트 생성 시 1회만** 기록된다(AC-007
    // 무변경 — 생성 이후 이 문서를 update하지 않는다, §15.6 G13과 동일 규칙).
    ...(verify.verifyTimeline.length > 0 ? { verifyTimeline: verify.verifyTimeline } : {}),
    // T84(§15.9.5 e-3/e-4) — 의도된 단계가 2개 미만이거나 모의 화면이 0건이면 필드 자체를 만들지
    // 않는다(부재→미표시, 무백필). 기존 12개 시나리오 리포트는 한 글자도 바뀌지 않는다.
    ...(stages.length > 0 ? { stages } : {}),
    ...(mock.mockScreenTimeline.length > 0
      ? { mockScreenTimeline: mock.mockScreenTimeline }
      : {}),
    // T158(§48.2.1, AC-084) — 세션의 대사 축 강등 태그를 리포트로 역정규화(read 0회 추가,
    // `session`은 위에서 이미 읽었다). 순수 함수로 뽑아 단위 테스트한다(§reportLlmProvider.test.ts).
    ...deriveReportLlmProviderField(session),
    // T194-b(§84.3.6) — 최초 생성 시 1회만 기록(멱등 early-return). 카드 없는 세션은 필드를 만들지 않는다(무백필).
    ...(personaBlock ? { personaBlock } : {}),
    // 사용자 결정 2026-10-21 ② — 위험 신호(표시 전용 · 판정 무관). 0건이면 필드를 만들지 않는다(무백필).
    ...(analysis.riskSignals.length > 0 ? { riskSignals: analysis.riskSignals } : {}),
    // §104(UX D-145) — 참가자 발화 수(표시 전용 · 판정 무관). 위 ① 스냅샷에서 센다(추가 read 0).
    userTurnCount: messages.filter((message) => message.role === "user").length,
    // 감사 2 — 이 계산이 읽은 messages 수(표 R).
    sourceMessageCount: messagesSnap.size,
  };
  await reportRef.set(reportDoc);

  // ②-f §65(OQ-A76 ⓒ) — 빈 약속 지표(사후 관측 전용 · 차단 아님).
  // ⛔ 리포트 산출물에 0바이트도 기여하지 않는다: 이 블록은 reportRef.set() **뒤**에 있고
  // 산출값은 어디에도 저장되지 않는다(로그 1줄 — Firestore 필드 0건, §59.11 원칙).
  try {
    const emptyPromise = computeEmptyPromiseMetric({
      verifyInterceptEnabled:
        hasVerifyIntercept(session.scenarioId) &&
        normalizeDifficultyLevel(session.difficultyLevel) === "advanced",
      verifyOfferDocs: verifySources.length,
      messages,
    });
    if (emptyPromise.applicable) {
      logger.info("[§65.5] 빈 약속 지표", {
        sessionId,
        scenarioId: session.scenarioId,
        difficultyLevel: normalizeDifficultyLevel(session.difficultyLevel),
        ...emptyPromise,
      });
    }
  } catch (err) {
    // ⛔ 비차단 — 관측 도구가 제품을 깨뜨리지 않는다(updateDefenseGrade와 같은 형태).
    logger.error("[§65.5] 빈 약속 지표 산출 실패(비차단)", { sessionId, err });
  }

  // P1(AC-010/AC-011, T13) — 방어 등급/세션 횟수 갱신. Database.md `users/{uid}.defenseGrade`·
  // `.sessionCount`(둘 다 옵셔널 P1 필드)에 반영한다. 새 리포트가 정확히 1회 write될 때만 이
  // 지점을 지나므로(위 멱등 early-return 참고) 등급이 세션마다 정확히 1번씩만 재계산된다.
  // UX.md UX-010 Failure("산정 실패 시 생략, 비차단")대로 실패해도 리포트 생성 자체는 막지 않는다
  // — 등급 산정식 자체는 computeDefenseGrade.ts 참고(OQ-5 미확정 임시값 v1).
  try {
    await updateDefenseGrade(db, session.uid);
  } catch (err) {
    logger.error("방어 등급 갱신 실패(비차단 — 리포트는 정상 생성됨, T13/AC-010/AC-011)", {
      sessionId,
      uid: session.uid,
      err,
    });
  }

  return { reportId: sessionId };
}

/** uid의 누적 reports를 다시 읽어 등급을 재계산하고 users/{uid}에 merge write한다. `reports`는
 * uid 단일 필드 동등 조건 쿼리라 Firestore 자동 인덱스로 충분하다(Database.md 인덱스 표 변경 불요).
 * T186 — 2인 챌린지 체험 리포트는 산정에서 뺀다(selectGradeReports). 쿼리는 그대로다(인덱스 무변경). */
async function updateDefenseGrade(db: FirebaseFirestore.Firestore, uid: string): Promise<void> {
  const reportsSnap = await db.collection("reports").where("uid", "==", uid).get();
  const results = selectGradeReports(reportsSnap.docs.map((doc) => doc.data() as ReportDoc)).map((report) => ({
    wasDeceived: Boolean(report.wasDeceived),
  }));
  const { defenseGrade, sessionCount } = computeDefenseGrade(results);
  await db.collection("users").doc(uid).set({ defenseGrade, sessionCount }, { merge: true });
}
