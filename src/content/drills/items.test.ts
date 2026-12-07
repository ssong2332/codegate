// 문항 은행 틀(PR-1) 시험 — 10.1절 ① ~ ⑤ + 선택 함수. 각 규칙은 위반 표본으로 역검증한다(규칙을 끄면 이 시험이 실패한다).
import test from "node:test";
import assert from "node:assert/strict";
import {
  DRILL_ITEMS,
  approvedItems,
  drillBankIssues,
  drillItemIssues,
  pickDailyItems,
  pickTasteItem,
  tasteCandidates,
  type DrillItem,
} from "./items.ts";
import { knownRealBankMentionsIn } from "../../lib/bankapp/withdrawAccounts.ts";

const base: DrillItem = {
  id: "dr-t001",
  kind: "sms",
  sender: "070-1234-5678",
  body: "[Web발신] 확인이 필요합니다. check-me.invalid/a",
  answer: "scam",
  signals: ["모르는 번호"],
  explanation: "링크를 누르지 말고 직접 확인하세요.",
  source: { kind: "original" },
  reviewStatus: "approved",
  reviewedBy: "검수자",
  reviewedAt: "2026-12-07",
  tasteEligible: true,
};
const issues = (i: DrillItem) => drillItemIssues(i, knownRealBankMentionsIn);
const bankIssues = (items: readonly DrillItem[]) => drillBankIssues(items, knownRealBankMentionsIn);
const item = (patch: Partial<DrillItem>): DrillItem => ({ ...base, ...patch });

test("① approved만 노출 — draft · rejected는 모든 선택 함수에서 빠진다", () => {
  const items = [item({ id: "dr-a001" }), item({ id: "dr-d001", reviewStatus: "draft" }), item({ id: "dr-r001", reviewStatus: "rejected" })];
  assert.deepEqual(approvedItems(items).map((i) => i.id), ["dr-a001"]);
  assert.deepEqual(tasteCandidates(items).map((i) => i.id), ["dr-a001"]);
  assert.deepEqual(pickDailyItems("2026-12-07", items).map((i) => i.id), ["dr-a001"]);
  // 현재 은행 = 형식 예시(draft)뿐 — 화면에 나가는 문항 0
  assert.equal(approvedItems().length, 0);
  assert.equal(pickTasteItem(), null);
  assert.deepEqual(pickDailyItems("2026-12-07"), []);
});

test("② approved면 reviewedBy · reviewedAt 필수", () => {
  assert.deepEqual(issues(base), []);
  assert.ok(issues(item({ reviewedBy: undefined })).some((m) => m.includes("reviewedBy")));
  assert.ok(issues(item({ reviewedAt: undefined })).some((m) => m.includes("reviewedAt")));
  assert.ok(issues(item({ reviewedAt: "2026/12/07" })).some((m) => m.includes("reviewedAt")));
  // draft는 검수 기록이 없어도 된다
  assert.deepEqual(issues(item({ reviewStatus: "draft", reviewedBy: undefined, reviewedAt: undefined })), []);
});

test("③ real 출처는 org · date · url 필수", () => {
  const ok = item({ source: { kind: "real", org: "금융감독원", date: "2026-11-01", url: "https://example.org/notice" } });
  assert.deepEqual(issues(ok), []);
  assert.ok(issues(item({ source: { kind: "real", org: "금융감독원", date: "2026-11-01", url: "" } })).some((m) => m.includes("url")));
  assert.ok(issues(item({ source: { kind: "real", org: "", date: "2026-11-01", url: "https://example.org/n" } })).some((m) => m.includes("org")));
  assert.ok(issues(item({ source: { kind: "real", org: "금융감독원", date: "어제", url: "https://example.org/n" } })).some((m) => m.includes("date")));
});

test("④ 실존 상표 · 실번호 · 실 URL 0", () => {
  assert.ok(issues(item({ body: "국민은행 보안 점검 안내" })).some((m) => m.includes("상표")));
  assert.ok(issues(item({ body: "신한카드 결제 승인" })).some((m) => m.includes("상표")));
  assert.deepEqual(issues(item({ body: "당신한테 온 안내" })), []); // 낱말 안 '신한'은 오탐 아님
  assert.ok(issues(item({ sender: "010-2345-6789" })).some((m) => m.includes("실번호")));
  assert.deepEqual(issues(item({ sender: "1700-1234" })), []); // 17YY 예비 대표번호 꼴 = 배정 불가
  assert.ok(issues(item({ sender: "1588-1234" })).some((m) => m.includes("실번호")));
  assert.ok(issues(item({ body: "확인: https://www.example.com/x" })).some((m) => m.includes("URL")));
  assert.deepEqual(issues(item({ body: "확인: only-text.invalid/x" })), []);
  // 발신 이름만 있고 번호가 없는 표시는 통과
  assert.deepEqual(issues(item({ sender: "발신번호 표시제한" })), []);
});

test("⑤ 노출 문항이 있으면 scam · safe 둘 다 있어야 한다 + id 중복 · 형식", () => {
  assert.ok(bankIssues([item({ id: "dr-a001" })]).some((m) => m.includes("safe")));
  assert.ok(bankIssues([item({ id: "dr-a001", answer: "safe" })]).some((m) => m.includes("scam")));
  assert.deepEqual(bankIssues([item({ id: "dr-a001" }), item({ id: "dr-a002", answer: "safe" })]), []);
  // 승인 문항이 없으면(현재 은행) 짝 검사 없음
  assert.deepEqual(bankIssues([item({ reviewStatus: "draft" })]), []);
  assert.ok(bankIssues([item({ id: "dr-a001" }), item({ id: "dr-a001", answer: "safe" })]).some((m) => m.includes("중복")));
  assert.ok(issues(item({ id: "x1" })).some((m) => m.includes("id")));
  // 실제 은행은 항상 통과해야 한다
  assert.deepEqual(bankIssues(DRILL_ITEMS), []);
});

test("날짜 시드 — 같은 날은 같은 3문항 · 최근에 본 문항은 뒤로", () => {
  const items = Array.from({ length: 10 }, (_, n) => item({ id: `dr-p${String(n).padStart(3, "0")}` }));
  const a = pickDailyItems("2026-12-07", items).map((i) => i.id);
  assert.equal(a.length, 3);
  assert.deepEqual(pickDailyItems("2026-12-07", items).map((i) => i.id), a);
  const days = new Set(Array.from({ length: 10 }, (_, d) => pickDailyItems(`2026-12-${String(10 + d)}`, items).map((i) => i.id).join()));
  assert.ok(days.size > 1, "날짜가 바뀌면 문항도 바뀐다");
  const seen = items.slice(0, 7).map((i) => i.id);
  const fresh = pickDailyItems("2026-12-07", items, seen).map((i) => i.id);
  assert.ok(fresh.every((id) => !seen.includes(id)), "안 본 문항이 3개 이상이면 본 문항은 나오지 않는다");
  // 안 본 문항이 모자라면 본 문항으로 채운다
  assert.equal(pickDailyItems("2026-12-07", items, items.map((i) => i.id)).length, 3);
  // 승인 문항이 3개 미만이면 있는 만큼
  assert.equal(pickDailyItems("2026-12-07", items.slice(0, 2)).length, 2);
});

test("맛보기 — tasteEligible인 승인 문항에서만 · 후보 없으면 null", () => {
  const items = [item({ id: "dr-a001", tasteEligible: false }), item({ id: "dr-a002", tasteEligible: true })];
  assert.equal(pickTasteItem(items, () => 0)?.id, "dr-a002");
  assert.equal(pickTasteItem(items, () => 0.999)?.id, "dr-a002");
  assert.equal(pickTasteItem([item({ tasteEligible: false })]), null);
});

test("상황 한 줄 — context 있는 문항은 /taste 문자 위에 그려지고 · 없는 문항은 줄 없음", async () => {
  const { readFileSync } = await import("node:fs");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const page = readFileSync(new URL("../../app/taste/page.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const start = page.indexOf("{item.context && (");
  const end = page.indexOf("\n            )}", start) + "\n            )}".length;
  assert.ok(start > 0 && start < page.indexOf("<Card title={item.sender}>"), "상황 줄은 문자 카드보다 앞");
  // 화면의 그 JSX 조각을 그대로 변환해 그린다(복사본이 아니라 page.tsx 원문).
  const code = ts.transpileModule(`exports.render = (item) => (<>${page.slice(start, end)}</>);`, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod: { render?: (i: DrillItem) => unknown } = {};
  new Function("exports", "React", "C", code)(mod, React, { contextLabel: "상황 " });
  const withCtx = DRILL_ITEMS.find((i) => i.context)!;
  const noCtx = DRILL_ITEMS.find((i) => !i.context)!;
  assert.ok(renderToStaticMarkup(mod.render!(withCtx)).includes(withCtx.context!));
  assert.equal(renderToStaticMarkup(mod.render!(noCtx)), "");
  // 상황 줄도 화면에 나가는 글자라 R4 검사 대상
  assert.ok(issues(item({ context: "국민은행에서 결제했어요." })).some((m) => m.includes("상표")));
});

test("PR-2 초안 — 30개 전부 draft · 공식 출처 · scam/safe 섞임 · 맛보기 후보 5 ~ 8", () => {
  const drafts = DRILL_ITEMS.filter((i) => i.id !== "dr-0001");
  assert.equal(drafts.length, 30);
  assert.ok(drafts.every((i) => i.reviewStatus === "draft"), "검수 전 문항은 draft만");
  // scam = 수법을 본뜬 문항이라 확인한 공식 출처 필수 · safe는 그 행동을 직접 말한 자료가 있을 때만 real(나머지 original)
  assert.ok(drafts.filter((i) => i.answer === "scam").every((i) => i.source.kind === "real"), "scam 초안마다 확인한 출처");
  assert.equal(drafts.filter((i) => i.answer === "scam").length, 20);
  assert.equal(drafts.filter((i) => i.answer === "safe").length, 10);
  const taste = drafts.filter((i) => i.tasteEligible).length;
  assert.ok(taste >= 5 && taste <= 8, `맛보기 후보 ${taste}`);
});
