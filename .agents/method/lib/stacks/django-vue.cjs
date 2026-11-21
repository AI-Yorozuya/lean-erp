'use strict';
// ── Django-Ninja + Vue 3 的掃描器（lean-stack 自己這一套；介面見 lib/stack.cjs）──
//   後端：ninja 的 @router.get(…)、DRF 的 @action／ViewSet；誰能打看 require_role(request, …)（認 Employee.Role.X、同檔的大寫常數、*TUPLE、'boss'），
//         沒寫就看 code.auth 的 auth= 符號、code.back_roles 的路徑前綴；角色 id 從 class Role(…) 讀。測試認 test_*.py（真的 def test_x、要有 assert）和 .spec.js／.test.js。
//   前端：Vue router 的 { path, component: () => import('@/…'), meta: { roles } }；側欄是 nav 陣列的 { to, roles, label, children }；import 順著 @/ 和相對路徑找。
globalThis.STACK_IMPL = (() => {
  let ROLE_IDS = {};
  const readRoleIds = files => { const m = {}; Object.entries(files).forEach(([f, t]) => { if (!/\.py$/.test(f)) return; const c = String(t).match(/class Role\([^)]*\):\n((?:[ \t]+\w+\s*=\s*['"][^'"]+['"].*\n)+)/); if (c) for (const x of c[1].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)) m[x[1]] = x[2]; }); return m; };
  const rolesIn = (s, consts) => { const out = new Set(); for (const m of String(s).matchAll(/\*([A-Z][A-Z0-9_]*)|Role\.([A-Z][A-Z0-9_]*)|['"]([a-z][a-z0-9_]*)['"]|(?<![\w.*])([A-Z][A-Z0-9_]+)\b/g)) { if (m[1] || m[4]) (consts[m[1] || m[4]] || []).forEach(r => out.add(r)); else if (m[2]) out.add(ROLE_IDS[m[2]] || m[2].toLowerCase()); else out.add(m[3]); } return [...out]; };   // *TUPLE、單一常數 BOSS、Role.BOSS、'boss' 都認
  const prefixRoles = f => { const rel = f.startsWith(CODE.back + '/') ? f.slice(CODE.back.length + 1) : f; const k = Object.keys(CODE.backRoles).find(k => rel === k || rel.startsWith(k.replace(/\/?$/, '/'))); return k ? CODE.backRoles[k] : null; };
  const endpoints = files => { ROLE_IDS = readRoleIds(files); const ENDPOINTS_Q = {};
    const out = {}; Object.entries(files).forEach(([f, t]) => { if (!backApp(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return;
      const consts = {}; for (const m of t.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*\(([^)]*)\)/gm)) consts[m[1]] = rolesIn(m[2], consts);
      for (const m of t.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*((?:\w+\.)*Role\.[A-Z][A-Z0-9_]*|['"][a-z][a-z0-9_]*['"])\s*$/gm)) consts[m[1]] = rolesIn(m[2], consts);   // 單一值的常數（2026-10-22 走一遍）
      const lines = t.split('\n'), regs = regionsOf(t).regions;
      const routerAuth = {}; for (const r of t.matchAll(/^(\w+)\s*=\s*Router\(([^)]*)\)/gm)) { const a = r[2].match(/\bauth\s*=\s*(\w+)/); if (a) routerAuth[r[1]] = a[1]; }
      // 同一個檔最外層的小工具（def _turn(request, …)）：裡面有 require_role，端點叫它就算端點擋了那些角色（2026-10-22 稽核：原本只看端點自己的函式本體）
      const helpers = {}; lines.forEach((l, i) => { const h = l.match(/^def\s+(\w+)\s*\(/); if (!h) return; let k = i + 1; while (k < lines.length && !(lines[k].trim() && /^\S/.test(lines[k]))) k++;
        const rr = [...lines.slice(i, k).join('\n').matchAll(/require_role\(\s*request\s*,([^)]*)\)/g)]; if (rr.length) helpers[h[1]] = [...new Set(rr.flatMap(x => rolesIn(x[1], consts)))]; });
      lines.forEach((l, i) => { const m = l.match(ENDPOINT_DECOR); if (!m) return;
        let j = i + 1; while (j < lines.length && !/^(async\s+)?def\s+\w+/.test(lines[j])) j++; const d = (lines[j] || '').match(/def\s+(\w+)/); if (!d) return;
        let k = j + 1; while (k < lines.length && !(lines[k].trim() && /^\S/.test(lines[k]))) k++;
        const body = lines.slice(j, k).join('\n'), rr = [...body.matchAll(/require_role\(\s*request\s*,([^)]*)\)/g)];
        const viaHelper = [...new Set([...body.split('\n').slice(1).join('\n').matchAll(/\b(\w+)\(\s*request\b/g)].map(x => x[1]).filter(n => helpers[n] && n !== d[1]))];
        // auth=：寫在端點上的優先，沒寫就照它那個 Router(…, auth=…)（門預設是關的：router 層掛 auth；2026-11-16 會員的 router 掛 member_auth）
        const dm = lines.slice(i, j).join(' ').match(/auth\s*=\s*(\w+)/), rv = (l.match(/^@(\w+)\./) || [])[1], am = dm || (routerAuth[rv] ? [null, routerAuth[rv]] : null);
        const g = regs.filter(x => x.from <= i).pop() || null, authRoles = am && CODE.auth[am[1]] ? CODE.auth[am[1]] : null;
        const ep = { fn: d[1], f, line: i + 1, method: m[1].toUpperCase(), path: m[2], public: !!am && am[1] === 'None', unread: rr.length > 0 && !rr.flatMap(x => rolesIn(x[1], consts)).length, roles: rr.length ? [...new Set(rr.flatMap(x => rolesIn(x[1], consts)))] : viaHelper.length ? [...new Set(viaHelper.flatMap(n => helpers[n]))] : authRoles || prefixRoles(f), region: g ? { kind: g.kind, ids: g.ids } : null };
        (out[d[1]] = out[d[1]] || []).push(ep); const q = `${backApp(f)}.${d[1]}`; (ENDPOINTS_Q[q] = ENDPOINTS_Q[q] || []).push(ep); }); });
    return { byName: out, byApp: ENDPOINTS_Q, roleIds: ROLE_IDS }; }
  const ENDPOINT_DECOR = /^@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/;
  const ENDPOINT_RE = /^@\w+\.(get|post|put|patch|delete)\(|^\s*@action\(|^class \w+\([^)]*(ViewSet|APIView)\b/;
  const resolveSpec = (dir, p, files) => { if (p.startsWith('@/')) p = ((frontOf(dir + '/x') || {}).src || CODE.front) + '/' + p.slice(2); else if (p.startsWith('.')) p = path.posix.normalize(dir + '/' + p); else return null;
    return [p, p + '.vue', p + '.js', p + '/index.js'].find(x => files[x] !== undefined) || null; };
  const importsOf = (rel, text, files) => { const dir = path.posix.dirname(rel), outs = [], add = c => { if (c && !outs.includes(c)) outs.push(c); };
    for (const m of String(text).matchAll(/import\s+(?:([\w*\s{},$]+?)\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const c = resolveSpec(dir, m[2] || m[3], files); if (!c) continue;
      const names = m[1] ? [...m[1].matchAll(/\{([^}]*)\}/g)].flatMap(x => x[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) : [];
      const barrel = names.length ? names.map(n => { const e = String(files[c]).match(new RegExp('export\\s*\\{\\s*default\\s+as\\s+' + n + '\\s*\\}\\s*from\\s*[\'"]([^\'"]+)[\'"]')); return e ? resolveSpec(path.posix.dirname(c), e[1], files) : null; }) : [];
      if (barrel.length && barrel.every(Boolean)) barrel.forEach(add); else add(c); }
    return outs; };
  const defs = F => {
    const DEFS = {}; Object.entries(F).forEach(([f, t]) => { if (!backApp(f) || isSharedBack(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return; const ls = String(t).split('\n'), starts = [];
      ls.forEach((l, i) => { const m = l.match(/^(?:async\s+)?(?:def|class)\s+(\w+)/) || l.match(/^([A-Z][A-Z0-9_]*)\s*=/); if (!m) return; let s0 = i; while (s0 > 0 && /^@/.test(ls[s0 - 1])) s0--; starts.push({ name: m[1], s0, i }); });
      starts.forEach((d, n) => { let e = d.i + 1; while (e < ls.length && !(ls[e].trim() && /^[^\s)\]]/.test(ls[e]))) e++; (DEFS[d.name] = DEFS[d.name] || []).push({ f, text: ls.slice(d.s0, e).join('\n') }); }); });
    return DEFS; };
  return {
    id: 'django-vue',
    testCommand: 'uv run python manage.py test',
    isCode: f => /\.(vue|js|py)$/.test(f) && !/(^|\/)(node_modules|\.venv|__pycache__|migrations|dist|tests)\//.test(f) && !/(^|\/)(tests?(_[^/]*)?\.py|test_[^/]*\.py|[^/]*_test\.py|[^/]*\.(test|spec)\.js)$/.test(f),
    isBackCode: f => f.endsWith('.py'),
    isFrontFile: name => /\.(vue|js)$/.test(name),
    isModelFile: f => /models\.py$/.test(f),
    modelAt: l => (String(l).match(/^class (\w+)\(/) || [])[1] || null,
    isEndpointLine: l => ENDPOINT_RE.test(l),
    importedModules: t => [...String(t).matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)].map(m => m[1] || m[2]),
    tests: ({ root, TEST_BODIES, TEST_XFAIL, TEST_EMPTY }) => {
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
              if (/^test_(rule|act|page)_/.test(m[2]) && !checks(text.split('\n').slice(1).join('\n'))) { TEST_EMPTY.add(m[2]); return; }
              names.add(m[2]); if (!/^test_(rule|act|page)_/.test(m[2])) return;
              // 它那個 class：class 上的裝飾器、setUp／setUpClass／setUpTestData 也算進來（patch 寫在那裡一樣是換成假的）
              let c = i - 1; while (c >= 0 && !(new RegExp(`^\\s{0,${Math.max(ind - 1, 0)}}class `).test(ls[c]))) c--;
              let ctx = modTop; if (c >= 0) { const cind = ls[c].match(/^\s*/)[0].length; let d0 = c; while (d0 > 0 && new RegExp(`^\\s{${cind}}@`).test(ls[d0 - 1])) d0--; ctx += '\n' + ls.slice(d0, c + 1).join('\n');
                for (let k = c + 1; k < ls.length && !(ls[k].trim() && ls[k].match(/^\s*/)[0].length <= cind); k++) { const sm = ls[k].match(/^(\s*)def (setUp|setUpClass|setUpTestData)\s*\(/); if (sm) ctx += '\n' + blockAt(k, sm[1].length); } }
              // 標了 expectedFailure（函式或它那個 class）：測出程式沒照做，不算守著（2026-10-22：原本只算權限）
              if (/expectedFailure/.test(text.split('\n').filter(x => /^\s*@/.test(x)).join('\n') + '\n' + ctx.split('\n').filter(x => /^\s*@/.test(x)).join('\n'))) TEST_XFAIL.add(m[2]);
              TEST_BODIES.set(m[2], { file: path.relative(path.dirname(root), f).split(path.sep).join('/'), text, ctx }); }); } } } };
      walk(root); return names;
    },
    endpoints,
    // 每個前端（後台、前台）的路由各讀各的：file 相對專案根，front 是它那個前端的 src
    routes: () => { if (!ROOT) return []; const out = [];
  const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  CODE.fronts.forEach(fr => { const srcDir = path.join(ROOT, fr.src); if (!fs.existsSync(srcDir)) return; const rp = path.join(srcDir, fr.router), rts = [];
  const walkR = d => { if (!fs.existsSync(d)) return; if (fs.statSync(d).isFile()) return rts.push(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walkR(f); else if (/\.js$/.test(e.name)) rts.push(f); } };
  walkR(rp);
  rts.forEach(rt => { const t = fs.readFileSync(rt, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), vars = {}, consts = {};  // 註解裡的例子不算
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)/g)) vars[m[1]] = m[2];
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*(\[[^\]]*\])/g)) consts[m[1]] = arr(m[2]);
    for (const m of t.matchAll(/\{\s*path:\s*['"]([^'"]*)['"]((?:[^{}]|\{[^{}]*\})*)\}/g)) { const c = m[2].match(/component:\s*(?:\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)|(\w+))/); if (!c) continue;
      const v = c[1] || vars[c[2]]; if (!v) continue; const r = m[2].match(/meta:\s*\{[^}]*\broles:\s*(\[[^\]]*\]|\w+)/), nm = (m[2].match(/\bname:\s*['"]([^'"]+)['"]/) || [])[1];
      out.push({ path: m[1].startsWith('/') ? m[1] : '/' + m[1], file: fr.src + '/' + v, front: fr.src, name: nm || null, roles: r ? (r[1].startsWith('[') ? arr(r[1]) : consts[r[1]] || null) : null }); } }); });
  return out; },
    // 每個前端的側欄（前台是上面那排選單）各讀各的：front 是它那個前端的 src，只跟同一個前端的路由比
    nav: () => { const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
    const nav = [];
    CODE.fronts.forEach(fr => { const navF = path.join(ROOT, fr.nav);
    if (fs.existsSync(navF)) { const t = fs.readFileSync(navF, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^'"\n]*$/gm, ''), s = t.search(/const\s+nav\s*=\s*\[/);
      const close = (txt, at) => { let dep = 0, q = null; for (let i = at; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === q && txt[i - 1] !== '\\') q = null; continue; } if (ch === '"' || ch === "'" || ch === '`') q = ch; else if (ch === '[' || ch === '{') dep++; else if (ch === ']' || ch === '}') { dep--; if (!dep) return i; } } return -1; };
      const objs = txt => { const out = []; let i = 0; while ((i = txt.indexOf('{', i)) >= 0) { const e = close(txt, i); if (e < 0) break; out.push(txt.slice(i, e + 1)); i = e + 1; } return out; };
      const walkN = (txt, inherit, group) => objs(txt).forEach(o => { const ch = o.search(/children:\s*\[/); let own = o, kids = null;
        if (ch >= 0) { const a = o.indexOf('[', ch), e = close(o, a); kids = o.slice(a + 1, e); own = o.slice(0, ch) + o.slice(e + 1); }
        const r = own.match(/\broles:\s*(\[[^\]]*\])/), roles = r ? arr(r[1]) : inherit, to = own.match(/\bto:\s*['"]([^'"]+)['"]/);
        // 選單上的字（label）和它在哪一組底下：知識庫寫「側欄〈人事〉→〈員工〉」用
        const label = (own.match(/\blabel:\s*['"]([^'"]+)['"]/) || [])[1] || null;
        if (to) nav.push({ to: to[1], roles, label, group: group || null, front: fr.src }); if (kids) walkN(kids, roles, label); });
      if (s >= 0) { const a = t.indexOf('[', s), e = close(t, a); walkN(t.slice(a + 1, e), null); } } });
      return nav; },
    imports: importsOf,
    defs,
  }; })();
