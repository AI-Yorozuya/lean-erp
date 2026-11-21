'use strict';
// ── 一條功能底下有哪些項目：功能對話框的頁籤、權限頁、方法頁的例子都照這一份列 ──
//   模組、會改狀態或產生資料的按鈕（動作）、每一條規則（權限、業務邏輯、工程做法、作業規範）各一列；資料、頁直接從正本列，不在這裡
const INF = [];
const KIND_ORD = ['模組', '動作', '權限', '業務邏輯', '工程做法', '作業規範'];
// 一列：kind（哪一種東西）、st（哪條功能的）、name（東西的名字）、text（一句話）、code、obj（正本裡的那一項）、guard（同名測試）
const pushInf = (x, o) => INF.push({ ...o, obj: x, st: o.st !== undefined ? o.st : featureOf(x), guard: ['業務邏輯', '工程做法', '權限', '動作'].includes(o.kind) ? guardOf(x) : null });
// 模組：這一塊為什麼存在、管哪些資料。掛在整套系統（不屬於哪條功能）
const modSay = m => `分出「${m.name}」一塊（${MOD_KINDS[m.kind] || '還沒分類'}）：${m.purpose || ''}${m.purpose ? '；' : ''}資料：${J.data.filter(d => modOf(d) === m && !parentOf(d)).map(d => d.name).join('、') || '—'}`;
MODS.forEach(m => pushInf(m, { kind: '模組', st: null, name: m.name, text: modSay(m), code: m.id }));
J.pages.forEach(p => {
  (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.id || !((a.turns || []).length || (a.makes || []).length || (a.changes || []).length)) return;
    const grp = new Map(); (a.turns || []).forEach(t => { const did = t.data || p.data, k = `${did}|${t.to}`; if (!grp.has(k)) grp.set(k, { did, to: t.to, froms: [], lock: '' }); const g = grp.get(k); g.froms.push(t.from ? stateName(did, t.from) : '（新的）'); if (t.lock) g.lock = t.lock; });
    const text = [...[...grp.values()].map(g => `${g.did === p.data ? '' : `${dataById(g.did).name}跟著`}${g.froms.join('、')}→${stateName(g.did, g.to)}${g.lock ? `，之後${g.lock}` : ''}`), ...(a.makes || []).map(x => `記一筆${dataById(x).name}`), ...(a.changes || []).map(c => `${dataById(c.data).name}${c.text}`)].join('；');   // 同一個目標狀態併一句、鎖定放最後（2026-10-24 審核那句讀不順）
    pushInf(a, { kind: '動作', st: byId(J.features, a.feature || ''), name: a.label, text: `在〈${p.name}〉按「${a.label}」：${text}`, code: a.id }); }); });
J.principles.forEach(p => pushInf(p, { kind: ruleKind(p), name: '', text: p.text, code: p.id }));
// 編號照功能排（功能是人的概念層），一條功能裡照東西的種類；沒掛功能的排最後
[...ST, null].flatMap(st => INF.filter(r => (r.st || null) === st).sort((a, b) => KIND_ORD.indexOf(a.kind) - KIND_ORD.indexOf(b.kind))).forEach((r, i) => { r.no = String(i + 1); });
// 網頁上不出現 AI 用的分類（資料輕重、種類、頁型），不放說明小字。
// 功能名是平常的動詞（新增、修改、刪除），單獨講不出是哪個；指一條功能時前面帶資料名
const fnLabel = st => st.name ? `${fdName(st)}：${st.name}` : featureText(st);
// 功能做到哪（尚無頁面、只有頁面、按鈕還沒做、尚無後端、接好後端、先不上）：--map、--feature、--impact 都用這一個。驗收不標在功能上，看驗收頁的 E2E
const fnStage = st => CHK[chkOf(st).show];
