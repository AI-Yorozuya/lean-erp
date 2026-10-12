#!/usr/bin/env node
// 系統架構產生器：讀 系統架構.json，出 系統架構.html（一頁式、自足、不載函式庫）。
// 用法：node build.cjs <json 檔或專案資料夾> [輸出 html]
//   node build.cjs 專案/                → 專案/系統架構.html
//   node build.cjs 範例.json 範例.html
// 正本是 json：AI 改 json、重跑；人看 html，html 不手改。
// 版面 token 照 lean-admin（shadcn neutral、Inter、圓角 6px、卡片 border＋shadow-sm、頁標題 18px semibold），
// 課程語意色只留三種標記（近黑／灰／橘）和泳道的人藍、系統綠、第二個人橘。
'use strict';
const fs = require('fs'), path = require('path');

const arg = process.argv[2];
if (!arg) { console.error('用法：node build.cjs <系統架構.json 或專案資料夾> [輸出.html]'); process.exit(1); }
const isDir = fs.existsSync(arg) && fs.statSync(arg).isDirectory();
const src = isDir ? path.join(arg, '系統架構.json') : arg;
if (isDir && !fs.existsSync(src) && fs.existsSync(path.join(arg, '系統總覽.json'))) { console.error('找到舊檔名 系統總覽.json：請改名成 系統架構.json 再跑'); process.exit(1); }
const out = process.argv[3] || (isDir ? path.join(arg, '系統架構.html') : src.replace(/\.json$/, '.html'));
const J = JSON.parse(fs.readFileSync(src, 'utf8'));
// 原型跟資料檔放同一個資料夾：頁面頁每一頁連到原型的那一頁（原型.html#頁的 id）；那種資料實作完（built）就不連
const PROTO_FILE = path.join(path.dirname(src), '原型.html');
// 測試：從資料檔所在的資料夾往上找專案根（有 apps/ 的那一層），掃 apps 底下的測試檔，收集 test_ 開頭的函式名
// 找不到程式（示範資料夾、還沒有專案）就是 null
const TEST_NAMES = (() => { let dir = path.resolve(path.dirname(src)), root = null;
  for (let i = 0; i < 4 && !root; i++) { if (fs.existsSync(path.join(dir, 'apps'))) root = path.join(dir, 'apps'); dir = path.dirname(dir); }
  if (!root) return null;
  const names = new Set(), walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === '__pycache__') continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/^tests?(_.*)?\.py$|_test\.py$|\.(test|spec)\.[jt]s$/.test(e.name)) { const t = fs.readFileSync(f, 'utf8'); (t.match(/\btest_[A-Za-z0-9_]+/g) || []).forEach(n => names.add(n)); } } };
  walk(root); return names; })();
const PROTO = fs.existsSync(PROTO_FILE) ? encodeURI(path.relative(path.dirname(out), PROTO_FILE).split(path.sep).join('/')) : null;
J.principles = (J.principles || []).map((p, i) => ({ id: p.id || `rule_${p.module}_${i + 1}`, ...p }));
J.stories = J.stories || [];
// 舊版的規格（specs）、驗收（tests）不再使用：算法寫在欄位的 calc，條件和限制寫成原則，測試跟原則同名
const OLD_IDS = new Set([...(J.specs || []), ...(J.tests || [])].map(x => x.id));
if (OLD_IDS.size) console.error('提醒：specs、tests 不再使用，這次略過。算法寫進欄位的 calc，條件寫成原則。');

// 狀態只寫一處：帶 state 的選項欄位（或 id 叫 status 的）就是狀態；流程的 from／to 寫選項 id
for (const d of J.data || []) {
  const fs = (d.fields || []).filter(f => f && typeof f === 'object');
  const sf = fs.find(f => f.state) || fs.find(f => f.id === 'status' && f.options);
  d.states = sf && sf.options ? sf.options.map(o => typeof o === 'object' ? o : { text: o, id: o }) : [];
}

// 原則的種類：權限（about roles）、工程做法（mark eng；人決定過的寫 eng: true，照樣是工程做法）、其餘業務邏輯
const ruleKind = p => p.about === 'roles' ? '權限' : (p.mark === 'eng' || p.eng) ? '工程做法' : '業務邏輯';
const kindLabel = ruleKind;
// ── 資料輕重照動作算，不先猜 ──
// 動作＝頁上帶 turns（改狀態）或 makes（產生別的資料）的按鈕。
// 主要資料：有動作改它的狀態（不算建立、不算原地改、不算轉進轉出停用的狀態 off），或建立它的動作同時改到別的資料。
// 過程中產生的：某個動作 makes 它。被選來用的：其餘的，只有維護。從屬的（refs 有 part）跟著母資料。
const DCLASS_NAME = { main: '主要資料', made: '過程中產生的', pick: '被選來用的', part: '從屬' };
const bizActs = () => { const r = []; (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a === 'object' && ((a.turns || []).length || (a.makes || []).length)) r.push({ a, p }); })); return r; };
const DCLASS = (() => { const main = new Set(), made = new Set();
  const off = (did, id) => { const d = (J.data || []).find(x => x.id === did); const o = d && (d.states || []).find(o => o.id === id); return !!(o && o.off); };
  bizActs().forEach(({ a, p }) => { const turns = (a.turns || []).map(t => ({ ...t, data: t.data || p.data })), makes = a.makes || [];
    turns.forEach(t => { if (t.from && t.from !== t.to && !off(t.data, t.from) && !off(t.data, t.to)) main.add(t.data); });
    const touched = turns.filter(t => t.from && t.from !== t.to).map(t => t.data);
    [...turns.filter(t => !t.from).map(t => t.data), ...makes].forEach(x => { if (touched.some(y => y !== x)) main.add(x); });
    makes.forEach(x => made.add(x)); });
  const c = {}; (J.data || []).forEach(d => { c[d.id] = (d.refs || []).some(r => r.part) ? 'part' : main.has(d.id) ? 'main' : made.has(d.id) ? 'made' : 'pick'; }); return c; })();

// ── 一個東西一個名字：資料、頁、步驟、原則的 id 全站不重名，重了不出頁 ──
(function checkNames() {
  const seen = new Map(), dup = [];
  // 「誰」可以是系統：沒有人按、時間到了或某件事發生了才做的步驟，走系統道（lane: "system"），一定要寫 when
  if ((J.roles || []).some(r => r.id === 'system')) dup.push('角色 id 不能叫 system（保留給系統道）');
  // 狀態轉換寫在頁面的按鈕上（turns）：from／to 要在那種資料的狀態選項裡；系統自己做的寫在資料的 auto，一定要寫 when
  const stOk = (did, k) => { const d = (J.data || []).find(x => x.id === did); return !k || (d && d.states.some(o => o.id === k)); };
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { const did = t.data || p.data; if (!(J.data || []).some(x => x.id === did)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的狀態轉換寫到 ${did}，沒有這種資料`); ['from', 'to'].forEach(k => { if (t[k] && !stOk(did, t[k])) dup.push(`頁 ${p.id} 的按鈕「${a.label}」寫的狀態 ${t[k]} 不在 ${did} 的狀態選項裡`); }); }); }));
  (J.data || []).forEach(d => (d.auto || []).forEach(a => { if (!a.when) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」沒寫 when（什麼時候做）`); ['from', 'to'].forEach(k => { if (a[k] && !stOk(d.id, a[k])) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」寫的狀態 ${a[k]} 不在狀態選項裡`); }); }));
  (J.data || []).forEach(d => { (d.roles || []).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`資料 ${d.id} 的 roles 寫到的角色 ${r} 不存在`); }); if (d.kind && !['事', '對象', '項目', '人員'].includes(d.kind)) dup.push(`資料 ${d.id} 的 kind 只能是事、對象、項目、人員`); });
  (J.stories || []).forEach(st => { if (st.data && !(J.data || []).some(x => x.id === st.data)) dup.push(`功能 ${st.id} 的 data 寫 ${st.data}，沒有這種資料`); });
  if (J.modules) dup.push('modules 不再使用：資料就是骨架，誰用寫在資料的 roles'); if (J.flows) dup.push('flows 不再使用：狀態轉換寫在頁面按鈕的 turns，系統自己做的寫在資料的 auto');
  // AI 推的每一項都要寫為什麼這樣推：人沒有原因就判斷不了對不對
  const noWhy = c => c && typeof c === 'object' && c.mark === 'ai' && !String(c.tag || '').replace(/^AI 推的[，,]?\s*待確認[：:]?\s*/, '').trim();
  // 工程決定（AI 定的）：只能標在原則上，四格決定紀錄（情況、我這樣做、另一種做法、為什麼）和知識點都要有
  const WHY_KEYS = ['situation', 'chose', 'alt', 'reason'];
  const badWhy = x => !x.why || typeof x.why !== 'object' || WHY_KEYS.some(k => !String(x.why[k] || '').trim());
  ['stories', 'data', 'pages'].forEach(k => (J[k] || []).forEach(x => { if (x.mark === 'eng') dup.push(`${x.id} 標了 eng：工程決定只能標在原則上`); (x.fields || []).forEach(f => { if (f && f.mark === 'eng') dup.push(`${x.id}.${f.id} 標了 eng：工程決定只能標在原則上`); }); }));
  (J.principles || []).forEach(p => { if (p.layer) dup.push(`原則 ${p.id} 的 layer 不再使用：工程做法只收後端`); });
  (J.principles || []).forEach(p => { if (p.mark === 'eng') { if (badWhy(p)) dup.push(`工程決定 ${p.id} 的 why 要有四格：situation、chose、alt、reason`); if (!String(p.kp || '').trim()) dup.push(`工程決定 ${p.id} 沒寫 kp（對到哪個觀念）`); } });
  // 人決定過的（dec）要留得住來龍去脈：有 why 就檢查四格齊；沒有 why 的舊資料只靠 tag，產生器提醒
  (J.principles || []).concat(J.stories || []).forEach(x => { if (x.mark === 'dec' && x.why && badWhy(x)) dup.push(`${x.id} 的 why 四格要齊：situation、chose、alt、reason`); });
  (J.data || []).forEach(d => { if (noWhy(d)) dup.push(`資料 ${d.id} 標了 AI 推的，但沒寫為什麼這樣推（tag 寫「AI 推的，待確認：原因」）`); (d.fields || []).forEach(f => { if (noWhy(f)) dup.push(`${d.id}.${f.id || f.text} 標了 AI 推的，但沒寫為什麼這樣推`); }); });
  (J.pages || []).forEach(p => { if (noWhy(p)) dup.push(`頁 ${p.id} 標了 AI 推的，但沒寫為什麼這樣推`); });
  // 兩種結構性的推論一定要有句子，人才確認得了：權限（資料不是全部角色都能用）、狀態怎麼轉（有狀態欄位）。每條原則都要有例子（什麼情況、做了什麼、結果）
  const ABOUT = ['roles'], EX_KEYS = ['situation', 'action', 'result'];
  const badEx = e => !e || typeof e !== 'object' || EX_KEYS.some(k => !String(e[k] || '').trim());
  // 按鈕的狀態轉換是推論：有 turns 的按鈕要有 id、story（哪個功能的）、mark、例子；AI 推的要寫 tag
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !((a.turns || []).length || (a.makes || []).length)) return;
    (a.makes || []).forEach(x => { if (!(J.data || []).some(d => d.id === x)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的 makes 寫 ${x}，沒有這種資料`); });
    if (!a.id) dup.push(`頁 ${p.id} 的按鈕「${a.label}」會改狀態或產生資料，要有 id（例 act_quote_send）`);
    if (!a.story || !(J.stories || []).some(st => st.id === a.story)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」要寫 story（屬於哪個功能）`);
    if (a.mark === 'ai' && !String(a.tag || '').trim()) dup.push(`頁 ${p.id} 的按鈕「${a.label}」標了 AI 推的，但沒寫為什麼這樣推`);
    if (badEx(a.example)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」沒有例子：example 要有三格 situation、action、result`); }));
  (J.principles || []).forEach(p => { if (p.about && !ABOUT.includes(p.about)) dup.push(`原則 ${p.id} 的 about 只能是 roles`); if (p.about && !p.data) dup.push(`原則 ${p.id} 標了 about 就要寫 data`);
    if (p.check) dup.push(`原則 ${p.id} 的 check 不再使用：寫進 example（situation、action、result）`);
    if (badEx(p.example)) dup.push(`原則 ${p.id} 沒有例子：example 要有三格 situation（什麼情況）、action（做了什麼）、result（結果）`); });
  { const allRoles = (J.roles || []).map(r => r.id);
    (J.data || []).forEach(d => { const has = k => (J.principles || []).some(p => p.about === k && p.data === d.id);
      if (d.roles && allRoles.some(r => !d.roles.includes(r)) && !has('roles')) dup.push(`資料 ${d.id} 不是全部角色都能用，要有一條 about: "roles" 的原則講權限：誰看得到、誰做得到`);
    }); }
  { const codes = new Set(), items = [];
    (J.data || []).forEach(d => { codes.add(d.id); items.push([d.id, d]); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { codes.add(`${d.id}.${f.id}`); items.push([`${d.id}.${f.id}`, f]); } }); });
    (J.pages || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); }); (J.principles || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); });
    (J.data || []).forEach(d => { const bad = (c, x) => { if (x && typeof x === 'object' && (x.sure || x.weight || x.alt)) dup.push(`${c} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); }; bad(d.id, d); (d.fields || []).forEach(f => bad(`${d.id}.${f && f.id}`, f)); });
    (J.pages || []).forEach(p => { if (p.sure || p.weight || p.alt) dup.push(`頁 ${p.id} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); });
    items.forEach(([c, x]) => { if (x.sure && !['有把握', '沒把握'].includes(x.sure)) dup.push(`${c} 的 sure 只能寫「有把握」或「沒把握」`); if (x.weight && !['重', '輕'].includes(x.weight)) dup.push(`${c} 的 weight 只能寫「重」或「輕」`); });
    (J.principles || []).forEach(p => { if (p.data && !(J.data || []).some(d => d.id === p.data)) dup.push(`原則 ${p.id} 的 data 寫 ${p.data}，沒有這種資料`); });
    (J.numbers || []).forEach(x => { if (!x.id || !x.text) dup.push('numbers 每一筆都要有 id 和 text'); else if (codes.has(x.id)) dup.push(`numbers 的 ${x.id} 跟別的東西重名`); if (x.data && !(J.data || []).some(d => d.id === x.data)) dup.push(`numbers 的 ${x.id} 的 data 寫 ${x.data}，沒有這種資料`); }); }
  (J.principles || []).forEach(p => { if (noWhy(p)) dup.push(`原則 ${p.id || p.text} 標了 AI 推的，但沒寫為什麼這樣推`); });
  // 權限的範圍：同一頁、不同角色、看得到哪幾筆
  (J.pages || []).forEach(p => Object.keys(p.scope || {}).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`頁 ${p.id} 的 scope 寫到的角色 ${r} 不存在`); }));
  const add = (id, what) => { if (!id) return; if (seen.has(id)) dup.push(`${id}（${seen.get(id)} 與 ${what}）`); else seen.set(id, what); };
  (J.roles || []).forEach(r => add(r.id, '角色 ' + r.name));
  (J.data || []).forEach(d => add(d.id, '資料 ' + d.name));
  (J.pages || []).forEach(p => add(p.id, '頁 ' + p.name));
  (J.principles || []).forEach(p => add(p.id, '原則 ' + p.text));
  (J.data || []).forEach(d => { const seen2 = new Set(); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { if (seen2.has(f.id)) dup.push(`${d.id}.${f.id}（${d.name} 的欄位重複）`); seen2.add(f.id); } }); });
  (J.data || []).forEach(d => (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.ref && !(J.data || []).some(x => x.id === f.ref)) dup.push(`${d.id}.${f.id || f.text} 引用的 ${f.ref} 不存在`); }));
  // 功能（story）：誰、做什麼。role 要是角色（或 system）；用到的頁要存在；別的東西指到的功能要存在
  (J.stories || []).forEach(st => { add(st.id, '功能 ' + st.text);
    if (st.role !== 'system' && !(J.roles || []).some(r => r.id === st.role)) dup.push(`功能 ${st.id} 的 role ${st.role} 不是角色 id`);
    (st.pages || []).forEach(pg => { if (!(J.pages || []).some(x => x.id === pg)) dup.push(`功能 ${st.id} 用到的頁 ${pg} 不存在`); });
    if (noWhy(st)) dup.push(`功能 ${st.id} 標了 AI 推的，但沒寫為什麼這樣推`); });
  { const sid = new Set((J.stories || []).map(x => x.id)), chk = (c, x) => { if (x && typeof x === 'object' && x.story && !sid.has(x.story)) dup.push(`${c} 的 story 寫 ${x.story}，沒有這個功能`); };
    (J.principles || []).forEach(x => chk(x.id, x)); (J.pages || []).forEach(x => chk(x.id, x)); (J.data || []).forEach(d => { chk(d.id, d); (d.fields || []).forEach(f => chk(`${d.id}.${f && f.id}`, f)); }); }
  // 功能名不能跟狀態同名：狀態是資料停在哪個階段，功能是人做了什麼（「客戶說好」當功能名就是這樣來的）
  { const stNames = new Set((J.data || []).flatMap(d => (d.states || []).map(o => o.text)));
    (J.stories || []).forEach(st => { if (st.name && stNames.has(st.name)) dup.push(`功能 ${st.id} 的名稱「${st.name}」跟一個狀態同名：寫成角色做的動作（例「確認成交」），狀態名是階段`); }); }
  // 系統總覽：每種資料歸得到；被選來用的要有功能維護它；主要資料要有 life（一句白話：從開始到結束經過什麼）
  (J.data || []).forEach(d => { const k = DCLASS[d.id], pgs = (J.pages || []).filter(p => p.data === d.id).map(p => p.id), used = (J.stories || []).some(st => (st.pages || []).some(id => pgs.includes(id)));
    if (k === 'main' && !String(d.life || '').trim()) dup.push(`資料 ${d.id} 是主要資料，要寫 life：一句白話講它從開始到結束經過哪些動作`);
    if (k === 'pick' && !used) dup.push(`資料 ${d.id} 歸不到：沒有動作改它、沒有動作產生它，也沒有功能維護它`); });
  // 每個狀態都要有東西轉到它：按鈕的 turns、系統步驟 auto，或在那個選項寫 by（一句：怎麼來的，例「跟著底下的訂單算」）
  (J.data || []).forEach(d => (d.states || []).forEach(o => { const hit = (J.pages || []).some(p => (p.actions || []).some(a => typeof a === 'object' && (a.turns || []).some(t => (t.data || p.data) === d.id && t.to === o.id))) || (d.auto || []).some(a => a.to === o.id);
    if (!hit && !String(o.by || '').trim()) dup.push(`資料 ${d.id} 的狀態「${o.text}」沒有按鈕或系統步驟會轉到它：補 turns，或在選項寫 by（怎麼來的）`); }));
  // 原話：intents/原話/ 底下有檔案，就要每條你講的功能都指得到原話裡的一句（said）；指不到的標 AI 推的
  { const said = path.join(path.dirname(src), '原話');
    if (fs.existsSync(said) && fs.statSync(said).isDirectory()) { const norm = t => String(t || '').replace(/\s+/g, ''); const all = fs.readdirSync(said).filter(f => f.endsWith('.md')).map(f => norm(fs.readFileSync(path.join(said, f), 'utf8'))).join('\n');
      (J.stories || []).forEach(st => { if (st.mark && st.mark !== 'src') return; if (!String(st.said || '').trim()) dup.push(`功能 ${st.id} 標成你講的，要寫 said：原話裡的哪一句`); else if (!all.includes(norm(st.said))) dup.push(`功能 ${st.id} 的 said 在原話裡找不到：「${st.said}」`); }); } }
  if (dup.length) { console.error('資料檔有問題，不出頁：\n  ' + dup.join('\n  ')); process.exit(1); }
})();

// ── 小工具 ──────────────────────────────────────────────
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cell = v => typeof v === 'object' && v !== null ? v : { text: v, mark: 'src' };
const tagHtml = (c, cls) => c.tag ? `<span class="tag">${esc(c.tag)}</span>` : '';
const li = (c, extra = '') => { c = cell(c); return `<li class="${c.mark || 'src'}${extra}">${esc(c.text)}${tagHtml(c)}</li>`; };
const cjkW = (s, px) => { let w = 0; for (const ch of String(s)) w += /[⺀-﫿＀-￯]/.test(ch) ? px : px * 0.58; return w; };
const byId = (arr, id) => arr.find(x => x.id === id);

const LANE = { system: { name: '系統', c: '#059669', bg: '#ecfdf5' } };
const roleColor = i => ['#2563eb', '#c2410c', '#7c3aed', '#0d9488', '#db2777', '#b45309', '#4f46e5', '#65a30d', '#475569'][i % 9];
const roleBg = i => ['#eff6ff', '#fff7ed', '#f5f3ff', '#f0fdfa', '#fdf2f8', '#fffbeb', '#eef2ff', '#f7fee7', '#f8fafc'][i % 9];
J.roles.forEach((r, i) => { LANE[r.id] = { name: r.name, c: roleColor(i), bg: roleBg(i) }; });

const KIND = { list: '列表頁', detail: '詳細頁', widget: '互動元件', report: '報表頁' };
const pageById = id => byId(J.pages, id);
const dataById = id => byId(J.data, id);
const pagesOfData = d => J.pages.filter(p => p.data === d.id);
const dataRoles = d => d.roles || J.roles.map(r => r.id);
const prinOfData = d => J.principles.filter(p => p.data === d.id);
const parentOf = d => { const r = (d.refs || []).find(r => r.part); return r ? dataById(r.to) : null; };
const CLS_ORD = { main: 0, pick: 1, made: 2, part: 3 };
const MAIN = J.data.filter(d => !parentOf(d)).sort((a, b) => CLS_ORD[DCLASS[a.id]] - CLS_ORD[DCLASS[b.id]]);          // 主要資料：側欄一種一項；從屬的（報價單品項）收在母資料底下
const DATA_ORDER = MAIN.flatMap(d => [d, ...J.data.filter(x => parentOf(x) === d)]);
const PAGES = J.pages.filter(p => p.kind !== 'widget');
// 狀態怎麼轉：從頁面按鈕的 turns 和資料的 auto 推導出來，不另外寫一份流程
const transOf = d => { const rows = [];
  J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { if ((t.data || p.data) !== d.id) return; rows.push({ label: a.label, page: p, act: a, roles: a.roles || null, from: t.from || null, to: t.to || null, lock: t.lock || null }); }); }));
  (d.auto || []).forEach(a => rows.push({ label: a.label, page: null, roles: ['system'], when: a.when, from: a.from || null, to: a.to || null, lock: a.lock || null }));
  const ord = id => { const i = (d.states || []).findIndex(o => o.id === id); return i < 0 ? -1 : i; };
  return rows.sort((a, b) => (ord(a.from) - ord(b.from)) || (ord(a.to) - ord(b.to))); };
let MK = 0;

const sub = (m, k) => `<h3 id="${k}-${m.id}">${esc(m.name)}</h3>`;
const tdc = c => { c = cell(c); return `<td class="${c.mark || 'src'}">${esc(c.text)}${c.tag ? `<span class="tag">${esc(c.tag)}</span>` : ''}</td>`; };

// ── 資料：一列一種資料；欄位、關係、狀態怎麼轉、頁、功能、原則都在對話框裡 ──
const optText = o => typeof o === 'object' ? o.text : o;
const typeCell = c => c.type ? esc(c.type) : '<span class="none">—</span>';
const isNum = c => c.type === '數字' || c.type === '金額';
const rangeCell = c => { if (!isNum(c) || c.calc) return ''; const bits = [];
  if (c.min != null && c.max != null) bits.push(`${c.min}～${c.max}`); else if (c.min != null) bits.push(`最小 ${c.min}`); else if (c.max != null) bits.push(`最大 ${c.max}`);
  if (c.decimals != null) bits.push(+c.decimals === 0 ? '整數' : `小數 ${c.decimals} 位`);
  return esc(bits.join('、')); };
const noteCell = c => [c.calc ? (typeof c.calc === 'string' ? `系統算出：${c.calc}` : '系統算出') : '', c.mark && c.mark !== 'src' && c.tag ? c.tag : ''].filter(Boolean).map(x => `<small class="dim">${esc(x)}</small>`).join('<br>');
const optsCell = c => c.options ? c.options.map(optText).map(esc).join('、') : c.ref ? `引用 <a class="lnk" href="#/data/${esc(c.ref)}">${esc((dataById(c.ref) || {}).name || c.ref)}</a>` : '';
const fieldTable = d => `<table class="dtbl"><colgroup><col class="c-fld"><col class="c-typ"><col class="c-ck"><col class="c-ck"><col class="c-rng"><col><col class="c-code2"></colgroup><thead><tr><th>欄位</th><th>型別</th><th>必填</th><th>唯一</th><th>範圍</th><th>選項、引用、備註</th><th>程式名</th></tr></thead><tbody>${d.fields.map(f => { const c = cell(f); return `<tr><td>${esc(c.text)}${c.state ? '<span class="chip">狀態</span>' : ''}${objChip(c, d.story, c.id ? `${d.id}.${c.id}` : '')}</td><td>${typeCell(c)}</td><td class="c">${c.required ? '✓' : ''}</td><td class="c">${c.unique ? '✓' : ''}</td><td>${rangeCell(c)}</td><td>${[optsCell(c), noteCell(c)].filter(Boolean).join('<br>')}</td><td class="code">${c.id ? esc(c.id) : ''}</td></tr>`; }).join('')}</tbody></table>`;
const transTable = d => { const rows = transOf(d); if (!rows.length) return '';
  const stName = id => { const o = (d.states || []).find(o => o.id === id); return o ? o.text : id || ''; };
  return `<table class="dtbl"><colgroup><col class="c-stn"><col class="c-stn"><col><col class="c-pg2"><col class="c-who"><col></colgroup><thead><tr><th>從</th><th>到</th><th>按什麼</th><th>在哪一頁</th><th>誰</th><th>進了之後</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.from ? esc(stName(r.from)) : '<span class="none">（新的）</span>'}</td><td><b>${esc(stName(r.to))}</b></td><td>${r.act && r.act.id ? objChip(r.act, r.act.story, r.act.id) : ''}${esc(r.label)}${r.when ? `<small class="dim2">${esc(r.when)}</small>` : ''}</td><td>${r.page ? `<a class="lnk" href="#/page/${esc(r.page.id)}">${esc(r.page.name)}</a>` : '<span class="none">系統自己做</span>'}</td><td>${(r.roles || (r.page ? dataRoles(dataById(r.page.data)) : [])).map(roleName).map(esc).join('、')}</td><td>${r.lock ? esc(r.lock) : ''}</td></tr>`).join('')}</tbody></table>`; };
const refsOf = d => (d.refs || []).filter(r => dataById(r.to) && r.to !== d.id);
const refdBy = d => J.data.flatMap(x => (x.refs || []).filter(r => r.to === d.id && x.id !== d.id).map(r => ({ x, r })));
const dataStories = d => ST.filter(st => storyData(st) === d);
const dataRow = d => { const pg = pagesOfData(d).filter(p => p.kind !== 'widget'), par = parentOf(d), rs = prinOfData(d), ss = dataStories(d);
  return `<tr class="orow" id="d-row-${esc(d.id)}" data-code="${esc(d.id)}"><td class="key">${par ? `<span class="dim2">${esc(par.name)}・</span>` : ''}${esc(d.name)}${objChip(d, '', d.id)}</td><td class="nowrap">${DCLASS_NAME[DCLASS[d.id]]}</td><td class="c">${d.fields.length}</td><td>${(d.states || []).length ? d.states.map(o => esc(o.text)).join(' → ') : '<span class="none">—</span>'}</td><td class="nowrap">${pg.map(p => `<a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a>`).join('<br>') || '<span class="none">—</span>'}</td><td class="c">${ss.length || '<span class="none">—</span>'}</td><td class="c">${rs.length || '<span class="none">—</span>'}</td><td class="nowrap">${dataRoles(d).map(roleName).map(esc).join('、')}</td><td class="code">${esc(d.id)}</td></tr>`; };
const markWord = x => x.mark === 'ai' ? 'AI 推論的' : x.mark === 'dec' ? '你決定的' : '';
// AI 加的資料、欄位、頁不各自推論：它跟著那個功能，功能走過就是你已確認。原型上有的（src）不標
// 東西身上的標記：帳本有它那一列就用那一列的狀態，點了跳到帳本那一列
const objChip = (x, story, code) => { if (!x || !x.mark || x.mark === 'src') return ''; const r = code ? INF.find(i => i.code === code) : null; let k; if (r) k = r.state; else if (x.mark === 'dec') k = 'ok'; else { const st = byId(J.stories, x.story || story || ''); k = st && st.checked ? 'ok' : 'ai'; } const chip = `<span class="qst st-${k}">${STATE[k]}</span>`; return code ? `<a class="lnk" href="#/infer/${esc(code)}">${chip}</a>` : chip; };
// 回答鈕：鈕上的字、寫給 AI 的話、要不要寫一句
const btn = (label, say, need) => `<button type="button" class="ib${need ? '' : ' pri'}" data-ans="${esc(say)}"${need ? ' data-need="1"' : ''}>${label}</button>`;
// 每一項自己能答：工程做法正確／換做法；AI 自主推論的業務邏輯照你的／先不決定／我要改（選另一個做法在對話框裡，看到內容才按）；AI 有據推論的正確／我要改；你已確認的要改
const rowBtns = r => r.num ? btn('定數字', '這個數字我定：', 1)
  : r.eng ? btn('正確', '正確。') + btn('換做法', '這個工程決定我要換做法：', 1)
  : r.state === 'ask' ? btn('照你的', '照你的。') + (r.defer ? '' : btn('先不決定', '先不決定，照你的建議先做。')) + btn('我要改', '我要改成：', 1)
  : r.state === 'ai' ? btn('正確', '正確。') + btn('我要改', '我要改成：', 1)
  : btn('要改', '這一條我要改成：', 1);
const aboutRule = (d, k) => J.principles.find(p => p.about === k && p.data === d.id);
const aboutChip = (d, k) => { const p = aboutRule(d, k); return p ? `<a class="lnk" href="#/infer/${esc(p.id)}">${ruleChip(p.id)}</a>` : ''; };
const dataDialog = d => { const pg = pagesOfData(d), par = parentOf(d), kids = J.data.filter(x => parentOf(x) === d), rs = prinOfData(d), ss = dataStories(d), outs = refsOf(d), ins = refdBy(d), vs = verOf(d.id), first = pg.find(p => p.kind !== 'widget');
  return `<template id="dlg-${esc(d.id)}" data-head="資料：${esc(d.name)}（${esc(d.id)}）">
<h2 class="ds">${esc(d.name)}</h2>
<dl class="dmeta"><dt>哪一種</dt><dd>${DCLASS_NAME[DCLASS[d.id]]}${isMarked(d) ? objChip(d, '', d.id) : ''}</dd>${par ? `<dt>從屬於</dt><dd><a class="lnk" href="#/data/${esc(par.id)}">${esc(par.name)}</a></dd>` : ''}<dt>誰用</dt><dd>${dataRoles(d).map(roleName).map(esc).join('、')}</dd>${d.mark && d.mark !== 'src' && d.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(d))}</dd>` : ''}${kids.length ? `<dt>底下的</dt><dd>${kids.map(k => `<a class="lnk" href="#/data/${esc(k.id)}">${esc(k.name)}</a>`).join('、')}</dd>` : ''}</dl>
${dSec('欄位', fieldTable(d))}
${(d.states || []).length ? dSec('狀態怎麼轉', transTable(d) || `<p class="dim">${d.states.map(o => esc(o.text)).join(' → ')}；還沒有按鈕讓它轉</p>`) : ''}
${outs.length || ins.length ? dSec('關係', `<ul class="dlist">${outs.map(r => `<li>${r.part ? '從屬於' : '引用'} <a class="lnk" href="#/data/${esc(r.to)}">${esc(dataById(r.to).name)}</a>：${esc(r.text || '')}</li>`).join('')}${ins.map(({ x, r }) => `<li><a class="lnk" href="#/data/${esc(x.id)}">${esc(x.name)}</a> ${r.part ? '從屬於它' : '引用它'}：${esc(r.text || '')}</li>`).join('')}</ul>`) : ''}
${pg.length ? dSec('頁面', `<ul class="dlist">${pg.map(p => `<li><a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a><span class="dim2">${KIND[p.kind]}${p.kind === 'widget' && (p.used_by || []).length ? `，${p.used_by.map(u => esc((pageById(u) || {}).name || u)).join('、')}用` : ''}</span></li>`).join('')}</ul>`) : ''}
${ss.length ? dSec('功能', `<ul class="dlist">${ss.map(st => `<li>${fnChip(st)}<a class="lnk" href="#/infer/${esc(st.id)}">${esc(storyShort(st))}</a><span class="dim2">${esc(storyText(st))}</span></li>`).join('')}</ul>`) : ''}
${rs.length ? dSec('規則', `<ul class="dlist">${rs.map(p => `<li>${ruleChip(p.id)}<a class="lnk" href="#/infer/${esc(p.id)}">${esc(p.text)}</a><small class="dim2">${kindLabel(p)}</small></li>`).join('')}</ul>`) : ''}
${vs.length ? dSec('演變', verTable(vs)) : ''}
<div class="dft"><code>${esc(d.id)}</code>${PROTO && first && !pageBuilt(first) ? `<a class="lnk" href="${PROTO}#${esc(first.id)}" target="_blank" rel="noopener">看原型</a>` : ''}</div>
</template>`; };
// ── 頁面：一列一頁；按鈕、互動元件、功能在對話框裡 ──
const protoLink = p => pageBuilt(p) ? '<span class="built">已實作</span>' : PROTO ? `<a class="proto" href="${PROTO}#${esc(p.id)}" target="_blank" rel="noopener">看原型</a>` : '';
const widgetsOf = p => J.pages.filter(w => w.kind === 'widget' && (w.used_by || []).includes(p.id));
const actsOf = p => (p.actions || []).map(a => typeof a === 'object' ? a : { label: a });
const pageStories = p => ST.filter(st => (st.pages || []).includes(p.id));
const pageRow = p => { const d = dataById(p.data), acts = actsOf(p), ws = widgetsOf(p), ss = pageStories(p);
  return `<tr class="orow" id="page-${esc(p.id)}" data-code="${esc(p.id)}"><td class="key">${esc(p.name)}${objChip(p, '', p.id)}</td><td class="nowrap">${KIND[p.kind]}</td><td class="nowrap"><a class="lnk" href="#/data/${esc(p.data)}">${esc(d.name)}</a></td><td>${acts.map(a => esc(a.label)).join('、') || '<span class="none">—</span>'}</td><td class="nowrap">${ws.map(w => `<a class="lnk" href="#/page/${esc(w.id)}">${esc(w.name)}</a>`).join('<br>') || '<span class="none">—</span>'}</td><td class="nowrap">${ss.map(st => `<a class="lnk" href="#/story/${esc(st.id)}">${esc(st.name || storyShort(st))}</a>`).join('<br>') || '<span class="none">—</span>'}</td><td class="nowrap">${protoLink(p)}</td><td class="code">${esc(p.id)}</td></tr>`; };
const pageDialog = p => { const d = dataById(p.data), acts = actsOf(p), ws = widgetsOf(p), ss = pageStories(p), vs = verOf(p.id), roles = p.roles || dataRoles(d);
  const stName = (did, id) => { const x = dataById(did); const o = x && (x.states || []).find(o => o.id === id); return o ? o.text : id; };
  return `<template id="dlg-${esc(p.id)}" data-head="頁面：${esc(p.name)}（${esc(p.id)}）">
<h2 class="ds">${esc(p.name)}</h2>
<dl class="dmeta"><dt>頁型</dt><dd>${KIND[p.kind]}${pageBuilt(p) ? '<span class="chip">已實作</span>' : ''}${isMarked(p) ? objChip(p, '', p.id) : ''}</dd><dt>資料</dt><dd><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a></dd><dt>誰看得到</dt><dd>${roles.map(roleName).map(esc).join('、')}${Object.keys(p.scope || {}).length ? `<small class="dim2">${Object.entries(p.scope).map(([r, sc]) => `${esc(roleName(r))}${esc(sc)}`).join('；')}</small>` : ''}</dd>${p.kind === 'widget' && (p.used_by || []).length ? `<dt>用在</dt><dd>${p.used_by.map(u => `<a class="lnk" href="#/page/${esc(u)}">${esc((pageById(u) || {}).name || u)}</a>`).join('、')}</dd>` : ''}${p.mark && p.mark !== 'src' && p.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(p))}</dd>` : ''}</dl>
${acts.length ? dSec('按鈕', `<table class="dtbl"><colgroup><col><col class="c-who"><col class="c-pg2"><col><col></colgroup><thead><tr><th>按什麼</th><th>誰能按</th><th>開什麼</th><th>狀態變成</th><th>進了之後</th></tr></thead><tbody>${acts.map(a => `<tr><td>${a.id && (a.turns || []).length ? objChip(a, a.story, a.id) : ''}${esc(a.label)}</td><td>${(a.roles || roles).map(roleName).map(esc).join('、')}</td><td>${a.opens ? `<a class="lnk" href="#/page/${esc(a.opens)}">${esc((pageById(a.opens) || {}).name || a.opens)}</a>` : ''}</td><td>${(a.turns || []).map(t => `${t.data && t.data !== p.data ? esc(dataById(t.data).name) + '：' : ''}${t.from ? esc(stName(t.data || p.data, t.from)) + ' → ' : ''}<b>${esc(stName(t.data || p.data, t.to))}</b>`).join('<br>')}</td><td>${(a.turns || []).map(t => t.lock ? esc(t.lock) : '').filter(Boolean).join('<br>')}</td></tr>`).join('')}</tbody></table>`) : ''}
${ws.length ? dSec('互動元件', `<ul class="dlist">${ws.map(w => `<li><a class="lnk" href="#/page/${esc(w.id)}">${esc(w.name)}</a>${protoLink(w)}</li>`).join('')}</ul>`) : ''}
${ss.length ? dSec('功能', `<ul class="dlist">${ss.map(st => `<li>${fnChip(st)}<a class="lnk" href="#/infer/${esc(st.id)}">${esc(storyShort(st))}</a><span class="dim2">${esc(storyText(st))}</span></li>`).join('')}</ul>`) : ''}
${vs.length ? dSec('演變', verTable(vs)) : ''}
<div class="dft"><code>${esc(p.id)}</code>${protoLink(p)}</div>
</template>`; };
// ── 模組頁：系統的目的＋有哪幾個模組、誰用、各管哪些資料和頁（全是從別的地方帶來的，不另寫）──
// 誰驗的：AI 驗的＝原則在程式裡有同名測試（rule_x → test_rule_x）；你驗的＝人實際走過那個功能（功能的 checked，寫日期）
const guardOf = p => TEST_NAMES && TEST_NAMES.has(`test_${p.id}`) ? `test_${p.id}` : null;
// 一頁做出來了沒：頁自己標 built，或它的資料整種標 built
const pageBuilt = p => { const d = (J.data || []).find(x => x.id === p.data); return !!(p.built || (d && d.built)); };
// 一種資料做出來了沒：整種標 built，或它的列表頁、詳細頁都做出來了（互動元件可以晚點做）
const dataBuilt = d => !!d.built || (() => { const ps = (J.pages || []).filter(p => p.data === d.id && p.kind !== 'widget'); return ps.length > 0 && ps.every(p => p.built); })();
// 兩個標籤沒寫的，當成「沒把握」「重」：寧可排到前面讓人看到
const isUnsure = x => x.sure !== '有把握', isHeavy = x => x.weight !== '輕', isDeferTag = x => /^先不決定/.test(String(x.tag || ''));
// ── 功能（story）：人的主要抽象層。一句話：誰、做什麼、為了什麼。AI 把它落成資料、頁面、規則 ──
const HAS_ST = J.stories.length > 0;
const roleName = id => id === 'system' ? '系統' : ((byId(J.roles, id) || {}).name || id);
const storyText = st => roleName(st.role) + st.text;
const storyShort = st => st.name ? `${st.n}　${st.name}` : `功能 ${st.n}`;
const storyPages = st => (st.pages || []).map(pageById).filter(Boolean);
const storyBuilt = st => { const ps = storyPages(st).filter(p => p.kind !== 'widget'); return ps.length > 0 && ps.every(pageBuilt); };
const storyState = st => st.checked ? ['done', '你驗過' + (st.checked === true ? '' : ' ' + st.checked)] : storyBuilt(st) ? ['built', '做出來了'] : ['todo', '還沒做'];
// 功能的狀態 chip：全站只有推論管理那三種（在推論管理的模型算好後才用得到）
const ruleChip = id => { const r = INF.find(x => x.code === id); return r ? `<span class="qst st-${r.state}">${STATE[r.state]}</span>` : ''; };
const fnState = st => { if (st.checked) return 'ok'; const ks = INF.filter(r => r.st === st && r.ans).map(r => r.state); return ks.includes('ask') ? 'ask' : ks.includes('ai') ? 'ai' : 'ok'; };
// 功能沒有自己的狀態：它旁邊只寫還有幾項 AI 自主推論（底下的項目各自有狀態）
const fnChip = st => { const n = INF.filter(r => r.st === st && r.ans && r.state === 'ask').length; return n ? `<small class="fnask">${STATE.ask} ${n}</small>` : ''; };
const storyRules = st => J.principles.filter(p => p.story === st.id);
const storyOf = x => x && x.story ? byId(J.stories, x.story) : null;
// 顯示的順序：先照模組，同一個模組裡同一個人做的排在一起；編號照這個順序，給人指著講用
const roleIdx = id => { const i = J.roles.findIndex(r => r.id === id); return i < 0 ? 999 : i; };
// 功能屬於哪種資料：自己寫了 data 就照寫的；沒寫就看它用到的第一個列表頁或詳細頁管哪種資料
const storyData = st => dataById(st.data) || (() => { const ps = storyPages(st), p = ps.find(x => x.kind !== 'widget') || ps[0]; return (p && dataById(p.data)) || J.data[0]; })();
// 功能的順序（也是編號）：照系統總覽，資料照輕重排；同一種資料先建立和修改，再動作（會改狀態或只產生紀錄的）
const isActStory = st => bizActs().some(({ a }) => a.story === st.id && ((a.turns || []).some(t => t.from && t.from !== t.to) || ((a.makes || []).length && !(a.turns || []).some(t => !t.from))));
const ST = J.stories.map((st, i) => ({ st, i })).sort((a, b) => (DATA_ORDER.indexOf(storyData(a.st)) - DATA_ORDER.indexOf(storyData(b.st))) || ((isActStory(a.st) ? 1 : 0) - (isActStory(b.st) ? 1 : 0)) || (roleIdx(a.st.role) - roleIdx(b.st.role)) || (a.i - b.i)).map(x => x.st);
ST.forEach((st, i) => { st.n = i + 1; });

// ── AI 推論的：人讀的每一張卡都是一句話（一條功能或一條原則）。
//    功能帶出來的資料、欄位、頁面不各自成卡，掛在那條功能底下（cons）。沒有功能清單的舊資料，照舊每項一張卡 ──
const fieldSay = (d, c) => { const opts = (c.options || []).map(o => typeof o === 'object' ? o.text : o); const t = c.ref ? byId(J.data, c.ref) : null;
  return `${d.name}的資料要記「${c.text}」` + (opts.length ? `，分成：${opts.join('、')}` : t ? `，從${t.name}裡選` : ''); };
const whyOf = c => String(c.tag || '').replace(/^(AI 推的[，,]?\s*待確認|先不決定)[：:]?\s*/, '');
// alt：沒把握、而且有另一個也合理的做法時才寫。{ text: 另一個做法, effect: 選它會怎樣 }；舊的字串寫法整段當後果
const altOf = c => !c.alt ? null : typeof c.alt === 'string' ? { text: '', effect: c.alt } : { text: c.alt.text || '', effect: c.alt.effect || '' };
const todoRows = [], todoNums = [], cons = {};
const tRow = (x, o) => ({ ...o, obj: x, st: o.st || storyOf(x), why: whyOf(x), alt: altOf(x), defer: isDeferTag(x), unsure: isUnsure(x), heavy: isHeavy(x) });
const side = (x, o, story) => { if (!HAS_ST) return todoRows.push(tRow(x, o)); const k = story || ''; (cons[k] = cons[k] || []).push({ text: o.name, href: o.href, obj: x, story: k }); };
J.stories.forEach(st => { if (st.mark === 'ai') todoRows.push(tRow(st, { st, top: true, where: '功能', say: '要有這個功能', name: storyText(st), href: `#/story/story-${st.id}`, code: st.id })); });
J.data.forEach(d => {
  if (d.mark === 'ai') side(d, { d, where: '資料', name: `系統要管「${d.name}」這種資料`, href: `#/data/d-row-${d.id}`, code: d.id }, d.story);
  d.fields.forEach(f => { const c = cell(f); const href = `#/data/d-row-${d.id}`, code = c.id ? `${d.id}.${c.id}` : d.id;
    if (c.mark === 'ai') side(c, { d, where: '資料', name: fieldSay(d, c), href, code }, c.story || d.story); }); });
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null; todoNums.push({ d, where: '數值', name: x.text, href: d ? `#/data/d-row-${d.id}` : '#/mod', code: x.id, num: true }); });
J.pages.forEach(p => { if (p.mark === 'ai') side(p, { d: byId(J.data, p.data), where: '頁面', name: `要有「${p.name}」這一頁`, href: `#/page/page-${p.id}`, code: p.id }, p.story); });
// 決定紀錄：人決定的（dec）和 AI 定的工程決定（eng）都用同四格：遇到什麼情況、選了什麼、沒選什麼、為什麼。收起來，點開才看，不佔地圖
const WHY_LABEL = { situation: '遇到什麼情況', chose: '選了', alt: '沒選', reason: '為什麼' };
const whyHtml = x => x.why && typeof x.why === 'object' ? `<details class="why"><summary>來龍去脈</summary><dl>${Object.keys(WHY_LABEL).map(k => `<dt>${WHY_LABEL[k]}</dt><dd>${esc(x.why[k] || '')}</dd>`).join('')}</dl></details>` : '';
const kpHtml = x => x.kp ? `<span class="kp">${esc(x.kp)}</span>` : '';
const doneRows = [];
J.stories.forEach(st => { if (st.mark === 'dec') doneRows.push({ st, top: true, where: '功能', say: '要有這個功能', name: storyText(st), href: `#/story/story-${st.id}`, code: st.id, why: String(st.tag || ''), rec: st, dec: true }); });
J.principles.forEach(p => { if (p.mark === 'dec') doneRows.push({ st: storyOf(p), d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id, why: String(p.tag || ''), rec: p, dec: true }); });
// 工程決定：AI 先做、標出來，人去看、去驗、去記
const ENG = J.principles.filter(p => p.mark === 'eng');
J.principles.forEach(p => { if (p.mark === 'ai') todoRows.push(tRow(p, { d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id })); });
// 排法：有功能清單就照功能的順序，功能本身排在它的原則前面；沒有就照資料的順序（還沒做的排前面）
const urgency = r => { const i = r.d ? J.data.indexOf(r.d) : 999; return (r.d && dataBuilt(r.d) ? 1000 : 0) + i; };
const stIdx = r => r.st ? ST.indexOf(r.st) : 999;
const byUrgency = HAS_ST ? (a, b) => (stIdx(a) - stIdx(b)) || ((b.top ? 1 : 0) - (a.top ? 1 : 0)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0)) : (a, b) => urgency(a) - urgency(b);
let todoSecs;
{ const live = todoRows.filter(r => !r.defer), defer = todoRows.filter(r => r.defer);
  const first = live.filter(r => r.heavy && r.unsure).sort(byUrgency);
  const rest = HAS_ST ? live.filter(r => !(r.heavy && r.unsure)).sort(byUrgency) : [...live.filter(r => r.heavy && !r.unsure).sort(byUrgency), ...live.filter(r => !r.heavy).sort((a, b) => (b.unsure - a.unsure) || byUrgency(a, b))];
  defer.forEach(r => { r.chip = '你說先不決定'; });
  todoSecs = [
    { key: 'todo', title: '請你確認', ask: '這一頁拿來問：這一項為什麼這樣推論？另一個做法會怎樣？', note: '影響很大、AI 又拿不定主意的推論，和它不編的數字。實作前它會在對話裡問你。', hint: '想先回：按那一項的「複製」，貼給 AI，接著說「照你的」或你要怎麼改。', items: [...first, ...todoNums.slice().sort((a, b) => urgency(a) - urgency(b))] },
    { key: 'todo-rest', title: '照 AI 的推論做', ask: '這一頁不用讀完。用到覺得不對再來找那一條，按「複製」拿去問。', note: 'AI 照它推論的做，不先問你。', hint: '覺得哪一項不對：按「複製」，貼給 AI，接著說要怎麼改。', items: [...rest, ...defer.sort(byUrgency)] },
    { key: 'todo-done', title: '你決定的', ask: '這一頁拿來問：這一條當初為什麼這樣決定？點「來龍去脈」先看。', note: '你決定過的，每一條留著來龍去脈。你確定的越多，系統越穩。', hint: '想改：按「複製」，貼給 AI，接著說要怎麼改。', items: doneRows.sort(byUrgency) },
  ];
  // 推論的編號跟著功能走：功能 3 的第 2 項是「3-2」。三頁連著算，一項從「請你確認」搬到「你決定的」編號不變的機會比較大
  const cnt = {}; todoSecs.forEach(sec => sec.items.forEach(r => { const k = r.num ? '數值' : r.st ? String(r.st.n) : '其他'; cnt[k] = (cnt[k] || 0) + 1; r.no = `${k}-${cnt[k]}`; })); }
const todoMust = todoSecs[0].items.filter(r => !r.num).length;
// ── 三種狀態（2026-10-08 使用者定名）：
//   AI 自主推論：沒有你的話可依據，AI 自己做主的。沒把握的推論（你沒提、AI 用常識補的，或兩個做法都說得通）、工程決定、它不編的數值。
//     業務邏輯一律問人，影響大的先問；工程決定不問，人看一遍說正確或換做法；人說「先做」就照它的做
//   AI 有據推論：從你講過的話、原型上看得到的直接推出來（sure＝有把握）。功能做出來，人照驗收做一次
//   你已確認：人講的、人決定的、人走過那個功能之後上面 AI 推的（寫回時 ai → dec）
//   狀態不存 json，從 mark、sure、功能的 checked 算出來。影響大小只管順序，不管要不要問 ──
const STATE = { ask: 'AI 自主推論', ai: 'AI 有據推論', ok: '你已確認' };
const ORIGIN = { src: '你講的', dec: '你決定的', tried: '你試過的' };
const INF = [];
// 狀態：數值一律 AI 自主推論；你講的、你決定的＝你已確認；AI 推的、AI 定的，它的功能人走過＝你已確認；工程決定和沒把握的＝AI 自主推論，其餘 AI 有據推論
// 功能、原則沒寫 sure 就當沒把握（skill 定的）；資料、欄位、頁、按鈕是跟著功能的東西，寫了「沒把握」才算
const SENT = ['功能', '業務邏輯', '工程做法', '權限'];
// 資料、欄位、頁是功能的連帶物：有標記、看得到為什麼這樣推，但不單獨答、不算進數字；那個功能驗收正確時一起變你已確認
const OBJ_KINDS = ['資料', '欄位', '頁'];
const unsureOf = (x, kind) => SENT.includes(kind) ? isUnsure(x) : OBJ_KINDS.includes(kind) ? false : x.sure === '沒把握';
const stateOf = (x, st, num, kind) => num ? 'ask' : (!x.mark || x.mark === 'src' || x.mark === 'dec') ? 'ok' : (st && st.checked) ? 'ok' : x.mark === 'eng' || (x.mark === 'ai' && unsureOf(x, kind)) ? 'ask' : 'ai';
const originOf = x => (!x.mark || x.mark === 'src') ? 'src' : x.mark === 'dec' ? 'dec' : 'tried';
const KIND_ORD = ['功能', '資料', '欄位', '頁', '頁面動作', '權限', '業務邏輯', '工程做法', '數值'];
// 一列：kind（哪一種東西）、d（哪種資料底下）、st（哪個功能的路徑）、name（東西的名字）、text（AI 怎麼推／人怎麼講）、code、href（它在系統架構上的位置）
const pushInf = (x, o) => { const st = o.st !== undefined ? o.st : storyOf(x); const state = stateOf(x, st, o.num, o.kind);
  INF.push({ ...o, obj: x, st, state, ans: !OBJ_KINDS.includes(o.kind), origin: state === 'ok' ? originOf(x) : null, eng: x.mark === 'eng', heavy: isHeavy(x), unsure: unsureOf(x, o.kind), why: o.num ? x.text : whyOf(x), alt: altOf(x), defer: isDeferTag(x), guard: ['業務邏輯', '工程做法', '權限', '動作'].includes(o.kind) ? guardOf(x) : null, example: x.example }); };
const isMarked = x => x && typeof x === 'object' && x.mark && x.mark !== 'src';
J.stories.forEach(st => { if (isMarked(st)) pushInf(st, { kind: '功能', st, d: storyData(st), name: st.name || '', text: storyText(st), code: st.id, href: '#/story' }); });
J.data.forEach(d => {
  if (isMarked(d)) pushInf(d, { kind: '資料', d, name: d.name, text: `要管「${d.name}」這種資料`, code: d.id, href: `#/data/${d.id}` });
  d.fields.forEach(f => { const c = cell(f); if (isMarked(c) && c.id) pushInf(c, { kind: '欄位', d, st: storyOf(c) || storyOf(d), name: c.text, text: fieldSay(d, c), code: `${d.id}.${c.id}`, href: `#/data/${d.id}` }); }); });
J.pages.forEach(p => { const d = dataById(p.data);
  if (isMarked(p)) pushInf(p, { kind: '頁', d, name: p.name, text: `要有「${p.name}」這一頁`, code: p.id, href: `#/page/${p.id}` });
  (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.id || !((a.turns || []).length || (a.makes || []).length)) return;
    const stName = (did, id) => { const x = dataById(did); const o = x && (x.states || []).find(o => o.id === id); return o ? o.text : id || ''; };
    const text = [...(a.turns || []).map(t => { const did = t.data || p.data, dn = did === p.data ? '' : dataById(did).name; return `${dn}${t.from ? stName(did, t.from) : '（新的）'}→${stName(did, t.to)}${t.lock ? `，之後${t.lock}` : ''}`; }), ...(a.makes || []).map(x => `記一筆${dataById(x).name}`)].join('；');
    pushInf(a, { kind: '頁面動作', d, st: byId(J.stories, a.story || ''), name: a.label, text: `按「${a.label}」：${text}`, code: a.id, href: `#/page/${p.id}` }); }); });
J.principles.forEach(p => pushInf(p, { kind: ruleKind(p), d: p.data ? byId(J.data, p.data) : null, name: '', text: p.text, code: p.id, href: p.data ? `#/data/${p.data}` : '#/mod' }));
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null, st = J.stories.find(s => J.principles.some(p => p.story === s.id && p.data === x.data)) || null;
  pushInf(x, { kind: '數值', st, d, name: '', text: x.text, code: x.id, href: d ? `#/data/${d.id}` : '#/mod', num: true }); });
// 照功能分段（功能是人的概念層），段裡 AI 自主推論的在前，再照東西的種類；沒掛功能的最後一段「整套系統」。編號「功能序-項」
const STATE_ORD = { ask: 0, ai: 1, ok: 2 };
const INF_BY_ST = [...ST, null].map(st => ({ st, rows: INF.filter(r => (r.st || null) === st).sort((a, b) => (STATE_ORD[a.state] - STATE_ORD[b.state]) || (KIND_ORD.indexOf(a.kind) - KIND_ORD.indexOf(b.kind)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0))) })).filter(g => g.st || g.rows.length);
const INF_ORDER = INF_BY_ST.flatMap(g => g.rows).filter(r => r.ans); INF_ORDER.forEach((r, i) => { r.no = String(i + 1); });
const nState = k => INF.filter(r => r.ans && r.state === k).length;
// 最需要人看的是 AI 自主推論：側欄和首頁的數字就是它
const WAITF = nState('ask');
const CERT = { ok: nState('ok'), ai: nState('ai'), ask: nState('ask') };
const fnBuilt = ST.filter(st => storyBuilt(st) && !st.checked);
const nOrigin = k => INF.filter(r => r.ans && r.state === 'ok' && r.origin === k).length;
const certBar = () => { const total = CERT.ok + CERT.ai + CERT.ask || 1;
  return `<div class="cert"><div class="certh"><b>你已確認 ${CERT.ok} 項</b><span>（${Math.round(CERT.ok / total * 100)}%）</span></div>
<div class="bar">${[['ok', CERT.ok], ['ai', CERT.ai], ['ask', CERT.ask]].map(([k, n]) => n ? `<i class="b-${k}" style="flex:${n}" title="${STATE[k]} ${n} 項"></i>` : '').join('')}</div>
<div class="lg">${[['ok'], ['ai'], ['ask']].map(([k]) => `<span><i class="b-${k}"></i>${STATE[k]}<b>${CERT[k]}</b>${k === 'ok' && CERT.ok ? `<small class="dim2">${['src', 'dec', 'tried'].map(o => `${ORIGIN[o]} ${nOrigin(o)}`).join('・')}</small>` : ''}</span>`).join('')}</div>
<p class="certn">${WAITF ? `AI 自主推論 ${WAITF} 項，請你看過。` : '沒有 AI 自主推論的。'}<a class="lnk" href="#/infer">到功能頁</a></p></div>`; };
// ── 首頁＝系統總覽：接手的人先讀這一頁。幫誰做什麼、要解決什麼事、一定不能錯；主要資料各經過哪些動作（每個動作連到它的功能）；被選來用的；過程中產生的 ──
const coreRules = J.principles.filter(p => p.core);
const fnLi = (st, note) => `<li><i class="sn">${st.n}</i><a class="lnk" href="#/infer/${esc(st.id)}">${esc(st.name || st.text)}</a><small class="dim2">${esc(roleName(st.role))}${note ? '・' + esc(note) : ''}</small>${fnChip(st)}</li>`;
// 一個功能動到哪些資料：它的動作改的狀態、產生的資料
const fnTouches = st => { const r = new Set(); bizActs().filter(({ a }) => a.story === st.id).forEach(({ a, p }) => { (a.turns || []).forEach(t => r.add(t.data || p.data)); (a.makes || []).forEach(x => r.add(x)); }); return r; };
const kidsOf = d => J.data.filter(x => parentOf(x) === d);
const lifeCard = d => { const own = ST.filter(st => storyData(st) === d), cross = ST.filter(st => storyData(st) !== d && fnTouches(st).has(d.id)), kids = kidsOf(d);
  return `<div class="life"><h4><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>${kids.length ? `<small class="dim2">＋${kids.map(k => esc(k.name)).join('、')}</small>` : ''}${(d.states || []).length ? `<span class="lifest">${d.states.map(o => esc(o.text)).join(' → ')}</span>` : ''}</h4>
${d.life ? `<p>${esc(d.life)}</p>` : ''}<ul class="lifefn">${own.map(st => fnLi(st)).join('')}${cross.map(st => fnLi(st, '從' + storyData(st).name + '帶過來')).join('')}</ul></div>`; };
const byClass = k => MAIN.filter(d => DCLASS[d.id] === k);
const sideLi = d => { const ss = ST.filter(st => storyData(st) === d), by = DCLASS[d.id] === 'made' ? ST.filter(st => storyData(st) !== d && fnTouches(st).has(d.id)) : [];
  return `<li><a class="lnk" href="#/data/${esc(d.id)}"><b>${esc(d.name)}</b></a>${kidsOf(d).length ? `<small class="dim2">＋${kidsOf(d).map(k => esc(k.name)).join('、')}</small>` : ''}${by.length ? `<small class="dim2">由${by.map(st => '「' + esc(st.name || st.text) + '」').join('、')}產生${(J.pages || []).some(p => p.data === d.id && actsOf(p).some(a => (a.makes || []).includes(d.id))) ? '，也能手動重算' : ''}</small>` : ''}<ul class="lifefn">${ss.map(st => fnLi(st)).join('')}</ul></li>`; };
const modView = `<section class="view" data-view="mod" data-title="系統總覽" data-sub="">
<div class="card ov">
${J.system.purpose ? `<p class="ovp">${esc(J.system.purpose)}</p>` : ''}
<dl class="ovd">
${J.system.problem ? `<dt>要解決的事</dt><dd>${esc(J.system.problem)}</dd>` : ''}
${HAS_ST ? '' : `<dt>誰在用</dt><dd>${J.roles.map(r => { const ds = MAIN.filter(d => dataRoles(d).includes(r.id)).map(d => d.name); return `<b>${esc(r.name)}</b>${ds.length ? '：' + esc(ds.join('、')) : ''}`; }).join('<br>')}</dd>`}
${(J.system.musts || []).length ? `<dt>一定不能錯</dt><dd class="musts">${J.system.musts.map(m => `<div class="must"><b>${esc(m.text)}</b>${(m.rules || []).length ? `<ul>${m.rules.map(id => { const p = byId(J.principles, id); return p ? `<li>${ruleChip(id)}<a class="lnk" href="#/infer/${esc(id)}">${esc(p.text)}</a></li>` : ''; }).join('')}</ul>` : ''}</div>`).join('')}</dd>` : coreRules.length ? `<dt>一定不能錯</dt><dd>${coreRules.map(p => `<a class="lnk" href="#/rule/rule-${esc(p.id)}">${esc(p.text)}</a>`).join('<br>')}</dd>` : ''}
</dl></div>
<div class="card ov"><h3 class="ovh">主要資料<small>業務邏輯在這裡，功能大多掛在它們身上</small></h3>${byClass('main').map(lifeCard).join('') || '<p class="dim">還沒有主要資料：沒有哪個按鈕會改狀態。</p>'}</div>
<div class="card ov"><div class="side2"><div><h3 class="ovh">被選來用的<small>只有維護</small></h3><ul class="sidel">${byClass('pick').map(sideLi).join('') || '<li class="none">—</li>'}</ul></div>
<div><h3 class="ovh">過程中產生的<small>某個動作帶出來的</small></h3><ul class="sidel">${byClass('made').map(sideLi).join('') || '<li class="none">—</li>'}</ul></div></div></div>
<div class="card ov"><h3 class="ovh">確認到哪<small><a class="lnk" href="#/infer">到功能頁</a></small></h3>
${certBar()}</div>
</section>
`;

const pgHref = p => `#/page/${p.id}`;
const stRoles = [...new Set(ST.map(st => st.role))];
// 功能頁的兩個下拉：先「資料」再「誰」，跟表格分段的層次一樣（2026-10-08 使用者定）
const stDatas = DATA_ORDER.filter(d => ST.some(st => storyData(st) === d));
const selBox = (id, label, opts) => `<div class="sel" id="${id}"><button type="button" class="selbtn"><span class="lbl">${esc(label)}</span><b class="seltxt">全部</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden>${opts.map(([v, t], k) => `<a data-v="${esc(v)}"${k ? '' : ' class="on"'}>${esc(t)}</a>`).join('')}</div></div>`;

// ── 關係頁：一個模組一張資料關係圖（這個模組的資料＋它引用到的別模組資料）。
//    線各走各的軌道：出口、入口高度錯開；欄與欄之間每條線一條直軌；跨欄的線走圖上方的通道。線會交叉，不會重疊。
function relMapAll() {
  const own = J.data.slice();
  if (!own.length) return '';
  const ghosts = [];
  for (const d of own) for (const r of (d.refs || [])) { const t = byId(J.data, r.to); if (t && !own.includes(t) && !ghosts.includes(t)) ghosts.push(t); }
  const N = {}; own.forEach(d => N[d.id] = { d, ghost: false }); ghosts.forEach(d => N[d.id] = { d, ghost: true });
  const edges = [];
  for (const d of own) for (const r of (d.refs || [])) if (N[r.to] && r.to !== d.id) edges.push({ from: d.id, to: r.to, text: r.text, part: !!r.part && !N[r.to].ghost });
  const small = edges.length <= 8;
  const W = 220, LH = 18, HEAD = 32, PAD = 10;
  const hOf = id => N[id].ghost ? HEAD + 8 : HEAD + PAD + Math.max(N[id].d.fields.length, 1) * LH;
  // 欄：別模組的在最左；自己的照引用深度往右；從屬的跟母資料同欄
  const parentOf = {}; edges.forEach(e => { if (e.part && !parentOf[e.from]) parentOf[e.from] = e.to; });
  const dep = {}, vis = new Set();
  const depth = id => {
    if (dep[id] != null) return dep[id];
    if (N[id].ghost) return (dep[id] = 0);
    if (vis.has(id)) return 1;
    vis.add(id);
    const outs = edges.filter(e => e.from === id && !e.part);
    let v = outs.length ? 1 + Math.max(...outs.map(e => depth(e.to))) : (ghosts.length ? 1 : 0);
    if (parentOf[id]) v = Math.max(v, depth(parentOf[id]));
    vis.delete(id); return (dep[id] = v);
  };
  Object.keys(N).forEach(depth);
  Object.keys(parentOf).forEach(id => { dep[id] = dep[parentOf[id]]; });
  const ncol = Math.max(...Object.values(dep)) + 1;
  const cols = Array.from({ length: ncol }, () => []);
  // 每欄排序：照它引用的對象在左欄的位置平均（重心法），子資料緊跟母資料
  const order = {};
  for (let c = 0; c < ncol; c++) {
    const ids = Object.keys(N).filter(id => dep[id] === c && !(parentOf[id] && dep[parentOf[id]] === c));
    const bc = id => { const t = edges.filter(e => e.from === id && order[e.to] != null).map(e => order[e.to]); return t.length ? t.reduce((x, y) => x + y, 0) / t.length : 1e6 + ids.indexOf(id); };
    ids.sort((x, y) => bc(x) - bc(y));
    const out = [];
    const push = id => { out.push(id); Object.keys(parentOf).filter(k => parentOf[k] === id && dep[k] === c).forEach(push); };
    ids.forEach(push);
    out.forEach((id, i) => order[id] = i + c * 1000);
    cols[c] = out;
  }
  const col = id => dep[id];
  // 路線種類與每個縫的軌道數（縫 g 在第 g-1 欄與第 g 欄之間；縫 0 在最左）
  edges.forEach(e => {
    if (e.part && col(e.from) === col(e.to)) { e.kind = 'part'; e.gaps = [col(e.to)]; }
    else if (col(e.from) === col(e.to) + 1) { e.kind = 'adj'; e.gaps = [col(e.from)]; }
    else { e.kind = 'long'; e.gaps = [col(e.from), col(e.to) + 1]; }
  });
  const gapTracks = {}; edges.forEach(e => e.gaps.forEach(g => (gapTracks[g] = gapTracks[g] || []).push(e)));
  const TR = 12, BASE = small ? 300 : 90;
  const gapW = g => BASE + (gapTracks[g] || []).length * TR;
  const colX = []; let x = gapW(0);
  for (let c = 0; c < ncol; c++) { colX[c] = x; x += W + gapW(c + 1); }
  const longs = edges.filter(e => e.kind === 'long');
  const TOP = 30 + longs.length * 10;
  const RG = small ? 60 : 26;
  const box = {};
  let VH = 0;
  cols.forEach((ids, c) => { let y = TOP; ids.forEach(id => { box[id] = { x: colX[c], y, w: W, h: hOf(id) }; y += hOf(id) + RG; }); VH = Math.max(VH, y - RG); });
  const VW = x - gapW(ncol) + 40;
  // 軌道 x：每個縫從右往左一條一條分
  const trackX = new Map();
  for (const [g, list] of Object.entries(gapTracks)) {
    const right = g < ncol ? colX[g] : x;
    list.forEach((e, i) => trackX.set(e.id = e.id || Symbol(), trackX.get(e.id) || {}) );
    list.forEach((e, i) => { const t = trackX.get(e.id); t[g] = right - 16 - i * TR; });
  }
  // 出口、入口的高度：同一個方塊同一側錯開
  const SP = small ? 26 : 12;
  const slot = (id, list) => { const b = box[id]; const n = list.length; const sp = Math.min(SP, (b.h - 20) / Math.max(n, 1)); return list.map((e, i) => b.y + 14 + i * Math.max(sp, 6)); };
  const outL = {}, inR = {}, inL = {}, partOut = {};
  edges.forEach(e => {
    if (e.kind === 'part') { (partOut[e.from] = partOut[e.from] || []).push(e); (inL[e.to] = inL[e.to] || []).push(e); }
    else { (outL[e.from] = outL[e.from] || []).push(e); (inR[e.to] = inR[e.to] || []).push(e); }
  });
  for (const [id, list] of Object.entries(outL)) { list.sort((p, q) => box[p.to].y - box[q.to].y); slot(id, list).forEach((y, i) => list[i].y1 = y); }
  for (const [id, list] of Object.entries(inR)) { list.sort((p, q) => box[p.from].y - box[q.from].y); slot(id, list).forEach((y, i) => list[i].y2 = y); }
  for (const [id, list] of Object.entries(inL)) { slot(id, list).forEach((y, i) => list[i].y2 = box[id].y + box[id].h - 10 - i * 8); }
  for (const [id, list] of Object.entries(partOut)) list.forEach((e, i) => e.y1 = box[id].y + 14 + i * 6);
  let lane = 0, el = '', lb = '';
  const mk = 'rm' + (++MK);
  for (const e of edges) {
    const a = box[e.from], b = box[e.to], t = trackX.get(e.id);
    let d;
    if (e.kind === 'part') { const tx = t[col(e.to)]; d = `M${a.x} ${e.y1} H${tx} V${e.y2} H${b.x - 2}`; }
    else if (e.kind === 'adj') { const tx = t[col(e.from)]; d = `M${a.x} ${e.y1} H${tx} V${e.y2} H${b.x + b.w + 2}`; }
    else { const t1 = t[col(e.from)], t2 = t[col(e.to) + 1], cy = TOP - 20 - (lane++) * 10; d = `M${a.x} ${e.y1} H${t1} V${cy} H${t2} V${e.y2} H${b.x + b.w + 2}`; }
    el += `<path class="ed" data-f="${e.from}" data-t="${e.to}" d="${d}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-linejoin="round" marker-end="url(#${mk})"/>`;
    if (small) {
      const tw = cjkW(e.text, 12) + 14;
      const lx = e.kind === 'part' ? b.x + 8 : b.x + b.w + 12, ly = e.kind === 'part' ? (b.y + b.h + a.y) / 2 : e.y2 - 13;
      lb += `<g class="el" data-f="${e.from}" data-t="${e.to}"><rect x="${lx}" y="${ly - 10}" width="${tw}" height="20" rx="4" fill="#fff" stroke="#cbd5e1"/><text x="${lx + tw / 2}" y="${ly + 4}" text-anchor="middle" font-size="12" fill="#0f172a">${esc(e.text)}</text></g>`;
    }
  }
  let bx = '';
  for (const id of Object.keys(N)) {
    const b = box[id], d = N[id].d;
    if (N[id].ghost) { bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/><text x="${b.x + 10}" y="${b.y + 24}" font-size="14" font-weight="700" fill="#64748b">${esc(d.name)}</text></g>`; continue; }
    bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#059669" stroke-width="1.5"/><text x="${b.x + 10}" y="${b.y + 21}" font-size="14" font-weight="700" fill="#059669">${esc(d.name)}</text><text x="${b.x + b.w - 10}" y="${b.y + 21}" text-anchor="end" font-size="10" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#64748b">${esc(id)}</text><line x1="${b.x}" y1="${b.y + HEAD}" x2="${b.x + b.w}" y2="${b.y + HEAD}" stroke="#e2e8f0"/>`;
    d.fields.forEach((f, i) => { const c = cell(f); const cc = c.mark === 'ai' ? '#8a94a6' : c.mark === 'dec' ? '#c2410c' : '#0f172a'; bx += `<text x="${b.x + 10}" y="${b.y + HEAD + PAD + i * LH + 4}" font-size="12" fill="${cc}">${esc(c.text)}</text>`; });
    bx += `</g>`;
  }
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH + 20}" data-small="${small ? 1 : 0}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><g class="eds">${el}</g><g class="bxs">${bx}</g><g class="els">${lb}</g></svg>`;
  const allE = J.data.flatMap(d => (d.refs || []).filter(r => byId(J.data, r.to) && r.to !== d.id).map(r => ({ from: d.id, to: r.to, text: r.text })));
  const info = Object.keys(N).map(id => {
    const d = N[id].d, outs = allE.filter(e => e.from === id), ins = allE.filter(e => e.to === id), self = (d.refs || []).filter(r => r.to === id);
    const li = e => { const o = e.from === id ? e.to : e.from; return `<li><a data-go="${o}">${esc(byId(J.data, o).name)}</a>：${esc(e.text)}</li>`; };
    return `<div class="info" data-info="${id}" hidden><h4>${esc(d.name)}<code>${esc(id)}</code></h4><p class="note">${d.kind ? esc(d.kind) + '・' : ''}<a href="#/data/${id}">看欄位</a></p>${outs.length ? `<h5>它引用</h5><ul>${outs.map(li).join('')}</ul>` : ''}${ins.length ? `<h5>引用它的</h5><ul>${ins.map(li).join('')}</ul>` : ''}${self.length ? `<h5>引用自己</h5><ul>${self.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${(d.rels || []).length ? `<h5>其他約束</h5><ul>${d.rels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
  }).join('');
  return `<div class="relwrap">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel"><p class="note relhint">點一種資料，看它引用誰、誰引用它。滾輪縮放，拖曳移動。</p>${info}</div></div>`;
}
// ── 五頁同一個版型：一列一項，照資料分段，點列開對話框 ──
const secRow = (name, id, n) => `<tr class="mh"><td colspan="${n}">${esc(name)}${id ? `<code>${esc(id)}</code>` : ''}</td></tr>`;
const byData = (items, keyOf, rowFn, ncol) => [...DATA_ORDER, null].map(d => { const its = items.filter(x => keyOf(x) === d); return its.length ? secRow(d ? d.name : '整套系統', d ? d.id : '', ncol) + '\n' + its.map(rowFn).join('\n') : ''; }).filter(Boolean).join('\n');
const listCard = (head, rows, ncol) => `<div class="card tbl"><table class="olist"><tr>${head}</tr>\n${rows || `<tr class="emptyrow"><td colspan="${ncol}">沒有資料</td></tr>`}</table></div>`;
// 資料頁分兩個頁籤（2026-10-08 使用者定）：列表（預設）／關係圖。兩個都填滿畫面：
// 列表在表格裡捲、表頭固定；關係圖整塊撐滿。網址 #/data＝列表、#/data/rel＝關係圖（舊的 #/rel 也進關係圖）。
// 頁籤和兩個 pane 都是 .view 的直接子元素——.view.fill>.tbl／.view.fill>.relwrap 的填滿規則才吃得到。
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab" data-dtab="list">列表</button><button type="button" role="tab" class="tab" data-dtab="rel">關係圖</button></div>
${listCard('<th>資料</th><th>哪一種</th><th class="c">欄位</th><th>狀態</th><th>頁面</th><th class="c">功能</th><th class="c">規則</th><th>誰用</th><th>程式名</th>', DATA_ORDER.map(dataRow).join('\n'), 9).replace('<div class="card tbl">', '<div class="card tbl" data-pane="list">')}
${relMapAll().replace('<div class="relwrap">', '<div class="relwrap" data-pane="rel" hidden>')}
</section>`;
const pageView = `<section class="view" data-view="page" data-title="頁面" hidden>
${listCard('<th>頁面</th><th>種類</th><th>資料</th><th>按鈕</th><th>互動元件</th><th>功能</th><th></th><th>程式名</th>', byData(PAGES, p => dataById(p.data), pageRow, 8), 8)}
</section>`;
// ── 規則：json 的原則，一列一條；種類是業務邏輯、權限或工程做法；對話框是功能頁那一個 ──
const ruleRow = p => { const r = INF.find(x => x.code === p.id) || {}, st = storyOf(p);
  return `<tr class="orow" id="rule-${esc(p.id)}" data-code="${esc(p.id)}"><td class="c-no">${esc(r.no || '')}</td><td class="nowrap">${ruleChip(p.id)}</td><td class="say">${esc(p.text)}${p.core ? '<span class="chip">一定不能錯</span>' : ''}</td><td class="nowrap">${kindLabel(p)}</td><td class="nowrap">${st ? `<a class="lnk" href="#/story/${esc(st.id)}">${esc(st.name || storyShort(st))}</a>` : '<span class="none">—</span>'}</td><td class="nowrap">${guardOf(p) ? '<span class="gd">有</span>' : '<span class="none">還沒有</span>'}</td><td class="code">${esc(p.id)}</td></tr>`; };
const ruleView = `<section class="view" data-view="rule" data-title="規則" hidden>
${listCard('<th>編號</th><th>狀態</th><th>規則</th><th>種類</th><th>功能</th><th>測試</th><th>程式名</th>', byData(J.principles.slice().sort((a, b) => { const na = (INF.find(x => x.code === a.id) || {}).no || '', nb = (INF.find(x => x.code === b.id) || {}).no || ''; const k = n => n.split('-').map(Number); const [a1, a2] = k(na), [b1, b2] = k(nb); return (a1 - b1) || (a2 - b2); }), p => p.data ? dataById(p.data) : null, ruleRow, 7), 7)}
</section>`;

// ── 權限：一個動作一列，每個角色一欄；照資料分段 ──
const permRows = [];
for (const p of PAGES) { const d = dataById(p.data), viewRoles = p.roles || dataRoles(d);
  permRows.push({ d, p, label: '查看', roles: viewRoles, scope: p.scope || {} });
  for (const a of actsOf(p)) permRows.push({ d, p, label: a.label, roles: a.roles || viewRoles }); }
const permView = `<section class="view" data-view="perm" data-title="權限" hidden>
<div class="card tbl"><table>
<tr><th>頁面</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}<th>程式名</th></tr>
${(() => { const cntP = {}; permRows.forEach(r => { cntP[r.p.id] = (cntP[r.p.id] || 0) + 1; }); const sp = new Set(); let lastD = null; const NC = 3 + J.roles.length;
  return DATA_ORDER.flatMap(d => permRows.filter(r => r.d === d)).map(r => { const fp = !sp.has(r.p.id); sp.add(r.p.id); const sec = r.d !== lastD ? `<tr class="mh"><td colspan="${NC}">${esc(r.d.name)}<code>${esc(r.d.id)}</code>${aboutRule(r.d, 'roles') ? `<span class="dim2" style="margin-left:12px">權限：</span>${aboutChip(r.d, 'roles')}<a class="lnk" href="#/infer/${esc(aboutRule(r.d, 'roles').id)}">${esc(aboutRule(r.d, 'roles').text)}</a>` : ''}</td></tr>\n` : ''; lastD = r.d;
    return sec + `<tr>${fp ? `<td rowspan="${cntP[r.p.id]}" class="key">${esc(r.p.name)}</td>` : ''}<td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}${fp ? `<td rowspan="${cntP[r.p.id]}" class="code">${esc(r.p.id)}</td>` : ''}</tr>`; }).join('\n'); })()}
</table></div>
</section>`;

// 版本動到的東西：程式名 → 中文名＋連到哪一頁
const resolveRef = id => {
  if (id.includes('.')) { const [di, fi] = id.split('.'); const d = byId(J.data, di); const f = d && d.fields.map(cell).find(c => c.id === fi); return d && f ? { label: `${d.name}・${f.text}`, href: `#/data/d-row-${di}` } : null; }
  let x;
  if ((x = byId(J.data, id))) return { label: x.name, href: `#/data/d-row-${id}` };
  if ((x = byId(J.principles, id))) return { label: x.text, href: `#/rule/rule-${id}` };
  if ((x = byId(J.pages, id))) return x.kind === 'widget' ? { label: x.name, href: `#/page/page-${(x.used_by || [])[0] || ''}` } : { label: x.name, href: `#/page/page-${id}` };
  if ((x = byId(J.stories, id))) return { label: `功能：${storyText(x)}`, href: `#/story/story-${id}` };
  if ((x = byId(J.roles, id))) return { label: `角色：${x.name}`, href: '#/perm' };
  for (const p of J.pages) for (const act of (p.actions || [])) if (typeof act === 'object' && act.id === id) return { label: `按鈕：${act.label}`, href: `#/infer/${id}` };
  return null;
};
J.releases.forEach(r => { r.changes = (r.changes || []).filter(id => !OLD_IDS.has(id)); });
const badRefs = J.releases.flatMap(r => (r.changes || []).filter(id => !resolveRef(id)).map(id => `${r.v} 動到的 ${id} 不存在`));
if (badRefs.length) { console.error('版本紀錄有問題，不出頁：\n  ' + badRefs.join('\n  ')); process.exit(1); }
const chg = id => { const x = resolveRef(id); return `<a class="act" href="${x.href}">${esc(x.label)}</a>`; };
const LATEST_V = (J.releases.slice().sort((a, b) => (parseInt(String(b.v).replace(/\D/g, '')) || 0) - (parseInt(String(a.v).replace(/\D/g, '')) || 0))[0] || {}).v || '';
// ── 推論管理：照功能分段的一張表。推論是東西身上的標記：一列一樣東西（功能、資料、欄位、頁、動作、權限、業務邏輯、工程做法、數值），
//    功能那一列是段落頭（句子、頁面、做出來了沒、錯誤／正確一次翻整個功能）。表上只有概念：編號、狀態、種類、一句話、在哪、回答鈕；細節在對話框。
//    網頁是靜態的，回答不改 json：先收進「你的回答」，一次複製給 AI ──
const iHead = r => `${r.kind}${r.no ? ' ' + r.no : ''}：${r.text}（${r.code}）`;
const verOf = code => J.releases.filter(x => (x.changes || []).includes(code)).slice().sort((a, b) => (parseInt(String(b.v).replace(/\D/g, '')) || 0) - (parseInt(String(a.v).replace(/\D/g, '')) || 0));
const verTable = vs => `<table class="dtbl"><colgroup><col class="c-no"><col class="c-dt"><col><col></colgroup><thead><tr><th>版本</th><th>日期</th><th>改了什麼</th><th>因為什麼</th></tr></thead><tbody>${vs.map(x => `<tr><td class="c-no">${esc(x.v)}</td><td class="nowrap">${esc(x.date)}</td><td>${esc(x.what)}</td><td>${x.why ? esc(x.why) : '<span class="none">—</span>'}</td></tr>`).join('')}</tbody></table>`;
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
// 細節隨時問：對話框裡每一段右邊一顆問 AI，複製那一段加一句問句
const dAsk = (head, h, body, text, q) => body ? `<section class="dsec"><h3>${h}<button type="button" class="ib" data-copy="${esc(`${head}\n${h}：${text}\n${q}`)}">問 AI</button></h3>${body}</section>` : '';
const EX_LABEL = { situation: '什麼情況', action: '做了什麼', result: '結果' };
const exText = e => e && typeof e === 'object' ? Object.keys(EX_LABEL).map(k => `${EX_LABEL[k]}：${e[k] || ''}`).join('；') : '';
const tryPages = st => storyPages(st).filter(p => p.kind !== 'widget').map(p => `<a class="lnk" href="${pgHref(p)}">${esc(p.name)}</a>`).join('、');
const fnBtns = st => storyState(st)[0] === 'built' ? btn('錯誤', '錯誤：', 1) + btn('正確', '正確，整個功能走過了。') : '';
const fnHead = st => `功能 ${st.n}：${storyText(st)}（${st.id}）`;
const askBtn = (head, q) => `<button type="button" class="ib" data-copy="${esc(`${head}\n${q}`)}">問 AI</button>`;
// 一項的對話框：功能、在哪、影響、測試；例子、原因、另一個做法、來龍去脈、對到的觀念、演變，各能問 AI。鈕在底下
const iDialog = r => { const o = r.obj, st = r.st, w = o.why && typeof o.why === 'object' ? o.why : null, vs = verOf(r.code), head = iHead(r);
  const whyH = r.state === 'ask' && !r.eng ? (r.num ? '要定什麼' : 'AI 為什麼這樣推、又拿不定') : r.state === 'ai' && !r.eng ? 'AI 為什麼這樣推論' : r.state === 'ok' && r.origin === 'tried' && !r.eng ? 'AI 當初為什麼這樣推論' : '';
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(head)}">
<h2 class="ds">${esc(r.text)}</h2>
<dl class="dmeta"><dt>狀態</dt><dd><span class="qst st-${r.state}">${STATE[r.state]}</span>${r.origin ? `<small class="dim2">${ORIGIN[r.origin]}</small>` : ''}${r.defer ? '<small class="dim2">你說先不決定</small>' : ''}${!r.ans && r.state !== 'ok' && st ? `<small class="dim2">不單獨確認：「${esc(storyShort(st))}」驗收正確就一起算你已確認；要改，問 AI</small>` : ''}</dd><dt>種類</dt><dd>${r.kind}${r.name ? `：${esc(r.name)}` : ''}</dd>${st ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(storyShort(st))}</a><small class="dim2">${esc(storyText(st))}</small></dd>` : ''}<dt>在哪</dt><dd><a class="lnk" href="${esc(r.href)}">${r.d ? esc(r.d.name) : '整套系統'}</a></dd>${r.state !== 'ok' && !r.num ? `<dt>影響</dt><dd>${r.heavy ? '大：用的時候不會自己發現，或很多別的建立在它上面' : '小：用到覺得不對再講就好'}</dd>` : ''}${['業務邏輯', '工程做法', '權限', '動作'].includes(r.kind) ? `<dt>測試</dt><dd>${r.guard ? `<code>${esc(r.guard)}</code>` : '<span class="none">還沒有</span>'}</dd>` : ''}</dl>
${r.example ? dAsk(head, '例子', `<dl class="idl">${Object.keys(EX_LABEL).map(k => `<dt>${EX_LABEL[k]}</dt><dd>${esc(r.example[k] || '')}</dd>`).join('')}</dl>`, exText(r.example), '這個例子對嗎？還有別的情況要考慮嗎？') : ''}
${whyH && r.why ? dAsk(head, whyH, `<p>${esc(r.why)}</p>`, r.why, '這個理由站得住嗎？') : ''}
${r.alt ? dAsk(head, '另一個做法', `<p>${esc(r.alt.text || '')}</p>${r.alt.effect ? `<p class="dim">選它會怎樣：${esc(r.alt.effect)}</p>` : ''}${r.state === 'ask' && r.alt.text ? `<p>${btn('選另一個做法', `選另一個做法：${r.alt.text}`)}</p>` : ''}`, `${r.alt.text || ''}（${r.alt.effect || ''}）`, '選另一個做法會怎樣？') : ''}
${w ? dAsk(head, '來龍去脈', `<dl class="idl">${Object.keys(WHY_LABEL).map(k => `<dt>${WHY_LABEL[k]}</dt><dd>${esc(w[k] || '')}</dd>`).join('')}</dl>`, Object.keys(WHY_LABEL).map(k => `${WHY_LABEL[k]}：${w[k] || ''}`).join('；'), '這個決定現在還適用嗎？') : r.origin === 'dec' && o.tag ? dAsk(head, '怎麼決定的', `<p>${esc(o.tag)}</p>`, o.tag, '這個決定現在還適用嗎？') : ''}
${o.kp ? dAsk(head, '對到的觀念', `<p>${esc(o.kp)}</p>`, o.kp, '這個觀念是什麼？跟這一條有什麼關係？') : ''}
${vs.length ? dSec('演變', verTable(vs)) : ''}
<div class="dft"><code>${esc(r.code)}</code>${askBtn(head, r.num ? '這個數字我還沒定，先用什麼值做？' : r.eng ? '這個工程決定為什麼這樣做？另一種做法會怎樣？' : r.state === 'ok' ? '這一條當初為什麼這樣定？' : '這一條為什麼這樣推論？另一個做法會怎樣？')}</div>
</template>
<template id="btn-${esc(r.code)}">${r.ans ? rowBtns(r) : ''}</template>`; };
// 功能的對話框：頁面、做出來了沒、它路徑上的每一樣東西（點了開那一項）、演變。鈕：錯誤／正確（一次翻整個功能）
// 功能的對話框＝這個功能的完整規格：驗收（照著在真的系統做一次、對結果）、頁面（含互動元件）、資料（只列名字，欄位在資料頁）、誰能做、按鈕和狀態怎麼轉、原則、數值、演變。
// 按鈕、原則、數值每一列帶狀態；AI 推的那一列有鈕能答、點了開那一項。你講的那一列是你已確認，沒有鈕。資料、欄位、頁不單獨答：功能驗收正確就一起變你已確認
const srcChip = '<span class="qst st-ok">' + STATE.ok + '</span>';
const fnDatas = st => { const ids = new Set(); storyPages(st).forEach(p => { ids.add(p.data); actsOf(p).forEach(a => (a.turns || []).forEach(t => { if (t.data) ids.add(t.data); })); }); return DATA_ORDER.filter(d => ids.has(d.id)); };
const fnActs = st => storyPages(st).flatMap(p => actsOf(p).filter(a => !a.story || a.story === st.id).map(a => ({ a, p })));
const fnRoles = st => { const rs = new Set(); storyPages(st).filter(p => p.kind !== 'widget').forEach(p => (p.roles || dataRoles(dataById(p.data))).forEach(r => rs.add(r))); return [...rs]; };
const infRow = (r, text) => `<tr data-open="${esc(r.code)}" data-code="${esc(r.code)}"><td><span class="qst st-${r.state}">${STATE[r.state]}</span></td><td>${text}</td><td class="c-ops"><span class="qa" hidden></span>${rowBtns(r)}</td></tr>`;
const srcRow = text => `<tr><td>${srcChip}<small class="dim2">${ORIGIN.src}</small></td><td>${text}</td><td class="c-ops"></td></tr>`;
const specTbl = rows => `<table class="dtbl"><colgroup><col class="c-st"><col><col class="c-ans2"></colgroup><thead><tr><th>狀態</th><th>內容</th><th>回答</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 功能對話框的頁籤：每個頁籤是一種項目；數字是那一頁還有幾項 AI 自主推論
const fnTabItems = (st, own) => ({ '頁面動作': INF.filter(r => r.st === st && r.kind === '頁面動作'), '業務邏輯': [own, ...INF.filter(r => r.st === st && r.kind === '業務邏輯')].filter(Boolean), '權限': INF.filter(r => r.st === st && r.kind === '權限'), '工程做法': INF.filter(r => r.st === st && r.kind === '工程做法'), '數值': INF.filter(r => r.st === st && r.num) });
const fnTabs = (st, own, secs) => { const items = fnTabItems(st, own), list = secs.filter(([, rows]) => rows.length).map(([t, rows]) => [t, rows, (items[t] || []).filter(r => r.state === 'ask').length]);
  if (!list.length) return '';
  const def = Math.max(0, list.findIndex(([, , n]) => n > 0));
  return `<div class="fcard"><div class="tabs ftabs" role="tablist">${list.map(([t, , n], i) => `<button type="button" role="tab" class="tab${i === def ? ' on' : ''}" data-ftab="${i}">${t}${n ? `<span class="pill">${n}</span>` : ''}</button>`).join('')}<div class="fseg" role="group" aria-label="顯示哪些"><button type="button" data-fshow="all" class="on">全部</button><button type="button" data-fshow="open">未確認</button></div></div>
${list.map(([, rows], i) => `<div class="fpane" data-fpane="${i}"${i === def ? '' : ' hidden'}>${specTbl(rows)}<p class="fdone" hidden>這一頁都確認過了。</p></div>`).join('')}</div>`; };
const AC_LABEL = { situation: '情況', action: '做什麼', result: '應該看到' };
const fnDialog = st => { const vs = verOf(st.id), head = fnHead(st), ex = st.example, own = INF.find(r => r.code === st.id);
  // 每個頁籤照狀態排：AI 自主推論在上，再 AI 有據推論，你已確認在下；同一種照原本的順序
  const byState = (x, y) => STATE_ORD[x.state] - STATE_ORD[y.state];
  const acts = fnActs(st).filter(({ a }) => a.id && a.story === st.id).map(({ a, p }) => ({ a, p, state: ((a.id && INF.find(i => i.code === a.id)) || { state: 'ok' }).state })).sort(byState).map(({ a, p }) => { const r = a.id ? INF.find(i => i.code === a.id) : null; const who = (a.roles || p.roles || dataRoles(dataById(p.data))).map(roleName).join('、'); const txt = `${r ? esc(r.text) : esc(a.label)}<small class="dim2">${esc(p.name)}・${esc(who)}能按${a.opens ? `・開${esc((pageById(a.opens) || {}).name || a.opens)}` : ''}</small>`; return r ? infRow(r, txt) : srcRow(txt); });
  const ruleRows = k => INF.filter(r => r.st === st && r.kind === k).sort(byState).map(r => infRow(r, `${esc(r.text)}${r.obj && r.obj.core ? '<span class="chip">一定不能錯</span>' : ''}`));
  const ownRow = own ? `<tr data-code="${esc(own.code)}"><td><span class="qst st-${own.state}">${STATE[own.state]}</span></td><td>要有這個功能<small class="dim2">${own.why ? esc(own.why) : ''}</small></td><td class="c-ops"><span class="qa" hidden></span>${rowBtns(own)}</td></tr>` : '';
  const bizItems = [own, ...INF.filter(r => r.st === st && r.kind === '業務邏輯')].filter(Boolean).sort(byState);
  const biz = bizItems.map(r => r === own ? ownRow : infRow(r, `${esc(r.text)}${r.obj && r.obj.core ? '<span class="chip">一定不能錯</span>' : ''}`)), perm = ruleRows('權限'), eng = ruleRows('工程做法');
  const nums = INF.filter(r => r.st === st && r.num).sort(byState).map(r => infRow(r, esc(r.text)));
  return `<template id="dlg-${esc(st.id)}" data-head="${esc(head)}">
<h2 class="ds">功能 ${st.n}</h2>
<dl class="dmeta"><dt>功能</dt><dd>${st.name ? `<b>${esc(st.name)}</b>　` : ''}${esc(storyText(st))}</dd><dt>資料</dt><dd>${fnDatas(st).map(d => `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>`).join('、') || '<span class="none">—</span>'}</dd><dt>誰能做</dt><dd>${fnRoles(st).map(roleName).map(esc).join('、') || '<span class="none">—</span>'}</dd></dl>
${fnTabs(st, own, [['頁面動作', acts], ['業務邏輯', biz], ['權限', perm], ['工程做法', eng], ['數值', nums]])}
<div class="dft"><code>${esc(st.id)}</code>${askBtn(head, '這個功能做到哪？還有什麼要我決定的？')}</div>
</template>
<template id="btn-${esc(st.id)}">${fnBtns(st)}</template>`; };
const iQ = r => esc([r.no, r.kind, r.name, r.text, r.code, r.d ? r.d.name : '', r.st ? (r.st.name || '') + ' ' + storyText(r.st) : ''].join(' ').toLowerCase());
const iRow = r => `<tr class="qi st-${r.state}" data-code="${esc(r.code)}" data-st="${r.st ? esc(r.st.id) : ''}" data-d="${r.d ? esc(r.d.id) : ''}" data-head="${esc(iHead(r))}" data-q="${iQ(r)}">
<td class="c-no">${esc(r.no)}</td><td class="c-st"><span class="qst st-${r.state}">${STATE[r.state]}</span></td>
<td class="c-kind">${r.kind}</td>
<td class="c-say"><span class="qt">${esc(r.text)}</span></td>
<td class="c-fn">${r.st ? `<a class="lnk" href="#/infer/${esc(r.st.id)}">${esc(r.st.name || storyShort(r.st))}</a>` : '<span class="none">—</span>'}</td>
<td class="c-dat">${r.d ? `<a class="lnk" href="#/data/${esc(r.d.id)}">${esc(r.d.name)}</a>` : '<span class="none">—</span>'}</td>
<td class="c-ops"><span class="qa" hidden></span>${rowBtns(r)}</td></tr>`;
// 功能那一列：編號、狀態（它路徑上東西裡最差的）、功能、做什麼、底下各幾項、頁面、回答（做出來了的有錯誤／正確）
const fnRow = (st, span) => { const rs = INF.filter(r => r.st === st && r.ans), k = fnState(st), d = storyData(st);
  return `<tr class="qi st-${k}${span ? ' gfirst' : ''}" data-d="${esc(d.id)}" data-code="${esc(st.id)}" data-head="${esc(fnHead(st))}" data-q="${esc([st.n, st.name || '', storyText(st), st.id, ...rs.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}">
<td class="c-no">${st.n}</td><td class="c-dat"><span>${esc(d.name)}</span></td><td class="c-fn2"><b>${esc(st.name || '')}</b></td><td class="c-say"><span class="qt" title="${esc(storyText(st))}">${esc(storyText(st))}</span></td>${['ask', 'ai', 'ok'].map(k => { const n = rs.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>`; };
const ORPH = INF.filter(r => !r.st);
const orphState = ORPH.some(r => r.state === 'ask') ? 'ask' : ORPH.some(r => r.state === 'ai') ? 'ai' : 'ok';
const orphRow = ORPH.length ? `<tr class="qi gfirst st-${orphState}" data-d="_sys" data-code="_sys" data-head="整套系統（_sys）" data-q="${esc(['整套系統', ...ORPH.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}"><td class="c-no">—</td><td class="c-dat"><span class="none">—</span></td><td class="c-fn2"><b>整套系統</b></td><td class="c-say"><span class="qt">不屬於哪一個功能的原則和工程決定</span></td>${['ask', 'ai', 'ok'].map(k => { const n = ORPH.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>` : '';
const orphDialog = ORPH.length ? `<template id="dlg-_sys" data-head="整套系統（_sys）"><h2 class="ds">整套系統</h2>
${dSec('不屬於哪一個功能的', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-st"><col class="c-kind"><col><col class="c-ans2"></colgroup><thead><tr><th>編號</th><th>狀態</th><th>種類</th><th>內容</th><th>回答</th></tr></thead><tbody>${ORPH.slice().sort((a, b) => Number(a.no) - Number(b.no)).map(x => `<tr data-open="${esc(x.code)}" data-code="${esc(x.code)}"><td class="c-no">${esc(x.no)}</td><td><span class="qst st-${x.state}">${STATE[x.state]}</span></td><td class="c-kind">${x.kind}</td><td>${esc(x.text)}</td><td class="c-ops"><span class="qa" hidden></span>${rowBtns(x)}</td></tr>`).join('')}</tbody></table>`)}
</template>` : '';
const cntOf = (st, k) => INF.filter(r => r.st === st && r.ans && r.state === k).length;
// 排法跟系統總覽一樣（ST 的順序）：同一種資料連在一起，第一列的資料格合併整組
const iRows = ST.map((st, i) => { const d = storyData(st); if (i && storyData(ST[i - 1]) === d) return fnRow(st, 0); let n = 0; while (ST[i + n] && storyData(ST[i + n]) === d) n++; return fnRow(st, n); }).join('\n') + '\n' + orphRow;
const inferView = `<section class="view fill" data-view="infer" data-title="功能">
<div class="card certc"><div class="cert">
<div class="certrow"><div class="certp"><div class="pbar"><i style="width:${Math.round(CERT.ok / (CERT.ok + CERT.ai + CERT.ask || 1) * 100)}%"><b>${Math.round(CERT.ok / (CERT.ok + CERT.ai + CERT.ask || 1) * 100)}%</b></i></div><h3>你已確認 ${CERT.ok} 項，共 ${CERT.ok + CERT.ai + CERT.ask} 項</h3><small class="dim2">${['src', 'dec', 'tried'].map(o => `${ORIGIN[o]} ${nOrigin(o)}`).join('・')}</small></div>
<div class="certn2"><div class="cn"><b>${STATE.ask}</b><h2 class="hot">${CERT.ask}</h2></div><div class="cn"><b>${STATE.ai}</b><h2>${CERT.ai}</h2></div><div class="cn"><b>${STATE.ok}</b><h2>${CERT.ok}</h2></div></div></div>
</div></div>
<div class="card qcard" data-ver="${esc(LATEST_V)}" data-sys="${esc(J.system.name)}">
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>
<div class="tray" id="tray" hidden><button type="button" class="trn" id="trtoggle" aria-expanded="false"><b id="trn"></b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button><button type="button" class="bpri" id="trcopy">複製給 AI</button>
<div class="trpop" id="trpop" hidden><ol id="trlist"></ol><div class="trf"><p>貼給 AI，它會寫回系統架構、加一版；重新整理這一頁，這些就會清掉。</p><button type="button" class="bout" id="trclear">全部清掉</button></div></div></div></div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no"><col class="c-dat"><col class="c-fn2"><col class="c-say"><col class="c-num"><col class="c-num"><col class="c-num"></colgroup>
<thead><tr><th>編號</th><th>資料</th><th>功能</th><th>做什麼</th><th class="c">${STATE.ask}</th><th class="c">${STATE.ai}</th><th class="c">${STATE.ok}</th></tr></thead>
<tbody>${iRows}
<tr class="qempty" hidden><td colspan="7">找不到符合的。</td></tr></tbody></table></div>
</div>
</section>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><div class="dlgh"><h2 id="dlgt"></h2><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="qansw" id="qansw" hidden><label>寫一句</label><textarea rows="2"></textarea><div class="qbtns"><button type="button" class="bpri" data-ok>收進回答</button><button type="button" class="bout" data-cancel>取消</button></div></div><div class="dlgb" id="dlgb"></div></div></div></div>
${INF.filter(r => r.kind !== '功能').map(iDialog).join('\n')}
${ST.map(fnDialog).join('\n')}
${orphDialog}
`;

// ── 功能頁：一條功能一列。它同時是「走一遍流程」和「驗收」的清單 ──
const releasesView = `<section class="view" data-view="releases" data-title="版本" data-sub="" hidden>
<div class="card tbl"><table><tr><th>版本</th><th>日期</th><th>改了什麼</th><th>因為什麼</th><th>動到哪些</th><th>誰決定的</th></tr>
${J.releases.map(r => `<tr><td class="key">${esc(r.v)}</td><td class="nowrap">${esc(r.date)}</td><td>${esc(r.what)}</td><td>${r.why ? esc(r.why) : '<span class="none">—</span>'}</td><td class="chgs">${(r.changes || []).length ? r.changes.map(chg).join('') : '<span class="none">—</span>'}</td><td>${esc(r.who)}</td></tr>`).join('\n')}
</table></div>
</section>`;



// ── 計數：AI 推論的、人決定的各幾條 ──
const marked = [];
J.data.forEach(d => { if (d.mark && d.mark !== 'src') marked.push({ mark: d.mark, href: `#/data/d-row-${d.id}` }); d.fields.forEach(f => { const c = cell(f); if (c.mark && c.mark !== 'src') marked.push({ mark: c.mark, href: `#/data/d-row-${d.id}` }); }); });
J.principles.forEach(p => { if (p.mark && p.mark !== 'src') marked.push({ mark: p.mark, href: `#/rule/rule-${p.id}` }); });
J.stories.forEach(st => { if (st.mark && st.mark !== 'src') marked.push({ mark: st.mark, href: `#/story/story-${st.id}` }); });
J.pages.forEach(p => { if (p.mark && p.mark !== 'src') marked.push({ mark: p.mark, href: `#/page/page-${p.id}` }); });
const firstOf = mk => { const x = marked.find(y => y.mark === mk); return x ? x.href : '#/data'; };
const nAi = marked.filter(x => x.mark === 'ai').length, nDec = marked.filter(x => x.mark === 'dec').length;
const nPages = PAGES.length;
const LATEST = J.releases.slice().sort((a, b) => (parseInt(String(b.v).replace(/\D/g, '')) || 0) - (parseInt(String(a.v).replace(/\D/g, '')) || 0))[0];

// ── 版面：照 lean-admin 的 AppShell（側欄 w-44 白底、品牌列 h-14、選單 p-2 rounded-md text-sm、頂 bar h-14、內容 p-5）與設計 token ──
const CSS = `
:root{--radius:.375rem;--background:#f0f4f9;--foreground:#17191f;--card:#fff;--muted:#f4f6fa;--muted-foreground:#5f646c;--primary:#17191f;--primary-foreground:#f5f5f1;--border:#e3e8ef;--card-border:#e1e7ef;--input:#d5dbe3;--destructive:#a03a2e;
--table-head:#f7f9fc;--nav-active:#f0f4f9;--nav-active-foreground:#1d3a5c;--nav-active-bar:#3a6596;--nav-hover:#f6f8fb;--spacing-card:24px;
--blue:#3a6596;--green:#2e6b4e;--orange:#8a6418;--gray:#858b94;--violet:#5a4f8c;--r-sm:calc(var(--radius) - 4px);--r-md:calc(var(--radius) - 2px);--r-lg:var(--radius);--shadow-sm:0 1px 2px rgb(16 24 40/.04),0 2px 8px -2px rgb(16 24 40/.06)}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:var(--background);color:var(--foreground);font:14px/1.55 Inter,"Noto Sans TC",-apple-system,"PingFang TC",sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:"tnum"}
code,.code,td.code{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace!important}
a{color:inherit;text-decoration:none}
.shell{display:flex;height:100vh;width:100vw;overflow:hidden}
aside{width:200px;transition:width .2s;flex:none;display:flex;flex-direction:column;overflow:hidden;border-right:1px solid var(--border);background:var(--card)}
.brand{height:56px;flex:none;display:flex;align-items:center;gap:12px;padding:0 20px;border-bottom:1px solid var(--border)}
.brand i{width:28px;height:28px;border-radius:6px;background:var(--primary);color:var(--primary-foreground);display:grid;place-items:center;font-size:13px;font-weight:700;font-style:normal;flex:none}
.brand b{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
nav{flex:1;display:flex;flex-direction:column;gap:2px;overflow:auto;padding:8px}
nav .navg{display:flex;flex-direction:column;gap:2px}
nav .navh{display:flex;align-items:center;gap:12px;width:100%;padding:8px 12px;border:0;background:none;border-radius:var(--r-md);font:inherit;font-size:14px;color:var(--muted-foreground);white-space:nowrap;cursor:pointer;text-align:left;transition:background .15s,color .15s}
nav .navh:hover{background:var(--nav-hover);color:var(--foreground)}
nav .navg.has-on .navh{color:var(--foreground);font-weight:600}
nav .navh svg{width:18px;height:18px;flex:none}nav .navh span{flex:1}
nav .navh .chev{width:16px;height:16px;transition:transform .2s}nav .navg.open .navh .chev{transform:rotate(180deg)}
nav .navc{display:none;flex-direction:column;gap:2px}nav .navg.open .navc{display:flex}
nav a{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 8px 44px;border-radius:var(--r-md);font-size:14px;color:var(--muted-foreground);white-space:nowrap;transition:background .15s,color .15s}
nav a:hover{background:var(--nav-hover);color:var(--foreground)}
nav a.navtop{padding:8px 12px;gap:12px}nav a.navtop svg{width:18px;height:18px;flex:none}nav a.navtop>span:first-of-type{flex:1}nav a.navtop.on::before{left:0;height:18px}
.todo{max-width:860px;display:flex;flex-direction:column;gap:12px}.tlead{margin:0 0 4px;font-size:14px;color:var(--foreground)}.tlead small{display:block;margin-top:2px;font-size:12px;color:var(--muted-foreground)}
.th{margin:14px 0 0;font-size:15px;font-weight:600;display:flex;align-items:baseline;gap:8px}.th span{font-size:12px;font-weight:400;color:var(--muted-foreground)}.tnote{margin:-6px 0 0;font-size:13px;color:var(--muted-foreground)}
.q{display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:var(--card);border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:var(--shadow-sm)}
.qh{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted-foreground)}.qh code{margin-left:auto;font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.qn{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:var(--muted);color:var(--foreground);font-weight:600}
.qs{margin:0;font-size:14px;font-weight:500;line-height:1.6}.qy{margin:-4px 0 0;font-size:13px;line-height:1.6;color:var(--muted-foreground)}
.st{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:400;line-height:20px;white-space:nowrap;vertical-align:1px}.st.todo{background:var(--muted);color:var(--muted-foreground)}.st.built{background:#f7f1e3;color:var(--orange)}.st.done{background:#e9f2ed;color:var(--green)}td .st{margin-left:0}
.musts .must{margin:0 0 8px}.musts .must:last-child{margin:0}.musts .must b{font-weight:500}.musts ul{margin:4px 0 0;padding:0;list-style:none}.musts li{display:flex;align-items:center;gap:8px;margin:2px 0;font-size:13px;color:var(--muted-foreground)}.musts li .qst{flex:none}
.who{display:grid;grid-template-columns:auto 1fr;gap:12px 24px;font-size:14px}.who b{font-weight:600;white-space:nowrap}.who ul{margin:0;padding:0;list-style:none}.who li{margin:0 0 4px}.who a:hover{text-decoration:underline;text-underline-offset:3px}
table.stories td.say{min-width:240px;font-weight:500}tr.orow{cursor:pointer}tr.orow:hover td{background:var(--nav-hover)}table.olist td.say{min-width:280px}
.dtabs{flex:none}.dtabs .tab{padding:10px 0;margin-right:28px}.dtabs .tab:first-child{padding-left:0}.view [data-pane][hidden]{display:none!important}nav a .ext{margin-left:4px;font-size:11px;color:var(--muted-foreground)}.ds small.dim2{display:block;margin:2px 0 0;font-size:13px;font-weight:400}
.life{padding:14px 0;border-top:1px solid var(--border)}.life:first-of-type{border-top:0;padding-top:4px}.life h4{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:0 0 6px;font-size:15px}.life h4 .lnk{font-weight:600}.lifest{font-size:12px;font-weight:400;color:var(--muted-foreground)}.life p{margin:0 0 8px;font-size:14px;line-height:1.7}ul.lifefn{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}ul.lifefn li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}ul.lifefn .sn{font-style:normal;min-width:20px;color:var(--muted-foreground);font-size:12px}.side2{display:grid;grid-template-columns:1fr 1fr;gap:24px}@media (max-width:767px){.side2{grid-template-columns:1fr}}ul.sidel{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}ul.sidel>li>ul.lifefn{margin-top:6px}col.c-pg2{width:190px}col.c-act2{width:220px}col.c-fld{width:120px}col.c-typ{width:64px}col.c-ck{width:44px}col.c-rng{width:84px}col.c-code2{width:120px}col.c-stn{width:110px}col.c-pg2{width:150px}col.c-who{width:120px}td.c-no{font-size:13px;color:var(--muted-foreground);white-space:nowrap}tr.mh td{background:var(--muted);font-size:13px;font-weight:600;color:var(--foreground);padding:6px 12px}.sub{display:block;margin-top:2px;font-size:12px;font-weight:400;color:var(--muted-foreground)}a.hot{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--orange);text-decoration:underline;text-underline-offset:3px}
.th a:hover{text-decoration:underline;text-underline-offset:3px}.tcon{margin:-4px 0 0;padding:0 2px;font-size:13px;color:var(--muted-foreground)}
details summary{cursor:pointer;color:var(--foreground)}details summary .ai{color:var(--gray)}ul.rl{margin:6px 0 0;padding-left:18px;font-size:13px;white-space:normal;min-width:320px}ul.rl li{margin:2px 0}ul.rl a:hover{text-decoration:underline;text-underline-offset:3px}
.cp{white-space:nowrap;padding:2px 10px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12px;color:var(--foreground);cursor:pointer}.cp:hover{background:var(--muted)}
.sn{display:inline-block;min-width:20px;margin-right:8px;font-style:normal;font-size:12px;font-weight:400;color:var(--muted-foreground);text-align:right}.th .sn{font-size:13px}td.say .chip{margin-left:8px;font-size:12px;font-weight:400;color:var(--muted-foreground)}
.chip{padding:1px 8px;border:1px solid var(--border);border-radius:999px;color:var(--foreground);white-space:nowrap}
.qa{margin:0;padding-top:8px;border-top:1px dashed var(--border);font-size:13px;line-height:1.6;color:var(--muted-foreground)}
.ptitle{flex:none;margin:0 0 16px}.ptitle h1{margin:0;font-size:24px;line-height:36px;font-weight:700;letter-spacing:-.01em}
.kp{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--muted-foreground);font-size:12px;font-weight:400;white-space:nowrap;vertical-align:1px}
details.why{margin-top:4px;font-size:12px}details.why summary{color:var(--muted-foreground);cursor:pointer}details.why dl,.whyd{margin:6px 0 0;display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:13px;line-height:1.6}details.why dt,.whyd dt{color:var(--muted-foreground);white-space:nowrap}details.why dd,.whyd dd{margin:0;white-space:normal}
.whyd{padding-top:8px;border-top:1px dashed var(--border)}
ul.declist{margin:0 0 10px;padding:0;list-style:none}ul.declist li{margin:0 0 6px}ul.declist a{font-weight:500}ul.declist a:hover{text-decoration:underline;text-underline-offset:3px}
.dim2{color:var(--muted-foreground);font-weight:400;margin-left:6px}
.eng{color:var(--violet)}.eng .tag{color:var(--violet)}
nav a .nb{margin-left:auto;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:var(--muted);color:var(--foreground);font-size:11px;font-weight:600;line-height:18px;text-align:center}nav a .nb.hot{background:rgb(160 58 46/.1);color:var(--destructive)}
nav a.on{background:var(--nav-active);color:var(--nav-active-foreground);font-weight:600}
nav a.on::before{content:"";position:absolute;left:32px;top:50%;width:3px;height:16px;transform:translateY(-50%);border-radius:999px;background:var(--nav-active-bar)}
.foot{padding:16px;font:11px "JetBrains Mono",ui-monospace,monospace;letter-spacing:.04em;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.right{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
header{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 24px;border-bottom:1px solid var(--border);background:var(--card)}
.coll{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin-left:-8px;border:0;border-radius:8px;background:none;color:var(--muted-foreground);cursor:pointer}.coll:hover{background:var(--muted);color:var(--foreground)}.coll svg{width:20px;height:20px;transition:transform .2s}.collapsed .coll svg{transform:rotate(180deg)}
.hr{display:flex;align-items:center;gap:16px;font-size:13px;color:var(--muted-foreground)}.hbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);color:var(--foreground)}.hbtn:hover{background:var(--muted)}.hbtn svg{width:15px;height:15px}
.collapsed aside{width:64px}.collapsed .brand{justify-content:center;padding:0}.collapsed .brand b,.collapsed nav span,.collapsed .navh .chev,.collapsed .navc,.collapsed .foot{display:none!important}.collapsed nav .navh,.collapsed nav a.navtop{justify-content:center;padding:10px 0}.collapsed nav a.navtop.on::before{display:none}
header h1{font-size:18px;margin:0;line-height:1;font-weight:600;letter-spacing:-.01em}
header .sub{margin-left:12px;font-size:13px;color:var(--muted-foreground)}
.sel{position:relative}
.selbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--foreground);font:inherit;font-size:13px;cursor:pointer;box-shadow:var(--shadow-sm)}
.selbtn:hover{background:var(--muted)}.selbtn svg{width:14px;height:14px;color:var(--muted-foreground)}
.sel .menu{position:absolute;top:calc(100% + 6px);left:0;z-index:20;min-width:140px;padding:4px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);box-shadow:0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)}
.sel .menu a{display:block;padding:7px 10px;border-radius:var(--r-sm);font-size:13px;cursor:pointer;white-space:nowrap}
.sel .menu a:hover{background:var(--muted)}.sel .menu a.on{font-weight:500;background:var(--muted)}
[data-m].dim{display:none}svg [data-m].dim{display:block;opacity:.12}
.count{display:flex;gap:8px;flex:none;flex-wrap:wrap}
.count a{border:1px solid var(--border);border-radius:999px;padding:3px 12px;font-size:13px;white-space:nowrap;color:var(--muted-foreground);background:var(--card)}
.count b{font-weight:600;color:var(--foreground)}
.count a.ai{color:var(--gray);border-color:var(--gray)}.count a.ai b{color:var(--gray)}
.count a.dec{color:var(--orange);border-color:var(--orange)}.count a.dec b{color:var(--orange)}
main{flex:1;min-width:0;overflow:auto;padding:28px;background:var(--background);display:flex;flex-direction:column}
.emptyrow td{color:var(--muted-foreground);text-align:center;padding:28px 12px}.empty{color:var(--muted-foreground);font-size:14px;text-align:center;padding:28px 0;margin:0}
.view{flex:none}.view.fill{flex:1;min-height:0;display:flex;flex-direction:column}
.view[hidden]{display:none!important}
.view.fill>.tbl{flex:1;min-height:0;overflow:auto}
.view.fill>.tbl::-webkit-scrollbar{width:6px;height:6px}.view.fill>.tbl::-webkit-scrollbar-thumb{background:rgb(15 23 42/.35);border-radius:99px}
.tbl th{position:sticky;top:0;z-index:3;background:var(--table-head)}
.tbl td .stk{position:sticky;top:calc(var(--thh, 40px) + 9px)}
.view.fill>.relwrap{height:auto}.view.fill>.relwrap:not(.dim){flex:1;min-height:0}
.view.fill>.card.blk{flex:none}
main::-webkit-scrollbar{width:4px;height:4px}main::-webkit-scrollbar-thumb{background:rgb(15 23 42/.6);border-radius:99px}
.view{width:100%}
.h{font-size:12px;color:var(--muted-foreground);font-weight:600;letter-spacing:.12em;text-transform:uppercase;margin:24px 0 6px}.view>.h:first-child{margin-top:0}
.card{border:1px solid var(--card-border);border-radius:var(--r-lg);background:var(--card);box-shadow:var(--shadow-sm)}
.tbl{overflow:hidden}
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--border);margin:0 0 16px}
.mbar{flex:none;display:flex;gap:8px;margin:0 0 12px}
.mbar[hidden]{display:none}
.relwrap{position:relative;height:calc(100vh - 110px);border:1px solid var(--border);border-radius:var(--r-lg);background:#fff;box-shadow:var(--shadow-sm);overflow:hidden}
svg.relsvg{width:100%;height:100%;display:block;cursor:grab;user-select:none}svg.relsvg.drag{cursor:grabbing}
.relwrap.dim{display:none}
svg.relsvg .bx{cursor:pointer}
svg.relsvg[data-small="0"] .el{display:none}
svg.relsvg.focus .bx,svg.relsvg.focus .cl{opacity:.18}svg.relsvg.focus .ed{opacity:.06}
svg.relsvg.focus .bx.on,svg.relsvg.focus .ed.on{opacity:1}svg.relsvg.focus .ed.on{stroke:#0f172a;stroke-width:2}
svg.relsvg.focus .el:not(.on){opacity:.1}
svg.relsvg .bx.sel rect{stroke-width:3}
.zoom{position:absolute;left:12px;top:12px;display:flex;flex-direction:column;gap:4px}
.zoom button{width:32px;height:32px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);box-shadow:var(--shadow-sm);cursor:pointer;font-size:16px;color:var(--foreground)}
.zoom button:hover{background:var(--muted)}
.relpanel{position:absolute;right:12px;top:12px;width:300px;max-height:calc(100% - 24px);overflow:auto;background:var(--card);border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:var(--shadow-sm);padding:12px 14px;font-size:13px}
.relpanel .note{margin:0}.relpanel h4{margin:0 0 4px;font-size:15px}.relpanel h4 code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400}
.relpanel h5{margin:12px 0 4px;font-size:12px;color:var(--muted-foreground);font-weight:600}.relpanel ul{padding-left:16px}.relpanel li{margin:3px 0}
.relpanel a{text-decoration:underline;text-decoration-color:var(--border);text-underline-offset:3px;cursor:pointer}
.selbtn .lbl{color:var(--muted-foreground)}.selbtn b{font-weight:600}
th.mcol,td.grp,.blk>h3{display:none}
.tab{display:inline-flex;align-items:center;gap:6px;padding:14px 20px 12px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;font:inherit;font-size:15px;color:var(--muted-foreground);white-space:nowrap;cursor:pointer}
.tab:first-child{padding-left:var(--spacing-card)}.tab:hover{color:var(--foreground);border-bottom-color:var(--border)}.tab.on{color:var(--nav-active-foreground);font-weight:600;border-bottom-color:var(--nav-active-bar)}
td.grp{font-weight:500;color:var(--muted-foreground);vertical-align:top}

.blk{padding:16px 20px 18px;margin-bottom:12px}
.blk h3{margin:0 0 12px;font-size:15px;font-weight:600}
.ov{padding:22px 24px 18px}
.ov{margin:0 0 12px}.ovp{margin:0 0 14px;font-size:17px;font-weight:600;line-height:1.6}.ovd{margin:0;display:grid;grid-template-columns:auto 1fr;gap:10px 20px;font-size:14px;line-height:1.7}.ovd dt{color:var(--muted-foreground);white-space:nowrap}.ovd dd{margin:0}.ovd b{font-weight:600}.ovh{margin:0 0 14px;font-size:14px;font-weight:600;color:var(--muted-foreground);display:flex;justify-content:space-between;align-items:baseline;gap:16px}.ovh small{font-size:12px;font-weight:400}.mmap{overflow:auto}.mmap svg{display:block;max-width:100%;height:auto}
.dmap{overflow-x:auto}.dmap svg{display:block;max-width:none}
ol.rels{margin:12px 0 0;padding-left:26px;font-size:13px;columns:2;column-gap:32px}ol.rels li{break-inside:avoid;margin:2px 0}ol.rels b{font-weight:600}
.legend{display:flex;gap:18px;justify-content:center;color:var(--muted-foreground);font-size:12px;flex-wrap:wrap}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:middle}
ul{margin:0;padding-left:18px}li{margin:4px 0}
.src{color:var(--foreground)}.ai{color:var(--gray)}.dec{color:var(--orange)}.none{color:var(--muted-foreground)}
.tag{font-size:12px;color:var(--muted-foreground);margin-left:6px;white-space:nowrap}.ai .tag{color:var(--gray)}.dec .tag{color:var(--orange)}
.note{font-size:13px;color:var(--muted-foreground);margin:8px 0 12px}
.ent{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.obj{border:1px solid var(--green);border-radius:var(--r-lg);background:#f8fafc;padding:10px 12px}
.obj h4{margin:0 0 6px;font-size:14px;color:var(--green);display:flex;gap:8px;align-items:baseline}.obj h4 small{color:var(--muted-foreground);font-weight:400;font-size:12px}
.obj ul{padding-left:16px;font-size:13px}
.rel{grid-column:1/-1;font-size:13px;color:var(--muted-foreground)}.rel b{color:var(--foreground);font-weight:600}
.ent.linked{grid-template-columns:1fr 130px 1fr}
.link{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:12px;color:var(--foreground);text-align:center}
.link i{display:block;width:100%;height:1px;background:var(--muted-foreground);position:relative}
.link i::after{content:"";position:absolute;right:-1px;top:-4px;border:4px solid transparent;border-left:6px solid var(--muted-foreground)}
.lane{margin:0 0 20px;overflow:auto}
.ftitle{margin:4px 0 8px;font-size:14px;font-weight:600}.ftitle code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400}.lane svg{display:block;height:auto;max-width:100%}
a.act{cursor:pointer;}
td.chgs a.act{margin:2px 6px 2px 0}
.scope{font-size:12px;color:var(--muted-foreground)}
a.act{display:inline-block;padding:0 8px;margin:-1px 0;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);line-height:22px}a.act:hover{background:var(--muted);border-color:oklch(.87 .02 255)}
a.lnk{text-decoration:underline;text-decoration-color:var(--border);text-underline-offset:3px}a.lnk:hover{text-decoration-color:currentColor}
table{width:100%;margin:0;border-collapse:separate;border-spacing:0;font-size:14px;clip-path:inset(0 1px 0 0)}
.view:not(.fill) .tbl table{clip-path:inset(0 1px 1px 0)}
th,td{padding:9px 12px;text-align:left;vertical-align:top;border:0;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}
th{white-space:nowrap;color:var(--muted-foreground);font-weight:500;font-size:13px;height:40px;background:var(--table-head)}

td.key{white-space:nowrap;font-weight:500}td.code{font:12px/1.9 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);white-space:nowrap}td.grp{white-space:nowrap}td.c,th.c{text-align:center}td code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400;white-space:nowrap}td.nowrap{white-space:nowrap}a.proto,span.built{margin-left:8px;font-size:12px;font-weight:400;color:var(--muted-foreground);white-space:nowrap}a.proto{text-decoration:underline;text-underline-offset:3px}a.proto:hover{color:var(--foreground)}td.say{font-weight:500;min-width:220px}.alt{margin-top:6px;padding-top:6px;border-top:1px dashed var(--border)}
tr.hit td{background:#fff7ed}
@media (max-width:767px){.shell{flex-direction:column;height:auto;overflow:visible}aside{width:auto;border-right:0;border-bottom:1px solid var(--border)}nav{flex-direction:row;flex-wrap:wrap}nav .navg,nav .navc,nav .navg.open .navc{display:contents}nav .navh{display:none}nav a{padding:8px 12px}nav a.on::before{display:none}main{overflow:visible}.ent.linked{grid-template-columns:1fr}header .sub{display:none}}
.card.certc{flex:none;padding:18px var(--spacing-card);margin:0 0 12px}
.certrow{display:flex;align-items:center;gap:32px;flex-wrap:wrap}
.certp{flex:1;min-width:280px}.certp h3{margin:10px 0 2px;font-size:16px;font-weight:600}.certp small{font-size:13px;color:var(--muted-foreground)}
.pbar{height:20px;border-radius:999px;background:var(--muted);overflow:hidden}.pbar i{display:flex;align-items:center;justify-content:flex-end;height:100%;min-width:44px;padding-right:8px;border-radius:999px;background:var(--green)}.pbar b{font-size:12px;font-weight:600;color:#fff;font-style:normal}
.certn2{display:flex}.cn{display:flex;flex-direction:column;align-items:flex-end;padding:0 28px;border-left:1px solid var(--border)}.cn:last-child{padding-right:4px}.cn b{font-size:13px;font-weight:600;color:var(--muted-foreground)}.cn h2{margin:2px 0 0;font-size:28px;line-height:1.1;font-weight:700}.cn h2.hot{color:var(--destructive)}.cn small{font-size:12px;color:var(--muted-foreground);white-space:nowrap}
.card.qcard{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}.qcard>.tabs{flex:none;margin:0;gap:0;overflow-x:auto;scrollbar-width:none}
.tab .pill{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:rgb(160 58 46/.1);color:var(--destructive);font-size:11px;font-weight:600;line-height:1}.tab.on .pill{background:var(--destructive);color:#fff}
.tab .cnt{font-size:13px;font-weight:400;color:var(--muted-foreground)}
.qtool{flex:none;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px var(--spacing-card) 12px}
.srch{display:flex;width:320px}.srch input{flex:1;min-width:0;height:36px;padding:0 12px;border:1px solid var(--input);border-right:0;border-radius:var(--r-md) 0 0 var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);outline:none}.srch input:focus-visible{border-color:#777d85;box-shadow:0 0 0 3px rgb(119 125 133/.2)}
.srch span{display:grid;place-items:center;width:36px;height:36px;border-radius:0 var(--r-md) var(--r-md) 0;background:var(--primary);color:var(--primary-foreground)}.srch svg{width:16px;height:16px}
.bout{height:36px;padding:0 14px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);cursor:pointer;white-space:nowrap}.bout:hover{background:var(--muted)}
.bpri{height:36px;padding:0 16px;border:1px solid var(--primary);border-radius:var(--r-md);background:var(--primary);color:var(--primary-foreground);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}.bpri:hover{opacity:.9}.bpri:disabled{opacity:.4;cursor:default}
.qtw{flex:1;min-height:0;overflow:auto;margin:0 var(--spacing-card) var(--spacing-card);border:1px solid var(--border);border-radius:var(--r-lg)}
.qtw.split,.view.fill>.tbl.split,.fpane.split{display:flex;flex-direction:column;overflow:hidden}.split>.thw{flex:none;overflow-x:hidden;overflow-y:scroll;background:var(--table-head);box-shadow:inset 0 -1px 0 var(--border)}.split>.tbw{flex:1;min-height:0;overflow:auto;overflow-y:scroll}.split>.thw::-webkit-scrollbar,.split>.tbw::-webkit-scrollbar{width:6px;height:6px}.split>.tbw::-webkit-scrollbar-thumb{background:rgb(15 23 42/.35);border-radius:99px}.split>.thw::-webkit-scrollbar-thumb{background:transparent}.split>.thw table{border-bottom:0}.qtw::-webkit-scrollbar{width:6px;height:6px}.qtw::-webkit-scrollbar-thumb{background:rgb(15 23 42/.35);border-radius:99px}
table.qtbl{table-layout:fixed;clip-path:none;min-width:1020px}col.c-dat{width:110px}table.qtbl td.c-dat{font-size:13px;color:var(--muted-foreground)}table.qtbl td.c-dat span{visibility:hidden}table.qtbl tr.gfirst td.c-dat span{visibility:visible}tr.qi{cursor:pointer}tr.qi:hover td{background:var(--nav-hover)}table.qtbl th,table.qtbl td{border-right:0;vertical-align:middle}table.qtbl th{position:sticky;top:0;z-index:2}table.qtbl tr:last-child td{border-bottom:0}
col.c-no{width:56px}col.c-st{width:112px}col.c-kind{width:84px}col.c-fn2{width:120px}col.c-say{width:400px}col.c-num{width:110px}.dlgc.fflex{display:flex;flex-direction:column;overflow:hidden}.dlgc.fflex>*{flex:none}.dlgc.fflex>.fcard{flex:1 1 auto;min-height:120px}.fcard{display:flex;flex-direction:column;margin:0 var(--spacing-card) 8px;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden;background:var(--card)}.fcard>.ftabs{flex:none;margin:0;padding:0 12px 0 4px}.fpane{flex:1 1 auto;min-height:0;overflow:auto}.fpane[hidden]{display:none!important}.fpane table.dtbl{min-width:0;border:0}.fpane p.fdone{margin:16px}.ftabs{align-items:center}.fseg{margin-left:auto;display:inline-flex;border:1px solid var(--border);border-radius:var(--r-md);overflow:hidden;flex:none}.fseg button{border:0;background:var(--card);font:inherit;font-size:13px;padding:5px 12px;color:var(--muted-foreground);cursor:pointer}.fseg button+button{border-left:1px solid var(--border)}.fseg button.on{background:var(--nav-hover);color:var(--foreground);font-weight:600}p.fdone{margin:12px 0;font-size:14px;color:var(--muted-foreground)}.fpane>table.dtbl{border-top:0}.fpane{margin-bottom:8px}p.chk{margin:0 0 8px;font-size:13px;font-weight:600;color:var(--green)}small.fnask{font-size:12px;color:var(--destructive);margin-left:6px;white-space:nowrap}td.c-fn2 .chip{margin-left:6px}td.c-fn2{white-space:nowrap}td.c-fn2 b{font-weight:600}table.qtbl td.c-say .qt{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}td.c-num{text-align:center;font-size:15px}td.c-num b{font-weight:600}td.c-num .n-ask{color:var(--destructive)}td.c-num .n-ai{color:var(--foreground)}td.c-num .n-ok{color:var(--green)}table.qtbl th.c{text-align:center}.dtbl col.c-ans2{width:150px}.dtbl td.c-ops .ib{height:26px;min-width:56px;font-size:12.5px}.dtbl col.c-kind{width:84px}.dlist li .kd{display:inline-block;margin-right:6px;font-size:12px;color:var(--muted-foreground)}.dlgf .qansw{margin:0 0 12px}.dsec h3{display:flex;align-items:center;gap:8px}.dlist li[data-open]{cursor:pointer}.dlist li .sn{display:inline-block;min-width:28px;margin-right:6px;font-size:12px;color:var(--muted-foreground)}.dsec h3 .ib{margin-left:auto;height:22px;min-width:0;padding:0 8px;font-size:12px;font-weight:400}.certp small{display:block;margin-top:4px}.lg small{margin-left:4px}

.dback{height:26px;padding:0 10px 0 6px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12.5px;color:var(--foreground);cursor:pointer}.dback:hover{background:var(--muted)}.dtbl col.c-ans{width:96px}
td.c-no{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.qst{display:inline-flex;align-items:center;justify-content:center;width:88px;height:22px;font-size:12px;white-space:nowrap;border-radius:999px}.qst.st-ask{background:rgb(160 58 46/.1);color:var(--destructive)}.qst.st-ai{background:var(--muted);color:var(--muted-foreground)}.qst.st-ok{background:#e9f2ed;color:var(--green)}

.qt{display:block;font-size:14px;font-weight:500;line-height:1.55}.qt.top{font-weight:600}tr.st-ok .qt{font-weight:400}tr.done .qt{color:var(--muted-foreground)}
.fnn{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}
td.c-say .sub{margin-top:1px}td.c-kind{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.gd{display:inline-block;margin-right:8px;font-size:13px;color:var(--green);white-space:nowrap}.gd::before{content:"✓ "}
td.c-ops{white-space:normal;line-height:1}td.c-ops .ib{min-width:64px;height:28px;margin:2px 6px 2px 0}
.qa{display:inline-block;margin-right:8px;padding:2px 8px;border-radius:999px;background:#e9f2ed;color:var(--green);font-size:12px;white-space:nowrap}.qa[hidden]{display:none}
.ib{height:28px;padding:0 10px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:13px;color:var(--foreground);cursor:pointer;white-space:nowrap}.ib:hover{background:var(--muted)}.ib.pri{border-color:var(--primary);background:var(--primary);color:var(--primary-foreground)}.ib.pri:hover{opacity:.9}
.ib.on,.ib.pri.on{border-color:var(--green);background:#e9f2ed;color:var(--green);box-shadow:inset 0 0 0 1px var(--green)}.ib.on::before{content:"✓ "}
tr.qempty td{padding:40px 12px;text-align:center;color:var(--muted-foreground)}
body.noscroll{overflow:hidden}
.dlg{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-start;justify-content:center;padding:56px 16px;background:rgb(23 25 31/.45);overflow:auto}.dlg[hidden]{display:none}
.dlgbox{position:relative;width:min(1120px,100%);max-height:calc(100vh - 112px);display:flex;flex-direction:column;border-radius:10px;background:var(--card);box-shadow:0 24px 64px -12px rgb(16 24 40/.4);overflow:hidden}
.dlgh{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:60px;padding:0 16px 0 var(--spacing-card);border-bottom:1px solid var(--border)}.dlgh h2{margin:0;font-size:16px;font-weight:600;line-height:1.5}.dlgx{flex:none;width:30px;height:30px;border:0;border-radius:6px;background:none;color:var(--muted-foreground);cursor:pointer;font-size:14px}.dlgx:hover{background:var(--muted);color:var(--foreground)}.dlgx:hover{background:var(--muted);color:var(--foreground)}
.dlgc{flex:1;min-height:0;overflow:auto;padding:20px 0 8px}
.dno{font-weight:600;color:var(--foreground)}.dk{padding:1px 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);font-size:12px}
.ds{display:none}
.dmeta{margin:0 var(--spacing-card) 16px;display:grid;grid-template-columns:96px 1fr;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden;font-size:13.5px;line-height:1.6}.dmeta dt,.dmeta dd{padding:8px 12px;border-bottom:1px solid var(--border)}.dmeta dt:nth-last-of-type(1),.dmeta dd:last-of-type{border-bottom:0}.dmeta dt{background:var(--muted);color:var(--muted-foreground);border-right:1px solid var(--border)}.dmeta dd{margin:0}.dmeta code{font-size:12px}.dmeta .dim2{display:block;margin:0}
.dsec{margin:0 var(--spacing-card) 12px;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:auto}.dsec>table.dtbl{min-width:760px}.dsec h3{margin:0;padding:8px 12px;border-bottom:1px solid var(--border);background:var(--table-head);font-size:12.5px;font-weight:600;color:var(--muted-foreground)}.dsec>p,.dsec>ol,.dsec>dl{margin:0;padding:10px 12px}.dsec p{font-size:14px;line-height:1.7}.dsec>p+p{padding-top:0}.dsec .dim{font-size:13px;color:var(--muted-foreground)}
.dsec .idl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13.5px;line-height:1.65}.dsec .idl dt{color:var(--muted-foreground);white-space:nowrap}.dsec .idl dd{margin:0}
.dpg{display:flex;align-items:center;gap:12px;padding:10px 12px}.dpg p{flex:1;margin:0;padding:0;font-size:14px}.dact{display:flex;gap:8px}.dact .ib{min-width:72px;height:32px;padding:0 14px;font-size:14px}.dact .ib:last-child{margin-left:8px}
.dsec>table.dtbl{margin:0;clip-path:none;table-layout:fixed;font-size:13.5px}.dtbl th,.dtbl td{border-right:0;vertical-align:middle;padding:7px 12px}.dtbl th{height:34px;font-size:12.5px}.dtbl tr:last-child td{border-bottom:0}.dtbl tbody tr[data-open]{cursor:pointer}.dtbl tbody tr[data-open]:hover td{background:var(--nav-hover)}.dtbl col.c-no{width:64px}.dtbl col.c-st{width:112px}.dtbl col.c-kind{width:84px}.dtbl col.c-gd{width:110px}.dtbl col.c-dt{width:110px}
.dlist{padding-left:32px!important;font-size:14px;line-height:1.7}.dlist li{margin:3px 0}.dlist .qst{margin-right:8px;vertical-align:1px}.dlist .gd{margin-left:8px;font-size:12px}
.dver{list-style:none;padding-left:12px!important}.dver li{display:grid;grid-template-columns:auto auto 1fr;gap:4px 10px;margin:0 0 6px;font-size:13px}.dver b{font-weight:600}.dver span{color:var(--muted-foreground)}.dver p{margin:0;padding:0;font-size:13px}.dver small{display:block;color:var(--muted-foreground)}
.dft{display:flex;align-items:center;gap:12px;margin:4px var(--spacing-card) 0;padding:6px 0 0;font-size:12px;color:var(--muted-foreground)}.dft .ib{margin-left:auto}
.dlgf{flex:none;padding:12px var(--spacing-card);border-top:1px solid var(--border)}
.dlgb{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}.dlgb .ib{min-width:88px;height:34px;padding:0 14px;font-size:14px}.dlgb .bout{margin-left:auto;height:34px}.qcur{flex-basis:100%;font-size:13px;color:var(--green)}
.qansw{margin:0 0 12px}.qansw[hidden]{display:none}.qansw label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:var(--muted-foreground)}
.qansw textarea{display:block;width:100%;min-height:56px;padding:8px 10px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:14px;line-height:1.6;color:var(--foreground);resize:vertical;outline:none}.qansw textarea:focus-visible{border-color:#777d85;box-shadow:0 0 0 3px rgb(119 125 133/.2)}.qansw textarea.need{border-color:var(--destructive);box-shadow:0 0 0 3px rgb(160 58 46/.12)}
.qbtns{display:flex;gap:8px;margin-top:8px}.qbtns .bpri,.qbtns .bout{height:32px;font-size:13px}
.tray{position:relative;display:flex;align-items:center;gap:8px;margin-left:auto}.tray[hidden]{display:none}
.trn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 10px 0 14px;border:1px solid #cfe0d6;border-radius:var(--r-md);background:#eef6f1;color:var(--green);font:inherit;font-size:14px;cursor:pointer;white-space:nowrap}.trn b{font-weight:600}.trn svg{width:14px;height:14px}.trn[aria-expanded="true"] svg{transform:rotate(180deg)}
.trpop{position:absolute;top:calc(100% + 6px);right:0;z-index:30;width:min(520px,calc(100vw - 32px));padding:14px;border:1px solid var(--card-border);border-radius:var(--r-lg);background:var(--card);box-shadow:0 12px 32px -8px rgb(16 24 40/.28)}.trpop[hidden]{display:none}
.trpop ol{margin:0;padding:0 0 0 20px;max-height:50vh;overflow:auto;font-size:13px}.trpop li{position:relative;margin:0 0 10px;padding-right:28px}.trpop li b{font-weight:500}.trpop li p{margin:2px 0 0;color:var(--green)}
.trx{position:absolute;right:0;top:0;width:22px;height:22px;border:0;border-radius:99px;background:none;color:var(--muted-foreground);cursor:pointer}.trx:hover{background:var(--muted)}
.trf{display:flex;align-items:center;gap:12px;margin-top:4px;padding-top:10px;border-top:1px solid var(--border)}.trf p{flex:1;margin:0;font-size:12px;color:var(--muted-foreground)}.trf .bout{height:30px;font-size:13px}

.toast{bottom:auto;top:72px}
@media (max-width:767px){main{padding:16px}.card.certc{padding:16px}.certrow{gap:16px}.certn2{width:100%;justify-content:space-between}.cn{padding:0 12px;align-items:flex-start;border-left:0}.cn small{white-space:normal}.srch{width:100%}.srch input,.qansw textarea{font-size:16px}.qtool{padding:12px 16px}.qtw{margin:0 16px 16px}.tray{margin-left:0}.dlg{padding:0}.dlgbox{max-height:100vh;height:100vh;border-radius:0}.dlgc{padding:20px 16px 8px}.dlgf{padding:12px 16px 16px;border-radius:0}header{display:none}}
`;

const ICON = {
  todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/></svg>',
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
  flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="6" rx="1"/><rect x="15" y="14" width="6" height="6" rx="1"/><path d="M9 7h4a2 2 0 0 1 2 2v5"/></svg>',
  perm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1"/><rect x="15" y="12" width="7" height="6" rx="1"/><path d="M16.5 12v-2a2 2 0 0 1 4 0v2"/></svg>',
  rel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><path d="M9 6h6M18 9v6"/></svg>',
  rule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/></svg>',
  proto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  releases: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>'
};
// 選單照 lean-admin 的側欄（AppShell.vue）：群組（icon＋名字＋箭頭）底下是子項（縮排、沒有 icon）。
// 推論管理在最上面（人當產品經理，先看這裡）；三組是系統架構的三件事：資料、頁面、規則；版本在最下面。
const NAV_GROUPS = [
  ['總覽', 'overview', [['mod', '系統總覽'], ...(PROTO ? [['proto', '原型']] : [])]],
  ['系統', 'data', [['infer', '功能'], ['data', '資料'], ['page', '頁面'], ['perm', '權限'], ['rule', '規則']]],
];
const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

const html = `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(J.system.name)}｜系統架構</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>
<!-- 由 build.cjs 從 系統架構.json 產生；正本是 json，不手改這個檔 -->
<div class="shell">
<aside>
  <a class="brand" href="#/mod"><i>架</i><b>${esc(J.system.name)}${/[A-Za-z0-9]$/.test(J.system.name) ? ' ' : ''}架構</b></a>
  <nav>
${NAV_GROUPS.map(([g, icon, items]) => `    <div class="navg open"><button type="button" class="navh">${ICON[icon]}<span>${g}</span>${CHEV}</button><div class="navc">\n` + items.map(([id, name]) => id === 'proto' ? `      <a href="${PROTO}" target="_blank" rel="noopener" data-nav="proto">${name}<span class="ext">↗</span></a>` : `      <a href="#/${id}" data-nav="${id}">${name}${id === 'infer' && WAITF ? `<span class="nb hot">${WAITF}</span>` : ''}</a>`).join('\n') + `\n    </div></div>`).join('\n')}
    <a class="navtop" href="#/releases" data-nav="releases">${ICON.releases}<span>版本</span></a>
  </nav>
  <div class="foot">系統架構${LATEST ? ' · ' + esc(LATEST.v) : ''}</div>
</aside>
<div class="right">
  <header><button type="button" class="coll" id="coll" aria-label="收合側邊欄" title="收合側邊欄"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg></button>
  <div class="hr">${LATEST ? `<span>${esc(LATEST.v)} · ${esc(LATEST.date)}</span>` : ''}</div></header>
  <main>
<div class="ptitle"><h1 id="ptitle"></h1></div>
${modView}
${dataView}
${pageView}
${permView}
${ruleView}
${releasesView}
${inferView}
${J.data.map(dataDialog).join('\n')}
${J.pages.map(pageDialog).join('\n')}

  </main>
</div>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<script>
(function(){
  const views=[...document.querySelectorAll('.view[data-view]')], navs=[...document.querySelectorAll('nav a')], main=document.querySelector('main');
  const ptitle=document.getElementById('ptitle');
  // 舊網址：模組頁併進意圖、關係和流程併進資料、推論管理舊的頁籤
  const ALIAS={mods:'mod',rel:'data',flow:'data',todo:'infer',try:'infer','todo-rest':'infer','todo-done':'infer',eng:'infer',story:'infer'};
  document.querySelectorAll('nav .navh').forEach(b=>b.addEventListener('click',()=>b.parentNode.classList.toggle('open')));
  let route=function(){
    let p=(location.hash.replace(/^#\\/?/,'')||'mod').split('/');
    const relHash=p[0]==='rel'||(p[0]==='data'&&p[1]==='rel');
    if(ALIAS[p[0]]) p[0]=ALIAS[p[0]];
    // 功能和原則沒有自己的對話框：帶程式名就到帳本那一列（功能＝篩那個功能）
    if(p[0]==='rule'&&p[1]){ const c=p[1].replace(/^rule-/,''); history.replaceState(null,'','#/infer/'+c); p=['infer',c]; }
    if(p[0]==='infer'&&p[1]) p[1]=p[1].replace(/^story-/,'');
    if(p[0]==='data'){ if(relHash){ setDtab('rel'); p[1]=''; } else setDtab('list'); }   // 帶程式名的網址（#/data/quote）開的是列表上那一項的對話框
    let v=views.find(x=>x.dataset.view===p[0]); if(!v)v=views[0];
    ptitle.textContent=v.dataset.title||'';
    views.forEach(x=>x.hidden=x!==v);
    if(v.dataset.view==='infer'){ if(window.inferRoute) window.inferRoute(p[1],p[2]); } else if(window.openByCode) window.openByCode(p[1]);
    navs.forEach(a=>a.classList.toggle('on',a.dataset.nav===v.dataset.view));
    document.querySelectorAll('nav .navg').forEach(g=>{const on=!!g.querySelector('a.on'); g.classList.toggle('has-on',on); if(on) g.classList.add('open');});
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
    main.scrollTop=0;
    if(p[1]){const t=document.getElementById(p[1])||document.querySelector('[data-anchor="'+p[1]+'"]'); if(t){t.classList.add('hit'); t.scrollIntoView({block:'center'});}}
  }
  // 資料頁的兩個頁籤：只切顯示；換頁籤走網址（#/data、#/data/rel），上一頁才回得去
  const dtabs=[...document.querySelectorAll('.dtabs .tab')], dpanes=[...document.querySelectorAll('.view[data-view="data"] [data-pane]')];
  function setDtab(k){ dtabs.forEach(t=>{const on=t.dataset.dtab===k; t.classList.toggle('on',on); t.setAttribute('aria-selected',on);}); dpanes.forEach(x=>x.hidden=x.dataset.pane!==k); if(k==='rel'&&window.relFit) requestAnimationFrame(window.relFit); }
  dtabs.forEach(t=>t.addEventListener('click',()=>{ location.hash=t.dataset.dtab==='rel'?'#/data/rel':'#/data'; }));
  const relInits=[];
  document.querySelectorAll('.relwrap').forEach(wrap=>{
    const svg=wrap.querySelector('svg.relsvg'); const W=+svg.dataset.w, H=+svg.dataset.h; let vb=null;
    const set=()=>svg.setAttribute('viewBox',vb.join(' '));
    const fit=()=>{const r=svg.getBoundingClientRect(); if(!r.width) return false; const pad=30, side=330, aw=Math.max(200,r.width-side), s=Math.max((W+pad*2)/aw,(H+pad*2)/r.height,0.6); vb=[-pad,-pad,r.width*s,r.height*s]; set(); return true;};
    const zoomAt=(k,cx,cy)=>{const r=svg.getBoundingClientRect(); const px=vb[0]+(cx-r.left)/r.width*vb[2], py=vb[1]+(cy-r.top)/r.height*vb[3]; vb=[px-(px-vb[0])*k,py-(py-vb[1])*k,vb[2]*k,vb[3]*k]; set();};
    svg.addEventListener('wheel',e=>{e.preventDefault(); if(!vb&&!fit())return; zoomAt(e.deltaY>0?1.12:1/1.12,e.clientX,e.clientY);},{passive:false});
    let drag=null, moved=false;
    svg.addEventListener('mousedown',e=>{if(!vb&&!fit())return; drag={x:e.clientX,y:e.clientY,vb:vb.slice()};moved=false;svg.classList.add('drag');});
    window.addEventListener('mousemove',e=>{if(!drag)return; const r=svg.getBoundingClientRect(); const dx=(e.clientX-drag.x)/r.width*vb[2], dy=(e.clientY-drag.y)/r.height*vb[3]; if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>3)moved=true; vb=[drag.vb[0]-dx,drag.vb[1]-dy,vb[2],vb[3]]; set();});
    window.addEventListener('mouseup',()=>{if(drag){drag=null;svg.classList.remove('drag');}});
    wrap.querySelectorAll('.zoom button').forEach(b=>b.addEventListener('click',()=>{if(!vb&&!fit())return; const r=svg.getBoundingClientRect(); if(b.dataset.z==='fit')fit(); else zoomAt(b.dataset.z==='in'?1/1.3:1.3,r.left+r.width/2,r.top+r.height/2);}));
    const panel=wrap.querySelector('.relpanel'), hint=wrap.querySelector('.relhint');
    function focus(id){
      svg.classList.toggle('focus',!!id);
      svg.querySelectorAll('.on,.sel').forEach(x=>x.classList.remove('on','sel'));
      panel.querySelectorAll('.info').forEach(x=>x.hidden=x.dataset.info!==id); hint.hidden=!!id;
      if(!id) return;
      const nb=new Set([id]);
      svg.querySelectorAll('.ed,.el').forEach(x=>{if(x.dataset.f===id||x.dataset.t===id){x.classList.add('on');nb.add(x.dataset.f);nb.add(x.dataset.t);}});
      svg.querySelectorAll('.bx').forEach(x=>{if(nb.has(x.dataset.id))x.classList.add('on'); if(x.dataset.id===id)x.classList.add('sel');});
    }
    svg.addEventListener('click',e=>{if(moved)return; const b=e.target.closest('.bx'); focus(b?b.dataset.id:null);});
    panel.addEventListener('click',e=>{const a=e.target.closest('[data-go]'); if(!a)return; const id=a.dataset.go; if(svg.querySelector('.bx[data-id="'+id+'"]')) focus(id); else location.hash='#/data/d-row-'+id;});
    relInits.push(()=>{ if(!wrap.classList.contains('dim') && !vb) requestAnimationFrame(fit); });
  });
  window.relFit=()=>relInits.forEach(f=>f());
  { const r1=route; route=function(){r1(); const v=views.find(x=>!x.hidden); if(v.dataset.view==='data') window.relFit();}; }
  const setThh=()=>document.querySelectorAll('.view:not([hidden]) .tbl').forEach(t=>{const th=t.querySelector('th'); if(th&&th.offsetHeight)t.style.setProperty('--thh',th.offsetHeight+'px');});
  { const r2=route; route=function(){r2(); requestAnimationFrame(setThh);}; }
  // 框裡自己捲的表：表頭、表身拆成兩張表，共用欄寬；捲軸只在表身，表頭留一樣寬的空位，橫向跟著表身捲（照 top-admin 的表格）
  const splitHead=w=>{ if(w.dataset.split||!w.offsetWidth) return; const t=w.querySelector('table'); if(!t) return;
    const hr=t.tHead&&t.tHead.rows.length?t.tHead.rows[0]:[...t.rows].find(r=>r.querySelector('th')); if(!hr) return;
    let cg=t.querySelector('colgroup');
    if(!cg){ const ws=[...hr.cells].map(c=>c.getBoundingClientRect().width), tot=ws.reduce((a,b)=>a+b,0)||1; cg=document.createElement('colgroup'); ws.forEach(x=>{const c=document.createElement('col'); c.style.width=(x/tot*100)+'%'; cg.appendChild(c);}); t.insertBefore(cg,t.firstChild); Object.assign(t.style,{tableLayout:'fixed',width:'100%',minWidth:Math.round(tot)+'px'}); }
    const ht=document.createElement('table'); ht.className=t.className; ht.style.cssText=t.style.cssText; ht.appendChild(cg.cloneNode(true)); const hd=document.createElement('thead'); hd.appendChild(hr); ht.appendChild(hd); if(t.tHead&&!t.tHead.rows.length) t.tHead.remove();
    const hw=document.createElement('div'), bw=document.createElement('div'); hw.className='thw'; bw.className='tbw'; hw.appendChild(ht); while(w.firstChild) bw.appendChild(w.firstChild); w.append(hw,bw); w.classList.add('split'); w.dataset.split='1'; bw.style.setProperty('--thh','0px');
    bw.addEventListener('scroll',()=>{hw.scrollLeft=bw.scrollLeft;}); };
  window.ovSplit=splitHead;
  // 換頁時直接拆看得到的表；之後才出現的（頁籤切過去）等它有寬度再拆
  { const r3=route; route=function(){r3(); document.querySelectorAll('.view:not([hidden]) .qtw, .view.fill:not([hidden])>.tbl').forEach(splitHead);}; }
  { const ro=new ResizeObserver(es=>es.forEach(e=>{ if(e.contentRect.width) splitHead(e.target); })); document.querySelectorAll('.qtw, .view.fill>.tbl').forEach(w=>ro.observe(w)); }
  // 跳過來的那一列會反白；點其他地方就清掉（點同一個連結再亮一次）
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#/"]');
    if(a){ if(a.getAttribute('href')===location.hash) route(); return; }
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
  });
  // 複製：把要跟 AI 講的那句話放進剪貼簿，右下角浮一句「已複製」（按鈕上的字不換，才不會跳）
  const toast=document.getElementById('toast'); let tt=null;
  function copyText(t,msg){ t=t+String.fromCharCode(10);
    const done=()=>{toast.textContent=msg||'已複製，貼給 AI'; toast.hidden=false; clearTimeout(tt); tt=setTimeout(()=>{toast.hidden=true;},2200);};
    const old=()=>{const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); try{document.execCommand('copy');done();}catch(x){} a.remove();};
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done,old); else old(); }
  document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]'); if(!b) return; e.stopPropagation(); copyText(b.dataset.copy);});
  // ── 推論管理：照功能分段的表。點列開那一項（或那個功能）的對話框；鈕在列上也在對話框底下。回答收進「你的回答」，一次複製給 AI ──
  (function(){
    const root=document.querySelector('.view[data-view="infer"]'); if(!root){window.inferRoute=function(){};return;}
    const qcard=root.querySelector('.qcard'), NL=String.fromCharCode(10), VER=qcard.dataset.ver, KEY='ovAnswers:'+qcard.dataset.sys;
    const rows=[...qcard.querySelectorAll('tr.qi')], search=document.getElementById('qsearch'), qempty=qcard.querySelector('tr.qempty');
    const dlg=document.getElementById('dlg'), dlgc=document.getElementById('dlgc'), dlgb=document.getElementById('dlgb'), dlgt=document.getElementById('dlgt'), answ=document.getElementById('qansw'), ta=answ.querySelector('textarea');
    let cur=null, tray=[];
    try{tray=JSON.parse(localStorage.getItem(KEY)||'[]');}catch(e){}
    tray=tray.filter(a=>a.v===VER);   // 版本換了（AI 寫回會加一版）就清掉
    const tray$=document.getElementById('tray'), trn=document.getElementById('trn'), trlist=document.getElementById('trlist'), trpop=document.getElementById('trpop'), trtg=document.getElementById('trtoggle');
    const ansOf=code=>tray.find(x=>x.code===code);
    function save(){try{localStorage.setItem(KEY,JSON.stringify(tray));}catch(e){} renderTray(); mark();}
    const litIn=(scope,code)=>{ const a=ansOf(code); scope.querySelectorAll('[data-ans]').forEach(b=>b.classList.toggle('on',!!a&&b.textContent===a.label)); };
    function mark(){ rows.forEach(tr=>{ const a=ansOf(tr.dataset.code), s=tr.querySelector('.qa'); tr.classList.toggle('done',!!a); litIn(tr,tr.dataset.code);
        const shown=!!a&&![...tr.querySelectorAll('[data-ans]')].some(b=>b.classList.contains('on')); if(s){s.hidden=!shown; s.textContent=shown?a.label:'';} });
      if(cur){ litIn(dlgb,cur); dlgc.querySelectorAll('[data-open]').forEach(r=>{const a=ansOf(r.dataset.open), c=r.querySelector('.qa'); litIn(r,r.dataset.open); const bs=[...r.querySelectorAll('[data-ans]')]; const shown=!!a&&!bs.some(b=>b.classList.contains('on')); if(c){c.hidden=!shown; c.textContent=shown?a.label:'';}}); } }
    function renderTray(){ tray$.hidden=!tray.length; trn.textContent='你的回答 '+tray.length+' 項'; if(!tray.length){trpop.hidden=true; trtg.setAttribute('aria-expanded','false');}
      trlist.innerHTML=''; tray.forEach(a=>{const li=document.createElement('li'); const h=document.createElement('b'); h.textContent=a.head; const p=document.createElement('p'); p.textContent='→ '+a.ans; const x=document.createElement('button'); x.type='button'; x.className='trx'; x.textContent='✕'; x.setAttribute('aria-label','拿掉這一項'); x.onclick=()=>{tray=tray.filter(y=>y!==a); save();}; li.append(h,p,x); trlist.appendChild(li);}); }
    trtg.onclick=e=>{e.stopPropagation(); trpop.hidden=!trpop.hidden; trtg.setAttribute('aria-expanded',String(!trpop.hidden));}; trpop.addEventListener('click',e=>e.stopPropagation()); document.addEventListener('click',()=>{trpop.hidden=true; trtg.setAttribute('aria-expanded','false');});
    document.getElementById('trclear').onclick=()=>{tray=[]; save();};
    document.getElementById('trcopy').onclick=()=>copyText('我在推論管理的回答（系統架構 '+VER+'）：'+NL+tray.map((a,i)=>(i+1)+'. '+a.head+NL+'   → '+a.ans).join(NL),'已複製 '+tray.length+' 項，貼給 AI');
    const headOf=code=>{ const t=document.getElementById('dlg-'+code); return t&&t.dataset.head?t.dataset.head:code; };
    function put(code,label,ans){ tray=tray.filter(x=>x.code!==code); tray.push({v:VER,code:code,head:headOf(code),label:label,ans:ans}); save(); }
    function unput(code){ tray=tray.filter(x=>x.code!==code); save(); }
    // 表上永遠是全部功能，照裡面沒確定的項數排；只有搜尋（功能和它底下的東西都搜）
    // 同一種資料只有第一個看得到的列顯示資料名（不合併儲存格，橫線、滑過才不會斷）
    function regroup(){ const seen=new Set(); rows.forEach(tr=>{ const k=tr.dataset.d; const f=!tr.hidden&&!seen.has(k); if(!tr.hidden) seen.add(k); tr.classList.toggle('gfirst',f); }); }
    function filter(){ const q=(search.value||'').trim().toLowerCase(); let n=0; rows.forEach(tr=>{ const ok=!q||tr.dataset.q.indexOf(q)>=0; tr.hidden=!ok; if(ok)n++; }); qempty.hidden=!!n; regroup(); }
    search.addEventListener('input',filter);
    // 對話框（照 top-admin：標題固定、中間捲、底下鈕）：一項的、功能的、資料的、頁的，都用程式名開
    const onInfer=()=>!root.hidden;
    const curView=()=>{ const v=document.querySelector('.view[data-view]:not([hidden])'); return v?v.dataset.view:null; };
    function openDlg(code){ const t=document.getElementById('dlg-'+code); if(!t) return; cur=code; dlgc.innerHTML=''; dlgc.appendChild(t.content.cloneNode(true)); const h=dlgc.querySelector('h2.ds'); dlgt.textContent=h?h.textContent:''; if(h) h.remove(); answ.hidden=true; ta.value=''; ta.classList.remove('need');
      dlgb.innerHTML=''; const bt=document.getElementById('btn-'+code); if(bt) dlgb.appendChild(bt.content.cloneNode(true)); const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg; dlgb.appendChild(x);
      mark(); applyShow(); dlgc.classList.toggle('fflex',!!dlgc.querySelector('.fcard')); dlg.hidden=false; dlgc.querySelectorAll('.fpane:not([hidden])').forEach(p=>window.ovSplit&&window.ovSplit(p)); document.body.classList.add('noscroll'); dlgc.scrollTop=0; if(onInfer()) history.replaceState(null,'','#/infer/'+code); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v+'/'+code); } }
    function closeDlg(){ dlg.hidden=true; cur=null; document.body.classList.remove('noscroll'); if(onInfer()) history.replaceState(null,'','#/infer'); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v); } }
    document.querySelectorAll('tr.orow').forEach(tr=>tr.addEventListener('click',e=>{ if(e.target.closest('a,button')) return; openDlg(tr.dataset.code); }));
    window.openByCode=function(c){ if(!c){ if(!dlg.hidden) closeDlg(); return; } c=c.replace(/^(story|rule|page|d-row)-/,''); if(document.getElementById('dlg-'+c)) openDlg(c); else if(!dlg.hidden) closeDlg(); };
    qcard.addEventListener('click',e=>{ if(e.target.closest('button,a,input,textarea,label')) return; const tr=e.target.closest('tr.qi'); if(tr) openDlg(tr.dataset.code); });
    document.getElementById('dlgx').onclick=closeDlg; dlg.addEventListener('click',e=>{if(e.target===dlg) closeDlg();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.hidden) closeDlg();});
    // 對話框裡：點功能底下那一項→換一個對話框；其他 #/ 連結→關掉再跳
    // 功能對話框：全部／未確認（藏起你已確認的列；一頁都確認過就寫一句）。選了記在這個瀏覽器
    let onlyOpen=false; try{ onlyOpen=localStorage.getItem('ovOnlyOpen')==='1'; }catch(e){}
    function applyShow(){ dlgc.querySelectorAll('[data-fshow]').forEach(b=>b.classList.toggle('on',(b.dataset.fshow==='open')===onlyOpen)); dlgc.querySelectorAll('.fpane').forEach(p=>{ let n=0; p.querySelectorAll('tbody tr').forEach(tr=>{ const ok=!!tr.querySelector('.qst.st-ok'); tr.hidden=onlyOpen&&ok; if(!tr.hidden) n++; }); p.querySelectorAll('table').forEach(t=>{ t.hidden=!n; }); const d=p.querySelector('.fdone'); if(d) d.hidden=!!n; }); }
    dlgc.addEventListener('click',e=>{ const b=e.target.closest('[data-fshow]'); if(!b) return; onlyOpen=b.dataset.fshow==='open'; try{ localStorage.setItem('ovOnlyOpen',onlyOpen?'1':'0'); }catch(err){} applyShow(); });
    // 功能對話框的頁籤
    dlgc.addEventListener('click',e=>{ const t=e.target.closest('[data-ftab]'); if(!t) return; dlgc.querySelectorAll('[data-ftab]').forEach(x=>x.classList.toggle('on',x===t)); dlgc.querySelectorAll('[data-fpane]').forEach(p=>{ p.hidden=p.dataset.fpane!==t.dataset.ftab; if(!p.hidden&&window.ovSplit) window.ovSplit(p); }); });
    dlgc.addEventListener('click',e=>{ if(e.target.closest('button[data-ans],button[data-copy],textarea,[data-ftab],[data-fshow]')) return; const o=e.target.closest('[data-open]'); if(o){ e.preventDefault(); openDlg(o.dataset.open); return; }
      const a=e.target.closest('a[href^="#/"]'); if(a) closeDlg(); });
    // 回答鈕：列上或對話框裡。要寫一句的，開那一項的對話框、打開底下的文字框
    document.addEventListener('click',e=>{ const b=e.target.closest('[data-ans]'); if(!b||!(root.contains(b)||dlg.contains(b))) return; const tr=b.closest('tr[data-code]'); const code=tr?tr.dataset.code:cur; if(!code) return;
      if(!b.dataset.need){ if(b.classList.contains('on')) unput(code); else put(code,b.textContent,b.dataset.ans); return; }
      if(cur!==code) openDlg(code); answ.hidden=false; answ.dataset.say=b.dataset.ans; answ.dataset.label=b.textContent; ta.placeholder=b.dataset.ans; ta.value=''; ta.focus(); });
    answ.addEventListener('click',e=>{ const ok=e.target.closest('[data-ok]'), no=e.target.closest('[data-cancel]'); if(!ok&&!no) return; if(no){answ.hidden=true; return;}
      const t=ta.value.trim(); if(!t){ta.classList.add('need'); ta.focus(); return;} put(cur,answ.dataset.label,answ.dataset.say+t); answ.hidden=true; });
    ta.addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)) answ.querySelector('[data-ok]').click(); });
    // 路由：#/infer、#/infer/<程式名>（舊的 #/infer/<頁籤>/<程式名> 也認）
    window.inferRoute=function(a,b){ const ks=['all','wait','ask','ai','ok']; const code=ks.includes(a)?b:a;
      if(code&&document.getElementById('dlg-'+code)) openDlg(code); else if(!dlg.hidden) closeDlg(); };
    renderTray(); mark(); filter();
  })();
  // 側欄收合（照 lean-admin：記在 localStorage）
  const shell=document.querySelector('.shell'), coll=document.getElementById('coll');
  const setColl=c=>{shell.classList.toggle('collapsed',c); coll.setAttribute('aria-label',c?'展開側邊欄':'收合側邊欄'); coll.title=coll.getAttribute('aria-label');};
  try{ setColl(localStorage.getItem('ovSidebar')==='0'); }catch(e){}
  coll.addEventListener('click',()=>{const c=!shell.classList.contains('collapsed'); setColl(c); try{localStorage.setItem('ovSidebar',c?'0':'1');}catch(e){}});
  window.addEventListener('hashchange',route); route();
})();
</script>
</body></html>
`;
const htmlOut = html.replace(/<td rowspan="(\d+)"([^>]*)>([\s\S]*?)<\/td>/g, (m0, n, attrs, inner) => +n > 1 ? `<td rowspan="${n}"${attrs}><div class="stk">${inner}</div></td>` : m0);
fs.writeFileSync(out, htmlOut);
const nCls = k => J.data.filter(d => DCLASS[d.id] === k).length;
console.log(`出 ${out}：主要資料 ${nCls('main')} 種、被選來用的 ${nCls('pick')} 種、過程中產生的 ${nCls('made')} 種，${J.stories.length} 個功能、${J.data.length} 種資料、${nPages} 頁（不含互動元件）\nAI 自主推論：${CERT.ask} 項（工程決定 ${INF.filter(r => r.eng && r.state === 'ask').length} 項、數值 ${todoNums.length} 個）；AI 有據推論：${CERT.ai} 項；你已確認：${CERT.ok} 項。做出來了、你還沒走過的功能 ${fnBuilt.length} 個`);
// 狀態名是階段：兩到四個字、不帶「了」。超過或帶了就提醒（不擋，名字要人定）
{ const bad = J.data.flatMap(d => (d.states || []).filter(o => [...o.text].length > 4 || /了/.test(o.text)).map(o => `${d.name}「${o.text}」`)); if (bad.length) console.log(`提醒：這些狀態名不像階段，問人這一行叫什麼：${bad.join('、')}`); }
// 系統總覽的上限：一套簡易後台二到五種主要資料。超過就提醒：先問是不是該切成兩套系統（功能條數不設上限）
if (nCls('main') > 5) console.log(`提醒：主要資料 ${nCls('main')} 種，系統總覽講不完；問人是不是該切成兩套系統`);
