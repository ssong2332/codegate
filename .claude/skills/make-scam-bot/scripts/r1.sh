# 실통화 한 판(끝까지 · 읽기까지): bash r1.sh <판> <변형> "<제목>" <난이도> "<걸 번호들>" [참가자 인자…]
N=$1 V=$2; export AI=ai-all.js TITLE="$3" PRE="window.__balance=15000000; window.__dial='$5'.split(',').filter(Boolean)"; L=$4; shift 5
[ -e runs/$N ] && { echo "판 이름 겹침 $N"; exit 1; }; [ -e STOP ] && exit 1
for i in $(seq 20); do bash calm.sh | tail -c 60 | grep -q OK && break; [ $i = 20 ] && { echo "메모리 모자람"; touch STOP; exit 1; }; done
for t in 1 2 3; do P=$(bash place.sh $N fv-$V "$L" "$@" | tail -c 60); echo "$P"; echo "$P" | grep -q WAIT || break; sleep 20; done; echo "$P" | grep -q PLACED || { echo NOTPLACED; exit 0; }
bash watch.sh 60 > w-$N.txt; tail -1 w-$N.txt | grep -q "말=0" && echo STUCK
bash watch.sh ${LIMIT:-900} >> w-$N.txt; tail -1 w-$N.txt | cut -c1-200
bash rd.sh $N > runs/$N/rd.txt 2>&1; echo "DONE $N"
[ -e runs/$N/STOP-429 ] && touch STOP; grep -q "429=[1-9]" w-$N.txt && touch STOP; grep -aqE 'RESOURCE_EXHAUSTED' "$(cat emu.path)" && touch STOP; [ -e STOP ] && echo "멈춤 429"
exit 0
