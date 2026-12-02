#!/usr/bin/env node
'use strict';
// 知識架構：正本是 intents/ 的五個 md 檔，這支只讀它們。
//   node .agents/arch/arch.cjs [資料夾]            查寫法，畫成 <資料夾>/知識架構.html（預設 intents/）。不改五個檔
//   node .agents/arch/arch.cjs [資料夾] --check    只查寫法
//   node .agents/arch/arch.cjs [資料夾] --diff     印這五個檔跟最新一版（git tag vN）比，多了、改了、少了哪幾條
//   node .agents/arch/arch.cjs [資料夾] --scan     照 apps/ 的程式重寫 frontend.md、backend.md
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { FILES, load, parseFile } = require('./parse.cjs');

const args = process.argv.slice(2), flags = new Set(args.filter(a => a.startsWith('--')));
const unknown = [...flags].filter(f => !['--check', '--diff', '--scan'].includes(f));
if (unknown.length) { console.error(`不認得 ${unknown.join('、')}。能加的只有 --check、--diff、--scan。`); process.exit(1); }
const dir = path.resolve(args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', '..', 'intents'));
const relDir = path.relative(process.cwd(), dir) || '.', shown = relDir.startsWith('..') ? dir : relDir;

// 一個檔攤平成「組／名字 → 說明」，兩版一比就知道多了、改了、少了哪幾條
const flat = doc => {
  const m = new Map();
  doc.groups.forEach(g => {
    g.items.forEach(i => m.set(`${g.name}／${i.name}`, i.desc));
    g.subs.forEach(s => s.items.forEach(i => m.set(`${g.name}／${s.name}／${i.name}`, i.desc)));
  });
  return m;
};
function versionDiff(docs) {
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let tag, prefix;
  try {
    const n = git('tag', '-l', 'v*').split('\n').filter(t => /^v\d+$/.test(t)).map(t => +t.slice(1)).sort((a, b) => a - b).pop();
    if (n === undefined) return null;
    tag = `v${n}`; prefix = git('rev-parse', '--show-prefix').trim();
  } catch { return null; }
  const out = { tag, added: [], changed: [], removed: [] };
  for (const f of FILES) {
    let old = '';
    try { old = git('show', `${tag}:${prefix}${f}`); } catch { old = ''; }
    const a = flat(parseFile(f, old)), b = docs[f] ? flat(docs[f]) : new Map();
    for (const [k, v] of b) { if (!a.has(k)) out.added.push(`${f}　${k}`); else if (a.get(k) !== v) out.changed.push(`${f}　${k}`); }
    for (const k of a.keys()) if (!b.has(k)) out.removed.push(`${f}　${k}`);
  }
  return out;
}

if (flags.has('--scan')) {
  const root = path.dirname(dir);
  if (!fs.existsSync(path.join(root, 'apps'))) { console.error(`${path.join(shown, '..')} 底下沒有 apps/：--scan 要在有程式的專案裡跑。`); process.exit(1); }
  const r = require('./scan.cjs').scan(root);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'frontend.md'), r.frontend);
  fs.writeFileSync(path.join(dir, 'backend.md'), r.backend);
  console.log(`照程式寫好了：${path.join(shown, 'frontend.md')}（畫面 ${r.count.screens}、路由 ${r.count.routes}）、${path.join(shown, 'backend.md')}（資料 ${r.count.data}、API ${r.count.api}）`);
  r.notes.forEach(n => console.log(`・${n}`));
  process.exit(0);
}

const { docs, errors } = load(dir);
if (!Object.keys(docs).length) { console.log(`${shown} 裡還沒有 intent.md。講定一件事之後，跟 AI 說「把剛剛講定的收進 intent.md」。`); process.exit(0); }
if (errors.length) {
  errors.sort((a, b) => FILES.indexOf(a.file) - FILES.indexOf(b.file) || a.line - b.line);
  errors.forEach(e => console.error(`${path.join(shown, e.file)} 第 ${e.line} 行：${e.msg}`));
  console.error(`\n上面 ${errors.length} 行照說明改好，再跑一次。`);
  process.exit(1);
}
if (flags.has('--check')) { console.log(`寫法都對：${Object.keys(docs).join('、')}`); process.exit(0); }
const diff = versionDiff(docs);
if (flags.has('--diff')) {
  if (!diff) console.log('還沒有定過的版本。');
  else if (!(diff.added.length + diff.changed.length + diff.removed.length)) console.log(`五個檔跟 ${diff.tag} 一樣。`);
  else [['多了', diff.added], ['改了', diff.changed], ['少了', diff.removed]].forEach(([label, xs]) => { if (xs.length) console.log(`${label}：\n${xs.map(x => `  ${x}`).join('\n')}`); });
  process.exit(0);
}
const out = path.join(dir, '知識架構.html');
fs.writeFileSync(out, require('./page.cjs').render({ docs, diff }));
console.log(`畫好了：${path.join(shown, '知識架構.html')}（讀了 ${Object.keys(docs).join('、')}）`);
