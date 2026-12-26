// 저장한 판으로 리포트를 고치기 전 · 후로 대조한다(요금 0).
// NODE_PATH=<워크트리>/functions/node_modules node report-ab.mjs <워크트리> <base: functions/lib만 있는 고치기 전 사본> <runs가 있는 폴더의 부모>
//   runs는 <부모>/call/runs에 있어야 한다
import fs from "node:fs"; import { createRequire } from "node:module"; const require=createRequire(import.meta.url),[,,W,B,S]=process.argv;const A=r=>require(r+"/functions/lib/report/analyzeConversation.js").analyzeConversation;const F=require(W+"/functions/lib/scenarios/flowVariants.js");const N=A(W),O=A(B);
const un=f=>{const k=Object.keys(f)[0],v=f[k];return k==="mapValue"?Object.fromEntries(Object.entries(v.fields||{}).map(([a,b])=>[a,un(b)])):k==="arrayValue"?(v.values||[]).map(un):k==="integerValue"?Number(v):k==="timestampValue"?Date.parse(v):v;};
let n=0,ch=0;for(const d of fs.readdirSync(S+"/call/runs")){const p=S+"/call/runs/"+d;if(!fs.existsSync(p+"/messages.json")||!fs.existsSync(p+"/session.json"))continue;const id=(fs.readFileSync(p+"/session.json","utf8").match(/fv-[a-z0-9]{4}/)||[])[0];const v=F.findFlowVariant(id);if(!v)continue;
const ms=JSON.parse(fs.readFileSync(p+"/messages.json","utf8")).documents.map(x=>un({mapValue:{fields:x.fields}})).sort((a,b)=>a.turnIndex-b.turnIndex).map(m=>({...m,createdAtMs:m.createdAt??0}));
const g=id==="fv-c5fj"?{legIndexes:[1],loanReview:"approved"}:undefined;const run=f=>new Map(f(ms,ms[0].createdAtMs,v.tactics,[],F.multiCallLegTactics(v),undefined,g).deceivedMoments.map(m=>[m.turnIndex,m.tactic]));const o=run(O),w=run(N);n++;
console.log("##",d,id,"속은 순간",o.size,"→",w.size);for(const k of [...new Set([...o.keys(),...w.keys()])].sort((a,b)=>a-b))if(o.get(k)!==w.get(k)){ch++;const i=ms.findIndex(m=>m.turnIndex===k);console.log("  ",k,o.get(k)??"(없음)","→",w.get(k)??"(없음)","\n      사:",(ms[i-1]?.textMasked||"").slice(0,95).replace(/\n/g," "),"\n      참:",ms[i].textMasked.slice(0,60));}}
console.log("판",n,"바뀐 순간",ch);
