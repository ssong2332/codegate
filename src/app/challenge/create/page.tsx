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
import { Button, DisplayTitle, LoadingDots } from "@/components/ui";
import PersonaCardInputFields from "@/components/PersonaCardInputFields";
import ChallengeCustomFields, { CUSTOM_ADDRESS_ANCHOR_ID } from "@/components/ChallengeCustomFields";
import VoiceProfileList from "@/components/VoiceProfileList";
import {
  EMPTY_CUSTOM_FORM,
  buildChallengeCustomRequest,
  clearDraft,
  customBlocksSubmit,
  customErrorFor,
  customRowFor,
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
  const customBlocked = customRow ? customBlocksSubmit(custom, customRow, readNameValue) : false;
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
      } else if (customError) {
        // W6+c 6절 E1 ~ E6 — 맞춤 거부. 폼은 유지하고 그 칸 아래에 줄을 엹는다(받는 분 카드 분기 뒤 · 다른 failed-precondition 분기 앞).
        setCustomErrors({ [customError.slot]: customError.line });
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

  if (state === "no-scenario") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>시나리오 정보를 찾을 수 없습니다. 시나리오 선택부터 다시 시작해 주세요.</span>
        </p>
        <div className="w-full max-w-xs">
          <Button type="button" variant="secondary" onClick={() => router.push("/scenarios/voice")}>
            시나리오 선택으로
          </Button>
        </div>
      </main>
    );
  }

  if (state === "error-cap") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>
            동시에 만들 수 있는 챌린지 수를 초과했습니다. 기존 챌린지가 끝나거나 만료되면 다시
            만들 수 있어요.
          </span>
        </p>
        <div className="flex w-full max-w-xs flex-col gap-3">
          <Button type="button" onClick={() => router.push("/challenge/results")}>
            내 챌린지 목록 보기
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/")}>
            처음으로
          </Button>
        </div>
      </main>
    );
  }

  if (state === "error-advanced-only") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>{ADVANCED_ONLY_NOT_CHALLENGEABLE_LINE}</span>
        </p>
        <div className="w-full max-w-xs">
          <Button type="button" onClick={() => router.push("/scenarios/voice/generic")}>
            다른 시나리오 선택하기
          </Button>
        </div>
      </main>
    );
  }

  if (state === "error-escalation") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>이 시나리오는 아직 지인에게 보내는 챌린지를 지원하지 않습니다. 다른 시나리오를 선택해 주세요.</span>
        </p>
        <div className="w-full max-w-xs">
          <Button type="button" onClick={() => router.push("/scenarios/messenger")}>
            다른 시나리오 선택하기
          </Button>
        </div>
      </main>
    );
  }

  if (state === "success" && shareUrl) {
    const canNativeShare = typeof navigator !== "undefined" && "share" in navigator;
    const isCopied = copyLabel === "복사됨";
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 bg-page p-6">
        {/* UX D-141(시안 E2) — 링크가 만들어지면 모래 판이 아래에서 위로 차오른다(motion.css `.e2-fill-up` · reduced-motion이면 0).
            ⚠️ 앱은 링크를 만들 뿐 보내지 않는다 — 시안의 "보냈어요!" 대신 사실대로 "만들어졌습니다"를 쓴다. */}
        <header className="e2-fill-up -mx-6 -mt-6 flex flex-col gap-3 bg-sand px-6 pb-6 pt-10 text-ink">
          {/* 리뷰 Major — 48px에서는 "만들어졌습니다"(7음절)가 360폭 이하에서 넘친다(keep-all). 38px로 둔다. */}
          <DisplayTitle as="h1" size="xl" className="e2-rise">
            챌린지가 만들어졌습니다
          </DisplayTitle>
          <p className="e2-rise text-lg font-semibold leading-relaxed [word-break:keep-all]" style={{ ["--e2-i" as string]: 1 }}>
            아래 링크를 카카오톡·문자로 직접 붙여넣어 지인에게 보내 주세요. 앱이 대신 전송하지
            않습니다.
          </p>
        </header>

        {/* 링크 카드(챌린지 플로우.dc.html "화면 1" 재현). 발급된 링크는 스크린리더가 읽을 수
            있는 전체 텍스트로도 노출한다(아이콘 단독 금지) — 목업은 짧은 데모 id라 truncate를
            썼지만 실제 토큰은 길어서 break-all로 전체 노출을 유지한다(의도적 이탈). */}
        <div className="motion-reveal rounded-[8px] border-[1.5px] border-brand bg-brand-tint p-4">
          <div className="mb-2 flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand"
            >
              <svg width="11" height="11" viewBox="0 0 13 13" fill="none">
                <path
                  d="M2.5 7L5.2 9.7L10.5 3.5"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <p className="text-base font-bold text-brand">링크가 만들어졌어요</p>
          </div>
          <p
            role="status"
            className="break-all rounded-[10px] border border-line bg-white px-3.5 py-3 font-mono text-base text-ink"
          >
            {shareUrl}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[48px] flex-1 rounded-[8px] border-[1.5px] border-line bg-white px-4 text-[17px] font-semibold text-ink transition-colors hover:border-line-strong"
            >
              {copyLabel}
              {isCopied ? " ✓" : ""}
            </button>
            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleShare()}
                className="min-h-[48px] flex-1 rounded-[8px] bg-brand px-4 text-[17px] font-semibold text-white transition-colors hover:bg-brand-hover"
              >
                공유하기
              </button>
            )}
          </div>
          {/* AC-048/PRD.md — 무료 티어 링크 만료는 3일 확정치(functions/src/shared/constants.ts
              CHALLENGE_FREE_LINK_EXPIRY_MS). 목업 초안의 "7일"은 PRD 확정 전 값이라 반영하지 않음. */}
          {confirmLine && (
            <p className="mt-3 rounded-[8px] bg-neutral-tint px-3 py-2 text-[15px] leading-relaxed text-ink">{confirmLine}</p>
          )}
          <p className="mt-3 text-sm leading-relaxed text-ink-sub">
            링크는 3일 뒤 자동 만료돼요. 상대가 동의하기 전에는 아무 일도 일어나지 않아요.
          </p>
        </div>

        <div className="mt-2 flex flex-col gap-3">
          <Button type="button" variant="secondary" onClick={() => router.push("/challenge/results")}>
            내 챌린지 결과 보기
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/me")}>
            내 기록 · 목소리
          </Button>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="min-h-[48px] rounded-[8px] px-6 py-3 text-lg font-semibold text-ink-sub"
          >
            처음으로
          </button>
        </div>
      </main>
    );
  }

  // "form"·"submitting"·"error-issue" 공통 화면 — 입력 폼은 항상 보여주고, 발급 실패는 폼 위에
  // 재시도 안내로 얹는다(P-4, ScenarioListView의 sticky CTA + 에러 문구 패턴과 동일).
  // `w-full` — 난이도 화면과 같은 폭 규칙(내용 길이에 따라 폭이 바뀌지 않게, 2026-10-21 실기 신고).
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 bg-page p-6">
      <header className="flex flex-col gap-2 pt-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex min-h-[48px] w-fit items-center gap-1 rounded-lg px-2 -ml-2 text-lg font-medium text-ink-sub hover:bg-neutral-tint"
        >
          <span aria-hidden="true">←</span> 뒤로
        </button>
        <DisplayTitle as="h1" size="lg" className="e2-rise text-ink">
          챌린지 만들기
        </DisplayTitle>
        <p className="text-lg leading-relaxed text-ink-sub">
          지인에게 보일 표시 이름을 입력해 주세요. 「OOO님이 준비한{" "}
          {CHALLENGE_KIND_LABEL[challengeKind]}」 형태로 보이게 됩니다. 상대에게{" "}
          {CHALLENGE_KIND_SEND_DESCRIPTION[challengeKind]}.
        </p>
        {/* T72(UX-019 v1.11) — 발신자가 고른 난이도를 요약에 명시한다(P-22 동일 라벨). */}
        {difficultyLevel && (
          <p className="text-lg leading-relaxed text-ink">
            {scenario?.title ? `${scenario.title} · ` : ""}
            <strong className="font-bold">{DIFFICULTY_LABEL[difficultyLevel]}</strong> —{" "}
            {DIFFICULTY_SEND_DESCRIPTION[difficultyLevel]}
          </p>
        )}
      </header>

      {/* 고급 사전 고지 — "만들기" 전에 알린다. 난이도가 안전장치를 바꾸지 않는다는 사실도 함께
          적어 발신자가 오해하지 않게 한다(D-42/AC-065). */}
      {difficultyLevel === "advanced" && (
        <div className="rounded-[8px] border-[1.5px] border-caution/40 bg-caution-tint p-4">
          <p role="status" className="text-[17px] font-semibold leading-relaxed text-caution">
            <span aria-hidden="true">⚠ </span>
            {ADVANCED_SEND_NOTICE}
          </p>
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-semibold text-ink">표시 이름</span>
        <input
          type="text"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="예: 민수"
          disabled={isSubmitting}
          className="min-h-[52px] rounded-[8px] border-[1.5px] border-line-strong bg-white px-4 py-3 text-[18px] text-ink focus:border-brand focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50"
        />
      </label>

      {/* W6+c — 통화 내용 맞추기(가족 사고 · 손주 · 자녀 납치). 표시 이름 바로 아래 · 받는 분 카드 · 목소리 칸보다 위. */}
      {customRow && (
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
      )}

      {/* §88(UX D-131 (1)) — 표시 이름 칸 아래. 처음부터 펼침 · 세 칸 모두 비움(선택). */}
      {showPersonaInput && (
        <PersonaCardInputFields
          mode="send"
          kind={personaKind ?? undefined}
          value={personaForm}
          onChange={setPersonaForm}
          disabled={isSubmitting}
        />
      )}

      {/* §144 VP-UI — 보낼 목소리(보이스 clone만). VI1 없음 = 새로 녹음만 · VI2 목록 + 새로 녹음 · VI3 3개 = 새로 녹음 막힘. */}
      {needsVoice && (
        <fieldset className="flex flex-col gap-3" aria-describedby="voice-slot-help">
          <legend className="mb-1 text-[15px] font-semibold text-ink">보낼 목소리</legend>
          <p id="voice-slot-help" className="text-[15px] leading-relaxed text-ink-sub">
            저장한 목소리 중 하나를 고르거나 새로 녹음해 주세요. 목소리는 {VOICE_PROFILE_CAP}개까지 저장할 수 있어요.
          </p>
          {voiceProfiles === null && !voiceSlotError && (
            <p role="status" className="flex items-center gap-2 text-base text-ink-sub">
              <LoadingDots /> 저장한 목소리를 불러오는 중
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
          {voiceProfiles !== null && (
            <Button type="button" variant="secondary" onClick={handleRecordNew} disabled={!voiceSlot.canRecordNew || isSubmitting}>
              새로 녹음
            </Button>
          )}
          {voiceProfiles !== null && !voiceSlot.canRecordNew && (
            <p className="text-base text-ink-sub">하나를 지워야 새로 저장할 수 있어요.</p>
          )}
          {voiceSlotError && (
            <p role="alert" className="flex items-center gap-2 text-base text-danger">
              <span aria-hidden="true">⚠</span>
              <span>{voiceSlotError}</span>
            </p>
          )}
        </fieldset>
      )}

      {state === "error-persona" && personaError && (
        <p role="alert" className="flex items-center gap-2 text-base text-danger">
          <span aria-hidden="true">⚠</span>
          <span>{personaError}</span>
        </p>
      )}

      {state === "error-issue" && (
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>링크 발급에 실패했습니다. 다시 시도해 주세요.</span>
        </p>
      )}

      {customErrors.form && (
        <p role="alert" className="flex items-center gap-2 text-base text-danger">
          <span aria-hidden="true">⚠</span>
          <span>{customErrors.form}</span>
        </p>
      )}

      {addressMissing && <p className="text-base text-ink-sub">받는 분을 부를 호칭을 골라 주세요.</p>}

      <Button
        type="button"
        onClick={() => void handleCreate()}
        disabled={!displayName.trim() || isSubmitting || (needsVoice && !voiceSlot.selectedId) || customBlocked}
      >
        {isSubmitting ? (
          <span className="flex items-center justify-center gap-2" role="status">
            <LoadingDots />
            챌린지를 만드는 중
          </span>
        ) : (
          "챌린지 만들기"
        )}
      </Button>
    </main>
  );
}
