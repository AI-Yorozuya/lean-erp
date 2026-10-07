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

// ── 一個東西一個名字：資料、頁、步驟、原則的 id 全站不重名，重了不出頁 ──
(function checkNames() {
  const seen = new Map(), dup = [];
  (J.flows || []).forEach(f => { const d = (J.data || []).find(x => x.id === f.data); f.steps.forEach(st => ['from', 'to'].forEach(k => { if (st[k] && !(d && d.states.some(o => o.id === st[k]))) dup.push(`流程 ${f.data} 的步驟 ${st.id} 寫的狀態 ${st[k]} 不在 ${f.data} 的狀態選項裡`); })); });
  // 「誰」可以是系統：沒有人按、時間到了或某件事發生了才做的步驟，走系統道（lane: "system"），一定要寫 when
  if ((J.roles || []).some(r => r.id === 'system')) dup.push('角色 id 不能叫 system（保留給系統道）');
  (J.flows || []).forEach(f => f.steps.forEach(st => {
    if (st.lane !== 'system' && !(J.roles || []).some(r => r.id === st.lane)) dup.push(`流程 ${f.data} 的步驟 ${st.id} 的 lane ${st.lane} 不是角色 id，也不是 system`);
    if (!(f.lanes || []).includes(st.lane)) dup.push(`流程 ${f.data} 的步驟 ${st.id} 的 lane ${st.lane} 不在這條流程的 lanes 裡`);
    if (st.lane === 'system' && !st.when) dup.push(`流程 ${f.data} 的系統步驟 ${st.id} 沒寫 when（什麼時候做）`);
    if (st.lane === 'system' && st.page) dup.push(`流程 ${f.data} 的系統步驟 ${st.id} 不是人按的，不寫 page`);
  }));
  // AI 推的每一項都要寫為什麼這樣推：人沒有原因就判斷不了對不對
  const noWhy = c => c && typeof c === 'object' && c.mark === 'ai' && !String(c.tag || '').replace(/^AI 推的[，,]?\s*待確認[：:]?\s*/, '').trim();
  // 工程決定（AI 定的）：只能標在原則上，四格決定紀錄（情況、我這樣做、另一種做法、為什麼）和知識點都要有
  const WHY_KEYS = ['situation', 'chose', 'alt', 'reason'];
  const badWhy = x => !x.why || typeof x.why !== 'object' || WHY_KEYS.some(k => !String(x.why[k] || '').trim());
  ['stories', 'data', 'pages'].forEach(k => (J[k] || []).forEach(x => { if (x.mark === 'eng') dup.push(`${x.id} 標了 eng：工程決定只能標在原則上`); (x.fields || []).forEach(f => { if (f && f.mark === 'eng') dup.push(`${x.id}.${f.id} 標了 eng：工程決定只能標在原則上`); }); }));
  (J.principles || []).forEach(p => { if (p.mark === 'eng') { if (badWhy(p)) dup.push(`工程決定 ${p.id} 的 why 要有四格：situation、chose、alt、reason`); if (!String(p.kp || '').trim()) dup.push(`工程決定 ${p.id} 沒寫 kp（對到哪個觀念）`); } });
  // 人決定過的（dec）要留得住來龍去脈：有 why 就檢查四格齊；沒有 why 的舊資料只靠 tag，產生器提醒
  (J.principles || []).concat(J.stories || []).forEach(x => { if (x.mark === 'dec' && x.why && badWhy(x)) dup.push(`${x.id} 的 why 四格要齊：situation、chose、alt、reason`); });
  (J.data || []).forEach(d => { if (noWhy(d)) dup.push(`資料 ${d.id} 標了 AI 推的，但沒寫為什麼這樣推（tag 寫「AI 推的，待確認：原因」）`); (d.fields || []).forEach(f => { if (noWhy(f)) dup.push(`${d.id}.${f.id || f.text} 標了 AI 推的，但沒寫為什麼這樣推`); }); });
  (J.pages || []).forEach(p => { if (noWhy(p)) dup.push(`頁 ${p.id} 標了 AI 推的，但沒寫為什麼這樣推`); });
  { const codes = new Set(), items = [];
    (J.data || []).forEach(d => { codes.add(d.id); items.push([d.id, d]); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { codes.add(`${d.id}.${f.id}`); items.push([`${d.id}.${f.id}`, f]); } }); });
    (J.pages || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); }); (J.principles || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); });
    items.forEach(([c, x]) => { if (x.sure && !['有把握', '沒把握'].includes(x.sure)) dup.push(`${c} 的 sure 只能寫「有把握」或「沒把握」`); if (x.weight && !['重', '輕'].includes(x.weight)) dup.push(`${c} 的 weight 只能寫「重」或「輕」`); });
    (J.principles || []).forEach(p => { if (p.data && !(J.data || []).some(d => d.id === p.data)) dup.push(`原則 ${p.id} 的 data 寫 ${p.data}，沒有這種資料`); });
    (J.numbers || []).forEach(x => { if (!x.id || !x.text) dup.push('numbers 每一筆都要有 id 和 text'); else if (codes.has(x.id)) dup.push(`numbers 的 ${x.id} 跟別的東西重名`); if (x.data && !(J.data || []).some(d => d.id === x.data)) dup.push(`numbers 的 ${x.id} 的 data 寫 ${x.data}，沒有這種資料`); }); }
  (J.principles || []).forEach(p => { if (noWhy(p)) dup.push(`原則 ${p.id || p.text} 標了 AI 推的，但沒寫為什麼這樣推`); });
  // 權限的範圍：同一頁、不同角色、看得到哪幾筆
  (J.pages || []).forEach(p => Object.keys(p.scope || {}).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`頁 ${p.id} 的 scope 寫到的角色 ${r} 不存在`); }));
  const add = (id, what) => { if (!id) return; if (seen.has(id)) dup.push(`${id}（${seen.get(id)} 與 ${what}）`); else seen.set(id, what); };
  (J.roles || []).forEach(r => add(r.id, '角色 ' + r.name));
  (J.modules || []).forEach(m => add(m.id, '模組 ' + m.name));
  (J.data || []).forEach(d => add(d.id, '資料 ' + d.name));
  (J.pages || []).forEach(p => add(p.id, '頁 ' + p.name));
  (J.flows || []).forEach(f => f.steps.forEach(st => add(st.id, '步驟 ' + st.label)));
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

const dataOf = m => J.data.filter(d => d.module === m.id);
const pagesOf = m => J.pages.filter(p => dataOf(m).some(d => d.id === p.data));
const KIND = { list: '列表頁', detail: '詳細頁', widget: '互動元件', report: '報表頁' };
const pageById = id => byId(J.pages, id);
const prinOf = m => J.principles.filter(p => p.module === m.id);
const flowsOf = m => (J.flows || []).filter(f => dataOf(m).some(d => d.id === f.data));
const pageCount = m => pagesOf(m).filter(p => p.kind !== 'widget').length;
const moduleOfData = id => J.modules.find(m => dataOf(m).some(d => d.id === id));

// ── 2. 流程層：泳道圖（只有帶狀態的資料才畫） ──
let MK = 0;
function swimlane(f) {
  const mk = 'la' + (++MK);
  // 直的泳道：角色是欄，步驟往下走（流程長就往下長）
  const lanes = f.lanes, LW = 300, LG = 6, Y0 = 16, RH = 96, BW = 200, BH = 46;
  const laneX = id => lanes.indexOf(id) * (LW + LG);
  const steps = f.steps.map(s => ({ ...s }));
  const S = id => steps.find(s => s.id === id);
  const taken = new Set();  // 同一道、同一列只放一個方塊：分岔出來的步驟往下排
  steps.forEach((s, i) => { const prev = s.after ? S(s.after) : steps[i - 1]; s.prev = prev; s.row = s.row != null ? s.row : (prev ? prev.row + 1 : 0); while (taken.has(s.lane + ':' + s.row)) s.row++; taken.add(s.lane + ':' + s.row); });
  const nrow = Math.max(...steps.map(s => s.row)) + 1;
  const VH = 40 + Y0 + nrow * RH;
  steps.forEach(s => { s.x = laneX(s.lane) + (LW - BW) / 2; s.y = 40 + Y0 + s.row * RH; s.cx = s.x + BW / 2; s.cy = s.y + BH / 2; });
  const states = byId(J.data, f.data).states || [];
  const stTxt = s => { const o = states.find(o => o.id === s.to); return o ? o.text : s.to; };
  const VW = Math.max(lanes.length * (LW + LG) - LG, ...steps.filter(s => s.to).map(s => s.cx + 8 + cjkW(stTxt(s), 11) + 20 + 8));
  let g = `<svg viewBox="0 0 ${VW} ${VH}" width="${VW}" role="img" aria-label="泳道圖：${esc(byId(J.data, f.data).name)}">
<defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs>\n`;
  lanes.forEach(id => { const L = LANE[id]; g += `<rect x="${laneX(id)}" y="0" width="${LW}" height="${VH}" fill="${L.bg}" rx="6"/><text x="${laneX(id) + LW / 2}" y="26" text-anchor="middle" font-size="14" font-weight="700" fill="${L.c}">${esc(L.name)}</text>\n`; });
  g += `<g font-size="13" font-weight="600" fill="#0f172a">`;
  for (const s of steps) {
    const L = LANE[s.lane];
    g += `<rect x="${s.x}" y="${s.y}" width="${BW}" height="${BH}" rx="6" fill="#fff" stroke="${L.c}" stroke-width="1.5"${s.dashed ? ' stroke-dasharray="4 3"' : ''}/>`;
    if (s.page) { const pg = pageById(s.page); g += `<text x="${s.cx}" y="${s.y + 20}" text-anchor="middle">${esc(s.label)}</text><text x="${s.cx}" y="${s.y + 36}" text-anchor="middle" font-size="10" font-weight="400" fill="#64748b">${esc(pg ? pg.name : s.page)}</text>`; }
    else if (s.when) g += `<text x="${s.cx}" y="${s.y + 20}" text-anchor="middle">${esc(s.label)}</text><text x="${s.cx}" y="${s.y + 36}" text-anchor="middle" font-size="10" font-weight="400" fill="#64748b">${esc(s.when)}</text>`;
    else g += `<text x="${s.cx}" y="${s.cy + 5}" text-anchor="middle">${esc(s.label)}</text>`;
  }
  g += `</g>\n<g fill="none" stroke="#64748b" stroke-width="1.5" stroke-linejoin="round" marker-end="url(#${mk})">`;
  const side = {};
  for (const s of steps) {
    const p = s.prev; if (!p) continue;
    if (p.lane === s.lane && s.row === p.row + 1) g += `<path d="M${p.cx} ${p.y + BH} L${s.cx} ${s.y - 2}"/>`;
    else if (p.lane === s.lane) { const k = side[p.id] = (side[p.id] || 0) + 1, x = p.x - 12 - k * 9; g += `<path d="M${p.x} ${p.cy + (k - 1) * 6} H${x} V${s.cy} H${s.x - 2}"/>`; }
    else { const right = s.cx > p.cx, ch = right ? s.x - 22 : s.x + BW + 22, y1 = p.y + BH + 8, y2 = s.y - 14;
      g += s.row === p.row + 1 ? `<path d="M${p.cx} ${p.y + BH} V${y2} H${s.cx} V${s.y - 2}"/>` : `<path d="M${p.cx} ${p.y + BH} V${y1} H${ch} V${y2} H${s.cx} V${s.y - 2}"/>`; }
  }
  g += `</g>\n<g font-size="11" fill="#0f172a">`;
  for (const s of steps) {
    if (!s.to) continue;
    const txt = stTxt(s);
    // 按下這顆之後才進這個狀態：標籤壓在它下面那段線的正中間
    const nx = steps.find(t => t.prev === s && t.lane === s.lane);
    const w = cjkW(txt, 11) + 20, x = s.cx - w / 2, y = (nx ? (s.y + BH + nx.y) / 2 : s.y + BH + (RH - BH) / 2) - 9;
    if (!nx) g += `<path d="M${s.cx} ${s.y + BH} L${s.cx} ${y}" stroke="#64748b" stroke-width="1.5" fill="none"/>`;
    g += `<rect x="${x}" y="${y}" width="${w}" height="18" rx="9" fill="#fff" stroke="${s.lock ? '#c2410c' : '#e2e8f0'}"/><text x="${x + w / 2}" y="${y + 13}" text-anchor="middle"${s.lock ? ' fill="#c2410c"' : ''}>${esc(txt)}</text>`;
  }
  g += `</g></svg>`;
  return { svg: g, steps };
}

function flowBlock(f) {
  const dn = byId(J.data, f.data);
  return `<h4 class="ftitle">${esc(dn.name)}<code>${esc(dn.id)}</code></h4><div class="lane">${swimlane(f).svg}</div>`;
}
// ── 資料關係圖：一張圖畫完所有資料。方塊＝資料（名字加欄位），線＝誰引用誰，線旁一句白話 ──
function dataMap(m) {
  const mk = 'dh' + (++MK);
  // 一模組一張圖。方塊＝資料；線＝誰引用誰（直角走、線在方塊底下）。
  // 小圖（≤6 種資料、每個方塊進線 ≤2）線旁直接寫白話；大圖改成線上編號，白話列在圖底下。
  const own = dataOf(m);
  const ext = [];
  for (const d of own) for (const r of (d.refs || [])) { const t = byId(J.data, r.to); if (t && !own.includes(t) && !ext.includes(t)) ext.push(t); }
  const DATA = [...own, ...ext.map(t => ({ id: t.id, name: t.name, fields: [], refs: [], ghost: true, module: t.module }))];
  const has = id => DATA.some(d => d.id === id);
  const edges = [];
  for (const d of own) for (const r of (d.refs || [])) if (has(r.to) && r.to !== d.id) edges.push({ from: d.id, to: r.to, text: r.text, part: !!r.part });
  const selfRefs = own.flatMap(d => (d.refs || []).filter(r => r.to === d.id).map(r => ({ d, r })));
  const parentOf = {}; for (const e of edges) if (e.part && !parentOf[e.from]) parentOf[e.from] = e.to;
  // 深度：沒引用別人的排左；遇到循環就停（visiting）
  const depth = {}, visiting = new Set();
  const dep = id => {
    if (depth[id] != null) return depth[id];
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const outs = edges.filter(e => e.from === id && !e.part);
    let d = outs.length ? 1 + Math.max(...outs.map(e => dep(e.to))) : 0;
    if (parentOf[id]) d = Math.max(d, dep(parentOf[id]));
    visiting.delete(id); depth[id] = d; return d;
  };
  DATA.forEach(d => dep(d.id));
  const cols = {}, placed = new Set();
  const place = d => { if (placed.has(d.id)) return; placed.add(d.id); (cols[depth[d.id]] = cols[depth[d.id]] || []).push(d); DATA.filter(x => parentOf[x.id] === d.id).forEach(place); };
  DATA.filter(d => !parentOf[d.id]).forEach(place); DATA.forEach(place);
  const inCount = {}; edges.forEach(e => { inCount[e.to] = (inCount[e.to] || 0) + 1; });
  const numbered = own.length > 6 || Object.values(inCount).some(n => n > 2);
  const W = 240, LH = 20, PAD = 12, HEAD = 34, ROWGAP = numbered ? 40 : 56, TOP = 16;
  const GAP = numbered ? 400 : 560;
  const hOf = d => d.ghost ? HEAD : HEAD + PAD + Math.max(d.fields.length, 1) * LH;
  const box = {}, colH = {};
  const maxDepth = Math.max(...Object.keys(cols).map(Number));
  for (const [k, list] of Object.entries(cols)) colH[k] = list.reduce((n, d) => n + hOf(d), 0) + (list.length - 1) * ROWGAP;
  const totalH = Math.max(...Object.values(colH));
  for (const [k, list] of Object.entries(cols)) {
    let y = TOP + (numbered ? 0 : (totalH - colH[k]) / 2);
    for (const d of list) { box[d.id] = { x: 60 + (maxDepth - (maxDepth - k)) * GAP, y, w: W, h: hOf(d) }; y += hOf(d) + ROWGAP; }
  }
  const VW = 60 + maxDepth * GAP + W + (numbered ? 60 : 420), VH = TOP + totalH + 16;
  let lines = '', labels = '', boxes = '';
  const list = [];
  // 出線：從來源左緣均分出發；進線：在目標右緣均分落點
  const outs = {}, ins = {};
  edges.filter(e => !e.part || box[e.to].x !== box[e.from].x).forEach(e => { (outs[e.from] = outs[e.from] || []).push(e); (ins[e.to] = ins[e.to] || []).push(e); });
  for (const arr of Object.values(ins)) arr.sort((p, q) => box[p.from].y - box[q.from].y);
  const label = (x, y, text, anchor) => { const tw = cjkW(text, 11) + 16; const lx = anchor === 'end' ? x - tw : x; return `<rect x="${lx}" y="${y - 10}" width="${tw}" height="20" rx="4" fill="#fff" stroke="#e2e8f0"/><text x="${lx + tw / 2}" y="${y + 4}" text-anchor="middle" font-size="11" fill="#0f172a">${esc(text)}</text>\n`; };
  const badge = (x, y, n) => `<circle cx="${x}" cy="${y}" r="9" fill="#fff" stroke="#64748b"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">${n}</text>`;
  for (const [from, arr] of Object.entries(outs)) {
    const a = box[from];
    arr.sort((p, q) => box[p.to].y - box[q.to].y).forEach((e, i) => {
      const b = box[e.to], k = ins[e.to].indexOf(e), nIn = ins[e.to].length;
      const y1 = a.y + a.h * (i + 1) / (arr.length + 1);
      const y2 = b.y + (numbered ? Math.min(b.h - 8, 14 + k * 22) : b.h * (k + 1) / (nIn + 1));
      const x2 = b.x + b.w + 2, jx = a.x - 24 - i * 8;
      lines += `<path d="M${a.x} ${y1} L${jx} ${y1} L${jx} ${y2} L${x2} ${y2}" fill="none" stroke="#64748b" stroke-width="1.5" marker-end="url(#${mk})"/>`;
      if (numbered) { list.push(e); labels += badge(x2 + 20, y2, list.length); }
      else labels += label(x2 + 12, y2 - 16, e.text, 'start');
    });
  }
  // 從屬：子資料在母資料正下方，線走左邊空白，不穿過兄弟方塊
  const kids = {};
  edges.filter(e => e.part && box[e.to].x === box[e.from].x).forEach(e => (kids[e.to] = kids[e.to] || []).push(e));
  for (const [pid, arr] of Object.entries(kids)) {
    const pb = box[pid];
    arr.forEach((e, i) => {
      const cb = box[e.from], x = pb.x - 12 - i * 6, yc = cb.y + 17, yp = pb.y + pb.h - 10 - i * 6;
      lines += `<path d="M${cb.x} ${yc} L${x} ${yc} L${x} ${yp} L${pb.x - 2} ${yp}" fill="none" stroke="#64748b" stroke-width="1.5" marker-end="url(#${mk})"/>`;
      if (numbered) { list.push(e); labels += badge(x, (yc + yp) / 2, list.length); }
      else labels += label(pb.x + 16, (pb.y + pb.h + cb.y) / 2, e.text, 'start');
    });
  }
  for (const d of DATA) {
    const b = box[d.id];
    if (d.ghost) { const mm = byId(J.modules, d.module); boxes += `<g><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/><text x="${b.x + 12}" y="${b.y + 22}" font-size="14" font-weight="700" fill="#64748b">${esc(d.name)}</text><text x="${b.x + b.w - 12}" y="${b.y + 22}" text-anchor="end" font-size="11" fill="#94a3b8">${esc(mm ? mm.name : '')}</text></g>\n`; continue; }
    boxes += `<g id="dm-${d.id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#f8fafc" stroke="#059669" stroke-width="1.5"/>`;
    boxes += `<text x="${b.x + 12}" y="${b.y + 22}" font-size="14" font-weight="700" fill="#059669">${esc(d.name)}</text><text x="${b.x + b.w - 12}" y="${b.y + 22}" text-anchor="end" font-size="11" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#64748b">${esc(d.id)}</text>`;
    boxes += `<line x1="${b.x}" y1="${b.y + HEAD}" x2="${b.x + b.w}" y2="${b.y + HEAD}" stroke="#e2e8f0"/>`;
    d.fields.forEach((f, i) => { const c = cell(f); const col = c.mark === 'ai' ? '#8a94a6' : c.mark === 'dec' ? '#c2410c' : '#0f172a'; boxes += `<text x="${b.x + 12}" y="${b.y + HEAD + PAD + i * LH + 2}" font-size="12" fill="${col}">${esc(c.text)}</text>`; });
    boxes += `</g>\n`;
  }
  const svg = `<svg viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}" role="img" aria-label="資料關係圖"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs>\n${lines}\n${boxes}\n${labels}</svg>`;
  const legend = list.length ? `<ol class="rels">${list.map(e => `<li><b>${esc(byId(J.data, e.from).name)} → ${esc(byId(J.data, e.to).name)}</b>：${esc(e.text)}</li>`).join('')}</ol>` : '';
  const selfs = selfRefs.length ? `<ul class="note" style="padding-left:18px">${selfRefs.map(({ d, r }) => `<li>${esc(d.name)} → ${esc(d.name)}：${esc(r.text)}</li>`).join('')}</ul>` : '';
  return svg + legend + selfs;
}

const sub = (m, k) => `<h3 id="${k}-${m.id}">${esc(m.name)}</h3>`;
const tdc = c => { c = cell(c); return `<td class="${c.mark || 'src'}">${esc(c.text)}${c.tag ? `<span class="tag">${esc(c.tag)}</span>` : ''}</td>`; };

// ── 資料頁：先一張表條列所有資料，再一模組一張卡畫關係 ──
const optText = o => typeof o === 'object' ? o.text : o;
const fieldRows = d => d.fields.map(f => { const c = cell(f); const st = c.options || null; return { c, st, n: st && st.length ? st.length : 1 }; });
const TYPES = ['文字', '數字', '金額', '日期', '選項', '是否', '引用'];
const typeCell = c => c.type ? esc(c.type) : '<span class="none">—</span>';
const optCell = (r, k) => {
  if (r.st) return esc(optText(r.st[k]));
  if (r.c.ref) { const t = byId(J.data, r.c.ref); return `<a class="lnk" href="#/data/d-row-${esc(r.c.ref)}">${esc(t ? t.name : r.c.ref)}</a>`; }
  return '';
};
// 範圍：數字與金額才有（最小、最大、小數位）；有寫才顯示。要人定的數字另外列在 numbers
const isNum = c => c.type === '數字' || c.type === '金額';
const rangeCell = c => { if (!isNum(c) || c.calc) return ''; const bits = [];
  if (c.min != null && c.max != null) bits.push(`${c.min}～${c.max}`); else if (c.min != null) bits.push(`最小 ${c.min}`); else if (c.max != null) bits.push(`最大 ${c.max}`);
  if (c.decimals != null) bits.push(+c.decimals === 0 ? '整數' : `小數 ${c.decimals} 位`);
  return esc(bits.join('、')); };
const noteCell = c => [c.calc ? (typeof c.calc === 'string' ? `系統算出：${c.calc}` : '系統算出') : '', c.mark && c.mark !== 'src' && c.tag ? c.tag : ''].filter(Boolean).map(x => `<small>${esc(x)}</small>`).join('<br>');
const dataTable = `<div class="card tbl"><table>
<tr><th class="mcol">模組</th><th>資料</th><th>欄位</th><th>型別</th><th class="c">必填</th><th class="c">唯一</th><th>範圍</th><th>選項</th><th>備註</th><th>程式名</th></tr>
${(() => { const cnt = {}; J.data.forEach(d => { const id = moduleOfData(d.id).id; cnt[id] = (cnt[id] || 0) + fieldRows(d).reduce((n, r) => n + r.n, 0); }); const seen = new Set(); return J.data.map(d => { const m = moduleOfData(d.id); const firstM = !seen.has(m.id); seen.add(m.id); const FR = fieldRows(d); const dn = FR.reduce((n, r) => n + r.n, 0); let out = [], first = true;
  for (const r of FR) for (let k = 0; k < r.n; k++) {
    let row = `<tr${first ? ` id="d-row-${d.id}"` : ''}${k === 0 && r.c.id ? ` data-anchor="f-${d.id}.${r.c.id}"` : ''} data-m="${m.id}">`;
    if (first && firstM) row += `<td rowspan="${cnt[m.id]}" class="grp">${esc(m.name)}</td>`;
    if (first) row += `<td rowspan="${dn}" class="key ${d.mark || 'src'}"${d.mark && d.mark !== 'src' && d.tag ? ` title="${esc(d.tag)}"` : ''}>${esc(d.name)}</td>`;
    const mk = r.c.mark || 'src';
    if (k === 0) row += `<td rowspan="${r.n}" class="${mk} nowrap">${esc(r.c.text)}</td><td rowspan="${r.n}" class="nowrap">${typeCell(r.c)}</td><td rowspan="${r.n}" class="c">${r.c.required ? '✓' : ''}</td><td rowspan="${r.n}" class="c">${r.c.unique ? '✓' : ''}</td><td rowspan="${r.n}" class="nowrap">${rangeCell(r.c)}</td>`;
    row += `<td class="nowrap">${optCell(r, k)}</td>`;
    if (k === 0) row += `<td rowspan="${r.n}" class="${mk}">${noteCell(r.c)}</td><td rowspan="${r.n}" class="code">${esc(d.id)}${r.c.id ? '.' + esc(r.c.id) : ''}</td>`;
    out.push(row + '</tr>'); first = false;
  }
  return out.join('\n'); }).join('\n'); })()}
<tr class="emptyrow" hidden><td colspan="99">沒有資料</td></tr>
</table></div>`;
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
const stChip = st => { const [k, t] = storyState(st); return `<span class="st ${k}">${esc(t)}</span>`; };
const storyRules = st => J.principles.filter(p => p.story === st.id);
const storyOf = x => x && x.story ? byId(J.stories, x.story) : null;
// 顯示的順序：先照模組，同一個模組裡同一個人做的排在一起；編號照這個順序，給人指著講用
const roleIdx = id => { const i = J.roles.findIndex(r => r.id === id); return i < 0 ? 999 : i; };
// 功能屬於哪個模組：自己寫了 module 就照寫的；沒寫就看它用到的第一個列表頁或詳細頁管哪種資料
const storyModule = st => byId(J.modules, st.module) || (() => { const ps = storyPages(st), p = ps.find(x => x.kind !== 'widget') || ps[0]; return (p && moduleOfData(p.data)) || J.modules[0]; })();
const ST = J.stories.map((st, i) => ({ st, i })).sort((a, b) => (J.modules.indexOf(storyModule(a.st)) - J.modules.indexOf(storyModule(b.st))) || (roleIdx(a.st.role) - roleIdx(b.st.role)) || (a.i - b.i)).map(x => x.st);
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
const side = (x, o, story) => { if (!HAS_ST) return todoRows.push(tRow(x, o)); const k = story || ''; (cons[k] = cons[k] || []).push({ text: o.name, href: o.href }); };
J.stories.forEach(st => { if (st.mark === 'ai') todoRows.push(tRow(st, { st, top: true, where: '功能', say: '要有這個功能', name: storyText(st), href: `#/story/story-${st.id}`, code: st.id })); });
J.data.forEach(d => { const m = moduleOfData(d.id);
  if (d.mark === 'ai') side(d, { m, d, where: '資料', name: `系統要管「${d.name}」這種資料`, href: `#/data/d-row-${d.id}`, code: d.id }, d.story);
  d.fields.forEach(f => { const c = cell(f); const href = c.id ? `#/data/f-${d.id}.${c.id}` : `#/data/d-row-${d.id}`, code = c.id ? `${d.id}.${c.id}` : d.id;
    if (c.mark === 'ai') side(c, { m, d, where: '資料', name: fieldSay(d, c), href, code }, c.story || d.story); }); });
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null; todoNums.push({ m: d ? moduleOfData(d.id) : null, d, where: '數值', name: x.text, href: d ? `#/data/d-row-${d.id}` : '#/mod', code: x.id, num: true }); });
J.pages.forEach(p => { if (p.mark === 'ai') side(p, { m: moduleOfData(p.data), d: byId(J.data, p.data), where: '頁面', name: `要有「${p.name}」這一頁`, href: `#/page/page-${p.id}`, code: p.id }, p.story); });
// 決定紀錄：人決定的（dec）和 AI 定的工程決定（eng）都用同四格：遇到什麼情況、選了什麼、沒選什麼、為什麼。收起來，點開才看，不佔地圖
const WHY_LABEL = { situation: '遇到什麼情況', chose: '選了', alt: '沒選', reason: '為什麼' };
const whyHtml = x => x.why && typeof x.why === 'object' ? `<details class="why"><summary>來龍去脈</summary><dl>${Object.keys(WHY_LABEL).map(k => `<dt>${WHY_LABEL[k]}</dt><dd>${esc(x.why[k] || '')}</dd>`).join('')}</dl></details>` : '';
const kpHtml = x => x.kp ? `<span class="kp">${esc(x.kp)}</span>` : '';
const doneRows = [];
J.stories.forEach(st => { if (st.mark === 'dec') doneRows.push({ st, top: true, where: '功能', say: '要有這個功能', name: storyText(st), href: `#/story/story-${st.id}`, code: st.id, why: String(st.tag || ''), rec: st, dec: true }); });
J.principles.forEach(p => { if (p.mark === 'dec') doneRows.push({ st: storyOf(p), d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id, why: String(p.tag || ''), rec: p, dec: true }); });
// 工程決定：AI 先做、標出來，人去看、去驗、去記
const ENG = J.principles.filter(p => p.mark === 'eng');
J.principles.forEach(p => { if (p.mark === 'ai') todoRows.push(tRow(p, { m: byId(J.modules, p.module), d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id })); });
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
// ── 推論管理的三種狀態（2026-10-07 使用者定）：
//   AI 無法推論：AI 推了一個，但拿不定（sure＝沒把握），加上它不編的數字。一律問人，影響大的先問；人說「先做」就照它的建議做
//   AI 自行推論：AI 有把握、做了的，業務邏輯和工程做法都在。功能做出來，人走一遍
//   你已確認：人講的、人決定的、人走過那個功能之後上面 AI 推的（寫回時 ai → dec）
//   狀態不存 json，從 mark、sure、功能的 checked 算出來。影響大小只管順序，不管要不要問 ──
const STATE = { ask: 'AI 無法推論', ai: 'AI 自行推論', ok: '你已確認' };
const ORIGIN = { src: '你講的', dec: '你決定的', tried: '你試過的' };
const INF = [];
// 功能那一列也只有這三種：做出來了、人還沒走過＝AI 自行推論（AI 做了，等你試）；人走過＝你已確認；還沒做就看它是誰講的
const stateOf = (x, st, num, top) => num ? 'ask' : top && st.checked ? 'ok' : top && storyBuilt(st) ? 'ai' : (!x.mark || x.mark === 'src' || x.mark === 'dec') ? 'ok' : (st && st.checked) ? 'ok' : (x.mark === 'ai' && isUnsure(x)) ? 'ask' : 'ai';
const originOf = (x, st) => (!x.mark || x.mark === 'src') ? 'src' : x.mark === 'dec' ? 'dec' : 'tried';
const pushInf = (x, o) => { const st = o.st !== undefined ? o.st : storyOf(x); const state = stateOf(x, st, o.num, o.top);
  INF.push({ ...o, obj: x, st, state, origin: state === 'ok' ? originOf(x, st) : null, eng: x.mark === 'eng', heavy: isHeavy(x), unsure: isUnsure(x), why: o.num ? x.text : whyOf(x), alt: altOf(x), defer: isDeferTag(x), guard: o.num ? null : guardOf(x) }); };
J.stories.forEach(st => pushInf(st, { st, top: true, name: storyText(st), href: `#/story/story-${st.id}`, code: st.id, m: storyModule(st) }));
J.principles.forEach(p => pushInf(p, { m: byId(J.modules, p.module), d: p.data ? byId(J.data, p.data) : null, name: p.text, href: `#/rule/rule-${p.id}`, code: p.id }));
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null, st = J.stories.find(s => J.principles.some(p => p.story === s.id && p.data === x.data)) || null;
  pushInf(x, { st, m: d ? moduleOfData(d.id) : null, d, name: x.text, href: d ? `#/data/d-row-${d.id}` : '#/mod', code: x.id, num: true }); });
// 順序：功能本身 → AI 無法推論（影響大的先）→ AI 自行推論（業務邏輯先、再工程做法，各影響大的先）→ 你已確認。編號照這個順序，功能 3 的第 2 項是 3-2
const STATE_ORD = { ask: 0, ai: 1, ok: 2 };
const infOf = st => INF.filter(r => r.st === st).sort((a, b) => ((b.top ? 1 : 0) - (a.top ? 1 : 0)) || (STATE_ORD[a.state] - STATE_ORD[b.state]) || ((a.eng ? 1 : 0) - (b.eng ? 1 : 0)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0)));
const INF_BY_ST = [...ST, null].map(st => ({ st, rows: st ? infOf(st) : INF.filter(r => !r.st) }));
INF_BY_ST.forEach(({ st, rows }) => rows.forEach((r, i) => { r.no = r.top ? String(st.n) : `${st ? st.n : '其他'}-${i + (rows[0] && rows[0].top ? 0 : 1)}`; }));
INF.filter(r => r.top).forEach(r => { if (r.state !== 'ok' && INF.some(x => !x.top && x.st === r.st && x.state === 'ask')) r.state = 'ask'; });
const nState = k => INF.filter(r => r.state === k).length;
// 待你確認的功能：底下有 AI 無法推論的，或做出來了、人還沒走過
const WAITF = INF.filter(r => r.top && (r.state === 'ask' || (storyBuilt(r.st) && !r.st.checked))).length;
const CERT = { ok: nState('ok'), ai: nState('ai'), ask: nState('ask') };
const fnBuilt = ST.filter(st => storyBuilt(st) && !st.checked), fnTodo = ST.filter(st => !storyBuilt(st) && !st.checked);
const ACT = CERT.ask + fnBuilt.length;   // 待你確認的：選單上的數字
const certBar = () => { const total = CERT.ok + CERT.ai + CERT.ask || 1;
  return `<div class="cert"><div class="certh"><b>你已確認 ${CERT.ok} 項</b><span>（${Math.round(CERT.ok / total * 100)}%）</span></div>
<div class="bar">${[['ok', CERT.ok], ['ai', CERT.ai], ['ask', CERT.ask]].map(([k, n]) => n ? `<i class="b-${k}" style="flex:${n}" title="${STATE[k]} ${n} 項"></i>` : '').join('')}</div>
<div class="lg">${[['ok'], ['ai'], ['ask']].map(([k]) => `<span><i class="b-${k}"></i>${STATE[k]}<b>${CERT[k]}</b></span>`).join('')}</div>
<p class="certn">${WAITF ? `待你確認 ${WAITF} 個功能。` : '沒有待你確認的。'}<a class="lnk" href="#/infer">到推論管理</a></p></div>`; };
// 每個功能的小長條：底下的項目各是哪一種狀態
const stBar = st => { const rs = infOf(st), c = k => rs.filter(r => r.state === k).length;
  return `<span class="mbar2">${['ok', 'ai', 'ask'].map(k => c(k) ? `<i class="b-${k}" style="flex:${c(k)}"></i>` : '').join('')}</span>`; };
// ── 意圖頁（首頁）：一頁講完這套系統。幫誰做什麼、要解決什麼事、誰在用、一定不能錯的事、模組圖、現在確定到哪 ──
// 內容都從別處帶來：purpose、problem 來自意圖清單；一定不能錯＝標 core 的原則；模組圖從模組、資料、引用算
function moduleMap() {
  const M = J.modules, W = 240, LH = 20, HEAD = 54, GAPY = 24, mk = 'mm' + (++MK);
  const edges = [];
  for (const m of M) for (const d of dataOf(m)) for (const r of (d.refs || [])) { const t = byId(J.data, r.to), tm = t && moduleOfData(t.id);
    if (tm && tm.id !== m.id) { let e = edges.find(x => x.from === m.id && x.to === tm.id); if (!e) edges.push(e = { from: m.id, to: tm.id, names: [] }); if (!e.names.includes(t.name)) e.names.push(t.name); } }
  const GAPX = Math.max(120, ...edges.map(e => cjkW('引用' + e.names.join('、'), 11) + 54));
  const dep = {}, vis = new Set();
  const depth = id => { if (dep[id] != null) return dep[id]; if (vis.has(id)) return 0; vis.add(id); const o = edges.filter(e => e.from === id); const v = o.length ? 1 + Math.max(...o.map(e => depth(e.to))) : 0; vis.delete(id); return (dep[id] = v); };
  M.forEach(m => depth(m.id));
  const hOf = m => HEAD + Math.max(dataOf(m).length, 1) * LH + 10, box = {}, colY = {};
  M.forEach(m => { const c = dep[m.id], y = colY[c] || 0; box[m.id] = { x: c * (W + GAPX), y, w: W, h: hOf(m) }; colY[c] = y + hOf(m) + GAPY; });
  const VW = (Math.max(...Object.values(dep)) + 1) * (W + GAPX) - GAPX, VH = Math.max(...Object.values(colY)) - GAPY;
  let g = '';
  for (const e of edges) { const a = box[e.from], b = box[e.to], y1 = a.y + a.h / 2, y2 = b.y + b.h / 2, mx = b.x + b.w + GAPX / 2;
    g += `<path d="M${a.x} ${y1} H${mx} V${y2} H${b.x + b.w + 3}" fill="none" stroke="#64748b" stroke-width="1.5" stroke-linejoin="round" marker-end="url(#${mk})"/>`;
    const t = '引用' + e.names.join('、'), tw = cjkW(t, 11) + 14; g += `<rect x="${mx - tw / 2}" y="${y1 - 22}" width="${tw}" height="18" rx="4" fill="#fff" stroke="#e2e8f0"/><text x="${mx}" y="${y1 - 9}" text-anchor="middle" font-size="11" fill="#475569">${esc(t)}</text>`; }
  for (const m of M) { const b = box[m.id], rs = (m.roles || []).map(id => (byId(J.roles, id) || {}).name || id).join('、');
    g += `<a href="#/mods/mod-${esc(m.id)}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#0f172a" stroke-width="1.5"/><text x="${b.x + 14}" y="${b.y + 24}" font-size="14" font-weight="700" fill="#0f172a">${esc(m.name)}</text><text x="${b.x + 14}" y="${b.y + 42}" font-size="11" fill="#64748b">${esc(rs)}用</text><line x1="${b.x}" y1="${b.y + HEAD - 4}" x2="${b.x + b.w}" y2="${b.y + HEAD - 4}" stroke="#e2e8f0"/>`;
    dataOf(m).forEach((d, k) => { g += `<text x="${b.x + 14}" y="${b.y + HEAD + 14 + k * LH}" font-size="13" fill="${d.mark === 'ai' ? '#8a94a6' : '#0f172a'}">${esc(d.name)}</text>`; });
    g += `</a>`; }
  return `<svg viewBox="-2 -2 ${VW + 4} ${VH + 4}" width="${VW + 4}" role="img" aria-label="模組圖"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs>${g}</svg>`;
}
const coreRules = J.principles.filter(p => p.core);
// 首頁＝地圖：接手的人先讀這一頁，三分鐘。意圖、一定不能錯、模組（資料、頁）、功能、角色、你決定的。其餘頁是問的入口
const decAll = [...J.stories.filter(x => x.mark === 'dec').map(x => ({ x, name: storyText(x), href: `#/story/story-${x.id}` })), ...J.principles.filter(x => x.mark === 'dec').map(x => ({ x, name: x.text, href: `#/rule/rule-${x.id}` }))];
const modView = `<section class="view" data-view="mod" data-title="意圖" data-sub="" data-ask="接手的人先讀這一頁，三分鐘。看完知道這套系統做什麼、分幾塊、誰用、定了什麼；要問為什麼，到各頁按「複製」。">
<div class="card ov">
${J.system.purpose ? `<p class="ovp">${esc(J.system.purpose)}</p>` : ''}
<dl class="ovd">
${J.system.problem ? `<dt>要解決的事</dt><dd>${esc(J.system.problem)}</dd>` : ''}
${HAS_ST ? '' : `<dt>誰在用</dt><dd>${J.roles.map(r => { const ms = J.modules.filter(m => (m.roles || []).includes(r.id)).map(m => m.name); return `<b>${esc(r.name)}</b>${ms.length ? '：' + esc(ms.join('、')) : ''}`; }).join('<br>')}</dd>`}
${coreRules.length ? `<dt>一定不能錯</dt><dd>${coreRules.map(p => `<a class="lnk ${p.mark || 'src'}" href="#/rule/rule-${esc(p.id)}">${esc(p.text)}</a>`).join('<br>')}</dd>` : ''}
<dt>分成幾塊</dt><dd>${J.modules.map(m => { const ds = dataOf(m), ps = pagesOf(m).filter(p => p.kind !== 'widget'); return `<a class="lnk" href="#/mods/mod-${esc(m.id)}"><b>${esc(m.name)}</b></a>：${ds.map(d => esc(d.name)).join('、')}<small class="dim2">（${ps.length} 頁，${(m.roles || []).map(id => esc(roleName(id))).join('、')}用）</small>`; }).join('<br>')}</dd>
</dl></div>
${HAS_ST ? `<div class="card ov"><h3 class="ovh">誰用它做什麼<small>${J.stories.length} 個功能，${J.stories.filter(st => storyBuilt(st) || st.checked).length} 個做出來了，${J.stories.filter(st => st.checked).length} 個你驗過</small></h3><div class="who">${[...J.roles.map(r => r.id), 'system'].map(rid => { const ss = ST.filter(st => st.role === rid); return ss.length ? `<b style="color:${LANE[rid].c}">${esc(roleName(rid))}</b><ul>${ss.map(st => `<li><i class="sn">${st.n}</i><a class="${st.mark || 'src'}" href="#/story/story-${esc(st.id)}">${esc(st.text)}</a>${stChip(st)}</li>`).join('')}</ul>` : ''; }).join('')}</div></div>` : ''}
<div class="card ov"><h3 class="ovh">確認到哪<small><a class="lnk" href="#/infer">到推論管理</a></small></h3>
${certBar()}
<h4 class="ovs">你決定的 ${decAll.length} 項</h4>
${decAll.length ? `<ul class="declist">${decAll.map(({ x, name, href }) => `<li><a class="dec" href="${href}">${esc(name)}</a>${x.why && x.why.reason ? `<small class="sub">${esc(x.why.reason)}</small>` : x.tag ? `<small class="sub">${esc(x.tag)}</small>` : ''}</li>`).join('')}</ul>` : `<p class="note" style="margin:0 0 8px">你還沒決定任何一項。做到那個功能時 AI 會請你決定。</p>`}
<p class="note" style="margin:0">${ENG.length ? `AI 自己做了 ${ENG.length} 個工程決定（模組怎麼切、分頁、快照這類）。<a class="lnk" href="#/infer">到推論管理看</a>：看它怎麼決定和為什麼，驗收時驗，之後長出你自己的做法。` : 'AI 還沒標出任何工程決定。'}</p></div>
</section>
<section class="view" data-view="mods" data-title="模組" data-sub="" data-ask="這一頁拿來問：這一塊為什麼這樣切？某件事該放哪一塊？找不到某一頁的時候，先來這裡。" hidden>
<div class="card ov"><div class="mmap">${moduleMap()}</div></div>
<div class="card tbl"><table>
<tr><th>模組</th><th>誰用</th><th>功能</th><th>資料</th><th>頁面</th><th>程式名</th></tr>
${J.modules.map(m => { const ds = dataOf(m), ps = pagesOf(m).filter(p => p.kind !== 'widget');
  return `<tr id="mod-${m.id}"><td class="key">${ds.length ? `<a class="lnk" href="#/data/d-row-${esc(ds[0].id)}">${esc(m.name)}</a>` : esc(m.name)}</td><td>${(m.roles || []).map(id => { const r = byId(J.roles, id); return esc(r ? r.name : id); }).join('、')}</td><td>${ST.filter(st => storyModule(st) === m).map(st => `<a class="lnk ${st.mark || 'src'}" href="#/story/story-${esc(st.id)}">${st.n}　${esc(st.text)}</a>`).join('<br>') || '<span class="none">—</span>'}</td><td>${ds.map(d => `<a class="lnk ${d.mark || 'src'}" href="#/data/d-row-${esc(d.id)}">${esc(d.name)}</a>`).join('、')}</td><td>${ps.map(p => `<a class="lnk ${p.mark || 'src'}" href="#/page/page-${esc(p.id)}">${esc(p.name)}</a>`).join('、')}</td><td class="code">${esc(m.id)}</td></tr>`; }).join('\n')}
</table></div>
</section>`;

// ── 功能頁：一條功能一列。它同時是「走一遍流程」和「驗收」的清單 ──
const pgHref = p => `#/page/page-${p.kind === 'widget' ? ((p.used_by || [])[0] || '') : p.id}`;
const stRoles = [...new Set(ST.map(st => st.role))];
const storyView = `<section class="view fill" data-view="story" data-title="功能" data-sub="" data-ask="這一頁拿來問：這個功能做到哪？還有什麼要我決定？按那一條的「複製」貼給 AI。" hidden>
${HAS_ST ? `<div class="mbar"><div class="sel" id="rolesel"><button type="button" class="selbtn"><span class="lbl">誰</span><b id="rolesel-txt">全部</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden><a data-r="" class="on">全部（${ST.length}）</a>${stRoles.map(r => `<a data-r="${esc(r)}">${esc(roleName(r))}（${ST.filter(st => st.role === r).length}）</a>`).join('')}</div></div></div>
<div class="card tbl"><table class="stories">
<tr><th>誰</th><th class="c">編號</th><th>做什麼</th><th>狀態</th><th>用到的頁</th><th>要守的原則</th><th>程式名</th><th></th></tr>
${ST.map((st, k) => { const rs = storyRules(st), hot = INF.filter(r => r.st === st && r.state === 'ask').length, m = storyModule(st), firstOfMod = k === 0 || storyModule(ST[k - 1]) !== m, firstOfRole = firstOfMod || ST[k - 1].role !== st.role, nRole = ST.filter(x => x.role === st.role && storyModule(x) === m).length;
  return `${firstOfMod ? `<tr class="mh"><td colspan="8">${esc(m.name)}<code>${esc(m.id)}</code></td></tr>\n` : ''}<tr id="story-${st.id}" data-role="${esc(st.role)}">${firstOfRole ? `<td rowspan="${nRole}" class="key" style="color:${LANE[st.role].c}">${esc(roleName(st.role))}</td>` : ''}<td class="c">${st.n}</td><td class="say ${st.mark || 'src'}">${esc(st.text)}${st.mark === 'ai' ? '<span class="chip">AI 推論</span>' : st.mark === 'dec' ? '<span class="chip">你決定</span>' : ''}${st.mark && st.mark !== 'src' && st.tag ? `<small class="sub">${esc(whyOf(st))}</small>` : ''}${hot ? `<a class="hot" href="#/infer/${esc(st.id)}">${hot} 項 AI 無法推論</a>` : ''}</td><td class="nowrap">${stChip(st)}</td><td class="nowrap">${storyPages(st).map(p => `<a class="lnk" href="${pgHref(p)}">${esc(p.name)}</a>`).join('<br>') || '<span class="none">—</span>'}</td><td class="nowrap">${rs.length ? `<details><summary>${rs.length} 條${rs.some(p => p.mark === 'ai') ? `<span class="ai">（${rs.filter(p => p.mark === 'ai').length} 條 AI 推論）</span>` : ''}</summary><ul class="rl">${rs.map(p => `<li><a class="${p.mark || 'src'}" href="#/rule/rule-${esc(p.id)}">${esc(p.text)}</a></li>`).join('')}</ul></details>` : '<span class="none">—</span>'}</td><td class="code">${esc(st.id)}</td><td class="nowrap"><button type="button" class="cp" data-copy="關於功能 ${st.n}：${esc(storyText(st))}（${esc(st.id)}）&#10;這個功能做到哪？還有什麼要我決定的？">複製</button></td></tr>`; }).join('\n')}
</table></div>` : `<div class="card blk"><span class="none">還沒有功能清單。</span></div>`}
</section>`;

const dataView = `<section class="view fill" data-view="data" data-title="資料" data-sub="" data-ask="這一頁拿來問：這個欄位為什麼要有？這種資料是哪一種（事、對象、項目、人員）？不用讀完，找到那一列再問。" hidden>
${dataTable}
</section>`;

// ── 關係頁：一個模組一張資料關係圖（這個模組的資料＋它引用到的別模組資料）。
//    線各走各的軌道：出口、入口高度錯開；欄與欄之間每條線一條直軌；跨欄的線走圖上方的通道。線會交叉，不會重疊。
function relMapModule(m) {
  const own = dataOf(m);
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
    if (N[id].ghost) { const mm = moduleOfData(id); bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/><text x="${b.x + 10}" y="${b.y + 24}" font-size="14" font-weight="700" fill="#64748b">${esc(d.name)}</text><text x="${b.x + b.w - 10}" y="${b.y + 24}" text-anchor="end" font-size="11" fill="#94a3b8">${esc(mm.name)}</text></g>`; continue; }
    bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#059669" stroke-width="1.5"/><text x="${b.x + 10}" y="${b.y + 21}" font-size="14" font-weight="700" fill="#059669">${esc(d.name)}</text><text x="${b.x + b.w - 10}" y="${b.y + 21}" text-anchor="end" font-size="10" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#64748b">${esc(id)}</text><line x1="${b.x}" y1="${b.y + HEAD}" x2="${b.x + b.w}" y2="${b.y + HEAD}" stroke="#e2e8f0"/>`;
    d.fields.forEach((f, i) => { const c = cell(f); const cc = c.mark === 'ai' ? '#8a94a6' : c.mark === 'dec' ? '#c2410c' : '#0f172a'; bx += `<text x="${b.x + 10}" y="${b.y + HEAD + PAD + i * LH + 4}" font-size="12" fill="${cc}">${esc(c.text)}</text>`; });
    bx += `</g>`;
  }
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH + 20}" data-small="${small ? 1 : 0}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><g class="eds">${el}</g><g class="bxs">${bx}</g><g class="els">${lb}</g></svg>`;
  const allE = J.data.flatMap(d => (d.refs || []).filter(r => byId(J.data, r.to) && r.to !== d.id).map(r => ({ from: d.id, to: r.to, text: r.text })));
  const info = Object.keys(N).map(id => {
    const d = N[id].d, outs = allE.filter(e => e.from === id), ins = allE.filter(e => e.to === id), self = (d.refs || []).filter(r => r.to === id);
    const li = e => { const o = e.from === id ? e.to : e.from; return `<li><a data-go="${o}">${esc(byId(J.data, o).name)}</a>${moduleOfData(o).id !== m.id ? `<span class="tag">${esc(moduleOfData(o).name)}</span>` : ''}：${esc(e.text)}</li>`; };
    return `<div class="info" data-info="${id}" hidden><h4>${esc(d.name)}<code>${esc(id)}</code></h4><p class="note">${esc(moduleOfData(id).name)}・<a href="#/data/d-row-${id}">看欄位</a></p>${outs.length ? `<h5>它引用</h5><ul>${outs.map(li).join('')}</ul>` : ''}${ins.length ? `<h5>引用它的</h5><ul>${ins.map(li).join('')}</ul>` : ''}${self.length ? `<h5>引用自己</h5><ul>${self.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${(d.rels || []).length ? `<h5>其他約束</h5><ul>${d.rels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
  }).join('');
  return `<div class="relwrap" data-m="${m.id}">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel"><p class="note relhint">點一種資料，看它引用誰、誰引用它。滾輪縮放，拖曳移動。</p>${info}</div></div>`;
}
const relView = `<section class="view fill" data-view="rel" data-title="關係" data-sub="" data-ask="這一頁拿來問：改了這一種資料，哪些會跟著動？刪得掉嗎？點一個方塊看誰引用它。" hidden>${J.modules.map(relMapModule).join('\n')}<p class="empty" hidden>沒有資料</p></section>`;

// ── 頁面頁：每頁一列（模組、頁面、種類、資料、動作） ──
const actionsOf = p => {
  const rows = [];
  for (const f of (J.flows || [])) for (const st of f.steps) if (st.page === p.id && !st.dashed) rows.push({ label: st.label, opens: st.opens });
  for (const x of (p.actions || [])) { const a = typeof x === 'object' ? x : { label: x }; if (!rows.some(r => r.label === a.label)) rows.push(a); }
  return rows;
};
const protoLink = p => { return pageBuilt(p) ? '<span class="built">已實作</span>' : PROTO ? `<a class="proto" href="${PROTO}#${esc(p.id)}" target="_blank" rel="noopener">看原型</a>` : ''; };
const wcell = w => w ? `<span class="${w.mark || 'src'}">${esc(w.name)}</span>${protoLink(w)}` : '<span class="none">—</span>';
const wcode = w => w ? esc(w.id) : '';
const pageView = `<section class="view fill" data-view="page" data-title="頁面" data-sub="" data-ask="這一頁拿來問：這件事在哪一頁做？這顆按鈕按下去會怎樣？還沒做的頁有「看原型」。" hidden>
<div class="card tbl"><table class="pages">
<tr><th class="mcol">模組</th><th>頁面</th><th>資料</th><th>動作</th><th>互動元件</th><th>頁面程式名</th><th>元件程式名</th></tr>
${(() => { const PG = J.pages.filter(p => p.kind !== 'widget'); const rowsOf = p => Math.max(1, actionsOf(p).length); const mrows = {}; PG.forEach(p => { const id = moduleOfData(p.data).id; mrows[id] = (mrows[id] || 0) + rowsOf(p); }); const seen = new Set(); return PG.map(p => {
  const m = moduleOfData(p.data), acts = actionsOf(p); const firstM = !seen.has(m.id); seen.add(m.id);
  const loose = J.pages.filter(w => w.kind === 'widget' && (w.used_by || []).includes(p.id) && !acts.some(a => a.opens === w.id));
  const rows = acts.length ? acts : [{ label: null }];
  const n = rows.length;
  const head = `${firstM ? `<td rowspan="${mrows[m.id]}" class="grp">${esc(m.name)}</td>` : ''}<td rowspan="${n}" class="key ${p.mark || 'src'}">${esc(p.name)}${protoLink(p)}</td><td rowspan="${n}">${esc(byId(J.data, p.data).name)}</td>`;
  return rows.map((r, i) => `<tr${i === 0 ? ` id="page-${p.id}"` : ''} data-m="${m.id}" class="${i === n - 1 ? 'last' : ''}">${i === 0 ? head : ''}<td>${!r.label ? '<span class="none">—</span>' : esc(r.label)}</td><td>${r.opens ? wcell(pageById(r.opens)) : (i === 0 && loose.length ? loose.map(wcell).join('<br>') : '<span class="none">—</span>')}</td>${i === 0 ? `<td rowspan="${n}" class="code">${esc(p.id)}</td>` : ''}<td class="code">${r.opens ? wcode(pageById(r.opens)) : (i === 0 && loose.length ? loose.map(wcode).join('<br>') : '')}</td></tr>`).join('\n');
}).join('\n'); })()}
<tr class="emptyrow" hidden><td colspan="99">沒有資料</td></tr>
</table></div>
</section>`;

// ── 流程頁：先一張表條列所有按鈕（箭頭），再泳道 ──
const allSteps = (J.flows || []).flatMap(f => f.steps.map(s => ({ ...s, data: byId(J.data, f.data).name, m: moduleOfData(f.data).id })));
const flowView = `<section class="view" data-view="flow" data-title="流程" data-sub="" data-ask="這一頁拿來問：這一步之後還能改嗎？取消了會怎樣？誰按下一步？" hidden>
${J.modules.filter(m => flowsOf(m).length).map(m => `<div class="card blk" data-m="${m.id}">${sub(m, 'flow')}${flowsOf(m).map(flowBlock).join('')}</div>`).join('\n')}
<p class="empty" hidden>沒有資料</p>
</section>`;

// ── 原則頁：一張表 ──
const MARK_CHIP = { ai: 'AI 推論', dec: '你決定', eng: 'AI 定的' };
const ruleCopy = p => `關於${p.mark === 'eng' ? '工程決定' : '原則'}：${esc(p.text)}（${esc(p.id)}）&#10;${p.mark === 'dec' ? '這一條當初為什麼這樣決定？' : p.mark === 'eng' ? '這個工程決定為什麼這樣做？另一種做法會怎樣？' : '這一條為什麼這樣定？有沒有測試守著？'}`;
const ruleView = `<section class="view fill" data-view="rule" data-title="原則" data-sub="" data-ask="這一頁是 AI 跟測試之間的約定，不用讀完。被點名、或用到覺得不對，找到那一條按「複製」去問：為什麼這樣定？有沒有測試守著？" hidden>
<div class="card tbl"><table>
<tr><th class="mcol">模組</th><th>原則</th><th>備註</th><th>功能</th><th>AI 驗的（測試）</th><th>程式名</th><th></th></tr>
${J.principles.map((p, i, arr) => { const first = i === 0 || arr[i - 1].module !== p.module; const n = arr.filter(x => x.module === p.module).length; return `<tr id="rule-${p.id}" data-m="${p.module}">${first ? `<td rowspan="${n}" class="grp">${esc(byId(J.modules, p.module).name)}</td>` : ''}<td class="${p.mark || 'src'}">${esc(p.text)}${MARK_CHIP[p.mark] ? `<span class="chip">${MARK_CHIP[p.mark]}</span>` : ''}${kpHtml(p)}</td><td class="${p.mark || 'src'}">${p.mark && p.mark !== 'src' && p.tag ? `<small>${esc(p.tag)}</small>` : ''}${whyHtml(p)}</td><td>${storyOf(p) ? `<a class="lnk" href="#/story/story-${esc(p.story)}">${esc(storyText(storyOf(p)))}</a>` : '<span class="none">—</span>'}</td><td class="code">${guardOf(p) ? esc(guardOf(p)) : '<span class="none">還沒有</span>'}</td><td class="code">${esc(p.id)}</td><td class="nowrap"><button type="button" class="cp" data-copy="${ruleCopy(p)}">複製</button></td></tr>`; }).join('\n')}
<tr class="emptyrow" hidden><td colspan="99">沒有資料</td></tr>
</table></div>
</section>`;

// ── 權限頁：一個動作一列，每個角色一欄 ──
const permRows = [];
for (const p of J.pages.filter(p => p.kind !== 'widget')) {
  const m = moduleOfData(p.data);
  const viewRoles = p.roles || m.roles || [];
  permRows.push({ m, p, label: '查看', roles: viewRoles, scope: p.scope || {} });
  for (const a of actionsOf(p)) {
    let roles = a.roles;
    if (!roles) { for (const f of (J.flows || [])) for (const st of f.steps) if (st.page === p.id && st.label === a.label) roles = [st.lane]; }
    permRows.push({ m, p, label: a.label, roles: roles || viewRoles });
  }
}
const permView = `<section class="view fill" data-view="perm" data-title="權限" data-sub="" data-ask="這一頁拿來問：誰看得到這一頁？誰能按這顆按鈕？只看得到自己的嗎？" hidden>
<div class="card tbl"><table>
<tr><th class="mcol">模組</th><th>頁面</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}<th>頁面程式名</th></tr>
${(() => { const cntM = {}, cntP = {}; permRows.forEach(r => { cntM[r.m.id] = (cntM[r.m.id] || 0) + 1; cntP[r.p.id] = (cntP[r.p.id] || 0) + 1; }); const sm = new Set(), sp = new Set();
  return permRows.map(r => { const fm = !sm.has(r.m.id), fp = !sp.has(r.p.id); sm.add(r.m.id); sp.add(r.p.id);
    return `<tr data-m="${r.m.id}">${fm ? `<td rowspan="${cntM[r.m.id]}" class="grp">${esc(r.m.name)}</td>` : ''}${fp ? `<td rowspan="${cntP[r.p.id]}" class="key">${esc(r.p.name)}</td>` : ''}<td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}${fp ? `<td rowspan="${cntP[r.p.id]}" class="code">${esc(r.p.id)}</td>` : ''}</tr>`; }).join('\n'); })()}
<tr class="emptyrow" hidden><td colspan="99">沒有資料</td></tr>
</table></div>
</section>`;

// 版本動到的東西：程式名 → 中文名＋連到哪一頁
const resolveRef = id => {
  if (id.includes('.')) { const [di, fi] = id.split('.'); const d = byId(J.data, di); const f = d && d.fields.map(cell).find(c => c.id === fi); return d && f ? { label: `${d.name}・${f.text}`, href: `#/data/f-${id}` } : null; }
  let x;
  if ((x = byId(J.data, id))) return { label: x.name, href: `#/data/d-row-${id}` };
  if ((x = byId(J.principles, id))) return { label: x.text, href: `#/rule/rule-${id}` };
  if ((x = byId(J.pages, id))) return x.kind === 'widget' ? { label: x.name, href: `#/page/page-${(x.used_by || [])[0] || ''}` } : { label: x.name, href: `#/page/page-${id}` };
  if ((x = byId(J.stories, id))) return { label: `功能：${storyText(x)}`, href: `#/story/story-${id}` };
  if ((x = byId(J.roles, id))) return { label: `角色：${x.name}`, href: '#/perm' };
  if ((x = byId(J.modules, id))) return { label: `模組：${x.name}`, href: `#/mods/mod-${x.id}` };
  for (const f of (J.flows || [])) { const st = f.steps.find(t => t.id === id); if (st) return { label: `流程：${st.label}`, href: '#/flow' }; }
  return null;
};
J.releases.forEach(r => { r.changes = (r.changes || []).filter(id => !OLD_IDS.has(id)); });
const badRefs = J.releases.flatMap(r => (r.changes || []).filter(id => !resolveRef(id)).map(id => `${r.v} 動到的 ${id} 不存在`));
if (badRefs.length) { console.error('版本紀錄有問題，不出頁：\n  ' + badRefs.join('\n  ')); process.exit(1); }
const chg = id => { const x = resolveRef(id); return `<a class="act" href="${x.href}">${esc(x.label)}</a>`; };
const LATEST_V = (J.releases.slice().sort((a, b) => (parseInt(String(b.v).replace(/\D/g, '')) || 0) - (parseInt(String(a.v).replace(/\D/g, '')) || 0))[0] || {}).v || '';
// ── 推論管理：照 ns-admin 產線管理頁的長法。上面一張狀況卡（確認率、待你確認幾項），下面頁籤＋一張表，一列一項；
//    點那一句開對話框看全部、在對話框裡回答。網頁是靜態的，回答不改 json：先收進「你的回答」，一次複製給 AI ──
const iHead = r => `${r.num ? '數值' : r.top ? `功能 ${r.no}` : r.eng ? `工程決定 ${r.no}` : r.state === 'ok' && r.origin === 'dec' ? `決定 ${r.no}` : `推論 ${r.no}`}：${r.top ? storyText(r.st) : r.name}（${r.code}）`;
const iSay = r => r.top ? storyText(r.st) : r.name;
const iKind = r => r.top ? '功能' : r.num ? '數值' : r.eng ? '工程做法' : '業務邏輯';
const fnStateOf = r => r.st ? storyState(r.st)[0] : 'todo';
// 待你確認＝AI 無法推論的（等你答）＋做出來了、你還沒走過的功能那一列（等你走一遍）
const isWait = r => r.state === 'ask' || (r.top && fnStateOf(r) === 'built');
const WAIT = INF.filter(isWait).length;
const verOf = code => J.releases.filter(x => (x.changes || []).includes(code)).slice().sort((a, b) => (parseInt(String(b.v).replace(/\D/g, '')) || 0) - (parseInt(String(a.v).replace(/\D/g, '')) || 0));
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
const tryPages = st => storyPages(st).filter(p => p.kind !== 'widget').map(p => `<a class="lnk" href="${pgHref(p)}">${esc(p.name)}</a>`).join('、');
const guardCell = r => r.num ? '<span class="none">—</span>' : [r.guard ? `<span class="gd" title="${esc(r.guard)}">AI 測試</span>` : '', r.st && r.st.checked ? '<span class="gd">你走過</span>' : ''].filter(Boolean).join('') || '<span class="none">還沒有</span>';
// 回答鈕：鈕上的字、寫給 AI 的話、要不要寫一句。表上和對話框裡都用
const btn = (label, say, need) => `<button type="button" class="ib${need ? '' : ' pri'}" data-ans="${esc(say)}"${need ? ' data-need="1"' : ''}>${label}</button>`;
const iBtns = r => { const fs = fnStateOf(r); if (r.num) return btn('定數字', '這個數字我定：', 1);
  if (r.top) return fs === 'built' ? btn('錯誤', '錯誤：', 1) + btn('正確', '正確。') : '';
  if (r.state === 'ask') return btn('照你的', '照你的。') + (r.alt && r.alt.text ? btn('選另一個做法', `選另一個做法：${r.alt.text}`) : '') + btn('我要改', '我要改成：', 1) + (r.defer ? '' : btn('先不決定', '先不決定，照你的建議先做。'));
  if (fs === 'built') return btn('錯誤', '錯誤：', 1);
  if (r.state === 'ok' && r.origin === 'dec') return btn('要改', '這個決定我要改成：', 1);
  if (r.eng) return btn('換做法', '這個工程決定我要換做法：', 1);
  return ''; };
const askBtn = r => `<button type="button" class="ib" data-copy="${esc(`${iHead(r)}\n${r.num ? '這個數字我還沒定，先用什麼值做？' : r.top ? '這個功能做到哪？還有什麼要我決定的？' : r.eng ? '這個工程決定為什麼這樣做？另一種做法會怎樣？' : r.state === 'ok' ? '這一條當初為什麼這樣定？' : '這一條為什麼這樣推論？另一個做法會怎樣？'}`)}">問 AI</button>`;
const tableBtns = r => r.top && fnStateOf(r) === 'built' ? iBtns(r) : '';
// 對話框的內容：一項一個 template，開的時候塞進去
const iDialog = r => { const o = r.obj, st = r.st, w = o.why && typeof o.why === 'object' ? o.why : null, vs = verOf(r.code), fs = fnStateOf(r);
  const items = r.top ? infOf(st).filter(x => !x.top) : [];
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(iHead(r))}">
<div class="dlh">${!r.top && st ? `<button type="button" class="dback" data-open="${esc(st.id)}">‹ ${esc(storyShort(st))}</button>` : ''}<span class="qst st-${r.state}">${STATE[r.state]}</span><b class="dno">${esc(r.no)}</b><span class="dk">${iKind(r)}</span>${r.origin ? `<span class="dk">${ORIGIN[r.origin]}</span>` : ''}${r.defer ? '<span class="dk">你說先不決定</span>' : ''}</div>
<h2 class="ds">${esc(iSay(r))}</h2>
<dl class="dmeta">${st && !r.top ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(storyShort(st))}</a><small class="dim2">${esc(storyText(st))}</small></dd>` : ''}${r.d ? `<dt>資料</dt><dd><a class="lnk" href="#/data/d-row-${esc(r.d.id)}">${esc(r.d.name)}</a></dd>` : ''}${r.state !== 'ok' && !r.num && !r.top ? `<dt>影響</dt><dd>${r.heavy ? '大：用的時候不會自己發現，或很多別的建立在它上面' : '小：用到覺得不對再講就好'}</dd>` : ''}${r.num || r.top ? '' : `<dt>守著</dt><dd>${r.guard ? `<span class="gd">AI 測試 <code>${esc(r.guard)}</code></span>` : '<span class="none">還沒有測試</span>'}${st && st.checked ? `<span class="gd">你走過這個功能（${esc(st.checked === true ? '' : st.checked)}）</span>` : ''}</dd>`}</dl>
${r.top ? `<section class="dsec"><h3>頁面</h3><div class="dpg"><p>${tryPages(st) || '<span class="none">—</span>'}</p><div class="dact">${fs === 'built' ? iBtns(r) : ''}${askBtn(r)}</div></div></section>` : ''}
${r.top && items.length ? dSec('這個功能上的推論', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-st"><col><col class="c-kind"><col class="c-gd"><col class="c-ans"></colgroup><thead><tr><th>編號</th><th>狀態</th><th>內容</th><th>類型</th><th>守著</th><th>回答</th></tr></thead><tbody>${items.map(x => `<tr data-open="${esc(x.code)}"><td class="c-no">${esc(x.no)}</td><td><span class="qst st-${x.state}">${STATE[x.state]}</span></td><td>${esc(x.name)}</td><td class="c-kind">${iKind(x)}</td><td>${guardCell(x)}</td><td><span class="qa" hidden></span></td></tr>`).join('')}</tbody></table>`) : ''}
${r.state === 'ask' ? dSec(r.num ? '要定什麼' : 'AI 為什麼拿不定', r.why ? `<p>${esc(r.why)}</p>` : '') : r.state === 'ai' && !r.eng && !r.top ? dSec('AI 為什麼這樣推論', r.why ? `<p>${esc(r.why)}</p>` : '') : r.state === 'ok' && r.origin === 'tried' && r.why && !r.eng ? dSec('AI 當初為什麼這樣推論', `<p>${esc(r.why)}</p>`) : r.top && r.why && r.state !== 'ok' ? dSec('AI 為什麼推論要有這個功能', `<p>${esc(r.why)}</p>`) : ''}
${r.alt ? dSec('另一個做法', `<p>${esc(r.alt.text || '')}</p>${r.alt.effect ? `<p class="dim">選它會怎樣：${esc(r.alt.effect)}</p>` : ''}`) : ''}
${w ? dSec('來龍去脈', `<dl class="idl">${Object.keys(WHY_LABEL).map(k => `<dt>${WHY_LABEL[k]}</dt><dd>${esc(w[k] || '')}</dd>`).join('')}</dl>`) : r.origin === 'dec' && o.tag ? dSec('怎麼決定的', `<p>${esc(o.tag)}</p>`) : ''}
${o.check ? dSec('怎麼驗', `<p>${esc(o.check)}</p>`) : ''}
${o.kp ? dSec('對到的觀念', `<p>${esc(o.kp)}</p>`) : ''}
${vs.length ? dSec('演變', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-dt"><col><col></colgroup><thead><tr><th>版本</th><th>日期</th><th>改了什麼</th><th>因為什麼</th></tr></thead><tbody>${vs.map(x => `<tr><td class="c-no">${esc(x.v)}</td><td class="nowrap">${esc(x.date)}</td><td>${esc(x.what)}</td><td>${x.why ? esc(x.why) : '<span class="none">—</span>'}</td></tr>`).join('')}</tbody></table>`) : ''}
${r.top && st && (cons[st.id] || []).length ? dSec('連帶加的', `<p class="dim">${(cons[st.id] || []).map(c => `<a class="lnk" href="${esc(c.href)}">${esc(c.text)}</a>`).join('；')}</p>`) : ''}
<div class="dft"><code>${esc(r.code)}</code><a class="lnk" href="${esc(r.href)}">在系統架構上看</a>${r.top ? '' : askBtn(r)}</div>
</template>`; };
const subBar = st => { const rs = infOf(st).filter(r => !r.top), c = k => rs.filter(r => r.state === k).length;
  return `<span class="mbar2">${['ok', 'ai', 'ask'].map(k => c(k) ? `<i class="b-${k}" style="flex:${c(k)}"></i>` : '').join('')}</span><small class="subn">${[c('ask') ? `${c('ask')} 無法推論` : '', c('ai') ? `${c('ai')} 自行推論` : '', c('ok') ? `${c('ok')} 已確認` : ''].filter(Boolean).join('・')}</small>`; };
const iRow = r => { const st = r.st, fs = fnStateOf(r), subs = infOf(st).filter(x => !x.top);
  return `<tr class="qi st-${r.state}${isWait(r) ? ' wait' : ''}" data-code="${esc(r.code)}" data-q="${esc([r.no, storyText(st), st.name || '', r.code, ...subs.map(x => x.name + ' ' + x.code)].join(' ').toLowerCase())}">
<td class="c-no">${esc(r.no)}</td><td class="c-st"><span class="qst st-${r.state}">${STATE[r.state]}</span></td>
<td class="c-fn"><b>${esc(st.name || '')}</b></td>
<td class="c-say"><span class="qt">${esc(storyText(st))}</span></td>
<td class="c-sub">${subBar(st)}${subs.map(x => `<i data-sub="${esc(x.code)}" hidden></i>`).join('')}<small class="qans"></small></td>
<td class="c-pg">${tryPages(st) || '<span class="none">—</span>'}</td>
<td class="c-ops"><span class="qa" hidden></span>${fs === 'built' ? iBtns(r) : ''}</td></tr>`; };
const FN = INF.filter(r => r.top);
const TABS = [['all', '全部', FN.length], ['wait', '待你確認', WAITF, true], ['ask', STATE.ask, FN.filter(r => r.state === 'ask').length], ['ai', STATE.ai, FN.filter(r => r.state === 'ai').length], ['ok', STATE.ok, FN.filter(r => r.state === 'ok').length]];
const inferView = `<section class="view fill" data-view="infer" data-title="推論管理" data-ask="">
<div class="card certc"><div class="cert">
<div class="certrow"><div class="certp"><div class="pbar"><i style="width:${Math.round(CERT.ok / (CERT.ok + CERT.ai + CERT.ask || 1) * 100)}%"><b>${Math.round(CERT.ok / (CERT.ok + CERT.ai + CERT.ask || 1) * 100)}%</b></i></div><h3>你已確認 ${CERT.ok} 項，共 ${CERT.ok + CERT.ai + CERT.ask} 項</h3></div>
<div class="certn2"><div class="cn"><b>${STATE.ask}</b><h2 class="hot">${CERT.ask}</h2></div><div class="cn"><b>${STATE.ai}</b><h2>${CERT.ai}</h2></div><div class="cn"><b>${STATE.ok}</b><h2>${CERT.ok}</h2></div></div></div>
</div></div>
<div class="card qcard" data-ver="${esc(LATEST_V)}" data-sys="${esc(J.system.name)}">
<div class="tabs" role="tablist">${TABS.map(([k, t, n, hot]) => `<button type="button" role="tab" class="tab" data-tab="${k}">${t}<span class="${hot && n ? 'pill' : 'cnt'}">${n}</span></button>`).join('')}</div>
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>
<div class="tray" id="tray" hidden><button type="button" class="trn" id="trtoggle" aria-expanded="false"><b id="trn"></b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button><button type="button" class="bpri" id="trcopy">複製給 AI</button>
<div class="trpop" id="trpop" hidden><ol id="trlist"></ol><div class="trf"><p>貼給 AI，它會寫回系統架構、加一版；重新整理這一頁，這些就會清掉。</p><button type="button" class="bout" id="trclear">全部清掉</button></div></div></div></div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no"><col class="c-st"><col class="c-fn"><col class="c-say"><col class="c-sub"><col class="c-pg"><col class="c-ops"></colgroup>
<thead><tr><th>編號</th><th>狀態</th><th>功能</th><th>內容</th><th>推論</th><th>頁面</th><th>回答</th></tr></thead>
<tbody>${FN.map(iRow).join('\n')}
<tr class="qempty" hidden><td colspan="7">找不到符合的。</td></tr></tbody></table></div>
</div>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="qansw" id="qansw" hidden><label>寫一句</label><textarea rows="2"></textarea><div class="qbtns"><button type="button" class="bpri" data-ok>收進回答</button><button type="button" class="bout" data-cancel>取消</button></div></div><div class="dlgb" id="dlgb"></div></div></div></div>
${INF.map(iDialog).join('\n')}
${INF.filter(r => !r.top).map(r => `<template id="btn-${esc(r.code)}">${iBtns(r)}</template>`).join('\n')}
</section>`;

const releasesView = `<section class="view" data-view="releases" data-title="版本" data-sub="" data-ask="這一頁拿來問：這一版為什麼要改？改了之後哪些功能受影響？" hidden>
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
const nPages = J.modules.reduce((n, m) => n + pageCount(m), 0);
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
.who{display:grid;grid-template-columns:auto 1fr;gap:12px 24px;font-size:14px}.who b{font-weight:600;white-space:nowrap}.who ul{margin:0;padding:0;list-style:none}.who li{margin:0 0 4px}.who a:hover{text-decoration:underline;text-underline-offset:3px}
table.stories td.say{min-width:240px;font-weight:500}tr.mh td{background:var(--muted);font-size:13px;font-weight:600;color:var(--foreground);padding:6px 12px}.sub{display:block;margin-top:2px;font-size:12px;font-weight:400;color:var(--muted-foreground)}a.hot{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--orange);text-decoration:underline;text-underline-offset:3px}
.th a:hover{text-decoration:underline;text-underline-offset:3px}.tcon{margin:-4px 0 0;padding:0 2px;font-size:13px;color:var(--muted-foreground)}
details summary{cursor:pointer;color:var(--foreground)}details summary .ai{color:var(--gray)}ul.rl{margin:6px 0 0;padding-left:18px;font-size:13px;white-space:normal;min-width:320px}ul.rl li{margin:2px 0}ul.rl a:hover{text-decoration:underline;text-underline-offset:3px}
.cp{white-space:nowrap;padding:2px 10px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12px;color:var(--foreground);cursor:pointer}.cp:hover{background:var(--muted)}
.sn{display:inline-block;min-width:20px;margin-right:8px;font-style:normal;font-size:12px;font-weight:400;color:var(--muted-foreground);text-align:right}.th .sn{font-size:13px}td.say .chip{margin-left:8px;font-size:12px;font-weight:400;color:var(--muted-foreground)}
.chip{padding:1px 8px;border:1px solid var(--border);border-radius:999px;color:var(--foreground);white-space:nowrap}
.qa{margin:0;padding-top:8px;border-top:1px dashed var(--border);font-size:13px;line-height:1.6;color:var(--muted-foreground)}
.ptitle{flex:none;margin:0 0 16px}.ptitle h1{margin:0;font-size:24px;line-height:36px;font-weight:700;letter-spacing:-.01em}.ask{margin:2px 0 0;font-size:13px;color:var(--muted-foreground)}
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
.mbar{flex:none;margin:0 0 12px}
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
.tab .pill{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:rgb(160 58 46/.1);color:var(--destructive);font-size:11px;font-weight:600;line-height:1}.tab.on .pill{background:var(--nav-active-bar);color:#fff}
.tab .cnt{font-size:13px;font-weight:400;color:var(--muted-foreground)}
.qtool{flex:none;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px var(--spacing-card) 12px}
.srch{display:flex;width:320px}.srch input{flex:1;min-width:0;height:36px;padding:0 12px;border:1px solid var(--input);border-right:0;border-radius:var(--r-md) 0 0 var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);outline:none}.srch input:focus-visible{border-color:#777d85;box-shadow:0 0 0 3px rgb(119 125 133/.2)}
.srch span{display:grid;place-items:center;width:36px;height:36px;border-radius:0 var(--r-md) var(--r-md) 0;background:var(--primary);color:var(--primary-foreground)}.srch svg{width:16px;height:16px}
.bout{height:36px;padding:0 14px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);cursor:pointer;white-space:nowrap}.bout:hover{background:var(--muted)}
.bpri{height:36px;padding:0 16px;border:1px solid var(--primary);border-radius:var(--r-md);background:var(--primary);color:var(--primary-foreground);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}.bpri:hover{opacity:.9}.bpri:disabled{opacity:.4;cursor:default}
.qtw{flex:1;min-height:0;overflow:auto;margin:0 var(--spacing-card) var(--spacing-card);border:1px solid var(--border);border-radius:var(--r-lg)}
.qtw::-webkit-scrollbar{width:6px;height:6px}.qtw::-webkit-scrollbar-thumb{background:rgb(15 23 42/.35);border-radius:99px}
table.qtbl{table-layout:fixed;clip-path:none;min-width:1000px}tr.qi{cursor:pointer}tr.qi:hover td{background:var(--nav-hover)}table.qtbl th,table.qtbl td{border-right:0;vertical-align:middle}table.qtbl th{position:sticky;top:0;z-index:2}table.qtbl tr:last-child td{border-bottom:0}
col.c-no{width:56px}col.c-st{width:112px}col.c-fn{width:110px}col.c-sub{width:200px}col.c-pg{width:170px}col.c-ops{width:160px}
td.c-fn b{font-weight:600}td.c-sub .mbar2{display:flex;width:100%;margin-bottom:4px}td.c-sub .subn,td.c-sub .qans{display:block;font-size:12px;color:var(--muted-foreground)}td.c-sub .qans:not(:empty){color:var(--green)}td.c-pg{font-size:13px;line-height:1.6}
.dback{height:26px;padding:0 10px 0 6px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12.5px;color:var(--foreground);cursor:pointer}.dback:hover{background:var(--muted)}.dtbl col.c-ans{width:96px}
td.c-no{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.qst{display:inline-flex;align-items:center;justify-content:center;width:88px;height:22px;font-size:12px;white-space:nowrap;border-radius:999px}.qst.st-ask{background:rgb(160 58 46/.1);color:var(--destructive)}.qst.st-ai{background:var(--muted);color:var(--muted-foreground)}.qst.st-ok{background:#e9f2ed;color:var(--green)}

.qt{display:block;font-size:14px;font-weight:500;line-height:1.55}.qt.top{font-weight:600}tr.st-ok .qt{font-weight:400}tr.done .qt{color:var(--muted-foreground)}
.fnn{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}
td.c-say .sub{margin-top:1px}td.c-kind{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.gd{display:inline-block;margin-right:8px;font-size:13px;color:var(--green);white-space:nowrap}.gd::before{content:"✓ "}
td.c-ops{white-space:nowrap}td.c-ops .ib{min-width:64px;height:30px;margin-right:6px}
.qa{display:inline-block;margin-right:8px;padding:2px 8px;border-radius:999px;background:#e9f2ed;color:var(--green);font-size:12px;white-space:nowrap}.qa[hidden]{display:none}
.ib{height:28px;padding:0 10px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:13px;color:var(--foreground);cursor:pointer;white-space:nowrap}.ib:hover{background:var(--muted)}.ib.pri{border-color:var(--primary);background:var(--primary);color:var(--primary-foreground)}.ib.pri:hover{opacity:.9}
.ib.on,.ib.pri.on{border-color:var(--green);background:#e9f2ed;color:var(--green);box-shadow:inset 0 0 0 1px var(--green)}.ib.on::before{content:"✓ "}
tr.qempty td{padding:40px 12px;text-align:center;color:var(--muted-foreground)}
body.noscroll{overflow:hidden}
.dlg{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-start;justify-content:center;padding:56px 16px;background:rgb(23 25 31/.45);overflow:auto}.dlg[hidden]{display:none}
.dlgbox{position:relative;width:min(1120px,100%);max-height:calc(100vh - 112px);display:flex;flex-direction:column;border-radius:10px;background:var(--card);box-shadow:0 24px 64px -12px rgb(16 24 40/.4);overflow:hidden}
.dlgx{position:absolute;right:14px;top:13px;z-index:2;width:30px;height:30px;border:0;border-radius:6px;background:none;color:var(--muted-foreground);cursor:pointer;font-size:14px}.dlgx:hover{background:var(--muted);color:var(--foreground)}
.dlgc{flex:1;min-height:0;overflow:auto;padding:0 0 8px}
.dlh{display:flex;align-items:center;gap:10px;min-height:52px;padding:0 56px 0 var(--spacing-card);border-bottom:1px solid var(--border);background:var(--table-head);font-size:13px;color:var(--muted-foreground)}.dno{font-weight:600;color:var(--foreground)}.dk{padding:1px 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);font-size:12px}
.ds{margin:0;padding:18px var(--spacing-card) 14px;font-size:17px;font-weight:600;line-height:1.6;letter-spacing:-.005em}
.dmeta{margin:0 var(--spacing-card) 16px;display:grid;grid-template-columns:96px 1fr;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden;font-size:13.5px;line-height:1.6}.dmeta dt,.dmeta dd{padding:8px 12px;border-bottom:1px solid var(--border)}.dmeta dt:nth-last-of-type(1),.dmeta dd:last-of-type{border-bottom:0}.dmeta dt{background:var(--muted);color:var(--muted-foreground);border-right:1px solid var(--border)}.dmeta dd{margin:0}.dmeta code{font-size:12px}.dmeta .dim2{display:block;margin:0}
.dsec{margin:0 var(--spacing-card) 12px;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden}.dsec h3{margin:0;padding:8px 12px;border-bottom:1px solid var(--border);background:var(--table-head);font-size:12.5px;font-weight:600;color:var(--muted-foreground)}.dsec>p,.dsec>ol,.dsec>dl{margin:0;padding:10px 12px}.dsec p{font-size:14px;line-height:1.7}.dsec>p+p{padding-top:0}.dsec .dim{font-size:13px;color:var(--muted-foreground)}
.dsec .idl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13.5px;line-height:1.65}.dsec .idl dt{color:var(--muted-foreground);white-space:nowrap}.dsec .idl dd{margin:0}
.dpg{display:flex;align-items:center;gap:12px;padding:10px 12px}.dpg p{flex:1;margin:0;padding:0;font-size:14px}.dact{display:flex;gap:8px}.dact .ib{min-width:72px;height:32px;padding:0 14px;font-size:14px}.dact .ib:last-child{margin-left:8px}
.dsec>table.dtbl{margin:0;clip-path:none;table-layout:fixed;font-size:13.5px}.dtbl th,.dtbl td{border-right:0;vertical-align:middle;padding:7px 12px}.dtbl th{height:34px;font-size:12.5px}.dtbl tr:last-child td{border-bottom:0}.dtbl tbody tr[data-open]{cursor:pointer}.dtbl tbody tr[data-open]:hover td{background:var(--nav-hover)}.dtbl col.c-no{width:64px}.dtbl col.c-st{width:112px}.dtbl col.c-kind{width:84px}.dtbl col.c-gd{width:110px}.dtbl col.c-dt{width:110px}
.dlist{padding-left:32px!important;font-size:14px;line-height:1.7}.dlist li{margin:3px 0}.dlist .qst{margin-right:8px;vertical-align:1px}.dlist .gd{margin-left:8px;font-size:12px}
.dver{list-style:none;padding-left:12px!important}.dver li{display:grid;grid-template-columns:auto auto 1fr;gap:4px 10px;margin:0 0 6px;font-size:13px}.dver b{font-weight:600}.dver span{color:var(--muted-foreground)}.dver p{margin:0;padding:0;font-size:13px}.dver small{display:block;color:var(--muted-foreground)}
.dft{display:flex;align-items:center;gap:12px;margin:4px var(--spacing-card) 0;padding:6px 0 0;font-size:12px;color:var(--muted-foreground)}.dft .ib{margin-left:auto}
.dlgf{flex:none;padding:12px var(--spacing-card) 16px;border-top:1px solid var(--border);background:var(--table-head)}
.dlgb{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.dlgb .ib{min-width:88px;height:34px;padding:0 14px;font-size:14px}.dlgb .bout{margin-left:auto;height:34px}.qcur{flex-basis:100%;font-size:13px;color:var(--green)}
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
  ['系統', 'overview', [['mod', '意圖'], ['mods', '模組'], ['story', '功能']]],
  ['資料', 'data', [['data', '資料'], ['rel', '關係']]],
  ['頁面', 'page', [['page', '頁面'], ['flow', '流程']]],
  ['規則', 'rule', [['perm', '權限'], ['rule', '原則']]],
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
    <a class="navtop" href="#/infer" data-nav="infer">${ICON.todo}<span>推論管理</span>${WAITF ? `<span class="nb hot">${WAITF}</span>` : ''}</a>
${NAV_GROUPS.map(([g, icon, items]) => `    <div class="navg open"><button type="button" class="navh">${ICON[icon]}<span>${g}</span>${CHEV}</button><div class="navc">\n` + items.map(([id, name, n]) => `      <a href="#/${id}" data-nav="${id}">${name}${n != null ? `<span class="nb">${n}</span>` : ''}</a>`).join('\n') + `\n    </div></div>`).join('\n')}
    <a class="navtop" href="#/releases" data-nav="releases">${ICON.releases}<span>版本</span></a>
  </nav>
  <div class="foot">系統架構${LATEST ? ' · ' + esc(LATEST.v) : ''}</div>
</aside>
<div class="right">
  <header><button type="button" class="coll" id="coll" aria-label="收合側邊欄" title="收合側邊欄"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg></button>
  <div class="hr">${LATEST ? `<span>${esc(LATEST.v)} · ${esc(LATEST.date)}</span>` : ''}${PROTO ? `<a class="hbtn" href="${PROTO}" target="_blank" rel="noopener">${ICON.proto}看原型</a>` : ''}</div></header>
  <main>
<div class="ptitle"><h1 id="ptitle"></h1><p class="ask" id="pask"></p></div>
<div class="mbar" id="mbar"><div class="sel" id="modsel"><button type="button" class="selbtn"><span class="lbl">模組</span><b id="modsel-txt"></b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden>${J.modules.map(m => `<a data-m="${m.id}">${esc(m.name)}</a>`).join('')}</div></div></div>
${modView}
${storyView}
${dataView}
${relView}
${pageView}
${flowView}
${permView}
${ruleView}
${releasesView}
${inferView}

  </main>
</div>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<script>
(function(){
  const views=[...document.querySelectorAll('.view')], navs=[...document.querySelectorAll('nav a')], main=document.querySelector('main');
  // 每一頁開頭：頁名＋一行「這一頁拿來問什麼」（首頁是人讀的，其餘頁是問的入口）
  const ptitle=document.getElementById('ptitle'), pask=document.getElementById('pask');
  // 推論管理：舊的四個網址（#/todo、#/todo-rest、#/todo-done、#/eng）是它的四個頁籤
  const ITABS=['todo','try','todo-rest','todo-done','eng'];  // 舊網址都進推論管理
  document.querySelectorAll('nav .navh').forEach(b=>b.addEventListener('click',()=>b.parentNode.classList.toggle('open')));
  let route=function(){
    const p=(location.hash.replace(/^#\\/?/,'')||'mod').split('/');
    if(ITABS.includes(p[0])) p[0]='infer';
    let v=views.find(x=>x.dataset.view===p[0]); if(!v)v=views[0];
    ptitle.textContent=v.dataset.title||''; pask.textContent=v.dataset.ask||''; pask.hidden=!v.dataset.ask;
    if(v.dataset.view==='infer'&&window.inferRoute) window.inferRoute(p[1],p[2]);
    views.forEach(x=>x.hidden=x!==v);
    navs.forEach(a=>a.classList.toggle('on',a.dataset.nav===v.dataset.view));
    document.querySelectorAll('nav .navg').forEach(g=>{const on=!!g.querySelector('a.on'); g.classList.toggle('has-on',on); if(on) g.classList.add('open');});
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
    main.scrollTop=0;
    if(p[1]){const t=document.getElementById(p[1])||document.querySelector('[data-anchor="'+p[1]+'"]'); if(t){t.classList.add('hit'); t.scrollIntoView({block:'center'});}}
  }
  const MODS=[...document.querySelectorAll('#modsel .menu a')].map(a=>a.dataset.m);
  let curM=MODS[0]; try{const v=localStorage.getItem('ovModule'); if(v&&MODS.includes(v))curM=v;}catch(e){}
  const menu=document.querySelector('#modsel .menu'), txt=document.getElementById('modsel-txt'), mbar=document.getElementById('mbar');
  function applyM(){
    document.querySelectorAll('.view [data-m]').forEach(el=>el.classList.toggle('dim',el.dataset.m!==curM)); if(window.relFit)window.relFit();
    views.forEach(v=>{const e=v.querySelector('.emptyrow,.empty'); if(e)e.hidden=[...v.querySelectorAll('[data-m]')].some(x=>x.dataset.m===curM);});
    menu.querySelectorAll('a').forEach(a=>a.classList.toggle('on',a.dataset.m===curM));
    txt.textContent=menu.querySelector('a[data-m="'+curM+'"]').textContent;
  }
  document.querySelector('#modsel .selbtn').addEventListener('click',e=>{e.stopPropagation();menu.hidden=!menu.hidden;});
  menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{curM=a.dataset.m;menu.hidden=true;try{localStorage.setItem('ovModule',curM);}catch(e){}applyM();}));
  document.addEventListener('click',()=>{menu.hidden=true;});
  const r0=route; route=function(){
    r0();
    const v=views.find(x=>!x.hidden); mbar.hidden=['releases','mod','mods','story','infer'].includes(v.dataset.view);
    const t=document.querySelector('tr.hit'); if(t&&t.dataset.m&&t.dataset.m!==curM){curM=t.dataset.m;}
    applyM(); if(t)t.scrollIntoView({block:'center'});
  };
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
  { const r1=route; route=function(){r1(); const v=views.find(x=>!x.hidden); if(v.dataset.view==='rel') window.relFit();}; }
  const setThh=()=>document.querySelectorAll('.view:not([hidden]) .tbl').forEach(t=>{const th=t.querySelector('th'); if(th&&th.offsetHeight)t.style.setProperty('--thh',th.offsetHeight+'px');});
  { const r2=route; route=function(){r2(); requestAnimationFrame(setThh);}; }
  // 跳過來的那一列會反白；點其他地方就清掉（點同一個連結再亮一次）
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#/"]');
    if(a){ if(a.getAttribute('href')===location.hash) route(); return; }
    if(e.target.closest('#modsel')) return;
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
  });
  // 複製：把要跟 AI 講的那句話放進剪貼簿，右下角浮一句「已複製」（按鈕上的字不換，才不會跳）
  const toast=document.getElementById('toast'); let tt=null;
  function copyText(t,msg){ t=t+String.fromCharCode(10);
    const done=()=>{toast.textContent=msg||'已複製，貼給 AI'; toast.hidden=false; clearTimeout(tt); tt=setTimeout(()=>{toast.hidden=true;},2200);};
    const old=()=>{const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); try{document.execCommand('copy');done();}catch(x){} a.remove();};
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done,old); else old(); }
  document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]'); if(!b) return; e.stopPropagation(); copyText(b.dataset.copy);});
  // ── 推論管理：表上一列一個功能；點列開功能的對話框，裡面一張表是它底下的推論，再點開那一項。回答收進「你的回答」，一次複製給 AI ──
  (function(){
    const root=document.querySelector('.view[data-view="infer"]'); if(!root){window.inferRoute=function(){};return;}
    const qcard=root.querySelector('.qcard'), NL=String.fromCharCode(10), VER=qcard.dataset.ver, KEY='ovAnswers:'+qcard.dataset.sys;
    const tabs=[...qcard.querySelectorAll('.tab')], rows=[...qcard.querySelectorAll('tr.qi')], search=document.getElementById('qsearch'), qempty=qcard.querySelector('tr.qempty');
    const dlg=document.getElementById('dlg'), dlgc=document.getElementById('dlgc'), dlgb=document.getElementById('dlgb'), answ=document.getElementById('qansw'), ta=answ.querySelector('textarea');
    const HEAD={}; root.querySelectorAll('template[data-head]').forEach(t=>{HEAD[t.id.slice(4)]=t.dataset.head;});
    let tab='all', cur=null, tray=[];
    try{tray=JSON.parse(localStorage.getItem(KEY)||'[]');}catch(e){}
    tray=tray.filter(a=>a.v===VER);   // 版本換了（AI 寫回會加一版）就清掉
    const tray$=document.getElementById('tray'), trn=document.getElementById('trn'), trlist=document.getElementById('trlist'), trpop=document.getElementById('trpop'), trtg=document.getElementById('trtoggle');
    const ansOf=code=>tray.find(x=>x.code===code);
    function save(){try{localStorage.setItem(KEY,JSON.stringify(tray));}catch(e){} renderTray(); mark();}
    function lit(scope,code){ const a=ansOf(code); scope.querySelectorAll('[data-ans]').forEach(b=>{ if((b.closest('[data-code]')||scope).dataset.code!==code&&b.closest('[data-code]')) return; b.classList.toggle('on',!!a&&b.textContent===a.label); }); }
    function mark(){ rows.forEach(tr=>{ const a=ansOf(tr.dataset.code), s=tr.querySelector('.qa'); tr.classList.toggle('done',!!a);
        const bs=[...tr.querySelectorAll('.c-ops [data-ans]')]; bs.forEach(b=>b.classList.toggle('on',!!a&&b.textContent===a.label));
        const n=[...tr.querySelectorAll('[data-sub]')].map(x=>x.dataset.sub).filter(c=>ansOf(c)).length; const m=tr.querySelector('.qans'); if(m){m.textContent=n?'答了 '+n+' 項':''; }
        const shown=!!a&&!bs.some(b=>b.classList.contains('on')); s.hidden=!shown; s.textContent=shown?a.label:''; });
      if(cur){ dlgc.querySelectorAll('[data-ans]').forEach(b=>{const a=ansOf(cur); b.classList.toggle('on',!!a&&b.textContent===a.label);}); dlgb.querySelectorAll('[data-ans]').forEach(b=>{const a=ansOf(cur); b.classList.toggle('on',!!a&&b.textContent===a.label);});
        dlgc.querySelectorAll('tr[data-open]').forEach(r=>{const a=ansOf(r.dataset.open), c=r.querySelector('.qa'); if(c){c.hidden=!a; c.textContent=a?a.label:'';}}); } }
    function renderTray(){ tray$.hidden=!tray.length; trn.textContent='你的回答 '+tray.length+' 項'; if(!tray.length){trpop.hidden=true; trtg.setAttribute('aria-expanded','false');}
      trlist.innerHTML=''; tray.forEach(a=>{const li=document.createElement('li'); const h=document.createElement('b'); h.textContent=a.head; const p=document.createElement('p'); p.textContent='→ '+a.ans; const x=document.createElement('button'); x.type='button'; x.className='trx'; x.textContent='✕'; x.setAttribute('aria-label','拿掉這一項'); x.onclick=()=>{tray=tray.filter(y=>y!==a); save();}; li.append(h,p,x); trlist.appendChild(li);}); }
    trtg.onclick=e=>{e.stopPropagation(); trpop.hidden=!trpop.hidden; trtg.setAttribute('aria-expanded',String(!trpop.hidden));}; trpop.addEventListener('click',e=>e.stopPropagation()); document.addEventListener('click',()=>{trpop.hidden=true; trtg.setAttribute('aria-expanded','false');});
    document.getElementById('trclear').onclick=()=>{tray=[]; save();};
    document.getElementById('trcopy').onclick=()=>copyText('我在推論管理的回答（系統架構 '+VER+'）：'+NL+tray.map((a,i)=>(i+1)+'. '+a.head+NL+'   → '+a.ans).join(NL),'已複製 '+tray.length+' 項，貼給 AI');
    function put(code,label,ans){ tray=tray.filter(x=>x.code!==code); tray.push({v:VER,code:code,head:HEAD[code]||code,label:label,ans:ans}); save(); }
    function unput(code){ tray=tray.filter(x=>x.code!==code); save(); }
    // 頁籤＋搜尋（表上是功能）
    const inTab=tr=>tab==='all'||(tab==='wait'?tr.classList.contains('wait'):tr.classList.contains('st-'+tab));
    function filter(){ const q=(search.value||'').trim().toLowerCase(); let n=0; rows.forEach(tr=>{const ok=inTab(tr)&&(!q||tr.dataset.q.indexOf(q)>=0); tr.hidden=!ok; if(ok)n++;}); qempty.hidden=!!n; }
    function setTab(k){ tab=k; tabs.forEach(t=>{const on=t.dataset.tab===k; t.classList.toggle('on',on); t.setAttribute('aria-selected',on);}); filter(); }
    tabs.forEach(t=>t.addEventListener('click',()=>{history.replaceState(null,'','#/infer/'+t.dataset.tab); setTab(t.dataset.tab);}));
    search.addEventListener('input',filter);
    // 對話框：功能的、或某一項的；用程式名開
    function openDlg(code){ const t=document.getElementById('dlg-'+code); if(!t) return; cur=code; dlgc.innerHTML=''; dlgc.appendChild(t.content.cloneNode(true)); answ.hidden=true; ta.value=''; ta.classList.remove('need');
      dlgb.innerHTML=''; const bt=document.getElementById('btn-'+code); if(bt) dlgb.appendChild(bt.content.cloneNode(true)); const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg; dlgb.appendChild(x);
      mark(); dlg.hidden=false; document.body.classList.add('noscroll'); dlg.querySelector('.dlgbox').scrollTop=0; history.replaceState(null,'','#/infer/'+tab+'/'+code); }
    function closeDlg(){ dlg.hidden=true; cur=null; document.body.classList.remove('noscroll'); history.replaceState(null,'','#/infer/'+tab); }
    qcard.addEventListener('click',e=>{ if(e.target.closest('button,a,input,textarea,label')) return; const tr=e.target.closest('tr.qi'); if(tr) openDlg(tr.dataset.code); });
    document.getElementById('dlgx').onclick=closeDlg; dlg.addEventListener('click',e=>{if(e.target===dlg) closeDlg();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.hidden) closeDlg();});
    // 對話框裡：點推論那張表的列、「回功能」→ 換一個對話框；其他 #/ 連結→關掉再跳
    dlgc.addEventListener('click',e=>{ if(e.target.closest('button[data-ans],button[data-copy],textarea')) return; const o=e.target.closest('[data-open]'); if(o){ openDlg(o.dataset.open); return; }
      const a=e.target.closest('a[href^="#/"]'); if(a) closeDlg(); });
    // 回答鈕：表上（功能的錯誤／正確）或對話框裡。要寫一句的，開對話框、打開文字框
    document.addEventListener('click',e=>{ const b=e.target.closest('[data-ans]'); if(!b||!root.contains(b)) return; const tr=b.closest('tr.qi'); const code=tr?tr.dataset.code:cur; if(!code) return;
      if(!b.dataset.need){ if(b.classList.contains('on')) unput(code); else put(code,b.textContent,b.dataset.ans); return; }
      if(cur!==code) openDlg(code); answ.hidden=false; answ.dataset.say=b.dataset.ans; answ.dataset.label=b.textContent; ta.placeholder=b.dataset.ans; ta.value=''; ta.focus(); });
    answ.addEventListener('click',e=>{ const ok=e.target.closest('[data-ok]'), no=e.target.closest('[data-cancel]'); if(!ok&&!no) return; if(no){answ.hidden=true; return;}
      const t=ta.value.trim(); if(!t){ta.classList.add('need'); ta.focus(); return;} put(cur,answ.dataset.label,answ.dataset.say+t); answ.hidden=true; });
    ta.addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)) answ.querySelector('[data-ok]').click(); });
    // 路由：#/infer、#/infer/<頁籤>、#/infer/<頁籤>/<程式名>、#/infer/<程式名>
    window.inferRoute=function(a,b){ const ks=['all','wait','ask','ai','ok']; let k=ks.includes(a)?a:null, code=k?b:a;
      if(!k){ k=tab||'all'; } setTab(k);
      if(code&&document.getElementById('dlg-'+code)) openDlg(code); else if(!dlg.hidden) closeDlg(); };
    renderTray(); mark(); setTab(document.querySelector('.tab[data-tab="wait"] .pill')?'wait':'all');
  })();
  // 側欄收合（照 lean-admin：記在 localStorage）
  const shell=document.querySelector('.shell'), coll=document.getElementById('coll');
  const setColl=c=>{shell.classList.toggle('collapsed',c); coll.setAttribute('aria-label',c?'展開側邊欄':'收合側邊欄'); coll.title=coll.getAttribute('aria-label');};
  try{ setColl(localStorage.getItem('ovSidebar')==='0'); }catch(e){}
  coll.addEventListener('click',()=>{const c=!shell.classList.contains('collapsed'); setColl(c); try{localStorage.setItem('ovSidebar',c?'0':'1');}catch(e){}});
  // 功能頁：選「誰」只看那個人的功能
  (function(){var sel=document.getElementById('rolesel'); if(!sel) return; var m=sel.querySelector('.menu'), txt=document.getElementById('rolesel-txt');
    sel.querySelector('.selbtn').addEventListener('click',function(e){e.stopPropagation();m.hidden=!m.hidden;});
    document.addEventListener('click',function(){m.hidden=true;});
    [].forEach.call(m.querySelectorAll('a'),function(a){a.addEventListener('click',function(){var r=a.dataset.r;
      [].forEach.call(document.querySelectorAll('table.stories tr[data-role]'),function(tr){tr.style.display=(!r||tr.dataset.role===r)?'':'none';});
      [].forEach.call(m.querySelectorAll('a'),function(x){x.classList.toggle('on',x===a);}); txt.textContent=a.textContent.replace(/（.*/,'');
      [].forEach.call(document.querySelectorAll('table.stories tr.mh'),function(h){var n=h.nextElementSibling, any=false; while(n&&!n.classList.contains('mh')){if(n.style.display!=='none')any=true; n=n.nextElementSibling;} h.style.display=any?'':'none';});});});
  })();
  window.addEventListener('hashchange',route); route();
})();
</script>
</body></html>
`;
const htmlOut = html.replace(/<td rowspan="(\d+)"([^>]*)>([\s\S]*?)<\/td>/g, (m0, n, attrs, inner) => +n > 1 ? `<td rowspan="${n}"${attrs}><div class="stk">${inner}</div></td>` : m0);
fs.writeFileSync(out, htmlOut);
console.log(`出 ${out}：${J.modules.length} 模組、${J.stories.length} 個功能、${J.data.length} 種資料、${nPages} 頁（不含互動元件）\nAI 無法推論：${CERT.ask} 項（${todoNums.length} 個數值）；AI 自行推論：${CERT.ai} 項（工程決定 ${ENG.length} 項）；你已確認：${CERT.ok} 項。${fnBuilt.length} 個功能做出來了等你走一遍`);
// 地圖的上限：首頁三分鐘講得完。功能超過十條、模組超過五個就提醒：先問是不是該切成兩套系統
if (J.stories.length > 10 || J.modules.length > 5) console.log(`提醒：${J.stories.length} 個功能、${J.modules.length} 個模組，首頁可能三分鐘講不完。先問人是不是該切成兩套系統，不要縮字。`);
