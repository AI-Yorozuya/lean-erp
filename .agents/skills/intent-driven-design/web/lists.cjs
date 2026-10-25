'use strict';
// 資料頁分兩個頁籤（2026-10-08 使用者定）：列表（預設）／關係圖。兩個都填滿畫面：
// 列表在表格裡捲、表頭固定；關係圖整塊撐滿。網址 #/data＝列表、#/data/rel＝關係圖（舊的 #/rel 也進關係圖）。
// 頁籤和兩個 pane 都是 .view 的直接子元素——.view.fill>.tbl／.view.fill>.relwrap 的填滿規則才吃得到。
// 資料頁（使用者 2026-10-12 定）：資料（表，預設，#/data）／關係（圖，#/data/rel/<模組>，一塊一張；整體圖在模組頁 #/module）／詞彙。
//   表跟功能頁同一個形狀、視角換成資料：一列一種資料，看它的生命週期、哪些功能動它、在哪幾頁、幾條規則守它。從屬的資料不另列（在主資料的對話框裡）。
//   主要資料在上、其他資料在下。點一列開那種資料的對話框（欄位、引用、規則）。資料多了也就是列多，表會捲、表頭固定
// ── 五頁同一個版型：一列一項，點列開對話框。不用分段列：模組、資料各是一欄，每一列都寫（2026-10-23 使用者定） ──
const byData = (items, keyOf, rowFn) => [...DATA_ORDER, null].flatMap(d => items.filter(x => keyOf(x) === d).map(x => { const m = d ? modOf(d) : null;
  return withCells(rowFn(x), modCell(m) + gc(`${m ? m.id : '_'}|${d ? d.id : '_'}`, d ? esc(d.name) : '整套系統')); })).join('\n');
const byDataTh = () => `${modTh()}<th>資料</th>`;
const listCard = (head, rows, ncol) => `<div class="card tbl"><table class="olist"><tr>${head}</tr>\n${rows || `<tr class="emptyrow"><td colspan="${ncol}">沒有資料</td></tr>`}</table></div>`;
const lifeChain = d => { const ss = statesOf(d); return ss.length ? ss.map(o => `<b class="ovstate${o.off ? ' off' : ''}">${esc(o.text)}</b>`).join('<span class="dim2 arr">→</span>') : DCLASS[d.id] === 'main' && d.life ? d.life.split('；').map(s => `<div>${esc(s)}</div>`).join('') : '<span class="none">—</span>'; };   // 帳戶型的主要資料沒有狀態，寫 life 那一句（餘額被哪些動作加、哪些動作減），照分號一段一行（2026-10-25 使用者）
// 動到這種資料的功能：跟 --feature、重驗同一個範圍（scopeOf）。資料頁那一欄、資料對話框、--impact 都用它
const touchesData = (st, d) => featureUses(st).has(d);   // 給人讀的：這條功能真的碰到它（重驗的範圍見 scopeOf）
// 在哪幾頁：一列一頁（2026-10-25 使用者）
const dataRow = d => { const kids = kidsOf(d), sts = ST.filter(st => touchesData(st, d)), pgs = pagesOfData(d).filter(p => p.kind !== 'widget'), ws = pagesOfData(d).filter(p => p.kind === 'widget'), rs = prinOfData(d).filter(p => ruleKind(p) === '業務邏輯'), tested = rs.filter(guardOf).length, nf = (d.fields || []).length + kids.reduce((s, k) => s + (k.fields || []).length, 0);
  return `<tr class="orow" id="data-${esc(d.id)}" data-code="${esc(d.id)}"><td class="key">${esc(d.name)}</td><td class="lc">${lifeChain(d)}</td><td class="pgs">${[...pgs, ...ws].length ? [...pgs, ...ws].map(p => `<div><a class="lnk" href="#/data/${esc(p.id)}">${esc(p.name)}</a></div>`).join('') : '<span class="none">—</span>'}</td><td class="nowrap">${sts.length ? sts.map(st => `<a class="lnk" href="#/infer/${esc(st.id)}" title="${esc(fnLabel(st))}">${st.n}</a>`).join('、') : '<span class="none">—</span>'}</td><td class="nowrap">${rs.length ? `${rs.length}` : '<span class="none">—</span>'}</td><td class="nowrap">${nf}</td></tr>`; };
// 資料表：模組一欄，照 MAIN 的順序排（主要資料在前）。AI 用的分類（被選來用的、過程中產生的）不上網頁（2026-10-12 使用者定）
const dataRows = () => MAIN.map(d => withCells(dataRow(d), modCell(modOf(d)))).join('\n');
