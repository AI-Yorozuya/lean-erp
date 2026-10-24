'use strict';
if (OPT.map || OPT.feature) {
  const L = [], put = (...xs) => L.push(...xs);
  const cnt = xs => xs.length;

  const sName = (d, id) => { const o = d ? statesOf(d).find(o => o.id === id) : null; return o ? o.text : (id || ''); };
  const userOf = id => byId(J.roles, id) ? roleName(id) : id;
  if (OPT.map) { console.log(mapLines().join('\n')); process.exit(0); }
  const bad = OPT.feature.filter(q => !stOf(q)); if (!OPT.feature.length || bad.length) { console.error(`找不到這條功能：${bad.join('、') || '（沒給）'}。功能 id 或編號，跑 --map 看全部`); process.exit(1); }
  OPT.feature.map(stOf).forEach((st, k) => { if (k) put('', '---', '');
    const c = chkOf(st), m = modOf(featureData(st)), pgs = featurePages(st);
    put(`# 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}`);
    put(`誰：${roleName(st.role)} ${st.role}${m ? `｜模組：${m.name}（寫在 ${archWhere(m.id)}）` : ''}`);
    put(`做什麼：${st.text}`);
    put(`驗收：${fnStage(st)}${!c.built ? `（卡在：${stuckPages(st)}）` : c.since.length ? `（驗收之後改了：${c.since.join('；')}）` : ''}`);
    if (st.hold) put(`先不上：${st.hold}`);
    extsOf(st).forEach(x => put(`外部系統：${x.name} ${x.id}：${x.does}｜不通時：${x.down}｜程式：${(x.code || []).join('、')}（測試可以把它換成假的，別的不行）`));
    if (st.mark && st.mark !== 'src') put(`要不要有這條功能：${STATE[stateOf(st)]}${st.reason ? `；理由：${st.reason}` : ''}`);
    // 資料：用到的全列欄位（跟重驗同一個範圍，見 scopeOf）；引用到的列算出來的欄位
    const sc = scopeOf(J, st), own = DATA_ORDER.filter(d => sc.base.has(d.id)), refd = DATA_ORDER.filter(d => sc.refd.has(d.id));
    put('', '## 資料');
    own.forEach(d => { put(`### ${d.name} ${d.id}（${DCLASS_NAME[DCLASS[d.id]] || '從屬'}${modOf(d) ? `，${modOf(d).name}` : ''}）`);
      if (d.life) put(`生命週期：${d.life}`);
      if (d.roles) put(`誰能用：${d.roles.map(roleName).join('、')}`);
      put('欄位：'); (d.fields || []).map(cell).forEach(f => { const opts = (f.options || []).map(o => `${o.text} ${o.id}`).join('、');
        put(`- ${f.text} ${f.id || ''}：${f.type || ''}${f.state ? '（狀態）' : ''}${f.required ? '，必填' : ''}${f.unique ? '，不重複' : ''}${f.ref ? `，引用 ${(dataById(f.ref) || {}).name || f.ref}` : ''}${opts ? `：${opts}` : ''}${f.calc ? `；算法：${f.calc}` : ''}${[f.min != null ? `最小 ${f.min}` : '', f.max != null ? `最大 ${f.max}` : '', f.decimals != null ? `${f.decimals} 位小數` : ''].filter(Boolean).map(x => '；' + x).join('')}`); });
      (d.auto || []).forEach(a => put(`系統自己轉：${a.label || ''} ${sName(d, a.from)}→${sName(d, a.to)}（${a.when}）`));
      (d.refs || []).forEach(r => put(`引用：${(dataById(r.to) || {}).name || r.to} ${r.to}${r.part ? '（從屬）' : ''}${r.text ? `：${r.text}` : ''}`)); });
    refd.forEach(d => { const cf = (d.fields || []).map(cell).filter(f => f.calc); put(`### ${d.name} ${d.id}（引用到的，不改）`); cf.forEach(f => put(`- ${f.text} ${f.id || ''}：${f.type || ''}；算法：${f.calc}`)); });
    // 頁：在哪裡做。誰看得到放在權限；同頁別條功能的按鈕只列名字，提醒別改壞
    const actLine = (p, a) => { const t = (a.turns || []).map(x => { const did = x.data || p.data, d = dataById(did); return `${did === p.data ? '' : (d ? d.name : did)}${x.from ? sName(d, x.from) : '（新的）'}→${sName(d, x.to)}`; }), mk = [...(a.makes || []).map(x => `產生${(dataById(x) || {}).name || x}`), ...(a.changes || []).map(c => `${(dataById(c.data) || {}).name || c.data}${c.text}`)];
      const op = a.opens ? [`開〈${(pageById(a.opens) || {}).name || a.opens}〉`] : [], api = (a.api || []).length ? `｜打：${a.api.join('、')}` : '', r = a.id && INF.find(x => x.kind === '動作' && x.code === a.id);
      return `${r ? `[${STATE[r.state]}] ` : ''}〈${p.name}〉「${a.label}」${a.id ? ` ${a.id}` : ''}${[...t, ...mk, ...op].length ? `：${[...t, ...mk, ...op].join('；')}` : ''}${api}`; };
    put('', '## 頁');
    pgs.forEach(p => { const fs_ = pageFiles(p), r = pagePath(p);
      put(`### ${p.name} ${p.id}（${{ list: '列表頁', detail: '詳細頁', widget: '互動元件', report: '報表頁' }[p.kind] || p.kind}）`);
      put(`做到哪：${STAGE[pageStage(p)]}${r ? `｜網址：${r}` : ''}${fs_.length ? `｜程式：${fs_.map(shortFile).join('、')}` : ''}`);
      if (p.used_by) put(`在哪幾頁打開：${p.used_by.map(id => (pageById(id) || {}).name || id).join('、')}`);
      const acts = (p.actions || []).filter(a => typeof a === 'object'), others = acts.filter(a => a.feature && a.feature !== st.id);
      if (others.length) put(`同頁別條功能的按鈕（別改壞）：${others.map(a => `「${a.label}」（功能 ${(byId(J.features, a.feature) || {}).n || a.feature}）`).join('、')}`); });
    // 動作：這條功能落在頁上的按鈕（誰能按放在權限）；每條功能是頁上的一顆按鈕，沒有就是系統架構還沒寫
    put('', '## 動作'); const acts0 = ownActs(st); acts0.forEach(({ p, a }) => put(`- ${actLine(p, a)}`));
    if (!acts0.length) put(needsAct(st) ? '（還沒有：每條功能是頁上的一顆按鈕，在它的頁寫 actions、標 feature）' : isSysFeature(st) ? '（系統自己做，沒有按鈕）' : '（只是看，沒有按鈕）');
    // 業務邏輯、權限、工程做法
    const rLine = p => { const r = INF.find(x => x.code === p.id) || {}, alt = altOf(p), dec = p.decided, basis = Array.isArray(p.basis) ? p.basis : p.basis ? [p.basis] : [];
      const sub = [basis.length ? `依據：${basis.join('；')}` : '', !basis.length && p.reason ? `AI 的理由：${p.reason}` : '', alt ? `另一個做法：${[alt.text, alt.effect].filter(Boolean).join('；選它會：')}` : '', dec ? `決定：${whoName(dec.who)} ${dec.date || ''} ${dec.reason || ''}`.trim() : '', p.defer ? `先不決定：${[p.defer.date, p.defer.reason].filter(Boolean).join(' ')}（照推論做，不再問）` : '', p.kp ? `觀念：${p.kp}` : '', `測試：test_${p.id}${guardOf(p) ? (TEST_XFAIL.has(guardOf(p)) ? '（有，標了 expectedFailure：測出程式沒照做）' : '（有）') : '（還沒有）'}`].filter(Boolean);
      return [`- [${STATE[r.state] || ''}｜${ruleKind(p)}${p.core ? '｜一定不能錯' : ''}] ${p.id}：${p.text}`, ...sub.map(x => `  ${x}`)]; };
    // 權限（2026-10-21：跟資料、頁面一樣是共用的一層）：這條功能用到的資料、欄位、頁、按鈕誰能用，和管這些資料的權限規則（不管掛在哪條功能）
    const ownIds = new Set(own.map(d => d.id)), isRole = p => p.about === 'roles';
    const mineR = J.principles.filter(p => p.feature === st.id && !isRole(p)), permR = sc.rules.filter(isRole), otherR = sc.rules.filter(p => p.feature !== st.id && !isRole(p));
    put('', '## 權限'); own.forEach(d => { put(`- ${d.name}：${dataRoles(d).map(roleName).join('、')}能用`); (d.fields || []).map(cell).filter(f => f.roles).forEach(f => put(`  - 欄位〈${f.text}〉只有${f.roles.map(roleName).join('、')}看得到`)); });
    // 頁誰看得到、只看得到哪幾筆；對話框沒有自己的看得到，誰能打開看打開它的按鈕。按鈕誰能按（沒寫照頁，頁沒寫照資料）
    pgs.filter(p => p.kind !== 'widget').forEach(p => put(`- 頁〈${p.name}〉：${(p.roles || dataRoles(dataById(p.data))).map(roleName).join('、')}看得到${p.scope ? `；只看得到：${Object.entries(p.scope).map(([r, t]) => `${roleName(r)}${t}`).join('；')}` : ''}`));
    ownActs(st).forEach(({ p, a }) => put(`- 按鈕〈${p.name}〉「${a.label}」：${(a.roles || p.roles || dataRoles(dataById(p.data))).map(roleName).join('、')}能按`));
    permR.forEach(p => put(...rLine(p)));
    put('', '## 業務邏輯、工程做法', '### 這條功能的'); mineR.length ? mineR.forEach(p => put(...rLine(p))) : put('（沒有）');
    if (otherR.length) { put('### 用到的資料上別條功能的（一樣要守，改這些資料時別改壞）'); otherR.forEach(p => put(`- [${ruleKind(p)}${p.core ? '｜一定不能錯' : ''}] ${p.id}（功能 ${(byId(J.features, p.feature) || {}).n || '—'}）：${p.text}`)); }
    const nums = sc.nums;
    if (nums.length) { put('', '## 還沒定的數值'); nums.forEach(x => put(`- ${x.id}：${x.text}`)); }
    // 驗收案例
    put('', '## 驗收案例'); const cs = casesOf(st); if (!cs.length) put('（還沒有）');
    cs.forEach((c2, i) => { const pg = pageById(c2.page);
      put(`### ${i + 1}. ${c2.title} ${c2.id}（${tOf(c2)}）`, `用誰的帳號：${verifier(st)}｜去哪一頁：${pg ? pg.name : c2.page}｜先準備：${c2.given}`);
      c2.steps.forEach((s2, j) => put(`${j + 1}. 做：${s2.do} → 應該看到：${s2.see}${(s2.verifies || []).length ? `（驗：${s2.verifies.join('、')}）` : ''}`)); });
    // 待決定
    const myIds = new Set([st.id, ...mineR.map(p => p.id), ...pgs.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.feature === st.id && a.id).map(a => a.id))]);
    const opens = OPEN.filter(x => (x.about || []).some(id => myIds.has(id)));
    if (opens.length) { put('', '## 待決定（牽涉這條功能）'); opens.forEach(x => put(`- 第 ${openNo.get(x)} 題：${x.text}${x.for ? `（答了會決定：${x.for}）` : ''}｜問誰：${whoName(openAsk(x))}`)); }
    // 程式在哪：後端和 api 的區段（功能的、它的資料的）、頁的檔
    const regsAt = []; Object.entries(NOWS.files).forEach(([f, t]) => { if (!regionFile(f)) return; regionsOf(t).regions.forEach(g => { if (g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => ownIds.has(x))) regsAt.push(`${shortFile(f)}:${g.from + 1}（${g.kind} ${g.ids.join('、')}）`); }); });
    put('', '## 程式在哪');
    put(`區段：${regsAt.length ? regsAt.join('；') : '（找不到「系統架構・功能 ' + st.id + '」的區段）'}`);
    put(`頁的檔：${[...new Set(pgs.flatMap(pageFiles))].map(shortFile).join('、') || '（沒有）'}`);
    // 跟指紋同一個範圍（2026-10-22 稽核：原本這裡只列區段和頁的檔，改一支共用函式會讓這條功能回待驗收、這裡卻看不到）
    { const P = NOWP.S[st.id] || {}, keys = Object.keys(P).filter(k => k.startsWith('程式:'));
      const defs = keys.filter(k => k.includes(':def:')).map(k => { const [, f, , name] = k.split(':'); return `${shortFile(f)} ${name}`; });
      const regs = keys.filter(k => !k.includes(':def:')).map(k => { const [, f, kind, ids] = k.split(':'); return `${shortFile(f)}（${kind} ${ids.split(',').join('、')}）`; });
      put(`指紋算進來的程式（改了這些，這條功能就回待驗收）：${[...regs, ...defs].join('；') || '（沒有）'}`); }
    // 前後手：同資料的其他功能；這條功能轉到某狀態之後，接手的按鈕
    const myActs = pgs.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && (a.feature || st.id) === st.id).map(a => ({ p, a })));
    const allActs = J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.feature).map(a => ({ p, a })));
    const tos = myActs.flatMap(({ p, a }) => (a.turns || []).map(t => ({ d: t.data || p.data, s: t.to }))), froms = myActs.flatMap(({ p, a }) => (a.turns || []).filter(t => t.from).map(t => ({ d: t.data || p.data, s: t.from })));
    const next = allActs.filter(({ p, a }) => a.feature !== st.id && (a.turns || []).some(t => t.from && tos.some(x => x.d === (t.data || p.data) && x.s === t.from)));
    const prev = allActs.filter(({ p, a }) => a.feature !== st.id && (a.turns || []).some(t => froms.some(x => x.d === (t.data || p.data) && x.s === t.to)));
    const fnRef = id => { const f = byId(J.features, id); return f ? `功能 ${f.n}〈${fnLabel(f)}〉 ${f.id}` : id; };
    put('', '## 前後手');
    if (prev.length) put(`前手（轉到這條功能起點的按鈕）：${[...new Set(prev.map(({ a }) => `「${a.label}」→ ${fnRef(a.feature)}`))].join('；')}`);
    if (next.length) put(`後手（接這條功能轉出的狀態）：${[...new Set(next.map(({ a }) => `「${a.label}」→ ${fnRef(a.feature)}`))].join('；')}`);
    const sib = ST.filter(o => o !== st && featureData(o) === featureData(st));
    if (sib.length) put(`同一種資料的其他功能：${sib.map(o => `功能 ${o.n} ${o.id}〈${o.name || fnLabel(o)}〉`).join('、')}`);
    if (!prev.length && !next.length && !sib.length) put('（沒有）');
    // 這條功能用到的詞：寫在 terms 的詞和有別名的詞，出現在上面的就列
    { const txt = L.join('\n'), used = GLOSS.filter(g => (g.term || g.aliases.length) && (txt.includes(g.w) || g.aliases.some(a => txt.includes(a))));
      const bad = aliasesIn(txt);
      if (used.length) { put('', '## 用到的詞（照這裡的說法寫畫面、訊息、測試）'); used.forEach(g => put(`- ${g.w}${g.term && g.term.means ? `：${g.term.means}` : ''}${g.aliases.length ? `（別名，不要說成：${g.aliases.join('、')}）` : ''}`)); }
      if (bad.length) put('', `這條功能的句子裡用了別名，改系統架構時順手換成正式的詞：${bad.map(x => `「${x.a}」→ ${x.w}（${x.n} 處）`).join('、')}`); }
    // 還差什麼（2026-10-15 使用者定：工單是算出來的，不是人開的）：這條功能該有的東西哪些還沒有。動手前照它排實作計畫，做完跑一次、清空了才算做完
    { const gaps = [];
      pgs.forEach(p => { const k = pageStage(p); if (k === 'todo') gaps.push(`頁「${p.name}」${p.id}：尚無頁面。在前端做出來，檔開頭寫「系統架構・頁面 ${p.id}」`); else if (k === 'ui') gaps.push(`頁「${p.name}」${p.id}：只有頁面。接後端（import api 的檔）`); });
      if (!regsAt.length) gaps.push(`後端、api 還沒有這條功能的區段：加「# 系統架構・功能 ${st.id}」（管這種資料的共用程式放「系統架構・資料 ${(featureData(st) || {}).id}」）`);
      if (API_ON) { const mine = a => typeof a === 'object' && (!a.feature || a.feature === st.id);
        pgs.forEach(p => { if (p.api === undefined) gaps.push(`頁「${p.name}」${p.id} 沒寫 api：它讀後端哪幾支端點（只在畫面寫 []）`); (p.api || []).forEach(fn => { if (!ENDPOINTS[fn]) gaps.push(`頁「${p.name}」要讀的 ${fn} 後端還沒有`); });
          (p.actions || []).filter(mine).forEach(a => { if (a.api === undefined) return gaps.push(`按鈕「${a.label}」（${p.name}）沒寫 api：它打後端哪一支（只在畫面寫 []）`);
            a.api.forEach(fn => { const e = (epOf(fn) || [])[0]; if (!e) return gaps.push(`按鈕「${a.label}」（${p.name}）要打的 ${fn} 後端還沒有`);
              if (a.feature === st.id && !(e.region && e.region.kind === '功能' && e.region.ids.includes(st.id))) gaps.push(`後端 ${fn}（${shortCode(e.f)}:${e.line}）不在「系統架構・功能 ${st.id}」的區段：按鈕「${a.label}」是這條功能的`); });
            if (APP && !labelOnScreen(p, a.label)) gaps.push(`畫面上找不到按鈕「${a.label}」（${p.name}）：照系統架構的名字做出來`); }); });
        Object.values(ENDPOINTS).flat().filter(e => e.region && e.region.kind === '功能' && e.region.ids.includes(st.id) && !API_USED.has(e.fn)).forEach(e => gaps.push(`後端 ${e.fn}（${shortCode(e.f)}:${e.line}）沒對到系統架構的頁或按鈕：在用它的頁或按鈕寫 api`)); }
      [...mineR, ...permR.filter(p => p.feature === st.id)].filter(p => !guardOf(p) && needsTest(p)).forEach(p => gaps.push(`${ruleKind(p)} ${p.id} 還沒有同名測試 test_${p.id}${TEST_EMPTY.has(`test_${p.id}`) ? '（有這個名字，但它沒有檢查任何東西）' : ''}`));
      [...mineR, ...permR.filter(p => p.feature === st.id)].filter(p => guardOf(p) && TEST_XFAIL.has(`test_${p.id}`)).forEach(p => gaps.push(`${ruleKind(p)} ${p.id} 的同名測試標了 expectedFailure：程式還沒照這條做，修好拿掉標記`));
      if (!cs.length) gaps.push('還沒寫驗收案例');
      nums.forEach(x => gaps.push(`數值 ${x.id} 還沒定：先用畫面上暫用的值做，那一筆留著`));
      put('', '## 還差什麼'); if (gaps.length) gaps.forEach(g => put(`- ${g}`)); else put(chkOf(st).k === 'ok' ? '（都齊了，也已驗收）' : '（程式都齊了：跑全部測試，再驗收）'); } });
  console.log(L.join('\n')); process.exit(0); }
