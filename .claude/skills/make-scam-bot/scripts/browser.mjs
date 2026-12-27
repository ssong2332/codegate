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
// LEG=n 판(run.sh가 leg.txt에 적는다) — 첫 통화 자격을 받기 직전에 에뮬레이터 세션 문서를 "n번째 통화 중"으로 적는다. 앞 통화 문자 · 대화 · 화면 기록은 없는 채다.
await b.route(/\/createRealtimeCall$/, async (route) => {
  const leg = Number(readFileSync(new URL("leg.txt", import.meta.url), "utf8")), id = route.request().method() === "POST" && route.request().postDataJSON()?.data?.sessionId;
  if (leg > 0 && id) {
    const doc = `http://127.0.0.1:8080/v1/projects/demo-test/databases/(default)/documents/sessions/${id}`, headers = { Authorization: "Bearer owner", "Content-Type": "application/json" };
    if (!(await (await fetch(doc, { headers })).json()).fields.relay) {
      const zeros = Array(leg + 1).fill({ integerValue: "0" });
      const r = await fetch(`${doc}?updateMask.fieldPaths=relay`, { method: "PATCH", headers, body: JSON.stringify({ fields: { relay: { mapValue: { fields: { legIndex: { integerValue: String(leg) }, connected: { booleanValue: true }, legStartUserTurns: { arrayValue: { values: zeros } } } } } } }) });
      console.log("leg", leg, id, r.status);
    }
  }
  await route.continue();
});
const h = readFileSync(new URL("harness.js", import.meta.url), "utf8");
await b.addInitScript(`addEventListener("DOMContentLoaded",()=>{ if (location.port==="3000" && window.top===window) { ${h} } })`);
console.log("ready"); b.on("close", () => { console.log("closed", new Date().toLocaleTimeString()); process.exit(1); }); await new Promise(() => {});
