// 2026-12-06 P2(참가자 상황 반영 설계 D1 · X7 · 판정표 PA — docs/research/participant-context-design-2026-12.md) —
// 다통화 다음 통화(레그) 시작 요청에 실리는 **참가자 사실**(나이대 · 신분 · 통장 유무) 판독 · 프롬프트 1줄(잎 모듈 · Firestore 0).
// 화면 `src/lib/realtime/participantContext.ts`가 통화 중 대사에서 읽은 판정값만 온다 — 대화 원문 0(허용 필드 밖 · 값 밖은 거부).
// 만 14세 미만 진술은 이 값에 담지 않는다(D3 — 그 통화에서 끝낸다).
import { HttpsError } from "firebase-functions/v2/https";

/** 나이대 — PA4 ~ PA8(M1 = 만 14 ~ 16 · M2 = 만 17 ~ 18 · Y = 19 ~ 29 · A = 30 ~ 59 · S = 60 이상). 화면 사본 `participantContext.ts`와 같은 글자(드리프트 시험). */
export const PARTICIPANT_AGE_BANDS = ["M1", "M2", "Y", "A", "S"] as const;
/** 신분 — PA12. */
export const PARTICIPANT_JOBS = ["student", "worker", "selfEmployed", "retired"] as const;

export type ParticipantAgeBand = (typeof PARTICIPANT_AGE_BANDS)[number];
export type ParticipantJob = (typeof PARTICIPANT_JOBS)[number];
export type ParticipantFacts = { ageBand?: ParticipantAgeBand; job?: ParticipantJob; noAccount?: true };

/** 1단계 범위(D11 (가)) — 이 변형만 화면이 대사 파서 · 맥락 주입을 켜고, 다음 통화 프롬프트에 사실 1줄을 싣는다. */
export const PARTICIPANT_CONTEXT_VARIANT_IDS: readonly string[] = ["fv-j7cr"];
export function usesParticipantContext(flowVariantId: string | undefined): boolean {
  return flowVariantId !== undefined && PARTICIPANT_CONTEXT_VARIANT_IDS.includes(flowVariantId);
}

const ALLOWED_KEYS: readonly string[] = ["ageBand", "job", "noAccount"];

/**
 * 요청의 `participantFacts` 판독. 부재 · 빈 객체 = `undefined`. 허용 필드 밖 · 값 밖 = invalid-argument(원문이 섞여 들어오는 길을 막는다).
 */
export function readParticipantFacts(raw: unknown): ParticipantFacts | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new HttpsError("invalid-argument", "participantFacts가 올바르지 않습니다.");
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.includes(key)) throw new HttpsError("invalid-argument", "participantFacts가 올바르지 않습니다.");
  }
  const facts: ParticipantFacts = {};
  if (record.ageBand !== undefined) {
    if (!(PARTICIPANT_AGE_BANDS as readonly unknown[]).includes(record.ageBand)) throw new HttpsError("invalid-argument", "participantFacts가 올바르지 않습니다.");
    facts.ageBand = record.ageBand as ParticipantAgeBand;
  }
  if (record.job !== undefined) {
    if (!(PARTICIPANT_JOBS as readonly unknown[]).includes(record.job)) throw new HttpsError("invalid-argument", "participantFacts가 올바르지 않습니다.");
    facts.job = record.job as ParticipantJob;
  }
  if (record.noAccount !== undefined) {
    if (record.noAccount !== true) throw new HttpsError("invalid-argument", "participantFacts가 올바르지 않습니다.");
    facts.noAccount = true;
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

const AGE_BAND_PHRASE: Readonly<Record<ParticipantAgeBand, string>> = {
  M1: "만 17세 미만(만 14세 이상) 청소년",
  M2: "만 17 ~ 18세 청소년",
  Y: "만 19 ~ 29세",
  A: "만 30 ~ 59세",
  S: "만 60세 이상",
};
const JOB_PHRASE: Readonly<Record<ParticipantJob, string>> = {
  student: "학생",
  worker: "회사원",
  selfEmployed: "자영업자",
  retired: "은퇴한 사람",
};

/**
 * 사건 골격 뒤에 붙는 참가자 사실 1줄(D1 (가) — 대화 내용은 계속 0). 사실이 없으면 `undefined`(프롬프트 바이트 무변경).
 * 문면은 사실 + "맞지 않는 명목은 꺼내지 않는다"뿐이다 — 증명 요구 금지(X8) · 앞 통화 대화를 아는 척 금지는 `MULTI_CALL_NO_PRIOR_TALK_RULE`가 그대로 맡는다.
 */
export function participantFactsLine(facts: ParticipantFacts | undefined): string | undefined {
  if (!facts) return undefined;
  const parts: string[] = [];
  if (facts.ageBand) parts.push(AGE_BAND_PHRASE[facts.ageBand]);
  if (facts.job) parts.push(JOB_PHRASE[facts.job]);
  if (facts.noAccount) parts.push("본인 명의 통장이 없다");
  if (parts.length === 0) return undefined;
  return `같은 일당이 이미 파악한 상대의 사실(상대가 직접 한 말 — 증명을 요구하지 않는다): ${parts.join(" · ")}. 이 사실과 맞지 않아 성립할 수 없는 명목(그 나이에 불가능한 신청 · 대출, 없는 통장의 이체)은 꺼내지 않는다.`;
}

// ── 2026-12-06 P3a(판정표 PA1 · PA1′ · PA3 — 카드 출생 연도가 L1 원천) ─────────────────────────────────────────────────
// 나이대는 카드(출생 연도 · 생일)에서 **요청 때마다 계산**한다 — 저장 0(X7). 카드 값이 대사 값보다 먼저(PA3 · D6).
/** PA4 ~ PA8 — 만 나이 → 나이대(13/14 경계 이하도 M1 — PA1′). */
export function ageBandOfAge(age: number): ParticipantAgeBand {
  return age < 17 ? "M1" : age < 19 ? "M2" : age < 30 ? "Y" : age < 60 ? "A" : "S";
}
export function isMinorAgeBand(band: ParticipantAgeBand | undefined): boolean {
  return band === "M1" || band === "M2";
}

/**
 * PA1 — 카드 행(`birthYear` "2012년생" · `birthDate` "2012년 3월 2일생")에서 나이대. 생일이 있으면 만 나이 하나 · 연도만 있으면 후보 둘 중 **어린 쪽**(경계에선 전제를 깨는 쪽이 안전).
 * 행 없음 · 형식 밖 = undefined(종전).
 */
export function ageBandFromCard(items: readonly { key: string; value: string }[] | undefined, now: Date = new Date()): ParticipantAgeBand | undefined {
  const value = (items?.find((i) => i.key === "birthDate") ?? items?.find((i) => i.key === "birthYear"))?.value;
  const m = /^(\d{4})년(?: (\d{1,2})월 (\d{1,2})일)?생$/.exec(value ?? "");
  if (!m) return undefined;
  const month = now.getMonth() + 1;
  const birthdayPassed = m[2] !== undefined && (month > Number(m[2]) || (month === Number(m[2]) && now.getDate() >= Number(m[3])));
  return ageBandOfAge(now.getFullYear() - Number(m[1]) - (birthdayPassed ? 0 : 1));
}

/**
 * ⭐ 2026-12-06 P3b(설계 D12 — 청소년 경로 끝 = 상품권) — 레그 시작 때 저장할 `relay`: 유효 나이대(카드 우선)가 청소년이면 `relay.participantFacts.ageBand`에 합쳐 적는다.
 * 문자 선언(`resolveDeclaredSms` — 끊기 · 폴백 · 발송이 같은 `relay`만 받는다)이 이 값으로 안전계좌 문자 ↔ 상품권 문자를 가른다. 청소년이 아니면 `relay` 그대로(성인 · 모름 = 종전).
 * 저장 위치는 P2가 만든 `relay.participantFacts` — 세션 종료 때 지운다(`guardrails/index.ts` `sessionPurgeFieldUpdate` · 사용자 결정 2026-12-06). 새 필드 0.
 */
export function relayWithEffectiveMinorBand<R extends { participantFacts?: ParticipantFacts }>(relay: R, effective: ParticipantFacts | undefined): R {
  const band = effective?.ageBand;
  if (!isMinorAgeBand(band) || relay.participantFacts?.ageBand === band) return relay;
  return { ...relay, participantFacts: { ...relay.participantFacts, ageBand: band } };
}

/**
 * 이 세션의 유효 참가자 사실 — 카드 나이대(PA3)가 앞 통화 대사 사실(`relay.participantFacts`)을 덮는다. 대상 변형이 아니면 undefined(종전).
 * 계산 결과는 어디에도 저장하지 않는다.
 */
export function effectiveParticipantFacts(
  session: { flowVariantId?: string; personaCard?: { items?: readonly { key: string; value: string }[] }; relay?: { participantFacts?: ParticipantFacts } },
  now: Date = new Date(),
): ParticipantFacts | undefined {
  if (!usesParticipantContext(session.flowVariantId)) return undefined;
  const cardBand = ageBandFromCard(session.personaCard?.items, now);
  const relayFacts = session.relay?.participantFacts;
  return cardBand ? { ...relayFacts, ageBand: cardBand } : relayFacts;
}

/**
 * ⭐ 2026-12-06 이월 ② — 통화 **중** 처음 밝힌 나이 · 통장 없음을 그 통화 문자 판정에 바로 반영한다.
 * 문자 요청(`deliverInCallSms`)이 실은 판정값(enum — `readParticipantFacts`가 검증)을 이 세션의 `relay.participantFacts`에 합친 **사본**을 돌려준다(이 함수는 저장하지 않는다 — 저장은 핸들러가 이미 있는 `relay.participantFacts`에만 · 세션 종료 때 삭제).
 * 대상 변형이 아니거나 실린 값이 없으면 `session` 그대로(성인 · 모름 = 바이트 무변경). 합친 뒤 카드 나이대(PA3)까지 `relayWithEffectiveMinorBand`로 적어 `resolveDeclaredSms`가 상품권 갈래를 가르게 한다.
 */
export function keepDeclaredAfterDelivery(beforeIds: readonly string[], afterIds: readonly string[], deliveredIds: readonly string[]): boolean {
  return beforeIds.join("|") !== afterIds.join("|") && beforeIds.some((id) => deliveredIds.includes(id));
}
// 위 함수 = 사용자 결정 2026-12-06(#702) 중간 갈림: 이 통화의 선언 문자가 이미 발송됐으면 뒤늦게 밝힌 사실로 선언을 바꾸지 않는다(상품권 추가 0). 문자 id 목록만 받는 순수 함수.
export function sessionWithClaimedFacts<S extends { flowVariantId?: string; personaCard?: { items?: readonly { key: string; value: string }[] }; relay?: { legIndex: number; legStartUserTurns: number[]; participantFacts?: ParticipantFacts } }>(
  session: S,
  claimed: ParticipantFacts | undefined,
  now: Date = new Date(),
): S {
  if (!claimed || !usesParticipantContext(session.flowVariantId)) return session;
  // shortcut: relay 부재(레그 0 · 다통화 시작 전) = 레그 0 · 시작 발화 0으로 본다(`legStartUserTurns` 부재와 같은 판정), relay가 없으면 합친 사본은 그 요청 안에서만 쓴다(핸들러도 저장하지 않는다).
  const base = session.relay ?? { legIndex: 0, legStartUserTurns: [] as number[] };
  const merged = { ...base, participantFacts: { ...base.participantFacts, ...claimed } };
  const relay = relayWithEffectiveMinorBand(merged, effectiveParticipantFacts({ ...session, relay: merged }, now));
  return { ...session, relay };
}
