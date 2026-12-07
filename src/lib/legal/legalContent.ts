// 법적 고지 초안(개인정보처리방침 · 이용약관 · 문의) — 외부 점검 2026-10-21 "법적 문제" 대응.
//
// ⛔ 초안이다. 법률 자문을 거친 확정 문구가 아니다 — 화면 맨 위에 DRAFT_NOTICE를 반드시 띄운다.
// ⛔ 운영자명 · 연락처 · 시행일은 사용자가 준 값만 쓴다(지어내지 않는다) — 2026-11-01 사용자 제공(OPERATOR_INFO).
// ⛔ 수집 항목 · 보존 기간은 코드의 실제 값이다. 값이 바뀌면 여기도 고친다(근거는 각 항목 주석).
//
// 순수 모듈이다(React · Firebase import 0건) — 루트 테스트 러너가 그대로 읽는다.

/**
 * 법적 고지 링크 노출 스위치 — 사용자 결정 2026-10-21(DECISIONS #205)로 숨겼다가, 2026-11-01 사용자가 운영자 정보를 주어
 * 다시 켰다(외부 점검 "개인정보처리방침이 없어요" 대응). 끄면 고지 화면 3개의 `robots` noindex(LEGAL_ROBOTS)가 함께 걸린다.
 */
export const SHOW_LEGAL_LINKS = true;

/** 링크를 숨긴 동안에는 고지 화면 3개를 검색엔진에서 뺀다 — SHOW_LEGAL_LINKS가 false일 때만 noindex. */
export const LEGAL_ROBOTS = SHOW_LEGAL_LINKS ? undefined : { index: false, follow: false };

/** 운영자 정보 — 2026-11-01 사용자 제공 값 그대로. */
export const OPERATOR_INFO = {
  operator: "박수홍",
  email: "asg21274@gmail.com",
  officer: "박수홍(운영자)",
  effectiveDate: "2026년 11월 1일",
} as const;

/**
 * UX-03(외부 보안 점검 2026-11-01) — 본문 줄 안의 운영자 이메일을 `mailto:` 링크로 그리기 위해 나눈다.
 * 운영자 이메일이 없는 줄은 null(그대로 텍스트). 링크 대상은 OPERATOR_INFO.email 하나뿐이다(지어낸 주소 0).
 */
export function splitOperatorEmail(text: string): { before: string; email: string; href: string; after: string } | null {
  const at = text.indexOf(OPERATOR_INFO.email);
  if (at < 0) return null;
  return {
    before: text.slice(0, at),
    email: OPERATOR_INFO.email,
    href: `mailto:${OPERATOR_INFO.email}`,
    after: text.slice(at + OPERATOR_INFO.email.length),
  };
}

export const DRAFT_NOTICE =
  "이 문서는 초안입니다. 법률 검토 전이며, 검토 뒤 문구가 바뀔 수 있습니다.";

export type LegalSection = {
  heading: string;
  paragraphs?: readonly string[];
  items?: readonly string[];
  /** 법률 검토가 특히 필요한 곳 — 화면에 "검토 필요" 표식을 붙인다. */
  reviewNeeded?: boolean;
};

export type LegalDocument = { title: string; intro: string; sections: readonly LegalSection[] };

// 챌린지(가족에게 보내기) 링크 만료 3일 · 복제 음성 보존 3일(DECISIONS #258) — functions/src/shared/constants.ts
// CHALLENGE_FREE_LINK_EXPIRY_MS · CHALLENGE_DEFAULT_RETENTION_MS. 테스트가 두 값을 대조한다.
export const CHALLENGE_LINK_EXPIRY_DAYS = 3;
export const CHALLENGE_RETENTION_DAYS = 3;

export const PRIVACY_POLICY: LegalDocument = {
  title: "개인정보처리방침",
  intro: `${OPERATOR_INFO.operator}(이하 "운영자")는 금융사기 예방 훈련 서비스(이하 "서비스")를 제공하면서 아래와 같이 개인정보를 처리합니다.`,
  sections: [
    {
      heading: "1. 수집하는 항목",
      items: [
        // src/lib/auth/userProfile.ts — uid · displayName · email · 가입/최근 로그인 시각. 프로필 사진은 저장하지 않는다.
        "Google 로그인 정보: 계정 식별자, 가입·최근 로그인 시각. 이름·이메일 주소는 로그인 계정 정보(Firebase 인증)로 보관되며 훈련 기록 문서에는 따로 복사해 저장하지 않습니다 (프로필 사진은 저장하지 않습니다)",
        // src/app/challenge/join/page.tsx — signInAnonymously
        "가족이 보낸 훈련 링크로 체험할 때: 로그인 없이 만들어지는 임시 식별자(익명 식별자)",
        // src/lib/consent · src/lib/age/verifyAge.ts — 생년월일은 받지 않는다.
        "이용 동의 기록(동의 여부·시각·문구 버전), 만 14세 이상 확인 여부 (생년월일은 받지 않습니다)",
        // sessions/{sid}/messages.textMasked · reports · rewindAttempts.answerMasked
        "훈련 기록: 문자 대화 내용과 통화 음성을 글로 옮긴 기록, 훈련 결과 리포트, 다시 해 보기 답변. 저장할 때 이메일 주소·주민등록번호 형식·전화번호·8자리 이상 숫자(계좌번호 등)는 자동으로 가리지만, 이름이나 말로 풀어 쓴 숫자는 가리지 못합니다",
        // Storage users/{uid}/sessions/{sid}/voice_input.webm
        "목소리 녹음: 녹음 기능을 쓸 때 올린 녹음 파일",
        // personaCard — 이름 · 출생연도 · 생일(월·일) · 사는 지역 · §93 하는 일 · 자녀 이름·학년·학원(협박형 훈련)
        "'내 정보' 카드: 훈련을 실감 나게 하려고 직접 입력한 이름, 출생연도, 생일(월·일), 사는 지역, 하는 일, 자녀 이름·학년·다니는 학원 종류(훈련에 따라 일부 항목만). 가족에게 훈련을 보낼 때는 받는 분에 대해 같은 항목을 입력할 수 있습니다",
        "가족에게 보내기: 보내는 분이 정한 표시 이름, 훈련 링크 정보(링크 값은 원문이 아닌 변환값으로만 저장합니다)",
      ],
    },
    {
      heading: "2. 이용 목적",
      items: [
        "로그인과 본인 훈련 기록 보관",
        "AI가 사기범 역할을 맡는 모의 통화·문자 훈련 진행",
        "훈련 결과 리포트와 대처 조언 제공",
        "가족에게 훈련 링크 보내기와 결과 확인",
        "서비스 악용 방지와 오류 확인",
      ],
    },
    {
      heading: "3. 보유 기간과 파기",
      items: [
        // functions/src/guardrails/purge.ts — 세션 종료 시 해당 세션 Storage 경로 삭제
        "목소리 녹음 파일: 해당 훈련이 끝나면 바로 삭제합니다",
        // §144 · DECISIONS #257 — functions/src/challenge/voiceProfiles.ts
        "가족에게 보내기용 목소리(목소리 프로필): 저장할 때 동의를 받고 고른 기간(7일 또는 30일) 동안만 보관하며, 최대 3개까지 저장합니다. 기간이 끝나면 자동으로 삭제하고(하루 한 번 정리), 언제든 직접 삭제할 수 있습니다. 삭제하면 그 목소리로 만든 훈련 링크도 함께 삭제되고, 이미 끝난 훈련은 결과만 남기고 목소리 정보를 삭제합니다",
        `가족에게 보내기: 훈련 링크는 ${CHALLENGE_LINK_EXPIRY_DAYS}일 뒤 만료됩니다. 보낸 지 ${CHALLENGE_RETENTION_DAYS}일이 지나면 연결된 목소리 정보와 받는 분 정보 카드를 삭제합니다(하루 한 번 정리). 받는 분이 동의하면 그 시점에 보낸 쪽 기록의 받는 분 정보 카드를 지우되, 받는 분의 훈련 기록에는 사본이 남습니다`,
        // F6 — functions/src/shared/constants.ts CHALLENGE_CONSENT_MIN_EXPERIENCE_MS(판정표 CR)
        "받는 분이 보관 기간이 끝날 무렵 동의하면, 훈련할 수 있도록 동의 뒤 최대 1시간 더 보관될 수 있습니다",
        // docs/Database.md — 세션 · 메시지 · 리포트 삭제 코드 없음
        "계정 정보, 훈련 기록, 리포트: 자동 삭제 기한을 두지 않고, 이용자가 삭제할 때까지 보관합니다. '내 정보' 화면의 '기록 삭제 · 탈퇴'에서 언제든 삭제할 수 있으며, 삭제하면 복구할 수 없습니다. 삭제 기록(어떤 파일을 지웠는지만 남는 폐기 로그)도 함께 지웁니다",
        "파기할 때는 복구할 수 없는 방법으로 전자 기록을 삭제합니다",
      ],
      reviewNeeded: true,
    },
    {
      heading: "4. 처리 위탁과 국외 이전",
      paragraphs: [
        "서비스는 아래 외부 서비스를 이용합니다. 이 서비스들은 국외(주로 미국)에서 정보를 처리할 수 있습니다. 아래 표의 업체·이전 항목·이용 목적은 서비스 코드로 확인한 내용이며, 이전 국가·보유 기간 등 코드로 확인하지 못한 칸은 '확인 중'으로 표시했습니다. 국외 이전을 원하지 않으면 서비스를 이용하지 않을 수 있으며(이용하지 않으면 해당 업체로 정보가 전달되지 않습니다), 이전 시기·방법은 서비스를 이용하는 시점에 네트워크(인터넷 전송)로 전달됩니다.",
      ],
      items: [
        // functions region 미지정 = us-central1
        "Google LLC (Firebase): 로그인, 데이터 저장, 파일 저장, 서버 기능 실행 — 이용자 계정·훈련 기록·녹음 파일 전부. 서버 기능은 미국(us-central1) 리전에서 실행됩니다. 보유 기간: 3항과 같습니다",
        "Google LLC (Gemini API): AI 대화 생성, 실시간 통화 음성 처리, 리포트 작성 — 통화 중 음성과 대화 내용, '내 정보' 카드. 이전 국가·보유 기간: 확인 중",
        "Google LLC (Cloud Text-to-Speech): 일반 통화에서 사기범 대사를 음성으로 바꾸기 — 사기범 대사 글(대사에 '내 정보' 카드의 이름 등이 섞일 수 있음). 이전 국가·보유 기간: 확인 중",
        // functions/src/llm/claudeClient.ts — 메신저 사기범 대사 1차 공급자. 이름 · 생년월일은 가명으로 바꿔 보낸다(piiPseudonymizer.ts).
        "Anthropic, PBC (Claude): 문자(메신저) 훈련에서 사기범 대사 생성 — 대화 내용과 '내 정보' 카드. 이름·생년월일은 가명으로 바꿔 전달합니다. 이전 국가·보유 기간: 확인 중",
        "Groq, Inc.: Gemini가 응답하지 않을 때 AI 대화 예비 처리 — 대화 내용. 이전 국가·보유 기간: 확인 중",
        // functions/src/voice/gsvProvider.ts — 서명 URL(10분)로 Modal이 녹음을 받아 가 대본 줄을 인식 · 참조 조각을 돌려준다. 조각은 우리 Storage에 저장(Modal 쪽 저장 0 — 서비스 주석).
        "Modal Labs, Inc.: 가족에게 보낼 '내 목소리' 복제 — 녹음 파일이 임시 접근 주소(10분 유효)로 전달되고, 복제 통화에서는 사기범 대사 글이 전달되어 목소리로 합성됩니다. 운영자는 Modal 쪽에 저장하지 않도록 구성했지만 업체 측 처리는 확인 중입니다. 이전 국가: 확인 중",
        "ElevenLabs, Inc.(미국): 프리미엄 목소리를 고른 통화에서 사기범 대사를 음성으로 바꾸기 — 사기범 대사 글이 전달되며, 대사에 '내 정보' 카드에 넣은 이름 등이 섞일 수 있습니다. 운영자가 설정한 경우 일부 실시간 통화 음성 처리에도 쓸 수 있습니다",
        // src/app/globals.css 1-2 — 글꼴 CDN 요청 = 방문자 IP 전달(개인 식별 정보 아님 · 접속 기록)
        "Google Fonts(Google LLC) · jsDelivr(CDN): 화면 글꼴 내려받기 — 방문자의 IP 주소와 브라우저 정보가 글꼴 요청과 함께 전달됩니다",
      ],
      reviewNeeded: true,
    },
    {
      heading: "5. 이용자의 권리",
      paragraphs: [
        "이용자는 언제든 자신의 개인정보 열람, 정정, 삭제, 처리 정지를 요청할 수 있습니다. 로그인한 이용자는 '내 정보' 화면의 '기록 삭제 · 탈퇴'에서 훈련 기록 삭제와 계정 삭제를 직접 할 수 있습니다. 로그인 없이 가족 링크로 체험하신 분 등 앱 안에서 삭제할 수 없는 경우에는 아래 문의처로 요청해 주시면 처리합니다.",
      ],
    },
    {
      heading: "6. 만 14세 미만",
      paragraphs: ["서비스는 만 14세 이상만 이용할 수 있습니다. 처음 이용할 때 만 14세 이상인지 확인합니다."],
    },
    {
      heading: "7. 자동 수집 장치",
      paragraphs: [
        "광고·방문 분석 도구를 쓰지 않습니다. 서비스 제공 과정에서 Google(Firebase)이 접속 기록(IP 주소 등)을 처리할 수 있습니다. 서비스는 아래 브라우저 저장소를 기능 수행에만 씁니다.",
      ],
      items: [
        "로그인 유지: Firebase 로그인 라이브러리가 기기에 로그인 정보를 저장합니다(저장 방식은 라이브러리 기본값 — 서비스 코드에서 따로 설정하지 않음)",
        "기기 화면 모양 선택과 다크 모드 안내 닫음 표시: 브라우저 영구 저장소(localStorage)",
        "진행 중인 훈련 상태(선택한 시나리오·난이도, 진행 중인 세션 번호, 통화 기록 임시 백업 등): 브라우저 탭 저장소(sessionStorage) — 탭을 닫으면 사라집니다",
        "저장소를 거부하려면 브라우저 설정에서 사이트 데이터 저장을 끄거나 삭제하면 됩니다. 로그인 유지 저장소를 막으면 로그인이 유지되지 않아 서비스를 쓸 수 없습니다",
      ],
      reviewNeeded: true,
    },
    {
      heading: "8. 개인정보 보호책임자",
      items: [`책임자: ${OPERATOR_INFO.officer}`, `연락처: ${OPERATOR_INFO.email}`],
    },
    {
      heading: "9. 시행일",
      paragraphs: [`이 방침은 ${OPERATOR_INFO.effectiveDate}부터 적용합니다.`],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDocument = {
  title: "이용약관",
  intro: `이 약관은 ${OPERATOR_INFO.operator}(이하 "운영자")가 제공하는 금융사기 예방 훈련 서비스(이하 "서비스")의 이용 조건을 정합니다.`,
  sections: [
    {
      heading: "1. 서비스의 성격",
      items: [
        "서비스는 교육용 모의 훈련입니다. AI가 사기범 역할을 맡아 앱 화면 안에서만 전화와 문자를 재현합니다",
        "진짜 전화·문자가 걸려 오지 않으며, 실제 돈이나 금융 거래는 오가지 않습니다",
        "훈련에 나오는 기관명·화면은 교육을 위한 재현이며 해당 기관과 관계가 없습니다",
      ],
    },
    {
      heading: "2. 이용 자격과 계정",
      items: [
        "만 14세 이상만 이용할 수 있습니다",
        "본인 훈련은 Google 계정으로 로그인해 이용합니다. 가족이 보낸 링크는 로그인 없이 체험할 수 있습니다",
      ],
    },
    {
      heading: "3. 금지 행위",
      items: [
        "서비스 내용이나 AI 대화를 실제 사기·사칭에 이용하는 행위",
        "받는 분의 동의 없이, 또는 괴롭힐 목적으로 훈련 링크를 보내는 행위",
        "다른 사람의 정보를 허락 없이 '내 정보' 카드에 입력하는 행위",
        "서비스를 비정상적으로 호출하거나 보안 장치를 우회하는 행위",
      ],
    },
    {
      heading: "4. AI 생성 내용의 한계",
      paragraphs: [
        "훈련 대화와 리포트는 AI가 만든 내용이라 틀리거나 부정확할 수 있습니다. 실제 금융 판단의 근거로 쓰지 마시고, 실제 피해가 의심되면 경찰(112)이나 금융감독원(1332)에 바로 연락하세요.",
      ],
    },
    {
      heading: "5. 서비스 변경과 중단",
      paragraphs: ["운영자는 서비스 내용을 바꾸거나 중단할 수 있으며, 중요한 변경은 서비스 화면으로 알립니다."],
      reviewNeeded: true,
    },
    {
      heading: "6. 책임의 제한",
      paragraphs: [
        "운영자는 관련 법령이 허용하는 범위에서, 무료로 제공하는 교육용 서비스의 이용으로 생긴 손해에 대해 고의 또는 중대한 과실이 없는 한 책임을 지지 않습니다.",
      ],
      reviewNeeded: true,
    },
    {
      heading: "7. 이용 제한과 계정 해지",
      items: [
        "3항의 금지 행위가 확인되면 운영자는 해당 이용을 제한하거나 훈련 링크를 무효로 할 수 있습니다",
        "이용자는 언제든 서비스 이용을 그만둘 수 있으며, 계정과 기록 삭제는 개인정보처리방침 5항의 방법으로 요청합니다",
      ],
      reviewNeeded: true,
    },
    {
      heading: "8. 약관의 변경",
      paragraphs: ["운영자는 약관을 바꿀 때 시행일 7일 전부터 서비스 화면으로 알립니다. 이용자에게 불리한 변경도 같은 방법으로 알립니다."],
      reviewNeeded: true,
    },
    {
      heading: "9. 준거법과 관할",
      paragraphs: ["이 약관과 서비스 이용에는 대한민국 법을 적용하고, 분쟁은 민사소송법에 따른 관할 법원에서 해결합니다."],
      reviewNeeded: true,
    },
    {
      heading: "10. 문의와 시행일",
      items: [`문의: ${OPERATOR_INFO.email}`, `시행일: ${OPERATOR_INFO.effectiveDate}`],
    },
  ],
};

export const CONTACT_INFO: LegalDocument = {
  title: "문의",
  intro: "서비스 이용, 개인정보 삭제 요청, 오류 신고는 아래로 연락해 주세요.",
  sections: [
    {
      heading: "운영자 연락처",
      items: [`운영자: ${OPERATOR_INFO.operator}`, `이메일: ${OPERATOR_INFO.email}`],
    },
    {
      heading: "실제 사기 피해가 의심될 때",
      paragraphs: ["이 서비스는 훈련용입니다. 실제 피해가 의심되면 아래로 바로 연락하세요."],
      items: ["경찰: 112", "금융감독원: 1332"],
    },
  ],
};
