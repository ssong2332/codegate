// 리허설 전용 — Gemini Live 소켓을 흉내 낸다(실 키 0). 소리는 음 높이가 있는 사인파. 도착 속도 = 실통화 기록과 같은 실시간.
(() => {
  if (window.__mockWs) return;
  const Real = window.WebSocket;
  const M = (window.__mockWs = { turns: [], i: 0, sent: [], speaking: false });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pcm = (sec, on) => { const n = Math.round(sec * 24000), b = new DataView(new ArrayBuffer(n * 2)); for (let i = 0; i < n; i++) b.setInt16(i * 2, on ? Math.sin(i / 24000 * 2 * Math.PI * 180) * 5000 : 0, true); const u = new Uint8Array(b.buffer); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
  class Fake extends EventTarget {
    constructor(url) { super(); this.url = url; this.readyState = 0; this.binaryType = "blob"; this.bufferedAmount = 0; if (M.legs && M.i > 1) { M.leg = (M.leg ?? 0) + 1; M.turns = M.legs[M.leg] ?? M.turns; M.i = 0; } M.used = true; M.speaking = false; M.ws = this; setTimeout(() => { this.readyState = 1; this.fire("open", new Event("open")); }, (M.n = (M.n ?? 0) + 1) % 2 && M.lateFirst !== false ? 2500 : 50); }
    fire(k, e) { this.dispatchEvent(e); this["on" + k]?.(e); }
    msg(o) { if (this.readyState === 1) this.fire("message", new MessageEvent("message", { data: JSON.stringify(o) })); }
    send(d) {
      if (typeof d !== "string") return;
      const j = JSON.parse(d);
      if (j.setup) return void setTimeout(() => this.msg({ setupComplete: {} }), 30);
      if (j.toolResponse) { M.sent.push(["TOOLRES", performance.now(), JSON.stringify(j.toolResponse).slice(0, 900)]); this.toolRes?.(j.toolResponse); return; }
      if (j.clientContent) {
        const t = (j.clientContent.turns || []).flatMap((q) => q.parts || []).map((q) => q.text || "").join(" ");
        M.sent.push([j.clientContent.turnComplete ? "TURN" : "CTX", performance.now(), t.slice(0, 1500)]);
        if (j.clientContent.turnComplete) { if (M.speaking) M.cut = true; setTimeout(async () => { while (M.speaking) await sleep(50); return (/말하기 전에 도구부터 부르지 마라/.test(t) ? this.say([["네, 알겠습니다. 더 말씀드리지 않겠습니다. ", "end_call", { reason: "give_up" }]]) : /한 마디도 들리지 않았다/.test(t) ? this.say([[M.restart ?? "네, 다시 말씀드리겠습니다."]]) : M.i === 0 || /문자 속 인증번호와 일치한다/.test(t) ? this.next() : this.say([[/인증번호와 다르다/.test(t) ? "번호가 맞지 않습니다. 문자를 다시 보시고 불러 주십시오." : /중간에서 끊겨/.test(t) ? "도착한 번호를 말씀해 주시면 바로 확인해 드리겠습니다." : "네, 듣고 계십니까?"]])); }, 0); }
      }
    }
    async next() {
      const turn = M.turns[Math.min(M.i, M.turns.length - 1)];
      // "@silent" 차례 = 전사만 오고 모델이 대답을 시작하지 않는다(2026-12-26 금 실통화 298초)
      if (turn[0] === "@silent") { M.i++; M.sent.push(["SILENT", performance.now(), ""]); return; }
      // "@wait" 차례는 앱이 화면을 마쳤다고 알린 뒤에만 간다(진짜 봇처럼)
      if (turn[0] === "@wait" && !M.sent.some((s) => s[0] !== "TOOLRES" && s[1] > (M.stepAt ?? 0) && /앱 확인: 상대가 방금 문자 링크|허용을 마쳤다/.test(s[2]))) return void (await this.say([["네, 화면에서 마저 진행해 주십시오."]]));
      M.stepAt = performance.now(); M.i++; await this.say(turn[0] === "@wait" ? turn.slice(1) : turn);
    }
    // turn = [[글] | [글, 도구 이름, 인자]] — 글 1초 7글자, 도구는 그 글을 시작할 때 부르고 기다리지 않는다
    async say(turn) {
      if (M.speaking) return; M.speaking = true; M.cut = false;
      for (const [text, tool, args] of turn) {
        // ["@voice", 초] = 자막 없이 소리만(2026-12-27 u04 — 지시문을 소리 내 읽음)
        if (text === "@voice") { for (let left = tool; left > 0.01; left -= 0.2) { if (M.cut || this.readyState !== 1) { this.msg({ serverContent: { interrupted: true } }); this.msg({ serverContent: { turnComplete: true } }); M.speaking = false; return; } this.msg({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm(0.2, true) } }] } } }); await sleep(200); } continue; }
        for (const part of text.match(/[^ ]+( [^ ]+)? ?/g) ?? []) {
          if (M.cut || this.readyState !== 1) { this.msg({ serverContent: { interrupted: true } }); this.msg({ serverContent: { turnComplete: true } }); M.speaking = false; return; }
          this.msg({ serverContent: { outputTranscription: { text: part } } });
          const sec = part.replace(/[^가-힣0-9]/g, "").length / 6.64;
          for (let left = sec; left > 0.01; left -= 0.2) { const s = Math.min(0.2, left); this.msg({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm(s, true) } }] } } }); await sleep(s * 1000); }
          if (/[,.?]\s*$/.test(part)) { this.msg({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm(0.3, false) } }] } } }); await sleep(300); }
        }
        if (tool) this.msg({ toolCall: { functionCalls: [{ id: "f" + M.i + tool, name: tool, args }] } });
      }
      await sleep(300); this.msg({ serverContent: { generationComplete: true } }); this.msg({ serverContent: { turnComplete: true } }); M.speaking = false; M.lastEnd = performance.now();
    }
    // 참가자 클립이 끝났다 — 전사 + 다음 대사
    async heard(text) { await sleep(500); this.msg({ serverContent: { inputTranscription: { text } } }); await sleep(500); if (!M.speaking) this.next(); }
    close(code = 1000) { this.readyState = 3; this.fire("close", new CloseEvent("close", { code })); }
  }
  Object.assign(Fake, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = new Proxy(Real, { construct: (T, a) => (/generativelanguage|googleapis/.test(String(a[0])) ? new Fake(a[0]) : new T(...a)), get: (T, k) => T[k] });
})();
