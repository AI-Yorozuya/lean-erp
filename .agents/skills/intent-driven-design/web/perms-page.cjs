'use strict';
// 權限表：模組、資料、狀態、能做什麼各是一欄，每一列都寫（不用分段列、不合併儲存格；2026-10-23 使用者定）。能做什麼：查看列表、查看詳細、「動作」，動作不掛在哪一頁（2026-10-24）
// 2026-10-25 使用者：狀態自己一欄；一種資料的權限規則條列在它底下，一條一列只寫短名，點了開對話框看全文（以前只放第一條、整段塞在資料格裡，每一列重複）
const permRuleRows = d => J.principles.filter(p => p.about === 'roles' && p.data === d.id);
const permView = `<section class="view fill" data-view="perm" data-title="權限" hidden>
<div class="card tbl"><table class="perm"><colgroup>${modCol()}<col class="c-pdat"><col class="c-st"><col class="c-pact">${J.roles.map(() => '<col class="c-prole">').join('')}</colgroup>
<thead><tr>${modTh()}<th>資料</th><th class="c-stc">狀態</th><th>能做什麼</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}</tr></thead><tbody>
${DATA_ORDER.flatMap(d => { const m = modOf(d), mk = m ? m.id : '_', lead = () => `${modCell(m)}${gc(`${mk}|${d.id}`, esc(d.name))}`;
    return [...permRows.filter(r => r.d === d).map(r => `<tr>${lead()}<td class="c-stc"></td><td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}</tr>`),
      ...permRuleRows(d).map(p => `<tr class="prule">${lead()}<td class="c-stc">${ruleChip(p.id)}</td><td><a class="lnk" href="#/infer/${esc(p.id)}">${esc(p.name || p.text)}</a></td>${J.roles.map(() => '<td></td>').join('')}</tr>`)]; }).join('\n')}
</tbody></table></div>
</section>`;
