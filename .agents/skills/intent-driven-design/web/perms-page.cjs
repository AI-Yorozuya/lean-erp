'use strict';
const permView = `<section class="view" data-view="perm" data-title="權限" hidden>
<div class="card tbl"><table>
<tr><th>頁面</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}</tr>
${(() => { const cntP = {}; permRows.forEach(r => { cntP[r.p.id] = (cntP[r.p.id] || 0) + 1; }); const sp = new Set(); let lastD = null, lastM = null; const NC = 2 + J.roles.length;
  return DATA_ORDER.flatMap(d => permRows.filter(r => r.d === d)).map(r => { const fp = !sp.has(r.p.id); sp.add(r.p.id); const m = r.d !== lastD ? modOf(r.d) : null, mr = m && m !== lastM ? modRow(m, NC) : ''; if (m) lastM = m; const sec = r.d !== lastD ? mr + `<tr class="mh"><td colspan="${NC}">${esc(r.d.name)}<code>${esc(r.d.id)}</code>${aboutRule(r.d, 'roles') ? `<span class="mhr">${ruleChip(aboutRule(r.d, 'roles').id)}<a class="ovlk" href="#/infer/${esc(aboutRule(r.d, 'roles').id)}">${esc(aboutRule(r.d, 'roles').text)}</a></span>` : ''}</td></tr>\n` : ''; lastD = r.d;
    return sec + `<tr>${fp ? `<td rowspan="${cntP[r.p.id]}" class="key">${esc(r.p.name)}</td>` : ''}<td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}</tr>`; }).join('\n'); })()}
</table></div>
</section>`;
