// 연결 순서와 앱 알림: node ord.mjs <판>
import fs from "node:fs"; const r=JSON.parse(fs.readFileSync("runs/"+process.argv[2]+"/raw.json","utf8"));const t0=r.ws[0][0],T=x=>((x-t0)/1000).toFixed(1);
console.log("연결",r.ws.filter(w=>w[2]==="new"||w[2]==="close"||(w[2]==="SEND"&&/전화가 방금/.test(w[3]))).slice(0,6).map(w=>T(w[0])+"#"+w[1]+w[2]).join(" "));
console.log("화면 기록",r.net.filter(x=>x.n==="recordInCallSmsEvent").map(x=>T(x.t)).join(" "));
console.log("앱 알림",r.ws.filter(w=>w[2]==="SEND"&&/^\((앱|서버|필요|참가자)/.test(w[3])).map(w=>T(w[0])+":"+w[3].slice(1,26)).join(" | "));
