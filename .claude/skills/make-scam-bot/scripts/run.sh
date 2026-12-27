# 한 판 시작: TITLE="기관 사칭" [PRE="window.__balance=15000000"] bash run.sh <판 이름> <ROUTE> <LEVEL> <mock 대본 이름|real> [참가자 추가 인자…]
N=$1; R=$2; L=$3; K=$4; shift 4; mkdir -p runs/$N; echo "${LEG:-0}" > leg.txt # LEG=1 = 둘째 통화부터
P=$(netstat -ano | grep -E "127.0.0.1:47123 .*LISTENING" | awk '{print $5}' | head -1); [ -n "$P" ] && taskkill //PID $P //T //F > /dev/null 2>&1
if [ "$K" = real ]; then A=(--secret "${SECRET:-C:/Projects/codegate/functions/.secret.local}" --key-var CLAUDE_API_KEY); T=none; else A=(--fake $K.json); T=$K.js; fi
(node participant-server.mjs --out runs/$N "${A[@]}" --goal comply --age 42 --personality "느긋한 편" --speech "편한 존댓말, 짧게" "$@" > runs/$N/server.log 2>&1 &)
node pw.mjs 'if(!/scenarios|login/.test(page.url())) await page.goto("http://localhost:3000/login",{timeout:35000}); await sleep(1500); return page.url()' | grep -q login && T=30000 node pw.mjs login.js > /dev/null
ROUTE=$R TITLE="${TITLE:?TITLE=시나리오 제목 앞부분}" LEVEL="$L" T=80000 node pw.mjs begin.js | tail -c 70
node pw.mjs hook.js | head -1; [ -n "$PRE" ] && node pw.mjs "return await page.evaluate(()=>{$PRE; return 'pre'})"
TOKEN=$(grep -o 'token=[0-9a-f]*' runs/$N/server.log | cut -d= -f2) TURNS=$T AI=${AI:-ai-inst.js} T=80000 node pw.mjs go-ai.js | cut -c1-260
