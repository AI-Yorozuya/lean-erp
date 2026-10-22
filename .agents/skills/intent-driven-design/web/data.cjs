'use strict';
// ── 資料：一列一種資料；欄位、關係、狀態怎麼轉、頁、功能、原則都在對話框裡 ──
const optText = o => typeof o === 'object' ? o.text : o;
const typeCell = c => c.type ? esc(c.type) : '<span class="none">—</span>';
const isNum = c => c.type === '數字' || c.type === '金額';
const rangeCell = c => { if (!isNum(c) || c.calc) return ''; const bits = [];
  if (c.min != null && c.max != null) bits.push(`${c.min}～${c.max}`); else if (c.min != null) bits.push(`最小 ${c.min}`); else if (c.max != null) bits.push(`最大 ${c.max}`);
  if (c.decimals != null) bits.push(+c.decimals === 0 ? '整數' : `小數 ${c.decimals} 位`);
  return esc(bits.join('、')); };
const noteCell = c => [c.calc ? (typeof c.calc === 'string' ? `系統算出：${c.calc}` : '系統算出') : ''].filter(Boolean).map(esc).join('<br>');
const optsCell = c => c.options ? c.options.map(optText).map(esc).join('、') : c.ref ? `引用 <a class="lnk" href="#/data/${esc(c.ref)}">${esc((dataById(c.ref) || {}).name || c.ref)}</a>` : '';
const fieldTable = d => `<table class="dtbl"><colgroup><col class="c-st"><col class="c-fld"><col class="c-typ"><col class="c-ck"><col class="c-ck"><col class="c-rng"><col><col class="c-code2"></colgroup><thead><tr><th>狀態</th><th>欄位</th><th>型別</th><th>必填</th><th>唯一</th><th>範圍</th><th>選項、引用、備註</th><th>程式名</th></tr></thead><tbody>${d.fields.map(f => { const c = cell(f); return `<tr><td>${objChip(c, d.feature, c.id ? `${d.id}.${c.id}` : '')}</td><td>${esc(c.text)}${c.state && !/狀態/.test(c.text) ? '<span class="chip">狀態</span>' : ''}</td><td>${typeCell(c)}</td><td class="c">${c.required ? '✓' : ''}</td><td class="c">${c.unique ? '✓' : ''}</td><td>${rangeCell(c)}</td><td>${[optsCell(c), noteCell(c)].filter(Boolean).join('<br>')}</td><td class="code">${c.id ? esc(c.id) : ''}</td></tr>`; }).join('')}</tbody></table>`;
const transTable = d => { const rows = transOf(d); if (!rows.length) return '';
  return `<table class="dtbl"><colgroup><col class="c-st"><col class="c-stn"><col class="c-stn"><col><col class="c-pg2"><col class="c-who"><col></colgroup><thead><tr><th>狀態</th><th>從</th><th>到</th><th>按什麼</th><th>在哪一頁</th><th>誰</th><th>進了之後</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.act && r.act.id ? objChip(r.act, r.act.feature, r.act.id) : ''}</td><td>${r.from ? esc(stateName(d.id, r.from)) : '<span class="none">（新的）</span>'}</td><td><b>${esc(stateName(d.id, r.to))}</b></td><td>${esc(r.label)}${r.when ? `<small class="dim2">${esc(r.when)}</small>` : ''}</td><td>${r.page ? `<a class="lnk" href="#/page/${esc(r.page.id)}">${esc(r.page.name)}</a>` : '<span class="none">系統自己做</span>'}</td><td>${(r.roles || (r.page ? dataRoles(dataById(r.page.data)) : [])).map(roleName).map(esc).join('、')}</td><td>${r.lock ? esc(r.lock) : ''}</td></tr>`).join('')}</tbody></table>`; };
const refsOf = d => (d.refs || []).filter(r => dataById(r.to) && r.to !== d.id);
const refdBy = d => J.data.flatMap(x => (x.refs || []).filter(r => r.to === d.id && x.id !== d.id).map(r => ({ x, r })));
// AI 加的資料、欄位、頁不各自推論：它跟著那個功能，標 AI 推論的；人決定了才變人決定的。原型上有的（src）不標
// 東西身上的標記：帳本有它那一列就用那一列的狀態，點了跳到帳本那一列
const objChip = (x, feature, code) => { if (!x || !x.mark || x.mark === 'src') return ''; const r = code ? INF.find(i => i.code === code) : null; let k; if (r) k = r.state; else if (x.mark === 'dec') k = 'ok'; else k = 'ask'; const chip = `<span class="qst st-${k}">${STATE[k]}</span>`; return code ? `<a class="lnk" href="#/infer/${esc(code)}">${chip}</a>` : chip; };
// 回答鈕：鈕上的字、寫給 AI 的話、要不要寫一句
const aboutRule = (d, k) => J.principles.find(p => p.about === k && p.data === d.id);
const dataDialog = d => { const pg = pagesOfData(d), par = parentOf(d), kids = J.data.filter(x => parentOf(x) === d), rs = prinOfData(d), ss = ST.filter(st => touchesData(st, d)), outs = refsOf(d), ins = refdBy(d), first = pg.find(p => p.kind !== 'widget');
  return `<template id="dlg-${esc(d.id)}" data-head="資料：${esc(d.name)}（${esc(d.id)}）">
<h2 class="ds">${esc(d.name)}</h2>
<dl class="dmeta">${isMarked(d) ? `<dt>狀態</dt><dd>${objChip(d, '', d.id)}</dd>` : ''}${par ? `<dt>從屬於</dt><dd><a class="lnk" href="#/data/${esc(par.id)}">${esc(par.name)}</a></dd>` : ''}<dt>誰用</dt><dd>${dataRoles(d).map(roleName).map(esc).join('、')}</dd>${d.mark && d.mark !== 'src' && d.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(d))}</dd>` : ''}${kids.length ? `<dt>含</dt><dd>${kids.map(k => `<a class="lnk" href="#/data/${esc(k.id)}">${esc(k.name)}</a>`).join('、')}</dd>` : ''}</dl>
${dSec('欄位', fieldTable(d))}
${(d.states || []).length ? dSec('狀態怎麼轉', transTable(d) || `<p class="dim">${d.states.map(o => esc(o.text)).join(' → ')}；還沒有按鈕讓它轉</p>`) : ''}
${outs.length || ins.length ? dSec('關係', `<ul class="dlist">${outs.map(r => `<li>${r.part ? '從屬於' : '引用'} <a class="lnk" href="#/data/${esc(r.to)}">${esc(dataById(r.to).name)}</a>：${esc(r.text || '')}</li>`).join('')}${ins.map(({ x, r }) => `<li><a class="lnk" href="#/data/${esc(x.id)}">${esc(x.name)}</a> ${r.part ? '從屬於它' : '引用它'}：${esc(r.text || '')}</li>`).join('')}</ul>`) : ''}
${pg.length ? dSec('頁面', `<ul class="dlist">${pg.map(p => `<li><a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a><span class="dim2">${KIND[p.kind]}${p.kind === 'widget' && (p.used_by || []).length ? `，${p.used_by.map(u => esc((pageById(u) || {}).name || u)).join('、')}用` : ''}</span></li>`).join('')}</ul>`) : ''}
${ss.length ? dSec('功能', `<ul class="dlist">${ss.map(st => `<li><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a><span class="dim2">${esc(featureText(st))}</span></li>`).join('')}</ul>`) : ''}
${['業務邏輯', '權限', '工程做法'].map(k => { const ks = rs.filter(p => ruleKind(p) === k); return ks.length ? dSec(k, `<ul class="dlist">${ks.map(p => `<li>${ruleChip(p.id)}<a class="lnk" href="#/infer/${esc(p.id)}">${esc(p.text)}</a>${guardOf(p) ? `<small class="dim2">${esc(guardOf(p))}</small>` : ''}</li>`).join('')}</ul>`) : ''; }).join('\n')}
<div class="dft"><code>${esc(d.id)}</code></div>
</template>`; };
