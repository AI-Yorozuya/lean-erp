'use strict';
// ── 知識寫出去之前擋的 (2026-10-29 重構：擋在資料上，不是拼完字串再用 regex 回頭比字)：擋下就整批不寫，原本的不動 ──
//   一、每一筆的 roles 都看得到它引用的東西（howto 列的規定、頁、按鈕；角色列的功能）；內文順手提到的別條規定，讀者比較少的只提醒（那是系統架構的資料要改）
//   二、內文沒有〔、{param_、沒包〔〕的 id、讀的人看不到的欄位名
//   三、規定的一句（20 字以上）只在那條規定的那一筆出現（防「功能段把規定全文抄一次」；「這一版改了什麼」本來就要寫新舊規定，不算）；兩條規定寫了同一句只提醒
//   四、一筆超過 900 字擋（檢索端每段截在 1200 字）；超過 600 字提醒
//   五、看不到的那一筆，不准給能用那種資料的角色；還沒做的東西，不准被別筆引用
KB.checks = (() => { const T = KB.text, A = KB.audience;
  const ID_RE = /(?<![A-Za-z0-9_])(rule|feature|act|perm|param)_[a-z0-9_]+/;
  const SOFT = new Set(['rule', 'term', 'contrast', 'state', 'data', 'change', 'example', 'param', 'notyet', 'cannot']);   // 這幾種的 refs.rules/features/actions 是內文順手提到的
  const run = (records, ctx) => { const errors = [], warns = [], V = ctx.views, byRec = new Map(records.map(r => [r.id, r])), say = (r, m) => `${r.id}：${m}`;
    const recRoles = id => { const r = byRec.get(id); return r ? new Set(r.roles) : new Set(); };
    const seen = (pick, id) => new Set(V.filter(v => pick(v, id)).map(v => v.R.id));
    const readersOf = { rules: id => recRoles(id), terms: id => recRoles(id), contrast: id => recRoles(id), params: id => recRoles(`param:${id}`),
      pages: id => seen((v, i) => v.pages.some(p => p.id === i), id), actions: id => seen((v, i) => v.pages.some(p => actsOf(p).some(a => a.id === i)), id),
      features: id => seen((v, i) => v.feats.some(st => st.id === i) || v.others.some(st => st.id === i), id) };
    records.forEach(r => {
      // 一、引用的東西讀者要涵蓋這一筆的讀者
      Object.entries(r.refs).forEach(([k, ids]) => ids.forEach(id => { const rs = readersOf[k](id), miss = r.roles.filter(x => !rs.has(x)); if (!miss.length) return;
        const m = say(r, `引用的 ${id} 有角色看不到（${miss.map(roleName).join('、')}）`); (SOFT.has(r.kind) && ['rules', 'features', 'actions'].includes(k) ? warns : errors).push(m); }));
      if (ctx.notLive) Object.values(r.refs).flat().filter(id => ctx.notLive.has(id)).forEach(id => errors.push(say(r, `引用了還沒做的 ${id}`)));
      // 二、內文乾淨
      const body = `${r.title}\n${r.text}`;
      if (/〔/.test(body)) errors.push(say(r, '內文有〔〕（出處只寫在 id，不寫進內文）'));
      if (/\{param_/.test(body)) errors.push(say(r, `內文有沒宣告的參數 ${(body.match(/\{param_\w+\}/) || [''])[0]}（params[]）`));
      { const m = body.match(ID_RE); if (m) errors.push(say(r, `內文有程式名 ${m[0]}（換不成名字：那個 id 不存在）`)); }
      r.roles.forEach(role => { const v = V.find(x => x.R.id === role); if (!v) return; v.hiddenFields.forEach(({ d, f }) => { if (r.id === `cannot:${d.id}.${f.id || f.text}`) return; if (A.mentions(body, f)) errors.push(say(r, `講到${roleName(role)}看不到的〈${d.name}〉的〈${f.text}〉`)); }); });
      // 四、長度
      if (r.text.length > 900) errors.push(say(r, `${r.text.length} 字，超過 900（檢索端一段截在 1200 字）`)); else if (r.text.length > 600) warns.push(say(r, `${r.text.length} 字，超過 600`));
      // 五、看不到的那一筆只給看不到的人
      if (r.kind === 'cannot') { const [did, fid] = r.id.replace(/^cannot:/, '').replace(/#.*$/, '').split('.'), d = dataById(did), f = fid && (d.fields || []).map(cell).find(x => (x.id || x.text) === fid);
        const users = f ? f.roles : A.usersOf(d); r.roles.filter(role => ctx.effective(role).some(x => users.includes(x))).forEach(role => errors.push(say(r, `${roleName(role)}能用${f ? `〈${f.text}〉` : `〈${d.name}〉`}，不准給他「看不到」`))); }
    });
    // 三、規定的一句只在一筆
    const owner = new Map(); records.filter(r => r.kind === 'rule').forEach(r => { const first = r.text.split('\n')[0].replace(/^[^：]{1,20}：/, ''); first.split(/[。；！？\n]/).map(s => s.trim()).filter(s => s.length >= 20).forEach(s => { if (!owner.has(s)) owner.set(s, []); owner.get(s).push(r); }); });
    owner.forEach((own, s) => { if (own.length > 1) warns.push(`規定 ${own.map(r => r.id).join('、')} 寫了同一句「${T.short(s, 30)}」`);
      records.forEach(r => { if (!own.includes(r) && r.kind !== 'rule' && r.kind !== 'change' && r.text.includes(s)) errors.push(say(r, `抄了規定 ${own[0].id} 的全文「${T.short(s, 30)}」：別處提到規定只寫短名`)); }); });
    return { errors, warns }; };
  // 系統架構本身要補的（2026-10-29 ns-erp 稽核 B09、S26、B11）：詞彙沒寫 means 就沒有內容可寫（資料、狀態、角色的名字本身除外）；權限規則講的是哪幾個角色；挑給員工看的案例不能有測試步驟
  const TEST_WORDS = /網址|https?:|登出|登入|帳號|密碼|seed|重新整理|重建|localhost/;
  const data = () => { const errors = [], warns = [];
    GLOSS.filter(g => g.term && !g.term.means && g.kinds.every(k => k === '詞')).forEach(g => errors.push(`詞彙〈${g.w}〉沒寫 means：寫一句它是什麼（terms[].means），知識庫才有內容；不用的詞就拿掉`));
    J.roles.forEach(r => (r.also || []).filter(x => !byId(J.roles, x)).forEach(x => errors.push(`角色 ${r.id} 的 also 寫了 ${x}：不是任何一個角色`)));
    const noRoles = (J.principles || []).filter(p => ruleKind(p) === '權限' && !p.roles);
    if (noRoles.length) warns.push(`${noRoles.length} 條權限規則（about: roles）沒寫 roles，照資料的讀者給了每個看得到的人：寫上它講的是哪幾個角色（${noRoles.slice(0, 5).map(p => p.id).join('、')}${noRoles.length > 5 ? '…' : ''}）`);
    CASES.filter(c => c.staff === true).forEach(c => [c.given, ...(c.steps || []).flatMap(x => [x.do, x.see])].filter(t => TEST_WORDS.test(t || '')).forEach(t => errors.push(`案例 ${c.id} 挑給員工看（staff），可是有測試用的步驟：「${T.short(t, 40)}」`)));
    return { errors, warns }; };
  return { run, data };
})();
