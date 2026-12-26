const d = await page.evaluate(() => window.__dump()); const D = process.env.D; writeFileSync(new URL(`runs/${D}/raw.json`, dir), d);
const rec = await page.evaluate(() => { const mic = window.__fakeMic.ctx; return window.__rec.map((e) => [Math.round(e.t + performance.timeOrigin), Math.round(e.d.length / e.rate * 1000), isFinite(e.end) ? Math.round(e.end + performance.timeOrigin) : null, e.ctx === mic ? "M" : "S", +Math.sqrt(e.d.reduce((s, v) => s + v * v, 0) / e.d.length).toFixed(4)]); });
writeFileSync(new URL(`runs/${D}/rec.json`, dir), JSON.stringify(rec));
writeFileSync(new URL(`runs/${D}/call.wav`, dir), Buffer.from(await page.evaluate(() => window.__wav()), "base64"));
writeFileSync(new URL(`runs/${D}/ui.json`, dir), JSON.stringify(await page.evaluate(() => window.__ui || [])));
return page.url() + " 저장 " + rec.length;
