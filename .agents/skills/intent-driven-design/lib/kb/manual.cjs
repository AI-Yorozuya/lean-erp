'use strict';
// ── 員工手冊：把知識.jsonl 那一批知識照章節重新排版，不另外寫 (2026-10-29 ns-erp：手寫的 docs/wiki 跟程式走樣，系統架構已經涵蓋手冊大部分內容，缺的是排版)
//   一、章節宣告在入口檔的 manuals[]：一章一個檔，category、group 對到公司文件現在的分類；沒宣告的照角色、模組出預設的章（角色一章「X工作手冊」、模組一章）。
//   二、每一筆進哪一章（只進一章）：項目自己寫的 chapter → 根據（basis）指到那一章的檔 → 功能在哪一章的 covers.features → 資料（連母資料）在 covers.data
//       → 怎麼做、角色照 covers.roles（功能的角色先）→ 模組在 covers.modules；容易搞混的跟著它的規定或詞彙；系統設定的數字跟著引用它最多的那一章；詞彙沒資料的跟著提到它最多的那一章。
//       規定、詞彙、容易搞混的、數字、怎麼做是員工要查得到的，沒分到的開發中提醒、定版本時擋。
//   三、每一章固定的版型（沒有內容的節不出）：你在這套系統做的事、怎麼做、規則、容易搞混的、名詞、系統設定的數字、情境示意、為什麼按不了。全章不出現 id、決策紀錄、程式路徑。
//       還沒有人確認的規定（mark: ai，confirmed: false）照樣分章、照樣印，後面講一聲「還沒有人確認」（助理那邊也照樣給，回答時講一聲）。
//   四、產生不了的（組織架構的人名、部門規定）寫 { "source": "docs/wiki/…" }，原樣帶過去，不分知識進來。
//   輸出跟公司文件讀的一樣：manuals.json（{ category: [{ file, title, depts, group, hidden }] }）加 <category>/<file>.md。
KB.manual = (() => { const T = KB.text, A = KB.audience;
  const base = id => String(id).split('#')[0];
  const MUST = new Set(['rule', 'term', 'contrast', 'param', 'howto']), PLACE = new Set([...MUST, 'example', 'blocked', 'role', 'analysis']);
  const COVER_KEYS = ['data', 'features', 'roles', 'modules'];
  const safe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '-').trim(), pathOf = m => `${m.category}/${m.file}`;
  // 沒宣告 manuals[]：一個角色一章工作手冊（怎麼做），一個模組一章規則（規定、詞彙…）；沒分模組的整套一章
  const defaults = () => [...A.ROLES.map(r => ({ id: `manual_${r.id}`, category: 'manual', group: '工作流程', title: `${r.name}工作手冊`, file: `${safe(r.name)}工作手冊.md`, covers: { roles: [r.id] } })),
    ...((J.modules || []).length ? J.modules.map(m => ({ id: `rules_${m.id}`, category: 'rule', title: m.name, file: `${safe(m.name)}.md`, intro: m.purpose || null, covers: { modules: [m.id] } }))
      : [{ id: 'rules', category: 'rule', title: '規定與名詞', file: '規定與名詞.md', rest: true }])];   // rest：前面都沒分到的（內部用，manuals[] 不收）

  const plan = (records, opts = {}) => { const errors = [], warns = [], declared = Array.isArray(J.manuals) && J.manuals.length > 0;
    const M = (declared ? J.manuals : defaults()).map((m, i) => ({ ...m, i, depts: m.depts === undefined ? '*' : m.depts, covers: m.covers || {} }));
    // ── 宣告對不對 ──
    const ids = new Map(), paths = new Map();
    M.forEach(m => { const who = m.id || `第 ${m.i + 1} 章`;
      ['id', 'category', 'title', 'file'].filter(k => !m[k] || typeof m[k] !== 'string').forEach(k => errors.push(`手冊 ${who} 沒寫 ${k}（manuals[]：id、category、title、file 都要寫）`));
      if (m.category && !/^[a-z][a-z0-9-]*$/.test(m.category)) errors.push(`手冊 ${who} 的 category「${m.category}」只能用小寫英文、數字、-（公司文件的分類，例 manual、rule）`);
      if (m.file && (!/\.md$/.test(m.file) || /[\\/]/.test(m.file))) errors.push(`手冊 ${who} 的 file「${m.file}」要是 .md 檔名，不含資料夾`);
      if (m.id) { if (ids.has(m.id)) errors.push(`手冊 id ${m.id} 重複`); ids.set(m.id, m); }
      const p = `${m.category}/${m.file}`; if (paths.has(p)) errors.push(`手冊 ${p} 宣告了兩次（${paths.get(p).id}、${m.id}）`); paths.set(p, m);
      Object.keys(m.covers).filter(k => !COVER_KEYS.includes(k)).forEach(k => errors.push(`手冊 ${who} 的 covers 寫了 ${k}：只認 ${COVER_KEYS.join('、')}`));
      const known = { data: id => dataById(id), features: id => byId(J.features, id), roles: id => byId(J.roles, id), modules: id => byId(J.modules || [], id) };
      COVER_KEYS.forEach(k => [].concat(m.covers[k] || []).filter(id => !known[k](id)).forEach(id => errors.push(`手冊 ${who} 的 covers.${k} 寫了 ${id}：系統架構裡沒有`)));
      (m.scenarios || []).filter(id => !CASES.some(c => c.id === id && c.staff === true)).forEach(id => errors.push(`手冊 ${who} 的 scenarios 寫了 ${id}：要是挑給員工看（staff: true）的案例`));
      if (m.source) { if (COVER_KEYS.some(k => [].concat(m.covers[k] || []).length) || (m.scenarios || []).length) errors.push(`手冊 ${who} 是原樣帶過去的（source），不能再寫 covers、scenarios`);
        if (!ROOT || !fs.existsSync(path.join(ROOT, m.source)) || !fs.statSync(path.join(ROOT, m.source)).isFile()) errors.push(`手冊 ${who} 的 source 找不到 ${m.source}（相對專案根）`); } });
    const gen = M.filter(m => !m.source);
    const rest = declared ? null : gen.find(m => m.rest) || null;
    const cover = (k, v) => v ? gen.find(m => [].concat(m.covers[k] || []).includes(v)) || null : null;
    const PR = new Map((J.principles || []).map(p => [p.id, p])), TM = new Map(GLOSS.filter(g => g.term).map(g => [`term:${g.w}`, g.term]));
    const AN = new Map((J.analyses || []).map(a => [`analysis:${a.id}`, a]));
    const srcOf = r => r.kind === 'rule' ? PR.get(base(r.id)) : r.kind === 'term' ? TM.get(base(r.id)) : r.kind === 'analysis' ? AN.get(base(r.id)) : null;
    // 項目自己寫的 chapter：要是宣告過、會產生內容的那一章
    [...(J.principles || []), ...(J.terms || []), ...(J.analyses || [])].filter(x => x.chapter).forEach(x => { const m = ids.get(x.chapter); if (!m) errors.push(`${x.id || `詞彙〈${x.text}〉`} 的 chapter 寫了 ${x.chapter}：manuals[] 沒有這一章`); else if (m.source) errors.push(`${x.id || `詞彙〈${x.text}〉`} 的 chapter 寫了 ${x.chapter}：那一章是原樣帶過去的，不收知識`); });
    if (errors.length) return { errors, warns, M, gen, home: new Map(), declared };

    // ── 每一筆進哪一章 ──
    const dataChain = id => { const out = [], seen = new Set(); let d = id && dataById(id); while (d && !seen.has(d.id)) { seen.add(d.id); out.push(d.id); d = parentOf(d); } return out; };
    const explicit = r => { const s = srcOf(r); if (s && s.chapter) return ids.get(s.chapter);
      if (r.kind === 'example') { const cid = base(r.id).replace(/^example:/, ''); return gen.find(m => (m.scenarios || []).includes(cid)) || null; } return null; };
    const viaBasis = r => { const s = srcOf(r); if (!s) return null; for (const b of [].concat(s.basis || [])) { const m = gen.find(m => String(b).includes(`/${pathOf(m)}`) || String(b).startsWith(pathOf(m))); if (m) return m; } return null; };
    const viaRole = r => { if (r.kind === 'role') return cover('roles', base(r.id).replace(/^role:/, ''));
      if (r.kind !== 'howto') return null; const st = byId(J.features, r.feature); for (const x of [st && st.role, ...r.roles]) { const m = cover('roles', x); if (m) return m; } return null; };
    const home = new Map(), put = (r, m) => { if (m) home.set(r.id, m); };
    const mine = records.filter(r => PLACE.has(r.kind));
    mine.filter(r => !['contrast', 'param'].includes(r.kind)).forEach(r => put(r, explicit(r) || viaBasis(r) || cover('features', r.feature) || dataChain(r.data).map(id => cover('data', id)).find(Boolean) || viaRole(r) || cover('modules', r.module) || rest));
    // 跟著別筆走：最多的那一章，一樣多照章的順序
    const most = hits => { const n = new Map(); hits.filter(Boolean).forEach(m => n.set(m, (n.get(m) || 0) + 1)); return [...n.entries()].sort((a, b) => (b[1] - a[1]) || (a[0].i - b[0].i)).map(x => x[0])[0] || null; };
    const placed = () => mine.filter(r => home.has(r.id));
    mine.filter(r => r.kind === 'term' && !home.has(r.id)).forEach(r => { const ws = [r.title, ...((TM.get(base(r.id)) || {}).aliases || [])];
      put(r, most(placed().filter(x => x.kind !== 'term' && ws.some(w => w && (x.title + x.text).includes(w))).map(x => home.get(x.id)))); });
    mine.filter(r => r.kind === 'contrast').forEach(r => { const src = [...r.refs.rules, ...r.refs.terms].map(id => records.find(x => base(x.id) === id && home.has(x.id))).find(Boolean);
      put(r, explicit(r) || (src && home.get(src.id)) || dataChain(r.data).map(id => cover('data', id)).find(Boolean) || cover('modules', r.module) || rest); });
    mine.filter(r => r.kind === 'param').forEach(r => { const pid = base(r.id).replace(/^param:/, ''); put(r, most(placed().filter(x => x.refs.params.includes(pid)).map(x => home.get(x.id)))); });
    const missing = mine.filter(r => MUST.has(r.kind) && !home.has(r.id));
    if (missing.length) (opts.strict ? errors : warns).push(`${missing.length} 筆員工要查得到的知識沒分到手冊的任何一章（${opts.strict ? '定版本的手冊每一筆都要有一章' : '開發中先提醒'}）：在 manuals[] 的 covers 加它的資料或功能，或項目寫 chapter：${missing.slice(0, 8).map(r => r.id).join('、')}${missing.length > 8 ? '…' : ''}`);
    return { errors, warns, M, gen, home, missing, declared }; };

  // ── 排版 ──
  const cell = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n+/g, '；');
  const table = (head, rows) => rows.length ? [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)] : [];
  // 同一件事的變體（按得到的鈕不同）合成一份：每一行照第一次出現的順序，不是每個變體都有的那一行標給誰
  const mergeLines = (vs, tag) => { const out = [], all = new Set(vs.flatMap(v => v.roles));
    vs.forEach(v => v.text.split('\n').forEach(l => { if (!out.some(o => o.l === l)) out.push({ l, roles: new Set() }); v.roles.forEach(x => out.find(o => o.l === l).roles.add(x)); }));
    return out.map(o => o.roles.size === all.size ? o.l : tag(o.l, [...o.roles])); };
  const who = rs => T.roleNames(rs);
  const render = (P, records) => { const files = [], warns = [];
    const at = new Map(); P.gen.forEach(m => at.set(m, [])); records.forEach(r => { const m = P.home.get(r.id); if (m) at.get(m).push(r); });
    const chapterOfBase = id => { const r = records.find(x => base(x.id) === id && P.home.has(x.id)); return r ? P.home.get(r.id) : null; };
    const where = (m, here) => m && m !== here ? `（見〈${m.title}〉）` : '';
    const groupBy = (rs, key) => { const g = new Map(); rs.forEach(r => { const k = key(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }); return [...g.entries()]; };
    const idx = (arr, id) => { const i = arr.findIndex(x => x.id === id); return i < 0 ? 1e9 : i; };
    const ruleIdx = r => idx(J.principles || [], base(r.id)), featIdx = id => { const i = ST.findIndex(st => st.id === id); return i < 0 ? 1e9 : i; };
    // 還沒有人確認的規定照樣印，後面講一聲（2026-10-29 ns-erp：照程式推的，員工要讀得到；46 條）
    const shown = () => true, unconfirmed = r => r.kind === 'rule' && r.confirmed === false ? { ...r, text: r.text + '（這條還沒有人確認，以系統為準）' } : r;
    P.gen.forEach(m => { const rs = at.get(m).map(unconfirmed), L = [`## ${m.title}`, ''], of = k => rs.filter(r => r.kind === k);
      if (m.intro) L.push(`> ${m.intro}`, '');
      if (m.flowchart) L.push(`{{flowchart ${m.flowchart}}}`, '');
      const head = L.length;
      // 你在這套系統做的事：角色那一筆列的功能（短名），怎麼做寫在別章的標去哪一章看
      const roles = of('role'); if (roles.length) { L.push('## 你在這套系統做的事', '');
        roles.forEach(r => { const rid = base(r.id).replace(/^role:/, ''); if (roles.length > 1) L.push(`### ${roleName(rid)}`, '');
          const sts = r.refs.features.map(id => byId(J.features, id)).filter(Boolean).sort((a, b) => featIdx(a.id) - featIdx(b.id));
          groupBy(sts, st => fdName(st)).forEach(([k, xs]) => L.push(`- ${k}：${xs.map(st => `${st.name || st.text}${where(chapterOfBase(`howto:${st.id}`), m)}`).join('、')}`));
          if (!sts.length) L.push('- 沒有自己按的功能'); L.push(''); }); }
      // 怎麼做：一條功能一節；按得到的鈕不同的變體合起來，後面標只有誰能按
      const hs = of('howto'); if (hs.length) { L.push('## 怎麼做', '');
        groupBy(hs.sort((a, b) => featIdx(a.feature) - featIdx(b.feature) || (a.id < b.id ? -1 : 1)), r => base(r.id)).forEach(([, vs]) => {
          const lines = mergeLines(vs.map(v => ({ ...v, text: v.text.split('\n').filter(l => !/^相關規定：/.test(l)).join('\n') })), (l, rs) => /^- 在〈/.test(l) ? `${l}（只有${who(rs)}能按）` : `${l}（${who(rs)}）`);
          L.push(`### ${vs[0].title}`, '', lines[0], '', ...lines.slice(1).map(l => /^- /.test(l) ? l : `- ${l}`), '');
          const rel = [...new Set(vs.flatMap(v => v.refs.rules))].map(id => records.find(x => base(x.id) === id && shown(x))).filter(Boolean);
          if (rel.length) { const parts = groupBy(rel, x => P.home.get(x.id) || null).map(([c, xs]) => `${[...new Set(xs.map(x => x.title))].join('、')}${c ? where(c, m) : ''}`); L.push(`相關規定：${parts.join('；')}`, ''); } }); }
      // 規則：照資料、功能排；兩種資料以上才分資料的小節
      const ru = of('rule'); if (ru.length) { L.push('## 規則', '');
        const dorder = [...[].concat(m.covers.data || []), ...J.data.map(d => d.id)], dIdx = id => { const i = dorder.indexOf(id); return i < 0 ? 1e9 : i; };
        const groups = groupBy(ru.sort((a, b) => dIdx(a.data) - dIdx(b.data) || featIdx(a.feature) - featIdx(b.feature) || ruleIdx(a) - ruleIdx(b)), r => r.data || '');
        const h = groups.length > 1 ? '####' : '###';
        groups.forEach(([did, xs]) => { const d = did && dataById(did); if (groups.length > 1) L.push(`### ${d ? d.name : '其他'}`, '');
          groupBy(xs, r => base(r.id)).forEach(([, vs]) => { const lines = mergeLines(vs, (l, rs) => `${l}（給${who(rs)}）`), first = d && lines[0].startsWith(`${d.name}：`) ? lines[0].slice(d.name.length + 1) : lines[0];
            L.push(`${h} ${vs[0].title}`, '', first, ''); if (lines.length > 1) L.push(...lines.slice(1).map(l => `- ${l}`), ''); }); }); }
      // 分析：問一份資料的整體時，助理附哪幾張圖、指標卡；某幾張圖只給某些角色的，那一行後面標給誰
      const an = of('analysis'); if (an.length) { L.push('## 問整體時助理附的圖', '');
        groupBy(an.sort((a, b) => idx(J.analyses || [], base(a.id).replace(/^analysis:/, '')) - idx(J.analyses || [], base(b.id).replace(/^analysis:/, ''))), r => base(r.id)).forEach(([, vs]) => {
          const lines = mergeLines(vs, (l, rs) => `${l}（給${who(rs)}）`), first = lines[0].startsWith(`${vs[0].title}：`) ? lines[0].slice(vs[0].title.length + 1) : lines[0];
          L.push(`### ${vs[0].title}`, '', first, '', ...lines.slice(1).map(l => /^- /.test(l) ? l : `- ${l}`), ''); }); }
      // 容易搞混的：一張表，左欄是哪一方面
      const cs = of('contrast'); if (cs.length) { L.push('## 容易搞混的', '');
        groupBy(cs, r => base(r.id)).forEach(([id, vs]) => { const [a, b] = id.replace(/^contrast:/, '').split('|'), rows = vs[0].text.split('\n').slice(1).map(l => { l = l.replace(/^- /, ''); const i = l.indexOf(`：${a}——`), j = l.indexOf(`；${b}——`, i + 1); return i < 0 || j < 0 ? [l, '', ''] : [l.slice(0, i), l.slice(i + a.length + 3, j), l.slice(j + b.length + 3)]; });
          L.push(`### ${vs[0].title}`, '', ...table(['', a, b], rows), ''); }); }
      // 名詞、系統設定的數字：表
      const ts = of('term'); if (ts.length) { L.push('## 名詞', '');
        L.push(...table(['詞', '意思', '也叫'], groupBy(ts.sort((a, b) => GLOSS.findIndex(g => `term:${g.w}` === base(a.id)) - GLOSS.findIndex(g => `term:${g.w}` === base(b.id))), r => base(r.id)).map(([, vs]) => { const ls = vs[0].text.split('\n'), al = ls.find(l => l.startsWith('也叫：'));
          const mean = ls.filter(l => l !== al).join('；'); return [vs[0].title, mean.startsWith(`${vs[0].title}：`) ? mean.slice(vs[0].title.length + 1) : mean, al ? al.slice(3) : '']; })), ''); }
      const ps = of('param'); if (ps.length) { L.push('## 系統設定的數字', '');
        L.push(...table(['名稱', '現在是', '在哪裡改'], ps.sort((a, b) => idx(J.params || [], base(a.id).replace(/^param:/, '')) - idx(J.params || [], base(b.id).replace(/^param:/, ''))).map(r => { const ls = r.text.split('\n'), w = ls.find(l => l.startsWith('在哪裡改：'));
          return [r.title, ls[0].slice(r.title.length + 1), w ? w.slice(5) : '']; })), ''); }
      const ex = of('example'); if (ex.length) { L.push('## 情境示意', '');
        ex.sort((a, b) => idx(CASES, base(a.id).replace(/^example:/, '')) - idx(CASES, base(b.id).replace(/^example:/, ''))).forEach(r => { const ls = r.text.split('\n'); L.push(`### ${r.title}`, ''); ls.slice(1).forEach(l => L.push(l)); L.push(''); }); }
      // 為什麼按不了：按鈕、什麼時候按得了（含進了哪個狀態之後鎖什麼）、誰能按
      const bs = of('blocked'); if (bs.length) { L.push('## 為什麼按不了', '');
        L.push(...table(['按鈕', '什麼時候按得了', '誰能按'], groupBy(bs.sort((a, b) => idx(J.pages, a.refs.pages[0]) - idx(J.pages, b.refs.pages[0]) || (a.id < b.id ? -1 : 1)), r => base(r.id)).map(([, vs]) => { const ls = vs[0].text.split('\n'), m0 = ls[0].match(/^(〈[^〉]*〉的「[^」]*」)(.*?)。?$/), only = ls.find(l => /^只有.+能按。$/.test(l));
          return [m0 ? m0[1] : ls[0], [m0 ? m0[2] : '', ...ls.slice(1).filter(l => l !== only)].filter(Boolean).join('；'), only ? only.replace(/^只有/, '').replace(/能按。$/, '') : '看得到這一頁的人']; })), ''); }
      if (L.length === head) { L.push('（這一章還沒有內容）', ''); warns.push(`手冊〈${m.title}〉沒有任何一筆知識：manuals[] 的 covers 沒對到`); }
      files.push({ m, text: L.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '') + '\n', n: rs.length, hidden: at.get(m).length - rs.length }); });
    P.M.filter(m => m.source).forEach(m => files.push({ m, text: fs.readFileSync(path.join(ROOT, m.source), 'utf8'), source: true }));
    // 寫出去之前：產生的那幾章不准有 id、〔〕、沒換掉的參數、程式路徑（原樣帶過去的不查，那是人寫的）
    const errors = [];
    files.filter(f => !f.source).forEach(f => f.text.split('\n').forEach((l, i) => {
      const bad = /〔/.test(l) ? '〔〕' : /\{param_/.test(l) ? '沒宣告的參數' : (l.match(/(?<![A-Za-z0-9_])(rule|feature|act|perm|param|case)_[a-z0-9_]+/) || [])[0] || (l.match(/(?<![\w.])(?:apps|src|lib)\/[\w./-]+|\.(?:py|vue|cjs)\b/) || [])[0];
      if (bad) errors.push(`手冊 ${pathOf(f.m)} 第 ${i + 1} 行有 ${bad}：${T.short(l, 60)}`); }));
    // 公司文件的目錄：{ category: [{ file, title, depts, group, hidden }] }，照宣告的順序
    const manifest = {}; P.M.forEach(m => { (manifest[m.category] = manifest[m.category] || []).push({ file: m.file, title: m.title, depts: m.depts, ...(m.group ? { group: m.group } : {}), ...(m.hidden ? { hidden: true } : {}) }); });
    return { files, manifest, errors, warns }; };
  return { plan, render, defaults };
})();
