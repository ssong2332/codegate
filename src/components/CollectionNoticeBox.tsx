// 동의 화면 공용 — 개인정보 수집 · 이용 고지 4가지(목적 · 항목 · 보유 · 거부)와 방침 링크(점검표 6). 글은 모두 `collectionNotice.ts` 원문이고, 여기서는 굵기와 줄만 정한다(UX D-178).
import Link from "next/link";
import { EXTERNAL_TRANSFER_NOTICE, SELF_COLLECTION_NOTICE, type CollectionNotice } from "@/lib/consent/collectionNotice";
import "@/app/notice.css";

/** 원문의 한 부분을 굵게 — 원문이 바뀌어 그 말이 없으면 굵기 없이 원문 그대로. */
function Bold({ text, part }: { text: string; part: string }) {
  const at = text.indexOf(part);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <b>{part}</b>
      {text.slice(at + part.length)}
    </>
  );
}

const sentences = (text: string) => text.match(/[^.]+\.?/g) ?? [text];

function OwnRow({ label, text }: { label: string; text: string }) {
  if (label === "목적" || label === "항목") {
    return (
      <dd className="cut">
        {(text.match(/[^,.]+[,.]?/g) ?? [text]).map((part) => (
          <span key={part}>{part.trim()} </span>
        ))}
      </dd>
    );
  }
  if (label !== "보유") return <dd>{text}</dd>;
  const [recording, ...records] = sentences(text);
  return (
    <dd>
      <p>
        <Bold text={recording} part="훈련이 끝나면 삭제합니다." />
      </p>
      <div className="span" aria-hidden="true">
        <i className="r" />
        <i className="k" />
        <i className="e" />
        <span>훈련 끝</span>
      </div>
      <p>
        <Bold text={records.join("").trim()} part="삭제를 요청하실 때까지 보관합니다" />
      </p>
    </dd>
  );
}

export default function CollectionNoticeBox({ notice }: { notice: CollectionNotice }) {
  const own = notice === SELF_COLLECTION_NOTICE;
  return (
    <section aria-label={notice.heading} className={`s-notice ${own ? "own" : ""}`}>
      <h2>{notice.heading}</h2>
      <dl className={own ? "full" : "col"}>
        {notice.rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            {own ? <OwnRow label={row.label} text={row.text} /> : <dd>{row.text}</dd>}
          </div>
        ))}
      </dl>
      {own ? (
        <>
          <p className="out-to">
            <Bold text={EXTERNAL_TRANSFER_NOTICE} part="외부 업체(미국 등 국외 포함)로 전달됩니다." />
          </p>
          <div className="rows">
            <Link className="row" href="/privacy">
              <span>개인정보처리방침 전체 보기</span>
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="sub">{EXTERNAL_TRANSFER_NOTICE}</p>
          <Link className="txt" href="/privacy">
            개인정보처리방침 전체 보기
          </Link>
        </>
      )}
    </section>
  );
}
