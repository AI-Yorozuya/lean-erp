'use strict';
// 測試：從資料檔所在的資料夾往上找專案根（有 apps/ 的那一層），掃 apps 底下的測試檔，收集 test_ 開頭的函式名
// 找不到程式（示範資料夾、還沒有專案）就是 null
const TEST_BODIES = new Map();   // test_rule_x／test_act_x → { file, text, ctx }（ctx：它那個 class 的裝飾器和 setUp，查「換成假的」用）
const TEST_XFAIL = new Set();    // 同名測試標了 @unittest.expectedFailure：程式沒照規則做、還不能修（要人先定），上線關卡擋
const TEST_EMPTY = new Set();    // 有同名測試的名字，但裡面沒有任何檢查（assert）：不算有測試
const TEST_NAMES = (() => { let dir = path.resolve(path.dirname(src)), root = null;
  for (let i = 0; i < 4 && !root; i++) { if (fs.existsSync(path.join(dir, 'apps'))) root = path.join(dir, 'apps'); dir = path.dirname(dir); }
  if (!root) return null;
  const names = new Set(), walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === '__pycache__') continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/^tests?(_.*)?\.py$|_test\.py$|\.(test|spec)\.[jt]s$/.test(e.name)) { const t = fs.readFileSync(f, 'utf8');
      // python 只認真的函式 def test_x（寫在註解、字串裡的名字不算，2026-10-21）；js 照舊認名字
      // js 只認真的測試：test('test_rule_x' …)／it(…)／describe(…) 的名字、function test_rule_x；註解裡的不算（2026-10-22 稽核：一行 // TODO 就算有測試）
      if (!/\.py$/.test(e.name)) { const code = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
        for (const m of code.matchAll(/\b(?:test|it|describe)(?:\.\w+)?\(\s*['"`][^'"`]*?\b(test_[A-Za-z0-9_]+)/g)) names.add(m[1]);
        for (const m of code.matchAll(/\bfunction\s+(test_[A-Za-z0-9_]+)\s*\(/g)) names.add(m[1]); }
      // 同名測試的內文（python）：連同它上面的裝飾器，到下一個同層或更外層的 def／class 為止。查「換成假的」用（見 checkNames）
      if (/\.py$/.test(e.name)) { const ls = t.split('\n'), blockAt = (i, ind) => { let s = i; while (s > 0 && new RegExp(`^\\s{${ind}}@`).test(ls[s - 1])) s--;
          let e2 = i + 1; while (e2 < ls.length && !(ls[e2].trim() && (ls[e2].match(/^\s*/)[0].length <= ind) && /^\s*(def |class |@)/.test(ls[e2]))) e2++; return ls.slice(s, e2).join('\n'); };
        // 有沒有檢查：assert、self.assertX、或叫到會 assert 的小工具（同一個檔裡的 self.ok 這種）、別的測試
        const ASSERT_RE = /\bassert|\.assert[A-Z]\w*\(|\bfail\(/, helpers = new Set(); ls.forEach((l, i) => { const h = l.match(/^(\s*)def (\w+)\s*\(/); if (h && !/^test_/.test(h[2]) && ASSERT_RE.test(blockAt(i, h[1].length).split('\n').slice(1).join('\n'))) helpers.add(h[2]); });
        const checks = body0 => { const body = body0.replace(/#.*$/gm, ''); return ASSERT_RE.test(body) || [...body.matchAll(/self\.(\w+)\(/g)].some(x => helpers.has(x[1]) || /^test_/.test(x[1])); };
        // 模組層：import（patch 改名匯入）、setUpModule、寫在最外層的 patch(...).start()，查「換成假的」一起看
        const modTop = ls.filter(l => /^\S/.test(l) && !/^(def|class|@)\b/.test(l)).join('\n') + ls.map((l, k) => /^def setUpModule\s*\(/.test(l) ? '\n' + blockAt(k, 0) : '').join('');
        ls.forEach((l, i) => { const m = l.match(/^(\s*)def (test_[A-Za-z0-9_]+)\s*\(/); if (!m) return; const ind = m[1].length, text = blockAt(i, ind);
          if (/^test_(rule|act)_/.test(m[2]) && !checks(text.split('\n').slice(1).join('\n'))) { TEST_EMPTY.add(m[2]); return; }
          names.add(m[2]); if (!/^test_(rule|act)_/.test(m[2])) return;
          // 它那個 class：class 上的裝飾器、setUp／setUpClass／setUpTestData 也算進來（patch 寫在那裡一樣是換成假的）
          let c = i - 1; while (c >= 0 && !(new RegExp(`^\\s{0,${Math.max(ind - 1, 0)}}class `).test(ls[c]))) c--;
          let ctx = modTop; if (c >= 0) { const cind = ls[c].match(/^\s*/)[0].length; let d0 = c; while (d0 > 0 && new RegExp(`^\\s{${cind}}@`).test(ls[d0 - 1])) d0--; ctx += '\n' + ls.slice(d0, c + 1).join('\n');
            for (let k = c + 1; k < ls.length && !(ls[k].trim() && ls[k].match(/^\s*/)[0].length <= cind); k++) { const sm = ls[k].match(/^(\s*)def (setUp|setUpClass|setUpTestData)\s*\(/); if (sm) ctx += '\n' + blockAt(k, sm[1].length); } }
          // 標了 expectedFailure（函式或它那個 class）：測出程式沒照做，不算守著（2026-10-22：原本只算權限）
          if (/expectedFailure/.test(text.split('\n').filter(x => /^\s*@/.test(x)).join('\n') + '\n' + ctx.split('\n').filter(x => /^\s*@/.test(x)).join('\n'))) TEST_XFAIL.add(m[2]);
          TEST_BODIES.set(m[2], { file: path.relative(path.dirname(root), f).split(path.sep).join('/'), text, ctx }); }); } } } };
  walk(root); return names; })();
// 頁面對到真的系統：前端在 code.front。頁的 id 寫在程式檔開頭的註解（「系統架構・頁面 quote_list」），
// 前端路由：每一筆的 path、name、它載入的檔、meta.roles（APP 的網址和權限比對共用這一份；2026-10-22 原本兩份 regex 不一樣）
const ROUTES = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return []; const srcDir = path.join(ROOT, CODE.front), rp = path.join(srcDir, CODE.router), rts = [], out = [];
  const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  const walkR = d => { if (!fs.existsSync(d)) return; if (fs.statSync(d).isFile()) return rts.push(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walkR(f); else if (/\.js$/.test(e.name)) rts.push(f); } };
  walkR(rp);
  rts.forEach(rt => { const t = fs.readFileSync(rt, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), vars = {}, consts = {};  // 註解裡的例子不算
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)/g)) vars[m[1]] = m[2];
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*(\[[^\]]*\])/g)) consts[m[1]] = arr(m[2]);
    for (const m of t.matchAll(/\{\s*path:\s*['"]([^'"]*)['"]((?:[^{}]|\{[^{}]*\})*)\}/g)) { const c = m[2].match(/component:\s*(?:\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)|(\w+))/); if (!c) continue;
      const v = c[1] || vars[c[2]]; if (!v) continue; const r = m[2].match(/meta:\s*\{[^}]*\broles:\s*(\[[^\]]*\]|\w+)/), nm = (m[2].match(/\bname:\s*['"]([^'"]+)['"]/) || [])[1];
      out.push({ path: m[1].startsWith('/') ? m[1] : '/' + m[1], file: CODE.front + '/' + v, name: nm || null, roles: r ? (r[1].startsWith('[') ? arr(r[1]) : consts[r[1]] || null) : null }); } });
  return out; })();
// 網址從路由檔讀。畫面直接做在前端（只有頁面的頁用前端寫死的資料），不另外做原型。找不到程式就是 null
const APP = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null;
  const root = ROOT, srcDir = path.join(root, CODE.front), files = {}, idsOf = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(f); continue; }
    if (!/\.(vue|js)$/.test(e.name)) continue;
    const rel = path.relative(root, f).split(path.sep).join('/'), ids = [...fs.readFileSync(f, 'utf8').matchAll(/系統架構・頁面 ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g)].flatMap(m => m[1].split(/[、,，]\s*/));
    idsOf[rel] = ids; ids.forEach(id => { files[id] = files[id] || []; if (!files[id].includes(rel)) files[id].push(rel); }); } };
  walk(srcDir);
  // 路由裡每一筆的 path、name 和它載入的檔（ROUTES，權限比對也用同一份）；同一個檔有好幾個網址，取第一個不帶參數的
  const routes = {}, names = {}, nurl = {};
  ROUTES.forEach(r => { if (idsOf[r.file] === undefined) return; nurl[r.file] = (nurl[r.file] || 0) + 1;
    if (!routes[r.file] || (routes[r.file].includes(':') && !r.path.includes(':'))) { routes[r.file] = r.path; if (r.name) names[r.file] = r.name; } });
  // 路由載入的檔就是一頁的程式；沒寫頁 id 的要提醒
  const views = Object.keys(routes).map(rel => ({ rel, ids: idsOf[rel] || [] }));
  return { files, views, routes, names, nurl };
})();
// 「打開」連到哪一台：code.url（預設 lean-admin 的 vite port）；要連別台，跑產生器時設 APP_URL
const APP_URL = (process.env.APP_URL || CODE.url).replace(/\/$/, '');
