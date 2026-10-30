'use strict';
// ── 知識：一件事一筆，一筆只在一個地方寫全文 (2026-10-29 ns-erp：助理是照標題切段檢索，角色 md 同一條規則寫兩三次、功能段 4,218 字被截斷、看不到的那一行被併進別的角色)
//   每個角色照 lib/kb/audience.cjs 算一次看得到什麼、各出一份候選，同一個 id、內文一樣的合成一筆（roles 合併）；內文不一樣（看得到的範圍、按得到的鈕不同）就拆成變體 id#角色。
//   內文只寫現在系統怎麼做：不寫〔id〕、程式名、決策紀錄（誰定的、沒選的做法、AI 的理由）、測試步驟；別處要提到一條規定，用 refs 加短名，不抄全文。
KB.records = (() => { const T = KB.text;
  const KINDS = ['role', 'howto', 'rule', 'analysis', 'contrast', 'term', 'data', 'state', 'blocked', 'cannot', 'param', 'notyet', 'change', 'example'];
  // 規定的短名：name（八個字左右）；舊的系統架構沒寫 name 的，取第一個子句的前 16 字（不准變成全文的另一份）
  const ruleName = p => p.name || T.short(String(p.text || '').split(/[，。；：]/)[0], 16);
  const ACT = new Map(J.pages.flatMap(p => actsOf(p).filter(a => a.id).map(a => [a.id, { a, p }])));
  const PARAM = new Map((J.params || []).map(x => [x.id, x]));
  // 內文裡沒包〔〕的 id（「見 rule_door_cuft」）換成它的名字，記進 refs；換不了的留著，checks 會擋
  const ID_RE = /(?<![A-Za-z0-9_])(rule|feature|act|param)_[a-z0-9_]+/g;
  const nameOf = id => { if (id.startsWith('rule_')) { const p = byId(J.principles || [], id); return p && ruleName(p); }
    if (id.startsWith('feature_')) { const st = byId(J.features, id); return st && fnLabel(st); }
    if (id.startsWith('act_')) { const x = ACT.get(id); return x && x.a.label; }
    const x = PARAM.get(id); return x && (x.name || null); };
  const resolve = (t, refs) => T.fillParams(String(t || '').replace(/\{(param_\w+)\}/g, (m, id) => { refs.params.add(id); return m; }))
    .replace(ID_RE, (m, k) => { const n = nameOf(m); if (!n) return m; refs[k === 'rule' ? 'rules' : k === 'act' ? 'actions' : k === 'param' ? 'params' : 'features'].add(m); return `「${n}」`; })
    .replace(/見\s+「/g, '見「').replace(/「「([^「」]+)」」/g, '「$1」');
  const newRefs = () => ({ rules: new Set(), terms: new Set(), params: new Set(), contrast: new Set(), pages: new Set(), actions: new Set(), features: new Set() });
  const modId = d => { const m = d && modOf(d); return m ? m.id : null; };
  const contrastId = c => `contrast:${c.a}|${c.b}`;
  // 一筆：欄位固定這個順序（jsonl diff 穩定）
  const rec = (x, refs) => ({ id: x.id, kind: x.kind, title: x.title, text: x.text, roles: x.roles || [], data: x.data || null, feature: x.feature || null, module: x.module !== undefined ? x.module : modId(dataById(x.data)),
    chapter: x.chapter || null, status: 'live', confirmed: x.confirmed !== false, refs, keywords: [...new Set((x.keywords || []).filter(Boolean))], formula: x.formula || null });
  const crypto = require('crypto'), hashOf = x => crypto.createHash('sha1').update(`${x.title}\n${x.text}`).digest('hex').slice(0, 16);

  // ── 一個角色看得到的候選：V 是 KB.audience.view(R)，ctx 帶這一版改了什麼、去找誰 ──
  const forView = (V, ctx) => { const { R } = V, out = [], put = (x, refs = newRefs()) => out.push({ x: { ...x, roles: [R.id] }, refs });
    const live = st => V.feats.includes(st) || V.others.includes(st);
    const featRules = st => V.rules.filter(p => p.feature === st.id);
    // 角色：做哪些功能（短名，照資料分）；別人做、他看得到結果的資料只進 keywords（營運那份 850 字，快撐到 900）
    // 只看得到這條功能其中幾頁的，標出是哪幾頁：「出勤紀錄：查詢」工務只有〈我的出勤〉，不標會被讀成看得到所有人的（ns-erp 抽題評測 2026-10-29）
    const onlyIn = st => { const all = featurePages(st).filter(p => p.kind !== 'widget'), mine = all.filter(p => V.pages.includes(p));
      return mine.length && mine.length < all.length ? `（只在${mine.map(p => `〈${p.name}〉`).join('、')}）` : ''; };
    { const byData = sts => { const m = new Map(); sts.forEach(st => { const k = fdName(st); if (!m.has(k)) m.set(k, []); m.get(k).push((st.name || st.text) + onlyIn(st)); }); return [...m.entries()].map(([k, ns]) => `${k}：${ns.join('、')}`); };
      const refs = newRefs(); V.feats.forEach(st => refs.features.add(st.id));
      const others = [...new Set(V.others.map(st => featureData(st).name))];
      put({ id: `role:${R.id}`, kind: 'role', title: `${R.name}的工作`, module: null, keywords: [R.name, ...others],
        text: `${R.name}在這套系統做的事：${V.feats.length ? byData(V.feats).join('；') : '沒有自己按的功能'}` }, refs); }
    // 怎麼做：一條功能一筆；一顆按鈕一行，規定只列短名
    V.feats.forEach(st => { const d = featureData(st), pgs = featurePages(st).filter(p => V.pages.includes(p)), refs = newRefs(), L = [];
      const purpose = V.textOk(st.text); L.push(`${purpose ? `${resolve(purpose, refs)}` : fnLabel(st)}（${d.name}）`);
      const actsIn = p => actsOf(p).filter(a => V.owns(a, p, st) && V.press(a, p));
      if (!pgs.some(p => actsIn(p).length)) pgs.filter(p => p.kind !== 'widget').forEach(p => { refs.pages.add(p.id); L.push(`去哪裡看：${T.navPath(p)}`); });
      pgs.forEach(p => { const acts = actsIn(p); if (!acts.length) return; refs.pages.add(p.id); L.push(`去哪裡：${T.navPath(p)}`);
        acts.forEach(a => { const froms = T.onlyFrom(a, p); if (a.id) refs.actions.add(a.id); if (a.opens) refs.pages.add(a.opens);
          L.push(`- 在〈${p.name}〉按「${a.label}」${froms.length ? `：只有${froms.join('、')}的時候按得了` : ''}${a.turns ? `；按了：${T.turnLine(a, p)}` : ''}${a.makes ? `；會產生：${a.makes.map(id => (dataById(id) || {}).name || id).join('、')}` : ''}${a.changes ? `；會改到：${a.changes.map(c => `${(dataById(c.data) || {}).name || c.data}${c.text}`).join('、')}` : ''}${a.opens ? `；打開〈${(pageById(a.opens) || {}).name || a.opens}〉` : ''}`); }); });
      // 修改：增刪改的功能，對話框或詳細頁是從列表點一筆進去改的；改完按哪顆照頁上真的那顆（2026-10-29：報價單叫「確認編輯」，不是寫死的「儲存」）
      if (st.id === `feature_${d.id}` && /修改/.test(st.name || '')) { const ed = pgs.find(p => p.kind === 'widget' || p.kind === 'detail'), lst = pgs.find(p => p.kind === 'list');
        if (ed && lst) { const save = actsIn(ed).find(a => /儲存|確認|更新|完成/.test(a.label || '') && !(a.turns || []).some(t => t.from)); L.push(`- 修改：在〈${lst.name}〉點那一筆，打開〈${ed.name}〉改${save ? `，改完按「${save.label}」` : ''}`); } }
      const rs = featRules(st); if (rs.length) { rs.forEach(p => refs.rules.add(p.id)); L.push(`相關規定：${rs.map(ruleName).join('、')}`); }
      put({ id: `howto:${st.id}`, kind: 'howto', title: fnLabel(st), text: L.join('\n'), data: d.id, feature: st.id, keywords: [d.name, ...pgs.map(p => p.name)] }, refs); });
    // 規定：資料名：一句；有公式接算法和例子；給員工看的理由寫在 explain（decided.reason、reason 是決策紀錄和 AI 的推論，不給）
    V.rules.forEach(p => { const d = dataById(p.data), st = featureOf(p), refs = newRefs();
      const L = [`${d ? `${d.name}：` : ''}${resolve(p.text, refs)}`, ...T.formulaText(p).map(l => resolve(l, refs)), ...(p.explain ? [`為什麼：${resolve(p.explain, refs)}`] : [])];
      if (T.contrastOf(p)) refs.contrast.add(contrastId(p.contrast));
      // 員工真的問過的問法 (ask) 也進 keywords：只拿來找、不給模型看；同一條規則換個講法才撈得到 (2026-10-29 ns-erp 角色評測 P03：「重開門片按確認議價會不會跑掉」撈不到合併鎖價)。ask_ai 不進，那是評測題
      put({ id: p.id, kind: 'rule', title: ruleName(p), text: L.join('\n'), data: p.data, feature: p.feature, chapter: p.chapter, confirmed: p.mark !== 'ai', formula: T.formulas(p).length ? T.formulas(p) : null,
        keywords: [d && d.name, ...(st && live(st) ? [fdName(st), ...featurePages(st).filter(x => V.pages.includes(x)).map(x => x.name)] : []), ...[].concat(p.ask || []).map(q => String(q).trim()).filter(Boolean)] }, refs); });
    // 分析：問一份資料的整體時，助理附哪幾張圖、指標卡 (analyses)；只給看得到那種資料的角色，每張圖照它的 roles 篩
    //   員工會問「問業績會出現什麼圖」「能不能看佔比」，助理也要知道自己會附什麼 (2026-10-30 ns-erp)
    { (J.analyses || []).forEach(a => { const d = dataById(a.data); if (!d || !V.data.includes(d) || (a.roles && !V.has(a.roles))) return;
        const views = (a.views || []).filter(v => !v.roles || V.has(v.roles)), kpis = a.kpis || [], refs = newRefs();
        if (!views.length && !kpis.length) return;
        // 分析是助理回答時附的圖，不是系統的頁面：寫明，不然助理會叫人去〈出貨分析〉頁（ns-erp 角色評測 F25）
        const L = [`${a.name}（助理回答時附的圖，不是系統的頁面）：${resolve(a.text, refs)}`];
        if (kpis.length) L.push(`- 指標卡：${kpis.map(k => k.name).join('、')}（有期間的跟上一期比）`);
        views.forEach(v => L.push(`- ${v.name}${v.note ? `（${v.note}）` : ''}`));
        L.push('只有一組的圖不畫（例：只看得到自己的）；長條最多畫 10 個、圓餅最多 6 塊，畫不完的圖上寫明。');
        put({ id: `analysis:${a.id}`, kind: 'analysis', title: a.name, text: L.join('\n'), data: a.data, chapter: a.chapter,
          keywords: [d.name, a.name, '圖', '圖表', '長條圖', '圓餅圖', '佔比', '排名', '分析', ...views.map(v => v.name), ...(a.examples || []).map(e => e.q)] }, refs); }); }
    // 容易搞混的兩件事：規定、詞彙的 contrast，另成一筆（員工會問「A 跟 B 差在哪」）
    const contrasts = [...V.rules.filter(p => T.contrastOf(p)).map(p => ({ c: p.contrast, from: { rules: p.id }, data: p.data })), ...V.glos.filter(g => T.contrastOf(g.term)).map(g => ({ c: g.term.contrast, from: { terms: `term:${g.w}` }, data: g.term.data }))];
    contrasts.forEach(({ c, from, data }) => { const refs = newRefs(); Object.entries(from).forEach(([k, v]) => refs[k].add(v));
      put({ id: contrastId(c), kind: 'contrast', title: `${c.a}和${c.b}差在哪`, text: [`${c.a}和${c.b}不一樣：`, ...c.rows.map(r => `- ${r.aspect}：${c.a}——${resolve(r.a, refs)}；${c.b}——${resolve(r.b, refs)}`)].join('\n'), data, keywords: [c.a, c.b] }, refs); });
    // 詞彙：只出人寫了 means 的；資料、角色的名字沒寫 means 的，別名併進那一筆的 keywords
    V.glos.filter(g => g.term.means).forEach(g => { const refs = newRefs();
      put({ id: `term:${g.w}`, kind: 'term', title: g.w, text: `${g.w}：${resolve(g.term.means, refs)}${g.aliases.length ? `\n也叫：${g.aliases.join('、')}` : ''}`, data: g.term.data, chapter: g.term.chapter, keywords: [g.w, ...g.aliases] }, refs); });
    const aliasOf = w => { const g = V.glos.find(g => g.w === w && !g.term.means); return g ? g.aliases : []; };
    // 資料：生命週期、狀態、他看得到哪幾筆、從屬的、系統會算的；一般欄位只進 keywords
    V.data.filter(d => !parentOf(d)).forEach(d => { const kids = V.data.filter(k => parentOf(k) === d), ss = statesOf(d), refs = newRefs(), L = [];
      const lifeOk = d.life && !KB.audience.restricted(d).some(f => !V.fieldOk(d, f) && KB.audience.mentions(d.life, f));
      L.push(`${d.name}${lifeOk ? `：${resolve(d.life, refs)}` : ''}`);
      if (ss.length) L.push(`狀態：${ss.map(o => o.text).join('、')}`);
      // 每頁範圍不一樣就標頁名：人事〈出勤紀錄〉全部、〈我的出勤〉只看自己的；沒寫範圍的頁是全部（原本被濾掉，人事變成只看自己的）
      // 詳細頁沒寫範圍＝從列表點進去的，跟著列表，不算「全部」
      const seen = J.pages.filter(p => p.data === d.id && V.pages.includes(p) && p.kind !== 'widget' && (p.kind !== 'detail' || V.scopeOf(p))), scOf = p => V.scopeOf(p) || '全部';
      const sc = [...new Set(seen.map(scOf))];
      L.push(`你看得到哪幾筆：${sc.length > 1 ? seen.map(p => `〈${p.name}〉${scOf(p)}`).join('；') : sc[0] || '全部'}`);
      if (kids.length) L.push(`底下的明細：${kids.map(k => k.name).join('、')}`);
      const calc = [d, ...kids].flatMap(x => (x.fields || []).map(cell).filter(f => f.text && f.calc && V.fieldOk(x, f)).map(f => `${x === d ? '' : x.name + '的'}${f.text}`));
      if (calc.length) L.push(`系統自己算的欄位：${calc.join('、')}`);
      const fields = [d, ...kids].flatMap(x => (x.fields || []).map(cell).filter(f => f.text && V.fieldOk(x, f)).map(f => f.text));
      put({ id: d.id, kind: 'data', title: d.name, text: L.join('\n'), data: d.id, keywords: [d.name, ...aliasOf(d.name), ...kids.map(k => k.name), ...fields, ...J.pages.filter(p => p.data === d.id && V.pages.includes(p)).map(p => p.name)] }, refs); });
    // 狀態：怎麼進來、之後鎖什麼（跟網頁詞彙表同一個 intoState）
    V.data.forEach(d => statesOf(d).forEach(o => { const ins = intoState(d, o); if (!ins.length) return; const refs = newRefs();
      put({ id: `state:${d.id}.${o.id}`, kind: 'state', title: `${d.name}的「${o.text}」`, text: `${d.name}的「${o.text}」：${resolve(ins.join('；'), refs)}`, data: d.id, keywords: [o.text, d.name] }, refs); }));
    // 為什麼按不了：只有哪幾個狀態按得了、只有誰能按、進了某個狀態之後鎖什麼；兩件事分開寫（2026-10-29：「這個狀態按不了」和「你沒權限」寫在同一行被讀錯）
    V.pages.forEach(p => actsOf(p).filter(a => a.id && KB.audience.actLive(a)).forEach(a => { const froms = T.onlyFrom(a, p), who = actRoles(p, a), viewers = KB.audience.pageRoles(p).filter(r => r !== 'admin');
      const locks = (a.turns || []).filter(t => t.lock && (t.data || p.data) === p.data), only = viewers.some(r => !who.includes(r)), dn = (dataById(p.data) || {}).name || '';
      if (!froms.length && !only && !locks.length) return; const refs = newRefs(); refs.pages.add(p.id); refs.actions.add(a.id);
      const L = [`〈${p.name}〉的「${a.label}」${froms.length ? `只有${froms.join('、')}的${dn}按得了` : '什麼狀態都按得了'}。`, ...(only ? [`只有${T.roleNames(who)}能按。`] : []), ...locks.map(t => `${dn}是${stateName(p.data, t.to)}之後：${t.lock.replace(/^之後/, '')}`)];
      put({ id: `blocked:${a.id}`, kind: 'blocked', title: `「${a.label}」按不了`, text: L.join('\n'), data: p.data, feature: a.feature, keywords: [a.label, p.name] }, refs); }));
    // 看不到：只給看不到的人；要看去找誰照 system.contacts，沒寫就找能用的那幾個角色
    // 「看不到」的 keywords 放員工問權限的講法：問「我可以看業績頁嗎」要撈到這一筆，不是撈到一堆講業績的規定（2026-10-29 ns-erp 角色評測 F05）
    const CANNOT_WORDS = ['看不到', '看得到', '可以看', '能看', '能不能看', '有權限', '沒權限', '打不開', '頁面'];
    V.hidden.forEach(d => put({ id: `cannot:${d.id}`, kind: 'cannot', title: `看不到〈${d.name}〉`, text: T.cannotText(d), data: d.id, keywords: [d.name, `${d.name}頁`, ...CANNOT_WORDS] }));
    V.hiddenFields.forEach(({ d, f }) => put({ id: `cannot:${d.id}.${f.id || f.text}`, kind: 'cannot', title: `看不到〈${d.name}〉的〈${f.text}〉`, text: T.cannotText(d, f), data: d.id, keywords: [d.name, f.text, ...CANNOT_WORDS] }));
    // 還沒有的功能：問到就說還沒有
    V.notyet.forEach(st => put({ id: `notyet:${st.id}`, kind: 'notyet', title: fnLabel(st), text: `${fnLabel(st)}：這一版還沒有。`, data: featureData(st).id, feature: st.id, keywords: [featureData(st).name] }));
    // 這一版改了什麼
    { const seen = new Map(); (ctx.changesFor(V) || []).forEach(c => { const n = (seen.get(c.id) || 0) + 1, refs = newRefs(); seen.set(c.id, n);
      put({ id: `change:${c.id}${n > 1 ? `#${n}` : ''}`, kind: 'change', title: T.short(c.text, 40), text: resolve(c.text, refs), data: c.data, keywords: [] }, refs); }); }
    // 情境示意：只收人挑過的案例（cases[].staff）；驗收案例是給測試的
    CASES.filter(c => c.staff === true).forEach(c => { const st = byId(J.features, c.feature); if (!st || !live(st)) return; const refs = newRefs();
      put({ id: `example:${c.id}`, kind: 'example', title: `情境：${c.title}`, text: [`情境：${c.title}`, ...(c.given ? [`前提：${resolve(c.given, refs)}`] : []), ...(c.steps || []).map((s, i) => `${i + 1}. ${resolve(s.do, refs)} → ${resolve(s.see, refs)}`)].join('\n'), data: featureData(st).id, feature: st.id }, refs); });
    return out; };

  // ── 合併：同一個 id 內文一樣的合成一筆、roles 合併；不一樣的拆成變體 id#第一個角色 ──
  const merge = cands => { const byIdm = new Map(); cands.forEach(c => { if (!byIdm.has(c.x.id)) byIdm.set(c.x.id, []); byIdm.get(c.x.id).push(c); });
    const out = []; byIdm.forEach((cs, id) => { const groups = new Map(); cs.forEach(c => { const k = `${c.x.title}\n${c.x.text}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
      [...groups.values()].forEach(g => { const roles = [...new Set(g.flatMap(c => c.x.roles))], refs = newRefs(); g.forEach(c => Object.keys(refs).forEach(k => c.refs[k].forEach(v => refs[k].add(v))));
        out.push({ x: { ...g[0].x, id: groups.size > 1 ? `${id}#${roles[0]}` : id, roles, keywords: [...new Set(g.flatMap(c => c.x.keywords || []))] }, refs }); }); });
    return out; };
  // 參數：系統設定好的數字一筆，給引用它的那幾筆的讀者
  const params = list => (J.params || []).map(x => { const roles = [...new Set(list.filter(c => c.refs.params.has(x.id)).flatMap(c => c.x.roles))]; if (!roles.length) return null;
    return { x: { id: `param:${x.id}`, kind: 'param', title: x.name || x.id, text: `${x.name || x.id}：${T.fmtParam(x)}${x.where ? `\n在哪裡改：${x.where}` : ''}`, roles, module: null, keywords: [x.name] }, refs: newRefs() }; }).filter(Boolean);
  const ROLE_ORD = new Map(J.roles.map((r, i) => [r.id, i])), KIND_ORD = new Map(KINDS.map((k, i) => [k, i]));
  const build = (views, ctx) => { const list = merge(views.flatMap(V => forView(V, ctx))); list.push(...params(list));
    return list.map(({ x, refs }) => { const r = rec({ ...x, roles: [...x.roles].sort((a, b) => ROLE_ORD.get(a) - ROLE_ORD.get(b)) }, Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, [...v].sort()]))); r.hash = hashOf(r); return r; })
      .sort((a, b) => (KIND_ORD.get(a.kind) - KIND_ORD.get(b.kind)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); };
  return { KINDS, ruleName, build, forView, merge };
})();
