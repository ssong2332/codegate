import type { Metadata } from "next";
import Link from "next/link";
import Drill from "@/components/ui/drill/Drill";
import LegalLinks from "@/components/LegalLinks";
import { FAQ_ITEMS } from "@/lib/faq/faqContent";
import { PUBLIC_PAGE_META } from "@/lib/seo/publicPages";
import SiteLogo from "../SiteLogo";
import "../reading.css";

// §133(DECISIONS #249 · UX D-162) — 자주 묻는 질문. 공개 경로(RouteGuard PUBLIC_PATHS · anonymousScope INFO_PATHS) · 읽기 전용(호출 0).
// UX D-162 — 접기 없이 답을 모두 펼쳐 둔다(어르신 사용자가 한 번 더 누를 필요 없게). UX D-178 — 질문이 가장 크고, 답이 "아니요."로 시작하면 그 말을 먼저 크게 보인다(글은 원문 그대로).
export const metadata: Metadata = PUBLIC_PAGE_META["/faq"];

const NO = "아니요. ";

export default function FaqPage() {
  return (
    <Drill className="s-reading" themeColor="#FFFFFF">
      <main className="faq">
        <SiteLogo />
        <article className="wrap">
          <div className="ttl">
            <h1>자주 묻는 질문</h1>
          </div>
          {FAQ_ITEMS.map((item, index) => (
            <section key={item.question} aria-labelledby={`faq-${index + 1}`} className="qa">
              <h2 id={`faq-${index + 1}`}>{item.question}</h2>
              <div className="ans">
                {item.answer.map((line, i) => (
                  <p key={line}>
                    {i === 0 && line.startsWith(NO) ? (
                      <>
                        <b className="no">{NO}</b>
                        {line.slice(NO.length)}
                      </>
                    ) : (
                      line
                    )}
                  </p>
                ))}
              </div>
            </section>
          ))}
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
