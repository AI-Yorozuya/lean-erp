'use strict';
// 權限表：一個動作一列。模組、資料、頁面各是一欄，同一組只顯示第一列（不用分段列、不合併儲存格；2026-10-23 使用者定）；資料那一欄底下是那種資料的權限規則
const permView = `<section class="view" data-view="perm" data-title="權限" hidden>
<div class="card tbl"><table class="perm"><colgroup>${modCol()}<col class="c-pdat"><col class="c-ppg"><col class="c-pact">${J.roles.map(() => '<col>').join('')}</colgroup>
<tr>${modTh()}<th>資料</th><th>頁面</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}</tr>
${DATA_ORDER.flatMap(d => permRows.filter(r => r.d === d)).map(r => { const m = modOf(r.d), mk = m ? m.id : '_', ar = aboutRule(r.d, 'roles');
    const dcell = gc(`${mk}|${r.d.id}`, `${esc(r.d.name)}<small><code>${esc(r.d.id)}</code></small>${ar ? `<small class="mhr">${ruleChip(ar.id)}<a class="ovlk" href="#/infer/${esc(ar.id)}">${esc(ar.text)}</a></small>` : ''}`);
    return `<tr>${modCell(m)}${dcell}${gc(`${mk}|${r.d.id}|${r.p.id}`, esc(r.p.name))}<td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}</tr>`; }).join('\n')}
</table></div>
</section>`;
