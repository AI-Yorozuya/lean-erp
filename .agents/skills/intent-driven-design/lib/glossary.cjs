'use strict';
// ── 詞彙（2026-10-15 使用者定）：資料、狀態、角色、模組的名字自動收；terms 只補不是任何東西名字的詞（牌價、才數）和別名（員工、手冊、舊畫面的說法）
const TERMS = J.terms || [];
const GLOSS = (() => { const m = new Map(), get = w => { if (!m.has(w)) m.set(w, { w, kinds: [], means: [], aliases: [], mod: null, href: '', basis: [], term: null }); return m.get(w); };
  J.data.forEach(d => { const g = get(d.name), fs_ = (d.fields || []).map(cell); g.kinds.push('資料'); g.means.push(d.life || `${({ main: '主要資料', made: '過程中產生的資料', pick: '被選來用的資料' })[DCLASS[d.id]] || '從屬的資料'}；欄位：${fs_.slice(0, 6).map(f => f.text).join('、')}${fs_.length > 6 ? '…' : ''}`); g.mod = g.mod || modOf(d); g.href = g.href || `#/data/${d.id}`; });
  const S = new Map(); J.data.forEach(d => statesOf(d).forEach(o => { if (!S.has(o.text)) S.set(o.text, []); S.get(o.text).push(d); }));
  S.forEach((ds, w) => { const g = get(w); g.kinds.push('狀態'); g.means.push(`${ds.map(d => d.name).join('、')}的狀態`); g.mod = g.mod || modOf(ds[0]); });
  MODS.forEach(mo => { const g = get(mo.name); g.kinds.push('模組'); g.means.push(`${mo.purpose ? `${mo.purpose}；` : ''}${mo.owner ? `${ownerName(mo)}負責；` : ''}資料：${J.data.filter(d => modOf(d) === mo).map(d => d.name).join('、')}`); g.mod = g.mod || mo; });
  J.roles.forEach(r => { const g = get(r.name), n = J.features.filter(st => st.role === r.id).length; g.kinds.push('角色'); g.means.push(n ? `做 ${n} 條功能` : '系統的使用者'); });
  TERMS.forEach(t => { const g = get(t.text); if (!g.kinds.length) g.kinds.push('詞'); if (t.means) g.means.push(t.means); g.aliases.push(...(t.aliases || [])); g.basis.push(...(Array.isArray(t.basis) ? t.basis : t.basis ? [t.basis] : [])); if (t.data && !g.mod) g.mod = modOf(dataById(t.data)); g.term = t; });
  const KO = ['資料', '詞', '狀態', '模組', '角色'];
  return [...m.values()].sort((a, b) => ((a.mod ? MODS.indexOf(a.mod) : 999) - (b.mod ? MODS.indexOf(b.mod) : 999)) || (KO.indexOf(a.kinds[0]) - KO.indexOf(b.kinds[0])) || a.w.localeCompare(b.w, 'zh-Hant')); })();
const ALIAS_OF = new Map(GLOSS.flatMap(g => g.aliases.map(a => [a, g.w])));
// 一段文字裡用了哪些別名（別名是正式詞的一部分時不算：「應收」在「應收帳款」裡、「本色」在「鋁本色」裡，先遮掉包含它的正式詞再找）
const ALIAS_LONGER = (() => { const words = [...new Set([...GLOSS.map(g => g.w), ...ALIAS_OF.keys(), ...J.data.flatMap(d => (d.fields || []).map(cell).map(f => f.text)).filter(Boolean), ...J.pages.flatMap(p => [p.name, ...(p.actions || []).map(a => typeof a === 'object' ? a.label : a)]).filter(Boolean)])];   // 別名也遮：「自備玻璃」在「客自備玻璃」裡；按鈕名、頁名也遮：「留停」在「開始留停」裡
  // 也遮跟它重疊的詞：「下訂」不該在「底下訂單」裡算到（先遮掉「訂單」）。不遮它自己的一部分（「退貨訂單」裡的「訂單」）
  return new Map([...ALIAS_OF.keys()].map(a => [a, words.filter(w => w !== a && !a.includes(w) && [...w].some(ch => a.includes(ch))).sort((x, y) => y.length - x.length)])); })();
const aliasesIn = txt => { const out = []; if (!txt) return out; const base = String(txt).replace(/「[^」]*」/g, '□');   // 「」裡是照抄手冊或畫面的字，不算
  ALIAS_OF.forEach((w, a) => { let t2 = base; ALIAS_LONGER.get(a).forEach(x => { t2 = t2.split(x).join('□'); }); const n = t2.split(a).length - 1; if (n) out.push({ a, w, n }); }); return out; };
