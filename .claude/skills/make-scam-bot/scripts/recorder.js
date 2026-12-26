// 앱이 실제로 튼 소리(멈춘 자리까지) + 가상 마이크 소리를 시각과 함께 담는다. harness.js보다 먼저 넣는다.
(() => {
  if (window.__rec) return;
  const R = (window.__rec = []);
  const by = new WeakMap();
  const P = AudioBufferSourceNode.prototype, start = P.start, stop = P.stop;
  P.start = function (when = 0, ...rest) {
    try {
      const c = this.context;
      if (this.buffer && !this.loop) {
        const e = { ctx: c, t: performance.now() + Math.max(0, when - c.currentTime) * 1000, rate: this.buffer.sampleRate, d: this.buffer.getChannelData(0).slice(), end: Infinity };
        by.set(this, e); R.push(e);
      }
    } catch (err) { window.__recErr = String(err); }
    return start.call(this, when, ...rest);
  };
  P.stop = function (when = 0) {
    const e = by.get(this);
    if (e) e.end = Math.min(e.end, performance.now() + Math.max(0, when - this.context.currentTime) * 1000);
    return stop.call(this, when);
  };
  // 24kHz 모노 WAV(base64). from = 이 시각(performance.now) 뒤만
  window.__wav = (who = "all", from = 0) => {
    const mic = window.__fakeMic?.ctx;
    const es = R.filter((e) => e.t >= from && (who === "all" || (who === "mic") === (e.ctx === mic)));
    if (!es.length) return "";
    const t0 = Math.min(...es.map((e) => e.t)), t1 = Math.max(...es.map((e) => Math.min(e.end, e.t + (e.d.length / e.rate) * 1000)));
    const out = new Float32Array(Math.ceil(((t1 - t0) / 1000) * 24000) + 1);
    for (const e of es) {
      const o = Math.round(((e.t - t0) / 1000) * 24000), k = e.rate / 24000, n = Math.floor(Math.min(e.d.length / k, ((e.end - e.t) / 1000) * 24000));
      for (let i = 0; i < n; i++) if (o + i < out.length) out[o + i] += e.d[Math.floor(i * k)];
    }
    const b = new DataView(new ArrayBuffer(44 + out.length * 2));
    const s = (p, v) => [...v].forEach((ch, i) => b.setUint8(p + i, ch.charCodeAt(0)));
    s(0, "RIFF"); b.setUint32(4, 36 + out.length * 2, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 24000, true); b.setUint32(28, 48000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, out.length * 2, true);
    out.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    const u = new Uint8Array(b.buffer); let str = "";
    for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(str);
  };
})();
