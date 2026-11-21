'use strict';
// 測試：從資料檔所在的資料夾往上找專案根（有 apps/ 的那一層），掃 apps 底下的測試檔，收集 test_ 開頭的函式名
// 找不到程式（示範資料夾、還沒有專案）就是 null
const TEST_BODIES = new Map();   // test_rule_x／test_act_x／test_page_x → { file, text, ctx }（ctx：它那個 class 的裝飾器和 setUp，查「換成假的」用）
const TEST_XFAIL = new Set();    // 同名測試標了 @unittest.expectedFailure：程式沒照規則做、還不能修（要人先定），上線關卡擋
const TEST_EMPTY = new Set();    // 有同名測試的名字，但裡面沒有任何檢查（assert）：不算有測試
const TEST_NAMES = (() => { let dir = path.resolve(path.dirname(src)), root = null;
  for (let i = 0; i < 4 && !root; i++) { if (fs.existsSync(path.join(dir, 'apps'))) root = path.join(dir, 'apps'); dir = path.dirname(dir); }
  if (!root) return null; return STACK.tests({ root, TEST_BODIES, TEST_XFAIL, TEST_EMPTY }); })();
// 頁面對到真的系統：前端在 code.front（和 code.fronts 的前台，每個前端都掃）。頁的 id 寫在程式檔開頭的註解（「系統架構・頁面 quote_list」），
// 前端路由：每一筆的 path、name、它載入的檔、meta.roles（APP 的網址和權限比對共用這一份；2026-10-22 原本兩份 regex 不一樣）
const ROUTES = STACK.routes();
// 網址從路由檔讀。畫面直接做在前端（原型和還沒接後端的頁用前端寫死的資料），不另做一份。找不到程式就是 null
const APP = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null;
  const root = ROOT, files = {}, idsOf = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(f); continue; }
    if (!STACK.isFrontFile(e.name)) continue;
    const rel = path.relative(root, f).split(path.sep).join('/'), ids = [...fs.readFileSync(f, 'utf8').matchAll(/系統架構・頁面 ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g)].flatMap(m => m[1].split(/[、,，]\s*/));
    idsOf[rel] = ids; ids.forEach(id => { files[id] = files[id] || []; if (!files[id].includes(rel)) files[id].push(rel); }); } };
  CODE.fronts.forEach(x => { if (fs.existsSync(path.join(root, x.src))) walk(path.join(root, x.src)); });
  // 路由裡每一筆的 path、name 和它載入的檔（ROUTES，權限比對也用同一份）；同一個檔有好幾個網址，取第一個不帶參數的
  const routes = {}, names = {}, nurl = {};
  ROUTES.forEach(r => { if (idsOf[r.file] === undefined) return; nurl[r.file] = (nurl[r.file] || 0) + 1;
    if (!routes[r.file] || (routes[r.file].includes(':') && !r.path.includes(':'))) { routes[r.file] = r.path; if (r.name) names[r.file] = r.name; } });
  // 路由載入的檔就是一頁的程式；沒寫頁 id 的要提醒
  const views = Object.keys(routes).map(rel => ({ rel, ids: idsOf[rel] || [] }));
  return { files, views, routes, names, nurl };
})();
// 「打開」連到哪一台：code.url（有前台是前台那個網址 5173，後台在它的 /admin；沒有前台是 lean-admin 的 5174）；要連別台，跑產生器時設 APP_URL
const APP_URL = (process.env.APP_URL || CODE.url).replace(/\/$/, '');
