'use strict';
// ── 推論管理：照功能分段的一張表。推論是東西身上的標記：一列一樣東西（功能、資料、欄位、頁、動作、權限、業務邏輯、工程做法、數值），
//    功能那一列是段落頭（句子、頁面、做出來了沒、錯誤／正確一次翻整個功能）。表上只有概念：編號、狀態、種類、一句話、在哪、回答鈕；細節在對話框。
//    網頁是靜態的，回答不改 json：先收進「你的回答」，一次複製給 AI ──
const iHead = r => `${r.kind}${r.no ? ' ' + r.no : ''}：${r.text}（${r.code}）`;
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
// 細節隨時問：一項的對話框底下一顆問 AI（段落不再各有一顆）
// 一項的例子＝驗它的那幾步（案例的先準備、做什麼、應該看到），不另外存；人看例子比看規則準
const exStepsOf = code => CASES.flatMap(c => (c.steps || []).map((s, i) => ({ c, s, i })).filter(x => (x.s.verifies || []).includes(code)));
const exHtml = code => { const xs = exStepsOf(code); return xs.length ? `<ol class="exl">${xs.map(({ c, s, i }) => `<li><dl class="idl"><dt>情況</dt><dd>${esc(c.given)}</dd><dt>做什麼</dt><dd>${esc(s.do)}</dd><dt>應該看到</dt><dd>${esc(s.see)}</dd></dl><small class="dim2"><a class="ovlk" href="#/mod/${esc(c.feature)}/check">案例〈${esc(c.title)}〉第 ${i + 1} 步</a></small></li>`).join('')}</ol>` : ''; };
const fnHead = st => `功能 ${st.n}：${featureText(st)}（${st.id}）`;
// 問 AI：複製這一項，人貼到對話裡、接著寫想問或想改的（AI 判斷是問題還是決定）
const askOf = r => `關於${r.kind}：${r.text}（${r.code}）`;
const askRow = r => `<button type="button" class="ib" data-copy="${esc(askOf(r))}">複製問 AI</button>`;
const ainfTool = AINF.length ? `<div class="qtool dtool">${selBox('d-data', '資料', [['', '全部'], ...DATA_ORDER.filter(d => AINF.some(r => r.d === d)).map(d => [d.id, d.name])])}${selBox('d-fn', '功能', [['', '全部'], ...ST.filter(st => AINF.some(r => r.st === st)).map(st => [st.id, featureShort(st)])])}${selBox('d-kind', '種類', [['', '全部'], ...KIND_ORD.filter(k => AINF.some(r => r.kind === k)).map(k => [k, k])])}</div>` : '';
const ainfCard = tabCard({ bare: true, notabs: true, h3: `AI 推論的<small>${AINF.length} 項</small>`, groups: modGroups(AINF, infMod), pill: xs => xs.length,
  top: ainfTool + (AINF.length ? `<p class="onote">還沒有人決定、照 AI 推論的在做的每一項，照功能收在一起。一條功能裡影響大、AI 沒依據的在前（共 ${ASKS.length} 項），做那條功能前 AI 會先問；字淡的看過說對就好（工程做法是 AI 定的）。想改哪一項，按「複製問 AI」貼到對話裡，後面寫要怎麼做。</p><p class="oempty dempty" hidden>沒有符合的</p>` : ''),
  cols: ['c-no', 'c-kind', '', 'c-alt', 'c-ask', 'c-ocp'], head: ['#', '種類', 'AI 的推論', '另一個做法', '問誰', ''],
  gh: r => r.kind === '模組' ? { key: `mod:${r.code}`, html: '這一塊怎麼分' } : ({ key: r.st ? r.st.id : '', html: r.st ? `<a class="lnk" href="#/infer/${esc(r.st.id)}">${esc(featureShort(r.st))}</a><small>${AINF.filter(x => x.st === r.st).length} 項</small>` : `整套系統<small>${AINF.filter(x => !x.st && x.kind !== '模組').length} 項</small>` }),
  row: (r, n, mid) => `<tr class="orow${askQ(r) ? '' : ' orest'}" data-m="${mid}" data-d="${r.d ? esc(r.d.id) : ''}" data-f="${r.st ? esc(r.st.id) : ''}" data-k="${esc(r.kind)}"><td class="dim2">${n}</td><td class="c-kind">${esc(r.kind)}</td><td>${esc(r.text)}</td><td>${r.alt && (r.alt.text || r.alt.effect) ? `${esc(r.alt.text || '')}${r.alt.effect ? `<small class="ofor">選它會：${esc(r.alt.effect)}</small>` : ''}` : '<span class="none">—</span>'}</td><td>${esc(askWhoOf(r))}</td><td class="c-ops">${askRow(r)}</td></tr>`,
  empty: '都是人決定的' });
// 決策頁一張卡（2026-10-21 使用者：算好高度用內部捲軸；不要兩層頁籤，切換放在頁籤右邊）：
//   一排模組頁籤（分了模組才有），右邊切換「待決定／AI 推論的」；切換時頁籤上的數字跟著換。表用剩下的高度、在卡裡捲、表頭固定。開頁停在有東西的那一種
const DSECS = [{ t: '待決定', xs: OPEN, mOf: openMod, html: openCard }, { t: 'AI 推論的', xs: AINF, mOf: infMod, html: ainfCard }];
const dDef = OPEN.length ? 0 : 1;
const decCard = (() => { const noMod = DSECS.some(sc => sc.xs.some(x => !sc.mOf(x))), mids = MODS.length ? [{ id: '', name: '全部' }, ...MODS.map(m => ({ id: m.id, name: m.name })), ...(noMod ? [{ id: '_', name: '整套系統' }] : [])] : [];
  const cnt = (sc, id) => !id ? sc.xs.length : sc.xs.filter(x => { const m = sc.mOf(x); return id === '_' ? !m : m && m.id === id; }).length;
  const tabs = mids.map((t, i) => `<button type="button" role="tab" class="tab${i ? '' : ' on'}" data-om="${t.id}">${esc(t.name)}<span class="pill" data-p0="${cnt(DSECS[0], t.id)}" data-p1="${cnt(DSECS[1], t.id)}">${cnt(DSECS[dDef], t.id)}</span></button>`).join('');
  const seg = `<div class="fseg" role="group" aria-label="看哪一種">${DSECS.map((sc, i) => `<button type="button" class="${i === dDef ? 'on' : ''}" data-dsec="${i}">${sc.t} ${sc.xs.length}</button>`).join('')}</div>`;
  const sums = MODS.length ? MODS.map(m => `<p class="osum" data-sm="${m.id}" hidden>${openSum({ m, xs: OPEN.filter(x => openMod(x) === m) })}</p>`).join('') : '';
  return `<article class="card ovbox ocard dcard"><div class="tabs otabs dcbar" role="tablist"><div class="dcmods">${tabs}</div><div class="fright">${seg}</div></div>${sums}${DSECS.map((sc, i) => `<div class="dpane" data-dspane="${i}"${i === dDef ? '' : ' hidden'}>${sc.html}</div>`).join('')}</article>`; })();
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
${(J.system.out || []).length ? `<article class="card ovbox"><details class="idet"><summary>先不做 ${J.system.out.length} 項</summary><ul class="olist">${J.system.out.map(o => `<li>${esc(o.text)}${o.why ? `<small>${esc(o.why)}</small>` : ''}</li>`).join('')}</ul></details></article>` : ''}
</section>
`;
// 一項的對話框：功能、在哪、影響、測試；例子、原因、另一個做法、來龍去脈、對到的觀念、演變，各能問 AI。鈕在底下
const iDialog = r => { const o = r.obj, st = r.st, head = iHead(r), basis = Array.isArray(o.basis) ? o.basis : o.basis ? [o.basis] : [], dec = o.mark === 'dec' && o.decided ? o.decided : null;
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(head)}">
<h2 class="ds">${esc(r.text)}</h2>
<dl class="dmeta"><dt>狀態</dt><dd><span class="qst st-${r.state}">${STATE[r.state]}</span>${r.origin ? `<small class="dim2">${r.origin === 'dec' && o.decided && o.decided.who ? esc(whoName(o.decided.who)) + '決定的' : ORIGIN[r.origin]}</small>` : ''}${r.defer ? '<small class="dim2">先不決定</small>' : ''}</dd><dt>種類</dt><dd>${r.kind}${r.name ? `：${esc(r.name)}` : ''}</dd>${st ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a><small class="dim2">${esc(featureText(st))}</small></dd>` : ''}${['業務邏輯', '工程做法', '權限', '頁面動作'].includes(r.kind) ? `<dt>測試</dt><dd>${r.guard ? `<code>${esc(r.guard)}</code>` : '<span class="none">還沒有</span>'}</dd>` : ''}</dl>
${dSec('例子', exHtml(r.code))}
${basis.length ? dSec('根據', `<ul class="dlist">${basis.map(q => `<li>${/^(原型|畫面)[：:]/.test(q) ? esc(q) : `「${esc(q)}」`}</li>`).join('')}</ul>`) : ''}
${dec ? dSec('決定', `<dl class="idl"><dt>誰定的</dt><dd>${esc(whoName(dec.who))}</dd><dt>哪天</dt><dd>${esc(dec.date || '')}</dd><dt>理由</dt><dd>${esc(dec.reason || '')}</dd></dl>`) : ''}
${r.num ? dSec('要定什麼', `<p>${esc(r.text)}</p>`) : !basis.length && !dec && o.reason ? dSec('AI 的理由', `<p>${esc(o.reason)}</p>`) : ''}
${r.alt && (r.alt.text || r.alt.effect) ? dSec(dec ? '沒選的做法' : '另一個做法', `<p>${esc(r.alt.text || '')}</p>${r.alt.effect ? `<p class="dim">選它會怎樣：${esc(r.alt.effect)}</p>` : ''}`) : ''}
${o.kp ? dSec('對到的觀念', `<p>${esc(o.kp)}</p>`) : ''}
</template>
<template id="btn-${esc(r.code)}">${askRow(r)}</template>`; };
// 功能的對話框：頁面、做出來了沒、它路徑上的每一樣東西（點了開那一項）、演變。鈕：錯誤／正確（一次翻整個功能）
// 功能的對話框＝這條功能展開的全部：資料、頁面是好幾條功能共用的，規格是這條功能自己的：業務邏輯、工程做法、權限、驗收案例（2026-10-21 使用者定，跟投影片同一個分法）。
// 按鈕、原則、數值每一列帶狀態；AI 推的那一列有鈕能答、點了開那一項。你講的那一列是人決定的，沒有鈕。資料、欄位、頁不單獨答，跟著功能
const srcChip = '<span class="qst st-ok">' + STATE.ok + '</span>';
// 業務邏輯、權限、工程做法的頁籤多一欄測試（2026-10-13：規則頁拿掉，測試看這裡）
const testTd = r => `<td class="nowrap">${r && r.guard ? `<code>${esc(r.guard)}</code>` : r && !r.num && !OBJ_KINDS.includes(r.kind) ? '<span class="none">還沒有</span>' : ''}</td>`;
const infRow = (r, text, tc, cls) => `<tr${cls ? ` class="${cls}"` : ''} data-open="${esc(r.code)}" data-code="${esc(r.code)}" data-say="${esc(r.text)}"><td><span class="qst st-${r.state}">${STATE[r.state]}</span></td><td>${text}</td>${tc ? testTd(r) : ''}<td class="c-ops">${r.ans ? askRow(r) : ''}</td></tr>`;
const srcRow = (text, say, cls, tc) => `<tr${cls ? ` class="${cls}"` : ''} data-say="${esc(say || '')}"><td>${srcChip}<small class="dim2">${ORIGIN.src}</small></td><td>${text}</td>${tc ? '<td></td>' : ''}<td class="c-ops"></td></tr>`;
const TEST_TABS = ['業務邏輯', '權限', '工程做法'];
const specTbl = (rows, tc) => `<table class="dtbl"><colgroup><col class="c-st"><col>${tc ? '<col class="c-test">' : ''}<col class="c-ans2"></colgroup><thead><tr><th>狀態</th><th>內容</th>${tc ? '<th>測試</th>' : ''}<th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 功能對話框的頁籤：資料、頁面，再來是規格（業務邏輯、工程做法、權限、驗收案例）；數字是那一頁 AI 要問你幾件（資料、欄位、頁不單獨答，不算）。數值放在業務邏輯
const SPEC_TABS = ['業務邏輯', '工程做法', '驗收案例'];
const fnTabItems = (st, own) => ({ '頁面': INF.filter(r => r.st === st && r.kind === '頁面動作'), '業務邏輯': [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean), '工程做法': INF.filter(r => r.st === st && r.kind === '工程做法'), '權限': INF.filter(r => r.kind === '權限' && r.st === st) });
// 這一頁的事問誰：頁面動作問做這個功能的人（功能的 role）；業務邏輯問做這件事的人，最後拍板的人定；權限問拍板的人；數值問寫了 ask 的人；工程做法是 AI 定的
// 頁籤的英文代號：網址帶它就開那一頁（首頁點一列，開那條功能的「驗收」）
const TAB_KEY = { '資料': 'data', '頁面': 'pages', '權限': 'perm', '業務邏輯': 'biz', '工程做法': 'eng', '驗收案例': 'check' };
// 驗收案例頁籤：先不上的寫原因，和這條功能的驗收案例（可以重複用的劇本）
const checkPane = st => { const c = chkOf(st), cs = casesOf(st);
  return `<div class="fcheck">${st.hold ? `<p class="fhold">先不上：${esc(st.hold)}</p>` : ''}
${cs.length ? `<ol class="cases">${cs.map(caseHtml).join('')}</ol>` : '<p class="none">還沒有驗收案例</p>'}</div>`; };
const fnTabs = (st, own, secs) => { const items = fnTabItems(st, own), list = [...secs.filter(([, rows]) => rows.length), ['驗收案例', null]].map(([t, rows]) => [t, rows, (items[t] || []).filter(askQ).length]);
  const def = Math.max(0, list.findIndex(([, , n]) => n > 0)), ck = list.length - 1, sp = list.findIndex(([t]) => SPEC_TABS.includes(t));
  const fcopy = (t, i) => t === '驗收案例' ? (casesOf(st).length ? `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copy="${esc(fnCasesText(st))}"${i === def ? '' : ' hidden'}>複製問 AI</button>` : '') : `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copytab="${i}" data-tab="${esc(t)}"${i === def ? '' : ' hidden'}>複製問 AI</button>`;
  return `<div class="fcard" data-fn="功能 ${st.n}〈${esc(fnLabel(st))}〉"><div class="tabs ftabs" role="tablist">${list.map(([t, , n], i) => `${i === sp ? '<span class="tgrp">規格</span>' : ''}<button type="button" role="tab" class="tab${i === def ? ' on' : ''}" data-ftab="${i}" data-tabkey="${TAB_KEY[t]}">${t}${n ? `<span class="pill">${n}</span>` : ''}</button>`).join('')}<div class="fright"><div class="fseg" role="group" aria-label="顯示哪些"${def === ck ? ' hidden' : ''}><button type="button" data-fshow="all" class="on">全部</button><button type="button" data-fshow="open">只看 AI 推論的</button></div>${list.map(([t], i) => fcopy(t, i)).join('')}</div></div>
${list.map(([t, rows], i) => `<div class="fpane" data-fpane="${i}"${i === def ? '' : ' hidden'}>${rows ? `${specTbl(rows, TEST_TABS.includes(t))}<p class="fdone" hidden>這一頁都是人決定的。</p>` : checkPane(st)}</div>`).join('')}</div>`; };
const fnDialog = st => { const head = fnHead(st), own = INF.find(r => r.code === st.id);
  // 每個頁籤照狀態排：AI 推論的在上，人決定的在下；同一種照原本的順序
  const byState = (x, y) => STATE_ORD[x.state] - STATE_ORD[y.state];
  const infOf = (kind, code) => INF.find(i => i.kind === kind && i.code === code);
  // 資料：這條功能用到的每種資料一列，底下是 AI 替這條功能加的欄位
  const sc = scopeOf(J, st), fields = INF.filter(r => r.kind === '欄位' && r.st === st), dset = new Set([...DATA_ORDER.filter(d => sc.base.has(d.id)), ...fields.map(r => r.d)]);
  const datas = DATA_ORDER.filter(d => dset.has(d)).flatMap(d => { const r = infOf('資料', d.id), txt = `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>`;
    return [r ? infRow(r, txt, false, 'fgrp') : srcRow(txt, `「${d.name}」這種資料`, 'fgrp'), ...fields.filter(x => x.d === d).sort(byState).map(x => infRow(x, esc(x.text), false, 'fsub'))]; });
  // 頁面：這條功能用到的每一頁一列，底下是這條功能自己的按鈕（帶 turns 或 makes 的：按了狀態怎麼轉、產生什麼）
  const pages = featurePages(st).flatMap(p => { const r = infOf('頁', p.id), roles = rs => rs.map(roleName).join('、'), pr = p.roles || dataRoles(dataById(p.data));
    const txt = `<a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a><small class="dim2">${esc(roles(pr))}看得到</small>`;
    const acts = actsOf(p).filter(a => a.id && a.feature === st.id).map(a => ({ a, r: infOf('頁面動作', a.id) })).sort((x, y) => STATE_ORD[x.r ? x.r.state : 'ok'] - STATE_ORD[y.r ? y.r.state : 'ok']).map(({ a, r: ar }) => { const t = `${ar ? esc(ar.text) : esc(a.label)}<small class="dim2">${esc(roles(a.roles || pr))}能按${a.opens ? `・開${esc((pageById(a.opens) || {}).name || a.opens)}` : ''}</small>`; return ar ? infRow(ar, t, false, 'fsub') : srcRow(t, a.label, 'fsub'); });
    return [r ? infRow(r, txt, false, 'fgrp') : srcRow(txt, `「${p.name}」這一頁`, 'fgrp'), ...acts]; });
  const ruleRows = k => INF.filter(r => r.st === st && r.kind === k).sort(byState).map(r => infRow(r, `${esc(r.text)}`, true));
  const ownRow = own ? `<tr data-code="${esc(own.code)}" data-say="要有這個功能"><td><span class="qst st-${own.state}">${STATE[own.state]}</span></td><td>要有這個功能<small class="dim2">${own.why ? esc(own.why) : ''}</small></td>${testTd(null)}<td class="c-ops">${askRow(own)}</td></tr>` : '';
  const bizItems = [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean).sort(byState);
  const biz = bizItems.map(r => r === own ? ownRow : infRow(r, `${esc(r.text)}`, true)), eng = ruleRows('工程做法');
  // 權限：這條功能用到的每種資料一列（誰能用），底下是只給某些角色看的欄位、管這種資料的權限規則（不管掛在哪條功能）。頁、按鈕誰能看能按在頁面頁籤
  const perm = DATA_ORDER.filter(d => sc.base.has(d.id)).flatMap(d => { const r = infOf('資料', d.id), who = dataRoles(d).map(roleName).join('、');
    const txt = `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><small class="dim2">${esc(who)}能用</small>`;
    const fr = (d.fields || []).map(cell).filter(f => f.roles).map(f => { const t = `欄位〈${esc(f.text)}〉只有${esc(f.roles.map(roleName).join('、'))}看得到`, fi = f.id && infOf('欄位', `${d.id}.${f.id}`); return fi ? infRow(fi, t, true, 'fsub') : srcRow(t, `欄位〈${f.text}〉只有${f.roles.map(roleName).join('、')}看得到`, 'fsub', true); });
    const rr = INF.filter(x => x.kind === '權限' && x.obj.data === d.id && sc.rules.includes(x.obj)).sort(byState).map(x => infRow(x, esc(x.text), true, 'fsub'));
    return [r ? infRow(r, txt, true, 'fgrp') : srcRow(txt, `「${d.name}」${who}能用`, 'fgrp', true), ...fr, ...rr]; });
  return `<template id="dlg-${esc(st.id)}" data-head="${esc(head)}">
<h2 class="ds">功能 ${st.n}</h2>
<dl class="dmeta"><dt>功能</dt><dd class="ddrow"><span>${st.name ? `<b>${esc(st.name)}</b>　` : ''}${esc(featureText(st))}</span><button type="button" class="ib" data-copyfn="1">複製問 AI</button></dd><dt>誰做</dt><dd>${esc(roleName(st.role))}</dd>${extsOf(st).length ? `<dt>外部系統</dt><dd>${extsOf(st).map(x => `<b>${esc(x.name)}</b>　${esc(x.does)}<small class="dim2">不通時：${esc(x.down)}</small>`).join('<br>')}</dd>` : ''}</dl>
${fnTabs(st, own, [['資料', datas], ['頁面', pages], ['權限', perm], ['業務邏輯', biz], ['工程做法', eng]])}
</template>
<template id="btn-${esc(st.id)}"></template>`; };
// 功能那一列：編號、狀態（它路徑上東西裡最差的）、功能、做什麼、底下各幾項、頁面、回答（做出來了的有錯誤／正確）
// 功能那一列（2026-10-21 使用者定：表要有該有的欄位、照資料分段、能用下拉分類）：編號、功能（AI 推論要有的標在名字旁；要問幾件不標在列上，右邊「AI 推論的」那欄已經是紅數字，兩個紅數字講同一件事會被問「為啥」）、誰、做什麼、頁面、驗收、底下各幾項
const fnRow = (st, span) => { const rs = INF.filter(r => r.st === st && r.ans), k = fnState(st), d = featureData(st), pgs = featurePages(st).filter(p => p.kind !== 'widget');
  return `<tr class="qi st-${k}${span ? ' gfirst' : ''}" data-d="${esc(d.id)}" data-m="${esc((modOf(d) || {}).id || '')}" data-role="${esc(st.role || '')}" data-stage="${esc(fnStageKey(st))}" data-code="${esc(st.id)}" data-head="${esc(fnHead(st))}" data-q="${esc([st.n, st.name || '', featureText(st), st.id, ...rs.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}">
<td class="c-no">${st.n}</td><td class="c-fn2"><b>${esc(st.name || '')}</b>${st.mark === 'ai' ? `<span class="qst st-ai fnai">${STATE.ask}</span>` : ''}</td><td class="c-role">${esc(roleName(st.role))}</td><td class="c-say"><span class="qt" title="${esc(featureText(st))}">${esc(featureText(st))}</span></td><td class="c-pg"${pgs.length ? ` title="${esc(pgs.map(p => p.name).join('、'))}"` : ''}>${pgs.length ? esc(pgs.map(p => p.name).join('、')) : '<span class="none">—</span>'}</td><td class="c-stage">${stageTag(st)}</td>${['ask', 'ok'].map(k => { const n = rs.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>`; };
const ORPH = INF.filter(r => !r.st);
const orphState = ORPH.some(r => r.state === 'ask') ? 'ask' : 'ok';
const orphRow = ORPH.length ? `<tr class="qi gfirst st-${orphState}" data-d="_sys" data-code="_sys" data-head="整套系統（_sys）" data-q="${esc(['整套系統', ...ORPH.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}"><td class="c-no">—</td><td class="c-fn2"><b>整套系統</b></td><td class="c-role"><span class="none">—</span></td><td class="c-say"><span class="qt">不屬於哪一個功能的原則和工程決定</span></td><td class="c-pg"><span class="none">—</span></td><td class="c-stage"><span class="none">—</span></td>${['ask', 'ok'].map(k => { const n = ORPH.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>` : '';
const orphDialog = ORPH.length ? `<template id="dlg-_sys" data-head="整套系統（_sys）"><h2 class="ds">整套系統</h2>
${dSec('不屬於哪一個功能的', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-st"><col class="c-kind"><col><col class="c-ans2"></colgroup><thead><tr><th>編號</th><th>狀態</th><th>種類</th><th>內容</th><th></th></tr></thead><tbody>${ORPH.slice().sort((a, b) => Number(a.no) - Number(b.no)).map(x => `<tr data-open="${esc(x.code)}" data-code="${esc(x.code)}"><td class="c-no">${esc(x.no)}</td><td><span class="qst st-${x.state}">${STATE[x.state]}</span></td><td class="c-kind">${x.kind}</td><td>${esc(x.text)}</td><td class="c-ops">${askRow(x)}</td></tr>`).join('')}</tbody></table>`)}
</template>` : '';
// 排法跟系統總覽一樣（ST 的順序）：分了模組先一列模組標題，再照資料分段，一段一列標題（資料名、主要資料／被選來用的、幾條）
const iRows = ST.map((st, i) => { const d = featureData(st), m = MODS.length ? modOf(d) : null;
  const mr = m && (!i || modOf(featureData(ST[i - 1])) !== m) ? `<tr class="qmod" data-m="${esc(m.id)}"><td colspan="8">${esc(m.name)}${m.owner ? `<small>負責：${esc(ownerName(m))}</small>` : ''}</td></tr>` : '';
  const first = !i || featureData(ST[i - 1]) !== d; let n = 0; if (first) while (ST[i + n] && featureData(ST[i + n]) === d) n++;
  const dr = first ? `<tr class="qdat" data-d="${esc(d.id)}" data-m="${esc(m ? m.id : '')}"><td colspan="8"><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><small>${esc(DCLASS_NAME[DCLASS[d.id]] || '從屬')}　${n} 條</small></td></tr>` : '';
  return mr + dr + fnRow(st, first ? n : 0); }).join('\n') + '\n' + orphRow;
//   那一句永遠看得到；一定不能錯、先不做收在底下，項目多（大系統）就先收起來，點開在卡片裡捲，不擠掉功能表
// 有 system.intents（意圖收斂 v1.3 起）就一件一列：誰｜工作，底下想解決的痛點、明確的產出；沒有就照舊放那一句 purpose
// 意圖三樣在 意圖.md，網頁不放意圖卡（2026-10-21 使用者定）：標題下只留一句這套系統為誰、做什麼、交出什麼；一定不能錯是規則上的標記，先不做在決策頁
const stageKeys = ['no', 'ok', 'hold', 'ui', 'btn', 'todo', 'noback'].filter(k => ST.some(st => fnStageKey(st) === k));
const inferView = `<section class="view fill" data-view="infer" data-title="功能">
${SYS.purpose ? `<p class="ilead">${esc(SYS.purpose)}</p>` : ''}
<div class="card qcard" data-ver="${esc(LIVE ? LIVE.name : '')}" data-sys="${esc(J.system.name)}">
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>${selBox('q-data', '資料', [['', '全部'], ...stDatas.map(d => [d.id, d.name])])}${selBox('q-role', '誰', [['', '全部'], ...stRoles.map(r => [r, roleName(r)])])}${selBox('q-stage', '驗收', [['', '全部'], ...stageKeys.map(k => [k, CHK[k]])])}</div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no"><col class="c-fn2"><col class="c-role"><col class="c-say"><col class="c-pg"><col class="c-stage"><col class="c-num"><col class="c-num"></colgroup>
<thead><tr><th>編號</th><th>功能</th><th>誰</th><th>做什麼</th><th>頁面</th><th>驗收</th><th class="c">${STATE.ask}</th><th class="c">${STATE.ok}</th></tr></thead>
<tbody>${iRows}
<tr class="qempty" hidden><td colspan="8">找不到符合的。</td></tr></tbody></table></div>
</div>
</section>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><div class="dlgh"><h2 id="dlgt"></h2><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="dlgb" id="dlgb"></div></div></div></div>
<div class="dlg dlg2" id="dlg2" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt2"><div class="dlgh"><h2 id="dlgt2"></h2><button type="button" class="dlgx" id="dlgx2" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc2"></div><div class="dlgf"><div class="dlgb" id="dlgb2"></div></div></div></div>
${INF.filter(r => r.kind !== '功能').map(iDialog).join('\n')}
${ST.map(fnDialog).join('\n')}
${orphDialog}
`;
