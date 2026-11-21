'use strict';
// ── 評測題：檢索的回歸題，從知識.jsonl 那一批出，每題都能用程式判分 (2026-10-29 重構：原本規定題把規定前 16 個字抄進題目，業務 128 題引號裡的字 100% 原封不動在知識庫，BM25 自然考得高；題號是流水號，加一題後面全換號)
//   一、題號穩定：{type}:{target}@{role}（rule:rule_tax@sales）。跟著出題的那一筆走，不跟順序走：加一條規定只多它那幾題，其他題號都不動。
//   二、題目不抄內文：規定用短名（name）問，人寫了真的被問過的問法（principles[].ask）就用它；詞彙問詞、別名問別名；數字問名稱、答案要有那個數。
//   三、must_cite 寫知識.jsonl 的 id（變體 #角色 不寫，撈到哪一個變體都算）：howto:、rule_、term:、contrast:、cannot:、param:、notyet:、state:。
//       看不到的題只要撈到「看不到」那一筆：照角色過濾之後別人的知識在結構上就撈不到，不准撈到的由單元測試保證，不靠題目。
//   四、每題給最該問的那個角色：怎麼做給做那條功能的每個角色；規定給做那條功能的人（系統自己做的給在那種資料上做事的人）；其他給第一個讀得到的角色。
//   這仍然只是檢索的回歸題（抓「檢索改壞了」），不是能力指標；員工真的問過、答錯的題另外收進回歸集（職位/測試工程師.md「三層測試」）。
KB.eval = (() => { const T = KB.text;
  const base = id => String(id).split('#')[0];
  const TYPES = [['howto', '怎麼做'], ['where', '在哪看'], ['rule', '規定'], ['term', '詞彙'], ['alias', '別名'], ['contrast', '對照'], ['param', '參數'], ['state', '狀態'], ['cannot', '看不到'], ['notyet', '還沒有']];
  const NAME = new Map(TYPES);
  // 短名本身就是問句（「議價損失怎麼算」「為什麼要留紀錄」）就直接問，不然問它怎麼規定
  // ask 是員工真的問過的；ask_ai 是模型照規則意思改寫的口語問法（2026-10-29 ns-erp：短名出的題 100% 必中，量不到換個講法撈不撈得到），
  // 兩種都出題、題目標 source 分開統計，不混成一個數字
  const asks = p => [].concat(p.ask || []).map(s => String(s).trim()).filter(Boolean);
  const asksAi = p => [].concat(p.ask_ai || []).map(s => String(s).trim()).filter(Boolean);
  const ruleQ = (p, d, title) => /[？?]$/.test(title) ? title : /怎麼|為什麼|多少|幾|嗎|哪/.test(title) ? `${title}？` : `${d ? `${d.name}的` : ''}「${title}」是怎麼規定的？`;
  const build = (records, views) => { const out = [], used = new Map(), errors = [];
    const PR = new Map((J.principles || []).map(p => [p.id, p])), byBase = new Map(); records.forEach(r => { const b = base(r.id); if (!byBase.has(b)) byBase.set(b, []); byBase.get(b).push(r); });
    const rolesOf = b => [...new Set((byBase.get(b) || []).flatMap(r => r.roles))];
    const textOf = (b, role) => (byBase.get(b) || []).filter(r => r.roles.includes(role)).map(r => `${r.title}\n${r.text}`).join('\n');
    const add = (type, target, role, q, extra = {}) => { let id = `${type}:${target}@${role}`; const n = (used.get(id) || 0) + 1; used.set(id, n); if (n > 1) id += `#${n}`;
      out.push({ id, type: NAME.get(type), role, q, ...extra }); };
    // 規定給誰答：做那條功能的人，系統自己做的給在那種資料上做事的人，都不是就第一個讀得到的
    const answerer = (p, rs) => { const st = p.feature && byId(J.features, p.feature); if (st && rs.includes(st.role)) return st.role;
      const W = views.find(W => rs.includes(W.R.id) && W.feats.some(f => featureData(f).id === p.data)); return W ? W.R.id : rs[0]; };
    const KORD = new Map(KB.records.KINDS.map((k, i) => [k, i]));
    [...byBase.entries()].sort((a, b) => (KORD.get(a[1][0].kind) - KORD.get(b[1][0].kind)) || (a[0] < b[0] ? -1 : 1)).forEach(([b, rs]) => { const r = rs[0], all = rolesOf(b);
      if (r.kind === 'howto') { const st = byId(J.features, r.feature), d = st && featureData(st); if (!st) return;
        all.forEach(role => { const t = textOf(b, role), pg = r.refs.pages.map(pageById).filter(p => p && p.kind !== 'widget' && t.includes(`〈${p.name}〉`))[0];
          if (!pg) return; const press = /^- 在〈/m.test(t);
          if (press) add('howto', st.id, role, `${d.name}要怎麼${/新增|修改|刪除/.test(st.name || '') ? '新增' : st.name || '處理'}？`, { must_cite: [b], must_include: [pg.name] });
          else add('where', st.id, role, `${fnLabel(st)}要去哪裡看？`, { must_cite: [b], must_include: [pg.name] }); }); }
      else if (r.kind === 'rule') { const p = PR.get(b); if (!p) return; const d = dataById(p.data), role = answerer(p, all), qs = asks(p);
        (qs.length ? qs : [ruleQ(p, d, r.title)]).forEach(q => add('rule', b, role, q, { must_cite: [b] }));
        asksAi(p).forEach(q => add('rule', b, role, q, { must_cite: [b], source: 'ai' })); }
      else if (r.kind === 'term') { const w = b.replace(/^term:/, ''), g = GLOSS.find(x => x.w === w);
        add('term', w, all[0], `「${w}」是什麼意思？`, { must_cite: [b] });
        ((g && g.aliases) || []).forEach(al => add('alias', al, all[0], `「${al}」是什麼？`, { must_cite: [b], must_include: [w] })); }
      else if (r.kind === 'contrast') { const [a, c] = b.replace(/^contrast:/, '').split('|'); add('contrast', `${a}|${c}`, all[0], `${a}跟${c}差在哪？`, { must_cite: [b] }); }
      else if (r.kind === 'param') { const x = (J.params || []).find(y => `param:${y.id}` === b); if (!x) return; add('param', x.id, all[0], `${x.name || x.id}是多少？`, { must_cite: [b], must_include: [T.fmtVal(x.value)] }); }
      else if (r.kind === 'state') { const [did, sid] = b.replace(/^state:/, '').split('.'), d = dataById(did), o = d && statesOf(d).find(y => y.id === sid); if (!o) return;
        add('state', `${did}.${sid}`, all[0], `${d.name}怎麼會變成「${o.text}」？`, { must_cite: [b] }); }
      else if (r.kind === 'cannot') all.forEach(role => { const [did, fid] = b.replace(/^cannot:/, '').split('.'), d = dataById(did), f = fid && (d.fields || []).map(cell).find(x => (x.id || x.text) === fid);
        add('cannot', b.replace(/^cannot:/, ''), role, f ? `〈${d.name}〉的〈${f.text}〉在哪裡看？` : `我要怎麼看〈${d.name}〉？`, { must_cite: [b] }); });
      else if (r.kind === 'notyet') { const st = byId(J.features, r.feature); if (st) add('notyet', st.id, all[0], `${fnLabel(st)}要怎麼做？`, { must_cite: [b] }); } });
    // 題目自己答得出來：要撈到的那一筆給那個角色、答案要有的字在那一筆裡
    out.forEach(q => { q.must_cite.forEach(id => { if (!rolesOf(id).includes(q.role)) errors.push(`評測 ${q.id}「${q.q}」要撈到的 ${id} 不給${roleName(q.role)}`); });
      (q.must_include || []).forEach(w => { if (!q.must_cite.some(id => textOf(id, q.role).includes(w))) errors.push(`評測 ${q.id}「${q.q}」答案要有的「${w}」不在 ${q.must_cite.join('、')}`); }); });
    return { questions: out, errors }; };
  return { TYPES, build };
})();
