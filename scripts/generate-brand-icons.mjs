// 앱 아이콘(public/icon-*.png · apple-touch-icon.png)을 정식 로고로 만든다. 로고 원본은 `src/components/ui/drill/art.tsx`의 `Sign`이다.
// 실행: node scripts/generate-brand-icons.mjs
//
// 공유 그림(public/og-image.png)은 이 스크립트가 만들지 않는다 — 첫 화면 장면을 1200×630 브라우저에서 찍은 그림이다(웹 글꼴이 필요하다).
// 글을 바꾸면 `src/app/layout.tsx`의 alt와 `src/lib/challenge/inviteCopy.ts`의 INVITE_LINK_PREVIEW도 같이 바꾼다.
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const GREEN = "#00784A";
const LAMP = "#FBFFFC";

// art.tsx의 사람 윤곽을 그대로 읽는다 — 두 벌이 되면 로고가 서로 달라진다.
const run = readFileSync(at("src/components/ui/drill/art.tsx"), "utf8").match(/const RUN =\s*"([^"]+)"/)?.[1];
if (!run) throw new Error("art.tsx에서 RUN을 찾지 못했다");

const tile = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${GREEN}"/>${body}</svg>`;

/** 전화기(문) 위의 몸은 초록, 문턱을 넘은 몸은 흰색. */
const crossing = (door, man) =>
  `<clipPath id="door"><rect ${door}/></clipPath><rect ${door} fill="${LAMP}"/>${man(LAMP)}<g clip-path="url(#door)">${man(GREEN)}</g>`;

// 27배 = 안드로이드가 둥글게 깎아도(가운데 80% 원) 잘리지 않는 크기. 아이폰은 모서리만 깎아 더 키운다.
const full = (scale) => tile(
  512,
  `<g transform="translate(256 256) scale(${scale}) translate(-.1 -5.25)">${crossing(
    'x="-4.7" y="-.55" width="6.6" height="11.6" rx="1.15"',
    (c) => `<g fill="${c}"><circle cx="1.95" cy="1.55" r="1.02"/><path d="${run}"/></g>`,
  )}<path d="M-2.2 .35h1.6" stroke="${GREEN}" stroke-width=".42" stroke-linecap="round"/></g>`,
);

// 브라우저 탭(16 · 32px)용 — 원래 윤곽은 이 크기에서 팔다리가 뭉개져 굵게 다시 그렸다.
const small = tile(
  32,
  crossing(
    'x="4" y="2" width="14" height="28" rx="3"',
    (c) =>
      `<path d="M17 14L14 20L7 25M15 19L22 21L22 27M17 14L25 16" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="20" cy="7.5" r="3.6" fill="${c}"/>`,
  ),
);

for (const [name, svg, size] of [
  ["icon-512", full(27), 512],
  ["icon-192", full(27), 192],
  ["apple-touch-icon", full(33), 180],
  ["icon-32", small, 32],
  ["icon-16", small, 16],
]) {
  await sharp(Buffer.from(svg), { density: 288 }).resize(size, size).png().toFile(at(`public/${name}.png`));
  console.log(`public/${name}.png`);
}
