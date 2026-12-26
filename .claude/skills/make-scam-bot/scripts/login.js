for (const p of ctx.pages()) if (/9099/.test(p.url())) await p.close();
await page.getByText("에뮬레이터 테스트 계정으로 빠른 로그인").click({ timeout: 8000 }); await sleep(4000);
if (/consent/.test(page.url())) { await page.locator("input[type=checkbox]").first().check({ force: true }).catch(() => {}); await page.click("text=동의하고 시작", { timeout: 8000 }); await page.waitForURL(/age-gate|scenarios/, { timeout: 12000 }).catch(() => {}); await sleep(1000); }
if (/age-gate/.test(page.url())) { await page.click("text=/예, 만/"); await page.waitForURL(/scenarios/, { timeout: 12000 }).catch(() => {}); }
return page.url();
