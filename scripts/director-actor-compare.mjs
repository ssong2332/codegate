// 2026-12-17 연출자·배우 분리 시범 비교 — `full-audit-probe.mjs` 결과 폴더(같은 계획의 종전 · 시범 판)를 표로 묶는다.
// 사용: node scripts/director-actor-compare.mjs <out 폴더> [--md <파일>]
// 지표(판마다): 메타 대사(최종 대사가 검토에 걸림) · '훈련' 낱말 수 · 검토가 잡은 위반 · 끝(종류 · 참가자 발화 수) · 반복(반복 차단 발동 + 같은 대사 연속) ·
//               평균 응답 지연 · 모델 호출 수 · 평균 지시문 글자 수. 실 키 0 · 네트워크 0.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/** 판 하나 → 지표. `judge(text)` = 쓸 수 없는 대사면 사유 문자열. */
export function summarizeRun(run, judge) {
  const scammer = (run.turns ?? []).filter((t) => t.role === "scammer" && (t.n ?? 0) > 1);
  const texts = scammer.map((t) => t.text ?? "");
  const calls = (run.events ?? []).filter((e) => e.ev === "llmCall").slice(1); // 첫 호출 = 오프닝(두 방식 같다)
  const director = (run.events ?? []).filter((e) => e.ev === "director");
  let sameInRow = 0;
  for (let i = 1; i < texts.length; i += 1) if (texts[i] && texts[i] === texts[i - 1]) sameInRow += 1;
  const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
  return {
    mode: run.directorActor ? "시범" : "종전",
    persona: run.persona,
    replies: texts.length,
    metaFinal: texts.filter((t) => judge(t)).length,
    // 두 방식 공통 — 1차(Claude)가 아닌 공급자 · Mock이 낸 대사 수(종전 가드에 걸리면 다음 공급자로 넘어가 여기에만 남는다).
    nonPrimary: scammer.filter((t) => t.servedBy && t.servedBy !== "claude-primary").length,
    mock: scammer.filter((t) => t.servedBy === "mock").length,
    trainingWord: texts.reduce((n, t) => n + (t.split("훈련").length - 1), 0),
    caught: director.reduce((n, e) => n + (e.reasons?.length ?? 0), 0),
    degraded: director.filter((e) => e.degraded).length,
    ended: run.ended ? `${run.ended.kind}@${run.ended.userTurns}` : "상한",
    repeats: (run.events ?? []).filter((e) => e.ev === "repeatBreak").length + sameInRow,
    avgMs: avg(calls.map((e) => e.ms ?? 0)),
    calls: calls.reduce((n, e) => n + (e.calls ?? 1), 0),
    avgPromptChars: avg(calls.map((e) => e.promptChars ?? 0)),
    error: run.error ? String(run.error).slice(0, 60) : "",
  };
}

const COLS = ["mode", "persona", "replies", "metaFinal", "trainingWord", "nonPrimary", "mock", "caught", "degraded", "ended", "repeats", "avgMs", "calls", "avgPromptChars", "error"];
export function toMarkdown(rows) {
  const sorted = [...rows].sort((a, b) => a.persona.localeCompare(b.persona) || a.mode.localeCompare(b.mode));
  return [`| ${COLS.join(" | ")} |`, `|${COLS.map(() => "---").join("|")}|`, ...sorted.map((r) => `| ${COLS.map((c) => r[c]).join(" | ")} |`)].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir || !existsSync(dir)) {
    console.error("사용: node scripts/director-actor-compare.mjs <out 폴더> [--md <파일>]");
    process.exit(2);
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const lib = createRequire(import.meta.url)(path.join(repoRoot, "functions/lib/roleplay/directorActor.js"));
  const rows = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => summarizeRun(JSON.parse(readFileSync(path.join(dir, f), "utf8")), lib.reviewActorReply));
  const md = toMarkdown(rows);
  const mdIdx = process.argv.indexOf("--md");
  if (mdIdx > 0 && process.argv[mdIdx + 1]) writeFileSync(process.argv[mdIdx + 1], `${md}\n`, "utf8");
  console.log(md);
}
