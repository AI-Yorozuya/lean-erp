// 句型盤點：把一套系統全部出口（網頁、--map、--ask、--perms、每條 --feature）的句子，「…」〈…〉換成 X，數每種句型出現幾次。
// 名字以外沒剩幾個字的句型就是沒內容的句子（2026-10-24 使用者退「要有這一頁」「按「刪除」」）。改了任何出口的句子就跑一次、用讀者的眼睛看前 40 種：
//   node test/templates.cjs build.cjs <專案 intents 資料夾> <出好的 html>
const fs=require('fs'),{execFileSync}=require('child_process');const GEN=process.argv[2],dir=process.argv[3],html=process.argv[4];
const strip=s=>s.replace(/<[^>]+>/g,'\n').replace(/&[a-z]+;/g,' ');
let txt=strip(fs.readFileSync(html,'utf8'));
const run=a=>{try{return execFileSync('node',[GEN,dir,...a],{encoding:'utf8',stdio:['ignore','pipe','ignore']})}catch(e){return (e.stdout||'')}};
txt+='\n'+run(['--map'])+'\n'+run(['--ask'])+'\n'+run(['--perms']);
const feats=[...run(['--map']).matchAll(/^\s*(\d+)[ 　]/gm)].map(m=>m[1]);for(const n of feats.slice(0,40))txt+='\n'+run(['--feature',n]);
const c={};for(let l of txt.split('\n')){l=l.trim();if(l.length<4||l.length>60)continue;const t=l.replace(/「[^」]*」|〈[^〉]*〉/g,'X');const rest=t.replace(/X/g,'').trim();if(!/X/.test(t)||rest.length>14)continue;c[t]=(c[t]||0)+1;}
Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,45).forEach(([k,n])=>console.log(n,k));
