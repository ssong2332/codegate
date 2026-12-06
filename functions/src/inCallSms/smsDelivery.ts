// 통화 중 문자 **발송 실행** — 세 호출부(실시간 도구 · 텍스트 폴백 마커 · 백스톱)의 단일 통로(T191 문자 도달 조건
// 설계 · AC-099 (f) "3경로 동일" · 설계 금지 X4).
//
// 판정은 `smsGate.ts`의 `resolveSmsGate` 하나이고, 이 파일은 그 판정을 **도착 기록을 읽은 같은 트랜잭션 안에서**
// 돌린 뒤 허용일 때만 문서를 만든다. 트랜잭션인 이유: 모델 도구 호출과 백스톱 호출이 같은 순간에 서로 다른
// 목적으로 들어오면, 따로 읽고 따로 쓸 경우 둘 다 "직전 문자 없음"으로 판정해 간격(사용자 발화 ≥ 2)을 깬다.
//
// ⛔ 이 파일 밖에서 `inCallSms` 문서를 `create`하지 않는다(소스 스캔 — `deliverInCallSmsGateOrdering.test.ts`).
import { Timestamp } from "firebase-admin/firestore";
import type { InCallSmsItem } from "../scenarios/inCallSms";
import { findInCallSmsItem } from "../scenarios/inCallSms";
import { withSessionOtp } from "../scenarios/sessionOtp";
import type { FlowVariantSms, SmsPurpose } from "../scenarios/flowVariants";
import type { FamilyAddressPrompt } from "../scenarios/familyAddress";
import type { InCallSmsDoc, InCallSmsTriggerKind } from "../shared/types";
import { buildInCallSmsDoc } from "./buildDoc";
import { fitSmsBodyAmount, minorFitAnnounceLine, spokenFitAnnounceLine } from "../session/cardBalanceFit";
import { REMAINING_SAFE_TRANSFER_LANDING_ID } from "../scenarios/mockScreens";
import { priorSenderLabelOf, sessionSenderLabel } from "./senderLabel";
import { isAmountComparison, type AmountComparison } from "../roleplay/screenAction";
import type { DeliveredSmsRecord, SmsGateStatus } from "./smsGate";
import { resolveSmsGate } from "./smsGate";

/** 트랜잭션 안에서 할 수 있는 일 2가지(테스트가 메모리 가짜로 대체한다). */
export type SmsStoreTx = {
  listDelivered(): Promise<DeliveredSmsRecord[]>;
  create(smsId: string, doc: InCallSmsDoc): void;
};
export type SmsStore = {
  transact<T>(fn: (tx: SmsStoreTx) => Promise<T>): Promise<T>;
};

export type SmsDeliveryInput = {
  scenarioId: string;
  declared: readonly FlowVariantSms[];
  purpose: unknown;
  userTurns: number;
  /** "도착 시점까지 `messages`에 있는 scammer 문서 수"(`buildDoc.ts` 앵커 함수가 경로별로 계산한 값). */
  anchorScammerTurn: number;
  trigger: InCallSmsTriggerKind;
  /** §126 — 명시 요청(모델 도구 · 사기범 주장 백스톱)이면 문자 간 간격 1(`smsSpacingFor`). 부재 = 종전 2. */
  explicit?: boolean;
  /** 판정표 F(2026-11-08 · A1 · `smsGate.ts`) — 실시간 명시 요청이면 3행 하한에 `explicitNotBeforeUserTurns`. 부재 = 종전(텍스트 폴백). */
  explicitFloor?: boolean;
  /** 판정표 OC(2026-11-12 · `smsGate.ts`) — 주장 백스톱의 대상 목적(CL 판정 뒤). 부재 = 종전. */
  claimedPurposes?: readonly SmsPurpose[];
  /** §81 — 세션 가상 은행명(`resolveFictionalBankName`). 본문 자리표시자 치환 · `bankName`/`accountNumber` 필드의 원천. */
  fictionalBankName?: string;
  /** §114 — 세션 id. 인증번호 문자의 번호를 세션별로 바꾼다(`withSessionOtp`). 부재면 카탈로그 번호(종전). */
  sessionId?: string;
  /** ⭐ 2026-11-09 판정표 BL3 — 카드 잔액(원 · `cardBalanceWonFrom`). 부재 = 종전 금액. */
  cardBalanceWon?: number;
  /** ⭐ 2026-11-23 판정표 BL3′ B2 — 참가자가 말한 잔액(원 · `spokenBalanceWonFrom`으로 검증한 값). 카드 잔액이 없을 때만 쓴다. */
  spokenBalanceWon?: number;
  /** ⭐ 2026-12-06 P3a 판정표 PB1 · D5 — 청소년 상황값의 소액 요구 금액(`sessionMinorDemandWon`). 있으면 잔액형 문자 금액 = 이 값(카드 · 말한 잔액보다 먼저 · 챌린지 요구액 · 보관 계좌 문자는 그대로). 부재 = 종전. */
  minorDemandWon?: number;
  /** ⭐ C6 판정표 R — 보관 계좌 문자(`remaining-safe-transfer`)의 금액 원천(카드 · 말한 잔액보다 먼저 · 1만 원 미만 = 쓰지 않음). */
  custodyRemainingWon?: number;
  /** ⭐ W6+b 판정표 K1 — 챌린지 맞춤 요구액(`sessionChallengeCustom`). 있으면 문자 금액 = 이 값 · 말한 잔액(K3)으로 바꾸지 않는다(C5). 부재 = 종전. */
  demandWon?: number;
  /** ⭐ W6+b 판정표 R7 — 세션 호칭(`resolveFamilyAddressPrompt`). 문자 본문의 호칭 낱말도 맞바꾼다(손주 상품권 '할머니'). 부재 = 종전. */
  familyAddress?: FamilyAddressPrompt;
  /** 테스트 주입용(기본 `Timestamp.now()`). */
  now?: () => FirebaseFirestore.Timestamp;
};

export type SmsDeliveryResult =
  | { status: "delivered"; item: InCallSmsItem; declared: FlowVariantSms }
  | { status: Exclude<SmsGateStatus, "allowed">; declared?: FlowVariantSms };

/**
 * 판정 → (허용이면) 문서 생성. 문서에는 카탈로그 본문(`buildInCallSmsDoc`) 위에 기록 필드 3개
 * (`purpose`·`trigger`·`userTurnsAtArrival` — AC-099 (h))를 얹는다. 거부는 문서 0(호출부가 로그 1줄).
 */
export async function deliverSmsThroughGate(
  store: SmsStore,
  input: SmsDeliveryInput,
): Promise<SmsDeliveryResult> {
  return store.transact(async (tx) => {
    const delivered = await tx.listDelivered();
    const gate = resolveSmsGate({
      purpose: input.purpose,
      declared: input.declared,
      delivered,
      userTurns: input.userTurns,
      explicit: input.explicit,
      explicitFloor: input.explicitFloor,
      // 1-b′ — 모델 도구 호출이면 같은 목적의 앞 문자 화면 제출 전에는 앞 문자로 본다(사전 판정 `correctModelSmsPurpose`와 같은 값).
      modelTool: input.trigger === "model_tool",
      ...(input.claimedPurposes ? { claimedPurposes: input.claimedPurposes } : {}),
    });
    if (gate.status !== "allowed") {
      return { status: gate.status, ...(gate.item ? { declared: gate.item } : {}) };
    }
    const catalogItem = findInCallSmsItem(input.scenarioId, gate.item.smsId);
    // 선언이 카탈로그에 없으면 `resolveDeclaredSms`가 이미 걸렀다 — 방어적으로 거부(문서 0).
    if (!catalogItem) return { status: "not_allowed" };
    // §114 — 문서 본문 · Live 대조 1줄(호출부가 돌려받은 item으로 만든다)이 같은 세션 번호를 쓴다.
    let item = withSessionOtp(catalogItem, input.sessionId);
    const arrivedAt = (input.now ?? Timestamp.now)();
    // 판정표 BL3′ — 카드 잔액(B1)이 먼저 · 없으면 말한 잔액(B2). B3 — 말한 잔액으로 금액이 바뀌면 도착 지시에 새 금액 1줄(두 경로 같은 item을 돌려받는다).
    // W6+b C5 — 챌린지 요구액(K1)이 있으면 말한 잔액으로 문자 금액을 바꾸지 않는다(B3 안내 줄도 없음).
    // C6 판정표 R — 보관 계좌 문자는 남은 예금(R1 · R2)이 먼저(통화 1 출금이 이미 빠진 값).
    const custody =
      catalogItem.fakeLandingId === REMAINING_SAFE_TRANSFER_LANDING_ID && input.demandWon === undefined && (input.custodyRemainingWon ?? 0) >= 10_000
        ? input.custodyRemainingWon
        : undefined;
    const minorFit = custody === undefined && input.demandWon === undefined ? input.minorDemandWon : undefined; // 2026-12-06 P3a PB1 · D5
    const spoken = custody ?? (minorFit === undefined && input.cardBalanceWon === undefined && input.demandWon === undefined ? input.spokenBalanceWon : undefined);
    if (minorFit !== undefined && fitSmsBodyAmount(item.body, minorFit) !== item.body) {
      item = { ...item, announceInstruction: `${item.announceInstruction} ${minorFitAnnounceLine(minorFit)}` };
    } else if (spoken !== undefined && fitSmsBodyAmount(item.body, spoken) !== item.body) {
      item = { ...item, announceInstruction: `${item.announceInstruction} ${spokenFitAnnounceLine(spoken)}` };
    }
    const doc = buildInCallSmsDoc(item, arrivedAt, input.anchorScammerTurn, input.scenarioId, input.fictionalBankName, custody ?? minorFit ?? input.cardBalanceWon ?? spoken, {
      demandWon: input.demandWon,
      familyAddress: input.familyAddress,
    });
    tx.create(item.smsId, {
      ...doc,
      // 2026-11-08 판정표 L — 같은 번호로 먼저 온 문자가 있으면 그 이름(트랜잭션 안에서 읽은 목록 — 동시 발송도 같은 판정).
      senderLabel: sessionSenderLabel(doc.senderLabel, delivered),
      purpose: gate.item.purpose,
      trigger: input.trigger,
      userTurnsAtArrival: input.userTurns,
    });
    return { status: "delivered", item, declared: gate.item };
  });
}

/** Firestore 어댑터 — `sessions/{sid}/inCallSms` 전체(세션당 ≤3건)를 트랜잭션으로 읽는다(조회 1회 · 인덱스 0). */
export function firestoreSmsStore(
  db: FirebaseFirestore.Firestore,
  sessionRef: FirebaseFirestore.DocumentReference,
): SmsStore {
  const collection = sessionRef.collection("inCallSms");
  return {
    transact: (fn) =>
      db.runTransaction(async (transaction) =>
        fn({
          listDelivered: async () => {
            const snap = await transaction.get(collection);
            return snap.docs.map(toDeliveredRecord);
          },
          create: (smsId, doc) => {
            transaction.create(collection.doc(smsId), doc);
          },
        }),
      ),
  };
}

/** 트랜잭션 밖 단순 조회(백스톱 계획 · 폴백 제시 목록용). 판정 자체는 `deliverSmsThroughGate`가 다시 한다. */
export async function readDeliveredSms(
  sessionRef: FirebaseFirestore.DocumentReference,
): Promise<DeliveredSmsRecord[]> {
  const snap = await sessionRef.collection("inCallSms").get();
  return snap.docs.map(toDeliveredRecord);
}

function toDeliveredRecord(doc: FirebaseFirestore.QueryDocumentSnapshot): DeliveredSmsRecord {
  const at = doc.get("userTurnsAtArrival");
  return {
    smsId: doc.id,
    ...(typeof at === "number" ? { userTurnsAtArrival: at } : {}),
    // §108 — 끊기 4행 입력(C-1). 게이트 판정은 이 필드를 보지 않는다.
    ...(doc.get("landingSubmittedAt") ? { landingSubmitted: true as const } : {}),
    // 화면 행동만 인정(`roleplay/screenAction.ts`) — 이 문자가 여는 화면 id. 게이트 판정은 이 필드를 보지 않는다.
    ...(typeof doc.get("fakeLandingId") === "string" ? { fakeLandingId: doc.get("fakeLandingId") as string } : {}),
    // N1 — 이체 화면 제출의 요구액 대비 비교(값 밖 · 부재 = 키 없음).
    ...(isAmountComparison(doc.get("landingAmountComparison")) ? { landingAmountComparison: doc.get("landingAmountComparison") as AmountComparison } : {}),
    ...(doc.get("landingShortfallUncoverable") === true ? { landingShortfallUncoverable: true as const } : {}),
    // 2026-11-08 판정표 L — 발신 라벨 · 도착 시각(게이트 판정은 보지 않는다).
    ...priorSenderLabelOf((field) => doc.get(field)),
  };
}

/** 2026-11-08 판정표 L — 게이트 밖 두 지점(시작 문자 · 안내 문자)이 쓰는 같은 번호 이름 맞추기(트랜잭션 밖 단순 조회 · 실패 = 카탈로그 라벨). */
async function alignedSenderLabel(sessionRef: FirebaseFirestore.DocumentReference, catalogLabel: string): Promise<string> {
  try {
    const snap = await sessionRef.collection("inCallSms").get();
    return sessionSenderLabel(catalogLabel, snap.docs.map((d) => priorSenderLabelOf((field) => d.get(field))));
  } catch {
    return catalogLabel;
  }
}

/**
 * 화면 행동만 인정 — `sessions/{sid}/mockScreens` 문서의 응낙 · 제출 사실(트랜잭션 밖 단순 조회 · 세션당 문서 수는 카탈로그 항목 수 이하).
 * 읽기 실패는 빈 목록(= 아무 화면도 마치지 않음)으로 본다 — 말로만 주장한 쪽으로 기울지 않게(대화는 막지 않는다).
 */
export async function readMockScreenRecords(
  sessionRef: FirebaseFirestore.DocumentReference,
): Promise<{ landingId: string; consented: boolean; submitted: boolean; amountComparison?: AmountComparison; shortfallUncoverable?: true }[]> {
  try {
    const snap = await sessionRef.collection("mockScreens").get();
    return snap.docs.map((doc) => ({
      landingId: doc.id,
      consented: Boolean(doc.get("consentedAt")),
      submitted: Boolean(doc.get("submittedAt")),
      // N1 — 메신저 이체 화면 제출의 요구액 대비 비교(값 밖 · 부재 = 키 없음).
      ...(isAmountComparison(doc.get("amountComparison")) ? { amountComparison: doc.get("amountComparison") as AmountComparison } : {}),
      ...(doc.get("shortfallUncoverable") === true ? { shortfallUncoverable: true as const } : {}),
    }));
  } catch {
    return [];
  }
}

/**
 * §142 PR-4(R2 · 사용자 승인 설계 #470 D9) — 시작 문자(변형 `openerSmsId`)를 세션 생성 시점에 도착시킨다. 게이트 밖(선언 밖 · 발화 0)이라
 * 판정 없이 쓰지만, 문서를 만드는 지점은 이 파일 하나로 둔다(G537/X4). 이미 있으면 덮어쓰지 않는다(`create`).
 */
export async function deliverOpenerSms(
  sessionRef: FirebaseFirestore.DocumentReference,
  item: InCallSmsItem,
  now: FirebaseFirestore.Timestamp,
  scenarioId: string,
  fictionalBankName?: string,
): Promise<void> {
  const doc = buildInCallSmsDoc(item, now, 0, scenarioId, fictionalBankName);
  await sessionRef
    .collection("inCallSms")
    .doc(item.smsId)
    .create({ ...doc, senderLabel: await alignedSenderLabel(sessionRef, doc.senderLabel), userTurnsAtArrival: 0 });
}

/**
 * ⭐ PR-B(2026-11-07 · 기관 사칭 고급 3통화 — 설계 §6) — 사기범이 아닌 쪽이 보내는 **안내 문자**(대출 실행 확인 결과 = 실행 → 가상 캐피탈의 입금 안내)를
 * 그 순간 도착시킨다. 게이트 밖(선언 밖 · 모델 도구 밖)이지만 문서를 만드는 지점은 이 파일 하나다(G537/X4 — `deliverOpenerSms`와 같은 꼴).
 * 이미 있으면 덮어쓰지 않는다(`create` — 두 번 불러도 한 통).
 */
export async function deliverServerNoticeSms(
  sessionRef: FirebaseFirestore.DocumentReference,
  item: InCallSmsItem,
  now: FirebaseFirestore.Timestamp,
  scenarioId: string,
  userTurns: number,
  fictionalBankName?: string,
): Promise<void> {
  const doc = buildInCallSmsDoc(item, now, 0, scenarioId, fictionalBankName);
  await sessionRef
    .collection("inCallSms")
    .doc(item.smsId)
    .create({ ...doc, senderLabel: await alignedSenderLabel(sessionRef, doc.senderLabel), userTurnsAtArrival: Math.max(0, Math.floor(userTurns)) });
}
