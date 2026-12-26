"use client";

// UX-014 `pre-call-notice` — 통화 벨 직전 고지 (T190-8b · docs/Architecture.md §74.22 (1) ⓓ · §74.12 (3) ·
// UX-014 v1.33 (11) ① 정본 · D-102 · PRD AC-091 (b)(d)(e) · AC-087).
//
// ⭐ **세션 전** 화면이다 — 통화 진입 경로 ① 자가 통화 · ③ 수신자 통화가 반드시 지나고, "준비됐어요"를 누른 뒤에야
// 벨(`incoming`)이 울린다(벨 화면 문구 0 — 결정 7). 메신저→통화 에스컬레이션은 이 화면을 거치지 않는다(OQ-52 (ㄴ) —
// 그 고지는 메신저 시작 전 고지가 "메시지와 전화"로 맡는다). 등록부: G436 `pre-session` · T86 `false`.
//
// ⛔ 형태 규칙(UX-014 v1.33 (11) ①):
//   - **준비 화면에서 이어지는 초록 방**(D-178 · 앱 글꼴) — 통화 스킨을 입히지 않는다(스킨이 켜지는 순간 = `incoming` = 세션의 시작).
//   - 경고 표현 0(⚠·경고색·role="alert") · 점멸·자동 진행 0 · 노출 = 탭할 때까지.
//   - 상단 바 = "훈련 종료"만(오른쪽 끝 · 확인 없이 즉시 UX-007 — AC-006 · AC-091 (e)). 발신자·번호·난이도·시나리오
//     제목 없음(수신자 서프라이즈 AC-040).
//   - 읽는 순서 = 제목 → 고지 ② → (T194-b 카드: 블록 제목 → 안내 → 항목 → 고지 ⓐ → 고지 ⓑ) → 화면 모양 줄 → 고지 ① →
//     준비됐어요. 고지 ①은 버튼 바로 위에 붙는다(D-178). 진입 시 제목에 포커스. 화면 모양 줄은 눈으로는 전화 바로 아래다(CSS order).
//   - 화면 소리 0(통화 경로 — `snd.ts`가 주소로 막는다) · "준비됐어요"는 `onConfirm`을 곧바로 부른다.
// ⭐ G438(재지정 ⓓ) — `{PREROLL_NOTICE}`는 이 파일에서 **정확히 1회 · 조건 없이** 그린다(화면 전체가 세션 전).
import { useEffect, useRef } from "react";
import DeviceSkinPicker from "./DeviceSkinPicker";
// §95.6(UX D-139) — 브라우저 다크 모드 안내(웨일 · 기기 다크일 때만 · 벨 직전 고지에만 — 벨 · 통화 화면 0).
import WebDarkModeNotice from "./WebDarkModeNotice";
import EndTrainingButton from "./EndTrainingButton";
import Drill from "./ui/drill/Drill";
import ReadyRoom from "./ui/drill/ReadyRoom";
import { PRE_CALL_NOTICE, PRE_CALL_SMS_START_NOTICE, PREROLL_NOTICE, preCallRoleNoticeFor } from "@/lib/sessionboundary/preSessionCopy";
import { SCREEN_OFF_COPY } from "@/lib/realtime/backgroundCall";
import type { DeviceSkin, DeviceSkinSource } from "@/lib/phone/deviceSkin";
import {
  MASK_ACCESSIBLE_NAME,
  PERSONA_CARD_COPY,
  splitMaskedValue,
  type PersonaCardView,
} from "@/lib/personacard/personaCard";

type CallStartNoticeProps = {
  /** "준비됐어요" — 이 핸들러 안(사용자 제스처)에서 벨 오디오를 준비한다(iOS 자동재생 — OQ-A95 ⓐ의 해제 지점). */
  onConfirm: () => void;
  onEndTraining: () => void;
  /** 세션 전 화면 모양 줄(D-100 (2) · AC-092 (d)) — 통화는 표면이 하나라 조건 없이 그린다(UX-014 v1.33 (11) ①). */
  skinPicker: {
    value: DeviceSkin;
    source: DeviceSkinSource;
    onChange: (skin: "ios" | "samsung") => void;
  };
  /**
   * T194-b(UX-014 v1.38 (1)(3) · D-118 · PRD AC-104 (b)) — 서버가 세션 문서에 쓴 가상 신상 카드 행(`readSessionPersonaCard` 결과).
   * `null` = 카드 블록 0(그 밖 세션의 이 화면은 v1.33 (11) ① 그대로). ⛔ 이 화면은 값을 만들거나 고치지 않는다.
   * §88 — 챌린지를 보낸 사람이 넣은 카드는 `readSessionPersonaCard`가 `null`로 돌려 받는 사람에게 그리지 않는다.
   */
  personaCard: PersonaCardView | null;
  /**
   * 2026-11-07 — 시작 문자 세션(서버 세션 문서 `startSurface === "sms"`)이면 제목을 바꾸고 안내 한 줄을 더한다(`PRE_CALL_SMS_START_NOTICE`).
   * 부재 · false = 종전 문면 그대로.
   */
  smsStart?: boolean;
  /** 2026-12-13 — 시나리오 id. 역할 안내 줄이 있는 시나리오(`preCallRoleNoticeFor`)만 한 줄을 더한다. 부재 = 종전 그대로. */
  scenarioId?: string;
};

export default function CallStartNotice({ onConfirm, onEndTraining, skinPicker, personaCard, smsStart = false, scenarioId }: CallStartNoticeProps) {
  const roleNotice = preCallRoleNoticeFor(scenarioId);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <Drill className="s-ready notice" themeColor="#002814">
      <ReadyRoom
        skin={skinPicker.value}
        lit={3}
        turnable
        bar={
          // 상단 바 — "훈련 종료"만(그 밖의 요소 0). G449: 오른쪽 끝 고정.
          <div className="bar justify-end">
            <EndTrainingButton onClick={onEndTraining} variant="plain" />
          </div>
        }
      >
        <h1 ref={headingRef} tabIndex={-1} className="h-sign">
          {smsStart ? PRE_CALL_SMS_START_NOTICE.title : PRE_CALL_NOTICE.title}
        </h1>
      </ReadyRoom>
      <main className="p">
        <div className="wrap">
          {roleNotice && <p className="role">{roleNotice}</p>}
          <ul className="nt">
            {/* 2026-11-07 — 시작 문자 세션만: 첫 화면이 받은 문자임을 먼저 알린다. */}
            {smsStart && <li>{PRE_CALL_SMS_START_NOTICE.hint}</li>}
            {/* §99(UX D-142) — 화면 꺼짐 · 귀에 대기 안내(세션 전 화면 · 경고 표현 0). 화면이 꺼지면 말이 전달되지 않는다. */}
            <li>{SCREEN_OFF_COPY.preCallHint}</li>
            <li>{PRE_CALL_NOTICE.stopHint}</li>
          </ul>
          {/* T194-b(UX-014 v1.38 (1)) — 고지 ② 아래. 카드는 "상대가 알고 있다 · 말할 것이다"를 예고하지
              않는다(K-7). 경고 표현 · 점멸 · 포커스 대상 0(조작 요소 없음 — 진입 포커스는 기존대로 제목). 닫힘 = "준비됐어요".
              D-144 — 항목은 라벨 · 값을 한 줄에 둔다(라벨 칸 고정 폭 · 값은 줄바꿈 허용 · 말줄임 0). */}
          {personaCard && (
            <section aria-labelledby="persona-card-title" className="card">
              <h2 id="persona-card-title">{PERSONA_CARD_COPY.title}</h2>
              <p>{PERSONA_CARD_COPY.guide}</p>
              <dl>
                {personaCard.rows.map((row) => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    {/* 가림 "○○"은 화면에 그대로, 스크린리더에는 "가려진 이름"(UX-014 v1.38 (3)). 줄바꿈 허용 · 말줄임 0. */}
                    <dd>
                      {splitMaskedValue(row.value).map((segment, i) =>
                        segment.masked ? (
                          <span key={i}>
                            <span aria-hidden="true">{segment.text}</span>
                            <span className="sr-only">{MASK_ACCESSIBLE_NAME}</span>
                          </span>
                        ) : (
                          <span key={i}>{segment.text}</span>
                        ),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              {/* §88(UX D-131 (5)) — 고지 ⓐ는 카드 출처로 갈린다(v1 = noticeVirtual · v2 self = noticeInput — readSessionPersonaCard가 고른다). */}
              <p>{personaCard.notice}</p>
              <p>
                <b>{PERSONA_CARD_COPY.noticeNoRevisit}</b>
              </p>
            </section>
          )}
          <WebDarkModeNotice />
          <DeviceSkinPicker value={skinPicker.value} source={skinPicker.source} onChange={skinPicker.onChange} />
        </div>
        {/* 주 버튼 — 화면 하단(엄지 도달 · P-30 (2)(3)). D-144 — 내용이 넘치는 작은 화면에서도 아래에 붙어 있다. */}
        <div className="foot">
          <div className="wrap">
            <p>{PREROLL_NOTICE}</p>
            <button type="button" className="go" onClick={onConfirm}>
              {PRE_CALL_NOTICE.confirmLabel}
            </button>
          </div>
        </div>
      </main>
    </Drill>
  );
}
