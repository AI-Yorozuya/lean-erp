'use strict';
const glossRow = g => `<tr><td class="key">${g.href ? `<a class="lnk" href="${g.href}">${esc(g.w)}</a>` : esc(g.w)}</td><td>${esc(g.kinds.join('、'))}</td><td>${esc(g.means.join('；'))}</td><td>${g.aliases.length ? esc(g.aliases.join('、')) : '<span class="none">—</span>'}</td></tr>`;
const glossRows = () => GLOSS.map(g => withCells(glossRow(g), `<td class="c-no">${g.no}</td>${modCell(g.mod)}`)).join('\n');   // 詞彙：模組一欄，每一列都寫
const pagedDatas = () => DATA_ORDER.filter(d => J.pages.some(p => p.data === d.id));
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab on" data-dtab="list">資料</button><button type="button" role="tab" class="tab" data-dtab="rel">關係</button><button type="button" role="tab" class="tab" data-dtab="term">詞彙</button></div>
${lcard({ id: 'dl', pane: 'list', ph: '資料名或程式名', mods: true, table: listTable(`<th>編號</th>${modTh()}<th>資料</th><th>生命週期</th><th>頁面</th><th>功能</th><th>業務邏輯</th><th>欄位</th>`, dataRows(), MODS.length ? 8 : 7) })}
${relPane()}
${lcard({ id: 'gl', pane: 'term', hidden: true, ph: '詞、意思或別名', mods: true, table: listTable(`<th>編號</th>${modTh()}<th>詞</th><th>種類</th><th>是什麼</th><th>別名（不要說成）</th>`, glossRows(), MODS.length ? 6 : 5) })}
</section>`;
const pageView = `<section class="view fill" data-view="page" data-title="頁面" hidden>
${lcard({ id: 'pg', ph: '頁名、網址或程式檔', mods: true, datas: pagedDatas(), table: listTable(`<th>編號</th>${byDataTh()}<th class="c-stc">狀態</th><th>頁面</th><th>做到哪</th><th>打開</th><th>程式</th>`, byData(J.pages, p => dataById(p.data), pageRow), MODS.length ? 8 : 7) })}
</section>`;
