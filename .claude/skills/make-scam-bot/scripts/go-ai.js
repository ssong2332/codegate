const J = (f) => readFileSync(new URL(f, dir), "utf8"); const token = process.env.TOKEN, port = Number(process.env.PORT ?? 47123);
if (await page.evaluate(() => !!window.__mockWs)) await page.evaluate(J(process.env.TURNS));
await page.evaluate(J("actor.js")); await page.evaluate(J(process.env.AI ?? "ai-inst.js"));
await page.getByRole("button", { name: /연습 시작하기$/ }).click(); await page.getByRole("button", { name: "바로 시작" }).click({ timeout: 4000 }).catch(() => {}); // 자동으로 넘어가기도 한다
await page.getByRole("button", { name: "준비됐어요" }).click({ timeout: 40000 });
await page.evaluate(([p, t]) => window.__aiRun(p, t), [port, token]);
await sleep(16000);
return page.url() + " " + JSON.stringify(await page.evaluate(() => ({ ui: window.__ui, st: window.__a.state(), rec: !!window.__rec, role: window.__x.role })));
