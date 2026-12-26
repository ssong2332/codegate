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
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import { Man } from "@/components/ui/drill/art";
import SelectScreenHeader from "@/components/SelectScreenHeader";
import TrainingPrepScreen from "@/components/TrainingPrepScreen";
import { withoutRepeat, withoutSurface } from "@/lib/design/e2Layout";
import { LIST_PREVIEW, PEN_LEVEL_NOTE, penSentence, splitAtPen } from "@/lib/design/listPreview";
import { SCENARIO_MISSING } from "@/lib/design/scenarioSelectCopy";
import { usePassage } from "@/lib/drill/passage";
import { snd } from "@/lib/drill/snd";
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
import LevelStage, { LEVEL_SND, LevelDoor } from "./LevelStage";
import "../level.css";

type PageState = "ready" | "starting" | "start-error" | "difficulty-fallback";

export default function DifficultySelectPage() {
  const router = useRouter();
  // UX D-178 — 목록에서 첫마디가 날아와 이 화면이 됐으면 제목부터 읽힌다(목록은 여기서 돌아오면 고르던 자리를 되살린다).
  const from = usePassage("level");
  useLayoutEffect(() => {
    if (from.current) document.querySelector<HTMLElement>(".s-level h1")?.focus({ preventScroll: true });
  }, [from]);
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
    snd(LEVEL_SND[level]);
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
      <Drill className="s-level">
        <main>
          <DrillBar onBack={() => router.back()} />
          <DrillState kind="error" title={SCENARIO_MISSING.title} body={SCENARIO_MISSING.body}>
            <button type="button" className="txt" onClick={() => router.push("/scenarios")}>
              {SCENARIO_MISSING.action}
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  const isMessenger = scenario.channel === "messenger";
  const typeLabel = isMessenger ? "메신저피싱" : "보이스피싱";
  const modeLabel = isSendMode ? "지인에게 보내기" : "본인이 체험";
  const advancedNotice = isSendMode ? ADVANCED_SEND_NOTICE : ADVANCED_SELF_NOTICE;

  const description = (level: DifficultyLevel) =>
    isSendMode ? DIFFICULTY_SEND_DESCRIPTION[level] : DIFFICULTY_SELF_DESCRIPTION[level];
  const startLabel = goesToVoiceSelect ? "다음: 목소리 고르기" : isSendMode ? "다음: 보낼 링크 만들기" : `${DIFFICULTY_LABEL[selected]}으로 연습 시작하기`;
  const shortTitle = withoutSurface(withoutRepeat(scenario.title, scenario.fraudType));
  const opening = scenarioOpening(scenarioId, scenario);
  const pen = LIST_PREVIEW[scenarioId]?.pen;

  // UX D-141 (5) · D-143(§100) — 셀프 세션을 만드는 동안 준비 화면을 화면 전체에 그린다. 서버가 실제로 끝낸 준비 단계만
  // 체크한다(경과 초 · 예상 시간 · 진행률 0 — D-134). 보내기 · 목소리 선택으로 가는 메신저는 곧바로 다음 화면으로 가므로 그리지 않는다.
  // 다 되면 같은 방에서 진입 경계 판("지금부터 훈련")으로 바뀐다(D-178). 판의 "바로 시작"을 누르면 기다리지 않고 바로 간다.
  if (entryBoardTo || (state === "starting" && !isSendMode && !goesToVoiceSelect)) {
    return (
      <TrainingPrepScreen
        meta={`${typeLabel} · ${shortTitle} · ${DIFFICULTY_LABEL[selected]}`}
        scenarioId={scenarioId}
        channel={isMessenger ? "messenger" : "voice"}
        doneCount={prepDone}
        // 리뷰 Major/Minor — 판으로 포커스를 옮겨 바로 읽히게 한다.
        board={
          entryBoardTo
            ? { ...entryBoardCopy(isMessenger ? "messenger" : "voice"), onEnter: () => enterTraining(entryBoardTo), focusOnMount: true }
            : undefined
        }
      />
    );
  }

  const [before, marked, after] = splitAtPen(opening ? (isMessenger ? opening : penSentence(opening, pen)) : "", pen);
  const levels = selectableDifficultyLevels(scenario);

  // UX D-178(확정 시안) — 첫마디에 그은 노란 표시가 난이도에 따라 옅어지고 사라진다. 그 아래 무대에서 문이 열린 만큼 사람이 나간다.
  // 난이도는 이름 + 한 줄(요약)인 세 문 중 하나. 시작 칸은 문서 흐름 끝에 붙는다(sticky).
  return (
    <Drill className="s-level">
      <main>
        {/* 단계 표시(P-12 #2) — 지금까지의 선택 경로를 텍스트로 안내한다(낭독). */}
        <SelectScreenHeader
          step={<>{typeLabel} › {modeLabel} › {scenario.title} › 난이도</>}
          name={shortTitle}
          title={isSendMode ? <>상대가 어느 정도로<br /> 겪을까요?</> : <>어느 정도로<br /> 연습해 볼까요?</>}
        />

        <div className="wrap duo">
          <div data-level={selected} className="say first">
            {opening && (
              <>
                <span className="cap">{isMessenger ? "첫 메시지 예시" : "통화 첫마디 예시"}</span>
                <span className="q">
                  {!isMessenger && "“"}
                  {before}
                  {marked && <mark>{marked}</mark>}
                  {after}
                  {!isMessenger && "”"}
                </span>
                <span className="n">{PEN_LEVEL_NOTE[isMessenger ? "messenger" : "voice"][selected]}</span>
              </>
            )}
            <LevelStage level={selected} />
          </div>

          {/* AC-067 — 시나리오의 기존 고정 문자열은 "성향"으로 라벨을 바꿔 유지한다("난이도"는 아래 3단계에만 쓴다). */}
          <p className="about">
            <b>{scenario.fraudType}</b>
            {SCENARIO_TRAIT_LABEL}: {scenario.difficulty}
          </p>
          {/* T191 S5(UX-029 v1.34 (3)) — 고급 전용: 판 위 1줄 · 고급 1장만(초급 · 중급 판은 비활성 표시도 0). */}
          {isAdvancedOnly && <p className="only">{ADVANCED_ONLY_LINE}</p>}
          {/* T-EL2 판정표 VO — 유료 사용자만 · 음성 통화 · 복제 아님. 난이도 카드 위 켬/끔 토글(난이도를 고르기 전에도 보인다). */}
          {showVoiceEngine && (
            <div data-voice-engine>
              <button
                type="button"
                role="switch"
                aria-checked={voiceEngine === "elevenlabs"}
                disabled={state === "starting"}
                onClick={() => setVoiceEngine((v) => (v === "elevenlabs" ? "chirp" : "elevenlabs"))}
                className="sw"
              >
                <span>
                  {VOICE_ENGINE_COPY.label}
                  <small>{VOICE_ENGINE_COPY.hint}</small>
                </span>
                {/* 색 단독 표기 금지 — 켬/끔 글자를 함께 쓴다. */}
                <b>{voiceEngine === "elevenlabs" ? "켬" : "끔"}</b>
              </button>
            </div>
          )}
          {/* 색 단독 표기 금지(P-22) — 고른 칸은 초록 채움 + 체크 + 라디오 상태, 추천은 글자와 표지판. */}
          <fieldset data-difficulty-options className={`lvs ${levels.length < 2 ? "one" : ""}`}>
            <legend className="sr-only">난이도</legend>
            {selectableDifficultyLevels(scenario).map((level) => (
              <label key={level} data-panel-key={level} className="lv">
                <input
                  type="radio"
                  name="difficulty"
                  value={level}
                  checked={selected === level}
                  disabled={state === "starting"}
                  onChange={() => handleSelect(level)}
                />
                <LevelDoor level={level} on={selected === level} />
                <span>
                  <b>{DIFFICULTY_LABEL[level]}</b>
                  <small>{DIFFICULTY_SUMMARY[level]}</small>
                </span>
                <i aria-hidden="true" />
                {level === RECOMMENDED_DIFFICULTY_LEVEL && levels.length > 1 && (
                  <span className="rec">
                    <Man viewBox="-4.4 .2 9.5 10.7" />
                    추천
                  </span>
                )}
              </label>
            ))}
          </fieldset>

          <div className="more">
            {/* 고급 고지(UX-029 States) — 확인 다이얼로그를 띄우지 않고(D-2/P-9) 선택 직후 인라인으로
                알린다. aria-live로 스크린리더에도 즉시 전달된다. 고지가 늘어날 뿐 안전 컨트롤은 그대로다. */}
            <p aria-live="polite" className="sr-only">
              {/* 라디오가 고른 이름을 읽은 뒤 — 설명 · 시작 버튼 위치를 알린다. */}
              {`${description(selected)} 화면 아래${familyAddressOptions ? `에서 ${FAMILY_ADDRESS_LABEL}을 고른 뒤` : ""} '${startLabel}'를 누르세요. `}
              {selected === "advanced" ? advancedNotice : ""}
              {showBurdenNotice ? ` ${PRE_SESSION_BURDEN_NOTICE}` : ""}
            </p>
            {/* 좁은 화면의 칸에는 이름만 있어, 고른 단계의 한 줄을 여기 보인다(칸의 `<small>`이 이미 읽히므로 낭독에는 숨긴다). */}
            <p className="sum" aria-hidden="true">
              {DIFFICULTY_SUMMARY[selected]}
            </p>
            <p data-difficulty-detail="" className="d">{description(selected)}</p>
            {selected === "advanced" && <p className="box">{advancedNotice}</p>}
            {/* T191 S5(UX-029 v1.34 (5) · D-106) — 셀프 감금 부담 고지. 고급 고지와 같은 인라인 형식 · 다이얼로그 ·
                체크 · 추가 탭 0 · 경고 아이콘 · 경고색 0(안내다 — P-36). 낭독은 위 aria-live가 고급 고지에 이어 읽는다. */}
            {showBurdenNotice && (
              <p className="box soft">
                {PRE_SESSION_BURDEN_NOTICE}
              </p>
            )}
            <p className="sub">
              어떤 난이도를 골라도 사전 고지·동의·언제든 훈련 종료·끝난 뒤 &apos;훈련이었습니다&apos; 안내는 똑같이 적용됩니다.
            </p>

            {/* 초급 사전 브리핑(D-43/AC-066) — "이 대화에서 나올 수 있는 위험 신호 미리 보기". */}
            {/* T191 S5(UX 계약 C-3 · OQ-U72) — 서버가 공통 신호 0개(빈 배열)를 주면 진입 자체를 그리지 않는다. */}
            {selected === "beginner" && !(briefingSignals && briefingSignals.length === 0) && (
              <div className="rows">
                <button
                  type="button"
                  onClick={() => void handleToggleBriefing()}
                  aria-expanded={briefingOpen}
                  className="row"
                >
                  <span>이 대화에서 나올 수 있는 위험 신호 미리 보기</span>
                </button>
                {briefingOpen && (
                  <div className="sig">
                    {briefingError ? (
                      <p role="alert" className="err">
                        위험 신호를 불러오지 못했습니다. 훈련은 그대로 시작할 수 있어요.
                      </p>
                    ) : briefingSignals ? (
                      <>
                        <p>
                          이 대화에서는 아래와 같은 신호가 나옵니다. 대화 중에는 따로 알려주지 않으니
                          직접 알아채 보세요.
                        </p>
                        <ul>
                          {briefingSignals.map((signal) => (
                            <li key={signal}>{signal}</li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p role="status" className="load">
                        <Wait />
                        불러오는 중입니다
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* §88(UX D-131 (1)) — 고급 고지 · 부담 고지 아래. 처음부터 펼침 · 세 칸 모두 비움(선택).
              이 블록이 나타나면 블록으로 스크롤한다(D-133) — 바로 위 설명 · 고지가 잘려 나가지 않게 그 높이만큼 위에 남긴다.
              높이가 넉넉한 PC 화면은 고른 난이도 판까지 남긴다. */}
          {showPersonaInput && (
            <div
              className={`mine @container [@media(min-width:1024px)_and_(min-height:900px)]:[&>section]:scroll-mt-[560px] ${showBurdenNotice ? "[&>section]:scroll-mt-[min(400px,50dvh)]" : "[&>section]:scroll-mt-[260px]"}`}>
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
        </div>

        <div data-start-bar className="foot">
          <div className="wrap">
            {/* §110.5(UX D-150 (5)) — 가족 사칭 시나리오의 호칭. 둘 중 하나(기본 선택 0 — 성별을 짐작하지 않는다).
                꼭 골라야 시작되므로 버튼 바로 위에 둔다 — 화면을 어디로 올려도 가려지지 않는다. */}
            {familyAddressOptions && (
              <div
                data-family-address
                role="radiogroup"
                aria-label={FAMILY_ADDRESS_LABEL}
                className="fam"
              >
                <span aria-hidden="true">{FAMILY_ADDRESS_LABEL}</span>
                <div>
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
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {startError && (
              <p role="alert" className="err">
                {startError}
              </p>
            )}
            {/* 난이도 전달 실패 폴백 고지(AC-064 "침묵 실패 금지") — 조용히 다른 난이도로 넘어가지 않는다. 누른 단추 자리에서 바로 잇는다. */}
            {state === "difficulty-fallback" && appliedLevel ? (
              <>
                <p role="alert" className="err">
                  난이도가 제대로 전달되지 않아 <strong>{DIFFICULTY_LABEL[appliedLevel]}</strong>으로
                  진행합니다.
                </p>
                <button
                  type="button"
                  className="go"
                  onClick={() => pendingDestination && setEntryBoardTo(pendingDestination)}
                >
                  이대로 계속하기
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`go ${familyAddressPending ? "yet" : ""}`}
                onClick={() => void handleStart()}
                disabled={state === "starting" || state === "difficulty-fallback"}
                /* UX D-134 대기 문구(SESSION_PREP_HINTS)는 셀프 세션이면 준비 화면(TrainingPrepScreen)이 그린다(§97.7). */
              >
                {state === "starting" ? (
                  <span className="load">
                    <Wait />
                    준비하는 중
                  </span>
                ) : familyAddressPending ? (
                  familyAddressPickLine(familyAddressOptions!)
                ) : (
                  startLabel
                )}
              </button>
            )}
          </div>
        </div>
      </main>
    </Drill>
  );
}
