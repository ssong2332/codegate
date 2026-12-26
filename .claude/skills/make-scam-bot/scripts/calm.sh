# 여유 메모리 1.5GB 이상이 연속 3번이면 OK
N=0; for i in $(seq 1 12); do R=$(powershell -NoProfile -Command "[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)" | tr -d '\r'); echo -n "[$R] "; if [ "$R" -ge 1500 ]; then N=$((N+1)); else N=0; fi; [ $N -ge 3 ] && echo OK && exit 0; sleep 5; done; echo BUSY; exit 1
