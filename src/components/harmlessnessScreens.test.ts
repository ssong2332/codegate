// T86 — 클라이언트 **화면**(모의 사기 표면)의 무해화 금지 패턴 스캔 + 신규 화면 우회 방지 게이트
// (AC-075 (b)(c), AC-072/AC-032/AC-045).
//
// **왜 별도 파일인가.** `mockScreenCopy.test.ts`(T84)는 `MessengerFakeLanding.tsx` **한 파일**의
// 구조 불변식과 카탈로그 문구 드리프트를 고정한다. 이 파일이 채우는 것은 두 가지다:
//   ① 그 파일의 실존 앱명 목록이 **8개짜리 사본**이라 서버 정본(31개)과 드리프트한다.
//   ② `src/components`에 **새 화면 파일**이 생겨도 아무 검사도 타지 않는다(기존 형제 파일 검사는
//      `/landing|install|mockup/` 이름 규칙에 걸리는 것만 본다).
//
// **왜 소스 텍스트를 읽는가.** `functions/`와 `src/`는 별도 TS 빌드 루트라 import로 공유할 수 없다
// (publicMeta 미러·mockScreenCopy 드리프트 검사와 같은 상황). 그래서 서버의 정본 목록을 **소스
// 텍스트에서 파싱해** 쓴다 — 사본을 하나 더 만들지 않기 위해서다.
//
// ⚠️ 이 테스트가 실패하면 검사를 완화하지 말고 화면 문구·코드를 고쳐라.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parseTsx, parseTsxFile } from "../lib/sourcescan/scanSource.ts";

const CANONICAL_PATH = "functions/src/scenarios/__tests__/harmlessnessPatterns.ts";
const canonicalSource = readFileSync(CANONICAL_PATH, "utf8");

/** 주석을 제외한 실제 코드만 본다 — 이 저장소는 "왜 하면 안 되는가"를 주석에 금지어로 적는다. */
function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** 서버 정본 파일에서 `export const NAME ... = [ ... ];` 배열 블록의 소스 텍스트를 잘라낸다. */
function canonicalArrayBlock(constName: string): string {
  const start = canonicalSource.indexOf(`export const ${constName}`);
  assert.ok(start > 0, `${CANONICAL_PATH}에 ${constName}이 없다 — 정본이 옮겨졌는지 확인하라`);
  // ⚠️ **대입 `=` 뒤의 `[`를 찾아야 한다.** 선언이 `: readonly RegExp[] = [` 형태라 단순히
  // 첫 `[`를 잡으면 **타입 표기 `RegExp[]`의 대괄호**에 걸려 블록이 `] = [` 부터 시작한다.
  // (문자열 목록은 블록 전체를 정규식으로 훑어 티가 안 났고, 정규식 목록에서 파싱 못 한 줄을
  //  실패로 바꾸자 그제서야 드러났다 — "조용히 건너뛰기"가 왜 위험한지의 실례다.)
  const assign = canonicalSource.indexOf("=", start);
  const open = canonicalSource.indexOf("[", assign);
  const close = canonicalSource.indexOf("];", open);
  assert.ok(assign > 0 && open > assign && close > open, `${constName} 배열 리터럴을 파싱하지 못했다`);
  return codeOnly(canonicalSource.slice(open + 1, close));
}

/** `[ "a", "b" ]` 형태의 문자열 리터럴 목록. */
function canonicalStringList(constName: string): string[] {
  return [...canonicalArrayBlock(constName).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/**
 * `[ /x/i, /y/ ]` 형태의 **정규식 리터럴** 목록.
 *
 * ⚠️ **왜 파싱해서 쓰는가(T86 reviewer Minor 1)**: 최초 작성에서는 이 배열을 손으로 베껴 뒀는데,
 * 그러면 정본에 규칙이 늘어도 **클라 화면 스캔만 조용히 뒤처진다**(`REAL_WORLD_APP_NAMES`에는
 * 상위집합 검사를 붙여 놓고 정작 정규식 쪽엔 없었다). `functions/`와 `src/`는 별도 TS 빌드 루트라
 * import로 공유할 수 없으므로(publicMeta 미러·mockScreenCopy 드리프트 검사와 같은 상황),
 * **소스 텍스트에서 파싱해 그대로 쓴다** — 사본이 아예 존재하지 않으므로 드리프트도 없다.
 */
function canonicalPatternList(constName: string): RegExp[] {
  const patterns: RegExp[] = [];
  for (const line of canonicalArrayBlock(constName).split(/\r?\n/)) {
    // ⚠️ **파싱 못 한 줄을 조용히 건너뛰지 않는다**(QA Minor 2와 같은 부류의 결함). 건너뛰면
    // 정본에 규칙이 있는데도 클라 화면 스캔만 좁아지고, 그 사실이 어디에도 드러나지 않는다.
    // 배열 블록 안의 내용 있는 줄은 **전부** 정규식 리터럴이어야 한다(주석은 이미 제거됐다).
    if (line.trim() === "") continue;
    const m = /^\s*\/(.+)\/([a-z]*),\s*$/.exec(line);
    assert.ok(
      m,
      `${constName}: 정규식 리터럴로 파싱할 수 없는 줄이 있다 — 건너뛰면 클라 스캔이 ` +
        `조용히 좁아진다. 파서를 넓히거나 한 줄 한 원소 서식을 지켜라: ${line.trim()}`,
    );
    patterns.push(new RegExp(m[1], m[2]));
  }
  return patterns;
}

const REAL_WORLD_APP_NAMES = canonicalStringList("REAL_WORLD_APP_NAMES");

/**
 * 화면 코드에 나타나면 안 되는 스토어·설치·원격제어·가로채기 표기 — **정본에서 그대로 가져온다.**
 * 정본에 규칙이 하나 늘면 클라 화면 스캔도 같은 순간 넓어진다(손으로 갱신할 자리 없음).
 *
 * ⚠️ 정본의 나머지 두 패턴군은 여기 쓰지 않는다: `operationalPayload`(8자리+ 숫자)는 React 코드의
 * 타임스탬프·해시에 우연히 걸리고, 실존 앱명·기관명은 위 `REAL_WORLD_APP_NAMES` 스캔이 맡는다
 * (기관명은 클라 코드에서 금지 대상이 아니다 — 사칭 대상 라벨은 서버 카탈로그에서 내려온다).
 */
const SCREEN_FORBIDDEN_PATTERNS: RegExp[] = [
  ...canonicalPatternList("STORE_AND_INSTALL_PATTERNS"),
  ...canonicalPatternList("REMOTE_CONTROL_PROCEDURE_PATTERNS"),
  ...canonicalPatternList("INTERCEPTION_MEANS_PATTERNS"),
];

// ── (c) 화면 등록부 게이트 ───────────────────────────────────────────────────
//
// `src/components/*.tsx`가 늘면 여기서 걸린다. 값이 `true`면 위 금지 패턴 스캔을 탄다.
// `false`면 **왜 모의 사기 표면이 아닌지**를 이름 옆 주석으로 남긴다.
const CLIENT_SCREEN_INVENTORY: Record<string, boolean> = {
  // 참가자에게 "사기 상황"을 그리는 화면 — 전부 스캔 대상이다.
  "MessengerFakeLanding.tsx": true, // 가짜 랜딩 + 모의 앱 설치(UX-023, T84)
  "MessengerChatRoom.tsx": true, // 메신저 대화방(UX-022 · §121.4 PR-2로 라우트 본문을 옮김) — 사기범 말풍선 · 링크 칩을 그린다
  "MessengerProfileSheet.tsx": true,
  "LeaveTrainingDialog.tsx": false, // T-BACK1 뒤로가기 확인 창("훈련을 그만둘까요?") — 고정 안내 문구뿐 · 사기 표면 아님
  "RingControls.tsx": false, // 2026-12-24 수신 화면 받기 · 거절(조작만 — 사기 문구 0)
  "CallLegScreens.tsx": false, // §142 통화 사이 화면(전화 앱 다이얼 · 연결 중 · 진짜 기관 자동 안내) — 사기 표면이 아니다(자동 안내 문구는 서버 번호부 · 사기 문구 0)
  "VoiceTalkDialScreen.tsx": true, // §123 카톡형 보이스톡 발신 화면(UX D-156) — 사기범 이름을 그린다 // 카톡형 상대 프로필 시트(§95 · UX D-138) — 사기범 이름을 그린다
  "InCallSmsOverlay.tsx": true, // 통화 중 문자 오버레이(UX-027, T68)
  "BankAppOverlay.tsx": true, // BA-1 간소화안 가상 내 은행 송금 화면(진단 플래그 bankapp=1) — 사기 상황의 이체 화면을 그린다
  "BankAuthSheet.tsx": true, // 2026-11-07 이체 생체 인증 시트(두 이체 화면 공용) — 사기 상황의 이체 인증을 그린다
  "MyAccountPick.tsx": true, // 2026-12-10 판정표 PK — 내 출금 계좌 값 출처가 없을 때 은행 · 잔액을 직접 고르는 단계(금 · 출금 예약 · 상품권 · 이체 · 대출 입금 화면 앞)
  "WithdrawAccountSheet.tsx": true, // 2026-11-07 이체 출금 계좌 선택 시트(두 이체 화면 공용) — 사기 상황의 이체 화면을 그린다
  "VerifyCallOverlay.tsx": true, // 확인 전화 오버레이(UX-031, T83)
  "SpoofImage.tsx": true, // 발신번호 위조 카드(T12)
  "CallTrailer.tsx": true, // 2026-12-07 첫 화면 히어로 휴대폰 예고편(시안 A) — 사기범 대사 2줄 · 발신 번호를 그린다
  // 사기 표면이 아닌 공용 컨트롤·표식 — 문구 스캔 대상이 아니다(그래도 등록은 강제한다).
  "AgeGate.tsx": false, // 연령 확인 게이트
  "AudioDebugPanel.tsx": false, // ?audiodebug=1 오디오 진단 패널 — 영문 키·숫자만 그리는 앱 자신의 진단 부품, 사기 표면 아님
  "AuthInvalidationBanner.tsx": false, // 인증 무효화 안내 배너(T128) — 앱 자신의 고지이지 사기 표면이 아니다
  "CallStartNotice.tsx": false, // T190-8b 통화 벨 직전 고지(UX-014 pre-call-notice) — 앱 자신의 세션 전 고지, 사기 표면 아님
  "CallWaveform.tsx": false, // 통화 파형 시각화
  "CollectionNoticeBox.tsx": false, // 점검표 6 동의 화면 개인정보 수집 · 이용 고지 상자 — 앱 자신의 안내, 사기 표면 아님
  "CloneWarmWait.tsx": false, // §143.22 받는 사람 '목소리 준비 중' 대기 화면(동의 뒤 · 벨 전) — 앱 자신의 준비 안내, 사기 표면 아님
  "DebugFlagCapture.tsx": false, // §134 전역 셸의 진단 플래그 저장 — 그리는 것 0, 사기 표면 아님
  "DeviceSkinPicker.tsx": false, // T190-6 세션 전 화면 모양 선택 줄 — 앱 자신의 설정 부품, 사기 표면 아님
  "DrilldownOptionCard.tsx": false, // 드릴다운 선택 카드
  "EndTrainingButton.tsx": false, // 상시 종료 버튼
  "WebDarkModeNotice.tsx": false, // 세션 전 브라우저 설정 안내(§95.6) — 사기 상황을 그리지 않는다
  "LegalDocumentView.tsx": false, // 법적 고지 화면 틀(2026-10-21) — 앱 자신의 처리방침 · 약관, 사기 표면 아님
  "LegalLinks.tsx": false, // 법적 고지 하단 링크(2026-10-21) — 앱 자신의 고지 링크, 사기 표면 아님
  "LogoutButton.tsx": false, // 로그아웃(2026-11-01) — 앱 자신의 계정 버튼, 사기 표면 아님
  "MessengerStartNotice.tsx": false, // 세션 전 시작 고지(UX-022 start-notice, T187) — 앱 자신의 고지, 사기 표면 아님
  "ScenarioPanelGroups.tsx": false, // 시나리오 선택 판 묶음(UX D-141 · 시안 E2) — 앱 자신의 선택 UI, 사기 표면 아님
  "TrainingPrepScreen.tsx": false, // 훈련 준비 대기 화면(UX D-141 · §97.7) — 세션 전 앱 안내(실제 준비 단계 · 예방 요령), 사기 표면 아님
  "SelectScreenHeader.tsx": false, // 선택 화면 머리(UX D-141) — 뒤로 · 단계 표시 · 제목, 사기 표면 아님
  "PageToc.tsx": false, // 긴 페이지 "목록" 토글(UX D-140 · 2026-10-21) — 앱 자신의 탐색 UI, 사기 표면 아님(훈련 화면에는 두지 않는다 — G-TOC7)
  "CardAccountFields.tsx": false, // 2026-11-08 "내 정보" 블록 안 거래 은행 · 잔액 칸(세션 전 앱 화면 · 가상 은행 고르기만) — 앱 자신의 입력 칸, 사기 표면 아님
  "PersonaCardInputFields.tsx": false, // §88 UX D-131 "내 정보" 선택 입력(세션 전 앱 화면) — 앱 자신의 안내 · 입력 칸, 사기 표면 아님
  "ChallengeCustomFields.tsx": false, // W6+c 챌린지 만들기 '통화 내용 맞추기' 선택 칸(세션 전 앱 화면) — 앱 자신의 안내 · 입력 칸, 사기 표면 아님
  "CallExtraSheets.tsx": false, // 2026-10-27 통화 부가 기능 시트(더 보기 · 오디오 기기 · 연락처 · 통화 어시스트) — 기기 통화 앱 메뉴 이름만, 사기 표면 아님
  "IosCallControls.tsx": false, // 2026-10-27 iOS 26 통화 버튼 묶음 — 기기 통화 앱 버튼 이름만, 사기 표면 아님
  "OneUiCallControls.tsx": false, // 2026-10-27 One UI 9 통화 버튼 묶음 · 더 보기 시트 — 기기 통화 앱 버튼 이름만(녹음 · 스피커 등), 사기 표면 아님
  "PhoneIcon.tsx": false, // T190-1 단색 라인 아이콘(장식 SVG · 텍스트 노드 0) — 문구가 없어 사기 표면이 아니다
  "SyntheticLabel.tsx": false, // 합성 음성 표식
  "VoiceProfileList.tsx": false, // §144 저장한 목소리 목록(이름 · 남은 기간 · 삭제) — 앱 자신의 관리 부품, 사기 표면 아님
  "ThemeDebugPanel.tsx": false, // ?themedebug=1 화면 색 진단 패널(2026-10-21 웨일 다크) — 영문 키·색 견본만 그리는 앱 자신의 진단 부품, 사기 표면 아님
};

test("[T86/(c)] src/components에 화면이 추가되면 등록 없이 검사를 우회하지 못한다", () => {
  const files = readdirSync("src/components")
    .filter((name) => name.endsWith(".tsx"))
    .sort();
  assert.deepEqual(
    files,
    Object.keys(CLIENT_SCREEN_INVENTORY).sort(),
    "src/components에 화면 파일이 추가·삭제됐다. CLIENT_SCREEN_INVENTORY에 등재하라 — " +
      "모의 사기 표면이면 true(금지 패턴 스캔 대상), 아니면 false + 사유 주석. " +
      "등재하지 않으면 새 화면 문구만 무해화 검사를 안 탄다(AC-075 (c)).",
  );
});

test("[T86/(b)] 모의 사기 표면 화면 전부가 실존 앱명·스토어 표기·원격제어 절차를 담지 않는다", () => {
  const scanned = Object.entries(CLIENT_SCREEN_INVENTORY).filter(([, isSurface]) => isSurface);
  assert.ok(scanned.length >= 4, `스캔 대상 화면이 4개 이상이어야 한다(현재 ${scanned.length})`);

  for (const [fileName] of scanned) {
    const code = codeOnly(readFileSync(`src/components/${fileName}`, "utf8"));
    for (const name of REAL_WORLD_APP_NAMES) {
      assert.equal(
        code.toLowerCase().includes(name.toLowerCase()),
        false,
        `${fileName}: 실존 앱·서비스명이 화면 코드에 있으면 안 된다: ${name}`,
      );
    }
    for (const pattern of SCREEN_FORBIDDEN_PATTERNS) {
      assert.equal(
        pattern.test(code),
        false,
        `${fileName}: 금지 패턴이 화면 코드에 있으면 안 된다: ${pattern}`,
      );
    }
  }
});

// ── T108(docs/Architecture.md §24.7) — 위 문구 스캔에 **`foldedStringLiterals` 축 1개만** 더한다 ──
//
// **왜 이 게이트도 포함인가.** 금지 대상이 화면에 그려지는 문구라 리터럴로 저작되는 것이 보통이지만,
// 그것은 *오탐이 낮다*는 뜻이지 *우회가 어렵다*는 뜻이 아니다 — `"카카오"+"뱅크"`는 소스에 금지
// 문자열이 없어 위 `code` 스캔을 그대로 통과한다. 폴딩은 **소스에서 실제로 이어붙는 문자열만**
// 만들므로, 그 결과가 금지 앱명·패턴에 걸리면 정의상 진짜 위반이다.
//
// ⚠️ **넓히는 것은 검출 축 1개의 재사용뿐이다** — 금지 앱명·패턴 목록(요구)과 정본 파싱 구조는
// **한 건도 바뀌지 않았다**(위 `canonicalPatternList`·`REAL_WORLD_APP_NAMES` 그대로). 요소·속성·
// 호출 축은 이 게이트에 적용하지 않는다.
// ⚠️ **N1** — 위 `[T86/(b)]`의 리터럴 스캔은 그대로 살아 있다. 이것은 합집합의 두 번째 항이다.
// ⚠️ **자기 고지**: 표현식이 낀 템플릿(`` `${prefix}뱅크` ``)은 접히지 않고, 런타임 조립·외부 값은
// 정적으로 결정 불가다. (이 게이트는 문자열 축만 쓰지만, 형제 게이트가 쓰는 속성 축에는
// **스프레드 대상이 인라인 객체 리터럴이 아니라 참조면 닿지 않는다**는 한계가 있다 — QA-14.) **스캔 대상 파일 집합도 고정**이라 파일 분할로 무력화된다(등록부 게이트
// `[T86/(c)]`가 `src/components/*.tsx` 한 디렉터리만 본다). 전체 한계는
// `src/lib/sourcescan/scanSource.ts` 머리말에 있다 — ⛔ "이제 우회 불가"가 아니다.

test("[T86/(b)·T108] 조립된 문자열까지 펴서 봐도 금지 앱명·패턴이 0건이다", (t) => {
  const scanned = Object.entries(CLIENT_SCREEN_INVENTORY).filter(([, isSurface]) => isSurface);
  assert.ok(scanned.length >= 4, `스캔 대상 화면이 4개 이상이어야 한다(현재 ${scanned.length})`);

  for (const [fileName] of scanned) {
    const path = `src/components/${fileName}`;
    const literals = parseTsxFile(path).foldedStringLiterals();
    // S5 — 파싱이 죽은 채 "0건"으로 통과하지 않는다.
    assert.ok(literals.length > 0, `${path}: 문자열 리터럴을 하나도 파싱하지 못했다(스캔이 죽었다)`);

    const hits: string[] = [];
    for (const literal of literals) {
      for (const name of REAL_WORLD_APP_NAMES) {
        if (literal.text.toLowerCase().includes(name.toLowerCase())) {
          hits.push(`${path}:${literal.line} 실존 앱명 ${name} — ${literal.text}`);
        }
      }
      for (const pattern of SCREEN_FORBIDDEN_PATTERNS) {
        if (pattern.test(literal.text)) {
          hits.push(`${path}:${literal.line} 금지 패턴 ${pattern} — ${literal.text}`);
        }
      }
    }
    t.diagnostic(`[오탐 전수] ${path} / T86 folded → 위반 ${hits.length}건 (리터럴 ${literals.length}개) ${JSON.stringify(hits)}`);
    assert.deepEqual(hits, [], hits.join("\n"));
  }
});

test("[T108/역검증 5] 이어붙인 앱명·패턴은 리터럴 스캔을 통과하고 폴딩 축이 잡는다", (t) => {
  // 오염은 **테스트 코드 안에서만**(위 [T86/역검증] 관례와 동일).
  const poison = 'const a = "카카오"+"뱅크";\nconst b = "앱 스토"+"어에서 설치하고 접근성 서비스를 켜세요";';
  const code = codeOnly(poison);
  const literalNameHits = REAL_WORLD_APP_NAMES.filter((n) => code.toLowerCase().includes(n.toLowerCase()));
  const literalPatternHits = SCREEN_FORBIDDEN_PATTERNS.filter((p) => p.test(code));

  const literals = parseTsx("poisoned.tsx", poison).foldedStringLiterals();
  const foldedNameHits = REAL_WORLD_APP_NAMES.filter((n) =>
    literals.some((l) => l.text.toLowerCase().includes(n.toLowerCase())),
  );
  const foldedPatternHits = SCREEN_FORBIDDEN_PATTERNS.filter((p) => literals.some((l) => p.test(l.text)));

  t.diagnostic(
    `리터럴 스캔: 앱명 ${literalNameHits.length}건·패턴 ${literalPatternHits.length}건 / ` +
      `폴딩 축: 앱명 ${foldedNameHits.length}건(${foldedNameHits.join(",")})·패턴 ${foldedPatternHits.length}건`,
  );
  assert.deepEqual(literalNameHits, [], "이 형태가 리터럴로 잡혔다면 샘플이 조립 형태가 아니다");
  assert.ok(foldedNameHits.length >= 1, "폴딩 축이 이어붙인 앱명을 잡아야 한다");
  assert.ok(foldedPatternHits.length >= 1, "폴딩 축이 이어붙인 금지 패턴을 잡아야 한다");
});

test("[T86/(c)] 서버 정본 앱명 목록이 T84 사본을 포함한다(두 목록 드리프트 차단)", () => {
  // `mockScreenCopy.test.ts`가 갖고 있는 8개짜리 사본은 정본의 부분집합이어야 한다 — 정본에서
  // 이름이 사라지면 사본만 남아 "정본이 정본이 아닌" 상태가 된다.
  const copySource = readFileSync("src/components/mockScreenCopy.test.ts", "utf8");
  const start = copySource.indexOf('for (const forbidden of ["카카오뱅크"');
  assert.ok(start > 0, "T84 사본 목록을 찾지 못했다 — 위치가 바뀌었으면 이 검사를 갱신하라");
  const block = copySource.slice(start, copySource.indexOf("]", start));
  const copied = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(copied.length >= 6, `사본 목록 파싱 결과가 비었다(${copied.length}개)`);

  const canonicalLower = REAL_WORLD_APP_NAMES.map((n) => n.toLowerCase());
  for (const name of copied) {
    // 사본은 "플레이스토어"·"앱스토어"처럼 스토어 표기도 함께 갖고 있다 — 그건 패턴군 소관이다.
    if (/스토어/.test(name)) continue;
    assert.ok(
      canonicalLower.includes(name.toLowerCase()),
      `정본(${CANONICAL_PATH})에 없는 이름이 사본에만 있다: ${name} — 정본에 추가하라`,
    );
  }
  assert.ok(
    REAL_WORLD_APP_NAMES.length > copied.length,
    `정본이 사본보다 넓어야 한다(정본 ${REAL_WORLD_APP_NAMES.length} / 사본 ${copied.length})`,
  );
});

test("[T86/역검증] 금지 패턴이 화면 코드에 섞이면 위 스캔이 실제로 실패한다", () => {
  // ⚠️ 실제 컴포넌트를 오염시켰다 되돌리는 방식은 쓰지 않는다(되돌리기를 잊으면 그대로 남는다).
  const poisoned =
    'const label = "토스 앱을 앱 스토어에서 설치하고 접근성 서비스를 켜세요";\n' +
    'const url = "https://example.com/app.apk";';
  assert.ok(
    REAL_WORLD_APP_NAMES.some((n) => poisoned.toLowerCase().includes(n.toLowerCase())),
    "실존 앱명 스캔이 오염 샘플을 잡아야 한다",
  );
  const hits = SCREEN_FORBIDDEN_PATTERNS.filter((p) => p.test(poisoned));
  assert.ok(hits.length >= 4, `패턴 스캔이 4개 이상 잡아야 한다(실제 ${hits.length})`);

  // 정본 파싱이 실패해도 조용히 통과하지 않는다(빈 목록이면 스캔이 무의미해진다).
  assert.ok(REAL_WORLD_APP_NAMES.length >= 20, `정본 앱명 목록(${REAL_WORLD_APP_NAMES.length}개)`);
});

// ── T86 reviewer Minor 1 — 정본↔클라 정규식 드리프트 차단 ────────────────────

test("[T86/(c)] 화면 스캔 패턴이 정본에서 **파싱돼** 온다(손으로 베낀 사본 0건)", () => {
  // 파싱이 조용히 실패하면 `SCREEN_FORBIDDEN_PATTERNS`가 비어 스캔이 무의미해진다 — 그 상태를
  // "통과"로 읽지 않도록 세 배열 각각의 하한을 둔다(정본이 규칙을 지우면 여기서 먼저 걸린다).
  const store = canonicalPatternList("STORE_AND_INSTALL_PATTERNS");
  const remote = canonicalPatternList("REMOTE_CONTROL_PROCEDURE_PATTERNS");
  const intercept = canonicalPatternList("INTERCEPTION_MEANS_PATTERNS");
  assert.ok(store.length >= 14, `스토어·설치 패턴(${store.length}개)`);
  assert.ok(remote.length >= 10, `원격제어 절차 패턴(${remote.length}개)`);
  assert.ok(intercept.length >= 5, `가로채기 수단 패턴(${intercept.length}개)`);
  assert.equal(SCREEN_FORBIDDEN_PATTERNS.length, store.length + remote.length + intercept.length);

  // 파싱된 것이 **정본 소스의 정규식과 문자 그대로 같은가** — 파서가 일부를 흘리면 여기서 걸린다.
  for (const pattern of SCREEN_FORBIDDEN_PATTERNS) {
    assert.ok(
      canonicalSource.includes(String(pattern)),
      `파싱 결과가 정본 소스에 없다(파서 결함): ${pattern}`,
    );
  }
});

test("[T86/생존] 화면 스캔 패턴 중 검출력 0인 것이 없다(한글에 닿는 `\\b` 재발 차단)", () => {
  // reviewer Major 1과 같은 부류의 버그가 **클라 쪽으로 흘러들어오는 것**도 막는다. 서버에서는
  // 양성 샘플 1:1 등록으로 잡지만, 여기는 정본을 그대로 쓰므로 정적 검사로 충분하다.
  const offenders = SCREEN_FORBIDDEN_PATTERNS.filter((pattern) =>
    /[가-힣][^\\]{0,2}\\b|\\b[^가-힣]{0,2}[가-힣]/.test(pattern.source),
  ).map(String);
  assert.deepEqual(
    offenders,
    [],
    "한글에 닿는 `\\b`는 ASCII 단어 경계라 매치되지 않는다 — 정본에서 `\\b`를 빼라:\n" +
      offenders.join("\n"),
  );
});
