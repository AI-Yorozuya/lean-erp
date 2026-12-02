'use strict';
// 把五個檔畫成一份網頁（一個 html，不載別的東西）。選單：意圖｜模組、功能　前端｜畫面、路由　後端｜API、資料　規則｜流程、計算、權限　版本。
const fs = require('fs'), path = require('path');
const { TODO, functionsOf } = require('./parse.cjs');

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const br = s => esc(s).replace(/\n/g, '<br>');
const link = (page, name) => `<a class="lnk" href="#/${page}/${encodeURIComponent(name)}">${esc(name)}</a>`;
const id = (page, name) => `id="${esc(page + '-' + name)}"`;

const NAV = [
  { name: '意圖', page: 'intent', kids: [['mods', '模組'], ['fn', '功能']] },
  { name: '前端', kids: [['screen', '畫面'], ['route', '路由']] },
  { name: '後端', kids: [['api', 'API'], ['data', '資料']] },
  { name: '規則', kids: [['flow', '流程'], ['calc', '計算'], ['perm', '權限']] },
  { name: '版本', page: 'ver', kids: [] },
];
const RULE_PAGE = { 流程: 'flow', 計算: 'calc', 權限: 'perm' };

function render({ docs, diff }) {
  const intent = docs['intent.md'], fnDoc = docs['function.md'], rule = docs['rule.md'], fe = docs['frontend.md'], be = docs['backend.md'];
  const fns = functionsOf(docs), fnNames = new Set(fns.map(f => f.name));
  const mods = fnDoc ? fnDoc.groups : [], modNames = new Set(mods.map(m => m.name));
  const groupOf = (doc, name) => (doc && doc.groups.find(g => g.name === name)) || { items: [], subs: [] };
  const screens = groupOf(fe, '畫面').items, routes = groupOf(fe, '路由').items, datas = groupOf(be, '資料').items, apis = groupOf(be, 'API').items;
  const screenNames = new Set(screens.map(s => s.name));
  const cellsOf = it => it.desc.split('｜').map(c => c.trim());
  // 一格裡用「、」隔開的每個名字，對得到功能、畫面的就連過去
  const cell = (c, pages) => c.split('、').map(n => { const t = n.trim(); for (const [page, set] of pages) if (set.has(t)) return link(page, t); return esc(n); }).join('、');
  const target = name => fnNames.has(name) ? link('fn', name) : modNames.has(name) ? link('mods', name) : esc(name);
  const rulesOf = name => rule ? rule.groups.map(g => ({ kind: g.name, items: (g.subs.find(s => s.name === name) || { items: [] }).items })).filter(x => x.items.length) : [];
  const ruleBlock = name => rulesOf(name).map(r => `<dt><a class="lnk" href="#/${RULE_PAGE[r.kind]}/${encodeURIComponent(name)}">${r.kind}</a></dt><dd><ul>${r.items.map(i => `<li>${br(i.name)}</li>`).join('')}</ul></dd>`).join('');
  const empty = what => `<p class="empty">還沒有${what}。</p>`;
  const table = (heads, rows) => `<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

  const pages = {};
  pages.intent = ['意圖', !intent || !intent.groups.length ? empty('意圖') : intent.groups.map(g => {
    const todo = g.subs.find(s => s.name === TODO);
    return `<article ${id('intent', g.name)}><h3>${esc(g.name)}</h3><dl>${g.items.map(i => `<dt>${esc(i.name)}</dt><dd>${br(i.desc)}</dd>`).join('')}${todo && todo.items.length ? `<dt>${TODO}</dt><dd>${todo.items.map(i => link('fn', i.name)).join('、')}</dd>` : ''}</dl></article>`;
  }).join('')];
  pages.mods = ['模組', !mods.length ? empty('模組') : mods.map(m => `<article ${id('mods', m.name)}><h3>${esc(m.name)}</h3>${m.text.length ? `<p>${br(m.text.join('\n'))}</p>` : ''}${table(['功能', '說明'], m.items.map(i => `<tr><td class="nm">${link('fn', i.name)}</td><td>${br(i.desc)}</td></tr>`))}${ruleBlock(m.name) ? `<dl>${ruleBlock(m.name)}</dl>` : ''}</article>`).join('')];
  pages.fn = ['功能', !fns.length ? empty('功能') : fns.map(f => {
    const inIntents = intent ? intent.groups.filter(g => g.subs.some(s => s.items.some(i => i.name === f.name))).map(g => link('intent', g.name)) : [];
    const myApis = apis.filter(a => cellsOf(a)[0].split('、').map(x => x.trim()).includes(f.name));
    return `<article ${id('fn', f.name)}><h3>${esc(f.name)}</h3>${f.desc ? `<p>${br(f.desc)}</p>` : ''}<dl>${f.module ? `<dt>模組</dt><dd>${link('mods', f.module)}</dd>` : ''}${inIntents.length ? `<dt>意圖</dt><dd>${inIntents.join('、')}</dd>` : ''}${ruleBlock(f.name)}${myApis.length ? `<dt>API</dt><dd>${myApis.map(a => link('api', a.name)).join('<br>')}</dd>` : ''}</dl></article>`;
  }).join('')];
  const listPage = (page, title, what, items, heads, links) => { pages[page] = [title, !items.length ? empty(what) : table(heads, items.map(it => { const cs = cellsOf(it); return `<tr ${id(page, it.name)}><td class="nm">${esc(it.name)}</td>${heads.slice(1).map((_, k) => `<td>${cell(cs[k] || '', links[k] || [])}</td>`).join('')}</tr>`; }))]; };
  listPage('screen', '畫面', '畫面', screens, ['畫面', '檔案'], []);
  listPage('route', '路由', '路由', routes, ['路由', '畫面', '誰能進'], [[['screen', screenNames]]]);
  listPage('api', 'API', 'API', apis, ['API', '功能', '程式裡的名字', '檔案'], [[['fn', fnNames]]]);
  listPage('data', '資料', '資料', datas, ['資料', '程式裡的名字', '欄位', '檔案'], []);
  Object.entries(RULE_PAGE).forEach(([kind, page]) => {
    const subs = groupOf(rule, kind).subs.filter(s => s.items.length);
    pages[page] = [kind, !subs.length ? empty(kind + '的規則') : subs.map(s => `<article ${id(page, s.name)}><h3>${target(s.name)}</h3><ul>${s.items.map(i => `<li>${br(i.name)}</li>`).join('')}</ul></article>`).join('')];
  });
  const part = (label, xs) => xs.length ? `<h3>${label}</h3><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  pages.ver = ['版本', !diff ? empty('定過的版本') : `<article><p>跟 ${esc(diff.tag)} 比</p>${diff.added.length + diff.changed.length + diff.removed.length ? part('多了', diff.added) + part('改了', diff.changed) + part('少了', diff.removed) : '<p class="empty">五個檔跟這一版一樣。</p>'}</article>`];

  const nav = NAV.map(g => `${g.page ? `<a class="top" href="#/${g.page}" data-nav="${g.page}">${g.name}</a>` : `<div class="top">${g.name}</div>`}${g.kids.map(([p, n]) => `<a href="#/${p}" data-nav="${p}">${n}</a>`).join('')}`).join('<hr>');
  const css = fs.readFileSync(path.join(__dirname, 'page.css'), 'utf8');
  const js = `function go(){var p=decodeURIComponent(location.hash.replace(/^#\\/?/,'')).split('/'),page=document.querySelector('section[data-page="'+p[0]+'"]')?p[0]:'intent',name=p.slice(1).join('/');document.querySelectorAll('section[data-page]').forEach(function(s){s.hidden=s.dataset.page!==page});document.querySelectorAll('nav [data-nav]').forEach(function(a){a.classList.toggle('on',a.dataset.nav===page)});document.querySelectorAll('.hit').forEach(function(e){e.classList.remove('hit')});var el=name&&document.getElementById(page+'-'+name);if(el){el.classList.add('hit');el.scrollIntoView({block:'center'})}else document.querySelector('main').scrollTop=0}window.addEventListener('hashchange',go);go();`;
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>知識架構</title><style>${css}</style></head>
<body><div class="shell"><aside><div class="brand">知識架構</div><nav>${nav}</nav></aside>
<main>${Object.entries(pages).map(([p, [title, body]]) => `<section data-page="${p}" hidden><h2>${title}</h2>${body}</section>`).join('\n')}</main></div>
<script>${js}</script></body></html>
`;
}

module.exports = { render };
