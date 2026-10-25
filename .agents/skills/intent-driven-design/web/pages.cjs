'use strict';
// ── 頁面：系統架構的每一頁對到真的系統和程式。網址從 router 讀、程式從檔頭的頁 id 註解找；對話框連到打開它的那一頁 ──
const openLink = (p, label) => { const r = pagePath(p); return r && pageStage(p) !== 'todo' ? `<a class="lnk" href="${esc(APP_URL + r)}" target="_blank" rel="noopener">${esc(label || r)}</a>` : ''; };
const stageCell = p => { const k = pageStage(p); return `<span class="pst ps-${k}">${STAGE[k]}</span>`; };
const pageRow = p => { const host = p.kind === 'widget' && (p.used_by || []).length ? pageById(p.used_by[0]) : null, fs2 = pageFiles(p);
  return `<tr id="page-${esc(p.id)}"><td class="nowrap c-stc">${objChip(p, '', p.id)}</td><td class="key">${esc(p.name)}</td><td class="nowrap">${stageCell(p)}</td><td class="nowrap">${openLink(p) ? `${openLink(p)}${host ? `（${esc(host.name)}）` : ''}` : '<span class="none">—</span>'}</td><td>${fs2.length ? fs2.map(f => `<code>${esc(shortFile(f))}</code>`).join('<br>') : '<span class="none">—</span>'}</td></tr>`; };
