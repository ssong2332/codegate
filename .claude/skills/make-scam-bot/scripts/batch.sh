# bash batch.sh <시작> <끝> — 목록 plan.txt의 줄 번호로 건다
B="이름 김하늘 · 생년월일 1990년 3월 5일(900305) · 주민등록번호 뒷자리 2000000 · 거래 은행 하나은행 · 하나은행 통장 잔액 1,500만 원(천오백만 원)"
sed -n "$1,$2p" plan.txt | while IFS='|' read -r N V T L D ROLE EXTRA GOAL LG DENY; do [ -z "$N" ] && continue; [ -e STOP ] && break
  A=(--intensity 3 --facts "$B · $EXTRA"); [ -n "$ROLE" ] && A+=(--role "$ROLE"); [ -n "$GOAL" ] && A+=(--goal $GOAL)
  export LEG=${LG:-0} DENY; echo "### $N $(date +%H:%M)"; bash r1.sh "$N" "$V" "$T" "$L" "$D" "${A[@]}" < /dev/null; done; echo BATCHEND
