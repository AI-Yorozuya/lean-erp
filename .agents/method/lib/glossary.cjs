'use strict';
// ── 詞彙（2026-10-15 使用者定）：資料、狀態、角色、模組的名字自動收；terms 只補不是任何東西名字的詞（牌價、才數）和別名（員工、手冊、舊畫面的說法）
const TERMS = J.terms || [];
// 狀態是什麼（詞彙表、知識庫的狀態那一筆共用）：按哪顆（從哪個狀態）進來、系統什麼時候轉進來、選項寫的 by；之後鎖什麼（2026-10-24 使用者退只寫「X 的狀態」的格子）
const sname = (d, id) => (statesOf(d).find(s => s.id === id) || {}).text || id || '';
const intoState = (d, o) => { const by = new Map(), add = (k, from) => { if (!by.has(k)) by.set(k, []); if (!by.get(k).includes(from)) by.get(k).push(from); };   // 同一顆按鈕從幾個狀態進來，併成一句
  J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { if ((t.data || p.data) === d.id && t.to === o.id) add(`按「${a.label}」|${t.lock || ''}`, t.from ? sname(d, t.from) : ''); }); }));
  (d.auto || []).forEach(t => { if (t.to === o.id) add(`${t.when}系統|${t.lock || ''}`, t.from ? sname(d, t.from) : ''); });
  const ins = [...by.entries()].map(([k, froms]) => { const [who, lock] = k.split('|'); const names = froms.filter(Boolean), src = [...(froms.includes('') && who.startsWith('按') ? ['建立時'] : []), ...(names.length ? [`從${names.join('、')}`] : [])].join('、'); return `${who}${src}${who.startsWith('按') ? '進來' : '轉進來'}${lock ? `，之後${lock}` : ''}`; });
  if (o.by) ins.push(o.by); return ins; };
const GLOSS = (() => { const m = new Map(), get = w => { if (!m.has(w)) m.set(w, { w, key: null, kinds: [], means: [], aliases: [], mod: null, href: '', basis: [], term: null }); return m.get(w); }, keyOf = (g, k) => { g.key = g.key || k; };   // key：編號跟著來源走（資料、狀態、角色、模組的 id），改名不換號
  J.data.forEach(d => { const g = get(d.name), fs_ = (d.fields || []).map(cell); keyOf(g, `資料:${d.id}`); g.kinds.push('資料'); g.means.push(dataWhat(d)); g.mod = g.mod || modOf(d); g.href = g.href || `#/data/${d.id}`; });
  const S = new Map(); J.data.forEach(d => statesOf(d).forEach(o => { if (!S.has(o.text)) S.set(o.text, []); S.get(o.text).push(d); }));
  S.forEach((ds, w) => { const g = get(w), o0 = statesOf(ds[0]).find(o => o.text === w); keyOf(g, `狀態:${ds[0].id}.${(o0 && o0.id) || w}`); g.kinds.push('狀態'); g.means.push(ds.map(d => { const o = statesOf(d).find(o => o.text === w), ins = o ? intoState(d, o) : []; return `${d.name}的狀態${ins.length ? '：' + ins.join('；') : ''}`; }).join('；')); g.mod = g.mod || modOf(ds[0]); });
  MODS.forEach(mo => { const g = get(mo.name); keyOf(g, `模組:${mo.id}`); g.kinds.push('模組'); g.means.push(`${mo.purpose ? `${mo.purpose}；` : ''}資料：${J.data.filter(d => modOf(d) === mo).map(d => d.name).join('、')}`); g.mod = g.mod || mo; });
  J.roles.forEach(r => { const g = get(r.name), n = J.features.filter(st => st.role === r.id).length; keyOf(g, `角色:${r.id}`); g.kinds.push('角色'); g.means.push(n ? `做 ${n} 條功能` : '系統的使用者'); });
  TERMS.forEach(t => { const g = get(t.text); keyOf(g, `詞:${t.text}`); if (!g.kinds.length) g.kinds.push('詞'); if (t.means) g.means.push(t.means); g.aliases.push(...(t.aliases || [])); g.basis.push(...(Array.isArray(t.basis) ? t.basis : t.basis ? [t.basis] : [])); if (t.data && !g.mod) g.mod = modOf(dataById(t.data)); g.term = t; });
  const KO = ['資料', '詞', '狀態', '模組', '角色'];
  return [...m.values()].sort((a, b) => ((a.mod ? MODS.indexOf(a.mod) : 999) - (b.mod ? MODS.indexOf(b.mod) : 999)) || (KO.indexOf(a.kinds[0]) - KO.indexOf(b.kinds[0])) || a.w.localeCompare(b.w, 'zh-Hant')); })();
// 詞的編號：一個詞一號，存在 term_no（來源 → 號碼：「資料:quote」「角色:sales」「模組:mod_quote」「狀態:quote.sent」，自己補的詞「詞:牌價」），配法跟功能一樣（lib/features.cjs 的編號）。
//   跟著來源的 id 走，資料、角色、模組、狀態改名號碼不變（2026-10-26 稽核：原本用字當 key，「業務」改「業務員」就換號）；舊的用字當 key 的，第一次出頁搬成來源 key、號碼不變
const TERM_NO = J.term_no && typeof J.term_no === 'object' ? { ...J.term_no } : {};
let TERM_KEYS_MOVED = 0;
{ GLOSS.forEach(g => { if (TERM_NO[g.key] == null && g.key !== g.w && TERM_NO[g.w] != null && !String(g.w).includes(':')) { TERM_NO[g.key] = TERM_NO[g.w]; delete TERM_NO[g.w]; TERM_KEYS_MOVED++; } });
  noCheck('terms', Object.entries(TERM_NO)); let next = Math.max(NO_USED.terms || 0, 0, ...Object.values(TERM_NO));
  GLOSS.forEach(g => { if (TERM_NO[g.key] == null) { TERM_NO[g.key] = ++next; NEW_NO.terms.set(g.key, next); } g.no = TERM_NO[g.key]; }); NO_USED.terms = next; }
const ALIAS_OF = new Map(GLOSS.flatMap(g => g.aliases.map(a => [a, g.w])));
// 一段文字裡用了哪些別名（別名是正式詞的一部分時不算：「應收」在「應收帳款」裡、「本色」在「鋁本色」裡，先遮掉包含它的正式詞再找）
const ALIAS_LONGER = (() => { const words = [...new Set([...GLOSS.map(g => g.w), ...ALIAS_OF.keys(), ...J.data.flatMap(d => (d.fields || []).map(cell).map(f => f.text)).filter(Boolean), ...J.pages.flatMap(p => [p.name, ...(p.actions || []).map(a => typeof a === 'object' ? a.label : a)]).filter(Boolean)])];   // 別名也遮：「自備玻璃」在「客自備玻璃」裡；按鈕名、頁名也遮：「留停」在「開始留停」裡
  // 也遮跟它重疊的詞：「下訂」不該在「底下訂單」裡算到（先遮掉「訂單」）。不遮它自己的一部分（「退貨訂單」裡的「訂單」）
  return new Map([...ALIAS_OF.keys()].map(a => [a, words.filter(w => w !== a && !a.includes(w) && [...w].some(ch => a.includes(ch))).sort((x, y) => y.length - x.length)])); })();
const aliasesIn = txt => { const out = []; if (!txt) return out; const base = String(txt).replace(/「[^」]*」/g, '□');   // 「」裡是照抄手冊或畫面的字，不算
  ALIAS_OF.forEach((w, a) => { let t2 = base; ALIAS_LONGER.get(a).forEach(x => { t2 = t2.split(x).join('□'); }); const n = t2.split(a).length - 1; if (n) out.push({ a, w, n }); }); return out; };
