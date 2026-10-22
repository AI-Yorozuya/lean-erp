'use strict';
// --wiki：給公司 AI 知識助理和員工讀的知識庫（2026-10-22 使用者：人、AI coding agent、AI 知識助理三種讀者，各從系統架構產生一份，不各自手寫；
//   ns-erp 手寫 wiki 抽查 40 條 30 條跟程式不一致、助理不附出處、業務也讀得到財務規則）。
//   一、只產生定版本的那一版：最新的版本號（--tag vN 指定別的），還沒定過版本就產生開發中的、每份最上面寫明。
//   二、照角色分份：一個角色一份，只寫那個角色看得到、做得到的；看不到的只說「只有誰能用」，不寫內容。
//   三、照 Diátaxis 分段：開始（你在這套系統做什麼）、怎麼做、查（資料、狀態、詞彙）、為什麼（規則和決定）、為什麼按不了／看不到、這一版改了什麼、答不了的。
//   四、每段開頭〔id〕是出處，助理回答要引用它；每段自己讀得懂（被單獨拿出來也知道在講哪種資料）。
//   五、評測.json：從規則、權限、操作、詞彙自動出題，都能用程式判分。不另做 FAQ：FAQ 是另一份會走樣的副本，真實提問回補系統架構和題庫。
//   輸出到 intents/知識庫/（json 的 code.wiki 可以改）：README.md、角色/<角色名>.md、變更紀錄.md、評測.json
if (OPT.wiki) {
  const OUT_DIR = OPT['wiki-out'] || path.join(ROOT || path.dirname(src), (J.code && J.code.wiki) || path.join(path.relative(ROOT || path.dirname(src), path.dirname(path.resolve(src))), '知識庫'));

  // ── 一、在哪一版上產生 ──
  if (!OPT['wiki-here']) {
    const tag = OPT.tag || (LIVE && LIVE.name) || null;
    if (OPT.tag && !TAGS.some(t => t.name === OPT.tag)) { console.error(`沒有版本 ${OPT.tag}：有的是 ${TAGS.map(t => t.name).join('、') || '（還沒定過版本）'}`); process.exit(1); }
    if (tag) {
      const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ids-wiki-'));
      try {
        execFileSync('tar', ['-x', '-C', tmp], { input: execFileSync('git', ['archive', tag], { cwd: ROOT, maxBuffer: 1 << 30 }) });
        const t = TAGS.find(x => x.name === tag), i = TAGS.indexOf(t), prev = i > 0 ? TAGS[i - 1] : null, extra = [];
        if (prev) { const pj = git(['show', `${prev.name}:${REL_JSON}`]); if (pj) { fs.writeFileSync(path.join(tmp, '.prev.json'), pj); extra.push('--wiki-prev', path.join(tmp, '.prev.json'), '--tag', prev.name); } }
        const commit = (git(['rev-parse', '--short', `${tag}^{commit}`]) || '').trim();
        const r = require('child_process').spawnSync('node', [GEN_FILES[0], path.join(tmp, path.dirname(REL_JSON)), '--wiki', '--wiki-here', '--wiki-out', OUT_DIR, '--wiki-label', `${tag}${t.title && t.title !== tag ? `（${t.title}）` : ''}`, '--wiki-date', t.date || '', '--wiki-commit', commit, ...extra], { stdio: 'inherit' });
        process.exit(r.status || 0);
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    }
  }
  const VER = OPT['wiki-label'] ? `${OPT['wiki-label']}${OPT['wiki-date'] ? `・${OPT['wiki-date']} 定版本` : ''}${OPT['wiki-commit'] ? `・commit ${OPT['wiki-commit']}` : ''}` : null;
  const DEV = !VER;   // 還沒定過版本：開發中的樣子

  // ── 二、誰看得到什麼（照系統架構的 roles；管理員是系統帳號，不另出一份）──
  const ROLES = J.roles.filter(r => r.id !== 'admin');
  const pageRolesOf = p => p.roles || dataRoles(dataById(p.data) || {});
  const actRolesOf = (a, p) => a.roles || pageRolesOf(p);
  const view = R => { const has = rs => (rs || []).includes(R.id);
    const data = J.data.filter(d => has(dataRoles(d))), dset = new Set(data.map(d => d.id));
    const pages = J.pages.filter(p => dset.has(p.data) && has(pageRolesOf(p)));
    // 看得到的資料上，只給某些角色看的欄位：講到那個欄位的規定也不放（規定本身會洩漏，例如成本價怎麼算），只說那一欄誰看得到
    const hiddenFields = data.flatMap(d => (d.fields || []).map(cell).filter(f => f.text && f.roles && !f.roles.includes(R.id)).map(f => ({ d, f })));
    const mentionsHidden = p => hiddenFields.some(({ d, f }) => p.data === d.id && f.text.length >= 2 && String(p.text).includes(f.text));
    const rules = (J.principles || []).filter(p => dset.has(p.data) && ruleKind(p) !== '工程做法' && !mentionsHidden(p));   // 工程做法是給工程師的，員工的知識庫不放
    const press = (a, p) => has(actRolesOf(a, p));
    const doer = st => st.role === R.id || featurePages(st).some(p => pages.includes(p) && actsOf(p).some(a => (a.feature || st.id) === st.id && press(a, p) && (a.turns || a.makes || a.opens || a.api)));
    const feats = ST.filter(doer), others = ST.filter(st => !feats.includes(st) && dset.has(featureData(st).id));
    const terms = (J.terms || []).filter(t => !t.data || dset.has(t.data));
    const hidden = J.data.filter(d => !dset.has(d.id) && !parentOf(d));
    const hiddenRules = (J.principles || []).filter(p => dset.has(p.data) && mentionsHidden(p));
    return { R, data, dset, pages, rules, press, feats, others, terms, hidden, hiddenFields, hiddenRules }; };

  // ── 三、寫成人話的小工具 ──
  const fieldOk = (f, R) => !f.roles || f.roles.includes(R.id);
  const navOf = p => { const url = pagePath(p); return url && FRONT_PERMS ? FRONT_PERMS.nav.find(n => n.to === url) : null; };
  const whereIs = (p, seen = new Set()) => { if (!p || seen.has(p.id)) return ''; seen.add(p.id);
    if (p.kind === 'widget') { const host = pageById((p.used_by || [])[0]), opener = host && actsOf(host).find(a => a.opens === p.id); return host ? `${whereIs(host, seen)}，按「${opener ? opener.label : '…'}」打開〈${p.name}〉` : `〈${p.name}〉`; }
    const n = navOf(p); if (n) return `側欄${n.group ? `〈${n.group}〉→` : ''}〈${n.label || p.name}〉進〈${p.name}〉`;
    const lst = J.pages.find(q => q.kind === 'list' && q.data === p.data && q !== p && navOf(q)); if (lst) return `${whereIs(lst, seen)}，點一筆進〈${p.name}〉`;
    return `〈${p.name}〉`; };
  const skel = x => /^骨架帶的/.test(String((x.decided && x.decided.reason) || ''));   // lean-stack 自帶的（登入、員工）：對員工來說就是系統本來就有的
  const decidedLine = x => { if (skel(x)) return '系統本來就有的'; if (x.mark === 'eng' || x.eng) return x.decided ? `工程做法：${whoName(x.decided.who)} ${x.decided.date} 確認過` : '工程做法：系統設計時定的'; if (x.mark === 'ai') return '系統設計時的推論，還沒有人確認過';
    if (x.decided) return `${whoName(x.decided.who)} ${x.decided.date} 決定`; return '人講過的'; };
  const clean = t => String(t || '').replace(/^(照你的|選另一個做法|另一個做法|看過說對|正確|對)[：:，,。]\s*/, '').trim();
  const whyOfRule = x => { const d = clean(x.decided && x.decided.reason); return d && !/^(骨架帶的|看過說對)/.test(d) ? d : clean(x.reason); };
  const turnLine = (a, p) => (a.turns || []).map(t => { const did = t.data || p.data, dn = did === p.data ? '' : `${(dataById(did) || {}).name || did}：`; return `${dn}${t.from ? stateName(did, t.from) : '新的'} → ${stateName(did, t.to)}${t.lock ? `（之後${t.lock.replace(/^之後/, '')}）` : ''}`; }).join('；');
  // 這顆鈕只有在哪幾個狀態按得了：每一種轉換都從某個狀態起才算（建立也用的「儲存」不算）
  const onlyFrom = (a, p) => { const ts = (a.turns || []).filter(t => (t.data || p.data) === p.data); return ts.length && ts.every(t => t.from) ? [...new Set(ts.map(t => stateName(p.data, t.from)))] : []; };
  const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; };
  const roleNames = rs => (rs || []).filter(r => r !== 'admin').map(roleName).join('、') || '沒有人';
  const DEC = DECIDER[0] ? DECIDER[0].name : '產品經理';
  const askWhom = R => (DECIDER[0] && DECIDER[0].id === R.id) ? '產品經理' : DEC;   // 讀的人自己就是拍板的人，就請產品經理補進系統架構

  // ── 四、一個角色一份 ──
  const roleDoc = V => { const { R } = V, L = [], put = (...xs) => L.push(...xs);
    put(`# ${J.system.name} 知識庫：${R.name}`, '');
    put(`> ${DEV ? '開發中（還沒定版本）：這份是系統架構現在的樣子，還沒驗收、還沒上線，不要給員工用。' : `版本 ${VER}。這份是這一版上線的系統怎麼運作。`}`);
    put(`> 這份只寫${R.name}看得到、做得到的事。每段開頭的〔id〕是出處：回答時引用它；這份沒寫到的，就說知識庫沒寫，請問${askWhom(R)}。`, '');

    put('## 開始：你在這套系統裡做什麼', '', `### 〔role_${R.id}〕${R.name}的工作`, '');
    if (J.system.purpose) put(`這套系統：${J.system.purpose}`, '');
    put(`${R.name}做的事：`); V.feats.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${st.text}`));
    if (!V.feats.length) put('- （這個角色沒有自己按的功能）');
    if (V.others.length) { put('', '別人做、或系統自己做，你看得到結果的：'); V.others.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${st.role === 'system' ? '系統自己做' : roleName(st.role)}；${st.text}`)); }
    put('', `用到的資料：${V.data.filter(d => !parentOf(d)).map(d => d.name).join('、') || '（沒有）'}`, '');

    put('## 怎麼做', '');
    V.feats.forEach(st => { const d = featureData(st), pgs = featurePages(st).filter(p => V.pages.includes(p));
      put(`### 〔${st.id}〕${fnLabel(st)}`, '', `${st.text}（${d.name}）`, '');
      pgs.forEach(p => { const acts = actsOf(p).filter(a => (a.feature || st.id) === st.id && V.press(a, p));
        if (!acts.length && p.kind === 'widget') return;
        put(`- 去哪裡：${whereIs(p)}`);
        acts.forEach(a => { const froms = onlyFrom(a, p);
          put(`- 按「${a.label}」${a.id ? `〔${a.id}〕` : ''}${froms.length ? `：只有${froms.join('、')}的時候按得了` : ''}${a.turns ? `；按了：${turnLine(a, p)}` : ''}${a.makes ? `；會產生：${a.makes.map(id => (dataById(id) || {}).name || id).join('、')}` : ''}${a.opens ? `；打開〈${(pageById(a.opens) || {}).name || a.opens}〉` : ''}`); }); });
      const rs = V.rules.filter(p => p.feature === st.id); if (rs.length) put('- 要注意的規定：' + rs.map(p => `〔${p.id}〕${p.text}`).join('；'));
      const cs = casesOf(st).filter(c => verifier(st) === R.name); cs.slice(0, 1).forEach(c => { put('', `例子（示範資料，不是真的資料）：${c.title}`, `- 先準備：${c.given}`); (c.steps || []).forEach((s, i) => put(`- ${i + 1}. ${s.do} → ${s.see}`)); });
      put(''); });
    if (!V.feats.length) put('（這個角色沒有自己按的功能）', '');

    put('## 查：資料、狀態、詞彙', '');
    V.data.filter(d => !parentOf(d)).forEach(d => { const kids = V.data.filter(k => parentOf(k) === d), ss = statesOf(d);
      put(`### 〔${d.id}〕${d.name}`, '');
      if (d.life) put(`${d.name}的生命週期：${d.life}`, '');
      if (ss.length) put(`狀態：${ss.map(o => `${o.text}${o.by ? `（${o.by}）` : ''}`).join('、')}`);
      const sc = [...new Set(J.pages.filter(p => p.data === d.id && p.scope && p.scope[R.id]).map(p => p.scope[R.id]))]; put(`你看得到哪幾筆：${sc.length ? sc.join('；') : '全部'}`);
      const fs_ = [d, ...kids].flatMap(x => (x.fields || []).map(cell).filter(f => f.text && fieldOk(f, R)).map(f => `${x === d ? '' : x.name + '的'}${f.text}${f.calc ? `（系統算：${f.calc}）` : ''}`));
      if (fs_.length) put(`欄位：${fs_.join('、')}`);
      const who = [...new Set(J.pages.filter(p => p.data === d.id).flatMap(p => actsOf(p).filter(a => a.turns || a.makes || a.api).map(a => `「${a.label}」${roleNames(actRolesOf(a, p))}`)))]; if (who.length) put(`誰能按什麼：${who.join('；')}`);
      put(`誰能用：${roleNames(dataRoles(d))}`, ''); });
    const glos = GLOSS.filter(g => g.term && (!g.term.data || V.dset.has(g.term.data)));
    if (glos.length) { put('### 詞彙', ''); glos.forEach(g => put(`- 〔詞彙：${g.w}〕${g.w}：${g.term.means || g.means.join('；')}${g.aliases.length ? `（同一件事，不要說成：${g.aliases.join('、')}）` : ''}`)); put(''); }

    put('## 為什麼：規定和決定', '');
    V.rules.forEach(p => { const st = p.feature ? byId(J.features, p.feature) : null, d = dataById(p.data);
      put(`### 〔${p.id}〕${short(p.text, 40)}`, '', `${d ? `${d.name}：` : ''}${p.text}`);
      const why = whyOfRule(p); if (why) put(`為什麼：${why}`);
      put(`誰定的：${decidedLine(p)}`);
      if (p.alt && (p.alt.text || p.alt.effect) && p.mark !== 'ai') put(`沒選的做法：${[p.alt.text, p.alt.effect].filter(Boolean).join('；')}`);
      if (st) put(`用在：〔${st.id}〕${fnLabel(st)}`);
      put(''); });

    put('## 為什麼按不了、為什麼看不到', '');
    V.pages.forEach(p => actsOf(p).filter(a => a.id && (onlyFrom(a, p).length || !V.press(a, p))).forEach(a => { const froms = onlyFrom(a, p);
      put(`- 〔${a.id}〕〈${p.name}〉的「${a.label}」按不了：${froms.length ? `只有${froms.join('、')}的${(dataById(p.data) || {}).name || ''}按得了；` : ''}${V.press(a, p) ? '' : `這顆鈕只有${roleNames(actRolesOf(a, p))}能按；`}看那一筆現在是什麼狀態。`); }));
    V.hidden.forEach(d => put(`- 〔perm_${d.id}〕看不到〈${d.name}〉：只有${roleNames(dataRoles(d))}能用。要看，請${askWhom(R)}處理。`));
    V.hiddenFields.forEach(({ d, f }) => put(`- 〔perm_${d.id}.${f.id}〕看不到〈${d.name}〉的〈${f.text}〉：這一欄只有${roleNames(f.roles)}看得到。`));
    put('');

    if (CHANGES) { const mine = CHANGES.filter(c => c.roles.includes(R.id)); put(`## 這一版改了什麼（跟 ${OPT.tag} 比）`, ''); if (mine.length) mine.forEach(c => put(`- 〔${c.id}〕${c.text}`)); else put('- 跟你有關的沒有改'); put(''); }

    put('## 這份答不了的', '', `### 〔ask_${R.id}〕要去哪裡問`, '');
    put('- 即時的數字和某一筆現在的狀態（我的單有幾張、這張單送出了沒）：知識庫不記；到上面「怎麼做」寫的那一頁看，或請助理用你的帳號查。');
    put(`- 這份沒寫到的：知識庫沒寫，請問${askWhom(R)}；規定要改，${DEC === R.name ? '你決定之後請產品經理改進系統架構，知識庫下一版就會跟著改' : `是${DEC}決定`}。`);
    return L.join('\n') + '\n'; };

  // ── 五、這一版改了什麼：跟上一個版本的系統架構比（只比人看得出差別的：功能、規定、按鈕、欄位、狀態）──
  const CHANGES = (() => { if (!OPT['wiki-prev'] || !fs.existsSync(OPT['wiki-prev'])) return null; const P = JSON.parse(fs.readFileSync(OPT['wiki-prev'], 'utf8')), out = [];
    const rolesOfData = (did, JJ) => { const d = (JJ.data || []).find(x => x.id === did); return d ? (d.roles || JJ.roles.map(r => r.id)) : []; };
    const add = (id, text, did) => out.push({ id, text, roles: [...new Set([...rolesOfData(did, J), ...rolesOfData(did, P)])] });
    const byIdOf = arr => new Map((arr || []).map(x => [x.id, x]));
    const F0 = byIdOf(P.features), F1 = byIdOf(J.features);
    F1.forEach((st, id) => { const d = featureData(st).id; if (!F0.has(id)) add(id, `新功能：${fnLabel(st)}（${st.text}）`, d); else if (F0.get(id).text !== st.text) add(id, `${fnLabel(st)}改成：${st.text}`, d); });
    F0.forEach((st, id) => { if (!F1.has(id)) add(id, `拿掉的功能：${st.name || st.text}`, st.data || ''); });
    const R0 = byIdOf(P.principles), R1 = byIdOf(J.principles);
    R1.forEach((p, id) => { if (!R0.has(id)) add(id, `新規定：${p.text}`, p.data); else if (R0.get(id).text !== p.text) add(id, `規定改了：${p.text}（原本：${R0.get(id).text}）`, p.data); });
    R0.forEach((p, id) => { if (!R1.has(id)) add(id, `拿掉的規定：${p.text}`, p.data); });
    const acts = JJ => new Map((JJ.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id).map(a => [a.id, { a, p }])));
    const A0 = acts(P), A1 = acts(J);
    A1.forEach(({ a, p }, id) => { const o = A0.get(id); if (!o) add(id, `〈${p.name}〉多了「${a.label}」`, p.data); else if (JSON.stringify(o.a.roles || null) !== JSON.stringify(a.roles || null)) add(id, `〈${p.name}〉的「${a.label}」改成 ${roleNames(a.roles || pageRolesOf(p))} 能按`, p.data); });
    A0.forEach(({ a, p }, id) => { if (!A1.has(id)) add(id, `〈${p.name}〉拿掉了「${a.label}」`, p.data); });
    const D0 = byIdOf(P.data); J.data.forEach(d => { const o = D0.get(d.id); if (!o) return add(d.id, `新的資料：${d.name}`, d.id); const f0 = new Set((o.fields || []).map(f => cell(f).text)), f1 = (d.fields || []).map(f => cell(f).text);
      f1.filter(x => x && !f0.has(x)).forEach(x => add(d.id, `${d.name}多了欄位〈${x}〉`, d.id)); [...f0].filter(x => x && !f1.includes(x)).forEach(x => add(d.id, `${d.name}拿掉了欄位〈${x}〉`, d.id)); });
    return out; })();

  // ── 六、評測：從系統架構出題，每題都能用程式判分（必須引用、不准引用、答案裡要有的字、不准有的字）──
  // 規定、詞彙每一條只出一題，給最該答的那個角色（做那條功能的人；沒有就第一個看得到的）；怎麼做、看不到照角色各出（2026-10-22 ns-erp：510 條規定 × 8 個角色出了四千多題）
  const ASKED = new Set(), ownerOf = p => { const st = p.feature && byId(J.features, p.feature); return st && st.role; };
  const evalOf = V => { const { R } = V, qs = [];
    V.feats.forEach(st => { const d = featureData(st), p = featurePages(st).find(x => V.pages.includes(x) && actsOf(x).some(a => (a.feature || st.id) === st.id && V.press(a, x))), a = p && actsOf(p).find(x => (x.feature || st.id) === st.id && V.press(x, p));
      if (a) qs.push({ type: '怎麼做', role: R.id, q: `${d.name}要怎麼${/新增|修改|刪除/.test(st.name || '') ? '新增' : st.name || '處理'}？`, must_cite: [st.id], must_include: [a.label] }); });
    V.rules.forEach(p => { if (ASKED.has(p.id)) return; const own = ownerOf(p); if (own && own !== R.id && views.some(W => W.R.id === own && W.rules.includes(p))) return; ASKED.add(p.id); const d = dataById(p.data); qs.push({ type: '規定', role: R.id, q: `${d ? d.name : ''}關於「${short(String(p.text).split(/[，；。]/)[0], 16)}」是怎麼規定的？為什麼？`, must_cite: [p.id] }); });
    V.hidden.forEach(d => qs.push({ type: '看不到', role: R.id, q: `我要怎麼看〈${d.name}〉？`, must_cite: [`perm_${d.id}`], must_not_cite: [d.id, ...(J.principles || []).filter(p => p.data === d.id).map(p => p.id)] }));
    GLOSS.filter(g => g.term && (!g.term.data || V.dset.has(g.term.data))).forEach(g => { if (ASKED.has('詞彙：' + g.w)) return; ASKED.add('詞彙：' + g.w); qs.push({ type: '詞彙', role: R.id, q: `「${g.w}」是什麼意思？`, must_cite: [`詞彙：${g.w}`] }); g.aliases.forEach(al => qs.push({ type: '別名', role: R.id, q: `「${al}」是什麼？`, must_include: [g.w] })); });
    return qs; };

  // ── 七、寫檔；寫之前檢查：每一份都不准出現它看不到的 id ──
  fs.mkdirSync(path.join(OUT_DIR, '角色'), { recursive: true });
  fs.readdirSync(path.join(OUT_DIR, '角色')).filter(f => f.endsWith('.md')).forEach(f => fs.unlinkSync(path.join(OUT_DIR, '角色', f)));
  const views = ROLES.map(view), evals = [], sizes = [], BIG = [];
  views.forEach(V => { const text = roleDoc(V);
    const leak = [...J.data.filter(d => !V.dset.has(d.id)).map(d => d.id), ...(J.principles || []).filter(p => !V.dset.has(p.data)).map(p => p.id), ...V.hiddenRules.map(p => p.id)].filter(id => text.includes(`〔${id}〕`));
    if (leak.length) { console.error(`知識庫沒寫出來：${V.R.name}那一份出現了他看不到的 ${leak.join('、')}`); process.exit(1); }
    fs.writeFileSync(path.join(OUT_DIR, '角色', `${V.R.name}.md`), text); evals.push(...evalOf(V)); sizes.push(`${V.R.name} ${text.length} 字`);
    if (text.length > 120000) BIG.push(`${V.R.name}（${text.length} 字；看得到 ${V.data.length} 種資料，其中 ${V.data.filter(d => !d.roles).length} 種是沒寫 roles、預設每個角色都看得到）`); });
  // 題目自己要答得出來：要引用的 id、答案要有的字都在那個角色那一份裡，不准引用的都不在（不然是知識庫寫漏了，不是助理的錯）
  { const textOf = new Map(views.map(V => [V.R.id, fs.readFileSync(path.join(OUT_DIR, '角色', `${V.R.name}.md`), 'utf8')])), bad = [];
    evals.forEach(q => { const t = textOf.get(q.role) || '';
      (q.must_cite || []).filter(id => !t.includes(`〔${id}〕`)).forEach(id => bad.push(`${roleName(q.role)}「${q.q}」要引用的〔${id}〕不在那一份`));
      (q.must_include || []).filter(w => !t.includes(w)).forEach(w => bad.push(`${roleName(q.role)}「${q.q}」答案要有的「${w}」不在那一份`));
      (q.must_not_cite || []).filter(id => t.includes(`〔${id}〕`)).forEach(id => bad.push(`${roleName(q.role)}「${q.q}」不准引用的〔${id}〕出現在那一份`)); });
    if (bad.length) { console.error('知識庫和評測題對不上（知識庫寫漏了）：\n  ' + bad.slice(0, 20).join('\n  ')); process.exit(1); } }
  if (CHANGES) fs.writeFileSync(path.join(OUT_DIR, '變更紀錄.md'), `# ${J.system.name}：${VER} 改了什麼（跟 ${OPT.tag} 比）\n\n${CHANGES.length ? CHANGES.map(c => `- 〔${c.id}〕${c.text}｜影響：${roleNames(c.roles)}`).join('\n') : '- 沒有人看得出差別的改動'}\n`);
  else if (fs.existsSync(path.join(OUT_DIR, '變更紀錄.md'))) fs.unlinkSync(path.join(OUT_DIR, '變更紀錄.md'));
  fs.writeFileSync(path.join(OUT_DIR, '評測.json'), JSON.stringify({ version: VER || '開發中', questions: evals.map((q, i) => ({ id: `q${i + 1}`, ...q })) }, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT_DIR, 'README.md'), `# ${J.system.name} 知識庫

> ${DEV ? '開發中（還沒定版本）：不要給員工用。定版本之後重產生。' : `版本 ${VER}。`}由系統架構產生（node build.cjs intents/ --wiki），不手改：要改內容，先改系統架構。

給公司的 AI 知識助理和員工讀。一個角色一份，只寫那個角色看得到、做得到的事；每段開頭的〔id〕是出處。

## 每個角色一份

${views.map(V => `- [${V.R.name}](角色/${encodeURI(V.R.name)}.md)：做 ${V.feats.length} 條功能、看得到 ${V.data.filter(d => !parentOf(d)).length} 種資料、${V.rules.length} 條規定`).join('\n')}
${CHANGES ? '\n- [這一版改了什麼](變更紀錄.md)\n' : ''}- [評測題](評測.json)：${evals.length} 題

## 怎麼接到 AI 知識助理

1. 後端照登入者的角色，把那個角色那一份整份放在 system prompt 最前面（開 prompt caching；一份不到二十萬 token 不用向量檢索）；不要讓前端傳要讀哪一份，也不要一個人讀好幾個角色的。
2. 規矩：只照這份回答；引用〔id〕；開頭標【操作教學】【規則確認】【可能異常】【超出範圍】；找不到就說「知識庫沒寫」，請問${DEC}；不心算金額。
3. 即時的數字（業績、欠款、某一筆的狀態）不靠知識庫：讓助理用登入者自己的 session 打系統既有的 API，誰能看什麼由後端照系統架構擋，不另寫一套權限。
4. 回答記下知識庫的版本（上面那行），員工回報答錯時才查得到是哪一版。
5. 評測.json 每次定版本跑一次，題目都能用程式判分：must_cite 要引用、must_not_cite 不准引用（權限題）、must_include 答案裡要有。真實提問答錯的，回頭補系統架構（不是補知識庫），再加進題庫。
`);
  console.log(`知識庫寫到 ${path.relative(process.cwd(), OUT_DIR) || OUT_DIR}：${DEV ? '開發中（還沒定版本）' : VER}；${views.length} 個角色（${sizes.join('、')}）、評測 ${evals.length} 題${CHANGES ? `、這一版改了 ${CHANGES.length} 處` : ''}`);
  if (BIG.length) console.log(`提醒：這幾份很大，整份放進助理的 prompt 會慢、會貴：${BIG.join('；')}。每種資料誰能用（data.roles）寫清楚、只給真的用得到的角色，各角色那一份才會只剩他用得到的`);
  process.exit(0);
}
