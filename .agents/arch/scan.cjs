'use strict';
// 掃 apps/，寫出 frontend.md（畫面、路由）和 backend.md（資料、API）。認的是 lean-stack 這一套：Vue router、Django model、django-ninja 的 Router。
// 名字從程式裡的一行標記來：畫面檔開頭「// 畫面：員工列表、員工編輯對話框」、model 上面「# 資料：員工」、端點上面「# 功能：查詢員工」（到下一個「# 功能：」為止）。
// 沒寫標記的照樣列，名字先用程式裡的名字。
const fs = require('fs'), path = require('path');

const SKIP = new Set(['node_modules', '.venv', '__pycache__', 'migrations', 'dist', 'tests', 'test-results']);
const walk = (dir, keep, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, keep, out); else if (keep(e.name)) out.push(f);
  }
  return out;
};
const read = f => fs.readFileSync(f, 'utf8');
const names = s => s.split(/[、,，]/).map(x => x.trim()).filter(Boolean);
const NOTE = '<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->';

function scan(root) {
  const rel = f => path.relative(root, f).split(path.sep).join('/');
  const apps = path.join(root, 'apps'), notes = [];
  const appDirs = fs.existsSync(apps) ? fs.readdirSync(apps, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(apps, e.name)) : [];
  const backs = appDirs.filter(d => fs.existsSync(path.join(d, 'manage.py')));
  const fronts = appDirs.filter(d => fs.existsSync(path.join(d, 'src', 'router')));

  // 角色的中文名：後端 class Role(TextChoices) 的每一行，加前台的訪客、會員
  const roleName = { guest: '訪客', member: '會員', admin: '管理員' };
  const pyFiles = backs.flatMap(d => walk(d, n => n.endsWith('.py')));
  pyFiles.forEach(f => { for (const m of read(f).matchAll(/^\s+[A-Z_]+\s*=\s*'([a-z_]+)',\s*'([^']+)'/gm)) roleName[m[1]] = m[2]; });

  // 前端：路由表每一筆、它載入的畫面檔
  const screens = [], routes = [], byFile = new Map();
  fronts.forEach(d => {
    const vite = ['vite.config.js', 'vite.config.ts'].map(n => path.join(d, n)).find(fs.existsSync);
    const base = ((vite && read(vite).match(/\bbase:\s*['"]([^'"]+)['"]/)) || [])[1] || '/';
    walk(path.join(d, 'src', 'router'), n => /\.(js|ts)$/.test(n)).forEach(rf => {
      const t = read(rf).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const m of t.matchAll(/\{\s*path:\s*['"]([^'"]*)['"]((?:[^{}]|\{[^{}]*\})*)\}/g)) {
        const c = m[2].match(/import\(\s*['"]@\/([^'"]+)['"]\s*\)/);
        if (!c) continue;
        const file = path.join(d, 'src', c[1]);
        if (!byFile.has(file)) {
          const head = fs.existsSync(file) ? read(file).split('\n').slice(0, 8).join('\n') : '';
          const mark = head.match(/(?:\/\/|<!--)\s*畫面：\s*([^\n]*?)\s*(?:-->)?\s*$/m);
          const title = (m[2].match(/\btitle:\s*['"]([^'"]+)['"]/) || [])[1];
          let ns = mark ? names(mark[1]) : [title || path.basename(file).replace(/\.\w+$/, '')];
          if (!mark && !title) notes.push(`${rel(file)} 沒有名字，先用檔名：在檔案開頭的 <script setup> 底下加一行「// 畫面：這一頁的名字」。`);
          ns = ns.map(n => {
            if (!screens.some(s => s.name === n)) return n;
            notes.push(`畫面「${n}」有兩個檔都叫這個名字（${rel(file)} 是第二個）：改其中一個檔的「// 畫面：」。這次先寫成「${n}（${path.basename(d)}）」。`);
            return `${n}（${path.basename(d)}）`;
          });
          ns.forEach(n => screens.push({ name: n, file: rel(file) }));
          byFile.set(file, ns);
        }
        const r = m[2].match(/\broles:\s*\[([^\]]*)\]/);
        const who = /\bpublic:\s*true/.test(m[2]) ? '不用登入' : r ? [...r[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => roleName[x[1]] || x[1]).join('、') : '';
        const p = (base.replace(/\/$/, '') + '/' + m[1].replace(/^\//, '')).replace(/(.)\/$/, '$1');
        if (!routes.some(x => x.path === p)) routes.push({ path: p, screens: byFile.get(file), who });
      }
    });
  });

  // 後端：model、每個 Router 掛在哪個網址底下、每支端點
  const data = [], api = [];
  const prefix = new Map(), text = new Map(pyFiles.map(f => [f, read(f)]));
  backs.forEach(d => {
    const urls = walk(d, n => n === 'urls.py').map(read).join('\n');
    const mount = (urls.match(/path\(\s*['"]([^'"]*)['"]\s*,\s*(\w+)\.urls/) || [])[1];
    const moduleFile = mod => pyFiles.find(f => f.startsWith(d) && (rel(f).endsWith('/' + mod.replace(/\./g, '/') + '.py')));
    pyFiles.filter(f => f.startsWith(d) && /=\s*NinjaAPI\(/.test(text.get(f))).forEach(f => prefix.set(f, '/' + (mount || '').replace(/^\/|\/$/g, '')));
    for (let round = 0; round < 5; round++) pyFiles.filter(f => f.startsWith(d) && prefix.has(f)).forEach(f => {
      const t = text.get(f), from = {};
      for (const m of t.matchAll(/^from\s+([\w.]+)\s+import\s+\(?([^()\n]+(?:\n[^()\n]+)*?)\)?\s*$/gm)) names(m[2]).forEach(x => { const [orig, alias] = x.split(/\s+as\s+/); from[(alias || orig).trim()] = m[1]; });
      for (const m of t.matchAll(/^\s*\w+\.add_router\(\s*['"]([^'"]*)['"]\s*,\s*(\w+)/gm)) {
        const child = from[m[2]] && moduleFile(from[m[2]]);
        if (child && !prefix.has(child)) prefix.set(child, prefix.get(f) + m[1]);
      }
    });
  });
  pyFiles.forEach(f => {
    const lines = text.get(f).split('\n');
    if (path.basename(f) === 'models.py') lines.forEach((l, i) => {
      const c = l.match(/^class (\w+)\(/);
      if (!c) return;
      let end = i + 1; while (end < lines.length && !/^\S/.test(lines[end])) end++;
      const body = lines.slice(i + 1, end);
      if (body.some(x => /^\s+abstract\s*=\s*True/.test(x))) return;
      const mark = lines.slice(Math.max(0, i - 3), i).map(x => x.match(/^#\s*資料：\s*(.+?)\s*$/)).filter(Boolean).pop();
      if (!mark) notes.push(`${rel(f)} 的 ${c[1]} 沒有名字，先用程式裡的名字：在「class ${c[1]}」上面加一行「# 資料：它的名字」。`);
      const fields = body.map(x => x.match(/^\s{4}(\w+)\s*=\s*models\.\w+\(\s*(?:['"]([^'"]+)['"])?/)).filter(Boolean).map(x => x[2] || x[1]);
      const name = mark ? mark[1] : c[1];
      if (!data.some(x => x.name === name)) data.push({ name, model: c[1], fields, file: rel(f) });
    });
    let fn = '';
    lines.forEach((l, i) => {
      const mk = l.match(/^#\s*功能：\s*(.+?)\s*$/);
      if (mk) { fn = names(mk[1]).join('、'); return; }
      const e = l.match(/^@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/);
      if (!e) return;
      const def = lines.slice(i + 1, i + 6).map(x => x.match(/^(?:async\s+)?def\s+(\w+)/)).find(Boolean);
      const p = ((prefix.get(f) || '') + e[2].replace(/\{\w+:(\w+)\}/g, '{$1}')).replace(/(.)\/$/, '$1') || '/';
      const name = `${e[1].toUpperCase()} ${p}`;
      if (!api.some(x => x.name === name)) api.push({ name, fn, def: def ? def[1] : '', file: rel(f) });
    });
  });

  const cells = xs => xs.join('｜').replace(/(｜)+$/, '');
  const frontend = ['# 前端', '', NOTE, '', '## 畫面', '', ...screens.map(s => `- ${s.name}：${s.file}`), '', '## 路由', '', ...routes.map(r => `- ${r.path}：${cells([r.screens.join('、'), r.who])}`), ''].join('\n');
  const backend = ['# 後端', '', NOTE, '', '## 資料', '', ...data.map(d => `- ${d.name}：${cells([d.model, d.fields.join('、'), d.file])}`), '', '## API', '', ...api.map(a => `- ${a.name}：${cells([a.fn, a.def, a.file])}`), ''].join('\n');
  return { frontend, backend, notes, count: { screens: screens.length, routes: routes.length, data: data.length, api: api.length } };
}

module.exports = { scan };
