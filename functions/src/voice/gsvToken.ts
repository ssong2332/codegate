// 복제 목소리 합성 서비스 토큰(Architecture.md §143.8) — Modal 쪽 `services/gsv/gsvtoken.py`가 같은 키로 연다.
// 형식: base64url(iv 12바이트 | AES-256-GCM 암호문 | 태그 16바이트), 평문 = JSON. 브라우저는 내용(참조 서명 URL)을 읽지 못한다.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type GsvTokenKind = "prepare" | "warm" | "synth" | "tts";

export function sealGsvToken(body: { kind: GsvTokenKind; exp: number } & Record<string, unknown>, keyB64: string, iv?: Buffer): string {
  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32) throw new Error("GSV_TOKEN_KEY must be 32 bytes (base64)");
  const nonce = iv ?? randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const ct = Buffer.concat([cipher.update(JSON.stringify(body), "utf8"), cipher.final()]);
  return Buffer.concat([nonce, ct, cipher.getAuthTag()]).toString("base64url");
}

/** 만료 = 초 단위 유닉스 시각(Python `time.time()`과 같은 단위). */
export function gsvExp(nowMs: number, ttlMs: number): number {
  return Math.floor((nowMs + ttlMs) / 1000);
}

/** T-TTS2 — 같은 형식 토큰을 연다(Node 중계 함수용). 형식 오류 · 변조 · 키 불일치 = null. 만료 판정은 호출부(`exp` 초 단위). */
export function openGsvToken(token: string, keyB64: string): ({ kind: GsvTokenKind; exp: number } & Record<string, unknown>) | null {
  try {
    const key = Buffer.from(keyB64, "base64");
    const raw = Buffer.from(token, "base64url");
    if (key.length !== 32 || raw.length < 12 + 16 + 2) return null;
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(raw.length - 16));
    const body = JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8"));
    return typeof body?.exp === "number" && typeof body?.kind === "string" ? body : null;
  } catch {
    return null;
  }
}
