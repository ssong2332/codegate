# 판 읽기: bash rd.sh <판>
bash after.sh $1 < /dev/null 2>&1 | grep -E "end_call|OT\]|unheard|괄호|시점|수법|429|mp3|native_guard|silence|repeat" | cut -c1-250
node -e "
const v=f=>f?Object.values(f)[0]:'';const j=JSON.parse(require('fs').readFileSync('runs/$1/messages.json','utf8'));for(const f of j.documents.map(d=>d.fields).sort((p,q)=>v(p.turnIndex)-v(q.turnIndex)))console.log(v(f.turnIndex),v(f.role)==='user'?'참':'사',v(f.textMasked).replace(/\n/g,' / '))"; node ord.mjs $1
