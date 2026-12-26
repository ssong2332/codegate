# 에뮬레이터가 뜰 때까지 기다리고 함수를 데운다: bash up.sh <에뮬레이터 출력 파일(C:/… 꼴)>
# 처음 부르는 함수는 10 ~ 28초 걸린다. 데우지 않으면 끊기 · 다음 통화 연결이 늦어 판이 오염된다. 401이 정상이다.
echo "$1" > emu.path; for i in $(seq 1 50); do grep -aq "All emulators ready" "$1" && break; sleep 2; done
for f in requestScammerHangup startCallLeg deliverInCallSms submitRealtimeTranscript recordInCallSmsEvent createSession createRealtimeCall; do curl -s -m 40 -o /dev/null -w "%{http_code} " -X POST -H "Content-Type: application/json" -d '{"data":{}}' http://127.0.0.1:5001/demo-test/us-central1/$f; done; echo
for p in login scenarios scenarios/difficulty onboarding/consent session/play session/end report; do curl -s -m 60 -o /dev/null -w "%{http_code} " http://localhost:3000/$p; done; echo
