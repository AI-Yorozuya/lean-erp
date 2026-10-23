'use strict';
// 進度面板（2026-10-12 使用者定）：一個面板＝標題、幾／幾的大數字、進度條、圖例。
//   推論：幾項是人決定的（兩種狀態各幾項）。驗收：功能幾條已驗收（待驗收、只有頁面、尚無頁面、先不上各幾條）。兩個面板並排放在進度頁最上面；總數只在這裡，功能頁只放每條功能自己的數字
const pgPanel = (title, big, total, unit, parts) => { const sum = parts.reduce((s, p) => s + p.n, 0) || 1;
  return `<div class="pg"><div class="pgh"><span class="pgt">${title}</span><span class="pgn"><b>${big}</b><span class="pgs">/ ${total} ${unit}</span></span><span class="pgp">${Math.round(big / (total || 1) * 100)}%</span></div>
<div class="pbar">${parts.filter(p => p.n).map(p => `<i class="pseg pseg-${p.k}" style="width:${(p.n / sum * 100).toFixed(1)}%" title="${p.l} ${p.n}"></i>`).join('')}</div>
<div class="pgleg">${parts.filter(p => p.n || p.keep).map(p => `<span class="pgi${p.n ? '' : ' dim'}"><i class="pdot pseg-${p.k}"></i>${p.l}<b>${p.n}</b></span>`).join('')}</div></div>`; };
const PG_CHECK = (() => { const ok = ST.filter(st => !st.hold && chkOf(st).k === 'ok').length, ui = UNVER.filter(st => chkOf(st).show === 'ui').length, btn = UNVER.filter(st => chkOf(st).show === 'btn').length, todo = UNVER.filter(st => chkOf(st).show === 'todo').length, nb = UNVER.filter(st => chkOf(st).show === 'noback').length;
  return pgPanel('驗收', ok, ST.length, '條功能已驗收', [{ k: 'ok', l: '已驗收', n: ok, keep: true }, { k: 'need', l: '待驗收', n: UNVER.length - ui - btn - todo - nb, keep: true }, { k: 'ui', l: STAGE.ui, n: ui }, { k: 'btn', l: STAGE.btn, n: btn }, { k: 'todo', l: STAGE.todo, n: todo }, { k: 'noback', l: STAGE.noback, n: nb }, { k: 'hold', l: '先不上', n: HOLDS.length }]); })();
const PG_INFER = pgPanel('推論', CERT.ok, CERT.ask + CERT.ok, '項是人決定的', [{ k: 'okc', l: STATE.ok, n: CERT.ok, keep: true }, { k: 'ask', l: STATE.ask, n: CERT.ask, keep: true }]).replace(/<\/div>$/, `<p class="pgnote">算的是${MODS.length ? '模組、' : ''}功能、按鈕、業務邏輯、權限、工程做法、數值；資料、欄位、頁跟著功能，不另外算</p></div>`);
const pgCard = panel => `<article class="card ovbox pgcard"><div class="pgone">${panel}</div></article>`;
// 案例驗的那一條，寫成人看得懂的一句：功能寫「資料：功能名」、規則寫那一句、按鈕寫「頁：按「…」」
const itemLabel = id => { const st = byId(J.features, id); if (st) return `功能 ${st.n}〈${fnLabel(st)}〉`; const p = byId(J.principles, id); if (p) return p.text;
  for (const pg of J.pages) for (const a of (pg.actions || [])) if (typeof a === 'object' && a.id === id) return `${pg.name}：按「${a.label}」`; return id; };
const verLink = id => INF.some(r => r.code === id && r.kind !== '功能') ? `<a class="lnk" href="#" data-open="${esc(id)}">${esc(itemLabel(id))}</a>` : esc(itemLabel(id));
const stepVer = s => (s.verifies || []).map(verLink).join('、');
const caseHtml = (c, k) => { const pg = pageById(c.page), lst = caseVia(pg), go = lst || pg;
  return `<li class="case"><div class="caseh"><span class="caseno">${k + 1}</span><b>${esc(c.title)}</b><span class="crev">${tOf(c)}</span></div>
<dl class="idl"><dt>用誰的帳號</dt><dd>${esc(verifier(byId(J.features, c.feature)))}</dd><dt>去哪一頁</dt><dd>${esc(pg.name)}${lst ? `（從${esc(lst.name)}點進去）` : ''}${openLink(go) ? `　${openLink(go, '打開')}` : ''}</dd><dt>先準備</dt><dd>${esc(c.given)}</dd></dl>
<table class="csteps"><colgroup><col class="c-sno"><col class="c-sdo"><col class="c-ssee"><col></colgroup><thead><tr><th></th><th>做什麼</th><th>應該看到</th><th>驗的是</th></tr></thead><tbody>${c.steps.map((s, i) => `<tr><td class="c-no">${i + 1}</td><td>${esc(s.do)}</td><td>${esc(s.see)}</td><td>${stepVer(s) || '<span class="dim2">這條功能</span>'}</td></tr>`).join('')}</tbody></table></li>`; };
// 改了什麼分兩張表（使用者 2026-10-12 定）：
//   功能上的改動：已驗收、又被改到的功能（原本會過、現在可能不會過）。照改動列，同一句只寫一次，後面條列要重走的驗收案例和影響的頁面。
//     比的起點是人驗收那時（驗收紀錄），不是上一版。只動到待驗收的功能的不列：它們本來就在「還要驗 N 條」裡。
//     要重走哪幾則：改的是某條規則，就是有驗那條規則的案例；某一頁的按鈕、誰能用，就是在那一頁或驗那一頁按鈕的案例；都沒有，就是那條功能的全部案例
//   畫面上的改動：照頁列，告訴人哪些畫面要去重看一下（頁的程式改了、頁用的共用元件改了），附「打開」真的系統那一頁。上線之後的、已驗收又改到的都算
//   畫面的改動照樣讓功能變回待驗收（共用元件除外）：前端程式裡也有邏輯，產生器分不出改的是長相還是邏輯
//   頁面怎麼算：改的是某一頁的按鈕、誰能用就是那一頁；某種資料的欄位、規則、數值就是受影響功能裡顯示那種資料的頁；其他的是受影響功能的列表頁、詳細頁、報表頁
const CHG_ORD = ['功能的說法改了', '多了', '少了', '不再', '新的', '拿掉', /^(業務邏輯|權限|工程做法)改了/, '數值', '後端改了'];
const chgRank = s => { const i = CHG_ORD.findIndex(p => p instanceof RegExp ? p.test(s) : s.startsWith(p)); return i < 0 ? 0.5 : i; };
const stPgs = st => featurePages(st), stMain = st => featurePages(st).filter(p => p.kind !== 'widget');
const pgsOfData = (st, did) => { const ps = stPgs(st).filter(p => p.data === did); return ps.length ? ps : stMain(st); };
const dataOfItem = it => { const from = R => it.pre === '規則' ? ((R.principles || []).find(p => p.id === it.id) || {}).data : ((R.numbers || []).find(x => x.id === it.id) || {}).data; return from(J) || (BASEP ? from(BASEP.json) : null); };
const pagesOfItem = (it, st) => { if (it.pre === '頁') return [pageById(it.id)].filter(Boolean);
  if (it.pre === '欄位' || it.pre === '資料') return pgsOfData(st, it.id.split('.')[0]);
  if (it.pre === '規則' || it.pre === '數值') { const d = dataOfItem(it); return d ? pgsOfData(st, d) : stMain(st); }
  return stMain(st); };
const casesFor = (it, st) => { const cs = casesOf(st), pg = it.pre === '頁' ? pageById(it.id) : null, ver = (c, f) => c.steps.some(s => (s.verifies || []).some(f));
  const hit = it.pre === '規則' ? cs.filter(c => ver(c, v => v === it.id)) : pg ? cs.filter(c => c.page === pg.id || ver(c, v => (pg.actions || []).some(a => typeof a === 'object' && a.id === v))) : it.pre === '畫面' ? cs.filter(c => pagesOfItem(it, st).some(p => p.id === c.page)) : [];
  return hit.length ? hit : cs; };
const CHG = (() => { const m = new Map(), add = (s, cs, pgs) => { if (!m.has(s)) m.set(s, { cs: new Set(), pgs: new Set() }); const x = m.get(s); cs.forEach(c => x.cs.add(c)); pgs.forEach(p => x.pgs.add(p)); };
  // 畫面改了也列（2026-10-21：畫面改了一樣變回待驗收，這裡就要說重走哪幾則），重走在那幾頁上的案例
  REDO.forEach(st => { diffItems(REC[st.id].parts, NOWP.S[st.id]).forEach(it => add(it.s, casesFor(it, st), pagesOfItem(it, st)));
    caseDiff(st, REC[st.id]).forEach(x => add(x.s, [x.c].filter(Boolean), x.c ? [pageById(x.c.page)].filter(Boolean) : [])); });
  return [...m.entries()].map(([s, x]) => ({ s, cs: CASES.filter(c => x.cs.has(c)), pgs: J.pages.filter(p => x.pgs.has(p)) })).sort((a, b) => chgRank(a.s) - chgRank(b.s)); })();
const SCR_WHY = (() => { const m = new Map(); SCREENS.forEach(x => x.why.forEach(w => { if (!m.has(w)) m.set(w, []); m.get(w).push(x.p); })); return [...m.entries()].map(([why, pgs]) => ({ why, pgs })).sort((a, b) => (a.why.startsWith('共用') ? 1 : 0) - (b.why.startsWith('共用') ? 1 : 0)); })();
const ulOf = items => items.length ? `<ul class="vul">${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '<span class="none">—</span>';
const chgCases = cs => ulOf(cs.map(c => { const st = byId(J.features, c.feature); return `<a class="ovlk" href="#/ver/${esc(c.feature)}/check">${esc(c.title)}</a><span class="crev">${tOf(c)}</span><span class="dim2">功能 ${st ? st.n : ''}</span>`; }));
const chgPgs = pgs => ulOf(pgs.map(p => `<a class="ovlk" href="#/ver/${esc(p.id)}">${esc(p.name)}</a>`));
const tabCard = o => { const all = o.groups.flatMap(g => g.xs); let n = 0;
  const rows = o.groups.map(g => { const mid = g.m ? g.m.id : '_';
    const head = MODS.length ? `<tr class="mh mod" data-m="${mid}"><td colspan="${o.cols.length}">${g.m ? esc(g.m.name) : '整套系統'}${g.m && g.m.owner ? `<small>負責：${esc(ownerName(g.m))}</small>` : ''}</td></tr>` : '';
    let gk; return head + g.xs.map(x => { let h = ''; if (o.gh) { const gg = o.gh(x); if (gg.key !== gk) { gk = gg.key; h = `<tr class="mh fg" data-m="${mid}" data-g="${esc(gg.key)}"><td colspan="${o.cols.length}">${gg.html}</td></tr>`; } } return h + o.row(x, ++n, mid); }).join(''); }).join('');
  const tabs = MODS.length && all.length ? `<div class="tabs otabs" role="tablist">${[{ id: '', name: '全部', p: o.pill(all) }, ...o.groups.map(g => ({ id: g.m ? g.m.id : '_', name: g.m ? g.m.name : '整套系統', p: o.pill(g.xs) }))].map((t, i) => `<button type="button" role="tab" class="tab${i ? '' : ' on'}" data-om="${t.id}">${esc(t.name)}<span class="pill">${t.p}</span></button>`).join('')}</div>` : '';
  const sums = MODS.length && o.sum ? o.groups.filter(g => g.m).map(g => `<p class="osum" data-sm="${g.m.id}" hidden>${o.sum(g)}</p>`).join('') : '';
  if (o.bare) return `${o.top || ''}${o.notabs ? '' : tabs + sums}${all.length ? `<div class="otw ovscroll"><table class="dtbl"><colgroup>${o.cols.map(c => `<col${c ? ` class="${c}"` : ''}>`).join('')}</colgroup><thead><tr>${o.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="oempty">${o.empty}</p>`}`;
  return `<article class="card ovbox ocard"><h3>${o.h3}</h3>${o.top || ''}${tabs}${sums}${all.length ? `<div class="otw ovscroll"><table class="dtbl"><colgroup>${o.cols.map(c => `<col${c ? ` class="${c}"` : ''}>`).join('')}</colgroup><thead><tr>${o.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="oempty">${o.empty}</p>`}</article>`; };
// 版本頁（2026-10-15 使用者定）：講的是下一版，不是線上那一版。還沒上線過（v0），全部功能都在 v1 裡；上線之後是改過的、新的、先不上的
//   一條功能一列：驗收了沒有（還沒接好後端的寫尚無頁面或只有頁面）、上線之後改了什麼、驗收案例幾則（附複製）
const NEXT = ST.filter(st => !LIVE || st.hold || sinceLive(st).length || chkOf(st).k !== 'ok');
const nextStage = st => { const c = chkOf(st); if (st.hold) return `<span class="ovst ovst-hold" title="${esc(st.hold)}">先不上</span>`;
  if (!c.built) return `<span class="ovst ovst-${c.show}" title="${esc(stuckPages(st))}">${STAGE[c.show]}</span>`; if (c.k === 'ok') return `<span class="ovst ovst-ok">${esc(mdOf(c.date))} 已驗收</span>`;
  return `<span class="ovst ovst-no"${c.since.length ? ` title="${esc('驗收之後改了：' + c.since.join('；'))}"` : ''}>待驗收</span>`; };
const verTitle = v => v.title && v.title !== v.name ? `<span>${esc(v.title.startsWith(v.name + ' ') ? v.title.slice(v.name.length).trim() : v.title)}</span>` : '';
const liveLine = LIVE_ONLINE ? `線上：<b>${esc(LIVE.name)}</b>${verTitle(LIVE)}<small>${esc(LIVE.date)} 上線</small>` : LIVE ? `已定版本 <b>${esc(LIVE.name)}</b>${verTitle(LIVE)}<small>${esc(LIVE.date)} 定版本，還沒上線</small>　線上：<b>${ONLINE ? esc(ONLINE.name) : 'v0'}</b>` : '線上：<b>v0</b>';
// 頂上一行只放線上是哪一版和複製鈕；還差幾條看上面的面板和下面的表，不另外寫一句（2026-10-15 使用者定）
const verTop = `<div class="vtop"><p class="vline">${liveLine}</p>${UNVER.some(st => casesOf(st).length) ? `<button type="button" class="ib vcopy" data-copy="${esc(VERIFY_TEXT)}">複製待驗收的驗收案例</button>` : ''}</div>`;
// v1（還沒上線過）全部功能都在裡面，逐條列就跟功能頁一樣：只放各模組的驗收進度，一塊一列（2026-10-15 使用者定）。上線之後才逐條列這一版要上的功能
const fnList = sts => sts.map(st => `<a class="ovlk" href="#/ver/${esc(st.id)}/check"${st.hold ? ` title="${esc(st.hold)}"` : ''}>功能 ${st.n}〈${esc(fnLabel(st))}〉</a>`).join('、');
const byShow = (xs, k) => xs.filter(st => chkOf(st).show === k);
const firstCard = !MODS.length ? (() => { const ui = byShow(ST, 'ui'), btn = byShow(ST, 'btn'), todo = byShow(ST, 'todo'), nb = byShow(ST, 'noback'), line = (l, xs) => xs.length ? `<p><b>${l}</b>${fnList(xs)}</p>` : '';
  return `<article class="card ovbox"><h3>下一版 ${NEXT_V}<small>${ST.length} 條功能</small></h3>${verTop}${ui.length || btn.length || todo.length || nb.length || HOLDS.length ? `<div class="vnotes">${line(STAGE.todo, todo)}${line(STAGE.ui, ui)}${line(STAGE.btn, btn)}${line(STAGE.noback, nb)}${line('先不上', HOLDS)}</div>` : ''}</article>`; })() : (() => { const gs = modGroups(ST, st => modOf(featureData(st)));
  // 欄：待驗收一定有；只有頁面、尚無頁面、尚無後端、先不上整欄都是 0 就不出
  const cols = [['no', '待驗收'], ['ui', STAGE.ui], ['btn', STAGE.btn], ['todo', STAGE.todo], ['noback', STAGE.noback], ['hold', '先不上']].filter(([k], i) => !i || byShow(ST, k).length);
  const rows = gs.map(g => { const ok = okOf(g.xs);
    return `<tr><td class="key">${g.m ? esc(g.m.name) : '整套系統'}</td><td>${g.m ? esc(ownerName(g.m)) || '<span class="none">—</span>' : '<span class="none">—</span>'}</td><td><span class="mprog"><span class="mpbar"><i style="width:${(ok / (g.xs.length || 1) * 100).toFixed(1)}%"></i></span><b>${ok}</b> / ${g.xs.length}</span></td>${cols.map(([k]) => { const n = byShow(g.xs, k).length; return `<td${n ? '' : ' class="z"'}>${n}</td>`; }).join('')}</tr>`; }).join('');
  return `<article class="card ovbox ocard"><h3>下一版 ${NEXT_V}<small>${ST.length} 條功能</small></h3>${verTop}<div class="otw ovscroll"><table class="dtbl vfirst"><colgroup><col class="c-vmod"><col class="c-vown"><col class="c-vok">${cols.map(() => '<col>').join('')}</colgroup><thead><tr><th>模組</th><th>負責</th><th>已驗收</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></article>`; })();
const verCard = !LIVE ? firstCard : tabCard({ h3: `下一版 ${NEXT_V}<small>${NEXT.length} 條功能</small>`,
  top: verTop,
  groups: modGroups(NEXT, st => modOf(featureData(st))), pill: xs => `${okOf(xs)} / ${xs.length}`,
  sum: g => { const sts = ST.filter(st => modOf(featureData(st)) === g.m); return `<span>負責：<b>${esc(ownerName(g.m)) || '—'}</b></span><span>下一版 <b>${g.xs.length}</b> 條功能</span><span>已驗收 <b>${okOf(g.xs)}</b> 條</span>${LIVE ? `<span>這一塊共 <b>${sts.length}</b> 條</span>` : ''}`; },
  cols: ['c-no', '', 'c-vwho', 'c-vst', ...(LIVE ? ['c-vchg'] : []), 'c-vcs'], head: ['#', '功能', '誰', '驗收', ...(LIVE ? ['上線之後改了什麼'] : []), '驗收案例'],
  row: (st, n, mid) => { const cs = casesOf(st);
    return `<tr data-m="${mid}"><td class="dim2">${st.n}</td><td><a class="ovlk" href="#/ver/${esc(st.id)}/check">${esc(fnLabel(st))}</a></td><td>${esc(roleName(st.role))}</td><td>${nextStage(st)}</td>${LIVE ? `<td>${esc(sinceLive(st).join('；')) || '<span class="none">—</span>'}</td>` : ''}<td class="c-ops">${cs.length ? `<span class="dim2">${cs.length} 則</span><button type="button" class="ib" data-copy="${esc(fnCasesText(st))}">複製</button>` : '<span class="none">還沒有</span>'}</td></tr>`; },
  empty: '上線之後還沒改過' });
// 功能上的改動、畫面上的改動：上線前要重走、重看的，有才出現
const chgCard = CHG.length ? `<article class="card ovbox"><h3>功能上的改動<small>已驗收又改到的，上線前重走</small></h3><div class="ovbody"><div class="vtw"><table class="dtbl vchg"><colgroup><col class="c-vwhat"><col><col class="c-vpg"></colgroup><thead><tr><th>改了什麼</th><th>要重走的驗收案例</th><th>影響的頁面</th></tr></thead><tbody>${CHG.map(x => `<tr><td>${esc(x.s)}</td><td>${chgCases(x.cs)}</td><td>${chgPgs(x.pgs)}</td></tr>`).join('')}</tbody></table></div></div></article>` : '';
const scrCard = SCR_WHY.length ? `<article class="card ovbox"><h3>畫面上的改動<small>上線前重看</small></h3><div class="ovbody"><div class="vtw"><table class="dtbl vchg"><colgroup><col><col class="c-vsc"></colgroup><thead><tr><th>改了什麼</th><th>要重看的頁面</th></tr></thead><tbody>${SCR_WHY.map(x => `<tr><td>${esc(x.why)}</td><td>${ulOf(x.pgs.map(p => `<a class="ovlk" href="#/ver/${esc(p.id)}">${esc(p.name)}</a>${openLink(p, '打開') ? `　${openLink(p, '打開')}` : ''}`))}</td></tr>`).join('')}</tbody></table></div></div></article>` : '';
