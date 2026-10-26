'use strict';
// ── 頁面：系統架構的每一頁對到真的系統和程式。網址從 router 讀、程式從檔頭的頁 id 註解找 ──
const openLink = (p, label) => { const r = pagePath(p); return r && pageStage(p) !== 'todo' ? `<a class="lnk" href="${esc(APP_URL + r)}" target="_blank" rel="noopener">${esc(label || r)}</a>` : ''; };
// 打開：這一頁在哪（lib/release.cjs 的 howToOpen）
const openCell = p => { const h = howToOpen(p); if (h && h.inside) return `在〈${esc(h.inside.name)}〉裡`; const l = h && openLink(h.page); return l ? [l, ...h.steps.map(esc)].join('<span class="dim2 arr">→</span>') : '<span class="none">—</span>'; };
const stageCell = p => { const k = pageStage(p); return `<span class="pst ps-${k}">${STAGE[k]}</span>`; };
const pageRow = p => { const fs2 = pageFiles(p);
  return `<tr id="page-${esc(p.id)}"><td class="nowrap c-stc">${objChip(p, '', p.id) || `<span class="qst st-ok">${STATE.ok}</span>`}</td><td class="key">${esc(p.name)}</td><td class="nowrap">${stageCell(p)}</td><td class="nowrap">${openCell(p)}</td><td>${fs2.length ? fs2.map(f => `<code>${esc(shortFile(f))}</code>`).join('<br>') : '<span class="none">—</span>'}</td></tr>`; };
