# bash after.sh <판> — 저장 · 대화 · 끊기 · 리포트 · 소리 요약
N=$1; export EMU="$(cat emu.path)"; D=$N node pw.mjs save.js | head -1; node end.mjs runs/$N | cut -c1-260; echo ----; node talk.mjs runs/$N | cut -c1-430
bash turnsdb.sh runs/$N > /dev/null 2>&1; D=$N T=60000 node pw.mjs report.js > runs/$N/report.txt 2>&1
echo "---- 리포트"; node -e '
const fs=require("fs"),D="runs/'$N'";const un=f=>{const k=Object.keys(f)[0],v=f[k];return k==="mapValue"?Object.fromEntries(Object.entries(v.fields||{}).map(([a,b])=>[a,un(b)])):k==="arrayValue"?(v.values||[]).map(un):v;};
try{const o=un({mapValue:{fields:JSON.parse(fs.readFileSync(D+"/report.json","utf8")).fields}});const m=JSON.parse(fs.readFileSync(D+"/messages.json","utf8")).documents.map(d=>un({mapValue:{fields:d.fields}}));const by=Object.fromEntries(m.map(x=>[x.turnIndex,x]));
for(const d of o.deceivedMoments)console.log(d.turnIndex,d.timeLabel,d.tactic,"|",(by[d.turnIndex]||{}).role,((by[d.turnIndex]||{}).textMasked||"").slice(0,70));console.log("수법",o.tacticsUsed.join(" · "));}catch(e){console.log("리포트 읽기 실패",String(e).slice(0,120))}
const r=JSON.parse(fs.readFileSync(D+"/raw.json","utf8")),rec=JSON.parse(fs.readFileSync(D+"/rec.json","utf8"));const t0=r.ws[0][0];
for(const c of r.con)if(/native_guard|\[OT\]/.test(c[2])){const at=c[0];const heard=rec.filter(e=>e[3]==="S"&&e[4]>=.01&&e[0]>at-3000&&e[0]<at+1500);console.log("앱",((at-t0)/1000).toFixed(1),c[2].slice(0,110),"| 앞뒤 소리",heard.map(e=>((e[0]-at)/1000).toFixed(1)+"+"+(e[1]/1000).toFixed(1)).join(" ").slice(0,150));}
for(const e of r.ws)if(e[2]==="OUT"&&/[()（）\[\]]/.test(String(e[3])))console.log("괄호 글",((e[0]-t0)/1000).toFixed(1),e[3]);
const l=r.con.find(c=>/gemini-latency/.test(c[2]));console.log(l&&l[2].slice(0,70),"429",r.r429);'
grep -aoE 'flow_variant_forced[^}]{0,120}' "$EMU" | tail -1; grep -aE "AK3-4|끊기 판정" "$EMU" | tail -2 | cut -c1-230; echo "429 로그 $(grep -aciE 'RESOURCE_EXHAUSTED|code.{0,4}429' "$EMU")"
ffmpeg -hide_banner -loglevel error -y -i runs/$N/call.wav -b:a 96k runs/$N.mp3; ls -la runs/$N.mp3 | awk '{print $5,$9}'
