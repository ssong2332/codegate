// 동의 화면 공용 — 개인정보 수집 · 이용 고지 4가지(목적 · 항목 · 보유 · 거부)와 방침 링크(점검표 6).
import Link from "next/link";
import { EXTERNAL_TRANSFER_NOTICE, type CollectionNotice } from "@/lib/consent/collectionNotice";

export default function CollectionNoticeBox({ notice }: { notice: CollectionNotice }) {
  return (
    <section aria-label={notice.heading} className="flex flex-col gap-2 rounded-[8px] border-[1.5px] border-line bg-white p-4">
      <h2 className="text-[17px] font-bold text-ink">{notice.heading}</h2>
      <dl className="flex flex-col gap-1.5 text-[15px] leading-[1.55] text-ink">
        {notice.rows.map((row) => (
          <div key={row.label} className="flex gap-2">
            <dt className="w-10 shrink-0 font-semibold text-ink-sub">{row.label}</dt>
            <dd>{row.text}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[15px] leading-[1.55] text-ink-sub">{EXTERNAL_TRANSFER_NOTICE}</p>
      <Link href="/privacy" className="min-h-[44px] w-fit py-2 text-[15px] font-semibold text-brand underline">
        개인정보처리방침 전체 보기
      </Link>
    </section>
  );
}
