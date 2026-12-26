"use client";

// §144(DECISIONS #257) 저장한 목소리 목록 — 챌린지 만들기(UX-019 '보낼 목소리' · 고르기)와 '내 정보' 허브(/me · 사용처 수)가 같이 쓴다.
// 삭제 확인 문구는 여기 한 곳(녹음 즉시 삭제 + 이 목소리로 만든 챌린지 링크도 사라짐 — DECISIONS #257 Q4).
// UX D-178 — 확인은 그 목소리 바로 아래에서 묻는다(`AskInline`). 허브는 남은 날 칸, 만들기는 고르는 줄 — 모양은 각 화면 CSS가 정한다.
import { useState } from "react";
import AskInline from "@/components/ui/AskInline";
import { daysLeftLabel, type VoiceProfileSummary } from "@/lib/voices/voiceProfileConsent";

const DAY_MS = 86_400_000;
/** 가장 긴 보관 기간(30일) — 칸 하나가 하루. */
const DAY_CELLS = 30;

function deleteQuestion(label: string): string {
  return `「${label}」 목소리를 지울까요? 녹음이 바로 지워지고, 이 목소리로 만든 챌린지 링크도 함께 사라집니다.`;
}

type Props = {
  profiles: readonly VoiceProfileSummary[];
  nowMs: number;
  onDelete: (profile: VoiceProfileSummary) => void;
  deletingId: string | null;
  disabled?: boolean;
  /** 있으면 라디오로 고른다(만들기 화면). */
  select?: { selectedId: string | null; onSelect: (profileId: string) => void };
  /** 있으면 "챌린지 N개"를 함께 보인다(허브). */
  usage?: Readonly<Record<string, number>>;
};

export default function VoiceProfileList({ profiles, nowMs, onDelete, deletingId, disabled, select, usage }: Props) {
  const [askId, setAskId] = useState<string | null>(null);
  if (profiles.length === 0) return null;

  const rows = profiles.map((profile) => {
    const { profileId, label } = profile;
    const left = daysLeftLabel(profile.retentionDeleteAtMs, nowMs);
    const asking = askId === profileId;
    const openerId = `voice-delete-${profileId}`;
    const deleteButton = (
      <button
        type="button"
        id={openerId}
        className="txt"
        onClick={() => setAskId(profileId)}
        disabled={disabled || deletingId !== null}
        aria-label={`${label} 삭제`}
      >
        {deletingId === profileId ? "지우는 중" : "삭제"}
      </button>
    );
    const ask = asking && (
      <AskInline
        text={deleteQuestion(label)}
        yes="지우기"
        openerId={openerId}
        look={select ? undefined : { row: "acts", yes: "ink", no: "txt" }}
        onNo={() => setAskId(null)}
        onYes={() => {
          setAskId(null);
          onDelete(profile);
        }}
      />
    );

    if (select) {
      return (
        <li key={profileId}>
          <div className="vrow">
            <label className="pick">
              <input
                type="radio"
                name="voice-profile"
                value={profileId}
                checked={select.selectedId === profileId}
                onChange={() => select.onSelect(profileId)}
                disabled={disabled}
              />
              <span>
                <b>{label}</b>
                <small>{left}</small>
              </span>
            </label>
            {deleteButton}
          </div>
          {ask}
        </li>
      );
    }
    const cells = Math.min(DAY_CELLS, Math.max(1, Math.ceil((profile.retentionDeleteAtMs - nowMs) / DAY_MS)));
    return (
      <li key={profileId} className="v" aria-busy={deletingId === profileId}>
        <div>
          <p className="n">{label}</p>
          <p className="m">
            <b>{left}</b>
            {usage && ` · 챌린지 ${usage[profileId] ?? 0}개`}
          </p>
        </div>
        {!asking && deleteButton}
        <div className="days" aria-hidden="true">
          {Array.from({ length: DAY_CELLS }, (_, i) => (
            <i key={i} className={i < cells ? "l" : undefined} />
          ))}
        </div>
        {ask}
      </li>
    );
  });
  return <ul className={select ? "voices" : undefined}>{rows}</ul>;
}
