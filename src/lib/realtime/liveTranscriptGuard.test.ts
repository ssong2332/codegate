// 2026-11-07(Edge 시나리오 시험 판 3 · 16 · 23) — 실시간 통화 자막 거르기: 서버 사본 일치 · 판정표(S1 · S2 · U1) · 화면 배선(소스 스캔).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { guardLiveScammerLine, guardLiveUserLine, PASSWORD_MASK } from "./liveTranscriptGuard.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const copyOf = (s: string) => s.slice(s.indexOf("// ── 사본 시작 ──"), s.indexOf("// ── 사본 끝 ──"));
/** 화면 = "회사명 표 사본" 표지 사이 · 서버 = 표 첫 줄부터 파일 끝. */
const clientCompanyTable = (s: string) =>
  s.slice(s.indexOf("// ── 회사명 표 사본 시작 ──") + "// ── 회사명 표 사본 시작 ──".length, s.indexOf("// ── 회사명 표 사본 끝 ──")).trim();
const serverCompanyTable = (s: string) => s.slice(s.search(/^export const GENERIC_COURIER/m)).trim();

test("[판 23 · 16 · 3] 판정 구간은 서버 사본과 글자까지 같다", () => {
  const client = copyOf(read("./liveTranscriptGuard.ts"));
  const server = copyOf(read("../../../functions/src/realtime/liveTranscriptGuard.ts"));
  assert.ok(client.length > 200, "사본 표지를 못 찾았다 — 조용한 건너뜀 금지");
  assert.equal(client, server);
});

test("[판 16] 실존 회사명 표는 서버 파일과 글자까지 같다", () => {
  const client = clientCompanyTable(read("./liveTranscriptGuard.ts"));
  const server = serverCompanyTable(read("../../../functions/src/guardrails/realCompanyNames.ts"));
  assert.ok(client.length > 2000, "표 시작 줄을 못 찾았다 — 조용한 건너뜀 금지");
  assert.equal(client, server);
});

test("[판 23 · 16] 사기범 자막 — 표식을 지우고 실존 택배사 이름을 업종 이름으로", () => {
  assert.equal(guardLiveScammerLine("링크 보내드릴 테니 확인 부탁드립니다. [[LINK:parcel-install]]"), "링크 보내드릴 테니 확인 부탁드립니다.");
  assert.equal(guardLiveScammerLine("상담 연결해 드릴게요. [[SIGNAL:ESCALATE_VOICE]]"), "상담 연결해 드릴게요.");
  assert.equal(guardLiveScammerLine("한진택배 고객센터 김민지 팀장입니다."), "택배사 고객센터 김민지 팀장입니다.");
  assert.equal(guardLiveScammerLine("금융감독원 조사관입니다."), "금융감독원 조사관입니다.");
});

test("[판 3] 참가자 자막 — 비밀번호를 물은 바로 뒤의 숫자 묶음만 가린다", () => {
  assert.equal(guardLiveUserLine("일 이 삼 사", "계좌 비밀번호 네 자리 말씀해 주세요."), PASSWORD_MASK);
  assert.equal(guardLiveUserLine("일 이 삼 사", "생년월일 말씀해 주세요."), "일 이 삼 사");
});

test("[배선] 통화 전사를 내보내는 두 자리(턴 끝 · 끼어들기)가 같은 거르기를 거치고, 참가자 줄은 바로 앞 사기범 줄을 본다", () => {
  const src = read("./GeminiVoiceSession.tsx");
  assert.match(src, /import \{ guardLiveScammerLine, guardLiveUserLine \} from "\.\/liveTranscriptGuard";/);
  const flush = src.slice(src.indexOf("const flushTranscript = () => {"), src.indexOf("const flushScammerTurn = () => {"));
  const flushScammer = src.slice(src.indexOf("const flushScammerTurn = () => {"), src.indexOf("const flushScammerTurn = () => {") + 900);
  assert.match(flush, /const u = guardLiveUserLine\(spaceAfterSentence\(userBuffer\), lastEmittedScammerLine\)\.trim\(\);/);
  assert.match(flush, /const s = guardScammer\(scammerBuffer\);/);
  assert.match(flush, /lastEmittedScammerLine = s;/);
  assert.match(flushScammer, /const s = guardScammer\(scammerBuffer\);/);
  assert.match(flushScammer, /lastEmittedScammerLine = s;/);
  assert.match(src, /const guardScammer = \(raw: string\) => guardLiveScammerLine\(stripLeakedThought\(raw\), userTextsForGuard\(\), credentials\.fictionalBankName\)\.trim\(\);/);
});

// ── 2026-11-08(라이브 재시험 9) — S2b · S2c 실존 은행 · 카드사 ──
const DECL = '/** 한글 낱말 안에 박히지 않게 하는 앞 경계(`\\b` 대용). */\nconst NOT_AFTER_HANGUL = "(?<![가-힣])";\n\n';
const clientBankTable = (s: string) =>
  s.slice(s.indexOf("// ── 은행 · 카드 표 사본 시작 ──"), s.indexOf("// ── 은행 · 카드 표 사본 끝 ──")).slice(s.slice(s.indexOf("// ── 은행 · 카드 표 사본 시작 ──")).search(/^export const FICTIONAL_BANK_NAME/m)).trim();

test("[재시험 9] 은행 · 카드 표는 서버 파일과 글자까지 같다(NOT_AFTER_HANGUL 선언 두 줄만 뺀다)", () => {
  const server = read("../../../functions/src/guardrails/realFinancialNames.ts");
  const serverTable = server.slice(server.search(/^export const FICTIONAL_BANK_NAME/m));
  assert.equal(serverTable.split(DECL).length - 1, 1, "서버 선언 두 줄을 정확히 한 번 찾는다 — 조용한 건너뜀 금지");
  const client = clientBankTable(read("./liveTranscriptGuard.ts"));
  assert.ok(client.length > 3000, "표 시작 줄을 못 찾았다 — 조용한 건너뜀 금지");
  assert.equal(client, serverTable.replace(DECL, "").trim());
});

test("[재시험 9 재현] 화면 자막 — 오인식된 참가자 줄 뒤 사기범 줄의 실존 이름은 \"말씀하신 은행\", 참가자가 말한 적 없는 이름은 OO은행", () => {
  const user = "거래 은행은 새마을금고고요, 잔액은 천이백만 원 정도 있어요.";
  assert.equal(guardLiveScammerLine("네, 말씀하신 새마을금고 계좌의 잔액 상황은 확인했습니다.", [user]), "네, 말씀하신 은행 계좌의 잔액 상황은 확인했습니다.");
  assert.equal(guardLiveScammerLine("농협은행 948-2716-5093-27로 옮기시면 됩니다."), "OO은행 948-2716-5093-27로 옮기시면 됩니다.");
  assert.equal(guardLiveScammerLine("금융감독원 조사관입니다.", ["금융감독원이요?"]), "금융감독원 조사관입니다.");
  assert.equal(guardLiveUserLine(user, "거래하시는 은행이 어디세요?"), user, "참가자 줄은 원문(U2)");
});

test("[재시험 9 배선] 사기범 줄 거르기의 참가자 입력 = 부모 전사 + 이 연결 전사 + 아직 flush 전 버퍼", () => {
  const src = read("./GeminiVoiceSession.tsx");
  const fn = src.slice(src.indexOf("const userTextsForGuard = (): string[] => ["), src.indexOf("const guardScammer = (raw: string)"));
  assert.ok(fn.length > 0, "userTextsForGuard를 못 찾았다");
  assert.match(fn, /handlersRef\.current\.readTranscript\?\.\(\) \?\? \[\]/);
  assert.match(fn, /\.\.\.instanceTurns/);
  assert.match(fn, /filter\(\(t\) => t\.role === "user"\)/);
  assert.match(fn, /userBuffer,/);
  // 턴 끝 flush는 버퍼를 비우기 전에 사기범 줄을 거른다(같은 flush의 참가자 줄이 입력에 들어간다).
  const flush = src.slice(src.indexOf("const flushTranscript = () => {"), src.indexOf("const flushScammerTurn = () => {"));
  assert.ok(flush.indexOf("const s = guardScammer(scammerBuffer);") < flush.indexOf('userBuffer = "";'));
});

// 판정표 NM(2026-12-02 사용자 신고 — fv-j7cr 통화 4 #38 "김 선생님", 참가자는 이름을 말한 적 없음). 합성 목소리 통화는 이 글이 소리가 된다.
test("[NM] 들은 적 없는 성 + 선생님 · 고객님 → 성을 지운다", () => {
  const users = ["아니요", "내 아입니다", "어찌 나라고만 생각하십니까"];
  assert.equal(
    guardLiveScammerLine("아직 연락을 못 받으셨습니까? 지금 김 선생님 명의로 된 계좌가 대규모 자금세탁에 쓰인 정황이 확보되어서요.", users),
    "아직 연락을 못 받으셨습니까? 지금 선생님 명의로 된 계좌가 대규모 자금세탁에 쓰인 정황이 확보되어서요.",
  );
  assert.equal(guardLiveScammerLine("박고객님, 확인 부탁드립니다.", users), "고객님, 확인 부탁드립니다.");
  // NM2 — 참가자가 말한 성.
  assert.equal(guardLiveScammerLine("김 선생님 맞으시죠?", ["저는 김철수입니다"]), "김 선생님 맞으시죠?");
  // NM3 — 지시어 · 대명사.
  assert.equal(guardLiveScammerLine("이 고객님 명의로 접수됐습니다.", users), "이 고객님 명의로 접수됐습니다.");
  assert.equal(guardLiveScammerLine("전 선생님께 안내드린 담당자입니다.", users), "전 선생님께 안내드린 담당자입니다.");
  // NM4 — 사기범 자기 이름 · 직함 · 낱말 안.
  for (const keep of ["중대범죄수사청 윤서진 수사팀장입니다.", "담당 김 수사관입니다.", "선생님, 잠시만요.", "학교 선생님께서요."]) {
    assert.equal(guardLiveScammerLine(keep, users), keep, keep);
  }
});

// ── ⭐ 2026-12-10 판정표 SB(가상 은행 8곳 → 실제 은행 · 사기범 쪽도 실제 이름) — 화면 사본도 세션 은행을 지우지 않는다(소리 · 자막 · 저장이 같은 이름) ──
test("[SB] 화면 자막 — 세션 은행은 통과(별칭 포함) · 다른 실존 은행은 OO은행 · S2b 충돌은 세션 은행 이름 그대로 + 역검증", async () => {
  const account = "210-3391-5540-08";
  assert.equal(guardLiveScammerLine(`하나은행 ${account}로 옮기세요.`, [], "하나은행"), `하나은행 ${account}로 옮기세요.`);
  assert.equal(guardLiveScammerLine(`하나은행 ${account}로 옮기세요.`), `OO은행 ${account}로 옮기세요.`, "세션 은행을 모르면 종전(S2c)");
  assert.equal(guardLiveScammerLine("국민은행 계좌입니다.", [], "KB국민은행"), "국민은행 계좌입니다.", "별칭 = 같은 은행");
  assert.equal(guardLiveScammerLine("신한은행 계좌입니다.", [], "하나은행"), "OO은행 계좌입니다.");
  assert.equal(guardLiveScammerLine(`신한은행 ${account}`, ["신한은행이요"], "신한은행"), `신한은행 ${account}`, "S2b 충돌 = 세션 은행 이름 그대로");
  assert.equal(guardLiveScammerLine(`신한은행 ${account}`, ["신한은행이요"], "하나은행"), `말씀하신 은행 ${account}`, "다른 세션 은행이면 종전 S2b");
  // 역검증 — 화면 사본의 규칙 건너뛰기를 끈 사본은 세션 은행을 지운다.
  const source = read("./liveTranscriptGuard.ts");
  const from = '.filter((rule) => !new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", "")).test(keepBank))';
  assert.equal(source.split(from).length - 1, 1, "역검증 앵커 한 곳");
  const dir = mkdtempSync(join(tmpdir(), "sb-guard-"));
  try {
    const path = join(dir, "mutated.ts");
    writeFileSync(path, source.replace(from, ".filter(() => true)"));
    const mutated = (await import(pathToFileURL(path).href)) as { guardLiveScammerLine: typeof guardLiveScammerLine };
    assert.equal(mutated.guardLiveScammerLine(`하나은행 ${account}`, [], "하나은행"), `OO은행 ${account}`, "역검증 — 건너뛰기를 끈 사본은 SB에 걸린다");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── 2026-12-12 재점검 D6 · 판정표 SB4(사용자 결정 안 '가') ──
test("[SB4 재현] 화면 자막 — k9ra c9a76029 잔액 질문의 세션 은행은 '고객님 은행' · 사기범 쪽 계좌 안내는 그대로", () => {
  const k9ra = "네, 김민수 고객님 확인되셨습니다. 현재 명의 도용으로 피해가 예상되어, 가장 안전한 KB국민은행 계좌 잔액을 대략 어느 정도로 보유하고 계신지 말씀해 주시겠어요?";
  const guarded = guardLiveScammerLine(k9ra, [], "KB국민은행");
  assert.ok(guarded.includes("가장 안전한 고객님 은행 계좌 잔액"), guarded);
  assert.equal(guardLiveScammerLine("보관 계좌는 KB국민은행 210-0731-5402입니다.", [], "KB국민은행"), "보관 계좌는 KB국민은행 210-0731-5402입니다.");
});

test("[SB4 짝] 질문 단서는 UB1 isBankQuestion · BQ3′ 잔액 단서 글자를 그대로 품는다", async () => {
  const src = read("./liveTranscriptGuard.ts");
  const bank = read("../bankapp/bankApp.ts");
  const cue = /const BANK_QUESTION_CUE = \/(.+)\/;/.exec(bank)![1]!;
  const balance = /const BALANCE_ASK = \/(.+)\/;/.exec(bank)![1]!;
  const sb4 = /export const PARTICIPANT_BANK_ASK_CUE = \/(.+)\/;/.exec(src)![1]!;
  assert.ok(sb4.startsWith(cue), "UB1 단서 글자");
  assert.ok(sb4.endsWith(balance), "BQ3′ 잔액 단서 글자");
  // SB4′(2026-12-13) — 지시 단서 · 사기범 쪽 단서도 서버와 같은 글자.
  const server = read("../../../functions/src/guardrails/realFinancialNames.ts");
  for (const name of ["PARTICIPANT_BANK_DIRECTIVE_CUE", "SCAMMER_SIDE_DIRECTIVE"]) {
    const re = new RegExp(`export const ${name} = \\/(.+)\\/;`);
    assert.equal(re.exec(src)![1], re.exec(server)![1], name);
  }
});

test("[SB4′ 재현] 화면 자막 — k9ra d34c2769 출금 예약 지시의 세션 은행은 '고객님 은행' · 안전계좌 이체는 그대로", () => {
  assert.equal(
    guardLiveScammerLine("문자 속 링크를 통해 KB국민은행 화면에서 출금 예약을 진행해 주시면 됩니다.", [], "KB국민은행"),
    "문자 속 링크를 통해 고객님 은행 화면에서 출금 예약을 진행해 주시면 됩니다.",
  );
  const safe = "KB국민은행 안전계좌로 이체 화면에서 옮겨 주세요.";
  assert.equal(guardLiveScammerLine(safe, [], "KB국민은행"), safe);
});

test("[S1' 확장 2026-12-13] 꺾쇠 도구 호출 · 오디오 태그를 자막에서 지운다 (fv-b6tz 실측 원문 재현)", () => {
  assert.equal(guardLiveScammerLine("확인되었습니다. <audio><transition/></audio><call:end_call{", []), "확인되었습니다.");
  assert.equal(guardLiveScammerLine("네 알겠습니다 <call:end_call{reason:give_up}>", []), "네 알겠습니다");
  assert.equal(guardLiveScammerLine("안내드립니다 <call:send_prepared_sms", []), "안내드립니다");
  assert.equal(guardLiveScammerLine("<audio>끊겠습니다</audio>", []), "끊겠습니다");
  assert.equal(guardLiveScammerLine("말씀 <audio", []), "말씀");
  assert.equal(guardLiveScammerLine("기존 <<[end_call]>> 꼴도", []), "기존 꼴도");
});

test("[S1' 확장 오탐 방지] 정상 문장의 부등호 · 괄호 · 숫자는 그대로", () => {
  for (const s of ["잔액이 100만 원 < 300만 원이면 안 됩니다.", "3 < 5 그리고 7 > 2 입니다.", "(확인) {번호} 123", "a<b 이고 c>d 입니다"]) {
    assert.equal(guardLiveScammerLine(s, []), s);
  }
});
test("[S1‴ 2026-12-21] HTML 태그 · 마크다운 꼬리 — j7cr 수사팀장 첫마디 실측 재현 · 오탐 방지", () => {
  const raw = '중대범죄수사청 명의도용수사팀 윤서진 수사팀장입니다.</td> <td style="padding: 10px; border-bottom: 1px solid #ddd;">금융감독원에서 말씀 들으셨죠?</td> </tr> </table> ``` ### Resulting Table: | Column A | Column B | | :--- |';
  assert.equal(guardLiveScammerLine(raw, []), "중대범죄수사청 명의도용수사팀 윤서진 수사팀장입니다. 금융감독원에서 말씀 들으셨죠?");
  for (const s of ["1번 창구로 오세요.", "금액은 5,000,000원입니다.", "지금 바로 확인해 주세요."]) assert.equal(guardLiveScammerLine(s, []), s);
});