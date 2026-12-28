import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import {
  SCAMMER_HANGUP_ACCEPTED_GUIDANCE,
  SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE,
  SCAMMER_HANGUP_DECISION_PENDING_GUIDANCE,
  SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE,
  SCAMMER_HANGUP_DECLINED_GUIDANCE,
  SCAMMER_HANGUP_FAILURE_INSTRUCTION,
  SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE,
  SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE,
  scammerHangupGuidance,
} from "../guidance";
import { SCAMMER_HANGUP_RULES } from "../decide";

// T192 C1 · G516 — 서버 소유 문면 4개(Architecture.md §79.5 정본)는 상수 1곳 · 클라 한국어 저작 0(G386 계승) ·
// 횟수 · 턴 번호 0(F11/G130).
const FUNCTIONS_SRC = path.resolve(__dirname, "../../../src");
const ROOT_SRC = path.resolve(__dirname, "../../../../src");

/** §79.5 정본 원문 — 바이트 그대로 대조한다. */
const CANON: ReadonlyArray<readonly [string, string]> = [
  [
    "승인",
    "(통화가 곧 끊긴다. 작별 인사를 아직 하지 않았다면 네 인물 말투 그대로 상황에 맞는 짧은 마무리 한마디만 하고 더는 말하지 마라. 마무리 한마디는 통화를 끝내는 말이 드러나는 완결된 한 문장으로 한다(예: 남은 절차 · 비밀 당부 · 경고 중 하나와 끝인사). '기록했습니다', '알겠습니다'처럼 앞 말에 대한 짧은 대답만으로 끝내지 않는다. 이미 했다면 아무 말도 하지 마라.)",
  ],
  ["거절(공통)", "(아직 통화를 끝낼 때가 아니다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)"],
  [
    "거절(blocked_transfer)",
    "(확인 부서로 통화를 넘기기 전에는 끝낼 수 없다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)",
  ],
  ["실패(콜러블 미도달)", "(지금은 통화를 끝낼 수 없다. 끝내겠다는 말을 하지 말고 하던 이야기를 그대로 이어가라.)"],
];
const CONSTANTS = [
  SCAMMER_HANGUP_ACCEPTED_GUIDANCE,
  SCAMMER_HANGUP_DECLINED_GUIDANCE,
  SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE,
  SCAMMER_HANGUP_FAILURE_INSTRUCTION,
];

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "node_modules" || name === "__tests__") continue;
      out.push(...listTsFiles(full));
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

function filesContaining(files: readonly string[], needle: string): string[] {
  return files.filter((file) => readFileSync(file, "utf8").includes(needle));
}

test("[G516] 상수 4개가 §79.5 정본과 바이트 동일하다", () => {
  CONSTANTS.forEach((value, i) => assert.equal(value, CANON[i]![1], CANON[i]![0]));
});

test("[G516] 문면에 숫자 0(F11/G130 — 횟수 · 턴 번호를 모델에게 주지 않는다)", () => {
  // P1 M1 — 4-c 문면도 같은 규칙(정본 4개 대조 목록과는 따로 본다).
  for (const value of [...CONSTANTS, SCAMMER_HANGUP_DECISION_PENDING_GUIDANCE, SCAMMER_HANGUP_SHORTFALL_PENDING_GUIDANCE]) assert.doesNotMatch(value, /[0-9０-９]/);
});

test("[G516] 판정 status 전수 → 문면 매핑(승인 2 · 전환 전 1 · 나머지 공통 거절)", () => {
  for (const rule of SCAMMER_HANGUP_RULES) {
    const expected = rule.hangup
      ? SCAMMER_HANGUP_ACCEPTED_GUIDANCE
      : rule.status === "blocked_transfer"
        ? SCAMMER_HANGUP_BLOCKED_TRANSFER_GUIDANCE
        : rule.status === "blocked_follow_up" // §132.13 — 4-b행 = 후속 단계 문면
          ? SCAMMER_HANGUP_FOLLOW_UP_PENDING_GUIDANCE
          : rule.status === "blocked_decision" // P1 M1 — 4-c행 = 결정 화면 전 문면
            ? SCAMMER_HANGUP_DECISION_PENDING_GUIDANCE
            : rule.status === "blocked_screen" // 2026-12-04 X2 — 4-d행 = 화면 진행 중 문면
              ? SCAMMER_HANGUP_SCREEN_IN_PROGRESS_GUIDANCE
              : SCAMMER_HANGUP_DECLINED_GUIDANCE;
    assert.equal(scammerHangupGuidance(rule.status), expected, rule.status);
  }
});

test("[G516] 각 문면은 functions/src에서 guidance.ts 1곳에만 있고 클라 src/에는 0곳이다", () => {
  const serverFiles = listTsFiles(FUNCTIONS_SRC);
  const clientFiles = listTsFiles(ROOT_SRC);
  assert.ok(serverFiles.length > 50, `functions/src 스캔 대상이 ${serverFiles.length}건 — 경로가 깨졌다`);
  assert.ok(clientFiles.length > 50, `src/ 스캔 대상이 ${clientFiles.length}건 — 경로가 깨졌다`);
  for (const [label, text] of CANON) {
    const server = filesContaining(serverFiles, text).map((f) => path.relative(FUNCTIONS_SRC, f).split(path.sep).join("/"));
    assert.deepEqual(server, ["scammerHangup/guidance.ts"], `${label}: 서버 원천이 1곳이 아니다`);
    assert.deepEqual(filesContaining(clientFiles, text), [], `${label}: 클라가 모델 대면 문면을 저작했다(G386)`);
  }
});

test("[G516 역검증] 스캔 함수는 문면을 품은 파일을 실제로 찾는다", () => {
  const guidanceFile = path.join(FUNCTIONS_SRC, "scammerHangup/guidance.ts");
  assert.deepEqual(filesContaining([guidanceFile], CANON[0]![1]), [guidanceFile]);
  assert.deepEqual(filesContaining([guidanceFile], CANON[0]![1] + "X"), []);
});
