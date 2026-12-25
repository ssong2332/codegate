// UX D-174 · D-175 — 목록 · 난이도 화면의 붉은 펜 자리와 오른쪽 그림이 앱 원천 글자 그대로인지 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { LIST_PREVIEW, penSentence, splitAtPen } from "./listPreview.ts";
import { SITE_TOKENS } from "./siteTokens.ts";
import { showsCallOpening } from "../pagetoc/pageToc.ts";

const dir = "src/content/scenarios";
const catalog = readdirSync(dir)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => readFileSync(`${dir}/${f}`, "utf8"))
  .flatMap((src) => {
    const id = src.match(/_SCENARIO_ID = "([^"]+)"/)?.[1];
    const opening = src.slice(src.indexOf("deepvoiceLines:")).match(/text:\s*"([^"]+)"/)?.[1];
    if (!id || !opening || /mergedInto: "/.test(src)) return [];
    return [{ id, opening, messenger: /channel: "messenger"/.test(src), preSessionBurdenNotice: /preSessionBurdenNotice: true/.test(src) }];
  });

test("[D-174] 첫마디를 보이는 시나리오에는 펜 자리가 하나씩 있고, 첫마디에 글자 그대로 한 번 들어 있다 · 보이지 않는 시나리오는 0", () => {
  assert.ok(catalog.length >= 17, `시나리오가 ${catalog.length}개뿐이다`);
  const shown = catalog.filter((s) => s.messenger || showsCallOpening(s.id, s));
  assert.deepEqual(Object.keys(LIST_PREVIEW).sort(), shown.map((s) => s.id).sort());
  for (const { id, opening } of shown) {
    const { pen } = LIST_PREVIEW[id];
    assert.equal(opening.split(pen).length, 2, `${id}: "${pen}"이 첫마디에 한 번 있어야 한다 — ${opening}`);
    const sentence = penSentence(opening, pen);
    assert.equal(splitAtPen(sentence, pen).join(""), sentence, "펜을 그어도 글자는 그대로다");
    assert.ok(opening.includes(sentence) && sentence.includes(pen));
  }
});

test("[D-174] 오른쪽 그림의 글자는 서버 문자 · 화면 원천에 그대로 있다", () => {
  const sms = readFileSync("functions/src/scenarios/inCallSms.ts", "utf8");
  const screens = readFileSync("functions/src/scenarios/mockScreens.ts", "utf8");
  for (const [id, { object }] of Object.entries(LIST_PREVIEW)) {
    if (!object) continue;
    if (object.kind === "sms") {
      assert.ok(sms.includes(`"${id}": "${object.sender}"`), `${id}: 발신번호`);
      assert.ok(sms.includes(object.line), `${id}: ${object.line}`);
      assert.ok(sms.includes(object.big), `${id}: ${object.big}`);
    } else if (object.kind === "transfer") {
      for (const [label, value] of object.rows) {
        assert.ok(screens.includes(`"${label}"`), `${id}: ${label}`);
        assert.ok(sms.includes(value), `${id}: ${value}`);
      }
    } else {
      const at = screens.indexOf(`headline: "${object.headline}"`);
      assert.ok(at > 0, `${id}: ${object.headline}`);
      assert.ok(screens.slice(at, at + 900).includes(`"${object.field}"`), `${id}: ${object.field}`);
    }
  }
});

test("[D-175] 난이도 펜 그림의 색 = 토큰", () => {
  const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");
  const rule = css.slice(css.indexOf("  .pen-grade {"), css.indexOf('  [data-level="beginner"]'));
  assert.deepEqual([...rule.matchAll(/fill='%23([0-9A-F]{6})'/g)].map((m) => `#${m[1]}`), [SITE_TOKENS.pen, SITE_TOKENS["pen-tint"]]);
});
