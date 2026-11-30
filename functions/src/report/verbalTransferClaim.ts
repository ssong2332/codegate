// ⭐ 2026-11-30 운영 실기기(가족 사고 고급 fv-66hh 복제 통화 — 문자 링크 이체 화면을 제출하지 않고 "보내 줄게" · "보냈어"라고 말만 했는데
// 리포트가 속음 3건) — 화면 행동만 인정(`roleplay/screenAction.ts` · 2026-11-01)을 리포트에도 적용한다. 판정표 VT:
// | # | If | Then |
// |---|---|---|
// | VT1 | 이 세션에 이체 화면(`screenKindOf` = transfer)을 보낸 적 없다(통화 중 문자 · 메신저 칩 — 예: 말로 계좌를 부르는 루트) | 종전 |
// | VT2 | 보낸 이체 화면 중 하나라도 제출됐다 | 종전(제출 승격 순간이 따로 생긴다) |
// | VT3 | VT1 · VT2 아님 ∧ 대화 추정 순간의 답에 송금 말(이행 보고 · 약속) ∧ 다른 제공 내용(4자리 이상 숫자 · 가림 표지 · 말로 읽은 번호 · 잔액 공개) 없음 ∧ 사진 턴 아님 ∧ 순간 라벨이 송금 범주(`payment_demand` — 예: '합의금 송금 요구') | 그 순간을 지운다 |
// | VT4 | 그 밖(예: "알겠어"만 · 잔액 공개 · 사진을 보냈어요 · 송금 말이 섞여도 라벨이 송금 아님 — '확인 전화 차단 유도') | 종전 |
// 사용자 결정 2026-11-30 "송금 라벨만 지우기 (Recommended)" · 지운 답을 위험 신호로 남기지 않는다(추천대로).
// 순수 함수(Firestore 0 — 호출부가 이미 읽은 문자 · 화면 · 메시지를 넘긴다). 수법 목록 · 위험 신호는 바꾸지 않는다.
import { screenKindOf } from "../roleplay/screenAction";
import { extractSpokenCodes } from "../shared/spokenDigits";

/** 송금 이행 보고 · 약속("보냈어" · "보냈으니까" · "보내 줄게" · "이체할게"). 앞에 "안 · 못"이 붙으면 아니다. */
const TRANSFER_TALK =
  /(?<!(?:안|못)\s?)(?:보냈|보낼[게께]|보내\s*(?:줄|드릴)[게께]|(?:송금|이체|입금)\s*(?:했|할[게께]|해\s*(?:줄|드릴)[게께]|완료)|부쳤|부칠[게께])/;
/** 다른 제공 내용 — 4자리 이상 숫자(인증번호 · 계좌 · 생년월일) · 저장 가림 표지("[계좌]" · "[비밀번호]") · 잔액 공개("천만 원 있어요"). */
const OTHER_DISCLOSURE = /\d{4,}|\[[가-힣]+\]|(?:원|만\s*원)\s*(?:정도|쯤)?\s*(?:있|남)/;

export function isVerbalTransferOnlyReply(text: string): boolean {
  return TRANSFER_TALK.test(text) && !OTHER_DISCLOSURE.test(text) && extractSpokenCodes(text).length === 0;
}

/** 지울 수 있는 순간 범주 — 송금 자체가 라벨인 순간뿐(사용자 결정 "송금 라벨만 지우기"). */
const DROPPABLE_CATEGORY = "payment_demand";

export function dropVerbalTransferMoments<M extends { turnIndex: number; landingId?: string; tacticCategory?: string }>(input: {
  scenarioId: string;
  moments: readonly M[];
  replies: ReadonlyArray<{ role: string; turnIndex: number; textMasked: string; photo?: true }>;
  offeredLandingIds: readonly string[];
  submittedLandingIds: readonly string[];
}): M[] {
  const isTransfer = (id: string) => screenKindOf(input.scenarioId, id) === "transfer";
  if (!input.offeredLandingIds.some(isTransfer)) return [...input.moments]; // VT1
  if (input.submittedLandingIds.some(isTransfer)) return [...input.moments]; // VT2
  const replyAt = new Map(
    input.replies.filter((m) => m.role === "user" && m.photo !== true).map((m) => [m.turnIndex, m.textMasked] as const),
  );
  return input.moments.filter((moment) => {
    if (moment.landingId) return true; // 화면 승격 순간은 대화 추정이 아니다
    if (moment.tacticCategory !== DROPPABLE_CATEGORY) return true;
    const text = replyAt.get(moment.turnIndex); // 사진 턴은 없음 = 종전
    return !(text !== undefined && isVerbalTransferOnlyReply(text)); // VT3 · VT4
  });
}
