'use strict';
// ── 推論管理：照功能分段的一張表。推論是東西身上的標記：一列一樣東西（功能、資料、欄位、頁、動作、權限、業務邏輯、工程做法、數值），
//    功能那一列是段落頭（句子、頁面、做出來了沒、錯誤／正確一次翻整個功能）。表上只有概念：編號、狀態、種類、一句話、在哪、回答鈕；細節在對話框。
//    網頁是靜態的，回答不改 json：先收進「你的回答」，一次複製給 AI ──
const iHead = r => `${r.kind}${r.no ? ' ' + r.no : ''}：${r.text}（${r.code}）`;
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
// 細節隨時問：一項的對話框底下一顆問 AI（段落不再各有一顆）
// 一項的例子＝驗它的那幾步（案例的先準備、做什麼、應該看到），不另外存；人看例子比看規則準
const exStepsOf = code => CASES.flatMap(c => (c.steps || []).map((s, i) => ({ c, s, i })).filter(x => (x.s.verifies || []).includes(code)));
const exHtml = code => { const xs = exStepsOf(code); return xs.length ? `<ol class="exl">${xs.map(({ c, s, i }) => `<li><dl class="idl"><dt>情況</dt><dd>${esc(c.given)}</dd><dt>做什麼</dt><dd>${esc(s.do)}</dd><dt>應該看到</dt><dd>${esc(s.see)}</dd></dl></li>`).join('')}</ol>` : ''; };
const fnHead = st => `功能 ${st.n}：${featureText(st)}（${st.id}）`;
// 問 AI：複製這一項，人貼到對話裡、接著寫想問或想改的（AI 判斷是問題還是決定）
const askOf = r => `關於${r.kind}：${r.text}（${r.code}）`;
const askRow = r => `<button type="button" class="ib" data-copy="${esc(askOf(r))}">複製問 AI</button>`;
const ainfTool = AINF.length ? `${selBox('d-data', '資料', [['', '全部'], ...DATA_ORDER.filter(d => AINF.some(r => r.d === d)).map(d => [d.id, d.name])], 'd')}${selBox('d-fn', '功能', [['', '全部'], ...ST.filter(st => AINF.some(r => r.st === st)).map(st => [st.id, featureShort(st)])], 'f')}${selBox('d-kind', '種類', [['', '全部'], ...KIND_ORD.filter(k => AINF.some(r => r.kind === k)).map(k => [k, k])], 'k')}` : '';
// 不列編號（功能那一欄已經有功能的編號）、不列問誰（AI 推論的都問拍板的人，一整欄同一個名字）
const ainfCard = tabCard({ id: 'ainf', bare: true, h3: 'AI 推論的', groups: modGroups(AINF, infMod), tool: ainfTool, ghHead: '功能', right: dSeg(),
  cols: ['c-kind', '', 'c-alt', 'c-ocp'], head: ['種類', 'AI 的推論', '另一個做法', ''],
  gh: r => r.kind === '模組' ? { key: `mod:${r.code}`, html: '這一塊怎麼分' } : ({ key: r.st ? r.st.id : '', html: r.st ? `<a class="lnk" href="#/infer/${esc(r.st.id)}">${esc(featureShort(r.st))}</a>` : '整套系統' }),
  row: (r, n, mid) => `<tr class="orow${askQ(r) ? '' : ' orest'}" data-m="${mid}" data-d="${r.d ? esc(r.d.id) : ''}" data-f="${r.st ? esc(r.st.id) : ''}" data-k="${esc(r.kind)}"><td class="c-kind">${esc(r.kind)}</td><td>${esc(r.text)}</td><td>${r.alt && (r.alt.text || r.alt.effect) ? `${esc(r.alt.text || '')}${r.alt.effect ? `${r.alt.text ? '；' : ''}選它會：${esc(r.alt.effect)}` : ''}` : '<span class="none">—</span>'}</td><td class="c-ops">${askRow(r)}</td></tr>`,
  empty: '都是人決定的' });
// 決策頁一張卡（2026-10-21 使用者：算好高度用內部捲軸；不要兩層頁籤，切換放在頁籤右邊）：
//   一排模組頁籤（分了模組才有），右邊切換「待決定／AI 推論的」；切換時頁籤上的數字跟著換。表用剩下的高度、在卡裡捲、表頭固定。開頁停在有東西的那一種
const DSECS = [{ t: '待決定', xs: OPEN, mOf: openMod, html: openCard }, { t: 'AI 推論的', xs: AINF, mOf: infMod, html: ainfCard }];
const dDef = DDEF;
const decCard = `<article class="card ovbox ocard dcard">${DSECS.map((sc, i) => `<div class="dpane" data-dspane="${i}"${i === dDef ? '' : ' hidden'}>${sc.html}</div>`).join('')}</article>`;
// 兩頁（2026-10-15 使用者定）：人的兩件事各一頁，版本是首頁（打開先問的是現在做到哪）。決策＝還有什麼要決定（推論、待決答的）；版本＝下一版有什麼、能不能上線（驗收、改動）
const modView = `<section class="view fill" data-view="ver" data-title="版本">
<div class="ovwrap">
${pgCard(PG_CHECK)}
${verCard}
${chgCard}
${scrCard}
</div>
</section>
<section class="view fill" data-view="mod" data-title="決策">
<div class="ovwrap">
${pgCard(PG_INFER)}
${decCard}
</div>
</section>
`;
// 一項的對話框：功能、在哪、影響、測試；例子、原因、另一個做法、來龍去脈、對到的觀念、演變，各能問 AI。鈕在底下
const iDialog = r => { const o = r.obj, st = r.st, head = iHead(r), basis = Array.isArray(o.basis) ? o.basis : o.basis ? [o.basis] : [], dec = o.mark === 'dec' && o.decided ? o.decided : null;
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(head)}">
<h2 class="ds">${esc(r.text)}</h2>
<dl class="dmeta"><dt>狀態</dt><dd><span class="qst st-${r.state}">${STATE[r.state]}</span></dd>${r.defer ? '<dt>人說過</dt><dd>先不決定</dd>' : ''}<dt>種類</dt><dd>${r.kind}${r.name ? `：${esc(r.name)}` : ''}</dd>${st ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a></dd>` : ''}${['業務邏輯', '工程做法', '權限', '動作'].includes(r.kind) ? `<dt>測試</dt><dd>${r.guard ? `<code>${esc(r.guard)}</code>` : '<span class="none">還沒有</span>'}</dd>` : ''}</dl>
${dSec('例子', exHtml(r.code))}
${basis.length ? dSec('根據', `<ul class="dlist">${basis.map(q => `<li>${/^(原型|畫面)[：:]/.test(q) ? esc(q) : `「${esc(q)}」`}</li>`).join('')}</ul>`) : ''}
${dec ? dSec('決定', `<dl class="idl"><dt>誰定的</dt><dd>${esc(whoName(dec.who))}</dd><dt>哪天</dt><dd>${esc(dec.date || '')}</dd><dt>理由</dt><dd>${esc(dec.reason || '')}</dd></dl>`) : ''}
${r.num ? dSec('要定什麼', `<p>${esc(r.text)}</p>`) : !basis.length && !dec && o.reason ? dSec('AI 的理由', `<p>${esc(o.reason)}</p>`) : ''}
${r.alt && (r.alt.text || r.alt.effect) ? dSec(dec ? '沒選的做法' : '另一個做法', `<p>${esc(r.alt.text || '')}</p>${r.alt.effect ? `<p>選它會怎樣：${esc(r.alt.effect)}</p>` : ''}`) : ''}
${o.kp ? dSec('對到的觀念', `<p>${esc(o.kp)}</p>`) : ''}
</template>
<template id="btn-${esc(r.code)}">${askRow(r)}</template>`; };
// 功能的對話框：頁面、做出來了沒、它路徑上的每一樣東西（點了開那一項）、演變。鈕：錯誤／正確（一次翻整個功能）
// 功能的對話框＝這條功能展開的全部：功能是「誰｜資料：動作」，展開成資料、頁面（在哪裡做）、動作（按什麼、按了會怎樣）、權限（誰），這四樣是好幾條功能共用的；規格是這條功能自己的：業務邏輯、工程做法、驗收案例（2026-10-23 使用者定）。
// 按鈕、原則、數值每一列帶狀態；AI 推的那一列有鈕能答、點了開那一項。你講的那一列是人決定的，沒有鈕。資料、欄位、頁不單獨答，跟著功能
const srcChip = '<span class="qst st-ok">' + STATE.ok + '</span>';
// 業務邏輯、權限、工程做法的頁籤多一欄測試（2026-10-13：規則頁拿掉，測試看這裡）
const testTd = r => `<td class="nowrap">${r && r.guard ? `<code>${esc(r.guard)}</code>` : r && !r.num && !OBJ_KINDS.includes(r.kind) ? '<span class="none">還沒有</span>' : ''}</td>`;
// g：分組那一欄（資料、頁面頁籤的資料名、頁名），每一列都寫，不用縮排的子列（2026-10-23 使用者定）
const gTd = g => g === undefined ? '' : `<td class="key">${g}</td>`;
// tc：多一欄測試（'blank' 是那一欄留空：權限頁籤裡頁、按鈕那幾列）；say：複製時的那一句，沒給就是那一項的話
const infRow = (r, text, tc, g, say) => `<tr data-open="${esc(r.code)}" data-code="${esc(r.code)}" data-say="${esc(say || r.text)}">${gTd(g)}<td class="c-stc"><span class="qst st-${r.state}">${STATE[r.state]}</span></td><td>${text}</td>${tc === 'blank' ? '<td></td>' : tc ? testTd(r) : ''}<td class="c-ops">${r.ans ? askRow(r) : ''}</td></tr>`;
// k：沒有自己一項的列跟著誰的狀態（單純的儲存、刪除跟著功能本身），沒給就是人決定的
const srcRow = (text, say, g, tc, k) => `<tr data-say="${esc(say || '')}">${gTd(g)}<td class="c-stc">${k ? `<span class="qst st-${k}">${STATE[k]}</span>` : srcChip}</td><td>${text}</td>${tc ? '<td></td>' : ''}<td class="c-ops"></td></tr>`;
const TEST_TABS = ['業務邏輯', '權限', '工程做法'], GRP_TABS = { '資料': '名稱', '頁面': '名稱', '動作': '名稱' }   // 第一欄的標題一律叫名稱（2026-10-24 使用者）
, NOTEXT_TABS = ['頁面'];
const specTbl = (rows, tc, gh, noText, gh2) => `<table class="dtbl"><colgroup>${gh ? '<col class="c-fgrp">' : ''}${gh2 ? '<col class="c-fgrp">' : ''}<col class="c-st">${noText ? '' : '<col>'}${tc ? '<col class="c-test">' : ''}<col class="c-ans2"></colgroup><thead><tr>${gh ? `<th>${gh}</th>` : ''}${gh2 ? `<th>${gh2}</th>` : ''}<th class="c-stc">狀態</th>${noText ? '' : '<th>內容</th>'}${tc ? '<th>測試</th>' : ''}<th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 功能對話框的頁籤：資料、頁面、動作、權限、業務邏輯、工程做法、驗收案例，頁籤之間不另標「規格」（2026-10-23 使用者定）；數字是那一頁 AI 要問你幾件（資料、欄位、頁不單獨答，不算）。數值放在業務邏輯
const fnTabItems = (st, own) => ({ '動作': INF.filter(r => r.st === st && r.kind === '動作'), '業務邏輯': [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean), '工程做法': INF.filter(r => r.st === st && r.kind === '工程做法'), '作業規範': INF.filter(r => r.st === st && r.kind === '作業規範'), '權限': INF.filter(r => r.kind === '權限' && r.st === st) });
// 這一頁的事問誰：動作問做這個功能的人（功能的 role）；業務邏輯問做這件事的人，最後拍板的人定；權限問拍板的人；數值問寫了 ask 的人；工程做法是 AI 定的
// 頁籤的英文代號：網址帶它就開那一頁（首頁點一列，開那條功能的「驗收」）
const TAB_KEY = { '資料': 'data', '頁面': 'pages', '動作': 'act', '權限': 'perm', '業務邏輯': 'biz', '工程做法': 'eng', '作業規範': 'sop', '驗收案例': 'check' };
// 驗收案例頁籤：先不上的寫原因，和這條功能的驗收案例（可以重複用的劇本）
const checkPane = st => { const c = chkOf(st), cs = casesOf(st);
  return `<div class="fcheck">${st.hold ? `<p class="fhold">先不上：${esc(st.hold)}</p>` : ''}
${cs.length ? `<ol class="cases">${cs.map(caseHtml).join('')}</ol>` : '<p class="none">還沒有驗收案例</p>'}</div>`; };
// 沒有列的頁籤不出現；動作例外：該有按鈕的功能一顆都沒有，頁籤照樣出現、寫還沒有（系統架構的洞要看得到）
const fnTabs = (st, own, secs) => { const items = fnTabItems(st, own), list = [...secs.filter(([t, rows]) => rows.length || (t === '動作' && needsAct(st))), ['驗收案例', null]].map(([t, rows]) => [t, rows, (items[t] || []).filter(askQ).length]);
  const def = 0, ck = list.length - 1;   // 預設停在資料；關掉再打開回到上次停的頁籤（client.js 記，2026-10-24 使用者）
  const fcopy = (t, i) => t === '驗收案例' ? (casesOf(st).length ? `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copy="${esc(fnCasesText(st))}"${i === def ? '' : ' hidden'}>複製問 AI</button>` : '') : `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copytab="${i}" data-tab="${esc(t)}"${i === def ? '' : ' hidden'}>複製問 AI</button>`;
  return `<div class="fcard" data-fn="功能 ${st.n}〈${esc(fnLabel(st))}〉"><div class="tabs ftabs" role="tablist">${list.map(([t, , n], i) => `<button type="button" role="tab" class="tab${i === def ? ' on' : ''}" data-ftab="${i}" data-tabkey="${TAB_KEY[t]}">${t}${n ? `<span class="pill">${n}</span>` : ''}</button>`).join('')}<div class="fright"><div class="fseg" role="group" aria-label="顯示哪些"${def === ck ? ' hidden' : ''}><button type="button" data-fshow="all" class="on">全部</button><button type="button" data-fshow="open">只看 AI 推論的</button></div>${list.map(([t], i) => fcopy(t, i)).join('')}</div></div>
${list.map(([t, rows], i) => `<div class="fpane" data-fpane="${i}"${i === def ? '' : ' hidden'}>${!rows ? checkPane(st) : rows.length ? `${rows.html || specTbl(rows, TEST_TABS.includes(t), GRP_TABS[t], NOTEXT_TABS.includes(t))}<p class="fdone" hidden>這一頁都是人決定的。</p>` : '<p class="none fnone">還沒有動作</p>'}</div>`).join('')}</div>`; };
const fnDialog = st => { const head = fnHead(st), own = INF.find(r => r.code === st.id);
  // 每個頁籤照狀態排：AI 推論的在上，人決定的在下；同一種照原本的順序
  const byState = (x, y) => STATE_ORD[x.state] - STATE_ORD[y.state];
  const infOf = (kind, code) => INF.find(i => i.kind === kind && i.code === code);
  // 資料：這條功能用到的每種資料一列，內容寫它在這條功能裡是什麼：做的就是它、從屬於誰、選來用的（用 refs 那句）、按哪顆時記一筆；接著是 AI 替這條功能加的欄位；資料名自己一欄，每一列都寫
  const sc = scopeOf(J, st), fields = INF.filter(r => r.kind === '欄位' && r.st === st), uses = featureUses(st); fields.forEach(r => { if (!uses.has(r.d)) uses.set(r.d, [relSay(featureData(st), r.d)].filter(Boolean)); }); const dset = new Set(uses.keys());
  const main = featureData(st), used = [main, ...DATA_ORDER.filter(d => d !== main && dset.has(d))], ownA = ownActs(st);
  const dataSay = d => d === main ? dataWhat(d) : (uses.get(d) || []).join('；') || relSay(main, d) || dataWhat(d);   // 主要那一種寫它本身；其餘寫為什麼在這條功能裡
  const datas = used.flatMap(d => { const r = infOf('資料', d.id), g = `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>${d === main && variantOf(st) ? `・${esc(variantOf(st))}` : ''}`, t = esc(dataSay(d));
    return [r ? infRow(r, '', false, g, `「${d.name}」這種資料`) : srcRow('', `「${d.name}」這種資料`, g), ...fields.filter(x => x.d === d).sort(byState).map(x => infRow(x, esc(x.text.replace(`${d.name}的資料`, '')), false, g))]; });   // 資料那一列不寫內容：生命週期在資料頁、轉了什麼產生什麼在動作頁籤（2026-10-24 使用者）
  // 頁面：這條功能在哪裡做，每一頁一列，內容寫這一頁是什麼（全部的 X 一列一筆、一筆 X、X 的報表、對話框從哪一頁打開）和這條功能在這裡按哪幾顆。誰看得到在權限頁籤；對話框沒有自己的看得到，跟著打開它的按鈕（2026-10-23 使用者問「品項對話框為何需要權限」）
  const roles = rs => rs.map(roleName).join('、'), pgRoles = p => p.roles || dataRoles(dataById(p.data)), pgLink = p => `<a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a>`;
  const pageSay = p => { const dn = (dataById(p.data) || {}).name || '', from = p.kind === 'widget' ? (p.used_by || []).map(u => (pageById(u) || {}).name || u) : [];
    const what = p.kind === 'widget' ? (from.length ? `從${from.join('、')}打開` : '對話框') : p.kind === 'list' ? `全部的${dn}，一列一筆` : p.kind === 'detail' ? `一筆${dn}` : p.kind === 'report' ? `${dn}的報表` : dn;
    const btns = ownA.filter(x => x.p === p).map(({ a }) => `「${a.label}」`); return what + (btns.length ? `；在這裡按${btns.join('')}` : ''); };
  // 頁面：這條功能在哪裡做（2026-10-24 使用者：頁面應該只有列表跟詳細）。選來用的（選客戶對話框）、只是看得到結果的頁不列
  const opened = new Set(ownA.map(x => x.a.opens).filter(Boolean)), isView = isLook(st) || st.role === 'system';   // 系統做的：結果放在哪幾頁
  const fpages = featurePages(st).filter(p => ownA.some(x => x.p === p) || opened.has(p.id) || (isView && p.kind !== 'widget'));   // 在哪裡做：放了它按鈕的頁、按鈕打開的對話框；「查看」加它看的那幾頁，系統做的加它把結果放在哪幾頁
  // 只有頁名和狀態：頁是什麼看頁名，哪顆按鈕在哪一頁寫在動作頁籤那一句（2026-10-24 使用者）
  const pages = fpages.map(p => { const r = infOf('頁', p.id), g = pgLink(p), k = r ? r.state : 'ok', say = `「${p.name}」${p.kind === 'widget' ? '這個對話框' : '這一頁'}`;
    return `<tr${r ? ` data-open="${esc(r.code)}" data-code="${esc(r.code)}"` : ''} data-say="${esc(say)}">${gTd(g)}<td class="c-stc"><span class="qst st-${k}">${STATE[k]}</span></td><td class="c-ops"></td></tr>`; });
  // 動作：這條功能落在頁上的每一顆按鈕，按了會怎樣（狀態怎麼轉、產生什麼、開哪個對話框）。帶 turns、makes 的是一項推論，有自己的狀態；單純的儲存、刪除跟著功能本身
  const fk = own ? own.state : 'ok', opensOf = a => a.opens ? `開〈${esc((pageById(a.opens) || {}).name || a.opens)}〉` : '';
  const actList = ownActs(st).map(({ p, a }) => ({ p, a, r: a.id ? infOf('動作', a.id) : null })).sort((x, y) => (crudRank(x.a) - crudRank(y.a)) || (featurePages(st).indexOf(x.p) - featurePages(st).indexOf(y.p)) || (STATE_ORD[x.r ? x.r.state : fk] - STATE_ORD[y.r ? y.r.state : fk]))
    .map(x => ({ ...x, t: x.r ? `${esc(x.r.text)}${opensOf(x.a) ? `；${opensOf(x.a)}` : ''}` : esc(actSay(x.p, x.a)) }));
  const acts = actList.map(({ p, a, r: ar, t }) => { const g = esc(a.label); return ar ? infRow(ar, t, false, g) : srcRow(t, `在〈${p.name}〉按「${a.label}」`, g, false, fk); });   // 第一欄是動作，內容一句寫完整（2026-10-24 使用者）
  // 規則的短名放第一欄（2026-10-24 使用者：業務邏輯每一列要能統整成一個名字）；數值叫「數值」，要有這個功能那一列叫「這條功能」
  const nm = r => esc((r.obj && r.obj.name) || (r.num ? '數值' : '')), NAME_H = '名稱';
  const ruleRows = k => INF.filter(r => r.st === st && r.kind === k).sort(byState).map(r => infRow(r, `${esc(r.text)}`, true, nm(r)));
  // 這條功能的案例驗到、掛在別條功能的規則（2026-10-24 使用者定）：規則只掛一條功能（問誰、指紋照它），但跟功能是多對多；
  //   案例驗到它就是跟這條功能有關，列在掛在這條的後面另一張表，第一欄寫掛在哪條功能。紅數字不算（要問的是掛它的那條）
  const vset = new Set(casesOf(st).flatMap(c => (c.steps || []).flatMap(s => s.verifies || [])));
  const foreign = kinds => INF.filter(r => kinds.includes(r.kind) && r.st !== st && vset.has(r.code)).sort((a, b) => ((a.st ? a.st.n : 999) - (b.st ? b.st.n : 999)) || byState(a, b))
    .map(r => infRow(r, esc(r.text), true, `${r.st ? `<a class="lnk" href="#/mod/${esc(r.st.id)}">功能 ${r.st.n}〈${esc(fnLabel(r.st))}〉</a>` : '整套系統'}</td><td class="key">${nm(r)}`));
  const withForeign = (rows, fr) => { const all = [...rows, ...fr]; all.html = `${rows.length ? specTbl(rows, true, NAME_H) : ''}${fr.length ? specTbl(fr, true, '掛在', false, NAME_H) : ''}`; return all; };
  // 人說的是功能清單那一行（業務｜報價單：…）就不抄標題；功能名改過（補了查看）也認得
  // 要有這個功能，為什麼：AI 的理由；根據；人說的那一句（只是功能清單那一行就不抄，標題已經有了，改寫人哪天確認的）
  const ownSay = (st, own) => { const said = String(st.said || '').trim(), isName = said.replace(/^[^｜]*｜/, '').startsWith(`${featureData(st).name}：`), dec = st.decided || {};
    if (own.why) return own.why; if (hasBasis(st)) return `根據「${[].concat(st.basis).join('；')}」`; if (said && !isName) return `人說「${said}」`;
    if (dec.date) return `人 ${dec.date} 確認的${dec.reason && dec.reason !== '確認功能' ? `：${dec.reason}` : ''}`; if (said) return '人確認的功能清單上有它'; return own.state === 'ask' ? 'AI 推論的，理由沒寫（reason）' : '人講的那一句沒寫（said）'; };
  const ownRow = own ? `<tr data-code="${esc(own.code)}" data-say="要有這個功能"><td class="key">這條功能</td><td class="c-stc"><span class="qst st-${own.state}">${STATE[own.state]}</span></td><td>要有這個功能：${esc(ownSay(st, own))}</td>${testTd(null)}<td class="c-ops">${askRow(own)}</td></tr>` : '';
  const bizItems = [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean).sort(byState);
  const biz = withForeign(bizItems.map(r => r === own ? ownRow : infRow(r, `${esc(r.text)}`, true, nm(r))), foreign(['業務邏輯'])), eng = withForeign(ruleRows('工程做法'), foreign(['工程做法']));
  const sop = INF.filter(r => r.st === st && r.kind === '作業規範').sort(byState).map(r => infRow(r, `${esc(r.text)}`, false, nm(r))); sop.html = sop.length ? specTbl(sop, false, NAME_H) : '';   // 作業規範沒有同名測試，不出測試欄
  // 權限：跟側欄權限頁同一張表，只留這條功能的列：一個動作一列（查看它的頁、按它的按鈕、看只給某些人看的欄位），一個角色一欄打勾，看得到哪幾筆寫在勾底下；
  //   底下另一張是掛在這條功能的權限規則（狀態、內容、測試）。2026-10-24 使用者：權限以人或動作為角度、角色一列一句太亂
  //   誰能用這種資料、掛在別條功能的權限規則在資料頁看，不在這裡。數字跟功能那一列一樣只算掛在這條功能的
  const permData = [...used, ...fpages.map(p => dataById(p.data)).filter(d => d && !used.includes(d))].filter((d, i, a) => a.indexOf(d) === i);
  const ALL = J.roles.filter(r => r.everyone).map(r => r.id), has = (rs, r) => rs.includes(r.id) || ALL.some(a => rs.includes(a));   // 全體人員能做的每個角色都能做
  // 能做什麼：先看（每一頁誰看得到、看得到哪幾筆，只給某些人看的欄位），再按（這條功能的動作照新增、修改、刪除排）。
  //   動作的權限是對資料做的事，不屬於哪一頁：按鈕擺在列表上只是畫面的位置，不寫成〈報價單列表〉的刪除；在哪裡按看動作頁籤（2026-10-24 使用者）。同一個動作在兩頁、能按的人一樣，併一列
  const keyOf = rs => [...rs].sort().join(',');
  const acts2 = []; ownA.map((x, i) => ({ ...x, i })).sort((x, y) => (crudRank(x.a) - crudRank(y.a)) || (fpages.indexOf(x.p) - fpages.indexOf(y.p)) || (x.i - y.i)).forEach(({ p, a }) => { const rs = a.roles || pgRoles(p); if (!acts2.some(y => y.label === `「${a.label}」` && keyOf(y.rs) === keyOf(rs))) acts2.push({ p, label: `「${a.label}」`, rs, scope: {} }); });
  const vk = viewKindsOf(st);
  const mx = [...fpages.filter(p => vk.includes(p.kind)).flatMap(p => { const d = dataById(p.data); return [...(p.kind !== 'widget' ? [{ p, label: viewLabel(p, fpages.filter(q => q.kind !== 'widget')), rs: pgRoles(p), scope: p.scope || {} }] : []),
    ...(p.kind !== 'widget' && d && fpages.find(q => q.data === d.id && q.kind !== 'widget') === p ? (d.fields || []).map(cell).filter(f => f.roles).map(f => ({ p, label: `看${d.name}的〈${f.text}〉`, rs: f.roles, scope: {} })) : [])]; }), ...acts2];
  const tick = r => mx.map(x => has(x.rs, r) ? 1 : 0).join(''), allCol = J.roles.find(r => r.everyone && mx.some(x => x.rs.includes(r.id)));
  // 管理員沒按鈕可按不列；全體人員打了勾，打勾一樣的角色不另列（他們都包含在全體人員裡）
  const cols = J.roles.filter(r => mx.some(x => has(x.rs, r)) && !(r.id === 'admin' && !ownA.some(({ p, a }) => (a.roles || pgRoles(p)).includes('admin'))) && !(allCol && r !== allCol && tick(r) === tick(allCol)));
  const mxRows = mx.map(x => { const who = cols.filter(r => has(x.rs, r)).map(r => `${r.name}${x.scope[r.id] ? `（${x.scope[r.id]}）` : ''}`);
    return `<tr data-derived="1" data-say="${esc(`${x.label.startsWith('「') ? `按${x.label}` : x.label}：${who.join('、') || '沒有人'}`)}"><td class="key">${esc(x.label)}</td>${cols.map(r => `<td class="c">${has(x.rs, r) ? '✓' : ''}${x.scope[r.id] ? `<div class="scope">${esc(x.scope[r.id])}</div>` : ''}</td>`).join('')}<td class="fill"></td></tr>`; });
  const rr = INF.filter(x => x.kind === '權限' && x.st === st).sort(byState).map(x => infRow(x, esc(x.text), true, nm(x)));
  const prf = foreign(['權限']), perm = [...mxRows, ...rr, ...prf];
  perm.html = `${mxRows.length ? `<table class="dtbl perm pmx"><thead><tr><th>名稱</th>${cols.map(r => `<th class="c">${esc(r.name)}</th>`).join('')}<th class="fill"></th></tr></thead><tbody>${mxRows.join('')}</tbody></table>` : ''}${rr.length ? specTbl(rr, true, NAME_H) : ''}${prf.length ? specTbl(prf, true, '掛在', false, NAME_H) : ''}`;
  return `<template id="dlg-${esc(st.id)}" data-head="${esc(head)}">
<h2 class="ds">功能 ${st.n}</h2>
<dl class="dmeta"><dt>功能</dt><dd class="ddrow"><span>${st.name ? `<b>${esc(st.name)}</b>　` : ''}${esc(featureText(st))}</span><button type="button" class="ib" data-copyfn="1">複製問 AI</button></dd><dt>誰做</dt><dd>${esc(roleName(st.role))}</dd>${extsOf(st).length ? `<dt>外部系統</dt><dd>${extsOf(st).map(x => `<b>${esc(x.name)}</b>　${esc(x.does)}；不通時：${esc(x.down)}`).join('<br>')}</dd>` : ''}</dl>
${fnTabs(st, own, [['資料', datas], ['頁面', pages], ['動作', acts], ['權限', perm], ['業務邏輯', biz], ['工程做法', eng], ['作業規範', sop]])}
</template>
<template id="btn-${esc(st.id)}"></template>`; };
// 功能那一列：編號、狀態（它路徑上東西裡最差的）、功能、做什麼、底下各幾項、頁面、回答（做出來了的有錯誤／正確）
// 功能那一列（2026-10-21 使用者定：表要有該有的欄位、照資料分段、能用下拉分類）：編號、功能（AI 推論要有的標在名字旁；要問幾件不標在列上，右邊「AI 推論的」那欄已經是紅數字，兩個紅數字講同一件事會被問「為啥」）、誰、做什麼、頁面、驗收、底下各幾項
// 功能本身的狀態：只看功能自己的標記，AI 推論要有的（mark ai）是 AI 推論的，其餘人決定的；底下的業務邏輯、權限是不是 AI 推論的不算（2026-10-24 使用者：功能要獨立）
const fnSelf = st => st.mark === 'ai' ? 'ask' : 'ok';
// 編號、模組、資料、誰照內容算寬，不換行（中文一字約 14px，英數半個）
const colW = xs => `${Math.ceil(Math.max(2, ...xs.map(x => [...String(x)].reduce((n, c) => n + (/[\x00-\x7f]/.test(c) ? 0.6 : 1), 0))) * 14 + 28)}px`;
const fnRow = st => { const rs = INF.filter(r => r.st === st && r.ans), k = fnSelf(st), d = featureData(st), pgs = featurePages(st).filter(p => p.kind !== 'widget');
  const m = modOf(d);
  return `<tr class="qi st-${k}" data-d="${esc(d.id)}" data-m="${esc((modOf(d) || {}).id || '')}" data-role="${esc(st.role || '')}" data-stage="${esc(fnStageKey(st))}" data-code="${esc(st.id)}" data-head="${esc(fnHead(st))}" data-q="${esc([st.n, st.name || '', featureText(st), st.id, ...rs.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}">
<td class="c-no">${st.n}</td>${modCell(m)}${gc(`${m ? m.id : '_'}|${d.id}${st.variant ? `|${st.variant}` : ''}`, `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>${variantOf(st) ? `・${esc(variantOf(st))}` : ''}`)}<td class="c-fn2"><b>${esc(st.name || '')}</b></td><td class="c-stc"><span class="qst st-${fnSelf(st)}">${STATE[fnSelf(st)]}</span></td><td class="c-role">${esc(roleName(st.role))}</td><td class="c-say"><span class="qt" title="${esc(featureText(st))}">${esc(featureText(st))}</span></td><td class="c-pg"${pgs.length ? ` title="${esc(pgs.map(p => p.name).join('、'))}"` : ''}>${pgs.length ? esc(pgs.map(p => p.name).join('、')) : '<span class="none">—</span>'}</td><td class="c-stage">${stageTag(st)}</td>${['ask', 'ok'].map(k => { const n = rs.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>`; };
const ORPH = INF.filter(r => !r.st);
const orphState = ORPH.some(r => r.state === 'ask') ? 'ask' : 'ok';
const orphRow = ORPH.length ? `<tr class="qi st-${orphState}" data-d="_sys" data-m="_" data-code="_sys" data-head="整套系統（_sys）" data-q="${esc(['整套系統', ...ORPH.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}"><td class="c-no">—</td>${modCell(null)}${gc('_|_sys', '')}<td class="c-fn2"><b>整套系統</b></td><td class="c-stc"><span class="none">—</span></td><td class="c-role"><span class="none">—</span></td><td class="c-say"><span class="qt">不屬於哪一個功能的原則和工程決定</span></td><td class="c-pg"><span class="none">—</span></td><td class="c-stage"><span class="none">—</span></td>${['ask', 'ok'].map(k => { const n = ORPH.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>` : '';
const orphDialog = ORPH.length ? `<template id="dlg-_sys" data-head="整套系統（_sys）"><h2 class="ds">整套系統</h2>
${dSec('不屬於哪一個功能的', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-st"><col class="c-kind"><col><col class="c-ans2"></colgroup><thead><tr><th>編號</th><th class="c-stc">狀態</th><th>種類</th><th>內容</th><th></th></tr></thead><tbody>${ORPH.slice().sort((a, b) => Number(a.no) - Number(b.no)).map(x => `<tr data-open="${esc(x.code)}" data-code="${esc(x.code)}"><td class="c-no">${esc(x.no)}</td><td class="c-stc"><span class="qst st-${x.state}">${STATE[x.state]}</span></td><td class="c-kind">${x.kind}</td><td>${esc(x.text)}</td><td class="c-ops">${askRow(x)}</td></tr>`).join('')}</tbody></table>`)}
</template>` : '';
// 排法跟系統總覽一樣（ST 的順序：模組、資料）；模組、資料各是一欄，每一列都寫（不用分段列）
const iRows = ST.map(st => fnRow(st)).join('\n') + '\n' + orphRow;
// 有 system.intents（意圖收斂 v1.3 起）就一件一列：誰｜工作，底下想解決的痛點、明確的產出；沒有就照舊放那一句 purpose
// 意圖三樣在 意圖.md，網頁不放意圖卡（2026-10-21 使用者定）：標題下只留一句這套系統為誰、做什麼、交出什麼；一定不能錯是規則上的標記；先不做只在 意圖.md（給 AI 收新需求時對照），網頁不列（2026-10-23 使用者定）
const stageKeys = ['no', 'ok', 'hold', 'ui', 'btn', 'todo', 'noback'].filter(k => ST.some(st => fnStageKey(st) === k));
const inferView = `<section class="view fill" data-view="infer" data-title="功能">
${SYS.purpose ? `<p class="ilead">${esc(SYS.purpose)}</p>` : ''}
<div class="card qcard" data-ver="${esc(LIVE ? LIVE.name : '')}" data-sys="${esc(J.system.name)}">
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>${MODS.length > 1 ? selBox('q-mod', '模組', [['', '全部'], ...MODS.filter(m => ST.some(st => modOf(featureData(st)) === m)).map(m => [m.id, m.name])]) : ''}${selBox('q-data', '資料', [['', '全部'], ...stDatas.map(d => [d.id, d.name])])}${selBox('q-role', '誰', [['', '全部'], ...stRoles.map(r => [r, roleName(r)])])}${selBox('q-stage', '驗收', [['', '全部'], ...stageKeys.map(k => [k, CHK[k]])])}</div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no" style="width:${colW(['編號', ...ST.map(st => st.n)])}">${MODS.length ? `<col class="c-mod" style="width:${colW(['模組', '整套系統', ...MODS.map(m => m.name)])}">` : ''}<col class="c-dat" style="width:${colW(['資料', ...ST.map(fdName)])}"><col class="c-fn2" style="width:${colW(['功能', '整套系統', ...ST.map(st => st.name || '')])}"><col class="c-st" style="width:100px"><col class="c-role" style="width:${colW(['誰', ...ST.map(st => roleName(st.role))])}"><col class="c-say"><col class="c-pg" style="width:180px"><col class="c-stage"><col class="c-num"><col class="c-num"></colgroup>
<thead><tr><th>編號</th>${modTh()}<th>資料</th><th>功能</th><th class="c-stc">狀態</th><th>誰</th><th>做什麼</th><th>頁面</th><th>驗收</th><th class="c">${STATE.ask}</th><th class="c">${STATE.ok}</th></tr></thead>
<tbody>${iRows}
<tr class="qempty" hidden><td colspan="${MODS.length ? 11 : 10}">找不到符合的。</td></tr></tbody></table></div>
</div>
</section>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><div class="dlgh"><h2 id="dlgt"></h2><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="dlgb" id="dlgb"></div></div></div></div>
<div class="dlg dlg2" id="dlg2" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt2"><div class="dlgh"><h2 id="dlgt2"></h2><button type="button" class="dlgx" id="dlgx2" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc2"></div><div class="dlgf"><div class="dlgb" id="dlgb2"></div></div></div></div>
${INF.filter(r => r.kind !== '功能').map(iDialog).join('\n')}
${ST.map(fnDialog).join('\n')}
${orphDialog}
`;
