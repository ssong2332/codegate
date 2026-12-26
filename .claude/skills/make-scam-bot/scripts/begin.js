// 시작 공통 — ROUTE · TITLE · LEVEL(없으면 고르지 않음). 통화 받기 직전("준비됐어요" 전)까지 간다.
const { ROUTE, TITLE, LEVEL } = process.env;
await page.goto("http://localhost:3000/scenarios?route=" + ROUTE, { timeout: 40000 });
await page.getByText("전화로 걸려오는 사기").click({ timeout: 25000 }); await page.getByText("직접 훈련해봅니다").click({ timeout: 25000 });
await page.getByRole("button", { name: new RegExp("^" + TITLE) }).first().click({ timeout: 25000 });
if (LEVEL) await page.getByRole("radio", { name: new RegExp(LEVEL) }).or(page.getByRole("button", { name: new RegExp("^" + LEVEL) })).first().click({ timeout: 20000 });
await page.getByRole("button", { name: /연습 시작하기$/ }).waitFor({ timeout: 20000 });
return page.url() + " | " + (await page.innerText("body")).replace(/\s+/g, " ").slice(-300) + " | mock " + await page.evaluate(() => !!window.__mockWs);
