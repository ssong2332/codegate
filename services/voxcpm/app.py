# 복제 목소리 합성 서비스 — Modal L4 · VoxCPM2(vLLM-Omni). services/gsv를 대신한다(주소만 바꾸면 되게 같은 통신 방식).
# 배포: python -m modal deploy services/voxcpm/app.py   (Modal Secret `gsv-token`의 GSV_TOKEN_KEY — Functions와 같은 값)
# 엔드포인트(모두 우리 토큰으로 인증):
#   POST /prepare {token} → 녹음에서 이어진 대본 2~3줄 구간 1개를 wav(base64) + 글로 반환. 디스크는 요청 안에서 지움
#   POST /warm    {token} → {ok, phase} (컨테이너가 깨어난 뒤 응답 — 스냅샷 복원 46~100초 실측)
#   WS   /ws      첫 메시지 {"type":"auth","token"} → {"type":"say","id","text"} · {"type":"cancel"} 받고, 바이너리 = id(uint32 LE) + PCM16 LE 32kHz mono
# ⛔ 로그에 음성 · 본문 글 0(종류 · 길이 · 시간만). vLLM 서버 출력은 컨테이너 안 파일에만 둔다. ⛔ Volume · Dict 사용 0.
import asyncio, base64, json, os, pathlib, shutil, struct, subprocess, sys, tempfile, threading, time, urllib.request
import modal

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, "..", "gsv"))  # 토큰 · 글 검사는 옛 서비스 것을 같이 쓴다
MODEL = "openbmb/VoxCPM2"
SR_MODEL, SR_OUT = 48000, 32000  # 클라는 32kHz 고정(cloneTts.ts CLONE_TTS_SAMPLE_RATE)
URL = "http://127.0.0.1:8000"
RC = "[[rc]]"  # 이 표시가 붙은 참조 글 = 참조 + 이어 말하기(아래 패치)

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "sox", "libsox-dev", "libsndfile1", "git", "build-essential")
    .run_commands("pip install -q uv",
                  "uv pip install --system -q vllm==0.34.0 --torch-backend=cu130",
                  "uv pip install --system -q vllm-omni==0.34.0 voxcpm==2.0.3 huggingface_hub requests soxr faster-whisper 'av<17' fastapi cryptography",
                  f"python -c \"from huggingface_hub import snapshot_download; snapshot_download('{MODEL}')\"",
                  "python -c \"from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')\"")
    .add_local_python_source("logic", "gsvtoken", "textguard", copy=True)
)


def patch_talker():
    """vllm-omni 0.34.0의 요청별 참조는 '이어 말하기'만 지원한다 — 승인받은 소리(참조 + 이어 말하기)가 되게 3줄을 더한다."""
    import vllm_omni
    f = pathlib.Path(vllm_omni.__file__).parent / "model_executor/models/voxcpm2/voxcpm2_talker.py"
    old = '        if ref_text is not None:\n            additional["prompt_audio"] = [[ref_audio, ref_sr]]\n'
    new = (f'        rc = bool(ref_text) and ref_text.startswith("{RC}")\n        if rc:\n            ref_text = ref_text[{len(RC)}:]\n'
           '            additional["reference_audio"] = [[ref_audio, ref_sr]]\n            prefill_len += ref_len + 2\n') + old
    src = f.read_text()
    assert src.count(old) == 1, "vllm-omni 패치 자리가 바뀌었다"
    f.write_text(src.replace(old, new))


image = image.run_function(patch_talker)
app = modal.App("codegate-voxcpm", image=image)


def _log(event: str, **kw):
    print(json.dumps({"event": event, **kw}, ensure_ascii=False), flush=True)


def _fetch(url: str, path: str):
    with urllib.request.urlopen(url, timeout=30) as r, open(path, "wb") as f:
        shutil.copyfileobj(r, f)


def _speech(text: str, ref: dict):
    """vLLM-Omni 스트리밍 합성 — 48kHz int16 조각을 낸다. 닫으면 요청이 끊긴다."""
    import numpy as np, requests
    body = {"model": MODEL, "input": text, "stream": True, "stream_format": "audio", "response_format": "pcm", **ref}
    with requests.post(f"{URL}/v1/audio/speech", json=body, stream=True, timeout=120) as r:
        if not r.ok or "event-stream" in r.headers.get("content-type", ""):
            raise RuntimeError(f"tts {r.status_code}")
        rest = b""
        for c in r.iter_content(chunk_size=None):
            raw = rest + c
            rest = raw[len(raw) // 2 * 2:]
            yield np.frombuffer(raw[:len(raw) // 2 * 2], np.int16)


@app.cls(gpu="L4", timeout=1800, scaledown_window=300, startup_timeout=1800, memory=16384,
         secrets=[modal.Secret.from_name("gsv-token")],
         enable_memory_snapshot=True, experimental_options={"enable_gpu_snapshot": True})  # 스냅샷 없이는 첫 시작 약 340초 > 클라 대기 150초
@modal.concurrent(max_inputs=1)  # 1통화 = 1컨테이너(동시 처리 미검증)
class Voice:
    @modal.enter(snap=True)
    def start(self):
        import requests
        t0 = time.time()
        log = open("/tmp/vllm.log", "w")
        self.server = subprocess.Popen(["vllm", "serve", MODEL, "--omni", "--port", "8000", "--trust-remote-code",
                                        "--stage-init-timeout", "900", "--init-timeout", "1200"], stdout=log, stderr=subprocess.STDOUT)
        while True:
            assert self.server.poll() is None, "vllm server exited"
            try:
                if requests.get(f"{URL}/health", timeout=2).ok:
                    break
            except requests.RequestException:
                pass
            time.sleep(2)
        for _ in _speech("네, 알겠습니다.", {}):  # 첫 합성 초기화를 스냅샷 전에
            pass
        _log("loaded", sec=round(time.time() - t0, 1))

    @modal.asgi_app()
    def web(self):
        import numpy as np, soundfile as sf, soxr
        from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
        from gsvtoken import TokenError, open_token
        from logic import Trim, cut_bounds, pick_ref, spoken
        from textguard import Budget
        key = os.environ["GSV_TOKEN_KEY"]
        api = FastAPI()
        whisper = []  # /prepare에서만 · CPU(합성 GPU와 안 나눈다) · 스냅샷 뒤에 읽는다

        def auth(token, kind):
            try:
                return open_token(token or "", key, kind)
            except TokenError as e:
                _log("auth_fail", kind=kind, why=str(e))
                raise HTTPException(401)

        @api.post("/warm")
        def warm(body: dict):
            auth(body.get("token"), "warm")
            return {"ok": True, "phase": "ready"}

        @api.post("/prepare")
        def prepare(body: dict):
            t = auth(body.get("token"), "prepare")
            if not whisper:
                from faster_whisper import WhisperModel
                whisper.append(WhisperModel("small", device="cpu", compute_type="int8"))
            tmp = tempfile.mkdtemp()
            try:
                src, wav = os.path.join(tmp, "in"), os.path.join(tmp, "in.wav")
                _fetch(t["audioUrl"], src)
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", str(SR_MODEL), wav], check=True)
                segs, _ = whisper[0].transcribe(wav, language="ko", vad_filter=True, word_timestamps=True)
                words = [(w.start, w.end, w.word) for s in segs for w in s.words]
                r = pick_ref(words)
                _log("prepare", ok=bool(r), line=r and r["line"], words=len(words))
                if not r:
                    return {"ok": False, "reason": "too_little_speech"}
                x, sr = sf.read(wav, dtype="int16")
                start, end = cut_bounds(x, sr, r["start"], r["end"], r["next"])
                clip = x[int(start * sr):int(end * sr)].astype(np.float32)
                fade = int(.03 * sr)
                clip[-fade:] *= np.linspace(1, 0, fade)
                out = os.path.join(tmp, "c0.wav")
                sf.write(out, clip.astype(np.int16), sr, subtype="PCM_16")
                return {"ok": True, "clips": [{"line": r["line"], "text": r["text"], "sec": round(end - start, 2),
                                               "wav": base64.b64encode(open(out, "rb").read()).decode()}]}
            finally:
                shutil.rmtree(tmp, ignore_errors=True)

        @api.websocket("/ws")
        async def ws(sock: WebSocket):
            await sock.accept()
            try:  # 첫 메시지 = {"type":"auth","token"} — 토큰이 몇 KB라 주소에 싣지 않는다
                first_msg = json.loads(await asyncio.wait_for(sock.receive_text(), 10))
                t = open_token(str(first_msg.get("token", "")), key, "synth")
            except (TokenError, ValueError, asyncio.TimeoutError) as e:
                _log("auth_fail", kind="synth", why=str(e))
                await sock.close(code=4401)
                return
            tmp = tempfile.mkdtemp()
            cancel = threading.Event()
            started = time.time()
            try:
                # refs[0]만 쓴다 — 옛 GSV 목소리(참조 4개)도 기본 참조로 합성된다(소리 품질 미검증)
                path = os.path.join(tmp, "ref.wav")
                await asyncio.to_thread(_fetch, t["refs"][0]["url"], path)
                ref = {"ref_audio": "data:audio/wav;base64," + base64.b64encode(open(path, "rb").read()).decode(),
                       "ref_text": RC + t["refs"][0]["text"]}
                budget = Budget(int(t.get("charBudget", 3000)), t.get("banned", []))
                await asyncio.to_thread(lambda: list(_speech("네.", ref)))  # 참조 인코딩을 벨 울리는 동안
                await sock.send_text(json.dumps({"type": "ready", "sr": SR_OUT}))
                _log("ws_ready", prepSec=round(time.time() - started, 2))
                loop = asyncio.get_running_loop()
                inbox: asyncio.Queue = asyncio.Queue()

                async def reader():  # cancel은 합성 중에도 즉시 반영
                    try:
                        while True:
                            m = json.loads(await sock.receive_text())
                            if m.get("type") == "cancel":
                                cancel.set()
                                while not inbox.empty():
                                    inbox.get_nowait()
                            elif m.get("type") == "say":
                                await inbox.put(m)
                    finally:
                        await inbox.put(None)

                reading = asyncio.ensure_future(reader())
                while (msg := await inbox.get()) is not None:
                    sid, text = int(msg.get("id", 0)), str(msg.get("text", ""))
                    why = budget.check(text)
                    if why:
                        _log("say_rejected", why=why, chars=len(text))
                        await sock.send_text(json.dumps({"type": "rejected", "id": sid, "why": why}))
                        continue
                    cancel.clear()
                    t0, first = time.time(), None

                    def gen():
                        nonlocal first
                        trim, down = Trim(SR_MODEL), soxr.ResampleStream(SR_MODEL, SR_OUT, 1, dtype="int16")

                        def send(a, last=False):
                            nonlocal first
                            pcm = down.resample_chunk(a, last=last)
                            if len(pcm):
                                asyncio.run_coroutine_threadsafe(sock.send_bytes(struct.pack("<I", sid) + pcm.astype("<i2").tobytes()), loop).result()
                                first = first or time.time() - t0

                        for a in _speech(spoken(text), ref):
                            if cancel.is_set():
                                return
                            send(trim.feed(a))
                        send(trim.finish(), last=True)

                    await asyncio.to_thread(gen)
                    await sock.send_text(json.dumps({"type": "done", "id": sid, "cancelled": cancel.is_set()}))
                    _log("say", chars=len(text), firstSec=round(first or -1, 2), sec=round(time.time() - t0, 2), cancelled=cancel.is_set())
                reading.cancel()
            except WebSocketDisconnect:
                pass
            finally:
                cancel.set()
                shutil.rmtree(tmp, ignore_errors=True)
                _log("ws_closed", sec=round(time.time() - started, 1))

        return api
