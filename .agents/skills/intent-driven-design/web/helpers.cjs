'use strict';
// 網頁的小工具：跳脫、表格的格子、狀態標籤、連到功能的連結
const tagHtml = (c, cls) => c.reason ? `<span class="tag">${esc(c.reason)}</span>` : '';
const li = (c, extra = '') => { c = cell(c); return `<li class="${c.mark || 'src'}${extra}">${esc(c.text)}${tagHtml(c)}</li>`; };
const cjkW = (s, px) => { let w = 0; for (const ch of String(s)) w += /[⺀-﫿＀-￯]/.test(ch) ? px : px * 0.58; return w; };

const KIND = { list: '列表頁', detail: '詳細頁', widget: '對話框', report: '報表頁' };
const pagesOfData = d => J.pages.filter(p => p.data === d.id);
const prinOfData = d => J.principles.filter(p => p.data === d.id);
// 表不用分段列（2026-10-23 使用者：「用欄位把同樣模組收一起就好，不要真的有 group row」「模組之類的還是每一 row 都出現好了」）：
//   模組、資料、功能這些分組各是一欄，照順序排好、每一列都寫，不合併儲存格。data-gk 留著當這一組的鍵
const gc = (key, html) => `<td class="gc" data-gk="${esc(key)}"><span>${html}</span></td>`;
const modCell = m => MODS.length ? gc(m ? m.id : '_', m ? esc(m.name) : '整套系統') : '';
const modTh = () => MODS.length ? '<th>模組</th>' : '', modCol = () => MODS.length ? '<col class="c-mod">' : '';
// 下拉選單（篩選用）：key 是它對到列上的 data-*（給通用的篩選用）
const selBox = (id, label, opts, key) => `<div class="sel" id="${id}"${key ? ` data-key="${key}"` : ''}><button type="button" class="selbtn"><span class="lbl">${esc(label)}</span><b class="seltxt">全部</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden>${opts.map(([v, t], k) => `<a data-v="${esc(v)}"${k ? '' : ' class="on"'}>${esc(t)}</a>`).join('')}</div></div>`;
// 把分組的欄塞到一列的最前面
const withCells = (rowHtml, cells) => cells ? rowHtml.replace(/^(<tr[^>]*>)/, `$1${cells}`) : rowHtml;
// 交接：一個模組的頁上的按鈕，轉狀態（turns）、產生（makes）或改到、刪掉（changes）別的模組的資料。模組圖上的線就是它們
const HANDOFFS = MODS.length ? J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object').flatMap(a => { const from = modOf(dataById(p.data));
  return [...new Set([...(a.turns || []).map(t => t.data || p.data), ...(a.makes || []), ...(a.changes || []).map(c => c.data)])].map(x => ({ a, p, from, data: dataById(x), to: modOf(dataById(x)) })).filter(h => h.from && h.to && h.from !== h.to); })) : [];
let MK = 0;
const featureShort = st => st.name ? `${st.n}　${fdName(st)}：${st.name}` : `功能 ${st.n}`;   // 帶資料名：報價單、客戶、商品都有「新增、修改、刪除」，不帶分不出來（2026-10-22 使用者）
// 功能的狀態 chip：全站只有兩種，AI 推論的、人決定的（在推論管理的模型算好後才用得到）
const ruleChip = id => { const r = INF.find(x => x.code === id); return r ? `<span class="qst st-${r.state}">${STATE[r.state]}</span>` : ''; };
const ORIGIN = { src: '人講的', dec: '人回答的' };
const fnStageKey = st => chkOf(st).show;
const stageTag = st => `<span class="ovst ovst-${fnStageKey(st)}"${st.hold ? ` title="${esc(st.hold)}"` : !chkOf(st).built ? ` title="${esc(stuckPages(st))}"` : ''}>${esc(fnStage(st))}</span>`;
const kidsOf = d => J.data.filter(x => parentOf(x) === d);
// 總覽上點的東西在總覽上開對話框（#/mod/<程式名>），關掉還在總覽，不跳到功能頁
const fnLink = st => `<a class="ovlk" href="#/mod/${esc(st.id)}">功能 ${st.n}〈${esc(fnLabel(st))}〉</a>`;
// 編號、模組、資料、誰照內容算寬，不換行（中文一字約 14px，英數半個）
const colW = xs => `${Math.ceil(Math.max(2, ...xs.map(x => [...String(x)].reduce((n, c) => n + (/[\x00-\x7f]/.test(c) ? 0.6 : 1), 0))) * 14 + 28)}px`;
// 看得到哪幾筆（2026-10-25 使用者：勾底下的長句收起來，點開看）：全部看得到打勾；只看得到某些筆寫「部分」，點了開那一頁每個角色看得到哪幾筆
const scopeLimited = (p, rid) => { const v = String(((p && p.scope) || {})[rid] || '').trim(); return v && !/^(全部|所有)$/.test(v) ? v : ''; };
const permMark = (p, rid, can) => !can ? '' : scopeLimited(p, rid) ? `<a class="lnk" href="#/perm/scope-${esc(p.id)}">部分</a>` : '✓';
// 列表卡（2026-10-25 使用者：其他頁跟功能頁一致）：一張大卡撐到頁底，上面搜尋和下拉（模組、資料），表在卡裡、表頭固定
const SRCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
const lcard = o => `<div class="card qcard lcard"${o.pane ? ` data-pane="${o.pane}"` : ''}${o.hidden ? ' hidden' : ''}><div class="qtool"><div class="srch"><input type="search" class="lsearch" placeholder="${esc(o.ph)}" aria-label="搜尋"><span aria-hidden="true">${SRCH_ICON}</span></div>${o.mods && MODS.length > 1 ? selBox(`${o.id}-m`, '模組', [['', '全部'], ...MODS.map(m => [m.id, m.name])], 'm') : ''}${o.datas ? selBox(`${o.id}-d`, '資料', [['', '全部'], ...o.datas.map(d => [d.id, d.name])], 'd') : ''}<span class="lempty" hidden>找不到符合的。</span></div><div class="qtw">${o.table}</div></div>`;
