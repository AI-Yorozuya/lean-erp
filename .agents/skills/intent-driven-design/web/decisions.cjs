'use strict';
const openCopy = (x, abs) => `待決定第 ${openNo.get(x)} 題：${x.text}${x.for ? `\n答了會決定：${x.for}` : ''}${abs.length ? `\n關於：${abs.map(a => a.title).join('；')}` : ''}\n我的回答：`;
// 決策頁右上的切換（待決定／AI 推論的）：放在兩張表各自的篩選列右邊，跟篩選同一排；開頁停在有東西的那一種
const DDEF = OPEN.length ? 0 : 1;
const dSeg = () => `<div class="fseg" role="group" aria-label="看哪一種">${[['待決定', OPEN.length], ['AI 推論的', AINF.length]].map(([t, n], i) => `<button type="button" class="${i === DDEF ? 'on' : ''}" data-dsec="${i}">${t} ${n}</button>`).join('')}</div>`;
// 問誰：每一題照它的 ask，沒寫就是拍板的人；全部一樣就不列這一欄（一整欄同一個名字沒有資訊）
const OPEN_ASK_VARIES = new Set(OPEN.map(x => openAsk(x))).size > 1;
const openCard = tabCard({ id: 'open', bare: true, h3: `待決定<small>${OPEN.length} 題</small>`, groups: modGroups(OPEN, openMod), right: dSeg(),
  cols: ['c-no', '', ...(OPEN_ASK_VARIES ? ['c-ask'] : []), 'c-ocp'], head: ['#', '問題', ...(OPEN_ASK_VARIES ? ['問誰'] : []), ''],
  row: (x, n, mid) => { const abs = (x.about || []).map(aboutOf).filter(Boolean);
    return `<tr class="oq orow" data-m="${mid}" data-code="q${n}"><td class="dim2">${n}</td><td>${esc(x.text)}${x.for ? `<small class="ofor">${esc(x.for)}</small>` : ''}</td>${OPEN_ASK_VARIES ? `<td>${esc(whoName(openAsk(x)))}</td>` : ''}<td class="c-ops"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs))}">複製問 AI</button></td></tr>`; },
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
