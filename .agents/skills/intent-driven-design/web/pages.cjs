'use strict';
// ── 畫面在哪打開：頁裡的一塊寫在哪一頁裡，其他寫從哪一頁進去（lib/release.cjs 的 howToOpen）；不連到真的系統
const openCell = p => { const h = howToOpen(p); if (h && h.inside) return `在〈${esc(h.inside.name)}〉裡`; const l = h && esc(h.page.name); return l ? [l, ...h.steps.map(esc)].join('<span class="dim2 arr">→</span>') : '<span class="none">—</span>'; };
