'use strict';
if (OPT.ask) {
  const L = [], put = (...xs) => L.push(...xs);
  put('# 要問人的（給 AI 讀；做那條功能前只問標重的和待決定｜先問的，最多三題，跟實作計畫同一個回覆；輕的照推論做）', '');
  put(`要問人 ${ASKS.length} 項（同一件事的按鈕併在規則底下一起問，實際題數看下面每一條「- 」）；待決定 ${OPEN.length} 題；還沒定的數值 ${todoNums.length} 個`);
  const byF = new Map(); ASKS.forEach(r => { const k = r.st || null; if (!byF.has(k)) byF.set(k, []); byF.get(k).push(r); });
  // 牽涉這條功能的待決定（about 指到功能、它的規則或按鈕）也列在那一段最前面：做這條之前一定先問（2026-11-16 重跑：「客戶的 LINE 怎麼對到」決定出貨通知做不做得出來，第一次回報只問兩題，它沒被講到）
  const opensOf = st => { const my = new Set([st.id, ...(J.principles || []).filter(p => p.feature === st.id).map(p => p.id), ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => a && typeof a === 'object' && a.feature === st.id && a.id).map(a => a.id))]); return OPEN.filter(x => (x.about || []).some(id => my.has(id))); };
  [...ST, null].forEach(st => { const rs = byF.get(st) || [], ops = st ? opensOf(st) : []; if (!rs.length && !ops.length) return;
    put('', st ? `## 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}｜${fnStage(st)}` : '## 整套系統（沒掛在功能上的）');
    ops.forEach(x => put(`- [待決定｜先問] 第 ${openNo.get(x)} 題：${x.text}${x.for ? `（答了會決定：${x.for}）` : ''}｜問誰：${whoName(openAsk(x))}`));
    // 同一件事的按鈕和規則（「取消」那顆鈕、「還沒完工的單才能取消」那條）併成一題：按鈕寫在規則底下，答那一題就一起定（2026-10-22 走一遍：同一件事問了兩次）
    const isAct = r => r.kind === '動作', label = r => (String(r.text).match(/按「([^」]+)」/) || [])[1];
    //   對得上的說法：規則裡有那顆鈕的名字，或「撤銷成交」這種往回轉的鈕，規則裡有「撤銷」（2026-10-22 稽核：撤銷成交對不上「按錯了可以撤銷」）
    const keys = l => [l, ...(/^(撤銷|取消|復)/.test(l) ? [l.match(/^(撤銷|取消|復)/)[1]] : [])];
    const tok = id => String(id).replace(/^(act|rule)_/, '').split('_'), near = (a, x) => { const A = tok(a.code); return tok(x.code).filter(t => A.includes(t)).length; };
    const under = new Map(); rs.filter(isAct).forEach(a => { const l = label(a), cands = l ? rs.filter(x => !isAct(x) && keys(l).some(k => String(x.text).includes(k))) : [], host = cands.sort((x, y) => near(a, y) - near(a, x))[0]; if (host) { if (!under.has(host)) under.set(host, []); under.get(host).push(a); } });
    const merged = new Set([...under.values()].flat());
    rs.filter(r => !merged.has(r)).sort((a, b) => ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0))).forEach(r => { put(`- [${r.kind}｜${r.heavy ? '重' : '輕'}] ${r.code}：${r.text}｜問誰：${askWhoOf(r)}`);
      (under.get(r) || []).forEach(a => put(`  同一題一起定：${a.code}：${a.text}`));
      if (r.why) put(`  AI 的理由：${r.why}`);
      if (r.alt && (r.alt.text || r.alt.effect)) put(`  另一個做法：${[r.alt.text, r.alt.effect].filter(Boolean).join('；選它會：')}`);
      if (r.defer) put('  （人說過先不決定：照推論做，不再問）'); }); });
  if (OPEN.length) { put('', '## 待決定'); OPEN.forEach(x => put(`- 第 ${openNo.get(x)} 題：${x.text}${x.for ? `（答了會決定：${x.for}）` : ''}｜問誰：${whoName(openAsk(x))}`)); }
  if (todoNums.length) { put('', '## 還沒定的數值（先用暫用的值做，那一筆留著）'); todoNums.forEach(x => { const n = (J.numbers || []).find(o => o.id === x.code) || {}; put(`- ${x.code}：${x.name}｜問誰：${whoName(n.ask || 'pm')}`); }); }
  console.log(L.join('\n')); process.exit(0); }
