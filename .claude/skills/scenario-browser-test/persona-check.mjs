// 실통화 전 글 점검: 저장된 사기범 대사를 순서대로 주고 성격별 대답의 태도 · 할 일 · 반복 · 길이를 센다. 소리 합성 0.
// node persona-check.mjs --raw <raw.json> --out <스크래치 폴더> (--secret <파일> [--key-var CLAUDE_API_KEY] [--yes] | --fake <응답.json>)
//   [--goals comply,waver,refuse,prank,mixed] [--intensity 2] [--seed 1] [--role "이 훈련에서 당신은 …"] [--model claude-haiku-5-5]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { claudeModel, createServer, secretKey } from "./participant-server.mjs";

export function scammerLines(raw) {
  const out = [];
  let s = "";
  for (const e of raw.ws) {
    if (e[2] === "OUT") s += e[3];
    else if ((e[2] === "TURN-END" || e[2] === "close") && s.trim()) { out.push(s.trim()); s = ""; }
  }
  return out;
}

export async function check({ lines, goal, outDir, callModel, persona = {} }) {
  const server = createServer({ outDir: path.join(outDir, goal), token: "t", callModel, synth: async () => Buffer.alloc(0), persona: { ...persona, goal }, maxCalls: lines.length });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const post = async (p, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, { method: "POST", headers: { origin: "http://localhost", "x-token": "t" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(`${r.status} ${j.error}`);
    return j;
  };
  const turns = [];
  try {
    for (const [i, caller] of lines.entries()) {
      const r = await post("/turn", { seq: i + 1, caller });
      await post("/played", { seq: i + 1, status: "played" });
      if (r.action !== "none") await post("/did", { action: r.action, ok: true });
      turns.push(r);
    }
  } catch (e) {
    // 성격마다 폴더가 달라서 429 표식은 점검 폴더에도 남긴다(다음 실행을 막는다).
    if (/429/.test(e.message)) writeFileSync(path.join(outDir, "STOP-429"), e.message);
    throw e;
  } finally {
    server.close();
    server.closeAllConnections();
  }
  const record = JSON.parse(readFileSync(path.join(outDir, goal, "participant.json"), "utf8"));
  const lengths = turns.map((t) => t.say.length);
  return {
    goal,
    stances: record.turns.map((t) => t.stance).join(","),
    offStance: record.summary.offStance,
    actions: turns.map((t) => t.action).filter((a) => a !== "none").join(",") || "없음",
    cut: `${record.summary.cut}/${turns.length}`,
    swapped: `${record.summary.swapped}/${turns.length}`,
    repeated: record.turns.filter((t) => t.repeated).length,
    blocked: record.turns.filter((t) => t.blocked).length,
    length: `평균 ${Math.round(lengths.reduce((a, b) => a + b, 0) / (lengths.length || 1))}자 · 최대 ${Math.max(0, ...lengths)}자`,
    tokens: `${record.inTok}/${record.outTok}`,
    says: turns.map((t) => t.say),
  };
}

async function main() {
  const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
  const rawFile = arg("--raw"), outDir = arg("--out");
  if (!rawFile || !outDir) throw new Error("--raw <raw.json> --out <스크래치 폴더> 필요");
  if (existsSync(path.join(outDir, "STOP-429"))) throw new Error("STOP-429가 있다 — 429 뒤에는 다시 돌리지 않는다");
  const lines = scammerLines(JSON.parse(readFileSync(rawFile, "utf8")));
  const goals = arg("--goals", "comply,waver,refuse,prank,mixed").split(",");
  console.log(`대사 ${lines.length}개 × 성격 ${goals.length}종 = 모델 호출 ${lines.length * goals.length}회`);
  let callModel;
  if (arg("--fake")) {
    const replies = JSON.parse(readFileSync(arg("--fake"), "utf8"));
    let i = 0;
    callModel = async () => ({ text: JSON.stringify(replies[i++ % replies.length]) });
  } else {
    if (!process.argv.includes("--yes")) return console.log("실 키 호출이다. 승인받은 뒤 --yes를 붙여 다시 실행한다.");
    callModel = claudeModel({ key: secretKey(arg("--secret"), arg("--key-var", "CLAUDE_API_KEY")), model: arg("--model", "claude-haiku-5-5") });
  }
  const persona = { intensity: Number(arg("--intensity", "2")), seed: Number(arg("--seed", "1")), role: arg("--role", "") };
  // 첫 오류(429 포함)에서 멈춘다 — 재시도 없음.
  for (const goal of goals) console.log(JSON.stringify(await check({ lines, goal, outDir, callModel, persona }), null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
