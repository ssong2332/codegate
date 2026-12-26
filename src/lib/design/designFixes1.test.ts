// 디자인 개선 1차(docs/research/design-review-2026-12.md Q1 ~ Q5 · M1 · M2) 시험 —
// 문구 원문 · 리포트 주 버튼 경우표 P1 ~ P3 · 첫 화면 맛보기 카드 숨김 · /taste 배선 · 로그인 배치 · 이름 하나.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tasteCandidates, pickTasteItem, type DrillItem } from "../../content/drills/items.ts";
import { resolveRewindEntry } from "../rewind/rewindEntry.ts";
import { reportPrimaryAction, resolveResultCard, type ResultCardInput } from "../report/resultCard.ts";
import { APP_ROUTE_PATHS, PUBLIC_PAGE_META, isKnownAppPath } from "../seo/publicPages.ts";
import { INFO_PATHS, isAnonymousOutsideRecipientFlow } from "../auth/anonymousScope.ts";
import {
  DAMAGE_STAT_SOURCE_LABEL,
  DAMAGE_STAT_SOURCE_URL,
  DAMAGE_STAT_TEXT,
  LANDING_GAIN_LINE,
  LANDING_TIME_LINE,
  SERVICE_NAME,
  TASTE_COPY,
} from "./designCopy.ts";

const read = (f: string) => readFileSync(f, "utf8");
const css = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "");
const codeOnly = (f: string) => read(f).replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");

const ITEM: DrillItem = {
  id: "dr-test1",
  kind: "sms",
  sender: "070-0000-0000",
  body: "시험용 문자",
  answer: "scam",
  signals: ["a", "b"],
  explanation: "x",
  source: { kind: "original" },
  reviewStatus: "approved",
  reviewedBy: "t",
  reviewedAt: "2026-12-07",
  tasteEligible: true,
};

test("[DC1] 문구 원문 — 통계는 사용자 확정 그대로 · 출처 주소 · 소요 시간 · 얻는 것", () => {
  assert.equal(DAMAGE_STAT_TEXT, "2025년 1~11월 보이스피싱 피해액 1조 1,330억 원, 21,588건");
  assert.equal(DAMAGE_STAT_SOURCE_LABEL, "출처: 금융위원회(2025.12.30)");
  assert.equal(DAMAGE_STAT_SOURCE_URL, "https://www.fsc.go.kr/no010101/85959");
  assert.equal(LANDING_TIME_LINE, "한 판 약 3~5분");
  assert.equal(LANDING_GAIN_LINE, "끝나면: 막아낸 수법과 속을 뻔한 순간을 짚어 드려요");
  // 금지 문구(OQ-5 · X7) — 화면 문구 전부에서 점수 · 등급 · 완벽 · 이제 안전 0.
  const all = JSON.stringify(TASTE_COPY) + LANDING_GAIN_LINE;
  assert.ok(!/점수|등급|완벽|이제 안전/.test(all));
});

test("[DC2] 첫 화면 — 2줄 · 출처 링크 · 순서 안내는 누르는 행처럼 안 보임 · 360×640 숨김 클래스 유지", () => {
  const page = read("src/app/page.tsx");
  const code = codeOnly("src/app/page.tsx");
  assert.ok(code.includes("{LANDING_TIME_LINE}") && code.includes("{LANDING_GAIN_LINE}"));
  assert.ok(code.includes("{DAMAGE_STAT_TEXT}"));
  assert.match(code, /<a\s+href=\{DAMAGE_STAT_SOURCE_URL\}\s+target="_blank"\s+rel="noopener noreferrer"/);
  assert.ok(page.includes('<section aria-labelledby="landing-steps-title"')); // 긴 랜딩 시안(2026-12-07) — 히어로 밖 섹션
  const steps = code.match(/<ol[\s\S]*?<\/ol>/)?.[0] ?? "";
  // 긴 랜딩 시안 — 섹션 3은 큰 번호 · 굵은 단계 제목을 쓴다(제목 위계). 누르는 행처럼 보이게 하는 구분선 · 링크 · 버튼만 금지.
  assert.ok(steps && !/border-b-2|border-t-2|<Link|<button|href=/.test(steps), "순서 안내가 누르는 행처럼 그려진다");
  assert.ok(!/운영 주체|운영자|주관/.test(code), "운영 주체 표기는 두지 않는다(사용자 결정)");
});

test("[DC3] 첫 화면 맛보기 카드 — 승인 + 맛보기 문항이 있을 때만(0개 · draft · 맛보기 불가면 숨김)", () => {
  const code = codeOnly("src/app/page.tsx");
  assert.ok(code.includes("const HAS_TASTE = tasteCandidates().length > 0;"));
  assert.ok(/\{HAS_TASTE && \(\s*<section/.test(code), "카드가 HAS_TASTE 밖에 있다");
  assert.equal(tasteCandidates([]).length, 0);
  assert.equal(tasteCandidates([{ ...ITEM, reviewStatus: "draft" }]).length, 0);
  assert.equal(tasteCandidates([{ ...ITEM, tasteEligible: false }]).length, 0);
  assert.equal(tasteCandidates([ITEM]).length, 1);
  assert.equal(pickTasteItem([], () => 0), null);
});

test("[DC4] /taste — 공개 · 저장 0 · 연령 판정 재사용 · 승인 문항만 · 준비 중 상태 · 색 단독 금지", () => {
  const code = codeOnly("src/app/taste/page.tsx");
  assert.ok(code.includes("resolveAgeGateDecision(isAtLeast14)"));
  assert.ok(code.includes("pickTasteItem()"));
  assert.ok(code.includes("{C.preparing}") && TASTE_COPY.preparing === "지금은 맛보기를 준비 중이에요");
  assert.ok(code.includes('setStep(picked ? "question" : "preparing")'), "문항 0개일 때 준비 중으로 가지 않는다");
  assert.ok(!/firebase|@\/lib\/api|fetch\(|localStorage|sessionStorage|useCurrentUser/.test(code), "저장 · 호출 · 로그인 의존이 있다");
  assert.ok(code.includes('LineIcon name={correct ? "check" : "alert"}'), "정답 · 오답이 아이콘 없이 색만으로 갈린다");
  assert.ok(code.includes('aria-live="polite"') && code.includes("headingRef.current?.focus()"));
  // 라우트 등록 — 공개 · 알려진 앱 경로 · 익명도 열림 · 검색 제목.
  assert.ok((APP_ROUTE_PATHS as readonly string[]).includes("/taste") && isKnownAppPath("/taste"));
  assert.ok((INFO_PATHS as readonly string[]).includes("/taste"));
  assert.equal(isAnonymousOutsideRecipientFlow(true, "/taste"), false);
  assert.ok(PUBLIC_PAGE_META["/taste"].title.endsWith(SERVICE_NAME));
  assert.match(codeOnly("src/app/taste/layout.tsx"), /PUBLIC_PAGE_META\["\/taste"\]/);
});

test("[DC5] 리포트 주 버튼 경우표 P1 ~ P3 — 주 버튼은 언제나 하나", () => {
  const base: ResultCardInput = {
    reportStatus: "ready",
    tacticsUsed: ["인증번호 요구", "신원정보 직접 요구"],
    deceivedMoments: [],
    isChallengeSession: false,
    afterForcedReplay: false,
    unanswered: false,
  };
  const card = (patch: Partial<ResultCardInput>) => resolveResultCard({ ...base, ...patch }, resolveRewindEntry);
  const moment = [{ tactic: "인증번호 요구" }];
  // P1 — 속은 순간 있음(C5 되감기) · 모두 막아냄(C6) = 근거(요약 카드) 아래(2026-12-24)
  assert.equal(reportPrimaryAction(card({ deceivedMoments: moment }), true), "evidence");
  assert.equal(reportPrimaryAction(card({}), false), "evidence");
  // P2 — 카드 없음 + 되감기 available
  assert.equal(reportPrimaryAction(card({ reportStatus: "pending" }), true), "rewind");
  assert.equal(reportPrimaryAction(card({ tacticsUsed: [] }), true), "rewind");
  // P3 — 카드 없음 + 되감기 없음
  assert.equal(reportPrimaryAction(card({ reportStatus: "error" }), false), "scenarios");
  assert.equal(reportPrimaryAction(card({ isChallengeSession: true }), false), "scenarios");
  // 한 번에 주 버튼 둘이 되는 입력 조합이 없다(카드 next 있음 ∧ 아래도 primary 인 경우 0).
  for (const status of ["pending", "ready", "error"] as const) {
    for (const moments of [[], moment]) {
      for (const rewind of [true, false]) {
        const view = card({ reportStatus: status, deceivedMoments: moments });
        const a = reportPrimaryAction(view, rewind);
        const primaries = [a === "evidence", a === "rewind" && rewind, a === "scenarios"].filter(Boolean).length;
        assert.equal(primaries, 1, `${status}/${moments.length}/${rewind}`);
      }
    }
  }
});

test("[DC6] 리포트 화면 배선 — 하단 primary는 경우표로만 · 기존 버튼 전부 남음 · 카드 버튼이 주", () => {
  const code = codeOnly("src/app/report/page.tsx");
  assert.ok(code.includes("const primaryAction = reportPrimaryAction(resultCard, rewindEntry === \"available\");"));
  // UX D-178 — 큰 단추(`go`)는 표가 고른 하나뿐이고, 나머지는 줄(`row`)이다. 큰 단추가 놓이는 자리 셋은 서로 다른 값에서만 그려진다.
  assert.equal((code.match(/className="go"/g) ?? []).length, 1, "큰 단추를 표 밖에서 직접 그린다");
  assert.match(code, /const nextButton = next && \(\s*<button type="button" className="go"/);
  assert.equal((code.match(/\{nextButton\}/g) ?? []).length, 1);
  assert.ok(code.includes('{primaryAction === "evidence" && <div className="act">{nextButton}</div>}'));
  assert.deepEqual(code.match(/\{[^{}]*Button\("(?:go|row)"\)\}/g), [
    '{primaryAction === "rewind" && rewindEntry === "available" && rewindButton("go")}',
    '{primaryAction === "scenarios" && scenariosButton("go")}',
    '{primaryAction !== "rewind" && rewindEntry === "available" && rewindButton("row")}',
    '{primaryAction !== "scenarios" && scenariosButton("row")}',
  ]);
  const next = code.slice(code.indexOf('<div id="report-next"'));
  assert.ok(next.length < code.length, "다음에 할 일 칸을 찾지 못했다");
  for (const label of ["그 순간 다시 해보기", "대화 되짚어보기(리플레이 해설)", "내가 속았던 순간 모아보기", "다른 시나리오 훈련하기", "히스토리 보기", "처음으로"]) {
    assert.ok(code.includes(label), `지운 버튼: ${label}`);
  }
  // 줄마다 누르면 가는 곳도 그대로다.
  for (const [label, to] of [["대화 되짚어보기(리플레이 해설)", "/report/replay"], ["내가 속았던 순간 모아보기", "/report/archive"], ["히스토리 보기", "/history"]]) {
    const at = next.indexOf(`<span>${label}</span>`);
    assert.ok(at > 0, `줄이 없다: ${label}`);
    const button = next.slice(next.lastIndexOf("<button", at), at);
    assert.ok(button.includes('className="row"') && button.includes(to), `${label} → ${to}`);
  }
  // 종료 화면 — 한 상태에 큰 단추 하나(처음으로 / 다시 시도 / 대화 되짚어보기 / 리포트 보기는 서로 다른 상태 · 챌린지 분기).
  const end = codeOnly("src/app/session/end/page.tsx");
  assert.equal((end.match(/className="go"/g) ?? []).length, 4);
  assert.match(end, /\{state === "no-session" && \(\s*<button type="button" className="go" onClick=\{handleGoHome\}>/);
  assert.match(end, /\{state === "error" && \(\s*<button type="button" className="go" onClick=\{handleRetry\}>/);
  assert.match(end, /\{state === "ended" &&\s*\(challenge \? \(\s*<button type="button" className="go" onClick=\{handleViewReplay\}>[\s\S]*?\) : \(\s*<button type="button" className="go" onClick=\{handleViewReport\}>/);
});

test("[DC7 · D-178] 로그인 — 첫 화면과 같은 초록 방 · 처음으로 링크 · Google 로고 원색 · 낮은 화면에서 그림이 줄어 단추가 밀리지 않는다", () => {
  const code = codeOnly("src/app/(auth)/login/page.tsx");
  const login = css("src/app/(auth)/login/login.css");
  assert.match(code, /<section className="room top">\s*<Link href="\/" className="home">\s*\{LOGIN_BACK_LABEL\}/);
  assert.match(login, /\.home\{[^}]*min-height:48px/);
  assert.match(login, /\.home::before\{content:"";[^}]*rotate\(-45deg\)/, "뒤로 화살이 없다");
  assert.ok(code.includes("{LOGIN_TITLE_LINES[0]}") && code.includes("{LOGIN_TITLE_LINES[1]}"));
  // 360×640 — 낮은 화면에서는 방의 고정 높이를 풀고 그림이 줄어든다(넘침을 만든 고정 높이 256px은 낮은 화면에 없다).
  const low = login.match(/@media\(max-height:700px\) and \(max-width:899px\)\{((?:[^{}]*\{[^{}]*\})*)\}/)?.[1] ?? "";
  assert.match(low, /\.top\{min-height:0\}/);
  const heights = [...low.matchAll(/min-height:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(heights.length > 0 && Math.max(...heights) <= 120, `낮은 화면에 큰 고정 높이가 있다: ${heights}`);
  // Google 단추 — 4색 로고 · 흰 칸 · 라벨 그대로(브랜드 지침 원문 확인 전).
  assert.match(login, /\.g\{[^}]*background:#fff\}/);
  assert.ok(code.includes('<i className="g">') && code.includes("Google로 로그인") && code.includes('aria-label="Google 계정으로 로그인"'));
  assert.equal((code.match(/fill="#(?:EA4335|4285F4|FBBC05|34A853)"/g) ?? []).length, 4);
  assert.ok(code.includes("ANONYMOUS_LOGIN_NOTICE") && code.includes('role="alert"'));
  // 첫 화면 → 로그인 전환 단절 제거: 같은 바탕 색 · 같은 법적 링크 줄.
  const theme = (f: string) => codeOnly(f).match(/themeColor="(#[0-9A-F]{6})"/)?.[1];
  assert.ok(theme("src/app/page.tsx"));
  assert.equal(theme("src/app/(auth)/login/page.tsx"), theme("src/app/page.tsx"));
  assert.ok(code.includes("<LegalLinks"));
});

test("[DC8] 이름 하나 — 탭 제목 · 머리줄 · 공유 · 매니페스트가 같은 이름으로 시작한다", () => {
  const layout = read("src/app/layout.tsx");
  const title = layout.match(/const SITE_TITLE = "([^"]+)";/)?.[1] ?? "";
  assert.ok(title.startsWith(SERVICE_NAME), title);
  assert.ok(!/백신|AI 금융사기/.test(title));
  // "링크가 도착한 모습" 미리보기는 실제 공유 카드와 같은 글이어야 한다.
  assert.ok(read("src/lib/challenge/inviteCopy.ts").includes(`title: "${title}"`));
  assert.ok(layout.includes(`siteName: "${SERVICE_NAME}"`));
  assert.ok(read("src/app/manifest.ts").includes(`name: "${SERVICE_NAME}"`));
  assert.ok(codeOnly("src/app/page.tsx").includes("{SERVICE_NAME}"));
});
