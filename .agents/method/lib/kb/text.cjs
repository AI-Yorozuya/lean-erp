'use strict';
// ── 知識庫和網頁共用的寫字小工具 (2026-10-29 重構：參數換字原本 wiki.cjs、web/write.cjs、web/glossary.cjs 各寫一份，公式、對照文字版和 HTML 版各一份)
//   lib/kb/ 每支檔只掛一個全域物件 KB 底下的一格（KB.text、KB.audience…），不再多出零散的全域名字
const KB = {};
KB.text = (() => {
  // 參數 {param_…} 換成「70 元 / 才」：數字只宣告一次 (params[])，網頁、知識庫都從這裡換；沒宣告的留原樣 (知識庫那邊會擋)
  const PARAMS = new Map((J.params || []).map(x => [x.id, x]));
  const fmtVal = v => typeof v === 'number' ? v.toLocaleString('en-US') : String(v ?? '');
  const fmtParam = x => `${fmtVal(x.value)}${x.unit ? ' ' + x.unit : ''}`;
  const fillParams = t => String(t || '').replace(/\{(param_\w+)\}/g, (m, id) => { const x = PARAMS.get(id); return x ? fmtParam(x) : m; });
  const paramsIn = t => [...new Set([...String(t || '').matchAll(/\{(param_\w+)\}/g)].map(m => m[1]))];
  // 誰用到這個參數：規則、詞彙、案例的文字裡寫了 {id}
  const paramUses = id => { const hit = x => JSON.stringify(x).includes(`{${id}}`);
    return [...(J.principles || []).filter(hit).map(p => p.id), ...(J.terms || []).filter(hit).map(t => `詞:${t.text}`), ...(J.cases || []).filter(hit).map(c => c.id)]; };
  // 公式排成算式加算好的例子、容易混的兩件事並排：文字版給知識庫，HTML 版給網頁的對話框
  const formulas = x => [].concat((x && x.formula) || []).filter(Boolean);
  const formulaLines = x => formulas(x).flatMap(f => [`算法：${f.result || ''}＝${f.expr || ''}${f.round ? `；進位：${f.round}` : ''}${f.min ? `；最少：${f.min}` : ''}`, ...(f.example ? [`例：${f.example.given || ''} → ${f.example.then || ''}`] : [])]);
  // 知識的那一筆：「算法：結果 ＝ 算式（進位；最少 0）」，資料裡的 min 本來就寫「最少 0」的不再包一層（2026-10-29：出過「最少：最少 0」）
  const formulaText = x => formulas(x).flatMap(f => { const tail = [f.round && `進位：${f.round}`, f.min && (/^最少/.test(String(f.min)) ? String(f.min) : `最少 ${f.min}`)].filter(Boolean);
    return [`算法：${f.result || ''} ＝ ${f.expr || ''}${tail.length ? `（${tail.join('；')}）` : ''}`, ...(f.example ? [`例：${f.example.given || ''} → ${f.example.then || ''}`] : [])]; });
  const formulaHtml = o => formulas(o).map(f => `<div class="rfm"><b>${esc(f.result || '')}</b>＝${esc(f.expr || '')}${f.round ? `<span class="none">；進位：${esc(f.round)}</span>` : ''}${f.min ? `<span class="none">；最少：${esc(f.min)}</span>` : ''}${f.example ? `<div class="none">例：${esc(f.example.given || '')} → ${esc(f.example.then || '')}</div>` : ''}</div>`).join('');
  const contrastOf = x => { const c = x && x.contrast; return c && Array.isArray(c.rows) && c.rows.length ? c : null; };
  const contrastLines = x => { const c = contrastOf(x); if (!c) return []; return [`${c.a}跟${c.b}不一樣：`, ...c.rows.map(r => `- ${r.aspect}：${c.a} ${r.a}；${c.b} ${r.b}`)]; };
  const contrastHtml = o => { const c = contrastOf(o); if (!c) return '';
    return `<table class="rct"><tr><th></th><th>${esc(c.a)}</th><th>${esc(c.b)}</th></tr>${c.rows.map(x => `<tr><td>${esc(x.aspect)}</td><td>${esc(x.a)}</td><td>${esc(x.b)}</td></tr>`).join('')}</table>`; };
  const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; };
  const roleNames = rs => (rs || []).filter(r => r !== 'admin').map(roleName).join('、') || '沒有人';
  // 去找誰 (2026-10-29 ns-erp：原本寫死「請營運處理」，營運自己那份叫他找「產品經理」)：system.contacts.access 權限的事找誰，沒寫就找能用那種資料的角色；unknown 知識庫沒寫的找誰，沒寫是管理員
  const CONTACTS = (J.system && J.system.contacts) || {};
  const orNames = rs => { const ns = (rs || []).filter(r => r !== 'admin').map(roleName); return ns.length > 1 ? `${ns.slice(0, -1).join('、')}或${ns[ns.length - 1]}` : ns[0] || askUnknown(); };
  const askAccess = users => `要看請找${CONTACTS.access || orNames(users)}。`;
  const askUnknown = () => CONTACTS.unknown || '管理員';
  // 主詞寫「你」：只寫「〈X〉只有業助能用」，模型會自己補成「你目前看得到」（ns-erp 抽題評測第二輪 cannot:inquiry@ops）
  const cannotText = (d, f) => f ? `你看不到〈${d.name}〉的〈${f.text}〉：只有${roleNames(f.roles)}看得到；${askAccess(f.roles)}` : `你看不到〈${d.name}〉：只有${roleNames(KB.audience.usersOf(d))}能用；${askAccess(KB.audience.usersOf(d))}`;
  // 這顆鈕只有在哪幾個狀態按得了：每一種轉換都從某個狀態起才算（建立也用的「儲存」不算）
  const onlyFrom = (a, p) => { const ts = (a.turns || []).filter(t => (t.data || p.data) === p.data); return ts.length && ts.every(t => t.from) ? [...new Set(ts.map(t => stateName(p.data, t.from)))] : []; };
  const turnLine = (a, p) => (a.turns || []).map(t => { const did = t.data || p.data, dn = did === p.data ? '' : `${(dataById(did) || {}).name || did}：`; return `${dn}${t.from ? `${stateName(did, t.from)} → ${stateName(did, t.to)}` : `建好就是「${stateName(did, t.to)}」`}${t.lock ? `（之後${t.lock.replace(/^之後/, '')}）` : ''}`; }).join('；');
  // 去哪裡：側欄路徑靠程式的側欄檔（FRONT_PERMS.nav）；對話框寫在哪一頁按哪顆打開；對不到側欄的列表，從列表點一筆進去
  const navOf = p => { const r = pageRoute(p), fr = r && frontOf(r.file); return r && FRONT_PERMS ? FRONT_PERMS.nav.find(n => n.to === r.path && (!n.front || !fr || n.front === fr.src)) : null; };
  const navPath = (p, seen = new Set()) => { if (!p || seen.has(p.id)) return ''; seen.add(p.id);
    if (p.kind === 'widget') { const host = pageById((p.used_by || [])[0]), opener = host && actsOf(host).find(a => a.opens === p.id); return host ? `${navPath(host, seen)}，按「${opener ? opener.label : '…'}」打開〈${p.name}〉` : `〈${p.name}〉`; }
    const n = navOf(p); if (n) return `側欄${n.group ? `〈${n.group}〉→` : ''}〈${n.label || p.name}〉進〈${p.name}〉`;
    const lst = J.pages.find(q => q.kind === 'list' && q.data === p.data && q !== p && navOf(q)); if (lst) return `${navPath(lst, seen)}，點一筆進〈${p.name}〉`;
    return `〈${p.name}〉`; };
  return { fmtVal, fmtParam, fillParams, paramsIn, paramUses, formulas, formulaLines, formulaText, formulaHtml, contrastOf, contrastLines, contrastHtml, short, roleNames, CONTACTS, askAccess, askUnknown, cannotText, onlyFrom, turnLine, navOf, navPath };
})();
