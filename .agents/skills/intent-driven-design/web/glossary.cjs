'use strict';
const glossRow = g => `<tr><td class="key">${g.href ? `<a class="lnk" href="${g.href}">${esc(g.w)}</a>` : esc(g.w)}</td><td>${esc(g.kinds.join('、'))}</td><td>${esc(g.means.join('；'))}${g.basis.length ? `<small class="dim2 gbasis">依據：${esc(g.basis.join('；'))}</small>` : ''}</td><td>${g.aliases.length ? esc(g.aliases.join('、')) : '<span class="none">—</span>'}</td></tr>`;
const glossRows = () => GLOSS.map(g => withCells(glossRow(g), modCell(g.mod))).join('\n');   // 詞彙：模組一欄，同一塊只顯示第一列
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab on" data-dtab="list">資料</button><button type="button" role="tab" class="tab" data-dtab="rel">關係</button><button type="button" role="tab" class="tab" data-dtab="term">詞彙</button></div>
${listCard(`${modTh()}<th>資料</th><th>生命週期</th><th>頁面</th><th>功能</th><th>業務邏輯</th><th>欄位</th>`, dataRows(), MODS.length ? 7 : 6).replace('<div class="card tbl">', '<div class="card tbl" data-pane="list">')}
${relPane()}
${listCard(`${modTh()}<th>詞</th><th>種類</th><th>是什麼</th><th>別名（不要說成）</th>`, glossRows(), MODS.length ? 5 : 4).replace('<div class="card tbl">', '<div class="card tbl" data-pane="term" hidden>')}
</section>`;
const pageView = `<section class="view" data-view="page" data-title="頁面" hidden>
${listCard(`${byDataTh()}<th>狀態</th><th>頁面</th><th>做到哪</th><th>打開</th><th>程式</th>`, byData(J.pages, p => dataById(p.data), pageRow), MODS.length ? 7 : 6)}
</section>`;
