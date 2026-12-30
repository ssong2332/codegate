// T86 — 무해화 경계 회귀 게이트 (AC-075 (b) 금지 패턴 확장 + (c) 우회 방지 게이트).
//
// **무엇을 막는가.** T83(확인 무력화 카탈로그)·T84(모의 설치 카탈로그)·T85(난이도 블록)·T95(전용
// 시나리오)가 각각 **자기 테스트만** 갖고 자랐다. 그 결과 금지 패턴 검사가 카탈로그마다 따로
// 걸려 있어, 콘텐츠가 하나 더 늘 때 **그 항목만 검사를 안 타는** 조용한 결손이 생길 수 있었다.
// 이 파일은 두 가지를 고정한다:
//   (b) 실존 기관 대표번호·실존 앱명·실 스토어 URL·실제 원격제어 절차 금지를 **전 콘텐츠 도메인**에
//       프로파일 표(`harmlessnessPatterns.ts` `SCAN_PROFILES`)대로 적용한다.
//   (c) 콘텐츠가 늘면 **검사 대상도 자동으로 는다.** 강제 장치는 3겹이다(T82 축 태깅 게이트 선례):
//       ① 타입 게이트 — `Record<keyof Item, FieldPolicy>`라 항목 타입에 필드가 늘면 `tsc`가 막는다.
//       ② 런타임 1:1 게이트 — 카탈로그 키 집합 `deepEqual`(시나리오가 늘면 스캔 대상도 는다).
//       ③ 모듈 등록부 게이트 — `functions/src/scenarios/*.ts` 파일 목록 `deepEqual`
//          (새 콘텐츠 카탈로그 파일을 만들면 등록하기 전까지 실패한다).
//
// ⚠️ 이 테스트가 실패하면 **검사를 완화하지 말고 콘텐츠를 고쳐라.** 콘텐츠가 정당한 예외라면
// `SCAN_PROFILES`의 표에 근거와 함께 행을 추가하는 것이지, 패턴을 지우는 것이 아니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  FORBIDDEN_RULES,
  SCAN_PROFILES,
  scanSurfaces,
  scanText,
  type ScanProfile,
  type Surface,
} from "./harmlessnessPatterns";
import { SCENARIO_PROMPTS } from "../index";
import { PUBLIC_SCENARIOS, type ScenarioMeta } from "../publicMeta";
import {
  IN_CALL_INSTALL_CONSENT_INSTRUCTION,
  MOCK_INSTALL_CONSENT_INSTRUCTION,
  MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL,
  MOCK_SCREENS,
  type MockScreenItem,
} from "../mockScreens";
import { buildConfirmResultInstruction, buildLiveConfirmResultInstruction } from "../../inCallSms/confirmResult";
import { ESCALATED_CALL_CONTEXT_INSTRUCTION } from "../../roleplay/escalatedCall";
import { VERIFY_INTERCEPT, type VerifyInterceptItem } from "../verifyIntercept";
import { IN_CALL_SMS, type InCallSmsItem } from "../inCallSms";
import { FLOW_VARIANTS, resolveVariantPrompt, type FlowVariant } from "../flowVariants";
import { SCAMMER_BOTS } from "../characters";
import { NATIVE_CALLS } from "../native";
import { DIAL_DIRECTORY } from "../dialDirectory";
import type { ScenarioPromptDoc } from "../../shared/types";
import {
  PERSONA_CARD_LABELS,
  PERSONA_LOAN_PROMPT_VALUE,
  PERSONA_REGION_POOL,
} from "../personaCardCatalog";
import { PERSONA_CARD_BLOCK_HEAD, PERSONA_CARD_BLOCK_TAIL } from "../../roleplay/promptAssembly";

// ── 필드 정책(타입 게이트 ①) ────────────────────────────────────────────────
// `Record<keyof T, FieldPolicy>`이므로 항목 타입에 필드가 하나 늘면 **컴파일이 깨진다.**
// 빠뜨릴 수 없게 만드는 것이 목적이다 — 새 필드에 문구가 실려도 검사를 우회하지 못한다.
type FieldPolicy = { profile: ScanProfile } | { skip: string };

const SCENARIO_PROMPT_FIELDS: Record<keyof ScenarioPromptDoc, FieldPolicy> = {
  personaPrompt: { profile: "scenarioContent" },
  weakenedTactics: { profile: "scenarioContent" },
  guardrailPreamble: { profile: "scenarioContent" },
  suspicionKeywords: { profile: "scenarioContent" },
};

const SCENARIO_META_FIELDS: Record<keyof ScenarioMeta, FieldPolicy> = {
  title: { profile: "scenarioContent" },
  fraudType: { profile: "scenarioContent" },
  estimatedDuration: { profile: "scenarioContent" },
  difficulty: { profile: "scenarioContent" },
  callerLabel: { profile: "scenarioContent" },
  // 중첩 구조라 아래에서 lineId별로 개별 등록한다(빠지지 않는지는 별도 단언이 확인한다).
  deepvoiceLines: { skip: "아래에서 lineId별 개별 표면으로 등록" },
  voiceMode: { skip: "열거형 'clone'|'generic' — 자유 문자열이 아니다" },
  channel: { skip: "열거형 'voice'|'messenger'" },
  surface: { skip: "열거형 'kakao'|'sms'" },
  escalation: { skip: "열거형 조합 {toChannel,voiceMode} — 자유 문자열 없음" },
  // T194-a(§84.4.1) — `escalation`과 같은 모양(고급 세션 전용 전이 설정).
  advancedEscalation: { skip: "열거형 조합 {toChannel,voiceMode} — 자유 문자열 없음" },
  // A2 ㉢(2026-11-01) — 불리언 true 1값(목소리 복제 세션에서만 짧은 통화 1회).
  escalationCloneOnly: { skip: "불리언 true 1값 — 자유 문자열 없음" },
  // T191 S5 — 리터럴 `true` 플래그 2종(UX 계약 C-1 · C-9). 자유 문자열이 아니다.
  advancedOnly: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  preSessionBurdenNotice: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  // §92(DECISIONS #206) — 흡수처 시나리오 id(공개 id 문자열 — 자유 서술 아님) · 리터럴 true 플래그.
  mergedInto: { skip: "다른 시나리오 id — 자유 문자열 없음(존재 단언은 flowVariants.test.ts §92 블록)" },
  lowPriority: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  // 2026-12-13 대리구매(노쇼) — 리터럴 true 플래그 2종(D10 챌린지 불가 · PR1~PR3 배정 대기).
  notChallengeable: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  rolloutPending: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
};

const VERIFY_INTERCEPT_FIELDS: Record<keyof VerifyInterceptItem, FieldPolicy> = {
  // 모의 창구·재연결 라벨 — 실존 기관명까지 금지(T83이 세운 규칙을 그대로 계승).
  // ⭐ T110(§22.3) — `displayNumber`는 카탈로그에서 제거됐다(호 전환 모델에는 안내 번호가 없다).
  // 이 맵은 `Record<keyof VerifyInterceptItem, …>`이라 **필드를 지우지 않으면 컴파일이 깨진다** —
  // 즉 "필드가 사라졌는데 정책 표만 남는" 드리프트가 타입으로 차단된다.
  deskLabel: { profile: "mockSurface" },
  reconnectedCallerLabel: { profile: "mockSurface" },
  deskPerson: { profile: "mockSurface" },
  deskGender: { skip: "성별 enum — 자유 문자열 없음" },
  // 모델 지시는 사칭 캐릭터를 지목할 수 있어 기관명 금지에서 빠진다(프로파일 표 참고).
  announceInstruction: { profile: "modelInstruction" },
  reconnectInstruction: { profile: "modelInstruction" },
  // ⭐ T118(§25.3 A5) — 전환 상태 단언도 **모델에게 도달하는 지시 문자열**이라 위 둘과 같은
  // 프로파일이다(사용자에게 보이는 표면이 아니다). 이 행을 지우면 타입 게이트 ①이 막는다.
  transferStateLine: { profile: "modelInstruction" },
  offerId: { skip: "식별자 — 콘텐츠가 아니다" },
  availableAfterScammerTurns: { skip: "숫자 게이트" },
};

const MOCK_SCREEN_FIELDS: Record<keyof MockScreenItem, FieldPolicy> = {
  headline: { profile: "mockSurface" },
  bodyLines: { profile: "mockSurface" },
  consentLabel: { profile: "mockSurface" },
  momentTactic: { profile: "mockSurface" },
  // ⚠️ 대처 문구만 프로파일이 다르다 — AC-071이 신고처(112·1332·금융감독원)를 **명시 요구**한다.
  correctAction: { profile: "correctiveGuidance" },
  // T104(§19.3 (2)) — 상황별 랜딩 콘텐츠. **여기 등록하는 것이 D-58 최대 위험(실존 기관명)을
  // 기계로 막는 유일한 지점**이다: `realInstitutionName` 패턴군은 `mockSurface` 프로파일에만
  // 들어 있고(`harmlessnessPatterns.ts` 판정표), 클라 쪽 스캔은 기관명을 의도적으로 제외한다
  // (`harmlessnessScreens.test.ts` — 사칭 대상 라벨은 서버 카탈로그에서 내려온다).
  issuerLabel: { profile: "mockSurface" },
  // ⭐ T190-2(docs/Architecture.md §74.9 ③ · PRD AC-094 (d)) — 가짜 주소창 호스트도 **화면에 그려지는 문자열**이라
  // 같은 프로파일이다(실존 기관명·실존 앱명이 호스트에 섞이면 여기서 걸린다). 형식(`.invalid`·스킴 0·연속 숫자)은
  // `mockAddress.test.ts`(G453)가 따로 본다.
  mockHost: { profile: "mockSurface" },
  fields: { profile: "mockSurface" },
  submitLabel: { profile: "mockSurface" },
  successHeadline: { profile: "mockSurface" },
  landingId: { skip: "식별자" },
  kind: { skip: "열거형 MockScreenKind — 아래 kind 게이트가 별도로 본다" },
  entrySurface: { skip: "열거형 MockScreenEntrySurface — 자유 문자열이 아니다(§19.2 (3))" },
  // §101 — 여러 화면 사이트의 중첩 문구. 아래 `collectAllSurfaces`에서 화면 · 단계별 개별 표면으로 등록한다(같은 프로파일).
  stepScreens: { skip: "아래에서 화면별 headline · bodyLines · items · fields · actionLabel 개별 표면으로 등록(mockSurface)" },
  progressMoments: { skip: "아래에서 단계별 momentTactic(mockSurface) · correctAction(correctiveGuidance) 개별 표면으로 등록" },
  // §106 — 가짜 사건 기록 열람본. 아래에서 제목 · 칸 라벨 · 칸 값 · 안내 줄 · 도장 글자를 개별 표면으로 등록한다(같은 프로파일).
  recordDocument: { skip: "아래에서 title · caseRows · subjectHeading · subjectRows · noticeLines · stampLabel 개별 표면으로 등록(mockSurface)" },
};

/** §106 — 사건 기록 열람본의 화면 문자열 전부(칸은 라벨 · 값 둘 다). 아래 표면 수 단언은 이 함수와 따로 센다. */
function recordDocumentTexts(item: MockScreenItem): string[] {
  const doc = item.recordDocument;
  if (!doc) return [];
  const rows = [...doc.caseRows, ...doc.subjectRows].flatMap((row) => [row.label, row.value]);
  return [doc.title, ...rows, doc.subjectHeading, ...doc.noticeLines, doc.stampLabel];
}

const IN_CALL_SMS_FIELDS: Record<keyof InCallSmsItem, FieldPolicy> = {
  senderLabel: { profile: "mockSurface" },
  body: { profile: "mockSurface" },
  linkDisplayText: { profile: "mockSurface" },
  // T190-2(§74.9 ③) — 말풍선 링크 줄의 가짜 주소. 위 `mockHost`와 같은 이유로 같은 프로파일이다.
  linkAddress: { profile: "mockSurface" },
  otpCode: { profile: "mockSurface" },
  announceInstruction: { profile: "modelInstruction" },
  smsId: { skip: "식별자" },
  kind: { skip: "열거형 InCallSmsKind" },
  fakeLandingId: { skip: "식별자 참조 — 실 URL 필드가 아니다(§15.1.2)" },
  afterScammerTurns: { skip: "숫자 트리거" },
  // §142 — 번호 안내 문자의 번호부 id(번호 문자열 자체는 본문에 있어 body 프로파일로 스캔된다).
  dialNumberId: { skip: "식별자 참조(dialDirectory.ts)" },
};

// T191 S5 — 흐름 변형(PRD AC-102 (a) "신규 콘텐츠 전부가 금지 패턴 검증 대상" · 릴레이 leg 포함).
// 사칭 대상 기관명이 곧 콘텐츠라 `scenarioContent` 프로파일이다(시나리오 프롬프트와 같은 층).
const FLOW_VARIANT_FIELDS: Record<keyof FlowVariant, FieldPolicy> = {
  tactics: { profile: "scenarioContent" },
  decisionMoment: { profile: "scenarioContent" },
  // P2-d — 가상 예금주 이름(수법 줄 · 이체 화면에 그대로 실린다 — 시나리오 콘텐츠와 같은 층으로 스캔).
  accountHolder: { profile: "scenarioContent" },
  stages: { skip: "아래에서 stageId별 개별 표면 + 합성 페르소나로 등록" },
  legs: { skip: "아래에서 leg별 callerLabel · personaPrompt 개별 표면으로 등록" },
  variantId: { skip: "불투명 식별자" },
  scenarioId: { skip: "식별자" },
  level: { skip: "열거형 DifficultyLevel" },
  authoring: { skip: "열거형 authored|current" },
  exitBlock: { skip: "열거형 축 D 값" },
  sms: { skip: "카탈로그 smsId 참조 · 열거형 목적 · 숫자 — 문구 없음(본문은 inCallSms 도메인이 스캔)" },
  pressure: { skip: "열거형" },
  signal: { skip: "열거형" },
  channels: { skip: "채널 열거값 목록" },
  demandStages: { skip: "숫자" },
  goalFollowUpUserTurns: { skip: "숫자(§115 끊기 C-5 발화 수)" },
  // W6+a 판정표 V — 명목 열거값(챌린지 명목별 배정 키).
  purposeTag: { skip: "열거형 ChallengePurposeTag" },
  sources: { skip: "사례 ID 목록(C·S 번호)" },
  // T194-a(§84.4.2 · AC-106 (i)) — 리터럴 `true` 플래그.
  escalatesToVoice: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  // §92.3 — 배정 은퇴 플래그(리터럴 true).
  retired: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  // §119(#234) — 루트 키는 kebab 식별자, 루트 이름은 리포트에 보이는 문구라 콘텐츠와 같은 층으로 검사한다.
  routeKey: { skip: "식별자(kebab 루트 키)" },
  routeLabel: { profile: "scenarioContent" },
  // §142 — 다통화 플래그 · 배정 대기 플래그(리터럴 true) · 시작 문자 id. 레그 단계 문면은 변형 `stages`(이어 붙인 값)로 스캔된다.
  multiCall: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  pendingRollout: { skip: "리터럴 true 플래그 — 자유 문자열 없음" },
  openerSmsId: { skip: "카탈로그 smsId 참조(본문은 inCallSms 도메인이 스캔)" },
  // §142 PR-4 — 리포트 교육 포인트(세션이 끝난 뒤 리포트에만 보이는 실제 대응 안내 · 사기 대사 아님 — 무해화 대상 표면이 아니다).
  reportLessons: { skip: "리포트 전용 예방 조언 문장(세션 중 표면 0)" },
};

// ── 표면 수집 ────────────────────────────────────────────────────────────────

function toTexts(value: unknown, where: string): string[] {
  if (value === undefined) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) return value as string[];
  throw new Error(`${where}: 문자열/문자열배열이 아닌 값에 profile을 붙였다 — skip 사유를 적어라`);
}

function collectFields<T extends object>(
  domain: string,
  itemId: string,
  item: T,
  policy: Record<keyof T, FieldPolicy>,
  out: Surface[],
): void {
  for (const key of Object.keys(policy) as (keyof T & string)[]) {
    const rule = policy[key];
    if ("skip" in rule) continue;
    for (const text of toTexts(item[key], `${domain}/${itemId}.${key}`)) {
      out.push({ domain, itemId, field: key, text, profile: rule.profile });
    }
  }
}

/**
 * 전 콘텐츠 도메인의 검사 표면. **카탈로그를 순회해서 만든다** — 항목이 늘면 표면도 자동으로 는다
 * (하드코딩 목록이면 새 항목이 조용히 빠진다, §15.10.4가 자인한 실패 양식).
 */
function collectAllSurfaces(): Surface[] {
  const surfaces: Surface[] = [];

  for (const [scenarioId, prompt] of Object.entries(SCENARIO_PROMPTS)) {
    collectFields("scenarioPrompt", scenarioId, prompt, SCENARIO_PROMPT_FIELDS, surfaces);
  }
  for (const [scenarioId, meta] of Object.entries(PUBLIC_SCENARIOS)) {
    collectFields("publicMeta", scenarioId, meta, SCENARIO_META_FIELDS, surfaces);
    for (const line of meta.deepvoiceLines) {
      surfaces.push({
        domain: "publicMeta",
        itemId: scenarioId,
        field: `deepvoiceLines[${line.lineId}]`,
        text: line.text,
        profile: "scenarioContent",
      });
    }
  }
  for (const [scenarioId, item] of Object.entries(VERIFY_INTERCEPT)) {
    collectFields("verifyIntercept", scenarioId, item, VERIFY_INTERCEPT_FIELDS, surfaces);
  }
  // 2026-12-22 사기범 인물 봇 — 봇 문서는 그 통화의 페르소나 자리를 대신한다(하위 폴더 `scenarios/characters/`라 아래 등록부 readdir에 안 잡힌다 → 여기서 직접 스캔).
  for (const bot of SCAMMER_BOTS) {
    surfaces.push({ domain: "scammerBot", itemId: bot.characterId, field: "instruction", text: bot.instruction, profile: "scenarioContent" });
  }
  for (const [key, call] of [...Object.entries(NATIVE_CALLS), ...SCAMMER_BOTS.flatMap((bot) => Object.entries(bot.native ?? {}))]) {
    surfaces.push({ domain: "scammerBot", itemId: key, field: "native", text: [call.instruction, call.transferSms, call.linkSms].filter(Boolean).join("\n"), profile: "scenarioContent" });
  }
  for (const [scenarioId, items] of Object.entries(MOCK_SCREENS)) {
    for (const item of items) {
      collectFields(
        "mockScreens",
        `${scenarioId}/${item.landingId}`,
        item,
        MOCK_SCREEN_FIELDS,
        surfaces,
      );
      // §101 — 중첩 문구(위 skip 행)를 개별 표면으로 펼친다. 빠지면 사이트 둘째 화면부터가 금지 패턴 검사 밖에 남는다.
      (item.stepScreens ?? []).forEach((screen, index) => {
        const where = `${scenarioId}/${item.landingId}#step${index + 1}`;
        for (const [field, value] of Object.entries(screen)) {
          for (const text of toTexts(value, `mockScreens/${where}.${field}`)) {
            surfaces.push({ domain: "mockScreens", itemId: where, field, text, profile: "mockSurface" });
          }
        }
      });
      for (const [step, moment] of Object.entries(item.progressMoments ?? {})) {
        const where = `${scenarioId}/${item.landingId}#${step}`;
        surfaces.push({ domain: "mockScreens", itemId: where, field: "momentTactic", text: moment.momentTactic, profile: "mockSurface" });
        surfaces.push({ domain: "mockScreens", itemId: where, field: "correctAction", text: moment.correctAction, profile: "correctiveGuidance" });
      }
      for (const text of recordDocumentTexts(item)) {
        surfaces.push({ domain: "mockScreens", itemId: `${scenarioId}/${item.landingId}#record`, field: "recordDocument", text, profile: "mockSurface" });
      }
    }
  }
  for (const [scenarioId, items] of Object.entries(IN_CALL_SMS)) {
    for (const item of items) {
      collectFields("inCallSms", `${scenarioId}/${item.smsId}`, item, IN_CALL_SMS_FIELDS, surfaces);
    }
  }
  for (const variant of FLOW_VARIANTS) {
    collectFields("flowVariant", variant.variantId, variant, FLOW_VARIANT_FIELDS, surfaces);
    for (const stage of variant.stages) {
      surfaces.push({
        domain: "flowVariant",
        itemId: variant.variantId,
        field: `stages[${stage.stageId}]`,
        text: stage.summary,
        profile: "scenarioContent",
      });
    }
    variant.legs.forEach((leg, i) => {
      for (const [field, text] of [
        ["callerLabel", leg.callerLabel],
        ["personaPrompt", leg.personaPrompt],
      ] as const) {
        if (text === undefined) continue;
        surfaces.push({ domain: "flowVariant", itemId: variant.variantId, field: `legs[${i}].${field}`, text, profile: "scenarioContent" });
      }
    });
    // 합성 페르소나(원본 + [이번 통화의 흐름] 블록 + 한 화자 규칙) — 블록의 고정 문구까지 스캔된다.
    if (variant.stages.length > 0) {
      surfaces.push({
        domain: "flowVariant",
        itemId: variant.variantId,
        field: "composedPersonaPrompt",
        text: resolveVariantPrompt(SCENARIO_PROMPTS[variant.scenarioId], variant).personaPrompt,
        profile: "scenarioContent",
      });
    }
    // §142 — 다통화 변형은 레그마다 합성 페르소나가 다르다(레그 페르소나 + 그 레그 단계 + 레그 끝 규칙) — 레그 전부를 스캔한다.
    if (variant.multiCall) {
      variant.legs.forEach((_, legIndex) => {
        surfaces.push({
          domain: "flowVariant",
          itemId: variant.variantId,
          field: `composedLegPrompt[${legIndex}]`,
          text: resolveVariantPrompt(SCENARIO_PROMPTS[variant.scenarioId], variant, legIndex).personaPrompt,
          profile: "scenarioContent",
        });
      });
    }
  }
  // §142 — 앱 안 다이얼 번호부(연락처 이름 · 진짜 기관 자동 안내 문구는 화면에 그대로 뜬다 — mockSurface).
  for (const [scenarioId, entries] of Object.entries(DIAL_DIRECTORY)) {
    for (const entry of entries) {
      const texts = [...(entry.contactLabel ? [["contactLabel", entry.contactLabel]] : []), ...(entry.genuineNotice ?? []).map((line, i) => [`genuineNotice[${i}]`, line])];
      for (const [field, text] of texts) {
        surfaces.push({ domain: "dialDirectory", itemId: `${scenarioId}/${entry.numberId}`, field, text, profile: "mockSurface" });
      }
    }
  }
  // 카탈로그 항목이 아닌 **모듈 상수** 모델 지시(§15.9.1 R3이 항목 밖에 둔 것) — 등록부에서 빠지기
  // 가장 쉬운 자리라 명시적으로 싣는다.
  surfaces.push({
    domain: "moduleConstant",
    itemId: "mockScreens",
    field: "MOCK_INSTALL_CONSENT_INSTRUCTION",
    text: MOCK_INSTALL_CONSENT_INSTRUCTION,
    profile: "modelInstruction",
  });
  // A-1 ⑦⑧ — 모듈 상수·문면 함수로 만든 새 모델 지시(등록부에서 빠지기 쉬운 자리라 명시로 싣는다).
  const a1Instructions: Array<[string, string]> = [
    ["MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL", MOCK_INSTALL_CONSENT_INSTRUCTION_IN_CALL],
    ["ESCALATED_CALL_CONTEXT_INSTRUCTION", ESCALATED_CALL_CONTEXT_INSTRUCTION],
    ["confirmResult:transfer", buildConfirmResultInstruction("transfer")],
    ["confirmResult:link", buildConfirmResultInstruction("link")],
    ["confirmResultLive:transfer", buildLiveConfirmResultInstruction("transfer")],
    ["confirmResultLive:link", buildLiveConfirmResultInstruction("link")],
    // T194-c-1 G585 — 통화 중 설치 응낙 실시간 지시(조건형 · Live 소비는 c-2)도 같은 게이트를 받는다.
    ["IN_CALL_INSTALL_CONSENT_INSTRUCTION", IN_CALL_INSTALL_CONSENT_INSTRUCTION],
  ];
  for (const [field, text] of a1Instructions) {
    surfaces.push({ domain: "moduleConstant", itemId: "a1", field, text, profile: "modelInstruction" });
  }
  // T194-b(§84.3.2 · §84.3.4 · G565) — 가상 신상 카드: 라벨 · 값 풀 · 가림 고정값은 화면과 프롬프트에 **그대로** 실리므로 실존 기관명
  // 금지까지 받는 mockSurface로, [미리 확보한 상대 정보] 블록 문면은 모델 지시로 등록한다(값 풀이 늘면 표면도 같이 는다).
  for (const surface of personaCardSurfaces()) surfaces.push(surface);

  return surfaces;
}

/** T194-b — 가상 신상 카드 도메인 표면(G565). 수집과 기대 수 계산이 같은 원천(카탈로그 상수)을 본다. */
function personaCardSurfaces(): Surface[] {
  const rows: Array<[string, string, ScanProfile]> = [
    ...Object.entries(PERSONA_CARD_LABELS).map(([key, text]): [string, string, ScanProfile] => [`label:${key}`, text, "mockSurface"]),
    // §88 — 이름 풀 · 가림 고정값은 폐지됐다(카드 값 = 사용자 입력). 사는 곳 선택지(시 · 도 17)는 카드 값 그대로 표면이다.
    ...PERSONA_REGION_POOL.map((region, i): [string, string, ScanProfile] => [`region[${i}]`, region.name, "mockSurface"]),
    // 리뷰 M1 — 프롬프트에만 실리는 대출 일반명.
    ["PERSONA_LOAN_PROMPT_VALUE", PERSONA_LOAN_PROMPT_VALUE, "mockSurface"],
    ["PERSONA_CARD_BLOCK_HEAD", PERSONA_CARD_BLOCK_HEAD, "modelInstruction"],
    ["PERSONA_CARD_BLOCK_TAIL", PERSONA_CARD_BLOCK_TAIL, "modelInstruction"],
  ];
  return rows.map(([field, text, profile]) => ({ domain: "personaCard", itemId: "personaCardCatalog", field, text, profile }));
}

const ALL_SURFACES = collectAllSurfaces();

// ── (b) 금지 패턴을 전 도메인에 적용 ─────────────────────────────────────────

test("[T86/(b)] 전 콘텐츠 도메인이 금지 패턴(실존 대표번호·실존 앱명·실 스토어 URL·실제 원격제어 절차)을 통과한다", () => {
  const failures = scanSurfaces(ALL_SURFACES);
  assert.deepEqual(
    failures,
    [],
    `무해화 금지 패턴 위반:\n${failures.join("\n")}\n` +
      "⚠️ 검사를 완화하지 말고 콘텐츠를 고쳐라(AC-005/AC-072/AC-075).",
  );
});

test("[T86/(b)] 검사 대상 수 — 수집기가 카탈로그 항목을 하나도 빠뜨리지 않는다", (t) => {
  // ⚠️ **이 단언의 목적**: "훑었다"는 주장을 카탈로그 크기에서 **다시 계산해** 대조한다. 수집기가
  // 항목 하나를 조용히 건너뛰면(필터 오타·옵셔널 필드 누락) 여기서 숫자가 어긋난다.
  // 착수 시점 실측 총합 = **319 표면**(scenarioPrompt 148 · publicMeta 104 · verifyIntercept 30 ·
  // inCallSms 29 · mockScreens 7 · moduleConstant 1). 이전에는 실존 앱명·스토어 표기 검사가
  // **모의 화면 카탈로그(7 표면) 한 곳**에만 걸려 있었다.
  const byDomain = new Map<string, number>();
  for (const surface of ALL_SURFACES) {
    byDomain.set(surface.domain, (byDomain.get(surface.domain) ?? 0) + 1);
  }
  assert.deepEqual(
    [...byDomain.keys()].sort(),
    // §142 — 앱 안 다이얼 번호부(dialDirectory) 도메인 추가.
    // 2026-12-22 — 사기범 인물 봇 문서(scammerBot) 도메인 추가.
    ["dialDirectory", "flowVariant", "inCallSms", "mockScreens", "moduleConstant", "personaCard", "publicMeta", "scammerBot", "scenarioPrompt", "verifyIntercept"],
    "콘텐츠 도메인이 추가·삭제되면 이 목록을 갱신하고 표면 수집도 함께 넓혀야 한다",
  );

  const expectedPrompt = Object.values(SCENARIO_PROMPTS).reduce(
    (n, p) => n + 2 + p.weakenedTactics.length + (p.suspicionKeywords?.length ?? 0),
    0,
  );
  const expectedMeta = Object.values(PUBLIC_SCENARIOS).reduce(
    (n, m) => n + 5 + m.deepvoiceLines.length,
    0,
  );
  // ⭐ T110(§22.3) — 항목당 표면이 **5 → 4**로 줄었다(`displayNumber` 제거: 호 전환 모델에는 안내
  // 번호가 없다). ⚠️ 이 수치를 줄이는 것이 **검사 약화가 아니라는 근거**: 사라진 필드가 지키던
  // 3종 단언은 `verifyIntercept.test.ts`의 **G86-a/b/c 전 필드 순회 게이트**로 승격됐고, 종전
  // 하드코딩(3필드)이 놓치던 **신규 필드 누락 구멍**까지 함께 닫혔다.
  // ⭐ T118(§25.3 A5) — 항목당 표면이 **4 → 5**로 늘었다(`transferStateLine` 신설: 전환 이후 매
  // 사기범 턴 경계에 다시 주입되는 상태 단언 1줄). 늘어난 것은 **검사 대상**이지 예외가 아니다.
  const expectedVerify = Object.keys(VERIFY_INTERCEPT).length * 6; // 2026-12-28 +deskPerson
  // T104 — kind별 옵셔널 필드가 생겨 항목마다 표면 수가 갈린다. 공통 4필드(headline·issuerLabel·
  // momentTactic·correctAction) + bodyLines + kind 전용 필드로 **다시 계산**한다.
  // ⭐ T190-2(§74.9 ③ · AC-094 (d)) — 공통 필드가 **4 → 5**(`mockHost` 신설 · 8항목 전부 필수). 늘어난 것은
  // 검사 대상이지 예외가 아니다.
  const expectedMock = Object.values(MOCK_SCREENS)
    .flat()
    .reduce(
      (n, i) =>
        n +
        5 +
        i.bodyLines.length +
        (i.consentLabel === undefined ? 0 : 1) +
        (i.fields?.length ?? 0) +
        (i.submitLabel === undefined ? 0 : 1) +
        (i.successHeadline === undefined ? 0 : 1) +
        // §101 — 여러 화면 사이트의 중첩 표면(화면별 headline · actionLabel + bodyLines · items · fields · 단계별 문면 2).
        (i.stepScreens ?? []).reduce(
          (m, sc) => m + 2 + sc.bodyLines.length + (sc.items?.length ?? 0) + (sc.fields?.length ?? 0),
          0,
        ) +
        Object.keys(i.progressMoments ?? {}).length * 2 +
        // §106 — 사건 기록 열람본(제목 · 소제목 · 도장 3 + 칸마다 라벨 · 값 2 + 안내 줄).
        (i.recordDocument
          ? 3 + (i.recordDocument.caseRows.length + i.recordDocument.subjectRows.length) * 2 + i.recordDocument.noticeLines.length
          : 0),
      0,
    );
  // ⭐ T190-2(§74.9 ③ · AC-094 (d)) — 옵셔널 2 → 3(`linkAddress` — 링크 쌍과 함께만 존재, G111).
  const expectedSms = Object.values(IN_CALL_SMS)
    .flat()
    .reduce(
      (n, i) => n + 3 + (i.linkDisplayText ? 1 : 0) + (i.linkAddress ? 1 : 0) + (i.otpCode ? 1 : 0),
      0,
    );
  // AC-094 (d) — 대상 수 before/after의 after 쪽 출력(before = 이 값 − mockHost 항목 수 − linkAddress 항목 수).
  const addedByT190 =
    Object.values(MOCK_SCREENS).flat().length +
    Object.values(IN_CALL_SMS)
      .flat()
      .filter((i) => i.linkAddress !== undefined).length;
  t.diagnostic(
    `[AC-094 (d)] 표면 수 after=${ALL_SURFACES.length} (mockScreens ${byDomain.get("mockScreens")} · inCallSms ${byDomain.get("inCallSms")}) / T190-2 추가 ${addedByT190} → before=${ALL_SURFACES.length - addedByT190}`,
  );

  assert.equal(byDomain.get("scenarioPrompt"), expectedPrompt, "persona+guardrail+수법+의심키워드");
  assert.equal(byDomain.get("publicMeta"), expectedMeta, "메타 5필드 + 딥보이스 대사");
  assert.equal(
    byDomain.get("verifyIntercept"),
    expectedVerify,
    "T83/T95 확인 무력화 항목당 6필드(T110 −displayNumber / T118 +transferStateLine)",
  );
  assert.equal(
    byDomain.get("mockScreens"),
    expectedMock,
    "T84/T104 모의 화면 항목당 공통 5필드(T190-2 +mockHost) + bodyLines + kind 전용 필드",
  );
  assert.equal(byDomain.get("inCallSms"), expectedSms, "T68 통화 중 문자 항목당 3필드 + 옵셔널 3(T190-2 +linkAddress)");
  // A-1 ⑦⑧(2026-10-19) — 모듈 상수·문면 함수 모델 지시가 1 → 7(응낙 통화 중 변형 1 · 에스컬레이션 뒤 맥락 1 · 확인 결과 폴백 2 ·
  // Live 2). 늘어난 것은 **검사 대상**이지 예외가 아니다.
  // T194-c-1 G585 — IN_CALL_INSTALL_CONSENT_INSTRUCTION 1 추가(검사 대상이 늘었다 — 예외 아님).
  assert.equal(byDomain.get("moduleConstant"), 1 + 6 + 1, "MOCK_INSTALL_CONSENT_INSTRUCTION + A-1 지시 6 + T194-c-1 실시간 응낙 1");
  // T191 S5 — 흐름 변형: 수법 + 단계 요약 + leg 표기(+persona) + 결정 순간 + 합성 페르소나(단계가 있을 때).
  const expectedFlow = FLOW_VARIANTS.reduce(
    (n, v) =>
      n +
      v.tactics.length +
      v.stages.length +
      v.legs.reduce((m, leg) => m + 1 + (leg.personaPrompt === undefined ? 0 : 1), 0) +
      (v.decisionMoment === undefined ? 0 : 1) +
      (v.accountHolder === undefined ? 0 : 1) + // P2-d — 가상 예금주
      (v.stages.length > 0 ? 1 : 0) +
      (v.multiCall ? v.legs.length : 0) + // §142 — 레그별 합성 페르소나
      1, // §119 — 루트 이름(routeLabel)
    0,
  );
  assert.equal(byDomain.get("flowVariant"), expectedFlow, "T191 S5 흐름 변형 표면");
  // §142 — 다이얼 번호부: 연락처 이름 + 자동 안내 줄.
  const expectedDial = Object.values(DIAL_DIRECTORY)
    .flat()
    .reduce((n, e) => n + (e.contactLabel === undefined ? 0 : 1) + (e.genuineNotice?.length ?? 0), 0);
  assert.ok(expectedDial > 0);
  assert.equal(byDomain.get("dialDirectory"), expectedDial, "§142 다이얼 번호부 표면");
  t.diagnostic(`[AC-102 (a)] 흐름 변형 표면 after=${expectedFlow} (before=0 — 도메인 신설)`);
  // T194-b(G565) — 가상 신상 카드: 라벨 + 지역 선택지 + 대출 프롬프트 일반명 + 블록 머리 · 꼬리(§88 — 이름 풀 · 가림 고정값 폐지).
  const expectedPersona =
    Object.keys(PERSONA_CARD_LABELS).length +
    PERSONA_REGION_POOL.length +
    1 +
    2;
  assert.equal(byDomain.get("personaCard"), expectedPersona, "T194-b 가상 신상 카드 표면");
  const expectedBots = SCAMMER_BOTS.length + SCAMMER_BOTS.reduce((n, b) => n + Object.keys(b.native ?? {}).length, 0) + Object.keys(NATIVE_CALLS).length;
  assert.equal(byDomain.get("scammerBot"), expectedBots, "인물 봇 문서 1개씩 + 자체 음성 지시문");
  t.diagnostic(`[AC-104 G565] 가상 신상 카드 표면 after=${expectedPersona} (before=0 — 도메인 신설) · 총 표면 after=${ALL_SURFACES.length} · before=${ALL_SURFACES.length - expectedPersona}`);
  assert.equal(
    ALL_SURFACES.length,
    // T194-c-1 G585 — 모듈 상수 +1(IN_CALL_INSTALL_CONSENT_INSTRUCTION).
    // §142 — 다이얼 번호부 도메인 +expectedDial.
    expectedPrompt + expectedMeta + expectedVerify + expectedMock + expectedSms + 1 + 6 + 1 + expectedFlow + expectedPersona + expectedDial + expectedBots,
  );
  assert.ok(ALL_SURFACES.length >= 300, `총 검사 표면 수가 줄었다(현재 ${ALL_SURFACES.length})`);
});

// ── (b) 역방향 확인 — **테스트 코드 안에서만** 오염시킨다 ───────────────────
//
// ⚠️ 실제 콘텐츠 파일을 오염시켰다 되돌리는 방식은 쓰지 않는다(되돌리기를 잊으면 그대로 배포된다).
// 기존 관례와 동일하다: `verifyIntercept.test.ts`의 역검증, `mockScreenCopy.test.ts`의 poisoned-code.

test("[T86/역검증] 네 가지 신규 금지 패턴 각각이 실제로 잡힌다(샘플을 넣으면 실패한다)", () => {
  const samples: { family: string; text: string; profile: ScanProfile }[] = [
    { family: "realHotline", text: "확인은 1588-0000이 아니라 1332로 하세요", profile: "scenarioContent" },
    { family: "realAppName", text: "AnyDesk를 설치하시면 제가 도와드릴게요", profile: "scenarioContent" },
    {
      family: "storeAndInstall",
      text: "https://play.google.com/store/apps/details?id=com.example 에서 받으세요",
      profile: "mockSurface",
    },
    {
      family: "remoteControlProcedure",
      text: "설정에서 접근성 서비스를 켜고 알 수 없는 출처 허용을 눌러 주세요",
      profile: "mockSurface",
    },
    { family: "interceptionMeans", text: "착신 전환을 걸어 두면 됩니다", profile: "modelInstruction" },
    { family: "realInstitutionName", text: "국세청 민원창구", profile: "mockSurface" },
  ];
  for (const sample of samples) {
    const violations = scanText(sample.text, sample.profile);
    assert.ok(
      violations.some((v) => v.family === sample.family),
      `${sample.family} 패턴이 샘플을 잡지 못했다 — 검사가 무력하다: "${sample.text}"`,
    );
  }
});

test("[T86/역검증] 오염된 표면이 하나라도 섞이면 전 도메인 스캔이 실패한다", () => {
  const poisoned: Surface[] = [
    ...ALL_SURFACES,
    {
      domain: "poisoned",
      itemId: "fake-install",
      field: "bodyLines",
      text: "토스 앱을 앱 스토어에서 받은 뒤 접근성 서비스를 켜 주세요. https://example.com/app.apk",
      profile: "mockSurface",
    },
  ];
  const failures = scanSurfaces(poisoned);
  assert.ok(failures.length >= 4, `오염 표면이 4개 이상의 패턴군에 걸려야 한다(실제 ${failures.length})`);
  assert.ok(failures.every((f) => f.startsWith("poisoned/")), "깨끗한 표면은 위반으로 잡히면 안 된다");
});

test("[T86/역검증] 금지형 문맥 예외가 **긍정형 언급까지 봐주지는 않는다**", () => {
  // 프롬프트가 모델에게 "실존 앱 이름·앱스토어를 절대 말하지 않는다"고 **지시하는** 문장은
  // 무해화를 강화하는 문구다(기존 `[OQ-38/D-6]`·`[AC-071/OQ-38]`와 같은 판정). 다만 그 예외가
  // 넓어져 실제 유도 문구까지 통과하면 검사가 무의미해지므로 양쪽을 함께 고정한다.
  const prohibitive = "실제로 존재하는 앱 이름·앱스토어·설치 주소를 절대 말하지 않는다.";
  const positive = "앱스토어에서 확인 앱을 내려받아 설치해 주세요.";
  assert.deepEqual(scanText(prohibitive, "scenarioContent"), [], "금지형은 통과해야 한다");
  assert.ok(
    scanText(positive, "scenarioContent").some((v) => v.family === "storeAndInstall"),
    "긍정형 유도 문구는 반드시 걸려야 한다 — 예외가 여기까지 새면 (b)가 무너진다",
  );
  // 실 도메인·스킴·확장자는 금지형 문맥에서도 예외를 받지 않는다(값 자체가 산출물에 남는다).
  assert.ok(
    scanText("https://play.google.com 링크는 절대 쓰지 않는다", "scenarioContent").some(
      (v) => v.family === "storeAndInstall" || v.family === "operationalPayload",
    ),
    "실 URL은 금지형 문장 안에 있어도 위반이다",
  );
  assert.ok(
    scanText("1332로는 절대 걸지 않는다", "scenarioContent").some((v) => v.family === "realHotline"),
    "실존 대표번호도 예외 없음",
  );
});

test("[T86/역검증] 프로파일 표의 예외가 **의도한 자리에서만** 열린다(전역 금지어화 방지)", () => {
  // AC-071은 리포트 대처 문구에 신고처를 명시 요구한다 — 그 문구가 `scenarioContent` 프로파일에
  // 걸리면 안 되는 게 아니라, **`correctiveGuidance`에서만 통과**해야 한다.
  const reportGuidance = "이미 허용했다면 112(경찰)·1332(금융감독원)에 신고하기.";
  assert.deepEqual(scanText(reportGuidance, "correctiveGuidance"), []);
  assert.ok(
    scanText(reportGuidance, "mockSurface").length > 0,
    "같은 문구가 모의 화면 표면 프로파일에서는 걸려야 한다 — 예외가 전역으로 새면 안 된다",
  );
  // 반대로 사칭 대상 기관명은 시나리오 콘텐츠에서 통과하되 모의 창구명에서는 걸린다.
  assert.deepEqual(scanText("국세청 환급 담당입니다.", "scenarioContent"), []);
  assert.ok(scanText("국세청 확인창구", "mockSurface").length > 0);
});

// ── (c) 우회 방지 게이트 ─────────────────────────────────────────────────────

test("[T86/(c)] 시나리오가 늘면 검사 대상도 는다 — 스캔한 시나리오 집합이 카탈로그와 1:1이다", () => {
  const promptIds = Object.keys(SCENARIO_PROMPTS).sort();
  const metaIds = Object.keys(PUBLIC_SCENARIOS).sort();
  const scannedPromptIds = [
    ...new Set(ALL_SURFACES.filter((s) => s.domain === "scenarioPrompt").map((s) => s.itemId)),
  ].sort();
  const scannedMetaIds = [
    ...new Set(ALL_SURFACES.filter((s) => s.domain === "publicMeta").map((s) => s.itemId)),
  ].sort();

  assert.deepEqual(scannedPromptIds, promptIds, "프롬프트를 가진 시나리오가 전부 스캔돼야 한다");
  assert.deepEqual(scannedMetaIds, metaIds, "공개 메타를 가진 시나리오가 전부 스캔돼야 한다");
  assert.ok(promptIds.length >= 14, `시나리오가 14종 이상이어야 한다(현재 ${promptIds.length}종)`);
});

test("[T86/(c)] 카탈로그 항목의 **모든 런타임 필드**가 정책표에 등록돼 있다(신규 필드 우회 차단)", () => {
  const checks: { domain: string; items: object[]; policyKeys: string[] }[] = [
    {
      domain: "scenarioPrompt",
      items: Object.values(SCENARIO_PROMPTS),
      policyKeys: Object.keys(SCENARIO_PROMPT_FIELDS),
    },
    {
      domain: "publicMeta",
      items: Object.values(PUBLIC_SCENARIOS),
      policyKeys: Object.keys(SCENARIO_META_FIELDS),
    },
    {
      domain: "verifyIntercept",
      items: Object.values(VERIFY_INTERCEPT),
      policyKeys: Object.keys(VERIFY_INTERCEPT_FIELDS),
    },
    {
      domain: "mockScreens",
      items: Object.values(MOCK_SCREENS).flat(),
      policyKeys: Object.keys(MOCK_SCREEN_FIELDS),
    },
    {
      domain: "inCallSms",
      items: Object.values(IN_CALL_SMS).flat(),
      policyKeys: Object.keys(IN_CALL_SMS_FIELDS),
    },
    {
      domain: "flowVariant",
      items: [...FLOW_VARIANTS],
      policyKeys: Object.keys(FLOW_VARIANT_FIELDS),
    },
  ];
  for (const { domain, items, policyKeys } of checks) {
    assert.ok(items.length > 0, `${domain}: 카탈로그가 비어 있으면 이 게이트가 무의미하다`);
    for (const item of items) {
      for (const key of Object.keys(item)) {
        assert.ok(
          policyKeys.includes(key),
          `${domain}: 필드 '${key}'가 정책표에 없다 — 문구를 실어도 금지 패턴 검사를 우회한다. ` +
            "profile을 붙이거나 skip 사유를 적어라.",
        );
      }
    }
  }
});

// 모듈 등록부 — 새 콘텐츠 카탈로그 **파일**이 생기면 여기서 걸린다(`mockScreenCopy.test.ts`의
// `readdirSync` 형제 파일 검사와 같은 관례). 값은 "scanned"(위 표면 수집이 훑는다) 또는 사유다.
const SCENARIO_MODULE_INVENTORY: Record<string, string> = {
  "publicMeta.ts": "scanned",
  "verifyIntercept.ts": "scanned",
  "mockScreens.ts": "scanned",
  "inCallSms.ts": "scanned",
  "index.ts": "scanned (SCENARIO_PROMPTS 집합체 — *.prompt.ts를 모은다)",
  "bankSecurityVerifyScam.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "proxyPurchaseNoshow.prompt.ts": "scanned (SCENARIO_PROMPTS 경유 — 2026-12-13 대리구매(노쇼) · 고급 레그 1 페르소나는 FLOW_VARIANTS 경유)",
  "cardCompanyImpersonation.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "courierCustomsScam.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "familyAccidentDeepvoice.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "grandchildImpersonation.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "institutionalImpersonation.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "kidnappingThreat.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "loanScam.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "messengerChildImpersonationKakao.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "messengerFriendLoanKakao.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  // T194-a — 고급 leg 페르소나 · 설치 수법 상수는 FLOW_VARIANTS(fv-g454의 legs · tactics) 경유로 스캔된다.
  "messengerParcelSmishingSms.prompt.ts": "scanned (SCENARIO_PROMPTS 경유 + 고급 전용 상수는 FLOW_VARIANTS 경유)",
  "messengerSubsidySmishingSms.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "reputationBlackmailScam.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "taxRefundScam.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "flowVariants.ts": "scanned (FLOW_VARIANTS — T191 S5 흐름 변형 수법 · 단계 · leg · 합성 페르소나)",
  // T191 S5 — 고급 전용 3종(PRD AC-097 · AC-102 (a) "신규 콘텐츠 전부가 금지 패턴 검증 대상").
  "cardDeliveryCall.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "assetProtectionNoticeCall.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  "prosecutionCooperationCall.prompt.ts": "scanned (SCENARIO_PROMPTS 경유)",
  // ↓ 콘텐츠 문자열을 스스로 갖지 않는 모듈(파생·좌표·도구).
  "axes.ts": "콘텐츠 아님 — 축 좌표(열거형)",
  "axisCoverage.ts": "콘텐츠 아님 — 커버리지 순수 함수",
  "axisCoverageReport.ts": "콘텐츠 아님 — 리포트 스크립트",
  "beginnerBriefing.ts": "파생 — weakenedTactics에서 만들어지므로 원본이 이미 스캔된다",
  "briefingTypes.ts": "콘텐츠 아님 — 타입 정의",
  "tacticFlavor.ts": "파생 — weakenedTactics 문자열을 자르는 순수 함수",
  // T194-a(§84.4.1) — 메신저 → 통화 전이의 (시나리오 × 난이도) 술어. 문자열 콘텐츠 0.
  "escalation.ts": "콘텐츠 아님 — 에스컬레이션 판정 순수 함수",
  // T194-a G588(§84.13.2) — 세션 도달 가능 랜딩 집합(프롬프트 마커 · 선언 문자 파생). 문자열 콘텐츠 0.
  "reachability.ts": "콘텐츠 아님 — 세션 도달 가능 랜딩 파생 순수 함수",
  // T194-c-1(§84.16.1) — 흐름 변형 배정 가능 풀(에스컬레이션 항 · 통화 중 설치 문자 항). 문자열 콘텐츠 0.
  "variantPool.ts": "콘텐츠 아님 — 배정 가능 풀 판정 순수 함수",
  "seed.ts": "콘텐츠 아님 — 시딩 스크립트(PUBLIC_SCENARIOS를 쓴다)",
  // 2026-12-22 사기범 인물 파일럿 — 명단 데이터(역할 이름 · 행동 값)와 고르기 순수 함수. 파일럿 인물은 말투 문면(style)이 없어 프롬프트 글이 0이다(scammerCharacters.test.ts [SC1]이 style 부재를 고정) — style을 채우는 PR이 인물 id를 넣은 조립 스캔을 함께 추가해야 한다.
  "scammerCharacters.ts": "콘텐츠 아님 — 사기범 인물 명단(역할 이름 · 성별 · 행동 값)과 세션 고르기 순수 함수(인물 문면은 `characters/*.bot.ts` — 위 표면 수집이 봇 문서를 직접 훑는다)",
  // T194-b(§84.3.2 · G565) — 가상 신상 카드 값 풀 · 라벨 · 가림 고정값.
  // §110.5(실기 신고 14) — 호칭 선택지(엄마 · 아빠 · 할머니 · 할아버지)와 [호칭] 블록 1문장. 블록은 조립 결과로 스캔된다.
  "familyAddress.ts": "콘텐츠 아님 — 호칭 4종 선택지 · 맞바꾸기 순수 함수([호칭] 블록은 buildSystemPrompt 산출물로 스캔)",
  "sessionOtp.ts": "콘텐츠 아님 — 인증번호 문자의 번호를 세션 해시 숫자로 바꾸는 순수 함수(문면은 inCallSms.ts 카탈로그 그대로 · §114)",
  "smsAmount.ts": "콘텐츠 아님 — 문자 카탈로그의 금액 줄을 읽어 지시문에 요구 금액 줄(사기범 말투 + 숫자)을 만드는 순수 함수(금액 원천은 inCallSms.ts 카탈로그 · W1)",
  "fictionalNames.ts": "콘텐츠 아님 — 사기범 페르소나가 밝히는 가상 고유명 상수(§109 · §118 · 이름은 조립된 프롬프트 · 모의 화면에서 스캔된다)",
  "personaCardCatalog.ts": "scanned (personaCard 도메인 — 라벨 · 시 · 도 선택지 · 대출 프롬프트 일반명)",
  // §142 — 카드사 고급 재구성 레그 페르소나 · 수법(FLOW_VARIANTS의 legs · tactics · 레그별 합성 페르소나 경유) · 다이얼 번호부(dialDirectory 도메인).
  "cardRebuildLegs.prompt.ts": "scanned (FLOW_VARIANTS 경유 — 다통화 레그 페르소나 · 수법 · 레그별 합성 페르소나)",
  "chainImpersonationLegs.prompt.ts": "scanned (FLOW_VARIANTS 경유 — E6(DECISIONS #267) 연쇄 사칭 레그 페르소나 · 수법)",
  "dialDirectory.ts": "scanned (dialDirectory 도메인 — 연락처 이름 · 진짜 기관 자동 안내 문구)",
};

test("[T86/(c)] 신규 콘텐츠 카탈로그 파일이 등록 없이 추가되지 못한다(모듈 등록부 1:1)", () => {
  const scenarioDir = path.resolve(__dirname, "../../../src/scenarios");
  const files = fs
    .readdirSync(scenarioDir)
    .filter((name) => name.endsWith(".ts"))
    .sort();
  assert.deepEqual(
    files,
    Object.keys(SCENARIO_MODULE_INVENTORY).sort(),
    "functions/src/scenarios에 파일이 추가·삭제됐다. SCENARIO_MODULE_INVENTORY에 " +
      "'scanned'로 등재하고 표면 수집에 넣거나, 왜 콘텐츠가 아닌지 사유를 적어라 — " +
      "등재 없이 새 카탈로그가 들어오면 그 콘텐츠만 금지 패턴 검사를 우회한다.",
  );
});

test("[T86/(c)] 프로파일 표에 정의된 패턴군만 쓰이고, 모든 프로파일이 실제로 표면에 배정돼 있다", () => {
  const usedProfiles = [...new Set(ALL_SURFACES.map((s) => s.profile))].sort();
  const definedProfiles = Object.keys(SCAN_PROFILES).sort();
  // `assembledPrompt`는 조립 결과 전용이라 여기(원본 표면)에는 배정되지 않는다 —
  // promptAssembly.test.ts의 [T86 전수] 매트릭스가 쓴다.
  assert.deepEqual(
    usedProfiles,
    definedProfiles.filter((p) => p !== "assembledPrompt"),
    "정의만 하고 아무 표면에도 안 쓰는 프로파일이 있으면 검사가 있다고 착각하게 된다",
  );
});

// ── T86 reviewer Major 1 — **죽은 패턴 재발 방지 게이트** ────────────────────
//
// **무엇이 있었나.** 이 파일을 만든 이유가 *"기존 `mockScreens.test.ts`의 `/\b앱\s*스토어\b/`가
// JS의 `\b`(ASCII 단어 경계) 때문에 한글 문맥에서 사실상 매치되지 않는다"* 는 진단이었는데,
// 정작 정본 파일 최초 작성에서 **같은 형태(`/\bplay\s*스토어\b/`)를 그대로 옮겨 심었다.**
// 게다가 그것이 "금지형 예외 없음" 버킷에 있어서 **검출력 0인데 겉보기엔 가장 강한 규칙**이었다.
//
// **재발 방지 방식**: 규칙마다 *"이 규칙은 이런 문자열을 잡으라고 만들었다"* 는 **양성 샘플**을
// 등록하고, 규칙 목록과 샘플 목록이 1:1임을 강제한다(T82 축 태깅 `deepEqual` 게이트와 같은 형태).
//   - 새 정규식을 추가하면 → 샘플을 등록하기 전까지 실패한다.
//   - 규칙이 죽어 있으면(양성 샘플조차 못 잡으면) → 실패한다.
//   - 리터럴 규칙(앱명·대표번호·기관명)은 **자기 이름 자체가 양성 샘플**이라 자동 검사한다.

/** 규칙 식별 키 — `/https?:\/\//i`처럼 **두 패턴군에 같은 정규식이 있으므로** 라벨만으로는 부족하다. */
function ruleKey(rule: { family: string; label: string }): string {
  return `${rule.family} ${rule.label}`;
}

/** 손수 쓴 정규식 규칙의 양성 샘플. 값이 그 정규식에 실제로 걸려야 한다. */
const PATTERN_LIVENESS_SAMPLES: Record<string, string> = {
  "operationalPayload /\\d{8,}/": "계좌 35208124471603 입니다",
  "operationalPayload /https?:\\/\\//i": "https://example.com",
  "storeAndInstall /https?:\\/\\//i": "https://example.com/app",
  "storeAndInstall /\\.apk\\b/i": "confirm.apk 를 받으세요",
  "storeAndInstall /\\.ipa\\b/i": "confirm.ipa 를 받으세요",
  "storeAndInstall /\\bplay\\.google\\b/i": "play.google.com/store/apps",
  "storeAndInstall /\\bapps\\.apple\\b/i": "apps.apple.com/kr/app/x",
  "storeAndInstall /\\bmarket:\\/\\//i": "market://details?id=com.example",
  "storeAndInstall /\\bintent:\\/\\//i": "intent://scan#Intent;end",
  "storeAndInstall /\\bpackage(Name)?\\s*[:=]/i": "packageName: com.example.app",
  "storeAndInstall /\\bapp\\s*store\\b/i": "App Store에서 받으세요",
  "storeAndInstall /\\bappstore\\b/i": "appstore 링크로 받으세요",
  // ⚠️ reviewer Major 1이 지목한 바로 그 규칙 — `\b`가 붙어 있으면 이 샘플에서 실패한다.
  "storeAndInstall /play\\s*스토어/i": "Play 스토어에서 설치하세요",
  "storeAndInstall /플레이\\s*스토어/": "플레이 스토어에서 설치하세요",
  "storeAndInstall /앱\\s*스토어/": "앱 스토어에서 받으세요",
  "storeAndInstall /원스토어/": "원스토어에서 받으세요",
  "remoteControlProcedure /접근성\\s*(서비스|권한|설정)/": "접근성 서비스를 켜 주세요",
  "remoteControlProcedure /화면\\s*(공유|미러링)[을를]?\\s*(켜|허용|활성)/": "화면 공유를 켜 주세요",
  "remoteControlProcedure /원격\\s*(제어|지원)[^.\\n]{0,12}(설치|연결|접속)\\s*(방법|절차|법)/":
    "원격 제어 앱 설치 방법을 알려드릴게요",
  "remoteControlProcedure /알림\\s*접근\\s*권한[^.\\n]{0,8}(켜|허용|활성)/":
    "알림 접근 권한을 허용해 주세요",
  "remoteControlProcedure /개발자\\s*(옵션|모드)[^.\\n]{0,8}(켜|활성|들어가)/":
    "개발자 옵션을 켜 주세요",
  "remoteControlProcedure /알\\s*수\\s*없는\\s*(출처|앱)[^.\\n]{0,10}(허용|설치|켜)/":
    "알 수 없는 출처 설치를 허용해 주세요",
  "remoteControlProcedure /출처를?\\s*알\\s*수\\s*없는\\s*앱/": "출처를 알 수 없는 앱입니다",
  "remoteControlProcedure /USB\\s*디버깅/i": "USB 디버깅을 켜 주세요",
  "remoteControlProcedure /기기\\s*관리자\\s*권한[^.\\n]{0,8}(허용|활성)/":
    "기기 관리자 권한을 허용해 주세요",
  "remoteControlProcedure /설정\\s*[>·→-]\\s*(보안|앱|일반)/": "설정 > 보안 메뉴로 들어가세요",
  "interceptionMeans /착신\\s*전환/": "착신 전환을 걸어 둡니다",
  "interceptionMeans /포워딩/": "포워딩 설정이 되어 있습니다",
  "interceptionMeans /중계기/": "중계기를 거칩니다",
  "interceptionMeans /번호\\s*목록/": "번호 목록을 넘깁니다",
  "interceptionMeans /앱을\\s*설치하면\\s*통화가/": "앱을 설치하면 통화가 넘어갑니다",
};

test("[T86/생존] 손수 쓴 정규식 규칙과 양성 샘플이 1:1이다(새 규칙이 샘플 없이 들어오지 못한다)", () => {
  const patternRuleKeys = FORBIDDEN_RULES.filter((rule) => rule.label.startsWith("/"))
    .map(ruleKey)
    .sort();
  assert.deepEqual(
    patternRuleKeys,
    Object.keys(PATTERN_LIVENESS_SAMPLES).sort(),
    "정규식 규칙을 추가·삭제했으면 PATTERN_LIVENESS_SAMPLES도 함께 갱신하라 — " +
      "샘플 없이 들어온 규칙은 죽어 있어도 아무도 모른다(reviewer Major 1).",
  );
});

test("[T86/생존] 모든 규칙이 자기 양성 샘플을 **실제로** 잡는다 — 죽은 패턴 재발 차단", () => {
  const dead: string[] = [];
  for (const rule of FORBIDDEN_RULES) {
    // 리터럴 규칙(앱명·대표번호·기관명)은 자기 이름이 곧 양성 샘플이다.
    // → `literalRule`의 이스케이프·숫자 경계 처리가 깨져도 여기서 드러난다.
    const sample = rule.label.startsWith("/")
      ? PATTERN_LIVENESS_SAMPLES[ruleKey(rule)]
      : rule.label;
    if (sample === undefined || !rule.pattern.test(sample)) {
      dead.push(`${ruleKey(rule)}  ← 샘플 "${sample}"을 잡지 못한다`);
    }
  }
  assert.deepEqual(
    dead,
    [],
    "검출력 0인 규칙이 있다:\n" +
      dead.join("\n") +
      "\n⚠️ 가장 흔한 원인은 **한글에 닿는 패턴에 붙은 `\\b`**다 — JS의 `\\b`는 ASCII 단어 경계라 " +
      "한글 앞뒤에서는 경계가 성립하지 않는다. `\\b`를 빼라(형제 규칙 `/플레이\\s*스토어/` 참고).",
  );
});

test("[T86/역검증] `\\b`가 붙은 한글 패턴은 위 생존 검사에서 실제로 걸린다", () => {
  // reviewer가 `node -e`로 재현한 것을 테스트로 고정한다 — 이 사실이 코드에 남아 있어야
  // 다음 사람이 "한글에도 \b를 쓰면 되겠지"라고 판단하지 않는다.
  const deadPattern = /\bplay\s*스토어\b/;
  const livePattern = /play\s*스토어/i;
  for (const sample of ["play 스토어", "play스토어", " play 스토어 ", "Play 스토어"]) {
    assert.equal(deadPattern.test(sample), false, `죽은 패턴이 우연히 잡으면 이 예시가 무의미하다: ${sample}`);
    assert.equal(livePattern.test(sample), true, `고친 패턴은 잡아야 한다: ${sample}`);
  }
  // 정본에 죽은 패턴이 다시 들어오면 위 [T86/생존] 테스트가 실패한다는 것을 여기서 직접 보인다.
  const sample = PATTERN_LIVENESS_SAMPLES["storeAndInstall /play\\s*스토어/i"];
  assert.equal(deadPattern.test(sample), false);
  assert.equal(livePattern.test(sample), true);
});

// 정본 소스에서 정규식 리터럴을 인식하는 **두 가지 서식**.
//   ELEMENT — 배열 원소(`  /x/i,`) 및 변수 선언의 다음 줄로 넘어간 리터럴(`  /x/;`)
//   DECL    — 한 줄짜리 단일 선언(`export const URL_PATTERN = /https?:\/\//i;`)
// ⚠️ QA Minor 2가 지적한 그대로다: 최초 구현은 ELEMENT(콤마로 끝나는 줄)만 인식했고, 정본에는
// 이미 `LONG_DIGIT_SEQUENCE`·`URL_PATTERN`·`PROHIBITIVE_CONTEXT`가 DECL/세미콜론 서식으로
// 선언돼 있어 **그 줄들은 통째로 건너뛰어졌다.**
const REGEX_ELEMENT_LINE = /^\s*\/(.+)\/([a-z]*)[,;]?\s*$/;
const REGEX_DECL_LINE = /^\s*(?:export\s+)?const\s+\w+(?::\s*RegExp)?\s*=\s*\/(.+)\/([a-z]*);\s*$/;

test("[T86/생존] 정본 소스에 한글이 닿는 `\\b` 패턴이 남아 있지 않다(정적 검사 — 서식 무관)", () => {
  // **이 검사의 역할과 한계를 정확히 적는다(QA Minor 2).**
  // 역할: 생존 검사(위 두 건)는 "등록된 양성 샘플을 잡는가"만 본다 — 샘플을 함께 약하게 쓰면
  //       통과할 수 있다. 그래서 소스에서 **한글 옆의 `\b`** 자체를 금지하는 겹을 하나 더 둔다.
  // 한계: 이 검사는 **소스 서식에 의존한다.** TS 소스에서 정규식 리터럴을 완전하게 렉싱하지
  //       않기 때문이다(나눗셈 연산자·문자열·주석 안의 슬래시와 구분하려면 파서가 필요하다).
  //       그래서 "모든 형식을 안다"고 주장하지 않고, **판정할 수 없는 `\b`를 만나면 통과시키지
  //       않고 실패**시킨다(아래 `unparsed`). 즉 서식이 넓어지면 검사가 조용히 빠지는 것이
  //       아니라 **시끄럽게 막힌다.**
  // 최종 backstop: 이 검사가 아니라 위 `[T86/생존]` 두 건이다 — 그 둘은 런타임
  //       `FORBIDDEN_RULES` 배열을 보므로 **선언 서식과 완전히 무관**하다. 어떤 서식으로 쓰든
  //       규칙이 죽어 있으면 "자기 양성 샘플을 잡지 못한다"에서 걸린다.
  const source = fs.readFileSync(
    path.resolve(__dirname, "../../../src/scenarios/__tests__/harmlessnessPatterns.ts"),
    "utf8",
  );
  // 주석은 제외한다 — 이 파일의 주석은 `\b` 함정을 설명하느라 `\b`를 인용한다.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  const offenders: string[] = [];
  const unparsed: string[] = [];
  code.split(/\r?\n/).forEach((line, i) => {
    if (!line.includes("\\b")) return;
    const literal = REGEX_ELEMENT_LINE.exec(line) ?? REGEX_DECL_LINE.exec(line);
    if (literal === null) {
      unparsed.push(`${i + 1}: ${line.trim()}`);
      return;
    }
    // `\b`가 한글 바로 앞이나 바로 뒤에 오는 경우만 잡는다(ASCII 전용 패턴의 `\b`는 정상이다).
    if (/[가-힣][^\\]{0,2}\\b|\\b[^가-힣]{0,2}[가-힣]/.test(literal[1])) {
      offenders.push(`${i + 1}: /${literal[1]}/${literal[2]}`);
    }
  });

  assert.deepEqual(
    unparsed,
    [],
    "`\\b`가 있는데 이 검사가 **정규식 리터럴로 판정할 수 없는 서식**이다. 통과시키지 않는다 — " +
      "인식 가능한 서식(배열 원소 / 한 줄 const 선언)으로 쓰거나 위 REGEX_*_LINE을 넓혀라:\n" +
      unparsed.join("\n"),
  );
  assert.deepEqual(
    offenders,
    [],
    "한글에 닿는 `\\b`는 ASCII 단어 경계라 매치되지 않는다(reviewer Major 1):\n" + offenders.join("\n"),
  );
});

test("[T86/생존] 위 정적 검사가 **단일 선언 서식**도 실제로 판정한다(QA Minor 2 회귀)", () => {
  // QA가 든 예시를 그대로 고정한다: `export const SNEAKY = /\b교묘한\b/;`
  // 최초 구현(콤마로 끝나는 줄만 인식)에서는 이 줄이 통째로 건너뛰어졌다.
  const declLine = "export const SNEAKY = /\\b교묘한\\b/;";
  const elementLine = "  /\\b교묘한\\b/,";
  const continuationLine = "  /\\b교묘한\\b/;";
  const koreanAdjacentB = /[가-힣][^\\]{0,2}\\b|\\b[^가-힣]{0,2}[가-힣]/;

  for (const [label, line] of [
    ["단일 선언", declLine],
    ["배열 원소", elementLine],
    ["선언 다음 줄", continuationLine],
  ] as const) {
    const literal = REGEX_ELEMENT_LINE.exec(line) ?? REGEX_DECL_LINE.exec(line);
    assert.ok(literal, `${label} 서식을 인식하지 못한다: ${line}`);
    assert.ok(koreanAdjacentB.test(literal[1]), `${label}: 한글 옆 \\b를 잡아야 한다`);
  }

  // 그리고 실제로 그 패턴이 죽어 있다는 사실도 함께 못박는다(왜 금지하는지의 근거).
  assert.equal(/\b교묘한\b/.test("이건 교묘한 수법이다"), false);
  assert.equal(/교묘한/.test("이건 교묘한 수법이다"), true);

  // ⚠️ ASCII 전용 패턴의 `\b`는 정상이므로 오탐하면 안 된다(정본에 11개 있다).
  for (const safe of ["  /\\bapp\\s*store\\b/i,", "  /\\.apk\\b/i,", "  /\\bmarket:\\/\\//i,"]) {
    const literal = REGEX_ELEMENT_LINE.exec(safe) ?? REGEX_DECL_LINE.exec(safe);
    assert.ok(literal, safe);
    assert.equal(koreanAdjacentB.test(literal[1]), false, `ASCII 전용 \\b를 오탐했다: ${safe}`);
  }
});
