'use strict';
// ── 這一版改了什麼：跟上一個版本的系統架構比（--wiki 在版本上產生時，上一版的系統架構由 --wiki-prev 帶進來）；每一條記它關於哪種資料、哪一條規定、哪個欄位，照角色過濾 ──
//   (2026-10-29 重構：從 wiki.cjs 搬出來；第二份 ruleOk 拿掉，規定看不看得到跟正文同一個判斷)
KB.changes = (() => { const { roleNames } = KB.text;
  let memo; const all = () => memo !== undefined ? memo : (memo = (() => { if (!OPT['wiki-prev'] || !fs.existsSync(OPT['wiki-prev'])) return null; const P = JSON.parse(fs.readFileSync(OPT['wiki-prev'], 'utf8')), out = [];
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
    return out; })());
  // 一個角色看得到哪幾條改動：那種資料他看得到；規定照 ruleOk（舊的、新的都要看得到）；欄位他看得到（改權限的那一條，兩邊都講）
  const forView = V => !all() ? null : all().filter(c => { if (c.onlyRole && c.onlyRole !== V.R.id) return false; if (c.data && !V.dset.has(c.data)) return false;
    if (c.rule) return V.ruleOk(c.rule) && (!c.old || V.ruleOk(c.old));
    if (c.field && !c.perm && c.field.roles && !V.has(c.field.roles)) return false; return true; });
  return { all, forView };
})();
