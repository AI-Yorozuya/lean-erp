'use strict';
// ── 功能頁：照功能分段的一張表，一列一條功能；點一列開功能的對話框（資料、動作、權限、業務邏輯），裡面每一列點了開那一項的對話框。
//    表上只有概念：編號、一句話、複製問 AI；細節在對話框 ──
const iHead = r => `${r.kind}${r.no ? ' ' + r.no : ''}：${r.text}（${r.code}）`;
// 公式、對照 (2026-10-29 ns-erp)：規則的 formula 排成算式加算好的例子，contrast 排成兩欄表（lib/kb/text.cjs，跟知識庫同一份）；參數 {param_…} 在 write.cjs 寫檔時換成數字
const { formulaHtml, contrastHtml } = KB.text;
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
// 細節隨時問：一項的對話框底下一顆問 AI（段落不再各有一顆）
// 一項的例子＝驗它的那幾步（案例的先準備、做什麼、應該看到），不另外存；人看例子比看規則準
const exStepsOf = code => CASES.flatMap(c => (c.steps || []).map((s, i) => ({ c, s, i })).filter(x => (x.s.verifies || []).includes(code)));
const exHtml = code => { const xs = exStepsOf(code); return xs.length ? `<ol class="exl">${xs.map(({ c, s, i }) => `<li><dl class="idl"><dt>情況</dt><dd>${esc(c.given)}</dd><dt>做什麼</dt><dd>${esc(s.do)}</dd><dt>應該看到</dt><dd>${esc(s.see)}</dd></dl></li>`).join('')}</ol>` : ''; };
const fnHead = st => `功能 ${st.n}：${featureText(st)}（${st.id}）`;
// 問 AI：複製這一項，人貼到對話裡、接著寫想問或想改的（AI 判斷是問題還是決定）
const askOf = r => `關於${r.kind}：${r.text}（${r.code}）`;
const askRow = r => `<button type="button" class="ib" data-copy="${esc(askOf(r))}">複製問 AI</button>`;
// 一項的對話框：種類、功能、算法、對照、例子、根據（有寫才有）、改過什麼、對到的觀念。鈕在底下
const RULE_KINDS = ['業務邏輯', '權限', '工程做法', '作業規範'];
const iDialog = r => { const o = r.obj, st = r.st, head = iHead(r), basis = Array.isArray(o.basis) ? o.basis : o.basis ? [o.basis] : [];
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(head)}">
<h2 class="ds">${esc(RULE_KINDS.includes(r.kind) ? ((o.name) || '（還沒取名）') : r.text)}</h2>
<dl class="dmeta"><dt>種類</dt><dd>${r.kind}${r.name ? `：${esc(r.name)}` : ''}</dd>${st ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a></dd>` : ''}</dl>
${formulaHtml(o) ? dSec('算法', formulaHtml(o)) : ''}
${contrastHtml(o) ? dSec('對照', contrastHtml(o)) : ''}
${dSec('例子', exHtml(r.code))}
${basis.length ? dSec('根據', `<ul class="dlist">${basis.map(q => `<li>${/^(原型|畫面)[：:]/.test(q) ? esc(q) : `「${esc(q)}」`}</li>`).join('')}</ul>`) : ''}
${histSec(o.id)}
${o.kp ? dSec('對到的觀念', `<p>${esc(o.kp)}</p>`) : ''}
</template>
<template id="btn-${esc(r.code)}">${askRow(r)}</template>`; };
// 功能的對話框＝這條功能展開的全部：功能是「誰｜資料：動作」，展開成資料、動作（按什麼、按了會怎樣）、權限（誰），這幾樣是好幾條功能共用的；業務邏輯是這條功能自己的（2026-10-23 使用者定）。
// 按鈕、規則那一列點了開那一項，有鈕複製去問 AI
// g：分組那一欄（資料、頁面頁籤的資料名、頁名），每一列都寫，不用縮排的子列（2026-10-23 使用者定）
const gTd = g => g === undefined ? '' : `<td class="key">${g}</td>`;
// say：複製時的那一句，沒給就是那一項的話
const infRow = (r, text, g, say) => `<tr data-open="${esc(r.code)}" data-code="${esc(r.code)}" data-say="${esc(say || r.text)}">${gTd(g)}<td>${text}</td><td class="c-ops">${askRow(r)}</td></tr>`;
// 沒有自己一項的列（資料、單純的儲存和刪除）
const srcRow = (text, say, g) => `<tr data-say="${esc(say || '')}">${gTd(g)}<td>${text}</td><td class="c-ops"></td></tr>`;
const GRP_TABS = { '資料': '名稱', '動作': '名稱' };   // 第一欄的標題一律叫名稱（2026-10-24 使用者）
const specTbl = (rows, gh) => `<table class="dtbl"><colgroup>${gh ? '<col class="c-fgrp">' : ''}<col><col class="c-ans2"></colgroup><thead><tr>${gh ? `<th>${gh}</th>` : ''}<th>內容</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 功能對話框的頁籤：資料、動作、權限、業務邏輯（系統架構 v3：頁面在畫面頁，工程做法、作業規範、驗收案例不上網頁），頁籤之間不另標「規格」（2026-10-23 使用者定）
// 頁籤的英文代號：網址帶它就開那一頁（首頁點一列，開那條功能的「驗收」）
const TAB_KEY = { '資料': 'data', '頁面': 'pages', '動作': 'act', '權限': 'perm', '業務邏輯': 'biz', '工程做法': 'eng', '作業規範': 'sop', '驗收案例': 'check' };
// 沒有列的頁籤不出現；動作例外：該有按鈕的功能一顆都沒有，頁籤照樣出現、寫還沒有（系統架構的洞要看得到）
const fnTabs = (st, secs) => { const list = secs.filter(([t, rows]) => rows.length || (t === '動作' && needsAct(st)));
  const def = 0;   // 預設停在資料；關掉再打開回到上次停的頁籤（client.js 記，2026-10-24 使用者）
  const fcopy = (t, i) => `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copytab="${i}" data-tab="${esc(t)}"${i === def ? '' : ' hidden'}>複製問 AI</button>`;
  return `<div class="fcard" data-fn="功能 ${st.n}〈${esc(fnLabel(st))}〉"><div class="tabs ftabs" role="tablist">${list.map(([t], i) => `<button type="button" role="tab" class="tab${i === def ? ' on' : ''}" data-ftab="${i}" data-tabkey="${TAB_KEY[t]}">${t}</button>`).join('')}<div class="fright">${list.map(([t], i) => fcopy(t, i)).join('')}</div></div>
${list.map(([t, rows], i) => `<div class="fpane" data-fpane="${i}"${i === def ? '' : ' hidden'}>${rows.length ? `${rows.html || specTbl(rows, GRP_TABS[t])}` : '<p class="none fnone">還沒有動作</p>'}</div>`).join('')}</div>`; };
const fnDialog = st => { const head = fnHead(st);
  const infOf = (kind, code) => INF.find(i => i.kind === kind && i.code === code);
  // 資料：這條功能用到的每種資料一列，只有資料名，點了開它的欄位。生命週期在資料頁、轉了什麼產生什麼在動作頁籤
  const main = featureData(st), used = featureUsesData(st), ownA = ownActs(st);
  const datas = used.map(d => `<tr data-say="${esc(`「${d.name}」這種資料`)}"><td class="key"><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>${d === main && variantOf(st) ? `・${esc(variantOf(st))}` : ''}</td></tr>`);
  datas.html = datas.length ? `<table class="dtbl"><thead><tr><th>資料</th></tr></thead><tbody>${datas.join('')}</tbody></table>` : '';
  const pgRoles = p => p.roles || dataRoles(dataById(p.data));
  // 在哪裡做（權限頁籤用）：放了它按鈕的頁、按鈕打開的對話框；「查看」加它看的那幾頁。選來用的（選客戶對話框）、只是看得到結果的頁不列
  const opened = new Set(ownA.map(x => x.a.opens).filter(Boolean)), isView = isLook(st) || st.role === 'system';   // 系統做的：結果放在哪幾頁
  const fpages = featurePages(st).filter(p => ownA.some(x => x.p === p) || opened.has(p.id) || (isView && p.kind !== 'widget'));   // 在哪裡做：放了它按鈕的頁、按鈕打開的對話框；「查看」加它看的那幾頁，系統做的加它把結果放在哪幾頁
  // 動作：這條功能落在頁上的每一顆按鈕，按了會怎樣（狀態怎麼轉、產生什麼、開哪個對話框）。帶 turns、makes 的有自己的一項，點了開
  const opensOf = a => a.opens ? `開〈${esc((pageById(a.opens) || {}).name || a.opens)}〉` : '';
  const actList = ownActs(st).map(({ p, a }) => ({ p, a, r: a.id ? infOf('動作', a.id) : null })).sort((x, y) => (crudRank(x.a) - crudRank(y.a)) || (featurePages(st).indexOf(x.p) - featurePages(st).indexOf(y.p)))
    .map(x => ({ ...x, t: x.r ? `${esc(x.r.text)}${opensOf(x.a) ? `；${opensOf(x.a)}` : ''}` : esc(actSay(x.p, x.a)) }));
  const acts = actList.map(({ p, a, r: ar, t }) => { const g = esc(a.label); return ar ? infRow(ar, t, g) : srcRow(t, `在〈${p.name}〉按「${a.label}」`, g); });   // 第一欄是動作，內容一句寫完整（2026-10-24 使用者）
  // 規則的短名放第一欄（2026-10-24 使用者：業務邏輯每一列要能統整成一個名字）；規則全文不上網頁（系統架構 v3 第九節），一列只寫名字
  const nm = r => esc((r.obj && r.obj.name) || '（還沒取名）');
  // 這條功能的案例驗到、掛在別條功能的規則（2026-10-24 使用者定）：規則只掛一條功能（問誰、指紋照它），但跟功能是多對多；
  //   案例驗到它就是跟這條功能有關，列在掛在這條的後面另一張表，第一欄寫掛在哪條功能
  const vset = new Set(casesOf(st).flatMap(c => (c.steps || []).flatMap(s => s.verifies || [])));
  const foreign = kinds => INF.filter(r => kinds.includes(r.kind) && r.st !== st && vset.has(r.code)).sort((a, b) => (a.st ? a.st.n : 999) - (b.st ? b.st.n : 999))
    .map(r => infRow(r, nm(r), `${r.st ? `<a class="lnk" href="#/mod/${esc(r.st.id)}">功能 ${r.st.n}〈${esc(fnLabel(r.st))}〉</a>` : '系統'}`));
  const withForeign = (rows, fr) => { const all = [...rows, ...fr]; all.html = `${rows.length ? specTbl(rows).replace('<th>內容</th>', '<th>規則</th>') : ''}${fr.length ? specTbl(fr, '掛在').replace('<th>內容</th>', '<th>規則</th>') : ''}`; return all; };
  // 要有這個功能，根據什麼：寫了根據（basis）列根據；寫了原話裡的哪一句（said）列那一句，只是功能清單那一行就不抄（標題已經有了）。都沒寫就沒有這一列
  const ownSay = (() => { const said = String(st.said || '').trim(), isName = said.replace(/^[^｜]*｜/, '').startsWith(`${featureData(st).name}：`);
    return hasBasis(st) ? `根據「${[].concat(st.basis).join('；')}」` : said && !isName ? `人說「${said}」` : ''; })();
  const ownRow = ownSay ? `<tr data-code="${esc(st.id)}" data-say="要有這個功能"><td>要有這個功能：${esc(ownSay)}</td><td class="c-ops">${askRow({ kind: '功能', text: featureText(st), code: st.id })}</td></tr>` : '';
  const biz = withForeign([...(ownRow ? [ownRow] : []), ...INF.filter(r => r.st === st && r.kind === '業務邏輯').map(r => infRow(r, nm(r)))], foreign(['業務邏輯']));
  // 權限：跟側欄權限頁同一張表，只留這條功能的列：一個動作一列（查看它的頁、按它的按鈕、看只給某些人看的欄位），一個角色一欄打勾，看得到哪幾筆寫在勾底下；
  //   底下另一張是掛在這條功能的權限規則。2026-10-24 使用者：權限以人或動作為角度、角色一列一句太亂
  //   誰能用這種資料、掛在別條功能的權限規則在資料頁看，不在這裡
  const permData = [...used, ...fpages.map(p => dataById(p.data)).filter(d => d && !used.includes(d))].filter((d, i, a) => a.indexOf(d) === i);
  const ALL = J.roles.filter(r => r.everyone).map(r => r.id), has = (rs, r) => rs.includes(r.id) || ALL.some(a => rs.includes(a));   // 全體人員能做的每個角色都能做
  // 能做什麼：先看（每一頁誰看得到、看得到哪幾筆，只給某些人看的欄位），再按（這條功能的動作照新增、修改、刪除排）。
  //   動作的權限是對資料做的事，不屬於哪一頁：按鈕擺在列表上只是畫面的位置，不寫成〈報價單列表〉的刪除；在哪裡按看動作頁籤（2026-10-24 使用者）。同一個動作在兩頁、能按的人一樣，併一列
  const keyOf = rs => [...rs].sort().join(',');
  const acts2 = []; ownA.map((x, i) => ({ ...x, i })).sort((x, y) => (crudRank(x.a) - crudRank(y.a)) || (fpages.indexOf(x.p) - fpages.indexOf(y.p)) || (x.i - y.i)).forEach(({ p, a }) => { const rs = a.roles || pgRoles(p); if (!acts2.some(y => y.label === a.label && keyOf(y.rs) === keyOf(rs))) acts2.push({ p, label: a.label, act: true, rs, scope: {} }); });
  const vk = viewKindsOf(st);
  const mx = [...fpages.filter(p => vk.includes(p.kind)).flatMap(p => { const d = dataById(p.data); return [...(p.kind !== 'widget' ? [{ p, label: viewLabel(p, fpages.filter(q => q.kind !== 'widget')), rs: pgRoles(p), scope: p.scope || {} }] : []),
    ...(p.kind !== 'widget' && d && fpages.find(q => q.data === d.id && q.kind !== 'widget') === p ? (d.fields || []).map(cell).filter(f => f.roles).map(f => ({ p, label: `看${d.name}的〈${f.text}〉`, rs: f.roles, scope: {} })) : [])]; }), ...acts2];
  const tick = r => mx.map(x => has(x.rs, r) ? 1 : 0).join(''), allCol = J.roles.find(r => r.everyone && mx.some(x => x.rs.includes(r.id)));
  // 管理員沒按鈕可按不列；全體人員打了勾，打勾一樣的角色不另列（他們都包含在全體人員裡）
  const cols = J.roles.filter(r => mx.some(x => has(x.rs, r)) && !(r.id === 'admin' && !ownA.some(({ p, a }) => (a.roles || pgRoles(p)).includes('admin'))) && !(allCol && r !== allCol && tick(r) === tick(allCol)));
  const mxRows = mx.map(x => { const who = cols.filter(r => has(x.rs, r)).map(r => `${r.name}${x.scope[r.id] ? `（${x.scope[r.id]}）` : ''}`);
    return `<tr data-derived="1" data-say="${esc(`${x.act ? `按「${x.label}」` : x.label}：${who.join('、') || '沒有人'}`)}"><td class="key">${esc(x.label)}</td>${cols.map(r => `<td class="c">${permMark(Object.keys(x.scope || {}).length ? x.p : null, r.id, has(x.rs, r))}</td>`).join('')}<td class="fill"></td></tr>`; });
  const rr = INF.filter(x => x.kind === '權限' && x.st === st).map(x => infRow(x, nm(x)));
  const prf = foreign(['權限']), perm = [...mxRows, ...rr, ...prf];
  perm.html = `${mxRows.length ? `<table class="dtbl perm pmx"><thead><tr><th>名稱</th>${cols.map(r => `<th class="c">${esc(r.name)}</th>`).join('')}<th class="fill"></th></tr></thead><tbody>${mxRows.join('')}</tbody></table>` : ''}${rr.length ? specTbl(rr).replace('<th>內容</th>', '<th>權限規則</th>') : ''}${prf.length ? specTbl(prf, '掛在').replace('<th>內容</th>', '<th>權限規則</th>') : ''}`;
  return `<template id="dlg-${esc(st.id)}" data-head="${esc(head)}">
<h2 class="ds">功能 ${st.n}</h2>
<dl class="dmeta"><dt>功能</dt><dd class="ddrow"><span>${st.name ? `<b>${esc(st.name)}</b>　` : ''}${esc(featureText(st))}</span><button type="button" class="ib" data-copyfn="1">複製問 AI</button></dd><dt>誰做</dt><dd>${esc(roleName(st.role))}</dd>${extsOf(st).length ? `<dt>外部系統</dt><dd>${extsOf(st).map(x => `<b>${esc(x.name)}</b>　${esc(x.does)}；不通時：${esc(x.down)}`).join('<br>')}</dd>` : ''}</dl>
${histSec(st.id)}${fnTabs(st, [['資料', datas], ['動作', acts], ['權限', perm], ['業務邏輯', biz]])}
</template>
<template id="btn-${esc(st.id)}"></template>`; };
// 功能那一列（2026-10-21 使用者定：表要有該有的欄位、照資料分段、能用下拉分類）：編號、模組、資料、功能、誰、做什麼
// 沒有頁面欄：一半只是資料名加列表／詳細，在哪裡做看對話框的頁面頁籤（2026-10-25 使用者）
const fnRow = st => { const rs = INF.filter(r => r.st === st && !['工程做法', '作業規範'].includes(r.kind)), d = featureData(st);
  const m = modOf(d);
  return `<tr class="qi" data-d="${esc(d.id)}" data-m="${esc((modOf(d) || {}).id || '')}" data-role="${esc(st.role || '')}" data-stage="${esc(fnStageKey(st))}" data-code="${esc(st.id)}" data-head="${esc(fnHead(st))}" data-q="${esc([st.n, st.name || '', featureText(st), st.id, ...rs.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}">
<td class="c-no">${st.n}</td>${modCell(m)}${gc(`${m ? m.id : '_'}|${d.id}${st.variant ? `|${st.variant}` : ''}`, `${esc(d.name)}${variantOf(st) ? `・${esc(variantOf(st))}` : ''}`)}<td class="c-fn2"><b>${esc(st.name || '')}</b></td><td class="c-role">${esc(roleName(st.role))}</td><td class="c-say"><span class="qt" title="${esc(featureText(st))}">${esc(featureText(st))}</span></td></tr>`; };
// 排法跟系統總覽一樣（ST 的順序：模組、資料）；模組、資料各是一欄，每一列都寫（不用分段列）
const iRows = ST.map(st => fnRow(st)).join('\n');
// 意圖功能.md 確認過、系統架構還沒建的功能（PENDING_FNS）：照清單列在最後，沒有編號、點不開（還沒有那條功能的內容）
const pRows = PENDING_FNS.map(x => `<tr class="qp"><td class="c-no">—</td>${MODS.length ? gc('_pending', '—') : ''}${gc(`_pending|${x.data}`, esc(x.data))}<td class="c-fn2"><b>${esc(x.acts.join('、'))}</b></td><td class="c-role">${esc(x.who)}</td><td class="c-say"><span class="qt">還沒建立系統架構</span></td></tr>`).join('\n');
// 有 system.intents（意圖收斂 v1.3 起）就一件一列：誰｜工作，底下想解決的痛點、想要的結果；沒有就照舊放那一句 purpose
// 意圖三樣在 意圖功能.md，網頁不放意圖卡（2026-10-21 使用者定）；標題下那一句系統簡介也拿掉（2026-10-24 使用者：沒意義的附註小字，講過很多次）；一定不能錯是規則上的標記；先不做只在 意圖功能.md（給 AI 收新需求時對照），網頁不列（2026-10-23 使用者定）
const inferView = `<section class="view fill" data-view="infer" data-title="功能">
<div class="card qcard" data-ver="${esc(LIVE ? LIVE.name : '')}" data-sys="${esc(J.system.name)}">
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>${MODS.length > 1 ? selBox('q-mod', '模組', [['', '全部'], ...MODS.filter(m => ST.some(st => modOf(featureData(st)) === m)).map(m => [m.id, m.name])]) : ''}${selBox('q-data', '資料', [['', '全部'], ...stDatas.map(d => [d.id, d.name])])}${selBox('q-role', '誰', [['', '全部'], ...stRoles.map(r => [r, roleName(r)])])}</div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no" style="width:${colW(['編號', ...ST.map(st => st.n)])}">${MODS.length ? `<col class="c-mod" style="width:${colW(['模組', '系統', ...MODS.map(m => m.name)])}">` : ''}<col class="c-dat" style="width:${colW(['資料', ...ST.map(fdName), ...PENDING_FNS.map(x => x.data)])}"><col class="c-fn2" style="width:${colW(['功能', ...ST.map(st => st.name || ''), ...PENDING_FNS.map(x => x.acts.join('、'))])}"><col class="c-role" style="width:${colW(['誰', ...ST.map(st => roleName(st.role)), ...PENDING_FNS.map(x => x.who)])}"><col class="c-say"></colgroup>
<thead><tr><th>編號</th>${modTh()}<th>資料</th><th>功能</th><th>誰</th><th>做什麼</th></tr></thead>
<tbody>${iRows}${pRows ? '\n' + pRows : ''}
<tr class="qempty" hidden><td colspan="${MODS.length ? 6 : 5}">找不到符合的。</td></tr></tbody></table></div>
</div>
</section>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><div class="dlgh"><h2 id="dlgt"></h2><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="dlgb" id="dlgb"></div></div></div></div>
<div class="dlg dlg2" id="dlg2" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt2"><div class="dlgh"><h2 id="dlgt2"></h2><button type="button" class="dlgx" id="dlgx2" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc2"></div><div class="dlgf"><div class="dlgb" id="dlgb2"></div></div></div></div>
${INF.filter(r => !['工程做法', '作業規範'].includes(r.kind)).map(iDialog).join('\n')}
${ST.map(fnDialog).join('\n')}
`;
