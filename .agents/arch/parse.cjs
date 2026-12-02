'use strict';
// 讀 intents/ 的五個 md 檔，查寫法。寫法只有三種行：「# 標題」「## 名字」（rule.md、intent.md 多一層「### 名字」）「- 名字：說明」。
// 查到不對的，每一條講哪個檔第幾行、怎麼改。
const fs = require('fs'), path = require('path');

const FILES = ['intent.md', 'function.md', 'rule.md', 'frontend.md', 'backend.md'];
const TITLE = { 'intent.md': '意圖', 'function.md': '功能', 'rule.md': '規則', 'frontend.md': '前端', 'backend.md': '後端' };
const FIXED_H2 = { 'rule.md': ['流程', '計算', '權限'], 'frontend.md': ['畫面', '路由'], 'backend.md': ['資料', 'API'] };
const TODO = '要做的事';
const EXAMPLE = {
  'intent.md': '- 誰來使用：店員',
  'function.md': '- 登記出貨：讓店員登記出貨',
  'rule.md': '- 已收款的訂單才能出貨',
  'frontend.md': '- 訂單列表：apps/lean-admin/src/views/OrderListView.vue',
  'backend.md': '- 訂單：Order',
};

const nearest = (name, names) => {
  let best = null, top = 0;
  for (const n of names) {
    const a = [...name], b = [...n];
    const score = 2 * a.filter(c => b.includes(c)).length / (a.length + b.length);
    if (score > top) { top = score; best = n; }
  }
  return top >= 0.5 ? best : null;
};

function parseFile(file, text) {
  const doc = { file, title: null, groups: [], errors: [] };
  const err = (line, msg) => doc.errors.push({ file, line, msg });
  let group = null, sub = null, last = null;
  // 這一行上面的組寫錯了：只報那一行，底下的內容先收著，不一條一條再報
  const orphan = no => ({ name: '', line: no, text: [], items: [], subs: [] });
  const seenFn = new Map();
  text.split(/\r?\n/).forEach((raw, i) => {
    const no = i + 1, line = raw.replace(/\s+$/, '');
    if (!line.trim() || /^\s*<!--.*-->\s*$/.test(line) || /^-{3,}$/.test(line.trim())) return;
    const h = line.match(/^(#{1,6})(\s*)(.*)$/);
    if (h) {
      const level = h[1].length, name = h[3].trim();
      last = null;
      if (!h[2] && name) return err(no, `「${h[1]}」後面要空一格：改成「${h[1]} ${name}」。`);
      if (!name) return err(no, `「${h[1]}」後面要有名字：改成「${h[1]} 名字」，或把這一行刪掉。`);
      if (level === 1) {
        if (doc.title !== null) return err(no, `一個檔只有第一行是「# 」標題。這一行要當一組就改成「## ${name}」。`);
        doc.title = name; return;
      }
      if (doc.title === null) { doc.title = ''; err(no, `檔案第一行要是標題：在最上面加一行「# ${TITLE[file]}」。`); }
      if (level === 2) {
        const fixed = FIXED_H2[file];
        if (fixed && !fixed.includes(name)) { group = orphan(no); sub = null; return err(no, `${file} 的「## 」只有${fixed.map(x => `「## ${x}」`).join('')}：把「## ${name}」改成其中一個${file === 'rule.md' ? `，原本的名字往下一層寫成「### ${name}」` : ''}。`); }
        const dup = doc.groups.find(g => g.name === name);
        if (dup) { group = dup; sub = null; return err(no, `「## ${name}」第 ${dup.line} 行已經有了：把這一行刪掉，底下的內容搬到第 ${dup.line} 行那一組，或改一個名字。`); }
        group = { name, line: no, text: [], items: [], subs: [] }; sub = null; doc.groups.push(group); return;
      }
      if (level === 3) {
        if (file !== 'intent.md' && file !== 'rule.md') return err(no, `${file} 只有兩層（「## 名字」底下直接是「- 名字：說明」）：把這一行改成「- ${name}：說明」。`);
        if (!group) { group = orphan(no); return err(no, `「### ${name}」上面要先有一行「## 名字」${FIXED_H2[file] ? `（${FIXED_H2[file].map(x => `「## ${x}」`).join('')}其中一個）` : ''}。`); }
        if (file === 'intent.md' && name !== TODO) return err(no, `intent.md 的「### 」只有「### ${TODO}」：一件意圖寫成「## ${name}」，這件意圖要做的事寫在「### ${TODO}」底下。`);
        const dup = group.subs.find(s => s.name === name);
        if (dup) { sub = dup; return err(no, `「## ${group.name}」底下的「### ${name}」第 ${dup.line} 行已經有了：把這一行刪掉，底下的內容搬到第 ${dup.line} 行那一段。`); }
        sub = { name, line: no, items: [] }; group.subs.push(sub); return;
      }
      return err(no, `最多三層（「# 」「## 」「### 」）：把這一行改成「- ${name}」。`);
    }
    const b = line.match(/^(\s*)([-*+]|\d+[.)、])(\s*)(.*)$/);
    if (b && (b[3] || /^[-\d]/.test(b[2])) && !/^\*\*/.test(line.trim())) {
      const content = b[4].trim();
      if (b[1].length >= 2 && last) { last.desc += (last.desc ? '\n' : '') + content; return; }
      if (b[2] !== '-') return err(no, `一條用「- 」開頭：把「${b[2]}」改成「-」。`);
      if (!b[3]) return err(no, `「-」後面要空一格：改成「- ${content}」。`);
      if (!content) return err(no, `「- 」後面要有字：照「${EXAMPLE[file]}」寫，或把這一行刪掉。`);
      if (doc.title === null) { doc.title = ''; err(no, `檔案第一行要是標題：在最上面加一行「# ${TITLE[file]}」。`); }
      if (!group) { group = orphan(no); return err(no, `這一條上面要先有一行「## 名字」${FIXED_H2[file] ? `（${FIXED_H2[file].map(x => `「## ${x}」`).join('')}其中一個）` : ''}，它才知道自己在哪一組。`); }
      let item;
      if (file === 'rule.md') {
        if (!sub) { sub = { name: '', line: no, items: [] }; return err(no, `規則要寫在某一條功能底下：在這一行上面加一行「### 功能的名字」（用 function.md 上的名字）。`); }
        item = { name: content, desc: '', line: no };
      } else {
        const m = content.match(/^(.*?)(?:：|:\s+)(.*)$/);
        item = m ? { name: m[1].trim(), desc: m[2].trim(), line: no } : { name: content, desc: '', line: no };
        if (!item.name) return err(no, `「：」前面要有名字：照「${EXAMPLE[file]}」寫。`);
      }
      const list = sub ? sub.items : group.items;
      if (file === 'function.md') {
        const first = seenFn.get(item.name);
        if (first) return err(no, `功能「${item.name}」第 ${first} 行已經有了。功能的名字整個檔只能出現一次（別的檔靠名字找它）：把這一行刪掉，或改一個名字。`);
        seenFn.set(item.name, no);
      } else {
        const dup = list.find(x => x.name === item.name);
        if (dup) return err(no, `「${item.name}」第 ${dup.line} 行已經有了：把這一行刪掉，或改一個名字。`);
      }
      list.push(item); last = item; return;
    }
    if (doc.title === null) { doc.title = ''; err(no, `檔案第一行要是標題：在最上面加一行「# ${TITLE[file]}」。`); }
    if (last) last.desc += (last.desc ? '\n' : '') + line.trim();
    else if (group && !sub) group.text.push(line.trim());
  });
  if (doc.title === null) err(1, `檔案第一行要是標題：在最上面加一行「# ${TITLE[file]}」。`);
  if (file === 'intent.md') doc.groups.forEach(g => { if (!g.items.length) err(g.line, `「## ${g.name}」底下還沒有內容：加三行「- 誰來使用：…」「- 想解決的痛點：…」「- 想要的結果：…」。`); });
  return doc;
}

// 檔和檔之間用名字連：rule.md 的「### 名字」要是一條功能（function.md 上的，或 intent.md「要做的事」裡的）或一個模組
function checkLinks(docs) {
  const errors = [], fn = docs['function.md'], intent = docs['intent.md'], rule = docs['rule.md'];
  const clean = d => !d || !d.errors.length;
  if (!rule || !clean(fn) || !clean(intent)) return errors;
  const fns = functionsOf(docs).map(f => f.name), mods = fn ? fn.groups.map(g => g.name) : [];
  if (!fns.length) return errors;
  const where = fn ? 'function.md' : `intent.md 的「${TODO}」`;
  rule.groups.forEach(g => g.subs.forEach(s => {
    if (fns.includes(s.name) || mods.includes(s.name)) return;
    const near = nearest(s.name, [...fns, ...mods]);
    errors.push({ file: 'rule.md', line: s.line, msg: `「### ${s.name}」在 ${where} 找不到同名的功能${fn ? '或模組' : ''}：${near ? `改成「### ${near}」，或` : ''}先在 ${where} 加一行「- ${s.name}${fn ? '：說明' : ''}」。` });
  }));
  return errors;
}

// 功能的清單：function.md 的每一條（一個「## 」是一個模組），加上 intent.md「要做的事」裡還沒搬進 function.md 的
function functionsOf(docs) {
  const fn = docs['function.md'], intent = docs['intent.md'];
  const out = fn ? fn.groups.flatMap(g => g.items.map(it => ({ ...it, module: g.name }))) : [];
  if (intent) intent.groups.forEach(g => g.subs.forEach(s => s.items.forEach(it => { if (!out.some(x => x.name === it.name)) out.push({ ...it, module: null }); })));
  return out;
}

function load(dir) {
  const docs = {}, errors = [];
  for (const f of FILES) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    docs[f] = parseFile(f, fs.readFileSync(p, 'utf8'));
    errors.push(...docs[f].errors);
  }
  errors.push(...checkLinks(docs));
  return { docs, errors };
}

module.exports = { FILES, TODO, parseFile, checkLinks, functionsOf, load };
