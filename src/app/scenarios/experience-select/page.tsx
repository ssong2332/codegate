"use client";

// UX-026 체험 선택 — 본인이 체험 / 지인에게 보내기 (v1.10, D-31, T56) — docs/UX.md UX-026,
// AC-056(선택 지점 재배치)/AC-057(보이스 self=generic 전용)/AC-058(generic 보이스 챌린지 분기)/
// AC-051(메신저 챌린지 분기)/AC-029(드릴다운 "한 번에 하나씩" 계승).
//
// **T56 재배치(v1.10, D-31, Architecture.md §14.9.5)**: 이 화면은 이제 **유형 선택(UX-015) 직후**
// 온다 — 목소리 방식 선택(UX-016)·시나리오 선택(UX-017/UX-024)보다 **먼저**. 시나리오가 아직
// 확정되지 않은 시점이라(구 v1.9는 시나리오 확정 직후) scenarioId query param 대신
// getSelectedTrainingType()(UX-015가 세팅한 힌트)을 peek해 유형(voice|messenger)만 안다. 여기서
// 고른 모드(self|send)는 setExperienceMode() sessionStorage 힌트로 남기고(형제 드릴다운 힌트
// selectedTrainingType/selectedVoiceModeChoice와 동일한 peek 방식, §14.9.5), 세션 생성·녹음·챌린지
// 생성은 전부 하류(UX-016/UX-017/UX-024)로 위임한다(이 화면 자체는 콜러블을 호출하지 않는다 —
// UX-026 Architect Handoff "Data Operations: 없음").
//
// **Exit(4분기, D-31/D-32/D-33)**:
// - 보이스 + 본인이 체험 → UX-016을 건너뛰고 곧장 `/scenarios/voice/generic`(강제 generic, AC-057)
// - 보이스 + 지인에게 보내기 → `/scenarios/voice`(UX-016, clone/generic 방식 선택 노출)
// - 메신저 + 본인이 체험 → `/scenarios/messenger`(전체 시나리오, 에스컬레이션 포함)
// - 메신저 + 지인에게 보내기 → `/scenarios/messenger`(그 화면이 experienceMode 힌트로 비에스컬레이션만 필터)
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  getExperienceMode,
  getSelectedTrainingType,
  getSelectedVoiceModeChoice,
  setExperienceMode,
  type TrainingType,
} from "@/lib/recording";
import Drill from "@/components/ui/drill/Drill";
import { DrillBar, DrillState } from "@/components/ui/drill/parts";
import { TYPE_MISSING } from "@/lib/design/scenarioSelectCopy";
import DoorScreen from "../DoorScreen";
import { DoorRoom, ListRoom, voiceStep, whoStep } from "../doorSteps";

export default function ExperienceSelectPage() {
  const router = useRouter();
  // sessionStorage 조회는 클라 전용이라 lazy 초기값으로 한 번만 읽는다(다른 드릴다운 화면과 동일
  // 관례). 유형 미확정(직접 URL 접근 등 방어적 상황)이면 invalid로 처리한다.
  const [trainingType] = useState<TrainingType | null>(() => getSelectedTrainingType());
  // 문 안에 미리 보이는 방식 화면에도 그 화면과 같은 "지난번 선택" 표를 단다(들어간 뒤 튀어나오지 않게).
  const [lastVoice] = useState(() => getSelectedVoiceModeChoice());

  if (!trainingType) {
    return (
      <Drill className="s-type">
        <main>
          <DrillBar onBack={() => router.back()} />
          <DrillState kind="error" title={TYPE_MISSING.title}>
            <button type="button" className="txt" onClick={() => router.push("/scenarios")}>
              {TYPE_MISSING.action}
            </button>
          </DrillState>
        </main>
      </Drill>
    );
  }

  const isMessenger = trainingType === "messenger";

  const handleSelfExperience = () => {
    setExperienceMode("self");
    // 보이스 self는 UX-016(방식 선택)을 건너뛰고 generic으로 강제한다(AC-057, D-32) — clone
    // 시나리오는 자기 체험에서 완전히 배제된다. 메신저 self는 UX-024가 전체 시나리오(에스컬레이션
    // 포함)를 노출하고 세션 생성까지 담당한다(D-31로 이 화면에서 messenger/page.tsx로 이관).
    return isMessenger ? "/scenarios/messenger" : "/scenarios/voice/generic";
  };

  const handleSendToFriend = () => {
    setExperienceMode("send");
    // 보이스 send는 UX-016(clone/generic 방식 선택)을 노출한다(AC-058, D-33). 메신저 send는
    // UX-024가 비에스컬레이션 시나리오만 노출한다(AC-051, 무변경).
    return isMessenger ? "/scenarios/messenger" : "/scenarios/voice";
  };

  // UX D-178 — 두 문. 시나리오는 아직 미확정이라(v1.10) 낭독의 단계 표시에는 유형만 맥락으로 넣는다.
  return (
    <DoorScreen
      step={whoStep(trainingType)}
      rooms={{
        self: <ListRoom type={trainingType} />,
        send: isMessenger ? <ListRoom type="messenger" /> : <DoorRoom step={voiceStep(lastVoice)} />,
      }}
      onEnter={(key) => (key === "self" ? handleSelfExperience() : handleSendToFriend())}
      backFrom={(from) => (from === "voice" ? "send" : from === "list" ? getExperienceMode() : null)}
    />
  );
}
