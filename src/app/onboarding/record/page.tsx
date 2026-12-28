"use client";

// UX-002 본인 목소리 녹음 + 본인 확인 (Track C, T3, AC-020/AC-018).
// 진입 가드(AC-017): 동의(users/{uid}/consents) 없이는 이 화면에 머물 수 없다 — 동의 여부를
// 확인해 미동의 시 /onboarding/consent로 되돌린다(UX.md UX-002 Entry "UX-001 동의 완료").
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ref as storageRef, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";
import { useCurrentUser } from "@/lib/auth";
import { hasGrantedConsent } from "@/lib/consent";
import { hasVerifiedAge } from "@/lib/age";
import { createVoiceClone, warmCloneEngine } from "@/lib/api";
import {
  MIN_RECORDING_SECONDS,
  useVoiceRecorder,
  getOrCreatePendingSessionId,
  setIdentityConfirmed,
  hasMessengerVoiceSelectReturn,
  getExperienceMode,
  getSelectedScenarioId,
} from "@/lib/recording";
import { resolveCloneReadyRoute } from "@/lib/recording/cloneReadyRoute";
import {
  CLONE_SCRIPT_UNREADABLE_MESSAGE,
  UPLOAD_ACCEPT,
  UPLOAD_SCRIPT_HINT,
  cloneFailureMessage,
  UPLOAD_MESSAGES,
  UPLOAD_OWNER_CONFIRM_TEXT,
  prepareUploadedVoice,
} from "@/lib/recording/uploadedVoice";
import {
  VOICE_PROFILE_DEFAULT_RETENTION,
  VOICE_PROFILE_LABEL_MAX_LENGTH,
  VOICE_PROFILE_RETENTION_OPTIONS,
  setPendingVoiceProfileSave,
  voiceProfileConsentText,
  type VoiceProfileRetentionDays,
} from "@/lib/voices/voiceProfileConsent";
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState, Wait } from "@/components/ui/drill/parts";
import { snd, sndMute } from "@/lib/drill/snd";
import { After, Broken, EmptyMinute, Live, ScriptPreview, type Take } from "./screens";
import "./record.css";

// 지정 대본(1분 안 · 상황 11가지 · 201음절) — 목소리 복제가 억양까지 배우도록 감정 · 말투가 다른 문장을 고루 담는다.
// 판정표: 평서 · 질문 · 다급 · 걱정 · 기쁨 · 부탁 · 놀람 · 화남 · 숫자 · 짧은 대답 · 차분한 다짐.
// ⛔ 돈 · 이체 · 계좌 · 인증번호를 요구하는 문장은 넣지 않는다 — 본인 목소리 녹음이 그 자체로 악용될 수 있다.
// 정확 대사 일치 검증은 하지 않는다(UX.md Validation) — 낭독 유도 목적의 고정 문구다.
// 말투대로 짠 글자는 `tone.ts` — 대본을 바꾸면 함께 바꾼다.
const SCRIPT_LINES: { cue: string; text: string }[] = [
  { cue: "또박또박", text: "안녕하세요. 지금부터 제 목소리를 천천히 녹음해 보겠습니다." },
  { cue: "묻듯이", text: "오늘 저녁에 떡볶이 먹을까? 혹시 내일 오후에 시간 괜찮아요?" },
  { cue: "다급하게", text: "잠깐만, 빨리 와 줘! 지금 정말 급하단 말이야!" },
  { cue: "걱정스럽게", text: "어떡하지... 너무 걱정돼서 아무것도 손에 안 잡혀." },
  { cue: "기쁘게", text: "와, 진짜 잘됐다! 정말 축하해!" },
  { cue: "미안한 듯", text: "미안해, 내가 실수했어. 한 번만 이해해 줄래?" },
  { cue: "놀라서", text: "뭐라고? 정말이야? 믿을 수가 없네." },
  { cue: "짜증 내듯", text: "아, 진짜 왜 그래! 그만 좀 해!" },
  { cue: "숫자를 또렷이", text: "약속은 오후 세 시 사십오 분이고, 번호는 공일공, 삼사오육, 칠팔구공이야." },
  { cue: "가볍게", text: "응, 알겠어. 아니야, 괜찮아." },
  { cue: "차분하게", text: "전화로 다급한 이야기를 들으면, 먼저 끊고 직접 확인하겠습니다." },
];

/** 시작 소리가 다 나고 나서야 마이크를 연다 — 녹음에 화면 소리가 들어가지 않게(UX D-179). */
const LEAD_MS = 900;

type ConsentGateState = "checking" | "ok" | "redirecting" | "check-error";
type UploadStatus = "idle" | "uploading" | "cloning" | "error";

export default function RecordPage() {
  const { user, loading: userLoading } = useCurrentUser();
  const router = useRouter();

  const [gateState, setGateState] = useState<ConsentGateState>("checking");
  const [identityChecked, setIdentityChecked] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const recorder = useVoiceRecorder();
  const startRecorder = recorder.start;
  const takeRef = useRef<Take>({ peaks: [], turns: [0] });
  // 시작 소리가 나는 동안 — 끝나면 마이크를 연다.
  const [lead, setLead] = useState(false);
  const leadTimerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(leadTimerRef.current), []);
  // ⛔ 마이크가 열려 있는 동안 화면 소리를 내지 않는다. 떠날 때도 푼다.
  const micOpen = recorder.status === "requesting-permission" || recorder.status === "recording";
  useEffect(() => {
    if (!micOpen) return;
    sndMute(true);
    return () => sndMute(false);
  }, [micOpen]);
  useEffect(() => {
    if (recorder.status === "stopped") snd("recend", { at: 80 });
  }, [recorder.status]);

  // §144(DECISIONS #257 Q2) — 지인에게 보내기 녹음은 목소리 프로필로 저장해야만 쓸 수 있다. 녹음 뒤 어디로 가는지와
  // 같은 판정(cloneReadyRoute)으로 "보내기 녹음"을 가른다 → 이름 · 기간 · 보관 동의를 녹음 전에 받는다.
  const [isSendRecording] = useState(
    () =>
      resolveCloneReadyRoute({
        messengerVoiceSelectReturn: hasMessengerVoiceSelectReturn(),
        experienceMode: getExperienceMode(),
        scenarioId: getSelectedScenarioId(),
      }).kind === "challenge",
  );
  const [profileLabel, setProfileLabel] = useState("");
  const [retentionDays, setRetentionDays] = useState<VoiceProfileRetentionDays>(VOICE_PROFILE_DEFAULT_RETENTION);
  const [retentionConsented, setRetentionConsented] = useState(false);
  const profileFormOk = !isSendRecording || (retentionConsented && profileLabel.trim().length > 0);

  // §145(DECISIONS #259) — 보내기 녹음만: 즉석 녹음 대신 음성 파일. 브라우저에서 16kHz WAV로 바꿔 녹음과 같은 경로로 올린다.
  const [uploadOwnerChecked, setUploadOwnerChecked] = useState(false);
  const [uploaded, setUploaded] = useState<{ wav: Blob; seconds: number; url: string } | null>(null);
  const [preparingFile, setPreparingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const canUpload = isSendRecording && profileFormOk && uploadOwnerChecked && !preparingFile;

  useEffect(
    () => () => {
      if (uploaded) URL.revokeObjectURL(uploaded.url);
    },
    [uploaded],
  );

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file || !canUpload) return;
      setPreparingFile(true);
      setFileError(null);
      const result = await prepareUploadedVoice(file);
      setPreparingFile(false);
      if (!result.ok) {
        setFileError(UPLOAD_MESSAGES[result.verdict]);
        return;
      }
      setUploaded({ wav: result.wav, seconds: result.seconds, url: URL.createObjectURL(result.wav) });
    },
    [canUpload],
  );

  useEffect(() => {
    if (userLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const granted = await hasGrantedConsent(user.uid);
        if (cancelled) return;
        if (!granted) {
          setGateState("redirecting");
          router.replace("/onboarding/consent");
          return;
        }
        // T14: 연령 확인(UX-011, AC-014)이 동의 다음·녹음 이전에 끼워 들어간다 — URL 직접 접근으로
        // age-gate를 건너뛰는 것을 막기 위해 기존 동의 확인 가드와 동일한 패턴으로 추가했다
        // (그 외 이 useEffect의 동의 확인 로직·상태 전이는 무변경).
        const ageVerified = await hasVerifiedAge(user.uid);
        if (cancelled) return;
        if (!ageVerified) {
          setGateState("redirecting");
          router.replace("/onboarding/age-gate");
          return;
        }
        setGateState("ok");
        // §143.5 W1 — 녹음(최대 1분) · 업로드 동안 복제 합성 서비스 콜드 스타트(약 76초)를 미리 치른다.
        warmCloneEngine();
      } catch {
        if (!cancelled) setGateState("check-error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, userLoading, router]);

  const handleStart = useCallback(() => {
    if (!identityChecked || !profileFormOk) return;
    snd("rec");
    setLead(true);
    window.clearTimeout(leadTimerRef.current);
    leadTimerRef.current = window.setTimeout(() => {
      setLead(false);
      void startRecorder();
    }, LEAD_MS);
  }, [identityChecked, profileFormOk, startRecorder]);

  const handleCreateClone = useCallback(async () => {
    // 업로드 파일(길이는 prepareUploadedVoice가 이미 판정) 또는 즉석 녹음 — 이 아래는 같은 경로다.
    const source = uploaded
      ? { blob: uploaded.wav, contentType: "audio/wav" }
      : recorder.audioBlob && recorder.elapsedSeconds >= MIN_RECORDING_SECONDS
        ? { blob: recorder.audioBlob, contentType: recorder.mimeType ?? "audio/webm" }
        : null;
    if (!user || !source) return;
    setUploadStatus("uploading");
    setUploadError(null);
    // §144 — clone/wait가 클론 준비 뒤 이 값으로 saveVoiceProfile을 부른다.
    if (isSendRecording) setPendingVoiceProfileSave({ label: profileLabel.trim(), retentionDays });
    const pendingSessionId = getOrCreatePendingSessionId();
    try {
      const path = `users/${user.uid}/sessions/${pendingSessionId}/voice_input.webm`;
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, source.blob, { contentType: source.contentType });
      setIdentityConfirmed(true);
    } catch {
      setUploadStatus("error");
      setUploadError("녹음 업로드에 실패했습니다. 연결 상태를 확인하고 다시 시도해 주세요.");
      return;
    }

    // T4: 업로드 직후 실제 createVoiceClone 콜러블 호출(AC-018) — 서버가 Storage 녹음 확인 →
    // VoiceProvider(현재 Mock, T19) → sessions/{sid}.voiceId/cloneStatus 반영까지 수행한다.
    setUploadStatus("cloning");
    try {
      await createVoiceClone({ sessionId: pendingSessionId });
      router.push("/clone/wait");
    } catch (err) {
      setUploadStatus("error");
      // §146 CF — 대본 줄 인식 부족이면 다시 녹음 · 다른 파일 안내(업로드 · 즉석 녹음 공통), 그 밖은 종전 문구.
      setUploadError(cloneFailureMessage(err));
    }
  }, [user, uploaded, recorder.audioBlob, recorder.elapsedSeconds, recorder.mimeType, router, isSendRecording, profileLabel, retentionDays]);

  const goBack = () => router.back();

  if (gateState === "redirecting") return null;
  if (gateState !== "ok") {
    return (
      <Drill className="s-record" themeColor="#FFFFFF">
        {gateState === "checking" ? (
          <main className="full">
            <DrillBar onBack={goBack}>
              <b>목소리 녹음</b>
            </DrillBar>
            <DrillState kind="loading" title="확인 중입니다" />
          </main>
        ) : (
          <Broken text="동의 상태를 확인하지 못했습니다. 페이지를 새로고침해 주세요." onBack={goBack} />
        )}
      </Drill>
    );
  }

  const canRecord = identityChecked && profileFormOk;
  const canCreateClone =
    (uploaded !== null || (recorder.status === "stopped" && recorder.elapsedSeconds >= MIN_RECORDING_SECONDS)) &&
    uploadStatus !== "uploading" &&
    uploadStatus !== "cloning";
  // 못 누르는 단추 대신 무엇이 남았는지 말하고, 누르면 그 칸으로 데려간다.
  const missing =
    isSendRecording && profileLabel.trim().length === 0
      ? { say: "목소리 이름을 적어 주세요", id: "voice-label" }
      : isSendRecording && !retentionConsented
        ? { say: "보관에 동의해 주세요", id: "voice-keep" }
        : !identityChecked
          ? { say: "본인 목소리인지 확인해 주세요", id: "voice-own" }
          : null;
  const handleGo = () => {
    if (!missing) return handleStart();
    const field = document.getElementById(missing.id);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    field?.closest("label")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    field?.focus({ preventScroll: true });
  };
  // 다시 하기 — 앞 시도의 오류를 새 녹음 화면에 남기지 않는다.
  const redo = () => {
    setUploadError(null);
    setUploadStatus("idle");
    if (uploaded) setUploaded(null);
    else recorder.reset();
  };
  const redoLabel = uploaded ? "다른 파일 고르기 · 직접 녹음하기" : "다시 녹음하기";
  const tooShort = !uploaded && recorder.elapsedSeconds < MIN_RECORDING_SECONDS;
  const mustRedo = tooShort || uploadError === CLONE_SCRIPT_UNREADABLE_MESSAGE;
  const busyLabel = uploadStatus === "uploading" ? "올리는 중" : uploadStatus === "cloning" ? "목소리 만드는 중" : null;

  const identityCheck = (
    <label className="pick">
      <input
        id="voice-own"
        type="checkbox"
        checked={identityChecked}
        onChange={(event) => setIdentityChecked(event.target.checked)}
        aria-describedby="identity-checkbox-label"
      />
      <span id="identity-checkbox-label">이 목소리는 본인의 것이며, 본인이 직접 녹음합니다.</span>
    </label>
  );

  const afterButtons = mustRedo ? (
    <button type="button" className="go" onClick={redo}>
      <span>{redoLabel}</span>
    </button>
  ) : (
    <>
      <button type="button" className="go" onClick={handleCreateClone} disabled={!canCreateClone} aria-busy={busyLabel !== null}>
        {busyLabel ? (
          <>
            <span role="status">{busyLabel}</span>
            <Wait />
          </>
        ) : (
          <span>이 목소리 쓰기</span>
        )}
      </button>
      <button type="button" className="txt" onClick={redo} disabled={busyLabel !== null}>
        {redoLabel}
      </button>
    </>
  );

  return (
    <Drill className="s-record" themeColor="#FFFFFF">
      {/* 녹음 상태를 텍스트로도 안내(UX.md Accessibility — Screen Reader "녹음 중/완료"). */}
      <p aria-live="polite" className="sr">
        {recorder.status === "recording" && "녹음 중입니다."}
        {recorder.status === "stopped" && "녹음이 완료되었습니다."}
      </p>

      {lead || micOpen ? (
        <Live
          lines={SCRIPT_LINES}
          phase={lead ? "lead" : recorder.status === "recording" ? "recording" : "asking"}
          seconds={recorder.elapsedSeconds}
          readLevel={recorder.readLevel}
          takeRef={takeRef}
          onStop={recorder.stop}
          onCancel={() => {
            window.clearTimeout(leadTimerRef.current);
            setLead(false);
          }}
        />
      ) : uploaded ? (
        <After
          key={uploaded.url}
          lines={SCRIPT_LINES}
          url={uploaded.url}
          seconds={uploaded.seconds}
          file={uploaded.wav}
          takeRef={takeRef}
          title="파일 준비 완료"
          lede="내 목소리가 또렷한지 한번 들어 보세요."
          error={uploadError}
          onBack={goBack}
        >
          {afterButtons}
        </After>
      ) : recorder.status === "stopped" && recorder.audioUrl ? (
        <After
          key={recorder.audioUrl}
          lines={SCRIPT_LINES}
          url={recorder.audioUrl}
          seconds={recorder.elapsedSeconds}
          takeRef={takeRef}
          title={tooShort ? "녹음이 너무 짧습니다" : "녹음 완료"}
          lede={tooShort ? "대본을 끝까지 읽고 다시 녹음해 주세요." : "내 목소리가 또렷한지 한번 들어 보세요."}
          error={uploadError}
          onBack={goBack}
        >
          {afterButtons}
        </After>
      ) : recorder.status === "permission-denied" || recorder.status === "unsupported" || recorder.status === "error" ? (
        <Broken text={recorder.errorMessage ?? ""} onBack={goBack}>
          {recorder.status !== "unsupported" && (
            <button type="button" className="go" onClick={handleStart}>
              <span>다시 시도</span>
            </button>
          )}
        </Broken>
      ) : (
        <main>
          <DrillBar onBack={goBack}>
            <b>목소리 녹음</b>
          </DrillBar>
          <p className="sr">2/3 목소리 등록</p>
          <div className={`two ${isSendRecording ? "send" : ""}`}>
            <div className="wrap top">
              <h1 className="h2">본인 목소리를 녹음해 주세요</h1>
              <p className="lede">녹음한 목소리로 훈련용 가상 통화가 만들어져요. 편하게 읽어 주세요. 한 문장씩 크게 보여 드려요.</p>
            </div>
            <div className="wrap">
              <ScriptPreview lines={SCRIPT_LINES} />
            </div>
            <div className="wrap panel">
              <EmptyMinute />
            </div>
            <div className="rest wrap">
              {/* §144 VP-UI — 보내기 녹음만: 목소리 이름 · 보관 기간 · 보관 동의(필수). */}
              {isSendRecording && (
                <section className="sec" aria-labelledby="voice-profile-heading">
                  <h2 id="voice-profile-heading">이 목소리 저장하기</h2>
                  <div className="stack">
                    <label className="field">
                      <b>목소리 이름</b>
                      <input
                        id="voice-label"
                        type="text"
                        value={profileLabel}
                        maxLength={VOICE_PROFILE_LABEL_MAX_LENGTH}
                        onChange={(event) => setProfileLabel(event.target.value)}
                        placeholder="예: 평소 목소리"
                      />
                    </label>
                    <fieldset>
                      <legend>보관 기간</legend>
                      <div className="keep">
                        {VOICE_PROFILE_RETENTION_OPTIONS.map((days) => (
                          <label key={days} className="pick">
                            <input
                              type="radio"
                              name="voice-retention"
                              value={days}
                              checked={retentionDays === days}
                              onChange={() => setRetentionDays(days)}
                            />
                            <span>{days}일</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label className="pick fine">
                      <input
                        id="voice-keep"
                        type="checkbox"
                        checked={retentionConsented}
                        onChange={(event) => setRetentionConsented(event.target.checked)}
                      />
                      <span>{voiceProfileConsentText(retentionDays)}</span>
                    </label>
                    {identityCheck}
                  </div>
                </section>
              )}
              {/* §145 — 보내기 녹음만: 녹음해 둔 파일. */}
              {isSendRecording && (
                <section className="sec" aria-labelledby="voice-file-heading">
                  <h2 id="voice-file-heading">
                    또는 녹음해 둔 파일 올리기 <span className="whitespace-nowrap">(20초 ~ 1분)</span>
                  </h2>
                  <p className="sub">{UPLOAD_SCRIPT_HINT}</p>
                  <div className="stack">
                    <label className="pick fine">
                      <input
                        type="checkbox"
                        checked={uploadOwnerChecked}
                        onChange={(event) => setUploadOwnerChecked(event.target.checked)}
                      />
                      <span>{UPLOAD_OWNER_CONFIRM_TEXT}</span>
                    </label>
                    <label aria-disabled={!canUpload} className={`btn2 ${canUpload ? "" : "off"}`}>
                      <span>{preparingFile ? "파일 확인 중..." : "음성 파일 고르기"}</span>
                      <input
                        type="file"
                        accept={UPLOAD_ACCEPT}
                        disabled={!canUpload}
                        onChange={(event) => {
                          void handleFile(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {!canUpload && !preparingFile && (
                      <p className="sub">목소리 이름 · 보관 동의 · 위 확인을 마쳐야 파일을 고를 수 있습니다.</p>
                    )}
                    {fileError && (
                      <p role="alert" className="err">
                        <span>{fileError}</span>
                      </p>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
          <div className="grow" />
          <div className="foot">
            <div className="wrap in2">
              {!isSendRecording && identityCheck}
              <button type="button" className="go" onClick={handleGo} aria-disabled={!canRecord}>
                <span>{missing ? missing.say : "녹음 시작"}</span>
              </button>
            </div>
          </div>
        </main>
      )}
    </Drill>
  );
}
