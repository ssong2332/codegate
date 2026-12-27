import sys,wave,numpy as np
from faster_whisper import WhisperModel
m=WhisperModel(sys.argv[2],device="cpu",compute_type="int8",cpu_threads=4,download_root="models")
w=wave.open(sys.argv[1]);a=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768
s,_=m.transcribe(a,language="ko",beam_size=5,condition_on_previous_text=False,vad_filter=False)
for x in s: print("%.1f~%.1f"%(x.start+float(sys.argv[3]),x.end+float(sys.argv[3])),x.text,flush=True)
