// node pw.mjs "<async js: page, ctx, sleep 사용>"  — 45초 상한
import { execSync } from "node:child_process"; import { createRequire } from "node:module"; import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(execSync("npm root -g").toString().trim() + "/@playwright/mcp/package.json");
const { chromium } = require("playwright-core");
const br = await chromium.connectOverCDP("http://127.0.0.1:9333"); const ctx = br.contexts()[0];
const page = ctx.pages().find((p) => /:3000/.test(p.url())) ?? ctx.pages()[0]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const dir = new URL(".", import.meta.url);
const t = setTimeout(() => { console.log("시간 초과 45초"); process.exit(2); }, Number(process.env.T ?? 45000));
try { const src = process.argv[2].endsWith(".js") ? readFileSync(new URL(process.argv[2], dir), "utf8") : process.argv[2]; const r = await new (Object.getPrototypeOf(async function () {}).constructor)("page", "ctx", "sleep", "readFileSync", "writeFileSync", "dir", src)(page, ctx, sleep, readFileSync, writeFileSync, dir); if (r !== undefined) console.log(typeof r === "string" ? r : JSON.stringify(r, null, 1)); } catch (e) { console.log("오류", String(e).slice(0, 600)); }
clearTimeout(t); process.exit(0);
