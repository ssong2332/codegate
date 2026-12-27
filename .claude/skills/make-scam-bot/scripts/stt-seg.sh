# 통화 소리 받아쓰기(이 PC 안 · 요금 0): STT=<faster-whisper를 넣은 폴더(v/ · models/)> bash stt-seg.sh runs/<판> <시작 초> <끝 초> [모델] — 초는 talk.mjs와 같은 통화 기록 초
export PYTHONUTF8=1 HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_OFFLINE=1
H=$PWD; D=$H/$1; W=stt$$.wav
f=$(cd "$D" && node -e 'const r=(n)=>JSON.parse(require("fs").readFileSync(n));console.log(((r("rec.json")[0][0]-r("raw.json").ws[0][0])/1000).toFixed(2))')
cd "${STT:?STT=받아쓰기 폴더}" || exit 1
ffmpeg -v error -y -i "$D/call.wav" -ss $(node -p "Math.max(0,$2-($f))") -to $(node -p "$3-($f)") -ar 16000 -ac 1 $W; ./v/Scripts/python "$H/stt.py" $W ${4:-small} $2 2>&1 | grep -v Warning; rm -f $W
