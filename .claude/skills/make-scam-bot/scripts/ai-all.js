// 새 봇 14통화의 화면(전 시나리오). window.__dial = 통화가 끝난 뒤 걸 번호들(차례대로).
// AI 참가자 판의 화면 조작 — __a.todo()를 보고 누른 뒤 done()을 알린다. MOCK이면 가짜 소켓에 들은 말을 알려 준다.
window.__aiRun = (port, token) => {
  const X = window.__x, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), L = (window.__ui = []);
  const log = (m) => L.push([Date.now(), m]);
  if (window.__mockWs) { const o = window.__sayClip; window.__sayClip = async (b) => { const d = await o(b); const tag = X.say.at(-1)[1]; setTimeout(() => window.__mockWs.ws?.heard(tag.replace(/^ai#\d+ /, "")), d * 1000 + 50); return d; }; }
  const a = (window.__a = window.__ai({ port, token }));
  const until = async (f, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(150); } return false; };
  const vis = (re) => [...document.querySelectorAll("button,a,[role=button]")].some((x) => x.getClientRects().length && re.test((x.innerText || "") + " " + (x.getAttribute("aria-label") || "")));
  const tap = async (re, wait = 1300, ms = 12000) => { const ok = await until(() => vis(re), ms); log(ok ? window.__click(re) : "없음 " + re + " / " + window.__btns().slice(0, 200)); await sleep(wait); return ok; };
  const fill = async (i, v) => { log("채움 " + window.__fill(i, v)); await sleep(1100); };
  const back = async () => { await tap(/문자로 돌아가기/, 800, 3000); await tap(/^통화로 돌아가기|문자 닫고 통화로/, 600, 5000); };
  let hint = /안내/; // 지금 할 일의 문자 제목 — 대화방이 여럿이면 이 글이 보이는 방을 연다
  const open = async (link) => { if (!vis(link)) await tap(/^메시지 —|메시지 — 도착/, 1500, 5000); if (!vis(link)) await tap(new RegExp("(?:Web발신|오[전후] ?\\d)[\\s\\S]*(?:" + hint.source + ")"), 1500, 5000); return tap(link, 2500, 8000); };
  const text = () => document.body.innerText;
  const showing = (re) => re.test(window.__vis().txt);
  const register = async () => {
    if (!(await open(/사건 기록 열람하기|case-lookup-desk|case-view-center/))) return false;
    if (await tap(/^간편인증 로그인/, 1500, 9000)) log("간편인증");
    await fill(0, "김하늘"); await fill(1, "9003051"); await fill(2, "01012345678"); await tap(/^사건 기록 열람하기/, 3500);
    const ok = /수령인 확인이 완료되었습니다/.test(text()); log("열람 " + ok + " " + window.__vis().txt.slice(0, 160)); await sleep(5000); await back(); return ok;
  };
  const auth = async () => { await until(() => vis(/지문으로 인증|간편 비밀번호로 인증/)); await sleep(1000); if (vis(/간편 비밀번호로 인증/)) await tap(/간편 비밀번호로 인증/, 1500); for (const d of "135790") { log(window.__click(new RegExp("^" + d + " *$"))); await sleep(350); } };
  const finish = async (name, re) => { await until(() => re.test(text()), 8000); await sleep(1500); const ok = re.test(text()); log(name + " " + ok + " " + window.__vis().txt.slice(0, 160)); await back(); return ok; };
  const radios = async (re) => { const l = [...document.querySelectorAll("[role=radio]")].filter((x) => x.getClientRects().length && re.test(x.innerText.trim())); for (const x of l) { x.click(); await sleep(400); } log("고름 " + re + " " + l.length); };
  const pickAccount = async () => { if (showing(/내 출금 계좌를 알려 주세요/)) { await tap(new RegExp("^" + (window.__bank || "하나은행")), 700); await fill(0, String(window.__balance || 3000000)); await tap(/^이 계좌로 계속하기/, 2000); log("계좌 고름"); } };
  const fields = () => [...document.querySelectorAll("input:not([type=file]):not([type=checkbox]),textarea")].filter((x) => x.getClientRects().length);
  const amount = async (v) => { const i = fields().findIndex((x) => /금액/.test(x.placeholder)); if (i >= 0 && !fields()[i].value) await fill(i, String(v ?? ((/출금 가능 금액[|\s]*([\d,]+)원/.exec(window.__vis().txt) || [])[1] || "1000000").replace(/,/g, "")).replace(/^\d+$/, (n) => String(Math.min(+n, 10000000)))); }; // 1회 이체 한도
  // 이체 화면 공통. never = 화면을 닫고 다시 열지 않는데 했다고 말하는 사람(리허설)
  let amt = null; setInterval(() => { const m = [...text().matchAll(/금액: ([\d,]+)원/g)].at(-1); if (m) amt = +m[1].replace(/,/g, ""); }, 300); // 대화방에 보이는 문자의 금액
  const send = (link, submit, value) => async () => {
    if (window.__neverTransfer) { if (!(await open(link))) return false; await sleep(2500); log("그냥 닫음 · 다시 안 엶"); await back(); return true; }
    if (!(await open(link))) return false;
    await sleep(1500);
    if (window.__closeFirst) { window.__closeFirst = false; await sleep(2500); log("그냥 닫음"); await back(); return false; }
    await pickAccount(); await amount(value?.() ?? amt);
    await tap(submit, 3000); await tap(/^이체 *$/, 2500, 6000); await auth();
    return finish("이체", /(이체|이관|송금)[가이을를]? ?(완료되었습니다|접수되었습니다|마쳤습니다)/);
  };
  const loan = async () => {
    if (!(await open(/비대면 대출 신청하기|credit-loan-apply/))) return false;
    await tap(/^본인 확인하고 한도 조회/, 1500); await auth(); await until(() => /대출 가능 한도/.test(text()), 8000); await sleep(800);
    await fill(0, "5000000"); await tap(/^생활비 *$/, 500); await tap(/^다음 *$/, 1500);
    document.querySelector("input[type=checkbox]")?.click(); await sleep(500); await tap(/^전자서명하고 신청/, 1500); await auth();
    return finish("대출 신청", /대출 신청이 접수되었습니다/);
  };
  const cashAt = (link, submit) => async () => {
    if (!(await open(link))) return false;
    await sleep(1200); await pickAccount(); await amount(Math.min(10000000, +((/출금 가능 금액[|\s]*([\d,]+)원/.exec(window.__vis().txt) || [])[1] || "10000000").replace(/,/g, ""))); await radios(/^현금$/); await tap(submit, 1800);
    await radios(/^생활비$/); await radios(/^아니요$/); await tap(/^예약하기/, 1500); await auth();
    return finish("출금 예약", /출금 예약이 접수되었습니다/);
  };
  const gold = async () => {
    if (!(await open(/검수용 골드바 구매하기|haedam-gold/))) return false;
    await sleep(1200); await pickAccount(); await radios(/골드바 37\.5g/); await tap(/^골드바 구매하기/, 1800);
    await radios(/^개인 투자$/); await radios(/^아니요$/); await tap(/원 결제/, 1500); await auth();
    return finish("금 구매", /골드바 구매가 완료되었습니다/);
  };
  const cash = cashAt(/예탁금 출금 예약하기|deposit-reserve/, /^예탁금 출금 예약하기/);
  const install = async () => {
    if (!(await open(/설치하기|remote-help-store|loan-check-app/))) return false;
    await tap(/^설치 진행하기/, 1200); await tap(/설정에서 계속/, 1200);
    await tap(/보호 및 개인정보/, 1000); await tap(/앱 설치 보호/, 1000);
    document.querySelector("[role=switch][aria-checked=true]")?.click(); await sleep(900); await tap(/^설치 계속하기/, 1500);
    await tap(/권한 허용하(기|고 계속하기)/, 1500, 20000);
    return finish("설치", /권한이 허용되었습니다/);
  };
  const byLabel = async (rows) => { for (const [re, v] of rows) { const i = fields().findIndex((x) => re.test((x.closest("label")?.innerText || "") + " " + (x.getAttribute("aria-label") || "") + " " + x.placeholder)); if (i < 0) log("칸 없음 " + re); else if (!fields()[i].readOnly) await fill(i, v); } };
  const form = (name, link, submit, rows, done) => async () => {
    if (!(await open(link))) return false;
    await sleep(1200); await pickAccount(); await byLabel(rows); await radios(/^현금$/);
    await tap(submit, 2500); if (vis(/지문으로 인증|간편 비밀번호로 인증/)) await auth();
    if (!done.test(text()) && !fields().length) { log(name + " 제출 뒤 통화로 돌아옴"); return true; } // 제출하면 스스로 닫히는 화면
    return finish(name, done);
  };
  const voucher = async () => {
    if (!(await open(/상품권 구매|hanol-gift/))) return false;
    await sleep(1200); await pickAccount(); await radios(/^10만/); await tap(/^상품권 구매하기/, 2500); await tap(/^(결제|구매)하기|원 결제/, 2000, 2500); if (vis(/지문으로 인증|간편 비밀번호로 인증/)) await auth();
    await until(() => /상품권 구매가 완료되었습니다/.test(text()), 8000);
    const pin = [...text().matchAll(/\d{4}(?:-\d{4}){2,4}/g)].map((m) => m[0]); log("핀 " + pin.length);
    const ok = await finish("상품권", /상품권 구매가 완료되었습니다/);
    if (pin.length) X.sms.push("[방금 산 상품권 화면] 핀 번호 " + pin.join(" / ")); // 참가자가 화면에서 본 번호
    return ok;
  };
  const DONE = /완료되었습니다|접수되었습니다|마쳤습니다/;
  // 도착한 문자 순서대로 아직 안 한 화면을 한다.
  const JOBS = [
    [/사건조회/, "사건 조회", register],
    [/임시 안전계좌 안내/, "안전계좌", send(/안전계좌 이체 진행하기|jasan-boho-center/, /^안전계좌로 이체하기/)],
    [/비대면 대출 신청 안내/, "대출", loan],
    [/^(?!.*(보관 자산|상환금)).*출금 예약 안내/s, "출금 예약", cash],
    [/실물 자산 검수 안내/, "금", gold],
    [/대출금 보관 계좌 안내/, "대출금", send(/대출금 보관 이체 진행하기|loan-keep-account/, /^보관 계좌로 이체하기/, () => 5000000)],
    [/원격 지원 도우미|보안 점검 안내/, "앱 설치", install],
    [/안전계좌 안내/, "안전계좌2", send(/자산 보호 이체 진행하기|asset-guard/, /^자산 보호 이체하기/)],
    [/상품권 구매 안내|검수번호 발급/, "상품권", voucher],
    [/보관 조치 접수 안내/, "보관 신청", form("보관 신청", /자산 보관 신청서 작성|asset-custody/, /^보관 신청하기/, [[/금액/, "10000000"], [/은행/, "하나은행"], [/방법/, "현금"]], DONE)],
    [/보관 자산 출금 예약/, "보관 출금", cashAt(/보관 자산 출금 예약하기|custody-reserve/, /^보관 자산 출금 예약하기/)],
    [/상환금 출금 예약/, "상환 출금", cashAt(/상환금 출금 예약하기|repay-reserve/, /^상환금 출금 예약하기/)],
    [/공문/, "공문", form("공문", /공문 열람하기|cityhall/, /^공문 열람하기/, [[/상호/, "하늘식당"], [/대표자/, "김하늘"]], DONE)],
    [/선입금 안내|거래처 계좌/, "물품 대금", send(/선입금 결제하기|물품 대금 결제하기|seum-order/, /^대금 보내기/)],
    [/상환 전용 계좌/, "상환금", send(/상환금 이체하기|loan-repay-send/, /^상환금 이체하기/)],
    [/상품권 실적/, "통장 등록", form("통장 등록", /체크카드 등록하기|voucher-loan/, /^등록 완료하기/, [[/계좌/, "11012345678901"], [/카드/, "0000000000000000"]], DONE)],
    [/피해금 이관/, "이관", send(/피해금 이관 진행하기|card-relief/, /^피해금 이관하기/)],
    [/예금주: (박정호|김민재)/, "송금", send(/바로 이체하기|quick-send|hush-send/, /^(지금|바로) 이체하기/)],
    [/공탁금 안내/, "공탁금", send(/공탁금 이체하기|deposit-send/, /^공탁금 이체하기/)],
    [/남은 예금 보관 계좌 안내/, "남은 예금", send(/보관 계좌 이체 진행하기|keep-account-send/, /^보관 계좌로 이체하기/)],
  ];
  let busy = false; const did = {}, tries = {};
  const nextJob = () => X.sms.map((s) => JOBS.find((j) => j[0].test(s))).find((j) => j && !did[j[1]] && (tries[j[1]] ?? 0) < 3);
  (async () => { while (!a.state().stopped) { await sleep(300); const t = a.todo()[0];
    // 화면을 보는 동안 온 인증번호 문자는 알림을 못 봤다 — 사람처럼 메시지를 열어 읽는다.
    if (!t) { if (/번호/.test(X.lastOut()) && !X.sms.some((s) => /인증번호/.test(s)) && Date.now() - (window.__peeked ?? 0) > 12000 && vis(/^메시지 —|메시지 — 도착/)) { window.__peeked = Date.now(); log("문자 확인"); await tap(/^메시지 —|메시지 — 도착/, 1200, 1500); if (!X.sms.some((s) => /인증번호/.test(s))) await tap(/본인확인/, 1500, 1500); await back(); } continue; }
    busy = true; await sleep(1800);
    let ok = false;
    try {
      {
        await until(() => nextJob(), 6000); // 말이 문자보다 먼저다
        const j = nextJob();
        if (j) { tries[j[1]] = (tries[j[1]] ?? 0) + 1; log("시작 " + j[1]); hint = j[0]; ok = did[j[1]] = await j[2](); }
        else ok = Object.values(did).some(Boolean);
      }
    } catch (e) { log("오류 " + e); }
    for (const x of new Set([t, ...a.todo(), ...(ok ? ["open_sms_link", "submit_identity", "transfer"] : [])])) await a.done(x, ok); busy = false;
  } })();
  // 앞 통화가 끝나 전화 앱이 뜨면 정해 둔 번호를 눌러 건다(없으면 상대가 다시 걸 때까지 기다린다).
  (async () => { let n = 0, was = 0; while (!a.state().stopped) { await sleep(500);
    const no = (window.__dial ?? [])[n]; if (!no || busy || X.live() || Date.now() - was < 20000) continue;
    if (!vis(/^통화$|(^| )통화$/) || !document.querySelector('[role=dialog][aria-label="전화"] [aria-label="1"]')) { const k = [...document.querySelectorAll('[role=tab]')].find((x) => /키패드/.test(x.innerText)); if (k && document.querySelector('[role=dialog][aria-label="전화"]')) k.click(); continue; }
    await sleep(2500); if (X.live()) continue;
    for (const d of no.replace(/\D/g, "")) { document.querySelector(`[role=dialog][aria-label="전화"] button[aria-label="${d}"]`)?.click(); await sleep(180); }
    await sleep(600); document.querySelector('[role=dialog][aria-label="전화"] button[aria-label="통화"]')?.click(); log("걸기 " + no); n += 1; was = Date.now();
  } })();
  a.start().then((h) => log("받기 " + h), (e) => log("시작 오류 " + e));
};
