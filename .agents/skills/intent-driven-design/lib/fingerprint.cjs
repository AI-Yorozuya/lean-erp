'use strict';
// ── 版本與驗收：一條功能「改了什麼」照內容算，不記 commit（rebase 會換 commit 的編號，已驗收的紀錄就對不回去）──
//   一條功能用到的東西：它那一句話；它的頁（按鈕、誰能用、看得到哪幾筆）；那些頁的資料和欄位；這些資料上的規則；它的數值；它的程式。
//   每一樣算一個指紋。人驗收時存進 驗收紀錄.json（--pass），之後有一樣不同就變回待驗收。
//   上線的版本是 git tag（v1、v2…，./ops deploy 打的），拿那時候的檔案用同一套算法比，就是「上線之後改了什麼」。
//   程式對到功能靠標記：前端的頁看檔頭的「系統架構・頁面 id」；後端和 api/index.js 分區段，標「系統架構・功能 id」或「系統架構・資料 id」，
//   一個標記管到下一個標記為止。沒歸到任何功能的是共用的程式：不自動變回待驗收，首頁「改了什麼」列出來給人看。
const REL_JSON = ROOT ? path.relative(ROOT, path.resolve(src)).split(path.sep).join('/') : null;
const REC_FILE = path.join(path.dirname(src), '驗收紀錄.json');
const git = args => { if (!ROOT) return null; try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); } catch (e) { return null; } };
const CODE_ROOTS = [CODE.front, CODE.back];
// 算進來的程式：前端 .vue／.js、後端 .py。測試不算（測試改了，行為沒變）；migration 不算（跟著 model 改，model 有標記）
const codeFile = f => /\.(vue|js|py)$/.test(f) && !/(^|\/)(node_modules|\.venv|__pycache__|migrations|dist|tests)\//.test(f) && !/(^|\/)(tests?(_[^/]*)?\.py|test_[^/]*\.py|[^/]*_test\.py|[^/]*\.(test|spec)\.js)$/.test(f);
const snapNow = () => { const files = {}; if (!ROOT) return { json: JSON.parse(RAW), files };
  const walk = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__') continue; const f = path.join(d, e.name), rel = path.relative(ROOT, f).split(path.sep).join('/');
    if (e.isDirectory()) walk(f); else if (codeFile(rel)) files[rel] = fs.readFileSync(f, 'utf8'); } };
  CODE_ROOTS.forEach(r => walk(path.join(ROOT, r))); return { json: JSON.parse(RAW), files }; };
// 某個 tag 那時候的檔案：一次用 cat-file --batch 讀完
// 分了模組的系統架構在那一版是幾個檔：系統架構.json 加 系統架構/<模組 id>.json，合起來跟現在用同一支（load.cjs 的 assembleArch）
const REL_ARCH_DIR = REL_JSON && path.posix.basename(REL_JSON) === '系統架構.json' ? path.posix.join(path.posix.dirname(REL_JSON), '系統架構') : null;
const archPartNames = ref => { if (!REL_ARCH_DIR) return []; const ls = git(['ls-tree', '-r', '-z', '--name-only', ref, '--', REL_ARCH_DIR + '/']); return ls ? ls.split('\0').filter(n => n.endsWith('.json')) : []; };
const archFrom = (got, partNames) => { if (!got[REL_JSON]) return null; try { return assembleArch(JSON.parse(got[REL_JSON]), partNames.filter(n => got[n] != null).map(n => ({ mod: path.posix.basename(n, '.json'), name: n, json: JSON.parse(got[n]) }))).R; } catch (e) { return null; } };
// 某一版的系統架構，合成一份（wiki 讀上一版用）
const archAt = ref => { const parts = archPartNames(ref), got = {}; [REL_JSON, ...parts].forEach(n => { const t = git(['show', `${ref}:${n}`]); if (t != null) got[n] = t; }); return archFrom(got, parts); };
const snapAt = ref => { const ls = git(['ls-tree', '-r', '-z', '--name-only', ref, '--', ...CODE_ROOTS]); if (ls == null) return null;
  const parts = archPartNames(ref), names = [REL_JSON, ...parts, ...ls.split('\0').filter(codeFile)];
  let buf; try { buf = execFileSync('git', ['cat-file', '--batch'], { cwd: ROOT, input: names.map(n => `${ref}:${n}`).join('\n') + '\n', maxBuffer: 512 << 20, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (e) { return null; }
  const got = {}; let pos = 0;
  for (const n of names) { const nl = buf.indexOf(10, pos); if (nl < 0) break; const head = buf.slice(pos, nl).toString(); pos = nl + 1; if (/ missing$/.test(head)) continue; const size = +head.split(' ')[2]; got[n] = buf.slice(pos, pos + size).toString('utf8'); pos += size + 1; }
  const json = archFrom(got, parts);
  [REL_JSON, ...parts].forEach(n => { delete got[n]; }); return { json, files: got }; };
const hsh = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10);
// 只比會影響行為的內容：標記、根據、理由、決定、例子這些說明改了，程式的行為沒變
const NOISE = new Set(['mark', 'basis', 'reason', 'decided', 'kp', 'feature', 'tag', 'sure', 'weight', 'alt', 'why', 'said', 'built', 'check']);
const stable = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).filter(kk => !NOISE.has(kk)).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
// 區段標記是單獨一行的註解（# 或 //）；寫在說明裡提到的「系統架構・功能 x」只是說明，不分區段（但 id 一樣要存在）
const MARK_RE = /^\s*(?:#|\/\/)\s*系統架構・(功能|資料) ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/;
const MENTION_RE = /系統架構・(功能|資料|頁面) ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g;
const PAGE_RE = /系統架構・頁面 ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g;
const idList = s => s.split(/[、,，]\s*/);
// 後端的端點：ninja 的 @router.get(…)；DRF 的 ViewSet、APIView 和 @action
// 端點的寫法：ninja 的 @router.get(…)（router 叫什麼都算，跟權限表 ENDPOINTS 同一條規則）、DRF 的 @action 和 ViewSet／APIView
const ENDPOINT_DECOR = /^@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/;
const ENDPOINT_RE = /^@\w+\.(get|post|put|patch|delete)\(|^\s*@action\(|^class \w+\([^)]*(ViewSet|APIView)\b/;
// 分區段的檔：後端的模組（管理指令除外，那是假資料）和前端的 api 檔（code.api）。第一個標記之前是共用的（import、共用的小工具）
const regionFile = f => (backApp(f) && !/\/management\//.test(f)) || (inFront(f) && listHas(CODE.api, frontRel(f)));
const regionsOf = text => { const regions = [], head = []; let cur = null;
  text.split('\n').forEach((l, i) => { const m = l.match(MARK_RE); if (m) { cur = { kind: m[1], ids: idList(m[2]), lines: [], from: i }; regions.push(cur); } (cur ? cur.lines : head).push(l); });
  return { head: head.join('\n'), regions: regions.map(r => ({ ...r, text: r.lines.join('\n') })) }; };
// 前端共用的程式：元件庫、版面、工具、路由、api 的檔頭。被每一頁用，改了不自動要重驗
const isSharedFE = f => inFront(f) && listHas(CODE.shared, frontRel(f));
// 一個檔 import 了哪些自己專案的檔。從 index.js 一次 export 很多個的（components/base），照 import 的名字對到那幾個檔
const resolveSpec = (dir, p, files) => { if (p.startsWith('@/')) p = CODE.front + '/' + p.slice(2); else if (p.startsWith('.')) p = path.posix.normalize(dir + '/' + p); else return null;
  return [p, p + '.vue', p + '.js', p + '/index.js'].find(x => files[x] !== undefined) || null; };
const importsOf = (rel, text, files) => { const dir = path.posix.dirname(rel), outs = [], add = c => { if (c && !outs.includes(c)) outs.push(c); };
  for (const m of String(text).matchAll(/import\s+(?:([\w*\s{},$]+?)\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const c = resolveSpec(dir, m[2] || m[3], files); if (!c) continue;
    const names = m[1] ? [...m[1].matchAll(/\{([^}]*)\}/g)].flatMap(x => x[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) : [];
    const barrel = names.length ? names.map(n => { const e = String(files[c]).match(new RegExp('export\\s*\\{\\s*default\\s+as\\s+' + n + '\\s*\\}\\s*from\\s*[\'"]([^\'"]+)[\'"]')); return e ? resolveSpec(path.posix.dirname(c), e[1], files) : null; }) : [];
    if (barrel.length && barrel.every(Boolean)) barrel.forEach(add); else add(c); }
  return outs; };
const shortCode = f => [CODE.backApps, CODE.back, CODE.front].reduce((x, r) => x.startsWith(r + '/') ? x.slice(r.length + 1) : x, f);
// 一條功能用到什麼（2026-10-21：AI 要守的、改了要重驗的、網頁上列的，都用這一個算法）。R 是系統架構的 json（現在的或某個 tag 那時候的）
//   頁：功能的 pages。按鈕：那些頁上屬於這條功能的（沒寫 feature 的算用到這頁的每條功能）。
//   資料（base）：功能的 data、頁的 data、自己按鈕改狀態或產生的、自己規則的；主資料和它的從屬資料一起。
//   引用的資料（refd）：base 引用到的（例：報價單引用客戶）：--feature 列名字，不算進指紋。
//   從它算出來的（refs 寫 derived: true，例：銷售分析從報價單算出來）：連它（和它的從屬資料）的規則一起算。
//   規則：這條功能的，加上 base、從它算出來的資料上的每一條（權限、別條功能的業務邏輯一樣要守）。
const scopeOf = (R, st) => { const pages = {}, datas = {}; (R.pages || []).forEach(p => { pages[p.id] = p; }); (R.data || []).forEach(d => { datas[d.id] = d; });
  const ps = (st.pages || []).map(id => pages[id]).filter(Boolean), own = a => typeof a === 'object' && (!a.feature || a.feature === st.id);
  const base = new Set(st.data ? [st.data] : []);
  ps.forEach(p => { if (p.data) base.add(p.data); (p.actions || []).filter(own).forEach(a => { (a.turns || []).forEach(t => { if (t.data) base.add(t.data); }); (a.makes || []).forEach(x => base.add(x)); }); });
  (R.principles || []).forEach(p => { if (p.feature === st.id && p.data) base.add(p.data); });
  [...base].forEach(id => ((datas[id] || {}).refs || []).forEach(r => { if (r.part) base.add(r.to); }));
  (R.data || []).forEach(d => { if ((d.refs || []).some(r => r.part && base.has(r.to))) base.add(d.id); });
  const refd = new Set(), derived = new Set(); base.forEach(id => ((datas[id] || {}).refs || []).forEach(r => { if (!base.has(r.to) && datas[r.to]) { refd.add(r.to); if (r.derived) derived.add(r.to); } }));
  (R.data || []).forEach(d => { if ((d.refs || []).some(r => r.part && derived.has(r.to))) { derived.add(d.id); if (!base.has(d.id)) refd.add(d.id); } });
  const rules = (R.principles || []).filter(p => p.feature === st.id || base.has(p.data) || derived.has(p.data));
  const nums = (R.numbers || []).filter(x => x.feature ? x.feature === st.id : base.has(x.data));   // 寫了 feature 就只列在那一條（2026-10-21 走一遍：數值在同一種資料的每條功能都列一次，看起來像都缺）
  return { pages: ps, own, base, refd, derived, rules, nums, datas }; };
const partsOf = snap => { const R = (snap && snap.json) || {}, F = (snap && snap.files) || {}, S = {}, shared = {}, usedBy = {};
  const pages = {}, datas = {}; (R.pages || []).forEach(p => { pages[p.id] = p; }); (R.data || []).forEach(d => { datas[d.id] = d; });
  const fnNameAt = st => { const ps = (st.pages || []).map(id => pages[id]).filter(Boolean), pg = ps.find(x => x.kind !== 'widget') || ps[0], d = datas[st.data] || (pg && datas[pg.data]); return st.name && d ? `${d.name}：${st.name}` : (st.name || st.text || st.id); };
  // 前端：頁的檔（檔頭寫頁 id）、頁引用但自己沒標頁 id 的元件；其餘是共用的
  const pageFiles = {}, owned = new Set();
  Object.entries(F).forEach(([f, t]) => { if (!inFront(f)) return; for (const m of t.matchAll(PAGE_RE)) idList(m[1]).forEach(id => { (pageFiles[id] = pageFiles[id] || new Set()).add(f); owned.add(f); }); });
  // 共用的檔被哪些頁用：順著共用的檔再往下找（頁 import components/base，base 再 import BaseTable.vue）
  const useShared = (c, id, seen) => { if (seen.has(c)) return; seen.add(c); (usedBy[c] = usedBy[c] || new Set()).add(id); importsOf(c, F[c], F).forEach(x => { if (isSharedFE(x)) useShared(x, id, seen); }); };
  const pageKids = {}; Object.entries(pageFiles).forEach(([id, set]) => { pageKids[id] = new Set(); const seen = new Set(); set.forEach(f => importsOf(f, F[f], F).forEach(c => { if (owned.has(c)) return; if (isSharedFE(c)) useShared(c, id, seen); else pageKids[id].add(c); })); });
  const regs = {}; Object.entries(F).forEach(([f, t]) => { if (regionFile(f)) regs[f] = regionsOf(t); });
  // 後端每個最外層的 def／class（連同裝飾器）：端點、共用的小工具（檔頭的 balance_of、別的區段的 _check_allocations）都在這。
  //   一條功能的程式＝它的區段、它的頁和按鈕打的端點，再順著呼叫找下去（2026-10-21：區段放錯、小工具放檔頭，改了一樣算到用它的功能）
  const DEFS = {}; Object.entries(F).forEach(([f, t]) => { if (!backApp(f) || isSharedBack(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return; const ls = String(t).split('\n'), starts = [];
    ls.forEach((l, i) => { const m = l.match(/^(?:async\s+)?(?:def|class)\s+(\w+)/) || l.match(/^([A-Z][A-Z0-9_]*)\s*=/); if (!m) return; let s0 = i; while (s0 > 0 && /^@/.test(ls[s0 - 1])) s0--; starts.push({ name: m[1], s0, i }); });
    starts.forEach((d, n) => { let e = d.i + 1; while (e < ls.length && !(ls[e].trim() && /^[^\s)\]]/.test(ls[e]))) e++; (DEFS[d.name] = DEFS[d.name] || []).push({ f, text: ls.slice(d.s0, e).join('\n') }); }); });
  const callsIn = text => new Set([...[...String(text).matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map(m => m[1]), ...[...String(text).matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].map(m => m[1])]);
  const defsOf = (name, f) => { const ds = DEFS[name] || []; const same = ds.filter(d => d.f === f); return same.length ? same : ds; };
  (R.features || []).forEach(st => { const P = {}, put = (k, v, label) => { P[k] = [hsh(stable(v)), label]; };
    put('功能', { text: st.text, role: st.role, pages: (st.pages || []).slice().sort() }, fnNameAt(st));
    const sc = scopeOf(R, st), dids = sc.base;
    // 頁只算這條功能自己的按鈕（同頁別條功能的按鈕改了，不用重驗這條）、誰看得到、看得到哪幾筆
    sc.pages.forEach(p => put('頁:' + p.id, { actions: (p.actions || []).filter(sc.own), roles: p.roles || null, scope: p.scope || null }, p.name));
    dids.forEach(did => { const d = datas[did]; if (!d) return; put('資料:' + did, { auto: d.auto || [], refs: (d.refs || []).map(r => ({ to: r.to, part: !!r.part })), roles: d.roles || null }, d.name);
      (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) put(`欄位:${did}.${f.id}`, f, `${d.name}|${f.text}`); }); });
    // 從它算出來的資料：只算它算出來的欄位（例：銷售分析用報價單的運費、總額），一般欄位改了不影響這條功能
    sc.derived.forEach(did => { const d = datas[did]; (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id && f.calc) put(`欄位:${did}.${f.id}`, f, `${d.name}|${f.text}`); }); });
    sc.rules.forEach(p => put('規則:' + p.id, { text: String(p.text || '').replace(/[\s，,。.、；;：:（）()「」〈〉]/g, ''), about: p.about || null }, p.text));
    sc.nums.forEach(x => put('數值:' + x.id, { text: x.text }, x.text));
    (st.pages || []).forEach(id => { const nm = (pages[id] || {}).name || id;
      [...(pageFiles[id] || [])].forEach(f => { P['畫面:' + f] = [hsh(F[f]), `〈${nm}〉的畫面`]; });
      [...(pageKids[id] || [])].forEach(f => { P['畫面:' + f] = [hsh(F[f]), `〈${nm}〉的畫面`]; }); });
    Object.entries(regs).forEach(([f, r]) => { const by = {};
      r.regions.forEach(g => { if (!(g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => dids.has(x) || sc.derived.has(x)))) return; const k = `程式:${f}:${g.kind}:${g.ids.join(',')}`; (by[k] = by[k] || { g, t: [] }).t.push(g.text); });
      // 分區段的檔（後端、api/index.js 這段畫面跟後端接的地方）都算後端：人看「後端改了」就夠，哪個檔問 AI
      Object.entries(by).forEach(([k, { t }]) => { P[k] = [hsh(t.join('\n')), '後端']; }); });
    // 頁和這條功能的按鈕打的端點，加上區段和端點呼叫到的函式（往下找三層）
    const seen = new Set(), todo = [];
    sc.pages.forEach(p => { (p.api || []).forEach(fn => todo.push([fn, null, 0])); (p.actions || []).filter(sc.own).forEach(a => (a.api || []).forEach(fn => todo.push([fn, null, 0]))); });
    Object.entries(regs).forEach(([f, r]) => { if (!backApp(f)) return; r.regions.forEach(g => { if (g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => dids.has(x) || sc.derived.has(x))) callsIn(g.text).forEach(n => todo.push([n, f, 1])); }); });
    while (todo.length) { const [name, f, dep] = todo.shift(); defsOf(name, f).forEach(d => { const k = `程式:${d.f}:def:${name}`; if (seen.has(k)) return; seen.add(k); P[k] = [hsh(d.text), '後端'];
      if (dep < 3) callsIn(d.text).forEach(n => { if (n !== name && DEFS[n]) todo.push([n, d.f, dep + 1]); }); }); }
    S[st.id] = P; });
  // 共用的：沒歸到任何一頁的前端檔、分區段檔的檔頭、沒有標記的後端檔
  const kids = new Set(Object.values(pageKids).flatMap(s => [...s]));
  Object.entries(F).forEach(([f, t]) => { if (owned.has(f) || kids.has(f)) return; const body = regs[f] ? regs[f].head : t; if (!String(body).trim()) return; shared[f] = hsh(body); });
  const filePages = {}; Object.entries(pageFiles).forEach(([id, set]) => [...set, ...(pageKids[id] || [])].forEach(f => { (filePages[f] = filePages[f] || []).push(id); }));
  return { json: R, filePages, S, shared, usedBy: Object.fromEntries(Object.entries(usedBy).map(([k, v]) => [k, [...v]])), names: Object.fromEntries((R.features || []).map(st => [st.id, fnNameAt(st)])) }; };
// 兩份指紋比出來，照種類寫成人話
const PART_ORD = ['功能', '頁', '資料', '欄位', '規則', '數值', '畫面', '程式'];
// 每一項：s 人話、pre 種類、id 哪一樣（頁 id、資料.欄位、規則 id、檔名…），首頁拿來算影響到哪幾頁
const dropShared = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !(k.startsWith('程式:') && k.includes(':def:') && isSharedBack(k.split(':')[1]))));
const diffItems = (a, b) => { a = dropShared(a); b = dropShared(b); if (!a['功能']) return [{ s: '新功能', pre: '新功能', id: '' }];
  const out = [], keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => PART_ORD.indexOf(x.split(':')[0]) - PART_ORD.indexOf(y.split(':')[0]));
  keys.forEach(k => { const A = a[k], B = b[k]; if (A && B && A[0] === B[0]) return; const pre = k.split(':')[0], id = k.slice(pre.length + 1), L = (B || A)[1], push = s => out.push({ s, pre, id });
    if (pre === '功能') push('功能的說法改了');
    else if (pre === '頁') push(!A ? `多了〈${L}〉` : !B ? `少了〈${L}〉` : `〈${L}〉的按鈕或誰能用改了`);
    else if (pre === '資料') push(!A ? `多用到〈${L}〉` : !B ? `不再用到〈${L}〉` : `〈${L}〉的狀態轉換或關係改了`);
    else if (pre === '欄位') { const [dn, fn] = String(L).split('|'); push(!A ? `${dn}多了欄位〈${fn}〉` : !B ? `${dn}少了欄位〈${fn}〉` : `${dn}的欄位〈${fn}〉改了`); }
    else if (pre === '規則') { const p = (J.principles || []).find(x => x.id === id), k = p ? ruleKind(p) : '業務邏輯'; push(!A ? `新的${k}：${L}` : !B ? `拿掉${k}：${L}` : `${k}改了：${L}`); }
    else if (pre === '數值') push(!A ? `新的數值要定：${L}` : !B ? `數值定了：${L}` : `數值改了：${L}`);
    else push(`${L}改了`); });   // 畫面：〈報價單詳細〉的畫面改了；程式：後端改了、畫面改了
  return out; };
const diffParts = (a, b) => [...new Set(diffItems(a, b).map(x => x.s))];
const NOWS = snapNow(), NOWP = partsOf(NOWS);
// 程式裡有沒有標記（系統架構・頁面／功能／資料）。既有的系統剛開始用，一個都還沒標：標記的檢查先不擋，提醒一行
const MARKED = Object.values(NOWS.files).some(t => /系統架構・(功能|資料|頁面) /.test(t));
// 後端、api 照功能分區段了沒：只標了頁（既有的系統先標頁，才算得出頁做到哪）不開區段的檢查
const REGION_MARKED = Object.values(NOWS.files).some(t => /系統架構・(功能|資料) /.test(t));
