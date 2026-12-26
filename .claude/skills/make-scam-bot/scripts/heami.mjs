// heami.ps1을 띄워 두고 재사용한다(합성마다 프로세스를 새로 띄우지 않는다). synth(글) → wav Buffer.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24);
  h.writeUInt32LE(32000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export function startHeami() {
  const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", fileURLToPath(new URL("heami.ps1", import.meta.url))], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = [];
  let ready;
  const started = new Promise((resolve, reject) => {
    ready = resolve;
    ps.on("error", reject);
    ps.on("exit", (code) => {
      const err = new Error(`Heami 프로세스 종료(${code})`);
      reject(err);
      for (const w of waiting.splice(0)) w.reject(err);
    });
  });
  createInterface({ input: ps.stdout }).on("line", (line) => {
    if (line === "READY") return ready();
    const w = waiting.shift();
    if (line === "ERR") w?.reject(new Error("Heami 합성 실패"));
    else w?.resolve(wav(Buffer.from(line, "base64")));
  });
  return {
    async synth(text) {
      await started;
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        ps.stdin.write(Buffer.from(text, "utf8").toString("base64") + "\n");
      });
    },
    close: () => ps.stdin.end(),
  };
}
