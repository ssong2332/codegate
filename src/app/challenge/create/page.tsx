"use client";

// UX-019 챌린지 만들기·공유 링크 (Track A/C, T36, AC-041/044/048/049).
//
// Entry: 시나리오 → 난이도(UX-029) → 이 화면(`?scenarioId=...`). §144(DECISIONS #257) — 딥보이스(clone)
// 시나리오는 이 화면의 '보낼 목소리' 칸에서 저장한 목소리 프로필을 고르거나 '새로 녹음'한다. 녹음 → clone/wait가
// 프로필을 저장하고 `&voiceProfileId=`로 이 화면에 돌아온다(예전 error-clone 안내 → 녹음 우회 경로는 없앴다).
// createChallenge가 서버에서 그 프로필(본인 · 만료 전 · 녹음 있음)을 다시 확인한다.
//
// D-20(docs/UX.md) — 앱이 카톡/문자를 대신 전송하지 않는다. navigator.share(OS 공유 시트)가 있으면
// 그걸 쓰고, 없으면 링크 텍스트 노출 + Clipboard API 복사로 폴백한다(P-14, 침묵 실패 금지).
//
// **T49(#20 · MVP #20 · AC-051) — 메신저 챌린지 지원**: 이 화면은 이제 보이스 clone·메신저
// 비에스컬레이션 시나리오 양쪽에서 재사용된다(UX-026 "지인에게 보내기"가 두 채널 공통으로 이
// 화면에 도착, D-30). `createChallenge` 요청 자체는 무변경(scenarioId+displayName) — 서버가
// scenario.channel로 채널을 정하므로 이 화면은 표시 문구만 채널 인지로 분기한다. 신규 에러 상태
// "error-escalation"은 서버가 에스컬레이션 가능 메신저 시나리오를 failed-precondition(reason:
// "escalation_not_supported")으로 거부할 때만 나타난다 — 기존 "error-clone"(보이스 클론 미완료)과
// 같은 HttpsError code(failed-precondition)라 `details.reason`으로 구분한다.
//
// **T72(#26 · UX-019 v1.11 · D-41/D-42 · AC-064)**: 발신자가 UX-029에서 고른 **난이도**를 요약에
// 명시하고 `createChallenge`로 함께 보낸다. **고급이면 "상대가 강한 압박을 겪게 됩니다"를 만들기
// 전에 고지**한다(발신자가 지인에게 무엇을 보내는지 알고 보내게 하는 것 — AC-040 사전 동의 취지의
// 발신 측 대응). ⚠️ 난이도는 활성 챌린지 상한(AC-049)·링크 토큰(AC-048)·결과 열람 범위(AC-043/055)를
// 포함해 **어떤 안전·정책 판정도 바꾸지 않는다**(D-42) — 화면 골격·에러 분기 전부 무변경이다.
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createChallenge, deleteVoiceProfile } from "@/lib/api";
import { useCurrentUser } from "@/lib/auth";
import { getSelectedDifficultyLevel, setExperienceMode, setSelectedScenarioId } from "@/lib/recording";
import { fetchVoiceProfiles } from "@/lib/voices/fetchStoredVoices";
import {
  VOICE_PROFILE_CAP,
  resolveVoiceSlot,
  type VoiceProfileSummary,
} from "@/lib/voices/voiceProfileConsent";
import {
  ADVANCED_ONLY_NOT_CHALLENGEABLE_LINE,
  ADVANCED_ONLY_NOT_CHALLENGEABLE_REASON,
  ADVANCED_SEND_NOTICE,
  DIFFICULTY_NOT_ALLOWED_REASON,
  DIFFICULTY_LABEL,
  DIFFICULTY_SEND_DESCRIPTION,
  type DifficultyLevel,
} from "@/lib/difficulty";
import { scenarios } from "@/content/scenarios";
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import { INVITE_DOUBT_LINES, INVITE_LINK_PREVIEW, inviteSentence } from "@/lib/challenge/inviteCopy";
import { SITE_URL } from "@/lib/seo/publicPages";
import PersonaCardInputFields from "@/components/PersonaCardInputFields";
import ChallengeCustomFields, { CUSTOM_ADDRESS_ANCHOR_ID, CUSTOM_DEMAND_ROW_ID } from "@/components/ChallengeCustomFields";
import VoiceProfileList from "@/components/VoiceProfileList";
import {
  EMPTY_CUSTOM_FORM,
  buildChallengeCustomRequest,
  clearDraft,
  customBlocksSubmit,
  customErrorFor,
  customRowFor,
  formProblems,
  levelOrDefault,
  loadDraft,
  reconcileForm,
  saveDraft,
  shareConfirmLine,
  type CustomErrorSlot,
  type CustomForm,
} from "@/lib/challenge/customization";
import {
  EMPTY_PERSONA_CARD_FORM,
  PERSONA_REGION_OPTIONS,
  readNameValue,
  personaCardErrorLine,
  personaCardInputVisible,
  personaCardKindFor,
  personaInvalidLine,
  readPersonaCardForm,
  type PersonaCardForm,
  type PersonaCardInput,
} from "@/lib/personacard/personaCardInput";
import { useSubView } from "@/lib/motion/useSubView";
import { InviteNote, InvitePic } from "../InviteScene";
import "./create.css";

const SCREEN = "s-invite s-create";
/** 서버 상한(functions/src/shared/constants.ts CHALLENGE_DISPLAY_NAME_MAX_LENGTH)과 같다 — 넘기면 링크 만들기가 실패한다. */
const DISPLAY_NAME_MAX_LENGTH = 50;

type PageState =
  | "no-scenario"
  | "form"
  | "submitting"
  | "success"
  | "error-cap"
  | "error-escalation"
  | "error-advanced-only"
  | "error-issue"
  // §88(UX D-131 (3)) — 받는 분 정보 형식 오류(화면 사전 확인 · 서버 거부 공통). 폼은 그대로 두고 1줄만 얹는다.
  | "error-persona";

function getFunctionsErrorInfo(err: unknown): { code: string | null; reason: string | null } {
  if (!err || typeof err !== "object") return { code: null, reason: null };
  const code =
    "code" in err && typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : null;
  const details = "details" in err ? (err as { details?: unknown }).details : undefined;
  const reason =
    details &&
    typeof details === "object" &&
    details !== null &&
    "reason" in details &&
    typeof (details as { reason?: unknown }).reason === "string"
      ? (details as { reason: string }).reason
      : null;
  return { code, reason };
}

// T56(#23, D-33, AC-058) — 이 화면이 다루는 챌린지는 이제 3종: clone(딥보이스)·generic-voice(기본
// AI 음성, 신규)·messenger. 종류별 카피를 구분한다(발신자가 "내 목소리가 가는지, 기본 음성이
// 가는지, 메시지가 가는지"를 명확히 인지해야 하기 때문 — clone만 AC-041 복제 음성 유출 차단 대상).
type ChallengeKind = "clone" | "generic-voice" | "messenger";

function resolveChallengeKind(scenario: { channel?: string; voiceMode?: string } | undefined): ChallengeKind {
  if (scenario?.channel === "messenger") return "messenger";
  return scenario?.voiceMode === "generic" ? "generic-voice" : "clone";
}

const CHALLENGE_KIND_LABEL: Record<ChallengeKind, string> = {
  clone: "딥보이스 체험",
  "generic-voice": "기본 AI 음성 체험",
  messenger: "메신저피싱 체험",
};

// 표시이름 입력 화면(form)의 안내 문구 — clone="내 목소리(딥보이스)로 걸려오는 전화를 보냅니다",
// generic-voice="기본 AI 음성으로 걸려오는 전화를 보냅니다", messenger="메시지(카톡/문자)를
// 보냅니다"(D-33 그대로).
const CHALLENGE_KIND_SEND_DESCRIPTION: Record<ChallengeKind, string> = {
  clone: "내 목소리(딥보이스)로 걸려오는 전화를 보냅니다",
  "generic-voice": "기본 AI 음성으로 걸려오는 전화를 보냅니다",
  messenger: "메시지(카톡/문자)를 보냅니다",
};

/** 아직 못 채운 칸 → 아래 단추의 말. */
const MISSING_LABEL = {
  name: "이름을 적어 주세요",
  address: "부를 호칭을 골라 주세요",
  demand: "금액을 확인해 주세요",
  "known-name": "받는 분 이름을 확인해 주세요",
  voice: "보낼 목소리를 골라 주세요",
} as const;

/** UX D-188 — 한 번에 하나씩 묻는다. 물을 것이 없는 단계는 아예 없다(문자 · 기본 음성은 이름만). */
type Step = "name" | "call" | "voice";
const STEP_LABEL: Record<Step, string> = { name: "내 이름", call: "통화 내용", voice: "목소리" };
const STEP_OF = { name: "name", address: "call", demand: "call", "known-name": "call", voice: "voice" } as const satisfies Record<keyof typeof MISSING_LABEL, Step>;

export default function ChallengeCreatePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scenarioId = searchParams.get("scenarioId");
  const scenario = scenarioId ? scenarios[scenarioId] : undefined;
  const challengeKind = resolveChallengeKind(scenario);

  // UX-029에서 확정된 값을 마운트 시 1회만 읽는다(다른 드릴다운 소비자와 동일한 peek 패턴).
  // 힌트가 없으면(직접 URL 진입 등) 요약에 난이도를 표기하지 않고 필드도 보내지 않는다 —
  // 서버가 중급으로 확정하며, 근거 없는 난이도 표기를 만들지 않는다.
  const [difficultyLevel] = useState<DifficultyLevel | null>(() => getSelectedDifficultyLevel());

  const [displayName, setDisplayName] = useState("");
  const [state, setState] = useState<PageState>(scenarioId ? "form" : "no-scenario");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copyLabel, setCopyLabel] = useState("복사");
  // §88(UX D-131 (1)) — 받는 분 정보(선택 · 기본 비움). 고급 × 대상 4종일 때만 그린다.
  const [personaForm, setPersonaForm] = useState<PersonaCardForm>(EMPTY_PERSONA_CARD_FORM);
  const [personaError, setPersonaError] = useState<string | null>(null);
  // W6+c — 통화 내용 맞추기(가족 사고 · 손주 · 자녀 납치만). 대상 밖 시나리오 = 묶음 0 · 요청 필드 부재(종전).
  const customRow = customRowFor(scenarioId);
  const customLevel = levelOrDefault(difficultyLevel);
  const [custom, setCustom] = useState<CustomForm>(EMPTY_CUSTOM_FORM);
  const [customErrors, setCustomErrors] = useState<Partial<Record<CustomErrorSlot, string>>>({});
  const [purposeResetNote, setPurposeResetNote] = useState(false);
  const [confirmLine, setConfirmLine] = useState<string | null>(null);
  // 문서 8절 S1 ~ S5 — 녹음 화면을 다녀와도 표시 이름 · 받는 분 카드 · 맞춤 값을 이 탭에서 되살린다(복원 끝난 뒤에만 저장).
  const [draftReady, setDraftReady] = useState(false);
  const draftScenarioRef = useRef<string | null>(null);
  useEffect(() => {
    if (!scenarioId) return;
    (async () => {
      let storage: Storage | null = null;
      try {
        storage = window.sessionStorage;
      } catch {
        storage = null;
      }
      const saved = loadDraft(storage, scenarioId, PERSONA_REGION_OPTIONS, Object.keys(EMPTY_PERSONA_CARD_FORM));
      draftScenarioRef.current = scenarioId;
      if (saved) {
        setDisplayName(saved.displayName);
        setPersonaForm({ ...EMPTY_PERSONA_CARD_FORM, ...saved.persona });
        const row = customRowFor(scenarioId);
        if (row) {
          const reconciled = reconcileForm(saved.custom, row, levelOrDefault(getSelectedDifficultyLevel()));
          setCustom(reconciled.form);
          setPurposeResetNote(reconciled.purposeReset);
        }
      }
      setDraftReady(true);
    })();
  }, [scenarioId]);
  useEffect(() => {
    if (!draftReady || !scenarioId || draftScenarioRef.current !== scenarioId || state === "success") return;
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
    saveDraft(storage, scenarioId, difficultyLevel, { displayName, persona: { ...personaForm }, custom });
  }, [draftReady, scenarioId, difficultyLevel, displayName, personaForm, custom, state]);
  const changeCustom = (next: CustomForm) => {
    setCustom(next);
    setCustomErrors({});
    setPurposeResetNote(false);
  };
  const customBlocked = customRow ? customBlocksSubmit(custom, customRow, readNameValue, customLevel) : false;
  const addressMissing = Boolean(customRow && customRow.addresses.length > 0 && !custom.address);

  // §144(DECISIONS #257) 판정표 VI — 보낼 목소리 칸(보이스 clone만). 녹음에서 돌아오면 `?voiceProfileId=`가 골라져 있다.
  const { user } = useCurrentUser();
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceProfileSummary[] | null>(null);
  const [profileNowMs, setProfileNowMs] = useState(0);
  const [wantedProfileId, setWantedProfileId] = useState<string | null>(() => searchParams.get("voiceProfileId"));
  const [voiceSlotError, setVoiceSlotError] = useState<string | null>(null);
  const [deletingProfileId, setDeletingProfileId] = useState<string | null>(null);
  const needsVoice = challengeKind === "clone";
  const [profileReload, setProfileReload] = useState(0);
  const loadVoiceProfiles = () => setProfileReload((n) => n + 1);
  useEffect(() => {
    if (!needsVoice || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await fetchVoiceProfiles(user.uid);
        if (cancelled) return;
        setVoiceProfiles(list);
        setProfileNowMs(Date.now());
      } catch {
        if (!cancelled) setVoiceSlotError("저장한 목소리를 불러오지 못했습니다. 새로고침해 주세요.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsVoice, user, profileReload]);
  const voiceSlot = resolveVoiceSlot(voiceProfiles ?? [], wantedProfileId, profileNowMs);

  const handleRecordNew = () => {
    // 녹음 → clone/wait가 이 시나리오의 만들기 화면으로 돌아오게 하는 두 힌트(cloneReadyRoute 판정표 send 행).
    if (scenarioId) setSelectedScenarioId(scenarioId);
    setExperienceMode("send");
    router.push("/onboarding/record");
  };

  const handleDeleteProfile = async (profile: VoiceProfileSummary) => {
    setDeletingProfileId(profile.profileId);
    try {
      await deleteVoiceProfile({ profileId: profile.profileId });
      if (wantedProfileId === profile.profileId) setWantedProfileId(null);
      loadVoiceProfiles();
    } catch {
      setVoiceSlotError("목소리를 지우지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setDeletingProfileId(null);
    }
  };
  const showPersonaInput = personaCardInputVisible(scenarioId, difficultyLevel, scenario?.channel);
  // §93(UX D-136) — 시나리오 카드 종류가 칸 · 안내 · 오류 문면을 정한다(시나리오를 바꾸면 그 종류 칸만 보낸다).
  const personaKind = personaCardKindFor(scenarioId);

  const isSubmitting = state === "submitting";

  const steps: Step[] = ["name", ...(customRow || showPersonaInput ? (["call"] as const) : []), ...(needsVoice ? (["voice"] as const) : [])];
  // 녹음을 마치고 돌아오면(`voiceProfileId`) 고르던 목소리 단계에서 잇는다.
  const { view: step, go: goStep, back: backStep } = useSubView<Step>(needsVoice && searchParams.get("voiceProfileId") ? "voice" : "name");
  const stepAt = steps.indexOf(step);
  const lastStep = stepAt === steps.length - 1;
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    stepTitleRef.current?.focus({ preventScroll: true });
  }, [step]);

  // UX D-178 — 긴 폼의 맨 아래에서 누르므로, 링크가 만들어지면 맨 위의 제목부터 읽게 한다.
  const nameRef = useRef<HTMLInputElement>(null);
  const doneTitleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (state !== "success") return;
    window.scrollTo(0, 0);
    doneTitleRef.current?.focus({ preventScroll: true });
  }, [state]);

  // 아래 단추는 아직 못 채운 칸을 말하고, 누르면 그 칸으로 데려간다. 채워야 만들기 단추로 바뀐다(막는 조건은 그대로).
  const problems = customRow ? formProblems(custom, customRow, readNameValue, customLevel) : null;
  const missing: keyof typeof MISSING_LABEL | null = !displayName.trim()
    ? "name"
    : addressMissing
      ? "address"
      : problems?.demand
        ? "demand"
        : problems?.name
          ? "known-name"
          : needsVoice && !voiceSlot.selectedId
            ? "voice"
            : null;
  // 마지막 단계에서는 앞에서 빠진 것까지, 그 전에는 이 단계의 것만 본다.
  const missingHere = missing && (lastStep || STEP_OF[missing] === step) ? missing : null;
  const handleShowMissing = () => {
    if (missing && STEP_OF[missing] !== step) return goStep(STEP_OF[missing]);
    if (missing === "demand") document.getElementById(CUSTOM_DEMAND_ROW_ID)?.click();
    if (missing === "address") setCustomErrors({ address: "받는 분을 부를 호칭을 골라 주세요." });
    if (missing === "known-name") setCustom((c) => ({ ...c, knownOpen: true }));
    // 펼쳐진 칸이 그려진 뒤에 찾는다.
    window.requestAnimationFrame(() => {
      const target =
        missing === "name"
          ? nameRef.current
          : missing === "address"
            ? document.getElementById(CUSTOM_ADDRESS_ANCHOR_ID)
            : missing === "voice"
              ? document.getElementById("voice-slot")
              : document.querySelector<HTMLElement>('.cust [aria-invalid="true"]');
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
      if (target instanceof HTMLInputElement) target.focus({ preventScroll: true });
    });
  };

  const handleCreate = async () => {
    if (!scenarioId || !displayName.trim() || isSubmitting) return;
    if (needsVoice && !voiceSlot.selectedId) return;
    if (customBlocked) return;
    // §88 — 입력 블록이 보일 때만 읽는다. 형식 오류면 만들지 않고 1줄로 알린다.
    let personaCardInput: PersonaCardInput | undefined;
    if (showPersonaInput) {
      const read = readPersonaCardForm(personaForm, undefined, personaKind ?? undefined);
      if (!read.ok) {
        setPersonaError(personaInvalidLine(personaKind));
        setState("error-persona");
        if (step !== "call") goStep("call");
        return;
      }
      personaCardInput = read.input;
    }
    setPersonaError(null);
    setCustomErrors({});
    const challengeCustom = buildChallengeCustomRequest(scenarioId, custom, customLevel, readNameValue);
    setState("submitting");
    try {
      const result = await createChallenge({
        scenarioId,
        displayName: displayName.trim(),
        ...(difficultyLevel ? { difficultyLevel } : {}),
        ...(personaCardInput ? { personaCardInput } : {}),
        ...(needsVoice && voiceSlot.selectedId ? { voiceProfileId: voiceSlot.selectedId } : {}),
        ...(challengeCustom ? { challengeCustom } : {}),
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      // T37이 실제 사용자2 진입 화면(UX-021)을 이 경로에 만들 예정이다 — 지금은 토큰 발급/공유
      // 메커니즘만 준비하고, 이 링크는 아직 존재하지 않는 페이지를 가리킨다(구현 보고서 참고).
      setShareUrl(`${origin}/challenge/join?token=${encodeURIComponent(result.shareToken)}`);
      setCopyLabel("복사");
      // 문서 9절 C1 ~ C7 — 이 화면에만 · 저장하지 않는다. S5 — 성공하면 저장값(받는 분 이름 포함)을 지운다.
      const known = challengeCustom?.knownInfo;
      setConfirmLine(
        shareConfirmLine(scenarioId, result.challengeCustom, known ? { recipientName: Boolean(known.recipientName), region: Boolean(known.region), placeKind: Boolean(known.placeKind) } : null),
      );
      try {
        clearDraft(window.sessionStorage);
      } catch {
        // 비차단.
      }
      setState("success");
    } catch (err) {
      const { code, reason } = getFunctionsErrorInfo(err);
      const personaLine = personaCardErrorLine(reason, personaKind);
      const customError = customErrorFor(reason);
      if (personaLine) {
        // §88 — 서버의 받는 분 정보 거부(형식 · 대상 밖). 아래 failed-precondition 분기와 섞이지 않게 먼저 가른다.
        setPersonaError(personaLine);
        setState("error-persona");
        if (step !== "call") goStep("call");
      } else if (customError) {
        // W6+c 6절 E1 ~ E6 — 맞춤 거부. 폼은 유지하고 그 칸 아래에 줄을 엹는다(받는 분 카드 분기 뒤 · 다른 failed-precondition 분기 앞).
        setCustomErrors({ [customError.slot]: customError.line });
        if (customError.slot !== "form" && step !== "call") goStep("call");
        if (customError.slot === "address") {
          setCustom((c) => ({ ...c, address: null }));
          window.requestAnimationFrame(() => document.getElementById(CUSTOM_ADDRESS_ANCHOR_ID)?.scrollIntoView({ block: "center" }));
        } else if (customError.slot === "purpose") {
          setCustom((c) => ({ ...c, purposeTag: null }));
          setPurposeResetNote(true);
        } else if (customError.slot === "relation") {
          setCustom((c) => ({ ...c, relation: null }));
        } else if (customError.slot === "name") {
          setCustom((c) => ({ ...c, knownOpen: true }));
        }
        setState("form");
      } else if (code === "functions/resource-exhausted") {
        setState("error-cap");
      } else if (code === "functions/failed-precondition" && reason === "escalation_not_supported") {
        setState("error-escalation");
      } else if (
        code === "functions/failed-precondition" &&
        (reason === ADVANCED_ONLY_NOT_CHALLENGEABLE_REASON || reason === DIFFICULTY_NOT_ALLOWED_REASON)
      ) {
        // T191 S5(D-107 · C-2) — 고급 전용 시나리오 거부. 아래 "error-clone"(클론 미완료)으로 떨어지면 엉뚱한
        // 안내가 나간다 — 같은 failed-precondition이라 `details.reason`으로 먼저 가른다.
        setState("error-advanced-only");
      } else if (code === "functions/failed-precondition" && reason === "voice_profile_required") {
        // §144 VU1 — 고른 목소리가 없거나 만료 · 삭제됐다. 안내 화면으로 보내지 않고 칸 안에서 다시 고르게 한다.
        setVoiceSlotError("고른 목소리를 쓸 수 없습니다. 다른 목소리를 고르거나 새로 녹음해 주세요.");
        setWantedProfileId(null);
        loadVoiceProfiles();
        setState("form");
      } else {
        setState("error-issue");
      }
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyLabel("복사됨");
    } catch {
      setCopyLabel("복사에 실패했습니다 — 링크를 직접 선택해 복사해 주세요");
    }
  };

  const handleShare = async () => {
    if (!shareUrl) return;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({
          title: `${CHALLENGE_KIND_LABEL[challengeKind]} 챌린지`,
          url: shareUrl,
        });
        return;
      } catch {
        // 사용자가 공유 시트를 취소한 경우 등 — 복사 버튼이 여전히 유효한 대안이라 조용히 무시한다.
        return;
      }
    }
    // 공유 시트 미지원 브라우저 폴백(P-14, 침묵 실패 금지) — 복사로 대체한다.
    await handleCopy();
  };

  const bar = (
    <DrillBar onBack={() => router.back()}>
      <b>보낼 링크 만들기</b>
    </DrillBar>
  );

  if (state === "no-scenario") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          {bar}
          <DrillState kind="error" title="시나리오 정보를 찾을 수 없습니다." body="시나리오 선택부터 다시 시작해 주세요.">
            <button type="button" className="go" onClick={() => router.push("/scenarios/voice")}>
              시나리오 선택으로
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  if (state === "error-cap") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          {bar}
          <DrillState kind="error" title="동시에 만들 수 있는 훈련 수를 넘었습니다." body="보낸 훈련이 끝나거나 만료되면 다시 만들 수 있어요.">
            <button type="button" className="go" onClick={() => router.push("/challenge/results")}>
              보낸 훈련 목록 보기
            </button>
            <button type="button" className="txt" onClick={() => router.push("/")}>
              처음으로
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  if (state === "error-advanced-only") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          {bar}
          <DrillState kind="error" title={ADVANCED_ONLY_NOT_CHALLENGEABLE_LINE}>
            <button type="button" className="go" onClick={() => router.push("/scenarios/voice/generic")}>
              다른 시나리오 선택하기
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  if (state === "error-escalation") {
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="post">
          {bar}
          <DrillState kind="error" title="이 시나리오는 아직 지인에게 보낼 수 없습니다." body="다른 시나리오를 선택해 주세요.">
            <button type="button" className="go" onClick={() => router.push("/scenarios/messenger")}>
              다른 시나리오 선택하기
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  const messenger = challengeKind === "messenger";
  const sender = displayName.trim();
  /** 받는 분이 보게 될 화면 — 장식이다(이름을 적기 전에는 견본 이름이 흐리게만 보이고, 값으로도 낭독으로도 나가지 않는다). */
  const preview = (writing: boolean) => (
    <>
      <InvitePic />
      <InviteNote name={sender} messenger={messenger} writing={writing} />
      <h3>
        {INVITE_DOUBT_LINES.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </h3>
      {sender && <p className="far">{sender}님께 먼저 전화해서 직접 보낸 게 맞는지 물어보세요.</p>}
    </>
  );

  /** 받는 분의 대화방에 도착하는 모습(장식). */
  const linkMessage = (
    <div className="linkmsg" aria-hidden="true">
      <div className="og">{INVITE_LINK_PREVIEW.image}</div>
      <div className="meta">
        <b>{INVITE_LINK_PREVIEW.title}</b>
        <span>{new URL(SITE_URL).host}</span>
      </div>
    </div>
  );

  if (state === "success" && shareUrl) {
    const canNativeShare = typeof navigator !== "undefined" && "share" in navigator;
    const isCopied = copyLabel === "복사됨";
    const copyFailed = !isCopied && copyLabel !== "복사";
    return (
      <Drill className={SCREEN} themeColor="#FFFFFF">
        <main className="done">
          {bar}
          <div className="see" aria-hidden="true">
            <div className="scene room">{preview(true)}</div>
          </div>
          <div className="wrap">
            {/* ⚠️ 앱은 링크를 만들 뿐 보내지 않는다 — 사실대로 "만들어졌습니다"를 쓴다. */}
            <div className="t">
              <h1 ref={doneTitleRef} tabIndex={-1} className="h2">
                링크가 만들어졌습니다
              </h1>
              <p>
                아래 링크를 카카오톡·문자로 <b>직접 붙여넣어</b> 지인에게 보내 주세요. 앱이 대신 전송하지 않습니다.
              </p>
            </div>
            <p className="from">
              보내는 사람 <b>{sender}</b>
            </p>
            {/* 발급된 링크는 스크린리더가 읽을 수 있는 전체 텍스트로도 노출한다(아이콘 단독 금지 · 줄이지 않는다). */}
            <p className="say me url" role="status">
              {shareUrl}
            </p>
            {linkMessage}
            <div className="acts">
              {canNativeShare && (
                <button type="button" className="go" onClick={() => void handleShare()}>
                  공유하기
                </button>
              )}
              <button type="button" className={canNativeShare ? "btn2" : "go"} onClick={() => void handleCopy()}>
                <span>
                  {isCopied ? (
                    <>
                      복사됨 <span aria-hidden="true">✓</span>
                    </>
                  ) : (
                    "링크 복사"
                  )}
                </span>
              </button>
              {copyFailed && (
                <p role="alert" className="err">
                  <span>{copyLabel}</span>
                </p>
              )}
            </div>
            {/* AC-048/PRD.md — 무료 티어 링크 만료는 3일 확정치(functions/src/shared/constants.ts
                CHALLENGE_FREE_LINK_EXPIRY_MS). */}
            <div className="say2">
              {confirmLine && <p className="confirm">{confirmLine}</p>}
              <p>
                링크는 <b>3일 뒤 자동 만료</b>돼요. 상대가 동의하기 전에는 아무 일도 일어나지 않아요.
              </p>
            </div>
            <nav className="links" aria-label="다음에 볼 곳">
              <button type="button" className="txt" onClick={() => router.push("/challenge/results")}>
                보낸 훈련 결과 보기
              </button>
              <button type="button" className="txt" onClick={() => router.push("/me")}>
                내 기록 · 목소리
              </button>
              <button type="button" className="txt" onClick={() => router.push("/")}>
                처음으로
              </button>
            </nav>
          </div>
        </main>
      </Drill>
    );
  }

  // "form"·"submitting"·"error-issue" 공통 화면 — 입력 폼은 항상 보여주고, 발급 실패는 폼 아래에
  // 재시도 안내로 얹는다(P-4, ScenarioListView의 sticky CTA + 에러 문구 패턴과 동일).
  return (
    <Drill className={SCREEN} themeColor="#FFFFFF">
      <main className="make">
        <div className="left">
          <DrillBar onBack={() => (stepAt > 0 ? backStep(steps[stepAt - 1]) : router.back())}>
            <h1 className="h3">보낼 링크 만들기</h1>
          </DrillBar>
          <div className={`ph ${step === "name" ? "" : "past"}`} aria-hidden="true">
            <div className="wrap wide">
              <p className="cap">받는 분에게는 이 링크가 도착하고</p>
              {linkMessage}
              <p className="cap">열면 이 화면이 나와요</p>
            </div>
            <div className="wrap hold">
              <div className="see">
                <div className="scene room" onClick={() => nameRef.current?.focus()}>
                  {preview(false)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="right">
          {steps.length > 1 && (
            <ol className="steps wrap" aria-label="만드는 순서">
              {steps.map((name, i) => (
                <li key={name} className={i < stepAt ? "ok" : i === stepAt ? "on" : undefined} aria-current={i === stepAt ? "step" : undefined}>
                  {i + 1} {STEP_LABEL[name]}
                </li>
              ))}
            </ol>
          )}
          <div className="wrap form">
            {step === "name" && (
              <>
                <h2 ref={stepTitleRef} tabIndex={-1} id="challenge-name-title">
                  받는 분에게 보일 내 이름
                </h2>
                <p className="sub">받는 분이 링크를 열면 이 이름이 적힌 쪽지가 나와요.</p>
                <label className="field big">
                  <input
                    ref={nameRef}
                    type="text"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="예: 민수"
                    autoComplete="off"
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    aria-labelledby="challenge-name-title"
                    aria-describedby="challenge-name-help"
                    disabled={isSubmitting}
                  />
                </label>
                <p id="challenge-name-help" className="sr-only">
                  「OOO님이 {inviteSentence(messenger)}」 형태로 보이게 됩니다.
                </p>
              </>
            )}
            {/* W6+c — 통화 내용 맞추기(가족 사고 · 손주 · 자녀 납치). 표시 이름 바로 아래 · 받는 분 카드 · 목소리 칸보다 위. */}
            {step === "call" && customRow && (
              <div className="cust">
                <ChallengeCustomFields
                  scenarioId={scenarioId as string}
                  level={customLevel}
                  value={custom}
                  onChange={changeCustom}
                  readName={readNameValue}
                  errors={customErrors}
                  purposeResetNote={purposeResetNote}
                  disabled={isSubmitting}
                />
              </div>
            )}

            {/* §88(UX D-131 (1)) — 표시 이름 칸 아래. 처음부터 펼침 · 세 칸 모두 비움(선택). */}
            {step === "call" && showPersonaInput && (
              <PersonaCardInputFields
                mode="send"
                kind={personaKind ?? undefined}
                value={personaForm}
                onChange={setPersonaForm}
                disabled={isSubmitting}
              />
            )}

            {/* §144 VP-UI — 보낼 목소리(보이스 clone만). VI1 없음 = 새로 녹음만 · VI2 목록 + 새로 녹음 · VI3 3개 = 새로 녹음 막힘. */}
            {step === "voice" && (
              <div id="voice-slot" className="blk" role="group" aria-labelledby="voice-slot-title" aria-describedby="voice-slot-help">
                <h2 id="voice-slot-title" ref={stepTitleRef} tabIndex={-1}>
                  보낼 목소리
                </h2>
                <p id="voice-slot-help" className="sub">
                  저장한 목소리를 고르거나 새로 녹음해 주세요. {VOICE_PROFILE_CAP}개까지 저장할 수 있어요.
                </p>
                {voiceProfiles === null && !voiceSlotError && (
                  <p role="status" className="load">
                    <Wait />
                    저장한 목소리를 불러오는 중
                  </p>
                )}
                <VoiceProfileList
                  profiles={voiceSlot.profiles}
                  nowMs={profileNowMs}
                  onDelete={(profile) => void handleDeleteProfile(profile)}
                  deletingId={deletingProfileId}
                  disabled={isSubmitting}
                  select={{
                    selectedId: voiceSlot.selectedId,
                    onSelect: (profileId) => {
                      setWantedProfileId(profileId);
                      setVoiceSlotError(null);
                    },
                  }}
                />
                {voiceSlotError && (
                  <p role="alert" className="err">
                    <span>{voiceSlotError}</span>
                  </p>
                )}
                {voiceProfiles !== null && (
                  <button
                    type="button"
                    className="btn2 rec"
                    onClick={handleRecordNew}
                    disabled={!voiceSlot.canRecordNew || isSubmitting}
                  >
                    새로 녹음
                  </button>
                )}
                {voiceProfiles !== null && !voiceSlot.canRecordNew && (
                  <p className="sub full">
                    하나를 지워야 새로 저장할 수 있어요.
                  </p>
                )}
              </div>
            )}

            {lastStep && (
              /* T72(UX-019 v1.11) — 발신자가 고른 난이도를 요약에 명시한다(P-22 동일 라벨). */
              <div className="what">
                <p>
                  <b>
                    {[scenario?.title, difficultyLevel && DIFFICULTY_LABEL[difficultyLevel]].filter(Boolean).join(" · ")}
                  </b>
                  {difficultyLevel && ` — ${DIFFICULTY_SEND_DESCRIPTION[difficultyLevel]}`}
                </p>
                <p>상대에게 {CHALLENGE_KIND_SEND_DESCRIPTION[challengeKind]}.</p>
                {/* 고급 사전 고지 — "만들기" 전에 알린다. 난이도가 안전장치를 바꾸지 않는다는 사실도 함께
                    적어 발신자가 오해하지 않게 한다(D-42/AC-065). */}
                {difficultyLevel === "advanced" && (
                  <p role="status" className="err">
                    <span>{ADVANCED_SEND_NOTICE}</span>
                  </p>
                )}
              </div>
            )}

            {state === "error-persona" && personaError && (
              <p role="alert" className="err">
                <span>{personaError}</span>
              </p>
            )}

            {state === "error-issue" && (
              <p role="alert" className="err">
                <span>링크 발급에 실패했습니다. 다시 시도해 주세요.</span>
              </p>
            )}

            {customErrors.form && (
              <p role="alert" className="err">
                <span>{customErrors.form}</span>
              </p>
            )}
          </div>

          <div className="foot">
            <div className="wrap">
              {missingHere && !isSubmitting ? (
                <button type="button" className="go" aria-disabled="true" onClick={handleShowMissing}>
                  {MISSING_LABEL[missingHere]}
                </button>
              ) : !lastStep ? (
                <button type="button" className="go" onClick={() => goStep(steps[stepAt + 1])}>
                  다음
                </button>
              ) : (
                <button
                  type="button"
                  className="go"
                  onClick={() => void handleCreate()}
                  disabled={!displayName.trim() || isSubmitting || (needsVoice && !voiceSlot.selectedId) || customBlocked}
                >
                  {isSubmitting ? (
                    <>
                      <span role="status">링크를 만드는 중</span>
                      <Wait />
                    </>
                  ) : (
                    "링크 만들기"
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </Drill>
  );
}
