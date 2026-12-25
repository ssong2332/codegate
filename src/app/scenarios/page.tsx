"use client";

// UX-015 훈련 유형 선택(드릴다운 1단계, T28) — docs/UX.md UX-015(v1.5/v1.7), AC-028/AC-029.
// 구 UX-004(평면 목록)를 대체하는 드릴다운 3화면(UX-015→UX-016→UX-017)의 진입점. RouteGuard
// (lib/auth, T18)가 이미 인증되지 않은 사용자를 /login으로 보내므로, 이 화면은 "인증된 사용자"를
// 전제로 한다(다른 UX 화면과 동일 패턴). onboarding/consent·age-gate가 통과 직후 이 경로로 보낸다
// (기존 진입점 `/scenarios`를 그대로 유지 — 다른 화면들의 "다시 훈련"/"처음으로" 링크도 전부
// `/scenarios`를 가리키므로 재배선 불필요).
//
// **라우팅 방식 판단(P-12 "각 단계가 브라우저 히스토리 엔트리와 일치해야" 요구, 근거 남김)**: 이
// 코드베이스는 이미 "화면=라우트 폴더"(src/app/onboarding/*, src/app/session/*) 관례를 쓰고
// 있어, 드릴다운 3단계도 별도 Next.js 라우트 3개(`/scenarios`, `/scenarios/voice`,
// `/scenarios/voice/{clone|generic}`)로 구현한다(단일 라우트 내 history.pushState 수동 관리 대신).
// 각 단계가 실제 라우트라 브라우저 뒤로가기가 자동으로 직전 단계로 돌아가고, 화면 내 "뒤로" 버튼도
// `router.back()`으로 위임해 완전히 동일하게 동작한다(별도 push 목적지를 하드코딩하면 히스토리
// 스택이 갈라져 브라우저 뒤로가기와 어긋날 위험이 있어 피했다).
//
// **스코프 갱신(T29, D-22 스텁 해소)**: T28 시점엔 UX-024(메신저 시나리오 선택)가 아직 없어
// 메신저피싱 선택 시 "준비 중" 안내만 표시했다(T28 구현 보고서가 예고한 후속 수정). T29가
// UX-024/UX-022를 구현했으므로 이제 실제로 `/scenarios/messenger`로 라우팅한다(docs/UX.md
// v1.7 UX-015 Exit 규칙과 정합).
//
// **T56 갱신(v1.10, D-31, AC-056)**: 유형 선택 직후의 목적지가 `/scenarios/voice`·
// `/scenarios/messenger`(방식/시나리오 선택)에서 **`/scenarios/experience-select`(UX-026, 체험/발송
// 선택)**로 바뀐다 — "본인이 체험/지인에게 보내기"를 방식·시나리오 선택보다 먼저 묻는다(Architecture.md
// §14.9.5). 이 화면은 유형만 정하고(setSelectedTrainingType, 변경 없음) 그 다음은 유형 무관하게
// UX-026으로 간다 — 방식·시나리오·최종 목적지는 전부 UX-026 하류에서 갈린다.
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LineIcon, PanelBadge } from "@/components/ui";
import SelectScreenHeader from "@/components/SelectScreenHeader";
import LogoutButton from "@/components/LogoutButton";
import { scenarios } from "@/content/scenarios";
import { withoutSurface } from "@/lib/design/e2Layout";
import { scenarioOpening } from "@/lib/design/scenarioOpening";
import { expandPanelThen } from "@/lib/motion/panelExpand";
import { partitionScenarioList } from "@/lib/difficulty";
import { groupInOrder, voiceScenarioCategory } from "@/lib/pagetoc/pageToc";
import {
  getSelectedTrainingType,
  setSelectedTrainingType,
  type TrainingType,
} from "@/lib/recording";

// 넓은 화면 카드에 보이는 수법 — 다음 목록 화면과 같은 카탈로그의 묶음 이름(전화) · 제목(메신저). 개수는 쓰지 않는다(체험 · 보내기마다 다르다).
const VOICE_KINDS = groupInOrder(
  // 목록 화면과 같은 정렬(우선순위 낮은 시나리오는 맨 뒤) — 묶음 순서가 다음 화면과 어긋나지 않게.
  partitionScenarioList(Object.entries(scenarios).filter(([, scenario]) => scenario.voiceMode === "generic"), "self").regular,
  ([id]) => voiceScenarioCategory(id),
  "",
).map((group) => group.label);
const MESSENGER_KINDS = Object.values(scenarios)
  .filter((scenario) => scenario.channel === "messenger")
  .map((scenario) => withoutSurface(scenario.title));

// 화면 반은 울리는 전화, 반은 도착한 메시지(UX D-173). 번호 · 메시지는 카탈로그 값 그대로(메시지는 호칭을 고르기 전이라 부름말만 뺀다).
const CALL = scenarios["institutional-impersonation"];
const CHAT_ID = "messenger-child-impersonation-kakao";
const CHAT = scenarios[CHAT_ID];
const CHAT_LINE = scenarioOpening(CHAT_ID, CHAT);

function TypeHalf({
  dark,
  scene,
  line,
  title,
  kinds,
  badge,
  onSelect,
}: {
  dark?: boolean;
  // 장식 그림 — 낭독하지 않는다
  scene: ReactNode;
  line: string;
  title: string;
  kinds: readonly string[];
  badge?: ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => expandPanelThen(event.currentTarget, onSelect)}
      className={`flex min-h-[208px] flex-1 flex-col text-left focus-visible:outline-[3px] focus-visible:-outline-offset-[6px] focus-visible:outline-current lg:min-h-[460px] lg:rounded-[12px] ${dark ? "bg-dusk-panel text-white" : "bg-mist text-ink"}`}
    >
      <span aria-hidden="true" className="flex flex-1 flex-col justify-center [font-family:var(--font-phone)]">
        {scene}
      </span>
      <span
        className={`mx-4 mb-4 flex items-center gap-3 rounded-[8px] px-[18px] pt-2.5 pb-3 [word-break:keep-all] ${dark ? "bg-surface text-ink" : "bg-brand text-white"}`}
      >
        <span className="flex-1">
          <span className="block text-[16px]">
            {line}
            {badge && <> {badge}</>}
          </span>
          <span className="block text-[25px] leading-[1.3] font-bold tracking-[-0.03em]">{title}</span>
          <span className="mt-3 hidden text-[16px] lg:block">
            {kinds.map((kind) => (
              <span key={kind} className="block">
                {kind}
              </span>
            ))}
          </span>
        </span>
        <LineIcon name="arrow" size={26} className="shrink-0" />
      </span>
    </button>
  );
}

export default function ScenarioTypeSelectPage() {
  const router = useRouter();
  // 뒤로가기(P-12 "이전 선택 유지")로 이 화면에 복귀했을 때 직전에 고른 유형을 강조 표시한다.
  // lazy initializer로 마운트 시 1회만 sessionStorage를 읽는다(clone/wait/page.tsx와 동일 패턴 —
  // 이 앱은 정적 export(next.config.ts)라 서버 프리렌더 HTML과의 하이드레이션 불일치가 없다).
  const [selected, setSelected] = useState<TrainingType | null>(() => getSelectedTrainingType());

  const handleSelectVoice = () => {
    setSelected("voice");
    setSelectedTrainingType("voice");
    router.push("/scenarios/experience-select");
  };

  const handleSelectMessenger = () => {
    setSelected("messenger");
    setSelectedTrainingType("messenger");
    router.push("/scenarios/experience-select");
  };

  // 반쪽을 누르면 그 반쪽이 화면 전체로 커지며 다음 단계로 간다(D-141 판 확장 그대로).
  // 뒤로가기로 돌아왔을 때 직전 선택은 글자 표("지난번 선택")로 알린다(색만으로 구분 안 함).
  const lastPick = (type: TrainingType) => (selected === type ? <PanelBadge>지난번 선택</PanelBadge> : undefined);
  return (
    <main className="drilldown-step mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-page lg:max-w-5xl">
      <SelectScreenHeader step="① 유형" title={<>어떤 상황을<br />연습해 볼까요?</>} />
      <div className="flex flex-1 flex-col lg:mx-[22px] lg:flex-none lg:flex-row lg:gap-4">
        <TypeHalf
          dark
          scene={
            <span className="scene-ring flex flex-col items-center">
              <LineIcon name="phone" size={34} className="mb-1.5 [&>path]:fill-current" />
              <span className="text-[36px] leading-[1.3] font-bold tabular-nums">{CALL.callerLabel}</span>
              <span className="text-[16px] text-dusk-sub">수신 전화</span>
            </span>
          }
          line="전화로 걸려오는 사기"
          title="보이스피싱 연습하기"
          kinds={VOICE_KINDS}
          badge={lastPick("voice")}
          onSelect={handleSelectVoice}
        />
        <TypeHalf
          scene={
            <span className="flex flex-col items-start gap-[7px] px-[22px]">
              <span className="text-[16px] font-semibold tabular-nums">{CHAT.callerLabel}</span>
              <span className="max-w-[290px] rounded-[4px_16px_16px_16px] bg-surface px-3.5 pt-2.5 pb-[11px] text-[18px] leading-[1.45] [word-break:keep-all]">
                {CHAT_LINE}
              </span>
            </span>
          }
          line="카카오톡 · 문자로 오는 사기"
          title="메신저피싱 연습하기"
          kinds={MESSENGER_KINDS}
          badge={lastPick("messenger")}
          onSelect={handleSelectMessenger}
        />
      </div>
      <button type="button" onClick={() => router.push("/me")} className="min-h-[54px] w-full text-[17px] font-semibold hover:underline">
        내 기록 · 목소리
      </button>
      <LogoutButton className="pb-4" />
    </main>
  );
}
