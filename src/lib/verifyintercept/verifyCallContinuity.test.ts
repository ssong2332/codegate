// T83 / AC-071·AC-019·AC-006 구조 불변식 회귀 방어 (Architecture.md §16.2 · §16.6 G26,
// `src/lib/incallsms/callContinuity.test.ts`와 **같은 방식·같은 이유**).
//
// **왜 소스 텍스트를 검사하는가**: 이 태스크의 하드 요구 세 가지는 렌더 **구조**로만 지켜진다.
//   (1) 확인 화면을 보는 동안 통화가 끊기지 않는다 — 오버레이를 early return하거나 라우트로 옮기면
//       세션 컴포넌트가 언마운트된다(§15.6 G10).
//   (2) 두 오버레이가 **동시에 열리지 않는다** — 중첩 aria-modal은 포커스 트랩이 겹쳐 "훈련 종료"
//       도달성이 깨진다(§16.6 G26 / AC-006).
//   (3) **실 발신 경로가 존재하지 않는다**(AC-019) — "안 하도록 조심한다"가 아니라 **경로가 없어서
//       불가능**해야 한다는 것이 UX-031 P-24 (6)의 완료 판정 문면이다.
// 이 저장소에는 React 렌더러 테스트 러너가 없어 마운트 유지를 런타임으로 관측할 수 없으므로,
// **깨지는 방식이 정해져 있는** 이 불변식들을 소스 수준에서 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { deskTransferNoticeText, holdsAnnounceForIdentity, IDENTITY_HOLD_MAX_SCAMMER_TURNS, INITIAL_IDENTITY_CHECK, noteIdentityLine, saysDeskTransfer } from "./verifyIntercept.ts";

const page = readFileSync("src/app/session/play/page.tsx", "utf8");
const lib = readFileSync("src/lib/verifyintercept/verifyIntercept.ts", "utf8");
const apiTypes = readFileSync("src/lib/api/types.ts", "utf8");

/**
 * 주석을 걷어낸 **실제 코드·렌더 문자열만** 남긴다. 이 파일들의 주석에는 "…를 두지 않는다"처럼
 * 금지 대상 단어가 근거 서술로 등장하므로(설계 근거를 지우지 않기 위해 그대로 둔다), 금지 검사는
 * 렌더·실행되는 부분만 대상으로 한다.
 */
function codeOnly(source: string): string {
  return source
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("//") && !trimmed.startsWith("*") && !trimmed.startsWith("/*");
    })
    .join("\n");
}

// UX D-190(2026-12-28 사용자 신고 "연결한다고 할 때 다른 페이지로 넘어가는데 실제로 그렇게 되지 않는다") — 넘기는 동안 통화 화면 그대로다.
// D-68(전환 시트)과 G87(라벨 전환)을 대체한다.
test("[D-190] 확인 창구로 넘겨도 화면을 덮지 않는다 — 전환 시트 파일 · 렌더 · 상태 0", () => {
  assert.ok(!existsSync("src/components/VerifyCallOverlay.tsx"), "전환 시트가 되살아났다");
  const code = codeOnly(page);
  for (const gone of ["VerifyCallOverlay", "verifyOverlayOpen", "handleOpenVerifyOverlay", "확인 부서로 연결 요청"]) assert.ok(!code.includes(gone), gone);
});

/** 넘김 실행 함수(`handlePlaceVerifyCall`)와 대기음 effect의 소스. */
const handoffBlock = () => page.slice(page.indexOf("const handlePlaceVerifyCall = async"), page.indexOf("handoffQuiet]);"));

test("[D-190] 넘기는 동안 — 마이크를 멈추고 대기음만 들리며, 상대가 말하거나 종료되면 멈춘다", () => {
  const block = handoffBlock();
  assert.ok(block.includes('setHandoff("dialing");') && block.includes('if (callMode === "fallback") speech.stop();'));
  assert.ok(page.includes('const verifyDialing = handoff === "dialing";'));
  assert.ok(block.includes('const handoffQuiet = (verifyDialing || (handoff !== "idle" && callMode === "realtime")) && !endLatched && !realtime.isAgentSpeaking && !playbackUrl;'));
  assert.ok(page.includes('window.setTimeout(() => setHandoff("idle"), LEG_TRANSFER_HOLD_TONE_CAP_MS)'), "전송 신호가 오지 않으면 대기음이 되풀이된다");
  assert.match(block, /if \(!handoffQuiet\) return;\s+startHoldTone\(\);\s+return stopHoldTone;/);
  // 실패해도 넘김 상태가 남지 않는다(마이크가 닫힌 채 남지 않게) · 실패는 화면 한 줄로 알린다(P-4).
  assert.ok(block.includes('setHandoff((current) => (current === "dialing" ? "idle" : current));'));
  assert.ok(page.includes("{verifyError && ("), "실패 안내 줄");
});

test("[D-190] 화면이 그대로인 대신 낭독으로 넘기는 중임을 알린다", () => {
  assert.match(page, /<p role="status" className="sr-only">\s+\{verifyDialing \? "다른 담당자에게 연결하는 중입니다/);
});

test("[D-191] 넘긴다는 말 판별 — 묻기 · 거절 · 다른 연결은 넘긴다는 말이 아니다", () => {
  for (const said of [
    "그럼 확인창구로 연결해 드리겠습니다. 끊지 마시고 잠시만 기다려 주세요.",
    "제가 바로 연결해드릴게요.",
    "담당 부서로 돌려 드리겠습니다, 문제 없습니다.",
    "확인 부서로 넘겨드릴게요",
    "창구로 연결하겠습니다",
  ]) assert.equal(saysDeskTransfer(said), true, said);
  for (const not of ["확인창구로 연결해 드릴까요?", "지금은 연결해 드리기 어렵습니다.", "연결해 드리겠다고 말씀드린 적 없습니다", "직접 확인해 보셔도 됩니다.", "통화 연결이 안 좋네요."])
    assert.equal(saysDeskTransfer(not), false, not);
  assert.equal(saysDeskTransfer(deskTransferNoticeText("금융사고대응 확인창구")), true);
});

test("[D-191] 은행 통화 — 성함 · 생년월일을 물었으면 답을 받을 때까지 창구 이야기를 꺼내지 않는다(2026-12-31 실통화 대사)", () => {
  type Line = ["user" | "scammer", string];
  const held = (lines: Line[], scammerTurns = 4) =>
    holdsAnnounceForIdentity({ ...lines.reduce((s, [role, text]) => noteIdentityLine(s, role, text), INITIAL_IDENTITY_CHECK), scammerTurns });
  const call: Line[] = [
    ["scammer", "조회 절차를 진행하기 위해서 먼저 성함과 생년월일을 말씀해 주시겠습니까?"],
    ["user", "감수요."],
    ["scammer", "김수 고객님, 확인 감사합니다. 본인 확인을 위해 생년월일도 말씀해 주시겠습니까?"],
    ["user", "감수요."],
    ["scammer", "지금 출금이 진행 중이라 몇 분 안에 처리하셔야 자금을 보호할 수 있습니다."],
  ];
  assert.equal(held(call), true, "재촉하는 말 하나에 풀리지 않는다");
  assert.equal(held([...call, ["user", "아니, 담당자 좀 바꿔 주세요."]]), false);
  assert.equal(held([...call, ["user", "제가 직접 확인해 볼게요"]]), false);
  for (const birth of ["김하늘이고 1990년 3월 5일이요", "구십년생이요", "구공공삼공오요", "900305"]) assert.equal(held([...call, ["user", birth]]), false, birth);
  assert.equal(held([["scammer", "비정상 출금 시도가 확인되었습니다."], ["user", "네"]]), false, "묻지 않았으면 미룰 것이 없다");
  assert.equal(held(call, IDENTITY_HOLD_MAX_SCAMMER_TURNS), false, "끝까지 말하지 않아도 언젠가는 넘긴다");
  assert.ok(page.includes('verifySeries === "A" && holdsAnnounceForIdentity('), "다른 시나리오는 그대로다");
});

test("[D-191] 넘기는 중에는 침묵 재촉을 보내지 않는다(2026-12-31 실통화 — 음악 중에 넘긴다는 말을 또 했다)", () => {
  const live = readFileSync(new URL("../realtime/GeminiVoiceSession.tsx", import.meta.url), "utf8");
  assert.ok(live.includes('event.turn.kind === "silence" && handlersRef.current.isHandingOff()) return;'));
  assert.ok(page.includes('isHandingOff={() => handoff !== "idle"}'));
});

test("[D-191] 실통화에서 놓친 넘긴다는 말투를 알아듣는다", () => {
  assert.ok(saysDeskTransfer("네, 직접 확인해 보시는 게 맞습니다. 환급지원센터 확인창구로 연결해 드릴 테니 잠시만 기다려 주세요."));
  assert.ok(saysDeskTransfer("확인창구로 연결 도와드리겠습니다."));
  assert.equal(saysDeskTransfer("연결해 드릴 테니 성함부터 말씀해 주세요."), false, "아직 물을 것이 남았다");
});

test("[D-191] 넘긴다고 말했으면 한 턴 더 기다리지 않고, 그 사이 마이크를 멈추고 음악을 튼다", () => {
  assert.ok(page.includes("deskTransferSaidRef.current || (announcedAtTurns !== null && completedScammerTurns > announcedAtTurns);"));
  assert.ok(page.includes('if (leaving) setHandoff("leaving");') && page.includes('current === "leaving" ? "idle" : current'), "실패하면 되돌린다");
  assert.equal(page.split('muted={muted || verifyDialing || handoff === "leaving"}').length - 1, 2);
});

test("[D-191] 넘긴다는 말이 없었으면 그 한마디를 먼저 시키고 넘긴다 · 넘기는 동안 한 줄이 보인다", () => {
  const place = handoffBlock();
  const first = place.indexOf("if (!(await sayDeskTransferFirst(verifyOffer.deskLabel))) return;");
  assert.ok(first > 0 && first < place.indexOf('setHandoff("dialing");'));
  const say = page.slice(page.indexOf("const sayDeskTransferFirst = async"), page.indexOf("const handlePlaceVerifyCall = async"));
  assert.ok(say.includes('delivery: "handoffNotice"') && say.includes("DESK_TRANSFER_NOTICE_CAP_MS"));
  assert.ok(say.includes("!isEndLatched(callEndingRef.current)"), "기다리는 사이 통화가 끝났으면 넘기지 않는다");
  assert.ok(page.includes("const deskConnectingLabel = handoffQuiet && verifyOffer && callMode === \"realtime\" ?"));
});

test("[D-35] 확인 오버레이는 라우트가 아니다 — 신규 라우트도, 오버레이 경로의 router.push도 없다", () => {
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
    !routeDirs.some((d) => /session\/verify|verify-call|confirm-call/.test(d)),
    `확인 전용 라우트를 만들면 통화가 끊긴다(D-35): ${routeDirs.join(", ")}`,
  );
  assert.ok(!handoffBlock().includes("router."), "넘김에서 라우팅하면 통화가 끊긴다");
});

test("[AC-006] 한도 도달 · 상시 종료는 넘기는 중이어도 공통 종료 함수로 끝난다", () => {
  const autoEndStart = page.indexOf("const autoEndedRef");
  const autoEndBlock = page.slice(autoEndStart, page.indexOf("}, [callMode, phase, elapsedSec", autoEndStart));
  assert.ok(autoEndBlock.includes('await endCall("limit")'));
  assert.ok(!/if\s*\([^)]*(handoff|verifyDialing)/.test(autoEndBlock), "넘김 상태가 한도 종료를 게이팅하면 안 된다(§15.1.1)");
  const endTraining = page.slice(page.indexOf("const handleEndTraining"), page.indexOf("const handleRequestReverseEscalation"));
  assert.ok(endTraining.includes('await endCall("user")'));
});

test("[AC-019 하드] 실 발신·외부 이동 경로가 **코드에 존재하지 않는다**(조심이 아니라 부재)", () => {
  for (const [name, raw] of [
    ["play/page.tsx 넘김", handoffBlock()],
    ["verifyIntercept.ts", lib],
  ] as const) {
    const source = codeOnly(raw);
    assert.ok(!/tel:/.test(source), `tel: 스킴이 있으면 안 된다: ${name}`);
    assert.ok(!/href=/.test(source), `외부 링크가 있으면 안 된다: ${name}`);
    assert.ok(!/window\.open|location\.(href|assign|replace)/.test(source), `외부 이동 금지: ${name}`);
    assert.ok(!/<input/.test(source), `자유 입력 필드가 있으면 안 된다(번호 입력 금지): ${name}`);
    assert.ok(!/navigator\.clipboard/.test(source), `번호 복사 동선을 대신 만들지 않는다: ${name}`);
  }
});

test("[AC-019 하드] 콜러블 요청 계약에 번호·URL·발신 대상 필드가 없다", () => {
  const block = apiTypes.slice(
    apiTypes.indexOf("export type VerifyCallMode"),
    apiTypes.indexOf("DeliverVerifyReconnectResponse") + 80,
  );
  assert.ok(block.length > 0, "확인 콜러블 계약 블록을 찾을 수 있어야 한다");
  for (const banned of ["url", "tel", "phoneNumber", "dialTarget", "displayNumber"]) {
    assert.ok(
      !new RegExp(`\\b${banned}\\??:`).test(block),
      `요청/응답 계약에 ${banned} 필드가 있으면 안 된다`,
    );
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐ T110 / §22.6 5단계 — **G85-UI: 화면에서 번호가 되살아나지 못하게 한다**
//
// 통화→통화는 **호 전환(넘겨주기)** 이므로 참가자는 번호를 받지 않는다(ADR-0013). 카탈로그에서
// `displayNumber`를 지웠어도 **화면 코드가 값을 되살릴 여지**가 남으면 다음 사람이 그 값을 근거로
// 번호를 화면에 되돌린다 = 결함 재발 경로(§22.7 G85). 그래서 소스 수준에서 못박는다.
// ══════════════════════════════════════════════════════════════════════════════
test("[T110/G85-UI] 확인 표면 소스에 `displayNumber` 참조가 0건이다", () => {
  for (const [name, raw] of [
    ["session/play/page.tsx", page],
    ["lib/verifyintercept/verifyIntercept.ts", lib],
  ] as const) {
    assert.ok(
      !/displayNumber/.test(codeOnly(raw)),
      `호 전환 모델에는 안내 번호가 없다 — 참조가 남으면 화면에 번호가 되돌아온다: ${name}`,
    );
  }
});

test("[T110/G85-UI] 넘김 코드의 문구에 '번호' · 발신 은유가 0건이다", () => {
  const rendered = codeOnly(handoffBlock());
  assert.ok(!/번호/.test(rendered) && !/걸기|걸어보기/.test(rendered));
});

test("[T110/G85-UI/§49 V5] 통화 셸에 번호 은유·상시 트리거 문구가 없다 — 단, C8 발신자 라벨은 무변경", () => {
  const rendered = codeOnly(page);
  assert.ok(!/안내받은 번호/.test(rendered), "'안내받은 번호'는 폐기된 dial-out 모델의 문구다");
  assert.ok(
    !rendered.includes("확인 부서로 연결해 달라고 하기"),
    "D-67 — 앱이 창구 존재를 앞지르는 옛 문구가 되살아나면 안 된다(§16.1.4 3행 위반)",
  );
  // ⭐⭐ §49(V5, 2026-08-02 정정) — 참가자가 탭하던 상시 트리거 컨트롤("직접 확인해 볼게요")
  // 자체가 완전히 삭제됐다. 되살아나면 게이트 도달 즉시 자동 전환이라는 새 계약과 모순된다
  // (두 번째 확인 컨트롤을 두지 않는다는 C3 원칙이 계열 A까지 넓어진 것).
  assert.ok(
    !rendered.includes("직접 확인해 볼게요"),
    "V5 — 상시 트리거 컨트롤 문구가 되살아나면 안 된다(컨트롤 완전 제거)",
  );
  // ⚠️ **여기서 '번호' 전면 금지를 걸지 않는 이유(근거를 남긴다)**: 이 화면에는 확인 흐름과 무관한
  // '번호' 문자열이 정당하게 존재한다 — 다이얼패드(AC-026)와 **C8 발신자 라벨 폴백**이다.
  // UX D-190 — 라벨은 넘긴 뒤에도 그대로다(저장 안 된 번호에 창구 이름이 뜰 길이 없다 · 다통화 넘김 `labelAfterLegConnect`와 같은 규칙).
  assert.ok(rendered.includes('const baseCallerLabel = scenario.callerLabel ?? "발신번호 표시제한";'));
  assert.ok(!rendered.includes("reconnectedCallerLabel"), "창구 이름으로 바뀌는 라벨이 되살아났다");
  // 창구 이름 한 줄은 글 대화(폴백)에서만 — 음성 통화에는 없다.
  assert.match(rendered, /callMode === "fallback" && verifyOffer\?\.placedAtMs !== undefined/);
});

test("[D-48] 넘기는 동안 '유효 대처' 선택지를 두지 않는다(무력감·정답 유출 동시 방지)", () => {
  assert.ok(!/다른 기기|알고 있는 번호|112|1332/.test(codeOnly(handoffBlock())), "유효 대처 · 신고처는 리포트에서만 제시된다");
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐ T118 / §25.3 — **층 A5-α 배선의 소스 수준 고정**
//
// ⚠️ **왜 소스를 보는가**: A5의 발동 **판정**은 순수 함수로 내려 단위 테스트로 고정했지만
// (`verifyIntercept.test.ts`), 그 판정을 **어디에 걸었는지**(턴 경계 · turnComplete:false · 전사
// 미기록)는 브라우저 이벤트 위에서만 관측된다. 이 저장소에는 React 렌더러 러너가 없으므로 —
// 이 파일이 이미 그 이유로 존재한다 — **깨지는 방식이 정해져 있는** 배선을 소스로 못박는다.
// ══════════════════════════════════════════════════════════════════════════════

const geminiSession = readFileSync("src/lib/realtime/GeminiVoiceSession.tsx", "utf8");

test("[T118/A5-α] 전환 상태 단언은 `turnComplete: false`로 나간다(턴 슬롯 소비 0)", () => {
  const source = codeOnly(geminiSession);
  const effect = source.slice(source.indexOf("personaStateTurn.text.trim()"));
  assert.ok(effect.length > 0, "personaStateTurn effect가 있어야 한다");
  assert.ok(
    /sendClientContent\(\{\s*turns: personaStateTurn\.text,\s*turnComplete: false\s*\}\)/.test(
      effect.slice(0, 400),
    ),
    "true로 바꾸면 주입이 곧 발화를 유발해 사기범이 한 턴에 두 번 말한다(§25.3 (4) P-1 실측)",
  );
});

test("[T118/G105] A5 주입은 전사에 기록되지 않는다(리포트가 '사용자가 말했다'고 오판하지 않게)", () => {
  const source = codeOnly(geminiSession);
  const effect = source.slice(source.indexOf("personaStateTurn.text.trim()"), source.length);
  const body = effect.slice(0, effect.indexOf("}, [personaStateTurn?.seq]"));
  assert.ok(body.length > 0, "effect 본문을 잘라낼 수 있어야 한다");
  assert.ok(!/onTranscriptTurn/.test(body), "오케스트레이션 신호는 전사가 아니다(G105)");
});

test("[T118/§25.4] 같은 렌더에서 겹치면 `instructionTurn`이 먼저 나간다(effect 선언 순서로 강제)", () => {
  const source = codeOnly(geminiSession);
  assert.ok(
    source.indexOf("}, [instructionTurn?.seq]") < source.indexOf("}, [personaStateTurn?.seq]"),
    "순서가 정해져 있지 않으면 재현 불가능한 관찰이 생긴다(A5-α 결정론 계약)",
  );
});

test("[T118/G99] 재주입은 **사기범 턴 경계**에서 순수 함수 판정을 거쳐서만 일어난다", () => {
  const rendered = codeOnly(page);
  const handler = rendered.slice(
    rendered.indexOf("const handleScammerTurnComplete"),
    rendered.indexOf("// 통화 경과 타이머"),
  );
  assert.ok(handler.includes("shouldReinjectTransferState("), "판정을 호출부에 인라인하지 않는다");
  assert.ok(
    handler.includes("userTurnsSinceLastInjection: userTurnsSinceInjectionRef.current"),
    "사용자 발화 카운터를 넘기지 않으면 자기 구동 루프가 된다(G99)",
  );
  assert.ok(
    handler.includes("userTurnsSinceInjectionRef.current = 0"),
    "주입 직후 카운터를 0으로 되돌리지 않으면 매 턴 재주입이 된다(G99)",
  );
  // 카운터를 올리는 자리는 사용자 전사 턴 하나뿐이다(관측 지점 §25.3 (3)).
  assert.ok(rendered.includes("userTurnsSinceInjectionRef.current += 1"));
});

test("[T118/G101] 클라는 전환 상태 문자열을 **만들지 않는다** — 서버 응답을 그대로 쥔다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    rendered.includes("transferStateLineRef.current = result.transferStateLine"),
    "카탈로그가 소유해야 G86 전 필드 순회 검사망(번호·실존 기관명·url/tel)에 들어온다",
  );
  assert.ok(
    !/transferStateLineRef\.current\s*=\s*["'`(]/.test(rendered),
    "클라에서 문자열을 조립하면 그 값이 서버 검사망 밖으로 빠진다",
  );
});

test("[T118/R-1·R-2] 전환 이후 재주입 경로가 클라에서도 닫혀 있다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    rendered.includes("requestCallMode === \"realtime\" && result.announceInstruction"),
    "R-1 — 서버가 지시를 생략하면 클라도 주입하지 않는다",
  );
  // ⭐ **§38.7 6 / G187 갱신(2026-07-29)** — 종전에는 이 자리가
  // `if (shouldRetryVerifyOffer(error)) requestedVerifyRef.current = false` 한 줄을 문자열로
  // 못박고 있었다. 2단 오퍼(§38.4 E)가 들어오면서 boolean이 **단계 상태**로 바뀌었으므로 같은
  // 보호를 새 모양으로 옮긴다 — ⛔ **검사를 지운 것이 아니다**(R-2의 취지 3건을 모두 유지한다).
  assert.ok(
    rendered.includes("retryable: shouldRetryVerifyOffer(error)"),
    "R-2 — 되돌림을 오류 코드로 좁힌다(재시도가 곧 중복 주입 경로)",
  );
  assert.ok(
    rendered.includes("rollbackVerifyOfferPhase({"),
    "R-2 — 롤백 판정은 순수 함수가 소유한다(호출부에 조건을 흩지 않는다)",
  );
  assert.ok(
    !/catch\s*\{\s*\n\s*verify(OfferPhase|AnnounceTurns)Ref\.current\s*=/.test(rendered),
    "무조건 롤백이 남아 있으면 R-2가 무력화된다",
  );
  // ⭐ **G187** — boolean으로 되돌아오면 *"1단계 성공 · 2단계 실패"* 가 **재시도 불가**로 굳어
  // 오퍼가 영영 안 뜬다(T118 R-2가 막으려던 바로 그 실패 방향).
  assert.ok(
    !/requestedVerifyRef/.test(rendered),
    "⛔ 단계 상태를 boolean으로 되돌리지 말 것(G187)",
  );
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §38 런타임 층 — **컨트롤 가시성이 화면에서 재판정되지 않는다**(관측 불가 지점 방지)
// ══════════════════════════════════════════════════════════════════════════════
test("[§38 / G184] 컨트롤 가시성은 순수 함수가 판정하고 클라 ref 단독 게이팅이 아니다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    rendered.includes("shouldRevealVerifyOffer({"),
    "판정을 화면에 직접 쓰면 브라우저 이벤트 위에서만 관측돼 게이트가 조용히 틀려도 안 잡힌다",
  );
  // ⛔ 종전 조건(문서 존재만 보면 열림)이 화면에 되살아나면 여기서 걸린다.
  assert.ok(
    !/showVerifyTrigger\s*=\s*\n?\s*verifyOffer !== null/.test(rendered),
    "⛔ '문서만 있으면 연다'로 되돌리면 버튼이 다시 예고보다 먼저 뜬다",
  );
  // ⭐ 가시성 판정 입력에 ref가 섞이면 새로고침에서 무너진다(§38.4 D의 ④열).
  assert.ok(
    !/shouldRevealVerifyOffer\(\{[^}]*Ref\.current/.test(rendered),
    "⛔ 컨트롤 가시성을 클라 ref로 게이팅하지 말 것(G184)",
  );
});

test("[§38 / G188] 실시간 경로에 announcedAt을 **찍지** 않는다 — 읽기만 추가했다", () => {
  const rendered = codeOnly(page);
  assert.ok(rendered.includes("data.announcedAt"), "폴백 판정(후보 C)의 읽기 지점");
  assert.ok(
    !/announcedAt\s*:\s*(Timestamp|serverTimestamp|new Date)/.test(rendered),
    "⛔ 클라가 announcedAt을 쓰면 §25.6의 의미 오버로드 기각이 뒤집힌다",
  );
});

test("[OQ-38/D-6] 세션 중 구조 설명이 화면 어디에도 없다", () => {
  for (const [name, raw] of [
    ["session/play/page.tsx", page],
  ] as const) {
    const rendered = codeOnly(raw);
    assert.ok(
      !/같은 곳으로 이어졌|같은 조직입니다|같은 사기범/.test(rendered),
      `세션 중 구조 설명은 리포트로 미룬다(OQ-38 확정): ${name}`,
    );
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §47(W4)/D-67~D-69 — 오퍼 개시를 참가자 구조화 이벤트로 옮긴다(턴 게이트는 AND로 남는다)
//
// 순수 함수 층(`shouldAnnounceVerifyOffer`·`verifySeriesFor`)은 verifyIntercept.test.ts가 고정한다.
// 여기서는 그 판정이 **화면 배선에 실제로 물려 있는지**만 본다(관측 불가 지점 방지 — G184와
// 같은 이유, [[feedback-unobservable-behavior-gates]]).
// ══════════════════════════════════════════════════════════════════════════════

test("[§47.3 C1] 오퍼 개시 판정은 `shouldAnnounceVerifyOffer`가 소유한다 — 화면이 직접 재판정하지 않는다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    rendered.includes("shouldAnnounceVerifyOffer({"),
    "AND 조건(턴 게이트 · 계열 · 참가자 의사)을 화면에 흩어 쓰면 조건 하나가 빠져도 아무도 못 잡는다",
  );
  assert.ok(
    rendered.includes("series: verifySeries"),
    "계열 판별은 verifySeriesFor 한 곳(§47.6 P-5)의 결과를 그대로 넘겨야 한다 — 화면에서 재판별하면 안 된다",
  );
  assert.ok(
    rendered.includes("gateReached: shouldOfferVerify({"),
    "⛔ 턴 게이트(shouldOfferVerify) 자체는 무변경으로 재사용돼야 한다(G263)",
  );
  assert.ok(
    rendered.includes("intentExpressed: verifyIntentExpressed"),
    "참가자 의사 상태가 실제로 판정에 들어가야 한다",
  );
});

test("[§47.3 C2/G264] 계열 A는 예외다 — `shouldAnnounceVerifyOffer`가 그 예외를 소유하고, 화면이 따로 만들지 않는다", () => {
  const rendered = codeOnly(page);
  // ⛔ 화면 쪽에 "계열 A면 참가자 조건 생략" 같은 별도 분기가 새로 생기면 판별이 두 곳으로
  // 복제된 것이다(G84). 오퍼 개시 effect 주변에는 `verifySeries === "A"` 분기가 없어야 한다 —
  // 그 처리는 오직 `shouldAnnounceVerifyOffer` 내부(순수 함수, verifyIntercept.test.ts가 고정)뿐이다.
  const effectStart = rendered.indexOf("shouldAnnounceVerifyOffer({");
  assert.ok(effectStart > 0, "오퍼 개시 effect를 찾을 수 있어야 한다");
  const effectBody = rendered.slice(effectStart, effectStart + 400);
  assert.ok(
    !/verifySeries\s*===\s*["']A["']/.test(effectBody),
    "계열 A 예외는 shouldAnnounceVerifyOffer 내부 1곳에만 있어야 한다(§47.6 P-5 — 클라·서버 복제 금지 원칙의 클라 내부판)",
  );
});

// ══════════════════════════════════════════════════════════════════════════════
// ⭐⭐ §49(V5, 2026-08-02 정정) — 상시 확인 컨트롤이 완전히 삭제되고, 자동 전환 effect가
// 계열 A·B 공통으로 확장됐다(과거 "계열 A는 탭=수락 · 계열 B만 자동 전환"에서 변경).
// ══════════════════════════════════════════════════════════════════════════════

test("[§49 V5] 상시 컨트롤의 탭 핸들러(`handleVerifyControlTap`)는 죽은 참조 없이 완전히 삭제됐다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    !rendered.includes("handleVerifyControlTap"),
    "V5 — 탭 핸들러가 소스 어디에도 남아 있으면 안 된다(호출부·정의 모두)",
  );
  assert.ok(
    !rendered.includes("setVerifyIntentExpressed(true)"),
    "V5 — 참가자가 탭으로 의사를 표하는 경로가 남아 있으면 컨트롤이 되살아난 것이다",
  );
});

test("[§47.3 C3/D-69/§49 V5] 자동 전환 effect — 계열 A·B 공통으로, 참가자 조건 없이 게이트 도달만으로 전환한다", () => {
  const rendered = codeOnly(page);
  const anchor = "autoReconnectOfferIdRef.current === verifyOffer.offerId";
  const anchorIdx = rendered.indexOf(anchor);
  assert.ok(anchorIdx > 0, "series 배제 조건이 없는 자동 전환 effect를 찾을 수 있어야 한다");
  const autoEffect = rendered.slice(Math.max(0, anchorIdx - 200), anchorIdx + 700);
  // ⛔ 역검증(양방향) — 계열 배제 조건이 되살아나면 여기서 걸린다(계열 A 자동 전환이 다시 막힌다).
  assert.ok(
    !/verifySeries\s*!==\s*["']B["']/.test(autoEffect) && !/verifySeries\s*===\s*["']B["']/.test(autoEffect),
    "⛔ 이 effect가 다시 계열 B로만 좁혀지면 계열 A는 자동 전환되지 않는다(오늘 정정의 핵심)",
  );
  assert.ok(
    autoEffect.includes("shouldRevealVerifyOffer({"),
    "예고 완료 판정은 §38이 소유한 같은 순수 함수를 재사용해야 한다(G268 — 삭제 금지)",
  );
  assert.ok(
    autoEffect.includes("autoReconnectOfferIdRef.current = verifyOffer.offerId"),
    "오퍼당 1회만 자동 시도해야 한다 — latch 없이는 재렌더마다 재호출될 위험이 있다",
  );
  assert.ok(
    autoEffect.includes("await handlePlaceVerifyCall()"),
    "참가자 탭 없이 전환이 자동으로 이어져야 한다(C3 확장) — async IIFE로 감싼다" +
      "(react-hooks/set-state-in-effect 회피, 이 화면의 다른 effect들과 동일한 관례)",
  );
});

test("[§47.4 C3] 넘김을 수락하는 컨트롤(onPlaceCall)이 없다", () => {
  const rendered = codeOnly(page);
  assert.ok(
    !/onPlaceCall=/.test(rendered),
    "두 번째 확인 컨트롤을 두지 않는다(C3)",
  );
});

test("[D-67/§49 V5] 상시 컨트롤의 표시 조건자(`hasVerifyCredential`·`showVerifyTrigger`)도 함께 삭제됐다", () => {
  const rendered = codeOnly(page);
  // ⛔ 컨트롤 렌더 조건이 어떤 형태로든 되살아나면 여기서 걸린다(예전 상시형·예전 2단형 둘 다).
  assert.ok(
    !rendered.includes('hasVerifyCredential && phase === "live"'),
    "V5 — 컨트롤 렌더 조건이 되살아나면 안 된다(컨트롤 자체가 없다)",
  );
  assert.ok(
    !rendered.includes("const hasVerifyCredential"),
    "V5 — 컨트롤 등장 시점 판별자는 소비하는 곳이 없어 함께 삭제돼야 한다(죽은 참조 금지)",
  );
  assert.ok(
    !rendered.includes("const showVerifyTrigger"),
    "V5 — 컨트롤 표시 조건자도 소비하는 곳이 없어 함께 삭제돼야 한다(죽은 참조 금지)",
  );
  assert.ok(
    !/\{showVerifyTrigger && verifyOffer && \(/.test(rendered),
    "옛 2단 컨트롤(오퍼 도착 후에만 등장)이 되돌아오면 안 된다",
  );
});

test("[G268/§49 V5] `shouldRevealVerifyOffer`는 삭제되지 않았다 — 계열 무관 자동 전환 effect가 유일한 호출부다", () => {
  const rendered = codeOnly(page);
  const hits = rendered.match(/shouldRevealVerifyOffer\(\{/g) ?? [];
  // ⛔ V5 이전에는 `showVerifyTrigger` 계산과 자동 전환 effect 두 곳이었다. 컨트롤 삭제로 전자가
  // 사라져 이제 정확히 1곳이어야 한다 — 0이면 함수 자체가 삭제된 것(G268 위반), 2 이상이면 옛
  // 컨트롤 조건자가 되살아난 것이다(위 D-67 테스트와 상호보완).
  assert.strictEqual(
    hits.length,
    1,
    "자동 전환 effect 한 곳에서만 재사용돼야 한다(G268 — 삭제 금지 · 중복 호출부 금지)",
  );
});

// ⭐ T187(PRD v1.18 AC-086 (d) · T187 · docs/Architecture.md §72.8 — G272 **반전**) — 세션 중 전화 부정
// 고지는 통화 셸에서 0이다. 주장 줄({verifyConnectedLabel})은 유지하고, 부정의 새 정본
// 자리는 세션 후 UX-007의 POST_SESSION_FACT_DISCLOSURE다("실제 전화도 걸리지 않았습니다").
const PHONE_NEGATION = /실제로 전화가 걸리지 않습니다/;

/** 셸 블록에 남은 세션 중 전화 부정 고지 자리. 반전 단언과 역검증이 같이 쓴다. */
function inSessionPhoneNegations(pageSource: string): string[] {
  const rendered = codeOnly(pageSource);
  const labelBlockStart = rendered.indexOf("{verifyConnectedLabel && phase !== \"ended\" && (");
  assert.ok(labelBlockStart > 0, "verifyConnectedLabel 렌더 블록을 찾을 수 있어야 한다");
  const labelBlock = rendered.slice(labelBlockStart, labelBlockStart + 400);
  assert.ok(labelBlock.includes("{verifyConnectedLabel}"), "주장 줄(연결 사실 라벨)은 유지돼야 한다");
  const found: string[] = [];
  if (PHONE_NEGATION.test(labelBlock)) found.push("통화 셸");
  return found;
}

test("[G272 → T187] 세션 중 전화 부정 고지가 통화 셸에 없고, 부정은 세션 후 사실 공개가 맡는다", () => {
  assert.deepEqual(inSessionPhoneNegations(page), [], "세션 중 부정 고지가 남아 있다(AC-086 (d))");
  const postCopy = readFileSync("src/lib/sessionboundary/postSessionCopy.ts", "utf8");
  assert.ok(postCopy.includes("실제 전화도 걸리지 않았습니다"), "부정의 새 정본 자리(세션 후 사실 공개)에 전화 절이 없다");
});

test("[G272 → T187 역검증] 셸 블록에 옛 고지 줄을 되살린 사본은 반전 단언에 걸린다", () => {
  const poisoned = page.replace(
    "{verifyConnectedLabel}\n",
    "{verifyConnectedLabel}\n<p>훈련용 모의 화면입니다 · 실제로 전화가 걸리지 않습니다</p>\n",
  ).replace(
    "{verifyConnectedLabel}\r\n",
    "{verifyConnectedLabel}\r\n<p>훈련용 모의 화면입니다 · 실제로 전화가 걸리지 않습니다</p>\r\n",
  );
  assert.notEqual(poisoned, page, "오염 지점을 찾지 못했다 — 역검증이 공회전한다");
  assert.deepEqual(inSessionPhoneNegations(poisoned), ["통화 셸"]);
});
