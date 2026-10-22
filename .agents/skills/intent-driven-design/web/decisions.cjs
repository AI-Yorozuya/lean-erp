'use strict';
const openCopy = (x, abs) => `待決定第 ${openNo.get(x)} 題：${x.text}${x.for ? `\n答了會決定：${x.for}` : ''}${abs.length ? `\n關於：${abs.map(a => a.title).join('；')}` : ''}\n我的回答：`;
const openSum = g => { const sts = ST.filter(st => modOf(featureData(st)) === g.m), rs = INF.filter(r => r.ans && r.st && sts.includes(r.st)), ok = rs.filter(r => r.state === 'ok').length;
    return `<span>負責：<b>${esc(ownerName(g.m)) || '—'}</b></span><span>人決定的 <b>${ok} / ${rs.length}</b> 項</span><span>待決定 <b>${g.xs.length}</b> 題</span>`; };
const openCard = tabCard({ bare: true, notabs: true, h3: `待決定<small>${OPEN.length} 題</small>`, groups: modGroups(OPEN, openMod), pill: xs => xs.length, sum: openSum,
  cols: ['c-no', '', 'c-ask', 'c-ocp'], head: ['#', '問題', '問誰', ''],
  row: (x, n, mid) => { const abs = (x.about || []).map(aboutOf).filter(Boolean);
    return `<tr class="oq orow" data-m="${mid}" data-code="q${n}"><td class="dim2">${n}</td><td>${esc(x.text)}${x.for ? `<small class="ofor">${esc(x.for)}</small>` : ''}</td><td>${esc(whoName(openAsk(x)))}</td><td class="c-ops"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs))}">複製問 AI</button></td></tr>`; },
  empty: '都決定了' });
// 一題的對話框：問題、問誰、答了會決定什麼、關於（點了在上面再彈一層那一條）
const openDlgs = () => OPEN.map(x => { const n = openNo.get(x), abs = (x.about || []).map(id => ({ id, a: aboutOf(id) })).filter(o => o.a), m = openMod(x);
  return `<template id="dlg-q${n}" data-head="待決定第 ${n} 題"><h2 class="ds">${esc(x.text)}</h2>
<dl class="dmeta"><dt>編號</dt><dd>待決定第 ${n} 題</dd><dt>問誰</dt><dd>${esc(whoName(openAsk(x)))}</dd>${m ? `<dt>模組</dt><dd>${esc(m.name)}</dd>` : ''}</dl>
${dSec('答了會決定', x.for ? `<p>${esc(x.for)}</p>` : '')}
${dSec('關於', abs.length ? `<ul class="dlist">${abs.map(({ id, a }) => `<li><a class="lnk" href="#" data-open="${esc(a.open || id)}">${esc(a.full || a.title)}</a></li>`).join('')}</ul>` : '')}
</template><template id="btn-q${n}"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs.map(o => o.a)))}">複製問 AI</button></template>`; }).join('\n');
const stRoles = [...new Set(ST.map(st => st.role))];
// 功能頁的兩個下拉：先「資料」再「誰」，跟表格分段的層次一樣（2026-10-08 使用者定）
const stDatas = DATA_ORDER.filter(d => ST.some(st => featureData(st) === d));
const selBox = (id, label, opts) => `<div class="sel" id="${id}"><button type="button" class="selbtn"><span class="lbl">${esc(label)}</span><b class="seltxt">全部</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden>${opts.map(([v, t], k) => `<a data-v="${esc(v)}"${k ? '' : ' class="on"'}>${esc(t)}</a>`).join('')}</div></div>`;
