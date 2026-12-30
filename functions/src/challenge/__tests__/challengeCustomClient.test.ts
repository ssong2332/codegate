// W6+c — 지인에게 보내기 만들기 화면 '통화 내용 맞추기'의 클라 선택지 표 ↔ 서버 표 소스 대조(docs/ux/challenge-custom-create.md 12절 T1 ~ T8 · Q1).
//
// | # | 고정하는 것 |
// |---|---|
// | T1 | 대상 시나리오 · 호칭 · 관계 · 기본 관계 · 아는 정보 여부 = 서버 `CHALLENGE_CUSTOM_SCENARIOS` · `readFamilyAddress` |
// | T2 | 난이도별 명목 3 × 3 = 서버 `challengePurposeTags` 실제 계산값 |
// | T3 | 금액 하한 · 상한 · 단위 · 칩 5개 = 서버 `isValidChallengeDemandWon` · T4 자동 금액 표 |
// | T5 | 다니는 곳 6종 = `CHALLENGE_PLACE_KINDS` · 시 · 도 17개 = `PERSONA_REGION_POOL` |
// | T8 | 서버 `fail("…")` 사유 전수 = 클라 오류 표(없는 사유 · 남는 사유 0) |
// | Q1 | 생성 응답에 확정 맞춤 요약(관계 · 아는 정보 값은 싣지 않는다) |
// | 역검증 | 클라 표 한 행을 바꾼 사본에서 위 대조가 실패한다 |
// 클라 표는 소스를 정규식으로 읽지 않고 **실제 모듈을 불러** 값을 얻는다(런타임 import 0인 순수 모듈 · node strip-types).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  AUTO_DEMAND_WON_BY_PURPOSE,
  CHALLENGE_CUSTOM_SCENARIOS,
  CHALLENGE_DEMAND_MAX_WON,
  CHALLENGE_VOUCHER_DEMAND_MAX_WON,
  CHALLENGE_DEMAND_MIN_WON,
  CHALLENGE_DEMAND_UNIT_WON,
  isValidChallengeDemandWon,
} from "../customization";
import { challengePurposeTags } from "../../session/variantAssignment";
import { readFamilyAddress } from "../../scenarios/familyAddress";
import { PERSONA_REGION_POOL } from "../../scenarios/personaCardCatalog";
import { CHALLENGE_PLACE_KINDS } from "../../shared/types";
import { DIFFICULTY_LEVELS } from "../../shared/difficulty";

const ROOT = join(__dirname, "..", "..", "..", "..");
const CLIENT_PATH = join(ROOT, "src", "lib", "challenge", "customization.ts");
const REGION_PATH = join(ROOT, "src", "lib", "personacard", "personaCardInput.ts");

type ClientRow = {
  addresses: string[];
  relations: string[];
  defaultRelation?: string;
  purposes: Record<string, string[]>;
  knownInfo: boolean;
};
type Client = {
  table: Record<string, ClientRow>;
  min: number;
  max: number;
  voucherMax: number;
  unit: number;
  chips: number[];
  autoByPurpose: Record<string, number>;
  kidnapAuto: number;
  placeKinds: string[];
  errorReasons: string[];
};

/** 클라 모듈을 실제로 불러 값을 JSON으로 받는다(복사본 경로도 받는다 — 역검증용). */
function loadClient(file: string): Client {
  const code = `
    const m = await import(${JSON.stringify(pathToFileURL(file).href)});
    process.stdout.write(JSON.stringify({
      table: m.CHALLENGE_CUSTOM_TABLE, min: m.CHALLENGE_DEMAND_MIN_WON, max: m.CHALLENGE_DEMAND_MAX_WON, voucherMax: m.CHALLENGE_VOUCHER_DEMAND_MAX_WON, unit: m.CHALLENGE_DEMAND_UNIT_WON,
      chips: m.DEMAND_CHIP_MAN, autoByPurpose: m.AUTO_DEMAND_WON_BY_PURPOSE, kidnapAuto: m.KIDNAP_AUTO_DEMAND_WON,
      placeKinds: m.CHALLENGE_PLACE_KINDS, errorReasons: Object.keys(m.CUSTOM_ERROR_TABLE),
    }));`;
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" });
  return JSON.parse(out) as Client;
}

function loadRegions(): string[] {
  const code = `const m = await import(${JSON.stringify(pathToFileURL(REGION_PATH).href)}); process.stdout.write(JSON.stringify(m.PERSONA_REGION_OPTIONS));`;
  return JSON.parse(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code], { encoding: "utf8" })) as string[];
}

/** T1 · T2 · T3 · T4 · T5의 모든 대조 — 어긋남 문장 목록(빈 배열 = 일치). */
function mismatches(c: Client): string[] {
  const out: string[] = [];
  const serverIds = Object.keys(CHALLENGE_CUSTOM_SCENARIOS).sort();
  if (JSON.stringify(Object.keys(c.table).sort()) !== JSON.stringify(serverIds)) out.push("대상 시나리오 집합");
  for (const id of serverIds) {
    const s = CHALLENGE_CUSTOM_SCENARIOS[id];
    const row = c.table[id];
    if (!row) continue;
    if (JSON.stringify(row.relations) !== JSON.stringify(s.relations)) out.push(`${id} 관계`);
    if (row.defaultRelation !== s.defaultRelation) out.push(`${id} 기본 관계`);
    if (row.knownInfo !== s.knownInfo) out.push(`${id} 아는 정보`);
    // 호칭 — 서버가 받는 값만. 클라 칩이 서버 검사를 모두 통과하고, 서버가 받는데 클라에 없는 호칭도 없어야 한다.
    for (const term of row.addresses) if (!readFamilyAddress(term, id).ok) out.push(`${id} 호칭 ${term}`);
    for (const term of ["엄마", "아빠", "할머니", "할아버지"]) {
      const read = readFamilyAddress(term, id);
      const serverAccepts = read.ok && read.term !== undefined;
      if (serverAccepts !== row.addresses.includes(term)) out.push(`${id} 호칭 집합 ${term}`);
    }
    for (const level of DIFFICULTY_LEVELS) {
      const serverTags = [...challengePurposeTags(id, level)].sort();
      const clientTags = [...(row.purposes[level] ?? [])].sort();
      if (JSON.stringify(serverTags) !== JSON.stringify(clientTags)) out.push(`${id} ${level} 명목`);
    }
    // 서버 행의 purposes(전체 후보)는 난이도별 합집합과 같아야 한다.
    const union = new Set(DIFFICULTY_LEVELS.flatMap((l) => row.purposes[l] ?? []));
    if (JSON.stringify([...union].sort()) !== JSON.stringify([...s.purposes].sort())) out.push(`${id} 명목 합집합`);
    if (s.autoDemandWon !== undefined && c.kidnapAuto !== s.autoDemandWon) out.push(`${id} 자동 금액`);
  }
  if (c.min !== CHALLENGE_DEMAND_MIN_WON) out.push("금액 하한");
  if (c.max !== CHALLENGE_DEMAND_MAX_WON) out.push("금액 상한");
  if (c.voucherMax !== CHALLENGE_VOUCHER_DEMAND_MAX_WON) out.push("상품권 금액 상한");
  if (c.unit !== CHALLENGE_DEMAND_UNIT_WON) out.push("금액 단위");
  for (const man of c.chips) if (!isValidChallengeDemandWon(man * 10_000)) out.push(`금액 칩 ${man}`);
  if (JSON.stringify(c.autoByPurpose) !== JSON.stringify(AUTO_DEMAND_WON_BY_PURPOSE)) out.push("자동 금액 표");
  if (JSON.stringify(c.placeKinds) !== JSON.stringify([...CHALLENGE_PLACE_KINDS])) out.push("다니는 곳");
  return out;
}

test("[W6+c T1~T5] 클라 선택지 표 = 서버 표(대상 · 호칭 · 관계 · 난이도별 명목 · 금액 · 자동 금액 · 다니는 곳)", () => {
  assert.deepEqual(mismatches(loadClient(CLIENT_PATH)), []);
});

test("[W6+c T5] 시 · 도 선택지 17개 = 서버 PERSONA_REGION_POOL 이름(같은 순서)", () => {
  assert.deepEqual(loadRegions(), PERSONA_REGION_POOL.map((r) => r.name));
});

test("[W6+c T2] 명목 3 × 3 실제 계산값(손주 고급에는 송금이 없고 상품권뿐 — Q5 문면의 근거)", () => {
  const c = loadClient(CLIENT_PATH);
  assert.deepEqual(c.table["grandchild-impersonation"].purposes.advanced, ["voucher"]);
  assert.deepEqual(c.table["family-accident-deepvoice"].purposes.intermediate, ["settlement"]);
  assert.deepEqual(c.table["kidnapping-threat"].purposes.advanced, []);
});

test("[W6+c T8] 서버가 내는 맞춤 거부 사유 전수 = 클라 오류 표(빠진 사유 0 · 남는 사유 0)", () => {
  const server = readFileSync(join(__dirname, "..", "..", "..", "src", "challenge", "customization.ts"), "utf8");
  const reasons = new Set([...server.matchAll(/fail\("([a-z-]+)"\)/g)].map((m) => m[1]));
  // 같은 계열을 failed-precondition으로 내는 배정 단계 사유(variantAssignment) — 요청 검증 뒤 방어선이라 같은 줄을 쓴다.
  reasons.add("challenge-purpose-unavailable");
  const client = new Set(loadClient(CLIENT_PATH).errorReasons);
  assert.deepEqual([...reasons].filter((r) => !client.has(r)), [], "화면 표에 행이 없는 서버 사유");
  assert.deepEqual([...client].filter((r) => !reasons.has(r)), [], "서버가 내지 않는 사유가 화면 표에 있음");
  assert.ok(reasons.size >= 10, "사유 목록을 읽지 못했다");
});

test("[W6+c T7 · T6] 이름 검사는 기존 readNameValue를 쓰고 새 정규식이 없다 · 호칭은 서버 호칭 표와 같은 값", () => {
  const client = readFileSync(CLIENT_PATH, "utf8");
  const code = client.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.equal(/\/\^?\[[^\]]*가-힣/.test(code), false, "이름 정규식을 새로 적음");
  const page = readFileSync(join(ROOT, "src", "app", "challenge", "create", "page.tsx"), "utf8");
  assert.match(page, /readNameValue/);
  assert.match(page, /buildChallengeCustomRequest\(scenarioId, custom, customLevel, readNameValue\)/);
});

test("[W6+c Q1] 생성 응답에 확정 맞춤 요약(호칭 · 명목 · 금액 · 자동 표시)만 — 관계 · 아는 정보 값은 싣지 않는다", () => {
  const index = readFileSync(join(__dirname, "..", "..", "..", "src", "challenge", "index.ts"), "utf8").replace(/\r\n/g, "\n");
  const start = index.indexOf("linkExpiresAt: linkExpiresAt.toDate().toISOString(),");
  assert.ok(start > 0);
  const block = index.slice(start, start + 900);
  for (const key of ["familyAddress", "purposeTag", "demandWon", "autoFilled"]) assert.match(block, new RegExp(key));
  assert.equal(/knownInfo|recipientName|relation\b/.test(block), false, "응답에 아는 정보 · 관계 값을 실었다");
  const types = readFileSync(join(__dirname, "..", "..", "..", "src", "challenge", "types.ts"), "utf8");
  assert.match(types, /challengeCustom\?: Pick<ChallengeCustom, "familyAddress" \| "purposeTag" \| "demandWon" \| "autoFilled">/);
  const clientTypes = readFileSync(join(ROOT, "src", "lib", "api", "types.ts"), "utf8");
  assert.match(clientTypes, /challengeCustom\?: \{[\s\S]*?autoFilled/);
});

test("[W6+c 역검증] 클라 표 한 행을 바꾼 사본은 대조에서 실패한다(T1 · T2 · T5)", () => {
  const dir = mkdtempSync(join(tmpdir(), "w6c-"));
  const original = readFileSync(CLIENT_PATH, "utf8");
  const mutate = (from: string, to: string): Client => {
    assert.ok(original.includes(from), `사본 변경 대상이 없다: ${from}`);
    const file = join(dir, `m${Math.abs(from.length * 31 + to.length)}.ts`);
    writeFileSync(file, original.replace(from, to));
    return loadClient(file);
  };
  // T2 — 가족 사고 고급에서 수리비를 뺀다.
  assert.notDeepEqual(mismatches(mutate('advanced: ["settlement", "repair"]', 'advanced: ["settlement"]')), []);
  // T2 — 손주 고급을 송금으로 잘못 적는다.
  assert.notDeepEqual(mismatches(mutate('advanced: ["voucher"]', 'advanced: ["money"]')), []);
  // T1 — 호칭 하나를 바꾼다.
  assert.notDeepEqual(mismatches(mutate('addresses: ["할머니", "할아버지"]', 'addresses: ["할머니"]')), []);
  // T5 — 다니는 곳 하나를 뺀다.
  assert.notDeepEqual(mismatches(mutate('"군부대", "기타"]', '"기타"]')), []);
  // T3 — 칩 값이 서버 단위에 안 맞는다.
  assert.notDeepEqual(mismatches(mutate("[30, 50, 100, 200, 300]", "[30, 55, 100, 200, 300]")), []);
});
