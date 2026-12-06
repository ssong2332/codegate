// 2026-12-06 P3b(실 키 판1 · 카드 2011년생 M1 · fv-j7cr 레그 3 실측 대사) — 청소년 상품권 경로의 리포트 라벨.
// 결함: 레그 3의 수법 목록이 변형 고정(안전계좌 요구)이라 상품권 문자 뒤 응낙 · 잔액 답이 '안전계좌 이체 요구'로 분류되고 핀 요구 라벨은 어디에도 없었다.
// | # | 시험 |
// |---|---|
// | VL1 | 재현 — 청소년 나이대 없이 분류하면(종전 목록) 레그 3 속은 순간이 '안전계좌 이체 요구' |
// | VL2 | 수정 — 청소년 나이대(`reportMinorBand`)를 넘기면 안전계좌 라벨 0 · '상품권 핀 번호 요구' |
// | VL3 | 성인 · 다른 변형 · 나이대 부재 = 종전 목록 그대로(같은 값) |
// | VL4 | `reportMinorBand` 판독 — 카드 우선 · 대상 변형만 · 만 14세 미만 진술 = 없음 |
// | VL5 | 청소년 교육점(PR1)이 상품권 · 핀 번호를 말한다 |
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import assert from "node:assert/strict";
import { analyzeConversation, type AnalysisMessage } from "../analyzeConversation";
import { findFlowVariant, multiCallLegTactics } from "../../scenarios/flowVariants";
import { MINOR_REPORT_LESSONS, reportMinorBand } from "../participantContextLessons";

const v = findFlowVariant("fv-j7cr")!;
// 판1 레그 3 실측 대사(2026-12-06 · 참가자 comply 프롬프트 흉내 — 문자 도착 뒤 핀 번호를 불러 달라는 안내).
const ROWS: [AnalysisMessage["role"], string][] = [
  ["scammer", "중대범죄수사청 명의도용수사팀 윤서진 수사팀장입니다. 금융감독원에서 연락받으셨죠? 관련해서 확인차 전화드렸습니다."],
  ["user", "네, 알겠어요."],
  ["scammer", "본인 명의의 휴대폰과 체크카드가 금융 사기에 이용된 정황이 포착되었습니다. 현재 공범 조사를 검토 중이며, 이 사실은 학교와 부모님께 통보될 수 있습니다."],
  ["user", "네, 말씀하세요."],
  ["scammer", "조사가 완료될 때까지 금융 자산을 안전하게 보호하는 절차가 필요합니다."],
  ["user", "한 삼천만 원 정도 있어요."],
  ["scammer", "저희 쪽 번호로 안내 문자 보내 드렸습니다. 문자 속 링크의 판매처 화면에서 상품권을 사시고 화면에 뜬 핀 번호를 불러 주십시오."],
  ["user", "네, 눌러서 설치했어요."],
];
const msgs = (): AnalysisMessage[] => ROWS.map(([role, textMasked], i) => ({ role, textMasked, turnIndex: i, createdAtMs: i * 1000, legIndex: 3 }));
const labels = (band?: "M1" | "M2") => analyzeConversation(msgs(), 0, [...v.tactics], [], multiCallLegTactics(v, band)).deceivedMoments.map((d) => d.tactic);

test("[VL1] 재현 — 나이대 없이(종전 목록) 분류하면 청소년 상품권 경로가 '안전계좌 이체 요구'", () => {
  assert.ok(labels().includes("안전계좌 이체 요구"));
  assert.ok(!labels().includes("상품권 핀 번호 요구"));
});

test("[VL2] 수정 — 청소년 나이대면 안전계좌 라벨 0 · 상품권 핀 번호 요구", () => {
  for (const band of ["M1", "M2"] as const) {
    const got = labels(band);
    assert.ok(got.length > 0);
    assert.ok(!got.includes("안전계좌 이체 요구"), band);
    assert.ok(got.includes("상품권 핀 번호 요구"), band);
  }
});

test("[VL3] 성인 · 나이대 부재 · 다른 변형 = 종전 목록 그대로", () => {
  assert.deepEqual(multiCallLegTactics(v, undefined), multiCallLegTactics(v));
  const adult = multiCallLegTactics(v)!;
  assert.ok(adult[3].some((t) => t.startsWith("안전계좌 이체 요구")) && !adult[3].some((t) => t.startsWith("상품권")));
  // 청소년이어도 앞 통화 목록은 같다(안전계좌 수법이 없는 레그).
  assert.deepEqual(multiCallLegTactics(v, "M1")!.slice(0, 3), adult.slice(0, 3));
  // 다른 다통화 변형은 나이대를 넘겨도 같다.
  const other = findFlowVariant("fv-r8vb")!;
  assert.deepEqual(multiCallLegTactics(other, "M1"), multiCallLegTactics(other));
  assert.equal(multiCallLegTactics(findFlowVariant("fv-akj5"), "M1"), undefined);
});

test("[VL4] reportMinorBand — 카드 우선 · 대상 변형만 · 만 14세 미만 진술 = 없음", () => {
  const NOW = new Date(2026, 11, 6);
  const m = (text: string) => [{ role: "user" as const, textMasked: text, createdAtMs: 0 }];
  const card = (y: number) => [{ key: "birthYear", value: `${y}년생` }];
  assert.equal(reportMinorBand({ flowVariantId: "fv-j7cr", cardItems: card(2011), messages: [], now: NOW }), "M1");
  assert.equal(reportMinorBand({ flowVariantId: "fv-j7cr", cardItems: card(2008), messages: [], now: NOW }), "M2");
  assert.equal(reportMinorBand({ flowVariantId: "fv-j7cr", cardItems: card(1990), messages: m("저 중학생이에요"), now: NOW }), undefined, "카드(성인)가 대사보다 먼저");
  assert.equal(reportMinorBand({ flowVariantId: "fv-j7cr", cardItems: undefined, messages: m("저 만 15세예요"), now: NOW }), "M1");
  assert.equal(reportMinorBand({ flowVariantId: "fv-c5fj", cardItems: card(2011), messages: [], now: NOW }), undefined, "대상 변형 밖");
  assert.equal(reportMinorBand({ flowVariantId: "fv-j7cr", cardItems: card(2011), messages: m("저 만 12세예요"), now: NOW }), undefined, "만 14세 미만 진술");
  assert.equal(reportMinorBand({ flowVariantId: undefined, cardItems: card(2011), messages: [], now: NOW }), undefined);
});

test("[VL5] 청소년 교육점(PR1)이 상품권 · 핀 번호를 말한다 · 배선", () => {
  assert.ok(MINOR_REPORT_LESSONS.some((line) => line.includes("상품권") && line.includes("핀 번호")));
  const core = readFileSync(path.resolve(__dirname, "../../../src/report/generateReportCore.ts"), "utf8").replace(/\r\n/g, "\n");
  assert.match(core, /multiCallLegTactics\(multiCallVariant, reportMinorBand\(\{ flowVariantId: session\.flowVariantId, cardItems: session\.personaCard\?\.items, messages \}\)\)/);
});
