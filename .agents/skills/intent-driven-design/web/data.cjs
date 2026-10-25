'use strict';
// ── 資料：一列一種資料；點一列看欄位 ──
const optText = o => typeof o === 'object' ? o.text : o;
const typeCell = c => c.type ? esc(c.type) : '<span class="none">—</span>';
const isNum = c => c.type === '數字' || c.type === '金額';
const rangeCell = c => { if (!isNum(c) || c.calc) return ''; const bits = [];
  if (c.min != null && c.max != null) bits.push(`${c.min}～${c.max}`); else if (c.min != null) bits.push(`最小 ${c.min}`); else if (c.max != null) bits.push(`最大 ${c.max}`);
  if (c.decimals != null) bits.push(+c.decimals === 0 ? '整數' : `小數 ${c.decimals} 位`);
  return esc(bits.join('、')); };
const noteCell = c => [c.calc ? (typeof c.calc === 'string' ? `系統算出：${c.calc}` : '系統算出') : ''].filter(Boolean).map(esc).join('<br>');
const optsCell = c => c.options ? c.options.map(optText).map(esc).join('、') : c.ref ? `引用 <a class="lnk" href="#/data/${esc(c.ref)}">${esc((dataById(c.ref) || {}).name || c.ref)}</a>` : '';
const fieldTable = d => `<table class="dtbl"><colgroup><col class="c-st"><col class="c-fld"><col class="c-typ"><col class="c-ck"><col class="c-ck"><col class="c-rng"><col><col class="c-code2"></colgroup><thead><tr><th class="c-stc">狀態</th><th>欄位</th><th>型別</th><th>必填</th><th>唯一</th><th>範圍</th><th>選項、引用、備註</th><th>程式名</th></tr></thead><tbody>${d.fields.map(f => { const c = cell(f); return `<tr><td class="c-stc">${objChip(c, d.feature, c.id ? `${d.id}.${c.id}` : '')}</td><td>${esc(c.text)}${c.state && !/狀態/.test(c.text) ? '<span class="chip">狀態</span>' : ''}</td><td>${typeCell(c)}</td><td class="c">${c.required ? '✓' : ''}</td><td class="c">${c.unique ? '✓' : ''}</td><td>${rangeCell(c)}</td><td>${[optsCell(c), noteCell(c)].filter(Boolean).join('<br>')}</td><td class="code">${c.id ? esc(c.id) : ''}</td></tr>`; }).join('')}</tbody></table>`;
// AI 加的資料、欄位、頁不各自推論：它跟著那個功能，標 AI 推論的；人決定了才變人決定的。原型上有的（src）不標
// 東西身上的標記：帳本有它那一列就用那一列的狀態，點了跳到帳本那一列
const objChip = (x, feature, code) => { if (!x || !x.mark || x.mark === 'src') return ''; const r = code ? INF.find(i => i.code === code) : null; let k; if (r) k = r.state; else if (x.mark === 'dec') k = 'ok'; else k = 'ask'; const chip = `<span class="qst st-${k}">${STATE[k]}</span>`; return code ? `<a class="lnk" href="#/infer/${esc(code)}">${chip}</a>` : chip; };
// 回答鈕：鈕上的字、寫給 AI 的話、要不要寫一句
const aboutRule = (d, k) => J.principles.find(p => p.about === k && p.data === d.id);
// 資料的對話框只看欄位（2026-10-25 使用者：一切在功能裡點開看，資料可以看欄位）；程式名（model 名）放在上面那張卡：狀態怎麼轉在功能的動作頁籤、規則掛在功能、關係在關係圖
const dataDialog = d => { const par = parentOf(d), kids = J.data.filter(x => parentOf(x) === d);
  return `<template id="dlg-${esc(d.id)}" data-head="資料：${esc(d.name)}（${esc(d.id)}）">
<h2 class="ds">${esc(d.name)}</h2>
<dl class="dmeta"><dt>編號</dt><dd>資料 ${d.no}</dd>${isMarked(d) ? `<dt>狀態</dt><dd>${objChip(d, '', d.id)}</dd>` : ''}<dt>程式名</dt><dd><code>${esc(d.id)}</code></dd>${par ? `<dt>從屬於</dt><dd><a class="lnk" href="#/data/${esc(par.id)}">${esc(par.name)}</a></dd>` : ''}<dt>誰用</dt><dd>${dataRoles(d).map(roleName).map(esc).join('、')}</dd>${d.mark && d.mark !== 'src' && d.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(d))}</dd>` : ''}${kids.length ? `<dt>含</dt><dd>${kids.map(k => `<a class="lnk" href="#/data/${esc(k.id)}">${esc(k.name)}</a>`).join('、')}</dd>` : ''}</dl>
<section class="dsec dfill"><h3>欄位</h3><div class="dscroll">${fieldTable(d)}</div></section>
</template>`; };
