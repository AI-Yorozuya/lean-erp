'use strict';
// --wiki：給公司 AI 知識助理和員工讀的知識庫（2026-10-22 使用者：人、AI coding agent、AI 知識助理三種讀者，各從系統架構產生一份，不各自手寫；
//   ns-erp 手寫 wiki 抽查 40 條 30 條跟程式不一致、助理不附出處、業務也讀得到財務規則）。
//   一、只產生定版本的那一版：最新的版本號（--tag vN 指定別的），還沒定過版本就產生開發中的，每份檔頭和第一行都寫明。
//   二、誰看得到什麼在 lib/kb/audience.cjs 一處算（有效角色、能用 roles／要知道 readers、做好了沒）；知識和角色 md 都照它，寫檔前整批檢查，對不上整批不寫。
//   三、知識：一件事一筆（lib/kb/records.cjs），助理照登入者的角色過濾、檢索；出處是那一筆的 id，內文不寫 id。
//   四、角色 md 只給人審閱（照 Diátaxis 分段、每段開頭〔id〕），助理不讀它。
//   五、評測.json：從知識出題（lib/kb/eval.cjs），題號穩定、不抄內文、都能用程式判分；題目要答得出來（自檢），不另做 FAQ。
//   輸出到 intents/知識庫/（json 的 code.wiki 可以改）：知識.jsonl（一件事一筆，助理檢索讀這個，lib/kb/records.cjs）、meta.json（版本、去找誰、角色）、
//     README.md、角色/<角色 id>.md（給人審閱，助理不讀）、評測.json。先寫到暫存資料夾、全部檢查過才換上去。
//   六、--manual（入口檔寫了 manuals[] 時 --wiki 也一起出）：員工手冊，同一批知識照章節排版（lib/kb/manual.cjs），寫到 intents/手冊/（json 的 code.manual 可以改），公司文件直接讀。
if (OPT.wiki || OPT.manual) {
  const HOME = ROOT || path.dirname(src), INTENTS_REL = path.relative(HOME, path.dirname(path.resolve(src)));
  const OUT_DIR = OPT['wiki-out'] || path.join(HOME, (J.code && J.code.wiki) || path.join(INTENTS_REL, '知識庫'));
  const MANUAL_OUT = OPT['manual-out'] || path.join(HOME, (J.code && J.code.manual) || path.join(INTENTS_REL, '手冊'));
  const WANT_MANUAL = !!OPT.manual || (Array.isArray(J.manuals) && J.manuals.length > 0);

  // ── 一、在哪一版上產生：把那一版 git archive 出來，用這支產生器在那份上跑 ──
  if (!OPT['wiki-here']) {
    const isVer = n => TAGS.some(t => t.name === n), tag = OPT.tag || (LIVE && LIVE.name) || null;   // 版本號的規則在 lib/versions.cjs（v3、v1.0.0）
    if (OPT.tag && !TAGS.some(t => t.name === OPT.tag)) { console.error(`沒有版本 ${OPT.tag}：版本號是 v 加數字（v3、v1.0.0），${TAGS.length ? `有的是 ${TAGS.map(t => t.name).join('、')}` : '還沒定過版本（不帶 --tag 產生開發中的）'}`); process.exit(1); }
    if (tag && isVer(tag)) {
      const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ids-wiki-')); let status = 1;
      try {
        execFileSync('tar', ['-x', '-C', tmp], { input: execFileSync('git', ['archive', tag], { cwd: ROOT, maxBuffer: 1 << 30 }) });
        if (!fs.existsSync(path.join(tmp, REL_JSON))) { console.error(`${tag} 那一版還沒有系統架構（${REL_JSON}）：知識庫要從有系統架構的版本產生`); }
        else {
          const t = TAGS.find(x => x.name === tag), i = TAGS.indexOf(t), prev = i > 0 ? TAGS[i - 1] : null, extra = [];
          if (prev) { const pa = archAt(prev.name), pj = pa && JSON.stringify(pa); if (pj) { fs.writeFileSync(path.join(tmp, '.prev.json'), pj); extra.push('--wiki-prev', path.join(tmp, '.prev.json'), '--tag', prev.name); } }
          const commit = (git(['rev-parse', '--short', `${tag}^{commit}`]) || '').trim();
          const r = require('child_process').spawnSync('node', [GEN_FILES[0], path.join(tmp, path.dirname(REL_JSON)), ...(OPT.wiki ? ['--wiki'] : []), ...(OPT.manual ? ['--manual'] : []), '--wiki-here', '--wiki-out', OUT_DIR, '--manual-out', MANUAL_OUT, '--wiki-label', `${tag}${t.title && t.title !== tag ? `（${t.title}）` : ''}`, '--wiki-date', t.date || '', '--wiki-commit', commit, ...extra], { stdio: 'inherit' });
          status = r.status || 0; }
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
      process.exit(status);   // 先清掉暫存資料夾再結束（2026-10-22 稽核：在 try 裡 exit，finally 不會跑）
    }
  }
  const VER = OPT['wiki-label'] ? `${OPT['wiki-label']}${OPT['wiki-date'] ? `・${OPT['wiki-date']} 定版本` : ''}${OPT['wiki-commit'] ? `・commit ${OPT['wiki-commit']}` : ''}` : null;
  const DEV = !VER;   // 還沒定過版本：開發中的樣子

  // ── 二、誰看得到什麼：lib/kb/audience.cjs ──
  const { ROLES, restricted, mentions, view } = KB.audience;
  const DEC = DECIDER[0] ? DECIDER[0].name : askUnknown();

  // ── 三、寫成人話的小工具：參數、公式、對照、角色名、按鈕、側欄路徑在 lib/kb/text.cjs ──
  const { fillParams, formulaLines, contrastLines, short, roleNames, onlyFrom, turnLine, cannotText, askUnknown } = KB.text, whereIs = KB.text.navPath;
  // 「為什麼」只寫給員工看的理由 principles[].explain（舊的 why 是 AI 的理由，產生器會擋；2026-10-29 ns-erp：decided.reason 是決策紀錄、reason 是 AI 的推論，「照程式現況定」「第八輪評測」被助理拿去回答；黑名單擋不完）
  const whyOfRule = x => x.explain || '';
  // 情境示意：只放人挑過的案例（cases[].staff）；驗收案例是給測試的，先準備是 seed 的資料（可能有別人的電話）（2026-10-29 ns-erp：「把一則對話改成 181 天前」這種步驟進了知識庫）
  const exampleOf = c => c.staff !== true || !(c.steps || []).length ? null : [`例子（示範資料，不是真的資料）：${c.title}`, ...c.steps.map((s, i) => `- ${i + 1}. ${s.do} → ${s.see}`)];

  // ── 四、這一版改了什麼：lib/kb/changes.cjs ──
  const CHANGES = KB.changes.all(), changesFor = KB.changes.forView;

  // ── 五、一個角色一份 ──
  const roleDoc = V => { const { R } = V, L = [], put = (...xs) => L.push(...xs);
    put('---', `system: ${J.system.name}`, `role: ${R.id}`, `role_name: ${R.name}`, `version: ${DEV ? '開發中' : VER}`, `for_employees: ${DEV ? 'false' : 'true'}`, '---', '');
    put(`# ${J.system.name} 知識庫：${R.name}`, '');
    put(`> ${DEV ? '開發中（還沒定版本）：這份是系統架構現在的樣子，還沒驗收，不要給員工用。' : `版本 ${VER}。這份是這一版的系統怎麼運作。`}`);
    put(`> 這份只寫${R.name}看得到、做得到的事，給人審閱用（助理讀的是 知識.jsonl）。每段開頭的〔id〕是出處；這份沒寫到的，請問${askUnknown()}。`, '');

    put('## 開始：你在這套系統裡做什麼', '', `### 〔role_${R.id}〕${R.name}的工作`, '');
    if (J.system.purpose) put(`這套系統：${J.system.purpose}`, '');
    put(`${R.name}做的事：`); V.feats.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${V.textOk(st.text)}`)); if (!V.feats.length) put('- （這個角色沒有自己按的功能）');
    if (V.others.length) { put('', '別人做、或系統自己做，你看得到結果的：'); V.others.forEach(st => put(`- 〔${st.id}〕${fnLabel(st)}：${st.role === 'system' ? '系統自己做' : roleName(st.role)}${V.textOk(st.text) ? `；${V.textOk(st.text)}` : ''}`)); }
    if (V.notyet.length) { put('', '這一版還沒有的（先不上或還沒做好；問到就說還沒有）：'); V.notyet.forEach(st => put(`- ${fnLabel(st)}：${st.text}`)); }
    put('', `用到的資料：${V.data.filter(d => !parentOf(d)).map(d => d.name).join('、') || '（沒有）'}`, '');
    // 你想要的結果在哪看：意圖想要的結果就是系統存在的理由，誰來使用就是這個角色時寫出來（2026-10-22 稽核：業務找不到要跟進的清單在哪）
    OUTPUT_CASES.filter(o => o.x.who === R.id).forEach(o => { const c = o.cs[0], pg = c && pageById(c.page);
      put(`### 〔intent_${o.n}〕你想要的結果：${o.x.output}`, '', `你的工作：${o.x.job}。`);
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
          put(`- 按「${a.label}」${a.id ? `〔${a.id}〕` : ''}${froms.length ? `：只有${froms.join('、')}的時候按得了` : ''}${a.turns ? `；按了：${turnLine(a, p)}` : ''}${a.makes ? `；會產生：${a.makes.map(id => (dataById(id) || {}).name || id).join('、')}` : ''}${a.changes ? `；會改到：${a.changes.map(c => `${(dataById(c.data) || {}).name || c.data}${c.text}`).join('、')}` : ''}${a.opens ? `；打開〈${(pageById(a.opens) || {}).name || a.opens}〉` : ''}`); }); });
      // 修改：增刪改的功能，對話框或詳細頁是從列表點一筆進去改的
      if (st.id === `feature_${d.id}` && /修改/.test(st.name || '')) { const ed = pgs.find(p => p.kind === 'widget' || p.kind === 'detail'), lst = pgs.find(p => p.kind === 'list'); if (ed && lst) put(`- 修改：在〈${lst.name}〉點那一筆，打開〈${ed.name}〉改，改完按「儲存」`); }
      const rs = V.rules.filter(p => p.feature === st.id); if (rs.length) put('- 要注意的規定：' + rs.map(p => `〔${p.id}〕${p.text}${[].concat(p.formula || []).length ? `（${formulaLines(p).join('；')}）` : ''}`).join('；'));
      casesOf(st).filter(c => !c.intent && c.staff === true).slice(0, 1).forEach(c => { const ex = exampleOf(c); if (ex) put('', ...ex); });
      put(''); });
    if (!V.feats.length) put('（這個角色沒有自己按的功能）', '');

    put('## 查：資料、狀態、詞彙', '');
    V.data.filter(d => !parentOf(d)).forEach(d => { const kids = V.data.filter(k => parentOf(k) === d), ss = statesOf(d);
      put(`### 〔${d.id}〕${d.name}`, '');
      if (d.life && !restricted(d).some(f => !V.fieldOk(d, f) && mentions(d.life, f))) put(`${d.name}的生命週期：${d.life}`, '');
      if (ss.length) put(`狀態：${ss.map(o => `${o.text}${o.by ? `（${o.by}）` : ''}`).join('、')}`);
      const sc = [...new Set(J.pages.filter(p => p.data === d.id && V.pages.includes(p)).map(V.scopeOf).filter(Boolean))]; put(`你看得到哪幾筆：${sc.length ? sc.join('；') : '全部'}`);
      const fs_ = [d, ...kids].flatMap(x => (x.fields || []).map(cell).filter(f => f.text && V.fieldOk(x, f)).map(f => `${x === d ? '' : x.name + '的'}${f.text}${f.calc ? `（系統算：${f.calc}）` : ''}`));
      if (fs_.length) put(`欄位：${fs_.join('、')}`);
      const can = [...new Set(J.pages.filter(p => p.data === d.id && V.pages.includes(p)).flatMap(p => actsOf(p).filter(a => a.turns || a.makes || a.changes || a.api).map(a => `「${a.label}」${roleNames(actRoles(p, a))}`)))]; if (can.length) put(`誰能按什麼：${can.join('；')}`);
      put(`誰能用：${roleNames(KB.audience.usersOf(d))}`, ''); });
    if (V.glos.length) { put('### 詞彙', ''); V.glos.forEach(g => { put(`- 〔詞彙：${g.w}〕${g.w}：${g.term.means || g.means.join('；')}${g.aliases.length ? `（同一件事，不要說成：${g.aliases.join('、')}）` : ''}`); contrastLines(g.term || {}).forEach(l => put(`  ${l}`)); }); put(''); }

    put('## 為什麼：規定和決定', '');
    V.rules.forEach(p => { const st = p.feature ? byId(J.features, p.feature) : null, d = dataById(p.data);
      put(`### 〔${p.id}〕${short(p.text, 40)}`, '', `${d ? `${d.name}：` : ''}${p.text}`, ...formulaLines(p), ...contrastLines(p));
      // 給員工和助理讀的只留現行規則：「誰定的」「沒選的做法」是決策紀錄 (被否決的做法會被當成現行規則,2026-10-29 ns-erp 評測)
      const why = whyOfRule(p); if (why && why !== p.text) put(`為什麼：${why}`);
      if (st && (V.feats.includes(st) || V.others.includes(st))) put(`用在：〔${st.id}〕${fnLabel(st)}`);   // 規定管的資料他看得到、那條功能管的他看不到（2026-10-27 ns-erp：應收的規定用在報價單結帳），不寫出功能
      put(''); });

    put('## 為什麼按不了、為什麼看不到', '');
    V.pages.forEach(p => actsOf(p).filter(a => a.id && (onlyFrom(a, p).length || !V.press(a, p))).forEach(a => { const froms = onlyFrom(a, p);
      put(`- 〔${a.id}〕〈${p.name}〉的「${a.label}」按不了：${froms.length ? `只有${froms.join('、')}的${(dataById(p.data) || {}).name || ''}按得了；` : ''}${V.press(a, p) ? '' : `這顆鈕只有${roleNames(actRoles(p, a))}能按；`}看那一筆現在是什麼狀態。`); }));
    // 進了某個狀態之後不能改什麼（lock）：儲存、刪除為什麼灰掉
    V.pages.forEach(p => actsOf(p).filter(a => a.id && (a.turns || []).some(t => t.lock && (t.data || p.data) === p.data)).forEach(a => a.turns.filter(t => t.lock && (t.data || p.data) === p.data).forEach(t => put(`- 〔${a.id}〕${(dataById(p.data) || {}).name || ''}是${stateName(p.data, t.to)}之後：${t.lock.replace(/^之後/, '')}`))));
    V.hidden.forEach(d => put(`- 〔perm_${d.id}〕${cannotText(d)}`));
    V.hiddenFields.forEach(({ d, f }) => put(`- 〔perm_${d.id}.${f.id || f.text}〕${cannotText(d, f)}`));
    put('');

    const mine = changesFor(V); if (mine) { put(`## 這一版改了什麼（跟 ${OPT.tag} 比）`, ''); if (mine.length) mine.forEach(c => put(`- 〔${c.id}〕${c.text}`)); else put('- 跟你有關的沒有改'); put(''); }

    put('## 這份答不了的', '', `### 〔ask_${R.id}〕要去哪裡問`, '');
    put('- 即時的數字和某一筆現在的狀態（我的單有幾張、這張單送出了沒）：知識庫不記；到上面「怎麼做」寫的那一頁看，或請助理用你的帳號查。');
    put(`- 這份沒寫到的：知識庫沒寫，請問${askUnknown()}；規定要改，${DEC === R.name ? '你決定之後' : `${DEC}決定之後`}改進系統架構，知識庫下一版就會跟著改。`);
    return fillParams(L.join('\n')) + '\n'; };

  // ── 六、評測：lib/kb/eval.cjs 從知識出題（穩定題號、用短名和人寫的問法問、must_cite 是知識的 id）──
  const views = ROLES.map(view);

  // ── 七、白名單檢查：每一份裡的每一個〔id〕都要是那個角色看得到的；看不到的欄位名只准出現在講「看不到」的那一行 ──
  const allowedOf = V => new Set([`id`, `role_${V.R.id}`, `ask_${V.R.id}`, ...V.feats.map(st => st.id), ...V.others.map(st => st.id), ...V.data.map(d => d.id), ...V.rules.map(p => p.id),
    ...V.pages.flatMap(p => actsOf(p).filter(a => a.id).map(a => a.id)), ...V.glos.map(g => `詞彙：${g.w}`), ...V.hidden.map(d => `perm_${d.id}`), ...V.hiddenFields.map(({ d, f }) => `perm_${d.id}.${f.id || f.text}`),
    ...OUTPUT_CASES.filter(o => o.x.who === V.R.id).map(o => `intent_${o.n}`), ...((changesFor(V) || []).map(c => c.id))]);
  const docs = views.map(V => ({ V, text: roleDoc(V) })), bad = [];
  // 長得像 id 的才比（英數字開頭，或「詞彙：」）：骨架還沒填的「〔系統名〕」這種佔位字不算
  docs.forEach(({ V, text }) => { const ok = allowedOf(V); [...text.matchAll(/〔([A-Za-z][\w.\-]*|詞彙：[^〕]+)〕/g)].map(m => m[1]).filter(id => !ok.has(id)).forEach(id => bad.push(`${V.R.name}那一份出現〔${id}〕：不在他看得到的範圍（${short(text.split('\n').find(l => l.includes(`〔${id}〕`)), 60)}）`));
    V.hiddenFields.forEach(({ d, f }) => text.split('\n').filter(l => mentions(l, f) && !l.includes(`〔perm_${d.id}.${f.id || f.text}〕`)).forEach(l => bad.push(`${V.R.name}那一份講到他看不到的〈${d.name}〉的〈${f.text}〉：${short(l, 60)}`))); });
  docs.forEach(({ V, text }) => [...new Set([...text.matchAll(/\{(param_\w+)\}/g)].map(m => m[1]))].forEach(id => bad.push(`${V.R.name}那一份引用的參數 {${id}} 沒有宣告 (params[])`)));
  // 知識：一件事一筆（lib/kb/records.cjs），寫出去前照 lib/kb/checks.cjs 擋
  const KNOW = KB.records.build(views, { changesFor });
  const KCHK = KB.checks.run(KNOW, { views, effective: KB.audience.effective, notLive: KB.audience.notLiveIds() }), KDATA = KB.checks.data(); bad.push(...KDATA.errors, ...KCHK.errors); KCHK.warns.unshift(...KDATA.warns);
  const EV = KB.eval.build(KNOW, views), evals = EV.questions; bad.push(...EV.errors);
  // 員工手冊：同一批知識照章節排（定版本的每一筆員工要查得到的知識都要有一章，開發中先提醒）
  const MAN = WANT_MANUAL ? (() => { const P = KB.manual.plan(KNOW, { strict: !DEV }); if (P.errors.length) return { P, errors: P.errors, warns: P.warns };
    const R = KB.manual.render(P, KNOW); return { P, R, errors: R.errors, warns: [...P.warns, ...R.warns] }; })() : null;
  if (MAN) bad.push(...MAN.errors);
  if (bad.length) { console.error(`${OPT.wiki ? '知識庫' : '手冊'}沒寫出來（原本的不動）：\n  ` + bad.slice(0, 30).join('\n  ') + (bad.length > 30 ? `\n  …還有 ${bad.length - 30} 處` : '')); process.exit(1); }
  // 先寫到旁邊的暫存資料夾，整批寫好才換上去
  const swapIn = (dir, write) => { const tmp = dir.replace(/[\\/]+$/, '') + '.new', old = dir.replace(/[\\/]+$/, '') + '.old';
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); write(tmp);
    fs.rmSync(old, { recursive: true, force: true }); if (fs.existsSync(dir)) fs.renameSync(dir, old); fs.renameSync(tmp, dir); fs.rmSync(old, { recursive: true, force: true }); };
  const writeManual = () => { swapIn(MANUAL_OUT, tmp => { MAN.R.files.forEach(f => { fs.mkdirSync(path.join(tmp, f.m.category), { recursive: true }); fs.writeFileSync(path.join(tmp, f.m.category, f.m.file), f.text); });
      fs.writeFileSync(path.join(tmp, 'manuals.json'), JSON.stringify(MAN.R.manifest, null, 2) + '\n'); });
    if (MAN.warns.length) console.log(`手冊的提醒 ${MAN.warns.length} 處（不擋）：\n  ${MAN.warns.slice(0, 20).join('\n  ')}${MAN.warns.length > 20 ? `\n  …還有 ${MAN.warns.length - 20} 處` : ''}`);
    const gen = MAN.R.files.filter(f => !f.source), src_ = MAN.R.files.filter(f => f.source), hid = gen.reduce((n, f) => n + f.hidden, 0);
    console.log(`手冊寫到 ${path.relative(process.cwd(), MANUAL_OUT) || MANUAL_OUT}：${MAN.P.declared ? '' : '沒寫 manuals[]，照角色、模組出預設的章；'}${gen.length} 章（${gen.map(f => `${f.m.title} ${f.n} 筆`).join('、')}）${src_.length ? `、原樣帶過去 ${src_.length} 份（${src_.map(f => f.m.title).join('、')}）` : ''}${MAN.P.missing.length ? `；沒分到章的 ${MAN.P.missing.length} 筆` : ''}${hid ? `；還沒有人確認的規定 ${hid} 條不印` : ''}`); };
  if (!OPT.wiki) { writeManual(); process.exit(0); }

  // ── 八、寫檔：先寫到旁邊的暫存資料夾，整批寫好才換上去（2026-10-22 稽核：寫到一半擋下來，留下半套）──
  const outside = J.roles.filter(r => r.outside);
  const readme = `# ${J.system.name} 知識庫

> ${DEV ? '開發中（還沒定版本）：不要給員工用。定版本之後重產生。' : `版本 ${VER}。`}由系統架構產生（node build.cjs intents/ --wiki），不手改：要改內容，先改系統架構。

## 給 AI 知識助理：知識.jsonl

一行一筆知識，一件事只寫一筆（規定、怎麼做、詞彙、容易搞混的、資料、狀態、為什麼按不了、看不到、系統設定的數字、還沒有的功能）。共 ${KNOW.length} 筆：${KB.records.KINDS.filter(k => KNOW.some(r => r.kind === k)).map(k => `${k} ${KNOW.filter(r => r.kind === k).length}`).join('、')}。

1. 照登入者的角色過濾：\`roles\` 裡有他的角色 id 的才給（產生器已經把「業務也是全體人員」這種算進去了，不要再合併別的角色）；管理員看全部，但不給 kind 是 cannot 的。讀哪一個角色由後端決定，不收前端的參數。
2. 檢索：\`title\` + \`text\` + \`keywords\`（keywords 是畫面上的字，只拿來找、不給模型看）；給模型看 \`title\`、\`text\`，出處用 \`id\`。每筆最多 900 字，不用再切。
3. \`status\` 都是 live（還沒做的功能只有一筆 notyet：問到就說這一版還沒有）；\`confirmed\` 是 false 的是 AI 推論、還沒有人確認過的規定，回答時講一聲。
4. 回答的規矩放在 meta.json：權限的事找誰（contacts.access，沒寫就是那一筆寫的角色）、知識庫沒寫的找誰（contacts.unknown：${askUnknown()}）；版本記 meta.json 的 version 和 commit，員工回報答錯時才查得到是哪一版。
5. 即時的數字（業績、欠款、某一筆的狀態）不靠知識庫：讓助理用登入者自己的 session 打系統既有的 API，誰能看什麼由後端照系統架構擋，不另寫一套權限。
6. \`hash\` 是標題加內文的雜湊：之後做 embedding 只重算 hash 變了的。

## 給人審閱：一個角色一份

角色 md 跟知識.jsonl 同一套「誰看得到」，給人從頭讀；助理不讀它。

| 角色 id | 角色 | 檔 | 做幾條功能 | 看得到幾種資料 | 規定 | 大小 |
|---|---|---|---|---|---|---|
${docs.map(({ V, text }) => `| ${V.R.id} | ${V.R.name} | [角色/${V.R.id}.md](角色/${V.R.id}.md) | ${V.feats.length} | ${V.data.filter(d => !parentOf(d)).length} | ${V.rules.length} | ${text.length} 字 |`).join('\n')}
${outside.length ? `\n系統外的角色（${outside.map(r => r.name).join('、')}）不出員工的知識庫。\n` : ''}
## 評測題

[評測.json](評測.json)：${evals.length} 題，檢索的回歸題（抓「檢索改壞了」，不是能力指標）。${KB.eval.TYPES.map(([, n]) => [n, evals.filter(q => q.type === n).length]).filter(([, k]) => k).map(([n, k]) => `${n} ${k}`).join('、')}。題號 \`{type}:{target}@{role}\` 跟著出題的那一筆知識走，加一條規定其他題號不動；每題有 role、q，判分用程式：照 role 過濾後檢索，must_cite 的 id 要撈到（變體 #角色 都算），must_include 的字回答裡都要有。改一條規定只要跑掛在它底下的題（must_cite 有它的）。員工真的問過、答錯的題另外收進回歸集，回頭補系統架構（不是補知識庫）。
`;
  const tmpOut = OUT_DIR.replace(/[\\/]+$/, '') + '.new', oldOut = OUT_DIR.replace(/[\\/]+$/, '') + '.old';
  fs.rmSync(tmpOut, { recursive: true, force: true }); fs.mkdirSync(path.join(tmpOut, '角色'), { recursive: true });
  docs.forEach(({ V, text }) => fs.writeFileSync(path.join(tmpOut, '角色', `${V.R.id}.md`), text));
  fs.writeFileSync(path.join(tmpOut, '評測.json'), JSON.stringify({ version: VER || '開發中', grading: 'must_cite：檢索要撈到這幾筆知識（知識.jsonl 的 id，變體 #角色 都算）；must_include：回答裡都要有這些字。題號 {type}:{target}@{role} 跟著出題的那一筆，不跟順序', types: Object.fromEntries(KB.eval.TYPES.map(([, n]) => [n, evals.filter(q => q.type === n).length]).filter(([, n]) => n)), questions: evals }, null, 2) + '\n');
  fs.writeFileSync(path.join(tmpOut, 'README.md'), readme);
  fs.writeFileSync(path.join(tmpOut, '知識.jsonl'), KNOW.map(r => JSON.stringify(r)).join('\n') + '\n');
  const counts = Object.fromEntries(KB.records.KINDS.map(k => [k, KNOW.filter(r => r.kind === k).length]).filter(([, n]) => n));
  // spec_hash:產生時系統架構（入口檔 + 系統架構/*.json）的雜湊；專案的測試拿現在的檔案算一次比對，改了系統架構忘了重產就紅燈（2026-10-29 ns-erp 稽核：新鮮度原本靠人記）
  const specHash = (() => { const dir = path.dirname(path.resolve(src)), parts = fs.existsSync(path.join(dir, '系統架構')) ? fs.readdirSync(path.join(dir, '系統架構')).filter(f => f.endsWith('.json')).sort().map(f => path.join(dir, '系統架構', f)) : [];
    return require('crypto').createHash('sha1').update([path.resolve(src), ...parts].map(f => `${path.basename(f)}\n${fs.readFileSync(f, 'utf8')}`).join('\n')).digest('hex').slice(0, 16); })();
  fs.writeFileSync(path.join(tmpOut, 'meta.json'), JSON.stringify({ system: J.system.name, purpose: J.system.purpose || null, version: VER || '開發中', commit: OPT['wiki-commit'] || (git(['rev-parse', '--short', 'HEAD']) || '').trim() || null, spec_hash: specHash, for_employees: !DEV, generated_at: new Date().toISOString(), contacts: { access: KB.text.CONTACTS.access || null, unknown: askUnknown() },
    roles: ROLES.map(r => ({ id: r.id, name: r.name, also: KB.audience.effective(r.id).filter(x => x !== r.id) })), counts, total: KNOW.length }, null, 2) + '\n');

  fs.rmSync(oldOut, { recursive: true, force: true }); if (fs.existsSync(OUT_DIR)) fs.renameSync(OUT_DIR, oldOut); fs.renameSync(tmpOut, OUT_DIR); fs.rmSync(oldOut, { recursive: true, force: true });

  if (KCHK.warns.length) console.log(`知識的提醒 ${KCHK.warns.length} 處（不擋）：\n  ${KCHK.warns.slice(0, 20).join('\n  ')}${KCHK.warns.length > 20 ? `\n  …還有 ${KCHK.warns.length - 20} 處` : ''}`);
  console.log(`知識庫寫到 ${path.relative(process.cwd(), OUT_DIR) || OUT_DIR}：${DEV ? '開發中（還沒定版本）' : VER}；${docs.length} 個角色（${docs.map(({ V, text }) => `${V.R.name} ${text.length} 字`).join('、')}）、評測 ${evals.length} 題${CHANGES ? `、這一版改了 ${CHANGES.length} 處` : ''}`);
  if (MAN) writeManual();
  if (/〔/.test(J.system.name + (J.system.purpose || ''))) console.log('提醒：系統的名字、一句話還是骨架的佔位字（〔系統名〕）：填上，知識庫每一份開頭都會寫它');
  process.exit(0);
}
