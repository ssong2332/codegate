# 메모리 · 인터넷을 보고 한 판 건다: TITLE=… bash place.sh <판> <ROUTE> <LEVEL> [참가자 인자…]  (끝 줄이 PLACED면 연결됨)
N=$1 R=$2 L=$3; shift 3
bash calm.sh | tail -c 60 | grep -q OK || { echo WAIT; exit 0; }
# 와이파이가 잠깐 끊긴 판은 버려진다(2026-12-26 하루 3판) — 두 서버가 연속 5번 답할 때만 건다.
for i in 1 2 3 4 5; do C=$(curl -s -m 4 -o /dev/null -w "%{http_code}" https://generativelanguage.googleapis.com)$(curl -s -m 4 -o /dev/null -w "%{http_code}" https://api.anthropic.com); [ "$C" = 404404 ] || { echo "NET $C"; exit 0; }; sleep 1; done
timeout 105 bash run.sh $N $R "$L" real "$@" < /dev/null 2>&1 | tail -1 | grep -q "session/play" && echo "PLACED $(grep -ao 'flowVariantId":"fv-[a-z0-9]*' "$(cat emu.path)" | tail -1)" || echo FAILED
