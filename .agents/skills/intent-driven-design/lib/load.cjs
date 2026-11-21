'use strict';
const out = POS[1] || (isDir ? path.join(arg, '系統架構.html') : src.replace(/\.json$/, '.html'));
// ── 正本一份，分了模組就照模組拆成幾個檔（2026-10-23 使用者：大了就照模組拆；學 Redocly 的 split／bundle：入口檔留共用的，其餘照規則放）──
//   系統架構.json 留整套共用的（system、roles、modules、code…）和不屬於任何一塊的；系統架構/<模組 id>.json 放那一塊的資料、功能、頁、規則、案例、詞。
//   一項住哪個檔不讓人挑，照它跟著的那種資料（archHome）；合起來照模組的順序排（穩定排序），所以拆了再合跟沒拆一字不差，功能編號也不變。
//   fingerprint.cjs 讀某一版、wiki.cjs 讀上一版也用這兩支，三處合法一樣
// params：系統設定好的數字 (每才 70 元…) 只宣告一次，文字用 {param_…} 引用 (2026-10-29 ns-erp)；寫在哪個檔都可以 (沒掛 data 的不檢查住哪)
// analyses：主管問一份資料的整體時看什麼 (指標卡、前幾名、佔比、趨勢)，助理照這份附圖、算結論 (2026-10-30 ns-erp)；跟著 data 住
const ARCH_KEYS = ['data', 'features', 'pages', 'principles', 'cases', 'terms', 'params', 'analyses'];
const archHome = R => { const D = new Map(), F = new Map(), P = new Map(); (R.data || []).forEach(d => d && D.set(d.id, d)); (R.features || []).forEach(f => f && F.set(f.id, f)); (R.pages || []).forEach(p => p && P.set(p.id, p));
  const ofData = (id, seen = new Set()) => { const d = D.get(id); if (!d || seen.has(id)) return null; seen.add(id); if (d.module) return d.module; const p = (Array.isArray(d.refs) ? d.refs : []).find(r => r && r.part); return p ? ofData(p.to, seen) : null; };
  const ofFeature = f => { if (!f) return null; if (f.data) return ofData(f.data); const ps = (f.pages || []).map(id => P.get(id)).filter(Boolean), p = ps.find(x => x.kind !== 'widget') || ps[0]; return p ? ofData(p.data) : null; };
  return (k, x) => { if (!x || typeof x !== 'object') return null;
    if (k === 'data') return ofData(x.id); if (k === 'features') return ofFeature(x); if (k === 'pages') return ofData(x.data);
    if (k === 'cases') return ofFeature(F.get(x.feature));
    if (k === 'principles') return x.data ? ofData(x.data) : ofFeature(F.get(x.feature));
    if (k === 'terms' || k === 'analyses') return x.data ? ofData(x.data) : null;
    if (k === 'params') return x.data ? ofData(x.data) : ANY_HOME; return null; }; };
const ANY_HOME = Symbol('any');
// 模組的分類（Bounded Context Canvas 的 Strategic Classification）：核心（這套系統為它而存在）、支援（核心要用、不是差異所在）、通用（帳號、批次任務這類每家都一樣的）
const MOD_KINDS = { core: '核心', supporting: '支援', generic: '通用' };
const archWhere = m => m ? `系統架構/${m}.json` : '系統架構.json';
// index：系統架構.json；parts：[{ mod, name, json }] 每個模組檔。回 { R：合起來的一份, problems：放錯檔、對不到模組 }
const assembleArch = (index, parts) => {
  const R = { ...index }, problems = [], from = new Map(), mids = (index.modules || []).map(m => m && m.id);
  ARCH_KEYS.forEach(k => { R[k] = Array.isArray(index[k]) ? [...index[k]] : index[k] === undefined ? undefined : index[k]; (Array.isArray(R[k]) ? R[k] : []).forEach(x => from.set(x, null)); });
  parts.forEach(pt => { if (!mids.includes(pt.mod)) problems.push(`${pt.name} 對不到 modules 裡任何一塊：模組檔的檔名就是模組 id`);
    Object.keys(pt.json || {}).forEach(k => { if (!ARCH_KEYS.includes(k)) problems.push(`${pt.name} 裡有 ${k}：模組檔只放 ${ARCH_KEYS.join('、')}，整套共用的寫在 系統架構.json`); });
    ARCH_KEYS.forEach(k => { const xs = (pt.json || {})[k]; if (!Array.isArray(xs)) return; if (!Array.isArray(R[k])) R[k] = []; xs.forEach(x => { R[k].push(x); from.set(x, pt.mod); }); }); });
  if (parts.length) { const home = archHome(R), seen = new Map();
    ARCH_KEYS.forEach(k => (R[k] || []).forEach(x => { const h = home(k, x), f = from.get(x), id = (x && (x.id || x.text)) || '?';
      if (x && x.id) { const key = `${k}:${x.id}`; if (seen.has(key) && seen.get(key) !== f) problems.push(`${k} ${x.id} 同時寫在 ${archWhere(seen.get(key))} 和 ${archWhere(f)}：一項只住一個檔`); seen.set(key, f); }
      if (h !== ANY_HOME && h !== f && !(h && !mids.includes(h))) problems.push(`${k} ${id} 寫在 ${archWhere(f)}，應該在 ${archWhere(h)}（一項住哪個檔，照它跟著的那種資料決定）`); })); }
  if (mids.length) { const home = archHome(R), ord = m => m == null ? mids.length : mids.indexOf(m);
    ARCH_KEYS.forEach(k => { if (Array.isArray(R[k])) R[k] = R[k].map((x, i) => ({ x, i, o: home(k, x) === ANY_HOME ? ord(from.get(x)) : ord(home(k, x)) })).sort((a, b) => (a.o - b.o) || (a.i - b.i)).map(y => y.x); }); }
  return { R, problems }; };
// 系統架構整層是 AI 照程式和對話整理的，人定的只在 意圖功能.md 和決策紀錄（system.history），所以不逐項標誰定的、也不列要問人的清單：
//   mark 不再使用（工程決定寫 eng: true）、decided 不再使用、alt 不再使用、weight 不再使用、defer 不再使用、system.open 不再使用、numbers 不再使用。
//   舊的 json 還寫著的，讀進來就拿掉（mark 寫 eng 的轉成 eng: true），出頁時提醒一行可以從 json 刪掉（lib/checks.cjs）；seen 收這次讀到哪幾種。
//   fingerprint.cjs 讀某一版的系統架構也過這一支，新舊兩版才比得起來
const GONE_KEYS = ['mark', 'decided', 'alt', 'weight', 'defer'];
const dropGone = (R, seen = new Set()) => { if (!R || typeof R !== 'object') return R;
  const walk = o => { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return;
    GONE_KEYS.forEach(k => { if (o[k] === undefined) return; seen.add(k); if (k === 'mark' && o.mark === 'eng') o.eng = true; delete o[k]; }); Object.values(o).forEach(walk); };
  if (R.numbers !== undefined) { seen.add('numbers'); delete R.numbers; }
  if (R.system && typeof R.system === 'object' && R.system.open !== undefined) { seen.add('system.open'); delete R.system.open; }
  ['roles', 'modules', ...ARCH_KEYS].forEach(k => walk(R[k])); ['external', 'intents', 'musts'].forEach(k => walk((R.system || {})[k])); return R; };
const GONE_SEEN = new Set();
const parseArch = (text, name) => { try { return JSON.parse(text); } catch (e) { console.error(`${name} 不是合法的 JSON：${e.message}`); process.exit(1); } };
const ARCH_DIR = path.basename(src) === '系統架構.json' ? path.join(path.dirname(src), '系統架構') : null;
const ARCH_PARTS = ARCH_DIR && fs.existsSync(ARCH_DIR) && fs.statSync(ARCH_DIR).isDirectory() ? fs.readdirSync(ARCH_DIR).filter(f => f.endsWith('.json')).sort().map(f => ({ mod: f.replace(/\.json$/, ''), name: `系統架構/${f}`, json: dropGone(parseArch(fs.readFileSync(path.join(ARCH_DIR, f), 'utf8'), `系統架構/${f}`), GONE_SEEN) })) : [];
const { R: J, problems: ARCH_PROBLEMS } = assembleArch(dropGone(parseArch(fs.readFileSync(src, 'utf8'), path.basename(src)), GONE_SEEN), ARCH_PARTS);
// 指紋比的是合起來的那一份（還沒補空陣列之前的樣子）
const RAW = JSON.stringify(J);
// 少寫的陣列當空的，不要讓整支產生器 TypeError 崩掉（2026-10-22 稽核：資料沒寫 fields）
['features', 'data', 'pages', 'principles', 'cases', 'roles', 'terms', 'params', 'analyses'].forEach(k => { if (J[k] === undefined) J[k] = []; });
(J.data || []).forEach(d => { if (d && typeof d === 'object') { if (!Array.isArray(d.fields)) d.fields = []; if (!Array.isArray(d.refs)) d.refs = d.refs ? [].concat(d.refs) : []; } });
(J.pages || []).forEach(p => { if (p && typeof p === 'object' && p.actions !== undefined && !Array.isArray(p.actions)) p.actions = []; });
// 專案根：從資料檔所在的資料夾往上找，有 apps/ 的那一層
const ROOT = (() => { let dir = path.resolve(path.dirname(src)); for (let i = 0; i < 4; i++) { if (fs.existsSync(path.join(dir, 'apps'))) return dir; dir = path.dirname(dir); } return null; })();
// 意圖和功能的正本：intents/意圖功能.md（2026-11-16 使用者：從「意圖.md」改名，放的是意圖和人確認過的功能；檔內格式不變）。
//   舊專案只有 意圖.md 照樣讀、檢查照樣跑（提醒改名）；兩個都在就擋下來請人留一個（只讀一個，另一個的修改會被當沒寫），這時候先讀新的
const INTENT_NEW = '意圖功能.md', INTENT_OLD = '意圖.md';
const INTENT_BOTH = fs.existsSync(path.join(path.dirname(src), INTENT_NEW)) && fs.existsSync(path.join(path.dirname(src), INTENT_OLD));
const INTENT_MD = [INTENT_NEW, INTENT_OLD].map(x => path.join(path.dirname(src), x)).find(x => fs.existsSync(x)) || null;
const INTENT_NAME = INTENT_MD ? path.basename(INTENT_MD) : INTENT_NEW;   // 訊息裡寫專案真的在用的檔名
// 意圖功能.md「待釐清」：講過但還沒想清楚、還沒進系統架構的，一行一件；數進總覽，不對 json（2026-10-21 使用者定：意圖功能.md 分已確認、待釐清）
const UNSETTLED = (() => { const f = INTENT_MD; if (!f) return 0; const ls = fs.readFileSync(f, 'utf8').split('\n'), a = ls.findIndex(l => /^##\s*(待釐清|沒討論好的)\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < ls.length && !/^##?\s/.test(ls[k]); k++) if (/^\s*[-*]\s+\S/.test(ls[k])) n++; return n; })();
// 意圖功能.md「先不做」（已確認的那一段裡）：人說過之後再做的，一行一件、附原因。正本只在意圖功能.md，json 不抄、網頁不列（2026-10-23 使用者定）；
//   件數寫進總覽，AI 收到新需求先對照它（設計.md 第 2 步）
const OUT_N = (() => { const f = INTENT_MD; if (!f) return 0; const ls = fs.readFileSync(f, 'utf8').split('\n'), a = ls.findIndex(l => /^#{2,3}\s*先不做(的)?\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < ls.length && !/^#{1,3}\s/.test(ls[k]); k++) if (/^\s*[-*]\s+\S/.test(ls[k])) n++; return n; })();
// 程式在哪：系統架構.json 的 code，路徑都相對專案根；沒寫的照 lean-stack 的位置。
//   front：前端原始碼（@/ 指到這裡）；back：後端；back_apps：後端放各功能 app 的資料夾（預設 back/apps；app 是 Django 的程式資料夾，跟系統架構的模組無關）；
//   api：前端照功能分區段的檔（相對 front，資料夾結尾寫 /）；shared：前端共用的資料夾或檔（相對 front，不算進任何一條功能的指紋）；
//   router：路由檔所在（相對 front，資料夾底下的 .js 都讀）；nav：側欄的檔（相對專案根，寫網址或路由名都認得）；
//   skip：路由載入、不用寫頁 id 的檔（登入這種骨架，相對 front）；url：「打開」連到哪一台（跑產生器時設 APP_URL 優先）
//   stack：程式用哪一套（預設 django-vue），讀程式的掃描器在 lib/stacks/<stack>.cjs，判準和 json 不綁 stack（2026-10-23 使用者定：抽成掃描器介面）
//   e2e：E2E 放哪（相對專案根，預設最上層 e2e/；一支 E2E 可能從前台走到後台，不放在哪個前端底下）
//   auth：端點 auth= 的符號對到角色（{ admin_jwt_auth: ['ops'], jwt_auth: ['player'] }）；back_roles：後端路徑前綴（相對 back）對到角色（{ 'apps/web': ['player'] }）——後台、前台分 app 不分 require_role 的既有系統，沒寫 require_role 的端點照這兩個算誰能打（2026-10-23 gc-fantasy 冷測）
//   fronts：另外幾個前端（前台），每個 { src, api, router, shared, nav, skip }，欄位意思跟上面一樣、路徑相對它自己的 src；沒寫時，有 apps/lean-web/src 就是它（lean-stack 的前台）。
//     每個前端的網址前綴（後台掛在 /admin）從它的 vite.config.js 的 base 讀；路由、側欄只跟同一個前端的比，各前端的 / 不會撞在一起（2026-11-16 前台、會員）
const CODE = (() => { const c = J.code || {}, front = c.front || 'apps/lean-admin/src', back = c.back || 'apps/lean-backend';
  const SHARED_FE = ['components/ui/', 'components/base/', 'components/layout/', 'lib/', 'composables/', 'router/', 'api/', 'assets/', 'main.js', 'App.vue', 'session.js'];
  const baseOf = src => { try { const m = fs.readFileSync(path.join(ROOT || '', path.posix.dirname(src), 'vite.config.js'), 'utf8').match(/^\s*base:\s*['"]([^'"]*)['"]/m); return m ? m[1].replace(/\/+$/, '') : ''; } catch (e) { return ''; } };
  const main = { src: front, api: c.api || ['api/index.js'], router: c.router || 'router/', shared: c.shared || SHARED_FE,
    nav: c.nav || front + '/components/layout/AppShell.vue', skip: c.skip || ['views/LoginView.vue', 'views/BackgroundTaskView.vue', 'views/DashboardView.vue'] };
  const WEB = 'apps/lean-web/src', extra = (Array.isArray(c.fronts) ? c.fronts : ROOT && fs.existsSync(path.join(ROOT, WEB)) ? [{ src: WEB, nav: WEB + '/components/layout/WebShell.vue', skip: ['views/LoginView.vue', 'views/HomeView.vue'] }] : [])
    .filter(f => f && f.src).map(f => ({ src: f.src, api: f.api || ['api/index.js'], router: f.router || 'router/', shared: f.shared || SHARED_FE, nav: f.nav || f.src + '/components/layout/AppShell.vue', skip: f.skip || [] }));
  const fronts = [main, ...extra].map(f => ({ ...f, base: baseOf(f.src) }));
  return { front, fronts, back, backApps: c.back_apps || back + '/apps', api: main.api, router: main.router,
    sharedBack: c.shared_back || ['_common/', 'accounts/', 'progress/', 'health/', 'outbox/', 'staff/permissions.py', 'members/auth.py'],
    shared: main.shared, stack: c.stack || 'django-vue', queue: c.queue || [], auth: { member_auth: ['member'], ...(c.auth || {}) }, backRoles: c.back_roles || {}, nav: main.nav, skip: main.skip,
    url: c.url || (extra.length ? 'http://localhost:5173' : 'http://localhost:5174'), e2e: c.e2e || 'e2e' }; })();
// 一個檔屬於哪個前端（最長的 src 先比）；相對它那個前端的路徑；是不是它那個前端的 api 檔、共用的檔、骨架的頁
const frontOf = f => CODE.fronts.filter(x => f.startsWith(x.src + '/')).sort((a, b) => b.src.length - a.src.length)[0] || null;
const inFront = f => !!frontOf(f), frontRel = f => { const x = frontOf(f); return x ? f.slice(x.src.length + 1) : f; };
const frontApi = f => { const x = frontOf(f); return !!x && listHas(x.api, frontRel(f)); };
const frontShared = f => { const x = frontOf(f); return !!x && listHas(x.shared, frontRel(f)); };
const frontSkip = f => { const x = frontOf(f); return !!x && x.skip.includes(frontRel(f)); };
const listHas = (list, rel) => list.some(x => x.endsWith('/') ? rel.startsWith(x) : rel === x);
// 後端的 app：back_apps 底下的第一層資料夾
const backApp = f => f.startsWith(CODE.backApps + '/') ? f.slice(CODE.backApps.length + 1).split('/')[0] : null;
// 有沒有根據（選填）：basis 寫了至少一句
const hasBasis = x => Array.isArray(x.basis) ? x.basis.length > 0 : !!String(x.basis || '').trim();
// 後端共用的程式（骨架的 app、權限小工具）：指紋不順著呼叫找進去，改了不算改到用到它的每條功能（AI 的測試管；2026-10-22 稽核：改一行 require_role 十條功能全算改到，跟文件不合）
const isSharedBack = f => { const rel = f.startsWith(CODE.backApps + '/') ? f.slice(CODE.backApps.length + 1) : null; return !!rel && CODE.sharedBack.some(s => s.endsWith('/') ? rel.startsWith(s) : rel === s); };
// 骨架帶的 id（skill 的 骨架.json）：從 lean-stack 拉更新、骨架多了規則時，錯誤訊息講得出是骨架帶的
const SKELETON_IDS = (() => { try { const S = JSON.parse(fs.readFileSync(path.join(GEN_DIR, '骨架.json'), 'utf8')); return new Set([...(S.principles || []), ...(S.features || []), ...(S.data || []), ...(S.pages || []), ...(S.modules || [])].map(x => x.id).filter(Boolean)); } catch (e) { return new Set(); } })();
