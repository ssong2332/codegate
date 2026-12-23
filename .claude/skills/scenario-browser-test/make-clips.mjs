// 정해 둔 음성 — clips.json의 문장을 Heami wav로 만든다(파일은 저장소에 올리지 않는다).
// node .claude/skills/scenario-browser-test/make-clips.mjs --out <스크래치>/clips
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { startHeami } from "./heami.mjs";

const out = process.argv[process.argv.indexOf("--out") + 1];
if (!process.argv.includes("--out") || !out) throw new Error("--out <폴더> 필요");
mkdirSync(out, { recursive: true });
const clips = JSON.parse(readFileSync(new URL("clips.json", import.meta.url), "utf8"));
const heami = startHeami();
for (const [name, text] of Object.entries(clips)) writeFileSync(path.join(out, `${name}.wav`), await heami.synth(text));
heami.close();
console.log(`${Object.keys(clips).length}개 → ${out}`);
