'use strict';
// ── 權限一層（2026-10-21 使用者定：功能展開成資料、頁面、動作、權限、規格；權限跟資料、頁面、動作一樣是好幾條功能共用的一層）──
//   正本是系統架構的角色：資料的 roles（誰能用）、欄位的 roles（誰看得到這一欄）、頁的 roles（誰看得到）、按鈕的 roles（誰能按），沒寫的照上一層。
//   頁的 api、按鈕的 api 寫它打後端哪幾支端點（函式名；空陣列＝只在畫面，例：匯出 PDF 是瀏覽器列印）。
//   產生器拿程式裡每支端點的 require_role、前端路由的 meta.roles、側欄的 roles 跟系統架構比，對不上就不出頁：權限只改了一邊，人和 AI 都看得到
const ROLE_IDS = (() => { const m = {}; Object.entries(NOWS.files).forEach(([f, t]) => { if (!/\.py$/.test(f)) return; const c = String(t).match(/class Role\([^)]*\):\n((?:[ \t]+\w+\s*=\s*['"][^'"]+['"].*\n)+)/); if (c) for (const x of c[1].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)) m[x[1]] = x[2]; }); return m; })();
const rolesIn = (s, consts) => { const out = new Set(); for (const m of String(s).matchAll(/\*([A-Z][A-Z0-9_]*)|Role\.([A-Z][A-Z0-9_]*)|['"]([a-z][a-z0-9_]*)['"]|(?<![\w.*])([A-Z][A-Z0-9_]+)\b/g)) { if (m[1] || m[4]) (consts[m[1] || m[4]] || []).forEach(r => out.add(r)); else if (m[2]) out.add(ROLE_IDS[m[2]] || m[2].toLowerCase()); else out.add(m[3]); } return [...out]; };   // *TUPLE、單一常數 BOSS、Role.BOSS、'boss' 都認
// 後端每支端點：函式名、哪個檔哪一行、在哪個區段、誰能打（require_role；沒寫就看 code.auth 的 auth= 符號、code.back_roles 的路徑前綴；都沒有＝登入的都能打；auth=None＝不用登入）
//   同一個函式名在兩個 app 各一支（前台、後台都有 create_contest）：api 寫 app.函式名 就對得到（epOf）
const ENDPOINTS_Q = {};
const epOf = fn => fn.includes('.') ? ENDPOINTS_Q[fn] : ENDPOINTS[fn];
const prefixRoles = f => { const rel = f.startsWith(CODE.back + '/') ? f.slice(CODE.back.length + 1) : f; const k = Object.keys(CODE.backRoles).find(k => rel === k || rel.startsWith(k.replace(/\/?$/, '/'))); return k ? CODE.backRoles[k] : null; };
const ENDPOINTS = (() => { const out = {}; Object.entries(NOWS.files).forEach(([f, t]) => { if (!backApp(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return;
    const consts = {}; for (const m of t.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*\(([^)]*)\)/gm)) consts[m[1]] = rolesIn(m[2], consts);
    for (const m of t.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*((?:\w+\.)*Role\.[A-Z][A-Z0-9_]*|['"][a-z][a-z0-9_]*['"])\s*$/gm)) consts[m[1]] = rolesIn(m[2], consts);   // 單一值的常數（2026-10-22 走一遍）
    const lines = t.split('\n'), regs = regionsOf(t).regions;
    // 同一個檔最外層的小工具（def _turn(request, …)）：裡面有 require_role，端點叫它就算端點擋了那些角色（2026-10-22 稽核：原本只看端點自己的函式本體）
    const helpers = {}; lines.forEach((l, i) => { const h = l.match(/^def\s+(\w+)\s*\(/); if (!h) return; let k = i + 1; while (k < lines.length && !(lines[k].trim() && /^\S/.test(lines[k]))) k++;
      const rr = [...lines.slice(i, k).join('\n').matchAll(/require_role\(\s*request\s*,([^)]*)\)/g)]; if (rr.length) helpers[h[1]] = [...new Set(rr.flatMap(x => rolesIn(x[1], consts)))]; });
    lines.forEach((l, i) => { const m = l.match(ENDPOINT_DECOR); if (!m) return;
      let j = i + 1; while (j < lines.length && !/^(async\s+)?def\s+\w+/.test(lines[j])) j++; const d = (lines[j] || '').match(/def\s+(\w+)/); if (!d) return;
      let k = j + 1; while (k < lines.length && !(lines[k].trim() && /^\S/.test(lines[k]))) k++;
      const body = lines.slice(j, k).join('\n'), rr = [...body.matchAll(/require_role\(\s*request\s*,([^)]*)\)/g)];
      const viaHelper = [...new Set([...body.split('\n').slice(1).join('\n').matchAll(/\b(\w+)\(\s*request\b/g)].map(x => x[1]).filter(n => helpers[n] && n !== d[1]))];
      const g = regs.filter(x => x.from <= i).pop() || null, am = lines.slice(i, j).join(' ').match(/auth\s*=\s*(\w+)/), authRoles = am && CODE.auth[am[1]] ? CODE.auth[am[1]] : null;
      const ep = { fn: d[1], f, line: i + 1, method: m[1].toUpperCase(), path: m[2], public: /auth\s*=\s*None/.test(lines.slice(i, j).join(' ')), unread: rr.length > 0 && !rr.flatMap(x => rolesIn(x[1], consts)).length, roles: rr.length ? [...new Set(rr.flatMap(x => rolesIn(x[1], consts)))] : viaHelper.length ? [...new Set(viaHelper.flatMap(n => helpers[n]))] : authRoles || prefixRoles(f), region: g ? { kind: g.kind, ids: g.ids } : null };
      (out[d[1]] = out[d[1]] || []).push(ep); const q = `${backApp(f)}.${d[1]}`; (ENDPOINTS_Q[q] = ENDPOINTS_Q[q] || []).push(ep); }); });
  return out; })();
// 前端：路由的 meta.roles（每一筆對到它載入的檔）和側欄每一項的 roles（沒寫的照它那一組）
const FRONT_PERMS = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null; const routes = ROUTES.map(r => ({ path: r.path, file: r.file, roles: r.roles }));
  const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  // 側欄：nav 陣列裡每個 { to, roles } 和它那一組的 roles
  const nav = [], navF = path.join(ROOT, CODE.nav);
  if (fs.existsSync(navF)) { const t = fs.readFileSync(navF, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^'"\n]*$/gm, ''), s = t.search(/const\s+nav\s*=\s*\[/);
    const close = (txt, at) => { let dep = 0, q = null; for (let i = at; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === q && txt[i - 1] !== '\\') q = null; continue; } if (ch === '"' || ch === "'" || ch === '`') q = ch; else if (ch === '[' || ch === '{') dep++; else if (ch === ']' || ch === '}') { dep--; if (!dep) return i; } } return -1; };
    const objs = txt => { const out = []; let i = 0; while ((i = txt.indexOf('{', i)) >= 0) { const e = close(txt, i); if (e < 0) break; out.push(txt.slice(i, e + 1)); i = e + 1; } return out; };
    const walkN = (txt, inherit, group) => objs(txt).forEach(o => { const ch = o.search(/children:\s*\[/); let own = o, kids = null;
      if (ch >= 0) { const a = o.indexOf('[', ch), e = close(o, a); kids = o.slice(a + 1, e); own = o.slice(0, ch) + o.slice(e + 1); }
      const r = own.match(/\broles:\s*(\[[^\]]*\])/), roles = r ? arr(r[1]) : inherit, to = own.match(/\bto:\s*['"]([^'"]+)['"]/);
      // 選單上的字（label）和它在哪一組底下：知識庫寫「側欄〈人事〉→〈員工〉」用
      const label = (own.match(/\blabel:\s*['"]([^'"]+)['"]/) || [])[1] || null;
      if (to) nav.push({ to: to[1], roles, label, group: group || null }); if (kids) walkN(kids, roles, label); });
    if (s >= 0) { const a = t.indexOf('[', s), e = close(t, a); walkN(t.slice(a + 1, e), null); } }
  return { routes, nav }; })();
