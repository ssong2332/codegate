// 법적 고지 화면 공용 틀(개인정보처리방침 · 이용약관 · 문의) — 외부 점검 2026-10-21. 내용은 `@/lib/legal/legalContent`.
// 읽기 전용 화면이라 Firestore · Functions 호출이 없다. 초안 표식(DRAFT_NOTICE)을 맨 위에 항상 띄운다.
import Link from "next/link";
import SiteLogo from "@/app/SiteLogo";
import Drill from "@/components/ui/drill/Drill";
import LegalLinks from "@/components/LegalLinks";
import PageToc from "@/components/PageToc";
import { DRAFT_NOTICE, splitOperatorEmail, type LegalDocument } from "@/lib/legal/legalContent";
import "@/app/reading.css";

// UX-03 — 운영자 이메일은 눌러서 메일 앱을 여는 링크로 그린다(나머지 문구는 그대로 텍스트).
function withMailtoLink(text: string) {
  const parts = splitOperatorEmail(text);
  if (!parts) return text;
  return (
    <>
      {parts.before}
      <a href={parts.href}>{parts.email}</a>
      {parts.after}
    </>
  );
}

/** 전화번호뿐인 목록("경찰: 112") — 번호를 크게 보인다. 하나라도 아니면 보통 목록. */
function phoneRows(items: readonly string[]) {
  const rows = items.map((item) => /^([^:]+): (\d{3,4})$/.exec(item));
  return rows.every((row) => row !== null) ? rows.map(([, name, number]) => ({ name, number })) : null;
}

export default function LegalDocumentView({ doc }: { doc: LegalDocument }) {
  // UX D-140 (3) — 조항 제목이 곧 목록이다. 두 조항짜리(문의)는 한 화면에 다 보여 목록을 두지 않는다(UX D-178).
  const tocSections = doc.sections.map((section, index) => ({ id: `legal-section-${index + 1}`, label: section.heading }));
  const long = doc.sections.length > 2;
  return (
    <Drill className="s-reading" themeColor="#FFFFFF">
      <main className="doc">
        <SiteLogo />
        <article className="wrap">
          <div className="ttl">
            <h1 className="h2">{doc.title}</h1>
          </div>
          <div className={`body ${long ? "" : "solo"}`}>
            <p className="err draft" role="note">
              {DRAFT_NOTICE}
            </p>
            {long && <PageToc sections={tocSections} className="toc" />}
            {/* 넓은 화면 — 왼쪽에 늘 펼쳐 둔 목록(좁은 화면에서는 위의 접는 목록만 보인다). */}
            {long && (
              <nav className="toc open" aria-label="이 화면 목록">
                {tocSections.map((entry) => (
                  <a key={entry.id} href={`#${entry.id}`}>
                    {entry.label}
                  </a>
                ))}
              </nav>
            )}
            <p className="intro">{doc.intro}</p>
            {doc.sections.map((section, index) => {
              const phones = section.items && phoneRows(section.items);
              return (
                <section key={section.heading} className="cl">
                  <h2 id={tocSections[index].id} data-toc-target>
                    {section.heading}
                    {section.reviewNeeded && <small>검토 필요</small>}
                  </h2>
                  {section.paragraphs?.map((p) => (
                    <p key={p}>{withMailtoLink(p)}</p>
                  ))}
                  {phones ? (
                    <ul className="tel">
                      {phones.map((row) => (
                        <li key={row.number}>
                          {row.name} <b>{row.number}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    section.items && (
                      <ul>
                        {section.items.map((item) => (
                          <li key={item}>{withMailtoLink(item)}</li>
                        ))}
                      </ul>
                    )
                  )}
                </section>
              );
            })}
          </div>
        </article>
        <div className="end">
          <div className="wrap">
            <Link href="/" className="go">
              <span>처음으로</span>
            </Link>
          </div>
        </div>
        <LegalLinks className="legal wrap" />
      </main>
    </Drill>
  );
}
