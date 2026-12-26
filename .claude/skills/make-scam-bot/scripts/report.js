const b=page.getByRole("button",{name:/결과|리포트|보기/}).first(); const l=page.getByRole("link",{name:/결과|리포트|보기/}).first(); if(!/report/.test(page.url())){ if(await b.count()) await b.click(); else if(await l.count()) await l.click(); }
await page.getByText("속은 시점 타임라인 보기").or(page.getByText("이번 훈련 결과")).first().waitFor({timeout:40000}).catch(()=>{}); await sleep(1500);
let open = ""; // 펼침은 하나만 열린다 — 열 때마다 그 자리 글을 모은다
for (const t of [/타임라인 보기/,/시도된 수법/]) { const e=page.getByText(t).first(); if(await e.count()){ await e.click().catch(()=>{}); await sleep(1200); open += "\n---\n" + (await page.innerText("body")).split("자세히 보기").pop().slice(0,2100);} }
await page.screenshot({path: decodeURIComponent(new URL(`runs/${process.env.D}/report.png`,dir).pathname.slice(1)), fullPage:true});
return (await page.innerText("body")).slice(0,900)+"\n=== 펼침"+open;
