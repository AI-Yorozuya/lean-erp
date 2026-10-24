'use strict';
// ── 兩種狀態（2026-10-13 使用者定，取代 10-08 的三種）：誰定的
//   AI 推論的：人沒講過、也還沒回答過，AI 自己定的。包括工程決定、它不編的數值
//     其中沒有人的話可依據的業務邏輯（unsure），做那條功能前 AI 拿來問，影響大的先問；其餘照做，人用了覺得不對再講
//   人決定的：人講的（src）、人回答過的（dec）。只有人開口才會變；驗收過不會變，驗收驗的是程式有沒有照做
//   狀態不存 json，從 mark 算出來。有沒有根據、影響大小只管問的順序，不是狀態 ──
const STATE = { ask: 'AI 推論的', ok: '人決定的' };
const INF = [];
// 功能、原則沒寫 basis 就當沒根據（skill 定的）；資料、欄位、頁、按鈕是跟著功能的東西，不單獨問
// 資料、欄位、頁是功能的連帶物：有標記、看得到為什麼這樣推，但不單獨答、不算進數字
const OBJ_KINDS = ['資料', '欄位', '頁'];
const unsureOf = (x, kind) => OBJ_KINDS.includes(kind) ? false : isUnsure(x);   // 模組也一樣：沒有人定過的劃分可依據，就要問人
const stateOf = (x, st, num) => num ? 'ask' : (!x.mark || x.mark === 'src' || x.mark === 'dec') ? 'ok' : 'ask';
const originOf = x => (!x.mark || x.mark === 'src') ? 'src' : 'dec';
const KIND_ORD = ['模組', '功能', '資料', '欄位', '頁', '動作', '權限', '業務邏輯', '工程做法', '作業規範', '數值'];
// 一列：kind（哪一種東西）、d（哪種資料底下）、st（哪個功能的路徑）、name（東西的名字）、text（AI 怎麼推／人怎麼講）、code、href（它在系統架構上的位置）
const pushInf = (x, o) => { const st = o.st !== undefined ? o.st : featureOf(x); const state = stateOf(x, st, o.num, o.kind);
  INF.push({ ...o, obj: x, st, state, ans: !OBJ_KINDS.includes(o.kind), origin: state === 'ok' ? originOf(x) : null, eng: x.mark === 'eng', heavy: isHeavy(x), unsure: unsureOf(x, o.kind), why: o.num ? x.text : whyOf(x), alt: altOf(x), defer: isDeferTag(x), guard: ['業務邏輯', '工程做法', '權限', '動作'].includes(o.kind) ? guardOf(x) : null }); };
const isMarked = x => x && typeof x === 'object' && x.mark && x.mark !== 'src';
// 模組：這一塊為什麼存在、管哪些資料。掛在整套系統（不屬於哪條功能），網頁上照它自己那一塊分段
const modSay = m => `分出「${m.name}」一塊（${MOD_KINDS[m.kind] || '還沒分類'}）：${m.purpose || ''}${m.purpose ? '；' : ''}資料：${J.data.filter(d => modOf(d) === m && !parentOf(d)).map(d => d.name).join('、') || '—'}`;
MODS.forEach(m => { if (isMarked(m)) pushInf(m, { kind: '模組', st: null, d: null, name: m.name, text: modSay(m), code: m.id, href: `#/data/rel/${m.id}` }); });
const infMod = r => r.kind === '模組' ? r.obj : r.st ? modOf(featureData(r.st)) : null;
J.features.forEach(st => { if (isMarked(st)) pushInf(st, { kind: '功能', st, d: featureData(st), name: st.name || '', text: featureText(st), code: st.id, href: '#/feature' }); });
J.data.forEach(d => {
  if (isMarked(d)) pushInf(d, { kind: '資料', d, name: d.name, text: dataSay(d), code: d.id, href: `#/data/${d.id}` });
  d.fields.forEach(f => { const c = cell(f); if (isMarked(c) && c.id) pushInf(c, { kind: '欄位', d, st: featureOf(c) || featureOf(d), name: c.text, text: fieldSay(d, c), code: `${d.id}.${c.id}`, href: `#/data/${d.id}` }); }); });
J.pages.forEach(p => { const d = dataById(p.data);
  if (isMarked(p)) pushInf(p, { kind: '頁', d, name: p.name, text: pageSay(p), code: p.id, href: `#/page/${p.id}` });
  (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.id || !((a.turns || []).length || (a.makes || []).length || (a.changes || []).length)) return;
    const grp = new Map(); (a.turns || []).forEach(t => { const did = t.data || p.data, k = `${did}|${t.to}`; if (!grp.has(k)) grp.set(k, { did, to: t.to, froms: [], lock: '' }); const g = grp.get(k); g.froms.push(t.from ? stateName(did, t.from) : '（新的）'); if (t.lock) g.lock = t.lock; });
    const text = [...[...grp.values()].map(g => `${g.did === p.data ? '' : `${dataById(g.did).name}跟著`}${g.froms.join('、')}→${stateName(g.did, g.to)}${g.lock ? `，之後${g.lock}` : ''}`), ...(a.makes || []).map(x => `記一筆${dataById(x).name}`), ...(a.changes || []).map(c => `${dataById(c.data).name}${c.text}`)].join('；');   // 同一個目標狀態併一句、鎖定放最後（2026-10-24 審核那句讀不順）
    pushInf(a, { kind: '動作', d, st: byId(J.features, a.feature || ''), name: a.label, text: `在〈${p.name}〉按「${a.label}」：${text}`, code: a.id, href: `#/page/${p.id}` }); }); });
J.principles.forEach(p => pushInf(p, { kind: ruleKind(p), d: p.data ? byId(J.data, p.data) : null, name: '', text: p.text, code: p.id, href: p.data ? `#/data/${p.data}` : '#/mod' }));
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null, st = (x.feature && byId(J.features, x.feature)) || J.features.find(s => J.principles.some(p => p.feature === s.id && p.data === x.data)) || null;
  pushInf(x, { kind: '數值', st, d, name: '', text: x.text, code: x.id, href: d ? `#/data/${d.id}` : '#/mod', num: true }); });
// 照功能分段（功能是人的概念層），段裡 AI 推論的在前，再照東西的種類；沒掛功能的最後一段「整套系統」。編號「功能序-項」
const STATE_ORD = { ask: 0, ok: 1 };
const INF_BY_ST = [...ST, null].map(st => ({ st, rows: INF.filter(r => (r.st || null) === st).sort((a, b) => (STATE_ORD[a.state] - STATE_ORD[b.state]) || (KIND_ORD.indexOf(a.kind) - KIND_ORD.indexOf(b.kind)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0))) })).filter(g => g.st || g.rows.length);
const INF_ORDER = INF_BY_ST.flatMap(g => g.rows).filter(r => r.ans); INF_ORDER.forEach((r, i) => { r.no = String(i + 1); });
const nState = k => INF.filter(r => r.ans && r.state === k).length;
// 最需要人看的是 AI 要問的：功能頁那一列和頁籤上的數字就是它（側欄不掛數字）
const WAITF = INF.filter(askQ).length;
const CERT = { ok: nState('ok'), ask: nState('ask') };
// 網頁上不出現 AI 用的分類（資料輕重、種類、頁型、影響大小），不放說明小字。
// 功能名是平常的動詞（新增、修改、刪除），單獨講不出是哪個；指一條功能時前面帶資料名
const fnLabel = st => st.name ? `${fdName(st)}：${st.name}` : featureText(st);
// 驗收（已驗收、待驗收、先不上）：功能頁那一欄、功能對話框都用這一個
// 已驗收寫成「10/12 已驗收」：月/日在前，看得出是日期
const mdOf = d => { const [, m, dd] = String(d).split('-'); return `${+m}/${+dd}`; };
const fnStage = st => { const c = chkOf(st); return c.show === 'ok' ? `${mdOf(c.date)} 已驗收` : CHK[c.show]; };
