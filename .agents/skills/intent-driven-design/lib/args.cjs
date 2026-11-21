'use strict';
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');

const ARGV = process.argv.slice(2), POS = [], OPT = {};
for (let i = 0; i < ARGV.length; i++) { const a = ARGV[i]; if (a === '--pass') OPT.pass = (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean); else if (a === '--seen') OPT.seen = ARGV[i + 1] && !ARGV[i + 1].startsWith('--') ? (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean) : []; else if (a === '--feature') OPT.feature = (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean); else if (['--by', '--impact', '--tag', '--wiki-out', '--wiki-label', '--wiki-date', '--wiki-commit', '--wiki-prev', '--manual-out'].includes(a)) OPT[a.slice(2)] = ARGV[++i] || ''; else if (a === '--cases') OPT.cases = ARGV[i + 1] && !ARGV[i + 1].startsWith('--') ? (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean) : []; else if (a.startsWith('--')) OPT[a.slice(2)] = true; else POS.push(a); }
// 打錯的旗標（--feaure 3）不准悄悄變成預設出頁、把網頁寫到 ./3（2026-10-22 稽核）
{ const KNOWN = ['pass', 'seen', 'feature', 'by', 'impact', 'cases', 'gate', 'notes', 'map', 'ask', 'perms', 'method', 'selfcheck', 'wiki', 'tag', 'wiki-here', 'wiki-out', 'wiki-label', 'wiki-date', 'wiki-commit', 'wiki-prev', 'manual', 'manual-out', 'split'], bad = Object.keys(OPT).filter(k => !KNOWN.includes(k));
  if (bad.length) { console.error(`不認得的參數：${bad.map(k => '--' + k).join('、')}。認得的：${KNOWN.map(k => '--' + k).join(' ')}`); process.exit(2); }
  if (POS.length > 2 || (POS[1] && !/\.html?$/i.test(POS[1]))) { console.error(`多出來的參數：${POS.slice(1).join(' ')}。第二個位置只能是輸出的 .html（--feature、--impact 後面的值要緊跟在旗標後面）`); process.exit(2); } }
// --selfcheck（2026-10-22：skill 的文件一再跟不上產生器，example、方法頁版本都漂過）：改完 build.cjs 跑這個，不用專案資料夾。
//   一、這支產生器說「不再使用」的欄位，skill 的 .md 還在某一行用 `欄位` 寫、那一行又沒說它不再使用或是舊的 → 列出來；
//   二、方法頁的版本（<title>意圖驅動設計 vX>）跟 .md 裡寫的〈意圖驅動設計〉vY 對不上 → 列出來。
if (ARGV.includes('--selfcheck')) {
  const me = GEN_FILES.map(f => fs.readFileSync(f, 'utf8')).join('\n'), bad = [];
  const gone = [...new Set([...me.matchAll(/([a-z_]+)`? 不再使用/g)].map(m => m[1]))];
  const ver = (me.match(/<title>意圖驅動設計 (v[\d.]+)<\/title>/) || [])[1];
  // 職位/ 底下的檔一起查（2026-10-22：skill 照三段路 × 七頂帽子分檔（10-26 加資安工程師））
  const mds = [...fs.readdirSync(__dirname).filter(f => f.endsWith('.md')), ...(fs.existsSync(path.join(__dirname, '職位')) ? fs.readdirSync(path.join(__dirname, '職位')).filter(f => f.endsWith('.md')).map(f => '職位/' + f) : [])];
  // 檔跟檔之間的指引：寫了 `職位/x.md`、`x.md` 就要有這個檔
  mds.forEach(f => fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((l, i) => { for (const m of l.matchAll(/`((?:職位\/)?[^`\/\s]+\.md)`/g)) if (!['意圖功能.md', '意圖.md', 'AGENTS.md', 'CLAUDE.md', 'README.md', 'DEPLOY.md', '功能清單.md', '頁面清單.md', '意圖清單.md', '變更紀錄.md'].includes(m[1]) && !fs.existsSync(path.join(__dirname, m[1]))) bad.push(`${f} 第 ${i + 1} 行指到 ${m[1]}，skill 裡沒有這個檔`); }));
  // 工程作法（2026-11-10 拆出去的另一個 skill，engineering-craft，跟這份放同一層）：不靠系統架構也成立的做法放那裡。兩邊互相指的也要查，不然拆開之後壞了沒人報。
  //   這份寫「工程作法〈畫面心法〉」→ 那邊要有 畫面心法.md；那邊寫 `x.md` → 那邊要有；那邊寫「意圖驅動設計〈x〉」→ 這份要有 x.md 或 職位/x.md
  { const CRAFT = path.join(__dirname, '..', 'engineering-craft'), has = fs.existsSync(CRAFT), OK = ['意圖功能.md', '意圖.md', 'AGENTS.md', 'CLAUDE.md', 'README.md', 'DEPLOY.md'];
    let n = 0;
    mds.forEach(f => fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((l, i) => { for (const m of l.matchAll(/工程作法的?〈([^〉]+)〉/g)) { n++; if (has && !fs.existsSync(path.join(CRAFT, m[1] + '.md'))) bad.push(`${f} 第 ${i + 1} 行指到工程作法〈${m[1]}〉，engineering-craft 裡沒有 ${m[1]}.md`); } }));
    if (!has && n) bad.push(`這份有 ${n} 處指到工程作法，但找不到那個 skill（${CRAFT}）：兩個 skill 要放在同一層資料夾`);
    if (has) fs.readdirSync(CRAFT).filter(f => f.endsWith('.md')).forEach(f => fs.readFileSync(path.join(CRAFT, f), 'utf8').split('\n').forEach((l, i) => {
      for (const m of l.matchAll(/`([^`\/\s]+\.md)`/g)) if (!OK.includes(m[1]) && !fs.existsSync(path.join(CRAFT, m[1]))) bad.push(`工程作法 ${f} 第 ${i + 1} 行指到 ${m[1]}，engineering-craft 裡沒有這個檔`);
      for (const m of l.matchAll(/意圖驅動設計的?〈([^〉]+)〉/g)) if (!fs.existsSync(path.join(__dirname, m[1] + '.md')) && !fs.existsSync(path.join(__dirname, '職位', m[1] + '.md'))) bad.push(`工程作法 ${f} 第 ${i + 1} 行指到意圖驅動設計〈${m[1]}〉，這份 skill 裡沒有這個檔`); })); }
  mds.forEach(f => fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((l, i) => {
    gone.forEach(k => { if (new RegExp('`(?:[\\w\\[\\]]+\\.)?' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '`').test(l) && !/不再使用|舊的/.test(l))   // `system.out` 這種帶上一層的也算（2026-10-26 稽核漏抓）
      bad.push(`${f} 第 ${i + 1} 行還在用 ${k}（產生器不再收它）`); });
    for (const m of l.matchAll(/〈意圖驅動設計〉(v[\d.]+)/g)) if (ver && m[1] !== ver) bad.push(`${f} 第 ${i + 1} 行寫方法頁是 ${m[1]}，產生器出的是 ${ver}`); }));
  console.log(bad.length ? bad.join('\n') : `skill 的文件跟產生器對得上（不再使用的欄位 ${gone.length} 個、方法頁 ${ver}）`); process.exit(bad.length ? 1 : 0); }
// 系統架構自己有問題（前後不一致、欄位寫錯、人確認過的加了、改了沒記）：出頁、關卡、驗收、版本說明一律停（exit 1）。跟程式對不上的另外收在 CODE_DRIFT（lib/checks.cjs），平常只提醒。只讀的模式（--map、--feature、--ask、--cases、--impact、--perms）照樣印，
//   問題列在最前面：不然加一條規則、還沒補案例之前，連那條功能的工單都看不到（2026-10-22 稽核）
// --wiki 也算：舊版本照現在的檢查可能有新的提醒，知識庫照樣要出得來
const READONLY = !!(OPT.map || OPT.feature || OPT.ask || OPT.cases || OPT.impact || OPT.perms || OPT.wiki || OPT.manual) && !OPT.pass && !OPT.gate && !OPT.notes;
const dataProblems = xs => { if ((OPT.wiki || OPT.manual) && !OPT['wiki-here'] && (OPT.tag || (typeof TAGS !== 'undefined' && TAGS.length))) return;   // --wiki 要在版本上產生：工作目錄的問題不關這份知識庫的事，那一版的問題由產生它的那一趟印
  if (!READONLY) { console.error('資料檔有問題，不出頁：\n  ' + xs.join('\n  ')); process.exit(1); }
  console.log(`⚠ 系統架構有 ${xs.length} 個地方要先改（網頁不出、關卡不過）：\n  ${xs.join('\n  ')}\n`); };
const arg = POS[0];
if (!arg) { console.error('用法：node build.cjs <系統架構.json 或專案資料夾> [輸出.html] [--pass 功能 --by 誰] [--seen E2E --by 誰] [--gate] [--notes] [--map] [--feature 功能] [--ask] [--cases [功能]] [--impact id] [--perms] [--method] [--wiki [--tag vN]]'); process.exit(1); }
const isDir = fs.existsSync(arg) && fs.statSync(arg).isDirectory();
const src = isDir ? path.join(arg, '系統架構.json') : arg;
if (isDir && !fs.existsSync(src) && fs.existsSync(path.join(arg, '系統總覽.json'))) { console.error('找到舊檔名 系統總覽.json：請改名成 系統架構.json 再跑'); process.exit(1); }
if (!fs.existsSync(arg)) { console.error(`找不到 ${arg}：專案資料夾（例 intents/）或 系統架構.json 的路徑打錯了`); process.exit(2); }
if (!fs.existsSync(src)) { const dir0 = isDir ? arg : path.dirname(src), md0 = ['意圖功能.md', '意圖.md'].map(x => path.join(dir0, x)).find(x => fs.existsSync(x));
  // 意圖功能.md 已經有確認過的功能、系統架構還沒有（2026-11-16 使用者：問現況不順手建）
  const nFn = md0 ? (() => { const L = fs.readFileSync(md0, 'utf8').split('\n'), a = L.findIndex(l => /^##\s*(已確認|討論好的)\s*$/.test(l)); let n = 0, inFn = false, skip = false; if (a < 0) return 0;
    for (let k = a + 1; k < L.length && !/^##\s/.test(L[k]); k++) { const l = L[k]; if (/^###\s/.test(l)) { skip = /^###\s*先不做/.test(l); inFn = false; continue; } if (skip) continue; if (/^功能/.test(l.trim())) { inFn = true; continue; } if (inFn && /^\s*[-*]\s+.+[｜|].+[：:]/.test(l)) n++; else if (inFn && l.trim() && !/^\s*[-*]\s/.test(l)) inFn = false; }
    return n; })() : 0;
  const msg = nFn ? `還沒有系統架構：${path.basename(md0)} 已經有 ${nFn} 條確認過的功能，系統架構還沒建。人問「現在做到哪？」就答這句、問「要我現在建嗎？」，人說要才建；人說「建立系統架構」、或貼上確認過的意圖和功能請你存，直接建（設計.md 第 2 步「直接建」、第 3 步，從 skill 的 骨架.json 起）`
    : `還沒有系統架構：${isDir ? arg : src} 裡沒有 系統架構.json。人講想做什麼，先收斂意圖（設計.md 第 1、2 步，職位/系統分析師.md「意圖三樣」）；第一次建從 skill 的 骨架.json 起`;
  // 只看總覽、出頁的照常回 0（空專案跑不要炸）；要它判斷的（關卡、驗收、一條功能的工單）沒有系統架構就是沒過
  if (OPT.gate || OPT.pass || OPT.seen || OPT.feature || OPT.cases || OPT.impact || OPT.perms || OPT.notes || OPT.wiki || OPT.manual) { console.error(msg); process.exit(1); }
  // 出頁那一跑：AGENTS.md 的總覽也照現況寫（2026-11-16 重跑：意圖功能.md 已經有功能，總覽還寫「intents/ 是空的」，照總覽答會答錯）。只動兩個標記之間，跟 report.cjs 同一套
  if (!READONLY) { let root = path.resolve(dir0); for (let i = 0; i < 4 && !fs.existsSync(path.join(root, 'apps')); i++) root = path.dirname(root);
    const ag = path.join(root, 'AGENTS.md'), S = '<!-- 總覽：產生器寫的，不手改 -->', E = '<!-- /總覽 -->';
    if (fs.existsSync(path.join(root, 'apps')) && fs.existsSync(ag)) { const old = fs.readFileSync(ag, 'utf8'), i = old.indexOf(S), j = old.indexOf(E);
      const line = nFn ? `還沒有系統架構：\`intents/${path.basename(md0)}\` 已經有 ${nFn} 條確認過的功能，系統架構還沒建。人問「現在做到哪？」就答這句，問「要我現在建嗎？」，人說要才建。`
        : md0 ? `還沒有系統架構，\`intents/${path.basename(md0)}\` 也還沒有確認過的功能。人講想做什麼，先收斂意圖。` : '還沒有系統架構：`intents/` 是空的。人講想做什麼，先收斂意圖。';
      const body = `${S}\n## 這套系統的總覽（產生器寫的，不手改）\n\n${line}\n${E}`, next = i >= 0 && j > i ? old.slice(0, i) + body + old.slice(j + E.length) : old.replace(/\s*$/, '\n\n') + body + '\n';
      if (next !== old) { fs.writeFileSync(ag, next); console.log(`總覽寫進 ${path.relative(process.cwd(), ag) || 'AGENTS.md'}（跟 ${path.basename(md0 || '意圖功能.md')} 一起 commit）`); } } }
  console.log(msg); process.exit(0); }
