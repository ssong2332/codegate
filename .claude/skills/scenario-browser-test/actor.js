// AI 참가자 — harness.js 다음에 주입한다. 판단(언제 만들고 · 버리고 · 말할지)은 __makeActorCore, 아래 glue가 탭에 잇는다.
(() => {
  const QUIET_MS = 1500; // 사기범 말 끝 → 대답
  const STABLE_MS = 1200; // turnComplete 없이도 자막이 이만큼 그대로면 만들기 시작
  const FILLER_MS = 4000; // 앱의 대기 말 뒤 침묵 확인이 8초(stallRecovery.ts STALL_SILENCE_SEC)라 그 절반에 군말

  // io: ask(seq, caller) → Promise<reply> · play(reply) · filler() · report(seq, status)
  globalThis.__makeActorCore = (io) => {
    let text = "", textAt = 0, done = false, asked = "", seq = 0, draft = null, quietAt = null, filled = false;
    const s = { stopped: "" };
    const drop = (r) => io.report(r.seq, "discarded");
    const stop = (why) => { s.stopped ||= why; draft = null; };
    return Object.assign(s, {
      stop,
      // 이번 차례의 사기범 말(누적). turnEnd = turnComplete
      caller(now, piece, turnEnd) {
        // 앱 합성 대사(turnEnd와 함께 옴)가 이미 받은 자막과 같으면 두 번 넣지 않는다.
        const squash = (v) => v.replace(/[\s/]/g, "");
        if (piece && turnEnd && squash(text).includes(squash(piece))) piece = "";
        if (piece) {
          text += piece;
          textAt = now;
          done = false;
          if (draft) { drop(draft); draft = null; }
        }
        if (turnEnd) done = true;
      },
      tick(now, { speaking, busy }) {
        if (s.stopped) return;
        if (speaking) quietAt = null;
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
        const quietFor = quietAt === null ? 0 : now - quietAt;
        if (draft && (draft.interrupt || quietFor >= QUIET_MS)) {
          const r = draft;
          draft = null;
          text = asked = "";
          filled = done = false;
          io.play(r);
          io.report(r.seq, "played");
        } else if (!draft && !filled && quietFor >= FILLER_MS) {
          filled = true;
          io.filler();
        }
      },
    });
  };

  if (typeof window === "undefined" || !window.__x) return;
  const X = window.__x;
  const buf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

  // __ai({port, token}).start() — 다음 통화에서도 start()를 다시 부른다. 화면 행동은 todo()로 보고 눌러 준 뒤 done(할 일, 됐는지).
  window.__ai = ({ port, token }) => {
    const todo = [];
    let fillerWav = null, core = null, timer = null;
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
    const halt = (why) => { core?.stop(why); clearInterval(timer); X.sub = []; if (core) X.say.push([Date.now(), "ai-stop " + why]); };
    const api = {
      async start() {
        halt("restart");
        fillerWav = (await post("/filler", {})).wav;
        const how = await window.__answer();
        if (how !== "clicked" && how !== "already-live") return how;
        core = window.__makeActorCore({
          ask: (seq, caller) => post("/turn", { seq, caller, screen: window.__vis().txt.slice(0, 600), pending: todo }),
          play: (r) => {
            if (r.action !== "none") todo.push(r.action);
            if (r.wav) say("ai#" + r.seq + " " + r.say, r.wav);
          },
          filler: () => say("filler", fillerWav),
          report: (seq, status) => post("/played", { seq, status }).catch((e) => halt(String(e.message))),
        });
        X.sub = [(kind, a) => {
          if (kind === "OUT") core.caller(Date.now(), a, false);
          else if (kind === "APP") core.caller(Date.now(), " " + a, true);
          else if (kind === "TURN-END") core.caller(Date.now(), "", true);
        }];
        if (X.lastOut()) core.caller(Date.now(), X.lastOut(), true);
        timer = setInterval(() => {
          if (X.r429) return halt("app-429");
          if (X.ended()) return halt("ended");
          core.tick(Date.now(), { speaking: window.__agentAudio(), busy: window.__fakeMic.playing });
          if (core.stopped) halt(core.stopped);
        }, 100);
        return how;
      },
      todo: () => todo.slice(),
      async done(action, ok = true) {
        const i = todo.indexOf(action);
        if (i >= 0) todo.splice(i, 1);
        return post("/did", { action, ok });
      },
      state: () => ({ stopped: core?.stopped || "", todo, say: X.say.slice(-4).map((s) => [s[0] % 1e6, s[1]]) }),
      stop: () => halt("manual"),
    };
    return api;
  };
})();
