'use strict';
// 網頁的小工具：跳脫、表格的格子、狀態標籤、連到功能的連結
const tagHtml = (c, cls) => c.reason ? `<span class="tag">${esc(c.reason)}</span>` : '';
const li = (c, extra = '') => { c = cell(c); return `<li class="${c.mark || 'src'}${extra}">${esc(c.text)}${tagHtml(c)}</li>`; };
const cjkW = (s, px) => { let w = 0; for (const ch of String(s)) w += /[⺀-﫿＀-￯]/.test(ch) ? px : px * 0.58; return w; };

const KIND = { list: '列表頁', detail: '詳細頁', widget: '對話框', report: '報表頁' };
const pagesOfData = d => J.pages.filter(p => p.data === d.id);
const prinOfData = d => J.principles.filter(p => p.data === d.id);
// 模組分段的那一列：模組名、負責人
const modRow = (m, n) => `<tr class="mh mod"><td colspan="${n}">${esc(m.name)}${m.owner ? `<small>負責：${esc(ownerName(m))}</small>` : ''}</td></tr>`;
// 交接：一個模組的頁上的按鈕，改到（turns）或產生（makes）別的模組的資料。模組圖上的線就是它們
const HANDOFFS = MODS.length ? J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object').flatMap(a => { const from = modOf(dataById(p.data));
  return [...new Set([...(a.turns || []).map(t => t.data || p.data), ...(a.makes || [])])].map(x => ({ a, p, from, data: dataById(x), to: modOf(dataById(x)) })).filter(h => h.from && h.to && h.from !== h.to); })) : [];
// 狀態怎麼轉：從頁面按鈕的 turns 和資料的 auto 推導出來，不另外寫一份流程
const transOf = d => { const rows = [];
  J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { if ((t.data || p.data) !== d.id) return; rows.push({ label: a.label, page: p, act: a, roles: a.roles || null, from: t.from || null, to: t.to || null, lock: t.lock || null }); }); }));
  (d.auto || []).forEach(a => rows.push({ label: a.label, page: null, roles: ['system'], when: a.when, from: a.from || null, to: a.to || null, lock: a.lock || null }));
  const ord = id => { const i = (d.states || []).findIndex(o => o.id === id); return i < 0 ? -1 : i; };
  return rows.sort((a, b) => (ord(a.from) - ord(b.from)) || (ord(a.to) - ord(b.to))); };
let MK = 0;
const featureShort = st => st.name ? `${st.n}　${featureData(st).name}：${st.name}` : `功能 ${st.n}`;   // 帶資料名：報價單、客戶、商品都有「新增、修改、刪除」，不帶分不出來（2026-10-22 使用者）
// 功能的狀態 chip：全站只有兩種，AI 推論的、人決定的（在推論管理的模型算好後才用得到）
const ruleChip = id => { const r = INF.find(x => x.code === id); return r ? `<span class="qst st-${r.state}">${STATE[r.state]}</span>` : ''; };
const fnState = st => INF.some(r => r.st === st && r.ans && r.state === 'ask') ? 'ask' : 'ok';
const ORIGIN = { src: '人講的', dec: '人回答的' };
const fnStageKey = st => chkOf(st).show;
const stageTag = st => `<span class="ovst ovst-${fnStageKey(st)}"${st.hold ? ` title="${esc(st.hold)}"` : !chkOf(st).built ? ` title="${esc(stuckPages(st))}"` : ''}>${esc(fnStage(st))}</span>`;
const kidsOf = d => J.data.filter(x => parentOf(x) === d);
// 總覽上點的東西在總覽上開對話框（#/mod/<程式名>），關掉還在總覽，不跳到功能頁
const fnLink = st => `<a class="ovlk" href="#/mod/${esc(st.id)}">功能 ${st.n}〈${esc(fnLabel(st))}〉</a>`;
