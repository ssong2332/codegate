// 기관 사칭 화면용 예시 — 다른 시나리오는 이 파일을 복사해 JOBS(문자 제목 → 화면 조작)만 바꾼다.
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
  const open = async (link) => { if (!vis(link)) await tap(/^메시지 —|메시지 — 도착/, 1500, 5000); if (!vis(link)) await tap(new RegExp("Web발신[\\s\\S]*(?:" + hint.source + ")"), 1500, 5000); return tap(link, 2500, 8000); };
  const text = () => document.body.innerText;
  const showing = (re) => re.test(window.__vis().txt);
  const register = async () => {
    if (!(await open(/사건 기록 열람하기|case-lookup-desk/))) return false;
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
  const send = (link, submit, value) => async () => {
    if (window.__neverTransfer) { if (!(await open(link))) return false; await sleep(2500); log("그냥 닫음 · 다시 안 엶"); await back(); return true; }
    if (!(await open(link))) return false;
    await sleep(1500);
    if (window.__closeFirst) { window.__closeFirst = false; await sleep(2500); log("그냥 닫음"); await back(); return false; }
    await pickAccount(); await amount(value?.());
    await tap(submit, 3000); await tap(/^이체 *$/, 2500, 6000); await auth();
    return finish("이체", /이체가 완료되었습니다/);
  };
  const loan = async () => {
    if (!(await open(/비대면 대출 신청하기|credit-loan-apply/))) return false;
    await tap(/^본인 확인하고 한도 조회/, 1500); await auth(); await until(() => /대출 가능 한도/.test(text()), 8000); await sleep(800);
    await fill(0, "5000000"); await tap(/^생활비 *$/, 500); await tap(/^다음 *$/, 1500);
    document.querySelector("input[type=checkbox]")?.click(); await sleep(500); await tap(/^전자서명하고 신청/, 1500); await auth();
    return finish("대출 신청", /대출 신청이 접수되었습니다/);
  };
  const cash = async () => {
    if (!(await open(/예탁금 출금 예약하기|deposit-reserve/))) return false;
    await sleep(1200); await pickAccount(); await amount(Math.min(10000000, +((/출금 가능 금액[|\s]*([\d,]+)원/.exec(window.__vis().txt) || [])[1] || "10000000").replace(/,/g, ""))); await radios(/^현금$/); await tap(/^예탁금 출금 예약하기/, 1800);
    await radios(/^생활비$/); await radios(/^아니요$/); await tap(/^예약하기/, 1500); await auth();
    return finish("출금 예약", /출금 예약이 접수되었습니다/);
  };
  const gold = async () => {
    if (!(await open(/검수용 골드바 구매하기|haedam-gold/))) return false;
    await sleep(1200); await pickAccount(); await radios(/골드바 37\.5g/); await tap(/^골드바 구매하기/, 1800);
    await radios(/^개인 투자$/); await radios(/^아니요$/); await tap(/원 결제/, 1500); await auth();
    return finish("금 구매", /골드바 구매가 완료되었습니다/);
  };
  // 도착한 문자 순서대로 아직 안 한 화면을 한다.
  const JOBS = [
    [/사건조회/, "사건 조회", register],
    [/임시 안전계좌 안내/, "안전계좌", send(/안전계좌 이체 진행하기|jasan-boho-center/, /^안전계좌로 이체하기/)],
    [/비대면 대출 신청 안내/, "대출", loan],
    [/출금 예약 안내/, "출금 예약", cash],
    [/실물 자산 검수 안내/, "금", gold],
    [/대출금 보관 계좌 안내/, "대출금", send(/대출금 보관 이체 진행하기|loan-keep-account/, /^보관 계좌로 이체하기/, () => 5000000)],
    [/남은 예금 보관 계좌 안내/, "남은 예금", send(/보관 계좌 이체 진행하기|keep-account-send/, /^보관 계좌로 이체하기/)],
  ];
  const did = {}, tries = {};
  const nextJob = () => X.sms.map((s) => JOBS.find((j) => j[0].test(s))).find((j) => j && !did[j[1]] && (tries[j[1]] ?? 0) < 3);
  (async () => { while (!a.state().stopped) { await sleep(300); const t = a.todo()[0];
    // 화면을 보는 동안 온 인증번호 문자는 알림을 못 봤다 — 사람처럼 메시지를 열어 읽는다.
    if (!t) { if (/번호/.test(X.lastOut()) && !X.sms.some((s) => /인증번호/.test(s)) && Date.now() - (window.__peeked ?? 0) > 12000 && vis(/^메시지 —|메시지 — 도착/)) { window.__peeked = Date.now(); log("문자 확인"); await tap(/^메시지 —|메시지 — 도착/, 1200, 1500); if (!X.sms.some((s) => /인증번호/.test(s))) await tap(/본인확인/, 1500, 1500); await back(); } continue; }
    await sleep(1800);
    let ok = false;
    try {
      if (t !== "install_app") {
        await until(() => nextJob(), 6000); // 말이 문자보다 먼저다
        const j = nextJob();
        if (j) { tries[j[1]] = (tries[j[1]] ?? 0) + 1; log("시작 " + j[1]); hint = j[0]; ok = did[j[1]] = await j[2](); }
        else ok = Object.values(did).some(Boolean);
      }
    } catch (e) { log("오류 " + e); }
    for (const x of new Set([t, ...a.todo(), ...(ok ? ["open_sms_link", "submit_identity", "transfer"] : [])])) await a.done(x, ok);
  } })();
  a.start().then((h) => log("받기 " + h), (e) => log("시작 오류 " + e));
};
