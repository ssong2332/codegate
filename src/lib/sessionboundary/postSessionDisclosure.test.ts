// T187 — 세션 후 사실 공개(UX-007) 게이트 (docs/Architecture.md §72.5 D4 · §72.7 G445 · G448 ·
// PRD v1.18 AC-089 (a)(b)(c) — "PRD v1.18 AC-089 · T187 · §72").
//
// ⭐ §46.3 규범("화면이 X를 했다고 말하면, 고지는 X를 하지 않았다고 말한다")은 **유지되고 층만 옮겼다**
// (ADR-0018): 세션 중 화면의 부정은 0이고(AC-086 (d)), 세션 후 상수 1개가 모든 주장 종류를 부정한다.
// 주장 종류 ↔ 부정 낱말 대응을 아래 등록부로 고정한다 — 새 목업 kind가 생기면 등록 없이는 실패한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import {
  POST_SESSION_AI_CHALLENGE,
  POST_SESSION_AI_SOLO,
  POST_SESSION_ENCOURAGE,
  POST_SESSION_FACT_DISCLOSURE,
  POST_SESSION_FACT_LEAD,
  POST_SESSION_FACTS,
  POST_SESSION_NO_MONEY,
  POST_SESSION_SAFE,
  POST_SESSION_SPOKEN_DISCLOSURE,
} from "./postSessionCopy.ts";
import { MESSENGER_START_NOTICE } from "./preSessionCopy.ts";

const read = (file: string) => readFileSync(file, "utf8");
const END_PAGE = "src/app/session/end/page.tsx";

// UX D-182(2026-12-26)의 정본 — 말 · 채팅은 AI 처리를 위해 외부로 가므로 "어떤 정보도"라고 넓히지 않는다.
const CANONICAL_DISCLOSURE =
  "훈련 중 가짜 사이트나 은행 앱에서 무엇을 입력하거나 누르셨더라도 실제로는 가짜 화면에 적은 번호는 전송되지 않았습니다. 돈도 오가지 않았습니다. 아무것도 설치되거나 허용되지 않았습니다. 실제 전화도 걸리지 않았습니다.";

// ── G445 렌더 무조건성 ─────────────────────────────────────────────────────────────────────
// 화면은 정본을 머리 한 줄(`{POST_SESSION_FACT_LEAD}`)과 목록(`{POST_SESSION_FACTS.map(…)}`)으로 나눠 그린다. 둘 다 정확히 1회 · 조건 0 ·
// 목록은 받은 문장을 가르지 않고 그대로(`<li key={x}>{x}</li>`) 그린다 — 거르거나(filter · slice) 항목마다 숨기면 식의 모양이 달라져 걸린다.
const isLead = (e: ts.Expression) => ts.isIdentifier(e) && e.text === "POST_SESSION_FACT_LEAD";
const isFacts = (e: ts.Expression) => /^POST_SESSION_FACTS\.map\(\((\w+)\) => \( ?<li key=\{\1\}>\{\1\}<\/li> ?\)\)$/.test(e.getText().replace(/\s+/g, " "));

function disclosureRenderViolations(source: string): string[] {
  const sf = ts.createSourceFile("end.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return ([["LEAD", isLead], ["FACTS", isFacts]] as const).flatMap(([name, is]) => {
    const uses: ts.JsxExpression[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isJsxExpression(n) && n.expression && is(n.expression)) uses.push(n);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return uses.length === 1 ? conditionsAbove(uses[0], sf) : [`${name} JSX 식이 ${uses.length}회다(정확히 1회)`];
  });
}

function conditionsAbove(use: ts.Node, sf: ts.SourceFile): string[] {
  const out: string[] = [];
  let node: ts.Node | undefined = use.parent;
  let reachedReturn = false;
  while (node) {
    if (ts.isConditionalExpression(node)) out.push("삼항 조건 아래에 있다");
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) out.push("&&/|| 조건 아래에 있다");
      if (op === ts.SyntaxKind.EqualsToken) out.push(`대입식(${node.left.getText(sf)} = …) 안에 있다 — 상태별 body 분기`);
    }
    if (ts.isIfStatement(node)) out.push("if 블록 안에 있다");
    if (ts.isJsxAttribute(node)) out.push("속성 값 안에 있다");
    if (ts.isReturnStatement(node)) {
      const fn = node.parent?.parent;
      reachedReturn = !!fn && ts.isFunctionDeclaration(fn) && fn.name?.text === "SessionEndPage";
      break;
    }
    node = node.parent;
  }
  if (!reachedReturn) out.push("컴포넌트 최상위 return 안이 아니다");
  // 감싸는 요소를 숨기는 길도 막는다(hidden · aria-hidden · 접힘).
  for (let n: ts.Node | undefined = use.parent; n; n = n.parent) {
    if (ts.isJsxElement(n) && /\b(hidden|aria-hidden|sr-only|style)\b|^<details/.test(n.openingElement.getText(sf))) out.push(`숨기는 요소 안에 있다: ${n.openingElement.getText(sf)}`);
  }
  return out;
}

/** 이른 return — 첫 화면을 그리기 전에 다른 화면으로 빠지는 갈래가 있으면 그 상태에서 고지가 통째로 빠진다. */
function earlyReturns(source: string): number {
  const sf = ts.createSourceFile("end.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const page = sf.statements.find((n): n is ts.FunctionDeclaration => ts.isFunctionDeclaration(n) && n.name?.text === "SessionEndPage");
  let count = 0;
  const visit = (n: ts.Node) => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n)) count += 1;
    ts.forEachChild(n, visit);
  };
  page?.body?.statements.forEach(visit);
  return count - 1;
}

test("[T187/G445] UX-007이 사실 공개를 **조건 없이** 정확히 1회 렌더한다(모든 상태 · 모든 종료 경로)", () => {
  assert.deepEqual(disclosureRenderViolations(read(END_PAGE)), []);
  assert.equal(earlyReturns(read(END_PAGE)), 0, "사실 공개를 그리지 않는 이른 return이 있다");
  assert.equal(POST_SESSION_FACT_DISCLOSURE, CANONICAL_DISCLOSURE, "UX-007 정본과 글자 단위로 같아야 한다");
  assert.equal([POST_SESSION_FACT_LEAD, ...POST_SESSION_FACTS.map((fact) => `${fact}.`)].join(" "), CANONICAL_DISCLOSURE, "화면이 그리는 조각을 이으면 정본이다");
});

test("[T187/G445 역검증] 조건으로 감싸거나 · 거르거나 · 숨기거나 · 항목마다 가른 사본은 실패한다", () => {
  const source = read(END_PAGE).replace(/\r\n/g, "\n");
  const poison = (from: string | RegExp, to: string) => {
    const poisoned = source.replace(from, to);
    assert.notEqual(poisoned, source, `오염 지점을 찾지 못했다: ${from}`);
    return disclosureRenderViolations(poisoned);
  };
  assert.ok(poison("{POST_SESSION_FACT_LEAD}</p>", '{state === "ended" && POST_SESSION_FACT_LEAD}</p>').length >= 1);
  assert.ok(poison(/<section className="facts">[\s\S]*?<\/section>/, '{state === "ended" && $&}').some((v) => v.includes("&&")));
  assert.ok(poison(/<section className="facts">[\s\S]*?<\/section>/, "{zeroTurn ? null : $&}").some((v) => v.includes("삼항")));
  assert.ok(poison("POST_SESSION_FACTS.map(", "POST_SESSION_FACTS.slice(1).map(").length >= 1);
  assert.ok(poison("<li key={fact}>{fact}</li>", "zeroTurn ? null : <li key={fact}>{fact}</li>").length >= 1);
  assert.ok(poison('<section className="facts">', '<section className="facts" hidden={!challenge}>').some((v) => v.includes("숨기는")));
});

test("[UX D-182] 사실보다 넓게 말하지 않는다 — '어떤 정보도 · 아무것도 전송되지 않았다' 0 · 말과 채팅이 외부로 간 사실은 따로 알린다", () => {
  const all = [POST_SESSION_FACT_DISCLOSURE, POST_SESSION_NO_MONEY, POST_SESSION_SAFE, POST_SESSION_SPOKEN_DISCLOSURE, POST_SESSION_AI_SOLO, POST_SESSION_AI_CHALLENGE, POST_SESSION_ENCOURAGE].join(" ");
  assert.doesNotMatch(all, /정보도 전송|아무것도 전송|(내용|정보|금액|은행)[은는이가도]? 전송되지/);
  assert.match(POST_SESSION_SPOKEN_DISCLOSURE, /외부 업체로 전달되었습니다/);
  assert.match(read(END_PAGE), /\{state !== "no-session" && !zeroTurn && <p>\{POST_SESSION_SPOKEN_DISCLOSURE\}<\/p>\}/);
});

// ── G445 주장 종류 ↔ 부정 낱말 등록부(§46.3 규범의 새 자리) ───────────────────────────────
const CLAIM_NEGATION_REGISTRY: Record<string, string[]> = {
  "credential-form": ["전송", "돈"], // 가짜 랜딩 제출 — 정보 전송·송금 주장
  "app-install": ["설치", "허용"], // 모의 앱 설치·권한 허용 주장
  "verify-call": ["전화"], // 확인 부서 연결(UX-031) — 전화 연결 주장
};

function mockScreenKinds(typesSource: string): string[] {
  const union = /export type MockScreenKind = ([^;]+);/.exec(typesSource)?.[1];
  assert.ok(union, "src/lib/api/types.ts에서 MockScreenKind 유니언을 찾지 못했다");
  return [...union.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function registryViolations(kinds: string[], registry: Record<string, string[]>, disclosure: string): string[] {
  const out: string[] = [];
  for (const kind of [...kinds, "verify-call"]) {
    if (!registry[kind]) out.push(`주장 종류 ${kind}가 등록부에 없다`);
  }
  for (const [kind, words] of Object.entries(registry)) {
    for (const word of words) if (!disclosure.includes(word)) out.push(`${kind}: 부정 낱말 "${word}"가 사실 공개에 없다`);
  }
  return out;
}

test("[T187/G445] 등록부 키 ⊇ MockScreenKind ∪ {verify-call} · 각 부정 낱말이 사실 공개 문장에 있다", () => {
  const kinds = mockScreenKinds(read("src/lib/api/types.ts"));
  assert.deepEqual(kinds, ["credential-form", "app-install"]);
  assert.deepEqual(registryViolations(kinds, CLAIM_NEGATION_REGISTRY, POST_SESSION_FACT_DISCLOSURE), []);
});

test("[T187/G445 역검증] '전화'를 뺀 상수 사본 · 등록부에 없는 kind를 더한 유니언 사본은 실패한다", () => {
  const kinds = mockScreenKinds(read("src/lib/api/types.ts"));
  const withoutPhone = POST_SESSION_FACT_DISCLOSURE.replace(" 실제 전화도 걸리지 않았습니다.", "");
  assert.notEqual(withoutPhone, POST_SESSION_FACT_DISCLOSURE);
  assert.deepEqual(registryViolations(kinds, CLAIM_NEGATION_REGISTRY, withoutPhone), [
    'verify-call: 부정 낱말 "전화"가 사실 공개에 없다',
  ]);
  const extended = mockScreenKinds('export type MockScreenKind = "credential-form" | "app-install" | "transfer-form";');
  assert.deepEqual(registryViolations(extended, CLAIM_NEGATION_REGISTRY, POST_SESSION_FACT_DISCLOSURE), [
    "주장 종류 transfer-form가 등록부에 없다",
  ]);
});

// ── AC-089 (a) 정체 공개 문면 ─────────────────────────────────────────────────────────────
const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

test("[T187/AC-089 (a)] UX-007 제목·단독/2인 정체 공개 문장이 정본 그대로이고, 갈래마다 AI 고지와 안심 문장이 하나씩 있다", () => {
  assert.equal(POST_SESSION_AI_SOLO, "지금까지 대화한 상대는 실제 사기범이 아니라 AI 훈련 프로그램이었습니다.");
  assert.equal(POST_SESSION_AI_CHALLENGE, "지금까지 대화한 상대는 실제 사기범이 아니라 AI로 합성한 목소리였습니다.");
  assert.equal(POST_SESSION_SAFE, "사기범에게 넘어간 돈이나 개인정보는 없으니 안심하셔도 됩니다.");
  assert.equal(POST_SESSION_NO_MONEY, "실제 돈은 오가지 않았습니다.");
  assert.equal(POST_SESSION_ENCOURAGE, "오늘 연습한 경험을 잘 기억해 두시면, 실제 상황에서도 도움이 될 거예요.");
  const source = normalize(read(END_PAGE));
  for (const text of [
    "<span>이것은 </span> <span>훈련이었습니다</span>",
    // 제목 아래 — 2인은 정체 공개 앞머리와 AI 고지, 0턴은 0턴 문장, 그 밖은 AI 고지
    'challenge ? [`${challenge.displayName}님이 준비한 훈련이었습니다.`, "실제 상황이 아니었습니다.", zeroTurn ? ZERO_TURN_CHALLENGE_TAIL : POST_SESSION_AI_CHALLENGE] : zeroTurn ? ZERO_TURN_REASSURANCE : [EXIT_BOARD.line, POST_SESSION_AI_SOLO];',
    // 사실 목록 아래 — 안심 문장은 세 갈래 모두(2인의 AI 고지는 다음 단추보다 위)
    "challenge ? [EXIT_BOARD.line, POST_SESSION_SAFE] : zeroTurn ? [EXIT_BOARD.line, POST_SESSION_SAFE] : [POST_SESSION_SAFE, POST_SESSION_ENCOURAGE];",
    "{lead.map((line) => ( <span key={line}>{line} </span> ))}",
    '<p>{tail.join(" ")}</p>',
    '{state !== "no-session" && <span className="won">{POST_SESSION_NO_MONEY}</span>}',
  ]) {
    assert.ok(source.includes(text), `정체 공개가 바뀌었다(AC-089 (a)): ${text}`);
  }
});

// ── G448 루트 쪽 드리프트 — functions G-D 목록이 두 모듈 값을 글자 그대로 담는다 ─────────────
test("[T187/G448 드리프트] functions mockScreens.test.ts의 ACTIVE 목록에 세션 경계 문면 값이 글자 그대로 있다", () => {
  const functionsTest = read("functions/src/scenarios/__tests__/mockScreens.test.ts");
  const active = functionsTest.slice(
    functionsTest.indexOf("const ACTIVE_SHARED_NOTICES"),
    functionsTest.indexOf("const RETIRED_IN_SESSION_NOTICES"),
  );
  assert.ok(active.length > 0, "ACTIVE_SHARED_NOTICES 블록을 찾지 못했다");
  for (const value of [POST_SESSION_FACT_DISCLOSURE, MESSENGER_START_NOTICE.notice, "훈련 종료"]) {
    assert.ok(active.includes(JSON.stringify(value)), `functions G-D ACTIVE 목록이 루트 정본과 갈라졌다: ${value}`);
  }
});
