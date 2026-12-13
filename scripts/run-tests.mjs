// 루트 `npm test` 러너 — 시험 파일 목록은 scripts/test-files.json (package.json 문자열이 Windows cmd 한도 8191자에 닿아 옮김).
// 예전 스크립트와 같은 node 옵션 · 같은 순서 · 같은 파일로 `node --test`를 실행한다.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const files = JSON.parse(readFileSync(path.join(here, "test-files.json"), "utf8"));
const r = spawnSync(process.execPath, ["--experimental-strip-types", "--test", ...files], {
  stdio: "inherit",
  cwd: path.join(here, ".."),
});
process.exit(r.status ?? 1);
