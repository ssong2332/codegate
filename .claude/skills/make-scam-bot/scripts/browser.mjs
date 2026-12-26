// 브라우저를 띄워 두고 CDP로 이어 조작한다. node browser.mjs <mock|real>
import { execSync } from "node:child_process"; import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const require = createRequire(execSync("npm root -g").toString().trim() + "/@playwright/mcp/package.json");
const { chromium } = require("playwright-core");
const mock = process.argv[2] === "mock";
const b = await chromium.launchPersistentContext(new URL(`profile-${process.argv[2]}/`, import.meta.url).pathname.slice(1).replace(/%([0-9A-F]{2})/g, (m) => m).split("/").map(decodeURIComponent).join("/"), {
  channel: "msedge", headless: true, viewport: { width: 390, height: 844 }, permissions: ["microphone"],
  args: ["--remote-debugging-port=9333", "--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
for (const f of [...(mock ? ["mockws.js"] : []), "recorder.js"]) await b.addInitScript(readFileSync(new URL(f, import.meta.url), "utf8"));
const h = readFileSync(new URL("harness.js", import.meta.url), "utf8");
await b.addInitScript(`addEventListener("DOMContentLoaded",()=>{ if (location.port==="3000" && window.top===window) { ${h} } })`);
console.log("ready"); await new Promise(() => {});
