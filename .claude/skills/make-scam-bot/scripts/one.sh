# 한 판 걸고 끝까지 보고 읽는다: TITLE=… PRE=… bash one.sh <판> <ROUTE> <LEVEL> [참가자 인자…]
bash place.sh "$@" | tail -c 60; [ -s runs/$1/server.log ] || { echo NOTPLACED; exit 0; }
bash watch.sh 45 > w.txt; tail -1 w.txt | grep -q "말=0" && { echo STUCK; exit 0; }
bash watch.sh 290 > w.txt; grep -q "^end" w.txt || bash watch.sh 130 > w.txt; tail -1 w.txt | cut -c1-90
bash rd.sh $1 2>&1 | grep -v "^앱 \|gemini-latency\|^수법\|^429" | head -100
