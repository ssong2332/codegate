// 시작 공통 — ROUTE · TITLE(제목에 들어 있는 글) · LEVEL(고급 · 중급 · 초급 또는 그 설명 글, 없으면 고르지 않음). 통화 받기 직전("준비됐어요" 전)까지 간다.
const { ROUTE, TITLE, LEVEL } = process.env;
await page.goto("http://localhost:3000/scenarios?route=" + ROUTE, { timeout: 40000 });
await page.getByText("전화로 걸려오는 사기").click({ timeout: 25000 }); await page.getByRole("button", { name: /^본인이 체험/ }).first().click({ timeout: 25000 });
await page.getByRole("button", { name: new RegExp(TITLE) }).first().click({ timeout: 25000 });
if (LEVEL) await page.locator("label").filter({ has: page.locator("input[type=radio]") }).filter({ hasText: new RegExp(LEVEL) }).first().click({ timeout: 20000 });
await page.getByRole("button", { name: /연습 시작하기$/ }).waitFor({ timeout: 20000 });
return page.url() + " | " + (await page.innerText("body")).replace(/\s+/g, " ").slice(-300) + " | mock " + await page.evaluate(() => !!window.__mockWs);
