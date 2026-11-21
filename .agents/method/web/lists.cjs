'use strict';
// 資料頁（系統架構 v3 第八節）：一張表，一列一種資料，照模組排（「系統」那一枝排最後）：生命週期、功能、計算、權限各幾條、幾個欄位。
//   從屬的資料不另列（在主資料的對話框裡）；點一列開那種資料的對話框（只看欄位）。關係圖在總覽的「關係」頁籤，詞彙、參數在「其他」頁
// ── 每一頁同一個版型：一列一項，點列開對話框。不用分段列：模組、資料各是一欄，每一列都寫（2026-10-23 使用者定） ──
const byData = (items, keyOf, rowFn) => [...DATA_ORDER, null].flatMap(d => items.filter(x => keyOf(x) === d).map(x => { const m = d ? modOf(d) : null;
  return withCells(rowFn(x), (x.no != null ? `<td class="c-no">${x.no}</td>` : '') + modCell(m) + gc(`${m ? m.id : '_'}|${d ? d.id : '_'}`, d ? esc(d.name) : '系統')); })).join('\n');
const byDataTh = () => `${modTh()}<th>資料</th>`;
const listTable = (head, rows, ncol) => `<table class="olist"><tr>${head}</tr>\n${rows || `<tr class="emptyrow"><td colspan="${ncol}">沒有資料</td></tr>`}</table>`;
const lifeChain = d => { const ss = statesOf(d); return ss.length ? ss.map(o => `<b class="ovstate${o.off ? ' off' : ''}">${esc(o.text)}</b>`).join('<span class="dim2 arr">→</span>') : '<span class="none">—</span>'; };   // 沒有狀態就沒有生命週期（2026-10-25 使用者）
// 動到這種資料的功能：跟 --feature、--impact 同一個範圍（scopeOf）。資料頁那一欄、資料對話框、--impact 都用它
const touchesData = (st, d) => featureUses(st).has(d);   // 給人讀的：這條功能真的碰到它（--impact 的範圍見 scopeOf）
// 在哪幾頁：一列一頁（2026-10-25 使用者）
// 算出來的欄位：寫了 inputs 的（系統拿別的值算出來的），上計算頁
const calcFields = d => (d.fields || []).filter(f => f && Array.isArray(f.inputs) && f.inputs.length);
const dataRow = d => { const kids = kidsOf(d), sts = ST.filter(st => touchesData(st, d)), nf = (d.fields || []).length + kids.reduce((s, k) => s + (k.fields || []).length, 0);
  const nc = [d, ...kids].reduce((s, x) => s + calcFields(x).length, 0), np = permRows.filter(r => r.d === d).length, cnt = n => n ? `${n} 條` : '<span class="none">—</span>';
  return `<tr class="orow" id="data-${esc(d.id)}" data-code="${esc(d.id)}"><td class="key">${esc(d.name)}</td><td class="lc">${lifeChain(d)}</td><td class="nowrap">${sts.length ? `${sts.length} 條` : '<span class="none">—</span>'}</td><td class="nowrap">${cnt(nc)}</td><td class="nowrap">${cnt(np)}</td><td class="nowrap">${nf}</td></tr>`; };
// 資料表：模組一欄，照 MAIN 的順序排（主要資料在前）。AI 用的分類（被選來用的、過程中產生的）不上網頁（2026-10-12 使用者定）
const dataRows = () => MAIN.map(d => withCells(dataRow(d), `<td class="c-no">${d.no}</td>${modCell(modOf(d))}`)).join('\n');
