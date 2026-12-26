// 개인정보 수집 · 이용 고지 요약(점검표 2026-12-07 6 · L1: 목적 · 항목 · 보유 기간 · 거부 권리).
// 사실은 개인정보처리방침(src/lib/legal/legalContent.ts)과 같은 값이다 — 방침이 바뀌면 여기도 고친다(시험이 핵심 낱말을 대조).
// 순수 모듈(React 0) — 루트 테스트 러너가 그대로 읽는다.

export type CollectionNotice = { heading: string; rows: readonly { label: string; text: string }[] };

/** 본인 훈련(Google 로그인) 동의 화면. */
export const SELF_COLLECTION_NOTICE: CollectionNotice = {
  heading: "개인정보 수집 · 이용 안내",
  rows: [
    { label: "목적", text: "모의 통화·문자 훈련 진행, 결과 리포트 제공, 내 훈련 기록 보관" },
    {
      label: "항목",
      text: "Google 계정의 이름·이메일, 동의·연령 확인 기록, 훈련 중 통화 음성을 글로 옮긴 기록·대화 내용·리포트. '내 정보'는 직접 입력한 경우에만 수집합니다(선택)",
    },
    { label: "보유", text: "통화 녹음은 훈련이 끝나면 삭제합니다. 계정 정보·훈련 기록·리포트는 삭제를 요청하실 때까지 보관합니다" },
    {
      label: "거부",
      text: "동의하지 않으실 수 있으며, 동의하지 않으면 훈련을 이용할 수 없습니다. '내 정보' 입력은 하지 않아도 훈련할 수 있습니다",
    },
  ],
};

/** 본인 동의 화면의 체크칸 위 요약 셋(UX D-178) — 위 표와 EXTERNAL_TRANSFER_NOTICE에서만 뽑는다. 표를 고치면 여기도 고친다. 누르면 표로 내려간다. */
export const SELF_COLLECTION_GIST: readonly { label: string; text: string }[] = [
  { label: "모으는 것", text: "이름·이메일, 통화·대화 기록 등" },
  { label: "AI 처리", text: "외부 업체(국외 포함)로 전달" },
  { label: "지우는 때", text: "녹음은 훈련 끝, 기록은 요청 때" },
];

/** 가족 링크로 들어온 받는 분 동의 화면. */
export const RECIPIENT_COLLECTION_NOTICE: CollectionNotice = {
  heading: "개인정보 수집 · 이용 안내",
  rows: [
    { label: "목적", text: "보낸 분이 준비한 모의 통화·문자 훈련 진행과 결과 리포트 제공" },
    {
      label: "항목",
      text: "로그인 없이 만들어지는 임시 식별자, 훈련 중 통화 음성을 글로 옮긴 기록·대화 내용, 보낸 분이 입력해 둔 받는 분 정보(이름·출생연도 등)",
    },
    { label: "보유", text: "보낸 분의 기록에 있는 받는 분 정보는 동의하면 삭제됩니다. 받는 분의 훈련 기록은 삭제를 요청하실 때까지 보관합니다" },
    { label: "거부", text: "동의하지 않으면 훈련은 시작되지 않으며 아무 정보도 남지 않습니다. 이 화면을 닫으시면 됩니다" },
  ],
};

/** 외부 AI 업체(국외 포함) 전달 사실 — 방침 4항. */
export const EXTERNAL_TRANSFER_NOTICE =
  "훈련 중 대화 내용은 AI 처리를 위해 외부 업체(미국 등 국외 포함)로 전달됩니다. 자세한 내용은 개인정보처리방침을 확인해 주세요.";
