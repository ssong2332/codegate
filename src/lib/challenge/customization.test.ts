// W6+c — 지인에게 보내기 '통화 내용 맞추기' 클라 판정(docs/ux/challenge-custom-create.md 4 · 6 · 8 · 9 · 12절 T3 · T6 · T9 ~ T12 · Q2 · Q5).
// 서버 표와의 대조(T1 · T2 · T4 · T5 · T8)는 `functions/src/challenge/__tests__/challengeCustomClient.test.ts`.
// 실행: `npm test`(node --experimental-strip-types — 런타임 import 없는 순수 모듈).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CHALLENGE_CUSTOM_TABLE,
  CUSTOM_COMMON_ERROR_LINE,
  CUSTOM_DRAFT_KEY,
  DEMAND_CHIP_MAN,
  DEMAND_INPUT_ERROR_LINE,
  EMPTY_CUSTOM_FORM,
  autoDemandPreview,
  buildChallengeCustomRequest,
  clearDraft,
  customBlocksSubmit,
  customErrorFor,
  customRowFor,
  formProblems,
  isValidDemandWon,
  knownInfoSummary,
  loadDraft,
  parseDemandMan,
  purposeUnavailableLine,
  reconcileForm,
  saveDraft,
  shareConfirmLine,
  type CustomForm,
} from "./customization.ts";
import { FAMILY_ADDRESS_OPTIONS } from "../familyAddress.ts";
import { PERSONA_REGION_OPTIONS, readNameValue } from "../personacard/personaCardInput.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FAMILY = "family-accident-deepvoice";
const GRAND = "grandchild-impersonation";
const KIDNAP = "kidnapping-threat";
const form = (patch: Partial<CustomForm> = {}): CustomForm => ({ ...EMPTY_CUSTOM_FORM, ...patch });
const row = (id: string) => customRowFor(id)!;

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

test("[T3] 금액 칩 5개는 서버 규칙(30만 ~ 300만 · 10만 단위)을 모두 통과하고 직접 입력은 같은 규칙으로 읽는다(M5 · M6)", () => {
  for (const man of DEMAND_CHIP_MAN) assert.equal(isValidDemandWon(man * 10_000), true, `${man}만`);
  assert.equal(parseDemandMan("150"), 1_500_000);
  assert.equal(parseDemandMan("1,5 0"), 1_500_000, "쉼표 · 공백은 지운다");
  for (const bad of ["", "20", "310", "35", "0", "abc", "99999", "1500000"]) assert.equal(parseDemandMan(bad), null, `'${bad}'`);
});

test("[T6] 호칭 칩 = 기존 자가 호칭 표(FAMILY_ADDRESS_OPTIONS)와 같은 값 · 납치 호칭 칸 0", () => {
  assert.deepEqual(row(FAMILY).addresses, FAMILY_ADDRESS_OPTIONS[FAMILY]);
  assert.deepEqual(row(GRAND).addresses, FAMILY_ADDRESS_OPTIONS[GRAND]);
  assert.deepEqual(row(KIDNAP).addresses, []);
  assert.equal(customRowFor("card-company-impersonation"), undefined, "대상 밖 = 묶음 0");
  assert.equal(customRowFor("constructor"), undefined, "프로토타입 키는 대상 밖");
});

test("[T9 B1~B5 · Q2] 요청 조립 — 빈 키 · autoFilled · 표 밖 키 0 · 납치는 금액이 자동이어도 {} 를 보낸다", () => {
  assert.equal(buildChallengeCustomRequest("card-company-impersonation", form(), "intermediate", readNameValue), undefined, "B1");
  assert.deepEqual(buildChallengeCustomRequest(FAMILY, form({ address: "엄마" }), "intermediate", readNameValue), { familyAddress: "엄마" }, "호칭만 = 나머지 부재");
  assert.deepEqual(buildChallengeCustomRequest(KIDNAP, form(), "intermediate", readNameValue), {}, "B5 · Q2");
  assert.deepEqual(buildChallengeCustomRequest(KIDNAP, form({ demand: 30 }), "advanced", readNameValue), { demandWon: 300_000 });
  const full = buildChallengeCustomRequest(
    FAMILY,
    form({ address: "아빠", relation: "daughter", purposeTag: "repair", demand: "custom", demandInput: "150", recipientName: " 김  영희 ", region: "경기도", placeKind: "학원" }),
    "advanced",
    readNameValue,
  )!;
  assert.deepEqual(full, {
    familyAddress: "아빠",
    relation: "daughter",
    purposeTag: "repair",
    demandWon: 1_500_000,
    knownInfo: { recipientName: "김 영희", region: "경기도", placeKind: "학원" },
  });
  assert.equal("autoFilled" in full, false);
  // 지금 난이도에 없는 명목 · 대상 밖 호칭 · 납치의 호칭 · 아는 정보는 싣지 않는다(표 밖 키 0).
  assert.deepEqual(buildChallengeCustomRequest(FAMILY, form({ address: "엄마", purposeTag: "repair" }), "intermediate", readNameValue), { familyAddress: "엄마" }, "P3 절대 싣지 않음");
  assert.deepEqual(buildChallengeCustomRequest(GRAND, form({ address: "엄마" as never }), "advanced", readNameValue), {});
  assert.deepEqual(buildChallengeCustomRequest(KIDNAP, form({ address: "엄마", relation: "son", recipientName: "김영희", region: "경기도" }), "advanced", readNameValue), {});
  // 잘못된 직접 입력은 싣지 않는다.
  assert.deepEqual(buildChallengeCustomRequest(GRAND, form({ address: "할머니", demand: "custom", demandInput: "35" }), "advanced", readNameValue), { familyAddress: "할머니" });
});

test("[B2 · B3 · M6 · K4] 만들기 버튼이 꺼지는 조건 — 호칭 없음 · 금액 직접 입력 오류 · 이름 규칙 밖", () => {
  assert.equal(customBlocksSubmit(form(), row(FAMILY), readNameValue, "advanced"), true, "H1");
  assert.equal(customBlocksSubmit(form({ address: "엄마" }), row(FAMILY), readNameValue, "advanced"), false);
  assert.equal(customBlocksSubmit(form({ address: "엄마", demand: "custom", demandInput: "" }), row(FAMILY), readNameValue, "advanced"), true, "빈 값");
  assert.equal(customBlocksSubmit(form({ address: "엄마", demand: "custom", demandInput: "35" }), row(FAMILY), readNameValue, "advanced"), true);
  assert.equal(customBlocksSubmit(form({ address: "엄마", recipientName: "kim1" }), row(FAMILY), readNameValue, "advanced"), true, "K4 숫자");
  assert.equal(customBlocksSubmit(form({ address: "엄마", recipientName: "김" }), row(FAMILY), readNameValue, "advanced"), true, "K4 길이");
  assert.equal(customBlocksSubmit(form({ address: "엄마", recipientName: "김영희" }), row(FAMILY), readNameValue, "advanced"), false, "K3");
  assert.equal(customBlocksSubmit(form(), row(KIDNAP), readNameValue, "advanced"), false, "납치는 호칭 필수 아님");
  assert.deepEqual(formProblems(form({ demand: "custom", demandInput: "35" }), row(KIDNAP), readNameValue, "advanced"), { demand: true, name: false });
});

test("[P5] 복원한 명목이 지금 난이도에 없으면 자동으로 돌리고 알린다 · 있으면 그대로", () => {
  const stale = form({ purposeTag: "repair" });
  const back = reconcileForm(stale, row(FAMILY), "intermediate");
  assert.equal(back.form.purposeTag, null);
  assert.equal(back.purposeReset, true);
  assert.equal(reconcileForm(stale, row(FAMILY), "advanced").purposeReset, false);
});

test("[Q5 P3] 비활성 칩 아래 글은 표에서 읽는다 — 손주 고급엔 송금이 없어 '초급 · 중급에서만'", () => {
  assert.equal(purposeUnavailableLine(row(FAMILY), "repair"), "고급에서만 있어요");
  assert.equal(purposeUnavailableLine(row(GRAND), "money"), "초급 · 중급에서만 있어요");
  assert.equal(purposeUnavailableLine(row(GRAND), "voucher"), "고급에서만 있어요");
  assert.equal(purposeUnavailableLine(row(FAMILY), "settlement"), "", "모든 난이도에 있는 명목은 글 없음");
});

test("[M2 · M2b · M2c] 자동 금액 미리보기", () => {
  assert.equal(autoDemandPreview(FAMILY, "settlement"), "자동: 300만 원");
  assert.equal(autoDemandPreview(FAMILY, "repair"), "자동: 50만 원");
  assert.equal(autoDemandPreview(GRAND, null), "자동: 상황에 맞춰 정해져요(50만 ~ 300만 원)");
  assert.equal(autoDemandPreview(KIDNAP, null), "자동: 50만 원");
});

test("[K8 · K9] 아는 정보 머리줄 — 값이 있으면 요약 · 없으면 모름(자동)", () => {
  assert.equal(knownInfoSummary(form(), readNameValue), "사기범이 아는 것 — 모름(자동)");
  assert.equal(knownInfoSummary(form({ recipientName: "김영희", region: "경기도", placeKind: "회사" }), readNameValue), "사기범이 아는 것 — 김영희 · 경기도 · 회사");
});

test("[E1~E7] 서버 사유 → 칸 · 문면(6절) · 표 밖 사유는 null(종전 분기로)", () => {
  assert.equal(customErrorFor("family-address-required")?.slot, "address");
  assert.equal(customErrorFor("challenge-relation-invalid")?.slot, "relation");
  assert.equal(customErrorFor("challenge-purpose-unavailable")?.slot, "purpose");
  assert.equal(customErrorFor("challenge-demand-invalid")?.line, DEMAND_INPUT_ERROR_LINE);
  assert.equal(customErrorFor("challenge-known-info-invalid")?.slot, "name");
  assert.equal(customErrorFor("challenge-custom-invalid")?.line, CUSTOM_COMMON_ERROR_LINE);
  assert.equal(customErrorFor("escalation_not_supported"), null);
  assert.equal(customErrorFor(null), null);
  assert.equal(customErrorFor("constructor"), null);
});

test("[T10 S1~S5] 녹음 왕복 복원 — 저장 · 복원 · 다른 시나리오 · 깨진 JSON · 표 밖 값 · 성공 때 지움", () => {
  const regions = PERSONA_REGION_OPTIONS;
  const keys = ["name", "birthYear"];
  const st = fakeStorage();
  const custom = form({ address: "엄마", purposeTag: "repair", demand: 50, knownOpen: true, recipientName: "김영희", region: "경기도", placeKind: "회사" });
  saveDraft(st, FAMILY, "advanced", { displayName: "민수", persona: { name: "홍길동", birthYear: "1980" }, custom });
  const got = loadDraft(st, FAMILY, regions, keys)!;
  assert.equal(got.displayName, "민수");
  assert.deepEqual(got.persona, { name: "홍길동", birthYear: "1980" });
  assert.deepEqual(got.custom, { ...custom, knownOpen: false }, "S2 · F3 복원하면 아는 정보는 접힘");
  // S3 — 다른 시나리오면 지우고 빈 폼.
  assert.equal(loadDraft(st, GRAND, regions, keys), null);
  assert.equal(st.m.has(CUSTOM_DRAFT_KEY), false);
  // S4 — 깨진 JSON.
  st.setItem(CUSTOM_DRAFT_KEY, "{not json");
  assert.equal(loadDraft(st, FAMILY, regions, keys), null);
  assert.equal(st.m.has(CUSTOM_DRAFT_KEY), false);
  // S4 — 표 밖 값은 그 칸만 버리고 나머지는 복원.
  st.setItem(
    CUSTOM_DRAFT_KEY,
    JSON.stringify({
      scenarioId: FAMILY,
      difficultyLevel: "advanced",
      values: { displayName: "민수", custom: { address: "할머니", relation: "son", purposeTag: "money", demand: 77, region: "달나라", placeKind: "우주" } },
    }),
  );
  const partial = loadDraft(st, FAMILY, regions, keys)!;
  assert.equal(partial.displayName, "민수");
  assert.equal(partial.custom.address, null, "다른 시나리오 호칭");
  assert.equal(partial.custom.relation, "son", "표 안 값은 남는다");
  assert.equal(partial.custom.purposeTag, null);
  assert.equal(partial.custom.demand, "auto");
  assert.equal(partial.custom.region, "");
  assert.equal(partial.custom.placeKind, null);
  // S5 — 성공 때 지운다 · 저장 실패는 조용히 넘긴다(S1).
  saveDraft(st, FAMILY, null, { displayName: "민수", persona: {}, custom });
  clearDraft(st);
  assert.equal(st.m.has(CUSTOM_DRAFT_KEY), false);
  const broken = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("x"); } };
  assert.doesNotThrow(() => saveDraft(broken, FAMILY, null, { displayName: "", persona: {}, custom }));
  assert.doesNotThrow(() => clearDraft(broken));
  assert.equal(loadDraft(null, FAMILY, regions, keys), null);
});

test("[C1~C7] 공유 화면 확인 1줄 — 자동 값도 실제 값으로 · 아는 정보는 종류만 · 대상 밖은 줄 없음", () => {
  assert.equal(
    shareConfirmLine(FAMILY, { familyAddress: "엄마", purposeTag: "settlement", demandWon: 3_000_000, autoFilled: ["relation"] }, null),
    "받는 분을 '엄마'로 부르고, 교통사고 합의금으로 300만 원을 요구해요.",
    "C2",
  );
  assert.equal(
    shareConfirmLine(FAMILY, { familyAddress: "아빠", purposeTag: "repair", demandWon: 500_000, autoFilled: ["purposeTag", "demandWon"] }, null),
    "받는 분을 '아빠'로 부르고, 물건 파손 수리비로 50만 원을 요구해요(자동).",
    "C3 Q1 (a)",
  );
  assert.equal(
    shareConfirmLine(GRAND, { familyAddress: "할머니", purposeTag: "money", demandWon: 500_000, autoFilled: [] }, { recipientName: true, region: true, placeKind: false }),
    "받는 분을 '할머니'로 부르고, 급한 사정(송금)으로 50만 원을 요구해요. 사기범은 받는 분 이름 · 사는 곳을 알고 있어요.",
    "C4 값은 다시 보이지 않고 종류만",
  );
  assert.equal(shareConfirmLine(KIDNAP, { demandWon: 500_000, autoFilled: ["demandWon"] }, null), "금액은 자동으로 50만 원이에요.", "C5");
  assert.equal(shareConfirmLine(KIDNAP, { demandWon: 3_000_000, autoFilled: [] }, null), "300만 원을 요구해요.", "C5");
  assert.equal(shareConfirmLine("card-company-impersonation", undefined, null), null, "C6");
  assert.equal(shareConfirmLine(FAMILY, undefined, null), null, "옛 서버 = 응답 필드 부재 = 줄 없음(종전)");
});

test("[T11] 비공개 — 받는 사람 화면(링크 랜딩 · 동의 · 통화) · 결과 화면 소스에 맞춤 값 읽기 0", () => {
  const files = [
    "src/app/challenge/join/page.tsx",
    "src/app/challenge/results/page.tsx",
    "src/lib/challenge/landingView.ts",
    "src/lib/challenge/mapChallengeItems.ts",
    "src/lib/challenge/fetchChallenges.ts",
  ];
  for (const f of files) {
    let text: string;
    try {
      text = readFileSync(join(ROOT, f), "utf8");
    } catch {
      continue; // 파일이 없으면 읽을 수도 없다.
    }
    assert.equal(/challengeCustom|customization/.test(text), false, `${f}에서 맞춤 값을 읽는다`);
  }
  // 이 묶음은 만들기 화면에서만 쓴다(다른 화면이 컴포넌트를 불러오지 않는다).
  for (const f of ["src/app/challenge/join/page.tsx", "src/app/scenarios/difficulty/page.tsx"]) {
    try {
      assert.equal(/ChallengeCustomFields/.test(readFileSync(join(ROOT, f), "utf8")), false, `${f}`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
});

test("[T12 배선] 만들기 화면 — 맞춤 거부 분기는 받는 분 카드 분기 뒤 · 다른 failed-precondition 분기 앞 · 요청에 싣는 한 곳 · 성공 때 저장값 지움", () => {
  const page = readFileSync(join(ROOT, "src/app/challenge/create/page.tsx"), "utf8").replace(/\r\n/g, "\n");
  const persona = page.indexOf("if (personaLine) {");
  const custom = page.indexOf("} else if (customError) {");
  const cap = page.indexOf('code === "functions/resource-exhausted"');
  const pre = page.indexOf('code === "functions/failed-precondition" && reason === "escalation_not_supported"');
  assert.ok(persona > 0 && custom > persona && cap > custom && pre > custom, "분기 순서");
  assert.match(page, /\.\.\.\(challengeCustom \? \{ challengeCustom \} : \{\}\)/);
  assert.match(page, /clearDraft\(window\.sessionStorage\)/);
  assert.match(page, /buildChallengeCustomRequest\(scenarioId, custom, customLevel, readNameValue\)/);
  assert.match(page, /disabled=\{[^}]*customBlocked\}/);
  // H1 안내 줄 · 호칭이 없으면 버튼이 꺼진다는 점이 화면에 문면으로 있다.
  assert.match(page, /받는 분을 부를 호칭을 골라 주세요\./);
  // 표를 화면 코드에 따로 적지 않는다.
  assert.equal(/"settlement"|"voucher"/.test(page), false);
  assert.equal(Object.keys(CHALLENGE_CUSTOM_TABLE).length, 3);
});

test("[VM1] 상품권 난이도(손주 고급)는 100만 원까지 — 넘는 칩 · 직접 입력은 만들기를 막고, 다른 난이도는 300만 원까지", () => {
  const f = (patch: Partial<CustomForm>) => form({ address: "할머니", ...patch });
  assert.equal(customBlocksSubmit(f({ demand: 100 }), row(GRAND), readNameValue, "advanced"), false);
  assert.equal(customBlocksSubmit(f({ demand: 200 }), row(GRAND), readNameValue, "advanced"), true);
  assert.equal(customBlocksSubmit(f({ demand: "custom", demandInput: "110" }), row(GRAND), readNameValue, "advanced"), true);
  assert.equal(customBlocksSubmit(f({ demand: 300 }), row(GRAND), readNameValue, "intermediate"), false);
});
