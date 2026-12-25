"use client";

// UX-029 난이도 선택 — 초급/중급/고급 (T72, docs/UX.md UX-029/D-41~D-43/P-12/P-22,
// docs/PRD.md AC-064/065/066/067, Architecture.md §15.3).
//
// **드릴다운의 마지막 단계**다(D-41): 유형(UX-015) → 체험/발송(UX-026) → [보이스+발송]방식(UX-016)
// → 시나리오(UX-017/UX-024) → **난이도(이 화면)** → 세션 생성 또는 UX-019(챌린지 만들기).
// 난이도를 시나리오 **뒤**에 둔 이유: 난이도는 "어떤 상황인가"가 아니라 "그 상황을 얼마나 세게
// 겪을 것인가"라 시나리오를 정한 뒤에 물어야 의미가 서며, 앞에 두면 "난이도가 시나리오 목록을
// 필터링한다"는 오해를 준다(난이도는 어떤 시나리오도 감추지 않는다).
//
// **이 화면이 하류 Exit를 통째로 넘겨받았다.** 예전에는 시나리오 목록 화면(ScenarioListView·
// scenarios/messenger)이 곧바로 createSession/challenge 라우팅을 했다 — 난이도가 "생성 직전"
// 단계이므로 그 분기 로직을 여기로 옮겼다(세션/챌린지 생성 지점이 한 곳으로 모여 난이도가 어느
// 경로에서도 누락될 수 없다). 분기 판정 자체(send/self, 에스컬레이션 여부, 채널)는 이관 전과
// **동일한 규칙**이며 새로 만든 판정은 없다.
//
// ⚠️ **AC-065(난이도 무게이팅)** — 이 화면은 어떤 안전장치도 건드리지 않는다: 동의 게이트(서버
// createSession의 consents 확인)·상시 종료(AC-006)·합성/모의 표식(AC-022)·사전 고지(AC-012)·
// 2인 안전제약(AC-040/042/043)은 세 난이도에서 완전히 동일하다. 고급 선택 시 **고지가 늘어날
// 뿐**(아래 ADVANCED_*_NOTICE) 어떤 컨트롤도 숨기거나 완화하지 않는다.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSession, getBeginnerBriefing, wakeCallBackend } from "@/lib/api";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VOICE_ENGINE_COPY, voiceEngineErrorLine, voiceEngineOptionVisible, type VoiceEngineChoice } from "@/lib/voiceEngine/voiceEngine";
import {
  clearPendingSession,
  getExperienceMode,
  getOrCreatePendingSessionId,
  getSelectedScenarioId,
  setOpeningAudioUrl,
  setOpeningMessageText,
  setSelectedDifficultyLevel,
  setSelectedScenarioId,
} from "@/lib/recording";
import {
  ADVANCED_ONLY_LINE,
  ADVANCED_SELF_NOTICE,
  ADVANCED_SEND_NOTICE,
  DIFFICULTY_NOT_ALLOWED_REASON,
  SCENARIO_MERGED_LINE,
  SCENARIO_MERGED_REASON,
  PRE_SESSION_BURDEN_NOTICE,
  DIFFICULTY_LABEL,
  DIFFICULTY_SELF_DESCRIPTION,
  DIFFICULTY_SEND_DESCRIPTION,
  DIFFICULTY_SUMMARY,
  RECOMMENDED_DIFFICULTY_LEVEL,
  SCENARIO_TRAIT_LABEL,
  readFunctionsErrorReason,
  selectableDifficultyLevels,
  type DifficultyLevel,
} from "@/lib/difficulty";
import { scenarios, GENERIC_VOICE_ID, needsVoiceSelect } from "@/content/scenarios";
import { Badge, BoundaryPanel, Button, CtaPanel, LineIcon, LoadingDots, PenText } from "@/components/ui";
import SelectScreenHeader from "@/components/SelectScreenHeader";
import TrainingPrepScreen from "@/components/TrainingPrepScreen";
import { withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { LIST_PREVIEW, PEN_LEVEL_NOTE, penSentence } from "@/lib/design/listPreview";
import { scenarioOpening } from "@/lib/design/scenarioOpening";
import { ENTRY_BOARD_MS, PREP_ALL_DONE, advancePrepDone, entryBoardCopy } from "@/lib/design/e2Prep";
import PersonaCardInputFields from "@/components/PersonaCardInputFields";
import CardAccountFields from "@/components/CardAccountFields";
import {
  CARD_ACCOUNT_COPY,
  EMPTY_CARD_ACCOUNT_FORM,
  readCardAccountForm,
  cardAccountRequestFields,
  saveCardAccount,
  type CardAccount,
  type CardAccountForm,
} from "@/lib/bankapp/withdrawAccounts";
import {
  EMPTY_PERSONA_CARD_FORM,
  personaCardErrorLine,
  personaCardInputVisible,
  personaCardKindFor,
  personaInvalidLine,
  readPersonaCardForm,
  type PersonaCardForm,
  type PersonaCardInput,
} from "@/lib/personacard/personaCardInput";
import {
  FAMILY_ADDRESS_INVALID_LINE,
  FAMILY_ADDRESS_INVALID_REASON,
  FAMILY_ADDRESS_LABEL,
  FAMILY_ADDRESS_REQUIRED_LINE,
  familyAddressOptionsFor,
  familyAddressPickLine,
  setSelectedFamilyAddress,
  type FamilyAddressTerm,
} from "@/lib/familyAddress";

type PageState = "ready" | "starting" | "start-error" | "difficulty-fallback";

export default function DifficultySelectPage() {
  const router = useRouter();
  // 직전 단계에서 확정된 시나리오·모드. lazy initializer로 마운트 시 1회만 읽는다(다른 드릴다운
  // 화면과 동일 패턴 — 이 앱은 정적 export라 하이드레이션 불일치가 없다).
  const [scenarioId] = useState<string | null>(() => getSelectedScenarioId());
  const [isSendMode] = useState<boolean>(() => getExperienceMode() === "send");

  // T191 S5(UX-029 v1.34 (3) · D-104) — 고급 전용 시나리오는 고급 카드 1장이 **처음부터 선택된 상태**다. 그 밖은 기본 강조값(중급)이
  // 골라져 있다(D-175 — UX-029 States "처음 오는 사용자가 무엇을 고를지 몰라 멈추지 않게").
  const [selected, setSelected] = useState<DifficultyLevel>(() =>
    scenarioId && scenarios[scenarioId]?.advancedOnly === true ? "advanced" : RECOMMENDED_DIFFICULTY_LEVEL,
  );
  const pickedRef = useRef(false);
  const [state, setState] = useState<PageState>("ready");
  const [startError, setStartError] = useState<string | null>(null);
  const [appliedLevel, setAppliedLevel] = useState<DifficultyLevel | null>(null);
  const [pendingDestination, setPendingDestination] = useState<string | null>(null);
  // §88(UX D-131 (1)) — "이번 훈련 속 내 정보"(선택 · 기본 비움). 고급 × 대상 4종 × self일 때만 그린다(send는 UX-019가 받는다).
  const [personaForm, setPersonaForm] = useState<PersonaCardForm>(EMPTY_PERSONA_CARD_FORM);
  // ⭐ 2026-11-08(사용자 결정 D1 ①) — 같은 카드 블록의 거래 은행 · 잔액(서버로 보내지 않는다 — 이 탭에만 · 판정표 K).
  const [cardAccountForm, setCardAccountForm] = useState<CardAccountForm>(EMPTY_CARD_ACCOUNT_FORM);
  // UX D-141 (5) — 세션이 만들어지면 훈련 화면으로 가기 전에 진입 경계 판("지금부터 훈련")을 잠깐(1.2초) 보인다.
  // ⛔ 받기 탭의 동기 오디오 잠금 해제(primeCallAudio)는 통화 화면 안의 "준비됐어요" · 받기 탭에서 일어나므로 이 판과 무관하다
  //    (이 판은 그 전 화면에서 끝난다 — 훈련 화면 코드 무변경).
  const [entryBoardTo, setEntryBoardTo] = useState<string | null>(null);
  // §100(UX D-143) — 서버가 실제로 끝낸 준비 단계 수(createSession 스트리밍 조각 · 최종 응답만 올린다 — 시간으로 올리지 않는다).
  const [prepDone, setPrepDone] = useState(0);
  // 리뷰 Minor — "바로 시작"과 타이머가 겹쳐도 한 번만 간다.
  const enteredRef = useRef(false);
  const enterTraining = useCallback(
    (destination: string) => {
      if (enteredRef.current) return;
      enteredRef.current = true;
      router.push(destination);
    },
    [router],
  );
  useEffect(() => {
    if (!entryBoardTo) return;
    const timer = window.setTimeout(() => enterTraining(entryBoardTo), ENTRY_BOARD_MS);
    return () => window.clearTimeout(timer);
  }, [entryBoardTo, enterTraining]);

  // 초급 사전 브리핑(D-43/AC-066) — **세션 시작 전**에만 보여준다. 대화 중 실시간 판정 표시가
  // 아니다(D-6 유지). 실패는 비차단(P-4): 브리핑을 못 받아도 난이도 선택·진행은 그대로 된다.
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [briefingSignals, setBriefingSignals] = useState<string[] | null>(null);
  const [briefingError, setBriefingError] = useState(false);

  const scenario = scenarioId ? scenarios[scenarioId] : undefined;
  const isAdvancedOnly = scenario?.advancedOnly === true;
  // T194-a(Architecture.md §84.4.1 C-1 · UX D-124 ① · PRD AC-046 읽기 고지) — **고른 난이도까지 본** 술어 하나를 버튼 말 · 낭독 ·
  // 이동 · 준비 화면이 함께 본다. 택배 문자는 고급만, 자녀 사칭은 본인 체험에서 가지 않는다(고른 목소리가 쓰이지 않는다).
  const goesToVoiceSelect = !isSendMode && needsVoiceSelect(scenario, selected);
  // T191 S5(UX 계약 C-9 · D-106) — 부담 고지는 고급 고지 **바로 아래**(고급이 선택돼 있을 때만).
  const showBurdenNotice = scenario?.preSessionBurdenNotice === true && selected === "advanced";
  // §88(UX D-131 (1)) — self 모드에서만(send의 받는 분 정보는 UX-019가 받는다).
  const showPersonaInput = !isSendMode && personaCardInputVisible(scenarioId, selected, scenario?.channel);
  // §93(UX D-136) — 시나리오 카드 종류가 칸 · 안내 · 오류 문면을 정한다(자녀 칸은 자녀 납치 협박에만).
  const personaKind = personaCardKindFor(scenarioId);
  // §110.5(실기 신고 14 · UX D-150 (5)) — 가족 사칭 시나리오의 호칭(self만 · 고르기 전에는 시작 불가 — 성별을 짐작하지 않는다).
  const familyAddressOptions = isSendMode ? undefined : familyAddressOptionsFor(scenarioId);
  const [familyAddress, setFamilyAddress] = useState<FamilyAddressTerm | null>(null);
  const familyAddressPending = Boolean(familyAddressOptions) && !familyAddress;
  // T-EL2 판정표 VO — 유료(`users/{uid}.voicePremium` · 서버 전용 필드 · 읽기만) 사용자에게만 "사기범 목소리" 선택지. 기본 = 기본 목소리.
  const { user } = useCurrentUser();
  const [voicePremium, setVoicePremium] = useState(false);
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngineChoice>("chirp");
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (!cancelled) setVoicePremium(snap.get("voicePremium") === true);
      } catch {
        // 읽기 실패 = 선택지 숨김(기본 목소리 · 비차단)
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);
  const showVoiceEngine = voiceEngineOptionVisible({ premium: voicePremium, channel: scenario?.channel, voiceMode: scenario?.voiceMode, isSendMode });
  // T-TTS3 ② 판정표 PW1 — 난이도를 고르는 동안 통화 서버 인스턴스를 깨운다(음성 통화 시나리오만).
  useEffect(() => {
    if (scenario && scenario.channel !== "messenger") wakeCallBackend();
  }, [scenario]);
  useEffect(() => {
    // UX 계약 C-10 — 이벤트는 종류만(시나리오 ID · 수법 0).
    if (showBurdenNotice) console.info(JSON.stringify({ event: "burden_notice_shown" }));
  }, [showBurdenNotice]);

  // UX D-141 (3) — 고른 뒤 아래 시작 칸이 설명을 가리면 설명이 보이는 만큼 내린다. 고른 칸이 화면 위로 밀려날 만큼은
  // 내리지 않는다. 처음 들어왔을 때(아직 누르지 않음)는 움직이지 않는다. reduced-motion이면 즉시 이동.
  // 호칭 칸(§113.1 · UX D-151 (1))은 시작 칸 안에 있어 가려질 수 없다.
  useEffect(() => {
    if (!pickedRef.current) return;
    const timer = window.setTimeout(() => {
      const panel = document.querySelector<HTMLElement>(`[data-panel-key="${selected}"]`);
      const detail = document.querySelector<HTMLElement>("[data-difficulty-detail]");
      const bar = document.querySelector<HTMLElement>("[data-start-bar]");
      if (!panel || !detail || !bar) return;
      const overlap = detail.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      if (overlap <= 0) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: Math.min(overlap + 12, panel.getBoundingClientRect().top), behavior: reduced ? "auto" : "smooth" });
    }, 60);
    return () => window.clearTimeout(timer);
    // 오류 줄이 붙어 시작 칸이 커질 때도 다시 잰다.
  }, [selected, startError]);

  const handleSelect = (level: DifficultyLevel) => {
    pickedRef.current = true;
    setSelected(level);
    // 난이도를 바꾸면 열려 있던 초급 브리핑은 접는다(다른 난이도에는 해당 없는 정보).
    if (level !== "beginner") setBriefingOpen(false);
  };

  const handleToggleBriefing = useCallback(async () => {
    if (!scenarioId) return;
    if (briefingOpen) {
      setBriefingOpen(false);
      return;
    }
    setBriefingOpen(true);
    if (briefingSignals) return; // 이미 받아 둔 값 재사용.
    setBriefingError(false);
    try {
      const { signals } = await getBeginnerBriefing({ scenarioId });
      setBriefingSignals(signals);
    } catch {
      setBriefingError(true);
    }
  }, [scenarioId, briefingOpen, briefingSignals]);

  /** self·보이스 / self·메신저(목소리 선택으로 가지 않는 것)의 세션 생성 — 난이도만 추가된 기존 로직 그대로. */
  const startSelfSession = async (
    level: DifficultyLevel,
    sid: string,
    personaCardInput: PersonaCardInput | undefined,
    cardAccount: CardAccount | undefined,
  ) => {
    const isMessenger = scenario?.channel === "messenger";
    // "시작" = 새 훈련의 시작점. 직전 훈련을 "훈련 종료" 없이 빠져나온 경우 이전 사전 세션 id가
    // 남아 있을 수 있어 여기서 비우고 새 id를 발급한다(이관 전 ScenarioListView의 검증된 판단).
    // ⚠️ clearPendingSession은 난이도 힌트도 함께 지우므로, 지운 **뒤에** 이번 선택을 다시 심는다.
    clearPendingSession();
    setSelectedScenarioId(sid);
    setSelectedDifficultyLevel(level);
    const sessionId = getOrCreatePendingSessionId();
    if (!sessionId) return;
    // 판정표 K5 — 카드의 거래 은행 · 잔액은 이 탭에도(세션 id와 함께 · 값 없음 = 지움 · 화면 내 계좌 원천).
    saveCardAccount(sessionId, cardAccount);
    // 2026-11-09 판정표 RQ — 기관형이면 요청에도 싣는다(실제 은행 = "real" 표시만 · 협박형 = 0).
    const accountFields = cardAccountRequestFields(cardAccount, personaKind === "identity");
    const personaRequest = personaCardInput || accountFields ? { ...personaCardInput, ...accountFields } : undefined;

    const result = await createSession(
      {
        sessionId,
        scenarioId: sid,
        voiceId: GENERIC_VOICE_ID,
        difficultyLevel: level,
        ...(isMessenger ? { channel: "messenger" as const, surface: scenario?.surface } : {}),
        // §88 — 넣은 칸이 있을 때만 싣는다(비면 필드 부재 = 카드 0 = 사기범이 이름 · 생년월일을 묻는다).
        ...(personaRequest ? { personaCardInput: personaRequest } : {}),
        // §110.5 — 호칭(대상 시나리오만 · 부재 = 종전 문면).
        ...(familyAddressOptions && familyAddress ? { familyAddress } : {}),
        // T-EL2 — 프리미엄을 고른 때만(부재 = 기본 Chirp · 옛 서버와 같다).
        ...(showVoiceEngine && voiceEngine === "elevenlabs" ? { voiceEngine } : {}),
      },
      (stage) => setPrepDone((done) => advancePrepDone(done, stage)),
    );
    // 응답이 왔다 = 모든 준비 단계가 끝났다(옛 서버처럼 조각이 0개여도 참).
    setPrepDone(PREP_ALL_DONE);
    // 오프닝 재생 힌트는 보이스 경로에서만 쓴다(메신저는 텍스트 전용 — 이관 전 동작 그대로).
    if (!isMessenger) {
      if (result.openingAudioUrl) setOpeningAudioUrl(result.openingAudioUrl);
      if (result.openingMessage.text) setOpeningMessageText(result.openingMessage.text);
    }

    const destination = isMessenger ? "/session/messenger" : "/session/play";
    // AC-064 "조용히 임의 난이도로 진행하지 않는다" — 서버가 확정한 값이 내가 고른 값과 다르면
    // (전달 누락·enum 밖) 곧바로 넘어가지 않고 무엇으로 진행되는지 1줄로 알린 뒤 사용자가 잇게 한다.
    if (result.difficultyLevel !== level) {
      setAppliedLevel(result.difficultyLevel);
      setPendingDestination(destination);
      setState("difficulty-fallback");
      return;
    }
    setEntryBoardTo(destination);
  };

  const handleStart = async () => {
    if (!scenarioId || state === "starting") return;
    // §88(UX D-131 (3)) — 입력 블록이 보일 때만 읽는다(숨은 칸의 값은 보내지 않는다). 형식 오류면 진행하지 않고 1줄로 알린다.
    let personaCardInput: PersonaCardInput | undefined;
    if (showPersonaInput) {
      const read = readPersonaCardForm(personaForm, undefined, personaKind ?? undefined);
      if (!read.ok) {
        setStartError(personaInvalidLine(personaKind));
        return;
      }
      personaCardInput = read.input;
    }
    // 판정표 K1 ~ K4 — 같은 블록이 보일 때만 읽는다.
    let cardAccount: CardAccount | undefined;
    if (showPersonaInput) {
      const read = readCardAccountForm(cardAccountForm);
      if (!read.ok) {
        setStartError(CARD_ACCOUNT_COPY.invalid);
        return;
      }
      cardAccount = read.card;
    }
    if (familyAddressOptions && !familyAddress) {
      setStartError(FAMILY_ADDRESS_REQUIRED_LINE);
      return;
    }
    // 목소리 선택 · 클론 대기 화면이 세션을 만들 때 읽는다(대상 밖 = 지운다 — 다른 시나리오의 값이 남지 않게).
    setSelectedFamilyAddress(familyAddressOptions ? familyAddress : null);
    setState("starting");
    setStartError(null);
    setPrepDone(0);
    try {
      if (isSendMode) {
        // (send) UX-019 챌린지 만들기 — 그 화면이 난이도를 요약에 명시하고 createChallenge로 넘긴다.
        setSelectedDifficultyLevel(selected);
        router.push(`/challenge/create?scenarioId=${encodeURIComponent(scenarioId)}`);
        return;
      }
      if (goesToVoiceSelect) {
        // (self·메신저 에스컬레이션 가능) UX-025 목소리 선택이 세션 생성을 마무리한다(D-25).
        // 난이도는 목소리 선택보다 **앞**이다(UX-024 v1.11 갱신) — 여기서 확정해 힌트로 넘긴다.
        setSelectedScenarioId(scenarioId);
        setSelectedDifficultyLevel(selected);
        router.push("/scenarios/messenger/voice-select");
        return;
      }
      await startSelfSession(selected, scenarioId, personaCardInput, cardAccount);
    } catch (err) {
      // T191 S5(UX 계약 C-2 · UX-029 v1.34 (3)) — 서버의 고급 전용 거부는 같은 1줄로 알린다(⛔ 중급 폴백 0).
      // 재시도는 그대로 같은 버튼이다(P-4).
      // §88 — 서버의 내 정보 거부(형식 · 대상 밖)는 D-131 (3) 문면으로 알린다.
      const reason = readFunctionsErrorReason(err);
      // T-EL2 EL2 · EL5 — 프리미엄 거절은 선택을 기본으로 되돌리고 1줄로 알린다(같은 버튼으로 다시 시작).
      const voiceEngineLine = voiceEngineErrorLine(reason ?? undefined);
      if (voiceEngineLine) {
        setVoiceEngine("chirp");
        setStartError(voiceEngineLine);
        setState("ready");
        return;
      }
      // §92(UX D-135) — 합쳐진 시나리오(옛 화면 캐시에서 고른 경우)는 서버가 `scenario-merged`로 거부한다.
      setStartError(
        reason === DIFFICULTY_NOT_ALLOWED_REASON
          ? ADVANCED_ONLY_LINE
          : reason === FAMILY_ADDRESS_INVALID_REASON
            ? FAMILY_ADDRESS_INVALID_LINE
          : reason === SCENARIO_MERGED_REASON
            ? SCENARIO_MERGED_LINE
            : (personaCardErrorLine(reason, personaKind) ?? "훈련을 시작하지 못했습니다. 다시 시도해 주세요."),
      );
      setState("ready");
    }
  };

  // 시나리오 맥락이 없으면(직접 URL 진입·세션스토리지 소실) 시나리오 선택부터 다시 시작한다.
  if (!scenarioId || !scenario) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 bg-page p-8 text-center">
        <p role="alert" className="flex items-center gap-2 text-lg text-danger">
          <span aria-hidden="true">⚠</span>
          <span>시나리오 정보를 찾을 수 없습니다. 시나리오 선택부터 다시 시작해 주세요.</span>
        </p>
        <div className="w-full max-w-xs">
          <Button type="button" onClick={() => router.push("/scenarios")}>
            처음부터 다시 고르기
          </Button>
        </div>
      </main>
    );
  }

  const isMessenger = scenario.channel === "messenger";
  const typeLabel = isMessenger ? "메신저피싱" : "보이스피싱";
  const modeLabel = isSendMode ? "지인에게 보내기" : "본인이 체험";
  const advancedNotice = isSendMode ? ADVANCED_SEND_NOTICE : ADVANCED_SELF_NOTICE;

  const description = (level: DifficultyLevel) =>
    isSendMode ? DIFFICULTY_SEND_DESCRIPTION[level] : DIFFICULTY_SELF_DESCRIPTION[level];
  const startLabel = goesToVoiceSelect ? "다음: 목소리 고르기" : isSendMode ? "다음: 보낼 링크 만들기" : `${DIFFICULTY_LABEL[selected]}으로 연습 시작하기`;
  const opening = scenarioOpening(scenarioId, scenario);
  const pen = LIST_PREVIEW[scenarioId]?.pen;

  // UX D-141 (5) — 진입 경계 판. 판을 누르면 기다리지 않고 바로 간다.
  if (entryBoardTo) {
    const copy = entryBoardCopy(isMessenger ? "messenger" : "voice");
    return (
      <main className="mx-auto w-full max-w-xl">
        {/* 리뷰 Major/Minor — 판으로 포커스를 옮겨 바로 읽히게 하고, 넘기기는 판 아래 버튼(버튼 안에 제목을 넣지 않는다). */}
        <BoundaryPanel
          tone="enter"
          title={copy.title}
          focusOnMount
          footer={
            <button
              type="button"
              onClick={() => enterTraining(entryBoardTo)}
              className="mx-[26px] mb-[calc(env(safe-area-inset-bottom)+24px)] min-h-[56px] rounded-[8px] border-2 border-white/70 px-5 text-[18px] font-bold text-white"
            >
              바로 시작
            </button>
          }
        >
          {copy.lines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </BoundaryPanel>
      </main>
    );
  }

  // UX D-141 (5) · D-143(§100) — 셀프 세션을 만드는 동안 준비 화면을 화면 전체에 그린다. 서버가 실제로 끝낸 준비 단계만
  // 체크한다(경과 초 · 예상 시간 · 진행률 0 — D-134). 보내기 · 목소리 선택으로 가는 메신저는 곧바로 다음 화면으로 가므로 그리지 않는다.
  if (state === "starting" && !isSendMode && !goesToVoiceSelect) {
    return (
      <TrainingPrepScreen
        meta={`${typeLabel} · ${scenario.title} · ${DIFFICULTY_LABEL[selected]}`}
        scenarioId={scenarioId}
        channel={isMessenger ? "messenger" : "voice"}
        doneCount={prepDone}
        difficultyLabel={DIFFICULTY_LABEL[selected]}
        difficultyNote={DIFFICULTY_SELF_DESCRIPTION[selected]}
      />
    );
  }

  // UX D-175(확정 시안) — 통화 첫마디에 그은 붉은 펜이 난이도에 따라 짙어지고 사라진다. 난이도는 이름 + 한 줄(요약)인 세 칸 중 하나.
  // 시작 칸은 문서 흐름 끝에 붙는다(sticky) — 아래로 내리면 고급 고지 · 내 정보 칸 · 미리 보기가 가리지 않고 모두 보인다.
  return (
    // 실기 신고(2026-10-21) — `w-full`: body가 flex 열이라 `mx-auto`만 있으면 폭이 내용 길이를 따라간다. 난이도와
    // 펼침 블록(고급 고지 · 내 정보)에 상관없이 max-w 안에서 늘 같은 폭이 되게 고정한다(스크롤바 폭은 globals.css).
    <main className="drilldown-step mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-page lg:max-w-5xl">
      {/* 단계 표시(P-12 #2) — 지금까지의 선택 경로를 텍스트로 안내한다. */}
      <SelectScreenHeader
        step={<>{typeLabel} › {modeLabel} › {scenario.title} › 난이도</>}
        name={withoutSurface(withoutRepeat(scenario.title, scenario.fraudType))}
        title={isSendMode ? <>상대가 어느 정도로<br />겪을까요?</> : <>어느 정도로<br />연습해 볼까요?</>}
      />

      {opening && (
        <div data-level={selected} className="px-[22px] pb-4 [word-break:keep-all]">
          <p className="text-[16px] text-ink-sub">{isMessenger ? "첫 메시지 예시" : "통화 첫마디 예시"}</p>
          {isMessenger ? (
            <p className="mt-1.5 w-fit rounded-[4px_16px_16px_16px] border border-panel-line bg-surface px-4 pt-2.5 pb-3 text-[19px] font-medium leading-[1.5]">
              <PenText text={opening} pen={pen} className="pen-grade motion-reduce:transition-none" />
            </p>
          ) : (
            <p className="mt-0.5 max-w-[10.4em] text-[clamp(24px,7.2vw,28px)] font-bold leading-[1.42] tracking-[-0.03em] lg:max-w-none [@media(max-height:740px)]:max-w-none [@media(max-height:740px)]:text-[22px]">
              “<PenText text={penSentence(opening, pen)} pen={pen} className="pen-grade motion-reduce:transition-none" />”
            </p>
          )}
          <p className="mt-2.5 text-[17px] font-semibold text-danger">{PEN_LEVEL_NOTE[isMessenger ? "messenger" : "voice"][selected]}</p>
        </div>
      )}

      {/* T191 S5(UX-029 v1.34 (3)) — 고급 전용: 판 위 1줄 · 고급 1장만(초급 · 중급 판은 비활성 표시도 0). */}
      {isAdvancedOnly && <p className="px-[22px] pb-3 text-lg font-semibold text-ink [word-break:keep-all]">{ADVANCED_ONLY_LINE}</p>}
      {/* T-EL2 판정표 VO — 유료 사용자만 · 음성 통화 · 복제 아님. 난이도 카드 위 켬/끔 토글(난이도를 고르기 전에도 보인다). */}
      {showVoiceEngine && (
        <div data-voice-engine className="px-[22px] pb-3">
          <button
            type="button"
            role="switch"
            aria-checked={voiceEngine === "elevenlabs"}
            disabled={state === "starting"}
            onClick={() => setVoiceEngine((v) => (v === "elevenlabs" ? "chirp" : "elevenlabs"))}
            className={`flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[8px] border-2 p-4 text-left ${
              voiceEngine === "elevenlabs" ? "border-brand bg-brand-tint" : "border-line bg-white"
            }`}
          >
            <span>
              <span className="block text-[20px] font-bold text-ink">{VOICE_ENGINE_COPY.label}</span>
              <span className="block text-[16px] text-ink-sub">{VOICE_ENGINE_COPY.hint}</span>
            </span>
            {/* 색 단독 표기 금지 — 켬/끔 글자를 함께 쓴다. */}
            <span className={`shrink-0 rounded-full px-3 py-1 text-[17px] font-bold ${voiceEngine === "elevenlabs" ? "bg-brand text-white" : "bg-line text-ink"}`}>
              {voiceEngine === "elevenlabs" ? "켬" : "끔"}
            </span>
          </button>
        </div>
      )}
      {/* 색 단독 표기 금지(P-22) — 고른 칸은 남색 채움 + 체크 + 라디오 상태, 추천은 글자. */}
      <fieldset data-difficulty-options className="mx-4 overflow-hidden rounded-[8px] border-[1.5px] border-line-strong bg-surface [word-break:keep-all] lg:mx-[22px] lg:flex">
        <legend className="sr-only">난이도</legend>
        {selectableDifficultyLevels(scenario).map((level) => (
          <label
            key={level}
            data-panel-key={level}
            className={`relative flex flex-1 cursor-pointer items-center gap-3.5 border-panel-line px-4 py-[13px] transition-colors duration-150 not-first-of-type:border-t-[1.5px] has-focus-visible:outline-[3px] has-focus-visible:-outline-offset-[6px] lg:not-first-of-type:border-t-0 lg:not-first-of-type:border-l-[1.5px] [@media(max-height:740px)]:py-2 ${
              selected === level ? "bg-brand text-white has-focus-visible:outline-white" : "hover:bg-brand-tint has-focus-visible:outline-brand"
            }`}
          >
            <input
              type="radio"
              name="difficulty"
              value={level}
              checked={selected === level}
              disabled={state === "starting"}
              onChange={() => handleSelect(level)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <span className="flex-1">
              <span className="block text-[21px] font-bold leading-[1.3] tracking-[-0.02em]">
                {DIFFICULTY_LABEL[level]}
                {level === RECOMMENDED_DIFFICULTY_LEVEL && (
                  <span className={`ml-2 text-[16px] font-semibold tracking-normal ${selected === level ? "" : "text-brand"}`}> 추천</span>
                )}
              </span>
              <span className={`block text-[17px] leading-[1.45] ${selected === level ? "" : "text-ink-sub"}`}>{DIFFICULTY_SUMMARY[level]}</span>
            </span>
            <span
              aria-hidden="true"
              className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border-2 ${selected === level ? "border-white" : "border-line-strong"}`}
            >
              {selected === level && <LineIcon name="check" size={18} />}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-4 px-[22px] pt-3.5 pb-6 [word-break:keep-all]">
        {/* 고급 고지(UX-029 States) — 확인 다이얼로그를 띄우지 않고(D-2/P-9) 선택 직후 인라인으로
            알린다. aria-live로 스크린리더에도 즉시 전달된다. 고지가 늘어날 뿐 안전 컨트롤은 그대로다. */}
        <p aria-live="polite" className="sr-only">
          {/* 라디오가 고른 이름을 읽은 뒤 — 설명 · 시작 버튼 위치를 알린다. */}
          {`${description(selected)} 화면 아래${familyAddressOptions ? `에서 ${FAMILY_ADDRESS_LABEL}을 고른 뒤` : ""} '${startLabel}'를 누르세요. `}
          {selected === "advanced" ? advancedNotice : ""}
          {showBurdenNotice ? ` ${PRE_SESSION_BURDEN_NOTICE}` : ""}
        </p>
        <div className="flex flex-col gap-2 text-[16px] leading-[1.5] text-ink-sub">
          <p data-difficulty-detail="">{description(selected)}</p>
          {/* AC-067 — 시나리오의 기존 고정 문자열은 "성향"으로 라벨을 바꿔 유지한다("난이도"는 위 3단계에만 쓴다). */}
          <p>
            {SCENARIO_TRAIT_LABEL}: {scenario.difficulty}
          </p>
          <p>
            어떤 난이도를 골라도 사전 고지·동의·언제든 훈련 종료·끝난 뒤 &apos;훈련이었습니다&apos; 안내는 똑같이 적용됩니다.
          </p>
        </div>
        {selected === "advanced" && (
          <div className="rounded-[8px] border-[1.5px] border-caution/40 bg-caution-tint p-4">
            <p className="text-[17px] font-semibold leading-relaxed text-caution">
              <span aria-hidden="true">⚠ </span>
              {advancedNotice}
            </p>
          </div>
        )}
        {/* T191 S5(UX-029 v1.34 (5) · D-106) — 셀프 감금 부담 고지. 고급 고지와 같은 인라인 형식 · 다이얼로그 ·
            체크 · 추가 탭 0 · 경고 아이콘 · 경고색 0(안내다 — P-36). 낭독은 위 aria-live가 고급 고지에 이어 읽는다. */}
        {showBurdenNotice && (
          <p className="rounded-[8px] border-[1.5px] border-line bg-white p-4 text-[17px] leading-relaxed text-ink">
            {PRE_SESSION_BURDEN_NOTICE}
          </p>
        )}

        {/* §88(UX D-131 (1)) — 고급 고지 · 부담 고지 아래. 처음부터 펼침 · 세 칸 모두 비움(선택).
            이 블록이 나타나면 블록으로 스크롤한다(D-133) — 바로 위 설명 · 고지가 잘려 나가지 않게 그 높이만큼 위에 남긴다.
            높이가 넉넉한 PC 화면은 고른 난이도 판까지 남긴다. */}
        {showPersonaInput && (
          <div
            className={`@container [@media(min-width:1024px)_and_(min-height:900px)]:[&>section]:scroll-mt-[560px] ${showBurdenNotice ? "[&>section]:scroll-mt-[min(400px,50dvh)]" : "[&>section]:scroll-mt-[260px]"}`}>
            <PersonaCardInputFields
              mode="self"
              kind={personaKind ?? undefined}
              value={personaForm}
              onChange={setPersonaForm}
              disabled={state === "starting"}
              extra={<CardAccountFields value={cardAccountForm} onChange={setCardAccountForm} disabled={state === "starting"} known={personaKind === "identity"} />}
            />
          </div>
        )}

        {/* 초급 사전 브리핑(D-43/AC-066) — "이 대화에서 나올 수 있는 위험 신호 미리 보기". */}
        {/* T191 S5(UX 계약 C-3 · OQ-U72) — 서버가 공통 신호 0개(빈 배열)를 주면 진입 자체를 그리지 않는다. */}
        {selected === "beginner" && !(briefingSignals && briefingSignals.length === 0) && (
          <div className="rounded-[8px] border-[1.5px] border-line bg-white p-4">
            <button
              type="button"
              onClick={() => void handleToggleBriefing()}
              aria-expanded={briefingOpen}
              className="flex min-h-[48px] w-full items-center justify-between gap-2 text-left text-[17px] font-semibold text-brand"
            >
              <span>이 대화에서 나올 수 있는 위험 신호 미리 보기</span>
              {/* UX D-134 — 화살표 하나를 돌린다(펼침 = 위). reduced-motion이면 즉시 바뀐다. */}
              <span
                aria-hidden="true"
                className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${briefingOpen ? "rotate-180" : ""}`}
              >
                ▼
              </span>
            </button>
            {briefingOpen && (
              <div className="motion-reveal mt-2">
                {briefingError ? (
                  <p role="alert" className="text-[16px] text-danger">
                    위험 신호를 불러오지 못했습니다. 훈련은 그대로 시작할 수 있어요.
                  </p>
                ) : briefingSignals ? (
                  <>
                    <p className="text-[16px] leading-relaxed text-ink">
                      이 대화에서는 아래와 같은 신호가 나옵니다. 대화 중에는 따로 알려주지 않으니
                      직접 알아채 보세요.
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {briefingSignals.map((signal) => (
                        <li key={signal}>
                          <Badge variant="caution">{signal}</Badge>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p role="status" className="flex items-center gap-2.5 text-[16px] text-ink-sub">
                    <LoadingDots className="text-brand" />
                    불러오는 중입니다
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* 난이도 전달 실패 폴백 고지(AC-064 "침묵 실패 금지") — 조용히 다른 난이도로 넘어가지 않는다. */}
        {state === "difficulty-fallback" && appliedLevel && (
          <div className="rounded-[8px] border-[1.5px] border-caution/40 bg-caution-tint p-4">
            <p role="alert" className="text-[17px] leading-relaxed text-caution">
              난이도가 제대로 전달되지 않아 <strong>{DIFFICULTY_LABEL[appliedLevel]}</strong>으로
              진행합니다.
            </p>
            <div className="mt-3">
              <Button
                type="button"
                onClick={() => pendingDestination && setEntryBoardTo(pendingDestination)}
              >
                이대로 계속하기
              </Button>
            </div>
          </div>
        )}
      </div>

      <div
        data-start-bar
        className="sticky bottom-0 z-40 mt-auto flex flex-col gap-2 bg-page pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)] shadow-[0_-1px_0_var(--panel-line)] lg:px-1.5 [@media(max-height:740px)]:pt-2.5 [@media(max-height:740px)]:pb-[calc(env(safe-area-inset-bottom)+10px)]"
      >
        {/* §110.5(UX D-150 (5)) — 가족 사칭 시나리오의 호칭. 둘 중 하나(기본 선택 0 — 성별을 짐작하지 않는다).
            꼭 골라야 시작되므로 버튼 바로 위 · 줄어드는 이름 줄 밖에 둔다 — 화면을 어디로 올려도 가려지지 않는다. */}
        {familyAddressOptions && (
          <div
            data-family-address
            role="radiogroup"
            aria-label={FAMILY_ADDRESS_LABEL}
            className="flex items-center justify-between gap-3 px-[22px] lg:justify-start lg:gap-5"
          >
            <span aria-hidden="true" className="min-w-0 text-[17px] font-bold leading-[1.35] text-ink [word-break:keep-all]">
              {FAMILY_ADDRESS_LABEL}
            </span>
            <div className="flex shrink-0 gap-2">
              {familyAddressOptions.map((term) => (
                <button
                  key={term}
                  type="button"
                  role="radio"
                  aria-checked={familyAddress === term}
                  disabled={state === "starting"}
                  onClick={() => {
                    setFamilyAddress(term);
                    setStartError((current) => (current === FAMILY_ADDRESS_REQUIRED_LINE ? null : current));
                  }}
                  className={`flex min-h-[52px] min-w-[84px] items-center justify-center gap-1 rounded-[8px] border-2 px-2.5 text-[18px] font-bold ${
                    familyAddress === term ? "border-brand bg-brand text-white" : "border-line-strong bg-white text-ink hover:bg-brand-tint"
                  }`}
                >
                  {familyAddress === term && <LineIcon name="check" size={18} />}
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}
        {startError && (
          <p role="alert" className="flex items-center gap-2 px-[22px] text-[17px] text-danger [word-break:keep-all]">
            <span aria-hidden="true">⚠</span>
            <span>{startError}</span>
          </p>
        )}
        <CtaPanel
          variant="light"
          className={familyAddressPending ? "[&>button]:bg-neutral-tint [&>button]:text-ink [&_svg]:hidden" : ""}
          onClick={() => void handleStart()}
          disabled={state === "starting" || state === "difficulty-fallback"}
          /* UX D-134 대기 문구(SESSION_PREP_HINTS)는 셀프 세션이면 준비 화면(TrainingPrepScreen)이 그린다(§97.7). */
        >
          {state === "starting" ? (
            <span className="flex items-center gap-2.5">
              <LoadingDots />
              준비하는 중
            </span>
          ) : familyAddressPending ? (
            <span className="text-[19px]">{familyAddressPickLine(familyAddressOptions!)}</span>
          ) : (
            startLabel
          )}
        </CtaPanel>
      </div>
    </main>
  );
}
