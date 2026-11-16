'use strict';
const openCopy = (x, abs) => `待決定第 ${openNo.get(x)} 題：${x.text}${x.for ? `\n答了會決定：${x.for}` : ''}${abs.length ? `\n關於：${abs.map(a => a.title).join('；')}` : ''}\n我的回答：`;
// 待決定的一題（驗收頁「定版前要回答的題」點一列開）：問題、問誰、答了會決定什麼、關於（點了在上面再彈一層那一條）
const openDlgs = () => OPEN.map(x => { const n = openNo.get(x), abs = (x.about || []).map(id => ({ id, a: aboutOf(id) })).filter(o => o.a), m = openMod(x);
  return `<template id="dlg-q${n}" data-head="待決定第 ${n} 題"><h2 class="ds">${esc(x.text)}</h2>
<dl class="dmeta"><dt>編號</dt><dd>待決定第 ${n} 題</dd><dt>問誰</dt><dd>${esc(whoName(openAsk(x)))}</dd>${m ? `<dt>模組</dt><dd>${esc(m.name)}</dd>` : ''}</dl>
${dSec('答了會決定', x.for ? `<p>${esc(x.for)}</p>` : '')}
${dSec('關於', abs.length ? `<ul class="dlist">${abs.map(({ id, a }) => `<li><a class="lnk" href="#" data-open="${esc(a.open || id)}">${esc(a.full || a.title)}</a></li>`).join('')}</ul>` : '')}
</template><template id="btn-q${n}"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs.map(o => o.a)))}">複製問 AI</button></template>`; }).join('\n');
const stRoles = [...new Set(ST.map(st => st.role))];
// 功能頁的兩個下拉：先「資料」再「誰」，跟表格分段的層次一樣（2026-10-08 使用者定）
const stDatas = DATA_ORDER.filter(d => ST.some(st => featureData(st) === d));
