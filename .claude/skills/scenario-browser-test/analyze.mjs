// 저장한 raw-<변형>.json 읽기: node .claude/skills/scenario-browser-test/analyze.mjs <raw.json>
import { readFileSync } from "node:fs";

const j = JSON.parse(readFileSync(process.argv[2], "utf8"));
const t = (ms) => ms % 1e6;
console.log("429", j.r429, "forcedAnger", j.forcedAnger, "vs", JSON.stringify(j.vs.map((v) => [t(v[0]), v[1]])));

console.log("\nSOCKET");
let cur = null;
const flush = () => { if (cur) console.log(`${t(cur.t)}~${t(cur.e)} ${cur.k} ${cur.s}`); cur = null; };
for (const e of j.ws) {
  const k = e[2];
  if (k === "IN" || k === "OUT") {
    if (cur?.k === k) { cur.s += e[3]; cur.e = e[0]; continue; }
    flush();
    cur = { k, t: e[0], e: e[0], s: e[3] };
  } else { flush(); console.log(t(e[0]), "#" + e[1], e.slice(2).join(" ")); }
}
flush();

console.log("\nLATENCY (참가자 말 끝 → 사기범 첫 소리 ms)");
for (const [at, name, dur] of j.say) {
  if (!dur) continue;
  const end = at + dur;
  const snd = j.out.find((o) => o[0] > end && o[2] > 0.001);
  console.log(t(at), String(name).slice(0, 50), snd ? snd[0] - end : "-");
}
const seg = [];
for (const o of j.out.filter((o) => o[2] > 0.001).sort((a, b) => a[0] - b[0])) {
  const l = seg.at(-1);
  if (l && o[0] - l[1] < 300) l[1] = Math.max(l[1], o[0] + o[1]);
  else seg.push([o[0], o[0] + o[1]]);
}
console.log("SEG", seg.map(([a, b]) => `${t(a)}-${t(b)}`).join(" "));

console.log("\nSAVED TURNS");
for (const e of j.net) if (e.turns) for (const m of e.turns) console.log(t(e.t), e.st, m.role, m.atMs, m.text);
console.log("\nNET");
for (const e of j.net) if (!/submitRealtime|speechTts/.test(e.n)) console.log(t(e.t), e.n, e.st, e.ms, e.trigger || "", e.kind || "", e.participantDisengaged || "", e.r_status || "");
console.log("\nCONSOLE");
for (const c of j.con) if (/live-turn|live-bg|error|429/i.test(c[1] + c[2])) console.log(t(c[0]), c[1], c[2].slice(0, 200));
console.log("\nSCREEN");
let prev = "";
for (const l of j.log) {
  const k = l.txt.replace(/\|녹음.*/, "");
  if (k !== prev) { prev = k; console.log(t(l.t), `[${l.times}]`, k.slice(0, 210)); }
}
