'use strict';
const out = POS[1] || (isDir ? path.join(arg, '系統架構.html') : src.replace(/\.json$/, '.html'));
const RAW = fs.readFileSync(src, 'utf8');
const J = JSON.parse(RAW);
// 少寫的陣列當空的，不要讓整支產生器 TypeError 崩掉（2026-10-22 稽核：資料沒寫 fields）
['features', 'data', 'pages', 'principles', 'cases', 'roles', 'numbers', 'terms'].forEach(k => { if (J[k] === undefined) J[k] = []; });
(J.data || []).forEach(d => { if (d && typeof d === 'object') { if (!Array.isArray(d.fields)) d.fields = []; if (!Array.isArray(d.refs)) d.refs = d.refs ? [].concat(d.refs) : []; } });
(J.pages || []).forEach(p => { if (p && typeof p === 'object' && p.actions !== undefined && !Array.isArray(p.actions)) p.actions = []; });
// 專案根：從資料檔所在的資料夾往上找，有 apps/ 的那一層
const ROOT = (() => { let dir = path.resolve(path.dirname(src)); for (let i = 0; i < 4; i++) { if (fs.existsSync(path.join(dir, 'apps'))) return dir; dir = path.dirname(dir); } return null; })();
// 意圖.md「沒討論好的」：講過但還沒想清楚、還沒進系統架構的，一行一件；數進地圖，不對 json（2026-10-21 使用者定：意圖.md 分討論好的、沒討論好的）
const UNSETTLED = (() => { const f = path.join(path.dirname(src), '意圖.md'); if (!fs.existsSync(f)) return 0; const ls = fs.readFileSync(f, 'utf8').split('\n'), a = ls.findIndex(l => /^##\s*沒討論好的\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < ls.length && !/^##?\s/.test(ls[k]); k++) if (/^\s*[-*]\s+\S/.test(ls[k])) n++; return n; })();
// 程式在哪：系統架構.json 的 code，路徑都相對專案根；沒寫的照 lean-stack 的位置。
//   front：前端原始碼（@/ 指到這裡）；back：後端；back_apps：後端照功能分區段的模組（預設 back/apps）；
//   api：前端照功能分區段的檔（相對 front，資料夾結尾寫 /）；shared：前端共用的資料夾或檔（相對 front，改了不自動要重驗）；
//   router：路由檔所在（相對 front，資料夾底下的 .js 都讀）；nav：側欄的檔（相對專案根，寫網址或路由名都認得）；
//   skip：路由載入、不用寫頁 id 的檔（登入這種骨架，相對 front）；url：「打開」連到哪一台（跑產生器時設 APP_URL 優先）
const CODE = (() => { const c = J.code || {}, front = c.front || 'apps/lean-admin/src', back = c.back || 'apps/lean-backend';
  return { front, back, backApps: c.back_apps || back + '/apps', api: c.api || ['api/index.js'], router: c.router || 'router/',
    sharedBack: c.shared_back || ['_common/', 'accounts/', 'progress/', 'health/', 'staff/permissions.py'],
    shared: c.shared || ['components/ui/', 'components/base/', 'components/layout/', 'lib/', 'composables/', 'router/', 'api/', 'assets/', 'main.js', 'App.vue', 'session.js'],
    queue: c.queue || [], nav: c.nav || front + '/components/layout/AppShell.vue', skip: c.skip || ['views/LoginView.vue', 'views/BackgroundTaskView.vue', 'views/DashboardView.vue'], url: c.url || 'http://localhost:5174' }; })();
const inFront = f => f.startsWith(CODE.front + '/'), frontRel = f => f.slice(CODE.front.length + 1);
const listHas = (list, rel) => list.some(x => x.endsWith('/') ? rel.startsWith(x) : rel === x);
// 後端分區段的模組：back_apps 底下的第一層資料夾
const backApp = f => f.startsWith(CODE.backApps + '/') ? f.slice(CODE.backApps.length + 1).split('/')[0] : null;
// 有沒有根據：basis 寫了至少一句
const hasBasis = x => Array.isArray(x.basis) ? x.basis.length > 0 : !!String(x.basis || '').trim();
// 後端共用的程式（骨架的 app、權限小工具）：指紋不順著呼叫找進去，改了不讓用到它的功能都變回待驗收（AI 的測試管；2026-10-22 稽核：改一行 require_role 十條功能全回待驗收，跟文件不合）
const isSharedBack = f => { const rel = f.startsWith(CODE.backApps + '/') ? f.slice(CODE.backApps.length + 1) : null; return !!rel && CODE.sharedBack.some(s => s.endsWith('/') ? rel.startsWith(s) : rel === s); };
// 骨架帶的 id（skill 的 骨架.json）：從 lean-stack 拉更新、骨架多了規則時，錯誤訊息講得出是骨架帶的
const SKELETON_IDS = (() => { try { const S = JSON.parse(fs.readFileSync(path.join(GEN_DIR, '骨架.json'), 'utf8')); return new Set([...(S.principles || []), ...(S.features || []), ...(S.data || []), ...(S.pages || [])].map(x => x.id).filter(Boolean)); } catch (e) { return new Set(); } })();
