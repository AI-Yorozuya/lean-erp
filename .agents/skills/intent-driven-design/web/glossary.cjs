'use strict';
const glossRow = g => `<tr><td class="key">${g.href ? `<a class="lnk" href="${g.href}">${esc(g.w)}</a>` : esc(g.w)}</td><td>${esc(g.kinds.join('、'))}</td><td>${esc(g.means.join('；'))}</td><td>${g.aliases.length ? esc(g.aliases.join('、')) : '<span class="none">—</span>'}</td></tr>`;
const glossRows = () => GLOSS.map(g => withCells(glossRow(g), `<td class="c-no">${g.no}</td>${modCell(g.mod)}`)).join('\n');   // 詞彙：模組一欄，每一列都寫
const pagedDatas = () => DATA_ORDER.filter(d => J.pages.some(p => p.data === d.id));
// 資料頁（系統架構 v3 第八節）：一張表，全部的資料照模組排（「系統」那一枝排最後）；每樣寫生命週期、功能、計算、權限各幾條、幾個欄位，點開看欄位。
//   關係圖收進模組頁的「關係」頁籤，詞彙、參數收進「其他」頁
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
${lcard({ id: 'dl', pane: 'list', ph: '資料', mods: true, table: listTable(`<th>編號</th>${modTh()}<th>資料</th><th>生命週期</th><th>功能</th><th>計算</th><th>權限</th><th>欄位</th>`, dataRows(), MODS.length ? 8 : 7) })}
</section>`;
// 詞彙、參數：放在「其他」頁的頁籤（web/arch.cjs）
const TERM_CARD = lcard({ id: 'gl', pane: 'term', hidden: true, ph: '詞、意思或別名', mods: true, table: listTable(`<th>編號</th>${modTh()}<th>詞</th><th>種類</th><th>是什麼</th><th>別名（不要說成）</th>`, glossRows(), MODS.length ? 6 : 5) });
// 參數：名字、值、在哪裡設定、用到它的規則（只留名字）；程式位置、程式名不上網頁
const usedName = id => { const r = J.principles.find(p => p.id === id); return r ? (r.name || id) : ((GLOSS.find(g => g.key === id || g.id === id) || {}).w || id); };
const paramRow = x => { const used = KB.text.paramUses(x.id);
  return `<tr><td class="key">${esc(x.name || x.id)}</td><td class="nowrap">${esc(KB.text.fmtParam(x))}</td><td>${x.where ? esc(x.where) : '<span class="none">—</span>'}</td><td>${used.length ? used.map(u => esc(usedName(u))).join('、') : '<span class="none">—</span>'}</td></tr>`; };
const PARAM_CARD = lcard({ id: 'pr', pane: 'param', hidden: true, ph: '參數名、值或規則', table: listTable(`<th>參數</th><th>值</th><th>在哪裡設定</th><th>用到它的規則</th>`, (J.params || []).map(paramRow).join('\n'), 4) });
// 畫面頁：講哪個畫面 AI 就改哪個（名字全站唯一）。照模組、資料排；每個畫面寫上面的動作、在哪打開、對到哪個程式檔；誰打得開在權限頁
const pageRow = p => { const acts = [...new Set((p.actions || []).map(a => typeof a === 'object' ? a.label : a).filter(Boolean))];
  return `<tr id="page-${esc(p.id)}"><td class="key">${esc(p.name)}</td><td>${acts.length ? acts.map(x => `<div>${esc(x)}</div>`).join('') : '<span class="none">—</span>'}</td><td>${openCell(p)}</td><td>${(fs => fs.length ? fs.map(f => `<code>${esc(shortFile(f))}</code>`).join('<br>') : '<span class="none">—</span>')(pageFiles(p))}</td></tr>`; };
const pageView = `<section class="view fill" data-view="page" data-title="畫面" hidden>
${lcard({ id: 'pg', ph: '畫面、動作或程式', mods: true, datas: pagedDatas(), table: listTable(`<th>編號</th>${byDataTh()}<th>畫面</th><th>動作</th><th>在哪打開</th><th>程式</th>`, byData(J.pages, p => dataById(p.data), pageRow), MODS.length ? 7 : 6) })}
</section>`;
