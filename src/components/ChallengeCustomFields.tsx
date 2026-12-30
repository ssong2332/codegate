"use client";

// W6+c — 지인에게 보내기 '통화 내용 맞추기' 묶음(docs/ux/challenge-custom-create.md 3 ~ 7절). 판정은 `@/lib/challenge/customization`의 표를 읽는다 —
// 이 파일에 표 · 정규식을 따로 적지 않는다. 받는 분에게는 통화가 끝날 때까지 보이지 않는다(⛔ 이 값을 받는 쪽 화면에서 읽지 않는다).
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChoiceChip } from "@/components/ui";
import { PERSONA_REGION_OPTIONS } from "@/lib/personacard/personaCardInput";
import {
  CHALLENGE_PLACE_KINDS,
  DEMAND_CHIP_MAN,
  DEMAND_INPUT_ERROR_LINE,
  VOUCHER_DEMAND_ERROR_LINE,
  CHALLENGE_DEMAND_MAX_WON,
  demandMaxWon,
  PURPOSE_LABEL,
  RELATION_LABEL,
  autoDemandPreview,
  customRowFor,
  digitsOnly,
  formProblems,
  knownInfoSummary,
  parseDemandMan,
  purposeAvailable,
  purposeChips,
  purposeUnavailableLine,
  type CustomDifficulty,
  type CustomErrorSlot,
  type CustomForm,
  type NameReader,
} from "@/lib/challenge/customization";

export const CUSTOM_ADDRESS_ANCHOR_ID = "challenge-custom-address";
export const CUSTOM_DEMAND_ROW_ID = "challenge-custom-demand";

/** 줄 하나(이름 · 지금 값)와, 누르면 열리는 판(UX D-188). 판은 표준 `<dialog>`라 초점 가둠 · Esc · 뒤로가기 닫기를 브라우저가 맡는다. */
function PickSheet({ id, title, value, open, onOpen, onClose, disabled, children }: { id?: string; title: string; value: string; open: boolean; onOpen: () => void; onClose: () => void; disabled?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el || el.open === open) return;
    if (open) el.showModal();
    else el.close();
  }, [open]);
  return (
    <>
      <button type="button" id={id} className="set" aria-haspopup="dialog" onClick={onOpen} disabled={disabled}>
        <span>{title}</span> <i>{value}</i>
      </button>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        className="sheet"
        onClose={onClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose(); // 판 바깥(뒤 배경)을 눌렀다
        }}
      >
        <div>
          <h3 id={titleId}>{title}</h3>
          {children}
          <button type="button" className="btn2" onClick={onClose}>
            확인
          </button>
        </div>
      </dialog>
    </>
  );
}

type Props = {
  scenarioId: string;
  level: CustomDifficulty;
  value: CustomForm;
  onChange: (next: CustomForm) => void;
  readName: NameReader;
  /** 서버 거부로 받은 줄(칸별). */
  errors: Partial<Record<CustomErrorSlot, string>>;
  /** P5 · P6 — 난이도에 없는 명목을 자동으로 돌렸다는 안내. */
  purposeResetNote: boolean;
  disabled?: boolean;
};

const FIELD_CLASS =
  "min-h-[52px] rounded-[8px] border-[1.5px] border-line-strong bg-white px-4 py-3 text-[18px] text-ink focus:border-brand focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50";

export default function ChallengeCustomFields({ scenarioId, level, value, onChange, readName, errors, purposeResetNote, disabled }: Props) {
  const id = useId();
  const row = customRowFor(scenarioId);
  const [sheet, setSheet] = useState<"purpose" | "demand" | null>(null);
  if (!row) return null;

  const set = (patch: Partial<CustomForm>) => onChange({ ...value, ...patch });
  const problems = formProblems(value, row, readName, level);
  const demandMax = demandMaxWon(row, level);
  const hasAddress = row.addresses.length > 0;
  const hasPurpose = purposeChips(row).length > 0;
  const demandInputError = problems.demand ? (demandMax < CHALLENGE_DEMAND_MAX_WON ? VOUCHER_DEMAND_ERROR_LINE : DEMAND_INPUT_ERROR_LINE) : errors.demand;
  const parsed = value.demand === "custom" ? parseDemandMan(value.demandInput) : null;
  // E5 — 서버가 이름을 거부하면 펼침을 강제한다(F3).
  const knownOpen = value.knownOpen || Boolean(errors.name);
  const nameError = problems.name ? "이름은 한글이나 영문 2~10자로 넣어 주세요." : errors.name;

  const [knownTitle, knownValue] = knownInfoSummary(value, readName).split(" — ");
  const demandLabel = value.demand === "auto" ? "자동" : value.demand === "custom" ? (parsed !== null && !problems.demand ? `${parsed / 10_000}만` : "확인 필요") : problems.demand ? "확인 필요" : `${value.demand}만`;
  const closeSheet = () => setSheet(null);

  const errLine = (text: string | undefined) =>
    text ? (
      <p role="alert" className="flex items-center gap-2 text-base text-danger">
        <span aria-hidden="true">⚠</span>
        <span>{text}</span>
      </p>
    ) : null;

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4 rounded-[8px] border-[1.5px] border-line bg-white p-4">
      <h2 id={`${id}-title`} className="text-[17px] font-bold leading-[1.4] text-ink">
        통화 내용 맞추기
      </h2>
      <p className="text-[17px] leading-relaxed text-ink-sub">
        받는 분에게 맞춰 통화 내용을 정해요. 호칭만 고르면 나머지는 자동으로 정해져요. 받는 분은 통화가 끝날 때까지 이 내용을 볼 수 없어요.
      </p>

      {hasAddress && (
        <fieldset id={CUSTOM_ADDRESS_ANCHOR_ID} className="flex scroll-mt-28 flex-col gap-2">
          <legend className="mb-1 text-[15px] font-semibold text-ink">받는 분을 뭐라고 부를까요? (꼭 골라 주세요)</legend>
          <div role="radiogroup" aria-label="받는 분을 부를 호칭" className="grid grid-cols-2 gap-2">
            {row.addresses.map((term) => (
              <ChoiceChip key={term} selected={value.address === term} disabled={disabled} className="min-h-[52px] text-[18px]" onClick={() => set({ address: term })}>
                {term}
              </ChoiceChip>
            ))}
          </div>
          {errLine(errors.address)}
        </fieldset>
      )}

      {hasAddress && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-[15px] font-semibold text-ink">나는 받는 분의 … (선택)</legend>
          <div className="grid grid-cols-2 gap-2">
            {row.relations.map((rel) => (
              <ChoiceChip
                key={rel}
                kind="toggle"
                selected={value.relation === rel}
                disabled={disabled}
                className="min-h-[52px] text-[18px]"
                onClick={() => set({ relation: value.relation === rel ? null : rel })}
              >
                {RELATION_LABEL[rel]}
              </ChoiceChip>
            ))}
          </div>
          <p className="text-[15px] leading-relaxed text-ink-sub">
            {`안 고르면 '${RELATION_LABEL[row.defaultRelation ?? row.relations[0]]}'로 보고 따로 말하지 않아요.`}
          </p>
          {errLine(errors.relation)}
        </fieldset>
      )}

      <div className="sets">
        {hasPurpose && (
          <>
            <PickSheet title="어떤 일로 돈을 요구할까요?" value={value.purposeTag ? PURPOSE_LABEL[value.purposeTag] : "자동"} open={sheet === "purpose"} onOpen={() => setSheet("purpose")} onClose={closeSheet} disabled={disabled}>
              <div role="radiogroup" aria-label="돈을 요구하는 상황" className="flex flex-wrap gap-2">
                <ChoiceChip selected={value.purposeTag === null} disabled={disabled} onClick={() => set({ purposeTag: null })}>
                  자동
                </ChoiceChip>
                {purposeChips(row).map((tag) => {
                  const ok = purposeAvailable(row, level, tag);
                  const noteId = `${id}-purpose-${tag}`;
                  return (
                    <span key={tag} className="flex flex-col items-start gap-0.5">
                      <ChoiceChip
                        selected={value.purposeTag === tag}
                        unavailable={!ok}
                        disabled={disabled}
                        describedBy={ok ? undefined : noteId}
                        onClick={() => set({ purposeTag: tag })}
                      >
                        {PURPOSE_LABEL[tag]}
                      </ChoiceChip>
                      {!ok && (
                        <span id={noteId} className="text-[14px] text-ink-sub">
                          {purposeUnavailableLine(row, tag)}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </PickSheet>
            {purposeResetNote && <p role="status" className="text-[15px] text-ink-sub">이 난이도에는 없는 상황이라 자동으로 바꿨어요.</p>}
            {errLine(errors.purpose)}
          </>
        )}

        <PickSheet id={CUSTOM_DEMAND_ROW_ID} title="얼마를 요구할까요?" value={demandLabel} open={sheet === "demand"} onOpen={() => setSheet("demand")} onClose={closeSheet} disabled={disabled}>
          <div role="radiogroup" aria-label="요구 금액" className="flex flex-wrap gap-2">
            <ChoiceChip selected={value.demand === "auto"} disabled={disabled} onClick={() => set({ demand: "auto" })}>
              자동
            </ChoiceChip>
            {DEMAND_CHIP_MAN.filter((man) => man * 10_000 <= demandMax).map((man) => (
              <ChoiceChip key={man} selected={value.demand === man} disabled={disabled} onClick={() => set({ demand: man })}>
                {man}만
              </ChoiceChip>
            ))}
            <ChoiceChip selected={value.demand === "custom"} disabled={disabled} onClick={() => set({ demand: "custom" })}>
              직접 입력
            </ChoiceChip>
          </div>
          {value.demand === "custom" && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  aria-label="요구 금액(만 원)"
                  aria-invalid={problems.demand || undefined}
                  maxLength={4}
                  value={value.demandInput}
                  onChange={(event) => set({ demandInput: digitsOnly(event.target.value) })}
                  disabled={disabled}
                  className={`${FIELD_CLASS} w-32`}
                />
                <span className="text-[18px] text-ink">만 원</span>
              </div>
              {parsed !== null && <p className="text-[15px] text-ink-sub">{parsed / 10_000}만 원</p>}
            </div>
          )}
          {value.demand === "auto" && <p className="text-[15px] text-ink-sub">{autoDemandPreview(scenarioId, hasPurpose ? value.purposeTag : null)}</p>}
          {value.demand === "custom" && errLine(demandInputError)}
        </PickSheet>
        {value.demand !== "custom" && errLine(demandInputError)}

        {row.knownInfo && (
          <PickSheet title={knownTitle} value={problems.name || errors.name ? "확인 필요" : knownValue} open={knownOpen} onOpen={() => set({ knownOpen: true })} onClose={() => knownOpen && set({ knownOpen: false })} disabled={disabled}>
            <p className="text-[15px] leading-relaxed text-ink-sub">넣으면 사기범이 진짜 가족처럼 자연스럽게 섞어 말해요. 실제 정보 대신 꾸민 정보를 넣어도 돼요.</p>
            <label className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold text-ink">받는 분 이름</span>
              <input
                type="text"
                autoComplete="off"
                maxLength={20}
                value={value.recipientName}
                onChange={(event) => set({ recipientName: event.target.value })}
                placeholder="예: 김영희"
                aria-invalid={Boolean(nameError) || undefined}
                disabled={disabled}
                className={FIELD_CLASS}
              />
            </label>
            {errLine(nameError)}
            <label className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold text-ink">받는 분이 사는 곳(시 · 도)</span>
              <select value={value.region} onChange={(event) => set({ region: event.target.value })} disabled={disabled} className={FIELD_CLASS}>
                <option value="">고르지 않음</option>
                {PERSONA_REGION_OPTIONS.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[15px] font-semibold text-ink">내가 다니는 곳</legend>
              <div className="flex flex-wrap gap-2">
                {CHALLENGE_PLACE_KINDS.map((kind) => (
                  <ChoiceChip key={kind} kind="toggle" selected={value.placeKind === kind} disabled={disabled} onClick={() => set({ placeKind: value.placeKind === kind ? null : kind })}>
                    {kind}
                  </ChoiceChip>
                ))}
              </div>
              <p className="text-[15px] text-ink-sub">이름은 넣지 않아요. 종류만 골라요.</p>
            </fieldset>
          </PickSheet>
        )}
      </div>
    </section>
  );
}
