'use strict';
// 已驗收是功能上的事：程式照系統架構做了。它不改底下規則是誰定的（2026-10-13 使用者定：驗收跟誰定的是兩件事）
ST.forEach(st => { const c = chkOf(st); st.checked = c.k === 'ok' ? c.date : undefined; });

// ── AI 推論的：whyOf、altOf 給每一項的對話框用；還沒定的數值另外列（--ask、總覽、網頁的推論面板都用它） ──
const fieldSay = (d, c) => { const opts = (c.options || []).map(o => typeof o === 'object' ? o.text : o); const t = c.ref ? byId(J.data, c.ref) : null;
  return `${d.name}的資料要記「${c.text}」` + (opts.length ? `，分成：${opts.join('、')}` : t ? `，從${t.name}裡選` : ''); };
const whyOf = c => String(c.reason || '');
// alt：沒把握、而且有另一個也合理的做法時才寫。{ text: 另一個做法, effect: 選它會怎樣 }；舊的字串寫法整段當後果
const altOf = c => !c.alt ? null : typeof c.alt === 'string' ? { text: '', effect: c.alt } : { text: c.alt.text || '', effect: c.alt.effect || '' };
const todoNums = [];
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null; todoNums.push({ d, where: '數值', name: x.text, href: d ? `#/data/d-row-${d.id}` : '#/mod', code: x.id, num: true }); });
