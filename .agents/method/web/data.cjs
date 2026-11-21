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
const fieldTable = d => `<table class="dtbl"><colgroup><col class="c-fld"><col class="c-typ"><col class="c-ck"><col class="c-ck"><col class="c-rng"><col></colgroup><thead><tr><th>欄位</th><th>型別</th><th>必填</th><th>唯一</th><th>範圍</th><th>選項、引用、備註</th></tr></thead><tbody>${d.fields.map(f => { const c = cell(f); return `<tr><td>${esc(c.text)}${c.state && !/狀態/.test(c.text) ? '<span class="chip">狀態</span>' : ''}</td><td>${typeCell(c)}</td><td class="c">${c.required ? '✓' : ''}</td><td class="c">${c.unique ? '✓' : ''}</td><td>${rangeCell(c)}</td><td>${[optsCell(c), noteCell(c)].filter(Boolean).join('<br>')}</td></tr>`; }).join('')}</tbody></table>`;
// 資料的對話框只看欄位（2026-10-25 使用者：一切在功能裡點開看，資料可以看欄位）；程式名（model 名）放在上面那張卡：狀態怎麼轉在功能的動作頁籤、規則掛在功能、關係在關係圖
const dataDialog = d => { const par = parentOf(d), kids = J.data.filter(x => parentOf(x) === d);
  return `<template id="dlg-${esc(d.id)}" data-head="資料：${esc(d.name)}（${esc(d.id)}）">
<h2 class="ds">${esc(d.name)}</h2>
<dl class="dmeta"><dt>編號</dt><dd>資料 ${d.no}</dd>${par ? `<dt>從屬於</dt><dd><a class="lnk" href="#/data/${esc(par.id)}">${esc(par.name)}</a></dd>` : ''}<dt>誰用</dt><dd>${dataRoles(d).map(roleName).map(esc).join('、')}</dd>${kids.length ? `<dt>含</dt><dd>${kids.map(k => `<a class="lnk" href="#/data/${esc(k.id)}">${esc(k.name)}</a>`).join('、')}</dd>` : ''}</dl>
${histSec(d.id)}<section class="dsec dfill"><h3>欄位</h3><div class="dscroll">${fieldTable(d)}</div></section>
</template>`; };
