'use strict';
// --wiki：給公司 AI 知識助理和員工讀的知識庫（2026-10-22 使用者：人、AI coding agent、AI 知識助理三種讀者，各從系統架構產生一份，不各自手寫；
//   ns-erp 手寫 wiki 抽查 40 條 30 條跟程式不一致、助理不附出處、業務也讀得到財務規則）。
//   一、只產生定版本的那一版：最新的版本號（--tag vN 指定別的），還沒定過版本就產生開發中的，每份檔頭和第一行都寫明。
//   二、照角色分份，白名單：每一段只從那個角色看得到的資料、欄位、功能、規定、詞彙產生；寫檔前把每一個〔id〕對一次白名單，對不上整批不寫。
//       看得到＝資料的 roles 有他、從屬的資料連母資料也要看得到；規定、詞彙寫了 roles 就照它（講到只給某些角色看的欄位的，一定要寫）。
//       系統外的角色（outside）不出員工的知識庫；管理員是系統帳號，也不出。
//   三、照 Diátaxis 分段：開始（你在這套系統做什麼、你要的產出在哪看）、怎麼做、查、為什麼、為什麼按不了／看不到、這一版改了什麼、答不了的。
//   四、每段開頭〔id〕是出處，助理回答要引用它；每段自己讀得懂。
//   五、評測.json：自動出題、都能用程式判分；題目要答得出來（自檢），不另做 FAQ。
//   輸出到 intents/知識庫/（json 的 code.wiki 可以改）：README.md、角色/<角色 id>.md、評測.json。先寫到暫存資料夾、全部檢查過才換上去。
if (OPT.wiki) {
  const OUT_DIR = OPT['wiki-out'] || path.join(ROOT || path.dirname(src), (J.code && J.code.wiki) || path.join(path.relative(ROOT || path.dirname(src), path.dirname(path.resolve(src))), '知識庫'));

  // ── 一、在哪一版上產生：把那一版 git archive 出來，用這支產生器在那份上跑 ──
  if (!OPT['wiki-here']) {
    const isVer = n => /^v\d+$/.test(n), tag = OPT.tag || (LIVE && LIVE.name) || null;
    if (OPT.tag && !TAGS.some(t => t.name === OPT.tag)) { console.error(`沒有版本 ${OPT.tag}：版本號是 v 加數字，有的是 ${TAGS.map(t => t.name).join('、') || '（還沒定過版本）'}`); process.exit(1); }
    if (tag && isVer(tag)) {
      const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ids-wiki-')); let status = 1;
      try {
        execFileSync('tar', ['-x', '-C', tmp], { input: execFileSync('git', ['archive', tag], { cwd: ROOT, maxBuffer: 1 << 30 }) });
        if (!fs.existsSync(path.join(tmp, REL_JSON))) { console.error(`${tag} 那一版還沒有系統架構（${REL_JSON}）：知識庫要從有系統架構的版本產生`); }
        else {
          const t = TAGS.find(x => x.name === tag), i = TAGS.indexOf(t), prev = i > 0 ? TAGS[i - 1] : null, extra = [];
          if (prev) { const pa = archAt(prev.name), pj = pa && JSON.stringify(pa); if (pj) { fs.writeFileSync(path.join(tmp, '.prev.json'), pj); extra.push('--wiki-prev', path.join(tmp, '.prev.json'), '--tag', prev.name); } }
          const commit = (git(['rev-parse', '--short', `${tag}^{commit}`]) || '').trim();
          const r = require('child_process').spawnSync('node', [GEN_FILES[0], path.join(tmp, path.dirname(REL_JSON)), '--wiki', '--wiki-here', '--wiki-out', OUT_DIR, '--wiki-label', `${tag}${t.title && t.title !== tag ? `（${t.title}）` : ''}`, '--wiki-date', t.date || '', '--wiki-commit', commit, ...extra], { stdio: 'inherit' });
          status = r.status || 0; }
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
      process.exit(status);   // 先清掉暫存資料夾再結束（2026-10-22 稽核：在 try 裡 exit，finally 不會跑）
    }
  }
  const VER = OPT['wiki-label'] ? `${OPT['wiki-label']}${OPT['wiki-date'] ? `・${OPT['wiki-date']} 定版本` : ''}${OPT['wiki-commit'] ? `・commit ${OPT['wiki-commit']}` : ''}` : null;
  const DEV = !VER;   // 還沒定過版本：開發中的樣子

  // ── 二、誰看得到什麼 ──
  const ROLES = J.roles.filter(r => r.id !== 'admin' && !r.outside);
  const DEC = DECIDER[0] ? DECIDER[0].name : '產品經理';
  const restricted = d => (d.fields || []).map(cell).filter(f => f.text && f.roles);   // 只給某些角色看的欄位
  const mentions = (txt, f) => f.text.length >= 2 && String(txt || '').includes(f.text);
  const view = R => { const has = rs => (rs || []).includes(R.id);
    // 資料：roles 有他，從屬的連母資料也要看得到（2026-10-22 稽核：母資料只給老闆、品項沒寫 roles，業務照樣讀到品項的規定）
    const seeData = (d, seen = new Set()) => { if (!d || seen.has(d.id)) return false; seen.add(d.id); const p = parentOf(d); return has(dataRoles(d)) && (!p || seeData(p, seen)); };
    const data = J.data.filter(d => seeData(d)), dset = new Set(data.map(d => d.id));
    const hiddenFields = data.flatMap(d => restricted(d).filter(f => !has(f.roles)).map(f => ({ d, f })));
    const fieldOk = (d, f) => !f.roles || has(f.roles);
    const pageRoles = p => p.roles || dataRoles(dataById(p.data) || {}), actRoles = (a, p) => a.roles || pageRoles(p);
    const pages = J.pages.filter(p => dset.has(p.data) && has(pageRoles(p)));
    const press = (a, p) => has(actRoles(a, p));
    // 規定：資料看得到；寫了 roles 照它；沒寫的，講到他看不到的欄位就不放（產生器另外擋：講到只給某些角色看的欄位的規定要寫 roles）；工程做法是給工程師的，不放
    const ruleOk = p => dset.has(p.data) && ruleKind(p) !== '工程做法' && (p.roles ? has(p.roles) : !hiddenFields.some(({ d, f }) => d.id === p.data && [p.text, p.reason, p.decided && p.decided.reason, p.alt && p.alt.text, p.alt && p.alt.effect].some(t => mentions(t, f))));
    const heldIds = new Set(ST.filter(st => st.hold).map(st => st.id)), rules = (J.principles || []).filter(p => ruleOk(p) && !heldIds.has(p.feature));
    // 按鈕屬於哪條功能：寫了 feature 就是它；沒寫的（儲存、新增這種）算那種資料的「新增、修改、刪除」（2026-10-22 稽核：沒寫 feature 的鈕被算到整頁每一條功能）
    const owns = (a, p, st) => a.feature ? a.feature === st.id : st.id === `feature_${p.data}` && (!!a.opens || /儲存|新增|刪除|修改|編輯/.test(a.label || ''));   // 匯出、列印這種便利的鈕不算
    const doer = st => dset.has(featureData(st).id) && (st.role === R.id || featurePages(st).some(p => pages.includes(p) && actsOf(p).some(a => owns(a, p, st) && press(a, p))));
    // 先不上的功能這一版沒有：不寫進怎麼做、別人做的，它自己的規定也不寫（2026-10-22 走一遍：教練被叫去按還沒做的「取消」）
    const live = st => !st.hold, feats = ST.filter(st => live(st) && doer(st)), others = ST.filter(st => live(st) && !feats.includes(st) && dset.has(featureData(st).id)), held = ST.filter(st => st.hold && dset.has(featureData(st).id));
    const termOk = t => (!t.data || dset.has(t.data)) && (t.roles ? has(t.roles) : !hiddenFields.some(({ f }) => mentions(t.means, f) || mentions(t.text, f)));
    const glos = GLOSS.filter(g => g.term && termOk(g.term));
    const hidden = J.data.filter(d => !dset.has(d.id) && !parentOf(d));
    return { R, has, data, dset, pages: pages.filter(p => (J.features || []).some(st => !st.hold && (st.pages || []).includes(p.id)) || !(J.features || []).some(st => (st.pages || []).includes(p.id))), press, owns, rules, feats, others, held, glos, hidden, hiddenFields, fieldOk, actRoles, pageRoles }; };

  // ── 三、寫成人話的小工具 ──
  const navOf = p => { const url = pagePath(p); return url && FRONT_PERMS ? FRONT_PERMS.nav.find(n => n.to === url) : null; };
  const whereIs = (p, seen = new Set()) => { if (!p || seen.has(p.id)) return ''; seen.add(p.id);
    if (p.kind === 'widget') { const host = pageById((p.used_by || [])[0]), opener = host && actsOf(host).find(a => a.opens === p.id); return host ? `${whereIs(host, seen)}，按「${opener ? opener.label : '…'}」打開〈${p.name}〉` : `〈${p.name}〉`; }
    const n = navOf(p); if (n) return `側欄${n.group ? `〈${n.group}〉→` : ''}〈${n.label || p.name}〉進〈${p.name}〉`;
    const lst = J.pages.find(q => q.kind === 'list' && q.data === p.data && q !== p && navOf(q)); if (lst) return `${whereIs(lst, seen)}，點一筆進〈${p.name}〉`;
    return `〈${p.name}〉`; };
  const skel = x => /^骨架帶的/.test(String((x.decided && x.decided.reason) || ''));   // lean-stack 自帶的（登入、員工）：對員工來說就是系統本來就有的
  const who = w => w === 'pm' ? '產品經理' : roleName(w);
  const decidedLine = x => { if (skel(x)) return '系統本來就有的'; if (x.mark === 'ai') return '系統設計時的推論，還沒有人確認過';
    if (x.decided) return `${who(x.decided.who)} ${x.decided.date} 決定`; return '人講過的'; };
  const clean = t => String(t || '').replace(/^(照你的|選另一個做法|另一個做法|看過說對|正確|對)[：:，,。]\s*/, '').trim();
  const whyOfRule = x => { const d = clean(x.decided && x.decided.reason); return d && !/^(骨架帶的|看過說對)/.test(d) ? d : clean(x.reason); };
  // 這顆鈕只有在哪幾個狀態按得了：每一種轉換都從某個狀態起才算（建立也用的「儲存」不算）
  const onlyFrom = (a, p) => { const ts = (a.turns || []).filter(t => (t.data || p.data) === p.data); return ts.length && ts.every(t => t.from) ? [...new Set(ts.map(t => stateName(p.data, t.from)))] : []; };
  const turnLine = (a, p) => (a.turns || []).map(t => { const did = t.data || p.data, dn = did === p.data ? '' : `${(dataById(did) || {}).name || did}：`; return `${dn}${t.from ? stateName(did, t.from) : '新的'} → ${stateName(did, t.to)}${t.lock ? `（之後${t.lock.replace(/^之後/, '')}）` : ''}`; }).join('；');
  const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; };
  const roleNames = rs => (rs || []).filter(r => r !== 'admin').map(roleName).join('、') || '沒有人';
  const askWhom = R => (DECIDER[0] && DECIDER[0].id === R.id) ? '產品經理' : DEC;   // 讀的人自己就是拍板的人，就請產品經理補進系統架構
  // 示範的例子：驗收案例裡給測試用的步驟（換帳號、用網址進、seed）員工用不到，拿掉
  const TEST_STEP = /網址|登出|登入|帳號|seed|重新整理|重建/;
  const exampleOf = c => { const steps = (c.steps || []).filter(s => !TEST_STEP.test(s.do)); if (steps.length < 2) return null;
    return [`例子（示範資料，不是真的資料）：${c.title}`, ...steps.map((s, i) => `- ${i + 1}. ${s.do} → ${s.see}`)]; };   // 先準備是 seed 的資料（可能有別人的電話），不放

  // ── 四、這一版改了什麼：跟上一個版本的系統架構比；每一條記它關於哪種資料、哪一條規定、哪個欄位，照角色過濾 ──
  const CHANGES = (() => { if (!OPT['wiki-prev'] || !fs.existsSync(OPT['wiki-prev'])) return null; const P = JSON.parse(fs.readFileSync(OPT['wiki-prev'], 'utf8')), out = [];
    const add = (id, text, about) => out.push({ id, text, ...about });
    const byIdOf = arr => new Map((arr || []).map(x => [x.id, x]));
    const dataOfFeat = (st, JJ) => { if (st.data) return st.data; const pg = (st.pages || []).map(id => (JJ.pages || []).find(p => p.id === id)).filter(Boolean); return ((pg.find(p => p.kind !== 'widget') || pg[0]) || {}).data || null; };
    const F0 = byIdOf(P.features), F1 = byIdOf(J.features);
    F1.forEach((st, id) => { const d = dataOfFeat(st, J), o = F0.get(id); if (!o) add(id, `新功能：${fnLabel(st)}（${st.text}）`, { data: d });
      else { if (o.text !== st.text) add(id, `${fnLabel(st)}改成：${st.text}`, { data: d }); if (o.role !== st.role) add(id, `${fnLabel(st)}改由${st.role === 'system' ? '系統自己' : roleName(st.role)}做（原本是${o.role === 'system' ? '系統' : roleName(o.role)}）`, { data: d }); } });
    F0.forEach((st, id) => { if (!F1.has(id)) add(id, `拿掉的功能：${st.name || st.text}`, { data: dataOfFeat(st, P) }); });
    const R0 = byIdOf(P.principles), R1 = byIdOf(J.principles);
    R1.forEach((p, id) => { const o = R0.get(id); if (!o) add(id, `新規定：${p.text}`, { data: p.data, rule: p }); else if (o.text !== p.text) add(id, `規定改了：${p.text}（原本：${o.text}）`, { data: p.data, rule: p, old: o }); });
    R0.forEach((p, id) => { if (!R1.has(id)) add(id, `拿掉的規定：${p.text}`, { data: p.data, rule: p }); });
    const acts = JJ => new Map((JJ.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id).map(a => [a.id, { a, p }])));
    const A0 = acts(P), A1 = acts(J);
    A1.forEach(({ a, p }, id) => { const o = A0.get(id); if (!o) return add(id, `〈${p.name}〉多了「${a.label}」`, { data: p.data });
      if (o.a.label !== a.label) add(id, `〈${p.name}〉的「${o.a.label}」改名「${a.label}」`, { data: p.data });
      if (JSON.stringify(o.a.roles || null) !== JSON.stringify(a.roles || null)) add(id, `〈${p.name}〉的「${a.label}」改成${roleNames(a.roles || dataRoles(dataById(p.data) || {}))}能按`, { data: p.data }); });
    A0.forEach(({ a, p }, id) => { if (!A1.has(id)) add(id, `〈${p.name}〉拿掉了「${a.label}」`, { data: p.data }); });
    const P0 = byIdOf(P.pages); J.pages.forEach(p => { const o = P0.get(p.id); if (o && JSON.stringify(o.scope || {}) !== JSON.stringify(p.scope || {})) (J.roles || []).forEach(r => { const a = (o.scope || {})[r.id], b = (p.scope || {})[r.id]; if (a !== b) add(`${p.data}`, `${r.name}在〈${p.name}〉看得到的改成：${b || '全部'}（原本：${a || '全部'}）`, { data: p.data, onlyRole: r.id }); }); });
    const D0 = byIdOf(P.data); J.data.forEach(d => { const o = D0.get(d.id); if (!o) return add(d.id, `新的資料：${d.name}`, { data: d.id });
      const f0 = new Map((o.fields || []).map(cell).map(f => [f.id || f.text, f])), f1 = (d.fields || []).map(cell);
      f1.forEach(f => { const g = f0.get(f.id || f.text); if (!g) add(d.id, `${d.name}多了欄位〈${f.text}〉`, { data: d.id, field: f }); else if (JSON.stringify(g.roles || null) !== JSON.stringify(f.roles || null)) add(d.id, `${d.name}的〈${f.text}〉改成${f.roles ? roleNames(f.roles) + '才看得到' : '大家都看得到'}`, { data: d.id, field: f, perm: true }); });
      [...f0.values()].filter(g => !f1.some(f => (f.id || f.text) === (g.id || g.text))).forEach(g => add(d.id, `${d.name}拿掉了欄位〈${g.text}〉`, { data: d.id, field: g }));
      const s0 = statesOf(o).map(x => x.text), s1 = statesOf(d).map(x => x.text);
      s1.filter(x => !s0.includes(x)).forEach(x => add(d.id, `${d.name}多了狀態〈${x}〉`, { data: d.id })); s0.filter(x => !s1.includes(x)).forEach(x => add(d.id, `${d.name}拿掉了狀態〈${x}〉`, { data: d.id })); });
    return out; })();
  // 一個角色看得到哪幾條改動：那種資料他看得到；規定照 ruleOk（舊的、新的都要看得到）；欄位他看得到（改權限的那一條，兩邊都講）
  const changesFor = V => !CHANGES ? null : CHANGES.filter(c => { if (c.onlyRole && c.onlyRole !== V.R.id) return false; if (c.data && !V.dset.has(c.data)) return false;
    if (c.rule) { const ok = p => ruleKind(p) !== '工程做法' && (p.roles ? V.has(p.roles) : !V.hiddenFields.some(({ d, f }) => d.id === p.data && mentions(p.text, f))); return ok(c.rule) && (!c.old || ok(c.old)); }
    if (c.field && !c.perm && c.field.roles && !V.has(c.field.roles)) return false; return true; });

  // ── 五、一個角色一份 ──
  const roleDoc = V => { const { R } = V, L = [], put = (...xs) => L.push(...xs);
    put('---', `system: ${J.system.name}`, `role: ${R.id}`, `role_name: ${R.name}`, `version: ${DEV ? '開發中' : VER}`, `for_employees: ${DEV ? 'false' : 'true'}`, '---', '');
    put(`# ${J.system.name} 知識庫：${R.name}`, '');
    put(`> ${DEV ? '開發中（還沒定版本）：這份是系統架構現在的樣子，還沒驗收，不要給員工用。' : `版本 ${VER}。這份是這一版的系統怎麼運作。`}`);
    put(`> 這份只寫${R.name}看得到、做得到的事。每段開頭的〔id〕是出處：回答時引用它；這份沒寫到的，就說知識庫沒寫，請問${askWhom(R)}。產品經理是決定這套系統怎麼做的人，最後拍板的是${DEC}。`, '');

    put('## 開始：你在這套系統裡做什麼', '', `### 〔role_${R.id}〕${R.name}的工作`, '');
    if (J.system.purpose) put(`這套系統：${J.system.purpose}`, '');
    put(`${R.name}做的事：`); V.feats.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${st.text}`)); if (!V.feats.length) put('- （這個角色沒有自己按的功能）');
    if (V.others.length) { put('', '別人做、或系統自己做，你看得到結果的：'); V.others.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${st.role === 'system' ? '系統自己做' : roleName(st.role)}；${st.text}`)); }
    if (V.held.length) { put('', '這一版還沒有的（先不上，下一版之後才有；問到就說還沒有）：'); V.held.forEach(st => put(`- ${fnLabel(st)}：${st.text}`)); }
    put('', `用到的資料：${V.data.filter(d => !parentOf(d)).map(d => d.name).join('、') || '（沒有）'}`, '');
    // 你要的產出在哪看：意圖的產出就是系統存在的理由，誰來使用就是這個角色時寫出來（2026-10-22 稽核：業務找不到要跟進的清單在哪）
    OUTPUT_CASES.filter(o => o.x.who === R.id).forEach(o => { const c = o.cs[0], pg = c && pageById(c.page);
      put(`### 〔intent_${o.n}〕你要的產出：${o.x.output}`, '', `你的工作：${o.x.job}。`);
      if (pg && V.pages.includes(pg)) put(`去哪裡看：${whereIs(pg)}`);
      if (c) { const ex = exampleOf(c); if (ex) put('', ...ex); }
      put(''); });

    put('## 怎麼做', '');
    V.feats.forEach(st => { const d = featureData(st), pgs = featurePages(st).filter(p => V.pages.includes(p));
      put(`### 〔${st.id}〕${fnLabel(st)}`, '', `${st.text}（${d.name}）`, '');
      if (!pgs.some(p => actsOf(p).some(a => V.owns(a, p, st) && V.press(a, p)))) pgs.filter(p => p.kind !== 'widget').forEach(p => put(`- 去哪裡看：${whereIs(p)}`));
      pgs.forEach(p => { const acts = actsOf(p).filter(a => V.owns(a, p, st) && V.press(a, p)); if (!acts.length) return;
        put(`- 去哪裡：${whereIs(p)}`);
        acts.forEach(a => { const froms = onlyFrom(a, p);
          put(`- 按「${a.label}」${a.id ? `〔${a.id}〕` : ''}${froms.length ? `：只有${froms.join('、')}的時候按得了` : ''}${a.turns ? `；按了：${turnLine(a, p)}` : ''}${a.makes ? `；會產生：${a.makes.map(id => (dataById(id) || {}).name || id).join('、')}` : ''}${a.opens ? `；打開〈${(pageById(a.opens) || {}).name || a.opens}〉` : ''}`); }); });
      // 修改：增刪改的功能，對話框或詳細頁是從列表點一筆進去改的
      if (st.id === `feature_${d.id}` && /修改/.test(st.name || '')) { const ed = pgs.find(p => p.kind === 'widget' || p.kind === 'detail'), lst = pgs.find(p => p.kind === 'list'); if (ed && lst) put(`- 修改：在〈${lst.name}〉點那一筆，打開〈${ed.name}〉改，改完按「儲存」`); }
      const rs = V.rules.filter(p => p.feature === st.id); if (rs.length) put('- 要注意的規定：' + rs.map(p => `〔${p.id}〕${p.text}`).join('；'));
      casesOf(st).filter(c => !c.intent && verifier(st) === R.name).slice(0, 1).forEach(c => { const ex = exampleOf(c); if (ex) put('', ...ex); });
      put(''); });
    if (!V.feats.length) put('（這個角色沒有自己按的功能）', '');

    put('## 查：資料、狀態、詞彙', '');
    V.data.filter(d => !parentOf(d)).forEach(d => { const kids = V.data.filter(k => parentOf(k) === d), ss = statesOf(d);
      put(`### 〔${d.id}〕${d.name}`, '');
      if (d.life && !restricted(d).some(f => !V.fieldOk(d, f) && mentions(d.life, f))) put(`${d.name}的生命週期：${d.life}`, '');
      if (ss.length) put(`狀態：${ss.map(o => `${o.text}${o.by ? `（${o.by}）` : ''}`).join('、')}`);
      const sc = [...new Set(J.pages.filter(p => p.data === d.id && p.scope && p.scope[R.id]).map(p => p.scope[R.id]))]; put(`你看得到哪幾筆：${sc.length ? sc.join('；') : '全部'}`);
      const fs_ = [d, ...kids].flatMap(x => (x.fields || []).map(cell).filter(f => f.text && V.fieldOk(x, f)).map(f => `${x === d ? '' : x.name + '的'}${f.text}${f.calc ? `（系統算：${f.calc}）` : ''}`));
      if (fs_.length) put(`欄位：${fs_.join('、')}`);
      const can = [...new Set(J.pages.filter(p => p.data === d.id && V.pages.includes(p)).flatMap(p => actsOf(p).filter(a => a.turns || a.makes || a.api).map(a => `「${a.label}」${roleNames(V.actRoles(a, p))}`)))]; if (can.length) put(`誰能按什麼：${can.join('；')}`);
      put(`誰能用：${roleNames(dataRoles(d))}`, ''); });
    if (V.glos.length) { put('### 詞彙', ''); V.glos.forEach(g => put(`- 〔詞彙：${g.w}〕${g.w}：${g.term.means || g.means.join('；')}${g.aliases.length ? `（同一件事，不要說成：${g.aliases.join('、')}）` : ''}`)); put(''); }

    put('## 為什麼：規定和決定', '');
    V.rules.forEach(p => { const st = p.feature ? byId(J.features, p.feature) : null, d = dataById(p.data);
      put(`### 〔${p.id}〕${short(p.text, 40)}`, '', `${d ? `${d.name}：` : ''}${p.text}`);
      const why = whyOfRule(p); if (why && why !== p.text) put(`為什麼：${why}`);
      put(`誰定的：${decidedLine(p)}`);
      if (p.alt && (p.alt.text || p.alt.effect) && p.mark !== 'ai') put(`沒選的做法：${[p.alt.text, p.alt.effect].filter(Boolean).join('；')}`);
      if (st) put(`用在：〔${st.id}〕${fnLabel(st)}`);
      put(''); });

    put('## 為什麼按不了、為什麼看不到', '');
    V.pages.forEach(p => actsOf(p).filter(a => a.id && (onlyFrom(a, p).length || !V.press(a, p))).forEach(a => { const froms = onlyFrom(a, p);
      put(`- 〔${a.id}〕〈${p.name}〉的「${a.label}」按不了：${froms.length ? `只有${froms.join('、')}的${(dataById(p.data) || {}).name || ''}按得了；` : ''}${V.press(a, p) ? '' : `這顆鈕只有${roleNames(V.actRoles(a, p))}能按；`}看那一筆現在是什麼狀態。`); }));
    // 進了某個狀態之後不能改什麼（lock）：儲存、刪除為什麼灰掉
    V.pages.forEach(p => actsOf(p).filter(a => a.id && (a.turns || []).some(t => t.lock && (t.data || p.data) === p.data)).forEach(a => a.turns.filter(t => t.lock && (t.data || p.data) === p.data).forEach(t => put(`- 〔${a.id}〕${(dataById(p.data) || {}).name || ''}是${stateName(p.data, t.to)}之後：${t.lock.replace(/^之後/, '')}`))));
    V.hidden.forEach(d => put(`- 〔perm_${d.id}〕看不到〈${d.name}〉：只有${roleNames(dataRoles(d))}能用。要看，請${askWhom(R)}處理。`));
    V.hiddenFields.forEach(({ d, f }) => put(`- 〔perm_${d.id}.${f.id || f.text}〕看不到〈${d.name}〉的〈${f.text}〉：這一欄只有${roleNames(f.roles)}看得到。`));
    put('');

    const mine = changesFor(V); if (mine) { put(`## 這一版改了什麼（跟 ${OPT.tag} 比）`, ''); if (mine.length) mine.forEach(c => put(`- 〔${c.id}〕${c.text}`)); else put('- 跟你有關的沒有改'); put(''); }

    put('## 這份答不了的', '', `### 〔ask_${R.id}〕要去哪裡問`, '');
    put('- 即時的數字和某一筆現在的狀態（我的單有幾張、這張單送出了沒）：知識庫不記；到上面「怎麼做」寫的那一頁看，或請助理用你的帳號查。');
    put(`- 這份沒寫到的：知識庫沒寫，請問${askWhom(R)}；規定要改，${DEC === R.name ? '你決定之後請產品經理改進系統架構，知識庫下一版就會跟著改' : `是${DEC}決定`}。`);
    // 分了模組：規定照它屬於哪一塊，由那一塊的負責人決定（2026-10-23：模組就是問誰的依據，知識庫也照它指人）；只列這個角色看得到資料的那幾塊
    { const ms = MODS.filter(m => V.data.some(d => modOf(d) === m)); if (ms.length) put(`- 規定是誰決定的，照它屬於哪一塊：${ms.map(m => `${m.name}的規定是${ownerSay(m)}決定`).join('；')}。`); }
    return L.join('\n') + '\n'; };

  // ── 六、評測：從系統架構出題，每題都能用程式判分（必須引用、不准引用、答案裡要有的字）──
  //   規定、詞彙每一條只出一題，給最該答的那個角色（做那條功能的人；系統自己做的給用那種資料做事的人）；怎麼做、看不到照角色各出
  const views = ROLES.map(view), ASKED = new Set();
  const answerer = p => { const st = p.feature && byId(J.features, p.feature); if (st && st.role !== 'system') return st.role; const W = views.find(W => W.feats.some(f => featureData(f).id === p.data)); return W && W.R.id; };
  const evalOf = V => { const { R } = V, qs = [];
    V.feats.forEach(st => { const d = featureData(st), p = featurePages(st).find(x => V.pages.includes(x) && actsOf(x).some(a => V.owns(a, x, st) && V.press(a, x)));
      if (p) qs.push({ type: '怎麼做', role: R.id, q: `${d.name}要怎麼${/新增|修改|刪除/.test(st.name || '') ? '新增' : st.name || '處理'}？`, must_cite: [st.id], must_include: [p.name] });
      else { const vp = featurePages(st).find(x => V.pages.includes(x)); if (vp) qs.push({ type: '在哪看', role: R.id, q: `「${fnLabel(st)}」要去哪裡看？`, must_cite: [st.id], must_include: [vp.name] }); } });
    OUTPUT_CASES.filter(o => o.x.who === R.id).forEach(o => { const pg = o.cs[0] && pageById(o.cs[0].page); if (pg && V.pages.includes(pg)) qs.push({ type: '在哪看', role: R.id, q: `我要的「${short(o.x.output, 20)}」在哪裡看？`, must_cite: [`intent_${o.n}`], must_include: [pg.name] }); });
    V.rules.forEach(p => { if (ASKED.has(p.id)) return; const own = answerer(p); if (own && own !== R.id && views.some(W => W.R.id === own && W.rules.includes(p))) return; ASKED.add(p.id);
      const d = dataById(p.data), why = whyOfRule(p); qs.push({ type: '規定', role: R.id, q: `${d ? d.name : ''}關於「${short(String(p.text).split(/[，；。]/)[0], 16)}」是怎麼規定的？${why && why !== p.text ? '為什麼？' : ''}`, must_cite: [p.id] }); });
    V.hidden.forEach(d => qs.push({ type: '看不到', role: R.id, q: `我要怎麼看〈${d.name}〉？`, must_cite: [`perm_${d.id}`], must_not_cite: [d.id, ...(J.principles || []).filter(p => p.data === d.id).map(p => p.id)] }));
    V.hiddenFields.forEach(({ d, f }) => qs.push({ type: '看不到', role: R.id, q: `〈${d.name}〉的〈${f.text}〉在哪裡看？`, must_cite: [`perm_${d.id}.${f.id || f.text}`], must_not_cite: (J.principles || []).filter(p => p.data === d.id && !V.rules.includes(p)).map(p => p.id) }));
    V.glos.forEach(g => { if (ASKED.has('詞彙：' + g.w)) return; ASKED.add('詞彙：' + g.w); qs.push({ type: '詞彙', role: R.id, q: `「${g.w}」是什麼意思？`, must_cite: [`詞彙：${g.w}`] }); g.aliases.forEach(al => qs.push({ type: '別名', role: R.id, q: `「${al}」是什麼？`, must_include: [g.w] })); });
    return qs; };

  // ── 七、白名單檢查：每一份裡的每一個〔id〕都要是那個角色看得到的；看不到的欄位名只准出現在講「看不到」的那一行 ──
  const allowedOf = V => new Set([`id`, `role_${V.R.id}`, `ask_${V.R.id}`, ...V.feats.map(st => st.id), ...V.others.map(st => st.id), ...V.data.map(d => d.id), ...V.rules.map(p => p.id),
    ...V.pages.flatMap(p => actsOf(p).filter(a => a.id).map(a => a.id)), ...V.glos.map(g => `詞彙：${g.w}`), ...V.hidden.map(d => `perm_${d.id}`), ...V.hiddenFields.map(({ d, f }) => `perm_${d.id}.${f.id || f.text}`),
    ...OUTPUT_CASES.filter(o => o.x.who === V.R.id).map(o => `intent_${o.n}`), ...((changesFor(V) || []).map(c => c.id))]);
  const docs = views.map(V => ({ V, text: roleDoc(V) })), bad = [], evals = [];
  // 長得像 id 的才比（英數字開頭，或「詞彙：」）：骨架還沒填的「〔系統名〕」這種佔位字不算
  docs.forEach(({ V, text }) => { const ok = allowedOf(V); [...text.matchAll(/〔([A-Za-z][\w.\-]*|詞彙：[^〕]+)〕/g)].map(m => m[1]).filter(id => !ok.has(id)).forEach(id => bad.push(`${V.R.name}那一份出現〔${id}〕：不在他看得到的範圍`));
    V.hiddenFields.forEach(({ d, f }) => text.split('\n').filter(l => mentions(l, f) && !l.includes(`〔perm_${d.id}.${f.id || f.text}〕`)).forEach(l => bad.push(`${V.R.name}那一份講到他看不到的〈${d.name}〉的〈${f.text}〉：${short(l, 60)}`))); });
  docs.forEach(({ V }) => evals.push(...evalOf(V)));
  // 題目自己要答得出來
  const textOf = new Map(docs.map(({ V, text }) => [V.R.id, text]));
  evals.forEach(q => { const t = textOf.get(q.role) || '';
    (q.must_cite || []).filter(id => !t.includes(`〔${id}〕`)).forEach(id => bad.push(`評測「${q.q}」（${roleName(q.role)}）要引用的〔${id}〕不在那一份`));
    (q.must_include || []).filter(w => !t.includes(w)).forEach(w => bad.push(`評測「${q.q}」（${roleName(q.role)}）答案要有的「${w}」不在那一份`));
    (q.must_not_cite || []).filter(id => t.includes(`〔${id}〕`)).forEach(id => bad.push(`評測「${q.q}」（${roleName(q.role)}）不准引用的〔${id}〕在那一份`)); });
  if (bad.length) { console.error('知識庫沒寫出來（原本的不動）：\n  ' + bad.slice(0, 30).join('\n  ') + (bad.length > 30 ? `\n  …還有 ${bad.length - 30} 處` : '')); process.exit(1); }

  // ── 八、寫檔：先寫到旁邊的暫存資料夾，整批寫好才換上去（2026-10-22 稽核：寫到一半擋下來，留下半套）──
  const outside = J.roles.filter(r => r.outside);
  const readme = `# ${J.system.name} 知識庫

> ${DEV ? '開發中（還沒定版本）：不要給員工用。定版本之後重產生。' : `版本 ${VER}。`}由系統架構產生（node build.cjs intents/ --wiki），不手改：要改內容，先改系統架構。

給公司的 AI 知識助理和員工讀。一個角色一份，只寫那個角色看得到、做得到的事；每段開頭的〔id〕是出處。每份開頭的 front matter 有 role（角色 id）、version、for_employees（開發中是 false）。

## 每個角色一份

| 角色 id | 角色 | 檔 | 做幾條功能 | 看得到幾種資料 | 規定 | 大小 |
|---|---|---|---|---|---|---|
${docs.map(({ V, text }) => `| ${V.R.id} | ${V.R.name} | [角色/${V.R.id}.md](角色/${V.R.id}.md) | ${V.feats.length} | ${V.data.filter(d => !parentOf(d)).length} | ${V.rules.length} | ${text.length} 字 |`).join('\n')}
${outside.length ? `\n系統外的角色（${outside.map(r => r.name).join('、')}）不出員工的知識庫。\n` : ''}
- [評測題](評測.json)：${evals.length} 題

## 怎麼接到 AI 知識助理

1. 後端照登入者的角色 id 讀 \`角色/<角色 id>.md\`，整份放在 system prompt 最前面、開 prompt caching（一份幾萬字，用 token counting 量一次；遠小於模型的上下文就不用向量檢索）。讀哪一份由後端決定，不收前端的參數；一個人不讀好幾個角色的；for_employees 是 false 的不給員工用。
2. 回答的規矩：只照這份回答；引用〔id〕；開頭標【操作教學】【規則確認】【可能異常】【超出範圍】；找不到就說「知識庫沒寫」，請問${DEC}（${DEC}自己問就請產品經理補進系統架構）；不心算金額。
3. 即時的數字（業績、欠款、某一筆的狀態）不靠知識庫：讓助理用登入者自己的 session 打系統既有的 API，誰能看什麼由後端照系統架構擋，不另寫一套權限。
4. 回答記下知識庫的版本（front matter 的 version），員工回報答錯時才查得到是哪一版。
5. 評測.json 每次定版本跑一次。每題有 role（用哪一份回答）、q（問題），判分用程式：must_cite 的〔id〕回答裡都要引用、must_not_cite 的都不准引用（權限題）、must_include 的字回答裡都要有。真實提問答錯的，回頭補系統架構（不是補知識庫），再加進題目。
`;
  const tmpOut = OUT_DIR.replace(/[\\/]+$/, '') + '.new', oldOut = OUT_DIR.replace(/[\\/]+$/, '') + '.old';
  fs.rmSync(tmpOut, { recursive: true, force: true }); fs.mkdirSync(path.join(tmpOut, '角色'), { recursive: true });
  docs.forEach(({ V, text }) => fs.writeFileSync(path.join(tmpOut, '角色', `${V.R.id}.md`), text));
  fs.writeFileSync(path.join(tmpOut, '評測.json'), JSON.stringify({ version: VER || '開發中', grading: 'must_cite：回答裡都要引用〔id〕；must_not_cite：都不准引用；must_include：回答裡都要有這些字', questions: evals.map((q, i) => ({ id: `q${i + 1}`, ...q })) }, null, 2) + '\n');
  fs.writeFileSync(path.join(tmpOut, 'README.md'), readme);
  fs.rmSync(oldOut, { recursive: true, force: true }); if (fs.existsSync(OUT_DIR)) fs.renameSync(OUT_DIR, oldOut); fs.renameSync(tmpOut, OUT_DIR); fs.rmSync(oldOut, { recursive: true, force: true });

  const BIG = docs.filter(({ text }) => text.length > 120000).map(({ V, text }) => `${V.R.name}（${text.length} 字；看得到 ${V.data.length} 種資料，其中 ${V.data.filter(d => !d.roles).length} 種是沒寫 roles、預設每個角色都看得到）`);
  console.log(`知識庫寫到 ${path.relative(process.cwd(), OUT_DIR) || OUT_DIR}：${DEV ? '開發中（還沒定版本）' : VER}；${docs.length} 個角色（${docs.map(({ V, text }) => `${V.R.name} ${text.length} 字`).join('、')}）、評測 ${evals.length} 題${CHANGES ? `、這一版改了 ${CHANGES.length} 處` : ''}`);
  if (/〔/.test(J.system.name + (J.system.purpose || ''))) console.log('提醒：系統的名字、一句話還是骨架的佔位字（〔系統名〕）：填上，知識庫每一份開頭都會寫它');
  if (BIG.length) console.log(`提醒：這幾份很大，整份放進助理的 prompt 會慢、會貴：${BIG.join('；')}。每種資料誰能用（data.roles）寫清楚、只給真的用得到的角色，各角色那一份才會只剩他用得到的`);
  process.exit(0);
}
