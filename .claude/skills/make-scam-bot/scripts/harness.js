// 시험 탭 하네스 — 마이크를 열기 전에 javascript_tool로 통째로 주입한다. 페이지를 새로 열 때마다 다시 주입.
// 가상 마이크 · 콜러블/Live 소켓/출력 소리/화면 기록 · 정해 둔 클립 큐 · 결과 저장. AI 참가자는 actor.js를 이어서 주입한다.
// 토큰 · 소리 원문은 기록하지 않는다.
(() => {
  if (window.__x) return "already";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const X = (window.__x = { role: "", sms: [], net: [], ws: [], out: [], say: [], con: [], log: [], vs: [], sub: [], r429: 0, pause: false });
  const emit = (...e) => X.sub.forEach((f) => { try { f(...e); } catch (err) { X.subErr = String(err).slice(0, 120); } });
  const playPage = () => !/\/session\/end|\/report/.test(location.pathname);

  // ── 가상 마이크 ──
  const ctx = new AudioContext({ sampleRate: 48000 });
  const dest = ctx.createMediaStreamDestination();
  const keep = ctx.createConstantSource();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  keep.connect(gain).connect(dest);
  keep.start();
  const mic = (window.__fakeMic = { ctx, dest, calls: 0, playing: false });
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    if (!c || !c.audio) return gum(c);
    mic.calls += 1;
    await ctx.resume();
    return new MediaStream(dest.stream.getAudioTracks().map((t) => t.clone()));
  };
  window.__clips = {};
  const inp = document.createElement("input");
  inp.type = "file";
  inp.multiple = true;
  inp.id = "__clipinput";
  inp.setAttribute("aria-label", "clip loader");
  inp.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.01;z-index:2147483647";
  inp.addEventListener("change", async () => { for (const f of inp.files) window.__clips[f.name] = await f.arrayBuffer(); });
  document.body.appendChild(inp);
  // 클립 이름("c1.wav") 또는 wav ArrayBuffer. 길이(초)를 돌려준다.
  window.__sayClip = async (clip) => {
    await ctx.resume();
    const audio = await ctx.decodeAudioData((typeof clip === "string" ? window.__clips[clip] : clip).slice(0));
    const src = ctx.createBufferSource();
    src.buffer = audio;
    src.connect(dest);
    mic.playing = true;
    src.onended = () => { mic.playing = false; };
    src.start();
    return audio.duration;
  };

  // ── 출력 소리(가상 마이크 밖의 재생) ──
  const ends = new Map();
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    try {
      const c = this.context;
      if (c !== ctx && this.buffer) {
        ends.set(c, Math.max(ends.get(c) || 0, Math.max(when, c.currentTime) + this.buffer.duration));
        const d = this.buffer.getChannelData(0);
        let sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 8) { sum += d[i] * d[i]; n += 1; }
        X.out.push([Math.round(Date.now() + Math.max(0, when - c.currentTime) * 1000), Math.round(this.buffer.duration * 1000), +Math.sqrt(sum / n).toFixed(4)]);
      }
    } catch { /* 기록 실패는 재생을 막지 않는다 */ }
    return start.call(this, when, ...rest);
  };
  // 닫힌 화면 효과음 장치(새 디자인 `snd.ts`)는 시각이 멈춰 있다 — 도는 장치만 센다
  window.__agentAudio = () => [...ends].some(([c, end]) => c.state === "running" && c.currentTime < end);

  // ── 콘솔 · 화면 ──
  for (const k of ["log", "info", "warn", "error", "debug"]) {
    const o = console[k].bind(console);
    console[k] = (...a) => {
      try { X.con.push([Date.now(), k, a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ").slice(0, 700)]); } catch { /* 순환 객체 */ }
      return o(...a);
    };
  }
  const TIME = /^\d{1,3}:\d{2}$/;
  // 맨 앞에 실제로 보이는 글자만(글자 중심점의 elementFromPoint가 그 글자의 요소일 때)
  window.__vis = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), txt = [], times = [], covered = [];
    const rg = document.createRange();
    while (w.nextNode()) {
      const n = w.currentNode, s = n.nodeValue.trim(), p = n.parentElement;
      if (!s || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName)) continue;
      rg.selectNodeContents(n);
      const r = rg.getClientRects()[0];
      if (!r || r.width < 4 || r.height < 4) continue;
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (e && (e === p || p.contains(e) || e.contains(p)) && p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) (TIME.test(s) ? times : txt).push(s);
      else if (/통화를 종료했습니다|통화 종료/.test(s) || TIME.test(s)) covered.push(s);
    }
    return { txt: txt.join("|").slice(0, 900), times: times.join(","), covered: covered.join(" ; ") };
  };
  // 화면에 뜬 문자 본문(알림 배너 · 대화방)을 모아 둔다 — 참가자가 문자를 열기 전에도 볼 수 있게.
  X.seeSms = (txt) => {
    const parts = txt.split("|");
    // 배너는 첫 줄만, 대화방은 전문 — 한쪽이 다른 쪽의 앞부분이면 같은 문자다
    const norm = (s) => s.replace("[Web발신]", "").replace(/\s+/g, "");
    parts.forEach((p, i) => {
      const body = p === "메시지" && parts[i + 1] === "지금" ? parts[i + 3] : /^\[[^\]]+\] 인증번호 \[$/.test(p) && /^\d{6}$/.test(parts[i + 1]) ? `${p}${parts[i + 1]}]` /* 대화방은 번호를 따로 그린다 */ : /^\[[^\]]+\]/.test(p) && p.length >= 20 ? p : "";
      if (!body) return;
      const at = X.sms.findIndex((s) => norm(s).startsWith(norm(body)) || norm(body).startsWith(norm(s)));
      if (at < 0) X.sms.push(body);
      else if (body.length > X.sms[at].length) X.sms[at] = body;
    });
  };
  let last = "";
  setInterval(() => {
    try {
      const v = window.__vis();
      const key = location.pathname + v.txt + v.times + v.covered;
      if (key !== last) {
        last = key;
        X.seeSms(v.txt);
        // 벨 직전 역할 안내(AI 참가자에게 준다). 훈련이 끝나면 비운다.
        X.role = playPage() ? (v.txt.split("|").find((s) => s.startsWith("이 훈련에서 당신은")) ?? X.role) : "";
        X.log.push({ t: Date.now(), p: location.pathname, times: v.times, txt: v.txt.slice(0, 350), cov: v.covered.slice(0, 120), vs: document.visibilityState[0] });
      }
    } catch (e) { X.visErr = String(e); }
  }, 250);
  document.addEventListener("visibilitychange", () => X.vs.push([Date.now(), document.visibilityState]));
  X.ended = () => !playPage() || /상대방이 통화를 종료했습니다/.test(window.__vis().txt);

  // ── 콜러블: 이름 · 상태 · 판정 값 · 합성 요청 글 ──
  const of = window.fetch.bind(window);
  window.fetch = async (...a) => {
    const url = typeof a[0] === "string" ? a[0] : (a[0] && a[0].url) || "";
    if (!/cloudfunctions\.net|run\.app|127\.0\.0\.1:5001/.test(url)) return of(...a);
    const m = /\/([A-Za-z]*)$/.exec(url.split("?")[0]);
    const e = { t: Date.now(), n: (m && m[1]) || new URL(url).host.slice(0, 30) };
    X.net.push(e);
    try {
      const b = JSON.parse(a[1].body).data;
      for (const k of ["sessionId", "action", "kind", "reason", "endReason", "participantDisengaged", "claimed", "trigger", "source"]) if (k in b) e[k] = b[k];
      if (/submitRealtime/i.test(e.n)) e.turns = b.turns || b.messages;
      if (/speech/i.test(e.n)) {
        const said = [];
        const walk = (v, k) => {
          if (typeof v === "string") { if (/text|phrase|sentence/i.test(k) && v.length < 400) said.push(v); }
          else if (v && typeof v === "object") for (const q in v) walk(v[q], /^\d+$/.test(q) ? k : q);
        };
        walk(b, "");
        if (said.length) { e.say = said.join(" / "); emit("APP", e.say); }
      }
    } catch { /* 본문 없는 요청 */ }
    try {
      const r = await of(...a);
      e.st = r.status;
      e.ms = Date.now() - e.t;
      if (r.status === 429) X.r429 += 1;
      r.clone().json().then((j) => {
        const d = j.result || j.error || {};
        for (const k of ["scammerBehavior", "status", "legIndex", "rejoin", "entry", "code", "callerLabel", "reason"]) if (k in d) e["r_" + k] = d[k];
        if (d.callLeg) e.r_leg = d.callLeg.legIndex;
      }).catch(() => {});
      return r;
    } catch (err) { e.st = 0; e.ms = Date.now() - e.t; e.err = String(err).slice(0, 80); throw err; }
  };

  // ── Live 소켓: 글 · 순서만 ──
  const OW = window.WebSocket;
  let wid = 0;
  window.WebSocket = class extends OW {
    constructor(...args) {
      super(...args);
      if (!/generativelanguage|googleapis/.test(String(args[0]))) return;
      const id = ++wid;
      const L = (t, ...x) => { X.ws.push([t, id, ...x]); emit(...x); };
      this.__L = L;
      L(Date.now(), "new");
      this.addEventListener("close", (e) => {
        if (/429|RESOURCE_EXHAUSTED|quota/i.test(e.reason)) X.r429 += 1;
        L(Date.now(), "close", e.code, String(e.reason).slice(0, 120));
      });
      let chain = Promise.resolve(), aud = 0;
      this.addEventListener("message", (ev) => {
        const t = Date.now();
        chain = chain.then(async () => {
          try {
            const s = typeof ev.data === "string" ? ev.data : ev.data instanceof Blob ? await ev.data.text() : new TextDecoder().decode(ev.data);
            const j = JSON.parse(s), c = j.serverContent || {};
            if (c.inputTranscription?.text) L(t, "IN", c.inputTranscription.text);
            if (c.modelTurn?.parts?.some((q) => q.inlineData)) { if (!aud) L(t, "AUD-first"); aud += 1; }
            if (c.outputTranscription?.text) L(t, "OUT", c.outputTranscription.text);
            if (j.toolCall) L(t, "TOOL", JSON.stringify((j.toolCall.functionCalls || []).map((f) => [f.name, f.args])).slice(0, 160));
            if (j.toolCallCancellation) L(t, "CANCEL");
            if (c.interrupted) { L(t, "INTERRUPTED", aud); aud = 0; }
            if (c.turnComplete) { L(t, "TURN-END", aud); aud = 0; }
          } catch { /* 소리 조각 등 */ }
        });
      });
    }
    send(d) {
      try {
        if (this.__L && typeof d === "string" && d.length < 20000 && !/realtimeInput|"setup"/.test(d.slice(0, 60))) {
          const j = JSON.parse(d);
          if (j.clientContent) this.__L(Date.now(), "SEND", (j.clientContent.turns || []).flatMap((q) => q.parts || []).map((q) => q.text || "").join(" ").slice(0, 700), j.clientContent.turnComplete);
          else if (j.toolResponse) this.__L(Date.now(), "TOOLRES", JSON.stringify(j.toolResponse).slice(0, 700));
        }
      } catch { /* 글이 아닌 전송 */ }
      return super.send(d);
    }
  };
  // 이번 통화(마지막 소켓)에서 마지막 참가자 말 뒤의 사기범 자막
  X.lastOut = () => {
    let s = "";
    const id = X.ws.length ? X.ws[X.ws.length - 1][1] : 0;
    for (let i = X.ws.length - 1; i >= 0 && X.ws[i][1] === id && X.ws[i][2] !== "IN"; i -= 1) if (X.ws[i][2] === "OUT") s = X.ws[i][3] + s;
    return s;
  };
  // 지금 통화가 이미 이어져 있는가(마지막 Live 소켓에 소리가 났고 닫히지 않았다)
  X.live = () => {
    const id = X.ws.length ? X.ws[X.ws.length - 1][1] : 0;
    const mine = X.ws.filter((e) => e[1] === id);
    return mine.some((e) => e[2] === "AUD-first") && !mine.some((e) => e[2] === "close");
  };

  // ── 화면 조작 ──
  window.__click = (re) => {
    const b = [...document.querySelectorAll("button,a,[role=button],[role=radio],label")].filter((x) => re.test(((x.innerText || "") + " " + (x.getAttribute("aria-label") || "")).trim()) && x.getClientRects().length);
    if (!b.length) return "missing " + re;
    const x = b[b.length - 1];
    const name = (x.innerText || x.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 50);
    X.say.push([Date.now(), "click " + name]);
    x.click();
    return "clicked " + name + " of " + b.length;
  };
  window.__btns = () => [...document.querySelectorAll("button,a,[role=button],input,[role=radio]")].filter((x) => x.getClientRects().length).map((x) => (x.innerText || x.getAttribute("aria-label") || x.placeholder || x.type || "").replace(/\s+/g, " ").slice(0, 40)).join(" | ").slice(0, 950);
  window.__fill = (i, v) => {
    const el = [...document.querySelectorAll("input:not([type=file]):not([type=checkbox]),textarea")].filter((x) => x.getClientRects().length)[i];
    if (!el) return "none";
    Object.getOwnPropertyDescriptor(el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return el.placeholder || el.getAttribute("aria-label") || "ok";
  };
  window.__until = async (re, ms = 25000) => {
    const a = Date.now();
    while (Date.now() - a < ms) {
      const v = window.__vis();
      if (re.test(v.txt)) return "HIT " + Date.now() + " " + v.times + " " + v.txt.slice(0, 300);
      await sleep(50);
    }
    return "timeout " + window.__vis().txt.slice(0, 500);
  };

  // ── 통화 받기 ── 이미 받아져 있으면(사람이 눌렀거나 자동 연결) 누르지 않고 이어 간다.
  window.__answer = async (maxMs = 90000) => {
    const a = Date.now();
    let how = "";
    while (!how && Date.now() - a < maxMs) {
      if (X.live()) how = "already-live";
      else {
        const b = [...document.querySelectorAll('[aria-label="전화 받기"]')].filter((x) => x.getClientRects().length);
        if (b.length) {
          await sleep(1500);
          if (X.live()) how = "already-live";
          else { X.say.push([Date.now(), "accept"]); b[b.length - 1].click(); how = "clicked"; }
        } else if (!playPage()) return "training-end";
        else await sleep(200);
      }
    }
    if (!how) return "no-call";
    X.say.push([Date.now(), "answer:" + how]);
    await sleep(2500);
    window.__click(/^더 ?보기/);
    await sleep(600);
    window.__click(/통화 자막/);
    return how;
  };

  // ── 정해 둔 클립 큐 ── 사기범 소리가 난 뒤 1.8초 조용하면 다음 클립
  window.__q = [];
  window.__run = async (resume) => {
    X.pause = false;
    const my = (X.run = (X.run || 0) + 1), t0 = Date.now();
    let heard = !!resume, live = !!resume, q = Date.now();
    while (X.run === my) {
      await sleep(100);
      if (!playPage() || (X.ws.length && X.ws[X.ws.length - 1][2] === "close")) { if (live) { X.say.push([Date.now(), "ended"]); return; } }
      if (!live) { live = X.ws.some((e) => e[0] >= t0 - 1500 && e[2] === "AUD-first"); continue; }
      if (window.__agentAudio()) { heard = true; q = Date.now(); continue; }
      if (X.pause || !heard || mic.playing || Date.now() - q < 1800 || !window.__q.length) continue;
      const c = window.__q.shift();
      const at = X.say.push([Date.now(), c]) - 1;
      const d = await window.__sayClip(c + ".wav");
      X.say[at][2] = Math.round(d * 1000);
      await sleep(d * 1000);
      heard = false;
    }
  };
  // 첫 통화 · 다음 통화 모두: __start(["c1","c3"])
  window.__start = async (clips) => {
    window.__q = clips.slice();
    const how = await window.__answer();
    // 받기 뒤 자막을 켜는 사이 첫마디가 이미 시작했을 수 있다 — 이어져 있으면 그 말 뒤부터 큐를 돌린다.
    if (how === "clicked" || how === "already-live") window.__run(X.live());
    return how + " " + window.__vis().times;
  };

  // ── 선택 기능: 화내는 통화 고정(기본 끔 · 사용자 승인 때만) ──
  // 시나리오를 고르기 전에 부른다. 이 탭에서 뽑는 세션 id를 화내기에 해당할 때까지 다시 뽑는다(인물 sc-k7p2 = 검찰).
  // 소금 · 비율은 functions/src/scenarios/scammerCharacters.ts 사본(scripts/ai-participant.test.mjs가 대조).
  const saltedHash = (seed, salt) => {
    let hash = 0x811c9dc5;
    const s = `${salt}\u0000${seed}`;
    for (let i = 0; i < s.length; i += 1) { hash ^= s.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
    return hash;
  };
  window.__forceAnger = () => {
    const draw = crypto.randomUUID.bind(crypto);
    crypto.randomUUID = () => { let id; do id = draw(); while (saltedHash(id, "scammer-anger") % 1000 >= 400); return id; };
    sessionStorage.removeItem("onboarding.pendingSessionId");
    X.forcedAnger = true;
    return "anger forced (이 탭 · 새로고침 전까지)";
  };

  // ── 기록 · 저장 ──
  window.__dump = () => JSON.stringify({ at: Date.now(), path: location.pathname, ua: navigator.userAgent, sms: X.sms, forcedAnger: !!X.forcedAnger, net: X.net, ws: X.ws, out: X.out, say: X.say, con: X.con.slice(-800), vs: X.vs, log: X.log.slice(-600), r429: X.r429 });
  const route = () => sessionStorage.getItem("fv.devRouteOverride") || "x";
  // 페이지가 사라져도 남게
  setInterval(() => { try { localStorage.setItem("__qa_" + route(), window.__dump()); } catch (e) { X.bkErr = String(e).slice(0, 80); } }, 6000);
  // 도구 출력은 문자열마다 1,000자 제한 → 조각 배열
  window.__chunks = (s, n = 950) => { const o = []; for (let i = 0; i < s.length; i += n) o.push(s.slice(i, i + n)); return o; };
  window.__tail = (n = 14) => window.__chunks(JSON.stringify({ now: Date.now() % 1e6, path: location.pathname, vis: window.__vis().txt.slice(0, 260), say: X.say.slice(-4).map((s) => [s[0] % 1e6, s[1]]), q: window.__q, r429: X.r429, last: X.lastOut().slice(-260) })).concat(window.__chunks(X.ws.slice(-n).map((e) => (e[0] % 1e6) + " " + e.slice(2).join(" ")).join("\n")));
  // participant-server.mjs의 저장 화면으로 탭을 옮겨 넘긴다(운영 출처에서 fetch하지 않아 권한 창이 없다).
  window.__send = async (port, token) => {
    const u = new Uint8Array(await new Response(new Blob([window.__dump()]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    let b = "";
    for (let i = 0; i < u.length; i += 8000) b += String.fromCharCode(...u.subarray(i, i + 8000));
    location.href = `http://127.0.0.1:${port}/save#${token}|${route()}|${btoa(b)}`;
    return b.length;
  };
  return "injected";
})();
