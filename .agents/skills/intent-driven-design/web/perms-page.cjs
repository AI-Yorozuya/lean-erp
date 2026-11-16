'use strict';
// 權限表：模組、資料、狀態、能做什麼各是一欄，每一列都寫（不用分段列、不合併儲存格；2026-10-23 使用者定）。能做什麼：查看列表、查看詳細、「動作」，動作不掛在哪一頁（2026-10-24）
// 2026-10-25 使用者：狀態自己一欄；一種資料的權限規則條列在它底下，一條一列只寫短名，點了開對話框看全文（以前只放第一條、整段塞在資料格裡，每一列重複）
const permRuleRows = d => J.principles.filter(p => p.about === 'roles' && p.data === d.id);
// 看得到哪幾筆的對話框：一頁一個，每個看得到的角色一列，底下接這種資料的權限規則
const scopeDialog = p => { const rs = J.roles.filter(r => viewRolesOf(p).includes(r.id)), rules = J.principles.filter(x => x.about === 'roles' && x.data === p.data);
  return `<template id="dlg-scope-${esc(p.id)}" data-head="${esc(p.name)}看得到哪幾筆"><h2 class="ds">${esc(p.name)}：看得到哪幾筆</h2>
<dl class="dmeta">${rs.map(r => `<dt>${esc(r.name)}</dt><dd>${esc(scopeLimited(p, r.id) || '全部')}</dd>`).join('')}</dl>
${rules.length ? `<section class="dsec"><h3>權限規則</h3><ul class="dlist">${rules.map(x => `<li>${ruleChip(x.id)}<a class="lnk" href="#/infer/${esc(x.id)}">${esc(x.name || '（還沒取名）')}</a></li>`).join('')}</ul></section>` : ''}</template>`; };
const permView = `<section class="view fill" data-view="perm" data-title="權限" hidden>
${lcard({ id: 'pm', ph: '資料、動作或規則', mods: true, datas: DATA_ORDER.filter(d => permRows.some(r => r.d === d) || J.principles.some(p => p.about === 'roles' && p.data === d.id)), table: `<table class="perm"><colgroup>${modCol()}<col class="c-pdat"><col class="c-st"><col class="c-pact" style="width:${colW(['動作', ...permRows.map(r => r.label), ...J.principles.filter(p => p.about === 'roles' && p.data).map(p => p.name || '（還沒取名）')])}">${J.roles.map(() => '<col class="c-prole">').join('')}</colgroup>
<thead><tr>${modTh()}<th>資料</th><th class="c-stc">狀態</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}</tr></thead><tbody>
${DATA_ORDER.flatMap(d => { const m = modOf(d), mk = m ? m.id : '_', lead = () => `${modCell(m)}${gc(`${mk}|${d.id}`, esc(d.name))}`;
    return [...permRows.filter(r => r.d === d).map(r => `<tr>${lead()}<td class="c-stc"></td><td class="nowrap">${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${permMark(r.scope ? r.p : null, ro.id, r.roles.includes(ro.id))}</td>`).join('')}</tr>`),
      ...permRuleRows(d).map(p => `<tr class="prule">${lead()}<td class="c-stc">${ruleChip(p.id)}</td><td class="nowrap"><a class="lnk" href="#/infer/${esc(p.id)}">${esc(p.name || '（還沒取名）')}</a></td>${J.roles.map(() => '<td></td>').join('')}</tr>`)]; }).join('\n')}
</tbody></table>` })}
${J.pages.filter(p => J.roles.some(r => scopeLimited(p, r.id))).map(scopeDialog).join('\n')}
</section>`;
