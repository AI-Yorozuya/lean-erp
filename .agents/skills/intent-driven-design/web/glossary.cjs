'use strict';
const glossRow = g => `<tr><td class="key">${g.href ? `<a class="lnk" href="${g.href}">${esc(g.w)}</a>` : esc(g.w)}</td><td>${esc(g.kinds.join('、'))}</td><td>${esc(g.means.join('；'))}${g.basis.length ? `<small class="dim2 gbasis">依據：${esc(g.basis.join('；'))}</small>` : ''}</td><td>${g.aliases.length ? esc(g.aliases.join('、')) : '<span class="none">—</span>'}</td></tr>`;
const glossRows = () => { if (!MODS.length) return GLOSS.map(glossRow).join('\n'); let cur; return GLOSS.map(g => { const k = g.mod ? g.mod.id : '_', head = k !== cur ? `<tr class="mh mod"><td colspan="4">${g.mod ? esc(g.mod.name) : '整套系統'}${g.mod && g.mod.owner ? `<small>負責：${esc(ownerName(g.mod))}</small>` : ''}</td></tr>` : ''; cur = k; return head + glossRow(g); }).join('\n'); };
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab on" data-dtab="list">資料</button><button type="button" role="tab" class="tab" data-dtab="rel">關係</button><button type="button" role="tab" class="tab" data-dtab="term">詞彙</button></div>
${listCard('<th>資料</th><th>生命週期</th><th>頁面</th><th>功能</th><th>業務邏輯</th><th>欄位</th>', dataRows(), 6).replace('<div class="card tbl">', '<div class="card tbl" data-pane="list">')}
${relPane()}
${listCard('<th>詞</th><th>種類</th><th>是什麼</th><th>別名（不要說成）</th>', glossRows(), 4).replace('<div class="card tbl">', '<div class="card tbl" data-pane="term" hidden>')}
</section>`;
const pageView = `<section class="view" data-view="page" data-title="頁面" hidden>
${listCard('<th>狀態</th><th>頁面</th><th>做到哪</th><th>打開</th><th>程式</th>', byData(J.pages, p => dataById(p.data), pageRow, 5), 5)}
</section>`;
