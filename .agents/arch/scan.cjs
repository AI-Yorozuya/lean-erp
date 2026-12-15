'use strict';
// 掃 apps/，寫出 frontend.md（畫面、路由）和 backend.md（資料、API）。認的是 lean-erp 這一套：Vue router、ent 的 model（db/model）、huma 的路由表（api.go 裡一行一支 huma.Get(…)）。
// 名字從程式裡的一行標記來：畫面檔開頭「// 畫面：員工列表、員工編輯對話框」、model 上面「// 資料：員工」、handler 上面「// 功能：查詢員工」；欄位的名字是 .Comment("…")。
// 沒寫標記的照樣列，名字先用程式裡的名字。
const fs = require('fs'), path = require('path');

const SKIP = new Set(['node_modules', 'migrations', 'gen', 'out', 'dist', 'test-results']);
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
  const backs = appDirs.filter(d => fs.existsSync(path.join(d, 'go.mod')));
  const fronts = appDirs.filter(d => fs.existsSync(path.join(d, 'src', 'router')));

  // 角色的中文名：後端的常數（Boss = entstaff.RoleBOSS）和它的說法（case Boss: return "老闆"）
  const roleName = {};
  const goFiles = backs.flatMap(d => walk(d, n => n.endsWith('.go') && !n.endsWith('_test.go')));
  const text = new Map(goFiles.map(f => [f, read(f)]));
  goFiles.forEach(f => { for (const m of text.get(f).matchAll(/^\s*(\w+)\s*=\s*\w+\.Role([A-Z_]+)\s*$/gm)) {
    const label = text.get(f).match(new RegExp(`case ${m[1]}:\\s*return "([^"]+)"`));
    if (label) roleName[m[2]] = label[1];
  } });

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

  // 後端：db/model 的每張表；路由表的每一支端點，名字寫在它的 handler 上面
  const data = [], api = [];
  const above = (lines, i, key) => { // 往上看緊貼著的註解，找「// 資料：」「// 功能：」
    for (let k = i - 1; k >= 0 && /^\/\//.test(lines[k]); k--) { const m = lines[k].match(new RegExp(`^//\\s*${key}：\\s*(.+?)\\s*$`)); if (m) return m[1]; }
    return '';
  };
  backs.forEach(d => {
    const mine = goFiles.filter(f => f.startsWith(d + path.sep)), prefix = (mine.map(f => text.get(f).match(/^const Prefix = "([^"]+)"/m)).find(Boolean) || [])[1] || '';
    mine.filter(f => rel(f).includes('/db/model/')).forEach(f => {
      const t = text.get(f), lines = t.split('\n');
      lines.forEach((l, i) => {
        const c = l.match(/^type (\w+) struct/);
        if (!c || !/^\s*ent\.Schema\s*$/.test(lines[i + 1] || '')) return;
        const name = above(lines, i, '資料');
        if (!name) notes.push(`${rel(f)} 的 ${c[1]} 沒有名字，先用程式裡的名字：在「type ${c[1]} struct」上面加一行「// 資料：它的名字」。`);
        const body = (t.match(new RegExp(`func \\((?:\\w+ )?${c[1]}\\) Fields\\(\\)[^{]*\\{[^{]*\\{([\\s\\S]*?)\\n\\t\\}\\n`)) || [])[1] || '';
        const fields = body.split(/(?=\bfield\.\w+\()/).map(x => [x.match(/^field\.\w+\("([^"]+)"/), x.match(/\.\s*Comment\("([^"]+)"\)/)]).filter(x => x[0]).map(([n, note]) => (note || n)[1]);
        if (!data.some(x => x.name === (name || c[1]))) data.push({ name: name || c[1], model: c[1], fields, file: rel(f) });
      });
    });
    const fns = new Map(); // 同一個資料夾裡，handler 的名字 → 功能
    mine.forEach(f => { const lines = text.get(f).split('\n'); lines.forEach((l, i) => {
      const m = l.match(/^func (?:\([^)]*\) )?(\w+)\(/), fn = m && above(lines, i, '功能');
      if (fn) fns.set(path.dirname(f) + ':' + m[1], names(fn).join('、'));
    }); });
    mine.forEach(f => {
      const t = text.get(f), group = {};
      for (const m of t.matchAll(/(\w+) := web\.Group\(\w+, "([^"]*)"/g)) group[m[1]] = m[2];
      for (const m of t.matchAll(/^\s*huma\.(Get|Post|Put|Patch|Delete)\((\w+), "([^"]*)", (.+)\)\s*$/gm)) {
        const def = m[4].replace(/,\s*(?:web\.)?Public$/, '').match(/(\w+)$/);
        const name = `${m[1].toUpperCase()} ${prefix}${group[m[2]] || ''}${m[3]}`;
        if (def && !api.some(x => x.name === name)) api.push({ name, fn: fns.get(path.dirname(f) + ':' + def[1]) || '', def: def[1], file: rel(f) });
      }
    });
  });

  const cells = xs => xs.join('｜').replace(/(｜)+$/, '');
  const frontend = ['# 前端', '', NOTE, '', '## 畫面', '', ...screens.map(s => `- ${s.name}：${s.file}`), '', '## 路由', '', ...routes.map(r => `- ${r.path}：${cells([r.screens.join('、'), r.who])}`), ''].join('\n');
  const backend = ['# 後端', '', NOTE, '', '## 資料', '', ...data.map(d => `- ${d.name}：${cells([d.model, d.fields.join('、'), d.file])}`), '', '## API', '', ...api.map(a => `- ${a.name}：${cells([a.fn, a.def, a.file])}`), ''].join('\n');
  return { frontend, backend, notes, count: { screens: screens.length, routes: routes.length, data: data.length, api: api.length } };
}

module.exports = { scan };
