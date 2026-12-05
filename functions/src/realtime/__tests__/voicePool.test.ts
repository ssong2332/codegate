// T-VOICE1 — 사용자 승인 판정표(2026-12-01): 시나리오 × 성별 → 후보 칸 · 다통화 비중복 · 금지 목록 · 말 속도 1.0.
import assert from "node:assert/strict";
import test from "node:test";
import { pickGeminiVoiceName, pickLegVoiceName } from "../geminiProvider";
import { legVoiceSlot, resolveSessionCallLeg } from "../../callLegs/legPlan";
import { FLOW_VARIANTS } from "../../scenarios/flowVariants";
import { SCENARIO_SPEAKER_GENDER } from "../scenarioVoice";
import { speechRate, SPEECH_RATE_BY_SCENARIO } from "../../voice/speechTts";

const A = ["Alnilam", "Orus", "Charon"];
const B = ["Algieba", "Iapetus", "Schedar", "Sadaltager"];
const C = ["Algenib", "Orus", "Charon"];
const MALE_TABLE: Record<string, string[]> = {
  "institutional-impersonation": A, "prosecution-cooperation-call": A,
  "bank-security-verify-scam": B, "asset-protection-notice-call": B,
  "kidnapping-threat": C, "reputation-blackmail-scam": C,
};
const F1 = ["Despina", "Erinome", "Gacrux", "Kore"];
const F2 = ["Erinome", "Gacrux", "Vindemiatrix", "Sulafat"];
const F3 = ["Aoede", "Callirrhoe", "Sulafat", "Achernar"];
const FEMALE_TABLE: Record<string, string[]> = {
  "loan-refinance-scam": F1, "card-company-impersonation": F1, "card-delivery-call": F1,
  "tax-refund-scam": F2, "messenger-subsidy-smishing-sms": F2,
  "courier-customs-scam": F3,
};
const MALE_UNION = [...new Set([...A, ...B, ...C])];
const FEMALE_UNION = [...new Set([...F1, ...F2, ...F3])];
const FORBIDDEN = ["Puck", "Fenrir", "Sadachbia", "Autonoe", "Laomedeia", "Leda", "Zephyr", "Pulcherrima"];
const sids = Array.from({ length: 300 }, (_, i) => `vp-${i}`);

test("[VP1] 남자 표 — 행마다 1번째 통화는 칸 후보 안에서만 · 칸 후보가 모두 나온다", () => {
  for (const [id, cell] of Object.entries(MALE_TABLE)) {
    assert.equal(SCENARIO_SPEAKER_GENDER[id], "male", id);
    const seen = new Set(sids.map((s) => pickGeminiVoiceName(id, s)));
    assert.deepEqual([...seen].sort(), [...cell].sort(), id);
  }
});

test("[VP2] 여자 표 — 행마다 1번째 통화는 칸 후보 안에서만 · 칸 후보가 모두 나온다", () => {
  for (const [id, cell] of Object.entries(FEMALE_TABLE)) {
    assert.equal(SCENARIO_SPEAKER_GENDER[id], "female", id);
    const seen = new Set(sids.map((s) => pickGeminiVoiceName(id, s)));
    assert.deepEqual([...seen].sort(), [...cell].sort(), id);
  }
});

test("[VP3] 표에 없는 화자 = 그 성별 합집합(남 8 · 여 9) — 시나리오가 표 밖이어도 성별을 따른다", () => {
  assert.equal(MALE_UNION.length, 8);
  assert.equal(FEMALE_UNION.length, 9);
  const male = new Set(sids.map((s) => pickGeminiVoiceName("messenger-child-impersonation-kakao", s, "male")));
  const female = new Set(sids.map((s) => pickGeminiVoiceName("messenger-child-impersonation-kakao", s, "female")));
  assert.deepEqual([...male].sort(), [...MALE_UNION].sort());
  assert.deepEqual([...female].sort(), [...FEMALE_UNION].sort());
  // 카드사(여성 표) 시나리오의 남성 화자(예: 감독기관)도 남성 합집합이다.
  const maleInFemaleScenario = new Set(sids.map((s) => pickGeminiVoiceName("card-company-impersonation", s, "male")));
  assert.deepEqual([...maleInFemaleScenario].sort(), [...MALE_UNION].sort());
});

test("[VP4] 같은 sessionId는 항상 같은 목소리(재연결 · Strict Mode 이중 mount)", () => {
  for (const id of Object.keys({ ...MALE_TABLE, ...FEMALE_TABLE })) {
    assert.equal(pickGeminiVoiceName(id, "same-sid"), pickGeminiVoiceName(id, "same-sid"), id);
  }
  assert.equal(pickLegVoiceName("card-company-impersonation", "s", "female", 1), pickLegVoiceName("card-company-impersonation", "s", "female", 1));
});

test("[VP5] 금지 목록 8종은 어떤 경로로도 나오지 않는다", () => {
  const all = new Set<string>();
  for (const s of sids) {
    for (const id of Object.keys(SCENARIO_SPEAKER_GENDER)) {
      all.add(pickGeminiVoiceName(id, s));
      for (const g of ["male", "female"] as const) for (let slot = 0; slot < 12; slot++) all.add(pickLegVoiceName(id, s, g, slot));
    }
  }
  for (const f of FORBIDDEN) assert.ok(!all.has(f), `${f} 이(가) 나왔다`);
});

test("[VP6] 다통화 — 같은 칸에서 slot 0..칸 크기-1은 서로 다르고 칸 후보만 쓴다 · 칸을 넘으면 같은 성별 합집합의 안 쓴 것", () => {
  for (const [id, cell] of Object.entries({ ...MALE_TABLE, ...FEMALE_TABLE })) {
    const gender = id in MALE_TABLE ? "male" : "female";
    const union = gender === "male" ? MALE_UNION : FEMALE_UNION;
    for (const s of sids.slice(0, 60)) {
      const names = Array.from({ length: union.length }, (_, slot) => pickLegVoiceName(id, s, gender, slot));
      assert.equal(new Set(names).size, union.length, `${id}/${s}: 합집합 전부가 한 번씩`);
      assert.ok(names.slice(0, cell.length).every((n) => cell.includes(n)), `${id}/${s}: 앞 ${cell.length}개는 칸 후보`);
      assert.equal(names[0], pickGeminiVoiceName(id, s), `${id}/${s}: slot 0 = 1번째 통화 목소리`);
    }
  }
});

test("[VP7] 실제 다통화 변형 — 같은 성별의 다른 인물은 목소리가 겹치지 않고 같은 인물은 같다", () => {
  const multi = FLOW_VARIANTS.filter((v) => v.multiCall);
  assert.ok(multi.length >= 2);
  for (const v of multi) {
    for (const s of sids.slice(0, 40)) {
      const byPerson = new Map<string, string>();
      const personOfVoice = new Map<string, string>();
      v.legs.forEach((leg, i) => {
        const { gender, slot } = legVoiceSlot(v, i);
        const person = `${gender}:${leg.speakerId ?? `#${i}`}`;
        const voice = pickLegVoiceName(v.scenarioId, s, gender, slot);
        assert.ok(!byPerson.has(person) || byPerson.get(person) === voice, `${v.variantId}: 같은 인물 목소리가 바뀜`);
        byPerson.set(person, voice);
        const other = personOfVoice.get(`${gender}:${voice}`);
        assert.ok(other === undefined || other === person, `${v.variantId}/${s}: ${other}와 ${person}이 ${voice}를 공유`);
        personOfVoice.set(`${gender}:${voice}`, person);
      });
    }
  }
});

test("[VP8] 말 속도 — 전 시나리오 1.0(표 비움)", () => {
  assert.deepEqual(SPEECH_RATE_BY_SCENARIO, {});
  for (const id of Object.keys(SCENARIO_SPEAKER_GENDER)) assert.equal(speechRate(id), 1.0, id);
});

test("[VP8] 연쇄 기관 사칭 fv-j7cr — 남성 두 레그 목소리 고정(통화 3 Orus · 통화 4 Charon) · 여성 · 다른 변형은 회전 그대로", () => {
  const j7cr = FLOW_VARIANTS.find((v) => v.variantId === "fv-j7cr");
  assert.ok(j7cr);
  assert.deepEqual(j7cr.legs.map((l) => l.voiceName), [undefined, undefined, "Orus", "Charon"]);
  for (const s of sids.slice(0, 40)) {
    const names: (string | undefined)[] = j7cr.legs.map((_, i) => resolveSessionCallLeg(j7cr, { scenarioId: j7cr.scenarioId, relay: { legIndex: i } as never })?.voiceName);
    assert.deepEqual(names, [undefined, undefined, "Orus", "Charon"], s);
  }
  for (const v of FLOW_VARIANTS.filter((x) => x.variantId !== "fv-j7cr")) {
    assert.ok(v.legs.every((l) => l.voiceName === undefined), v.variantId);
  }
});
