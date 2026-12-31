// T68 / AC-059·AC-060 구조 불변식 회귀 방어 (Architecture.md §15.1.1 · §15.6 G10/G11).
//
// **왜 소스 텍스트를 검사하는가**: 이 태스크의 하드 요구("문자를 보는 동안 통화가 끊기지 않는다")는
// 렌더 **구조**로만 지켜진다 — 오버레이를 early return하거나 상위 래퍼로 감싸거나 별도 라우트로
// 옮기는 순간 GeminiVoiceSession/RealtimeVoiceSession이 언마운트돼 실시간 세션·마이크·타이머가
// 통째로 끊긴다(§15.6 G10). 이 저장소에는 React 렌더러 테스트 러너가 없어 마운트 유지를 런타임으로
// 관측할 수 없으므로, **깨지는 방식이 정해져 있는** 이 불변식을 소스 수준에서 고정한다.
// (동적 렌더 검증의 대체가 아니라, 회귀가 조용히 들어오는 것을 막는 최소 방어다.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  findDynamicTagHits,
  formatHits,
  parseTsx,
  scanTokens,
  type Axis,
  type ScanHit,
} from "../sourcescan/scanSource.ts";

const page = readFileSync("src/app/session/play/page.tsx", "utf8").replace(/\r\n/g, "\n");
const overlay = readFileSync("src/components/InCallSmsOverlay.tsx", "utf8").replace(/\r\n/g, "\n");

/** 금지 토큰 검사는 **주석을 제외한 실제 코드**만 본다 — 이 저장소는 "왜 하지 않는가"를 주석에
 *  길게 남기는 관례라, 주석까지 세면 근거를 적었다는 이유로 테스트가 깨진다
 *  (`src/components/mockScreenCopy.test.ts`와 같은 관례). */
function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}
const overlayCode = codeOnly(overlay);

test("[AC-059/G10] 문자 오버레이는 세션 컴포넌트의 형제 노드로, 그 뒤에 조건부 렌더된다", () => {
  const gemini = page.indexOf("<GeminiVoiceSession");
  const elevenlabs = page.indexOf("<RealtimeVoiceSession");
  const overlayRender = page.indexOf("<InCallSmsOverlay");
  assert.ok(gemini > 0 && elevenlabs > 0, "세션 컴포넌트가 이 화면에 있어야 한다");
  assert.ok(overlayRender > gemini && overlayRender > elevenlabs, "오버레이는 형제로 뒤에 온다");
  // early return 금지 — `if (smsOverlayOpen) return`류가 들어오면 세션이 언마운트된다.
  assert.ok(
    !/if\s*\(\s*smsOverlayOpen\s*\)\s*return/.test(page),
    "오버레이를 early return으로 렌더하면 통화가 끊긴다(§15.6 G10)",
  );
  // 조건부 렌더 형태 자체를 고정한다.
  assert.ok(page.includes("{smsOverlayOpen && ("), "조건부 형제 렌더여야 한다");
});

test("[AC-059] 문자 오버레이는 라우트가 아니다 — 신규 라우트도, 오버레이 경로의 router.push도 없다", () => {
  const routeDirs: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        routeDirs.push(full.replace(/\\/g, "/"));
        walk(full);
      }
    }
  };
  walk("src/app");
  assert.ok(
    !routeDirs.some((d) => /session\/sms|session\/messages|sms-overlay/.test(d)),
    `문자 전용 라우트를 만들면 통화가 끊긴다(D-35): ${routeDirs.join(", ")}`,
  );
  // 오버레이 컴포넌트 자체가 라우터를 알지 못한다(구조적으로 이동이 불가능).
  assert.ok(!overlay.includes("useRouter"), "오버레이는 라우터를 쓰지 않는다");
  // 주석에 등장하는 언급과 구분하려고 호출 형태(괄호 포함)로 검사한다.
  assert.ok(!overlay.includes("router.push("), "오버레이에서 라우팅하면 통화가 끊긴다");
  // 열기/닫기 핸들러가 라우팅하지 않는다.
  const openHandler = page.slice(
    page.indexOf("const handleOpenSmsOverlay"),
    page.indexOf("const handleRecordSmsEvent"),
  );
  assert.ok(openHandler.length > 0, "열기/닫기 핸들러를 찾을 수 있어야 한다");
  assert.ok(!openHandler.includes("router.push("), "열기/닫기는 상태만 바꾼다");
});

// ⭐ T190-3(UX D-99 · PRD AC-093 (d) · docs/Architecture.md §74.6 ⑥ · §74.13 "§15.1.3 마이크 게이팅" 행 · G452) —
// 이 단언을 **반전**했다(같은 커밋). 문자함이 열려도 마이크를 음소거하지 않는다 — 실시간·폴백 두 경로 모두.
// 확인 오버레이(UX-031)의 게이팅은 D-99 대상이 아니라 **유지**를 단언한다. 판정은 아래 함수 하나이고 본 단언과
// 역검증(옛 식을 되살린 사본)이 같은 함수를 쓴다. 타이머·한도 단언(아래)은 무변경이다.
function micGatingViolations(source: string): string[] {
  const code = codeOnly(source);
  const out: string[] = [];
  const allMuted = code.match(/muted=\{[^}]*\}/g) ?? [];
  const expected = allMuted.filter((m) => m === 'muted={muted || verifyDialing || handoff === "leaving"}');
  if (expected.length !== 2) out.push(`muted={muted || verifyDialing || handoff === "leaving"}가 ${expected.length}회다(정확히 2회 — 실시간 두 경로)`);
  if (allMuted.some((m) => m.includes("smsOverlayOpen"))) out.push("muted= 식에 smsOverlayOpen이 있다(D-99 위반)");
  // 폴백 자동청취 effect의 조건·의존성에 문자함 상태가 없다(확인 오버레이는 있다).
  const autoStart = code.indexOf("useEffect(() => {\n    if (callMode !== \"fallback\" || phase !== \"live\"");
  const autoBlock = autoStart >= 0 ? code.slice(autoStart, code.indexOf("]);", autoStart) + 3) : "";
  if (!autoBlock) out.push("폴백 자동청취 effect를 찾지 못했다");
  else {
    if (autoBlock.includes("smsOverlayOpen")) out.push("자동청취 effect가 smsOverlayOpen으로 게이팅한다(D-99 위반)");
    if (!autoBlock.includes("verifyDialing")) out.push("자동청취 effect의 확인 오버레이 게이팅이 사라졌다(유지 대상)");
  }
  // 문자함을 여는 핸들러 안에서 STT를 멈추지 않는다.
  const openSms = code.slice(code.indexOf("const handleOpenSmsOverlay"), code.indexOf("const handleCloseSmsOverlay"));
  if (openSms.includes("speech.stop(")) out.push("handleOpenSmsOverlay가 speech.stop()을 부른다(D-99 위반)");
  // 확인 오버레이를 여는 핸들러의 STT 정지는 유지된다.
  const openVerify = code.slice(code.indexOf("const handlePlaceVerifyCall = async"), code.indexOf("const handoffQuiet"));
  if (!openVerify.includes("speech.stop(")) out.push("확인 오버레이의 STT 정지가 사라졌다(유지 대상)");
  return out;
}

test("[T190/G452 · AC-093 (d)] 문자함 열림은 마이크를 게이팅하지 않는다 — 확인 오버레이 게이팅은 유지", () => {
  assert.deepEqual(micGatingViolations(page), []);
});

test("[T190/G452 역검증 — AC-093 (g)ⓐ] 옛 식 `muted || smsOverlayOpen || verifyDialing`을 되살린 사본은 실패한다", (t) => {
  const poisoned = page.split('muted={muted || verifyDialing || handoff === "leaving"}').join("muted={muted || smsOverlayOpen || verifyDialing}");
  assert.notEqual(poisoned, page, "오염 지점을 찾지 못했다");
  const poisonedStt = page.replace(
    "    smsTriggerRef.current = trigger;\n",
    '    smsTriggerRef.current = trigger;\n    if (callMode === "fallback") speech.stop();\n',
  );
  assert.notEqual(poisonedStt, page, "오염 지점(handleOpenSmsOverlay)을 찾지 못했다");
  const normal = micGatingViolations(page);
  const a = micGatingViolations(poisoned);
  const b = micGatingViolations(poisonedStt);
  t.diagnostic(`[G452] 정상 ${normal.length}건 / 옛 muted 식 ${a.length}건 / 문자함 열 때 STT 정지 ${b.length}건`);
  assert.deepEqual(normal, []);
  assert.ok(a.length >= 1);
  assert.ok(b.length >= 1);
});

test("[AC-059/§15.1.3] 오버레이 상태는 타이머·한도 종료에 들어가지 않는다(마이크 게이팅은 위 G452가 본다)", () => {

  // 경과 타이머 effect의 의존성에 오버레이 상태가 들어가면 통화 타이머가 멈춘다.
  const timerStart = page.indexOf("// 통화 경과 타이머");
  const timerBlock = page.slice(timerStart, page.indexOf("// finding #2", timerStart));
  assert.ok(timerBlock.length > 0);
  assert.ok(
    !timerBlock.includes("smsOverlayOpen"),
    "경과 타이머는 오버레이와 무관해야 한다(§15.1.1)",
  );

  // 한도 자동 종료 effect의 **조건·의존성**에도 들어가면 안 된다(오버레이 닫기 호출 자체는 허용).
  const autoEndStart = page.indexOf("const autoEndedRef");
  const autoEndBlock = page.slice(autoEndStart, page.indexOf("}, [callMode, phase, elapsedSec", autoEndStart));
  // ⭐ T192 C5(§79.9 E2) — 오버레이 닫기는 이제 공통 종료 함수 `endCall`의 E2가 한다. 한도 effect는 그 함수를 부르고,
  // 그 함수는 정지(E4)보다 **먼저** 오버레이를 내린다(종료 고지가 문자 화면에 가려지지 않게 — 단언 대상만 옮겼다).
  assert.ok(autoEndBlock.includes('await endCall("limit")'), "한도 도달이 공통 종료 함수를 타지 않는다");
  const endCallBody = page.slice(page.indexOf("const endCall = async ("), page.indexOf("const handleEndTraining = async ("));
  const closeAt = endCallBody.indexOf("setSmsOverlayOpen(false)");
  assert.ok(closeAt >= 0 && closeAt < endCallBody.indexOf("realtime.stop()"), "공통 종료 함수가 정지보다 먼저 오버레이를 내리지 않는다");
  assert.ok(
    !/if\s*\([^)]*smsOverlayOpen/.test(autoEndBlock),
    "오버레이가 열려 있다고 한도 종료가 멈추면 안 된다(AC-059/UX-027 Failure (d))",
  );
});

// T187(PRD v1.18 AC-086 · T187 · docs/Architecture.md §72.8) — 표식 절반을 **반전**했다(세션 중 표식 0).
// 종료 절반(AC-006 — 종료 컨트롤 · aria-modal · panelRef 안 종료)은 그대로 유지한다.
/** 오버레이 소스에 세션 중 표식(합성 표식 컴포넌트 · 표식 낱말)이 남아 있는가. 반전 단언과 역검증이 같이 쓴다. */
function overlayMarkerViolations(source: string): string[] {
  const violations: string[] = [];
  if (source.includes("SyntheticLabel")) violations.push("SyntheticLabel");
  for (const word of ["AI 훈련용", "훈련용 모의", "모의 링크", "모의 문자"]) {
    if (source.includes(word)) violations.push(word);
  }
  return violations;
}

// ⭐ 사용자 결정(2026-10-18) — 문자함 헤더 오른쪽 "훈련 종료"를 **없앴다**. 옛 단언("오버레이 자체에 종료 컨트롤이
// 있고 트랩 안에 렌더된다")을 반전했다: 오버레이 코드에 종료 컨트롤이 0이고, 대신 **통화로 돌아가는 컨트롤**
// (= 통화 화면 빨간 통화 종료로 가는 길)이 트랩 대상(panelRef) 안에 있어 트랩이 참가자를 가두지 않는다.
/** 오버레이 코드에 남은 종료 컨트롤 흔적(주석 제외). 반전 단언과 역검증이 같이 쓴다. */
function overlayEndControlTraces(code: string): string[] {
  const body = code.slice(code.indexOf("export default function InCallSmsOverlay("));
  const out = ["EndTrainingButton", "훈련 종료"].filter((token) => code.includes(token));
  // 타입에는 호출부 호환으로 `onEndTraining?`가 남는다 — **컴포넌트 본문**에서 쓰이면 위반이다.
  if (body.includes("onEndTraining")) out.push("본문의 onEndTraining");
  return out;
}

test("[사용자 결정 2026-10-18 · G11 · T187] 문자함에 '훈련 종료'가 없고, 통화 복귀 컨트롤이 트랩 안에 있으며, 세션 중 표식은 없다", () => {
  assert.deepEqual(overlayEndControlTraces(overlayCode), [], "문자함에 종료 컨트롤이 되살아났다(사용자 결정 2026-10-18)");
  assert.deepEqual(overlayMarkerViolations(overlay), [], "세션 중 표식이 남아 있다(AC-086 · T187)");
  assert.ok(overlay.includes('aria-modal="true"'), "다이얼로그 관례(UX-023과 동일)");
  // 트랩 대상(panelRef) 안에 "통화로 돌아가기" 버튼(헤더 뒤로 · 하단 버튼)과 통화 표시줄(탭 = 복귀)이 있다.
  const panelStart = overlayCode.indexOf("ref={panelRef}");
  assert.ok(panelStart > 0, "트랩 대상(panelRef)을 찾지 못했다");
  const panel = overlayCode.slice(panelStart);
  assert.ok(panel.includes('aria-label="통화로 돌아가기"'), "헤더 뒤로(통화 복귀)가 트랩 안에 있어야 한다");
  assert.ok(/통화로 돌아가기\s*<\/button>/.test(panel), "하단 '통화로 돌아가기' 버튼이 트랩 안에 있어야 한다");
  assert.ok(panel.includes("눌러서 통화로 돌아가기"), "통화 표시줄(탭 = 통화 복귀)이 트랩 안에 있어야 한다");
  assert.ok(panel.split("onClick={requestClose}").length - 1 >= 3, "트랩 안 통화 복귀 컨트롤이 3개(표시줄·뒤로·하단) 미만이다");
});

test("[사용자 결정 2026-10-18 역검증] 문자함 헤더에 종료 버튼을 되살린 사본은 반전 단언에 걸린다", () => {
  const anchor = '<PhoneIcon name="chevron-back" size={24} />';
  const poisoned = overlayCode.replace(anchor, `${anchor}\n<EndTrainingButton onClick={onEndTraining} />`);
  assert.notEqual(poisoned, overlayCode, "오염 지점(헤더 뒤로 아이콘)을 찾지 못했다 — 역검증이 공회전한다");
  assert.deepEqual(overlayEndControlTraces(poisoned), ["EndTrainingButton", "본문의 onEndTraining"]);
});

test("[AC-006/G11 · T187 역검증] 메모리 사본에 옛 합성 표식을 되살리면 반전 단언이 실패한다", () => {
  // 사용자 결정(2026-10-18) — 옛 오염 앵커(`<EndTrainingButton …/>`)가 사라져 같은 헤더의 뒤로 아이콘으로 옮겼다.
  const anchor = '<PhoneIcon name="chevron-back" size={24} />';
  const poisoned = overlay.replace(anchor, `${anchor}\n<SyntheticLabel label="AI 훈련용 모의 문자" />`);
  assert.notEqual(poisoned, overlay, "오염 지점(헤더 뒤로 아이콘)을 찾지 못했다 — 역검증이 공회전한다");
  assert.ok(overlayMarkerViolations(poisoned).includes("SyntheticLabel"));
  assert.ok(overlayMarkerViolations(poisoned).includes("AI 훈련용"));
});

/** AC-060 금지 토큰(요구 무변경 — T108은 **검출 축만** 더한다). 아래 `AC060_AXES`와 짝이다. */
const READ_ONLY_TOKENS = ["sendMessage", "href=", "http://", "https://", "window.open", "clipboard"];

test("[AC-060] 오버레이는 읽기 전용이다 — 전송 경로도, 실 URL도 없다", () => {
  for (const forbidden of READ_ONLY_TOKENS.filter((token) => token !== "clipboard")) {
    assert.ok(!overlay.includes(forbidden), `읽기 전용 화면에 있으면 안 되는 것: ${forbidden}`);
  }
  // 클립보드 자동 복사 금지(AC-061 — 앱이 "복사해서 붙여 넣는" 동선을 대신 만들지 않는다).
  assert.ok(!overlay.includes("clipboard"), "인증번호를 자동 복사하면 안 된다(AC-061)");
  assert.ok(!page.includes("clipboard"));
  // 링크는 기존 인앱 가짜 랜딩(UX-023)을 재사용한다 — 신규 랜딩을 만들지 않는다(D-37).
  assert.ok(overlay.includes("MessengerFakeLanding"), "기존 가짜 랜딩을 재사용해야 한다");
});

// ── G80(Architecture.md §19.8) — **입력 어포던스 부재**를 소스 스캔으로 고정한다 ────────────
//
// **왜 지금 넣는가.** UX가 D-57 Impact에서 *"문자앱을 닮게 만들다 하단 입력창을 넣는 것이 가장 흔한
// 실수"* 라고 직접 경고했고, Architecture.md:2667(G80)이 *"입력 어포던스 부재를 소스 스캔 단언으로
// 추가할 것(`<input`·`<textarea`·`onSubmit` 0건)"* 을 명시했다. 위 `[AC-060]` 테스트는 **전송
// 경로**(`sendMessage`·`href=`·`window.open`·clipboard)만 보고 **입력 어포던스는 보지 않는다** —
// 입력창은 전송 API 없이도 들어올 수 있고(로컬 state만 바꾸는 가짜 답장 입력창), 그 순간 AC-060의
// *"답장·전달·전송 경로가 UI·API에 존재하지 않는다"* 가 UI 쪽에서 먼저 깨진다.
//
// ⚠️ **검사 대상은 이 파일(`InCallSmsOverlay.tsx`) 하나다.** 이 오버레이가 열어 주는 가짜 랜딩
// (`MessengerFakeLanding.tsx`)에는 입력 필드가 **정당하게 있다**(kind=`credential-form`은 입력을
// 허용하는 안전 계약이다 — UX-023 v1.13 (2)). 별도 파일이라 이 스캔에 잡히지 않으며, 그것이 맞다.
// 여기서 막는 것은 **문자함 자체가 대화·답장 표면이 되는 것**이다(읽기 전용 문자함, UX-027 v1.11).
//
// ⚠️ **T103(문자 표면 반전)과의 관계 — 이 단언은 T103을 방해하지 않는다.** T103 범위는 주/부 반전·
// 전환 연출·아코디언 카드 → 말풍선 스레드·상단 문단 제거·여백 통일이며(docs/Tasks.md T103), 그중
// 입력 어포던스를 **추가하는 항목은 없다.** 오히려 T103의 완료 판정 필수 증거 ②가 *"입력창·답장·
// 전달 어포던스가 0건임을 자동 검증하고, 입력창을 하나 넣으면 실제로 실패한다는 역방향 확인 출력"*
// 을 요구한다 — 이 테스트가 바로 그 자동 검증이다. T103이 이 파일을 개편해도 말풍선·스크롤·
// 애니메이션은 전부 표시 요소라 아래 토큰과 무관하다.
const INPUT_AFFORDANCE_TOKENS = [
  // G80이 이름을 콕 집은 3종.
  "<input",
  "<textarea",
  "onSubmit",
  // 같은 부류의 우회 형태 — 폼·편집 가능 영역·텍스트박스 롤도 "답장을 쓰는 자리"를 만든다.
  "<form",
  "contentEditable",
  'role="textbox"',
];

test("[G80/AC-060] 문자함에 입력 어포던스가 **하나도 없다**(읽기 전용 — D-57 최빈 사고)", () => {
  for (const token of INPUT_AFFORDANCE_TOKENS) {
    assert.ok(
      !overlayCode.includes(token),
      `읽기 전용 문자함에 입력 어포던스가 들어왔다: ${token} — ` +
        "사용자가 답장을 쓰는 채널을 만들면 AC-060(답장·전달·전송 경로 부재)이 깨진다(G80). " +
        "가짜 랜딩(MessengerFakeLanding.tsx)의 입력 필드는 별개이며 정당하다.",
    );
  }
  // 스캔이 실제 코드를 보고 있다는 것도 함께 고정한다(빈 문자열을 훑고 통과하는 상태 방지).
  assert.ok(overlayCode.includes("InCallSmsOverlay"), "주석 제거 후에도 컴포넌트 코드가 남아야 한다");
});

test("[G80/역검증] 입력창을 하나 넣으면 위 스캔이 실제로 실패한다", () => {
  // ⚠️ 실제 파일을 오염시켰다 되돌리는 방식은 쓰지 않는다(되돌리기를 잊으면 그대로 배포된다) —
  // 이 저장소의 기존 관례대로 **테스트 코드 안에서만** 오염시킨다(mockScreenCopy.test.ts 선례).
  // ⚠️ **T103 후 표면 언어로 갱신했다**(Architecture.md §23.3 (2) 나). 예전 샘플은 아코디언 시절의
  // `<form onSubmit>` 덩어리였는데, 말풍선 스레드로 바뀐 뒤의 최빈 실수는 P-27 (6)이 콕 집은
  // **"스레드 하단 입력 바"**다 — 스크롤 영역 아래에 `shrink-0` 바를 하나 붙이고 거기에 입력창과
  // 전송 버튼을 넣는 형태. 샘플이 낡으면 이 역검증이 **현재 화면과 무관한 증명**이 된다.
  const poisoned = `${overlayCode}
          {/* 스레드 하단 입력 바 — 실제 문자앱을 닮게 만들다 넣게 되는 바로 그 형태 */}
          <div className="flex shrink-0 items-center gap-2 border-t border-[#E2DDD3] bg-white px-4 py-3">
            <form onSubmit={handleSendReply} className="flex flex-1 items-center gap-2">
              <input
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                placeholder="메시지 보내기"
                className="min-h-[44px] flex-1 rounded-full border px-4"
              />
              <textarea className="hidden" />
              <button type="submit" className="min-h-[44px] rounded-full px-4">
                전송
              </button>
            </form>
          </div>`;
  const caught = INPUT_AFFORDANCE_TOKENS.filter((token) => poisoned.includes(token));
  assert.deepEqual(
    caught.sort(),
    ["<form", "<input", "<textarea", "onSubmit"].sort(),
    `오염 샘플이 G80 토큰에 실제로 걸려야 한다(잡힌 것: ${caught.join(", ")})`,
  );
  // 그리고 깨끗한 현재 소스는 하나도 걸리지 않는다(대조군).
  assert.deepEqual(INPUT_AFFORDANCE_TOKENS.filter((token) => overlayCode.includes(token)), []);
});

// ── T108(docs/Architecture.md §24) — 위 리터럴 게이트 2곳에 **AST 축을 합집합으로 더한다** ────
//
// **왜.** T104 QA가 위 6토큰을 **전부 동시에 피하는 3종**을 재현했다: `role={"textbox"}`(표현식
// 컨테이너) · `const Tag: any = "inp"+"ut"; <Tag …/>`(동적 태그명) · `const El: any = "fo"+"rm";
// <El {...{["onSub"+"mit"]: h}} />`(동적 태그+computed key). 셋 다 **소스에 금지 문자열 자체가
// 없어서** 리터럴 검사로는 원리적으로 잡히지 않는다(정규식은 문자열 연결을 평가하지 않는다).
// 아래 `[T108/역검증 1~3]`이 3종을 **각각 독립 샘플**로 걸어 어느 축에 걸리는지를 출력으로 고정한다.
//
// ⚠️ **N1 — 위 리터럴 검사를 걷어내지 않는다.** AST는 **더하기만** 한다(교체가 아니라 합집합).
// 걷어내면 "강화했는데 예전에 잡던 표기를 놓치는" 회귀가 구조적으로 가능해진다.
// ⚠️ **요구는 한 건도 바뀌지 않았다** — 금지 토큰 목록은 위 그대로이고 바뀐 것은 *어떻게 찾는가*뿐이다.
//
// ⚠️ **자기 고지(§24.12) — ⛔ "이제 우회 불가"가 아니다.** 이 게이트의 위협 모델은 **개발자의
// 우발적 실수**이지 고의 난독화가 아니다. 런타임에 조립되는 값(`f()` 반환·객체 속성 경유·
// `atob("aW5wdXQ=")`·외부 값)과 표현식이 낀 템플릿은 정적으로 결정 불가라 **4번째 형태를 만드는
// 비용은 여전히 낮고**, 폴딩은 새 문자열을 만들므로 **새 오탐 표면**이기도 하다. 그리고
// **속성 스프레드가 인라인 객체 리터럴이 아니라 참조일 때는 속성 축이 닿지 않는다**(QA-14 —
// 실제로 이 태스크의 QA가 찾아낸 형태다. 참조 추적은 S3/G95가 금지한 확장이라 넓히지 않았다). 렌더 결과도
// 관측하지 못한다(이 저장소에는 React 렌더러 테스트 러너가 없다 — 소스 게이트는 필요조건일 뿐이다).
// 그리고 **스캔 대상 파일 집합은 고정이며 파일 분할로 무력화된다**: 입력 UI를 새 컴포넌트 파일이나
// 기존 허용 import(`MessengerFakeLanding.tsx`) 안으로 옮기면 이 스캔은 아무것도 보지 못한다.
// (파일 집합의 일반화는 "어느 파일이 입력 없이 있어야 하는가"라는 **요구 층 판단**이라 T108 범위
// 밖으로 판정됐다 — §24.8.) CI도 없어 사람이 `npm test`를 칠 때만 돈다. 잡지 못하는 구체적 형태는
// 아래 `[T108/한계]`가 **출력으로** 고지한다.

const overlayFile = "src/components/InCallSmsOverlay.tsx";
/** AST는 주석을 구조적으로 제외하므로 **원본**을 파싱한다(N3 — `codeOnly`는 리터럴 축에만 남는다). */
const overlayAst = parseTsx(overlayFile, overlay);

/** §24.6 매핑표 — 토큰(요구)은 그대로 두고 **어느 축에서 찾을지**만 지정한다. */
const G80_AXES: Record<string, Axis[]> = {
  "<input": ["jsxElement"],
  "<textarea": ["jsxElement"],
  "<form": ["jsxElement"],
  onSubmit: ["jsxAttribute"],
  contentEditable: ["jsxAttribute"],
  'role="textbox"': ["jsxAttribute"],
};
const AC060_AXES: Record<string, Axis[]> = {
  sendMessage: ["callOrMember"],
  "href=": ["jsxAttribute"],
  "http://": ["foldedString"],
  "https://": ["foldedString"],
  "window.open": ["callOrMember"],
  clipboard: ["callOrMember"],
};

/** 오염은 **테스트 코드 안에서만**(`:161-162` 관례). 실제 파일에 붙여도 구문이 성립하는 형태로 만든다. */
function poisonedOverlay(preamble: string, jsx: string) {
  const code = `${overlay}\n${preamble}\nfunction ThreadInputBar(props: any) {\n  return (\n${jsx}\n  );\n}\n`;
  return parseTsx("InCallSmsOverlay.poisoned.tsx", code);
}
/** 위반을 안정된 문자열로 접는다 — 줄번호는 샘플 길이에 따라 변하므로 축·토큰만 고정한다. */
const shape = (hits: ScanHit[]) => hits.map((hit) => `${hit.axis}/${hit.token}`).sort();

test("[G80/T108] AST 축에서도 입력 어포던스가 0건이다(리터럴 검사와 **합집합** — N1)", (t) => {
  // 새 토큰이 요구에 추가되면 축 지정 없이는 통과하지 못한다(축 없는 토큰 = 조용한 구멍).
  assert.deepEqual(
    Object.keys(G80_AXES).sort(),
    [...INPUT_AFFORDANCE_TOKENS].sort(),
    "금지 토큰과 검출 축 매핑이 어긋났다 — 토큰을 늘렸으면 §24.6 표에 축을 지정하라",
  );
  const hits = [...scanTokens(overlayAst, "G80", G80_AXES), ...findDynamicTagHits(overlayAst, "G80")];
  t.diagnostic(`[오탐 전수] ${overlayFile} / G80 → 위반 ${hits.length}건 ${JSON.stringify(hits)}`);
  assert.deepEqual(hits, [], formatHits(hits));
  // S5 — 파싱이 죽은 채 "0건"으로 통과하는 상태를 막는다(빈 AST는 아무것도 못 본다).
  assert.ok(overlayAst.jsxElementNames().length > 10, "AST가 실제 JSX를 보고 있어야 한다");
});

test("[AC-060/T108] AST 축에서도 전송 경로·실 URL이 0건이다", (t) => {
  assert.deepEqual(
    Object.keys(AC060_AXES).sort(),
    [...READ_ONLY_TOKENS].sort(),
    "AC-060 금지 토큰과 검출 축 매핑이 어긋났다",
  );
  const hits = scanTokens(overlayAst, "AC-060", AC060_AXES);
  t.diagnostic(`[오탐 전수] ${overlayFile} / AC-060 → 위반 ${hits.length}건 ${JSON.stringify(hits)}`);
  assert.deepEqual(hits, [], formatHits(hits));
  assert.ok(overlayAst.callAndMemberNames().length > 10, "AST가 실제 호출·멤버 접근을 보고 있어야 한다");
});

test('[T108/역검증 1] role={"textbox"} — 표현식 컨테이너', (t) => {
  const jsx = `    <div className="flex shrink-0 gap-2 border-t px-4 py-3">
      <div role={"textbox"} className="min-h-[44px] flex-1 rounded-full border px-4" />
    </div>`;
  const parsed = poisonedOverlay("", jsx);
  const literal = INPUT_AFFORDANCE_TOKENS.filter((token) => jsx.includes(token));
  const hits = [...scanTokens(parsed, "G80", G80_AXES), ...findDynamicTagHits(parsed, "G80")];
  t.diagnostic(`현행 리터럴 검사: ${literal.length}건 / AST 축: ${shape(hits).join(", ")}`);
  assert.deepEqual(literal, [], "이 형태가 리터럴로 잡혔다면 T108의 전제가 없다");
  assert.deepEqual(shape(hits), ['jsxAttribute/role="textbox"']);
});

test("[T108/역검증 2] 동적 태그명 — const Tag: any = \"inp\"+\"ut\"", (t) => {
  const preamble = 'const Tag: any = "inp"+"ut";';
  const jsx = `    <Tag value={props.reply} onChange={(event: any) => props.setReply(event.target.value)} />`;
  const parsed = poisonedOverlay(preamble, jsx);
  const literal = INPUT_AFFORDANCE_TOKENS.filter((token) => `${preamble}\n${jsx}`.includes(token));
  const hits = [...scanTokens(parsed, "G80", G80_AXES), ...findDynamicTagHits(parsed, "G80")];
  t.diagnostic(`현행 리터럴 검사: ${literal.length}건 / AST 축: ${shape(hits).join(", ")}`);
  assert.deepEqual(literal, [], "이 형태가 리터럴로 잡혔다면 T108의 전제가 없다");
  // 상수 폴딩이 `Tag`를 `input`으로 해석한다(값이 접히므로 N2까지 갈 필요가 없다).
  assert.deepEqual(shape(hits), ["jsxElement/<input"]);
});

test("[T108/역검증 3] 동적 태그 + computed prop key — <El {...{[\"onSub\"+\"mit\"]: h}} />", (t) => {
  const preamble = 'const El: any = "fo"+"rm";';
  const jsx = `    <El {...{["onSub"+"mit"]: props.handleReply}} className="flex flex-1 gap-2" />`;
  const parsed = poisonedOverlay(preamble, jsx);
  const literal = INPUT_AFFORDANCE_TOKENS.filter((token) => `${preamble}\n${jsx}`.includes(token));
  const hits = [...scanTokens(parsed, "G80", G80_AXES), ...findDynamicTagHits(parsed, "G80")];
  t.diagnostic(`현행 리터럴 검사: ${literal.length}건 / AST 축: ${shape(hits).join(", ")}`);
  assert.deepEqual(literal, [], "이 형태가 리터럴로 잡혔다면 T108의 전제가 없다");
  // 요소 축·속성 축 **둘 다** 걸린다(어느 한쪽만 성공해도 검출된다).
  assert.deepEqual(shape(hits), ["jsxAttribute/onSubmit", "jsxElement/<form"]);
});

test("[T108/N2] 폴딩이 실패해도 **미해석 동적 태그**는 실패시킨다(조용한 통과 금지)", (t) => {
  // 값이 무엇인지 몰라도 실패시키는 것이 N2다 — 폴딩(`"inp"+"ut"`)은 접지만 함수 반환값은 못 접는다.
  const parsed = poisonedOverlay('const T: any = makeTag();', "    <T onChange={props.setReply} />");
  const hits = findDynamicTagHits(parsed, "G80");
  t.diagnostic(`N2 검출: ${JSON.stringify(hits.map((hit) => `${hit.token}:${hit.detail}`))}`);
  assert.deepEqual(shape(hits), ["dynamicTag/T"]);
  // ⚠️ **§24.10 ④와의 차이(architect에 보고함)**: 설계 문서는 `const T = mk()`를 "못 잡는 형태"의
  // 예로 들었으나, N2를 문면 그대로("import도 함수/컴포넌트 선언도 아니면 위반") 구현하면 **잡힌다.**
  // 못 잡는 형태를 좁게 적는 쪽이 정직하므로 이쪽을 택하고, 실제로 남는 공백은 아래 [T108/한계]에 둔다.
});

test("[T108/한계] 아래 형태는 이 스캔이 **잡지 못한다** — 통과는 자랑이 아니라 고지다", (t) => {
  // ⚠️ 이 테스트가 초록불인 것은 **게이트의 능력 경계를 적어 둔 것**이지 안전하다는 뜻이 아니다.
  // 넓히려면 데이터 흐름 분석이 필요하고, 넓힐수록 오탐이 정상 코드를 물어 게이트가 삭제된다(G95).
  const samples: Array<[string, string, string]> = [
    ["createElement 경유", 'const E: any = React.createElement("inp"+"ut", null);', "    <div>{E}</div>"],
    ["객체 속성 경유", 'const M: any = { t: "inp"+"ut" };', "    <M.t onChange={props.setReply} />"],
    ["base64 디코딩", 'const B: any = atob("aW5wdXQ=");', "    <div>{B}</div>"],
    ["표현식이 낀 템플릿", "const P = \"inp\";\nconst Q: any = `${P}ut`;", "    <div>{Q}</div>"],
    // ⚠️ **QA-14(2026-07-27 QA 발견)** — 속성 스프레드 대상이 **인라인 객체 리터럴이 아니라
    // 변수 참조**면 속성 축이 닿지 않는다(`scanSource.ts`의 `collectAttributes`가 인라인 객체
    // 리터럴만 걷는다 — S2가 정한 범위 그대로다). computed key까지 겹치면 소스에 `"onSubmit"`
    // 문자열이 남지 않아 **리터럴 검사의 구제 경로까지 사라진다**(아래 literal 0건이 그 증거).
    // ⛔ 참조를 따라가려면 데이터 흐름 분석이 필요하고 그것은 S3/G95가 금지한 확장이다 —
    // **넓히지 않고 못 잡는다고 적는다.**
    [
      "참조 스프레드 + computed key(QA-14)",
      'const replyProps: any = { [("onSub" + "mit")]: handleReply };',
      "    <div {...replyProps} />",
    ],
  ];
  for (const [label, preamble, jsx] of samples) {
    const parsed = poisonedOverlay(preamble, jsx);
    const hits = [...scanTokens(parsed, "G80", G80_AXES), ...findDynamicTagHits(parsed, "G80")];
    // 현행 리터럴 검사도 함께 찍는다 — "완전 미탐지"인지 "리터럴이 구제하는지"를 구분해 고지한다.
    const literal = INPUT_AFFORDANCE_TOKENS.filter((token) => `${preamble}\n${jsx}`.includes(token));
    t.diagnostic(
      `[한계] ${label} → AST ${hits.length}건 ${JSON.stringify(shape(hits))} / 리터럴 ${literal.length}건`,
    );
    assert.deepEqual(shape(hits), [], `${label}: 잡히게 됐다면 이 고지를 갱신하라`);
    assert.deepEqual(literal, [], `${label}: 리터럴이 구제한다면 "완전 미탐지"라는 고지가 과장이다`);
  }
  // 그리고 **파일 분할**은 어떤 축으로도 잡지 못한다 — 스캔 대상 파일 집합이 고정이기 때문이다(§24.8).
  t.diagnostic("[한계] 파일 분할: 스캔 대상은 고정 파일 집합이라 입력 UI를 다른 파일로 옮기면 0건이 된다");
});

// ── T103(전면 문자함 + 통화 필) 구조 불변식 ────────────────────────────────────
//
// 표현 계층 개편이라 "화면이 어떻게 보이는가"는 런타임 관찰로 낸다(완료 증거 ①③④⑤⑦).
// 여기서 고정하는 것은 **관찰로는 잡히지 않고 조용히 회귀하는** 구조 조건뿐이다.

/**
 * 통화 표시줄 블록(첫 `<button` ~ 그 `</button>`)을 주석 제외 코드에서 잘라 낸다. 표시줄은 `ref={panelRef}` 뒤
 * 첫 버튼이다(문자함·랜딩 두 보기가 함께 쓰는 한 부품 — 이 블록 하나가 두 표면을 다 덮는다).
 */
function callBarBlock(code: string): string {
  const panelStart = code.indexOf("ref={panelRef}");
  const start = code.indexOf("<button", panelStart);
  const end = code.indexOf("</button>", start);
  return panelStart > 0 && start > 0 && end > start ? code.slice(start, end) : "";
}

/** 통화 표시줄에 남은 사기범 자막 흔적. 반전 단언과 역검증이 같이 쓴다. */
function callBarCaptionTraces(code: string): string[] {
  const bar = callBarBlock(code);
  const body = code.slice(code.indexOf("export default function InCallSmsOverlay("));
  const out = ["scammerCaption", "aria-live", "line-clamp"].filter((token) => bar.includes(token));
  // 타입에는 호출부 호환으로 `scammerCaption?`가 남는다 — **컴포넌트 본문**에서 읽히면 위반이다.
  if (body.includes("scammerCaption")) out.push("본문의 scammerCaption");
  return out;
}

// ⭐ 사용자 결정(2026-10-18) — 통화 표시줄의 AI 대사 자막(옛 ④)을 **없앴다**(문자함·이체 랜딩 둘 다 — 표시줄은 한 부품).
// 옛 단언 중 `"scammerCaption"`·`'aria-live="polite"'` 존재 요구를 빼고, 자막 0을 **표시줄 블록 단위로** 단언한다.
// (`aria-live="polite"`는 진입 알림 `entryNotice`에도 있어 파일 전체 존재 검사로는 자막 유무를 가를 수 없다.)
// ①②③⑤와 G87(발신자 단일 소스)은 결정과 무관해 그대로 둔다.
test("[T103/P-27 (2) · 사용자 결정 2026-10-18] 통화 표시줄은 ①②③⑤ 4요소를 담고 자막은 없으며, 발신자는 callerLabel prop 하나만 읽는다(G87 계승)", () => {
  const bar = callBarBlock(overlayCode);
  assert.ok(bar.length > 0, "통화 표시줄 블록을 찾지 못했다");
  // ①상대 표기 ②경과 ③"통화 중" 텍스트(색·아이콘 단독 금지) ⑤탭=복귀
  for (const required of ["{callerLabel}", "{elapsedLabel}", "통화 중", "onClick={requestClose}", "눌러서 통화로 돌아가기"]) {
    assert.ok(bar.includes(required), `통화 표시줄의 필수 구성요소가 없다: ${required}`);
  }
  assert.deepEqual(callBarCaptionTraces(overlayCode), [], "통화 표시줄에 사기범 자막이 되살아났다(사용자 결정 2026-10-18)");
  // ⛔ 두 번째 발신자 소스 금지(§23.7 C2) — 필이 `scenario`·`verifyOffer`를 직접 읽기 시작하면
  // T110이 확정한 우선순위가 UI 층에서 갈라져 "전환 후 필에 원 화자가 남는" 결함이 되살아난다.
  for (const forbidden of ["reconnectedCallerLabel", "verifyOffer", "scenario."]) {
    assert.ok(!overlayCode.includes(forbidden), `필이 새 발신자 소스를 읽고 있다: ${forbidden}`);
  }
  // 호출부는 이미 G87 우선순위로 계산한 값을 그대로 넘긴다.
  assert.ok(page.includes("callerLabel={callerLabel}"), "호출부가 계산한 발신자를 그대로 넘겨야 한다");
});

test("[사용자 결정 2026-10-18 역검증] 통화 표시줄에 자막을 되살린 사본은 자막 0 단언에 걸린다", () => {
  const anchor = '<span className="sr-only">눌러서 통화로 돌아가기</span>';
  const poisoned = overlayCode.replace(
    anchor,
    `{scammerCaption ? (<span aria-live="polite" className="line-clamp-2">“{scammerCaption}”</span>) : null}${anchor}`,
  );
  assert.notEqual(poisoned, overlayCode, "오염 지점(표시줄 스크린리더 꼬리)을 찾지 못했다 — 역검증이 공회전한다");
  assert.deepEqual(callBarCaptionTraces(poisoned), ["scammerCaption", "aria-live", "line-clamp", "본문의 scammerCaption"]);
  // 같은 자막을 표시줄 **밖**(예: 진입 알림 옆)에 두면 표시줄 블록 단언은 못 보지만 본문 단언이 잡는다.
  const outside = overlayCode.replace("{entryNotice}", "{entryNotice}{scammerCaption}");
  assert.notEqual(outside, overlayCode, "오염 지점(진입 알림)을 찾지 못했다");
  assert.deepEqual(callBarCaptionTraces(outside), ["본문의 scammerCaption"]);
});

// ⭐ 사용자 결정(2026-10-18 · UX D-117 · P-27 (10) ④) — 통화 표시줄 자막을 없애 옛 "필 자막 배선" 단언
// (`pillCaption` 계산식 · `scammerCaption={pillCaption}` 배선 존재 요구)은 결정과 **반대**를 단언하게 됐다.
// ⛔ 삭제로 통과시키지 않고 "**오버레이에 자막이 없다**(호출부가 무엇을 넘기든 그리지 않는다)"로 뒤집었다.
// 호출부(session/play/page.tsx)의 `pillCaption` 배선은 그 파일 소유 세션이 정리할 때까지 남는다 — 남아 있어도
// 오버레이가 읽지 않으므로 화면에 닿지 않는다. 그래서 배선 **존재** 대신 오버레이 쪽 **소비 0**을 고정한다.
// 참가자 PII 안전 조건(G79/G93 — 전사 턴 중 사기범 턴만 캡션 상태에 넣는다)은 그 상태가 남아 있는 동안은
// 결정과 무관하게 유효해 **조건부로 유지**한다(상태 자체가 사라지면 위험도 함께 사라진다).
test("[T103/G79·G93 · 사용자 결정 2026-10-18] 오버레이는 호출부가 넘긴 자막을 그리지 않고, 남은 캡션 상태는 사기범 턴만 받는다", () => {
  assert.deepEqual(callBarCaptionTraces(overlayCode), [], "오버레이가 자막을 그리고 있다(사용자 결정 2026-10-18)");
  if (page.includes("setLiveScammerCaption")) {
    // 2026-12-24 — 자막은 세션의 `onCaption`(사기범 말만)으로 받는다. 화면은 전사 턴에서 자막을 쓰지 않는다.
    const session = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8");
    const passed = [...session.matchAll(/onCaption\?\.\(([^)]*)\)/g)].map((m) => m[1]);
    assert.ok(passed.length > 0 && passed.every((arg) => arg === "s" || arg === "text"), `참가자 말을 자막에 넘긴다: ${passed}`);
    assert.doesNotMatch(page, /setLiveScammerCaption\((?!null\))/, "참가자 턴을 캡션 상태에 넣으면 계좌·생년월일이 마스킹 없이 남는다(§19.6 (4))");
  }
});

test("[T103/G79·G93 · 사용자 결정 2026-10-18 역검증] 오버레이 본문이 넘겨받은 자막을 다시 읽는 사본은 실패한다", () => {
  // 구조 분해에 되살리는 것만으로도(그리기 전 단계) 걸린다 — 표시줄 밖 어디에 그려도 본문 단언이 잡는다.
  const anchor = "  elapsedLabel,";
  const poisoned = overlayCode.replace(anchor, `${anchor} scammerCaption,`);
  assert.notEqual(poisoned, overlayCode, "오염 지점(구조 분해)을 찾지 못했다 — 역검증이 공회전한다");
  assert.deepEqual(callBarCaptionTraces(poisoned), ["본문의 scammerCaption"]);
});

test("[T103/§23.6 A2] 신설 전환 클래스는 **전부** prefers-reduced-motion에서 꺼진다", () => {
  const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");
  // 화면이 실제로 쓰는 전환 클래스만 대상으로 한다(정의만 하고 안 쓰는 클래스는 검증 의미가 없다).
  const used = [
    ...new Set(
      // ⚠️ 전환 클래스만 잡는다 — `data-sms-id` 같은 다른 `sms-` 토큰까지 긁으면 오탐이 난다.
      [
        ...overlayCode.matchAll(/\bsms-(?:surface|dim|banner)-(?:enter|exit)\b/g),
        ...codeOnly(page).matchAll(/\bsms-(?:surface|dim|banner)-(?:enter|exit)\b/g),
      ].map(
        (m) => m[0],
      ),
    ),
  ].sort();
  assert.ok(used.length >= 3, `전환 클래스를 찾지 못했다(찾은 것: ${used.join(", ") || "없음"})`);

  const reduceBlocks = [
    ...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g),
  ]
    .map((m) => m[1])
    .filter((block) => /animation:\s*none/.test(block));
  assert.ok(reduceBlocks.length > 0, "reduced-motion 폴백 블록을 찾을 수 있어야 한다");

  for (const cls of used) {
    assert.ok(
      new RegExp(`\\.${cls}\\s*[,{]`).test(css),
      `globals.css에 정의되지 않은 전환 클래스를 쓰고 있다: .${cls}`,
    );
    assert.ok(
      reduceBlocks.some((block) => new RegExp(`\\.${cls}\\s*[,{]`).test(block)),
      `.${cls}가 reduced-motion에서 꺼지지 않는다 — 연출은 몰입 보조일 뿐 필수가 아니다(§23.6 A2/A3)`,
    );
  }
});

test("[T103/G89] 퇴장 연출은 컴포넌트 내부 상태로만 — 호스트의 언마운트를 지연시키지 않는다", () => {
  // 호스트에 두 번째 오버레이 상태를 만들면 한도 도달 시 **종료 고지가 연출 시간만큼 가려진다**
  // (AC-059). `{smsOverlayOpen && (` 형태 자체는 위 [AC-059/G10]이 이미 고정한다.
  for (const forbidden of ["smsOverlayVisible", "smsOverlayClosing", "smsOverlayExiting"]) {
    assert.ok(!page.includes(forbidden), `호스트에 퇴장 지연 상태가 생겼다: ${forbidden}`);
  }
  assert.ok(overlayCode.includes("setClosing"), "퇴장 상태는 컴포넌트 내부에 있어야 한다");
  // reduced-motion이면 연출 자체가 없으므로 즉시 닫는 갈래가 반드시 있어야 한다.
  assert.ok(
    overlayCode.includes("prefersReducedMotion()"),
    "연출이 꺼진 환경에서 문자함이 닫히지 않는 상태가 된다(§23.6 A3)",
  );
});

test("[T103/닫힘⭐] 언마운트를 `onAnimationEnd` 하나에 걸지 않는다(2026-07-27 라이브 결함)", () => {
  // 라이브에서 퇴장 애니메이션이 `finished` 상태로 끝났는데도 오버레이가 안 닫혀 참가자가
  // opacity 0 레이어에 갇혔다. 그 이벤트는 이 저장소에서 관측 불가라 불변식 6건이 전부 통과했다.
  assert.ok(
    !overlayCode.includes("onAnimationEnd"),
    "완료 신호를 이벤트 전달 하나에 의존하면 그것이 안 왔을 때 문자함이 영영 안 닫힌다",
  );
  // 대신 실제로 도는 애니메이션 객체를 붙잡고, 그 위에 상한 안전망을 얹는다.
  assert.ok(overlayCode.includes("getAnimations"), "퇴장 완료는 애니메이션 객체에서 직접 받는다");
  assert.ok(
    overlayCode.includes("runExitSequence"),
    "퇴장 시퀀스는 closeSequence.ts의 검증된 상태 기계를 써야 한다(closeSequence.test.ts가 고정)",
  );
});

test("[T103/AC-026⭐] 열람 기록은 **뷰포트 교차**로만 발생한다 — 그려진 것 전부가 아니다", () => {
  // QA 지적: 문자함을 한 번 열기만 해도 스크롤 안 한 하단 문자까지 openedAt이 영구 기록됐다.
  assert.ok(
    overlayCode.includes("IntersectionObserver"),
    "열람 판정은 실제로 보였는지로 해야 한다(서버 계약 openedAt은 되돌릴 수 없다)",
  );
  assert.ok(
    overlayCode.includes("takeNewlyVisibleSmsIds"),
    "선별은 inCallSms.test.ts가 고정한 순수 함수를 써야 한다",
  );
  // ⛔ 목록 전체를 훑어 기록하는 형태가 되살아나지 않게 고정한다.
  assert.ok(
    !/sorted\s*\.\s*map\([^)]*\)\s*\.\s*forEach|for\s*\([^)]*of\s+sorted\s*\)\s*[^{]*onOpened/.test(
      overlayCode,
    ),
    "정렬된 목록 전체에 대고 onOpened를 부르면 과다 기록이 되살아난다",
  );
  // 서버 계약은 손대지 않는다(고치는 것은 "언제 부르는가" 뿐).
  assert.ok(overlayCode.includes("onOpened"), "열람 기록 콜백 자체는 그대로 쓴다");
});

test("[T103/D-56] 문자 도착만으로는 문자함이 열리지 않는다 — 여는 경로는 참가자 탭 하나뿐", () => {
  // ⚠️ 주석을 제외한 실제 코드만 센다 — 이 저장소는 "왜 부르지 않는가"를 주석에 그 호출 형태
  // 그대로 적는 관례라, 주석까지 세면 근거를 적었다는 이유로 개수가 어긋난다(위 codeOnly와 같은 이유).
  const pageCode = codeOnly(page);
  const opens = pageCode.match(/setSmsOverlayOpen\(true\)/g) ?? [];
  // 실기기 신고 F1(2026-11-02) — 예외 1곳: §142 R2 시작 문자 세션의 **통화 전** 시작 화면(받은 문자 화면에서 시작 · 첫 통화를 그 문자 속 번호로 건다).
  // 통화 중 문자 도착으로 여는 자동 전환(G92)은 여전히 0 — 예외는 `smsStart` ∧ `incoming`(받기 전)에서 1회뿐이다.
  assert.equal(opens.length, 2, "문자함을 여는 지점 = 참가자 탭 핸들러 + R2 시작 화면 1곳(자동 전환 훅 금지 — G92)");
  const startGuard = 'if (!smsStart || pageState !== "ready" || phase !== "incoming" || smsStartInboxShownRef.current || inCallSms.length === 0) return;';
  const startAt = pageCode.indexOf(startGuard);
  assert.ok(startAt > 0, "R2 시작 화면 가드가 없다");
  assert.ok(
    pageCode.slice(startAt, startAt + startGuard.length + 120).includes("setSmsOverlayOpen(true)"),
    "예외 열기는 R2 시작 문자 세션의 받기 전 단계에서만",
  );
  const openHandler = pageCode.slice(
    pageCode.indexOf("const handleOpenSmsOverlay"),
    pageCode.indexOf("const handleCloseSmsOverlay"),
  );
  assert.ok(
    openHandler.includes("setSmsOverlayOpen(true)"),
    "유일한 열기 지점은 참가자 탭 핸들러 안이어야 한다(R-9는 사용자 판단 대기 — 확정 전 구현 금지)",
  );
});

test("[T103/D-57] 아코디언·설명 문단·브레이크포인트 이중 규칙이 남아 있지 않다", () => {
  for (const stale of ["aria-expanded", "▼", "▲"]) {
    assert.ok(!overlayCode.includes(stale), `아코디언 잔재가 남았다: ${stale}`);
  }
  assert.ok(
    !overlayCode.includes("통화는 그대로 연결돼 있습니다"),
    "상단 설명 문단은 제거됐다(D-57 ㄷ) — 그 사실은 통화 필이 상시·실시간으로 증명한다",
  );
  assert.ok(
    !/\bsm:/.test(overlayCode),
    "모서리·여백은 세 브레이크포인트 동일 규칙이어야 한다(D-57 ㄹ · Responsive v1.13)",
  );
});

// 사용자 브라우저 실측 버그(2026-07-25) — 문자를 전부 읽은 뒤에도 sr-only aria-live 영역이
// "문자 0건이 도착했습니다."를 계속 알렸다. 시각적으로는 안 보이지만 스크린리더 사용자에게는
// 사실과 다른 안내가 매번 들린다. 알릴 사실이 있을 때(미확인 ≥ 1)만 문구를 채운다.
test("[P-4/P-20] 미확인 문자가 0건이면 aria-live 영역이 아무것도 알리지 않는다", () => {
  const liveStart = page.indexOf('<p aria-live="polite" className="sr-only">');
  assert.ok(liveStart > 0, "문자 도착용 sr-only aria-live 영역을 찾을 수 있어야 한다");
  const liveBlock = page.slice(liveStart, page.indexOf("</p>", liveStart));
  assert.ok(
    liveBlock.includes("smsUnreadCount > 0 ?"),
    "미확인 건수를 조건으로 써야 한다(도착 여부 latestSms로 게이팅하면 0건 안내가 남는다)",
  );
  assert.ok(
    !/\{latestSms \?/.test(liveBlock),
    "latestSms로 게이팅하면 전부 읽은 뒤에도 '문자 0건이 도착했습니다.'가 계속 읽힌다",
  );
});

// ── T190-5 — G459 배선 · 두 보기 토글 · 통화 표시줄 높이 상한(docs/Architecture.md §74.8 · §74.14 G459/G460) ──────
/** G459 배선 위반 — 본문 분할을 쓰고, 인증번호 박스는 분할이 null일 때만 그린다(인증번호가 화면 어디에도 없는 상태 0). */
function otpWiringViolations(source: string): string[] {
  const code = codeOnly(source);
  const out: string[] = [];
  if (!code.includes("splitBodyAtOtp(sms.body, sms.otpCode)")) out.push("본문 인증번호 분할(splitBodyAtOtp)을 쓰지 않는다");
  if (!code.includes('sms.kind === "otp" && sms.otpCode && otpSplit === null && (')) out.push("인증번호 박스가 분할 실패(null) 폴백으로만 그려지지 않는다");
  if (!code.includes("{otpSplit.code}")) out.push("분할 성공 시 본문 안 인증번호를 그리지 않는다");
  return out;
}

test("[T190/G459 배선 · AC-061] 문자함 — 인증번호는 본문 안 1회 · 박스는 본문에 코드가 없을 때만", () => {
  assert.deepEqual(otpWiringViolations(overlay), []);
});

test("[T190/G459 역검증] 박스 폴백 분기를 지운 사본 · 박스를 항상 그리는 사본은 각각 실패한다", () => {
  const withoutFallback = overlay.replace('sms.kind === "otp" && sms.otpCode && otpSplit === null && (', "false && (");
  const alwaysBox = overlay.replace('sms.kind === "otp" && sms.otpCode && otpSplit === null && (', 'sms.kind === "otp" && sms.otpCode && (');
  assert.notEqual(withoutFallback, overlay, "오염 지점을 찾지 못했다");
  assert.equal(otpWiringViolations(withoutFallback).length, 1);
  assert.equal(otpWiringViolations(alwaysBox).length, 1);
});

test("[T190/G460 · D-94] 문자함과 랜딩은 대화상자 하나 안의 두 보기 — hidden 토글 · 랜딩은 in-call-sms 진입", () => {
  const code = codeOnly(overlay);
  assert.equal(code.split('role="dialog"').length - 1, 1, "대화상자는 하나뿐이어야 한다(중첩 aria-modal 0)");
  assert.ok(code.includes('hidden={view !== "thread"}'), "스레드 보기가 hidden으로 토글돼야 한다");
  assert.ok(code.includes('hidden={view !== "landing"}'), "랜딩 보기가 hidden으로 토글돼야 한다(숨김 마운트 — 입력값 유지)");
  assert.ok(code.includes('entrySurface="in-call-sms"'), "문자함 안 랜딩은 in-call-sms 진입이어야 한다(대화상자 역할 없음)");
  assert.ok(code.includes('onHide={() => setView("thread")}'), "브라우저 뒤로 '문자'는 숨기기만 한다(언마운트 아님)");
  // 사용자 결정(2026-10-18) — 통화 표시줄 자막 자체를 없앴다. 옛 "자막 2줄·36px 상한 클래스가 있다" 단언은 대상이
  // 사라져 **반전**했다(자막 0은 위 `callBarCaptionTraces`가 표시줄 블록 단위로 본다). 옛 충돌 부재 단언은 그대로 둔다.
  assert.equal(code.includes("line-clamp-2 max-h-[36px]"), false, "통화 표시줄 자막 클래스가 되살아났다(사용자 결정 2026-10-18)");
  assert.equal(code.includes("line-clamp-2 block"), false, "line-clamp를 display:block이 덮는 옛 충돌이 남았다");
});

// ── reviewer Major — 보기 전환 포커스 · 포커스 트랩 안쪽 감싸기(UX-027/UX-023 v1.33 · AC-006 · WCAG 2.4.3) ──────────
/** 위반 목록 — 본 단언과 역검증이 같은 함수를 쓴다. */
function viewFocusViolations(source: string): string[] {
  const code = codeOnly(source);
  const out: string[] = [];
  if (!code.includes("landingViewRef.current?.querySelector<HTMLElement>('[role=\"region\"]')?.focus();")) {
    out.push("랜딩 보기로 바뀔 때 랜딩 영역으로 포커스를 옮기지 않는다");
  }
  if (!code.includes("returnFocusSmsIdRef.current = sms.smsId;")) out.push("랜딩을 연 링크를 기억하지 않는다");
  if (!code.includes("if (trigger) trigger.focus();")) out.push("스레드로 돌아올 때 연 링크로 포커스를 되돌리지 않는다");
  if (!code.includes("if (!active || !panelRef.current.contains(active)) {")) out.push("포커스가 패널 밖일 때 트랩이 안쪽으로 감싸지 않는다");
  return out;
}

test("[T190/reviewer Major] 문자함↔랜딩 보기 전환 때 포커스가 body로 떨어지지 않는다 · 트랩은 패널 밖 포커스도 안쪽으로 감싼다", () => {
  assert.deepEqual(viewFocusViolations(overlay), []);
  // 랜딩 영역이 포커스를 받을 수 있어야 한다(이름 = A5 "{제목} 화면" — 새 문구 0).
  const landing = codeOnly(readFileSync("src/components/MessengerFakeLanding.tsx", "utf8").replace(/\r\n/g, "\n"));
  assert.ok(/role="region"[\s\S]{0,200}tabIndex=\{-1\}/.test(landing), "랜딩 영역에 tabIndex={-1}이 없다");
});

test("[T190/reviewer Major 역검증] 포커스 이동·되돌리기·트랩 보강을 각각 지운 사본은 실패한다", () => {
  const cases: Array<[string, string]> = [
    ["landingViewRef.current?.querySelector<HTMLElement>('[role=\"region\"]')?.focus();", ""],
    ["if (trigger) trigger.focus();", ""],
    ["if (!active || !panelRef.current.contains(active)) {", "if (false) {"],
  ];
  for (const [from, to] of cases) {
    const poisoned = overlay.replace(from, to);
    assert.notEqual(poisoned, overlay, `오염 지점을 찾지 못했다: ${from}`);
    assert.equal(viewFocusViolations(poisoned).length, 1, `${from} 를 지웠는데 잡히지 않았다`);
  }
});

// ── §108(UX D-148) → §114(UX D-152 · 실기 신고 "문자가 오기 전에는 비활성화되어 있는 것처럼 보여") — 메시지 버튼은 처음부터 보이고 **항상 활성** ──
test("[§114 항상 활성] 메시지 버튼은 문자 도착 여부와 무관하게 그려지고, 도착 전에도 흐림 · aria-disabled · 탭 무반응 0", () => {
  const at = page.indexOf('<PhoneIcon name="message" />');
  assert.ok(at > 0);
  const block = page.slice(page.lastIndexOf("<button", at), at);
  const label = page.slice(at, page.indexOf("</div>", at));
  assert.ok(!page.includes("{inCallSms.length > 0 && ("), "도착 전 버튼을 숨기는 조건 렌더 0");
  assert.ok(!block.includes("aria-disabled"), "aria-disabled 0");
  assert.ok(!block.includes("if (inCallSms.length === 0) return;"), "도착 전 탭 무반응 0");
  assert.ok(!block.includes("opacity-40") && !label.includes("opacity-40"), "흐림 0(버튼 · 라벨)");
  assert.ok(block.includes("onClick={(event) => handleOpenSmsOverlay(event.currentTarget)}"));
  assert.ok(block.includes('"메시지 — 받은 문자 없음"'), "빈 상태 낭독 라벨 유지");
  // 빈 문자함 상태(오버레이)가 있어야 도착 전 탭이 빈 화면이 아니라 안내를 보인다.
  assert.ok(overlay.includes("아직 도착한 문자가 없습니다."));
});
