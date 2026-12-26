// AI 참가자 — harness.js 다음에 주입한다. 판단(언제 만들고 · 버리고 · 말할지)은 __makeActorCore, 아래 glue가 탭에 잇는다.
(() => {
  const QUIET_MS = 1500; // 사기범 말 끝 → 대답
  const STABLE_MS = 1200; // turnComplete 없이도 자막이 이만큼 그대로면 만들기 시작
  const NO_SOUND_MS = 7000; // 자막만 오고 소리가 끝내 없을 때의 상한(실측: 자막이 소리보다 최대 6초 앞섬)
  const FILLER_MS = 4000; // 앱의 대기 말 뒤 침묵 확인이 8초(stallRecovery.ts STALL_SILENCE_SEC)라 그 절반에 군말

  // io: ask(seq, caller) → Promise<reply> · play(reply) · filler() · report(seq, status)
  globalThis.__makeActorCore = (io) => {
    let text = "", textAt = 0, done = false, asked = "", seq = 0, draft = null, quietAt = null, filled = false, heard = false;
    const s = { stopped: "" };
    const drop = (r) => io.report(r.seq, "discarded");
    const stop = (why) => { s.stopped ||= why; draft = null; };
    return Object.assign(s, {
      stop,
      // 이번 차례의 사기범 말(누적). turnEnd = turnComplete · app = 앱이 합성해 읽는 대사(자막과 겹칠 수 있다)
      caller(now, piece, turnEnd, app) {
        const squash = (v) => v.replace(/[\s/]/g, "");
        if (app && squash(text).includes(squash(piece))) piece = "";
        if (piece) {
          heard = false; // 새 자막의 소리는 아직일 수 있다
          text += piece;
          textAt = now;
          done = false;
          if (draft) { drop(draft); draft = null; }
        }
        if (turnEnd) done = true;
      },
      tick(now, { speaking, busy }) {
        if (s.stopped) return;
        if (speaking) { quietAt = null; heard = true; }
        else quietAt ??= now;
        const said = text.trim();
        if (!said) return;
        if (said !== asked && (done || now - textAt >= STABLE_MS)) {
          asked = said;
          const mine = ++seq;
          io.ask(mine, said).then((r) => {
            if (s.stopped) return;
            if (mine !== seq || r.for !== text.trim()) drop(r);
            else draft = r;
          }, (e) => stop(String(e?.message ?? e)));
        }
        if (busy) return;
        // 조용함은 이번 자막의 소리를 한 번 들은 뒤부터 잰다.
        const quietFor = quietAt === null ? 0 : heard ? now - quietAt : 0;
        const silent = !heard && !speaking && now - textAt >= NO_SOUND_MS;
        if (draft && ((draft.interrupt && heard) || quietFor >= QUIET_MS || silent)) {
          const r = draft;
          draft = null;
          text = asked = "";
          filled = done = heard = false;
          io.play(r);
          io.report(r.seq, "played");
        } else if (!draft && !filled && (quietFor >= FILLER_MS || silent)) {
          filled = true;
          io.filler();
        }
      },
    });
  };

  if (typeof window === "undefined" || !window.__x) return;
  const X = window.__x;
  const buf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

  // __ai({port, token}).start() — 통화가 끊기면 다음 통화를 기다렸다 이어 받는다. 화면 할 일은 todo()로 보고 눌러 준 뒤 done(할 일, 됐는지).
  window.__ai = ({ port, token }) => {
    const todo = [];
    let fillerWav = null, core = null, timer = null, run = 0, stopped = "", waiting = false;
    const post = async (path, body) => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-token": token }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`${r.status} ${j.error || ""}`);
      return j;
    };
    const say = async (tag, wav) => {
      const at = X.say.push([Date.now(), tag]) - 1;
      X.say[at][2] = Math.round((await window.__sayClip(buf(wav))) * 1000);
    };
    const drop = () => { core?.stop("call-over"); core = null; clearInterval(timer); X.sub = []; };
    const halt = (why) => { run += 1; stopped = why; waiting = false; drop(); X.say.push([Date.now(), "ai-stop " + why]); };
    // 통화 하나: 받고(이미 받아졌으면 이어 가고) 끊길 때까지. 끊기면 다음 통화.
    const attend = async (my) => {
      waiting = true;
      const last = () => (X.ws.length ? X.ws[X.ws.length - 1][1] : 0);
      const before = X.live() ? last() - 1 : last();
      const how = await window.__answer(120000);
      if (my !== run) return how;
      if (how !== "clicked" && how !== "already-live") { halt(how); return how; }
      waiting = false;
      const over = () => X.ws.some((e) => e[1] > before && e[1] === last() && e[2] === "close");
      core = window.__makeActorCore({
        ask: (seq, caller) => post("/turn", { seq, caller, screen: window.__vis().txt.slice(0, 600), sms: X.sms, role: X.role, pending: todo }),
        play: (r) => {
          if (r.action !== "none" && !todo.includes(r.action)) todo.push(r.action);
          if (r.wav) say("ai#" + r.seq + " " + r.say, r.wav);
        },
        filler: () => say("filler", fillerWav),
        report: (seq, status) => post("/played", { seq, status }).catch((e) => halt(String(e.message))),
      });
      // 이음매에서 버려지는 둘째 말은 참가자에게 들리지 않는다 — 그 글에는 반응하지 않는다. 앱이 같은 메시지를 처리한 뒤에 본다.
      const joined = Date.now(); // 앞 통화에서 자른 채 끊긴 기록은 이 통화와 상관없다
      const dropping = () => { for (let i = X.con.length - 1; i >= Math.max(0, X.con.length - 80); i--) { if (X.con[i][0] < joined) return false; if (/second_speech" dropped/.test(X.con[i][2])) return false; if (/second_speech".*action:"cut"/.test(X.con[i][2])) return true; } return false; };
      X.sub = [(kind, a) => {
        setTimeout(() => {
          if (kind === "OUT") { if (!dropping()) core?.caller(Date.now(), a, false); }
          else if (kind === "APP") core?.caller(Date.now(), " " + a, false, true);
          else if (kind === "TURN-END") core?.caller(Date.now(), "", true);
        }, 0);
      }];
      if (X.lastOut()) core.caller(Date.now(), X.lastOut(), true);
      timer = setInterval(() => {
        if (X.r429) return halt("app-429");
        if (X.ended() || over()) { drop(); attend(my).catch((e) => halt(String(e.message))); return; }
        core.tick(Date.now(), { speaking: window.__agentAudio(), busy: window.__fakeMic.playing });
        if (core.stopped) halt(core.stopped);
      }, 100);
      return how;
    };
    const api = {
      async start() {
        drop();
        const my = ++run;
        stopped = "";
        fillerWav = (await post("/filler", {})).wav;
        return attend(my);
      },
      todo: () => todo.slice(),
      async done(action, ok = true) {
        const i = todo.indexOf(action);
        if (i >= 0) todo.splice(i, 1);
        return post("/did", { action, ok });
      },
      state: () => ({ stopped, waiting, todo: todo.slice(), sms: X.sms.slice(-2), say: X.say.slice(-4).map((s) => [s[0] % 1e6, s[1]]) }),
      // 할 일 · 정지 · 429 · 통화 끊김/연결 중 하나가 생길 때까지(또는 ms) 기다렸다 상태와 화면을 돌려준다
      async wait(ms = 20000) {
        const t0 = Date.now(), was = waiting;
        while (Date.now() - t0 < ms && !todo.length && !stopped && !X.r429 && waiting === was) await new Promise((r) => setTimeout(r, 150));
        return { ...api.state(), r429: X.r429, last: X.lastOut().slice(-300), vis: window.__vis().txt.slice(0, 420) };
      },
      stop: () => halt("manual"),
    };
    return api;
  };
})();
